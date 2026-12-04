import { lazy, Suspense, useEffect, type ReactNode } from 'react'
import { HashRouter, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { AuthProvider, useAuth } from './auth/AuthProvider'
import { AppShell } from './components/AppShell'
import { Aviso, Carregando } from './components/ui'
import { supabaseConfigurado } from './lib/supabase'
import { Conta } from './pages/app/Conta'
import { Empresa, NovaEmpresa } from './pages/app/Empresa'
import { Equipe } from './pages/app/Equipe'
import { Cotacao } from './pages/app/Cotacao'
import { Cotacoes } from './pages/app/Cotacoes'
import { Fornecedores } from './pages/app/Fornecedores'
import { Painel } from './pages/app/Painel'
import { Produtos } from './pages/app/Produtos'
import { AceitarConvite, CHAVE_CONVITE } from './pages/publico/AceitarConvite'
import { Cadastrar } from './pages/publico/Cadastrar'
import { Privacidade, Termos } from './pages/publico/Documentos'
import { Entrar } from './pages/publico/Entrar'
import { EsqueciSenha } from './pages/publico/EsqueciSenha'
import { Landing } from './pages/publico/Landing'
import { LayoutPublico } from './pages/publico/LayoutPublico'
import { NovaSenha } from './pages/publico/NovaSenha'
import { Responder } from './pages/publico/Responder'
import { VerificarMfa } from './pages/publico/VerificarMfa'

// Mapa + dados da demonstração carregados só quando usados.
const MapaPreguicoso = lazy(() => import('./pages/mapa/MapaCompras').then((m) => ({ default: m.MapaCompras })))
const MapaCompras = () => <Suspense fallback={<Carregando />}><MapaPreguicoso /></Suspense>
const MapaCotacaoPreguicoso = lazy(() => import('./pages/app/MapaCotacao').then((m) => ({ default: m.MapaCotacao })))
const MapaCotacao = () => <Suspense fallback={<Carregando />}><MapaCotacaoPreguicoso /></Suspense>

/** Área logada: exige sessão e, se o usuário tiver MFA, o código validado. */
function Protegido({ children }: { children: ReactNode }) {
  const { carregando, sessao, precisaMfa } = useAuth()
  const local = useLocation()
  if (carregando) return <Carregando />
  if (!sessao) return <Navigate to="/entrar" replace state={{ de: local.pathname }} />
  if (precisaMfa) return <Navigate to="/mfa" replace />
  return <AppShell>{children}</AppShell>
}

/** Páginas de login/cadastro: quem já está logado vai para o app. */
function SoVisitante({ children }: { children: ReactNode }) {
  const { carregando, sessao } = useAuth()
  if (carregando) return <Carregando />
  if (sessao) return <Navigate to="/app" replace />
  return <>{children}</>
}

/** Trata retornos de e-mail (?tipo=recuperacao) e convites pendentes. */
function Redirecionamentos() {
  const { sessao, carregando, precisaMfa } = useAuth()
  const navegar = useNavigate()
  useEffect(() => {
    if (carregando || !sessao || precisaMfa) return
    const params = new URLSearchParams(window.location.search)
    if (params.get('tipo') === 'recuperacao') {
      window.history.replaceState(null, '', window.location.pathname + window.location.hash)
      navegar('/nova-senha', { replace: true })
      return
    }
    const convite = localStorage.getItem(CHAVE_CONVITE)
    if (convite) navegar(`/convite/${convite}`, { replace: true })
  }, [carregando, sessao, precisaMfa, navegar])
  return null
}

function SemConfiguracao() {
  return (
    <LayoutPublico mostrarAcoes={false}>
      <div className="caixa-auth">
        <Aviso tipo="alerta">
          O site ainda não foi conectado ao Supabase. Configure <code>VITE_SUPABASE_URL</code> e{' '}
          <code>VITE_SUPABASE_ANON_KEY</code> (veja o README).
        </Aviso>
      </div>
    </LayoutPublico>
  )
}

export default function App() {
  return (
    <HashRouter>
      <AuthProvider>
        <Redirecionamentos />
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/termos" element={<Termos />} />
          <Route path="/privacidade" element={<Privacidade />} />
          <Route path="/demo" element={<LayoutPublico><MapaCompras /></LayoutPublico>} />
          {supabaseConfigurado ? (
            <>
              <Route path="/entrar" element={<SoVisitante><Entrar /></SoVisitante>} />
              <Route path="/cadastrar" element={<SoVisitante><Cadastrar /></SoVisitante>} />
              <Route path="/esqueci-senha" element={<EsqueciSenha />} />
              <Route path="/nova-senha" element={<NovaSenha />} />
              <Route path="/mfa" element={<VerificarMfa />} />
              <Route path="/convite/:token" element={<AceitarConvite />} />
              <Route path="/responder/:token" element={<Responder />} />
              <Route path="/app" element={<Protegido><Painel /></Protegido>} />
              <Route path="/app/empresa" element={<Protegido><Empresa /></Protegido>} />
              <Route path="/app/empresa/nova" element={<Protegido><NovaEmpresa /></Protegido>} />
              <Route path="/app/equipe" element={<Protegido><Equipe /></Protegido>} />
              <Route path="/app/conta" element={<Protegido><Conta /></Protegido>} />
              <Route path="/app/cotacoes" element={<Protegido><Cotacoes /></Protegido>} />
              <Route path="/app/cotacoes/:id" element={<Protegido><Cotacao /></Protegido>} />
              <Route path="/app/cotacoes/:id/mapa" element={<Protegido><MapaCotacao /></Protegido>} />
              <Route path="/app/produtos" element={<Protegido><Produtos /></Protegido>} />
              <Route path="/app/fornecedores" element={<Protegido><Fornecedores /></Protegido>} />
              <Route path="/app/mapa-demo" element={<Protegido><MapaCompras /></Protegido>} />
            </>
          ) : (
            <Route path="*" element={<SemConfiguracao />} />
          )}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AuthProvider>
    </HashRouter>
  )
}
