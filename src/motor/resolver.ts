import { explicarMinimos, montarModelo, type Modelo, type OpcoesModelo } from './modelo'
import { validar } from './validador'
import type { Alocacao, Cenario, Estrategia, Snapshot, StatusSolver } from './tipos'

/** Interface mínima do HiGHS (facilita testes e o uso em Worker). */
export type SolverHighs = {
  solve(
    lp: string,
    opcoes?: Record<string, string | number | boolean>,
  ): { Status: string; ObjectiveValue: number; Columns: Record<string, { Primal?: number }> }
}

type Rodada = { status: StatusSolver; alocacao: Alocacao; objetivo: number | null; mensagens: string[] }

const agoraMs = () => (typeof performance !== 'undefined' ? performance.now() : Date.now())

function rodar(solver: SolverHighs, snap: Snapshot, op: OpcoesModelo, tempoLimiteS: number): Rodada {
  const m: Modelo = montarModelo(snap, op)
  if (m.inviavel.length) return { status: 'INFEASIBLE', alocacao: {}, objetivo: null, mensagens: m.inviavel }

  let r
  try {
    r = solver.solve(m.lp, { time_limit: Math.max(0.1, tempoLimiteS), mip_rel_gap: 0, output_flag: false })
  } catch (e) {
    return { status: 'ERROR', alocacao: {}, objetivo: null, mensagens: [`Falha no solver: ${String(e)}`] }
  }

  const extrair = (): Alocacao | null => {
    const a: Alocacao = {}
    for (const [v, o] of m.x) {
      const p = r.Columns[v]?.Primal
      if (p == null || !Number.isFinite(p)) return null
      const n = Math.round(p)
      if (Math.abs(p - n) > 1e-6) return null
      if (n > 0) a[o.id] = n
    }
    return a
  }

  switch (r.Status) {
    case 'Optimal': {
      const a = extrair()
      if (!a) return { status: 'ERROR', alocacao: {}, objetivo: null, mensagens: ['Solução do solver não é inteira.'] }
      return { status: 'OPTIMAL', alocacao: a, objetivo: Math.round(r.ObjectiveValue), mensagens: [] }
    }
    case 'Infeasible':
      return { status: 'INFEASIBLE', alocacao: {}, objetivo: null, mensagens: [] }
    case 'Time limit reached': {
      const a = extrair()
      if (a && Object.keys(a).length) {
        return { status: 'FEASIBLE', alocacao: a, objetivo: Math.round(r.ObjectiveValue), mensagens: ['Limite de tempo atingido: melhor solução encontrada, sem prova de que é a ótima.'] }
      }
      return { status: 'UNKNOWN', alocacao: {}, objetivo: null, mensagens: ['Limite de tempo atingido sem encontrar solução. Isso NÃO prova que a compra é inviável.'] }
    }
    default:
      return { status: 'ERROR', alocacao: {}, objetivo: null, mensagens: [`Solver terminou com estado "${r.Status}".`] }
  }
}

/**
 * Executa uma estratégia e devolve um CENÁRIO separado (nunca altera a seleção
 * atual). Toda solução passa pela validação independente antes de ser
 * considerada aplicável.
 */
export function resolverEstrategia(
  solver: SolverHighs,
  snap: Snapshot,
  estrategia: Estrategia,
  opcoes: { tempoLimiteS?: number } = {},
): Cenario {
  const inicio = agoraMs()
  const limite = opcoes.tempoLimiteS ?? 10
  const mensagens: string[] = []
  let rodada: Rodada

  if (estrategia === 'menores_precos') {
    rodada = rodar(solver, snap, { objetivo: 'custo', semMinimos: true }, limite)
    mensagens.push('Escolhe o menor preço de cada item, sem considerar pedido mínimo nem frete. Pode gerar pedidos abaixo do mínimo.')
  } else if (estrategia === 'dentro_prazo') {
    if (!snap.precisoReceberAte) mensagens.push('Nenhum prazo de recebimento definido: o resultado é igual ao da compra otimizada.')
    rodada = rodar(solver, snap, { objetivo: 'custo', dentroDoPrazo: true }, limite)
    if (rodada.status === 'INFEASIBLE') rodada.mensagens.push(...explicarMinimos(snap, true))
  } else if (estrategia === 'menos_fornecedores') {
    // Lexicográfica: 1) menor número de fornecedores; 2) menor custo com esse número.
    const fase1 = rodar(solver, snap, { objetivo: 'grupos' }, limite / 2)
    if (fase1.status !== 'OPTIMAL') {
      rodada = fase1
      if (fase1.status === 'FEASIBLE') rodada.mensagens.push('Não foi possível provar o menor número de fornecedores no tempo disponível.')
    } else {
      const k = fase1.objetivo ?? 0
      const fase2 = rodar(solver, snap, { objetivo: 'custo', maxGrupos: k }, limite / 2)
      rodada = fase2
      mensagens.push(`Menor número possível de fornecedores: ${k}. Entre as opções com ${k}, esta é a de menor custo.`)
    }
    if (rodada.status === 'INFEASIBLE') rodada.mensagens.push(...explicarMinimos(snap, false))
  } else if (estrategia === 'integral') {
    rodada = rodar(solver, snap, { objetivo: 'custo', exatamenteUmGrupo: true }, limite)
    if (rodada.status === 'INFEASIBLE') rodada.mensagens.push('Nenhum fornecedor sozinho atende toda a necessidade respeitando o mínimo.')
  } else {
    rodada = rodar(solver, snap, { objetivo: 'custo' }, limite)
    if (rodada.status === 'INFEASIBLE') rodada.mensagens.push(...explicarMinimos(snap, false))
  }

  mensagens.push(...rodada.mensagens)
  let status = rodada.status
  let validacao = null
  if (status === 'OPTIMAL' || status === 'FEASIBLE') {
    validacao = validar(snap, rodada.alocacao)
    const exigeMinimos = estrategia !== 'menores_precos'
    const ok = validacao.completo && validacao.problemas.length === 0 && (!exigeMinimos || validacao.minimosOk)
    if (!ok) {
      status = 'ERROR'
      mensagens.push('A validação independente reprovou a solução do solver; ela não pode ser aplicada.', ...validacao.problemas)
    } else if (rodada.objetivo != null) {
      // Confere o custo calculado pelo solver com o recálculo em centavos.
      const esperado = estrategia === 'menores_precos' ? validacao.mercadoria : validacao.total
      if (esperado !== rodada.objetivo) {
        status = 'ERROR'
        mensagens.push(`Divergência de custo entre solver (${rodada.objetivo}) e validação (${esperado}).`)
      }
    }
  }

  return {
    estrategia,
    status,
    alocacao: status === 'ERROR' ? {} : rodada.alocacao,
    validacao,
    tempoMs: Math.round(agoraMs() - inicio),
    versaoSnapshot: snap.versao,
    mensagens,
  }
}
