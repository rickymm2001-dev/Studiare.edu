-- Pruebas de las funciones, las reglas y la bitácora global del administrador (migración
-- 20270121000005_admin_settings_panel.sql). Corre sobre la misma base que las demás, con usuarios y catálogo propios
-- (prefijo 0c) y dentro de una sola transacción que se deshace al final. Los montos son datos de prueba de esta
-- transacción, no precios reales. Las pruebas de antes dejan renglones en la bitácora, así que cada conteo va acotado a
-- los usuarios de aquí. Prueba
--   P1  permisos por rol de las tres funciones del panel y que las ayudas no se ejecutan por la API
--   F1  prender y apagar una bandera, sin pisar las demás, con su renglón en la bitácora
--   F2  banderas que el panel no cambia y datos mal escritos
--   R1  cambiar campos de una regla, conservar los demás, con su renglón y sus números
--   R2  campos, tipos, rangos y claves que la base rechaza, y la regla cruzada de los topes
--   R3  la devolución se guarda como entero y la política se sigue leyendo
--   R4  del carrito solo cambia cuántas cosas caben, sin tocar sus montos, y el aviso de vencimiento se prende y se
--       apaga con su renglón, sin encolar ningún correo al guardar
--   T1  el rastro de la escritura directa del panel, sin textos, y que sin sesión de la API no deja renglón
--   B1  la bitácora global. Quién, qué, sobre qué, sin correos, por tipo, por fechas y por páginas
--   B2  filtros mal escritos
--   L1  leer la bitácora no deja renglón y la bitácora sigue siendo solo de agregar
\set ON_ERROR_STOP on

create or replace function pg_temp.id(k text) returns uuid language plpgsql immutable as $$
declare
  v text := '{
    "adm": "0c000000-0000-0000-0000-0000000000a1", "in1": "0c000000-0000-0000-0000-0000000000b1",
    "u1": "0c000000-0000-0000-0000-0000000000c1", "u2": "0c000000-0000-0000-0000-0000000000c2",
    "S1": "0c100000-0000-0000-0000-000000000001", "B1": "0c200000-0000-0000-0000-000000000001",
    "L1": "0c300000-0000-0000-0000-000000000001", "PS1": "0c400000-0000-0000-0000-000000000001"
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

-- Lo mismo, como el usuario k. Deja el rol como estaba
create or replace function pg_temp.state_as(k text, stmt text) returns text language plpgsql as $$
declare
  v text;
begin
  perform pg_temp.as_user(k);
  v := pg_temp.state(stmt);
  execute 'reset role';
  return v;
end $$;

-- Prende o apaga una bandera como el admin. Devuelve el objeto de banderas
create or replace function pg_temp.flag(p_flag text, p_enabled boolean) returns jsonb language plpgsql as $$
declare
  v jsonb;
begin
  perform pg_temp.as_user('adm');
  v := public.admin_set_feature_flag(p_flag, p_enabled);
  execute 'reset role';
  return v;
end $$;

-- Cambia una regla como el admin. Devuelve el valor como quedó
create or replace function pg_temp.rule(p_key text, p_patch jsonb) returns jsonb language plpgsql as $$
declare
  v jsonb;
begin
  perform pg_temp.as_user('adm');
  v := public.admin_update_setting(p_key, p_patch);
  execute 'reset role';
  return v;
end $$;

-- La bitácora global, como la pide el admin. Un arreglo con un objeto por renglón
create or replace function pg_temp.log(
  p_group text default null, p_from date default null, p_to date default null,
  p_limit integer default 100, p_offset integer default 0
) returns jsonb language plpgsql as $$
declare
  v jsonb;
begin
  perform pg_temp.as_user('adm');
  select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) into v
    from public.admin_action_log(p_group, p_from, p_to, p_limit, p_offset) x;
  execute 'reset role';
  return v;
end $$;

-- Los renglones de la bitácora del panel que dejó el admin de aquí, de un tipo
create or replace function pg_temp.rows_of(p_action text, p_target text default null) returns bigint
language sql as $$
  select count(*) from public.admin_course_actions a
  where a.actor_id = pg_temp.id('adm') and a.action = p_action and (p_target is null or a.target_id = p_target)
$$;

-- El último renglón de un tipo que dejó el admin de aquí
create or replace function pg_temp.last_detail(p_action text, p_target text) returns jsonb language sql as $$
  select a.detail from public.admin_course_actions a
  where a.actor_id = pg_temp.id('adm') and a.action = p_action and a.target_id = p_target
  order by a.id desc limit 1
$$;

begin;

