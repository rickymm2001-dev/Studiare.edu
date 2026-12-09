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
--   - register_lesson_video(usuario, clase, parte, id de Bunny). La llama la Edge Function lesson-video-upload
--     con la llave de servicio, después de comprobar can_manage_lesson con el token del instructor y de crear el
--     video en Bunny. Vuelve a comprobar el permiso de ese usuario y guarda el id en lesson_assets
--   - lesson_watch_percent(alumno, clase). Para B2. Porcentaje visto de la clase, de 0 a 100
--
--   - lesson_playback_log. Bitácora de entregas concedidas, solo se agrega. La usa B2 como evidencia aunque el
--     progreso diga cero, y deja rastro también de las clases en modo YouTube
--   - Un índice único parcial en lesson_assets.bunny_video_id y un disparador que impide a authenticated
--     escribirlo. Solo lo guarda register_lesson_video, que solo llama el servidor. Así un instructor no puede
--     apuntar su clase al video de otra materia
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

-- ===================================================================== Bitácora de entregas
-- Cada vez que lesson_playback_grant concede una clase queda una fila. Solo se agrega. Sin llaves foráneas a
-- propósito, para que borrar un usuario o una clase no arrastre la evidencia ni choque con el freno de borrado
create table if not exists public.lesson_playback_log (
  id bigint generated always as identity primary key,
  user_id uuid not null,
  lesson_id uuid not null,
  part integer not null check (part between 1 and 20),
  mode text not null check (mode in ('bunny', 'youtube')),
  -- Quien administra la clase también reproduce, pero no cuenta como evidencia de un alumno
  staff boolean not null default false,
  delivered_at timestamptz not null default now()
);
create index if not exists lesson_playback_log_user_lesson on public.lesson_playback_log (user_id, lesson_id);

create or replace function public.lesson_playback_log_append_only() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  raise exception 'La bitácora de entregas solo se agrega' using errcode = '42501';
end;
$$;
drop trigger if exists lesson_playback_log_append_only on public.lesson_playback_log;
create trigger lesson_playback_log_append_only before update or delete on public.lesson_playback_log
  for each row execute function public.lesson_playback_log_append_only();
drop trigger if exists lesson_playback_log_no_truncate on public.lesson_playback_log;
create trigger lesson_playback_log_no_truncate before truncate on public.lesson_playback_log
  for each statement execute function public.lesson_playback_log_append_only();

alter table public.lesson_playback_log enable row level security;
revoke all on public.lesson_playback_log from public, anon, authenticated, service_role;
grant select on public.lesson_playback_log to authenticated;
drop policy if exists lesson_playback_log_select on public.lesson_playback_log;
create policy lesson_playback_log_select on public.lesson_playback_log for select to authenticated
  using (public.is_admin());

