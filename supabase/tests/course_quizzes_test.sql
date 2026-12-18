-- Pruebas de cuestionarios de C3 (migración 20261217000001_course_quizzes.sql). Corre sobre la misma base que las
-- demás, con usuarios, catálogo y cuestionarios propios (prefijo c3). Las pruebas anteriores dejan datos
-- comprometidos, así que cada aserción se limita a los ids de este archivo. Prueba por rol
--   Q1  permisos de tablas y funciones, RLS y que ninguna tabla guarda la correcta para un alumno
--   Q2  forma de las preguntas (checks) y question_count
--   Q3  quiz_for_attempt. Sin la correcta, sin acceso, dispositivo, alcance de clase, bloque y materia, muestra
--   Q4  submit_quiz_attempt. Los cuatro tipos, la abierta, el parcial, la forma de las respuestas y el tope
--   Q5  tiempo límite. Inicio, retomar, enviar una vez, fuera de tiempo
--   Q6  intentos. Solo se agregan, quién los lee
--   Q7  instructor ajeno y dueño, admin y anon
--   Q8  lesson_quizzes
-- Una consulta no ve lo que escribe una función volátil llamada en la misma sentencia, por eso cada llamada a
-- quiz_for_attempt o submit_quiz_attempt va en su propia sentencia y se lee después. Cada bloque falla con un
-- error si algo no cumple
\set ON_ERROR_STOP on

-- Los ids salen del nombre, así no hay que listarlos
create or replace function pg_temp.id(k text) returns uuid language sql immutable as $$
  select md5('c3:' || k)::uuid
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

create or replace function pg_temp.rows_changed(stmt text) returns integer language plpgsql as $$
declare n integer;
begin
  execute stmt;
  get diagnostics n = row_count;
  return n;
exception when others then
  return -1;
end $$;

-- Estado de una pregunta en la respuesta de submit_quiz_attempt
create or replace function pg_temp.status(r jsonb, qk text) returns text language sql as $$
  select e ->> 'status' from jsonb_array_elements(r -> 'results') e where e ->> 'question_id' = pg_temp.id(qk)::text
$$;
create or replace function pg_temp.shown(r jsonb, qk text) returns jsonb language sql as $$
  select e -> 'correct' from jsonb_array_elements(r -> 'results') e where e ->> 'question_id' = pg_temp.id(qk)::text
$$;

-- Los títulos de una lista de cuestionarios en el orden en que salen
create or replace function pg_temp.titles(r jsonb) returns text[] language sql as $$
  select coalesce(array_agg(i.v ->> 'title' order by i.n), array[]::text[])
  from jsonb_array_elements(coalesce(r -> 'items', '[]'::jsonb)) with ordinality as i(v, n)
$$;

-- Los cuestionarios de este archivo
create or replace function pg_temp.qids() returns uuid[] language sql as $$
  select array[pg_temp.id('Q1'), pg_temp.id('Q2'), pg_temp.id('Q3'), pg_temp.id('Q4'), pg_temp.id('Q5'),
    pg_temp.id('Q6'), pg_temp.id('Q7'), pg_temp.id('Q8'), pg_temp.id('Q9'), pg_temp.id('Q10')]
$$;

-- Todas las respuestas correctas de Q1
create or replace function pg_temp.good_q1() returns jsonb language sql as $$
  select jsonb_build_object(
    pg_temp.id('Qs')::text, 'b'::text,
    pg_temp.id('Qm')::text, '["c", "a"]'::jsonb,
    pg_temp.id('Qt')::text, 'true'::text,
    pg_temp.id('Qf')::text, '  NUCLEO '::text,
    pg_temp.id('Qo')::text, 'lo que quiera'::text)
$$;

-- ===================================================================== Preparación, como dueño de la base
insert into auth.users (id, email, raw_user_meta_data) values
  (pg_temp.id('adm'), 'c3-admin@x.mx', '{"alias":"C3 Admin"}'),
  (pg_temp.id('in1'), 'c3-instructor1@x.mx', '{"alias":"C3 Instructor 1"}'),
  (pg_temp.id('in2'), 'c3-instructor2@x.mx', '{"alias":"C3 Instructor 2"}'),
  (pg_temp.id('u1'), 'c3-sin-acceso@x.mx', '{"alias":"C3 Sin acceso"}'),
  (pg_temp.id('u2'), 'c3-materia@x.mx', '{"alias":"C3 Materia"}'),
  (pg_temp.id('u3'), 'c3-una-clase@x.mx', '{"alias":"C3 Una clase"}'),
  (pg_temp.id('u4'), 'c3-bloque@x.mx', '{"alias":"C3 Bloque"}'),
  (pg_temp.id('u5'), 'c3-dispositivo@x.mx', '{"alias":"C3 Dispositivo"}'),
  (pg_temp.id('u6'), 'c3-materia-dos@x.mx', '{"alias":"C3 Materia dos"}'),
  (pg_temp.id('u7'), 'c3-vencido@x.mx', '{"alias":"C3 Vencido"}');
update public.user_roles set role = 'admin' where user_id = pg_temp.id('adm');
update public.user_roles set role = 'instructor' where user_id in (pg_temp.id('in1'), pg_temp.id('in2'));

-- S1 de in1 con B1 (clases 1, 2 y la de muestra) y B2 (clase 3). S2 de in2 con una clase
insert into public.subjects (id, slug, title, instructor_id, status, position) values
  (pg_temp.id('S1'), 'c3-anatomia', 'C3 Anatomía', pg_temp.id('in1'), 'published', 1),
  (pg_temp.id('S2'), 'c3-bioquimica', 'C3 Bioquímica', pg_temp.id('in2'), 'published', 2);
insert into public.blocks (id, subject_id, slug, title, status, position) values
  (pg_temp.id('B1'), pg_temp.id('S1'), 'torax', 'Tórax', 'published', 1),
  (pg_temp.id('B2'), pg_temp.id('S1'), 'abdomen', 'Abdomen', 'published', 2),
  (pg_temp.id('B3'), pg_temp.id('S2'), 'lipidos', 'Lípidos', 'published', 1);
insert into public.lessons (id, block_id, title, status, position, is_free_sample) values
  (pg_temp.id('L1'), pg_temp.id('B1'), 'C3 Mediastino', 'published', 1, false),
  (pg_temp.id('L2'), pg_temp.id('B1'), 'C3 Faringe', 'published', 2, false),
  (pg_temp.id('L5'), pg_temp.id('B1'), 'C3 Muestra gratis', 'published', 3, true),
  (pg_temp.id('L3'), pg_temp.id('B2'), 'C3 Abdomen', 'published', 1, false),
  (pg_temp.id('L4'), pg_temp.id('B3'), 'C3 Beta oxidación', 'published', 1, false);

-- Accesos. u2 materia 1. u3 solo la clase 2. u4 solo el bloque 2. u5 materia 1 con un dispositivo registrado. u6
-- materia 1. u7 materia 1 vencida
select public.grant_access(pg_temp.id('u2'), 'subject', pg_temp.id('S1'), '2026-01-01 00:00:00+00', '2030-06-01 00:00:00+00', 'migration');
select public.grant_access(pg_temp.id('u3'), 'lesson', pg_temp.id('L2'), '2026-01-01 00:00:00+00', '2030-06-01 00:00:00+00', 'migration');
select public.grant_access(pg_temp.id('u4'), 'block', pg_temp.id('B2'), '2026-01-01 00:00:00+00', '2030-06-01 00:00:00+00', 'migration');
select public.grant_access(pg_temp.id('u5'), 'subject', pg_temp.id('S1'), '2026-01-01 00:00:00+00', '2030-06-01 00:00:00+00', 'migration');
select public.grant_access(pg_temp.id('u6'), 'subject', pg_temp.id('S1'), '2026-01-01 00:00:00+00', '2030-06-01 00:00:00+00', 'migration');
select public.grant_access(pg_temp.id('u7'), 'subject', pg_temp.id('S1'), now() - interval '400 days',
  now() - interval '35 days', 'migration');
insert into public.device_sessions (user_id, device_id, label, session_id)
  values (pg_temp.id('u5'), 'c3-dev', 'Chrome en Windows', 'ses-real');

-- Cuestionarios. Q1 de la clase 1 (cinco preguntas, sin tiempo). Q2 de la clase 1 en borrador. Q3 del bloque 1. Q4 de
-- la materia 1 con dos minutos. Q5 de la clase de otra materia. Q6 de la clase de muestra. Q7 escondido de la clase 1.
-- Q8 de la clase 3 con una sola pregunta abierta. Q9 de la clase 3 para el tope. Q10 de la clase 2
insert into public.quizzes (id, lesson_id, block_id, subject_id, title, status, time_limit_seconds, position) values
  (pg_temp.id('Q1'), pg_temp.id('L1'), null, null, 'C3 Quiz de mediastino', 'published', null, 1),
  (pg_temp.id('Q2'), pg_temp.id('L1'), null, null, 'C3 Quiz en borrador', 'draft', null, 5),
  (pg_temp.id('Q3'), null, pg_temp.id('B1'), null, 'C3 Quiz del bloque', 'published', null, 1),
  (pg_temp.id('Q4'), null, null, pg_temp.id('S1'), 'C3 Quiz de la materia', 'published', 120, 1),
  (pg_temp.id('Q5'), pg_temp.id('L4'), null, null, 'C3 Quiz de otra materia', 'published', null, 1),
  (pg_temp.id('Q6'), pg_temp.id('L5'), null, null, 'C3 Quiz de muestra', 'published', null, 1),
  (pg_temp.id('Q7'), pg_temp.id('L1'), null, null, 'C3 Quiz escondido', 'hidden', null, 3),
  (pg_temp.id('Q8'), pg_temp.id('L3'), null, null, 'C3 Quiz abierto', 'published', null, 1),
  (pg_temp.id('Q9'), pg_temp.id('L3'), null, null, 'C3 Quiz del tope', 'published', null, 2),
  (pg_temp.id('Q10'), pg_temp.id('L2'), null, null, 'C3 Quiz de faringe', 'published', null, 1);

