-- Personas de Administración con el estado de cada cuenta y los cursos por su nombre
--
-- Qué hace
--   - admin_list_people_state(p_query, p_role, p_state, p_subject, p_limit, p_offset), nueva. La tabla de Personas con lo que
--     admin_list_people no trae. Da las mismas columnas y en el mismo orden de renglones, y suma
--       state        active, no_password o suspended
--       all_courses  si tiene un acceso vigente a todos los cursos
--       course_list  los cursos que puede ver hoy, hasta 12, con id, slug y title. courses sigue diciendo cuántos son en total
--       teaches      los cursos que imparte, hasta 12, con id, slug, title y status
--       teaches_total  cuántos cursos imparte en total, para decir cuántos más hay
--   - Los filtros de rol, estado y materia se combinan entre sí y con la búsqueda, y total cuenta lo que pasa todos
--
-- Reglas
--   - Solo lectura y solo para el admin o el dueño, con sesión (course_admin_gate, la misma puerta de
--     admin_list_people). El alumno y el instructor reciben 42501 y sin sesión sale 28000. El visitante no la puede ejecutar
--   - suspended es una suspensión sin levantar, la misma regla de account_is_suspended. Gana sobre no_password
--   - no_password es la misma regla de admin_accounts_without_password (20270122000005_opening_tools.sql), una cuenta con
--     correo, sin contraseña y con un acceso de la migración vigente y sin quitar. Sin ese acceso nunca sale no_password,
--     así que quien se registró por su cuenta con Google sale active aunque no tenga contraseña. Una cuenta migrada que
--     entra solo con Google y no ha creado su contraseña sí sale no_password, igual que en aquella lista. Una cuenta que
--     está en aquella lista y además suspendida sale aquí como suspended, por eso los dos totales pueden no ser iguales
--   - active es todo lo demás. No dice que tenga cursos ni que haya entrado hace poco
--   - De la contraseña solo se mira si está vacía. No sale en ninguna columna
--   - Los cursos se cuentan igual que en admin_list_people. Un acceso vigente, aunque sea de una unidad o una clase, y solo
--     lo publicado o escondido. En una cuenta suspendida son los que conserva, aunque hoy no los pueda abrir
--   - p_role acepta all, student, instructor, admin y promoter, con el mismo sentido que p_filter en admin_list_people
--   - p_subject trae a quien puede ver esa materia hoy, a quien la imparte y al admin y al dueño, que ven todas
--   - Un curso eliminado (course_is_removed) no sale en teaches ni cuenta en teaches_total. Quien ya lo tenía lo
--     sigue viendo en course_list
--
-- Fallas. 22023 con el hint invalid_filter, invalid_state o invalid_subject
--
-- admin_list_people, admin_people_counts y admin_accounts_without_password no se tocan, así que una página sin actualizar
-- sigue igual. La página nueva, si esta función no existe, usa admin_list_people y dice cuántos cursos
--
-- Es idempotente. Sin tablas, sin índices y sin tocar datos. La columna encrypted_password de auth.users solo existe en
-- Supabase, y como la función es plpgsql eso se revisa al correrla y no al crearla. Va después de
-- 20270208000001_course_deletion.sql, que trae course_is_removed. Prueba en supabase/tests/people_directory_state_test.sql
--
-- Para deshacerla
--   drop function if exists public.admin_list_people_state(text, text, text, uuid, integer, integer);

create or replace function public.admin_list_people_state(
  p_query text default null,
  p_role text default 'all',
  p_state text default 'all',
  p_subject uuid default null,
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
  state text,
  all_courses boolean,
  course_list jsonb,
  teaches jsonb,
  teaches_total integer,
  total bigint
)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
declare
  v_like text;
  v_role text := coalesce(nullif(btrim(p_role), ''), 'all');
  v_state text := coalesce(nullif(btrim(p_state), ''), 'all');
  v_limit integer := least(greatest(coalesce(p_limit, 25), 1), 100);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  -- Las cuentas que ven o imparten la materia pedida. Solo se llena si se pide una
  v_with uuid[];
