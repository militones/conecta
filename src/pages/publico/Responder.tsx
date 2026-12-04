import { AlertTriangle, CalendarClock, Check, Lock, Send, X } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useParams } from 'react-router-dom'
import { Aviso, Carregando } from '../../components/ui'
import { normalizar, rotuloUnidade } from '../../lib/catalogo'
import { brl, reaisParaCentavos } from '../../lib/dinheiro'
import { mensagemErro } from '../../lib/erros'
import { dataBr, formatarNoFuso, hojeNoFuso } from '../../lib/fuso'
import {
  montarEnvio, precoUnidade, rascunhoInicial, resumoRascunho,
  type Convite, type ErrosProposta, type ItemConvite, type Rascunho, type RascunhoItem,
} from '../../lib/proposta'
import { supabase } from '../../lib/supabase'
import { LayoutPublico } from './LayoutPublico'
import { PedidosVendedor } from './PedidosVendedor'

type Guardado = { versaoCotacao: number; salvoEm: string; rascunho: Rascunho }

const chaveLocal = (token: string) => `conecta.proposta.${token.slice(0, 24)}`

function lerLocal(token: string): Guardado | null {
  try {
    const g = JSON.parse(localStorage.getItem(chaveLocal(token)) ?? 'null') as Guardado | null
    return g && typeof g === 'object' && g.rascunho && typeof g.rascunho === 'object' ? g : null
  } catch {
    return null
  }
}

/** Página do vendedor: abre pelo link privado, sem login, e responde pelo celular. */
export function Responder() {
  const { token = '' } = useParams()
  const [conv, setConv] = useState<Convite | null>(null)
  const [r, setR] = useState<Rascunho | null>(null)
  const [erroCarga, setErroCarga] = useState('')
  const [recuperado, setRecuperado] = useState(false)

  const carregar = useCallback(async () => {
    setErroCarga('')
    const { data, error } = await supabase.rpc('vendedor_abrir', { p_token: token })
    if (error) return setErroCarga(mensagemErro(error))
    const c = data as Convite
    const local = lerLocal(token)
    const enviadaEm = c.proposta?.enviada_em ?? ''
    // Rascunho deste aparelho vale se for mais novo que o último envio.
    if (local && local.salvoEm > enviadaEm && c.cotacao.aceita_respostas) {
      const base = rascunhoInicial(c)
      setR({ ...base, ...local.rascunho, itens: { ...base.itens, ...pick(local.rascunho.itens, Object.keys(base.itens)) } })
      setRecuperado(true)
    } else {
      setR(rascunhoInicial(c))
      setRecuperado(false)
    }
    setConv(c)
  }, [token])

  useEffect(() => {
    void carregar()
  }, [carregar])

  // Guarda o que foi digitado neste aparelho (sinal fraco, aba fechada...).
  const primeiro = useRef(true)
  useEffect(() => {
    if (!r || !conv) return
    if (primeiro.current) {
      primeiro.current = false
      return
    }
    const t = setTimeout(() => {
      try {
        localStorage.setItem(chaveLocal(token), JSON.stringify({ versaoCotacao: conv.cotacao.versao, salvoEm: new Date().toISOString(), rascunho: r } satisfies Guardado))
      } catch {
        /* armazenamento cheio ou bloqueado: segue sem rascunho local */
      }
    }, 400)
    return () => clearTimeout(t)
  }, [r, conv, token])

  return (
    <LayoutPublico mostrarAcoes={false}>
      <div className="responder">
        {erroCarga ? (
          <div className="cartao">
            <Aviso tipo="erro">{erroCarga}</Aviso>
            <p className="fraco">
              Peça um novo link ao comprador. Por segurança, cada link é pessoal e deixa de funcionar quando o comprador gera outro ou o revoga.
            </p>
          </div>
        ) : !conv || !r ? (
          <Carregando texto="Abrindo a cotação…" />
        ) : (
          <Formulario conv={conv} r={r} setR={setR} token={token} recuperado={recuperado} recarregar={carregar} />
        )}
      </div>
    </LayoutPublico>
  )
}

