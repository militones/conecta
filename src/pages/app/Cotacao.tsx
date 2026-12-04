import { AlertTriangle, CalendarClock, Check, Copy, FileUp, History, Plus, Search, Send, Trash2, X } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { Importador } from '../../components/Importador'
import { Aviso, Carregando } from '../../components/ui'
import { CATEGORIAS, EM_ANDAMENTO, FUSOS, REGRAS_MARCA, rotuloCategoria, rotuloUnidade } from '../../lib/catalogo'
import { termoBusca, todosProdutos } from '../../lib/consultas'
import { mensagemErro } from '../../lib/erros'
import { dataBr, formatarNoFuso, hojeNoFuso, localParaUtc, utcParaLocal } from '../../lib/fuso'
import { corresponder, type LinhaValidada, type ProdutoExistente } from '../../lib/importacao/mapeamento'
import { supabase } from '../../lib/supabase'
import { PedidosCotacao } from './CotacaoPedidos'
import { ConvitesPropostas } from './CotacaoPropostas'
import { SeloStatus } from './Cotacoes'
import type { Fornecedor } from './Fornecedores'
import { usePodeComprar } from './Produtos'

type Cot = {
  id: string; organization_id: string; branch_id: string; numero: number; nome: string; categoria: string | null; status: string
  responder_ate: string | null; fuso: string; preciso_receber_ate: string | null; condicoes: string | null; observacoes: string | null
  versao: number; aberta_em: string | null; motivo_cancelamento: string | null
}
type ProdutoItem = { descricao: string; marca: string | null; unidade: string; embalagem_padrao: number | null }
type Item = { id: string; produto_id: string; quantidade: number; regra_marca: string; marcas_aceitas: string[]; observacao: string | null; produtos: ProdutoItem }
type Versao = { id: number; versao: number; descricao: string; motivo: string | null; dados: Record<string, unknown> | null; criado_em: string }
type Filial = { id: string; nome: string }

const MIN_ANTECEDENCIA_MS = 30 * 60 * 1000

