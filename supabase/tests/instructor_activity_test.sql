-- Pruebas de la actividad por semana del instructor (migración 20270215000002_instructor_activity.sql). Usa usuarios,
-- catálogo, bitácoras y ventas propios (prefijo wa). Las bitácoras y los intentos solo se agregan, así que todo va en una
-- transacción que se deshace entera, y cada caso en un punto de guardado que también regresa el rol. Los montos son datos
-- de prueba de esta transacción, no precios reales
--   P1  permisos y forma de la función, los índices, y repetir la migración no los cambia
--   W1  el camino feliz. Forma de la respuesta, semanas de lunes en la hora de México, alumnos distintos por semana y
--       semanas vacías en 0
--   W2  las órdenes por semana. Lo devuelto, lo que está en contracargo, lo pendiente y lo pagado solo con créditos no
--       cuentan. Se cuentan órdenes, como instr_sales, y no carritos
--   W3  cuántas semanas se piden y sus límites
--   K1  calibrando con menos de 5 alumnos distintos. Repetir o ser del equipo no lo saca, el quinto alumno sí
--   M1  quien solo ve la clase de muestra gratis no cuenta ni saca de calibrando. Con acceso al curso sí. Vale el acceso del
--       momento, así que comprar después no mete lo de antes
--   Q1  un cuestionario de la clase cuenta por sí solo, sin video ni archivo
--   S1  con un curso pedido solo cuenta ese curso
--   S2  la marca de clase vista no cuenta, y una clase eliminada conserva lo que ya pasó
--   S3  si el curso cambia de instructor, el de antes deja de verlo y el nuevo lo ve
--   N1  quién no puede. Visitante, sin sesión, alumno, instructor ajeno y otro dispositivo
--   D1  el admin ve la de un curso cuando lo pide y ninguna a su nombre
--   Z1  leer no escribió en las bitácoras ni en los intentos
-- Cada bloque falla con un error si algo no cumple
\set ON_ERROR_STOP on

create or replace function pg_temp.id(k text) returns uuid language sql immutable as $$
  select md5('wa:' || k)::uuid
$$;

-- sid es el session_id del token. Sin él, el token no lo trae
create or replace function pg_temp.as_user(k text, sid text default null) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config(
    'request.jwt.claims',
    (jsonb_build_object('sub', pg_temp.id(k)::text, 'role', 'authenticated', 'aal', 'aal2')
      || case when sid is null then '{}'::jsonb else jsonb_build_object('session_id', sid) end)::text,
    true
  );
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

-- El hint del error, o su código si no trae hint
create or replace function pg_temp.hint(stmt text) returns text language plpgsql as $$
declare
  h text;
begin
  execute stmt;
  return 'ok';
exception when others then
  get stacked diagnostics h = pg_exception_hint;
  return coalesce(nullif(h, ''), sqlstate);
end $$;

-- Un instante de hace w semanas, contado desde su lunes a las 0 horas de la Ciudad de México
create or replace function pg_temp.ts(w integer, d interval default interval '0') returns timestamptz
language sql stable as $$
  select (date_trunc('week', now() at time zone 'America/Mexico_City') - make_interval(weeks => w) + d)
    at time zone 'America/Mexico_City'
$$;

-- El lunes de hace w semanas, como sale en la respuesta
create or replace function pg_temp.monday(w integer) returns text language sql stable as $$
  select to_char(date_trunc('week', now() at time zone 'America/Mexico_City') - make_interval(weeks => w), 'YYYY-MM-DD')
$$;

-- El renglón de hace w semanas
create or replace function pg_temp.week(r jsonb, w integer) returns jsonb language sql stable as $$
  select e from jsonb_array_elements(r -> 'weeks') e where e ->> 'week_start' = pg_temp.monday(w)
$$;

-- Una serie de la respuesta, de la semana más reciente a la más vieja, para compararla de un vistazo
create or replace function pg_temp.serie(r jsonb, k text) returns text language sql stable as $$
  select string_agg(coalesce(e ->> k, '-'), ',' order by e ->> 'week_start' desc) from jsonb_array_elements(r -> 'weeks') e
$$;

create or replace function pg_temp.play(u text, l text, at_ts timestamptz, p_staff boolean default false)
returns void language sql as $$
  insert into public.lesson_playback_log (user_id, lesson_id, part, mode, staff, delivered_at)
    values (pg_temp.id(u), pg_temp.id(l), 1, 'youtube', p_staff, at_ts)
$$;

