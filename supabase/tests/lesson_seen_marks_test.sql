-- Pruebas del avance de las clases (migración 20270121000009_lesson_seen_marks.sql). Usa usuarios y catálogo propios
-- (prefijo 5e) y todo va en una sola transacción que se deshace, así que no deja nada en la base
--   M1  sin sesión no se llama a nada y la tabla de marcas no se lee
--   M2  progreso en una clase de YouTube. Se guarda, con los mismos topes que en Bunny, y nunca baja
--   M3  porcentaje. Con la duración del servidor, y sin ella solo el respaldo que ve el propio alumno
--   M4  marcar y desmarcar. Con acceso, sin acceso, quien administra la clase y otro dispositivo
--   M5  la marca no suma video visto. Ni segundos, ni porcentaje, ni la regla de devoluciones
--   M6  my_lesson_progress. Cada quien ve solo lo suyo
--   M7  permisos de tabla y de funciones, y repetir la migración no los cambia
-- Cada bloque falla con un error si algo no cumple
\set ON_ERROR_STOP on

create or replace function pg_temp.id(k text) returns uuid language plpgsql immutable as $$
declare
  v text := '{
    "adm": "5e000000-0000-0000-0000-0000000000a1", "in1": "5e000000-0000-0000-0000-0000000000b1",
    "u1": "5e000000-0000-0000-0000-0000000000c1", "u2": "5e000000-0000-0000-0000-0000000000c2",
    "u3": "5e000000-0000-0000-0000-0000000000c3", "u4": "5e000000-0000-0000-0000-0000000000c4",
    "S1": "5e100000-0000-0000-0000-000000000001", "B1": "5e200000-0000-0000-0000-000000000001",
    "L1": "5e300000-0000-0000-0000-000000000001", "L2": "5e300000-0000-0000-0000-000000000002",
    "L3": "5e300000-0000-0000-0000-000000000003", "L4": "5e300000-0000-0000-0000-000000000004",
    "L5": "5e300000-0000-0000-0000-000000000005", "L6": "5e300000-0000-0000-0000-000000000006"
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

begin;

-- ===================================================================== Preparación, como dueño de la base
insert into auth.users (id, email, raw_user_meta_data) values
  (pg_temp.id('adm'), '5e-admin@x.mx', '{"alias":"5E Admin"}'),
  (pg_temp.id('in1'), '5e-instructor@x.mx', '{"alias":"5E Instructor"}'),
  (pg_temp.id('u1'), '5e-sin-acceso@x.mx', '{"alias":"5E Sin acceso"}'),
  (pg_temp.id('u2'), '5e-con-acceso@x.mx', '{"alias":"5E Con acceso"}'),
  (pg_temp.id('u3'), '5e-otro-alumno@x.mx', '{"alias":"5E Otro alumno"}'),
  (pg_temp.id('u4'), '5e-dispositivo@x.mx', '{"alias":"5E Dispositivo"}');
update public.user_roles set role = 'admin' where user_id = pg_temp.id('adm');
update public.user_roles set role = 'instructor' where user_id = pg_temp.id('in1');

insert into public.subjects (id, slug, title, instructor_id, status, position) values
  (pg_temp.id('S1'), '5e-histologia', '5E Histología', pg_temp.id('in1'), 'published', 1);
insert into public.blocks (id, subject_id, slug, title, status, position) values
  (pg_temp.id('B1'), pg_temp.id('S1'), 'epitelios', 'Epitelios', 'published', 1);
-- L1 solo YouTube con la duración de la clase. L2 solo YouTube sin ninguna duración. L3 en Bunny con duración en la
-- parte. L4 sin video. L5 con dos partes de YouTube sin duración. L6 YouTube con duración en la parte
insert into public.lessons (id, block_id, title, status, position, is_free_sample, duration_seconds) values
  (pg_temp.id('L1'), pg_temp.id('B1'), 'YouTube con duración', 'published', 1, false, 900),
  (pg_temp.id('L2'), pg_temp.id('B1'), 'YouTube sin duración', 'published', 2, false, null),
  (pg_temp.id('L3'), pg_temp.id('B1'), 'Bunny', 'published', 3, false, 600),
  (pg_temp.id('L4'), pg_temp.id('B1'), 'Sin video', 'published', 4, false, 300),
  (pg_temp.id('L5'), pg_temp.id('B1'), 'YouTube en dos partes', 'published', 5, false, null),
  (pg_temp.id('L6'), pg_temp.id('B1'), 'YouTube con duración en la parte', 'published', 6, false, null);
