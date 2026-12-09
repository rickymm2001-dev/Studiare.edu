-- Pruebas del pago único de B1 (migración 20261214000001_course_checkout.sql). Corre sobre la misma base que las
-- demás, con usuarios y catálogo propios (prefijo b1). Los montos son datos de prueba de esta transacción, no
-- precios reales. Cada sección va en su propia transacción y la deshace
--   K1  abrir la orden. Rechazos, orden pendiente reutilizada, precio vigente, instructor como alumno
--   K2  ya tiene el acceso. Alcances, vencido, quitado y ventana de renovación
--   K3  ligar la sesión de Stripe y cerrar por la sesión correcta
--   K4  liquidar. Pagada con acceso, aviso repetido, otro aviso, segundo cobro
--   K5  monto o moneda distintos, orden cerrada, cobro de otra orden
--   K6  reembolso y contracargo antes y después del pago
--   K7  los enganches se llaman en cada aviso y no en uno repetido
--   K8  incidentes que solo se agregan y que el alumno no lee
--   K9  estado de la orden para el alumno, y buscar la orden de un cobro
--   K10 permisos de cada función por rol, y el trabajo completo con la llave de servicio
-- Cada bloque falla con un error si algo no cumple
\set ON_ERROR_STOP on

create or replace function pg_temp.id(k text) returns uuid language plpgsql immutable as $$
declare
  v text := '{
    "adm": "b1000000-0000-0000-0000-0000000000a1", "in1": "b1000000-0000-0000-0000-0000000000b1",
    "u1": "b1000000-0000-0000-0000-0000000000c1", "u2": "b1000000-0000-0000-0000-0000000000c2",
    "u3": "b1000000-0000-0000-0000-0000000000c3", "u4": "b1000000-0000-0000-0000-0000000000c4",
    "u5": "b1000000-0000-0000-0000-0000000000c5", "u6": "b1000000-0000-0000-0000-0000000000c6",
    "u7": "b1000000-0000-0000-0000-0000000000c7",
    "S1": "b1100000-0000-0000-0000-000000000001", "S2": "b1100000-0000-0000-0000-000000000002",
    "S3": "b1100000-0000-0000-0000-000000000003",
    "B1": "b1200000-0000-0000-0000-000000000001", "B2": "b1200000-0000-0000-0000-000000000002",
    "B3": "b1200000-0000-0000-0000-000000000003",
    "L1": "b1300000-0000-0000-0000-000000000001", "L2": "b1300000-0000-0000-0000-000000000002",
    "L3": "b1300000-0000-0000-0000-000000000003", "L4": "b1300000-0000-0000-0000-000000000004",
    "L5": "b1300000-0000-0000-0000-000000000005",
    "P1": "b1400000-0000-0000-0000-000000000001", "P2": "b1400000-0000-0000-0000-000000000002",
    "P3": "b1400000-0000-0000-0000-000000000003", "P4": "b1400000-0000-0000-0000-000000000004",
    "P6": "b1400000-0000-0000-0000-000000000006",
    "P7": "b1400000-0000-0000-0000-000000000007", "P8": "b1400000-0000-0000-0000-000000000008",
    "P9": "b1400000-0000-0000-0000-000000000009",
    "PR1": "b1500000-0000-0000-0000-000000000001", "PR1B": "b1500000-0000-0000-0000-00000000001b",
    "PR1C": "b1500000-0000-0000-0000-00000000001c",
    "PR2": "b1500000-0000-0000-0000-000000000002", "PR3": "b1500000-0000-0000-0000-000000000003",
    "PR4": "b1500000-0000-0000-0000-000000000004", "PR6": "b1500000-0000-0000-0000-000000000006",
    "PR7": "b1500000-0000-0000-0000-000000000007", "PR9": "b1500000-0000-0000-0000-000000000009",
    "O1": "b1600000-0000-0000-0000-000000000001", "O2": "b1600000-0000-0000-0000-000000000002",
    "NOPE": "b1ff0000-0000-0000-0000-000000000000"
  }';
begin
  if v::jsonb ->> k is null then raise exception 'Llave de prueba desconocida %', k; end if;
  return (v::jsonb ->> k)::uuid;
end $$;

create or replace function pg_temp.as_user(k text, sid text default null, aal text default 'aal2')
returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config(
    'request.jwt.claims',
    (jsonb_build_object('sub', pg_temp.id(k)::text, 'role', 'authenticated', 'aal', aal)
      || case when sid is null then '{}'::jsonb else jsonb_build_object('session_id', sid) end)::text,
    true
  );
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

-- Abre una orden de uno de los alumnos de prueba
create or replace function pg_temp.open(u text, p text, m text default 'card') returns jsonb
language sql as $$
  select public.open_course_order(pg_temp.id(u), pg_temp.id(p), m)
$$;

-- Liquida una orden como lo haría el aviso de Stripe. Con ev el aviso se registra y se puede repetir
create or replace function pg_temp.settle(
  o uuid, cents bigint, intent text, ev text default null, cur text default 'mxn', paid_ts timestamptz default null
) returns jsonb language sql as $$
  select public.settle_course_order(o, paid_ts, intent, cents, cur, ev,
    case when ev is null then null else jsonb_build_object('id', ev) end)
$$;

-- Cuántas filas devuelve una consulta de una sola cifra
create or replace function pg_temp.n(q text) returns bigint language plpgsql as $$
declare
  v bigint;
begin
  execute q into v;
  return v;
end $$;

-- ===================================================================== Preparación, como dueño de la base
insert into auth.users (id, email, raw_user_meta_data) values
  (pg_temp.id('adm'), 'b1-admin@x.mx', '{"alias":"B1 Admin"}'),
  (pg_temp.id('in1'), 'b1-instructor@x.mx', '{"alias":"B1 Instructor"}'),
  (pg_temp.id('u1'), 'b1-alumno1@x.mx', '{"alias":"B1 Alumno 1"}'),
  (pg_temp.id('u2'), 'b1-alumno2@x.mx', '{"alias":"B1 Alumno 2"}'),
  (pg_temp.id('u3'), 'b1-alumno3@x.mx', '{"alias":"B1 Alumno 3"}'),
  (pg_temp.id('u4'), 'b1-alumno4@x.mx', '{"alias":"B1 Alumno 4"}'),
  (pg_temp.id('u5'), 'b1-alumno5@x.mx', '{"alias":"B1 Alumno 5"}'),
  (pg_temp.id('u6'), 'b1-alumno6@x.mx', '{"alias":"B1 Alumno 6"}'),
  (pg_temp.id('u7'), 'b1-alumno7@x.mx', '{"alias":"B1 Alumno 7"}');
update public.user_roles set role = 'admin' where user_id = pg_temp.id('adm');
update public.user_roles set role = 'instructor' where user_id = pg_temp.id('in1');

insert into public.subjects (id, slug, title, instructor_id, status, position) values
  (pg_temp.id('S1'), 'b1-anatomia', 'B1 Anatomía', pg_temp.id('in1'), 'published', 1),
  (pg_temp.id('S2'), 'b1-bioquimica', 'B1 Bioquímica', pg_temp.id('in1'), 'published', 2),
  (pg_temp.id('S3'), 'b1-borrador', 'B1 Materia en borrador', pg_temp.id('in1'), 'draft', 3);
insert into public.blocks (id, subject_id, slug, title, status, position) values
  (pg_temp.id('B1'), pg_temp.id('S1'), 'torax', 'Tórax', 'published', 1),
  (pg_temp.id('B2'), pg_temp.id('S2'), 'lipidos', 'Lípidos', 'published', 1),
  (pg_temp.id('B3'), pg_temp.id('S1'), 'bloque-borrador', 'Bloque en borrador', 'draft', 2);
-- L1 y L2 publicadas, L3 en borrador, L4 publicada pero bajo un bloque en borrador, L5 de la otra materia
insert into public.lessons (id, block_id, title, status, position) values
  (pg_temp.id('L1'), pg_temp.id('B1'), 'Mediastino', 'published', 1),
  (pg_temp.id('L2'), pg_temp.id('B1'), 'Faringe', 'published', 2),
  (pg_temp.id('L3'), pg_temp.id('B1'), 'Clase en borrador', 'draft', 3),
  (pg_temp.id('L4'), pg_temp.id('B3'), 'Clase bajo bloque en borrador', 'published', 1),
  (pg_temp.id('L5'), pg_temp.id('B2'), 'Beta oxidación', 'published', 1);