begin
  perform public.course_admin_gate();
  if v_role not in ('all', 'student', 'instructor', 'admin', 'promoter') then
    raise exception 'Ese filtro no existe' using errcode = '22023', hint = 'invalid_filter';
  end if;
  if v_state not in ('all', 'active', 'no_password', 'suspended') then
    raise exception 'Ese estado no existe' using errcode = '22023', hint = 'invalid_state';
  end if;
  if p_subject is not null then
    if not exists (select 1 from public.subjects s where s.id = p_subject) then
      raise exception 'Esa materia no existe' using errcode = '22023', hint = 'invalid_subject';
    end if;
    select coalesce(array_agg(w.id), '{}'::uuid[]) into v_with
      from (
        select ag.user_id as id
        from public.access_grants ag
        join public.subjects s on s.id = p_subject and s.status in ('published', 'hidden')
        where ag.revoked_at is null and ag.starts_at <= now() and ag.ends_at > now()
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
        union
        select s.instructor_id from public.subjects s
        where s.id = p_subject and s.instructor_id is not null and not public.course_is_removed(s.id)
      ) w;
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
        p.created_at as created_at,
        case
          when exists (
            select 1 from public.account_suspensions sp where sp.user_id = p.id and sp.lifted_at is null)
            then 'suspended'
          when coalesce(u.email, '') <> '' and coalesce(u.encrypted_password, '') = '' and exists (
            select 1 from public.access_grants mg
            where mg.user_id = p.id and mg.source = 'migration' and mg.revoked_at is null and mg.ends_at > now())
            then 'no_password'
          else 'active'
        end as state
      from public.profiles p
      left join auth.users u on u.id = p.id
      left join public.private_accounts a on a.user_id = p.id
      left join public.user_roles r on r.user_id = p.id
    ), page as (
      select e.*, count(*) over () as total
      from everyone e
      where (
          v_role = 'all'
          or (v_role = 'admin' and e.role in ('admin', 'owner'))
          or (v_role in ('student', 'instructor') and e.role = v_role)
          or (v_role = 'instructor' and e.role in ('admin', 'owner') and (
            exists (select 1 from public.subjects own where own.instructor_id = e.id)
            or exists (select 1 from public.instructor_profiles ip where ip.user_id = e.id)))
          or (v_role = 'promoter' and e.promoter)
        )
        and (v_state = 'all' or e.state = v_state)
        and (p_subject is null or e.role in ('admin', 'owner') or e.id = any (v_with))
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
      seen.n, g.created_at, g.state,
      exists (
        select 1 from public.access_grants ag
        where ag.user_id = g.id and ag.scope = 'all_courses'
          and ag.revoked_at is null and ag.starts_at <= now() and ag.ends_at > now()),
      seen.list, given.list, given.n, g.total
    from page g
    -- Los cursos solo se calculan para la página que se pide. Un agregado sin renglones da una fila, así nadie se pierde
    cross join lateral (
      select
        count(*)::integer as n,
        coalesce(
          jsonb_agg(jsonb_build_object('id', v.id, 'slug', v.slug, 'title', v.title) order by v.rn)
            filter (where v.rn <= 12), '[]'::jsonb) as list
      from (
        select s.id, s.slug, s.title, row_number() over (order by s.position, s.title, s.id) as rn
        from public.subjects s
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
      ) v
    ) seen
    cross join lateral (
      select
        count(*)::integer as n,
        coalesce(
          jsonb_agg(jsonb_build_object('id', v.id, 'slug', v.slug, 'title', v.title, 'status', v.status) order by v.rn)
            filter (where v.rn <= 12), '[]'::jsonb) as list
      from (
        select s.id, s.slug, s.title, s.status, row_number() over (order by s.position, s.title, s.id) as rn
        from public.subjects s
        where s.instructor_id = g.id and not public.course_is_removed(s.id)
      ) v
    ) given
    order by
      case g.role when 'owner' then 0 when 'admin' then 1 when 'physician' then 2 when 'instructor' then 3 else 4 end,
      g.created_at desc, g.id;
end;
$$;

revoke all on function public.admin_list_people_state(text, text, text, uuid, integer, integer)
  from public, anon, authenticated, service_role;
grant execute on function public.admin_list_people_state(text, text, text, uuid, integer, integer) to authenticated;

-- Comprobación. Debe dar true, false y true. La primera también mira que la tabla traiga el total de cursos que imparte
select
  coalesce(pg_get_function_result(
    to_regprocedure('public.admin_list_people_state(text, text, text, uuid, integer, integer)')
  ) like '%teaches_total integer%', false)
    as tabla_con_estado_creada,
  has_function_privilege('anon', 'public.admin_list_people_state(text, text, text, uuid, integer, integer)', 'execute')
    as el_visitante_lee_personas,
  has_function_privilege('authenticated', 'public.admin_list_people_state(text, text, text, uuid, integer, integer)', 'execute')
    as la_sesion_la_puede_llamar;
