-- Perfil público del instructor (etapa 4 del replanteo, docs/REPLANTEO_ESTRUCTURA.md y docs/INSTRUCTORES_RESENAS_COMPRAS.md).
--
-- Qué agrega
--   - instructor_profiles, el perfil que ve el público. Dirección corta única (slug), nombre para mostrar, una línea,
--     semblanza, la foto y si está publicado. Sin permisos ni políticas para la API. Nadie lee ni escribe la tabla
--     directo, ni anon ni una sesión. Todo pasa por funciones security definer con search_path fijo
--   - Lectura pública, la única que ejecuta anon. public_instructors() (la lista de la portada), public_instructor(slug)
--     (el perfil con sus cursos publicados) y public_subject_instructor(materia) (el instructor de la ficha de un
--     curso). Devuelven solo columnas públicas de perfiles publicados. Nunca el correo, el id de la cuenta, la
--     atribución ni nada de dinero. Un perfil publicado deja de verse si su cuenta ya no es instructor, admin ni dueño
--   - Lo del instructor, con instr_gate (sesión, rol instructor o admin y dispositivo activo). my_instructor_profile(),
--     save_my_instructor_profile(...), begin_my_instructor_photo() y set_my_instructor_photo(...)
--   - Lo del admin, con course_admin_gate. admin_list_instructor_profiles() y admin_publish_instructor_profile(...), que
--     deja renglón en la bitácora del panel de cursos (admin_course_actions). Solo un admin publica
--   - El bucket público instructor-photos. Solo JPEG y hasta 400 KB, igual que las fotos de perfil de las cuentas. Va en
--     una carpeta con un número al azar (photo_key), que NO es el id de la cuenta, así la dirección pública de la foto
--     no revela quién es el usuario. Cada instructor escribe solo en su propia ruta <photo_key>/photo.jpg. Nunca una
--     dirección externa, la base solo guarda esa ruta y la comprueba contra el bucket
--
-- Reglas de moderación
--   - Todo perfil nace sin publicar. Si el instructor cambia su dirección, su nombre, su línea, su semblanza o su
--     foto, el perfil vuelve a revisión (published pasa a false) hasta que un admin lo publique otra vez
--   - Cambiar la foto empieza con begin_my_instructor_photo(), que gira photo_key. Así la foto nueva nunca reemplaza
--     en el acto a una foto ya publicada, y la dirección vieja deja de ser la vigente
--   - Una foto de un perfil que se despublica sigue siendo alcanzable por quien guardó su dirección, porque el
--     bucket es público. Es el costo de no firmar direcciones. Está anotado en docs/INSTRUCTORES_RESENAS_COMPRAS.md
--
-- Es idempotente. Se corre después de 20270102000002_course_cart.sql. No edita las migraciones anteriores

-- ===================================================================== Bitácora del admin
-- Se suman los tipos nuevos a los que ya existan en el CHECK, sin reemplazar la lista
do $$
declare
  v_current text[];
  v_all text[];
