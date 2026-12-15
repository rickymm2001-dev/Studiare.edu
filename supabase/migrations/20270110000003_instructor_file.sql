-- Ficha del instructor. Datos nuevos, revisión por partes, lo que el administrador escribe y la solicitud de una semblanza
-- o una foto nueva (rediseño del panel Personas, 2026-12). Sobre 20270103000005_instructor_profiles.sql, sin editarla.
--
-- Qué agrega
--   - instructor_profiles gana disciplina, cédula profesional, universidad y fecha de nacimiento, todas opcionales. La
--     fecha de nacimiento solo sale en my_instructor_file (el propio instructor) y en admin_instructor_file. Ninguna
--     lectura pública la trae, ni la edad
--   - Revisión por partes. La semblanza (nombre, dirección, línea, semblanza, disciplina, cédula y universidad) y la foto
--     tienen cada una su estado, review, approved u hidden
--   - Una copia de lo último autorizado (approved_*). La página pública solo lee esa copia. Así, cuando el instructor
--     cambia algo, esa parte espera revisión y la página sigue con la versión autorizada. Ocultar una parte borra su copia,
--     y lo oculto no vuelve hasta que el administrador lo autoriza
--   - Cambiar el perfil ya no lo despublica. Publicar muestra solo las partes autorizadas. Si nunca se ha autorizado
--     nada, publicar toma el nombre y la dirección vigentes, que la página necesita, y nada más
--   - instructor_profile_requests, lo que el administrador le pidió al instructor. Va aparte porque se le puede pedir a
--     quien todavía no arma su perfil. Se cierra sola cuando guarda esa parte
--   - El correo instructor_profile_request. Solo se encola con el envío de correos encendido y lleva solo qué parte es
--   - Lo que escribe un administrador queda autorizado, también cuando edita su propio perfil desde el panel del instructor
--   - La foto del administrador va a la misma ruta al azar, que da la base, con sus propias políticas de Storage
--   - admin_people_counts cuenta los perfiles con algo por revisar
--
-- Lo que ya estaba publicado al correr esta migración queda autorizado tal como se veía. Lo que esperaba revisión sigue
-- esperando.
--
-- my_instructor_profile() y save_my_instructor_profile(4 textos) se quedan con su firma, para la versión de la app que
-- todavía las usa. La nueva usa my_instructor_file() y save_my_instructor_file(...)
--
-- Es idempotente. Se corre después de 20270110000002_people_directory.sql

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
      'instructor_profile_saved', 'instructor_photo_saved', 'instructor_photo_removed',
      'instructor_part_approved', 'instructor_part_hidden', 'instructor_part_requested'
    ]) as x;
  alter table public.admin_course_actions drop constraint if exists admin_course_actions_action_check;
  execute format(
    'alter table public.admin_course_actions add constraint admin_course_actions_action_check check (action in (%s))',
    (select string_agg(quote_literal(x), ', ') from unnest(v_all) as x)
  );
end $$;

-- ===================================================================== Columnas nuevas
alter table public.instructor_profiles add column if not exists discipline text
  check (char_length(discipline) between 2 and 80);
alter table public.instructor_profiles add column if not exists license text check (license ~ '^[0-9]{5,10}$');
alter table public.instructor_profiles add column if not exists university text
  check (char_length(university) between 2 and 120);
alter table public.instructor_profiles add column if not exists birth_date date check (birth_date >= date '1920-01-01');
alter table public.instructor_profiles add column if not exists bio_state text not null default 'review'
  check (bio_state in ('review', 'approved', 'hidden'));
alter table public.instructor_profiles add column if not exists photo_state text not null default 'review'
  check (photo_state in ('review', 'approved', 'hidden'));