create or replace function pg_temp.file(u text, l text, at_ts timestamptz, p_staff boolean default false)
returns void language sql as $$
  insert into public.lesson_file_log (user_id, lesson_id, asset_id, staff, delivered_at)
    values (pg_temp.id(u), pg_temp.id(l), pg_temp.id('A-' || l), p_staff, at_ts)
$$;

create or replace function pg_temp.attempt(u text, q text, at_ts timestamptz, p_staff boolean default false)
returns void language sql as $$
  insert into public.quiz_attempts (quiz_id, user_id, staff, submitted_at)
    values (pg_temp.id(q), pg_temp.id(u), p_staff, at_ts)
$$;

-- Un acceso dado a mano por el admin. Un alcance que no es de un curso, una unidad o una clase no lleva destino
create or replace function pg_temp.give(u text, p_scope text, target text, from_ts timestamptz, to_ts timestamptz)
returns void language sql as $$
  insert into public.access_grants (user_id, scope, lesson_id, block_id, subject_id, starts_at, ends_at, source, granted_by)
    values (pg_temp.id(u), p_scope, case when p_scope = 'lesson' then pg_temp.id(target) end,
      case when p_scope = 'block' then pg_temp.id(target) end, case when p_scope = 'subject' then pg_temp.id(target) end,
      from_ts, to_ts, 'manual', pg_temp.id('adm'))
$$;

-- Una orden suelta pagada. Devuelve la orden
create or replace function pg_temp.pay(u text, p text, cents bigint, paid_ts timestamptz, tag text) returns uuid
language plpgsql as $$
declare
  o uuid;
  r jsonb;
begin
  o := (public.open_course_order(pg_temp.id(u), pg_temp.id(p), 'card') ->> 'order_id')::uuid;
  r := public.settle_course_order(o, paid_ts, 'pi_wa_' || tag, cents, 'mxn', 'evt_wa_' || tag,
    jsonb_build_object('id', 'evt_wa_' || tag));
  if r ->> 'status' is distinct from 'paid' then raise exception 'La orden % no quedó pagada, %', tag, r; end if;
  return o;
end $$;

begin;

-- ===================================================================== Preparación, como dueño de la base
insert into auth.users (id, email, raw_user_meta_data) values
  (pg_temp.id('adm'), 'wa-admin@x.mx', '{"alias":"WA Admin"}'),
  (pg_temp.id('in1'), 'wa-instructor1@x.mx', '{"alias":"WA Instructor 1"}'),
  (pg_temp.id('in2'), 'wa-instructor2@x.mx', '{"alias":"WA Instructor 2"}');
insert into auth.users (id, email, raw_user_meta_data)
  select pg_temp.id('u' || n), 'wa-alumno' || n || '@x.mx', jsonb_build_object('alias', 'WA Alumno ' || n)
  from generate_series(1, 9) as n;
update public.user_roles set role = 'admin' where user_id = pg_temp.id('adm');
update public.user_roles set role = 'instructor' where user_id in (pg_temp.id('in1'), pg_temp.id('in2'));

-- S1 y S5 de in1, S9 de in2, cada uno con una unidad y una clase
insert into public.subjects (id, slug, title, instructor_id, status, position) values
  (pg_temp.id('S1'), 'wa-s1', 'WA Bioquímica', pg_temp.id('in1'), 'published', 961),
  (pg_temp.id('S5'), 'wa-s5', 'WA Fisiología', pg_temp.id('in1'), 'published', 962),
  (pg_temp.id('S9'), 'wa-s9', 'WA Anatomía', pg_temp.id('in2'), 'published', 963);
insert into public.blocks (id, subject_id, slug, title, status, position) values
  (pg_temp.id('B1'), pg_temp.id('S1'), 'wa-b1', 'WA Unidad uno', 'published', 1),
  (pg_temp.id('B5'), pg_temp.id('S5'), 'wa-b5', 'WA Unidad cinco', 'published', 1),
  (pg_temp.id('B9'), pg_temp.id('S9'), 'wa-b9', 'WA Unidad nueve', 'published', 1);
insert into public.lessons (id, block_id, title, status, position, is_free_sample) values
  (pg_temp.id('L1'), pg_temp.id('B1'), 'WA Clase uno', 'published', 1, false),
  (pg_temp.id('LM'), pg_temp.id('B1'), 'WA Clase de muestra', 'published', 2, true),
  (pg_temp.id('L5'), pg_temp.id('B5'), 'WA Clase cinco', 'published', 1, false),
  (pg_temp.id('L9'), pg_temp.id('B9'), 'WA Clase nueve', 'published', 1, false);
