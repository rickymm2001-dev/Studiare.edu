-- Pruebas de my_order_access (migración 20270103000003_my_order_access.sql). Usa usuarios y catálogo propios (prefijo ea)
-- y una sola transacción que se deshace al final. Prueba
--   A1  el alumno con una compra pagada ve el fin de su acceso, igual al de access_grants
--   A2  una orden pendiente no da renglón, y la de otro alumno tampoco se ve
--   A3  un acceso quitado por reembolso sale como no activo, sin la razón
--   A4  sin sesión y con anon se rechaza, y la forma y los permisos de la función
\set ON_ERROR_STOP on

create or replace function pg_temp.id(k text) returns uuid language plpgsql immutable as $$
declare
  v text := '{
    "ua": "ea000000-0000-0000-0000-0000000000c1", "ub": "ea000000-0000-0000-0000-0000000000c2",
    "uc": "ea000000-0000-0000-0000-0000000000c3", "ud": "ea000000-0000-0000-0000-0000000000c4",
    "S1": "ea100000-0000-0000-0000-000000000001", "P1": "ea500000-0000-0000-0000-000000000001",
    "PR1": "ea600000-0000-0000-0000-000000000001",
    "O1": "ea700000-0000-0000-0000-000000000001", "O2": "ea700000-0000-0000-0000-000000000002",
    "O3": "ea700000-0000-0000-0000-000000000003"
  }';
begin
  if v::jsonb ->> k is null then raise exception 'Llave de prueba desconocida %', k; end if;
  return (v::jsonb ->> k)::uuid;
end $$;

create or replace function pg_temp.as_user(k text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', pg_temp.id(k)::text, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  execute 'set local role authenticated';
end $$;

create or replace function pg_temp.as_no_session() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '{"role":"authenticated"}', true);
  execute 'set local role authenticated';
end $$;

create or replace function pg_temp.as_anon() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  execute 'set local role anon';
end $$;

create or replace function pg_temp.expect(ok boolean, msg text) returns void language plpgsql as $$
begin
  if not coalesce(ok, false) then raise exception 'FALLA %', msg; end if;
end $$;

create or replace function pg_temp.state(stmt text) returns text language plpgsql as $$
begin
  execute stmt;
  return 'ok';
exception when others then
  return sqlstate;
end $$;

begin;

-- ===================================================================== Preparación, como dueño de la base
insert into auth.users (id, email, raw_user_meta_data) values
  (pg_temp.id('ua'), 'ea-paga@x.mx', '{"alias":"EA Paga"}'),
  (pg_temp.id('ub'), 'ea-reembolso@x.mx', '{"alias":"EA Reembolso"}'),
  (pg_temp.id('uc'), 'ea-pendiente@x.mx', '{"alias":"EA Pendiente"}'),
  (pg_temp.id('ud'), 'ea-otra@x.mx', '{"alias":"EA Otra"}');
insert into public.subjects (id, slug, title, status, position)
  values (pg_temp.id('S1'), 'ea-materia', 'EA Materia', 'published', 1);
insert into public.products (id, kind, subject_id, access_months, visible)
  values (pg_temp.id('P1'), 'subject', pg_temp.id('S1'), 12, true);
insert into public.product_prices (id, product_id, amount_mxn, billing)
  values (pg_temp.id('PR1'), pg_temp.id('P1'), 100.00, 'one_time');
insert into public.orders (id, user_id, product_id, price_id, list_price_mxn, credits_applied_mxn, charged_mxn,
  method, status, paid_at, checkout_session_id, payment_intent_id) values
  (pg_temp.id('O1'), pg_temp.id('ua'), pg_temp.id('P1'), pg_temp.id('PR1'), 100.00, 0, 100.00, 'card', 'paid', now(),
    'cs_test_ea_o1', 'pi_test_ea_o1'),
  (pg_temp.id('O2'), pg_temp.id('ub'), pg_temp.id('P1'), pg_temp.id('PR1'), 100.00, 0, 100.00, 'card', 'paid', now(),
    'cs_test_ea_o2', 'pi_test_ea_o2'),
  (pg_temp.id('O3'), pg_temp.id('uc'), pg_temp.id('P1'), pg_temp.id('PR1'), 100.00, 0, 100.00, 'oxxo', 'pending', null,
    'cs_test_ea_o3', null);
select public.grant_for_order(pg_temp.id('O1'));
select public.grant_for_order(pg_temp.id('O2'));
select public.revoke_access((select id from public.access_grants where order_id = pg_temp.id('O2')), 'refund');

-- ===================================================================== A1. El fin del acceso de una compra pagada
select pg_temp.as_user('ua');
select pg_temp.expect(
  (select count(*) = 1 and bool_and(order_id = pg_temp.id('O1') and active
      and ends_at > now() + interval '11 months' and ends_at < now() + interval '13 months'
      and ends_at > starts_at)
   from public.my_order_access()),
  'A1. La compra pagada no dio un renglón con su acceso vigente a 12 meses');
select ends_at as fin_visto, starts_at as inicio_visto from public.my_order_access() \gset
reset role;
select pg_temp.expect(
  (select g.ends_at = :'fin_visto'::timestamptz and g.starts_at = :'inicio_visto'::timestamptz
   from public.access_grants g where g.order_id = pg_temp.id('O1')),
  'A1. El fin que ve el alumno no es el de access_grants');

-- ===================================================================== A2. Pendiente y ajeno
select pg_temp.as_user('uc');
select pg_temp.expect((select count(*) = 0 from public.my_order_access()),
  'A2. Una orden pendiente dio un renglón de acceso');
reset role;
select pg_temp.as_user('ud');
select pg_temp.expect((select count(*) = 0 from public.my_order_access()),
  'A2. Un alumno sin compras vio el acceso de otro');
reset role;

-- ===================================================================== A3. Acceso quitado
select pg_temp.as_user('ub');
select pg_temp.expect(
  (select count(*) = 1 and bool_and(order_id = pg_temp.id('O2') and not active) from public.my_order_access()),
  'A3. Un acceso quitado por reembolso debía salir como no activo');
select pg_temp.expect(
  (select array_agg(c order by c) = array['active', 'ends_at', 'order_id', 'starts_at']
   from (select jsonb_object_keys(to_jsonb(a)) c from public.my_order_access() a limit 4) k),
  'A3. La función trae columnas de más, por ejemplo la razón del reembolso');
reset role;

-- ===================================================================== A4. Sesión y permisos
select pg_temp.as_no_session();
select pg_temp.expect(pg_temp.state('select * from public.my_order_access()') = '28000',
  'A4. Sin sesión se pudo llamar a my_order_access');
reset role;
select pg_temp.as_anon();
select pg_temp.expect(pg_temp.state('select * from public.my_order_access()') = '42501',
  'A4. Anon pudo llamar a my_order_access');
reset role;
select pg_temp.expect(
  has_function_privilege('authenticated', 'public.my_order_access()', 'execute')
  and not has_function_privilege('anon', 'public.my_order_access()', 'execute')
  and not has_function_privilege('service_role', 'public.my_order_access()', 'execute')
  and exists (select 1 from pg_proc p where p.oid = 'public.my_order_access()'::regprocedure
    and p.prosecdef and p.provolatile = 's' and exists (select 1 from unnest(p.proconfig) c where c like 'search_path=%')),
  'A4. my_order_access debe ser stable, security definer con search_path fijo y solo de authenticated');

rollback;

\echo 'TODAS LAS PRUEBAS DE MY_ORDER_ACCESS PASARON'
