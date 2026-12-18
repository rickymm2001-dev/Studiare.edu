-- Pruebas del historial de cuestionarios del alumno (migración 20270121000002_my_quiz_attempts.sql). Usa usuarios,
-- catálogo y cuestionarios propios (prefijo mq). Los intentos solo se agregan, así que todo va en una transacción que
-- se deshace entera, y cada caso en un punto de guardado que también regresa el rol
--   P1  permisos y forma de las dos funciones (solo sesiones, security definer, search_path fijo y stable)
--   O1  quiz_overview trae el cuestionario, el curso y los intentos propios, el más reciente primero, sin respuestas
--   O2  cada quien ve solo sus intentos, también el instructor dueño
--   O3  sin acceso, con el acceso vencido, en borrador, inexistente o sin id contesta no_access
--   O4  otro dispositivo contesta device y sin sesión lanza 42501
--   O5  con tiempo límite no abre ningún inicio ni cierra uno vencido. Solo dice el que ya está abierto y lo que le queda
--   O6  el curso de un cuestionario de materia sale de la clase desde la que se abrió, y uno escondido ya no se abre
--   G1  my_quiz_grades lista lo que el alumno puede abrir en el curso, en orden, con su mejor y su último resultado
--   G2  quien ya no tiene acceso ve solo lo que contestó, con can_open falso y sin respuestas
--   G3  sin acceso y sin intentos la lista sale vacía. Un curso en borrador o inexistente contesta no_access
--   G4  el instructor dueño ve también el borrador y solo sus propios intentos
--   G5  otro dispositivo y sin sesión
--   Z1  ninguna de las dos escribe intentos ni inicios
-- Cada bloque falla con un error si algo no cumple
\set ON_ERROR_STOP on

create or replace function pg_temp.id(k text) returns uuid language sql immutable as $$
  select md5('mq:' || k)::uuid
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

-- Los títulos de la lista de Mis calificaciones en el orden en que salen
create or replace function pg_temp.titles(r jsonb) returns text[] language sql as $$
  select coalesce(array_agg(i.v ->> 'title' order by i.n), array[]::text[])
  from jsonb_array_elements(coalesce(r -> 'quizzes', '[]'::jsonb)) with ordinality as i(v, n)
$$;

-- El renglón de un cuestionario en la lista de Mis calificaciones
create or replace function pg_temp.grade(r jsonb, qk text) returns jsonb language sql as $$
  select e from jsonb_array_elements(coalesce(r -> 'quizzes', '[]'::jsonb)) e where e ->> 'id' = pg_temp.id(qk)::text
$$;

-- Deja un intento enviado hace p_ago, con lo que contestó marcado para ver que nunca sale
create or replace function pg_temp.attempt(
  uk text, qk text, p_score numeric, p_ago interval, p_late boolean default false, p_staff boolean default false
) returns void language sql as $$
  insert into public.quiz_attempts (quiz_id, user_id, staff, submitted_at, late, answers, results,
      correct_count, graded_count, open_count, score)
    values (pg_temp.id(qk), pg_temp.id(uk), p_staff, now() - p_ago, p_late,
      jsonb_build_object(pg_temp.id('P-' || qk)::text, 'RESPUESTA-SECRETA'),
      jsonb_build_array(jsonb_build_object('question_id', pg_temp.id('P-' || qk), 'status', 'incorrect')),
      round(p_score / 10)::integer, 10, 0, p_score)
$$;

begin;

-- ===================================================================== Preparación, como dueño de la base
insert into auth.users (id, email, raw_user_meta_data) values
  (pg_temp.id('adm'), 'mq-admin@x.mx', '{"alias":"MQ Admin"}'),
  (pg_temp.id('in1'), 'mq-instructor@x.mx', '{"alias":"MQ Instructor"}'),
  (pg_temp.id('u1'), 'mq-sin-acceso@x.mx', '{"alias":"MQ Sin acceso"}'),
  (pg_temp.id('u2'), 'mq-materia@x.mx', '{"alias":"MQ Materia"}'),
  (pg_temp.id('u3'), 'mq-vencido@x.mx', '{"alias":"MQ Vencido"}'),
  (pg_temp.id('u5'), 'mq-dispositivo@x.mx', '{"alias":"MQ Dispositivo"}');
