-- Pruebas del panel del instructor de la auditoría de pregrado (migración 20270121000004_instructor_quiz_results.sql).
-- Usa usuarios, catálogo, cuestionarios y ventas propios (prefijo iq). Los intentos solo se agregan, así que todo va en
-- una transacción que se deshace entera, y cada caso en un punto de guardado que también regresa el rol. Los montos son
-- datos de prueba de esta transacción, no precios reales
--   P1  permisos y forma de las funciones nuevas (solo sesiones, security definer y search_path fijo)
--   R1  la regla por fila de quiz_attempts. El instructor dueño ya no lee renglones ajenos, el alumno sigue leyendo los
--       suyos desde su dispositivo activo y el admin todos
--   R2  instr_quiz_results. Qué cuestionarios salen, en qué orden, con qué números y el estado calibrando
--   R3  instr_quiz_result. El acierto por pregunta, sin respuestas y sin alumnos
--   R4  quién no puede. Curso o cuestionario ajeno, alumno, sin sesión, otro dispositivo y clase eliminada
--   E1  instr_earnings_by_month. Lo cobrado, lo devuelto, la comisión, la regalía y lo que le toca, igual que el admin
--   M1  instr_move_lesson. Lo que nunca se publicó se mueve, lo publicado solo lo mueve el admin, y los rechazos
--   M2  instr_reorder acepta un orden con saltos de más de una posición
--   Z1  ninguna lectura escribió intentos
-- Cada bloque falla con un error si algo no cumple
\set ON_ERROR_STOP on

create or replace function pg_temp.id(k text) returns uuid language sql immutable as $$
  select md5('iq:' || k)::uuid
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

-- El renglón de un cuestionario en instr_quiz_results y el de una pregunta en instr_quiz_result
create or replace function pg_temp.quiz(r jsonb, qk text) returns jsonb language sql as $$
  select e from jsonb_array_elements(coalesce(r -> 'quizzes', '[]'::jsonb)) e where e ->> 'id' = pg_temp.id(qk)::text
$$;
create or replace function pg_temp.question(r jsonb, pk text) returns jsonb language sql as $$
  select e from jsonb_array_elements(coalesce(r -> 'questions', '[]'::jsonb)) e where e ->> 'id' = pg_temp.id(pk)::text
$$;

-- Los ids de los cuestionarios de la lista, en el orden en que salen
create or replace function pg_temp.quiz_ids(r jsonb) returns text[] language sql as $$
  select coalesce(array_agg(i.v ->> 'id' order by i.n), array[]::text[])
  from jsonb_array_elements(coalesce(r -> 'quizzes', '[]'::jsonb)) with ordinality as i(v, n)
$$;

-- Lo guardado de un intento de Q1. Una marca por pregunta. d es la pregunta que se agregó después, y solo algunos la traen
create or replace function pg_temp.marks(a text, b text, d text default null) returns jsonb language sql as $$
  select jsonb_build_array(
      jsonb_build_object('question_id', pg_temp.id('P1a'), 'status', a),
      jsonb_build_object('question_id', pg_temp.id('P1b'), 'status', b),
      jsonb_build_object('question_id', pg_temp.id('P1c'), 'status', 'open'),
      -- Una pregunta que ya se quitó del cuestionario. No debe salir en los resultados
      jsonb_build_object('question_id', pg_temp.id('P-quitada'), 'status', 'incorrect'))
    || case when d is null then '[]'::jsonb
       else jsonb_build_array(jsonb_build_object('question_id', pg_temp.id('P1d'), 'status', d)) end
$$;

-- Deja un intento enviado, con lo que contestó marcado para ver que nunca sale
create or replace function pg_temp.attempt(
  uk text, qk text, p_score numeric, p_results jsonb, p_late boolean default false, p_staff boolean default false
) returns void language sql as $$
  insert into public.quiz_attempts (quiz_id, user_id, staff, late, answers, results,
      correct_count, graded_count, open_count, score)
    values (pg_temp.id(qk), pg_temp.id(uk), p_staff, p_late,
      jsonb_build_object(pg_temp.id('P1a')::text, 'RESPUESTA-SECRETA'), p_results, 0, 2, 0, p_score)
$$;

-- Una orden suelta pagada. Devuelve la orden
create or replace function pg_temp.pay(u text, p text, cents bigint, paid_ts timestamptz, tag text) returns uuid
language plpgsql as $$
declare
  o uuid;
  r jsonb;
begin
  o := (public.open_course_order(pg_temp.id(u), pg_temp.id(p), 'card') ->> 'order_id')::uuid;
  r := public.settle_course_order(o, paid_ts, 'pi_iq_' || tag, cents, 'mxn', 'evt_iq_' || tag,
    jsonb_build_object('id', 'evt_iq_' || tag));
  if r ->> 'status' <> 'paid' then raise exception 'La orden % no quedó pagada, %', tag, r; end if;
  return o;
end $$;

-- El renglón de un mes en instr_earnings_by_month, como lo ve ese instructor
create or replace function pg_temp.earned(k text, p_month date, p_months integer default 12) returns jsonb
language plpgsql as $$
declare
  v jsonb;
begin
  perform pg_temp.as_user(k);
  select to_jsonb(x) into v from public.instr_earnings_by_month(p_months) x where x.month = p_month;
  execute 'reset role';
  return v;
end $$;

begin;

-- ===================================================================== Preparación, como dueño de la base
insert into auth.users (id, email, raw_user_meta_data) values
  (pg_temp.id('adm'), 'iq-admin@x.mx', '{"alias":"IQ Admin"}'),
  (pg_temp.id('in1'), 'iq-instructor1@x.mx', '{"alias":"IQ Instructor 1"}'),
  (pg_temp.id('in2'), 'iq-instructor2@x.mx', '{"alias":"IQ Instructor 2"}'),
  (pg_temp.id('pro'), 'iq-promotor@x.mx', '{"alias":"IQ Promotor"}'),
  (pg_temp.id('u1'), 'iq-alumno1@x.mx', '{"alias":"IQ Alumno 1"}'),
  (pg_temp.id('u2'), 'iq-alumno2@x.mx', '{"alias":"IQ Alumno 2"}'),
  (pg_temp.id('u3'), 'iq-alumno3@x.mx', '{"alias":"IQ Alumno 3"}'),
  (pg_temp.id('u4'), 'iq-alumno4@x.mx', '{"alias":"IQ Alumno 4"}'),
  (pg_temp.id('u5'), 'iq-dispositivo@x.mx', '{"alias":"IQ Dispositivo"}');
