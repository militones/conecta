import { Building2, ShieldCheck, Users } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useAuth } from '../../auth/AuthProvider'
import { Aviso } from '../../components/ui'
import { supabase } from '../../lib/supabase'
import { rotuloPapel } from '../../lib/validacao'

export function Painel() {
  const { perfil, empresaAtual, papeisAtuais } = useAuth()
  const aviso = (useLocation().state as { aviso?: string } | null)?.aviso
  const [temMfa, setTemMfa] = useState<boolean | null>(null)

  useEffect(() => {
    supabase.auth.mfa.listFactors().then(({ data }) => setTemMfa(Boolean(data?.totp.some((f) => f.status === 'verified'))))
  }, [])

  return (
    <>
      <div className="pagina-cab">
        <div>
          <h1>Olá, {perfil?.nome?.split(' ')[0] ?? 'bem-vindo'}</h1>
          <p className="fraco" style={{ margin: 0 }}>
            {empresaAtual
              ? <>Você está em <strong>{empresaAtual.nome_fantasia || empresaAtual.razao_social}</strong> como {papeisAtuais.map(rotuloPapel).join(', ')}.</>
              : 'Comece cadastrando a sua empresa.'}
          </p>
        </div>
      </div>

      {aviso && <Aviso tipo="sucesso">{aviso}</Aviso>}
      {temMfa === false && (
        <Aviso tipo="alerta">
          Sua conta ainda não tem verificação em duas etapas. <Link to="/app/conta">Ativar agora</Link> protege suas
          cotações e pedidos mesmo se sua senha vazar.
        </Aviso>
      )}

      {!empresaAtual ? (
        <div className="cartao">
          <h2>Primeiros passos</h2>
          <ol className="passos" style={{ marginBottom: '1rem' }}>
            <li>Cadastre sua empresa (CNPJ, razão social, cidade).</li>
            <li>Adicione filiais, se tiver mais de uma loja.</li>
            <li>Convide sua equipe: compradores, gestores e financeiro.</li>
          </ol>
          <Link to="/app/empresa/nova" className="btn">Cadastrar empresa</Link>
          <p className="fraco pequeno" style={{ marginTop: '1rem', marginBottom: 0 }}>
            Foi convidado por alguém? Abra o link do convite que você recebeu.
          </p>
        </div>
      ) : (
        <div className="grade-cartoes">
          <Link to="/app/empresa" className="cartao" style={{ color: 'inherit', textDecoration: 'none' }}>
            <Building2 color="var(--destaque)" aria-hidden="true" />
            <h3 style={{ marginTop: '.5rem' }}>Empresa e filiais</h3>
            <p className="fraco" style={{ margin: 0 }}>Dados cadastrais e lojas.</p>
          </Link>
          <Link to="/app/equipe" className="cartao" style={{ color: 'inherit', textDecoration: 'none' }}>
            <Users color="var(--destaque)" aria-hidden="true" />
            <h3 style={{ marginTop: '.5rem' }}>Equipe</h3>
            <p className="fraco" style={{ margin: 0 }}>Pessoas, papéis e convites.</p>
          </Link>
          <Link to="/app/conta" className="cartao" style={{ color: 'inherit', textDecoration: 'none' }}>
            <ShieldCheck color="var(--destaque)" aria-hidden="true" />
            <h3 style={{ marginTop: '.5rem' }}>Segurança</h3>
            <p className="fraco" style={{ margin: 0 }}>Senha, duas etapas e sessões.</p>
          </Link>
        </div>
      )}

      <div className="cartao" style={{ marginTop: '1rem' }}>
        <h2>O que vem a seguir</h2>
        <p className="fraco" style={{ margin: 0 }}>
          Cotações, mapa de compras com pedido mínimo e o motor de otimização estão em desenvolvimento e aparecerão no
          menu quando estiverem prontos e testados.
        </p>
      </div>
    </>
  )
}
