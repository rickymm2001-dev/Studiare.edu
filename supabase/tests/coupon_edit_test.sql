-- Pruebas de editar y eliminar un cupón (migración 20270111000002_coupon_edit.sql). Corre sobre la misma base que las
-- demás, con usuarios y catálogo propios (prefijo b8) y dentro de una sola transacción que se deshace al final. Los montos
-- son datos de prueba, no precios reales. Prueba
--   E1  permisos por rol y sin sesión
--   E2  el código nuevo lleva de 4 a 15 letras o números, y uno viejo con guion sigue sirviendo y se puede editar
--   E3  editar tipo, valor, vigencia, topes y alcance, con su bitácora
--   E4  rechazos. El código, datos mal formados, un cupón que no existe
--   E5  una edición solo afecta compras nuevas. La orden pagada y la compra abierta conservan su descuento
--   E6  por fuera de la función nada de eso cambia
--   E7  eliminar. No se lista, no se acepta, no se edita, conserva sus usos y su código queda ocupado
\set ON_ERROR_STOP on

create or replace function pg_temp.id(k text) returns uuid language plpgsql immutable as $$
declare
  v text := '{
    "adm": "b8000000-0000-0000-0000-0000000000a1", "in1": "b8000000-0000-0000-0000-0000000000b1",
    "u1": "b8000000-0000-0000-0000-0000000000c1", "u2": "b8000000-0000-0000-0000-0000000000c2",
    "u3": "b8000000-0000-0000-0000-0000000000c3",
    "S1": "b8100000-0000-0000-0000-000000000001", "S2": "b8100000-0000-0000-0000-000000000002",
    "P1": "b8400000-0000-0000-0000-000000000001", "P2": "b8400000-0000-0000-0000-000000000002"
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

-- Lo que contesta la base al admin con un cambio. ok y el valor, o el código del error
create or replace function pg_temp.edit(c uuid, patch jsonb) returns text language plpgsql as $$
declare
  v boolean;
begin
  perform pg_temp.as_user('adm');
  begin
    v := public.admin_update_coupon(c, patch);
  exception when others then
    execute 'reset role';
    return sqlstate;
  end;
  execute 'reset role';
  return v::text;
end $$;

-- El descuento de un producto para un alumno con un código, o el motivo
create or replace function pg_temp.off(u text, p text, code text) returns text language sql as $$
  select coalesce(r ->> 'coupon_reason', r ->> 'reason', r ->> 'discount_total_mxn')
  from (select public.course_cart_lines(pg_temp.id(u), array[pg_temp.id(p)], code, null) as r) x
$$;

begin;

-- ===================================================================== Preparación, como dueño de la base
insert into auth.users (id, email, raw_user_meta_data) values
  (pg_temp.id('adm'), 'b8-admin@x.mx', '{"alias":"B8 Admin"}'),
  (pg_temp.id('in1'), 'b8-instructor@x.mx', '{"alias":"B8 Instructor"}'),
  (pg_temp.id('u1'), 'b8-alumno1@x.mx', '{"alias":"B8 Alumno 1"}'),
  (pg_temp.id('u2'), 'b8-alumno2@x.mx', '{"alias":"B8 Alumno 2"}'),
  (pg_temp.id('u3'), 'b8-alumno3@x.mx', '{"alias":"B8 Alumno 3"}');
update public.user_roles set role = 'admin' where user_id = pg_temp.id('adm');
update public.user_roles set role = 'instructor' where user_id = pg_temp.id('in1');
insert into public.subjects (id, slug, title, instructor_id, status, position) values
  (pg_temp.id('S1'), 'b8-materia-1', 'B8 Materia Uno', pg_temp.id('in1'), 'published', 1),
  (pg_temp.id('S2'), 'b8-materia-2', 'B8 Materia Dos', pg_temp.id('in1'), 'published', 2);
insert into public.products (id, kind, lesson_id, block_id, subject_id, plan, access_months, visible) values
  (pg_temp.id('P1'), 'subject', null, null, pg_temp.id('S1'), null, 12, true),
  (pg_temp.id('P2'), 'subject', null, null, pg_temp.id('S2'), null, 12, true);
insert into public.product_prices (product_id, amount_mxn, billing) values
  (pg_temp.id('P1'), 200.00, 'one_time'), (pg_temp.id('P2'), 100.00, 'one_time');

