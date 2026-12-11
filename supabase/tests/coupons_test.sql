-- Pruebas de los cupones (migraciones 20270102000001_coupons.sql y la parte de cupones de
-- 20270102000002_course_cart.sql). Corre sobre la misma base que las demás, con usuarios y catálogo propios (prefijo d4).
-- Los montos son datos de prueba de esta transacción, no precios reales. Cada sección va en su propia transacción y la
-- deshace
--   Q1  permisos de las tablas y de las funciones
--   Q2  alta de un cupón por el admin, validaciones y bitácora
--   Q3  lo que no cambia de un cupón, lo que cubre y los usos, que solo se agregan
--   Q4  cambios del admin
--   Q5  reparto de un cupón de porcentaje y de uno fijo, al centavo
--   Q6  mínimo por renglón y cobro mínimo
--   Q7  alcance por productos y por materias (una materia cubre sus bloques)
--   Q8  vigencia y motivos del cupón
--   Q9  topes total y por alumno, con usos pagados y compras pendientes
--   Q10 carrito inválido, demasiados productos y productos que se traslapan
--   Q11 lista del admin y cotización del alumno
-- Cada bloque falla con un error si algo no cumple
\set ON_ERROR_STOP on

create or replace function pg_temp.id(k text) returns uuid language plpgsql immutable as $$
declare
  v text := '{
    "adm": "d4000000-0000-0000-0000-0000000000a1", "in1": "d4000000-0000-0000-0000-0000000000b1",
    "u1": "d4000000-0000-0000-0000-0000000000c1", "u2": "d4000000-0000-0000-0000-0000000000c2",
    "u3": "d4000000-0000-0000-0000-0000000000c3",
    "S1": "d4100000-0000-0000-0000-000000000001", "S2": "d4100000-0000-0000-0000-000000000002",
    "S3": "d4100000-0000-0000-0000-000000000003",
    "B1": "d4200000-0000-0000-0000-000000000001", "B2": "d4200000-0000-0000-0000-000000000002",
    "L1": "d4300000-0000-0000-0000-000000000001", "L2": "d4300000-0000-0000-0000-000000000002",
    "PL1": "d4400000-0000-0000-0000-000000000001", "PL2": "d4400000-0000-0000-0000-000000000002",
    "PB1": "d4400000-0000-0000-0000-000000000003", "PB2": "d4400000-0000-0000-0000-000000000004",
    "PS3": "d4400000-0000-0000-0000-000000000005",
    "PR1": "d4500000-0000-0000-0000-000000000001", "PR2": "d4500000-0000-0000-0000-000000000002",
    "PR3": "d4500000-0000-0000-0000-000000000003", "PR4": "d4500000-0000-0000-0000-000000000004",
    "PR5": "d4500000-0000-0000-0000-000000000005",
    "NOPE": "d4ff0000-0000-0000-0000-000000000000"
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

-- Los renglones de un carrito de prueba, como los arma el servidor
create or replace function pg_temp.lines(u text, ps text[], code text default null) returns jsonb
language sql as $$
  select public.course_cart_lines(pg_temp.id(u), array(select pg_temp.id(x) from unnest(ps) as x), code, null)
$$;

-- El descuento de un producto dentro de unos renglones
create or replace function pg_temp.disc(r jsonb, p text) returns numeric language sql as $$
  select (l ->> 'discount_mxn')::numeric from jsonb_array_elements(r -> 'lines') as l
  where (l ->> 'product_id')::uuid = pg_temp.id(p)
$$;

-- Un cupón creado por el admin. Vuelve al dueño al terminar
create or replace function pg_temp.coupon(
  code text, kind text, val numeric, scope text default 'all', products text[] default null, subjects text[] default null,
  max_total integer default null, max_user integer default 1, vfrom timestamptz default null, vuntil timestamptz default null
) returns uuid language plpgsql as $$
declare
  v uuid;
begin
  perform pg_temp.as_user('adm');
  v := public.admin_create_coupon(code, kind, val, vfrom, vuntil, max_total, max_user, scope,
    case when products is null then null else array(select pg_temp.id(x) from unnest(products) as x) end,
    case when subjects is null then null else array(select pg_temp.id(x) from unnest(subjects) as x) end, 'prueba d4');
  execute 'reset role';
  return v;
end $$;

