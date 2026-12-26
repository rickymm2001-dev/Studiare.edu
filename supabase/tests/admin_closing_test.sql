-- Pruebas del cierre del panel de Administración (migración 20270209000003_admin_closing.sql). Corre sobre la misma base que
-- las demás, con usuarios y catálogo propios (prefijo ac, datos inventados) y dentro de una sola transacción que se deshace
-- al final. Los montos son datos de prueba de esta transacción, no precios reales. Una consulta no ve lo que escribe una
-- función volátil llamada en esa misma sentencia, así que cada escritura va en una sentencia y cada lectura en otra
-- Prueba
--   C1  forma y permisos de admin_new_students, y quién puede usar cada función
--   C2  el filtro de suspendidas en Personas. Solo la suspensión vigente, con búsqueda y total, y un filtro que no existe
--   C3  los alumnos nuevos sin las cuentas migradas, que van aparte, y las más recientes sin correo, con su nombre
--       completo o, sin él, su alias
--   C4  un cobro repetido de una compra del carrito dice el total de la compra. Una orden suelta dice su precio
--   C5  el trabajo de Cron del aviso de vencimiento, con una imitación de pg_cron. Con el aviso ya prendido no se programa.
--       Apagado se programa una vez, es repetible y no encola nada
\set ON_ERROR_STOP on

create or replace function pg_temp.id(k text) returns uuid language plpgsql immutable as $$
declare
  v text := '{
    "adm": "ac000000-0000-0000-0000-0000000000a1", "in1": "ac000000-0000-0000-0000-0000000000b1",
    "s1": "ac000000-0000-0000-0000-0000000000c1", "s2": "ac000000-0000-0000-0000-0000000000c2",
    "s3": "ac000000-0000-0000-0000-0000000000c3",
    "n1": "ac000000-0000-0000-0000-0000000000d1", "n2": "ac000000-0000-0000-0000-0000000000d2",
    "n3": "ac000000-0000-0000-0000-0000000000d3", "n4": "ac000000-0000-0000-0000-0000000000d4",
    "m1": "ac000000-0000-0000-0000-0000000000e1", "m2": "ac000000-0000-0000-0000-0000000000e2",
    "m3": "ac000000-0000-0000-0000-0000000000e3",
    "u1": "ac000000-0000-0000-0000-0000000000f1", "u2": "ac000000-0000-0000-0000-0000000000f2",
    "S1": "ac100000-0000-0000-0000-000000000001", "S2": "ac100000-0000-0000-0000-000000000002",
    "B1": "ac200000-0000-0000-0000-000000000001", "B2": "ac200000-0000-0000-0000-000000000002",
    "L1": "ac300000-0000-0000-0000-000000000001", "L2": "ac300000-0000-0000-0000-000000000002",
    "PL1": "ac400000-0000-0000-0000-000000000001", "PL2": "ac400000-0000-0000-0000-000000000002",
    "PB2": "ac400000-0000-0000-0000-000000000003"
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

create or replace function pg_temp.state_as(k text, stmt text) returns text language plpgsql as $$
declare
  v text;
begin
  perform pg_temp.as_user(k);
  v := pg_temp.state(stmt);
  execute 'reset role';
  return v;
end $$;

-- Lo que contesta admin_new_students al admin. Regresa al dueño de la base
create or replace function pg_temp.new_students() returns jsonb language plpgsql as $$
declare
  v jsonb;
begin
  perform pg_temp.as_user('adm');
  v := public.admin_new_students();
  execute 'reset role';
  return v;
end $$;

-- Las claves de las cuentas de prueba que da la tabla de Personas con un filtro, en orden, y el total que dice
create or replace function pg_temp.people(f text) returns text language plpgsql as $$
declare
  v text;
begin
  perform pg_temp.as_user('adm');
  select coalesce(string_agg(split_part(t.email, '@', 1), ',' order by t.n), '') || '|' || coalesce(max(t.total), 0)
    into v
    from (select p.*, row_number() over () as n from public.admin_list_people('ac9-', f, 100, 0) p) t;
  execute 'reset role';
  return v;
end $$;