-- P1 clase, P2 bloque, P3 materia, P4 clase con producto escondido, P6 clase en borrador, P7 clase bajo bloque
-- en borrador, P8 clase sin precio, P9 materia en borrador. El producto de un plan es único en la base y otras
-- pruebas ya pudieron crearlo, así que aquí solo se asegura que exista
insert into public.products (id, kind, lesson_id, block_id, subject_id, plan, access_months, visible) values
  (pg_temp.id('P1'), 'lesson', pg_temp.id('L1'), null, null, null, 12, true),
  (pg_temp.id('P2'), 'block', null, pg_temp.id('B1'), null, null, 12, true),
  (pg_temp.id('P3'), 'subject', null, null, pg_temp.id('S1'), null, 12, true),
  (pg_temp.id('P4'), 'lesson', pg_temp.id('L2'), null, null, null, 12, false),
  (pg_temp.id('P6'), 'lesson', pg_temp.id('L3'), null, null, null, 12, true),
  (pg_temp.id('P7'), 'lesson', pg_temp.id('L4'), null, null, null, 12, true),
  (pg_temp.id('P8'), 'lesson', pg_temp.id('L5'), null, null, null, 12, true),
  (pg_temp.id('P9'), 'subject', null, null, pg_temp.id('S3'), null, 12, true);
-- Cada precio en su propia sentencia para que valid_from sea distinto. El de P1 cambia: el vigente es PR1B (120).
-- PR1C empieza mañana y no cuenta todavía
insert into public.product_prices (id, product_id, amount_mxn, billing) values
  (pg_temp.id('PR1'), pg_temp.id('P1'), 100.00, 'one_time');
insert into public.product_prices (id, product_id, amount_mxn, billing) values
  (pg_temp.id('PR1B'), pg_temp.id('P1'), 120.00, 'one_time');
insert into public.product_prices (id, product_id, amount_mxn, billing, valid_from) values
  (pg_temp.id('PR1C'), pg_temp.id('P1'), 90.00, 'one_time', now() + interval '1 day');
insert into public.product_prices (id, product_id, amount_mxn, billing) values
  (pg_temp.id('PR2'), pg_temp.id('P2'), 400.00, 'one_time');
insert into public.product_prices (id, product_id, amount_mxn, billing) values
  (pg_temp.id('PR3'), pg_temp.id('P3'), 999.50, 'one_time');
insert into public.product_prices (id, product_id, amount_mxn, billing) values
  (pg_temp.id('PR4'), pg_temp.id('P4'), 50.00, 'one_time');
insert into public.product_prices (id, product_id, amount_mxn, billing) values
  (pg_temp.id('PR6'), pg_temp.id('P6'), 30.00, 'one_time');
insert into public.product_prices (id, product_id, amount_mxn, billing) values
  (pg_temp.id('PR7'), pg_temp.id('P7'), 30.00, 'one_time');
insert into public.product_prices (id, product_id, amount_mxn, billing) values
  (pg_temp.id('PR9'), pg_temp.id('P9'), 30.00, 'one_time');

insert into public.products (kind, plan, visible) values ('plan', 'plus', true)
  on conflict (plan) where plan is not null do nothing;

select pg_temp.expect(
  (select value from public.platform_settings where key = 'course_checkout') = '{"renewalWindowDays": 0}'::jsonb,
  'K0. La ventana de renovación debe quedar en 0 días por omisión');

-- ===================================================================== K1. Abrir la orden
begin;
do $$
declare
  r jsonb;
  o uuid;
  ord public.orders%rowtype;
begin
  -- Orden nueva con el precio vigente, no con el que empieza mañana ni con el viejo
  r := pg_temp.open('u1', 'P1', 'card');
  perform pg_temp.expect(
    r ->> 'ok' = 'true' and r ->> 'existing' = 'false' and r ->> 'method' = 'card'
    and (r ->> 'amount_cents')::bigint = 12000 and r ->> 'title' = 'Mediastino'
    and r -> 'checkout_session_id' = 'null'::jsonb,
    'K1. La orden nueva debía salir con el precio vigente, su título y sin sesión');
  o := (r ->> 'order_id')::uuid;
  select * into ord from public.orders where id = o;
  perform pg_temp.expect(
    ord.status = 'pending' and ord.user_id = pg_temp.id('u1') and ord.product_id = pg_temp.id('P1')
    and ord.price_id = pg_temp.id('PR1B') and ord.list_price_mxn = 120 and ord.charged_mxn = 120
    and ord.credits_applied_mxn = 0 and ord.method = 'card' and ord.access_months = 12
    and ord.provider = 'stripe' and ord.checkout_session_id is null and ord.paid_at is null,
    'K1. La orden debía quedar pendiente con precio de lista igual al cobrado y sin créditos');

  -- Los centavos son exactos
  r := pg_temp.open('u2', 'P3', 'oxxo');
  perform pg_temp.expect((r ->> 'amount_cents')::bigint = 99950 and r ->> 'method' = 'oxxo',
    'K1. 999.50 pesos debían salir como 99950 centavos');

  -- La misma orden pendiente se reutiliza. Sin sesión, el método pedido se le pone
  r := pg_temp.open('u1', 'P1', 'oxxo');
  perform pg_temp.expect(
    r ->> 'existing' = 'true' and (r ->> 'order_id')::uuid = o and r ->> 'method' = 'oxxo'
    and r -> 'checkout_session_id' = 'null'::jsonb,
    'K1. Una orden pendiente sin sesión debía reutilizarse con el método nuevo');
  perform pg_temp.expect(
    pg_temp.n('select count(*) from public.orders where user_id = ''' || pg_temp.id('u1')::text
      || ''' and product_id = ''' || pg_temp.id('P1')::text || ''' and status = ''pending''') = 1,
    'K1. Solo debía haber una orden pendiente por alumno y producto');

  -- Con sesión, el método y la sesión se quedan como están
  perform pg_temp.expect(public.attach_checkout_session(o, 'cs_test_b1_k1', now() + interval '30 minutes'),
    'K1. Debía poder ligarse la sesión');
  r := pg_temp.open('u1', 'P1', 'spei');
  perform pg_temp.expect(
    r ->> 'existing' = 'true' and (r ->> 'order_id')::uuid = o and r ->> 'method' = 'oxxo'
    and r ->> 'checkout_session_id' = 'cs_test_b1_k1' and r ->> 'expires_at' is not null,
    'K1. Una orden con sesión debía devolverse tal cual para que la función lea Stripe');

  -- Cerrada la pendiente, la siguiente compra abre otra orden
  perform pg_temp.expect(public.close_pending_order(o, 'canceled'), 'K1. Debía cerrarse la orden pendiente');
  r := pg_temp.open('u1', 'P1', 'card');
  perform pg_temp.expect(r ->> 'existing' = 'false' and (r ->> 'order_id')::uuid <> o,
    'K1. Cerrada la pendiente debía abrirse una orden nueva');
end $$;
rollback;

-- Una orden pendiente sin sesión toma el precio nuevo. Una con sesión conserva el suyo
begin;
do $$
declare
  r jsonb;
  o uuid;
begin
  o := (pg_temp.open('u1', 'P1') ->> 'order_id')::uuid;
  insert into public.product_prices (product_id, amount_mxn, billing) values (pg_temp.id('P1'), 150.00, 'one_time');
  r := pg_temp.open('u1', 'P1');
  perform pg_temp.expect(
    r ->> 'existing' = 'false' and (r ->> 'order_id')::uuid <> o and (r ->> 'amount_cents')::bigint = 15000
    and (select status from public.orders where id = o) = 'canceled',
    'K1. Una orden sin sesión debía cerrarse como cancelada y abrirse otra con el precio nuevo');
  perform pg_temp.expect(
    pg_temp.n('select count(*) from public.orders where user_id = ''' || pg_temp.id('u1')::text
      || ''' and status = ''pending''') = 1,
    'K1. Debía quedar una sola orden pendiente');
end $$;
rollback;
begin;
do $$
declare
  r jsonb;
  o uuid;
begin
  o := (pg_temp.open('u1', 'P1') ->> 'order_id')::uuid;
  perform public.attach_checkout_session(o, 'cs_test_b1_k1p', now() + interval '30 minutes');
  insert into public.product_prices (product_id, amount_mxn, billing) values (pg_temp.id('P1'), 150.00, 'one_time');
  r := pg_temp.open('u1', 'P1');
  perform pg_temp.expect(
    r ->> 'existing' = 'true' and (r ->> 'order_id')::uuid = o and (r ->> 'amount_cents')::bigint = 12000
    and (select status from public.orders where id = o) = 'pending',
    'K1. Una orden con sesión debía conservar su precio, la cierra solo Stripe');
