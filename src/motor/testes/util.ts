import type { Grupo, Item, Oferta, Snapshot } from '../tipos'

export function item(id: string, demanda: number, extra: Partial<Item> = {}): Item {
  return { id, descricao: id, demanda, regraMarca: 'livre', ...extra }
}
export function grupo(id: string, minimo: number, frete = 0, extra: Partial<Grupo> = {}): Grupo {
  return { id, fornecedor: id, minimo, frete, pagamento: '28 dias', entregaPrevista: '2026-12-10', ...extra }
}
let seq = 0
export function oferta(itemId: string, grupoId: string, preco: number, extra: Partial<Oferta> = {}): Oferta {
  return {
    id: extra.id ?? `${itemId}@${grupoId}#${seq++}`,
    itemId,
    grupoId,
    versao: 1,
    marca: 'M',
    status: 'disponivel',
    unidadesPorEmbalagem: 1,
    precoEmbalagem: preco,
    estoqueUnidades: 1000,
    entregaPrevista: null,
    ...extra,
  }
}
export function snapshot(itens: Item[], grupos: Grupo[], ofertas: Oferta[], extra: Partial<Snapshot> = {}): Snapshot {
  return { versao: 'v1', itens, grupos, ofertas, precisoReceberAte: null, agora: '2026-12-03T12:00:00Z', ...extra }
}
