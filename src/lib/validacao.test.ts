import { esquemaCadastro, esquemaEmpresa, problemasSenha, errosPorCampo } from './validacao'

const base = {
  nome: 'Maria Silva',
  email: 'Maria@Exemplo.com',
  telefone: '',
  cidade: 'Joinville',
  uf: 'SC' as const,
  perfil: 'comprador' as const,
  senha: 'segura123',
  confirmar: 'segura123',
  termos: true as const,
}

describe('cadastro', () => {
  it('aceita dados válidos e normaliza o e-mail', () => {
    const r = esquemaCadastro.safeParse(base)
    expect(r.success).toBe(true)
    if (r.success) expect(r.data.email).toBe('maria@exemplo.com')
  })
  it('exige aceite dos termos', () => {
    const r = esquemaCadastro.safeParse({ ...base, termos: false })
    expect(r.success).toBe(false)
    if (!r.success) expect(errosPorCampo(r.error).termos).toBeDefined()
  })
  it('exige senhas iguais', () => {
    const r = esquemaCadastro.safeParse({ ...base, confirmar: 'outra123' })
    expect(r.success).toBe(false)
    if (!r.success) expect(errosPorCampo(r.error).confirmar).toMatch(/conferem/)
  })
  it('regras de senha', () => {
    expect(problemasSenha('abc')).toHaveLength(2)
    expect(problemasSenha('abcdefgh')).toEqual(['um número'])
    expect(problemasSenha('abcdefg1')).toEqual([])
  })
})

describe('empresa', () => {
  it('recusa CNPJ inválido', () => {
    const r = esquemaEmpresa.safeParse({ tipo: 'comprador', cnpj: '11.222.333/0001-82', razao_social: 'X Ltda' })
    expect(r.success).toBe(false)
  })
  it('aceita CNPJ válido', () => {
    const r = esquemaEmpresa.safeParse({ tipo: 'comprador', cnpj: '11.222.333/0001-81', razao_social: 'X Ltda' })
    expect(r.success).toBe(true)
  })
})
