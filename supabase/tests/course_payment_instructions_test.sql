-- Pruebas de la ficha de pago (migración 20270103000004_course_payment_instructions.sql). Usa usuarios y catálogo propios
-- (prefijo ec) y una sola transacción que se deshace al final. Prueba
--   C1  el servidor guarda la ficha de OXXO y la de SPEI, y un aviso repetido no duplica
--   C2  se rechaza un enlace que no es de Stripe por https, un tipo raro, un cobro raro y una orden que no existe
--   C3  una orden pagada o de otro método no guarda nada
--   C4  el alumno ve solo las suyas pendientes y vigentes, con las columnas justas
--   C5  sin sesión y con anon se rechaza, y los permisos y la forma de las funciones
--   C6  la tabla no se lee ni se escribe desde la API
\set ON_ERROR_STOP on

create or replace function pg_temp.id(k text) returns uuid language plpgsql immutable as $$
declare
  v text := '{
    "ua": "ec000000-0000-0000-0000-0000000000c1", "ub": "ec000000-0000-0000-0000-0000000000c2",
    "S1": "ec100000-0000-0000-0000-000000000001", "S2": "ec100000-0000-0000-0000-000000000002",
    "S3": "ec100000-0000-0000-0000-000000000003",
    "P1": "ec500000-0000-0000-0000-000000000001", "P2": "ec500000-0000-0000-0000-000000000002",
    "P3": "ec500000-0000-0000-0000-000000000003",
    "PR1": "ec600000-0000-0000-0000-000000000001", "PR2": "ec600000-0000-0000-0000-000000000002",
    "PR3": "ec600000-0000-0000-0000-000000000003",
    "O1": "ec700000-0000-0000-0000-000000000001", "O2": "ec700000-0000-0000-0000-000000000002",
    "O3": "ec700000-0000-0000-0000-000000000003", "O4": "ec700000-0000-0000-0000-000000000004",
    "NOPE": "ec700000-0000-0000-0000-0000000000ff"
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
  (pg_temp.id('ua'), 'ec-uno@x.mx', '{"alias":"EC Uno"}'),
  (pg_temp.id('ub'), 'ec-dos@x.mx', '{"alias":"EC Dos"}');
insert into public.subjects (id, slug, title, status, position) values
  (pg_temp.id('S1'), 'ec-materia-1', 'EC Materia 1', 'published', 1),
  (pg_temp.id('S2'), 'ec-materia-2', 'EC Materia 2', 'published', 2),
  (pg_temp.id('S3'), 'ec-materia-3', 'EC Materia 3', 'published', 3);
insert into public.products (id, kind, subject_id, access_months, visible) values
  (pg_temp.id('P1'), 'subject', pg_temp.id('S1'), 12, true),
  (pg_temp.id('P2'), 'subject', pg_temp.id('S2'), 12, true),
  (pg_temp.id('P3'), 'subject', pg_temp.id('S3'), 12, true);
insert into public.product_prices (id, product_id, amount_mxn, billing) values
  (pg_temp.id('PR1'), pg_temp.id('P1'), 100.00, 'one_time'),
  (pg_temp.id('PR2'), pg_temp.id('P2'), 100.00, 'one_time'),
  (pg_temp.id('PR3'), pg_temp.id('P3'), 100.00, 'one_time');
-- O1 OXXO pendiente de ua, O2 SPEI pendiente de ua, O3 pagada de ua, O4 OXXO pendiente de ub
insert into public.orders (id, user_id, product_id, price_id, list_price_mxn, credits_applied_mxn, charged_mxn,
  method, status, paid_at, checkout_session_id, payment_intent_id) values
  (pg_temp.id('O1'), pg_temp.id('ua'), pg_temp.id('P1'), pg_temp.id('PR1'), 100.00, 0, 100.00, 'oxxo', 'pending', null,
    'cs_test_ec_o1', null),
  (pg_temp.id('O2'), pg_temp.id('ua'), pg_temp.id('P2'), pg_temp.id('PR2'), 100.00, 0, 100.00, 'spei', 'pending', null,
    'cs_test_ec_o2', null),
  (pg_temp.id('O3'), pg_temp.id('ua'), pg_temp.id('P3'), pg_temp.id('PR3'), 100.00, 0, 100.00, 'card', 'paid', now(),
    'cs_test_ec_o3', 'pi_test_ec_o3'),
  (pg_temp.id('O4'), pg_temp.id('ub'), pg_temp.id('P1'), pg_temp.id('PR1'), 100.00, 0, 100.00, 'oxxo', 'pending', null,
    'cs_test_ec_o4', null);

-- ===================================================================== C1. El servidor guarda la ficha
select pg_temp.expect(
  public.record_course_payment_instructions(pg_temp.id('O1'), 'oxxo',
    'https://payments.stripe.com/oxxo/voucher/test_ec1', now() + interval '3 days', 'pi_test_ec_o1'),
  'C1. No guardó la ficha de OXXO');