-- El renglón de un cobro en Cobros por revisar, como lo ve el admin. null si no sale
create or replace function pg_temp.attention(p_incident bigint) returns jsonb language plpgsql as $$
declare
  v jsonb;
begin
  perform pg_temp.as_user('adm');
  select to_jsonb(x) into v from public.admin_money_attention() x where x.incident_id = p_incident;
  execute 'reset role';
  return v;
end $$;

begin;

-- ===================================================================== C1. Forma y permisos
select pg_temp.expect(
  (select p.prosecdef and exists (select 1 from unnest(p.proconfig) c where c like 'search_path=%')
     and p.proacl is not null and not exists (select 1 from aclexplode(p.proacl) a where a.grantee = 0)
   from pg_proc p where p.oid = 'public.admin_new_students()'::regprocedure),
  'C1. admin_new_students debe ser security definer, con search_path fijo y sin permiso para public');
select pg_temp.expect(
  not has_function_privilege('anon', 'public.admin_new_students()', 'execute')
  and not has_function_privilege('service_role', 'public.admin_new_students()', 'execute')
  and has_function_privilege('authenticated', 'public.admin_new_students()', 'execute')
  and not has_function_privilege('anon', 'public.admin_list_people(text, text, integer, integer)', 'execute')
  and has_function_privilege('authenticated', 'public.admin_list_people(text, text, integer, integer)', 'execute')
  and not has_function_privilege('anon', 'public.admin_money_attention()', 'execute')
  and has_function_privilege('authenticated', 'public.admin_money_attention()', 'execute'),
  'C1. Las tres funciones son solo para quien tiene sesión');
-- Las dos que se reemplazan conservan su firma, una sola versión de cada una
select pg_temp.expect(
  (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname = 'admin_list_people') = 1
  and (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname = 'admin_money_attention') = 1
  and (select pg_get_function_result(p.oid) like '%total bigint%' from pg_proc p
       where p.oid = 'public.admin_list_people(text, text, integer, integer)'::regprocedure),
  'C1. admin_list_people o admin_money_attention cambiaron de firma');

insert into auth.users (id, email, raw_user_meta_data) values
  (pg_temp.id('adm'), 'ac9-admin@x.mx', '{"alias":"AC Admin"}'),
  (pg_temp.id('in1'), 'ac9-instructor@x.mx', '{"alias":"AC Instructor"}');
update public.user_roles set role = 'admin' where user_id = pg_temp.id('adm');
update public.user_roles set role = 'instructor' where user_id = pg_temp.id('in1');

-- Antes de las cuentas de prueba, lo que ya cuenta la base por las pruebas de antes
create temp table base (v jsonb);
do $$
declare
  x jsonb := pg_temp.new_students();
begin
  insert into base values (x);
end $$;

insert into auth.users (id, email, raw_user_meta_data) values
  (pg_temp.id('s1'), 'ac9-suspendida@x.mx', '{"alias":"AC Suspendida"}'),
  (pg_temp.id('s2'), 'ac9-levantada@x.mx', '{"alias":"AC Levantada"}'),
  (pg_temp.id('s3'), 'ac9-sin-sancion@x.mx', '{"alias":"AC Sin sanción"}'),
  (pg_temp.id('n1'), 'ac9-nuevo1@x.mx', '{"alias":"AC Nuevo 1"}'),
  (pg_temp.id('n2'), 'ac9-nuevo2@x.mx', '{"alias":"AC Nuevo 2"}'),
  (pg_temp.id('n3'), 'ac9-nuevo3@x.mx', '{"alias":"AC Nuevo 3"}'),
  (pg_temp.id('n4'), 'ac9-nuevo4@x.mx', '{"alias":"AC Nuevo 4"}'),
  (pg_temp.id('m1'), 'ac9-migrado1@x.mx', '{"alias":"AC Migrado 1"}'),
  (pg_temp.id('m2'), 'ac9-migrado2@x.mx', '{"alias":"AC Migrado 2"}'),
  (pg_temp.id('m3'), 'ac9-migrado3@x.mx', '{"alias":"AC Migrado 3"}'),
  (pg_temp.id('u1'), 'ac9-alumno1@x.mx', '{"alias":"AC Alumno 1"}'),
  (pg_temp.id('u2'), 'ac9-alumno2@x.mx', '{"alias":"AC Alumno 2"}');

