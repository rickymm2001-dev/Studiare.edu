-- Pruebas del carrito con una sola orden de pago (migración 20270102000002_course_cart.sql). Corre sobre la misma base
-- que las demás, con usuarios y catálogo propios (prefijo d5). Los montos son datos de prueba de esta transacción, no
-- precios reales. Cada sección va en su propia transacción y la deshace
--   N1  abrir la compra. Hijas, montos, reuso, precio cambiado, cambio de forma de pago, tope de OXXO
--   N2  traslapes con órdenes sueltas y con otras compras, y una orden suelta con una compra pendiente. Desde
--       20270201000001_replace_pending_checkout.sql la base no cierra por reloj la que estorba, dice cuál es en blocking.
--       La compra reusable (los mismos cursos) se sigue devolviendo
--   N3  ligar la sesión y cerrar por la sesión correcta
--   N4  liquidar. Hijas pagadas, un cobro por hija en payments, accesos, uso del cupón, UN correo, avisos repetidos
--   N5  monto distinto, compra cerrada, segundo cobro y cobro de otra orden
--   N6  devolución de una sola hija, con monto parcial para Stripe
--   N7  reembolso total y contracargo de toda la compra
--   N8  comisión por hija y su reversa
--   N9  buscar la compra de un cobro, y la orden suelta de un cobro sin hijas
--   N10 lo que ve el alumno
--   N11 permisos de cada función por rol
--   N12 carreras razonables. El candado del cupón y el tope total con usos pendientes
--   N13 el cupón apartado por una compra SPEI con la página de pago vencida
--   N14 reembolso total hecho a mano antes de que se aplique el aviso de pago
--   N15 cambiar el carrito con el cupón apartado por la propia compra en espera
-- Cada bloque falla con un error si algo no cumple
\set ON_ERROR_STOP on

create or replace function pg_temp.id(k text) returns uuid language plpgsql immutable as $$
declare
  v text := '{
    "adm": "d5000000-0000-0000-0000-0000000000a1", "in1": "d5000000-0000-0000-0000-0000000000b1",
    "u1": "d5000000-0000-0000-0000-0000000000c1", "u2": "d5000000-0000-0000-0000-0000000000c2",
    "u3": "d5000000-0000-0000-0000-0000000000c3", "u4": "d5000000-0000-0000-0000-0000000000c4",
    "p": "d5000000-0000-0000-0000-0000000000e1",
    "S1": "d5100000-0000-0000-0000-000000000001", "S2": "d5100000-0000-0000-0000-000000000002",
    "B1": "d5200000-0000-0000-0000-000000000001", "B2": "d5200000-0000-0000-0000-000000000002",
    "L1": "d5300000-0000-0000-0000-000000000001", "L2": "d5300000-0000-0000-0000-000000000002",
    "PL1": "d5400000-0000-0000-0000-000000000001", "PL2": "d5400000-0000-0000-0000-000000000002",
    "PB2": "d5400000-0000-0000-0000-000000000003", "PS1": "d5400000-0000-0000-0000-000000000004",
    "PR1": "d5500000-0000-0000-0000-000000000001", "PR2": "d5500000-0000-0000-0000-000000000002",
    "PR3": "d5500000-0000-0000-0000-000000000003", "PR4": "d5500000-0000-0000-0000-000000000004",
    "NOPE": "d5ff0000-0000-0000-0000-000000000000"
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

create or replace function pg_temp.as_anon() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  execute 'set local role anon';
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

-- Abre una compra del carrito como lo hace create-cart-checkout
create or replace function pg_temp.open(u text, ps text[], cents bigint, m text default 'card', code text default null)
returns jsonb language sql as $$
  select public.open_course_checkout(pg_temp.id(u), array(select pg_temp.id(x) from unnest(ps) as x), m, code, cents)
$$;

-- Liquida una compra como lo haría el aviso de Stripe
create or replace function pg_temp.settle(
  c uuid, cents bigint, intent text, ev text default null, cur text default 'mxn'
) returns jsonb language sql as $$
  select public.settle_course_checkout(c, null, intent, cents, cur, ev,
    case when ev is null then null else jsonb_build_object('id', ev) end)
$$;

-- La hija de una compra para un producto
create or replace function pg_temp.child(c uuid, p text) returns uuid language sql as $$
  select o.id from public.orders o where o.checkout_id = c and o.product_id = pg_temp.id(p)
$$;

-- ===================================================================== Preparación, como dueño de la base
insert into auth.users (id, email, raw_user_meta_data) values
  (pg_temp.id('adm'), 'd5-admin@x.mx', '{"alias":"D5 Admin"}'),
  (pg_temp.id('in1'), 'd5-instructor@x.mx', '{"alias":"D5 Instructor"}'),
  (pg_temp.id('u1'), 'd5-alumno1@x.mx', '{"alias":"D5 Alumno 1"}'),
  (pg_temp.id('u2'), 'd5-alumno2@x.mx', '{"alias":"D5 Alumno 2"}'),
  (pg_temp.id('u3'), 'd5-alumno3@x.mx', '{"alias":"D5 Alumno 3"}'),
  (pg_temp.id('u4'), 'd5-alumno4@x.mx', '{"alias":"D5 Alumno 4"}'),
  (pg_temp.id('p'), 'd5-promotor@x.mx', '{"alias":"D5 Promotor"}');
update public.user_roles set role = 'admin' where user_id = pg_temp.id('adm');
update public.user_roles set role = 'instructor' where user_id = pg_temp.id('in1');

insert into public.subjects (id, slug, title, instructor_id, status, position) values
  (pg_temp.id('S1'), 'd5-materia-1', 'D5 Materia Uno', pg_temp.id('in1'), 'published', 1),
  (pg_temp.id('S2'), 'd5-materia-2', 'D5 Materia Dos', pg_temp.id('in1'), 'published', 2);
insert into public.blocks (id, subject_id, slug, title, status, position) values
  (pg_temp.id('B1'), pg_temp.id('S1'), 'd5-bloque-1', 'D5 Bloque Uno', 'published', 1),
  (pg_temp.id('B2'), pg_temp.id('S2'), 'd5-bloque-2', 'D5 Bloque Dos', 'published', 1);
insert into public.lessons (id, block_id, title, status, position) values
  (pg_temp.id('L1'), pg_temp.id('B1'), 'D5 Clase Uno', 'published', 1),
  (pg_temp.id('L2'), pg_temp.id('B1'), 'D5 Clase Dos', 'published', 2);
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

-- Un cupón de prueba, creado como lo hace el admin
begin;
select pg_temp.as_user('adm');
select public.admin_create_coupon('D5DIEZ', 'percent', 10);
select public.admin_create_coupon('D5FIJO', 'fixed', 30);
select public.admin_set_promoter(pg_temp.id('p'), 20, 10, 'prueba D5');
commit;
-- u4 llegó con el enlace del promotor
insert into public.user_attribution (user_id, source, inviter_id, root_promoter_id) values
  (pg_temp.id('u4'), 'link', pg_temp.id('p'), pg_temp.id('p'));

