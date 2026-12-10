-- Pruebas del video de C1 (migración 20261212000001_lesson_video_progress.sql). Corre sobre la misma base que
-- las demás, con usuarios y catálogo propios (prefijo c1). Prueba por rol
--   V1  sin sesión no se llama a nada
--   V2  alumno sin acceso. No recibe el id del video, ni de las partes
--   V3  alumno con acceso. Recibe el video, la marca de agua y las partes sin ids
--   V4  quien administra la clase. Solo la suya, también en borrador
--   V5  progreso. Con acceso, con tope, sin bajar, sin escribir directo
--   V6  porcentaje visto
--   V7  subida. Solo quien administra la clase guarda el id
--   V8  permisos de tabla y de funciones
-- Cada bloque falla con un error si algo no cumple
\set ON_ERROR_STOP on

create or replace function pg_temp.id(k text) returns uuid language plpgsql immutable as $$
declare
  v text := '{
    "adm": "c1000000-0000-0000-0000-0000000000a1",
    "in1": "c1000000-0000-0000-0000-0000000000b1", "in2": "c1000000-0000-0000-0000-0000000000b2",
    "u1": "c1000000-0000-0000-0000-0000000000c1", "u2": "c1000000-0000-0000-0000-0000000000c2",
    "u3": "c1000000-0000-0000-0000-0000000000c3", "u4": "c1000000-0000-0000-0000-0000000000c4",
    "S1": "c1100000-0000-0000-0000-000000000001", "S2": "c1100000-0000-0000-0000-000000000002",
    "B1": "c1200000-0000-0000-0000-000000000001", "B2": "c1200000-0000-0000-0000-000000000002",
    "L1": "c1300000-0000-0000-0000-000000000001", "L2": "c1300000-0000-0000-0000-000000000002",
    "L3": "c1300000-0000-0000-0000-000000000003", "L4": "c1300000-0000-0000-0000-000000000004",
    "L5": "c1300000-0000-0000-0000-000000000005", "L6": "c1300000-0000-0000-0000-000000000006",
    "L7": "c1300000-0000-0000-0000-000000000007"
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

-- ===================================================================== Preparación, como dueño de la base
insert into auth.users (id, email, raw_user_meta_data) values
  (pg_temp.id('adm'), 'c1-admin@x.mx', '{"alias":"C1 Admin"}'),
  (pg_temp.id('in1'), 'c1-instructor1@x.mx', '{"alias":"C1 Instructor 1"}'),
  (pg_temp.id('in2'), 'c1-instructor2@x.mx', '{"alias":"C1 Instructor 2"}'),
  (pg_temp.id('u1'), 'c1-sin-acceso@x.mx', '{"alias":"C1 Sin acceso"}'),
  (pg_temp.id('u2'), 'c1-con-acceso@x.mx', '{"alias":"C1 Con acceso"}'),
  (pg_temp.id('u3'), 'c1-otra-clase@x.mx', '{"alias":"C1 Otra clase"}'),
  (pg_temp.id('u4'), 'c1-vencido@x.mx', '{"alias":"C1 Vencido"}');
update public.user_roles set role = 'admin' where user_id = pg_temp.id('adm');
update public.user_roles set role = 'instructor' where user_id in (pg_temp.id('in1'), pg_temp.id('in2'));

insert into public.subjects (id, slug, title, instructor_id, status, position) values
  (pg_temp.id('S1'), 'c1-anatomia', 'C1 Anatomía', pg_temp.id('in1'), 'published', 1),
  (pg_temp.id('S2'), 'c1-bioquimica', 'C1 Bioquímica', pg_temp.id('in2'), 'published', 2);
insert into public.blocks (id, subject_id, slug, title, status, position) values
  (pg_temp.id('B1'), pg_temp.id('S1'), 'torax', 'Tórax', 'published', 1),
  (pg_temp.id('B2'), pg_temp.id('S2'), 'lipidos', 'Lípidos', 'published', 1);
-- L1 con dos partes en Bunny, L2 solo con YouTube, L3 muestra gratis, L4 en borrador, L5 sin video, L6 de la otra materia
insert into public.lessons (id, block_id, title, status, position, is_free_sample, duration_seconds) values
  (pg_temp.id('L1'), pg_temp.id('B1'), 'Mediastino', 'published', 1, false, 1000),
  (pg_temp.id('L2'), pg_temp.id('B1'), 'Faringe', 'published', 2, false, 900),
  (pg_temp.id('L3'), pg_temp.id('B1'), 'Muestra gratis', 'published', 3, true, 300),
  (pg_temp.id('L4'), pg_temp.id('B1'), 'Clase en borrador', 'draft', 4, false, 300),
  (pg_temp.id('L5'), pg_temp.id('B1'), 'Clase sin video', 'published', 5, false, 300),
  (pg_temp.id('L6'), pg_temp.id('B2'), 'Beta oxidación', 'published', 1, false, 1500);
