-- Pruebas de los arreglos del panel del instructor (migración 20270122000001_instructor_fixes.sql). Usa usuarios,
-- catálogo y cuestionarios propios (prefijo f1). Los intentos solo se agregan, así que todo va en una transacción que
-- se deshace entera, y cada caso en un punto de guardado que también regresa el rol
--   P1  permisos y forma de las tres funciones que se redefinen, y repetir la migración no los cambia
--   H1  un cuestionario escondido ya no se lista, no abre su pantalla de inicio, no da preguntas y no recibe envíos
--   H2  el intento con tiempo que ya corría se retoma y se envía una vez, sin abrir otro. Solo el de su dueño
--   H3  un inicio vencido no abre nada ni deja un intento fuera de tiempo
--   H4  las calificaciones de antes se conservan en Mis calificaciones, con can_open en falso
--   H5  quien administra el cuestionario lo sigue viendo y abriendo. Otro instructor no
--   H6  al volver a publicarlo se abre otra vez, y el cuestionario publicado de una clase escondida sigue abierto
--   A1  el avance de Mis alumnos cuenta el video visto al 90 por ciento o la marca de clase vista, una vez por clase y
--       solo en clases con acceso vigente
--   W1  retirar de aprobación una clase, una unidad y un curso, con lo pending que llevan dentro y nada más
--   W2  lo que no está pending no se retira, y quién no puede
--   W3  lo retirado se puede volver a enviar, y el administrador ya no lo aprueba mientras sea borrador
-- Una consulta no ve lo que escribe una función volátil llamada en la misma sentencia, por eso cada llamada que escribe
-- va en su propia sentencia y se lee después. Cada bloque falla con un error si algo no cumple
\set ON_ERROR_STOP on

create or replace function pg_temp.id(k text) returns uuid language sql immutable as $$
  select md5('f1:' || k)::uuid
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

-- Los títulos de una lista de cuestionarios en el orden en que salen. lesson_quizzes los trae en items y
-- my_quiz_grades en quizzes
create or replace function pg_temp.titles(r jsonb) returns text[] language sql as $$
  select coalesce(array_agg(i.v ->> 'title' order by i.n), array[]::text[])
  from jsonb_array_elements(coalesce(r -> 'items', r -> 'quizzes', '[]'::jsonb)) with ordinality as i(v, n)
$$;

-- El renglón de un cuestionario en my_quiz_grades
create or replace function pg_temp.grade(r jsonb, qk text) returns jsonb language sql as $$
  select e from jsonb_array_elements(coalesce(r -> 'quizzes', '[]'::jsonb)) e where e ->> 'id' = pg_temp.id(qk)::text
$$;

-- El estado de una clase, una unidad o un curso de este archivo. Se llama como dueño de la base, después de reset role
create or replace function pg_temp.st(k text) returns text language sql as $$
  select coalesce(
    (select l.status from public.lessons l where l.id = pg_temp.id(k)),
    (select b.status from public.blocks b where b.id = pg_temp.id(k)),
    (select s.status from public.subjects s where s.id = pg_temp.id(k)))
$$;

begin;

-- ===================================================================== Preparación, como dueño de la base
insert into auth.users (id, email, raw_user_meta_data) values
  (pg_temp.id('adm'), 'f1-admin@x.mx', '{"alias":"F1 Admin"}'),
  (pg_temp.id('in1'), 'f1-instructor1@x.mx', '{"alias":"F1 Instructor 1"}'),
  (pg_temp.id('in2'), 'f1-instructor2@x.mx', '{"alias":"F1 Instructor 2"}'),
  (pg_temp.id('u1'), 'f1-alumno1@x.mx', '{"alias":"F1 Alumno 1"}'),
  (pg_temp.id('u2'), 'f1-alumno2@x.mx', '{"alias":"F1 Alumno 2"}'),
  (pg_temp.id('u3'), 'f1-sin-acceso@x.mx', '{"alias":"F1 Sin acceso"}'),
  (pg_temp.id('u4'), 'f1-una-clase@x.mx', '{"alias":"F1 Una clase"}');
update public.user_roles set role = 'admin' where user_id = pg_temp.id('adm');
update public.user_roles set role = 'instructor' where user_id in (pg_temp.id('in1'), pg_temp.id('in2'));

-- S1 de in1, publicado, con una unidad y tres clases. L1 con video de 600 segundos, L2 sin video y L3 escondida.
-- S3 de in1, todo en espera de aprobación. B31 con dos clases pending y una en borrador, B32 con una clase pending y
-- B33 en borrador con una clase en borrador.
-- S4 de in1, publicado. B41 publicada con una clase publicada y una pending (con video, para poder reenviarla). B42
-- pending con una clase pending.
-- S5 de in2, en espera de aprobación
insert into public.subjects (id, slug, title, instructor_id, status, position) values
  (pg_temp.id('S1'), 'f1-s1', 'F1 Fisiología', pg_temp.id('in1'), 'published', 961),
  (pg_temp.id('S3'), 'f1-s3', 'F1 Curso nuevo', pg_temp.id('in1'), 'pending', 963),
  (pg_temp.id('S4'), 'f1-s4', 'F1 Curso publicado', pg_temp.id('in1'), 'published', 964),
  (pg_temp.id('S5'), 'f1-s5', 'F1 Curso ajeno', pg_temp.id('in2'), 'pending', 965);
