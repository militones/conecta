import { FileUp, Plus, Search, X } from 'lucide-react'
import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { useAuth } from '../../auth/AuthProvider'
import { Importador } from '../../components/Importador'
import { Aviso, Campo, Carregando } from '../../components/ui'
import { CATEGORIAS, gtinValido, rotuloCategoria, rotuloUnidade, UNIDADES } from '../../lib/catalogo'
import { termoBusca, todosProdutos } from '../../lib/consultas'
import { mensagemErro } from '../../lib/erros'
import { corresponder, type LinhaValidada } from '../../lib/importacao/mapeamento'
import { supabase } from '../../lib/supabase'

export type Produto = {
  id: string
  descricao: string
  marca: string | null
  codigo_interno: string | null
  gtin: string | null
  categoria: string
  unidade: string
  embalagem_padrao: number | null
  ativo: boolean
}

const POR_PAGINA = 50
const vazio = { descricao: '', marca: '', codigo_interno: '', gtin: '', categoria: 'mercearia', unidade: 'un', embalagem_padrao: '', ativo: true }

export function usePodeComprar() {
  const { empresaAtual, papeisAtuais } = useAuth()
  return { emp: empresaAtual, pode: papeisAtuais.includes('proprietario') || papeisAtuais.includes('comprador') }
}