-- L7 con video en Bunny sin ninguna duración conocida, ni en la parte ni en la clase
insert into public.lessons (id, block_id, title, status, position, is_free_sample, duration_seconds) values
  (pg_temp.id('L7'), pg_temp.id('B1'), 'Clase sin duración', 'published', 7, false, null);
insert into public.lesson_assets (lesson_id, kind, part, title, duration_seconds, bunny_video_id, youtube_id) values
  (pg_temp.id('L1'), 'video', 1, 'Parte uno', 600, 'c1c1c1c1-0000-4000-8000-000000000001', null),
  (pg_temp.id('L1'), 'video', 2, 'Parte dos', 400, 'c1c1c1c1-0000-4000-8000-000000000002', null),
  (pg_temp.id('L2'), 'video', 1, '', null, null, 'dQw4w9WgXcQ'),
  (pg_temp.id('L3'), 'video', 1, '', null, 'c1c1c1c1-0000-4000-8000-000000000003', null),
  (pg_temp.id('L4'), 'video', 1, '', null, 'c1c1c1c1-0000-4000-8000-000000000004', null),
  (pg_temp.id('L6'), 'video', 1, '', null, 'c1c1c1c1-0000-4000-8000-000000000006', null),
  (pg_temp.id('L7'), 'video', 1, '', null, 'c1c1c1c1-0000-4000-8000-000000000007', null);

-- u2 tiene la materia 1 y u3 solo la materia 2
select public.grant_access(pg_temp.id('u2'), 'subject', pg_temp.id('S1'), now(), now() + interval '30 days', 'migration');
select public.grant_access(pg_temp.id('u3'), 'subject', pg_temp.id('S2'), now(), now() + interval '30 days', 'migration');
select public.grant_access(pg_temp.id('u4'), 'subject', pg_temp.id('S1'), now() - interval '400 days',
  now() - interval '35 days', 'migration');

-- ===================================================================== V1. Sin sesión
begin;
select pg_temp.as_anon();
select pg_temp.expect(
  pg_temp.state($q$select public.lesson_playback_grant(pg_temp.id('L1'), 1)$q$) = '42501',
  'V1. Sin sesión se pudo pedir la reproducción');
select pg_temp.expect(
  pg_temp.state($q$select public.record_lesson_progress(pg_temp.id('L1'), 1, 10, 10, 600)$q$) = '42501',
  'V1. Sin sesión se pudo guardar progreso');
select pg_temp.expect(
  pg_temp.state($q$select public.register_lesson_video(pg_temp.id('in1'), pg_temp.id('L1'), 3, 'c1c1c1c1-0000-4000-8000-0000000000ff')$q$) = '42501',
  'V1. Sin sesión se pudo registrar un video');
select pg_temp.expect(pg_temp.state('select count(*) from public.lesson_progress') = '42501',
  'V1. Sin sesión se pudo leer lesson_progress');
select pg_temp.expect(pg_temp.state('select count(*) from public.lesson_assets') = '42501',
  'V1. Sin sesión se pudo leer lesson_assets');
rollback;

-- ===================================================================== V2. Alumno sin acceso
begin;
select pg_temp.as_user('u1');
select pg_temp.expect(
  public.lesson_playback_grant(pg_temp.id('L1'), 1) = '{"ok": false, "reason": "no_access"}'::jsonb,
  'V2. Un alumno sin acceso debe recibir solo no_access');
select pg_temp.expect(
  public.lesson_playback_grant(pg_temp.id('L1'), 1)::text !~ '[0-9a-f]{8}-[0-9a-f]{4}-',
  'V2. La respuesta sin acceso trae algo con forma de id de video');
select pg_temp.expect(
  public.lesson_playback_grant(pg_temp.id('L2'), 1) = '{"ok": false, "reason": "no_access"}'::jsonb,
  'V2. Sin acceso, la clase con YouTube debe responder no_access');
select pg_temp.expect(
  public.lesson_playback_grant(pg_temp.id('L4'), 1) = '{"ok": false, "reason": "no_access"}'::jsonb,
  'V2. Una clase en borrador no se abre a un alumno');
select pg_temp.expect(
  public.lesson_playback_grant('c1300000-0000-0000-0000-0000000000ee', 1) = '{"ok": false, "reason": "no_access"}'::jsonb,
  'V2. Una clase que no existe debe responder igual que una sin acceso');
select pg_temp.expect(
  public.lesson_playback_grant(null, 1) = '{"ok": false, "reason": "no_access"}'::jsonb
  and public.lesson_playback_grant(pg_temp.id('L1'), 99) = '{"ok": false, "reason": "no_access"}'::jsonb,
  'V2. Clase nula o parte fuera de rango deben responder no_access');
-- Un alumno con acceso a otra materia tampoco
select pg_temp.as_user('u3');
select pg_temp.expect(
  public.lesson_playback_grant(pg_temp.id('L1'), 1) = '{"ok": false, "reason": "no_access"}'::jsonb,
  'V2. Acceso a otra materia no abre esta clase');