update public.user_roles set role = 'admin' where user_id = pg_temp.id('adm');
update public.user_roles set role = 'instructor' where user_id in (pg_temp.id('in1'), pg_temp.id('in2'));
insert into public.device_sessions (user_id, device_id, label, session_id)
  values (pg_temp.id('u5'), 'iq-dev', 'Chrome en Windows', 'ses-real');

-- S1 de in1. La unidad B1 con la clase 1 publicada, la 2 en borrador y la 3 pendiente de aprobación. La unidad B2 con
-- la clase 4 publicada. La unidad B3 en borrador y vacía. S2 de in2 con una clase
insert into public.subjects (id, slug, title, instructor_id, status, position) values
  (pg_temp.id('S1'), 'iq-histologia', 'IQ Histología', pg_temp.id('in1'), 'published', 1),
  (pg_temp.id('S2'), 'iq-embriologia', 'IQ Embriología', pg_temp.id('in2'), 'published', 2);
insert into public.blocks (id, subject_id, slug, title, status, position) values
  (pg_temp.id('B1'), pg_temp.id('S1'), 'iq-epitelio', 'IQ Epitelio', 'published', 1),
  (pg_temp.id('B2'), pg_temp.id('S1'), 'iq-conectivo', 'IQ Conectivo', 'published', 2),
  (pg_temp.id('B3'), pg_temp.id('S1'), 'iq-borrador', 'IQ Unidad en borrador', 'draft', 3),
  (pg_temp.id('B9'), pg_temp.id('S2'), 'iq-gastrula', 'IQ Gástrula', 'published', 1);
insert into public.lessons (id, block_id, title, status, position, is_free_sample) values
  (pg_temp.id('L1'), pg_temp.id('B1'), 'IQ Clase uno', 'published', 1, false),
  (pg_temp.id('L2'), pg_temp.id('B1'), 'IQ Clase dos en borrador', 'draft', 2, false),
  (pg_temp.id('L3'), pg_temp.id('B1'), 'IQ Clase tres pendiente', 'pending', 3, false),
  (pg_temp.id('L4'), pg_temp.id('B2'), 'IQ Clase cuatro', 'published', 1, false),
  (pg_temp.id('L9'), pg_temp.id('B9'), 'IQ Clase de otro instructor', 'published', 1, false);

-- Cuestionarios. Q1 de la clase 1. Q2 de la unidad 1. Q3 de todo el curso, escondido. Q4 de la clase 1 en borrador.
-- Q9 de la clase del otro instructor
insert into public.quizzes (id, lesson_id, block_id, subject_id, title, status, time_limit_seconds, position) values
  (pg_temp.id('Q1'), pg_temp.id('L1'), null, null, 'IQ Quiz de la clase', 'published', null, 1),
  (pg_temp.id('Q2'), null, pg_temp.id('B1'), null, 'IQ Quiz de la unidad', 'published', null, 1),
  (pg_temp.id('Q3'), null, null, pg_temp.id('S1'), 'IQ Quiz del curso', 'hidden', null, 1),
  (pg_temp.id('Q4'), pg_temp.id('L1'), null, null, 'IQ Quiz en borrador', 'draft', null, 5),
  (pg_temp.id('Q9'), pg_temp.id('L9'), null, null, 'IQ Quiz ajeno', 'published', null, 1);
-- Q1 tiene dos de opción, una abierta (completar sin respuesta guardada) y una que se agregó después
insert into public.quiz_questions (id, quiz_id, position, kind, prompt, options, correct, explanation) values
  (pg_temp.id('P1a'), pg_temp.id('Q1'), 1, 'single', 'IQ Pregunta fácil',
    '[{"id":"a","text":"Uno"},{"id":"b","text":"Dos"}]', '["b"]', 'EXPLICACION-SECRETA'),
  (pg_temp.id('P1b'), pg_temp.id('Q1'), 2, 'single', 'IQ Pregunta difícil',
    '[{"id":"a","text":"Uno"},{"id":"b","text":"OPCION-CORRECTA-SECRETA"}]', '["b"]', 'EXPLICACION-SECRETA'),
  (pg_temp.id('P1c'), pg_temp.id('Q1'), 3, 'fill_blank', 'IQ Pregunta abierta', '[]', null, ''),
  (pg_temp.id('P1d'), pg_temp.id('Q1'), 4, 'single', 'IQ Pregunta nueva',
    '[{"id":"a","text":"Uno"},{"id":"b","text":"Dos"}]', '["a"]', '');
insert into public.quiz_questions (id, quiz_id, position, kind, prompt, options, correct, explanation)
  select pg_temp.id('P-' || q), pg_temp.id(q), 1, 'single', 'IQ Pregunta de ' || q,
    '[{"id":"a","text":"Uno"},{"id":"b","text":"Dos"}]', '["b"]', ''
  from unnest(array['Q2', 'Q3', 'Q4', 'Q9']) as q;

