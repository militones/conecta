import { AlertTriangle, Check, Clock, Download, Play, Search, Square, Star, X } from 'lucide-react'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Aviso } from '../../components/ui'
import { snapshotDemo } from '../../demo/dados'
import { elegivel, entregaDe, indexar, precoUnitario } from '../../motor/elegibilidade'
import { ROTULO_ESTRATEGIA, ROTULO_STATUS, type Alocacao, type Cenario, type Estrategia, type Oferta, type Snapshot, type Validacao } from '../../motor/tipos'
import { useMotor, type EstadoMotor } from '../../motor/useMotor'
import { validar } from '../../motor/validador'
import { brl, brlUnit, celulaCsv, dataCurta, pct } from './formatos'

const ESTRATEGIAS: Estrategia[] = ['menores_precos', 'otimizada', 'dentro_prazo', 'menos_fornecedores', 'integral']

function lerRascunho(chave: string): Alocacao {
  try {
    const v = JSON.parse(localStorage.getItem(chave) ?? '{}') as unknown
    if (v && typeof v === 'object') {
      return Object.fromEntries(Object.entries(v).filter(([, n]) => Number.isInteger(n) && (n as number) > 0)) as Alocacao
    }
  } catch {
    /* rascunho corrompido: ignora */
  }
  return {}
}

const SITUACAO: Record<string, { rotulo: string; classe: string }> = {
  sem_selecao: { rotulo: 'Sem seleção', classe: 'selo' },
  atingido: { rotulo: 'Mínimo atingido', classe: 'selo selo-ok' },
  abaixo: { rotulo: 'Abaixo do mínimo', classe: 'selo selo-alerta' },
  incompleto: { rotulo: 'Condições incompletas', classe: 'selo selo-erro' },
}

/** Demonstração pública com dados fictícios (nada aqui gera pedido). */
export function MapaCompras() {
  return (
    <MapaBase
      snapPara={snapshotDemo}
      prazoInicial=""
      chaveRascunho="conecta.demo.rascunho"
      nomeArquivo="selecao-demonstracao.csv"
      responderAte="05/12/2026 18:00 (encerrado na demonstração)"
      cabecalho={
        <>
          <p className="fraco pequeno" style={{ margin: 0 }}>Cotações / Demonstração</p>
          <h1>Abastecimento semanal <span className="selo selo-alerta">dados fictícios</span></h1>
          <p className="fraco" style={{ margin: 0 }}>10 de 10 vendedores responderam · 50 produtos · 500 propostas</p>
        </>
      }
      aviso={
        <Aviso tipo="info">
          Demonstração com os dados fictícios do pacote do projeto. A seleção fica salva só neste navegador e{' '}
          <strong>nada aqui gera pedido</strong>.
        </Aviso>
      }
    />
  )
}

export type AcoesMapa = { aloc: Alocacao; v: Validacao; snap: Snapshot; limpar: () => void }

type MapaProps = {
  /** Monta o snapshot para um "preciso receber até" (precisa ser estável: useCallback). */
  snapPara: (prazo: string | null) => Snapshot
  prazoInicial: string
  chaveRascunho: string
  nomeArquivo: string
  responderAte: string
  cabecalho: ReactNode
  aviso?: ReactNode
  /** Botões extras no resumo fixo (ex.: emitir pedidos). */
  acoes?: (a: AcoesMapa) => ReactNode
}