insert into public.blocks (id, subject_id, slug, title, status, position) values
  (pg_temp.id('B1'), pg_temp.id('S1'), 'f1-b1', 'F1 Unidad uno', 'published', 1),
  (pg_temp.id('B31'), pg_temp.id('S3'), 'f1-b31', 'F1 Unidad 31', 'pending', 1),
  (pg_temp.id('B32'), pg_temp.id('S3'), 'f1-b32', 'F1 Unidad 32', 'pending', 2),
  (pg_temp.id('B33'), pg_temp.id('S3'), 'f1-b33', 'F1 Unidad 33', 'draft', 3),
  (pg_temp.id('B41'), pg_temp.id('S4'), 'f1-b41', 'F1 Unidad 41', 'published', 1),
  (pg_temp.id('B42'), pg_temp.id('S4'), 'f1-b42', 'F1 Unidad 42', 'pending', 2),
  (pg_temp.id('B51'), pg_temp.id('S5'), 'f1-b51', 'F1 Unidad 51', 'pending', 1);
insert into public.lessons (id, block_id, title, status, position, is_free_sample, duration_seconds) values
  (pg_temp.id('L1'), pg_temp.id('B1'), 'F1 Clase uno', 'published', 1, false, 600),
  (pg_temp.id('L2'), pg_temp.id('B1'), 'F1 Clase dos', 'published', 2, false, null),
  (pg_temp.id('L3'), pg_temp.id('B1'), 'F1 Clase tres escondida', 'hidden', 3, false, null),
  (pg_temp.id('L311'), pg_temp.id('B31'), 'F1 Clase 311', 'pending', 1, false, null),
  (pg_temp.id('L312'), pg_temp.id('B31'), 'F1 Clase 312', 'pending', 2, false, null),
  (pg_temp.id('L313'), pg_temp.id('B31'), 'F1 Clase 313', 'draft', 3, false, null),
  (pg_temp.id('L321'), pg_temp.id('B32'), 'F1 Clase 321', 'pending', 1, false, null),
  (pg_temp.id('L331'), pg_temp.id('B33'), 'F1 Clase 331', 'draft', 1, false, null),
  (pg_temp.id('L411'), pg_temp.id('B41'), 'F1 Clase 411', 'published', 1, false, null),
  (pg_temp.id('L412'), pg_temp.id('B41'), 'F1 Clase 412', 'pending', 2, false, null),
  (pg_temp.id('L421'), pg_temp.id('B42'), 'F1 Clase 421', 'pending', 1, false, null),
  (pg_temp.id('L511'), pg_temp.id('B51'), 'F1 Clase 511', 'pending', 1, false, null);
insert into public.lesson_assets (lesson_id, kind, part, title, duration_seconds, bunny_video_id, youtube_id) values
  (pg_temp.id('L1'), 'video', 1, '', 600, 'f1f1f1f1-0000-4000-8000-000000000001', null),
  -- Publicar una clase pide al menos un archivo o un video. L411 y L412 lo traen para poder volver a publicarlas
  (pg_temp.id('L411'), 'video', 1, '', null, null, 'dQw4w9WgXcQ'),
  (pg_temp.id('L412'), 'video', 1, '', null, null, 'dQw4w9WgXcQ');

-- Accesos. u1 y u2 todo S1. u4 solo la clase 1. u3 nada
select public.grant_access(pg_temp.id('u1'), 'subject', pg_temp.id('S1'), '2026-01-01 00:00:00+00', '2030-06-01 00:00:00+00', 'migration');
select public.grant_access(pg_temp.id('u2'), 'subject', pg_temp.id('S1'), '2026-01-01 00:00:00+00', '2030-06-01 00:00:00+00', 'migration');
select public.grant_access(pg_temp.id('u4'), 'lesson', pg_temp.id('L1'), '2026-01-01 00:00:00+00', '2030-06-01 00:00:00+00', 'migration');

-- Cuestionarios de la clase 1. QP publicado. QH escondido sin tiempo. QT escondido con dos minutos. QD en borrador.
-- QB de la unidad, escondido. QL3 publicado, de la clase escondida
insert into public.quizzes (id, lesson_id, block_id, subject_id, title, status, time_limit_seconds, position) values
  (pg_temp.id('QP'), pg_temp.id('L1'), null, null, 'F1 Quiz publicado', 'published', null, 1),
  (pg_temp.id('QH'), pg_temp.id('L1'), null, null, 'F1 Quiz escondido', 'hidden', null, 2),
  (pg_temp.id('QT'), pg_temp.id('L1'), null, null, 'F1 Quiz escondido con tiempo', 'hidden', 120, 3),
  (pg_temp.id('QD'), pg_temp.id('L1'), null, null, 'F1 Quiz en borrador', 'draft', null, 5),
  (pg_temp.id('QB'), null, pg_temp.id('B1'), null, 'F1 Quiz de la unidad escondido', 'hidden', null, 1),
  (pg_temp.id('QL3'), pg_temp.id('L3'), null, null, 'F1 Quiz de la clase escondida', 'published', null, 1);
insert into public.quiz_questions (id, quiz_id, position, kind, prompt, options, correct, explanation)
  select pg_temp.id('P-' || q), pg_temp.id(q), 1, 'single', 'F1 Pregunta de ' || q,
    '[{"id":"a","text":"Uno"},{"id":"b","text":"Dos"}]', '["b"]', 'EXPLICACION-SECRETA'
  from unnest(array['QP', 'QH', 'QT', 'QD', 'QB', 'QL3']) as q;

-- ===================================================================== P1. Permisos y forma
do $$
declare
  r record;
  n integer := 0;
  v_session constant text[] := array['instr_students', 'instr_set_status'];
  v_internal constant text[] := array['quiz_user_can_take'];
begin
  for r in
    select p.oid::regprocedure::text as f, p.proname::text as name, p.proacl, p.prosecdef
    from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
    where ns.nspname = 'public' and p.proname = any (v_session || v_internal)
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
    if has_function_privilege('service_role', r.f, 'execute') then
      raise exception 'FALLA P1. service_role puede ejecutar %', r.f;
    end if;
    if not r.prosecdef or not exists (
      select 1 from pg_proc q, unnest(q.proconfig) c where q.oid = r.f::regprocedure and c = 'search_path=public, pg_temp') then
      raise exception 'FALLA P1. % no es security definer con search_path fijo', r.f;
    end if;
  end loop;
  if n <> 3 then raise exception 'FALLA P1. Se esperaban 3 funciones y hay %', n; end if;
