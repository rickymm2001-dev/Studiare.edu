-- Pruebas del simulador de parcial (migración 20270104000001_partial_exam.sql). Corre sobre la misma base que las
-- demás, con usuarios, catálogo y cuestionarios propios (prefijo px). Las pruebas anteriores dejan datos comprometidos,
-- así que cada aserción se limita a los ids de este archivo. Prueba por rol
--   X1  permisos de tablas y funciones, RLS y que ninguna tabla nueva guarda la correcta
--   X2  start_partial_exam. Sin la correcta, qué preguntas entran, reparto entre clases, cuántas, retomar, staff
--   X3  acceso. Sin acceso, clase suelta, vencido, borrador, dispositivo, sin sesión, bloque sin preguntas
--   X4  submit_partial_exam. Califica, desglose por clase, revisión, forma de las respuestas, una sola vez, ajeno
--   X5  tiempo. Tolerancia, vencido al consultar y al entregar, el abierto se retoma y el vencido no
--   X6  solo se agregan y quién lee
--   X7  el ajuste partial_exam
--   X8  partial_exam_blocks y el historial
--   X9  el tope de intentos por día
-- Una consulta no ve lo que escribe una función volátil llamada en la misma sentencia. Por eso cada llamada a
-- start_partial_exam, submit_partial_exam o my_partial_exams va en su propia sentencia (create temp table ... as select)
-- y sus efectos se leen en la siguiente. Cada bloque falla con un error si algo no cumple
\set ON_ERROR_STOP on

-- Los ids salen del nombre, así no hay que listarlos
create or replace function pg_temp.id(k text) returns uuid language sql immutable as $$
  select md5('px:' || k)::uuid
$$;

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

-- La respuesta buena de cada pregunta calificable del bloque uno
create or replace function pg_temp.right_answer(p uuid) returns jsonb language sql as $$
  select case p
    when pg_temp.id('Qa') then '"b"'::jsonb
    when pg_temp.id('Qb') then '["c", "a"]'::jsonb
    when pg_temp.id('Qc') then '"true"'::jsonb
    when pg_temp.id('Qd') then '"  NUCLEO "'::jsonb
    when pg_temp.id('Qe') then '"a"'::jsonb
    when pg_temp.id('Qf') then '"b"'::jsonb
  end
$$;

-- Todas las respuestas buenas de las preguntas que trajo start_partial_exam
create or replace function pg_temp.good(r jsonb) returns jsonb language sql as $$
  select coalesce(jsonb_object_agg(q ->> 'id', pg_temp.right_answer((q ->> 'id')::uuid)), '{}'::jsonb)
  from jsonb_array_elements(r -> 'questions') q
$$;

-- El id del intento que trajo start_partial_exam
create or replace function pg_temp.attempt(r jsonb) returns uuid language sql as $$
  select (r -> 'attempt' ->> 'id')::uuid
$$;

-- El estado de una pregunta en la revisión de un resultado
create or replace function pg_temp.status(r jsonb, qk text) returns text language sql as $$
  select e ->> 'status' from jsonb_array_elements(r -> 'review') e where e ->> 'question_id' = pg_temp.id(qk)::text
$$;

-- Las seis preguntas calificables del bloque uno
create or replace function pg_temp.pool() returns uuid[] language sql as $$
  select array[pg_temp.id('Qa'), pg_temp.id('Qb'), pg_temp.id('Qc'), pg_temp.id('Qd'), pg_temp.id('Qe'), pg_temp.id('Qf')]
$$;

-- Los ids de las preguntas que trajo start_partial_exam, ordenados para comparar como conjunto
create or replace function pg_temp.qids(r jsonb) returns uuid[] language sql as $$
  select coalesce(array_agg((q ->> 'id')::uuid order by (q ->> 'id')::uuid), array[]::uuid[])
  from jsonb_array_elements(r -> 'questions') q
$$;

-- ===================================================================== Preparación, como dueño de la base
insert into auth.users (id, email, raw_user_meta_data) values
  (pg_temp.id('adm'), 'px-admin@x.mx', '{"alias":"PX Admin"}'),
  (pg_temp.id('in1'), 'px-instructor1@x.mx', '{"alias":"PX Instructor 1"}'),
  (pg_temp.id('in2'), 'px-instructor2@x.mx', '{"alias":"PX Instructor 2"}'),
  (pg_temp.id('u1'), 'px-sin-acceso@x.mx', '{"alias":"PX Sin acceso"}'),
  (pg_temp.id('u2'), 'px-materia@x.mx', '{"alias":"PX Materia"}'),
  (pg_temp.id('u3'), 'px-una-clase@x.mx', '{"alias":"PX Una clase"}'),
  (pg_temp.id('u4'), 'px-dispositivo@x.mx', '{"alias":"PX Dispositivo"}'),
  (pg_temp.id('u5'), 'px-vencido@x.mx', '{"alias":"PX Vencido"}'),
  (pg_temp.id('u6'), 'px-bloque@x.mx', '{"alias":"PX Bloque"}'),
  (pg_temp.id('u7'), 'px-otro@x.mx', '{"alias":"PX Otro"}');
update public.user_roles set role = 'admin' where user_id = pg_temp.id('adm');
update public.user_roles set role = 'instructor' where user_id in (pg_temp.id('in1'), pg_temp.id('in2'));

-- S1 de in1 con B1 (clases 1, 2, 3 y una en borrador), B2 (una clase, sin preguntas) y BD en borrador. S2 de nadie
insert into public.subjects (id, slug, title, instructor_id, status, position) values
  (pg_temp.id('S1'), 'px-fisiologia', 'PX Fisiología', pg_temp.id('in1'), 'published', 1),
  (pg_temp.id('S2'), 'px-histologia', 'PX Histología', null, 'published', 2);
insert into public.blocks (id, subject_id, slug, title, status, position) values
  (pg_temp.id('B1'), pg_temp.id('S1'), 'renal', 'PX Bloque uno', 'published', 1),
  (pg_temp.id('B2'), pg_temp.id('S1'), 'cardio', 'PX Bloque dos', 'published', 2),
  (pg_temp.id('BD'), pg_temp.id('S1'), 'borrador', 'PX Bloque borrador', 'draft', 3),
  (pg_temp.id('B3'), pg_temp.id('S2'), 'epitelios', 'PX Bloque ajeno', 'published', 1);