export function MapaBase({ snapPara, prazoInicial, chaveRascunho, nomeArquivo, responderAte, cabecalho, aviso: avisoTopo, acoes }: MapaProps) {
  const [prazo, setPrazo] = useState(prazoInicial)
  const snap = useMemo(() => snapPara(prazo || null), [snapPara, prazo])
  const idx = useMemo(() => indexar(snap), [snap])
  const [alocBruta, setAloc] = useState<Alocacao>(() => lerRascunho(chaveRascunho))
  // Seleção de uma versão anterior (proposta atualizada, item já pedido) não sobrevive.
  const aloc = useMemo(
    () => Object.fromEntries(Object.entries(alocBruta).filter(([id]) => idx.ofertas.has(id))) as Alocacao,
    [alocBruta, idx],
  )
  const v = useMemo(() => validar(snap, aloc), [snap, aloc])
  const { estado, executar, cancelar } = useMotor(snap.versao)
  const [filtro, setFiltro] = useState('')
  const [celula, setCelula] = useState<{ itemId: string; grupoId: string } | null>(null)
  const [verPendencias, setVerPendencias] = useState(false)
  const [aviso, setAviso] = useState('')

  // Rascunho da seleção neste navegador.
  useEffect(() => {
    try {
      localStorage.setItem(chaveRascunho, JSON.stringify(aloc))
    } catch {
      /* armazenamento indisponível */
    }
  }, [aloc, chaveRascunho])

  // Recalcula os cenários quando a versão (prazo) muda. Nunca altera a seleção.
  useEffect(() => {
    const t = setTimeout(() => executar(snap, ESTRATEGIAS), 250)
    return () => clearTimeout(t)
  }, [snap, executar])

  const oferta = useMemo(() => {
    const m = new Map<string, Oferta>()
    for (const o of snap.ofertas) m.set(`${o.itemId}|${o.grupoId}`, o)
    return m
  }, [snap])

  /** Menor preço unitário elegível por item (independe do prazo). */
  const menorUnit = useMemo(() => {
    const m = new Map<string, number>()
    for (const o of snap.ofertas) {
      if (!elegivel(o, idx.itens.get(o.itemId), idx.grupos.get(o.grupoId), snap).ok) continue
      const u = precoUnitario(o)!
      if (!m.has(o.itemId) || u < m.get(o.itemId)!) m.set(o.itemId, u)
    }
    return m
  }, [snap, idx])

  const itensVisiveis = snap.itens.filter((i) => i.descricao.toLowerCase().includes(filtro.trim().toLowerCase()))
  const porItem = new Map(v.porItem.map((r) => [r.itemId, r]))
  const porGrupo = new Map(v.porGrupo.map((g) => [g.grupoId, g]))

  function aplicarCenario(c: Cenario) {
    if (Object.keys(aloc).length && !window.confirm(`Substituir a seleção atual pela estratégia "${ROTULO_ESTRATEGIA[c.estrategia]}"?`)) return
    setAloc({ ...c.alocacao })
    setAviso(`Seleção substituída por "${ROTULO_ESTRATEGIA[c.estrategia]}". Nenhum pedido foi criado.`)
  }

  function exportar() {
    const linhas = [['Fornecedor', 'Produto', 'Marca', 'Unid./emb.', 'Embalagens', 'Unidades', 'Preço emb. (R$)', 'Subtotal (R$)', 'Entrega prevista']]
    for (const [id, qtd] of Object.entries(aloc)) {
      const o = idx.ofertas.get(id)
      if (!o || !qtd) continue
      const g = idx.grupos.get(o.grupoId)!
      linhas.push([
        g.fornecedor, idx.itens.get(o.itemId)!.descricao, o.marca ?? '', String(o.unidadesPorEmbalagem), String(qtd),
        String(qtd * o.unidadesPorEmbalagem!), (o.precoEmbalagem! / 100).toFixed(2).replace('.', ','),
        ((qtd * o.precoEmbalagem!) / 100).toFixed(2).replace('.', ','), entregaDe(o, g) ?? 'pendente',
      ])
    }
    const csv = '﻿' + linhas.map((l) => l.map(celulaCsv).join(';')).join('\r\n')
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    const a = document.createElement('a')
    a.href = url
    a.download = nomeArquivo
    a.click()
    URL.revokeObjectURL(url)
  }

  const celulaAberta = celula ? oferta.get(`${celula.itemId}|${celula.grupoId}`) ?? null : null

  return (
    <div className="mapa-pagina">
      <div className="pagina-cab">
        <div>{cabecalho}</div>
        <div className="linha">
          <button className="btn btn-sec" onClick={exportar} disabled={!Object.keys(aloc).length}>
            <Download size={18} aria-hidden="true" /> Exportar seleção (CSV)
          </button>
        </div>
      </div>

      {avisoTopo}

      <section className="cartao" aria-labelledby="t-datas">
        <div className="linha" style={{ alignItems: 'flex-end', gap: '1.5rem' }}>
          <div>
            <span className="rotulo">Responder até</span>
            <div className="fraco">{responderAte}</div>
          </div>
          <div className="campo" style={{ margin: 0 }}>
            <label htmlFor="prazo" id="t-datas">Preciso receber até (opcional)</label>
            <div className="linha" style={{ flexWrap: 'nowrap' }}>
              <input id="prazo" type="date" value={prazo} onChange={(e) => setPrazo(e.target.value)} style={{ width: 180 }} />
              {prazo && <button className="btn btn-sec" onClick={() => setPrazo('')}>Remover</button>}
            </div>
          </div>
          <p className="fraco pequeno" style={{ margin: 0, maxWidth: 360 }}>
            Mudar o prazo só recalcula sinalizações e cenários: nenhuma proposta é apagada ou escondida e a sua seleção é mantida.
          </p>
        </div>
      </section>

      <Simulador estado={estado} manual={v} temSelecao={Object.keys(aloc).length > 0} onAplicar={aplicarCenario} onRecalcular={() => executar(snap, ESTRATEGIAS)} onCancelar={cancelar} />

      {aviso && <Aviso tipo="sucesso">{aviso}</Aviso>}

      <section className="cartao" aria-labelledby="t-mapa" style={{ padding: 0 }}>
        <div className="cartao-cab" style={{ padding: '1rem 1.25rem 0' }}>
          <h2 id="t-mapa">Mapa de compras</h2>
          <div className="busca">
            <Search size={16} aria-hidden="true" />
            <label htmlFor="busca-produto" className="sr-only">Buscar produto</label>
            <input id="busca-produto" placeholder="Buscar produto" value={filtro} onChange={(e) => setFiltro(e.target.value)} />
          </div>
        </div>
        <p className="fraco pequeno" style={{ padding: '0 1.25rem' }}>
          Cada célula mostra o preço por unidade e a embalagem. <Star size={12} aria-hidden="true" /> = menor preço do item.
          <Check size={12} aria-hidden="true" /> = selecionado. Clique numa célula para ver detalhes e escolher a quantidade.
        </p>
        <div className="mapa-rolagem" tabIndex={0} aria-label="Tabela do mapa de compras, role para os lados">
          <table className="mapa">
            <thead>
              <tr>
                <th scope="col" className="fixa">Produto</th>
                <th scope="col" className="fixa-2 num">Qtd</th>
                {snap.grupos.map((g) => {
                  const tarde = Boolean(prazo && g.entregaPrevista && g.entregaPrevista > prazo)
                  return (
                    <th scope="col" key={g.id} className="col-forn">
                      <div className="forn-nome">{g.fornecedor.replace(' (fictício)', '')}</div>
                      <div className="forn-info">
                        Entrega {dataCurta(g.entregaPrevista)}
                        {tarde && <span className="sinal-alerta"> <Clock size={12} aria-hidden="true" /> após prazo</span>}
                      </div>
                      <div className="forn-info">Mín. {g.minimo != null ? brl(g.minimo) : 'não informado'} · Frete {g.frete != null ? (g.frete ? brl(g.frete) : 'grátis') : 'não informado'}</div>
                      <div className="forn-info">{g.pagamento ?? 'pagamento não informado'}</div>
                    </th>
                  )
                })}
              </tr>
            </thead>
            <tbody>
              {itensVisiveis.map((item) => {
                const r = porItem.get(item.id)!
                return (
                  <tr key={item.id}>
                    <th scope="row" className="fixa">
                      <div>{item.descricao}</div>
                      <div className="pequeno">
                        {r.falta > 0 ? <span className="sinal-alerta">falta {r.falta} un.</span>
                          : r.excesso > 0 ? <span className="sinal-erro">{r.excesso} un. a mais</span>
                          : <span className="sinal-ok"><Check size={12} aria-hidden="true" /> coberto</span>}
                      </div>
                    </th>
                    <td className="fixa-2 num">{item.demanda}<div className="pequeno fraco">últ.: sem histórico</div></td>
                    {snap.grupos.map((g) => {
                      const o = oferta.get(`${item.id}|${g.id}`)
                      if (!o) return <td key={g.id} className="cel cel-vazia">não respondido</td>
                      const e = elegivel(o, item, g, snap)
                      const qtd = aloc[o.id] ?? 0
                      const abrir = () => setCelula({ itemId: item.id, grupoId: g.id })
                      if (!e.ok) {
                        return (
                          <td key={g.id} className={`cel cel-vazia${qtd ? ' cel-sel' : ''}`}>
                            <button className="cel-btn" onClick={abrir} aria-label={`${item.descricao}, ${g.fornecedor}: ${e.motivo}`}>{e.motivo}</button>
                          </td>
                        )
                      }
                      const u = precoUnitario(o)!
                      const menor = menorUnit.get(item.id) === u
                      const tarde = Boolean(prazo && (entregaDe(o, g) ?? '9999') > prazo)
                      return (
                        <td key={g.id} className={`cel${qtd ? ' cel-sel' : ''}${menor ? ' cel-menor' : ''}`}>
                          <button
                            className="cel-btn"
                            onClick={abrir}
                            aria-label={`${item.descricao}, ${g.fornecedor}: ${brlUnit(u)} por unidade${menor ? ', menor preço' : ''}${qtd ? `, selecionado ${qtd} embalagens` : ''}`}
                          >
                            <span className="cel-preco">{brlUnit(u)}<span className="fraco">/un</span></span>
                            <span className="cel-emb">{o.unidadesPorEmbalagem === 1 ? 'unidade' : `cx ${o.unidadesPorEmbalagem}`} · est. {o.estoqueUnidades ?? '?'}</span>
                            <span className="cel-sinais">
                              {menor && <span className="sinal-ok"><Star size={11} aria-hidden="true" /> menor</span>}
                              {tarde && <span className="sinal-alerta"><Clock size={11} aria-hidden="true" /> tarde</span>}
                              {qtd > 0 && <span className="sinal-sel"><Check size={11} aria-hidden="true" /> {qtd} {o.unidadesPorEmbalagem === 1 ? 'un' : 'cx'}</span>}
                            </span>
                          </button>
                        </td>
                      )
                    })}
                  </tr>
                )
              })}
              {itensVisiveis.length === 0 && (
                <tr><td colSpan={snap.grupos.length + 2} className="vazio">Nenhum produto encontrado para “{filtro}”.</td></tr>
              )}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row" className="fixa">Selecionado</th>
                <td className="fixa-2" />
                {snap.grupos.map((g) => <td key={g.id} className="num">{brl(porGrupo.get(g.id)!.mercadoria)}</td>)}
              </tr>
              <tr>
                <th scope="row" className="fixa">Falta p/ mínimo</th>
                <td className="fixa-2" />
                {snap.grupos.map((g) => {
                  const r = porGrupo.get(g.id)!
                  return <td key={g.id} className="num">{r.situacao === 'sem_selecao' ? '—' : r.falta ? brl(r.falta) : '—'}</td>
                })}
              </tr>
              <tr>
                <th scope="row" className="fixa">Frete</th>
                <td className="fixa-2" />
                {snap.grupos.map((g) => <td key={g.id} className="num">{porGrupo.get(g.id)!.situacao === 'sem_selecao' ? '—' : brl(porGrupo.get(g.id)!.frete)}</td>)}
              </tr>
              <tr>
                <th scope="row" className="fixa">Situação</th>
                <td className="fixa-2" />
                {snap.grupos.map((g) => {
                  const s = SITUACAO[porGrupo.get(g.id)!.situacao]!
                  return <td key={g.id}><span className={s.classe}>{s.rotulo}</span></td>
                })}
              </tr>
            </tfoot>
          </table>
        </div>
      </section>

      <div className="resumo-fixo" role="region" aria-label="Resumo da seleção">
        <div><span className="fraco pequeno">Total (com frete)</span><strong>{brl(v.total)}</strong></div>
        <div><span className="fraco pequeno">Pedidos</span><strong>{v.pedidos}</strong></div>
        <div><span className="fraco pequeno">Itens cobertos</span><strong>{v.porItem.filter((r) => r.falta === 0 && r.excesso === 0).length}/{v.porItem.length}</strong></div>
        <div>
          <span className="fraco pequeno">Situação</span>
          <strong>{v.valido ? <span className="sinal-ok"><Check size={14} aria-hidden="true" /> Viável{v.alertas.length > 0 && <span className="sinal-alerta">· <Clock size={14} aria-hidden="true" /> {v.alertas.length} alerta(s)</span>}</span> : <span className="sinal-alerta"><AlertTriangle size={14} aria-hidden="true" /> {v.problemas.length + v.alertas.length} pendência(s)</span>}</strong>
        </div>
        <div className="linha" style={{ marginLeft: 'auto' }}>
          <button className="btn btn-sec" onClick={() => setVerPendencias((x) => !x)} aria-expanded={verPendencias}>Revisar</button>
          <button className="btn btn-sec" disabled={!Object.keys(aloc).length} onClick={() => { if (window.confirm('Limpar toda a seleção?')) setAloc({}) }}>Limpar</button>
          {acoes?.({ aloc, v, snap, limpar: () => setAloc({}) })}
        </div>
        {verPendencias && (
          <div className="pendencias">
            {v.problemas.length + v.alertas.length === 0 ? <p className="sinal-ok">Nenhuma pendência.</p> : (
              <ul>
                {v.problemas.map((p) => <li key={p}><AlertTriangle size={14} aria-hidden="true" /> {p}</li>)}
                {v.alertas.map((p) => <li key={p}><Clock size={14} aria-hidden="true" /> {p}</li>)}
              </ul>
            )}
          </div>
        )}
      </div>

      {celula && (
        <PainelCelula
          snap={snap}
          oferta={celulaAberta}
          itemId={celula.itemId}
          grupoId={celula.grupoId}
          menorUnit={menorUnit.get(celula.itemId) ?? null}
          qtdAtual={celulaAberta ? aloc[celulaAberta.id] ?? 0 : 0}
          faltaItem={porItem.get(celula.itemId)!.falta}
          onDefinir={(qtd) => {
            if (!celulaAberta) return
            setAloc((a) => {
              const n = { ...a }
              if (qtd > 0) n[celulaAberta.id] = qtd
              else delete n[celulaAberta.id]
              return n
            })
          }}
          onFechar={() => setCelula(null)}
        />
      )}
    </div>
  )
}

