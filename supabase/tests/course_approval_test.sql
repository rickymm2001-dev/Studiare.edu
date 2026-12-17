-- Pruebas de la aprobación de cursos, las clases de muestra y los precios en borrador (migración
-- 20270110000001_course_approval.sql). Corre sobre la misma base que las demás, con usuarios y catálogo propios (prefijo
-- ce) y dentro de una sola transacción que se deshace al final. Los precios son valores claramente de prueba
-- Prueba
--   V1  permisos de las funciones y de la tabla de precios en borrador, y rechazo a quien no es admin
--   V2  lo que pide publicar un instructor queda pending, en clase, unidad y curso
--   V3  nadie de fuera ve pending, ni con acceso dado ni si es de muestra
--   V4  una clase pending dentro de una unidad publicada no le quita nada al alumno
--   V5  la escritura directa por la API sigue la misma regla y no escribe el sello
--   V6  aprobar. Faltantes de precio, padres, borradores que no se enviaron, repetición y bitácora
--   V7  aprobado una vez, se esconde, se republica y se edita sin pedir otra aprobación
--   V8  borrar lo pending
--   V9  cuántos esperan aprobación
--   V10 clases de muestra
--   V11 precios en borrador
\set ON_ERROR_STOP on

create or replace function pg_temp.id(k text) returns uuid language plpgsql immutable as $$
declare
  v text := '{
    "adm": "ce000000-0000-0000-0000-0000000000a1", "own": "ce000000-0000-0000-0000-0000000000a2",
    "in1": "ce000000-0000-0000-0000-0000000000b1", "in2": "ce000000-0000-0000-0000-0000000000b2",
    "st1": "ce000000-0000-0000-0000-0000000000c1", "st2": "ce000000-0000-0000-0000-0000000000c2",
    "S1": "ce100000-0000-0000-0000-000000000001", "S2": "ce100000-0000-0000-0000-000000000002",
    "S3": "ce100000-0000-0000-0000-000000000003", "S4": "ce100000-0000-0000-0000-000000000004",
    "B1": "ce200000-0000-0000-0000-000000000001", "B2": "ce200000-0000-0000-0000-000000000002",
    "B3": "ce200000-0000-0000-0000-000000000003", "B4": "ce200000-0000-0000-0000-000000000004",
    "B5": "ce200000-0000-0000-0000-000000000005", "B6": "ce200000-0000-0000-0000-000000000006",
    "L1": "ce300000-0000-0000-0000-000000000001", "L2": "ce300000-0000-0000-0000-000000000002",
    "L3": "ce300000-0000-0000-0000-000000000003", "L4": "ce300000-0000-0000-0000-000000000004",
    "L5": "ce300000-0000-0000-0000-000000000005", "L6": "ce300000-0000-0000-0000-000000000006",
    "L7": "ce300000-0000-0000-0000-000000000007", "L8": "ce300000-0000-0000-0000-000000000008",
    "Q1": "ce400000-0000-0000-0000-000000000001", "Q2": "ce400000-0000-0000-0000-000000000002",
    "P1": "ce500000-0000-0000-0000-000000000001", "P2": "ce500000-0000-0000-0000-000000000002",
    "ZZ": "ceffffff-ffff-ffff-ffff-ffffffffffff"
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
  return coalesce(nullif(h, ''), sqlstate);
end $$;

create or replace function pg_temp.rows_changed(stmt text) returns bigint language plpgsql as $$
declare n bigint;
begin
  execute stmt;
  get diagnostics n = row_count;
  return n;
end $$;

-- Estado de una clase, unidad o curso, leído como dueño de la base
create or replace function pg_temp.st(k text) returns text language sql security definer set search_path = public, pg_temp as $$
  select coalesce(
    (select status from public.subjects where id = pg_temp.id(k)),
    (select status from public.blocks where id = pg_temp.id(k)),
    (select status from public.lessons where id = pg_temp.id(k)))
$$;

-- Cada llamada del admin con argumentos válidos, para probar que nadie más la ejecuta
create or replace function pg_temp.admin_calls() returns text[] language sql as $$
  select array[
    format($q$select public.admin_approve_course_node('lesson', %L)$q$, pg_temp.id('L1')),
    $q$select public.admin_pending_counts()$q$,
    format($q$select public.admin_set_free_sample('lesson', %L, true)$q$, pg_temp.id('L1')),
    format($q$select public.admin_read_price_draft(%L)$q$, pg_temp.id('S1')),
    format($q$select public.admin_save_price_draft(%L, '[]')$q$, pg_temp.id('S1')),
    format($q$select public.admin_clear_price_draft(%L)$q$, pg_temp.id('S1'))
  ]
$$;

-- ===================================================================== Preparación, dentro de la transacción
begin;

insert into auth.users (id, email, raw_user_meta_data) values
  (pg_temp.id('adm'), 'ce-admin@x.mx', '{"alias":"CE Admin de prueba"}'),
  (pg_temp.id('own'), 'ce-dueno@x.mx', '{"alias":"CE Dueño de prueba"}'),
  (pg_temp.id('in1'), 'ce-instructor1@x.mx', '{"alias":"CE Instructor de prueba 1"}'),
  (pg_temp.id('in2'), 'ce-instructor2@x.mx', '{"alias":"CE Instructor de prueba 2"}'),
  (pg_temp.id('st1'), 'ce-alumno-a@x.mx', '{"alias":"CE Alumno de prueba A"}'),
  (pg_temp.id('st2'), 'ce-alumno-b@x.mx', '{"alias":"CE Alumno de prueba B"}');
update public.user_roles set role = 'admin' where user_id = pg_temp.id('adm');
-- Solo puede haber un dueño. El que dejó otra prueba cede su lugar mientras dura esta transacción
update public.user_roles set role = 'admin' where role = 'owner';
update public.user_roles set role = 'owner' where user_id = pg_temp.id('own');
update public.user_roles set role = 'instructor' where user_id in (pg_temp.id('in1'), pg_temp.id('in2'));