create temp table c (k text primary key, id uuid);
select pg_temp.as_user('adm');
select set_config('b8.uno', public.admin_create_coupon('prueba2027', 'percent', 10)::text, true);
reset role;
insert into c values ('uno', current_setting('b8.uno')::uuid);

-- ===================================================================== E1. Permisos
do $$
declare
  s text;
  k text;
begin
  perform pg_temp.expect(
    has_function_privilege('authenticated', 'public.admin_remove_coupon(uuid)', 'execute')
    and not has_function_privilege('anon', 'public.admin_remove_coupon(uuid)', 'execute')
    and not has_function_privilege('service_role', 'public.admin_remove_coupon(uuid)', 'execute')
    and not has_function_privilege('authenticated', 'public.coupon_check(text, numeric, integer, integer, text, uuid[], uuid[])', 'execute')
    and not has_function_privilege('service_role', 'public.coupon_check(text, numeric, integer, integer, text, uuid[], uuid[])', 'execute'),
    'E1. Los permisos de las funciones no son los esperados');
  foreach s in array array[
    format('select public.admin_remove_coupon(%L)', current_setting('b8.uno')),
    format($q$select public.admin_update_coupon(%L, '{"value": 50}')$q$, current_setting('b8.uno'))] loop
    foreach k in array array['u1', 'in1'] loop
      perform pg_temp.as_user(k);
      perform pg_temp.expect(pg_temp.state(s) = '42501', 'E1. ' || k || ' debía recibir 42501 en ' || s);
      reset role;
    end loop;
    perform pg_temp.as_no_session();
    perform pg_temp.expect(pg_temp.state(s) = '28000', 'E1. Sin sesión debía recibir 28000 en ' || s);
    reset role;
    perform pg_temp.as_anon();
    perform pg_temp.expect(pg_temp.state(s) = '42501', 'E1. anon debía recibir 42501 en ' || s);
    reset role;
  end loop;
end $$;

-- ===================================================================== E2. La forma del código
select pg_temp.as_user('adm');
select pg_temp.expect(pg_temp.state(format($q$select public.admin_create_coupon(%L, 'percent', 10)$q$, x.code)) = x.want,
    'E2. ' || x.code || ' debía dar ' || x.want)
  from (values ('ABC', '22023'), ('CON-GUION', '22023'), ('CON ESPACIO', '22023'), ('CAFÉ2027', '22023'),
    ('A23456789012345', 'ok'), ('A234567890123456', '22023'), ('B234', 'ok'), ('  minus2027 ', 'ok'),
    ('PRUEBA2027', '23505')) as x(code, want);
reset role;
-- Uno de antes, con guion y más largo. Sigue aplicando y se edita igual
insert into public.coupons (id, code, kind, percent_off, created_by)
  values ('b8500000-0000-0000-0000-000000000001', 'CODIGO-DE-ANTES-2026', 'percent', 5, pg_temp.id('adm'));
insert into c values ('viejo', 'b8500000-0000-0000-0000-000000000001');
select pg_temp.expect(pg_temp.off('u1', 'P1', 'codigo-de-antes-2026') = '10.00', 'E2. El código de antes debía seguir sirviendo');
select pg_temp.expect(pg_temp.edit('b8500000-0000-0000-0000-000000000001', '{"value": 20}') = 'true', 'E2. El código de antes debía poder editarse');
select pg_temp.expect(pg_temp.off('u1', 'P1', 'CODIGO-DE-ANTES-2026') = '40.00', 'E2. La edición del código de antes no se aplicó');

-- ===================================================================== E3. Editar
do $$
declare
  v uuid := (select id from c where k = 'uno');
  v_row public.coupons%rowtype;