update public.user_roles set role = 'admin' where user_id = pg_temp.id('adm');
update public.user_roles set role = 'instructor' where user_id = pg_temp.id('in1');

-- S1 de in1 con el curso B1 (clases 1 y 2), el curso B2 (clase 3) y el curso B3 en borrador (clase 4). S2 con una clase
insert into public.subjects (id, slug, title, instructor_id, status, position) values
  (pg_temp.id('S1'), 'mq-histologia', 'MQ Histología', pg_temp.id('in1'), 'published', 1),
  (pg_temp.id('S2'), 'mq-embriologia', 'MQ Embriología', pg_temp.id('in1'), 'published', 2);
insert into public.blocks (id, subject_id, slug, title, status, position) values
  (pg_temp.id('B1'), pg_temp.id('S1'), 'mq-epitelio', 'MQ Epitelio', 'published', 1),
  (pg_temp.id('B2'), pg_temp.id('S1'), 'mq-conectivo', 'MQ Conectivo', 'published', 2),
  (pg_temp.id('B3'), pg_temp.id('S1'), 'mq-borrador', 'MQ Curso en borrador', 'draft', 3),
  (pg_temp.id('B4'), pg_temp.id('S2'), 'mq-gastrula', 'MQ Gástrula', 'published', 1);
insert into public.lessons (id, block_id, title, status, position, is_free_sample) values
  (pg_temp.id('L1'), pg_temp.id('B1'), 'MQ Clase uno', 'published', 1, false),
  (pg_temp.id('L2'), pg_temp.id('B1'), 'MQ Clase dos', 'published', 2, false),
  (pg_temp.id('L3'), pg_temp.id('B2'), 'MQ Clase tres', 'published', 1, false),
  (pg_temp.id('L4'), pg_temp.id('B3'), 'MQ Clase en borrador', 'draft', 1, false),
  (pg_temp.id('L5'), pg_temp.id('B4'), 'MQ Clase de otra materia', 'published', 1, false);

-- Accesos. u2 y u5 la materia 1. u3 la tuvo y se le venció. u1 nada
select public.grant_access(pg_temp.id('u2'), 'subject', pg_temp.id('S1'), '2026-01-01 00:00:00+00', '2030-06-01 00:00:00+00', 'migration');
select public.grant_access(pg_temp.id('u5'), 'subject', pg_temp.id('S1'), '2026-01-01 00:00:00+00', '2030-06-01 00:00:00+00', 'migration');
select public.grant_access(pg_temp.id('u3'), 'subject', pg_temp.id('S1'), now() - interval '400 days',
  now() - interval '35 days', 'migration');
insert into public.device_sessions (user_id, device_id, label, session_id)
  values (pg_temp.id('u5'), 'mq-dev', 'Chrome en Windows', 'ses-real');

-- Cuestionarios. Q1 de la clase 1. Q2 de la clase 2 con dos minutos. Q3 del curso 1. Q4 de la materia. Q5 de la clase 1
-- en borrador. Q6 de la clase 3, que es de otro curso. Q7 escondido de la clase 1
insert into public.quizzes (id, lesson_id, block_id, subject_id, title, status, time_limit_seconds, position) values
  (pg_temp.id('Q1'), pg_temp.id('L1'), null, null, 'MQ Quiz uno', 'published', null, 1),
  (pg_temp.id('Q2'), pg_temp.id('L2'), null, null, 'MQ Quiz con tiempo', 'published', 120, 1),
  (pg_temp.id('Q3'), null, pg_temp.id('B1'), null, 'MQ Quiz del curso', 'published', null, 1),
  (pg_temp.id('Q4'), null, null, pg_temp.id('S1'), 'MQ Quiz de la materia', 'published', null, 1),
  (pg_temp.id('Q5'), pg_temp.id('L1'), null, null, 'MQ Quiz en borrador', 'draft', null, 5),
  (pg_temp.id('Q6'), pg_temp.id('L3'), null, null, 'MQ Quiz de otro curso', 'published', null, 1),
  (pg_temp.id('Q7'), pg_temp.id('L1'), null, null, 'MQ Quiz escondido', 'hidden', null, 3);
