import { createClient } from '@supabase/supabase-js'

// Aceita a URL com ou sem "/rest/v1/" no final (o cliente precisa só da base).
const url = String(import.meta.env.VITE_SUPABASE_URL ?? '')
  .trim()
  .replace(/\/rest\/v1\/?$/, '')
  .replace(/\/+$/, '')
const chave = String(import.meta.env.VITE_SUPABASE_ANON_KEY ?? '').trim()

export const supabaseConfigurado = Boolean(url && chave)

// Só a chave "publishable"/"anon" pode ficar aqui. NUNCA a secreta.
export const supabase = createClient(url || 'http://localhost', chave || 'sem-chave', {
  auth: { flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
})

/** Endereço base do site (funciona em localhost e em usuario.github.io/conecta/). */
export function urlBase(): string {
  return window.location.origin + window.location.pathname
}
