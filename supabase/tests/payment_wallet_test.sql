-- Pruebas de la billetera de una compra (migración 20270213000001_payment_wallet.sql). Usa usuarios y catálogo propios
-- (prefijo 7a) y una sola transacción que se deshace al final. Prueba
--   W1  record_payment_wallet anota la billetera en la compra del carrito de ese cobro y en sus hijas
--   W2  y en la orden suelta de ese cobro
--   W3  lo ya anotado no cambia, un cobro de nadie da 0 y una billetera o un cobro inválidos se rechazan
--   W4  my_purchase_wallets solo da lo del alumno y solo lo que tiene billetera
--   W5  sin sesión y con anon se rechaza, y la forma y los permisos de las funciones
\set ON_ERROR_STOP on

create or replace function pg_temp.id(k text) returns uuid language plpgsql immutable as $$
declare
  v text := '{
    "ua": "7a000000-0000-0000-0000-0000000000a1", "ub": "7a000000-0000-0000-0000-0000000000a2",
    "S1": "7a100000-0000-0000-0000-000000000001", "S2": "7a100000-0000-0000-0000-000000000002",
    "P1": "7a500000-0000-0000-0000-000000000001", "P2": "7a500000-0000-0000-0000-000000000002",
    "PR1": "7a600000-0000-0000-0000-000000000001", "PR2": "7a600000-0000-0000-0000-000000000002",
    "C1": "7a200000-0000-0000-0000-000000000001",
    "O1": "7a700000-0000-0000-0000-000000000001", "O2": "7a700000-0000-0000-0000-000000000002",
    "O3": "7a700000-0000-0000-0000-000000000003", "O4": "7a700000-0000-0000-0000-000000000004"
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
  (pg_temp.id('ua'), '7a-billetera@x.mx', '{"alias":"7A Billetera"}'),
  (pg_temp.id('ub'), '7a-otra@x.mx', '{"alias":"7A Otra"}');
insert into public.subjects (id, slug, title, status, position) values
  (pg_temp.id('S1'), '7a-materia', '7A Materia', 'published', 1),
  (pg_temp.id('S2'), '7a-materia-dos', '7A Materia dos', 'published', 2);
insert into public.products (id, kind, subject_id, access_months, visible) values
  (pg_temp.id('P1'), 'subject', pg_temp.id('S1'), 12, true),
  (pg_temp.id('P2'), 'subject', pg_temp.id('S2'), 12, true);
insert into public.product_prices (id, product_id, amount_mxn, billing) values
  (pg_temp.id('PR1'), pg_temp.id('P1'), 100.00, 'one_time'),
  (pg_temp.id('PR2'), pg_temp.id('P2'), 100.00, 'one_time');
-- La compra del carrito con dos órdenes, cobrada en pi_test_7a_c1
insert into public.course_checkouts (id, user_id, method, list_total_mxn, charged_total_mxn)
  values (pg_temp.id('C1'), pg_temp.id('ua'), 'card', 200.00, 200.00);
insert into public.orders (id, user_id, product_id, price_id, list_price_mxn, credits_applied_mxn, charged_mxn,
  method, status, checkout_id) values
  (pg_temp.id('O1'), pg_temp.id('ua'), pg_temp.id('P1'), pg_temp.id('PR1'), 100.00, 0, 100.00, 'card', 'pending',
    pg_temp.id('C1')),
  (pg_temp.id('O2'), pg_temp.id('ua'), pg_temp.id('P2'), pg_temp.id('PR2'), 100.00, 0, 100.00, 'card', 'pending',
    pg_temp.id('C1'));
update public.course_checkouts set checkout_session_id = 'cs_test_7a_c1', payment_intent_id = 'pi_test_7a_c1'
  where id = pg_temp.id('C1');
-- Una orden suelta de ua cobrada en pi_test_7a_o3 y otra de ub en pi_test_7a_o4
insert into public.orders (id, user_id, product_id, price_id, list_price_mxn, credits_applied_mxn, charged_mxn,
  method, status, paid_at, checkout_session_id, payment_intent_id) values
  (pg_temp.id('O3'), pg_temp.id('ua'), pg_temp.id('P1'), pg_temp.id('PR1'), 100.00, 0, 100.00, 'card', 'paid', now(),
    'cs_test_7a_o3', 'pi_test_7a_o3'),
  (pg_temp.id('O4'), pg_temp.id('ub'), pg_temp.id('P1'), pg_temp.id('PR1'), 100.00, 0, 100.00, 'card', 'paid', now(),
    'cs_test_7a_o4', 'pi_test_7a_o4');

select pg_temp.expect(
  (select count(*) = 0 from public.orders where user_id in (pg_temp.id('ua'), pg_temp.id('ub')) and wallet is not null)
  and (select wallet is null from public.course_checkouts where id = pg_temp.id('C1')),
  'W0. Una compra nueva ya traía billetera');

-- ===================================================================== W1. El carrito y sus hijas
select pg_temp.expect(public.record_payment_wallet('pi_test_7a_c1', 'apple_pay') = 3,
  'W1. Debían anotarse la compra del carrito y sus dos órdenes');
