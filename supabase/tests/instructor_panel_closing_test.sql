-- Pruebas del cierre del panel del instructor (migración 20270209000002_instructor_panel_closing.sql). Usa usuarios,
-- catálogo y cuestionarios propios (prefijo g4c). Los intentos, los inicios y las aperturas solo se agregan, así que todo
-- va en una transacción que se deshace entera
--   P1  permisos y forma de las funciones nuevas y de las que se redefinen, la tabla quiz_openings y sus disparadores, y
--       repetir la migración no cambia nada
--   D1  un borrador que probó el equipo (instructor dueño y admin) se borra y sus intentos e inicios se quedan
--   D2  un intento o un inicio de alumno, o de un instructor que no administra el curso, sigue frenando el borrado
--   D3  borrar una clase en borrador con un cuestionario que probó el equipo, y la que tiene intentos de alumno no
--   D4  un inicio es del equipo si su intento enviado es staff o si se abrió como staff, aunque la cuenta ya no
--       administre el curso. quiz_for_attempt anota staff al abrir el inicio y lo usa al guardar uno vencido
--   H1  abrir un cuestionario publicado sin tiempo deja una apertura del alumno, una sola por hora. Del equipo no
--   H2  al esconderlo queda hidden_at, y quien lo abrió antes lo sigue viendo y lo envía una vez. Nadie más
--   H3  una apertura de después de esconderlo, de hace más de 24 horas o sin acceso a la clase no abre nada
--   H4  al volver a publicarlo se quita hidden_at y abrirlo deja otra apertura
--   H5  una apertura sin tiempo no se vuelve intento fuera de tiempo si después le ponen tiempo límite
--   T1  el disparador de hidden_at al crear y al cambiar el estado
-- La transcripción y la duración al cambiar un video están en video_swap_test.sql (W8 y W9).
-- Una consulta no ve lo que escribe una función volátil llamada en la misma sentencia, por eso cada llamada que escribe
-- va en su propia sentencia y se lee después. Cada bloque falla con un error si algo no cumple
\set ON_ERROR_STOP on

create or replace function pg_temp.id(k text) returns uuid language sql immutable as $$
  select md5('g4c:' || k)::uuid
$$;

