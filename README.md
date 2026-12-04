# Conecta Comercial

Cotações privadas, comparativo e compra de menor custo para supermercados e fornecedores.
Site: https://militones.github.io/conecta/

**Arquitetura atual:** React + TypeScript (Vite) publicado no GitHub Pages; Supabase (PostgreSQL, Auth, RLS)
como backend. Regras de permissão rodam **no banco** (RLS + funções), nunca só no navegador.

## Situação — Etapa 1 (Fundação)

| Item | Situação |
|---|---|
| Identidade visual, modo claro/escuro, menu lateral recolhível, menu inferior no celular | Implementado |
| Landing (benefícios, planos em validação, termos e privacidade em **rascunho**) | Implementado |
| Cadastro com aceite de termos, confirmação de e-mail, login, recuperação de senha | Implementado |
| Botão de olho em todos os campos de senha (oculto por padrão) | Implementado e testado (unitário) |
| CAPTCHA (Cloudflare Turnstile) validado no servidor pelo Supabase | Implementado — **ativa quando as chaves forem configuradas** |
| Verificação em duas etapas (TOTP) e exigência de MFA no banco (`aal2`) | Implementado |
| Sair dos outros dispositivos / de todos | Implementado |
| Empresas, filiais, papéis (proprietário, comprador, gestor, representante, financeiro) | Implementado |
| Convites de equipe por link expirável (7 dias), de uso único, preso ao e-mail | Implementado |
| Auditoria de alterações em empresas, filiais, equipe e convites | Implementado |
| Testes de acesso cruzado entre empresas (RLS) | Script em `supabase/tests/` — rodar no Supabase |
| Consulta oficial de CNPJ | **Pendente** (precisa de fonte autorizada) |
| Envio de e-mails em volume (SMTP próprio) | **Pendente** (configuração no Supabase) |
| Cotações reais, convites a vendedores, pedidos | Próximas etapas |

## Situação — Etapa 2 (Motor + mapa de compras com dados fictícios)

| Item | Estado |
|---|---|
| Motor de otimização exato (HiGHS/WASM em Web Worker): menores preços, otimizada, dentro do prazo, menos fornecedores, compra integral | Implementado |
| Embalagem inteira, estoque, demanda exata, pedido mínimo, frete fixo, liberação de mínimo com validade | Implementado |
| Status honestos: ótimo comprovado / viável sem prova / inviável comprovado / indeterminado / erro / cancelado | Implementado |
| Validação independente em centavos de toda solução antes de poder aplicar | Implementado |
| Testes: casos A–G da especificação + 150 instâncias contra força bruta + dados da demo | Implementado (`npm test`) |
| Mapa de compras (cabeçalho e 1ª coluna fixos, menor preço, seleção, painel de detalhe, rodapé por fornecedor, resumo fixo) | Implementado |
| "Preciso receber até" opcional (só sinaliza e recalcula; mantém a seleção) | Implementado |
| Simulador com "Aplicar ao mapa" (nunca cria pedido); economia só contra compra integral viável | Implementado |
| Exportar seleção em CSV (protegido contra injeção de fórmula) | Implementado |
| Demonstração pública em `/#/demo` e no app em "Mapa (demo)" — **dados fictícios** | Implementado |

## Situação — Etapa 3 (Cotação real: produtos, carteira, importação, três datas)

| Item | Estado |
|---|---|
| Catálogo privado de produtos (descrição, marca, código, EAN/GTIN validado, categoria, unidade, embalagem de referência) | Implementado |
| Duplicidade bloqueada no banco (mesmo EAN, mesmo código, mesma descrição + marca) | Implementado |
| Carteira privada de fornecedores (representante, contato, categorias, marcas, mínimo, entrega, pagamento, favoritos) | Implementado — visível só a proprietário e compradores |
| Importação CSV/Excel (.xlsx) e "colar do Excel": prévia, mapeamento de colunas, erro por linha, correção na tabela, rascunho preservado | Implementado (lido só no navegador; 5 MB / 2.000 linhas; proteção contra zip bomb; .xls antigo recusado) |
| Correspondência com produtos já cadastrados (EAN, código, descrição + marca; "provável" só com aceite) | Implementado |
| Cotação: número sequencial, filial, categoria, condições, observações, itens, regra de marca, destinatários da carteira | Implementado |
| Três datas: prazo de resposta (obrigatório, com fuso), "preciso receber até" (opcional, muda/sai a qualquer momento), entrega prevista (do vendedor, Etapa 4) | Implementado |
| Abrir cotação congela itens e destinatários; mudanças depois só com versão (quantidade com motivo, prorrogação, necessidade) | Implementado — conferido no servidor |
| Duplicar/repetir e cancelar (com motivo depois de aberta) | Implementado |
| Comprador restrito à filial só vê e cria cotações da própria filial | Implementado |
| Testes de acesso cruzado da Etapa 3 (`supabase/tests/rls_cotacoes.sql`) | 43/43 aprovados no banco |
| Convites com link aos vendedores, resposta mobile, notificações | Etapa 4 (abaixo) |
| Importação de PDF, foto, áudio, leitor de código de barras | Fase posterior |

## Situação — Etapa 4 (Links aos vendedores, propostas, avisos)

