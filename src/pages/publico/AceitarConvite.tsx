import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '../../auth/AuthProvider'
import { Aviso, Carregando } from '../../components/ui'
import { mensagemErro } from '../../lib/erros'
import { supabase } from '../../lib/supabase'
import { LayoutPublico } from './LayoutPublico'

export const CHAVE_CONVITE = 'conecta.convitePendente'

export function AceitarConvite() {
  const { token = '' } = useParams()
  const { sessao, carregando, recarregar, trocarEmpresa } = useAuth()
  const navegar = useNavigate()
  const [erro, setErro] = useState('')
  const [enviando, setEnviando] = useState(false)

  if (carregando) return <Carregando />

  if (!sessao) {
    // Guarda o convite para continuar depois do login/cadastro.
    localStorage.setItem(CHAVE_CONVITE, token)
    return (
      <LayoutPublico mostrarAcoes={false}>
        <div className="caixa-auth">
          <div className="cartao">
            <h1>Convite para equipe</h1>
            <p>Você recebeu um convite para entrar na equipe de uma empresa na Conecta.</p>
            <p className="fraco">Entre ou crie sua conta <strong>com o mesmo e-mail que recebeu o convite</strong>. Depois, volte a este link.</p>
            <div className="linha">
              <Link to="/entrar" state={{ de: `/convite/${token}` }} className="btn">Entrar</Link>
              <Link to="/cadastrar" className="btn btn-sec">Criar conta</Link>
            </div>
          </div>
        </div>
      </LayoutPublico>
    )
  }

  async function aceitar() {
    setErro('')
    setEnviando(true)
    const { data, error } = await supabase.rpc('aceitar_convite', { p_token: token })
    setEnviando(false)
    if (error) return setErro(mensagemErro(error))
    localStorage.removeItem(CHAVE_CONVITE)
    await recarregar()
    if (typeof data === 'string') trocarEmpresa(data)
    navegar('/app', { replace: true, state: { aviso: 'Convite aceito. Bem-vindo à equipe!' } })
  }

  return (
    <LayoutPublico mostrarAcoes={false}>
      <div className="caixa-auth">
        <div className="cartao">
          <h1>Aceitar convite</h1>
          <p>Você está entrando como <strong>{sessao.user.email}</strong>.</p>
          <p className="fraco">O convite só funciona se foi enviado para este e-mail e se ele já foi confirmado.</p>
          {erro && <Aviso tipo="erro">{erro}</Aviso>}
          <div className="linha">
            <button className="btn" onClick={() => void aceitar()} disabled={enviando}>{enviando ? 'Aceitando…' : 'Aceitar convite'}</button>
            <button className="btn btn-sec" onClick={() => { localStorage.removeItem(CHAVE_CONVITE); navegar('/app') }}>Agora não</button>
          </div>
        </div>
      </div>
    </LayoutPublico>
  )
}
