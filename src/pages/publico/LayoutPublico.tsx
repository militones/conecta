import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { BotaoTema } from '../../components/BotaoTema'
import { Logo } from '../../components/ui'

const ANO = new Date().getFullYear()

export function LayoutPublico({ children, mostrarAcoes = true }: { children: ReactNode; mostrarAcoes?: boolean }) {
  return (
    <>
      <a href="#conteudo" className="pular-conteudo">Pular para o conteúdo</a>
      <header className="publico-topo">
        <Link to="/" aria-label="Conecta — página inicial" style={{ color: 'inherit', textDecoration: 'none' }}>
          <Logo />
        </Link>
        <nav aria-label="Acesso">
          <BotaoTema />
          {mostrarAcoes && (
            <>
              <Link to="/entrar" className="btn btn-sec">Entrar</Link>
              <Link to="/cadastrar" className="btn">Criar conta</Link>
            </>
          )}
        </nav>
      </header>
      <main id="conteudo" className="publico-main">{children}</main>
      <footer className="publico-rodape">
        <div className="interno">
          <span>© {ANO} Conecta Comercial</span>
          <span className="linha">
            <Link to="/termos">Termos de uso</Link>
            <Link to="/privacidade">Privacidade</Link>
          </span>
        </div>
      </footer>
    </>
  )
}
