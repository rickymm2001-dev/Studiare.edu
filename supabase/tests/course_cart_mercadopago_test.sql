-- Pruebas del carrito cobrado con Mercado Pago (migración 20270109000001_course_cart_mercadopago.sql). Corre sobre la
-- misma base que las demás, con usuarios y catálogo propios (prefijo 9d). Los montos son datos de prueba de esta
-- transacción, no precios reales. Los ids de preferencia y de pago son inventados, con la forma de los de Mercado Pago.
-- Cada sección va en su propia transacción y la deshace, así la bandera courseMercadoPago queda como estaba
--   P1  la bandera. Sin ella Mercado Pago contesta not_configured y no abre nada. Con ella abre con el proveedor y la
--       forma de pago mercadopago en la compra y en sus hijas, sin el tope de OXXO
--   P2  proveedor y forma de pago van juntos en course_checkouts y en orders
--   P3  ligar la preferencia de Mercado Pago, y la sesión de Stripe que sigue igual
--   P4  liquidar con el id del pago. payments con proveedor mercadopago, accesos, el aviso por proveedor y el repetido
--   P5  la ficha pendiente alarga el vencimiento y nunca lo acorta
--   P6  close_mercadopago_cart
--   P7  reembolso total y contracargo de una compra de Mercado Pago
--   P8  la compra vencida que estorba. Desde 20270201000001_replace_pending_checkout.sql la base no la cierra por reloj.
--       Dice cuál es en blocking, y ya cerrada deja abrir la nueva. La reusable vencida se devuelve
--   P9  cambiar de proveedor. Sin sesión se cancela y se abre otra. Con sesión, pending_overlap
--   P10 la devolución de una orden de Mercado Pago es por transferencia
--   P11 permisos de cada función por rol
--   P12 Stripe sigue igual
--   P13 la limpieza programada (close_stale_instant_checkouts). Qué cierra, qué no toca, la gracia de una hora de la
--       tarjeta de Stripe y la de tres días de Mercado Pago, que repetirla no cierra más, que lo cerrado ya no estorba y
--       que un pago tardío queda como incidente. Compras del carrito y órdenes sueltas
-- Cada bloque falla con un error si algo no cumple
\set ON_ERROR_STOP on

create or replace function pg_temp.id(k text) returns uuid language plpgsql immutable as $$
declare
  v text := '{
    "adm": "9d000000-0000-0000-0000-0000000000a1", "in1": "9d000000-0000-0000-0000-0000000000b1",
    "u1": "9d000000-0000-0000-0000-0000000000c1", "u2": "9d000000-0000-0000-0000-0000000000c2",
    "u3": "9d000000-0000-0000-0000-0000000000c3",
    "S1": "9d100000-0000-0000-0000-000000000001", "S2": "9d100000-0000-0000-0000-000000000002",
    "B1": "9d200000-0000-0000-0000-000000000001", "B2": "9d200000-0000-0000-0000-000000000002",
    "L1": "9d300000-0000-0000-0000-000000000001", "L2": "9d300000-0000-0000-0000-000000000002",
    "PL1": "9d400000-0000-0000-0000-000000000001", "PL2": "9d400000-0000-0000-0000-000000000002",
    "PB2": "9d400000-0000-0000-0000-000000000003", "PS1": "9d400000-0000-0000-0000-000000000004",
    "PR1": "9d500000-0000-0000-0000-000000000001", "PR2": "9d500000-0000-0000-0000-000000000002",
    "PR3": "9d500000-0000-0000-0000-000000000003", "PR4": "9d500000-0000-0000-0000-000000000004",
    "NOPE": "9dff0000-0000-0000-0000-000000000000"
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

create or replace function pg_temp.owner() returns void language plpgsql as $$
begin
  execute 'reset role';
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

-- Prende o apaga la bandera courseMercadoPago como lo haría el admin. Con null quita la clave
create or replace function pg_temp.flag(on_ jsonb) returns void language plpgsql as $$
begin
  insert into public.platform_settings (key, value)
    values ('feature_flags', case when on_ is null then '{}'::jsonb else jsonb_build_object('courseMercadoPago', on_) end)
    on conflict (key) do update set value = case
      when on_ is null then public.platform_settings.value - 'courseMercadoPago'
      else public.platform_settings.value || jsonb_build_object('courseMercadoPago', on_) end;
end $$;

-- Abre una compra del carrito como lo hace create-cart-checkout. Por omisión con Mercado Pago
create or replace function pg_temp.open(
  u text, ps text[], cents bigint, m text default 'mercadopago', code text default null
) returns jsonb language sql as $$
  select public.open_course_checkout(pg_temp.id(u), array(select pg_temp.id(x) from unnest(ps) as x), m, code, cents)
$$;

-- Liquida una compra como lo haría el aviso de Mercado Pago de un pago aprobado (evento <id del pago>:approved)
create or replace function pg_temp.settle_mp(c uuid, cents bigint, pay text, ev text default null)
returns jsonb language sql as $$
  select public.settle_course_checkout(c, now(), pay, cents, 'mxn', ev,
    case when ev is null then null else jsonb_build_object('id', pay, 'status', 'approved') end)
$$;

-- La hija de una compra para un producto
create or replace function pg_temp.child(c uuid, p text) returns uuid language sql as $$
  select o.id from public.orders o where o.checkout_id = c and o.product_id = pg_temp.id(p)
$$;

-- Ids de preferencia con la forma de Checkout Pro
create or replace function pg_temp.pref(n integer) returns text language sql immutable as $$
  select '123456789-0a1b2c3d-4e5f-6789-abcd-' || lpad(n::text, 12, '0')
$$;

-- ===================================================================== Preparación, como dueño de la base
insert into auth.users (id, email, raw_user_meta_data) values
  (pg_temp.id('adm'), '9d-admin@x.mx', '{"alias":"9D Admin"}'),
  (pg_temp.id('in1'), '9d-instructor@x.mx', '{"alias":"9D Instructor"}'),
  (pg_temp.id('u1'), '9d-alumno1@x.mx', '{"alias":"9D Alumno 1"}'),
  (pg_temp.id('u2'), '9d-alumno2@x.mx', '{"alias":"9D Alumno 2"}'),
  (pg_temp.id('u3'), '9d-alumno3@x.mx', '{"alias":"9D Alumno 3"}');
update public.user_roles set role = 'admin' where user_id = pg_temp.id('adm');
update public.user_roles set role = 'instructor' where user_id = pg_temp.id('in1');

insert into public.subjects (id, slug, title, instructor_id, status, position) values
  (pg_temp.id('S1'), '9d-materia-1', '9D Materia Uno', pg_temp.id('in1'), 'published', 1),
  (pg_temp.id('S2'), '9d-materia-2', '9D Materia Dos', pg_temp.id('in1'), 'published', 2);
insert into public.blocks (id, subject_id, slug, title, status, position) values
  (pg_temp.id('B1'), pg_temp.id('S1'), '9d-bloque-1', '9D Bloque Uno', 'published', 1),
  (pg_temp.id('B2'), pg_temp.id('S2'), '9d-bloque-2', '9D Bloque Dos', 'published', 1);
insert into public.lessons (id, block_id, title, status, position) values
  (pg_temp.id('L1'), pg_temp.id('B1'), '9D Clase Uno', 'published', 1),
  (pg_temp.id('L2'), pg_temp.id('B1'), '9D Clase Dos', 'published', 2);
insert into public.products (id, kind, lesson_id, block_id, subject_id, plan, access_months, visible) values
  (pg_temp.id('PL1'), 'lesson', pg_temp.id('L1'), null, null, null, 12, true),
  (pg_temp.id('PL2'), 'lesson', pg_temp.id('L2'), null, null, null, 12, true),
  (pg_temp.id('PB2'), 'block', null, pg_temp.id('B2'), null, null, 6, true),
  (pg_temp.id('PS1'), 'subject', null, null, pg_temp.id('S1'), null, 12, true);
insert into public.product_prices (id, product_id, amount_mxn, billing) values
  (pg_temp.id('PR1'), pg_temp.id('PL1'), 100.00, 'one_time');
insert into public.product_prices (id, product_id, amount_mxn, billing) values
  (pg_temp.id('PR2'), pg_temp.id('PL2'), 200.00, 'one_time');
insert into public.product_prices (id, product_id, amount_mxn, billing) values
  (pg_temp.id('PR3'), pg_temp.id('PB2'), 300.00, 'one_time');
insert into public.product_prices (id, product_id, amount_mxn, billing) values
  (pg_temp.id('PR4'), pg_temp.id('PS1'), 500.00, 'one_time');

