import { CATEGORIAS, gtinValido, normalizar } from '../catalogo'

export type Campo = 'descricao' | 'marca' | 'codigo_interno' | 'gtin' | 'categoria' | 'unidade' | 'embalagem_padrao' | 'quantidade'

export const CAMPOS: { campo: Campo; rotulo: string; sinonimos: string[] }[] = [
  { campo: 'descricao', rotulo: 'Descrição', sinonimos: ['descricao', 'produto', 'nome', 'item', 'descricao do produto', 'nome do produto', 'mercadoria'] },
  { campo: 'marca', rotulo: 'Marca', sinonimos: ['marca', 'fabricante', 'marca ficticia'] },
  { campo: 'codigo_interno', rotulo: 'Código interno', sinonimos: ['codigo', 'cod', 'codigo interno', 'sku', 'referencia', 'ref', 'produto id', 'id'] },
  { campo: 'gtin', rotulo: 'EAN/GTIN', sinonimos: ['ean', 'gtin', 'codigo de barras', 'ean13', 'barras', 'cod barras', 'ean 13'] },
  { campo: 'categoria', rotulo: 'Categoria', sinonimos: ['categoria', 'secao', 'departamento', 'grupo'] },
  { campo: 'unidade', rotulo: 'Unidade', sinonimos: ['unidade', 'un', 'und', 'unid', 'medida'] },
  { campo: 'embalagem_padrao', rotulo: 'Unid. por embalagem', sinonimos: ['embalagem', 'unidades por embalagem', 'qtd embalagem', 'qtd por caixa', 'unidades embalagem', 'cx'] },
  { campo: 'quantidade', rotulo: 'Quantidade', sinonimos: ['quantidade', 'qtd', 'qtde', 'quant', 'necessidade', 'quantidade unidades', 'pedido'] },
]

const chave = (s: string) => normalizar(s).replace(/[^a-z0-9]+/g, ' ').trim()

/** Sugere qual coluna vai para cada campo, pelo nome do cabeçalho. */
export function sugerirMapeamento(cabecalho: string[], campos: Campo[]): Partial<Record<Campo, number>> {
  const mapa: Partial<Record<Campo, number>> = {}
  const usadas = new Set<number>()
  for (const def of CAMPOS.filter((c) => campos.includes(c.campo))) {
    const i = cabecalho.findIndex((h, j) => !usadas.has(j) && def.sinonimos.includes(chave(h)))
    if (i >= 0) {
      mapa[def.campo] = i
      usadas.add(i)
    }
  }
  return mapa
}

export function pareceCabecalho(linha: string[]): boolean {
  const todos = new Set(CAMPOS.flatMap((c) => c.sinonimos))
  return linha.some((h) => todos.has(chave(h)))
}

const UNIDADE: Record<string, string> = {
  un: 'un', und: 'un', unid: 'un', unidade: 'un', unidades: 'un', pc: 'un', peca: 'un',
  kg: 'kg', quilo: 'kg', kilo: 'kg', g: 'g', gr: 'g', grama: 'g', gramas: 'g',
  l: 'l', lt: 'l', litro: 'l', litros: 'l', ml: 'ml', dz: 'dz', duzia: 'dz', m: 'm', metro: 'm',
}
const CATEGORIA = Object.fromEntries(CATEGORIAS.flatMap((c) => [[c.valor, c.valor], [chave(c.rotulo), c.valor]]))

/** Inteiro positivo em formato brasileiro ("1.200" = 1200). Decimal é recusado. */
export function inteiroBr(v: string): number | null {
  const s = v.replace(/\s/g, '')
  if (/^\d{1,3}(\.\d{3})+$/.test(s)) return Number(s.replace(/\./g, ''))
  if (/^\d+$/.test(s)) return Number(s)
  if (/^\d+,0+$/.test(s)) return Number(s.split(',')[0])
  return null
}

export type Valores = {
  descricao: string
  marca: string | null
  codigo_interno: string | null
  gtin: string | null
  categoria: string
  unidade: string
  embalagem_padrao: number | null
  quantidade: number | null
}

export type LinhaValidada = {
  linha: number
  valores: Valores
  erros: string[]
  alertas: string[]
  /** Linha anterior do arquivo com o mesmo produto. */
  repetidaDe?: number
}

export function chaveProduto(v: { descricao: string; marca: string | null }) {
  return `${normalizar(v.descricao)}|${normalizar(v.marca)}`
}

/**
 * Converte e valida cada linha. Nada é "consertado" em silêncio: valor
 * inválido vira erro na linha (e o usuário corrige na prévia).
 */
