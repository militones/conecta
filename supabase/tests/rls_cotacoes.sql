-- =====================================================================
-- Testes de segurança da Etapa 3 (produtos, carteira, cotações, datas).
-- Rodar no Supabase DEPOIS da migration 20261204000001_cotacoes.sql:
-- SQL Editor > New query > cole tudo > Run.
-- Cria dados de teste, simula cada usuário e APAGA tudo no final.
-- Resultado esperado: todas as linhas com ok = true.
-- =====================================================================
begin;

create temp table resultado (n serial, teste text, ok boolean, detalhe text);
grant all on resultado to authenticated, anon;
grant usage on sequence resultado_n_seq to authenticated, anon;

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

-- A = proprietário do Mercado A; B = proprietário do Mercado B;
-- C = comprador de A só na filial Centro; D = financeiro de A.
insert into auth.users (id, instance_id, aud, role, email, email_confirmed_at, raw_user_meta_data, created_at, updated_at)
select ('00000000-0000-4000-8000-0000000003' || x)::uuid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
       x || '@teste3.conecta.invalid', now(), jsonb_build_object('nome', 'Teste ' || x, 'termos_versao', 'teste'), now(), now()
from unnest(array['0a', '0b', '0c', '0d']) as x;

do $$
declare
  ua uuid := '00000000-0000-4000-8000-00000000030a';
  ub uuid := '00000000-0000-4000-8000-00000000030b';
  uc uuid := '00000000-0000-4000-8000-00000000030c';
  ud uuid := '00000000-0000-4000-8000-00000000030d';
  org_a uuid; org_b uuid; matriz_a uuid; centro_a uuid;
  p1 uuid; p2 uuid; pb uuid; fa uuid; fb uuid;
  cot1 uuid; cot2 uuid; cot_c uuid; cot_dup uuid; item1 uuid;
  n int; v int; num1 int; num2 int; d date; falhou boolean; msg text;
