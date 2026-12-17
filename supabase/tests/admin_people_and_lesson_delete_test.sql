-- Pruebas de eliminar una clase y eliminar una cuenta desde el panel (migración
-- 20270118000003_admin_people_and_lesson_delete.sql). Corre sobre la misma base que las demás, con usuarios y catálogo
-- propios (prefijo ap, datos inventados) y dentro de una sola transacción que se deshace al final
-- Prueba
--   E1  la pregunta de antes de eliminar dice si la clase se borra o se archiva, cuántos alumnos la pierden y qué frena
--   E2  el instructor archiva su clase publicada y no se pierde una sola fila de historia
--   E3  una clase archivada no la ve ni la maneja nadie, y el orden de las demás se sigue guardando
--   E4  con alumnos con acceso el instructor no puede y el administrador sí, y queda en la bitácora
--   E5  lo que nunca se publicó se sigue borrando, y una unidad con clases archivadas no se borra
--   E6  deshacer. Con status hidden la clase vuelve al panel
--   C1  solo el equipo pregunta y elimina
--   C2  los candados. La propia cuenta, el dueño, otro administrador, quien tiene cursos, una suscripción activa
--   C3  eliminar desde el panel deja lo mismo que cuando la persona elimina su cuenta
--   C4  la bitácora guarda quién y a quién, sin correo ni nombre
--   C5  el dueño sí elimina a un administrador
--   C6  los pasos de account_erase_core son los de delete_my_account
\set ON_ERROR_STOP on

create or replace function pg_temp.id(k text) returns uuid language plpgsql immutable as $$
declare
  v text := '{
    "own": "98000000-0000-0000-0000-0000000000a0", "adm": "98000000-0000-0000-0000-0000000000a1",
    "ad2": "98000000-0000-0000-0000-0000000000a2", "ins": "98000000-0000-0000-0000-0000000000b1",
    "in2": "98000000-0000-0000-0000-0000000000b2", "s1": "98000000-0000-0000-0000-0000000000c1",
    "s2": "98000000-0000-0000-0000-0000000000c2", "s3": "98000000-0000-0000-0000-0000000000c3",
    "t1": "98000000-0000-0000-0000-0000000000d1", "t2": "98000000-0000-0000-0000-0000000000d2",
    "no": "98000000-0000-0000-0000-0000000000ff",
    "SA": "98100000-0000-0000-0000-000000000001", "BA": "98200000-0000-0000-0000-000000000001",
    "BX": "98200000-0000-0000-0000-000000000002",
    "LA": "98300000-0000-0000-0000-000000000001", "LB": "98300000-0000-0000-0000-000000000002",
    "LC": "98300000-0000-0000-0000-000000000003", "LD": "98300000-0000-0000-0000-000000000004",
    "LE": "98300000-0000-0000-0000-000000000005", "LX": "98300000-0000-0000-0000-000000000006",
    "PA": "98500000-0000-0000-0000-000000000001", "PB": "98500000-0000-0000-0000-000000000002",
    "PC": "98500000-0000-0000-0000-000000000003", "QA": "98600000-0000-0000-0000-000000000001"
  }';
begin
  if v::jsonb ->> k is null then raise exception 'Llave de prueba desconocida %', k; end if;
  return (v::jsonb ->> k)::uuid;
end $$;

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

-- El hint con que falla una sentencia, o 'ok' si no falla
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

-- El estado de una clase, leído sin sesión para ver también lo archivado
create or replace function pg_temp.st(k text) returns text language sql security definer set search_path = public, pg_temp as $$
  select status from public.lessons where id = pg_temp.id(k)
$$;

-- Cuántas filas de historia tiene una clase. Es lo que no se puede perder al archivarla
create or replace function pg_temp.history(k text) returns text language sql security definer set search_path = public, pg_temp as $$
  select concat_ws(',',
    (select count(*) from public.lesson_assets where lesson_id = pg_temp.id(k)),
    (select count(*) from public.quizzes where lesson_id = pg_temp.id(k)),
    (select count(*) from public.quiz_attempts t join public.quizzes z on z.id = t.quiz_id where z.lesson_id = pg_temp.id(k)),
    (select count(*) from public.lesson_progress where lesson_id = pg_temp.id(k)),
    (select count(*) from public.access_grants where lesson_id = pg_temp.id(k)),
    (select count(*) from public.products where lesson_id = pg_temp.id(k)),
    (select count(*) from public.product_prices pp join public.products p on p.id = pp.product_id where p.lesson_id = pg_temp.id(k)),
    (select count(*) from public.orders o join public.products p on p.id = o.product_id where p.lesson_id = pg_temp.id(k)))
