-- Los próximos cursos desde el panel del admin (docs/REGISTRO_ANTICIPADO.md). Hasta ahora se agregaban y cambiaban en el
-- editor SQL.
--
-- Qué agrega
--   - upcoming_courses.removed_at. Eliminar solo esconde el curso de la página y del panel. La fila y sus registros se quedan
--   - admin_list_upcoming, admin_create_upcoming, admin_update_upcoming, admin_set_upcoming_active y admin_remove_upcoming.
--     Piden sesión, admin y dispositivo activo, y dejan su renglón en la bitácora
--   - El slug sale del título al crear el curso y no cambia nunca, porque es la dirección de su página y va en los correos
--   - Un curso nuevo nace apagado. Sale en la página hasta que el admin lo activa
--   - join_course_waitlist. Un código sin tope (early_code_limit vacío) ahora se le manda a todos los que se registren. Antes
--     sin tope no se mandaba nada. Para no mandarlo basta con no poner código. public_upcoming_courses no cambia, porque ya
--     trataba así un curso sin tope
--
-- La lista de registros del admin ya se filtraba por curso (admin_list_waitlist y admin_waitlist_counts con p_slug), así que
-- no cambia. Los registros de un curso eliminado siguen saliendo en la lista completa
--
-- send-emails se vuelve a publicar antes de aplicar esto. La plantilla vieja rechaza un código sin tope
--
-- Es idempotente. No edita las migraciones anteriores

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
    from unnest(v_current || array['upcoming_created', 'upcoming_updated', 'upcoming_listed', 'upcoming_removed']) as x;
  alter table public.admin_course_actions drop constraint if exists admin_course_actions_action_check;
  execute format(
    'alter table public.admin_course_actions add constraint admin_course_actions_action_check check (action in (%s))',
    (select string_agg(quote_literal(x), ', ' order by x) from unnest(v_all) as x));
end $$;

-- ===================================================================== Columna
alter table public.upcoming_courses add column if not exists removed_at timestamptz;
alter table public.upcoming_courses drop constraint if exists upcoming_courses_removed_hidden;
alter table public.upcoming_courses add constraint upcoming_courses_removed_hidden
  check (removed_at is null or not is_listed);

-- ===================================================================== Ayudas internas
-- El slug de un título. Sin acentos, en minúsculas y con guiones, de hasta 50 letras
create or replace function public.upcoming_slug(p_title text) returns text
language sql immutable set search_path = public, pg_temp as $$
  select coalesce(nullif(btrim(left(btrim(regexp_replace(
    translate(lower(coalesce(p_title, '')), 'áàäâãéèëêíìïîóòöôõúùüûñç', 'aaaaaeeeeiiiiooooouuuunc'),
    '[^a-z0-9]+', '-', 'g'), '-'), 50), '-'), ''), 'curso')
$$;

-- Limpia y revisa lo que escribió el admin. Devuelve las columnas listas para guardar, con el código vacío como null.
-- p_old_code es el código que el curso ya tenía. Uno de antes, con guion o más largo, se puede dejar como está
create or replace function public.upcoming_fields(
  p_title text, p_blurb text, p_terms text, p_coupon_code text, p_discount_pct integer, p_discount_days integer,
  p_code_limit integer, p_old_code text
) returns table (title text, blurb text, terms text, code text)
language plpgsql immutable set search_path = public, pg_temp as $$
begin
  title := btrim(regexp_replace(regexp_replace(regexp_replace(coalesce(p_title, ''),
    '[\u200B-\u200F\u202A-\u202E\u2066-\u2069]', '', 'g'), '[[:cntrl:]]', ' ', 'g'), '\s+', ' ', 'g'));
  blurb := btrim(coalesce(p_blurb, ''), E' \t\r\n');
  terms := btrim(coalesce(p_terms, ''), E' \t\r\n');
  code := nullif(upper(btrim(coalesce(p_coupon_code, ''))), '');
  if char_length(title) not between 1 and 120 then
    raise exception 'Escribe el título, hasta 120 caracteres' using errcode = '22023';
  end if;
  if char_length(blurb) > 400 then
    raise exception 'La descripción lleva hasta 400 caracteres' using errcode = '22023';
  end if;
  if char_length(terms) > 1000 then
    raise exception 'Las condiciones llevan hasta 1000 caracteres' using errcode = '22023';
  end if;
  if code is not null and code is distinct from p_old_code and code !~ '^[A-Z0-9]{4,15}$' then
    raise exception 'El código lleva de 4 a 15 letras o números, sin espacios ni guiones' using errcode = '22023';
  end if;
  if p_discount_pct is null or p_discount_pct not between 0 and 100 then
    raise exception 'El descuento va de 0 a 100 por ciento' using errcode = '22023';
  end if;
  -- Es lo que acepta la plantilla del correo. Con 0 no habría nada que mandar
  if code is not null and p_discount_pct not between 1 and 99 then
    raise exception 'Con un código, el descuento va de 1 a 99 por ciento' using errcode = '22023';
  end if;
  if p_discount_days is null or p_discount_days not between 0 and 365 then
    raise exception 'Los días del descuento van de 0 a 365' using errcode = '22023';
  end if;
  if p_code_limit is not null and p_code_limit not between 1 and 100000 then
    raise exception 'El tope de personas va de 1 a 100000. Déjalo vacío para no poner tope' using errcode = '22023';
  end if;
  return next;