-- La muestra gratis sigue la regla de has_access, con sesión
select pg_temp.as_user('u1');
select pg_temp.expect(
  (public.lesson_playback_grant(pg_temp.id('L3'), 1) ->> 'ok') = 'true'
  and (public.lesson_playback_grant(pg_temp.id('L3'), 1) ->> 'video_id') = 'c1c1c1c1-0000-4000-8000-000000000003',
  'V2. La clase de muestra gratis debe abrirse a cualquiera con sesión');
-- Sin progreso sin acceso
select pg_temp.expect(
  public.record_lesson_progress(pg_temp.id('L1'), 1, 10, 10, 600) = '{"ok": false, "reason": "no_access"}'::jsonb,
  'V2. Sin acceso no se guarda progreso');
select pg_temp.expect(
  pg_temp.state($q$select public.register_lesson_video(pg_temp.id('u1'), pg_temp.id('L1'), 3, 'c1c1c1c1-0000-4000-8000-0000000000ff')$q$) = '42501',
  'V2. Un alumno registró un video');
rollback;

-- ===================================================================== V3. Alumno con acceso
begin;
select pg_temp.as_user('u2');
select pg_temp.expect(
  (public.lesson_playback_grant(pg_temp.id('L1'), 1) ->> 'ok') = 'true'
  and (public.lesson_playback_grant(pg_temp.id('L1'), 1) ->> 'mode') = 'bunny'
  and (public.lesson_playback_grant(pg_temp.id('L1'), 1) ->> 'video_id') = 'c1c1c1c1-0000-4000-8000-000000000001'
  and (public.lesson_playback_grant(pg_temp.id('L1'), 2) ->> 'video_id') = 'c1c1c1c1-0000-4000-8000-000000000002',
  'V3. Con acceso se debe recibir el id de cada parte');
select pg_temp.expect(
  (public.lesson_playback_grant(pg_temp.id('L1'), 1) ->> 'email') = 'c1-con-acceso@x.mx'
  and (public.lesson_playback_grant(pg_temp.id('L1'), 1) ->> 'watermark_code') ~ '^[0-9A-F]{8}$'
  and (public.lesson_playback_grant(pg_temp.id('L1'), 1) ->> 'watermark_code')
    = upper(substr(encode(sha256(convert_to('studiare-wm-v1:' || pg_temp.id('u2')::text, 'UTF8')), 'hex'), 1, 8)),
  'V3. La marca de agua debe llevar el correo y el código opaco de la cuenta');
select pg_temp.expect(
  (public.lesson_playback_grant(pg_temp.id('L1'), 1) -> 'parts') = '[
    {"part": 1, "title": "Parte uno", "duration_seconds": 600},
    {"part": 2, "title": "Parte dos", "duration_seconds": 400}]'::jsonb,
  'V3. Las partes deben traer solo parte, título y duración, sin ids');
select pg_temp.expect(
  public.lesson_playback_grant(pg_temp.id('L1'), 3) = '{"ok": false, "reason": "no_video"}'::jsonb
  and public.lesson_playback_grant(pg_temp.id('L5'), 1) = '{"ok": false, "reason": "no_video"}'::jsonb,
  'V3. Una parte o una clase sin video responde no_video');
-- Plan de respaldo. Solo YouTube, detrás del mismo candado
select pg_temp.expect(
  (public.lesson_playback_grant(pg_temp.id('L2'), 1) ->> 'mode') = 'youtube'
  and (public.lesson_playback_grant(pg_temp.id('L2'), 1) ->> 'youtube_id') = 'dQw4w9WgXcQ'
  and (public.lesson_playback_grant(pg_temp.id('L2'), 1) -> 'video_id') = 'null'::jsonb,
  'V3. La clase solo con YouTube debe responder en modo youtube');
select pg_temp.expect(
  (public.lesson_playback_grant(pg_temp.id('L1'), 1) ->> 'staff') = 'false',
  'V3. Un alumno no es staff');
-- Los permisos de tabla existen, pero la política solo deja ver filas a quien administra. Al alumno le salen cero
select pg_temp.expect((select count(*) from public.lesson_assets) = 0,
  'V3. Un alumno pudo leer lesson_assets directo');
rollback;

-- Acceso vencido cierra la puerta
begin;
select pg_temp.as_user('u4');
select pg_temp.expect(
  public.lesson_playback_grant(pg_temp.id('L1'), 1) = '{"ok": false, "reason": "no_access"}'::jsonb,
  'V3. Un acceso vencido no abre la clase');
rollback;

-- ===================================================================== V4. Quien administra la clase
begin;
select pg_temp.as_user('in1');
select pg_temp.expect(
  (public.lesson_playback_grant(pg_temp.id('L4'), 1) ->> 'video_id') = 'c1c1c1c1-0000-4000-8000-000000000004'
  and (public.lesson_playback_grant(pg_temp.id('L4'), 1) ->> 'staff') = 'true',
  'V4. El instructor dueño ve su clase en borrador');
