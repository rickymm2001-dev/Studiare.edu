-- Que el avance de las clases exista de verdad. Auditoría del 17 de diciembre de 2026
--
-- Qué pasaba. Los videos están en YouTube (modo de respaldo) y en ese modo no se guardaba progreso. record_lesson_progress
-- rechazaba con no_video toda parte que no fuera de Bunny, así que lesson_progress estaba vacía y Mis cursos, Inicio y la
-- regla de devoluciones no tenían datos. Tampoco existía marcar una clase como vista
--
-- Qué agrega
--   - record_lesson_progress acepta también las partes de YouTube. Es la misma función, con la misma firma y los mismos
--     topes. El primer aviso guarda 60 segundos como mucho, dos avisos con menos de 3 segundos de diferencia no cuentan,
--     los segundos nuevos no pasan del tiempo real transcurrido por 2.5 más 5, lo visto no pasa de la duración y nada
--     baja. Lo único que cambia es qué parte cuenta como video
--   - lesson_watch_percent cuenta también las partes de YouTube, con la misma regla. Nunca divide entre una duración que
--     mandó el navegador. La leen my_course_lessons (Mis cursos e Inicio) y el panel del instructor
--   - lesson_seen_marks. La marca a mano de clase vista, una fila por alumno y clase. Va APARTE de lesson_progress a
--     propósito. Marcar una clase no suma segundos vistos, así que no cuenta como video visto en la regla de devoluciones
--     del 10 por ciento, que sigue leyendo solo lo reproducido (course_order_watch_stats, que esta migración no toca)
--   - set_lesson_seen(clase, vista). Pone o quita la marca. Pide sesión, dispositivo activo y acceso vigente a la clase.
--     Quien administra la clase sin tener acceso de alumno no deja marca
--   - my_lesson_progress(). El avance de quien llama, una fila por clase con progreso o con marca. Segundos vistos,
--     porcentaje, si está marcada y cuándo fue el último aviso. El porcentaje es lesson_watch_percent y, solo cuando el
--     servidor no conoce ninguna duración, el que sale de la duración que contó el reproductor (lesson_reported_percent).
--     Ese respaldo es solo para mostrar el avance al propio alumno. Ni las devoluciones ni el panel del instructor lo usan
--
-- Qué no cambia. course_order_watch_stats y refund_eligibility quedan igual. Una clase que solo tiene YouTube sigue
-- yendo a revisión humana en las devoluciones, porque el video de YouTube no es de la plataforma y su duración no está
-- en lesson_assets. lesson_playback_grant tampoco cambia. El id de un video sigue saliendo solo de ahí, con acceso vigente
--
-- Regla de oro. El navegador nunca recibe el id de un video sin acceso vigente. Ninguna función de aquí devuelve ids
--
-- Idempotente y solo agrega. Se puede correr otra vez sin daño

-- ===================================================================== Marcas de clase vista
create table if not exists public.lesson_seen_marks (
  user_id uuid not null references auth.users (id) on delete cascade,
  lesson_id uuid not null references public.lessons (id) on delete cascade,
  marked_at timestamptz not null default now(),
  primary key (user_id, lesson_id)
);
create index if not exists lesson_seen_marks_lesson on public.lesson_seen_marks (lesson_id);

alter table public.lesson_seen_marks enable row level security;

-- Sin permisos de tabla y sin políticas. Se lee con my_lesson_progress y se escribe con set_lesson_seen, que revisan la
-- sesión, el dispositivo y el acceso por dentro
revoke all on public.lesson_seen_marks from public, anon, authenticated, service_role;

-- ===================================================================== Avisos de progreso, también de YouTube
-- Definición anterior en 20261212000001_lesson_video_progress.sql. Mismo cuerpo. Solo cambia el filtro de la parte, que
-- antes pedía bunny_video_id y ahora acepta bunny_video_id o youtube_id, igual que lesson_playback_grant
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
    where a.lesson_id = p_lesson and a.kind = 'video' and a.part = p_part
      and (a.bunny_video_id is not null or a.youtube_id is not null);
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
  -- del reproductor, que solo sube y solo sirve para topar lo guardado. lesson_watch_percent nunca la usa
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