begin
  select coalesce(array_agg(m[1]), '{}') into v_current
    from pg_constraint c,
         regexp_matches(pg_get_constraintdef(c.oid), '''([^'']+)''::text', 'g') as m
   where c.conrelid = 'public.admin_course_actions'::regclass
     and c.conname = 'admin_course_actions_action_check';
  select array_agg(distinct x order by x) into v_all
    from unnest(v_current || array[
      'access_granted', 'access_revoked', 'product_created', 'product_updated', 'price_added',
      'instructor_role_set', 'subject_instructor_set', 'alert_attended',
      'instructor_profile_published', 'instructor_profile_unpublished'
    ]) as x;
  alter table public.admin_course_actions drop constraint if exists admin_course_actions_action_check;
  execute format(
    'alter table public.admin_course_actions add constraint admin_course_actions_action_check check (action in (%s))',
    (select string_agg(quote_literal(x), ', ') from unnest(v_all) as x)
  );
end $$;

-- ===================================================================== Tabla
create table if not exists public.instructor_profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  slug text not null unique
    check (char_length(slug) between 3 and 60 and slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  display_name text not null check (char_length(display_name) between 2 and 80),
  tagline text not null default '' check (char_length(tagline) <= 140),
  bio text not null default '' check (char_length(bio) <= 2000),
  -- Carpeta de la foto en el bucket. Es un número al azar, nunca el id de la cuenta
  photo_key uuid not null default gen_random_uuid(),
  -- Ruta de la foto en el bucket instructor-photos, o null si no hay. Solo la ruta de su propia carpeta
  photo_path text check (photo_path is null or photo_path = photo_key::text || '/photo.jpg'),
  published boolean not null default false,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint instructor_profiles_published_has_date check (published = (published_at is not null))
);
alter table public.instructor_profiles enable row level security;
revoke all on public.instructor_profiles from public, anon, authenticated, service_role;

-- ===================================================================== Bucket de fotos
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('instructor-photos', 'instructor-photos', true, 400000, array['image/jpeg'])
  on conflict (id) do update
    set public = true, file_size_limit = 400000, allowed_mime_types = array['image/jpeg'];

-- La única ruta donde puede escribir quien llama, o null si todavía no tiene perfil. La usan las políticas de Storage.
-- Con la foto ya marcada (photo_path puesto) también es null, así nadie sobrescribe ni borra una foto que ya pasó o
-- espera revisión. Para cambiarla hay que llamar a begin_my_instructor_photo, que gira la carpeta y despublica
create or replace function public.instructor_photo_target() returns text
language sql stable security definer set search_path = public, pg_temp as $$
  select p.photo_key::text || '/photo.jpg' from public.instructor_profiles p
    where p.user_id = auth.uid() and p.photo_path is null
$$;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects' and policyname = 'instructor_photos_select'
  ) then
    create policy instructor_photos_select on storage.objects for select to authenticated
      using (
        bucket_id = 'instructor-photos'
        and name = (select public.instructor_photo_target())
        and (select public.is_active_device())
      );
  end if;
  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects' and policyname = 'instructor_photos_insert'
  ) then
    create policy instructor_photos_insert on storage.objects for insert to authenticated
      with check (
        bucket_id = 'instructor-photos'
        and name = (select public.instructor_photo_target())
        and (select public.is_active_device())
      );
  end if;
  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects' and policyname = 'instructor_photos_update'
  ) then
    create policy instructor_photos_update on storage.objects for update to authenticated
      using (
        bucket_id = 'instructor-photos'
        and name = (select public.instructor_photo_target())
        and (select public.is_active_device())
      )
      with check (
        bucket_id = 'instructor-photos'
        and name = (select public.instructor_photo_target())
        and (select public.is_active_device())
      );
  end if;
  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects' and policyname = 'instructor_photos_delete'
  ) then
    create policy instructor_photos_delete on storage.objects for delete to authenticated
      using (
        bucket_id = 'instructor-photos'
        and name = (select public.instructor_photo_target())
        and (select public.is_active_device())
      );
  end if;
end $$;

-- ===================================================================== Lectura pública
-- Los perfiles publicados, por nombre. Hasta 48. Sin sesión también
create or replace function public.public_instructors()
returns table (slug text, display_name text, tagline text, photo_path text)
language sql stable security definer set search_path = public, pg_temp as $$
  select i.slug, i.display_name, i.tagline, i.photo_path
  from public.instructor_profiles i
  where i.published
    and exists (
      select 1 from public.user_roles ur
      where ur.user_id = i.user_id and ur.role::text in ('instructor', 'admin', 'owner'))
  order by i.display_name, i.slug
  limit 48
$$;

-- Un perfil publicado con sus cursos publicados (un curso es un bloque de una materia). Sin perfil o sin publicar
-- devuelve null. Sin sesión también. Solo texto de vitrina, ningún id
create or replace function public.public_instructor(p_slug text) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'slug', i.slug,
    'display_name', i.display_name,
    'tagline', i.tagline,
    'bio', i.bio,
    'photo_path', i.photo_path,
    'courses', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'subject_slug', s.slug, 'subject_title', s.title, 'block_slug', b.slug, 'block_title', b.title)
        order by s.position, s.id, b.position, b.id)
      from public.subjects s
      join public.blocks b on b.subject_id = s.id
      where s.instructor_id = i.user_id and s.status = 'published' and b.status = 'published'
    ), '[]'::jsonb))
  from public.instructor_profiles i
  where i.slug = lower(btrim(coalesce(p_slug, '')))
    and i.published
    and exists (
      select 1 from public.user_roles ur
      where ur.user_id = i.user_id and ur.role::text in ('instructor', 'admin', 'owner'))
$$;

-- El instructor de una materia publicada, si su perfil está publicado. Para la pestaña Instructor de la ficha
create or replace function public.public_subject_instructor(p_subject uuid)
returns table (slug text, display_name text, tagline text, photo_path text)
language sql stable security definer set search_path = public, pg_temp as $$
  select i.slug, i.display_name, i.tagline, i.photo_path
  from public.subjects s
  join public.instructor_profiles i on i.user_id = s.instructor_id
  where s.id = p_subject
    and s.status = 'published'
    and i.published
    and exists (
      select 1 from public.user_roles ur
      where ur.user_id = i.user_id and ur.role::text in ('instructor', 'admin', 'owner'))
  limit 1
$$;

-- ===================================================================== El perfil propio
-- Su perfil, un renglón, o ninguno si todavía no lo arma. photo_target es la ruta donde sube su foto
create or replace function public.my_instructor_profile()
returns table (
  slug text, display_name text, tagline text, bio text, photo_target text, photo_path text, published boolean,
  updated_at timestamptz
)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
begin
  perform public.instr_gate();
  return query
    select i.slug, i.display_name, i.tagline, i.bio, i.photo_key::text || '/photo.jpg', i.photo_path, i.published,
      i.updated_at
    from public.instructor_profiles i
    where i.user_id = auth.uid();
end;
$$;

-- Crea o edita su perfil. La dirección es de minúsculas, números y guiones, de 3 a 60. Un cambio de texto o de
-- dirección en un perfil publicado lo manda a revisión. Devuelve si sigue publicado. Hints de error, invalid_slug,
-- slug_taken, invalid_name, invalid_tagline e invalid_bio
create or replace function public.save_my_instructor_profile(
  p_slug text, p_display_name text, p_tagline text, p_bio text
) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user uuid;
  v_slug text := lower(btrim(coalesce(p_slug, '')));
  v_name text;
  v_tagline text;
  v_bio text;
  r public.instructor_profiles%rowtype;
  v_changed boolean;
  v_published boolean;
begin
  perform public.instr_gate();
  v_user := auth.uid();
  if char_length(v_slug) < 3 or char_length(v_slug) > 60 or v_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' then
    perform public.instr_fail('La dirección debe tener de 3 a 60 letras minúsculas, números o guiones', 'invalid_slug');
  end if;
  v_name := public.instr_text(p_display_name, 2, 80, 'invalid_name');
  if position('@' in v_name) > 0 then
    perform public.instr_fail('El nombre no puede llevar una arroba', 'invalid_name');
  end if;
  v_tagline := public.instr_text(p_tagline, 0, 140, 'invalid_tagline');
  v_bio := public.instr_text(p_bio, 0, 2000, 'invalid_bio');

  select * into r from public.instructor_profiles where user_id = v_user for update;
  if not found then
    begin
      insert into public.instructor_profiles (user_id, slug, display_name, tagline, bio)
        values (v_user, v_slug, v_name, v_tagline, v_bio);
    exception when unique_violation then
      perform public.instr_fail('Esa dirección ya la usa otro perfil', 'slug_taken');
    end;
    return false;
  end if;

  v_changed := r.slug is distinct from v_slug or r.display_name is distinct from v_name
    or r.tagline is distinct from v_tagline or r.bio is distinct from v_bio;
  v_published := r.published and not v_changed;
  begin
    update public.instructor_profiles
      set slug = v_slug, display_name = v_name, tagline = v_tagline, bio = v_bio,
          published = v_published,
          published_at = case when v_published then r.published_at else null end,
          updated_at = case when v_changed then now() else r.updated_at end
      where user_id = v_user;
  exception when unique_violation then
    perform public.instr_fail('Esa dirección ya la usa otro perfil', 'slug_taken');
  end;
  return v_published;
end;
$$;

-- Primer paso para cambiar la foto. Gira la carpeta de la foto, quita la foto vigente y manda el perfil a revisión.
-- Devuelve la ruta donde subir la nueva, <carpeta>/photo.jpg. Pide que el perfil exista (hint no_profile)
create or replace function public.begin_my_instructor_photo() returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_key uuid := gen_random_uuid();
  v_found uuid;
begin
  perform public.instr_gate();
  update public.instructor_profiles
    set photo_key = v_key, photo_path = null, published = false, published_at = null, updated_at = now()
    where user_id = auth.uid()
    returning user_id into v_found;
  if v_found is null then
    perform public.instr_fail('Primero guarda los datos de tu perfil', 'no_profile');
  end if;
  return v_key::text || '/photo.jpg';
end;
$$;

-- Segundo paso. Con true marca la foto como puesta, si el archivo ya está en el bucket (hint photo_missing), y manda
-- el perfil a revisión. Con false quita la foto. Devuelve si el perfil sigue publicado
create or replace function public.set_my_instructor_photo(p_present boolean) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  r public.instructor_profiles%rowtype;
begin
  perform public.instr_gate();
  select * into r from public.instructor_profiles where user_id = auth.uid() for update;
  if not found then
    perform public.instr_fail('Primero guarda los datos de tu perfil', 'no_profile');
  end if;
  if coalesce(p_present, false) then
    if not exists (
      select 1 from storage.objects o
      where o.bucket_id = 'instructor-photos' and o.name = r.photo_key::text || '/photo.jpg'
    ) then
      perform public.instr_fail('La foto todavía no se subió', 'photo_missing');
    end if;
    update public.instructor_profiles
      set photo_path = r.photo_key::text || '/photo.jpg', published = false, published_at = null, updated_at = now()
      where user_id = r.user_id;
    return false;
  end if;
  update public.instructor_profiles set photo_path = null, updated_at = now() where user_id = r.user_id;
  return r.published;
end;
$$;

-- ===================================================================== Lo del admin
-- Todos los perfiles, los que esperan revisión primero. Con el texto completo para revisarlo antes de publicar
create or replace function public.admin_list_instructor_profiles()
returns table (
  user_id uuid, slug text, display_name text, tagline text, bio text, photo_path text, published boolean,
  published_at timestamptz, updated_at timestamptz
)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
begin
  perform public.course_admin_gate();
  return query
    select i.user_id, i.slug, i.display_name, i.tagline, i.bio, i.photo_path, i.published, i.published_at, i.updated_at
    from public.instructor_profiles i
    order by i.published, i.updated_at desc, i.user_id
    limit 200;
end;
$$;

-- Publica o despublica un perfil. Devuelve si cambió algo, y solo entonces deja su renglón en la bitácora. Para
-- publicar la cuenta debe seguir siendo instructor, admin o dueño. Hints no_profile y not_instructor
create or replace function public.admin_publish_instructor_profile(p_user uuid, p_publish boolean) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  r public.instructor_profiles%rowtype;
  v_publish boolean := coalesce(p_publish, false);
begin
  perform public.course_admin_gate();
  select * into r from public.instructor_profiles where user_id = p_user for update;
  if not found then
    perform public.instr_fail('Ese perfil no existe', 'no_profile');
  end if;
  if v_publish and not exists (
    select 1 from public.user_roles ur
    where ur.user_id = p_user and ur.role::text in ('instructor', 'admin', 'owner')
  ) then
    perform public.instr_fail('Esa cuenta ya no es instructor', 'not_instructor');
  end if;
  if r.published = v_publish then
    return false;
  end if;
  update public.instructor_profiles
    set published = v_publish, published_at = case when v_publish then now() else null end, updated_at = now()
    where user_id = p_user;
  perform public.log_course_action(
    case when v_publish then 'instructor_profile_published' else 'instructor_profile_unpublished' end,
    p_user, p_user::text, jsonb_build_object('slug', r.slug));
  return true;
end;
$$;

-- ===================================================================== Permisos de las funciones
-- Interna de las políticas de Storage. La ejecuta quien sube su foto, y nadie más
revoke all on function public.instructor_photo_target() from public, anon, authenticated, service_role;
grant execute on function public.instructor_photo_target() to authenticated;
-- Lectura pública. La única que ejecuta anon
revoke all on function public.public_instructors() from public, anon, authenticated, service_role;
grant execute on function public.public_instructors() to anon, authenticated;
revoke all on function public.public_instructor(text) from public, anon, authenticated, service_role;
grant execute on function public.public_instructor(text) to anon, authenticated;
revoke all on function public.public_subject_instructor(uuid) from public, anon, authenticated, service_role;
grant execute on function public.public_subject_instructor(uuid) to anon, authenticated;
-- Del instructor y del admin, con su sesión. Cada una pide su compuerta por dentro
revoke all on function public.my_instructor_profile() from public, anon, authenticated, service_role;
grant execute on function public.my_instructor_profile() to authenticated;
revoke all on function public.save_my_instructor_profile(text, text, text, text)
  from public, anon, authenticated, service_role;
grant execute on function public.save_my_instructor_profile(text, text, text, text) to authenticated;
revoke all on function public.begin_my_instructor_photo() from public, anon, authenticated, service_role;
grant execute on function public.begin_my_instructor_photo() to authenticated;
revoke all on function public.set_my_instructor_photo(boolean) from public, anon, authenticated, service_role;
grant execute on function public.set_my_instructor_photo(boolean) to authenticated;
revoke all on function public.admin_list_instructor_profiles() from public, anon, authenticated, service_role;
grant execute on function public.admin_list_instructor_profiles() to authenticated;
revoke all on function public.admin_publish_instructor_profile(uuid, boolean)
  from public, anon, authenticated, service_role;
grant execute on function public.admin_publish_instructor_profile(uuid, boolean) to authenticated;