insert into public.lessons (id, block_id, title, status, position) values
  (pg_temp.id('L1'), pg_temp.id('B1'), 'PX Glomérulo', 'published', 1),
  (pg_temp.id('L2'), pg_temp.id('B1'), 'PX Túbulo', 'published', 2),
  (pg_temp.id('L3'), pg_temp.id('B1'), 'PX Asa de Henle', 'published', 3),
  (pg_temp.id('LD'), pg_temp.id('B1'), 'PX Clase en borrador', 'draft', 4),
  (pg_temp.id('L4'), pg_temp.id('B2'), 'PX Ciclo cardiaco', 'published', 1),
  (pg_temp.id('L5'), pg_temp.id('BD'), 'PX Clase del bloque borrador', 'published', 1),
  (pg_temp.id('L6'), pg_temp.id('B3'), 'PX Epitelio plano', 'published', 1);

-- Accesos. u2 materia 1. u3 solo la clase 1. u4 bloque 1 con un dispositivo registrado. u5 materia 1 vencida. u6 y u7
-- bloque 1
select public.grant_access(pg_temp.id('u2'), 'subject', pg_temp.id('S1'), '2026-01-01 00:00:00+00', '2030-06-01 00:00:00+00', 'migration');
select public.grant_access(pg_temp.id('u3'), 'lesson', pg_temp.id('L1'), '2026-01-01 00:00:00+00', '2030-06-01 00:00:00+00', 'migration');
select public.grant_access(pg_temp.id('u4'), 'block', pg_temp.id('B1'), '2026-01-01 00:00:00+00', '2030-06-01 00:00:00+00', 'migration');
select public.grant_access(pg_temp.id('u5'), 'subject', pg_temp.id('S1'), now() - interval '400 days',
  now() - interval '35 days', 'migration');
select public.grant_access(pg_temp.id('u6'), 'block', pg_temp.id('B1'), '2026-01-01 00:00:00+00', '2030-06-01 00:00:00+00', 'migration');
select public.grant_access(pg_temp.id('u7'), 'block', pg_temp.id('B1'), '2026-01-01 00:00:00+00', '2030-06-01 00:00:00+00', 'migration');
insert into public.device_sessions (user_id, device_id, label, session_id)
  values (pg_temp.id('u4'), 'px-dev', 'Chrome en Windows', 'ses-real');

-- Cuestionarios. Q1 de la clase 1 (tres preguntas). Q2 de la clase 2 (dos calificables y una abierta). Q3 de la clase 3
-- (una). Q4 en borrador y Q5 escondido de la clase 1. Q6 de la clase en borrador. Q7 de bloque (no de clase). Q8 de la
-- clase del bloque dos. Solo entran las seis calificables de Q1, Q2 y Q3
insert into public.quizzes (id, lesson_id, block_id, subject_id, title, status, position) values
  (pg_temp.id('Q1'), pg_temp.id('L1'), null, null, 'PX Quiz del glomérulo', 'published', 1),
  (pg_temp.id('Q2'), pg_temp.id('L2'), null, null, 'PX Quiz del túbulo', 'published', 1),
  (pg_temp.id('Q3'), pg_temp.id('L3'), null, null, 'PX Quiz del asa', 'published', 1),
  (pg_temp.id('Q4'), pg_temp.id('L1'), null, null, 'PX Quiz en borrador', 'draft', 2),
  (pg_temp.id('Q5'), pg_temp.id('L1'), null, null, 'PX Quiz escondido', 'hidden', 3),
  (pg_temp.id('Q6'), pg_temp.id('LD'), null, null, 'PX Quiz de clase en borrador', 'published', 1),
  (pg_temp.id('Q7'), null, pg_temp.id('B1'), null, 'PX Quiz del bloque', 'published', 1),
  (pg_temp.id('Q8'), pg_temp.id('L4'), null, null, 'PX Quiz del bloque dos', 'draft', 1);

insert into public.quiz_questions (id, quiz_id, position, kind, prompt, options, correct, explanation) values
  (pg_temp.id('Qa'), pg_temp.id('Q1'), 1, 'single', 'PX Una correcta',
    '[{"id":"a","text":"Uno"},{"id":"b","text":"Dos"},{"id":"c","text":"Tres"}]', '["b"]', 'EXPLICACION-SECRETA-A'),
  (pg_temp.id('Qb'), pg_temp.id('Q1'), 2, 'multiple', 'PX Varias correctas',
    '[{"id":"a","text":"Uno"},{"id":"b","text":"Dos"},{"id":"c","text":"Tres"}]', '["a","c"]', 'EXPLICACION-SECRETA-B'),
  (pg_temp.id('Qc'), pg_temp.id('Q1'), 3, 'true_false', 'PX Verdadero o falso', '[]', '["true"]', 'EXPLICACION-SECRETA-C'),
  (pg_temp.id('Qd'), pg_temp.id('Q2'), 1, 'fill_blank', 'PX Completa', '[]', '["Núcleo"]', 'EXPLICACION-SECRETA-D'),
  (pg_temp.id('Qe'), pg_temp.id('Q2'), 2, 'single', 'PX Otra correcta',
    '[{"id":"a","text":"Uno"},{"id":"b","text":"Dos"}]', '["a"]', 'EXPLICACION-SECRETA-E'),
  (pg_temp.id('Qo'), pg_temp.id('Q2'), 3, 'fill_blank', 'PX Abierta', '[]', null, 'EXPLICACION-SECRETA-O'),
  (pg_temp.id('Qf'), pg_temp.id('Q3'), 1, 'single', 'PX Del asa',
    '[{"id":"a","text":"Uno"},{"id":"b","text":"Dos"}]', '["b"]', 'EXPLICACION-SECRETA-F');
-- Una pregunta de una correcta en cada cuestionario que no debe entrar
insert into public.quiz_questions (id, quiz_id, position, kind, prompt, options, correct, explanation)
  select pg_temp.id('P' || n), pg_temp.id('Q' || n), 1, 'single', 'PX Fuera ' || n,
    '[{"id":"a","text":"Uno"},{"id":"b","text":"Dos"}]', '["b"]', 'EXPLICACION-SECRETA-' || n
  from unnest(array[4, 5, 6, 7, 8]) as n;

-- ===================================================================== X1. Permisos
do $$
declare
  r record;
  n integer := 0;
  v_session constant text[] := array['partial_exam_blocks', 'start_partial_exam', 'submit_partial_exam',
    'my_partial_exams', 'partial_exam_row_visible'];
  v_internal constant text[] := array['partial_exam_settings', 'partial_exam_can_take', 'partial_exam_pool_count',
    'partial_exam_close_expired', 'partial_exam_result_json'];
