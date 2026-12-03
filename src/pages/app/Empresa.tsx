import { Plus } from 'lucide-react'
import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../../auth/AuthProvider'
import { Aviso, Campo, Carregando } from '../../components/ui'
import { formatarCnpj, soDigitos } from '../../lib/cnpj'
import { mensagemErro } from '../../lib/erros'
import { supabase } from '../../lib/supabase'
import { errosPorCampo, esquemaEmpresa, TIPOS_EMPRESA, UFS } from '../../lib/validacao'

type Filial = { id: string; nome: string; cidade: string | null; uf: string | null; ativa: boolean }

export function NovaEmpresa() {
  const { recarregar, trocarEmpresa } = useAuth()
  const navegar = useNavigate()
  const [f, setF] = useState({ tipo: 'comprador', cnpj: '', razao_social: '', nome_fantasia: '', segmento: '', cidade: '', uf: '' })
  const [erros, setErros] = useState<Record<string, string>>({})
  const [erro, setErro] = useState('')
  const [enviando, setEnviando] = useState(false)
  const mudar = (c: keyof typeof f) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [c]: e.target.value }))

  async function enviar(e: FormEvent) {
    e.preventDefault()
    setErro('')
    const r = esquemaEmpresa.safeParse(f)
    if (!r.success) return setErros(errosPorCampo(r.error))
    setErros({})
    setEnviando(true)
    const d = r.data
    const { data, error } = await supabase.rpc('criar_empresa', {
      p_tipo: d.tipo,
      p_cnpj: soDigitos(d.cnpj),
      p_razao_social: d.razao_social,
      p_nome_fantasia: d.nome_fantasia || null,
      p_segmento: d.segmento || null,
      p_cidade: d.cidade || null,
      p_uf: d.uf || null,
    })
    setEnviando(false)
    if (error) return setErro(mensagemErro(error))
    await recarregar()
    if (typeof data === 'string') trocarEmpresa(data)
    navegar('/app/empresa', { replace: true })
  }

  return (
    <>
      <div className="pagina-cab"><h1>Cadastrar empresa</h1></div>
      <div className="cartao" style={{ maxWidth: 680 }}>
        <Aviso tipo="info">
          O CNPJ é conferido pelos dígitos verificadores. A confirmação junto à Receita (consulta oficial) será feita
          numa etapa futura, por uma fonte autorizada — até lá a empresa aparece como “CNPJ não verificado”.
        </Aviso>
        {erro && <Aviso tipo="erro">{erro}</Aviso>}
        <form onSubmit={enviar} noValidate>
          <div className="campo">
            <label htmlFor="tipo">Tipo de empresa</label>
            <select id="tipo" value={f.tipo} onChange={mudar('tipo')}>
              {TIPOS_EMPRESA.map((t) => <option key={t.valor} value={t.valor}>{t.rotulo}</option>)}
            </select>
          </div>
          <Campo rotulo="CNPJ" inputMode="numeric" required value={f.cnpj} onChange={(e) => setF({ ...f, cnpj: formatarCnpj(e.target.value) })} erro={erros.cnpj} placeholder="00.000.000/0000-00" />
          <Campo rotulo="Razão social" required value={f.razao_social} onChange={mudar('razao_social')} erro={erros.razao_social} />
          <Campo rotulo="Nome fantasia (opcional)" value={f.nome_fantasia} onChange={mudar('nome_fantasia')} erro={erros.nome_fantasia} />
          <Campo rotulo="Segmento (opcional)" value={f.segmento} onChange={mudar('segmento')} placeholder="Ex.: supermercado, mercearia, atacado" />
          <div className="grade-3">
            <Campo rotulo="Cidade (opcional)" value={f.cidade} onChange={mudar('cidade')} />
            <div className="campo">
              <label htmlFor="uf-empresa">UF</label>
              <select id="uf-empresa" value={f.uf} onChange={mudar('uf')}>
                <option value="">—</option>
                {UFS.map((u) => <option key={u}>{u}</option>)}
              </select>
            </div>
          </div>
          <div className="linha">
            <button className="btn" disabled={enviando}>{enviando ? 'Cadastrando…' : 'Cadastrar empresa'}</button>
            <Link to="/app" className="btn btn-sec">Cancelar</Link>
          </div>
        </form>
      </div>
    </>
  )
}