do $$
declare
  calls text[] := array[
    $q$select public.admin_new_students()$q$,
    $q$select * from public.admin_list_people(null, 'suspended', 10, 0)$q$,
    $q$select * from public.admin_money_attention()$q$
  ];
  c text;
  k text;
  r text;
begin
  foreach k in array array['n1', 'in1'] loop
    foreach c in array calls loop
      r := pg_temp.state_as(k, c);
      perform pg_temp.expect(r = '42501', format('C1. %s debía recibir 42501 en %s y recibió %s', k, c, r));
    end loop;
  end loop;
  perform pg_temp.as_no_session();
  foreach c in array calls loop
    r := pg_temp.state(c);
    perform pg_temp.expect(r = '28000', format('C1. Sin usuario debía recibir 28000 en %s y recibió %s', c, r));
  end loop;
  execute 'reset role';
  perform pg_temp.as_anon();
  foreach c in array calls loop
    r := pg_temp.state(c);
    perform pg_temp.expect(r = '42501', format('C1. anon debía recibir 42501 en %s y recibió %s', c, r));
  end loop;
  execute 'reset role';
end $$;

-- ===================================================================== C2. Suspendidas
-- s1 tiene una suspensión vigente. s2 tuvo una y se levantó. s3 nunca
insert into public.account_suspensions (user_id, origin, reason, suspended_by) values
  (pg_temp.id('s1'), 'admin', 'Prueba de suspensión vigente', pg_temp.id('adm'));
insert into public.account_suspensions (user_id, origin, reason, suspended_by, lifted_at, lifted_by, lift_note) values
  (pg_temp.id('s2'), 'admin', 'Prueba de suspensión levantada', pg_temp.id('adm'), now(), pg_temp.id('adm'), 'Ya quedó');

select pg_temp.expect(pg_temp.people('suspended') = 'ac9-suspendida|1',
  'C2. El filtro de suspendidas debía traer solo la vigente, ' || pg_temp.people('suspended'));
select pg_temp.expect(pg_temp.people('student') like '%ac9-suspendida%' and pg_temp.people('student') like '%ac9-levantada%'
  and pg_temp.people('student') like '%ac9-sin-sancion%',
  'C2. Los demás filtros no cambian, ' || pg_temp.people('student'));
-- La búsqueda se combina con el filtro
select pg_temp.as_user('adm');
select pg_temp.expect(
  (select count(*) from public.admin_list_people('levantada', 'suspended', 10, 0)) = 0
  and (select count(*) from public.admin_list_people('suspendida', 'suspended', 10, 0)) >= 1,
  'C2. La búsqueda no se combinó con el filtro de suspendidas');
select pg_temp.expect(
  pg_temp.state($q$select * from public.admin_list_people(null, 'baneadas', 10, 0)$q$) = '22023',
  'C2. Un filtro que no existe debía seguir rechazándose');
reset role;
-- Al levantarla, sale de la lista
update public.account_suspensions set lifted_at = now(), lifted_by = pg_temp.id('adm'), lift_note = 'Prueba'
  where user_id = pg_temp.id('s1') and lifted_at is null;
select pg_temp.expect(pg_temp.people('suspended') = '|0',
  'C2. Una suspensión levantada no debía salir, ' || pg_temp.people('suspended'));

-- ===================================================================== C3. Alumnos nuevos
-- n1 y n4 hoy, n2 hace 10 días y n3 hace 40, fuera de la ventana. m1, m2 y m3 se cargaron del sitio anterior, m1 y m3 con
-- un acceso de migración y m2 con su atribución. s1, s2, s3, u1 y u2 también son alumnos nuevos, de ayer, así n1 y n4
-- son las más recientes, en ese orden por su id. n1 dio su nombre completo. n4 no, como casi todas las cuentas
-- (handle_new_user solo guarda el correo), y sale con su alias. in1 es instructor y no cuenta
update public.profiles set created_at = now() - interval '1 day'
  where id in (pg_temp.id('s1'), pg_temp.id('s2'), pg_temp.id('s3'), pg_temp.id('u1'), pg_temp.id('u2'));
