-- =====================================================================
-- CONECTA — Etapa 1: Fundação (identidade, empresas, filiais, papéis)
-- Rodar uma única vez no Supabase: SQL Editor > New query > Run.
-- Toda tabela tem RLS. Escritas sensíveis passam por funções (RPC) que
-- validam permissão no servidor. Nada aqui confia em dados do navegador.
-- =====================================================================

-- Funções auxiliares ficam num schema que a API não expõe.
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

-- ---------------------------------------------------------------------
-- Validação de CNPJ (dígitos verificadores)
-- ---------------------------------------------------------------------
create or replace function private.cnpj_valido(p text)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  d text := regexp_replace(coalesce(p, ''), '\D', '', 'g');
  pesos1 int[] := array[5,4,3,2,9,8,7,6,5,4,3,2];
  pesos2 int[] := array[6,5,4,3,2,9,8,7,6,5,4,3,2];
  soma int;
  resto int;
  dv1 int;
  dv2 int;
begin
  if length(d) <> 14 or d ~ '^(\d)\1{13}$' then
    return false;
  end if;
  soma := 0;
  for i in 1..12 loop
    soma := soma + substr(d, i, 1)::int * pesos1[i];
  end loop;
  resto := soma % 11;
  dv1 := case when resto < 2 then 0 else 11 - resto end;
  soma := 0;
  for i in 1..13 loop
    soma := soma + substr(d, i, 1)::int * pesos2[i];
  end loop;
  resto := soma % 11;
  dv2 := case when resto < 2 then 0 else 11 - resto end;
  return substr(d, 13, 1)::int = dv1 and substr(d, 14, 1)::int = dv2;
end;
$$;

-- ---------------------------------------------------------------------
-- Perfis de pessoa (1:1 com auth.users)
-- ---------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  nome text not null check (char_length(nome) between 2 and 120),
  telefone text check (telefone is null or telefone ~ '^\+?[0-9 ()-]{8,20}$'),
  cidade text check (cidade is null or char_length(cidade) <= 80),
  uf char(2) check (uf is null or uf ~ '^[A-Z]{2}$'),
  perfil text not null default 'comprador'
    check (perfil in ('comprador', 'representante', 'distribuidor', 'industria', 'outro')),
  termos_versao text not null,
  termos_aceitos_em timestamptz not null,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

-- Cria o perfil a partir dos dados do cadastro (raw_user_meta_data).
create or replace function private.criar_perfil()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  m jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
begin
  insert into public.profiles (id, nome, telefone, cidade, uf, perfil, termos_versao, termos_aceitos_em)
  values (
    new.id,
    case when char_length(trim(coalesce(m ->> 'nome', ''))) between 2 and 120
         then trim(m ->> 'nome') else 'Usuário' end,
    nullif(trim(m ->> 'telefone'), ''),
    nullif(trim(m ->> 'cidade'), ''),
    nullif(upper(trim(m ->> 'uf')), ''),
    case when m ->> 'perfil' in ('comprador', 'representante', 'distribuidor', 'industria', 'outro')
         then m ->> 'perfil' else 'comprador' end,
    coalesce(nullif(m ->> 'termos_versao', ''), 'nao-informado'),
    now()
  );
  return new;
end;
$$;

-- Usuários que já existiam antes desta migration também ganham perfil.
insert into public.profiles (id, nome, termos_versao, termos_aceitos_em)
select u.id, 'Usuário', 'anterior-a-etapa-1', coalesce(u.created_at, now())
from auth.users u
where not exists (select 1 from public.profiles p where p.id = u.id);

create trigger ao_criar_usuario
  after insert on auth.users
  for each row execute function private.criar_perfil();

-- ---------------------------------------------------------------------
-- Empresas, filiais e vínculos
-- ---------------------------------------------------------------------
create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  tipo text not null check (tipo in ('comprador', 'fornecedor', 'distribuidor', 'industria')),
  cnpj char(14) not null check (private.cnpj_valido(cnpj)),
  -- CNPJ só é "verificado" após consulta a fonte legítima (etapa futura).
  cnpj_verificado boolean not null default false,
  razao_social text not null check (char_length(razao_social) between 2 and 150),
  nome_fantasia text check (nome_fantasia is null or char_length(nome_fantasia) <= 150),
  segmento text check (segmento is null or char_length(segmento) <= 80),
  cep char(8) check (cep is null or cep ~ '^\d{8}$'),
  logradouro text check (logradouro is null or char_length(logradouro) <= 150),
  numero text check (numero is null or char_length(numero) <= 20),
  bairro text check (bairro is null or char_length(bairro) <= 80),
  cidade text check (cidade is null or char_length(cidade) <= 80),
  uf char(2) check (uf is null or uf ~ '^[A-Z]{2}$'),
  criado_por uuid not null references auth.users (id),
  criado_em timestamptz not null default now()
);
-- Um mesmo CNPJ só pode estar verificado em uma empresa.
create unique index organizations_cnpj_verificado_unico
  on public.organizations (cnpj) where cnpj_verificado;