-- S1, de in1, todo en borrador. B1 con L1 y L2, B2 con L3 (borrador que nunca se envía)
-- S2, de in1, ya publicada. B3 publicada con L4, un cuestionario de la unidad y uno de la clase
insert into public.subjects (id, slug, title, instructor_id, status, position) values
  (pg_temp.id('S1'), 'ce-s1', 'CE Curso de prueba 1', pg_temp.id('in1'), 'draft', 950),
  (pg_temp.id('S2'), 'ce-s2', 'CE Curso de prueba 2', pg_temp.id('in1'), 'published', 951);
insert into public.blocks (id, subject_id, slug, title, status, position) values
  (pg_temp.id('B1'), pg_temp.id('S1'), 'ce-b1', 'CE Unidad 1', 'draft', 0),
  (pg_temp.id('B2'), pg_temp.id('S1'), 'ce-b2', 'CE Unidad 2', 'draft', 1),
  (pg_temp.id('B3'), pg_temp.id('S2'), 'ce-b3', 'CE Unidad 3', 'published', 0);
insert into public.lessons (id, block_id, title, status, position, duration_seconds) values
  (pg_temp.id('L1'), pg_temp.id('B1'), 'CE Clase 1', 'draft', 0, 600),
  (pg_temp.id('L2'), pg_temp.id('B1'), 'CE Clase 2', 'draft', 1, 600),
  (pg_temp.id('L3'), pg_temp.id('B2'), 'CE Clase 3', 'draft', 0, 600),
  (pg_temp.id('L4'), pg_temp.id('B3'), 'CE Clase 4', 'published', 0, 600),
  (pg_temp.id('L5'), pg_temp.id('B3'), 'CE Clase 5', 'draft', 1, 600);
insert into public.lesson_assets (lesson_id, kind, part, youtube_id) values
  (pg_temp.id('L1'), 'video', 1, 'aaaaaaaaaaa'), (pg_temp.id('L2'), 'video', 1, 'bbbbbbbbbbb'),
  (pg_temp.id('L4'), 'video', 1, 'ccccccccccc'), (pg_temp.id('L5'), 'video', 1, 'ddddddddddd');
insert into public.quizzes (id, lesson_id, block_id, title, status, position) values
  (pg_temp.id('Q1'), null, pg_temp.id('B3'), 'CE Cuestionario de la unidad 3', 'published', 0),
  (pg_temp.id('Q2'), pg_temp.id('L4'), null, 'CE Cuestionario de la clase 4', 'published', 0);
insert into public.quiz_questions (quiz_id, position, kind, prompt, options, correct) values
  (pg_temp.id('Q1'), 0, 'true_false', 'CE pregunta de prueba 1', '[]', '["true"]'),
  (pg_temp.id('Q2'), 0, 'true_false', 'CE pregunta de prueba 2', '[]', '["true"]');
-- st1 compró todo el curso 2 y tiene además la clase 1 dada a mano
select public.grant_access(pg_temp.id('st1'), 'subject', pg_temp.id('S2'), now() - interval '1 day', now() + interval '60 days', 'migration');
select public.grant_access(pg_temp.id('st1'), 'lesson', pg_temp.id('L1'), now() - interval '1 day', now() + interval '60 days', 'migration');

-- Todo lo que llegó a publicado o escondido tiene su sello, también lo que sembraron las demás pruebas
select pg_temp.expect(
  not exists (select 1 from public.subjects where status in ('published', 'hidden') and approved_at is null)
  and not exists (select 1 from public.blocks where status in ('published', 'hidden') and approved_at is null)
  and not exists (select 1 from public.lessons where status in ('published', 'hidden') and approved_at is null)
  and (select approved_at is not null and approved_by is null from public.lessons where id = pg_temp.id('L4')),
  'V1. Algo publicado se quedó sin su sello de aprobación');

-- ===================================================================== V1. Permisos
do $$
declare
  f text;
begin
  foreach f in array array['admin_approve_course_node(text, uuid)', 'admin_pending_counts()',
    'admin_set_free_sample(text, uuid, boolean)', 'admin_read_price_draft(uuid)',
    'admin_save_price_draft(uuid, jsonb)', 'admin_clear_price_draft(uuid)', 'instr_set_status(text, uuid, text)',
    'instr_delete(text, uuid)', 'my_access()', 'my_course_lessons()', 'partial_exam_blocks()',
    'start_partial_exam(uuid, integer)'] loop
    f := 'public.' || f;
    if has_function_privilege('anon', f, 'execute') or has_function_privilege('service_role', f, 'execute')
       or not has_function_privilege('authenticated', f, 'execute') then
      raise exception 'FALLA V1. Permisos de % distintos a los esperados', f;
    end if;
    if not (select prosecdef and exists (select 1 from unnest(proconfig) c where c like 'search_path=%')
            from pg_proc where oid = f::regprocedure) then
      raise exception 'FALLA V1. % no es security definer con search_path fijo', f;
    end if;
  end loop;
  foreach f in array array['catalog_approval_guard()', 'catalog_protect_published()', 'price_draft_rows_ok(jsonb)',
    'quiz_user_can_take(uuid, uuid)', 'course_order_watch_stats(uuid)', 'review_has_access(uuid, uuid)',
    'partial_exam_can_take(uuid, uuid)', 'partial_exam_pool_count(uuid)'] loop
    f := 'public.' || f;
    if has_function_privilege('anon', f, 'execute') or has_function_privilege('authenticated', f, 'execute')
       or has_function_privilege('service_role', f, 'execute') then
      raise exception 'FALLA V1. La API puede ejecutar la ayuda interna %', f;
    end if;
  end loop;
end $$;
select pg_temp.expect(
  not has_function_privilege('authenticated', 'public.has_access(uuid, uuid)', 'execute')
  and not has_function_privilege('anon', 'public.has_access(uuid, uuid)', 'execute')
  and has_function_privilege('service_role', 'public.has_access(uuid, uuid)', 'execute'),
  'V1. has_access cambió de permisos');
select pg_temp.expect(
  not has_table_privilege('anon', 'public.course_price_drafts', 'select,insert,update,delete')
  and not has_table_privilege('authenticated', 'public.course_price_drafts', 'select,insert,update,delete')
  and not has_table_privilege('service_role', 'public.course_price_drafts', 'select,insert,update,delete')
  and (select relrowsecurity from pg_class where oid = 'public.course_price_drafts'::regclass),
  'V1. Los precios en borrador se pueden tocar sin pasar por las funciones');

do $$
declare
  c text;
  k text;
