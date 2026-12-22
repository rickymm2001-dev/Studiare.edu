-- Pruebas de 20270207000001_video_sweep.sql. Se deshace entera
--   V1  lo que toca revisar y cada cuánto, y que tomarlo no lo da dos veces
--   V2  el reloj resuelve con las reglas del panel, no da el sí a nada y no toca lo que alguien ya resolvió
--   V3  lo que se puede limpiar, que nunca es un video que una clase usa o usó
--   V4  seguir una subida cortada
--   V5  el tope y los tipos permitidos, también con el ajuste mal escrito
--   V6  la ficha y el trabajo de Cron con imitaciones de Vault, pg_cron y pg_net
--   V7  permisos
\set ON_ERROR_STOP on
begin;

create or replace function pg_temp.id(k text) returns uuid language sql immutable as $$
  select ('a7f70000-0000-4000-8000-0000000000' || k)::uuid
$$;
create or replace function pg_temp.vid(k text) returns text language sql immutable as $$
  select 'a7f7a7f7-0000-4000-8000-0000000000' || k
$$;
create or replace function pg_temp.expect(ok boolean, msg text) returns void language plpgsql as $$
begin
  if not coalesce(ok, false) then raise exception 'FALLA %', msg; end if;
end $$;
create or replace function pg_temp.fails(stmt text) returns text language plpgsql as $$
declare
  h text;
begin
  execute stmt;
  return 'ok';
exception when others then
  get stacked diagnostics h = pg_exception_hint;
  return sqlstate || '/' || coalesce(h, '');
end $$;
create or replace function pg_temp.up(p integer, v text) returns uuid language sql as $$
  select public.register_lesson_video(pg_temp.id('b1'), pg_temp.id('11'), p, pg_temp.vid(v))
$$;
-- Lo que toma una vuelta, como id/clase de trabajo, solo de esta prueba
create or replace function pg_temp.claim() returns text language sql volatile as $$
  select coalesce(string_agg(right(x ->> 'video_id', 2) || '/' || (x ->> 'kind') || '/' || (x ->> 'abandoned'), ' ' order by x ->> 'video_id'), '')
  from jsonb_array_elements(public.video_sweep_claim(100)) x where x ->> 'video_id' like 'a7f7a7f7-%'
$$;
create or replace function pg_temp.status(j uuid) returns text language sql volatile as $$
  select status || '/' || coalesce(settled_by::text, '-') from public.lesson_video_jobs where id = j
$$;

-- Lo que dejaron las pruebas de antes se aparta, para que solo quede lo de esta
update public.lesson_video_jobs set created_at = now() - interval '90 days';

insert into auth.users (id, email, raw_user_meta_data) values
  (pg_temp.id('b1'), 'a7f7-instructor1@x.mx', '{"alias":"V Instructor 1"}'),
  (pg_temp.id('b2'), 'a7f7-instructor2@x.mx', '{"alias":"V Instructor 2"}');
update public.user_roles set role = 'instructor' where user_id in (pg_temp.id('b1'), pg_temp.id('b2'));
insert into public.subjects (id, slug, title, instructor_id, status, position) values
  (pg_temp.id('51'), 'a7f7-curso', 'V Curso', pg_temp.id('b1'), 'published', 1);
insert into public.blocks (id, subject_id, slug, title, status, position) values
  (pg_temp.id('61'), pg_temp.id('51'), 'unidad', 'V Unidad', 'published', 1);
insert into public.lessons (id, block_id, title, status, position, duration_seconds) values
  (pg_temp.id('11'), pg_temp.id('61'), 'V Clase', 'published', 1, 1200);
insert into public.lesson_assets (lesson_id, kind, part, title, duration_seconds, youtube_id) values
  (pg_temp.id('11'), 'video', 1, 'Parte uno', 1200, 'dQw4w9WgXcQ');

-- ===================================================================== V1 y V2
do $$
declare
  j1 uuid;
  j2 uuid;
  j3 uuid;