-- ===================================================================== La puerta del video
-- Devuelve jsonb. Con ok falso trae solo reason (device, no_access o no_video) y nada del video. no_access
-- sirve igual para una clase que no existe, para no dejar adivinar ids. Quien administra la clase (instructor
-- dueño y admin) la ve aunque esté en borrador, y no se le cuenta progreso
create or replace function public.lesson_playback_grant(p_lesson uuid, p_part integer default 1)
returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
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

  -- Queda anotada la entrega. Es lo que B2 usa de evidencia aunque el progreso diga cero. Una fila por
  -- usuario, clase y parte cada minuto como mucho, porque la bitácora no se puede limpiar y el reproductor
  -- pide una dirección nueva cada vez que vence la firma. Así llamar en bucle no la hace crecer sin tope
  insert into public.lesson_playback_log (user_id, lesson_id, part, mode, staff)
    select uid, p_lesson, p_part,
      case when asset.bunny_video_id is not null then 'bunny' else 'youtube' end, staff
    where not exists (
      select 1 from public.lesson_playback_log l
      where l.user_id = uid and l.lesson_id = p_lesson and l.part = p_part
        and l.delivered_at > now() - interval '60 seconds');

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
  lesson_duration integer;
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

  select l.duration_seconds into lesson_duration from public.lessons l where l.id = p_lesson;
  client_duration := least(greatest(coalesce(p_duration, 0), 0), 86400);

  select * into cur from public.lesson_progress pr
    where pr.user_id = uid and pr.lesson_id = p_lesson and pr.part = p_part
    for update;
  have_row := found;

  -- La duración que conoce el servidor manda, la de la parte y si falta la de la clase. Si no hay ninguna, la
  -- del reproductor, que solo sube y solo sirve para topar lo guardado. El porcentaje nunca la usa
  eff_duration := coalesce(nullif(asset_duration, 0), nullif(lesson_duration, 0),
    greatest(case when have_row then cur.duration_seconds else 0 end, client_duration));

  if not have_row then
    -- Primer aviso. Hasta 60 segundos nuevos, porque el reproductor avisa cada pocos segundos
    new_watched := least(p_delta, 60);
    if eff_duration > 0 then new_watched := least(new_watched, eff_duration); end if;
    new_position := least(p_position, case when eff_duration > 0 then eff_duration else 86400 end);
    -- Dos primeros avisos a la vez no chocan. El segundo conserva el máximo de cada cosa
    insert into public.lesson_progress (user_id, lesson_id, part, duration_seconds, max_position_seconds,
      watched_seconds)
      values (uid, p_lesson, p_part, eff_duration, new_position, new_watched)
    on conflict (user_id, lesson_id, part) do update set
      duration_seconds = greatest(public.lesson_progress.duration_seconds, excluded.duration_seconds),
      max_position_seconds = greatest(public.lesson_progress.max_position_seconds, excluded.max_position_seconds),
      watched_seconds = greatest(public.lesson_progress.watched_seconds, excluded.watched_seconds),
      updated_at = now()
    returning watched_seconds, max_position_seconds, duration_seconds
      into new_watched, new_position, eff_duration;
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
-- De 0 a 100, con un decimal. Nunca divide entre una duración que mandó el navegador. El divisor sale del
-- servidor, en este orden. Si todas las partes con video tienen duración en lesson_assets, la suma de ellas y
-- cada parte topada con la suya. Si no, lessons.duration_seconds y todo lo visto topado con ella. Si no hay
-- ninguna devuelve null, que es desconocido. B2 trata desconocido como no elegible para devolución automática
-- y lo pasa a revisión humana. Solo la ejecuta el servidor
create or replace function public.lesson_watch_percent(p_user uuid, p_lesson uuid) returns numeric
language sql stable security definer set search_path = public, pg_temp as $$
  with parts as (
    select coalesce(a.duration_seconds, 0) as dur, coalesce(pr.watched_seconds, 0) as watched
    from public.lesson_assets a
    left join public.lesson_progress pr
      on pr.user_id = p_user and pr.lesson_id = a.lesson_id and pr.part = a.part
    where a.lesson_id = p_lesson and a.kind = 'video' and a.bunny_video_id is not null
  ),
  totals as (
    select count(*) as n,
      coalesce(bool_and(dur > 0), false) as all_known,
      coalesce(sum(dur), 0) as sum_dur,
      coalesce(sum(least(watched, dur)), 0) as sum_watched_capped,
      coalesce(sum(watched), 0) as sum_watched
    from parts
  ),
  lesson as (
    select nullif(l.duration_seconds, 0) as dur from public.lessons l where l.id = p_lesson
  )
  select case
    when t.n = 0 then null
    when t.all_known then least(100::numeric, round(100.0 * t.sum_watched_capped / t.sum_dur, 1))
    when (select dur from lesson) is not null
      then least(100::numeric, round(100.0 * least(t.sum_watched, (select dur from lesson)) / (select dur from lesson), 1))
    else null
  end
  from totals t
$$;

-- ===================================================================== Videos de Bunny. Un id, una clase
-- Un id de Bunny no puede estar en dos filas. Sin esto, un instructor podría apuntar su clase al video de otra
-- materia. YouTube no lleva índice único a propósito, porque una clase y su muestra pueden compartir video
create unique index if not exists lesson_assets_bunny_video_unique
  on public.lesson_assets (bunny_video_id) where bunny_video_id is not null;

