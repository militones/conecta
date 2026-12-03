-- =====================================================================
-- DEMONSTRAÇÃO: cria (ou reaproveita) a conta do proprietário, uma empresa
-- FICTÍCIA com filiais e uma equipe fictícia que não consegue entrar.
--
-- Troque SEU_EMAIL abaixo antes de rodar (SQL Editor > Run).
-- A conta do proprietário é criada SEM senha: defina a sua em
-- "Esqueci minha senha" no site. Pode rodar mais de uma vez.
-- =====================================================================
do $$
declare
  email_dono text := lower('SEU_EMAIL');
  uid uuid;
  org uuid;
  f_centro uuid;
  pessoa record;
begin
  if email_dono = 'seu_email' or email_dono !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'Troque SEU_EMAIL pelo e-mail do proprietário';
  end if;

  -- 1) Conta do proprietário (e-mail confirmado, sem senha).
  select id into uid from auth.users where lower(email) = email_dono;
  if uid is null then
    uid := gen_random_uuid();
    insert into auth.users (
      id, instance_id, aud, role, email, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data,
      confirmation_token, recovery_token, email_change_token_new, email_change,
      created_at, updated_at
    ) values (
      uid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', email_dono, now(),
      '{"provider":"email","providers":["email"]}',
      jsonb_build_object('nome', 'Administrador', 'termos_versao', 'criado-pelo-administrador'),
      '', '', '', '', now(), now()
    );
    insert into auth.identities (id, user_id, provider_id, provider, identity_data, last_sign_in_at, created_at, updated_at)
    values (gen_random_uuid(), uid, uid::text, 'email',
            jsonb_build_object('sub', uid::text, 'email', email_dono, 'email_verified', true),
            null, now(), now());
  end if;

  -- 2) Empresa fictícia, criada pelas mesmas regras do app (auditoria inclusa).
  select o.id into org from public.organizations o
   join public.memberships m on m.organization_id = o.id
   where m.user_id = uid and o.razao_social = 'Mercado Demonstração Ltda (fictício)';
  if org is null then
    perform set_config('request.jwt.claim.sub', uid::text, true);
    perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
    org := public.criar_empresa(
      'comprador', '11222333000181', 'Mercado Demonstração Ltda (fictício)',
      'Mercado Demo', 'supermercado', 'Joinville', 'SC');
  end if;

  insert into public.branches (organization_id, nome, cidade, uf)
  values (org, 'Loja Centro (demo)', 'Joinville', 'SC'),
         (org, 'Loja Jaraguá (demo)', 'Jaraguá do Sul', 'SC')
  on conflict (organization_id, nome) do nothing;
  select id into f_centro from public.branches where organization_id = org and nome = 'Loja Centro (demo)';

  -- 3) Equipe fictícia: e-mails .invalid, sem senha (não conseguem entrar).
  for pessoa in
    select * from (values
      ('ana.compras@demo.conecta.invalid', 'Ana Compras (demo)', 'comprador', true),
      ('bruno.gestor@demo.conecta.invalid', 'Bruno Gestor (demo)', 'gestor_comercial', false),
      ('carla.financeiro@demo.conecta.invalid', 'Carla Financeiro (demo)', 'financeiro', false)
    ) as t(email, nome, papel, so_centro)
  loop
    insert into auth.users (id, instance_id, aud, role, email, email_confirmed_at,
                            raw_app_meta_data, raw_user_meta_data,
                            confirmation_token, recovery_token, email_change_token_new, email_change,
                            created_at, updated_at)
    select gen_random_uuid(), '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
           pessoa.email, now(), '{"provider":"email","providers":["email"]}',
           jsonb_build_object('nome', pessoa.nome, 'termos_versao', 'demo'),
           '', '', '', '', now(), now()
    where not exists (select 1 from auth.users where email = pessoa.email);

    insert into public.memberships (organization_id, user_id, papel, branch_id)
    select org, u.id, pessoa.papel, case when pessoa.so_centro then f_centro end
      from auth.users u where u.email = pessoa.email
    on conflict (organization_id, user_id, papel) do nothing;
  end loop;
end $$;

-- Conferência
select o.razao_social, o.cnpj, o.cnpj_verificado,
       (select count(*) from public.branches b where b.organization_id = o.id) as filiais,
       (select string_agg(p.nome || ' — ' || m.papel, ', ' order by m.papel)
          from public.memberships m join public.profiles p on p.id = m.user_id
         where m.organization_id = o.id) as equipe
from public.organizations o
where o.razao_social = 'Mercado Demonstração Ltda (fictício)';
