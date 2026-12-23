-- La subida de video de principio a fin sin salir de la plataforma (docs/VIDEO.md). El video entra solo, una subida cortada
-- se puede seguir, y el tamaño y los tipos permitidos son un ajuste de la base
--
-- Por qué
--   20270202000001 cambia el video cuando alguien pregunta en qué va. Si el instructor sube y cierra la página, nadie
--   pregunta, y su clase se queda sin el video nuevo hasta que la vuelve a abrir
--
-- Qué agrega
--   - Dos columnas en lesson_video_jobs. checked_at, la última vez que el reloj preguntó por esa subida, y
--     orphan_checked_at, cuándo se resolvió qué hacer con lo que esa subida dejó en Bunny
--   - video_sweep_rows y video_sweep_due, internas. Lo que toca revisar y si hay algo. Una subida en proceso se revisa cada
--     vuelta el primer día y cada media hora hasta los 7 días. Lo que terminó sin duración medida, cada media hora
--   - video_sweep_claim, video_sweep_settle y video_sweep_cleaned, solo para el servidor. Toman lo que toca, lo resuelven con
--     settle_lesson_video, la misma función del panel, y anotan lo que ya se limpió. El reloj nunca da el sí a una
--     duración que no cuadra
--   - resume_lesson_video, solo para el servidor. El video de una subida que sigue abierta, para volver a firmarla
--   - lesson_video_limits, el tope y los tipos permitidos ya validados, y el ajuste lesson_video_policy en platform_settings
--   - video_tick_ok, que compara la ficha de Cron con la de Vault, y el trabajo videos-pendientes, cada 3 minutos. Solo llama
--     a la función lesson-video-sweep si hay algo que revisar
--
-- Qué se borra en Bunny y qué no
--   Lo decide la función lesson-video-sweep con lo que da video_sweep_claim. Solo se borra lo que dejó una subida cancelada
--   o fallida que ninguna clase usa ni usó, y solo si Bunny dice que el archivo nunca llegó completo o que falló. Un video
--   completo nunca se borra solo
--
-- Qué necesita
--   - Vault con project_url, que ya existe por B11 y B12
--   - Vault con video_tick_secret. Esta migración la crea si no existe, con 256 bits al azar. Nace dentro de la base y no
--     pasa por el chat ni por el repo
--   - La función lesson-video-sweep publicada, sin verificar JWT. Sin ella Cron recibe 404 y nada cambia
--
-- Cómo deshacerlo
--   Para apagarlo basta select cron.unschedule('videos-pendientes'); y el panel sigue cambiando el video al abrir la clase,
--   como antes. Para quitarlo todo, después de eso,
--     drop function public.video_sweep_claim(integer), public.video_sweep_settle(uuid, text, integer),
--       public.video_sweep_cleaned(uuid), public.video_sweep_due(), public.video_sweep_rows(), public.video_tick_ok(text),
--       public.resume_lesson_video(uuid, uuid, uuid), public.lesson_video_limits();
--     alter table public.lesson_video_jobs drop column checked_at, drop column orphan_checked_at;
--     delete from public.platform_settings where key = 'lesson_video_policy';
--     delete from vault.secrets where name = 'video_tick_secret';
--   Antes se regresa la función lesson-video-upload a su versión anterior, porque la nueva pide lesson_video_limits, y se borra
--   la función lesson-video-sweep, que se queda sin quien la llame
--     supabase functions delete lesson-video-sweep
--
-- Es idempotente. Sin drop ni delete, y no redefine nada de otra migración

alter table public.lesson_video_jobs add column if not exists checked_at timestamptz;
alter table public.lesson_video_jobs add column if not exists orphan_checked_at timestamptz;
create index if not exists lesson_video_jobs_open on public.lesson_video_jobs (created_at)
  where status in ('processing', 'review', 'canceled', 'failed') and orphan_checked_at is null;

