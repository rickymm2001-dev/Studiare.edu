-- Código de descuento del registro anticipado (docs/REGISTRO_ANTICIPADO.md). Pedido de Ricardo del 14 de diciembre
-- de 2026. Quien se registra antes de que abra un curso próximo recibe por correo un código de descuento, mientras
-- queden lugares. El código es uno solo y se puede compartir. Cada cuenta lo usa una vez y deja de servir al llegar a
-- su tope de usos, que es lo que ya hacen los cupones (max_per_user y max_redemptions de 20270102000001_coupons.sql).
--
-- Qué agrega
--   - upcoming_courses.early_code, el código que se manda. Nace vacío y lo pone Ricardo. Sin código no se manda
--     ningún correo y todo sigue como antes
--   - upcoming_courses.early_code_limit, a cuántos registros se les manda el código, y early_codes_sent, a cuántos
--     ya se les apartó. El contador solo sube. Una baja no devuelve el lugar
--   - course_waitlist.early_code_at, cuándo se le apartó el código a ese registro
--   - email_outbox.recipient_waitlist. La cola ya podía escribirle a una cuenta o al equipo. Ahora también a un
--     registro anticipado, que quizá no tiene cuenta. La cola sigue sin guardar ninguna dirección
--   - waitlist_email_recipients, que saca la dirección del registro al momento de mandar. email_recipients no
--     cambia. El nombre que la persona escribió no viaja al correo
--   - El tipo de correo waitlist_early_code
--   - join_course_waitlist aparta el lugar y encola el correo. Sigue contestando {ok: true} siempre
--   - public_upcoming_courses deja de anunciar el descuento cuando ya no quedan lugares
--
-- El cupón con ese código se crea cuando el curso abre, con admin_create_coupon, porque lo que cubre un cupón se
-- fija al crearlo y la materia todavía no existe. El correo lo dice así.
--
-- Es idempotente y no edita las migraciones anteriores. Se corre después de 20270107000001_admin_access_gate.sql.
-- Vuelve a definir join_course_waitlist y public_upcoming_courses (20270101000001), con la misma firma, así sus
-- permisos no cambian. send-emails se vuelve a publicar con la plantilla y con waitlist_email_recipients

-- ===================================================================== Columnas
alter table public.upcoming_courses
  add column if not exists early_code text check (early_code is null or early_code ~ '^[A-Z0-9-]{4,32}$');
alter table public.upcoming_courses
  add column if not exists early_code_limit integer check (early_code_limit is null or early_code_limit > 0);
alter table public.upcoming_courses
  add column if not exists early_codes_sent integer not null default 0 check (early_codes_sent >= 0);
alter table public.course_waitlist add column if not exists early_code_at timestamptz;

-- El tope que pidió Ricardo para Investigación. Se cambia con un update, como el porcentaje
update public.upcoming_courses set early_code_limit = 50 where slug = 'investigacion' and early_code_limit is null;

-- ===================================================================== Tipo de correo
insert into public.email_kinds (kind, description) values
  ('waitlist_early_code', 'Código de descuento del registro anticipado, a quien se registra')
  on conflict (kind) do nothing;

-- ===================================================================== Cola
-- Un correo va a una cuenta, al equipo o a un registro anticipado. Exactamente uno de los tres. Al borrar el
-- registro (una baja) se va también su correo pendiente
alter table public.email_outbox
  add column if not exists recipient_waitlist uuid references public.course_waitlist (id) on delete cascade;
alter table public.email_outbox drop constraint if exists email_outbox_check;
alter table public.email_outbox drop constraint if exists email_outbox_one_recipient;
alter table public.email_outbox add constraint email_outbox_one_recipient
  check (num_nonnulls(recipient_user, recipient_role, recipient_waitlist) = 1);
create index if not exists email_outbox_waitlist on public.email_outbox (recipient_waitlist)
  where recipient_waitlist is not null;

-- ===================================================================== Destinatario
-- A quién va cada correo de un registro anticipado, solo con la llave de servicio. La dirección es la que la
-- persona escribió al registrarse, sin verificar. email_recipients (20261029000001) no cambia y no conoce estos
-- correos, así que send-emails toma su destinatario solo de aquí. No devuelve nombre, así el saludo del correo no
-- repite un texto escrito por un extraño
create or replace function public.waitlist_email_recipients(p_ids uuid[])
returns table (id uuid, emails text[])
language sql stable security definer set search_path = public, pg_temp as $$
  select o.id, array[w.email_norm]
  from public.email_outbox o
  join public.course_waitlist w on w.id = o.recipient_waitlist
  where o.id = any (coalesce(p_ids, '{}'::uuid[]))