begin
  for r in
    select p.oid::regprocedure::text as f, p.proname::text as name, p.proacl, p.prosecdef,
      exists (select 1 from unnest(p.proconfig) c where c like 'search_path=%') as pinned
    from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
    where ns.nspname = 'public' and p.proname = any (v_session || v_internal)
  loop
    n := n + 1;
    if r.proacl is null or exists (select 1 from aclexplode(r.proacl) a where a.grantee = 0) then
      raise exception 'FALLA X1. public puede ejecutar %', r.f;
    end if;
    if not r.pinned then
      raise exception 'FALLA X1. % no tiene el search_path fijo', r.f;
    end if;
    if not r.prosecdef then
      raise exception 'FALLA X1. % debía ser security definer', r.f;
    end if;
    if has_function_privilege('anon', r.f, 'execute') or has_function_privilege('service_role', r.f, 'execute') then
      raise exception 'FALLA X1. anon o service_role pueden ejecutar %', r.f;
    end if;
    if has_function_privilege('authenticated', r.f, 'execute') <> (r.name = any (v_session)) then
      raise exception 'FALLA X1. authenticated tiene un permiso equivocado en %', r.f;
    end if;
  end loop;
  if n <> 10 then raise exception 'FALLA X1. Se esperaban 10 funciones y hay %', n; end if;
end $$;
select pg_temp.expect(
  (select bool_and(relrowsecurity) from pg_class
    where oid in ('public.partial_exam_attempts'::regclass, 'public.partial_exam_results'::regclass))
  and has_table_privilege('authenticated', 'public.partial_exam_attempts', 'select')
  and has_table_privilege('authenticated', 'public.partial_exam_results', 'select')
  and not has_table_privilege('authenticated', 'public.partial_exam_attempts', 'insert,update,delete,truncate')
  and not has_table_privilege('authenticated', 'public.partial_exam_results', 'insert,update,delete,truncate')
  and not has_table_privilege('anon', 'public.partial_exam_attempts', 'select,insert,update,delete')
  and not has_table_privilege('anon', 'public.partial_exam_results', 'select,insert,update,delete')
  and not has_table_privilege('service_role', 'public.partial_exam_attempts', 'insert,update,delete,truncate')
  and not has_table_privilege('service_role', 'public.partial_exam_results', 'insert,update,delete,truncate'),
  'X1. Los permisos de las tablas del simulador no son los esperados');
select pg_temp.expect(
  not exists (select 1 from information_schema.columns
    where table_schema = 'public' and table_name like 'partial_exam%' and column_name in ('correct', 'explanation'))
  and not exists (select 1 from pg_constraint
    where conrelid in ('public.partial_exam_attempts'::regclass, 'public.partial_exam_results'::regclass) and contype = 'f')
  and not exists (select 1 from pg_policies where schemaname = 'public'
    and tablename in ('partial_exam_attempts', 'partial_exam_results')
    and ('anon' = any (roles) or coalesce(qual, '') || ' ' || coalesce(with_check, '') ~ 'auth\.uid\(\)')),
  'X1. Una tabla del simulador guarda la correcta, tiene llaves foráneas o una política abierta');
select pg_temp.expect(
  (select value from public.platform_settings where key = 'partial_exam')
    = '{"secondsPerQuestion": 75, "maxQuestions": 60, "graceSeconds": 30}'::jsonb,
  'X1. El ajuste partial_exam debía nacer con 75 segundos por pregunta, tope 60 y 30 de tolerancia');

-- ===================================================================== X2. Armar el simulador
begin;
select pg_temp.as_user('u2');
create temp table px_x2 on commit drop as select public.start_partial_exam(pg_temp.id('B1'), null) as r;
select pg_temp.expect(
  (select r ->> 'ok' from px_x2) = 'true' and (select r ->> 'resumed' from px_x2) = 'false'
  and (select (r -> 'attempt' ->> 'question_count')::integer from px_x2) = 6
  and (select (r -> 'attempt' ->> 'seconds_per_question')::integer from px_x2) = 75
  and (select (r -> 'attempt' ->> 'time_limit_seconds')::integer from px_x2) = 450
  and (select (r -> 'attempt' ->> 'seconds_left')::integer from px_x2) between 440 and 450,
  'X2. Todas debían ser las seis calificables, con 75 segundos cada una');
-- Solo las seis calificables de los cuestionarios publicados de las clases del bloque, sin la correcta ni la explicación
select pg_temp.expect(
  (select pg_temp.qids(r) from px_x2) = (select array_agg(x order by x) from unnest(pg_temp.pool()) x)
  and (select bool_and((select array_agg(k order by k) from jsonb_object_keys(q) k)
      = array['id', 'kind', 'lesson_id', 'options', 'prompt'])
    from px_x2, jsonb_array_elements(r -> 'questions') q)
  and (select r::text from px_x2) !~ 'EXPLICACION|"correct"|explanation|bias',
  'X2. start_partial_exam trajo preguntas que no debía, la correcta o la explicación');
-- Cada pregunta trae su clase. Verdadero o falso trae sus dos opciones. Las clases son las tres del intento, en orden
select pg_temp.expect(
  (select bool_and((q ->> 'lesson_id')::uuid = case
      when (q ->> 'id')::uuid in (pg_temp.id('Qa'), pg_temp.id('Qb'), pg_temp.id('Qc')) then pg_temp.id('L1')
      when (q ->> 'id')::uuid in (pg_temp.id('Qd'), pg_temp.id('Qe')) then pg_temp.id('L2')
      else pg_temp.id('L3') end)
    from px_x2, jsonb_array_elements(r -> 'questions') q)
  and (select q -> 'options' from px_x2, jsonb_array_elements(r -> 'questions') q where q ->> 'kind' = 'true_false')
    = '[{"id": "true", "text": "Verdadero"}, {"id": "false", "text": "Falso"}]'::jsonb
  and (select array_agg(l ->> 'title' order by n) from px_x2, jsonb_array_elements(r -> 'lessons') with ordinality as t(l, n))
    = array['PX Glomérulo', 'PX Túbulo', 'PX Asa de Henle']
  and (select r -> 'block' ->> 'title' from px_x2) = 'PX Bloque uno'
  and (select r -> 'block' ->> 'subject_title' from px_x2) = 'PX Fisiología',
  'X2. Las preguntas debían traer su clase, y el intento sus clases y su bloque');