-- ===================================================================== P1. La bandera
begin;
do $$
declare
  c jsonb;
  v uuid;
begin
  -- Sin la clave, apagada o con un valor que no es el booleano true, Mercado Pago no abre nada
  perform pg_temp.flag(null);
  perform pg_temp.expect(pg_temp.open('u1', array['PL1', 'PB2'], 40000) ->> 'reason' = 'not_configured',
    'P1. Sin la bandera Mercado Pago debía contestar not_configured');
  perform pg_temp.flag('false'::jsonb);
  perform pg_temp.expect(pg_temp.open('u1', array['PL1', 'PB2'], 40000) ->> 'reason' = 'not_configured',
    'P1. Con la bandera apagada Mercado Pago debía contestar not_configured');
  perform pg_temp.flag('"true"'::jsonb);
  perform pg_temp.expect(pg_temp.open('u1', array['PL1', 'PB2'], 40000) ->> 'reason' = 'not_configured',
    'P1. La bandera como texto no debía prenderla');
  perform pg_temp.expect((select count(*) from public.course_checkouts where user_id = pg_temp.id('u1')) = 0
      and (select count(*) from public.orders where user_id = pg_temp.id('u1')) = 0,
    'P1. Con la bandera apagada se abrió algo');
  -- Con la bandera apagada Stripe sigue abriendo
  perform pg_temp.expect(pg_temp.open('u2', array['PL2'], 20000, 'card') ->> 'ok' = 'true',
    'P1. Con la bandera apagada Stripe debía seguir abriendo');

  perform pg_temp.flag('true'::jsonb);
  c := pg_temp.open('u1', array['PL1', 'PB2'], 40000);
  v := (c ->> 'checkout_id')::uuid;
  perform pg_temp.expect(c ->> 'ok' = 'true' and c ->> 'existing' = 'false' and c ->> 'method' = 'mercadopago'
      and (c ->> 'amount_cents')::bigint = 40000 and jsonb_array_length(c -> 'lines') = 2,
    'P1. Con la bandera la compra de Mercado Pago debía abrirse');
  perform pg_temp.expect((select provider = 'mercadopago' and method = 'mercadopago' and status = 'pending'
      and checkout_session_id is null from public.course_checkouts where id = v),
    'P1. La compra debía nacer con proveedor y forma de pago mercadopago');
  perform pg_temp.expect((select count(*) = 2 and bool_and(provider = 'mercadopago' and method = 'mercadopago'
      and status = 'pending') from public.orders where checkout_id = v),
    'P1. Las hijas debían nacer con proveedor y forma de pago mercadopago');
  -- Repetir reusa la misma compra
  c := pg_temp.open('u1', array['PB2', 'PL1'], 40000);
  perform pg_temp.expect((c ->> 'checkout_id')::uuid = v and c ->> 'existing' = 'true',
    'P1. Repetir debía reusar la compra de Mercado Pago');
  -- Un método desconocido sigue siendo invalid, también con la bandera
  perform pg_temp.expect(pg_temp.open('u1', array['PL1'], 10000, 'paypal') ->> 'reason' = 'invalid',
    'P1. Un método desconocido debía ser invalid');
end $$;
rollback;

begin;
do $$
begin
  -- El tope de OXXO es solo para oxxo. Dentro de Mercado Pago la ficha la pone Mercado Pago
  perform pg_temp.flag('true'::jsonb);
  update public.platform_settings set value = value || '{"oxxoMaxMxn": 350}'::jsonb where key = 'course_cart';
  perform pg_temp.expect(pg_temp.open('u1', array['PL1', 'PB2'], 40000, 'oxxo') ->> 'reason' = 'method_limit',
    'P1. OXXO de Stripe sobre el tope debía seguir siendo method_limit');
  perform pg_temp.expect(pg_temp.open('u1', array['PL1', 'PB2'], 40000) ->> 'ok' = 'true',
    'P1. Mercado Pago sobre el tope de OXXO debía abrirse');
end $$;
rollback;

-- ===================================================================== P2. Proveedor y forma de pago juntos
begin;
do $$
declare
  vs uuid;
  vm uuid;
begin
  perform pg_temp.flag('true'::jsonb);
  vs := (pg_temp.open('u1', array['PL1'], 10000, 'card') ->> 'checkout_id')::uuid;
  vm := (pg_temp.open('u2', array['PL2'], 20000) ->> 'checkout_id')::uuid;
  perform pg_temp.expect(pg_temp.state(format(
      'insert into public.course_checkouts (user_id, method, provider, list_total_mxn, charged_total_mxn) values (%L, %L, %L, 100, 100)',
      pg_temp.id('u3'), 'mercadopago', 'stripe')) = '23514',
    'P2. Una compra de Stripe con forma de pago mercadopago debía rechazarse');
  perform pg_temp.expect(pg_temp.state(format(
      'insert into public.course_checkouts (user_id, method, provider, list_total_mxn, charged_total_mxn) values (%L, %L, %L, 100, 100)',
      pg_temp.id('u3'), 'card', 'mercadopago')) = '23514',
    'P2. Una compra de Mercado Pago con tarjeta de Stripe debía rechazarse');
  perform pg_temp.expect(pg_temp.state(format(
      'insert into public.course_checkouts (user_id, method, provider, list_total_mxn, charged_total_mxn) values (%L, %L, %L, 100, 100)',
      pg_temp.id('u3'), 'card', 'paypal')) = '23514',
    'P2. Un proveedor desconocido debía rechazarse');
  -- Sin sesión la forma de pago puede cambiar, pero no de un proveedor a otro
  perform pg_temp.expect(pg_temp.state(format(
      'update public.course_checkouts set method = %L where id = %L', 'mercadopago', vs)) = '23514',
    'P2. Una compra de Stripe no debía pasar a mercadopago');
  perform pg_temp.expect(pg_temp.state(format(
      'update public.course_checkouts set method = %L where id = %L', 'card', vm)) = '23514',
    'P2. Una compra de Mercado Pago no debía pasar a tarjeta');
  perform pg_temp.expect(pg_temp.state(format(
      'update public.orders set method = %L where id = %L', 'mercadopago', pg_temp.child(vs, 'PL1'))) = '23514',
    'P2. Una hija de Stripe no debía pasar a mercadopago');
  perform pg_temp.expect(pg_temp.state(format(
      'update public.orders set method = null where id = %L', pg_temp.child(vm, 'PL2'))) = '23514',
    'P2. Una hija de Mercado Pago no debía quedar sin forma de pago');
  perform pg_temp.expect(pg_temp.state(format(
      'update public.course_checkouts set provider = %L where id = %L', 'stripe', vm)) = '42501',
    'P2. El proveedor de una compra no debía cambiar');
  -- Las mismas compras siguen bien formadas
  perform pg_temp.expect((select count(*) from public.course_checkouts
      where id in (vs, vm) and (provider = 'mercadopago') = (method = 'mercadopago')) = 2,
    'P2. Las compras quedaron mal formadas');
end $$;
rollback;

-- ===================================================================== P3. La preferencia
begin;
do $$
declare
  v uuid;
  vs uuid;
  c jsonb;
  s jsonb;
