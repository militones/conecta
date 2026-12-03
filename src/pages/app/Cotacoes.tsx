import { Plus } from 'lucide-react'
import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Aviso, Campo, Carregando } from '../../components/ui'
import { CATEGORIAS, EM_ANDAMENTO, STATUS_COTACAO } from '../../lib/catalogo'
import { mensagemErro } from '../../lib/erros'
import { formatarNoFuso } from '../../lib/fuso'
import { supabase } from '../../lib/supabase'
import { usePodeComprar } from './Produtos'

type Linha = {
  id: string
  numero: number
  nome: string
  status: string
  responder_ate: string | null
  fuso: string
  preciso_receber_ate: string | null
  branch_id: string
  criado_em: string
  cotacao_itens: { count: number }[]
  cotacao_destinatarios: { count: number }[]
}
type Filial = { id: string; nome: string }

export function SeloStatus({ status, responderAte }: { status: string; responderAte: string | null }) {
  const s = STATUS_COTACAO[status] ?? { rotulo: status, classe: 'selo' }
  const encerrado = EM_ANDAMENTO.includes(status) && responderAte && new Date(responderAte) < new Date()
  return (
    <>
      <span className={s.classe}>{s.rotulo}</span>
      {encerrado && <span className="selo selo-alerta" style={{ marginLeft: 4 }}>prazo de resposta encerrado</span>}
    </>
  )
}