export function validarLinhas(
  linhas: string[][],
  mapa: Partial<Record<Campo, number>>,
  opcoes: { exigirQuantidade?: boolean; categoriaPadrao?: string } = {},
): LinhaValidada[] {
  const pega = (l: string[], c: Campo) => (mapa[c] != null ? (l[mapa[c]!] ?? '').trim() : '')
  const vistos = new Map<string, number>()
  return linhas.map((l, idx) => {
    const erros: string[] = []
    const alertas: string[] = []
    const descricao = pega(l, 'descricao').replace(/\s+/g, ' ')
    if (descricao.length < 2) erros.push('Descrição obrigatória')
    else if (descricao.length > 200) erros.push('Descrição com mais de 200 caracteres')

    const marca = pega(l, 'marca') || null
    if (marca && marca.length > 80) erros.push('Marca com mais de 80 caracteres')
    const codigo = pega(l, 'codigo_interno') || null
    if (codigo && codigo.length > 40) erros.push('Código com mais de 40 caracteres')

    let gtin: string | null = pega(l, 'gtin').replace(/\D/g, '') || null
    if (gtin && !gtinValido(gtin)) {
      erros.push(`EAN/GTIN inválido (${gtin})`)
      gtin = null
    }

    const catTxt = pega(l, 'categoria')
    let categoria = opcoes.categoriaPadrao ?? 'outros'
    if (catTxt) {
      const c = CATEGORIA[chave(catTxt)]
      if (c) categoria = c
      else alertas.push(`Categoria "${catTxt}" não reconhecida: será "${CATEGORIAS.find((x) => x.valor === categoria)?.rotulo}"`)
    }

    const unTxt = pega(l, 'unidade')
    let unidade = 'un'
    if (unTxt) {
      const u = UNIDADE[chave(unTxt)]
      if (u) unidade = u
      else erros.push(`Unidade "${unTxt}" não reconhecida`)
    }

    const embTxt = pega(l, 'embalagem_padrao')
    let embalagem: number | null = null
    if (embTxt) {
      embalagem = inteiroBr(embTxt)
      if (!embalagem || embalagem > 100000) {
        erros.push(`Unidades por embalagem inválido (${embTxt})`)
        embalagem = null
      }
    }

    const qtdTxt = pega(l, 'quantidade')
    let quantidade: number | null = null
    if (qtdTxt) {
      quantidade = inteiroBr(qtdTxt)
      if (!quantidade || quantidade > 10_000_000) {
        erros.push(`Quantidade inválida (${qtdTxt}) — use número inteiro maior que zero`)
        quantidade = null
      }
    } else if (opcoes.exigirQuantidade) erros.push('Quantidade obrigatória')

    const valores: Valores = { descricao, marca, codigo_interno: codigo, gtin, categoria, unidade, embalagem_padrao: embalagem, quantidade }
    const r: LinhaValidada = { linha: idx + 1, valores, erros, alertas }
    if (descricao.length >= 2) {
      const ks = [`n:${chaveProduto(valores)}`, gtin && `g:${gtin}`, codigo && `c:${normalizar(codigo)}`].filter(Boolean) as string[]
      const anterior = ks.map((k) => vistos.get(k)).find((x) => x != null)
      if (anterior != null) {
        r.repetidaDe = anterior
        erros.push(`Repetida (mesmo produto da linha ${anterior})`)
      } else ks.forEach((k) => vistos.set(k, r.linha))
    }
    return r
  })
}

export type ProdutoExistente = { id: string; descricao: string; marca: string | null; codigo_interno: string | null; gtin: string | null }
export type Correspondencia = { produto: ProdutoExistente; motivo: string; confianca: 'alta' | 'media' }

/** Procura o produto já cadastrado que corresponde à linha. */
export function corresponder(v: Valores, existentes: ProdutoExistente[]): Correspondencia | null {
  if (v.gtin) {
    const p = existentes.find((e) => e.gtin === v.gtin)
    if (p) return { produto: p, motivo: 'mesmo EAN/GTIN', confianca: 'alta' }
  }
  if (v.codigo_interno) {
    const p = existentes.find((e) => e.codigo_interno && normalizar(e.codigo_interno) === normalizar(v.codigo_interno))
    if (p) return { produto: p, motivo: 'mesmo código interno', confianca: 'alta' }
  }
  const k = chaveProduto(v)
  const exato = existentes.find((e) => chaveProduto(e) === k)
  if (exato) return { produto: exato, motivo: 'mesma descrição e marca', confianca: 'alta' }
  if (!v.marca) {
    const mesmos = existentes.filter((e) => normalizar(e.descricao) === normalizar(v.descricao))
    if (mesmos.length === 1) return { produto: mesmos[0]!, motivo: 'mesma descrição (marca não informada)', confianca: 'media' }
  }
  return null
}