-- ===================================================================== Preparación, como dueño de la base
insert into auth.users (id, email, raw_user_meta_data) values
  (pg_temp.id('adm'), 'd4-admin@x.mx', '{"alias":"D4 Admin"}'),
  (pg_temp.id('in1'), 'd4-instructor@x.mx', '{"alias":"D4 Instructor"}'),
  (pg_temp.id('u1'), 'd4-alumno1@x.mx', '{"alias":"D4 Alumno 1"}'),
  (pg_temp.id('u2'), 'd4-alumno2@x.mx', '{"alias":"D4 Alumno 2"}'),
  (pg_temp.id('u3'), 'd4-alumno3@x.mx', '{"alias":"D4 Alumno 3"}');
update public.user_roles set role = 'admin' where user_id = pg_temp.id('adm');
update public.user_roles set role = 'instructor' where user_id = pg_temp.id('in1');

insert into public.subjects (id, slug, title, instructor_id, status, position) values
  (pg_temp.id('S1'), 'd4-materia-1', 'D4 Materia Uno', pg_temp.id('in1'), 'published', 1),
  (pg_temp.id('S2'), 'd4-materia-2', 'D4 Materia Dos', pg_temp.id('in1'), 'published', 2),
  (pg_temp.id('S3'), 'd4-materia-3', 'D4 Materia Tres', pg_temp.id('in1'), 'published', 3);
insert into public.blocks (id, subject_id, slug, title, status, position) values
  (pg_temp.id('B1'), pg_temp.id('S1'), 'd4-bloque-1', 'D4 Bloque Uno', 'published', 1),
  (pg_temp.id('B2'), pg_temp.id('S2'), 'd4-bloque-2', 'D4 Bloque Dos', 'published', 1);
insert into public.lessons (id, block_id, title, status, position) values
  (pg_temp.id('L1'), pg_temp.id('B1'), 'D4 Clase Uno', 'published', 1),
  (pg_temp.id('L2'), pg_temp.id('B1'), 'D4 Clase Dos', 'published', 2);
insert into public.products (id, kind, lesson_id, block_id, subject_id, plan, access_months, visible) values
  (pg_temp.id('PL1'), 'lesson', pg_temp.id('L1'), null, null, null, 12, true),
  (pg_temp.id('PL2'), 'lesson', pg_temp.id('L2'), null, null, null, 12, true),
  (pg_temp.id('PB1'), 'block', null, pg_temp.id('B1'), null, null, 12, true),
  (pg_temp.id('PB2'), 'block', null, pg_temp.id('B2'), null, null, 12, true),
  (pg_temp.id('PS3'), 'subject', null, null, pg_temp.id('S3'), null, 12, true);
insert into public.product_prices (id, product_id, amount_mxn, billing) values
  (pg_temp.id('PR1'), pg_temp.id('PL1'), 100.00, 'one_time');
insert into public.product_prices (id, product_id, amount_mxn, billing) values
  (pg_temp.id('PR2'), pg_temp.id('PL2'), 200.00, 'one_time');
insert into public.product_prices (id, product_id, amount_mxn, billing) values
  (pg_temp.id('PR3'), pg_temp.id('PB1'), 150.00, 'one_time');
insert into public.product_prices (id, product_id, amount_mxn, billing) values
  (pg_temp.id('PR4'), pg_temp.id('PB2'), 333.33, 'one_time');
insert into public.product_prices (id, product_id, amount_mxn, billing) values
  (pg_temp.id('PR5'), pg_temp.id('PS3'), 50.00, 'one_time');

-- ===================================================================== Q1. Permisos
select pg_temp.expect(
  not has_table_privilege('anon', 'public.coupons', 'select,insert,update,delete')
  and not has_table_privilege('authenticated', 'public.coupons', 'insert,update,delete,truncate')
  and not has_table_privilege('service_role', 'public.coupons', 'select,insert,update,delete')
  and not has_table_privilege('authenticated', 'public.coupon_targets', 'insert,update,delete')
  and not has_table_privilege('service_role', 'public.coupon_targets', 'select,insert,update,delete')
  and not has_table_privilege('authenticated', 'public.coupon_redemptions', 'insert,update,delete')
  and not has_table_privilege('service_role', 'public.coupon_redemptions', 'select,insert,update,delete')
  and not has_table_privilege('anon', 'public.coupon_redemptions', 'select'),
  'Q1. Las tablas de cupones tienen permisos de más para la API');
select pg_temp.expect(
  (select bool_and(relrowsecurity) from pg_class where oid in ('public.coupons'::regclass,
    'public.coupon_targets'::regclass, 'public.coupon_redemptions'::regclass)),
  'Q1. Las tablas de cupones deben tener seguridad por fila');