-- Un cuestionario de la clase, uno de la unidad, uno de todo el curso y uno de la clase de muestra
insert into public.quizzes (id, lesson_id, block_id, subject_id, title, status, time_limit_seconds, position) values
  (pg_temp.id('Q1'), pg_temp.id('L1'), null, null, 'WA Quiz de la clase', 'published', null, 1),
  (pg_temp.id('Q2'), null, pg_temp.id('B1'), null, 'WA Quiz de la unidad', 'published', null, 1),
  (pg_temp.id('Q3'), null, null, pg_temp.id('S1'), 'WA Quiz del curso', 'published', null, 1),
  (pg_temp.id('QM'), pg_temp.id('LM'), null, null, 'WA Quiz de la muestra', 'published', null, 1);
insert into public.products (id, kind, lesson_id, block_id, subject_id, plan, access_months, visible) values
  (pg_temp.id('PL1'), 'lesson', pg_temp.id('L1'), null, null, null, 12, true),
  (pg_temp.id('PB1'), 'block', null, pg_temp.id('B1'), null, null, 12, true),
  (pg_temp.id('PS5'), 'subject', null, null, pg_temp.id('S5'), null, 12, true),
  (pg_temp.id('PL9'), 'lesson', pg_temp.id('L9'), null, null, null, 12, true);
insert into public.product_prices (product_id, amount_mxn, billing) values
  (pg_temp.id('PL1'), 100.00, 'one_time'), (pg_temp.id('PB1'), 200.00, 'one_time'),
  (pg_temp.id('PS5'), 300.00, 'one_time'), (pg_temp.id('PL9'), 100.00, 'one_time');

-- Esta semana, desde el lunes a las 0 horas. u1 abre dos veces el video, baja un archivo y envía un cuestionario, y cuenta
-- una vez. u2 envía el del curso y u3 baja un archivo del otro curso de in1. in1 y el admin entran como equipo. u6 está en
-- el curso de in2
select pg_temp.play('u1', 'L1', pg_temp.ts(0));
select pg_temp.play('u1', 'L1', pg_temp.ts(0));
select pg_temp.file('u1', 'L1', pg_temp.ts(0));
select pg_temp.attempt('u1', 'Q1', pg_temp.ts(0));
select pg_temp.attempt('u2', 'Q3', pg_temp.ts(0));
select pg_temp.file('u3', 'L5', pg_temp.ts(0));
select pg_temp.play('in1', 'L1', pg_temp.ts(0), true);
select pg_temp.file('adm', 'L1', pg_temp.ts(0), true);
select pg_temp.attempt('in1', 'Q1', pg_temp.ts(0), true);
select pg_temp.play('u6', 'L9', pg_temp.ts(0));
-- La semana pasada. u4 el domingo a las 23:30 de México, que en UTC ya es lunes, y u5 el cuestionario de la unidad
select pg_temp.play('u4', 'L1', pg_temp.ts(1, interval '6 days 23 hours 30 minutes'));
select pg_temp.attempt('u5', 'Q2', pg_temp.ts(1, interval '2 days 12 hours'));
-- Hace 2 semanas nadie. Hace 3, u6 en el otro curso de in1
select pg_temp.play('u6', 'L5', pg_temp.ts(3, interval '1 day'));
-- La primera de las 14 semanas empieza con u1 en su primer instante. Un segundo antes, u7, que queda fuera
select pg_temp.play('u1', 'L1', pg_temp.ts(13));
select pg_temp.play('u7', 'L1', pg_temp.ts(14, interval '6 days 23 hours 59 minutes 59 seconds'));

