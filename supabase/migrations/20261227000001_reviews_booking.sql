-- Asesorías y reseñas (G3 del plan de pregrado, docs/PLAN_PREGRADO.md bloque G3).
--
-- Qué agrega, solo lo que faltaba
--   - Página de citas. La tabla instructors y su columna booking_url ya existen (D1, 20261224000001_instructor_panel)
--     con el check de solo https, y el propio instructor la pone con instr_set_booking_url. Aquí se suma lo que falta,
--     my_booking_links(), que es la ÚNICA forma de leerla. Devuelve la dirección solo de los instructores dueños de una
--     materia en la que quien llama tiene acceso vigente, y se suma admin_set_booking_url para que el admin la ponga
--     por un instructor. La tabla no se lee directo
--   - reviews. Una reseña por cuenta y materia, con calificación de 1 a 5 y un texto corto opcional. Nadie la escribe
--     directo. Se guarda con save_review, que comprueba acceso vigente a esa materia. Se lee con public_reviews (lo
--     público, sin correo y sin las escondidas) y con my_review (la propia)
--   - El admin esconde y vuelve a mostrar una reseña con admin_set_review_hidden. Cada cambio deja un renglón en la
--     bitácora del panel (admin_course_actions), con los tipos nuevos review_hidden, review_shown y booking_url_set
--     sumados a los que ya haya, sin reemplazar la lista
--
-- Qué cuenta como acceso vigente aquí
--   Lo mismo que has_access (C1) pero a nivel de materia, y SIN la clase de muestra. Un acceso vigente (sin quitar, ya
--   empezado y sin vencer) a todos los cursos, a la materia, a uno de sus bloques o a una de sus clases. La materia, el
--   bloque o la clase no pueden estar en borrador. Una escondida sigue abierta a quien ya la tiene, igual que
--   en has_access. La clase de muestra la ve cualquiera con sesión y por eso no cuenta, si no cualquiera vería la
--   página de citas o podría reseñar sin haber comprado. Las herramientas (tools) tampoco cuentan, no son de una materia
--
-- Lo público
--   public_reviews trae las reseñas no escondidas de materias PUBLICADAS, con calificación, texto, fecha y un nombre
--   para mostrar. El nombre es el alias del perfil, o Alumno si no hay alias o si el alias trae una arroba (un correo
--   que alguien escribió de alias no sale nunca). Cada renglón lleva también el promedio y el conteo de la materia.
--   Sin reseñas devuelve cero renglones. reviews no tiene ningún permiso ni política para la API, ni siquiera de lectura
--
-- Permisos. El proyecto real da permiso de ejecutar a anon y authenticated en toda función nueva de public. Cada función
-- de aquí quita todo y concede justo al rol que toca. Esta migración no define funciones de disparador
--
-- Es idempotente. Se corre después de 20261225000001_trigger_function_grants.sql. No edita las migraciones anteriores

-- ===================================================================== Bitácora del admin
-- Se suman los tipos nuevos a los que ya existan en el CHECK (los de D2 y los de otros bloques), sin reemplazar la lista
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
      'review_hidden', 'review_shown', 'booking_url_set'
    ]) as x;
  alter table public.admin_course_actions drop constraint if exists admin_course_actions_action_check;
  execute format(
    'alter table public.admin_course_actions add constraint admin_course_actions_action_check check (action in (%s))',
    (select string_agg(quote_literal(x), ', ') from unnest(v_all) as x)
  );
end $$;

-- ===================================================================== Reseñas
create table if not exists public.reviews (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  subject_id uuid not null references public.subjects (id) on delete cascade,
  rating smallint not null check (rating between 1 and 5),
  -- Texto corto y opcional. Se muestra como texto, nunca como HTML
  body text not null default '' check (char_length(body) <= 600),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Lo esconde el admin, con motivo. Escondida no sale en la lectura pública
  hidden_at timestamptz,
  hidden_by uuid,
  hidden_reason text check (hidden_reason is null or char_length(hidden_reason) between 3 and 300),
  constraint reviews_hidden_has_reason check ((hidden_at is null) = (hidden_reason is null)),
  constraint reviews_one_per_user_subject unique (user_id, subject_id)
);
create index if not exists reviews_subject_visible on public.reviews (subject_id, created_at desc)
  where hidden_at is null;
alter table public.reviews enable row level security;
revoke all on public.reviews from public, anon, authenticated, service_role;