end $$;
rollback;

-- Una orden pendiente con sesión que cubre a otra, o que otra cubre, no deja abrir la segunda
begin;
do $$
declare
  r jsonb;
begin
  r := pg_temp.open('u1', 'P3');
  perform pg_temp.expect(r ->> 'ok' = 'true', 'K1. La materia debía abrirse');
  perform pg_temp.expect(
    public.attach_checkout_session((r ->> 'order_id')::uuid, 'cs_test_b1_ov1', now() + interval '1 day'),
    'K1. Debía ligarse la sesión de la materia');
  perform pg_temp.expect(
    pg_temp.open('u1', 'P1') = '{"ok": false, "reason": "pending_overlap"}'::jsonb
    and pg_temp.open('u1', 'P2') = '{"ok": false, "reason": "pending_overlap"}'::jsonb,
    'K1. Una clase o un bloque de una materia pendiente debía dar pending_overlap');
  perform pg_temp.expect(pg_temp.open('u1', 'P3') ->> 'existing' = 'true',
    'K1. La misma materia debía seguir reutilizando su orden');
  r := pg_temp.open('u2', 'P1');
  perform pg_temp.expect(r ->> 'ok' = 'true', 'K1. Otro alumno no debía verse afectado');
  perform pg_temp.expect(
    public.attach_checkout_session((r ->> 'order_id')::uuid, 'cs_test_b1_ov2', now() + interval '1 day'),
    'K1. Debía ligarse la sesión de la clase');
  perform pg_temp.expect(pg_temp.open('u2', 'P2') ->> 'reason' = 'pending_overlap'
    and pg_temp.open('u2', 'P3') ->> 'reason' = 'pending_overlap',
    'K1. Una clase pendiente debía chocar con su bloque y con su materia');
end $$;
rollback;

-- Una orden pendiente SIN sesión no tiene nada en Stripe. No estorba, se cierra como cancelada
begin;
do $$
declare
  r jsonb;
  o uuid;
begin
  o := (pg_temp.open('u1', 'P3') ->> 'order_id')::uuid;
  r := pg_temp.open('u1', 'P1');
  perform pg_temp.expect(
    r ->> 'ok' = 'true' and r ->> 'existing' = 'false'
    and (select status from public.orders where id = o) = 'canceled',
    'K1. Una materia pendiente sin sesión debía cerrarse y dejar comprar la clase');
  perform pg_temp.expect(
    pg_temp.n('select count(*) from public.orders where user_id = ''' || pg_temp.id('u1')::text
      || ''' and status = ''pending''') = 1,
    'K1. Debía quedar una sola orden pendiente después de cerrar la que no tenía sesión');
end $$;
rollback;

