-- Seguimiento del instructor por WhatsApp y Meet (pedido de Ricardo del 16 de diciembre de 2026)
--
-- Qué agrega
--   - subject_support. Por materia, si el seguimiento está prendido, el WhatsApp de dudas, la ventana de respuesta
--     (4 a 6 horas por omisión), el horario en que se contesta, el porcentaje que abre la sesión semanal de Google Meet (50 por
--     omisión), la sesión de Meet general de la materia y el tope de alumnos por grupo. Se prende materia por materia
--     desde el panel. Al nacer está apagado en todas, así que la migración no cambia lo que ve nadie hasta que el
--     admin lo prende en Bioquímica y en Biología celular
--   - support_coverage_pct. Qué porcentaje de las clases publicadas de una materia cubre el acceso vigente de una
--     cuenta. Todos los cursos o la materia completa es 100. Un bloque cuenta sus clases y una clase cuenta una.
--     La clase de muestra no cuenta si no se compró
--   - Dos niveles. Con cualquier compra vigente de la materia, WhatsApp. Con el porcentaje del Meet o más,
--     WhatsApp más la sesión semanal de Google Meet en grupo
--   - Grupos de estudio. Quien tiene el nivel del Meet arma un grupo con nombre y recibe un código para invitar a sus
--     amigos. Una cuenta está en un solo grupo por materia. Para entrar hace falta también el nivel del Meet. El
--     instructor o el admin le ponen al grupo su enlace y su horario de Meet. Sin enlace propio el grupo usa la sesión
--     general de la materia
--
-- Qué ve cada quien
--   - Sin sesión, public_course_support dice si la materia tiene seguimiento, la ventana de respuesta, el horario y
--     el porcentaje del Meet. Nunca el número ni los enlaces
--   - El alumno, con my_course_support, ve el número de WhatsApp solo si tiene compra vigente de la materia y los
--     enlaces de Meet solo si llega al porcentaje. De sus compañeros de grupo solo ve el alias, y Alumno si el alias
--     trae una arroba
--   - El instructor dueño de la materia y el admin ven y cambian el seguimiento y los grupos de esa materia
--
-- Nada de aquí toca dinero, créditos ni accesos. Ningún precio vive aquí
--
-- Permisos. Cada función quita todo y concede justo al rol que toca. Las tablas no tienen ningún permiso para la API
--
-- Es idempotente. Se corre después de 20270115000001_referral_credits.sql. No edita las migraciones anteriores

-- ===================================================================== Bitácora del admin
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
    from unnest(v_current || array['support_set', 'study_group_live_set']) as x;
  alter table public.admin_course_actions drop constraint if exists admin_course_actions_action_check;
  execute format(
    'alter table public.admin_course_actions add constraint admin_course_actions_action_check check (action in (%s))',
    (select string_agg(quote_literal(x), ', ') from unnest(v_all) as x)
  );
end $$;

-- ===================================================================== Seguimiento por materia
create table if not exists public.subject_support (
  subject_id uuid primary key references public.subjects (id) on delete cascade,
  active boolean not null default false,
  -- Número en formato internacional, con + y lada. México es +52 y diez dígitos
  whatsapp_e164 text check (whatsapp_e164 is null or whatsapp_e164 ~ '^\+[1-9][0-9]{7,14}$'),
  reply_hours_min smallint not null default 4 check (reply_hours_min between 1 and 72),
  reply_hours_max smallint not null default 6 check (reply_hours_max between 1 and 72),
  -- Cuándo se contesta, en palabras, por ejemplo de 8 a 22 h. Se muestra como texto, nunca como HTML
  service_hours text check (service_hours is null or char_length(btrim(service_hours)) between 3 and 60),
  live_threshold_pct smallint not null default 50 check (live_threshold_pct between 1 and 100),
  live_url text check (live_url is null or public.instr_valid_booking_url(live_url)),
  -- Día (0 domingo a 6 sábado), hora de la Ciudad de México y duración de la sesión semanal. Con día y hora el alumno
  -- puede agregarla a su Google Calendar
  live_weekday smallint check (live_weekday between 0 and 6),
  live_time time,
  live_minutes smallint check (live_minutes between 15 and 240),
  group_max smallint not null default 8 check (group_max between 2 and 30),
  -- Quién contesta, en palabras del admin o del instructor, por ejemplo su formación. Se muestra como texto
  instructor_credential text check (instructor_credential is null
    or char_length(btrim(instructor_credential)) between 3 and 120),
  updated_at timestamptz not null default now(),
  updated_by uuid,
  constraint subject_support_reply_order check (reply_hours_min <= reply_hours_max),
  -- Prendido pide número, porque sin él no hay a dónde escribir
  constraint subject_support_active_has_whatsapp check (not active or whatsapp_e164 is not null),
  constraint subject_support_live_when check ((live_weekday is null) = (live_time is null))
);
alter table public.subject_support enable row level security;
revoke all on public.subject_support from public, anon, authenticated, service_role;