begin
  foreach k in array array['st1', 'in1'] loop
    perform pg_temp.as_user(k);
    foreach c in array pg_temp.admin_calls() loop
      if pg_temp.state(c) <> '42501' then raise exception 'FALLA V1. % pudo llamar %', k, c; end if;
    end loop;
    reset role;
  end loop;
  perform pg_temp.as_no_session();
  foreach c in array pg_temp.admin_calls() loop
    if pg_temp.state(c) <> '28000' then raise exception 'FALLA V1. Sin sesión se pudo llamar %', c; end if;
  end loop;
  reset role;
  perform pg_temp.as_anon();
  foreach c in array pg_temp.admin_calls() loop
    if pg_temp.state(c) <> '42501' then raise exception 'FALLA V1. anon pudo llamar %', c; end if;
  end loop;
  reset role;
end $$;
-- Con el segundo factor obligatorio, un admin sin él tampoco entra
insert into public.platform_settings (key, value) values ('feature_flags', '{"requireMfa": true}')
  on conflict (key) do update set value = public.platform_settings.value || '{"requireMfa": true}';
do $$
declare
  c text;
begin
  perform pg_temp.as_user('adm', null, 'aal1');
  foreach c in array pg_temp.admin_calls() loop
    if pg_temp.state(c) <> '42501' then raise exception 'FALLA V1. Un admin sin segundo factor pudo llamar %', c; end if;
  end loop;
  reset role;
end $$;
update public.platform_settings set value = value || '{"requireMfa": false}' where key = 'feature_flags';

-- ===================================================================== V2. El instructor envía a aprobación
select pg_temp.as_user('in1');
select pg_temp.expect(
  pg_temp.hint(format($q$select public.instr_set_status('lesson', %L, 'published')$q$, pg_temp.id('L3'))) = 'needs_content'
  and pg_temp.hint(format($q$select public.instr_set_status('block', %L, 'published')$q$, pg_temp.id('B1'))) = 'needs_lesson'
  and pg_temp.hint(format($q$select public.instr_set_status('subject', %L, 'published')$q$, pg_temp.id('S1'))) = 'needs_block',
  'V2. Enviar a aprobación dejó de pedir lo mínimo');
select pg_temp.expect(public.instr_set_status('lesson', pg_temp.id('L1'), 'published') = 'pending',
  'V2. La clase de un instructor no quedó pendiente');
select pg_temp.expect(public.instr_set_status('lesson', pg_temp.id('L1'), 'published') = 'pending',
  'V2. Enviar otra vez lo pendiente no contestó pending');
-- La unidad acepta una clase pending y el curso una unidad pending
select pg_temp.expect(public.instr_set_status('block', pg_temp.id('B1'), 'published') = 'pending',
  'V2. La unidad con una clase pendiente no se pudo enviar');
select pg_temp.expect(public.instr_set_status('subject', pg_temp.id('S1'), 'published') = 'pending',
  'V2. El curso con una unidad pendiente no se pudo enviar');
select pg_temp.expect(
  pg_temp.hint(format($q$select public.instr_set_status('lesson', %L, 'hidden')$q$, pg_temp.id('L1'))) = 'cannot_hide_draft'
  and pg_temp.state(format($q$select public.instr_set_status('lesson', %L, 'pending')$q$, pg_temp.id('L2'))) = '22023',
  'V2. Algo pendiente se escondió, o el panel aceptó pedir pending');
-- El dueño la sigue viendo, por la tabla y por su panel, y la sigue editando
select pg_temp.expect(
  (select count(*) = 1 from public.lessons where id = pg_temp.id('L1') and status = 'pending')
  and (select public.instr_get_subject(pg_temp.id('S1')) ->> 'status') = 'pending'
  and (select public.instr_get_lesson(pg_temp.id('L1')) ->> 'status') = 'pending',
  'V2. El instructor dejó de ver lo suyo pendiente');
select public.instr_update_lesson(pg_temp.id('L1'), 'CE Clase 1 corregida', 'Otra descripción', 700);
reset role;
select pg_temp.expect(
  (select status = 'pending' and title = 'CE Clase 1 corregida' and approved_at is null and approved_by is null
   from public.lessons where id = pg_temp.id('L1')),
  'V2. Editar una clase pendiente le cambió el estado o le puso el sello');
select pg_temp.as_user('in2');
select pg_temp.expect(
  pg_temp.hint(format($q$select public.instr_set_status('lesson', %L, 'published')$q$, pg_temp.id('L2'))) = 'not_found'
  and not exists (select 1 from public.lessons where id = pg_temp.id('L1'))
  and not exists (select 1 from public.subjects where id = pg_temp.id('S1')),
  'V2. Otro instructor vio o envió lo ajeno');
reset role;

-- ===================================================================== V3. Nadie de fuera ve pending
-- Aun marcada como muestra y con los padres publicados, lo pendiente no se abre
update public.lessons set is_free_sample = true where id = pg_temp.id('L1');
select pg_temp.as_anon();
select pg_temp.expect(
  not exists (select 1 from public.subjects where id = pg_temp.id('S1'))
  and not exists (select 1 from public.blocks where id = pg_temp.id('B1'))
  and not exists (select 1 from public.lessons where id = pg_temp.id('L1')),
  'V3. Un visitante vio algo pendiente');
reset role;
select pg_temp.as_user('st1');
select pg_temp.expect(
  not exists (select 1 from public.subjects where id = pg_temp.id('S1'))
  and not exists (select 1 from public.lessons where id = pg_temp.id('L1'))
  and not exists (select 1 from public.my_access() m where m.lesson_id = pg_temp.id('L1'))
  and not exists (select 1 from public.my_course_lessons() m where m.lesson_id = pg_temp.id('L1')),
  'V3. Un alumno con acceso dado vio una clase pendiente');
reset role;
select pg_temp.expect(
  not public.has_access(pg_temp.id('st1'), pg_temp.id('L1'))
  and not public.has_access(pg_temp.id('st2'), pg_temp.id('L1'))
  and not public.review_has_access(pg_temp.id('st1'), pg_temp.id('S1')),
  'V3. Un alumno abrió una clase pendiente');
update public.lessons set is_free_sample = false where id = pg_temp.id('L1');