-- Rechazos
begin;
do $$
begin
  perform pg_temp.expect(pg_temp.open('u1', 'P4') = '{"ok": false, "reason": "unavailable"}'::jsonb,
    'K1. Un producto escondido debía salir como unavailable');
  perform pg_temp.expect(
    public.open_course_order(pg_temp.id('u1'), (select id from public.products where plan = 'plus'), 'card')
      = '{"ok": false, "reason": "unavailable"}'::jsonb,
    'K1. Un plan no se compra con un solo pago');
  perform pg_temp.expect(pg_temp.open('u1', 'P6') = '{"ok": false, "reason": "unavailable"}'::jsonb,
    'K1. Una clase en borrador debía salir como unavailable');
  perform pg_temp.expect(pg_temp.open('u1', 'P7') = '{"ok": false, "reason": "unavailable"}'::jsonb,
    'K1. Una clase bajo un bloque en borrador debía salir como unavailable');
  perform pg_temp.expect(pg_temp.open('u1', 'P9') = '{"ok": false, "reason": "unavailable"}'::jsonb,
    'K1. Una materia en borrador debía salir como unavailable');
  perform pg_temp.expect(pg_temp.open('u1', 'NOPE') = '{"ok": false, "reason": "unavailable"}'::jsonb,
    'K1. Un producto que no existe debía salir como unavailable');
  perform pg_temp.expect(pg_temp.open('u1', 'P8') = '{"ok": false, "reason": "no_price"}'::jsonb,
    'K1. Un producto sin precio de un solo pago debía salir como no_price');
  perform pg_temp.expect(pg_temp.n('select count(*) from public.orders where user_id = '''
    || pg_temp.id('u1')::text || '''') = 0, 'K1. Un rechazo no debía dejar una orden');
  -- Datos que no valen
  perform pg_temp.expect(
    pg_temp.state($q$select pg_temp.open('u1', 'P1', 'paypal')$q$) = '22023'
    and pg_temp.state($q$select public.open_course_order(null, pg_temp.id('P1'), 'card')$q$) = '22023'
    and pg_temp.state($q$select public.open_course_order(pg_temp.id('u1'), null, 'card')$q$) = '22023'
    and pg_temp.state($q$select public.open_course_order(pg_temp.id('NOPE'), pg_temp.id('P1'), 'card')$q$) = '22023'
    and pg_temp.state($q$select public.open_course_order(pg_temp.id('u1'), pg_temp.id('P1'), null)$q$) = '22023',
    'K1. Datos que no valen debían lanzar 22023');
  -- Un instructor compra como alumno
  perform pg_temp.expect(pg_temp.open('in1', 'P1') ->> 'ok' = 'true',
    'K1. Un instructor debía poder comprar como alumno');
end $$;
rollback;

-- ===================================================================== K2. Ya tiene el acceso
begin;
do $$
declare
  far timestamptz := now() + interval '200 days';
  g uuid;
begin
  -- u2 tiene la materia 1, u3 solo la clase 1, u4 el bloque 1, u5 todos los cursos, u6 las herramientas
  perform public.grant_access(pg_temp.id('u2'), 'subject', pg_temp.id('S1'), now(), far, 'migration');
  perform public.grant_access(pg_temp.id('u3'), 'lesson', pg_temp.id('L1'), now(), far, 'migration');
  perform public.grant_access(pg_temp.id('u4'), 'block', pg_temp.id('B1'), now(), far, 'migration');
  perform public.grant_access(pg_temp.id('u5'), 'all_courses', null, now(), far, 'migration');
  perform public.grant_access(pg_temp.id('u6'), 'tools', null, now(), far, 'migration');

  -- La materia cubre la clase, el bloque y la materia
  perform pg_temp.expect(
    pg_temp.open('u2', 'P1') ->> 'reason' = 'already_owned' and pg_temp.open('u2', 'P2') ->> 'reason' = 'already_owned'
    and pg_temp.open('u2', 'P3') ->> 'reason' = 'already_owned',
    'K2. Una materia debía cubrir su clase, su bloque y ella misma');
  -- La clase solo cubre la clase
  perform pg_temp.expect(
    pg_temp.open('u3', 'P1') ->> 'reason' = 'already_owned' and pg_temp.open('u3', 'P2') ->> 'ok' = 'true'
    and pg_temp.open('u3', 'P3') ->> 'reason' is distinct from 'already_owned',
    'K2. Una clase no debía cubrir su bloque ni su materia');
  -- El bloque cubre la clase y el bloque, no la materia
  perform pg_temp.expect(
    pg_temp.open('u4', 'P1') ->> 'reason' = 'already_owned' and pg_temp.open('u4', 'P2') ->> 'reason' = 'already_owned'
    and pg_temp.open('u4', 'P3') ->> 'ok' = 'true',
    'K2. Un bloque debía cubrir su clase y a sí mismo, no su materia');
  -- Todos los cursos cubre todo
  perform pg_temp.expect(
    pg_temp.open('u5', 'P1') ->> 'reason' = 'already_owned' and pg_temp.open('u5', 'P3') ->> 'reason' = 'already_owned',
    'K2. Todos los cursos debía cubrir cualquier producto');
  -- Las herramientas no son un curso
  perform pg_temp.expect(pg_temp.open('u6', 'P1') ->> 'ok' = 'true',
    'K2. Las herramientas no debían cubrir una clase');

  -- Un acceso vencido o quitado no cuenta
  perform public.grant_access(pg_temp.id('u7'), 'subject', pg_temp.id('S1'), now() - interval '400 days',
    now() - interval '35 days', 'migration');
  perform pg_temp.expect(pg_temp.open('u7', 'P1') ->> 'ok' = 'true', 'K2. Un acceso vencido no debía impedir la compra');
  perform pg_temp.expect(public.close_pending_order((pg_temp.open('u7', 'P1') ->> 'order_id')::uuid, 'canceled'),
    'K2. Debía cerrarse la orden de prueba');
  g := public.grant_access(pg_temp.id('u7'), 'subject', pg_temp.id('S1'), now(), far, 'migration');
  perform pg_temp.expect(pg_temp.open('u7', 'P1') ->> 'reason' = 'already_owned', 'K2. Un acceso vivo debía impedir la compra');
  perform pg_temp.expect(public.revoke_access(g, 'admin', null), 'K2. Debía quitarse el acceso de prueba');
  perform pg_temp.expect(pg_temp.open('u7', 'P1') ->> 'ok' = 'true', 'K2. Un acceso quitado no debía impedir la compra');
end $$;
rollback;

-- La ventana de renovación anticipada, de platform_settings
begin;
do $$
declare
  g1 uuid;
begin
  update public.platform_settings set value = '{"renewalWindowDays": 30}'::jsonb where key = 'course_checkout';
  -- Faltan 10 días. Dentro de la ventana de 30, se puede renovar
  g1 := public.grant_access(pg_temp.id('u2'), 'subject', pg_temp.id('S1'), now(), now() + interval '10 days', 'migration');
  perform pg_temp.expect(pg_temp.open('u2', 'P3') ->> 'ok' = 'true',
    'K2. Faltando menos días que la ventana debía dejar renovar');
  perform pg_temp.expect(public.revoke_access(g1, 'admin', null), 'K2. Debía quitarse el acceso de prueba');
  -- Faltan 60 días. Fuera de la ventana no
  perform public.grant_access(pg_temp.id('u3'), 'subject', pg_temp.id('S1'), now(), now() + interval '60 days', 'migration');
  perform pg_temp.expect(pg_temp.open('u3', 'P3') ->> 'reason' = 'already_owned',
    'K2. Faltando más días que la ventana no debía dejar renovar');
  -- Un valor que no es número no rompe la compra, cuenta como 0
  update public.platform_settings set value = '{"renewalWindowDays": "mucho"}'::jsonb where key = 'course_checkout';
  perform pg_temp.expect(pg_temp.open('u4', 'P1') ->> 'ok' = 'true', 'K2. Una ventana ilegible debía contar como 0 días');
end $$;
rollback;

-- ===================================================================== K3. Ligar la sesión y cerrar por la sesión correcta
begin;
do $$
declare
  o uuid;
  o2 uuid;
begin
  o := (pg_temp.open('u1', 'P1') ->> 'order_id')::uuid;
  perform pg_temp.expect(
    pg_temp.state($q$select public.attach_checkout_session(pg_temp.id('O2'), 'cs_test_b1_x', null)$q$) = '22023'
    and pg_temp.state(format('select public.attach_checkout_session(%L, %L, null)', o, 'no_es_sesion')) = '22023'
    and pg_temp.state(format('select public.attach_checkout_session(%L, null, null)', o)) = '22023',
    'K3. Una orden que no existe o una sesión que no vale debían lanzar 22023');
  perform pg_temp.expect(public.attach_checkout_session(o, 'cs_test_b1_a', now() + interval '1 hour'), 'K3. Debía ligarse');
  -- La misma sesión actualiza el vencimiento. Con null deja el que hay
  perform pg_temp.expect(public.attach_checkout_session(o, 'cs_test_b1_a', now() + interval '3 days'), 'K3. Debía actualizarse');
  perform pg_temp.expect((select expires_at from public.orders where id = o) > now() + interval '2 days',
    'K3. El vencimiento debía actualizarse con la misma sesión');
  perform pg_temp.expect(public.attach_checkout_session(o, 'cs_test_b1_a', null), 'K3. Debía aceptar un vencimiento nulo');
  perform pg_temp.expect((select expires_at from public.orders where id = o) > now() + interval '2 days',
    'K3. Un vencimiento nulo debía dejar el que había');
  -- Otra sesión no reemplaza a la ligada
  perform pg_temp.expect(not public.attach_checkout_session(o, 'cs_test_b1_b', null), 'K3. No debía cambiar de sesión');
  perform pg_temp.expect((select checkout_session_id from public.orders where id = o) = 'cs_test_b1_a', 'K3. La sesión debía seguir igual');
  -- Una sesión es de una sola orden
  o2 := (pg_temp.open('u2', 'P2') ->> 'order_id')::uuid;
  perform pg_temp.expect(pg_temp.state(format('select public.attach_checkout_session(%L, %L, null)', o2, 'cs_test_b1_a')) = '23505',
    'K3. Una sesión de otra orden debía chocar con la llave única');

  -- Cerrar por la sesión. Un aviso de otra sesión no cierra
  perform pg_temp.expect(not public.close_course_order_for_session(o, 'cs_test_b1_vieja', 'expired'),
    'K3. El aviso de una sesión vieja no debía cerrar la orden');
  perform pg_temp.expect((select status from public.orders where id = o) = 'pending', 'K3. La orden debía seguir pendiente');
  perform pg_temp.expect(public.close_course_order_for_session(o, 'cs_test_b1_a', 'expired'), 'K3. El aviso de su sesión debía cerrarla');
  perform pg_temp.expect((select status from public.orders where id = o) = 'expired', 'K3. La orden debía quedar vencida');
  perform pg_temp.expect(not public.close_course_order_for_session(o, 'cs_test_b1_a', 'expired'),
    'K3. Cerrar dos veces no debía hacer nada la segunda');
  -- Sin sesión ligada, el aviso de cualquier sesión cierra
  perform pg_temp.expect(public.close_course_order_for_session(o2, 'cs_test_b1_z', 'failed') is not null,
    'K3. Debía contestar');
  perform pg_temp.expect(
    pg_temp.state(format('select public.close_course_order_for_session(%L, %L, %L)', o2, 'cs_test_b1_z', 'refunded')) = '22023'
    and pg_temp.state($q$select public.close_course_order_for_session(pg_temp.id('NOPE'), 'cs_x', 'expired')$q$) = '22023',
    'K3. Un estado que no es de cierre o una orden que no existe debían lanzar 22023');
end $$;
rollback;

-- ===================================================================== K4. Liquidar
begin;
do $$
declare
  o uuid;
  r jsonb;
  g public.access_grants%rowtype;
  p public.payments%rowtype;
  paid timestamptz := now() - interval '1 hour';
begin
  o := (pg_temp.open('u1', 'P1', 'card') ->> 'order_id')::uuid;
  perform public.attach_checkout_session(o, 'cs_test_b1_k4', now() + interval '30 minutes');
  r := pg_temp.settle(o, 12000, 'pi_b1_k4', 'evt_b1_k4', 'mxn', paid);
  perform pg_temp.expect(r ->> 'status' = 'paid' and r ->> 'grant_state' = 'granted',
    'K4. El pago debía dejar la orden pagada y el acceso otorgado');
  perform pg_temp.expect(
    (select status = 'paid' and payment_intent_id = 'pi_b1_k4' and paid_at = paid from public.orders where id = o),
    'K4. La orden debía quedar pagada con su cobro y su fecha');
  select * into g from public.access_grants where order_id = o;
  perform pg_temp.expect(
    g.scope = 'lesson' and g.lesson_id = pg_temp.id('L1') and g.source = 'purchase' and g.user_id = pg_temp.id('u1')
    and g.starts_at = paid and g.ends_at = paid + interval '12 months' and g.revoked_at is null,
    'K4. El acceso debía ser de la clase, desde el pago y por los meses de la orden');
  perform pg_temp.expect(public.has_access(pg_temp.id('u1'), pg_temp.id('L1')), 'K4. El alumno debía tener acceso a la clase');
  select * into p from public.payments where order_id = o;
  perform pg_temp.expect(
    p.purpose = 'course' and p.status = 'paid' and p.amount_mxn = 120 and p.method = 'card'
    and p.provider = 'stripe' and p.provider_payment_id = 'pi_b1_k4' and p.payment_intent_id = 'pi_b1_k4'
    and p.user_id = pg_temp.id('u1') and p.paid_at = paid,
    'K4. El cobro debía quedar en payments como compra de curso, ligado a la orden');
  perform pg_temp.expect(
    (select result = 'paid' and processed_at is not null from public.payment_webhook_events
      where provider = 'stripe' and event_id = 'evt_b1_k4'),
    'K4. El aviso debía quedar registrado con su resultado');

  -- El mismo aviso repetido no hace nada
  r := pg_temp.settle(o, 12000, 'pi_b1_k4', 'evt_b1_k4', 'mxn', paid);
  perform pg_temp.expect(r ->> 'status' = 'duplicate', 'K4. Un aviso repetido debía contestar duplicate');
  -- Otro aviso del mismo pago (el de pago asíncrono) vuelve a asegurar el acceso sin duplicar
  r := pg_temp.settle(o, 12000, 'pi_b1_k4', 'evt_b1_k4b', 'mxn', paid);
  perform pg_temp.expect(r ->> 'status' = 'already_paid' and r ->> 'grant_state' = 'existing',
    'K4. Otro aviso del mismo pago debía contestar already_paid con el acceso existente');
  r := pg_temp.settle(o, 12000, 'pi_b1_k4', null, 'mxn', paid);
  perform pg_temp.expect(r ->> 'status' = 'already_paid', 'K4. Un aviso sin id también debía ser seguro');
  perform pg_temp.expect(
    pg_temp.n('select count(*) from public.access_grants where order_id = ''' || o::text || '''') = 1
    and pg_temp.n('select count(*) from public.payments where order_id = ''' || o::text || '''') = 1
    and pg_temp.n('select count(*) from public.order_incidents where order_id = ''' || o::text || '''') = 0,
    'K4. Los avisos repetidos no debían duplicar el acceso ni el cobro ni dejar incidentes');

  -- Un segundo cobro distinto para la misma orden es dinero de más. Queda un incidente y nada se duplica
  r := pg_temp.settle(o, 12000, 'pi_b1_k4_otro', 'evt_b1_k4c', 'mxn', paid);
  perform pg_temp.expect(r ->> 'status' = 'already_paid', 'K4. El segundo cobro debía contestar already_paid');
  perform pg_temp.expect(
    pg_temp.n('select count(*) from public.order_incidents where kind = ''duplicate_payment'' and order_id = '''
      || o::text || '''') = 1
    and pg_temp.n('select count(*) from public.payments where order_id = ''' || o::text || '''') = 1
    and (select payment_intent_id from public.orders where id = o) = 'pi_b1_k4',
    'K4. El segundo cobro debía dejar un incidente y no cambiar el cobro de la orden');

  -- Sin fecha de pago se usa la hora del aviso
  o := (pg_temp.open('u2', 'P2', 'oxxo') ->> 'order_id')::uuid;
  r := pg_temp.settle(o, 40000, 'pi_b1_k4_2', 'evt_b1_k4_2');
  perform pg_temp.expect(
    r ->> 'status' = 'paid' and (select paid_at from public.orders where id = o) between now() - interval '1 minute' and now() + interval '1 minute',
    'K4. Sin fecha el pago debía contar desde ahora');
  perform pg_temp.expect(
    (select scope = 'block' and block_id = pg_temp.id('B1') from public.access_grants where order_id = o)
    and public.has_access(pg_temp.id('u2'), pg_temp.id('L2')),
    'K4. La compra de un bloque debía dar acceso a sus clases');
  -- Una orden que no existe lanza 22023
  perform pg_temp.expect(pg_temp.state($q$select pg_temp.settle(pg_temp.id('NOPE'), 100, 'pi_x', 'evt_b1_nope')$q$) = '22023',
    'K4. Liquidar una orden que no existe debía lanzar 22023');
  perform pg_temp.expect(
    (select count(*) from public.payment_webhook_events where event_id = 'evt_b1_nope') = 0,
    'K4. El aviso de una orden que no existe no debía quedar registrado, para poder reintentarse');
end $$;
rollback;

-- ===================================================================== K5. Lo que no cuadra
begin;
do $$
declare
  o uuid;
  r jsonb;
begin
  -- Monto distinto
  o := (pg_temp.open('u1', 'P1') ->> 'order_id')::uuid;
  r := pg_temp.settle(o, 11999, 'pi_b1_k5', 'evt_b1_k5a');
  perform pg_temp.expect(r ->> 'status' = 'amount_mismatch', 'K5. Un monto distinto debía contestar amount_mismatch');
  r := pg_temp.settle(o, 12000, 'pi_b1_k5', 'evt_b1_k5b', 'usd');
  perform pg_temp.expect(r ->> 'status' = 'amount_mismatch', 'K5. Una moneda distinta debía contestar amount_mismatch');
  r := public.settle_course_order(o, null, 'pi_b1_k5', null, 'mxn', 'evt_b1_k5c', '{}'::jsonb);
  perform pg_temp.expect(r ->> 'status' = 'amount_mismatch', 'K5. Un monto desconocido debía contestar amount_mismatch');
  perform pg_temp.expect(
    (select status = 'pending' and payment_intent_id is null from public.orders where id = o)
    and pg_temp.n('select count(*) from public.access_grants where order_id = ''' || o::text || '''') = 0
    and pg_temp.n('select count(*) from public.payments where order_id = ''' || o::text || '''') = 0
    and pg_temp.n('select count(*) from public.order_incidents where kind = ''amount_mismatch'' and order_id = '''
      || o::text || '''') = 3,
    'K5. Un monto distinto no debía pagar ni dar acceso, y debía dejar un incidente por aviso');
  perform pg_temp.expect(
    (select detail ->> 'expected_cents' = '12000' and detail ->> 'received_cents' = '11999'
       and detail ->> 'event_id' = 'evt_b1_k5a'
     from public.order_incidents where order_id = o and detail ->> 'event_id' = 'evt_b1_k5a'),
    'K5. El incidente debía traer lo esperado, lo recibido y el aviso');
  -- El mismo aviso repetido no deja otro incidente
  r := pg_temp.settle(o, 11999, 'pi_b1_k5', 'evt_b1_k5a');
  perform pg_temp.expect(r ->> 'status' = 'duplicate'
    and pg_temp.n('select count(*) from public.order_incidents where order_id = ''' || o::text || '''') = 3,
    'K5. Un aviso repetido no debía dejar otro incidente');
  -- El cobro bueno después sí paga
  r := pg_temp.settle(o, 12000, 'pi_b1_k5', 'evt_b1_k5d');
  perform pg_temp.expect(r ->> 'status' = 'paid' and r ->> 'grant_state' = 'granted', 'K5. El cobro correcto debía pagar la orden');
end $$;
rollback;

-- Orden cerrada
begin;
do $$
declare
  o uuid;
  r jsonb;
begin
  o := (pg_temp.open('u1', 'P1') ->> 'order_id')::uuid;
  perform pg_temp.expect(public.close_pending_order(o, 'expired'), 'K5. Debía cerrarse');
  r := pg_temp.settle(o, 12000, 'pi_b1_k5c', 'evt_b1_k5c1');
  perform pg_temp.expect(r ->> 'status' = 'closed', 'K5. El dinero que entra a una orden cerrada debía contestar closed');
  perform pg_temp.expect(
    (select status from public.orders where id = o) = 'expired'
    and pg_temp.n('select count(*) from public.access_grants where order_id = ''' || o::text || '''') = 0
    and pg_temp.n('select count(*) from public.payments where order_id = ''' || o::text || '''') = 0
    and (select detail ->> 'order_status' = 'expired' and detail ->> 'payment_intent' = 'pi_b1_k5c'
         from public.order_incidents where kind = 'paid_after_close' and order_id = o),
    'K5. Una orden cerrada no se revive, no da acceso y deja el incidente paid_after_close');
  -- Una fallida o cancelada igual
  o := (pg_temp.open('u1', 'P1') ->> 'order_id')::uuid;
  perform public.close_pending_order(o, 'failed');
  perform pg_temp.expect(pg_temp.settle(o, 12000, 'pi_b1_k5d', 'evt_b1_k5c2') ->> 'status' = 'closed', 'K5. Una fallida tampoco se revive');
end $$;
rollback;

-- Un cobro de Stripe es de una sola orden
begin;
do $$
declare
  o1 uuid;
  o2 uuid;
  r jsonb;
begin
  o1 := (pg_temp.open('u1', 'P1') ->> 'order_id')::uuid;
  o2 := (pg_temp.open('u2', 'P2') ->> 'order_id')::uuid;
  perform pg_temp.expect(pg_temp.settle(o1, 12000, 'pi_b1_k5e', 'evt_b1_k5e1') ->> 'status' = 'paid', 'K5. La primera debía pagarse');
  r := pg_temp.settle(o2, 40000, 'pi_b1_k5e', 'evt_b1_k5e2');
  perform pg_temp.expect(r ->> 'status' = 'intent_conflict', 'K5. El mismo cobro en otra orden debía contestar intent_conflict');
  perform pg_temp.expect(
    (select status from public.orders where id = o2) = 'pending'
    and pg_temp.n('select count(*) from public.access_grants where order_id = ''' || o2::text || '''') = 0
    and pg_temp.n('select count(*) from public.order_incidents where kind = ''intent_conflict'' and order_id = '''
      || o2::text || '''') = 1,
    'K5. La orden con el cobro ajeno debía seguir pendiente y dejar un incidente');
end $$;
rollback;

-- ===================================================================== K6. Reembolso y contracargo
begin;
do $$
declare
  o uuid;
  g uuid;
  r jsonb;
begin
  -- Reembolso después del pago
  o := (pg_temp.open('u1', 'P1') ->> 'order_id')::uuid;
  perform pg_temp.settle(o, 12000, 'pi_b1_k6a', 'evt_b1_k6a');
  perform pg_temp.expect(public.has_access(pg_temp.id('u1'), pg_temp.id('L1')), 'K6. Antes del reembolso debía haber acceso');
  r := public.reverse_course_order(o, 'refund', 'evt_b1_k6a_r', '{"id":"evt_b1_k6a_r"}'::jsonb);
  perform pg_temp.expect(r ->> 'status' = 'refunded' and (r ->> 'revoked')::int = 1, 'K6. El reembolso debía quitar el acceso y dejar la orden refunded');
  perform pg_temp.expect(
    not public.has_access(pg_temp.id('u1'), pg_temp.id('L1'))
    and (select revoke_reason = 'refund' and revoked_at is not null from public.access_grants where order_id = o)
    and (select status = 'refunded' and refunded_at is not null from public.payments where order_id = o),
    'K6. El acceso debía quedar quitado por reembolso y el cobro marcado como devuelto');
  perform pg_temp.expect(public.reverse_course_order(o, 'refund', 'evt_b1_k6a_r', '{}'::jsonb) ->> 'status' = 'duplicate',
    'K6. El mismo aviso de reembolso repetido debía contestar duplicate');
  r := public.reverse_course_order(o, 'refund', 'evt_b1_k6a_r2', '{}'::jsonb);
  perform pg_temp.expect(r ->> 'status' = 'refunded' and (r ->> 'revoked')::int = 0,
    'K6. Otro aviso de reembolso no debía quitar nada más');
  -- Un aviso de pago tardío no revive la orden
  r := pg_temp.settle(o, 12000, 'pi_b1_k6a', 'evt_b1_k6a_late');
  perform pg_temp.expect(r ->> 'status' = 'refunded' and not public.has_access(pg_temp.id('u1'), pg_temp.id('L1')),
    'K6. Un pago tardío después de un reembolso no debía revivir el acceso');
  -- Y se puede volver a comprar
  r := pg_temp.open('u1', 'P1');
  perform pg_temp.expect(r ->> 'ok' = 'true' and r ->> 'existing' = 'false' and (r ->> 'order_id')::uuid <> o,
    'K6. Reembolsada la compra, debía poder comprarse de nuevo');
end $$;
rollback;

begin;
do $$
declare
  o uuid;
  r jsonb;
begin
  -- Contracargo después del pago
  o := (pg_temp.open('u1', 'P1') ->> 'order_id')::uuid;
  perform pg_temp.settle(o, 12000, 'pi_b1_k6b', 'evt_b1_k6b');
  r := public.reverse_course_order(o, 'chargeback', 'evt_b1_k6b_d', '{}'::jsonb);
  perform pg_temp.expect(r ->> 'status' = 'disputed' and (r ->> 'revoked')::int = 1, 'K6. El contracargo debía quitar el acceso y dejar la orden disputed');
  perform pg_temp.expect(
    (select revoke_reason = 'chargeback' from public.access_grants where order_id = o)
    and (select status = 'refunded' from public.payments where order_id = o)
    and pg_temp.settle(o, 12000, 'pi_b1_k6b', 'evt_b1_k6b_late') ->> 'status' = 'disputed',
    'K6. El contracargo debía quedar como motivo y un pago tardío no debía revivir la orden');
end $$;
rollback;

begin;
do $$
declare
  o uuid;
  r jsonb;
begin
  -- Reembolso antes del pago. La orden queda sin poder pagarse
  o := (pg_temp.open('u1', 'P1') ->> 'order_id')::uuid;
  r := public.reverse_course_order(o, 'refund', 'evt_b1_k6c_r', '{}'::jsonb);
  perform pg_temp.expect(r ->> 'status' = 'refunded' and (r ->> 'revoked')::int = 0, 'K6. Un reembolso antes del pago debía dejar la orden refunded');
  r := pg_temp.settle(o, 12000, 'pi_b1_k6c', 'evt_b1_k6c');
  perform pg_temp.expect(
    r ->> 'status' = 'refunded' and not public.has_access(pg_temp.id('u1'), pg_temp.id('L1'))
    and pg_temp.n('select count(*) from public.access_grants where order_id = ''' || o::text || '''') = 0
    and pg_temp.n('select count(*) from public.payments where order_id = ''' || o::text || '''') = 0,
    'K6. Un pago después de un reembolso adelantado no debía dar acceso ni dejar un cobro');
  -- Contracargo antes del pago
  o := (pg_temp.open('u1', 'P1') ->> 'order_id')::uuid;
  perform public.reverse_course_order(o, 'chargeback', null, null);
  perform pg_temp.expect(pg_temp.settle(o, 12000, 'pi_b1_k6d', 'evt_b1_k6d') ->> 'status' = 'disputed',
    'K6. Un pago después de un contracargo adelantado debía contestar disputed');
  -- Motivo que no vale y orden que no existe
  perform pg_temp.expect(
    pg_temp.state(format('select public.reverse_course_order(%L, %L)', o, 'otro')) = '22023'
    and pg_temp.state($q$select public.reverse_course_order(pg_temp.id('NOPE'), 'refund')$q$) = '22023',
    'K6. Un motivo que no vale o una orden que no existe debían lanzar 22023');
end $$;
rollback;

-- Reembolso o contracargo de un cobro que no es el que pagó la orden
begin;
do $$
declare
  o uuid;
  r jsonb;
begin
  o := (pg_temp.open('u1', 'P1') ->> 'order_id')::uuid;
  perform pg_temp.settle(o, 12000, 'pi_b1_k6x', 'evt_b1_k6x1');
  perform pg_temp.settle(o, 12000, 'pi_b1_k6x_2', 'evt_b1_k6x2');
  r := public.reverse_course_order(o, 'refund', 'evt_b1_k6x3', '{}'::jsonb, 'pi_b1_k6x_2');
  perform pg_temp.expect(r ->> 'status' = 'paid' and (r ->> 'revoked')::int = 0 and r ->> 'extra' = 'true',
    'K6. El reembolso de un segundo cobro no debía quitar nada');
  r := public.reverse_course_order(o, 'chargeback', 'evt_b1_k6x4', '{}'::jsonb, 'pi_b1_k6x_2');
  perform pg_temp.expect(r ->> 'status' = 'paid' and (r ->> 'revoked')::int = 0,
    'K6. La disputa perdida de un segundo cobro tampoco debía quitar nada');
  perform pg_temp.expect(
    public.has_access(pg_temp.id('u1'), pg_temp.id('L1'))
    and (select status from public.orders where id = o) = 'paid'
    and (select status from public.payments where order_id = o) = 'paid'
    and (select count(*) from public.access_grants where order_id = o and revoked_at is null) = 1,
    'K6. El acceso, la orden y el cobro de la orden debían seguir vivos');
  perform pg_temp.expect(
    pg_temp.n('select count(*) from public.order_incidents where kind = ''extra_payment_reversed'' and order_id = '''
      || o::text || '''') = 2
    and pg_temp.n('select count(*) from public.order_incidents where kind = ''duplicate_payment'' and order_id = '''
      || o::text || '''') = 1,
    'K6. Debían quedar un incidente por cada aviso y el del segundo cobro');
  -- El mismo aviso repetido no deja otro incidente ni se aplica dos veces
  perform pg_temp.expect(
    public.reverse_course_order(o, 'refund', 'evt_b1_k6x3', '{}'::jsonb, 'pi_b1_k6x_2') ->> 'status' = 'duplicate',
    'K6. El aviso repetido debía contestar duplicate');
  -- El cobro de la orden sí la revoca
  r := public.reverse_course_order(o, 'refund', 'evt_b1_k6x5', '{}'::jsonb, 'pi_b1_k6x');
  perform pg_temp.expect(r ->> 'status' = 'refunded' and (r ->> 'revoked')::int = 1
    and not public.has_access(pg_temp.id('u1'), pg_temp.id('L1')),
    'K6. El reembolso del cobro de la orden debía quitar el acceso');
end $$;
rollback;

-- Una orden sin cobro todavía se revoca con cualquier cobro, y sin saber el cobro también
begin;
do $$
declare
  o uuid;
begin
  o := (pg_temp.open('u1', 'P1') ->> 'order_id')::uuid;
  perform pg_temp.expect(
    public.reverse_course_order(o, 'refund', 'evt_b1_k6y', '{}'::jsonb, 'pi_b1_k6y') ->> 'status' = 'refunded',
    'K6. Un reembolso antes del pago, con su cobro, debía dejar la orden refunded');
end $$;
rollback;

-- ===================================================================== K7. Los enganches
begin;
create temp table b1_hook (kind text);
create or replace function public.order_paid_effects(p_order uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $f$
begin
  insert into pg_temp.b1_hook values ('paid');
end;
$f$;
create or replace function public.order_reversed_effects(p_order uuid, p_reason text) returns void
language plpgsql security definer set search_path = public, pg_temp as $f$
begin
  insert into pg_temp.b1_hook values ('reversed:' || p_reason);
end;
$f$;
do $$
declare
  o uuid;
  g uuid;
  r jsonb;
begin
  o := (pg_temp.open('u1', 'P1') ->> 'order_id')::uuid;
  perform pg_temp.settle(o, 12000, 'pi_b1_k7', 'evt_b1_k7a');
  perform pg_temp.expect((select count(*) from b1_hook where kind = 'paid') = 1, 'K7. Pagar debía llamar al enganche una vez');
  perform pg_temp.settle(o, 12000, 'pi_b1_k7', 'evt_b1_k7a');
  perform pg_temp.expect((select count(*) from b1_hook where kind = 'paid') = 1, 'K7. Un aviso repetido no debía llamar al enganche');
  perform pg_temp.settle(o, 12000, 'pi_b1_k7', 'evt_b1_k7b');
  perform pg_temp.expect((select count(*) from b1_hook where kind = 'paid') = 2,
    'K7. Otro aviso del mismo pago debía volver a llamar al enganche, que debe ser idempotente');
  perform pg_temp.settle(o, 5, 'pi_b1_k7', 'evt_b1_k7c');
  perform pg_temp.expect((select count(*) from b1_hook where kind = 'paid') = 2, 'K7. Un monto distinto no debía llamar al enganche');
  -- Con el acceso quitado a mano el enganche de pago no se llama
  select access_grants.id into g from public.access_grants where order_id = o;
  perform public.revoke_access(g, 'admin', null);
  r := pg_temp.settle(o, 12000, 'pi_b1_k7', 'evt_b1_k7d');
  perform pg_temp.expect(r ->> 'status' = 'already_paid' and r ->> 'grant_state' = 'revoked'
    and (select count(*) from b1_hook where kind = 'paid') = 2,
    'K7. Con el acceso ya quitado debía contestar revoked y no llamar al enganche');
  -- Reversa
  perform public.reverse_course_order(o, 'refund', 'evt_b1_k7e', '{}'::jsonb);
  perform public.reverse_course_order(o, 'refund', 'evt_b1_k7e', '{}'::jsonb);
  perform public.reverse_course_order(o, 'refund', 'evt_b1_k7f', '{}'::jsonb);
  perform pg_temp.expect((select count(*) from b1_hook where kind = 'reversed:refund') = 2,
    'K7. La reversa debía llamar a su enganche en cada aviso nuevo y no en el repetido');
end $$;
rollback;

-- ===================================================================== K8. Incidentes
begin;
do $$
declare
  o uuid;
  id1 bigint;
  id2 bigint;
begin
  o := (pg_temp.open('u1', 'P1') ->> 'order_id')::uuid;
  id1 := public.record_order_incident(o, 'partial_refund', '{"event_id": "evt_b1_k8", "refunded_cents": 500}'::jsonb);
  id2 := public.record_order_incident(o, 'partial_refund', '{"event_id": "evt_b1_k8", "refunded_cents": 500}'::jsonb);
  perform pg_temp.expect(id1 is not null and id2 is null
    and pg_temp.n('select count(*) from public.order_incidents where order_id = ''' || o::text || '''') = 1,
    'K8. El mismo aviso debía dejar un solo incidente');
  perform pg_temp.expect(
    pg_temp.state(format('select public.record_order_incident(%L, %L)', o, 'inventado')) = '23514'
    and pg_temp.state($q$select public.record_order_incident(pg_temp.id('NOPE'), 'partial_refund')$q$) = '22023'
    and pg_temp.state(format('select public.record_order_incident(%L, %L, %L)', o, 'partial_refund', '[1]')) = '23514',
    'K8. Un tipo inventado, una orden que no existe o un detalle que no es objeto debían fallar');
  -- Solo se agrega, ni siquiera el dueño de la base
  perform pg_temp.expect(
    pg_temp.state('update public.order_incidents set kind = ''amount_mismatch''') = '42501'
    and pg_temp.state('delete from public.order_incidents') = '42501'
    and pg_temp.state('truncate public.order_incidents') = '42501',
    'K8. Los incidentes permitieron modificarse o borrarse');