insert into public.quiz_questions (id, quiz_id, position, kind, prompt, options, correct, explanation, bias_tags) values
  (pg_temp.id('Qs'), pg_temp.id('Q1'), 1, 'single', 'C3 Una correcta',
    '[{"id":"a","text":"Uno"},{"id":"b","text":"Dos"},{"id":"c","text":"Tres"}]', '["b"]',
    'EXPLICACION-SECRETA-S', '[{"tag":"anclaje","ai_generated":true}]'),
  (pg_temp.id('Qm'), pg_temp.id('Q1'), 2, 'multiple', 'C3 Varias correctas',
    '[{"id":"a","text":"Uno"},{"id":"b","text":"Dos"},{"id":"c","text":"Tres"},{"id":"d","text":"Cuatro"}]', '["a","c"]',
    'EXPLICACION-SECRETA-M', '[]'),
  (pg_temp.id('Qt'), pg_temp.id('Q1'), 3, 'true_false', 'C3 Verdadero o falso', '[]', '["true"]',
    'EXPLICACION-SECRETA-T', '[]'),
  (pg_temp.id('Qf'), pg_temp.id('Q1'), 4, 'fill_blank', 'C3 Completa', '[]', '["Núcleo", "nucleo celular"]',
    'EXPLICACION-SECRETA-F', '[]'),
  (pg_temp.id('Qo'), pg_temp.id('Q1'), 5, 'fill_blank', 'C3 Completa sin respuesta', '[]', null,
    'EXPLICACION-SECRETA-O', '[]');
-- Una pregunta de una correcta (la b) para cada uno de los demás cuestionarios, menos Q8, que solo tiene una abierta
insert into public.quiz_questions (id, quiz_id, position, kind, prompt, options, correct, explanation)
  select pg_temp.id('P' || n), pg_temp.id('Q' || n), 1, 'single', 'C3 Pregunta ' || n,
    '[{"id":"a","text":"Uno"},{"id":"b","text":"Dos"}]', '["b"]', 'EXPLICACION-SECRETA-' || n
  from unnest(array[2, 3, 4, 5, 6, 7, 9, 10]) as n;
insert into public.quiz_questions (id, quiz_id, position, kind, prompt, options, correct)
  values (pg_temp.id('P8'), pg_temp.id('Q8'), 1, 'fill_blank', 'C3 Solo abierta', '[]', null);

-- ===================================================================== Q1. Permisos
select pg_temp.expect(
  not has_function_privilege('anon', 'public.quiz_for_attempt(uuid)', 'execute')
  and not has_function_privilege('anon', 'public.submit_quiz_attempt(uuid, jsonb, uuid)', 'execute')
  and not has_function_privilege('anon', 'public.lesson_quizzes(uuid)', 'execute')
  and has_function_privilege('authenticated', 'public.quiz_for_attempt(uuid)', 'execute')
  and has_function_privilege('authenticated', 'public.submit_quiz_attempt(uuid, jsonb, uuid)', 'execute')
  and has_function_privilege('authenticated', 'public.lesson_quizzes(uuid)', 'execute')
  and not has_function_privilege('service_role', 'public.quiz_for_attempt(uuid)', 'execute')
  and not has_function_privilege('service_role', 'public.submit_quiz_attempt(uuid, jsonb, uuid)', 'execute')
  and not has_function_privilege('authenticated', 'public.quiz_user_can_take(uuid, uuid)', 'execute')
  and not has_function_privilege('anon', 'public.quiz_user_can_take(uuid, uuid)', 'execute')
  and not has_function_privilege('authenticated', 'public.quiz_questions_count_sync()', 'execute')
  and not has_function_privilege('authenticated', 'public.quizzes_guard()', 'execute')
  and not has_function_privilege('anon', 'public.can_manage_quiz(uuid)', 'execute'),
  'Q1. Los permisos de las funciones de cuestionario no son los esperados');
do $$
declare
  r record;
  n integer := 0;
begin
  for r in
    select p.oid::regprocedure::text as f, p.proacl, p.prosecdef,
      exists (select 1 from unnest(p.proconfig) c where c like 'search_path=%') as pinned
    from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
    where ns.nspname = 'public'
      and p.proname in ('quiz_for_attempt', 'submit_quiz_attempt', 'lesson_quizzes', 'quiz_user_can_take',
        'can_manage_quiz', 'can_manage_quiz_scope', 'quiz_attempt_visible', 'quiz_question_valid',
        'quiz_bias_tags_valid', 'quiz_norm_text', 'quizzes_guard', 'quiz_questions_count_sync')
  loop
    n := n + 1;
    if r.proacl is null or exists (select 1 from aclexplode(r.proacl) a where a.grantee = 0) then
      raise exception 'FALLA Q1. public puede ejecutar %', r.f;
    end if;
    if not r.pinned then
      raise exception 'FALLA Q1. % no tiene el search_path fijo', r.f;
    end if;
    if r.f ~ '^public\.(quiz_for_attempt|submit_quiz_attempt|lesson_quizzes|quiz_user_can_take|can_manage_quiz|can_manage_quiz_scope|quiz_attempt_visible|quiz_questions_count_sync)\(' and not r.prosecdef then
      raise exception 'FALLA Q1. % debía ser security definer', r.f;
    end if;
  end loop;
  if n <> 12 then raise exception 'FALLA Q1. Se esperaban 12 funciones y hay %', n; end if;
end $$;
-- Tablas. RLS activa. La correcta no se lee, y los intentos y los inicios no se escriben desde la API
select pg_temp.expect(
  (select bool_and(relrowsecurity) from pg_class
    where oid in ('public.quizzes'::regclass, 'public.quiz_questions'::regclass,
      'public.quiz_attempts'::regclass, 'public.quiz_attempt_starts'::regclass)),
  'Q1. Las tablas de cuestionario deben tener RLS');
select pg_temp.expect(
  not has_table_privilege('anon', 'public.quiz_questions', 'select,insert,update,delete')
  and not has_table_privilege('anon', 'public.quiz_attempts', 'select,insert,update,delete')
  and not has_table_privilege('anon', 'public.quiz_attempt_starts', 'select,insert,update,delete')
  and not has_table_privilege('anon', 'public.quizzes', 'insert,update,delete')
  and has_any_column_privilege('anon', 'public.quizzes', 'select')
  and not has_column_privilege('anon', 'public.quizzes', 'legacy_key', 'select')
  and not has_column_privilege('authenticated', 'public.quizzes', 'legacy_key', 'select')
  and not has_column_privilege('authenticated', 'public.quizzes', 'question_count', 'insert')
  and not has_column_privilege('authenticated', 'public.quizzes', 'question_count', 'update')
  and has_column_privilege('authenticated', 'public.quizzes', 'question_count', 'select')
  and has_table_privilege('authenticated', 'public.quiz_attempts', 'select')
  and not has_table_privilege('authenticated', 'public.quiz_attempts', 'insert,update,delete,truncate')
  and not has_table_privilege('authenticated', 'public.quiz_attempt_starts', 'select,insert,update,delete,truncate')
  and not has_table_privilege('service_role', 'public.quiz_attempts', 'insert,update,delete,truncate')
  and not has_table_privilege('service_role', 'public.quiz_attempt_starts', 'insert,update,delete,truncate'),
  'Q1. Los permisos de las tablas de cuestionario no son los esperados');
-- Las preguntas tienen una sola política, la del instructor dueño y el admin. Ninguna para anon. Ninguna política
-- nueva usa auth.uid() directo, así no cambia la cuenta de la barrera del dispositivo
select pg_temp.expect(
  (select array_agg(policyname::text) from pg_policies where schemaname = 'public' and tablename = 'quiz_questions')
    = array['quiz_questions_manage']
  and not exists (select 1 from pg_policies where schemaname = 'public'
    and tablename in ('quiz_questions', 'quiz_attempts', 'quiz_attempt_starts') and 'anon' = any (roles))
  and not exists (select 1 from pg_policies where schemaname = 'public'
    and tablename in ('quizzes', 'quiz_questions', 'quiz_attempts')
    and coalesce(qual, '') || ' ' || coalesce(with_check, '') ~ 'auth\.uid\(\)'),
  'Q1. Las políticas de cuestionario no son las esperadas');
-- Ninguna otra columna ni vista guarda la correcta. Solo quiz_questions tiene las columnas correct y explanation
select pg_temp.expect(
  not exists (select 1 from information_schema.columns
    where table_schema = 'public' and column_name in ('correct', 'explanation', 'bias_tags')
      and table_name <> 'quiz_questions' and table_name like '%quiz%'),
  'Q1. Otra tabla o vista de cuestionario guarda la correcta');

