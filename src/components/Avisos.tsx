import { Bell } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth/AuthProvider'
import { formatarNoFuso } from '../lib/fuso'
import { supabase, supabaseConfigurado } from '../lib/supabase'

type Aviso = { id: string; tipo: string; titulo: string; texto: string | null; cotacao_id: string | null; criado_em: string; lida_em: string | null }

/** Sino com os avisos da empresa em uso (propostas recebidas, convites abertos). */
export function Avisos() {
  const { empresaAtual, sessao } = useAuth()
  const [lista, setLista] = useState<Aviso[]>([])
  const [aberto, setAberto] = useState(false)
  const caixa = useRef<HTMLDivElement>(null)
  const org = empresaAtual?.id

  const carregar = useCallback(async () => {
    if (!org || !sessao || !supabaseConfigurado) return
    const { data } = await supabase
      .from('notificacoes')
      .select('id, tipo, titulo, texto, cotacao_id, criado_em, lida_em')
      .eq('organization_id', org)
      .order('criado_em', { ascending: false })
      .limit(30)
    setLista((data as Aviso[] | null) ?? [])
  }, [org, sessao])

  useEffect(() => {
    void carregar()
    const t = setInterval(() => void carregar(), 60_000)
    const foco = () => void carregar()
    window.addEventListener('focus', foco)
    return () => {
      clearInterval(t)
      window.removeEventListener('focus', foco)
    }
  }, [carregar])

  useEffect(() => {
    if (!aberto) return
    const fora = (e: MouseEvent) => {
      if (caixa.current && !caixa.current.contains(e.target as Node)) setAberto(false)
    }
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setAberto(false)
    document.addEventListener('mousedown', fora)
    document.addEventListener('keydown', esc)
    return () => {
      document.removeEventListener('mousedown', fora)
      document.removeEventListener('keydown', esc)
    }
  }, [aberto])

  const naoLidos = lista.filter((a) => !a.lida_em)

  async function marcar(ids: string[] | null) {
    await supabase.rpc('marcar_avisos_lidos', { p_ids: ids })
    await carregar()
  }

  if (!org) return null
  return (
    <div className="sino" ref={caixa}>
      <button
        className="btn btn-icone"
        onClick={() => setAberto((a) => !a)}
        aria-expanded={aberto}
        aria-haspopup="true"
        aria-label={naoLidos.length ? `Avisos: ${naoLidos.length} não lido(s)` : 'Avisos'}
      >
        <Bell size={20} aria-hidden="true" />
        {naoLidos.length > 0 && <span className="contador" aria-hidden="true">{naoLidos.length > 9 ? '9+' : naoLidos.length}</span>}
      </button>
      {aberto && (
        <div className="painel-avisos" role="dialog" aria-label="Avisos">
          <div className="entre linha" style={{ padding: '4px 6px 8px' }}>
            <strong>Avisos</strong>
            {naoLidos.length > 0 && <button className="btn-link pequeno" onClick={() => void marcar(null)}>Marcar todos como lidos</button>}
          </div>
          {lista.length === 0 ? (
            <p className="fraco pequeno" style={{ padding: '0 6px' }}>Nenhum aviso ainda. Você será avisado aqui quando um vendedor abrir o link ou enviar proposta.</p>
          ) : (
            <ul>
              {lista.map((a) => (
                <li key={a.id}>
                  <Link
                    to={a.cotacao_id ? `/app/cotacoes/${a.cotacao_id}` : '/app'}
                    className={a.lida_em ? undefined : 'nao-lido'}
                    onClick={() => {
                      setAberto(false)
                      if (!a.lida_em) void marcar([a.id])
                    }}
                  >
                    <span style={{ fontWeight: a.lida_em ? 400 : 700 }}>{a.titulo}</span>
                    {a.texto && <div className="pequeno fraco">{a.texto}</div>}
                    <div className="pequeno fraco">{formatarNoFuso(a.criado_em, 'America/Sao_Paulo')}</div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}