-- ===================================================================== Grupos de estudio
create table if not exists public.study_groups (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid not null references public.subjects (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 3 and 40),
  -- Código para invitar. Ocho letras y números sin los que se confunden (0, O, 1, I, L)
  join_code text not null unique check (join_code ~ '^[A-HJKMNP-Z2-9]{8}$'),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  live_url text check (live_url is null or public.instr_valid_booking_url(live_url)),
  -- Día (0 domingo a 6 sábado), hora de la Ciudad de México y duración de la sesión semanal. Con día y hora el alumno
  -- puede agregarla a su Google Calendar
  live_weekday smallint check (live_weekday between 0 and 6),
  live_time time,
  live_minutes smallint check (live_minutes between 15 and 240),
  -- Se archiva cuando se queda sin nadie. No se borra
  archived_at timestamptz,
  constraint study_groups_live_when check ((live_weekday is null) = (live_time is null))
);
create index if not exists study_groups_subject on public.study_groups (subject_id, created_at desc)
  where archived_at is null;
alter table public.study_groups enable row level security;
revoke all on public.study_groups from public, anon, authenticated, service_role;

create table if not exists public.study_group_members (
  group_id uuid not null references public.study_groups (id) on delete cascade,
  -- La materia se repite aquí para que una cuenta esté en un solo grupo por materia
  subject_id uuid not null references public.subjects (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id),
  constraint study_group_members_one_per_subject unique (subject_id, user_id)
);
alter table public.study_group_members enable row level security;
revoke all on public.study_group_members from public, anon, authenticated, service_role;

-- ===================================================================== Ayudas internas
-- Porcentaje de las clases publicadas de la materia que cubre el acceso vigente. De 0 a 100, redondeado hacia abajo
-- para que 49.9 no cuente como 50. Una materia sin clases publicadas da 0
create or replace function public.support_coverage_pct(p_user uuid, p_subject uuid) returns integer
language sql stable security definer set search_path = public, pg_temp as $$
  with grants as (
    select g.scope, g.subject_id, g.block_id, g.lesson_id
    from public.access_grants g
    where p_user is not null and g.user_id = p_user and g.revoked_at is null
      and g.starts_at <= now() and g.ends_at > now()
  ),
  lessons as (
    select l.id, l.block_id
    from public.lessons l
    join public.blocks b on b.id = l.block_id
    join public.subjects s on s.id = b.subject_id
    where s.id = p_subject and s.status <> 'draft' and b.status = 'published' and l.status = 'published'
  )
  select case
    when (select count(*) from lessons) = 0 then 0
    when exists (select 1 from grants where scope = 'all_courses' or (scope = 'subject' and subject_id = p_subject))
      then 100
    else floor(100.0 * (
      select count(*) from lessons x
      where exists (select 1 from grants g
                    where (g.scope = 'block' and g.block_id = x.block_id)
                       or (g.scope = 'lesson' and g.lesson_id = x.id))
    ) / (select count(*) from lessons))::integer
  end
$$;

