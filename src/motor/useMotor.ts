import { useCallback, useEffect, useRef, useState } from 'react'
import type { Cenario, Estrategia, Snapshot } from './tipos'
import type { PedidoMotor, RespostaMotor } from './worker'

export type EstadoMotor = {
  rodando: boolean
  feitas: number
  total: number
  atual: Estrategia | null
  inicio: number | null
  cenarios: Partial<Record<Estrategia, Cenario>>
  erro: string | null
}

const inicial: EstadoMotor = { rodando: false, feitas: 0, total: 0, atual: null, inicio: null, cenarios: {}, erro: null }

/**
 * Executa o solver num Web Worker (a tela não trava). Cancelar = encerrar o
 * worker. Resultados de uma versão antiga do snapshot são descartados.
 */
export function useMotor(versaoAtual: string) {
  const [estado, setEstado] = useState<EstadoMotor>(inicial)
  const worker = useRef<Worker | null>(null)
  const pedido = useRef(0)
  const versao = useRef(versaoAtual)
  useEffect(() => {
    versao.current = versaoAtual
  }, [versaoAtual])

  const parar = () => {
    worker.current?.terminate()
    worker.current = null
  }
  useEffect(() => parar, [])

  const executar = useCallback((snap: Snapshot, estrategias: Estrategia[], tempoLimiteS = 15) => {
    parar()
    const id = ++pedido.current
    const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
    worker.current = w
    setEstado({ ...inicial, rodando: true, total: estrategias.length, inicio: Date.now() })
    w.onmessage = (e: MessageEvent<RespostaMotor>) => {
      const m = e.data
      if (m.id !== pedido.current) return
      if (m.tipo === 'progresso') setEstado((s) => ({ ...s, feitas: m.feitas, atual: m.atual }))
      else if (m.tipo === 'cenario') {
        // Descarta resultado calculado sobre uma versão que não é mais a atual.
        if (m.cenario.versaoSnapshot !== versao.current) return
        setEstado((s) => ({ ...s, feitas: s.feitas + 1, cenarios: { ...s.cenarios, [m.cenario.estrategia]: m.cenario } }))
      } else if (m.tipo === 'fim') {
        setEstado((s) => ({ ...s, rodando: false, atual: null }))
        parar()
      } else {
        setEstado((s) => ({ ...s, rodando: false, erro: m.mensagem }))
        parar()
      }
    }
    w.onerror = () => {
      setEstado((s) => ({ ...s, rodando: false, erro: 'O motor de cálculo falhou ao iniciar.' }))
      parar()
    }
    const msg: PedidoMotor = { id, snap, estrategias, tempoLimiteS }
    w.postMessage(msg)
  }, [])

  const cancelar = useCallback(() => {
    pedido.current++
    parar()
    setEstado((s) => ({ ...s, rodando: false, atual: null, erro: null }))
  }, [])

  return { estado, executar, cancelar }
}
