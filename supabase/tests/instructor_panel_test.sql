-- Pruebas del panel de instructor (D1, migración 20261224000001_instructor_panel.sql). Corre sobre la misma base que las
-- demás, con usuarios y catálogo propios (prefijo d1) y dentro de una sola transacción que se deshace al final. Los
-- precios son valores claramente de prueba. Una consulta no ve lo que escribe una función volátil llamada en esa misma
-- sentencia, así que cada escritura va en una sentencia y cada lectura en otra
-- Prueba
--   P1  permisos de las funciones y de las tablas
--   P2  alumno, anónimo, sin sesión e instructor con otro dispositivo, rechazados
--   P3  un instructor crea materia, bloque y clase con cuestionario y archivo, y la publica
--   P4  lo ajeno contesta como no encontrado, en cada función y también lo que no existe
--   P5  precio, producto y dueño no se tocan, ni por función ni por la API
--   P6  alumnos y ventas de lo suyo, y solo lo suyo, sin datos de más
--   P7  intentos hechos, pregunta y cuestionario
--   P8  archivos con ruta armada por el servidor
--   P9  borrar, esconder y reordenar
--   P10 página de citas
--   P11 candado de archivos, bitácora del admin, accesos al borrar, cuestionario en borrador, partes y ventas
--   P12 esconder el cuestionario que sostiene una clase publicada no se permite
\set ON_ERROR_STOP on

create or replace function pg_temp.id(k text) returns uuid language plpgsql immutable as $$
declare
  v text := '{
    "adm": "d1000000-0000-0000-0000-0000000000a1",
    "in1": "d1000000-0000-0000-0000-0000000000b1", "in2": "d1000000-0000-0000-0000-0000000000b2",
    "in3": "d1000000-0000-0000-0000-0000000000b3",
    "st1": "d1000000-0000-0000-0000-0000000000c1", "st2": "d1000000-0000-0000-0000-0000000000c2",
    "SB": "d1100000-0000-0000-0000-000000000002", "BB": "d1200000-0000-0000-0000-000000000002",
    "LB": "d1300000-0000-0000-0000-000000000002", "QB": "d1400000-0000-0000-0000-000000000002",
    "SA": "d1100000-0000-0000-0000-000000000001", "BA": "d1200000-0000-0000-0000-000000000001",
    "LA": "d1300000-0000-0000-0000-000000000001",
    "PA": "d1500000-0000-0000-0000-000000000001", "PB": "d1500000-0000-0000-0000-000000000002",
    "ZZ": "d1ffffff-ffff-ffff-ffff-ffffffffffff"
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

create or replace function pg_temp.as_service() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  execute 'set local role service_role';
end $$;

create or replace function pg_temp.expect(ok boolean, msg text) returns void language plpgsql as $$
begin
  if not coalesce(ok, false) then raise exception 'FALLA %', msg; end if;
end $$;

-- El código de error de una sentencia, o su hint si se pide. 'ok' si no falló
create or replace function pg_temp.state(stmt text) returns text language plpgsql as $$
begin
  execute stmt;
  return 'ok';
exception when others then
  return sqlstate;
end $$;

create or replace function pg_temp.hint(stmt text) returns text language plpgsql as $$
declare
  h text;
begin
  execute stmt;
  return 'ok';
exception when others then
  get stacked diagnostics h = pg_exception_hint;
  return coalesce(h, sqlstate);
end $$;

-- Cada llamada con argumentos válidos, para probar que nadie sin rol de instructor la ejecuta
create or replace function pg_temp.panel_calls() returns text[] language sql as $$
  select array[
    $q$select * from public.instr_list_subjects()$q$,
    format($q$select public.instr_get_subject(%L)$q$, pg_temp.id('SA')),
    $q$select public.instr_create_subject('x', 'y')$q$,
    format($q$select public.instr_update_subject(%L, 'x', 'y')$q$, pg_temp.id('SA')),
    format($q$select public.instr_create_block(%L, 'x', 'y')$q$, pg_temp.id('SA')),
    format($q$select public.instr_update_block(%L, 'x', 'y')$q$, pg_temp.id('BA')),
    format($q$select public.instr_create_lesson(%L, 'x', 'y', 60)$q$, pg_temp.id('BA')),
    format($q$select public.instr_update_lesson(%L, 'x', 'y', 60)$q$, pg_temp.id('LA')),
    format($q$select public.instr_get_lesson(%L)$q$, pg_temp.id('LA')),
    format($q$select public.instr_set_status('lesson', %L, 'hidden')$q$, pg_temp.id('LA')),
    format($q$select public.instr_delete('lesson', %L)$q$, pg_temp.id('LA')),
    format($q$select public.instr_reorder('lesson', %L, array[%L]::uuid[])$q$, pg_temp.id('BA'), pg_temp.id('LA')),
    format($q$select * from public.instr_list_quizzes('lesson', %L)$q$, pg_temp.id('LA')),
    format($q$select public.instr_get_quiz(%L)$q$, pg_temp.id('QB')),
    format($q$select public.instr_create_quiz('lesson', %L, 'x', null)$q$, pg_temp.id('LA')),
    format($q$select public.instr_update_quiz(%L, 'x', null)$q$, pg_temp.id('QB')),
    format($q$select public.instr_set_quiz_status(%L, 'hidden')$q$, pg_temp.id('QB')),
    format($q$select public.instr_delete_quiz(%L)$q$, pg_temp.id('QB')),
    format($q$select public.instr_save_question(%L, null, 'true_false', 'x', '[]', '["true"]', '', '[]')$q$, pg_temp.id('QB')),
    format($q$select public.instr_delete_question(%L)$q$, pg_temp.id('ZZ')),
    format($q$select public.instr_reorder_questions(%L, array[]::uuid[])$q$, pg_temp.id('QB')),
    $q$select * from public.instr_students(null, 10, 0)$q$,
    $q$select * from public.instr_sales(null, null, 10, 0)$q$,
    $q$select * from public.instr_sales_by_month(6)$q$,
    $q$select public.instr_my_profile()$q$,
    $q$select public.instr_set_booking_url('https://citas.ejemplo.mx/yo')$q$
  ]
$$;

-- ===================================================================== Preparación, dentro de la transacción
begin;

insert into auth.users (id, email, raw_user_meta_data) values
  (pg_temp.id('adm'), 'd1-admin@x.mx', '{"alias":"D1 Admin"}'),
  (pg_temp.id('in1'), 'd1-instructor1@x.mx', '{"alias":"D1 Instructor 1"}'),
  (pg_temp.id('in2'), 'd1-instructor2@x.mx', '{"alias":"D1 Instructor 2"}'),
  (pg_temp.id('in3'), 'd1-instructor3@x.mx', '{"alias":"D1 Instructor 3"}'),
  (pg_temp.id('st1'), 'd1-alumno-a@x.mx', '{"alias":"D1 Alumno A"}'),
  (pg_temp.id('st2'), 'd1-alumno-b@x.mx', '{"alias":"D1 Alumno B"}');
update public.user_roles set role = 'admin' where user_id = pg_temp.id('adm');
update public.user_roles set role = 'instructor' where user_id in (pg_temp.id('in1'), pg_temp.id('in2'), pg_temp.id('in3'));
-- in3 registró un dispositivo y su sesión activa es otra
insert into public.device_sessions (user_id, device_id, label, session_id)
  values (pg_temp.id('in3'), 'd1-dev', 'Chrome en Windows', 'ses-real');

-- Materia A de in1 (con una clase publicada) y materia B de in2 (con una clase y un cuestionario publicados)
insert into public.subjects (id, slug, title, instructor_id, status, position) values
  (pg_temp.id('SA'), 'd1-fisio-a', 'D1 Fisiología A', pg_temp.id('in1'), 'published', 900),
  (pg_temp.id('SB'), 'd1-fisio-b', 'D1 Fisiología B', pg_temp.id('in2'), 'published', 901);
insert into public.blocks (id, subject_id, slug, title, status, position) values
  (pg_temp.id('BA'), pg_temp.id('SA'), 'bloque-a', 'D1 Bloque A', 'published', 0),
  (pg_temp.id('BB'), pg_temp.id('SB'), 'bloque-b', 'D1 Bloque B', 'published', 0);
insert into public.lessons (id, block_id, title, status, position, duration_seconds) values
  (pg_temp.id('LA'), pg_temp.id('BA'), 'D1 Clase A', 'published', 0, 600),
  (pg_temp.id('LB'), pg_temp.id('BB'), 'D1 Clase B', 'published', 0, 600);
insert into public.quizzes (id, lesson_id, title, status, position) values
  (pg_temp.id('QB'), pg_temp.id('LB'), 'D1 Quiz B', 'published', 0);
insert into public.quiz_questions (quiz_id, position, kind, prompt, options, correct)
  values (pg_temp.id('QB'), 0, 'true_false', 'D1 pregunta de B', '[]', '["true"]');

-- Productos y compras. Precios de prueba. PA es de la materia de in1 y PB de la de in2
insert into public.products (id, kind, subject_id, access_months, visible) values
  (pg_temp.id('PA'), 'subject', pg_temp.id('SA'), 6, true),
  (pg_temp.id('PB'), 'subject', pg_temp.id('SB'), 6, true);
insert into public.product_prices (product_id, amount_mxn, billing) values
  (pg_temp.id('PA'), 7.77, 'one_time'), (pg_temp.id('PB'), 8.88, 'one_time');