create or replace function pg_temp.as_user(k text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', pg_temp.id(k)::text, 'role', 'authenticated', 'aal', 'aal2')::text, true);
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

-- Cuántas aperturas tiene una cuenta en un cuestionario. volatile, para que vea lo que se escribió antes
create or replace function pg_temp.openings(qk text, uk text) returns integer language sql volatile as $$
  select count(*)::integer from public.quiz_openings where quiz_id = pg_temp.id(qk) and user_id = pg_temp.id(uk)
$$;

begin;

-- ===================================================================== P1. Permisos y forma
do $$
declare
  r record;
  n integer := 0;
  v_session constant text[] := array['instr_delete_quiz', 'instr_delete', 'instructor_lesson_transcript',
    'instructor_save_lesson_transcript', 'instructor_publish_lesson_transcript', 'quiz_for_attempt'];
  v_server constant text[] := array['settle_lesson_video', 'restore_lesson_video'];
  v_internal constant text[] := array['quiz_user_manages', 'quiz_has_student_attempts', 'lesson_transcript_video_changed',
    'sync_lesson_video_seconds', 'quiz_user_can_take', 'quizzes_hidden_at'];
begin
  for r in
    select p.oid::regprocedure::text as f, p.proname::text as name, p.proacl, p.prosecdef, p.proconfig
    from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
    where ns.nspname = 'public' and p.proname = any (v_session || v_server || v_internal)
  loop
    n := n + 1;
    if r.proacl is null or exists (select 1 from aclexplode(r.proacl) a where a.grantee = 0) then
      raise exception 'FALLA P1. public puede ejecutar %', r.f;
    end if;
    if has_function_privilege('anon', r.f, 'execute') then
      raise exception 'FALLA P1. anon puede ejecutar %', r.f;
    end if;
    if has_function_privilege('authenticated', r.f, 'execute') <> (r.name = any (v_session)) then
      raise exception 'FALLA P1. authenticated tiene un permiso equivocado en %', r.f;
    end if;
    if has_function_privilege('service_role', r.f, 'execute') <> (r.name = any (v_server)) then
      raise exception 'FALLA P1. service_role tiene un permiso equivocado en %', r.f;
    end if;
    if not ('search_path=public, pg_temp' = any (coalesce(r.proconfig, array[]::text[]))) then
      raise exception 'FALLA P1. % no tiene search_path fijo', r.f;
    end if;
    -- El disparador corre con los permisos de quien cambia el estado, como quizzes_guard. Las demás son security definer
    if r.prosecdef <> (r.name <> 'quizzes_hidden_at') then
      raise exception 'FALLA P1. % tiene security definer equivocado', r.f;
    end if;
  end loop;
  if n <> 14 then raise exception 'FALLA P1. Se esperaban 14 funciones, una versión de cada una, y hay %', n; end if;
end $$;
-- Las firmas no cambian, y las lecturas siguen siendo stable
select pg_temp.expect(
  to_regprocedure('public.instr_delete_quiz(uuid)') is not null
  and to_regprocedure('public.instr_delete(text, uuid)') is not null
  and to_regprocedure('public.quiz_for_attempt(uuid)') is not null
  and to_regprocedure('public.quiz_user_can_take(uuid, uuid)') is not null
  and to_regprocedure('public.settle_lesson_video(uuid, uuid, text, integer, boolean)') is not null
  and to_regprocedure('public.restore_lesson_video(uuid, uuid, integer, text)') is not null
  and to_regprocedure('public.sync_lesson_video_seconds(uuid)') is not null
  and to_regprocedure('public.instructor_lesson_transcript(uuid, integer)') is not null
  and to_regprocedure('public.instructor_save_lesson_transcript(uuid, integer, jsonb, text)') is not null
  and to_regprocedure('public.instructor_publish_lesson_transcript(uuid, integer, boolean)') is not null
  and (select p.provolatile = 's' from pg_proc p where p.oid = 'public.quiz_user_can_take(uuid, uuid)'::regprocedure)
  and (select p.provolatile = 's' from pg_proc p where p.oid = 'public.quiz_has_student_attempts(uuid)'::regprocedure)
  and (select p.provolatile = 's' from pg_proc p where p.oid = 'public.instructor_lesson_transcript(uuid, integer)'::regprocedure)
  and (select p.provolatile = 'v' from pg_proc p where p.oid = 'public.quiz_for_attempt(uuid)'::regprocedure),
  'P1. Cambió una firma o una lectura dejó de ser stable');
-- Las tres columnas nuevas. staff de los inicios va sin valor por omisión, para que los de antes queden en null
select pg_temp.expect(
  (select format_type(a.atttypid, a.atttypmod) = 'timestamp with time zone' and not a.attnotnull
    from pg_attribute a where a.attrelid = 'public.quizzes'::regclass and a.attname = 'hidden_at' and not a.attisdropped)
  and (select format_type(a.atttypid, a.atttypmod) = 'boolean' and a.attnotnull
      and pg_get_expr(d.adbin, d.adrelid) = 'false'
    from pg_attribute a join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
    where a.attrelid = 'public.lesson_transcripts'::regclass and a.attname = 'video_changed' and not a.attisdropped)
  and (select format_type(a.atttypid, a.atttypmod) = 'boolean' and not a.attnotnull and not a.atthasdef
    from pg_attribute a
    where a.attrelid = 'public.quiz_attempt_starts'::regclass and a.attname = 'staff' and not a.attisdropped),
  'P1. Falta quizzes.hidden_at, lesson_transcripts.video_changed o quiz_attempt_starts.staff con su forma');
-- El disparador de hidden_at y quiz_openings. Con RLS y sin políticas, nadie de la API la escribe y solo el servidor la
-- lee. Sin llaves foráneas, como quiz_attempt_starts, y solo se agrega
select pg_temp.expect(
  (select count(*) = 1 from pg_trigger g join pg_proc p on p.oid = g.tgfoid
    where g.tgrelid = 'public.quizzes'::regclass and g.tgname = 'quizzes_hidden_at' and p.proname = 'quizzes_hidden_at'
      and not g.tgisinternal and g.tgenabled = 'O')
  and (select relrowsecurity from pg_class where oid = 'public.quiz_openings'::regclass)
  and not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'quiz_openings')
  and not has_table_privilege('anon', 'public.quiz_openings', 'select,insert,update,delete,truncate,references,trigger')
  and not has_table_privilege('authenticated', 'public.quiz_openings', 'select,insert,update,delete,truncate,references,trigger')
  and has_table_privilege('service_role', 'public.quiz_openings', 'select')
  and not has_table_privilege('service_role', 'public.quiz_openings', 'insert,update,delete,truncate')
  and not exists (select 1 from pg_constraint c where c.conrelid = 'public.quiz_openings'::regclass and c.contype = 'f')
  and (select count(*) = 2 from pg_trigger g join pg_proc p on p.oid = g.tgfoid
    where g.tgrelid = 'public.quiz_openings'::regclass and p.proname = 'lesson_playback_log_append_only'
      and not g.tgisinternal and g.tgenabled = 'O'),
  'P1. El disparador de hidden_at o los permisos y disparadores de quiz_openings no son los esperados');
savepoint s;
insert into public.quiz_openings (quiz_id, user_id) values (pg_temp.id('QX'), pg_temp.id('ux'));
select pg_temp.expect(
  pg_temp.state('update public.quiz_openings set opened_at = now() - interval ''1 day''') = '42501'
  and pg_temp.state('delete from public.quiz_openings') = '42501'
  and pg_temp.state('truncate public.quiz_openings') = '42501',
  'P1. Una apertura se pudo cambiar, borrar o vaciar');
rollback to savepoint s;

-- Repetir la migración no cambia los permisos, ni deja una versión o un disparador de más
create temp table g4c_acl on commit drop as
  select p.oid, p.proacl from pg_proc p
  where p.pronamespace = 'public'::regnamespace and p.proname = any (array['instr_delete_quiz', 'instr_delete',
    'instructor_lesson_transcript', 'instructor_save_lesson_transcript', 'instructor_publish_lesson_transcript',
    'quiz_for_attempt', 'settle_lesson_video', 'restore_lesson_video', 'quiz_user_manages', 'quiz_has_student_attempts',
    'lesson_transcript_video_changed', 'sync_lesson_video_seconds', 'quiz_user_can_take', 'quizzes_hidden_at']);
create temp table g4c_rel on commit drop as
  select c.relacl from pg_class c where c.oid = 'public.quiz_openings'::regclass;