-- bunny_video_id solo lo escribe el servidor (register_lesson_video, de service_role). Aunque la política de
-- lesson_assets deja a un instructor escribir sus filas, aquí se le cierra esa columna. El admin y el servidor
-- sí pueden. El disparador no es security definer, así que current_user es quien escribe de verdad
create or replace function public.lesson_assets_bunny_guard() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  if current_user in ('authenticated', 'anon')
     and new.bunny_video_id is not null
     and (tg_op = 'INSERT' or new.bunny_video_id is distinct from old.bunny_video_id)
     and not public.is_admin() then
    raise exception 'El id del video de Bunny solo lo guarda el servidor' using errcode = '42501';
  end if;
  return new;
end;
$$;
drop trigger if exists lesson_assets_bunny_guard on public.lesson_assets;
create trigger lesson_assets_bunny_guard before insert or update on public.lesson_assets
  for each row execute function public.lesson_assets_bunny_guard();

-- ===================================================================== Subida (guardar el id del video)
-- Solo la llama el servidor con su llave (service_role). La Edge Function lesson-video-upload ya comprobó con el
-- token del instructor que puede administrar la clase, y aquí se vuelve a comprobar para ese mismo usuario, que
-- llega como parámetro. can_manage_lesson usa auth.uid() y con la llave de servicio no hay, así que la
-- comprobación equivalente va escrita aquí, con el rol de user_roles y la materia que da el instructor.
-- No revisa el segundo factor de ese usuario, que sí exigió el token de la primera comprobación. El dispositivo
-- activo no se pide para subir, igual que la política de escritura de lesson_assets de F1. Crea o reemplaza el video de esa parte. Quita la duración vieja, que ya no es de este video, y
-- conserva el id de YouTube de respaldo hasta que alguien lo quite
drop function if exists public.register_lesson_video(uuid, integer, text, text);
create or replace function public.register_lesson_video(
  p_user uuid, p_lesson uuid, p_part integer, p_video_id text, p_title text default ''
) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_id uuid;
  v_role text;
begin
  if p_user is null or p_lesson is null then
    raise exception 'Faltan datos' using errcode = '22023';
  end if;
  select coalesce((select ur.role::text from public.user_roles ur where ur.user_id = p_user), 'student')
    into v_role;
  if not (
    v_role in ('admin', 'owner')
    or (v_role = 'instructor' and exists (
      select 1 from public.lessons l
        join public.blocks b on b.id = l.block_id
        join public.subjects s on s.id = b.subject_id
      where l.id = p_lesson and s.instructor_id = p_user))
  ) then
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

-- Cuántas veces se entregó esa clase a ese alumno, sin contar al equipo. Para B2, como evidencia
create or replace function public.lesson_playback_count(p_user uuid, p_lesson uuid) returns bigint
language sql stable security definer set search_path = public, pg_temp as $$
  select count(*) from public.lesson_playback_log
  where user_id = p_user and lesson_id = p_lesson and not staff
$$;

-- ===================================================================== Permisos de las funciones
-- Supabase da execute a todos al crear una función. Aquí se cierra y se abre solo a quien toca
revoke all on function public.lesson_playback_grant(uuid, integer) from public, anon, authenticated, service_role;
grant execute on function public.lesson_playback_grant(uuid, integer) to authenticated;
revoke all on function public.record_lesson_progress(uuid, integer, integer, integer, integer)
  from public, anon, authenticated, service_role;
grant execute on function public.record_lesson_progress(uuid, integer, integer, integer, integer) to authenticated;
revoke all on function public.register_lesson_video(uuid, uuid, integer, text, text)
  from public, anon, authenticated, service_role;
grant execute on function public.register_lesson_video(uuid, uuid, integer, text, text) to service_role;
revoke all on function public.lesson_playback_count(uuid, uuid) from public, anon, authenticated, service_role;
grant execute on function public.lesson_playback_count(uuid, uuid) to service_role;
revoke all on function public.lesson_watch_percent(uuid, uuid) from public, anon, authenticated, service_role;
grant execute on function public.lesson_watch_percent(uuid, uuid) to service_role;