end $$;
-- La firma y las columnas de instr_students no cambian, y las otras dos siguen con una sola versión
select pg_temp.expect(
  to_regprocedure('public.instr_students(uuid, integer, integer)') is not null
  and to_regprocedure('public.instr_set_status(text, uuid, text)') is not null
  and to_regprocedure('public.quiz_user_can_take(uuid, uuid)') is not null
  and (select count(*) = 3 from pg_proc p where p.pronamespace = 'public'::regnamespace
    and p.proname in ('instr_students', 'instr_set_status', 'quiz_user_can_take'))
  and (select p.provolatile = 's' from pg_proc p where p.oid = 'public.quiz_user_can_take(uuid, uuid)'::regprocedure)
  and (select p.provolatile = 's' from pg_proc p where p.oid = 'public.instr_students(uuid, integer, integer)'::regprocedure),
  'P1. Cambió la firma de una función, quedó una versión de más o una lectura dejó de ser stable');

-- Repetir la migración no cambia los permisos
create temp table f1acl on commit drop as
  select p.oid, p.proacl from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
  where ns.nspname = 'public' and p.proname in ('instr_students', 'instr_set_status', 'quiz_user_can_take');
\ir ../migrations/20270122000001_instructor_fixes.sql
select pg_temp.expect(
  (select count(*) = 3 from f1acl)
  and not exists (select 1 from f1acl a join pg_proc p on p.oid = a.oid where p.proacl is distinct from a.proacl),
  'P1. Repetir la migración cambió permisos');

-- ===================================================================== H1. Escondido, cerrado al alumno
-- La regla, llamada como dueño de la base. Publicado sí, escondido y borrador no, y sin datos tampoco
select pg_temp.expect(
  public.quiz_user_can_take(pg_temp.id('u1'), pg_temp.id('QP'))
  and not public.quiz_user_can_take(pg_temp.id('u1'), pg_temp.id('QH'))
  and not public.quiz_user_can_take(pg_temp.id('u1'), pg_temp.id('QT'))
  and not public.quiz_user_can_take(pg_temp.id('u1'), pg_temp.id('QD'))
  and not public.quiz_user_can_take(pg_temp.id('u1'), pg_temp.id('QB'))
  and not public.quiz_user_can_take(pg_temp.id('u3'), pg_temp.id('QP'))
  and not public.quiz_user_can_take(null, pg_temp.id('QP'))
  and not public.quiz_user_can_take(pg_temp.id('u1'), null)
  and not public.quiz_user_can_take(pg_temp.id('u1'), pg_temp.id('no-existe')),
  'H1. quiz_user_can_take no dio lo publicado como abierto y lo demás como cerrado');

savepoint s;
select pg_temp.as_user('u1');
select pg_temp.expect(
  pg_temp.titles(public.lesson_quizzes(pg_temp.id('L1'))) = array['F1 Quiz publicado'],
  'H1. La clase debía listar solo el cuestionario publicado. Salió '
    || pg_temp.titles(public.lesson_quizzes(pg_temp.id('L1')))::text);
select pg_temp.expect(
  public.quiz_overview(pg_temp.id('QH')) = '{"ok": false, "reason": "no_access"}'::jsonb
  and public.quiz_overview(pg_temp.id('QT')) = '{"ok": false, "reason": "no_access"}'::jsonb
  and public.quiz_overview(pg_temp.id('QB')) = '{"ok": false, "reason": "no_access"}'::jsonb
  and (public.quiz_overview(pg_temp.id('QP')) ->> 'ok')::boolean,
  'H1. La pantalla de inicio de un cuestionario escondido debía contestar no_access');
select pg_temp.expect(
  public.quiz_for_attempt(pg_temp.id('QH')) = '{"ok": false, "reason": "no_access"}'::jsonb
  and public.quiz_for_attempt(pg_temp.id('QT')) = '{"ok": false, "reason": "no_access"}'::jsonb
  and public.quiz_for_attempt(pg_temp.id('QB')) = '{"ok": false, "reason": "no_access"}'::jsonb,
  'H1. Un cuestionario escondido dio sus preguntas a un alumno');
select pg_temp.expect(
  public.submit_quiz_attempt(pg_temp.id('QH'), jsonb_build_object(pg_temp.id('P-QH')::text, 'b'::text))
    = '{"ok": false, "reason": "no_access"}'::jsonb
  and public.submit_quiz_attempt(pg_temp.id('QB'), jsonb_build_object(pg_temp.id('P-QB')::text, 'b'::text))
    = '{"ok": false, "reason": "no_access"}'::jsonb,
  'H1. Un cuestionario escondido recibió un envío de un alumno');
reset role;
-- Nada quedó escrito. Ni un inicio del cuestionario con tiempo ni un intento
select pg_temp.expect(
  (select count(*) from public.quiz_attempt_starts where user_id = pg_temp.id('u1')) = 0
  and (select count(*) from public.quiz_attempts where user_id = pg_temp.id('u1')) = 0,
  'H1. Un cuestionario escondido dejó un inicio o un intento');
rollback to savepoint s;

-- ===================================================================== H2. El intento con tiempo que ya corría
savepoint s;
-- u1 abrió QT hace 30 segundos, antes de que se escondiera. u3 también tiene un inicio, pero no tiene acceso a la clase
insert into public.quiz_attempt_starts (id, quiz_id, user_id, started_at) values
  (pg_temp.id('start-u1'), pg_temp.id('QT'), pg_temp.id('u1'), now() - interval '30 seconds'),
  (pg_temp.id('start-u3'), pg_temp.id('QT'), pg_temp.id('u3'), now() - interval '30 seconds');