begin
  perform pg_temp.expect(pg_temp.off('u1', 'P1', 'PRUEBA2027') = '20.00', 'E3. El cupón de partida debía dar 20');
  -- De porcentaje a pesos, solo para la materia dos, con todo lo demás
  perform pg_temp.expect(pg_temp.edit(v, jsonb_build_object('kind', 'fixed', 'value', 35.5, 'validFrom', now() - interval '2 days',
      'validUntil', now() + interval '10 days', 'maxRedemptions', 7, 'maxPerUser', 2, 'scope', 'subjects', 'productIds', '[]'::jsonb,
      'subjectIds', jsonb_build_array(pg_temp.id('S2')), 'note', 'nota de prueba', 'active', true)) = 'true', 'E3. El cambio debía aplicarse');
  select * into v_row from public.coupons where id = v;
  perform pg_temp.expect(v_row.code = 'PRUEBA2027' and v_row.kind = 'fixed' and v_row.amount_off_mxn = 35.5
    and v_row.percent_off is null and v_row.valid_from = now() - interval '2 days' and v_row.valid_until = now() + interval '10 days'
    and v_row.max_redemptions = 7 and v_row.max_per_user = 2 and v_row.scope = 'subjects' and v_row.active,
    'E3. El cupón no quedó como se pidió');
  perform pg_temp.expect(pg_temp.off('u1', 'P2', 'PRUEBA2027') = '35.50' and pg_temp.off('u1', 'P1', 'PRUEBA2027') = 'not_applicable',
    'E3. El alcance nuevo no se aplicó');
  perform pg_temp.expect((select a.detail ->> 'code' = 'PRUEBA2027' and a.detail -> 'before' ->> 'kind' = 'percent'
      and (a.detail -> 'before' ->> 'value')::numeric = 10 and a.detail -> 'changes' ->> 'kind' = 'fixed'
      and a.detail -> 'changes' ->> 'targets' = '1' and a.detail -> 'changes' ->> 'note' = 'cambió'
    from public.admin_course_actions a where a.action = 'coupon_updated' and a.target_id = v::text), 'E3. La bitácora no guardó el cambio');
  -- Lo mismo otra vez no es un cambio
  perform pg_temp.expect(pg_temp.edit(v, jsonb_build_object('kind', 'fixed', 'value', 35.5, 'subjectIds', jsonb_build_array(pg_temp.id('S2'))))
    = 'false', 'E3. Un cambio sin diferencia debía dar false');
  -- Solo la lista, y luego de vuelta a todo sin mandar listas
  perform pg_temp.expect(pg_temp.edit(v, jsonb_build_object('subjectIds', jsonb_build_array(pg_temp.id('S1'), pg_temp.id('S2')))) = 'true', 'E3. La lista nueva debía aceptarse');
  perform pg_temp.expect((select count(*) = 2 from public.coupon_targets where coupon_id = v), 'E3. La lista nueva debía reemplazar a la anterior');
  perform pg_temp.expect(pg_temp.edit(v, jsonb_build_object('scope', 'products', 'productIds', jsonb_build_array(pg_temp.id('P1')))) = 'true',
    'E3. Cambiar de materias a productos debía aceptarse');
  perform pg_temp.expect((select count(*) = 1 and bool_and(product_id = pg_temp.id('P1')) from public.coupon_targets where coupon_id = v),
    'E3. Cambiar de materias a productos debía dejar solo el producto');
  perform pg_temp.expect(pg_temp.edit(v, '{"scope": "all", "validFrom": null, "validUntil": null, "maxRedemptions": null}') = 'true',
    'E3. Volver a todo debía aceptarse');
  perform pg_temp.expect(not exists (select 1 from public.coupon_targets where coupon_id = v)
    and (select valid_from = now() and valid_until is null and max_redemptions is null from public.coupons where id = v),
    'E3. Volver a todo debía quitar la lista, el fin y el tope');
  -- La lista del admin trae lo que cubre cada uno
  perform pg_temp.edit(v, jsonb_build_object('scope', 'subjects', 'subjectIds', jsonb_build_array(pg_temp.id('S1'))));
  perform pg_temp.as_user('adm');
  perform pg_temp.expect((select targets = jsonb_build_array(jsonb_build_object('product_id', null, 'subject_id', pg_temp.id('S1')))
    from public.admin_list_coupons() where id = v), 'E3. La lista debía traer la materia que cubre');
  reset role;
  perform pg_temp.edit(v, '{"scope": "all"}');
end $$;

-- ===================================================================== E4. Rechazos
select pg_temp.expect(pg_temp.edit((select id from c where k = 'uno'), x.patch::jsonb) = '22023', 'E4. Se aceptó ' || x.patch)
  from (values ('{"code": "OTRO2027"}'), ('{"value": 0}'), ('{"value": "20"}'), ('{"kind": "percent"}'), ('{"kind": "percent", "value": 100}'),
    ('{"kind": "regalo", "value": 10}'), ('{"value": 10.005}'), ('{"maxPerUser": 0}'), ('{"maxPerUser": null}'), ('{"maxRedemptions": -1}'),
    ('{"scope": "products"}'), ('{"scope": "subjects", "subjectIds": []}'), ('{"productIds": ["b8400000-0000-0000-0000-000000000001"]}'),
    ('{"scope": "products", "productIds": ["no-es-un-id"]}'), ('{"scope": "products", "productIds": ["b8400000-0000-0000-0000-00000000ffff"]}'),
    ('{"scope": "products", "productIds": [null]}'), ('{"validFrom": "ayer"}'), ('{"validUntil": "2001-01-01T00:00:00Z"}'),
    ('{"removedAt": null}'), ('[]')) as x(patch);
