import { AlertTriangle, Ban, Copy, Grid3x3, Link2, Mail, MessageCircle, RefreshCw } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Aviso } from '../../components/ui'
import { rotuloUnidade } from '../../lib/catalogo'
import { brl } from '../../lib/dinheiro'
import { mensagemErro } from '../../lib/erros'
import { dataBr, formatarNoFuso } from '../../lib/fuso'
import { linkVendedor, mensagemConvite, telefoneWhatsapp, urlEmail, urlWhatsapp } from '../../lib/proposta'
import { supabase, urlBase } from '../../lib/supabase'
import type { Fornecedor } from './Fornecedores'

type CotBase = {
  id: string; numero: number; nome: string; status: string; responder_ate: string | null; fuso: string
  versao: number; preciso_receber_ate: string | null
}
type ItemBase = { id: string; quantidade: number; produtos: { descricao: string; marca: string | null; unidade: string } }

type ConviteLinha = {
  id: string; fornecedor_id: string; criado_em: string; revogado_em: string | null
  primeiro_acesso_em: string | null; ultimo_acesso_em: string | null; acessos: number
}
export type PropostaLinha = {
  id: string; fornecedor_id: string; situacao: 'enviada' | 'recusada'; motivo_recusa: string | null; vendedor_nome: string
  pedido_minimo_centavos: number | null; frete_centavos: number | null; pagamento: string | null
  entrega_prevista: string | null; valida_ate: string | null; observacoes: string | null
  versao: number; cotacao_versao: number; enviada_em: string
}
export type PropostaItemLinha = {
  proposta_id: string; item_id: string; disponivel: boolean; marca: string | null; unidades_por_embalagem: number | null
  preco_embalagem_centavos: number | null; estoque_unidades: number | null; entrega_prevista: string | null; observacao: string | null
}

type Props = { c: CotBase; itens: ItemBase[]; carteira: Fornecedor[]; dest: Set<string>; pode: boolean; comprador: string }

