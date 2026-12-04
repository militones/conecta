-- =====================================================================
-- CONECTA — Etapa 5: pedidos a partir do mapa de compras.
-- Rodar uma única vez no Supabase (SQL Editor > Run), depois da Etapa 4.
--
-- O navegador só diz "quantas embalagens de qual fornecedor para qual
-- item". Preço, embalagem, estoque, mínimo, frete e totais são lidos e
-- recalculados AQUI, a partir da proposta gravada. Cada fornecedor vê só
-- o próprio pedido (pelo mesmo link da cotação) e confirma ou recusa.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Tabelas
-- ---------------------------------------------------------------------
create table public.pedidos (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  cotacao_id uuid not null references public.cotacoes (id) on delete cascade,
  fornecedor_id uuid not null references public.fornecedores (id),
  proposta_id uuid not null references public.propostas (id),
  proposta_versao int not null,
  numero int not null,
  status text not null default 'emitido' check (status in ('emitido', 'confirmado', 'recusado', 'cancelado')),
  mercadoria_centavos bigint not null check (mercadoria_centavos > 0),
  frete_centavos bigint not null check (frete_centavos >= 0),
  total_centavos bigint not null,
  pedido_minimo_centavos bigint not null,
  pagamento text,
  -- Data 3 no pedido: da proposta; o vendedor confirma (ou informa, se estava pendente).
  entrega_prevista date,
  observacoes text check (observacoes is null or char_length(observacoes) <= 500),
  criado_por uuid not null references auth.users (id),
  criado_em timestamptz not null default now(),
  respondido_em timestamptz,
  respondido_por_nome text check (respondido_por_nome is null or char_length(respondido_por_nome) <= 120),
  resposta_vendedor text check (resposta_vendedor is null or char_length(resposta_vendedor) <= 300),
  cancelado_em timestamptz,
  motivo_cancelamento text check (motivo_cancelamento is null or char_length(motivo_cancelamento) <= 300),
  unique (organization_id, numero),
  check (total_centavos = mercadoria_centavos + frete_centavos)
);
create index on public.pedidos (cotacao_id);
create index on public.pedidos (organization_id, criado_em desc);

create table public.pedido_itens (
  pedido_id uuid not null references public.pedidos (id) on delete cascade,
  item_id uuid not null references public.cotacao_itens (id),
  cotacao_id uuid not null references public.cotacoes (id) on delete cascade,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  -- Cópia do que foi comprado (não muda se o catálogo ou a proposta mudarem).
  descricao text not null,
  unidade text not null,
  marca text,
  unidades_por_embalagem int not null check (unidades_por_embalagem >= 1),
  embalagens int not null check (embalagens >= 1),
  unidades int not null check (unidades = embalagens * unidades_por_embalagem),
  preco_embalagem_centavos bigint not null check (preco_embalagem_centavos >= 1),
  subtotal_centavos bigint not null check (subtotal_centavos = embalagens * preco_embalagem_centavos),
  entrega_prevista date,
  primary key (pedido_id, item_id)
);
create index on public.pedido_itens (cotacao_id);

alter table public.notificacoes drop constraint notificacoes_tipo_check;
alter table public.notificacoes add constraint notificacoes_tipo_check check (tipo in (
  'convite_aberto', 'proposta_recebida', 'proposta_atualizada', 'proposta_recusada',
  'pedido_confirmado', 'pedido_recusado'));

-- Depois de um fechamento parcial, os demais vendedores ainda podem
-- responder até o prazo (os itens já comprados só deixam de aparecer no mapa).
create or replace function private.aceita_respostas(c public.cotacoes)
returns boolean
language sql
stable
set search_path = ''
as $$
  select c.status in ('aberta', 'recebendo', 'parcialmente_fechada') and c.responder_ate > now();
$$;