-- Volver a pedirlo retoma el mismo intento, con sus mismas preguntas, aunque pida otro número
create temp table px_x2b on commit drop as select public.start_partial_exam(pg_temp.id('B1'), 2) as r;
select pg_temp.expect(
  (select r ->> 'resumed' from px_x2b) = 'true'
  and (select pg_temp.attempt(r) from px_x2b) = (select pg_temp.attempt(r) from px_x2)
  and (select jsonb_array_length(r -> 'questions') from px_x2b) = 6
  and (select r -> 'questions' from px_x2b) = (select r -> 'questions' from px_x2),
  'X2. Un intento abierto debía retomarse en lugar de abrir otro');
reset role;
select pg_temp.expect(
  (select count(*) from public.partial_exam_attempts where user_id = pg_temp.id('u2')) = 1
  and (select not staff from public.partial_exam_attempts where user_id = pg_temp.id('u2')),
  'X2. Debía quedar un solo intento, de alumno');
rollback;

-- Cuántas. Tres salen una de cada clase. Más de las que hay se recorta. Cero o menos lanza 22023
begin;
select pg_temp.as_user('u6');
create temp table px_x2c on commit drop as select public.start_partial_exam(pg_temp.id('B1'), 3) as r;
select pg_temp.expect(
  (select jsonb_array_length(r -> 'questions') from px_x2c) = 3
  and (select count(distinct q ->> 'lesson_id') from px_x2c, jsonb_array_elements(r -> 'questions') q) = 3
  and (select (r -> 'attempt' ->> 'time_limit_seconds')::integer from px_x2c) = 225,
  'X2. Tres preguntas debían repartirse una por clase, con 225 segundos');
rollback;
begin;
select pg_temp.as_user('u6');
create temp table px_x2d on commit drop as select public.start_partial_exam(pg_temp.id('B1'), 500) as r;
select pg_temp.expect((select jsonb_array_length(r -> 'questions') from px_x2d) = 6,
  'X2. Pedir más de las que hay debía dar todas');
rollback;
begin;
select pg_temp.as_user('u6');
create temp table px_x2e on commit drop as select public.start_partial_exam(pg_temp.id('B1'), 5) as r;
-- Cinco. Las tres primeras rondas dan 3, la segunda 2 (la clase 3 solo tiene una), así que hay de las tres clases
select pg_temp.expect(
  (select jsonb_array_length(r -> 'questions') from px_x2e) = 5
  and (select count(distinct q ->> 'lesson_id') from px_x2e, jsonb_array_elements(r -> 'questions') q) = 3,
  'X2. Cinco preguntas debían traer de las tres clases');
rollback;
begin;
select pg_temp.as_user('u6');
select pg_temp.expect(
  pg_temp.state($q$select public.start_partial_exam(pg_temp.id('B1'), 0)$q$) = '22023'
  and pg_temp.state($q$select public.start_partial_exam(pg_temp.id('B1'), -3)$q$) = '22023',
  'X2. Cero o menos preguntas debía lanzar 22023');
rollback;

-- El instructor dueño arma el suyo y queda como staff. Un instructor ajeno sin acceso no
begin;
select pg_temp.as_user('in1');
create temp table px_x2f on commit drop as select public.start_partial_exam(pg_temp.id('B1'), null) as r;
select pg_temp.expect((select r ->> 'ok' from px_x2f) = 'true', 'X2. El instructor dueño debía poder armar su simulador');
reset role;
select pg_temp.expect(
  (select staff from public.partial_exam_attempts where id = (select pg_temp.attempt(r) from px_x2f)),
  'X2. El intento del instructor dueño debía anotarse como staff');
select pg_temp.as_user('in2');
select pg_temp.expect(
  public.start_partial_exam(pg_temp.id('B1'), null) = '{"ok": false, "reason": "no_access"}'::jsonb,
  'X2. Un instructor ajeno sin acceso no debía armarlo');
rollback;

-- ===================================================================== X3. Acceso
begin;
select pg_temp.as_user('u1');
select pg_temp.expect(
  public.start_partial_exam(pg_temp.id('B1'), null) = '{"ok": false, "reason": "no_access"}'::jsonb
  and public.start_partial_exam(pg_temp.id('B3'), null) = '{"ok": false, "reason": "no_access"}'::jsonb
  and public.start_partial_exam(pg_temp.id('nada'), null) = '{"ok": false, "reason": "no_access"}'::jsonb
  and public.start_partial_exam(null, null) = '{"ok": false, "reason": "no_access"}'::jsonb
  and public.my_partial_exams(pg_temp.id('B1')) = '{"ok": false, "reason": "no_access"}'::jsonb
  and public.submit_partial_exam(pg_temp.id('nada'), '{}'::jsonb) = '{"ok": false, "reason": "no_access"}'::jsonb
  and public.submit_partial_exam(null, '{}'::jsonb) = '{"ok": false, "reason": "no_access"}'::jsonb,
  'X3. Sin acceso no debía armar, ver ni entregar nada');
rollback;
begin;
select pg_temp.as_user('u3');
select pg_temp.expect(
  public.start_partial_exam(pg_temp.id('B1'), null) = '{"ok": false, "reason": "no_access"}'::jsonb,
  'X3. Una clase suelta no debía abrir el simulador del bloque');
select pg_temp.as_user('u5');
select pg_temp.expect(
  public.start_partial_exam(pg_temp.id('B1'), null) = '{"ok": false, "reason": "no_access"}'::jsonb,
  'X3. Un acceso vencido no debía abrir el simulador');
select pg_temp.as_user('u2');
select pg_temp.expect(
  public.start_partial_exam(pg_temp.id('BD'), null) = '{"ok": false, "reason": "no_access"}'::jsonb
  and public.start_partial_exam(pg_temp.id('B3'), null) = '{"ok": false, "reason": "no_access"}'::jsonb,
  'X3. Un bloque en borrador o de otra materia no debía abrirse');
select pg_temp.expect(
  public.start_partial_exam(pg_temp.id('B2'), null) = '{"ok": false, "reason": "no_questions"}'::jsonb,
  'X3. Un bloque sin preguntas publicadas debía decir no_questions');
rollback;
-- Dispositivo. Una sesión que no es la activa recibe device. La activa arma su simulador
begin;
select pg_temp.as_user('u4', 'ses-otra');
select pg_temp.expect(
  public.start_partial_exam(pg_temp.id('B1'), null) = '{"ok": false, "reason": "device"}'::jsonb
  and public.submit_partial_exam(pg_temp.id('nada'), '{}'::jsonb) = '{"ok": false, "reason": "device"}'::jsonb
  and public.my_partial_exams(pg_temp.id('B1')) = '{"ok": false, "reason": "device"}'::jsonb
  and public.partial_exam_blocks() = '{"ok": false, "reason": "device"}'::jsonb,
  'X3. Un dispositivo que no es el activo debía recibir device');
