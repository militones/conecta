-- =====================================================================
-- Testes de segurança da Etapa 1 (acesso cruzado, papéis, convites).
-- Rodar no Supabase: SQL Editor > New query > cole tudo > Run.
-- Cria usuários/empresas de teste, simula cada usuário, registra o
-- resultado e APAGA todos os dados de teste no final.
-- Resultado esperado: todas as linhas com ok = true.
-- =====================================================================
begin;

create temp table resultado (n serial, teste text, ok boolean, detalhe text);
grant all on resultado to authenticated, anon;
grant usage on sequence resultado_n_seq to authenticated, anon;

-- Troca o "usuário atual" (como o PostgREST faz com o JWT).
create function pg_temp.como(uid uuid) returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claim.sub', coalesce(uid::text, ''), true);
  perform set_config('request.jwt.claims',
    case when uid is null then '{"role":"anon"}'
         else json_build_object('sub', uid, 'role', 'authenticated')::text end, true);
  if uid is null then set local role anon; else set local role authenticated; end if;
end $$;

create function pg_temp.registra(t text, ok boolean, d text default null) returns void
language sql as $$ insert into resultado (teste, ok, detalhe) values (t, ok, d) $$;

-- Usuários de teste (domínio .invalid nunca recebe e-mail).
insert into auth.users (id, instance_id, aud, role, email, email_confirmed_at, raw_user_meta_data, created_at, updated_at)
values
  ('00000000-0000-4000-8000-00000000000a', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
   'a@teste.conecta.invalid', now(), '{"nome":"Teste A","termos_versao":"teste"}', now(), now()),
  ('00000000-0000-4000-8000-00000000000b', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
   'b@teste.conecta.invalid', now(), '{"nome":"Teste B","termos_versao":"teste"}', now(), now()),
  ('00000000-0000-4000-8000-00000000000c', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
   'c@teste.conecta.invalid', now(), '{"nome":"Teste C","termos_versao":"teste"}', now(), now()),
  ('00000000-0000-4000-8000-00000000000d', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
   'd@teste.conecta.invalid', now(), '{"nome":"Teste D","termos_versao":"teste"}', now(), now()),
  ('00000000-0000-4000-8000-00000000000e', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
   'e@teste.conecta.invalid', null, '{"nome":"Teste E","termos_versao":"teste"}', now(), now());

do $$
declare
  ua uuid := '00000000-0000-4000-8000-00000000000a';
  ub uuid := '00000000-0000-4000-8000-00000000000b';
  uc uuid := '00000000-0000-4000-8000-00000000000c';
  ud uuid := '00000000-0000-4000-8000-00000000000d';
  ue uuid := '00000000-0000-4000-8000-00000000000e';
  org_a uuid; org_b uuid; filial_a uuid; vinculo_a uuid;
  tok text; tok_d text; tok_exp text; tok_e text;
  conv_d uuid;
  n int; falhou boolean; msg text;