-- ---------------------------------------------------------------------
-- Situação da cotação conforme os pedidos ativos (emitido/confirmado)
-- ---------------------------------------------------------------------
create or replace function private.atualizar_fechamento(cot uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  ativos int;
  faltando int;
  tem_proposta boolean;
  st text;
begin
  select status into st from public.cotacoes where id = cot;
  if st in ('cancelada', 'rascunho') then
    return;
  end if;
  select count(*) into ativos from public.pedidos where cotacao_id = cot and status in ('emitido', 'confirmado');
  select count(*) into faltando
    from public.cotacao_itens i
   where i.cotacao_id = cot
     and i.quantidade > coalesce((
           select sum(pi.unidades) from public.pedido_itens pi join public.pedidos p on p.id = pi.pedido_id
            where pi.item_id = i.id and p.status in ('emitido', 'confirmado')), 0);
  tem_proposta := exists (select 1 from public.propostas where cotacao_id = cot);
  update public.cotacoes
     set status = case when ativos = 0 then (case when tem_proposta then 'recebendo' else 'aberta' end)
                       when faltando = 0 then 'concluida'
                       else 'parcialmente_fechada' end
   where id = cot;
end;
$$;
revoke all on function private.atualizar_fechamento(uuid) from public;

-- ---------------------------------------------------------------------
-- RLS: leitura por quem compra na filial; escrita só por RPC.
-- ---------------------------------------------------------------------
alter table public.pedidos enable row level security;
alter table public.pedido_itens enable row level security;
create policy "pedido: vê quem vê a cotação" on public.pedidos
  for select to authenticated using (private.pode_ver_cotacao(cotacao_id));
create policy "pedido item: vê quem vê a cotação" on public.pedido_itens
  for select to authenticated using (private.pode_ver_cotacao(cotacao_id));
revoke all on public.pedidos, public.pedido_itens from anon, authenticated;
grant select on public.pedidos, public.pedido_itens to authenticated;

create trigger auditar after insert or update or delete on public.pedidos
  for each row execute function private.auditar();

-- ---------------------------------------------------------------------
-- Comprador: emitir pedidos a partir da seleção do mapa
-- p_selecao: [{ "item_id": uuid, "fornecedor_id": uuid, "proposta_versao": int, "embalagens": int }, ...]
-- p_versao: versão da cotação que o mapa usou (evita fechar sobre dados velhos).
-- ---------------------------------------------------------------------
create or replace function public.emitir_pedidos(p_cotacao uuid, p_versao int, p_selecao jsonb, p_observacoes text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  c public.cotacoes := private.carregar_cotacao(p_cotacao);
  hoje date;
  s jsonb;
  forn uuid;
  pr public.propostas;
  f public.fornecedores;
  ped uuid;
  num int;
  merc bigint;
  criados jsonb := '[]'::jsonb;
  i_id uuid; i_qtd int; i_regra text; i_marcas text[]; i_desc text; i_un text;
  pi_ public.proposta_itens;
  emb bigint; ja bigint; nova bigint;
  vistos text[] := '{}';
begin
  if c.status not in ('aberta', 'recebendo', 'analise', 'negociacao', 'aprovacao', 'parcialmente_fechada') then
    raise exception 'Esta cotação não pode gerar pedidos (situação: %)', c.status using errcode = '22023';
  end if;
  if p_versao is distinct from c.versao then
    raise exception 'A cotação mudou desde que o mapa foi aberto. Recarregue o mapa.' using errcode = '22023';
  end if;
  if p_selecao is null or jsonb_typeof(p_selecao) <> 'array' or jsonb_array_length(p_selecao) = 0 then
    raise exception 'Selecione pelo menos um item no mapa' using errcode = '22023';
  end if;
  if jsonb_array_length(p_selecao) > 20000 then
    raise exception 'Seleção grande demais' using errcode = '54000';
  end if;
  if char_length(coalesce(p_observacoes, '')) > 500 then
    raise exception 'Observações: máximo de 500 caracteres' using errcode = '22023';
  end if;
  hoje := (now() at time zone c.fuso)::date;

  -- Valida o formato de cada linha antes de qualquer gravação.
  for s in select value from jsonb_array_elements(p_selecao) loop
    if jsonb_typeof(s) <> 'object'
       or coalesce(s ->> 'item_id', '') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
       or coalesce(s ->> 'fornecedor_id', '') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      raise exception 'Seleção inválida' using errcode = '22023';
    end if;
    perform private.j_int(s, 'embalagens', 'Quantidade de embalagens', 1, 10000000);
    perform private.j_int(s, 'proposta_versao', 'Versão da proposta', 1, 1000000);
    if (s ->> 'item_id') || '|' || (s ->> 'fornecedor_id') = any (vistos) then
      raise exception 'Item repetido para o mesmo fornecedor na seleção' using errcode = '22023';
    end if;
    vistos := vistos || ((s ->> 'item_id') || '|' || (s ->> 'fornecedor_id'));
  end loop;

  -- Um pedido por fornecedor.
  for forn in select distinct (value ->> 'fornecedor_id')::uuid from jsonb_array_elements(p_selecao) loop
    select * into f from public.fornecedores where id = forn and organization_id = c.organization_id;
    select * into pr from public.propostas where cotacao_id = c.id and fornecedor_id = forn for share;
    if f.id is null or pr.id is null or pr.situacao <> 'enviada' then
      raise exception 'Fornecedor sem proposta válida nesta cotação' using errcode = '22023';
    end if;
    if pr.valida_ate is not null and pr.valida_ate < hoje then
      raise exception 'A proposta de % venceu em %', f.empresa, to_char(pr.valida_ate, 'DD/MM/YYYY') using errcode = '22023';
    end if;
    if pr.pedido_minimo_centavos is null or pr.frete_centavos is null then
      raise exception '% não informou pedido mínimo e frete; peça para completar a proposta', f.empresa using errcode = '22023';
    end if;

    perform pg_advisory_xact_lock(hashtext('pedido:' || c.organization_id::text));
    select coalesce(max(numero), 0) + 1 into num from public.pedidos where organization_id = c.organization_id;
    insert into public.pedidos (organization_id, cotacao_id, fornecedor_id, proposta_id, proposta_versao, numero,
                                mercadoria_centavos, frete_centavos, total_centavos, pedido_minimo_centavos,
                                pagamento, entrega_prevista, observacoes, criado_por)
    values (c.organization_id, c.id, forn, pr.id, pr.versao, num, 1, pr.frete_centavos, 1 + pr.frete_centavos,
            pr.pedido_minimo_centavos, pr.pagamento, pr.entrega_prevista, nullif(trim(p_observacoes), ''), auth.uid())
    returning id into ped;

    merc := 0;
    for s in select value from jsonb_array_elements(p_selecao) where (value ->> 'fornecedor_id')::uuid = forn loop
      if (s ->> 'proposta_versao')::int <> pr.versao then
        raise exception '% atualizou a proposta depois que o mapa foi aberto. Recarregue o mapa.', f.empresa using errcode = '22023';
      end if;
      i_id := null;
      select i.id, i.quantidade, i.regra_marca, i.marcas_aceitas, p.descricao, p.unidade
        into i_id, i_qtd, i_regra, i_marcas, i_desc, i_un
        from public.cotacao_itens i join public.produtos p on p.id = i.produto_id
       where i.id = (s ->> 'item_id')::uuid and i.cotacao_id = c.id
         for update of i;
      if i_id is null then
        raise exception 'Item não pertence a esta cotação' using errcode = '22023';
      end if;
      select * into pi_ from public.proposta_itens where proposta_id = pr.id and item_id = i_id;
      if pi_.item_id is null or not pi_.disponivel then
        raise exception '% não ofertou "%"', f.empresa, i_desc using errcode = '22023';
      end if;
      if pi_.estoque_unidades is null then
        raise exception '% não informou estoque de "%"', f.empresa, i_desc using errcode = '22023';
      end if;
      if i_regra = 'obrigatoria' and (pi_.marca is null or not exists (
           select 1 from unnest(i_marcas) m where lower(trim(m)) = lower(pi_.marca))) then
        raise exception '"%": a marca ofertada por % não está entre as aceitas', i_desc, f.empresa using errcode = '22023';
      end if;
      emb := (s ->> 'embalagens')::bigint;
      nova := emb * pi_.unidades_por_embalagem;
      if nova > pi_.estoque_unidades then
        raise exception '"%": % un. excede o estoque ofertado por % (% un.)', i_desc, nova, f.empresa, pi_.estoque_unidades using errcode = '22023';
      end if;
      select coalesce(sum(x.unidades), 0) into ja
        from public.pedido_itens x join public.pedidos p on p.id = x.pedido_id
       where x.item_id = i_id and p.status in ('emitido', 'confirmado');
      if ja + nova > i_qtd then
        raise exception '"%": % un. passa da necessidade (% un., já pedidas %). Para comprar a mais, altere a quantidade da cotação com motivo.',
          i_desc, nova, i_qtd, ja using errcode = '22023';
      end if;
      insert into public.pedido_itens (pedido_id, item_id, cotacao_id, organization_id, descricao, unidade, marca,
                                       unidades_por_embalagem, embalagens, unidades, preco_embalagem_centavos, subtotal_centavos, entrega_prevista)
      values (ped, i_id, c.id, c.organization_id, i_desc, i_un, pi_.marca, pi_.unidades_por_embalagem, emb, nova,
              pi_.preco_embalagem_centavos, emb * pi_.preco_embalagem_centavos, pi_.entrega_prevista);
      merc := merc + emb * pi_.preco_embalagem_centavos;
    end loop;

    if merc < pr.pedido_minimo_centavos then
      raise exception 'Pedido para % (R$ %) abaixo do mínimo de R$ %', f.empresa,
        replace(to_char(merc / 100.0, 'FM999999999990.00'), '.', ','),
        replace(to_char(pr.pedido_minimo_centavos / 100.0, 'FM999999999990.00'), '.', ',')
        using errcode = '22023';
    end if;
    update public.pedidos set mercadoria_centavos = merc, total_centavos = merc + frete_centavos where id = ped;
    criados := criados || jsonb_build_object('id', ped, 'numero', num, 'fornecedor', f.empresa, 'total_centavos', merc + pr.frete_centavos);
  end loop;

  perform private.atualizar_fechamento(c.id);
  return criados;
end;
$$;

create or replace function public.cancelar_pedido(p_pedido uuid, p_motivo text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  p public.pedidos;
begin
  select * into p from public.pedidos where id = p_pedido for update;
  if p.id is null then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  perform private.carregar_cotacao(p.cotacao_id);
  if p.status not in ('emitido', 'confirmado') then
    raise exception 'Este pedido já foi encerrado' using errcode = '22023';
  end if;
  if char_length(trim(coalesce(p_motivo, ''))) not between 3 and 300 then
    raise exception 'Informe o motivo do cancelamento' using errcode = '22023';
  end if;
  update public.pedidos set status = 'cancelado', cancelado_em = now(), motivo_cancelamento = trim(p_motivo) where id = p.id;
  perform private.atualizar_fechamento(p.cotacao_id);
end;
$$;

-- ---------------------------------------------------------------------
-- Vendedor: ver o próprio pedido (junto do convite) e responder
-- ---------------------------------------------------------------------
create or replace function public.vendedor_pedidos(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  cv public.cotacao_convites := private.convite_valido(p_token);
begin
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', p.id, 'numero', p.numero, 'status', p.status, 'criado_em', p.criado_em,
             'mercadoria_centavos', p.mercadoria_centavos, 'frete_centavos', p.frete_centavos, 'total_centavos', p.total_centavos,
             'pagamento', p.pagamento, 'entrega_prevista', p.entrega_prevista, 'observacoes', p.observacoes,
             'respondido_em', p.respondido_em, 'resposta_vendedor', p.resposta_vendedor,
             'cancelado_em', p.cancelado_em, 'motivo_cancelamento', p.motivo_cancelamento,
             'itens', (select jsonb_agg(jsonb_build_object(
                         'descricao', x.descricao, 'unidade', x.unidade, 'marca', x.marca,
                         'unidades_por_embalagem', x.unidades_por_embalagem, 'embalagens', x.embalagens, 'unidades', x.unidades,
                         'preco_embalagem_centavos', x.preco_embalagem_centavos, 'subtotal_centavos', x.subtotal_centavos,
                         'entrega_prevista', x.entrega_prevista) order by x.descricao)
                         from public.pedido_itens x where x.pedido_id = p.id)) order by p.numero)
      from public.pedidos p
     where p.cotacao_id = cv.cotacao_id and p.fornecedor_id = cv.fornecedor_id), '[]'::jsonb);