-- ===================================================================== N1. Abrir la compra
begin;
do $$
declare
  c jsonb;
  c2 jsonb;
  v_id uuid;
begin
  -- Sin el total que vio el alumno no se abre nada
  perform pg_temp.expect(pg_temp.open('u1', array['PL1', 'PB2'], null) ->> 'reason' = 'invalid',
    'N1. Sin total esperado debía ser invalid');
  perform pg_temp.expect(pg_temp.open('u1', array['PL1', 'PL1'], 20000) ->> 'reason' = 'invalid',
    'N1. Un producto repetido debía ser invalid');
  perform pg_temp.expect(pg_temp.open('u1', array['PL1', 'PB2'], 40000, 'paypal') ->> 'reason' = 'invalid',
    'N1. Un método desconocido debía ser invalid');
  -- Otro total es price_changed con el total vigente, y no abre nada
  c := pg_temp.open('u1', array['PL1', 'PB2'], 39999);
  perform pg_temp.expect(c ->> 'reason' = 'price_changed' and (c ->> 'amount_cents')::bigint = 40000,
    'N1. Un total distinto debía ser price_changed con el total de la base');
  perform pg_temp.expect((select count(*) from public.course_checkouts where user_id = pg_temp.id('u1')) = 0,
    'N1. price_changed abrió una compra');

  c := pg_temp.open('u1', array['PL1', 'PB2'], 40000);
  v_id := (c ->> 'checkout_id')::uuid;
  perform pg_temp.expect(c ->> 'ok' = 'true' and c ->> 'existing' = 'false' and (c ->> 'amount_cents')::bigint = 40000
      and jsonb_array_length(c -> 'lines') = 2
      and exists (select 1 from jsonb_array_elements(c -> 'lines') as l
                  where l ->> 'title' = 'D5 Clase Uno' and (l ->> 'amount_cents')::bigint = 10000)
      and exists (select 1 from jsonb_array_elements(c -> 'lines') as l
                  where l ->> 'title' = 'D5 Bloque Dos' and (l ->> 'amount_cents')::bigint = 30000),
    'N1. La compra debía abrirse con sus dos renglones');
  perform pg_temp.expect((select status = 'pending' and method = 'card' and list_total_mxn = 400 and charged_total_mxn = 400
      and coupon_id is null and checkout_session_id is null from public.course_checkouts where id = v_id),
    'N1. La compra no quedó como se esperaba');
  perform pg_temp.expect((select count(*) = 2 and bool_and(status = 'pending' and user_id = pg_temp.id('u1')
      and discount_mxn = 0 and coupon_id is null and credits_applied_mxn = 0 and checkout_session_id is null)
      from public.orders where checkout_id = v_id),
    'N1. Las hijas no quedaron pendientes y sin descuento');
  perform pg_temp.expect((select access_months from public.orders where id = pg_temp.child(v_id, 'PB2')) = 6,
    'N1. Cada hija debía llevar los meses de su producto');
  -- Repetir es idempotente, en cualquier orden de productos, y cambia la forma de pago si no hay sesión
  c2 := pg_temp.open('u1', array['PB2', 'PL1'], 40000, 'oxxo');
  perform pg_temp.expect((c2 ->> 'checkout_id')::uuid = v_id and c2 ->> 'existing' = 'true' and c2 ->> 'method' = 'oxxo',
    'N1. La misma compra debía reusarse con la forma de pago nueva');
  perform pg_temp.expect((select bool_and(method = 'oxxo') from public.orders where checkout_id = v_id),
    'N1. Las hijas debían cambiar de forma de pago');
  perform pg_temp.expect((select count(*) from public.course_checkouts where user_id = pg_temp.id('u1')) = 1,
    'N1. Repetir abrió otra compra');
  -- Con otro cupón ya no es la misma compra. La anterior sin sesión se cancela porque se traslapa
  c2 := pg_temp.open('u1', array['PL1', 'PB2'], 36000, 'card', 'd5diez');
  perform pg_temp.expect(c2 ->> 'ok' = 'true' and (c2 ->> 'checkout_id')::uuid <> v_id
      and (select status from public.course_checkouts where id = v_id) = 'canceled'
      and (select bool_and(status = 'canceled') from public.orders where checkout_id = v_id),
    'N1. La compra anterior sin sesión debía cancelarse con sus hijas');
  -- El cupón queda en la compra y en las hijas con descuento
  v_id := (c2 ->> 'checkout_id')::uuid;
  perform pg_temp.expect((select coupon_id is not null and discount_total_mxn = 40 and charged_total_mxn = 360
      from public.course_checkouts where id = v_id)
    and (select discount_mxn = 10 and charged_mxn = 90 and coupon_id is not null from public.orders
         where id = pg_temp.child(v_id, 'PL1'))
    and (select discount_mxn = 30 and charged_mxn = 270 from public.orders where id = pg_temp.child(v_id, 'PB2')),
    'N1. El descuento no quedó en la compra y en las hijas');
  -- Si el admin cambia un precio, la compra sin sesión se cancela y se abre otra con el vigente
  insert into public.product_prices (product_id, amount_mxn, billing) values (pg_temp.id('PL1'), 110.00, 'one_time');
  c := pg_temp.open('u1', array['PL1', 'PB2'], 36000, 'card', 'D5DIEZ');
  perform pg_temp.expect(c ->> 'reason' = 'price_changed' and (c ->> 'amount_cents')::bigint = 36900,
    'N1. Con otro precio debía contestar el total nuevo');
  c := pg_temp.open('u1', array['PL1', 'PB2'], 36900, 'card', 'D5DIEZ');
  perform pg_temp.expect(c ->> 'ok' = 'true' and (c ->> 'checkout_id')::uuid <> v_id
      and (select status from public.course_checkouts where id = v_id) = 'canceled',
    'N1. Con otro precio la compra vieja debía cancelarse y abrirse otra');
end $$;
rollback;

begin;
do $$
begin
  -- El tope de OXXO del ajuste
  update public.platform_settings set value = value || '{"oxxoMaxMxn": 350}'::jsonb where key = 'course_cart';
  perform pg_temp.expect(pg_temp.open('u1', array['PL1', 'PB2'], 40000, 'oxxo') ->> 'reason' = 'method_limit',
    'N1. Una compra sobre el tope de OXXO debía ser method_limit');
  perform pg_temp.expect(pg_temp.open('u1', array['PL1', 'PB2'], 40000, 'spei') ->> 'ok' = 'true',
    'N1. La misma compra por SPEI debía abrirse');
  perform pg_temp.expect(pg_temp.open('u1', array['PL1', 'PB2'], 40000, 'oxxo') ->> 'reason' = 'method_limit',
    'N1. Cambiar a OXXO sobre el tope debía ser method_limit');
  -- La cuenta debe existir
  perform pg_temp.expect(pg_temp.state(format('select public.open_course_checkout(%L, array[%L::uuid], %L, null, 100)',
    pg_temp.id('NOPE'), pg_temp.id('PL1'), 'card')) = '22023', 'N1. Una cuenta que no existe debía dar 22023');
