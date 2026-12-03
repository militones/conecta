import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { sair, useAuth } from '../../auth/AuthProvider'
import { Aviso, Campo, CampoSenha } from '../../components/ui'
import { mensagemErro } from '../../lib/erros'
import { supabase } from '../../lib/supabase'
import { errosPorCampo, esquemaNovaSenha, PERFIS, UFS } from '../../lib/validacao'

type Fator = { id: string; friendly_name?: string; status: string; created_at: string }

function DadosPessoais() {
  const { perfil, sessao, recarregar } = useAuth()
  const [f, setF] = useState({ nome: '', telefone: '', cidade: '', uf: '', perfil: 'comprador' })
  const [msg, setMsg] = useState<{ tipo: 'erro' | 'sucesso'; texto: string } | null>(null)
  useEffect(() => {
    if (perfil) setF({ nome: perfil.nome, telefone: perfil.telefone ?? '', cidade: perfil.cidade ?? '', uf: perfil.uf ?? '', perfil: perfil.perfil })
  }, [perfil])

  async function salvar(e: FormEvent) {
    e.preventDefault()
    if (!sessao) return
    if (f.nome.trim().length < 2) return setMsg({ tipo: 'erro', texto: 'Informe seu nome.' })
    const { error } = await supabase.from('profiles').update({
      nome: f.nome.trim(), telefone: f.telefone.trim() || null, cidade: f.cidade.trim() || null, uf: f.uf || null, perfil: f.perfil,
    }).eq('id', sessao.user.id)
    setMsg(error ? { tipo: 'erro', texto: mensagemErro(error) } : { tipo: 'sucesso', texto: 'Dados salvos.' })
    if (!error) await recarregar()
  }

  return (
    <section className="cartao" aria-labelledby="t-dados">
      <h2 id="t-dados">Dados pessoais</h2>
      <p className="fraco pequeno">E-mail: {sessao?.user.email}</p>
      {msg && <Aviso tipo={msg.tipo}>{msg.texto}</Aviso>}
      <form onSubmit={salvar}>
        <Campo rotulo="Nome" value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} />
        <Campo rotulo="Telefone / WhatsApp" type="tel" value={f.telefone} onChange={(e) => setF({ ...f, telefone: e.target.value })} />
        <div className="grade-3">
          <Campo rotulo="Cidade" value={f.cidade} onChange={(e) => setF({ ...f, cidade: e.target.value })} />
          <div className="campo">
            <label htmlFor="uf-conta">UF</label>
            <select id="uf-conta" value={f.uf} onChange={(e) => setF({ ...f, uf: e.target.value })}>
              <option value="">—</option>
              {UFS.map((u) => <option key={u}>{u}</option>)}
            </select>
          </div>
        </div>
        <div className="campo">
          <label htmlFor="perfil-conta">Perfil</label>
          <select id="perfil-conta" value={f.perfil} onChange={(e) => setF({ ...f, perfil: e.target.value })}>
            {PERFIS.map((p) => <option key={p.valor} value={p.valor}>{p.rotulo}</option>)}
          </select>
        </div>
        <button className="btn">Salvar</button>
      </form>
    </section>
  )
}

function TrocarSenha() {
  const [f, setF] = useState({ senha: '', confirmar: '' })
  const [erros, setErros] = useState<Record<string, string>>({})
  const [msg, setMsg] = useState<{ tipo: 'erro' | 'sucesso'; texto: string } | null>(null)
  async function salvar(e: FormEvent) {
    e.preventDefault()
    setMsg(null)
    const r = esquemaNovaSenha.safeParse(f)
    if (!r.success) return setErros(errosPorCampo(r.error))
    setErros({})
    const { error } = await supabase.auth.updateUser({ password: r.data.senha })
    if (error) return setMsg({ tipo: 'erro', texto: mensagemErro(error) })
    setF({ senha: '', confirmar: '' })
    setMsg({ tipo: 'sucesso', texto: 'Senha alterada.' })
  }
  return (
    <section className="cartao" aria-labelledby="t-senha">
      <h2 id="t-senha">Senha</h2>
      {msg && <Aviso tipo={msg.tipo}>{msg.texto}</Aviso>}
      <form onSubmit={salvar} noValidate>
        <CampoSenha rotulo="Nova senha" autoComplete="new-password" value={f.senha} onChange={(e) => setF({ ...f, senha: e.target.value })} erro={erros.senha} ajuda="Mínimo 8 caracteres, com letras e números." />
        <CampoSenha rotulo="Confirmar nova senha" autoComplete="new-password" value={f.confirmar} onChange={(e) => setF({ ...f, confirmar: e.target.value })} erro={erros.confirmar} />
        <button className="btn">Alterar senha</button>
      </form>
    </section>
  )
}