select pg_temp.expect(
  has_function_privilege('authenticated', 'public.admin_create_coupon(text, text, numeric, timestamptz, timestamptz, integer, integer, text, uuid[], uuid[], text)', 'execute')
  and not has_function_privilege('anon', 'public.admin_create_coupon(text, text, numeric, timestamptz, timestamptz, integer, integer, text, uuid[], uuid[], text)', 'execute')
  and not has_function_privilege('service_role', 'public.admin_create_coupon(text, text, numeric, timestamptz, timestamptz, integer, integer, text, uuid[], uuid[], text)', 'execute')
  and has_function_privilege('authenticated', 'public.admin_update_coupon(uuid, jsonb)', 'execute')
  and has_function_privilege('authenticated', 'public.admin_list_coupons()', 'execute')
  and not has_function_privilege('anon', 'public.admin_list_coupons()', 'execute')
  and has_function_privilege('authenticated', 'public.quote_course_cart(uuid[], text)', 'execute')
  and not has_function_privilege('anon', 'public.quote_course_cart(uuid[], text)', 'execute')
  and not has_function_privilege('service_role', 'public.quote_course_cart(uuid[], text)', 'execute')
  and not has_function_privilege('authenticated', 'public.course_cart_lines(uuid, uuid[], text, uuid)', 'execute')
  and not has_function_privilege('service_role', 'public.course_cart_lines(uuid, uuid[], text, uuid)', 'execute')
  and not has_function_privilege('authenticated', 'public.coupon_pending_uses(uuid, uuid, uuid)', 'execute')
  and not has_function_privilege('authenticated', 'public.coupons_guard()', 'execute')
  and not has_function_privilege('service_role', 'public.coupon_redemptions_append_only()', 'execute'),
  'Q1. Los permisos de las funciones de cupones no son los del contrato');

-- ===================================================================== Q2. Alta de un cupón
begin;
do $$
declare
  v uuid;
begin
  v := pg_temp.coupon('  bienvenida-10 ', 'percent', 10);
  perform pg_temp.expect((select code = 'BIENVENIDA-10' and kind = 'percent' and percent_off = 10
      and amount_off_mxn is null and scope = 'all' and active and max_per_user = 1 and max_redemptions is null
      and created_by = pg_temp.id('adm') from public.coupons where id = v),
    'Q2. El cupón debía quedar en mayúsculas, de porcentaje y para todo');
  perform pg_temp.expect(exists (select 1 from public.admin_course_actions a
      where a.action = 'coupon_created' and a.target_id = v::text and a.actor_id = pg_temp.id('adm')),
    'Q2. El alta debía quedar en la bitácora del admin');
  perform pg_temp.as_user('adm');
  perform pg_temp.expect(pg_temp.state($q$select public.admin_create_coupon('BIENVENIDA-10', 'fixed', 50)$q$) = '23505',
    'Q2. Un código repetido debía rechazarse');
  perform pg_temp.expect(pg_temp.state($q$select public.admin_create_coupon('ab', 'fixed', 50)$q$) = '22023',
    'Q2. Un código corto debía rechazarse');
  perform pg_temp.expect(pg_temp.state($q$select public.admin_create_coupon('CON ESPACIO', 'fixed', 50)$q$) = '22023',
    'Q2. Un código con espacio debía rechazarse');
  perform pg_temp.expect(pg_temp.state($q$select public.admin_create_coupon('TODO100', 'percent', 100)$q$) = '22023',
    'Q2. Un cupón del 100 por ciento debía rechazarse');
  perform pg_temp.expect(pg_temp.state($q$select public.admin_create_coupon('CERO', 'fixed', 0)$q$) = '22023',
    'Q2. Un cupón de cero pesos debía rechazarse');
  perform pg_temp.expect(pg_temp.state($q$select public.admin_create_coupon('SINLISTA', 'fixed', 10, null, null, null, 1, 'products')$q$) = '22023',
    'Q2. Un cupón por productos sin productos debía rechazarse');
  perform pg_temp.expect(pg_temp.state(format($q$select public.admin_create_coupon('MEZCLA', 'fixed', 10, null, null, null, 1, 'all', array[%L::uuid])$q$, pg_temp.id('PL1'))) = '22023',
    'Q2. Un cupón para todo no lleva productos');
  perform pg_temp.expect(pg_temp.state($q$select public.admin_create_coupon('FECHAS', 'fixed', 10, now(), now() - interval '1 day')$q$) = '22023',
    'Q2. Un cupón que termina antes de empezar debía rechazarse');
  perform pg_temp.expect(pg_temp.state($q$select public.admin_create_coupon('TOPECERO', 'fixed', 10, null, null, 0)$q$) = '22023',
    'Q2. Un tope de cero usos debía rechazarse');
  execute 'reset role';
  perform pg_temp.as_user('u1');
  perform pg_temp.expect(pg_temp.state($q$select public.admin_create_coupon('ALUMNO', 'fixed', 10)$q$) = '42501',
    'Q2. Un alumno creó un cupón');
  execute 'reset role';
  perform pg_temp.as_anon();
  perform pg_temp.expect(pg_temp.state($q$select public.admin_create_coupon('ANON', 'fixed', 10)$q$) = '42501',
    'Q2. Sin sesión se pudo crear un cupón');
  execute 'reset role';