select pg_temp.expect(
  public.record_course_payment_instructions(pg_temp.id('O2'), 'spei',
    'https://payments.stripe.com/mx_bank_transfer/instructions/test_ec2', null, 'pi_test_ec_o2'),
  'C1. No guardó las instrucciones de SPEI');
select pg_temp.expect(
  public.record_course_payment_instructions(pg_temp.id('O4'), 'oxxo',
    'https://payments.stripe.com/oxxo/voucher/test_ec4', now() + interval '3 days', null),
  'C1. No guardó la ficha del otro alumno');
-- Un aviso repetido cambia el enlace y no duplica la fila, y conserva el vencimiento si el nuevo no trae
select pg_temp.expect(
  public.record_course_payment_instructions(pg_temp.id('O1'), 'oxxo',
    'https://payments.stripe.com/oxxo/voucher/test_ec1b', null, null),
  'C1. El aviso repetido no se aceptó');
select pg_temp.expect(
  (select count(*) = 1 and bool_and(hosted_url = 'https://payments.stripe.com/oxxo/voucher/test_ec1b'
      and expires_at > now() + interval '2 days' and payment_intent = 'pi_test_ec_o1')
   from public.course_payment_instructions where order_id = pg_temp.id('O1')),
  'C1. El aviso repetido duplicó la fila o perdió el vencimiento o el cobro');

-- ===================================================================== C2. Lo inválido se rechaza
select pg_temp.expect(pg_temp.state($$select public.record_course_payment_instructions(
  pg_temp.id('O1'), 'oxxo', 'http://payments.stripe.com/x', null, null)$$) = '22023', 'C2. Aceptó un enlace sin https');
select pg_temp.expect(pg_temp.state($$select public.record_course_payment_instructions(
  pg_temp.id('O1'), 'oxxo', 'https://stripe.com.malo.example/x', null, null)$$) = '22023', 'C2. Aceptó un dominio que no es de Stripe');
select pg_temp.expect(pg_temp.state($$select public.record_course_payment_instructions(
  pg_temp.id('O1'), 'oxxo', 'https://notstripe.com/x', null, null)$$) = '22023', 'C2. Aceptó notstripe.com');
select pg_temp.expect(pg_temp.state($$select public.record_course_payment_instructions(
  pg_temp.id('O1'), 'oxxo', 'javascript:alert(1)', null, null)$$) = '22023', 'C2. Aceptó un enlace javascript');
select pg_temp.expect(pg_temp.state($$select public.record_course_payment_instructions(
  pg_temp.id('O1'), 'card', 'https://payments.stripe.com/x', null, null)$$) = '22023', 'C2. Aceptó un tipo de ficha que no existe');
select pg_temp.expect(pg_temp.state($$select public.record_course_payment_instructions(
  pg_temp.id('O1'), 'oxxo', 'https://payments.stripe.com/x', null, 'no-es-un-cobro')$$) = '22023', 'C2. Aceptó un cobro mal formado');
select pg_temp.expect(pg_temp.state($$select public.record_course_payment_instructions(
  pg_temp.id('NOPE'), 'oxxo', 'https://payments.stripe.com/x', null, null)$$) = '22023', 'C2. Aceptó una orden que no existe');
select pg_temp.expect(
  (select hosted_url = 'https://payments.stripe.com/oxxo/voucher/test_ec1b' from public.course_payment_instructions
   where order_id = pg_temp.id('O1')),
  'C2. Un intento rechazado cambió la ficha guardada');

-- ===================================================================== C3. Pagada o de otro método
select pg_temp.expect(
  not public.record_course_payment_instructions(pg_temp.id('O3'), 'oxxo', 'https://payments.stripe.com/oxxo/voucher/x', null, null),
  'C3. Guardó una ficha en una orden pagada');
select pg_temp.expect(
  not public.record_course_payment_instructions(pg_temp.id('O1'), 'spei', 'https://payments.stripe.com/x/y', null, null),
  'C3. Guardó una ficha de SPEI en una orden de OXXO');
select pg_temp.expect(
  (select count(*) = 0 from public.course_payment_instructions where order_id = pg_temp.id('O3')),
  'C3. Quedó una fila de una orden pagada');

-- ===================================================================== C4. El alumno ve las suyas
select pg_temp.as_user('ua');
select pg_temp.expect(
  (select count(*) = 2 and bool_and(order_id in (pg_temp.id('O1'), pg_temp.id('O2')))
      and bool_or(order_id = pg_temp.id('O1') and kind = 'oxxo' and hosted_url like 'https://payments.stripe.com/oxxo/%')
      and bool_or(order_id = pg_temp.id('O2') and kind = 'spei')
   from public.my_payment_instructions()),
  'C4. El alumno no vio sus dos fichas pendientes, o vio de más');
select pg_temp.expect(
  (select array_agg(c order by c) = array['expires_at', 'hosted_url', 'kind', 'order_id']
   from (select distinct jsonb_object_keys(to_jsonb(a)) c from public.my_payment_instructions() a) k),
  'C4. La función trae columnas de más, por ejemplo el cobro');