$$;

-- Lo que queda de una cuenta en la base, para comparar las dos formas de eliminarla
create or replace function pg_temp.leftovers(k text, p_email text) returns text language sql security definer set search_path = public, pg_temp as $$
  select concat_ws(',',
    (select count(*) from auth.users where id = pg_temp.id(k)),
    (select count(*) from public.user_roles where user_id = pg_temp.id(k)),
    (select count(*) from public.orders where user_id = pg_temp.id(k)),
    (select count(*) from public.access_grants where user_id = pg_temp.id(k)),
    (select count(*) from public.lesson_progress where user_id = pg_temp.id(k)),
    (select count(*) from public.quiz_attempts where user_id = pg_temp.id(k)),
    (select count(*) from public.signup_invitations where email = p_email))
$$;

begin;
insert into auth.users (id, email, raw_user_meta_data) values
  (pg_temp.id('own'), 'ap-dueno@x.mx', '{"alias":"AP Dueño"}'),
  (pg_temp.id('adm'), 'ap-admin@x.mx', '{"alias":"AP Admin"}'),
  (pg_temp.id('ad2'), 'ap-admin2@x.mx', '{"alias":"AP Admin 2"}'),
  (pg_temp.id('ins'), 'ap-instructor@x.mx', '{"alias":"AP Instructor"}'),
  (pg_temp.id('in2'), 'ap-instructor2@x.mx', '{"alias":"AP Instructor 2"}'),
  (pg_temp.id('s1'), 'ap-alumno1@x.mx', '{"alias":"AP Alumno 1"}'),
  (pg_temp.id('s2'), 'ap-alumno2@x.mx', '{"alias":"AP Alumno 2"}'),
  (pg_temp.id('s3'), 'ap-alumno3@x.mx', '{"alias":"AP Alumno 3"}'),
  (pg_temp.id('t1'), 'ap-gemelo1@x.mx', '{"alias":"AP Gemelo 1"}'),
  (pg_temp.id('t2'), 'ap-gemelo2@x.mx', '{"alias":"AP Gemelo 2"}');
-- Solo puede haber un dueño y otras pruebas ya dejaron el suyo. Se aparta dentro de esta transacción
update public.user_roles set role = 'admin' where role = 'owner';
update public.user_roles set role = 'owner' where user_id = pg_temp.id('own');
update public.user_roles set role = 'admin' where user_id in (pg_temp.id('adm'), pg_temp.id('ad2'));
update public.user_roles set role = 'instructor' where user_id in (pg_temp.id('ins'), pg_temp.id('in2'));

-- SA es de ins y está publicada. BA publicada con LA y LB publicadas, LC escondida, LD en borrador y LE publicada
insert into public.subjects (id, slug, title, instructor_id, status, position) values
  (pg_temp.id('SA'), 'ap-materia-a', 'AP Materia A', pg_temp.id('ins'), 'published', 980);
insert into public.blocks (id, subject_id, slug, title, status, position) values
  (pg_temp.id('BA'), pg_temp.id('SA'), 'ap-unidad-a', 'AP Unidad A', 'published', 0);
insert into public.lessons (id, block_id, title, status, position, duration_seconds) values
  (pg_temp.id('LA'), pg_temp.id('BA'), 'AP Clase A', 'published', 0, 600),
  (pg_temp.id('LB'), pg_temp.id('BA'), 'AP Clase B', 'published', 1, 600),
  (pg_temp.id('LC'), pg_temp.id('BA'), 'AP Clase C', 'hidden', 2, 600),
  (pg_temp.id('LD'), pg_temp.id('BA'), 'AP Clase D', 'draft', 3, 600),
  (pg_temp.id('LE'), pg_temp.id('BA'), 'AP Clase E', 'published', 4, 600);
insert into public.lesson_assets (lesson_id, kind, part, youtube_id) values
  (pg_temp.id('LA'), 'video', 1, 'aaaaaaaaaaa'), (pg_temp.id('LB'), 'video', 1, 'bbbbbbbbbbb'),
  (pg_temp.id('LC'), 'video', 1, 'ccccccccccc'), (pg_temp.id('LE'), 'video', 1, 'eeeeeeeeeee');