function DuasEtapas() {
  const [fatores, setFatores] = useState<Fator[]>([])
  const [cadastro, setCadastro] = useState<{ id: string; qr: string; segredo: string } | null>(null)
  const [codigo, setCodigo] = useState('')
  const [msg, setMsg] = useState<{ tipo: 'erro' | 'sucesso'; texto: string } | null>(null)

  const carregar = useCallback(async () => {
    const { data } = await supabase.auth.mfa.listFactors()
    setFatores((data?.totp as Fator[] | undefined) ?? [])
  }, [])
  useEffect(() => {
    void carregar()
  }, [carregar])

  const ativo = fatores.some((f) => f.status === 'verified')

  async function iniciar() {
    setMsg(null)
    // Remove tentativas anteriores não concluídas.
    for (const f of fatores.filter((x) => x.status !== 'verified')) await supabase.auth.mfa.unenroll({ factorId: f.id })
    const { data, error } = await supabase.auth.mfa.enroll({ factorType: 'totp', friendlyName: `Autenticador ${new Date().toLocaleDateString('pt-BR')}` })
    if (error || !data) return setMsg({ tipo: 'erro', texto: mensagemErro(error) })
    setCadastro({ id: data.id, qr: data.totp.qr_code, segredo: data.totp.secret })
  }

  async function confirmar(e: FormEvent) {
    e.preventDefault()
    if (!cadastro) return
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: cadastro.id, code: codigo.trim() })
    if (error) return setMsg({ tipo: 'erro', texto: mensagemErro(error) })
    setCadastro(null)
    setCodigo('')
    setMsg({ tipo: 'sucesso', texto: 'Verificação em duas etapas ativada. O código será pedido nos próximos logins.' })
    await carregar()
  }

  async function desativar(f: Fator) {
    if (!window.confirm('Desativar a verificação em duas etapas? Sua conta ficará protegida apenas pela senha.')) return
    const { error } = await supabase.auth.mfa.unenroll({ factorId: f.id })
    if (error) return setMsg({ tipo: 'erro', texto: mensagemErro(error) })
    setMsg({ tipo: 'sucesso', texto: 'Verificação em duas etapas desativada.' })
    await carregar()
  }

  return (
    <section className="cartao" aria-labelledby="t-mfa">
      <h2 id="t-mfa">Verificação em duas etapas</h2>
      <p className="fraco">Use um aplicativo autenticador (Google Authenticator, Microsoft Authenticator, 1Password…) para gerar um código a cada login.</p>
      {msg && <Aviso tipo={msg.tipo}>{msg.texto}</Aviso>}
      {ativo ? (
        <>
          <p><span className="selo selo-ok">Ativa</span></p>
          {fatores.filter((f) => f.status === 'verified').map((f) => (
            <div key={f.id} className="linha entre" style={{ marginBottom: '.5rem' }}>
              <span>{f.friendly_name ?? 'Autenticador'}</span>
              <button className="btn btn-sec" onClick={() => void desativar(f)}>Desativar</button>
            </div>
          ))}
        </>
      ) : cadastro ? (
        <form onSubmit={confirmar}>
          <ol style={{ paddingLeft: '1.2rem' }}>
            <li>Abra o aplicativo autenticador e escaneie o QR code.</li>
            <li>Digite o código de 6 dígitos que aparecer.</li>
          </ol>
          <div className="qr"><img src={cadastro.qr} alt="QR code para o aplicativo autenticador" /></div>
          <p className="pequeno fraco" style={{ marginTop: '.75rem' }}>
            Não consegue escanear? Digite esta chave no aplicativo: <span className="segredo">{cadastro.segredo}</span>
          </p>
          <div className="campo" style={{ maxWidth: 220 }}>
            <label htmlFor="codigo-mfa">Código</label>
            <input id="codigo-mfa" className="codigo-input" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={codigo} onChange={(e) => setCodigo(e.target.value.replace(/\D/g, ''))} />
          </div>
          <div className="linha">
            <button className="btn" disabled={codigo.length !== 6}>Ativar</button>
            <button type="button" className="btn btn-sec" onClick={() => { void supabase.auth.mfa.unenroll({ factorId: cadastro.id }); setCadastro(null) }}>Cancelar</button>
          </div>
        </form>
      ) : (
        <>
          <p><span className="selo selo-alerta">Desativada</span></p>
          <button className="btn" onClick={() => void iniciar()}>Ativar verificação em duas etapas</button>
        </>
      )}
    </section>
  )
}

function Sessoes() {
  const navegar = useNavigate()
  const [msg, setMsg] = useState('')
  return (
    <section className="cartao" aria-labelledby="t-sessoes">
      <h2 id="t-sessoes">Sessões</h2>
      <p className="fraco">Encerre o acesso em computadores ou celulares onde você entrou na conta.</p>
      {msg && <Aviso tipo="sucesso">{msg}</Aviso>}
      <div className="linha">
        <button className="btn btn-sec" onClick={() => void sair('others').then(() => setMsg('Os outros dispositivos foram desconectados.'))}>
          Sair dos outros dispositivos
        </button>
        <button
          className="btn btn-perigo"
          onClick={() => {
            if (window.confirm('Sair de todos os dispositivos, incluindo este?')) void sair('global').then(() => navegar('/entrar', { replace: true }))
          }}
        >
          Sair de todos os dispositivos
        </button>
      </div>
    </section>
  )
}

export function Conta() {
  return (
    <>
      <div className="pagina-cab"><h1>Minha conta</h1></div>
      <DadosPessoais />
      <DuasEtapas />
      <TrocarSenha />
      <Sessoes />
    </>
  )
}