select pg_temp.expect(
  public.lesson_playback_grant(pg_temp.id('L6'), 1) = '{"ok": false, "reason": "no_access"}'::jsonb,
  'V4. El instructor de otra materia no ve la clase ajena');
select pg_temp.expect(
  public.record_lesson_progress(pg_temp.id('L1'), 1, 10, 10, 600) = '{"ok": true, "recorded": false, "reason": "staff"}'::jsonb,
  'V4. El paso del instructor no cuenta como progreso');
rollback;
begin;
select pg_temp.as_user('adm');
select pg_temp.expect(
  (public.lesson_playback_grant(pg_temp.id('L6'), 1) ->> 'ok') = 'true',
  'V4. El admin ve cualquier clase');
rollback;
select pg_temp.expect(
  (select count(*) from public.lesson_progress where user_id in (pg_temp.id('in1'), pg_temp.id('adm'))) = 0,
  'V4. Se guardó progreso de staff');

-- ===================================================================== V5. Progreso
-- Primer aviso
begin;
select pg_temp.as_user('u2');
select pg_temp.expect(
  public.record_lesson_progress(pg_temp.id('L1'), 1, 30, 30, 600)
    = '{"ok": true, "recorded": true, "watched_seconds": 30, "max_position_seconds": 30, "duration_seconds": 600}'::jsonb,
  'V5. El primer aviso debe guardarse');
-- Otro aviso al instante no cuenta (tope de frecuencia)
select pg_temp.expect(
  (public.record_lesson_progress(pg_temp.id('L1'), 1, 45, 15, 600) ->> 'reason') = 'throttled',
  'V5. Un segundo aviso inmediato debe toparse');
select pg_temp.expect(pg_temp.state($q$select public.record_lesson_progress(pg_temp.id('L1'), 1, -1, 5, 600)$q$) = '22023'
  and pg_temp.state($q$select public.record_lesson_progress(pg_temp.id('L1'), 1, 5, -5, 600)$q$) = '22023'
  and pg_temp.state($q$select public.record_lesson_progress(pg_temp.id('L1'), 0, 5, 5, 600)$q$) = '22023',
  'V5. Datos negativos o parte fuera de rango deben fallar');
commit;

-- Pasan 10 segundos. El tope es 10 * 2.5 + 5 = 30 segundos nuevos, aunque diga 5000
update public.lesson_progress set last_reported_at = now() - interval '10 seconds'
  where user_id = pg_temp.id('u2');
begin;
select pg_temp.as_user('u2');
select pg_temp.expect(
  (public.record_lesson_progress(pg_temp.id('L1'), 1, 50, 5000, 99999) ->> 'watched_seconds')::int between 59 and 60,
  'V5. Los segundos nuevos deben toparse por el tiempo real transcurrido');
select pg_temp.expect(
  (select duration_seconds from public.lesson_progress where user_id = pg_temp.id('u2')) = 600,
  'V5. La duración guardada es la del servidor, no la que dice el navegador');
commit;

-- Nunca baja. Posición menor y cero segundos nuevos dejan todo igual
update public.lesson_progress set last_reported_at = now() - interval '60 seconds' where user_id = pg_temp.id('u2');
begin;
select pg_temp.as_user('u2');
select pg_temp.expect(
  (public.record_lesson_progress(pg_temp.id('L1'), 1, 5, 0, 600) ->> 'max_position_seconds')::int = 50
  and (public.record_lesson_progress(pg_temp.id('L1'), 1, 5, 0, 600) ->> 'watched_seconds')::int >= 59,
  'V5. Una posición menor no debe bajar el máximo ni los segundos vistos');
commit;

-- Lo visto no pasa de la duración de la parte (600)
update public.lesson_progress set last_reported_at = now() - interval '1000 seconds',
  watched_seconds = 590 where user_id = pg_temp.id('u2');
begin;
select pg_temp.as_user('u2');
create temp table v5cap as select public.record_lesson_progress(pg_temp.id('L1'), 1, 9999, 500, 600) as r;
select pg_temp.expect(
  (select (r ->> 'watched_seconds')::int = 600 and (r ->> 'max_position_seconds')::int = 600 from v5cap),
  'V5. Lo visto y la posición no pasan de la duración de la parte. Respuesta ' || (select r::text from v5cap));
-- Sin video en esa parte
select pg_temp.expect(
  public.record_lesson_progress(pg_temp.id('L1'), 3, 5, 5, 600) = '{"ok": false, "reason": "no_video"}'::jsonb,
  'V5. Una parte sin video no guarda progreso');
-- El alumno lee solo lo suyo y no escribe directo
select pg_temp.expect((select count(*) from public.lesson_progress) = 1
  and (select user_id from public.lesson_progress) = pg_temp.id('u2'),
  'V5. El alumno debe ver solo su progreso');
