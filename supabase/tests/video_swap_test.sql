-- Pruebas de 20270202000001_video_swap_when_ready.sql. Se deshace entera
--   W1  una subida no toca la clase, y el alumno sigue recibiendo el video de siempre
--   W2  al estar lista cambia, con la duración medida, y repetir no hace nada
--   W3  regresar a YouTube, volver a poner el de Bunny, regresar a un Bunny anterior y de ahí a YouTube, con lo que
--       contesta lesson_video_jobs_read en cada paso, que es de donde salen los botones
--   W4  una duración que no cuadra espera un sí, y sin duración medida no entra nunca
--   W5  una subida nueva deja atrás a la anterior. Fallida y cancelada no tocan la clase
--   W6  una parte nueva aparece solo cuando su video está listo
--   W7  quién puede, permisos y que la lista del admin no lleva ids
--   W8  cambiar o regresar el video de una parte deja su transcripción en borrador, sin corregir y con el aviso
--       video_changed (20270209000002_instructor_panel_closing.sql). Publicarla o guardarla lo quita
--   W9  la duración de la clase es la suma de sus partes cuando todas tienen duración, hasta 36,000 segundos
\set ON_ERROR_STOP on
begin;

create or replace function pg_temp.id(k text) returns uuid language sql immutable as $$
  select ('a2f20000-0000-4000-8000-0000000000' || k)::uuid
$$;
create or replace function pg_temp.vid(k text) returns text language sql immutable as $$
  select 'a2f2a2f2-0000-4000-8000-0000000000' || k
$$;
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
create or replace function pg_temp.hint_of(stmt text) returns text language plpgsql as $$
declare
  h text;
begin
  execute stmt;
  return 'ok';
exception when others then
  get stacked diagnostics h = pg_exception_hint;
  return h;
