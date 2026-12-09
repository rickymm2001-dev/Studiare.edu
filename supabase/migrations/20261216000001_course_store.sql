-- C2 de pregrado. Tienda y Mis cursos (docs/PLAN_PREGRADO.md secciones 3 y 4, bloque C2).
--
-- Qué agrega
--   - El bucket privado lesson-files, para los PDF y las imágenes de las clases. lesson_assets.storage_path es
--     el nombre del objeto dentro de ese bucket. Solo PDF, PNG, JPEG y WebP, hasta 50 MB por archivo. El bucket
--     NO tiene ninguna política en storage.objects. Nadie con sesión lee ni escribe sus objetos por la API de
--     Storage. Una política de lectura dejaría al alumno pedir direcciones firmadas con la vida que él quisiera,
--     y esas sobrevivirían a un reembolso. Los archivos salen solo por la función lesson-file (Edge Function),
--     igual que el video por lesson-playback
--   - lesson_materials(clase). La lista de PDF e imágenes de una clase con su id, tipo, parte y título. Con las
--     mismas revisiones y el mismo orden que lesson_playback_grant. No trae la ruta. Los videos no salen
--   - lesson_file_grant(recurso). La puerta de cada archivo. Con la sesión de quien llama (auth.uid()), el
--     dispositivo activo y has_access (o ser quien administra la clase), devuelve la ruta del objeto y su tipo y
--     título. La llama la Edge Function lesson-file con el token del alumno. La función firma con la llave de
--     servicio una dirección de 60 segundos para ese objeto y contesta solo la dirección. La ruta nunca viaja al
--     navegador. Sin acceso devuelve solo la razón
--   - lesson_file_log. Bitácora de entregas concedidas, solo se agrega, como lesson_playback_log. La usa B2 como
--     evidencia con lesson_file_count(alumno, clase), que solo ejecuta el servidor
--   - lesson_assets_storage_guard. Un disparador que impide a authenticated y anon escribir storage_path (el
--     admin y el servidor sí). Sin él, el instructor dueño de una clase apuntaría su recurso al archivo de otra
--     materia y lesson_file_grant se lo entregaría. La subida de archivos del instructor (D1) irá por una función
--     del servidor que arma la ruta <lesson_id>/<uuid>.<ext> con la llave de servicio, nunca por el navegador
--   - my_course_lessons(), Mis cursos. Un renglón por clase con acceso vigente por un acceso de alcance clase,
--     bloque, materia o todos los cursos (no revocado, ya empezado y no vencido), con su materia y su bloque, el
--     fin más lejano de los accesos que la cubren, los segundos vistos y el porcentaje visto. Las clases de
--     muestra gratis sin acceso propio no salen aquí. Lo que volvió a borrador no sale, igual que en
--     has_access
--
-- Regla de oro. El navegador nunca recibe la ruta de un PDF sin acceso vigente, y ya no la recibe nunca. lesson_assets
-- sigue sin lectura para alumnos. La ruta sale solo de lesson_file_grant, a la Edge Function, y esa función no se
-- concede a anon
--
-- Idempotente. Se puede correr otra vez sin daño. Se corre después de 20261212000001_lesson_video_progress.sql

-- ===================================================================== Bucket
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('lesson-files', 'lesson-files', false, 52428800,
    array['application/pdf', 'image/png', 'image/jpeg', 'image/webp'])
  on conflict (id) do update
    set public = false, file_size_limit = 52428800,
      allowed_mime_types = array['application/pdf', 'image/png', 'image/jpeg', 'image/webp'];

-- ===================================================================== Sin políticas en el bucket
-- Una versión de esta migración que aún no se aplicó daba lectura con una política. Se quita si existe, y la
-- función que usaba. Sin políticas, con RLS activa en storage.objects, nadie con sesión toca el bucket
drop policy if exists lesson_files_select on storage.objects;
drop function if exists public.can_read_lesson_file(text);