end $$;
rollback;

-- ===================================================================== N2. Traslapes
begin;
do $$
declare
  o jsonb;
  c jsonb;
begin
  -- Una orden suelta pendiente sin sesión que se traslapa se cancela
  o := public.open_course_order(pg_temp.id('u1'), pg_temp.id('PS1'), 'card');
  c := pg_temp.open('u1', array['PL1', 'PB2'], 40000);
  perform pg_temp.expect(c ->> 'ok' = 'true'
      and (select status from public.orders where id = (o ->> 'order_id')::uuid) = 'canceled',
    'N2. La orden suelta sin sesión debía cancelarse');
  -- Con sesión, pending_overlap
  perform public.course_cart_close((c ->> 'checkout_id')::uuid, 'canceled');
  o := public.open_course_order(pg_temp.id('u1'), pg_temp.id('PL1'), 'card');
  perform public.attach_checkout_session((o ->> 'order_id')::uuid, 'cs_test_d5_n2', null);
  c := pg_temp.open('u1', array['PL1', 'PB2'], 40000);
  perform pg_temp.expect(c ->> 'reason' = 'pending_overlap',
    'N2. Una orden suelta con sesión debía dar pending_overlap');
  -- Dice cuál estorba, para que create-cart-checkout la cierre en Stripe (20270201000001)
  perform pg_temp.expect(c -> 'blocking' = jsonb_build_object('checkout_id', null, 'order_id', o ->> 'order_id',
      'session_id', 'cs_test_d5_n2', 'provider', 'stripe', 'method', 'card') and c -> 'can_replace' = 'true'::jsonb,
    'N2. blocking debía traer la orden suelta, con can_replace, ' || c::text);
end $$;
rollback;

begin;
do $$
declare
  c jsonb;
  o jsonb;
begin
  -- Otra compra con sesión que se traslapa
  c := pg_temp.open('u2', array['PL1', 'PB2'], 40000);
  perform public.attach_cart_session((c ->> 'checkout_id')::uuid, 'cs_test_d5_n2b', now() + interval '30 minutes');
  o := pg_temp.open('u2', array['PS1'], 50000);
  perform pg_temp.expect(o ->> 'reason' = 'pending_overlap'
      and o -> 'blocking' = jsonb_build_object('checkout_id', c ->> 'checkout_id', 'order_id', null,
        'session_id', 'cs_test_d5_n2b', 'provider', 'stripe', 'method', 'card'),
    'N2. Otra compra con sesión debía dar pending_overlap y decir cuál es, ' || o::text);
  -- Una orden suelta de un producto que está en una compra con sesión también espera
  o := public.open_course_order(pg_temp.id('u2'), pg_temp.id('PL1'), 'card');
  perform pg_temp.expect(o ->> 'reason' = 'pending_overlap', 'N2. La orden suelta debía esperar a la compra con sesión');
  o := public.open_course_order(pg_temp.id('u2'), pg_temp.id('PS1'), 'card');
  perform pg_temp.expect(o ->> 'reason' = 'pending_overlap', 'N2. La materia debía esperar a la clase en la compra');
end $$;
rollback;

-- Desde 20270201000001_replace_pending_checkout.sql la base ya no cierra por reloj OTRA compra con la sesión vencida.
-- Contesta pending_overlap con blocking, y create-cart-checkout le pregunta a la pasarela antes de cerrarla
begin;
do $$
declare
  v1 uuid;
  c jsonb;
begin
  v1 := (pg_temp.open('u2', array['PL1', 'PB2'], 40000) ->> 'checkout_id')::uuid;
  perform public.attach_cart_session(v1, 'cs_test_d5_n2c', now() - interval '30 minutes');
  perform pg_temp.expect(pg_temp.open('u2', array['PS1'], 50000) ->> 'reason' = 'pending_overlap',
    'N2. Una sesión de tarjeta vencida hace menos de una hora debía seguir dando pending_overlap');
  perform pg_temp.expect((select status from public.course_checkouts where id = v1) = 'pending',
    'N2. La compra con tarjeta vencida hace menos de una hora se cerró');
  update public.course_checkouts set expires_at = now() - interval '2 hours' where id = v1;
  c := pg_temp.open('u2', array['PS1'], 50000);
  perform pg_temp.expect(c ->> 'reason' = 'pending_overlap' and (c -> 'blocking' ->> 'checkout_id')::uuid = v1
      and (select status from public.course_checkouts where id = v1) = 'pending',
    'N2. Vencida hace más de una hora la base debía decir cuál estorba sin cerrarla, ' || c::text);
  -- Lo que hace create-cart-checkout. La cierra por su sesión y vuelve a intentar
  perform public.close_cart_for_session(v1, c -> 'blocking' ->> 'session_id', 'expired');
  c := pg_temp.open('u2', array['PS1'], 50000);
  perform pg_temp.expect(c ->> 'ok' = 'true' and c ->> 'existing' = 'false',
    'N2. Ya cerrada la que estorbaba, la compra nueva debía abrirse');
  perform pg_temp.expect((select status from public.course_checkouts where id = v1) = 'expired'
      and (select count(*) = 2 and bool_and(status = 'expired') from public.orders where checkout_id = v1),
    'N2. La compra vieja con tarjeta debía cerrarse como vencida con sus dos hijas');
end $$;
rollback;

begin;
do $$
declare
  v1 uuid;
  v2 uuid;
  c jsonb;
begin
  -- La compra reusable (los mismos cursos) con la sesión de tarjeta vencida hace más de una hora NO se cierra aquí. Se
  -- devuelve como siempre y create-cart-checkout le pregunta a Stripe si se pagó o si venció. Cerrarla sin preguntar
  -- dejaría que quien ya pagó, y cuyo aviso se atrasó, abriera otra y pagara dos veces
  v1 := (pg_temp.open('u2', array['PL1', 'PB2'], 40000) ->> 'checkout_id')::uuid;
  perform public.attach_cart_session(v1, 'cs_test_d5_n2d', now() - interval '2 hours');
  c := pg_temp.open('u2', array['PB2', 'PL1'], 40000);
  perform pg_temp.expect((c ->> 'checkout_id')::uuid = v1 and c ->> 'existing' = 'true'
      and c ->> 'checkout_session_id' = 'cs_test_d5_n2d',
    'N2. La compra reusable con la sesión de tarjeta vencida debía devolverse, no cerrarse');
  c := pg_temp.open('u2', array['PB2', 'PL1'], 40000, 'spei');
  perform pg_temp.expect((c ->> 'checkout_id')::uuid = v1 and c ->> 'existing' = 'true' and c ->> 'method' = 'card',
    'N2. Tampoco con otra forma de pago. La resuelve create-cart-checkout con Stripe');
  perform pg_temp.expect((select status from public.course_checkouts where id = v1) = 'pending'
      and (select count(*) = 2 and bool_and(status = 'pending') from public.orders where checkout_id = v1),
    'N2. La compra reusable con la sesión de tarjeta vencida se cerró');
  -- OXXO y SPEI de Stripe no entran en la regla nueva. La ficha o la transferencia puede pagarse después de que venció
  -- la página de pago, así que otra compra que se traslapa sigue esperando
  v2 := (pg_temp.open('u3', array['PL1', 'PB2'], 40000, 'spei') ->> 'checkout_id')::uuid;
  perform public.attach_cart_session(v2, 'cs_test_d5_n2e', now() - interval '2 hours');
  perform pg_temp.expect(pg_temp.open('u3', array['PS1'], 50000) ->> 'reason' = 'pending_overlap',
    'N2. Una compra por SPEI con sesión debía seguir dando pending_overlap');
  perform pg_temp.expect((select status from public.course_checkouts where id = v2) = 'pending',
    'N2. La compra por SPEI con la página de pago vencida se cerró');
