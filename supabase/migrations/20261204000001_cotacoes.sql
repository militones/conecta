-- =====================================================================
-- CONECTA — Etapa 3: produtos, carteira de fornecedores e cotações.
-- Rodar uma única vez no Supabase (SQL Editor > Run), depois da Etapa 1.
-- Tudo isolado por empresa (RLS). Mudanças em cotação aberta só por RPC,
-- com versão registrada. Convites a vendedores chegam na Etapa 4.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Auxiliares
-- ---------------------------------------------------------------------
-- GTIN/EAN-8, 12, 13 ou 14 com dígito verificador.
create or replace function private.gtin_valido(p text)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  d text := coalesce(p, '');
  soma int := 0;
  n int;
begin
  if d !~ '^\d+$' or length(d) not in (8, 12, 13, 14) then
    return false;
  end if;
  n := length(d);
  -- Da direita para a esquerda (sem o dígito verificador): pesos 3,1,3,1...
  for i in 1..n - 1 loop
    soma := soma + substr(d, n - i, 1)::int * case when i % 2 = 1 then 3 else 1 end;
  end loop;
  return (10 - soma % 10) % 10 = substr(d, n, 1)::int;
end;
$$;

-- Proprietário (todas as filiais) ou comprador da filial (ou de todas).
create or replace function private.pode_comprar(org uuid, filial uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.aal_ok() and exists (
    select 1 from public.memberships m
    where m.organization_id = org
      and m.user_id = (select auth.uid())
      and m.ativo
      and (m.papel = 'proprietario'
           or (m.papel = 'comprador' and (m.branch_id is null or m.branch_id = filial)))
  );
$$;

create or replace function private.atualizado_em()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.atualizado_em := now();
  return new;
end;
$$;

revoke all on function private.gtin_valido(text) from public;
revoke all on function private.pode_comprar(uuid, uuid) from public;
revoke all on function private.atualizado_em() from public;
grant execute on function private.gtin_valido(text) to authenticated;
grant execute on function private.pode_comprar(uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------
-- Produtos (catálogo PRIVADO da empresa; nenhum preço aqui)
-- ---------------------------------------------------------------------
create table public.produtos (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  descricao text not null check (char_length(trim(descricao)) between 2 and 200),
  marca text check (marca is null or char_length(marca) between 1 and 80),
  codigo_interno text check (codigo_interno is null or char_length(codigo_interno) between 1 and 40),
  gtin text check (gtin is null or private.gtin_valido(gtin)),
  categoria text not null default 'outros' check (categoria in (
    'mercearia', 'bebidas', 'higiene', 'limpeza', 'frios', 'laticinios', 'congelados',
    'hortifruti', 'acougue', 'padaria', 'pet', 'bazar', 'outros')),
  unidade text not null default 'un' check (unidade in ('un', 'kg', 'g', 'l', 'ml', 'dz', 'm')),
  embalagem_padrao int check (embalagem_padrao is null or embalagem_padrao between 1 and 100000),
  ativo boolean not null default true,
  criado_por uuid not null default auth.uid() references auth.users (id),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index on public.produtos (organization_id, descricao);
create unique index produtos_codigo_unico on public.produtos (organization_id, codigo_interno) where codigo_interno is not null;
create unique index produtos_gtin_unico on public.produtos (organization_id, gtin) where gtin is not null;
-- Mesmo nome + mesma marca = duplicado.
create unique index produtos_nome_marca_unico
  on public.produtos (organization_id, lower(trim(descricao)), lower(coalesce(trim(marca), '')));

-- ---------------------------------------------------------------------
-- Carteira PRIVADA de fornecedores/representantes do comprador
-- ---------------------------------------------------------------------
create table public.fornecedores (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  empresa text not null check (char_length(trim(empresa)) between 2 and 150),
  cnpj char(14) check (cnpj is null or private.cnpj_valido(cnpj)),
  representante text check (representante is null or char_length(representante) between 2 and 120),
  email text check (email is null or (email = lower(email) and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$')),
  telefone text check (telefone is null or telefone ~ '^\+?[0-9 ()-]{8,20}$'),
  cidade text check (cidade is null or char_length(cidade) <= 80),
  uf char(2) check (uf is null or uf ~ '^[A-Z]{2}$'),
  categorias text[] not null default '{}' check (categorias <@ array[
    'mercearia', 'bebidas', 'higiene', 'limpeza', 'frios', 'laticinios', 'congelados',
    'hortifruti', 'acougue', 'padaria', 'pet', 'bazar', 'outros']),
  marcas text check (marcas is null or char_length(marcas) <= 300),
  pedido_minimo_centavos bigint check (pedido_minimo_centavos is null or pedido_minimo_centavos between 0 and 100000000000),
  dias_entrega text check (dias_entrega is null or char_length(dias_entrega) <= 80),
  pagamento text check (pagamento is null or char_length(pagamento) <= 80),
  favorito boolean not null default false,
  observacoes text check (observacoes is null or char_length(observacoes) <= 1000),
  ativo boolean not null default true,
  criado_por uuid not null default auth.uid() references auth.users (id),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index on public.fornecedores (organization_id, empresa);

-- ---------------------------------------------------------------------
-- Cotações
-- ---------------------------------------------------------------------
create table public.cotacoes (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  branch_id uuid not null references public.branches (id),
  numero int not null,
  nome text not null check (char_length(trim(nome)) between 2 and 120),
  categoria text check (categoria is null or categoria in (
    'mercearia', 'bebidas', 'higiene', 'limpeza', 'frios', 'laticinios', 'congelados',
    'hortifruti', 'acougue', 'padaria', 'pet', 'bazar', 'outros')),
  status text not null default 'rascunho' check (status in (
    'rascunho', 'aberta', 'recebendo', 'analise', 'negociacao', 'aprovacao',
    'parcialmente_fechada', 'concluida', 'expirada', 'cancelada')),
  -- Data 1: prazo final de resposta (obrigatório para abrir), em UTC + fuso de exibição.
  responder_ate timestamptz,
  fuso text not null default 'America/Sao_Paulo' check (fuso in (
    'America/Sao_Paulo', 'America/Manaus', 'America/Cuiaba', 'America/Rio_Branco',
    'America/Belem', 'America/Fortaleza', 'America/Recife', 'America/Noronha', 'America/Porto_Velho', 'America/Boa_Vista')),
  -- Data 2: "preciso receber até" — opcional, pode mudar/sair a qualquer momento.
  -- Data 3 (entrega prevista) é do vendedor, na proposta (Etapa 4).
  preciso_receber_ate date,
  condicoes text check (condicoes is null or char_length(condicoes) <= 500),
  observacoes text check (observacoes is null or char_length(observacoes) <= 1000),
  versao int not null default 1,
  criado_por uuid not null default auth.uid() references auth.users (id),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  aberta_em timestamptz,
  cancelada_em timestamptz,
  motivo_cancelamento text check (motivo_cancelamento is null or char_length(motivo_cancelamento) <= 300),
  unique (organization_id, numero),
  check (status = 'rascunho' or status = 'cancelada' or responder_ate is not null)
);
create index on public.cotacoes (organization_id, criado_em desc);

create table public.cotacao_itens (
  id uuid primary key default gen_random_uuid(),
  cotacao_id uuid not null references public.cotacoes (id) on delete cascade,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  produto_id uuid not null references public.produtos (id),
  -- Necessidade na unidade do produto (inteiro; nunca arredondado para cima sem aprovação).
  quantidade int not null check (quantidade between 1 and 10000000),
  regra_marca text not null default 'livre' check (regra_marca in ('livre', 'preferencial', 'obrigatoria')),
  marcas_aceitas text[] not null default '{}' check (cardinality(marcas_aceitas) <= 20),
  observacao text check (observacao is null or char_length(observacao) <= 300),
  criado_em timestamptz not null default now(),
  unique (cotacao_id, produto_id),
  check (regra_marca <> 'obrigatoria' or cardinality(marcas_aceitas) > 0)
);
create index on public.cotacao_itens (cotacao_id);

create table public.cotacao_destinatarios (
  cotacao_id uuid not null references public.cotacoes (id) on delete cascade,
  fornecedor_id uuid not null references public.fornecedores (id),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  criado_em timestamptz not null default now(),
  primary key (cotacao_id, fornecedor_id)
);

-- Histórico imutável de mudanças após a abertura.
create table public.cotacao_versoes (
  id bigint generated always as identity primary key,
  cotacao_id uuid not null references public.cotacoes (id) on delete cascade,
  organization_id uuid not null,
  versao int not null,
  ator uuid,
  descricao text not null,
  motivo text,
  dados jsonb,
  criado_em timestamptz not null default now()
);
create index on public.cotacao_versoes (cotacao_id, id);

-- ---------------------------------------------------------------------
-- Gatilhos de integridade (o navegador não decide empresa, número, status)
-- ---------------------------------------------------------------------
create or replace function private.preparar_cotacao()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.branches b where b.id = new.branch_id and b.organization_id = new.organization_id) then
    raise exception 'Filial não pertence à empresa' using errcode = '22023';
  end if;
  if tg_op = 'INSERT' then
    if (select count(*) from public.cotacoes c
        where c.organization_id = new.organization_id and c.criado_em > now() - interval '1 day') >= 200 then
      raise exception 'Limite diário de cotações atingido' using errcode = '54000';
    end if;
    -- Numeração sequencial por empresa, sem corrida entre dois usuários.
    perform pg_advisory_xact_lock(hashtext('cotacao:' || new.organization_id::text));
    select coalesce(max(c.numero), 0) + 1 into new.numero from public.cotacoes c where c.organization_id = new.organization_id;
    new.status := 'rascunho';
    new.versao := 1;
    new.criado_por := auth.uid();
    new.aberta_em := null;
    new.cancelada_em := null;
    new.motivo_cancelamento := null;
  else
    new.atualizado_em := now();
  end if;
  return new;
end;
$$;

create or replace function private.preparar_item()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  org uuid;
begin
  select c.organization_id into org from public.cotacoes c where c.id = new.cotacao_id;
  new.organization_id := org;
  if not exists (select 1 from public.produtos p where p.id = new.produto_id and p.organization_id = org) then
    raise exception 'Produto não pertence à empresa' using errcode = '22023';
  end if;
  if tg_op = 'INSERT' and (select count(*) from public.cotacao_itens i where i.cotacao_id = new.cotacao_id) >= 2000 then
    raise exception 'Limite de 2.000 itens por cotação' using errcode = '54000';
  end if;
  return new;
end;
$$;

create or replace function private.preparar_destinatario()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  org uuid;
begin
  select c.organization_id into org from public.cotacoes c where c.id = new.cotacao_id;
  new.organization_id := org;
  if not exists (select 1 from public.fornecedores f where f.id = new.fornecedor_id and f.organization_id = org and f.ativo) then
    raise exception 'Fornecedor não pertence à carteira da empresa' using errcode = '22023';
  end if;
  if (select count(*) from public.cotacao_destinatarios d where d.cotacao_id = new.cotacao_id) >= 100 then
    raise exception 'Limite de 100 destinatários por cotação' using errcode = '54000';
  end if;
  return new;
end;
$$;

-- Itens/destinatários só mudam diretamente enquanto a cotação é rascunho.
create or replace function private.cotacao_editavel(cot uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.cotacoes c
    where c.id = cot and c.status = 'rascunho' and private.pode_comprar(c.organization_id, c.branch_id)
  );
$$;

create or replace function private.pode_ver_cotacao(cot uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.cotacoes c
    where c.id = cot and private.pode_comprar(c.organization_id, c.branch_id)
  );
$$;

revoke all on function private.preparar_cotacao() from public;
revoke all on function private.preparar_item() from public;
revoke all on function private.preparar_destinatario() from public;
revoke all on function private.cotacao_editavel(uuid) from public;
revoke all on function private.pode_ver_cotacao(uuid) from public;
grant execute on function private.cotacao_editavel(uuid) to authenticated;
grant execute on function private.pode_ver_cotacao(uuid) to authenticated;

create trigger preparar before insert or update on public.cotacoes
  for each row execute function private.preparar_cotacao();
create trigger preparar before insert or update on public.cotacao_itens
  for each row execute function private.preparar_item();
create trigger preparar before insert on public.cotacao_destinatarios
  for each row execute function private.preparar_destinatario();
create trigger atualizado_em before update on public.produtos
  for each row execute function private.atualizado_em();
create trigger atualizado_em before update on public.fornecedores
  for each row execute function private.atualizado_em();

create trigger auditar after insert or update or delete on public.produtos
  for each row execute function private.auditar();
create trigger auditar after insert or update or delete on public.fornecedores
  for each row execute function private.auditar();
create trigger auditar after insert or update or delete on public.cotacoes
  for each row execute function private.auditar();

-- ---------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------
alter table public.produtos enable row level security;
alter table public.fornecedores enable row level security;
alter table public.cotacoes enable row level security;
alter table public.cotacao_itens enable row level security;
alter table public.cotacao_destinatarios enable row level security;
alter table public.cotacao_versoes enable row level security;

create policy "produto: membros veem" on public.produtos
  for select to authenticated using (private.e_membro(organization_id));
create policy "produto: compras cria" on public.produtos
  for insert to authenticated with check (private.tem_papel(organization_id, array['proprietario', 'comprador']));
create policy "produto: compras edita" on public.produtos
  for update to authenticated
  using (private.tem_papel(organization_id, array['proprietario', 'comprador']))
  with check (private.tem_papel(organization_id, array['proprietario', 'comprador']));

-- Carteira tem contatos de pessoas: só quem compra vê (minimização).
create policy "fornecedor: compras vê" on public.fornecedores
  for select to authenticated using (private.tem_papel(organization_id, array['proprietario', 'comprador']));
create policy "fornecedor: compras cria" on public.fornecedores
  for insert to authenticated with check (private.tem_papel(organization_id, array['proprietario', 'comprador']));
create policy "fornecedor: compras edita" on public.fornecedores
  for update to authenticated
  using (private.tem_papel(organization_id, array['proprietario', 'comprador']))
  with check (private.tem_papel(organization_id, array['proprietario', 'comprador']));

create policy "cotação: quem compra na filial vê" on public.cotacoes
  for select to authenticated using (private.pode_comprar(organization_id, branch_id));
create policy "cotação: quem compra na filial cria" on public.cotacoes
  for insert to authenticated with check (private.pode_comprar(organization_id, branch_id));
create policy "cotação: rascunho é editável" on public.cotacoes
  for update to authenticated
  using (status = 'rascunho' and private.pode_comprar(organization_id, branch_id))
  with check (status = 'rascunho' and private.pode_comprar(organization_id, branch_id));

create policy "item: vê quem vê a cotação" on public.cotacao_itens
  for select to authenticated using (private.pode_ver_cotacao(cotacao_id));
create policy "item: inclui no rascunho" on public.cotacao_itens
  for insert to authenticated with check (private.cotacao_editavel(cotacao_id));
create policy "item: altera no rascunho" on public.cotacao_itens
  for update to authenticated using (private.cotacao_editavel(cotacao_id)) with check (private.cotacao_editavel(cotacao_id));
create policy "item: remove do rascunho" on public.cotacao_itens
  for delete to authenticated using (private.cotacao_editavel(cotacao_id));

create policy "destinatário: vê quem vê a cotação" on public.cotacao_destinatarios
  for select to authenticated using (private.pode_ver_cotacao(cotacao_id));
create policy "destinatário: inclui no rascunho" on public.cotacao_destinatarios
  for insert to authenticated with check (private.cotacao_editavel(cotacao_id));
create policy "destinatário: remove do rascunho" on public.cotacao_destinatarios
  for delete to authenticated using (private.cotacao_editavel(cotacao_id));

create policy "versão: vê quem vê a cotação" on public.cotacao_versoes
  for select to authenticated using (private.pode_ver_cotacao(cotacao_id));

grant select on public.produtos to authenticated;
grant insert (organization_id, descricao, marca, codigo_interno, gtin, categoria, unidade, embalagem_padrao, ativo)
  on public.produtos to authenticated;
grant update (descricao, marca, codigo_interno, gtin, categoria, unidade, embalagem_padrao, ativo)
  on public.produtos to authenticated;
grant select on public.fornecedores to authenticated;
grant insert (organization_id, empresa, cnpj, representante, email, telefone, cidade, uf, categorias, marcas,
              pedido_minimo_centavos, dias_entrega, pagamento, favorito, observacoes, ativo)
  on public.fornecedores to authenticated;
grant update (empresa, cnpj, representante, email, telefone, cidade, uf, categorias, marcas,
              pedido_minimo_centavos, dias_entrega, pagamento, favorito, observacoes, ativo)
  on public.fornecedores to authenticated;
grant select on public.cotacoes to authenticated;
grant insert (organization_id, branch_id, nome, categoria, responder_ate, fuso, preciso_receber_ate, condicoes, observacoes)
  on public.cotacoes to authenticated;
grant update (branch_id, nome, categoria, responder_ate, fuso, preciso_receber_ate, condicoes, observacoes)
  on public.cotacoes to authenticated;
grant select, delete on public.cotacao_itens to authenticated;
grant insert (cotacao_id, produto_id, quantidade, regra_marca, marcas_aceitas, observacao) on public.cotacao_itens to authenticated;
grant update (quantidade, regra_marca, marcas_aceitas, observacao) on public.cotacao_itens to authenticated;
grant select, delete on public.cotacao_destinatarios to authenticated;
grant insert (cotacao_id, fornecedor_id) on public.cotacao_destinatarios to authenticated;
grant select on public.cotacao_versoes to authenticated;

-- ---------------------------------------------------------------------
-- Operações (RPC)
-- ---------------------------------------------------------------------
create or replace function private.carregar_cotacao(p uuid)
returns public.cotacoes
language plpgsql
security definer
set search_path = ''
as $$
declare
  c public.cotacoes;
begin
  select * into c from public.cotacoes where id = p for update;
  if c.id is null or not private.pode_comprar(c.organization_id, c.branch_id) then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  return c;
end;
$$;
revoke all on function private.carregar_cotacao(uuid) from public;

-- Estados em que a cotação está em andamento (pode receber mudanças versionadas).
create or replace function private.em_andamento(s text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select s in ('aberta', 'recebendo', 'analise', 'negociacao', 'aprovacao', 'parcialmente_fechada');
$$;
revoke all on function private.em_andamento(text) from public;

create or replace function public.abrir_cotacao(p_cotacao uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c public.cotacoes := private.carregar_cotacao(p_cotacao);
begin
  if c.status <> 'rascunho' then
    raise exception 'Só um rascunho pode ser aberto' using errcode = '22023';
  end if;
  if c.responder_ate is null then
    raise exception 'Defina o prazo final de resposta' using errcode = '22023';
  end if;
  if c.responder_ate < now() + interval '30 minutes' then
    raise exception 'O prazo de resposta precisa estar pelo menos 30 minutos no futuro' using errcode = '22023';
  end if;
  if c.preciso_receber_ate is not null and c.preciso_receber_ate < (now() at time zone c.fuso)::date then
    raise exception '"Preciso receber até" não pode estar no passado' using errcode = '22023';
  end if;
  if not exists (select 1 from public.cotacao_itens i where i.cotacao_id = c.id) then
    raise exception 'Inclua pelo menos um produto' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.cotacao_destinatarios d join public.fornecedores f on f.id = d.fornecedor_id
    where d.cotacao_id = c.id and f.ativo
  ) then
    raise exception 'Escolha pelo menos um fornecedor da carteira' using errcode = '22023';
  end if;

  update public.cotacoes set status = 'aberta', aberta_em = now() where id = c.id;
  insert into public.cotacao_versoes (cotacao_id, organization_id, versao, ator, descricao, dados)
  values (c.id, c.organization_id, c.versao, auth.uid(), 'Cotação aberta',
          jsonb_build_object(
            'responder_ate', c.responder_ate,
            'preciso_receber_ate', c.preciso_receber_ate,
            'itens', (select jsonb_agg(jsonb_build_object('produto_id', i.produto_id, 'quantidade', i.quantidade) order by i.criado_em)
                        from public.cotacao_itens i where i.cotacao_id = c.id),
            'destinatarios', (select jsonb_agg(d.fornecedor_id) from public.cotacao_destinatarios d where d.cotacao_id = c.id)));
end;
$$;

-- "Preciso receber até": incluir, alterar ou remover (null), mesmo depois de abrir.
-- Nunca apaga, esconde ou invalida propostas; só gera nova versão.
create or replace function public.alterar_necessidade_recebimento(p_cotacao uuid, p_data date, p_motivo text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c public.cotacoes := private.carregar_cotacao(p_cotacao);
begin
  if not private.em_andamento(c.status) then
    raise exception 'Use a edição do rascunho (ou a cotação já foi encerrada)' using errcode = '22023';
  end if;
  if p_data is not null and p_data < (now() at time zone c.fuso)::date then
    raise exception 'A data não pode estar no passado' using errcode = '22023';
  end if;
  if char_length(coalesce(p_motivo, '')) > 300 then
    raise exception 'Motivo muito longo' using errcode = '22023';
  end if;
  if p_data is not distinct from c.preciso_receber_ate then
    return;
  end if;
  update public.cotacoes set preciso_receber_ate = p_data, versao = versao + 1 where id = c.id;
  insert into public.cotacao_versoes (cotacao_id, organization_id, versao, ator, descricao, motivo, dados)
  values (c.id, c.organization_id, c.versao + 1, auth.uid(),
          case when p_data is null then 'Necessidade de recebimento removida'
               when c.preciso_receber_ate is null then 'Necessidade de recebimento incluída'
               else 'Necessidade de recebimento alterada' end,
          nullif(trim(p_motivo), ''),
          jsonb_build_object('de', c.preciso_receber_ate, 'para', p_data));
end;
$$;

-- Prorrogar o prazo de resposta (encurtar seria injusto com quem já se organizou).
create or replace function public.prorrogar_resposta(p_cotacao uuid, p_responder_ate timestamptz, p_motivo text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c public.cotacoes := private.carregar_cotacao(p_cotacao);
begin
  if not private.em_andamento(c.status) then
    raise exception 'A cotação não está em andamento' using errcode = '22023';
  end if;
  if p_responder_ate is null or p_responder_ate <= c.responder_ate or p_responder_ate < now() + interval '30 minutes' then
    raise exception 'O novo prazo precisa ser posterior ao atual e pelo menos 30 minutos no futuro' using errcode = '22023';
  end if;
  update public.cotacoes set responder_ate = p_responder_ate, versao = versao + 1 where id = c.id;
  insert into public.cotacao_versoes (cotacao_id, organization_id, versao, ator, descricao, motivo, dados)
  values (c.id, c.organization_id, c.versao + 1, auth.uid(), 'Prazo de resposta prorrogado',
          nullif(trim(left(p_motivo, 300)), ''), jsonb_build_object('de', c.responder_ate, 'para', p_responder_ate));
end;
$$;

-- Alterar a quantidade de um item com a cotação em andamento: exige motivo e gera versão.
create or replace function public.alterar_quantidade(p_item uuid, p_quantidade int, p_motivo text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  it public.cotacao_itens;
  c public.cotacoes;
begin
  select * into it from public.cotacao_itens where id = p_item for update;
  if it.id is null then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  c := private.carregar_cotacao(it.cotacao_id);
  if not private.em_andamento(c.status) then
    raise exception 'A cotação não está em andamento' using errcode = '22023';
  end if;
  if p_quantidade is null or p_quantidade < 1 or p_quantidade > 10000000 then
    raise exception 'Quantidade inválida' using errcode = '22023';
  end if;
  if char_length(trim(coalesce(p_motivo, ''))) not between 3 and 300 then
    raise exception 'Informe o motivo da alteração' using errcode = '22023';
  end if;
  if p_quantidade = it.quantidade then
    return;
  end if;
  update public.cotacao_itens set quantidade = p_quantidade where id = it.id;
  update public.cotacoes set versao = versao + 1 where id = c.id;
  insert into public.cotacao_versoes (cotacao_id, organization_id, versao, ator, descricao, motivo, dados)
  values (c.id, c.organization_id, c.versao + 1, auth.uid(), 'Quantidade alterada', trim(p_motivo),
          jsonb_build_object('item_id', it.id, 'produto_id', it.produto_id, 'de', it.quantidade, 'para', p_quantidade));
end;
$$;

create or replace function public.cancelar_cotacao(p_cotacao uuid, p_motivo text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c public.cotacoes := private.carregar_cotacao(p_cotacao);
begin
  if c.status in ('concluida', 'cancelada', 'parcialmente_fechada') then
    raise exception 'Esta cotação não pode ser cancelada' using errcode = '22023';
  end if;
  if c.status <> 'rascunho' and char_length(trim(coalesce(p_motivo, ''))) not between 3 and 300 then
    raise exception 'Informe o motivo do cancelamento' using errcode = '22023';
  end if;
  update public.cotacoes
     set status = 'cancelada', cancelada_em = now(), motivo_cancelamento = nullif(trim(left(p_motivo, 300)), ''),
         versao = versao + 1
   where id = c.id;
  insert into public.cotacao_versoes (cotacao_id, organization_id, versao, ator, descricao, motivo)
  values (c.id, c.organization_id, c.versao + 1, auth.uid(), 'Cotação cancelada', nullif(trim(left(p_motivo, 300)), ''));
end;
$$;

-- Duplicar/repetir: novo rascunho com os mesmos itens e destinatários ativos.
create or replace function public.duplicar_cotacao(p_cotacao uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  c public.cotacoes := private.carregar_cotacao(p_cotacao);
  nova uuid;
begin
  insert into public.cotacoes (organization_id, branch_id, nome, categoria, fuso, condicoes, observacoes)
  values (c.organization_id, c.branch_id, left(c.nome, 110) || ' (cópia)', c.categoria, c.fuso, c.condicoes, c.observacoes)
  returning id into nova;
  insert into public.cotacao_itens (cotacao_id, organization_id, produto_id, quantidade, regra_marca, marcas_aceitas, observacao)
  select nova, c.organization_id, i.produto_id, i.quantidade, i.regra_marca, i.marcas_aceitas, i.observacao
    from public.cotacao_itens i join public.produtos p on p.id = i.produto_id
   where i.cotacao_id = c.id and p.ativo;
  insert into public.cotacao_destinatarios (cotacao_id, fornecedor_id, organization_id)
  select nova, d.fornecedor_id, c.organization_id
    from public.cotacao_destinatarios d join public.fornecedores f on f.id = d.fornecedor_id
   where d.cotacao_id = c.id and f.ativo;
  return nova;
end;
$$;

revoke all on function public.abrir_cotacao(uuid) from public, anon;
revoke all on function public.alterar_necessidade_recebimento(uuid, date, text) from public, anon;
revoke all on function public.prorrogar_resposta(uuid, timestamptz, text) from public, anon;
revoke all on function public.alterar_quantidade(uuid, int, text) from public, anon;
revoke all on function public.cancelar_cotacao(uuid, text) from public, anon;
revoke all on function public.duplicar_cotacao(uuid) from public, anon;
grant execute on function public.abrir_cotacao(uuid) to authenticated;
grant execute on function public.alterar_necessidade_recebimento(uuid, date, text) to authenticated;
grant execute on function public.prorrogar_resposta(uuid, timestamptz, text) to authenticated;
grant execute on function public.alterar_quantidade(uuid, int, text) to authenticated;
grant execute on function public.cancelar_cotacao(uuid, text) to authenticated;
grant execute on function public.duplicar_cotacao(uuid) to authenticated;
