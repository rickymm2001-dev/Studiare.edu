-- Registro anticipado de los cursos próximos (Investigación). Pedido de Ricardo, docs/REGISTRO_ANTICIPADO.md.
--
-- Qué agrega
--   - upcoming_courses. Los cursos anunciados que todavía no abren. Slug, título, descripción corta, orden, si se lista,
--     y la oferta del registro anticipado (discount_pct, discount_days) con su texto de condiciones (terms). El
--     porcentaje, la vigencia y las condiciones viven aquí y nunca en el código del cliente. Se siembra una fila,
--     investigacion, con 15 por ciento, 14 días y un texto sobrio que no promete mecánica que no existe. Cerrada a la
--     API. Por ahora la escribe el admin en el editor SQL. Las condiciones finales las decide Ricardo y se escriben en terms
--   - course_waitlist. Quién se registró. Nombre, correo normalizado, interés (lista cerrada), etapa, semestre,
--     universidad y especialidad de interés opcionales,
--     consentimiento con su hora y la versión del aviso de privacidad, la cuenta si había sesión, el código de
--     invitación con el que llegó (solo el texto, sin resolverlo) y la oferta que se le prometió en ese momento.
--     Un registro por correo y curso. Cerrada a la API, sin políticas
--   - course_waitlist_attempts. Cuántas altas llegaron y de qué huella de IP, solo para frenar abuso. Se limpia sola
--   - La bandera courseWaitlist de platform_settings, clave feature_flags, que nace apagada por AUSENCIA. Esta
--     migración no escribe en feature_flags, así que el disparador platform_settings_mfa_guard no interviene. Se
--     prende a mano con el SQL de docs/REGISTRO_ANTICIPADO.md. Apagada, public_upcoming_courses no devuelve
--     nada y join_course_waitlist rechaza el alta
--   - waitlist_limits en platform_settings. Los topes del freno de abuso, con respaldo fijo en la función
--   - public_upcoming_courses(). Slug, título, descripción, oferta y condiciones de las filas listadas, solo con la bandera
--     prendida. La ejecutan anon y authenticated. Nada más sale
--   - join_course_waitlist(...). El alta. La ejecutan anon y authenticated. Contesta siempre {ok: true}, haya
--     existido ya el correo o no, para no revelar quién está registrado
--   - admin_list_waitlist, admin_waitlist_counts y admin_remove_waitlist_entry. Pasan por course_admin_gate
--     (admin o dueño con dispositivo activo). Sin execute para anon
--
-- Lo que NO hace. No cobra ni aplica ningún descuento, solo guarda la promesa (discount_pct y discount_days copiados
-- de la oferta al registrarse). No envía correos y no conecta ningún proveedor. Propuesta para después, ligada al
-- correo VERIFICADO de la cuenta, un solo uso, sin acumularse con otras promociones, vigente discount_days días desde
-- que abra el curso y aplicada solo en el servidor al abrir la orden. Nada de eso existe todavía
--
-- Privacidad. Los datos de course_waitlist (nombre y correo) nunca viajan al modelo de IA ni a la analítica. Para dar
-- de baja un registro a petición de su titular se borra la fila, con admin_remove_waitlist_entry o con delete en el editor
-- SQL. Es una lista de interés, no un libro contable, así que aquí sí se borra. No hay update desde ninguna función.
-- Borrar la cuenta (delete_my_account borra la fila de auth.users) se lleva en cascada el registro hecho con sesión
-- (user_id on delete cascade). delete_my_data, que conserva la cuenta, no toca esta tabla. Un registro hecho sin sesión
-- solo sale por la baja que pida su titular. El aviso de privacidad todavía no describe este tratamiento. Hay que
-- sumarlo y subir PRIVACY_NOTICE_VERSION antes de prender la bandera (docs/REGISTRO_ANTICIPADO.md)
--
-- Freno de abuso. El repo no tenía un patrón reutilizable para funciones abiertas a anon, así que este es propio. Cada
-- alta válida registra una huella y se rechaza con 54000 cuando en la última hora ya hay perIpPerHour intentos de esa
-- huella, o globalPerHour en total (platform_settings, clave waitlist_limits, respaldo 5 y 5000). La IP sale de
-- cf-connecting-ip, que pone Cloudflare y sobrescribe lo que mande el cliente, y si no existe del ÚLTIMO salto de
-- x-forwarded-for, que es el que agrega el proxy más cercano (el primero lo puede escribir el cliente). Se agrupa por
-- red (/24 en IPv4, /48 en IPv6) antes de sacar el sha256, así que nunca se guarda la IP en claro y cambiar de IP dentro de
-- la misma red no da un cupo nuevo. Un lock de transacción por huella evita que dos altas simultáneas se salten el
-- conteo. LÍMITE. Un atacante con muchas redes evita el tope por huella, y el tope global no es un corte barato (5000 por
-- hora) sino un respaldo contra una inundación. A lo más llena la tabla con correos inventados que se limpian por
-- curso. No es un captcha. Si hace falta más, va delante (Cloudflare o Turnstile), no aquí. La limpieza de huellas viejas
-- corre al entrar, antes de revisar la bandera, pero solo persiste cuando el alta llega al final, porque un error
-- deshace todo el renglón de la transacción
--
-- No redefine ninguna función de migraciones anteriores y no edita ninguna. Es idempotente. No depende de
-- 20261230000002_pro_ai.sql ni de ninguna otra migración de pregrado, solo de platform_settings y de course_admin_gate