-- Intentos de Q1. Seis de alumnos dentro de tiempo (50, 50, 100, 0, 50 y 100), de cinco alumnos distintos. Uno fuera
-- de tiempo y uno del instructor, que no cuentan para el promedio. La fácil la acertaron 5 de 6 y la difícil 2 de 6
select pg_temp.attempt('u1', 'Q1', 50, pg_temp.marks('correct', 'incorrect'));
select pg_temp.attempt('u2', 'Q1', 50, pg_temp.marks('correct', 'incorrect'));
select pg_temp.attempt('u3', 'Q1', 100, pg_temp.marks('correct', 'correct'));
select pg_temp.attempt('u4', 'Q1', 0, pg_temp.marks('incorrect', 'unanswered'));
select pg_temp.attempt('u1', 'Q1', 50, pg_temp.marks('correct', 'incorrect', 'correct'));
select pg_temp.attempt('u5', 'Q1', 100, pg_temp.marks('correct', 'correct', 'incorrect'));
select pg_temp.attempt('u3', 'Q1', 0, pg_temp.marks('correct', 'correct'), true, false);
select pg_temp.attempt('in1', 'Q1', 100, pg_temp.marks('correct', 'correct'), false, true);
-- Q2 con dos intentos, todavía calibrando. Q9 con cinco, del otro instructor
select pg_temp.attempt('u5', 'Q2', 100,
  jsonb_build_array(jsonb_build_object('question_id', pg_temp.id('P-Q2'), 'status', 'correct')));
select pg_temp.attempt('u1', 'Q2', 0,
  jsonb_build_array(jsonb_build_object('question_id', pg_temp.id('P-Q2'), 'status', 'incorrect')));
select pg_temp.attempt('u' || n, 'Q9', 80,
    jsonb_build_array(jsonb_build_object('question_id', pg_temp.id('P-Q9'), 'status', 'correct')))
  from generate_series(1, 5) as n;

-- ===================================================================== P1. Permisos y forma
do $$
declare
  f text;
  r record;
  n integer := 0;
begin
  foreach f in array array['instr_quiz_results(uuid)', 'instr_quiz_result(uuid)', 'instr_earnings_by_month(integer)',
    'instr_move_lesson(uuid, uuid)', 'quiz_attempt_visible(uuid, uuid)'] loop
    if has_function_privilege('anon', 'public.' || f, 'execute')
       or has_function_privilege('service_role', 'public.' || f, 'execute')
       or not has_function_privilege('authenticated', 'public.' || f, 'execute') then
      raise exception 'FALLA P1. Permisos de % distintos a los esperados', f;
    end if;
  end loop;
  for r in
    select p.oid::regprocedure::text as f, p.proname, p.proacl, p.prosecdef, p.provolatile,
      exists (select 1 from unnest(p.proconfig) c where c like 'search_path=%') as pinned
    from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
    where ns.nspname = 'public' and p.proname in ('instr_quiz_results', 'instr_quiz_result',
      'instr_earnings_by_month', 'instr_move_lesson', 'quiz_attempt_visible')
  loop
    n := n + 1;
    if r.proacl is null or exists (select 1 from aclexplode(r.proacl) a where a.grantee = 0) then
      raise exception 'FALLA P1. public puede ejecutar %', r.f;
    end if;
    if not r.pinned then raise exception 'FALLA P1. % no tiene el search_path fijo', r.f; end if;
    if not r.prosecdef then raise exception 'FALLA P1. % debía ser security definer', r.f; end if;
    if r.proname <> 'instr_move_lesson' and r.provolatile <> 's' then
      raise exception 'FALLA P1. % debía ser stable, porque solo lee', r.f;
    end if;
  end loop;
  if n <> 5 then raise exception 'FALLA P1. Se esperaban 5 funciones y hay %', n; end if;
end $$;
-- La regla por fila sigue siendo la misma y ya no pregunta quién administra el cuestionario
select pg_temp.expect(
  (select count(*) = 1 from pg_policies where schemaname = 'public' and tablename = 'quiz_attempts'
    and policyname = 'quiz_attempts_select' and cmd = 'SELECT' and qual like '%quiz_attempt_visible%')
  and position('can_manage_quiz' in pg_get_functiondef('public.quiz_attempt_visible(uuid, uuid)'::regprocedure)) = 0,
  'P1. La regla de quiz_attempts debía seguir usando quiz_attempt_visible, ya sin el instructor');

-- ===================================================================== R1. Quién lee los intentos por la API
-- El instructor dueño lee solo el suyo. Antes leía los 10 de sus cuestionarios, con el id de cada alumno
savepoint s;
select pg_temp.as_user('in1');
select pg_temp.expect(
  (select count(*) from public.quiz_attempts where quiz_id in (pg_temp.id('Q1'), pg_temp.id('Q2'), pg_temp.id('Q9'))) = 1
  and not exists (select 1 from public.quiz_attempts where user_id <> pg_temp.id('in1'))
  and not exists (select 1 from public.quiz_attempts where not staff),
  'R1. El instructor dueño leyó intentos de sus alumnos por la API');
rollback to savepoint s;
-- El otro instructor no lee nada de Q9, que es suyo, porque ahí no tiene intentos propios
savepoint s;
select pg_temp.as_user('in2');
select pg_temp.expect(
  (select count(*) from public.quiz_attempts where quiz_id in (pg_temp.id('Q1'), pg_temp.id('Q2'), pg_temp.id('Q9'))) = 0,
  'R1. El otro instructor leyó intentos de alumnos por la API');
rollback to savepoint s;
-- El alumno sigue leyendo los suyos, y solo los suyos. u1 tiene dos en Q1, uno en Q2 y uno en Q9
savepoint s;
select pg_temp.as_user('u1');
select pg_temp.expect(
  (select count(*) from public.quiz_attempts where quiz_id in (pg_temp.id('Q1'), pg_temp.id('Q2'), pg_temp.id('Q9'))) = 4
  and (select count(*) from public.quiz_attempts where quiz_id = pg_temp.id('Q1')) = 2
  and not exists (select 1 from public.quiz_attempts where user_id <> pg_temp.id('u1')),
  'R1. El alumno debía seguir leyendo sus intentos y solo los suyos');