select pg_temp.expect(
  pg_temp.state($q$insert into public.lesson_progress (user_id, lesson_id, part, watched_seconds)
    values (pg_temp.id('u2'), pg_temp.id('L1'), 2, 999)$q$) = '42501'
  and pg_temp.state($q$update public.lesson_progress set watched_seconds = 0$q$) = '42501'
  and pg_temp.state($q$delete from public.lesson_progress$q$) = '42501',
  'V5. El alumno escribió su progreso sin pasar por la función');
commit;
begin;
select pg_temp.as_user('u1');
select pg_temp.expect((select count(*) from public.lesson_progress) = 0,
  'V5. Otro alumno vio progreso ajeno');
rollback;
begin;
select pg_temp.as_user('in1');
select pg_temp.expect((select count(*) from public.lesson_progress) = 0,
  'V5. Un instructor vio el progreso de un alumno');
rollback;
begin;
select pg_temp.as_user('adm');
select pg_temp.expect((select count(*) from public.lesson_progress) = 1, 'V5. El admin debe ver todo el progreso');
rollback;

-- ===================================================================== V6. Porcentaje visto
-- u2 vio 600 de la parte 1 (600) y nada de la parte 2 (400). Total 600 de 1000
select pg_temp.expect(public.lesson_watch_percent(pg_temp.id('u2'), pg_temp.id('L1')) = 60.0,
  'V6. El porcentaje debe ser 60 (600 de 1000)');
select pg_temp.expect(public.lesson_watch_percent(pg_temp.id('u1'), pg_temp.id('L1')) = 0,
  'V6. Sin progreso el porcentaje es 0');
select pg_temp.expect(public.lesson_watch_percent(pg_temp.id('u2'), pg_temp.id('L5')) is null,
  'V6. Una clase sin video da desconocido y no divide entre cero');
begin;
select pg_temp.as_user('u2');
select pg_temp.expect(
  pg_temp.state($q$select public.lesson_watch_percent(pg_temp.id('u2'), pg_temp.id('L1'))$q$) = '42501',
  'V6. Un alumno pudo llamar a lesson_watch_percent');
rollback;
begin;
set local role service_role;
select pg_temp.expect(public.lesson_watch_percent(pg_temp.id('u2'), pg_temp.id('L1')) = 60.0,
  'V6. El servidor debe poder calcular el porcentaje');
rollback;

-- ===================================================================== V6b. La duración del navegador no mueve el porcentaje
-- Un aviso con duración 86400 nunca baja el porcentaje, porque el divisor sale del servidor. u2 ya tenía 60.0 en L1
begin;
select pg_temp.as_user('u2');
select pg_temp.expect(
  (public.record_lesson_progress(pg_temp.id('L1'), 2, 100, 20, 86400) ->> 'recorded')::boolean,
  'V6b. Debía guardarse el aviso de la parte 2');
reset role;
set local role service_role;
select pg_temp.expect(public.lesson_watch_percent(pg_temp.id('u2'), pg_temp.id('L1')) = 62.0,
  'V6b. Con duración inflada el porcentaje debía ser 62.0 (620 de 1000) y salió '
    || coalesce(public.lesson_watch_percent(pg_temp.id('u2'), pg_temp.id('L1'))::text, 'null'));
rollback;
-- Sin duración de la parte, manda la de la clase (300). Lo visto se topa con ella
begin;
select pg_temp.as_user('u2');
select pg_temp.expect(
  (public.record_lesson_progress(pg_temp.id('L3'), 1, 100, 60, 86400) ->> 'watched_seconds')::int = 60,
  'V6b. Debía guardarse el aviso de L3');
reset role;
set local role service_role;
select pg_temp.expect(public.lesson_watch_percent(pg_temp.id('u2'), pg_temp.id('L3')) = 20.0,
  'V6b. Con la duración de la clase el porcentaje debía ser 20.0 (60 de 300)');
rollback;
-- Sin ninguna duración del servidor el porcentaje es desconocido, aunque el navegador diga 86400
begin;
select pg_temp.as_user('u2');
select pg_temp.expect(
  (public.record_lesson_progress(pg_temp.id('L7'), 1, 50, 50, 86400) ->> 'watched_seconds')::int = 50,
  'V6b. Debía guardarse el aviso de L7');
reset role;
select pg_temp.expect(
  (select duration_seconds from public.lesson_progress
    where user_id = pg_temp.id('u2') and lesson_id = pg_temp.id('L7')) = 86400,
  'V6b. La duración del navegador queda guardada solo como tope');
set local role service_role;
select pg_temp.expect(public.lesson_watch_percent(pg_temp.id('u2'), pg_temp.id('L7')) is null,
  'V6b. Sin duración conocida por el servidor el porcentaje debe ser desconocido');
rollback;

