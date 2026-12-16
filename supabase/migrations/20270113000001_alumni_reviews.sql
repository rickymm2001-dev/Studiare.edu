-- Encuesta y reseñas de exalumnos (docs/RESENAS_EXALUMNOS.md). Pedido de Ricardo del 15 de diciembre de 2026. Quien tomó
-- clase en Studiare contesta una encuesta pública en /resena, sin cuenta. Dice quién le dio clase, marca todas las materias
-- que tomó, da sus estrellas y escribe su reseña. Un admin la publica y entonces sale en cada materia que marcó. Al final
-- se le pregunta si le interesa Investigación, y si dice que sí entra al registro anticipado que ya existe, que es el que
-- manda el código por correo.
--
-- Qué agrega
--   - alumni_reviews y alumni_review_subjects. Aparte de reviews, que es de quien tiene acceso vigente a la materia y
--     califica la materia. Aquí las estrellas son de Studiare y no entran en el promedio de ningún curso
--   - alumni_review_attempts, la huella de cada envío para el freno de abuso. La IP nunca se guarda en claro
--     (course_waitlist_ip_hash, 20270101000001)
--   - alumni_survey_options(), submit_alumni_review(...) y public_alumni_reviews(...), abiertas a anon. Con la bandera
--     alumniReviews apagada en platform_settings no dan nada y rechazan el envío
--   - admin_list_alumni_reviews, admin_set_alumni_review_status y admin_remove_alumni_review, por course_admin_gate
--
-- Privacidad. El correo es opcional, solo lo lee el admin y no sale en ninguna lectura pública. Nada se publica solo, todo
-- nace en pending. Cada fila guarda cuándo aceptó que se publique y con qué versión del aviso. Para dar de baja a alguien
-- se borra la fila. El registro de Investigación vive en course_waitlist y se da de baja allá.
--
-- Freno de abuso. La liga se manda por difusión y muchos contestan desde la misma red de celular o la de su facultad, así
-- que el tope por huella es más alto que el del registro anticipado. alumni_review_limits en platform_settings, con
-- respaldo de 60 por huella y 2000 en total por hora. Lo que de verdad cuida la página es que un admin aprueba cada una.
-- El registro de Investigación conserva su propio tope por huella (waitlist_limits). Si lo rechaza, la reseña se guarda
-- igual y la respuesta lo dice, para que la página ofrezca registrarse después.
--
-- Es idempotente y no edita ni redefine nada anterior. Se corre después de 20270112000001_admin_as_instructor.sql. Nace
-- apagada, porque la bandera no existe en la base hasta que alguien la prenda

-- ===================================================================== Tablas
create table if not exists public.alumni_reviews (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 80),
  email_norm text check (email_norm is null or (
    char_length(email_norm) between 5 and 254
    and email_norm = lower(btrim(email_norm))
    and email_norm ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]{2,}$')),
  -- Quién le dio clase, uno o los dos. Sumar un tutor es cambiar este check y ALUMNI_TEACHERS en la app
  teachers text[] not null check (
    cardinality(teachers) between 1 and 2 and teachers <@ array['joss_millet', 'paco_aviles']),
  rating smallint not null check (rating between 1 and 5),
  body text not null check (char_length(body) between 10 and 500),
  research_interest boolean not null default false,
  status text not null default 'pending' check (status in ('pending', 'published', 'hidden')),
  reviewed_at timestamptz,
  reviewed_by uuid references auth.users (id) on delete set null,
  consent_at timestamptz not null,
  privacy_version text not null check (char_length(privacy_version) <= 20),
  created_at timestamptz not null default now()
);
-- Dos toques al botón o un reenvío de lo mismo no crean otra
create unique index if not exists alumni_reviews_same_answer on public.alumni_reviews (lower(name), md5(body));
create index if not exists alumni_reviews_by_status on public.alumni_reviews (status, created_at desc, id);
alter table public.alumni_reviews enable row level security;
revoke all on public.alumni_reviews from public, anon, authenticated, service_role;

create table if not exists public.alumni_review_subjects (
  review_id uuid not null references public.alumni_reviews (id) on delete cascade,
  subject_id uuid not null references public.subjects (id) on delete cascade,
  primary key (review_id, subject_id)
);
create index if not exists alumni_review_subjects_by_subject on public.alumni_review_subjects (subject_id);
alter table public.alumni_review_subjects enable row level security;
revoke all on public.alumni_review_subjects from public, anon, authenticated, service_role;