-- Compras. u1 la clase esta semana. u2 la unidad el domingo pasado a las 23:30 y u3 el otro curso también la semana pasada.
-- u4 compró la clase hace 2 semanas y se le devolvió. u5 compró la unidad hace 4 y acabó en contracargo. u7 dejó una sin
-- pagar. u5 le compró a in2 esta semana. La actividad de u4 y u5 es de cuando su acceso seguía vigente, así que cuenta
create temp table wa_t (k text primary key, o uuid) on commit drop;
insert into wa_t select 'l1', pg_temp.pay('u1', 'PL1', 10000, pg_temp.ts(0), 'l1');
insert into wa_t select 'b1', pg_temp.pay('u2', 'PB1', 20000, pg_temp.ts(1, interval '6 days 23 hours 30 minutes'), 'b1');
insert into wa_t select 's5', pg_temp.pay('u3', 'PS5', 30000, pg_temp.ts(1, interval '3 days'), 's5');
insert into wa_t select 'l1r', pg_temp.pay('u4', 'PL1', 10000, pg_temp.ts(2, interval '1 day'), 'l1r');
insert into wa_t select 'b1c', pg_temp.pay('u5', 'PB1', 20000, pg_temp.ts(4, interval '1 day'), 'b1c');
insert into wa_t select 'l9', pg_temp.pay('u5', 'PL9', 10000, pg_temp.ts(0), 'l9');
select public.reverse_course_order((select o from wa_t where k = 'l1r'), 'refund', 'evt_wa_refund', '{"id":"evt_wa_refund"}');
select public.reverse_course_order((select o from wa_t where k = 'b1c'), 'chargeback', 'evt_wa_cb', '{"id":"evt_wa_cb"}');
select public.open_course_order(pg_temp.id('u7'), pg_temp.id('PL1'), 'card');
select pg_temp.expect(
  (select o.status = 'refunded' from public.orders o join wa_t t on t.o = o.id where t.k = 'l1r')
  and (select o.status = 'disputed' from public.orders o join wa_t t on t.o = o.id where t.k = 'b1c')
  and exists (select 1 from public.orders where user_id = pg_temp.id('u7') and status = 'pending'),
  'Preparación. Debía haber una orden devuelta, una en contracargo y una pendiente');
-- Los accesos que no salen de esas compras. El de u1 a la clase ya venció, u6 entra a todos los cursos y u7 al curso S1
select pg_temp.give('u1', 'lesson', 'L1', pg_temp.ts(20), pg_temp.ts(12));
select pg_temp.give('u6', 'all_courses', null, pg_temp.ts(20), now() + interval '90 days');
select pg_temp.give('u7', 'subject', 'S1', pg_temp.ts(20), now() + interval '90 days');

create temp table wa_before on commit drop as
  select (select count(*) from public.lesson_playback_log) as plays, (select count(*) from public.lesson_file_log) as files,
    (select count(*) from public.quiz_attempts) as attempts, (select count(*) from public.orders) as orders;

-- ===================================================================== P1. Permisos, forma y repetir la migración
create temp table wa_shape on commit drop as
  select (select p.proacl::text from pg_proc p where p.oid = to_regprocedure('public.instr_weekly_activity(uuid, integer)')) as acl,
    to_regclass('public.lesson_playback_log_lesson_time')::oid as plays_index,
    to_regclass('public.lesson_file_log_lesson_time')::oid as files_index;
\ir ../migrations/20270215000002_instructor_activity.sql
select pg_temp.expect(
  acl = (select p.proacl::text from pg_proc p where p.oid = to_regprocedure('public.instr_weekly_activity(uuid, integer)'))
  and plays_index = to_regclass('public.lesson_playback_log_lesson_time')::oid
  and files_index = to_regclass('public.lesson_file_log_lesson_time')::oid,
  'P1. Repetir la migración cambió los permisos o los índices') from wa_shape;
do $$
declare
  f constant text := 'public.instr_weekly_activity(uuid, integer)';
  r record;
begin
  if has_function_privilege('anon', f, 'execute') or has_function_privilege('service_role', f, 'execute')
     or not has_function_privilege('authenticated', f, 'execute') then
    raise exception 'FALLA P1. Permisos de % distintos a los esperados', f;
  end if;
  select p.proacl, p.prosecdef, p.provolatile,
      exists (select 1 from unnest(p.proconfig) c where c like 'search_path=%') as pinned
    into r from pg_proc p where p.oid = f::regprocedure;
  if r.proacl is null or exists (select 1 from aclexplode(r.proacl) a where a.grantee = 0) then
    raise exception 'FALLA P1. public puede ejecutar %', f;
  end if;
  if not r.pinned or not r.prosecdef or r.provolatile <> 's' then
    raise exception 'FALLA P1. % debía ser security definer, stable y con el search_path fijo', f;
  end if;
  if (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.proname = 'instr_weekly_activity') <> 1 then
    raise exception 'FALLA P1. Debía haber una sola instr_weekly_activity';
  end if;
  if to_regclass('public.lesson_playback_log_lesson_time') is null
     or to_regclass('public.lesson_file_log_lesson_time') is null then
    raise exception 'FALLA P1. Faltan los índices por clase y fecha';
  end if;
end $$;

