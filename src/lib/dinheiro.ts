/** Dinheiro sempre em centavos inteiros; texto só na borda (tela). */

/** "1.234,50" -> 123450 centavos; null se vazio; NaN se inválido. */
export function reaisParaCentavos(v: string): number | null {
  const s = v.trim().replace(/^R\$\s*/i, '')
  if (!s) return null
  if (!/^\d{1,3}(\.\d{3})*(,\d{1,2})?$|^\d+(,\d{1,2})?$/.test(s)) return NaN
  const [int, dec = ''] = s.replace(/\./g, '').split(',')
  return Number(int) * 100 + Number(dec.padEnd(2, '0'))
}

/** 123450 -> "1234,50" (para preencher campo de edição). */
export const centavosParaReais = (c: number | null | undefined) => (c == null ? '' : (c / 100).toFixed(2).replace('.', ','))

/** 123450 -> "R$ 1.234,50" */
export const brl = (c: number) => (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