insert into public.lesson_assets (lesson_id, kind, part, storage_path) values
  (pg_temp.id('LA'), 'pdf', 1, '98300000-0000-0000-0000-000000000001/aaaaaaaa-0000-4ccc-8ddd-eeeeeeeeeeee.pdf');
insert into public.quizzes (id, lesson_id, title, status, position) values
  (pg_temp.id('QA'), pg_temp.id('LA'), 'AP Cuestionario de la clase A', 'published', 0);
insert into public.quiz_attempts (quiz_id, user_id, staff) values (pg_temp.id('QA'), pg_temp.id('s2'), false);
insert into public.lesson_progress (user_id, lesson_id, part, duration_seconds, max_position_seconds, watched_seconds)
  values (pg_temp.id('s2'), pg_temp.id('LA'), 1, 600, 300, 300);
-- Productos con precios de prueba. LA ya se vendió una vez, a s2
insert into public.products (id, kind, lesson_id, access_months, visible) values
  (pg_temp.id('PA'), 'lesson', pg_temp.id('LA'), 6, true),
  (pg_temp.id('PB'), 'lesson', pg_temp.id('LB'), 6, true),
  (pg_temp.id('PC'), 'lesson', pg_temp.id('LC'), 6, true);
insert into public.product_prices (product_id, amount_mxn, billing) values
  (pg_temp.id('PA'), 1.11, 'one_time'), (pg_temp.id('PB'), 2.22, 'one_time'), (pg_temp.id('PC'), 3.33, 'one_time');
insert into public.orders (user_id, product_id, price_id, list_price_mxn, charged_mxn, status, paid_at, access_months)
  select pg_temp.id('s2'), pp.product_id, pp.id, pp.amount_mxn, pp.amount_mxn, 'paid', now(), 6
  from public.product_prices pp where pp.product_id = pg_temp.id('PA');
-- Alguien está pagando LC
insert into public.orders (user_id, product_id, price_id, list_price_mxn, charged_mxn, status, paid_at, access_months)
  select pg_temp.id('s3'), pp.product_id, pp.id, pp.amount_mxn, pp.amount_mxn, 'pending', null, 6
  from public.product_prices pp where pp.product_id = pg_temp.id('PC');
-- s2 ve todo el curso. s1 compró solo la clase B. Un acceso vencido a la clase A no cuenta como alumno
select public.grant_access(pg_temp.id('s2'), 'subject', pg_temp.id('SA'), now() - interval '1 day', now() + interval '60 days', 'migration');
select public.grant_access(pg_temp.id('s1'), 'lesson', pg_temp.id('LB'), now() - interval '1 day', now() + interval '60 days', 'migration');
select public.grant_access(pg_temp.id('s3'), 'lesson', pg_temp.id('LA'), now() - interval '90 days', now() - interval '30 days', 'migration');

-- ===================================================================== E1. La pregunta de antes de eliminar
select pg_temp.as_user('ins');
select pg_temp.expect(
  public.instr_lesson_delete_check(pg_temp.id('LA')) = '{"mode":"archive","students":0,"blocked":null}'::jsonb,
  'E1. La clase publicada sin alumnos no salió lista para archivarse');
select pg_temp.expect(
  public.instr_lesson_delete_check(pg_temp.id('LB')) = '{"mode":"archive","students":1,"blocked":"has_students"}'::jsonb,
  'E1. La clase con un alumno con acceso no frenó al instructor');
select pg_temp.expect(
  public.instr_lesson_delete_check(pg_temp.id('LC')) ->> 'blocked' = 'has_open_order',
  'E1. La clase con un pago en curso no frenó');
select pg_temp.expect(
  public.instr_lesson_delete_check(pg_temp.id('LD')) = '{"mode":"delete","students":0,"blocked":null}'::jsonb,
  'E1. El borrador no salió como algo que se borra');
reset role;
select pg_temp.as_user('adm');
select pg_temp.expect(
  public.instr_lesson_delete_check(pg_temp.id('LB')) = '{"mode":"archive","students":1,"blocked":null}'::jsonb
  and public.instr_lesson_delete_check(pg_temp.id('LC')) ->> 'blocked' = 'has_open_order',
  'E1. Al administrador lo frenaron los alumnos, o no lo frenó el pago en curso');
reset role;
select pg_temp.as_user('in2');
select pg_temp.expect(
  pg_temp.hint(format('select public.instr_lesson_delete_check(%L)', pg_temp.id('LA'))) = 'not_found'
  and pg_temp.hint(format($q$select public.instr_delete('lesson', %L)$q$, pg_temp.id('LA'))) = 'not_found',
  'E1. Un instructor de otro curso pudo preguntar o eliminar');