insert into public.quiz_questions (id, quiz_id, position, kind, prompt, options, correct, explanation)
  select pg_temp.id('P-Q' || n), pg_temp.id('Q' || n), 1, 'single', 'MQ Pregunta ' || n,
    '[{"id":"a","text":"Uno"},{"id":"b","text":"Dos"}]', '["b"]', 'EXPLICACION-SECRETA-' || n
  from generate_series(1, 7) as n;

-- Intentos. u2 tres en Q1 (40, 90 y 70, el último es el de 70) y uno en Q6. u3 uno en Q1, de cuando tenía acceso. El
-- instructor uno en Q1, marcado como del equipo
select pg_temp.attempt('u2', 'Q1', 40, interval '3 days');
select pg_temp.attempt('u2', 'Q1', 90, interval '2 days');
select pg_temp.attempt('u2', 'Q1', 70, interval '1 day');
select pg_temp.attempt('u2', 'Q6', 60, interval '5 days');
select pg_temp.attempt('u3', 'Q1', 55, interval '60 days');
select pg_temp.attempt('in1', 'Q1', 100, interval '4 days', false, true);

-- ===================================================================== P1. Permisos y forma
select pg_temp.expect(
  not has_function_privilege('anon', 'public.quiz_overview(uuid, uuid)', 'execute')
  and not has_function_privilege('anon', 'public.my_quiz_grades(uuid)', 'execute')
  and not has_function_privilege('service_role', 'public.quiz_overview(uuid, uuid)', 'execute')
  and not has_function_privilege('service_role', 'public.my_quiz_grades(uuid)', 'execute')
  and has_function_privilege('authenticated', 'public.quiz_overview(uuid, uuid)', 'execute')
  and has_function_privilege('authenticated', 'public.my_quiz_grades(uuid)', 'execute'),
  'P1. Los permisos de las funciones del historial no son los esperados');
do $$
declare
  r record;
  n integer := 0;
begin
  for r in
    select p.oid::regprocedure::text as f, p.proacl, p.prosecdef, p.provolatile,
      exists (select 1 from unnest(p.proconfig) c where c like 'search_path=%') as pinned
    from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
    where ns.nspname = 'public' and p.proname in ('quiz_overview', 'my_quiz_grades')
  loop
    n := n + 1;
    if r.proacl is null or exists (select 1 from aclexplode(r.proacl) a where a.grantee = 0) then
      raise exception 'FALLA P1. public puede ejecutar %', r.f;
    end if;
    if not r.pinned then raise exception 'FALLA P1. % no tiene el search_path fijo', r.f; end if;
    if not r.prosecdef then raise exception 'FALLA P1. % debía ser security definer', r.f; end if;
    if r.provolatile <> 's' then raise exception 'FALLA P1. % debía ser stable, porque solo lee', r.f; end if;
  end loop;
  if n <> 2 then raise exception 'FALLA P1. Se esperaban 2 funciones y hay %', n; end if;
end $$;

-- ===================================================================== O1. Lo que trae quiz_overview
savepoint s;
select pg_temp.as_user('u2');
create temp table mq_o1 on commit drop as select public.quiz_overview(pg_temp.id('Q1')) as r;
select pg_temp.expect(
  (select array_agg(k order by k) from mq_o1, jsonb_object_keys(r) k)
    = array['attempt_count', 'attempts', 'best_score', 'course', 'ok', 'open', 'quiz']
  and (select array_agg(k order by k) from mq_o1, jsonb_object_keys(r -> 'quiz') k)
    = array['id', 'question_count', 'time_limit_seconds', 'title']
  and (select r -> 'quiz' ->> 'title' from mq_o1) = 'MQ Quiz uno'
  and (select (r -> 'quiz' ->> 'question_count')::integer from mq_o1) = 1
  and (select r -> 'quiz' -> 'time_limit_seconds' from mq_o1) = 'null'::jsonb
  and (select r -> 'open' from mq_o1) = 'null'::jsonb
  and (select r -> 'course' from mq_o1) = jsonb_build_object('id', pg_temp.id('B1'), 'title', 'MQ Epitelio'),
  'O1. quiz_overview debía traer el cuestionario, su curso y ningún inicio abierto');