end $$;
rollback;

begin;
do $$
declare
  c jsonb;
  o jsonb;
begin
  -- Sin sesión, la orden suelta cancela la compra entera y no reusa la hija
  c := pg_temp.open('u2', array['PL1', 'PB2'], 40000);
  o := public.open_course_order(pg_temp.id('u2'), pg_temp.id('PL1'), 'card');
  perform pg_temp.expect(o ->> 'ok' = 'true' and o ->> 'existing' = 'false'
      and (o ->> 'order_id')::uuid <> pg_temp.child((c ->> 'checkout_id')::uuid, 'PL1')
      and (select status from public.course_checkouts where id = (c ->> 'checkout_id')::uuid) = 'canceled'
      and (select bool_and(status = 'canceled') from public.orders where checkout_id = (c ->> 'checkout_id')::uuid),
    'N2. La orden suelta debía cancelar la compra sin sesión y abrir la suya');
end $$;
rollback;

-- ===================================================================== N3. Sesión
begin;
do $$
declare
  v uuid := (pg_temp.open('u1', array['PL1', 'PB2'], 40000) ->> 'checkout_id')::uuid;
  c jsonb;
begin
  perform pg_temp.expect(public.attach_cart_session(v, 'cs_test_d5_a', now() + interval '31 minutes'),
    'N3. La sesión debía ligarse');
  perform pg_temp.expect(not public.attach_cart_session(v, 'cs_test_d5_b', null), 'N3. Otra sesión no debía ligarse');
  perform pg_temp.expect(public.attach_cart_session(v, 'cs_test_d5_a', null), 'N3. La misma sesión se puede repetir');
  perform pg_temp.expect((select bool_and(expires_at is not null) from public.orders where checkout_id = v),
    'N3. El vencimiento debía copiarse a las hijas');
  perform pg_temp.expect(pg_temp.state(format('select public.attach_cart_session(%L, %L, null)', v, 'nada')) = '22023',
    'N3. Una sesión mal formada debía dar 22023');
  perform pg_temp.expect(pg_temp.state(format('select public.attach_cart_session(%L, %L, null)', pg_temp.id('NOPE'), 'cs_test_x')) = '22023',
    'N3. Una compra que no existe debía dar 22023');
  -- Con sesión, repetir devuelve la misma compra y su sesión, y otro total es price_changed
  c := pg_temp.open('u1', array['PL1', 'PB2'], 40000, 'oxxo');
  perform pg_temp.expect((c ->> 'checkout_id')::uuid = v and c ->> 'checkout_session_id' = 'cs_test_d5_a'
      and c ->> 'method' = 'card', 'N3. Con sesión debía devolverse la misma compra sin cambiarla');
  perform pg_temp.expect(pg_temp.open('u1', array['PL1', 'PB2'], 1) ->> 'reason' = 'price_changed',
    'N3. Con sesión un total distinto debía ser price_changed');
  perform pg_temp.expect(pg_temp.state(format('update public.course_checkouts set method = %L where id = %L', 'spei', v)) = '42501',
    'N3. Con sesión la forma de pago no debía cambiar');
  -- Un aviso de otra sesión no cierra
  perform pg_temp.expect(not public.close_cart_for_session(v, 'cs_test_d5_b', 'expired'),
    'N3. Una sesión ajena cerró la compra');
  perform pg_temp.expect(public.close_cart_for_session(v, 'cs_test_d5_a', 'expired'), 'N3. Su sesión debía cerrarla');
  perform pg_temp.expect((select status from public.course_checkouts where id = v) = 'expired'
      and (select bool_and(status = 'expired') from public.orders where checkout_id = v),
    'N3. La compra y sus hijas debían quedar vencidas');
  perform pg_temp.expect(pg_temp.state(format('update public.course_checkouts set status = %L where id = %L', 'pending', v)) = '42501',
    'N3. Una compra cerrada regresó a pendiente');
  perform pg_temp.expect(pg_temp.state(format('delete from public.course_checkouts where id = %L', v)) = '42501',
    'N3. Se pudo borrar una compra');
  perform pg_temp.expect(pg_temp.state(format('update public.orders set checkout_id = null where checkout_id = %L', v)) = '42501',
    'N3. Una hija se soltó de su compra');
  perform pg_temp.expect(pg_temp.state(format('select public.close_cart_for_session(%L, null, %L)', v, 'paid')) = '22023',
    'N3. Cerrar como pagada debía dar 22023');
end $$;
rollback;

-- ===================================================================== N4. Liquidar
begin;
update public.platform_settings set value = '{"enabled":true,"paused":[]}'::jsonb where key = 'email_delivery';
do $$
declare
  c jsonb := pg_temp.open('u1', array['PL1', 'PB2'], 36000, 'card', 'D5DIEZ');
  v uuid := (c ->> 'checkout_id')::uuid;
  r jsonb;
