import { BarChart3, Lock, ShieldCheck, Users } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Aviso } from '../../components/ui'
import { LayoutPublico } from './LayoutPublico'

const beneficios = [
  { icone: BarChart3, titulo: 'Compare de verdade', texto: 'Preços normalizados por unidade, caixa ou fardo, lado a lado, com pedido mínimo e prazo de cada fornecedor.' },
  { icone: ShieldCheck, titulo: 'Menor custo viável', texto: 'Um motor matemático calcula a melhor divisão da compra respeitando mínimos, embalagens e estoque ofertado.' },
  { icone: Lock, titulo: 'Cotações privadas', texto: 'Você escolhe quem recebe cada cotação. Um vendedor nunca vê a proposta do concorrente.' },
  { icone: Users, titulo: 'Equipe e filiais', texto: 'Proprietário, compradores e financeiro com permissões por empresa e filial.' },
]

const planos = [
  { nome: 'Estabelecimento', preco: 'R$ 49,90', periodo: '/mês', itens: ['Cotações e comparativo', 'Motor de otimização', 'Equipe e filiais'] },
  { nome: 'Representante básico', preco: 'R$ 9,90', periodo: '/mês', itens: ['Receber e responder cotações', 'Histórico', 'Perfil profissional'] },
  { nome: 'Representante premium', preco: 'R$ 19,90', periodo: '/mês', itens: ['Tudo do básico', 'Importação de tabelas', 'Relatórios'] },
]

export function Landing() {
  return (
    <LayoutPublico>
      <section className="hero">
        <div>
          <p className="fraco" style={{ fontWeight: 600, letterSpacing: '.08em', textTransform: 'uppercase', fontSize: '.8rem' }}>
            Conecta Comercial
          </p>
          <h1>Compre melhor. Venda mais. Conecte negócios.</h1>
          <p className="lead">
            Cotações privadas entre supermercados e seus fornecedores habituais, com comparativo claro e cálculo da
            compra de menor custo que respeita pedido mínimo, embalagem e prazo.
          </p>
          <div className="linha" style={{ marginTop: '1.5rem' }}>
            <Link to="/cadastrar" className="btn">Criar conta grátis</Link>
            <Link to="/entrar" className="btn btn-sec">Já tenho conta</Link>
          </div>
        </div>
        <div className="cartao" aria-label="Como funciona">
          <h2>Como funciona</h2>
          <ol className="passos">
            <li>Cadastre sua empresa e importe sua lista de produtos.</li>
            <li>Escolha os vendedores que vão receber a cotação.</li>
            <li>Os representantes respondem pelo celular.</li>
            <li>Compare, simule a melhor divisão e negocie.</li>
            <li>Confirme os pedidos — cada fornecedor recebe só o seu.</li>
          </ol>
        </div>
      </section>

      <Aviso tipo="info">
        <strong>Em fase de piloto.</strong> Já funcionam: cadastro e login seguro (com verificação em duas etapas), empresas,
        filiais e equipe, catálogo e carteira privada, cotações, resposta do vendedor pelo celular, mapa de compras com
        motor de otimização e pedidos. Ainda pendentes: verificação oficial de CNPJ e envio automático de e-mails.
      </Aviso>

      <section className="secao" aria-labelledby="beneficios">
        <h2 id="beneficios">Benefícios</h2>
        <div className="grade-cartoes">
          {beneficios.map(({ icone: Icone, titulo, texto }) => (
            <div className="cartao" key={titulo}>
              <Icone size={24} color="var(--destaque)" aria-hidden="true" />
              <h3 style={{ marginTop: '.75rem' }}>{titulo}</h3>
              <p className="fraco" style={{ margin: 0 }}>{texto}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="secao" aria-labelledby="planos">
        <h2 id="planos">Planos</h2>
        <p className="fraco">Valores em validação durante o piloto; podem mudar antes do lançamento.</p>
        <div className="grade-cartoes">
          {planos.map((p) => (
            <div className="cartao" key={p.nome}>
              <h3>{p.nome}</h3>
              <p><span className="preco">{p.preco}</span><span className="fraco">{p.periodo}</span></p>
              <ul style={{ paddingLeft: '1.1rem', margin: 0 }}>
                {p.itens.map((i) => <li key={i}>{i}</li>)}
              </ul>
            </div>
          ))}
          <div className="cartao">
            <h3>Distribuidor e indústria</h3>
            <p className="fraco" style={{ margin: 0 }}>Valor a definir conforme usuários, volume e integrações.</p>
          </div>
        </div>
      </section>

      <section className="secao" aria-labelledby="demo">
        <h2 id="demo">Demonstração</h2>
        <p className="fraco">
          Veja o mapa de compras e o simulador de estratégias com dados fictícios (10 vendedores e 50 produtos).
          Não precisa de conta e nada gera pedido.
        </p>
        <Link to="/demo" className="btn btn-sec">Abrir demonstração</Link>
      </section>

      <section className="secao" aria-labelledby="contato">
        <h2 id="contato">Contato</h2>
        <p className="fraco">O canal oficial de contato e de privacidade será publicado antes do início do piloto.</p>
      </section>
    </LayoutPublico>
  )
}
