-- =====================================================================
-- CONECTA — Etapa 4: links privados aos vendedores, propostas e avisos.
-- Rodar uma única vez no Supabase (SQL Editor > Run), depois da Etapa 3.
--
-- O vendedor NÃO tem conta: recebe um link secreto (o banco guarda só o
-- hash) e responde pelo celular. Ele só chega aos dados pelas funções
-- vendedor_abrir / vendedor_enviar, que conferem o link a cada chamada e
-- devolvem apenas o convite dele — nunca concorrentes, preços de outros
-- ou dados internos da empresa compradora.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Tabelas
-- ---------------------------------------------------------------------
create table public.cotacao_convites (
  id uuid primary key default gen_random_uuid(),
  cotacao_id uuid not null references public.cotacoes (id) on delete cascade,
  fornecedor_id uuid not null references public.fornecedores (id),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  token_hash text not null unique,
  criado_por uuid not null references auth.users (id),
  criado_em timestamptz not null default now(),
  revogado_em timestamptz,
  primeiro_acesso_em timestamptz,
  ultimo_acesso_em timestamptz,
  acessos int not null default 0,
  foreign key (cotacao_id, fornecedor_id) references public.cotacao_destinatarios (cotacao_id, fornecedor_id) on delete cascade
);
-- No máximo um link válido por fornecedor em cada cotação.
create unique index cotacao_convites_um_ativo on public.cotacao_convites (cotacao_id, fornecedor_id) where revogado_em is null;
create index on public.cotacao_convites (organization_id, criado_em desc);

-- Uma proposta por fornecedor por cotação; cada reenvio sobe a versão
-- (o conteúdo anterior fica em proposta_envios, que é imutável).
create table public.propostas (
  id uuid primary key default gen_random_uuid(),
  cotacao_id uuid not null references public.cotacoes (id) on delete cascade,
  fornecedor_id uuid not null references public.fornecedores (id),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  situacao text not null check (situacao in ('enviada', 'recusada')),
  motivo_recusa text check (motivo_recusa is null or char_length(motivo_recusa) <= 300),
  vendedor_nome text not null check (char_length(vendedor_nome) between 2 and 120),
  -- Condições do pedido (null = não informado; nunca vira zero).
  pedido_minimo_centavos bigint check (pedido_minimo_centavos is null or pedido_minimo_centavos between 0 and 100000000000),
  frete_centavos bigint check (frete_centavos is null or frete_centavos between 0 and 10000000000),
  pagamento text check (pagamento is null or char_length(pagamento) <= 120),
  -- Data 3: entrega prevista do pedido. null = "pendente de confirmação".
  entrega_prevista date,
  valida_ate date,
  observacoes text check (observacoes is null or char_length(observacoes) <= 1000),
  versao int not null default 1,
  -- Versão da cotação que o vendedor viu ao enviar.
  cotacao_versao int not null,
  enviada_em timestamptz not null default now(),
  criado_em timestamptz not null default now(),
  unique (cotacao_id, fornecedor_id),
  foreign key (cotacao_id, fornecedor_id) references public.cotacao_destinatarios (cotacao_id, fornecedor_id) on delete cascade
);
create index on public.propostas (organization_id);

create table public.proposta_itens (
  proposta_id uuid not null references public.propostas (id) on delete cascade,
  item_id uuid not null references public.cotacao_itens (id) on delete cascade,
  cotacao_id uuid not null references public.cotacoes (id) on delete cascade,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  disponivel boolean not null,
  marca text check (marca is null or char_length(marca) <= 80),
  unidades_por_embalagem int check (unidades_por_embalagem is null or unidades_por_embalagem between 1 and 100000),
  preco_embalagem_centavos bigint check (preco_embalagem_centavos is null or preco_embalagem_centavos between 1 and 10000000000),
  -- null = estoque não informado (pendência), nunca "ilimitado".
  estoque_unidades int check (estoque_unidades is null or estoque_unidades between 0 and 100000000),
  -- Entrega específica do item (null = usa a do pedido).
  entrega_prevista date,
  observacao text check (observacao is null or char_length(observacao) <= 300),
  primary key (proposta_id, item_id),
  check (not disponivel or (unidades_por_embalagem is not null and preco_embalagem_centavos is not null))
);
create index on public.proposta_itens (cotacao_id);