insert into public.lesson_assets (lesson_id, kind, part, title, duration_seconds, bunny_video_id, youtube_id) values
  (pg_temp.id('L1'), 'video', 1, '', null, null, 'dQw4w9WgXcQ'),
  (pg_temp.id('L2'), 'video', 1, '', null, null, 'dQw4w9WgXcQ'),
  (pg_temp.id('L3'), 'video', 1, '', 600, '5e5e5e5e-0000-4000-8000-000000000003', null),
  (pg_temp.id('L5'), 'video', 1, '', null, null, 'dQw4w9WgXcQ'),
  (pg_temp.id('L5'), 'video', 2, '', null, null, 'dQw4w9WgXcQ'),
  (pg_temp.id('L6'), 'video', 1, '', 400, null, 'dQw4w9WgXcQ');

select public.grant_access(pg_temp.id('u2'), 'subject', pg_temp.id('S1'), now(), now() + interval '30 days', 'migration');
select public.grant_access(pg_temp.id('u3'), 'subject', pg_temp.id('S1'), now(), now() + interval '30 days', 'migration');
select public.grant_access(pg_temp.id('u4'), 'subject', pg_temp.id('S1'), now(), now() + interval '30 days', 'migration');
-- La sesión registrada de u4 es ses-real. Una sesión distinta no es el dispositivo activo
insert into public.device_sessions (user_id, device_id, label, session_id)
  values (pg_temp.id('u4'), '5e-dev', 'Chrome en Windows', 'ses-real');

-- ===================================================================== M1. Sin sesión
select pg_temp.as_anon();
select pg_temp.expect(
  pg_temp.state($q$select public.set_lesson_seen(pg_temp.id('L1'), true)$q$) = '42501'
  and pg_temp.state($q$select * from public.my_lesson_progress()$q$) = '42501'
  and pg_temp.state($q$select public.record_lesson_progress(pg_temp.id('L1'), 1, 10, 10, 900)$q$) = '42501'
  and pg_temp.state($q$select public.lesson_reported_percent(pg_temp.id('u2'), pg_temp.id('L1'))$q$) = '42501',
  'M1. Sin sesión se pudo llamar a una función del avance');
select pg_temp.expect(pg_temp.state('select count(*) from public.lesson_seen_marks') = '42501',
  'M1. Sin sesión se pudo leer lesson_seen_marks');
reset role;

-- ===================================================================== M2. Progreso en YouTube
-- Primer aviso. Dice 500 segundos nuevos y se guardan 60, el tope del primer aviso
select pg_temp.as_user('u2');
select pg_temp.expect(
  public.record_lesson_progress(pg_temp.id('L1'), 1, 500, 500, 900)
    = '{"ok": true, "recorded": true, "watched_seconds": 60, "max_position_seconds": 500, "duration_seconds": 900}'::jsonb,
  'M2. El primer aviso de una clase de YouTube debe guardarse con el tope de 60 segundos');
-- Otro aviso al instante no cuenta
select pg_temp.expect(
  (public.record_lesson_progress(pg_temp.id('L1'), 1, 600, 15, 900) ->> 'reason') = 'throttled',
  'M2. Un segundo aviso inmediato debe toparse también en YouTube');
-- Una parte que no existe sigue sin guardar nada, y una clase sin video también
select pg_temp.expect(
  public.record_lesson_progress(pg_temp.id('L1'), 2, 5, 5, 900) = '{"ok": false, "reason": "no_video"}'::jsonb
  and public.record_lesson_progress(pg_temp.id('L4'), 1, 5, 5, 300) = '{"ok": false, "reason": "no_video"}'::jsonb,
  'M2. Una parte o una clase sin video no guarda progreso');
reset role;

-- Pasan 10 segundos. El tope es 10 * 2.5 + 5 = 30 segundos nuevos, aunque diga 5000
update public.lesson_progress set last_reported_at = now() - interval '10 seconds'
  where user_id = pg_temp.id('u2') and lesson_id = pg_temp.id('L1');