\ir ../migrations/20270209000002_instructor_panel_closing.sql
select pg_temp.expect(
  (select count(*) = 14 from g4c_acl)
  and not exists (select 1 from g4c_acl a left join pg_proc p on p.oid = a.oid
    where p.oid is null or p.proacl is distinct from a.proacl)
  and (select c.relacl from pg_class c where c.oid = 'public.quiz_openings'::regclass)
    is not distinct from (select relacl from g4c_rel)
  and (select count(*) = 2 from pg_trigger g where g.tgrelid = 'public.quiz_openings'::regclass and not g.tgisinternal)
  and (select count(*) = 1 from pg_trigger g where g.tgrelid = 'public.quizzes'::regclass and g.tgname = 'quizzes_hidden_at'),
  'P1. Repetir la migración cambió permisos o dejó algo de más');

-- ===================================================================== Preparación, como dueño de la base
insert into auth.users (id, email, raw_user_meta_data) values
  (pg_temp.id('adm'), 'g4c-admin@x.mx', '{"alias":"G4C Admin"}'),
  (pg_temp.id('in1'), 'g4c-instructor1@x.mx', '{"alias":"G4C Instructor 1"}'),
  (pg_temp.id('in2'), 'g4c-instructor2@x.mx', '{"alias":"G4C Instructor 2"}'),
  (pg_temp.id('u1'), 'g4c-alumno1@x.mx', '{"alias":"G4C Alumno 1"}'),
  (pg_temp.id('u2'), 'g4c-alumno2@x.mx', '{"alias":"G4C Alumno 2"}'),
  (pg_temp.id('u3'), 'g4c-sin-acceso@x.mx', '{"alias":"G4C Sin acceso"}'),
  -- Administró S1 y hoy es alumno, para D4
  (pg_temp.id('in3'), 'g4c-exinstructor@x.mx', '{"alias":"G4C Ex instructor"}');
update public.user_roles set role = 'admin' where user_id = pg_temp.id('adm');
update public.user_roles set role = 'instructor' where user_id in (pg_temp.id('in1'), pg_temp.id('in2'));

-- S1 de in1, publicado. L1 publicada con un video, para que esconder un cuestionario no la deje vacía. L2 y L3 en
-- borrador
insert into public.subjects (id, slug, title, instructor_id, status, position) values
  (pg_temp.id('S1'), 'g4c-s1', 'G4C Fisiología', pg_temp.id('in1'), 'published', 971);
insert into public.blocks (id, subject_id, slug, title, status, position) values
  (pg_temp.id('B1'), pg_temp.id('S1'), 'g4c-b1', 'G4C Unidad uno', 'published', 1);
insert into public.lessons (id, block_id, title, status, position, is_free_sample, duration_seconds) values
  (pg_temp.id('L1'), pg_temp.id('B1'), 'G4C Clase uno', 'published', 1, false, 600),
  (pg_temp.id('L2'), pg_temp.id('B1'), 'G4C Clase dos en borrador', 'draft', 2, false, null),
  (pg_temp.id('L3'), pg_temp.id('B1'), 'G4C Clase tres en borrador', 'draft', 3, false, null);
insert into public.lesson_assets (lesson_id, kind, part, title, duration_seconds, youtube_id) values
  (pg_temp.id('L1'), 'video', 1, '', 600, 'dQw4w9WgXcQ');

-- Accesos. u1 y u2 todo S1. u3 nada
select public.grant_access(pg_temp.id('u1'), 'subject', pg_temp.id('S1'), '2026-01-01 00:00:00+00', '2030-06-01 00:00:00+00', 'migration');
select public.grant_access(pg_temp.id('u2'), 'subject', pg_temp.id('S1'), '2026-01-01 00:00:00+00', '2030-06-01 00:00:00+00', 'migration');

-- Borradores de L1 que se prueban al borrar (QD1 a QD4), los de L2 y L3, y dos publicados sin tiempo límite (QU y QV)
insert into public.quizzes (id, lesson_id, title, status, time_limit_seconds, position) values
  (pg_temp.id('QD1'), pg_temp.id('L1'), 'G4C Borrador que probó el equipo', 'draft', 120, 1),
  (pg_temp.id('QD2'), pg_temp.id('L1'), 'G4C Borrador con intento de alumno', 'draft', null, 2),
  (pg_temp.id('QD3'), pg_temp.id('L1'), 'G4C Borrador con inicio de alumno', 'draft', 120, 3),
  (pg_temp.id('QD4'), pg_temp.id('L1'), 'G4C Borrador con inicio de otro instructor', 'draft', 120, 4),
  (pg_temp.id('QL2'), pg_temp.id('L2'), 'G4C Borrador de la clase dos', 'draft', null, 1),
  (pg_temp.id('QL3'), pg_temp.id('L3'), 'G4C Borrador de la clase tres', 'draft', null, 1),
  (pg_temp.id('QU'), pg_temp.id('L1'), 'G4C Publicado sin tiempo', 'published', null, 5),
  (pg_temp.id('QV'), pg_temp.id('L1'), 'G4C Otro publicado sin tiempo', 'published', null, 6),
  (pg_temp.id('QD5'), pg_temp.id('L1'), 'G4C Borrador que probó y envió quien ya no administra', 'draft', 120, 10),
  (pg_temp.id('QD6'), pg_temp.id('L1'), 'G4C Borrador que abrió como staff quien ya no administra', 'draft', 120, 11),
  (pg_temp.id('QD7'), pg_temp.id('L1'), 'G4C Borrador que abrió como alumno quien hoy administra', 'draft', 120, 12);