-- ===================================================================== Ayuda interna
-- Acceso vigente de ese usuario a esa materia, sin la clase de muestra. Nadie la ejecuta por la API
create or replace function public.review_has_access(p_user uuid, p_subject uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select p_user is not null and exists (
    select 1
    from public.subjects s
    where s.id = p_subject
      and s.status <> 'draft'
      and exists (
        select 1 from public.access_grants g
        where g.user_id = p_user
          and g.revoked_at is null
          and g.starts_at <= now() and g.ends_at > now()
          and (
            g.scope = 'all_courses'
            or (g.scope = 'subject' and g.subject_id = s.id)
            or (g.scope = 'block' and exists (
              select 1 from public.blocks b
              where b.id = g.block_id and b.subject_id = s.id and b.status <> 'draft'))
            or (g.scope = 'lesson' and exists (
              select 1 from public.lessons l join public.blocks b on b.id = l.block_id
              where l.id = g.lesson_id and b.subject_id = s.id and l.status <> 'draft' and b.status <> 'draft'))
          )
      )
  )
$$;

-- ===================================================================== Página de citas
-- Mis asesorías. Una fila por materia con acceso vigente cuyo instructor tiene página de citas. Sin acceso vigente no
-- sale nada. Con sesión y desde el dispositivo activo
create or replace function public.my_booking_links()
returns table (subject_id uuid, subject_title text, instructor_name text, booking_url text)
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
    select s.id, s.title, coalesce(nullif(btrim(i.public_name), ''), 'Tu instructor'), i.booking_url
    from public.subjects s
    join public.instructors i on i.user_id = s.instructor_id
    where i.booking_url is not null
      and public.review_has_access(v_user, s.id)
    order by s.position, s.title, s.id
    limit 200;
end;
$$;

-- El admin pone o quita la página de citas de un instructor. Vacía la quita. Solo https, la misma validación de D1
create or replace function public.admin_set_booking_url(p_instructor uuid, p_url text) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v text := nullif(btrim(coalesce(p_url, '')), '');
begin
  perform public.course_admin_gate();
  if p_instructor is null or not exists (
    select 1 from public.user_roles r where r.user_id = p_instructor and r.role::text = 'instructor'
  ) then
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

-- ===================================================================== Reseñas, lectura pública
-- Las reseñas visibles de una materia publicada, las más recientes primero, cada una con el promedio y el conteo de la
-- materia. Sin sesión también. Nunca el correo ni el id de la cuenta
create or replace function public.public_reviews(
  p_subject uuid, p_limit integer default 20, p_offset integer default 0
) returns table (
  rating integer, body text, created_at timestamptz, updated_at timestamptz, display_name text,
  average_rating numeric, review_count bigint
)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
declare
  v_limit integer := least(greatest(coalesce(p_limit, 20), 1), 50);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
begin
  return query
    select r.rating::integer, r.body, r.created_at, r.updated_at,
      case when p.alias is not null and position('@' in p.alias) = 0 then p.alias else 'Alumno' end,
      round(avg(r.rating) over (), 2),
      count(*) over ()
    from public.reviews r
    join public.subjects s on s.id = r.subject_id
    left join public.profiles p on p.id = r.user_id
    where r.subject_id = p_subject
      and r.hidden_at is null
      and s.status = 'published'
    order by r.created_at desc, r.id
    limit v_limit offset v_offset;
end;
$$;

-- ===================================================================== Reseñas, la propia
-- Si puede reseñar esa materia y lo que ya escribió. Siempre un renglón. Con sesión y desde el dispositivo activo
create or replace function public.my_review(p_subject uuid)
returns table (can_review boolean, rating integer, body text, updated_at timestamptz)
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
    select public.review_has_access(v_user, p_subject), r.rating::integer, r.body, r.updated_at
    from (select 1) as one
    left join public.reviews r on r.user_id = v_user and r.subject_id = p_subject;
end;
$$;

-- Deja o edita la reseña propia de una materia. Pide acceso vigente a esa materia. Devuelve true si la creó y false si
-- editó la que ya tenía. Los fallos traen su hint: invalid_rating, invalid_text y no_access
create or replace function public.save_review(p_subject uuid, p_rating integer, p_body text) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user uuid := auth.uid();
  v_body text := btrim(coalesce(p_body, ''));
  v_created boolean;
begin
  if v_user is null then
    raise exception 'Hace falta iniciar sesión' using errcode = '28000';
  end if;
  if not public.is_active_device() then
    raise exception 'Este dispositivo no es el activo de la cuenta' using errcode = '42501';
  end if;
  if p_rating is null or p_rating < 1 or p_rating > 5 then
    raise exception 'La calificación va de 1 a 5' using errcode = '22023', hint = 'invalid_rating';
  end if;
  if char_length(v_body) > 600 then
    raise exception 'El comentario tiene máximo 600 letras' using errcode = '22023', hint = 'invalid_text';
  end if;
  if not public.review_has_access(v_user, p_subject) then
    raise exception 'Solo puede reseñar quien tiene acceso a la materia' using errcode = '42501', hint = 'no_access';
  end if;
  -- xmax en cero es una fila nueva. Con dos guardados a la vez solo uno la crea, el otro la edita
  insert into public.reviews (user_id, subject_id, rating, body)
    values (v_user, p_subject, p_rating::smallint, v_body)
  on conflict (user_id, subject_id) do update
    set rating = excluded.rating, body = excluded.body, updated_at = now()
  returning (xmax = 0) into v_created;
  return v_created;
end;
$$;

-- ===================================================================== Reseñas, el admin
-- Todas las reseñas, escondidas o no, las más recientes primero. p_status es all, visible o hidden. Solo el alias del
-- autor, nunca el correo
create or replace function public.admin_list_reviews(
  p_status text default 'all', p_limit integer default 50, p_offset integer default 0
) returns table (
  id uuid, subject_id uuid, subject_title text, rating integer, body text, author_alias text,
  created_at timestamptz, updated_at timestamptz, hidden_at timestamptz, hidden_reason text, total bigint
)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
declare
  v_limit integer := least(greatest(coalesce(p_limit, 50), 1), 100);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_status text := coalesce(p_status, 'all');
begin
  perform public.course_admin_gate();
  if v_status not in ('all', 'visible', 'hidden') then
    raise exception 'Estado de reseñas no válido' using errcode = '22023';
  end if;
  return query
    select r.id, r.subject_id, s.title, r.rating::integer, r.body, p.alias, r.created_at, r.updated_at,
      r.hidden_at, r.hidden_reason, count(*) over ()
    from public.reviews r
    join public.subjects s on s.id = r.subject_id
    left join public.profiles p on p.id = r.user_id
    where v_status = 'all'
      or (v_status = 'visible' and r.hidden_at is null)
      or (v_status = 'hidden' and r.hidden_at is not null)
    order by r.created_at desc, r.id
    limit v_limit offset v_offset;
end;
$$;

-- Esconde (con motivo de 3 a 300 letras) o vuelve a mostrar una reseña. Devuelve si cambió algo. Cada cambio deja su
-- renglón en la bitácora, sin el texto del motivo ni el de la reseña
create or replace function public.admin_set_review_hidden(p_review uuid, p_hidden boolean, p_reason text)
returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_reason text := btrim(coalesce(p_reason, ''));
  v_user uuid;
  v_subject uuid;
  v_was_hidden boolean;
begin
  perform public.course_admin_gate();
  if p_hidden is null then
    raise exception 'Indica si se esconde o se muestra' using errcode = '22023';
  end if;
  if p_hidden and (char_length(v_reason) < 3 or char_length(v_reason) > 300) then
    raise exception 'Escribe el motivo, de 3 a 300 letras' using errcode = '22023';
  end if;
  select r.user_id, r.subject_id, r.hidden_at is not null
    into v_user, v_subject, v_was_hidden
    from public.reviews r where r.id = p_review for update;
  if not found then
    raise exception 'La reseña no existe' using errcode = '22023';
  end if;
  if v_was_hidden = p_hidden then
    return false;
  end if;
  if p_hidden then
    update public.reviews
      set hidden_at = now(), hidden_by = auth.uid(), hidden_reason = v_reason
      where id = p_review;
  else
    update public.reviews
      set hidden_at = null, hidden_by = null, hidden_reason = null
      where id = p_review;
  end if;
  perform public.log_course_action(
    case when p_hidden then 'review_hidden' else 'review_shown' end,
    v_user, p_review::text, jsonb_build_object('subject', v_subject));
  return true;
end;
$$;

-- ===================================================================== Permisos de las funciones
-- La ayuda interna no la ejecuta nadie por la API
revoke all on function public.review_has_access(uuid, uuid) from public, anon, authenticated, service_role;

-- Lectura pública, con y sin sesión
revoke all on function public.public_reviews(uuid, integer, integer) from public, anon, authenticated, service_role;
grant execute on function public.public_reviews(uuid, integer, integer) to anon, authenticated;

-- Con sesión. Cada una pide sesión y dispositivo activo por dentro
revoke all on function public.my_booking_links() from public, anon, authenticated, service_role;
grant execute on function public.my_booking_links() to authenticated;
revoke all on function public.my_review(uuid) from public, anon, authenticated, service_role;
grant execute on function public.my_review(uuid) to authenticated;
revoke all on function public.save_review(uuid, integer, text) from public, anon, authenticated, service_role;
grant execute on function public.save_review(uuid, integer, text) to authenticated;

-- Del admin, con sesión. Cada una pide admin o dueño y dispositivo activo por dentro (course_admin_gate)
revoke all on function public.admin_set_booking_url(uuid, text) from public, anon, authenticated, service_role;
grant execute on function public.admin_set_booking_url(uuid, text) to authenticated;
revoke all on function public.admin_list_reviews(text, integer, integer) from public, anon, authenticated, service_role;
grant execute on function public.admin_list_reviews(text, integer, integer) to authenticated;
revoke all on function public.admin_set_review_hidden(uuid, boolean, text) from public, anon, authenticated, service_role;
grant execute on function public.admin_set_review_hidden(uuid, boolean, text) to authenticated;