begin
  perform public.attach_cart_session(v, 'cs_test_d5_n4', now() + interval '31 minutes');
  r := pg_temp.settle(v, 36000, 'pi_d5_n4', 'evt_d5_n4');
  perform pg_temp.expect(r ->> 'status' = 'paid' and (r ->> 'orders')::integer = 2, 'N4. La compra debía pagarse');
  perform pg_temp.expect((select status = 'paid' and paid_at is not null and payment_intent_id = 'pi_d5_n4'
      from public.course_checkouts where id = v), 'N4. La compra debía quedar pagada con su cobro');
  perform pg_temp.expect((select count(*) = 2 and bool_and(status = 'paid' and payment_intent_id = 'pi_d5_n4'
      and paid_at is not null) from public.orders where checkout_id = v), 'N4. Las hijas debían quedar pagadas');
  perform pg_temp.expect((select count(*) = 2 and sum(amount_mxn) = 360
      and bool_and(provider_payment_id = 'pi_d5_n4:' || order_id::text and purpose = 'course'
        and payment_intent_id = 'pi_d5_n4')
      from public.payments where order_id in (select id from public.orders where checkout_id = v)),
    'N4. Cada hija debía tener su renglón de payments con su monto');
  perform pg_temp.expect((select count(*) = 2 from public.access_grants g
      where g.order_id in (select id from public.orders where checkout_id = v) and g.revoked_at is null
        and g.source = 'purchase'), 'N4. Cada hija debía dar su acceso');
  perform pg_temp.expect((select count(*) = 1 and bool_and(discount_mxn = 40 and not over_limit and user_id = pg_temp.id('u1'))
      from public.coupon_redemptions where checkout_id = v), 'N4. El uso del cupón debía anotarse una vez');
  -- UN correo para la compra, ninguno por hija
  perform pg_temp.expect((select count(*) from public.email_outbox where recipient_user = pg_temp.id('u1')
      and kind = 'course_purchase') = 1
    and (select data ->> 'title' like 'D5 % y 1 curso más' and (data ->> 'amountMxn')::numeric = 360
      and (data ->> 'itemCount')::integer = 2 and data ->> 'checkoutId' = v::text and data ->> 'accessEnd' is not null
      from public.email_outbox where dedupe_key = 'course_purchase:checkout:' || v::text),
    'N4. Debía encolarse un solo correo con el total y el título de la compra');
  -- El mismo aviso no repite nada. Otro aviso del mismo cobro tampoco
  perform pg_temp.expect(pg_temp.settle(v, 36000, 'pi_d5_n4', 'evt_d5_n4') ->> 'status' = 'duplicate',
    'N4. El aviso repetido debía ser duplicate');
  perform pg_temp.expect(pg_temp.settle(v, 36000, 'pi_d5_n4', 'evt_d5_n4b') ->> 'status' = 'already_paid',
    'N4. Otro aviso del mismo cobro debía ser already_paid');
  perform pg_temp.expect((select count(*) from public.payments where order_id in (select id from public.orders where checkout_id = v)) = 2
      and (select count(*) from public.coupon_redemptions where checkout_id = v) = 1
      and (select count(*) from public.email_outbox where recipient_user = pg_temp.id('u1') and kind = 'course_purchase') = 1
      and (select count(*) from public.access_grants where order_id in (select id from public.orders where checkout_id = v)) = 2,
    'N4. Un aviso repetido duplicó algo');
end $$;
rollback;

-- ===================================================================== N5. Lo que no se paga
begin;
do $$
declare
  v uuid := (pg_temp.open('u1', array['PL1', 'PB2'], 40000) ->> 'checkout_id')::uuid;
  v2 uuid;
  o jsonb;
begin
  -- Monto o moneda distintos. No se paga y queda el incidente en la primera hija
  perform pg_temp.expect(pg_temp.settle(v, 39999, 'pi_d5_n5') ->> 'status' = 'amount_mismatch', 'N5. amount_mismatch');
  perform pg_temp.expect(pg_temp.settle(v, 40000, 'pi_d5_n5', null, 'usd') ->> 'status' = 'amount_mismatch',
    'N5. Otra moneda debía ser amount_mismatch');
  perform pg_temp.expect((select count(*) = 2 and bool_and(detail ->> 'checkout_id' = v::text) from public.order_incidents
      where order_id in (select id from public.orders where checkout_id = v) and kind = 'amount_mismatch'),
    'N5. Faltan los incidentes de monto');
  perform pg_temp.expect((select status from public.course_checkouts where id = v) = 'pending', 'N5. Se pagó con otro monto');
  -- Pagada, un segundo cobro distinto deja duplicate_payment
  perform pg_temp.settle(v, 40000, 'pi_d5_n5');
  -- El estado y el incidente se revisan en sentencias aparte. Dentro de la misma sentencia la consulta no ve
  -- todavía lo que escribió la función
  perform pg_temp.expect(pg_temp.settle(v, 40000, 'pi_d5_n5_otro') ->> 'status' = 'already_paid',
    'N5. Un segundo cobro debía contestar already_paid');
  perform pg_temp.expect(exists (select 1 from public.order_incidents
      where order_id in (select id from public.orders where checkout_id = v) and kind = 'duplicate_payment'),
    'N5. Un segundo cobro debía dejar duplicate_payment');
  -- Dinero que llega a una compra cerrada
  v2 := (pg_temp.open('u2', array['PL2'], 20000) ->> 'checkout_id')::uuid;
  perform public.close_cart_for_session(v2, null, 'expired');
  perform pg_temp.expect(pg_temp.settle(v2, 20000, 'pi_d5_n5_tarde') ->> 'status' = 'closed',
    'N5. El pago de una compra cerrada debía contestar closed');
  perform pg_temp.expect(
    exists (select 1 from public.order_incidents where order_id = pg_temp.child(v2, 'PL2') and kind = 'paid_after_close')
      and not exists (select 1 from public.access_grants where order_id = pg_temp.child(v2, 'PL2')),
    'N5. El pago de una compra cerrada debía quedar como incidente sin acceso');
  -- El cobro de una orden suelta no paga una compra
  o := public.open_course_order(pg_temp.id('u3'), pg_temp.id('PB2'), 'card');
  perform public.settle_course_order((o ->> 'order_id')::uuid, null, 'pi_d5_suelta', 30000, 'mxn');
  v2 := (pg_temp.open('u3', array['PL1'], 10000) ->> 'checkout_id')::uuid;
  perform pg_temp.expect(pg_temp.settle(v2, 10000, 'pi_d5_suelta') ->> 'status' = 'intent_conflict',
    'N5. El cobro de una orden suelta debía ser intent_conflict');
  perform pg_temp.expect(pg_temp.state(format('select public.settle_course_checkout(%L, null, null, 1, %L)', pg_temp.id('NOPE'), 'mxn')) = '22023',
    'N5. Una compra que no existe debía dar 22023');
end $$;
rollback;

-- ===================================================================== N6. Devolución de una hija
begin;
do $$
declare
  v uuid := (pg_temp.open('u1', array['PL1', 'PB2'], 36000, 'card', 'D5DIEZ') ->> 'checkout_id')::uuid;
  o1 uuid;
  o2 uuid;
  rq jsonb;
  b jsonb;
  r jsonb;