-- ===================================================================== Porcentaje visto, también de YouTube
-- Definición anterior en 20261212000001_lesson_video_progress.sql. Misma regla, y el divisor sigue saliendo solo del
-- servidor. Si todas las partes con video tienen duración en lesson_assets, la suma de ellas. Si no, la duración de la
-- clase. Si no hay ninguna devuelve null, que es desconocido. Solo cambia el filtro de la parte
create or replace function public.lesson_watch_percent(p_user uuid, p_lesson uuid) returns numeric
language sql stable security definer set search_path = public, pg_temp as $$
  with parts as (
    select coalesce(a.duration_seconds, 0) as dur, coalesce(pr.watched_seconds, 0) as watched
    from public.lesson_assets a
    left join public.lesson_progress pr
      on pr.user_id = p_user and pr.lesson_id = a.lesson_id and pr.part = a.part
    where a.lesson_id = p_lesson and a.kind = 'video'
      and (a.bunny_video_id is not null or a.youtube_id is not null)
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

-- ===================================================================== Porcentaje con la duración del reproductor
-- Respaldo solo para mostrarle su avance al propio alumno, cuando el servidor no conoce ninguna duración. Usa la
-- duración guardada en lesson_progress, que en ese caso es la que contó el reproductor. Solo responde si TODAS las
-- partes con video de la clase ya tienen una, para no dar por completa una clase de varias partes con una sola vista.
-- Interna. Solo la llama my_lesson_progress
create or replace function public.lesson_reported_percent(p_user uuid, p_lesson uuid) returns numeric
language sql stable security definer set search_path = public, pg_temp as $$
  with parts as (
    select coalesce(pr.duration_seconds, 0) as dur, coalesce(pr.watched_seconds, 0) as watched
    from public.lesson_assets a
    left join public.lesson_progress pr
      on pr.user_id = p_user and pr.lesson_id = a.lesson_id and pr.part = a.part
    where a.lesson_id = p_lesson and a.kind = 'video'
      and (a.bunny_video_id is not null or a.youtube_id is not null)
  )
  select case
    when count(*) > 0 and bool_and(dur > 0)
      then least(100::numeric, round(100.0 * sum(least(watched, dur)) / sum(dur), 1))
    else null
  end
  from parts
$$;

-- ===================================================================== Marcar y desmarcar
create or replace function public.set_lesson_seen(p_lesson uuid, p_seen boolean) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'Se necesita una sesión para marcar una clase' using errcode = '42501';
  end if;
  if p_lesson is null or p_seen is null then
    raise exception 'Datos de la marca no válidos' using errcode = '22023';
  end if;
  if not public.is_active_device() then
    return jsonb_build_object('ok', false, 'reason', 'device');
  end if;
  if not public.has_access(uid, p_lesson) then
    -- Quien administra la clase la ve, pero no lleva avance de alumno
    if public.can_manage_lesson(p_lesson) then
      return jsonb_build_object('ok', true, 'recorded', false, 'reason', 'staff');
    end if;
    return jsonb_build_object('ok', false, 'reason', 'no_access');
  end if;

  if p_seen then
    -- Marcar dos veces deja la fecha de la primera
    insert into public.lesson_seen_marks (user_id, lesson_id) values (uid, p_lesson)
      on conflict (user_id, lesson_id) do nothing;
  else
    delete from public.lesson_seen_marks m where m.user_id = uid and m.lesson_id = p_lesson;
  end if;
  return jsonb_build_object('ok', true, 'recorded', true, 'seen', p_seen);
end;
$$;

-- ===================================================================== El avance de quien llama
-- Una fila por clase en la que el alumno tiene progreso o marca. Los mismos errores que my_course_lessons. Sin sesión
-- 28000 y con un dispositivo que no es el activo 42501
create or replace function public.my_lesson_progress()
returns table (
  lesson_id uuid, watched_seconds integer, watched_percent numeric, seen_marked boolean, last_watched_at timestamptz
)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then
    raise exception 'Hace falta iniciar sesión' using errcode = '28000';
  end if;
  if not public.is_active_device() then
    raise exception 'Este dispositivo no es el activo de la cuenta' using errcode = '42501';
  end if;
  return query
    with mine as (
      select pr.lesson_id as m_lesson, sum(pr.watched_seconds)::integer as m_watched,
        max(pr.last_reported_at) as m_last
      from public.lesson_progress pr
      where pr.user_id = v_user
      group by pr.lesson_id
    ),
    marks as (
      select mk.lesson_id as k_lesson from public.lesson_seen_marks mk where mk.user_id = v_user
    ),
    ids as (
      select m_lesson as i_lesson from mine
      union
      select k_lesson from marks
    )
    select i.i_lesson,
      coalesce(m.m_watched, 0),
      coalesce(public.lesson_watch_percent(v_user, i.i_lesson), public.lesson_reported_percent(v_user, i.i_lesson)),
      exists (select 1 from marks k where k.k_lesson = i.i_lesson),
      m.m_last
    from ids i
    left join mine m on m.m_lesson = i.i_lesson
    order by i.i_lesson;
end;
$$;

-- ===================================================================== Permisos
revoke all on function public.record_lesson_progress(uuid, integer, integer, integer, integer)
  from public, anon, authenticated, service_role;
grant execute on function public.record_lesson_progress(uuid, integer, integer, integer, integer) to authenticated;
revoke all on function public.lesson_watch_percent(uuid, uuid) from public, anon, authenticated, service_role;
grant execute on function public.lesson_watch_percent(uuid, uuid) to service_role;
revoke all on function public.lesson_reported_percent(uuid, uuid) from public, anon, authenticated, service_role;
revoke all on function public.set_lesson_seen(uuid, boolean) from public, anon, authenticated, service_role;
grant execute on function public.set_lesson_seen(uuid, boolean) to authenticated;
revoke all on function public.my_lesson_progress() from public, anon, authenticated, service_role;
grant execute on function public.my_lesson_progress() to authenticated;

-- Comprobación. Debe dar true, true, false y true
select
  to_regclass('public.lesson_seen_marks') is not null as marcas_creadas,
  has_function_privilege('authenticated', 'public.set_lesson_seen(uuid, boolean)', 'execute')
    and has_function_privilege('authenticated', 'public.my_lesson_progress()', 'execute') as el_alumno_marca,
  has_function_privilege('anon', 'public.set_lesson_seen(uuid, boolean)', 'execute')
    or has_function_privilege('anon', 'public.my_lesson_progress()', 'execute')
    or has_function_privilege('authenticated', 'public.lesson_reported_percent(uuid, uuid)', 'execute')
    or has_table_privilege('authenticated', 'public.lesson_seen_marks', 'select,insert,update,delete')
    or has_table_privilege('anon', 'public.lesson_seen_marks', 'select,insert,update,delete') as la_api_toca_las_marcas,
  position('youtube_id' in pg_get_functiondef(
    'public.record_lesson_progress(uuid, integer, integer, integer, integer)'::regprocedure)) > 0 as progreso_con_youtube;