insert into public.orders (user_id, product_id, price_id, list_price_mxn, charged_mxn, status, paid_at, access_months)
  select pg_temp.id('st1'), pp.product_id, pp.id, pp.amount_mxn, pp.amount_mxn, 'paid', now(), 6
  from public.product_prices pp where pp.product_id = pg_temp.id('PA');
insert into public.orders (user_id, product_id, price_id, list_price_mxn, charged_mxn, status, paid_at, access_months)
  select pg_temp.id('st2'), pp.product_id, pp.id, pp.amount_mxn, pp.amount_mxn, 'paid', now(), 6
  from public.product_prices pp where pp.product_id = pg_temp.id('PB');
-- Una orden de A que se reembolsó no cuenta
insert into public.orders (user_id, product_id, price_id, list_price_mxn, charged_mxn, status, paid_at, access_months)
  select pg_temp.id('st2'), pp.product_id, pp.id, pp.amount_mxn, pp.amount_mxn, 'pending', null, 6
  from public.product_prices pp where pp.product_id = pg_temp.id('PA');
update public.orders set status = 'paid', paid_at = now() where user_id = pg_temp.id('st2') and product_id = pg_temp.id('PA');
update public.orders set status = 'refunded' where user_id = pg_temp.id('st2') and product_id = pg_temp.id('PA');
-- Accesos. st1 tiene la materia A. st2 tiene la B
select public.grant_access(pg_temp.id('st1'), 'subject', pg_temp.id('SA'), now() - interval '1 day', now() + interval '60 days', 'migration');
select public.grant_access(pg_temp.id('st2'), 'subject', pg_temp.id('SB'), now() - interval '1 day', now() + interval '60 days', 'migration');

-- ===================================================================== P1. Permisos
do $$
declare
  f text;
begin
  for f in select p.oid::regprocedure::text from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.proname like 'instr\_%'
      and p.proname not in ('instr_valid_booking_url', 'instr_gate', 'instr_deny', 'instr_fail', 'instr_text',
        'instr_slug', 'instr_user_manages_lesson', 'instr_subject_of', 'instr_audit', 'instr_lesson_history') loop
    if has_function_privilege('anon', f, 'execute') or has_function_privilege('service_role', f, 'execute')
       or not has_function_privilege('authenticated', f, 'execute') then
      raise exception 'FALLA P1. Permisos de % distintos a los esperados', f;
    end if;
  end loop;
  for f in select p.oid::regprocedure::text from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.proname in ('instr_valid_booking_url', 'instr_gate', 'instr_deny', 'instr_fail', 'instr_text',
        'instr_slug', 'instr_user_manages_lesson', 'instr_subject_of', 'instr_audit', 'instr_lesson_history') loop
    if has_function_privilege('anon', f, 'execute') or has_function_privilege('authenticated', f, 'execute')
       or has_function_privilege('service_role', f, 'execute') then
      raise exception 'FALLA P1. La API puede ejecutar la ayuda interna %', f;
    end if;
  end loop;
  foreach f in array array['public.register_lesson_file(uuid, uuid, text, text, text)', 'public.remove_lesson_file(uuid, uuid)'] loop
    if has_function_privilege('anon', f, 'execute') or has_function_privilege('authenticated', f, 'execute')
       or not has_function_privilege('service_role', f, 'execute') then
      raise exception 'FALLA P1. Permisos de % distintos a los esperados', f;
    end if;
  end loop;
end $$;
select pg_temp.expect(
  (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname like 'instr\_%') >= 30
  and not has_table_privilege('anon', 'public.instructors', 'select,insert,update,delete')
  and not has_table_privilege('authenticated', 'public.instructors', 'select,insert,update,delete')
  and not has_table_privilege('service_role', 'public.instructors', 'select,insert,update,delete')
  and (select relrowsecurity from pg_class where oid = 'public.instructors'::regclass),
  'P1. Faltan funciones o instructors tiene permisos para la API');
-- Ninguna función del panel recibe precio, producto, dueño, ruta, llave de carga, muestra gratis ni id de Bunny
select pg_temp.expect(
  (select count(*) = 0 from pg_proc
   where pronamespace = 'public'::regnamespace and (proname like 'instr\_%' or proname in ('register_lesson_file', 'remove_lesson_file'))
     and coalesce(proargnames::text, '') ~* 'price|product|instructor|owner|legacy|sample|bunny|storage|status_override'),
  'P1. Una función del panel recibe precio, producto, dueño, llave de carga, muestra o ruta de almacenamiento');

-- ===================================================================== P2. Quién entra
do $$
declare
  c text;
  k text;
  r text;
begin
  foreach k in array array['st1', 'st2'] loop
    perform pg_temp.as_user(k);
    foreach c in array pg_temp.panel_calls() loop
      r := pg_temp.state(c);
      if r <> '42501' then raise exception 'FALLA P2. % debía recibir 42501 en % y recibió %', k, c, r; end if;
    end loop;
    reset role;
  end loop;
  perform pg_temp.as_no_session();
  foreach c in array pg_temp.panel_calls() loop
    r := pg_temp.state(c);
    if r <> '28000' then raise exception 'FALLA P2. Sin usuario debía recibir 28000 en % y recibió %', c, r; end if;
  end loop;
  reset role;
  perform pg_temp.as_anon();
  foreach c in array pg_temp.panel_calls() loop
    r := pg_temp.state(c);
    if r <> '42501' then raise exception 'FALLA P2. anon debía recibir 42501 en % y recibió %', c, r; end if;
  end loop;
  reset role;
  -- Un instructor desde un dispositivo que no es el activo
  perform pg_temp.as_user('in3', 'ses-otra');
  foreach c in array pg_temp.panel_calls() loop
    r := pg_temp.state(c);
    if r <> '42501' then raise exception 'FALLA P2. in3 con otra sesión debía recibir 42501 en % y recibió %', c, r; end if;
  end loop;
  reset role;
end $$;

select pg_temp.as_user('in3', 'ses-real');
select pg_temp.expect(pg_temp.state($q$select * from public.instr_list_subjects()$q$) = 'ok',
  'P2. in3 desde su dispositivo activo no pudo usar el panel');
reset role;
-- Con requireMfa, el instructor sin aal2 cuenta como alumno y se rechaza
insert into public.platform_settings (key, value) values ('feature_flags', '{"requireMfa": true}')
  on conflict (key) do update set value = public.platform_settings.value || '{"requireMfa": true}';
select pg_temp.as_user('in1', null, 'aal1');
select pg_temp.expect(pg_temp.state($q$select * from public.instr_list_subjects()$q$) = '42501',
  'P2. Un instructor sin segundo factor usó el panel');
reset role;
select pg_temp.as_user('in1', null, 'aal2');
select pg_temp.expect(pg_temp.state($q$select * from public.instr_list_subjects()$q$) = 'ok',
  'P2. Un instructor con segundo factor no pudo usar el panel');
reset role;
update public.platform_settings set value = value || '{"requireMfa": false}' where key = 'feature_flags';

-- ===================================================================== P3. El flujo de un instructor
select pg_temp.as_user('in1');
select set_config('d1.s', public.instr_create_subject('  D1 Fisiología nueva  ', 'Descripción de prueba')::text, true);
select pg_temp.expect(
  (select count(*) = 2 from public.instr_list_subjects()) and
  (select s.status = 'draft' and s.title = 'D1 Fisiología nueva' and s.block_count = 0
   from public.instr_list_subjects() s where s.id = current_setting('d1.s')::uuid),
  'P3. La materia nueva no salió en borrador y con su título recortado');
reset role;
select pg_temp.expect(
  (select instructor_id = pg_temp.id('in1') and slug ~ '^d1-fisiologia-nueva-[0-9a-f]{6}$' and legacy_key is null
   from public.subjects where id = current_setting('d1.s')::uuid),
  'P3. La materia nueva no quedó a nombre del instructor con su dirección armada');
-- Títulos y textos inválidos
select pg_temp.as_user('in1');
select pg_temp.expect(
  pg_temp.hint($q$select public.instr_create_subject('   ', '')$q$) = 'invalid_title'
  and pg_temp.hint(format($q$select public.instr_create_block(%L, repeat('x', 121), '')$q$, current_setting('d1.s'))) = 'invalid_title'
  and pg_temp.hint(format($q$select public.instr_create_lesson(%L, 'x', '', -5)$q$, pg_temp.id('BA'))) = 'invalid_duration',
  'P3. Un título vacío, uno largo o una duración negativa debían rechazarse');
select set_config('d1.b', public.instr_create_block(current_setting('d1.s')::uuid, 'D1 Bloque uno', 'desc')::text, true);
select set_config('d1.b2', public.instr_create_block(current_setting('d1.s')::uuid, 'D1 Bloque dos', '')::text, true);
select set_config('d1.l', public.instr_create_lesson(current_setting('d1.b')::uuid, 'D1 Clase uno', 'desc', 900)::text, true);
select set_config('d1.l2', public.instr_create_lesson(current_setting('d1.b')::uuid, 'D1 Clase dos', '', null)::text, true);
select public.instr_update_lesson(current_setting('d1.l')::uuid, 'D1 Clase uno editada', 'otra', 1200);
select pg_temp.expect(
  (select (v -> 'blocks' -> 0 ->> 'title') = 'D1 Bloque uno'
     and jsonb_array_length(v -> 'blocks') = 2
     and jsonb_array_length(v -> 'blocks' -> 0 -> 'lessons') = 2
     and (v -> 'blocks' -> 0 -> 'lessons' -> 0 ->> 'title') = 'D1 Clase uno editada'
     and (v -> 'blocks' -> 0 -> 'lessons' -> 0 ->> 'duration_seconds') = '1200'
   from (select public.instr_get_subject(current_setting('d1.s')::uuid) as v) x),
  'P3. El editor de la materia no trae sus bloques y clases en orden');