select pg_temp.expect(
  (select (r ->> 'attempt_count')::integer from mq_o1) = 3
  and (select (r ->> 'best_score')::numeric from mq_o1) = 90
  and (select array_agg((e ->> 'score')::numeric order by n) from mq_o1,
    jsonb_array_elements(r -> 'attempts') with ordinality as t(e, n)) = array[70, 90, 40]::numeric[]
  and (select bool_and((select array_agg(k order by k) from jsonb_object_keys(e) k)
      = array['correct_count', 'graded_count', 'id', 'late', 'open_count', 'score', 'submitted_at'])
    from mq_o1, jsonb_array_elements(r -> 'attempts') e),
  'O1. Los intentos debían salir del más reciente al más viejo, con solo fecha, calificación y conteos');
select pg_temp.expect(
  (select r::text from mq_o1) !~ 'SECRETA|"answers"|"results"|"correct"|explanation|"status"',
  'O1. quiz_overview trajo respuestas, la correcta o la explicación');
rollback to savepoint s;

-- ===================================================================== O2. Solo los propios
savepoint s;
select pg_temp.as_user('in1');
create temp table mq_o2 on commit drop as select public.quiz_overview(pg_temp.id('Q1')) as r;
select pg_temp.expect(
  (select (r ->> 'attempt_count')::integer from mq_o2) = 1
  and (select (r ->> 'best_score')::numeric from mq_o2) = 100
  and (select jsonb_array_length(r -> 'attempts') from mq_o2) = 1,
  'O2. El instructor dueño debía ver solo su propio intento en la pantalla de inicio');
rollback to savepoint s;
savepoint s;
select pg_temp.as_user('u5', 'ses-real');
select pg_temp.expect(
  public.quiz_overview(pg_temp.id('Q1')) -> 'attempts' = '[]'::jsonb
  and (public.quiz_overview(pg_temp.id('Q1')) ->> 'attempt_count')::integer = 0
  and public.quiz_overview(pg_temp.id('Q1')) -> 'best_score' = 'null'::jsonb,
  'O2. Un alumno sin intentos no debía ver los de otros');
rollback to savepoint s;

-- ===================================================================== O3. Sin acceso
savepoint s;
select pg_temp.as_user('u1');
select pg_temp.expect(
  public.quiz_overview(pg_temp.id('Q1')) = '{"ok": false, "reason": "no_access"}'::jsonb
  and public.quiz_overview(pg_temp.id('no-existe')) = '{"ok": false, "reason": "no_access"}'::jsonb
  and public.quiz_overview(null) = '{"ok": false, "reason": "no_access"}'::jsonb,
  'O3. Sin acceso, con un id que no existe o sin id debía contestar no_access');
rollback to savepoint s;
savepoint s;
select pg_temp.as_user('u3');
select pg_temp.expect(public.quiz_overview(pg_temp.id('Q1')) = '{"ok": false, "reason": "no_access"}'::jsonb,
  'O3. Con el acceso vencido la pantalla de inicio no debía dar el historial');
rollback to savepoint s;
savepoint s;
select pg_temp.as_user('u2');
select pg_temp.expect(public.quiz_overview(pg_temp.id('Q5')) = '{"ok": false, "reason": "no_access"}'::jsonb,
  'O3. Un cuestionario en borrador no debía abrirse para un alumno');
rollback to savepoint s;