-- Sesión y dispositivo activo
create or replace function public.support_session_gate() returns uuid
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then
    raise exception 'Hace falta iniciar sesión' using errcode = '28000';
  end if;
  if not public.is_active_device() then
    raise exception 'Este dispositivo no es el activo de la cuenta' using errcode = '42501';
  end if;
  return v_user;
end;
$$;

-- Admin o instructor dueño de la materia, con sesión y dispositivo activo
create or replace function public.support_staff_gate(p_subject uuid) returns void
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_user uuid := public.support_session_gate();
begin
  if not (public.is_admin()
          or exists (select 1 from public.subjects s where s.id = p_subject and s.instructor_id = v_user)) then
    raise exception 'Solo el instructor de la materia o un administrador cambia su seguimiento'
      using errcode = '42501';
  end if;
end;
$$;

-- Alias que se puede mostrar a otros alumnos. Nunca un correo
create or replace function public.support_display_alias(p_user uuid) returns text
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(
    (select p.alias from public.profiles p
      where p.id = p_user and p.alias is not null and btrim(p.alias) <> '' and position('@' in p.alias) = 0),
    'Alumno')
$$;

-- Código nuevo que no exista
create or replace function public.support_new_join_code() returns text
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  v_code text;
begin
  loop
    select string_agg(substr(v_alphabet, 1 + floor(random() * length(v_alphabet))::integer, 1), '')
      into v_code from generate_series(1, 8);
    exit when not exists (select 1 from public.study_groups g where g.join_code = v_code);
  end loop;
  return v_code;
end;
$$;

-- Hora de 24 horas como 20:00. Vacía es nula. Otra cosa es un error con hint invalid_time
create or replace function public.support_parse_time(p_value text) returns time
language plpgsql immutable set search_path = public, pg_temp as $$
declare
  v text := btrim(coalesce(p_value, ''));
begin
  if v = '' then
    return null;
  end if;
  if v !~ '^([01]?[0-9]|2[0-3]):[0-5][0-9]$' then
    raise exception 'La hora va como 20:00' using errcode = '22023', hint = 'invalid_time';
  end if;
  return v::time;
end;
$$;

-- ===================================================================== Lectura pública
-- Lo que la ficha del curso promete. Sin sesión también. Nunca el número ni los enlaces
create or replace function public.public_course_support(p_subject uuid)
returns table (
  active boolean, reply_hours_min integer, reply_hours_max integer, service_hours text,
  live_threshold_pct integer, has_live boolean, group_max integer, instructor_name text,
  instructor_credential text, live_weekday integer, live_time text, live_minutes integer
)
language sql stable security definer set search_path = public, pg_temp as $$
  select true, ss.reply_hours_min::integer, ss.reply_hours_max::integer, ss.service_hours,
    ss.live_threshold_pct::integer, true, ss.group_max::integer,
    coalesce(nullif(btrim(i.public_name), ''), 'Tu instructor'), ss.instructor_credential,
    ss.live_weekday::integer, to_char(ss.live_time, 'HH24:MI'), coalesce(ss.live_minutes, 60)::integer
  from public.subject_support ss
  join public.subjects s on s.id = ss.subject_id
  left join public.instructors i on i.user_id = s.instructor_id
  where ss.subject_id = p_subject and ss.active and s.status = 'published'
$$;

-- ===================================================================== El alumno
-- Una fila por materia con seguimiento prendido y compra vigente. tier es whatsapp o group. Los enlaces de Meet solo
-- llegan con tier group. group_live_url es el del grupo o, si el grupo no tiene, el general de la materia
create or replace function public.my_course_support()
returns table (
  subject_id uuid, subject_slug text, subject_title text, instructor_name text, instructor_credential text,
  coverage_pct integer, live_threshold_pct integer, tier text,
  whatsapp_e164 text, reply_hours_min integer, reply_hours_max integer, service_hours text,
  live_url text, live_weekday integer, live_time text, live_minutes integer, group_max integer,
  group_id uuid, group_name text, group_code text, group_live_url text,
  group_live_weekday integer, group_live_time text, group_live_minutes integer,
  group_members text[], group_is_mine boolean
)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
declare
  v_user uuid := public.support_session_gate();