-- Publicar pide lo mínimo
select pg_temp.expect(
  pg_temp.hint(format($q$select public.instr_set_status('lesson', %L, 'published')$q$, current_setting('d1.l'))) = 'needs_content'
  and pg_temp.hint(format($q$select public.instr_set_status('block', %L, 'published')$q$, current_setting('d1.b'))) = 'needs_lesson'
  and pg_temp.hint(format($q$select public.instr_set_status('subject', %L, 'published')$q$, current_setting('d1.s'))) = 'needs_block'
  and pg_temp.hint(format($q$select public.instr_set_status('lesson', %L, 'hidden')$q$, current_setting('d1.l'))) = 'cannot_hide_draft'
  -- draft ya es un estado válido, para retirar de aprobación (20270122000001_instructor_fixes.sql). Un estado que no
  -- existe se sigue rechazando
  and pg_temp.hint(format($q$select public.instr_set_status('lesson', %L, 'archived')$q$, current_setting('d1.l'))) = 'invalid',
  'P3. Publicar sin contenido, o pedir un estado que no existe, debía rechazarse');
-- Cuestionario con sus cuatro tipos
select set_config('d1.q', public.instr_create_quiz('lesson', current_setting('d1.l')::uuid, 'D1 Quiz', 600)::text, true);
select pg_temp.expect(
  pg_temp.hint(format($q$select public.instr_set_quiz_status(%L, 'published')$q$, current_setting('d1.q'))) = 'needs_questions'
  and pg_temp.hint(format($q$select public.instr_create_quiz('lesson', %L, 'x', 5)$q$, current_setting('d1.l'))) = 'invalid_time'
  and pg_temp.hint(format($q$select public.instr_save_question(%L, null, 'single', 'x', '[{"id":"a","text":"A"}]', '["a"]', '', '[]')$q$,
    current_setting('d1.q'))) = 'invalid_question'
  and pg_temp.hint(format($q$select public.instr_save_question(%L, null, 'fill_blank', 'x', '[]', '[7]', '', '[]')$q$,
    current_setting('d1.q'))) = 'invalid_question',
  'P3. Un cuestionario sin preguntas o una pregunta mal formada debían rechazarse');
select public.instr_save_question(current_setting('d1.q')::uuid, null, 'single', '¿Cuál es correcta?',
  '[{"id":"a","text":"Uno"},{"id":"b","text":"Dos"}]', '["b"]', 'Porque dos', '[]');
select public.instr_save_question(current_setting('d1.q')::uuid, null, 'multiple', '¿Cuáles?',
  '[{"id":"a","text":"Uno"},{"id":"b","text":"Dos"},{"id":"c","text":"Tres"}]', '["a","c"]', '', '[]');
select public.instr_save_question(current_setting('d1.q')::uuid, null, 'true_false', 'Verdadero o falso', '[]', '["false"]', '',
  '[{"tag":"anclaje","ai_generated":true}]');
select set_config('d1.qf', public.instr_save_question(current_setting('d1.q')::uuid, null, 'fill_blank', 'Completa', '[]',
  '["mitocondria"]', '', '[]')::text, true);
select pg_temp.expect(
  (select (v ->> 'question_count')::int = 4 and jsonb_array_length(v -> 'questions') = 4
     and (v -> 'questions' -> 0 -> 'correct') = '["b"]'::jsonb and (v ->> 'has_attempts') = 'false'
     and (v ->> 'scope') = 'lesson' and (v ->> 'time_limit_seconds') = '600'
   from (select public.instr_get_quiz(current_setting('d1.q')::uuid) as v) x)
  and (select count(*) = 1 and bool_and(title = 'D1 Quiz' and question_count = 4)
      from public.instr_list_quizzes('lesson', current_setting('d1.l')::uuid)),
  'P3. El editor del cuestionario no trae sus cuatro preguntas con las correctas');
-- Editar una pregunta
select public.instr_save_question(current_setting('d1.q')::uuid, current_setting('d1.qf')::uuid, 'fill_blank', 'Completa mejor',
  '[]', '["mitocondria","mitocondrias"]', 'Explica', '[]');
select pg_temp.expect(
  (select (q ->> 'prompt') = 'Completa mejor' and jsonb_array_length(q -> 'correct') = 2
   from (select jsonb_path_query(public.instr_get_quiz(current_setting('d1.q')::uuid), '$.questions[*] ? (@.kind == "fill_blank")') as q) x),
  'P3. Editar una pregunta no la cambió');
-- Un archivo lo registra el servidor
reset role;
select pg_temp.as_service();
select set_config('d1.path', current_setting('d1.l') || '/aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee.pdf', true);
select set_config('d1.file', public.register_lesson_file(pg_temp.id('in1'), current_setting('d1.l')::uuid,
  current_setting('d1.path'), 'pdf', ' Apuntes del tema ')::text, true);
reset role;
select pg_temp.expect(
  (select a.storage_path = current_setting('d1.path') and a.kind = 'pdf' and a.part = 1 and a.title = 'Apuntes del tema'
   from public.lesson_assets a where a.id = current_setting('d1.file')::uuid),
  'P3. register_lesson_file no guardó el archivo con la ruta armada');
-- Publicar de abajo hacia arriba
select pg_temp.as_user('in1');
select public.instr_set_status('lesson', current_setting('d1.l')::uuid, 'published');
select public.instr_set_quiz_status(current_setting('d1.q')::uuid, 'published');
select pg_temp.expect(
  pg_temp.hint(format($q$select public.instr_set_status('subject', %L, 'published')$q$, current_setting('d1.s'))) = 'needs_block',
  'P3. La materia se publicó con su bloque todavía en borrador');
select public.instr_set_status('block', current_setting('d1.b')::uuid, 'published');
select public.instr_set_status('subject', current_setting('d1.s')::uuid, 'published');
reset role;
-- Queda esperando aprobación (20270110000001). Aquí lo publica la base, aprobar se prueba en course_approval_test.sql
select pg_temp.expect(
  (select s.status = 'pending' from public.subjects s where s.id = current_setting('d1.s')::uuid)
  and (select b.status = 'pending' from public.blocks b where b.id = current_setting('d1.b')::uuid)
  and (select l.status = 'pending' from public.lessons l where l.id = current_setting('d1.l')::uuid),
  'P3. Lo que pidió publicar el instructor no quedó pendiente de aprobación');
update public.lessons set status = 'published' where id = current_setting('d1.l')::uuid;
update public.blocks set status = 'published' where id = current_setting('d1.b')::uuid;
update public.subjects set status = 'published' where id = current_setting('d1.s')::uuid;
select pg_temp.expect(
  (select s.status = 'published' from public.subjects s where s.id = current_setting('d1.s')::uuid)
  and (select b.status = 'published' from public.blocks b where b.id = current_setting('d1.b')::uuid)
  and (select l.status = 'published' and not l.is_free_sample from public.lessons l where l.id = current_setting('d1.l')::uuid)
  and (select z.status = 'published' and z.question_count = 4 from public.quizzes z where z.id = current_setting('d1.q')::uuid),
  'P3. Lo publicado no quedó publicado, o la clase quedó de muestra');
-- La vitrina lo ve sin sesión, y la clase sin publicar (l2) no
select pg_temp.as_anon();
select pg_temp.expect(
  exists (select 1 from public.subjects where id = current_setting('d1.s')::uuid)
  and exists (select 1 from public.lessons where id = current_setting('d1.l')::uuid)
  and not exists (select 1 from public.lessons where id = current_setting('d1.l2')::uuid),
  'P3. La vitrina no mostró lo publicado o mostró un borrador');
reset role;
-- Un alumno con acceso contesta el cuestionario y la correcta no sale antes de enviar
select public.grant_access(pg_temp.id('st2'), 'lesson', current_setting('d1.l')::uuid, now() - interval '1 day',
  now() + interval '30 days', 'migration');
select pg_temp.as_user('st2');
select pg_temp.expect(
  (select position('"correct"' in public.quiz_for_attempt(current_setting('d1.q')::uuid)::text) = 0
     and (public.quiz_for_attempt(current_setting('d1.q')::uuid) ->> 'ok')::boolean),
  'P3. El alumno recibió la correcta o no pudo abrir el cuestionario del instructor');
reset role;
-- Lo publicado no se borra ni se retira a borrador, y esconder se puede. La clase publicada ahora se archiva
-- (20270118000003), salvo que tenga alumnos con acceso vigente a esa clase, como aquí st2. Lo cubre a fondo
-- admin_people_and_lesson_delete_test.sql
select pg_temp.as_user('in1');
select pg_temp.expect(
  pg_temp.hint(format($q$select public.instr_delete('lesson', %L)$q$, current_setting('d1.l'))) = 'has_students'
  and pg_temp.hint(format($q$select public.instr_delete('block', %L)$q$, current_setting('d1.b'))) = 'not_draft'
  and pg_temp.hint(format($q$select public.instr_delete('subject', %L)$q$, current_setting('d1.s'))) = 'not_draft'
  and pg_temp.hint(format($q$select public.instr_delete_quiz(%L)$q$, current_setting('d1.q'))) = 'not_draft',
  'P3. Se borró o se intentó borrar lo publicado sin el rechazo esperado');
-- El borrador sin nada debajo sí se borra, con su bloque
select public.instr_delete('lesson', current_setting('d1.l2')::uuid);
select public.instr_delete('block', current_setting('d1.b2')::uuid);
reset role;
select pg_temp.expect(
  not exists (select 1 from public.lessons where id = current_setting('d1.l2')::uuid)
  and not exists (select 1 from public.blocks where id = current_setting('d1.b2')::uuid),
  'P3. Un borrador sin nada debajo no se borró');