select pg_temp.as_user('u2');
select pg_temp.expect(
  (public.record_lesson_progress(pg_temp.id('L1'), 1, 520, 5000, 99999) ->> 'watched_seconds')::int = 90,
  'M2. Los segundos nuevos deben toparse por el tiempo real transcurrido');
reset role;
select pg_temp.expect(
  (select duration_seconds from public.lesson_progress
    where user_id = pg_temp.id('u2') and lesson_id = pg_temp.id('L1')) = 900,
  'M2. La duración guardada es la del servidor, no la que dice el navegador');

-- Nunca baja. Posición menor y cero segundos nuevos dejan todo igual
update public.lesson_progress set last_reported_at = now() - interval '60 seconds'
  where user_id = pg_temp.id('u2') and lesson_id = pg_temp.id('L1');
select pg_temp.as_user('u2');
create temp table m2low on commit drop as
  select public.record_lesson_progress(pg_temp.id('L1'), 1, 5, 0, 900) as r;
select pg_temp.expect(
  (select (r ->> 'max_position_seconds')::int = 520 and (r ->> 'watched_seconds')::int = 90 from m2low),
  'M2. Una posición menor no debe bajar el máximo ni los segundos vistos. Respuesta ' || (select r::text from m2low));
reset role;

-- Lo visto no pasa de la duración de la clase (900)
update public.lesson_progress set last_reported_at = now() - interval '1000 seconds', watched_seconds = 890
  where user_id = pg_temp.id('u2') and lesson_id = pg_temp.id('L1');
select pg_temp.as_user('u2');
create temp table m2cap on commit drop as
  select public.record_lesson_progress(pg_temp.id('L1'), 1, 9999, 500, 900) as r;
select pg_temp.expect(
  (select (r ->> 'watched_seconds')::int = 900 and (r ->> 'max_position_seconds')::int = 900 from m2cap),
  'M2. Lo visto y la posición no pasan de la duración. Respuesta ' || (select r::text from m2cap));
reset role;

-- Sin acceso no se guarda. Quien administra la clase no deja progreso de alumno. Otro dispositivo tampoco
select pg_temp.as_user('u1');
select pg_temp.expect(
  public.record_lesson_progress(pg_temp.id('L1'), 1, 10, 10, 900) = '{"ok": false, "reason": "no_access"}'::jsonb,
  'M2. Un alumno sin acceso guardó progreso en YouTube');
select pg_temp.as_user('in1');
select pg_temp.expect(
  public.record_lesson_progress(pg_temp.id('L1'), 1, 10, 10, 900)
    = '{"ok": true, "reason": "staff", "recorded": false}'::jsonb,
  'M2. Quien administra la clase no debe dejar progreso');
select pg_temp.as_user('u4', 'ses-otra');
select pg_temp.expect(
  public.record_lesson_progress(pg_temp.id('L1'), 1, 10, 10, 900) = '{"ok": false, "reason": "device"}'::jsonb,
  'M2. Un dispositivo que no es el activo guardó progreso');
reset role;
select pg_temp.expect(
  (select count(*) from public.lesson_progress
    where user_id in (pg_temp.id('u1'), pg_temp.id('in1'), pg_temp.id('u4'))) = 0,
  'M2. Quedó progreso de quien no debía');

-- ===================================================================== M3. Porcentaje
-- L1. 900 de 900 con la duración de la clase
set local role service_role;
select pg_temp.expect(public.lesson_watch_percent(pg_temp.id('u2'), pg_temp.id('L1')) = 100.0,
  'M3. L1 debía ir en 100 por ciento. Salió '
    || coalesce(public.lesson_watch_percent(pg_temp.id('u2'), pg_temp.id('L1'))::text, 'null'));
-- Sin progreso, una clase de YouTube con duración da cero y no desconocido
select pg_temp.expect(public.lesson_watch_percent(pg_temp.id('u3'), pg_temp.id('L1')) = 0,
  'M3. Sin progreso una clase de YouTube con duración debía dar 0');
select pg_temp.expect(public.lesson_watch_percent(pg_temp.id('u2'), pg_temp.id('L4')) is null,
  'M3. Una clase sin video debía dar desconocido');
reset role;