begin
  return query
    with mine as (
      select s.id as sid, s.slug, s.title, s.position, ss.*,
        coalesce(nullif(btrim(i.public_name), ''), 'Tu instructor') as iname,
        public.support_coverage_pct(v_user, s.id) as pct
      from public.subject_support ss
      join public.subjects s on s.id = ss.subject_id
      left join public.instructors i on i.user_id = s.instructor_id
      where ss.active and s.status <> 'draft'
    )
    select m.sid, m.slug, m.title, m.iname, m.instructor_credential, m.pct, m.live_threshold_pct::integer,
      case when m.pct >= m.live_threshold_pct then 'group' else 'whatsapp' end,
      m.whatsapp_e164, m.reply_hours_min::integer, m.reply_hours_max::integer, m.service_hours,
      case when m.pct >= m.live_threshold_pct then m.live_url end,
      m.live_weekday::integer, to_char(m.live_time, 'HH24:MI'), coalesce(m.live_minutes, 60)::integer,
      m.group_max::integer,
      g.id, g.name,
      g.join_code,
      case when m.pct >= m.live_threshold_pct then coalesce(g.live_url, m.live_url) end,
      case when g.live_weekday is not null then g.live_weekday else m.live_weekday end::integer,
      to_char(case when g.live_weekday is not null then g.live_time else m.live_time end, 'HH24:MI'),
      coalesce(g.live_minutes, m.live_minutes, 60)::integer,
      case when g.id is null then null else (
        select array_agg(public.support_display_alias(x.user_id) order by x.joined_at, x.user_id)
        from public.study_group_members x where x.group_id = g.id) end,
      coalesce(g.created_by = v_user, false)
    from mine m
    left join public.study_group_members me on me.subject_id = m.sid and me.user_id = v_user
    left join public.study_groups g on g.id = me.group_id and g.archived_at is null
    where m.pct > 0
    order by m.position, m.title, m.sid;
end;
$$;

-- Arma un grupo en una materia y devuelve su código. Pide el nivel del Meet. Hints: not_available, needs_more,
-- already_in_group, invalid_name
create or replace function public.create_study_group(p_subject uuid, p_name text) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user uuid := public.support_session_gate();
  v_name text := btrim(coalesce(p_name, ''));
  v_threshold integer;
  v_code text;
  v_group uuid;
begin
  select ss.live_threshold_pct into v_threshold
    from public.subject_support ss join public.subjects s on s.id = ss.subject_id
    where ss.subject_id = p_subject and ss.active and s.status <> 'draft';
  if v_threshold is null then
    raise exception 'Esta materia no tiene seguimiento en grupo' using errcode = '22023', hint = 'not_available';
  end if;
  if char_length(v_name) < 3 or char_length(v_name) > 40 then
    raise exception 'El nombre del grupo lleva de 3 a 40 letras' using errcode = '22023', hint = 'invalid_name';
  end if;
  if public.support_coverage_pct(v_user, p_subject) < v_threshold then
    raise exception 'Hace falta el % de la materia para armar un grupo', v_threshold
      using errcode = '42501', hint = 'needs_more';
  end if;
  -- Un grupo archivado ya no cuenta. Quien sigue registrado en uno archivado se suelta de él
  delete from public.study_group_members me
    using public.study_groups g
    where me.group_id = g.id and g.archived_at is not null and me.user_id = v_user and me.subject_id = p_subject;
  if exists (select 1 from public.study_group_members me where me.user_id = v_user and me.subject_id = p_subject) then
    raise exception 'Ya estás en un grupo de esta materia' using errcode = '23505', hint = 'already_in_group';
  end if;
  v_code := public.support_new_join_code();
  insert into public.study_groups (subject_id, name, join_code, created_by)
    values (p_subject, v_name, v_code, v_user) returning id into v_group;
  insert into public.study_group_members (group_id, subject_id, user_id) values (v_group, p_subject, v_user);
  return v_code;
end;
$$;