| Item | Estado |
|---|---|
| Link privado por fornecedor, **sem login** do vendedor: segredo aleatório, banco guarda só o hash, aparece uma única vez | Implementado |
| Gerar novo link invalida o anterior; revogar a qualquer momento; proposta já enviada continua valendo | Implementado |
| Envio pelo próprio comprador: copiar, WhatsApp (mensagem pronta, telefone da carteira) e e-mail | Implementado — sem servidor de e-mail |
| Página de resposta para celular: tenho/não tenho por item, embalagem, preço da embalagem, estoque, marca (lista fechada se obrigatória), entrega por item | Implementado |
| Condições do pedido: mínimo, frete, pagamento, validade e **data prevista de entrega ou "pendente de confirmação"** (data 3) | Implementado |
| Campo vazio = "não informado" (nunca vira zero, grátis ou ilimitado); item sem resposta = pendente | Implementado |
| Rascunho guardado no aparelho do vendedor; reenvio até o prazo (cada envio vira versão imutável) | Implementado |
| Vendedor pode recusar ("não vou cotar") com motivo | Implementado |
| Proposta presa à versão da cotação: se o comprador muda quantidade, o envio antigo é recusado e o vendedor vê o que mudou | Implementado — conferido no servidor |
| Depois do prazo ou cancelada: link só para leitura (até 30 dias), sem envio | Implementado |
| Vendedor nunca vê concorrentes, outros preços, ids internos nem motivos internos do comprador | Implementado — testado no banco |
| Comprador: situação de cada link (abriu? quantas vezes?), situação da proposta, comparativo de preço por unidade com mínimo, frete, pagamento, entrega e validade | Implementado |
| Avisos no sino (vendedor abriu, enviou, atualizou, recusou) para proprietários e compradores da filial | Implementado — atualiza a cada minuto |
| Testes de acesso da Etapa 4 (`supabase/tests/rls_propostas.sql`) | Script pronto — **rodar no Supabase** |

## Situação — Etapa 5 (Mapa real e pedidos)

| Item | Estado |
|---|---|
| Mapa de compras da cotação com as propostas reais (mesmo mapa, simulador e motor exato da Etapa 2) | Implementado |
| Itens já pedidos saem do mapa; seleção de versão antiga de proposta é descartada | Implementado |
| Validade da proposta vale até o fim do dia no fuso da cotação; marca obrigatória sem diferenciar maiúsculas | Implementado |
| Vendedor passa a informar obrigatoriamente mínimo e frete (0 vale) e quanto consegue entregar | Implementado — sem isso a proposta ficava fora do cálculo |
| "Emitir pedidos": um pedido por fornecedor; o navegador manda só item, fornecedor e embalagens | Implementado |
| Servidor relê preço, embalagem, estoque, marca, validade, mínimo e frete da proposta e recalcula os totais | Implementado — preço enviado pelo navegador é ignorado |
| Nunca passa da necessidade (somando pedidos anteriores); acima do estoque ou abaixo do mínimo é recusado | Implementado |
| Fechamento parcial: cotação "parcialmente fechada"; tudo coberto: "concluída"; recusa/cancelamento devolvem itens | Implementado |
| Vendedor vê só o próprio pedido no mesmo link e confirma (com data de entrega) ou recusa | Implementado |
| Comprador: lista de pedidos, aviso por WhatsApp, CSV por pedido, cancelamento com motivo; avisos no sino | Implementado |
| Testes de acesso da Etapa 5 (`supabase/tests/rls_pedidos.sql`) | Script pronto — **rodar no Supabase** |

## Rodar no computador
1. `npm install`
2. Copie `.env.example` para `.env.local` e preencha.
3. `npm run dev`

Comandos: `npm test` (testes), `npm run typecheck`, `npm run lint`, `npm run build`.

## Banco de dados (Supabase)
As mudanças do banco ficam em `supabase/migrations/` e são aplicadas **em ordem, uma vez cada**:
SQL Editor → cole o arquivo → Run.

Depois de cada migration, rode o teste correspondente em `supabase/tests/` (`rls_fundacao.sql`, `rls_cotacoes.sql`, `rls_propostas.sql`, `rls_pedidos.sql`)
no SQL Editor: todas as linhas devem sair com `ok = true`. Os scripts criam usuários e empresas de teste e apagam tudo no final.

Dados de demonstração (opcionais, fictícios): `supabase/seed/demo_empresa.sql` e depois `supabase/seed/demo_cotacao.sql`.

## Configuração do Supabase (painel)
- **Authentication → URL Configuration**
  - Site URL: `https://militones.github.io/conecta/`
  - Redirect URLs: `https://militones.github.io/conecta/**` e `http://localhost:5173/**`
- **Authentication → Sign In / Providers → Email:** “Confirm email” ligado; senha mínima 8.
- **Authentication → Attack Protection → CAPTCHA:** provedor Turnstile, com a *Secret key* do Cloudflare
  (colada por você no painel; nunca no código). A *Site key* vai na variável `VITE_TURNSTILE_SITE_KEY`.
- **Authentication → Multi-Factor:** TOTP habilitado (padrão).
- **Authentication → SMTP:** configure um provedor próprio antes do piloto (o envio padrão é limitado).

## Publicação
- Todo push roda tipos, lint, testes, auditoria de dependências e build.
- Só a branch `main` publica no GitHub Pages.
- Variáveis em *Settings → Secrets and variables → Actions → Variables*:
  `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_TURNSTILE_SITE_KEY`.

> Segurança: só chaves **públicas** (publishable/anon, Turnstile site key) entram no site.
> A chave secreta do Supabase e a secret key do Turnstile nunca vão para o código nem para o GitHub.