begin
  perform pg_temp.expect(not public.video_sweep_due(), 'V1. Sin subidas pendientes no hay nada que revisar');
  j1 := pg_temp.up(1, 'e1');
  perform pg_temp.expect(public.video_sweep_due(), 'V1. Con una subida en proceso sí hay');
  perform pg_temp.expect(pg_temp.claim() = 'e1/pending/false', 'V1. Debe tomar la subida en proceso');
  perform pg_temp.expect(not public.video_sweep_due() and pg_temp.claim() = '', 'V1. Recién revisada no se toma otra vez');
  update public.lesson_video_jobs set checked_at = now() - interval '3 minutes' where id = j1;
  perform pg_temp.expect(public.video_sweep_due(), 'V1. A la vuelta siguiente sí');
  update public.lesson_video_jobs set created_at = now() - interval '9 hours' where id = j1;
  perform pg_temp.expect(pg_temp.claim() = 'e1/pending/true', 'V1. Con la firma vencida va como abandonada');
  update public.lesson_video_jobs set created_at = now() - interval '2 days', checked_at = now() - interval '10 minutes' where id = j1;
  perform pg_temp.expect(not public.video_sweep_due(), 'V1. Después de un día se espacia');
  update public.lesson_video_jobs set created_at = now() - interval '8 days', checked_at = null where id = j1;
  perform pg_temp.expect(not public.video_sweep_due(), 'V1. A los 7 días se deja de preguntar');
  update public.lesson_video_jobs set created_at = now() where id = j1;
  update public.lessons set status = 'archived' where id = pg_temp.id('11');
  perform pg_temp.expect(not public.video_sweep_due(), 'V1. Una clase eliminada no se revisa');
  update public.lessons set status = 'published' where id = pg_temp.id('11');

  perform pg_temp.expect(public.video_sweep_settle(j1, 'ready', 1210) = 'live' and pg_temp.status(j1) = 'live/-',
    'V2. Con la duración esperada entra solo y a nombre de nadie, ' || pg_temp.status(j1));
  perform pg_temp.expect((select bunny_video_id = pg_temp.vid('e1') and duration_seconds = 1210 from public.lesson_assets
    where lesson_id = pg_temp.id('11') and part = 1), 'V2. La clase debe quedar con el video nuevo');
  perform pg_temp.expect(public.video_sweep_settle(j1, 'failed') = 'live', 'V2. Lo que ya se ve no se toca');

  j2 := pg_temp.up(1, 'e2');
  perform pg_temp.expect(public.video_sweep_settle(j2, 'ready', 300) = 'review', 'V2. Una duración que no cuadra espera un sí');
  perform pg_temp.expect(public.video_sweep_settle(j2, 'ready', 1210) = 'review'
    and public.video_sweep_settle(j2, 'failed') = 'review' and not public.video_sweep_due(),
    'V2. Lo que espera un sí ya no es del reloj');
  -- Sin duración sí se vuelve a preguntar, y con ella entra
  j3 := pg_temp.up(1, 'e3');
  perform pg_temp.expect(public.video_sweep_settle(j3, 'ready', null) = 'review' and public.video_sweep_due(),
    'V2. Lista sin duración se sigue revisando');
  -- Quien la subió ya no da el curso. Se resuelve a nombre de quien lo da
  update public.lesson_video_jobs set created_by = pg_temp.id('b2') where id = j3;
  perform pg_temp.expect(public.video_sweep_settle(j3, 'ready', 1200) = 'live' and pg_temp.status(j3) = 'live/-',
    'V2. Debe entrar aunque quien subió ya no administre la clase');
  perform pg_temp.expect(pg_temp.fails(format('select public.video_sweep_settle(%L, ''canceled'')', j3)) = '22023/'
    and pg_temp.fails('select public.video_sweep_settle(gen_random_uuid(), ''ready'', 1)') = '22023/not_found',
    'V2. Solo listo o fallido, y de una subida que exista');
end $$;

-- ===================================================================== V3
do $$
declare
  j4 uuid;
  j5 uuid;
