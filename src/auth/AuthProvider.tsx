import type { Session } from '@supabase/supabase-js'
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { supabase, supabaseConfigurado } from '../lib/supabase'

export type Empresa = {
  id: string
  tipo: string
  cnpj: string
  cnpj_verificado: boolean
  razao_social: string
  nome_fantasia: string | null
  segmento: string | null
  cidade: string | null
  uf: string | null
}
export type Vinculo = { id: string; organization_id: string; papel: string; branch_id: string | null }
export type Perfil = { id: string; nome: string; telefone: string | null; cidade: string | null; uf: string | null; perfil: string }

type Estado = {
  carregando: boolean
  sessao: Session | null
  /** true quando o usuário tem MFA ativo e ainda não validou o código nesta sessão. */
  precisaMfa: boolean
  perfil: Perfil | null
  empresas: Empresa[]
  vinculos: Vinculo[]
  empresaAtual: Empresa | null
  papeisAtuais: string[]
  trocarEmpresa: (id: string) => void
  recarregar: () => Promise<void>
}

const Ctx = createContext<Estado | null>(null)
const CHAVE_EMPRESA = 'conecta.empresaAtual'

export function AuthProvider({ children }: { children: ReactNode }) {
  const [carregando, setCarregando] = useState(supabaseConfigurado)
  const [sessao, setSessao] = useState<Session | null>(null)
  const [precisaMfa, setPrecisaMfa] = useState(false)
  const [perfil, setPerfil] = useState<Perfil | null>(null)
  const [empresas, setEmpresas] = useState<Empresa[]>([])
  const [vinculos, setVinculos] = useState<Vinculo[]>([])
  const [empresaId, setEmpresaId] = useState<string | null>(() => localStorage.getItem(CHAVE_EMPRESA))

  const carregarDados = useCallback(async (s: Session | null) => {
    if (!s) {
      setPerfil(null)
      setEmpresas([])
      setVinculos([])
      setPrecisaMfa(false)
      return
    }
    const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel()
    const falta = aal?.nextLevel === 'aal2' && aal.currentLevel !== 'aal2'
    setPrecisaMfa(falta)
    if (falta) return
    const [p, v] = await Promise.all([
      supabase.from('profiles').select('id, nome, telefone, cidade, uf, perfil').eq('id', s.user.id).maybeSingle(),
      supabase.from('memberships').select('id, organization_id, papel, branch_id').eq('user_id', s.user.id).eq('ativo', true),
    ])
    setPerfil((p.data as Perfil | null) ?? null)
    const vs = (v.data as Vinculo[] | null) ?? []
    setVinculos(vs)
    const ids = [...new Set(vs.map((x) => x.organization_id))]
    if (ids.length) {
      const { data } = await supabase
        .from('organizations')
        .select('id, tipo, cnpj, cnpj_verificado, razao_social, nome_fantasia, segmento, cidade, uf')
        .in('id', ids)
        .order('razao_social')
      setEmpresas((data as Empresa[] | null) ?? [])
    } else {
      setEmpresas([])
    }
  }, [])

  useEffect(() => {
    if (!supabaseConfigurado) return
    let ativo = true
    supabase.auth.getSession().then(async ({ data }) => {
      if (!ativo) return
      setSessao(data.session)
      await carregarDados(data.session)
      if (ativo) setCarregando(false)
    })
    const { data } = supabase.auth.onAuthStateChange((evento, s) => {
      setSessao(s)
      // Evita chamar o Supabase dentro do callback (recomendação da biblioteca).
      if (evento !== 'TOKEN_REFRESHED') setTimeout(() => void carregarDados(s), 0)
    })
    return () => {
      ativo = false
      data.subscription.unsubscribe()
    }
  }, [carregarDados])

  const empresaAtual = useMemo(
    () => empresas.find((e) => e.id === empresaId) ?? empresas[0] ?? null,
    [empresas, empresaId],
  )
  const papeisAtuais = useMemo(
    () => vinculos.filter((v) => v.organization_id === empresaAtual?.id).map((v) => v.papel),
    [vinculos, empresaAtual],
  )

  const trocarEmpresa = useCallback((id: string) => {
    localStorage.setItem(CHAVE_EMPRESA, id)
    setEmpresaId(id)
  }, [])

  const recarregar = useCallback(() => carregarDados(sessao), [carregarDados, sessao])

  const valor = useMemo<Estado>(
    () => ({ carregando, sessao, precisaMfa, perfil, empresas, vinculos, empresaAtual, papeisAtuais, trocarEmpresa, recarregar }),
    [carregando, sessao, precisaMfa, perfil, empresas, vinculos, empresaAtual, papeisAtuais, trocarEmpresa, recarregar],
  )
  return <Ctx.Provider value={valor}>{children}</Ctx.Provider>
}

export function useAuth(): Estado {
  const v = useContext(Ctx)
  if (!v) throw new Error('useAuth fora do AuthProvider')
  return v
}

/** Limpa dados locais ao sair (o documento pede para não deixar resíduos). */
export async function sair(escopo: 'local' | 'global' | 'others' = 'local') {
  await supabase.auth.signOut({ scope: escopo })
  if (escopo !== 'others') {
    localStorage.removeItem(CHAVE_EMPRESA)
    // Rascunhos de importação podem conter dados da empresa.
    for (const k of Object.keys(localStorage)) if (k.startsWith('conecta.importacao.')) localStorage.removeItem(k)
    sessionStorage.clear()
  }
}