-- ===================================================================== Preparación, como dueño de la base
insert into auth.users (id, email, raw_user_meta_data) values
  (pg_temp.id('adm'), '0c-admin@x.mx', '{"alias":"0C Admin"}'),
  (pg_temp.id('in1'), '0c-instructor@x.mx', '{"alias":"0C Instructor"}'),
  (pg_temp.id('u1'), '0c-alumno1@x.mx', '{"alias":"0C Alumno 1"}'),
  (pg_temp.id('u2'), '0c-alumno2@x.mx', '{"alias":"0C Alumno 2"}');
update public.user_roles set role = 'admin' where user_id = pg_temp.id('adm');
update public.user_roles set role = 'instructor' where user_id = pg_temp.id('in1');

insert into public.subjects (id, slug, title, instructor_id, status, position) values
  (pg_temp.id('S1'), '0c-materia-1', '0C Materia Uno', pg_temp.id('in1'), 'published', 1);
insert into public.blocks (id, subject_id, slug, title, status, position) values
  (pg_temp.id('B1'), pg_temp.id('S1'), '0c-bloque-1', '0C Bloque Uno', 'published', 1);
insert into public.lessons (id, block_id, title, status, position) values
  (pg_temp.id('L1'), pg_temp.id('B1'), '0C Clase Uno', 'published', 1);
insert into public.products (id, kind, lesson_id, block_id, subject_id, plan, access_months, visible) values
  (pg_temp.id('PS1'), 'subject', null, null, pg_temp.id('S1'), null, 12, true);

-- Las reglas con valores conocidos, puestas como dueño de la base (sin rol de la API no dejan renglón)
insert into public.platform_settings (key, value) values
  ('device_policy', '{"requireCode":true,"blockSwitching":false,"releaseAlertAfter":3,"windowHours":24,"sessionChurnAfter":10,"manyDevicesAfter":4}'),
  ('waitlist_limits', '{"perIpPerHour": 5, "globalPerHour": 5000}'),
  ('course_refunds', '{"windowDays": 7, "maxWatchedPercent": 10, "timezone": "America/Mexico_City", "manualTransferMethods": ["oxxo"], "refundingStaleDays": 3}'),
  ('course_cart', '{"maxItems": 10, "minChargeMxn": 15, "minLineMxn": null, "oxxoMaxMxn": 350}'),
  ('course_expiry_emails', '{"enabled": false, "includeMigration": false}')
  on conflict (key) do update set value = excluded.value;
select pg_temp.expect(
  (select count(*) from public.admin_course_actions a where a.action in ('feature_flag_set', 'setting_updated')
    and a.actor_id = pg_temp.id('adm')) = 0,
  'T1. Escribir como dueño de la base no debe dejar renglón');

-- ===================================================================== P1. Permisos
do $$
declare
  c text;
  k text;
  r text;
  calls text[] := array[
    $q$select public.admin_set_feature_flag('blog', true)$q$,
    $q$select public.admin_update_setting('waitlist_limits', '{"perIpPerHour": 6}')$q$,
    $q$select * from public.admin_action_log()$q$
  ];
  before_n bigint := (select count(*) from public.admin_course_actions);
  before_v text := (select md5(string_agg(s.key || s.value::text, ',' order by s.key)) from public.platform_settings s);
begin
  foreach k in array array['u1', 'in1'] loop
    foreach c in array calls loop
      r := pg_temp.state_as(k, c);
      perform pg_temp.expect(r = '42501', format('P1. %s debía recibir 42501 en %s y recibió %s', k, c, r));
    end loop;
  end loop;
  perform pg_temp.as_no_session();
  foreach c in array calls loop
    r := pg_temp.state(c);
    perform pg_temp.expect(r = '28000', format('P1. Sin usuario debía recibir 28000 en %s y recibió %s', c, r));
  end loop;
  execute 'reset role';
  perform pg_temp.as_anon();
  foreach c in array calls loop
    r := pg_temp.state(c);
    perform pg_temp.expect(r = '42501', format('P1. anon debía recibir 42501 en %s y recibió %s', c, r));
  end loop;
  execute 'reset role';
  -- Las ayudas no se ejecutan por la API, ni siquiera el admin
  foreach c in array array[
    $q$select public.admin_panel_flags()$q$, $q$select public.admin_setting_rules()$q$,
    $q$select public.admin_action_group('price_added')$q$, $q$select public.admin_log_uuid('x')$q$,
    $q$select public.admin_log_target_label('price_added', 'x', '{}')$q$
  ] loop
    r := pg_temp.state_as('adm', c);
    perform pg_temp.expect(r = '42501', format('P1. La ayuda %s no debe ejecutarse por la API, %s', c, r));
  end loop;
  perform pg_temp.expect((select count(*) from public.admin_course_actions) = before_n,
    'P1. Una llamada rechazada dejó renglones en la bitácora');
  perform pg_temp.expect(before_v = (select md5(string_agg(s.key || s.value::text, ',' order by s.key))
    from public.platform_settings s), 'P1. Una llamada rechazada cambió un ajuste');