-- Histórico imutável de cada envio (o que o vendedor mandou, exatamente).
create table public.proposta_envios (
  id bigint generated always as identity primary key,
  proposta_id uuid not null references public.propostas (id) on delete cascade,
  cotacao_id uuid not null references public.cotacoes (id) on delete cascade,
  organization_id uuid not null,
  versao int not null,
  cotacao_versao int not null,
  dados jsonb not null,
  criado_em timestamptz not null default now()
);
create index on public.proposta_envios (proposta_id, id);

-- Avisos dentro do sistema (sino). Cada pessoa vê só os próprios.
create table public.notificacoes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  tipo text not null check (tipo in ('convite_aberto', 'proposta_recebida', 'proposta_atualizada', 'proposta_recusada')),
  titulo text not null check (char_length(titulo) <= 200),
  texto text check (texto is null or char_length(texto) <= 300),
  cotacao_id uuid references public.cotacoes (id) on delete cascade,
  criado_em timestamptz not null default now(),
  lida_em timestamptz
);
create index on public.notificacoes (user_id, criado_em desc);
create index notificacoes_nao_lidas on public.notificacoes (user_id) where lida_em is null;

-- ---------------------------------------------------------------------
-- Auxiliares (schema privado, fora da API)
-- ---------------------------------------------------------------------
create or replace function private.hash_token(p text)
returns text
language sql
immutable
set search_path = ''
as $$
  select encode(sha256(convert_to(coalesce(p, ''), 'UTF8')), 'hex');
$$;

-- Só aceita resposta enquanto aberta/recebendo e antes do prazo.
create or replace function private.aceita_respostas(c public.cotacoes)
returns boolean
language sql
stable
set search_path = ''
as $$
  select c.status in ('aberta', 'recebendo') and c.responder_ate > now();
$$;

-- Confere o link. Mensagem única para não revelar se o link existe.
-- O link continua legível (só leitura) até 30 dias depois do prazo.
create or replace function private.convite_valido(p_token text)
returns public.cotacao_convites
language plpgsql
security definer
set search_path = ''
as $$
declare
  cv public.cotacao_convites;
  st text;
  ra timestamptz;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then
    raise exception 'Link inválido, revogado ou expirado' using errcode = '22023';
  end if;
  select * into cv from public.cotacao_convites where token_hash = private.hash_token(p_token) for update;
  if cv.id is null or cv.revogado_em is not null then
    raise exception 'Link inválido, revogado ou expirado' using errcode = '22023';
  end if;
  select c.status, c.responder_ate into st, ra from public.cotacoes c where c.id = cv.cotacao_id;
  if st is null or st = 'rascunho' or ra is null or now() > ra + interval '30 days' then
    raise exception 'Link inválido, revogado ou expirado' using errcode = '22023';
  end if;
  return cv;
end;
$$;

-- Avisa quem compra para a filial da cotação (proprietários e compradores).
create or replace function private.notificar(c public.cotacoes, p_tipo text, p_titulo text, p_texto text)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.notificacoes (user_id, organization_id, tipo, titulo, texto, cotacao_id)
  select distinct m.user_id, c.organization_id, p_tipo, left(p_titulo, 200), left(p_texto, 300), c.id
    from public.memberships m
   where m.organization_id = c.organization_id
     and m.ativo
     and (m.papel = 'proprietario' or (m.papel = 'comprador' and (m.branch_id is null or m.branch_id = c.branch_id)));
$$;

-- Leitura segura de campos do JSON enviado pelo vendedor (tipo e faixa
-- conferidos; mensagem em português em vez de erro de conversão).
create or replace function private.j_int(j jsonb, campo text, rotulo text, minimo bigint, maximo bigint)
returns bigint
language plpgsql
immutable
set search_path = ''
as $$
declare
  v jsonb := j -> campo;
  n numeric;