insert into public.quiz_questions (id, quiz_id, position, kind, prompt, options, correct, explanation)
  select pg_temp.id('P-' || q), pg_temp.id(q), 1, 'single', 'G4C Pregunta de ' || q,
    '[{"id":"a","text":"Uno"},{"id":"b","text":"Dos"}]', '["b"]', 'EXPLICACION-SECRETA'
  from unnest(array['QD1', 'QD2', 'QD3', 'QD4', 'QL2', 'QL3', 'QU', 'QV']) as q;

-- Lo que ya contestaron. El instructor dueño y el admin probaron QD1 y QL2. u1 envió QD2 y abrió QD3. in2, que no
-- administra S1, abrió QD4. u2 envió QL3
insert into public.quiz_attempt_starts (id, quiz_id, user_id, started_at) values
  (pg_temp.id('st-in1'), pg_temp.id('QD1'), pg_temp.id('in1'), now() - interval '2 days'),
  (pg_temp.id('st-adm'), pg_temp.id('QD1'), pg_temp.id('adm'), now() - interval '1 day'),
  (pg_temp.id('st-u1'), pg_temp.id('QD3'), pg_temp.id('u1'), now() - interval '1 day'),
  (pg_temp.id('st-in2'), pg_temp.id('QD4'), pg_temp.id('in2'), now() - interval '1 day'),
  (pg_temp.id('st-l2'), pg_temp.id('QL2'), pg_temp.id('in1'), now() - interval '1 day');
insert into public.quiz_attempts (quiz_id, user_id, start_id, staff, elapsed_seconds) values
  (pg_temp.id('QD1'), pg_temp.id('in1'), pg_temp.id('st-in1'), true, 40),
  (pg_temp.id('QD1'), pg_temp.id('adm'), null, true, 30),
  (pg_temp.id('QD2'), pg_temp.id('u1'), null, false, 50),
  (pg_temp.id('QL2'), pg_temp.id('in1'), pg_temp.id('st-l2'), true, 20),
  (pg_temp.id('QL3'), pg_temp.id('u2'), null, false, 60);
-- Para D4, con staff anotado en el inicio. in3 probó QD5 cuando administraba S1, como un inicio de antes de la migración
-- (staff en null) que envió como staff. Abrió QD6 como staff y no lo envió. in1 abrió QD7 como alumno, antes de que el
-- curso fuera suyo, y no lo envió
insert into public.quiz_attempt_starts (id, quiz_id, user_id, started_at, staff) values
  (pg_temp.id('st-ex5'), pg_temp.id('QD5'), pg_temp.id('in3'), now() - interval '2 days', null),
  (pg_temp.id('st-ex6'), pg_temp.id('QD6'), pg_temp.id('in3'), now() - interval '1 day', true),
  (pg_temp.id('st-in1-7'), pg_temp.id('QD7'), pg_temp.id('in1'), now() - interval '1 day', false);
insert into public.quiz_attempts (quiz_id, user_id, start_id, staff, elapsed_seconds) values
  (pg_temp.id('QD5'), pg_temp.id('in3'), pg_temp.id('st-ex5'), true, 70);

-- ===================================================================== D1. El borrador que probó el equipo
select pg_temp.expect(
  public.quiz_user_manages(pg_temp.id('in1'), pg_temp.id('QD1'))
  and public.quiz_user_manages(pg_temp.id('adm'), pg_temp.id('QD1'))
  and not public.quiz_user_manages(pg_temp.id('in2'), pg_temp.id('QD1'))
  and not public.quiz_user_manages(pg_temp.id('u1'), pg_temp.id('QD1'))
  and not public.quiz_user_manages(null, pg_temp.id('QD1'))
  and not public.quiz_user_manages(pg_temp.id('in1'), null)
  and not public.quiz_user_manages(pg_temp.id('in1'), pg_temp.id('no-existe')),
  'D1. quiz_user_manages no siguió la regla de can_manage_quiz');
select pg_temp.expect(
  not public.quiz_has_student_attempts(pg_temp.id('QD1'))
  and public.quiz_has_student_attempts(pg_temp.id('QD2'))
  and public.quiz_has_student_attempts(pg_temp.id('QD3'))
  and public.quiz_has_student_attempts(pg_temp.id('QD4'))
  and not public.quiz_has_student_attempts(pg_temp.id('QL2'))
  and public.quiz_has_student_attempts(pg_temp.id('QL3'))
  and not public.quiz_has_student_attempts(pg_temp.id('QU')),
  'D1. quiz_has_student_attempts contó lo del equipo o dejó de contar lo de un alumno');

savepoint s;
select pg_temp.as_user('in1');
-- El editor ya no lo cuenta y el borrado ahora coincide con él
select pg_temp.expect(not (public.instr_get_quiz(pg_temp.id('QD1')) ->> 'has_attempts')::boolean,
  'D1. El editor contó los intentos del equipo');
select pg_temp.expect(pg_temp.hint(format('select public.instr_delete_quiz(%L::uuid)', pg_temp.id('QD1'))) = 'ok',
  'D1. El instructor dueño no pudo borrar el borrador que solo probó el equipo');