end $$;
rollback;

-- ===================================================================== Q3. Lo que no cambia
begin;
do $$
declare
  v uuid := pg_temp.coupon('FIJO-Q3', 'fixed', 50, 'products', array['PL1']);
begin
  perform pg_temp.expect(pg_temp.state(format('update public.coupons set code = %L where id = %L', 'OTRO-Q3', v)) = '42501',
    'Q3. Se pudo cambiar el código de un cupón');
  perform pg_temp.expect(pg_temp.state(format('update public.coupons set amount_off_mxn = 80 where id = %L', v)) = '42501',
    'Q3. Se pudo cambiar el monto de un cupón');
  perform pg_temp.expect(pg_temp.state(format('delete from public.coupons where id = %L', v)) = '42501',
    'Q3. Se pudo borrar un cupón');
  perform pg_temp.expect(pg_temp.state(format('delete from public.coupon_targets where coupon_id = %L', v)) = '42501',
    'Q3. Se pudo borrar lo que cubre un cupón');
  perform pg_temp.expect(pg_temp.state(format('update public.coupon_targets set product_id = %L where coupon_id = %L',
    pg_temp.id('PL2'), v)) = '42501', 'Q3. Se pudo cambiar lo que cubre un cupón');
  perform pg_temp.expect(pg_temp.state(format('update public.coupons set active = false, note = %L where id = %L', 'x', v)) = 'ok',
    'Q3. Desactivar un cupón debía poderse');
  insert into public.coupon_redemptions (coupon_id, checkout_id, user_id, discount_mxn)
    values (v, gen_random_uuid(), pg_temp.id('u1'), 50);
  perform pg_temp.expect(pg_temp.state(format('update public.coupon_redemptions set discount_mxn = 1 where coupon_id = %L', v)) = '42501',
    'Q3. Se pudo editar un uso de cupón');
  perform pg_temp.expect(pg_temp.state(format('delete from public.coupon_redemptions where coupon_id = %L', v)) = '42501',
    'Q3. Se pudo borrar un uso de cupón');
  perform pg_temp.expect(pg_temp.state('truncate public.coupon_redemptions') = '42501',
    'Q3. Se pudo vaciar coupon_redemptions');
end $$;
rollback;

-- ===================================================================== Q4. Cambios del admin
begin;
do $$
declare
  v uuid := pg_temp.coupon('CAMBIA-Q4', 'percent', 20);
begin
  perform pg_temp.as_user('adm');
  perform pg_temp.expect(public.admin_update_coupon(v, '{"active": false, "maxRedemptions": 5, "note": "temporada"}'),
    'Q4. El cambio debía aplicarse');
  perform pg_temp.expect(not public.admin_update_coupon(v, '{"active": false}'), 'Q4. Un cambio sin diferencia debía dar false');
  perform pg_temp.expect(pg_temp.state(format($q$select public.admin_update_coupon(%L, '{"code": "OTRO"}')$q$, v)) = '22023',
    'Q4. Se aceptó cambiar el código');
  perform pg_temp.expect(pg_temp.state(format($q$select public.admin_update_coupon(%L, '{"maxRedemptions": 0}')$q$, v)) = '22023',
    'Q4. Se aceptó un tope de cero');
  perform pg_temp.expect(pg_temp.state(format($q$select public.admin_update_coupon(%L, '{"active": "si"}')$q$, v)) = '22023',
    'Q4. Se aceptó un active que no es booleano');
  perform pg_temp.expect(pg_temp.state(format($q$select public.admin_update_coupon(%L, '{"active": true}')$q$, pg_temp.id('NOPE'))) = '22023',
    'Q4. Se cambió un cupón que no existe');
  perform pg_temp.expect(public.admin_update_coupon(v, '{"maxRedemptions": null, "validUntil": null}'),
    'Q4. Quitar el tope debía aplicarse');
  execute 'reset role';
  perform pg_temp.expect((select not active and max_redemptions is null and note = 'temporada'
      from public.coupons where id = v), 'Q4. El cupón no quedó como se pidió');
  perform pg_temp.expect((select count(*) = 2 from public.admin_course_actions a
      where a.action = 'coupon_updated' and a.target_id = v::text), 'Q4. Cada cambio debía quedar en la bitácora');
  perform pg_temp.as_user('u1');
  perform pg_temp.expect(pg_temp.state(format($q$select public.admin_update_coupon(%L, '{"active": true}')$q$, v)) = '42501',
    'Q4. Un alumno cambió un cupón');
  execute 'reset role';
