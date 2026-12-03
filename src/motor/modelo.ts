import { elegivel, indexar, minimoEfetivo } from './elegibilidade'
import { reais } from './validador'
import type { Oferta, Snapshot } from './tipos'

export type OpcoesModelo = {
  /** Exclui ofertas com entrega após "preciso receber até" ou pendente. */
  dentroDoPrazo?: boolean
  /** Ignora pedido mínimo e frete (estratégia "menores preços"). */
  semMinimos?: boolean
  objetivo: 'custo' | 'grupos'
  maxGrupos?: number
  exatamenteUmGrupo?: boolean
}

export type Modelo = {
  lp: string
  /** nome da variável -> oferta */
  x: Map<string, Oferta>
  /** nome da variável -> grupo */
  y: Map<string, string>
  /** Se não vazio, a inviabilidade já foi provada antes do solver. */
  inviavel: string[]
}

/**
 * Verifica, por programação dinâmica exaustiva, se a demanda do item pode ser
 * atendida EXATAMENTE com embalagens inteiras e o estoque ofertado.
 */
export function demandaAtingivel(demanda: number, ofertas: { unidades: number; maxEmb: number }[]): boolean {
  let alcanca = new Uint8Array(demanda + 1)
  alcanca[0] = 1
  for (const { unidades, maxEmb } of ofertas) {
    const prox = alcanca.slice()
    for (let s = 0; s <= demanda; s++) {
      if (!alcanca[s]) continue
      for (let k = 1; k <= maxEmb; k++) {
        const t = s + k * unidades
        if (t > demanda) break
        prox[t] = 1
      }
    }
    alcanca = prox
    if (alcanca[demanda]) return true
  }
  return alcanca[demanda] === 1
}

function linha(nome: string, termos: string[], op: string, rhs: number): string {
  // Quebra expressões longas em várias linhas (o formato LP aceita continuação).
  const partes: string[] = []
  for (let i = 0; i < termos.length; i += 8) partes.push(termos.slice(i, i + 8).join(' '))
  return ` ${nome}: ${partes.join('\n   ')} ${op} ${rhs}`
}
const termo = (coef: number, v: string, primeiro: boolean) =>
  coef < 0 ? `- ${-coef} ${v}` : `${primeiro ? '' : '+ '}${coef} ${v}`