update public.profiles set created_at = now() - interval '10 days' where id = pg_temp.id('n2');
update public.profiles set created_at = now() - interval '40 days' where id = pg_temp.id('n3');
update public.profiles set created_at = now() - interval '3 days' where id = pg_temp.id('m2');
update public.profiles set created_at = now() - interval '20 days' where id = pg_temp.id('m3');
update public.private_accounts set full_name = 'Persona Nueva de Prueba' where user_id = pg_temp.id('n1');
insert into public.access_grants (user_id, scope, ends_at, source, note) values
  (pg_temp.id('m1'), 'all_courses', now() + interval '30 days', 'migration', 'AC prueba'),
  (pg_temp.id('m3'), 'all_courses', now() + interval '30 days', 'migration', 'AC prueba');
insert into public.user_attribution (user_id, source, reason) values (pg_temp.id('m2'), 'alone', 'migrated');

do $$
declare
  b jsonb := (select v from base);
  v jsonb := pg_temp.new_students();
  d_week bigint;
  d_month bigint;
  d_week_m bigint;
  d_month_m bigint;
  ids text[];
begin
  perform pg_temp.expect(
    (select array_agg(k order by k) from jsonb_object_keys(v) k)
      = array['latest', 'month', 'month_migrated', 'week', 'week_migrated'],
    'C3. La respuesta debía traer solo sus cinco campos, ' || v::text);
  d_week := (v ->> 'week')::bigint - (b ->> 'week')::bigint;
  d_month := (v ->> 'month')::bigint - (b ->> 'month')::bigint;
  d_week_m := (v ->> 'week_migrated')::bigint - (b ->> 'week_migrated')::bigint;
  d_month_m := (v ->> 'month_migrated')::bigint - (b ->> 'month_migrated')::bigint;
  -- Nuevos de la semana. n1, n4, s1, s2, s3, u1 y u2. Del mes, esos y n2
  perform pg_temp.expect(d_week = 7 and d_month = 8,
    format('C3. Los nuevos debían sumar 7 en la semana y 8 en el mes, y sumaron %s y %s', d_week, d_month));
  perform pg_temp.expect(d_week_m = 2 and d_month_m = 3,
    format('C3. Las migradas debían sumar 2 en la semana y 3 en el mes, y sumaron %s y %s', d_week_m, d_month_m));
  select array_agg(e ->> 'user_id') into ids from jsonb_array_elements(v -> 'latest') e;
  perform pg_temp.expect(
    jsonb_array_length(v -> 'latest') between 1 and 3
    and not (ids && array[pg_temp.id('m1')::text, pg_temp.id('m2')::text, pg_temp.id('m3')::text,
      pg_temp.id('in1')::text, pg_temp.id('adm')::text]),
    'C3. Las más recientes no debían traer cuentas migradas ni del equipo, ' || (v -> 'latest')::text);
  perform pg_temp.expect(
    v -> 'latest' -> 0 ->> 'user_id' = pg_temp.id('n1')::text
    and v -> 'latest' -> 0 ->> 'name' = 'Persona Nueva de Prueba'
    and (v -> 'latest' -> 0 ->> 'created_at')::timestamptz = now(),
    'C3. n1 debía ser la más reciente, con su nombre, ' || (v -> 'latest')::text);
  perform pg_temp.expect(
    (select a.full_name is null from public.private_accounts a where a.user_id = pg_temp.id('n4'))
    and v -> 'latest' -> 1 ->> 'user_id' = pg_temp.id('n4')::text
    and v -> 'latest' -> 1 ->> 'name' = 'AC Nuevo 4',
    'C3. Sin nombre completo, n4 debía salir con su alias y no sin nombre, ' || (v -> 'latest')::text);
  perform pg_temp.expect(v::text not like '%@%', 'C3. La respuesta no debe llevar correos');
end $$;

-- ===================================================================== C4. Cobro repetido
insert into public.subjects (id, slug, title, instructor_id, status, position) values
  (pg_temp.id('S1'), 'ac-materia-1', 'AC Materia Uno', pg_temp.id('in1'), 'published', 1),
  (pg_temp.id('S2'), 'ac-materia-2', 'AC Materia Dos', pg_temp.id('in1'), 'published', 2);