-- ===================================================================== W1. El camino feliz
savepoint s;
select pg_temp.as_user('in1');
create temp table wa_r on commit drop as select public.instr_weekly_activity() as r;
select pg_temp.expect(
  (select array_agg(k order by k) from wa_r, jsonb_object_keys(r) k) = array['calibrating', 'min_students', 'weeks']
  and (select (r ->> 'min_students')::integer = 5 and r -> 'calibrating' = 'false'::jsonb from wa_r)
  and (select jsonb_array_length(r -> 'weeks') = 14 from wa_r)
  and (select bool_and((select array_agg(k order by k) from jsonb_object_keys(e) k) = array['active', 'orders', 'week_start'])
    from wa_r, jsonb_array_elements(r -> 'weeks') e),
  'W1. La forma de instr_weekly_activity no es la esperada, ' || (select r::text from wa_r));
-- Los 14 lunes seguidos, del más viejo al de esta semana
select pg_temp.expect(
  (select array_agg(e.v ->> 'week_start' order by e.n) from wa_r, jsonb_array_elements(r -> 'weeks') with ordinality e(v, n))
    = (select array_agg(pg_temp.monday(w) order by w desc) from generate_series(0, 13) w)
  and extract(isodow from pg_temp.monday(0)::date) = 1,
  'W1. Las semanas debían ser 14 lunes seguidos, el más viejo primero, ' || (select r::text from wa_r));
-- Esta semana u1, u2 y u3. La pasada u4 y u5. Hace 3, u6. Hace 13, u1. u7 queda fuera por un segundo
select pg_temp.expect(pg_temp.serie(r, 'active') = '3,2,0,1,0,0,0,0,0,0,0,0,0,1',
  'W1. Los alumnos activos no son los esperados, ' || pg_temp.serie(r, 'active')) from wa_r;
-- Ningún alumno ni nada con qué encontrarlo
select pg_temp.expect(
  r::text !~ ('WA |@x|user|alias|email|name|mxn|' || (select string_agg(pg_temp.id('u' || n)::text, '|')
    from generate_series(1, 9) n)),
  'W1. La respuesta trae datos de un alumno o montos') from wa_r;

-- ===================================================================== W2. Órdenes por semana
-- Esta semana la clase. La pasada la unidad y el otro curso. La devuelta de hace 2, la del contracargo de hace 4, la
-- pendiente y la de in2 no salen
select pg_temp.expect(pg_temp.serie(r, 'orders') = '1,2,0,0,0,0,0,0,0,0,0,0,0,0',
  'W2. Las compras no son las esperadas, ' || pg_temp.serie(r, 'orders')) from wa_r;
-- El mismo total que Mis ventas
select pg_temp.expect(
  (select sum((e ->> 'orders')::integer) from wa_r, jsonb_array_elements(r -> 'weeks') e)
    = (select count(*) from public.instr_sales()),
  'W2. El total de compras debía coincidir con instr_sales');
rollback to savepoint s;
-- Dos productos del mismo alumno y del mismo carrito son dos órdenes, como en instr_sales. Se escriben sin disparadores ni
-- llaves porque son solo para esta lectura
savepoint s;
set local session_replication_role = replica;
insert into public.orders (user_id, product_id, price_id, list_price_mxn, credits_applied_mxn, charged_mxn, status, paid_at,
    checkout_id)
  select pg_temp.id('u6'), pp.product_id, pp.id, pp.amount_mxn, 0, pp.amount_mxn, 'paid', pg_temp.ts(0), pg_temp.id('carrito')
  from public.product_prices pp where pp.product_id in (pg_temp.id('PL1'), pg_temp.id('PS5'));
set local session_replication_role = origin;
select pg_temp.as_user('in1');
select pg_temp.expect(
  (pg_temp.week(r, 0) ->> 'orders')::integer = 3
  and (select sum((e ->> 'orders')::integer) from jsonb_array_elements(r -> 'weeks') e)
    = (select count(*) from public.instr_sales()),
  'W2. Un carrito con dos productos debía contar dos órdenes, igual que instr_sales, ' || r::text)
  from (select public.instr_weekly_activity() as r) x;
rollback to savepoint s;
-- Una compra pagada solo con créditos, en 0, no cuenta. Se escribe sin disparadores ni llaves porque es solo para esta lectura
savepoint s;
set local session_replication_role = replica;
insert into public.orders (user_id, product_id, price_id, list_price_mxn, credits_applied_mxn, charged_mxn, status, paid_at,
    checkout_id)
  select pg_temp.id('u6'), pg_temp.id('PL1'), pp.id, 100, 100, 0, 'paid', pg_temp.ts(0), pg_temp.id('carrito')
  from public.product_prices pp where pp.product_id = pg_temp.id('PL1');
set local session_replication_role = origin;
select pg_temp.as_user('in1');
select pg_temp.expect((pg_temp.week(public.instr_weekly_activity(), 0) ->> 'orders')::integer = 1,
  'W2. Una compra pagada solo con créditos contó como compra');
