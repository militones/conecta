-- =====================================================================
-- Testes de segurança da Etapa 4 (links aos vendedores, propostas, avisos).
-- Rodar no Supabase DEPOIS da migration 20261205000001_propostas.sql:
-- SQL Editor > New query > cole tudo > Run.
-- Cria dados de teste, simula cada usuário (e o vendedor sem login) e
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

-- A = proprietário do Mercado A; B = proprietário do Mercado B;
-- C = comprador de A só na filial Centro; D = financeiro de A.
insert into auth.users (id, instance_id, aud, role, email, email_confirmed_at, raw_user_meta_data, created_at, updated_at)
select ('00000000-0000-4000-8000-0000000004' || x)::uuid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
       x || '@teste4.conecta.invalid', now(), jsonb_build_object('nome', 'Teste ' || x, 'termos_versao', 'teste'), now(), now()
from unnest(array['0a', '0b', '0c', '0d']) as x;

do $$
declare
  ua uuid := '00000000-0000-4000-8000-00000000040a';
  ub uuid := '00000000-0000-4000-8000-00000000040b';
  uc uuid := '00000000-0000-4000-8000-00000000040c';
  ud uuid := '00000000-0000-4000-8000-00000000040d';
  org_a uuid; org_b uuid; matriz_a uuid; centro_a uuid;
  p1 uuid; p2 uuid; f1 uuid; f2 uuid; f3 uuid;
  cot uuid; cot_outra uuid; it1 uuid; it2 uuid; it_outra uuid;
  t1 text; t2 text; t1b text; conv1 uuid;
  j jsonb; r jsonb; base jsonb; versao_cot int;
  n int; falhou boolean; msg text; st text;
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

  -- Cenário: cotação da Matriz com 2 itens (um com marca obrigatória) para F1 e F2.
  perform pg_temp.como(ua);
  insert into public.produtos (organization_id, descricao, marca) values (org_a, 'Arroz 5 kg', 'Marca X') returning id into p1;
  insert into public.produtos (organization_id, descricao) values (org_a, 'Feijão 1 kg') returning id into p2;
  insert into public.fornecedores (organization_id, empresa) values (org_a, 'Distribuidora Um') returning id into f1;
  insert into public.fornecedores (organization_id, empresa) values (org_a, 'Atacado Dois') returning id into f2;
  insert into public.fornecedores (organization_id, empresa) values (org_a, 'Fora da Lista') returning id into f3;

  insert into public.cotacoes (organization_id, branch_id, nome, responder_ate)
  values (org_a, matriz_a, 'Semanal', now() + interval '2 days') returning id into cot;
  insert into public.cotacao_itens (cotacao_id, produto_id, quantidade, regra_marca, marcas_aceitas)
  values (cot, p1, 240, 'obrigatoria', array['Marca X', 'Marca Y']) returning id into it1;
  insert into public.cotacao_itens (cotacao_id, produto_id, quantidade) values (cot, p2, 100) returning id into it2;
  insert into public.cotacao_destinatarios (cotacao_id, fornecedor_id) values (cot, f1), (cot, f2);

  -- Outra cotação (para tentar misturar itens).
  insert into public.cotacoes (organization_id, branch_id, nome, responder_ate)
  values (org_a, matriz_a, 'Outra', now() + interval '2 days') returning id into cot_outra;
  insert into public.cotacao_itens (cotacao_id, produto_id, quantidade) values (cot_outra, p2, 5) returning id into it_outra;
  insert into public.cotacao_destinatarios (cotacao_id, fornecedor_id) values (cot_outra, f1);

  -- ---------- Gerar links ----------
  falhou := false;
  begin
    perform public.gerar_link_vendedor(cot, f1);
  exception when others then falhou := true; msg := sqlerrm; end;
  perform pg_temp.registra('rascunho não gera link', falhou, msg);

  perform public.abrir_cotacao(cot);
  perform public.abrir_cotacao(cot_outra);
  t1 := public.gerar_link_vendedor(cot, f1);
  t2 := public.gerar_link_vendedor(cot, f2);
  perform pg_temp.registra('proprietário gera link (64 hex)', t1 ~ '^[0-9a-f]{64}$' and t2 ~ '^[0-9a-f]{64}$' and t1 <> t2);

  select count(*) into n from public.cotacao_convites where cotacao_id = cot and revogado_em is null;
  perform pg_temp.registra('um convite ativo por fornecedor', n = 2, n || ' ativos');

  falhou := false;
  begin
    perform public.gerar_link_vendedor(cot, f3);
  exception when others then falhou := true; msg := sqlerrm; end;
  perform pg_temp.registra('não gera link para fornecedor fora dos destinatários', falhou, msg);

  falhou := false;
  begin
    execute 'select token_hash from public.cotacao_convites limit 1';
  exception when others then falhou := true; msg := sqlerrm; end;
  perform pg_temp.registra('comprador não lê o hash do link', falhou, msg);

  perform pg_temp.como(ub);
  falhou := false;
  begin
    perform public.gerar_link_vendedor(cot, f1);
  exception when others then falhou := true; msg := sqlerrm; end;
  perform pg_temp.registra('B não gera link na cotação de A', falhou, msg);
  select count(*) into n from public.cotacao_convites;
  perform pg_temp.registra('B não vê convites de A', n = 0, n || ' visíveis');

  perform pg_temp.como(uc);
  falhou := false;
  begin
    perform public.gerar_link_vendedor(cot, f1);
  exception when others then falhou := true; msg := sqlerrm; end;
  perform pg_temp.registra('comprador de outra filial não gera link', falhou, msg);

  perform pg_temp.como(ud);
  falhou := false;
  begin
    perform public.gerar_link_vendedor(cot, f1);
  exception when others then falhou := true; msg := sqlerrm; end;
  perform pg_temp.registra('financeiro não gera link', falhou, msg);

  perform pg_temp.como(null);
  falhou := false;
  begin
    perform public.gerar_link_vendedor(cot, f1);
  exception when others then falhou := true; msg := sqlerrm; end;
  perform pg_temp.registra('visitante não gera link', falhou, msg);

  -- ---------- Vendedor abre o link (sem login) ----------
  j := public.vendedor_abrir(t1);
  perform pg_temp.registra('vendedor abre o próprio convite',
    (j -> 'fornecedor' ->> 'empresa') = 'Distribuidora Um' and jsonb_array_length(j -> 'itens') = 2
    and (j -> 'cotacao' ->> 'aceita_respostas')::boolean);
  perform pg_temp.registra('convite não mostra concorrentes nem outros fornecedores',
    position('Atacado Dois' in j::text) = 0 and position('Fora da Lista' in j::text) = 0);
  perform pg_temp.registra('convite não expõe ids internos da empresa',
    position(org_a::text in j::text) = 0 and position(f1::text in j::text) = 0);

  falhou := false;
  begin
    perform public.vendedor_abrir(repeat('a', 64));
  exception when others then falhou := true; msg := sqlerrm; end;
  perform pg_temp.registra('link inventado é recusado', falhou, msg);
  falhou := false;
  begin
    perform public.vendedor_abrir('x'' or 1=1 --');
  exception when others then falhou := true; msg := sqlerrm; end;
  perform pg_temp.registra('link malformado é recusado', falhou, msg);

  falhou := false;
  begin
    select count(*) into n from public.propostas;
    falhou := (n = 0);
  exception when others then falhou := true; msg := sqlerrm; end;
  perform pg_temp.registra('visitante não lê propostas direto', falhou, msg);
  falhou := false;
  begin
    select count(*) into n from public.cotacao_convites;
    falhou := (n = 0);
  exception when others then falhou := true; msg := sqlerrm; end;
  perform pg_temp.registra('visitante não lê convites direto', falhou, msg);
  falhou := false;
  begin
    insert into public.propostas (cotacao_id, fornecedor_id, organization_id, situacao, vendedor_nome, cotacao_versao)
    values (cot, f1, org_a, 'enviada', 'Forjado', 1);
  exception when others then falhou := true; msg := sqlerrm; end;
  perform pg_temp.registra('visitante não grava proposta direto', falhou, msg);

  -- ---------- Vendedor envia proposta ----------
  versao_cot := (j -> 'cotacao' ->> 'versao')::int;
  base := jsonb_build_object('cotacao_versao', versao_cot, 'vendedor_nome', 'João Vendedor',
    'pedido_minimo_centavos', 50000, 'frete_centavos', 0, 'pagamento', '28 dias',
    'entrega_prevista', to_char(current_date + 3, 'YYYY-MM-DD'), 'valida_ate', to_char(current_date + 7, 'YYYY-MM-DD'));

  falhou := false;
  begin
    perform public.vendedor_enviar(t1, base || jsonb_build_object('itens', jsonb_build_array(
      jsonb_build_object('item_id', it1, 'disponivel', true, 'marca', 'Marca Z', 'unidades_por_embalagem', 6, 'preco_embalagem_centavos', 15000))));
  exception when others then falhou := true; msg := sqlerrm; end;
  perform pg_temp.registra('marca fora das aceitas é recusada (obrigatória)', falhou, msg);

  falhou := false;
  begin
    perform public.vendedor_enviar(t1, base || jsonb_build_object('itens', jsonb_build_array(
      jsonb_build_object('item_id', it_outra, 'disponivel', true, 'unidades_por_embalagem', 1, 'preco_embalagem_centavos', 100))));
  exception when others then falhou := true; msg := sqlerrm; end;
  perform pg_temp.registra('item de outra cotação é recusado', falhou, msg);

  falhou := false;
  begin
    perform public.vendedor_enviar(t1, base || jsonb_build_object('itens', jsonb_build_array(
      jsonb_build_object('item_id', it2, 'disponivel', true, 'unidades_por_embalagem', 1, 'preco_embalagem_centavos', -5))));
  exception when others then falhou := true; msg := sqlerrm; end;
  perform pg_temp.registra('preço negativo é recusado', falhou, msg);

  falhou := false;
  begin
    perform public.vendedor_enviar(t1, base || jsonb_build_object('itens', jsonb_build_array(
      jsonb_build_object('item_id', it2, 'disponivel', true, 'unidades_por_embalagem', 1, 'preco_embalagem_centavos', '10; drop table x'))));
  exception when others then falhou := true; msg := sqlerrm; end;
  perform pg_temp.registra('preço como texto é recusado', falhou, msg);

  falhou := false;
  begin
    perform public.vendedor_enviar(t1, base || jsonb_build_object('itens', jsonb_build_array(
      jsonb_build_object('item_id', it2, 'disponivel', true, 'unidades_por_embalagem', 1, 'preco_embalagem_centavos', 12.5))));
  exception when others then falhou := true; msg := sqlerrm; end;
  perform pg_temp.registra('centavos fracionados são recusados', falhou, msg);

  falhou := false;
  begin
    perform public.vendedor_enviar(t1, base || jsonb_build_object('itens', jsonb_build_array(
      jsonb_build_object('item_id', it2, 'disponivel', true, 'unidades_por_embalagem', 1, 'preco_embalagem_centavos', 100),
      jsonb_build_object('item_id', it2, 'disponivel', false))));
  exception when others then falhou := true; msg := sqlerrm; end;
  perform pg_temp.registra('item repetido é recusado', falhou, msg);

  falhou := false;
  begin
    perform public.vendedor_enviar(t1, base || jsonb_build_object('entrega_prevista', '2001-01-01', 'itens', jsonb_build_array(
      jsonb_build_object('item_id', it2, 'disponivel', false))));
  exception when others then falhou := true; msg := sqlerrm; end;
  perform pg_temp.registra('entrega no passado é recusada', falhou, msg);

  falhou := false;
  begin
    perform public.vendedor_enviar(t1, base || jsonb_build_object('cotacao_versao', versao_cot + 5, 'itens', jsonb_build_array(
      jsonb_build_object('item_id', it2, 'disponivel', false))));
  exception when others then falhou := true; msg := sqlerrm; end;
  perform pg_temp.registra('proposta sobre versão diferente da cotação é recusada', falhou, msg);

  reset role;
  select count(*) into n from public.propostas where cotacao_id = cot;
  perform pg_temp.registra('envios recusados não deixam proposta pela metade', n = 0, n || ' propostas');

  perform pg_temp.como(null);
  r := public.vendedor_enviar(t1, base || jsonb_build_object('itens', jsonb_build_array(
    jsonb_build_object('item_id', it1, 'disponivel', true, 'marca', 'marca y', 'unidades_por_embalagem', 6,
                       'preco_embalagem_centavos', 15000, 'estoque_unidades', 120),
    jsonb_build_object('item_id', it2, 'disponivel', false))));
  perform pg_temp.registra('vendedor envia proposta válida', (r ->> 'versao')::int = 1 and (r ->> 'itens')::int = 2, r::text);

  reset role;
  select status into st from public.cotacoes where id = cot;
  perform pg_temp.registra('cotação passa a "recebendo"', st = 'recebendo', st);
  select count(*) into n from public.proposta_itens pi join public.propostas p on p.id = pi.proposta_id
   where p.cotacao_id = cot and pi.estoque_unidades = 120 and pi.preco_embalagem_centavos = 15000;
  perform pg_temp.registra('itens gravados com os valores enviados', n = 1, n || '');

  -- F2 não vê a proposta de F1.
  perform pg_temp.como(null);
  j := public.vendedor_abrir(t2);
  perform pg_temp.registra('outro vendedor não vê a proposta do concorrente',
    j -> 'proposta' = 'null'::jsonb and position('15000' in j::text) = 0);

  -- Reenvio sobe a versão e guarda histórico.
  r := public.vendedor_enviar(t1, base || jsonb_build_object('itens', jsonb_build_array(
    jsonb_build_object('item_id', it2, 'disponivel', true, 'unidades_por_embalagem', 10, 'preco_embalagem_centavos', 7990))));
  perform pg_temp.registra('reenvio sobe a versão da proposta', (r ->> 'versao')::int = 2, r::text);
  reset role;
  select count(*) into n from public.proposta_envios e join public.propostas p on p.id = e.proposta_id where p.cotacao_id = cot;
  perform pg_temp.registra('cada envio fica no histórico', n = 2, n || ' envios');

  -- ---------- Leitura pelo comprador ----------
  perform pg_temp.como(ua);
  select count(*) into n from public.propostas where cotacao_id = cot;
  perform pg_temp.registra('proprietário vê a proposta', n = 1, n || '');
  perform pg_temp.como(ub);
  select count(*) into n from public.propostas;
  perform pg_temp.registra('B não vê propostas de A', n = 0, n || '');
  select count(*) into n from public.proposta_itens;
  perform pg_temp.registra('B não vê itens de propostas de A', n = 0, n || '');
  perform pg_temp.como(uc);
  select count(*) into n from public.propostas where cotacao_id = cot;
  perform pg_temp.registra('comprador de outra filial não vê a proposta', n = 0, n || '');
  perform pg_temp.como(ud);
  select count(*) into n from public.propostas where cotacao_id = cot;
  perform pg_temp.registra('financeiro não vê a proposta', n = 0, n || '');

  -- ---------- Avisos ----------
  perform pg_temp.como(ua);
  select count(*) into n from public.notificacoes where cotacao_id = cot;
  -- F1 abriu, F2 abriu, F1 enviou, F1 atualizou.
  perform pg_temp.registra('proprietário recebe avisos (abriu, enviou, atualizou)', n = 4, n || ' avisos');
  perform pg_temp.como(uc);
  select count(*) into n from public.notificacoes;
  perform pg_temp.registra('comprador de outra filial não recebe aviso', n = 0, n || '');
  perform pg_temp.como(ub);
  select count(*) into n from public.notificacoes;
  perform pg_temp.registra('B não vê avisos de A', n = 0, n || '');
  falhou := false;
  begin
    update public.notificacoes set titulo = 'x';
  exception when others then falhou := true; msg := sqlerrm; end;
  perform pg_temp.registra('ninguém edita aviso direto', falhou, msg);
  perform pg_temp.como(ua);
  perform public.marcar_avisos_lidos(null);
  select count(*) into n from public.notificacoes where lida_em is null;
  perform pg_temp.registra('marcar avisos como lidos', n = 0, n || ' não lidos');

  -- ---------- Mudança da cotação depois da proposta ----------
  perform public.alterar_quantidade(it2, 120, 'Aumento de demanda');
  perform pg_temp.como(null);
  j := public.vendedor_abrir(t1);
  perform pg_temp.registra('vendedor vê a nova versão e a mudança',
    (j -> 'cotacao' ->> 'versao')::int = versao_cot + 1 and jsonb_array_length(j -> 'mudancas') = 1
    and position('Aumento de demanda' in j::text) = 0);
  falhou := false;
  begin
    perform public.vendedor_enviar(t1, base || jsonb_build_object('itens', jsonb_build_array(jsonb_build_object('item_id', it2, 'disponivel', false))));
  exception when others then falhou := true; msg := sqlerrm; end;
  perform pg_temp.registra('envio com versão antiga pede para recarregar', falhou, msg);

  -- ---------- Recusa ----------
  r := public.vendedor_enviar(t2, jsonb_build_object('cotacao_versao', versao_cot + 1, 'vendedor_nome', 'Maria', 'recusar', true,
                                                     'motivo_recusa', 'Sem estoque esta semana'));
  reset role;
  select situacao into st from public.propostas where cotacao_id = cot and fornecedor_id = f2;
  perform pg_temp.registra('vendedor pode recusar a cotação', st = 'recusada', st);

  -- ---------- Novo link invalida o anterior; revogar ----------
  perform pg_temp.como(ua);
  t1b := public.gerar_link_vendedor(cot, f1);
  perform pg_temp.como(null);
  falhou := false;
  begin
    perform public.vendedor_abrir(t1);
  exception when others then falhou := true; msg := sqlerrm; end;
  perform pg_temp.registra('gerar novo link invalida o anterior', falhou, msg);
  j := public.vendedor_abrir(t1b);
  perform pg_temp.registra('novo link mantém a proposta já enviada', (j -> 'proposta' ->> 'versao')::int = 2);

  perform pg_temp.como(ua);
  select id into conv1 from public.cotacao_convites where cotacao_id = cot and fornecedor_id = f1 and revogado_em is null;
  perform public.revogar_link_vendedor(conv1);
  perform pg_temp.como(null);
  falhou := false;
  begin
    perform public.vendedor_abrir(t1b);
  exception when others then falhou := true; msg := sqlerrm; end;
  perform pg_temp.registra('link revogado deixa de funcionar', falhou, msg);

  -- ---------- Prazo encerrado e cancelamento ----------
  reset role;
  update public.cotacoes set responder_ate = now() - interval '1 minute' where id = cot;
  perform pg_temp.como(null);
  j := public.vendedor_abrir(t2);
  perform pg_temp.registra('depois do prazo o link abre só para leitura', not (j -> 'cotacao' ->> 'aceita_respostas')::boolean);
  falhou := false;
  begin
    perform public.vendedor_enviar(t2, jsonb_build_object('cotacao_versao', versao_cot + 1, 'vendedor_nome', 'Maria', 'recusar', true));
  exception when others then falhou := true; msg := sqlerrm; end;
  perform pg_temp.registra('depois do prazo não aceita envio', falhou, msg);

  reset role;
  update public.cotacoes set responder_ate = now() + interval '1 day' where id = cot;
  perform pg_temp.como(ua);
  perform public.cancelar_cotacao(cot, 'Teste de cancelamento');
  perform pg_temp.como(null);
  j := public.vendedor_abrir(t2);
  perform pg_temp.registra('cotação cancelada aparece como cancelada ao vendedor', (j -> 'cotacao' ->> 'status') = 'cancelada');
  falhou := false;
  begin
    perform public.vendedor_enviar(t2, jsonb_build_object('cotacao_versao', versao_cot + 2, 'vendedor_nome', 'Maria', 'recusar', true));
  exception when others then falhou := true; msg := sqlerrm; end;
  perform pg_temp.registra('cotação cancelada não aceita envio', falhou, msg);

  reset role;
end $$;

reset role;

create temp table orgs_teste as
  select id from public.organizations where criado_por in (
    select id from auth.users where email like '%@teste4.conecta.invalid');
delete from public.organizations where id in (select id from orgs_teste);
delete from public.audit_events where organization_id in (select id from orgs_teste);
delete from auth.users where email like '%@teste4.conecta.invalid';

commit;

select n, ok, teste, detalhe from resultado order by n;