-- ===================================================================== O4. Dispositivo y sesión
savepoint s;
select pg_temp.as_user('u5', 'ses-otra');
select pg_temp.expect(public.quiz_overview(pg_temp.id('Q1')) = '{"ok": false, "reason": "device"}'::jsonb,
  'O4. Desde otro dispositivo debía contestar device');
rollback to savepoint s;
savepoint s;
select pg_temp.as_no_session();
select pg_temp.expect(
  pg_temp.state($q$select public.quiz_overview(pg_temp.id('Q1'))$q$) = '42501'
  and pg_temp.state($q$select public.my_quiz_grades(pg_temp.id('B1'))$q$) = '42501',
  'O4. Sin sesión las dos funciones debían lanzar 42501');
rollback to savepoint s;

-- ===================================================================== O5. Con tiempo límite no abre nada
-- Ver la pantalla de inicio no arranca el reloj. Empezar (quiz_for_attempt) sí, y entonces el inicio abierto se ve
savepoint s;
select pg_temp.as_user('u2');
create temp table mq_t0 on commit drop as select public.quiz_overview(pg_temp.id('Q2')) as r;
create temp table mq_t1 on commit drop as select public.quiz_for_attempt(pg_temp.id('Q2')) as r;
create temp table mq_t2 on commit drop as select public.quiz_overview(pg_temp.id('Q2')) as r;
reset role;
select pg_temp.expect(
  (select r -> 'open' from mq_t0) = 'null'::jsonb
  and (select (r -> 'quiz' ->> 'time_limit_seconds')::integer from mq_t0) = 120,
  'O5. Antes de empezar no debía haber inicio abierto');
select pg_temp.expect(
  (select r -> 'open' ->> 'attempt_id' from mq_t2) = (select r ->> 'attempt_id' from mq_t1)
  and (select (r -> 'open' ->> 'seconds_left')::integer from mq_t2) between 118 and 120
  and (select array_agg(k order by k) from mq_t2, jsonb_object_keys(r -> 'open') k) = array['attempt_id', 'seconds_left']
  and (select count(*) from public.quiz_attempt_starts
    where quiz_id = pg_temp.id('Q2') and user_id = pg_temp.id('u2')) = 1,
  'O5. Después de empezar, la pantalla de inicio debía decir el inicio abierto, sin abrir otro');
rollback to savepoint s;
-- Un inicio de hace 100 segundos tiene 20 por delante. Dentro de la gracia sigue abierto con cero
savepoint s;
insert into public.quiz_attempt_starts (id, quiz_id, user_id, started_at)
  values (pg_temp.id('start-100'), pg_temp.id('Q2'), pg_temp.id('u2'), now() - interval '100 seconds');
select pg_temp.as_user('u2');
select pg_temp.expect(
  public.quiz_overview(pg_temp.id('Q2')) -> 'open'
    = jsonb_build_object('attempt_id', pg_temp.id('start-100'), 'seconds_left', 20),
  'O5. Un inicio de hace 100 segundos debía tener 20 por delante');
rollback to savepoint s;
savepoint s;
insert into public.quiz_attempt_starts (id, quiz_id, user_id, started_at)
  values (pg_temp.id('start-130'), pg_temp.id('Q2'), pg_temp.id('u2'), now() - interval '130 seconds');
select pg_temp.as_user('u2');
select pg_temp.expect(
  public.quiz_overview(pg_temp.id('Q2')) -> 'open'
    = jsonb_build_object('attempt_id', pg_temp.id('start-130'), 'seconds_left', 0),
  'O5. Dentro de la gracia el inicio debía seguir abierto, con cero segundos');
rollback to savepoint s;
-- Un inicio vencido no sale como abierto, y verlo no lo cierra. Eso lo hace quiz_for_attempt al empezar de nuevo
savepoint s;
insert into public.quiz_attempt_starts (id, quiz_id, user_id, started_at)
  values (pg_temp.id('start-viejo'), pg_temp.id('Q2'), pg_temp.id('u2'), now() - interval '10 minutes');