reset role;
select pg_temp.expect(
  not exists (select 1 from public.quizzes where id = pg_temp.id('QD1'))
  and (select count(*) from public.quiz_attempt_starts where quiz_id = pg_temp.id('QD1')) = 2
  and (select count(*) from public.quiz_attempts where quiz_id = pg_temp.id('QD1') and staff) = 2,
  'D1. El borrador no se borró, o se llevó los intentos o los inicios del equipo');
rollback to savepoint s;
-- El admin también
savepoint s;
select pg_temp.as_user('adm');
select pg_temp.expect(pg_temp.hint(format('select public.instr_delete_quiz(%L::uuid)', pg_temp.id('QD1'))) = 'ok',
  'D1. El admin no pudo borrar el borrador que solo probó el equipo');
reset role;
select pg_temp.expect(not exists (select 1 from public.quizzes where id = pg_temp.id('QD1')),
  'D1. El admin no borró el borrador');
rollback to savepoint s;

-- ===================================================================== D2. Lo de un alumno sigue frenando
savepoint s;
select pg_temp.as_user('in1');
select pg_temp.expect(
  pg_temp.hint(format('select public.instr_delete_quiz(%L::uuid)', pg_temp.id('QD2'))) = 'has_attempts'
  and pg_temp.hint(format('select public.instr_delete_quiz(%L::uuid)', pg_temp.id('QD3'))) = 'has_attempts'
  and pg_temp.hint(format('select public.instr_delete_quiz(%L::uuid)', pg_temp.id('QD4'))) = 'has_attempts',
  'D2. Un borrador con un intento o un inicio de alguien que no administra el curso se borró');
-- Lo ajeno sigue contestando igual que lo que no existe
reset role;
select pg_temp.as_user('in2');
select pg_temp.expect(pg_temp.hint(format('select public.instr_delete_quiz(%L::uuid)', pg_temp.id('QD1'))) = 'not_found',
  'D2. Otro instructor borró un borrador ajeno');
reset role;
select pg_temp.expect(
  (select count(*) from public.quizzes where id in (pg_temp.id('QD1'), pg_temp.id('QD2'), pg_temp.id('QD3'), pg_temp.id('QD4'))) = 4,
  'D2. Se borró un borrador que debía quedarse');
rollback to savepoint s;

-- ===================================================================== D3. Borrar una clase en borrador
savepoint s;
select pg_temp.as_user('in1');
select pg_temp.expect(pg_temp.hint(format('select public.instr_delete(''lesson'', %L::uuid)', pg_temp.id('L2'))) = 'ok',
  'D3. No se pudo borrar la clase en borrador cuyo cuestionario solo probó el equipo');
select pg_temp.expect(
  pg_temp.hint(format('select public.instr_delete(''lesson'', %L::uuid)', pg_temp.id('L3'))) = 'has_attempts',
  'D3. Se borró una clase con un cuestionario que contestó un alumno');
reset role;
select pg_temp.expect(
  not exists (select 1 from public.lessons where id = pg_temp.id('L2'))
  and not exists (select 1 from public.quizzes where id = pg_temp.id('QL2'))
  and (select count(*) from public.quiz_attempt_starts where quiz_id = pg_temp.id('QL2')) = 1
  and (select count(*) from public.quiz_attempts where quiz_id = pg_temp.id('QL2')) = 1
  and exists (select 1 from public.lessons where id = pg_temp.id('L3'))
  and exists (select 1 from public.quizzes where id = pg_temp.id('QL3')),
  'D3. Borrar la clase no dejó lo esperado');
rollback to savepoint s;

-- ===================================================================== D4. El inicio dice si era del equipo
-- in3 ya no administra S1, pero su inicio enviado como staff (QD5) y el que abrió como staff (QD6) siguen siendo del
-- equipo. El que in1 abrió como alumno (QD7) sigue contando aunque hoy administre el curso
select pg_temp.expect(
  not public.quiz_user_manages(pg_temp.id('in3'), pg_temp.id('QD5'))
  and public.quiz_user_manages(pg_temp.id('in1'), pg_temp.id('QD7'))
  and not public.quiz_has_student_attempts(pg_temp.id('QD5'))
  and not public.quiz_has_student_attempts(pg_temp.id('QD6'))
  and public.quiz_has_student_attempts(pg_temp.id('QD7')),
  'D4. Un inicio del equipo de quien ya no administra el curso contó como de alumno, o uno abierto como alumno dejó de contar');
savepoint s;
select pg_temp.as_user('in1');
select pg_temp.expect(
  pg_temp.hint(format('select public.instr_delete_quiz(%L::uuid)', pg_temp.id('QD5'))) = 'ok'
  and pg_temp.hint(format('select public.instr_delete_quiz(%L::uuid)', pg_temp.id('QD6'))) = 'ok'
  and pg_temp.hint(format('select public.instr_delete_quiz(%L::uuid)', pg_temp.id('QD7'))) = 'has_attempts',
  'D4. El borrado no siguió el staff de los inicios');
reset role;
select pg_temp.expect(
  not exists (select 1 from public.quizzes where id in (pg_temp.id('QD5'), pg_temp.id('QD6')))
  and exists (select 1 from public.quizzes where id = pg_temp.id('QD7'))
  and (select count(*) from public.quiz_attempt_starts where quiz_id in (pg_temp.id('QD5'), pg_temp.id('QD6'))) = 2
  and (select count(*) from public.quiz_attempts where quiz_id = pg_temp.id('QD5') and staff) = 1,
  'D4. Borrar los borradores no dejó lo esperado, o se llevó sus inicios o su intento');
