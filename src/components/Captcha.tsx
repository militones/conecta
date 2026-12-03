import { useEffect, useRef } from 'react'

/**
 * Cloudflare Turnstile ("Não sou um robô"). A validação é feita no SERVIDOR
 * pelo Supabase Auth (Authentication > Attack Protection > CAPTCHA).
 * Se VITE_TURNSTILE_SITE_KEY não estiver configurada, o componente não aparece.
 */
const SITE_KEY = String(import.meta.env.VITE_TURNSTILE_SITE_KEY ?? '').trim()
export const captchaAtivo = SITE_KEY.length > 0

type Turnstile = {
  render: (el: HTMLElement, opts: Record<string, unknown>) => string
  reset: (id: string) => void
  remove: (id: string) => void
}
declare global {
  interface Window { turnstile?: Turnstile }
}

let carregamento: Promise<void> | null = null
function carregarScript(): Promise<void> {
  carregamento ??= new Promise((ok, falha) => {
    const s = document.createElement('script')
    s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
    s.async = true
    s.onload = () => ok()
    s.onerror = () => falha(new Error('Falha ao carregar a verificação anti-robô'))
    document.head.appendChild(s)
  })
  return carregamento
}

export function Captcha({ onToken, chaveReset }: { onToken: (t: string | null) => void; chaveReset?: number }) {
  const ref = useRef<HTMLDivElement>(null)
  const idWidget = useRef<string | null>(null)
  const callback = useRef(onToken)
  useEffect(() => {
    callback.current = onToken
  }, [onToken])

  useEffect(() => {
    if (!captchaAtivo) return
    let cancelado = false
    carregarScript()
      .then(() => {
        if (cancelado || !ref.current || !window.turnstile) return
        idWidget.current = window.turnstile.render(ref.current, {
          sitekey: SITE_KEY,
          language: 'pt-br',
          theme: document.documentElement.dataset.tema === 'escuro' ? 'dark' : 'light',
          callback: (t: string) => callback.current(t),
          'expired-callback': () => callback.current(null),
          'error-callback': () => callback.current(null),
        })
      })
      .catch(() => callback.current(null))
    return () => {
      cancelado = true
      if (idWidget.current && window.turnstile) window.turnstile.remove(idWidget.current)
      idWidget.current = null
    }
  }, [])

  // Token do Turnstile é de uso único: renova após cada tentativa.
  useEffect(() => {
    if (chaveReset && idWidget.current && window.turnstile) {
      window.turnstile.reset(idWidget.current)
      callback.current(null)
    }
  }, [chaveReset])

  if (!captchaAtivo) return null
  return <div className="campo"><div ref={ref} /></div>
}