select pg_temp.as_user('u2');
create temp table mq_t3 on commit drop as select public.quiz_overview(pg_temp.id('Q2')) as r;
reset role;
select pg_temp.expect(
  (select r -> 'open' from mq_t3) = 'null'::jsonb
  and (select (r ->> 'attempt_count')::integer from mq_t3) = 0
  and not exists (select 1 from public.quiz_attempts where start_id = pg_temp.id('start-viejo'))
  and (select count(*) from public.quiz_attempt_starts
    where quiz_id = pg_temp.id('Q2') and user_id = pg_temp.id('u2')) = 1,
  'O5. Un inicio vencido no debía salir como abierto ni cerrarse por ver la pantalla de inicio');
rollback to savepoint s;
-- Un inicio ya enviado tampoco sale como abierto
savepoint s;
insert into public.quiz_attempt_starts (id, quiz_id, user_id, started_at)
  values (pg_temp.id('start-enviado'), pg_temp.id('Q2'), pg_temp.id('u2'), now() - interval '50 seconds');
insert into public.quiz_attempts (quiz_id, user_id, start_id, elapsed_seconds, correct_count, graded_count, score)
  values (pg_temp.id('Q2'), pg_temp.id('u2'), pg_temp.id('start-enviado'), 40, 1, 1, 100);
select pg_temp.as_user('u2');
select pg_temp.expect(
  public.quiz_overview(pg_temp.id('Q2')) -> 'open' = 'null'::jsonb
  and (public.quiz_overview(pg_temp.id('Q2')) ->> 'attempt_count')::integer = 1,
  'O5. Un inicio ya enviado no debía salir como abierto');
rollback to savepoint s;

-- ===================================================================== O6. El curso y lo escondido
savepoint s;
select pg_temp.as_user('u2');
select pg_temp.expect(
  public.quiz_overview(pg_temp.id('Q4')) -> 'course' = 'null'::jsonb
  and public.quiz_overview(pg_temp.id('Q4'), pg_temp.id('L3')) -> 'course'
    = jsonb_build_object('id', pg_temp.id('B2'), 'title', 'MQ Conectivo')
  and public.quiz_overview(pg_temp.id('Q4'), pg_temp.id('L5')) -> 'course' = 'null'::jsonb
  and public.quiz_overview(pg_temp.id('Q4'), pg_temp.id('L4')) -> 'course' = 'null'::jsonb
  and public.quiz_overview(pg_temp.id('Q3'), pg_temp.id('L3')) -> 'course'
    = jsonb_build_object('id', pg_temp.id('B1'), 'title', 'MQ Epitelio'),
  'O6. El curso de un cuestionario de materia debía salir de la clase desde la que se abrió, si es de esa materia y está a la vista');
-- Un cuestionario escondido ya no abre su pantalla de inicio a un alumno (20270122000001_instructor_fixes.sql)
select pg_temp.expect(
  public.quiz_overview(pg_temp.id('Q7')) = '{"ok": false, "reason": "no_access"}'::jsonb
  and not exists (select 1 from public.quizzes where id = pg_temp.id('Q7')),
  'O6. Un cuestionario escondido no debía abrir su pantalla de inicio a un alumno');
rollback to savepoint s;

-- ===================================================================== G1. Mis calificaciones de un curso
savepoint s;
select pg_temp.as_user('u2');
create temp table mq_g1 on commit drop as select public.my_quiz_grades(pg_temp.id('B1')) as r;
select pg_temp.expect(
  (select array_agg(k order by k) from mq_g1, jsonb_object_keys(r) k) = array['course', 'ok', 'quizzes']
  and (select r -> 'course' from mq_g1)
    = jsonb_build_object('id', pg_temp.id('B1'), 'title', 'MQ Epitelio', 'subject_title', 'MQ Histología'),
  'G1. my_quiz_grades debía traer el curso con su materia');