-- L6. La duración de la parte de YouTube que guardó el servidor manda. 40 de 400 es 10 por ciento
select pg_temp.as_user('u2');
select pg_temp.expect(
  (public.record_lesson_progress(pg_temp.id('L6'), 1, 40, 40, 86400) ->> 'duration_seconds')::int = 400,
  'M3. Debía guardarse el aviso de L6 con la duración de la parte');
reset role;
set local role service_role;
select pg_temp.expect(public.lesson_watch_percent(pg_temp.id('u2'), pg_temp.id('L6')) = 10.0,
  'M3. L6 debía ir en 10 por ciento');
reset role;

-- L2. El servidor no conoce ninguna duración. lesson_watch_percent sigue en desconocido aunque el navegador diga 300.
-- El respaldo, que solo ve el propio alumno, usa la duración del reproductor. 60 de 300 es 20 por ciento
select pg_temp.as_user('u2');
select pg_temp.expect(
  (public.record_lesson_progress(pg_temp.id('L2'), 1, 60, 60, 300) ->> 'watched_seconds')::int = 60,
  'M3. Debía guardarse el aviso de L2');
select pg_temp.expect(
  pg_temp.state($q$select public.lesson_reported_percent(pg_temp.id('u2'), pg_temp.id('L2'))$q$) = '42501'
  and pg_temp.state($q$select public.lesson_watch_percent(pg_temp.id('u2'), pg_temp.id('L2'))$q$) = '42501',
  'M3. Un alumno pudo llamar directo a las funciones del porcentaje');
reset role;
set local role service_role;
select pg_temp.expect(public.lesson_watch_percent(pg_temp.id('u2'), pg_temp.id('L2')) is null,
  'M3. Sin duración conocida por el servidor el porcentaje debe ser desconocido');
select pg_temp.expect(
  pg_temp.state($q$select public.lesson_reported_percent(pg_temp.id('u2'), pg_temp.id('L2'))$q$) = '42501',
  'M3. El servidor no debe ejecutar el respaldo del porcentaje');
reset role;
select pg_temp.expect(public.lesson_reported_percent(pg_temp.id('u2'), pg_temp.id('L2')) = 20.0,
  'M3. El respaldo de L2 debía dar 20 por ciento. Salió '
    || coalesce(public.lesson_reported_percent(pg_temp.id('u2'), pg_temp.id('L2'))::text, 'null'));

-- L5. Dos partes sin duración y solo la primera vista. El respaldo no responde, para no dar por completa la clase
select pg_temp.as_user('u2');
select pg_temp.expect(
  (public.record_lesson_progress(pg_temp.id('L5'), 1, 50, 50, 100) ->> 'watched_seconds')::int = 50,
  'M3. Debía guardarse el aviso de la parte 1 de L5');
reset role;
select pg_temp.expect(public.lesson_reported_percent(pg_temp.id('u2'), pg_temp.id('L5')) is null,
  'M3. Con una parte sin duración el respaldo debía dar desconocido');
select pg_temp.as_user('u2');
select pg_temp.expect(
  (public.record_lesson_progress(pg_temp.id('L5'), 2, 25, 25, 100) ->> 'watched_seconds')::int = 25,
  'M3. Debía guardarse el aviso de la parte 2 de L5');
reset role;
select pg_temp.expect(public.lesson_reported_percent(pg_temp.id('u2'), pg_temp.id('L5')) = 37.5,
  'M3. Con las dos partes el respaldo de L5 debía dar 37.5 (75 de 200)');

-- ===================================================================== M4. Marcar y desmarcar
-- Lo visto por u2 antes de marcar nada
create temp table m4before on commit drop as
  select lesson_id, part, watched_seconds, max_position_seconds, duration_seconds, last_reported_at, updated_at
  from public.lesson_progress where user_id = pg_temp.id('u2');

select pg_temp.as_user('u2');
select pg_temp.expect(
  public.set_lesson_seen(pg_temp.id('L3'), true) = '{"ok": true, "seen": true, "recorded": true}'::jsonb,
  'M4. Un alumno con acceso debía poder marcar la clase');
-- Marcar otra vez no duplica ni falla. Una clase sin video también se puede marcar
select pg_temp.expect(
  public.set_lesson_seen(pg_temp.id('L3'), true) = '{"ok": true, "seen": true, "recorded": true}'::jsonb
  and public.set_lesson_seen(pg_temp.id('L4'), true) = '{"ok": true, "seen": true, "recorded": true}'::jsonb,
  'M4. Marcar dos veces o marcar una clase sin video debía funcionar');