export function Cotacoes() {
  const { emp, pode } = usePodeComprar()
  const navegar = useNavigate()
  const [lista, setLista] = useState<Linha[] | null>(null)
  const [filiais, setFiliais] = useState<Filial[]>([])
  const [filtro, setFiltro] = useState('')
  const [nova, setNova] = useState<{ nome: string; branch_id: string; categoria: string } | null>(null)
  const [erroNome, setErroNome] = useState('')
  const [erro, setErro] = useState('')

  const carregar = useCallback(async () => {
    if (!emp) return
    const [c, b] = await Promise.all([
      supabase
        .from('cotacoes')
        .select('id, numero, nome, status, responder_ate, fuso, preciso_receber_ate, branch_id, criado_em, cotacao_itens(count), cotacao_destinatarios(count)')
        .eq('organization_id', emp.id)
        .order('numero', { ascending: false })
        .limit(200),
      supabase.from('branches').select('id, nome').eq('organization_id', emp.id).eq('ativa', true).order('nome'),
    ])
    if (c.error) return setErro(mensagemErro(c.error))
    setLista((c.data as Linha[] | null) ?? [])
    setFiliais((b.data as Filial[] | null) ?? [])
  }, [emp])

  useEffect(() => {
    void carregar()
  }, [carregar])

  if (!emp) return <div className="cartao vazio">Cadastre ou selecione uma empresa primeiro.</div>
  if (!pode) return <div className="cartao vazio">Cotações são feitas pelo proprietário e pelos compradores.</div>

  async function criar(e: FormEvent) {
    e.preventDefault()
    if (!emp || !nova) return
    if (nova.nome.trim().length < 2) return setErroNome('Dê um nome à cotação (ex.: Abastecimento semanal).')
    const { data, error } = await supabase
      .from('cotacoes')
      .insert({ organization_id: emp.id, branch_id: nova.branch_id, nome: nova.nome.trim(), categoria: nova.categoria || null })
      .select('id')
      .single()
    if (error) return setErro(mensagemErro(error))
    navegar(`/app/cotacoes/${(data as { id: string }).id}`)
  }

  const nomeFilial = (id: string) => filiais.find((b) => b.id === id)?.nome ?? '—'
  const visiveis = (lista ?? []).filter((c) => !filtro || (filtro === 'andamento' ? EM_ANDAMENTO.includes(c.status) : c.status === filtro))

  return (
    <>
      <div className="pagina-cab">
        <div>
          <h1>Cotações</h1>
          <p className="fraco" style={{ margin: 0 }}>Monte a lista, defina as datas e escolha da sua carteira quem vai cotar.</p>
        </div>
        <button className="btn" onClick={() => { setErroNome(''); setNova({ nome: '', branch_id: filiais[0]?.id ?? '', categoria: '' }) }} disabled={!filiais.length}>
          <Plus size={18} aria-hidden="true" /> Nova cotação
        </button>
      </div>
      {erro && <Aviso tipo="erro">{erro}</Aviso>}

      {nova && (
        <section className="cartao" aria-labelledby="t-nova">
          <h2 id="t-nova">Nova cotação</h2>
          <form onSubmit={criar} noValidate>
            <Campo rotulo="Nome *" value={nova.nome} onChange={(e) => setNova({ ...nova, nome: e.target.value })} erro={erroNome} maxLength={120} autoFocus />
            <div className="grade-2">
              <div className="campo">
                <label htmlFor="n-filial">Filial (quem recebe)</label>
                <select id="n-filial" value={nova.branch_id} onChange={(e) => setNova({ ...nova, branch_id: e.target.value })}>
                  {filiais.map((b) => <option key={b.id} value={b.id}>{b.nome}</option>)}
                </select>
              </div>
              <div className="campo">
                <label htmlFor="n-cat">Categoria (opcional)</label>
                <select id="n-cat" value={nova.categoria} onChange={(e) => setNova({ ...nova, categoria: e.target.value })}>
                  <option value="">Várias</option>
                  {CATEGORIAS.map((c) => <option key={c.valor} value={c.valor}>{c.rotulo}</option>)}
                </select>
              </div>
            </div>
            <div className="linha">
              <button className="btn">Criar rascunho</button>
              <button type="button" className="btn btn-sec" onClick={() => setNova(null)}>Cancelar</button>
            </div>
          </form>
        </section>
      )}

      <section className="cartao" aria-labelledby="t-lista-cot">
        <div className="cartao-cab">
          <h2 id="t-lista-cot">Suas cotações</h2>
          <div>
            <label htmlFor="f-status" className="sr-only">Situação</label>
            <select id="f-status" value={filtro} onChange={(e) => setFiltro(e.target.value)} style={{ width: 'auto' }}>
              <option value="">Todas</option>
              <option value="rascunho">Rascunhos</option>
              <option value="andamento">Em andamento</option>
              <option value="cancelada">Canceladas</option>
            </select>
          </div>
        </div>
        {lista === null ? <Carregando /> : visiveis.length === 0 ? (
          <p className="vazio">{lista.length ? 'Nenhuma cotação nesta situação.' : 'Nenhuma cotação ainda. Comece por "Nova cotação".'}</p>
        ) : (
          <div className="tabela-rolagem">
            <table>
              <thead><tr><th className="num">Nº</th><th>Nome</th><th>Filial</th><th>Situação</th><th>Responder até</th><th>Preciso receber até</th><th className="num">Itens</th><th className="num">Fornecedores</th></tr></thead>
              <tbody>
                {visiveis.map((c) => (
                  <tr key={c.id}>
                    <td className="num">{c.numero}</td>
                    <td><Link to={`/app/cotacoes/${c.id}`}>{c.nome}</Link></td>
                    <td>{nomeFilial(c.branch_id)}</td>
                    <td><SeloStatus status={c.status} responderAte={c.responder_ate} /></td>
                    <td className="pequeno">{c.responder_ate ? formatarNoFuso(c.responder_ate, c.fuso) : <span className="fraco">não definido</span>}</td>
                    <td className="pequeno">{c.preciso_receber_ate ? c.preciso_receber_ate.split('-').reverse().join('/') : <span className="fraco">sem prazo exigido</span>}</td>
                    <td className="num">{c.cotacao_itens[0]?.count ?? 0}</td>
                    <td className="num">{c.cotacao_destinatarios[0]?.count ?? 0}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  )
}
