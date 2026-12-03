import { Aviso } from '../../components/ui'
import { VERSAO_TERMOS } from '../../lib/validacao'
import { LayoutPublico } from './LayoutPublico'

const rascunho = (
  <Aviso tipo="alerta">
    <strong>Rascunho ({VERSAO_TERMOS}).</strong> Este texto é provisório para a fase de desenvolvimento e precisa de
    revisão jurídica antes do uso com clientes reais.
  </Aviso>
)

export function Termos() {
  return (
    <LayoutPublico>
      <article className="documento">
        <h1>Termos de uso</h1>
        {rascunho}
        <h2>1. O que é a plataforma</h2>
        <p>A Conecta é uma ferramenta para organizar cotações privadas entre compradores e fornecedores, comparar propostas e preparar pedidos. Ela não substitui o ERP, não emite nota fiscal e não intermedeia o pagamento das mercadorias.</p>
        <h2>2. Conta e acesso</h2>
        <p>Você é responsável pela veracidade dos dados informados e pela guarda da sua senha. Recomendamos ativar a verificação em duas etapas.</p>
        <h2>3. Decisões comerciais</h2>
        <p>A plataforma calcula, compara e orienta; a decisão de compra e a confirmação de pedidos são sempre do usuário autorizado.</p>
        <h2>4. Sigilo das propostas</h2>
        <p>Propostas são visíveis apenas para quem enviou e para o comprador que as solicitou. Fornecedores não têm acesso a propostas de concorrentes.</p>
        <h2>5. Alterações</h2>
        <p>Mudanças nestes termos serão comunicadas e registradas com nova versão.</p>
      </article>
    </LayoutPublico>
  )
}

export function Privacidade() {
  return (
    <LayoutPublico>
      <article className="documento">
        <h1>Política de privacidade</h1>
        {rascunho}
        <h2>Dados que coletamos</h2>
        <p>Nome, e-mail, telefone (opcional), cidade/UF, perfil profissional e dados da empresa (CNPJ, razão social, endereço). CPF só será pedido quando for indispensável.</p>
        <h2>Para que usamos</h2>
        <p>Para criar e proteger sua conta, permitir o trabalho em equipe dentro da sua empresa e operar cotações e pedidos que você iniciar.</p>
        <h2>Compartilhamento</h2>
        <p>Não vendemos dados. Dados de cotações são compartilhados apenas com os destinatários que você escolher. Usamos provedores de infraestrutura (banco de dados e hospedagem) sob contrato.</p>
        <h2>Seus direitos (LGPD)</h2>
        <p>Você pode pedir acesso, correção, portabilidade e exclusão dos seus dados, observadas as obrigações legais de guarda de registros comerciais. O canal oficial de privacidade será publicado antes do piloto.</p>
        <h2>Segurança</h2>
        <p>Senhas são armazenadas com hash pelo provedor de autenticação, o acesso aos dados é controlado no servidor por empresa e papel, e alterações relevantes ficam registradas em auditoria.</p>
      </article>
    </LayoutPublico>
  )
}
