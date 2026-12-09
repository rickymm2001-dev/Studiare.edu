-- C1 de pregrado. Video de las clases (docs/PLAN_PREGRADO.md secciones 3 y 4.1, docs/VIDEO.md).
--
-- Qué agrega
--   - lesson_progress. Cuánto vio cada alumno de cada parte de cada clase, para la regla de devoluciones
--     (10 % visto) y para Mis cursos. Solo se escribe con record_lesson_progress. Nunca baja. El alumno lee
--     solo el suyo y el admin todo
--   - lesson_playback_grant(clase, parte). La puerta del video. Con la sesión de quien llama (auth.uid()), el
--     dispositivo activo y has_access (o ser quien administra la clase), devuelve el id del video de Bunny o
--     el de YouTube de respaldo, más el correo y el código opaco de la marca de agua. Sin acceso devuelve solo
--     la razón. La llama la Edge Function lesson-playback con el token del alumno, nunca el navegador por su
--     cuenta, y la dirección firmada la arma la función, no la base
--   - record_lesson_progress(clase, parte, posición, segundos nuevos, duración). La llama la Edge Function
--     lesson-progress con el token del alumno. Pide acceso vigente, topa los segundos nuevos con el tiempo
--     real que pasó desde el aviso anterior y nunca baja lo guardado
--   - register_lesson_video(clase, parte, id de Bunny). La llama la Edge Function lesson-video-upload con el
--     token del instructor, después de comprobar can_manage_lesson y de crear el video en Bunny. Guarda el id
--     en lesson_assets
--   - lesson_watch_percent(alumno, clase). Para B2. Porcentaje visto de la clase, de 0 a 100
--
-- Regla de oro. El navegador nunca recibe el id de un video sin acceso vigente. lesson_assets sigue sin
-- lectura para alumnos. El id sale solo de lesson_playback_grant, y esa función no se concede a anon
--
-- Idempotente. Se puede correr otra vez sin daño

-- ===================================================================== Progreso
create table if not exists public.lesson_progress (
  user_id uuid not null references auth.users (id) on delete cascade,
  lesson_id uuid not null references public.lessons (id) on delete cascade,
  part integer not null default 1 check (part between 1 and 20),
  -- Duración de esa parte. La de lesson_assets si se conoce. Si no, la que contó el reproductor, que solo sube
  duration_seconds integer not null default 0 check (duration_seconds between 0 and 86400),
  -- La posición más lejana a la que llegó. No es la de reanudar, solo el máximo
  max_position_seconds integer not null default 0 check (max_position_seconds between 0 and 86400),
  -- Segundos de video vistos, sumados entre sesiones, con tope por el tiempo real que pasó
  watched_seconds integer not null default 0 check (watched_seconds >= 0),
  last_reported_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, lesson_id, part)
);
create index if not exists lesson_progress_lesson on public.lesson_progress (lesson_id);

alter table public.lesson_progress enable row level security;

revoke all on public.lesson_progress from public, anon, authenticated, service_role;
grant select on public.lesson_progress to authenticated, service_role;

drop policy if exists lesson_progress_select on public.lesson_progress;
create policy lesson_progress_select on public.lesson_progress for select to authenticated
  using ((user_id = auth.uid() and public.is_active_device()) or public.is_admin());

-- ===================================================================== La puerta del video
-- Devuelve jsonb. Con ok falso trae solo reason (device, no_access o no_video) y nada del video. no_access
-- sirve igual para una clase que no existe, para no dejar adivinar ids. Quien administra la clase (instructor
-- dueño y admin) la ve aunque esté en borrador, y no se le cuenta progreso
create or replace function public.lesson_playback_grant(p_lesson uuid, p_part integer default 1)
returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  uid uuid := auth.uid();
  staff boolean;
  asset public.lesson_assets%rowtype;
  mail text;
  resume integer;
  parts jsonb;
