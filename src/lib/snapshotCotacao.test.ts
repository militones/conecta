import { elegivel, indexar } from '../motor/elegibilidade'
import { validar } from '../motor/validador'
import { bloqueiosEmissao, idOferta, montarSnapshot, selecaoParaEnvio, type DadosMapa } from './snapshotCotacao'

const AGORA = '2026-12-05T15:00:00.000Z'

function dados(extra: Partial<DadosMapa> = {}): DadosMapa {
  return {
    cotacao: { versao: 2, fuso: 'America/Sao_Paulo' },
    itens: [
      { id: 'arroz', quantidade: 240, regra_marca: 'obrigatoria', marcas_aceitas: ['Marca X'], produtos: { descricao: 'Arroz 5 kg', marca: 'Marca X' } },
      { id: 'feijao', quantidade: 100, regra_marca: 'livre', marcas_aceitas: [], produtos: { descricao: 'Feijão 1 kg', marca: null } },
    ],
    propostas: [
      { id: 'p1-aaaaaaaa', fornecedor_id: 'f1', situacao: 'enviada', versao: 3, vendedor_nome: 'Ana', pedido_minimo_centavos: 50000, frete_centavos: 2000, pagamento: '28 dias', entrega_prevista: '2026-12-08', valida_ate: '2026-12-05' },
      { id: 'p2-bbbbbbbb', fornecedor_id: 'f2', situacao: 'recusada', versao: 1, vendedor_nome: 'Bia', pedido_minimo_centavos: null, frete_centavos: null, pagamento: null, entrega_prevista: null, valida_ate: null },
    ],
    propostaItens: [
      { proposta_id: 'p1-aaaaaaaa', item_id: 'arroz', disponivel: true, marca: 'marca x', unidades_por_embalagem: 6, preco_embalagem_centavos: 15000, estoque_unidades: 300, entrega_prevista: null },
      { proposta_id: 'p1-aaaaaaaa', item_id: 'feijao', disponivel: false, marca: null, unidades_por_embalagem: null, preco_embalagem_centavos: null, estoque_unidades: null, entrega_prevista: null },
    ],
    fornecedores: [{ id: 'f1', empresa: 'Distribuidora Um' }, { id: 'f2', empresa: 'Atacado Dois' }],
    jaPedido: {},
    ...extra,
  }
}

describe('snapshot da cotação real', () => {
  it('converte propostas enviadas em grupos e ofertas do motor', () => {
    const s = montarSnapshot(dados(), null, AGORA)
    expect(s.itens.map((i) => [i.id, i.demanda])).toEqual([['arroz', 240], ['feijao', 100]])
    expect(s.grupos).toEqual([expect.objectContaining({ id: 'f1', fornecedor: 'Distribuidora Um', minimo: 50000, frete: 2000, entregaPrevista: '2026-12-08' })])
    const arroz = s.ofertas.find((o) => o.id === idOferta('f1', 'arroz'))!
    expect(arroz).toMatchObject({ status: 'disponivel', marca: 'Marca X', unidadesPorEmbalagem: 6, precoEmbalagem: 15000, versao: 3 })
    expect(s.ofertas.find((o) => o.id === idOferta('f1', 'feijao'))!.status).toBe('indisponivel')
  })

  it('marca aceita sem diferenciar maiúsculas e validade até o fim do dia', () => {
    const s = montarSnapshot(dados(), null, AGORA)
    const idx = indexar(s)
    const o = s.ofertas.find((x) => x.itemId === 'arroz')!
    expect(elegivel(o, idx.itens.get('arroz'), idx.grupos.get('f1'), s)).toEqual({ ok: true })
    // No dia seguinte a proposta vence.
    const depois = montarSnapshot(dados(), null, '2026-12-06T03:30:00.000Z')
    const o2 = depois.ofertas.find((x) => x.itemId === 'arroz')!
    expect(elegivel(o2, indexar(depois).itens.get('arroz'), indexar(depois).grupos.get('f1'), depois)).toEqual({ ok: false, motivo: 'proposta expirada' })
  })

  it('desconta o que já foi pedido e some com o item coberto', () => {
    const s = montarSnapshot(dados({ jaPedido: { arroz: 240, feijao: 30 } }), null, AGORA)
    expect(s.itens.map((i) => [i.id, i.demanda])).toEqual([['feijao', 70]])
    expect(s.ofertas.some((o) => o.itemId === 'arroz')).toBe(false)
  })

  it('a versão muda quando uma proposta muda (o motor recalcula)', () => {
    const a = montarSnapshot(dados(), null, AGORA).versao
    const d = dados()
    d.propostas[0]!.versao = 4
    expect(montarSnapshot(d, null, AGORA).versao).not.toBe(a)
    expect(montarSnapshot(dados(), '2026-12-07', AGORA).versao).not.toBe(a)
  })

  it('bloqueia emissão abaixo do mínimo ou com excesso; falta de cobertura não bloqueia', () => {
    const s = montarSnapshot(dados(), null, AGORA)
    const id = idOferta('f1', 'arroz')
    expect(bloqueiosEmissao(validar(s, {}), {})).toEqual(['Selecione pelo menos um item.'])
    // 1 caixa = R$ 150 < mínimo R$ 500
    expect(bloqueiosEmissao(validar(s, { [id]: 1 }), { [id]: 1 }).join(' ')).toMatch(/abaixo do pedido mínimo/)
    // 40 caixas = 240 un. (cobre o arroz; feijão fica sem cobertura) -> pode emitir
    expect(bloqueiosEmissao(validar(s, { [id]: 40 }), { [id]: 40 })).toEqual([])
    // 41 caixas = 246 un. > 240 -> excesso
    expect(bloqueiosEmissao(validar(s, { [id]: 41 }), { [id]: 41 }).join(' ')).toMatch(/acima da necessidade/)
  })

  it('seleção vira envio sem preço (o banco relê da proposta)', () => {
    const s = montarSnapshot(dados(), null, AGORA)
    const aloc = { [idOferta('f1', 'arroz')]: 40, inexistente: 3 }
    expect(validar(s, { [idOferta('f1', 'arroz')]: 40 }).porItem.find((r) => r.itemId === 'arroz')!.falta).toBe(0)
    expect(selecaoParaEnvio(s, aloc)).toEqual([{ item_id: 'arroz', fornecedor_id: 'f1', proposta_versao: 3, embalagens: 40 }])
  })
})