select pg_temp.as_user('in1');
select public.instr_set_status('lesson', current_setting('d1.l')::uuid, 'hidden');
reset role;
select pg_temp.expect((select status = 'hidden' from public.lessons where id = current_setting('d1.l')::uuid),
  'P3. Esconder una clase no la escondió');
-- Y se vuelve a publicar
select pg_temp.as_user('in1');
select public.instr_set_status('lesson', current_setting('d1.l')::uuid, 'published');
reset role;
select set_config('d1.qbq', (select id::text from public.quiz_questions where quiz_id = pg_temp.id('QB') limit 1), false);

-- ===================================================================== P4. Lo ajeno
select pg_temp.as_user('in1');
do $$
declare
  c text;
  r text;
  h text;
begin
  -- La materia B es de in2, y lo que no existe contesta igual
  foreach c in array array[
    format($q$select public.instr_get_subject(%L)$q$, pg_temp.id('SB')),
    format($q$select public.instr_get_subject(%L)$q$, pg_temp.id('ZZ')),
    format($q$select public.instr_update_subject(%L, 'x', 'y')$q$, pg_temp.id('SB')),
    format($q$select public.instr_create_block(%L, 'x', 'y')$q$, pg_temp.id('SB')),
    format($q$select public.instr_update_block(%L, 'x', 'y')$q$, pg_temp.id('BB')),
    format($q$select public.instr_create_lesson(%L, 'x', 'y', 60)$q$, pg_temp.id('BB')),
    format($q$select public.instr_update_lesson(%L, 'x', 'y', 60)$q$, pg_temp.id('LB')),
    format($q$select public.instr_get_lesson(%L)$q$, pg_temp.id('LB')),
    format($q$select public.instr_set_status('lesson', %L, 'hidden')$q$, pg_temp.id('LB')),
    format($q$select public.instr_set_status('block', %L, 'hidden')$q$, pg_temp.id('BB')),
    format($q$select public.instr_set_status('subject', %L, 'hidden')$q$, pg_temp.id('SB')),
    format($q$select public.instr_delete('lesson', %L)$q$, pg_temp.id('LB')),
    format($q$select public.instr_reorder('lesson', %L, array[%L]::uuid[])$q$, pg_temp.id('BB'), pg_temp.id('LB')),
    format($q$select public.instr_reorder('block', %L, array[%L]::uuid[])$q$, pg_temp.id('SB'), pg_temp.id('BB')),
    format($q$select * from public.instr_list_quizzes('lesson', %L)$q$, pg_temp.id('LB')),
    format($q$select * from public.instr_list_quizzes('subject', %L)$q$, pg_temp.id('SB')),
    format($q$select public.instr_get_quiz(%L)$q$, pg_temp.id('QB')),
    format($q$select public.instr_create_quiz('lesson', %L, 'x', null)$q$, pg_temp.id('LB')),
    format($q$select public.instr_create_quiz('subject', %L, 'x', null)$q$, pg_temp.id('SB')),
    format($q$select public.instr_update_quiz(%L, 'x', null)$q$, pg_temp.id('QB')),
    format($q$select public.instr_set_quiz_status(%L, 'hidden')$q$, pg_temp.id('QB')),
    format($q$select public.instr_delete_quiz(%L)$q$, pg_temp.id('QB')),
    format($q$select public.instr_save_question(%L, null, 'true_false', 'x', '[]', '["true"]', '', '[]')$q$, pg_temp.id('QB')),
    format($q$select public.instr_reorder_questions(%L, array[]::uuid[])$q$, pg_temp.id('QB')),
    format($q$select * from public.instr_students(%L, 10, 0)$q$, pg_temp.id('SB'))
  ] loop
    r := pg_temp.state(c);
    h := pg_temp.hint(c);
    if r <> '42501' or h <> 'not_found' then
      raise exception 'FALLA P4. Lo ajeno debía contestar 42501 not_found en % y contestó % %', c, r, h;
    end if;
  end loop;
end $$;
-- La pregunta de otro cuestionario no se toca ni con el id del propio
select pg_temp.expect(
  pg_temp.hint(format($q$select public.instr_save_question(%L, %L, 'true_false', 'x', '[]', '["true"]', '', '[]')$q$,
    current_setting('d1.q'), current_setting('d1.qbq')::uuid)) = 'not_found'
  and pg_temp.state(format($q$select public.instr_delete_question(%L)$q$,
    current_setting('d1.qbq')::uuid)) = '42501',
  'P4. Se tocó una pregunta de otro instructor');
reset role;
select pg_temp.expect(
  (select title = 'D1 Fisiología B' and status = 'published' from public.subjects where id = pg_temp.id('SB'))
  and (select count(*) = 1 from public.quiz_questions where quiz_id = pg_temp.id('QB') and prompt = 'D1 pregunta de B')
  and (select count(*) = 1 from public.lessons where block_id = pg_temp.id('BB'))
  and (select question_count = 1 and status = 'published' from public.quizzes where id = pg_temp.id('QB')),
  'P4. La materia o el cuestionario de otro instructor cambió');
-- Un archivo de otra clase tampoco lo registra el servidor a su nombre
select pg_temp.as_service();
select pg_temp.expect(
  pg_temp.state(format($q$select public.register_lesson_file(%L, %L, %L, 'pdf', 'x')$q$, pg_temp.id('in1'), pg_temp.id('LB'),
    pg_temp.id('LB')::text || '/aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee.pdf')) = '42501'
  and pg_temp.state(format($q$select public.register_lesson_file(%L, %L, %L, 'pdf', 'x')$q$, pg_temp.id('st1'), current_setting('d1.l')::uuid,
    current_setting('d1.l') || '/aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee.pdf')) = '42501',
  'P4. El servidor registró un archivo a nombre de quien no administra esa clase');
reset role;

-- ===================================================================== P5. Precio, producto y dueño
select pg_temp.as_user('in1');
-- Por la API directa tampoco. Las políticas dejan el producto y el precio solo al admin
update public.products set visible = false, access_months = 36 where id = pg_temp.id('PA');
select pg_temp.expect(
  pg_temp.state(format($q$insert into public.product_prices (product_id, amount_mxn, billing) values (%L, 1.11, 'one_time')$q$,
    pg_temp.id('PA'))) = '42501'
  and pg_temp.state(format($q$insert into public.products (kind, lesson_id, access_months) values ('lesson', %L, 3)$q$,
    current_setting('d1.l'))) = '42501'
  and pg_temp.state(format($q$update public.subjects set instructor_id = %L where id = %L$q$, pg_temp.id('in2'), current_setting('d1.s'))) = '42501'
  and pg_temp.state(format($q$update public.lessons set is_free_sample = true where id = %L$q$, current_setting('d1.l'))) = '42501'
  and pg_temp.state(format($q$update public.lessons set legacy_key = 'x' where id = %L$q$, current_setting('d1.l'))) = '42501'
  and pg_temp.state(format($q$insert into public.lesson_assets (lesson_id, kind, part, storage_path) values (%L, 'pdf', 5, %L)$q$,
    current_setting('d1.l'), current_setting('d1.l') || '/ruta-propia.pdf')) = '42501',
  'P5. Un instructor tocó precio, producto, dueño, muestra, llave de carga o ruta por la API');
reset role;
select pg_temp.expect(
  (select visible and access_months = 6 from public.products where id = pg_temp.id('PA'))
  and (select count(*) = 1 from public.product_prices where product_id = pg_temp.id('PA'))
  and (select instructor_id = pg_temp.id('in1') from public.subjects where id = current_setting('d1.s')::uuid),
  'P5. Cambió un producto, un precio o el dueño de una materia');

-- ===================================================================== P6. Alumnos y ventas
select pg_temp.as_user('in1');
select pg_temp.expect(
  (select count(*) = 1 and bool_and(alias = 'D1 Alumno A' and subject_id = pg_temp.id('SA') and access_until > now()
      and lessons_total = 1 and lessons_done = 0)
   from public.instr_students(null, 100, 0) s where s.subject_id = pg_temp.id('SA'))
  -- st2 tiene acceso a una clase de la materia nueva (d1.s) y a la B. Aparece solo en la que es de in1
  and (select count(*) = 1 and bool_and(alias = 'D1 Alumno B' and lessons_total = 1)
      from public.instr_students(null, 100, 0) s where s.subject_id = current_setting('d1.s')::uuid)
  and (select count(*) = 0 from public.instr_students(null, 100, 0) s where s.subject_id = pg_temp.id('SB')),
  'P6. Sus alumnos no salieron, o salió el de una materia ajena');
select pg_temp.expect(
  (select count(*) = 0
   from public.instr_students(null, 100, 0) s, lateral jsonb_object_keys(to_jsonb(s)) k
   where k not in ('alias', 'subject_id', 'subject_title', 'access_until', 'lessons_done', 'lessons_total')),
  'P6. La lista de alumnos trae columnas de más');
select pg_temp.expect(
  (select count(*) = 1 and bool_and(amount_mxn = 7.77 and subject_title = 'D1 Fisiología A' and kind = 'subject')
   from public.instr_sales(null, null, 100, 0)),
  'P6. Sus ventas no son solo la orden pagada de su materia (sin la reembolsada ni la ajena)');