-- Primero los de clase en el orden de las clases, luego el del curso y al final el de la materia. Sin el borrador, sin
-- el de otro curso y sin el escondido, que u2 nunca contestó (20270122000001_instructor_fixes.sql)
select pg_temp.expect(
  (select pg_temp.titles(r) from mq_g1)
    = array['MQ Quiz uno', 'MQ Quiz con tiempo', 'MQ Quiz del curso', 'MQ Quiz de la materia'],
  'G1. La lista no salió como se esperaba. Salió ' || (select pg_temp.titles(r)::text from mq_g1));
select pg_temp.expect(
  (select (pg_temp.grade(r, 'Q1') ->> 'attempt_count')::integer = 3
    and (pg_temp.grade(r, 'Q1') ->> 'best_score')::numeric = 90
    and (pg_temp.grade(r, 'Q1') ->> 'last_score')::numeric = 70
    and (pg_temp.grade(r, 'Q1') ->> 'last_at')::timestamptz = now() - interval '1 day'
    and (pg_temp.grade(r, 'Q1') ->> 'can_open')::boolean
    and pg_temp.grade(r, 'Q1') ->> 'scope' = 'lesson'
    and pg_temp.grade(r, 'Q1') ->> 'lesson_title' = 'MQ Clase uno'
    and jsonb_array_length(pg_temp.grade(r, 'Q1') -> 'attempts') = 3
    and (pg_temp.grade(r, 'Q1') -> 'attempts' -> 0 ->> 'score')::numeric = 70
    from mq_g1),
  'G1. El cuestionario contestado debía traer sus intentos, su mejor y su último resultado');
select pg_temp.expect(
  (select (pg_temp.grade(r, 'Q2') ->> 'attempt_count')::integer = 0
    and pg_temp.grade(r, 'Q2') -> 'best_score' = 'null'::jsonb
    and pg_temp.grade(r, 'Q2') -> 'last_score' = 'null'::jsonb
    and pg_temp.grade(r, 'Q2') -> 'last_at' = 'null'::jsonb
    and pg_temp.grade(r, 'Q2') -> 'attempts' = '[]'::jsonb
    and (pg_temp.grade(r, 'Q2') ->> 'time_limit_seconds')::integer = 120
    and pg_temp.grade(r, 'Q3') ->> 'scope' = 'block'
    and pg_temp.grade(r, 'Q4') ->> 'scope' = 'subject'
    and pg_temp.grade(r, 'Q3') -> 'lesson_title' = 'null'::jsonb
    from mq_g1),
  'G1. Un cuestionario sin contestar debía salir en ceros, con su alcance');
select pg_temp.expect(
  (select bool_and((select array_agg(k order by k) from jsonb_object_keys(e) k)
      = array['attempt_count', 'attempts', 'best_score', 'can_open', 'id', 'last_at', 'last_score', 'lesson_id',
        'lesson_title', 'question_count', 'scope', 'time_limit_seconds', 'title'])
    from mq_g1, jsonb_array_elements(r -> 'quizzes') e)
  and (select r::text from mq_g1) !~ 'SECRETA|"answers"|"results"|"correct"|explanation|"status"',
  'G1. my_quiz_grades trajo campos de más, respuestas, la correcta o la explicación');
-- El otro curso de la misma materia trae su cuestionario y el de la materia, no los del curso 1
select pg_temp.expect(
  pg_temp.titles(public.my_quiz_grades(pg_temp.id('B2'))) = array['MQ Quiz de otro curso', 'MQ Quiz de la materia'],
  'G1. El curso 2 debía traer solo lo suyo y lo de la materia');
rollback to savepoint s;

-- ===================================================================== G2. Ya sin acceso
savepoint s;
select pg_temp.as_user('u3');
create temp table mq_g2 on commit drop as select public.my_quiz_grades(pg_temp.id('B1')) as r;
select pg_temp.expect(
  (select pg_temp.titles(r) from mq_g2) = array['MQ Quiz uno']
  and (select not (pg_temp.grade(r, 'Q1') ->> 'can_open')::boolean
    and (pg_temp.grade(r, 'Q1') ->> 'best_score')::numeric = 55
    and (pg_temp.grade(r, 'Q1') ->> 'attempt_count')::integer = 1 from mq_g2)
  and (select r::text from mq_g2) !~ 'SECRETA|"answers"|"results"|"correct"|explanation|"status"',
  'G2. Con el acceso vencido debía ver solo lo que contestó, sin poder abrirlo y sin respuestas');