export function Empresa() {
  const { empresaAtual: emp, papeisAtuais, recarregar } = useAuth()
  const ehDono = papeisAtuais.includes('proprietario')
  const [filiais, setFiliais] = useState<Filial[] | null>(null)
  const [erro, setErro] = useState('')
  const [ok, setOk] = useState('')
  const [nova, setNova] = useState({ nome: '', cidade: '', uf: '' })
  const [dados, setDados] = useState({ nome_fantasia: '', segmento: '', cidade: '', uf: '' })

  const carregar = useCallback(async () => {
    if (!emp) return
    const { data, error } = await supabase.from('branches').select('id, nome, cidade, uf, ativa').eq('organization_id', emp.id).order('nome')
    if (error) setErro(mensagemErro(error))
    setFiliais((data as Filial[] | null) ?? [])
  }, [emp])

  useEffect(() => {
    void carregar()
    if (emp) setDados({ nome_fantasia: emp.nome_fantasia ?? '', segmento: emp.segmento ?? '', cidade: emp.cidade ?? '', uf: emp.uf ?? '' })
  }, [carregar, emp])

  if (!emp) {
    return (
      <div className="cartao vazio">
        <p>Você ainda não faz parte de nenhuma empresa.</p>
        <Link to="/app/empresa/nova" className="btn">Cadastrar empresa</Link>
      </div>
    )
  }

  async function salvarDados(e: FormEvent) {
    e.preventDefault()
    if (!emp) return
    setErro('')
    setOk('')
    const { error } = await supabase.from('organizations').update({
      nome_fantasia: dados.nome_fantasia.trim() || null,
      segmento: dados.segmento.trim() || null,
      cidade: dados.cidade.trim() || null,
      uf: dados.uf || null,
    }).eq('id', emp.id)
    if (error) return setErro(mensagemErro(error))
    setOk('Dados salvos.')
    await recarregar()
  }

  async function criarFilial(e: FormEvent) {
    e.preventDefault()
    if (!emp) return
    setErro('')
    setOk('')
    if (nova.nome.trim().length < 2) return setErro('Informe o nome da filial.')
    const { error } = await supabase.from('branches').insert({
      organization_id: emp.id, nome: nova.nome.trim(), cidade: nova.cidade.trim() || null, uf: nova.uf || null,
    })
    if (error) return setErro(error.code === '23505' ? 'Já existe uma filial com esse nome.' : mensagemErro(error))
    setNova({ nome: '', cidade: '', uf: '' })
    setOk('Filial criada.')
    await carregar()
  }

  async function alternarFilial(f: Filial) {
    if (f.ativa && !window.confirm(`Desativar a filial "${f.nome}"? Ela deixa de aparecer para novas operações, mas o histórico é mantido.`)) return
    const { error } = await supabase.from('branches').update({ ativa: !f.ativa }).eq('id', f.id)
    if (error) return setErro(mensagemErro(error))
    await carregar()
  }

  return (
    <>
      <div className="pagina-cab">
        <div>
          <h1>{emp.nome_fantasia || emp.razao_social}</h1>
          <p className="fraco" style={{ margin: 0 }}>
            CNPJ {formatarCnpj(emp.cnpj)}{' '}
            {emp.cnpj_verificado
              ? <span className="selo selo-ok">CNPJ verificado</span>
              : <span className="selo selo-alerta">CNPJ não verificado</span>}
          </p>
        </div>
        <Link to="/app/empresa/nova" className="btn btn-sec"><Plus size={18} aria-hidden="true" /> Outra empresa</Link>
      </div>

      {erro && <Aviso tipo="erro">{erro}</Aviso>}
      {ok && <Aviso tipo="sucesso">{ok}</Aviso>}

      <section className="cartao" aria-labelledby="t-dados">
        <div className="cartao-cab"><h2 id="t-dados">Dados da empresa</h2></div>
        <form onSubmit={salvarDados}>
          <Campo rotulo="Razão social" value={emp.razao_social} disabled ajuda="Alterações de razão social e CNPJ exigirão verificação (etapa futura)." />
          <Campo rotulo="Nome fantasia" value={dados.nome_fantasia} disabled={!ehDono} onChange={(e) => setDados({ ...dados, nome_fantasia: e.target.value })} />
          <Campo rotulo="Segmento" value={dados.segmento} disabled={!ehDono} onChange={(e) => setDados({ ...dados, segmento: e.target.value })} />
          <div className="grade-3">
            <Campo rotulo="Cidade" value={dados.cidade} disabled={!ehDono} onChange={(e) => setDados({ ...dados, cidade: e.target.value })} />
            <div className="campo">
              <label htmlFor="uf-dados">UF</label>
              <select id="uf-dados" value={dados.uf} disabled={!ehDono} onChange={(e) => setDados({ ...dados, uf: e.target.value })}>
                <option value="">—</option>
                {UFS.map((u) => <option key={u}>{u}</option>)}
              </select>
            </div>
          </div>
          {ehDono ? <button className="btn">Salvar dados</button> : <p className="fraco pequeno">Somente o proprietário altera estes dados.</p>}
        </form>
      </section>

      <section className="cartao" aria-labelledby="t-filiais">
        <div className="cartao-cab"><h2 id="t-filiais">Filiais</h2></div>
        {filiais === null ? <Carregando /> : filiais.length === 0 ? (
          <p className="vazio">Nenhuma filial.</p>
        ) : (
          <div className="tabela-rolagem">
            <table>
              <thead><tr><th>Nome</th><th>Cidade/UF</th><th>Situação</th>{ehDono && <th><span className="sr-only">Ações</span></th>}</tr></thead>
              <tbody>
                {filiais.map((f) => (
                  <tr key={f.id}>
                    <td>{f.nome}</td>
                    <td>{[f.cidade, f.uf].filter(Boolean).join('/') || '—'}</td>
                    <td>{f.ativa ? <span className="selo selo-ok">Ativa</span> : <span className="selo">Inativa</span>}</td>
                    {ehDono && (
                      <td style={{ textAlign: 'right' }}>
                        <button className="btn btn-sec" onClick={() => void alternarFilial(f)}>{f.ativa ? 'Desativar' : 'Reativar'}</button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {ehDono && (
          <form onSubmit={criarFilial} style={{ marginTop: '1.25rem' }}>
            <h3>Nova filial</h3>
            <div className="grade-2">
              <Campo rotulo="Nome" value={nova.nome} onChange={(e) => setNova({ ...nova, nome: e.target.value })} placeholder="Ex.: Loja Centro" />
              <div className="grade-3">
                <Campo rotulo="Cidade" value={nova.cidade} onChange={(e) => setNova({ ...nova, cidade: e.target.value })} />
                <div className="campo">
                  <label htmlFor="uf-filial">UF</label>
                  <select id="uf-filial" value={nova.uf} onChange={(e) => setNova({ ...nova, uf: e.target.value })}>
                    <option value="">—</option>
                    {UFS.map((u) => <option key={u}>{u}</option>)}
                  </select>
                </div>
              </div>
            </div>
            <button className="btn"><Plus size={18} aria-hidden="true" /> Adicionar filial</button>
          </form>
        )}
      </section>
    </>
  )
}