begin
  if uid is null then
    raise exception 'Se necesita una sesión para reproducir' using errcode = '42501';
  end if;
  if p_lesson is null or p_part is null or p_part not between 1 and 20 then
    return jsonb_build_object('ok', false, 'reason', 'no_access');
  end if;
  if not public.is_active_device() then
    return jsonb_build_object('ok', false, 'reason', 'device');
  end if;
  staff := public.can_manage_lesson(p_lesson);
  if not (staff or public.has_access(uid, p_lesson)) then
    return jsonb_build_object('ok', false, 'reason', 'no_access');
  end if;

  select * into asset from public.lesson_assets a
    where a.lesson_id = p_lesson and a.kind = 'video' and a.part = p_part
      and (a.bunny_video_id is not null or a.youtube_id is not null);
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'no_video');
  end if;

  -- Las partes, solo con título y duración. Nunca ids
  select coalesce(jsonb_agg(jsonb_build_object('part', a.part, 'title', a.title,
      'duration_seconds', a.duration_seconds) order by a.part), '[]'::jsonb)
    into parts
    from public.lesson_assets a
    where a.lesson_id = p_lesson and a.kind = 'video'
      and (a.bunny_video_id is not null or a.youtube_id is not null);

  select u.email into mail from auth.users u where u.id = uid;
  select pr.max_position_seconds into resume from public.lesson_progress pr
    where pr.user_id = uid and pr.lesson_id = p_lesson and pr.part = p_part;

  return jsonb_build_object(
    'ok', true,
    'mode', case when asset.bunny_video_id is not null then 'bunny' else 'youtube' end,
    'video_id', asset.bunny_video_id,
    'youtube_id', case when asset.bunny_video_id is null then asset.youtube_id else null end,
    'part', asset.part,
    'duration_seconds', asset.duration_seconds,
    'parts', parts,
    'email', coalesce(mail, ''),
    -- Código opaco de la marca de agua. Se puede recalcular con el id de la cuenta para saber de quién es
    'watermark_code', upper(substr(encode(sha256(convert_to('studiare-wm-v1:' || uid::text, 'UTF8')), 'hex'), 1, 8)),
    'resume_seconds', coalesce(resume, 0),
    'staff', staff
  );
end;
$$;

-- ===================================================================== Avisos de progreso
create or replace function public.record_lesson_progress(
  p_lesson uuid, p_part integer, p_position integer, p_delta integer, p_duration integer default 0
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  uid uuid := auth.uid();
  asset_duration integer;
  cur public.lesson_progress%rowtype;
  have_row boolean;
  eff_duration integer;
  client_duration integer;
  elapsed numeric;
  step integer;
  new_watched integer;
  new_position integer;
begin
  if uid is null then
    raise exception 'Se necesita una sesión para guardar el progreso' using errcode = '42501';
  end if;
  if p_lesson is null or p_part is null or p_part not between 1 and 20
     or p_position is null or p_position < 0 or p_delta is null or p_delta < 0 then
    raise exception 'Datos de progreso no válidos' using errcode = '22023';
  end if;
  if not public.is_active_device() then
    return jsonb_build_object('ok', false, 'reason', 'device');
  end if;
  if not public.has_access(uid, p_lesson) then
    -- Quien administra la clase la ve, pero su paso por ahí no es progreso de alumno
    if public.can_manage_lesson(p_lesson) then
      return jsonb_build_object('ok', true, 'recorded', false, 'reason', 'staff');
    end if;
    return jsonb_build_object('ok', false, 'reason', 'no_access');
  end if;

  select a.duration_seconds into asset_duration from public.lesson_assets a
    where a.lesson_id = p_lesson and a.kind = 'video' and a.part = p_part and a.bunny_video_id is not null;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'no_video');
  end if;

  client_duration := least(greatest(coalesce(p_duration, 0), 0), 86400);

  select * into cur from public.lesson_progress pr
    where pr.user_id = uid and pr.lesson_id = p_lesson and pr.part = p_part
    for update;
  have_row := found;

  -- La duración conocida en el servidor manda. Si no la hay, la del reproductor, y solo sube
  eff_duration := coalesce(nullif(asset_duration, 0),
    greatest(case when have_row then cur.duration_seconds else 0 end, client_duration));

  if not have_row then
    -- Primer aviso. Hasta 60 segundos nuevos, porque el reproductor avisa cada pocos segundos
    new_watched := least(p_delta, 60);
    if eff_duration > 0 then new_watched := least(new_watched, eff_duration); end if;
    new_position := least(p_position, case when eff_duration > 0 then eff_duration else 86400 end);
    insert into public.lesson_progress (user_id, lesson_id, part, duration_seconds, max_position_seconds,
      watched_seconds)
      values (uid, p_lesson, p_part, eff_duration, new_position, new_watched);
    return jsonb_build_object('ok', true, 'recorded', true, 'watched_seconds', new_watched,
      'max_position_seconds', new_position, 'duration_seconds', eff_duration);
  end if;

  elapsed := extract(epoch from (now() - cur.last_reported_at));
  -- Tope de frecuencia. Avisos con menos de 3 segundos de diferencia no cuentan
  if elapsed < 3 then
    return jsonb_build_object('ok', true, 'recorded', false, 'reason', 'throttled',
      'watched_seconds', cur.watched_seconds, 'max_position_seconds', cur.max_position_seconds,
      'duration_seconds', cur.duration_seconds);
  end if;

  -- Los segundos nuevos no pueden pasar de lo que alcanzó a verse en el tiempo real transcurrido, con margen
  -- para velocidad 2x y un poco más
  step := least(p_delta, floor(elapsed * 2.5)::integer + 5);
  new_watched := cur.watched_seconds + step;
  if eff_duration > 0 then new_watched := least(new_watched, eff_duration); end if;
  new_watched := greatest(new_watched, cur.watched_seconds);
  new_position := greatest(cur.max_position_seconds,
    least(p_position, case when eff_duration > 0 then eff_duration else 86400 end));

  update public.lesson_progress set
    duration_seconds = greatest(cur.duration_seconds, eff_duration),
    max_position_seconds = new_position,
    watched_seconds = new_watched,
    last_reported_at = now(),
    updated_at = now()
    where user_id = uid and lesson_id = p_lesson and part = p_part;
  return jsonb_build_object('ok', true, 'recorded', true, 'watched_seconds', new_watched,
    'max_position_seconds', new_position, 'duration_seconds', greatest(cur.duration_seconds, eff_duration));