begin
  perform pg_temp.flag('true'::jsonb);
  v := (pg_temp.open('u1', array['PL1', 'PB2'], 40000) ->> 'checkout_id')::uuid;
  vs := (pg_temp.open('u2', array['PL2'], 20000, 'card') ->> 'checkout_id')::uuid;
  perform pg_temp.expect(public.attach_cart_session(v, pg_temp.pref(1), now() + interval '3 days'),
    'P3. La preferencia debía ligarse');
  perform pg_temp.expect(not public.attach_cart_session(v, pg_temp.pref(2), null), 'P3. Otra preferencia no debía ligarse');
  perform pg_temp.expect(public.attach_cart_session(v, pg_temp.pref(1), null), 'P3. La misma preferencia se puede repetir');
  perform pg_temp.expect((select count(*) = 2 and bool_and(expires_at > now() + interval '2 days')
      from public.orders where checkout_id = v), 'P3. El vencimiento debía copiarse a las hijas');
  -- Cada compra solo acepta la forma de su proveedor
  perform pg_temp.expect(pg_temp.state(format('select public.attach_cart_session(%L, %L, null)', v, 'cs_test_9d_p3')) = '22023',
    'P3. Una sesión de Stripe en una compra de Mercado Pago debía dar 22023');
  perform pg_temp.expect(pg_temp.state(format('select public.attach_cart_session(%L, %L, null)', vs, pg_temp.pref(3))) = '22023',
    'P3. Una preferencia en una compra de Stripe debía dar 22023');
  perform pg_temp.expect(pg_temp.state(format('select public.attach_cart_session(%L, %L, null)', v, 'nada')) = '22023'
      and pg_temp.state(format('select public.attach_cart_session(%L, %L, null)', v, '12345-')) = '22023'
      and pg_temp.state(format('select public.attach_cart_session(%L, %L, null)', v, 'abc-123')) = '22023',
    'P3. Una preferencia mal formada debía dar 22023');
  perform pg_temp.expect(pg_temp.state(format('select public.attach_cart_session(%L, %L, null)', pg_temp.id('NOPE'), pg_temp.pref(4))) = '22023',
    'P3. Una compra que no existe debía dar 22023');
  perform pg_temp.expect(public.attach_cart_session(vs, 'cs_test_9d_p3', null), 'P3. Stripe debía seguir ligando su sesión');
  -- Desde 20270119000001_mercadopago_orders.sql también el id de una order de la API de Orders
  perform pg_temp.expect(pg_temp.state(format('select public.attach_cart_session(%L, %L, null)', vs, 'ORD01JQ4S4KY8HWQ6NA5PXB65B3D3')) = '22023',
    'P3. Una order en una compra de Stripe debía dar 22023');
  perform pg_temp.expect(pg_temp.state(format('select public.attach_cart_session(%L, %L, null)', v, 'ORD-1')) = '22023'
      and pg_temp.state(format('select public.attach_cart_session(%L, %L, null)', v, 'ORDx')) = '22023',
    'P3. Una order mal formada debía dar 22023');
  -- Con la preferencia ligada, repetir devuelve la misma compra con su preferencia
  c := pg_temp.open('u1', array['PL1', 'PB2'], 40000);
  perform pg_temp.expect((c ->> 'checkout_id')::uuid = v and c ->> 'existing' = 'true'
      and c ->> 'checkout_session_id' = pg_temp.pref(1) and c ->> 'method' = 'mercadopago',
    'P3. Con la preferencia ligada debía devolverse la misma compra');
  -- El resumen para el aviso
  s := public.course_checkout_summary(v);
  perform pg_temp.expect((s ->> 'checkout_id')::uuid = v and s ->> 'status' = 'pending' and s ->> 'provider' = 'mercadopago'
      and s ->> 'method' = 'mercadopago' and s ->> 'session_id' = pg_temp.pref(1) and s ->> 'payment_id' is null
      and (s ->> 'expires_at')::timestamptz > now() + interval '2 days' and (s ->> 'amount_cents')::bigint = 40000
      and jsonb_array_length(s -> 'orders') = 2
      and (select sum((x ->> 'amount_cents')::bigint) from jsonb_array_elements(s -> 'orders') as x) = 40000
      and (select bool_and(x ->> 'status' = 'pending') from jsonb_array_elements(s -> 'orders') as x)
      and (s -> 'orders' -> 0 ->> 'order_id')::uuid = (select o.id from public.orders o where o.checkout_id = v
                                                        order by o.created_at, o.id limit 1),
    'P3. course_checkout_summary no dio la compra como se esperaba');
  perform pg_temp.expect(public.course_checkout_summary(pg_temp.id('NOPE')) is null,
    'P3. El resumen de una compra que no existe debía ser null');
end $$;
rollback;

-- ===================================================================== P3b. La order de la API de Orders (20270119000001)
-- Se liga como sesión y se liquida y se revierte con su mismo id, que es lo que hace el aviso del tema order
begin;
do $$
declare
  v uuid;
  r jsonb;
  ord constant text := 'ORD01JQ4S4KY8HWQ6NA5PXB65B3D3';
begin
  perform pg_temp.flag('true'::jsonb);
  v := (pg_temp.open('u1', array['PL1', 'PB2'], 40000) ->> 'checkout_id')::uuid;
  perform pg_temp.expect(public.attach_cart_session(v, ord, now() + interval '1 hour'), 'P3b. La order debía ligarse');
  perform pg_temp.expect(public.attach_cart_session(v, ord, null), 'P3b. La misma order se puede repetir');
  perform pg_temp.expect(not public.attach_cart_session(v, pg_temp.pref(1), null),
    'P3b. Una preferencia no debía ligarse sobre la order');
  r := pg_temp.settle_mp(v, 40000, ord, ord || ':processed');
  perform pg_temp.expect(r ->> 'status' = 'paid', 'P3b. La compra debía pagarse con el id de la order');
  perform pg_temp.expect((select status = 'paid' and payment_intent_id = ord from public.course_checkouts where id = v),
    'P3b. La compra debía guardar el id de la order como su cobro');
  r := public.reverse_course_checkout(v, 'refund', ord || ':refunded', '{}'::jsonb, ord);
  perform pg_temp.expect((r ->> 'revoked')::integer = 2
      and (select bool_and(status = 'refunded') from public.orders where checkout_id = v),
    'P3b. La devolución completa de la order debía quitar los accesos de la compra');
end $$;
rollback;

-- ===================================================================== P4. Liquidar
begin;
update public.platform_settings set value = '{"enabled":true,"paused":[]}'::jsonb where key = 'email_delivery';
do $$
declare
  v uuid;
  v2 uuid;
  r jsonb;
begin
  perform pg_temp.flag('true'::jsonb);
  v := (pg_temp.open('u1', array['PL1', 'PB2'], 40000) ->> 'checkout_id')::uuid;
  perform public.attach_cart_session(v, pg_temp.pref(1), now() + interval '1 day');
  r := pg_temp.settle_mp(v, 40000, '1234567890', '1234567890:approved');
  perform pg_temp.expect(r ->> 'status' = 'paid' and (r ->> 'orders')::integer = 2, 'P4. La compra debía pagarse');
  perform pg_temp.expect((select status = 'paid' and paid_at is not null and payment_intent_id = '1234567890'
      and provider = 'mercadopago' from public.course_checkouts where id = v),
    'P4. La compra debía quedar pagada con el id del pago');
  perform pg_temp.expect((select count(*) = 2 and bool_and(status = 'paid' and payment_intent_id = '1234567890')
      from public.orders where checkout_id = v), 'P4. Las hijas debían quedar pagadas');
  perform pg_temp.expect((select count(*) = 2 and sum(amount_mxn) = 400
      and bool_and(provider = 'mercadopago' and method = 'mercadopago' and status = 'paid' and purpose = 'course'
        and provider_payment_id = '1234567890:' || order_id::text and payment_intent_id = '1234567890')
      from public.payments where order_id in (select id from public.orders where checkout_id = v)),
    'P4. Cada hija debía tener su renglón de payments con el proveedor mercadopago');
  perform pg_temp.expect((select count(*) = 2 from public.access_grants g
      where g.order_id in (select id from public.orders where checkout_id = v) and g.revoked_at is null
        and g.source = 'purchase'), 'P4. Cada hija debía dar su acceso');
  perform pg_temp.expect((select count(*) from public.email_outbox
      where dedupe_key = 'course_purchase:checkout:' || v::text) = 1, 'P4. Debía encolarse un solo correo de la compra');
  -- El aviso queda registrado con su proveedor
  perform pg_temp.expect(
    (select processed_at is not null and result = 'paid' from public.payment_webhook_events
      where provider = 'mercadopago' and event_id = '1234567890:approved')
    and not exists (select 1 from public.payment_webhook_events where provider = 'stripe' and event_id = '1234567890:approved'),
    'P4. El aviso debía registrarse como de Mercado Pago');
  -- El mismo aviso otra vez (también el que manda Mercado Pago tras un reembolso parcial) no repite nada
  perform pg_temp.expect(pg_temp.settle_mp(v, 40000, '1234567890', '1234567890:approved') ->> 'status' = 'duplicate',
    'P4. El aviso repetido debía ser duplicate');
  perform pg_temp.expect(pg_temp.settle_mp(v, 40000, '1234567890') ->> 'status' = 'already_paid',
    'P4. El mismo pago sin aviso debía ser already_paid');
  perform pg_temp.expect((select count(*) from public.payments where order_id in (select id from public.orders where checkout_id = v)) = 2
      and (select count(*) from public.access_grants where order_id in (select id from public.orders where checkout_id = v)) = 2,
    'P4. Un aviso repetido duplicó algo');
  perform pg_temp.expect((select q.s ->> 'status' = 'paid' and q.s ->> 'payment_id' = '1234567890'
      and (select bool_and(x ->> 'status' = 'paid') from jsonb_array_elements(q.s -> 'orders') as x)
      from (select public.course_checkout_summary(v) as s) as q), 'P4. El resumen debía decir pagada con su pago');
  -- El mismo pago no paga otra compra de Mercado Pago
  v2 := (pg_temp.open('u2', array['PL2'], 20000) ->> 'checkout_id')::uuid;
  perform pg_temp.expect(pg_temp.settle_mp(v2, 20000, '1234567890', '1234567890:approved:otra') ->> 'status' = 'intent_conflict',
    'P4. El pago de otra compra debía ser intent_conflict');
  perform pg_temp.expect((select status from public.course_checkouts where id = v2) = 'pending',
    'P4. Un pago ajeno pagó otra compra');
  -- Cada proveedor tiene sus propios ids de aviso. Un id que ya usó Stripe no es repetido para Mercado Pago
  perform public.billing_register_event('stripe', '2222222222:approved', '{}'::jsonb);
  perform pg_temp.expect(pg_temp.settle_mp(v2, 20000, '2222222222', '2222222222:approved') ->> 'status' = 'paid',
    'P4. Un id de aviso de Stripe no debía tomarse como repetido de Mercado Pago');
  perform pg_temp.expect(pg_temp.state(format('select public.settle_course_checkout(%L, null, %L, 1, %L, %L)',
      pg_temp.id('NOPE'), '3333333333', 'mxn', '3333333333:approved')) = '22023',
    'P4. Una compra que no existe debía dar 22023');