end;
$$;

create or replace function public.vendedor_responder_pedido(p_token text, p_pedido uuid, p_aceitar boolean, p_nome text,
                                                            p_entrega date default null, p_mensagem text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  cv public.cotacao_convites := private.convite_valido(p_token);
  p public.pedidos;
  c public.cotacoes;
  f public.fornecedores;
  hoje date;
begin
  select * into p from public.pedidos
   where id = p_pedido and cotacao_id = cv.cotacao_id and fornecedor_id = cv.fornecedor_id for update;
  if p.id is null then
    raise exception 'Pedido não encontrado' using errcode = '22023';
  end if;
  if p.status <> 'emitido' then
    raise exception 'Este pedido já foi respondido ou cancelado' using errcode = '22023';
  end if;
  if p_aceitar is null then
    raise exception 'Escolha confirmar ou recusar' using errcode = '22023';
  end if;
  if char_length(trim(coalesce(p_nome, ''))) not between 2 and 120 then
    raise exception 'Informe seu nome' using errcode = '22023';
  end if;
  if char_length(coalesce(p_mensagem, '')) > 300 then
    raise exception 'Mensagem: máximo de 300 caracteres' using errcode = '22023';
  end if;
  select * into c from public.cotacoes where id = p.cotacao_id;
  select * into f from public.fornecedores where id = p.fornecedor_id;
  hoje := (now() at time zone c.fuso)::date;

  if p_aceitar then
    if coalesce(p_entrega, p.entrega_prevista) is null then
      raise exception 'Informe a data prevista de entrega para confirmar' using errcode = '22023';
    end if;
    if p_entrega is not null and p_entrega < hoje then
      raise exception 'A data de entrega não pode estar no passado' using errcode = '22023';
    end if;
    update public.pedidos
       set status = 'confirmado', entrega_prevista = coalesce(p_entrega, entrega_prevista), respondido_em = now(),
           respondido_por_nome = trim(p_nome), resposta_vendedor = nullif(trim(p_mensagem), '')
     where id = p.id;
    perform private.notificar(c, 'pedido_confirmado',
      f.empresa || ' confirmou o pedido nº ' || p.numero,
      'Entrega prevista ' || to_char(coalesce(p_entrega, p.entrega_prevista), 'DD/MM/YYYY') || ' · cotação nº ' || c.numero);
  else
    update public.pedidos
       set status = 'recusado', respondido_em = now(), respondido_por_nome = trim(p_nome),
           resposta_vendedor = nullif(trim(p_mensagem), '')
     where id = p.id;
    perform private.atualizar_fechamento(c.id);
    perform private.notificar(c, 'pedido_recusado',
      f.empresa || ' recusou o pedido nº ' || p.numero,
      coalesce(nullif(trim(p_mensagem), ''), 'Sem motivo informado') || ' · os itens voltaram para o mapa');
  end if;
end;
$$;

revoke all on function public.emitir_pedidos(uuid, int, jsonb, text) from public, anon;
revoke all on function public.cancelar_pedido(uuid, text) from public, anon;
revoke all on function public.vendedor_pedidos(text) from public;
revoke all on function public.vendedor_responder_pedido(text, uuid, boolean, text, date, text) from public;
grant execute on function public.emitir_pedidos(uuid, int, jsonb, text) to authenticated;
grant execute on function public.cancelar_pedido(uuid, text) to authenticated;
grant execute on function public.vendedor_pedidos(text) to anon, authenticated;
grant execute on function public.vendedor_responder_pedido(text, uuid, boolean, text, date, text) to anon, authenticated;
