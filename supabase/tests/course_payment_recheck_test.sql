-- Pruebas de volver a consultar el pago de una compra del carrito (migración 20270122000003_course_payment_recheck.sql).
-- Corre sobre la misma base que las demás, con usuarios y catálogo propios (prefijo 7c) y dentro de una sola transacción
-- que se deshace al final. Los montos son datos de prueba de esta transacción, no precios reales. Prueba
--   R1  permisos por rol y forma de las dos funciones
--   R2  el tipo nuevo de la bitácora, sin perder los que ya había
--   R3  el renglón de la bitácora, uno por consulta, sin correos, y sin renglón si la compra no existe
--   R4  quien no es administrador no consulta ni deja renglón
--   R5  la lectura del servidor, con sesión, sin sesión y sin compra
--   R6  liquidar con el id de aviso de la consulta, y que el aviso de la pasarela que llegue después, o la consulta
--       repetida, no dupliquen pagos, accesos, comisiones, créditos ni el correo
--   R7  la bitácora global muestra la consulta
\set ON_ERROR_STOP on

create or replace function pg_temp.id(k text) returns uuid language plpgsql immutable as $$
declare
  v text := '{
    "adm": "7c000000-0000-0000-0000-0000000000a1", "in1": "7c000000-0000-0000-0000-0000000000b1",
    "u1": "7c000000-0000-0000-0000-0000000000c1", "u2": "7c000000-0000-0000-0000-0000000000c2",
    "S1": "7c100000-0000-0000-0000-000000000001", "S2": "7c100000-0000-0000-0000-000000000002",
    "B1": "7c200000-0000-0000-0000-000000000001", "B2": "7c200000-0000-0000-0000-000000000002",
    "L1": "7c300000-0000-0000-0000-000000000001",
    "PL1": "7c400000-0000-0000-0000-000000000001", "PB2": "7c400000-0000-0000-0000-000000000002",
    "NOPE": "7c900000-0000-0000-0000-000000000009"
  }';
begin
  if v::jsonb ->> k is null then raise exception 'Llave de prueba desconocida %', k; end if;
  return (v::jsonb ->> k)::uuid;
end $$;

create or replace function pg_temp.as_user(k text, aal text default 'aal2') returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', pg_temp.id(k)::text, 'role', 'authenticated', 'aal', aal)::text, true);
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

-- De vuelta al dueño de la base y sin sesión, como llama el servidor con la llave de servicio
create or replace function pg_temp.as_owner() returns void language plpgsql as $$
begin
  execute 'reset role';
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '', true);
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

-- Pide permiso para consultar como el usuario k. Devuelve true, false o el código del error. Deja el rol como estaba
create or replace function pg_temp.begin_as(k text, c uuid) returns text language plpgsql as $$
declare
  v text;
begin
  perform pg_temp.as_user(k);
  begin
    v := public.admin_begin_payment_recheck(c)::text;
  exception when others then
    v := sqlstate;
  end;
  execute 'reset role';
  return v;
end $$;

-- Cuántos renglones de consulta tiene una compra en la bitácora. Se llama como dueño de la base
create or replace function pg_temp.rows_of(c uuid) returns bigint language sql as $$
  select count(*) from public.admin_course_actions a
   where a.action = 'payment_rechecked' and a.target_id is not distinct from c::text
$$;

-- Todos los renglones de consulta de la bitácora
create or replace function pg_temp.all_rows() returns bigint language sql as $$
  select count(*) from public.admin_course_actions a where a.action = 'payment_rechecked'
$$;

-- La compra de la prueba que tiene esa sesión
create or replace function pg_temp.cart(p_session text) returns uuid language sql as $$
  select c.id from public.course_checkouts c where c.checkout_session_id = p_session
$$;