select pg_temp.expect(
  (select count(*) = 0
   from public.instr_sales(null, null, 100, 0) s, lateral jsonb_object_keys(to_jsonb(s)) k
   where k not in ('paid_at', 'kind', 'title', 'subject_title', 'amount_mxn')),
  'P6. La lista de ventas trae columnas de más');
select pg_temp.expect(
  (select count(*) = 1 and sum(total_mxn) = 7.77 and sum(orders) = 1 from public.instr_sales_by_month(12))
  and (select count(*) = 0 from public.instr_sales(current_date + 1, null, 100, 0))
  and (select count(*) = 1 from public.instr_sales(current_date - 1, current_date, 100, 0))
  and (select count(*) = 0 from public.instr_sales(null, current_date - 2, 100, 0)),
  'P6. Los totales por mes o el filtro de fechas no cuadran');
reset role;
-- in2 ve las suyas y nada de A
select pg_temp.as_user('in2');
select pg_temp.expect(
  (select count(*) = 1 and bool_and(amount_mxn = 8.88 and subject_title = 'D1 Fisiología B') from public.instr_sales(null, null, 100, 0))
  and (select count(*) = 1 and bool_and(alias = 'D1 Alumno B') from public.instr_students(null, 100, 0)),
  'P6. in2 no vio sus propias ventas y alumnos, o vio los de A');
reset role;
-- Un instructor sin nada no ve nada
select pg_temp.as_user('in3', 'ses-real');
select pg_temp.expect(
  (select count(*) = 0 from public.instr_students(null, 100, 0)) and (select count(*) = 0 from public.instr_sales(null, null, 100, 0))
  and (select count(*) = 0 from public.instr_sales_by_month(12)),
  'P6. Un instructor sin materias vio alumnos o ventas');
reset role;

-- ===================================================================== P7. Intentos hechos
-- Un intento de alumno (no del equipo) del cuestionario nuevo
insert into public.quiz_attempts (quiz_id, user_id, staff) values (current_setting('d1.q')::uuid, pg_temp.id('st2'), false);
select pg_temp.expect(
  (select count(*) = 1 from public.quiz_attempts where quiz_id = current_setting('d1.q')::uuid and user_id = pg_temp.id('st2') and not staff),
  'P7. No quedó el intento de prueba');
select pg_temp.as_user('in1');
select pg_temp.expect(
  (select (public.instr_get_quiz(current_setting('d1.q')::uuid) ->> 'has_attempts')::boolean),
  'P7. El editor no avisó que el cuestionario ya tiene intentos');
-- No cambia de tipo con intentos, pero sí se corrige el texto y la respuesta
select pg_temp.expect(
  pg_temp.hint(format($q$select public.instr_save_question(%L, %L, 'true_false', 'x', '[]', '["true"]', '', '[]')$q$,
    current_setting('d1.q'), current_setting('d1.qf'))) = 'has_attempts',
  'P7. Una pregunta con intentos cambió de tipo');
select public.instr_save_question(current_setting('d1.q')::uuid, current_setting('d1.qf')::uuid, 'fill_blank', 'Completa corregida',
  '[]', '["mitocondria"]', '', '[]');
-- Quitar una pregunta se puede (C3 ignora sus respuestas) y el intento queda intacto
select public.instr_delete_question(current_setting('d1.qf')::uuid);
select pg_temp.expect(
  (select (v ->> 'question_count')::int = 3 from (select public.instr_get_quiz(current_setting('d1.q')::uuid) as v) x),
  'P7. Quitar una pregunta no la quitó');
reset role;
select pg_temp.expect(
  (select count(*) = 1 from public.quiz_attempts where quiz_id = current_setting('d1.q')::uuid and user_id = pg_temp.id('st2')),
  'P7. Quitar una pregunta tocó el intento ya hecho');
-- Un cuestionario en borrador con un intento no se borra, y uno sin intentos sí
select pg_temp.as_user('in1');
select set_config('d1.qd', public.instr_create_quiz('block', current_setting('d1.b')::uuid, 'D1 Quiz borrador', null)::text, true);
select set_config('d1.qe', public.instr_create_quiz('subject', current_setting('d1.s')::uuid, 'D1 Quiz vacío', null)::text, true);
reset role;
insert into public.quiz_attempts (quiz_id, user_id, staff) values (current_setting('d1.qd')::uuid, pg_temp.id('st2'), false);
select pg_temp.as_user('in1');
select pg_temp.expect(
  pg_temp.hint(format($q$select public.instr_delete_quiz(%L)$q$, current_setting('d1.qd'))) = 'has_attempts',
  'P7. Se borró un cuestionario con intentos');
select public.instr_delete_quiz(current_setting('d1.qe')::uuid);
reset role;
select pg_temp.expect(
  exists (select 1 from public.quizzes where id = current_setting('d1.qd')::uuid)
  and not exists (select 1 from public.quizzes where id = current_setting('d1.qe')::uuid)
  and (select count(*) = 1 from public.quiz_attempts where quiz_id = current_setting('d1.qd')::uuid),
  'P7. El borrado de cuestionarios no respetó los intentos');
-- Un cuestionario publicado conserva una pregunta
select pg_temp.as_user('in2');
select pg_temp.expect(
  pg_temp.hint(format($q$select public.instr_delete_question(%L)$q$,
    current_setting('d1.qbq')::uuid)) = 'last_question',
  'P7. Se quitó la última pregunta de un cuestionario publicado');
reset role;

-- ===================================================================== P8. Archivos con ruta armada por el servidor
select pg_temp.as_service();
do $$
declare
  l text := current_setting('d1.l');
  u uuid := pg_temp.id('in1');
begin
  if pg_temp.hint(format($q$select public.register_lesson_file(%L, %L, %L, 'pdf', 'x')$q$, u, l, 'ruta-propia.pdf')) <> 'invalid_file'
     or pg_temp.hint(format($q$select public.register_lesson_file(%L, %L, %L, 'pdf', 'x')$q$, u, l, l || '/../otra.pdf')) <> 'invalid_file'
     or pg_temp.hint(format($q$select public.register_lesson_file(%L, %L, %L, 'pdf', 'x')$q$, u, l, l || '/aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee.png')) <> 'invalid_file'
     or pg_temp.hint(format($q$select public.register_lesson_file(%L, %L, %L, 'image', 'x')$q$, u, l, l || '/aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee.pdf')) <> 'invalid_file'
     or pg_temp.hint(format($q$select public.register_lesson_file(%L, %L, %L, 'pdf', 'x')$q$, u, l, l || '/AAAAAAAA-bbbb-4ccc-8ddd-eeeeeeeeeeee.pdf')) <> 'invalid_file'
     or pg_temp.state(format($q$select public.register_lesson_file(%L, %L, %L, 'video', 'x')$q$, u, l, l || '/aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee.pdf')) <> '22023' then
    raise exception 'FALLA P8. Se aceptó una ruta que no armó el servidor';
  end if;
end $$;
select set_config('d1.img', public.register_lesson_file(pg_temp.id('in1'), current_setting('d1.l')::uuid,
  current_setting('d1.l') || '/bbbbbbbb-bbbb-4ccc-8ddd-eeeeeeeeeeee.webp', 'image', 'Esquema')::text, true);
select set_config('d1.pdf2', public.register_lesson_file(pg_temp.id('in1'), current_setting('d1.l')::uuid,
  current_setting('d1.l') || '/cccccccc-bbbb-4ccc-8ddd-eeeeeeeeeeee.pdf', 'pdf', '')::text, true);
reset role;
select pg_temp.expect(
  (select a.part = 1 and a.kind = 'image' from public.lesson_assets a where a.id = current_setting('d1.img')::uuid)
  and (select a.part = 2 and a.kind = 'pdf' from public.lesson_assets a where a.id = current_setting('d1.pdf2')::uuid),
  'P8. La parte de cada archivo no salió de lo que ya había');
-- El editor muestra qué hay sin ruta ni id de video
select pg_temp.as_user('in1');
select pg_temp.expect(
  (select jsonb_array_length(v -> 'assets') = 3 and position('storage_path' in v::text) = 0 and position('bunny' in lower(v::text)) = 0
     and position(current_setting('d1.l') || '/' in v::text) = 0
   from (select public.instr_get_lesson(current_setting('d1.l')::uuid) as v) x),
  'P8. El editor de la clase trae la ruta o el id del video');
reset role;
-- Quitar un archivo. Solo el servidor, a nombre del dueño, y devuelve la ruta para borrar el objeto
select pg_temp.as_service();
select pg_temp.expect(
  pg_temp.state(format($q$select public.remove_lesson_file(%L, %L)$q$, pg_temp.id('in2'), current_setting('d1.img'))) = '42501'
  and pg_temp.state(format($q$select public.remove_lesson_file(%L, %L)$q$, pg_temp.id('st1'), current_setting('d1.img'))) = '42501'
  and pg_temp.state(format($q$select public.remove_lesson_file(%L, %L)$q$, pg_temp.id('in1'), pg_temp.id('ZZ'))) = '42501',
  'P8. Se quitó un archivo a nombre de quien no administra la clase');
select set_config('d1.removed', public.remove_lesson_file(pg_temp.id('in1'), current_setting('d1.img')::uuid), true);
reset role;
select pg_temp.expect(
  current_setting('d1.removed') = current_setting('d1.l') || '/bbbbbbbb-bbbb-4ccc-8ddd-eeeeeeeeeeee.webp'
  and not exists (select 1 from public.lesson_assets where id = current_setting('d1.img')::uuid),
  'P8. remove_lesson_file no devolvió la ruta o no quitó el archivo');