rollback to savepoint s;
-- Los suyos, solo desde el dispositivo activo. u5 tiene uno en Q1, uno en Q2 y uno en Q9
savepoint s;
select pg_temp.as_user('u5', 'ses-otra');
select pg_temp.expect(
  (select count(*) from public.quiz_attempts where quiz_id in (pg_temp.id('Q1'), pg_temp.id('Q2'), pg_temp.id('Q9'))) = 0,
  'R1. Desde otro dispositivo no se leen los intentos');
select pg_temp.as_user('u5', 'ses-real');
select pg_temp.expect(
  (select count(*) from public.quiz_attempts where quiz_id in (pg_temp.id('Q1'), pg_temp.id('Q2'), pg_temp.id('Q9'))) = 3,
  'R1. Desde el dispositivo activo el alumno debía leer sus tres intentos');
rollback to savepoint s;
-- El admin lee todos, como antes. Ocho de Q1, dos de Q2 y cinco de Q9
savepoint s;
select pg_temp.as_user('adm');
select pg_temp.expect(
  (select count(*) from public.quiz_attempts where quiz_id in (pg_temp.id('Q1'), pg_temp.id('Q2'), pg_temp.id('Q9'))) = 15,
  'R1. El admin debía seguir leyendo todos los intentos');
rollback to savepoint s;
savepoint s;
select pg_temp.as_anon();
select pg_temp.expect(pg_temp.state('select count(*) from public.quiz_attempts') = '42501', 'R1. anon pudo leer intentos');
rollback to savepoint s;
-- Nadie escribe, tampoco el instructor
savepoint s;
select pg_temp.as_user('in1');
select pg_temp.expect(
  pg_temp.state($q$update public.quiz_attempts set score = 100$q$) = '42501'
  and pg_temp.state($q$delete from public.quiz_attempts$q$) = '42501',
  'R1. El instructor pudo cambiar o borrar intentos');
rollback to savepoint s;

-- ===================================================================== R2. Resultados por cuestionario
savepoint s;
select pg_temp.as_user('in1');
create temp table iq_r2 on commit drop as select public.instr_quiz_results() as r;
select pg_temp.expect(
  (select array_agg(k order by k) from iq_r2, jsonb_object_keys(r) k) = array['min_attempts', 'quizzes']
  and (select (r ->> 'min_attempts')::integer from iq_r2) = 5
  and (select bool_and((select array_agg(k order by k) from jsonb_object_keys(e) k)
      = array['attempts', 'average', 'block_title', 'calibrating', 'id', 'late_attempts', 'lesson_title',
        'question_count', 'scope', 'status', 'students', 'subject_id', 'subject_title', 'title'])
    from iq_r2, jsonb_array_elements(r -> 'quizzes') e),
  'R2. La forma de instr_quiz_results no es la esperada');
-- Salen los tres que no están en borrador, en el orden del curso. El de la clase, el de su unidad y el de todo el curso
select pg_temp.expect(
  (select pg_temp.quiz_ids(r) from iq_r2)
    = array[pg_temp.id('Q1')::text, pg_temp.id('Q2')::text, pg_temp.id('Q3')::text],
  'R2. Debían salir Q1, Q2 y Q3, sin el borrador ni el ajeno. Salió ' || (select pg_temp.quiz_ids(r)::text from iq_r2));
-- Q1. Siete intentos de alumnos (uno fuera de tiempo), cinco alumnos y 58.3 de promedio de los seis dentro de tiempo.
-- El del instructor no cuenta
select pg_temp.expect(
  (q ->> 'attempts')::integer = 7 and (q ->> 'students')::integer = 5 and (q ->> 'late_attempts')::integer = 1
  and not (q ->> 'calibrating')::boolean and (q ->> 'average')::numeric = 58.3
  and q ->> 'scope' = 'lesson' and q ->> 'status' = 'published' and (q ->> 'question_count')::integer = 4
  and q ->> 'subject_title' = 'IQ Histología' and q ->> 'block_title' = 'IQ Epitelio'
  and q ->> 'lesson_title' = 'IQ Clase uno' and q ->> 'subject_id' = pg_temp.id('S1')::text,
  'R2. Q1 no quedó como se esperaba, ' || q::text) from (select pg_temp.quiz(r, 'Q1') as q from iq_r2) x;
-- Q2. Dos intentos, calibrando y sin promedio. Q3. Sin intentos
select pg_temp.expect(
  (q ->> 'attempts')::integer = 2 and (q ->> 'students')::integer = 2 and (q ->> 'calibrating')::boolean
  and q -> 'average' = 'null'::jsonb and q ->> 'scope' = 'block' and q -> 'lesson_title' = 'null'::jsonb
  and q ->> 'block_title' = 'IQ Epitelio',
  'R2. Q2 debía estar calibrando y sin promedio, ' || q::text) from (select pg_temp.quiz(r, 'Q2') as q from iq_r2) x;
select pg_temp.expect(
  (q ->> 'attempts')::integer = 0 and (q ->> 'students')::integer = 0 and (q ->> 'calibrating')::boolean
  and q -> 'average' = 'null'::jsonb and q ->> 'scope' = 'subject' and q ->> 'status' = 'hidden'
  and q -> 'block_title' = 'null'::jsonb,
  'R2. Q3 debía salir sin intentos, ' || q::text) from (select pg_temp.quiz(r, 'Q3') as q from iq_r2) x;
-- Ni el id ni el alias de ningún alumno, ni lo que contestaron
select pg_temp.expect(
  (select r::text from iq_r2) !~ ('SECRETA|IQ Alumno|IQ Dispositivo|user_id|alias|' || pg_temp.id('u1')::text || '|'
    || pg_temp.id('u2')::text || '|' || pg_temp.id('u3')::text || '|' || pg_temp.id('u4')::text || '|'
    || pg_temp.id('u5')::text),
  'R2. Los resultados traen a un alumno o lo que contestó');
-- Pedir el curso propio da lo mismo que no pedir ninguno
select pg_temp.expect(public.instr_quiz_results(pg_temp.id('S1')) = (select r from iq_r2),
  'R2. Con el curso propio debía dar lo mismo');