end;
$$;
revoke all on function public.upcoming_slug(text) from public, anon, authenticated, service_role;
revoke all on function public.upcoming_fields(text, text, text, text, integer, integer, integer, text)
  from public, anon, authenticated, service_role;

-- ===================================================================== La lista
-- Sin los eliminados, con los conteos de cada uno por interés y por etapa. Quien no dijo su etapa va en none
create or replace function public.admin_list_upcoming()
returns table (
  id uuid, slug text, title text, blurb text, terms text, active boolean, coupon_code text, discount_pct integer,
  discount_days integer, code_limit integer, codes_sent integer, registered bigint, interests jsonb, stages jsonb,
  created_at timestamptz
)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
begin
  perform public.course_admin_gate();
  return query
    select c.id, c.slug, c.title, c.blurb, c.terms, c.is_listed, c.early_code, c.discount_pct, c.discount_days,
      c.early_code_limit, c.early_codes_sent,
      (select count(*) from public.course_waitlist w where w.upcoming_course_id = c.id),
      (select coalesce(jsonb_object_agg(t.k, t.n), '{}'::jsonb) from (
        select w.interest as k, count(*) as n from public.course_waitlist w
          where w.upcoming_course_id = c.id group by w.interest) t),
      (select coalesce(jsonb_object_agg(t.k, t.n), '{}'::jsonb) from (
        select coalesce(w.stage, 'none') as k, count(*) as n from public.course_waitlist w
          where w.upcoming_course_id = c.id group by coalesce(w.stage, 'none')) t),
      c.created_at
    from public.upcoming_courses c
    where c.removed_at is null
    order by c.sort, c.title, c.id;
end;
$$;

-- ===================================================================== Escrituras
-- Crea un curso próximo, apagado y al final de la lista. Si el slug del título ya existe, aunque sea de uno eliminado, le
-- suma un número. Devuelve su id
create or replace function public.admin_create_upcoming(
  p_title text, p_blurb text default '', p_terms text default '', p_coupon_code text default '',
  p_discount_pct integer default 0, p_discount_days integer default 0, p_code_limit integer default null
) returns uuid
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  f record;
  v_base text;
  v_slug text;
  v_n integer := 1;
  v_id uuid;
begin
  perform public.course_admin_gate();
  select * into f from public.upcoming_fields(p_title, p_blurb, p_terms, p_coupon_code, p_discount_pct, p_discount_days,
    p_code_limit, null);
  perform pg_advisory_xact_lock(hashtext('studiare.upcoming_courses'));
  v_base := public.upcoming_slug(f.title);
  v_slug := v_base;
  while exists (select 1 from public.upcoming_courses c where c.slug = v_slug) loop
    v_n := v_n + 1;
    v_slug := v_base || '-' || v_n;
  end loop;
  insert into public.upcoming_courses (slug, title, blurb, terms, sort, is_listed, discount_pct, discount_days, early_code,
    early_code_limit)
    values (v_slug, f.title, f.blurb, f.terms, (select coalesce(max(c.sort), 0) + 10 from public.upcoming_courses c), false,
      p_discount_pct, p_discount_days, f.code, p_code_limit)
    returning id into v_id;
  perform public.log_course_action('upcoming_created', null, v_id::text, jsonb_build_object(
    'slug', v_slug, 'title', f.title, 'coupon_code', f.code, 'discount_pct', p_discount_pct,
    'discount_days', p_discount_days, 'code_limit', p_code_limit));
  return v_id;
end;
$$;

-- Guarda todos los campos del formulario. El slug no cambia. Cada registro conserva la oferta que se le prometió, y un correo
-- que ya estaba en la cola sale con el código de antes. Devuelve si algo cambió
create or replace function public.admin_update_upcoming(
  p_id uuid, p_title text, p_blurb text, p_terms text, p_coupon_code text, p_discount_pct integer, p_discount_days integer,
  p_code_limit integer
) returns boolean
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_old public.upcoming_courses%rowtype;
  v_new public.upcoming_courses%rowtype;
  f record;