select pg_temp.expect(
  pg_temp.state($q$select public.set_lesson_seen(null, true)$q$) = '22023'
  and pg_temp.state($q$select public.set_lesson_seen(pg_temp.id('L3'), null)$q$) = '22023',
  'M4. Datos vacíos debían fallar');
-- El alumno no lee ni escribe la tabla directo
select pg_temp.expect(
  pg_temp.state('select count(*) from public.lesson_seen_marks') = '42501'
  and pg_temp.state($q$insert into public.lesson_seen_marks (user_id, lesson_id)
    values (pg_temp.id('u2'), pg_temp.id('L1'))$q$) = '42501'
  and pg_temp.state('delete from public.lesson_seen_marks') = '42501',
  'M4. Un alumno pudo leer o escribir lesson_seen_marks directo');
reset role;
select pg_temp.expect(
  (select count(*) from public.lesson_seen_marks where user_id = pg_temp.id('u2')) = 2,
  'M4. Debían quedar dos marcas de u2');

-- Desmarcar quita solo esa
select pg_temp.as_user('u2');
select pg_temp.expect(
  public.set_lesson_seen(pg_temp.id('L4'), false) = '{"ok": true, "seen": false, "recorded": true}'::jsonb
  and public.set_lesson_seen(pg_temp.id('L4'), false) = '{"ok": true, "seen": false, "recorded": true}'::jsonb,
  'M4. Desmarcar, y desmarcar lo que no está marcado, debía funcionar');
reset role;
select pg_temp.expect(
  (select array_agg(lesson_id) from public.lesson_seen_marks where user_id = pg_temp.id('u2')) = array[pg_temp.id('L3')],
  'M4. Debía quedar solo la marca de L3');

-- Sin acceso, quien administra la clase y otro dispositivo no dejan marca
select pg_temp.as_user('u1');
select pg_temp.expect(
  public.set_lesson_seen(pg_temp.id('L3'), true) = '{"ok": false, "reason": "no_access"}'::jsonb
  and public.set_lesson_seen(gen_random_uuid(), true) = '{"ok": false, "reason": "no_access"}'::jsonb,
  'M4. Un alumno sin acceso marcó una clase');
select pg_temp.as_user('in1');
select pg_temp.expect(
  public.set_lesson_seen(pg_temp.id('L3'), true) = '{"ok": true, "reason": "staff", "recorded": false}'::jsonb,
  'M4. Quien administra la clase no debe dejar marca');
select pg_temp.as_user('u4', 'ses-otra');
select pg_temp.expect(
  public.set_lesson_seen(pg_temp.id('L3'), true) = '{"ok": false, "reason": "device"}'::jsonb,
  'M4. Un dispositivo que no es el activo marcó una clase');
select pg_temp.as_user('u4', 'ses-real');
select pg_temp.expect(
  public.set_lesson_seen(pg_temp.id('L3'), true) = '{"ok": true, "seen": true, "recorded": true}'::jsonb,
  'M4. El dispositivo activo debía poder marcar');
reset role;
select pg_temp.expect(
  (select count(*) from public.lesson_seen_marks
    where user_id in (pg_temp.id('u1'), pg_temp.id('in1'))) = 0
  and (select count(*) from public.lesson_seen_marks where user_id = pg_temp.id('u4')) = 1,
  'M4. Las marcas de quien no debía, o la del dispositivo activo, no quedaron como se esperaba');

-- ===================================================================== M5. La marca no es video visto
-- Marcar no tocó ni una fila de lesson_progress
select pg_temp.expect(
  not exists (
    (select lesson_id, part, watched_seconds, max_position_seconds, duration_seconds, last_reported_at, updated_at
      from public.lesson_progress where user_id = pg_temp.id('u2')
     except select * from m4before)
    union all
    (select * from m4before
     except select lesson_id, part, watched_seconds, max_position_seconds, duration_seconds, last_reported_at, updated_at
      from public.lesson_progress where user_id = pg_temp.id('u2'))),
  'M5. Marcar o desmarcar cambió lesson_progress');