rollback to savepoint s;
-- quiz_for_attempt anota staff en el inicio que abre. El instructor dueño en un borrador con tiempo lo abre como staff
savepoint s;
select pg_temp.as_user('in1');
select pg_temp.expect((public.quiz_for_attempt(pg_temp.id('QD6')) ->> 'attempt_id') is not null,
  'D4. El instructor no abrió un inicio en QD6');
reset role;
select pg_temp.expect(
  (select count(*) = 1 and bool_and(staff) from public.quiz_attempt_starts
    where quiz_id = pg_temp.id('QD6') and user_id = pg_temp.id('in1')),
  'D4. El inicio que abrió el instructor no quedó anotado como staff');
rollback to savepoint s;
-- Y al guardar el inicio vencido de QD7 como intento fuera de tiempo usa el staff de ese inicio, no el rol de hoy. El
-- inicio nuevo sí es staff
savepoint s;
select pg_temp.as_user('in1');
select pg_temp.expect((public.quiz_for_attempt(pg_temp.id('QD7')) ->> 'attempt_id') is not null,
  'D4. El instructor no abrió un inicio en QD7');
reset role;
select pg_temp.expect(
  (select count(*) = 1 and bool_and(late and not staff) from public.quiz_attempts
    where start_id = pg_temp.id('st-in1-7'))
  and (select count(*) = 1 and bool_and(staff) from public.quiz_attempt_starts
    where quiz_id = pg_temp.id('QD7') and user_id = pg_temp.id('in1') and id <> pg_temp.id('st-in1-7'))
  and public.quiz_has_student_attempts(pg_temp.id('QD7')),
  'D4. El inicio vencido se guardó con el rol de hoy, o el inicio nuevo no quedó como staff');
rollback to savepoint s;

-- ===================================================================== H1. La apertura del alumno
select pg_temp.as_user('u1');
create temp table g4c_h1 on commit drop as select public.quiz_for_attempt(pg_temp.id('QU')) as r;
reset role;
select pg_temp.expect(
  (select (r ->> 'ok')::boolean and r -> 'attempt_id' = 'null'::jsonb and r -> 'seconds_left' = 'null'::jsonb
    and jsonb_array_length(r -> 'questions') = 1 and r::text !~ 'SECRETA|"correct"' from g4c_h1),
  'H1. La respuesta de un cuestionario sin tiempo cambió. Salió ' || (select r::text from g4c_h1));
select pg_temp.expect(pg_temp.openings('QU', 'u1') = 1
    and (select count(*) from public.quiz_attempt_starts where quiz_id = pg_temp.id('QU')) = 0,
  'H1. Abrir un cuestionario sin tiempo debía dejar una apertura y ningún inicio');
-- Recargar la página dentro de la hora no deja otra
select pg_temp.as_user('u1');
select pg_temp.expect((public.quiz_for_attempt(pg_temp.id('QU')) ->> 'ok')::boolean, 'H1. No se pudo volver a abrir');
reset role;
select pg_temp.expect(pg_temp.openings('QU', 'u1') = 1, 'H1. Volver a abrirlo dejó otra apertura');
-- Una apertura de hace más de una hora sin envío ya no se reusa
savepoint s;
insert into public.quiz_openings (quiz_id, user_id, opened_at) values
  (pg_temp.id('QV'), pg_temp.id('u2'), now() - interval '2 hours');
select pg_temp.as_user('u2');
select pg_temp.expect((public.quiz_for_attempt(pg_temp.id('QV')) ->> 'ok')::boolean, 'H1. u2 no pudo abrir QV');
reset role;
select pg_temp.expect(pg_temp.openings('QV', 'u2') = 2, 'H1. Una apertura de hace dos horas se reusó');
rollback to savepoint s;
-- El equipo lo abre sin dejar apertura, y quien no tiene acceso no lo abre
select pg_temp.as_user('in1');
select pg_temp.expect((public.quiz_for_attempt(pg_temp.id('QU')) ->> 'ok')::boolean, 'H1. El instructor no pudo abrirlo');
reset role;
select pg_temp.as_user('adm');
select pg_temp.expect((public.quiz_for_attempt(pg_temp.id('QU')) ->> 'ok')::boolean, 'H1. El admin no pudo abrirlo');
reset role;
select pg_temp.as_user('u3');
select pg_temp.expect(public.quiz_for_attempt(pg_temp.id('QU')) = '{"ok": false, "reason": "no_access"}'::jsonb,
  'H1. Quien no tiene acceso lo abrió');
reset role;
select pg_temp.expect(
  pg_temp.openings('QU', 'in1') = 0 and pg_temp.openings('QU', 'adm') = 0 and pg_temp.openings('QU', 'u3') = 0,
  'H1. El equipo o alguien sin acceso dejó una apertura');
-- Nadie de la API la lee
select pg_temp.as_user('u1');
select pg_temp.expect(pg_temp.state('select * from public.quiz_openings') = '42501',
  'H1. Un alumno leyó las aperturas');
reset role;

-- ===================================================================== H2. Se esconde a medio intento
select pg_temp.expect((select hidden_at is null from public.quizzes where id = pg_temp.id('QU')),
  'H2. Un cuestionario publicado no debía tener hidden_at');