select pg_temp.as_user('u4', 'ses-real');
select pg_temp.expect((public.start_partial_exam(pg_temp.id('B1'), null) ->> 'ok') = 'true',
  'X3. El dispositivo activo debía armar su simulador');
rollback;
-- Sin sesión. anon no llega al cuerpo. authenticated sin usuario lanza
begin;
select pg_temp.as_anon();
select pg_temp.expect(
  pg_temp.state($q$select public.start_partial_exam(pg_temp.id('B1'), null)$q$) = '42501'
  and pg_temp.state($q$select public.submit_partial_exam(pg_temp.id('nada'), '{}'::jsonb)$q$) = '42501'
  and pg_temp.state($q$select public.my_partial_exams(pg_temp.id('B1'))$q$) = '42501'
  and pg_temp.state($q$select public.partial_exam_blocks()$q$) = '42501'
  and pg_temp.state($q$select count(*) from public.partial_exam_results$q$) = '42501',
  'X3. anon pudo ejecutar una función del simulador o leer sus tablas');
rollback;
begin;
select pg_temp.as_no_session();
select pg_temp.expect(
  pg_temp.state($q$select public.start_partial_exam(pg_temp.id('B1'), null)$q$) = '42501'
  and pg_temp.state($q$select public.submit_partial_exam(pg_temp.id('nada'), '{}'::jsonb)$q$) = '42501'
  and pg_temp.state($q$select public.my_partial_exams(pg_temp.id('B1'))$q$) = '42501'
  and pg_temp.state($q$select public.partial_exam_blocks()$q$) = '42501',
  'X3. Sin sesión debía lanzar 42501');
rollback;

-- ===================================================================== X4. Entregar
begin;
select pg_temp.as_user('u2');
create temp table px_x4 on commit drop as select public.start_partial_exam(pg_temp.id('B1'), null) as r;
create temp table px_x4s on commit drop as
  select public.submit_partial_exam((select pg_temp.attempt(r) from px_x4), (select pg_temp.good(r) from px_x4)) as r;
select pg_temp.expect(
  (select r ->> 'ok' from px_x4s) = 'true' and (select r ->> 'status' from px_x4s) = 'submitted'
  and (select r ->> 'repeated' from px_x4s) = 'false'
  and (select (r ->> 'correct_count')::integer from px_x4s) = 6
  and (select (r ->> 'graded_count')::integer from px_x4s) = 6
  and (select (r ->> 'question_count')::integer from px_x4s) = 6
  and (select (r ->> 'open_count')::integer from px_x4s) = 0
  and (select pg_temp.attempt(r) from px_x4) = (select (r ->> 'attempt_id')::uuid from px_x4s),
  'X4. Todo bien debía dar seis de seis');
-- El desglose por clase en el orden de las clases, y la revisión con la correcta y la explicación
select pg_temp.expect(
  (select jsonb_agg(jsonb_build_array(b ->> 'title', (b ->> 'correct')::integer, (b ->> 'graded')::integer) order by n)
    from px_x4s, jsonb_array_elements(r -> 'by_lesson') with ordinality as t(b, n))
    = '[["PX Glomérulo", 3, 3], ["PX Túbulo", 2, 2], ["PX Asa de Henle", 1, 1]]'::jsonb
  and (select jsonb_array_length(r -> 'review') from px_x4s) = 6
  and (select bool_and(e ->> 'status' = 'correct' and e ? 'correct' and e ->> 'explanation' like 'EXPLICACION-SECRETA-%')
    from px_x4s, jsonb_array_elements(r -> 'review') e)
  and (select e -> 'correct' from px_x4s, jsonb_array_elements(r -> 'review') e
    where e ->> 'question_id' = pg_temp.id('Qb')::text) = '["a", "c"]'::jsonb
  and (select e -> 'answer' from px_x4s, jsonb_array_elements(r -> 'review') e
    where e ->> 'question_id' = pg_temp.id('Qd')::text) = '"  NUCLEO "'::jsonb
  and (select array_agg(e ->> 'question_id' order by n) from px_x4s, jsonb_array_elements(r -> 'review') with ordinality as t(e, n))
    = (select array_agg(q ->> 'id' order by n) from px_x4, jsonb_array_elements(r -> 'questions') with ordinality as t(q, n)),
  'X4. El desglose o la revisión no son los esperados');
-- Entregar otra vez devuelve lo mismo, sin cambiar nada
create temp table px_x4r on commit drop as
  select public.submit_partial_exam((select pg_temp.attempt(r) from px_x4), '{}'::jsonb) as r;
select pg_temp.expect(
  (select r ->> 'repeated' from px_x4r) = 'true'
  and (select (r ->> 'correct_count')::integer from px_x4r) = 6
  and (select r - 'repeated' from px_x4r) = (select r - 'repeated' from px_x4s),
  'X4. Entregar otra vez debía devolver el mismo resultado');
-- Otro alumno no entrega ni ve un intento ajeno
select pg_temp.as_user('u7');
select pg_temp.expect(
  public.submit_partial_exam((select pg_temp.attempt(r) from px_x4), '{}'::jsonb)
    = '{"ok": false, "reason": "no_access"}'::jsonb,
  'X4. Un intento ajeno no debía entregarse');
reset role;
select pg_temp.expect(
  (select count(*) from public.partial_exam_results where attempt_id = (select pg_temp.attempt(r) from px_x4)) = 1
  and (select results::text || answers::text from public.partial_exam_results
    where attempt_id = (select pg_temp.attempt(r) from px_x4)) !~ 'EXPLICACION|"correct":|explanation'
  and (select status from public.partial_exam_results where attempt_id = (select pg_temp.attempt(r) from px_x4)) = 'submitted',
  'X4. Debía quedar un solo resultado, sin la correcta ni la explicación');
rollback;

-- Respuestas mezcladas. Mal, incompleta, sin contestar, completar con acento, bien y en null. Una llave ajena se ignora
begin;
select pg_temp.as_user('u2');
create temp table px_x4m on commit drop as select public.start_partial_exam(pg_temp.id('B1'), null) as r;
create temp table px_x4n on commit drop as
  select public.submit_partial_exam((select pg_temp.attempt(r) from px_x4m), jsonb_build_object(
    pg_temp.id('Qa')::text, 'a'::text,
    pg_temp.id('Qb')::text, '["a"]'::jsonb,
    pg_temp.id('Qd')::text, ' núcleo'::text,
    pg_temp.id('Qe')::text, 'a'::text,
    pg_temp.id('Qf')::text, null::text,
    pg_temp.id('Qo')::text, 'abierta'::text,
    pg_temp.id('ajena')::text, 'x'::text)) as r;