reset role;
select pg_temp.as_user('s2');
select pg_temp.expect(
  pg_temp.state(format('select public.instr_lesson_delete_check(%L)', pg_temp.id('LA'))) = '42501'
  and pg_temp.state(format($q$select public.instr_delete('lesson', %L)$q$, pg_temp.id('LA'))) = '42501',
  'E1. Un alumno pudo preguntar o eliminar');
select pg_temp.expect(
  public.has_access(pg_temp.id('s2'), pg_temp.id('LA'))
  and exists (select 1 from public.my_course_lessons() m where m.lesson_id = pg_temp.id('LA')),
  'E1. Preparación. s2 debía ver la clase A antes de archivarla');
reset role;

-- ===================================================================== E2. Archivar sin perder historia
select set_config('ap.h', pg_temp.history('LA'), true);
select set_config('ap.cleanup', (select count(*)::text from public.lesson_file_cleanup), true);
select pg_temp.as_user('ins');
select pg_temp.expect(
  pg_temp.hint(format($q$select public.instr_delete('lesson', %L)$q$, pg_temp.id('LB'))) = 'has_students'
  and pg_temp.hint(format($q$select public.instr_delete('lesson', %L)$q$, pg_temp.id('LC'))) = 'has_open_order',
  'E2. El instructor archivó una clase con alumnos o con un pago en curso');
select public.instr_delete('lesson', pg_temp.id('LA'));
reset role;
select pg_temp.expect(
  pg_temp.st('LA') = 'archived' and pg_temp.st('LB') = 'published' and pg_temp.st('LC') = 'hidden',
  'E2. La clase A no quedó archivada o se tocó otra');
select pg_temp.expect(
  pg_temp.history('LA') = current_setting('ap.h') and current_setting('ap.h') like '2,1,1,1,%',
  'E2. Archivar perdió historia. Antes ' || current_setting('ap.h') || ' y después ' || pg_temp.history('LA'));
select pg_temp.expect(
  (select not visible from public.products where id = pg_temp.id('PA'))
  and (select visible from public.products where id = pg_temp.id('PB'))
  and (select not is_free_sample from public.lessons where id = pg_temp.id('LA')),
  'E2. El producto de la clase archivada sigue a la venta, o se escondió otro');
select pg_temp.expect(
  (select count(*)::text from public.lesson_file_cleanup) = current_setting('ap.cleanup'),
  'E2. Archivar mandó a limpiar los archivos, y deben quedarse para poder recuperarla');

-- ===================================================================== E3. Nadie la ve ni la maneja
select pg_temp.as_user('ins');
select pg_temp.expect(
  (select count(*) = 0 from public.lessons where id = pg_temp.id('LA'))
  and not public.can_manage_lesson(pg_temp.id('LA'))
  and pg_temp.hint(format('select public.instr_get_lesson(%L)', pg_temp.id('LA'))) = 'not_found'
  and pg_temp.hint(format($q$select public.instr_set_status('lesson', %L, 'published')$q$, pg_temp.id('LA'))) = 'not_found'
  and pg_temp.hint(format($q$select public.instr_delete('lesson', %L)$q$, pg_temp.id('LA'))) = 'not_found',
  'E3. El instructor todavía ve o maneja la clase archivada');
select pg_temp.expect(
  (select not (v -> 'blocks' -> 0 -> 'lessons') @> jsonb_build_array(jsonb_build_object('id', pg_temp.id('LA')))
     and jsonb_array_length(v -> 'blocks' -> 0 -> 'lessons') = 4
   from (select public.instr_get_subject(pg_temp.id('SA')) as v) x)
  and (select s.lesson_count = 4 from public.instr_list_subjects() s where s.id = pg_temp.id('SA')),
  'E3. El panel del instructor sigue mostrando o contando la clase archivada');
-- El orden nuevo lleva solo las que se ven. Con la archivada se rechaza
select pg_temp.expect(
  pg_temp.hint(format($q$select public.instr_reorder('lesson', %L, array[%L, %L, %L, %L]::uuid[])$q$,
    pg_temp.id('BA'), pg_temp.id('LE'), pg_temp.id('LB'), pg_temp.id('LC'), pg_temp.id('LD'))) = 'ok'
  and pg_temp.hint(format($q$select public.instr_reorder('lesson', %L, array[%L, %L, %L, %L, %L]::uuid[])$q$,
    pg_temp.id('BA'), pg_temp.id('LA'), pg_temp.id('LE'), pg_temp.id('LB'), pg_temp.id('LC'), pg_temp.id('LD'))) = 'bad_order',
  'E3. El orden no se guardó sin la archivada, o la aceptó');