function Simulador(props: {
  estado: EstadoMotor
  manual: Validacao
  temSelecao: boolean
  onAplicar: (c: Cenario) => void
  onRecalcular: () => void
  onCancelar: () => void
}) {
  const { estado, manual } = props
  const integral = estado.cenarios.integral
  const base = integral && (integral.status === 'OPTIMAL' || integral.status === 'FEASIBLE') ? integral.validacao!.total : null
  const [segundos, setSegundos] = useState(0)
  useEffect(() => {
    if (!estado.rodando || !estado.inicio) return
    const t = setInterval(() => setSegundos(Math.floor((Date.now() - estado.inicio!) / 1000)), 500)
    return () => clearInterval(t)
  }, [estado.rodando, estado.inicio])

  const economia = (total: number) => {
    if (base == null) return <span className="fraco">sem base</span>
    const d = base - total
    return <>{brl(d)} <span className="fraco">({pct(d / base)})</span></>
  }

  const linhaValidacao = (val: Validacao) => ({
    total: brl(val.total),
    frete: brl(val.frete),
    pedidos: val.pedidos,
    cobertura: `${val.porItem.filter((r) => r.falta === 0 && r.excesso === 0).length}/${val.porItem.length}`,
    tardias: val.porGrupo.filter((g) => g.entregaAposPrazo).length,
    minimos: val.porGrupo.filter((g) => g.situacao === 'abaixo').length,
  })

  return (
    <section className="cartao" aria-labelledby="t-sim">
      <div className="cartao-cab">
        <h2 id="t-sim">Simulador de estratégias</h2>
        {estado.rodando ? (
          <div className="linha" role="status">
            <span className="fraco">
              Calculando {estado.atual ? `“${ROTULO_ESTRATEGIA[estado.atual]}”` : ''} — {estado.feitas}/{estado.total} estratégias · {segundos}s
            </span>
            <button className="btn btn-sec" onClick={props.onCancelar}><Square size={16} aria-hidden="true" /> Cancelar</button>
          </div>
        ) : (
          <button className="btn btn-sec" onClick={props.onRecalcular}><Play size={16} aria-hidden="true" /> Recalcular</button>
        )}
      </div>
      {estado.erro && <Aviso tipo="erro">{estado.erro}</Aviso>}
      <p className="fraco pequeno">
        Economia comparada com a <strong>compra integral viável de menor custo</strong> (um só fornecedor).
        {integral && base == null && ' Nesta cotação nenhum fornecedor atende tudo sozinho, então não há base comparável e a economia não é calculada.'}
        {' '}Os cenários nunca alteram a seleção nem criam pedidos: use “Aplicar ao mapa” para trazer um deles para a seleção.
      </p>
      <div className="tabela-rolagem">
        <table>
          <thead>
            <tr>
              <th>Estratégia</th><th>Resultado</th><th className="num">Total</th><th className="num">Economia</th>
              <th className="num">Pedidos</th><th className="num">Itens</th><th className="num">Frete</th>
              <th className="num">Entregas tarde</th><th className="num">Mín. pendentes</th><th><span className="sr-only">Ações</span></th>
            </tr>
          </thead>
          <tbody>
            {ESTRATEGIAS.map((e) => {
              const c = estado.cenarios[e]
              const l = c?.validacao ? linhaValidacao(c.validacao) : null
              return (
                <tr key={e}>
                  <th scope="row">{ROTULO_ESTRATEGIA[e]}</th>
                  <td>
                    {!c ? <span className="fraco">{estado.rodando ? 'aguardando…' : '—'}</span> : (
                      <details>
                        <summary><span className={`selo ${c.status === 'OPTIMAL' ? 'selo-ok' : c.status === 'FEASIBLE' ? 'selo-alerta' : 'selo-erro'}`}>{ROTULO_STATUS[c.status]}</span></summary>
                        <ul className="pequeno fraco" style={{ paddingLeft: '1rem', margin: '.25rem 0' }}>
                          {c.mensagens.map((m) => <li key={m}>{m}</li>)}
                          <li>Calculado em {c.tempoMs} ms.</li>
                        </ul>
                      </details>
                    )}
                  </td>
                  <td className="num">{l?.total ?? '—'}</td>
                  <td className="num">{c?.validacao && e !== 'integral' ? economia(c.validacao.total) : '—'}</td>
                  <td className="num">{l?.pedidos ?? '—'}</td>
                  <td className="num">{l?.cobertura ?? '—'}</td>
                  <td className="num">{l?.frete ?? '—'}</td>
                  <td className="num">{l?.tardias ?? '—'}</td>
                  <td className="num">{l ? (l.minimos ? <span className="sinal-alerta">{l.minimos}</span> : 0) : '—'}</td>
                  <td>{c && (c.status === 'OPTIMAL' || c.status === 'FEASIBLE') && <button className="btn btn-sec" onClick={() => props.onAplicar(c)}>Aplicar ao mapa</button>}</td>
                </tr>
              )
            })}
            <tr className="linha-manual">
              <th scope="row">Seleção atual (manual)</th>
              <td>{props.temSelecao ? (manual.valido ? <span className="selo selo-ok">Viável</span> : <span className="selo selo-alerta">Com pendências</span>) : <span className="fraco">vazia</span>}</td>
              {(() => {
                const l = linhaValidacao(manual)
                return (
                  <>
                    <td className="num">{l.total}</td>
                    <td className="num">{props.temSelecao && manual.completo ? economia(manual.total) : '—'}</td>
                    <td className="num">{l.pedidos}</td><td className="num">{l.cobertura}</td><td className="num">{l.frete}</td>
                    <td className="num">{l.tardias}</td><td className="num">{l.minimos ? <span className="sinal-alerta">{l.minimos}</span> : 0}</td><td />
                  </>
                )
              })()}
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  )
}