-- ===================================================================== Q2. Forma de las preguntas
select pg_temp.expect(
  (select question_count from public.quizzes where id = pg_temp.id('Q1')) = 5
  and (select question_count from public.quizzes where id = pg_temp.id('Q8')) = 1,
  'Q2. question_count debía contar las preguntas, también las abiertas');
begin;
insert into public.quiz_questions (quiz_id, position, kind, prompt, options, correct)
  values (pg_temp.id('Q1'), 9, 'true_false', 'C3 extra', '[]', '["false"]');
select pg_temp.expect((select question_count from public.quizzes where id = pg_temp.id('Q1')) = 6,
  'Q2. Agregar una pregunta debía subir question_count');
delete from public.quiz_questions where quiz_id = pg_temp.id('Q1') and position = 9;
select pg_temp.expect((select question_count from public.quizzes where id = pg_temp.id('Q1')) = 5,
  'Q2. Quitar una pregunta debía bajar question_count');
update public.quiz_questions set quiz_id = pg_temp.id('Q6') where id = pg_temp.id('Qo');
select pg_temp.expect(
  (select question_count from public.quizzes where id = pg_temp.id('Q1')) = 4
  and (select question_count from public.quizzes where id = pg_temp.id('Q6')) = 2,
  'Q2. Mover una pregunta debía ajustar los dos cuestionarios');
rollback;
-- Preguntas mal formadas, cada una con su check
select pg_temp.expect(
  pg_temp.state($q$insert into public.quiz_questions (quiz_id, kind, prompt, options, correct) values
    (pg_temp.id('Q1'), 'single', 'x', '[{"id":"a","text":"A"},{"id":"b","text":"B"}]', '["z"]')$q$) = '23514'
  and pg_temp.state($q$insert into public.quiz_questions (quiz_id, kind, prompt, options, correct) values
    (pg_temp.id('Q1'), 'single', 'x', '[{"id":"a","text":"A"},{"id":"b","text":"B"}]', '["a","b"]')$q$) = '23514'
  and pg_temp.state($q$insert into public.quiz_questions (quiz_id, kind, prompt, options, correct) values
    (pg_temp.id('Q1'), 'single', 'x', '[{"id":"a","text":"A"}]', '["a"]')$q$) = '23514'
  and pg_temp.state($q$insert into public.quiz_questions (quiz_id, kind, prompt, options, correct) values
    (pg_temp.id('Q1'), 'single', 'x', '[{"id":"a","text":"A"},{"id":"a","text":"B"}]', '["a"]')$q$) = '23514'
  and pg_temp.state($q$insert into public.quiz_questions (quiz_id, kind, prompt, options, correct) values
    (pg_temp.id('Q1'), 'single', 'x', '[{"id":"a","text":"A"},{"id":"b","text":"B"}]', null)$q$) = '23514'
  and pg_temp.state($q$insert into public.quiz_questions (quiz_id, kind, prompt, options, correct) values
    (pg_temp.id('Q1'), 'multiple', 'x', '[{"id":"a","text":"A"},{"id":"b","text":"B"}]', '[]')$q$) = '23514'
  and pg_temp.state($q$insert into public.quiz_questions (quiz_id, kind, prompt, options, correct) values
    (pg_temp.id('Q1'), 'multiple', 'x', '[{"id":"a","text":"A"},{"id":"b","text":"B"}]', '["a","a"]')$q$) = '23514'
  and pg_temp.state($q$insert into public.quiz_questions (quiz_id, kind, prompt, options, correct) values
    (pg_temp.id('Q1'), 'true_false', 'x', '[{"id":"a","text":"A"}]', '["true"]')$q$) = '23514'
  and pg_temp.state($q$insert into public.quiz_questions (quiz_id, kind, prompt, options, correct) values
    (pg_temp.id('Q1'), 'true_false', 'x', '[]', '["maybe"]')$q$) = '23514'
  and pg_temp.state($q$insert into public.quiz_questions (quiz_id, kind, prompt, options, correct) values
    (pg_temp.id('Q1'), 'true_false', 'x', '[]', null)$q$) = '23514'
  and pg_temp.state($q$insert into public.quiz_questions (quiz_id, kind, prompt, options, correct) values
    (pg_temp.id('Q1'), 'fill_blank', 'x', '[{"id":"a","text":"A"}]', null)$q$) = '23514'
  and pg_temp.state($q$insert into public.quiz_questions (quiz_id, kind, prompt, options, correct) values
    (pg_temp.id('Q1'), 'fill_blank', 'x', '[]', '[]')$q$) = '23514'
  and pg_temp.state($q$insert into public.quiz_questions (quiz_id, kind, prompt, options, correct) values
    (pg_temp.id('Q1'), 'fill_blank', 'x', '[]', '["  "]')$q$) = '23514'
  and pg_temp.state($q$insert into public.quiz_questions (quiz_id, kind, prompt, options, correct) values
    (pg_temp.id('Q1'), 'ensayo', 'x', '[]', null)$q$) = '23514'
  and pg_temp.state($q$insert into public.quiz_questions (quiz_id, kind, prompt, options, correct, bias_tags) values
    (pg_temp.id('Q1'), 'true_false', 'x', '[]', '["true"]', '[{"tag":"anclaje","ai_generated":"si"}]')$q$) = '23514'
  and pg_temp.state($q$insert into public.quiz_questions (quiz_id, kind, prompt, options, correct, bias_tags) values
    (pg_temp.id('Q1'), 'true_false', 'x', '[]', '["true"]', '[{"tag":"","ai_generated":true}]')$q$) = '23514',
  'Q2. Una pregunta mal formada debía rechazarse con 23514');
select pg_temp.expect(
  pg_temp.state($q$insert into public.quizzes (title) values ('C3 sin alcance')$q$) = '23514'
  and pg_temp.state($q$insert into public.quizzes (lesson_id, block_id, title)
    values (pg_temp.id('L1'), pg_temp.id('B1'), 'C3 dos alcances')$q$) = '23514'
  and pg_temp.state($q$insert into public.quizzes (lesson_id, title, time_limit_seconds)
    values (pg_temp.id('L1'), 'C3 tiempo corto', 30)$q$) = '23514'
  and pg_temp.state($q$insert into public.quizzes (lesson_id, title, status)
    values (pg_temp.id('L1'), 'C3 estado raro', 'listo')$q$) = '23514',
  'Q2. Un cuestionario mal formado debía rechazarse con 23514');

-- ===================================================================== Q3. quiz_for_attempt
begin;
select pg_temp.as_user('u2');
create temp table c3_q3 on commit drop as select public.quiz_for_attempt(pg_temp.id('Q1')) as r;
select pg_temp.expect((select r ->> 'ok' from c3_q3) = 'true' and (select jsonb_array_length(r -> 'questions') from c3_q3) = 5
  and (select r -> 'attempt_id' from c3_q3) = 'null'::jsonb and (select r -> 'seconds_left' from c3_q3) = 'null'::jsonb,
  'Q3. Con acceso debía traer las cinco preguntas, sin inicio de tiempo');
-- Las preguntas salen en orden y con solo estos campos. Nunca la correcta ni la explicación
select pg_temp.expect(
  (select array_agg(q ->> 'kind' order by n) from c3_q3, jsonb_array_elements(r -> 'questions') with ordinality as t(q, n))
    = array['single', 'multiple', 'true_false', 'fill_blank', 'fill_blank']
  and (select bool_and((select array_agg(k order by k) from jsonb_object_keys(q) k) = array['graded', 'id', 'kind', 'options', 'prompt'])
    from c3_q3, jsonb_array_elements(r -> 'questions') q)
  and (select array_agg(k order by k) from c3_q3, jsonb_object_keys(r -> 'quiz') k) = array['id', 'time_limit_seconds', 'title']
  and (select r::text from c3_q3) !~ 'EXPLICACION|"correct"|explanation|bias|anclaje',
  'Q3. quiz_for_attempt trajo la correcta, la explicación o las etiquetas de sesgo');
-- Verdadero o falso trae sus dos opciones. La de completar sin respuesta avisa que no se califica
select pg_temp.expect(
  (select q -> 'options' from c3_q3, jsonb_array_elements(r -> 'questions') q where q ->> 'kind' = 'true_false')
    = '[{"id": "true", "text": "Verdadero"}, {"id": "false", "text": "Falso"}]'::jsonb
  and (select array_agg((q ->> 'graded')::boolean order by n) from c3_q3, jsonb_array_elements(r -> 'questions') with ordinality as t(q, n))
    = array[true, true, true, true, false],
  'Q3. Verdadero o falso y la pregunta abierta debían venir como se esperaba');
rollback;

-- Ninguna tabla le da la correcta a un alumno
begin;
select pg_temp.as_user('u2');
select pg_temp.expect((select count(*) from public.quiz_questions) = 0
  and (select count(*) from public.quiz_questions where quiz_id = pg_temp.id('Q1')) = 0,
  'Q3. Un alumno con acceso leyó quiz_questions');
select pg_temp.expect(
  pg_temp.state($q$select correct from public.quiz_questions$q$) = 'ok'
  and pg_temp.state($q$insert into public.quiz_questions (quiz_id, kind, prompt, options, correct)
    values (pg_temp.id('Q1'), 'true_false', 'x', '[]', '["true"]')$q$) = '42501'
  and pg_temp.state($q$select legacy_key from public.quizzes$q$) = '42501'
  and pg_temp.state($q$select correct from public.quizzes$q$) = '42703',
  'Q3. Un alumno pudo escribir preguntas o leer columnas que no debía');
