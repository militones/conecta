import { celulaCsv } from './formatos'

describe('exportação CSV', () => {
  it('neutraliza fórmulas (CSV injection)', () => {
    expect(celulaCsv('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`)
    expect(celulaCsv('+1')).toBe("'+1")
    expect(celulaCsv('@soma')).toBe("'@soma")
  })
  it('escapa separador e aspas', () => {
    expect(celulaCsv('a;b')).toBe('"a;b"')
    expect(celulaCsv('Arroz 5 kg')).toBe('Arroz 5 kg')
    expect(celulaCsv(12)).toBe('12')
  })
})