end $$;
rollback;

begin;
-- Un incidente de prueba, puesto por el dueño de la base
insert into public.orders (id, user_id, product_id, price_id, list_price_mxn, charged_mxn, method, status)
  values (pg_temp.id('O1'), pg_temp.id('u1'), pg_temp.id('P1'), pg_temp.id('PR1B'), 120, 120, 'card', 'pending');
select public.record_order_incident(pg_temp.id('O1'), 'amount_mismatch', '{"received_cents": 1}'::jsonb);
select pg_temp.as_user('u1');
select pg_temp.expect((select count(*) from public.order_incidents) = 0, 'K8. Un alumno pudo leer los incidentes');
select pg_temp.expect(
  pg_temp.state($q$insert into public.order_incidents (order_id, kind) values (gen_random_uuid(), 'amount_mismatch')$q$) = '42501',
  'K8. Un alumno pudo escribir un incidente');
select pg_temp.expect(pg_temp.state('update public.order_incidents set detail = ''{}''') = '42501',
  'K8. Un alumno pudo modificar un incidente');
reset role;
select pg_temp.as_user('in1');
select pg_temp.expect((select count(*) from public.order_incidents) = 0, 'K8. Un instructor pudo leer los incidentes');
reset role;
select pg_temp.as_user('adm');
select pg_temp.expect((select count(*) from public.order_incidents) >= 1, 'K8. El admin debía poder leer los incidentes');
select pg_temp.expect(pg_temp.state('delete from public.order_incidents') = '42501', 'K8. El admin pudo borrar un incidente');
reset role;
rollback;
begin;
select pg_temp.as_anon();
select pg_temp.expect(pg_temp.state('select count(*) from public.order_incidents') = '42501',
  'K8. Sin sesión se pudo leer los incidentes');