begin
  j4 := pg_temp.up(2, 'e4');
  j5 := pg_temp.up(2, 'e5');
  update public.lesson_video_jobs set checked_at = now() where id = j5;
  perform pg_temp.expect(pg_temp.claim() = '', 'V3. Recién cancelada se espera, por si otra pestaña todavía la manda');
  update public.lesson_video_jobs set updated_at = now() - interval '20 minutes'
    where lesson_id = pg_temp.id('11') and status = 'canceled';
  -- e2 y e4 se cancelaron al llegar otra subida
  perform pg_temp.expect(pg_temp.claim() = 'e2/orphan/false e4/orphan/false', 'V3. Lo cancelado se revisa para limpiarlo');
  perform public.video_sweep_cleaned(j4);
  update public.lesson_video_jobs set checked_at = null where lesson_id = pg_temp.id('11') and status = 'canceled';
  perform pg_temp.expect(pg_temp.claim() = 'e2/orphan/false', 'V3. Lo que ya se limpió no vuelve');
  -- Un video al que se puede regresar no se toca, aunque su renglón diga cancelado
  update public.lesson_video_jobs set status = 'canceled', updated_at = now() - interval '1 hour', checked_at = null
    where bunny_video_id = pg_temp.vid('e1');
  update public.lesson_video_jobs set checked_at = now() where bunny_video_id = pg_temp.vid('e2');
  perform pg_temp.expect(pg_temp.claim() = '', 'V3. El video anterior de una clase nunca se limpia');
  perform pg_temp.expect(public.video_sweep_settle(j5, 'failed') = 'failed' and pg_temp.status(j5) = 'failed/-',
    'V3. Una que Bunny no pudo queda fallida');
  update public.lesson_video_jobs set checked_at = null where id = j5;
  perform pg_temp.expect(pg_temp.claim() = '', 'V3. Lo fallido espera un día');
  update public.lesson_video_jobs set updated_at = now() - interval '25 hours' where id = j5;
  perform pg_temp.expect(pg_temp.claim() = 'e5/orphan/false', 'V3. Y después se limpia');
  perform public.video_sweep_cleaned(j5);
end $$;

-- ===================================================================== V4
do $$
declare
  j uuid := pg_temp.up(3, 'e6');
  r jsonb;
begin
  r := public.resume_lesson_video(pg_temp.id('b1'), pg_temp.id('11'), j);
  perform pg_temp.expect(r ->> 'video_id' = pg_temp.vid('e6') and r ->> 'part' = '3'
    and jsonb_typeof(r -> 'started_at') = 'number', 'V4. Debe dar el video de la subida abierta, ' || r::text);
  perform pg_temp.expect(
    pg_temp.fails(format('select public.resume_lesson_video(pg_temp.id(''b2''), pg_temp.id(''11''), %L)', j)) like '42501/%'
    and pg_temp.fails('select public.resume_lesson_video(pg_temp.id(''b1''), pg_temp.id(''11''), gen_random_uuid())') = '22023/not_found',
    'V4. Ni de otra persona ni de una que no existe');
  perform public.settle_lesson_video(pg_temp.id('b1'), j, 'canceled');
  perform pg_temp.expect(
    pg_temp.fails(format('select public.resume_lesson_video(pg_temp.id(''b1''), pg_temp.id(''11''), %L)', j)) = '22023/closed',
    'V4. Una cancelada ya no se sigue');
end $$;

-- ===================================================================== V5
update public.platform_settings set value = '{"maxMb": 2, "extensions": ["MP4", "mov", 7, "../x"]}' where key = 'lesson_video_policy';
select pg_temp.expect(public.lesson_video_limits() = '{"maxBytes": 2097152, "extensions": ["mov", "mp4"]}'::jsonb,
  'V5. El ajuste no se leyó bien, ' || public.lesson_video_limits()::text);
update public.platform_settings set value = '{"maxMb": "mucho", "extensions": []}' where key = 'lesson_video_policy';
select pg_temp.expect((public.lesson_video_limits() ->> 'maxBytes')::bigint = 10737418240
  and public.lesson_video_limits() -> 'extensions' ? 'mp4', 'V5. Mal escrito debe valer el de fábrica');