-- Por la API tampoco se toca
update public.lessons set title = 'AP Cambio por la API', status = 'published' where id = pg_temp.id('LA');
reset role;
select pg_temp.as_user('adm');
select pg_temp.expect(
  (select count(*) = 0 from public.lessons where id = pg_temp.id('LA'))
  and not public.can_manage_lesson(pg_temp.id('LA'))
  and pg_temp.hint(format('select public.instr_get_lesson(%L)', pg_temp.id('LA'))) = 'not_found',
  'E3. El administrador todavía ve o maneja la clase archivada');
update public.lessons set status = 'published' where id = pg_temp.id('LA');
reset role;
select pg_temp.expect(
  pg_temp.st('LA') = 'archived' and (select title = 'AP Clase A' from public.lessons where id = pg_temp.id('LA')),
  'E3. Alguien cambió la clase archivada por la API');
select pg_temp.expect(
  not public.instr_user_manages_lesson(pg_temp.id('ins'), pg_temp.id('LA'))
  and not public.instr_user_manages_lesson(pg_temp.id('adm'), pg_temp.id('LA'))
  and public.instr_user_manages_lesson(pg_temp.id('ins'), pg_temp.id('LB')),
  'E3. El servidor todavía dejaría subir un video o un archivo a la clase archivada');
select pg_temp.as_user('s2');
select pg_temp.expect(
  not public.has_access(pg_temp.id('s2'), pg_temp.id('LA'))
  and not exists (select 1 from public.my_course_lessons() m where m.lesson_id = pg_temp.id('LA'))
  and (select count(*) = 0 from public.lessons where id = pg_temp.id('LA'))
  and public.has_access(pg_temp.id('s2'), pg_temp.id('LB')),
  'E3. El alumno sigue viendo la clase archivada, o perdió las demás');
reset role;

-- ===================================================================== E4. Con alumnos, solo el administrador
select set_config('ap.hb', pg_temp.history('LB'), true);
select pg_temp.as_user('adm');
select public.instr_delete('lesson', pg_temp.id('LB'));
reset role;
select pg_temp.expect(
  pg_temp.st('LB') = 'archived' and pg_temp.history('LB') = current_setting('ap.hb')
  and (select count(*) = 1 from public.access_grants
       where lesson_id = pg_temp.id('LB') and user_id = pg_temp.id('s1') and revoked_at is null),
  'E4. El administrador no pudo archivar la clase con alumnos, o se perdió el acceso comprado');
select pg_temp.expect(
  (select count(*) = 1 from public.admin_course_actions
   where action = 'instructor_panel_write' and actor_id = pg_temp.id('adm') and target_user = pg_temp.id('ins')
     and detail ->> 'what' = 'archive' and detail::text !~* '@'),
  'E4. El administrador no dejó su renglón en la bitácora al archivar una clase ajena');
select pg_temp.as_user('s1');
select pg_temp.expect(not public.has_access(pg_temp.id('s1'), pg_temp.id('LB')),
  'E4. El alumno sigue entrando a la clase archivada');
reset role;

-- ===================================================================== E5. Lo que nunca se publicó se borra
select pg_temp.as_user('ins');
select public.instr_delete('lesson', pg_temp.id('LD'));
select pg_temp.expect(
  pg_temp.hint(format($q$select public.instr_delete('block', %L)$q$, pg_temp.id('BA'))) = 'not_draft',
  'E5. Se borró una unidad publicada');
reset role;
select pg_temp.expect(
  not exists (select 1 from public.lessons where id = pg_temp.id('LD')),
  'E5. El borrador no se borró');
-- Una unidad en borrador que guarda una clase archivada no se borra, porque se llevaría su historia
insert into public.blocks (id, subject_id, slug, title, status, position) values
  (pg_temp.id('BX'), pg_temp.id('SA'), 'ap-unidad-x', 'AP Unidad X', 'draft', 9);
insert into public.lessons (id, block_id, title, status, position) values
  (pg_temp.id('LX'), pg_temp.id('BX'), 'AP Clase X', 'archived', 0);
