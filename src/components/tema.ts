export type Tema = 'claro' | 'escuro'
const CHAVE = 'conecta.tema'

export function temaInicial(): Tema {
  const salvo = localStorage.getItem(CHAVE)
  if (salvo === 'claro' || salvo === 'escuro') return salvo
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'escuro' : 'claro'
}

export function aplicarTema(t: Tema) {
  document.documentElement.dataset.tema = t
  localStorage.setItem(CHAVE, t)
}