-- La vitrina. Ve lo publicado de su alcance con el número de preguntas. No ve el borrador
select pg_temp.expect(
  (select question_count from public.quizzes where id = pg_temp.id('Q1')) = 5
  and not exists (select 1 from public.quizzes where id = pg_temp.id('Q2'))
  and not exists (select 1 from public.quizzes where id = pg_temp.id('Q7')),
  'Q3. La vitrina debía traer lo publicado con su número de preguntas, sin el borrador ni lo escondido');
rollback;

-- Acceso. Sin acceso, borrador, id inexistente, nulo, vencido y alcance de bloque y de materia
begin;
select pg_temp.as_user('u1');
select pg_temp.expect(
  public.quiz_for_attempt(pg_temp.id('Q1')) = '{"ok": false, "reason": "no_access"}'::jsonb
  and public.quiz_for_attempt(pg_temp.id('Q3')) = '{"ok": false, "reason": "no_access"}'::jsonb
  and public.quiz_for_attempt(pg_temp.id('Q4')) = '{"ok": false, "reason": "no_access"}'::jsonb
  and public.quiz_for_attempt(pg_temp.id('Q5')) = '{"ok": false, "reason": "no_access"}'::jsonb
  and public.quiz_for_attempt(pg_temp.id('nada')) = '{"ok": false, "reason": "no_access"}'::jsonb
  and public.quiz_for_attempt(null) = '{"ok": false, "reason": "no_access"}'::jsonb,
  'Q3. Sin acceso no debía traer preguntas');
-- La clase de muestra abre su cuestionario a cualquiera con sesión
select pg_temp.expect((public.quiz_for_attempt(pg_temp.id('Q6')) ->> 'ok') = 'true',
  'Q3. El cuestionario de una clase de muestra debía abrirse');
rollback;
begin;
select pg_temp.as_user('u2');
select pg_temp.expect(
  public.quiz_for_attempt(pg_temp.id('Q2')) = '{"ok": false, "reason": "no_access"}'::jsonb
  and public.quiz_for_attempt(pg_temp.id('Q5')) = '{"ok": false, "reason": "no_access"}'::jsonb,
  'Q3. Un borrador y un cuestionario de otra materia no debían abrirse');
-- Lo escondido ya no se abre aunque tenga acceso (20270122000001_instructor_fixes.sql, con su prueba
-- instructor_fixes_test.sql). De bloque y de materia, con acceso a todo el bloque o la materia
select pg_temp.expect(
  public.quiz_for_attempt(pg_temp.id('Q7')) = '{"ok": false, "reason": "no_access"}'::jsonb
  and (public.quiz_for_attempt(pg_temp.id('Q3')) ->> 'ok') = 'true'
  and (public.quiz_for_attempt(pg_temp.id('Q4')) ->> 'ok') = 'true',
  'Q3. La materia completa debía abrir el de bloque y el de materia, y no lo escondido');
rollback;
begin;
select pg_temp.as_user('u3');
select pg_temp.expect(
  (public.quiz_for_attempt(pg_temp.id('Q10')) ->> 'ok') = 'true'
  and public.quiz_for_attempt(pg_temp.id('Q1')) = '{"ok": false, "reason": "no_access"}'::jsonb
  and public.quiz_for_attempt(pg_temp.id('Q3')) = '{"ok": false, "reason": "no_access"}'::jsonb
  and public.quiz_for_attempt(pg_temp.id('Q4')) = '{"ok": false, "reason": "no_access"}'::jsonb,
  'Q3. Una clase suelta abre su cuestionario y no el del bloque ni el de la materia');
rollback;
begin;
select pg_temp.as_user('u4');
select pg_temp.expect(
  (public.quiz_for_attempt(pg_temp.id('Q8')) ->> 'ok') = 'true'
  and public.quiz_for_attempt(pg_temp.id('Q3')) = '{"ok": false, "reason": "no_access"}'::jsonb
  and public.quiz_for_attempt(pg_temp.id('Q4')) = '{"ok": false, "reason": "no_access"}'::jsonb,
  'Q3. Un bloque abre los cuestionarios de sus clases y no los de otro bloque ni los de la materia');
rollback;
begin;
select pg_temp.as_user('u7');
select pg_temp.expect(public.quiz_for_attempt(pg_temp.id('Q1')) = '{"ok": false, "reason": "no_access"}'::jsonb,
  'Q3. Un acceso vencido no debía abrir el cuestionario');
rollback;
-- Dispositivo. Una sesión que no es la activa recibe device. La activa recibe sus preguntas
begin;
select pg_temp.as_user('u5', 'ses-otra');
select pg_temp.expect(
  public.quiz_for_attempt(pg_temp.id('Q1')) = '{"ok": false, "reason": "device"}'::jsonb
  and public.submit_quiz_attempt(pg_temp.id('Q1'), '{}'::jsonb) = '{"ok": false, "reason": "device"}'::jsonb
  and public.lesson_quizzes(pg_temp.id('L1')) = '{"ok": false, "reason": "device"}'::jsonb,
  'Q3. Un dispositivo que no es el activo debía recibir device');
select pg_temp.as_user('u5', 'ses-real');
select pg_temp.expect((public.quiz_for_attempt(pg_temp.id('Q1')) ->> 'ok') = 'true',
  'Q3. El dispositivo activo debía recibir sus preguntas');
rollback;
-- Sin sesión. anon no llega al cuerpo. authenticated sin usuario lanza
begin;
select pg_temp.as_anon();
select pg_temp.expect(
  pg_temp.state($q$select public.quiz_for_attempt(pg_temp.id('Q6'))$q$) = '42501'
  and pg_temp.state($q$select public.submit_quiz_attempt(pg_temp.id('Q6'), '{}'::jsonb)$q$) = '42501'
  and pg_temp.state($q$select public.lesson_quizzes(pg_temp.id('L5'))$q$) = '42501',
  'Q3. anon pudo ejecutar una función de cuestionario');
rollback;
begin;
select pg_temp.as_no_session();
select pg_temp.expect(
  pg_temp.state($q$select public.quiz_for_attempt(pg_temp.id('Q6'))$q$) = '42501'
  and pg_temp.state($q$select public.submit_quiz_attempt(pg_temp.id('Q6'), '{}'::jsonb)$q$) = '42501'
  and pg_temp.state($q$select public.lesson_quizzes(pg_temp.id('L5'))$q$) = '42501',
  'Q3. Sin sesión debía lanzar 42501');
rollback;

-- ===================================================================== Q4. submit_quiz_attempt
-- Todo bien, con otro orden en las varias correctas y con la de completar sin acentos ni mayúsculas
begin;
select pg_temp.as_user('u2');
create temp table c3_ok on commit drop as select public.submit_quiz_attempt(pg_temp.id('Q1'), pg_temp.good_q1()) as r;
select pg_temp.expect(
  (select (r ->> 'ok')::boolean and (r ->> 'score')::numeric = 100 and (r ->> 'correct_count')::int = 4
    and (r ->> 'graded_count')::int = 4 and (r ->> 'open_count')::int = 1 and not (r ->> 'late')::boolean from c3_ok),
  'Q4. Con todo bien debía dar 100, cuatro de cuatro y una abierta');
select pg_temp.expect(
  (select pg_temp.status(r, 'Qs') = 'correct' and pg_temp.status(r, 'Qm') = 'correct'
    and pg_temp.status(r, 'Qt') = 'correct' and pg_temp.status(r, 'Qf') = 'correct' and pg_temp.status(r, 'Qo') = 'open' from c3_ok),
  'Q4. Cada tipo debía calificarse bien y la abierta quedar abierta');
-- Después de enviar sí salen la correcta y la explicación. La abierta no tiene correcta
select pg_temp.expect(
  (select pg_temp.shown(r, 'Qs') = '["b"]'::jsonb and pg_temp.shown(r, 'Qm') = '["a", "c"]'::jsonb
    and pg_temp.shown(r, 'Qt') = '["true"]'::jsonb and pg_temp.shown(r, 'Qf') = '["Núcleo", "nucleo celular"]'::jsonb
    and pg_temp.shown(r, 'Qo') = 'null'::jsonb from c3_ok)
  and (select r::text from c3_ok) ~ 'EXPLICACION-SECRETA-S',
  'Q4. Después de enviar debían salir la correcta y la explicación');
rollback;

-- Todo mal. Elegir solo una de las dos correctas no basta. Una de completar con otra palabra no cuenta
begin;
select pg_temp.as_user('u2');
create temp table c3_bad on commit drop as select public.submit_quiz_attempt(pg_temp.id('Q1'), jsonb_build_object(
  pg_temp.id('Qs')::text, 'a'::text, pg_temp.id('Qm')::text, '["a"]'::jsonb, pg_temp.id('Qt')::text, 'false'::text,
  pg_temp.id('Qf')::text, 'citoplasma'::text)) as r;