-- ===================================================================== V7. Subida
-- register_lesson_video solo la llama el servidor, a nombre del instructor. Los uuid de los videos nuevos
-- terminan en a3 a af
begin;
set local role service_role;
select pg_temp.expect(
  public.register_lesson_video(pg_temp.id('in1'), pg_temp.id('L1'), 3, 'c1c1c1c1-0000-4000-8000-0000000000a3', 'Parte tres') is not null,
  'V7. El instructor dueño debe poder registrar un video, por el servidor');
select pg_temp.expect(pg_temp.state($q$select public.register_lesson_video(pg_temp.id('in1'), pg_temp.id('L6'), 1, 'c1c1c1c1-0000-4000-8000-0000000000a4')$q$) = '42501',
  'V7. Un instructor registró un video en una materia ajena');
select pg_temp.expect(pg_temp.state($q$select public.register_lesson_video(pg_temp.id('u2'), pg_temp.id('L1'), 3, 'c1c1c1c1-0000-4000-8000-0000000000a8')$q$) = '42501',
  'V7. Un alumno con acceso registró un video');
select pg_temp.expect(pg_temp.state($q$select public.register_lesson_video(null, pg_temp.id('L1'), 3, 'c1c1c1c1-0000-4000-8000-0000000000a8')$q$) = '22023',
  'V7. Sin usuario no se registra un video');
select pg_temp.expect(pg_temp.state($q$select public.register_lesson_video(pg_temp.id('in1'), pg_temp.id('L1'), 3, 'no-es-un-id')$q$) = '22023'
  and pg_temp.state($q$select public.register_lesson_video(pg_temp.id('in1'), pg_temp.id('L1'), 21, 'c1c1c1c1-0000-4000-8000-0000000000a5')$q$) = '22023',
  'V7. Un id o una parte no válidos deben rechazarse');
-- Un id de Bunny no puede estar en dos filas, ni por el servidor
select pg_temp.expect(pg_temp.state($q$select public.register_lesson_video(pg_temp.id('adm'), pg_temp.id('L1'), 4, 'c1c1c1c1-0000-4000-8000-000000000006')$q$) = '23505',
  'V7. Un id de video repetido en otra clase debe rechazarse');
-- Reemplazar un video quita la duración vieja
select public.register_lesson_video(pg_temp.id('in1'), pg_temp.id('L1'), 1, 'c1c1c1c1-0000-4000-8000-0000000000a6') as replaced \gset
select pg_temp.expect(:'replaced' <> '',
  'V7. Reemplazar el video debe devolver el id del registro');
select pg_temp.expect(
  (select bunny_video_id from public.lesson_assets where lesson_id = pg_temp.id('L1') and part = 1 and kind = 'video')
    = 'c1c1c1c1-0000-4000-8000-0000000000a6',
  'V7. Reemplazar el video debe cambiar el id. Hay ' ||
    coalesce((select string_agg(bunny_video_id || '/' || coalesce(title, 'null') || '/' || coalesce(duration_seconds::text, 'null'), ' ; ')
      from public.lesson_assets where lesson_id = pg_temp.id('L1')), 'nada'));
select pg_temp.expect(
  (select duration_seconds from public.lesson_assets where lesson_id = pg_temp.id('L1') and part = 1 and kind = 'video') is null,
  'V7. Reemplazar el video debe limpiar la duración');
select pg_temp.expect(
  (select title from public.lesson_assets where lesson_id = pg_temp.id('L1') and part = 1 and kind = 'video') = 'Parte uno',
  'V7. Reemplazar el video debe conservar el título');
rollback;
begin;
set local role service_role;
select pg_temp.expect(
  public.register_lesson_video(pg_temp.id('adm'), pg_temp.id('L6'), 2, 'c1c1c1c1-0000-4000-8000-0000000000a7') is not null,
  'V7. El admin debe poder registrar un video, por el servidor');
rollback;

-- Ni el instructor ni el alumno llaman a register_lesson_video con su sesión
begin;
select pg_temp.as_user('in1');
select pg_temp.expect(pg_temp.state($q$select public.register_lesson_video(pg_temp.id('in1'), pg_temp.id('L1'), 3, 'c1c1c1c1-0000-4000-8000-0000000000a9')$q$) = '42501',
  'V7. Un instructor llamó a register_lesson_video con su sesión');
rollback;
begin;
select pg_temp.as_user('u2');
select pg_temp.expect(pg_temp.state($q$select public.register_lesson_video(pg_temp.id('u2'), pg_temp.id('L1'), 3, 'c1c1c1c1-0000-4000-8000-0000000000aa')$q$) = '42501',
  'V7. Un alumno llamó a register_lesson_video con su sesión');
rollback;