function PainelCelula(props: {
  snap: Snapshot
  oferta: Oferta | null
  itemId: string
  grupoId: string
  menorUnit: number | null
  qtdAtual: number
  faltaItem: number
  onDefinir: (qtd: number) => void
  onFechar: () => void
}) {
  const { snap, oferta: o } = props
  const item = snap.itens.find((i) => i.id === props.itemId)!
  const g = snap.grupos.find((x) => x.id === props.grupoId)!
  const [qtd, setQtd] = useState(String(props.qtdAtual))
  useEffect(() => {
    const fechar = (e: KeyboardEvent) => e.key === 'Escape' && props.onFechar()
    window.addEventListener('keydown', fechar)
    return () => window.removeEventListener('keydown', fechar)
  }, [props])

  const e = o ? elegivel(o, item, g, snap) : null
  const u = o ? precoUnitario(o) : null
  const max = o && e?.ok ? Math.floor(o.estoqueUnidades! / o.unidadesPorEmbalagem!) : 0
  const n = Number(qtd)
  const qtdValida = Number.isInteger(n) && n >= 0 && n <= max
  // Embalagens que completam a falta sem passar da necessidade.
  const sugestao = o && e?.ok ? Math.min(max, props.qtdAtual + Math.floor(props.faltaItem / o.unidadesPorEmbalagem!)) : 0

  return (
    <aside className="painel-lateral" role="dialog" aria-modal="false" aria-labelledby="t-celula">
      <div className="cartao-cab">
        <h2 id="t-celula">{item.descricao}</h2>
        <button className="btn btn-icone" onClick={props.onFechar} aria-label="Fechar detalhes"><X size={18} aria-hidden="true" /></button>
      </div>
      <p className="fraco" style={{ marginTop: '-.5rem' }}>{g.fornecedor}</p>
      {!o ? <Aviso tipo="info">Este vendedor não respondeu este item.</Aviso> : (
        <>
          {!e!.ok && <Aviso tipo="alerta">Fora do conjunto viável: {e!.motivo}.</Aviso>}
          <dl className="detalhes">
            <dt>Marca</dt><dd>{o.marca ?? 'não informada'}</dd>
            <dt>Embalagem</dt><dd>{o.unidadesPorEmbalagem ? (o.unidadesPorEmbalagem === 1 ? 'unidade' : `caixa com ${o.unidadesPorEmbalagem} un.`) : 'não informada'}</dd>
            <dt>Preço da embalagem</dt><dd>{o.precoEmbalagem != null ? brl(o.precoEmbalagem) : 'não informado'}</dd>
            <dt>Preço por unidade</dt><dd>{u != null ? brlUnit(u) : '—'}</dd>
            {u != null && props.menorUnit != null && u > props.menorUnit && (
              <><dt>Diferença p/ o menor</dt><dd>+{brlUnit(u - props.menorUnit)}/un ({pct((u - props.menorUnit) / props.menorUnit)})</dd></>
            )}
            <dt>Estoque ofertado</dt><dd>{o.estoqueUnidades != null ? `${o.estoqueUnidades} un.` : 'não informado'}</dd>
            <dt>Entrega prevista</dt><dd>{dataCurta(entregaDe(o, g))}{snap.precisoReceberAte && (entregaDe(o, g) ?? '9999') > snap.precisoReceberAte ? ' — após o prazo desejado' : ''}</dd>
            <dt>Necessidade</dt><dd>{item.demanda} un. {props.faltaItem > 0 ? `(faltam ${props.faltaItem})` : '(coberta)'}</dd>
          </dl>
          {e!.ok && (
            <form onSubmit={(ev) => { ev.preventDefault(); if (qtdValida) { props.onDefinir(n); props.onFechar() } }}>
              <div className="campo">
                <label htmlFor="qtd-emb">Quantidade ({o.unidadesPorEmbalagem === 1 ? 'unidades' : 'caixas'}, máx. {max})</label>
                <input id="qtd-emb" type="number" inputMode="numeric" min={0} max={max} step={1} value={qtd} onChange={(ev) => setQtd(ev.target.value)} aria-invalid={!qtdValida || undefined} />
                {qtdValida && n > 0 && <span className="ajuda">{n * o.unidadesPorEmbalagem!} un. · {brl(n * o.precoEmbalagem!)}</span>}
                {!qtdValida && <span className="erro-campo">Use um número inteiro entre 0 e {max}.</span>}
              </div>
              <div className="linha">
                <button className="btn" disabled={!qtdValida}>Definir quantidade</button>
                {sugestao > props.qtdAtual && <button type="button" className="btn btn-sec" onClick={() => setQtd(String(sugestao))}>Completar falta ({sugestao})</button>}
                {props.qtdAtual > 0 && <button type="button" className="btn btn-sec" onClick={() => { props.onDefinir(0); props.onFechar() }}>Remover</button>}
              </div>
            </form>
          )}
        </>
      )}
    </aside>
  )
}