export function Cotacao() {
  const { id = '' } = useParams()
  const { emp, pode } = usePodeComprar()
  const navegar = useNavigate()
  const local = useLocation()
  const [c, setC] = useState<Cot | null>(null)
  const [naoEncontrada, setNaoEncontrada] = useState(false)
  const [itens, setItens] = useState<Item[]>([])
  const [dest, setDest] = useState<Set<string>>(new Set())
  const [carteira, setCarteira] = useState<Fornecedor[]>([])
  const [versoes, setVersoes] = useState<Versao[]>([])
  const [filiais, setFiliais] = useState<Filial[]>([])
  const [erro, setErro] = useState('')
  // Mensagem vinda de outra tela (ex.: pedidos emitidos no mapa).
  const [ok, setOk] = useState(() => (local.state as { ok?: string } | null)?.ok ?? '')
  const [importando, setImportando] = useState(false)

  const carregar = useCallback(async () => {
    const { data, error } = await supabase.from('cotacoes').select('*').eq('id', id).maybeSingle()
    if (error) return setErro(mensagemErro(error))
    if (!data) return setNaoEncontrada(true)
    const cot = data as Cot
    const [i, d, f, v, b] = await Promise.all([
      supabase.from('cotacao_itens').select('id, produto_id, quantidade, regra_marca, marcas_aceitas, observacao, produtos(descricao, marca, unidade, embalagem_padrao)').eq('cotacao_id', id).order('criado_em').limit(2000),
      supabase.from('cotacao_destinatarios').select('fornecedor_id').eq('cotacao_id', id),
      supabase.from('fornecedores').select('*').eq('organization_id', cot.organization_id).order('favorito', { ascending: false }).order('empresa').limit(1000),
      supabase.from('cotacao_versoes').select('id, versao, descricao, motivo, dados, criado_em').eq('cotacao_id', id).order('id', { ascending: false }),
      supabase.from('branches').select('id, nome').eq('organization_id', cot.organization_id).order('nome'),
    ])
    const falha = [i, d, f, v, b].find((r) => r.error)
    if (falha?.error) setErro(mensagemErro(falha.error))
    setC(cot)
    setItens((i.data as unknown as Item[] | null) ?? [])
    setDest(new Set(((d.data as { fornecedor_id: string }[] | null) ?? []).map((x) => x.fornecedor_id)))
    setCarteira((f.data as Fornecedor[] | null) ?? [])
    setVersoes((v.data as Versao[] | null) ?? [])
    setFiliais((b.data as Filial[] | null) ?? [])
  }, [id])

  useEffect(() => {
    void carregar()
  }, [carregar])

  if (naoEncontrada) return <div className="cartao vazio">Cotação não encontrada ou sem acesso. <Link to="/app/cotacoes">Voltar</Link></div>
  if (!c) return erro ? <Aviso tipo="erro">{erro}</Aviso> : <Carregando />
  if (emp && emp.id !== c.organization_id) return <div className="cartao vazio">Esta cotação é de outra empresa. Troque a empresa no topo da tela.</div>

  const rascunho = c.status === 'rascunho'
  const andamento = EM_ANDAMENTO.includes(c.status)
  const editavel = pode && rascunho

  async function executar(acao: PromiseLike<{ error: unknown }>, sucesso: string) {
    setErro('')
    setOk('')
    const { error } = await acao
    if (error) {
      setErro(mensagemErro(error))
      return false
    }
    setOk(sucesso)
    await carregar()
    return true
  }

  // Pendências para abrir (o servidor confere tudo de novo).
  const pendencias: string[] = []
  if (!c.responder_ate) pendencias.push('Defina o prazo final de resposta.')
  else if (new Date(c.responder_ate).getTime() < Date.now() + MIN_ANTECEDENCIA_MS) pendencias.push('O prazo de resposta precisa estar pelo menos 30 minutos no futuro.')
  if (c.preciso_receber_ate && c.preciso_receber_ate < hojeNoFuso(c.fuso)) pendencias.push('"Preciso receber até" está no passado.')
  if (!itens.length) pendencias.push('Inclua pelo menos um produto.')
  if (![...dest].some((f) => carteira.find((x) => x.id === f)?.ativo)) pendencias.push('Escolha pelo menos um fornecedor da carteira.')

  async function abrir() {
    if (!c) return
    if (!window.confirm(
      `Abrir a cotação nº ${c.numero}?\n\nDepois de aberta, itens e destinatários ficam congelados. Quantidades, "preciso receber até" e prorrogação do prazo ` +
      'continuam possíveis, sempre com nova versão registrada.\n\nDepois de abrir, gere o link de cada vendedor em "Links para os vendedores".',
    )) return
    await executar(supabase.rpc('abrir_cotacao', { p_cotacao: c.id }), 'Cotação aberta. Itens e destinatários estão congelados; mudanças agora geram versão.')
  }

  async function cancelar() {
    if (!c) return
    let motivo: string | null = null
    if (!rascunho) {
      motivo = window.prompt('Motivo do cancelamento (obrigatório):')
      if (motivo === null) return
    } else if (!window.confirm('Cancelar este rascunho?')) return
    await executar(supabase.rpc('cancelar_cotacao', { p_cotacao: c.id, p_motivo: motivo }), 'Cotação cancelada.')
  }

  async function duplicar() {
    if (!c) return
    const { data, error } = await supabase.rpc('duplicar_cotacao', { p_cotacao: c.id })
    if (error) return setErro(mensagemErro(error))
    setOk('')
    navegar(`/app/cotacoes/${String(data)}`)
  }

  return (
    <>
      <div className="pagina-cab">
        <div>
          <p className="fraco pequeno" style={{ margin: 0 }}><Link to="/app/cotacoes">Cotações</Link> / nº {c.numero}</p>
          <h1>{c.nome} <SeloStatus status={c.status} responderAte={c.responder_ate} /></h1>
          <p className="fraco" style={{ margin: 0 }}>
            {filiais.find((b) => b.id === c.branch_id)?.nome ?? 'Filial'} · {itens.length} item(ns) · {dest.size} fornecedor(es) · versão {c.versao}
          </p>
        </div>
        {pode && (
          <div className="linha">
            <button className="btn btn-sec" onClick={() => void duplicar()}><Copy size={18} aria-hidden="true" /> Duplicar</button>
            {(rascunho || andamento) && c.status !== 'parcialmente_fechada' && (
              <button className="btn btn-sec" onClick={() => void cancelar()}><X size={18} aria-hidden="true" /> Cancelar cotação</button>
            )}
          </div>
        )}
      </div>
      {erro && <Aviso tipo="erro">{erro}</Aviso>}
      {ok && <Aviso tipo="sucesso">{ok}</Aviso>}
      {c.status === 'cancelada' && <Aviso tipo="info">Cotação cancelada{c.motivo_cancelamento ? `: ${c.motivo_cancelamento}` : '.'}</Aviso>}

      <Datas c={c} editavel={editavel} andamento={andamento && pode} executar={executar} />
      {rascunho && <DadosGerais c={c} filiais={filiais} editavel={editavel} executar={executar} />}

      {importando && editavel && emp && (
        <ImportarItens c={c} itens={itens} onFechar={() => setImportando(false)} onConcluir={async (msg) => { setOk(msg); await carregar() }} />
      )}
      <Itens c={c} itens={itens} editavel={editavel} andamento={andamento && pode} executar={executar} onImportar={() => setImportando(true)} />
      <Destinatarios c={c} carteira={carteira} dest={dest} editavel={editavel} executar={executar} />
      {!rascunho && (
        <>
          <ConvitesPropostas c={c} itens={itens} carteira={carteira} dest={dest} pode={pode} comprador={emp?.nome_fantasia || emp?.razao_social || 'Comprador'} />
          <PedidosCotacao cotacaoId={c.id} numero={c.numero} fuso={c.fuso} carteira={carteira} pode={pode} versao={c.versao}
            comprador={emp?.nome_fantasia || emp?.razao_social || 'Comprador'} onMudou={carregar} />
        </>
      )}

      {editavel && (
        <section className="cartao" aria-labelledby="t-abrir">
          <h2 id="t-abrir">Abrir cotação</h2>
          {pendencias.length ? (
            <ul className="lista-pendencias">{pendencias.map((p) => <li key={p}><AlertTriangle size={16} aria-hidden="true" /> {p}</li>)}</ul>
          ) : (
            <p className="sinal-ok"><Check size={16} aria-hidden="true" /> Tudo pronto para abrir.</p>
          )}
          <p className="fraco pequeno">
            Ao abrir, a lista e os destinatários ficam congelados e cada mudança posterior gera uma versão no histórico.
            Depois de abrir, você gera um link privado para cada vendedor e envia por WhatsApp, e-mail ou copiando.
          </p>
          <button className="btn" disabled={pendencias.length > 0} onClick={() => void abrir()}><Send size={18} aria-hidden="true" /> Abrir cotação</button>
        </section>
      )}

      {versoes.length > 0 && <Historico versoes={versoes} c={c} itens={itens} />}
    </>
  )
}

