import { FileCheck2 } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Aviso, Carregando } from '../../components/ui'
import { brl } from '../../lib/dinheiro'
import { mensagemErro } from '../../lib/erros'
import { formatarNoFuso } from '../../lib/fuso'
import { bloqueiosEmissao, montarSnapshot, selecaoParaEnvio, type DadosMapa } from '../../lib/snapshotCotacao'
import { supabase } from '../../lib/supabase'
import { MapaBase, type AcoesMapa } from '../mapa/MapaCompras'
import { usePodeComprar } from './Produtos'

type Cot = {
  id: string; organization_id: string; numero: number; nome: string; status: string; versao: number; fuso: string
  responder_ate: string | null; preciso_receber_ate: string | null
}

const PODE_FECHAR = ['aberta', 'recebendo', 'analise', 'negociacao', 'aprovacao', 'parcialmente_fechada']

/** Mapa de compras com as propostas reais da cotação; daqui saem os pedidos. */
export function MapaCotacao() {
  const { id = '' } = useParams()
  const { pode } = usePodeComprar()
  const [c, setC] = useState<Cot | null>(null)
  const [dados, setDados] = useState<DadosMapa | null>(null)
  const [erro, setErro] = useState('')

  const carregar = useCallback(async () => {
    setErro('')
    const { data, error } = await supabase.from('cotacoes').select('id, organization_id, numero, nome, status, versao, fuso, responder_ate, preciso_receber_ate').eq('id', id).maybeSingle()
    if (error || !data) return setErro(error ? mensagemErro(error) : 'Cotação não encontrada ou sem acesso.')
    const cot = data as Cot
    const [i, p, pi, f, ped] = await Promise.all([
      supabase.from('cotacao_itens').select('id, quantidade, regra_marca, marcas_aceitas, produtos(descricao, marca)').eq('cotacao_id', id).order('criado_em').limit(2000),
      supabase.from('propostas').select('id, fornecedor_id, situacao, versao, vendedor_nome, pedido_minimo_centavos, frete_centavos, pagamento, entrega_prevista, valida_ate').eq('cotacao_id', id),
      supabase.from('proposta_itens').select('proposta_id, item_id, disponivel, marca, unidades_por_embalagem, preco_embalagem_centavos, estoque_unidades, entrega_prevista').eq('cotacao_id', id).limit(20000),
      supabase.from('fornecedores').select('id, empresa').eq('organization_id', cot.organization_id).limit(1000),
      supabase.from('pedido_itens').select('item_id, unidades, pedidos!inner(status)').eq('cotacao_id', id).in('pedidos.status', ['emitido', 'confirmado']).limit(20000),
    ])
    const falha = [i, p, pi, f, ped].find((x) => x.error)
    if (falha?.error) return setErro(mensagemErro(falha.error))
    const jaPedido: Record<string, number> = {}
    for (const x of (ped.data as { item_id: string; unidades: number }[] | null) ?? []) jaPedido[x.item_id] = (jaPedido[x.item_id] ?? 0) + x.unidades
    setC(cot)
    setDados({
      cotacao: { versao: cot.versao, fuso: cot.fuso },
      itens: (i.data as unknown as DadosMapa['itens'] | null) ?? [],
      propostas: (p.data as DadosMapa['propostas'] | null) ?? [],
      propostaItens: (pi.data as DadosMapa['propostaItens'] | null) ?? [],
      fornecedores: (f.data as DadosMapa['fornecedores'] | null) ?? [],
      jaPedido,
    })
  }, [id])

  useEffect(() => {
    void carregar()
  }, [carregar])

  const snapPara = useCallback((prazo: string | null) => montarSnapshot(dados!, prazo), [dados])

  if (erro) return <><Aviso tipo="erro">{erro}</Aviso><Link to={`/app/cotacoes/${id}`}>Voltar para a cotação</Link></>
  if (!c || !dados) return <Carregando texto="Montando o mapa…" />
  if (!pode) return <div className="cartao vazio">Só proprietários e compradores usam o mapa de compras.</div>

  const enviadas = dados.propostas.filter((p) => p.situacao === 'enviada').length
  const restantes = dados.itens.filter((i) => i.quantidade > (dados.jaPedido[i.id] ?? 0)).length
  const cabecalho = (
    <>
      <p className="fraco pequeno" style={{ margin: 0 }}>
        <Link to="/app/cotacoes">Cotações</Link> / <Link to={`/app/cotacoes/${c.id}`}>nº {c.numero}</Link> / Mapa
      </p>
      <h1>{c.nome}</h1>
      <p className="fraco" style={{ margin: 0 }}>
        {enviadas} proposta(s) · {restantes} de {dados.itens.length} produto(s) a comprar · versão {c.versao}
      </p>
    </>
  )

  if (!enviadas || !restantes) {
    return (
      <>
        <div className="pagina-cab"><div>{cabecalho}</div></div>
        <div className="cartao vazio">
          {!restantes ? 'Todos os produtos desta cotação já estão em pedidos.' : 'Nenhuma proposta recebida ainda. Envie os links aos vendedores na tela da cotação.'}{' '}
          <Link to={`/app/cotacoes/${c.id}`}>Voltar para a cotação</Link>
        </div>
      </>
    )
  }

  return (
    <MapaBase
      key={`${c.id}-${c.versao}`}
      snapPara={snapPara}
      prazoInicial={c.preciso_receber_ate ?? ''}
      chaveRascunho={`conecta.mapa.${c.id}`}
      nomeArquivo={`selecao-cotacao-${c.numero}.csv`}
      responderAte={formatarNoFuso(c.responder_ate, c.fuso)}
      cabecalho={cabecalho}
      aviso={
        <Aviso tipo="info">
          Monte a compra no mapa (ou aplique uma estratégia do simulador) e emita os pedidos. Mudar o “preciso receber até” aqui é só uma simulação;
          para gravar, altere na cotação. Itens já pedidos não aparecem mais.
        </Aviso>
      }
      acoes={(a) => <Emitir a={a} c={c} podeFechar={PODE_FECHAR.includes(c.status)} recarregar={carregar} />}
    />
  )
}

