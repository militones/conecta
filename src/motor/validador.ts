import { elegivel, entregaDe, indexar, liberacaoValida, minimoEfetivo } from './elegibilidade'
import type { Alocacao, ResumoGrupo, ResumoItem, Snapshot, Validacao } from './tipos'

export const reais = (c: number) =>
  (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

/**
 * Validação INDEPENDENTE do solver: recalcula tudo em centavos inteiros a partir
 * do snapshot e da alocação. Usada para o mapa manual e para conferir toda
 * solução do solver antes de exibi-la como aplicável.
 */
export function validar(snap: Snapshot, aloc: Alocacao): Validacao {
  const { itens, grupos, ofertas } = indexar(snap)
  const problemas: string[] = []
  const alertas: string[] = []
  const unidadesPorItem = new Map<string, number>()
  const mercadoriaPorGrupo = new Map<string, number>()
  const embalagensPorGrupo = new Map<string, number>()
  const itensPorGrupo = new Map<string, Set<string>>()
  const entregaTardia = new Set<string>()
  const entregaPendente = new Set<string>()

  for (const [ofertaId, qtd] of Object.entries(aloc)) {
    if (qtd === 0) continue
    const o = ofertas.get(ofertaId)
    if (!o) {
      problemas.push(`Oferta ${ofertaId} não existe nesta versão da cotação.`)
      continue
    }
    const item = itens.get(o.itemId)
    const g = grupos.get(o.grupoId)
    if (!Number.isInteger(qtd) || qtd < 0) {
      problemas.push(`Quantidade inválida em ${item?.descricao ?? o.itemId} (${g?.fornecedor ?? o.grupoId}).`)
      continue
    }
    const e = elegivel(o, item, g, snap)
    if (!e.ok) {
      problemas.push(`${item?.descricao ?? o.itemId} — ${g?.fornecedor ?? o.grupoId}: ${e.motivo}.`)
      continue
    }
    const unidades = qtd * o.unidadesPorEmbalagem!
    if (unidades > o.estoqueUnidades!) {
      problemas.push(`${item!.descricao} — ${g!.fornecedor}: ${unidades} un. excede o estoque ofertado (${o.estoqueUnidades}).`)
    }
    unidadesPorItem.set(o.itemId, (unidadesPorItem.get(o.itemId) ?? 0) + unidades)
    mercadoriaPorGrupo.set(o.grupoId, (mercadoriaPorGrupo.get(o.grupoId) ?? 0) + qtd * o.precoEmbalagem!)
    embalagensPorGrupo.set(o.grupoId, (embalagensPorGrupo.get(o.grupoId) ?? 0) + qtd)
    if (!itensPorGrupo.has(o.grupoId)) itensPorGrupo.set(o.grupoId, new Set())
    itensPorGrupo.get(o.grupoId)!.add(o.itemId)
    const entrega = entregaDe(o, g)
    if (!entrega) entregaPendente.add(o.grupoId)
    else if (snap.precisoReceberAte && entrega > snap.precisoReceberAte) entregaTardia.add(o.grupoId)
  }

  const porItem: ResumoItem[] = snap.itens.map((i) => {
    const u = unidadesPorItem.get(i.id) ?? 0
    return { itemId: i.id, demanda: i.demanda, unidades: u, falta: Math.max(0, i.demanda - u), excesso: Math.max(0, u - i.demanda) }
  })
  const semCobertura = porItem.filter((r) => r.falta > 0)
  const comExcesso = porItem.filter((r) => r.excesso > 0)
  if (semCobertura.length) problemas.push(`${semCobertura.length} item(ns) sem cobertura completa.`)
  if (comExcesso.length) problemas.push(`${comExcesso.length} item(ns) acima da necessidade (excesso não autorizado).`)

  let minimosOk = true
  let mercadoriaTotal = 0
  let freteTotal = 0
  const porGrupo: ResumoGrupo[] = snap.grupos.map((g) => {
    const merc = mercadoriaPorGrupo.get(g.id) ?? 0
    const ativo = merc > 0
    const minEf = minimoEfetivo(g, snap.agora)
    const usaLib = liberacaoValida(g, snap.agora)
    const frete = ativo ? (g.frete ?? 0) : 0
    let situacao: ResumoGrupo['situacao'] = 'sem_selecao'
    let falta = 0
    if (ativo) {
      if (minEf == null || g.frete == null) situacao = 'incompleto'
      else if (merc >= minEf) situacao = 'atingido'
      else {
        situacao = 'abaixo'
        falta = minEf - merc
      }
      if (situacao !== 'atingido') minimosOk = false
      if (situacao === 'abaixo') {
        const expirada = g.liberacao && !usaLib ? ' (liberação de mínimo expirada)' : ''
        alertas.push(`${g.fornecedor}: faltam ${reais(falta)} para o mínimo${expirada}.`)
      }
      if (entregaTardia.has(g.id)) alertas.push(`${g.fornecedor}: entrega prevista após o prazo desejado.`)
      if (entregaPendente.has(g.id)) alertas.push(`${g.fornecedor}: previsão de entrega pendente.`)
    }
    mercadoriaTotal += merc
    freteTotal += frete
    return {
      grupoId: g.id,
      fornecedor: g.fornecedor,
      mercadoria: merc,
      minimoEfetivo: minEf,
      usaLiberacao: usaLib,
      falta,
      frete,
      total: merc + frete,
      embalagens: embalagensPorGrupo.get(g.id) ?? 0,
      itens: itensPorGrupo.get(g.id)?.size ?? 0,
      situacao,
      entregaPrevista: g.entregaPrevista,
      entregaAposPrazo: entregaTardia.has(g.id),
      entregaPendente: entregaPendente.has(g.id),
    }
  })

  const completo = semCobertura.length === 0 && comExcesso.length === 0
  const valido = completo && minimosOk && problemas.length === 0
  return {
    valido,
    completo,
    minimosOk,
    problemas,
    alertas,
    porItem,
    porGrupo,
    mercadoria: mercadoriaTotal,
    frete: freteTotal,
    total: mercadoriaTotal + freteTotal,
    pedidos: porGrupo.filter((g) => g.situacao !== 'sem_selecao').length,
  }
}