type Executar = (acao: PromiseLike<{ error: unknown }>, sucesso: string) => Promise<boolean>

/** As três datas independentes (regra obrigatória do projeto). */
function Datas({ c, editavel, andamento, executar }: { c: Cot; editavel: boolean; andamento: boolean; executar: Executar }) {
  const [resp, setResp] = useState(c.responder_ate ? utcParaLocal(c.responder_ate, c.fuso) : '')
  const [fuso, setFuso] = useState(c.fuso)
  const [preciso, setPreciso] = useState(c.preciso_receber_ate ?? '')
  const [motivo, setMotivo] = useState('')
  const [erro, setErro] = useState('')
  useEffect(() => {
    setResp(c.responder_ate ? utcParaLocal(c.responder_ate, c.fuso) : '')
    setFuso(c.fuso)
    setPreciso(c.preciso_receber_ate ?? '')
    setMotivo('')
  }, [c])

  const hoje = hojeNoFuso(fuso)

  async function salvarRascunho(e: FormEvent) {
    e.preventDefault()
    setErro('')
    let iso: string | null = null
    if (resp) {
      iso = localParaUtc(resp, fuso)
      if (new Date(iso).getTime() < Date.now() + MIN_ANTECEDENCIA_MS) return setErro('O prazo de resposta precisa estar pelo menos 30 minutos no futuro.')
    }
    if (preciso && preciso < hoje) return setErro('"Preciso receber até" não pode estar no passado.')
    await executar(supabase.from('cotacoes').update({ responder_ate: iso, fuso, preciso_receber_ate: preciso || null }).eq('id', c.id), 'Datas salvas.')
  }

  async function prorrogar() {
    setErro('')
    if (!resp) return
    const iso = localParaUtc(resp, c.fuso)
    if (c.responder_ate && iso <= c.responder_ate) return setErro('Para mudar o prazo de resposta depois de aberta, só é possível prorrogar.')
    await executar(supabase.rpc('prorrogar_resposta', { p_cotacao: c.id, p_responder_ate: iso, p_motivo: motivo || null }), 'Prazo de resposta prorrogado (nova versão registrada).')
  }

  async function alterarNecessidade(nova: string | null) {
    setErro('')
    if (nova && nova < hoje) return setErro('A data não pode estar no passado.')
    await executar(
      supabase.rpc('alterar_necessidade_recebimento', { p_cotacao: c.id, p_data: nova, p_motivo: motivo || null }),
      nova ? '"Preciso receber até" atualizado. Nenhuma proposta é apagada ou escondida; as sinalizações serão recalculadas.' : '"Preciso receber até" removido.',
    )
  }

  return (
    <section className="cartao" aria-labelledby="t-datas">
      <div className="cartao-cab"><h2 id="t-datas"><CalendarClock size={20} aria-hidden="true" /> Datas</h2></div>
      {erro && <Aviso tipo="erro">{erro}</Aviso>}
      <div className="grade-3 datas">
        <div className="data-bloco">
          <h3>1. Prazo final de resposta <span className="selo">obrigatório</span></h3>
          <p className="fraco pequeno">Até quando os vendedores podem enviar proposta.</p>
          {editavel ? (
            <form onSubmit={salvarRascunho} id="form-datas">
              <label htmlFor="resp" className="sr-only">Data e hora</label>
              <input id="resp" type="datetime-local" value={resp} onChange={(e) => setResp(e.target.value)} />
              <label htmlFor="fuso" className="pequeno" style={{ display: 'block', marginTop: '.5rem' }}>Fuso horário</label>
              <select id="fuso" value={fuso} onChange={(e) => setFuso(e.target.value)}>
                {FUSOS.map((f) => <option key={f.valor} value={f.valor}>{f.rotulo}</option>)}
              </select>
            </form>
          ) : (
            <>
              <strong>{formatarNoFuso(c.responder_ate, c.fuso)}</strong>
              {andamento && (
                <div className="campo" style={{ marginTop: '.5rem' }}>
                  <label htmlFor="resp-novo" className="pequeno">Prorrogar para</label>
                  <input id="resp-novo" type="datetime-local" value={resp} onChange={(e) => setResp(e.target.value)} />
                  <button className="btn btn-sec" style={{ marginTop: '.5rem' }} onClick={() => void prorrogar()} disabled={!resp || (c.responder_ate ? localParaUtc(resp, c.fuso) <= c.responder_ate : false)}>Prorrogar</button>
                </div>
              )}
            </>
          )}
        </div>

        <div className="data-bloco">
          <h3>2. Preciso receber até <span className="selo">opcional</span></h3>
          <p className="fraco pequeno">Pode incluir, mudar ou remover a qualquer momento, inclusive depois das propostas. Só sinaliza e recalcula; nunca apaga nem esconde propostas.</p>
          {editavel ? (
            <div className="linha" style={{ flexWrap: 'nowrap' }}>
              <label htmlFor="preciso" className="sr-only">Preciso receber até</label>
              <input id="preciso" type="date" min={hoje} value={preciso} onChange={(e) => setPreciso(e.target.value)} form="form-datas" />
              {preciso && <button type="button" className="btn btn-sec" onClick={() => setPreciso('')}>Remover</button>}
            </div>
          ) : andamento ? (
            <>
              <p style={{ margin: '0 0 .5rem' }}><strong>{c.preciso_receber_ate ? dataBr(c.preciso_receber_ate) : 'Sem prazo exigido'}</strong></p>
              <div className="linha" style={{ flexWrap: 'nowrap' }}>
                <label htmlFor="preciso2" className="sr-only">Nova data</label>
                <input id="preciso2" type="date" min={hoje} value={preciso} onChange={(e) => setPreciso(e.target.value)} />
                <button className="btn btn-sec" disabled={!preciso || preciso === c.preciso_receber_ate} onClick={() => void alterarNecessidade(preciso)}>Salvar</button>
              </div>
              {c.preciso_receber_ate && <button className="btn btn-sec" style={{ marginTop: '.5rem' }} onClick={() => void alterarNecessidade(null)}>Remover prazo</button>}
            </>
          ) : (
            <strong>{c.preciso_receber_ate ? dataBr(c.preciso_receber_ate) : 'Sem prazo exigido'}</strong>
          )}
        </div>

        <div className="data-bloco">
          <h3>3. Data prevista de entrega <span className="selo">do vendedor</span></h3>
          <p className="fraco pequeno">
            Cada vendedor informa na proposta (por pedido ou por item), ou marca como “pendente de confirmação”. O sistema nunca inventa essa data.
          </p>
          <p className="fraco pequeno" style={{ margin: 0 }}>Aparece em “Propostas recebidas” quando os vendedores responderem.</p>
        </div>
      </div>
      {andamento && (
        <div className="campo" style={{ marginTop: '1rem', maxWidth: 520 }}>
          <label htmlFor="motivo-datas">Motivo da mudança (opcional, fica no histórico)</label>
          <input id="motivo-datas" value={motivo} maxLength={300} onChange={(e) => setMotivo(e.target.value)} />
        </div>
      )}
      {editavel && <button className="btn" style={{ marginTop: '1rem' }} type="submit" form="form-datas">Salvar datas</button>}
    </section>
  )
}

