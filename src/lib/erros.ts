/** Traduz mensagens comuns do Supabase sem expor detalhes internos. */
export function mensagemErro(e: unknown): string {
  const msg = typeof e === 'object' && e && 'message' in e ? String((e as { message: unknown }).message) : String(e)
  const m = msg.toLowerCase()
  if (m.includes('invalid login credentials')) return 'E-mail ou senha incorretos.'
  if (m.includes('email not confirmed')) return 'Confirme seu e-mail antes de entrar. Veja sua caixa de entrada.'
  if (m.includes('user already registered')) return 'Já existe uma conta com este e-mail.'
  if (m.includes('captcha')) return 'Confirme a verificação "Não sou um robô" e tente de novo.'
  if (m.includes('rate limit') || m.includes('too many')) return 'Muitas tentativas. Aguarde alguns minutos e tente de novo.'
  if (m.includes('same password') || m.includes('should be different')) return 'A nova senha precisa ser diferente da atual.'
  if (m.includes('weak') || m.includes('password should')) return 'Senha fraca. Use pelo menos 8 caracteres, com letras e números.'
  if (m.includes('invalid totp') || m.includes('invalid code') || m.includes('expired')) return 'Código inválido ou expirado.'
  if (m.includes('failed to fetch') || m.includes('network')) return 'Sem conexão com o servidor. Verifique sua internet.'
  if (m.includes('produtos_gtin_unico')) return 'Já existe um produto com este EAN/GTIN.'
  if (m.includes('produtos_codigo_unico')) return 'Já existe um produto com este código interno.'
  if (m.includes('produtos_nome_marca_unico')) return 'Já existe um produto com esta descrição e marca.'
  if (m.includes('produtos_gtin_check')) return 'EAN/GTIN inválido (confira o dígito verificador).'
  if (m.includes('cotacao_itens_cotacao_id_produto_id_key')) return 'Este produto já está na cotação.'
  if (m.includes('cotacao_destinatarios_pkey')) return 'Este fornecedor já está na cotação.'
  if (m.includes('cotacao_itens_check')) return 'Marca obrigatória exige informar as marcas aceitas.'
  if (m.includes('row-level security') || m.includes('permission denied')) return 'Sem permissão para esta ação.'
  // Erros que as nossas funções levantam de propósito (texto já pronto para o usuário).
  const codigo = typeof e === 'object' && e && 'code' in e ? String((e as { code: unknown }).code) : ''
  if (['22023', '54000', '42501'].includes(codigo)) return msg
  // Mensagens das nossas funções do banco já vêm em português.
  if (/[áéíóúãõç]/i.test(msg) || /^(cnpj|sem permiss|limite|convite|a empresa|filial|confirme|não autenticado)/i.test(msg)) return msg
  return 'Não foi possível concluir. Tente novamente.'
}