rollback to savepoint s;

-- ===================================================================== W3. Cuántas semanas
savepoint s;
select pg_temp.as_user('in1');
select pg_temp.expect(
  jsonb_array_length(public.instr_weekly_activity(null, null) -> 'weeks') = 14
  and jsonb_array_length(public.instr_weekly_activity(null, 0) -> 'weeks') = 1
  and jsonb_array_length(public.instr_weekly_activity(null, -3) -> 'weeks') = 1
  and jsonb_array_length(public.instr_weekly_activity(null, 500) -> 'weeks') = 53,
  'W3. El número de semanas debía quedar entre 1 y 53, y en 14 si no se pide');
-- Con 15 semanas ya entra u7
select pg_temp.expect((pg_temp.week(public.instr_weekly_activity(null, 15), 14) ->> 'active')::integer = 1,
  'W3. Con 15 semanas debía entrar el alumno que quedaba fuera por un segundo');
-- El umbral se mide en lo que se pide. En 4 semanas hay seis alumnos y en la de hoy solo tres
select pg_temp.expect(
  pg_temp.serie(public.instr_weekly_activity(null, 4), 'active') = '3,2,0,1'
  and pg_temp.serie(public.instr_weekly_activity(null, 1), 'active') = '-'
  and public.instr_weekly_activity(null, 1) -> 'calibrating' = 'true'::jsonb,
  'W3. Con 4 semanas debían salir los activos y con 1 debía calibrar');
rollback to savepoint s;

-- ===================================================================== K1. Calibrando
-- in2 tiene un solo alumno. No sale en qué semana estudió, y su compra sí
savepoint s;
select pg_temp.as_user('in2');
select pg_temp.expect(
  r -> 'calibrating' = 'true'::jsonb and jsonb_array_length(r -> 'weeks') = 14
  and not exists (select 1 from jsonb_array_elements(r -> 'weeks') e where e -> 'active' <> 'null'::jsonb)
  and (pg_temp.week(r, 0) ->> 'orders')::integer = 1,
  'K1. Con un alumno debía calibrar y dar solo las compras, ' || r::text)
  from (select public.instr_weekly_activity() as r) x;
rollback to savepoint s;
-- Cuatro alumnos, uno en muchas semanas, y el equipo. Sigue calibrando. Con el quinto deja de calibrar
savepoint s;
select pg_temp.give('u' || n, 'subject', 'S9', pg_temp.ts(3), now() + interval '90 days') from generate_series(1, 4) as n;
select pg_temp.play('u6', 'L9', pg_temp.ts(w)) from generate_series(1, 8) as w;
select pg_temp.play('u' || n, 'L9', pg_temp.ts(1)) from generate_series(1, 3) as n;
select pg_temp.play('in2', 'L9', pg_temp.ts(1), true);
select pg_temp.play('adm', 'L9', pg_temp.ts(1), true);
select pg_temp.as_user('in2');
select pg_temp.expect(public.instr_weekly_activity() -> 'calibrating' = 'true'::jsonb,
  'K1. Con cuatro alumnos distintos debía seguir calibrando');
reset role;
select pg_temp.file('u4', 'L9', pg_temp.ts(1));
select pg_temp.as_user('in2');
select pg_temp.expect(r -> 'calibrating' = 'false'::jsonb
  and pg_temp.serie(r, 'active') = '1,5,1,1,1,1,1,1,1,0,0,0,0,0',
  'K1. Con el quinto alumno debían salir los activos, ' || r::text)
  from (select public.instr_weekly_activity() as r) x;
rollback to savepoint s;

-- ===================================================================== M1. La clase de muestra
-- u8 no tiene ningún acceso y u9 solo tiene herramientas. u3 es alumno del otro curso de in1. Ninguno es alumno de S1, así
-- que ni su video, ni su archivo, ni su cuestionario de la muestra cuentan
savepoint s;
select pg_temp.give('u9', 'tools', null, pg_temp.ts(20), now() + interval '90 days');
select pg_temp.play(u, 'LM', pg_temp.ts(2)) from unnest(array['u3', 'u8', 'u9']) as u;
select pg_temp.file('u8', 'LM', pg_temp.ts(2));
select pg_temp.attempt('u8', 'QM', pg_temp.ts(2));
select pg_temp.as_user('in1');
select pg_temp.expect(pg_temp.serie(r, 'active') = '3,2,0,1,0,0,0,0,0,0,0,0,0,1',
  'M1. Quien solo vio la clase de muestra contó como alumno activo, ' || r::text)
  from (select public.instr_weekly_activity() as r) x;