-- ===================================================================== Materiales de una clase
-- Devuelve jsonb con id, tipo, parte y título de cada archivo, sin la ruta. Sin acceso trae solo la razón
-- (device o no_access). no_access sirve igual para una clase que no existe, para no dejar adivinar ids. Quien administra la clase (instructor dueño y
-- admin) la ve aunque esté en borrador. Los videos no salen
create or replace function public.lesson_materials(p_lesson uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  uid uuid := auth.uid();
  items jsonb;
begin
  if uid is null then
    raise exception 'Se necesita una sesión para ver los materiales' using errcode = '42501';
  end if;
  if p_lesson is null then
    return jsonb_build_object('ok', false, 'reason', 'no_access');
  end if;
  if not public.is_active_device() then
    return jsonb_build_object('ok', false, 'reason', 'device');
  end if;
  if not (public.can_manage_lesson(p_lesson) or public.has_access(uid, p_lesson)) then
    return jsonb_build_object('ok', false, 'reason', 'no_access');
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'kind', a.kind, 'part', a.part, 'title', a.title) order by a.part, a.kind, a.id), '[]'::jsonb)
    into items
    from public.lesson_assets a
    where a.lesson_id = p_lesson and a.kind in ('pdf', 'image');
  return jsonb_build_object('ok', true, 'items', items);
end;
$$;

-- ===================================================================== Mis cursos
-- Un renglón por clase con acceso vigente por un acceso de alcance clase, bloque, materia o todos los cursos
-- (no revocado, ya empezado y no vencido), con toda su cadena distinta de borrador, como has_access. Las clases
-- de muestra gratis sin acceso propio no salen. ends_at es el fin más lejano entre los accesos que cubren la
-- clase. watched_seconds suma todas las partes. watched_percent es lesson_watch_percent y puede ser null
-- (desconocido). Con sesión y desde el dispositivo activo, como my_access
create or replace function public.my_course_lessons()
returns table (
  subject_id uuid, subject_slug text, subject_title text, subject_position integer,
  block_id uuid, block_slug text, block_title text, block_position integer,
  lesson_id uuid, lesson_title text, lesson_description text, lesson_position integer,
  duration_seconds integer, ends_at timestamptz, watched_seconds integer, watched_percent numeric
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
    with covered as (
      select l.id as c_lesson, max(g.ends_at) as c_ends
      from public.lessons l
      join public.blocks b on b.id = l.block_id
      join public.subjects s on s.id = b.subject_id
      join public.access_grants g on g.user_id = v_user
        and g.revoked_at is null and g.starts_at <= now() and g.ends_at > now()
        and (
          g.scope = 'all_courses'
          or (g.scope = 'subject' and g.subject_id = s.id)
          or (g.scope = 'block' and g.block_id = b.id)
          or (g.scope = 'lesson' and g.lesson_id = l.id)
        )
      where l.status <> 'draft' and b.status <> 'draft' and s.status <> 'draft'
      group by l.id
    )
    select s.id, s.slug, s.title, s.position,
      b.id, b.slug, b.title, b.position,
      l.id, l.title, l.description, l.position,
      l.duration_seconds, c.c_ends,
      coalesce((select sum(p.watched_seconds) from public.lesson_progress p
        where p.user_id = v_user and p.lesson_id = l.id), 0)::integer,
      public.lesson_watch_percent(v_user, l.id)
    from covered c
    join public.lessons l on l.id = c.c_lesson
    join public.blocks b on b.id = l.block_id
    join public.subjects s on s.id = b.subject_id
    order by s.position, s.title, s.id, b.position, b.title, b.id, l.position, l.title, l.id;
end;
$$;

-- ===================================================================== Bitácora de entregas de archivos
-- Cada vez que lesson_file_grant concede un archivo queda una fila. Solo se agrega. Sin llaves foráneas a
-- propósito, para que borrar un usuario, una clase o un recurso no arrastre la evidencia
create table if not exists public.lesson_file_log (
  id bigint generated always as identity primary key,
  user_id uuid not null,
  lesson_id uuid not null,
  asset_id uuid not null,
  -- Quien administra la clase también baja sus archivos, pero no cuenta como evidencia de un alumno
  staff boolean not null default false,
  delivered_at timestamptz not null default now()
);
create index if not exists lesson_file_log_user_lesson on public.lesson_file_log (user_id, lesson_id);

drop trigger if exists lesson_file_log_append_only on public.lesson_file_log;
create trigger lesson_file_log_append_only before update or delete on public.lesson_file_log
  for each row execute function public.lesson_playback_log_append_only();
drop trigger if exists lesson_file_log_no_truncate on public.lesson_file_log;
create trigger lesson_file_log_no_truncate before truncate on public.lesson_file_log
  for each statement execute function public.lesson_playback_log_append_only();

alter table public.lesson_file_log enable row level security;
revoke all on public.lesson_file_log from public, anon, authenticated, service_role;
grant select on public.lesson_file_log to authenticated, service_role;
drop policy if exists lesson_file_log_select on public.lesson_file_log;
create policy lesson_file_log_select on public.lesson_file_log for select to authenticated
  using (public.is_admin());

-- ===================================================================== La puerta de cada archivo
-- Devuelve jsonb. Con ok falso trae solo reason (device o no_access) y nada del archivo. no_access sirve igual
-- para un recurso que no existe, que es un video o que es de una clase sin acceso, para no dejar adivinar ids.
-- Quien administra la clase (instructor dueño y admin) la ve aunque esté en borrador y se anota como staff. La
-- llama la Edge Function lesson-file con el token del alumno. Solo ella ve la ruta
create or replace function public.lesson_file_grant(p_asset uuid) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  uid uuid := auth.uid();
  asset public.lesson_assets%rowtype;
  staff boolean;
begin
  if uid is null then
    raise exception 'Se necesita una sesión para bajar un archivo' using errcode = '42501';
  end if;
  if p_asset is null then
    return jsonb_build_object('ok', false, 'reason', 'no_access');
  end if;
  if not public.is_active_device() then
    return jsonb_build_object('ok', false, 'reason', 'device');
  end if;
  select * into asset from public.lesson_assets a
    where a.id = p_asset and a.kind in ('pdf', 'image') and a.storage_path is not null;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'no_access');
  end if;
  staff := public.can_manage_lesson(asset.lesson_id);
  if not (staff or public.has_access(uid, asset.lesson_id)) then
    return jsonb_build_object('ok', false, 'reason', 'no_access');
  end if;

  -- Queda anotada la entrega. Una fila por usuario y recurso cada minuto como mucho, porque la bitácora no se
  -- puede limpiar y llamar en bucle no debe hacerla crecer sin tope
  insert into public.lesson_file_log (user_id, lesson_id, asset_id, staff)
    select uid, asset.lesson_id, asset.id, staff
    where not exists (
      select 1 from public.lesson_file_log l
      where l.user_id = uid and l.asset_id = asset.id and l.delivered_at > now() - interval '60 seconds');

  return jsonb_build_object('ok', true, 'path', asset.storage_path, 'kind', asset.kind, 'title', asset.title);