rollback to savepoint s;
-- El umbral cuenta alumnos distintos. Cinco intentos dentro de tiempo de solo dos alumnos siguen calibrando, en la
-- lista y en el detalle, para que el instructor no lea lo de uno solo
savepoint s;
select pg_temp.attempt('u1', 'Q2', 50, '[]'::jsonb) from generate_series(1, 4);
select pg_temp.as_user('in1');
select pg_temp.expect((q ->> 'calibrating')::boolean and (q ->> 'attempts')::integer = 6 and q -> 'average' = 'null'::jsonb,
  'R2. Seis intentos de dos alumnos debían seguir calibrando, ' || q::text)
  from (select pg_temp.quiz(public.instr_quiz_results(), 'Q2') as q) x;
select pg_temp.expect((r ->> 'calibrating')::boolean and r -> 'questions' = '[]'::jsonb,
  'R3. Seis intentos de dos alumnos no debían dar preguntas, ' || r::text)
  from (select public.instr_quiz_result(pg_temp.id('Q2')) as r) x;
rollback to savepoint s;
-- Con el quinto alumno dentro de tiempo, Q2 deja de calibrar. Uno fuera de tiempo o del equipo no lo saca
savepoint s;
select pg_temp.attempt('u2', 'Q2', 50, '[]'::jsonb);
select pg_temp.attempt('u3', 'Q2', 50, '[]'::jsonb);
select pg_temp.attempt('u4', 'Q2', 0, '[]'::jsonb, true, false);
select pg_temp.attempt('in1', 'Q2', 100, '[]'::jsonb, false, true);
select pg_temp.as_user('in1');
select pg_temp.expect((q ->> 'calibrating')::boolean and (q ->> 'attempts')::integer = 5 and q -> 'average' = 'null'::jsonb,
  'R2. Con cuatro alumnos dentro de tiempo Q2 debía seguir calibrando, ' || q::text)
  from (select pg_temp.quiz(public.instr_quiz_results(), 'Q2') as q) x;
reset role;
select pg_temp.attempt('u4', 'Q2', 50, '[]'::jsonb);
select pg_temp.as_user('in1');
select pg_temp.expect(not (q ->> 'calibrating')::boolean and (q ->> 'attempts')::integer = 6
  and (q ->> 'students')::integer = 5 and (q ->> 'average')::numeric = 50,
  'R2. Con cinco alumnos dentro de tiempo Q2 debía dar su promedio, ' || q::text)
  from (select pg_temp.quiz(public.instr_quiz_results(), 'Q2') as q) x;
rollback to savepoint s;
-- El otro instructor ve solo el suyo. El admin, sin cursos a su nombre, ninguno, y con un curso ajeno, los de ese curso
savepoint s;
select pg_temp.as_user('in2');
select pg_temp.expect(pg_temp.quiz_ids(public.instr_quiz_results()) = array[pg_temp.id('Q9')::text]
  and (pg_temp.quiz(public.instr_quiz_results(), 'Q9') ->> 'average')::numeric = 80,
  'R2. El otro instructor debía ver solo su cuestionario');
select pg_temp.as_user('adm');
select pg_temp.expect(public.instr_quiz_results() -> 'quizzes' = '[]'::jsonb
  and pg_temp.quiz_ids(public.instr_quiz_results(pg_temp.id('S1')))
    = array[pg_temp.id('Q1')::text, pg_temp.id('Q2')::text, pg_temp.id('Q3')::text],
  'R2. El admin debía ver los de un curso cuando lo pide y ninguno a su nombre');
rollback to savepoint s;

-- ===================================================================== R3. Acierto por pregunta
savepoint s;
select pg_temp.as_user('in1');
create temp table iq_r3 on commit drop as select public.instr_quiz_result(pg_temp.id('Q1')) as r;
select pg_temp.expect(
  (select array_agg(k order by k) from iq_r3, jsonb_object_keys(r) k)
    = array['attempts', 'calibrating', 'min_attempts', 'questions']
  and (select (r ->> 'attempts')::integer from iq_r3) = 6 and not (select (r ->> 'calibrating')::boolean from iq_r3)
  and (select (r ->> 'min_attempts')::integer from iq_r3) = 5
  and (select jsonb_array_length(r -> 'questions') from iq_r3) = 4
  and (select bool_and((select array_agg(k order by k) from jsonb_object_keys(e) k)
      = array['correct_count', 'correct_pct', 'graded_count', 'id', 'kind', 'open', 'position', 'prompt',
        'unanswered_count'])
    from iq_r3, jsonb_array_elements(r -> 'questions') e),
  'R3. La forma de instr_quiz_result no es la esperada, ' || (select r::text from iq_r3));
-- La fácil 5 de 6. La difícil 2 de 6 con una sin contestar, que cuenta como fallada
select pg_temp.expect(
  (p ->> 'graded_count')::integer = 6 and (p ->> 'correct_count')::integer = 5 and (p ->> 'unanswered_count')::integer = 0
  and (p ->> 'correct_pct')::numeric = 83.3 and not (p ->> 'open')::boolean and p ->> 'prompt' = 'IQ Pregunta fácil',
  'R3. La pregunta fácil no quedó como se esperaba, ' || p::text) from (select pg_temp.question(r, 'P1a') as p from iq_r3) x;
select pg_temp.expect(
  (p ->> 'graded_count')::integer = 6 and (p ->> 'correct_count')::integer = 2 and (p ->> 'unanswered_count')::integer = 1
  and (p ->> 'correct_pct')::numeric = 33.3,
  'R3. La pregunta difícil no quedó como se esperaba, ' || p::text) from (select pg_temp.question(r, 'P1b') as p from iq_r3) x;
-- La abierta no se califica. La nueva tiene solo dos respuestas y todavía calibra
select pg_temp.expect(
  (p ->> 'open')::boolean and (p ->> 'graded_count')::integer = 0 and p -> 'correct_pct' = 'null'::jsonb,
  'R3. La pregunta abierta no debía llevar porcentaje, ' || p::text) from (select pg_temp.question(r, 'P1c') as p from iq_r3) x;
