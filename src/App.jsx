import { useEffect, useState } from 'react'
import { supabase, supabaseConfigurado } from './lib/supabase'

export default function App() {
  const [sessao, setSessao] = useState(null)
  const [carregando, setCarregando] = useState(supabaseConfigurado)

  useEffect(() => {
    if (!supabaseConfigurado) return
    supabase.auth.getSession().then(({ data }) => {
      setSessao(data.session)
      setCarregando(false)
    })
    const { data } = supabase.auth.onAuthStateChange((_evento, s) => setSessao(s))
    return () => data.subscription.unsubscribe()
  }, [])

  if (!supabaseConfigurado) {
    return (
      <main className="caixa">
        <h1>Quase lá!</h1>
        <p>
          Crie o arquivo <code>.env.local</code> (copie de <code>.env.example</code>) com a URL e a
          chave anon do seu projeto Supabase, e reinicie o <code>npm run dev</code>.
        </p>
      </main>
    )
  }

  if (carregando) return <main className="caixa">Carregando…</main>

  return sessao ? <Notas sessao={sessao} /> : <Login />
}

function Login() {
  const [email, setEmail] = useState('')
  const [senha, setSenha] = useState('')
  const [msg, setMsg] = useState('')
  const [enviando, setEnviando] = useState(false)

  async function enviar(modo) {
    setEnviando(true)
    setMsg('')
    const { error } =
      modo === 'entrar'
        ? await supabase.auth.signInWithPassword({ email, password: senha })
        : await supabase.auth.signUp({
            email,
            password: senha,
            options: { emailRedirectTo: window.location.href },
          })
    setEnviando(false)
    if (error) setMsg(error.message)
    else if (modo === 'cadastrar') setMsg('Conta criada! Confira seu e-mail para confirmar.')
  }

  return (
    <main className="caixa">
      <h1>Entrar</h1>
      <form onSubmit={(e) => { e.preventDefault(); enviar('entrar') }}>
        <input type="email" placeholder="E-mail" value={email}
          onChange={(e) => setEmail(e.target.value)} required />
        <input type="password" placeholder="Senha (mín. 6 caracteres)" value={senha}
          onChange={(e) => setSenha(e.target.value)} required minLength={6} />
        <div className="linha">
          <button type="submit" disabled={enviando}>Entrar</button>
          <button type="button" className="secundario" disabled={enviando}
            onClick={() => enviar('cadastrar')}>Criar conta</button>
        </div>
      </form>
      {msg && <p className="aviso">{msg}</p>}
    </main>
  )
}

function Notas({ sessao }) {
  const [notas, setNotas] = useState([])
  const [texto, setTexto] = useState('')
  const [erro, setErro] = useState('')

  async function carregar() {
    const { data, error } = await supabase
      .from('notas')
      .select('id, texto, criado_em')
      .order('criado_em', { ascending: false })
    if (error) setErro(error.message)
    else setNotas(data)
  }

  useEffect(() => { carregar() }, [])

  async function adicionar(e) {
    e.preventDefault()
    if (!texto.trim()) return
    const { error } = await supabase.from('notas').insert({ texto: texto.trim() })
    if (error) return setErro(error.message)
    setTexto('')
    carregar()
  }

  async function apagar(id) {
    const { error } = await supabase.from('notas').delete().eq('id', id)
    if (error) return setErro(error.message)
    setNotas((n) => n.filter((x) => x.id !== id))
  }

  return (
    <main className="caixa">
      <div className="linha topo">
        <h1>Minhas notas</h1>
        <button className="secundario" onClick={() => supabase.auth.signOut()}>Sair</button>
      </div>
      <p className="fraco">Logado como {sessao.user.email}</p>

      <form className="linha" onSubmit={adicionar}>
        <input placeholder="Escreva uma nota…" value={texto}
          onChange={(e) => setTexto(e.target.value)} maxLength={500} />
        <button type="submit">Adicionar</button>
      </form>

      {erro && <p className="aviso">{erro}</p>}

      <ul>
        {notas.map((n) => (
          <li key={n.id}>
            <span>{n.texto}</span>
            <button className="secundario" onClick={() => apagar(n.id)}>Apagar</button>
          </li>
        ))}
        {notas.length === 0 && <li className="fraco">Nenhuma nota ainda.</li>}
      </ul>
    </main>
  )
}