-- ===================================================================== V4. Una clase pendiente en una unidad publicada
select pg_temp.expect(
  public.quiz_user_can_take(pg_temp.id('st1'), pg_temp.id('Q1'))
  and public.partial_exam_can_take(pg_temp.id('st1'), pg_temp.id('B3')),
  'V4. La preparación de la unidad publicada no sirve');
select pg_temp.as_user('in1');
select pg_temp.expect(public.instr_set_status('lesson', pg_temp.id('L5'), 'published') = 'pending',
  'V4. La clase nueva de un curso ya publicado no pidió aprobación');
reset role;
select pg_temp.expect(
  public.quiz_user_can_take(pg_temp.id('st1'), pg_temp.id('Q1'))
  and public.partial_exam_can_take(pg_temp.id('st1'), pg_temp.id('B3'))
  and public.partial_exam_pool_count(pg_temp.id('B3')) = 1
  and public.has_access(pg_temp.id('st1'), pg_temp.id('L4'))
  and not public.has_access(pg_temp.id('st1'), pg_temp.id('L5'))
  and public.review_has_access(pg_temp.id('st1'), pg_temp.id('S2')),
  'V4. Una clase pendiente le quitó al alumno el cuestionario de la unidad, o se le abrió');
select pg_temp.as_user('st1');
select pg_temp.expect(
  (select count(*) = 1 from public.my_course_lessons() m where m.subject_id = pg_temp.id('S2'))
  and (select count(*) = 1 from public.my_access() m where m.subject_id = pg_temp.id('S2')),
  'V4. Mis cursos cambió por una clase pendiente');
reset role;

-- ===================================================================== V5. Escritura directa por la API
insert into public.subjects (id, slug, title, instructor_id, status, position) values
  (pg_temp.id('S3'), 'ce-s3', 'CE Curso de prueba 3', pg_temp.id('in1'), 'draft', 952);
insert into public.blocks (id, subject_id, slug, title, status, position) values
  (pg_temp.id('B4'), pg_temp.id('S3'), 'ce-b4', 'CE Unidad 4', 'draft', 0);
insert into public.lessons (id, block_id, title, status, position) values
  (pg_temp.id('L6'), pg_temp.id('B4'), 'CE Clase 6', 'draft', 0);
select pg_temp.as_user('in1');
select pg_temp.expect(
  pg_temp.rows_changed(format($q$update public.lessons set status = 'published' where id = %L$q$, pg_temp.id('L6'))) = 1
  and pg_temp.rows_changed(format($q$update public.blocks set status = 'published' where id = %L$q$, pg_temp.id('B4'))) = 1
  and pg_temp.rows_changed(format($q$update public.subjects set status = 'published' where id = %L$q$, pg_temp.id('S3'))) = 1,
  'V5. El instructor no pudo escribir lo suyo');
select pg_temp.expect(
  pg_temp.st('L6') = 'pending' and pg_temp.st('B4') = 'pending' and pg_temp.st('S3') = 'pending',
  'V5. Un instructor publicó directo por la API sin aprobación');
select pg_temp.expect(
  pg_temp.state(format($q$insert into public.lessons (block_id, title, status, position)
    values (%L, 'CE Clase directa', 'published', 5)$q$, pg_temp.id('B4'))) = 'ok',
  'V5. El instructor no pudo crear una clase directo');
select pg_temp.expect((select status = 'pending' from public.lessons where title = 'CE Clase directa'),
  'V5. Una clase que nace publicada no quedó pendiente');
select pg_temp.expect(
  pg_temp.state(format($q$update public.lessons set status = 'hidden' where id = %L$q$, pg_temp.id('L6'))) = '42501'
  and pg_temp.state(format($q$insert into public.lessons (block_id, title, status, position)
    values (%L, 'CE Clase escondida', 'hidden', 6)$q$, pg_temp.id('B4'))) = '42501'
  and pg_temp.state(format($q$update public.lessons set approved_at = now() where id = %L$q$, pg_temp.id('L6'))) = '42501'
  and pg_temp.state(format($q$update public.lessons set approved_by = %L where id = %L$q$, pg_temp.id('in1'), pg_temp.id('L6'))) = '42501'
  and pg_temp.state(format($q$insert into public.lessons (block_id, title, status, position, approved_at)
    values (%L, 'CE Clase sellada', 'published', 7, now())$q$, pg_temp.id('B4'))) = '42501',
  'V5. Un instructor se saltó la aprobación escondiendo o escribiendo el sello');
-- Puede retirar lo que envió, y lo ya publicado no vuelve atrás
select pg_temp.expect(
  pg_temp.rows_changed(format($q$update public.lessons set status = 'draft' where id = %L$q$, pg_temp.id('L6'))) = 1
  and pg_temp.state(format($q$update public.lessons set status = 'pending' where id = %L$q$, pg_temp.id('L4'))) = '42501'
  and pg_temp.state(format($q$update public.lessons set status = 'draft' where id = %L$q$, pg_temp.id('L4'))) = '42501',
  'V5. Lo publicado volvió atrás o lo pendiente no se pudo retirar');
reset role;
-- El admin publica directo, por la API y por el panel, y queda su sello
select pg_temp.as_user('adm');
select pg_temp.expect(
  pg_temp.rows_changed(format($q$update public.lessons set status = 'published' where id = %L$q$, pg_temp.id('L6'))) = 1,
  'V5. El admin no pudo publicar directo por la API');
select pg_temp.expect(public.instr_set_status('block', pg_temp.id('B4'), 'published') = 'published',
  'V5. Lo que publica el admin desde el panel quedó pendiente');
select pg_temp.expect(
  pg_temp.state(format($q$update public.lessons set approved_by = %L where id = %L$q$, pg_temp.id('own'), pg_temp.id('L6'))) = '42501',
  'V5. El admin reescribió quién aprobó');
reset role;
select pg_temp.as_user('own');
select pg_temp.expect(public.instr_set_status('subject', pg_temp.id('S3'), 'published') = 'published',
  'V5. Lo que publica el dueño quedó pendiente');
reset role;
select pg_temp.expect(
  (select status = 'published' and approved_at is not null and approved_by = pg_temp.id('adm') from public.lessons where id = pg_temp.id('L6'))
  and (select status = 'published' and approved_by = pg_temp.id('adm') from public.blocks where id = pg_temp.id('B4'))
  and (select status = 'published' and approved_by = pg_temp.id('own') from public.subjects where id = pg_temp.id('S3')),
  'V5. Lo publicado por el admin o el dueño no guardó quién');