insert into public.blocks (id, subject_id, slug, title, status, position) values
  (pg_temp.id('B1'), pg_temp.id('S1'), 'ac-bloque-1', 'AC Bloque Uno', 'published', 1),
  (pg_temp.id('B2'), pg_temp.id('S2'), 'ac-bloque-2', 'AC Bloque Dos', 'published', 1);
insert into public.lessons (id, block_id, title, status, position) values
  (pg_temp.id('L1'), pg_temp.id('B1'), 'AC Clase Uno', 'published', 1),
  (pg_temp.id('L2'), pg_temp.id('B1'), 'AC Clase Dos', 'published', 2);
insert into public.products (id, kind, lesson_id, block_id, subject_id, plan, access_months, visible) values
  (pg_temp.id('PL1'), 'lesson', pg_temp.id('L1'), null, null, null, 12, true),
  (pg_temp.id('PL2'), 'lesson', pg_temp.id('L2'), null, null, null, 12, true),
  (pg_temp.id('PB2'), 'block', null, pg_temp.id('B2'), null, null, 6, true);
insert into public.product_prices (product_id, amount_mxn, billing) values (pg_temp.id('PL1'), 100.00, 'one_time');
insert into public.product_prices (product_id, amount_mxn, billing) values (pg_temp.id('PL2'), 200.00, 'one_time');
insert into public.product_prices (product_id, amount_mxn, billing) values (pg_temp.id('PB2'), 300.00, 'one_time');

-- u1 compra la clase uno y la unidad dos en un carrito de 400.00 y lo paga. Llega un segundo cobro distinto por el mismo
-- monto. El incidente queda en la primera orden hija, que vale 100.00 o 300.00, y no guarda monto
do $$
declare
  c jsonb;
  r jsonb;
  ck uuid;
  first_order uuid;
  inc bigint;
  v jsonb;
begin
  c := public.open_course_checkout(pg_temp.id('u1'), array[pg_temp.id('PL1'), pg_temp.id('PB2')], 'card', null, 40000);
  perform pg_temp.expect(c ->> 'ok' = 'true', 'C4. El carrito no se abrió, ' || c::text);
  ck := (c ->> 'checkout_id')::uuid;
  r := public.settle_course_checkout(ck, null, 'pi_ac_c4_1', 40000, 'mxn', 'evt_ac_c4_1', '{"id":"evt_ac_c4_1"}');
  perform pg_temp.expect(r ->> 'status' = 'paid', 'C4. El carrito debía pagarse, ' || r::text);
  r := public.settle_course_checkout(ck, null, 'pi_ac_c4_2', 40000, 'mxn', 'evt_ac_c4_2', '{"id":"evt_ac_c4_2"}');
  perform pg_temp.expect(r ->> 'status' = 'already_paid', 'C4. El segundo cobro debía contestar already_paid, ' || r::text);
  select i.id, i.order_id into inc, first_order from public.order_incidents i
    join public.orders o on o.id = i.order_id
    where o.checkout_id = ck and i.kind = 'duplicate_payment';
  perform pg_temp.expect(inc is not null, 'C4. Debía existir el incidente del cobro repetido');
  perform pg_temp.expect(
    (select i.detail -> 'amount_cents' is null from public.order_incidents i where i.id = inc)
    and (select (o.charged_mxn * 100)::bigint in (10000, 30000) from public.orders o where o.id = first_order),
    'C4. Preparación. El incidente trae monto o la orden no vale lo esperado');
  v := pg_temp.attention(inc);
  perform pg_temp.expect(
    v ->> 'kind' = 'duplicate_payment' and v ->> 'payment_intent' = 'pi_ac_c4_2'
    and (v ->> 'amount_cents')::bigint = 40000 and v -> 'expected_cents' = 'null'::jsonb
    and (v ->> 'items')::integer = 2 and v ->> 'checkout_id' = ck::text and v ->> 'order_id' = first_order::text,
    'C4. El renglón debía decir el total de la compra, 40000, ' || coalesce(v::text, 'nada'));
end $$;

