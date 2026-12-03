import { AlertTriangle, Check, ClipboardPaste, FileUp, X } from 'lucide-react'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { lerArquivoTabela } from '../lib/importacao/arquivo'
import { lerCsvTabela } from '../lib/importacao/csv'
import { CAMPOS, pareceCabecalho, sugerirMapeamento, validarLinhas, type Campo, type LinhaValidada } from '../lib/importacao/mapeamento'
import { Aviso } from './ui'

type Rascunho = { tabela: string[][]; cabecalho: boolean; mapa: Partial<Record<Campo, number>>; nomeArquivo: string }

const POR_PAGINA = 50
export const LIMITE_LINHAS_IMPORTACAO = 2000

/**
 * Importação de planilha com prévia: escolhe o arquivo (ou cola do Excel),
 * confere o mapeamento das colunas, vê os erros por linha, corrige na
 * própria tabela e só então confirma. O conteúdo fica salvo como rascunho
 * neste navegador até confirmar ou descartar (sobrevive a erro e recarga).
 */
export function Importador(props: {
  titulo: string
  campos: Campo[]
  obrigatorios: Campo[]
  chaveRascunho: string
  exigirQuantidade?: boolean
  /** Informação extra por linha (ex.: produto correspondente). */
  extra?: { cabecalho: string; render: (l: LinhaValidada) => ReactNode }
  /** Linhas sem erro; devolve mensagem de erro ou null em caso de sucesso. */
  onConfirmar: (linhas: LinhaValidada[]) => Promise<string | null>
  rotuloConfirmar: (n: number) => string
  onFechar: () => void
}) {
  const [r, setR] = useState<Rascunho | null>(() => {
    try {
      const v = JSON.parse(localStorage.getItem(props.chaveRascunho) ?? 'null') as Rascunho | null
      return v && Array.isArray(v.tabela) ? v : null
    } catch {
      return null
    }
  })
  const [erro, setErro] = useState('')
  const [colando, setColando] = useState(false)
  const [textoColado, setTextoColado] = useState('')
  const [pagina, setPagina] = useState(0)
  const [soErros, setSoErros] = useState(false)
  const [enviando, setEnviando] = useState(false)

  useEffect(() => {
    if (r) localStorage.setItem(props.chaveRascunho, JSON.stringify(r))
  }, [r, props.chaveRascunho])

  function carregarTabela(tabela: string[][], nomeArquivo: string) {
    if (tabela.length === 0) return setErro('Não encontrei linhas com conteúdo.')
    const cabecalho = pareceCabecalho(tabela[0]!)
    const mapa = cabecalho ? sugerirMapeamento(tabela[0]!, props.campos) : {}
    setErro('')
    setPagina(0)
    setR({ tabela, cabecalho, mapa, nomeArquivo })
  }

  async function escolher(arquivo: File | undefined) {
    if (!arquivo) return
    try {
      carregarTabela(await lerArquivoTabela(arquivo), arquivo.name)
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível ler o arquivo.')
    }
  }

  function descartar() {
    localStorage.removeItem(props.chaveRascunho)
    setR(null)
    setErro('')
  }

  const dados = useMemo(() => (r ? (r.cabecalho ? r.tabela.slice(1) : r.tabela) : []), [r])
  const linhas = useMemo(
    () => (r ? validarLinhas(dados, r.mapa, { exigirQuantidade: props.exigirQuantidade }) : []),
    [r, dados, props.exigirQuantidade],
  )
  const faltaMapear = props.obrigatorios.filter((c) => r && r.mapa[c] == null)
  const comErro = linhas.filter((l) => l.erros.length)
  const validas = linhas.filter((l) => !l.erros.length)
  const visiveis = soErros ? comErro : linhas
  const totalPaginas = Math.max(1, Math.ceil(visiveis.length / POR_PAGINA))
  const colunas = r ? Math.max(...r.tabela.map((l) => l.length)) : 0
  const camposVisiveis = CAMPOS.filter((c) => props.campos.includes(c.campo) && r?.mapa[c.campo] != null)

  function editarCelula(linhaDados: number, col: number, valor: string) {
    if (!r) return
    const tabela = r.tabela.map((l) => l.slice())
    const idx = linhaDados + (r.cabecalho ? 1 : 0)
    while (tabela[idx]!.length <= col) tabela[idx]!.push('')
    tabela[idx]![col] = valor
    setR({ ...r, tabela })
  }

  async function confirmar() {
    if (!validas.length || faltaMapear.length) return
    if (validas.length > LIMITE_LINHAS_IMPORTACAO) return setErro(`Importe no máximo ${LIMITE_LINHAS_IMPORTACAO} linhas por vez.`)
    setEnviando(true)
    setErro('')
    const msg = await props.onConfirmar(validas)
    setEnviando(false)
    if (msg) return setErro(`${msg} Nada foi perdido: a prévia continua salva para você corrigir e tentar de novo.`)
    localStorage.removeItem(props.chaveRascunho)
    props.onFechar()
  }

  return (
    <section className="cartao" aria-labelledby="t-importar">
      <div className="cartao-cab">
        <h2 id="t-importar">{props.titulo}</h2>
        <button className="btn btn-icone" onClick={props.onFechar} aria-label="Fechar importação"><X size={18} aria-hidden="true" /></button>
      </div>
      {erro && <Aviso tipo="erro">{erro}</Aviso>}

      {!r ? (
        <>
          <p className="fraco">
            Aceita Excel (.xlsx) ou CSV, até 5 MB e {LIMITE_LINHAS_IMPORTACAO} linhas. O arquivo é lido só no seu navegador; nada é
            salvo antes da sua confirmação. Colunas esperadas: {props.campos.map((c) => CAMPOS.find((x) => x.campo === c)!.rotulo).join(', ')}.
          </p>
          <div className="linha">
            <label className="btn">
              <FileUp size={18} aria-hidden="true" /> Escolher arquivo
              <input type="file" accept=".csv,.txt,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" className="sr-only" onChange={(e) => void escolher(e.target.files?.[0])} />
            </label>
            <button className="btn btn-sec" onClick={() => setColando((c) => !c)} aria-expanded={colando}>
              <ClipboardPaste size={18} aria-hidden="true" /> Colar do Excel
            </button>
          </div>
          {colando && (
            <div className="campo" style={{ marginTop: '1rem' }}>
              <label htmlFor="colar">Cole aqui as linhas copiadas da planilha (com ou sem cabeçalho)</label>
              <textarea id="colar" rows={6} value={textoColado} onChange={(e) => setTextoColado(e.target.value)} />
              <div><button className="btn btn-sec" disabled={!textoColado.trim()} onClick={() => carregarTabela(lerCsvTabela(textoColado), 'texto colado')}>Ler texto</button></div>
            </div>
          )}
        </>
      ) : (
        <>
          <p className="fraco pequeno">
            Arquivo: <strong>{r.nomeArquivo}</strong> · {dados.length} linha(s).{' '}
            <label className="linha" style={{ display: 'inline-flex', gap: 6 }}>
              <input type="checkbox" checked={r.cabecalho} onChange={(e) => setR({ ...r, cabecalho: e.target.checked, mapa: e.target.checked ? sugerirMapeamento(r.tabela[0]!, props.campos) : r.mapa })} />
              primeira linha é cabeçalho
            </label>
          </p>

          <fieldset className="mapeamento">
            <legend>Qual coluna é cada informação?</legend>
            {CAMPOS.filter((c) => props.campos.includes(c.campo)).map((c) => (
              <div className="campo" key={c.campo}>
                <label htmlFor={`map-${c.campo}`}>{c.rotulo}{props.obrigatorios.includes(c.campo) ? ' *' : ''}</label>
                <select
                  id={`map-${c.campo}`}
                  value={r.mapa[c.campo] ?? ''}
                  onChange={(e) => setR({ ...r, mapa: { ...r.mapa, [c.campo]: e.target.value === '' ? undefined : Number(e.target.value) } })}
                >
                  <option value="">— não importar —</option>
                  {Array.from({ length: colunas }, (_, i) => (
                    <option key={i} value={i}>{r.cabecalho ? (r.tabela[0]![i] || `Coluna ${i + 1}`) : `Coluna ${i + 1}`}{!r.cabecalho && dados[0]?.[i] ? ` (ex.: ${dados[0][i]!.slice(0, 20)})` : ''}</option>
                  ))}
                </select>
              </div>
            ))}
          </fieldset>

          {faltaMapear.length > 0 ? (
            <Aviso tipo="alerta">Escolha a coluna de: {faltaMapear.map((c) => CAMPOS.find((x) => x.campo === c)!.rotulo).join(', ')}.</Aviso>
          ) : (
            <>
              <div className="linha" style={{ margin: '.75rem 0' }}>
                <span className="sinal-ok"><Check size={16} aria-hidden="true" /> {validas.length} pronta(s)</span>
                {comErro.length > 0 && <span className="sinal-erro"><AlertTriangle size={16} aria-hidden="true" /> {comErro.length} com erro (não serão importadas)</span>}
                <label className="linha" style={{ gap: 6 }}>
                  <input type="checkbox" checked={soErros} onChange={(e) => { setSoErros(e.target.checked); setPagina(0) }} /> mostrar só linhas com erro
                </label>
              </div>
              <div className="tabela-rolagem">
                <table className="tabela-importacao">
                  <thead>
                    <tr>
                      <th scope="col">Linha</th>
                      {camposVisiveis.map((c) => <th scope="col" key={c.campo}>{c.rotulo}</th>)}
                      {props.extra && <th scope="col">{props.extra.cabecalho}</th>}
                      <th scope="col">Situação</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visiveis.slice(pagina * POR_PAGINA, (pagina + 1) * POR_PAGINA).map((l) => (
                      <tr key={l.linha} className={l.erros.length ? 'linha-erro' : undefined}>
                        <td className="num">{l.linha + (r.cabecalho ? 1 : 0)}</td>
                        {camposVisiveis.map((c) => (
                          <td key={c.campo}>
                            <input
                              aria-label={`${c.rotulo}, linha ${l.linha + (r.cabecalho ? 1 : 0)}`}
                              value={dados[l.linha - 1]?.[r.mapa[c.campo]!] ?? ''}
                              onChange={(e) => editarCelula(l.linha - 1, r.mapa[c.campo]!, e.target.value)}
                            />
                          </td>
                        ))}
                        {props.extra && <td>{l.erros.length ? '—' : props.extra.render(l)}</td>}
                        <td className="pequeno">
                          {l.erros.map((e) => <div key={e} className="sinal-erro"><AlertTriangle size={12} aria-hidden="true" /> {e}</div>)}
                          {l.alertas.map((e) => <div key={e} className="sinal-alerta">{e}</div>)}
                          {!l.erros.length && !l.alertas.length && <span className="sinal-ok"><Check size={12} aria-hidden="true" /> ok</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {totalPaginas > 1 && (
                <div className="linha" style={{ marginTop: '.5rem' }}>
                  <button className="btn btn-sec" disabled={pagina === 0} onClick={() => setPagina((p) => p - 1)}>Anterior</button>
                  <span className="fraco">Página {pagina + 1} de {totalPaginas}</span>
                  <button className="btn btn-sec" disabled={pagina + 1 >= totalPaginas} onClick={() => setPagina((p) => p + 1)}>Próxima</button>
                </div>
              )}
            </>
          )}

          <div className="linha" style={{ marginTop: '1rem' }}>
            <button className="btn" disabled={enviando || !validas.length || faltaMapear.length > 0} onClick={() => void confirmar()}>
              {enviando ? 'Salvando…' : props.rotuloConfirmar(validas.length)}
            </button>
            <button className="btn btn-sec" onClick={() => { if (window.confirm('Descartar esta importação?')) descartar() }}>Descartar</button>
          </div>
        </>
      )}
    </section>
  )
}