select pg_temp.expect(
  (select (r ->> 'correct_count')::integer from px_x4n) = 2
  and (select (r ->> 'graded_count')::integer from px_x4n) = 6
  and (select pg_temp.status(r, 'Qa') from px_x4n) = 'incorrect'
  and (select pg_temp.status(r, 'Qb') from px_x4n) = 'incorrect'
  and (select pg_temp.status(r, 'Qc') from px_x4n) = 'unanswered'
  and (select pg_temp.status(r, 'Qd') from px_x4n) = 'correct'
  and (select pg_temp.status(r, 'Qe') from px_x4n) = 'correct'
  and (select pg_temp.status(r, 'Qf') from px_x4n) = 'unanswered'
  and (select jsonb_agg(jsonb_build_array((b ->> 'correct')::integer, (b ->> 'graded')::integer) order by n)
    from px_x4n, jsonb_array_elements(r -> 'by_lesson') with ordinality as t(b, n)) = '[[0, 3], [2, 2], [0, 1]]'::jsonb,
  'X4. Las respuestas mezcladas no se calificaron como se esperaba');
reset role;
select pg_temp.expect(
  (select not (answers ? pg_temp.id('ajena')::text) and not (answers ? pg_temp.id('Qo')::text)
    from public.partial_exam_results where attempt_id = (select pg_temp.attempt(r) from px_x4m)),
  'X4. Una llave que no es del intento no debía guardarse');
rollback;

-- Forma de las respuestas. Lanza 22023 y no guarda nada. Después se entrega bien
begin;
select pg_temp.as_user('u2');
create temp table px_x4f on commit drop as select public.start_partial_exam(pg_temp.id('B1'), null) as r;
select pg_temp.expect(
  pg_temp.state(format('select public.submit_partial_exam(%L::uuid, %L::jsonb)', (select pg_temp.attempt(r) from px_x4f),
    jsonb_build_object(pg_temp.id('Qa')::text, 'z'::text))) = '22023'
  and pg_temp.state(format('select public.submit_partial_exam(%L::uuid, %L::jsonb)', (select pg_temp.attempt(r) from px_x4f),
    jsonb_build_object(pg_temp.id('Qb')::text, 'a'::text))) = '22023'
  and pg_temp.state(format('select public.submit_partial_exam(%L::uuid, %L::jsonb)', (select pg_temp.attempt(r) from px_x4f),
    jsonb_build_object(pg_temp.id('Qb')::text, '["a", "a"]'::jsonb))) = '22023'
  and pg_temp.state(format('select public.submit_partial_exam(%L::uuid, %L::jsonb)', (select pg_temp.attempt(r) from px_x4f),
    jsonb_build_object(pg_temp.id('Qd')::text, 5))) = '22023'
  and pg_temp.state(format('select public.submit_partial_exam(%L::uuid, %L::jsonb)', (select pg_temp.attempt(r) from px_x4f),
    '[]')) = '22023',
  'X4. Una respuesta mal formada debía lanzar 22023');
reset role;
select pg_temp.expect(
  not exists (select 1 from public.partial_exam_results where attempt_id = (select pg_temp.attempt(r) from px_x4f)),
  'X4. Una entrega rechazada no debía guardar nada');
select pg_temp.as_user('u2');
create temp table px_x4g on commit drop as
  select public.submit_partial_exam((select pg_temp.attempt(r) from px_x4f), '{}'::jsonb) as r;
select pg_temp.expect(
  (select r ->> 'status' from px_x4g) = 'submitted' and (select (r ->> 'correct_count')::integer from px_x4g) = 0,
  'X4. Después de un rechazo se debía poder entregar en blanco');
rollback;

-- ===================================================================== X5. Tiempo
-- E1 venció hace diez minutos. E2 venció hace diez segundos y sigue dentro de la tolerancia. Se escriben como dueño
begin;
insert into public.partial_exam_attempts (id, user_id, block_id, question_ids, lesson_ids, seconds_per_question,
    grace_seconds, started_at, deadline_at) values
  (pg_temp.id('E1'), pg_temp.id('u6'), pg_temp.id('B1'), array[pg_temp.id('Qa'), pg_temp.id('Qf')],
    array[pg_temp.id('L1'), pg_temp.id('L3')], 75, 30, now() - interval '20 minutes', now() - interval '10 minutes'),
  (pg_temp.id('E2'), pg_temp.id('u6'), pg_temp.id('B1'), array[pg_temp.id('Qa'), pg_temp.id('Qf')],
    array[pg_temp.id('L1'), pg_temp.id('L3')], 75, 30, now() - interval '160 seconds', now() - interval '10 seconds');
select pg_temp.as_user('u6');
create temp table px_x5 on commit drop as select public.my_partial_exams(pg_temp.id('B1')) as r;
select pg_temp.expect(
  (select (r -> 'open' ->> 'attempt_id')::uuid from px_x5) = pg_temp.id('E2')
  and (select (r -> 'open' ->> 'seconds_left')::integer from px_x5) = 0
  and (select jsonb_array_length(r -> 'history') from px_x5) = 1
  and (select r -> 'history' -> 0 ->> 'status' from px_x5) = 'expired'
  and (select (r -> 'history' -> 0 ->> 'attempt_id')::uuid from px_x5) = pg_temp.id('E1')
  and (select (r -> 'history' -> 0 ->> 'correct_count')::integer from px_x5) = 0
  and (select (r -> 'history' -> 0 ->> 'question_count')::integer from px_x5) = 2
  and (select (r ->> 'available')::integer from px_x5) = 6
  and (select (r ->> 'seconds_per_question')::integer from px_x5) = 75,
  'X5. Consultar debía cerrar el vencido y dejar abierto el que sigue en tolerancia');
reset role;
select pg_temp.expect(
  (select status from public.partial_exam_results where attempt_id = pg_temp.id('E1')) = 'expired'
  and (select results from public.partial_exam_results where attempt_id = pg_temp.id('E1')) = jsonb_build_array(
    jsonb_build_object('question_id', pg_temp.id('Qa'), 'lesson_id', pg_temp.id('L1'), 'status', 'unanswered'),
    jsonb_build_object('question_id', pg_temp.id('Qf'), 'lesson_id', pg_temp.id('L3'), 'status', 'unanswered'))
  and not exists (select 1 from public.partial_exam_results where attempt_id = pg_temp.id('E2')),
  'X5. El vencido debía guardarse como expired, todo sin contestar');