-- Una orden suelta sigue diciendo su precio
do $$
declare
  o uuid;
  r jsonb;
  inc bigint;
  v jsonb;
begin
  o := (public.open_course_order(pg_temp.id('u2'), pg_temp.id('PL2'), 'card') ->> 'order_id')::uuid;
  perform pg_temp.expect(o is not null, 'C4. La orden de u2 no se abrió');
  r := public.settle_course_order(o, now(), 'pi_ac_c4_3', 20000, 'mxn', 'evt_ac_c4_3', '{"id":"evt_ac_c4_3"}');
  perform pg_temp.expect(r ->> 'status' = 'paid', 'C4. La orden suelta debía pagarse, ' || r::text);
  r := public.settle_course_order(o, now(), 'pi_ac_c4_4', 20000, 'mxn', 'evt_ac_c4_4', '{"id":"evt_ac_c4_4"}');
  select i.id into inc from public.order_incidents i where i.order_id = o and i.kind = 'duplicate_payment';
  perform pg_temp.expect(inc is not null, 'C4. Debía existir el incidente de la orden suelta, ' || r::text);
  v := pg_temp.attention(inc);
  perform pg_temp.expect(
    (v ->> 'amount_cents')::bigint = 20000 and (v ->> 'items')::integer = 1 and v -> 'checkout_id' = 'null'::jsonb,
    'C4. La orden suelta debía decir su precio, 20000, ' || coalesce(v::text, 'nada'));
end $$;

-- ===================================================================== C5. El trabajo de Cron
-- Aquí no hay pg_cron. Aplicar la migración no lo programa ni crea el esquema
select pg_temp.expect(to_regnamespace('cron') is null, 'C5. Sin pg_cron no debía existir el esquema cron');
\ir stub_cron_vault.sql
-- Con el aviso ya prendido, por ejemplo desde Funciones y reglas, la migración no programa el trabajo, porque desde el día
-- siguiente saldrían correos a alumnos sin el sí de Ricardo
update public.platform_settings set value = '{"enabled":true,"includeMigration":false}'::jsonb
  where key = 'course_expiry_emails';
select pg_temp.expect(
  (select value -> 'enabled' = 'true'::jsonb from public.platform_settings where key = 'course_expiry_emails'),
  'C5. Preparación. El ajuste course_expiry_emails debía existir y quedar prendido');
\ir ../migrations/20270209000003_admin_closing.sql
select pg_temp.expect(
  not exists (select 1 from cron.job where jobname = 'correos-vencimiento-cursos'),
  'C5. Con course_expiry_emails prendido la migración no debía programar el trabajo');
-- Apagado, que es como nace, lo programa una sola vez aunque la migración corra dos veces
update public.platform_settings set value = '{"enabled":false,"includeMigration":false}'::jsonb
  where key = 'course_expiry_emails';
\ir ../migrations/20270209000003_admin_closing.sql
\ir ../migrations/20270209000003_admin_closing.sql
select pg_temp.expect(
  (select count(*) = 1 and bool_and(schedule = '17 15 * * *'
     and command like '%select public.enqueue_course_expiry_reminders()%')
   from cron.job where jobname = 'correos-vencimiento-cursos'),
  'C5. El trabajo debía quedar una vez, a las 15:17 UTC y llamando al aviso de vencimiento');
-- Apagado, correr el trabajo no encola nada
create temp table queued as
  select count(*) as n from public.email_outbox where kind = 'course_access_expiring';
do $$ begin execute (select command from cron.job where jobname = 'correos-vencimiento-cursos'); end $$;
select pg_temp.expect(
  (select count(*) from public.email_outbox where kind = 'course_access_expiring') = (select n from queued),
  'C5. Con el aviso apagado el trabajo no debía encolar correos');
-- Volver a correr la migración no cambió la función nueva ni sus permisos
select pg_temp.expect(
  not has_function_privilege('anon', 'public.admin_new_students()', 'execute')
  and has_function_privilege('authenticated', 'public.admin_new_students()', 'execute'),
  'C5. Repetir la migración cambió los permisos de admin_new_students');

rollback;

\echo 'TODAS LAS PRUEBAS DEL CIERRE DEL PANEL DE ADMINISTRACIÓN PASARON'
