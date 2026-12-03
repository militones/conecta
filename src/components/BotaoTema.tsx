import { Moon, Sun } from 'lucide-react'
import { useState } from 'react'
import { aplicarTema, temaInicial, type Tema } from './tema'

export function BotaoTema({ className = 'btn btn-icone' }: { className?: string }) {
  const [tema, setTema] = useState<Tema>(temaInicial)
  const proximo: Tema = tema === 'escuro' ? 'claro' : 'escuro'
  return (
    <button
      type="button"
      className={className}
      onClick={() => {
        aplicarTema(proximo)
        setTema(proximo)
      }}
      aria-label={`Mudar para modo ${proximo}`}
      title={`Modo ${proximo}`}
    >
      {tema === 'escuro' ? <Sun size={18} aria-hidden="true" /> : <Moon size={18} aria-hidden="true" />}
    </button>
  )
}