select pg_temp.as_user('ins');
select pg_temp.expect(
  pg_temp.hint(format($q$select public.instr_delete('block', %L)$q$, pg_temp.id('BX'))) = 'has_archived_below'
  and pg_temp.state(format('delete from public.blocks where id = %L', pg_temp.id('BX'))) = '42501',
  'E5. Se borró una unidad con una clase archivada debajo');
reset role;
select pg_temp.expect(exists (select 1 from public.lessons where id = pg_temp.id('LX')),
  'E5. La clase archivada se fue con su unidad');

-- ===================================================================== E6. Deshacer
update public.lessons set status = 'hidden' where id = pg_temp.id('LA');
select pg_temp.as_user('ins');
select pg_temp.expect(
  public.can_manage_lesson(pg_temp.id('LA'))
  and (select (v -> 'blocks' -> 0 -> 'lessons') @> jsonb_build_array(jsonb_build_object('id', pg_temp.id('LA')))
       from (select public.instr_get_subject(pg_temp.id('SA')) as v) x),
  'E6. La clase recuperada no volvió al panel del instructor');
reset role;
select pg_temp.as_user('s2');
select pg_temp.expect(public.has_access(pg_temp.id('s2'), pg_temp.id('LA')),
  'E6. Quien ya tenía acceso no volvió a ver la clase recuperada');
reset role;

-- ===================================================================== C1. Solo el equipo
select pg_temp.as_user('s1');
select pg_temp.expect(
  pg_temp.state(format('select public.admin_delete_user(%L)', pg_temp.id('s3'))) = '42501'
  and pg_temp.state(format('select public.admin_user_delete_check(%L)', pg_temp.id('s3'))) = '42501',
  'C1. Un alumno pudo preguntar o eliminar una cuenta');
reset role;
select pg_temp.as_user('ins');
select pg_temp.expect(
  pg_temp.state(format('select public.admin_delete_user(%L)', pg_temp.id('s3'))) = '42501',
  'C1. Un instructor pudo eliminar una cuenta');
reset role;
select pg_temp.expect(exists (select 1 from auth.users where id = pg_temp.id('s3')), 'C1. La cuenta se borró');

-- ===================================================================== C2. Los candados
insert into public.course_subscriptions (user_id, product_id, plan, stripe_subscription_id, status)
  select pg_temp.id('s3'), p.id, p.plan, 'sub_apprueba', 'active' from public.products p where p.kind = 'plan' limit 1;
select pg_temp.expect(
  exists (select 1 from public.course_subscriptions where user_id = pg_temp.id('s3')),
  'C2. Preparación. No hay un producto de plan para la suscripción de prueba');
select pg_temp.as_user('adm');
select pg_temp.expect(
  pg_temp.hint(format('select public.admin_delete_user(%L)', pg_temp.id('adm'))) = 'self'
  and pg_temp.hint(format('select public.admin_delete_user(%L)', pg_temp.id('own'))) = 'owner'
  and pg_temp.hint(format('select public.admin_delete_user(%L)', pg_temp.id('ad2'))) = 'admin_needs_owner'
  and pg_temp.hint(format('select public.admin_delete_user(%L)', pg_temp.id('ins'))) = 'has_subjects'
  and pg_temp.hint(format('select public.admin_delete_user(%L)', pg_temp.id('s3'))) = 'active_subscription'
  and pg_temp.hint(format('select public.admin_delete_user(%L)', pg_temp.id('no'))) = 'account_missing'
  and pg_temp.hint('select public.admin_delete_user(null)') = 'account_missing',
  'C2. Un candado de eliminar cuenta no frenó o frenó con otro motivo');
select pg_temp.expect(
  public.admin_user_delete_check(pg_temp.id('adm')) ->> 'blocker' = 'self'
  and public.admin_user_delete_check(pg_temp.id('own')) ->> 'blocker' = 'owner'
  and public.admin_user_delete_check(pg_temp.id('ad2')) ->> 'blocker' = 'admin_needs_owner'
  and public.admin_user_delete_check(pg_temp.id('ins')) ->> 'blocker' = 'has_subjects'
  and public.admin_user_delete_check(pg_temp.id('s3')) ->> 'blocker' = 'active_subscription'
  and public.admin_user_delete_check(pg_temp.id('no')) ->> 'blocker' = 'account_missing'
  and public.admin_user_delete_check(pg_temp.id('s2')) = '{"blocker":null,"paid_orders":1}'::jsonb
  and public.admin_user_delete_check(pg_temp.id('in2')) = '{"blocker":null,"paid_orders":0}'::jsonb,
  'C2. La pregunta de antes no dice el mismo motivo, o no cuenta las compras pagadas');
