import type { Grupo, Item, Oferta, Snapshot } from './tipos'

export type Elegibilidade = { ok: true } | { ok: false; motivo: string }

/** Entrega efetiva: a da oferta, senão a do grupo; null = pendente. */
export function entregaDe(o: Oferta, g: Grupo | undefined): string | null {
  return o.entregaPrevista ?? g?.entregaPrevista ?? null
}

export function liberacaoValida(g: Grupo, agora: string): boolean {
  return Boolean(g.liberacao && g.liberacao.validaAte > agora)
}

export function minimoEfetivo(g: Grupo, agora: string): number | null {
  if (g.liberacao && liberacaoValida(g, agora)) return g.liberacao.minimo
  return g.minimo
}

/**
 * Uma oferta só entra no conjunto viável se TODOS os dados necessários existem.
 * Nada ausente vira zero, grátis ou ilimitado.
 */
export function elegivel(
  o: Oferta,
  item: Item | undefined,
  grupo: Grupo | undefined,
  snap: Pick<Snapshot, 'agora' | 'precisoReceberAte'>,
  opcoes: { dentroDoPrazo?: boolean } = {},
): Elegibilidade {
  if (!item) return { ok: false, motivo: 'item inexistente' }
  if (!grupo) return { ok: false, motivo: 'grupo de pedido inexistente' }
  if (o.status === 'indisponivel') return { ok: false, motivo: 'indisponível' }
  if (o.status === 'nao_respondido') return { ok: false, motivo: 'não respondido' }
  if (o.precoEmbalagem == null || !Number.isInteger(o.precoEmbalagem) || o.precoEmbalagem <= 0)
    return { ok: false, motivo: 'preço ausente' }
  if (o.unidadesPorEmbalagem == null || !Number.isInteger(o.unidadesPorEmbalagem) || o.unidadesPorEmbalagem < 1)
    return { ok: false, motivo: 'embalagem não informada' }
  if (o.estoqueUnidades == null || !Number.isInteger(o.estoqueUnidades))
    return { ok: false, motivo: 'estoque ofertado não informado' }
  if (o.estoqueUnidades < o.unidadesPorEmbalagem) return { ok: false, motivo: 'estoque menor que uma embalagem' }
  if (o.validaAte && o.validaAte < snap.agora) return { ok: false, motivo: 'proposta expirada' }
  if (item.regraMarca === 'obrigatoria' && !(o.marca && item.marcasAceitas?.includes(o.marca)))
    return { ok: false, motivo: 'marca não aceita' }
  if (grupo.minimo == null || grupo.frete == null)
    return { ok: false, motivo: 'condições do fornecedor incompletas (mínimo ou frete)' }
  if (opcoes.dentroDoPrazo && snap.precisoReceberAte) {
    const entrega = entregaDe(o, grupo)
    if (!entrega) return { ok: false, motivo: 'previsão de entrega pendente' }
    if (entrega > snap.precisoReceberAte) return { ok: false, motivo: 'entrega após o prazo' }
  }
  return { ok: true }
}

/** Preço por unidade base em centavos (pode ser fracionário; só para exibir/ordenar). */
export function precoUnitario(o: Oferta): number | null {
  if (o.precoEmbalagem == null || !o.unidadesPorEmbalagem) return null
  return o.precoEmbalagem / o.unidadesPorEmbalagem
}

/** Índices de apoio. */
export function indexar(snap: Snapshot) {
  const itens = new Map(snap.itens.map((i) => [i.id, i]))
  const grupos = new Map(snap.grupos.map((g) => [g.id, g]))
  const ofertas = new Map(snap.ofertas.map((o) => [o.id, o]))
  return { itens, grupos, ofertas }
}
