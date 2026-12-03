import { strToU8, zipSync } from 'fflate'
import { gtinValido } from '../catalogo'
import { localParaUtc, utcParaLocal, formatarNoFuso, hojeNoFuso } from '../fuso'
import { lerBytesTabela } from './arquivo'
import { detectarSeparador, lerCsvTabela } from './csv'
import { corresponder, inteiroBr, pareceCabecalho, sugerirMapeamento, validarLinhas } from './mapeamento'
import { LIMITES_XLSX, lerXlsx } from './xlsx'

describe('CSV', () => {
  it('detecta separador e lê aspas, aspas duplas e quebra de linha', () => {
    const t = '﻿produto;quantidade\n"Arroz; tipo 1";10\r\n"Biscoito ""recheado""\nmorango";5\n\n'
    expect(detectarSeparador(t)).toBe(';')
    expect(lerCsvTabela(t)).toEqual([
      ['produto', 'quantidade'],
      ['Arroz; tipo 1', '10'],
      ['Biscoito "recheado"\nmorango', '5'],
    ])
  })
  it('aceita vírgula e tab', () => {
    expect(lerCsvTabela('a,b\n1,2')).toEqual([['a', 'b'], ['1', '2']])
    expect(lerCsvTabela('a\tb\n1\t2')).toEqual([['a', 'b'], ['1', '2']])
  })
  it('decodifica Windows-1252 quando não é UTF-8', () => {
    const bytes = new Uint8Array([0x46, 0x65, 0x69, 0x6a, 0xe3, 0x6f, 0x3b, 0x31]) // "Feijão;1" em 1252
    expect(lerBytesTabela(bytes)).toEqual([['Feijão', '1']])
  })
  it('recusa .xls antigo e binários', () => {
    expect(() => lerBytesTabela(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 1, 2]))).toThrow(/xls antigo/)
    expect(() => lerBytesTabela(new Uint8Array([0x41, 0x00, 0x42, 0x43]))).toThrow(/não reconhecido/)
  })
})

function montarXlsx(folha: string, compartilhadas?: string[]): Uint8Array {
  const arquivos: Record<string, Uint8Array> = {
    'xl/workbook.xml': strToU8('<workbook xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Plan1" sheetId="1" r:id="rId1"/></sheets></workbook>'),
    'xl/_rels/workbook.xml.rels': strToU8('<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>'),
    'xl/worksheets/sheet1.xml': strToU8(`<worksheet><sheetData>${folha}</sheetData></worksheet>`),
  }
  if (compartilhadas) {
    arquivos['xl/sharedStrings.xml'] = strToU8(`<sst>${compartilhadas.map((s) => `<si><t>${s}</t></si>`).join('')}</sst>`)
  }
  return zipSync(arquivos)
}

describe('Excel (.xlsx)', () => {
  it('lê textos compartilhados, números, células vazias e inlineStr', () => {
    const b = montarXlsx(
      '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="s"><v>1</v></c></row>' +
        '<row r="2"><c r="A2" t="inlineStr"><is><t>Arroz</t></is></c><c r="C2"><v>240</v></c></row>',
      ['produto', 'quantidade'],
    )
    expect(lerBytesTabela(b)).toEqual([['produto', '', 'quantidade'], ['Arroz', '', '240']])
  })
  it('recusa arquivo que descompacta além do limite (zip bomb)', () => {
    const enorme = '<row r="1"><c r="A1"><v>1</v></c></row>'.repeat(Math.ceil(LIMITES_XLSX.descompactadoBytes / 38) + 10)
    expect(() => lerXlsx(montarXlsx(enorme))).toThrow(/grande demais/)
  })
})