end $$;
create or replace function pg_temp.as_user(k text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', pg_temp.id(k)::text, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  execute 'set local role authenticated';
end $$;
-- Lo que hay hoy en una parte, bunny/youtube/duración. volatile, para que vea lo que cambió en su misma expresión
create or replace function pg_temp.asset(p integer) returns text language sql volatile as $$
  select concat_ws('/', coalesce(right(bunny_video_id, 2), '-'), coalesce(youtube_id, '-'), coalesce(duration_seconds::text, '-'))
  from public.lesson_assets where lesson_id = pg_temp.id('11') and kind = 'video' and part = p
$$;
-- El paso del servidor, a nombre del instructor de la clase
create or replace function pg_temp.up(p integer, v text) returns uuid language sql as $$
  select public.register_lesson_video(pg_temp.id('b1'), pg_temp.id('11'), p, pg_temp.vid(v))
$$;
create or replace function pg_temp.settle(j uuid, o text, s integer default null, c boolean default false) returns text
language sql as $$
  select public.settle_lesson_video(pg_temp.id('b1'), j, o, s, c)
$$;

create or replace function pg_temp.back(p integer, v text default null) returns text language sql as $$
  select public.restore_lesson_video(pg_temp.id('b1'), pg_temp.id('11'), p, case when v is null then null else pg_temp.vid(v) end)
$$;
-- Lo que el servidor sabe de una parte, estado/anterior de Bunny/si puede ir a YouTube. volatile por lo mismo que asset
create or replace function pg_temp.offer(p integer) returns text language sql volatile as $$
  select concat_ws('/', x ->> 'status', coalesce(right(x ->> 'previous_video_id', 2), '-'), x ->> 'can_restore', x ->> 'can_youtube')
  from jsonb_array_elements(public.lesson_video_jobs_read(pg_temp.id('b1'), pg_temp.id('11'))) x
  where (x ->> 'part')::integer = p
$$;

create or replace function pg_temp.lesson_seconds() returns integer language sql volatile as $$
  select duration_seconds from public.lessons where id = pg_temp.id('11')
$$;

insert into auth.users (id, email, raw_user_meta_data) values
  (pg_temp.id('a1'), 'a2f2-admin@x.mx', '{"alias":"W Admin"}'),
  (pg_temp.id('b1'), 'a2f2-instructor1@x.mx', '{"alias":"W Instructor 1"}'),
  (pg_temp.id('b2'), 'a2f2-instructor2@x.mx', '{"alias":"W Instructor 2"}'),
  (pg_temp.id('c1'), 'a2f2-alumno@x.mx', '{"alias":"W Alumno"}');
update public.user_roles set role = 'admin' where user_id = pg_temp.id('a1');
update public.user_roles set role = 'instructor' where user_id in (pg_temp.id('b1'), pg_temp.id('b2'));
insert into public.subjects (id, slug, title, instructor_id, status, position) values
  (pg_temp.id('51'), 'a2f2-curso', 'W Curso', pg_temp.id('b1'), 'published', 1);
insert into public.blocks (id, subject_id, slug, title, status, position) values
  (pg_temp.id('61'), pg_temp.id('51'), 'unidad', 'W Unidad', 'published', 1);
insert into public.lessons (id, block_id, title, status, position, duration_seconds) values
  (pg_temp.id('11'), pg_temp.id('61'), 'W Clase', 'published', 1, 1200);
insert into public.lesson_assets (lesson_id, kind, part, title, duration_seconds, youtube_id) values
  (pg_temp.id('11'), 'video', 1, 'Parte uno', 1200, 'dQw4w9WgXcQ');
select public.grant_access(pg_temp.id('c1'), 'subject', pg_temp.id('51'), now(), now() + interval '30 days', 'migration');

-- ===================================================================== W1 a W3
do $$
declare
  j1 uuid;
  j2 uuid;
  g jsonb;
begin
  j1 := pg_temp.up(1, 'e1');
  perform pg_temp.expect(pg_temp.asset(1) = '-/dQw4w9WgXcQ/1200' and pg_temp.lesson_seconds() = 1200,
    'W1. La subida cambió la clase, ' || pg_temp.asset(1));
  perform pg_temp.as_user('c1');
  g := public.lesson_playback_grant(pg_temp.id('11'), 1);
  reset role;
  perform pg_temp.expect(g ->> 'mode' = 'youtube' and (g -> 'ok')::boolean,
    'W1. El alumno debe seguir viendo el video de siempre, ' || g::text);

  -- 1231 contra 1200 está dentro de lo que se perdona
  perform pg_temp.expect(pg_temp.settle(j1, 'ready', 1231) = 'live', 'W2. Listo y con la duración esperada debe entrar');
  perform pg_temp.expect(pg_temp.lesson_seconds() = 1231, 'W2. La clase con un solo video dura lo que ese video');
  perform pg_temp.expect(pg_temp.asset(1) = 'e1/dQw4w9WgXcQ/1231', 'W2. El cambio quedó mal, ' || pg_temp.asset(1));
  perform pg_temp.expect((select title from public.lesson_assets where lesson_id = pg_temp.id('11') and part = 1) = 'Parte uno',
    'W2. Un título vacío debe conservar el que había');
  perform pg_temp.expect(pg_temp.settle(j1, 'ready', 5) = 'live' and pg_temp.asset(1) = 'e1/dQw4w9WgXcQ/1231',
    'W2. Repetir no debe cambiar nada');
  perform pg_temp.expect(pg_temp.settle(j1, 'canceled') = 'live' and pg_temp.settle(j1, 'failed') = 'live',
    'W2. Lo que ya se ve no se cancela ni falla');
  perform pg_temp.as_user('c1');
  g := public.lesson_playback_grant(pg_temp.id('11'), 1);
  reset role;
  perform pg_temp.expect(g ->> 'mode' = 'bunny', 'W2. El alumno debe recibir el video nuevo, ' || g::text);

  perform pg_temp.expect(pg_temp.offer(1) = 'live/-/false/true', 'W3. Lo que venía de YouTube ofrece YouTube, ' || pg_temp.offer(1));
  perform pg_temp.expect(pg_temp.back(1) = 'reverted'
    and pg_temp.asset(1) = '-/dQw4w9WgXcQ/1200', 'W3. Regresar a YouTube debe dejar la clase como estaba, ' || pg_temp.asset(1));
  perform pg_temp.expect(
    pg_temp.hint_of('select pg_temp.back(1)') = 'nothing_to_restore' and pg_temp.offer(1) = 'reverted/-/false/false',
    'W3. Regresar dos veces no se puede');
  perform pg_temp.expect(pg_temp.settle(j1, 'ready', 1231) = 'reverted' and pg_temp.asset(1) like '-/%',
    'W3. Una comprobación sola no debe volver a poner lo que alguien regresó');
  perform pg_temp.expect(pg_temp.settle(j1, 'ready', 1231, true) = 'live' and pg_temp.asset(1) like 'e1/%',
    'W3. Con un sí el de Bunny vuelve sin subirlo otra vez');
  j2 := pg_temp.up(1, 'e2');
  perform pg_temp.expect(pg_temp.asset(1) like 'e1/%', 'W3. Cambiar un Bunny por otro tampoco toca la clase al subir');
  perform pg_temp.expect(pg_temp.settle(j2, 'ready', 1230) = 'live' and pg_temp.asset(1) like 'e2/%', 'W3. El segundo debe entrar');
  perform pg_temp.expect(pg_temp.offer(1) = 'live/e1/true/true', 'W3. Ofrece el Bunny anterior y YouTube, ' || pg_temp.offer(1));
  perform pg_temp.expect(pg_temp.hint_of('select pg_temp.back(1, ''e9'')') = 'nothing_to_restore' and pg_temp.asset(1) like 'e2/%',
    'W3. Solo se regresa al que de verdad estaba antes');
  perform pg_temp.back(1, 'e1');
  perform pg_temp.expect(pg_temp.asset(1) = 'e1/dQw4w9WgXcQ/1231', 'W3. Debe regresar al Bunny anterior, ' || pg_temp.asset(1));
  -- La última subida es la que se regresó y la que se ve es otra. El camino a YouTube sigue ahí
  perform pg_temp.expect(pg_temp.offer(1) = 'reverted/-/false/true', 'W3. Después de regresar una vez, ' || pg_temp.offer(1));
  perform pg_temp.up(1, 'e8');
  perform pg_temp.expect(pg_temp.offer(1) = 'processing/-/false/true', 'W3. Con otra subida encima, ' || pg_temp.offer(1));
  perform pg_temp.back(1);
  perform pg_temp.expect(pg_temp.lesson_seconds() = 1200, 'W3. La duración de la clase también regresa');
  perform pg_temp.expect(pg_temp.asset(1) = '-/dQw4w9WgXcQ/1200', 'W3. Y de ahí a YouTube, ' || pg_temp.asset(1));
  -- Con dos de Bunny en medio, YouTube también queda a un solo paso y con su duración
  perform pg_temp.settle(j1, 'ready', 1231, true);
  perform pg_temp.settle(j2, 'ready', 1230, true);
  perform pg_temp.expect(pg_temp.asset(1) = 'e2/dQw4w9WgXcQ/1230' and pg_temp.back(1) = 'reverted'
    and pg_temp.asset(1) = '-/dQw4w9WgXcQ/1200', 'W3. Directo a YouTube, ' || pg_temp.asset(1));
  perform pg_temp.expect(not exists (select 1 from public.lesson_video_jobs where lesson_id = pg_temp.id('11') and status = 'live'),
    'W3. En YouTube ninguna subida queda como la que se ve');
end $$;

-- ===================================================================== W4 y W5
do $$
declare
  j uuid;
  older uuid;
begin
  j := pg_temp.up(1, 'e3');
  perform pg_temp.expect(pg_temp.settle(j, 'ready', 600) = 'review' and pg_temp.asset(1) like '-/%',
    'W4. Una duración que no cuadra no debe entrar sola');
  perform pg_temp.expect(pg_temp.settle(j, 'ready', 600, true) = 'live' and pg_temp.asset(1) = 'e3/dQw4w9WgXcQ/600',
    'W4. Con un sí entra con la duración medida, ' || pg_temp.asset(1));
  perform pg_temp.back(1);
  older := pg_temp.up(1, 'e4');
  perform pg_temp.expect(pg_temp.settle(older, 'ready', null) = 'review', 'W4. Sin duración medida no entra solo');
  perform pg_temp.expect(pg_temp.settle(older, 'ready', null, true) = 'review' and pg_temp.settle(older, 'ready', 0, true) = 'review'
    and pg_temp.asset(1) = '-/dQw4w9WgXcQ/1200', 'W4. Sin duración medida no entra ni con un sí, ' || pg_temp.asset(1));

  j := pg_temp.up(1, 'e5');
  perform pg_temp.expect(pg_temp.settle(older, 'ready', 1200, true) = 'canceled' and pg_temp.asset(1) like '-/%',
    'W5. La subida vieja no debe ganarle a la nueva');
  perform pg_temp.expect(pg_temp.settle(j, 'failed') = 'failed' and pg_temp.asset(1) = '-/dQw4w9WgXcQ/1200',
    'W5. Una subida fallida no toca la clase');
  perform pg_temp.expect(pg_temp.settle(j, 'canceled') = 'canceled' and pg_temp.asset(1) = '-/dQw4w9WgXcQ/1200',
    'W5. Cancelar no toca la clase');
end $$;

-- ===================================================================== W6
do $$
declare
  j uuid;
  r jsonb;
begin
  j := pg_temp.up(2, 'e6');
  perform pg_temp.expect(pg_temp.asset(2) is null, 'W6. La parte nueva no debe existir hasta que su video esté listo');
  r := public.lesson_video_jobs_read(pg_temp.id('b1'), pg_temp.id('11'));
  perform pg_temp.expect(exists (select 1 from jsonb_array_elements(r) x
    where x ->> 'part' = '2' and x ->> 'status' = 'processing' and x ->> 'video_id' = pg_temp.vid('e6')),
    'W6. El servidor debe ver la subida pendiente, ' || r::text);
  -- Sin duración anterior no hay con qué comparar y entra. Con dos videos la clase dura la suma de los dos
  perform pg_temp.expect(pg_temp.settle(j, 'ready', 77) = 'live' and pg_temp.asset(2) = 'e6/-/77'
    and pg_temp.lesson_seconds() = 1277, 'W6. La parte nueva debe entrar y sumarse a la duración de la clase');
  perform pg_temp.expect(
    pg_temp.hint_of('select pg_temp.back(2)') = 'no_previous' and pg_temp.offer(2) = 'live/-/false/false',
    'W6. Una parte nueva no tiene a dónde regresar');
end $$;

-- ===================================================================== W7
do $$
declare
  j uuid := pg_temp.up(1, 'e7');
  leaked integer;
  rows_seen integer;
begin
  perform pg_temp.expect(
    pg_temp.state(format('select public.settle_lesson_video(pg_temp.id(''b2''), %L, ''ready'', 1200)', j)) = '42501'
    and pg_temp.state(format('select public.settle_lesson_video(pg_temp.id(''c1''), %L, ''ready'', 1200)', j)) = '42501'
    and pg_temp.state($q$select public.restore_lesson_video(pg_temp.id('b2'), pg_temp.id('11'), 1)$q$) = '42501'
    and pg_temp.state($q$select public.lesson_video_jobs_read(pg_temp.id('c1'), pg_temp.id('11'))$q$) = '42501',
    'W7. Quien no administra la clase no debe poder nada');
  perform pg_temp.as_user('a1');
  select count(*), count(*) filter (where m::text ~ 'a2f2a2f2|dQw4w9WgXcQ') into rows_seen, leaked
    from public.admin_video_moves() m where m.lesson_id = pg_temp.id('11');
  perform pg_temp.expect(rows_seen = 2 and leaked = 0, 'W7. La lista del admin lleva una fila por parte y ningún id de video');
  perform pg_temp.expect((select m.source = 'youtube' and m.job_status = 'processing' and not m.can_restore and not m.can_youtube and m.lesson_seconds = 1277
      and m.job_id is not null
    from public.admin_video_moves() m where m.lesson_id = pg_temp.id('11') and m.part = 1), 'W7. La lista dice en qué va');
  reset role;
  perform pg_temp.as_user('b1');
  perform pg_temp.expect(pg_temp.state('select * from public.admin_video_moves()') = '42501'
    and pg_temp.state('select * from public.lesson_video_jobs') = '42501', 'W7. El instructor no lee la lista ni la tabla');
  reset role;
end $$;
select pg_temp.expect(
  (select bool_and(has_function_privilege('service_role', f, 'execute')
      and not has_function_privilege('anon', f, 'execute') and not has_function_privilege('authenticated', f, 'execute'))
    from unnest(array[
      'public.register_lesson_video(uuid, uuid, integer, text, text)',
      'public.settle_lesson_video(uuid, uuid, text, integer, boolean)',
      'public.restore_lesson_video(uuid, uuid, integer, text)',
      'public.lesson_video_jobs_read(uuid, uuid)']) f)
  and not has_function_privilege('service_role', 'public.sync_lesson_video_seconds(uuid)', 'execute')
  and not has_function_privilege('authenticated', 'public.sync_lesson_video_seconds(uuid)', 'execute')
  and not has_function_privilege('anon', 'public.sync_lesson_video_seconds(uuid)', 'execute')
  and has_function_privilege('authenticated', 'public.admin_video_moves()', 'execute')
  and not has_function_privilege('anon', 'public.admin_video_moves()', 'execute')
  and not has_table_privilege('service_role', 'public.lesson_video_jobs', 'select,insert,update,delete')
  and (select relrowsecurity from pg_class where oid = 'public.lesson_video_jobs'::regclass),
  'W7. Los permisos no son los esperados');

-- ===================================================================== W8
-- Las dos partes con su transcripción publicada y corregida. La subida e7 de la parte 1 sigue procesándose desde W7
insert into public.lesson_transcripts (lesson_id, part, segments, source, corrected, published, published_at, updated_by)
  select pg_temp.id('11'), p, '[{"start": 0, "end": 4, "text": "W Transcripcion"}]'::jsonb, 'upload', true, true, now(),
    pg_temp.id('a1')
  from unnest(array[1, 2]) p;
create or replace function pg_temp.transcript(p integer) returns text language sql volatile as $$
  select concat_ws('/', case when published then 'publicada' else 'borrador' end,
    case when corrected then 'corregida' else 'sin-corregir' end,
    case when video_changed then 'video-nuevo' else '-' end)
  from public.lesson_transcripts where lesson_id = pg_temp.id('11') and part = p
$$;
do $$
declare
  j uuid := (select x.id from public.lesson_video_jobs x
    where x.lesson_id = pg_temp.id('11') and x.part = 1 and x.status = 'processing');
  r jsonb;
begin
  perform pg_temp.expect(pg_temp.settle(j, 'ready', 1210) = 'live' and pg_temp.asset(1) = 'e7/dQw4w9WgXcQ/1210',
    'W8. El video de la parte 1 debía cambiar, ' || pg_temp.asset(1));
  perform pg_temp.expect(pg_temp.transcript(1) = 'borrador/sin-corregir/video-nuevo'
    and (select published_at is null and updated_by = pg_temp.id('b1')
      from public.lesson_transcripts where lesson_id = pg_temp.id('11') and part = 1),
    'W8. Con el video nuevo la transcripción debía quedar en borrador, sin corregir y marcada, ' || pg_temp.transcript(1));
  perform pg_temp.expect(pg_temp.transcript(2) = 'publicada/corregida/-',
    'W8. La transcripción de la otra parte no debía cambiar, ' || pg_temp.transcript(2));
  perform pg_temp.as_user('c1');
  r := public.lesson_transcript(pg_temp.id('11'), 1);
  perform pg_temp.expect(r = '{"ok": false, "reason": "none"}'::jsonb
      and (public.lesson_transcript(pg_temp.id('11'), 2) ->> 'ok')::boolean,
    'W8. El alumno no debía ver la transcripción del video anterior, ' || r::text);
  reset role;
  perform pg_temp.as_user('b1');
  r := public.instructor_lesson_transcript(pg_temp.id('11'), 1);
  perform pg_temp.expect((r ->> 'video_changed')::boolean and not (r ->> 'published')::boolean
      and not (r ->> 'corrected')::boolean
      and not (public.instructor_lesson_transcript(pg_temp.id('11'), 2) ->> 'video_changed')::boolean,
    'W8. El editor debía avisar del video nuevo solo en la parte 1, ' || r::text);
  -- Publicarla es el sí del instructor y quita el aviso. Sigue sin corregir
  perform pg_temp.expect(public.instructor_publish_lesson_transcript(pg_temp.id('11'), 1, true),
    'W8. La transcripción debía poder publicarse otra vez');
  reset role;
  perform pg_temp.expect(pg_temp.transcript(1) = 'publicada/sin-corregir/-',
    'W8. Publicar debía quitar el aviso, ' || pg_temp.transcript(1));

  -- Regresar a YouTube también la marca, y la duración regresa con el video
  perform pg_temp.expect(pg_temp.back(1) = 'reverted' and pg_temp.asset(1) = '-/dQw4w9WgXcQ/1200'
    and pg_temp.lesson_seconds() = 1277, 'W8. Regresar a YouTube, ' || pg_temp.asset(1));
  perform pg_temp.expect(pg_temp.transcript(1) = 'borrador/sin-corregir/video-nuevo'
    and pg_temp.transcript(2) = 'publicada/corregida/-',
    'W8. Regresar el video debía marcar solo la transcripción de esa parte, ' || pg_temp.transcript(1));
  -- Guardar la corrección quita el aviso y no la publica
  perform pg_temp.as_user('b1');
  r := public.instructor_save_lesson_transcript(pg_temp.id('11'), 1,
    '[{"start": 0, "end": 4, "text": "W Transcripcion corregida"}]'::jsonb, 'edit');
  reset role;
  perform pg_temp.expect(not (r ->> 'video_changed')::boolean and pg_temp.transcript(1) = 'borrador/corregida/-',
    'W8. Guardar la corrección debía quitar el aviso, ' || r::text);
  -- Lo que falla antes de cambiar el video no toca la transcripción
  perform pg_temp.expect(pg_temp.hint_of('select pg_temp.back(1)') = 'nothing_to_restore'
    and pg_temp.hint_of('select pg_temp.back(2)') = 'no_previous'
    and pg_temp.transcript(1) = 'borrador/corregida/-' and pg_temp.transcript(2) = 'publicada/corregida/-',
    'W8. Un regreso que no se hizo marcó una transcripción');
end $$;

-- ===================================================================== W9
-- sync_lesson_video_seconds es interna. Aquí se llama como dueño de la base, que es como la llaman settle y restore
do $$
begin
  update public.lessons set duration_seconds = 999 where id = pg_temp.id('11');
  update public.lesson_assets set duration_seconds = null where lesson_id = pg_temp.id('11') and part = 2;
  perform public.sync_lesson_video_seconds(pg_temp.id('11'));
  perform pg_temp.expect(pg_temp.lesson_seconds() = 999,
    'W9. Con una parte sin duración la de la clase no debía cambiar, ' || pg_temp.lesson_seconds());
  update public.lesson_assets set duration_seconds = 0 where lesson_id = pg_temp.id('11') and part = 2;
  perform public.sync_lesson_video_seconds(pg_temp.id('11'));
  perform pg_temp.expect(pg_temp.lesson_seconds() = 999, 'W9. Una parte con cero tampoco tiene duración');
  update public.lesson_assets set duration_seconds = 35000 where lesson_id = pg_temp.id('11') and part = 2;
  perform public.sync_lesson_video_seconds(pg_temp.id('11'));
  perform pg_temp.expect(pg_temp.lesson_seconds() = 999, 'W9. Una suma de más de 36,000 segundos no se copia');
  update public.lesson_assets set duration_seconds = 300 where lesson_id = pg_temp.id('11') and part = 2;
  perform public.sync_lesson_video_seconds(pg_temp.id('11'));
  perform pg_temp.expect(pg_temp.lesson_seconds() = 1500,
    'W9. Con todas las partes con duración la clase dura la suma, ' || pg_temp.lesson_seconds());
  -- Un archivo que no es video no cuenta
  insert into public.lesson_assets (lesson_id, kind, part, title, storage_path)
    values (pg_temp.id('11'), 'pdf', 1, 'W Apuntes', 'a2f2/w-apuntes.pdf');
  perform public.sync_lesson_video_seconds(pg_temp.id('11'));
  perform pg_temp.expect(pg_temp.lesson_seconds() = 1500, 'W9. Un PDF sin duración no debía frenar la suma');
end $$;

rollback;

\echo 'TODAS LAS PRUEBAS DEL CAMBIO DE VIDEO PASARON'
