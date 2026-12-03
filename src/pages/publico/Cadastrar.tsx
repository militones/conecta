import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { Captcha, captchaAtivo } from '../../components/Captcha'
import { Aviso, Campo, CampoSenha } from '../../components/ui'
import { mensagemErro } from '../../lib/erros'
import { supabase, urlBase } from '../../lib/supabase'
import { esquemaCadastro, errosPorCampo, PERFIS, problemasSenha, UFS, VERSAO_TERMOS } from '../../lib/validacao'
import { LayoutPublico } from './LayoutPublico'

const vazio = { nome: '', email: '', telefone: '', cidade: '', uf: '', perfil: 'comprador', senha: '', confirmar: '', termos: false }

export function Cadastrar() {
  const [f, setF] = useState(vazio)
  const [erros, setErros] = useState<Record<string, string>>({})
  const [erro, setErro] = useState('')
  const [enviado, setEnviado] = useState('')
  const [captcha, setCaptcha] = useState<string | null>(null)
  const [resetCaptcha, setResetCaptcha] = useState(0)
  const [enviando, setEnviando] = useState(false)
  const mudar = (campo: keyof typeof vazio) => (e: { target: { value: string; checked?: boolean; type?: string } }) =>
    setF((x) => ({ ...x, [campo]: e.target.type === 'checkbox' ? Boolean(e.target.checked) : e.target.value }))

  async function enviar(e: FormEvent) {
    e.preventDefault()
    setErro('')
    const r = esquemaCadastro.safeParse(f)
    if (!r.success) {
      setErros(errosPorCampo(r.error))
      return
    }
    setErros({})
    if (captchaAtivo && !captcha) return setErro('Confirme a verificação "Não sou um robô".')
    setEnviando(true)
    const d = r.data
    const { error } = await supabase.auth.signUp({
      email: d.email,
      password: d.senha,
      options: {
        emailRedirectTo: urlBase(),
        captchaToken: captcha ?? undefined,
        data: {
          nome: d.nome,
          telefone: d.telefone || null,
          cidade: d.cidade || null,
          uf: d.uf || null,
          perfil: d.perfil,
          termos_versao: VERSAO_TERMOS,
        },
      },
    })
    setEnviando(false)
    setResetCaptcha((n) => n + 1)
    if (error) return setErro(mensagemErro(error))
    setEnviado(d.email)
  }

  if (enviado) {
    return (
      <LayoutPublico mostrarAcoes={false}>
        <div className="caixa-auth">
          <div className="cartao">
            <h1>Confirme seu e-mail</h1>
            <Aviso tipo="sucesso">
              Enviamos um link de confirmação para <strong>{enviado}</strong>. Abra o e-mail e clique no link para
              ativar a conta.
            </Aviso>
            <p className="fraco pequeno">
              Não chegou? Veja a caixa de spam. Se o e-mail já tinha conta, nenhum novo link é enviado — use
              <Link to="/esqueci-senha"> Esqueci minha senha</Link>.
            </p>
            <Link to="/entrar" className="btn btn-sec btn-bloco">Ir para o login</Link>
          </div>
        </div>
      </LayoutPublico>
    )
  }

  const faltaSenha = f.senha ? problemasSenha(f.senha) : []
  return (
    <LayoutPublico mostrarAcoes={false}>
      <div className="caixa-auth" style={{ maxWidth: 560 }}>
        <div className="cartao">
          <h1>Criar conta</h1>
          <p className="fraco">Leva 1 minuto. A empresa é cadastrada depois do primeiro acesso.</p>
          {erro && <Aviso tipo="erro">{erro}</Aviso>}
          <form onSubmit={enviar} noValidate>
            <Campo rotulo="Nome completo" autoComplete="name" required value={f.nome} onChange={mudar('nome')} erro={erros.nome} />
            <Campo rotulo="E-mail" type="email" autoComplete="email" required value={f.email} onChange={mudar('email')} erro={erros.email} />
            <Campo rotulo="Telefone / WhatsApp (opcional)" type="tel" inputMode="tel" autoComplete="tel" value={f.telefone} onChange={mudar('telefone')} erro={erros.telefone} />
            <div className="grade-3">
              <Campo rotulo="Cidade (opcional)" autoComplete="address-level2" value={f.cidade} onChange={mudar('cidade')} erro={erros.cidade} />
              <div className="campo">
                <label htmlFor="uf">UF</label>
                <select id="uf" value={f.uf} onChange={mudar('uf')}>
                  <option value="">—</option>
                  {UFS.map((u) => <option key={u}>{u}</option>)}
                </select>
              </div>
            </div>
            <div className="campo">
              <label htmlFor="perfil">Você é</label>
              <select id="perfil" value={f.perfil} onChange={mudar('perfil')}>
                {PERFIS.map((p) => <option key={p.valor} value={p.valor}>{p.rotulo}</option>)}
              </select>
            </div>
            <CampoSenha
              rotulo="Senha"
              autoComplete="new-password"
              required
              value={f.senha}
              onChange={mudar('senha')}
              erro={erros.senha}
              ajuda={faltaSenha.length ? `Falta: ${faltaSenha.join(', ')}.` : f.senha ? 'Senha dentro das regras.' : 'Mínimo 8 caracteres, com letras e números.'}
            />
            <CampoSenha rotulo="Confirmar senha" autoComplete="new-password" required value={f.confirmar} onChange={mudar('confirmar')} erro={erros.confirmar} />
            <div className="check">
              <input id="termos" type="checkbox" checked={f.termos} onChange={mudar('termos')} aria-invalid={erros.termos ? true : undefined} />
              <label htmlFor="termos">
                Li e aceito os <Link to="/termos" target="_blank">Termos de uso</Link> e a{' '}
                <Link to="/privacidade" target="_blank">Política de privacidade</Link>.
              </label>
            </div>
            {erros.termos && <Aviso tipo="erro">{erros.termos}</Aviso>}
            <Captcha onToken={setCaptcha} chaveReset={resetCaptcha} />
            <button className="btn btn-bloco" disabled={enviando}>{enviando ? 'Criando…' : 'Criar conta'}</button>
          </form>
          <p className="centro fraco" style={{ marginTop: '1rem', marginBottom: 0 }}>
            Já tem conta? <Link to="/entrar">Entrar</Link>
          </p>
        </div>
      </div>
    </LayoutPublico>
  )
}