-- Dentro de la tolerancia se acepta
select pg_temp.as_user('u6');
create temp table px_x5b on commit drop as select public.submit_partial_exam(pg_temp.id('E2'), jsonb_build_object(
  pg_temp.id('Qa')::text, 'b'::text, pg_temp.id('Qf')::text, 'b'::text)) as r;
select pg_temp.expect(
  (select r ->> 'status' from px_x5b) = 'submitted' and (select (r ->> 'correct_count')::integer from px_x5b) = 2,
  'X5. Una entrega dentro de la tolerancia debía calificarse');
-- El vencido ya no se califica. Entregarlo devuelve lo guardado, con la revisión
create temp table px_x5c on commit drop as select public.submit_partial_exam(pg_temp.id('E1'), jsonb_build_object(
  pg_temp.id('Qa')::text, 'b'::text)) as r;
select pg_temp.expect(
  (select r ->> 'status' from px_x5c) = 'expired' and (select r ->> 'repeated' from px_x5c) = 'true'
  and (select (r ->> 'correct_count')::integer from px_x5c) = 0
  and (select pg_temp.status(r, 'Qa') from px_x5c) = 'unanswered',
  'X5. Un intento vencido no debía calificarse después');
rollback;
-- Un intento que pasó la tolerancia sin que nadie lo consultara queda vencido al entregar. Y armar uno nuevo no lo retoma
begin;
insert into public.partial_exam_attempts (id, user_id, block_id, question_ids, lesson_ids, seconds_per_question,
    grace_seconds, started_at, deadline_at) values
  (pg_temp.id('E3'), pg_temp.id('u6'), pg_temp.id('B1'), array[pg_temp.id('Qa')], array[pg_temp.id('L1')], 75, 30,
    now() - interval '5 minutes', now() - interval '31 seconds'),
  (pg_temp.id('E4'), pg_temp.id('u7'), pg_temp.id('B1'), array[pg_temp.id('Qa')], array[pg_temp.id('L1')], 75, 30,
    now() - interval '5 minutes', now() - interval '1 minute');
select pg_temp.as_user('u6');
create temp table px_x5d on commit drop as select public.submit_partial_exam(pg_temp.id('E3'), jsonb_build_object(
  pg_temp.id('Qa')::text, 'b'::text)) as r;
select pg_temp.expect(
  (select r ->> 'status' from px_x5d) = 'expired' and (select r ->> 'repeated' from px_x5d) = 'false'
  and (select (r ->> 'correct_count')::integer from px_x5d) = 0,
  'X5. Entregar pasada la tolerancia debía dejarlo vencido');
select pg_temp.as_user('u7');
create temp table px_x5e on commit drop as select public.start_partial_exam(pg_temp.id('B1'), null) as r;
select pg_temp.expect(
  (select r ->> 'resumed' from px_x5e) = 'false' and (select pg_temp.attempt(r) from px_x5e) <> pg_temp.id('E4'),
  'X5. Un intento vencido no debía retomarse');
reset role;
select pg_temp.expect(
  (select status from public.partial_exam_results where attempt_id = pg_temp.id('E4')) = 'expired',
  'X5. Armar uno nuevo debía cerrar el vencido');
rollback;

-- ===================================================================== X6. Solo se agregan y quién lee
-- Se comprometen para probarlos desde varios roles. u7 arma dos de dos preguntas y entrega el primero en blanco
begin;
select pg_temp.as_user('u7');
create temp table px_c7 as select public.start_partial_exam(pg_temp.id('B1'), 2) as r;
commit;
begin;
select pg_temp.as_user('u7');
select public.submit_partial_exam((select pg_temp.attempt(r) from px_c7), '{}'::jsonb);
commit;

select pg_temp.expect(
  (select count(*) from public.partial_exam_attempts where user_id = pg_temp.id('u7')) = 1
  and (select count(*) from public.partial_exam_results where user_id = pg_temp.id('u7')) = 1,
  'X6. Debían estar el intento y el resultado comprometidos');
-- Como dueño. No se editan, no se borran y no se truncan
select pg_temp.expect(
  pg_temp.state($q$update public.partial_exam_attempts set staff = true where user_id = pg_temp.id('u7')$q$) = '42501'
  and pg_temp.state($q$delete from public.partial_exam_attempts where user_id = pg_temp.id('u7')$q$) = '42501'
  and pg_temp.state($q$truncate public.partial_exam_attempts$q$) = '42501'
  and pg_temp.state($q$update public.partial_exam_results set correct_count = 2 where user_id = pg_temp.id('u7')$q$) = '42501'
  and pg_temp.state($q$delete from public.partial_exam_results where user_id = pg_temp.id('u7')$q$) = '42501'
  and pg_temp.state($q$truncate public.partial_exam_results$q$) = '42501',
  'X6. Un intento o un resultado se pudo cambiar, borrar o truncar');
-- Un segundo resultado del mismo intento choca con el índice único
select pg_temp.expect(
  pg_temp.state(format($q$insert into public.partial_exam_results (attempt_id, user_id, block_id, status, question_count)
    values (%L, %L, %L, 'submitted', 2)$q$, (select pg_temp.attempt(r) from px_c7), pg_temp.id('u7'), pg_temp.id('B1'))) = '23505',
  'X6. Un intento debía tener un solo resultado');
-- El alumno lee lo suyo y no escribe. Otro alumno no ve lo ajeno. Desde otro dispositivo no ve ni lo suyo
begin;
select pg_temp.as_user('u7');
select pg_temp.expect(
  (select count(*) from public.partial_exam_attempts where user_id = pg_temp.id('u7')) = 1
  and (select count(*) from public.partial_exam_results where user_id = pg_temp.id('u7')) = 1
  and (select count(*) from public.partial_exam_attempts where user_id <> pg_temp.id('u7')) = 0
  and (select count(*) from public.partial_exam_results where user_id <> pg_temp.id('u7')) = 0,
  'X6. El alumno debía leer solo lo suyo');