end $$;
rollback;

-- ===================================================================== Q5. Reparto al centavo
begin;
do $$
declare
  r jsonb;
begin
  perform pg_temp.coupon('PCT15', 'percent', 15);
  perform pg_temp.coupon('FIJO100', 'fixed', 100);
  -- Sin cupón, la lista
  r := pg_temp.lines('u1', array['PL1', 'PL2', 'PB2']);
  perform pg_temp.expect(r ->> 'ok' = 'true' and (r ->> 'charged_total_mxn')::numeric = 633.33
      and (r ->> 'discount_total_mxn')::numeric = 0 and (r ->> 'amount_cents')::bigint = 63333
      and r ->> 'coupon_id' is null, 'Q5. Sin cupón el total debía ser la suma de la lista');
  -- Porcentaje. round(lista * 15 / 100, 2) en cada renglón. 333.33 da 49.9995 y redondea a 50.00
  r := pg_temp.lines('u1', array['PL1', 'PL2', 'PB2'], 'pct15');
  perform pg_temp.expect(pg_temp.disc(r, 'PL1') = 15.00 and pg_temp.disc(r, 'PL2') = 30.00
      and pg_temp.disc(r, 'PB2') = 50.00 and (r ->> 'discount_total_mxn')::numeric = 95.00
      and (r ->> 'charged_total_mxn')::numeric = 538.33 and r ->> 'coupon_code' = 'PCT15',
    'Q5. El reparto del porcentaje no es el esperado');
  -- Fijo. 100 en proporción a la lista (633.33) hacia abajo. 15.78, 31.57 y 52.63 suman 99.98. Los dos centavos que
  -- sobran van al renglón más caro
  r := pg_temp.lines('u1', array['PL1', 'PL2', 'PB2'], 'FIJO100');
  perform pg_temp.expect(pg_temp.disc(r, 'PL1') = 15.78 and pg_temp.disc(r, 'PL2') = 31.57
      and pg_temp.disc(r, 'PB2') = 52.65 and (r ->> 'discount_total_mxn')::numeric = 100.00
      and (r ->> 'charged_total_mxn')::numeric = 533.33,
    'Q5. El reparto del cupón fijo no cuadra al centavo');
  -- Cada renglón lleva su monto en centavos y la suma es el total
  perform pg_temp.expect((select sum((l ->> 'amount_cents')::bigint) from jsonb_array_elements(r -> 'lines') as l)
      = (r ->> 'amount_cents')::bigint, 'Q5. La suma de los renglones no es el total');
end $$;
rollback;

-- ===================================================================== Q6. Mínimos
begin;
do $$
declare
  r jsonb;
begin
  perform pg_temp.coupon('GRANDE', 'fixed', 1000);
  -- Sin ajuste, un renglón no baja de 0.01. El descuento que no cabe se pierde
  r := pg_temp.lines('u1', array['PL1'], 'GRANDE');
  perform pg_temp.expect(pg_temp.disc(r, 'PL1') = 99.99 and (r ->> 'charged_total_mxn')::numeric = 0.01,
    'Q6. Sin ajuste el renglón debía quedar en un centavo');
  update public.platform_settings set value = value || '{"minLineMxn": 10}'::jsonb where key = 'course_cart';
  r := pg_temp.lines('u1', array['PL1'], 'GRANDE');
  perform pg_temp.expect(pg_temp.disc(r, 'PL1') = 90.00 and (r ->> 'charged_total_mxn')::numeric = 10.00,
    'Q6. El renglón debía quedar en el mínimo del ajuste');
  update public.platform_settings set value = value || '{"minChargeMxn": 120}'::jsonb where key = 'course_cart';
  r := pg_temp.lines('u1', array['PL1']);
  perform pg_temp.expect(r ->> 'reason' = 'min_charge' and (r ->> 'min_charge_mxn')::numeric = 120,
    'Q6. Una compra bajo el cobro mínimo debía rechazarse');
  r := pg_temp.lines('u1', array['PL1', 'PL2']);
  perform pg_temp.expect(r ->> 'ok' = 'true', 'Q6. Una compra sobre el cobro mínimo debía pasar');
  -- Un ajuste mal puesto no rompe nada. Queda sin tope propio
  update public.platform_settings set value = '{"maxItems": "muchos", "minChargeMxn": "x", "minLineMxn": -3}'::jsonb
    where key = 'course_cart';
  perform pg_temp.expect(public.course_cart_settings() = '{"maxItems": 10, "minChargeMxn": null, "minLineMxn": null, "oxxoMaxMxn": null}'::jsonb,
    'Q6. Un ajuste mal puesto debía leerse sin topes propios');