select pg_temp.expect(
  public.quiz_user_can_take(pg_temp.id('u1'), pg_temp.id('QT'))
  and not public.quiz_user_can_take(pg_temp.id('u2'), pg_temp.id('QT'))
  and not public.quiz_user_can_take(pg_temp.id('u3'), pg_temp.id('QT')),
  'H2. Solo quien tiene un inicio vigente y acceso a la clase debía poder terminar el cuestionario escondido');
-- Lo retoma, con el mismo inicio y lo que le queda de tiempo
select pg_temp.as_user('u1');
create temp table f1_h2 on commit drop as select public.quiz_for_attempt(pg_temp.id('QT')) as r;
create temp table f1_h2o on commit drop as select public.quiz_overview(pg_temp.id('QT')) as r;
create temp table f1_h2l on commit drop as select public.lesson_quizzes(pg_temp.id('L1')) as r;
reset role;
select pg_temp.expect(
  (select (r ->> 'ok')::boolean and r ->> 'attempt_id' = pg_temp.id('start-u1')::text
    and (r ->> 'seconds_left')::integer between 85 and 90
    and jsonb_array_length(r -> 'questions') = 1
    and r::text !~ 'SECRETA|"correct"' from f1_h2),
  'H2. El intento que ya corría debía retomarse con su mismo inicio. Salió ' || (select r::text from f1_h2));
select pg_temp.expect(
  (select r -> 'open' ->> 'attempt_id' = pg_temp.id('start-u1')::text from f1_h2o)
  and (select pg_temp.titles(r) = array['F1 Quiz publicado', 'F1 Quiz escondido con tiempo'] from f1_h2l),
  'H2. La pantalla de inicio y la lista de la clase debían mostrar el intento que sigue abierto');
select pg_temp.expect(
  (select count(*) from public.quiz_attempt_starts
    where quiz_id = pg_temp.id('QT') and user_id = pg_temp.id('u1')) = 1,
  'H2. Retomar un cuestionario escondido abrió otro inicio');
-- Otro alumno con acceso y sin inicio no entra, y el inicio de u3 no le sirve sin acceso a la clase
select pg_temp.as_user('u2');
select pg_temp.expect(
  public.quiz_for_attempt(pg_temp.id('QT')) = '{"ok": false, "reason": "no_access"}'::jsonb
  and public.submit_quiz_attempt(pg_temp.id('QT'), '{}'::jsonb, pg_temp.id('start-u1'))
    = '{"ok": false, "reason": "no_access"}'::jsonb,
  'H2. Un alumno sin inicio propio abrió o envió el cuestionario escondido');
select pg_temp.as_user('u3');
select pg_temp.expect(
  public.quiz_for_attempt(pg_temp.id('QT')) = '{"ok": false, "reason": "no_access"}'::jsonb,
  'H2. Un inicio abierto le sirvió a quien no tiene acceso a la clase');
-- Lo envía una vez
select pg_temp.as_user('u1');
create temp table f1_h2s on commit drop as
  select public.submit_quiz_attempt(pg_temp.id('QT'), jsonb_build_object(pg_temp.id('P-QT')::text, 'b'::text),
    pg_temp.id('start-u1')) as r;
reset role;
select pg_temp.expect(
  (select (r ->> 'ok')::boolean and (r ->> 'score')::numeric = 100 and not (r ->> 'late')::boolean from f1_h2s),
  'H2. El envío del intento que ya corría no se calificó. Salió ' || (select r::text from f1_h2s));
select pg_temp.expect(
  (select count(*) from public.quiz_attempts
    where quiz_id = pg_temp.id('QT') and user_id = pg_temp.id('u1') and start_id = pg_temp.id('start-u1')
      and score = 100 and not late and not staff) = 1,
  'H2. El intento enviado no quedó guardado una sola vez');
-- Ya enviado, el cuestionario se cierra también para u1. Ni lo reabre ni lo envía otra vez
select pg_temp.expect(not public.quiz_user_can_take(pg_temp.id('u1'), pg_temp.id('QT')),
  'H2. Con el inicio ya enviado el cuestionario escondido debía cerrarse');
select pg_temp.as_user('u1');
select pg_temp.expect(
  public.quiz_for_attempt(pg_temp.id('QT')) = '{"ok": false, "reason": "no_access"}'::jsonb
  and public.submit_quiz_attempt(pg_temp.id('QT'), jsonb_build_object(pg_temp.id('P-QT')::text, 'b'::text),
    pg_temp.id('start-u1')) = '{"ok": false, "reason": "no_access"}'::jsonb,
  'H2. Después de enviar, el cuestionario escondido se volvió a abrir o recibió otro envío');
reset role;
select pg_temp.expect(
  (select count(*) from public.quiz_attempt_starts
    where quiz_id = pg_temp.id('QT') and user_id = pg_temp.id('u1')) = 1
  and (select count(*) from public.quiz_attempts
    where quiz_id = pg_temp.id('QT') and user_id = pg_temp.id('u1')) = 1,
  'H2. Quedó un inicio o un intento de más');
rollback to savepoint s;

-- ===================================================================== H3. Un inicio vencido no abre nada
savepoint s;
-- Dos minutos de límite más 30 segundos de gracia son 150. Este inicio lleva 151
insert into public.quiz_attempt_starts (id, quiz_id, user_id, started_at)
  values (pg_temp.id('start-viejo'), pg_temp.id('QT'), pg_temp.id('u1'), now() - interval '151 seconds');
