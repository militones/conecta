import { Plus, Search, Star, X } from 'lucide-react'
import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Aviso, Campo, Carregando } from '../../components/ui'
import { CATEGORIAS, rotuloCategoria } from '../../lib/catalogo'
import { cnpjValido, formatarCnpj } from '../../lib/cnpj'
import { mensagemErro } from '../../lib/erros'
import { supabase } from '../../lib/supabase'
import { UFS } from '../../lib/validacao'
import { usePodeComprar } from './Produtos'

export type Fornecedor = {
  id: string
  empresa: string
  cnpj: string | null
  representante: string | null
  email: string | null
  telefone: string | null
  cidade: string | null
  uf: string | null
  categorias: string[]
  marcas: string | null
  pedido_minimo_centavos: number | null
  dias_entrega: string | null
  pagamento: string | null
  favorito: boolean
  observacoes: string | null
  ativo: boolean
}

type Form = {
  id?: string; empresa: string; cnpj: string; representante: string; email: string; telefone: string; cidade: string; uf: string
  categorias: string[]; marcas: string; pedido_minimo: string; dias_entrega: string; pagamento: string; favorito: boolean; observacoes: string; ativo: boolean
}
const vazio: Form = {
  empresa: '', cnpj: '', representante: '', email: '', telefone: '', cidade: '', uf: '', categorias: [], marcas: '',
  pedido_minimo: '', dias_entrega: '', pagamento: '', favorito: false, observacoes: '', ativo: true,
}