end $$;
rollback;

-- ===================================================================== P5. La ficha pendiente
begin;
do $$
declare
  v uuid;
  vs uuid;
begin
  perform pg_temp.flag('true'::jsonb);
  v := (pg_temp.open('u1', array['PL1', 'PB2'], 40000) ->> 'checkout_id')::uuid;
  vs := (pg_temp.open('u2', array['PL2'], 20000, 'card') ->> 'checkout_id')::uuid;
  perform public.attach_cart_session(v, pg_temp.pref(1), now() + interval '1 day');
  -- La ficha de OXXO vence en tres días. La compra y sus hijas pendientes se alargan hasta entonces
  perform pg_temp.expect(public.note_mercadopago_cart_pending(v, now() + interval '3 days'),
    'P5. La ficha pendiente debía anotarse');
  perform pg_temp.expect((select expires_at > now() + interval '2 days' from public.course_checkouts where id = v)
      and (select count(*) = 2 and bool_and(expires_at > now() + interval '2 days') from public.orders where checkout_id = v),
    'P5. El vencimiento debía alargarse en la compra y en sus hijas');
  -- Una fecha anterior o sin fecha no lo acorta
  perform pg_temp.expect(public.note_mercadopago_cart_pending(v, now() + interval '1 hour')
      and public.note_mercadopago_cart_pending(v, null), 'P5. La compra seguía pendiente');
  perform pg_temp.expect((select expires_at > now() + interval '2 days' from public.course_checkouts where id = v)
      and (select bool_and(expires_at > now() + interval '2 days') from public.orders where checkout_id = v),
    'P5. Una fecha anterior acortó el vencimiento');
  -- Una compra sin vencimiento toma el de la ficha
  perform pg_temp.expect(public.note_mercadopago_cart_pending(
      (pg_temp.open('u3', array['PL2'], 20000) ->> 'checkout_id')::uuid, now() + interval '2 days'),
    'P5. La compra sin vencimiento debía anotarse');
  perform pg_temp.expect((select expires_at > now() + interval '1 day' from public.course_checkouts
      where user_id = pg_temp.id('u3') and status = 'pending'), 'P5. La compra sin vencimiento debía tomar el de la ficha');
  -- Solo compras de Mercado Pago
  perform pg_temp.expect(pg_temp.state(format('select public.note_mercadopago_cart_pending(%L, now())', vs)) = '22023',
    'P5. Una compra de Stripe debía dar 22023');
  perform pg_temp.expect(pg_temp.state(format('select public.note_mercadopago_cart_pending(%L, now())', pg_temp.id('NOPE'))) = '22023',
    'P5. Una compra que no existe debía dar 22023');
  -- Pagada ya no está pendiente
  perform pg_temp.settle_mp(v, 40000, '1234567891');
  perform pg_temp.expect(not public.note_mercadopago_cart_pending(v, now() + interval '9 days'),
    'P5. Una compra pagada debía contestar false');
  perform pg_temp.expect((select expires_at < now() + interval '4 days' from public.course_checkouts where id = v),
    'P5. Una compra pagada cambió su vencimiento');
end $$;
rollback;

-- ===================================================================== P6. Cerrar una compra de Mercado Pago
begin;
do $$
declare
  v uuid;
  vs uuid;
begin
  perform pg_temp.flag('true'::jsonb);
  v := (pg_temp.open('u1', array['PL1', 'PB2'], 40000) ->> 'checkout_id')::uuid;
  vs := (pg_temp.open('u2', array['PL2'], 20000, 'card') ->> 'checkout_id')::uuid;
  perform public.attach_cart_session(v, pg_temp.pref(1), now() + interval '1 day');
  perform pg_temp.expect(pg_temp.state(format('select public.close_mercadopago_cart(%L, %L)', v, 'paid')) = '22023'
      and pg_temp.state(format('select public.close_mercadopago_cart(%L, null)', v)) = '22023',
    'P6. Cerrar como pagada o sin estado debía dar 22023');
  perform pg_temp.expect(pg_temp.state(format('select public.close_mercadopago_cart(%L, %L)', vs, 'expired')) = '22023',
    'P6. Una compra de Stripe debía dar 22023');
  perform pg_temp.expect(pg_temp.state(format('select public.close_mercadopago_cart(%L, %L)', pg_temp.id('NOPE'), 'expired')) = '22023',
    'P6. Una compra que no existe debía dar 22023');
  perform pg_temp.expect((select status from public.course_checkouts where id = vs) = 'pending',
    'P6. La compra de Stripe se cerró');
  perform pg_temp.expect(public.close_mercadopago_cart(v, 'expired'), 'P6. La compra debía cerrarse');
  perform pg_temp.expect((select status from public.course_checkouts where id = v) = 'expired'
      and (select bool_and(status = 'expired') from public.orders where checkout_id = v),
    'P6. La compra y sus hijas debían quedar vencidas');
  perform pg_temp.expect(not public.close_mercadopago_cart(v, 'canceled'), 'P6. Cerrar otra vez debía contestar false');
  -- Un pago que llega después no da acceso y queda como incidente
  perform pg_temp.expect(pg_temp.settle_mp(v, 40000, '1234567892', '1234567892:approved') ->> 'status' = 'closed',
    'P6. El pago de una compra cerrada debía contestar closed');
  perform pg_temp.expect(
    exists (select 1 from public.order_incidents
            where order_id in (select id from public.orders where checkout_id = v) and kind = 'paid_after_close')
      and not exists (select 1 from public.access_grants where order_id in (select id from public.orders where checkout_id = v)),
    'P6. El pago de una compra cerrada debía quedar como incidente sin acceso');
end $$;
rollback;

-- ===================================================================== P7. Reembolso total y contracargo
begin;
do $$
declare
  v uuid;
  v2 uuid;
  o uuid;
  r jsonb;