-- L3 está marcada por u2 y por u4, sin un segundo visto. Sigue en cero por ciento
set local role service_role;
select pg_temp.expect(
  public.lesson_watch_percent(pg_temp.id('u2'), pg_temp.id('L3')) = 0
  and public.lesson_watch_percent(pg_temp.id('u4'), pg_temp.id('L3')) = 0,
  'M5. Una clase marcada a mano debía seguir en 0 por ciento visto');
reset role;
-- Las marcas las tocan my_lesson_progress y set_lesson_seen, y las lee el avance de Mis alumnos del panel del instructor
-- (instr_students, desde 20270122000001_instructor_fixes.sql). La regla de devoluciones (course_order_watch_stats y
-- quien la llama) sigue leyendo solo lesson_progress, que es lo reproducido
select pg_temp.expect(
  (select array_agg(p.proname::text order by p.proname::text) from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.prosrc like '%lesson_seen_marks%')
    = array['instr_students', 'my_lesson_progress', 'set_lesson_seen'],
  'M5. Solo instr_students, my_lesson_progress y set_lesson_seen deben tocar las marcas. Las tocan '
    || coalesce((select string_agg(p.proname::text, ', ' order by p.proname::text) from pg_proc p
      where p.pronamespace = 'public'::regnamespace and p.prosrc like '%lesson_seen_marks%'), 'ninguna'));
select pg_temp.expect(
  position('lesson_seen_marks' in pg_get_functiondef('public.course_order_watch_stats(uuid)'::regprocedure)) = 0
  and position('lesson_progress' in pg_get_functiondef('public.course_order_watch_stats(uuid)'::regprocedure)) > 0,
  'M5. La regla de devoluciones debe medir solo lesson_progress');

-- ===================================================================== M6. my_lesson_progress
select pg_temp.as_user('u2');
create temp table m6 on commit drop as select * from public.my_lesson_progress();
reset role;
select pg_temp.expect(
  (select array_agg(lesson_id order by lesson_id) from m6)
    = array[pg_temp.id('L1'), pg_temp.id('L2'), pg_temp.id('L3'), pg_temp.id('L5'), pg_temp.id('L6')],
  'M6. u2 debía listar sus cuatro clases con progreso y la marcada. Salió '
    || coalesce((select array_agg(lesson_id order by lesson_id)::text from m6), 'nada'));
select pg_temp.expect(
  (select watched_seconds = 900 and watched_percent = 100.0 and not seen_marked and last_watched_at is not null
    from m6 where lesson_id = pg_temp.id('L1')),
  'M6. L1 debía ir completa por lo visto y sin marca');
select pg_temp.expect(
  (select watched_seconds = 60 and watched_percent = 20.0 and not seen_marked
    from m6 where lesson_id = pg_temp.id('L2')),
  'M6. L2 debía traer el porcentaje de respaldo, 20');
select pg_temp.expect(
  (select watched_seconds = 0 and watched_percent = 0 and seen_marked and last_watched_at is null
    from m6 where lesson_id = pg_temp.id('L3')),
  'M6. L3 debía venir marcada, con cero visto');
select pg_temp.expect(
  (select watched_seconds = 75 and watched_percent = 37.5 from m6 where lesson_id = pg_temp.id('L5'))
  and (select watched_seconds = 40 and watched_percent = 10.0 from m6 where lesson_id = pg_temp.id('L6')),
  'M6. L5 y L6 debían traer 37.5 y 10 por ciento');

-- Cada quien ve solo lo suyo. u3 no tiene nada y u4 solo su marca
select pg_temp.as_user('u3');
select pg_temp.expect((select count(*) from public.my_lesson_progress()) = 0,
  'M6. Un alumno sin progreso ni marcas debía recibir una lista vacía');
select pg_temp.as_user('u4', 'ses-real');
select pg_temp.expect(
  (select array_agg(lesson_id) from public.my_lesson_progress() where seen_marked) = array[pg_temp.id('L3')]
  and (select count(*) from public.my_lesson_progress()) = 1,
  'M6. u4 debía ver solo su marca');
-- Otro dispositivo lanza 42501, como my_course_lessons
select pg_temp.as_user('u4', 'ses-otra');
select pg_temp.expect(pg_temp.state($q$select * from public.my_lesson_progress()$q$) = '42501',
  'M6. Un dispositivo que no es el activo debía recibir 42501');