-- ===================================================================== V7b. Un instructor no puede apuntar su clase a otro video
-- Aunque la política de lesson_assets le deja escribir sus filas, bunny_video_id está cerrado para él
begin;
select pg_temp.as_user('in1');
-- Apuntar la clase propia al video de otra materia, por UPDATE directo
select pg_temp.expect(pg_temp.state($q$update public.lesson_assets set bunny_video_id = 'c1c1c1c1-0000-4000-8000-000000000006'
  where lesson_id = pg_temp.id('L1') and part = 1$q$) = '42501',
  'V7b. Un instructor apuntó su clase al video de otra materia por UPDATE');
-- Cambiarlo por un id inventado
select pg_temp.expect(pg_temp.state($q$update public.lesson_assets set bunny_video_id = 'c1c1c1c1-0000-4000-8000-0000000000b1'
  where lesson_id = pg_temp.id('L1') and part = 1$q$) = '42501',
  'V7b. Un instructor cambió el id del video por UPDATE');
-- Insertar un asset con un id de Bunny, aunque sea de su propia clase
select pg_temp.expect(pg_temp.state($q$insert into public.lesson_assets (lesson_id, kind, part, bunny_video_id)
  values (pg_temp.id('L5'), 'video', 1, 'c1c1c1c1-0000-4000-8000-0000000000b2')$q$) = '42501',
  'V7b. Un instructor insertó un asset con id de Bunny');
-- Lo demás de sus filas sí lo puede cambiar, y el respaldo con YouTube también (comparten video una clase y su muestra)
select pg_temp.expect(pg_temp.state($q$update public.lesson_assets set title = 'Otro título'
  where lesson_id = pg_temp.id('L1') and part = 1$q$) = 'ok',
  'V7b. Un instructor debe poder cambiar el título de su asset');
select pg_temp.expect(pg_temp.state($q$insert into public.lesson_assets (lesson_id, kind, part, youtube_id)
  values (pg_temp.id('L5'), 'video', 1, 'dQw4w9WgXcQ')$q$) = 'ok',
  'V7b. Un instructor debe poder agregar un respaldo de YouTube, aunque otra clase use el mismo');
rollback;
begin;
select pg_temp.as_user('in2');
-- El instructor de otra materia no toca la clase ajena, ni apunta la suya al video de la primera
select pg_temp.expect(pg_temp.state($q$update public.lesson_assets set bunny_video_id = 'c1c1c1c1-0000-4000-8000-000000000001'
  where lesson_id = pg_temp.id('L6')$q$) = '42501',
  'V7b. El instructor de otra materia apuntó su clase a un video ajeno por UPDATE');
rollback;
-- El admin sí puede, y el servidor también. Con el índice único, un id repetido igual se rechaza
begin;
select pg_temp.as_user('adm');
select pg_temp.expect(pg_temp.state($q$update public.lesson_assets set bunny_video_id = 'c1c1c1c1-0000-4000-8000-0000000000b3'
  where lesson_id = pg_temp.id('L1') and part = 1$q$) = 'ok',
  'V7b. El admin debe poder cambiar el id del video');
select pg_temp.expect(pg_temp.state($q$update public.lesson_assets set bunny_video_id = 'c1c1c1c1-0000-4000-8000-000000000006'
  where lesson_id = pg_temp.id('L1') and part = 2$q$) = '23505',
  'V7b. Un id repetido debe rechazarse aunque lo ponga el admin');
rollback;
begin;
set local role service_role;
select pg_temp.expect(pg_temp.state($q$update public.lesson_assets set bunny_video_id = 'c1c1c1c1-0000-4000-8000-0000000000b4'
  where lesson_id = pg_temp.id('L1') and part = 1$q$) = 'ok',
  'V7b. El servidor debe poder cambiar el id del video');
rollback;

-- ===================================================================== V8. Permisos
select pg_temp.expect(
  not has_function_privilege('anon', 'public.lesson_playback_grant(uuid, integer)', 'execute')
  and has_function_privilege('authenticated', 'public.lesson_playback_grant(uuid, integer)', 'execute')
  and not has_function_privilege('service_role', 'public.lesson_playback_grant(uuid, integer)', 'execute')
  and not has_function_privilege('anon', 'public.record_lesson_progress(uuid, integer, integer, integer, integer)', 'execute')
  and has_function_privilege('authenticated', 'public.record_lesson_progress(uuid, integer, integer, integer, integer)', 'execute')
  and not has_function_privilege('anon', 'public.register_lesson_video(uuid, uuid, integer, text, text)', 'execute')
  and not has_function_privilege('authenticated', 'public.register_lesson_video(uuid, uuid, integer, text, text)', 'execute')
  and has_function_privilege('service_role', 'public.register_lesson_video(uuid, uuid, integer, text, text)', 'execute')
  and not has_function_privilege('authenticated', 'public.lesson_playback_count(uuid, uuid)', 'execute')
  and has_function_privilege('service_role', 'public.lesson_playback_count(uuid, uuid)', 'execute')
  and not has_function_privilege('anon', 'public.lesson_watch_percent(uuid, uuid)', 'execute')
  and not has_function_privilege('authenticated', 'public.lesson_watch_percent(uuid, uuid)', 'execute')
  and has_function_privilege('service_role', 'public.lesson_watch_percent(uuid, uuid)', 'execute'),
  'V8. Los permisos de las funciones de video no son los esperados');