-- Lo que una compra tiene en cada libro, en una línea, para ver que nada se duplicó
create or replace function pg_temp.books(c uuid) returns text language sql as $$
  select concat_ws(',',
    (select count(*) from public.payments p where p.order_id in (select o.id from public.orders o where o.checkout_id = c)),
    (select count(*) from public.access_grants g where g.order_id in (select o.id from public.orders o where o.checkout_id = c)),
    (select count(*) from public.commission_ledger l where l.order_id in (select o.id from public.orders o where o.checkout_id = c)),
    (select count(*) from public.credit_ledger e where e.order_id in (select o.id from public.orders o where o.checkout_id = c)),
    (select count(*) from public.email_outbox m where m.dedupe_key = 'course_purchase:checkout:' || c::text))
$$;

begin;

-- ===================================================================== Preparación, como dueño de la base
insert into auth.users (id, email, raw_user_meta_data) values
  (pg_temp.id('adm'), '7c-admin@x.mx', '{"alias":"7C Admin"}'),
  (pg_temp.id('in1'), '7c-instructor@x.mx', '{"alias":"7C Instructor"}'),
  (pg_temp.id('u1'), '7c-alumno1@x.mx', '{"alias":"7C Alumno 1"}'),
  (pg_temp.id('u2'), '7c-alumno2@x.mx', '{"alias":"7C Alumno 2"}');
update public.user_roles set role = 'admin' where user_id = pg_temp.id('adm');
update public.user_roles set role = 'instructor' where user_id = pg_temp.id('in1');

insert into public.subjects (id, slug, title, instructor_id, status, position) values
  (pg_temp.id('S1'), '7c-materia-1', '7C Materia Uno', pg_temp.id('in1'), 'published', 1),
  (pg_temp.id('S2'), '7c-materia-2', '7C Materia Dos', pg_temp.id('in1'), 'published', 2);
insert into public.blocks (id, subject_id, slug, title, status, position) values
  (pg_temp.id('B1'), pg_temp.id('S1'), '7c-bloque-1', '7C Bloque Uno', 'published', 1),
  (pg_temp.id('B2'), pg_temp.id('S2'), '7c-bloque-2', '7C Bloque Dos', 'published', 1);
insert into public.lessons (id, block_id, title, status, position) values
  (pg_temp.id('L1'), pg_temp.id('B1'), '7C Clase Uno', 'published', 1);
insert into public.products (id, kind, lesson_id, block_id, subject_id, plan, access_months, visible) values
  (pg_temp.id('PL1'), 'lesson', pg_temp.id('L1'), null, null, null, 12, true),
  (pg_temp.id('PB2'), 'block', null, pg_temp.id('B2'), null, null, 6, true);
insert into public.product_prices (product_id, amount_mxn, billing) values
  (pg_temp.id('PL1'), 100.00, 'one_time'), (pg_temp.id('PB2'), 300.00, 'one_time');
update public.platform_settings set value = '{"enabled":true,"paused":[]}'::jsonb where key = 'email_delivery';

-- Las compras de la prueba, las dos pendientes
--   cs_test_7c_cart  u1, la clase y la unidad con tarjeta, con su sesión de Stripe ya ligada
--   la de u2         la clase con tarjeta, que nunca abrió su página de pago y no tiene sesión
do $$
declare
  c jsonb;
begin
  c := public.open_course_checkout(pg_temp.id('u1'), array[pg_temp.id('PL1'), pg_temp.id('PB2')], 'card', null, 40000);
  if c ->> 'ok' is distinct from 'true' then raise exception 'El carrito de u1 no se abrió, %', c; end if;
  if not public.attach_cart_session((c ->> 'checkout_id')::uuid, 'cs_test_7c_cart', now() + interval '30 minutes') then
    raise exception 'La sesión de u1 no se ligó';
  end if;
  c := public.open_course_checkout(pg_temp.id('u2'), array[pg_temp.id('PL1')], 'card', null, 10000);
  if c ->> 'ok' is distinct from 'true' then raise exception 'El carrito de u2 no se abrió, %', c; end if;
end $$;
select pg_temp.expect(pg_temp.cart('cs_test_7c_cart') is not null
  and (select count(*) = 1 from public.course_checkouts c where c.user_id = pg_temp.id('u2')
        and c.checkout_session_id is null and c.status = 'pending'),
  'Preparación. Debían quedar la compra con sesión y la compra sin sesión');