end $$;
rollback;

-- ===================================================================== Q7. Alcance
begin;
do $$
declare
  r jsonb;
begin
  perform pg_temp.coupon('SOLO-PL2', 'percent', 50, 'products', array['PL2']);
  perform pg_temp.coupon('MATERIA-S2', 'percent', 10, 'subjects', null, array['S2']);
  r := pg_temp.lines('u1', array['PL1', 'PL2'], 'SOLO-PL2');
  perform pg_temp.expect(pg_temp.disc(r, 'PL1') = 0 and pg_temp.disc(r, 'PL2') = 100.00,
    'Q7. El cupón por producto debía aplicar solo a su producto');
  r := pg_temp.lines('u1', array['PL1'], 'SOLO-PL2');
  perform pg_temp.expect(r ->> 'reason' = 'coupon_invalid' and r ->> 'coupon_reason' = 'not_applicable',
    'Q7. Un cupón que no cubre nada del carrito debía rechazarse');
  -- Una materia cubre sus bloques
  r := pg_temp.lines('u1', array['PL1', 'PB2'], 'MATERIA-S2');
  perform pg_temp.expect(pg_temp.disc(r, 'PL1') = 0 and pg_temp.disc(r, 'PB2') = 33.33,
    'Q7. El cupón por materia debía cubrir el bloque de esa materia y nada más');
end $$;
rollback;

-- ===================================================================== Q8. Vigencia y motivos
begin;
do $$
declare
  v uuid;
begin
  v := pg_temp.coupon('APAGADO', 'percent', 10);
  update public.coupons set active = false where id = v;
  perform pg_temp.coupon('FUTURO', 'percent', 10, 'all', null, null, null, 1, now() + interval '1 day');
  perform pg_temp.coupon('VENCIDO', 'percent', 10, 'all', null, null, null, 1, now() - interval '2 days',
    now() - interval '1 day');
  perform pg_temp.expect(pg_temp.lines('u1', array['PL1'], 'APAGADO') ->> 'coupon_reason' = 'inactive', 'Q8. inactive');
  perform pg_temp.expect(pg_temp.lines('u1', array['PL1'], 'FUTURO') ->> 'coupon_reason' = 'not_started', 'Q8. not_started');
  perform pg_temp.expect(pg_temp.lines('u1', array['PL1'], 'VENCIDO') ->> 'coupon_reason' = 'expired', 'Q8. expired');
  perform pg_temp.expect(pg_temp.lines('u1', array['PL1'], 'NO-EXISTE') ->> 'coupon_reason' = 'not_found', 'Q8. not_found');
  perform pg_temp.expect(pg_temp.lines('u1', array['PL1'], 'mal formado!') ->> 'coupon_reason' = 'not_found',
    'Q8. Un código mal formado debía dar not_found');
  -- Un código vacío es no usar cupón
  perform pg_temp.expect(pg_temp.lines('u1', array['PL1'], '   ') ->> 'ok' = 'true', 'Q8. Un código vacío debía ignorarse');
end $$;
rollback;

-- ===================================================================== Q9. Topes
begin;
do $$
declare
  v_user uuid := pg_temp.coupon('UNO-POR-ALUMNO', 'percent', 10);
  v_total uuid := pg_temp.coupon('SOLO-DOS', 'percent', 10, 'all', null, null, 2, 5);
  c jsonb;