-- Una clase publicada no se queda sin nada. Aquí sigue el pdf del principio y el otro, y hay un cuestionario con preguntas,
-- así que se quitan los dos. En una clase sin cuestionario el último se defiende
select pg_temp.as_service();
select pg_temp.expect(
  pg_temp.state(format($q$select public.remove_lesson_file(%L, %L)$q$, pg_temp.id('in1'), current_setting('d1.pdf2'))) = 'ok'
  and pg_temp.state(format($q$select public.remove_lesson_file(%L, %L)$q$, pg_temp.id('in1'), current_setting('d1.file'))) = 'ok',
  'P8. Con un cuestionario con preguntas se podía quitar el archivo');
reset role;
insert into public.lessons (id, block_id, title, status, position) values
  ('d1300000-0000-0000-0000-0000000000f1', current_setting('d1.b')::uuid, 'D1 Clase solo archivo', 'published', 9);
insert into public.lesson_assets (lesson_id, kind, part, storage_path)
  values ('d1300000-0000-0000-0000-0000000000f1', 'pdf', 1, 'd1300000-0000-0000-0000-0000000000f1/dddddddd-bbbb-4ccc-8ddd-eeeeeeeeeeee.pdf');
select pg_temp.as_service();
select pg_temp.expect(
  pg_temp.hint(format($q$select public.remove_lesson_file(%L, %L)$q$, pg_temp.id('in1'),
    (select id from public.lesson_assets where lesson_id = 'd1300000-0000-0000-0000-0000000000f1'))) = 'last_asset',
  'P8. Una clase publicada se quedó sin su único archivo');
reset role;

-- ===================================================================== P9. Orden y borrado
select pg_temp.as_user('in1');
select set_config('d1.b3', public.instr_create_block(current_setting('d1.s')::uuid, 'D1 Bloque tres', '')::text, true);
select set_config('d1.l3', public.instr_create_lesson(current_setting('d1.b3')::uuid, 'D1 Clase tres', '', null)::text, true);
select set_config('d1.l4', public.instr_create_lesson(current_setting('d1.b3')::uuid, 'D1 Clase cuatro', '', null)::text, true);
select public.instr_reorder('lesson', current_setting('d1.b3')::uuid, array[current_setting('d1.l4')::uuid, current_setting('d1.l3')::uuid]);
select public.instr_reorder('block', current_setting('d1.s')::uuid, array[current_setting('d1.b3')::uuid, current_setting('d1.b')::uuid]);
select pg_temp.expect(
  (select (v -> 'blocks' -> 0 ->> 'id') = current_setting('d1.b3')
     and (v -> 'blocks' -> 0 -> 'lessons' -> 0 ->> 'id') = current_setting('d1.l4')
     and (v -> 'blocks' -> 0 -> 'lessons' -> 1 ->> 'id') = current_setting('d1.l3')
   from (select public.instr_get_subject(current_setting('d1.s')::uuid) as v) x),
  'P9. El orden nuevo no quedó');
select pg_temp.expect(
  pg_temp.hint(format($q$select public.instr_reorder('lesson', %L, array[%L]::uuid[])$q$, current_setting('d1.b3'), current_setting('d1.l4'))) = 'bad_order'
  and pg_temp.hint(format($q$select public.instr_reorder('lesson', %L, array[%L, %L]::uuid[])$q$, current_setting('d1.b3'), current_setting('d1.l4'), current_setting('d1.l4'))) = 'bad_order'
  and pg_temp.hint(format($q$select public.instr_reorder('lesson', %L, array[%L, %L]::uuid[])$q$, current_setting('d1.b3'), current_setting('d1.l4'), pg_temp.id('LB'))) = 'bad_order'
  and pg_temp.hint(format($q$select public.instr_reorder('lesson', %L, array[%L, %L]::uuid[])$q$, current_setting('d1.b'), current_setting('d1.l'), current_setting('d1.l4'))) = 'bad_order',
  'P9. Un orden incompleto, repetido o con clases de otro lado debía rechazarse');
-- Borrar un borrador que tiene un producto no se puede
reset role;
insert into public.products (id, kind, lesson_id, access_months, visible) values
  ('d1500000-0000-0000-0000-0000000000f3', 'lesson', current_setting('d1.l3')::uuid, 3, false);
select pg_temp.as_user('in1');
select pg_temp.expect(
  pg_temp.hint(format($q$select public.instr_delete('lesson', %L)$q$, current_setting('d1.l3'))) = 'has_product'
  and pg_temp.hint(format($q$select public.instr_delete('block', %L)$q$, current_setting('d1.b3'))) = 'has_product',
  'P9. Se borró algo que ya tiene un producto');
select public.instr_delete('lesson', current_setting('d1.l4')::uuid);
reset role;
select pg_temp.expect(
  not exists (select 1 from public.lessons where id = current_setting('d1.l4')::uuid)
  and exists (select 1 from public.lessons where id = current_setting('d1.l3')::uuid),
  'P9. El borrador sin producto no se borró o se borró otro');
-- Una materia en borrador con un bloque publicado debajo no se borra. Se arma con una clase publicada bajo un bloque en borrador
select pg_temp.as_user('in1');
select set_config('d1.s3', public.instr_create_subject('D1 Materia borrador', '')::text, true);
select set_config('d1.b4', public.instr_create_block(current_setting('d1.s3')::uuid, 'B', '')::text, true);
reset role;
insert into public.lessons (id, block_id, title, status, position) values
  ('d1300000-0000-0000-0000-0000000000f2', current_setting('d1.b4')::uuid, 'D1 Publicada bajo borrador', 'published', 0);
select pg_temp.as_user('in1');
select pg_temp.expect(
  pg_temp.hint(format($q$select public.instr_delete('subject', %L)$q$, current_setting('d1.s3'))) = 'has_published_below'
  and pg_temp.hint(format($q$select public.instr_delete('block', %L)$q$, current_setting('d1.b4'))) = 'has_published_below',
  'P9. Se borró un borrador con algo publicado debajo');
reset role;
delete from public.lessons where id = 'd1300000-0000-0000-0000-0000000000f2';
select pg_temp.as_user('in1');
select public.instr_delete('subject', current_setting('d1.s3')::uuid);
reset role;
select pg_temp.expect(
  not exists (select 1 from public.subjects where id = current_setting('d1.s3')::uuid)
  and not exists (select 1 from public.blocks where id = current_setting('d1.b4')::uuid),
  'P9. La materia en borrador vacía no se borró con su bloque');
-- El admin entra al panel, maneja lo de cualquiera y desde 20270112000001 también crea materias a su nombre
select pg_temp.as_user('adm');
select pg_temp.expect(
  pg_temp.state(format($q$select public.instr_get_subject(%L)$q$, pg_temp.id('SB'))) = 'ok'
  and (select count(*) = 0 from public.instr_list_subjects())
  and pg_temp.hint($q$select public.instr_create_subject('x', '')$q$) = 'ok',
  'P9. El admin no pudo ver una materia ajena o crear una a su nombre');
reset role;

-- ===================================================================== P10. Página de citas
select pg_temp.as_user('in1');
select pg_temp.expect(
  (select public.instr_my_profile() ->> 'booking_url') is null
  and pg_temp.hint($q$select public.instr_set_booking_url('http://citas.ejemplo.mx/yo')$q$) = 'invalid_url'
  and pg_temp.hint($q$select public.instr_set_booking_url('javascript:alert(1)')$q$) = 'invalid_url'
  and pg_temp.hint($q$select public.instr_set_booking_url('ftp://citas.ejemplo.mx')$q$) = 'invalid_url'
  and pg_temp.hint($q$select public.instr_set_booking_url('https://citas.ejemplo.mx/yo mismo')$q$) = 'invalid_url'
  and pg_temp.hint($q$select public.instr_set_booking_url('https://usuario:clave@citas.ejemplo.mx')$q$) = 'invalid_url'
  and pg_temp.hint($q$select public.instr_set_booking_url('https://localhost/x')$q$) = 'invalid_url'
  and pg_temp.hint($q$select public.instr_set_booking_url('https://citas.ejemplo.mx/"><script>')$q$) = 'invalid_url'
  and pg_temp.hint(format($q$select public.instr_set_booking_url(%L)$q$, 'https://citas.ejemplo.mx/' || repeat('a', 300))) = 'invalid_url'
  and (select public.instr_my_profile() ->> 'booking_url') is null,
  'P10. Una dirección que no es https válida se guardó o se aceptó');
select public.instr_set_booking_url('  https://calendar.google.com/calendar/appointments/schedules/abc123?gv=true  ');
select pg_temp.expect(
  (select public.instr_my_profile() ->> 'booking_url') = 'https://calendar.google.com/calendar/appointments/schedules/abc123?gv=true',
  'P10. La página de citas no se guardó recortada');
reset role;
select pg_temp.as_user('in2');
select pg_temp.expect((select public.instr_my_profile() ->> 'booking_url') is null, 'P10. in2 vio la página de citas de in1');
reset role;
select pg_temp.as_user('in1');
select public.instr_set_booking_url('');
select pg_temp.expect((select public.instr_my_profile() ->> 'booking_url') is null, 'P10. Una dirección vacía no la quitó');
reset role;
-- La tabla misma no deja guardar una dirección inválida, ni al dueño de la base
select pg_temp.expect(
  pg_temp.state(format($q$insert into public.instructors (user_id, booking_url) values (%L, 'http://x.mx')$q$, pg_temp.id('in2'))) = '23514',
  'P10. La tabla instructors aceptó una dirección que no es https');

