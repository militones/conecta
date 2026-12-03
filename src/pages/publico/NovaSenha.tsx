import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../../auth/AuthProvider'
import { Aviso, CampoSenha, Carregando } from '../../components/ui'
import { mensagemErro } from '../../lib/erros'
import { supabase } from '../../lib/supabase'
import { errosPorCampo, esquemaNovaSenha } from '../../lib/validacao'
import { LayoutPublico } from './LayoutPublico'

export function NovaSenha() {
  const { sessao, carregando } = useAuth()
  const navegar = useNavigate()
  const [f, setF] = useState({ senha: '', confirmar: '' })
  const [erros, setErros] = useState<Record<string, string>>({})
  const [erro, setErro] = useState('')
  const [enviando, setEnviando] = useState(false)

  async function enviar(e: FormEvent) {
    e.preventDefault()
    setErro('')
    const r = esquemaNovaSenha.safeParse(f)
    if (!r.success) return setErros(errosPorCampo(r.error))
    setErros({})
    setEnviando(true)
    const { error } = await supabase.auth.updateUser({ password: r.data.senha })
    setEnviando(false)
    if (error) return setErro(mensagemErro(error))
    navegar('/app', { replace: true, state: { aviso: 'Senha alterada com sucesso.' } })
  }

  if (carregando) return <Carregando />
  return (
    <LayoutPublico mostrarAcoes={false}>
      <div className="caixa-auth">
        <div className="cartao">
          <h1>Criar nova senha</h1>
          {!sessao ? (
            <>
              <Aviso tipo="alerta">O link de recuperação é inválido ou expirou. Peça um novo.</Aviso>
              <Link to="/esqueci-senha" className="btn btn-bloco">Pedir novo link</Link>
            </>
          ) : (
            <>
              {erro && <Aviso tipo="erro">{erro}</Aviso>}
              <form onSubmit={enviar} noValidate>
                <CampoSenha rotulo="Nova senha" autoComplete="new-password" value={f.senha} onChange={(e) => setF({ ...f, senha: e.target.value })} erro={erros.senha} ajuda="Mínimo 8 caracteres, com letras e números." />
                <CampoSenha rotulo="Confirmar nova senha" autoComplete="new-password" value={f.confirmar} onChange={(e) => setF({ ...f, confirmar: e.target.value })} erro={erros.confirmar} />
                <button className="btn btn-bloco" disabled={enviando}>{enviando ? 'Salvando…' : 'Salvar nova senha'}</button>
              </form>
            </>
          )}
        </div>
      </div>
    </LayoutPublico>
  )
}
