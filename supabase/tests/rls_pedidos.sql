-- =====================================================================
-- Testes de segurança da Etapa 5 (pedidos a partir do mapa).
-- Rodar no Supabase DEPOIS da migration 20261206000001_pedidos.sql:
-- SQL Editor > New query > cole tudo > Run.
-- Cria dados de teste, simula cada usuário e o vendedor sem login, e
-- APAGA tudo no final. Resultado esperado: todas as linhas com ok = true.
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

create function pg_temp.sel(it uuid, f uuid, pv int, emb int) returns jsonb language sql as $$
  select jsonb_build_object('item_id', it, 'fornecedor_id', f, 'proposta_versao', pv, 'embalagens', emb) $$;

insert into auth.users (id, instance_id, aud, role, email, email_confirmed_at, raw_user_meta_data, created_at, updated_at)
select ('00000000-0000-4000-8000-0000000005' || x)::uuid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
       x || '@teste5.conecta.invalid', now(), jsonb_build_object('nome', 'Teste ' || x, 'termos_versao', 'teste'), now(), now()
from unnest(array['0a', '0b', '0c', '0d']) as x;

do $$
declare
  ua uuid := '00000000-0000-4000-8000-00000000050a';
  ub uuid := '00000000-0000-4000-8000-00000000050b';
  uc uuid := '00000000-0000-4000-8000-00000000050c';
  ud uuid := '00000000-0000-4000-8000-00000000050d';
  org_a uuid; matriz_a uuid; centro_a uuid;
  p1 uuid; p2 uuid; f1 uuid; f2 uuid; f3 uuid;
  cot uuid; cot2 uuid; arroz uuid; feijao uuid; outro uuid;
  t1 text; t2 text; t3 text; v int;
  r jsonb; j jsonb; ped1 uuid; ped2 uuid; ped3 uuid;
  n int; falhou boolean; msg text; st text; bi bigint;