end $$;

-- ===================================================================== F1. Prender y apagar una bandera
do $$
declare
  v_before jsonb := coalesce((select value from public.platform_settings where key = 'feature_flags'), '{}'::jsonb);
  v jsonb;
begin
  -- Se parte de apagada, sin importar lo que dejaron las pruebas de antes
  perform pg_temp.flag('courseCart', false);
  v := pg_temp.flag('courseCart', true);
  perform pg_temp.expect(v -> 'courseCart' = 'true'::jsonb, 'F1. La bandera debía quedar prendida');
  perform pg_temp.expect((v - 'courseCart') = (v_before - 'courseCart'),
    'F1. Prender una bandera no debe tocar las demás');
  perform pg_temp.expect(
    (select value from public.platform_settings where key = 'feature_flags') = v,
    'F1. Lo que devuelve la función debe ser lo guardado');
  perform pg_temp.expect(pg_temp.last_detail('feature_flag_set', 'courseCart') -> 'enabled' = 'true'::jsonb
    and pg_temp.last_detail('feature_flag_set', 'courseCart') -> 'before' = 'false'::jsonb,
    'F1. El renglón de la bandera no quedó como se esperaba, '
      || coalesce(pg_temp.last_detail('feature_flag_set', 'courseCart')::text, 'nada'));
end $$;

-- Prender lo que ya está prendido no escribe ni deja renglón
do $$
declare
  v_rows bigint := pg_temp.rows_of('feature_flag_set');
  v_at timestamptz := (select updated_at from public.platform_settings where key = 'feature_flags');
begin
  perform pg_temp.flag('courseCart', true);
  perform pg_temp.expect(pg_temp.rows_of('feature_flag_set') = v_rows, 'F1. Repetir el valor dejó otro renglón');
  perform pg_temp.expect((select updated_at from public.platform_settings where key = 'feature_flags') = v_at,
    'F1. Repetir el valor volvió a escribir');
  perform pg_temp.flag('courseCart', false);
  perform pg_temp.expect(pg_temp.rows_of('feature_flag_set') = v_rows + 1
    and pg_temp.last_detail('feature_flag_set', 'courseCart') -> 'enabled' = 'false'::jsonb,
    'F1. Apagar la bandera debía dejar un renglón');
end $$;

-- ===================================================================== F2. Lo que el panel no cambia
select pg_temp.expect(pg_temp.state_as('adm', format('select public.admin_set_feature_flag(%L, true)', f)) = '22023',
  'F2. El panel no debe cambiar la bandera ' || f)
  from unnest(array['requireMfa', 'demoTools', 'enarmArea', 'demoBank', 'cloudBank', 'freeTrial', 'noExiste', '']) f;
select pg_temp.expect(pg_temp.state_as('adm', 'select public.admin_set_feature_flag(null, true)') = '22023'
  and pg_temp.state_as('adm', $q$select public.admin_set_feature_flag('blog', null)$q$) = '22023',
  'F2. Sin bandera o sin valor debía rechazarse');
select pg_temp.expect(pg_temp.rows_of('feature_flag_set', 'requireMfa') = 0
  and pg_temp.rows_of('feature_flag_set', 'enarmArea') = 0,
  'F2. Una bandera rechazada no debía dejar renglón');

-- ===================================================================== R1. Cambiar una regla
do $$
declare
  v jsonb;
  d jsonb;
begin
  v := pg_temp.rule('device_policy', '{"windowHours": 48, "blockSwitching": true}');
  perform pg_temp.expect(v = '{"requireCode":true,"blockSwitching":true,"releaseAlertAfter":3,"windowHours":48,"sessionChurnAfter":10,"manyDevicesAfter":4}'::jsonb,
    'R1. La regla no quedó como se esperaba, ' || v::text);
  perform pg_temp.expect((select r.window_hours = 48 and r.block_switching and r.require_code
    from public.device_rules() r), 'R1. device_rules no leyó lo guardado');
  d := pg_temp.last_detail('setting_updated', 'device_policy');
  perform pg_temp.expect(pg_temp.rows_of('setting_updated', 'device_policy') = 1
    and d -> 'changes' -> 'windowHours' = '{"from": 24, "to": 48}'::jsonb
    and d -> 'changes' -> 'blockSwitching' = '{"from": false, "to": true}'::jsonb
    and d -> 'fields' = '[]'::jsonb and (d ->> 'changed')::integer = 2,
    'R1. El renglón de la regla no quedó como se esperaba, ' || coalesce(d::text, 'nada'));
  -- Guardar lo mismo no escribe ni deja renglón
  perform pg_temp.rule('device_policy', '{"windowHours": 48}');
  perform pg_temp.expect(pg_temp.rows_of('setting_updated', 'device_policy') = 1,
    'R1. Guardar lo mismo dejó otro renglón');