select pg_temp.expect(not public.quiz_user_can_take(pg_temp.id('u1'), pg_temp.id('QT')),
  'H3. Un inicio vencido dejó abierto el cuestionario escondido');
select pg_temp.as_user('u1');
select pg_temp.expect(
  public.quiz_for_attempt(pg_temp.id('QT')) = '{"ok": false, "reason": "no_access"}'::jsonb
  and public.quiz_overview(pg_temp.id('QT')) = '{"ok": false, "reason": "no_access"}'::jsonb
  and public.submit_quiz_attempt(pg_temp.id('QT'), jsonb_build_object(pg_temp.id('P-QT')::text, 'b'::text),
    pg_temp.id('start-viejo')) = '{"ok": false, "reason": "no_access"}'::jsonb,
  'H3. Con el inicio vencido el cuestionario escondido se abrió o recibió un envío');
reset role;
select pg_temp.expect(
  (select count(*) from public.quiz_attempt_starts
    where quiz_id = pg_temp.id('QT') and user_id = pg_temp.id('u1')) = 1
  and (select count(*) from public.quiz_attempts
    where quiz_id = pg_temp.id('QT') and user_id = pg_temp.id('u1')) = 0,
  'H3. Un inicio vencido de un cuestionario escondido abrió otro inicio o dejó un intento');
rollback to savepoint s;

-- ===================================================================== H4. Las calificaciones se conservan
savepoint s;
-- u1 contestó QH cuando estaba publicado
insert into public.quiz_attempts (quiz_id, user_id, elapsed_seconds, correct_count, graded_count, score)
  values (pg_temp.id('QH'), pg_temp.id('u1'), 40, 4, 5, 80);
select pg_temp.as_user('u1');
create temp table f1_h4 on commit drop as select public.my_quiz_grades(pg_temp.id('B1')) as r;
select pg_temp.as_user('u2');
create temp table f1_h4b on commit drop as select public.my_quiz_grades(pg_temp.id('B1')) as r;
reset role;
select pg_temp.expect(
  (select pg_temp.titles(r) from f1_h4)
    = array['F1 Quiz publicado', 'F1 Quiz escondido', 'F1 Quiz de la clase escondida'],
  'H4. Mis calificaciones debía traer lo que u1 puede abrir y lo escondido que ya contestó. Salió '
    || (select pg_temp.titles(r)::text from f1_h4));
select pg_temp.expect(
  (select not (pg_temp.grade(r, 'QH') ->> 'can_open')::boolean
    and (pg_temp.grade(r, 'QH') ->> 'attempt_count')::integer = 1
    and (pg_temp.grade(r, 'QH') ->> 'best_score')::numeric = 80
    and jsonb_array_length(pg_temp.grade(r, 'QH') -> 'attempts') = 1
    and (pg_temp.grade(r, 'QP') ->> 'can_open')::boolean
    and (pg_temp.grade(r, 'QL3') ->> 'can_open')::boolean
    from f1_h4),
  'H4. El cuestionario escondido debía conservar su calificación y salir como cerrado');
-- u2 nunca lo contestó, así que no lo ve
select pg_temp.expect(
  (select pg_temp.titles(r) from f1_h4b) = array['F1 Quiz publicado', 'F1 Quiz de la clase escondida'],
  'H4. Un cuestionario escondido salió en las calificaciones de quien nunca lo contestó. Salió '
    || (select pg_temp.titles(r)::text from f1_h4b));
rollback to savepoint s;

-- ===================================================================== H5. Quien lo administra
savepoint s;
select pg_temp.as_user('in1');
select pg_temp.expect(
  pg_temp.titles(public.lesson_quizzes(pg_temp.id('L1')))
    = array['F1 Quiz publicado', 'F1 Quiz escondido', 'F1 Quiz escondido con tiempo', 'F1 Quiz en borrador',
      'F1 Quiz de la unidad escondido'],
  'H5. El instructor dueño debía ver todos sus cuestionarios. Salió '
    || pg_temp.titles(public.lesson_quizzes(pg_temp.id('L1')))::text);
select pg_temp.expect(
  (public.quiz_for_attempt(pg_temp.id('QH')) ->> 'ok')::boolean
  and (public.quiz_overview(pg_temp.id('QH')) ->> 'ok')::boolean
  and (public.quiz_for_attempt(pg_temp.id('QB')) ->> 'ok')::boolean,
  'H5. El instructor dueño no pudo abrir su cuestionario escondido');
select pg_temp.as_user('adm');
select pg_temp.expect((public.quiz_for_attempt(pg_temp.id('QH')) ->> 'ok')::boolean,
  'H5. El administrador no pudo abrir un cuestionario escondido');
select pg_temp.as_user('in2');
select pg_temp.expect(
  public.quiz_for_attempt(pg_temp.id('QH')) = '{"ok": false, "reason": "no_access"}'::jsonb
  and public.quiz_for_attempt(pg_temp.id('QP')) = '{"ok": false, "reason": "no_access"}'::jsonb,
  'H5. Un instructor ajeno abrió un cuestionario que no es suyo');
rollback to savepoint s;

-- ===================================================================== H6. Volver a publicar, y la clase escondida
savepoint s;
select pg_temp.as_user('u1');
-- El cuestionario publicado de una clase escondida sigue abierto a quien tiene acceso. Lo que se cierra es el
-- cuestionario escondido, no la clase escondida
select pg_temp.expect((public.quiz_for_attempt(pg_temp.id('QL3')) ->> 'ok')::boolean,
  'H6. El cuestionario publicado de una clase escondida debía seguir abierto');
reset role;
update public.quizzes set status = 'published' where id = pg_temp.id('QH');
select pg_temp.as_user('u1');
select pg_temp.expect(
  (public.quiz_for_attempt(pg_temp.id('QH')) ->> 'ok')::boolean
  and pg_temp.titles(public.lesson_quizzes(pg_temp.id('L1'))) = array['F1 Quiz publicado', 'F1 Quiz escondido'],
  'H6. Al volver a publicarlo, el cuestionario debía abrirse otra vez');