begin
  perform pg_temp.flag('true'::jsonb);
  v := (pg_temp.open('u1', array['PL1', 'PB2'], 40000) ->> 'checkout_id')::uuid;
  perform public.attach_cart_session(v, pg_temp.pref(1), now() + interval '1 day');
  perform pg_temp.settle_mp(v, 40000, '1234567893', '1234567893:approved');
  r := public.reverse_course_checkout(v, 'refund', '1234567893:refunded', '{"id": "1234567893", "status": "refunded"}'::jsonb,
    '1234567893');
  perform pg_temp.expect((r ->> 'revoked')::integer = 2 and (r ->> 'orders')::integer = 2,
    'P7. El reembolso debía quitar los dos accesos');
  perform pg_temp.expect((select bool_and(status = 'refunded') from public.orders where checkout_id = v)
      and (select count(*) = 2 and bool_and(status = 'refunded' and refunded_at is not null) from public.payments
           where order_id in (select id from public.orders where checkout_id = v))
      and not exists (select 1 from public.access_grants where order_id in (select id from public.orders where checkout_id = v)
        and revoked_at is null),
    'P7. Las hijas debían quedar devueltas, sus cobros reembolsados y sin acceso');
  perform pg_temp.expect((select processed_at is not null from public.payment_webhook_events
      where provider = 'mercadopago' and event_id = '1234567893:refunded'),
    'P7. El aviso del reembolso debía registrarse como de Mercado Pago');
  perform pg_temp.expect(public.reverse_course_checkout(v, 'refund', '1234567893:refunded', '{}'::jsonb, '1234567893')
      ->> 'status' = 'duplicate', 'P7. El aviso repetido debía ser duplicate');
  -- Un pago que no es el de la compra solo deja un incidente
  r := public.reverse_course_checkout(v, 'refund', '9999999999:refunded', '{}'::jsonb, '9999999999');
  perform pg_temp.expect(r ->> 'extra' = 'true'
      and exists (select 1 from public.order_incidents where order_id in (select id from public.orders where checkout_id = v)
                  and kind = 'extra_payment_reversed'),
    'P7. Un pago ajeno debía dejar extra_payment_reversed');
  perform pg_temp.expect(pg_temp.state(format('select public.reverse_course_checkout(%L, %L, %L)',
      pg_temp.id('NOPE'), 'refund', '1:refunded')) = '22023', 'P7. Una compra que no existe debía dar 22023');

  -- El contracargo de una sola orden de Mercado Pago también registra su aviso con el proveedor de la orden
  v2 := (pg_temp.open('u2', array['PL2'], 20000) ->> 'checkout_id')::uuid;
  perform pg_temp.settle_mp(v2, 20000, '1234567894');
  o := pg_temp.child(v2, 'PL2');
  r := public.reverse_course_order(o, 'chargeback', '1234567894:charged_back', '{}'::jsonb, '1234567894');
  perform pg_temp.expect(r ->> 'status' = 'disputed' and (r ->> 'revoked')::integer = 1,
    'P7. El contracargo debía dejar la orden en disputa sin acceso');
  perform pg_temp.expect(exists (select 1 from public.payment_webhook_events
      where provider = 'mercadopago' and event_id = '1234567894:charged_back' and result = 'disputed'),
    'P7. El aviso del contracargo debía registrarse como de Mercado Pago');
  perform pg_temp.expect(public.reverse_course_order(o, 'chargeback', '1234567894:charged_back', '{}'::jsonb, '1234567894')
      ->> 'status' = 'duplicate', 'P7. El contracargo repetido debía ser duplicate');
  perform pg_temp.expect(pg_temp.state(format('select public.reverse_course_order(%L, %L, %L)',
      pg_temp.id('NOPE'), 'refund', '2:refunded')) = '22023', 'P7. Una orden que no existe debía dar 22023');
end $$;
rollback;

-- ===================================================================== P8. La preferencia vencida que estorba
-- La order de Mercado Pago puede pagarse días después de que la compra dejó de ofrecerla. Por eso la base no la cierra
-- por reloj. Contesta pending_overlap con blocking y create-cart-checkout la cancela en Mercado Pago antes de cerrarla
begin;
do $$
declare
  v1 uuid;
  c jsonb;
begin
  perform pg_temp.flag('true'::jsonb);
  v1 := (pg_temp.open('u1', array['PL1', 'PB2'], 40000) ->> 'checkout_id')::uuid;
  perform public.attach_cart_session(v1, pg_temp.pref(1), now() - interval '2 hours');
  -- La materia se traslapa con la clase de la compra vieja
  c := pg_temp.open('u1', array['PS1'], 50000, 'card');
  perform pg_temp.expect(c ->> 'reason' = 'pending_overlap'
      and c -> 'blocking' = jsonb_build_object('checkout_id', v1, 'order_id', null, 'session_id', pg_temp.pref(1),
        'provider', 'mercadopago', 'method', 'mercadopago')
      and c -> 'can_replace' = 'true'::jsonb
      and (select status from public.course_checkouts where id = v1) = 'pending',
    'P8. La base debía decir cuál estorba sin cerrarla, ' || c::text);
  perform public.close_cart_for_session(v1, pg_temp.pref(1), 'expired');
  c := pg_temp.open('u1', array['PS1'], 50000, 'card');
  perform pg_temp.expect(c ->> 'ok' = 'true' and c ->> 'existing' = 'false' and not c ? 'can_replace',
    'P8. Ya cerrada la que estorbaba, la compra nueva debía abrirse y sin can_replace, porque no hay nada en espera');
  perform pg_temp.expect((select status from public.course_checkouts where id = v1) = 'expired'
      and (select bool_and(status = 'expired') from public.orders where checkout_id = v1),
    'P8. La compra vieja de Mercado Pago debía cerrarse como vencida con sus hijas');
  perform pg_temp.expect((select provider = 'stripe' from public.course_checkouts where id = (c ->> 'checkout_id')::uuid),
    'P8. La compra nueva debía ser de Stripe');
end $$;
rollback;

begin;
do $$
declare
  v1 uuid;
begin
  perform pg_temp.flag('true'::jsonb);
  -- Vencida hace menos de una hora todavía espera
  v1 := (pg_temp.open('u1', array['PL1'], 10000) ->> 'checkout_id')::uuid;
  perform public.attach_cart_session(v1, pg_temp.pref(1), now() - interval '30 minutes');
  perform pg_temp.expect(pg_temp.open('u1', array['PS1'], 50000, 'card') ->> 'reason' = 'pending_overlap',
    'P8. Vencida hace menos de una hora debía contestar pending_overlap');
  perform pg_temp.expect(pg_temp.open('u1', array['PS1'], 50000) ->> 'reason' = 'pending_overlap',
    'P8. También para otra compra de Mercado Pago');
  perform pg_temp.expect((select status from public.course_checkouts where id = v1) = 'pending',
    'P8. La compra vencida hace menos de una hora se cerró');
  -- Una ficha viva alarga el vencimiento y la compra sigue esperando
  update public.course_checkouts set expires_at = null where id = v1;
  perform public.note_mercadopago_cart_pending(v1, now() + interval '2 days');
  perform pg_temp.expect(pg_temp.open('u1', array['PS1'], 50000, 'card') ->> 'reason' = 'pending_overlap',
    'P8. Con la ficha viva debía contestar pending_overlap');
end $$;
rollback;

begin;
do $$
declare
  v1 uuid;
  c jsonb;
begin
  perform pg_temp.flag('true'::jsonb);
  -- Con la preferencia ligada y sin vencimiento no se sabe si sigue viva. Espera
  v1 := (pg_temp.open('u1', array['PL1'], 10000) ->> 'checkout_id')::uuid;
  perform public.attach_cart_session(v1, pg_temp.pref(1), null);
  perform pg_temp.expect(pg_temp.open('u1', array['PS1'], 50000, 'card') ->> 'reason' = 'pending_overlap',
    'P8. Sin vencimiento debía contestar pending_overlap');
  -- Una compra de Stripe con tarjeta y la sesión vencida hace más de una hora. La misma regla
  perform public.close_cart_for_session(v1, pg_temp.pref(1), 'canceled');
  v1 := (pg_temp.open('u1', array['PL1'], 10000, 'card') ->> 'checkout_id')::uuid;
  perform public.attach_cart_session(v1, 'cs_test_9d_p8', now() - interval '2 hours');
  c := pg_temp.open('u1', array['PS1'], 50000);
  perform pg_temp.expect(c ->> 'reason' = 'pending_overlap' and (c -> 'blocking' ->> 'checkout_id')::uuid = v1
      and c -> 'blocking' ->> 'provider' = 'stripe',
    'P8. Con la sesión de tarjeta vencida la base debía decir cuál estorba, ' || c::text);
  perform public.close_cart_for_session(v1, 'cs_test_9d_p8', 'expired');
  c := pg_temp.open('u1', array['PS1'], 50000);
  perform pg_temp.expect(c ->> 'ok' = 'true' and c ->> 'existing' = 'false' and c ->> 'method' = 'mercadopago',
    'P8. Ya cerrada la de tarjeta, la compra nueva debía abrirse');
  perform pg_temp.expect((select status from public.course_checkouts where id = v1) = 'expired'
      and (select bool_and(status = 'expired') from public.orders where checkout_id = v1),
    'P8. La compra vieja de Stripe con tarjeta debía cerrarse como vencida con sus hijas');
  -- OXXO de Stripe sigue esperando a su aviso. La ficha puede pagarse después de que venció la página de pago
  v1 := (pg_temp.open('u2', array['PL1'], 10000, 'oxxo') ->> 'checkout_id')::uuid;
  perform public.attach_cart_session(v1, 'cs_test_9d_p8b', now() - interval '2 hours');
  perform pg_temp.expect(pg_temp.open('u2', array['PS1'], 50000) ->> 'reason' = 'pending_overlap',
    'P8. Una compra de Stripe por OXXO con sesión debía seguir contestando pending_overlap');
  perform pg_temp.expect((select status from public.course_checkouts where id = v1) = 'pending',
    'P8. La compra de Stripe por OXXO se cerró');
end $$;
rollback;

begin;
do $$
declare
  v1 uuid;
  c jsonb;