end $$;

-- ===================================================================== R2. Lo que la base rechaza
select pg_temp.expect(pg_temp.state_as('adm', format('select public.admin_update_setting(%L, %L::jsonb)', k, p))
  = '22023', format('R2. Debía rechazar %s en %s', p, k))
  from (values
    -- Claves que el panel no cambia, las de dinero entre ellas
    ('plans', '{"x": 1}'), ('commissions', '{"x": 1}'), ('credits', '{"x": 1}'), ('billing_rules', '{"x": 1}'),
    ('course_checkout', '{"x": 1}'), ('feature_flags', '{"blog": true}'), ('registration_open', '{"value": true}'),
    ('no_existe', '{"x": 1}'),
    -- Campos que no existen, ni los que la regla tiene pero el panel no toca
    ('device_policy', '{"maxDevices": 3}'), ('course_refunds', '{"timezone": "UTC"}'),
    ('course_refunds', '{"manualTransferMethods": []}'),
    -- Tipos que no tocan
    ('device_policy', '{"requireCode": 1}'), ('device_policy', '{"windowHours": "48"}'),
    ('device_policy', '{"windowHours": true}'), ('device_policy', '{"windowHours": null}'),
    -- Fuera de rango y con decimales
    ('device_policy', '{"windowHours": 0}'), ('device_policy', '{"windowHours": 169}'),
    ('device_policy', '{"windowHours": 24.5}'), ('device_policy', '{"manyDevicesAfter": 1}'),
    ('playback_binge_policy', '{"ratioPercent": 19}'), ('playback_binge_policy', '{"ratioPercent": 101}'),
    ('playback_binge_policy', '{"absoluteLessons": 4}'), ('playback_binge_policy', '{"cooldownDays": 91}'),
    ('course_refunds', '{"windowDays": -1}'), ('course_refunds', '{"windowDays": 61}'),
    ('course_refunds', '{"maxWatchedPercent": 0}'), ('course_refunds', '{"maxWatchedPercent": 101}'),
    ('waitlist_limits', '{"perIpPerHour": 0}'), ('alumni_review_limits', '{"globalPerHour": 99}'),
    -- Del carrito solo cuántas cosas caben, hasta lo que la página deja juntar. Sus montos no se tocan desde aquí
    ('course_cart', '{"maxItems": 0}'), ('course_cart', '{"maxItems": 11}'), ('course_cart', '{"maxItems": 2.5}'),
    ('course_cart', '{"minChargeMxn": 1}'), ('course_cart', '{"minLineMxn": 1}'), ('course_cart', '{"oxxoMaxMxn": 1}'),
    ('course_cart', '{"maxItems": 5, "minChargeMxn": 1}'),
    -- El aviso de vencimiento es de sí o no, y no acepta campos que la tarea no lee
    ('course_expiry_emails', '{"enabled": 1}'), ('course_expiry_emails', '{"enabled": "true"}'),
    ('course_expiry_emails', '{"includeMigration": null}'), ('course_expiry_emails', '{"days": 30}'),
    -- Un campo bueno no deja pasar a uno malo
    ('device_policy', '{"windowHours": 72, "sessionChurnAfter": 1}'),
    -- Sin cambios o que no es un objeto
    ('device_policy', '{}'), ('device_policy', '[]'), ('device_policy', '3'),
    -- El tope total no puede quedar debajo del tope por persona
    ('waitlist_limits', '{"perIpPerHour": 500, "globalPerHour": 100}')
  ) t(k, p);
select pg_temp.expect(pg_temp.state_as('adm', $q$select public.admin_update_setting('device_policy', null)$q$)
  = '22023' and pg_temp.state_as('adm', $q$select public.admin_update_setting(null, '{"x": 1}')$q$) = '22023',
  'R2. Sin clave o sin cambios debía rechazarse');
select pg_temp.expect(
  (select value from public.platform_settings where key = 'device_policy') ->> 'windowHours' = '48'
  and (select value from public.platform_settings where key = 'waitlist_limits')
    = '{"perIpPerHour": 5, "globalPerHour": 5000}'::jsonb
  and pg_temp.rows_of('setting_updated', 'waitlist_limits') = 0,
  'R2. Un cambio rechazado no debía guardar nada');