select pg_temp.expect(
  (select wallet = 'apple_pay' from public.course_checkouts where id = pg_temp.id('C1'))
  and (select count(*) = 2 and bool_and(wallet = 'apple_pay') from public.orders where checkout_id = pg_temp.id('C1'))
  and (select method = 'card' from public.course_checkouts where id = pg_temp.id('C1')),
  'W1. La billetera no quedó en la compra y sus órdenes, o cambió method');

-- ===================================================================== W2. La orden suelta
select pg_temp.expect(public.record_payment_wallet('pi_test_7a_o3', 'google_pay') = 1,
  'W2. Debía anotarse la orden suelta');
select pg_temp.expect(
  (select wallet = 'google_pay' and status = 'paid' and method = 'card' from public.orders where id = pg_temp.id('O3'))
  and (select wallet is null from public.orders where id = pg_temp.id('O4')),
  'W2. La billetera no quedó en la orden de ese cobro, o tocó otra');

-- ===================================================================== W3. Repetidos, ajenos e inválidos
select pg_temp.expect(public.record_payment_wallet('pi_test_7a_c1', 'google_pay') = 0
  and (select wallet = 'apple_pay' from public.course_checkouts where id = pg_temp.id('C1')),
  'W3. Un aviso repetido cambió la billetera ya anotada');
select pg_temp.expect(public.record_payment_wallet('pi_test_7a_nadie', 'apple_pay') = 0,
  'W3. Un cobro que no es de ninguna compra anotó algo');
select pg_temp.expect(pg_temp.state($q$select public.record_payment_wallet('pi_test_7a_o4', 'samsung_pay')$q$) = '22023'
  and pg_temp.state($q$select public.record_payment_wallet('', 'apple_pay')$q$) = '22023'
  and pg_temp.state($q$select public.record_payment_wallet(null, 'apple_pay')$q$) = '22023',
  'W3. Una billetera o un cobro inválidos no se rechazaron');
select pg_temp.expect(pg_temp.state($q$update public.orders set wallet = 'link' where id = pg_temp.id('O4')$q$) = '23514',
  'W3. La columna aceptó una billetera que la app no ofrece');

-- ===================================================================== W4. Lo que ve el alumno
select pg_temp.as_user('ua');
select pg_temp.expect(
  (select count(*) = 4 from public.my_purchase_wallets())
  and (select wallet = 'apple_pay' from public.my_purchase_wallets() where id = pg_temp.id('C1'))
  and (select wallet = 'google_pay' from public.my_purchase_wallets() where id = pg_temp.id('O3'))
  and not exists (select 1 from public.my_purchase_wallets() where id = pg_temp.id('O4')),
  'W4. El alumno no vio la billetera de sus compras, o vio la de otro');
select pg_temp.expect(
  (select array_agg(c order by c) = array['id', 'wallet']
   from (select jsonb_object_keys(to_jsonb(w)) c from public.my_purchase_wallets() w limit 2) k),
  'W4. La función trae columnas de más');
reset role;
select pg_temp.as_user('ub');
select pg_temp.expect((select count(*) = 0 from public.my_purchase_wallets()),
  'W4. Una compra sin billetera dio un renglón');
reset role;

-- ===================================================================== W5. Sesión y permisos
select pg_temp.as_no_session();
select pg_temp.expect(pg_temp.state('select * from public.my_purchase_wallets()') = '28000',
  'W5. Sin sesión se pudo llamar a my_purchase_wallets');
select pg_temp.expect(pg_temp.state($q$select public.record_payment_wallet('pi_test_7a_o4', 'apple_pay')$q$) = '42501',
  'W5. Una sesión pudo anotar una billetera');
reset role;
select pg_temp.as_anon();
select pg_temp.expect(pg_temp.state('select * from public.my_purchase_wallets()') = '42501',
  'W5. Anon pudo llamar a my_purchase_wallets');
reset role;
select pg_temp.expect(
  has_function_privilege('authenticated', 'public.my_purchase_wallets()', 'execute')
  and not has_function_privilege('anon', 'public.my_purchase_wallets()', 'execute')
  and not has_function_privilege('service_role', 'public.my_purchase_wallets()', 'execute')
  and has_function_privilege('service_role', 'public.record_payment_wallet(text, text)', 'execute')
  and not has_function_privilege('authenticated', 'public.record_payment_wallet(text, text)', 'execute')
  and not has_function_privilege('anon', 'public.record_payment_wallet(text, text)', 'execute')
  and not exists (
    select 1 from pg_proc p
    where p.oid in ('public.my_purchase_wallets()'::regprocedure, 'public.record_payment_wallet(text, text)'::regprocedure)
      and (not p.prosecdef or p.proacl is null
        or exists (select 1 from aclexplode(p.proacl) a where a.grantee = 0)
        or not exists (select 1 from unnest(p.proconfig) c where c like 'search_path=%'))),
  'W5. Las funciones deben ser security definer con search_path fijo, sin public, y cada una de quien le toca');

rollback;

\echo 'TODAS LAS PRUEBAS DE LA BILLETERA DE UNA COMPRA PASARON'