-- Lo que ve quien abre una invitación antes de entrar. Siempre una fila si el código existe, aunque no le alcance
create or replace function public.study_group_preview(p_code text)
returns table (
  group_name text, subject_id uuid, subject_slug text, subject_title text, members integer, group_max integer,
  live_threshold_pct integer, my_coverage_pct integer, already_member boolean, full_group boolean
)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
declare
  v_user uuid := public.support_session_gate();
begin
  return query
    select g.name, s.id, s.slug, s.title,
      (select count(*)::integer from public.study_group_members x where x.group_id = g.id),
      ss.group_max::integer, ss.live_threshold_pct::integer,
      public.support_coverage_pct(v_user, s.id),
      exists (select 1 from public.study_group_members x where x.group_id = g.id and x.user_id = v_user),
      (select count(*) from public.study_group_members x where x.group_id = g.id) >= ss.group_max
    from public.study_groups g
    join public.subjects s on s.id = g.subject_id
    join public.subject_support ss on ss.subject_id = s.id and ss.active
    where g.join_code = upper(btrim(coalesce(p_code, ''))) and g.archived_at is null and s.status <> 'draft';
end;
$$;

-- Entra a un grupo con su código y devuelve la materia. Hints: not_found, needs_more, already_in_group, group_full
create or replace function public.join_study_group(p_code text) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user uuid := public.support_session_gate();
  v_group uuid;
  v_subject uuid;
  v_threshold integer;
  v_max integer;
begin
  select g.id, g.subject_id, ss.live_threshold_pct, ss.group_max
    into v_group, v_subject, v_threshold, v_max
    from public.study_groups g
    join public.subjects s on s.id = g.subject_id
    join public.subject_support ss on ss.subject_id = s.id and ss.active
    where g.join_code = upper(btrim(coalesce(p_code, ''))) and g.archived_at is null and s.status <> 'draft'
    for update of g;
  if v_group is null then
    raise exception 'Ese código no es de ningún grupo' using errcode = '22023', hint = 'not_found';
  end if;
  if exists (select 1 from public.study_group_members x where x.group_id = v_group and x.user_id = v_user) then
    return v_subject;
  end if;
  if public.support_coverage_pct(v_user, v_subject) < v_threshold then
    raise exception 'Hace falta el % de la materia para entrar al grupo', v_threshold
      using errcode = '42501', hint = 'needs_more';
  end if;
  delete from public.study_group_members me
    using public.study_groups g
    where me.group_id = g.id and g.archived_at is not null and me.user_id = v_user and me.subject_id = v_subject;
  if exists (select 1 from public.study_group_members me where me.user_id = v_user and me.subject_id = v_subject) then
    raise exception 'Ya estás en un grupo de esta materia' using errcode = '23505', hint = 'already_in_group';
  end if;
  if (select count(*) from public.study_group_members x where x.group_id = v_group) >= v_max then
    raise exception 'El grupo ya está completo' using errcode = '22023', hint = 'group_full';
  end if;
  insert into public.study_group_members (group_id, subject_id, user_id) values (v_group, v_subject, v_user);
  return v_subject;
end;
$$;

-- Sale de su grupo de esa materia. Si el grupo se queda vacío se archiva. Devuelve si salió de alguno
create or replace function public.leave_study_group(p_subject uuid) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user uuid := public.support_session_gate();
  v_group uuid;
begin
  delete from public.study_group_members me
    where me.user_id = v_user and me.subject_id = p_subject
    returning me.group_id into v_group;
  if v_group is null then
    return false;
  end if;
  update public.study_groups g set archived_at = now()
    where g.id = v_group and g.archived_at is null
      and not exists (select 1 from public.study_group_members x where x.group_id = v_group);
  return true;
end;
$$;

