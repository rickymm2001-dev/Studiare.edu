-- La tabla de personas del administrador, el nombre completo y la universidad de la cuenta, y la baja de un solo
-- dispositivo (rediseño del panel Personas, 2026-12).
--
-- Qué agrega
--   - private_accounts gana full_name y university, opcionales y de hasta 120 letras. Van ahí, con los demás datos
--     opcionales de la cuenta, porque esa fila solo la leen la propia persona y el administrador (accounts_select) y solo
--     la escribe su dueño (accounts_update), se sincroniza con la misma fecha (details_changed_at) y se va en cascada al
--     eliminar la cuenta. El instructor, los demás alumnos y el promotor siguen viendo el alias. No viajan a la IA ni a la
--     analítica
--   - admin_list_people(...), la tabla paginada. Alias, nombre completo, correo, universidad, rol, si es promotor vigente,
--     cuántos cursos puede ver hoy y cuándo creó su cuenta. Busca en el alias, el nombre completo y el correo, sin
--     distinguir acentos ni mayúsculas
--   - admin_people_counts(), los conteos de arriba de la tabla
--   - admin_release_device(p_user, p_device), da de baja un solo dispositivo. La que libera todos
--     (admin_release_device(target), 20261201000001) se queda igual
--   - Borrar mis datos (delete_my_data) vacía también el nombre completo y la universidad. No se redefine la función,
--     porque su versión vigente (v5, 20270103000002) va en el plan b15 y en tres archivos manuales que la herramienta de
--     despliegue exige iguales. Lo hace un disparador sobre el borrado de events, que corre dentro de la misma función y
--     de la misma transacción, y solo cuando ella avisa que está borrando (app.erasing_user)
--
-- Es idempotente. Se corre después de 20270109000001_course_cart_mercadopago.sql y antes de
-- 20270110000003_instructor_file.sql, que redefine admin_people_counts con los perfiles por revisar. No edita las
-- migraciones anteriores

-- ===================================================================== Nombre completo y universidad
alter table public.private_accounts add column if not exists full_name text
  check (char_length(full_name) between 1 and 120 and full_name = btrim(full_name) and full_name !~ '[[:cntrl:]]');
alter table public.private_accounts add column if not exists university text
  check (char_length(university) between 1 and 120 and university = btrim(university) and university !~ '[[:cntrl:]]');

comment on column public.private_accounts.full_name is
  'Nombre completo, opcional. Solo lo ven la propia persona y el administrador. Nunca viaja a la IA ni a la analítica';
comment on column public.private_accounts.university is
  'Universidad o escuela, opcional. Solo la ven la propia persona y el administrador. Nunca viaja a la IA ni a la analítica';

-- ===================================================================== Buscar sin acentos
create or replace function public.people_fold(p_text text) returns text
language sql immutable set search_path = public, pg_temp as $$
  select translate(lower(coalesce(p_text, '')), 'áéíóúüñ', 'aeiouun')
$$;

-- ===================================================================== La tabla de personas
-- Los cursos son las materias distintas que la cuenta puede ver hoy con un acceso vigente, aunque sea de una clase o de
-- un bloque. Solo cuenta lo publicado o escondido, igual que en el acceso. Solo se calculan para la página que se pide
create or replace function public.admin_list_people(
  p_query text default null,
  p_filter text default 'all',
  p_limit integer default 25,
  p_offset integer default 0
) returns table (
  user_id uuid,
  alias text,
  full_name text,
  email text,
  university text,
  role text,
  promoter boolean,
  courses integer,
  created_at timestamptz,
  total bigint
)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
declare
  v_like text;
  v_filter text := coalesce(nullif(btrim(p_filter), ''), 'all');
  v_limit integer := least(greatest(coalesce(p_limit, 25), 1), 100);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
