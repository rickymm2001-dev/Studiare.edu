-- El video nuevo de una clase entra solo cuando Bunny ya lo tiene listo (hallazgo A1 de la revisión del 21 de
-- diciembre de 2026, docs/VIDEO.md). Antes register_lesson_video apuntaba la clase al video nuevo en cuanto se
-- firmaba la subida, y mientras subía y se procesaba el alumno se quedaba sin video
--
-- Qué cambia
--   - lesson_video_jobs, una fila por cada video que se sube. Lleva el id de Bunny, en qué va, cuánto debía durar,
--     cuánto midió Bunny y qué video había antes. Sirve de lista de avance y de vuelta atrás. Cerrada a la API
--   - register_lesson_video conserva su firma y ya no toca lesson_assets. Solo anota la subida
--   - settle_lesson_video cambia el video de la clase en una sola transacción, con la duración que midió Bunny.
--     Si la duración no se parece a la que había, no cambia nada y espera a que una persona lo confirme. Sin duración
--     medida no entra ni con un sí, porque las devoluciones y el avance se calculan con ella
--   - La duración de la clase cambia junto con el video, no antes, y solo si la clase tiene un video
--   - restore_lesson_video regresa la clase al video de Bunny que había justo antes, o directo a YouTube
--   - lesson_video_jobs_read da lo que va en cada parte. Lleva el id del video, así que solo la llama el servidor
--   - admin_video_moves es la lista para el administrador, sin ids de video ni de YouTube
--
-- Estados. processing sube o se procesa. review terminó pero su duración no cuadra y espera un sí. live es el que se ve.
-- failed no se pudo. canceled se dejó o llegó otra subida. reverted se regresó al anterior. replaced lo cambió otro
--
-- Lo que hay que saber
--   - youtube_id nunca se borra. Mientras siga ahí, regresar a YouTube es un solo paso
--   - Nada de esto borra videos en Bunny. El anterior se queda ahí para poder regresar
--   - Quién puede se revisa con instr_user_manages_lesson, porque el servidor llama con su llave y no hay auth.uid()
--   - Si se aplica sin publicar todavía la función lesson-video-status, una subida se queda en processing y la clase
--     sigue con su video de siempre. No se rompe nada
--
-- Es idempotente. Sin datos, sin drop de tablas ni delete. Redefine register_lesson_video de 20261212000001