begin
  perform pg_temp.flag('true'::jsonb);
  -- La compra reusable (los mismos productos) vencida hace más de una hora se devuelve. create-cart-checkout lee su order,
  -- la cancela si no tiene pago y abre otra. Cerrarla aquí dejaría una order viva que nadie conoce
  v1 := (pg_temp.open('u1', array['PL1', 'PB2'], 40000) ->> 'checkout_id')::uuid;
  perform public.attach_cart_session(v1, pg_temp.pref(1), now() - interval '2 hours');
  c := pg_temp.open('u1', array['PL1', 'PB2'], 40000);
  perform pg_temp.expect(c ->> 'ok' = 'true' and c ->> 'existing' = 'true' and (c ->> 'checkout_id')::uuid = v1
      and c ->> 'checkout_session_id' = pg_temp.pref(1) and c -> 'can_replace' = 'true'::jsonb,
    'P8. La compra reusable vencida debía devolverse con can_replace, ' || c::text);
  perform pg_temp.expect((select status from public.course_checkouts where id = v1) = 'pending',
    'P8. La compra reusable vencida se cerró sin preguntarle a Mercado Pago');
  -- El total que vio el alumno ya no es el de la compra abierta. Dice cuál estorba para que se reemplace
  c := pg_temp.open('u1', array['PL1', 'PB2'], 39999);
  perform pg_temp.expect(c ->> 'reason' = 'price_changed' and (c ->> 'amount_cents')::bigint = 40000
      and (c -> 'blocking' ->> 'checkout_id')::uuid = v1 and c -> 'can_replace' = 'true'::jsonb,
    'P8. price_changed de una compra con sesión debía traer blocking y can_replace, ' || c::text);
end $$;
rollback;

-- ===================================================================== P9. Cambiar de proveedor
begin;
do $$
declare
  v1 uuid;
  v2 uuid;
  v3 uuid;
  c jsonb;
begin
  perform pg_temp.flag('true'::jsonb);
  -- Una compra de Stripe sin sesión se cancela y se abre otra de Mercado Pago
  v1 := (pg_temp.open('u1', array['PL1', 'PB2'], 40000, 'card') ->> 'checkout_id')::uuid;
  c := pg_temp.open('u1', array['PL1', 'PB2'], 40000);
  v2 := (c ->> 'checkout_id')::uuid;
  perform pg_temp.expect(c ->> 'ok' = 'true' and c ->> 'existing' = 'false' and v2 <> v1 and c ->> 'method' = 'mercadopago',
    'P9. Cambiar a Mercado Pago debía abrir otra compra');
  perform pg_temp.expect((select status from public.course_checkouts where id = v1) = 'canceled'
      and (select bool_and(status = 'canceled' and provider = 'stripe') from public.orders where checkout_id = v1),
    'P9. La compra de Stripe sin sesión debía cancelarse con sus hijas');
  perform pg_temp.expect((select provider = 'mercadopago' from public.course_checkouts where id = v2)
      and (select count(*) = 2 and bool_and(status = 'pending' and provider = 'mercadopago') from public.orders
           where checkout_id = v2), 'P9. La compra nueva debía ser de Mercado Pago');
  -- Y de regreso. La de Mercado Pago sin preferencia se cancela y se abre otra de Stripe
  c := pg_temp.open('u1', array['PL1', 'PB2'], 40000, 'oxxo');
  v3 := (c ->> 'checkout_id')::uuid;
  perform pg_temp.expect(c ->> 'ok' = 'true' and c ->> 'existing' = 'false' and v3 not in (v1, v2) and c ->> 'method' = 'oxxo'
      and (select status from public.course_checkouts where id = v2) = 'canceled'
      and (select provider from public.course_checkouts where id = v3) = 'stripe',
    'P9. Cambiar a Stripe debía cancelar la de Mercado Pago sin preferencia y abrir otra');
  -- Dentro del mismo proveedor la forma de pago sigue cambiando sin abrir otra
  c := pg_temp.open('u1', array['PL1', 'PB2'], 40000, 'spei');
  perform pg_temp.expect((c ->> 'checkout_id')::uuid = v3 and c ->> 'existing' = 'true' and c ->> 'method' = 'spei',
    'P9. Dentro de Stripe la misma compra debía reusarse');
  -- Con la sesión de Stripe ligada, pedir Mercado Pago espera
  perform public.attach_cart_session(v3, 'cs_test_9d_p9', now() + interval '30 minutes');
  perform pg_temp.expect(pg_temp.open('u1', array['PL1', 'PB2'], 40000) ->> 'reason' = 'pending_overlap',
    'P9. Con la sesión de Stripe ligada debía contestar pending_overlap');
  perform pg_temp.expect((select status from public.course_checkouts where id = v3) = 'pending',
    'P9. La compra de Stripe con sesión se cerró');
end $$;
rollback;

begin;
do $$
declare
  v1 uuid;
begin
  perform pg_temp.flag('true'::jsonb);
  -- Con la preferencia de Mercado Pago ligada y viva, pedir Stripe espera
  v1 := (pg_temp.open('u1', array['PL1', 'PB2'], 40000) ->> 'checkout_id')::uuid;
  perform public.attach_cart_session(v1, pg_temp.pref(1), now() + interval '1 day');
  perform pg_temp.expect(pg_temp.open('u1', array['PL1', 'PB2'], 40000, 'card') ->> 'reason' = 'pending_overlap',
    'P9. Con la preferencia ligada debía contestar pending_overlap');
  perform pg_temp.expect((select status from public.course_checkouts where id = v1) = 'pending',
    'P9. La compra de Mercado Pago con preferencia se cerró');
end $$;
rollback;

-- ===================================================================== P10. Devolución por transferencia
begin;
do $$
declare
  v uuid;
  vs uuid;
  o2 uuid;
  os uuid;
  rq jsonb;
  rs jsonb;
  r jsonb;
  b jsonb;
begin
  perform pg_temp.flag('true'::jsonb);
  v := (pg_temp.open('u1', array['PL1', 'PB2'], 40000) ->> 'checkout_id')::uuid;
  perform pg_temp.settle_mp(v, 40000, '1234567895', '1234567895:approved');
  o2 := pg_temp.child(v, 'PB2');
  vs := (pg_temp.open('u2', array['PL2'], 20000, 'card') ->> 'checkout_id')::uuid;
  perform pg_temp.settle_mp(vs, 20000, 'pi_9d_p10');
  os := pg_temp.child(vs, 'PL2');
  -- Los dos alumnos piden su devolución y el admin las aprueba
  perform pg_temp.as_user('u1');
  rq := public.request_course_refund(o2, 'No era lo que buscaba');
  perform pg_temp.owner();
  perform pg_temp.as_user('u2');
  rs := public.request_course_refund(os, 'No era lo que buscaba');
  perform pg_temp.owner();
  perform pg_temp.expect(rq ->> 'ok' = 'true' and rs ->> 'ok' = 'true', 'P10. Las solicitudes debían aceptarse');
  perform pg_temp.as_user('adm');
  r := public.admin_resolve_course_refund((rq ->> 'request_id')::uuid, 'approve', 'Aprobada tras revisar a mano');
  b := public.admin_begin_course_refund((rq ->> 'request_id')::uuid, null);
  perform pg_temp.expect(r ->> 'ok' = 'true' and r ->> 'payout' = 'transfer',
    'P10. Una orden de Mercado Pago debía aprobarse por transferencia');
  perform pg_temp.expect(b ->> 'ok' = 'false' and b ->> 'reason' = 'transfer',
    'P10. Una orden de Mercado Pago no debía mandarse a Stripe');
  r := public.admin_resolve_course_refund((rs ->> 'request_id')::uuid, 'approve', 'Aprobada tras revisar a mano');
  perform pg_temp.expect(r ->> 'ok' = 'true' and r ->> 'payout' = 'stripe',
    'P10. Una orden de Stripe con tarjeta debía seguir devolviéndose por Stripe');
  perform pg_temp.owner();
  perform pg_temp.expect((select payout = 'transfer' and status = 'approved' and last_event = 'approved_by_transfer'
      from public.course_refund_requests where id = (rq ->> 'request_id')::uuid),
    'P10. La solicitud debía quedar aprobada por transferencia');
  -- La otra hija y su acceso no cambian
  perform pg_temp.expect((select status from public.orders where id = pg_temp.child(v, 'PL1')) = 'paid'
      and exists (select 1 from public.access_grants where order_id = pg_temp.child(v, 'PL1') and revoked_at is null),
    'P10. Aprobar la devolución de una hija tocó a la otra');
end $$;
rollback;

-- ===================================================================== P11. Permisos
do $$
declare
  f text;