select pg_temp.expect(
  pg_temp.state($q$insert into public.partial_exam_results (attempt_id, user_id, block_id, status)
    values (pg_temp.id('falso'), pg_temp.id('u7'), pg_temp.id('B1'), 'submitted')$q$) = '42501'
  and pg_temp.state($q$insert into public.partial_exam_attempts (user_id, block_id, question_ids, lesson_ids,
    seconds_per_question, grace_seconds, deadline_at)
    values (pg_temp.id('u7'), pg_temp.id('B1'), array[pg_temp.id('Qa')], array[pg_temp.id('L1')], 75, 30, now() + interval '1 hour')$q$) = '42501'
  and pg_temp.state($q$update public.partial_exam_results set correct_count = 2$q$) = '42501',
  'X6. El alumno no debía escribir en las tablas del simulador');
rollback;
begin;
select pg_temp.as_user('u2');
select pg_temp.expect(
  (select count(*) from public.partial_exam_attempts where user_id = pg_temp.id('u7')) = 0
  and (select count(*) from public.partial_exam_results where user_id = pg_temp.id('u7')) = 0,
  'X6. Otro alumno no debía ver lo ajeno');
select pg_temp.as_user('adm');
select pg_temp.expect(
  (select count(*) from public.partial_exam_results where user_id = pg_temp.id('u7')) = 1,
  'X6. El admin debía ver los resultados');
rollback;

-- ===================================================================== X7. El ajuste
begin;
update public.platform_settings set value = '{"secondsPerQuestion": 90, "maxQuestions": 4, "graceSeconds": 10}'::jsonb
  where key = 'partial_exam';
select pg_temp.as_user('u2');
create temp table px_x7 on commit drop as select public.start_partial_exam(pg_temp.id('B1'), null) as r;
select pg_temp.expect(
  (select jsonb_array_length(r -> 'questions') from px_x7) = 4
  and (select (r -> 'attempt' ->> 'seconds_per_question')::integer from px_x7) = 90
  and (select (r -> 'attempt' ->> 'time_limit_seconds')::integer from px_x7) = 360,
  'X7. El ajuste debía cambiar el tope y los segundos por pregunta');
reset role;
select pg_temp.expect(
  (select grace_seconds from public.partial_exam_attempts where id = (select pg_temp.attempt(r) from px_x7)) = 10,
  'X7. La tolerancia del ajuste debía quedar en el intento');
rollback;
begin;
update public.platform_settings set value = '{"secondsPerQuestion": "mucho", "maxQuestions": 1e9, "graceSeconds": -4}'::jsonb
  where key = 'partial_exam';
select pg_temp.as_user('u2');
create temp table px_x7b on commit drop as select public.start_partial_exam(pg_temp.id('B1'), null) as r;
select pg_temp.expect(
  (select jsonb_array_length(r -> 'questions') from px_x7b) = 6
  and (select (r -> 'attempt' ->> 'seconds_per_question')::integer from px_x7b) = 75,
  'X7. Un ajuste raro debía caer en los valores de respaldo y en el rango');
reset role;
select pg_temp.expect(
  (select grace_seconds from public.partial_exam_attempts where id = (select pg_temp.attempt(r) from px_x7b)) = 0,
  'X7. Una tolerancia negativa debía quedar en cero');
rollback;

-- ===================================================================== X8. Bloques e historial
begin;
select pg_temp.as_user('u2');
select pg_temp.expect(
  (select jsonb_agg(jsonb_build_array(i ->> 'title', (i ->> 'available')::integer) order by n)
    from jsonb_array_elements(public.partial_exam_blocks() -> 'items') with ordinality as t(i, n)
    where (i ->> 'block_id')::uuid in (pg_temp.id('B1'), pg_temp.id('B2'), pg_temp.id('BD'), pg_temp.id('B3')))
    = '[["PX Bloque uno", 6], ["PX Bloque dos", 0]]'::jsonb
  and public.partial_exam_blocks()::text !~ 'EXPLICACION|"correct"',
  'X8. La materia completa debía listar los dos bloques publicados, con sus preguntas');
select pg_temp.as_user('u3');
select pg_temp.expect(
  not exists (select 1 from jsonb_array_elements(public.partial_exam_blocks() -> 'items') i
    where (i ->> 'block_id')::uuid in (pg_temp.id('B1'), pg_temp.id('B2'), pg_temp.id('BD'), pg_temp.id('B3'))),
  'X8. Una clase suelta no debía listar el bloque');
select pg_temp.as_user('u7');
create temp table px_x8 on commit drop as select public.my_partial_exams(pg_temp.id('B1')) as r;
select pg_temp.expect(
  (select r -> 'open' from px_x8) = 'null'::jsonb
  and (select jsonb_array_length(r -> 'history') from px_x8) = 1
  and (select r -> 'history' -> 0 ->> 'status' from px_x8) = 'submitted'
  and (select (r -> 'history' -> 0 ->> 'question_count')::integer from px_x8) = 2
  and (select (r -> 'history' -> 0 ->> 'correct_count')::integer from px_x8) = 0
  and (select r -> 'block' ->> 'title' from px_x8) = 'PX Bloque uno'
  and (select r::text from px_x8) !~ 'EXPLICACION|"correct"',
  'X8. El historial debía traer el intento entregado, sin la correcta');
rollback;

-- ===================================================================== X9. Tope por día
-- Cuarenta intentos vencidos de hoy. El siguiente no se arma, y el historial trae solo los últimos diez
begin;
insert into public.partial_exam_attempts (user_id, block_id, question_ids, lesson_ids, seconds_per_question,
    grace_seconds, started_at, deadline_at)
  select pg_temp.id('u6'), pg_temp.id('B1'), array[pg_temp.id('Qa')], array[pg_temp.id('L1')], 75, 30,
    now() - interval '2 hours' + make_interval(secs => g), now() - interval '2 hours' + make_interval(secs => g + 75)
  from generate_series(1, 40) as g;
select pg_temp.as_user('u6');
create temp table px_x9 on commit drop as select public.start_partial_exam(pg_temp.id('B1'), null) as r;
select pg_temp.expect((select r from px_x9) = '{"ok": false, "reason": "rate_limited"}'::jsonb,
  'X9. Pasado el tope del día no debía armarse otro simulador');
create temp table px_x9b on commit drop as select public.my_partial_exams(pg_temp.id('B1')) as r;
select pg_temp.expect(
  (select jsonb_array_length(r -> 'history') from px_x9b) = 10
  and (select bool_and(h ->> 'status' = 'expired') from px_x9b, jsonb_array_elements(r -> 'history') h),
  'X9. El historial debía traer los últimos diez, todos vencidos');
rollback;

\echo 'TODAS LAS PRUEBAS DEL SIMULADOR DE PARCIAL PASARON'
