import { useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { Captcha, captchaAtivo } from '../../components/Captcha'
import { Aviso, Campo, CampoSenha } from '../../components/ui'
import { mensagemErro } from '../../lib/erros'
import { supabase } from '../../lib/supabase'
import { LayoutPublico } from './LayoutPublico'

export function Entrar() {
  const navegar = useNavigate()
  const local = useLocation()
  const destino = (local.state as { de?: string } | null)?.de ?? '/app'
  const [email, setEmail] = useState('')
  const [senha, setSenha] = useState('')
  const [captcha, setCaptcha] = useState<string | null>(null)
  const [resetCaptcha, setResetCaptcha] = useState(0)
  const [erro, setErro] = useState('')
  const [enviando, setEnviando] = useState(false)

  async function enviar(e: FormEvent) {
    e.preventDefault()
    setErro('')
    if (captchaAtivo && !captcha) return setErro('Confirme a verificação "Não sou um robô".')
    setEnviando(true)
    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim().toLowerCase(),
      password: senha,
      options: { captchaToken: captcha ?? undefined },
    })
    setEnviando(false)
    setResetCaptcha((n) => n + 1)
    if (error) return setErro(mensagemErro(error))
    navegar(destino, { replace: true })
  }

  return (
    <LayoutPublico mostrarAcoes={false}>
      <div className="caixa-auth">
        <div className="cartao">
          <h1>Entrar</h1>
          <p className="fraco">Acesse sua conta Conecta.</p>
          {erro && <Aviso tipo="erro">{erro}</Aviso>}
          <form onSubmit={enviar} noValidate>
            <Campo rotulo="E-mail" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
            <CampoSenha rotulo="Senha" autoComplete="current-password" required value={senha} onChange={(e) => setSenha(e.target.value)} />
            <Captcha onToken={setCaptcha} chaveReset={resetCaptcha} />
            <button className="btn btn-bloco" disabled={enviando}>{enviando ? 'Entrando…' : 'Entrar'}</button>
          </form>
          <p className="centro" style={{ marginTop: '1rem' }}>
            <Link to="/esqueci-senha">Esqueci minha senha</Link>
          </p>
          <p className="centro fraco" style={{ margin: 0 }}>
            Não tem conta? <Link to="/cadastrar">Criar conta</Link>
          </p>
        </div>
      </div>
    </LayoutPublico>
  )
}