function DadosGerais({ c, filiais, editavel, executar }: { c: Cot; filiais: Filial[]; editavel: boolean; executar: Executar }) {
  const [f, setF] = useState({ nome: c.nome, branch_id: c.branch_id, categoria: c.categoria ?? '', condicoes: c.condicoes ?? '', observacoes: c.observacoes ?? '' })
  const [erro, setErro] = useState('')
  useEffect(() => setF({ nome: c.nome, branch_id: c.branch_id, categoria: c.categoria ?? '', condicoes: c.condicoes ?? '', observacoes: c.observacoes ?? '' }), [c])

  async function salvar(e: FormEvent) {
    e.preventDefault()
    if (f.nome.trim().length < 2) return setErro('Dê um nome à cotação.')
    setErro('')
    await executar(
      supabase.from('cotacoes').update({
        nome: f.nome.trim(), branch_id: f.branch_id, categoria: f.categoria || null,
        condicoes: f.condicoes.trim() || null, observacoes: f.observacoes.trim() || null,
      }).eq('id', c.id),
      'Dados salvos.',
    )
  }

  return (
    <section className="cartao" aria-labelledby="t-dados">
      <h2 id="t-dados">Dados da cotação</h2>
      {erro && <Aviso tipo="erro">{erro}</Aviso>}
      <form onSubmit={salvar} noValidate>
        <fieldset disabled={!editavel} style={{ border: 0, padding: 0, margin: 0 }}>
          <div className="grade-3">
            <div className="campo"><label htmlFor="d-nome">Nome</label><input id="d-nome" value={f.nome} maxLength={120} onChange={(e) => setF({ ...f, nome: e.target.value })} /></div>
            <div className="campo">
              <label htmlFor="d-filial">Filial</label>
              <select id="d-filial" value={f.branch_id} onChange={(e) => setF({ ...f, branch_id: e.target.value })}>
                {filiais.map((b) => <option key={b.id} value={b.id}>{b.nome}</option>)}
              </select>
            </div>
            <div className="campo">
              <label htmlFor="d-cat">Categoria</label>
              <select id="d-cat" value={f.categoria} onChange={(e) => setF({ ...f, categoria: e.target.value })}>
                <option value="">Várias</option>
                {CATEGORIAS.map((x) => <option key={x.valor} value={x.valor}>{x.rotulo}</option>)}
              </select>
            </div>
          </div>
          <div className="grade-2">
            <div className="campo"><label htmlFor="d-cond">Condições desejadas</label><textarea id="d-cond" rows={2} maxLength={500} placeholder="Ex.: pagamento 28 dias, entrega na doca 2" value={f.condicoes} onChange={(e) => setF({ ...f, condicoes: e.target.value })} /></div>
            <div className="campo"><label htmlFor="d-obs">Observações aos vendedores</label><textarea id="d-obs" rows={2} maxLength={1000} value={f.observacoes} onChange={(e) => setF({ ...f, observacoes: e.target.value })} /></div>
          </div>
          {editavel && <button className="btn">Salvar dados</button>}
        </fieldset>
      </form>
    </section>
  )
}