reset role;
select pg_temp.expect(
  (select count(*) = 6 from auth.users
   where id in (pg_temp.id('adm'), pg_temp.id('own'), pg_temp.id('ad2'), pg_temp.id('ins'), pg_temp.id('s3'), pg_temp.id('in2'))),
  'C2. Un candado dejó borrar una cuenta');
-- Una suscripción que ya no se renueva no frena
update public.course_subscriptions set cancel_at_period_end = true where user_id = pg_temp.id('s3');
select pg_temp.as_user('adm');
select pg_temp.expect(
  public.admin_user_delete_check(pg_temp.id('s3')) ->> 'blocker' is null,
  'C2. Una suscripción cancelada siguió frenando');
reset role;

-- ===================================================================== C3. Deja lo mismo que eliminar la propia
-- Dos cuentas con lo mismo. Una compra pagada, su acceso, avance, un intento y su invitación
insert into public.signup_invitations (email) values ('ap-gemelo1@x.mx'), ('ap-gemelo2@x.mx');
insert into public.orders (user_id, product_id, price_id, list_price_mxn, charged_mxn, status, paid_at, access_months)
  select u, pp.product_id, pp.id, pp.amount_mxn, pp.amount_mxn, 'paid', now(), 6
  from public.product_prices pp, unnest(array[pg_temp.id('t1'), pg_temp.id('t2')]) u
  where pp.product_id = pg_temp.id('PB');
select public.grant_access(u, 'lesson', pg_temp.id('LE'), now() - interval '1 day', now() + interval '60 days', 'migration')
  from unnest(array[pg_temp.id('t1'), pg_temp.id('t2')]) u;
insert into public.lesson_progress (user_id, lesson_id, part, duration_seconds, max_position_seconds, watched_seconds)
  select u, pg_temp.id('LE'), 1, 600, 100, 100 from unnest(array[pg_temp.id('t1'), pg_temp.id('t2')]) u;
insert into public.quiz_attempts (quiz_id, user_id, staff)
  select pg_temp.id('QA'), u, false from unnest(array[pg_temp.id('t1'), pg_temp.id('t2')]) u;
select pg_temp.expect(
  pg_temp.leftovers('t1', 'ap-gemelo1@x.mx') = pg_temp.leftovers('t2', 'ap-gemelo2@x.mx')
  and pg_temp.leftovers('t1', 'ap-gemelo1@x.mx') like '1,1,1,%,1,%,1',
  'C3. Preparación. Las dos cuentas no empiezan iguales');
select set_config('ap.ledger', (select count(*)::text from public.commission_ledger), true);
select pg_temp.as_user('adm');
select pg_temp.expect(
  public.admin_user_delete_check(pg_temp.id('t1')) = '{"blocker":null,"paid_orders":1}'::jsonb,
  'C3. La cuenta con una compra pagada no salió lista para eliminarse');
select public.admin_delete_user(pg_temp.id('t1'));
reset role;
select pg_temp.as_user('t2');
select public.delete_my_account();
reset role;
select pg_temp.expect(
  pg_temp.leftovers('t1', 'ap-gemelo1@x.mx') = pg_temp.leftovers('t2', 'ap-gemelo2@x.mx')
  and pg_temp.leftovers('t1', 'ap-gemelo1@x.mx') like '0,0,0,0,0,%,0',
  'C3. Eliminar desde el panel no deja lo mismo. Panel ' || pg_temp.leftovers('t1', 'ap-gemelo1@x.mx')
    || ' y propia ' || pg_temp.leftovers('t2', 'ap-gemelo2@x.mx'));
select pg_temp.expect(
  (select count(*)::text from public.commission_ledger) = current_setting('ap.ledger')
  and coalesce(current_setting('app.erasing_user', true), '') = '',
  'C3. Se tocó el libro de comisiones, o la marca de borrado quedó puesta');
-- Lo de los demás sigue en su lugar
select pg_temp.expect(
  exists (select 1 from auth.users where id = pg_temp.id('s2'))
  and (select count(*) = 1 from public.orders where user_id = pg_temp.id('s2'))
  and (select count(*) = 1 from public.lesson_progress where user_id = pg_temp.id('s2'))
  and (select count(*) = 1 from public.quiz_attempts where user_id = pg_temp.id('s2')),
  'C3. Eliminar una cuenta se llevó datos de otra persona');

