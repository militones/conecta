/** Listas fixas usadas no cadastro de produtos, carteira e cotações (iguais às do banco). */
export const CATEGORIAS = [
  { valor: 'mercearia', rotulo: 'Mercearia' },
  { valor: 'bebidas', rotulo: 'Bebidas' },
  { valor: 'higiene', rotulo: 'Higiene' },
  { valor: 'limpeza', rotulo: 'Limpeza' },
  { valor: 'frios', rotulo: 'Frios' },
  { valor: 'laticinios', rotulo: 'Laticínios' },
  { valor: 'congelados', rotulo: 'Congelados' },
  { valor: 'hortifruti', rotulo: 'Hortifrúti' },
  { valor: 'acougue', rotulo: 'Açougue' },
  { valor: 'padaria', rotulo: 'Padaria' },
  { valor: 'pet', rotulo: 'Pet' },
  { valor: 'bazar', rotulo: 'Bazar' },
  { valor: 'outros', rotulo: 'Outros' },
] as const

export const UNIDADES = [
  { valor: 'un', rotulo: 'unidade' },
  { valor: 'kg', rotulo: 'kg' },
  { valor: 'g', rotulo: 'g' },
  { valor: 'l', rotulo: 'litro' },
  { valor: 'ml', rotulo: 'mL' },
  { valor: 'dz', rotulo: 'dúzia' },
  { valor: 'm', rotulo: 'metro' },
] as const

export const FUSOS = [
  { valor: 'America/Sao_Paulo', rotulo: 'Brasília (SP, SC, PR, RS, RJ, MG, GO, DF, BA...)' },
  { valor: 'America/Fortaleza', rotulo: 'Fortaleza (CE, RN, PB, MA, PI)' },
  { valor: 'America/Recife', rotulo: 'Recife (PE)' },
  { valor: 'America/Belem', rotulo: 'Belém (PA, AP)' },
  { valor: 'America/Cuiaba', rotulo: 'Cuiabá (MT, MS)' },
  { valor: 'America/Manaus', rotulo: 'Manaus (AM)' },
  { valor: 'America/Porto_Velho', rotulo: 'Porto Velho (RO)' },
  { valor: 'America/Boa_Vista', rotulo: 'Boa Vista (RR)' },
  { valor: 'America/Rio_Branco', rotulo: 'Rio Branco (AC)' },
  { valor: 'America/Noronha', rotulo: 'Fernando de Noronha' },
] as const

export const REGRAS_MARCA = [
  { valor: 'livre', rotulo: 'Livre' },
  { valor: 'preferencial', rotulo: 'Preferencial' },
  { valor: 'obrigatoria', rotulo: 'Obrigatória' },
] as const

export const STATUS_COTACAO: Record<string, { rotulo: string; classe: string }> = {
  rascunho: { rotulo: 'Rascunho', classe: 'selo' },
  aberta: { rotulo: 'Aberta', classe: 'selo selo-ok' },
  recebendo: { rotulo: 'Recebendo propostas', classe: 'selo selo-ok' },
  analise: { rotulo: 'Em análise', classe: 'selo selo-alerta' },
  negociacao: { rotulo: 'Em negociação', classe: 'selo selo-alerta' },
  aprovacao: { rotulo: 'Em aprovação', classe: 'selo selo-alerta' },
  parcialmente_fechada: { rotulo: 'Parcialmente fechada', classe: 'selo selo-alerta' },
  concluida: { rotulo: 'Concluída', classe: 'selo selo-ok' },
  expirada: { rotulo: 'Expirada', classe: 'selo selo-erro' },
  cancelada: { rotulo: 'Cancelada', classe: 'selo' },
}

export const EM_ANDAMENTO = ['aberta', 'recebendo', 'analise', 'negociacao', 'aprovacao', 'parcialmente_fechada']

export const rotuloCategoria = (v: string | null | undefined) => CATEGORIAS.find((c) => c.valor === v)?.rotulo ?? '—'
export const rotuloUnidade = (v: string) => UNIDADES.find((u) => u.valor === v)?.rotulo ?? v

/** Remove acentos, caixa e espaços extras (comparação de nomes). */
export function normalizar(s: string | null | undefined): string {
  return (s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()
}

/** GTIN/EAN-8, 12, 13 ou 14 com dígito verificador (mesma regra do banco). */
export function gtinValido(g: string): boolean {
  if (!/^\d+$/.test(g) || ![8, 12, 13, 14].includes(g.length)) return false
  let soma = 0
  for (let i = 1; i < g.length; i++) soma += Number(g[g.length - 1 - i]) * (i % 2 === 1 ? 3 : 1)
  return (10 - (soma % 10)) % 10 === Number(g[g.length - 1])
}