-- La regla cruzada mira el valor que queda, no solo lo que llega
do $$
begin
  perform pg_temp.rule('waitlist_limits', '{"globalPerHour": 100}');
  perform pg_temp.expect(pg_temp.state_as('adm',
    $q$select public.admin_update_setting('waitlist_limits', '{"perIpPerHour": 101}')$q$) = '22023',
    'R2. La regla cruzada de los topes no se aplicó sobre el valor guardado');
  perform pg_temp.expect((select r.per_ip_max = 5 and r.global_max = 100 from public.course_waitlist_limits() r),
    'R2. course_waitlist_limits no leyó lo guardado');
end $$;

-- ===================================================================== R3. La devolución, como entero
do $$
declare
  v jsonb;
begin
  v := pg_temp.rule('course_refunds', '{"windowDays": 10.0, "maxWatchedPercent": 15}');
  perform pg_temp.expect(v ->> 'windowDays' = '10' and v ->> 'maxWatchedPercent' = '15'
    and v ->> 'timezone' = 'America/Mexico_City' and v -> 'manualTransferMethods' = '["oxxo"]'::jsonb
    and v ->> 'refundingStaleDays' = '3', 'R3. La devolución no quedó como se esperaba, ' || v::text);
  perform pg_temp.expect(public.course_refund_settings() ->> 'windowDays' = '10'
    and (public.course_refund_settings() ->> 'maxWatchedPercent')::numeric = 15,
    'R3. course_refund_settings dejó de leer la política');
end $$;
-- Sin la fila de la política el panel no la inventa
delete from public.platform_settings where key = 'course_refunds';
select pg_temp.expect(pg_temp.state_as('adm',
  $q$select public.admin_update_setting('course_refunds', '{"windowDays": 7}')$q$) = '22023'
  and not exists (select 1 from public.platform_settings where key = 'course_refunds'),
  'R3. Sin la política en la base, el panel no debe crearla');
-- Una regla sin fila sí se crea, porque todos sus campos tienen respaldo
delete from public.platform_settings where key = 'alumni_review_limits';
select pg_temp.expect(pg_temp.rule('alumni_review_limits', '{"perIpPerHour": 30}') = '{"perIpPerHour": 30}'::jsonb,
  'R3. Una regla sin fila debía crearse con el campo que llegó');
-- En otra sentencia, porque la lectura estable no ve lo que se escribió dentro de la misma
select pg_temp.expect((select r.per_ip_max = 30 from public.alumni_review_limits() r),
  'R3. La regla recién creada debía leerse desde alumni_review_limits');

-- ===================================================================== R4. El carrito y el aviso de vencimiento
-- Lo rechazado en R2 no dejó nada
select pg_temp.expect(
  (select value from public.platform_settings where key = 'course_cart')
    = '{"maxItems": 10, "minChargeMxn": 15, "minLineMxn": null, "oxxoMaxMxn": 350}'::jsonb
  and (select value from public.platform_settings where key = 'course_expiry_emails')
    = '{"enabled": false, "includeMigration": false}'::jsonb
  and pg_temp.rows_of('setting_updated', 'course_cart') = 0
  and pg_temp.rows_of('setting_updated', 'course_expiry_emails') = 0,
  'R4. Un cambio rechazado del carrito o del aviso no debía guardar nada');
do $$
declare
  v jsonb;
  d jsonb;
begin
  v := pg_temp.rule('course_cart', '{"maxItems": 4}');
  perform pg_temp.expect(v = '{"maxItems": 4, "minChargeMxn": 15, "minLineMxn": null, "oxxoMaxMxn": 350}'::jsonb,
    'R4. El carrito debía cambiar solo cuántas cosas caben, ' || v::text);
  d := pg_temp.last_detail('setting_updated', 'course_cart');
  perform pg_temp.expect(pg_temp.rows_of('setting_updated', 'course_cart') = 1
    and d -> 'changes' -> 'maxItems' = '{"from": 10, "to": 4}'::jsonb and (d ->> 'changed')::integer = 1,
    'R4. El renglón del carrito no quedó como se esperaba, ' || coalesce(d::text, 'nada'));
end $$;
-- En otra sentencia, porque la lectura estable no ve lo que se escribió dentro de la misma
select pg_temp.expect(
  public.course_cart_settings() ->> 'maxItems' = '4'
  and (public.course_cart_settings() ->> 'minChargeMxn')::numeric = 15
  and (public.course_cart_settings() ->> 'oxxoMaxMxn')::numeric = 350,
  'R4. course_cart_settings no leyó lo guardado, ' || public.course_cart_settings()::text);