-- La carga con la llave de servicio publica directo, sin persona
select pg_temp.as_service();
select pg_temp.expect(
  pg_temp.state(format($q$insert into public.lessons (id, block_id, title, status, position)
    values (%L, %L, 'CE Clase 7', 'published', 8)$q$, pg_temp.id('L7'), pg_temp.id('B4'))) = 'ok',
  'V5. La llave de servicio no pudo cargar una clase publicada');
reset role;
select pg_temp.expect(
  (select status = 'published' and approved_at is not null and approved_by is null from public.lessons where id = pg_temp.id('L7')),
  'V5. Lo cargado por el servidor no quedó aprobado');

-- ===================================================================== V6. Aprobar
-- S1 tiene L1 pending sin precio, L2 y L3 en borrador, B1 pending y B2 en borrador
select pg_temp.as_user('adm');
select set_config('ce.r', public.admin_approve_course_node('lesson', pg_temp.id('L1'))::text, true);
select pg_temp.expect(
  (current_setting('ce.r')::jsonb ->> 'approved')::int = 0
  and current_setting('ce.r')::jsonb -> 'missing_price'
    = jsonb_build_array(jsonb_build_object('lesson_id', pg_temp.id('L1'), 'title', 'CE Clase 1 corregida')),
  'V6. Una clase sin precio se aprobó o no salió en los faltantes');
select set_config('ce.r', public.admin_approve_course_node('subject', pg_temp.id('S1'))::text, true);
reset role;
select pg_temp.expect(
  (current_setting('ce.r')::jsonb ->> 'approved')::int = 0
  and jsonb_array_length(current_setting('ce.r')::jsonb -> 'missing_price') = 1
  and pg_temp.st('L1') = 'pending' and pg_temp.st('B1') = 'pending' and pg_temp.st('S1') = 'pending'
  and not exists (select 1 from public.admin_course_actions where action = 'course_node_approved'
    and target_id in (pg_temp.id('L1')::text, pg_temp.id('S1')::text)),
  'V6. Sin nada que aprobar se publicaron los padres o quedó un renglón de bitácora');
-- Un precio que todavía no empieza no cuenta
insert into public.products (id, kind, lesson_id, access_months, visible) values
  (pg_temp.id('P1'), 'lesson', pg_temp.id('L1'), 6, true);
insert into public.product_prices (product_id, amount_mxn, billing, valid_from) values
  (pg_temp.id('P1'), 1.11, 'one_time', now() + interval '5 days');
select pg_temp.as_user('adm');
select pg_temp.expect(
  (public.admin_approve_course_node('lesson', pg_temp.id('L1')) ->> 'approved')::int = 0,
  'V6. Un precio que empieza después contó como vigente');
reset role;
insert into public.product_prices (product_id, amount_mxn, billing) values (pg_temp.id('P1'), 2.22, 'one_time');
-- El instructor envía también la segunda, que no tiene precio. Al aprobar el curso sale la que sí y sube a sus padres
select pg_temp.as_user('in1');
select public.instr_set_status('lesson', pg_temp.id('L2'), 'published');
reset role;
select pg_temp.as_user('adm');
select set_config('ce.r', public.admin_approve_course_node('subject', pg_temp.id('S1'))::text, true);
reset role;
select pg_temp.expect(
  (current_setting('ce.r')::jsonb ->> 'approved')::int = 1
  and current_setting('ce.r')::jsonb -> 'missing_price' -> 0 ->> 'lesson_id' = pg_temp.id('L2')::text
  and jsonb_array_length(current_setting('ce.r')::jsonb -> 'missing_price') = 1,
  'V6. Aprobar el curso no contó bien lo aprobado y lo que falta');
select pg_temp.expect(
  pg_temp.st('L1') = 'published' and pg_temp.st('B1') = 'published' and pg_temp.st('S1') = 'published'
  and pg_temp.st('L2') = 'pending' and pg_temp.st('L3') = 'draft' and pg_temp.st('B2') = 'draft',
  'V6. Aprobar el curso tocó un borrador, o no publicó a los padres');
select pg_temp.expect(
  (select bool_and(x.approved_at is not null and x.approved_by = pg_temp.id('adm')) from (
     select approved_at, approved_by from public.lessons where id = pg_temp.id('L1')
     union all select approved_at, approved_by from public.blocks where id = pg_temp.id('B1')
     union all select approved_at, approved_by from public.subjects where id = pg_temp.id('S1')) x)
  and (select count(*) = 1 and bool_and(actor_id = pg_temp.id('adm') and detail ->> 'kind' = 'subject'
         and (detail ->> 'lessons')::int = 1 and (detail ->> 'blocks')::int = 1 and (detail ->> 'subjects')::int = 1
         and (detail ->> 'missing_price')::int = 1)
       from public.admin_course_actions where action = 'course_node_approved' and target_id = pg_temp.id('S1')::text),
  'V6. La aprobación no guardó quién, o no dejó su renglón en la bitácora');
select pg_temp.as_anon();
select pg_temp.expect(
  exists (select 1 from public.lessons where id = pg_temp.id('L1'))
  and not exists (select 1 from public.lessons where id = pg_temp.id('L2')),
  'V6. Lo aprobado no se ve en la vitrina, o se ve lo que sigue pendiente');
reset role;
-- De muestra no necesita precio. Aprobar la unidad alcanza solo a lo suyo
update public.lessons set is_free_sample = true where id = pg_temp.id('L2');
select pg_temp.as_user('adm');
select pg_temp.expect(public.admin_approve_course_node('block', pg_temp.id('B1')) = '{"approved": 1, "missing_price": []}'::jsonb,
  'V6. Una clase de muestra pidió precio');
-- Repetir no cambia nada ni deja otro renglón
select pg_temp.expect(public.admin_approve_course_node('block', pg_temp.id('B1')) = '{"approved": 0, "missing_price": []}'::jsonb,
  'V6. Aprobar dos veces no contestó cero');