create table if not exists public.alumni_review_attempts (
  id bigint generated always as identity primary key,
  ip_hash text not null check (char_length(ip_hash) <= 64),
  created_at timestamptz not null default now()
);
create index if not exists alumni_review_attempts_recent on public.alumni_review_attempts (created_at desc);
create index if not exists alumni_review_attempts_ip on public.alumni_review_attempts (ip_hash, created_at desc);
alter table public.alumni_review_attempts enable row level security;
revoke all on public.alumni_review_attempts from public, anon, authenticated, service_role;
revoke all on sequence public.alumni_review_attempts_id_seq from public, anon, authenticated, service_role;

insert into public.platform_settings (key, value)
  values ('alumni_review_limits', '{"perIpPerHour": 60, "globalPerHour": 2000}'::jsonb)
  on conflict (key) do nothing;

-- ===================================================================== Ayudas internas
create or replace function public.alumni_reviews_enabled() returns boolean
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_on boolean;
begin
  begin
    select (value ->> 'alumniReviews')::boolean into v_on
      from public.platform_settings where key = 'feature_flags';
  exception when others then
    v_on := false;
  end;
  return coalesce(v_on, false);
end;
$$;

create or replace function public.alumni_review_limits(out per_ip_max integer, out global_max integer)
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v jsonb;
begin
  per_ip_max := 60;
  global_max := 2000;
  select value into v from public.platform_settings where key = 'alumni_review_limits';
  if jsonb_typeof(v -> 'perIpPerHour') = 'number' and (v ->> 'perIpPerHour')::numeric between 1 and 1000 then
    per_ip_max := (v ->> 'perIpPerHour')::numeric::integer;
  end if;
  if jsonb_typeof(v -> 'globalPerHour') = 'number' and (v ->> 'globalPerHour')::numeric between 1 and 100000 then
    global_max := (v ->> 'globalPerHour')::numeric::integer;
  end if;
end;
$$;

-- Las materias que se pueden marcar. Las publicadas y las ocultas, porque un exalumno pudo tomar una que hoy no está en la
-- tienda. Sin los borradores ni las de prueba del equipo (slug prueba-...). La reseña sale cuando la materia se publica
create or replace function public.alumni_survey_subject(p_subject uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1 from public.subjects s
    where s.id = p_subject and s.status in ('published', 'hidden') and s.slug not like 'prueba-%')
$$;

-- ===================================================================== Lo público
-- Lo que la encuesta necesita para pintarse. El descuento es el que public_upcoming_courses todavía anuncia, así que
-- llega en 0 cuando ya no quedan códigos y la encuesta deja de ofrecerlo
create or replace function public.alumni_survey_options() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_subjects jsonb;
  v_pct integer;
  v_open boolean;
begin
  if not public.alumni_reviews_enabled() then
    return jsonb_build_object('open', false, 'subjects', '[]'::jsonb, 'researchOpen', false, 'researchDiscountPct', 0);
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'title', s.title) order by s.title), '[]'::jsonb)
    into v_subjects
    from public.subjects s
   where public.alumni_survey_subject(s.id);
  select c.discount_pct into v_pct from public.public_upcoming_courses() c where c.slug = 'investigacion';
  v_open := found;
  return jsonb_build_object(
    'open', true, 'subjects', v_subjects, 'researchOpen', v_open, 'researchDiscountPct', coalesce(v_pct, 0));
end;
$$;