begin
  foreach f in array array[
    'public.note_mercadopago_cart_pending(uuid, timestamptz)',
    'public.close_mercadopago_cart(uuid, text)',
    'public.course_checkout_summary(uuid)',
    'public.open_course_checkout(uuid, uuid[], text, text, bigint, boolean)',
    'public.attach_cart_session(uuid, text, timestamptz)',
    'public.settle_course_checkout(uuid, timestamptz, text, bigint, text, text, jsonb)',
    'public.reverse_course_checkout(uuid, text, text, jsonb, text)',
    'public.reverse_course_order(uuid, text, text, jsonb, text)'] loop
    if has_function_privilege('anon', f, 'execute') or has_function_privilege('authenticated', f, 'execute')
       or not has_function_privilege('service_role', f, 'execute') then
      raise exception 'FALLA P11. % debía ser solo de la llave de servicio', f;
    end if;
    if exists (select 1 from pg_proc p where p.oid = f::regprocedure
               and (p.proacl is null or exists (select 1 from aclexplode(p.proacl) a where a.grantee = 0))) then
      raise exception 'FALLA P11. public puede ejecutar %', f;
    end if;
    if not exists (select 1 from pg_proc p, unnest(p.proconfig) c
                   where p.oid = f::regprocedure and p.prosecdef and c like 'search_path=%') then
      raise exception 'FALLA P11. % debía ser security definer con search_path fijo', f;
    end if;
  end loop;
  if has_function_privilege('anon', 'public.admin_resolve_course_refund(uuid, text, text)', 'execute')
     or not has_function_privilege('authenticated', 'public.admin_resolve_course_refund(uuid, text, text)', 'execute')
     or has_function_privilege('service_role', 'public.admin_resolve_course_refund(uuid, text, text)', 'execute') then
    raise exception 'FALLA P11. admin_resolve_course_refund cambió de permisos';
  end if;
  if has_function_privilege('service_role', 'public.course_cart_close(uuid, text)', 'execute')
     or has_function_privilege('authenticated', 'public.course_cart_close(uuid, text)', 'execute') then
    raise exception 'FALLA P11. course_cart_close debía seguir interna';
  end if;
  -- La limpieza programada es interna. La corre Cron como dueño de la base (20270118000001_stale_checkouts.sql)
  if has_function_privilege('anon', 'public.close_stale_instant_checkouts()', 'execute')
     or has_function_privilege('authenticated', 'public.close_stale_instant_checkouts()', 'execute')
     or has_function_privilege('service_role', 'public.close_stale_instant_checkouts()', 'execute') then
    raise exception 'FALLA P11. close_stale_instant_checkouts debía ser interna';
  end if;
end $$;

-- Un alumno con sesión no llega a las funciones del servidor
begin;
do $$
begin
  perform pg_temp.as_user('u1');
  perform pg_temp.expect(
    pg_temp.state(format('select public.course_checkout_summary(%L)', pg_temp.id('NOPE'))) = '42501'
      and pg_temp.state(format('select public.close_mercadopago_cart(%L, %L)', pg_temp.id('NOPE'), 'expired')) = '42501'
      and pg_temp.state(format('select public.note_mercadopago_cart_pending(%L, now())', pg_temp.id('NOPE'))) = '42501'
      and pg_temp.state('select public.close_stale_instant_checkouts()') = '42501',
    'P11. Un alumno llamó a una función del servidor');
  perform pg_temp.owner();
end $$;
rollback;

-- ===================================================================== P12. Stripe sigue igual
begin;
do $$
declare
  v uuid;
  r jsonb;
begin
  perform pg_temp.flag('true'::jsonb);
  v := (pg_temp.open('u1', array['PL1', 'PB2'], 40000, 'card') ->> 'checkout_id')::uuid;
  perform pg_temp.expect((select provider = 'stripe' and method = 'card' from public.course_checkouts where id = v)
      and (select bool_and(provider = 'stripe' and method = 'card') from public.orders where checkout_id = v),
    'P12. La compra con tarjeta debía ser de Stripe');
  perform public.attach_cart_session(v, 'cs_test_9d_p12', now() + interval '30 minutes');
  r := public.settle_course_checkout(v, null, 'pi_9d_p12', 40000, 'mxn', 'evt_9d_p12', '{"id": "evt_9d_p12"}'::jsonb);
  perform pg_temp.expect(r ->> 'status' = 'paid' and (r ->> 'orders')::integer = 2, 'P12. La compra de Stripe debía pagarse');
  perform pg_temp.expect((select count(*) = 2 and bool_and(provider = 'stripe' and provider_payment_id = 'pi_9d_p12:' || order_id::text)
      from public.payments where order_id in (select id from public.orders where checkout_id = v)),
    'P12. payments debía llevar el proveedor stripe');
  perform pg_temp.expect(exists (select 1 from public.payment_webhook_events
      where provider = 'stripe' and event_id = 'evt_9d_p12' and result = 'paid'),
    'P12. El aviso debía registrarse como de Stripe');
  perform pg_temp.expect(public.settle_course_checkout(v, null, 'pi_9d_p12', 40000, 'mxn', 'evt_9d_p12', '{}'::jsonb)
      ->> 'status' = 'duplicate', 'P12. El aviso repetido de Stripe debía ser duplicate');
  r := public.reverse_course_order(pg_temp.child(v, 'PL1'), 'refund', 'evt_9d_p12_r', '{}'::jsonb, 'pi_9d_p12');
  perform pg_temp.expect(r ->> 'status' = 'refunded'
      and exists (select 1 from public.payment_webhook_events where provider = 'stripe' and event_id = 'evt_9d_p12_r'),
    'P12. La devolución de una hija de Stripe debía registrarse como de Stripe');
  r := public.reverse_course_checkout(v, 'chargeback', 'evt_9d_p12_d', '{}'::jsonb, 'pi_9d_p12');
  perform pg_temp.expect((select bool_and(status in ('refunded', 'disputed')) from public.orders where checkout_id = v)
      and exists (select 1 from public.payment_webhook_events where provider = 'stripe' and event_id = 'evt_9d_p12_d'),
    'P12. El contracargo de Stripe debía registrarse como de Stripe');
  perform pg_temp.expect(public.course_checkout_summary(v) ->> 'provider' = 'stripe'
      and public.course_checkout_of_intent('pi_9d_p12') ->> 'checkout_id' = v::text,
    'P12. El resumen y la búsqueda por cobro debían dar la compra de Stripe');
end $$;
rollback;

-- ===================================================================== P13. La limpieza programada
-- close_stale_instant_checkouts (20270118000001_stale_checkouts.sql) cierra como vencido lo pendiente que ya no se puede
-- pagar. Tarjeta de Stripe con la sesión vencida hace más de una hora, Mercado Pago con la preferencia vencida hace más
-- de tres días (una tarjeta en revisión puede aprobarse después de vencida), y lo que nunca ligó sesión con más de dos
-- horas. No toca una ficha viva, OXXO ni SPEI de Stripe, lo que no tiene vencimiento ni lo recién abierto. Otras pruebas
-- pueden haber dejado algo vencido en la base, por eso la primera corrida se compara con un mínimo y las demás con su
-- número exacto
begin;
do $$
declare
  v_card uuid;
  v_mp_old uuid;
  v_unlinked uuid;
  v_mp_review uuid;
  v_voucher uuid;
  v_spei uuid;
  v_oxxo uuid;
  v_nodate uuid;
  v_new uuid;
  v_again uuid;
  n integer;
  c jsonb;
