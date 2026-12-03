import { lerCsvTabela } from './csv'
import { lerXlsx } from './xlsx'

export const TAMANHO_MAXIMO = 5 * 1024 * 1024

/**
 * Lê um arquivo de planilha escolhido pelo usuário, SÓ no navegador.
 * O tipo é decidido pelo conteúdo real (assinatura), não pela extensão.
 */
export async function lerArquivoTabela(arquivo: File): Promise<string[][]> {
  if (arquivo.size === 0) throw new Error('O arquivo está vazio.')
  if (arquivo.size > TAMANHO_MAXIMO) throw new Error('Arquivo maior que 5 MB. Divida em partes menores.')
  const bytes = new Uint8Array(await arquivo.arrayBuffer())
  return lerBytesTabela(bytes)
}

export function lerBytesTabela(bytes: Uint8Array): string[][] {
  const assinatura = Array.from(bytes.slice(0, 4))
  // PK\x03\x04 = zip (xlsx)
  if (assinatura[0] === 0x50 && assinatura[1] === 0x4b && assinatura[2] === 0x03 && assinatura[3] === 0x04) {
    return lerXlsx(bytes)
  }
  // D0 CF 11 E0 = Excel antigo (.xls)
  if (assinatura[0] === 0xd0 && assinatura[1] === 0xcf && assinatura[2] === 0x11 && assinatura[3] === 0xe0) {
    throw new Error('Formato .xls antigo não é aceito. No Excel, use "Salvar como" > .xlsx ou CSV.')
  }
  // Texto: recusa binários (caractere nulo) e tenta UTF-8, senão Windows-1252.
  if (bytes.slice(0, 4096).includes(0)) throw new Error('Arquivo não reconhecido. Envie CSV ou Excel (.xlsx).')
  let texto: string
  try {
    texto = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    texto = new TextDecoder('windows-1252').decode(bytes)
  }
  const linhas = lerCsvTabela(texto)
  if (linhas.length > 5000) throw new Error('O arquivo tem mais de 5000 linhas. Divida em arquivos menores.')
  return linhas
}
