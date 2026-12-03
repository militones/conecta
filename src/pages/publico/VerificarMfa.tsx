import { useEffect, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { sair, useAuth } from '../../auth/AuthProvider'
import { Aviso } from '../../components/ui'
import { mensagemErro } from '../../lib/erros'
import { supabase } from '../../lib/supabase'
import { LayoutPublico } from './LayoutPublico'

export function VerificarMfa() {
  const { recarregar } = useAuth()
  const navegar = useNavigate()
  const [fatorId, setFatorId] = useState<string | null>(null)
  const [codigo, setCodigo] = useState('')
  const [erro, setErro] = useState('')
  const [enviando, setEnviando] = useState(false)

  useEffect(() => {
    supabase.auth.mfa.listFactors().then(({ data }) => {
      setFatorId(data?.totp.find((f) => f.status === 'verified')?.id ?? null)
    })
  }, [])

  async function enviar(e: FormEvent) {
    e.preventDefault()
    if (!fatorId) return
    setErro('')
    setEnviando(true)
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: fatorId, code: codigo.trim() })
    setEnviando(false)
    if (error) {
      setCodigo('')
      return setErro(mensagemErro(error))
    }
    await recarregar()
    navegar('/app', { replace: true })
  }

  return (
    <LayoutPublico mostrarAcoes={false}>
      <div className="caixa-auth">
        <div className="cartao">
          <h1>Verificação em duas etapas</h1>
          <p className="fraco">Digite o código de 6 dígitos do seu aplicativo autenticador.</p>
          {erro && <Aviso tipo="erro">{erro}</Aviso>}
          <form onSubmit={enviar} noValidate>
            <div className="campo">
              <label htmlFor="codigo">Código</label>
              <input
                id="codigo"
                className="codigo-input"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="\d{6}"
                maxLength={6}
                value={codigo}
                onChange={(e) => setCodigo(e.target.value.replace(/\D/g, ''))}
                autoFocus
              />
            </div>
            <button className="btn btn-bloco" disabled={enviando || codigo.length !== 6 || !fatorId}>
              {enviando ? 'Verificando…' : 'Verificar'}
            </button>
          </form>
          <p className="centro" style={{ marginTop: '1rem', marginBottom: 0 }}>
            <button className="btn btn-link" onClick={() => void sair().then(() => navegar('/entrar'))}>
              Sair e entrar com outra conta
            </button>
          </p>
        </div>
      </div>
    </LayoutPublico>
  )
}
