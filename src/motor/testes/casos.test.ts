// @vitest-environment node
import highsLoader from 'highs'
import { resolverEstrategia, type SolverHighs } from '../resolver'
import { validar } from '../validador'
import { grupo, item, oferta, snapshot } from './util'

let solver: SolverHighs
beforeAll(async () => {
  solver = (await highsLoader()) as unknown as SolverHighs
})

describe('Caso A — redistribuição para atingir o mínimo', () => {
  // Arroz só em C (R$ 32,00 x 10 = R$ 320). Trigo: C R$ 3,64, D R$ 3,60. Mínimo de C: R$ 500.
  const snap = snapshot(
    [item('arroz', 10), item('trigo', 50)],
    [grupo('C', 50000), grupo('D', 0)],
    [oferta('arroz', 'C', 3200), oferta('trigo', 'C', 364), oferta('trigo', 'D', 360)],
  )

  it('menores preços: R$ 500,00 de mercadoria, mas C fica abaixo do mínimo', () => {
    const c = resolverEstrategia(solver, snap, 'menores_precos')
    expect(c.status).toBe('OPTIMAL')
    expect(c.validacao!.mercadoria).toBe(50000)
    expect(c.validacao!.minimosOk).toBe(false)
    expect(c.validacao!.porGrupo.find((g) => g.grupoId === 'C')!.falta).toBe(18000)
  })

  it('compra otimizada: move o trigo para C, total R$ 502,00 (+R$ 2,00)', () => {
    const c = resolverEstrategia(solver, snap, 'otimizada')
    expect(c.status).toBe('OPTIMAL')
    expect(c.validacao!.valido).toBe(true)
    expect(c.validacao!.total).toBe(50200)
    const C = c.validacao!.porGrupo.find((g) => g.grupoId === 'C')!
    expect(C.mercadoria).toBe(50200)
    expect(C.situacao).toBe('atingido')
    // A origem (D) deixa de ser usada e não precisa cumprir mínimo.
    expect(c.validacao!.porGrupo.find((g) => g.grupoId === 'D')!.situacao).toBe('sem_selecao')
  })
})

describe('Caso B — mínimos maiores que toda a demanda', () => {
  const snap = snapshot(
    [item('feijao', 10)],
    [grupo('X', 100000), grupo('Y', 100000)],
    [oferta('feijao', 'X', 1000), oferta('feijao', 'Y', 900)],
  )
  it('nenhum pedido integral viável, com explicação', () => {
    const c = resolverEstrategia(solver, snap, 'otimizada')
    expect(c.status).toBe('INFEASIBLE')
    expect(c.mensagens.join(' ')).toMatch(/não chega ao mínimo/)
    expect(resolverEstrategia(solver, snap, 'integral').status).toBe('INFEASIBLE')
  })
})

describe('Caso C — dividir a quantidade', () => {
  const snap = snapshot(
    [item('cx', 100)],
    [grupo('A', 0), grupo('B', 0)],
    [oferta('cx', 'A', 100, { estoqueUnidades: 60 }), oferta('cx', 'B', 110, { estoqueUnidades: 40 })],
  )
  it('100 caixas viram 60 de A e 40 de B', () => {
    const c = resolverEstrategia(solver, snap, 'otimizada')
    expect(c.status).toBe('OPTIMAL')
    const porGrupo = Object.fromEntries(c.validacao!.porGrupo.map((g) => [g.grupoId, g.embalagens]))
    expect(porGrupo).toEqual({ A: 60, B: 40 })
    expect(c.validacao!.total).toBe(60 * 100 + 40 * 110)
  })
})

describe('Caso D — 13 unidades, só caixa fechada de 12', () => {
  const snap = snapshot([item('u', 13)], [grupo('A', 0)], [oferta('u', 'A', 1200, { unidadesPorEmbalagem: 12 })])
  it('sem autorização de excesso, não há cobertura exata', () => {
    const c = resolverEstrategia(solver, snap, 'otimizada')
    expect(c.status).toBe('INFEASIBLE')
    expect(c.mensagens.join(' ')).toMatch(/exatamente/)
  })
  it('o validador recusa comprar 24 (excesso não autorizado)', () => {
    const v = validar(snap, { [snap.ofertas[0]!.id]: 2 })
    expect(v.completo).toBe(false)
    expect(v.problemas.join(' ')).toMatch(/acima da necessidade/)
  })
})

describe('Caso E — alterar o prazo não altera propostas', () => {
  const ofertas = [
    oferta('p', 'Tarde', 100, { entregaPrevista: '2026-12-20' }),
    oferta('p', 'Cedo', 120, { entregaPrevista: '2026-12-05' }),
  ]
  const base = snapshot([item('p', 10)], [grupo('Tarde', 0), grupo('Cedo', 0)], ofertas)
  const comPrazo = { ...base, precisoReceberAte: '2026-12-08' }

  it('o prazo só muda a estratégia "dentro do prazo"; as propostas continuam todas lá', () => {
    expect(comPrazo.ofertas).toBe(base.ofertas)
    const otim = resolverEstrategia(solver, comPrazo, 'otimizada')
    expect(otim.validacao!.total).toBe(1000) // usa a mais barata, mesmo atrasada
    expect(otim.validacao!.alertas.join(' ')).toMatch(/após o prazo/)
    const prazo = resolverEstrategia(solver, comPrazo, 'dentro_prazo')
    expect(prazo.validacao!.total).toBe(1200)
    // Sem prazo definido, "dentro do prazo" = otimizada.
    expect(resolverEstrategia(solver, base, 'dentro_prazo').validacao!.total).toBe(1000)
  })

  it('previsão de entrega pendente não conta como dentro do prazo', () => {
    const s = snapshot([item('p', 1)], [grupo('G', 0, 0, { entregaPrevista: null })], [oferta('p', 'G', 100)], { precisoReceberAte: '2026-12-08' })
    const c = resolverEstrategia(solver, s, 'dentro_prazo')
    expect(c.status).toBe('INFEASIBLE')
    expect(c.mensagens.join(' ')).toMatch(/dentro do prazo/)
  })
})