rollback;

-- ===================================================================== K9. Estado de la orden y búsqueda por cobro
begin;
insert into public.orders (id, user_id, product_id, price_id, list_price_mxn, charged_mxn, method, status)
  values (pg_temp.id('O1'), pg_temp.id('u1'), pg_temp.id('P1'), pg_temp.id('PR1B'), 120, 120, 'oxxo', 'pending');
select pg_temp.as_user('u1');
select pg_temp.expect(
  (select count(*) from public.my_order_status(pg_temp.id('O1'))) = 1
  and (select status = 'pending' and method = 'oxxo' and title = 'Mediastino' and charged_mxn = 120
         and paid_at is null and has_access = false from public.my_order_status(pg_temp.id('O1'))),
  'K9. El alumno debía ver su orden pendiente sin acceso');
select pg_temp.expect((select count(*) from public.my_order_status(pg_temp.id('NOPE'))) = 0,
  'K9. Una orden que no existe no debía devolver nada');
reset role;
select pg_temp.as_user('u2');
select pg_temp.expect((select count(*) from public.my_order_status(pg_temp.id('O1'))) = 0,
  'K9. Otro alumno vio una orden ajena');
reset role;
select pg_temp.as_user('in1');
select pg_temp.expect((select count(*) from public.my_order_status(pg_temp.id('O1'))) = 0,
  'K9. Un instructor vio una orden ajena');