reset role;
select pg_temp.expect(
  pg_temp.st('L2') = 'published' and pg_temp.st('L5') = 'pending'
  and (select count(*) = 1 from public.admin_course_actions where action = 'course_node_approved' and target_id = pg_temp.id('B1')::text),
  'V6. Aprobar una unidad tocó otro curso, o repetirlo dejó otro renglón');
-- Un borrador que nadie envió no se aprueba, y lo que no existe tampoco
select pg_temp.as_user('adm');
select pg_temp.expect(
  pg_temp.state(format($q$select public.admin_approve_course_node('lesson', %L)$q$, pg_temp.id('L3'))) = '22023'
  and pg_temp.state(format($q$select public.admin_approve_course_node('block', %L)$q$, pg_temp.id('B2'))) = '22023'
  and pg_temp.state(format($q$select public.admin_approve_course_node('lesson', %L)$q$, pg_temp.id('ZZ'))) = '22023'
  and pg_temp.state(format($q$select public.admin_approve_course_node('quiz', %L)$q$, pg_temp.id('Q1'))) = '22023'
  and pg_temp.state(format($q$select public.admin_approve_course_node(null, %L)$q$, pg_temp.id('L1'))) = '22023'
  and pg_temp.state($q$select public.admin_approve_course_node('lesson', null)$q$) = '22023',
  'V6. Se aprobó un borrador sin enviar, algo que no existe o datos no válidos');
reset role;
select pg_temp.expect(pg_temp.st('L3') = 'draft' and pg_temp.st('B2') = 'draft', 'V6. Un rechazo cambió el borrador');
-- Una clase suelta aprobada publica a sus padres aunque el instructor no los haya enviado
insert into public.subjects (id, slug, title, instructor_id, status, position) values
  (pg_temp.id('S4'), 'ce-s4', 'CE Curso de prueba 4', pg_temp.id('in1'), 'draft', 953);
insert into public.blocks (id, subject_id, slug, title, status, position) values
  (pg_temp.id('B5'), pg_temp.id('S4'), 'ce-b5', 'CE Unidad 5', 'draft', 0),
  (pg_temp.id('B6'), pg_temp.id('S4'), 'ce-b6', 'CE Unidad 6', 'pending', 1);
insert into public.lessons (id, block_id, title, status, position, is_free_sample) values
  (pg_temp.id('L8'), pg_temp.id('B5'), 'CE Clase 8', 'pending', 0, true);
select pg_temp.as_user('adm');
select pg_temp.expect(
  pg_temp.state(format($q$select public.admin_approve_course_node('block', %L)$q$, pg_temp.id('B6'))) = '22023',
  'V6. Se aprobó una unidad enviada que se quedó sin clases');
select pg_temp.expect((public.admin_approve_course_node('lesson', pg_temp.id('L8')) ->> 'approved')::int = 1,
  'V6. No se aprobó una clase suelta');
reset role;
select pg_temp.expect(
  pg_temp.st('L8') = 'published' and pg_temp.st('B5') = 'published' and pg_temp.st('S4') = 'published' and pg_temp.st('B6') = 'pending',
  'V6. Aprobar una clase no publicó a sus padres, o publicó una unidad que no le tocaba');
-- Un padre escondido se queda escondido
update public.blocks set status = 'hidden' where id = pg_temp.id('B3');
insert into public.products (id, kind, lesson_id, access_months, visible) values
  (pg_temp.id('P2'), 'lesson', pg_temp.id('L5'), 6, true);
insert into public.product_prices (product_id, amount_mxn, billing) values (pg_temp.id('P2'), 3.33, 'one_time');
select pg_temp.as_user('adm');
select pg_temp.expect((public.admin_approve_course_node('lesson', pg_temp.id('L5')) ->> 'approved')::int = 1,
  'V6. No se aprobó la clase de una unidad escondida');
reset role;
select pg_temp.expect(pg_temp.st('L5') = 'published' and pg_temp.st('B3') = 'hidden', 'V6. Aprobar una clase sacó de nuevo una unidad escondida');
update public.blocks set status = 'published' where id = pg_temp.id('B3');
-- Una unidad en borrador que ya tenía clases publicadas antes de la aprobación. Se envía y se aprueba sin clases nuevas
insert into public.lessons (block_id, title, status, position) values (pg_temp.id('B6'), 'CE Clase de antes', 'published', 0);
select pg_temp.as_user('adm');
select pg_temp.expect(public.admin_approve_course_node('block', pg_temp.id('B6')) = '{"approved": 0, "missing_price": []}'::jsonb,
  'V6. Una unidad con clases ya publicadas no se pudo aprobar');
reset role;
select pg_temp.expect(pg_temp.st('B6') = 'published', 'V6. La unidad enviada con clases ya publicadas no se publicó');

-- ===================================================================== V7. Aprobado una vez
select pg_temp.as_user('in1');
select pg_temp.expect(public.instr_set_status('lesson', pg_temp.id('L1'), 'hidden') = 'hidden', 'V7. No se escondió lo aprobado');
select pg_temp.expect(public.instr_set_status('lesson', pg_temp.id('L1'), 'published') = 'published',
  'V7. Volver a publicar lo aprobado pidió otra aprobación');
select public.instr_update_lesson(pg_temp.id('L1'), 'CE Clase 1 otra vez', '', 800);
select pg_temp.expect(
  public.instr_set_status('block', pg_temp.id('B1'), 'hidden') = 'hidden'
  and public.instr_set_status('subject', pg_temp.id('S1'), 'hidden') = 'hidden',
  'V7. No se escondió la unidad o el curso aprobados');
select pg_temp.expect(
  pg_temp.rows_changed(format($q$update public.blocks set status = 'published' where id = %L$q$, pg_temp.id('B1'))) = 1
  and public.instr_set_status('subject', pg_temp.id('S1'), 'published') = 'published',
  'V7. La unidad o el curso aprobados no volvieron a publicarse');
reset role;
select pg_temp.expect(
  pg_temp.st('B1') = 'published' and pg_temp.st('L1') = 'published'
  and (select approved_by = pg_temp.id('adm') from public.lessons where id = pg_temp.id('L1')),
  'V7. Republicar cambió el estado o quién aprobó');