end;
$$;

-- Cuántas veces se entregó un archivo de esa clase a ese alumno, sin contar al equipo. Para B2, como evidencia
create or replace function public.lesson_file_count(p_user uuid, p_lesson uuid) returns bigint
language sql stable security definer set search_path = public, pg_temp as $$
  select count(*) from public.lesson_file_log
  where user_id = p_user and lesson_id = p_lesson and not staff
$$;

-- ===================================================================== Rutas de archivos. Solo las guarda el servidor
-- Aunque la política de lesson_assets deja a un instructor escribir sus filas, aquí se le cierra storage_path. El
-- admin y el servidor sí pueden. El disparador no es security definer, así que current_user es quien escribe de
-- verdad, igual que en lesson_assets_bunny_guard
create or replace function public.lesson_assets_storage_guard() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  if current_user in ('authenticated', 'anon')
     and new.storage_path is not null
     and (tg_op = 'INSERT' or new.storage_path is distinct from old.storage_path)
     and not public.is_admin() then
    raise exception 'La ruta de un archivo de clase solo la guarda el servidor' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function public.lesson_assets_storage_guard() from public, anon, authenticated, service_role;
drop trigger if exists lesson_assets_storage_guard on public.lesson_assets;
create trigger lesson_assets_storage_guard before insert or update on public.lesson_assets
  for each row execute function public.lesson_assets_storage_guard();
create index if not exists lesson_assets_storage_path on public.lesson_assets (storage_path)
  where storage_path is not null;

-- ===================================================================== Permisos de las funciones
-- Supabase da execute a todos al crear una función. Aquí se cierra y se abre solo a quien toca
revoke all on function public.lesson_file_grant(uuid) from public, anon, authenticated, service_role;
grant execute on function public.lesson_file_grant(uuid) to authenticated;
revoke all on function public.lesson_file_count(uuid, uuid) from public, anon, authenticated, service_role;
grant execute on function public.lesson_file_count(uuid, uuid) to service_role;
revoke all on function public.lesson_materials(uuid) from public, anon, authenticated, service_role;
grant execute on function public.lesson_materials(uuid) to authenticated;
revoke all on function public.my_course_lessons() from public, anon, authenticated, service_role;
grant execute on function public.my_course_lessons() to authenticated;