select pg_temp.as_user('in1');
select pg_temp.expect(public.instr_set_quiz_status(pg_temp.id('QU'), 'hidden') = 'hidden', 'H2. No se pudo esconder');
reset role;
select pg_temp.expect((select status = 'hidden' and hidden_at = now() from public.quizzes where id = pg_temp.id('QU')),
  'H2. Al esconderlo debía quedar hidden_at');
-- Solo quien lo abrió antes. u2 tiene acceso pero no lo abrió, y u3 no tiene acceso
select pg_temp.expect(
  public.quiz_user_can_take(pg_temp.id('u1'), pg_temp.id('QU'))
  and not public.quiz_user_can_take(pg_temp.id('u2'), pg_temp.id('QU'))
  and not public.quiz_user_can_take(pg_temp.id('u3'), pg_temp.id('QU')),
  'H2. Solo quien lo abrió antes de esconderlo debía poder terminarlo');
select pg_temp.as_user('u1');
create temp table g4c_h2 on commit drop as select public.quiz_for_attempt(pg_temp.id('QU')) as r;
reset role;
select pg_temp.expect(
  (select (r ->> 'ok')::boolean and jsonb_array_length(r -> 'questions') = 1 and r::text !~ 'SECRETA|"correct"'
    from g4c_h2)
  and pg_temp.openings('QU', 'u1') = 1,
  'H2. Quien lo abrió antes debía seguir viéndolo, sin abrir otra apertura. Salió ' || (select r::text from g4c_h2));
select pg_temp.as_user('u2');
select pg_temp.expect(
  public.quiz_for_attempt(pg_temp.id('QU')) = '{"ok": false, "reason": "no_access"}'::jsonb
  and public.submit_quiz_attempt(pg_temp.id('QU'), jsonb_build_object(pg_temp.id('P-QU')::text, 'b'::text))
    = '{"ok": false, "reason": "no_access"}'::jsonb,
  'H2. Un alumno que no lo había abierto lo abrió o lo envió escondido');
reset role;
select pg_temp.expect(pg_temp.openings('QU', 'u2') = 0, 'H2. Un cuestionario escondido dejó una apertura');

-- ===================================================================== H3. Lo que no abre
-- Una apertura de después de esconderlo
savepoint s;
update public.quizzes set hidden_at = now() - interval '1 minute' where id = pg_temp.id('QU');
select pg_temp.expect(not public.quiz_user_can_take(pg_temp.id('u1'), pg_temp.id('QU')),
  'H3. Una apertura de después de esconderlo lo abrió');
rollback to savepoint s;
-- Más de 24 horas, o sin acceso a la clase
savepoint s;
insert into public.quiz_openings (quiz_id, user_id, opened_at) values
  (pg_temp.id('QU'), pg_temp.id('u2'), now() - interval '25 hours'),
  (pg_temp.id('QU'), pg_temp.id('u3'), now() - interval '1 minute');
select pg_temp.expect(
  not public.quiz_user_can_take(pg_temp.id('u2'), pg_temp.id('QU'))
  and not public.quiz_user_can_take(pg_temp.id('u3'), pg_temp.id('QU')),
  'H3. Una apertura de hace más de 24 horas, o sin acceso a la clase, lo abrió');
insert into public.quiz_openings (quiz_id, user_id, opened_at) values
  (pg_temp.id('QU'), pg_temp.id('u2'), now() - interval '23 hours');
select pg_temp.expect(public.quiz_user_can_take(pg_temp.id('u2'), pg_temp.id('QU')),
  'H3. Una apertura de hace 23 horas, antes de esconderlo, debía abrirlo');
rollback to savepoint s;
-- Escondido sin hidden_at, como lo que ya estaba escondido antes de la migración, sigue cerrado
savepoint s;
update public.quizzes set hidden_at = null where id = pg_temp.id('QU');
select pg_temp.expect(not public.quiz_user_can_take(pg_temp.id('u1'), pg_temp.id('QU')),
  'H3. Un escondido sin hidden_at se abrió');
rollback to savepoint s;

-- ===================================================================== H2. Lo envía una vez
select pg_temp.as_user('u1');
create temp table g4c_h2s on commit drop as
  select public.submit_quiz_attempt(pg_temp.id('QU'), jsonb_build_object(pg_temp.id('P-QU')::text, 'b'::text)) as r;
reset role;
select pg_temp.expect(
  (select (r ->> 'ok')::boolean and (r ->> 'score')::numeric = 100 and not (r ->> 'late')::boolean from g4c_h2s),
  'H2. El envío de quien lo abrió antes no se calificó. Salió ' || (select r::text from g4c_h2s));
select pg_temp.expect(
  (select count(*) from public.quiz_attempts
    where quiz_id = pg_temp.id('QU') and user_id = pg_temp.id('u1') and start_id is null and score = 100 and not staff) = 1,
  'H2. El intento enviado no quedó guardado una sola vez');
-- Ya enviado se le cierra
select pg_temp.expect(not public.quiz_user_can_take(pg_temp.id('u1'), pg_temp.id('QU')),
  'H2. Después de enviarlo el cuestionario escondido debía cerrarse');