begin
  perform pg_temp.settle(v, 36000, 'pi_d5_n6', 'evt_d5_n6');
  o1 := pg_temp.child(v, 'PL1');
  o2 := pg_temp.child(v, 'PB2');
  -- El alumno pide la devolución de una sola hija y el admin la aprueba
  perform pg_temp.as_user('u1');
  rq := public.request_course_refund(o2, 'No era lo que buscaba');
  perform pg_temp.expect(rq ->> 'ok' = 'true', 'N6. La solicitud de una hija debía aceptarse');
  perform pg_temp.owner();
  perform pg_temp.as_user('adm');
  perform public.admin_resolve_course_refund((rq ->> 'request_id')::uuid, 'approve', 'Aprobada tras revisar a mano');
  b := public.admin_begin_course_refund((rq ->> 'request_id')::uuid, null);
  perform pg_temp.owner();
  -- Stripe recibe el monto exacto de la hija, no el cobro entero
  perform pg_temp.expect(b ->> 'ok' = 'true' and b ->> 'partial' = 'true' and (b ->> 'checkout_id')::uuid = v
      and (b ->> 'amount_cents')::bigint = 27000 and b ->> 'payment_intent' = 'pi_d5_n6' and (b ->> 'order_id')::uuid = o2,
    'N6. El inicio de la devolución debía decir que es parcial y el monto de la hija');
  -- El aviso del reembolso de esa hija la revierte sola
  r := public.reverse_course_order(o2, 'refund', 'evt_d5_n6_r', '{}'::jsonb, 'pi_d5_n6');
  perform pg_temp.expect((select status from public.orders where id = o2) = 'refunded'
      and (select status from public.orders where id = o1) = 'paid'
      and exists (select 1 from public.access_grants where order_id = o1 and revoked_at is null)
      and not exists (select 1 from public.access_grants where order_id = o2 and revoked_at is null)
      and (select status from public.payments where order_id = o2) = 'refunded'
      and (select status from public.payments where order_id = o1) = 'paid'
      and (select status from public.course_checkouts where id = v) = 'paid',
    'N6. Solo la hija devuelta debía perder su acceso');
  -- El uso del cupón no se libera
  perform pg_temp.expect((select count(*) from public.coupon_redemptions where checkout_id = v) = 1,
    'N6. La devolución liberó el uso del cupón');
  -- Una orden suelta sigue sin monto parcial
  perform pg_temp.expect(public.course_refund_eligibility(o1, now()) is not null,
    'N6. La otra hija debía seguir con su regla de devolución');
end $$;
rollback;

-- ===================================================================== N7. Reembolso total y contracargo
begin;
do $$
declare
  v uuid := (pg_temp.open('u1', array['PL1', 'PB2'], 40000) ->> 'checkout_id')::uuid;
  r jsonb;
begin
  perform pg_temp.settle(v, 40000, 'pi_d5_n7', 'evt_d5_n7');
  r := public.reverse_course_checkout(v, 'chargeback', 'evt_d5_n7_d', '{}'::jsonb, 'pi_d5_n7');
  perform pg_temp.expect((r ->> 'revoked')::integer = 2 and (r ->> 'orders')::integer = 2,
    'N7. El contracargo debía quitar los dos accesos');
  perform pg_temp.expect((select bool_and(status = 'disputed') from public.orders where checkout_id = v)
      and not exists (select 1 from public.access_grants where order_id in (select id from public.orders where checkout_id = v)
        and revoked_at is null)
      and (select count(*) from public.course_order_reversals where order_id in (select id from public.orders where checkout_id = v)) = 2,
    'N7. Todas las hijas debían quedar en disputa y revertidas');
  perform pg_temp.expect(public.reverse_course_checkout(v, 'chargeback', 'evt_d5_n7_d', '{}'::jsonb, 'pi_d5_n7') ->> 'status' = 'duplicate',
    'N7. El aviso repetido debía ser duplicate');
  -- Repetir sin aviso no cambia nada
  r := public.reverse_course_checkout(v, 'refund', null, null, 'pi_d5_n7');
  perform pg_temp.expect((r ->> 'revoked')::integer = 0
      and (select count(*) from public.course_order_reversals where order_id in (select id from public.orders where checkout_id = v)) = 2,
    'N7. Repetir la reversa duplicó algo');
  -- Un cobro que no es el de la compra solo deja un incidente
  r := public.reverse_course_checkout(v, 'refund', null, null, 'pi_d5_otro');
  perform pg_temp.expect(r ->> 'extra' = 'true'
      and exists (select 1 from public.order_incidents where order_id in (select id from public.orders where checkout_id = v)
                  and kind = 'extra_payment_reversed'),
    'N7. Un cobro ajeno debía dejar extra_payment_reversed');
  perform pg_temp.expect(pg_temp.state(format('select public.reverse_course_checkout(%L, %L)', v, 'otro')) = '22023',
    'N7. Un motivo desconocido debía dar 22023');
end $$;
rollback;

-- ===================================================================== N8. Comisión por hija
begin;
do $$
declare
  v uuid := (pg_temp.open('u4', array['PL1', 'PB2'], 37000, 'card', 'D5FIJO') ->> 'checkout_id')::uuid;
  o1 uuid := pg_temp.child(v, 'PL1');
  o2 uuid := pg_temp.child(v, 'PB2');
begin
  -- 30 fijos en proporción. 7.50 a la clase y 22.50 al bloque
  perform pg_temp.expect((select charged_mxn from public.orders where id = o1) = 92.50
      and (select charged_mxn from public.orders where id = o2) = 277.50, 'N8. El reparto del cupón fijo no es el esperado');
  perform pg_temp.settle(v, 37000, 'pi_d5_n8', 'evt_d5_n8');
  perform pg_temp.expect((select count(*) = 2 from public.commission_ledger where kind = 'accrual' and order_id in (o1, o2))
      and (select base_mxn = 92.50 and amount_mxn = 18.50 and payment_intent = 'pi_d5_n8' from public.commission_ledger
           where kind = 'accrual' and order_id = o1)
      and (select base_mxn = 277.50 and amount_mxn = 55.50 from public.commission_ledger where kind = 'accrual' and order_id = o2),
    'N8. Cada hija debía generar su comisión sobre lo que cobró');
  perform public.reverse_course_order(o1, 'refund', 'evt_d5_n8_r', '{}'::jsonb, 'pi_d5_n8');
  perform pg_temp.expect((select count(*) = 1 from public.commission_ledger where kind = 'reversal' and order_id = o1)
      and not exists (select 1 from public.commission_ledger where kind = 'reversal' and order_id = o2),
    'N8. Solo la hija devuelta debía revertir su comisión');
end $$;
rollback;

-- ===================================================================== N9. Buscar por cobro
begin;
do $$
declare
  v uuid := (pg_temp.open('u1', array['PL1', 'PB2'], 40000) ->> 'checkout_id')::uuid;
  j jsonb;
begin
  perform pg_temp.settle(v, 40000, 'pi_d5_n9');
  j := public.course_checkout_of_intent('pi_d5_n9');
  perform pg_temp.expect((j ->> 'checkout_id')::uuid = v and (j ->> 'amount_cents')::bigint = 40000
      and jsonb_array_length(j -> 'orders') = 2
      and (select sum((x ->> 'amount_cents')::bigint) from jsonb_array_elements(j -> 'orders') as x) = 40000,
    'N9. course_checkout_of_intent debía dar la compra, el total y sus hijas');
  perform pg_temp.expect(public.course_order_of_intent('pi_d5_n9') is null,
    'N9. course_order_of_intent no debía devolver una hija');
  perform pg_temp.expect(public.course_checkout_of_intent('pi_d5_nadie') is null, 'N9. Un cobro desconocido debía dar null');
end $$;
rollback;

-- ===================================================================== N10. Lo que ve el alumno
begin;
do $$
declare
  v uuid := (pg_temp.open('u1', array['PL1', 'PB2'], 36000, 'oxxo', 'D5DIEZ') ->> 'checkout_id')::uuid;
