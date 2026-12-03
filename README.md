# Meu Site — React + Supabase + GitHub Pages

## Rodar no seu PC
1. `npm install`
2. Copie `.env.example` para `.env.local` e preencha com a URL e a chave **anon** do Supabase
   (Supabase → Project Settings → API).
3. `npm run dev` e abra o endereço que aparecer.

## Configurar o Supabase (uma vez)
- SQL Editor → cole o conteúdo de `supabase/schema.sql` → Run.
- Authentication → URL Configuration: em **Site URL** e **Redirect URLs** coloque
  `https://SEU-USUARIO.github.io/NOME-DO-REPO/` (e `http://localhost:5173` para testes).

## Publicar no GitHub Pages
1. Crie um repositório no GitHub e envie este projeto (`git push`).
2. No repositório: **Settings → Pages → Source: GitHub Actions**.
3. **Settings → Secrets and variables → Actions → aba Variables**, crie:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
4. Todo `push` na branch `main` publica o site sozinho (aba **Actions** mostra o progresso).

> Segurança: a chave anon pode ficar pública; quem protege os dados é o RLS em `schema.sql`.
> Nunca coloque a chave `service_role` neste projeto.
