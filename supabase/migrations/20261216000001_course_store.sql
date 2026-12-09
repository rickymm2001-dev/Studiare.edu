-- C2 de pregrado. Tienda y Mis cursos (docs/PLAN_PREGRADO.md secciones 3 y 4, bloque C2).
--
-- Qué agrega
--   - El bucket privado lesson-files, para los PDF y las imágenes de las clases. lesson_assets.storage_path es
--     el nombre del objeto dentro de ese bucket. Solo PDF, PNG, JPEG y WebP, hasta 50 MB por archivo
--   - can_read_lesson_file(nombre). Dice si quien llama puede bajar ese objeto. Pide sesión, el dispositivo
--     activo y que el objeto sea un PDF o una imagen de una clase que quien llama administra o a la que tiene
--     acceso vigente (has_access). Es la misma regla de siempre, así que un acceso vencido o quitado cierra la
--     descarga en el momento. La concede solo a authenticated
--   - Una política de lectura en storage.objects para ese bucket que usa esa función. Cada descarga se revisa
--     contra el acceso vigente y no existen direcciones firmadas de larga vida. No hay políticas de subir,
--     cambiar ni borrar para nadie de la API. La subida del instructor es de D1 y la carga de contenido de M1
--     usa la llave de servicio, que no pasa por estas políticas
--   - lesson_materials(clase). La lista de PDF e imágenes de una clase con su ruta. Con las mismas
--     revisiones y el mismo orden que lesson_playback_grant. La ruta sale solo de aquí, y solo con acceso
--   - my_course_lessons(). Mis cursos. Un renglón por clase con acceso vigente por una compra o un acceso
--     dado (de alcance clase, bloque, materia o todos los cursos), con su materia y su bloque, el fin más
--     lejano de los accesos que la cubren, los segundos vistos y el porcentaje visto. Las clases de muestra
--     gratis sin acceso propio no salen aquí. Lo que volvió a borrador no sale, igual que en has_access
--
-- Regla de oro. El navegador nunca recibe la ruta de un PDF sin acceso vigente. lesson_assets sigue sin
-- lectura para alumnos. La ruta sale solo de lesson_materials, y las tres funciones se cierran a anon
--
-- Idempotente. Se puede correr otra vez sin daño. Se corre después de 20261212000001_lesson_video_progress.sql

-- ===================================================================== Bucket
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('lesson-files', 'lesson-files', false, 52428800,
    array['application/pdf', 'image/png', 'image/jpeg', 'image/webp'])
  on conflict (id) do update
    set public = false, file_size_limit = 52428800,
      allowed_mime_types = array['application/pdf', 'image/png', 'image/jpeg', 'image/webp'];

-- ===================================================================== Puerta de cada descarga
-- true solo con sesión, desde el dispositivo activo, para un PDF o una imagen cuya clase administra quien llama
-- o a la que tiene acceso vigente. Nunca falla con un nombre raro. Una ruta que no existe da false
create or replace function public.can_read_lesson_file(p_name text) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(
    auth.uid() is not null
    and public.is_active_device()
    and exists (
      select 1 from public.lesson_assets a
      where a.storage_path = p_name
        and a.kind in ('pdf', 'image')
        and (public.can_manage_lesson(a.lesson_id) or public.has_access(auth.uid(), a.lesson_id))
    ),
    false)
$$;

-- ===================================================================== Política de lectura del bucket
-- La API de Storage lee storage.objects con el rol y el token de quien llama. Bajar un archivo necesita select.
-- Sin políticas de insert, update ni delete para este bucket, nadie de la API puede escribirlo
do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects' and policyname = 'lesson_files_select'
  ) then
    create policy lesson_files_select on storage.objects for select to authenticated
      using (bucket_id = 'lesson-files' and public.can_read_lesson_file(name));
  end if;
end $$;

-- ===================================================================== Materiales de una clase
-- Devuelve jsonb. Sin acceso trae solo la razón (device o no_access) y ninguna ruta. no_access sirve igual
-- para una clase que no existe, para no dejar adivinar ids. Quien administra la clase (instructor dueño y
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
  select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'kind', a.kind, 'part', a.part, 'title', a.title,
      'path', a.storage_path) order by a.part, a.kind, a.id), '[]'::jsonb)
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

-- ===================================================================== Permisos de las funciones
-- Supabase da execute a todos al crear una función. Aquí se cierra y se abre solo a quien toca
revoke all on function public.can_read_lesson_file(text) from public, anon, authenticated, service_role;
grant execute on function public.can_read_lesson_file(text) to authenticated;
revoke all on function public.lesson_materials(uuid) from public, anon, authenticated, service_role;
grant execute on function public.lesson_materials(uuid) to authenticated;
revoke all on function public.my_course_lessons() from public, anon, authenticated, service_role;
grant execute on function public.my_course_lessons() to authenticated;