$$;
revoke all on function public.waitlist_email_recipients(uuid[]) from public, anon, authenticated, service_role;
grant execute on function public.waitlist_email_recipients(uuid[]) to service_role;

-- ===================================================================== Lo público
-- Cuando ya no quedan lugares, la lista deja de anunciar el descuento, y las pantallas dejan de mencionarlo
create or replace function public.public_upcoming_courses()
returns table (slug text, title text, blurb text, discount_pct integer, discount_days integer, terms text)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
begin
  if not public.course_waitlist_enabled() then
    return;
  end if;
  return query
    select c.slug, c.title, c.blurb,
      case when c.early_code is not null and c.early_code_limit is not null
                and c.early_codes_sent >= c.early_code_limit then 0 else c.discount_pct end,
      case when c.early_code is not null and c.early_code_limit is not null
                and c.early_codes_sent >= c.early_code_limit then 0 else c.discount_days end,
      c.terms
    from public.upcoming_courses c
    where c.is_listed
    order by c.sort, c.title
    limit 20;
end;
$$;

-- ===================================================================== El alta
-- La misma de 20270101000001, más el lugar y el correo del código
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
  v_configured boolean;
  v_granted boolean := false;
  v_id uuid;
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

  -- El código anticipado. Solo cuenta si el curso tiene código, tope y descuento. Un correo que ya estaba no gasta
  -- lugar. El lugar se aparta con un update que solo pasa si quedan, así dos altas a la vez no se llevan el mismo
  v_configured := v_course.early_code is not null and v_course.early_code_limit is not null and v_course.discount_pct > 0;
  if v_configured and not exists (
       select 1 from public.course_waitlist w
        where w.upcoming_course_id = v_course.id and w.email_norm = v_email) then
    update public.upcoming_courses c
       set early_codes_sent = c.early_codes_sent + 1
     where c.id = v_course.id and c.early_codes_sent < c.early_code_limit;
    v_granted := found;
  end if;

  -- Con el código configurado, a quien ya no alcanzó lugar no se le guarda una oferta que no va a recibir
  insert into public.course_waitlist (
    upcoming_course_id, name, email_norm, interest, interest_other, stage, semester, university, specialty,
    specialty_other, consent_at, privacy_version, user_id, referral_code, discount_pct, discount_days, early_code_at)
    values (
      v_course.id, v_name, v_email, p_interest, v_other, v_stage, p_semester::smallint, v_university, v_specialty,
      v_specialty_other, now(), v_privacy, auth.uid(), v_ref,
      case when v_configured and not v_granted then 0 else v_course.discount_pct end,
      case when v_configured and not v_granted then 0 else v_course.discount_days end,
      case when v_granted then now() end)
    on conflict (upcoming_course_id, email_norm) do nothing
    returning id into v_id;

  if v_granted and v_id is null then
    -- Otra alta con el mismo correo ganó la carrera. Se devuelve el lugar
    update public.upcoming_courses c
       set early_codes_sent = greatest(c.early_codes_sent - 1, 0)
     where c.id = v_course.id;
  elsif v_granted then
    -- El correo con el código. La cola no guarda la dirección, solo a qué registro va. Ni el nombre viaja al correo
    insert into public.email_outbox (recipient_waitlist, kind, dedupe_key, data)
      values (
        v_id, 'waitlist_early_code', 'waitlist_early_code:' || v_id::text,
        jsonb_build_object(
          'title', replace(v_course.title, '@', ''),
          'slug', v_course.slug,
          'code', v_course.early_code,
          'discountPct', v_course.discount_pct,
          'codeLimit', v_course.early_code_limit))
      on conflict (dedupe_key) do nothing;
  end if;

  return jsonb_build_object('ok', true);
end;
$$;

-- ===================================================================== Comprobación
select
  (select count(*) from information_schema.columns
    where table_schema = 'public' and table_name = 'upcoming_courses'
      and column_name in ('early_code', 'early_code_limit', 'early_codes_sent')) as columnas_del_curso,
  exists (select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'email_outbox' and column_name = 'recipient_waitlist') as cola_con_registro,
  exists (select 1 from public.email_kinds where kind = 'waitlist_early_code') as tipo_de_correo;