-- ===================================================================== Tope y tipos permitidos
-- maxMb es el tope por archivo. Dos horas a 1080p y 8 Mbps pesan unos 7,200 MB, así que 10,240 deja margen. Bunny acepta
-- hasta 230 GB. extensions son las terminaciones del archivo, en minúsculas y sin punto
insert into public.platform_settings (key, value)
  values ('lesson_video_policy', '{"maxMb": 10240, "extensions": ["mp4", "m4v", "mov", "mkv", "webm", "avi"]}'::jsonb)
  on conflict (key) do nothing;

-- El ajuste ya validado. Con un valor mal escrito vale el de fábrica, así un error de captura no abre ni cierra la subida
create or replace function public.lesson_video_limits() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  with policy as (
    select (select s.value from public.platform_settings s where s.key = 'lesson_video_policy') as v
  ), mb as (
    select case when jsonb_typeof(v -> 'maxMb') = 'number' then (v ->> 'maxMb')::numeric end as n from policy
  ), allowed as (
    select jsonb_agg(distinct lower(e.x #>> '{}')) as list
    from policy, jsonb_array_elements(case when jsonb_typeof(v -> 'extensions') = 'array' then v -> 'extensions' else '[]'::jsonb end) e(x)
    where jsonb_typeof(e.x) = 'string' and lower(e.x #>> '{}') ~ '^[a-z0-9]{2,5}$'
  )
  select jsonb_build_object(
    'maxBytes', (floor(case when mb.n between 1 and 200000 then mb.n else 10240 end) * 1048576)::bigint,
    'extensions', coalesce(allowed.list, '["mp4", "m4v", "mov", "mkv", "webm", "avi"]'::jsonb)
  )
  from mb, allowed
$$;

-- ===================================================================== Seguir una subida cortada
-- El video de una subida que sigue abierta y cuándo empezó. El servidor vuelve a firmar ese mismo video, nunca crea otro.
-- Hints not_found, closed
create or replace function public.resume_lesson_video(p_user uuid, p_lesson uuid, p_job uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_job public.lesson_video_jobs%rowtype;
begin
  if not public.instr_user_manages_lesson(p_user, p_lesson) then
    raise exception 'No puedes administrar esa clase' using errcode = '42501';
  end if;
  select * into v_job from public.lesson_video_jobs j where j.id = p_job and j.lesson_id = p_lesson;
  if not found then
    raise exception 'Esa subida no existe' using errcode = '22023', hint = 'not_found';
  end if;
  if v_job.status <> 'processing' then
    raise exception 'Esa subida ya se cerró' using errcode = '22023', hint = 'closed';
  end if;
  return jsonb_build_object(
    'video_id', v_job.bunny_video_id, 'part', v_job.part, 'started_at', floor(extract(epoch from v_job.created_at)));
end;
$$;

-- ===================================================================== Lo que el reloj revisa
create or replace function public.video_sweep_rows() returns table (job_id uuid, kind text)
language sql stable security definer set search_path = public, pg_temp as $$
  select j.id, 'pending'
  from public.lesson_video_jobs j
  join public.lessons l on l.id = j.lesson_id
  where l.status <> 'archived'
    and (j.status = 'processing' or (j.status = 'review' and j.measured_seconds is null))
    and j.created_at > now() - interval '7 days'
    and (j.checked_at is null or j.checked_at <= now() - case
      when j.status = 'review' or j.created_at < now() - interval '1 day' then interval '30 minutes'
      else interval '2 minutes' end)
  union all
  -- La espera deja pasar lo que otra pestaña esté mandando todavía
  select j.id, 'orphan'
  from public.lesson_video_jobs j
  where j.orphan_checked_at is null
    and j.created_at > now() - interval '30 days'
    and ((j.status = 'canceled' and j.updated_at <= now() - interval '15 minutes')
      or (j.status = 'failed' and j.updated_at <= now() - interval '1 day'))
    and (j.checked_at is null or j.checked_at <= now() - interval '30 minutes')
    and not exists (select 1 from public.lesson_assets a where a.bunny_video_id = j.bunny_video_id)
    and not exists (select 1 from public.lesson_video_jobs k where k.previous_bunny_video_id = j.bunny_video_id)
$$;

create or replace function public.video_sweep_due() returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.video_sweep_rows())
$$;

-- Toma hasta p_limit y anota que ya se preguntó por ellas, así dos vueltas encimadas no hacen lo mismo. abandoned es que
-- la firma ya venció hace rato. Si a Bunny todavía no le llega el archivo, ya no le va a llegar
create or replace function public.video_sweep_claim(p_limit integer default 40) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_out jsonb;
begin
  with due as materialized (
    select r.job_id, r.kind from public.video_sweep_rows() r
  ), picked as (
    select j.id from public.lesson_video_jobs j
    where j.id in (select d.job_id from due d)
    order by j.checked_at nulls first, j.seq
    limit least(greatest(coalesce(p_limit, 40), 1), 100)
    for update skip locked
  ), touched as (
    update public.lesson_video_jobs j set checked_at = now() from picked p where j.id = p.id
    returning j.id, j.seq, j.status, j.bunny_video_id, j.created_at
  )
  select jsonb_agg(jsonb_build_object(
      'job', t.id, 'kind', d.kind, 'video_id', t.bunny_video_id, 'status', t.status,
      'abandoned', t.status = 'processing' and t.created_at < now() - interval '8 hours') order by t.seq)
    into v_out
    from touched t join due d on d.job_id = t.id;
  return coalesce(v_out, '[]'::jsonb);
end;
$$;

-- Resuelve una subida pendiente con las reglas de settle_lesson_video, sin sí de nadie. Va a nombre de quien subió, o de
-- quien da el curso si esa persona ya no lo administra, o de un admin. Lo que alguien ya resolvió mientras tanto no se toca
create or replace function public.video_sweep_settle(p_job uuid, p_outcome text, p_seconds integer default null) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_job public.lesson_video_jobs%rowtype;
  v_user uuid;
  v_result text;
begin
  if p_outcome is null or p_outcome not in ('ready', 'failed') then
    raise exception 'Resultado no válido' using errcode = '22023';
  end if;
  select * into v_job from public.lesson_video_jobs j where j.id = p_job;
  if not found then
    raise exception 'Esa subida no existe' using errcode = '22023', hint = 'not_found';
  end if;
  -- Primero la clase y luego la subida, en el mismo orden que las demás
  perform 1 from public.lessons l where l.id = v_job.lesson_id for update;
  select * into v_job from public.lesson_video_jobs j where j.id = p_job for update;
  if not (v_job.status = 'processing' or (v_job.status = 'review' and v_job.measured_seconds is null)) then
    return v_job.status;
  end if;
  select c.id into v_user
  from (
    select v_job.created_by as id, 1 as turn
    union all
    select s.instructor_id, 2
    from public.lessons l
    join public.blocks b on b.id = l.block_id
    join public.subjects s on s.id = b.subject_id
    where l.id = v_job.lesson_id
    union all
    (select ur.user_id, 3 from public.user_roles ur where ur.role::text in ('admin', 'owner') order by ur.user_id limit 1)
  ) c
  where c.id is not null and public.instr_user_manages_lesson(c.id, v_job.lesson_id)
  order by c.turn limit 1;
  if v_user is null then
    return v_job.status;
  end if;
  v_result := public.settle_lesson_video(v_user, p_job, p_outcome, p_seconds, false);
  -- Lo hizo el reloj y no esa persona
  update public.lesson_video_jobs j set settled_by = null
    where j.id = p_job and j.status in ('live', 'failed') and j.settled_by is not null;
  return v_result;
end;
$$;

-- Ya se sabe qué pasó con lo que dejó una subida cancelada o fallida. No se vuelve a revisar
create or replace function public.video_sweep_cleaned(p_job uuid) returns void
language sql security definer set search_path = public, pg_temp as $$
  update public.lesson_video_jobs j set orphan_checked_at = now()
  where j.id = p_job and j.status in ('canceled', 'failed')
$$;

-- ===================================================================== Ficha de Cron
-- La que manda Cron contra video_tick_secret de Vault. Lee Vault al llamarse, igual que email_tick_ok
create or replace function public.video_tick_ok(p_token text) returns boolean
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_secret text;
begin
  if p_token is null or char_length(p_token) < 32 or to_regclass('vault.decrypted_secrets') is null then
    return false;
  end if;
  execute 'select decrypted_secret from vault.decrypted_secrets where name = $1 limit 1'
    into v_secret using 'video_tick_secret';
  return v_secret is not null and char_length(v_secret) >= 32 and v_secret = p_token;
exception when others then
  return false;
end;
$$;

-- ===================================================================== Permisos
-- Internas. Solo las corre Cron, como dueño de la base, y las funciones de aquí
revoke all on function public.video_sweep_rows() from public, anon, authenticated, service_role;
revoke all on function public.video_sweep_due() from public, anon, authenticated, service_role;
-- Solo del servidor. Llevan ids de video o deciden sobre una subida
revoke all on function public.video_sweep_claim(integer) from public, anon, authenticated, service_role;
grant execute on function public.video_sweep_claim(integer) to service_role;
revoke all on function public.video_sweep_settle(uuid, text, integer) from public, anon, authenticated, service_role;
grant execute on function public.video_sweep_settle(uuid, text, integer) to service_role;
revoke all on function public.video_sweep_cleaned(uuid) from public, anon, authenticated, service_role;
grant execute on function public.video_sweep_cleaned(uuid) to service_role;
revoke all on function public.video_tick_ok(text) from public, anon, authenticated, service_role;
grant execute on function public.video_tick_ok(text) to service_role;
revoke all on function public.resume_lesson_video(uuid, uuid, uuid) from public, anon, authenticated, service_role;
grant execute on function public.resume_lesson_video(uuid, uuid, uuid) to service_role;
-- El tope no es secreto. Lo lee la página con sesión y el servidor
revoke all on function public.lesson_video_limits() from public, anon, authenticated, service_role;
grant execute on function public.lesson_video_limits() to authenticated, service_role;

-- ===================================================================== La ficha en Vault
do $$
declare
  v_exists boolean;
  v_token text;
begin
  if to_regclass('vault.decrypted_secrets') is null or not exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'vault' and p.proname = 'create_secret'
  ) then
    raise notice 'Sin Vault. La ficha de Cron de lesson-video-sweep se crea en el proyecto real';
    return;
  end if;
  execute 'select exists (select 1 from vault.decrypted_secrets where name = $1)' into v_exists using 'video_tick_secret';
  if v_exists then
    return;
  end if;
  -- 256 bits al azar, como las fichas de 20261029000003
  if to_regprocedure('extensions.gen_random_bytes(integer)') is not null then
    execute 'select encode(extensions.gen_random_bytes(32), ''hex'')' into v_token;
  else
    v_token := encode(sha256(convert_to(
      gen_random_uuid()::text || gen_random_uuid()::text || gen_random_uuid()::text, 'UTF8')), 'hex');
  end if;
  execute 'select vault.create_secret($1, $2, $3)'
    using v_token, 'video_tick_secret', 'Ficha de Cron para la función lesson-video-sweep';
end $$;

-- ===================================================================== El trabajo
do $$
begin
  if (to_regnamespace('cron') is null and not exists (select 1 from pg_available_extensions where name = 'pg_cron'))
     or (to_regnamespace('net') is null and not exists (select 1 from pg_available_extensions where name = 'pg_net'))
     or to_regclass('vault.decrypted_secrets') is null then
    raise notice 'Sin pg_cron, pg_net o Vault. La revisión de los videos se programa en el proyecto real';
    return;
  end if;
  if to_regnamespace('cron') is null then
    execute 'create extension if not exists pg_cron with schema pg_catalog';
  end if;
  if to_regnamespace('net') is null then
    execute 'create extension if not exists pg_net with schema extensions';
  end if;
  -- El mismo nombre reemplaza el trabajo, así correr esto otra vez no lo duplica
  execute $sql$
    select cron.schedule(
      'videos-pendientes',
      '*/3 * * * *',
      $job$
      select net.http_post(
        url := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url')
          || '/functions/v1/lesson-video-sweep',
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'x-video-tick',
          (select decrypted_secret from vault.decrypted_secrets where name = 'video_tick_secret')
        ),
        body := '{}'::jsonb,
        timeout_milliseconds := 5000
      ) as request_id
      where public.video_sweep_due();
      $job$
    )
  $sql$;
end $$;