select pg_temp.expect(
  (p ->> 'graded_count')::integer = 2 and (p ->> 'correct_count')::integer = 1 and p -> 'correct_pct' = 'null'::jsonb,
  'R3. La pregunta nueva debía seguir calibrando, ' || p::text) from (select pg_temp.question(r, 'P1d') as p from iq_r3) x;
-- Sin la correcta, sin la explicación, sin lo que contestó nadie y sin alumnos. La pregunta quitada no sale
select pg_temp.expect(
  (select r::text from iq_r3) !~ ('SECRETA|"correct"|explanation|"options"|"answers"|IQ Alumno|user_id|'
    || pg_temp.id('P-quitada')::text || '|' || pg_temp.id('u1')::text || '|' || pg_temp.id('u4')::text),
  'R3. El detalle trae respuestas, la correcta, una pregunta quitada o a un alumno');
-- Calibrando no da ninguna pregunta
select pg_temp.expect(
  (r ->> 'calibrating')::boolean and (r ->> 'attempts')::integer = 2 and r -> 'questions' = '[]'::jsonb,
  'R3. Q2 debía estar calibrando y sin preguntas, ' || r::text)
  from (select public.instr_quiz_result(pg_temp.id('Q2')) as r) x;
rollback to savepoint s;

-- ===================================================================== R4. Quién no puede
savepoint s;
select pg_temp.as_user('in1');
select pg_temp.expect(
  pg_temp.hint(format($q$select public.instr_quiz_results(%L)$q$, pg_temp.id('S2'))) = 'not_found'
  and pg_temp.hint(format($q$select public.instr_quiz_results(%L)$q$, pg_temp.id('nada'))) = 'not_found'
  and pg_temp.hint(format($q$select public.instr_quiz_result(%L)$q$, pg_temp.id('Q9'))) = 'not_found'
  and pg_temp.hint(format($q$select public.instr_quiz_result(%L)$q$, pg_temp.id('nada'))) = 'not_found'
  and pg_temp.hint($q$select public.instr_quiz_result(null)$q$) = 'not_found',
  'R4. Lo ajeno y lo que no existe debían contestar igual, como no encontrado');
rollback to savepoint s;
savepoint s;
select pg_temp.as_user('u1');
select pg_temp.expect(
  pg_temp.state($q$select public.instr_quiz_results()$q$) = '42501'
  and pg_temp.state(format($q$select public.instr_quiz_result(%L)$q$, pg_temp.id('Q1'))) = '42501'
  and pg_temp.state($q$select * from public.instr_earnings_by_month(12)$q$) = '42501'
  and pg_temp.state(format($q$select public.instr_move_lesson(%L, %L)$q$, pg_temp.id('L2'), pg_temp.id('B2'))) = '42501',
  'R4. Un alumno usó el panel del instructor');
rollback to savepoint s;
savepoint s;
select pg_temp.as_no_session();
select pg_temp.expect(
  pg_temp.state($q$select public.instr_quiz_results()$q$) = '28000'
  and pg_temp.state(format($q$select public.instr_quiz_result(%L)$q$, pg_temp.id('Q1'))) = '28000'
  and pg_temp.state($q$select * from public.instr_earnings_by_month(12)$q$) = '28000'
  and pg_temp.state(format($q$select public.instr_move_lesson(%L, %L)$q$, pg_temp.id('L2'), pg_temp.id('B2'))) = '28000',
  'R4. Sin sesión se usó el panel del instructor');
rollback to savepoint s;
-- Una clase eliminada (archivada) se lleva sus cuestionarios de la lista y su detalle ya no contesta
savepoint s;
update public.lessons set status = 'archived' where id = pg_temp.id('L1');
select pg_temp.as_user('in1');
select pg_temp.expect(
  pg_temp.quiz_ids(public.instr_quiz_results()) = array[pg_temp.id('Q2')::text, pg_temp.id('Q3')::text]
  and pg_temp.hint(format($q$select public.instr_quiz_result(%L)$q$, pg_temp.id('Q1'))) = 'not_found',
  'R4. El cuestionario de una clase eliminada debía salir de los resultados');
rollback to savepoint s;

-- ===================================================================== E1. Lo que le toca de sus ventas
savepoint e;
-- Los términos de la regalía que hayan dejado otras pruebas se apartan solo dentro de esta transacción, para que el
-- primero que se guarde aquí valga para todas las ventas de la prueba. El guardia no deja quitarlos, así que se apaga
-- solo en este renglón. Todo se deshace al final
set local session_replication_role = replica;
delete from public.platform_royalty_terms;
set local session_replication_role = origin;
-- Los números de aquí son los de antes de quitar el IVA. Con la tasa en 0 (20270206000001_royalty_taxes.sql) tienen que
-- salir idénticos. La cuenta con IVA la revisa royalty_taxes_test.sql
set local session_replication_role = replica;
delete from public.platform_tax_terms;
set local session_replication_role = origin;
insert into public.platform_tax_terms (effective_from, iva_pct, isr_withholding_pct, iva_withholding_pct)
  values ('-infinity', 0, 0, 0);
insert into public.products (id, kind, lesson_id, block_id, subject_id, plan, access_months, visible) values
  (pg_temp.id('PL1'), 'lesson', pg_temp.id('L1'), null, null, null, 12, true),
  (pg_temp.id('PB2'), 'block', null, pg_temp.id('B2'), null, null, 12, true),
  (pg_temp.id('PB9'), 'block', null, pg_temp.id('B9'), null, null, 12, true);
insert into public.product_prices (product_id, amount_mxn, billing) values
  (pg_temp.id('PL1'), 100.00, 'one_time'), (pg_temp.id('PB2'), 200.00, 'one_time'),
  (pg_temp.id('PB9'), 300.00, 'one_time');
