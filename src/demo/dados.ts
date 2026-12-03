import fornecedoresCsv from './dados/fornecedores.csv?raw'
import produtosCsv from './dados/produtos.csv?raw'
import propostasCsv from './dados/propostas.csv?raw'
import type { Grupo, Item, Oferta, Snapshot } from '../motor/tipos'

/** CSV ; separado, UTF-8, primeira linha = cabeçalho. */
export function lerCsv(texto: string): Record<string, string>[] {
  const linhas = texto.replace(/^﻿/, '').split(/\r?\n/).filter((l) => l.trim() !== '')
  const cab = (linhas.shift() ?? '').split(';').map((c) => c.trim())
  return linhas.map((l) => {
    const cols = l.split(';')
    return Object.fromEntries(cab.map((c, i) => [c, (cols[i] ?? '').trim()]))
  })
}

const inteiroOuNulo = (v: string | undefined): number | null => {
  if (v == null || v === '') return null
  const n = Number(v)
  return Number.isInteger(n) ? n : null
}

/**
 * DADOS FICTÍCIOS do pacote do projeto: 50 produtos, 10 vendedores, 500 propostas.
 * Não são dados de produção.
 */
export function snapshotDemo(precisoReceberAte: string | null = null): Snapshot {
  const itens: Item[] = lerCsv(produtosCsv).map((p) => ({
    id: `p${p.produto_id}`,
    descricao: p.descricao ?? '',
    demanda: Number(p.quantidade_unidades),
    regraMarca: p.marca_regra === 'obrigatoria' ? 'obrigatoria' : p.marca_regra === 'preferencial' ? 'preferencial' : 'livre',
  }))
  const grupos: Grupo[] = lerCsv(fornecedoresCsv).map((f) => ({
    id: `f${f.fornecedor_id}`,
    fornecedor: `${f.nome_ficticio} (fictício)`,
    minimo: inteiroOuNulo(f.minimo_centavos),
    frete: inteiroOuNulo(f.frete_centavos),
    pagamento: f.pagamento || null,
    entregaPrevista: f.entrega_prevista || null,
  }))
  const ofertas: Oferta[] = lerCsv(propostasCsv).map((o) => ({
    id: `o${o.produto_id}-${o.fornecedor_id}`,
    itemId: `p${o.produto_id}`,
    grupoId: `f${o.fornecedor_id}`,
    versao: 1,
    marca: o.marca_ficticia || null,
    status: o.status === 'disponivel' ? 'disponivel' : o.status === 'indisponivel' ? 'indisponivel' : 'nao_respondido',
    unidadesPorEmbalagem: inteiroOuNulo(o.unidades_embalagem),
    precoEmbalagem: inteiroOuNulo(o.preco_embalagem_centavos),
    estoqueUnidades: inteiroOuNulo(o.estoque_unidades),
    entregaPrevista: null,
  }))
  return {
    versao: `demo-v1${precisoReceberAte ? `-prazo-${precisoReceberAte}` : ''}`,
    itens,
    grupos,
    ofertas,
    precisoReceberAte,
    agora: new Date().toISOString(),
  }
}
