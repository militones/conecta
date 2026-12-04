/**
 * Converte cotação + propostas gravadas no formato do motor (Snapshot).
 * Mesmas regras da demonstração: nada ausente vira zero, grátis ou ilimitado.
 */
import type { Alocacao, Grupo, Item, Oferta, Snapshot, Validacao } from '../motor/tipos'
import { normalizar } from './catalogo'
import { localParaUtc } from './fuso'

export type DadosMapa = {
  cotacao: { versao: number; fuso: string }
  itens: { id: string; quantidade: number; regra_marca: string; marcas_aceitas: string[]; produtos: { descricao: string; marca: string | null } }[]
  propostas: {
    id: string; fornecedor_id: string; situacao: string; versao: number; vendedor_nome: string
    pedido_minimo_centavos: number | null; frete_centavos: number | null; pagamento: string | null
    entrega_prevista: string | null; valida_ate: string | null
  }[]
  propostaItens: {
    proposta_id: string; item_id: string; disponivel: boolean; marca: string | null; unidades_por_embalagem: number | null
    preco_embalagem_centavos: number | null; estoque_unidades: number | null; entrega_prevista: string | null
  }[]
  fornecedores: { id: string; empresa: string }[]
  /** Unidades já em pedidos ativos (emitido/confirmado), por item. */
  jaPedido: Record<string, number>
}

export const idOferta = (fornecedorId: string, itemId: string) => `${fornecedorId}|${itemId}`

export function montarSnapshot(d: DadosMapa, precisoReceberAte: string | null, agora = new Date().toISOString()): Snapshot {
  const itens: Item[] = []
  for (const i of d.itens) {
    const restante = i.quantidade - (d.jaPedido[i.id] ?? 0)
    if (restante <= 0) continue
    itens.push({
      id: i.id,
      descricao: i.produtos.marca ? `${i.produtos.descricao} · ${i.produtos.marca}` : i.produtos.descricao,
      demanda: restante,
      regraMarca: i.regra_marca === 'obrigatoria' ? 'obrigatoria' : i.regra_marca === 'preferencial' ? 'preferencial' : 'livre',
      marcasAceitas: i.marcas_aceitas,
    })
  }
  const porItem = new Map(d.itens.map((i) => [i.id, i]))
  const enviadas = d.propostas.filter((p) => p.situacao === 'enviada')
  const grupos: Grupo[] = enviadas.map((p) => ({
    id: p.fornecedor_id,
    fornecedor: d.fornecedores.find((f) => f.id === p.fornecedor_id)?.empresa ?? 'Fornecedor',
    representante: p.vendedor_nome,
    minimo: p.pedido_minimo_centavos,
    frete: p.frete_centavos,
    pagamento: p.pagamento,
    entregaPrevista: p.entrega_prevista,
  }))
  const ofertas: Oferta[] = []
  const vivos = new Set(itens.map((i) => i.id))
  for (const p of enviadas) {
    // Validade é uma data: vale até o fim do dia no fuso da cotação.
    const validaAte = p.valida_ate ? localParaUtc(`${p.valida_ate}T23:59`, d.cotacao.fuso) : null
    for (const x of d.propostaItens) {
      if (x.proposta_id !== p.id || !vivos.has(x.item_id)) continue
      const item = porItem.get(x.item_id)!
      // O banco aceita a marca sem diferenciar maiúsculas; o motor compara exato.
      const marca = item.regra_marca === 'obrigatoria'
        ? (item.marcas_aceitas.find((m) => normalizar(m) === normalizar(x.marca)) ?? x.marca)
        : x.marca
      ofertas.push({
        id: idOferta(p.fornecedor_id, x.item_id),
        itemId: x.item_id,
        grupoId: p.fornecedor_id,
        versao: p.versao,
        marca,
        status: x.disponivel ? 'disponivel' : 'indisponivel',
        unidadesPorEmbalagem: x.unidades_por_embalagem,
        precoEmbalagem: x.preco_embalagem_centavos,
        estoqueUnidades: x.estoque_unidades,
        entregaPrevista: x.entrega_prevista,
        validaAte,
      })
    }
  }
  const assinatura = enviadas.map((p) => `${p.id.slice(0, 8)}.${p.versao}`).sort().join(',')
  const pedidos = Object.entries(d.jaPedido).map(([k, v]) => `${k.slice(0, 8)}=${v}`).sort().join(',')
  return {
    versao: `c${d.cotacao.versao}|${assinatura}|${pedidos}|${precisoReceberAte ?? ''}`,
    itens,
    grupos,
    ofertas,
    precisoReceberAte,
    agora,
  }
}

/** O que impede emitir pedidos agora (o servidor confere tudo de novo). Falta de cobertura não impede: vira fechamento parcial. */
export function bloqueiosEmissao(v: Validacao, aloc: Alocacao): string[] {
  const b: string[] = []
  if (!Object.keys(aloc).length) b.push('Selecione pelo menos um item.')
  const excesso = v.porItem.filter((r) => r.excesso > 0).length
  if (excesso) b.push(`${excesso} item(ns) acima da necessidade.`)
  for (const g of v.porGrupo) {
    if (g.situacao === 'abaixo') b.push(`${g.fornecedor}: abaixo do pedido mínimo.`)
    if (g.situacao === 'incompleto') b.push(`${g.fornecedor}: mínimo ou frete não informado.`)
  }
  for (const p of v.problemas) if (!/sem cobertura completa|acima da necessidade/.test(p)) b.push(p)
  return b
}

export type LinhaSelecao ={ item_id: string; fornecedor_id: string; proposta_versao: number; embalagens: number }

/** Seleção do mapa -> o que vai para emitir_pedidos (preços NÃO vão: o banco relê da proposta). */
export function selecaoParaEnvio(snap: Snapshot, aloc: Alocacao): LinhaSelecao[] {
  const porId = new Map(snap.ofertas.map((o) => [o.id, o]))
  const linhas: LinhaSelecao[] = []
  for (const [id, emb] of Object.entries(aloc)) {
    const o = porId.get(id)
    if (!o || !Number.isInteger(emb) || emb <= 0) continue
    linhas.push({ item_id: o.itemId, fornecedor_id: o.grupoId, proposta_versao: o.versao, embalagens: emb })
  }
  return linhas
}