-- ===================================================================== V8. Borrar lo pendiente
select pg_temp.as_user('in1');
select set_config('ce.s', public.instr_create_subject('CE Curso por borrar', '')::text, true);
select set_config('ce.b', public.instr_create_block(current_setting('ce.s')::uuid, 'CE Unidad por borrar', '')::text, true);
select set_config('ce.l', public.instr_create_lesson(current_setting('ce.b')::uuid, 'CE Clase por borrar', '', null)::text, true);
select set_config('ce.l2', public.instr_create_lesson(current_setting('ce.b')::uuid, 'CE Otra por borrar', '', null)::text, true);
select pg_temp.expect(
  pg_temp.rows_changed(format($q$update public.lessons set status = 'published' where block_id = %L$q$, current_setting('ce.b'))) = 2
  and pg_temp.rows_changed(format($q$update public.blocks set status = 'published' where id = %L$q$, current_setting('ce.b'))) = 1
  and pg_temp.rows_changed(format($q$update public.subjects set status = 'published' where id = %L$q$, current_setting('ce.s'))) = 1,
  'V8. No se preparó lo pendiente');
-- Una clase por el panel, otra directo por la API, y el curso con su unidad pendiente
select public.instr_delete('lesson', current_setting('ce.l')::uuid);
select pg_temp.expect(
  pg_temp.rows_changed(format($q$delete from public.lessons where id = %L$q$, current_setting('ce.l2'))) = 1,
  'V8. Una clase pendiente no se pudo borrar por la API');
select public.instr_delete('subject', current_setting('ce.s')::uuid);
-- L1 ya está publicada y st1 tiene un acceso vigente a esa clase, así que el instructor no la archiva (20270118000003)
select pg_temp.expect(
  pg_temp.hint(format($q$select public.instr_delete('lesson', %L)$q$, pg_temp.id('L1'))) = 'has_students'
  and pg_temp.st('L1') = 'published',
  'V8. Se borró o se archivó algo ya publicado que tiene alumnos');
reset role;
select pg_temp.expect(
  not exists (select 1 from public.subjects where id = current_setting('ce.s')::uuid)
  and not exists (select 1 from public.blocks where id = current_setting('ce.b')::uuid)
  and not exists (select 1 from public.lessons where id in (current_setting('ce.l')::uuid, current_setting('ce.l2')::uuid)),
  'V8. Lo pendiente no se borró');
-- El curso pendiente también se borra directo, y con algo publicado debajo no
select pg_temp.as_user('in1');
select set_config('ce.s', public.instr_create_subject('CE Curso por borrar 2', '')::text, true);
select set_config('ce.b', public.instr_create_block(current_setting('ce.s')::uuid, 'CE Unidad por borrar 2', '')::text, true);
select pg_temp.expect(
  pg_temp.rows_changed(format($q$update public.subjects set status = 'published' where id = %L$q$, current_setting('ce.s'))) = 1,
  'V8. No se preparó el segundo curso pendiente');
reset role;
insert into public.lessons (block_id, title, status, position) values (current_setting('ce.b')::uuid, 'CE Publicada debajo', 'published', 0);
select pg_temp.as_user('in1');
select pg_temp.expect(
  pg_temp.state(format($q$delete from public.subjects where id = %L$q$, current_setting('ce.s'))) = '42501'
  and pg_temp.hint(format($q$select public.instr_delete('subject', %L)$q$, current_setting('ce.s'))) = 'has_published_below',
  'V8. Se borró un curso pendiente con una clase publicada debajo');
reset role;
delete from public.lessons where title = 'CE Publicada debajo';
select pg_temp.as_user('in1');
select pg_temp.expect(
  pg_temp.rows_changed(format($q$delete from public.subjects where id = %L$q$, current_setting('ce.s'))) = 1,
  'V8. Un curso pendiente no se pudo borrar por la API');
reset role;

-- ===================================================================== V9. Cuántos esperan
select pg_temp.as_user('adm');
select set_config('ce.n', public.admin_pending_counts()::text, true);
reset role;
-- Un curso publicado con dos clases nuevas cuenta una vez, y uno con solo la unidad pendiente también
insert into public.lessons (block_id, title, status, position) values
  (pg_temp.id('B3'), 'CE Nueva 1', 'pending', 5), (pg_temp.id('B3'), 'CE Nueva 2', 'pending', 6);
insert into public.blocks (subject_id, slug, title, status, position) values
  (pg_temp.id('S1'), 'ce-nueva', 'CE Unidad nueva', 'pending', 5);
select pg_temp.as_user('adm');
select pg_temp.expect(
  (public.admin_pending_counts() ->> 'lessons')::int = (current_setting('ce.n')::jsonb ->> 'lessons')::int + 2
  and (public.admin_pending_counts() ->> 'subjects')::int = (current_setting('ce.n')::jsonb ->> 'subjects')::int + 2,
  'V9. Las clases o los cursos pendientes no se contaron bien');
reset role;

-- ===================================================================== V10. Clases de muestra
select pg_temp.as_user('adm');
select set_config('ce.c1', public.admin_set_free_sample('lesson', pg_temp.id('L1'), true)::text, true);
-- L2 ya era de muestra, así que de la unidad no cambia ninguna
select set_config('ce.c2', public.admin_set_free_sample('block', pg_temp.id('B1'), true)::text, true);
-- Del curso 1 quedan L3 por marcar, y al desmarcar cambian las tres
select set_config('ce.c3', public.admin_set_free_sample('subject', pg_temp.id('S1'), true)::text, true);
select set_config('ce.c4', public.admin_set_free_sample('subject', pg_temp.id('S1'), false)::text, true);
select pg_temp.expect(
  pg_temp.state(format($q$select public.admin_set_free_sample('lesson', %L, true)$q$, pg_temp.id('ZZ'))) = '22023'
  and pg_temp.state(format($q$select public.admin_set_free_sample('plan', %L, true)$q$, pg_temp.id('L1'))) = '22023'
  and pg_temp.state(format($q$select public.admin_set_free_sample('lesson', %L, null)$q$, pg_temp.id('L1'))) = '22023',
  'V10. Se aceptó marcar algo que no existe o datos no válidos');
reset role;
select pg_temp.expect(
  current_setting('ce.c1')::int = 1 and current_setting('ce.c2')::int = 0
  and current_setting('ce.c3')::int = 1 and current_setting('ce.c4')::int = 3,
  'V10. No contó bien las clases que cambiaron');