-- ===================================================================== R1. Permisos y forma
select pg_temp.expect(
  has_function_privilege('authenticated', 'public.admin_begin_payment_recheck(uuid)', 'execute')
  and not has_function_privilege('anon', 'public.admin_begin_payment_recheck(uuid)', 'execute')
  and not has_function_privilege('service_role', 'public.admin_begin_payment_recheck(uuid)', 'execute'),
  'R1. admin_begin_payment_recheck solo debe ejecutarla una sesión iniciada');
select pg_temp.expect(
  has_function_privilege('service_role', 'public.course_payment_recheck_target(uuid)', 'execute')
  and not has_function_privilege('anon', 'public.course_payment_recheck_target(uuid)', 'execute')
  and not has_function_privilege('authenticated', 'public.course_payment_recheck_target(uuid)', 'execute'),
  'R1. course_payment_recheck_target solo debe ejecutarla el servidor');
select pg_temp.expect(
  (select count(*) = 2 and bool_and(p.prosecdef)
     and bool_and(exists (select 1 from unnest(p.proconfig) c where c like 'search_path=%'))
     and bool_and(not exists (select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
                              where a.grantee = 0))
   from pg_proc p
   where p.oid in ('public.admin_begin_payment_recheck(uuid)'::regprocedure,
     'public.course_payment_recheck_target(uuid)'::regprocedure)),
  'R1. Las dos funciones deben ser security definer, con search_path fijo y sin permiso para public');
select pg_temp.expect(
  (select p.provolatile = 's' from pg_proc p where p.oid = 'public.course_payment_recheck_target(uuid)'::regprocedure),
  'R1. La lectura del servidor debe ser de solo lectura');

-- ===================================================================== R2. El tipo nuevo de la bitácora
select pg_temp.expect(
  (select pg_get_constraintdef(oid) like '%payment_rechecked%' and pg_get_constraintdef(oid) like '%access_granted%'
     and pg_get_constraintdef(oid) like '%setting_updated%' and pg_get_constraintdef(oid) like '%feature_flag_set%'
     and pg_get_constraintdef(oid) like '%user_deleted%' and pg_get_constraintdef(oid) like '%instructor_panel_write%'
   from pg_constraint where conrelid = 'public.admin_course_actions'::regclass and conname = 'admin_course_actions_action_check'),
  'R2. El CHECK de la bitácora debía sumar payment_rechecked sin perder los tipos anteriores');

-- ===================================================================== R3. El renglón de la bitácora
do $$
declare
  v uuid := pg_temp.cart('cs_test_7c_cart');
  r text;
  n bigint;
  d jsonb;
  a record;
begin
  perform pg_temp.expect(pg_temp.rows_of(v) = 0, 'R3. La compra no debía tener consultas todavía');
  r := pg_temp.begin_as('adm', v);
  perform pg_temp.expect(r = 'true', 'R3. El administrador debía poder consultar, y recibió ' || coalesce(r, 'nada'));
  n := pg_temp.rows_of(v);
  perform pg_temp.expect(n = 1, 'R3. La consulta debía dejar un renglón y dejó ' || n::text);
  select x.actor_id, x.target_user, x.target_id, x.detail into a
    from public.admin_course_actions x where x.action = 'payment_rechecked' and x.target_id = v::text;
  d := a.detail;
  perform pg_temp.expect(a.actor_id = pg_temp.id('adm') and a.target_user = pg_temp.id('u1'),
    'R3. El renglón debía decir quién consultó y de qué alumno');
  perform pg_temp.expect(d = jsonb_build_object('provider', 'stripe', 'method', 'card', 'status', 'pending'),
    'R3. El detalle debía llevar solo la pasarela, la forma de pago y el estado, ' || coalesce(d::text, 'nada'));
  perform pg_temp.expect(position('@' in d::text) = 0 and position('cs_test' in d::text) = 0,
    'R3. El detalle no debe llevar correos ni la sesión de pago');
  -- Cada consulta deja su renglón
  r := pg_temp.begin_as('adm', v);
  n := pg_temp.rows_of(v);
  perform pg_temp.expect(r = 'true' and n = 2, 'R3. La segunda consulta debía dejar otro renglón');
  -- Una compra que no existe no deja renglón
  n := pg_temp.all_rows();
  r := pg_temp.begin_as('adm', pg_temp.id('NOPE'));
  perform pg_temp.expect(r = 'false', 'R3. Una compra que no existe debía contestar false, y contestó ' || coalesce(r, 'nada'));
  r := pg_temp.begin_as('adm', null);
  perform pg_temp.expect(r = 'false', 'R3. Sin compra debía contestar false, y contestó ' || coalesce(r, 'nada'));
  perform pg_temp.expect(pg_temp.all_rows() = n, 'R3. Una compra que no existe no debe dejar renglón');