-- ===================================================================== Cursos próximos
create table if not exists public.upcoming_courses (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{0,62}$'),
  title text not null check (char_length(title) between 1 and 120),
  blurb text not null default '' check (char_length(blurb) <= 400),
  sort integer not null default 0,
  is_listed boolean not null default true,
  -- La oferta del registro anticipado. Se copia a cada registro al momento de hacerlo
  discount_pct integer not null default 0 check (discount_pct between 0 and 100),
  discount_days integer not null default 0 check (discount_days between 0 and 365),
  created_at timestamptz not null default now()
);
-- Las condiciones del registro anticipado, en texto. Es lo único que muestra la página como condiciones. Vacío, la
-- página no muestra bloque de condiciones
alter table public.upcoming_courses add column if not exists terms text not null default '' check (char_length(terms) <= 1000);
alter table public.upcoming_courses enable row level security;
revoke all on public.upcoming_courses from public, anon, authenticated, service_role;

insert into public.upcoming_courses (slug, title, blurb, sort, is_listed, discount_pct, discount_days, terms)
  values (
    'investigacion',
    'Investigación',
    'Metodología, protocolo y publicación, pensado para estudiantes de medicina.',
    100, true, 15, 14,
    'Registrarte no cuesta nada y no te obliga a comprar. Cuando el curso abra te avisaremos por correo con tu descuento de registro anticipado y sus condiciones.')
  on conflict (slug) do nothing;