select pg_temp.expect(pg_temp.edit(gen_random_uuid(), '{"value": 10}') = '22023', 'E4. Se editó un cupón que no existe');
select pg_temp.expect((select kind = 'fixed' and amount_off_mxn = 35.5 and scope = 'all' from public.coupons c2 where c2.id = (select id from c where k = 'uno')),
  'E4. Un rechazo dejó algo cambiado');

-- ===================================================================== E5. Solo compras nuevas
do $$
declare
  v uuid := (select id from c where k = 'uno');
  v_paid jsonb;
  v_open jsonb;
  r jsonb;
begin
  -- u1 paga con 35.50 de descuento y u2 deja su compra abierta con sesión de pago
  v_paid := public.open_course_checkout(pg_temp.id('u1'), array[pg_temp.id('P1')], 'card', 'PRUEBA2027', 16450);
  r := public.settle_course_checkout((v_paid ->> 'checkout_id')::uuid, now(), 'pi_b8_1', 16450, 'mxn', 'evt_b8_1', '{"id":"evt_b8_1"}');
  perform pg_temp.expect(r ->> 'status' = 'paid', 'E5. La compra de u1 debía quedar pagada');
  v_open := public.open_course_checkout(pg_temp.id('u2'), array[pg_temp.id('P1')], 'card', 'PRUEBA2027', 16450);
  perform public.attach_cart_session((v_open ->> 'checkout_id')::uuid, 'cs_test_b8', now() + interval '1 hour');
  perform pg_temp.expect(pg_temp.edit(v, '{"kind": "percent", "value": 50}') = 'true', 'E5. El cambio debía aplicarse');
  perform pg_temp.expect((select discount_mxn = 35.5 and charged_mxn = 164.5 from public.orders where checkout_id = (v_paid ->> 'checkout_id')::uuid)
    and (select discount_mxn = 35.5 from public.coupon_redemptions where checkout_id = (v_paid ->> 'checkout_id')::uuid),
    'E5. Lo ya pagado cambió con la edición');
  -- La compra abierta se paga con el monto que ya tenía
  r := public.settle_course_checkout((v_open ->> 'checkout_id')::uuid, now(), 'pi_b8_2', 16450, 'mxn', 'evt_b8_2', '{"id":"evt_b8_2"}');
  perform pg_temp.expect(r ->> 'status' = 'paid' and (select discount_mxn = 35.5 from public.orders where checkout_id = (v_open ->> 'checkout_id')::uuid),
    'E5. La compra abierta debía pagarse con el descuento que ya tenía');
  -- Una compra nueva usa lo de ahora
  perform pg_temp.expect(pg_temp.off('u3', 'P1', 'PRUEBA2027') = '100.00', 'E5. Una compra nueva debía usar el descuento editado');
end $$;

-- ===================================================================== E6. Por fuera de la función
do $$
declare
  v uuid := (select id from c where k = 'uno');