end $$;

-- ===================================================================== R4. Quien no es administrador
do $$
declare
  v uuid := pg_temp.cart('cs_test_7c_cart');
  n bigint := pg_temp.all_rows();
  c text := format('select public.admin_begin_payment_recheck(%L)', pg_temp.cart('cs_test_7c_cart'));
  t text := format('select public.course_payment_recheck_target(%L)', pg_temp.cart('cs_test_7c_cart'));
  k text;
  r text;
begin
  foreach k in array array['u1', 'u2', 'in1'] loop
    r := pg_temp.begin_as(k, v);
    perform pg_temp.expect(r = '42501', 'R4. ' || k || ' debía recibir 42501 y recibió ' || coalesce(r, 'nada'));
    perform pg_temp.as_user(k);
    r := pg_temp.state(t);
    reset role;
    perform pg_temp.expect(r = '42501', 'R4. ' || k || ' no debe leer la compra del servidor, ' || coalesce(r, 'nada'));
  end loop;
  perform pg_temp.as_user('adm');
  r := pg_temp.state(t);
  reset role;
  perform pg_temp.expect(r = '42501', 'R4. Ni el administrador lee la compra del servidor por la API, ' || coalesce(r, 'nada'));
  perform pg_temp.as_no_session();
  r := pg_temp.state(c);
  reset role;
  perform pg_temp.expect(r = '28000', 'R4. Sin sesión debía recibir 28000, ' || coalesce(r, 'nada'));
  perform pg_temp.as_anon();
  r := pg_temp.state(c);
  reset role;
  perform pg_temp.expect(r = '42501', 'R4. anon debía recibir 42501, ' || coalesce(r, 'nada'));
  perform pg_temp.expect(pg_temp.all_rows() = n, 'R4. Un intento rechazado no debe dejar renglón');
end $$;

-- ===================================================================== R5. La lectura del servidor
do $$
declare
  v uuid := pg_temp.cart('cs_test_7c_cart');
  v2 uuid := (select c.id from public.course_checkouts c where c.user_id = pg_temp.id('u2'));
  s jsonb;
begin
  perform pg_temp.as_owner();
  s := public.course_payment_recheck_target(v);
  perform pg_temp.expect((s ->> 'checkout_id')::uuid = v and s ->> 'status' = 'pending' and s ->> 'provider' = 'stripe'
      and s ->> 'method' = 'card' and s ->> 'session_id' = 'cs_test_7c_cart'
      and (s ->> 'expires_at')::timestamptz > now(),
    'R5. La lectura no dio la compra como se esperaba, ' || coalesce(s::text, 'nada'));
  perform pg_temp.expect(
    (select array_agg(k order by k) from jsonb_object_keys(s) as k)
      = array['checkout_id', 'expires_at', 'method', 'provider', 'session_id', 'status'],
    'R5. La lectura debe traer solo sus seis campos, sin el alumno ni montos');
  perform pg_temp.expect(position('@' in s::text) = 0, 'R5. La lectura no debe llevar correos');
  s := public.course_payment_recheck_target(v2);
  perform pg_temp.expect(s ->> 'status' = 'pending' and s -> 'session_id' = 'null'::jsonb,
    'R5. Una compra que no abrió su página de pago debía venir sin sesión, ' || coalesce(s::text, 'nada'));
  perform pg_temp.expect(public.course_payment_recheck_target(pg_temp.id('NOPE')) is null
      and public.course_payment_recheck_target(null) is null,
    'R5. Una compra que no existe debía venir en null');