export function montarModelo(snap: Snapshot, op: OpcoesModelo): Modelo {
  const { itens, grupos } = indexar(snap)
  const x = new Map<string, Oferta>()
  const y = new Map<string, string>()
  const yDoGrupo = new Map<string, string>()
  const inviavel: string[] = []

  const elegiveis = snap.ofertas.filter((o) => elegivel(o, itens.get(o.itemId), grupos.get(o.grupoId), snap, { dentroDoPrazo: op.dentroDoPrazo }).ok)
  const porItem = new Map<string, Oferta[]>()
  for (const o of elegiveis) {
    if (!porItem.has(o.itemId)) porItem.set(o.itemId, [])
    porItem.get(o.itemId)!.push(o)
  }

  // Provas de inviabilidade por item (independentes de mínimos).
  for (const item of snap.itens) {
    const lista = porItem.get(item.id) ?? []
    if (lista.length === 0) {
      inviavel.push(`${item.descricao}: nenhuma oferta elegível${op.dentroDoPrazo ? ' dentro do prazo' : ''}.`)
      continue
    }
    const estoque = lista.reduce((s, o) => s + Math.floor(o.estoqueUnidades! / o.unidadesPorEmbalagem!) * o.unidadesPorEmbalagem!, 0)
    if (estoque < item.demanda) {
      inviavel.push(`${item.descricao}: estoque ofertado (${estoque} un.) menor que a necessidade (${item.demanda} un.).`)
      continue
    }
    const atingivel = demandaAtingivel(
      item.demanda,
      lista.map((o) => ({ unidades: o.unidadesPorEmbalagem!, maxEmb: Math.floor(o.estoqueUnidades! / o.unidadesPorEmbalagem!) })),
    )
    if (!atingivel) {
      const embs = [...new Set(lista.map((o) => o.unidadesPorEmbalagem))].sort((a, b) => a! - b!).join(', ')
      inviavel.push(`${item.descricao}: ${item.demanda} un. não pode ser atendido exatamente com as embalagens ofertadas (${embs} un.) sem comprar a mais.`)
    }
  }

  let ix = 0
  for (const o of elegiveis) {
    const nome = `x${ix++}`
    x.set(nome, o)
    if (!yDoGrupo.has(o.grupoId)) {
      const ny = `y${yDoGrupo.size}`
      yDoGrupo.set(o.grupoId, ny)
      y.set(ny, o.grupoId)
    }
  }
  const ub = (o: Oferta) => Math.min(Math.floor(o.estoqueUnidades! / o.unidadesPorEmbalagem!), Math.ceil(itens.get(o.itemId)!.demanda / o.unidadesPorEmbalagem!))

  // Objetivo
  const obj: string[] = []
  if (op.objetivo === 'custo') {
    for (const [v, o] of x) obj.push(termo(o.precoEmbalagem!, v, obj.length === 0))
    if (!op.semMinimos) for (const [v, g] of y) {
      const frete = grupos.get(g)!.frete!
      if (frete > 0) obj.push(termo(frete, v, obj.length === 0))
    }
  } else {
    for (const v of y.keys()) obj.push(termo(1, v, obj.length === 0))
  }
  if (obj.length === 0) obj.push('0 x0')

  const restricoes: string[] = []
  let r = 0
  for (const item of snap.itens) {
    const termos: string[] = []
    for (const [v, o] of x) if (o.itemId === item.id) termos.push(termo(o.unidadesPorEmbalagem!, v, termos.length === 0))
    if (termos.length) restricoes.push(linha(`dem${r++}`, termos, '=', item.demanda))
  }
  if (!op.semMinimos) {
    for (const [vy, g] of y) {
      const doGrupo = [...x].filter(([, o]) => o.grupoId === g)
      // Ativação: só compra do grupo se ele estiver ativo.
      for (const [vx, o] of doGrupo) restricoes.push(linha(`at${r++}`, [termo(1, vx, true), termo(-ub(o), vy, false)], '<=', 0))
      // Grupo ativo precisa ter algum item.
      restricoes.push(linha(`uso${r++}`, [termo(1, vy, true), ...doGrupo.map(([vx]) => termo(-1, vx, false))], '<=', 0))
      // Pedido mínimo sobre a mercadoria.
      const min = minimoEfetivo(grupos.get(g)!, snap.agora) ?? 0
      if (min > 0) {
        restricoes.push(linha(`min${r++}`, [...doGrupo.map(([vx, o], i) => termo(o.precoEmbalagem!, vx, i === 0)), termo(-min, vy, false)], '>=', 0))
      }
    }
    const todosY = [...y.keys()].map((v, i) => termo(1, v, i === 0))
    if (op.maxGrupos != null && todosY.length) restricoes.push(linha(`maxg${r++}`, todosY, '<=', op.maxGrupos))
    if (op.exatamenteUmGrupo && todosY.length) restricoes.push(linha(`umg${r++}`, todosY, '=', 1))
  }

  const limites = [...x].map(([v, o]) => ` 0 <= ${v} <= ${ub(o)}`)
  const lp = [
    'Minimize',
    ' obj: ' + chunk(obj).map((l) => l.trim()).join('\n   '),
    'Subject To',
    ...(restricoes.length ? restricoes : [' vazio: 0 x0 >= 0']),
    'Bounds',
    ...limites,
    'General',
    ...chunk([...x.keys()]),
    ...(op.semMinimos || y.size === 0 ? [] : ['Binary', ...chunk([...y.keys()])]),
    'End',
  ].join('\n')
  return { lp, x, y, inviavel }
}

function chunk(nomes: string[]): string[] {
  const out: string[] = []
  for (let i = 0; i < nomes.length; i += 20) out.push(' ' + nomes.slice(i, i + 20).join(' '))
  return out
}

/** Explicações quando a inviabilidade vem dos pedidos mínimos. */
export function explicarMinimos(snap: Snapshot, dentroDoPrazo: boolean): string[] {
  const { itens, grupos } = indexar(snap)
  const msgs: string[] = []
  for (const g of snap.grupos) {
    const min = minimoEfetivo(g, snap.agora)
    if (!min) continue
    let max = 0
    for (const o of snap.ofertas) {
      if (o.grupoId !== g.id) continue
      if (!elegivel(o, itens.get(o.itemId), grupos.get(o.grupoId), snap, { dentroDoPrazo }).ok) continue
      const demanda = itens.get(o.itemId)!.demanda
      const emb = Math.min(Math.floor(o.estoqueUnidades! / o.unidadesPorEmbalagem!), Math.floor(demanda / o.unidadesPorEmbalagem!))
      max += emb * o.precoEmbalagem!
    }
    if (max < min) msgs.push(`${g.fornecedor}: mesmo comprando tudo o que pode atender (até ${reais(max)}), não chega ao mínimo de ${reais(min)}.`)
  }
  return msgs
}
