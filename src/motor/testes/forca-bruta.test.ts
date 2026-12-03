// @vitest-environment node
import highsLoader from 'highs'
import { resolverEstrategia, type SolverHighs } from '../resolver'
import type { Alocacao, Snapshot } from '../tipos'
import { validar } from '../validador'
import { grupo, item, oferta, snapshot } from './util'

/** Gerador pseudoaleatório com semente (resultados reproduzíveis). */
function rng(semente: number) {
  let s = semente >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 2 ** 32
  }
}

function instancia(semente: number): Snapshot {
  const r = rng(semente)
  const int = (a: number, b: number) => a + Math.floor(r() * (b - a + 1))
  const itens = [item('i1', int(1, 6)), item('i2', int(1, 6))]
  const grupos = ['A', 'B', 'C'].map((g) => grupo(g, int(0, 3) * 500, int(0, 2) * 100))
  const ofertas = []
  for (const it of itens)
    for (const g of grupos)
      if (r() < 0.8)
        ofertas.push(oferta(it.id, g.id, int(1, 20) * 50, { unidadesPorEmbalagem: int(1, 3), estoqueUnidades: int(1, 6) }))
  return snapshot(itens, grupos, ofertas)
}

/** Enumera TODAS as alocações e devolve o menor total válido (ou null). */
function otimoPorForcaBruta(s: Snapshot): number | null {
  const limites = s.ofertas.map((o) => Math.floor(o.estoqueUnidades! / o.unidadesPorEmbalagem!))
  let melhor: number | null = null
  const atual = new Array(s.ofertas.length).fill(0)
  const visitar = (k: number) => {
    if (k === s.ofertas.length) {
      const a: Alocacao = {}
      s.ofertas.forEach((o, i) => { if (atual[i]) a[o.id] = atual[i] })
      const v = validar(s, a)
      if (v.valido && (melhor === null || v.total < melhor)) melhor = v.total
      return
    }
    for (let q = 0; q <= limites[k]!; q++) {
      atual[k] = q
      visitar(k + 1)
    }
  }
  visitar(0)
  return melhor
}

let solver: SolverHighs
beforeAll(async () => {
  solver = (await highsLoader()) as unknown as SolverHighs
})

describe('solver confere com força bruta em 150 instâncias pequenas', () => {
  it('mesmo custo ótimo, ou inviabilidade nos mesmos casos', () => {
    let viaveis = 0
    for (let semente = 1; semente <= 150; semente++) {
      const s = instancia(semente)
      const esperado = otimoPorForcaBruta(s)
      const c = resolverEstrategia(solver, s, 'otimizada')
      if (esperado === null) {
        expect(c.status, `semente ${semente}`).toBe('INFEASIBLE')
      } else {
        viaveis++
        expect(c.status, `semente ${semente}`).toBe('OPTIMAL')
        expect(c.validacao!.total, `semente ${semente}`).toBe(esperado)
      }
    }
    // Garante que o teste exercitou casos viáveis e inviáveis.
    expect(viaveis).toBeGreaterThan(20)
    expect(viaveis).toBeLessThan(150)
  })
})
