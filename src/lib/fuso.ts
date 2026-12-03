/**
 * Datas com fuso explícito. O banco guarda UTC; a tela mostra e edita no
 * fuso escolhido na cotação (não no fuso do computador de quem abre).
 */

function partes(data: Date, fuso: string) {
  const f = new Intl.DateTimeFormat('en-CA', {
    timeZone: fuso, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  })
  const p = Object.fromEntries(f.formatToParts(data).map((x) => [x.type, x.value]))
  return { ano: +p.year!, mes: +p.month!, dia: +p.day!, hora: +p.hour!, min: +p.minute!, seg: +p.second! }
}

/** Diferença (ms) entre o relógio do fuso e UTC naquele instante. */
function deslocamento(data: Date, fuso: string): number {
  const p = partes(data, fuso)
  return Date.UTC(p.ano, p.mes - 1, p.dia, p.hora, p.min, p.seg) - Math.floor(data.getTime() / 1000) * 1000
}

/** "2026-12-05T18:00" no fuso -> ISO UTC. */
export function localParaUtc(local: string, fuso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(local)
  if (!m) throw new Error('Data/hora inválida')
  const comoUtc = Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!, +m[4]!, +m[5]!)
  let t = comoUtc - deslocamento(new Date(comoUtc), fuso)
  // Segunda passada cobre mudança de horário de verão no meio do caminho.
  t = comoUtc - deslocamento(new Date(t), fuso)
  return new Date(t).toISOString()
}

/** ISO UTC -> "2026-12-05T18:00" no fuso (para <input type="datetime-local">). */
export function utcParaLocal(iso: string, fuso: string): string {
  const p = partes(new Date(iso), fuso)
  const d = (n: number) => String(n).padStart(2, '0')
  return `${p.ano}-${d(p.mes)}-${d(p.dia)}T${d(p.hora)}:${d(p.min)}`
}

/** "05/12/2026 18:00 (Brasília)" */
export function formatarNoFuso(iso: string | null | undefined, fuso: string): string {
  if (!iso) return '—'
  const txt = new Intl.DateTimeFormat('pt-BR', { timeZone: fuso, dateStyle: 'short', timeStyle: 'short' }).format(new Date(iso))
  const cidade = fuso.split('/')[1]?.replace('_', ' ') ?? fuso
  return `${txt} (${cidade === 'Sao Paulo' ? 'Brasília' : cidade})`
}

/** Data de hoje (AAAA-MM-DD) no fuso. */
export function hojeNoFuso(fuso: string, agora = new Date()): string {
  return utcParaLocal(agora.toISOString(), fuso).slice(0, 10)
}

/** "2026-12-05" -> "05/12/2026" sem passar por fuso (é uma data, não um instante). */
export function dataBr(d: string | null | undefined): string {
  if (!d) return '—'
  const [a, m, dia] = d.split('-')
  return `${dia}/${m}/${a}`
}
