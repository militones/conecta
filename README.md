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

## Rodar no computador
1. `npm install`
2. Copie `.env.example` para `.env.local` e preencha.
3. `npm run dev`

Comandos: `npm test` (testes), `npm run typecheck`, `npm run lint`, `npm run build`.

## Banco de dados (Supabase)
As mudanças do banco ficam em `supabase/migrations/` e são aplicadas **em ordem, uma vez cada**:
SQL Editor → cole o arquivo → Run.

Depois, rode `supabase/tests/rls_fundacao.sql` no SQL Editor: todas as linhas devem sair com `ok = true`.
O script cria usuários e empresas de teste e apaga tudo no final.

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