/** "1.234,50" -> 123450 centavos; null se vazio; NaN se inválido. */
export function reaisParaCentavos(v: string): number | null {
  const s = v.trim().replace(/^R\$\s*/i, '')
  if (!s) return null
  if (!/^\d{1,3}(\.\d{3})*(,\d{1,2})?$|^\d+(,\d{1,2})?$/.test(s)) return NaN
  const [int, dec = ''] = s.replace(/\./g, '').split(',')
  return Number(int) * 100 + Number(dec.padEnd(2, '0'))
}
const centavosParaReais = (c: number | null) => (c == null ? '' : (c / 100).toFixed(2).replace('.', ','))
const brl = (c: number) => (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

export function Fornecedores() {
  const { emp, pode } = usePodeComprar()
  const [lista, setLista] = useState<Fornecedor[] | null>(null)
  const [busca, setBusca] = useState('')
  const [categoria, setCategoria] = useState('')
  const [erro, setErro] = useState('')
  const [ok, setOk] = useState('')
  const [f, setF] = useState<Form | null>(null)
  const [erros, setErros] = useState<Record<string, string>>({})

  const carregar = useCallback(async () => {
    if (!emp || !pode) return
    const { data, error } = await supabase
      .from('fornecedores')
      .select('*')
      .eq('organization_id', emp.id)
      .order('favorito', { ascending: false })
      .order('empresa')
      .limit(1000)
    if (error) return setErro(mensagemErro(error))
    setLista((data as Fornecedor[] | null) ?? [])
  }, [emp, pode])

  useEffect(() => {
    void carregar()
  }, [carregar])

  if (!emp) return <div className="cartao vazio">Cadastre ou selecione uma empresa primeiro.</div>
  if (!pode) return <div className="cartao vazio">A carteira de fornecedores é visível só para proprietário e compradores.</div>

  const t = busca.trim().toLowerCase()
  const visiveis = (lista ?? []).filter(
    (x) =>
      (!categoria || x.categorias.includes(categoria)) &&
      (!t || [x.empresa, x.representante, x.marcas, x.cidade].some((v) => v?.toLowerCase().includes(t))),
  )

  async function salvar(e: FormEvent) {
    e.preventDefault()
    if (!emp || !f) return
    const er: Record<string, string> = {}
    if (f.empresa.trim().length < 2) er.empresa = 'Informe a empresa fornecedora.'
    const cnpj = f.cnpj.replace(/\D/g, '')
    if (cnpj && !cnpjValido(cnpj)) er.cnpj = 'CNPJ inválido.'
    const email = f.email.trim().toLowerCase()
    if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) er.email = 'E-mail inválido.'
    if (f.telefone.trim() && !/^\+?[0-9 ()-]{8,20}$/.test(f.telefone.trim())) er.telefone = 'Telefone inválido.'
    const min = reaisParaCentavos(f.pedido_minimo)
    if (min !== null && Number.isNaN(min)) er.pedido_minimo = 'Use o formato 1.500,00.'
    if (f.representante.trim() && f.representante.trim().length < 2) er.representante = 'Nome muito curto.'
    setErros(er)
    if (Object.keys(er).length) return
    const dados = {
      empresa: f.empresa.trim(), cnpj: cnpj || null, representante: f.representante.trim() || null, email: email || null,
      telefone: f.telefone.trim() || null, cidade: f.cidade.trim() || null, uf: f.uf || null, categorias: f.categorias,
      marcas: f.marcas.trim() || null, pedido_minimo_centavos: min, dias_entrega: f.dias_entrega.trim() || null,
      pagamento: f.pagamento.trim() || null, favorito: f.favorito, observacoes: f.observacoes.trim() || null, ativo: f.ativo,
    }
    const { error } = f.id
      ? await supabase.from('fornecedores').update(dados).eq('id', f.id)
      : await supabase.from('fornecedores').insert({ ...dados, organization_id: emp.id })
    if (error) return setErro(mensagemErro(error))
    setOk(f.id ? 'Fornecedor atualizado.' : 'Fornecedor incluído na carteira.')
    setF(null)
    void carregar()
  }

  async function alternarFavorito(x: Fornecedor) {
    const { error } = await supabase.from('fornecedores').update({ favorito: !x.favorito }).eq('id', x.id)
    if (error) return setErro(mensagemErro(error))
    void carregar()
  }

  return (
    <>
      <div className="pagina-cab">
        <div>
          <h1>Fornecedores</h1>
          <p className="fraco" style={{ margin: 0 }}>Sua carteira privada: só você escolhe quem recebe cada cotação. Nada é distribuído à rede.</p>
        </div>
        <button className="btn" onClick={() => { setErros({}); setF({ ...vazio }) }}><Plus size={18} aria-hidden="true" /> Novo fornecedor</button>
      </div>
      {erro && <Aviso tipo="erro">{erro}</Aviso>}
      {ok && <Aviso tipo="sucesso">{ok}</Aviso>}

      <section className="cartao" aria-labelledby="t-forn">
        <div className="cartao-cab">
          <h2 id="t-forn">{visiveis.length} fornecedor(es)</h2>
          <div className="linha">
            <div className="busca">
              <Search size={16} aria-hidden="true" />
              <label htmlFor="busca-forn" className="sr-only">Buscar fornecedor</label>
              <input id="busca-forn" placeholder="Empresa, representante, marca, cidade" value={busca} onChange={(e) => setBusca(e.target.value)} />
            </div>
            <label htmlFor="filtro-cat-f" className="sr-only">Categoria</label>
            <select id="filtro-cat-f" value={categoria} onChange={(e) => setCategoria(e.target.value)} style={{ width: 'auto' }}>
              <option value="">Todas as categorias</option>
              {CATEGORIAS.map((c) => <option key={c.valor} value={c.valor}>{c.rotulo}</option>)}
            </select>
          </div>
        </div>
        {lista === null ? <Carregando /> : visiveis.length === 0 ? (
          <p className="vazio">{lista.length ? 'Nenhum fornecedor encontrado.' : 'Sua carteira está vazia. Inclua os vendedores com quem você já compra.'}</p>
        ) : (
          <div className="tabela-rolagem">
            <table>
              <thead><tr><th><span className="sr-only">Favorito</span></th><th>Empresa</th><th>Representante</th><th>Contato</th><th>Categorias</th><th className="num">Pedido mínimo</th><th>Entrega / pagamento</th><th><span className="sr-only">Ações</span></th></tr></thead>
              <tbody>
                {visiveis.map((x) => (
                  <tr key={x.id} className={x.ativo ? undefined : 'inativo'}>
                    <td>
                      <button className="btn btn-icone" onClick={() => void alternarFavorito(x)} aria-pressed={x.favorito} aria-label={x.favorito ? `Tirar ${x.empresa} dos favoritos` : `Marcar ${x.empresa} como favorito`}>
                        <Star size={18} aria-hidden="true" fill={x.favorito ? '#F59E0B' : 'none'} color={x.favorito ? '#F59E0B' : 'currentColor'} />
                      </button>
                    </td>
                    <td>{x.empresa}{x.cnpj && <div className="pequeno fraco">{formatarCnpj(x.cnpj)}</div>}{!x.ativo && <span className="selo">inativo</span>}</td>
                    <td>{x.representante ?? <span className="fraco">—</span>}</td>
                    <td className="pequeno">{x.email && <div>{x.email}</div>}{x.telefone && <div>{x.telefone}</div>}{!x.email && !x.telefone && <span className="fraco">—</span>}</td>
                    <td className="pequeno">{x.categorias.length ? x.categorias.map(rotuloCategoria).join(', ') : <span className="fraco">—</span>}</td>
                    <td className="num">{x.pedido_minimo_centavos != null ? brl(x.pedido_minimo_centavos) : <span className="fraco">não informado</span>}</td>
                    <td className="pequeno">{x.dias_entrega ?? '—'}<div className="fraco">{x.pagamento ?? ''}</div></td>
                    <td style={{ textAlign: 'right' }}>
                      <button className="btn btn-sec" onClick={() => {
                        setErros({})
                        setF({
                          id: x.id, empresa: x.empresa, cnpj: x.cnpj ?? '', representante: x.representante ?? '', email: x.email ?? '', telefone: x.telefone ?? '',
                          cidade: x.cidade ?? '', uf: x.uf ?? '', categorias: x.categorias, marcas: x.marcas ?? '', pedido_minimo: centavosParaReais(x.pedido_minimo_centavos),
                          dias_entrega: x.dias_entrega ?? '', pagamento: x.pagamento ?? '', favorito: x.favorito, observacoes: x.observacoes ?? '', ativo: x.ativo,
                        })
                      }}>Editar</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {f && (
        <aside className="painel-lateral" role="dialog" aria-modal="false" aria-labelledby="t-edit-forn">
          <div className="cartao-cab">
            <h2 id="t-edit-forn">{f.id ? 'Editar fornecedor' : 'Novo fornecedor'}</h2>
            <button className="btn btn-icone" onClick={() => setF(null)} aria-label="Fechar"><X size={18} aria-hidden="true" /></button>
          </div>
          <form onSubmit={salvar} noValidate>
            <Campo rotulo="Empresa fornecedora *" value={f.empresa} onChange={(e) => setF({ ...f, empresa: e.target.value })} erro={erros.empresa} maxLength={150} />
            <Campo rotulo="CNPJ (opcional)" inputMode="numeric" value={f.cnpj} onChange={(e) => setF({ ...f, cnpj: e.target.value })} erro={erros.cnpj} />
            <Campo rotulo="Representante / vendedor" value={f.representante} onChange={(e) => setF({ ...f, representante: e.target.value })} erro={erros.representante} maxLength={120} />
            <div className="grade-2">
              <Campo rotulo="E-mail" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} erro={erros.email} />
              <Campo rotulo="Telefone / WhatsApp" type="tel" value={f.telefone} onChange={(e) => setF({ ...f, telefone: e.target.value })} erro={erros.telefone} />
            </div>
            <div className="grade-2">
              <Campo rotulo="Cidade" value={f.cidade} onChange={(e) => setF({ ...f, cidade: e.target.value })} maxLength={80} />
              <div className="campo">
                <label htmlFor="f-uf">UF</label>
                <select id="f-uf" value={f.uf} onChange={(e) => setF({ ...f, uf: e.target.value })}>
                  <option value="">—</option>
                  {UFS.map((u) => <option key={u} value={u}>{u}</option>)}
                </select>
              </div>
            </div>
            <fieldset className="campo">
              <legend className="rotulo">Categorias que atende</legend>
              <div className="chips">
                {CATEGORIAS.map((c) => (
                  <label key={c.valor} className="chip">
                    <input type="checkbox" checked={f.categorias.includes(c.valor)} onChange={(e) => setF({ ...f, categorias: e.target.checked ? [...f.categorias, c.valor] : f.categorias.filter((x) => x !== c.valor) })} />
                    {c.rotulo}
                  </label>
                ))}
              </div>
            </fieldset>
            <Campo rotulo="Marcas" value={f.marcas} onChange={(e) => setF({ ...f, marcas: e.target.value })} maxLength={300} />
            <div className="grade-2">
              <Campo rotulo="Pedido mínimo habitual (R$)" inputMode="decimal" value={f.pedido_minimo} onChange={(e) => setF({ ...f, pedido_minimo: e.target.value })} erro={erros.pedido_minimo} ajuda="Referência. O mínimo que vale é o da proposta." />
              <Campo rotulo="Dias de entrega" value={f.dias_entrega} onChange={(e) => setF({ ...f, dias_entrega: e.target.value })} maxLength={80} ajuda="Ex.: terças e sextas" />
            </div>
            <Campo rotulo="Pagamento habitual" value={f.pagamento} onChange={(e) => setF({ ...f, pagamento: e.target.value })} maxLength={80} ajuda="Ex.: 28 dias" />
            <div className="campo">
              <label htmlFor="f-obs">Observações</label>
              <textarea id="f-obs" rows={3} maxLength={1000} value={f.observacoes} onChange={(e) => setF({ ...f, observacoes: e.target.value })} />
            </div>
            <div className="linha" style={{ marginBottom: '1rem' }}>
              <label className="linha" style={{ gap: 6 }}><input type="checkbox" checked={f.favorito} onChange={(e) => setF({ ...f, favorito: e.target.checked })} /> Favorito</label>
              {f.id && <label className="linha" style={{ gap: 6 }}><input type="checkbox" checked={f.ativo} onChange={(e) => setF({ ...f, ativo: e.target.checked })} /> Ativo</label>}
            </div>
            <button className="btn">Salvar</button>
          </form>
        </aside>
      )}
    </>
  )
}