select pg_temp.expect(
  (select (r ->> 'score')::numeric = 0 and (r ->> 'correct_count')::int = 0 and (r ->> 'graded_count')::int = 4
    and pg_temp.status(r, 'Qs') = 'incorrect' and pg_temp.status(r, 'Qm') = 'incorrect'
    and pg_temp.status(r, 'Qt') = 'incorrect' and pg_temp.status(r, 'Qf') = 'incorrect'
    and pg_temp.status(r, 'Qo') = 'open' from c3_bad),
  'Q4. Todo mal debía dar 0 y la abierta quedar abierta');
rollback;

-- Sin contestar. Falta o null o vacío es unanswered. No cuenta como acierto, y la abierta sigue sin calificar
begin;
select pg_temp.as_user('u2');
create temp table c3_blank on commit drop as select public.submit_quiz_attempt(pg_temp.id('Q1'), jsonb_build_object(
  pg_temp.id('Qm')::text, '[]'::jsonb, pg_temp.id('Qt')::text, null::text, pg_temp.id('Qf')::text, '   '::text)) as r;
select pg_temp.expect(
  (select (r ->> 'score')::numeric = 0 and (r ->> 'graded_count')::int = 4
    and pg_temp.status(r, 'Qs') = 'unanswered' and pg_temp.status(r, 'Qm') = 'unanswered'
    and pg_temp.status(r, 'Qt') = 'unanswered' and pg_temp.status(r, 'Qf') = 'unanswered'
    and pg_temp.status(r, 'Qo') = 'open' from c3_blank),
  'Q4. Lo que no se contestó debía quedar unanswered');
rollback;
-- Parcial. Dos de cuatro dan 50
begin;
select pg_temp.as_user('u2');
create temp table c3_half on commit drop as select public.submit_quiz_attempt(pg_temp.id('Q1'), jsonb_build_object(
  pg_temp.id('Qs')::text, 'b'::text, pg_temp.id('Qt')::text, 'true'::text, pg_temp.id('Qm')::text, '["b"]'::jsonb)) as r;
select pg_temp.expect((select (r ->> 'score')::numeric = 50 and (r ->> 'correct_count')::int = 2 from c3_half),
  'Q4. Dos de cuatro calificadas debían dar 50');
rollback;
-- Una sola pregunta abierta. No hay nota
begin;
select pg_temp.as_user('u4');
create temp table c3_open on commit drop as select public.submit_quiz_attempt(pg_temp.id('Q8'),
  jsonb_build_object(pg_temp.id('P8')::text, 'algo'::text)) as r;
select pg_temp.expect(
  (select r -> 'score' = 'null'::jsonb and (r ->> 'graded_count')::int = 0 and (r ->> 'open_count')::int = 1
    and pg_temp.status(r, 'P8') = 'open' from c3_open),
  'Q4. Un cuestionario solo con preguntas abiertas no debía dar nota');
rollback;
-- Verdadero o falso y una correcta con su opción
begin;
select pg_temp.as_user('u2');
create temp table c3_one on commit drop as select public.submit_quiz_attempt(pg_temp.id('Q9'),
  jsonb_build_object(pg_temp.id('P9')::text, 'b'::text)) as r;
select pg_temp.expect((select (r ->> 'score')::numeric = 100 from c3_one), 'Q4. Una sola pregunta bien debía dar 100');
rollback;

-- La forma de las respuestas. Lo mal formado lanza 22023 y no guarda nada
begin;
select pg_temp.as_user('u2');
select pg_temp.expect(
  pg_temp.state($q$select public.submit_quiz_attempt(pg_temp.id('Q1'), '[]'::jsonb)$q$) = '22023'
  and pg_temp.state($q$select public.submit_quiz_attempt(pg_temp.id('Q1'), '"hola"'::jsonb)$q$) = '22023'
  -- Una opción que no existe
  and pg_temp.state($q$select public.submit_quiz_attempt(pg_temp.id('Q1'), jsonb_build_object(pg_temp.id('Qs')::text, 'z'::text))$q$) = '22023'
  and pg_temp.state($q$select public.submit_quiz_attempt(pg_temp.id('Q1'), jsonb_build_object(pg_temp.id('Qs')::text, 1))$q$) = '22023'
  and pg_temp.state($q$select public.submit_quiz_attempt(pg_temp.id('Q1'), jsonb_build_object(pg_temp.id('Qt')::text, 'maybe'::text))$q$) = '22023'
  -- Varias correctas con una opción que no existe, repetida o que no es lista
  and pg_temp.state($q$select public.submit_quiz_attempt(pg_temp.id('Q1'), jsonb_build_object(pg_temp.id('Qm')::text, '["a","z"]'::jsonb))$q$) = '22023'
  and pg_temp.state($q$select public.submit_quiz_attempt(pg_temp.id('Q1'), jsonb_build_object(pg_temp.id('Qm')::text, '["a","a"]'::jsonb))$q$) = '22023'
  and pg_temp.state($q$select public.submit_quiz_attempt(pg_temp.id('Q1'), jsonb_build_object(pg_temp.id('Qm')::text, 'a'::text))$q$) = '22023'
  -- Completar con algo que no es texto o con demasiado
  and pg_temp.state($q$select public.submit_quiz_attempt(pg_temp.id('Q1'), jsonb_build_object(pg_temp.id('Qf')::text, 5))$q$) = '22023'
  and pg_temp.state($q$select public.submit_quiz_attempt(pg_temp.id('Q1'), jsonb_build_object(pg_temp.id('Qf')::text, repeat('x', 501)))$q$) = '22023',
  'Q4. Una respuesta mal formada debía lanzar 22023');
rollback;
-- Una llave que no es de una pregunta de este cuestionario se ignora. Lo demás se califica y no queda en lo guardado
begin;
select pg_temp.as_user('u2');
create temp table c3_ghost on commit drop as select public.submit_quiz_attempt(pg_temp.id('Q1'),
  pg_temp.good_q1() || jsonb_build_object(pg_temp.id('P9')::text, 'b'::text, 'no-es-uuid', 'a'::text)) as r;
select pg_temp.expect((select (r ->> 'ok')::boolean and (r ->> 'score')::numeric = 100 from c3_ghost),
  'Q4. Una llave desconocida no debía tirar el envío');
reset role;
select pg_temp.expect(
  (select not (answers ? pg_temp.id('P9')::text) and not (answers ? 'no-es-uuid')
    from public.quiz_attempts where quiz_id = pg_temp.id('Q1') and user_id = pg_temp.id('u2')),
  'Q4. Las llaves desconocidas no debían guardarse');
rollback;
-- Completar. Un salto de línea al final, un acento descompuesto y mayúsculas acentuadas cuentan igual. Solo espacios o
-- saltos de línea es sin contestar
begin;
select pg_temp.as_user('u2');
create temp table c3_n1 on commit drop as select public.submit_quiz_attempt(pg_temp.id('Q1'),
  jsonb_build_object(pg_temp.id('Qf')::text, E'  N' || 'u' || chr(769) || E'CLEO\n')) as r;
create temp table c3_n2 on commit drop as select public.submit_quiz_attempt(pg_temp.id('Q1'),
  jsonb_build_object(pg_temp.id('Qf')::text, E' \n\t \r\n')) as r;
create temp table c3_n3 on commit drop as select public.submit_quiz_attempt(pg_temp.id('Q1'),
  jsonb_build_object(pg_temp.id('Qf')::text, E'NÚCLEO\ncelular')) as r;
select pg_temp.expect(
  (select pg_temp.status(r, 'Qf') = 'correct' from c3_n1)
  and (select pg_temp.status(r, 'Qf') = 'unanswered' from c3_n2)
  and (select pg_temp.status(r, 'Qf') = 'correct' from c3_n3),
  'Q4. Completar debía normalizar el salto de línea, el acento descompuesto y las mayúsculas, y vaciar lo que es solo blanco');
rollback;
-- Sin acceso o con un borrador no se califica nada
begin;
select pg_temp.as_user('u1');
select pg_temp.expect(
  public.submit_quiz_attempt(pg_temp.id('Q1'), '{}'::jsonb) = '{"ok": false, "reason": "no_access"}'::jsonb
  and public.submit_quiz_attempt(pg_temp.id('Q4'), '{}'::jsonb) = '{"ok": false, "reason": "no_access"}'::jsonb
  and public.submit_quiz_attempt(null, '{}'::jsonb) = '{"ok": false, "reason": "no_access"}'::jsonb
  and public.submit_quiz_attempt(pg_temp.id('nada'), '{}'::jsonb) = '{"ok": false, "reason": "no_access"}'::jsonb,
  'Q4. Sin acceso no debía calificar');
rollback;
begin;
select pg_temp.as_user('u2');
select pg_temp.expect(public.submit_quiz_attempt(pg_temp.id('Q2'), '{}'::jsonb) = '{"ok": false, "reason": "no_access"}'::jsonb,
  'Q4. Un borrador no debía calificarse para un alumno');
rollback;
-- Tope. Con veinte intentos en diez minutos, el siguiente no se guarda
begin;
insert into public.quiz_attempts (quiz_id, user_id) select pg_temp.id('Q9'), pg_temp.id('u2') from generate_series(1, 20);
select pg_temp.as_user('u2');
select pg_temp.expect(
  public.submit_quiz_attempt(pg_temp.id('Q9'), '{}'::jsonb) = '{"ok": false, "reason": "rate_limited"}'::jsonb,
  'Q4. Con veinte intentos seguidos debía llegar el tope');