/** Convites por link (Etapa 4) e propostas recebidas, dentro da tela da cotação. */
export function ConvitesPropostas({ c, itens, carteira, dest, pode, comprador }: Props) {
  const [convites, setConvites] = useState<ConviteLinha[]>([])
  const [propostas, setPropostas] = useState<PropostaLinha[]>([])
  const [pItens, setPItens] = useState<PropostaItemLinha[]>([])
  const [links, setLinks] = useState<Record<string, string>>({})
  const [erro, setErro] = useState('')
  const [ok, setOk] = useState('')

  const carregar = useCallback(async () => {
    const [cv, pr, pi] = await Promise.all([
      supabase.from('cotacao_convites').select('id, fornecedor_id, criado_em, revogado_em, primeiro_acesso_em, ultimo_acesso_em, acessos').eq('cotacao_id', c.id).order('criado_em', { ascending: false }),
      supabase.from('propostas').select('*').eq('cotacao_id', c.id),
      supabase.from('proposta_itens').select('proposta_id, item_id, disponivel, marca, unidades_por_embalagem, preco_embalagem_centavos, estoque_unidades, entrega_prevista, observacao').eq('cotacao_id', c.id).limit(20000),
    ])
    const falha = [cv, pr, pi].find((x) => x.error)
    if (falha?.error) setErro(mensagemErro(falha.error))
    setConvites((cv.data as ConviteLinha[] | null) ?? [])
    setPropostas((pr.data as PropostaLinha[] | null) ?? [])
    setPItens((pi.data as PropostaItemLinha[] | null) ?? [])
  }, [c.id])

  useEffect(() => {
    void carregar()
    // Propostas chegam a qualquer momento: atualiza a cada minuto e ao voltar para a aba.
    const t = setInterval(() => void carregar(), 60_000)
    const foco = () => void carregar()
    window.addEventListener('focus', foco)
    return () => {
      clearInterval(t)
      window.removeEventListener('focus', foco)
    }
  }, [carregar, c.versao])

  const aceita = ['aberta', 'recebendo', 'parcialmente_fechada'].includes(c.status) && !!c.responder_ate && new Date(c.responder_ate) > new Date()
  const destinatarios = carteira.filter((f) => dest.has(f.id))
  const prazo = formatarNoFuso(c.responder_ate, c.fuso)

  async function gerar(f: Fornecedor) {
    setErro('')
    setOk('')
    const ativo = convites.find((x) => x.fornecedor_id === f.id && !x.revogado_em)
    if (ativo && !window.confirm(`Gerar um novo link para ${f.empresa}?\n\nO link enviado antes deixa de funcionar. A proposta que ele já mandou continua valendo.`)) return
    const { data, error } = await supabase.rpc('gerar_link_vendedor', { p_cotacao: c.id, p_fornecedor: f.id })
    if (error) return setErro(mensagemErro(error))
    setLinks((l) => ({ ...l, [f.id]: linkVendedor(urlBase(), String(data)) }))
    setOk(`Link de ${f.empresa} criado. Envie agora: por segurança ele só aparece desta vez.`)
    await carregar()
  }

  async function revogar(f: Fornecedor, convite: ConviteLinha) {
    if (!window.confirm(`Revogar o link de ${f.empresa}? Ele deixa de funcionar na hora. A proposta já enviada continua valendo.`)) return
    setErro('')
    const { error } = await supabase.rpc('revogar_link_vendedor', { p_convite: convite.id })
    if (error) return setErro(mensagemErro(error))
    setLinks((l) => {
      const n = { ...l }
      delete n[f.id]
      return n
    })
    setOk(`Link de ${f.empresa} revogado.`)
    await carregar()
  }

  async function copiar(link: string) {
    try {
      await navigator.clipboard.writeText(link)
      setOk('Link copiado.')
    } catch {
      setErro('Não foi possível copiar automaticamente. Selecione o link e copie.')
    }
  }

  const enviadas = propostas.filter((p) => p.situacao === 'enviada')

  return (
    <>
      <section className="cartao" aria-labelledby="t-conv">
        <div className="cartao-cab">
          <h2 id="t-conv"><Link2 size={20} aria-hidden="true" /> Links para os vendedores</h2>
          <button className="btn btn-sec" onClick={() => void carregar()}><RefreshCw size={16} aria-hidden="true" /> Atualizar</button>
        </div>
        <p className="fraco pequeno">
          Cada vendedor recebe um link só dele, sem precisar de conta, e responde pelo celular até {prazo}.
          O link aparece uma única vez; se perder, gere outro (o anterior para de funcionar).
        </p>
        {erro && <Aviso tipo="erro">{erro}</Aviso>}
        {ok && <Aviso tipo="sucesso">{ok}</Aviso>}
        {!aceita && <Aviso tipo="info">A cotação não está recebendo propostas agora, então não é possível gerar links novos.</Aviso>}
        <ul className="convites">
          {destinatarios.map((f) => {
            const ativo = convites.find((x) => x.fornecedor_id === f.id && !x.revogado_em)
            const p = propostas.find((x) => x.fornecedor_id === f.id)
            const link = links[f.id]
            const tel = telefoneWhatsapp(f.telefone)
            const msg = link ? mensagemConvite({ comprador, numero: c.numero, nome: c.nome, prazo, link, contato: f.representante }) : ''
            const nItens = p ? pItens.filter((x) => x.proposta_id === p.id) : []
            return (
              <li key={f.id}>
                <div className="entre linha" style={{ alignItems: 'flex-start' }}>
                  <div>
                    <strong>{f.empresa}</strong>
                    <div className="pequeno fraco">{[f.representante, f.telefone, f.email].filter(Boolean).join(' · ') || 'sem contato cadastrado'}</div>
                    <div className="pequeno" style={{ marginTop: 4 }}>
                      {!ativo ? <span className="selo">sem link ativo</span>
                        : ativo.primeiro_acesso_em
                          ? <span className="selo selo-ok">abriu {formatarNoFuso(ativo.ultimo_acesso_em, c.fuso)} ({ativo.acessos}x)</span>
                          : <span className="selo">link criado {formatarNoFuso(ativo.criado_em, c.fuso)} · ainda não abriu</span>}{' '}
                      {!p ? <span className="selo">sem proposta</span>
                        : p.situacao === 'recusada'
                          ? <span className="selo selo-alerta">não vai cotar{p.motivo_recusa ? `: ${p.motivo_recusa}` : ''}</span>
                          : <span className="selo selo-ok">proposta v{p.versao} · {nItens.filter((x) => x.disponivel).length} com preço, {nItens.filter((x) => !x.disponivel).length} sem estoque, {itens.length - nItens.length} sem resposta</span>}
                      {p && p.cotacao_versao < c.versao && (
                        <span className="selo selo-alerta" style={{ marginLeft: 4 }}><AlertTriangle size={12} aria-hidden="true" /> respondeu a versão {p.cotacao_versao} (atual {c.versao})</span>
                      )}
                    </div>
                  </div>
                  {pode && aceita && (
                    <div className="linha">
                      <button className="btn btn-sec" onClick={() => void gerar(f)}><Link2 size={16} aria-hidden="true" /> {ativo ? 'Gerar novo link' : 'Gerar link'}</button>
                      {ativo && <button className="btn btn-sec" onClick={() => void revogar(f, ativo)}><Ban size={16} aria-hidden="true" /> Revogar</button>}
                    </div>
                  )}
                </div>
                {link && (
                  <div className="link-gerado">
                    <label htmlFor={`lk-${f.id}`} className="pequeno"><strong>Link de {f.empresa}</strong> (só aparece agora)</label>
                    <input id={`lk-${f.id}`} readOnly value={link} onFocus={(e) => e.target.select()} />
                    <div className="linha" style={{ marginTop: 8 }}>
                      <button className="btn btn-sec" onClick={() => void copiar(link)}><Copy size={16} aria-hidden="true" /> Copiar</button>
                      <a className="btn btn-sec" href={urlWhatsapp(tel, msg)} target="_blank" rel="noopener noreferrer">
                        <MessageCircle size={16} aria-hidden="true" /> WhatsApp{tel ? '' : ' (escolher contato)'}
                      </a>
                      {f.email && (
                        <a className="btn btn-sec" href={urlEmail(f.email, `Cotação nº ${c.numero} — ${comprador}`, msg)}>
                          <Mail size={16} aria-hidden="true" /> E-mail
                        </a>
                      )}
                    </div>
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      </section>

      {enviadas.length > 0 && (
        <Comparativo c={c} itens={itens} propostas={enviadas} pItens={pItens} carteira={carteira} />
      )}
    </>
  )
}

function Comparativo({ c, itens, propostas, pItens, carteira }: { c: CotBase; itens: ItemBase[]; propostas: PropostaLinha[]; pItens: PropostaItemLinha[]; carteira: Fornecedor[] }) {
  const nome = (id: string) => carteira.find((f) => f.id === id)?.empresa ?? 'Fornecedor'
  const mapa = useMemo(() => {
    const m = new Map<string, PropostaItemLinha>()
    for (const x of pItens) m.set(`${x.proposta_id}|${x.item_id}`, x)
    return m
  }, [pItens])
  const unit = (x: PropostaItemLinha | undefined) =>
    x?.disponivel && x.preco_embalagem_centavos && x.unidades_por_embalagem ? x.preco_embalagem_centavos / x.unidades_por_embalagem : null

  return (
    <section className="cartao" aria-labelledby="t-comp">
      <div className="cartao-cab">
        <h2 id="t-comp">Propostas recebidas ({propostas.length})</h2>
        <Link className="btn" to={`/app/cotacoes/${c.id}/mapa`}><Grid3x3 size={18} aria-hidden="true" /> Abrir mapa de compras</Link>
      </div>
      <p className="fraco pequeno">
        Preço por unidade de cada vendedor; o menor de cada linha fica em destaque. Menor preço unitário nem sempre é a compra mais barata:
        pedido mínimo, frete e embalagens mudam o total.
      </p>
      <div className="tabela-rolagem">
        <table>
          <thead>
            <tr>
              <th>Produto</th>
              <th className="num">Qtd.</th>
              {propostas.map((p) => <th key={p.id}>{nome(p.fornecedor_id)}<div className="pequeno fraco">v{p.versao} · {p.vendedor_nome}</div></th>)}
            </tr>
          </thead>
          <tbody>
            {itens.map((i) => {
              const precos = propostas.map((p) => unit(mapa.get(`${p.id}|${i.id}`))).filter((v): v is number => v != null)
              const menor = precos.length ? Math.min(...precos) : null
              return (
                <tr key={i.id}>
                  <td>{i.produtos.descricao}{i.produtos.marca && <div className="pequeno fraco">{i.produtos.marca}</div>}</td>
                  <td className="num">{i.quantidade.toLocaleString('pt-BR')} {rotuloUnidade(i.produtos.unidade)}</td>
                  {propostas.map((p) => {
                    const x = mapa.get(`${p.id}|${i.id}`)
                    const u = unit(x)
                    if (!x) return <td key={p.id} className="fraco pequeno">pendente</td>
                    if (!x.disponivel) return <td key={p.id} className="fraco pequeno">não tem</td>
                    return (
                      <td key={p.id} className={u != null && u === menor && precos.length > 1 ? 'melhor' : undefined}>
                        {u != null ? brl(Math.round(u)) : '—'}
                        <div className="pequeno fraco">
                          {x.unidades_por_embalagem}/emb. · {x.marca ?? 'marca não informada'}
                          {x.estoque_unidades != null && x.estoque_unidades < i.quantidade && <> · <span className="sinal-alerta">estoque {x.estoque_unidades}</span></>}
                          {x.estoque_unidades == null && ' · estoque não informado'}
                          {x.entrega_prevista && ` · entrega ${dataBr(x.entrega_prevista)}`}
                        </div>
                      </td>
                    )
                  })}
                </tr>
              )
            })}
          </tbody>
          <tfoot>
            <tr><th colSpan={2}>Pedido mínimo</th>{propostas.map((p) => <td key={p.id}>{p.pedido_minimo_centavos != null ? brl(p.pedido_minimo_centavos) : <span className="sinal-alerta">não informado</span>}</td>)}</tr>
            <tr><th colSpan={2}>Frete</th>{propostas.map((p) => <td key={p.id}>{p.frete_centavos != null ? (p.frete_centavos === 0 ? 'grátis' : brl(p.frete_centavos)) : <span className="sinal-alerta">não informado</span>}</td>)}</tr>
            <tr><th colSpan={2}>Pagamento</th>{propostas.map((p) => <td key={p.id}>{p.pagamento ?? '—'}</td>)}</tr>
            <tr>
              <th colSpan={2}>Entrega prevista</th>
              {propostas.map((p) => {
                const atrasa = p.entrega_prevista && c.preciso_receber_ate && p.entrega_prevista > c.preciso_receber_ate
                return (
                  <td key={p.id}>
                    {p.entrega_prevista ? dataBr(p.entrega_prevista) : <span className="sinal-alerta">pendente de confirmação</span>}
                    {atrasa && <div className="pequeno sinal-alerta"><AlertTriangle size={12} aria-hidden="true" /> depois de {dataBr(c.preciso_receber_ate)}</div>}
                  </td>
                )
              })}
            </tr>
            <tr><th colSpan={2}>Válida até</th>{propostas.map((p) => <td key={p.id}>{p.valida_ate ? dataBr(p.valida_ate) : '—'}</td>)}</tr>
            <tr><th colSpan={2}>Enviada em</th>{propostas.map((p) => <td key={p.id} className="pequeno">{formatarNoFuso(p.enviada_em, c.fuso)}</td>)}</tr>
            {propostas.some((p) => p.observacoes) && (
              <tr><th colSpan={2}>Observações</th>{propostas.map((p) => <td key={p.id} className="pequeno">{p.observacoes ?? '—'}</td>)}</tr>
            )}
          </tfoot>
        </table>
      </div>
    </section>
  )
}