select pg_temp.as_user('u1');
select pg_temp.expect(
  public.quiz_for_attempt(pg_temp.id('QU')) = '{"ok": false, "reason": "no_access"}'::jsonb
  and public.submit_quiz_attempt(pg_temp.id('QU'), jsonb_build_object(pg_temp.id('P-QU')::text, 'a'::text))
    = '{"ok": false, "reason": "no_access"}'::jsonb,
  'H2. Después de enviarlo se volvió a abrir o recibió otro envío');
reset role;
select pg_temp.expect(
  pg_temp.openings('QU', 'u1') = 1
  and (select count(*) from public.quiz_attempts where quiz_id = pg_temp.id('QU') and user_id = pg_temp.id('u1')) = 1,
  'H2. Lo que siguió al envío dejó otra apertura u otro intento');

-- ===================================================================== H4. Volver a publicarlo
select pg_temp.as_user('in1');
select pg_temp.expect(public.instr_set_quiz_status(pg_temp.id('QU'), 'published') = 'published',
  'H4. No se pudo volver a publicar');
reset role;
select pg_temp.expect((select status = 'published' and hidden_at is null from public.quizzes where id = pg_temp.id('QU')),
  'H4. Al volver a publicarlo debía quitarse hidden_at');
-- La apertura anterior ya tiene un envío después, así que abrirlo deja otra
select pg_temp.as_user('u1');
select pg_temp.expect((public.quiz_for_attempt(pg_temp.id('QU')) ->> 'ok')::boolean, 'H4. Publicado otra vez no se abrió');
reset role;
select pg_temp.expect(pg_temp.openings('QU', 'u1') = 2, 'H4. Abrirlo después de enviar debía dejar otra apertura');

-- ===================================================================== H5. Después le ponen tiempo límite
-- u2 abrió QV sin tiempo hace tres horas y no lo envió. El instructor le pone tiempo. Su apertura no es un inicio, así
-- que no se guarda como intento fuera de tiempo con cero
insert into public.quiz_openings (quiz_id, user_id, opened_at) values
  (pg_temp.id('QV'), pg_temp.id('u2'), now() - interval '3 hours');
select pg_temp.as_user('in1');
select pg_temp.expect(pg_temp.hint(format('select public.instr_update_quiz(%L::uuid, %L, 120)',
    pg_temp.id('QV'), 'G4C Otro publicado, ahora con tiempo')) = 'ok',
  'H5. El instructor no pudo ponerle tiempo límite');
reset role;
select pg_temp.as_user('u2');
create temp table g4c_h5 on commit drop as select public.quiz_for_attempt(pg_temp.id('QV')) as r;
reset role;
select pg_temp.expect(
  (select (r ->> 'ok')::boolean and r ->> 'attempt_id' is not null and (r ->> 'seconds_left')::integer between 115 and 120
    from g4c_h5)
  and (select count(*) from public.quiz_attempts where quiz_id = pg_temp.id('QV') and user_id = pg_temp.id('u2')) = 0
  and (select count(*) = 1 and bool_and(staff is false) from public.quiz_attempt_starts
    where quiz_id = pg_temp.id('QV') and user_id = pg_temp.id('u2'))
  and pg_temp.openings('QV', 'u2') = 1,
  'H5. Una apertura sin tiempo se volvió intento fuera de tiempo, o el intento con tiempo no se abrió. Salió '
    || (select r::text from g4c_h5));

-- ===================================================================== T1. El disparador de hidden_at
insert into public.quizzes (id, lesson_id, title, status, time_limit_seconds, position, hidden_at) values
  (pg_temp.id('QT1'), pg_temp.id('L1'), 'G4C Creado escondido', 'hidden', null, 7, null),
  (pg_temp.id('QT2'), pg_temp.id('L1'), 'G4C Creado escondido con fecha', 'hidden', null, 8, '2027-01-02 00:00:00+00'),
  (pg_temp.id('QT3'), pg_temp.id('L1'), 'G4C Creado publicado con fecha', 'published', null, 9, '2027-01-02 00:00:00+00');
select pg_temp.expect(
  (select hidden_at = now() from public.quizzes where id = pg_temp.id('QT1'))
  and (select hidden_at = '2027-01-02 00:00:00+00' from public.quizzes where id = pg_temp.id('QT2'))
  and (select hidden_at is null from public.quizzes where id = pg_temp.id('QT3')),
  'T1. Al crear, hidden_at debía ir solo en lo escondido');
-- Cambiar otra cosa, o poner el mismo estado, no la toca
update public.quizzes set title = 'G4C Creado escondido con otro título' where id = pg_temp.id('QT2');
update public.quizzes set status = 'hidden' where id = pg_temp.id('QT2');
select pg_temp.expect((select hidden_at = '2027-01-02 00:00:00+00' from public.quizzes where id = pg_temp.id('QT2')),
  'T1. Cambiar el título o repetir el estado movió hidden_at');
update public.quizzes set status = 'published' where id = pg_temp.id('QT2');
select pg_temp.expect((select hidden_at is null from public.quizzes where id = pg_temp.id('QT2')),
  'T1. Publicar debía quitar hidden_at');
update public.quizzes set status = 'hidden' where id = pg_temp.id('QT3');
select pg_temp.expect((select hidden_at = now() from public.quizzes where id = pg_temp.id('QT3')),
  'T1. Esconder debía poner hidden_at');

rollback;

\echo 'TODAS LAS PRUEBAS DEL CIERRE DEL PANEL DEL INSTRUCTOR PASARON'