reset role;
-- El vencimiento de la orden es el de la sesión de Checkout. Con él pasado, los datos de SPEI siguen saliendo y sin
-- fecha, y una ficha de OXXO sin fecha propia deja de salir. Se deshace para seguir con lo demás
savepoint sesion_vencida;
update public.orders set expires_at = now() - interval '1 hour' where id in (pg_temp.id('O2'), pg_temp.id('O4'));
update public.course_payment_instructions set expires_at = null where order_id = pg_temp.id('O4');
select pg_temp.as_user('ua');
select pg_temp.expect(
  (select count(*) = 2 and bool_or(order_id = pg_temp.id('O2') and kind = 'spei' and expires_at is null)
   from public.my_payment_instructions()),
  'C4. Los datos de SPEI se escondieron al vencer la sesión de Checkout, o salieron con fecha');
reset role;
select pg_temp.as_user('ub');
select pg_temp.expect((select count(*) = 0 from public.my_payment_instructions()),
  'C4. Salió una ficha de OXXO con la orden ya vencida');
reset role;
rollback to savepoint sesion_vencida;
-- Una ficha vencida y una orden que se pagó dejan de salir
update public.course_payment_instructions set expires_at = now() - interval '1 hour' where order_id = pg_temp.id('O1');
update public.orders set status = 'paid', paid_at = now() where id = pg_temp.id('O2');
select pg_temp.as_user('ua');
select pg_temp.expect((select count(*) = 0 from public.my_payment_instructions()),
  'C4. Salió una ficha vencida o de una orden ya pagada');
reset role;
select pg_temp.as_user('ub');
select pg_temp.expect(
  (select count(*) = 1 and bool_and(order_id = pg_temp.id('O4')) from public.my_payment_instructions()),
  'C4. El otro alumno no vio solo la suya');
reset role;

-- ===================================================================== C5. Sesión y permisos
select pg_temp.as_no_session();
select pg_temp.expect(pg_temp.state('select * from public.my_payment_instructions()') = '28000',
  'C5. Sin sesión se pudo llamar a my_payment_instructions');
reset role;
select pg_temp.as_anon();
select pg_temp.expect(pg_temp.state('select * from public.my_payment_instructions()') = '42501',
  'C5. Anon pudo llamar a my_payment_instructions');
reset role;
select pg_temp.as_user('ua');
select pg_temp.expect(pg_temp.state($$select public.record_course_payment_instructions(
  pg_temp.id('O4'), 'oxxo', 'https://payments.stripe.com/x', null, null)$$) = '42501',
  'C5. Un alumno pudo guardar una ficha');
reset role;
select pg_temp.expect(
  has_function_privilege('authenticated', 'public.my_payment_instructions()', 'execute')
  and not has_function_privilege('anon', 'public.my_payment_instructions()', 'execute')
  and not has_function_privilege('service_role', 'public.my_payment_instructions()', 'execute')
  and has_function_privilege('service_role', 'public.record_course_payment_instructions(uuid, text, text, timestamptz, text)', 'execute')
  and not has_function_privilege('authenticated', 'public.record_course_payment_instructions(uuid, text, text, timestamptz, text)', 'execute')
  and not has_function_privilege('anon', 'public.record_course_payment_instructions(uuid, text, text, timestamptz, text)', 'execute')
  and (select count(*) = 2 from pg_proc p where p.oid in (
        'public.my_payment_instructions()'::regprocedure,
        'public.record_course_payment_instructions(uuid, text, text, timestamptz, text)'::regprocedure)
      and p.prosecdef and exists (select 1 from unnest(p.proconfig) c where c like 'search_path=%')),
  'C5. Permisos o forma de las funciones de la ficha incorrectos');

-- ===================================================================== C6. La tabla está cerrada
select pg_temp.as_user('ua');
select pg_temp.expect(pg_temp.state('select * from public.course_payment_instructions') = '42501',
  'C6. Un alumno pudo leer la tabla de fichas');
select pg_temp.expect(pg_temp.state($$insert into public.course_payment_instructions (order_id, kind, hosted_url)
  values (gen_random_uuid(), 'oxxo', 'https://payments.stripe.com/x')$$) = '42501',
  'C6. Un alumno pudo escribir en la tabla de fichas');
reset role;
select pg_temp.expect(
  (select relrowsecurity from pg_class where oid = 'public.course_payment_instructions'::regclass)
  and not has_table_privilege('authenticated', 'public.course_payment_instructions', 'select')
  and not has_table_privilege('anon', 'public.course_payment_instructions', 'select')
  and not has_table_privilege('service_role', 'public.course_payment_instructions', 'insert'),
  'C6. La tabla de fichas debe tener RLS y ningún permiso para la API');

rollback;

\echo 'TODAS LAS PRUEBAS DE COURSE_PAYMENT_INSTRUCTIONS PASARON'