begin
  -- Perfis criados pelo gatilho de cadastro
  select count(*) into n from public.profiles where id in (ua, ub, uc, ud, ue);
  perform pg_temp.registra('perfil criado automaticamente no cadastro', n = 5, n || ' perfis');

  -- A e B criam suas empresas
  perform pg_temp.como(ua);
  org_a := public.criar_empresa('comprador', '11.222.333/0001-81', 'Mercado A Ltda', 'Mercado A', 'supermercado', 'Joinville', 'sc');
  perform pg_temp.como(ub);
  org_b := public.criar_empresa('fornecedor', '11444777000161', 'Distribuidora B Ltda');
  perform pg_temp.registra('proprietários criam empresas', org_a is not null and org_b is not null);

  -- CNPJ inválido é recusado no servidor
  falhou := false;
  begin
    perform public.criar_empresa('comprador', '11.222.333/0001-82', 'Inválida');
  exception when others then falhou := true; msg := sqlerrm; end;
  perform pg_temp.registra('CNPJ com dígito errado é recusado', falhou, msg);

  -- ---------- B tenta acessar a empresa de A ----------
  perform pg_temp.como(ub);
  select count(*) into n from public.organizations where id = org_a;
  perform pg_temp.registra('B não vê a empresa de A', n = 0);
  select count(*) into n from public.branches where organization_id = org_a;
  perform pg_temp.registra('B não vê filiais de A', n = 0);
  select count(*) into n from public.memberships where organization_id = org_a;
  perform pg_temp.registra('B não vê a equipe de A', n = 0);
  select count(*) into n from public.audit_events where organization_id = org_a;
  perform pg_temp.registra('B não vê a auditoria de A', n = 0);
  select count(*) into n from public.profiles where id = ua;
  perform pg_temp.registra('B não vê o perfil de A', n = 0);

  update public.organizations set razao_social = 'Hackeado' where id = org_a;
  get diagnostics n = row_count;
  perform pg_temp.registra('B não altera a empresa de A', n = 0);

  falhou := false;
  begin
    insert into public.branches (organization_id, nome) values (org_a, 'Filial intrusa');
  exception when others then falhou := true; msg := sqlerrm; end;
  perform pg_temp.registra('B não cria filial na empresa de A', falhou, msg);

  falhou := false;
  begin
    perform public.convidar_membro(org_a, 'b2@teste.conecta.invalid', 'proprietario');
  exception when others then falhou := true; msg := sqlerrm; end;
  perform pg_temp.registra('B não convida pessoas para a empresa de A', falhou, msg);

  falhou := false;
  begin
    insert into public.memberships (organization_id, user_id, papel) values (org_a, ub, 'proprietario');
  exception when others then falhou := true; msg := sqlerrm; end;
  perform pg_temp.registra('B não se adiciona direto na equipe de A', falhou, msg);

  -- ---------- A gerencia a própria empresa ----------
  perform pg_temp.como(ua);
  select count(*) into n from public.organizations where id = org_a;
  perform pg_temp.registra('A vê a própria empresa', n = 1);
  select count(*) into n from public.organizations where id = org_b;
  perform pg_temp.registra('A não vê a empresa de B', n = 0);

  insert into public.branches (organization_id, nome, cidade, uf) values (org_a, 'Loja Centro', 'Joinville', 'SC')
  returning id into filial_a;
  perform pg_temp.registra('proprietário cria filial', filial_a is not null);

  falhou := false;
  begin
    update public.organizations set cnpj_verificado = true where id = org_a;
  exception when others then falhou := true; msg := sqlerrm; end;
  perform pg_temp.registra('proprietário não marca o próprio CNPJ como verificado', falhou, msg);

  select count(*) into n from public.audit_events where organization_id = org_a;
  perform pg_temp.registra('alterações ficam na auditoria', n >= 3, n || ' eventos');

  -- Último proprietário não pode se desativar
  select id into vinculo_a from public.memberships where organization_id = org_a and user_id = ua;
  falhou := false;
  begin
    perform public.atualizar_vinculo(vinculo_a, false);
  exception when others then falhou := true; msg := sqlerrm; end;
  perform pg_temp.registra('empresa não fica sem proprietário', falhou, msg);

  -- ---------- Convites ----------
  tok := public.convidar_membro(org_a, 'C@teste.conecta.invalid', 'comprador', filial_a);
  tok_d := public.convidar_membro(org_a, 'd@teste.conecta.invalid', 'comprador');
  tok_exp := public.convidar_membro(org_a, 'd@teste.conecta.invalid', 'financeiro');
  tok_e := public.convidar_membro(org_a, 'e@teste.conecta.invalid', 'comprador');
  select id into conv_d from public.org_invitations
   where organization_id = org_a and email = 'd@teste.conecta.invalid' and papel = 'comprador';
  perform public.revogar_convite(conv_d);

  select count(*) into n from public.org_invitations where token_hash = tok;
  perform pg_temp.registra('banco guarda só o hash do token', n = 0);

  -- Convite de C usado por B (e-mail diferente)
  perform pg_temp.como(ub);
  falhou := false;
  begin
    perform public.aceitar_convite(tok);
  exception when others then falhou := true; msg := sqlerrm; end;
  perform pg_temp.registra('convite não funciona para outro e-mail', falhou, msg);

  -- C aceita
  perform pg_temp.como(uc);
  perform public.aceitar_convite(tok);
  select count(*) into n from public.organizations where id = org_a;
  perform pg_temp.registra('convidado aceita e passa a ver a empresa', n = 1);
  select count(*) into n from public.profiles where id = ua;
  perform pg_temp.registra('convidado vê o perfil da equipe', n = 1);

  falhou := false;
  begin
    perform public.aceitar_convite(tok);
  exception when others then falhou := true; msg := sqlerrm; end;
  perform pg_temp.registra('convite não pode ser reutilizado', falhou, msg);

  -- Comprador não tem poderes de proprietário
  falhou := false;
  begin
    perform public.convidar_membro(org_a, 'x@teste.conecta.invalid', 'proprietario');
  exception when others then falhou := true; msg := sqlerrm; end;
  perform pg_temp.registra('comprador não convida pessoas', falhou, msg);
  falhou := false;
  begin
    insert into public.branches (organization_id, nome) values (org_a, 'Filial do comprador');
  exception when others then falhou := true; msg := sqlerrm; end;
  perform pg_temp.registra('comprador não cria filial', falhou, msg);
  select count(*) into n from public.audit_events where organization_id = org_a;
  perform pg_temp.registra('comprador não vê auditoria', n = 0);
  select count(*) into n from public.org_invitations where organization_id = org_a;
  perform pg_temp.registra('comprador não vê convites', n = 0);

  -- Convite revogado
  perform pg_temp.como(ud);
  falhou := false;
  begin
    perform public.aceitar_convite(tok_d);
  exception when others then falhou := true; msg := sqlerrm; end;
  perform pg_temp.registra('convite revogado é bloqueado', falhou, msg);

  -- Convite expirado
  perform pg_temp.como(null);
  reset role;
  update public.org_invitations set expira_em = now() - interval '1 minute'
   where token_hash = encode(sha256(convert_to(tok_exp, 'UTF8')), 'hex');
  perform pg_temp.como(ud);
  falhou := false;
  begin
    perform public.aceitar_convite(tok_exp);
  exception when others then falhou := true; msg := sqlerrm; end;
  perform pg_temp.registra('convite expirado é bloqueado', falhou, msg);

  -- E-mail não confirmado
  perform pg_temp.como(ue);
  falhou := false;
  begin
    perform public.aceitar_convite(tok_e);
  exception when others then falhou := true; msg := sqlerrm; end;
  perform pg_temp.registra('e-mail não confirmado não aceita convite', falhou, msg);

  -- Visitante sem login
  perform pg_temp.como(null);
  falhou := false;
  begin
    select count(*) into n from public.organizations;
    falhou := (n = 0);
  exception when others then falhou := true; msg := sqlerrm; end;
  perform pg_temp.registra('visitante sem login não lê empresas', falhou, msg);
  falhou := false;
  begin
    perform public.criar_empresa('comprador', '11222333000181', 'Anônima');
  exception when others then falhou := true; msg := sqlerrm; end;
  perform pg_temp.registra('visitante sem login não cria empresa', falhou, msg);

  reset role;
end $$;

reset role;

-- Limpeza: apaga tudo que o teste criou.
create temp table orgs_teste as
  select id from public.organizations where criado_por in (
    select id from auth.users where email like '%@teste.conecta.invalid');
delete from public.organizations where id in (select id from orgs_teste);
delete from public.audit_events where organization_id in (select id from orgs_teste);
delete from auth.users where email like '%@teste.conecta.invalid';

commit;

select n, ok, teste, detalhe from resultado order by n;