describe('mapeamento e validação', () => {
  it('sugere colunas pelo cabeçalho, sem acento e caixa', () => {
    const cab = ['Código', 'Descrição do produto', 'EAN', 'Qtde', 'Marca']
    expect(pareceCabecalho(cab)).toBe(true)
    expect(sugerirMapeamento(cab, ['descricao', 'marca', 'codigo_interno', 'gtin', 'quantidade'])).toEqual({
      codigo_interno: 0, descricao: 1, gtin: 2, quantidade: 3, marca: 4,
    })
  })
  it('números inteiros no formato brasileiro', () => {
    expect(inteiroBr('1.200')).toBe(1200)
    expect(inteiroBr('240')).toBe(240)
    expect(inteiroBr('12,0')).toBe(12)
    expect(inteiroBr('12,5')).toBeNull()
    expect(inteiroBr('1.5')).toBeNull()
    expect(inteiroBr('-3')).toBeNull()
  })
  it('aponta erro por linha e campo, sem consertar em silêncio', () => {
    const mapa = { descricao: 0, gtin: 1, unidade: 2, quantidade: 3, categoria: 4 }
    const r = validarLinhas(
      [
        ['Arroz 5 kg', '7891234567895', 'un', '240', 'Mercearia'],
        ['', '', '', '10', ''],
        ['Feijão', '7891234567890', 'caixote', '2,5', 'Inexistente'],
        ['arroz 5 KG', '', 'UN', '10', ''],
      ],
      mapa,
      { exigirQuantidade: true },
    )
    expect(r[0]!.erros).toEqual([])
    expect(r[0]!.valores).toMatchObject({ gtin: '7891234567895', quantidade: 240, categoria: 'mercearia' })
    expect(r[1]!.erros).toContain('Descrição obrigatória')
    expect(r[2]!.erros.join(' ')).toMatch(/EAN\/GTIN inválido/)
    expect(r[2]!.erros.join(' ')).toMatch(/Unidade "caixote"/)
    expect(r[2]!.erros.join(' ')).toMatch(/Quantidade inválida/)
    expect(r[2]!.alertas.join(' ')).toMatch(/Categoria "Inexistente"/)
    expect(r[3]!.repetidaDe).toBe(1)
  })
  it('corresponde a produto cadastrado por GTIN, código ou nome+marca', () => {
    const existentes = [
      { id: '1', descricao: 'Arroz 5 kg', marca: 'Marca X', codigo_interno: 'A1', gtin: '7891234567895' },
      { id: '2', descricao: 'Feijão 1 kg', marca: 'Marca Y', codigo_interno: null, gtin: null },
    ]
    const base = { marca: null, codigo_interno: null, gtin: null, categoria: 'outros', unidade: 'un', embalagem_padrao: null, quantidade: 1 }
    expect(corresponder({ ...base, descricao: 'Qualquer', gtin: '7891234567895' }, existentes)?.produto.id).toBe('1')
    expect(corresponder({ ...base, descricao: 'Qualquer', codigo_interno: 'a1' }, existentes)?.produto.id).toBe('1')
    expect(corresponder({ ...base, descricao: 'ARROZ 5 KG', marca: 'marca x' }, existentes)?.confianca).toBe('alta')
    expect(corresponder({ ...base, descricao: 'feijao 1 kg' }, existentes)?.confianca).toBe('media')
    expect(corresponder({ ...base, descricao: 'Açúcar' }, existentes)).toBeNull()
  })
})

describe('GTIN', () => {
  it('confere dígito verificador', () => {
    expect(gtinValido('7891234567895')).toBe(true)
    expect(gtinValido('7891234567890')).toBe(false)
    expect(gtinValido('96385074')).toBe(true) // EAN-8
    expect(gtinValido('036000291452')).toBe(true) // UPC-A
    expect(gtinValido('123')).toBe(false)
  })
})

describe('fuso horário', () => {
  it('converte hora local do fuso para UTC e volta', () => {
    expect(localParaUtc('2026-12-05T18:00', 'America/Sao_Paulo')).toBe('2026-12-05T21:00:00.000Z')
    expect(localParaUtc('2026-12-05T18:00', 'America/Manaus')).toBe('2026-12-05T22:00:00.000Z')
    expect(utcParaLocal('2026-12-05T21:00:00.000Z', 'America/Sao_Paulo')).toBe('2026-12-05T18:00')
    expect(formatarNoFuso('2026-12-05T21:00:00.000Z', 'America/Sao_Paulo')).toBe('05/12/2026, 18:00 (Brasília)')
  })
  it('"hoje" depende do fuso, não do computador', () => {
    const t = new Date('2026-12-06T01:30:00Z')
    expect(hojeNoFuso('America/Sao_Paulo', t)).toBe('2026-12-05')
    expect(hojeNoFuso('America/Noronha', t)).toBe('2026-12-05')
  })
})