-- ===================================================================== P11. Correcciones de la revisión
-- Archivos de prueba. Uno en una clase de in1 y otro en una de in2
insert into public.lesson_assets (id, lesson_id, kind, part, storage_path) values
  ('d1600000-0000-0000-0000-000000000001', pg_temp.id('LA'), 'pdf', 7, pg_temp.id('LA')::text || '/cccccccc-bbbb-4ccc-8ddd-eeeeeeeeeeee.pdf'),
  ('d1600000-0000-0000-0000-000000000002', pg_temp.id('LB'), 'pdf', 7, pg_temp.id('LB')::text || '/cccccccc-bbbb-4ccc-8ddd-eeeeeeeeeeef.pdf');
-- Subir y quitar archivos pasa por el candado del panel
select pg_temp.as_user('in1');
select pg_temp.expect(
  pg_temp.state(format($q$select public.instr_can_upload_file(%L)$q$, pg_temp.id('LA'))) = 'ok'
  and pg_temp.state($q$select public.instr_check_remove_file('d1600000-0000-0000-0000-000000000001')$q$) = 'ok',
  'P11. El instructor dueño no pasó el candado de archivos');
reset role;
select pg_temp.as_user('in2');
select pg_temp.expect(
  pg_temp.hint(format($q$select public.instr_can_upload_file(%L)$q$, pg_temp.id('LA'))) = 'not_found'
  and pg_temp.hint($q$select public.instr_check_remove_file('d1600000-0000-0000-0000-000000000001')$q$) = 'not_found'
  and pg_temp.hint($q$select public.instr_check_remove_file('d1600000-0000-0000-0000-0000000000ee')$q$) = 'not_found',
  'P11. Un instructor ajeno pasó el candado de archivos');
reset role;
select pg_temp.as_user('st1');
select pg_temp.expect(
  pg_temp.state(format($q$select public.instr_can_upload_file(%L)$q$, pg_temp.id('LA'))) = '42501'
  and pg_temp.state($q$select public.instr_check_remove_file('d1600000-0000-0000-0000-000000000001')$q$) = '42501',
  'P11. Un alumno pasó el candado de archivos');
reset role;
select pg_temp.as_user('in3', 'ses-otra');
select pg_temp.expect(
  pg_temp.state(format($q$select public.instr_can_upload_file(%L)$q$, pg_temp.id('LA'))) = '42501'
  and pg_temp.state($q$select public.instr_check_remove_file('d1600000-0000-0000-0000-000000000001')$q$) = '42501',
  'P11. Otro dispositivo pasó el candado de archivos');
reset role;
insert into public.platform_settings (key, value) values ('feature_flags', '{"requireMfa": true}')
  on conflict (key) do update set value = public.platform_settings.value || '{"requireMfa": true}';
select pg_temp.as_user('adm', null, 'aal1');
select pg_temp.expect(
  pg_temp.state(format($q$select public.instr_can_upload_file(%L)$q$, pg_temp.id('LA'))) = '42501'
  and pg_temp.state($q$select public.instr_check_remove_file('d1600000-0000-0000-0000-000000000001')$q$) = '42501',
  'P11. Un admin sin segundo factor pasó el candado de archivos');
reset role;
update public.platform_settings set value = value || '{"requireMfa": false}' where key = 'feature_flags';
select pg_temp.as_user('adm');
select pg_temp.expect(
  pg_temp.state(format($q$select public.instr_can_upload_file(%L)$q$, pg_temp.id('LA'))) = 'ok',
  'P11. El admin con segundo factor no pasó el candado de archivos');
reset role;

-- Bitácora. El admin que escribe en una materia ajena deja renglón, el dueño no, y el CHECK conserva los tipos de D2
select pg_temp.as_user('in1');
select public.instr_update_lesson(pg_temp.id('LA'), 'D1 Clase A', '', null);
reset role;
select pg_temp.expect(
  (select count(*) = 0 from public.admin_course_actions where action = 'instructor_panel_write'),
  'P11. El dueño dejó renglón en la bitácora del admin');
select pg_temp.as_user('adm');
select public.instr_update_lesson(pg_temp.id('LA'), 'D1 Clase A', 'por el admin', null);
reset role;
select pg_temp.expect(
  (select count(*) = 1 and bool_and(actor_id = pg_temp.id('adm') and target_user = pg_temp.id('in1')
      and detail ->> 'what' = 'update_lesson' and detail::text !~* '@')
   from public.admin_course_actions where action = 'instructor_panel_write'),
  'P11. El admin no dejó su renglón en la bitácora');
select pg_temp.expect(
  (select pg_get_constraintdef(oid) like '%access_granted%' and pg_get_constraintdef(oid) like '%alert_attended%'
     and pg_get_constraintdef(oid) like '%subject_instructor_set%' and pg_get_constraintdef(oid) like '%instructor_panel_write%'
   from pg_constraint where conrelid = 'public.admin_course_actions'::regclass and conname = 'admin_course_actions_action_check'),
  'P11. El CHECK de la bitácora perdió tipos o no sumó el nuevo');

-- Un borrador con acceso dado no se borra, y uno sin acceso deja sus archivos pendientes de limpiar
insert into public.lessons (id, block_id, title, status, position) values
  ('d1300000-0000-0000-0000-0000000000f2', current_setting('d1.b')::uuid, 'D1 borrador con acceso', 'draft', 20),
  ('d1300000-0000-0000-0000-0000000000f3', current_setting('d1.b')::uuid, 'D1 borrador con archivo', 'draft', 21);
select public.grant_access(pg_temp.id('st1'), 'lesson', 'd1300000-0000-0000-0000-0000000000f2'::uuid,
  now() - interval '1 day', now() + interval '10 days', 'migration');
insert into public.lesson_assets (lesson_id, kind, part, storage_path) values
  ('d1300000-0000-0000-0000-0000000000f3', 'pdf', 1, 'd1300000-0000-0000-0000-0000000000f3/dddddddd-0000-4ccc-8ddd-eeeeeeeeeeee.pdf');
select pg_temp.as_user('in1');
select pg_temp.expect(
  pg_temp.hint($q$select public.instr_delete('lesson', 'd1300000-0000-0000-0000-0000000000f2')$q$) = 'has_access',
  'P11. Se borró un borrador con acceso dado o falló con otro error');
select public.instr_delete('lesson', 'd1300000-0000-0000-0000-0000000000f3');
reset role;
select pg_temp.expect(
  not exists (select 1 from public.lessons where id = 'd1300000-0000-0000-0000-0000000000f3')
  and exists (select 1 from public.lessons where id = 'd1300000-0000-0000-0000-0000000000f2')
  and exists (select 1 from public.lesson_file_cleanup
              where path = 'd1300000-0000-0000-0000-0000000000f3/dddddddd-0000-4ccc-8ddd-eeeeeeeeeeee.pdf'),
  'P11. El borrado no dejó pendiente el archivo del cubo');
select pg_temp.as_service();
select set_config('d1.pending', public.take_lesson_file_cleanup(50)::text, true);
select public.clear_lesson_file_cleanup(array['d1300000-0000-0000-0000-0000000000f3/dddddddd-0000-4ccc-8ddd-eeeeeeeeeeee.pdf']);
reset role;
select pg_temp.expect(
  current_setting('d1.pending') like '%dddddddd-0000-4ccc-8ddd-eeeeeeeeeeee.pdf%'
  and not exists (select 1 from public.lesson_file_cleanup),
  'P11. El servidor no pudo tomar y vaciar los pendientes');
select pg_temp.as_user('in1');
select pg_temp.expect(pg_temp.state($q$select * from public.lesson_file_cleanup$q$) = '42501'
  and pg_temp.state($q$select public.take_lesson_file_cleanup(5)$q$) = '42501',
  'P11. La API pudo leer los pendientes de limpieza');
reset role;

-- Una clase con solo un cuestionario en borrador no se publica. Con el cuestionario publicado, sí
select pg_temp.as_user('in1');
select set_config('d1.l11', public.instr_create_lesson(current_setting('d1.b')::uuid, 'D1 Clase de cuestionario', '', null)::text, true);
select set_config('d1.q11', public.instr_create_quiz('lesson', current_setting('d1.l11')::uuid, 'D1 Quiz borrador', null)::text, true);
select public.instr_save_question(current_setting('d1.q11')::uuid, null, 'true_false', 'Pregunta', '[]', '["true"]', '', '[]');
select pg_temp.expect(
  pg_temp.hint(format($q$select public.instr_set_status('lesson', %L, 'published')$q$, current_setting('d1.l11'))) = 'needs_content',
  'P11. Se publicó una clase con solo un cuestionario en borrador');
select public.instr_set_quiz_status(current_setting('d1.q11')::uuid, 'published');
select pg_temp.expect(
  public.instr_set_status('lesson', current_setting('d1.l11')::uuid, 'published') = 'pending',
  'P11. No se envió a aprobación una clase con un cuestionario publicado y con preguntas');
reset role;
update public.lessons set status = 'published' where id = current_setting('d1.l11')::uuid;

-- Partes. Se ocupa el primer número libre y el tope cuenta lo que existe
insert into public.lessons (id, block_id, title, status, position) values
  ('d1300000-0000-0000-0000-0000000000f4', current_setting('d1.b')::uuid, 'D1 partes', 'draft', 22);
select pg_temp.as_service();
select set_config('d1.p1', public.register_lesson_file(pg_temp.id('in1'), 'd1300000-0000-0000-0000-0000000000f4'::uuid,
  'd1300000-0000-0000-0000-0000000000f4/11111111-0000-4ccc-8ddd-eeeeeeeeeeee.pdf', 'pdf', 'a')::text, true);