insert into public.promoters (user_id, direct_pct, second_pct) values (pg_temp.id('pro'), 20, 10);
insert into public.user_attribution (user_id, source, inviter_id, root_promoter_id) values
  (pg_temp.id('u1'), 'link', pg_temp.id('pro'), pg_temp.id('pro'));
select pg_temp.as_user('adm');
select pg_temp.expect(public.admin_set_royalty('[{"label":"IQ Parte","pct":10}]'), 'E1. La regalía de prueba debía guardarse');
reset role;

-- El mes de las ventas de hoy y una fecha a mitad del mes anterior, en la hora de la plataforma
create temp table iq_when on commit drop as
  select w.tz, w.at, date_trunc('month', w.at at time zone w.tz)::date as this_month,
    (date_trunc('month', w.at at time zone w.tz) - interval '15 days') at time zone w.tz as before_at,
    date_trunc('month', date_trunc('month', w.at at time zone w.tz) - interval '15 days')::date as last_month
  from (select coalesce(public.commission_settings() ->> 'timezone', 'America/Mexico_City') as tz,
    now() - interval '1 second' as at) w;

grant select on iq_when to authenticated;
-- Este mes. u1 compra la clase de 100 por un promotor (20 de comisión), u2 la unidad de 200 y u3 la unidad de 200, que
-- se devuelve. El mes pasado u4 compró la clase de 100. Al otro instructor le compran su unidad de 300
create temp table iq_t (k text primary key, o uuid) on commit drop;
insert into iq_t select 'l1', pg_temp.pay('u1', 'PL1', 10000, (select at from iq_when), 'l1');
insert into iq_t select 'b2', pg_temp.pay('u2', 'PB2', 20000, (select at from iq_when), 'b2');
insert into iq_t select 'b2r', pg_temp.pay('u3', 'PB2', 20000, (select at from iq_when), 'b2r');
insert into iq_t select 'old', pg_temp.pay('u4', 'PL1', 10000, (select before_at from iq_when), 'old');
insert into iq_t select 'b9', pg_temp.pay('u5', 'PB9', 30000, (select at from iq_when), 'b9');
select public.reverse_course_order((select o from iq_t where k = 'b2r'), 'refund', 'evt_iq_refund', '{"id":"evt_iq_refund"}');

-- Cobró 500, se devolvieron 200, 20 de comisión y 10 por ciento de regalía sobre los 280 que quedan. Le tocan 252
select pg_temp.expect(
  (m ->> 'orders')::integer = 3 and (m ->> 'gross_mxn')::numeric = 500 and (m ->> 'refunded_mxn')::numeric = 200
  and (m ->> 'commission_mxn')::numeric = 20 and (m ->> 'royalty_mxn')::numeric = 28
  and (m ->> 'balance_mxn')::numeric = 252,
  'E1. El mes de hoy no quedó como se esperaba, ' || coalesce(m::text, 'sin renglón'))
  from (select pg_temp.earned('in1', (select this_month from iq_when)) as m) x;
-- El mes pasado. 100 cobrados, 10 de regalía y le tocan 90
select pg_temp.expect(
  (m ->> 'orders')::integer = 1 and (m ->> 'gross_mxn')::numeric = 100 and (m ->> 'refunded_mxn')::numeric = 0
  and (m ->> 'commission_mxn')::numeric = 0 and (m ->> 'royalty_mxn')::numeric = 10
  and (m ->> 'balance_mxn')::numeric = 90,
  'E1. El mes pasado no quedó como se esperaba, ' || coalesce(m::text, 'sin renglón'))
  from (select pg_temp.earned('in1', (select last_month from iq_when)) as m) x;
-- Solo los meses con ventas, del más reciente al más viejo. Con un mes pedido no sale el pasado
select pg_temp.as_user('in1');
select pg_temp.expect(
  (select array_agg(x.month order by x.n) from public.instr_earnings_by_month(12) with ordinality x(month, o, g, r, c, y, b, n))
    = (select array[this_month, last_month] from iq_when)
  and (select count(*) from public.instr_earnings_by_month(1) x where x.month = (select last_month from iq_when)) = 0
  and (select count(*) from public.instr_earnings_by_month(null)) = 2
  and (select count(*) from public.instr_earnings_by_month(500)) = 2,
  'E1. Debían salir solo los dos meses con ventas, el más reciente primero');
reset role;
-- Es la misma cuenta que ve el admin. En cinco días solo entran las ventas de hoy
select pg_temp.as_user('adm');
select pg_temp.expect(
  (select a.balance_mxn = 252 and a.royalty_mxn = 28 from public.admin_sales_by_instructor('5D') a
    where a.instructor_id = pg_temp.id('in1')),
  'E1. Lo que le toca al instructor debía coincidir con la tabla del admin');
-- El admin no tiene cursos a su nombre, así que no le sale nada
select pg_temp.expect((select count(*) from public.instr_earnings_by_month(12)) = 0, 'E1. El admin no debía ver ventas a su nombre');
reset role;
-- Cada instructor ve solo lo suyo
select pg_temp.expect(
  (m ->> 'orders')::integer = 1 and (m ->> 'gross_mxn')::numeric = 300 and (m ->> 'royalty_mxn')::numeric = 30
  and (m ->> 'balance_mxn')::numeric = 270,
  'E1. El otro instructor debía ver solo su venta, ' || coalesce(m::text, 'sin renglón'))
  from (select pg_temp.earned('in2', (select this_month from iq_when)) as m) x;
select pg_temp.expect(pg_temp.earned('in2', (select last_month from iq_when)) is null,
  'E1. El otro instructor vio el mes pasado del primero');
rollback to savepoint e;

-- ===================================================================== M1. Mover una clase a otra unidad
-- Un borrador pasa a otra unidad del mismo curso y queda al final
savepoint s;
select pg_temp.as_user('in1');
select public.instr_move_lesson(pg_temp.id('L2'), pg_temp.id('B2'));
reset role;
select pg_temp.expect(
  (select block_id = pg_temp.id('B2') and position = 2 and status = 'draft' from public.lessons where id = pg_temp.id('L2'))
  and (select count(*) = 2 from public.lessons where block_id = pg_temp.id('B1')),
  'M1. La clase en borrador debía quedar al final de la otra unidad');