begin
  -- Por alumno. Un uso pagado de u1 agota el cupón para u1 y no para u2
  insert into public.coupon_redemptions (coupon_id, checkout_id, user_id, discount_mxn)
    values (v_user, gen_random_uuid(), pg_temp.id('u1'), 10);
  perform pg_temp.expect(pg_temp.lines('u1', array['PL1'], 'UNO-POR-ALUMNO') ->> 'coupon_reason' = 'user_limit',
    'Q9. El alumno que ya lo usó debía tener user_limit');
  perform pg_temp.expect(pg_temp.lines('u2', array['PL1'], 'UNO-POR-ALUMNO') ->> 'ok' = 'true',
    'Q9. Otro alumno debía poder usarlo');
  -- Total. Un uso pagado y una compra pendiente de otro alumno llenan el tope de dos
  insert into public.coupon_redemptions (coupon_id, checkout_id, user_id, discount_mxn)
    values (v_total, gen_random_uuid(), pg_temp.id('u1'), 10);
  c := public.open_course_checkout(pg_temp.id('u2'), array[pg_temp.id('PL2')], 'card', 'SOLO-DOS', 18000);
  perform pg_temp.expect(c ->> 'ok' = 'true', 'Q9. La compra pendiente con el cupón debía abrirse');
  perform pg_temp.expect(pg_temp.lines('u3', array['PL1'], 'SOLO-DOS') ->> 'coupon_reason' = 'exhausted',
    'Q9. Con un uso pagado y uno pendiente el cupón debía estar agotado');
  -- La compra pendiente que se reusa no se cuenta a sí misma
  perform pg_temp.expect(public.course_cart_lines(pg_temp.id('u2'), array[pg_temp.id('PL2')], 'SOLO-DOS',
      (c ->> 'checkout_id')::uuid) ->> 'ok' = 'true', 'Q9. La compra que se reusa no debía contarse');
  -- Si la compra pendiente se cierra, el uso apartado se libera
  perform public.close_cart_for_session((c ->> 'checkout_id')::uuid, null, 'canceled');
  perform pg_temp.expect(pg_temp.lines('u3', array['PL1'], 'SOLO-DOS') ->> 'ok' = 'true',
    'Q9. Al cerrar la compra pendiente el cupón debía volver a estar disponible');
end $$;
rollback;

-- ===================================================================== Q10. Carritos que no se arman
begin;
do $$
begin
  perform pg_temp.expect(public.course_cart_lines(pg_temp.id('u1'), '{}'::uuid[], null, null) ->> 'reason' = 'invalid',
    'Q10. Un carrito vacío debía ser invalid');
  perform pg_temp.expect(pg_temp.lines('u1', array['PL1', 'PL1']) ->> 'reason' = 'invalid',
    'Q10. Un producto repetido debía ser invalid');
  perform pg_temp.expect(public.course_cart_lines(pg_temp.id('u1'), array[pg_temp.id('PL1'), null], null, null) ->> 'reason' = 'invalid',
    'Q10. Un producto nulo debía ser invalid');
  perform pg_temp.expect(pg_temp.lines('u1', array['PL1', 'NOPE']) ->> 'reason' = 'unavailable',
    'Q10. Un producto que no existe debía ser unavailable');
  perform pg_temp.expect(pg_temp.lines('u1', array['PL1', 'PB1']) ->> 'reason' = 'cart_overlap',
    'Q10. Una clase y su bloque debían traslaparse');
  perform pg_temp.expect(pg_temp.lines('u1', array['PL1', 'PL2', 'PB2', 'PS3']) ->> 'ok' = 'true',
    'Q10. Productos distintos sin traslape debían pasar');
  update public.platform_settings set value = value || '{"maxItems": 2}'::jsonb where key = 'course_cart';
  perform pg_temp.expect(pg_temp.lines('u1', array['PL1', 'PL2', 'PB2']) ->> 'reason' = 'too_many_items',
    'Q10. Más productos que maxItems debía ser too_many_items');
  update public.products set visible = false where id = pg_temp.id('PS3');
  perform pg_temp.expect(pg_temp.lines('u1', array['PS3']) ->> 'reason' = 'unavailable',
    'Q10. Un producto oculto debía ser unavailable');
  -- Ya lo tiene
  perform public.grant_access(pg_temp.id('u1'), 'lesson', pg_temp.id('L1'), now(), now() + interval '300 days',
    'manual', null, null, pg_temp.id('adm'), 'prueba d4');
  perform pg_temp.expect(pg_temp.lines('u1', array['PL1']) ->> 'reason' = 'already_owned',
    'Q10. Un producto con acceso vigente debía ser already_owned');
end $$;
rollback;

-- ===================================================================== Q11. Lista del admin y cotización
begin;
do $$
declare
  v uuid := pg_temp.coupon('LISTA-Q11', 'fixed', 20, 'products', array['PL1', 'PL2'], null, 10, 3);
  c jsonb;
  q jsonb;