-- ===================================================================== Instructor y admin
-- El seguimiento de una materia, prendido o no. Siempre una fila
create or replace function public.staff_subject_support(p_subject uuid)
returns table (
  active boolean, whatsapp_e164 text, reply_hours_min integer, reply_hours_max integer, service_hours text,
  live_threshold_pct integer, live_url text, live_weekday integer, live_time text, live_minutes integer,
  group_max integer, instructor_credential text,
  updated_at timestamptz
)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
begin
  perform public.support_staff_gate(p_subject);
  return query
    select coalesce(ss.active, false), ss.whatsapp_e164, coalesce(ss.reply_hours_min, 4)::integer,
      coalesce(ss.reply_hours_max, 6)::integer, ss.service_hours, coalesce(ss.live_threshold_pct, 50)::integer,
      ss.live_url, ss.live_weekday::integer, to_char(ss.live_time, 'HH24:MI'), coalesce(ss.live_minutes, 60)::integer,
      coalesce(ss.group_max, 8)::integer, ss.instructor_credential, ss.updated_at
    from (select 1) as one
    left join public.subject_support ss on ss.subject_id = p_subject;
end;
$$;

-- Guarda el seguimiento de una materia. Los textos vacíos se guardan como nulos
create or replace function public.staff_set_subject_support(
  p_subject uuid, p_active boolean, p_whatsapp text, p_reply_min integer, p_reply_max integer,
  p_service_hours text, p_live_threshold integer, p_live_url text, p_live_weekday integer, p_live_time text, p_live_minutes integer, p_group_max integer,
  p_credential text
) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_whatsapp text := nullif(regexp_replace(coalesce(p_whatsapp, ''), '[[:space:]()-]', '', 'g'), '');
  v_url text := nullif(btrim(coalesce(p_live_url, '')), '');
begin
  perform public.support_staff_gate(p_subject);
  if not exists (select 1 from public.subjects s where s.id = p_subject) then
    raise exception 'La materia no existe' using errcode = '22023';
  end if;
  if v_whatsapp is not null and v_whatsapp !~ '^\+[1-9][0-9]{7,14}$' then
    raise exception 'Escribe el WhatsApp con + y lada, por ejemplo +52 y los diez dígitos'
      using errcode = '22023', hint = 'invalid_whatsapp';
  end if;
  if coalesce(p_active, false) and v_whatsapp is null then
    raise exception 'Para prender el seguimiento falta el WhatsApp' using errcode = '22023', hint = 'needs_whatsapp';
  end if;
  if v_url is not null and not public.instr_valid_booking_url(v_url) then
    raise exception 'El enlace de la sesión debe empezar con https' using errcode = '22023', hint = 'invalid_url';
  end if;
  insert into public.subject_support as ss (
    subject_id, active, whatsapp_e164, reply_hours_min, reply_hours_max, service_hours, live_threshold_pct,
    live_url, live_weekday, live_time, live_minutes, group_max, instructor_credential, updated_at, updated_by
  ) values (
    p_subject, coalesce(p_active, false), v_whatsapp, coalesce(p_reply_min, 4), coalesce(p_reply_max, 6),
    nullif(btrim(coalesce(p_service_hours, '')), ''), coalesce(p_live_threshold, 50), v_url,
    p_live_weekday, public.support_parse_time(p_live_time), p_live_minutes, coalesce(p_group_max, 8),
    nullif(btrim(coalesce(p_credential, '')), ''), now(), auth.uid()
  )
  on conflict (subject_id) do update set
    active = excluded.active, whatsapp_e164 = excluded.whatsapp_e164, reply_hours_min = excluded.reply_hours_min,
    reply_hours_max = excluded.reply_hours_max, service_hours = excluded.service_hours,
    live_threshold_pct = excluded.live_threshold_pct, live_url = excluded.live_url,
    live_weekday = excluded.live_weekday, live_time = excluded.live_time, live_minutes = excluded.live_minutes,
    group_max = excluded.group_max,
    instructor_credential = excluded.instructor_credential, updated_at = now(),
    updated_by = auth.uid();
  perform public.log_course_action('support_set', null, p_subject::text,
    jsonb_build_object('active', coalesce(p_active, false), 'live', v_url is not null));
end;
$$;