function Emitir({ a, c, podeFechar, recarregar }: { a: AcoesMapa; c: Cot; podeFechar: boolean; recarregar: () => Promise<void> }) {
  const navegar = useNavigate()
  const [enviando, setEnviando] = useState(false)
  const [erro, setErro] = useState('')
  const bloqueios = useMemo(() => bloqueiosEmissao(a.v, a.aloc), [a.v, a.aloc])
  if (!podeFechar) return null

  async function emitir() {
    const porGrupo = a.v.porGrupo.filter((g) => g.situacao !== 'sem_selecao')
    const semCobertura = a.v.porItem.filter((r) => r.falta > 0).length
    const texto =
      `Emitir ${porGrupo.length} pedido(s)?\n\n` +
      porGrupo.map((g) => `• ${g.fornecedor}: ${brl(g.mercadoria)} + frete ${brl(g.frete)} = ${brl(g.total)}`).join('\n') +
      `\n\nTotal: ${brl(a.v.total)}` +
      (semCobertura ? `\n\n${semCobertura} produto(s) ficam sem cobertura e continuam no mapa (cotação parcialmente fechada).` : '') +
      '\n\nCada fornecedor verá só o próprio pedido, pelo mesmo link da cotação, e poderá confirmar ou recusar.'
    if (!window.confirm(texto)) return
    setEnviando(true)
    setErro('')
    const { data, error } = await supabase.rpc('emitir_pedidos', { p_cotacao: c.id, p_versao: c.versao, p_selecao: selecaoParaEnvio(a.snap, a.aloc) })
    setEnviando(false)
    if (error) {
      setErro(mensagemErro(error))
      if (/Recarregue/.test(error.message)) await recarregar()
      return
    }
    a.limpar()
    const n = Array.isArray(data) ? data.length : 0
    navegar(`/app/cotacoes/${c.id}`, { state: { ok: `${n} pedido(s) emitido(s). Avise cada fornecedor para confirmar pelo link da cotação.` } })
  }

  return (
    <>
      <button className="btn" disabled={enviando || bloqueios.length > 0} onClick={() => void emitir()} title={bloqueios.join(' ') || undefined}>
        <FileCheck2 size={18} aria-hidden="true" /> {enviando ? 'Emitindo…' : 'Emitir pedidos'}
      </button>
      {erro && <div className="pendencias" role="alert"><Aviso tipo="erro">{erro}</Aviso></div>}
      {bloqueios.length > 0 && Object.keys(a.aloc).length > 0 && (
        <div className="pendencias pequeno sinal-alerta">Para emitir: {bloqueios.slice(0, 3).join(' ')}{bloqueios.length > 3 ? ` (+${bloqueios.length - 3})` : ''}</div>
      )}
    </>
  )
}