begin
  insert into public.coupon_redemptions (coupon_id, checkout_id, user_id, discount_mxn, over_limit)
    values (v, gen_random_uuid(), pg_temp.id('u1'), 20, true);
  c := public.open_course_checkout(pg_temp.id('u2'), array[pg_temp.id('PL1')], 'card', 'LISTA-Q11', 8000);
  perform pg_temp.expect(c ->> 'ok' = 'true', 'Q11. La compra pendiente debía abrirse');
  perform pg_temp.as_user('adm');
  perform pg_temp.expect((select paid_uses = 1 and pending_uses = 1 and over_limit_uses = 1 and discount_given_mxn = 20
      and jsonb_array_length(targets) = 2 from public.admin_list_coupons() where id = v),
    'Q11. La lista del admin no trae los usos pagados y pendientes');
  execute 'reset role';
  perform pg_temp.as_user('u1');
  perform pg_temp.expect(pg_temp.state('select * from public.admin_list_coupons()') = '42501',
    'Q11. Un alumno pidió la lista de cupones');
  perform pg_temp.expect((select count(*) from public.coupons) = 0 and (select count(*) from public.coupon_redemptions) = 0,
    'Q11. Un alumno leyó cupones o usos');
  -- La cotización es del alumno con sesión. No aparta nada
  q := public.quote_course_cart(array[pg_temp.id('PL2')], 'lista-q11');
  perform pg_temp.expect(q ->> 'ok' = 'true' and (q ->> 'charged_total_mxn')::numeric = 180.00,
    'Q11. La cotización debía aplicar el cupón');
  execute 'reset role';
  perform pg_temp.expect((select count(*) from public.course_checkouts where user_id = pg_temp.id('u1')) = 0,
    'Q11. La cotización abrió una compra');
  perform pg_temp.as_anon();
  perform pg_temp.expect(pg_temp.state(format('select public.quote_course_cart(array[%L::uuid])', pg_temp.id('PL1'))) = '42501',
    'Q11. Sin sesión se pudo cotizar');
  execute 'reset role';
end $$;

-- ===================================================================== Q12. Tope a los intentos de adivinar códigos
-- Al alumno un cupón apagado, futuro o vencido se le contesta igual que uno que no existe. Con 10 intentos fallidos en
-- una hora, el siguiente con cupón contesta too_many_attempts aunque el código sea bueno. Sin cupón se sigue cotizando
do $$
declare
  q jsonb;
  i integer;
begin
  perform pg_temp.as_user('adm');
  perform public.admin_create_coupon('Q12-BUENO', 'percent', 10);
  perform public.admin_update_coupon(public.admin_create_coupon('Q12-APAGADO', 'percent', 10), '{"active": false}'::jsonb);
  execute 'reset role';
  delete from public.coupon_attempts;
  perform pg_temp.as_user('u2');
  q := public.quote_course_cart(array[pg_temp.id('PL2')], 'Q12-APAGADO');
  perform pg_temp.expect(q ->> 'reason' = 'coupon_invalid' and q ->> 'coupon_reason' = 'not_found',
    'Q12. Un cupón apagado debía contestar not_found al alumno');
  for i in 1 .. 9 loop
    q := public.quote_course_cart(array[pg_temp.id('PL2')], 'Q12-NO-' || i::text);
    perform pg_temp.expect(q ->> 'coupon_reason' = 'not_found', 'Q12. Un código inventado debía contestar not_found');
  end loop;
  q := public.quote_course_cart(array[pg_temp.id('PL2')], 'Q12-BUENO');
  perform pg_temp.expect(q ->> 'reason' = 'coupon_invalid' and q ->> 'coupon_reason' = 'too_many_attempts',
    'Q12. Después de 10 intentos fallidos debía contestar too_many_attempts');
  q := public.quote_course_cart(array[pg_temp.id('PL2')]);
  perform pg_temp.expect(q ->> 'ok' = 'true', 'Q12. Sin cupón se debía seguir cotizando');
  -- El tope es por alumno. Otro alumno usa el cupón bueno sin problema
  perform pg_temp.as_user('u1');
  q := public.quote_course_cart(array[pg_temp.id('PL2')], 'Q12-BUENO');
  perform pg_temp.expect(q ->> 'ok' = 'true', 'Q12. El tope de un alumno no debía frenar a otro');
  -- Nadie de la API lee ni escribe la tabla de intentos
  perform pg_temp.expect(pg_temp.state('select count(*) from public.coupon_attempts') = '42501',
    'Q12. Un alumno leyó la tabla de intentos');
  execute 'reset role';
  perform pg_temp.expect((select count(*) from public.coupon_attempts where user_id = pg_temp.id('u2')) = 10,
    'Q12. Debían quedar 10 intentos anotados');
  -- Pasada la hora el alumno vuelve a poder usar un cupón
  update public.coupon_attempts set attempted_at = now() - interval '61 minutes' where user_id = pg_temp.id('u2');
  perform pg_temp.as_user('u2');
  q := public.quote_course_cart(array[pg_temp.id('PL2')], 'Q12-BUENO');
  perform pg_temp.expect(q ->> 'ok' = 'true', 'Q12. Pasada la hora el cupón bueno debía aplicar');
  execute 'reset role';
end $$;
rollback;

select 'TODAS LAS PRUEBAS DE CUPONES PASARON' as resultado;