-- Los grupos vivos de una materia, con los alias de sus integrantes
create or replace function public.staff_study_groups(p_subject uuid)
returns table (
  id uuid, name text, join_code text, created_at timestamptz, live_url text, live_weekday integer, live_time text,
  members text[]
)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
begin
  perform public.support_staff_gate(p_subject);
  return query
    select g.id, g.name, g.join_code, g.created_at, g.live_url, g.live_weekday::integer, to_char(g.live_time, 'HH24:MI'),
      coalesce((select array_agg(public.support_display_alias(x.user_id) order by x.joined_at, x.user_id)
        from public.study_group_members x where x.group_id = g.id), '{}')
    from public.study_groups g
    where g.subject_id = p_subject and g.archived_at is null
    order by g.created_at, g.id
    limit 200;
end;
$$;

-- Pone o quita el Meet propio de un grupo. Vacío vuelve a la sesión general de la materia
create or replace function public.staff_set_group_live(p_group uuid, p_url text, p_weekday integer, p_time text)
returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_subject uuid;
  v_url text := nullif(btrim(coalesce(p_url, '')), '');
begin
  select g.subject_id into v_subject from public.study_groups g where g.id = p_group;
  if v_subject is null then
    raise exception 'El grupo no existe' using errcode = '22023';
  end if;
  perform public.support_staff_gate(v_subject);
  if v_url is not null and not public.instr_valid_booking_url(v_url) then
    raise exception 'El enlace de la sesión debe empezar con https' using errcode = '22023', hint = 'invalid_url';
  end if;
  update public.study_groups
    set live_url = v_url, live_weekday = p_weekday, live_time = public.support_parse_time(p_time)
    where id = p_group;
  perform public.log_course_action('study_group_live_set', null, p_group::text,
    jsonb_build_object('subject', v_subject, 'live', v_url is not null));
end;
$$;

-- ===================================================================== Permisos de las funciones
revoke all on function public.support_coverage_pct(uuid, uuid) from public, anon, authenticated, service_role;
revoke all on function public.support_session_gate() from public, anon, authenticated, service_role;
revoke all on function public.support_staff_gate(uuid) from public, anon, authenticated, service_role;
revoke all on function public.support_display_alias(uuid) from public, anon, authenticated, service_role;
revoke all on function public.support_new_join_code() from public, anon, authenticated, service_role;
revoke all on function public.support_parse_time(text) from public, anon, authenticated, service_role;

revoke all on function public.public_course_support(uuid) from public, anon, authenticated, service_role;
grant execute on function public.public_course_support(uuid) to anon, authenticated;

revoke all on function public.my_course_support() from public, anon, authenticated, service_role;
grant execute on function public.my_course_support() to authenticated;
revoke all on function public.create_study_group(uuid, text) from public, anon, authenticated, service_role;
grant execute on function public.create_study_group(uuid, text) to authenticated;
revoke all on function public.study_group_preview(text) from public, anon, authenticated, service_role;
grant execute on function public.study_group_preview(text) to authenticated;
revoke all on function public.join_study_group(text) from public, anon, authenticated, service_role;
grant execute on function public.join_study_group(text) to authenticated;
revoke all on function public.leave_study_group(uuid) from public, anon, authenticated, service_role;
grant execute on function public.leave_study_group(uuid) to authenticated;

revoke all on function public.staff_subject_support(uuid) from public, anon, authenticated, service_role;
grant execute on function public.staff_subject_support(uuid) to authenticated;
revoke all on function public.staff_set_subject_support(uuid, boolean, text, integer, integer, text, integer, text, integer, text, integer, integer, text)
  from public, anon, authenticated, service_role;
grant execute on function public.staff_set_subject_support(uuid, boolean, text, integer, integer, text, integer, text, integer, text, integer, integer, text)
  to authenticated;
revoke all on function public.staff_study_groups(uuid) from public, anon, authenticated, service_role;
grant execute on function public.staff_study_groups(uuid) to authenticated;
revoke all on function public.staff_set_group_live(uuid, text, integer, text) from public, anon, authenticated, service_role;
grant execute on function public.staff_set_group_live(uuid, text, integer, text) to authenticated;