begin
  perform pg_temp.as_user('u1');
  perform pg_temp.expect((select status = 'pending' and method = 'oxxo' and charged_total_mxn = 360 and discount_total_mxn = 40
      and coupon_code = 'D5DIEZ' and jsonb_array_length(items) = 2 and items -> 0 ->> 'has_access' = 'false'
      from public.my_checkout_status(v)), 'N10. El alumno debía ver su compra pendiente');
  perform pg_temp.expect((select count(*) = 1 and bool_and(item_count = 2) from public.my_checkouts()),
    'N10. El alumno debía ver su compra en la lista');
  perform pg_temp.owner();
  perform pg_temp.settle(v, 36000, 'pi_d5_n10');
  perform pg_temp.as_user('u1');
  perform pg_temp.expect((select status = 'paid' and (items -> 1 ->> 'has_access')::boolean from public.my_checkout_status(v)),
    'N10. Pagada la compra, el alumno debía ver el acceso');
  perform pg_temp.owner();
  perform pg_temp.as_user('u2');
  perform pg_temp.expect((select count(*) from public.my_checkout_status(v)) = 0 and (select count(*) from public.my_checkouts()) = 0,
    'N10. Otro alumno vio una compra ajena');
  perform pg_temp.expect((select count(*) from public.course_checkouts) = 0, 'N10. Un alumno leyó la tabla de compras');
  perform pg_temp.owner();
  perform pg_temp.as_anon();
  perform pg_temp.expect(pg_temp.state(format('select * from public.my_checkout_status(%L)', v)) = '42501'
      and pg_temp.state('select * from public.my_checkouts()') = '42501', 'N10. Sin sesión se pudo leer una compra');
  perform pg_temp.owner();
end $$;
rollback;

-- ===================================================================== N11. Permisos
do $$
declare
  f text;
begin
  foreach f in array array[
    'public.open_course_checkout(uuid, uuid[], text, text, bigint, boolean)',
    'public.attach_cart_session(uuid, text, timestamptz)',
    'public.close_cart_for_session(uuid, text, text)',
    'public.settle_course_checkout(uuid, timestamptz, text, bigint, text, text, jsonb)',
    'public.reverse_course_checkout(uuid, text, text, jsonb, text)',
    'public.course_checkout_of_intent(text)',
    'public.enqueue_cart_pending_email(uuid)'] loop
    if has_function_privilege('anon', f, 'execute') or has_function_privilege('authenticated', f, 'execute')
       or not has_function_privilege('service_role', f, 'execute') then
      raise exception 'FALLA N11. % debía ser solo de la llave de servicio', f;
    end if;
  end loop;
  foreach f in array array['public.my_checkout_status(uuid)', 'public.my_checkouts()', 'public.quote_course_cart(uuid[], text, boolean)'] loop
    if has_function_privilege('anon', f, 'execute') or not has_function_privilege('authenticated', f, 'execute')
       or has_function_privilege('service_role', f, 'execute') then
      raise exception 'FALLA N11. % debía ser solo del alumno con sesión', f;
    end if;
  end loop;
  foreach f in array array['public.course_cart_lines(uuid, uuid[], text, uuid)', 'public.course_cart_close(uuid, text)',
    'public.course_products_overlap(uuid, uuid)', 'public.course_checkout_json(uuid, boolean)',
    'public.enqueue_cart_purchase_email(uuid)', 'public.course_cart_title(uuid)', 'public.course_checkouts_guard()',
    'public.course_cart_settings()'] loop
    if has_function_privilege('anon', f, 'execute') or has_function_privilege('authenticated', f, 'execute')
       or has_function_privilege('service_role', f, 'execute') then
      raise exception 'FALLA N11. % debía ser interna', f;
    end if;
  end loop;
  -- Las redefinidas conservan sus permisos
  if not has_function_privilege('service_role', 'public.open_course_order(uuid, uuid, text)', 'execute')
     or has_function_privilege('authenticated', 'public.open_course_order(uuid, uuid, text)', 'execute')
     or not has_function_privilege('service_role', 'public.course_order_of_intent(text)', 'execute')
     or not has_function_privilege('authenticated', 'public.admin_begin_course_refund(uuid, bigint)', 'execute')
     or has_function_privilege('service_role', 'public.admin_begin_course_refund(uuid, bigint)', 'execute') then
    raise exception 'FALLA N11. Una función redefinida cambió de permisos';
  end if;
  if has_table_privilege('anon', 'public.course_checkouts', 'select,insert,update,delete')
     or has_table_privilege('authenticated', 'public.course_checkouts', 'insert,update,delete')
     or has_table_privilege('service_role', 'public.course_checkouts', 'select,insert,update,delete')
     or not (select relrowsecurity from pg_class where oid = 'public.course_checkouts'::regclass) then
    raise exception 'FALLA N11. course_checkouts tiene permisos de más o no tiene RLS';
  end if;
end $$;

-- ===================================================================== N12. Carreras razonables
-- Dos alumnos y un cupón con un solo uso. El primero aparta el uso al abrir la compra y el segundo ya lo ve agotado.
-- Si el pago del primero llega con el cupón agotado por otra vía, el uso se anota con over_limit y el precio se respeta
begin;
do $$
declare
  v uuid;
  c1 jsonb;
  c2 jsonb;
begin
  perform pg_temp.as_user('adm');
  v := public.admin_create_coupon('D5UNICO', 'percent', 50, null, null, 1, 1);
  perform pg_temp.owner();
  c1 := pg_temp.open('u1', array['PL2'], 10000, 'card', 'D5UNICO');
  perform pg_temp.expect(c1 ->> 'ok' = 'true', 'N12. El primero debía abrir con el cupón');
  c2 := pg_temp.open('u2', array['PL2'], 10000, 'card', 'D5UNICO');
  perform pg_temp.expect(c2 ->> 'reason' = 'coupon_invalid' and c2 ->> 'coupon_reason' = 'exhausted',
    'N12. El segundo debía ver el cupón agotado');
  -- Otro uso pagado entra por fuera (por ejemplo una compra pendiente que ya no contaba) y llena el tope
  insert into public.coupon_redemptions (coupon_id, checkout_id, user_id, discount_mxn)
    values (v, gen_random_uuid(), pg_temp.id('u3'), 100);
  perform pg_temp.expect(pg_temp.settle((c1 ->> 'checkout_id')::uuid, 10000, 'pi_d5_n12') ->> 'status' = 'paid',
    'N12. El pago con el cupón agotado debía contestar paid');
  perform pg_temp.expect((select over_limit from public.coupon_redemptions where checkout_id = (c1 ->> 'checkout_id')::uuid),
    'N12. El pago con el cupón agotado debía anotarse con over_limit');
end $$;
rollback;

-- ===================================================================== N13. El cupón apartado por una compra SPEI
-- La página de pago de una compra por SPEI vence en un día, pero la transferencia puede llegar después. Con la sesión
-- ligada y su vencimiento ya pasado, la compra sigue apartando el uso del cupón
begin;
do $$
declare
  c1 jsonb;
  c2 jsonb;
