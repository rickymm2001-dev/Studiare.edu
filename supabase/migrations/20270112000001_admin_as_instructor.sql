-- Un administrador también puede ser instructor (lo pidió Ricardo el 15 de diciembre de 2026). Cada cuenta sigue con un
-- solo rol. Quien es administrador o dueño de la plataforma ya puede ser el instructor de un curso, tener su ficha y
-- crear cursos a su nombre, sin dejar de administrar. Solo redefine funciones con la misma firma. No crea tablas, no borra
-- nada y no cambia el rol de nadie
--
-- Cada función parte de su última versión y solo cambia qué roles acepta
--   user_roles_instructor_owner_guard, admin_list_instructors, admin_assign_subject_instructor  20261219000001
--   instr_create_subject    20261224000001
--   admin_set_booking_url   20261227000001
--   admin_list_people       20270110000002
--   instructor_file_gate, instructor_photo_admin_ok, admin_people_counts  20270110000003

-- Los roles que pueden ser dueños de un curso, en un solo lugar
create or replace function public.can_be_instructor(p_user uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1 from public.user_roles r
    where r.user_id = p_user and r.role::text in ('instructor', 'admin', 'owner'))
$$;
revoke all on function public.can_be_instructor(uuid) from public, anon, authenticated, service_role;

-- ===================================================================== Roles
-- Quien es dueño de un curso no puede quedar con un rol que no puede serlo. Pasar de instructor a administrador sí se
-- puede, y sus cursos siguen a su nombre. El servidor (sin sesión) conserva su paso libre
create or replace function public.user_roles_instructor_owner_guard() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is not null
     and old.role::text in ('instructor', 'admin', 'owner')
     and new.role::text not in ('instructor', 'admin', 'owner')
     and exists (select 1 from public.subjects s where s.instructor_id = old.user_id) then
    raise exception 'Primero reasigna sus materias' using errcode = '22023';
  end if;
  return new;
end;
$$;

-- ===================================================================== El instructor de un curso
create or replace function public.admin_list_instructors()
returns table (user_id uuid, alias text, email text, subject_count bigint)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
begin
  perform public.course_admin_gate();
  return query
    select r.user_id, p.alias, u.email::text,
      (select count(*) from public.subjects s where s.instructor_id = r.user_id)
    from public.user_roles r
    left join public.profiles p on p.id = r.user_id
    left join auth.users u on u.id = r.user_id
    where r.role::text in ('instructor', 'admin', 'owner')
    order by p.alias, r.user_id
    limit 200;
end;
$$;

-- Asigna el instructor de una materia, o la deja sin dueño (null) para que la maneje el admin. No toca su estado
create or replace function public.admin_assign_subject_instructor(p_subject uuid, p_instructor uuid)
returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_before uuid;
begin
  perform public.course_admin_gate();
  select s.instructor_id into v_before from public.subjects s where s.id = p_subject for update;
  if not found then
    raise exception 'La materia no existe' using errcode = '22023';
  end if;
  if p_instructor is not null and not public.can_be_instructor(p_instructor) then
    raise exception 'Esa cuenta no es instructor' using errcode = '22023';
  end if;
  update public.subjects set instructor_id = p_instructor where id = p_subject;
end;
$$;

-- Un instructor o un administrador crean cursos a su nombre. Nacen en borrador
create or replace function public.instr_create_subject(p_title text, p_description text default '') returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_id uuid;
begin
  perform public.instr_gate();
  if not public.can_be_instructor(auth.uid()) then
    raise exception 'Pídele al admin que cree la materia y te la asigne' using errcode = '42501', hint = 'not_instructor';
  end if;
  insert into public.subjects (slug, title, description, instructor_id, status, position)
    values (
      public.instr_slug(p_title),
      public.instr_text(p_title, 1, 120, 'invalid_title'),
      public.instr_text(p_description, 0, 4000, 'invalid_text'),
      auth.uid(), 'draft',
      coalesce((select max(s.position) + 1 from public.subjects s where s.instructor_id = auth.uid()), 0))
    returning id into v_id;
  return v_id;
end;
$$;

-- ===================================================================== La ficha del instructor
create or replace function public.admin_set_booking_url(p_instructor uuid, p_url text) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v text := nullif(btrim(coalesce(p_url, '')), '');
begin
  perform public.course_admin_gate();
  if p_instructor is null or not public.can_be_instructor(p_instructor) then
    raise exception 'Esa cuenta no es instructor' using errcode = '22023';
  end if;
  if v is not null and not public.instr_valid_booking_url(v) then
    raise exception 'La dirección debe empezar con https y ser una dirección válida' using errcode = '22023';
  end if;
  insert into public.instructors (user_id, booking_url) values (p_instructor, v)
  on conflict (user_id) do update set booking_url = excluded.booking_url, updated_at = now();
  perform public.log_course_action('booking_url_set', p_instructor, p_instructor::text,
    jsonb_build_object('set', v is not null));
  return v;
end;
$$;

-- La compuerta de la ficha en el panel de administración (hint not_instructor)
create or replace function public.instructor_file_gate(p_user uuid) returns void
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform public.course_admin_gate();
  if not public.can_be_instructor(p_user) then
    perform public.instr_fail('Esa cuenta no es instructor', 'not_instructor');
  end if;
end;
$$;

-- El administrador escribe solo en una ruta abierta, la que dio la base al empezar la foto de un instructor
create or replace function public.instructor_photo_admin_ok(p_name text) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select public.is_admin() and public.is_active_device() and exists (
    select 1 from public.instructor_profiles p
    where p.photo_key::text || '/photo.jpg' = p_name
      and p.photo_path is distinct from p_name
      and public.can_be_instructor(p.user_id))
$$;

-- ===================================================================== Personas
-- El filtro de instructores suma a quien administra y además da cursos o ya tiene su ficha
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
          or (v_filter = 'instructor' and e.role in ('admin', 'owner') and (
            exists (select 1 from public.subjects own where own.instructor_id = e.id)
            or exists (select 1 from public.instructor_profiles ip where ip.user_id = e.id)))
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

-- Los conteos del tablero, con los administradores que dan cursos entre los instructores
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
      where s.status = 'published' and public.can_be_instructor(s.instructor_id)),
    'profiles_to_review', (
      select count(*) from public.instructor_profiles i
      where public.can_be_instructor(i.user_id)
        and (i.bio_state = 'review' or (i.photo_state = 'review' and i.photo_path is not null))));
end;
$$;