reset role;

-- Mis cursos ya trae el avance de YouTube por my_course_lessons, sin cambiar esa función
select pg_temp.as_user('u2');
select pg_temp.expect(
  (select watched_seconds = 900 and watched_percent = 100.0 from public.my_course_lessons()
    where lesson_id = pg_temp.id('L1')),
  'M6. my_course_lessons debía traer el avance de la clase de YouTube');
reset role;

-- Borrar la clase o la cuenta se lleva sus marcas (las dos llaves foráneas van en cascada)
select pg_temp.expect(
  (select count(*) from pg_constraint
    where conrelid = 'public.lesson_seen_marks'::regclass and contype = 'f' and confdeltype = 'c') = 2,
  'M6. Las dos llaves foráneas de lesson_seen_marks debían borrar en cascada');

-- ===================================================================== M7. Permisos
select pg_temp.expect(
  not has_table_privilege('anon', 'public.lesson_seen_marks', 'select,insert,update,delete')
  and not has_table_privilege('authenticated', 'public.lesson_seen_marks', 'select,insert,update,delete')
  and not has_table_privilege('service_role', 'public.lesson_seen_marks', 'select,insert,update,delete')
  and (select relrowsecurity from pg_class where oid = 'public.lesson_seen_marks'::regclass)
  and (select count(*) = 0 from pg_policies where schemaname = 'public' and tablename = 'lesson_seen_marks'),
  'M7. lesson_seen_marks no debe tener permisos de tabla para la API, y sí RLS sin políticas');
do $$
declare
  r record;
  n integer := 0;
  v_session constant text[] := array['record_lesson_progress', 'set_lesson_seen', 'my_lesson_progress'];
  v_service constant text[] := array['lesson_watch_percent'];
  v_internal constant text[] := array['lesson_reported_percent'];
begin
  for r in
    select p.oid::regprocedure::text as f, p.proname::text as name, p.proacl, p.prosecdef
    from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
    where ns.nspname = 'public' and p.proname = any (v_session || v_service || v_internal)
  loop
    n := n + 1;
    if r.proacl is null or exists (select 1 from aclexplode(r.proacl) a where a.grantee = 0) then
      raise exception 'FALLA M7. public puede ejecutar %', r.f;
    end if;
    if has_function_privilege('anon', r.f, 'execute') then
      raise exception 'FALLA M7. anon puede ejecutar %', r.f;
    end if;
    if has_function_privilege('authenticated', r.f, 'execute') <> (r.name = any (v_session)) then
      raise exception 'FALLA M7. authenticated tiene un permiso equivocado en %', r.f;
    end if;
    if has_function_privilege('service_role', r.f, 'execute') <> (r.name = any (v_service)) then
      raise exception 'FALLA M7. service_role tiene un permiso equivocado en %', r.f;
    end if;
    if not r.prosecdef or not exists (
      select 1 from pg_proc q, unnest(q.proconfig) c where q.oid = r.f::regprocedure and c = 'search_path=public, pg_temp') then
      raise exception 'FALLA M7. % no es security definer con search_path fijo', r.f;
    end if;
  end loop;
  if n <> 5 then raise exception 'FALLA M7. Se esperaban 5 funciones y hay %', n; end if;
end $$;

-- Repetir la migración no cambia los permisos ni borra marcas
create temp table m7acl on commit drop as
  select p.oid, p.proacl from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
  where ns.nspname = 'public'
    and p.proname in ('record_lesson_progress', 'set_lesson_seen', 'my_lesson_progress', 'lesson_watch_percent',
      'lesson_reported_percent');
\ir ../migrations/20270121000009_lesson_seen_marks.sql
select pg_temp.expect(
  not exists (select 1 from m7acl a join pg_proc p on p.oid = a.oid where p.proacl is distinct from a.proacl)
  and (select count(*) from public.lesson_seen_marks where user_id = pg_temp.id('u2')) = 1
  and not has_table_privilege('authenticated', 'public.lesson_seen_marks', 'select,insert,update,delete'),
  'M7. Repetir la migración cambió permisos o borró marcas');

rollback;

\echo 'TODAS LAS PRUEBAS DEL AVANCE DE LAS CLASES PASARON'