begin
  perform pg_temp.as_user('adm');
  perform public.admin_create_coupon('D5SPEI', 'percent', 50, null, null, 1, 1);
  perform pg_temp.owner();
  c1 := pg_temp.open('u1', array['PL2'], 10000, 'spei', 'D5SPEI');
  perform pg_temp.expect(c1 ->> 'ok' = 'true', 'N13. El primero debía abrir por SPEI con el cupón');
  perform public.attach_cart_session((c1 ->> 'checkout_id')::uuid, 'cs_test_d5_n13', now() - interval '1 hour');
  c2 := pg_temp.open('u2', array['PL2'], 10000, 'card', 'D5SPEI');
  perform pg_temp.expect(c2 ->> 'reason' = 'coupon_invalid' and c2 ->> 'coupon_reason' = 'exhausted',
    'N13. La compra SPEI pendiente debía seguir apartando el cupón aunque su página de pago ya venció');
end $$;
rollback;

-- ===================================================================== N14. Reembolso antes del aviso de pago
-- El aviso de pago falló y alguien reembolsó el cobro completo desde Stripe. La compra seguía pendiente y sin su
-- cobro guardado. El reembolso la cancela con sus hijas devueltas, y el aviso de pago que llega después no da acceso
-- ni gasta el cupón. Solo deja el incidente paid_after_close
begin;
do $$
declare
  c jsonb;
  v uuid;
  r jsonb;
begin
  perform pg_temp.as_user('adm');
  perform public.admin_create_coupon('D5N14', 'percent', 50, null, null, 1, 1);
  perform pg_temp.owner();
  c := pg_temp.open('u1', array['PL2'], 10000, 'card', 'D5N14');
  perform pg_temp.expect(c ->> 'ok' = 'true', 'N14. La compra debía abrir');
  v := (c ->> 'checkout_id')::uuid;
  perform public.attach_cart_session(v, 'cs_test_d5_n14', null);
  perform pg_temp.expect(public.course_checkout_of_intent('pi_d5_n14') is null,
    'N14. Una compra pendiente no debía encontrarse por su cobro');
  r := public.reverse_course_checkout(v, 'refund', 'evt_d5_n14_refund', '{"id": "evt_d5_n14_refund"}'::jsonb, 'pi_d5_n14');
  perform pg_temp.expect(r ->> 'status' = 'canceled', 'N14. El reembolso anticipado debía cancelar la compra');
  perform pg_temp.expect((select status from public.course_checkouts where id = v) = 'canceled'
      and (select bool_and(status = 'refunded') from public.orders where checkout_id = v),
    'N14. La compra debía quedar cancelada y sus hijas devueltas');
  r := pg_temp.settle(v, 10000, 'pi_d5_n14', 'evt_d5_n14_paid');
  perform pg_temp.expect(r ->> 'status' = 'closed', 'N14. El pago que llega después debía contestar closed');
  perform pg_temp.expect(
    not exists (select 1 from public.access_grants g
                where g.order_id in (select id from public.orders where checkout_id = v) and g.revoked_at is null)
      and not exists (select 1 from public.coupon_redemptions where checkout_id = v)
      and exists (select 1 from public.order_incidents i
                  where i.order_id in (select id from public.orders where checkout_id = v) and i.kind = 'paid_after_close'),
    'N14. El pago tardío no debía dar acceso ni gastar el cupón, y debía dejar el incidente');
  -- Con el uso ya libre, otro alumno puede usar el cupón
  c := pg_temp.open('u2', array['PL2'], 10000, 'card', 'D5N14');
  perform pg_temp.expect(c ->> 'ok' = 'true', 'N14. El cupón debía quedar libre tras el reembolso');
end $$;
rollback;

-- ===================================================================== N15. Cambiar el carrito con el cupón ya apartado
-- 20270201000001_replace_pending_checkout.sql. El alumno abre el pago con su cupón, regresa y cambia su carrito. El cupón
-- que apartó su propia compra no cuenta como usado, y al pagar la base dice cuál compra hay que cerrar primero
begin;
do $$
declare
  c jsonb;
  q jsonb;
  v1 uuid;
begin
  c := pg_temp.open('u1', array['PL1', 'PB2'], 36000, 'card', 'D5DIEZ');
  v1 := (c ->> 'checkout_id')::uuid;
  perform public.attach_cart_session(v1, 'cs_test_d5_n15', now() + interval '30 minutes');
  perform pg_temp.as_user('u1');
  -- El mismo carrito, y otro que no se parece en nada
  q := public.quote_course_cart(array[pg_temp.id('PL1'), pg_temp.id('PB2')], 'd5diez');
  perform pg_temp.expect(q ->> 'ok' = 'true' and (q ->> 'amount_cents')::bigint = 36000,
    'N15. Al regresar al mismo carrito el cupón debía seguir sirviendo, ' || q::text);
  q := public.quote_course_cart(array[pg_temp.id('PL2')], 'D5DIEZ');
  perform pg_temp.expect(q ->> 'ok' = 'true' and (q ->> 'amount_cents')::bigint = 18000,
    'N15. Con otro carrito el cupón debía seguir sirviendo, ' || q::text);
  perform pg_temp.owner();
  -- Otro carrito sin traslape pero con el mismo cupón. La que lo tiene apartado es la que estorba
  c := pg_temp.open('u1', array['PL2'], 18000, 'card', 'D5DIEZ');
  perform pg_temp.expect(c ->> 'reason' = 'pending_overlap' and (c -> 'blocking' ->> 'checkout_id')::uuid = v1,
    'N15. La compra que tiene apartado el cupón debía salir en blocking, ' || c::text);
  -- Sin ese cupón las dos compras conviven, porque son cursos distintos
  c := pg_temp.open('u1', array['PL2'], 20000);
  perform pg_temp.expect(c ->> 'ok' = 'true' and (select status from public.course_checkouts where id = v1) = 'pending',
    'N15. Sin el cupón la compra anterior no debía estorbar, ' || c::text);
  perform public.close_cart_for_session(v1, 'cs_test_d5_n15', 'canceled');
  c := pg_temp.open('u1', array['PL2'], 18000, 'card', 'D5DIEZ');
  perform pg_temp.expect(c ->> 'ok' = 'true' and c ->> 'existing' = 'false',
    'N15. Cerrada la anterior, el cupón debía servir en la compra nueva, ' || c::text);
  -- Ya usado de verdad, el cupón se rechaza como siempre
  perform pg_temp.settle((c ->> 'checkout_id')::uuid, 18000, 'pi_d5_n15');
  perform pg_temp.as_user('u1');
  q := public.quote_course_cart(array[pg_temp.id('PL1')], 'D5DIEZ');
  perform pg_temp.expect(q ->> 'coupon_reason' = 'user_limit', 'N15. Un cupón ya usado debía rechazarse, ' || q::text);
  perform pg_temp.owner();
end $$;
rollback;

select 'TODAS LAS PRUEBAS DEL CARRITO PASARON' as resultado;