begin
  perform public.course_admin_gate();
  if v_filter not in ('all', 'student', 'instructor', 'admin', 'promoter') then
    raise exception 'Ese filtro no existe' using errcode = '22023', hint = 'invalid_filter';
  end if;
  -- Los comodines del texto buscado se buscan tal cual
  if btrim(coalesce(p_query, '')) <> '' then
    v_like := '%' || replace(replace(replace(public.people_fold(btrim(left(p_query, 200))),
      '\', '\\'), '%', '\%'), '_', '\_') || '%';
  end if;
  return query
    with everyone as (
      select
        p.id as id,
        p.alias as alias,
        a.full_name as full_name,
        a.email as email,
        a.university as university,
        coalesce(r.role, 'student'::public.app_role)::text as role,
        exists (select 1 from public.promoters pr where pr.user_id = p.id and pr.revoked_at is null) as promoter,
        p.created_at as created_at
      from public.profiles p
      left join public.private_accounts a on a.user_id = p.id
      left join public.user_roles r on r.user_id = p.id
    ), page as (
      select e.*, count(*) over () as total
      from everyone e
      where (
          v_filter = 'all'
          or (v_filter = 'admin' and e.role in ('admin', 'owner'))
          or (v_filter in ('student', 'instructor') and e.role = v_filter)
          or (v_filter = 'promoter' and e.promoter)
        )
        and (
          v_like is null
          or public.people_fold(e.alias) like v_like
          or public.people_fold(e.full_name) like v_like
          or public.people_fold(e.email) like v_like
        )
      order by
        case e.role when 'owner' then 0 when 'admin' then 1 when 'physician' then 2 when 'instructor' then 3 else 4 end,
        e.created_at desc, e.id
      limit v_limit offset v_offset
    )
    select
      g.id, g.alias, g.full_name, g.email, g.university, g.role, g.promoter,
      (
        select count(*)::integer from public.subjects s
        where s.status in ('published', 'hidden') and exists (
          select 1 from public.access_grants ag
          where ag.user_id = g.id and ag.revoked_at is null and ag.starts_at <= now() and ag.ends_at > now()
            and (
              ag.scope = 'all_courses'
              or (ag.scope = 'subject' and ag.subject_id = s.id)
              or (ag.scope = 'block' and exists (
                select 1 from public.blocks b
                where b.id = ag.block_id and b.subject_id = s.id and b.status in ('published', 'hidden')))
              or (ag.scope = 'lesson' and exists (
                select 1 from public.lessons l join public.blocks b on b.id = l.block_id
                where l.id = ag.lesson_id and b.subject_id = s.id
                  and l.status in ('published', 'hidden') and b.status in ('published', 'hidden')))
            )
        )
      ),
      g.created_at, g.total
    from page g
    order by
      case g.role when 'owner' then 0 when 'admin' then 1 when 'physician' then 2 when 'instructor' then 3 else 4 end,
      g.created_at desc, g.id;
end;
$$;

-- ===================================================================== Los conteos
-- Alumnos con al menos un acceso vigente e instructores con al menos una materia publicada. Los perfiles por revisar los
-- cuenta 20270110000003_instructor_file.sql, que agrega los estados. Aquí salen en cero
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
    'profiles_to_review', 0);
end;
$$;

-- ===================================================================== Dar de baja un solo dispositivo
-- Igual que la que libera todos, con el mismo candado, la baja firmada (removed_by) y su renglón en device_claims, pero
-- solo con el dispositivo que se pide. Si era el activo, cierra su sesión. Devuelve false si ya estaba de baja o no es de
-- esa cuenta. Como la otra, no deja aviso, porque los avisos son para el administrador y aquí lo hizo él
create or replace function public.admin_release_device(p_user uuid, p_device bigint) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  released public.user_devices%rowtype;
  held public.device_sessions%rowtype;
  was_active boolean := false;
begin
  if auth.uid() is null then
    raise exception 'Hace falta iniciar sesión' using errcode = '28000';
  end if;
  if not public.is_admin() then
    raise exception 'Solo un administrador puede dar de baja un dispositivo' using errcode = '42501';
  end if;
  if p_user is null or not exists (select 1 from auth.users where id = p_user) then
    raise exception 'No existe esa cuenta' using errcode = '22023';
  end if;
  if p_device is null then
    raise exception 'Falta el dispositivo que se da de baja' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('device:' || p_user::text, 0));

  update public.user_devices set removed_at = now(), removed_by = auth.uid()
    where id = p_device and user_id = p_user and removed_at is null
    returning * into released;
  if released.id is null then
    return false;
  end if;

  select * into held from public.device_sessions where user_id = p_user;
  was_active := held.user_id is not null and public.device_hash(held.device_id) = released.device_hash;
  if was_active then
    delete from public.device_sessions where user_id = p_user;
  end if;
  -- El id en claro solo se conoce si era el activo. De los demás la base guarda una huella
  insert into public.device_claims (user_id, device_id, label, claimed_at, kind, actor_id)
    values (p_user, case when was_active then held.device_id else '' end, released.label,
            clock_timestamp(), 'release', auth.uid());
  return true;
end;
$$;

-- ===================================================================== Borrar mis datos quita el nombre y la universidad
-- delete_my_data marca app.erasing_user y borra events, aunque la cuenta no tenga ninguno. Ese borrado, y solo ese, vacía
-- las dos columnas. La fecha de los datos se mueve para que otro dispositivo no los vuelva a subir
create or replace function public.people_clear_names_on_erase() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user text := nullif(current_setting('app.erasing_user', true), '');
begin
  if v_user is not null and v_user = auth.uid()::text then
    update public.private_accounts
      set full_name = null, university = null, details_changed_at = now(), updated_at = now()
      where user_id = auth.uid() and (full_name is not null or university is not null);
  end if;
  return null;
end;
$$;
drop trigger if exists events_erase_clears_names on public.events;
create trigger events_erase_clears_names after delete on public.events
  for each statement execute function public.people_clear_names_on_erase();

-- ===================================================================== Permisos de las funciones
revoke all on function public.people_clear_names_on_erase() from public, anon, authenticated, service_role;
revoke all on function public.people_fold(text) from public, anon, authenticated, service_role;
revoke all on function public.admin_list_people(text, text, integer, integer) from public, anon, authenticated, service_role;
grant execute on function public.admin_list_people(text, text, integer, integer) to authenticated;
revoke all on function public.admin_people_counts() from public, anon, authenticated, service_role;
grant execute on function public.admin_people_counts() to authenticated;
revoke all on function public.admin_release_device(uuid, bigint) from public, anon, authenticated, service_role;
grant execute on function public.admin_release_device(uuid, bigint) to authenticated;