describe('Caso F — dois representantes da mesma empresa', () => {
  const itens = [item('i1', 1), item('i2', 1)]
  it('mesmo grupo de pedido: os itens somam para o mesmo mínimo', () => {
    const s = snapshot(itens, [grupo('X', 50000), grupo('Z', 0)], [
      oferta('i1', 'X', 30000), oferta('i2', 'X', 30000), // rep 1 e rep 2, regras compatíveis
      oferta('i1', 'Z', 40000), oferta('i2', 'Z', 40000),
    ])
    const c = resolverEstrategia(solver, s, 'otimizada')
    expect(c.validacao!.total).toBe(60000)
  })
  it('grupos separados: não soma mínimos incompatíveis', () => {
    const s = snapshot(itens, [grupo('X-rep1', 50000), grupo('X-rep2', 50000), grupo('Z', 0)], [
      oferta('i1', 'X-rep1', 30000), oferta('i2', 'X-rep2', 30000),
      oferta('i1', 'Z', 40000), oferta('i2', 'Z', 40000),
    ])
    const c = resolverEstrategia(solver, s, 'otimizada')
    expect(c.validacao!.total).toBe(80000)
  })
})

describe('Caso G — liberação de mínimo com validade', () => {
  const montar = (validaAte: string) =>
    snapshot([item('a', 1)], [grupo('L', 50000, 0, { liberacao: { minimo: 10000, validaAte, aprovadaPor: 'gestor' } })], [oferta('a', 'L', 20000)])

  it('liberação válida permite o pedido abaixo do mínimo original', () => {
    const c = resolverEstrategia(solver, montar('2026-12-31T00:00:00Z'), 'otimizada')
    expect(c.status).toBe('OPTIMAL')
    expect(c.validacao!.porGrupo[0]!.usaLiberacao).toBe(true)
  })
  it('liberação expirada bloqueia', () => {
    const s = montar('2026-12-01T00:00:00Z')
    expect(resolverEstrategia(solver, s, 'otimizada').status).toBe('INFEASIBLE')
    const v = validar(s, { [s.ofertas[0]!.id]: 1 })
    expect(v.minimosOk).toBe(false)
    expect(v.alertas.join(' ')).toMatch(/expirada/)
  })
})

describe('Regras gerais', () => {
  it('preço ausente nunca é tratado como zero', () => {
    const s = snapshot([item('a', 1)], [grupo('A', 0), grupo('B', 0)], [
      oferta('a', 'A', 500),
      oferta('a', 'B', 0, { precoEmbalagem: null }),
    ])
    const c = resolverEstrategia(solver, s, 'otimizada')
    expect(c.validacao!.total).toBe(500)
  })
  it('estoque não informado não é ilimitado', () => {
    const s = snapshot([item('a', 5)], [grupo('A', 0)], [oferta('a', 'A', 100, { estoqueUnidades: null })])
    expect(resolverEstrategia(solver, s, 'otimizada').status).toBe('INFEASIBLE')
  })
  it('frete fixo entra no custo e pode mudar a escolha', () => {
    const s = snapshot([item('a', 1)], [grupo('Barato', 0, 1000), grupo('Caro', 0, 0)], [
      oferta('a', 'Barato', 500), oferta('a', 'Caro', 1200),
    ])
    expect(resolverEstrategia(solver, s, 'otimizada').validacao!.total).toBe(1200)
  })
  it('menos fornecedores mostra o menor número e o custo dentro dele', () => {
    const s = snapshot([item('a', 1), item('b', 1)], [grupo('A', 0), grupo('B', 0)], [
      oferta('a', 'A', 100), oferta('b', 'A', 300), oferta('a', 'B', 200), oferta('b', 'B', 150),
    ])
    const otim = resolverEstrategia(solver, s, 'otimizada')
    const menos = resolverEstrategia(solver, s, 'menos_fornecedores')
    expect(otim.validacao!.pedidos).toBe(2)
    expect(menos.validacao!.pedidos).toBe(1)
    expect(menos.validacao!.total).toBe(350)
    expect(menos.validacao!.total - otim.validacao!.total).toBe(100)
  })
  it('marca obrigatória exclui outras marcas', () => {
    const s = snapshot([item('a', 1, { regraMarca: 'obrigatoria', marcasAceitas: ['Boa'] })], [grupo('A', 0)], [
      oferta('a', 'A', 100, { marca: 'Outra' }), oferta('a', 'A', 300, { marca: 'Boa' }),
    ])
    expect(resolverEstrategia(solver, s, 'otimizada').validacao!.total).toBe(300)
  })
})