rollback;
-- Con un inicio que no hace falta, el cuestionario sin tiempo lo ignora
begin;
select pg_temp.as_user('u2');
select pg_temp.expect(
  (public.submit_quiz_attempt(pg_temp.id('Q9'), '{}'::jsonb, gen_random_uuid()) ->> 'ok') = 'true',
  'Q4. Un cuestionario sin tiempo no debía exigir inicio');
rollback;

-- ===================================================================== Q5. Tiempo límite
-- Abrir crea el inicio. Abrir otra vez retoma el mismo, así no regala tiempo
begin;
select pg_temp.as_user('u2');
create temp table c3_t1 on commit drop as select public.quiz_for_attempt(pg_temp.id('Q4')) as r;
create temp table c3_t2 on commit drop as select public.quiz_for_attempt(pg_temp.id('Q4')) as r;
select pg_temp.expect(
  (select (r ->> 'ok')::boolean and (r ->> 'attempt_id') is not null and (r ->> 'seconds_left')::int between 100 and 120
    and (r -> 'quiz' ->> 'time_limit_seconds')::int = 120 from c3_t1)
  and (select r ->> 'attempt_id' from c3_t1) = (select r ->> 'attempt_id' from c3_t2),
  'Q5. Abrir un cuestionario con tiempo debía dar un inicio, y abrirlo otra vez el mismo');
reset role;
select pg_temp.expect(
  (select count(*) from public.quiz_attempt_starts where quiz_id = pg_temp.id('Q4') and user_id = pg_temp.id('u2')) = 1,
  'Q5. Abrir dos veces debía dejar un solo inicio');
rollback;

-- Sin inicio, o con uno que no es suyo o que no existe, no se envía
begin;
select pg_temp.as_user('u5', 'ses-real');
create temp table c3_t5 on commit drop as select public.quiz_for_attempt(pg_temp.id('Q4')) as r;
select pg_temp.as_user('u2');
select pg_temp.expect(
  public.submit_quiz_attempt(pg_temp.id('Q4'), '{}'::jsonb) = '{"ok": false, "reason": "no_start"}'::jsonb
  and public.submit_quiz_attempt(pg_temp.id('Q4'), '{}'::jsonb, gen_random_uuid()) = '{"ok": false, "reason": "no_start"}'::jsonb
  and public.submit_quiz_attempt(pg_temp.id('Q4'), '{}'::jsonb, (select (r ->> 'attempt_id')::uuid from c3_t5))
    = '{"ok": false, "reason": "no_start"}'::jsonb,
  'Q5. Sin inicio propio no se debía enviar');
rollback;

-- Enviar con su inicio. Una sola vez por inicio
begin;
select pg_temp.as_user('u2');
create temp table c3_t3 on commit drop as select public.quiz_for_attempt(pg_temp.id('Q4')) as r;
create temp table c3_t4 on commit drop as select public.submit_quiz_attempt(pg_temp.id('Q4'),
  jsonb_build_object(pg_temp.id('P4')::text, 'b'::text), (select (r ->> 'attempt_id')::uuid from c3_t3)) as r;
select pg_temp.expect(
  (select (r ->> 'ok')::boolean and (r ->> 'score')::numeric = 100 and not (r ->> 'late')::boolean from c3_t4),
  'Q5. Enviar a tiempo debía calificar');
select pg_temp.expect(
  public.submit_quiz_attempt(pg_temp.id('Q4'), '{}'::jsonb, (select (r ->> 'attempt_id')::uuid from c3_t3))
    = '{"ok": false, "reason": "already_submitted"}'::jsonb,
  'Q5. Un inicio no se envía dos veces');
-- Con el inicio gastado, abrir otra vez da uno nuevo
create temp table c3_t6 on commit drop as select public.quiz_for_attempt(pg_temp.id('Q4')) as r;
select pg_temp.expect((select r ->> 'attempt_id' from c3_t6) <> (select r ->> 'attempt_id' from c3_t3),
  'Q5. Después de enviar, abrir de nuevo debía dar otro inicio');
rollback;

-- Fuera de tiempo. El inicio de hace diez minutos se guarda con sus respuestas y vale cero
begin;
insert into public.quiz_attempt_starts (id, quiz_id, user_id, started_at)
  values (pg_temp.id('start-tarde'), pg_temp.id('Q4'), pg_temp.id('u2'), now() - interval '10 minutes');
select pg_temp.as_user('u2');
create temp table c3_late on commit drop as select public.submit_quiz_attempt(pg_temp.id('Q4'),
  jsonb_build_object(pg_temp.id('P4')::text, 'b'::text), pg_temp.id('start-tarde')) as r;
select pg_temp.expect(
  (select (r ->> 'ok')::boolean and (r ->> 'late')::boolean and (r ->> 'score')::numeric = 0
    and (r ->> 'correct_count')::int = 0 from c3_late),
  'Q5. Fuera de tiempo debía guardarse con late y valer cero');
reset role;
select pg_temp.expect(
  (select late and elapsed_seconds >= 600 and answers = jsonb_build_object(pg_temp.id('P4')::text, 'b'::text)
    from public.quiz_attempts where start_id = pg_temp.id('start-tarde')),
  'Q5. El intento tardío debía guardar sus respuestas y el tiempo transcurrido');
rollback;

-- Un inicio vencido que nunca se envió queda como intento tardío en cero, y abrir otra vez da uno nuevo
begin;
insert into public.quiz_attempt_starts (id, quiz_id, user_id, started_at)
  values (pg_temp.id('start-abandonado'), pg_temp.id('Q4'), pg_temp.id('u6'), now() - interval '10 minutes');
select pg_temp.as_user('u6');
create temp table c3_ab1 on commit drop as select public.quiz_for_attempt(pg_temp.id('Q4')) as r;
create temp table c3_ab2 on commit drop as select public.quiz_for_attempt(pg_temp.id('Q4')) as r;
reset role;
select pg_temp.expect(
  (select (r ->> 'attempt_id')::uuid <> pg_temp.id('start-abandonado') from c3_ab1)
  and (select r ->> 'attempt_id' from c3_ab1) = (select r ->> 'attempt_id' from c3_ab2),
  'Q5. Después de un inicio abandonado debía abrirse uno nuevo y retomarse');
select pg_temp.expect(
  (select count(*) from public.quiz_attempts where start_id = pg_temp.id('start-abandonado')) = 1
  and (select late and answers = '{}'::jsonb and score = 0 and correct_count = 0 and user_id = pg_temp.id('u6')
    and elapsed_seconds >= 600 from public.quiz_attempts where start_id = pg_temp.id('start-abandonado')),
  'Q5. El inicio abandonado debía quedar como un intento tardío en cero, una sola vez');
select pg_temp.expect(
  (select count(*) from public.quiz_attempts where quiz_id = pg_temp.id('Q4') and user_id = pg_temp.id('u6')) = 1,
  'Q5. Abrir dos veces no debía repetir el intento abandonado');
rollback;

-- Quitar el acceso entre abrir y enviar. El envío se rechaza y no guarda nada
begin;
select pg_temp.as_user('u6');
create temp table c3_rv on commit drop as select public.quiz_for_attempt(pg_temp.id('Q4')) as r;
reset role;
select public.revoke_access((select id from public.access_grants where user_id = pg_temp.id('u6') limit 1), 'refund');
select pg_temp.as_user('u6');
select pg_temp.expect(
  public.submit_quiz_attempt(pg_temp.id('Q4'), jsonb_build_object(pg_temp.id('P4')::text, 'b'::text),
    (select (r ->> 'attempt_id')::uuid from c3_rv)) = '{"ok": false, "reason": "no_access"}'::jsonb,
  'Q5. Sin acceso vigente no debía enviarse aunque el inicio exista');
reset role;
select pg_temp.expect(
  (select count(*) from public.quiz_attempts where quiz_id = pg_temp.id('Q4') and user_id = pg_temp.id('u6')) = 0,
  'Q5. El envío rechazado no debía guardar nada');
rollback;

-- Decisión. Un cuestionario de bloque cuya única clase no borrador es la de muestra queda abierto a cualquier sesión
begin;
insert into public.blocks (id, subject_id, slug, title, status, position)
  values (pg_temp.id('B4'), pg_temp.id('S1'), 'solo-muestra', 'Solo muestra', 'published', 9);
insert into public.lessons (id, block_id, title, status, position, is_free_sample) values
  (pg_temp.id('L6'), pg_temp.id('B4'), 'C3 Solo la muestra', 'published', 1, true),
  (pg_temp.id('L7'), pg_temp.id('B4'), 'C3 En borrador', 'draft', 2, false);
insert into public.quizzes (id, block_id, title, status, position)
  values (pg_temp.id('Q11'), pg_temp.id('B4'), 'C3 Quiz del bloque de muestra', 'published', 1);
insert into public.quiz_questions (id, quiz_id, position, kind, prompt, options, correct)
  values (pg_temp.id('P11'), pg_temp.id('Q11'), 1, 'single', 'C3 Pregunta 11',
    '[{"id":"a","text":"Uno"},{"id":"b","text":"Dos"}]', '["b"]');
select pg_temp.as_user('u1');
select pg_temp.expect(
  (public.quiz_for_attempt(pg_temp.id('Q11')) ->> 'ok') = 'true'
  and (public.submit_quiz_attempt(pg_temp.id('Q11'), jsonb_build_object(pg_temp.id('P11')::text, 'b'::text)) ->> 'ok') = 'true',
  'Q5. Un cuestionario de bloque con solo la muestra como clase publicada debía quedar abierto');
