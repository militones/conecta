/// <reference lib="webworker" />
import highsLoader from 'highs'
import wasmUrl from '../../node_modules/highs/build/highs.wasm?url'
import { resolverEstrategia, type SolverHighs } from './resolver'
import type { Cenario, Estrategia, Snapshot } from './tipos'

export type PedidoMotor = { id: number; snap: Snapshot; estrategias: Estrategia[]; tempoLimiteS: number }
export type RespostaMotor =
  | { tipo: 'progresso'; id: number; feitas: number; total: number; atual: Estrategia }
  | { tipo: 'cenario'; id: number; cenario: Cenario }
  | { tipo: 'fim'; id: number }
  | { tipo: 'erro'; id: number; mensagem: string }

const enviar = (m: RespostaMotor) => (self as unknown as Worker).postMessage(m)

self.onmessage = async (e: MessageEvent<PedidoMotor>) => {
  const { id, snap, estrategias, tempoLimiteS } = e.data
  try {
    const highs = (await highsLoader({ locateFile: () => wasmUrl })) as unknown as SolverHighs
    for (let i = 0; i < estrategias.length; i++) {
      const est = estrategias[i]!
      enviar({ tipo: 'progresso', id, feitas: i, total: estrategias.length, atual: est })
      enviar({ tipo: 'cenario', id, cenario: resolverEstrategia(highs, snap, est, { tempoLimiteS }) })
    }
    enviar({ tipo: 'fim', id })
  } catch (err) {
    enviar({ tipo: 'erro', id, mensagem: String(err) })
  }
}