function pick<T>(o: Record<string, T> | undefined, chaves: string[]): Record<string, T> {
  const out: Record<string, T> = {}
  for (const k of chaves) if (o?.[k]) out[k] = o[k]
  return out
}

type FormProps = {
  conv: Convite
  r: Rascunho
  setR: (f: (r: Rascunho | null) => Rascunho | null) => void
  token: string
  recuperado: boolean
  recarregar: () => Promise<void>
}

function Formulario({ conv, r, setR, token, recuperado, recarregar }: FormProps) {
  const c = conv.cotacao
  const [erros, setErros] = useState<ErrosProposta>({ geral: [], itens: {} })
  const [erroEnvio, setErroEnvio] = useState('')
  const [ok, setOk] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [filtro, setFiltro] = useState<'todos' | 'pendentes'>('todos')
  const [recusando, setRecusando] = useState(false)
  const [motivo, setMotivo] = useState('')
  const topo = useRef<HTMLDivElement>(null)
  const hoje = hojeNoFuso(c.fuso)
  const aberta = c.aceita_respostas
  const resumo = resumoRascunho(conv, r)
  const p = conv.proposta
  const mudancasDepois = p ? conv.mudancas.filter((m) => m.versao > p.cotacao_versao) : []

  const alterar = (campo: keyof Rascunho, valor: string | boolean) => setR((x) => (x ? { ...x, [campo]: valor } : x))
  const alterarItem = (id: string, parcial: Partial<RascunhoItem>) =>
    setR((x) => (x ? { ...x, itens: { ...x.itens, [id]: { ...x.itens[id]!, ...parcial } } } : x))

  const lista = useMemo(
    () => (filtro === 'pendentes' ? conv.itens.filter((i) => r.itens[i.id]?.disponivel == null) : conv.itens),
    [filtro, conv.itens, r.itens],
  )

  async function enviar(dados: object, sucesso: string) {
    setEnviando(true)
    setErroEnvio('')
    setOk('')
    const { error } = await supabase.rpc('vendedor_enviar', { p_token: token, p_dados: dados })
    setEnviando(false)
    if (error) {
      setErroEnvio(mensagemErro(error))
      topo.current?.scrollIntoView({ behavior: 'smooth' })
      return
    }
    try {
      localStorage.removeItem(chaveLocal(token))
    } catch {
      /* ignora */
    }
    await recarregar()
    setOk(sucesso)
    topo.current?.scrollIntoView({ behavior: 'smooth' })
  }

  async function enviarProposta() {
    const m = montarEnvio(conv, r, hoje)
    setErros(m.erros)
    if (!m.dados) {
      setErroEnvio('Confira os campos destacados.')
      topo.current?.scrollIntoView({ behavior: 'smooth' })
      return
    }
    const faltam = resumo.itens - resumo.respondidos
    const texto =
      `Enviar proposta para ${conv.comprador.empresa}?\n\n${resumo.tem} item(ns) com preço, ${resumo.respondidos - resumo.tem} sem estoque` +
      (faltam ? `, ${faltam} sem resposta (ficam como pendentes)` : '') +
      `.\n\nVocê pode corrigir e reenviar até ${formatarNoFuso(c.responder_ate, c.fuso)}.`
    if (!window.confirm(texto)) return
    await enviar(m.dados, p ? 'Proposta atualizada. O comprador já foi avisado.' : 'Proposta enviada. O comprador já foi avisado.')
  }

  async function recusar() {
    if (r.vendedor_nome.trim().length < 2) {
      setErros({ geral: ['Informe seu nome.'], itens: {} })
      return
    }
    await enviar(
      { cotacao_versao: c.versao, vendedor_nome: r.vendedor_nome.trim(), recusar: true, motivo_recusa: motivo.trim() || null },
      'Registramos que você não vai cotar desta vez. Se mudar de ideia, preencha e envie a proposta até o prazo.',
    )
    setRecusando(false)
  }

  return (
    <>
      <div ref={topo} />
      <section className="cartao" aria-labelledby="t-conv">
        <p className="fraco pequeno" style={{ margin: 0 }}>Convite privado para {conv.fornecedor.empresa}</p>
        <h1 id="t-conv" style={{ margin: '.25rem 0' }}>Cotação nº {c.numero} — {c.nome}</h1>
        <p style={{ margin: 0 }}>
          <strong>{conv.comprador.empresa}</strong> · {conv.comprador.filial}
          {conv.comprador.cidade ? ` · ${conv.comprador.cidade}${conv.comprador.uf ? `/${conv.comprador.uf}` : ''}` : ''}
        </p>
        <p className="pequeno fraco" style={{ display: 'flex', gap: 6, alignItems: 'flex-start', marginTop: '.5rem' }}>
          <Lock size={14} aria-hidden="true" style={{ flex: 'none', marginTop: 3 }} />
          <span>Só você vê este convite. Concorrentes não veem seus preços, e você não vê os deles.</span>
        </p>
      </section>

      <PedidosVendedor token={token} fuso={c.fuso} nomePadrao={r.vendedor_nome} />

      {erroEnvio && <Aviso tipo="erro">{erroEnvio}</Aviso>}
      {ok && <Aviso tipo="sucesso">{ok}</Aviso>}
      {recuperado && aberta && <Aviso tipo="info">Recuperamos o que você tinha digitado neste aparelho e ainda não enviou.</Aviso>}
      {!aberta && (
        <Aviso tipo="alerta">
          {c.status === 'cancelada'
            ? 'Esta cotação foi cancelada pelo comprador. Não é mais possível enviar proposta.'
            : new Date(c.responder_ate) <= new Date()
              ? 'O prazo de resposta terminou. Você pode consultar o que enviou, mas não alterar.'
              : 'Esta cotação não está mais recebendo propostas.'}
        </Aviso>
      )}
      {p && (
        <Aviso tipo={p.situacao === 'recusada' ? 'info' : 'sucesso'}>
          {p.situacao === 'recusada'
            ? `Você informou que não vai cotar (${formatarNoFuso(p.enviada_em, c.fuso)}).`
            : `Proposta enviada — versão ${p.versao}, em ${formatarNoFuso(p.enviada_em, c.fuso)}.`}
          {aberta && ' Você pode corrigir e reenviar até o prazo.'}
        </Aviso>
      )}
      {mudancasDepois.length > 0 && (
        <Aviso tipo="alerta">
          O comprador alterou a cotação depois do seu último envio:
          <ul style={{ margin: '.25rem 0 0', paddingLeft: '1.1rem' }}>
            {mudancasDepois.map((m) => <li key={m.versao}>{m.descricao} ({formatarNoFuso(m.criado_em, c.fuso)})</li>)}
          </ul>
          Confira as quantidades abaixo e reenvie a proposta.
        </Aviso>
      )}

      <section className="cartao" aria-labelledby="t-prazos">
        <h2 id="t-prazos"><CalendarClock size={20} aria-hidden="true" /> Prazos</h2>
        <dl className="prazos">
          <div><dt>Responder até</dt><dd><strong>{formatarNoFuso(c.responder_ate, c.fuso)}</strong></dd></div>
          <div><dt>Comprador precisa receber até</dt><dd>{c.preciso_receber_ate ? dataBr(c.preciso_receber_ate) : 'Sem data exigida'}</dd></div>
        </dl>
        {(c.condicoes || c.observacoes) && (
          <div className="pequeno">
            {c.condicoes && <p style={{ margin: '.5rem 0 0' }}><strong>Condições do comprador:</strong> {c.condicoes}</p>}
            {c.observacoes && <p style={{ margin: '.5rem 0 0' }}><strong>Observações:</strong> {c.observacoes}</p>}
          </div>
        )}
      </section>

      <fieldset disabled={!aberta || enviando} className="sem-borda">
        <section className="cartao" aria-labelledby="t-itens">
          <div className="cartao-cab">
            <h2 id="t-itens">Produtos ({conv.itens.length})</h2>
            <div className="alternar" role="group" aria-label="Filtrar produtos">
              <button type="button" aria-pressed={filtro === 'todos'} onClick={() => setFiltro('todos')}>Todos</button>
              <button type="button" aria-pressed={filtro === 'pendentes'} onClick={() => setFiltro('pendentes')}>Sem resposta ({resumo.itens - resumo.respondidos})</button>
            </div>
          </div>
          <p className="fraco pequeno">
            Para cada produto, toque em <strong>Tenho</strong> e informe o preço da embalagem, ou em <strong>Não tenho</strong>.
            Produto sem resposta fica como pendente.
          </p>
          {lista.length === 0 && <p className="vazio">Todos os produtos foram respondidos.</p>}
          <ul className="itens-vendedor">
            {lista.map((i) => (
              <ItemVendedor key={i.id} i={i} x={r.itens[i.id]!} erros={erros.itens[i.id]} hoje={hoje} alterar={(parcial) => alterarItem(i.id, parcial)} />
            ))}
          </ul>
        </section>

        <section className="cartao" aria-labelledby="t-cond">
          <h2 id="t-cond">Condições do pedido</h2>
          {erros.geral.length > 0 && (
            <ul className="lista-pendencias" role="alert">
              {erros.geral.map((e) => <li key={e}><AlertTriangle size={16} aria-hidden="true" /> {e}</li>)}
            </ul>
          )}
          <div className="grade-2">
            <div className="campo">
              <label htmlFor="v-nome">Seu nome</label>
              <input id="v-nome" autoComplete="name" maxLength={120} value={r.vendedor_nome} onChange={(e) => alterar('vendedor_nome', e.target.value)} />
            </div>
            <div className="campo">
              <label htmlFor="v-pag">Condição de pagamento</label>
              <input id="v-pag" maxLength={120} placeholder="ex.: 28 dias, boleto" value={r.pagamento} onChange={(e) => alterar('pagamento', e.target.value)} />
            </div>
            <div className="campo">
              <label htmlFor="v-min">Pedido mínimo (R$)</label>
              <input id="v-min" inputMode="decimal" placeholder="0 = sem mínimo" value={r.pedido_minimo} onChange={(e) => alterar('pedido_minimo', e.target.value)} />
              <span className="ajuda">Valor da mercadoria, sem frete.</span>
            </div>
            <div className="campo">
              <label htmlFor="v-frete">Frete (R$)</label>
              <input id="v-frete" inputMode="decimal" placeholder="0 = frete grátis" value={r.frete} onChange={(e) => alterar('frete', e.target.value)} />
              <span className="ajuda">Valor cobrado por pedido.</span>
            </div>
            <div className="campo">
              <label htmlFor="v-entrega">Data prevista de entrega</label>
              <input id="v-entrega" type="date" min={hoje} value={r.entrega} disabled={r.entrega_pendente} onChange={(e) => alterar('entrega', e.target.value)} />
              <label className="linha pequeno" style={{ gap: 6, fontWeight: 400 }}>
                <input type="checkbox" style={{ width: 'auto', minHeight: 0 }} checked={r.entrega_pendente} onChange={(e) => alterar('entrega_pendente', e.target.checked)} />
                Pendente de confirmação
              </label>
            </div>
            <div className="campo">
              <label htmlFor="v-valida">Proposta válida até</label>
              <input id="v-valida" type="date" min={hoje} value={r.valida_ate} onChange={(e) => alterar('valida_ate', e.target.value)} />
            </div>
          </div>
          <div className="campo">
            <label htmlFor="v-obs">Observações (opcional)</label>
            <textarea id="v-obs" maxLength={1000} value={r.observacoes} onChange={(e) => alterar('observacoes', e.target.value)} />
          </div>
        </section>

        {aberta && (
          <section className="cartao" aria-labelledby="t-recusa">
            <h2 id="t-recusa" className="pequeno" style={{ fontSize: '1rem' }}>Não vai cotar desta vez?</h2>
            {recusando ? (
              <>
                <div className="campo">
                  <label htmlFor="v-motivo">Motivo (opcional)</label>
                  <input id="v-motivo" maxLength={300} value={motivo} onChange={(e) => setMotivo(e.target.value)} />
                </div>
                <div className="linha">
                  <button type="button" className="btn btn-perigo" onClick={() => void recusar()}><X size={18} aria-hidden="true" /> Confirmar que não vou cotar</button>
                  <button type="button" className="btn btn-sec" onClick={() => setRecusando(false)}>Voltar</button>
                </div>
              </>
            ) : (
              <button type="button" className="btn btn-sec" onClick={() => setRecusando(true)}>Avisar o comprador que não vou cotar</button>
            )}
          </section>
        )}
      </fieldset>

      {aberta && (
        <div className="rodape-envio" role="region" aria-label="Enviar proposta">
          <div className="pequeno">
            <strong>{resumo.respondidos} de {resumo.itens}</strong> respondidos · {resumo.tem} com preço
            <br />
            Total estimado: <strong>{brl(resumo.total)}</strong>{!resumo.totalCompleto && ' (incompleto)'}
          </div>
          <button className="btn" disabled={enviando || resumo.respondidos === 0} onClick={() => void enviarProposta()}>
            <Send size={18} aria-hidden="true" /> {enviando ? 'Enviando…' : p?.situacao === 'enviada' ? 'Reenviar' : 'Enviar proposta'}
          </button>
        </div>
      )}
    </>
  )
}