begin
  perform pg_temp.edit(v, jsonb_build_object('scope', 'products', 'productIds', jsonb_build_array(pg_temp.id('P1'))));
  perform pg_temp.expect(pg_temp.state(format('update public.coupons set percent_off = 90 where id = %L', v)) = '42501', 'E6. Cambió el valor por fuera');
  perform pg_temp.expect(pg_temp.state(format($q$update public.coupons set scope = 'all' where id = %L$q$, v)) = '42501', 'E6. Cambió el alcance por fuera');
  perform pg_temp.expect(pg_temp.state(format('update public.coupons set active = false, removed_at = now() where id = %L', v)) = '42501', 'E6. Se eliminó por fuera');
  perform pg_temp.expect(pg_temp.state(format('delete from public.coupon_targets where coupon_id = %L', v)) = '42501', 'E6. Se borró lo que cubre por fuera');
  perform pg_temp.expect(pg_temp.state(format('update public.coupon_targets set product_id = %L where coupon_id = %L', pg_temp.id('P2'), v)) = '42501',
    'E6. Se cambió lo que cubre por fuera');
  -- Con la puerta abierta para otro cupón tampoco, y el código no cambia ni con la suya
  perform set_config('app.coupon_edit', (select id::text from c where k = 'viejo'), true);
  perform pg_temp.expect(pg_temp.state(format('delete from public.coupon_targets where coupon_id = %L', v)) = '42501', 'E6. La puerta de un cupón abrió otro');
  perform set_config('app.coupon_edit', v::text, true);
  perform pg_temp.expect(pg_temp.state(format($q$update public.coupons set code = 'OTRO2027' where id = %L$q$, v)) = '42501', 'E6. Cambió el código');
  perform pg_temp.expect(pg_temp.state(format('delete from public.coupons where id = %L', v)) = '42501', 'E6. Se borró un cupón');
  perform pg_temp.expect(pg_temp.state('truncate public.coupon_targets') = '42501', 'E6. Se vació lo que cubren los cupones');
  perform set_config('app.coupon_edit', '', true);
  perform pg_temp.as_user('adm');
  perform pg_temp.expect(pg_temp.state(format('update public.coupons set note = null where id = %L', v)) = '42501', 'E6. El admin escribió directo en la tabla');
  reset role;
end $$;

-- ===================================================================== E7. Eliminar
do $$
declare
  v uuid := (select id from c where k = 'uno');
  v_open jsonb;
  r jsonb;
begin
  v_open := public.open_course_checkout(pg_temp.id('u3'), array[pg_temp.id('P1')], 'card', 'PRUEBA2027', 10000);
  perform public.attach_cart_session((v_open ->> 'checkout_id')::uuid, 'cs_test_b8dos', now() + interval '1 hour');
  perform pg_temp.as_user('adm');
  perform pg_temp.expect(public.admin_remove_coupon(v), 'E7. Debía eliminarse');
  perform pg_temp.expect(not public.admin_remove_coupon(v), 'E7. Eliminar otra vez debía dar false');
  perform pg_temp.expect(pg_temp.state(format('select public.admin_remove_coupon(%L)', gen_random_uuid())) = '22023', 'E7. Se eliminó uno que no existe');
  perform pg_temp.expect(not exists (select 1 from public.admin_list_coupons() l where l.id = v)
    and exists (select 1 from public.admin_list_coupons() l where l.id = 'b8500000-0000-0000-0000-000000000001'), 'E7. La lista debía traer solo los que siguen');
  perform pg_temp.expect(pg_temp.state($q$select public.admin_create_coupon('PRUEBA2027', 'percent', 10)$q$) = '23505', 'E7. El código debía quedar ocupado');
  reset role;
  perform pg_temp.expect(pg_temp.off('u1', 'P2', 'PRUEBA2027') = 'inactive', 'E7. Un cupón eliminado debía dejar de aceptarse');
  perform pg_temp.expect(pg_temp.edit(v, '{"active": true}') = '22023', 'E7. Un cupón eliminado se pudo prender');
  perform pg_temp.expect(pg_temp.state(format('update public.coupons set note = null where id = %L', v)) = '42501', 'E7. Un cupón eliminado cambió');
  perform pg_temp.expect((select removed_at is not null and not active and percent_off = 50 from public.coupons where id = v)
    and (select count(*) = 2 from public.coupon_redemptions where coupon_id = v) and exists (select 1 from public.coupon_targets where coupon_id = v),
    'E7. Eliminar debía conservar el cupón, lo que cubría y sus usos');
  perform pg_temp.expect((select count(*) = 1 and bool_and(a.actor_id = pg_temp.id('adm') and a.detail ->> 'code' = 'PRUEBA2027' and a.detail ->> 'uses' = '2')
    from public.admin_course_actions a where a.action = 'coupon_removed' and a.target_id = v::text), 'E7. Faltó el renglón de la bitácora');
  -- La compra que estaba abierta se paga con su descuento
  r := public.settle_course_checkout((v_open ->> 'checkout_id')::uuid, now(), 'pi_b8_3', 10000, 'mxn', 'evt_b8_3', '{"id":"evt_b8_3"}');
  perform pg_temp.expect(r ->> 'status' = 'paid' and (select count(*) = 3 from public.coupon_redemptions where coupon_id = v),
    'E7. La compra abierta debía pagarse con su descuento');
end $$;

rollback;

\echo 'TODAS LAS PRUEBAS DE EDITAR CUPONES PASARON'
