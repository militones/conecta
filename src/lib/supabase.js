import { createClient } from '@supabase/supabase-js'

// Aceita a URL com ou sem "/rest/v1/" no final (o cliente precisa só da base).
const url = (import.meta.env.VITE_SUPABASE_URL || '')
  .trim()
  .replace(/\/rest\/v1\/?$/, '')
  .replace(/\/+$/, '')
const key = import.meta.env.VITE_SUPABASE_ANON_KEY

export const supabaseConfigurado = Boolean(url && key)

// Só a chave "anon"/"publishable" vai aqui. NUNCA a "service_role".
export const supabase = supabaseConfigurado ? createClient(url, key) : null