rollback;

-- Un inicio vencido no se retoma. Se abre uno nuevo
begin;
insert into public.quiz_attempt_starts (id, quiz_id, user_id, started_at)
  values (pg_temp.id('start-viejo'), pg_temp.id('Q4'), pg_temp.id('u6'), now() - interval '10 minutes');
select pg_temp.as_user('u6');
create temp table c3_old on commit drop as select public.quiz_for_attempt(pg_temp.id('Q4')) as r;
select pg_temp.expect(
  (select (r ->> 'attempt_id')::uuid <> pg_temp.id('start-viejo') and (r ->> 'seconds_left')::int > 100 from c3_old),
  'Q5. Un inicio vencido no debía retomarse');
rollback;

-- ===================================================================== Q6. Intentos que se agregan y quién los lee
-- Se comprometen para probarlos desde varios roles. u2 manda dos a Q1. u3 uno a Q10. u5 uno a Q1. in1 uno a Q2
begin;
select pg_temp.as_user('u2');
select public.submit_quiz_attempt(pg_temp.id('Q1'), pg_temp.good_q1());
commit;
begin;
select pg_temp.as_user('u2');
select public.submit_quiz_attempt(pg_temp.id('Q1'), '{}'::jsonb);
commit;
begin;
select pg_temp.as_user('u3');
select public.submit_quiz_attempt(pg_temp.id('Q10'), jsonb_build_object(pg_temp.id('P10')::text, 'b'::text));
commit;
begin;
select pg_temp.as_user('u5', 'ses-real');
select public.submit_quiz_attempt(pg_temp.id('Q1'), pg_temp.good_q1());
commit;
begin;
select pg_temp.as_user('in1');
select public.submit_quiz_attempt(pg_temp.id('Q2'), jsonb_build_object(pg_temp.id('P2')::text, 'b'::text));
commit;
-- Un inicio comprometido, para probar que tampoco se cambia. Los de antes se deshicieron con su rollback
begin;
select pg_temp.as_user('u2');
select public.quiz_for_attempt(pg_temp.id('Q4'));
commit;

select pg_temp.expect((select count(*) from public.quiz_attempt_starts where quiz_id = pg_temp.id('Q4')) = 1,
  'Q6. Debía haber un inicio comprometido');
-- Como dueño. Los intentos y los inicios no se editan, no se borran y no se truncan. Tampoco el servidor
select pg_temp.expect(
  (select count(*) from public.quiz_attempts where quiz_id = pg_temp.id('Q1') and user_id = pg_temp.id('u2')) = 2
  and (select count(*) from public.quiz_attempts where quiz_id = any (pg_temp.qids())) = 5,
  'Q6. Debían estar los cinco intentos de la preparación, uno por envío');
select pg_temp.expect(
  pg_temp.state($q$update public.quiz_attempts set score = 100 where quiz_id = any (pg_temp.qids())$q$) = '42501'
  and pg_temp.state($q$delete from public.quiz_attempts where quiz_id = any (pg_temp.qids())$q$) = '42501'
  and pg_temp.state($q$truncate public.quiz_attempts$q$) = '42501'
  and pg_temp.state($q$update public.quiz_attempt_starts set started_at = now()$q$) = '42501'
  and pg_temp.state($q$delete from public.quiz_attempt_starts$q$) = '42501'
  and pg_temp.state($q$truncate public.quiz_attempt_starts$q$) = '42501',
  'Q6. Los intentos o los inicios se pudieron cambiar, borrar o truncar');
-- Lo guardado no trae la correcta ni la explicación, y la nota del primero es 100
select pg_temp.expect(
  not exists (select 1 from public.quiz_attempts where quiz_id = any (pg_temp.qids())
    and (results::text || answers::text) ~ 'EXPLICACION|"correct":|explanation')
  and (select score from public.quiz_attempts where quiz_id = pg_temp.id('Q1') and user_id = pg_temp.id('u2')
    order by submitted_at, id limit 1) = 100
  and (select staff from public.quiz_attempts where quiz_id = pg_temp.id('Q2')),
  'Q6. El intento guardado no debía traer la correcta, y el del instructor debía marcarse staff');
-- Un instructor que borra su cuestionario en borrador no arrastra los intentos, que no tienen llave foránea
select pg_temp.expect(
  not exists (select 1 from pg_constraint where conrelid = 'public.quiz_attempts'::regclass and contype = 'f')
  and not exists (select 1 from pg_constraint where conrelid = 'public.quiz_attempt_starts'::regclass and contype = 'f'),
  'Q6. Los intentos y los inicios no deben tener llaves foráneas');

begin;
select pg_temp.as_user('u2');
-- Un alumno no cambia ni borra ni agrega los suyos. Lee solo los suyos
select pg_temp.expect(
  pg_temp.state($q$update public.quiz_attempts set score = 100$q$) = '42501'
  and pg_temp.state($q$delete from public.quiz_attempts$q$) = '42501'
  and pg_temp.state($q$insert into public.quiz_attempts (quiz_id, user_id) values (pg_temp.id('Q1'), pg_temp.id('u2'))$q$) = '42501'
  and pg_temp.state($q$select * from public.quiz_attempt_starts$q$) = '42501',
  'Q6. Un alumno pudo escribir intentos o leer inicios');
select pg_temp.expect(
  (select count(*) from public.quiz_attempts where quiz_id = any (pg_temp.qids())) = 2
  and (select count(*) from public.quiz_attempts where quiz_id = pg_temp.id('Q10')) = 0,
  'Q6. Un alumno debía leer solo sus intentos');
rollback;
-- Dispositivo. Los suyos solo desde el dispositivo activo
begin;
select pg_temp.as_user('u5', 'ses-otra');
select pg_temp.expect((select count(*) from public.quiz_attempts where quiz_id = any (pg_temp.qids())) = 0,
  'Q6. Desde otro dispositivo no se leen los intentos');
select pg_temp.as_user('u5', 'ses-real');
select pg_temp.expect((select count(*) from public.quiz_attempts where quiz_id = any (pg_temp.qids())) = 1,
  'Q6. Desde el dispositivo activo se lee el intento');
rollback;
-- El instructor dueño lee solo el suyo, como cualquier cuenta. Desde 20270121000004_instructor_quiz_results.sql ya no lee
-- los de sus alumnos, que traen el id de la cuenta. Sus resultados salen agregados por instr_quiz_results. El ajeno
-- ninguno. El admin todos
begin;
select pg_temp.as_user('in1');
select pg_temp.expect((select count(*) from public.quiz_attempts where quiz_id = any (pg_temp.qids())) = 1
  and not exists (select 1 from public.quiz_attempts where quiz_id = any (pg_temp.qids()) and user_id <> pg_temp.id('in1')),
  'Q6. El instructor dueño debía leer solo su propio intento');
select pg_temp.as_user('in2');
select pg_temp.expect((select count(*) from public.quiz_attempts where quiz_id = any (pg_temp.qids())) = 0,
  'Q6. El instructor ajeno no debía leer intentos');
select pg_temp.as_user('adm');
select pg_temp.expect((select count(*) from public.quiz_attempts where quiz_id = any (pg_temp.qids())) = 5,
  'Q6. El admin debía leer todos los intentos');
rollback;
begin;
select pg_temp.as_anon();
select pg_temp.expect(pg_temp.state('select count(*) from public.quiz_attempts') = '42501',
  'Q6. anon pudo leer intentos');
rollback;

-- ===================================================================== Q7. Instructor ajeno, dueño, admin y anon
begin;
select pg_temp.as_user('in2');
-- El ajeno no lee preguntas ni el borrador, no ve ni abre los cuestionarios de otra materia y no escribe
select pg_temp.expect(
  (select count(*) from public.quiz_questions where quiz_id = any (pg_temp.qids())) = 1
  and not exists (select 1 from public.quizzes where id = pg_temp.id('Q2'))
  and not exists (select 1 from public.quiz_questions where quiz_id = pg_temp.id('Q1')),
  'Q7. El instructor ajeno solo debía leer las preguntas de su materia');
select pg_temp.expect(
  pg_temp.state($q$insert into public.quizzes (lesson_id, title) values (pg_temp.id('L1'), 'C3 intruso')$q$) = '42501'
  and pg_temp.state($q$insert into public.quizzes (block_id, title) values (pg_temp.id('B1'), 'C3 intruso')$q$) = '42501'
  and pg_temp.state($q$insert into public.quizzes (subject_id, title) values (pg_temp.id('S1'), 'C3 intruso')$q$) = '42501'
  and pg_temp.state($q$insert into public.quiz_questions (quiz_id, kind, prompt, options, correct)
    values (pg_temp.id('Q1'), 'true_false', 'x', '[]', '["true"]')$q$) = '42501'
  and pg_temp.rows_changed($q$update public.quizzes set title = 'C3 hackeado' where id = pg_temp.id('Q1')$q$) = 0
  and pg_temp.rows_changed($q$delete from public.quizzes where id = pg_temp.id('Q2')$q$) = 0
  and pg_temp.rows_changed($q$update public.quiz_questions set prompt = 'hackeado' where quiz_id = pg_temp.id('Q1')$q$) = 0
  and pg_temp.rows_changed($q$delete from public.quiz_questions where quiz_id = pg_temp.id('Q1')$q$) = 0,
  'Q7. El instructor ajeno pudo escribir en cuestionarios de otra materia');