create table public.branches (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  nome text not null check (char_length(nome) between 2 and 80),
  cnpj char(14) check (cnpj is null or private.cnpj_valido(cnpj)),
  cidade text check (cidade is null or char_length(cidade) <= 80),
  uf char(2) check (uf is null or uf ~ '^[A-Z]{2}$'),
  ativa boolean not null default true,
  criado_em timestamptz not null default now(),
  unique (organization_id, nome)
);
create index on public.branches (organization_id);

create table public.memberships (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  papel text not null
    check (papel in ('proprietario', 'comprador', 'gestor_comercial', 'representante', 'financeiro')),
  -- null = todas as filiais
  branch_id uuid references public.branches (id) on delete set null,
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  unique (organization_id, user_id, papel)
);
create index on public.memberships (user_id);
create index on public.memberships (organization_id);

create table public.org_invitations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  email text not null check (email = lower(email) and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  papel text not null
    check (papel in ('proprietario', 'comprador', 'gestor_comercial', 'representante', 'financeiro')),
  branch_id uuid references public.branches (id) on delete set null,
  token_hash text not null unique,
  expira_em timestamptz not null,
  aceito_em timestamptz,
  aceito_por uuid references auth.users (id),
  revogado_em timestamptz,
  criado_por uuid not null references auth.users (id),
  criado_em timestamptz not null default now()
);
create index on public.org_invitations (organization_id);

-- Auditoria: só leitura para proprietários; ninguém altera ou apaga pela API.
-- organization_id sem chave estrangeira para o registro sobreviver à empresa.
create table public.audit_events (
  id bigint generated always as identity primary key,
  organization_id uuid,
  ator uuid,
  acao text not null,
  objeto text not null,
  objeto_id text,
  dados jsonb,
  criado_em timestamptz not null default now()
);
create index on public.audit_events (organization_id, criado_em desc);

-- ---------------------------------------------------------------------
-- Funções de permissão (usadas pelas políticas RLS)
-- ---------------------------------------------------------------------
-- Se o usuário ativou MFA, a sessão precisa estar no nível aal2 para acessar dados.
create or replace function private.aal_ok()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select auth.jwt()) ->> 'aal', 'aal1') = 'aal2'
      or not exists (
        select 1 from auth.mfa_factors f
        where f.user_id = (select auth.uid()) and f.status = 'verified'
      );
$$;

create or replace function private.tem_papel(org uuid, papeis text[])
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.memberships m
    where m.organization_id = org
      and m.user_id = (select auth.uid())
      and m.ativo
      and m.papel = any (papeis)
      and private.aal_ok()
  );
$$;

create or replace function private.e_membro(org uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.memberships m
    where m.organization_id = org
      and m.user_id = (select auth.uid())
      and m.ativo
      and private.aal_ok()
  );
$$;

create or replace function private.compartilha_empresa(outro uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.memberships a
    join public.memberships b on b.organization_id = a.organization_id
    where a.user_id = (select auth.uid()) and a.ativo
      and b.user_id = outro
      and private.aal_ok()
  );
$$;