rollback to savepoint s;

-- ===================================================================== A1. El avance de Mis alumnos
savepoint s;
-- Sin marcas ni video visto. u1 y u2 tienen las tres clases y u4 solo la primera
select pg_temp.as_user('in1');
create temp table f1_a1 on commit drop as select * from public.instr_students(pg_temp.id('S1'), 100, 0);
reset role;
select pg_temp.expect(
  (select count(*) from f1_a1) = 3
  and (select lessons_total = 3 and lessons_done = 0 and subject_id = pg_temp.id('S1') and access_until > now()
    from f1_a1 where alias = 'F1 Alumno 1')
  and (select lessons_total = 3 and lessons_done = 0 from f1_a1 where alias = 'F1 Alumno 2')
  and (select lessons_total = 1 and lessons_done = 0 from f1_a1 where alias = 'F1 Una clase'),
  'A1. Sin avance, la lista de alumnos no salió en ceros con sus clases');
select pg_temp.expect(
  (select count(*) = 0 from f1_a1 s, lateral jsonb_object_keys(to_jsonb(s)) k
    where k not in ('alias', 'subject_id', 'subject_title', 'access_until', 'lessons_done', 'lessons_total')),
  'A1. La lista de alumnos trae columnas de más');

-- La marca a mano cuenta. u1 marca la clase 2. u4 tiene una marca en la clase 2, a la que no tiene acceso, y no cuenta
insert into public.lesson_seen_marks (user_id, lesson_id) values
  (pg_temp.id('u1'), pg_temp.id('L2')),
  (pg_temp.id('u4'), pg_temp.id('L2'));
select pg_temp.as_user('in1');
create temp table f1_a2 on commit drop as select * from public.instr_students(pg_temp.id('S1'), 100, 0);
reset role;
select pg_temp.expect(
  (select lessons_done = 1 and lessons_total = 3 from f1_a2 where alias = 'F1 Alumno 1')
  and (select lessons_done = 0 from f1_a2 where alias = 'F1 Alumno 2')
  and (select lessons_done = 0 and lessons_total = 1 from f1_a2 where alias = 'F1 Una clase'),
  'A1. La marca de clase vista no contó, o contó en una clase sin acceso');

-- El video sigue contando desde 90 por ciento. u2 vio 570 de 600 segundos de la clase 1 y u1 solo 300
insert into public.lesson_progress (user_id, lesson_id, part, duration_seconds, max_position_seconds, watched_seconds) values
  (pg_temp.id('u2'), pg_temp.id('L1'), 1, 600, 570, 570),
  (pg_temp.id('u1'), pg_temp.id('L1'), 1, 600, 300, 300);
select pg_temp.as_user('in1');
create temp table f1_a3 on commit drop as select * from public.instr_students(pg_temp.id('S1'), 100, 0);
reset role;
select pg_temp.expect(
  (select lessons_done = 1 from f1_a3 where alias = 'F1 Alumno 1')
  and (select lessons_done = 1 from f1_a3 where alias = 'F1 Alumno 2'),
  'A1. El video visto al 95 por ciento debía contar y el visto a la mitad no');

-- Una clase vista y además marcada cuenta una sola vez. u2 marca la clase 1, que ya vio. u1 marca la 1 y la 3
insert into public.lesson_seen_marks (user_id, lesson_id) values
  (pg_temp.id('u2'), pg_temp.id('L1')),
  (pg_temp.id('u1'), pg_temp.id('L1')),
  (pg_temp.id('u1'), pg_temp.id('L3'));
select pg_temp.as_user('in1');
create temp table f1_a4 on commit drop as select * from public.instr_students(pg_temp.id('S1'), 100, 0);
reset role;
select pg_temp.expect(
  (select lessons_done = 3 and lessons_total = 3 from f1_a4 where alias = 'F1 Alumno 1')
  and (select lessons_done = 1 and lessons_total = 3 from f1_a4 where alias = 'F1 Alumno 2'),
  'A1. Una clase vista y marcada contó dos veces, o la marca de una clase escondida con acceso no contó');

-- Quitar la marca la descuenta
delete from public.lesson_seen_marks where user_id = pg_temp.id('u1') and lesson_id = pg_temp.id('L2');
select pg_temp.as_user('in1');
create temp table f1_a5 on commit drop as select * from public.instr_students(pg_temp.id('S1'), 100, 0);
reset role;
select pg_temp.expect(
  (select lessons_done = 2 and lessons_total = 3 from f1_a5 where alias = 'F1 Alumno 1'),
  'A1. Quitar la marca no bajó el avance');

-- Quién no puede. Un alumno, otro instructor y sin sesión
select pg_temp.as_user('u1');
select pg_temp.expect(
  pg_temp.state(format($q$select * from public.instr_students(%L, 100, 0)$q$, pg_temp.id('S1'))) = '42501',
  'A1. Un alumno leyó la lista de alumnos');
select pg_temp.as_user('in2');
select pg_temp.expect(
  pg_temp.hint(format($q$select * from public.instr_students(%L, 100, 0)$q$, pg_temp.id('S1'))) = 'not_found'
  and (select count(*) = 0 from public.instr_students(null, 100, 0)),
  'A1. Otro instructor leyó los alumnos de un curso ajeno');
select pg_temp.as_no_session();
select pg_temp.expect(
  pg_temp.state(format($q$select * from public.instr_students(%L, 100, 0)$q$, pg_temp.id('S1'))) = '28000',
  'A1. Sin sesión se leyó la lista de alumnos');