end $$;

-- ===================================================================== R6. Liquidar con el id de la consulta no duplica
-- Lo que hace la Edge Function cuando la pasarela dice que la compra ya se pagó. Su id de aviso es recheck, la compra
-- y paid, que no choca con el evt de Stripe. Después llega tarde el aviso de Stripe y el administrador consulta otra vez
do $$
declare
  v uuid := pg_temp.cart('cs_test_7c_cart');
  ev text := 'recheck:' || pg_temp.cart('cs_test_7c_cart')::text || ':paid';
  r jsonb;
  v_before text;
  v_after text;
begin
  perform pg_temp.as_owner();
  r := public.settle_course_checkout(v, now(), 'pi_7c_cart', 40000, 'mxn', ev, '{"source":"admin_recheck"}'::jsonb);
  perform pg_temp.expect(r ->> 'status' = 'paid' and (r ->> 'orders')::integer = 2,
    'R6. La consulta debía liquidar la compra, ' || coalesce(r::text, 'nada'));
  perform pg_temp.expect((select status = 'paid' and payment_intent_id = 'pi_7c_cart' from public.course_checkouts
      where id = v), 'R6. La compra debía quedar pagada con su cobro');
  perform pg_temp.expect((select processed_at is not null and result = 'paid' from public.payment_webhook_events
      where provider = 'stripe' and event_id = ev), 'R6. El aviso de la consulta debía quedar registrado');
  v_before := pg_temp.books(v);
  perform pg_temp.expect(v_before like '2,2,%' and v_before like '%,1',
    'R6. Debían quedar dos pagos, dos accesos y un correo, y hay ' || v_before);
  -- El aviso de Stripe llega tarde, con su propio id
  r := public.settle_course_checkout(v, now(), 'pi_7c_cart', 40000, 'mxn', 'evt_7c_tarde', '{"id":"evt_7c_tarde"}'::jsonb);
  perform pg_temp.expect(r ->> 'status' = 'already_paid',
    'R6. El aviso tardío debía contestar already_paid, ' || coalesce(r::text, 'nada'));
  -- La misma consulta otra vez
  r := public.settle_course_checkout(v, now(), 'pi_7c_cart', 40000, 'mxn', ev, '{"source":"admin_recheck"}'::jsonb);
  perform pg_temp.expect(r ->> 'status' = 'duplicate',
    'R6. La consulta repetida debía contestar duplicate, ' || coalesce(r::text, 'nada'));
  v_after := pg_temp.books(v);
  perform pg_temp.expect(v_after = v_before,
    'R6. Un aviso tardío o una consulta repetida duplicó algo. Antes ' || v_before || ' y después ' || v_after);
  perform pg_temp.expect(public.course_payment_recheck_target(v) ->> 'status' = 'paid',
    'R6. La lectura del servidor debía decir pagada');
end $$;

-- ===================================================================== R7. La bitácora global
do $$
declare
  v uuid := pg_temp.cart('cs_test_7c_cart');
  v_admin text := (select p.alias::text from public.profiles p where p.id = pg_temp.id('adm'));
  v_student text := (select p.alias::text from public.profiles p where p.id = pg_temp.id('u1'));
  n bigint;
  ok boolean;
begin
  perform pg_temp.expect(v_admin is not null and v_student is not null, 'R7. Faltan los alias de la prueba');
  perform pg_temp.as_user('adm');
  select count(*), bool_and(x.action_group = 'other' and x.actor_alias = v_admin and x.target_alias = v_student)
    into n, ok
    from public.admin_action_log('other', null, null, 100, 0) x
   where x.action = 'payment_rechecked' and x.target_id = v::text;
  reset role;
  perform pg_temp.expect(n = 2 and ok,
    'R7. La bitácora global debía mostrar las dos consultas con el alias de quien consultó y del alumno');
end $$;

rollback;

\echo 'TODAS LAS PRUEBAS DE VOLVER A CONSULTAR EL PAGO PASARON'
