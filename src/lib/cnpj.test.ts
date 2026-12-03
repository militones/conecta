import { cnpjValido, formatarCnpj, soDigitos } from './cnpj'

describe('cnpj', () => {
  it('aceita CNPJs válidos, com ou sem máscara', () => {
    expect(cnpjValido('11.222.333/0001-81')).toBe(true)
    expect(cnpjValido('11444777000161')).toBe(true)
  })
  it('recusa dígito verificador errado', () => {
    expect(cnpjValido('11.222.333/0001-82')).toBe(false)
    expect(cnpjValido('11444777000162')).toBe(false)
  })
  it('recusa tamanho errado e sequências repetidas', () => {
    expect(cnpjValido('1122233300018')).toBe(false)
    expect(cnpjValido('00000000000000')).toBe(false)
    expect(cnpjValido('')).toBe(false)
  })
  it('formata enquanto digita', () => {
    expect(formatarCnpj('11222333000181')).toBe('11.222.333/0001-81')
    expect(formatarCnpj('11222')).toBe('11.222')
    expect(soDigitos('11.222.333/0001-81')).toBe('11222333000181')
  })
})