revoke all on function private.aal_ok() from public;
grant execute on function private.aal_ok() to authenticated;
revoke all on function private.cnpj_valido(text) from public;
revoke all on function private.tem_papel(uuid, text[]) from public;
revoke all on function private.e_membro(uuid) from public;
revoke all on function private.compartilha_empresa(uuid) from public;
revoke all on function private.criar_perfil() from public;
grant execute on function private.cnpj_valido(text) to authenticated;
grant execute on function private.tem_papel(uuid, text[]) to authenticated;
grant execute on function private.e_membro(uuid) to authenticated;
grant execute on function private.compartilha_empresa(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- Auditoria automática de alterações
-- ---------------------------------------------------------------------
create or replace function private.auditar()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  linha jsonb := to_jsonb(coalesce(new, old));
  org uuid;
begin
  org := case tg_table_name
           when 'organizations' then (linha ->> 'id')::uuid
           else (linha ->> 'organization_id')::uuid
         end;
  -- Nunca registrar o hash do token do convite.
  linha := linha - 'token_hash';
  insert into public.audit_events (organization_id, ator, acao, objeto, objeto_id, dados)
  values (org, auth.uid(), lower(tg_op), tg_table_name, linha ->> 'id', linha);
  return coalesce(new, old);
end;
$$;
revoke all on function private.auditar() from public;

create trigger auditar after insert or update or delete on public.organizations
  for each row execute function private.auditar();
create trigger auditar after insert or update or delete on public.branches
  for each row execute function private.auditar();
create trigger auditar after insert or update or delete on public.memberships
  for each row execute function private.auditar();
create trigger auditar after insert or update or delete on public.org_invitations
  for each row execute function private.auditar();

-- ---------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.organizations enable row level security;
alter table public.branches enable row level security;
alter table public.memberships enable row level security;
alter table public.org_invitations enable row level security;
alter table public.audit_events enable row level security;

create policy "perfil: ver o próprio e o da equipe" on public.profiles
  for select to authenticated
  using (id = (select auth.uid()) or private.compartilha_empresa(id));
create policy "perfil: editar o próprio" on public.profiles
  for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy "empresa: membros veem" on public.organizations
  for select to authenticated using (private.e_membro(id));
create policy "empresa: proprietário edita" on public.organizations
  for update to authenticated
  using (private.tem_papel(id, array['proprietario']))
  with check (private.tem_papel(id, array['proprietario']));

create policy "filial: membros veem" on public.branches
  for select to authenticated using (private.e_membro(organization_id));
create policy "filial: proprietário cria" on public.branches
  for insert to authenticated with check (private.tem_papel(organization_id, array['proprietario']));
create policy "filial: proprietário edita" on public.branches
  for update to authenticated
  using (private.tem_papel(organization_id, array['proprietario']))
  with check (private.tem_papel(organization_id, array['proprietario']));

create policy "vínculo: membros veem a equipe" on public.memberships
  for select to authenticated using (private.e_membro(organization_id));

create policy "convite: proprietário vê" on public.org_invitations
  for select to authenticated using (private.tem_papel(organization_id, array['proprietario']));

create policy "auditoria: proprietário vê" on public.audit_events
  for select to authenticated using (private.tem_papel(organization_id, array['proprietario']));

-- Permissões de tabela (o projeto não concede acesso automático).
grant select, update on public.profiles to authenticated;
grant select, update on public.organizations to authenticated;
grant select, insert, update on public.branches to authenticated;
grant select on public.memberships to authenticated;
grant select on public.org_invitations to authenticated;
grant select on public.audit_events to authenticated;
-- Colunas que o usuário não pode mudar por conta própria.
revoke update on public.profiles from authenticated;
grant update (nome, telefone, cidade, uf, perfil) on public.profiles to authenticated;
revoke update on public.organizations from authenticated;
grant update (razao_social, nome_fantasia, segmento, cep, logradouro, numero, bairro, cidade, uf)
  on public.organizations to authenticated;
revoke update on public.branches from authenticated;
grant update (nome, cnpj, cidade, uf, ativa) on public.branches to authenticated;

-- ---------------------------------------------------------------------
-- Operações (RPC) com validação no servidor
-- ---------------------------------------------------------------------

-- Cria empresa + filial "Matriz" + vínculo de proprietário, numa transação.
create or replace function public.criar_empresa(
  p_tipo text,
  p_cnpj text,
  p_razao_social text,
  p_nome_fantasia text default null,
  p_segmento text default null,
  p_cidade text default null,
  p_uf text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  org uuid;
  filial uuid;
  cnpj_limpo text := regexp_replace(coalesce(p_cnpj, ''), '\D', '', 'g');
begin
  if uid is null then
    raise exception 'Não autenticado' using errcode = '42501';
  end if;
  if not private.cnpj_valido(cnpj_limpo) then
    raise exception 'CNPJ inválido' using errcode = '22023';
  end if;
  -- Limite simples contra abuso: até 10 empresas criadas por usuário.
  if (select count(*) from public.organizations where criado_por = uid) >= 10 then
    raise exception 'Limite de empresas por usuário atingido' using errcode = '54000';
  end if;

  insert into public.organizations (tipo, cnpj, razao_social, nome_fantasia, segmento, cidade, uf, criado_por)
  values (p_tipo, cnpj_limpo, trim(p_razao_social), nullif(trim(p_nome_fantasia), ''),
          nullif(trim(p_segmento), ''), nullif(trim(p_cidade), ''), nullif(upper(trim(p_uf)), ''), uid)
  returning id into org;

  insert into public.branches (organization_id, nome, cnpj, cidade, uf)
  values (org, 'Matriz', cnpj_limpo, nullif(trim(p_cidade), ''), nullif(upper(trim(p_uf)), ''))
  returning id into filial;

  insert into public.memberships (organization_id, user_id, papel)
  values (org, uid, 'proprietario');

  return org;
end;
$$;

-- Gera convite para a equipe. Devolve o token UMA vez; o banco guarda só o hash.
create or replace function public.convidar_membro(
  p_org uuid,
  p_email text,
  p_papel text,
  p_branch uuid default null
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  token text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  email_limpo text := lower(trim(p_email));
begin
  if not private.tem_papel(p_org, array['proprietario']) then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if p_branch is not null and not exists (
    select 1 from public.branches b where b.id = p_branch and b.organization_id = p_org
  ) then
    raise exception 'Filial não pertence à empresa' using errcode = '22023';
  end if;
  if (select count(*) from public.org_invitations i
      where i.organization_id = p_org and i.criado_em > now() - interval '1 day') >= 50 then
    raise exception 'Limite diário de convites atingido' using errcode = '54000';
  end if;

  insert into public.org_invitations (organization_id, email, papel, branch_id, token_hash, expira_em, criado_por)
  values (p_org, email_limpo, p_papel, p_branch,
          encode(sha256(convert_to(token, 'UTF8')), 'hex'),
          now() + interval '7 days', auth.uid());
  return token;
end;
$$;

create or replace function public.revogar_convite(p_convite uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  org uuid;
begin
  select organization_id into org from public.org_invitations where id = p_convite;
  if org is null or not private.tem_papel(org, array['proprietario']) then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  update public.org_invitations
     set revogado_em = now()
   where id = p_convite and aceito_em is null and revogado_em is null;
end;
$$;

-- Aceita convite: exige login, e-mail confirmado e igual ao convidado.
create or replace function public.aceitar_convite(p_token text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  meu_email text;
  conv public.org_invitations;
begin
  if uid is null then
    raise exception 'Não autenticado' using errcode = '42501';
  end if;
  select lower(email) into meu_email from auth.users
   where id = uid and email_confirmed_at is not null;
  if meu_email is null then
    raise exception 'Confirme seu e-mail antes de aceitar convites' using errcode = '42501';
  end if;

  select * into conv from public.org_invitations
   where token_hash = encode(sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex')
   for update;

  -- Mensagem única para não revelar se o convite existe.
  if conv.id is null or conv.email <> meu_email or conv.revogado_em is not null
     or conv.aceito_em is not null or conv.expira_em < now() then
    raise exception 'Convite inválido, expirado ou destinado a outro e-mail' using errcode = '22023';
  end if;

  insert into public.memberships (organization_id, user_id, papel, branch_id)
  values (conv.organization_id, uid, conv.papel, conv.branch_id)
  on conflict (organization_id, user_id, papel) do update set ativo = true, branch_id = excluded.branch_id;

  update public.org_invitations set aceito_em = now(), aceito_por = uid where id = conv.id;
  return conv.organization_id;
end;
$$;

-- Altera papel/filial/ativo de um vínculo. Impede ficar sem proprietário ativo.
create or replace function public.atualizar_vinculo(
  p_vinculo uuid,
  p_ativo boolean,
  p_branch uuid default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.memberships;
begin
  select * into v from public.memberships where id = p_vinculo for update;
  if v.id is null or not private.tem_papel(v.organization_id, array['proprietario']) then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if p_branch is not null and not exists (
    select 1 from public.branches b where b.id = p_branch and b.organization_id = v.organization_id
  ) then
    raise exception 'Filial não pertence à empresa' using errcode = '22023';
  end if;
  if v.papel = 'proprietario' and v.ativo and not p_ativo and (
    select count(*) from public.memberships m
     where m.organization_id = v.organization_id and m.papel = 'proprietario' and m.ativo
  ) <= 1 then
    raise exception 'A empresa precisa de pelo menos um proprietário ativo' using errcode = '22023';
  end if;
  update public.memberships set ativo = p_ativo, branch_id = p_branch where id = p_vinculo;
end;
$$;

revoke all on function public.criar_empresa(text, text, text, text, text, text, text) from public, anon;
revoke all on function public.convidar_membro(uuid, text, text, uuid) from public, anon;
revoke all on function public.revogar_convite(uuid) from public, anon;
revoke all on function public.aceitar_convite(text) from public, anon;
revoke all on function public.atualizar_vinculo(uuid, boolean, uuid) from public, anon;
grant execute on function public.criar_empresa(text, text, text, text, text, text, text) to authenticated;
grant execute on function public.convidar_membro(uuid, text, text, uuid) to authenticated;
grant execute on function public.revogar_convite(uuid) to authenticated;
grant execute on function public.aceitar_convite(text) to authenticated;
grant execute on function public.atualizar_vinculo(uuid, boolean, uuid) to authenticated;