rollback to savepoint s;
-- Una pendiente de aprobación también, y a una unidad vacía queda en la primera posición
savepoint s;
select pg_temp.as_user('in1');
select public.instr_move_lesson(pg_temp.id('L3'), pg_temp.id('B3'));
reset role;
select pg_temp.expect(
  (select block_id = pg_temp.id('B3') and position = 0 and status = 'pending' from public.lessons where id = pg_temp.id('L3')),
  'M1. La clase pendiente debía quedar primera en la unidad vacía');
rollback to savepoint s;
-- Lo publicado no lo mueve el instructor. Tampoco a la misma unidad, a otro curso, ni lo ajeno
savepoint s;
select pg_temp.as_user('in1');
select pg_temp.expect(
  pg_temp.hint(format($q$select public.instr_move_lesson(%L, %L)$q$, pg_temp.id('L1'), pg_temp.id('B2'))) = 'published_move'
  and pg_temp.hint(format($q$select public.instr_move_lesson(%L, %L)$q$, pg_temp.id('L2'), pg_temp.id('B1'))) = 'same_block'
  and pg_temp.hint(format($q$select public.instr_move_lesson(%L, %L)$q$, pg_temp.id('L2'), pg_temp.id('B9'))) = 'not_found'
  and pg_temp.hint(format($q$select public.instr_move_lesson(%L, %L)$q$, pg_temp.id('L9'), pg_temp.id('B1'))) = 'not_found'
  and pg_temp.hint(format($q$select public.instr_move_lesson(%L, %L)$q$, pg_temp.id('nada'), pg_temp.id('B1'))) = 'not_found'
  and pg_temp.hint(format($q$select public.instr_move_lesson(%L, null)$q$, pg_temp.id('L2'))) = 'invalid'
  and pg_temp.hint(format($q$select public.instr_move_lesson(null, %L)$q$, pg_temp.id('B2'))) = 'invalid',
  'M1. Un movimiento que no se puede no contestó con su aviso');
select pg_temp.as_user('in2');
select pg_temp.expect(
  pg_temp.hint(format($q$select public.instr_move_lesson(%L, %L)$q$, pg_temp.id('L2'), pg_temp.id('B2'))) = 'not_found',
  'M1. El otro instructor movió una clase ajena');
reset role;
select pg_temp.expect(
  (select count(*) = 3 from public.lessons where block_id = pg_temp.id('B1'))
  and (select count(*) = 1 from public.lessons where block_id = pg_temp.id('B2'))
  and (select count(*) = 1 from public.lessons where block_id = pg_temp.id('B9')),
  'M1. Un rechazo movió una clase');
rollback to savepoint s;
-- El admin sí mueve una publicada, y queda en la bitácora porque el curso no es suyo. A otro curso tampoco él
savepoint s;
select pg_temp.as_user('adm');
select pg_temp.expect(
  pg_temp.hint(format($q$select public.instr_move_lesson(%L, %L)$q$, pg_temp.id('L1'), pg_temp.id('B9'))) = 'other_subject',
  'M1. Una clase no debía pasar a una unidad de otro curso');
select public.instr_move_lesson(pg_temp.id('L1'), pg_temp.id('B2'));
reset role;
select pg_temp.expect(
  (select block_id = pg_temp.id('B2') and position = 2 and status = 'published' from public.lessons where id = pg_temp.id('L1'))
  and (select count(*) = 1 from public.admin_course_actions a
    where a.actor_id = pg_temp.id('adm') and a.action = 'instructor_panel_write'
      and a.detail ->> 'what' = 'move_lesson' and a.detail ->> 'target' = pg_temp.id('L1')::text)
  -- Su cuestionario va con ella
  and (select lesson_id = pg_temp.id('L1') from public.quizzes where id = pg_temp.id('Q1')),
  'M1. El admin debía mover la clase publicada y dejar su renglón en la bitácora');
rollback to savepoint s;
-- Una clase eliminada no se mueve
savepoint s;
update public.lessons set status = 'archived' where id = pg_temp.id('L2');
select pg_temp.as_user('in1');
select pg_temp.expect(
  pg_temp.hint(format($q$select public.instr_move_lesson(%L, %L)$q$, pg_temp.id('L2'), pg_temp.id('B2'))) = 'not_found',
  'M1. Se movió una clase eliminada');
rollback to savepoint s;

-- ===================================================================== M2. Ordenar con saltos
-- instr_reorder recibe el orden completo, así que la última clase pasa a ser la primera en una sola llamada
savepoint s;
select pg_temp.as_user('in1');
select public.instr_reorder('lesson', pg_temp.id('B1'), array[pg_temp.id('L3'), pg_temp.id('L1'), pg_temp.id('L2')]);
reset role;
select pg_temp.expect(
  (select array_agg(l.id order by l.position) from public.lessons l where l.block_id = pg_temp.id('B1'))
    = array[pg_temp.id('L3'), pg_temp.id('L1'), pg_temp.id('L2')],
  'M2. El orden con un salto de dos posiciones no quedó guardado');
rollback to savepoint s;

-- ===================================================================== Z1. Nada se escribió
-- Las lecturas de arriba no dejaron intentos. Quedan los quince de la preparación
select pg_temp.expect(
  (select count(*) from public.quiz_attempts
    where quiz_id in (pg_temp.id('Q1'), pg_temp.id('Q2'), pg_temp.id('Q3'), pg_temp.id('Q4'), pg_temp.id('Q9'))) = 15,
  'Z1. Las funciones del panel no debían escribir intentos');

rollback;

\echo 'TODAS LAS PRUEBAS DE LOS RESULTADOS DEL INSTRUCTOR PASARON'