create table if not exists public.lesson_video_jobs (
  id uuid primary key default gen_random_uuid(),
  -- El orden de llegada. created_at se repite dentro de una transacción
  seq bigint generated always as identity,
  lesson_id uuid not null references public.lessons (id) on delete cascade,
  part integer not null check (part between 1 and 20),
  title text not null default '' check (char_length(title) <= 200),
  bunny_video_id text not null unique
    check (bunny_video_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
  status text not null default 'processing'
    check (status in ('processing', 'review', 'live', 'failed', 'canceled', 'reverted', 'replaced')),
  -- Lo que duraba esa parte al empezar la subida. null es que no se sabía y no hay con qué comparar
  expected_seconds integer check (expected_seconds >= 0),
  measured_seconds integer check (measured_seconds >= 0),
  -- Lo que tenía la clase justo antes del cambio, para regresar
  previous_bunny_video_id text,
  previous_seconds integer,
  created_by uuid references auth.users (id) on delete set null,
  settled_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists lesson_video_jobs_part on public.lesson_video_jobs (lesson_id, part, seq desc);
-- Una sola visible por parte
create unique index if not exists lesson_video_jobs_one_live
  on public.lesson_video_jobs (lesson_id, part) where status = 'live';
create index if not exists lesson_video_jobs_created_by on public.lesson_video_jobs (created_by);
create index if not exists lesson_video_jobs_settled_by on public.lesson_video_jobs (settled_by);

alter table public.lesson_video_jobs enable row level security;
revoke all on public.lesson_video_jobs from public, anon, authenticated, service_role;

-- ===================================================================== Anotar la subida
create or replace function public.register_lesson_video(
  p_user uuid, p_lesson uuid, p_part integer, p_video_id text, p_title text default ''
) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_id uuid;
  v_expected integer;
begin
  if p_user is null or p_lesson is null then
    raise exception 'Faltan datos' using errcode = '22023';
  end if;
  if not public.instr_user_manages_lesson(p_user, p_lesson) then
    raise exception 'No puedes administrar esa clase' using errcode = '42501';
  end if;
  if p_part is null or p_part not between 1 and 20 or p_video_id is null
     or p_video_id !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    raise exception 'Datos de video no válidos' using errcode = '22023';
  end if;
  -- Dos subidas de la misma clase pasan de una en una
  perform 1 from public.lessons l where l.id = p_lesson for update;
  if exists (select 1 from public.lesson_assets a where a.bunny_video_id = p_video_id) then
    raise exception 'Ese video ya es de una clase' using errcode = '23505';
  end if;
  select a.duration_seconds into v_expected from public.lesson_assets a
    where a.lesson_id = p_lesson and a.kind = 'video' and a.part = p_part;
  -- La subida nueva deja atrás a la que no llegó a verse
  update public.lesson_video_jobs j set status = 'canceled', updated_at = now()
    where j.lesson_id = p_lesson and j.part = p_part and j.status in ('processing', 'review', 'failed');
  insert into public.lesson_video_jobs (lesson_id, part, title, bunny_video_id, expected_seconds, created_by)
    values (p_lesson, p_part, left(coalesce(p_title, ''), 200), p_video_id, v_expected, p_user)
  returning id into v_id;
  return v_id;
end;
$$;

-- ===================================================================== La duración de la clase
-- Con un solo video la clase dura lo que dura ese video. Con varios la pone quien la administra. Más de 600 minutos es lo que
-- no acepta la pantalla, así que un dato así de una captura vieja no se copia. Solo la llaman las dos funciones de abajo
create or replace function public.sync_lesson_video_seconds(p_lesson uuid) returns void
language sql security definer set search_path = public, pg_temp as $$
  update public.lessons l set duration_seconds = v.seconds
  from (
    select max(a.duration_seconds) as seconds from public.lesson_assets a
    where a.lesson_id = p_lesson and a.kind = 'video'
    having count(*) = 1
  ) v
  where l.id = p_lesson and v.seconds between 1 and 36000 and l.duration_seconds is distinct from v.seconds
$$;

-- ===================================================================== Resolver una subida
-- p_outcome es ready (Bunny terminó), failed (Bunny no pudo) o canceled (se deja). Devuelve cómo quedó. Repetir ready
-- sobre la que ya se ve no hace nada. p_confirm es el sí de una persona a una duración que no cuadra, o a volver a poner
-- una que se había regresado. Hints not_found, closed
create or replace function public.settle_lesson_video(
  p_user uuid, p_job uuid, p_outcome text, p_seconds integer default null, p_confirm boolean default false
) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_job public.lesson_video_jobs%rowtype;
  v_asset public.lesson_assets%rowtype;
  v_seconds integer := nullif(greatest(coalesce(p_seconds, 0), 0), 0);
  v_confirm boolean := coalesce(p_confirm, false);
begin
  select * into v_job from public.lesson_video_jobs j where j.id = p_job;
  if not found then
    raise exception 'Esa subida no existe' using errcode = '22023', hint = 'not_found';
  end if;
  if not public.instr_user_manages_lesson(p_user, v_job.lesson_id) then
    raise exception 'No puedes administrar esa clase' using errcode = '42501';
  end if;
  if p_outcome is null or p_outcome not in ('ready', 'failed', 'canceled') then
    raise exception 'Resultado no válido' using errcode = '22023';
  end if;
  perform 1 from public.lessons l where l.id = v_job.lesson_id for update;
  select * into v_job from public.lesson_video_jobs j where j.id = p_job for update;

  if p_outcome in ('failed', 'canceled') then
    if v_job.status not in ('processing', 'review', 'failed') then
      return v_job.status;
    end if;
    update public.lesson_video_jobs j set status = p_outcome, settled_by = p_user, updated_at = now()
      where j.id = p_job;
    return p_outcome;
  end if;

  if v_job.status = 'live' then
    return 'live';
  end if;
  if v_job.status in ('canceled', 'replaced') or (v_job.status = 'reverted' and not v_confirm) then
    return v_job.status;
  end if;
  if v_job.status = 'reverted' and v_seconds is null then
    return 'reverted';
  end if;
  -- Muchas duraciones guardadas están redondeadas al minuto. Se perdona minuto y medio, o el 3 por ciento si es más
  if v_seconds is null or (
    not v_confirm and v_job.expected_seconds is not null
    and abs(v_seconds - v_job.expected_seconds) > greatest(90, v_job.expected_seconds * 0.03)
  ) then
    update public.lesson_video_jobs j
      set status = 'review', measured_seconds = v_seconds, updated_at = now()
      where j.id = p_job;
    return 'review';
  end if;

  select * into v_asset from public.lesson_assets a
    where a.lesson_id = v_job.lesson_id and a.kind = 'video' and a.part = v_job.part for update;
  update public.lesson_video_jobs j set status = 'replaced', updated_at = now()
    where j.lesson_id = v_job.lesson_id and j.part = v_job.part and j.status = 'live';
  if v_asset.id is null then
    insert into public.lesson_assets (lesson_id, kind, part, title, bunny_video_id, duration_seconds)
      values (v_job.lesson_id, 'video', v_job.part, v_job.title, v_job.bunny_video_id, v_seconds);
  else
    update public.lesson_assets a set
      bunny_video_id = v_job.bunny_video_id,
      title = case when v_job.title <> '' then v_job.title else a.title end,
      duration_seconds = v_seconds,
      updated_at = now()
      where a.id = v_asset.id;
  end if;
  update public.lesson_video_jobs j set
    status = 'live',
    measured_seconds = v_seconds,
    previous_bunny_video_id = v_asset.bunny_video_id,
    previous_seconds = v_asset.duration_seconds,
    settled_by = p_user,
    updated_at = now()
    where j.id = p_job;
  perform public.sync_lesson_video_seconds(v_job.lesson_id);
  return 'live';
end;
$$;

-- ===================================================================== Regresar
-- p_previous es el video de Bunny al que se regresa, el que estaba justo antes del que se ve. null regresa directo a
-- YouTube, sin importar cuántos videos de Bunny hubo en medio. Hints nothing_to_restore (lo que se ve ya no es lo que se
-- quería deshacer) y no_previous (esa parte nunca tuvo video de YouTube)
create or replace function public.restore_lesson_video(
  p_user uuid, p_lesson uuid, p_part integer, p_previous text default null
) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_job public.lesson_video_jobs%rowtype;
  v_asset public.lesson_assets%rowtype;
  v_seconds integer;
begin
  if not public.instr_user_manages_lesson(p_user, p_lesson) then
    raise exception 'No puedes administrar esa clase' using errcode = '42501';
  end if;
  perform 1 from public.lessons l where l.id = p_lesson for update;
  select * into v_job from public.lesson_video_jobs j
    where j.lesson_id = p_lesson and j.part = p_part and j.status = 'live' for update;
  select * into v_asset from public.lesson_assets a
    where a.lesson_id = p_lesson and a.kind = 'video' and a.part = p_part for update;
  if v_asset.id is null or v_asset.bunny_video_id is null then
    raise exception 'Ese video no tiene un cambio que regresar' using errcode = '22023', hint = 'nothing_to_restore';
  end if;
  if p_previous is null then
    if v_asset.youtube_id is null then
      raise exception 'Ese video no viene de YouTube' using errcode = '22023', hint = 'no_previous';
    end if;
    -- La duración que tenía cuando se veía desde YouTube, que guardó la última subida que lo reemplazó
    select j.previous_seconds into v_seconds from public.lesson_video_jobs j
      where j.lesson_id = p_lesson and j.part = p_part and j.previous_bunny_video_id is null
        and j.status in ('live', 'reverted', 'replaced')
      order by j.seq desc limit 1;
  else
    if v_job.id is null or v_asset.bunny_video_id is distinct from v_job.bunny_video_id
       or v_job.previous_bunny_video_id is distinct from p_previous then
      raise exception 'Ese video no tiene un cambio que regresar' using errcode = '22023', hint = 'nothing_to_restore';
    end if;
    v_seconds := v_job.previous_seconds;
  end if;
  update public.lesson_assets a set
    bunny_video_id = p_previous,
    duration_seconds = v_seconds,
    updated_at = now()
    where a.id = v_asset.id;
  update public.lesson_video_jobs j set status = 'reverted', settled_by = p_user, updated_at = now()
    where j.id = v_job.id;
  -- El de Bunny que vuelve a verse recupera su lugar
  update public.lesson_video_jobs j set status = 'live', updated_at = now()
    where j.lesson_id = p_lesson and j.part = p_part and j.status = 'replaced'
      and j.bunny_video_id = p_previous;
  perform public.sync_lesson_video_seconds(p_lesson);
  return 'reverted';
end;
$$;

-- ===================================================================== Lecturas
-- La última subida que importa de cada parte. Solo para el servidor, porque lleva ids de video. A dónde se puede regresar
-- se saca de la que se ve hoy, no de la última. Después de regresar una vez, o con otra subida encima, no son la misma
create or replace function public.lesson_video_jobs_read(p_user uuid, p_lesson uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not public.instr_user_manages_lesson(p_user, p_lesson) then
    raise exception 'No puedes administrar esa clase' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
        'job', j.id, 'part', j.part, 'video_id', j.bunny_video_id, 'status', j.status,
        'expected_seconds', j.expected_seconds, 'measured_seconds', j.measured_seconds,
        'previous_video_id', v.previous_bunny_video_id,
        'can_restore', v.previous_bunny_video_id is not null,
        'can_youtube', a.bunny_video_id is not null and a.youtube_id is not null
      ) order by j.part)
    from (
      select distinct on (x.part) x.* from public.lesson_video_jobs x
      where x.lesson_id = p_lesson and x.status not in ('canceled', 'replaced')
      order by x.part, x.seq desc
    ) j
    left join public.lesson_assets a on a.lesson_id = p_lesson and a.kind = 'video' and a.part = j.part
    left join public.lesson_video_jobs v on v.lesson_id = p_lesson and v.part = j.part and v.status = 'live'
      and v.bunny_video_id = a.bunny_video_id
  ), '[]'::jsonb);