reset role;
-- u7 tiene el curso y abre la muestra, y sí cuenta. u8 recibe el curso la semana pasada. Cuenta desde entonces y lo de antes
-- sigue sin contar
select pg_temp.play('u7', 'LM', pg_temp.ts(5));
select pg_temp.give('u8', 'subject', 'S1', pg_temp.ts(1), now() + interval '90 days');
select pg_temp.play('u8', 'LM', pg_temp.ts(1, interval '1 day'));
select pg_temp.as_user('in1');
select pg_temp.expect(pg_temp.serie(r, 'active') = '3,3,0,1,0,1,0,0,0,0,0,0,0,1',
  'M1. Con acceso al curso la muestra debía contar, y solo desde que lo tiene, ' || r::text)
  from (select public.instr_weekly_activity() as r) x;
rollback to savepoint s;
-- Cuatro cuentas sin acceso al curso de in2, más su único alumno, son cinco personas y sigue calibrando
savepoint s;
select pg_temp.play('u' || n, 'L9', pg_temp.ts(1)) from generate_series(1, 4) as n;
select pg_temp.as_user('in2');
select pg_temp.expect(public.instr_weekly_activity() -> 'calibrating' = 'true'::jsonb,
  'M1. Quien no tiene acceso al curso sacó la gráfica de calibrando');
rollback to savepoint s;

-- ===================================================================== Q1. El cuestionario de la clase solo
-- u7 no abre video ni baja archivo hace 5 semanas. Lo único que hay es su cuestionario
savepoint s;
select pg_temp.attempt('u7', 'Q1', pg_temp.ts(5));
select pg_temp.as_user('in1');
select pg_temp.expect(pg_temp.serie(r, 'active') = '3,2,0,1,0,1,0,0,0,0,0,0,0,1',
  'Q1. El cuestionario de la clase debía contar por sí solo, ' || r::text)
  from (select public.instr_weekly_activity() as r) x;
rollback to savepoint s;

-- ===================================================================== S1. Un solo curso
-- S1 tiene cuatro alumnos (u1, u2, u4 y u5), así que calibra, y dos compras. S5 no se le suma
savepoint s;
select pg_temp.as_user('in1');
select pg_temp.expect(
  r -> 'calibrating' = 'true'::jsonb and pg_temp.serie(r, 'orders') = '1,1,0,0,0,0,0,0,0,0,0,0,0,0',
  'S1. El curso pedido debía calibrar y dar solo sus compras, ' || r::text)
  from (select public.instr_weekly_activity(pg_temp.id('S1')) as r) x;
-- El curso y el número de semanas se pueden pedir juntos
select pg_temp.expect(pg_temp.serie(public.instr_weekly_activity(pg_temp.id('S1'), 2), 'orders') = '1,1',
  'S1. Con curso y dos semanas debían salir las dos semanas de ese curso');
reset role;
select pg_temp.give('u3', 'subject', 'S1', pg_temp.ts(3), now() + interval '90 days');
select pg_temp.play('u3', 'L1', pg_temp.ts(2));
select pg_temp.as_user('in1');
select pg_temp.expect(pg_temp.serie(r, 'active') = '2,2,1,0,0,0,0,0,0,0,0,0,0,1',
  'S1. Con cinco alumnos en el curso debían salir solo los suyos, ' || r::text)
  from (select public.instr_weekly_activity(pg_temp.id('S1')) as r) x;
rollback to savepoint s;

-- ===================================================================== S2. Lo que no cuenta y lo que se conserva
savepoint s;
insert into public.lesson_seen_marks (user_id, lesson_id, marked_at)
  values (pg_temp.id('u7'), pg_temp.id('L1'), pg_temp.ts(0));
update public.lessons set status = 'archived' where id = pg_temp.id('L5');
select pg_temp.as_user('in1');
select pg_temp.expect(pg_temp.serie(public.instr_weekly_activity(), 'active') = '3,2,0,1,0,0,0,0,0,0,0,0,0,1',
  'S2. La marca de clase vista contó, o la clase eliminada perdió lo que ya había pasado');
rollback to savepoint s;

-- ===================================================================== S3. El curso cambia de instructor
savepoint s;
update public.subjects set instructor_id = pg_temp.id('in2') where id = pg_temp.id('S1');
select pg_temp.as_user('in1');
select pg_temp.expect(
  pg_temp.hint(format('select public.instr_weekly_activity(%L)', pg_temp.id('S1'))) = 'not_found'
  and pg_temp.serie(public.instr_weekly_activity(), 'orders') = '0,1,0,0,0,0,0,0,0,0,0,0,0,0',
  'S3. El instructor de antes siguió viendo el curso');
