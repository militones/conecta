import { Building2, ChevronsLeft, ChevronsRight, ClipboardList, Grid3x3, LayoutDashboard, LogOut, Package, Truck, UserCog, Users } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { NavLink, useNavigate } from 'react-router-dom'
import { sair, useAuth } from '../auth/AuthProvider'
import { Avisos } from './Avisos'
import { BotaoTema } from './BotaoTema'
import { Logo } from './ui'

const itens = [
  { para: '/app', rotulo: 'Painel', icone: LayoutDashboard, fim: true, inferior: true },
  { para: '/app/cotacoes', rotulo: 'Cotações', icone: ClipboardList, inferior: true },
  { para: '/app/produtos', rotulo: 'Produtos', icone: Package, inferior: true },
  { para: '/app/fornecedores', rotulo: 'Fornecedores', icone: Truck, inferior: true },
  { para: '/app/mapa-demo', rotulo: 'Mapa (demo)', icone: Grid3x3, inferior: false },
  { para: '/app/empresa', rotulo: 'Empresa', icone: Building2, inferior: false },
  { para: '/app/equipe', rotulo: 'Equipe', icone: Users, inferior: false },
  { para: '/app/conta', rotulo: 'Minha conta', icone: UserCog, inferior: true },
]
const CHAVE_RECOLHIDO = 'conecta.menuRecolhido'

export function AppShell({ children }: { children: ReactNode }) {
  const { empresas, empresaAtual, trocarEmpresa, perfil } = useAuth()
  const navegar = useNavigate()
  const [recolhido, setRecolhido] = useState(() => localStorage.getItem(CHAVE_RECOLHIDO) === '1')

  function alternar() {
    setRecolhido((r) => {
      localStorage.setItem(CHAVE_RECOLHIDO, r ? '0' : '1')
      return !r
    })
  }
  async function fazerLogout() {
    await sair()
    navegar('/entrar', { replace: true })
  }

  return (
    <div className={`app${recolhido ? ' recolhido' : ''}`}>
      <a href="#conteudo" className="pular-conteudo">Pular para o conteúdo</a>
      <aside className="lateral" aria-label="Menu principal">
        <div className="marca"><Logo tamanho={30} /></div>
        <nav>
          {itens.map(({ para, rotulo, icone: Icone, fim }) => (
            <NavLink key={para} to={para} end={fim} title={recolhido ? rotulo : undefined}>
              <Icone size={20} aria-hidden="true" />
              <span className="rotulo-nav">{rotulo}</span>
            </NavLink>
          ))}
        </nav>
        <div className="rodape-lateral">
          <button className="item" onClick={alternar} aria-label={recolhido ? 'Expandir menu' : 'Recolher menu'} aria-expanded={!recolhido}>
            {recolhido ? <ChevronsRight size={20} aria-hidden="true" /> : <ChevronsLeft size={20} aria-hidden="true" />}
            <span className="rotulo-nav">Recolher menu</span>
          </button>
          <button className="item" onClick={() => void fazerLogout()} title={recolhido ? 'Sair' : undefined}>
            <LogOut size={20} aria-hidden="true" />
            <span className="rotulo-nav">Sair</span>
          </button>
        </div>
      </aside>

      <div className="conteudo">
        <header className="barra-topo">
          <div className="contexto">
            {empresas.length > 0 ? (
              <>
                <label htmlFor="empresa-atual" className="sr-only">Empresa em uso</label>
                <select id="empresa-atual" value={empresaAtual?.id ?? ''} onChange={(e) => trocarEmpresa(e.target.value)}>
                  {empresas.map((e) => (
                    <option key={e.id} value={e.id}>{e.nome_fantasia || e.razao_social}</option>
                  ))}
                </select>
              </>
            ) : (
              <span className="fraco">Nenhuma empresa</span>
            )}
          </div>
          <div className="direita">
            <span className="fraco pequeno esconder-celular">{perfil?.nome}</span>
            <Avisos />
            <BotaoTema />
          </div>
        </header>
        <main id="conteudo" className="pagina">{children}</main>
      </div>

      <nav className="nav-inferior" aria-label="Menu principal">
        {itens.filter((i) => i.inferior).map(({ para, rotulo, icone: Icone, fim }) => (
          <NavLink key={para} to={para} end={fim}>
            <Icone size={22} aria-hidden="true" />
            <span>{rotulo}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  )
}