begin
  if v is null or jsonb_typeof(v) = 'null' then
    return null;
  end if;
  if jsonb_typeof(v) <> 'number' then
    raise exception '% inválido', rotulo using errcode = '22023';
  end if;
  n := (v #>> '{}')::numeric;
  if n <> trunc(n) or n < minimo or n > maximo then
    raise exception '% inválido', rotulo using errcode = '22023';
  end if;
  return n::bigint;
end;
$$;

create or replace function private.j_texto(j jsonb, campo text, rotulo text, maximo int)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v jsonb := j -> campo;
  t text;
begin
  if v is null or jsonb_typeof(v) = 'null' then
    return null;
  end if;
  if jsonb_typeof(v) <> 'string' then
    raise exception '% inválido', rotulo using errcode = '22023';
  end if;
  t := nullif(trim(regexp_replace(v #>> '{}', '[ \t]+', ' ', 'g')), '');
  if char_length(t) > maximo then
    raise exception '%: máximo de % caracteres', rotulo, maximo using errcode = '22023';
  end if;
  return t;
end;
$$;

create or replace function private.j_data(j jsonb, campo text, rotulo text)
returns date
language plpgsql
immutable
set search_path = ''
as $$
declare
  v jsonb := j -> campo;
  d date;
begin
  if v is null or jsonb_typeof(v) = 'null' then
    return null;
  end if;
  if jsonb_typeof(v) <> 'string' or (v #>> '{}') !~ '^\d{4}-\d{2}-\d{2}$' then
    raise exception '% inválida', rotulo using errcode = '22023';
  end if;
  begin
    d := (v #>> '{}')::date;
  exception when others then
    raise exception '% inválida', rotulo using errcode = '22023';
  end;
  return d;
end;
$$;

create or replace function private.j_bool(j jsonb, campo text, rotulo text)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  v jsonb := j -> campo;
begin
  if v is null or jsonb_typeof(v) = 'null' then
    return null;
  end if;
  if jsonb_typeof(v) <> 'boolean' then
    raise exception '% inválido', rotulo using errcode = '22023';
  end if;
  return (v #>> '{}')::boolean;
end;
$$;

revoke all on function private.hash_token(text) from public;
revoke all on function private.aceita_respostas(public.cotacoes) from public;
revoke all on function private.convite_valido(text) from public;
revoke all on function private.notificar(public.cotacoes, text, text, text) from public;
revoke all on function private.j_int(jsonb, text, text, bigint, bigint) from public;
revoke all on function private.j_texto(jsonb, text, text, int) from public;
revoke all on function private.j_data(jsonb, text, text) from public;
revoke all on function private.j_bool(jsonb, text, text) from public;

-- ---------------------------------------------------------------------
-- RLS: quem compra na filial lê convites e propostas; ninguém escreve
-- direto pela API (só pelas funções abaixo). Visitante não lê nada.
-- ---------------------------------------------------------------------
alter table public.cotacao_convites enable row level security;
alter table public.propostas enable row level security;
alter table public.proposta_itens enable row level security;
alter table public.proposta_envios enable row level security;
alter table public.notificacoes enable row level security;

create policy "convite: vê quem vê a cotação" on public.cotacao_convites
  for select to authenticated using (private.pode_ver_cotacao(cotacao_id));
create policy "proposta: vê quem vê a cotação" on public.propostas
  for select to authenticated using (private.pode_ver_cotacao(cotacao_id));
create policy "proposta item: vê quem vê a cotação" on public.proposta_itens
  for select to authenticated using (private.pode_ver_cotacao(cotacao_id));
create policy "envio: vê quem vê a cotação" on public.proposta_envios
  for select to authenticated using (private.pode_ver_cotacao(cotacao_id));
create policy "aviso: cada um vê os seus" on public.notificacoes
  for select to authenticated
  using (user_id = (select auth.uid()) and private.e_membro(organization_id));

revoke all on public.cotacao_convites, public.propostas, public.proposta_itens, public.proposta_envios, public.notificacoes
  from anon, authenticated;
-- token_hash não é exposto nem para quem compra.
grant select (id, cotacao_id, fornecedor_id, organization_id, criado_por, criado_em, revogado_em,
              primeiro_acesso_em, ultimo_acesso_em, acessos) on public.cotacao_convites to authenticated;
grant select on public.propostas, public.proposta_itens, public.proposta_envios, public.notificacoes to authenticated;

-- ---------------------------------------------------------------------
-- Comprador: gerar e revogar links; marcar avisos como lidos
-- ---------------------------------------------------------------------
-- Gera um link novo (e invalida o anterior do mesmo fornecedor).
-- Devolve o segredo UMA vez; o banco guarda só o hash.
create or replace function public.gerar_link_vendedor(p_cotacao uuid, p_fornecedor uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  c public.cotacoes := private.carregar_cotacao(p_cotacao);
  token text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  if not private.aceita_respostas(c) then
    raise exception 'A cotação não está recebendo propostas (precisa estar aberta e dentro do prazo)' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.cotacao_destinatarios d join public.fornecedores f on f.id = d.fornecedor_id
     where d.cotacao_id = c.id and d.fornecedor_id = p_fornecedor and f.ativo
  ) then
    raise exception 'Fornecedor não está entre os destinatários desta cotação' using errcode = '22023';
  end if;
  if (select count(*) from public.cotacao_convites v
       where v.organization_id = c.organization_id and v.criado_em > now() - interval '1 day') >= 2000 then
    raise exception 'Limite diário de links atingido' using errcode = '54000';
  end if;

  update public.cotacao_convites set revogado_em = now()
   where cotacao_id = c.id and fornecedor_id = p_fornecedor and revogado_em is null;
  insert into public.cotacao_convites (cotacao_id, fornecedor_id, organization_id, token_hash, criado_por)
  values (c.id, p_fornecedor, c.organization_id, private.hash_token(token), auth.uid());
  return token;
end;
$$;

create or replace function public.revogar_link_vendedor(p_convite uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  cot uuid;
begin
  select cotacao_id into cot from public.cotacao_convites where id = p_convite;
  if cot is null then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  perform private.carregar_cotacao(cot);
  update public.cotacao_convites set revogado_em = now() where id = p_convite and revogado_em is null;
end;
$$;

create or replace function public.marcar_avisos_lidos(p_ids uuid[] default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Não autenticado' using errcode = '42501';
  end if;
  update public.notificacoes set lida_em = now()
   where user_id = auth.uid() and lida_em is null and (p_ids is null or id = any (p_ids));
end;
$$;

-- ---------------------------------------------------------------------
-- Vendedor (sem login): abrir o convite e enviar a proposta
-- ---------------------------------------------------------------------
create or replace function public.vendedor_abrir(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  cv public.cotacao_convites := private.convite_valido(p_token);
  c public.cotacoes;
  f public.fornecedores;
  pr public.propostas;
begin
  select * into c from public.cotacoes where id = cv.cotacao_id;
  select * into f from public.fornecedores where id = cv.fornecedor_id;

  update public.cotacao_convites
     set acessos = acessos + 1, ultimo_acesso_em = now(), primeiro_acesso_em = coalesce(primeiro_acesso_em, now())
   where id = cv.id;
  if cv.primeiro_acesso_em is null then
    perform private.notificar(c, 'convite_aberto', f.empresa || ' abriu o convite',
                              'Cotação nº ' || c.numero || ' — ' || c.nome);
  end if;

  select * into pr from public.propostas where cotacao_id = c.id and fornecedor_id = f.id;

  return jsonb_build_object(
    'cotacao', jsonb_build_object(
      'numero', c.numero, 'nome', c.nome, 'status', c.status, 'responder_ate', c.responder_ate, 'fuso', c.fuso,
      'preciso_receber_ate', c.preciso_receber_ate, 'condicoes', c.condicoes, 'observacoes', c.observacoes,
      'versao', c.versao, 'aceita_respostas', private.aceita_respostas(c)),
    'comprador', (
      select jsonb_build_object('empresa', coalesce(o.nome_fantasia, o.razao_social), 'filial', b.nome, 'cidade', b.cidade, 'uf', b.uf)
        from public.organizations o join public.branches b on b.id = c.branch_id
       where o.id = c.organization_id),
    'fornecedor', jsonb_build_object('empresa', f.empresa, 'representante', f.representante),
    'itens', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', i.id, 'descricao', p.descricao, 'marca', p.marca, 'gtin', p.gtin, 'unidade', p.unidade,
               'embalagem_padrao', p.embalagem_padrao, 'quantidade', i.quantidade, 'regra_marca', i.regra_marca,
               'marcas_aceitas', i.marcas_aceitas, 'observacao', i.observacao) order by i.criado_em, i.id)
        from public.cotacao_itens i join public.produtos p on p.id = i.produto_id
       where i.cotacao_id = c.id), '[]'::jsonb),
    'proposta', case when pr.id is null then null else jsonb_build_object(
      'situacao', pr.situacao, 'motivo_recusa', pr.motivo_recusa, 'vendedor_nome', pr.vendedor_nome,
      'pedido_minimo_centavos', pr.pedido_minimo_centavos, 'frete_centavos', pr.frete_centavos, 'pagamento', pr.pagamento,
      'entrega_prevista', pr.entrega_prevista, 'valida_ate', pr.valida_ate, 'observacoes', pr.observacoes,
      'versao', pr.versao, 'cotacao_versao', pr.cotacao_versao, 'enviada_em', pr.enviada_em,
      'itens', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'item_id', pi.item_id, 'disponivel', pi.disponivel, 'marca', pi.marca,
                 'unidades_por_embalagem', pi.unidades_por_embalagem, 'preco_embalagem_centavos', pi.preco_embalagem_centavos,
                 'estoque_unidades', pi.estoque_unidades, 'entrega_prevista', pi.entrega_prevista, 'observacao', pi.observacao))
          from public.proposta_itens pi where pi.proposta_id = pr.id), '[]'::jsonb)) end,
    -- Só a descrição das mudanças (motivos internos do comprador não saem).
    'mudancas', coalesce((
      select jsonb_agg(jsonb_build_object('versao', v.versao, 'descricao', v.descricao, 'criado_em', v.criado_em) order by v.id)
        from public.cotacao_versoes v
       where v.cotacao_id = c.id and v.descricao <> 'Cotação aberta'), '[]'::jsonb)
  );
end;
$$;

create or replace function public.vendedor_enviar(p_token text, p_dados jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  cv public.cotacao_convites := private.convite_valido(p_token);
  c public.cotacoes;
  f public.fornecedores;
  anterior public.propostas;
  pid uuid;
  nova_versao int;
  recusar boolean;
  hoje date;
  it jsonb;
  vistos uuid[] := '{}';
  respondidos int := 0;
  i_id uuid; i_regra text; i_marcas text[]; i_desc text;
  disp boolean; marca text; emb bigint; preco bigint; estoque bigint; entrega date; obs text;
  v_nome text; v_motivo text; v_min bigint; v_frete bigint; v_pag text; v_entrega date; v_valida date; v_obs text; v_cv bigint;
begin
  if p_dados is null or jsonb_typeof(p_dados) <> 'object' then
    raise exception 'Dados da proposta inválidos' using errcode = '22023';
  end if;

  -- Trava a cotação: evita corrida com uma alteração de quantidade do comprador.
  select * into c from public.cotacoes where id = cv.cotacao_id for update;
  if not private.aceita_respostas(c) then
    raise exception '%', case
      when c.status = 'cancelada' then 'Esta cotação foi cancelada pelo comprador'
      when c.responder_ate <= now() then 'O prazo de resposta terminou'
      else 'Esta cotação não está mais recebendo propostas' end
      using errcode = '22023';
  end if;
  select * into f from public.fornecedores where id = cv.fornecedor_id;

  select * into anterior from public.propostas where cotacao_id = c.id and fornecedor_id = f.id for update;
  if anterior.id is not null and (
       select count(*) from public.proposta_envios e
        where e.proposta_id = anterior.id and e.criado_em > now() - interval '1 hour') >= 30 then
    raise exception 'Muitos envios em pouco tempo. Aguarde alguns minutos e tente de novo.' using errcode = '54000';
  end if;

  v_cv := private.j_int(p_dados, 'cotacao_versao', 'Versão da cotação', 1, 1000000);
  if v_cv is distinct from c.versao::bigint then
    raise exception 'A cotação foi alterada pelo comprador enquanto você preenchia. Recarregue a página para ver a versão atual; o que você digitou continua salvo neste aparelho.'
      using errcode = '22023';
  end if;

  hoje := (now() at time zone c.fuso)::date;
  recusar := coalesce(private.j_bool(p_dados, 'recusar', 'Recusa'), false);
  v_nome := private.j_texto(p_dados, 'vendedor_nome', 'Seu nome', 120);
  if v_nome is null or char_length(v_nome) < 2 then
    raise exception 'Informe seu nome' using errcode = '22023';
  end if;

  if recusar then
    v_motivo := private.j_texto(p_dados, 'motivo_recusa', 'Motivo', 300);
  else
    v_min := private.j_int(p_dados, 'pedido_minimo_centavos', 'Pedido mínimo', 0, 100000000000);
    v_frete := private.j_int(p_dados, 'frete_centavos', 'Frete', 0, 10000000000);
    v_pag := private.j_texto(p_dados, 'pagamento', 'Condição de pagamento', 120);
    v_entrega := private.j_data(p_dados, 'entrega_prevista', 'Data prevista de entrega');
    v_valida := private.j_data(p_dados, 'valida_ate', 'Validade da proposta');
    v_obs := private.j_texto(p_dados, 'observacoes', 'Observações', 1000);
    if v_entrega is not null and v_entrega < hoje then
      raise exception 'A data prevista de entrega não pode estar no passado' using errcode = '22023';
    end if;
    if v_valida is not null and v_valida < hoje then
      raise exception 'A validade da proposta não pode estar no passado' using errcode = '22023';
    end if;
    if jsonb_typeof(p_dados -> 'itens') is distinct from 'array' or jsonb_array_length(p_dados -> 'itens') > 2000 then
      raise exception 'Itens da proposta inválidos' using errcode = '22023';
    end if;
  end if;

  insert into public.propostas as atual (cotacao_id, fornecedor_id, organization_id, situacao, motivo_recusa, vendedor_nome,
                                pedido_minimo_centavos, frete_centavos, pagamento, entrega_prevista, valida_ate, observacoes,
                                versao, cotacao_versao, enviada_em)
  values (c.id, f.id, c.organization_id, case when recusar then 'recusada' else 'enviada' end, v_motivo, v_nome,
          v_min, v_frete, v_pag, v_entrega, v_valida, v_obs, 1, c.versao, now())
  on conflict (cotacao_id, fornecedor_id) do update
     set situacao = excluded.situacao, motivo_recusa = excluded.motivo_recusa, vendedor_nome = excluded.vendedor_nome,
         pedido_minimo_centavos = excluded.pedido_minimo_centavos, frete_centavos = excluded.frete_centavos,
         pagamento = excluded.pagamento, entrega_prevista = excluded.entrega_prevista, valida_ate = excluded.valida_ate,
         observacoes = excluded.observacoes, versao = atual.versao + 1,
         cotacao_versao = excluded.cotacao_versao, enviada_em = now()
  returning id, versao into pid, nova_versao;

  delete from public.proposta_itens where proposta_id = pid;

  if not recusar then
    for it in select value from jsonb_array_elements(p_dados -> 'itens') loop
      if jsonb_typeof(it) <> 'object' or jsonb_typeof(it -> 'item_id') is distinct from 'string'
         or (it ->> 'item_id') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
        raise exception 'Item da proposta inválido' using errcode = '22023';
      end if;
      i_id := null;
      select i.id, i.regra_marca, i.marcas_aceitas, p.descricao into i_id, i_regra, i_marcas, i_desc
        from public.cotacao_itens i join public.produtos p on p.id = i.produto_id
       where i.id = (it ->> 'item_id')::uuid and i.cotacao_id = c.id;
      if i_id is null then
        raise exception 'Item não pertence a esta cotação' using errcode = '22023';
      end if;
      if i_id = any (vistos) then
        raise exception 'Item repetido na proposta: %', i_desc using errcode = '22023';
      end if;
      vistos := vistos || i_id;

      disp := private.j_bool(it, 'disponivel', 'Disponibilidade');
      continue when disp is null; -- não respondido: fica como pendência, nunca como "não tem"

      marca := private.j_texto(it, 'marca', 'Marca', 80);
      obs := private.j_texto(it, 'observacao', 'Observação do item', 300);
      emb := null; preco := null; estoque := null; entrega := null;
      if disp then
        emb := private.j_int(it, 'unidades_por_embalagem', 'Unidades por embalagem', 1, 100000);
        preco := private.j_int(it, 'preco_embalagem_centavos', 'Preço', 1, 10000000000);
        estoque := private.j_int(it, 'estoque_unidades', 'Estoque', 0, 100000000);
        entrega := private.j_data(it, 'entrega_prevista', 'Entrega do item');
        if emb is null or preco is null then
          raise exception 'Informe unidades por embalagem e preço de "%"', i_desc using errcode = '22023';
        end if;
        if entrega is not null and entrega < hoje then
          raise exception 'A entrega de "%" não pode estar no passado', i_desc using errcode = '22023';
        end if;
        if i_regra = 'obrigatoria' and (marca is null or not exists (
             select 1 from unnest(i_marcas) m where lower(trim(m)) = lower(marca))) then
          raise exception 'Para "%", a marca precisa ser uma das aceitas: %', i_desc, array_to_string(i_marcas, ', ')
            using errcode = '22023';
        end if;
      end if;

      insert into public.proposta_itens (proposta_id, item_id, cotacao_id, organization_id, disponivel, marca,
                                         unidades_por_embalagem, preco_embalagem_centavos, estoque_unidades, entrega_prevista, observacao)
      values (pid, i_id, c.id, c.organization_id, disp, marca, emb, preco, estoque, entrega, obs);
      respondidos := respondidos + 1;
    end loop;
    if respondidos = 0 then
      raise exception 'Responda pelo menos um item (tenho ou não tenho)' using errcode = '22023';
    end if;
  end if;

  insert into public.proposta_envios (proposta_id, cotacao_id, organization_id, versao, cotacao_versao, dados)
  select pid, c.id, c.organization_id, nova_versao, c.versao,
         jsonb_build_object(
           'proposta', to_jsonb(p) - 'organization_id',
           'itens', coalesce((select jsonb_agg(to_jsonb(pi) - 'organization_id' - 'cotacao_id' - 'proposta_id')
                                from public.proposta_itens pi where pi.proposta_id = pid), '[]'::jsonb))
    from public.propostas p where p.id = pid;

  if c.status = 'aberta' then
    update public.cotacoes set status = 'recebendo' where id = c.id;
  end if;

  perform private.notificar(
    c,
    case when recusar then 'proposta_recusada' when anterior.id is null then 'proposta_recebida' else 'proposta_atualizada' end,
    case when recusar then f.empresa || ' não vai cotar'
         when anterior.id is null then f.empresa || ' enviou proposta'
         else f.empresa || ' atualizou a proposta (versão ' || nova_versao || ')' end,
    'Cotação nº ' || c.numero || ' — ' || c.nome);

  return jsonb_build_object('versao', nova_versao, 'enviada_em', now(), 'itens', respondidos, 'situacao',
                            case when recusar then 'recusada' else 'enviada' end);
end;
$$;

revoke all on function public.gerar_link_vendedor(uuid, uuid) from public, anon;
revoke all on function public.revogar_link_vendedor(uuid) from public, anon;
revoke all on function public.marcar_avisos_lidos(uuid[]) from public, anon;
revoke all on function public.vendedor_abrir(text) from public;
revoke all on function public.vendedor_enviar(text, jsonb) from public;
grant execute on function public.gerar_link_vendedor(uuid, uuid) to authenticated;
grant execute on function public.revogar_link_vendedor(uuid) to authenticated;
grant execute on function public.marcar_avisos_lidos(uuid[]) to authenticated;
grant execute on function public.vendedor_abrir(text) to anon, authenticated;
grant execute on function public.vendedor_enviar(text, jsonb) to anon, authenticated;