-- Las dos orillas del rango entran
select pg_temp.expect(pg_temp.rule('course_cart', '{"maxItems": 1}') ->> 'maxItems' = '1',
  'R4. El carrito debía aceptar una sola cosa');
select pg_temp.expect(pg_temp.rule('course_cart', '{"maxItems": 10}') ->> 'maxItems' = '10',
  'R4. El carrito debía aceptar diez cosas');

-- El aviso de vencimiento. Guardar solo cambia el ajuste, los correos los encola su tarea diaria
do $$
declare
  v jsonb;
  d jsonb;
  v_queued bigint := (select count(*) from public.email_outbox where kind = 'course_access_expiring');
begin
  v := pg_temp.rule('course_expiry_emails', '{"enabled": true}');
  perform pg_temp.expect(v = '{"enabled": true, "includeMigration": false}'::jsonb,
    'R4. El aviso de vencimiento debía quedar prendido, ' || v::text);
  d := pg_temp.last_detail('setting_updated', 'course_expiry_emails');
  perform pg_temp.expect(pg_temp.rows_of('setting_updated', 'course_expiry_emails') = 1
    and d -> 'changes' -> 'enabled' = '{"from": false, "to": true}'::jsonb,
    'R4. Prender el aviso no dejó su renglón, ' || coalesce(d::text, 'nada'));
  v := pg_temp.rule('course_expiry_emails', '{"includeMigration": true}');
  perform pg_temp.expect(v = '{"enabled": true, "includeMigration": true}'::jsonb,
    'R4. El aviso debía sumar a los alumnos migrados, ' || v::text);
  v := pg_temp.rule('course_expiry_emails', '{"enabled": false, "includeMigration": false}');
  perform pg_temp.expect(v = '{"enabled": false, "includeMigration": false}'::jsonb
    and pg_temp.rows_of('setting_updated', 'course_expiry_emails') = 3,
    'R4. El aviso debía quedar apagado, con un renglón por cambio, ' || v::text);
  perform pg_temp.expect(
    (select count(*) from public.email_outbox where kind = 'course_access_expiring') = v_queued,
    'R4. Guardar el ajuste no debe encolar ningún correo');
end $$;
-- Sin su fila se crea con lo que llegó, y la tarea lo lee como apagado mientras enabled no sea true
delete from public.platform_settings where key = 'course_expiry_emails';
select pg_temp.expect(
  pg_temp.rule('course_expiry_emails', '{"includeMigration": true}') = '{"includeMigration": true}'::jsonb,
  'R4. El aviso sin fila debía crearse con el campo que llegó');
select pg_temp.expect(public.enqueue_course_expiry_reminders_at(now()) = 0,
  'R4. Sin enabled en true la tarea no debe encolar nada');

-- ===================================================================== T1. El rastro de la escritura directa
-- El cajón de Configuración escribe registration_open y email_delivery directo en la tabla, con el permiso por fila
do $$
declare
  d jsonb;
begin
  perform pg_temp.as_user('adm');
  insert into public.platform_settings (key, value, updated_at) values ('registration_open', 'false'::jsonb, now())
    on conflict (key) do update set value = excluded.value, updated_at = excluded.updated_at;
  insert into public.platform_settings (key, value, updated_at) values ('registration_open', 'true'::jsonb, now())
    on conflict (key) do update set value = excluded.value, updated_at = excluded.updated_at;
  insert into public.platform_settings (key, value, updated_at)
    values ('email_delivery', '{"enabled": false, "paused": []}'::jsonb, now())
    on conflict (key) do update set value = excluded.value, updated_at = excluded.updated_at;
  insert into public.platform_settings (key, value, updated_at)
    values ('email_delivery', '{"enabled": true, "paused": ["0c-correo-secreto@x.mx"]}'::jsonb, now())
    on conflict (key) do update set value = excluded.value, updated_at = excluded.updated_at;
  execute 'reset role';
  d := pg_temp.last_detail('setting_updated', 'registration_open');
  perform pg_temp.expect(d -> 'changes' -> 'value' -> 'to' = 'true'::jsonb,
    'T1. Abrir el registro no dejó su renglón, ' || coalesce(d::text, 'nada'));
  d := pg_temp.last_detail('setting_updated', 'email_delivery');
  perform pg_temp.expect(d -> 'changes' -> 'enabled' = '{"from": false, "to": true}'::jsonb
    and d -> 'fields' = '["paused"]'::jsonb,
    'T1. Prender los correos no dejó su renglón, ' || coalesce(d::text, 'nada'));
  -- De un campo que no es número ni sí o no queda solo que cambió, nunca su contenido
  perform pg_temp.expect(not exists (select 1 from public.admin_course_actions a
    where a.actor_id = pg_temp.id('adm') and a.detail::text like '%0c-correo-secreto%'),
    'T1. El contenido de un texto llegó a la bitácora');
  -- Un alumno no escribe la tabla, así que tampoco deja renglón. El permiso por fila no le deja tocar ninguna, y si la
  -- base además le niega la tabla el resultado es el mismo
  perform pg_temp.state_as('u1',
    $q$update public.platform_settings set value = 'false'::jsonb where key = 'registration_open'$q$);
  perform pg_temp.expect((select value from public.platform_settings where key = 'registration_open') = 'true'::jsonb
    and not exists (select 1 from public.admin_course_actions a where a.actor_id = pg_temp.id('u1')),
    'T1. Un alumno cambió un ajuste o dejó renglón');
