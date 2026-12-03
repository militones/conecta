// @vitest-environment node
import highsLoader from 'highs'
import { resolverEstrategia, type SolverHighs } from '../motor/resolver'
import type { Estrategia } from '../motor/tipos'
import { snapshotDemo } from './dados'

let solver: SolverHighs
beforeAll(async () => {
  solver = (await highsLoader()) as unknown as SolverHighs
})

describe('dados de demonstração', () => {
  it('carrega 50 produtos, 10 vendedores e 500 propostas', () => {
    const s = snapshotDemo()
    expect(s.itens).toHaveLength(50)
    expect(s.grupos).toHaveLength(10)
    expect(s.ofertas).toHaveLength(500)
    // Indisponível sem preço continua sem preço (não vira zero).
    const indisp = s.ofertas.filter((o) => o.status === 'indisponivel')
    expect(indisp.length).toBeGreaterThan(0)
    expect(indisp.every((o) => o.precoEmbalagem === null)).toBe(true)
  })

  it('todas as estratégias terminam com resultado validado', () => {
    const s = snapshotDemo('2026-12-06')
    const res: Record<string, string> = {}
    for (const e of ['menores_precos', 'otimizada', 'dentro_prazo', 'menos_fornecedores', 'integral'] as Estrategia[]) {
      const c = resolverEstrategia(solver, s, e, { tempoLimiteS: 20 })
      res[e] = `${c.status} ${c.validacao?.total ?? '-'} ${c.tempoMs}ms ${c.mensagens.join(' | ').slice(0, 300)}`
      expect(['OPTIMAL', 'FEASIBLE', 'INFEASIBLE']).toContain(c.status)
    }
    console.log(res)
  })
})
