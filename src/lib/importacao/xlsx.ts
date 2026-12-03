import { unzipSync } from 'fflate'

/** Limites contra arquivos maliciosos ("zip bomb") e planilhas gigantes. */
export const LIMITES_XLSX = { descompactadoBytes: 40 * 1024 * 1024, linhas: 5000, colunas: 60 }

function texto(el: Element | null | undefined): string {
  return el?.textContent ?? ''
}

/** "C12" -> índice de coluna 2 (0 = A). */
export function indiceColuna(ref: string): number {
  const letras = /^[A-Z]+/.exec(ref)?.[0] ?? 'A'
  let n = 0
  for (const ch of letras) n = n * 26 + (ch.charCodeAt(0) - 64)
  return n - 1
}

/**
 * Lê a PRIMEIRA planilha de um .xlsx (Office Open XML) como matriz de textos.
 * Fórmulas não são executadas: usa só o valor salvo no arquivo.
 */
export function lerXlsx(bytes: Uint8Array): string[][] {
  let total = 0
  const arquivos = unzipSync(bytes, {
    filter: (f) => {
      total += f.originalSize
      if (total > LIMITES_XLSX.descompactadoBytes) throw new Error('Planilha grande demais depois de descompactada.')
      return f.name === 'xl/workbook.xml' || f.name === 'xl/sharedStrings.xml' || f.name === 'xl/_rels/workbook.xml.rels' || /^xl\/worksheets\/sheet\d+\.xml$/.test(f.name)
    },
  })
  const dec = new TextDecoder('utf-8')
  const xml = (nome: string) => {
    const b = arquivos[nome]
    return b ? new DOMParser().parseFromString(dec.decode(b), 'application/xml') : null
  }

  // Descobre o arquivo da primeira planilha pela ordem do workbook.
  let caminho = 'xl/worksheets/sheet1.xml'
  const wb = xml('xl/workbook.xml')
  const rels = xml('xl/_rels/workbook.xml.rels')
  const primeira = wb?.getElementsByTagName('sheet')[0]
  const rid = primeira?.getAttribute('r:id') ?? primeira?.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id')
  if (rid && rels) {
    for (const r of Array.from(rels.getElementsByTagName('Relationship'))) {
      if (r.getAttribute('Id') === rid) {
        const alvo = (r.getAttribute('Target') ?? '').replace(/^\/?xl\//, '').replace(/^\//, '')
        caminho = `xl/${alvo}`
      }
    }
  }
  const folha = xml(caminho)
  if (!folha) throw new Error('Não encontrei a planilha dentro do arquivo.')

  const compartilhadas: string[] = []
  const ss = xml('xl/sharedStrings.xml')
  if (ss) {
    for (const si of Array.from(ss.getElementsByTagName('si'))) {
      compartilhadas.push(Array.from(si.getElementsByTagName('t')).map((t) => t.textContent ?? '').join(''))
    }
  }

  const linhas: string[][] = []
  for (const row of Array.from(folha.getElementsByTagName('row'))) {
    if (linhas.length >= LIMITES_XLSX.linhas) throw new Error(`A planilha tem mais de ${LIMITES_XLSX.linhas} linhas. Divida em arquivos menores.`)
    const linha: string[] = []
    let proxima = 0
    for (const c of Array.from(row.getElementsByTagName('c'))) {
      const ref = c.getAttribute('r')
      const col = ref ? indiceColuna(ref) : proxima
      proxima = col + 1
      if (col >= LIMITES_XLSX.colunas) continue
      const tipo = c.getAttribute('t')
      let valor: string
      if (tipo === 's') valor = compartilhadas[Number(texto(c.getElementsByTagName('v')[0]))] ?? ''
      else if (tipo === 'inlineStr') valor = Array.from(c.getElementsByTagName('t')).map((t) => t.textContent ?? '').join('')
      else if (tipo === 'b') valor = texto(c.getElementsByTagName('v')[0]) === '1' ? 'VERDADEIRO' : 'FALSO'
      else valor = texto(c.getElementsByTagName('v')[0])
      while (linha.length < col) linha.push('')
      linha[col] = valor.trim()
    }
    if (linha.some((v) => v !== '')) linhas.push(linha)
  }
  return linhas
}