end $$;

-- ===================================================================== B1. La bitácora global
-- Más acciones de otros tipos, hechas como el admin de aquí. Un cupón, un precio, un acceso y un cambio de rol
select pg_temp.as_user('adm');
select public.admin_create_coupon('0CDIEZ', 'percent', 10);
select public.admin_set_product_price(pg_temp.id('PS1'), 123.00);
select public.admin_grant_access(pg_temp.id('u1'), 'subject', pg_temp.id('S1'), now() + interval '30 days', 'prueba 0c');
select public.set_user_role(pg_temp.id('u2'), 'instructor'::public.app_role);
reset role;

do $$
declare
  j jsonb := pg_temp.log(p_from => (now() at time zone 'America/Mexico_City')::date);
  mine jsonb;
  r jsonb;
begin
  select coalesce(jsonb_agg(e), '[]'::jsonb) into mine from jsonb_array_elements(j) e where e ->> 'actor_alias' = '0C Admin';
  -- Quién. El alias y el rol, nunca el correo
  perform pg_temp.expect(jsonb_array_length(mine) >= 8, 'B1. Faltan renglones del admin de aquí, ' || mine::text);
  perform pg_temp.expect(not exists (select 1 from jsonb_array_elements(mine) e where e ->> 'actor_role' <> 'admin'),
    'B1. El rol de quien actuó no salió');
  perform pg_temp.expect(mine::text not like '%@%', 'B1. La bitácora no debe traer correos');
  -- De lo más nuevo a lo más viejo
  perform pg_temp.expect((select bool_and(a >= b) from (
    select (e ->> 'at')::timestamptz as a, lead((e ->> 'at')::timestamptz) over (order by n) as b
    from jsonb_array_elements(j) with ordinality x(e, n)) t where b is not null),
    'B1. La bitácora no viene de lo más nuevo a lo más viejo');
  -- Qué y sobre qué, con nombre
  select e into r from jsonb_array_elements(mine) e where e ->> 'action' = 'feature_flag_set' limit 1;
  perform pg_temp.expect(r ->> 'action_group' = 'settings' and r ->> 'target_label' = 'courseCart'
    and r ->> 'source' = 'panel', 'B1. El renglón de la bandera no salió bien, ' || coalesce(r::text, 'nada'));
  select e into r from jsonb_array_elements(mine) e
    where e ->> 'action' = 'setting_updated' and e ->> 'target_id' = 'device_policy' limit 1;
  perform pg_temp.expect(r ->> 'action_group' = 'settings' and r ->> 'target_label' = 'device_policy'
    and r -> 'detail' -> 'changes' -> 'windowHours' ->> 'to' = '48',
    'B1. El renglón de la regla no salió bien, ' || coalesce(r::text, 'nada'));
  select e into r from jsonb_array_elements(mine) e where e ->> 'action' = 'coupon_created' limit 1;
  perform pg_temp.expect(r ->> 'action_group' = 'coupons' and r ->> 'target_label' = '0CDIEZ',
    'B1. El renglón del cupón no salió bien, ' || coalesce(r::text, 'nada'));
  select e into r from jsonb_array_elements(mine) e where e ->> 'action' = 'price_added' limit 1;
  perform pg_temp.expect(r ->> 'action_group' = 'prices' and r ->> 'target_label' = '0C Materia Uno'
    and r -> 'detail' ->> 'product' = pg_temp.id('PS1')::text,
    'B1. El renglón del precio no salió bien, ' || coalesce(r::text, 'nada'));
  select e into r from jsonb_array_elements(mine) e where e ->> 'action' = 'access_granted' limit 1;
  perform pg_temp.expect(r ->> 'action_group' = 'access' and r ->> 'target_label' = '0C Materia Uno'
    and r ->> 'target_alias' = '0C Alumno 1',
    'B1. El renglón del acceso no salió bien, ' || coalesce(r::text, 'nada'));
  select e into r from jsonb_array_elements(mine) e where e ->> 'action' = 'role_changed' limit 1;
  perform pg_temp.expect(r ->> 'action_group' = 'roles' and r ->> 'source' = 'role'
    and r ->> 'target_alias' = '0C Alumno 2' and r -> 'detail' ->> 'new_role' = 'instructor',
    'B1. El renglón del rol no salió bien, ' || coalesce(r::text, 'nada'));
