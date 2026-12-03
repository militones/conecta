-- =====================================================================
-- DEMONSTRAÇÃO (opcional): 50 produtos e 10 fornecedores FICTÍCIOS na
-- empresa "Mercado Demonstração Ltda (fictício)", e uma cotação rascunho.
-- Rode DEPOIS de demo_empresa.sql e da migration da Etapa 3.
-- Pode rodar mais de uma vez (não duplica). Não usa dados reais.
-- =====================================================================
do $$
declare
  org uuid;
  filial uuid;
  dono uuid;
  cot uuid;
begin
  select o.id, o.criado_por into org, dono from public.organizations o
   where o.razao_social = 'Mercado Demonstração Ltda (fictício)' limit 1;
  if org is null then
    raise exception 'Rode antes supabase/seed/demo_empresa.sql';
  end if;
  select id into filial from public.branches where organization_id = org and nome = 'Matriz';
  -- As regras de auditoria e numeração usam o "usuário atual": age como o proprietário.
  perform set_config('request.jwt.claim.sub', dono::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', dono, 'role', 'authenticated')::text, true);

  insert into public.produtos (organization_id, descricao, codigo_interno, categoria, unidade, criado_por)
  select org, d, c, k, 'un', dono from (values
    ('Arroz 5 kg', 'DEMO-001', 'mercearia'),
    ('Trigo 1 kg', 'DEMO-002', 'mercearia'),
    ('Feijão 1 kg', 'DEMO-003', 'mercearia'),
    ('Açúcar 5 kg', 'DEMO-004', 'mercearia'),
    ('Óleo 900 ml', 'DEMO-005', 'mercearia'),
    ('Leite 1 L', 'DEMO-006', 'laticinios'),
    ('Café 500 g', 'DEMO-007', 'bebidas'),
    ('Macarrão 500 g', 'DEMO-008', 'mercearia'),
    ('Detergente 500 ml', 'DEMO-009', 'limpeza'),
    ('Sabão em pó 1 kg', 'DEMO-010', 'limpeza'),
    ('Sal 1 kg', 'DEMO-011', 'mercearia'),
    ('Farinha de milho 1 kg', 'DEMO-012', 'mercearia'),
    ('Aveia 500 g', 'DEMO-013', 'mercearia'),
    ('Biscoito 400 g', 'DEMO-014', 'mercearia'),
    ('Molho de tomate 300 g', 'DEMO-015', 'mercearia'),
    ('Milho em conserva 170 g', 'DEMO-016', 'mercearia'),
    ('Ervilha 170 g', 'DEMO-017', 'mercearia'),
    ('Atum 170 g', 'DEMO-018', 'mercearia'),
    ('Sardinha 125 g', 'DEMO-019', 'mercearia'),
    ('Achocolatado 400 g', 'DEMO-020', 'mercearia'),
    ('Leite em pó 400 g', 'DEMO-021', 'laticinios'),
    ('Creme de leite 200 g', 'DEMO-022', 'laticinios'),
    ('Leite condensado 395 g', 'DEMO-023', 'laticinios'),
    ('Maionese 500 g', 'DEMO-024', 'mercearia'),
    ('Ketchup 400 g', 'DEMO-025', 'mercearia'),
    ('Mostarda 200 g', 'DEMO-026', 'mercearia'),
    ('Vinagre 750 ml', 'DEMO-027', 'mercearia'),
    ('Azeite 500 ml', 'DEMO-028', 'mercearia'),
    ('Farofa 400 g', 'DEMO-029', 'mercearia'),
    ('Polvilho 500 g', 'DEMO-030', 'mercearia'),
    ('Amido 500 g', 'DEMO-031', 'mercearia'),
    ('Gelatina 20 g', 'DEMO-032', 'mercearia'),
    ('Papel higiênico 4 rolos', 'DEMO-033', 'higiene'),
    ('Papel toalha 2 rolos', 'DEMO-034', 'mercearia'),
    ('Sabonete 90 g', 'DEMO-035', 'higiene'),
    ('Shampoo 350 ml', 'DEMO-036', 'higiene'),
    ('Condicionador 350 ml', 'DEMO-037', 'mercearia'),
    ('Creme dental 90 g', 'DEMO-038', 'higiene'),
    ('Escova dental', 'DEMO-039', 'mercearia'),
    ('Água sanitária 1 L', 'DEMO-040', 'bebidas'),
    ('Desinfetante 2 L', 'DEMO-041', 'limpeza'),
    ('Amaciante 2 L', 'DEMO-042', 'limpeza'),
    ('Esponja', 'DEMO-043', 'limpeza'),
    ('Limpador 500 ml', 'DEMO-044', 'mercearia'),
    ('Saco de lixo 30 L', 'DEMO-045', 'mercearia'),
    ('Suco 1 L', 'DEMO-046', 'bebidas'),
    ('Refrigerante 2 L', 'DEMO-047', 'bebidas'),
    ('Água 500 ml', 'DEMO-048', 'bebidas'),
    ('Chá 20 sachês', 'DEMO-049', 'bebidas'),
    ('Fermento 100 g', 'DEMO-050', 'mercearia')
  ) as v(d, c, k)
  on conflict do nothing;

  insert into public.fornecedores (organization_id, empresa, representante, email, categorias, pedido_minimo_centavos, pagamento, criado_por)
  select org, e, r, m, array['mercearia', 'bebidas', 'higiene', 'limpeza'], minimo, pg, dono from (values
    ('Vendedor A Distribuidora (fictício)', 'Representante A (fictício)', 'vendedor1@demo.conecta.invalid', 50000::bigint, '28 dias'),
    ('Vendedor B Distribuidora (fictício)', 'Representante B (fictício)', 'vendedor2@demo.conecta.invalid', 35000::bigint, '28 dias'),
    ('Vendedor C Distribuidora (fictício)', 'Representante C (fictício)', 'vendedor3@demo.conecta.invalid', 60000::bigint, '28/35 dias'),
    ('Vendedor D Distribuidora (fictício)', 'Representante D (fictício)', 'vendedor4@demo.conecta.invalid', 50000::bigint, '28 dias'),
    ('Vendedor E Distribuidora (fictício)', 'Representante E (fictício)', 'vendedor5@demo.conecta.invalid', 100000::bigint, '28/35 dias'),
    ('Vendedor F Distribuidora (fictício)', 'Representante F (fictício)', 'vendedor6@demo.conecta.invalid', 80000::bigint, '30 dias'),
    ('Vendedor G Distribuidora (fictício)', 'Representante G (fictício)', 'vendedor7@demo.conecta.invalid', 50000::bigint, '21 dias'),
    ('Vendedor H Distribuidora (fictício)', 'Representante H (fictício)', 'vendedor8@demo.conecta.invalid', 100000::bigint, '21 dias'),
    ('Vendedor I Distribuidora (fictício)', 'Representante I (fictício)', 'vendedor9@demo.conecta.invalid', 35000::bigint, '30 dias'),
    ('Vendedor J Distribuidora (fictício)', 'Representante J (fictício)', 'vendedor10@demo.conecta.invalid', 50000::bigint, '21 dias')
  ) as v(e, r, m, minimo, pg)
  where not exists (select 1 from public.fornecedores x where x.organization_id = org and x.empresa = v.e);

  if not exists (select 1 from public.cotacoes where organization_id = org and nome = 'Abastecimento semanal (demo)') then
    insert into public.cotacoes (organization_id, branch_id, nome, categoria, responder_ate, condicoes)
    values (org, filial, 'Abastecimento semanal (demo)', 'mercearia', now() + interval '3 days', 'Pagamento 28 dias')
    returning id into cot;
    insert into public.cotacao_itens (cotacao_id, produto_id, quantidade)
    select cot, p.id, v.q from (values
      ('DEMO-001', 240),
      ('DEMO-002', 180),
      ('DEMO-003', 60),
      ('DEMO-004', 60),
      ('DEMO-005', 180),
      ('DEMO-006', 120),
      ('DEMO-007', 120),
      ('DEMO-008', 240),
      ('DEMO-009', 60),
      ('DEMO-010', 120),
      ('DEMO-011', 60),
      ('DEMO-012', 60),
      ('DEMO-013', 180),
      ('DEMO-014', 240),
      ('DEMO-015', 60),
      ('DEMO-016', 60),
      ('DEMO-017', 120),
      ('DEMO-018', 120),
      ('DEMO-019', 240),
      ('DEMO-020', 120),
      ('DEMO-021', 180),
      ('DEMO-022', 180),
      ('DEMO-023', 180),
      ('DEMO-024', 120),
      ('DEMO-025', 240),
      ('DEMO-026', 60),
      ('DEMO-027', 60),
      ('DEMO-028', 60),
      ('DEMO-029', 120),
      ('DEMO-030', 60),
      ('DEMO-031', 60),
      ('DEMO-032', 60),
      ('DEMO-033', 180),
      ('DEMO-034', 60),
      ('DEMO-035', 120),
      ('DEMO-036', 120),
      ('DEMO-037', 240),
      ('DEMO-038', 120),
      ('DEMO-039', 180),
      ('DEMO-040', 240),
      ('DEMO-041', 60),
      ('DEMO-042', 240),
      ('DEMO-043', 240),
      ('DEMO-044', 120),
      ('DEMO-045', 120),
      ('DEMO-046', 60),
      ('DEMO-047', 180),
      ('DEMO-048', 180),
      ('DEMO-049', 60),
      ('DEMO-050', 60)
    ) as v(c, q) join public.produtos p on p.organization_id = org and p.codigo_interno = v.c;
    insert into public.cotacao_destinatarios (cotacao_id, fornecedor_id)
    select cot, f.id from public.fornecedores f where f.organization_id = org and f.empresa like 'Vendedor _ Distribuidora (fictício)';
  end if;
end $$;

-- Conferência
select (select count(*) from public.produtos p join public.organizations o on o.id = p.organization_id
         where o.razao_social = 'Mercado Demonstração Ltda (fictício)') as produtos,
       (select count(*) from public.fornecedores f join public.organizations o on o.id = f.organization_id
         where o.razao_social = 'Mercado Demonstração Ltda (fictício)') as fornecedores,
       (select count(*) from public.cotacoes c join public.organizations o on o.id = c.organization_id
         where o.razao_social = 'Mercado Demonstração Ltda (fictício)') as cotacoes;