function Itens(props: { c: Cot; itens: Item[]; editavel: boolean; andamento: boolean; executar: Executar; onImportar: () => void }) {
  const { c, itens, editavel, andamento, executar } = props
  const [busca, setBusca] = useState('')
  const [achados, setAchados] = useState<(ProdutoItem & { id: string })[]>([])
  const [escolhido, setEscolhido] = useState<(ProdutoItem & { id: string }) | null>(null)
  const [qtd, setQtd] = useState('')
  const [filtro, setFiltro] = useState('')
  const [pagina, setPagina] = useState(0)
  const [alterando, setAlterando] = useState<{ item: Item; qtd: string; motivo: string } | null>(null)
  const [erro, setErro] = useState('')

  useEffect(() => {
    const t = termoBusca(busca)
    if (!editavel || t.length < 2) {
      setAchados([])
      return
    }
    const h = setTimeout(() => {
      void supabase
        .from('produtos')
        .select('id, descricao, marca, unidade, embalagem_padrao')
        .eq('organization_id', c.organization_id)
        .eq('ativo', true)
        .or(/^\d{8,14}$/.test(t) ? `gtin.eq.${t}` : `descricao.ilike.%${t}%,marca.ilike.%${t}%,codigo_interno.ilike.%${t}%`)
        .order('descricao')
        .limit(15)
        .then(({ data }) => setAchados((data as (ProdutoItem & { id: string })[] | null) ?? []))
    }, 250)
    return () => clearTimeout(h)
  }, [busca, editavel, c.organization_id])

  async function incluir(e: FormEvent) {
    e.preventDefault()
    if (!escolhido) return
    const n = Number(qtd)
    if (!Number.isInteger(n) || n < 1) return setErro('Quantidade inteira maior que zero.')
    setErro('')
    if (await executar(supabase.from('cotacao_itens').insert({ cotacao_id: c.id, produto_id: escolhido.id, quantidade: n }), `${escolhido.descricao} incluído.`)) {
      setEscolhido(null)
      setBusca('')
      setQtd('')
    }
  }

  async function atualizar(item: Item, mud: Partial<Pick<Item, 'quantidade' | 'regra_marca' | 'marcas_aceitas'>>) {
    await executar(supabase.from('cotacao_itens').update(mud).eq('id', item.id), 'Item atualizado.')
  }

  const f = filtro.trim().toLowerCase()
  const visiveis = itens.filter((i) => !f || i.produtos.descricao.toLowerCase().includes(f) || i.produtos.marca?.toLowerCase().includes(f))
  const POR = 100
  const paginas = Math.max(1, Math.ceil(visiveis.length / POR))

  return (
    <section className="cartao" aria-labelledby="t-itens">
      <div className="cartao-cab">
        <h2 id="t-itens">Produtos e quantidades ({itens.length})</h2>
        <div className="linha">
          {itens.length > 10 && (
            <div className="busca">
              <Search size={16} aria-hidden="true" />
              <label htmlFor="filtro-itens" className="sr-only">Filtrar itens</label>
              <input id="filtro-itens" placeholder="Filtrar itens" value={filtro} onChange={(e) => { setFiltro(e.target.value); setPagina(0) }} />
            </div>
          )}
          {editavel && <button className="btn btn-sec" onClick={props.onImportar}><FileUp size={18} aria-hidden="true" /> Importar lista</button>}
        </div>
      </div>
      {erro && <Aviso tipo="erro">{erro}</Aviso>}

      {editavel && (
        <form className="incluir-item" onSubmit={incluir}>
          <div className="campo" style={{ flex: 2, position: 'relative' }}>
            <label htmlFor="busca-item">Produto</label>
            {escolhido ? (
              <div className="linha" style={{ flexWrap: 'nowrap' }}>
                <strong>{escolhido.descricao}{escolhido.marca ? ` · ${escolhido.marca}` : ''}</strong>
                <button type="button" className="btn btn-sec" onClick={() => setEscolhido(null)}>Trocar</button>
              </div>
            ) : (
              <>
                <input id="busca-item" placeholder="Digite nome, marca, código ou EAN" autoComplete="off" value={busca} onChange={(e) => setBusca(e.target.value)} aria-controls="lista-achados" />
                {achados.length > 0 && (
                  <ul id="lista-achados" className="sugestoes" role="listbox" aria-label="Produtos encontrados">
                    {achados.map((p) => {
                      const ja = itens.some((i) => i.produto_id === p.id)
                      return (
                        <li key={p.id} role="option" aria-selected={false}>
                          <button type="button" disabled={ja} onClick={() => { setEscolhido(p); setQtd(p.embalagem_padrao ? String(p.embalagem_padrao) : '') ; setAchados([]) }}>
                            {p.descricao}{p.marca ? ` · ${p.marca}` : ''} <span className="fraco">({rotuloUnidade(p.unidade)})</span>{ja && <span className="fraco"> — já na lista</span>}
                          </button>
                        </li>
                      )
                    })}
                  </ul>
                )}
                {termoBusca(busca).length >= 2 && achados.length === 0 && (
                  <span className="ajuda">Nada encontrado. <Link to="/app/produtos">Cadastre o produto</Link> ou importe a lista.</span>
                )}
              </>
            )}
          </div>
          <div className="campo" style={{ flex: 1 }}>
            <label htmlFor="qtd-item">Quantidade {escolhido ? `(${rotuloUnidade(escolhido.unidade)})` : ''}</label>
            <input id="qtd-item" type="number" inputMode="numeric" min={1} step={1} value={qtd} onChange={(e) => setQtd(e.target.value)} />
          </div>
          <button className="btn" disabled={!escolhido || !qtd}><Plus size={18} aria-hidden="true" /> Incluir</button>
        </form>
      )}

      {itens.length === 0 ? (
        <p className="vazio">Nenhum produto na cotação ainda.</p>
      ) : (
        <div className="tabela-rolagem">
          <table>
            <thead>
              <tr><th>Produto</th><th className="num">Quantidade</th><th>Marca</th><th>Marcas aceitas</th><th><span className="sr-only">Ações</span></th></tr>
            </thead>
            <tbody>
              {visiveis.slice(pagina * POR, (pagina + 1) * POR).map((i) => (
                <tr key={i.id}>
                  <td>{i.produtos.descricao}{i.produtos.marca && <div className="pequeno fraco">{i.produtos.marca}</div>}</td>
                  <td className="num">
                    {editavel ? (
                      <input
                        aria-label={`Quantidade de ${i.produtos.descricao}`}
                        type="number" inputMode="numeric" min={1} step={1} style={{ width: 110 }}
                        defaultValue={i.quantidade}
                        onBlur={(e) => {
                          const n = Number(e.target.value)
                          if (Number.isInteger(n) && n >= 1 && n !== i.quantidade) void atualizar(i, { quantidade: n })
                          else e.target.value = String(i.quantidade)
                        }}
                      />
                    ) : (
                      <>{i.quantidade.toLocaleString('pt-BR')}</>
                    )}{' '}
                    <span className="fraco pequeno">{rotuloUnidade(i.produtos.unidade)}</span>
                  </td>
                  <td>
                    {editavel ? (
                      <select aria-label={`Regra de marca de ${i.produtos.descricao}`} value={i.regra_marca} style={{ width: 'auto' }}
                        onChange={(e) => {
                          const regra = e.target.value
                          if (regra === 'obrigatoria' && !i.marcas_aceitas.length) {
                            const m = i.produtos.marca ?? window.prompt('Marcas aceitas (separe por vírgula):') ?? ''
                            const lista = m.split(',').map((x) => x.trim()).filter(Boolean)
                            if (!lista.length) return
                            void atualizar(i, { regra_marca: regra, marcas_aceitas: lista })
                          } else void atualizar(i, { regra_marca: regra })
                        }}>
                        {REGRAS_MARCA.map((r) => <option key={r.valor} value={r.valor}>{r.rotulo}</option>)}
                      </select>
                    ) : REGRAS_MARCA.find((r) => r.valor === i.regra_marca)?.rotulo}
                  </td>
                  <td>
                    {editavel && i.regra_marca !== 'livre' ? (
                      <input aria-label={`Marcas aceitas de ${i.produtos.descricao}`} defaultValue={i.marcas_aceitas.join(', ')} placeholder="Marca A, Marca B"
                        onBlur={(e) => {
                          const lista = e.target.value.split(',').map((x) => x.trim()).filter(Boolean).slice(0, 20)
                          if (i.regra_marca === 'obrigatoria' && !lista.length) {
                            setErro('Marca obrigatória exige pelo menos uma marca aceita.')
                            e.target.value = i.marcas_aceitas.join(', ')
                            return
                          }
                          if (lista.join('|') !== i.marcas_aceitas.join('|')) void atualizar(i, { marcas_aceitas: lista })
                        }} />
                    ) : (
                      <span className="pequeno">{i.marcas_aceitas.join(', ') || <span className="fraco">—</span>}</span>
                    )}
                  </td>
                  <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                    {editavel && (
                      <button className="btn btn-icone" aria-label={`Remover ${i.produtos.descricao}`} onClick={() => void executar(supabase.from('cotacao_itens').delete().eq('id', i.id), 'Item removido.')}>
                        <Trash2 size={18} aria-hidden="true" />
                      </button>
                    )}
                    {andamento && <button className="btn btn-sec" onClick={() => setAlterando({ item: i, qtd: String(i.quantidade), motivo: '' })}>Alterar quantidade</button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {paginas > 1 && (
        <div className="linha" style={{ marginTop: '.5rem' }}>
          <button className="btn btn-sec" disabled={pagina === 0} onClick={() => setPagina((p) => p - 1)}>Anterior</button>
          <span className="fraco">Página {pagina + 1} de {paginas}</span>
          <button className="btn btn-sec" disabled={pagina + 1 >= paginas} onClick={() => setPagina((p) => p + 1)}>Próxima</button>
        </div>
      )}

      {alterando && (
        <aside className="painel-lateral" role="dialog" aria-modal="false" aria-labelledby="t-alt">
          <div className="cartao-cab">
            <h2 id="t-alt">Alterar quantidade</h2>
            <button className="btn btn-icone" onClick={() => setAlterando(null)} aria-label="Fechar"><X size={18} aria-hidden="true" /></button>
          </div>
          <p><strong>{alterando.item.produtos.descricao}</strong> — atual: {alterando.item.quantidade} {rotuloUnidade(alterando.item.produtos.unidade)}</p>
          <Aviso tipo="info">A mudança gera nova versão da cotação e fica no histórico. Os vendedores afetados serão avisados quando os convites estiverem ativos.</Aviso>
          <form onSubmit={async (e) => {
            e.preventDefault()
            const n = Number(alterando.qtd)
            if (!Number.isInteger(n) || n < 1) return setErro('Quantidade inteira maior que zero.')
            if (await executar(supabase.rpc('alterar_quantidade', { p_item: alterando.item.id, p_quantidade: n, p_motivo: alterando.motivo }), 'Quantidade alterada (nova versão registrada).')) setAlterando(null)
          }}>
            <div className="campo"><label htmlFor="alt-qtd">Nova quantidade</label><input id="alt-qtd" type="number" inputMode="numeric" min={1} step={1} value={alterando.qtd} onChange={(e) => setAlterando({ ...alterando, qtd: e.target.value })} /></div>
            <div className="campo"><label htmlFor="alt-mot">Motivo (obrigatório)</label><input id="alt-mot" value={alterando.motivo} maxLength={300} onChange={(e) => setAlterando({ ...alterando, motivo: e.target.value })} /></div>
            <button className="btn" disabled={alterando.motivo.trim().length < 3}>Salvar alteração</button>
          </form>
        </aside>
      )}
    </section>
  )
}

function ImportarItens({ c, itens, onFechar, onConcluir }: { c: Cot; itens: Item[]; onFechar: () => void; onConcluir: (msg: string) => Promise<void> }) {
  const [existentes, setExistentes] = useState<ProdutoExistente[] | null>(null)
  const [aceitarProvaveis, setAceitarProvaveis] = useState(false)
  const [erro, setErro] = useState('')
  useEffect(() => {
    todosProdutos(c.organization_id).then(setExistentes, (e: unknown) => setErro(mensagemErro(e)))
  }, [c.organization_id])

  const naCotacao = useMemo(() => new Set(itens.map((i) => i.produto_id)), [itens])

  async function confirmar(linhas: LinhaValidada[]): Promise<string | null> {
    try {
      const atuais = await todosProdutos(c.organization_id)
      const novos = linhas.filter((l) => {
        const m = corresponder(l.valores, atuais)
        return !(m && (m.confianca === 'alta' || aceitarProvaveis))
      })
      let criados: ProdutoExistente[] = []
      if (novos.length) {
        const { data, error } = await supabase
          .from('produtos')
          .insert(novos.map(({ valores: v }) => ({
            organization_id: c.organization_id, descricao: v.descricao, marca: v.marca, codigo_interno: v.codigo_interno,
            gtin: v.gtin, categoria: v.categoria === 'outros' && c.categoria ? c.categoria : v.categoria, unidade: v.unidade, embalagem_padrao: v.embalagem_padrao,
          })))
          .select('id, descricao, marca, codigo_interno, gtin')
        if (error) return mensagemErro(error)
        criados = (data as ProdutoExistente[] | null) ?? []
      }
      const paraIncluir: { cotacao_id: string; produto_id: string; quantidade: number }[] = []
      let jaEstavam = 0
      for (const l of linhas) {
        const m = corresponder(l.valores, atuais)
        // Já cadastrado (aceito) ou recém-criado a partir desta mesma linha.
        const pid = m && (m.confianca === 'alta' || aceitarProvaveis) ? m.produto.id : corresponder(l.valores, criados)?.produto.id
        if (!pid) continue
        if (naCotacao.has(pid) || paraIncluir.some((x) => x.produto_id === pid)) {
          jaEstavam++
          continue
        }
        paraIncluir.push({ cotacao_id: c.id, produto_id: pid, quantidade: l.valores.quantidade! })
      }
      if (paraIncluir.length) {
        const { error } = await supabase.from('cotacao_itens').insert(paraIncluir)
        if (error) return `${criados.length ? `${criados.length} produto(s) novo(s) foram cadastrados, mas ` : ''}os itens não entraram na cotação: ${mensagemErro(error)}`
      }
      await onConcluir(
        `${paraIncluir.length} item(ns) incluído(s) na cotação.` +
          (criados.length ? ` ${criados.length} produto(s) novo(s) cadastrado(s).` : '') +
          (jaEstavam ? ` ${jaEstavam} já estavam na cotação e foram mantidos com a quantidade atual.` : ''),
      )
      return null
    } catch (e) {
      return mensagemErro(e)
    }
  }

  if (erro) return <Aviso tipo="erro">{erro}</Aviso>
  if (!existentes) return <Carregando texto="Carregando produtos cadastrados…" />
  return (
    <>
      <label className="linha" style={{ gap: 6, marginBottom: '.5rem' }}>
        <input type="checkbox" checked={aceitarProvaveis} onChange={(e) => setAceitarProvaveis(e.target.checked)} />
        Usar correspondências prováveis (mesma descrição, marca não informada no arquivo)
      </label>
      <Importador
        titulo="Importar lista para a cotação"
        campos={['descricao', 'marca', 'codigo_interno', 'gtin', 'quantidade', 'unidade', 'categoria']}
        obrigatorios={['descricao', 'quantidade']}
        exigirQuantidade
        chaveRascunho={`conecta.importacao.cotacao.${c.id}`}
        extra={{
          cabecalho: 'Produto no cadastro',
          render: (l) => {
            const m = existentes && corresponder(l.valores, existentes)
            if (m && (m.confianca === 'alta' || aceitarProvaveis)) {
              return (
                <span className={m.confianca === 'alta' ? 'sinal-ok' : 'sinal-alerta'}>
                  <Check size={12} aria-hidden="true" /> {m.produto.descricao}{m.produto.marca ? ` · ${m.produto.marca}` : ''} <span className="fraco">({m.motivo})</span>
                  {naCotacao.has(m.produto.id) && <span className="fraco"> — já na cotação</span>}
                </span>
              )
            }
            return (
              <span className="fraco">
                novo: será cadastrado{m ? <> (provável: {m.produto.descricao}{m.produto.marca ? ` · ${m.produto.marca}` : ''})</> : null}
              </span>
            )
          },
        }}
        rotuloConfirmar={(n) => `Incluir ${n} linha(s) na cotação`}
        onConfirmar={confirmar}
        onFechar={onFechar}
      />
    </>
  )
}

function Destinatarios({ c, carteira, dest, editavel, executar }: { c: Cot; carteira: Fornecedor[]; dest: Set<string>; editavel: boolean; executar: Executar }) {
  const [soSugeridos, setSoSugeridos] = useState(Boolean(c.categoria))
  const ativos = carteira.filter((f) => f.ativo || dest.has(f.id))
  const sugerido = (f: Fornecedor) => !c.categoria || f.categorias.includes(c.categoria)
  const lista = editavel ? ativos.filter((f) => !soSugeridos || sugerido(f) || dest.has(f.id)) : ativos.filter((f) => dest.has(f.id))

  async function alternar(f: Fornecedor, marcar: boolean) {
    await executar(
      marcar
        ? supabase.from('cotacao_destinatarios').insert({ cotacao_id: c.id, fornecedor_id: f.id })
        : supabase.from('cotacao_destinatarios').delete().eq('cotacao_id', c.id).eq('fornecedor_id', f.id),
      marcar ? `${f.empresa} incluído.` : `${f.empresa} removido.`,
    )
  }

  return (
    <section className="cartao" aria-labelledby="t-dest">
      <div className="cartao-cab">
        <h2 id="t-dest">Fornecedores que vão cotar ({dest.size})</h2>
        {editavel && c.categoria && (
          <label className="linha" style={{ gap: 6 }}>
            <input type="checkbox" checked={soSugeridos} onChange={(e) => setSoSugeridos(e.target.checked)} /> só quem atende {rotuloCategoria(c.categoria)}
          </label>
        )}
      </div>
      <p className="fraco pequeno">
        Somente da sua carteira privada; você escolhe cada um. Cada vendedor verá apenas o próprio convite, nunca os concorrentes.
      </p>
      {carteira.length === 0 ? (
        <p className="vazio">Sua carteira está vazia. <Link to="/app/fornecedores">Cadastre fornecedores</Link>.</p>
      ) : lista.length === 0 ? (
        <p className="vazio">{editavel ? 'Nenhum fornecedor da carteira atende esta categoria. Desmarque o filtro para ver todos.' : 'Nenhum fornecedor escolhido.'}</p>
      ) : (
        <ul className="lista-dest">
          {lista.map((f) => (
            <li key={f.id}>
              <label className="linha" style={{ gap: 8, alignItems: 'flex-start' }}>
                {editavel && <input type="checkbox" checked={dest.has(f.id)} onChange={(e) => void alternar(f, e.target.checked)} />}
                <span>
                  <strong>{f.empresa}</strong>{f.favorito && <span className="selo" style={{ marginLeft: 6 }}>favorito</span>}
                  {c.categoria && sugerido(f) && <span className="selo selo-ok" style={{ marginLeft: 6 }}>atende {rotuloCategoria(c.categoria)}</span>}
                  {!f.ativo && <span className="selo selo-alerta" style={{ marginLeft: 6 }}>inativo</span>}
                  <div className="pequeno fraco">{[f.representante, f.categorias.map(rotuloCategoria).join(', '), f.dias_entrega].filter(Boolean).join(' · ') || '—'}</div>
                  {!f.email && !f.telefone && <div className="pequeno sinal-alerta"><AlertTriangle size={12} aria-hidden="true" /> sem e-mail nem telefone para o convite</div>}
                </span>
              </label>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function Historico({ versoes, c, itens }: { versoes: Versao[]; c: Cot; itens: Item[] }) {
  const nomeProduto = (pid: unknown) => itens.find((i) => i.produto_id === pid)?.produtos.descricao ?? 'produto'
  const detalhe = (v: Versao) => {
    const d = v.dados ?? {}
    if (v.descricao.startsWith('Quantidade')) return `${nomeProduto(d.produto_id)}: ${String(d.de)} → ${String(d.para)}`
    if (v.descricao.startsWith('Necessidade')) return `${d.de ? dataBr(String(d.de)) : 'sem prazo'} → ${d.para ? dataBr(String(d.para)) : 'sem prazo'}`
    if (v.descricao.startsWith('Prazo')) return `${formatarNoFuso(String(d.de), c.fuso)} → ${formatarNoFuso(String(d.para), c.fuso)}`
    if (v.descricao === 'Cotação aberta') return `${Array.isArray(d.itens) ? d.itens.length : 0} item(ns), ${Array.isArray(d.destinatarios) ? d.destinatarios.length : 0} fornecedor(es)`
    return ''
  }
  return (
    <section className="cartao" aria-labelledby="t-hist">
      <h2 id="t-hist"><History size={20} aria-hidden="true" /> Histórico de versões</h2>
      <div className="tabela-rolagem">
        <table>
          <thead><tr><th className="num">Versão</th><th>Quando</th><th>O que mudou</th><th>Detalhe</th><th>Motivo</th></tr></thead>
          <tbody>
            {versoes.map((v) => (
              <tr key={v.id}>
                <td className="num">{v.versao}</td>
                <td className="pequeno">{formatarNoFuso(v.criado_em, c.fuso)}</td>
                <td>{v.descricao}</td>
                <td className="pequeno">{detalhe(v)}</td>
                <td className="pequeno">{v.motivo ?? <span className="fraco">—</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}