rollback to savepoint s;

-- ===================================================================== G3. Sin nada que ver
savepoint s;
select pg_temp.as_user('u1');
select pg_temp.expect(
  public.my_quiz_grades(pg_temp.id('B1')) -> 'quizzes' = '[]'::jsonb
  and (public.my_quiz_grades(pg_temp.id('B1')) ->> 'ok')::boolean
  and public.my_quiz_grades(pg_temp.id('B3')) = '{"ok": false, "reason": "no_access"}'::jsonb
  and public.my_quiz_grades(pg_temp.id('no-existe')) = '{"ok": false, "reason": "no_access"}'::jsonb
  and public.my_quiz_grades(null) = '{"ok": false, "reason": "no_access"}'::jsonb,
  'G3. Sin acceso la lista sale vacía, y un curso en borrador o inexistente contesta no_access');
rollback to savepoint s;
savepoint s;
select pg_temp.as_user('u2');
select pg_temp.expect(public.my_quiz_grades(pg_temp.id('B3')) = '{"ok": false, "reason": "no_access"}'::jsonb,
  'G3. Un curso en borrador no se le nombra a un alumno con acceso a la materia');
rollback to savepoint s;

-- ===================================================================== G4. El instructor dueño
savepoint s;
select pg_temp.as_user('in1');
create temp table mq_g4 on commit drop as select public.my_quiz_grades(pg_temp.id('B1')) as r;
select pg_temp.expect(
  (select pg_temp.titles(r) from mq_g4)
    = array['MQ Quiz uno', 'MQ Quiz escondido', 'MQ Quiz en borrador', 'MQ Quiz con tiempo', 'MQ Quiz del curso',
      'MQ Quiz de la materia']
  and (select (pg_temp.grade(r, 'Q1') ->> 'attempt_count')::integer = 1
    and (pg_temp.grade(r, 'Q1') ->> 'best_score')::numeric = 100
    and (pg_temp.grade(r, 'Q5') ->> 'can_open')::boolean from mq_g4)
  and (public.my_quiz_grades(pg_temp.id('B3')) ->> 'ok')::boolean,
  'G4. El instructor dueño debía ver también el borrador y solo sus propios intentos. Salió '
    || (select pg_temp.titles(r)::text from mq_g4));
rollback to savepoint s;

-- ===================================================================== G5. Dispositivo
savepoint s;
select pg_temp.as_user('u5', 'ses-otra');
select pg_temp.expect(public.my_quiz_grades(pg_temp.id('B1')) = '{"ok": false, "reason": "device"}'::jsonb,
  'G5. Desde otro dispositivo debía contestar device');
rollback to savepoint s;
savepoint s;
select pg_temp.as_user('u5', 'ses-real');
select pg_temp.expect((public.my_quiz_grades(pg_temp.id('B1')) ->> 'ok')::boolean,
  'G5. Desde el dispositivo activo debía contestar');
rollback to savepoint s;

-- ===================================================================== Z1. Nada se escribió
-- Las lecturas de arriba no dejaron intentos ni inicios. Quedan los seis de la preparación
select pg_temp.expect(
  (select count(*) from public.quiz_attempts
    where user_id in (pg_temp.id('u1'), pg_temp.id('u2'), pg_temp.id('u3'), pg_temp.id('u5'), pg_temp.id('in1'))) = 6
  and (select count(*) from public.quiz_attempt_starts
    where user_id in (pg_temp.id('u1'), pg_temp.id('u2'), pg_temp.id('u3'), pg_temp.id('u5'), pg_temp.id('in1'))) = 0,
  'Z1. Las funciones del historial no debían escribir intentos ni inicios');

rollback;

\echo 'TODAS LAS PRUEBAS DEL HISTORIAL DE CUESTIONARIOS PASARON'