-- ===================================================================== C4. La bitácora
select pg_temp.expect(
  (select count(*) = 1 and bool_and(actor_id = pg_temp.id('adm') and target_id = pg_temp.id('t1')::text
      and detail = '{"role":"student","paid_orders":1}'::jsonb
      and detail::text !~* '@' and detail::text !~* 'gemelo')
   from public.admin_course_actions where action = 'user_deleted' and target_user = pg_temp.id('t1')),
  'C4. Eliminar la cuenta no dejó su renglón, o guardó el correo o el nombre');
select pg_temp.expect(
  not exists (select 1 from public.admin_course_actions where action = 'user_deleted' and target_user = pg_temp.id('t2')),
  'C4. Eliminar la propia cuenta dejó un renglón del panel');
select pg_temp.expect(
  (select pg_get_constraintdef(oid) like '%user_deleted%' and pg_get_constraintdef(oid) like '%access_granted%'
     and pg_get_constraintdef(oid) like '%instructor_panel_write%' and pg_get_constraintdef(oid) like '%subject_instructor_set%'
   from pg_constraint where conrelid = 'public.admin_course_actions'::regclass and conname = 'admin_course_actions_action_check'),
  'C4. El CHECK de la bitácora perdió tipos o no sumó el nuevo');

-- ===================================================================== C5. El dueño y un administrador
select pg_temp.as_user('own');
select pg_temp.expect(
  pg_temp.hint(format('select public.admin_delete_user(%L)', pg_temp.id('own'))) = 'self'
  and public.admin_user_delete_check(pg_temp.id('ad2')) ->> 'blocker' is null,
  'C5. El dueño se pudo eliminar a sí mismo, o no puede eliminar a un administrador');
select public.admin_delete_user(pg_temp.id('ad2'));
reset role;
select pg_temp.expect(
  not exists (select 1 from auth.users where id = pg_temp.id('ad2'))
  and (select count(*) = 1 from public.admin_course_actions
       where action = 'user_deleted' and actor_id = pg_temp.id('own') and detail ->> 'role' = 'admin'),
  'C5. El dueño no eliminó al administrador, o no quedó en la bitácora');
-- Un instructor sin cursos sí se elimina. Con cursos, hasta reasignarlos
select pg_temp.as_user('adm');
select public.admin_delete_user(pg_temp.id('in2'));
select public.admin_assign_subject_instructor(pg_temp.id('SA'), pg_temp.id('adm'));
select pg_temp.expect(
  public.admin_user_delete_check(pg_temp.id('ins')) ->> 'blocker' is null,
  'C5. Con sus cursos ya reasignados el instructor siguió frenado');
reset role;
select pg_temp.expect(not exists (select 1 from auth.users where id = pg_temp.id('in2')),
  'C5. El instructor sin cursos no se eliminó');

-- ===================================================================== C6. Los mismos pasos que delete_my_account
-- delete_my_account no se redefine, porque su texto está amarrado al plan b10. Si alguien le cambia un paso, esta
-- prueba avisa para llevarlo también a account_erase_core
do $$
declare
  v_mine text := pg_get_functiondef('public.delete_my_account()'::regprocedure);
  v_core text := pg_get_functiondef('public.account_erase_core(uuid)'::regprocedure);
  v_step text;
begin
  foreach v_step in array array[
    'pg_advisory_xact_lock(hashtextextended(''sync:'' ||',
    'select lower(btrim(email)) into v_email from auth.users where id =',
    'perform set_config(''app.erasing_user'',',
    'delete from public.signup_invitations where email = v_email;',
    'delete from auth.users where id =',
    'perform set_config(''app.erasing_user'', '''', true);'
  ] loop
    if position(v_step in v_mine) = 0 or position(v_step in v_core) = 0 then
      raise exception 'FALLA C6. delete_my_account y account_erase_core ya no comparten el paso %', v_step;
    end if;
  end loop;
  -- Ningún borrado más en una que en la otra
  if (select count(*) from regexp_matches(v_mine, 'delete from', 'gi'))
     <> (select count(*) from regexp_matches(v_core, 'delete from', 'gi')) then
    raise exception 'FALLA C6. delete_my_account y account_erase_core no borran lo mismo';
  end if;
end $$;

rollback;

select 'TODAS LAS PRUEBAS DE ELIMINAR CLASE Y CUENTA PASARON' as resultado;