-- ===================================================================== Registros
create table if not exists public.course_waitlist (
  id uuid primary key default gen_random_uuid(),
  upcoming_course_id uuid not null references public.upcoming_courses (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  email_norm text not null check (
    char_length(email_norm) between 5 and 254
    and email_norm = lower(btrim(email_norm))
    and email_norm ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]{2,}$'),
  -- Las cinco razones que eligió Ricardo, en el orden en que se ven. Para mi tesis, para publicar y crecer mi
  -- currículum, para la residencia, por gusto y otro
  interest text not null check (interest in ('thesis', 'publish', 'residency_cv', 'personal', 'other')),
  interest_other text check (
    interest_other is null or (interest = 'other' and char_length(interest_other) between 1 and 200)),
  stage text check (stage is null or stage in (
    'basic_sciences', 'clinical', 'internship', 'social_service', 'general_physician', 'resident')),
  -- Datos opcionales para segmentar. Semestre, universidad y especialidad de interés
  semester smallint check (semester is null or semester between 1 and 12),
  university text check (university is null or char_length(university) between 1 and 120),
  specialty text check (specialty is null or specialty in (
    'undecided', 'internal_medicine', 'general_surgery', 'pediatrics', 'gynecology_obstetrics', 'family_medicine',
    'anesthesiology', 'emergency_medicine', 'radiology', 'psychiatry', 'orthopedics', 'ophthalmology', 'dermatology',
    'urology', 'other')),
  specialty_other text check (
    specialty_other is null or (specialty = 'other' and char_length(specialty_other) between 1 and 80)),
  consent_at timestamptz not null,
  privacy_version text check (privacy_version is null or char_length(privacy_version) <= 40),
  user_id uuid references auth.users (id) on delete cascade,
  referral_code text check (referral_code is null or char_length(referral_code) between 1 and 64),
  -- La promesa que se le hizo, copiada de la oferta al registrarse
  discount_pct integer not null check (discount_pct between 0 and 100),
  discount_days integer not null check (discount_days between 0 and 365),
  created_at timestamptz not null default now(),
  unique (upcoming_course_id, email_norm)
);
-- Si la tabla ya existía con la llave foránea anterior (on delete set null), se cambia a cascade, para que borrar la
-- cuenta borre también su registro. Idempotente
alter table public.course_waitlist drop constraint if exists course_waitlist_user_id_fkey;
alter table public.course_waitlist add constraint course_waitlist_user_id_fkey
  foreign key (user_id) references auth.users (id) on delete cascade;
create index if not exists course_waitlist_by_course on public.course_waitlist (upcoming_course_id, created_at desc, id);
alter table public.course_waitlist enable row level security;
revoke all on public.course_waitlist from public, anon, authenticated, service_role;

-- ===================================================================== Intentos, para el freno de abuso
create table if not exists public.course_waitlist_attempts (
  id bigint generated always as identity primary key,
  ip_hash text not null check (char_length(ip_hash) <= 64),
  created_at timestamptz not null default now()
);
create index if not exists course_waitlist_attempts_recent on public.course_waitlist_attempts (created_at desc);
create index if not exists course_waitlist_attempts_ip on public.course_waitlist_attempts (ip_hash, created_at desc);
alter table public.course_waitlist_attempts enable row level security;
revoke all on public.course_waitlist_attempts from public, anon, authenticated, service_role;
revoke all on sequence public.course_waitlist_attempts_id_seq from public, anon, authenticated, service_role;

insert into public.platform_settings (key, value)
  values ('waitlist_limits', '{"perIpPerHour": 5, "globalPerHour": 5000}'::jsonb)
  on conflict (key) do nothing;

-- ===================================================================== Ayudas internas
-- Si la bandera courseWaitlist está prendida en el servidor. Apagada o ausente, no hay lista ni alta
create or replace function public.course_waitlist_enabled() returns boolean
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_on boolean;
begin
  begin
    select (value ->> 'courseWaitlist')::boolean into v_on
      from public.platform_settings where key = 'feature_flags';
  exception when others then
    v_on := false;
  end;
  return coalesce(v_on, false);
end;
$$;

-- Los topes por hora. Si el ajuste falta o no se entiende, 5 por huella y 5000 en total
create or replace function public.course_waitlist_limits(out per_ip_max integer, out global_max integer)
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v jsonb;
begin
  per_ip_max := 5;
  global_max := 5000;
  begin
    select value into v from public.platform_settings where key = 'waitlist_limits';
    if jsonb_typeof(v -> 'perIpPerHour') = 'number' and (v ->> 'perIpPerHour')::numeric between 1 and 1000 then
      per_ip_max := (v ->> 'perIpPerHour')::numeric::integer;
    end if;
    if jsonb_typeof(v -> 'globalPerHour') = 'number' and (v ->> 'globalPerHour')::numeric between 1 and 100000 then
      global_max := (v ->> 'globalPerHour')::numeric::integer;
    end if;
  exception when others then
    per_ip_max := 5;
    global_max := 5000;
  end;
end;
$$;

-- La huella de quien llama. La IP sale de cf-connecting-ip (la pone Cloudflare y pisa lo que mande el cliente) y, si
-- no existe, del último salto de x-forwarded-for (el que agrega el proxy más cercano). Se agrupa por red, /24 en IPv4
-- y /48 en IPv6, y se saca el sha256. Sin cabeceras o con una IP que no se entiende, una huella fija
create or replace function public.course_waitlist_ip_hash() returns text
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_headers jsonb;
  v_ip text;
  v_hops text[];
  v_inet inet;
  v_net text;
begin
  begin
    v_headers := coalesce(nullif(current_setting('request.headers', true), '')::jsonb, '{}'::jsonb);
  exception when others then
    v_headers := '{}'::jsonb;
  end;
  v_ip := left(btrim(coalesce(v_headers ->> 'cf-connecting-ip', '')), 100);
  if v_ip = '' then
    v_hops := string_to_array(coalesce(v_headers ->> 'x-forwarded-for', ''), ',');
    v_ip := left(btrim(coalesce(v_hops[cardinality(v_hops)], '')), 100);
  end if;
  v_net := 'sin-ip';
  begin
    v_inet := v_ip::inet;
    if family(v_inet) = 4 then
      v_net := network(set_masklen(v_inet, 24))::text;
    else
      v_net := network(set_masklen(v_inet, 48))::text;
    end if;
  exception when others then
    v_net := 'sin-ip';
  end;
  return encode(sha256(convert_to(v_net, 'UTF8')), 'hex');
end;
$$;

-- ===================================================================== Lo público
create or replace function public.public_upcoming_courses()
returns table (slug text, title text, blurb text, discount_pct integer, discount_days integer, terms text)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
begin
  if not public.course_waitlist_enabled() then
    return;
  end if;
  return query
    select c.slug, c.title, c.blurb, c.discount_pct, c.discount_days, c.terms
    from public.upcoming_courses c
    where c.is_listed
    order by c.sort, c.title
    limit 20;
end;
$$;

-- El alta. Siempre contesta {ok: true} cuando pasa las reglas, exista ya el correo o no
--   22023  falta el consentimiento, la versión del aviso no tiene la forma esperada o una entrada no es válida
--   P0002  la bandera está apagada o el curso no está listado
--   54000  demasiados intentos
create or replace function public.join_course_waitlist(
  p_slug text, p_name text, p_email text, p_interest text, p_interest_other text, p_stage text,
  p_consent boolean, p_privacy_version text, p_referral_code text,
  p_semester integer default null, p_university text default null, p_specialty text default null,
  p_specialty_other text default null
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_course public.upcoming_courses%rowtype;
  v_name text;
  v_email text;
  v_other text;
  v_stage text;
  v_university text;
  v_specialty text;
  v_specialty_other text;
  v_privacy text;
  v_ref text;
  v_hash text;
  v_limits record;
begin
  -- Limpieza de huellas viejas, antes de revisar la bandera (persiste solo si el alta llega al final)
  delete from public.course_waitlist_attempts where created_at < now() - interval '2 days';
  if not public.course_waitlist_enabled() then
    raise exception 'El registro anticipado no está disponible' using errcode = 'P0002';
  end if;
  select * into v_course from public.upcoming_courses c where c.slug = lower(btrim(coalesce(p_slug, ''))) and c.is_listed;
  if not found then
    raise exception 'Este curso no está disponible para registro anticipado' using errcode = 'P0002';
  end if;
  if p_consent is distinct from true then
    raise exception 'Hace falta aceptar recibir correos sobre este curso' using errcode = '22023';
  end if;

  -- Fuera los caracteres de control y los de formato Unicode que no se ven (U+200B a U+200F, U+202A a U+202E, U+2066 a U+2069)
  v_name := btrim(regexp_replace(regexp_replace(regexp_replace(coalesce(p_name, ''),
    '[\u200B-\u200F\u202A-\u202E\u2066-\u2069]', '', 'g'), '[[:cntrl:]]', ' ', 'g'), '\s+', ' ', 'g'));
  if char_length(v_name) < 1 or char_length(v_name) > 120 then
    raise exception 'Escribe tu nombre (hasta 120 caracteres)' using errcode = '22023';
  end if;
  v_email := lower(btrim(coalesce(p_email, '')));
  if char_length(v_email) > 254 or v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]{2,}$' then
    raise exception 'Escribe un correo válido' using errcode = '22023';
  end if;
  if p_interest is null or p_interest not in ('thesis', 'publish', 'residency_cv', 'personal', 'other') then
    raise exception 'Elige para qué te interesa el curso' using errcode = '22023';
  end if;
  v_other := null;
  if p_interest = 'other' then
    v_other := nullif(left(btrim(regexp_replace(regexp_replace(coalesce(p_interest_other, ''),
      '[\u200B-\u200F\u202A-\u202E\u2066-\u2069]', '', 'g'), '[[:cntrl:]]', ' ', 'g')), 200), '');
  end if;
  v_stage := nullif(btrim(coalesce(p_stage, '')), '');
  if v_stage is not null
     and v_stage not in ('basic_sciences', 'clinical', 'internship', 'social_service', 'general_physician', 'resident') then
    raise exception 'Elige una etapa de la lista o déjala vacía' using errcode = '22023';
  end if;
  if p_semester is not null and (p_semester < 1 or p_semester > 12) then
    raise exception 'Elige un semestre del 1 al 12 o déjalo vacío' using errcode = '22023';
  end if;
  -- La universidad es texto libre, y recibe la misma limpieza que el nombre. Vacía es que no quiso decirlo
  v_university := nullif(btrim(regexp_replace(regexp_replace(regexp_replace(coalesce(p_university, ''),
    '[\u200B-\u200F\u202A-\u202E\u2066-\u2069]', '', 'g'), '[[:cntrl:]]', ' ', 'g'), '\s+', ' ', 'g')), '');
  if v_university is not null and char_length(v_university) > 120 then
    raise exception 'Escribe tu universidad (hasta 120 caracteres)' using errcode = '22023';
  end if;
  v_specialty := nullif(btrim(coalesce(p_specialty, '')), '');
  if v_specialty is not null and v_specialty not in (
    'undecided', 'internal_medicine', 'general_surgery', 'pediatrics', 'gynecology_obstetrics', 'family_medicine',
    'anesthesiology', 'emergency_medicine', 'radiology', 'psychiatry', 'orthopedics', 'ophthalmology', 'dermatology',
    'urology', 'other') then
    raise exception 'Elige una especialidad de la lista o déjala vacía' using errcode = '22023';
  end if;
  -- El texto de la especialidad solo se guarda con Otra, con la limpieza del texto de Otro interés y recortado a 80
  v_specialty_other := null;
  if v_specialty = 'other' then
    v_specialty_other := nullif(left(btrim(regexp_replace(regexp_replace(coalesce(p_specialty_other, ''),
      '[\u200B-\u200F\u202A-\u202E\u2066-\u2069]', '', 'g'), '[[:cntrl:]]', ' ', 'g')), 80), '');
  end if;
  -- La versión del aviso no se acepta a ciegas. Tiene que tener la forma de las versiones del repo (2026-10-22b)
  v_privacy := btrim(coalesce(p_privacy_version, ''));
  if char_length(v_privacy) > 20 or v_privacy !~ '^\d{4}-\d{2}-\d{2}[a-z]?$' then
    raise exception 'La versión del aviso de privacidad no es válida' using errcode = '22023';
  end if;
  -- El código de invitación solo se guarda como texto, sin resolverlo. Uno raro se descarta sin error
  v_ref := nullif(btrim(coalesce(p_referral_code, '')), '');
  if v_ref is not null and (char_length(v_ref) > 64 or v_ref !~ '^[A-Za-z0-9_-]+$') then
    v_ref := null;
  end if;

  -- Freno de abuso. Una alta rechazada no deja rastro, porque el error deshace el renglón del intento
  v_hash := public.course_waitlist_ip_hash();
  -- Un alta a la vez por huella, para que dos simultáneas no se salten el conteo
  perform pg_advisory_xact_lock(hashtext(v_hash));
  select * into v_limits from public.course_waitlist_limits();
  if (select count(*) from public.course_waitlist_attempts a
        where a.ip_hash = v_hash and a.created_at > now() - interval '1 hour') >= v_limits.per_ip_max
     or (select count(*) from public.course_waitlist_attempts a
        where a.created_at > now() - interval '1 hour') >= v_limits.global_max then
    raise exception 'Demasiados intentos. Prueba de nuevo más tarde' using errcode = '54000';
  end if;
  insert into public.course_waitlist_attempts (ip_hash) values (v_hash);

  insert into public.course_waitlist (
    upcoming_course_id, name, email_norm, interest, interest_other, stage, semester, university, specialty,
    specialty_other, consent_at, privacy_version, user_id, referral_code, discount_pct, discount_days)
    values (
      v_course.id, v_name, v_email, p_interest, v_other, v_stage, p_semester::smallint, v_university, v_specialty,
      v_specialty_other, now(), v_privacy, auth.uid(), v_ref, v_course.discount_pct, v_course.discount_days)
    on conflict (upcoming_course_id, email_norm) do nothing;

  return jsonb_build_object('ok', true);
end;
$$;

-- ===================================================================== Admin
create or replace function public.admin_list_waitlist(p_slug text default null, p_limit integer default 50, p_offset integer default 0)
returns table (
  id uuid, slug text, name text, email text, interest text, interest_other text, stage text,
  semester smallint, university text, specialty text, specialty_other text,
  referral_code text, discount_pct integer, discount_days integer, created_at timestamptz
)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
begin
  perform public.course_admin_gate();
  return query
    select w.id, c.slug, w.name, w.email_norm, w.interest, w.interest_other, w.stage, w.semester,
      w.university, w.specialty, w.specialty_other, w.referral_code,
      w.discount_pct, w.discount_days, w.created_at
    from public.course_waitlist w
    join public.upcoming_courses c on c.id = w.upcoming_course_id
    where p_slug is null or c.slug = p_slug
    order by w.created_at desc, w.id
    limit greatest(1, least(coalesce(p_limit, 50), 200))
    offset greatest(0, coalesce(p_offset, 0));
end;
$$;

create or replace function public.admin_waitlist_counts(p_slug text default null) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_total bigint;
  v_interest jsonb;
  v_stage jsonb;
begin
  perform public.course_admin_gate();
  select count(*) into v_total
    from public.course_waitlist w join public.upcoming_courses c on c.id = w.upcoming_course_id
    where p_slug is null or c.slug = p_slug;
  select coalesce(jsonb_object_agg(t.k, t.n), '{}'::jsonb) into v_interest from (
    select w.interest as k, count(*) as n
      from public.course_waitlist w join public.upcoming_courses c on c.id = w.upcoming_course_id
      where p_slug is null or c.slug = p_slug
      group by w.interest) t;
  select coalesce(jsonb_object_agg(t.k, t.n), '{}'::jsonb) into v_stage from (
    select coalesce(w.stage, 'none') as k, count(*) as n
      from public.course_waitlist w join public.upcoming_courses c on c.id = w.upcoming_course_id
      where p_slug is null or c.slug = p_slug
      group by coalesce(w.stage, 'none')) t;
  return jsonb_build_object('total', v_total, 'byInterest', v_interest, 'byStage', v_stage);
end;
$$;

-- Da de baja un registro a petición de su titular. Borra la fila. Contesta si había algo que borrar
create or replace function public.admin_remove_waitlist_entry(p_id uuid) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_n integer;
begin
  perform public.course_admin_gate();
  delete from public.course_waitlist where id = p_id;
  get diagnostics v_n = row_count;
  return v_n > 0;
end;
$$;

-- ===================================================================== Permisos
revoke all on function public.course_waitlist_enabled() from public, anon, authenticated, service_role;
revoke all on function public.course_waitlist_limits() from public, anon, authenticated, service_role;
revoke all on function public.course_waitlist_ip_hash() from public, anon, authenticated, service_role;

revoke all on function public.public_upcoming_courses() from public, anon, authenticated, service_role;
grant execute on function public.public_upcoming_courses() to anon, authenticated;

revoke all on function public.join_course_waitlist(text, text, text, text, text, text, boolean, text, text, integer, text, text, text)
  from public, anon, authenticated, service_role;
grant execute on function public.join_course_waitlist(text, text, text, text, text, text, boolean, text, text, integer, text, text, text)
  to anon, authenticated;

revoke all on function public.admin_list_waitlist(text, integer, integer) from public, anon, authenticated, service_role;
grant execute on function public.admin_list_waitlist(text, integer, integer) to authenticated;
revoke all on function public.admin_waitlist_counts(text) from public, anon, authenticated, service_role;
grant execute on function public.admin_waitlist_counts(text) to authenticated;
revoke all on function public.admin_remove_waitlist_entry(uuid) from public, anon, authenticated, service_role;
grant execute on function public.admin_remove_waitlist_entry(uuid) to authenticated;