begin
  perform pg_temp.flag('true'::jsonb);
  -- Lo que se cierra. Tarjeta vencida hace dos horas, Mercado Pago vencido hace cuatro días y una compra sin sesión de
  -- hace tres horas
  v_card := (pg_temp.open('u1', array['PL1'], 10000, 'card') ->> 'checkout_id')::uuid;
  perform public.attach_cart_session(v_card, 'cs_test_9d_p13a', now() - interval '2 hours');
  v_mp_old := (pg_temp.open('u1', array['PL2'], 20000) ->> 'checkout_id')::uuid;
  perform public.attach_cart_session(v_mp_old, pg_temp.pref(1), now() - interval '4 days');
  v_unlinked := (pg_temp.open('u3', array['PB2'], 30000, 'oxxo') ->> 'checkout_id')::uuid;
  -- created_at no cambia por el guardián de la compra, así que se envejece sin disparadores, como dueño de la base
  set local session_replication_role = replica;
  update public.course_checkouts set created_at = now() - interval '3 hours' where id = v_unlinked;
  set local session_replication_role = origin;
  -- Lo que no se toca. Mercado Pago vencido hace dos horas (puede ser una tarjeta en revisión), una ficha viva, SPEI y
  -- OXXO de Stripe, una sesión sin vencimiento y una compra recién abierta
  v_mp_review := (pg_temp.open('u1', array['PB2'], 30000) ->> 'checkout_id')::uuid;
  perform public.attach_cart_session(v_mp_review, pg_temp.pref(2), now() - interval '2 hours');
  v_voucher := (pg_temp.open('u2', array['PL1'], 10000) ->> 'checkout_id')::uuid;
  perform public.attach_cart_session(v_voucher, pg_temp.pref(3), now() - interval '4 days');
  perform public.note_mercadopago_cart_pending(v_voucher, now() + interval '2 days');
  v_spei := (pg_temp.open('u2', array['PL2'], 20000, 'spei') ->> 'checkout_id')::uuid;
  perform public.attach_cart_session(v_spei, 'cs_test_9d_p13b', now() - interval '4 days');
  v_oxxo := (pg_temp.open('u2', array['PB2'], 30000, 'oxxo') ->> 'checkout_id')::uuid;
  perform public.attach_cart_session(v_oxxo, 'cs_test_9d_p13c', now() - interval '4 days');
  v_nodate := (pg_temp.open('u3', array['PL1'], 10000, 'card') ->> 'checkout_id')::uuid;
  perform public.attach_cart_session(v_nodate, 'cs_test_9d_p13d', null);
  v_new := (pg_temp.open('u3', array['PL2'], 20000, 'card') ->> 'checkout_id')::uuid;
  perform pg_temp.expect((select count(*) = 9 and bool_and(status = 'pending') from public.course_checkouts
      where id in (v_card, v_mp_old, v_unlinked, v_mp_review, v_voucher, v_spei, v_oxxo, v_nodate, v_new)),
    'P13. Preparación. Las nueve compras debían seguir pendientes antes de la limpieza');

  n := public.close_stale_instant_checkouts();
  perform pg_temp.expect(n >= 3, 'P13. La limpieza debía cerrar al menos las tres compras vencidas y cerró ' || n);
  perform pg_temp.expect(
    (select count(*) = 3 and bool_and(status = 'expired') from public.course_checkouts
     where id in (v_card, v_mp_old, v_unlinked))
      and (select count(*) = 3 and bool_and(status = 'expired') from public.orders
           where checkout_id in (v_card, v_mp_old, v_unlinked)),
    'P13. La tarjeta vencida, la preferencia de hace cuatro días y la compra sin sesión debían cerrarse con sus hijas');
  perform pg_temp.expect((select status from public.course_checkouts where id = v_mp_review) = 'pending',
    'P13. Mercado Pago vencido hace dos horas debía esperar sus tres días. Puede ser una tarjeta en revisión');
  perform pg_temp.expect(
    (select count(*) = 6 and bool_and(status = 'pending') from public.course_checkouts
     where id in (v_mp_review, v_voucher, v_spei, v_oxxo, v_nodate, v_new))
      and (select count(*) = 6 and bool_and(status = 'pending') from public.orders
           where checkout_id in (v_mp_review, v_voucher, v_spei, v_oxxo, v_nodate, v_new)),
    'P13. La limpieza cerró una compra con ficha, de OXXO o SPEI, sin vencimiento, recién abierta o dentro de su gracia');
  -- Repetirla no cierra nada más
  perform pg_temp.expect(public.close_stale_instant_checkouts() = 0, 'P13. La segunda corrida no debía cerrar nada');

  -- Lo cerrado ya no estorba. El mismo alumno abre lo mismo otra vez. Con la sesión de tarjeta vencida hace media hora
  -- la limpieza todavía no la toca
  c := pg_temp.open('u1', array['PL1'], 10000, 'card');
  v_again := (c ->> 'checkout_id')::uuid;
  perform pg_temp.expect(c ->> 'ok' = 'true' and c ->> 'existing' = 'false' and v_again <> v_card,
    'P13. Tras la limpieza el alumno debía poder abrir lo mismo otra vez');
  perform public.attach_cart_session(v_again, 'cs_test_9d_p13h', now() - interval '30 minutes');
  -- La corrida y la lectura van en sentencias separadas. En la misma sentencia la lectura no vería el cierre
  n := public.close_stale_instant_checkouts();
  perform pg_temp.expect(n = 0 and (select status from public.course_checkouts where id = v_again) = 'pending',
    'P13. Una sesión de tarjeta vencida hace menos de una hora no debía cerrarse');
  -- La misma compra de Mercado Pago, ya con más de tres días de vencida, sí se cierra
  update public.course_checkouts set expires_at = now() - interval '3 days 1 hour' where id = v_mp_review;
  n := public.close_stale_instant_checkouts();
  perform pg_temp.expect(n = 1
      and (select status from public.course_checkouts where id = v_mp_review) = 'expired'
      and (select bool_and(status = 'expired') from public.orders where checkout_id = v_mp_review),
    'P13. Mercado Pago vencido hace más de tres días debía cerrarse con sus hijas');
  -- El riesgo que la migración deja escrito. Un pago que llega después del cierre no da acceso y queda como incidente
  perform pg_temp.expect(public.settle_course_checkout(v_card, now(), 'pi_9d_p13', 10000, 'mxn', 'evt_9d_p13',
      '{"id": "evt_9d_p13"}'::jsonb) ->> 'status' = 'closed',
    'P13. El pago de una compra cerrada por la limpieza debía contestar closed');
  perform pg_temp.expect(
    exists (select 1 from public.order_incidents
            where order_id in (select id from public.orders where checkout_id = v_card) and kind = 'paid_after_close')
      and not exists (select 1 from public.access_grants
                      where order_id in (select id from public.orders where checkout_id = v_card)),
    'P13. El pago tardío debía quedar como incidente sin acceso');
end $$;
rollback;

-- Las órdenes sueltas de Stripe (sin compra del carrito) siguen la regla de la tarjeta y la de sin sesión
begin;
do $$
declare
  o_card uuid;
  o_unlinked uuid;
  o_oxxo uuid;
  o_fresh uuid;
  o_new uuid;
  n integer;
begin
  o_card := (public.open_course_order(pg_temp.id('u1'), pg_temp.id('PL1'), 'card') ->> 'order_id')::uuid;
  perform public.attach_checkout_session(o_card, 'cs_test_9d_p13e', now() - interval '2 hours');
  o_unlinked := (public.open_course_order(pg_temp.id('u1'), pg_temp.id('PL2'), 'oxxo') ->> 'order_id')::uuid;
  set local session_replication_role = replica;
  update public.orders set created_at = now() - interval '3 hours' where id = o_unlinked;
  set local session_replication_role = origin;
  o_oxxo := (public.open_course_order(pg_temp.id('u2'), pg_temp.id('PL1'), 'oxxo') ->> 'order_id')::uuid;
  perform public.attach_checkout_session(o_oxxo, 'cs_test_9d_p13f', now() - interval '2 hours');
  o_fresh := (public.open_course_order(pg_temp.id('u2'), pg_temp.id('PL2'), 'card') ->> 'order_id')::uuid;
  perform public.attach_checkout_session(o_fresh, 'cs_test_9d_p13g', now() - interval '30 minutes');
  o_new := (public.open_course_order(pg_temp.id('u3'), pg_temp.id('PL1'), 'card') ->> 'order_id')::uuid;
  perform pg_temp.expect((select count(*) = 5 and bool_and(status = 'pending' and checkout_id is null) from public.orders
      where id in (o_card, o_unlinked, o_oxxo, o_fresh, o_new)),
    'P13. Preparación. Las cinco órdenes sueltas debían seguir pendientes antes de la limpieza');

  n := public.close_stale_instant_checkouts();
  perform pg_temp.expect(n >= 2, 'P13. La limpieza debía cerrar al menos las dos órdenes sueltas vencidas y cerró ' || n);
  perform pg_temp.expect((select count(*) = 2 and bool_and(status = 'expired') from public.orders
      where id in (o_card, o_unlinked)),
    'P13. La orden suelta con tarjeta vencida y la que nunca ligó sesión debían cerrarse como vencidas');
  perform pg_temp.expect((select count(*) = 3 and bool_and(status = 'pending') from public.orders
      where id in (o_oxxo, o_fresh, o_new)),
    'P13. La limpieza cerró una orden suelta de OXXO, vencida hace menos de una hora o recién abierta');
  perform pg_temp.expect(public.close_stale_instant_checkouts() = 0, 'P13. La segunda corrida no debía cerrar nada');
end $$;
rollback;

select 'TODAS LAS PRUEBAS DEL CARRITO CON MERCADO PAGO PASARON' as resultado;