select pg_temp.expect(
  (select bool_and(not is_free_sample) from public.lessons where id in (pg_temp.id('L1'), pg_temp.id('L2'), pg_temp.id('L3')))
  and (select is_free_sample from public.lessons where id = pg_temp.id('L8')),
  'V10. Marcar o desmarcar un curso tocó otro, o no tocó el suyo');
select pg_temp.expect(
  (select count(*) = 3 and bool_and(actor_id = pg_temp.id('adm')) from public.admin_course_actions
   where action = 'free_sample_set' and target_id in (pg_temp.id('L1')::text, pg_temp.id('B1')::text, pg_temp.id('S1')::text)),
  'V10. La bitácora de muestras no quedó con un renglón por cambio');

-- ===================================================================== V11. Precios en borrador
select pg_temp.as_user('adm');
select pg_temp.expect(public.admin_read_price_draft(pg_temp.id('S1')) is null, 'V11. Un curso sin borrador contestó algo');
select public.admin_save_price_draft(pg_temp.id('S1'), jsonb_build_array(
  jsonb_build_object('key', 'lesson:' || pg_temp.id('L1'), 'amount_mxn', 4.44, 'months', 6),
  jsonb_build_object('key', 'subject:' || pg_temp.id('S1'), 'amount_mxn', null, 'months', null)));
select set_config('ce.d', public.admin_read_price_draft(pg_temp.id('S1'))::text, true);
select pg_temp.expect(
  jsonb_array_length(current_setting('ce.d')::jsonb -> 'rows') = 2
  and (current_setting('ce.d')::jsonb -> 'rows' -> 0 ->> 'amount_mxn')::numeric = 4.44
  and current_setting('ce.d')::jsonb -> 'rows' -> 1 -> 'months' = 'null'::jsonb
  and (current_setting('ce.d')::jsonb ->> 'saved_at')::timestamptz is not null,
  'V11. El borrador no volvió como se guardó');
reset role;
-- No mueve ningún precio ni producto
select pg_temp.expect(
  (select amount_mxn = 2.22 from public.current_product_prices where product_id = pg_temp.id('P1'))
  and not exists (select 1 from public.products where subject_id = pg_temp.id('S1')),
  'V11. Guardar un borrador cambió un precio de verdad');
-- Otro admin lo reemplaza. Hay un solo borrador por curso
select pg_temp.as_user('own');
select public.admin_save_price_draft(pg_temp.id('S1'),
  jsonb_build_array(jsonb_build_object('key', 'block:' || pg_temp.id('B1'), 'amount_mxn', 5, 'months', 12)));
reset role;
select pg_temp.expect(
  (select count(*) = 1 and bool_and(saved_by = pg_temp.id('own') and jsonb_array_length(rows) = 1)
   from public.course_price_drafts where subject_id = pg_temp.id('S1')),
  'V11. El borrador no se reemplazó o no guardó quién');
select pg_temp.as_user('adm');
do $$
declare
  v_bad text;
  v_key text := 'lesson:' || pg_temp.id('L1');
begin
  foreach v_bad in array array[
    '{}', '"x"', 'null', '[1]', '[{}]',
    format('[{"key": "%s", "amount_mxn": 1}]', v_key),
    format('[{"key": "%s", "amount_mxn": 1, "months": 6, "otro": 1}]', v_key),
    '[{"key": "plan:pro", "amount_mxn": 1, "months": 6}]',
    '[{"key": null, "amount_mxn": 1, "months": 6}]',
    format('[{"key": "%s", "amount_mxn": 0, "months": 6}]', v_key),
    format('[{"key": "%s", "amount_mxn": -1, "months": 6}]', v_key),
    format('[{"key": "%s", "amount_mxn": 1.111, "months": 6}]', v_key),
    format('[{"key": "%s", "amount_mxn": 100000000, "months": 6}]', v_key),
    format('[{"key": "%s", "amount_mxn": "1", "months": 6}]', v_key),
    format('[{"key": "%s", "amount_mxn": 1, "months": 0}]', v_key),
    format('[{"key": "%s", "amount_mxn": 1, "months": 37}]', v_key),
    format('[{"key": "%s", "amount_mxn": 1, "months": 1.5}]', v_key),
    format('[{"key": "%s", "amount_mxn": 1, "months": "6"}]', v_key),
    format('[{"key": "%s", "amount_mxn": 1, "months": 6}, {"key": "%s", "amount_mxn": 2, "months": 6}]', v_key, v_key)
  ] loop
    if pg_temp.state(format('select public.admin_save_price_draft(%L, %L)', pg_temp.id('S1'), v_bad)) <> '22023' then
      raise exception 'FALLA V11. Se guardó un borrador que no es válido %', v_bad;
    end if;
  end loop;
end $$;
select pg_temp.expect(
  pg_temp.state(format('select public.admin_save_price_draft(%L, null)', pg_temp.id('S1'))) = '22023'
  and pg_temp.state(format($q$select public.admin_save_price_draft(%L, '[]')$q$, pg_temp.id('ZZ'))) = '22023',
  'V11. Se guardó un borrador vacío o de un curso que no existe');
select pg_temp.expect(pg_temp.state('select * from public.course_price_drafts') = '42501', 'V11. El admin leyó la tabla directo');
select public.admin_clear_price_draft(pg_temp.id('S1'));
select pg_temp.expect(public.admin_read_price_draft(pg_temp.id('S1')) is null, 'V11. El borrador no se borró');
select pg_temp.expect(pg_temp.state(format('select public.admin_clear_price_draft(%L)', pg_temp.id('S1'))) = 'ok',
  'V11. Borrar un borrador que ya no está falló');
reset role;

-- El CHECK de la bitácora conserva los tipos de antes y suma los dos nuevos
select pg_temp.expect(
  (select pg_get_constraintdef(oid) like '%access_granted%' and pg_get_constraintdef(oid) like '%instructor_panel_write%'
     and pg_get_constraintdef(oid) like '%blog_post_published%' and pg_get_constraintdef(oid) like '%course_node_approved%'
     and pg_get_constraintdef(oid) like '%free_sample_set%'
   from pg_constraint where conrelid = 'public.admin_course_actions'::regclass and conname = 'admin_course_actions_action_check'),
  'V11. El CHECK de la bitácora perdió tipos o no sumó los nuevos');

rollback;
