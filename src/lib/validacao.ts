import { z } from 'zod'
import { cnpjValido } from './cnpj'

export const UFS = [
  'AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG', 'PA',
  'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO',
] as const

export const PERFIS = [
  { valor: 'comprador', rotulo: 'Comprador / supermercado' },
  { valor: 'representante', rotulo: 'Representante comercial' },
  { valor: 'distribuidor', rotulo: 'Distribuidor / atacadista' },
  { valor: 'industria', rotulo: 'Indústria' },
  { valor: 'outro', rotulo: 'Outro' },
] as const

export const PAPEIS = [
  { valor: 'proprietario', rotulo: 'Proprietário' },
  { valor: 'comprador', rotulo: 'Comprador' },
  { valor: 'gestor_comercial', rotulo: 'Gestor comercial' },
  { valor: 'representante', rotulo: 'Representante' },
  { valor: 'financeiro', rotulo: 'Financeiro' },
] as const
export type Papel = (typeof PAPEIS)[number]['valor']
export const rotuloPapel = (p: string) => PAPEIS.find((x) => x.valor === p)?.rotulo ?? p

export const TIPOS_EMPRESA = [
  { valor: 'comprador', rotulo: 'Compradora (supermercado, mercearia…)' },
  { valor: 'fornecedor', rotulo: 'Fornecedora' },
  { valor: 'distribuidor', rotulo: 'Distribuidor / atacadista' },
  { valor: 'industria', rotulo: 'Indústria' },
] as const

export const VERSAO_TERMOS = '2026-12-03-rascunho'

/** Regras de senha: mínimo 8, com letra e número. */
export function problemasSenha(senha: string): string[] {
  const p: string[] = []
  if (senha.length < 8) p.push('pelo menos 8 caracteres')
  if (!/[A-Za-z]/.test(senha)) p.push('uma letra')
  if (!/\d/.test(senha)) p.push('um número')
  return p
}

const senha = z.string().refine((s) => problemasSenha(s).length === 0, {
  message: 'A senha precisa de pelo menos 8 caracteres, com letras e números.',
})

export const esquemaCadastro = z
  .object({
    nome: z.string().trim().min(2, 'Informe seu nome.').max(120),
    email: z.string().trim().toLowerCase().email('E-mail inválido.'),
    telefone: z
      .string()
      .trim()
      .regex(/^(\+?[0-9 ()-]{8,20})?$/, 'Telefone inválido.')
      .optional()
      .or(z.literal('')),
    cidade: z.string().trim().max(80).optional().or(z.literal('')),
    uf: z.enum(UFS).optional().or(z.literal('')),
    perfil: z.enum(['comprador', 'representante', 'distribuidor', 'industria', 'outro']),
    senha,
    confirmar: z.string(),
    termos: z.literal(true, { error: 'É preciso aceitar os termos e a política de privacidade.' }),
  })
  .refine((d) => d.senha === d.confirmar, { path: ['confirmar'], message: 'As senhas não conferem.' })

export const esquemaNovaSenha = z
  .object({ senha, confirmar: z.string() })
  .refine((d) => d.senha === d.confirmar, { path: ['confirmar'], message: 'As senhas não conferem.' })

export const esquemaEmpresa = z.object({
  tipo: z.enum(['comprador', 'fornecedor', 'distribuidor', 'industria']),
  cnpj: z.string().refine(cnpjValido, 'CNPJ inválido (confira os dígitos).'),
  razao_social: z.string().trim().min(2, 'Informe a razão social.').max(150),
  nome_fantasia: z.string().trim().max(150).optional().or(z.literal('')),
  segmento: z.string().trim().max(80).optional().or(z.literal('')),
  cidade: z.string().trim().max(80).optional().or(z.literal('')),
  uf: z.enum(UFS).optional().or(z.literal('')),
})

export const esquemaConvite = z.object({
  email: z.string().trim().toLowerCase().email('E-mail inválido.'),
  papel: z.enum(['proprietario', 'comprador', 'gestor_comercial', 'representante', 'financeiro']),
  branch_id: z.string().optional(),
})

/** Converte erros do zod em { campo: mensagem }. */
export function errosPorCampo(erro: z.ZodError): Record<string, string> {
  const r: Record<string, string> = {}
  for (const issue of erro.issues) {
    const campo = String(issue.path[0] ?? '_')
    r[campo] ??= issue.message
  }
  return r
}