reset role;
select pg_temp.as_anon();
select pg_temp.expect(pg_temp.state($q$select * from public.my_order_status(pg_temp.id('O1'))$q$) = '42501',
  'K9. Sin sesión se pudo pedir el estado de una orden');
reset role;
-- Ya pagada, con acceso
select pg_temp.settle(pg_temp.id('O1'), 12000, 'pi_b1_k9', 'evt_b1_k9');
select pg_temp.as_user('u1');
select pg_temp.expect(
  (select status = 'paid' and has_access and paid_at is not null from public.my_order_status(pg_temp.id('O1'))),
  'K9. Pagada la orden, el alumno debía ver el acceso');
reset role;
-- Buscar la orden de un cobro
select pg_temp.expect(
  (public.course_order_of_intent('pi_b1_k9') ->> 'order_id')::uuid = pg_temp.id('O1')
  and (public.course_order_of_intent('pi_b1_k9') ->> 'amount_cents')::bigint = 12000
  and public.course_order_of_intent('pi_b1_nadie') is null,
  'K9. course_order_of_intent debía dar la orden y el monto de un cobro, y null de uno desconocido');
rollback;

-- ===================================================================== K10. Permisos
select pg_temp.expect(
  not has_function_privilege('anon', 'public.open_course_order(uuid, uuid, text)', 'execute')
  and not has_function_privilege('authenticated', 'public.open_course_order(uuid, uuid, text)', 'execute')
  and has_function_privilege('service_role', 'public.open_course_order(uuid, uuid, text)', 'execute')
  and not has_function_privilege('anon', 'public.attach_checkout_session(uuid, text, timestamptz)', 'execute')
  and not has_function_privilege('authenticated', 'public.attach_checkout_session(uuid, text, timestamptz)', 'execute')
  and has_function_privilege('service_role', 'public.attach_checkout_session(uuid, text, timestamptz)', 'execute')
  and not has_function_privilege('anon', 'public.close_course_order_for_session(uuid, text, text)', 'execute')
  and not has_function_privilege('authenticated', 'public.close_course_order_for_session(uuid, text, text)', 'execute')
  and has_function_privilege('service_role', 'public.close_course_order_for_session(uuid, text, text)', 'execute')
  and not has_function_privilege('anon', 'public.settle_course_order(uuid, timestamptz, text, bigint, text, text, jsonb)', 'execute')
  and not has_function_privilege('authenticated', 'public.settle_course_order(uuid, timestamptz, text, bigint, text, text, jsonb)', 'execute')
  and has_function_privilege('service_role', 'public.settle_course_order(uuid, timestamptz, text, bigint, text, text, jsonb)', 'execute')
  and not has_function_privilege('anon', 'public.reverse_course_order(uuid, text, text, jsonb, text)', 'execute')
  and not has_function_privilege('authenticated', 'public.reverse_course_order(uuid, text, text, jsonb, text)', 'execute')
  and has_function_privilege('service_role', 'public.reverse_course_order(uuid, text, text, jsonb, text)', 'execute')
  and not has_function_privilege('anon', 'public.course_order_of_intent(text)', 'execute')
  and not has_function_privilege('authenticated', 'public.course_order_of_intent(text)', 'execute')
  and has_function_privilege('service_role', 'public.course_order_of_intent(text)', 'execute')
  and not has_function_privilege('anon', 'public.record_order_incident(uuid, text, jsonb)', 'execute')
  and not has_function_privilege('authenticated', 'public.record_order_incident(uuid, text, jsonb)', 'execute')
  and has_function_privilege('service_role', 'public.record_order_incident(uuid, text, jsonb)', 'execute'),
  'K10. Las funciones de la compra deben ser solo del servidor');