end;
$$;

-- ===================================================================== Porcentaje visto (para B2)
-- De 0 a 100, con un decimal. Suma lo visto de cada parte con video y lo divide entre la suma de duraciones.
-- Una parte sin duración conocida no cuenta en el divisor. Solo la ejecuta el servidor
create or replace function public.lesson_watch_percent(p_user uuid, p_lesson uuid) returns numeric
language sql stable security definer set search_path = public, pg_temp as $$
  with parts as (
    select
      coalesce(nullif(a.duration_seconds, 0), nullif(pr.duration_seconds, 0), 0) as dur,
      coalesce(pr.watched_seconds, 0) as watched
    from public.lesson_assets a
    left join public.lesson_progress pr
      on pr.user_id = p_user and pr.lesson_id = a.lesson_id and pr.part = a.part
    where a.lesson_id = p_lesson and a.kind = 'video' and a.bunny_video_id is not null
  )
  select case when coalesce(sum(dur), 0) = 0 then 0::numeric
    else least(100::numeric, round(100.0 * sum(case when dur > 0 then least(watched, dur) else 0 end) / sum(dur), 1))
  end
  from parts
$$;

-- ===================================================================== Subida (guardar el id del video)
-- Solo quien administra la clase. Crea o reemplaza el video de esa parte. Quita la duración vieja, que ya no
-- es de este video, y conserva el id de YouTube de respaldo hasta que alguien lo quite
create or replace function public.register_lesson_video(
  p_lesson uuid, p_part integer, p_video_id text, p_title text default ''
) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Se necesita una sesión' using errcode = '42501';
  end if;
  if not public.is_active_device() or not public.can_manage_lesson(p_lesson) then
    raise exception 'No puedes administrar esa clase' using errcode = '42501';
  end if;
  if p_part is null or p_part not between 1 and 20 or p_video_id is null
     or p_video_id !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    raise exception 'Datos de video no válidos' using errcode = '22023';
  end if;
  insert into public.lesson_assets (lesson_id, kind, part, title, bunny_video_id)
    values (p_lesson, 'video', p_part, left(coalesce(p_title, ''), 200), p_video_id)
  on conflict (lesson_id, kind, part) do update set
    bunny_video_id = excluded.bunny_video_id,
    title = case when excluded.title <> '' then excluded.title else public.lesson_assets.title end,
    duration_seconds = null,
    updated_at = now()
  returning id into v_id;
  return v_id;
end;
$$;

-- ===================================================================== Permisos de las funciones
-- Supabase da execute a todos al crear una función. Aquí se cierra y se abre solo a quien toca
revoke all on function public.lesson_playback_grant(uuid, integer) from public, anon, authenticated, service_role;
grant execute on function public.lesson_playback_grant(uuid, integer) to authenticated;
revoke all on function public.record_lesson_progress(uuid, integer, integer, integer, integer)
  from public, anon, authenticated, service_role;
grant execute on function public.record_lesson_progress(uuid, integer, integer, integer, integer) to authenticated;
revoke all on function public.register_lesson_video(uuid, integer, text, text)
  from public, anon, authenticated, service_role;
grant execute on function public.register_lesson_video(uuid, integer, text, text) to authenticated;
revoke all on function public.lesson_watch_percent(uuid, uuid) from public, anon, authenticated, service_role;
grant execute on function public.lesson_watch_percent(uuid, uuid) to service_role;