select pg_temp.as_anon();
select pg_temp.expect(
  pg_temp.state(format($q$select * from public.instr_students(%L, 100, 0)$q$, pg_temp.id('S1'))) = '42501',
  'A1. anon leyó la lista de alumnos');
rollback to savepoint s;

-- ===================================================================== W1. Retirar de aprobación
-- Una clase. Solo ella vuelve a borrador
savepoint s;
select pg_temp.as_user('in1');
select pg_temp.expect(public.instr_set_status('lesson', pg_temp.id('L412'), 'draft') = 'draft',
  'W1. Retirar una clase no contestó draft');
reset role;
select pg_temp.expect(
  pg_temp.st('L412') = 'draft' and pg_temp.st('L411') = 'published' and pg_temp.st('B41') = 'published'
  and pg_temp.st('S4') = 'published' and pg_temp.st('B42') = 'pending' and pg_temp.st('L421') = 'pending'
  and (select approved_at is null from public.lessons where id = pg_temp.id('L412')),
  'W1. Retirar una clase cambió algo más que esa clase, o la dejó aprobada');
rollback to savepoint s;

-- Una unidad. Regresa con sus clases pending. La que ya era borrador sigue igual, y las demás unidades y el curso no
-- se tocan
savepoint s;
select pg_temp.as_user('in1');
select pg_temp.expect(public.instr_set_status('block', pg_temp.id('B31'), 'draft') = 'draft',
  'W1. Retirar una unidad no contestó draft');
reset role;
select pg_temp.expect(
  pg_temp.st('B31') = 'draft' and pg_temp.st('L311') = 'draft' and pg_temp.st('L312') = 'draft'
  and pg_temp.st('L313') = 'draft',
  'W1. Retirar una unidad no regresó la unidad y sus clases pendientes');
select pg_temp.expect(
  pg_temp.st('S3') = 'pending' and pg_temp.st('B32') = 'pending' and pg_temp.st('L321') = 'pending'
  and pg_temp.st('B33') = 'draft' and pg_temp.st('L331') = 'draft'
  and pg_temp.st('L412') = 'pending' and pg_temp.st('B42') = 'pending' and pg_temp.st('L511') = 'pending',
  'W1. Retirar una unidad tocó el curso, otra unidad u otro curso');
rollback to savepoint s;

-- Una unidad nueva de un curso ya publicado. La clase pending de la otra unidad se queda en espera
savepoint s;
select pg_temp.as_user('in1');
select pg_temp.expect(public.instr_set_status('block', pg_temp.id('B42'), 'draft') = 'draft',
  'W1. Retirar la unidad nueva de un curso publicado no contestó draft');
reset role;
select pg_temp.expect(
  pg_temp.st('B42') = 'draft' and pg_temp.st('L421') = 'draft'
  and pg_temp.st('L412') = 'pending' and pg_temp.st('L411') = 'published' and pg_temp.st('B41') = 'published'
  and pg_temp.st('S4') = 'published',
  'W1. Retirar la unidad nueva tocó lo publicado o la clase pendiente de otra unidad');
rollback to savepoint s;

-- Un curso. Regresa con sus unidades y sus clases pending. Los otros cursos no se tocan
savepoint s;
select pg_temp.as_user('in1');
select pg_temp.expect(public.instr_set_status('subject', pg_temp.id('S3'), 'draft') = 'draft',
  'W1. Retirar un curso no contestó draft');
reset role;
select pg_temp.expect(
  pg_temp.st('S3') = 'draft' and pg_temp.st('B31') = 'draft' and pg_temp.st('B32') = 'draft'
  and pg_temp.st('B33') = 'draft' and pg_temp.st('L311') = 'draft' and pg_temp.st('L312') = 'draft'
  and pg_temp.st('L313') = 'draft' and pg_temp.st('L321') = 'draft' and pg_temp.st('L331') = 'draft',
  'W1. Retirar un curso no regresó todo lo que tenía en espera');
select pg_temp.expect(
  pg_temp.st('S4') = 'published' and pg_temp.st('B41') = 'published' and pg_temp.st('L411') = 'published'
  and pg_temp.st('L412') = 'pending' and pg_temp.st('B42') = 'pending' and pg_temp.st('L421') = 'pending'
  and pg_temp.st('S5') = 'pending' and pg_temp.st('B51') = 'pending' and pg_temp.st('L511') = 'pending'
  and pg_temp.st('S1') = 'published' and pg_temp.st('L1') = 'published' and pg_temp.st('L3') = 'hidden',
  'W1. Retirar un curso tocó otro curso');
select pg_temp.expect(
  not exists (select 1 from public.subjects where id = pg_temp.id('S3') and approved_at is not null)
  and not exists (select 1 from public.blocks where subject_id = pg_temp.id('S3') and approved_at is not null),
  'W1. Algo retirado quedó con sello de aprobación');
rollback to savepoint s;

-- ===================================================================== W2. Lo que no se retira, y quién no puede
savepoint s;
select pg_temp.as_user('in1');
-- Lo publicado o escondido no vuelve a borrador
select pg_temp.expect(
  pg_temp.hint(format($q$select public.instr_set_status('lesson', %L, 'draft')$q$, pg_temp.id('L411'))) = 'not_pending'
  and pg_temp.state(format($q$select public.instr_set_status('lesson', %L, 'draft')$q$, pg_temp.id('L411'))) = '22023'
  and pg_temp.hint(format($q$select public.instr_set_status('lesson', %L, 'draft')$q$, pg_temp.id('L3'))) = 'not_pending'
  and pg_temp.hint(format($q$select public.instr_set_status('block', %L, 'draft')$q$, pg_temp.id('B41'))) = 'not_pending'
  and pg_temp.hint(format($q$select public.instr_set_status('subject', %L, 'draft')$q$, pg_temp.id('S4'))) = 'not_pending',
  'W2. Lo publicado o escondido debía rechazarse con not_pending');
