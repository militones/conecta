-- Cole isto no Supabase: SQL Editor > New query > Run

create table if not exists public.notas (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  texto text not null check (char_length(texto) between 1 and 500),
  criado_em timestamptz not null default now()
);

-- Permite que usuários logados usem a tabela (o RLS abaixo limita às próprias notas).
grant select, insert, delete on public.notas to authenticated;

-- RLS: sem isso, qualquer pessoa com a chave anon leria/apagaria tudo.
alter table public.notas enable row level security;

create policy "ler as proprias notas" on public.notas
  for select to authenticated using ((select auth.uid()) = user_id);

create policy "criar as proprias notas" on public.notas
  for insert to authenticated with check ((select auth.uid()) = user_id);

create policy "apagar as proprias notas" on public.notas
  for delete to authenticated using ((select auth.uid()) = user_id);
