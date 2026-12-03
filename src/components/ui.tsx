import { AlertCircle, CheckCircle2, Eye, EyeOff, Info, Loader2, TriangleAlert } from 'lucide-react'
import { useId, useState, type InputHTMLAttributes, type ReactNode } from 'react'

export function Logo({ tamanho = 32, mostrarTexto = true }: { tamanho?: number; mostrarTexto?: boolean }) {
  return (
    <span className="linha" style={{ gap: 10 }}>
      <svg width={tamanho} height={tamanho} viewBox="0 0 32 32" aria-hidden="true">
        <rect x="0.5" y="0.5" width="31" height="31" rx="7.5" fill="#0B132B" stroke="rgb(255 255 255 / 0.18)" />
        <path d="M10 20 L16 12 L22 20" fill="none" stroke="#2563EB" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="10" cy="20" r="3.2" fill="#2563EB" />
        <circle cx="22" cy="20" r="3.2" fill="#10B981" />
        <circle cx="16" cy="12" r="3.2" fill="#FFFFFF" />
      </svg>
      {mostrarTexto && (
        <span className="marca-texto" style={{ fontWeight: 800, fontSize: tamanho * 0.62, letterSpacing: '-0.02em' }}>
          conecta<span style={{ color: '#10B981' }}>.</span>
        </span>
      )}
    </span>
  )
}

type TipoAviso = 'erro' | 'sucesso' | 'alerta' | 'info'
const icones = { erro: AlertCircle, sucesso: CheckCircle2, alerta: TriangleAlert, info: Info }

/** Aviso com cor + ícone + texto (nunca só cor). */
export function Aviso({ tipo, children }: { tipo: TipoAviso; children: ReactNode }) {
  const Icone = icones[tipo]
  return (
    <div className={`aviso aviso-${tipo}`} role={tipo === 'erro' ? 'alert' : 'status'}>
      <Icone size={18} aria-hidden="true" />
      <div>{children}</div>
    </div>
  )
}

type CampoProps = InputHTMLAttributes<HTMLInputElement> & { rotulo: string; erro?: string; ajuda?: ReactNode }

export function Campo({ rotulo, erro, ajuda, id, ...resto }: CampoProps) {
  const auto = useId()
  const cid = id ?? auto
  return (
    <div className="campo">
      <label htmlFor={cid}>{rotulo}</label>
      <input
        id={cid}
        aria-invalid={erro ? true : undefined}
        aria-describedby={[erro && `${cid}-erro`, ajuda && `${cid}-ajuda`].filter(Boolean).join(' ') || undefined}
        {...resto}
      />
      {ajuda && <span id={`${cid}-ajuda`} className="ajuda">{ajuda}</span>}
      {erro && <span id={`${cid}-erro`} className="erro-campo"><AlertCircle size={14} aria-hidden="true" />{erro}</span>}
    </div>
  )
}

/** Campo de senha com botão de olho (oculto por padrão). */
export function CampoSenha({ rotulo, erro, ajuda, id, ...resto }: CampoProps) {
  const auto = useId()
  const cid = id ?? auto
  const [visivel, setVisivel] = useState(false)
  return (
    <div className="campo">
      <label htmlFor={cid}>{rotulo}</label>
      <div className="senha">
        <input
          id={cid}
          type={visivel ? 'text' : 'password'}
          aria-invalid={erro ? true : undefined}
          aria-describedby={[erro && `${cid}-erro`, ajuda && `${cid}-ajuda`].filter(Boolean).join(' ') || undefined}
          {...resto}
        />
        <button
          type="button"
          onClick={() => setVisivel((v) => !v)}
          aria-label={visivel ? 'Ocultar senha' : 'Mostrar senha'}
          aria-pressed={visivel}
        >
          {visivel ? <EyeOff size={20} aria-hidden="true" /> : <Eye size={20} aria-hidden="true" />}
        </button>
      </div>
      {ajuda && <span id={`${cid}-ajuda`} className="ajuda">{ajuda}</span>}
      {erro && <span id={`${cid}-erro`} className="erro-campo"><AlertCircle size={14} aria-hidden="true" />{erro}</span>}
    </div>
  )
}

export function Carregando({ texto = 'Carregando…' }: { texto?: string }) {
  return (
    <div className="carregando" role="status">
      <Loader2 className="girando" size={28} aria-hidden="true" />
      <span>{texto}</span>
    </div>
  )
}