-- Lo último autorizado, que es lo único que lee el público. approved_text trae tagline, bio, discipline, license y
-- university, y es null si la semblanza nunca se autorizó o está oculta
alter table public.instructor_profiles add column if not exists approved_slug text
  check (char_length(approved_slug) between 3 and 60 and approved_slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$');
alter table public.instructor_profiles add column if not exists approved_name text
  check (char_length(approved_name) between 2 and 80);
alter table public.instructor_profiles add column if not exists approved_text jsonb
  check (jsonb_typeof(approved_text) = 'object');
alter table public.instructor_profiles add column if not exists approved_photo_path text
  check (approved_photo_path ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/photo\.jpg$');
create unique index if not exists instructor_profiles_approved_slug
  on public.instructor_profiles (approved_slug) where approved_slug is not null;

comment on column public.instructor_profiles.birth_date is
  'Fecha de nacimiento, opcional. Solo la ven el propio instructor y el administrador. Ninguna lectura pública la trae';

-- La foto vigente ya no tiene que ser la de photo_key. Empezar un cambio gira la carpeta y la vigente se queda hasta que
-- la nueva llega, así una subida a medias no deja el perfil sin foto
do $$
declare
  r record;
begin
  for r in
    select conname from pg_constraint
    where conrelid = 'public.instructor_profiles'::regclass and contype = 'c'
      and pg_get_constraintdef(oid) ~ 'photo_key'
  loop
    execute format('alter table public.instructor_profiles drop constraint %I', r.conname);
  end loop;
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.instructor_profiles'::regclass and conname = 'instructor_profiles_photo_path_shape'
  ) then
    alter table public.instructor_profiles add constraint instructor_profiles_photo_path_shape
      check (photo_path ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/photo\.jpg$');
  end if;
end $$;

-- Lo publicado hoy queda autorizado tal como se ve. Después de esta migración un perfil publicado siempre tiene nombre y
-- dirección autorizados, así que repetirla no vuelve a tocar a nadie
update public.instructor_profiles
  set approved_slug = slug, approved_name = display_name, bio_state = 'approved',
      approved_text = jsonb_build_object('tagline', tagline, 'bio', bio, 'discipline', discipline,
        'license', license, 'university', university),
      photo_state = case when photo_path is null then photo_state else 'approved' end,
      approved_photo_path = photo_path
  where published and approved_slug is null;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.instructor_profiles'::regclass and conname = 'instructor_profiles_published_has_name'
  ) then
    alter table public.instructor_profiles add constraint instructor_profiles_published_has_name
      check (not published or (approved_slug is not null and approved_name is not null));
  end if;
end $$;

-- ===================================================================== Lo que se le pidió al instructor
create table if not exists public.instructor_profile_requests (
  user_id uuid primary key references auth.users (id) on delete cascade,
  bio_requested_at timestamptz,
  photo_requested_at timestamptz
);
alter table public.instructor_profile_requests enable row level security;
revoke all on public.instructor_profile_requests from public, anon, authenticated, service_role;

-- ===================================================================== El correo de la solicitud
insert into public.email_kinds (kind, description) values
  ('instructor_profile_request', 'Pide al instructor que actualice su semblanza o su foto')
  on conflict (kind) do nothing;

-- ===================================================================== Ayudas internas
-- Un texto corto opcional de la ficha. Vacío es null. Sin arroba, sin signos de código y sin saltos de línea
create or replace function public.instructor_file_line(p_text text, p_min integer, p_max integer, p_hint text) returns text
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v text := btrim(coalesce(p_text, ''));
begin
  if v = '' then
    return null;
  end if;
  v := public.instr_text(v, p_min, p_max, p_hint);
  if v ~ '[@<>[:cntrl:]]' then
    perform public.instr_fail('El texto lleva un signo que no se permite', p_hint);
  end if;
  return v;
end;
$$;

-- Una dirección libre a partir del nombre, para cuando el perfil lo crea el administrador
create or replace function public.instructor_file_slug(p_name text) returns text
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_base text := trim(both '-' from left(trim(both '-' from regexp_replace(
    translate(lower(coalesce(p_name, '')), 'áéíóúüñ', 'aeiouun'), '[^a-z0-9]+', '-', 'g')), 50));
  v_slug text;
begin
  if char_length(v_base) < 3 then
    v_base := trim(both '-' from 'instructor-' || v_base);
  end if;
  v_slug := v_base;
  while exists (select 1 from public.instructor_profiles where slug = v_slug or approved_slug = v_slug) loop
    v_slug := v_base || '-' || substr(md5(random()::text || clock_timestamp()::text), 1, 6);
  end loop;
  return v_slug;
end;
$$;

-- Pasa la semblanza vigente a lo autorizado
create or replace function public.instructor_file_approve_bio(p_user uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  update public.instructor_profiles
    set bio_state = 'approved', approved_slug = slug, approved_name = display_name,
        approved_text = jsonb_build_object('tagline', tagline, 'bio', bio, 'discipline', discipline,
          'license', license, 'university', university),
        updated_at = now()
    where user_id = p_user;
exception when unique_violation then
  perform public.instr_fail('Esa dirección ya la usa otro perfil', 'slug_taken');
end;
$$;

-- Crea o cambia los datos de una ficha, para el instructor y para el administrador. Con p_slug null conserva la dirección
-- o arma una con el nombre. p_approve dice que escribe un administrador, y entonces queda autorizado. Lo que cambia el
-- instructor vuelve a revisión y no toca lo autorizado. La fecha de nacimiento no es pública, así que cambiarla no manda a
-- revisión. Devuelve cómo quedó la semblanza. Hints invalid_slug, slug_taken, invalid_name, invalid_tagline, invalid_bio,
-- invalid_discipline, invalid_license, invalid_university e invalid_birth_date
create or replace function public.instructor_file_write(
  p_user uuid, p_slug text, p_display_name text, p_tagline text, p_bio text, p_discipline text, p_license text,
  p_university text, p_birth_date date, p_approve boolean
) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_slug text := nullif(lower(btrim(coalesce(p_slug, ''))), '');
  v_name text;
  v_tagline text;
  v_bio text;
  v_discipline text;
  v_license text := nullif(regexp_replace(coalesce(p_license, ''), '[\s.-]', '', 'g'), '');
  v_university text;
  r public.instructor_profiles%rowtype;
  v_new boolean;
  v_changed boolean;
  v_state text;
begin
  v_name := public.instr_text(p_display_name, 2, 80, 'invalid_name');
  if position('@' in v_name) > 0 then
    perform public.instr_fail('El nombre no puede llevar una arroba', 'invalid_name');
  end if;
  v_tagline := public.instr_text(p_tagline, 0, 140, 'invalid_tagline');
  v_bio := public.instr_text(p_bio, 0, 2000, 'invalid_bio');
  v_discipline := public.instructor_file_line(p_discipline, 2, 80, 'invalid_discipline');
  v_university := public.instructor_file_line(p_university, 2, 120, 'invalid_university');
  if v_license is not null and v_license !~ '^[0-9]{5,10}$' then
    perform public.instr_fail('La cédula lleva de 5 a 10 números', 'invalid_license');
  end if;
  if p_birth_date is not null
     and (p_birth_date < date '1920-01-01' or p_birth_date > (current_date - interval '18 years')::date) then
    perform public.instr_fail('La fecha de nacimiento no es válida', 'invalid_birth_date');
  end if;

  select * into r from public.instructor_profiles where user_id = p_user for update;
  v_new := not found;
  if v_slug is null then
    v_slug := case when v_new then public.instructor_file_slug(v_name) else r.slug end;
  end if;
  if char_length(v_slug) < 3 or char_length(v_slug) > 60 or v_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' then
    perform public.instr_fail('La dirección debe tener de 3 a 60 letras minúsculas, números o guiones', 'invalid_slug');
  end if;
  -- Tampoco la dirección con la que todavía se ve otro perfil que espera revisión de la nueva
  if exists (select 1 from public.instructor_profiles where approved_slug = v_slug and user_id <> p_user) then
    perform public.instr_fail('Esa dirección ya la usa otro perfil', 'slug_taken');
  end if;

  v_changed := v_new or r.slug is distinct from v_slug or r.display_name is distinct from v_name
    or r.tagline is distinct from v_tagline or r.bio is distinct from v_bio
    or r.discipline is distinct from v_discipline or r.license is distinct from v_license
    or r.university is distinct from v_university;
  begin
    if v_new then
      insert into public.instructor_profiles
        (user_id, slug, display_name, tagline, bio, discipline, license, university, birth_date)
        values (p_user, v_slug, v_name, v_tagline, v_bio, v_discipline, v_license, v_university, p_birth_date);
      v_state := 'review';
    else
      v_state := case when v_changed then 'review' else r.bio_state end;
      update public.instructor_profiles
        set slug = v_slug, display_name = v_name, tagline = v_tagline, bio = v_bio, discipline = v_discipline,
            license = v_license, university = v_university, birth_date = p_birth_date, bio_state = v_state,
            updated_at = case when v_changed or r.birth_date is distinct from p_birth_date then now() else r.updated_at end
        where user_id = p_user;
    end if;
  exception when unique_violation then
    perform public.instr_fail('Esa dirección ya la usa otro perfil', 'slug_taken');
  end;
  -- Lo que el administrador tenía oculto y no cambió sigue oculto
  if coalesce(p_approve, false) and v_state = 'review' then
    perform public.instructor_file_approve_bio(p_user);
    v_state := 'approved';
  end if;
  update public.instructor_profile_requests set bio_requested_at = null where user_id = p_user;
  return v_state;
end;
$$;

-- Primer paso de una foto. Gira la carpeta y devuelve la ruta donde subirla. La foto vigente no se toca
create or replace function public.instructor_photo_start(p_user uuid) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_key uuid := gen_random_uuid();
  v_found uuid;
begin
  update public.instructor_profiles set photo_key = v_key where user_id = p_user returning user_id into v_found;
  if v_found is null then
    perform public.instr_fail('Primero guarda los datos del perfil', 'no_profile');
  end if;
  return v_key::text || '/photo.jpg';
end;
$$;

-- Segundo paso. Con true pone la foto que ya está en el bucket, y con false la quita, también de la página. Devuelve cómo
-- quedó la foto. Hints no_profile y photo_missing
create or replace function public.instructor_photo_finish(p_user uuid, p_present boolean, p_approve boolean) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  r public.instructor_profiles%rowtype;
  v_path text;
  v_state text;
begin
  select * into r from public.instructor_profiles where user_id = p_user for update;
  if not found then
    perform public.instr_fail('Primero guarda los datos del perfil', 'no_profile');
  end if;
  if not coalesce(p_present, false) then
    update public.instructor_profiles
      set photo_path = null, photo_state = 'review', approved_photo_path = null, updated_at = now()
      where user_id = p_user;
    return 'review';
  end if;
  v_path := r.photo_key::text || '/photo.jpg';
  if not exists (select 1 from storage.objects o where o.bucket_id = 'instructor-photos' and o.name = v_path) then
    perform public.instr_fail('La foto todavía no se subió', 'photo_missing');
  end if;
  if r.photo_path is not distinct from v_path then
    return r.photo_state;
  end if;
  v_state := case when coalesce(p_approve, false) then 'approved' else 'review' end;
  update public.instructor_profiles
    set photo_path = v_path, photo_state = v_state,
        approved_photo_path = case when coalesce(p_approve, false) then v_path else r.approved_photo_path end,
        updated_at = now()
    where user_id = p_user;
  update public.instructor_profile_requests set photo_requested_at = null where user_id = p_user;
  return v_state;
end;
$$;

-- La ficha de una cuenta con todo, para el propio instructor y para el administrador. Sin perfil y sin nada pedido es
-- null. Sin perfil pero con algo pedido sale con slug null y el alias como nombre
create or replace function public.instructor_file_json(p_user uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'user_id', pr.id,
    'slug', i.slug,
    'display_name', coalesce(i.display_name, pr.alias, ''),
    'tagline', coalesce(i.tagline, ''),
    'bio', coalesce(i.bio, ''),
    'photo_path', i.photo_path,
    'discipline', i.discipline,
    'license', i.license,
    'university', i.university,
    'birth_date', i.birth_date,
    'courses', coalesce((
      select jsonb_agg(s.title order by s.position, s.id) from public.subjects s
      where s.instructor_id = pr.id and s.status = 'published'), '[]'::jsonb),
    'member_since', pr.created_at,
    'bio_state', coalesce(i.bio_state, 'review'),
    'photo_state', coalesce(i.photo_state, 'review'),
    'bio_requested_at', q.bio_requested_at,
    'photo_requested_at', q.photo_requested_at,
    'published', coalesce(i.published, false))
  from public.profiles pr
  left join public.instructor_profiles i on i.user_id = pr.id
  left join public.instructor_profile_requests q on q.user_id = pr.id
  where pr.id = p_user
    and (i.user_id is not null or q.bio_requested_at is not null or q.photo_requested_at is not null)
$$;

-- La compuerta de la ficha en el panel de administración. Solo cuentas con rol de instructor (hint not_instructor)
create or replace function public.instructor_file_gate(p_user uuid) returns void
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform public.course_admin_gate();
  if not exists (select 1 from public.user_roles ur where ur.user_id = p_user and ur.role::text = 'instructor') then
    perform public.instr_fail('Esa cuenta no es instructor', 'not_instructor');
  end if;
end;
$$;

-- ===================================================================== Storage
-- La ruta donde puede escribir el instructor. Con la foto ya puesta es null, así nadie sobrescribe una foto que ya pasó o
-- espera revisión. Para cambiarla hay que empezar otra, que gira la carpeta
create or replace function public.instructor_photo_target() returns text
language sql stable security definer set search_path = public, pg_temp as $$
  select p.photo_key::text || '/photo.jpg' from public.instructor_profiles p
    where p.user_id = auth.uid() and p.photo_path is distinct from p.photo_key::text || '/photo.jpg'
$$;

-- El administrador escribe solo en una ruta abierta, la que dio la base al empezar la foto de un instructor
create or replace function public.instructor_photo_admin_ok(p_name text) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select public.is_admin() and public.is_active_device() and exists (
    select 1 from public.instructor_profiles p
    join public.user_roles ur on ur.user_id = p.user_id
    where p.photo_key::text || '/photo.jpg' = p_name
      and p.photo_path is distinct from p_name
      and ur.role::text = 'instructor')
$$;

do $$
begin
  if not exists (select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects' and policyname = 'instructor_photos_admin_select') then
    create policy instructor_photos_admin_select on storage.objects for select to authenticated
      using (bucket_id = 'instructor-photos' and public.instructor_photo_admin_ok(name));
  end if;
  if not exists (select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects' and policyname = 'instructor_photos_admin_insert') then
    create policy instructor_photos_admin_insert on storage.objects for insert to authenticated
      with check (bucket_id = 'instructor-photos' and public.instructor_photo_admin_ok(name));
  end if;
  if not exists (select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects' and policyname = 'instructor_photos_admin_update') then
    create policy instructor_photos_admin_update on storage.objects for update to authenticated
      using (bucket_id = 'instructor-photos' and public.instructor_photo_admin_ok(name))
      with check (bucket_id = 'instructor-photos' and public.instructor_photo_admin_ok(name));
  end if;
end $$;

-- ===================================================================== Lectura pública
-- Las tres leen solo lo autorizado. Mismas firmas. Nunca la fecha de nacimiento, el correo ni el id
create or replace function public.public_instructors()
returns table (slug text, display_name text, tagline text, photo_path text)
language sql stable security definer set search_path = public, pg_temp as $$
  select i.approved_slug, i.approved_name, coalesce(i.approved_text ->> 'tagline', ''), i.approved_photo_path
  from public.instructor_profiles i
  where i.published
    and exists (
      select 1 from public.user_roles ur
      where ur.user_id = i.user_id and ur.role::text in ('instructor', 'admin', 'owner'))
  order by i.approved_name, i.approved_slug
  limit 48
$$;

create or replace function public.public_instructor(p_slug text) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'slug', i.approved_slug,
    'display_name', i.approved_name,
    'tagline', coalesce(i.approved_text ->> 'tagline', ''),
    'bio', coalesce(i.approved_text ->> 'bio', ''),
    'discipline', i.approved_text ->> 'discipline',
    'license', i.approved_text ->> 'license',
    'university', i.approved_text ->> 'university',
    'photo_path', i.approved_photo_path,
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
  where i.approved_slug = lower(btrim(coalesce(p_slug, '')))
    and i.published
    and exists (
      select 1 from public.user_roles ur
      where ur.user_id = i.user_id and ur.role::text in ('instructor', 'admin', 'owner'))
$$;

create or replace function public.public_subject_instructor(p_subject uuid)
returns table (slug text, display_name text, tagline text, photo_path text)
language sql stable security definer set search_path = public, pg_temp as $$
  select i.approved_slug, i.approved_name, coalesce(i.approved_text ->> 'tagline', ''), i.approved_photo_path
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

-- ===================================================================== Lo del instructor
create or replace function public.my_instructor_file() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform public.instr_gate();
  return public.instructor_file_json(auth.uid());
end;
$$;

-- Crea o cambia su perfil. Devuelve cómo quedó la semblanza, review, approved u hidden
create or replace function public.save_my_instructor_file(
  p_slug text, p_display_name text, p_tagline text, p_bio text, p_discipline text, p_license text, p_university text,
  p_birth_date date
) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.instr_gate();
  if btrim(coalesce(p_slug, '')) = '' then
    perform public.instr_fail('Falta la dirección del perfil', 'invalid_slug');
  end if;
  return public.instructor_file_write(auth.uid(), p_slug, p_display_name, p_tagline, p_bio, p_discipline, p_license,
    p_university, p_birth_date, public.is_admin());
end;
$$;

-- La de la versión anterior de la app. Conserva los datos que esa versión no conoce. Devuelve si lo que acaba de guardar
-- ya se ve en el sitio
create or replace function public.save_my_instructor_profile(
  p_slug text, p_display_name text, p_tagline text, p_bio text
) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  r public.instructor_profiles%rowtype;
  v_state text;
begin
  perform public.instr_gate();
  select * into r from public.instructor_profiles where user_id = auth.uid();
  v_state := public.save_my_instructor_file(p_slug, p_display_name, p_tagline, p_bio, r.discipline, r.license,
    r.university, r.birth_date);
  return coalesce(r.published, false) and v_state = 'approved';
end;
$$;

-- Primer paso para cambiar su foto. Devuelve la ruta donde subirla. La vigente se queda hasta que llega la nueva
create or replace function public.begin_my_instructor_photo() returns text
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.instr_gate();
  return public.instructor_photo_start(auth.uid());
end;
$$;

-- Segundo paso. Con true pone la foto y la manda a revisión. Con false la quita. Devuelve si el perfil está publicado y
-- no tiene una foto esperando revisión
create or replace function public.set_my_instructor_photo(p_present boolean) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.instr_gate();
  perform public.instructor_photo_finish(auth.uid(), p_present, public.is_admin());
  return exists (
    select 1 from public.instructor_profiles i
    where i.user_id = auth.uid() and i.published and (i.photo_path is null or i.photo_state = 'approved'));
end;
$$;

-- ===================================================================== Lo del admin
-- La ficha completa de una cuenta, con su fecha de nacimiento. null si no tiene perfil ni nada pedido
create or replace function public.admin_instructor_file(p_user uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform public.instructor_file_gate(p_user);
  return public.instructor_file_json(p_user);
end;
$$;

-- Crea o cambia la ficha por el instructor. Lo que escribe el administrador queda autorizado. Conserva la dirección, y si
-- el perfil es nuevo arma una con el nombre. La bitácora no repite los datos. Devuelve cómo quedó la semblanza
create or replace function public.admin_save_instructor_file(
  p_user uuid, p_display_name text, p_tagline text, p_bio text, p_discipline text, p_license text, p_university text,
  p_birth_date date
) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_state text;
begin
  perform public.instructor_file_gate(p_user);
  v_state := public.instructor_file_write(p_user, null, p_display_name, p_tagline, p_bio, p_discipline, p_license,
    p_university, p_birth_date, true);
  perform public.log_course_action('instructor_profile_saved', p_user, p_user::text,
    jsonb_build_object('state', v_state));
  return v_state;
end;
$$;

create or replace function public.admin_begin_instructor_photo(p_user uuid) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.instructor_file_gate(p_user);
  return public.instructor_photo_start(p_user);
end;
$$;

-- Pone la foto que el administrador ya subió, que queda autorizada, o la quita con false
create or replace function public.admin_set_instructor_photo(p_user uuid, p_present boolean) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_state text;
begin
  perform public.instructor_file_gate(p_user);
  v_state := public.instructor_photo_finish(p_user, p_present, true);
  perform public.log_course_action(
    case when coalesce(p_present, false) then 'instructor_photo_saved' else 'instructor_photo_removed' end,
    p_user, p_user::text, '{}'::jsonb);
  return v_state;
end;
$$;

-- Autoriza u oculta la semblanza (bio) o la foto (photo). Devuelve si cambió algo, y solo entonces deja su renglón.
-- Autorizar pasa lo vigente a la página. Ocultar lo quita de la página. Hints invalid_part, invalid_state, no_profile y
-- photo_missing
create or replace function public.admin_review_instructor_part(p_user uuid, p_part text, p_state text) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  r public.instructor_profiles%rowtype;
begin
  perform public.instructor_file_gate(p_user);
  if coalesce(p_part, '') not in ('bio', 'photo') then
    perform public.instr_fail('Esa parte del perfil no existe', 'invalid_part');
  end if;
  if coalesce(p_state, '') not in ('approved', 'hidden') then
    perform public.instr_fail('Ese estado no existe', 'invalid_state');
  end if;
  select * into r from public.instructor_profiles where user_id = p_user for update;
  if not found then
    perform public.instr_fail('Ese perfil no existe', 'no_profile');
  end if;
  if (case p_part when 'bio' then r.bio_state else r.photo_state end) = p_state then
    return false;
  end if;
  if p_part = 'bio' and p_state = 'approved' then
    perform public.instructor_file_approve_bio(p_user);
  elsif p_part = 'bio' then
    update public.instructor_profiles set bio_state = 'hidden', approved_text = null, updated_at = now()
      where user_id = p_user;
  elsif r.photo_path is null then
    perform public.instr_fail('Ese perfil no tiene foto', 'photo_missing');
  else
    update public.instructor_profiles
      set photo_state = p_state,
          approved_photo_path = case when p_state = 'approved' then r.photo_path else null end,
          updated_at = now()
      where user_id = p_user;
  end if;
  perform public.log_course_action(
    case when p_state = 'approved' then 'instructor_part_approved' else 'instructor_part_hidden' end,
    p_user, p_user::text, jsonb_build_object('part', p_part));
  return true;
end;
$$;

-- Le pide al instructor una semblanza o una foto nueva. Le sale en su panel, y por correo si el envío está encendido. Un
-- correo por parte y por día. Un fallo del correo no frena la solicitud. Devuelve si el correo se encoló
create or replace function public.admin_request_instructor_part(p_user uuid, p_part text) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_mailed boolean := false;
begin
  perform public.instructor_file_gate(p_user);
  if coalesce(p_part, '') not in ('bio', 'photo') then
    perform public.instr_fail('Esa parte del perfil no existe', 'invalid_part');
  end if;
  insert into public.instructor_profile_requests as q (user_id, bio_requested_at, photo_requested_at)
    values (p_user, case when p_part = 'bio' then now() end, case when p_part = 'photo' then now() end)
    on conflict (user_id) do update
      set bio_requested_at = coalesce(excluded.bio_requested_at, q.bio_requested_at),
          photo_requested_at = coalesce(excluded.photo_requested_at, q.photo_requested_at);
  perform public.log_course_action('instructor_part_requested', p_user, p_user::text,
    jsonb_build_object('part', p_part));
  begin
    if public.email_delivery_on('instructor_profile_request') then
      v_mailed := public.enqueue_email(p_user, null, 'instructor_profile_request',
        'instructor_profile_request:' || p_user::text || ':' || p_part || ':'
          || (now() at time zone 'America/Mexico_City')::date::text,
        jsonb_build_object('part', p_part));
    end if;
  exception when others then
    raise warning 'admin_request_instructor_part: el correo no se encoló (%)', sqlstate;
  end;
  return coalesce(v_mailed, false);
end;
$$;

-- Los que tienen algo por revisar primero. Misma firma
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
    order by (i.bio_state = 'review' or (i.photo_state = 'review' and i.photo_path is not null)) desc,
      i.published, i.updated_at desc, i.user_id
    limit 200;
end;
$$;

-- Publica o despublica un perfil. Se ven solo las partes autorizadas. Si nunca se autorizó la semblanza, publicar toma el
-- nombre y la dirección vigentes y nada más. Devuelve si cambió algo, y solo entonces deja su renglón. Hints no_profile,
-- not_instructor y slug_taken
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
  begin
    update public.instructor_profiles
      set published = v_publish, published_at = case when v_publish then now() else null end, updated_at = now(),
          approved_slug = case when v_publish then coalesce(r.approved_slug, r.slug) else r.approved_slug end,
          approved_name = case when v_publish then coalesce(r.approved_name, r.display_name) else r.approved_name end
      where user_id = p_user;
  exception when unique_violation then
    perform public.instr_fail('Esa dirección ya la usa otro perfil', 'slug_taken');
  end;
  perform public.log_course_action(
    case when v_publish then 'instructor_profile_published' else 'instructor_profile_unpublished' end,
    p_user, p_user::text, jsonb_build_object('slug', r.slug));
  return true;
end;
$$;

-- Los conteos de 20270110000002 con los instructores que tienen una semblanza o una foto por revisar. Sin foto no hay foto
-- que revisar
create or replace function public.admin_people_counts() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform public.course_admin_gate();
  return jsonb_build_object(
    'active_students', (
      select count(distinct g.user_id) from public.access_grants g
      left join public.user_roles r on r.user_id = g.user_id
      where g.revoked_at is null and g.starts_at <= now() and g.ends_at > now()
        and coalesce(r.role, 'student'::public.app_role)::text = 'student'),
    'active_instructors', (
      select count(distinct s.instructor_id) from public.subjects s
      join public.user_roles r on r.user_id = s.instructor_id
      where s.status = 'published' and r.role::text = 'instructor'),
    'profiles_to_review', (
      select count(*) from public.instructor_profiles i
      join public.user_roles r on r.user_id = i.user_id
      where r.role::text = 'instructor'
        and (i.bio_state = 'review' or (i.photo_state = 'review' and i.photo_path is not null))));
end;
$$;

-- ===================================================================== Permisos de las funciones
-- Internas. Nadie de la API
revoke all on function public.instructor_file_line(text, integer, integer, text)
  from public, anon, authenticated, service_role;
revoke all on function public.instructor_file_slug(text) from public, anon, authenticated, service_role;
revoke all on function public.instructor_file_approve_bio(uuid) from public, anon, authenticated, service_role;
revoke all on function public.instructor_file_write(uuid, text, text, text, text, text, text, text, date, boolean)
  from public, anon, authenticated, service_role;
revoke all on function public.instructor_photo_start(uuid) from public, anon, authenticated, service_role;
revoke all on function public.instructor_photo_finish(uuid, boolean, boolean)
  from public, anon, authenticated, service_role;
revoke all on function public.instructor_file_json(uuid) from public, anon, authenticated, service_role;
revoke all on function public.instructor_file_gate(uuid) from public, anon, authenticated, service_role;
-- De las políticas de Storage. Las ejecuta quien sube la foto
revoke all on function public.instructor_photo_target() from public, anon, authenticated, service_role;
grant execute on function public.instructor_photo_target() to authenticated;
revoke all on function public.instructor_photo_admin_ok(text) from public, anon, authenticated, service_role;
grant execute on function public.instructor_photo_admin_ok(text) to authenticated;
-- Lectura pública
revoke all on function public.public_instructors() from public, anon, authenticated, service_role;
grant execute on function public.public_instructors() to anon, authenticated;
revoke all on function public.public_instructor(text) from public, anon, authenticated, service_role;
grant execute on function public.public_instructor(text) to anon, authenticated;
revoke all on function public.public_subject_instructor(uuid) from public, anon, authenticated, service_role;
grant execute on function public.public_subject_instructor(uuid) to anon, authenticated;
-- Del instructor y del admin, con su sesión. Cada una pide su compuerta por dentro
revoke all on function public.my_instructor_file() from public, anon, authenticated, service_role;
grant execute on function public.my_instructor_file() to authenticated;
revoke all on function public.save_my_instructor_file(text, text, text, text, text, text, text, date)
  from public, anon, authenticated, service_role;
grant execute on function public.save_my_instructor_file(text, text, text, text, text, text, text, date)
  to authenticated;
revoke all on function public.save_my_instructor_profile(text, text, text, text)
  from public, anon, authenticated, service_role;
grant execute on function public.save_my_instructor_profile(text, text, text, text) to authenticated;
revoke all on function public.begin_my_instructor_photo() from public, anon, authenticated, service_role;
grant execute on function public.begin_my_instructor_photo() to authenticated;
revoke all on function public.set_my_instructor_photo(boolean) from public, anon, authenticated, service_role;
grant execute on function public.set_my_instructor_photo(boolean) to authenticated;
revoke all on function public.admin_instructor_file(uuid) from public, anon, authenticated, service_role;
grant execute on function public.admin_instructor_file(uuid) to authenticated;
revoke all on function public.admin_save_instructor_file(uuid, text, text, text, text, text, text, date)
  from public, anon, authenticated, service_role;
grant execute on function public.admin_save_instructor_file(uuid, text, text, text, text, text, text, date)
  to authenticated;
revoke all on function public.admin_begin_instructor_photo(uuid) from public, anon, authenticated, service_role;
grant execute on function public.admin_begin_instructor_photo(uuid) to authenticated;
revoke all on function public.admin_set_instructor_photo(uuid, boolean)
  from public, anon, authenticated, service_role;
grant execute on function public.admin_set_instructor_photo(uuid, boolean) to authenticated;
revoke all on function public.admin_review_instructor_part(uuid, text, text)
  from public, anon, authenticated, service_role;
grant execute on function public.admin_review_instructor_part(uuid, text, text) to authenticated;
revoke all on function public.admin_request_instructor_part(uuid, text)
  from public, anon, authenticated, service_role;
grant execute on function public.admin_request_instructor_part(uuid, text) to authenticated;
revoke all on function public.admin_list_instructor_profiles() from public, anon, authenticated, service_role;
grant execute on function public.admin_list_instructor_profiles() to authenticated;
revoke all on function public.admin_publish_instructor_profile(uuid, boolean)
  from public, anon, authenticated, service_role;
grant execute on function public.admin_publish_instructor_profile(uuid, boolean) to authenticated;
revoke all on function public.admin_people_counts() from public, anon, authenticated, service_role;
grant execute on function public.admin_people_counts() to authenticated;