begin
  perform public.course_admin_gate();
  select * into v_old from public.upcoming_courses c where c.id = p_id and c.removed_at is null for update;
  if not found then
    raise exception 'Ese curso no existe o ya se eliminó' using errcode = '22023';
  end if;
  select * into f from public.upcoming_fields(p_title, p_blurb, p_terms, p_coupon_code, p_discount_pct, p_discount_days,
    p_code_limit, v_old.early_code);
  update public.upcoming_courses c
    set title = f.title, blurb = f.blurb, terms = f.terms, early_code = f.code, discount_pct = p_discount_pct,
      discount_days = p_discount_days, early_code_limit = p_code_limit
    where c.id = p_id
    returning * into v_new;
  if v_new is not distinct from v_old then
    return false;
  end if;
  perform public.log_course_action('upcoming_updated', null, p_id::text, jsonb_build_object(
    'slug', v_new.slug, 'title', v_new.title,
    'before', jsonb_build_object('coupon_code', v_old.early_code, 'discount_pct', v_old.discount_pct,
      'discount_days', v_old.discount_days, 'code_limit', v_old.early_code_limit),
    'after', jsonb_build_object('coupon_code', v_new.early_code, 'discount_pct', v_new.discount_pct,
      'discount_days', v_new.discount_days, 'code_limit', v_new.early_code_limit),
    'texts_changed', (v_old.title, v_old.blurb, v_old.terms) is distinct from (v_new.title, v_new.blurb, v_new.terms)));
  return true;
end;
$$;

-- Activa o apaga un curso. Apagado no sale en la página ni recibe registros, y los que tiene se quedan. Devuelve si cambió
create or replace function public.admin_set_upcoming_active(p_id uuid, p_active boolean) returns boolean
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_old public.upcoming_courses%rowtype;
begin
  perform public.course_admin_gate();
  if p_active is null then
    raise exception 'Di si el curso se activa o se apaga' using errcode = '22023';
  end if;
  select * into v_old from public.upcoming_courses c where c.id = p_id and c.removed_at is null for update;
  if not found then
    raise exception 'Ese curso no existe o ya se eliminó' using errcode = '22023';
  end if;
  if v_old.is_listed = p_active then
    return false;
  end if;
  update public.upcoming_courses set is_listed = p_active where id = p_id;
  perform public.log_course_action('upcoming_listed', null, p_id::text,
    jsonb_build_object('slug', v_old.slug, 'active', p_active));
  return true;
end;
$$;

-- Lo quita de la página y del panel. No borra nada. Devuelve false si ya estaba eliminado
create or replace function public.admin_remove_upcoming(p_id uuid) returns boolean
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_old public.upcoming_courses%rowtype;
begin
  perform public.course_admin_gate();
  select * into v_old from public.upcoming_courses c where c.id = p_id for update;
  if not found then
    raise exception 'Ese curso no existe' using errcode = '22023';
  end if;
  if v_old.removed_at is not null then
    return false;
  end if;
  update public.upcoming_courses set is_listed = false, removed_at = now() where id = p_id;
  perform public.log_course_action('upcoming_removed', null, p_id::text, jsonb_build_object(
    'slug', v_old.slug, 'title', v_old.title,
    'registered', (select count(*) from public.course_waitlist w where w.upcoming_course_id = p_id)));
  return true;
end;
$$;

revoke all on function public.admin_list_upcoming() from public, anon, authenticated, service_role;
grant execute on function public.admin_list_upcoming() to authenticated;
revoke all on function public.admin_create_upcoming(text, text, text, text, integer, integer, integer)
  from public, anon, authenticated, service_role;
grant execute on function public.admin_create_upcoming(text, text, text, text, integer, integer, integer) to authenticated;
revoke all on function public.admin_update_upcoming(uuid, text, text, text, text, integer, integer, integer)
  from public, anon, authenticated, service_role;
grant execute on function public.admin_update_upcoming(uuid, text, text, text, text, integer, integer, integer) to authenticated;
revoke all on function public.admin_set_upcoming_active(uuid, boolean) from public, anon, authenticated, service_role;
grant execute on function public.admin_set_upcoming_active(uuid, boolean) to authenticated;
revoke all on function public.admin_remove_upcoming(uuid) from public, anon, authenticated, service_role;
grant execute on function public.admin_remove_upcoming(uuid) to authenticated;

-- ===================================================================== El alta
-- La misma de 20270108000001, con la misma firma y por eso los mismos permisos. Cambia una regla, el código sin tope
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
          'codeLimit', v_course.early_code_limit))
      on conflict (dedupe_key) do nothing;
  end if;

  return jsonb_build_object('ok', true);
end;
$$;