function ItemVendedor({ i, x, erros, hoje, alterar }: { i: ItemConvite; x: RascunhoItem; erros?: string[]; hoje: string; alterar: (p: Partial<RascunhoItem>) => void }) {
  const emb = Number(x.emb.replace(/\./g, ''))
  const preco = reaisParaCentavos(x.preco)
  const calcula = x.disponivel && emb > 0 && Number.isInteger(emb) && preco && !Number.isNaN(preco)
  const embs = calcula ? Math.ceil(i.quantidade / emb) : 0
  const sobra = calcula ? embs * emb - i.quantidade : 0
  const marcaFora = i.regra_marca === 'obrigatoria' && x.marca && !i.marcas_aceitas.some((m) => normalizar(m) === normalizar(x.marca))
  const id = `it-${i.id}`
  return (
    <li className={`item-vendedor${x.disponivel === true ? ' tem' : x.disponivel === false ? ' nao-tem' : ''}`} aria-labelledby={`${id}-t`}>
      <div className="entre linha" style={{ alignItems: 'flex-start' }}>
        <div>
          <strong id={`${id}-t`}>{i.descricao}</strong>
          <div className="pequeno fraco">
            {[i.marca && `ref.: ${i.marca}`, i.gtin && `EAN ${i.gtin}`].filter(Boolean).join(' · ')}
          </div>
        </div>
        <div className="qtd">
          <strong>{i.quantidade.toLocaleString('pt-BR')}</strong> <span className="pequeno">{rotuloUnidade(i.unidade)}</span>
        </div>
      </div>
      {i.regra_marca !== 'livre' && (
        <p className="pequeno" style={{ margin: '.25rem 0 0' }}>
          <span className={i.regra_marca === 'obrigatoria' ? 'selo selo-alerta' : 'selo'}>
            marca {i.regra_marca === 'obrigatoria' ? 'obrigatória' : 'preferencial'}
          </span>{' '}
          {i.marcas_aceitas.join(', ')}
        </p>
      )}
      {i.observacao && <p className="pequeno fraco" style={{ margin: '.25rem 0 0' }}>{i.observacao}</p>}

      <div className="alternar" role="group" aria-label={`Disponibilidade de ${i.descricao}`} style={{ marginTop: '.5rem' }}>
        <button type="button" aria-pressed={x.disponivel === true} onClick={() => alterar({ disponivel: true })}><Check size={16} aria-hidden="true" /> Tenho</button>
        <button type="button" aria-pressed={x.disponivel === false} onClick={() => alterar({ disponivel: false })}><X size={16} aria-hidden="true" /> Não tenho</button>
        {x.disponivel != null && <button type="button" className="btn-link pequeno" onClick={() => alterar({ disponivel: null })}>limpar</button>}
      </div>

      {x.disponivel && (
        <div className="grade-campos">
          <div className="campo">
            <label htmlFor={`${id}-marca`}>Marca</label>
            {i.regra_marca === 'obrigatoria' ? (
              <select id={`${id}-marca`} value={i.marcas_aceitas.find((m) => normalizar(m) === normalizar(x.marca)) ?? x.marca} onChange={(e) => alterar({ marca: e.target.value })}>
                <option value="">Escolha…</option>
                {i.marcas_aceitas.map((m) => <option key={m} value={m}>{m}</option>)}
                {marcaFora && <option value={x.marca}>{x.marca} (não aceita)</option>}
              </select>
            ) : (
              <input id={`${id}-marca`} maxLength={80} value={x.marca} onChange={(e) => alterar({ marca: e.target.value })} />
            )}
          </div>
          <div className="campo">
            <label htmlFor={`${id}-emb`}>Qtd. por embalagem ({rotuloUnidade(i.unidade)})</label>
            <input id={`${id}-emb`} inputMode="numeric" value={x.emb} onChange={(e) => alterar({ emb: e.target.value })} />
          </div>
          <div className="campo">
            <label htmlFor={`${id}-preco`}>Preço da embalagem (R$)</label>
            <input id={`${id}-preco`} inputMode="decimal" placeholder="0,00" value={x.preco} onChange={(e) => alterar({ preco: e.target.value })} />
          </div>
          <div className="campo">
            <label htmlFor={`${id}-est`}>Consigo entregar ({rotuloUnidade(i.unidade)})</label>
            <div className="linha" style={{ flexWrap: 'nowrap', gap: 6 }}>
              <input id={`${id}-est`} inputMode="numeric" value={x.estoque} onChange={(e) => alterar({ estoque: e.target.value })} />
              <button type="button" className="btn btn-sec" style={{ whiteSpace: 'nowrap', padding: '0 10px' }} onClick={() => alterar({ estoque: String(i.quantidade) })}
                aria-label={`Preencher com a quantidade pedida (${i.quantidade})`}>= pedido</button>
            </div>
          </div>
          {calcula && (
            <p className="pequeno calculo">
              {brl(Math.round(precoUnidade(preco, emb)))} por {rotuloUnidade(i.unidade)} · {embs} embalage{embs === 1 ? 'm' : 'ns'} = <strong>{brl(embs * preco)}</strong>
              {sobra > 0 && <span className="fraco"> (sobram {sobra} — o comprador decide se aceita)</span>}
            </p>
          )}
          <details className="mais">
            <summary className="pequeno">Entrega diferente ou observação</summary>
            <div className="grade-2">
              <div className="campo">
                <label htmlFor={`${id}-ent`}>Entrega deste item</label>
                <input id={`${id}-ent`} type="date" min={hoje} value={x.entrega} onChange={(e) => alterar({ entrega: e.target.value })} />
                <span className="ajuda">Vazio = mesma data do pedido.</span>
              </div>
              <div className="campo">
                <label htmlFor={`${id}-obs`}>Observação</label>
                <input id={`${id}-obs`} maxLength={300} value={x.observacao} onChange={(e) => alterar({ observacao: e.target.value })} />
              </div>
            </div>
          </details>
        </div>
      )}
      {erros?.length ? (
        <ul className="erros-item" role="alert">
          {erros.map((e) => <li key={e}><AlertTriangle size={14} aria-hidden="true" /> {e}</li>)}
        </ul>
      ) : null}
    </li>
  )
}