end;
$$;

-- Todos los videos del sitio y en qué va cada uno. source dice si hoy se ve desde Bunny o desde YouTube
create or replace function public.admin_video_moves() returns table (
  lesson_id uuid, subject_title text, block_title text, lesson_title text, lesson_status text,
  part integer, duration_seconds integer, source text, job_status text,
  expected_seconds integer, measured_seconds integer, can_restore boolean, can_youtube boolean, lesson_seconds integer, job_id uuid
)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
begin
  perform public.course_admin_gate();
  return query
    select l.id, s.title, b.title, l.title, l.status, a.part, a.duration_seconds,
      case when a.bunny_video_id is not null then 'bunny' else 'youtube' end,
      j.status, j.expected_seconds, j.measured_seconds,
      v.previous_bunny_video_id is not null, a.bunny_video_id is not null and a.youtube_id is not null,
      l.duration_seconds, j.id
    from public.lesson_assets a
    join public.lessons l on l.id = a.lesson_id
    join public.blocks b on b.id = l.block_id
    join public.subjects s on s.id = b.subject_id
    left join lateral (
      select x.* from public.lesson_video_jobs x
      where x.lesson_id = a.lesson_id and x.part = a.part and x.status not in ('canceled', 'replaced')
      order by x.seq desc limit 1
    ) j on true
    left join public.lesson_video_jobs v on v.lesson_id = a.lesson_id and v.part = a.part and v.status = 'live'
      and v.bunny_video_id = a.bunny_video_id
    where a.kind = 'video' and l.status <> 'archived'
    order by s.position, s.title, b.position, b.title, l.position, l.title, a.part;
end;
$$;

-- ===================================================================== Permisos de las funciones
revoke all on function public.register_lesson_video(uuid, uuid, integer, text, text)
  from public, anon, authenticated, service_role;
grant execute on function public.register_lesson_video(uuid, uuid, integer, text, text) to service_role;
revoke all on function public.sync_lesson_video_seconds(uuid) from public, anon, authenticated, service_role;
revoke all on function public.settle_lesson_video(uuid, uuid, text, integer, boolean)
  from public, anon, authenticated, service_role;
grant execute on function public.settle_lesson_video(uuid, uuid, text, integer, boolean) to service_role;
revoke all on function public.restore_lesson_video(uuid, uuid, integer, text)
  from public, anon, authenticated, service_role;
grant execute on function public.restore_lesson_video(uuid, uuid, integer, text) to service_role;
revoke all on function public.lesson_video_jobs_read(uuid, uuid) from public, anon, authenticated, service_role;
grant execute on function public.lesson_video_jobs_read(uuid, uuid) to service_role;
revoke all on function public.admin_video_moves() from public, anon, authenticated, service_role;
grant execute on function public.admin_video_moves() to authenticated;
