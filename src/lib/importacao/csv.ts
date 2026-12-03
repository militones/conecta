/**
 * Leitor de CSV tolerante: detecta separador (; , ou tab), aceita aspas,
 * aspas duplicadas, quebras de linha dentro de aspas e BOM.
 */
export function detectarSeparador(texto: string): string {
  const amostra = texto.split(/\r?\n/).slice(0, 5).join('\n')
  const conta = (s: string) => {
    let n = 0
    let dentro = false
    for (const ch of amostra) {
      if (ch === '"') dentro = !dentro
      else if (!dentro && ch === s) n++
    }
    return n
  }
  const opcoes = [';', ',', '\t']
  return opcoes.reduce((melhor, s) => (conta(s) > conta(melhor) ? s : melhor), ';')
}

export function lerCsvTabela(texto: string, separador = detectarSeparador(texto)): string[][] {
  const t = texto.replace(/^﻿/, '')
  const linhas: string[][] = []
  let linha: string[] = []
  let campo = ''
  let dentro = false
  for (let i = 0; i < t.length; i++) {
    const ch = t[i]!
    if (dentro) {
      if (ch === '"') {
        if (t[i + 1] === '"') {
          campo += '"'
          i++
        } else dentro = false
      } else campo += ch
    } else if (ch === '"' && campo === '') dentro = true
    else if (ch === separador) {
      linha.push(campo)
      campo = ''
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && t[i + 1] === '\n') i++
      linha.push(campo)
      linhas.push(linha)
      linha = []
      campo = ''
    } else campo += ch
  }
  if (campo !== '' || linha.length) {
    linha.push(campo)
    linhas.push(linha)
  }
  return linhas.map((l) => l.map((c) => c.trim())).filter((l) => l.some((c) => c !== ''))
}