select pg_temp.expect(
  not has_function_privilege('anon', 'public.order_paid_effects(uuid)', 'execute')
  and not has_function_privilege('authenticated', 'public.order_paid_effects(uuid)', 'execute')
  and not has_function_privilege('service_role', 'public.order_paid_effects(uuid)', 'execute')
  and not has_function_privilege('anon', 'public.order_reversed_effects(uuid, text)', 'execute')
  and not has_function_privilege('authenticated', 'public.order_reversed_effects(uuid, text)', 'execute')
  and not has_function_privilege('service_role', 'public.order_reversed_effects(uuid, text)', 'execute')
  and not has_function_privilege('authenticated', 'public.order_incidents_append_only()', 'execute'),
  'K10. Los enganches y el disparador no deben ser de nadie por la API');
select pg_temp.expect(
  not has_function_privilege('anon', 'public.my_order_status(uuid)', 'execute')
  and has_function_privilege('authenticated', 'public.my_order_status(uuid)', 'execute')
  and not has_function_privilege('service_role', 'public.my_order_status(uuid)', 'execute'),
  'K10. my_order_status debe ser solo de una sesión iniciada');
select pg_temp.expect(
  not has_table_privilege('anon', 'public.order_incidents', 'select,insert,update,delete')
  and not has_table_privilege('authenticated', 'public.order_incidents', 'insert,update,delete')
  and not has_table_privilege('service_role', 'public.order_incidents', 'insert,update,delete,truncate')
  and (select relrowsecurity from pg_class where oid = 'public.order_incidents'::regclass),
  'K10. order_incidents debe tener RLS y ningún permiso de escritura para la API');

-- Con el rol real. Sin sesión y con sesión de alumno no se llama a nada del servidor
begin;
select pg_temp.as_anon();
select pg_temp.expect(
  pg_temp.state($q$select public.open_course_order(pg_temp.id('u1'), pg_temp.id('P1'), 'card')$q$) = '42501'
  and pg_temp.state($q$select public.settle_course_order(pg_temp.id('O1'), null, 'pi', 1, 'mxn')$q$) = '42501'
  and pg_temp.state($q$select public.reverse_course_order(pg_temp.id('O1'), 'refund')$q$) = '42501',
  'K10. Sin sesión se pudo llamar a las funciones de la compra');
rollback;
begin;
select pg_temp.as_user('u1');
select pg_temp.expect(
  pg_temp.state($q$select public.open_course_order(pg_temp.id('u1'), pg_temp.id('P1'), 'card')$q$) = '42501'
  and pg_temp.state($q$select public.settle_course_order(pg_temp.id('O1'), null, 'pi', 1, 'mxn')$q$) = '42501'
  and pg_temp.state($q$select public.reverse_course_order(pg_temp.id('O1'), 'chargeback')$q$) = '42501'
  and pg_temp.state($q$select public.close_course_order_for_session(pg_temp.id('O1'), 'cs_x', 'expired')$q$) = '42501'
  and pg_temp.state($q$select public.course_order_of_intent('pi')$q$) = '42501',
  'K10. Un alumno pudo llamar a las funciones de la compra');
rollback;

-- Con la llave de servicio, el trabajo completo de punta a punta
begin;
set local role service_role;
do $$
declare
  r jsonb;
  o uuid;
begin
  r := public.open_course_order(pg_temp.id('u1'), pg_temp.id('P3'), 'spei');
  perform pg_temp.expect(r ->> 'ok' = 'true' and (r ->> 'amount_cents')::bigint = 99950, 'K10. El servidor debía abrir la orden');
  o := (r ->> 'order_id')::uuid;
  perform pg_temp.expect(public.attach_checkout_session(o, 'cs_test_b1_k10', now() + interval '1 day'), 'K10. El servidor debía ligar la sesión');
  r := public.settle_course_order(o, now(), 'pi_b1_k10', 99950, 'mxn', 'evt_b1_k10', '{"id":"evt_b1_k10"}'::jsonb);
  perform pg_temp.expect(r ->> 'status' = 'paid' and r ->> 'grant_state' = 'granted', 'K10. El servidor debía liquidar la orden');
  perform pg_temp.expect(public.has_access(pg_temp.id('u1'), pg_temp.id('L1')), 'K10. La compra de la materia debía dar acceso a sus clases');
  r := public.reverse_course_order(o, 'refund', 'evt_b1_k10_r', '{}'::jsonb);
  perform pg_temp.expect(r ->> 'status' = 'refunded', 'K10. El servidor debía reembolsar la orden');
end $$;
rollback;

-- payments acepta el propósito nuevo y sigue aceptando los de antes. Las filas de curso las prueba K4
select pg_temp.expect(
  (select pg_get_constraintdef(oid) from pg_constraint
    where conrelid = 'public.payments'::regclass and conname = 'payments_purpose_check')
    ~ 'subscription.*pass.*course',
  'K10. payments debía aceptar subscription, pass y course');

\echo 'TODAS LAS PRUEBAS DE B1 PASARON'