-- Ni siquiera mover un cuestionario propio a una clase ajena
select pg_temp.expect(
  pg_temp.state($q$update public.quizzes set lesson_id = pg_temp.id('L1') where id = pg_temp.id('Q5')$q$) = '42501',
  'Q7. El instructor no debía mover su cuestionario a una clase ajena');
-- Contestar el de otra materia pide acceso como a cualquiera
select pg_temp.expect(public.quiz_for_attempt(pg_temp.id('Q1')) = '{"ok": false, "reason": "no_access"}'::jsonb
  and public.submit_quiz_attempt(pg_temp.id('Q1'), '{}'::jsonb) = '{"ok": false, "reason": "no_access"}'::jsonb
  and public.lesson_quizzes(pg_temp.id('L1')) = '{"ok": false, "reason": "no_access"}'::jsonb,
  'Q7. El instructor ajeno no debía contestar ni listar lo de otra materia');
rollback;

begin;
select pg_temp.as_user('in1');
select pg_temp.expect(
  (select count(*) from public.quiz_questions where quiz_id = pg_temp.id('Q1')) = 5
  and exists (select 1 from public.quizzes where id = pg_temp.id('Q2')),
  'Q7. El instructor dueño debía leer sus preguntas y su borrador');
-- Puede abrir su borrador y ver la correcta de sus preguntas
select pg_temp.expect((public.quiz_for_attempt(pg_temp.id('Q2')) ->> 'ok') = 'true',
  'Q7. El instructor dueño debía abrir su borrador');
-- Crea un cuestionario con preguntas y lo publica. El contador sube
insert into public.quizzes (id, lesson_id, title) values (pg_temp.id('Qn'), pg_temp.id('L1'), 'C3 Nuevo');
insert into public.quiz_questions (quiz_id, position, kind, prompt, options, correct, bias_tags)
  values (pg_temp.id('Qn'), 1, 'single', 'C3 nueva', '[{"id":"a","text":"A"},{"id":"b","text":"B"}]', '["a"]',
    '[{"tag":"anclaje","ai_generated":false}]');
select pg_temp.expect((select question_count from public.quizzes where id = pg_temp.id('Qn')) = 1,
  'Q7. El contador debía subir al crear una pregunta');
update public.quizzes set status = 'published', time_limit_seconds = 600 where id = pg_temp.id('Qn');
select pg_temp.expect((select status from public.quizzes where id = pg_temp.id('Qn')) = 'published',
  'Q7. El instructor dueño debía publicar su cuestionario');
-- Lo publicado no vuelve a borrador, no se borra, no cambia de lugar. No escribe el contador ni la llave de carga
select pg_temp.expect(
  pg_temp.state($q$update public.quizzes set status = 'draft' where id = pg_temp.id('Qn')$q$) = '42501'
  and pg_temp.state($q$delete from public.quizzes where id = pg_temp.id('Qn')$q$) = '42501'
  and pg_temp.state($q$update public.quizzes set lesson_id = pg_temp.id('L2') where id = pg_temp.id('Qn')$q$) = '42501'
  and pg_temp.state($q$update public.quizzes set question_count = 99 where id = pg_temp.id('Qn')$q$) = '42501'
  and pg_temp.state($q$update public.quizzes set legacy_key = 'x' where id = pg_temp.id('Qn')$q$) = '42501'
  and pg_temp.state($q$insert into public.quiz_questions (quiz_id, kind, prompt, options, correct, legacy_key)
    values (pg_temp.id('Qn'), 'true_false', 'x', '[]', '["true"]', 'y')$q$) = '42501'
  and pg_temp.state($q$update public.quizzes set status = 'hidden' where id = pg_temp.id('Qn')$q$) = 'ok',
  'Q7. Las reglas de lo publicado no se cumplieron para el instructor dueño');
-- Puede esconderlo y puede crear de bloque y de materia dentro de lo suyo
select pg_temp.expect(
  pg_temp.state($q$insert into public.quizzes (block_id, title) values (pg_temp.id('B2'), 'C3 de bloque nuevo')$q$) = 'ok'
  and pg_temp.state($q$insert into public.quizzes (subject_id, title) values (pg_temp.id('S1'), 'C3 de materia nueva')$q$) = 'ok',
  'Q7. El instructor dueño debía crear cuestionarios de bloque y de materia');
rollback;

begin;
select pg_temp.as_user('adm');
select pg_temp.expect(
  (select count(*) from public.quiz_questions where quiz_id = any (pg_temp.qids())) = 14
  and (select count(*) from public.quizzes where id = any (pg_temp.qids())) = 10,
  'Q7. El admin debía leer todas las preguntas y todos los cuestionarios');
select pg_temp.expect(
  pg_temp.state($q$insert into public.quizzes (id, lesson_id, title, legacy_key) values (pg_temp.id('Qadm'), pg_temp.id('L4'), 'C3 admin', 'c3-clave')$q$) = 'ok',
  'Q7. El admin debía crear un cuestionario con su llave de carga');
rollback;

-- Sin sesión. La vitrina publicada, sin llave de carga ni preguntas
begin;
select pg_temp.as_anon();
select pg_temp.expect(
  exists (select 1 from public.quizzes where id = pg_temp.id('Q1'))
  and exists (select 1 from public.quizzes where id = pg_temp.id('Q3'))
  and exists (select 1 from public.quizzes where id = pg_temp.id('Q4'))
  and not exists (select 1 from public.quizzes where id = pg_temp.id('Q2'))
  and not exists (select 1 from public.quizzes where id = pg_temp.id('Q7')),
  'Q7. Sin sesión debía verse lo publicado, no el borrador ni lo escondido');
select pg_temp.expect(
  pg_temp.state('select count(*) from public.quiz_questions') = '42501'
  and pg_temp.state('select legacy_key from public.quizzes') = '42501'
  and pg_temp.state($q$insert into public.quizzes (lesson_id, title) values (pg_temp.id('L1'), 'x')$q$) = '42501',
  'Q7. anon pudo leer preguntas o escribir cuestionarios');
rollback;

-- ===================================================================== Q8. lesson_quizzes
begin;
select pg_temp.as_user('u2');
select pg_temp.expect(
  pg_temp.titles(public.lesson_quizzes(pg_temp.id('L1')))
    = array['C3 Quiz de mediastino', 'C3 Quiz del bloque', 'C3 Quiz de la materia'],
  'Q8. La lista de la clase 1 debía traer el de clase, el de bloque y el de materia, sin el borrador ni el escondido. Salió ' ||
    pg_temp.titles(public.lesson_quizzes(pg_temp.id('L1')))::text);
select pg_temp.expect(
  (select array_agg(i ->> 'scope' order by n) from jsonb_array_elements(public.lesson_quizzes(pg_temp.id('L1')) -> 'items')
    with ordinality as t(i, n)) = array['lesson', 'block', 'subject']
  and (public.lesson_quizzes(pg_temp.id('L1')) -> 'items' -> 0 ->> 'question_count') = '5'
  and (public.lesson_quizzes(pg_temp.id('L1')) -> 'items' -> 2 ->> 'time_limit_seconds') = '120'
  and public.lesson_quizzes(pg_temp.id('L1'))::text !~ 'EXPLICACION|correct',
  'Q8. Cada renglón debía traer su alcance, su número de preguntas y su tiempo, nunca la correcta');
rollback;
begin;
select pg_temp.as_user('u3');
select pg_temp.expect(pg_temp.titles(public.lesson_quizzes(pg_temp.id('L2'))) = array['C3 Quiz de faringe'],
  'Q8. Con una sola clase solo debía listarse el cuestionario de esa clase');
select pg_temp.expect(
  public.lesson_quizzes(pg_temp.id('L1')) = '{"ok": false, "reason": "no_access"}'::jsonb
  and public.lesson_quizzes(pg_temp.id('L4')) = '{"ok": false, "reason": "no_access"}'::jsonb
  and public.lesson_quizzes(null) = '{"ok": false, "reason": "no_access"}'::jsonb
  and public.lesson_quizzes(pg_temp.id('nada')) = '{"ok": false, "reason": "no_access"}'::jsonb,
  'Q8. Sin acceso a la clase no debía listar');
rollback;
begin;
select pg_temp.as_user('u1');
select pg_temp.expect(pg_temp.titles(public.lesson_quizzes(pg_temp.id('L5'))) = array['C3 Quiz de muestra'],
  'Q8. La clase de muestra debía listar su cuestionario a cualquiera con sesión');
rollback;
begin;
select pg_temp.as_user('in1');
select pg_temp.expect(
  pg_temp.titles(public.lesson_quizzes(pg_temp.id('L1')))
    = array['C3 Quiz de mediastino', 'C3 Quiz escondido', 'C3 Quiz en borrador', 'C3 Quiz del bloque', 'C3 Quiz de la materia'],
  'Q8. El instructor dueño debía ver también el borrador y el escondido. Salió ' ||
    pg_temp.titles(public.lesson_quizzes(pg_temp.id('L1')))::text);
rollback;

\echo 'TODAS LAS PRUEBAS DE CUESTIONARIOS PASARON'
