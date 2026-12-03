/** Remove tudo que não for dígito. */
export function soDigitos(valor: string): string {
  return valor.replace(/\D/g, '')
}

/** Valida os dígitos verificadores do CNPJ (mesma regra do banco). */
export function cnpjValido(valor: string): boolean {
  const d = soDigitos(valor)
  if (d.length !== 14 || /^(\d)\1{13}$/.test(d)) return false
  const calc = (base: string, pesos: number[]) => {
    const soma = pesos.reduce((acc, p, i) => acc + Number(base[i]) * p, 0)
    const resto = soma % 11
    return resto < 2 ? 0 : 11 - resto
  }
  const dv1 = calc(d, [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2])
  const dv2 = calc(d, [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2])
  return Number(d[12]) === dv1 && Number(d[13]) === dv2
}

/** 11222333000181 -> 11.222.333/0001-81 (formata parcialmente enquanto digita). */
export function formatarCnpj(valor: string): string {
  const d = soDigitos(valor).slice(0, 14)
  return d
    .replace(/^(\d{2})(\d)/, '$1.$2')
    .replace(/^(\d{2})\.(\d{3})(\d)/, '$1.$2.$3')
    .replace(/\.(\d{3})(\d)/, '.$1/$2')
    .replace(/(\d{4})(\d)/, '$1-$2')
}
