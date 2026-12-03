import { Copy, Send } from 'lucide-react'
import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { useAuth } from '../../auth/AuthProvider'
import { Aviso, Campo, Carregando } from '../../components/ui'
import { mensagemErro } from '../../lib/erros'
import { supabase, urlBase } from '../../lib/supabase'
import { errosPorCampo, esquemaConvite, PAPEIS, rotuloPapel } from '../../lib/validacao'

type Membro = { id: string; user_id: string; papel: string; branch_id: string | null; ativo: boolean; nome?: string }
type Convite = { id: string; email: string; papel: string; expira_em: string; aceito_em: string | null; revogado_em: string | null }
type Filial = { id: string; nome: string }

function situacaoConvite(c: Convite) {
  if (c.aceito_em) return <span className="selo selo-ok">Aceito</span>
  if (c.revogado_em) return <span className="selo">Revogado</span>
  if (new Date(c.expira_em) < new Date()) return <span className="selo selo-erro">Expirado</span>
  return <span className="selo selo-alerta">Pendente</span>
}

export function Equipe() {
  const { empresaAtual: emp, papeisAtuais, sessao } = useAuth()
  const ehDono = papeisAtuais.includes('proprietario')
  const [membros, setMembros] = useState<Membro[] | null>(null)
  const [convites, setConvites] = useState<Convite[]>([])
  const [filiais, setFiliais] = useState<Filial[]>([])
  const [f, setF] = useState({ email: '', papel: 'comprador', branch_id: '' })
  const [erros, setErros] = useState<Record<string, string>>({})
  const [erro, setErro] = useState('')
  const [link, setLink] = useState('')
  const [copiado, setCopiado] = useState(false)

  const carregar = useCallback(async () => {
    if (!emp) return
    const [m, b] = await Promise.all([
      supabase.from('memberships').select('id, user_id, papel, branch_id, ativo').eq('organization_id', emp.id).order('criado_em'),
      supabase.from('branches').select('id, nome').eq('organization_id', emp.id).eq('ativa', true).order('nome'),
    ])
    if (m.error) setErro(mensagemErro(m.error))
    const lista = (m.data as Membro[] | null) ?? []
    const ids = [...new Set(lista.map((x) => x.user_id))]
    const { data: perfis } = ids.length
      ? await supabase.from('profiles').select('id, nome').in('id', ids)
      : { data: [] }
    const nomes = new Map((perfis as { id: string; nome: string }[] | null)?.map((p) => [p.id, p.nome]))
    setMembros(lista.map((x) => ({ ...x, nome: nomes.get(x.user_id) })))
    setFiliais((b.data as Filial[] | null) ?? [])
    if (ehDono) {
      const { data } = await supabase
        .from('org_invitations')
        .select('id, email, papel, expira_em, aceito_em, revogado_em')
        .eq('organization_id', emp.id)
        .order('criado_em', { ascending: false })
        .limit(50)
      setConvites((data as Convite[] | null) ?? [])
    }
  }, [emp, ehDono])

  useEffect(() => {
    void carregar()
  }, [carregar])

  if (!emp) return <div className="cartao vazio">Cadastre ou selecione uma empresa primeiro.</div>

  async function convidar(e: FormEvent) {
    e.preventDefault()
    if (!emp) return
    setErro('')
    setLink('')
    setCopiado(false)
    const r = esquemaConvite.safeParse(f)
    if (!r.success) return setErros(errosPorCampo(r.error))
    setErros({})
    if (r.data.papel === 'proprietario' && !window.confirm('O papel de proprietário dá controle total da empresa (dados, filiais e equipe). Confirmar?')) return
    const { data, error } = await supabase.rpc('convidar_membro', {
      p_org: emp.id, p_email: r.data.email, p_papel: r.data.papel, p_branch: r.data.branch_id || null,
    })
    if (error) return setErro(mensagemErro(error))
    // Token vai no fragmento (#): não é enviado a servidores nem fica em logs.
    setLink(`${urlBase()}#/convite/${String(data)}`)
    setF({ email: '', papel: 'comprador', branch_id: '' })
    await carregar()
  }

  async function revogar(c: Convite) {
    if (!window.confirm(`Revogar o convite de ${c.email}? O link deixa de funcionar.`)) return
    const { error } = await supabase.rpc('revogar_convite', { p_convite: c.id })
    if (error) return setErro(mensagemErro(error))
    await carregar()
  }

  async function alternarMembro(m: Membro) {
    if (m.ativo && !window.confirm(`Desativar o acesso de ${m.nome ?? 'este membro'} como ${rotuloPapel(m.papel)}?`)) return
    const { error } = await supabase.rpc('atualizar_vinculo', { p_vinculo: m.id, p_ativo: !m.ativo, p_branch: m.branch_id })
    if (error) return setErro(mensagemErro(error))
    await carregar()
  }

  const nomeFilial = (id: string | null) => (id ? filiais.find((b) => b.id === id)?.nome ?? 'Filial' : 'Todas')

  return (
    <>
      <div className="pagina-cab"><h1>Equipe</h1></div>
      {erro && <Aviso tipo="erro">{erro}</Aviso>}

      <section className="cartao" aria-labelledby="t-membros">
        <div className="cartao-cab"><h2 id="t-membros">Pessoas</h2></div>
        {membros === null ? <Carregando /> : (
          <div className="tabela-rolagem">
            <table>
              <thead><tr><th>Nome</th><th>Papel</th><th>Filial</th><th>Situação</th>{ehDono && <th><span className="sr-only">Ações</span></th>}</tr></thead>
              <tbody>
                {membros.map((m) => (
                  <tr key={m.id}>
                    <td>{m.nome ?? '—'}{m.user_id === sessao?.user.id && <span className="fraco"> (você)</span>}</td>
                    <td>{rotuloPapel(m.papel)}</td>
                    <td>{nomeFilial(m.branch_id)}</td>
                    <td>{m.ativo ? <span className="selo selo-ok">Ativo</span> : <span className="selo">Inativo</span>}</td>
                    {ehDono && (
                      <td style={{ textAlign: 'right' }}>
                        <button className="btn btn-sec" onClick={() => void alternarMembro(m)}>{m.ativo ? 'Desativar' : 'Reativar'}</button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {ehDono && (
        <section className="cartao" aria-labelledby="t-convidar">
          <div className="cartao-cab"><h2 id="t-convidar">Convidar pessoa</h2></div>
          <form onSubmit={convidar} noValidate>
            <div className="grade-2">
              <Campo rotulo="E-mail da pessoa" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} erro={erros.email} />
              <div className="campo">
                <label htmlFor="papel">Papel</label>
                <select id="papel" value={f.papel} onChange={(e) => setF({ ...f, papel: e.target.value })}>
                  {PAPEIS.map((p) => <option key={p.valor} value={p.valor}>{p.rotulo}</option>)}
                </select>
              </div>
            </div>
            <div className="campo">
              <label htmlFor="filial">Filial</label>
              <select id="filial" value={f.branch_id} onChange={(e) => setF({ ...f, branch_id: e.target.value })}>
                <option value="">Todas as filiais</option>
                {filiais.map((b) => <option key={b.id} value={b.id}>{b.nome}</option>)}
              </select>
            </div>
            <button className="btn"><Send size={18} aria-hidden="true" /> Gerar convite</button>
          </form>
          {link && (
            <div style={{ marginTop: '1rem' }}>
              <Aviso tipo="sucesso">
                Convite criado. Envie este link para a pessoa (por WhatsApp ou e-mail). Ele vale por 7 dias, só funciona
                para o e-mail convidado e <strong>não será mostrado de novo</strong>.
              </Aviso>
              <div className="link-copia">
                <label htmlFor="link-convite" className="sr-only">Link do convite</label>
                <input id="link-convite" readOnly value={link} onFocus={(e) => e.target.select()} />
                <button
                  className="btn btn-sec"
                  onClick={() => void navigator.clipboard.writeText(link).then(() => setCopiado(true))}
                >
                  <Copy size={18} aria-hidden="true" /> {copiado ? 'Copiado' : 'Copiar'}
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      {ehDono && (
        <section className="cartao" aria-labelledby="t-convites">
          <div className="cartao-cab"><h2 id="t-convites">Convites enviados</h2></div>
          {convites.length === 0 ? <p className="vazio">Nenhum convite ainda.</p> : (
            <div className="tabela-rolagem">
              <table>
                <thead><tr><th>E-mail</th><th>Papel</th><th>Validade</th><th>Situação</th><th><span className="sr-only">Ações</span></th></tr></thead>
                <tbody>
                  {convites.map((c) => (
                    <tr key={c.id}>
                      <td>{c.email}</td>
                      <td>{rotuloPapel(c.papel)}</td>
                      <td>{new Date(c.expira_em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</td>
                      <td>{situacaoConvite(c)}</td>
                      <td style={{ textAlign: 'right' }}>
                        {!c.aceito_em && !c.revogado_em && new Date(c.expira_em) > new Date() && (
                          <button className="btn btn-sec" onClick={() => void revogar(c)}>Revogar</button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </>
  )
}
