import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { Captcha, captchaAtivo } from '../../components/Captcha'
import { Aviso, Campo } from '../../components/ui'
import { mensagemErro } from '../../lib/erros'
import { supabase, urlBase } from '../../lib/supabase'
import { LayoutPublico } from './LayoutPublico'

export function EsqueciSenha() {
  const [email, setEmail] = useState('')
  const [captcha, setCaptcha] = useState<string | null>(null)
  const [resetCaptcha, setResetCaptcha] = useState(0)
  const [erro, setErro] = useState('')
  const [ok, setOk] = useState(false)
  const [enviando, setEnviando] = useState(false)

  async function enviar(e: FormEvent) {
    e.preventDefault()
    setErro('')
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) return setErro('Informe um e-mail válido.')
    if (captchaAtivo && !captcha) return setErro('Confirme a verificação "Não sou um robô".')
    setEnviando(true)
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase(), {
      redirectTo: `${urlBase()}?tipo=recuperacao`,
      captchaToken: captcha ?? undefined,
    })
    setEnviando(false)
    setResetCaptcha((n) => n + 1)
    // Mesma resposta exista ou não a conta (não revela quem é cadastrado).
    if (error && !/not found/i.test(error.message)) return setErro(mensagemErro(error))
    setOk(true)
  }

  return (
    <LayoutPublico mostrarAcoes={false}>
      <div className="caixa-auth">
        <div className="cartao">
          <h1>Recuperar senha</h1>
          {ok ? (
            <>
              <Aviso tipo="sucesso">
                Se houver uma conta com esse e-mail, você vai receber um link para criar uma nova senha. O link vale por
                pouco tempo e só pode ser usado uma vez.
              </Aviso>
              <Link to="/entrar" className="btn btn-sec btn-bloco">Voltar ao login</Link>
            </>
          ) : (
            <>
              <p className="fraco">Informe o e-mail da conta. Enviaremos um link para criar uma nova senha.</p>
              {erro && <Aviso tipo="erro">{erro}</Aviso>}
              <form onSubmit={enviar} noValidate>
                <Campo rotulo="E-mail" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
                <Captcha onToken={setCaptcha} chaveReset={resetCaptcha} />
                <button className="btn btn-bloco" disabled={enviando}>{enviando ? 'Enviando…' : 'Enviar link'}</button>
              </form>
              <p className="centro" style={{ marginTop: '1rem', marginBottom: 0 }}><Link to="/entrar">Voltar ao login</Link></p>
            </>
          )}
        </div>
      </div>
    </LayoutPublico>
  )
}