select pg_temp.expect(
  not has_table_privilege('anon', 'public.lesson_progress', 'select,insert,update,delete')
  and has_table_privilege('authenticated', 'public.lesson_progress', 'select')
  and not has_table_privilege('authenticated', 'public.lesson_progress', 'insert,update,delete')
  and not has_table_privilege('service_role', 'public.lesson_progress', 'insert,update,delete'),
  'V8. Los permisos de tabla de lesson_progress no son los esperados');
select pg_temp.expect(
  (select relrowsecurity from pg_class where oid = 'public.lesson_progress'::regclass),
  'V8. lesson_progress debe tener RLS');

-- ===================================================================== V9. Bitácora de entregas
begin;
-- Una entrega de hace dos minutos, puesta por el dueño de la base. No frena la de ahora
insert into public.lesson_playback_log (user_id, lesson_id, part, mode, delivered_at)
  values (pg_temp.id('u2'), pg_temp.id('L1'), 1, 'bunny', now() - interval '2 minutes');
select pg_temp.as_user('u2');
-- Dos llamadas seguidas dejan una sola fila nueva. Llamar en bucle no hace crecer la bitácora
select public.lesson_playback_grant(pg_temp.id('L1'), 1);
select public.lesson_playback_grant(pg_temp.id('L1'), 1);
select public.lesson_playback_grant(pg_temp.id('L1'), 1);
select public.lesson_playback_grant(pg_temp.id('L2'), 1);
reset role;
select pg_temp.as_user('in1');
select public.lesson_playback_grant(pg_temp.id('L1'), 1);
reset role;
select pg_temp.as_user('u1');
select public.lesson_playback_grant(pg_temp.id('L1'), 1);
reset role;
-- Solo las entregas concedidas dejan fila, y el modo queda anotado
select pg_temp.expect(
  (select count(*) from public.lesson_playback_log where user_id = pg_temp.id('u2') and lesson_id = pg_temp.id('L1')
     and mode = 'bunny') = 2
  and (select count(*) from public.lesson_playback_log where user_id = pg_temp.id('u2') and lesson_id = pg_temp.id('L2')
     and mode = 'youtube') = 1
  and (select count(*) from public.lesson_playback_log where user_id = pg_temp.id('u1')) = 0,
  'V9. La bitácora debe anotar una entrega concedida por minuto con su modo, y nada de lo negado');
set local role service_role;
select pg_temp.expect(
  public.lesson_playback_count(pg_temp.id('u2'), pg_temp.id('L1')) = 2
  and public.lesson_playback_count(pg_temp.id('u2'), pg_temp.id('L2')) = 1
  and public.lesson_playback_count(pg_temp.id('in1'), pg_temp.id('L1')) = 0
  and public.lesson_playback_count(pg_temp.id('u1'), pg_temp.id('L1')) = 0,
  'V9. lesson_playback_count debe contar las entregas de alumnos y no las del equipo');
-- Nadie ni nada la modifica. Ni siquiera el dueño de la base
reset role;
select pg_temp.expect(
  pg_temp.state('update public.lesson_playback_log set staff = true') = '42501'
  and pg_temp.state('delete from public.lesson_playback_log') = '42501'
  and pg_temp.state('truncate public.lesson_playback_log') = '42501',
  'V9. La bitácora de entregas permitió modificar o borrar filas');
-- Lectura. El alumno no ve nada, el admin sí
select pg_temp.as_user('u2');
select pg_temp.expect((select count(*) from public.lesson_playback_log) = 0,
  'V9. Un alumno pudo leer la bitácora de entregas');
select pg_temp.expect(pg_temp.state('insert into public.lesson_playback_log (user_id, lesson_id, part, mode)
  values (gen_random_uuid(), gen_random_uuid(), 1, ''bunny'')') = '42501',
  'V9. Un alumno pudo escribir en la bitácora de entregas');
reset role;
select pg_temp.as_user('adm');
select pg_temp.expect((select count(*) from public.lesson_playback_log) >= 4,
  'V9. El admin debía poder leer la bitácora de entregas');
rollback;
begin;
select pg_temp.as_anon();
select pg_temp.expect(pg_temp.state('select count(*) from public.lesson_playback_log') = '42501',
  'V9. Sin sesión se pudo leer la bitácora de entregas');
rollback;

-- V10. Ninguna función de disparador de public se ejecuta por la API (20261225000001_trigger_function_grants.sql)
select pg_temp.expect(
  not exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.prorettype = 'trigger'::regtype
       and (has_function_privilege('anon', p.oid, 'execute')
         or has_function_privilege('authenticated', p.oid, 'execute'))),
  'V10. anon o authenticated pueden ejecutar una función de disparador');