update public.platform_settings set value = '{"maxMb": -5}' where key = 'lesson_video_policy';
select pg_temp.expect((public.lesson_video_limits() ->> 'maxBytes')::bigint = 10737418240, 'V5. Un tope negativo no vale');
-- Repetir la migración no pisa el ajuste, y sin pg_cron ni Vault no crea esos esquemas
\ir ../migrations/20270207000001_video_sweep.sql
select pg_temp.expect((select value = '{"maxMb": -5}'::jsonb from public.platform_settings where key = 'lesson_video_policy')
  and to_regnamespace('cron') is null and to_regnamespace('vault') is null, 'V5. Repetir la migración cambió algo');
select pg_temp.expect(not public.video_tick_ok(repeat('a', 64)), 'V5. Sin Vault ninguna ficha vale');

-- ===================================================================== V6
\ir stub_cron_vault.sql
select vault.create_secret('https://simulado.supabase.co', 'project_url', 'Dirección del proyecto');
\ir ../migrations/20270207000001_video_sweep.sql
select decrypted_secret as video_secret from vault.decrypted_secrets where name = 'video_tick_secret' \gset
\ir ../migrations/20270207000001_video_sweep.sql
select pg_temp.expect(
  (select count(*) = 1 and bool_and(decrypted_secret = :'video_secret' and decrypted_secret ~ '^[0-9a-f]{64}$')
   from vault.decrypted_secrets where name = 'video_tick_secret')
  and public.video_tick_ok(:'video_secret') and not public.video_tick_ok(repeat('a', 64)) and not public.video_tick_ok(null),
  'V6. La ficha debía quedar una vez y valer solo ella');
select pg_temp.expect(
  (select count(*) = 1 and bool_and(jobname = 'videos-pendientes' and schedule = '*/3 * * * *'
     and command not like '%' || :'video_secret' || '%') from cron.job),
  'V6. El trabajo debía quedar una vez, cada 3 minutos y sin la ficha escrita');
update public.lesson_video_jobs set orphan_checked_at = now() where status in ('canceled', 'failed');
do $$ begin execute (select command from cron.job where jobname = 'videos-pendientes'); end $$;
select pg_temp.expect((select count(*) = 0 from net.requests), 'V6. Sin nada pendiente Cron no debe llamar');
select pg_temp.up(3, 'e7');
do $$ begin execute (select command from cron.job where jobname = 'videos-pendientes'); end $$;
select pg_temp.expect(
  (select count(*) = 1 and bool_and(url = 'https://simulado.supabase.co/functions/v1/lesson-video-sweep'
     and headers ->> 'x-video-tick' = :'video_secret' and body = '{}'::jsonb and timeout_milliseconds = 5000)
   from net.requests), 'V6. Con una subida en proceso debe llamar a la función con su ficha');

-- ===================================================================== V7
select pg_temp.expect(
  (select bool_and(has_function_privilege('service_role', f, 'execute')
      and not has_function_privilege('anon', f, 'execute') and not has_function_privilege('authenticated', f, 'execute'))
    from unnest(array[
      'public.video_sweep_claim(integer)', 'public.video_sweep_settle(uuid, text, integer)', 'public.video_sweep_cleaned(uuid)',
      'public.video_tick_ok(text)', 'public.resume_lesson_video(uuid, uuid, uuid)']) f)
  and (select bool_and(not has_function_privilege('service_role', f, 'execute')
      and not has_function_privilege('anon', f, 'execute') and not has_function_privilege('authenticated', f, 'execute'))
    from unnest(array['public.video_sweep_rows()', 'public.video_sweep_due()']) f)
  and has_function_privilege('authenticated', 'public.lesson_video_limits()', 'execute')
  and has_function_privilege('service_role', 'public.lesson_video_limits()', 'execute')
  and not has_function_privilege('anon', 'public.lesson_video_limits()', 'execute')
  and not has_table_privilege('service_role', 'public.lesson_video_jobs', 'select,insert,update,delete'),
  'V7. Los permisos no son los esperados');

rollback;

\echo 'TODAS LAS PRUEBAS DE LA REVISIÓN DE VIDEOS PASARON'