begin
  perform pg_temp.como(ua);
  org_a := public.criar_empresa('comprador', '11222333000181', 'Mercado A Ltda');
  perform pg_temp.como(ub);
  org_b := public.criar_empresa('comprador', '11444777000161', 'Mercado B Ltda');

  reset role;
  select id into matriz_a from public.branches where organization_id = org_a and nome = 'Matriz';
  insert into public.branches (organization_id, nome) values (org_a, 'Centro') returning id into centro_a;
  insert into public.memberships (organization_id, user_id, papel, branch_id) values
    (org_a, uc, 'comprador', centro_a), (org_a, ud, 'financeiro', null);

  -- ---------- Produtos ----------
  perform pg_temp.como(ua);
  insert into public.produtos (organization_id, descricao, marca, gtin, categoria)
  values (org_a, 'Arroz 5 kg', 'Marca X', '7891234567895', 'mercearia') returning id into p1;
  insert into public.produtos (organization_id, descricao, categoria) values (org_a, 'Feijão 1 kg', 'mercearia') returning id into p2;
  perform pg_temp.registra('proprietário cadastra produtos', p1 is not null and p2 is not null);

  falhou := false;
  begin
    insert into public.produtos (organization_id, descricao, gtin) values (org_a, 'Errado', '7891234567890');
  exception when others then falhou := true; msg := sqlerrm; end;
  perform pg_temp.registra('GTIN com dígito errado é recusado', falhou, msg);

  falhou := false;
  begin
    insert into public.produtos (organization_id, descricao, marca) values (org_a, '  arroz 5 KG', 'marca x');
  exception when others then falhou := true; msg := sqlerrm; end;
  perform pg_temp.registra('produto duplicado (mesmo nome e marca) é recusado', falhou, msg);

  falhou := false;
  begin
    insert into public.produtos (organization_id, descricao, criado_por) values (org_a, 'Forjado', ub);
  exception when others then falhou := true; msg := sqlerrm; end;
  perform pg_temp.registra('não dá para forjar o autor do produto', falhou, msg);

  perform pg_temp.como(ub);
  insert into public.produtos (organization_id, descricao) values (org_b, 'Produto de B') returning id into pb;
  select count(*) into n from public.produtos where organization_id = org_a;
  perform pg_temp.registra('B não vê produtos de A', n = 0, n || ' visíveis');
  falhou := false;
  begin
    insert into public.produtos (organization_id, descricao) values (org_a, 'Intruso');
  exception when others then falhou := true; msg := sqlerrm; end;
  perform pg_temp.registra('B não cadastra produto em A', falhou, msg);
  update public.produtos set descricao = 'Hackeado' where id = p1;
  reset role;
  select count(*) into n from public.produtos where id = p1 and descricao = 'Arroz 5 kg';
  perform pg_temp.registra('B não altera produto de A', n = 1);

  -- ---------- Carteira ----------
  perform pg_temp.como(ua);
  insert into public.fornecedores (organization_id, empresa, representante, email, categorias)
  values (org_a, 'Distribuidora Um', 'Rep Um', 'um@teste3.conecta.invalid', array['mercearia']) returning id into fa;
  perform pg_temp.como(ub);
  insert into public.fornecedores (organization_id, empresa) values (org_b, 'Fornecedor de B') returning id into fb;
  select count(*) into n from public.fornecedores where organization_id = org_a;
  perform pg_temp.registra('B não vê a carteira de A', n = 0);
  perform pg_temp.como(ud);
  select count(*) into n from public.fornecedores where organization_id = org_a;
  perform pg_temp.registra('financeiro não vê contatos da carteira', n = 0);
  select count(*) into n from public.produtos where organization_id = org_a;
  perform pg_temp.registra('financeiro vê produtos da empresa', n = 2, n::text);
  falhou := false;
  begin
    insert into public.cotacoes (organization_id, branch_id, nome) values (org_a, matriz_a, 'Do financeiro');
  exception when others then falhou := true; msg := sqlerrm; end;
  perform pg_temp.registra('financeiro não cria cotação', falhou, msg);

  -- ---------- Cotações ----------
  perform pg_temp.como(ua);
  insert into public.cotacoes (organization_id, branch_id, nome) values (org_a, matriz_a, 'Semanal') returning id, numero into cot1, num1;
  insert into public.cotacoes (organization_id, branch_id, nome) values (org_a, matriz_a, 'Bebidas') returning id, numero into cot2, num2;
  perform pg_temp.registra('numeração sequencial por empresa', num1 = 1 and num2 = 2, num1 || ', ' || num2);

  falhou := false;
  begin
    update public.cotacoes set status = 'aberta' where id = cot1;
  exception when others then falhou := true; msg := sqlerrm; end;
  perform pg_temp.registra('status não pode ser alterado direto pela API', falhou, msg);

  falhou := false;
  begin
    perform public.abrir_cotacao(cot1);
  exception when others then falhou := true; msg := sqlerrm; end;
  perform pg_temp.registra('abrir sem prazo/itens/destinatários é recusado', falhou, msg);

  insert into public.cotacao_itens (cotacao_id, produto_id, quantidade) values (cot1, p1, 100) returning id into item1;
  falhou := false;
  begin
    insert into public.cotacao_itens (cotacao_id, produto_id, quantidade) values (cot1, pb, 5);
  exception when others then falhou := true; msg := sqlerrm; end;
  perform pg_temp.registra('produto de outra empresa não entra na cotação', falhou, msg);
  falhou := false;
  begin
    insert into public.cotacao_destinatarios (cotacao_id, fornecedor_id) values (cot1, fb);
  exception when others then falhou := true; msg := sqlerrm; end;
  perform pg_temp.registra('fornecedor de outra carteira não entra na cotação', falhou, msg);
  falhou := false;
  begin
    insert into public.cotacao_itens (cotacao_id, produto_id, quantidade, regra_marca) values (cot1, p2, 10, 'obrigatoria');
  exception when others then falhou := true; msg := sqlerrm; end;
  perform pg_temp.registra('marca obrigatória exige marcas aceitas', falhou, msg);
  insert into public.cotacao_itens (cotacao_id, produto_id, quantidade) values (cot1, p2, 60);
  insert into public.cotacao_destinatarios (cotacao_id, fornecedor_id) values (cot1, fa);

  update public.cotacoes set responder_ate = now() + interval '10 minutes' where id = cot1;
  falhou := false;
  begin
    perform public.abrir_cotacao(cot1);
  exception when others then falhou := true; msg := sqlerrm; end;
  perform pg_temp.registra('prazo de resposta em menos de 30 min é recusado', falhou, msg);

  update public.cotacoes set responder_ate = now() + interval '2 days', preciso_receber_ate = current_date + 5 where id = cot1;

  -- B tenta mexer na cotação de A
  perform pg_temp.como(ub);
  select count(*) into n from public.cotacoes where organization_id = org_a;
  perform pg_temp.registra('B não vê cotações de A', n = 0);
  select count(*) into n from public.cotacao_itens where cotacao_id = cot1;
  perform pg_temp.registra('B não vê itens da cotação de A', n = 0);
  falhou := false;
  begin
    insert into public.cotacao_itens (cotacao_id, produto_id, quantidade) values (cot1, pb, 1);
  exception when others then falhou := true; msg := sqlerrm; end;
  perform pg_temp.registra('B não inclui item na cotação de A', falhou, msg);
  falhou := false;
  begin
    perform public.abrir_cotacao(cot1);
  exception when others then falhou := true; msg := sqlerrm; end;
  perform pg_temp.registra('B não abre a cotação de A', falhou, msg);
  falhou := false;
  begin
    perform public.duplicar_cotacao(cot1);
  exception when others then falhou := true; msg := sqlerrm; end;
  perform pg_temp.registra('B não duplica a cotação de A', falhou, msg);

  -- Comprador restrito à filial Centro
  perform pg_temp.como(uc);
  select count(*) into n from public.cotacoes where organization_id = org_a;
  perform pg_temp.registra('comprador da filial Centro não vê cotações da Matriz', n = 0, n::text);
  falhou := false;
  begin
    insert into public.cotacoes (organization_id, branch_id, nome) values (org_a, matriz_a, 'Fora da filial');
  exception when others then falhou := true; msg := sqlerrm; end;
  perform pg_temp.registra('comprador da Centro não cria cotação na Matriz', falhou, msg);
  insert into public.cotacoes (organization_id, branch_id, nome) values (org_a, centro_a, 'Da Centro') returning id into cot_c;
  perform pg_temp.registra('comprador da Centro cria cotação na própria filial', cot_c is not null);
  begin
    update public.cotacoes set branch_id = matriz_a where id = cot_c;
  exception when others then null; end;
  reset role;
  select count(*) into n from public.cotacoes where id = cot_c and branch_id = centro_a;
  perform pg_temp.registra('comprador da Centro não move cotação para a Matriz', n = 1);

  -- Abrir e mudar com versão
  perform pg_temp.como(ua);
  perform public.abrir_cotacao(cot1);
  select status, versao into msg, v from public.cotacoes where id = cot1;
  perform pg_temp.registra('cotação completa é aberta', msg = 'aberta' and v = 1, msg);

  update public.cotacao_itens set quantidade = 1 where id = item1;
  delete from public.cotacao_itens where id = item1;
  update public.cotacoes set nome = 'Mudado em silêncio', preciso_receber_ate = null where id = cot1;
  reset role;
  select count(*) into n from public.cotacao_itens where id = item1 and quantidade = 100;
  select count(*) + n into n from public.cotacoes where id = cot1 and nome = 'Semanal' and preciso_receber_ate is not null;
  perform pg_temp.registra('cotação aberta não muda em silêncio (itens, nome, datas)', n = 2, n::text);

  perform pg_temp.como(ua);
  falhou := false;
  begin
    perform public.alterar_quantidade(item1, 120, '');
  exception when others then falhou := true; msg := sqlerrm; end;
  perform pg_temp.registra('alterar quantidade exige motivo', falhou, msg);
  perform public.alterar_quantidade(item1, 120, 'Promoção no fim de semana');
  select versao into v from public.cotacoes where id = cot1;
  select quantidade into n from public.cotacao_itens where id = item1;
  perform pg_temp.registra('quantidade alterada gera nova versão', v = 2 and n = 120, 'versão ' || v);

  perform public.alterar_necessidade_recebimento(cot1, null, 'Sem urgência');
  select preciso_receber_ate, versao into d, v from public.cotacoes where id = cot1;
  perform pg_temp.registra('"preciso receber até" pode ser removido após abrir', d is null and v = 3, 'versão ' || v);
  perform public.alterar_necessidade_recebimento(cot1, current_date + 3);
  select preciso_receber_ate, versao into d, v from public.cotacoes where id = cot1;
  perform pg_temp.registra('"preciso receber até" pode ser incluído de novo', d = current_date + 3 and v = 4);
  falhou := false;
  begin
    perform public.alterar_necessidade_recebimento(cot1, current_date - 1);
  exception when others then falhou := true; msg := sqlerrm; end;
  perform pg_temp.registra('"preciso receber até" no passado é recusado', falhou, msg);

  falhou := false;
  begin
    perform public.prorrogar_resposta(cot1, now() + interval '1 day');
  exception when others then falhou := true; msg := sqlerrm; end;
  perform pg_temp.registra('prazo de resposta não pode ser encurtado', falhou, msg);
  perform public.prorrogar_resposta(cot1, now() + interval '5 days');
  select count(*) into n from public.cotacao_versoes where cotacao_id = cot1;
  perform pg_temp.registra('histórico registra abertura e cada mudança', n = 5, n || ' versões');

  perform pg_temp.como(ub);
  select count(*) into n from public.cotacao_versoes where cotacao_id = cot1;
  perform pg_temp.registra('B não vê o histórico de A', n = 0);
  falhou := false;
  begin
    perform public.alterar_necessidade_recebimento(cot1, null);
  exception when others then falhou := true; msg := sqlerrm; end;
  perform pg_temp.registra('B não altera datas da cotação de A', falhou, msg);

  perform pg_temp.como(ua);
  cot_dup := public.duplicar_cotacao(cot1);
  select count(*) into n from public.cotacao_itens where cotacao_id = cot_dup;
  select status into msg from public.cotacoes where id = cot_dup;
  perform pg_temp.registra('duplicar cria rascunho com os itens', n = 2 and msg = 'rascunho', n || ' itens, ' || msg);

  falhou := false;
  begin
    perform public.cancelar_cotacao(cot1);
  exception when others then falhou := true; msg := sqlerrm; end;
  perform pg_temp.registra('cancelar cotação aberta exige motivo', falhou, msg);
  perform public.cancelar_cotacao(cot1, 'Compra adiada');
  select status into msg from public.cotacoes where id = cot1;
  perform pg_temp.registra('cotação cancelada com motivo', msg = 'cancelada', msg);

  perform pg_temp.como(null);
  falhou := false;
  begin
    select count(*) into n from public.produtos;
    falhou := (n = 0);
  exception when others then falhou := true; msg := sqlerrm; end;
  perform pg_temp.registra('visitante sem login não lê produtos', falhou, msg);
  falhou := false;
  begin
    select count(*) into n from public.cotacoes;
    falhou := (n = 0);
  exception when others then falhou := true; msg := sqlerrm; end;
  perform pg_temp.registra('visitante sem login não lê cotações', falhou, msg);

  reset role;
end $$;

reset role;

create temp table orgs_teste as
  select id from public.organizations where criado_por in (
    select id from auth.users where email like '%@teste3.conecta.invalid');
delete from public.organizations where id in (select id from orgs_teste);
delete from public.audit_events where organization_id in (select id from orgs_teste);
delete from auth.users where email like '%@teste3.conecta.invalid';

commit;

select n, ok, teste, detalhe from resultado order by n;