-- El envío. Contesta {ok: true, research: none | joined | failed}
--   22023  un dato no cumple
--   P0002  la encuesta está cerrada
--   54000  demasiados intentos
create or replace function public.submit_alumni_review(
  p_name text, p_email text, p_teachers text[], p_subjects uuid[], p_rating integer, p_body text,
  p_research boolean, p_consent boolean, p_privacy_version text
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_name text;
  v_email text;
  v_body text;
  v_teachers text[];
  v_subjects uuid[];
  v_privacy text := btrim(coalesce(p_privacy_version, ''));
  v_research boolean := coalesce(p_research, false);
  v_hash text;
  v_limits record;
  v_id uuid;
  v_outcome text := 'none';
begin
  if not public.alumni_reviews_enabled() then
    raise exception 'La encuesta está cerrada' using errcode = 'P0002';
  end if;
  if p_consent is distinct from true then
    raise exception 'Hace falta aceptar que se publique la reseña' using errcode = '22023';
  end if;
  if v_privacy !~ '^\d{4}-\d{2}-\d{2}[a-z]?$' then
    raise exception 'La versión del aviso de privacidad no es válida' using errcode = '22023';
  end if;

  -- Fuera los caracteres de control y los de formato que no se ven, como en el registro anticipado. El largo se revisa
  -- antes, para no limpiar un texto enorme
  if char_length(coalesce(p_name, '')) > 500 or char_length(coalesce(p_body, '')) > 2000 then
    raise exception 'El texto es demasiado largo' using errcode = '22023';
  end if;
  v_name := btrim(regexp_replace(regexp_replace(regexp_replace(coalesce(p_name, ''),
    '[​-‏‪-‮⁦-⁩]', '', 'g'), '[[:cntrl:]]', ' ', 'g'), '\s+', ' ', 'g'));
  if char_length(v_name) not between 1 and 80 or not public.survey_comment_ok(v_name) then
    raise exception 'Escribe tu nombre, hasta 80 letras y sin correo ni teléfono' using errcode = '22023';
  end if;
  -- La reseña conserva sus saltos de línea
  v_body := btrim(regexp_replace(replace(coalesce(p_body, ''), E'\r\n', E'\n'),
    '[\u0001-\u0009\u000B-\u001F\u007F​-‏‪-‮⁦-⁩]', '', 'g'), E' \n');
  if char_length(v_body) not between 10 and 500 or not public.survey_comment_ok(v_body) then
    raise exception 'La reseña va de 10 a 500 letras, sin correo ni teléfono' using errcode = '22023';
  end if;
  if p_rating is null or p_rating not between 1 and 5 then
    raise exception 'La calificación va de 1 a 5' using errcode = '22023';
  end if;

  v_email := nullif(lower(btrim(coalesce(p_email, ''))), '');
  if v_email is not null
     and (char_length(v_email) > 254 or v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]{2,}$') then
    raise exception 'Escribe un correo válido o déjalo vacío' using errcode = '22023';
  end if;
  if v_research and v_email is null then
    raise exception 'Para Investigación hace falta un correo' using errcode = '22023';
  end if;

  select array_agg(distinct x order by x) into v_teachers from unnest(p_teachers) as x;
  if v_teachers is null or not v_teachers <@ array['joss_millet', 'paco_aviles'] then
    raise exception 'Marca quién te dio clase' using errcode = '22023';
  end if;
  if coalesce(cardinality(p_subjects), 0) not between 1 and 20 then
    raise exception 'Marca las materias que tomaste' using errcode = '22023';
  end if;
  select array_agg(distinct x) into v_subjects from unnest(p_subjects) as x;
  if exists (select 1 from unnest(v_subjects) as x where x is null or not public.alumni_survey_subject(x)) then
    raise exception 'Una de las materias ya no está disponible' using errcode = '22023';
  end if;

  -- Freno de abuso, con un lock por huella para que dos envíos a la vez no se salten el conteo
  delete from public.alumni_review_attempts where created_at < now() - interval '2 days';
  v_hash := public.course_waitlist_ip_hash();
  perform pg_advisory_xact_lock(hashtext('alumni:' || v_hash));
  select * into v_limits from public.alumni_review_limits();
  if (select count(*) from public.alumni_review_attempts a
        where a.ip_hash = v_hash and a.created_at > now() - interval '1 hour') >= v_limits.per_ip_max
     or (select count(*) from public.alumni_review_attempts a
        where a.created_at > now() - interval '1 hour') >= v_limits.global_max then
    raise exception 'Demasiados intentos. Prueba de nuevo más tarde' using errcode = '54000';
  end if;
  insert into public.alumni_review_attempts (ip_hash) values (v_hash);

  insert into public.alumni_reviews (
    name, email_norm, teachers, rating, body, research_interest, consent_at, privacy_version)
    values (v_name, v_email, v_teachers, p_rating::smallint, v_body, v_research, now(), v_privacy)
    on conflict (lower(name), md5(body)) do nothing
    returning id into v_id;
  if v_id is not null then
    insert into public.alumni_review_subjects (review_id, subject_id) select v_id, x from unnest(v_subjects) as x;
  end if;

  -- El registro de Investigación es el de siempre, con su tope de códigos y su correo. Un fallo ahí no tira la reseña
  if v_research then
    begin
      perform public.join_course_waitlist(
        'investigacion', v_name, v_email, 'other', 'Encuesta de exalumnos', null, true, v_privacy, null);
      v_outcome := 'joined';
    exception when others then
      v_outcome := 'failed';
    end;
  end if;
  return jsonb_build_object('ok', true, 'research', v_outcome);
end;
$$;

-- Las publicadas de una materia publicada, las más recientes primero. Sin correo
create or replace function public.public_alumni_reviews(p_subject uuid, p_limit integer default 30)
returns table (display_name text, teachers text[], rating integer, body text, created_at timestamptz)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
begin
  if not public.alumni_reviews_enabled() then
    return;
  end if;
  return query
    select r.name, r.teachers, r.rating::integer, r.body, r.created_at
    from public.alumni_reviews r
    join public.alumni_review_subjects rs on rs.review_id = r.id
    join public.subjects s on s.id = rs.subject_id
    where rs.subject_id = p_subject and r.status = 'published' and s.status = 'published'
    order by r.created_at desc, r.id
    limit least(greatest(coalesce(p_limit, 30), 1), 100);
end;
$$;

-- ===================================================================== Admin
create or replace function public.admin_list_alumni_reviews(
  p_status text default 'pending', p_limit integer default 25, p_offset integer default 0)
returns table (
  id uuid, display_name text, email text, teachers text[], subjects text[], rating integer, body text,
  research boolean, status text, created_at timestamptz, total bigint
)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
begin
  perform public.course_admin_gate();
  return query
    select r.id, r.name, r.email_norm, r.teachers,
      coalesce((select array_agg(s.title order by s.title) from public.alumni_review_subjects rs
                  join public.subjects s on s.id = rs.subject_id where rs.review_id = r.id), '{}'::text[]),
      r.rating::integer, r.body, r.research_interest, r.status, r.created_at, count(*) over ()
    from public.alumni_reviews r
    where p_status is null or r.status = p_status
    order by r.created_at desc, r.id
    limit least(greatest(coalesce(p_limit, 25), 1), 200)
    offset greatest(coalesce(p_offset, 0), 0);
end;
$$;

-- Publica, aparta o regresa a por revisar. Contesta si algo cambió
create or replace function public.admin_set_alumni_review_status(p_id uuid, p_status text) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.course_admin_gate();
  if p_status is null or p_status not in ('pending', 'published', 'hidden') then
    raise exception 'Ese estado no existe' using errcode = '22023';
  end if;
  update public.alumni_reviews r
     set status = p_status, reviewed_at = now(), reviewed_by = auth.uid()
   where r.id = p_id and r.status <> p_status;
  return found;
end;
$$;

-- Borra una reseña a petición de su titular, con sus materias y su correo
create or replace function public.admin_remove_alumni_review(p_id uuid) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.course_admin_gate();
  delete from public.alumni_reviews where id = p_id;
  return found;
end;
$$;

-- ===================================================================== Permisos
revoke all on function public.alumni_reviews_enabled() from public, anon, authenticated, service_role;
revoke all on function public.alumni_review_limits() from public, anon, authenticated, service_role;
revoke all on function public.alumni_survey_subject(uuid) from public, anon, authenticated, service_role;

revoke all on function public.alumni_survey_options() from public, anon, authenticated, service_role;
grant execute on function public.alumni_survey_options() to anon, authenticated;
revoke all on function public.submit_alumni_review(text, text, text[], uuid[], integer, text, boolean, boolean, text)
  from public, anon, authenticated, service_role;
grant execute on function public.submit_alumni_review(text, text, text[], uuid[], integer, text, boolean, boolean, text)
  to anon, authenticated;
revoke all on function public.public_alumni_reviews(uuid, integer) from public, anon, authenticated, service_role;
grant execute on function public.public_alumni_reviews(uuid, integer) to anon, authenticated;

revoke all on function public.admin_list_alumni_reviews(text, integer, integer) from public, anon, authenticated, service_role;
grant execute on function public.admin_list_alumni_reviews(text, integer, integer) to authenticated;
revoke all on function public.admin_set_alumni_review_status(uuid, text) from public, anon, authenticated, service_role;
grant execute on function public.admin_set_alumni_review_status(uuid, text) to authenticated;
revoke all on function public.admin_remove_alumni_review(uuid) from public, anon, authenticated, service_role;
grant execute on function public.admin_remove_alumni_review(uuid) to authenticated;