-- Un borrador contesta draft y no cambia nada
select pg_temp.expect(
  public.instr_set_status('lesson', pg_temp.id('L313'), 'draft') = 'draft'
  and public.instr_set_status('block', pg_temp.id('B33'), 'draft') = 'draft',
  'W2. Retirar un borrador debía contestar draft');
-- Datos que no valen, y lo que no existe
select pg_temp.expect(
  pg_temp.hint($q$select public.instr_set_status('lesson', null, 'draft')$q$) = 'invalid'
  and pg_temp.hint(format($q$select public.instr_set_status('quiz', %L, 'draft')$q$, pg_temp.id('L412'))) = 'invalid'
  and pg_temp.hint(format($q$select public.instr_set_status('lesson', %L, 'pending')$q$, pg_temp.id('L412'))) = 'invalid'
  and pg_temp.hint(format($q$select public.instr_set_status('lesson', %L, 'archived')$q$, pg_temp.id('L412'))) = 'invalid'
  and pg_temp.hint(format($q$select public.instr_set_status('lesson', %L, null)$q$, pg_temp.id('L412'))) = 'invalid'
  and pg_temp.hint(format($q$select public.instr_set_status('lesson', %L, 'draft')$q$, pg_temp.id('no-existe'))) = 'not_found',
  'W2. Un dato no válido o algo que no existe no se rechazó como se esperaba');
-- Lo ajeno contesta igual que lo que no existe
select pg_temp.expect(
  pg_temp.hint(format($q$select public.instr_set_status('lesson', %L, 'draft')$q$, pg_temp.id('L511'))) = 'not_found'
  and pg_temp.hint(format($q$select public.instr_set_status('subject', %L, 'draft')$q$, pg_temp.id('S5'))) = 'not_found',
  'W2. El instructor retiró algo de un curso ajeno');
-- Publicar y esconder siguen igual
select pg_temp.expect(
  pg_temp.hint(format($q$select public.instr_set_status('lesson', %L, 'hidden')$q$, pg_temp.id('L412'))) = 'cannot_hide_draft'
  and pg_temp.hint(format($q$select public.instr_set_status('lesson', %L, 'published')$q$, pg_temp.id('L313'))) = 'needs_content'
  and public.instr_set_status('lesson', pg_temp.id('L412'), 'published') = 'pending',
  'W2. Publicar o esconder cambió de comportamiento');
select pg_temp.expect(public.instr_set_status('lesson', pg_temp.id('L411'), 'hidden') = 'hidden',
  'W2. Esconder una clase publicada no contestó hidden');
select pg_temp.expect(public.instr_set_status('lesson', pg_temp.id('L411'), 'published') = 'published',
  'W2. Volver a publicar una clase aprobada no contestó published');
select pg_temp.as_user('in2');
select pg_temp.expect(
  pg_temp.hint(format($q$select public.instr_set_status('lesson', %L, 'draft')$q$, pg_temp.id('L412'))) = 'not_found',
  'W2. Otro instructor retiró una clase ajena');
select pg_temp.as_user('u1');
select pg_temp.expect(
  pg_temp.state(format($q$select public.instr_set_status('lesson', %L, 'draft')$q$, pg_temp.id('L412'))) = '42501',
  'W2. Un alumno retiró una clase');
select pg_temp.as_no_session();
select pg_temp.expect(
  pg_temp.state(format($q$select public.instr_set_status('lesson', %L, 'draft')$q$, pg_temp.id('L412'))) = '28000',
  'W2. Sin sesión se retiró una clase');
select pg_temp.as_anon();
select pg_temp.expect(
  pg_temp.state(format($q$select public.instr_set_status('lesson', %L, 'draft')$q$, pg_temp.id('L412'))) = '42501',
  'W2. anon retiró una clase');
reset role;
select pg_temp.expect(
  pg_temp.st('L411') = 'published' and pg_temp.st('L3') = 'hidden' and pg_temp.st('B41') = 'published'
  and pg_temp.st('S4') = 'published' and pg_temp.st('L412') = 'pending' and pg_temp.st('L313') = 'draft'
  and pg_temp.st('B33') = 'draft' and pg_temp.st('L511') = 'pending' and pg_temp.st('S5') = 'pending',
  'W2. Un rechazo dejó algo cambiado');
rollback to savepoint s;

-- ===================================================================== W3. Reenviar, y aprobar un borrador
savepoint s;
select pg_temp.as_user('in1');
select pg_temp.expect(public.instr_set_status('lesson', pg_temp.id('L412'), 'draft') = 'draft',
  'W3. Retirar la clase no contestó draft');
-- Ya en borrador, el administrador no la aprueba
select pg_temp.as_user('adm');
select pg_temp.expect(
  pg_temp.state(format($q$select public.admin_approve_course_node('lesson', %L)$q$, pg_temp.id('L412'))) = '22023',
  'W3. El administrador aprobó una clase que el instructor ya había retirado');
reset role;
select pg_temp.expect(pg_temp.st('L412') = 'draft', 'W3. La clase retirada no siguió en borrador');
-- Y el instructor la puede volver a enviar
select pg_temp.as_user('in1');
select pg_temp.expect(public.instr_set_status('lesson', pg_temp.id('L412'), 'published') = 'pending',
  'W3. La clase retirada no se pudo volver a enviar a aprobación');
reset role;
select pg_temp.expect(pg_temp.st('L412') = 'pending', 'W3. La clase reenviada no quedó en espera');
rollback to savepoint s;

rollback;

\echo 'TODAS LAS PRUEBAS DE LOS ARREGLOS DEL PANEL DEL INSTRUCTOR PASARON'