select set_config('d1.p2', public.register_lesson_file(pg_temp.id('in1'), 'd1300000-0000-0000-0000-0000000000f4'::uuid,
  'd1300000-0000-0000-0000-0000000000f4/22222222-0000-4ccc-8ddd-eeeeeeeeeeee.pdf', 'pdf', 'b')::text, true);
select public.remove_lesson_file(pg_temp.id('in1'), current_setting('d1.p1')::uuid);
select set_config('d1.p3', public.register_lesson_file(pg_temp.id('in1'), 'd1300000-0000-0000-0000-0000000000f4'::uuid,
  'd1300000-0000-0000-0000-0000000000f4/33333333-0000-4ccc-8ddd-eeeeeeeeeeee.pdf', 'pdf', 'c')::text, true);
reset role;
select pg_temp.expect(
  (select part = 1 from public.lesson_assets where id = current_setting('d1.p3')::uuid)
  and (select part = 2 from public.lesson_assets where id = current_setting('d1.p2')::uuid),
  'P11. La parte nueva no tomó el primer número libre');
select pg_temp.as_service();
do $$
declare
  i integer;
  h text;
begin
  for i in 1..18 loop
    perform public.register_lesson_file(pg_temp.id('in1'), 'd1300000-0000-0000-0000-0000000000f4'::uuid,
      'd1300000-0000-0000-0000-0000000000f4/' || gen_random_uuid()::text || '.pdf', 'pdf', 'x');
  end loop;
  h := pg_temp.hint(format($q$select public.register_lesson_file(%L, 'd1300000-0000-0000-0000-0000000000f4', %L, 'pdf', 'x')$q$,
    pg_temp.id('in1'), 'd1300000-0000-0000-0000-0000000000f4/' || gen_random_uuid()::text || '.pdf'));
  if h <> 'too_many_files' then raise exception 'FALLA P11. El archivo 21 debía rechazarse y dio %', h; end if;
end $$;
reset role;
select pg_temp.expect(
  (select count(*) = 20 from public.lesson_assets where lesson_id = 'd1300000-0000-0000-0000-0000000000f4'),
  'P11. El tope de archivos por clase no se respetó');

-- Dominios xn-- fuera
select pg_temp.as_user('in1');
select pg_temp.expect(
  pg_temp.hint($q$select public.instr_set_booking_url('https://xn--cita-9ra.mx/yo')$q$) = 'invalid_url'
  and pg_temp.hint($q$select public.instr_set_booking_url('https://citas.xn--ejemplo-9ra.mx')$q$) = 'invalid_url',
  'P11. Se aceptó un dominio xn--');
reset role;

-- Ventas después de reasignar una materia. Resultado esperado documentado en docs/PANEL-INSTRUCTOR.md. Las ventas
-- siguen al dueño actual. Las órdenes pagadas antes salen en las del dueño nuevo y dejan las del anterior
select pg_temp.as_user('in2');
select set_config('d1.sales_before', (select count(*)::text from public.instr_sales(null, null, 200, 0)), true);
reset role;
select pg_temp.expect(current_setting('d1.sales_before')::int >= 1, 'P11. in2 no tenía ventas antes de reasignar');
update public.subjects set instructor_id = pg_temp.id('in3') where id = pg_temp.id('SB');
select pg_temp.as_user('in2');
select pg_temp.expect((select count(*) = 0 from public.instr_sales(null, null, 200, 0)),
  'P11. El dueño anterior siguió viendo ventas de una materia reasignada');
reset role;
select pg_temp.as_user('in3', 'ses-real');
select pg_temp.expect((select count(*) = current_setting('d1.sales_before')::int from public.instr_sales(null, null, 200, 0)),
  'P11. El dueño nuevo no vio las ventas de la materia reasignada');
reset role;
update public.subjects set instructor_id = pg_temp.id('in2') where id = pg_temp.id('SB');


-- P12. Esconder el cuestionario que sostiene una clase publicada no se permite (20261226000001_my_commissions.sql). Se
-- usa la clase d1.l11, publicada y con d1.q11 como único contenido
select pg_temp.as_user('in1');
select pg_temp.expect(
  pg_temp.hint(format($q$select public.instr_set_quiz_status(%L, 'hidden')$q$, current_setting('d1.q11'))) = 'last_content'
  and pg_temp.state(format($q$select public.instr_set_quiz_status(%L, 'hidden')$q$, current_setting('d1.q11'))) = '22023',
  'P12. Se escondió el único contenido de una clase publicada');
reset role;
select pg_temp.expect(
  (select status = 'published' from public.quizzes where id = current_setting('d1.q11')::uuid)
  and (select status = 'published' from public.lessons where id = current_setting('d1.l11')::uuid),
  'P12. El cuestionario o la clase cambiaron de estado a pesar del rechazo');
-- Con otro cuestionario publicado y con preguntas, el primero ya se puede esconder
select pg_temp.as_user('in1');
select set_config('d1.q12', public.instr_create_quiz('lesson', current_setting('d1.l11')::uuid, 'D1 Quiz dos', null)::text, true);
select public.instr_save_question(current_setting('d1.q12')::uuid, null, 'true_false', 'Pregunta dos', '[]', '["true"]', '', '[]');
select pg_temp.expect(
  pg_temp.hint(format($q$select public.instr_set_quiz_status(%L, 'hidden')$q$, current_setting('d1.q11'))) = 'last_content',
  'P12. Un segundo cuestionario en borrador no debía sostener la clase');
select public.instr_set_quiz_status(current_setting('d1.q12')::uuid, 'published');
select pg_temp.expect(
  public.instr_set_quiz_status(current_setting('d1.q11')::uuid, 'hidden') = 'hidden',
  'P12. Con otro cuestionario publicado y con preguntas se debía poder esconder el primero');
-- Ahora el segundo es el último. Se rechaza, y con un archivo en la clase ya se puede
select pg_temp.expect(
  pg_temp.hint(format($q$select public.instr_set_quiz_status(%L, 'hidden')$q$, current_setting('d1.q12'))) = 'last_content',
  'P12. Se escondió el último cuestionario publicado de la clase');
reset role;
select pg_temp.as_service();
select public.register_lesson_file(pg_temp.id('in1'), current_setting('d1.l11')::uuid,
  current_setting('d1.l11') || '/abababab-0000-4ccc-8ddd-eeeeeeeeeeee.pdf', 'pdf', 'apoyo');
reset role;
select pg_temp.as_user('in1');
select pg_temp.expect(
  public.instr_set_quiz_status(current_setting('d1.q12')::uuid, 'hidden') = 'hidden',
  'P12. Con un archivo en la clase se debía poder esconder el último cuestionario');
-- Volver a publicar sigue permitido, y esconder el cuestionario de una clase escondida también
select pg_temp.expect(
  public.instr_set_quiz_status(current_setting('d1.q12')::uuid, 'published') = 'published',
  'P12. No se pudo volver a publicar el cuestionario');
-- La clase escondida (no es borrador) también se protege, igual que remove_lesson_file. Una clase en borrador no
select set_config('d1.l12', public.instr_create_lesson(current_setting('d1.b')::uuid, 'D1 Clase escondida', '', null)::text, true);
select set_config('d1.q13', public.instr_create_quiz('lesson', current_setting('d1.l12')::uuid, 'D1 Quiz tres', null)::text, true);
select public.instr_save_question(current_setting('d1.q13')::uuid, null, 'true_false', 'Pregunta tres', '[]', '["true"]', '', '[]');
select public.instr_set_quiz_status(current_setting('d1.q13')::uuid, 'published');
select pg_temp.expect(
  public.instr_set_quiz_status(current_setting('d1.q13')::uuid, 'hidden') = 'hidden',
  'P12. En una clase en borrador se debía poder esconder el cuestionario');
select public.instr_set_quiz_status(current_setting('d1.q13')::uuid, 'published');
select public.instr_set_status('lesson', current_setting('d1.l12')::uuid, 'published');
-- Una clase que espera aprobación tampoco se queda sin contenido. Aprobada por la base, ya se puede esconder
select pg_temp.expect(
  pg_temp.hint(format($q$select public.instr_set_quiz_status(%L, 'hidden')$q$, current_setting('d1.q13'))) = 'last_content',
  'P12. Se escondió el último contenido de una clase que espera aprobación');
reset role;
update public.lessons set status = 'published' where id = current_setting('d1.l12')::uuid;
select pg_temp.as_user('in1');
select public.instr_set_status('lesson', current_setting('d1.l12')::uuid, 'hidden');
select pg_temp.expect(
  pg_temp.hint(format($q$select public.instr_set_quiz_status(%L, 'hidden')$q$, current_setting('d1.q13'))) = 'last_content',
  'P12. Se escondió el último contenido de una clase escondida, que no es borrador');
reset role;
select pg_temp.expect(
  has_function_privilege('authenticated', 'public.instr_set_quiz_status(uuid, text)', 'execute')
  and not has_function_privilege('anon', 'public.instr_set_quiz_status(uuid, text)', 'execute')
  and not has_function_privilege('service_role', 'public.instr_set_quiz_status(uuid, text)', 'execute'),
  'P12. Los permisos de instr_set_quiz_status cambiaron al redefinirla');
select pg_temp.as_user('st1');
select pg_temp.expect(pg_temp.state(format($q$select public.instr_set_quiz_status(%L, 'hidden')$q$, current_setting('d1.q12'))) = '42501',
  'P12. Un alumno pudo esconder un cuestionario');
reset role;

rollback;

\echo 'TODAS LAS PRUEBAS DEL PANEL DE INSTRUCTOR PASARON'