-- in2 suma a u1, u2, u4 y u5 con su u6, que son cinco
select pg_temp.as_user('in2');
select pg_temp.expect(pg_temp.serie(public.instr_weekly_activity(), 'active') = '3,2,0,0,0,0,0,0,0,0,0,0,0,1',
  'S3. El instructor nuevo debía ver la actividad del curso, ' || pg_temp.serie(public.instr_weekly_activity(), 'active'));
rollback to savepoint s;

-- ===================================================================== N1. Quién no puede
savepoint s;
select pg_temp.as_anon();
select pg_temp.expect(pg_temp.state('select public.instr_weekly_activity()') = '42501', 'N1. Un visitante usó la función');
rollback to savepoint s;
savepoint s;
select pg_temp.as_no_session();
select pg_temp.expect(pg_temp.state('select public.instr_weekly_activity()') = '28000', 'N1. Sin sesión se usó la función');
rollback to savepoint s;
savepoint s;
select pg_temp.as_user('u1');
select pg_temp.expect(
  pg_temp.state('select public.instr_weekly_activity()') = '42501'
  and pg_temp.state(format('select public.instr_weekly_activity(%L)', pg_temp.id('S1'))) = '42501',
  'N1. Un alumno usó la función');
rollback to savepoint s;
-- Lo ajeno y lo que no existe contestan igual
savepoint s;
select pg_temp.as_user('in2');
select pg_temp.expect(
  pg_temp.hint(format('select public.instr_weekly_activity(%L)', pg_temp.id('S1'))) = 'not_found'
  and pg_temp.hint(format('select public.instr_weekly_activity(%L)', pg_temp.id('nada'))) = 'not_found',
  'N1. Un curso ajeno debía contestar igual que uno que no existe');
rollback to savepoint s;
-- Desde otro dispositivo, o con un token sin session_id, tampoco. Desde el activo sí
savepoint s;
insert into public.device_sessions (user_id, device_id, label, session_id)
  values (pg_temp.id('in1'), 'wa-dev', 'Chrome en Windows', 'ses-real');
select pg_temp.as_user('in1', 'ses-otra');
select pg_temp.expect(pg_temp.state('select public.instr_weekly_activity()') = '42501', 'N1. Otro dispositivo usó la función');
select pg_temp.as_user('in1');
select pg_temp.expect(pg_temp.state('select public.instr_weekly_activity()') = '42501',
  'N1. Un token sin session_id usó la función');
select pg_temp.as_user('in1', 'ses-real');
select pg_temp.expect(pg_temp.state('select public.instr_weekly_activity()') = 'ok',
  'N1. El dispositivo activo debía poder usar la función');
rollback to savepoint s;

-- ===================================================================== D1. El admin
savepoint s;
select pg_temp.as_user('adm');
select pg_temp.expect(
  a -> 'calibrating' = 'true'::jsonb and pg_temp.serie(a, 'orders') = '0,0,0,0,0,0,0,0,0,0,0,0,0,0'
  and pg_temp.serie(b, 'orders') = '1,1,0,0,0,0,0,0,0,0,0,0,0,0',
  'D1. El admin debía ver las de un curso cuando lo pide y ninguna a su nombre')
  from (select public.instr_weekly_activity() as a, public.instr_weekly_activity(pg_temp.id('S1')) as b) x;
-- Un curso que no existe no le da error al admin, igual que en instr_quiz_results. Contesta en ceros y calibrando
select pg_temp.expect(
  r -> 'calibrating' = 'true'::jsonb and pg_temp.serie(r, 'orders') = '0,0,0,0,0,0,0,0,0,0,0,0,0,0',
  'D1. Un curso que no existe debía salir en ceros y calibrando, ' || r::text)
  from (select public.instr_weekly_activity(pg_temp.id('nada')) as r) x;
rollback to savepoint s;

-- ===================================================================== Z1. Nada se escribió
select pg_temp.expect(
  (select plays from wa_before) = (select count(*) from public.lesson_playback_log)
  and (select files from wa_before) = (select count(*) from public.lesson_file_log)
  and (select attempts from wa_before) = (select count(*) from public.quiz_attempts)
  and (select orders from wa_before) = (select count(*) from public.orders),
  'Z1. Leer la actividad no debía escribir nada');

rollback;

\echo 'TODAS LAS PRUEBAS DE LA ACTIVIDAD DEL INSTRUCTOR PASARON'