begin
  perform pg_temp.como(ua);
  org_a := public.criar_empresa('comprador', '11222333000181', 'Mercado A Ltda');
  perform pg_temp.como(ub);
  perform public.criar_empresa('comprador', '11444777000161', 'Mercado B Ltda');

  reset role;
  select id into matriz_a from public.branches where organization_id = org_a and nome = 'Matriz';
  insert into public.branches (organization_id, nome) values (org_a, 'Centro') returning id into centro_a;
  insert into public.memberships (organization_id, user_id, papel, branch_id) values
    (org_a, uc, 'comprador', centro_a), (org_a, ud, 'financeiro', null);

  perform pg_temp.como(ua);
  insert into public.produtos (organization_id, descricao, marca) values (org_a, 'Arroz 5 kg', 'Marca X') returning id into p1;
  insert into public.produtos (organization_id, descricao) values (org_a, 'Feijão 1 kg') returning id into p2;
  insert into public.fornecedores (organization_id, empresa) values (org_a, 'Distribuidora Um') returning id into f1;
  insert into public.fornecedores (organization_id, empresa) values (org_a, 'Atacado Dois') returning id into f2;
  insert into public.fornecedores (organization_id, empresa) values (org_a, 'Sem Condições') returning id into f3;

  insert into public.cotacoes (organization_id, branch_id, nome, responder_ate)
  values (org_a, matriz_a, 'Semanal', now() + interval '2 days') returning id into cot;
  insert into public.cotacao_itens (cotacao_id, produto_id, quantidade, regra_marca, marcas_aceitas)
  values (cot, p1, 240, 'obrigatoria', array['Marca X']) returning id into arroz;
  insert into public.cotacao_itens (cotacao_id, produto_id, quantidade) values (cot, p2, 100) returning id into feijao;
  insert into public.cotacao_destinatarios (cotacao_id, fornecedor_id) values (cot, f1), (cot, f2), (cot, f3);
  perform public.abrir_cotacao(cot);

  insert into public.cotacoes (organization_id, branch_id, nome, responder_ate)
  values (org_a, matriz_a, 'Outra', now() + interval '2 days') returning id into cot2;
  insert into public.cotacao_itens (cotacao_id, produto_id, quantidade) values (cot2, p2, 10) returning id into outro;
  insert into public.cotacao_destinatarios (cotacao_id, fornecedor_id) values (cot2, f1);
  perform public.abrir_cotacao(cot2);

  t1 := public.gerar_link_vendedor(cot, f1);
  t2 := public.gerar_link_vendedor(cot, f2);
  t3 := public.gerar_link_vendedor(cot, f3);
  select versao into v from public.cotacoes where id = cot;

  perform pg_temp.como(null);
  perform public.vendedor_enviar(t1, jsonb_build_object('cotacao_versao', v, 'vendedor_nome', 'Ana',
    'pedido_minimo_centavos', 50000, 'frete_centavos', 2000, 'itens', jsonb_build_array(
      jsonb_build_object('item_id', arroz, 'disponivel', true, 'marca', 'Marca X', 'unidades_por_embalagem', 6, 'preco_embalagem_centavos', 15000, 'estoque_unidades', 300),
      jsonb_build_object('item_id', feijao, 'disponivel', true, 'unidades_por_embalagem', 10, 'preco_embalagem_centavos', 8000, 'estoque_unidades', 50))));
  perform public.vendedor_enviar(t2, jsonb_build_object('cotacao_versao', v, 'vendedor_nome', 'Bia',
    'pedido_minimo_centavos', 0, 'frete_centavos', 0, 'itens', jsonb_build_array(
      jsonb_build_object('item_id', feijao, 'disponivel', true, 'unidades_por_embalagem', 10, 'preco_embalagem_centavos', 9000, 'estoque_unidades', 200))));
  perform public.vendedor_enviar(t3, jsonb_build_object('cotacao_versao', v, 'vendedor_nome', 'Caio', 'itens', jsonb_build_array(
      jsonb_build_object('item_id', feijao, 'disponivel', true, 'unidades_por_embalagem', 10, 'preco_embalagem_centavos', 1000, 'estoque_unidades', 200))));

  -- ---------- Quem pode emitir ----------
  foreach st in array array['B', 'C', 'D', 'anon'] loop
    perform pg_temp.como(case st when 'B' then ub when 'C' then uc when 'D' then ud else null end);
    falhou := false;
    begin
      perform public.emitir_pedidos(cot, v, jsonb_build_array(pg_temp.sel(feijao, f2, 1, 5)));
    exception when others then falhou := true; msg := sqlerrm; end;
    perform pg_temp.registra(st || ' não emite pedido na cotação de A (Matriz)', falhou, msg);
  end loop;

  -- ---------- Regras conferidas no servidor ----------
  perform pg_temp.como(ua);
  falhou := false;
  begin
    perform public.emitir_pedidos(cot, v + 1, jsonb_build_array(pg_temp.sel(feijao, f2, 1, 5)));
  exception when others then falhou := true; msg := sqlerrm; end;
  perform pg_temp.registra('versão da cotação diferente é recusada', falhou, msg);

  falhou := false;
  begin
    perform public.emitir_pedidos(cot, v, jsonb_build_array(pg_temp.sel(feijao, f2, 7, 5)));
  exception when others then falhou := true; msg := sqlerrm; end;
  perform pg_temp.registra('versão de proposta desatualizada é recusada', falhou, msg);

  falhou := false;
  begin
    perform public.emitir_pedidos(cot, v, jsonb_build_array(pg_temp.sel(arroz, f1, 1, 41)));
  exception when others then falhou := true; msg := sqlerrm; end;
  perform pg_temp.registra('passar da necessidade é recusado (246 > 240)', falhou, msg);

  falhou := false;
  begin
    perform public.emitir_pedidos(cot, v, jsonb_build_array(pg_temp.sel(arroz, f1, 1, 40), pg_temp.sel(feijao, f1, 1, 6)));
  exception when others then falhou := true; msg := sqlerrm; end;
  perform pg_temp.registra('passar do estoque ofertado é recusado', falhou, msg);

  falhou := false;
  begin
    perform public.emitir_pedidos(cot, v, jsonb_build_array(pg_temp.sel(feijao, f1, 1, 1)));
  exception when others then falhou := true; msg := sqlerrm; end;
  perform pg_temp.registra('pedido abaixo do mínimo é recusado', falhou, msg);

  falhou := false;
  begin
    perform public.emitir_pedidos(cot, v, jsonb_build_array(pg_temp.sel(feijao, f3, 1, 1)));
  exception when others then falhou := true; msg := sqlerrm; end;
  perform pg_temp.registra('fornecedor sem mínimo/frete informados não recebe pedido', falhou, msg);

  falhou := false;
  begin
    perform public.emitir_pedidos(cot, v, jsonb_build_array(pg_temp.sel(outro, f1, 1, 1)));
  exception when others then falhou := true; msg := sqlerrm; end;
  perform pg_temp.registra('item de outra cotação é recusado', falhou, msg);

  falhou := false;
  begin
    perform public.emitir_pedidos(cot, v, jsonb_build_array(pg_temp.sel(arroz, f2, 1, 1)));
  exception when others then falhou := true; msg := sqlerrm; end;
  perform pg_temp.registra('item que o fornecedor não ofertou é recusado', falhou, msg);

  falhou := false;
  begin
    perform public.emitir_pedidos(cot, v, jsonb_build_array(pg_temp.sel(feijao, f2, 1, 0)));
  exception when others then falhou := true; msg := sqlerrm; end;
  perform pg_temp.registra('zero embalagens é recusado', falhou, msg);

  falhou := false;
  begin
    insert into public.pedidos (organization_id, cotacao_id, fornecedor_id, proposta_id, proposta_versao, numero,
                                mercadoria_centavos, frete_centavos, total_centavos, pedido_minimo_centavos, criado_por)
    select org_a, cot, f2, id, 1, 999, 1, 0, 1, 0, ua from public.propostas where cotacao_id = cot and fornecedor_id = f2;
  exception when others then falhou := true; msg := sqlerrm; end;
  perform pg_temp.registra('comprador não grava pedido direto (só por RPC)', falhou, msg);

  select count(*) into n from public.pedidos where cotacao_id = cot;
  perform pg_temp.registra('tentativas recusadas não deixam pedido', n = 0, n || '');

  -- ---------- Emissão válida: preços vêm da proposta, não do navegador ----------
  r := public.emitir_pedidos(cot, v, jsonb_build_array(
         pg_temp.sel(arroz, f1, 1, 40) || '{"preco_embalagem_centavos": 1}'::jsonb,
         pg_temp.sel(feijao, f2, 1, 5)));
  perform pg_temp.registra('emite um pedido por fornecedor', jsonb_array_length(r) = 2, r::text);
  select id, total_centavos into ped1, bi from public.pedidos where cotacao_id = cot and fornecedor_id = f1;
  perform pg_temp.registra('total calculado no servidor (40 × 150,00 + frete 20,00)', bi = 602000, bi::text);
  select preco_embalagem_centavos into bi from public.pedido_itens where pedido_id = ped1;
  perform pg_temp.registra('preço enviado pelo navegador é ignorado', bi = 15000, bi::text);
  select id into ped2 from public.pedidos where cotacao_id = cot and fornecedor_id = f2;
  select status into st from public.cotacoes where id = cot;
  perform pg_temp.registra('cotação fica "parcialmente fechada"', st = 'parcialmente_fechada', st);

  falhou := false;
  begin
    perform public.emitir_pedidos(cot, v, jsonb_build_array(pg_temp.sel(feijao, f2, 1, 6)));
  exception when others then falhou := true; msg := sqlerrm; end;
  perform pg_temp.registra('soma com pedidos anteriores não passa da necessidade', falhou, msg);

  r := public.emitir_pedidos(cot, v, jsonb_build_array(pg_temp.sel(feijao, f2, 1, 5)));
  select id into ped3 from public.pedidos where cotacao_id = cot and fornecedor_id = f2 and id <> ped2;
  select status into st from public.cotacoes where id = cot;
  perform pg_temp.registra('tudo coberto: cotação "concluída"', st = 'concluida', st);

  -- ---------- Leitura ----------
  select count(*) into n from public.pedidos where cotacao_id = cot;
  perform pg_temp.registra('proprietário vê os pedidos', n = 3, n || '');
  perform pg_temp.como(ub);
  select count(*) into n from public.pedidos;
  perform pg_temp.registra('B não vê pedidos de A', n = 0, n || '');
  select count(*) into n from public.pedido_itens;
  perform pg_temp.registra('B não vê itens de pedidos de A', n = 0, n || '');
  perform pg_temp.como(uc);
  select count(*) into n from public.pedidos;
  perform pg_temp.registra('comprador de outra filial não vê os pedidos', n = 0, n || '');
  perform pg_temp.como(null);
  falhou := false;
  begin
    select count(*) into n from public.pedidos;
    falhou := (n = 0);
  exception when others then falhou := true; msg := sqlerrm; end;
  perform pg_temp.registra('visitante não lê pedidos direto', falhou, msg);

  -- ---------- Vendedor ----------
  j := public.vendedor_pedidos(t1);
  perform pg_temp.registra('vendedor vê só o próprio pedido',
    jsonb_array_length(j) = 1 and position('Feij' in j::text) = 0 and position(f2::text in j::text) = 0, j::text);
  j := public.vendedor_pedidos(t2);
  perform pg_temp.registra('outro vendedor vê os dele', jsonb_array_length(j) = 2);

  falhou := false;
  begin
    perform public.vendedor_responder_pedido(t1, ped2, true, 'Ana', current_date + 2);
  exception when others then falhou := true; msg := sqlerrm; end;
  perform pg_temp.registra('vendedor não responde pedido de outro fornecedor', falhou, msg);

  falhou := false;
  begin
    perform public.vendedor_responder_pedido(t1, ped1, true, 'Ana', null);
  exception when others then falhou := true; msg := sqlerrm; end;
  perform pg_temp.registra('confirmar exige data de entrega quando estava pendente', falhou, msg);

  perform public.vendedor_responder_pedido(t1, ped1, true, 'Ana', current_date + 2, 'Saindo amanhã');
  reset role;
  select status into st from public.pedidos where id = ped1;
  perform pg_temp.registra('vendedor confirma o pedido', st = 'confirmado', st);
  perform pg_temp.como(null);
  falhou := false;
  begin
    perform public.vendedor_responder_pedido(t1, ped1, false, 'Ana');
  exception when others then falhou := true; msg := sqlerrm; end;
  perform pg_temp.registra('pedido já respondido não muda pelo vendedor', falhou, msg);

  perform public.vendedor_responder_pedido(t2, ped3, false, 'Bia', null, 'Sem caminhão');
  reset role;
  select status into st from public.cotacoes where id = cot;
  perform pg_temp.registra('recusa devolve os itens: volta a "parcialmente fechada"', st = 'parcialmente_fechada', st);

  perform pg_temp.como(ua);
  select count(*) into n from public.notificacoes where cotacao_id = cot and tipo in ('pedido_confirmado', 'pedido_recusado');
  perform pg_temp.registra('comprador é avisado da confirmação e da recusa', n = 2, n || '');

  -- ---------- Cancelamento pelo comprador ----------
  falhou := false;
  begin
    perform public.cancelar_pedido(ped2, '');
  exception when others then falhou := true; msg := sqlerrm; end;
  perform pg_temp.registra('cancelar pedido exige motivo', falhou, msg);
  perform pg_temp.como(ub);
  falhou := false;
  begin
    perform public.cancelar_pedido(ped2, 'Tentativa de B');
  exception when others then falhou := true; msg := sqlerrm; end;
  perform pg_temp.registra('B não cancela pedido de A', falhou, msg);
  perform pg_temp.como(ua);
  perform public.cancelar_pedido(ped2, 'Comprado em outro lugar');
  select status into st from public.pedidos where id = ped2;
  perform pg_temp.registra('proprietário cancela pedido com motivo', st = 'cancelado', st);

  reset role;
end $$;

reset role;

create temp table orgs_teste as
  select id from public.organizations where criado_por in (
    select id from auth.users where email like '%@teste5.conecta.invalid');
delete from public.organizations where id in (select id from orgs_teste);
delete from public.audit_events where organization_id in (select id from orgs_teste);
delete from auth.users where email like '%@teste5.conecta.invalid';

commit;

select n, ok, teste, detalhe from resultado order by n;
