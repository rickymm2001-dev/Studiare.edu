-- Cuántas veces sirve el código del registro anticipado, aparte de a cuántas personas se les manda
-- (docs/REGISTRO_ANTICIPADO.md). Ricardo pidió el 15 de diciembre de 2026 mandarlo sin límite y que solo sirva 50 veces.
--
-- Qué agrega
--   - upcoming_courses.early_code_max_uses. Lo que anuncia el correo. Vacío deja el texto como estaba, con early_code_limit
--   - join_course_waitlist pone ese número en el correo como maxUses. Lo demás queda igual
--
-- Este número solo se anuncia. Quien cuenta los usos es el cupón, que se crea con ese mismo tope cuando el curso abra
--
-- El orden con send-emails no importa. La plantilla anterior ignora maxUses, y la nueva acepta un correo sin él
--
-- Es idempotente. No edita las migraciones anteriores

alter table public.upcoming_courses
  add column if not exists early_code_max_uses integer
    check (early_code_max_uses is null or early_code_max_uses > 0);

-- Investigación. Para todos los que se registren, con 50 usos
update public.upcoming_courses set early_code_limit = null, early_code_max_uses = 50
 where slug = 'investigacion' and early_code_max_uses is null;

-- La misma de 20270111000004, con la misma firma y por eso los mismos permisos. Solo agrega maxUses al correo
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

  -- El código anticipado. Solo cuenta si el curso tiene código y descuento. Sin tope siempre hay lugar. Un correo que ya
  -- estaba no gasta lugar. El lugar se aparta con un update que solo pasa si quedan, así dos altas a la vez no se llevan
  -- el mismo
  v_configured := v_course.early_code is not null and v_course.discount_pct > 0;
  if v_configured and not exists (
       select 1 from public.course_waitlist w
        where w.upcoming_course_id = v_course.id and w.email_norm = v_email) then
    update public.upcoming_courses c
       set early_codes_sent = c.early_codes_sent + 1
     where c.id = v_course.id and (c.early_code_limit is null or c.early_codes_sent < c.early_code_limit);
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
          'codeLimit', v_course.early_code_limit,
          'maxUses', v_course.early_code_max_uses))
      on conflict (dedupe_key) do nothing;
  end if;

  return jsonb_build_object('ok', true);
end;
$$;