export function Produtos() {
  const { emp, pode } = usePodeComprar()
  const [lista, setLista] = useState<Produto[] | null>(null)
  const [total, setTotal] = useState(0)
  const [busca, setBusca] = useState('')
  const [categoria, setCategoria] = useState('')
  const [inativos, setInativos] = useState(false)
  const [pagina, setPagina] = useState(0)
  const [erro, setErro] = useState('')
  const [ok, setOk] = useState('')
  const [editando, setEditando] = useState<(typeof vazio & { id?: string }) | null>(null)
  const [erros, setErros] = useState<Record<string, string>>({})
  const [importando, setImportando] = useState(false)

  const carregar = useCallback(async () => {
    if (!emp) return
    let q = supabase
      .from('produtos')
      .select('id, descricao, marca, codigo_interno, gtin, categoria, unidade, embalagem_padrao, ativo', { count: 'exact' })
      .eq('organization_id', emp.id)
      .eq('ativo', !inativos)
      .order('descricao')
      .range(pagina * POR_PAGINA, pagina * POR_PAGINA + POR_PAGINA - 1)
    const t = termoBusca(busca)
    if (t) q = /^\d{8,14}$/.test(t) ? q.eq('gtin', t) : q.or(`descricao.ilike.%${t}%,marca.ilike.%${t}%,codigo_interno.ilike.%${t}%`)
    if (categoria) q = q.eq('categoria', categoria)
    const { data, error, count } = await q
    if (error) return setErro(mensagemErro(error))
    setLista((data as Produto[] | null) ?? [])
    setTotal(count ?? 0)
  }, [emp, busca, categoria, inativos, pagina])

  useEffect(() => {
    const t = setTimeout(() => void carregar(), 250)
    return () => clearTimeout(t)
  }, [carregar])

  if (!emp) return <div className="cartao vazio">Cadastre ou selecione uma empresa primeiro.</div>

  async function salvar(e: FormEvent) {
    e.preventDefault()
    if (!emp || !editando) return
    const er: Record<string, string> = {}
    const descricao = editando.descricao.trim().replace(/\s+/g, ' ')
    if (descricao.length < 2) er.descricao = 'Informe a descrição.'
    const gtin = editando.gtin.replace(/\D/g, '')
    if (gtin && !gtinValido(gtin)) er.gtin = 'EAN/GTIN inválido (confira o dígito verificador).'
    const emb = editando.embalagem_padrao.trim()
    if (emb && !(/^\d+$/.test(emb) && +emb >= 1 && +emb <= 100000)) er.embalagem_padrao = 'Use um número inteiro de 1 a 100000.'
    setErros(er)
    if (Object.keys(er).length) return
    const dados = {
      descricao,
      marca: editando.marca.trim() || null,
      codigo_interno: editando.codigo_interno.trim() || null,
      gtin: gtin || null,
      categoria: editando.categoria,
      unidade: editando.unidade,
      embalagem_padrao: emb ? Number(emb) : null,
      ativo: editando.ativo,
    }
    const { error } = editando.id
      ? await supabase.from('produtos').update(dados).eq('id', editando.id)
      : await supabase.from('produtos').insert({ ...dados, organization_id: emp.id })
    if (error) return setErro(mensagemErro(error))
    setOk(editando.id ? 'Produto atualizado.' : 'Produto cadastrado.')
    setEditando(null)
    void carregar()
  }

  async function importar(linhas: LinhaValidada[]): Promise<string | null> {
    if (!emp) return 'Selecione uma empresa.'
    try {
      const existentes = await todosProdutos(emp.id)
      const novos = linhas.filter((l) => corresponder(l.valores, existentes)?.confianca !== 'alta')
      if (!novos.length) {
        setOk('Todos os produtos do arquivo já estavam cadastrados. Nada foi alterado.')
        return null
      }
      // Um único comando: entra tudo ou nada.
      const { error } = await supabase.from('produtos').insert(
        novos.map(({ valores: v }) => ({
          organization_id: emp.id, descricao: v.descricao, marca: v.marca, codigo_interno: v.codigo_interno, gtin: v.gtin,
          categoria: v.categoria, unidade: v.unidade, embalagem_padrao: v.embalagem_padrao,
        })),
      )
      if (error) return mensagemErro(error)
      setOk(`${novos.length} produto(s) importado(s).${linhas.length - novos.length ? ` ${linhas.length - novos.length} já estavam cadastrados e foram mantidos como estavam.` : ''}`)
      void carregar()
      return null
    } catch (e) {
      return mensagemErro(e)
    }
  }

  const paginas = Math.max(1, Math.ceil(total / POR_PAGINA))

  return (
    <>
      <div className="pagina-cab">
        <div>
          <h1>Produtos</h1>
          <p className="fraco" style={{ margin: 0 }}>Catálogo privado da sua empresa. Preços não ficam aqui: eles vêm nas propostas.</p>
        </div>
        {pode && (
          <div className="linha">
            <button className="btn btn-sec" onClick={() => setImportando(true)}><FileUp size={18} aria-hidden="true" /> Importar CSV/Excel</button>
            <button className="btn" onClick={() => { setErros({}); setEditando({ ...vazio }) }}><Plus size={18} aria-hidden="true" /> Novo produto</button>
          </div>
        )}
      </div>
      {erro && <Aviso tipo="erro">{erro}</Aviso>}
      {ok && <Aviso tipo="sucesso">{ok}</Aviso>}

      {importando && (
        <Importador
          titulo="Importar produtos"
          campos={['descricao', 'marca', 'codigo_interno', 'gtin', 'categoria', 'unidade', 'embalagem_padrao']}
          obrigatorios={['descricao']}
          chaveRascunho={`conecta.importacao.produtos.${emp.id}`}
          rotuloConfirmar={(n) => `Importar ${n} produto(s)`}
          onConfirmar={importar}
          onFechar={() => setImportando(false)}
        />
      )}

      <section className="cartao" aria-labelledby="t-produtos">
        <div className="cartao-cab">
          <h2 id="t-produtos">{total} produto(s){inativos ? ' inativos' : ''}</h2>
          <div className="linha">
            <div className="busca">
              <Search size={16} aria-hidden="true" />
              <label htmlFor="busca-prod" className="sr-only">Buscar por nome, marca, código ou EAN</label>
              <input id="busca-prod" placeholder="Nome, marca, código ou EAN" value={busca} onChange={(e) => { setBusca(e.target.value); setPagina(0) }} />
            </div>
            <label htmlFor="filtro-cat" className="sr-only">Categoria</label>
            <select id="filtro-cat" value={categoria} onChange={(e) => { setCategoria(e.target.value); setPagina(0) }} style={{ width: 'auto' }}>
              <option value="">Todas as categorias</option>
              {CATEGORIAS.map((c) => <option key={c.valor} value={c.valor}>{c.rotulo}</option>)}
            </select>
            <label className="linha" style={{ gap: 6 }}>
              <input type="checkbox" checked={inativos} onChange={(e) => { setInativos(e.target.checked); setPagina(0) }} /> inativos
            </label>
          </div>
        </div>
        {lista === null ? <Carregando /> : lista.length === 0 ? (
          <p className="vazio">{busca || categoria ? 'Nenhum produto encontrado.' : 'Nenhum produto ainda. Cadastre um a um ou importe uma planilha.'}</p>
        ) : (
          <div className="tabela-rolagem">
            <table>
              <thead><tr><th>Descrição</th><th>Marca</th><th>Código</th><th>EAN/GTIN</th><th>Categoria</th><th>Unidade</th><th className="num">Emb.</th>{pode && <th><span className="sr-only">Ações</span></th>}</tr></thead>
              <tbody>
                {lista.map((p) => (
                  <tr key={p.id}>
                    <td>{p.descricao}</td>
                    <td>{p.marca ?? <span className="fraco">—</span>}</td>
                    <td>{p.codigo_interno ?? <span className="fraco">—</span>}</td>
                    <td>{p.gtin ?? <span className="fraco">—</span>}</td>
                    <td>{rotuloCategoria(p.categoria)}</td>
                    <td>{rotuloUnidade(p.unidade)}</td>
                    <td className="num">{p.embalagem_padrao ?? '—'}</td>
                    {pode && (
                      <td style={{ textAlign: 'right' }}>
                        <button className="btn btn-sec" onClick={() => {
                          setErros({})
                          setEditando({
                            id: p.id, descricao: p.descricao, marca: p.marca ?? '', codigo_interno: p.codigo_interno ?? '', gtin: p.gtin ?? '',
                            categoria: p.categoria, unidade: p.unidade, embalagem_padrao: p.embalagem_padrao ? String(p.embalagem_padrao) : '', ativo: p.ativo,
                          })
                        }}>Editar</button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {paginas > 1 && (
          <div className="linha" style={{ marginTop: '.75rem' }}>
            <button className="btn btn-sec" disabled={pagina === 0} onClick={() => setPagina((p) => p - 1)}>Anterior</button>
            <span className="fraco">Página {pagina + 1} de {paginas}</span>
            <button className="btn btn-sec" disabled={pagina + 1 >= paginas} onClick={() => setPagina((p) => p + 1)}>Próxima</button>
          </div>
        )}
      </section>

      {editando && (
        <aside className="painel-lateral" role="dialog" aria-modal="false" aria-labelledby="t-edit-prod">
          <div className="cartao-cab">
            <h2 id="t-edit-prod">{editando.id ? 'Editar produto' : 'Novo produto'}</h2>
            <button className="btn btn-icone" onClick={() => setEditando(null)} aria-label="Fechar"><X size={18} aria-hidden="true" /></button>
          </div>
          <form onSubmit={salvar} noValidate>
            <Campo rotulo="Descrição *" value={editando.descricao} onChange={(e) => setEditando({ ...editando, descricao: e.target.value })} erro={erros.descricao} maxLength={200} ajuda="Ex.: Arroz tipo 1 5 kg" />
            <Campo rotulo="Marca" value={editando.marca} onChange={(e) => setEditando({ ...editando, marca: e.target.value })} maxLength={80} ajuda="Deixe vazio se qualquer marca serve." />
            <div className="grade-2">
              <Campo rotulo="Código interno" value={editando.codigo_interno} onChange={(e) => setEditando({ ...editando, codigo_interno: e.target.value })} maxLength={40} />
              <Campo rotulo="EAN/GTIN" inputMode="numeric" value={editando.gtin} onChange={(e) => setEditando({ ...editando, gtin: e.target.value })} erro={erros.gtin} maxLength={14} />
            </div>
            <div className="grade-2">
              <div className="campo">
                <label htmlFor="p-cat">Categoria</label>
                <select id="p-cat" value={editando.categoria} onChange={(e) => setEditando({ ...editando, categoria: e.target.value })}>
                  {CATEGORIAS.map((c) => <option key={c.valor} value={c.valor}>{c.rotulo}</option>)}
                </select>
              </div>
              <div className="campo">
                <label htmlFor="p-un">Unidade da quantidade</label>
                <select id="p-un" value={editando.unidade} onChange={(e) => setEditando({ ...editando, unidade: e.target.value })}>
                  {UNIDADES.map((u) => <option key={u.valor} value={u.valor}>{u.rotulo}</option>)}
                </select>
              </div>
            </div>
            <Campo rotulo="Unidades por embalagem (opcional)" inputMode="numeric" value={editando.embalagem_padrao} onChange={(e) => setEditando({ ...editando, embalagem_padrao: e.target.value })} erro={erros.embalagem_padrao} ajuda="Só referência: o vendedor informa a embalagem real na proposta." />
            {editando.id && (
              <label className="linha" style={{ gap: 6, marginBottom: '1rem' }}>
                <input type="checkbox" checked={editando.ativo} onChange={(e) => setEditando({ ...editando, ativo: e.target.checked })} /> Produto ativo
              </label>
            )}
            <button className="btn">Salvar</button>
          </form>
        </aside>
      )}
    </>
  )
}
