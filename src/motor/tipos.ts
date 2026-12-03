/**
 * Tipos do motor de compras. Dinheiro SEMPRE em centavos inteiros.
 * Quantidades de demanda/estoque em unidades base; alocação em embalagens inteiras.
 * Campos ausentes são `null` e viram pendência — nunca zero, grátis ou ilimitado.
 */
export type Centavos = number

export type RegraMarca = 'livre' | 'obrigatoria' | 'preferencial'

export type Item = {
  id: string
  descricao: string
  /** Demanda restante em unidades base (inteiro > 0). */
  demanda: number
  regraMarca: RegraMarca
  /** Para regra 'obrigatoria': marcas aceitas (inclui equivalentes aprovados). */
  marcasAceitas?: string[]
}

export type StatusOferta = 'disponivel' | 'indisponivel' | 'nao_respondido'

export type Oferta = {
  id: string
  itemId: string
  /** Grupo de pedido (fornecedor legal + regras comerciais compatíveis). */
  grupoId: string
  versao: number
  marca: string | null
  status: StatusOferta
  unidadesPorEmbalagem: number | null
  precoEmbalagem: Centavos | null
  estoqueUnidades: number | null
  /** AAAA-MM-DD informada pelo vendedor; null = previsão pendente (usa a do grupo, se houver). */
  entregaPrevista: string | null
  /** Validade da proposta (ISO). null = sem validade informada. */
  validaAte?: string | null
}

export type Liberacao = {
  /** Mínimo excepcional aprovado para este grupo. */
  minimo: Centavos
  validaAte: string
  aprovadaPor: string
}

export type Grupo = {
  id: string
  /** Nome do fornecedor legal. */
  fornecedor: string
  representante?: string
  /** Pedido mínimo sobre a mercadoria (sem frete). null = não informado. */
  minimo: Centavos | null
  /** Frete fixo cobrado se o pedido for feito. null = não informado. */
  frete: Centavos | null
  pagamento: string | null
  entregaPrevista: string | null
  liberacao?: Liberacao | null
}

export type Snapshot = {
  versao: string
  itens: Item[]
  ofertas: Oferta[]
  grupos: Grupo[]
  /** "Preciso receber até" (AAAA-MM-DD), opcional. */
  precisoReceberAte: string | null
  /** Momento de referência para validades (ISO). */
  agora: string
}

/** ofertaId -> número de embalagens. */
export type Alocacao = Record<string, number>

export type Estrategia = 'menores_precos' | 'otimizada' | 'dentro_prazo' | 'menos_fornecedores' | 'integral'

export const ROTULO_ESTRATEGIA: Record<Estrategia, string> = {
  menores_precos: 'Menores preços',
  otimizada: 'Compra otimizada',
  dentro_prazo: 'Dentro do prazo',
  menos_fornecedores: 'Menos fornecedores',
  integral: 'Compra integral (1 fornecedor)',
}

export type StatusSolver = 'OPTIMAL' | 'FEASIBLE' | 'INFEASIBLE' | 'UNKNOWN' | 'ERROR' | 'CANCELLED'

export const ROTULO_STATUS: Record<StatusSolver, string> = {
  OPTIMAL: 'Ótimo comprovado',
  FEASIBLE: 'Viável (ótimo não comprovado)',
  INFEASIBLE: 'Inviável comprovado',
  UNKNOWN: 'Tempo esgotado sem solução',
  ERROR: 'Erro',
  CANCELLED: 'Cancelado',
}

export type ResumoGrupo = {
  grupoId: string
  fornecedor: string
  mercadoria: Centavos
  /** Mínimo que vale agora (liberação válida substitui o mínimo do grupo). */
  minimoEfetivo: Centavos | null
  usaLiberacao: boolean
  falta: Centavos
  frete: Centavos
  total: Centavos
  embalagens: number
  itens: number
  /** sem_selecao | atingido | abaixo | incompleto (condições não informadas) */
  situacao: 'sem_selecao' | 'atingido' | 'abaixo' | 'incompleto'
  entregaPrevista: string | null
  entregaAposPrazo: boolean
  entregaPendente: boolean
}

export type ResumoItem = {
  itemId: string
  demanda: number
  unidades: number
  falta: number
  excesso: number
}

export type Validacao = {
  /** Cobre exatamente a demanda, respeita estoque/embalagem/elegibilidade E todos os mínimos. */
  valido: boolean
  completo: boolean
  minimosOk: boolean
  problemas: string[]
  alertas: string[]
  porItem: ResumoItem[]
  porGrupo: ResumoGrupo[]
  mercadoria: Centavos
  frete: Centavos
  total: Centavos
  pedidos: number
}

export type Cenario = {
  estrategia: Estrategia
  status: StatusSolver
  alocacao: Alocacao
  validacao: Validacao | null
  tempoMs: number
  versaoSnapshot: string
  mensagens: string[]
}