end $$;

-- Por tipo. Cada filtro trae solo lo suyo
select pg_temp.expect(
  jsonb_array_length(j) > 0
  and not exists (select 1 from jsonb_array_elements(j) e where e ->> 'action_group' <> g),
  'B1. El filtro ' || g || ' trajo otra cosa o nada')
  from (select g, pg_temp.log(g, (now() at time zone 'America/Mexico_City')::date) as j
    from unnest(array['settings', 'coupons', 'prices', 'access', 'roles']) g) t;

-- Por fechas, el día en la hora de la plataforma. Mañana no hay nada y hoy sí
select pg_temp.expect(
  jsonb_array_length(pg_temp.log(p_from => (now() at time zone 'America/Mexico_City')::date + 1)) = 0
  and jsonb_array_length(pg_temp.log(p_from => '2020-01-01', p_to => '2020-01-02')) = 0
  and jsonb_array_length(pg_temp.log('settings', (now() at time zone 'America/Mexico_City')::date,
    (now() at time zone 'America/Mexico_City')::date)) > 0,
  'B1. El filtro por fechas no acotó al día');

-- Por páginas. El total es el de todas las páginas y las páginas no se repiten
do $$
declare
  v_today date := (now() at time zone 'America/Mexico_City')::date;
  a jsonb := pg_temp.log('settings', v_today, v_today, 2, 0);
  b jsonb := pg_temp.log('settings', v_today, v_today, 2, 2);
  v_all jsonb := pg_temp.log('settings', v_today, v_today, 100, 0);
begin
  perform pg_temp.expect(jsonb_array_length(a) = 2 and (a -> 0 ->> 'total')::bigint = jsonb_array_length(v_all)
    and jsonb_array_length(v_all) >= 5, 'B1. La primera página o el total no cuadran');
  perform pg_temp.expect(a -> 0 = v_all -> 0 and a -> 1 = v_all -> 1 and b -> 0 = v_all -> 2,
    'B1. Las páginas no siguen el orden de la lista completa');
  -- El tope por llamada es 100
  perform pg_temp.expect(jsonb_array_length(pg_temp.log(p_limit => 5000)) <= 100, 'B1. El tope de 100 no se aplicó');
end $$;

-- ===================================================================== B2. Filtros mal escritos
select pg_temp.expect(
  pg_temp.state_as('adm', $q$select * from public.admin_action_log('nada')$q$) = '22023'
  and pg_temp.state_as('adm',
    $q$select * from public.admin_action_log(null, '2027-02-02', '2027-02-01')$q$) = '22023',
  'B2. Un tipo que no existe o fechas al revés debían rechazarse');

-- ===================================================================== L1. Solo lee y solo se agrega
do $$
declare
  v_actions bigint := (select count(*) from public.admin_course_actions);
  v_settings text := (select md5(string_agg(s.key || s.value::text || s.updated_at::text, ',' order by s.key))
    from public.platform_settings s);
begin
  perform pg_temp.log();
  perform pg_temp.log('settings');
  perform pg_temp.expect((select count(*) from public.admin_course_actions) = v_actions,
    'L1. Leer la bitácora no debe dejar renglón');
  perform pg_temp.expect(v_settings = (select md5(string_agg(s.key || s.value::text || s.updated_at::text, ','
    order by s.key)) from public.platform_settings s), 'L1. Leer la bitácora no debe mover ningún ajuste');
  perform pg_temp.expect(pg_temp.state($q$update public.admin_course_actions set detail = '{}'
    where action = 'feature_flag_set'$q$) = '42501'
    and pg_temp.state($q$delete from public.admin_course_actions where action = 'setting_updated'$q$) = '42501',
    'L1. La bitácora debe seguir siendo solo de agregar');
end $$;

rollback;

\echo 'TODAS LAS PRUEBAS DE FUNCIONES, REGLAS Y BITÁCORA DEL ADMIN PASARON'
