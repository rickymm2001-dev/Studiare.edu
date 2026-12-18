-- Funciones, reglas y bitácora global del administrador (auditoría de paneles del 17 de diciembre de 2026).
--
-- El problema. El cajón de Configuración solo dejaba cambiar el registro, los correos y la regalía. Las banderas de
-- lanzamiento (platform_settings, clave feature_flags) y casi todas las reglas se cambiaban desde el editor SQL, y lo que
-- el panel sí escribía en platform_settings no dejaba rastro. La bitácora del panel (admin_course_actions) se guardaba
-- completa y solo se leía por persona, así que un cambio de precio, de cupón o de regalía no se veía en ninguna pantalla
--
-- Qué agrega
--   - Dos tipos nuevos en la bitácora del panel, feature_flag_set y setting_updated
--   - platform_settings_log, un disparador AFTER sobre platform_settings. Cada cambio hecho por una persona con sesión
--     por la API deja su renglón, lo haga por las funciones de aquí o por la escritura directa que ya usaba el panel
--     (registro abierto, correos, banco). Una bandera que cambia es un renglón feature_flag_set con su nombre. Otra
--     clave es un renglón setting_updated con los campos que cambiaron. Así cualquier vía deja exactamente un renglón,
--     igual que los disparadores de productos y precios de 20261219000001
--   - admin_set_feature_flag(p_flag, p_enabled). Prende o apaga UNA bandera de una lista cerrada (admin_panel_flags).
--     Cambia solo esa llave del objeto, con candado, así dos administradores no se pisan
--   - admin_update_setting(p_key, p_patch). Cambia campos de una regla de una lista cerrada de claves, cada una con su
--     esquema (admin_setting_rules). Campo que no está en el esquema, tipo que no toca o número fuera de su rango,
--     22023. Nunca escribe un json cualquiera. Los campos que no llegan se conservan
--   - admin_action_log(p_group, p_from, p_to, p_limit, p_offset). La bitácora global, solo lectura. Junta la bitácora
--     del panel (admin_course_actions, donde también escriben los instructores), los cambios de rol (role_audit) y los
--     de promotores (promoter_log), de lo más nuevo a lo más viejo, con filtro por tipo y por fechas (el día en la hora
--     de la plataforma) y por páginas. Dice quién por alias y rol, qué, cuándo y sobre qué
--
-- Reglas
--   - Las tres funciones del panel piden course_admin_gate (sesión, admin o dueño con su segundo factor y dispositivo
--     activo). Un alumno o un instructor reciben 42501 y sin sesión 28000
--   - La bitácora nunca lleva correos ni nombres. Del valor de un ajuste solo guarda números y sí o no. De cualquier otro
--     campo (un texto, una lista, un objeto) guarda solo que cambió, no su contenido. La lectura devuelve alias, nunca
--     correos, y quita la nota libre que algunas acciones guardan
--   - La bitácora solo se agrega. Aquí nada la edita ni la borra
--   - requireMfa no está en la lista de banderas del panel. La sigue cuidando platform_settings_mfa_guard y solo la
--     cambia el dueño. Las banderas que son solo del ENARM tampoco están
--   - Las claves de dinero (commissions, credits, billing_rules, course_checkout, plans) no están en la lista de reglas.
--     El panel las muestra en lectura. De course_cart entra solo maxItems. Sus mínimos de cobro y su tope de OXXO son
--     montos y siguen fuera, se cambian con Ricardo
--   - Los rangos de admin_setting_rules caben dentro de los que ya aceptan las funciones que leen cada regla
--     (device_rules, playback_binge_rules, course_refund_settings, course_waitlist_limits, alumni_review_limits y
--     course_cart_settings), así que un valor guardado desde el panel nunca cae al valor de respaldo. maxItems llega a
--     10 y no a los 50 que acepta course_cart_settings, porque la página no deja juntar más de 10 en el carrito
--   - course_expiry_emails.enabled prende el aviso por correo de que un acceso está por vencer
--     (20270121000008_expired_access.sql). Prenderlo manda correos a alumnos en cuanto su tarea diaria esté programada y
--     el envío de correos esté prendido, así que la página lo dice y pide confirmar antes de guardar. La base solo
--     valida que sea un sí o un no y deja el renglón en la bitácora
--
-- Lo que hay que saber
--   - La lista de banderas y los rangos se repiten en la página (src/features/admin/settings/flagCatalog.ts y
--     src/data/admin/settings/rules.ts). Una prueba unitaria lee este archivo y avisa si dejan de coincidir. Sumar una
--     bandera al panel es sumarla aquí con otra migración
--   - El disparador no deja renglón cuando escribe el editor SQL o la llave de servicio (sin sesión de la API), porque
--     la bitácora pide quién. Tampoco cuando el valor queda igual
--   - El plazo y el porcentaje de la devolución también están escritos en los textos legales. Cambiarlos aquí no
--     cambia esos textos
--
-- No redefine ninguna función anterior. Es idempotente. Sin datos, sin drop de tablas ni delete. Se corre después de
-- 20270120000001_playback_binge_alert.sql. No edita las migraciones anteriores

-- ===================================================================== Bitácora del admin
-- Se suman los dos tipos nuevos a los que ya existan en el CHECK, sin reemplazar la lista. Idempotente. Va antes del
-- disparador, que es quien los escribe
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
    from unnest(v_current || array['feature_flag_set', 'setting_updated']) as x;
  alter table public.admin_course_actions drop constraint if exists admin_course_actions_action_check;
  execute format(
    'alter table public.admin_course_actions add constraint admin_course_actions_action_check check (action in (%s))',
    (select string_agg(quote_literal(x), ', ') from unnest(v_all) as x)
  );
end $$;

-- ===================================================================== El rastro de platform_settings
-- Solo deja renglón lo que hace una persona con sesión por la API. Se mira el rol de la sesión (current_setting role, que
-- PostgREST fija con set local role), igual que platform_settings_mfa_guard, porque dentro de una función security
-- definer current_user ya es otro. Las migraciones, el editor SQL y la llave de servicio no dejan renglón
create or replace function public.platform_settings_log() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_actor uuid := auth.uid();
  v_key text;
  v_old jsonb;
  v_new jsonb;
  v_name text;
  v_a jsonb;
  v_b jsonb;
  v_changes jsonb := '{}'::jsonb;
  v_fields text[] := '{}';
  v_count integer := 0;
  v_detail jsonb;
begin
  if v_actor is null or coalesce(current_setting('role', true), '') <> 'authenticated' then
    return null;
  end if;
  if tg_op = 'DELETE' then
    v_key := old.key;
    v_old := old.value;
  elsif tg_op = 'INSERT' then
    v_key := new.key;
    v_new := new.value;
  else
    v_key := new.key;
    v_old := old.value;
    v_new := new.value;
  end if;
  if v_old is not distinct from v_new then
    return null;
  end if;
  -- Un valor que no es un objeto (registration_open es un sí o no) se trata como un objeto de un solo campo
  v_old := case when v_old is null then '{}'::jsonb when jsonb_typeof(v_old) = 'object' then v_old
    else jsonb_build_object('value', v_old) end;
  v_new := case when v_new is null then '{}'::jsonb when jsonb_typeof(v_new) = 'object' then v_new
    else jsonb_build_object('value', v_new) end;

  for v_name in
    select k from (select jsonb_object_keys(v_old) as k union select jsonb_object_keys(v_new)) u order by k
  loop
    v_a := v_old -> v_name;
    v_b := v_new -> v_name;
    if v_a is not distinct from v_b then
      continue;
    end if;
    v_count := v_count + 1;
    if v_key = 'feature_flags' then
      -- Un renglón por bandera. null es que el servidor ya no dice nada y vale el valor de fábrica de la página
      insert into public.admin_course_actions (actor_id, action, target_user, target_id, detail)
        values (v_actor, 'feature_flag_set', null, left(v_name, 60), jsonb_build_object(
          'enabled', case when jsonb_typeof(v_b) = 'boolean' then v_b else 'null'::jsonb end,
          'before', case when jsonb_typeof(v_a) = 'boolean' then v_a else 'null'::jsonb end));
    elsif v_count <= 20 then
      -- Solo números y sí o no viajan a la bitácora. De un texto, una lista o un objeto queda solo que cambió
      if coalesce(jsonb_typeof(v_a), 'null') in ('number', 'boolean', 'null')
         and coalesce(jsonb_typeof(v_b), 'null') in ('number', 'boolean', 'null') then
        v_changes := v_changes || jsonb_build_object(left(v_name, 60), jsonb_build_object(
          'from', coalesce(v_a, 'null'::jsonb), 'to', coalesce(v_b, 'null'::jsonb)));
      else
        v_fields := v_fields || left(v_name, 60);
      end if;
    end if;
  end loop;

  if v_key <> 'feature_flags' and v_count > 0 then
    v_detail := jsonb_build_object('changes', v_changes, 'fields', to_jsonb(v_fields), 'changed', v_count,
      'removed', tg_op = 'DELETE');
    if char_length(v_detail::text) > 1800 then
      v_detail := jsonb_build_object('changed', v_count, 'removed', tg_op = 'DELETE');
    end if;
    insert into public.admin_course_actions (actor_id, action, target_user, target_id, detail)
      values (v_actor, 'setting_updated', null, left(v_key, 80), v_detail);
  end if;
  return null;
end;
$$;

drop trigger if exists platform_settings_log on public.platform_settings;
create trigger platform_settings_log after insert or update or delete on public.platform_settings
  for each row execute function public.platform_settings_log();

-- ===================================================================== Las banderas que el panel cambia
-- Lista cerrada. Son las que aplican a pregrado. Fuera quedan requireMfa (solo el dueño), demoTools (la demostración) y
-- las que solo son del ENARM (demoBank, enarmArea, freeTrial, cashPasses, mercadoPago, paymentsTestMode, expressWallets,
-- cloudBank y medicalEnglish). La página tiene la misma lista y una prueba las compara
create or replace function public.admin_panel_flags() returns text[]
language sql immutable set search_path = public, pg_temp as $$
  select array[
    'googleSignIn', 'appleSignIn', 'guidedTour', 'emailReminders', 'deckCatalogCloud', 'productAnalytics',
    'errorMonitoring', 'courseArea', 'inviteArea', 'referralRewards', 'courseReviews', 'courseBooking',
    'courseSupport', 'coursePlans', 'courseCart', 'courseMercadoPago', 'courseWallets', 'instructorProfiles',
    'lessonTranscript', 'partialExam', 'blog', 'courseWaitlist', 'alumniReviews', 'fileCards', 'landingInstructors'
  ]::text[]
$$;

-- Prende o apaga una bandera. Devuelve el objeto de banderas como quedó. El renglón de la bitácora lo deja el disparador
create or replace function public.admin_set_feature_flag(p_flag text, p_enabled boolean) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_current jsonb;
  v_next jsonb;
begin
  perform public.course_admin_gate();
  if p_flag is null or not (p_flag = any (public.admin_panel_flags())) then
    raise exception 'Esa función no se cambia desde el panel' using errcode = '22023';
  end if;
  if p_enabled is null then
    raise exception 'Falta decir si la función queda prendida o apagada' using errcode = '22023';
  end if;
  -- Uno a la vez, para que dos cambios no se pisen
  perform pg_advisory_xact_lock(hashtext('studiare.platform_setting.feature_flags'));
  select s.value into v_current from public.platform_settings s where s.key = 'feature_flags' for update;
  if v_current is not null and jsonb_typeof(v_current) <> 'object' then
    raise exception 'Las funciones guardadas no se entienden. Hay que revisarlas en la base' using errcode = '22023';
  end if;
  v_next := coalesce(v_current, '{}'::jsonb) || jsonb_build_object(p_flag, p_enabled);
  if v_current is null or v_next <> v_current then
    insert into public.platform_settings (key, value, updated_at) values ('feature_flags', v_next, now())
      on conflict (key) do update set value = excluded.value, updated_at = excluded.updated_at;
  end if;
  return v_next;
end;
$$;

-- ===================================================================== Las reglas que el panel cambia
-- Lista cerrada de claves y, de cada una, sus campos con su tipo y su rango. La página tiene los mismos rangos y una
-- prueba los compara con este texto, así que el objeto va tal cual, sin cuentas
create or replace function public.admin_setting_rules() returns jsonb
language sql immutable set search_path = public, pg_temp as $$
  select '{
    "device_policy": {
      "requireCode": {"type": "boolean"},
      "blockSwitching": {"type": "boolean"},
      "releaseAlertAfter": {"type": "integer", "min": 1, "max": 50},
      "windowHours": {"type": "integer", "min": 1, "max": 168},
      "sessionChurnAfter": {"type": "integer", "min": 2, "max": 200},
      "manyDevicesAfter": {"type": "integer", "min": 2, "max": 50}
    },
    "playback_binge_policy": {
      "enabled": {"type": "boolean"},
      "windowHours": {"type": "integer", "min": 1, "max": 168},
      "minCourseLessons": {"type": "integer", "min": 3, "max": 500},
      "ratioPercent": {"type": "integer", "min": 20, "max": 100},
      "absoluteLessons": {"type": "integer", "min": 5, "max": 5000},
      "cooldownDays": {"type": "integer", "min": 1, "max": 90}
    },
    "course_refunds": {
      "windowDays": {"type": "integer", "min": 0, "max": 60},
      "maxWatchedPercent": {"type": "integer", "min": 1, "max": 100},
      "refundingStaleDays": {"type": "integer", "min": 1, "max": 30}
    },
    "waitlist_limits": {
      "perIpPerHour": {"type": "integer", "min": 1, "max": 1000},
      "globalPerHour": {"type": "integer", "min": 100, "max": 100000}
    },
    "alumni_review_limits": {
      "perIpPerHour": {"type": "integer", "min": 1, "max": 1000},
      "globalPerHour": {"type": "integer", "min": 100, "max": 100000}
    },
    "course_cart": {
      "maxItems": {"type": "integer", "min": 1, "max": 10}
    },
    "course_expiry_emails": {
      "enabled": {"type": "boolean"},
      "includeMigration": {"type": "boolean"}
    }
  }'::jsonb
$$;

-- Cambia campos de una regla. p_patch lleva solo los campos que cambian. Devuelve el valor como quedó. El renglón de la
-- bitácora lo deja el disparador. Guardar lo mismo no escribe nada
create or replace function public.admin_update_setting(p_key text, p_patch jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_rules jsonb;
  v_rule jsonb;
  v_field text;
  v_value jsonb;
  v_num numeric;
  v_clean jsonb := '{}'::jsonb;
  v_current jsonb;
  v_next jsonb;
begin
  perform public.course_admin_gate();
  v_rules := public.admin_setting_rules() -> coalesce(p_key, '');
  if v_rules is null then
    raise exception 'Ese ajuste no se cambia desde el panel' using errcode = '22023';
  end if;
  if p_patch is null or jsonb_typeof(p_patch) <> 'object' or p_patch = '{}'::jsonb then
    raise exception 'No llegó ningún cambio' using errcode = '22023';
  end if;
  for v_field, v_value in select e.key, e.value from jsonb_each(p_patch) e order by e.key loop
    v_rule := v_rules -> v_field;
    if v_rule is null then
      raise exception 'El campo % no existe en ese ajuste', left(v_field, 40) using errcode = '22023';
    end if;
    if v_rule ->> 'type' = 'boolean' then
      if jsonb_typeof(v_value) <> 'boolean' then
        raise exception 'El campo % es de sí o no', v_field using errcode = '22023';
      end if;
      v_clean := v_clean || jsonb_build_object(v_field, v_value);
    else
      if jsonb_typeof(v_value) <> 'number' then
        raise exception 'El campo % lleva un número entero', v_field using errcode = '22023';
      end if;
      v_num := (v_value #>> '{}')::numeric;
      if v_num <> trunc(v_num) or v_num < (v_rule ->> 'min')::numeric or v_num > (v_rule ->> 'max')::numeric then
        raise exception 'El campo % va de % a %, sin decimales', v_field, v_rule ->> 'min', v_rule ->> 'max'
          using errcode = '22023';
      end if;
      -- Se guarda como entero, sin punto. course_refund_settings lee windowDays con un cast a integer y 7.0 lo rompería
      v_clean := v_clean || jsonb_build_object(v_field, v_num::integer);
    end if;
  end loop;

  -- Uno a la vez por clave, para que dos cambios no se pisen
  perform pg_advisory_xact_lock(hashtext('studiare.platform_setting.' || p_key));
  select s.value into v_current from public.platform_settings s where s.key = p_key for update;
  if p_key = 'course_refunds' and (v_current is null or jsonb_typeof(v_current) <> 'object') then
    -- Esta regla lleva además la zona horaria y las formas de pago con transferencia a mano, que no se inventan aquí
    raise exception 'La política de devoluciones no está puesta en la base. Se pone con Ricardo' using errcode = '22023';
  end if;
  v_next := case when jsonb_typeof(v_current) = 'object' then v_current else '{}'::jsonb end || v_clean;
  if p_key in ('waitlist_limits', 'alumni_review_limits')
     and jsonb_typeof(v_next -> 'perIpPerHour') = 'number' and jsonb_typeof(v_next -> 'globalPerHour') = 'number'
     and (v_next ->> 'globalPerHour')::numeric < (v_next ->> 'perIpPerHour')::numeric then
    raise exception 'El tope total por hora no puede ser menor que el tope por persona' using errcode = '22023';
  end if;
  if v_current is null or v_next <> v_current then
    insert into public.platform_settings (key, value, updated_at) values (p_key, v_next, now())
      on conflict (key) do update set value = excluded.value, updated_at = excluded.updated_at;
  end if;
  return v_next;
end;
$$;

-- ===================================================================== La bitácora global
-- El tipo de una acción, para el filtro. Lo que no se reconoce cae en other, así una acción nueva de otra migración
-- sale en la lista aunque nadie la haya clasificado
create or replace function public.admin_action_group(p_action text) returns text
language sql immutable set search_path = public, pg_temp as $$
  select case
    when p_action in ('price_added', 'product_created', 'product_updated') then 'prices'
    when p_action like 'coupon\_%' then 'coupons'
    when p_action = 'royalty_updated' then 'royalty'
    when p_action like 'commission\_%' or p_action like 'promoter\_%' then 'commissions'
    when p_action in ('feature_flag_set', 'setting_updated') then 'settings'
    when p_action in ('access_granted', 'access_revoked', 'access_revoked_sanction') then 'access'
    when p_action in ('role_changed', 'instructor_role_set', 'subject_instructor_set') then 'roles'
    when p_action like 'user\_%' then 'accounts'
    when p_action like 'course\_%' or p_action like 'lesson\_%' or p_action like 'upcoming\_%'
      or p_action like 'blog\_%' or p_action like 'review\_%' or p_action like 'study_group\_%'
      or p_action like 'instructor\_%'
      or p_action in ('free_sample_set', 'support_set', 'booking_url_set') then 'content'
    else 'other'
  end
$$;

-- Un texto como uuid, o null si no lo es. target_id y el detalle guardan ids como texto
create or replace function public.admin_log_uuid(p_text text) returns uuid
language plpgsql immutable set search_path = public, pg_temp as $$
begin
  if p_text ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then
    return p_text::uuid;
  end if;
  return null;
end;
$$;

-- Sobre qué fue la acción, con nombre. El código de un cupón, el título de un curso próximo o de un artículo, el nombre
-- de la bandera o de la regla, o el título de la clase, la unidad o el curso. null si era sobre una persona (eso lo dice
-- target_alias) o si ya no existe
create or replace function public.admin_log_target_label(p_action text, p_target_id text, p_detail jsonb)
returns text
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_id uuid;
  v_label text;
begin
  if p_action in ('feature_flag_set', 'setting_updated') then
    return p_target_id;
  end if;
  v_label := nullif(p_detail ->> 'code', '');
  if v_label is null and (p_action like 'upcoming\_%' or p_action like 'blog\_%') then
    v_label := coalesce(nullif(p_detail ->> 'title', ''), nullif(p_detail ->> 'slug', ''));
  end if;
  if v_label is not null then
    return left(v_label, 160);
  end if;
  -- El producto de un precio, o el producto mismo
  v_id := coalesce(public.admin_log_uuid(p_detail ->> 'product'),
    case when p_action in ('product_created', 'product_updated') then public.admin_log_uuid(p_target_id) end);
  if v_id is not null then
    select coalesce(public.course_target_title(p.lesson_id, p.block_id, p.subject_id), p.plan) into v_label
      from public.products p where p.id = v_id;
    if v_label is not null then
      return v_label;
    end if;
  end if;
  -- Lo que cubre un acceso que se quitó
  if p_action = 'access_revoked' then
    select public.course_target_title(g.lesson_id, g.block_id, g.subject_id) into v_label
      from public.access_grants g where g.id = public.admin_log_uuid(p_target_id);
    if v_label is not null then
      return v_label;
    end if;
  end if;
  -- La clase, la unidad o el curso, donde sea que la acción lo haya guardado
  foreach v_id in array array[public.admin_log_uuid(p_detail ->> 'target'),
    public.admin_log_uuid(p_detail ->> 'subject'), public.admin_log_uuid(p_target_id)]
  loop
    if v_id is not null then
      v_label := public.course_target_title(v_id, v_id, v_id);
      if v_label is not null then
        return v_label;
      end if;
    end if;
  end loop;
  return null;
end;
$$;

-- Las acciones del administrador y de los instructores, de la más reciente a la más antigua. instructor_role_set no
-- sale de la bitácora del panel porque el mismo cambio ya viene de role_audit, igual que en admin_person_log. La nota
-- libre de algunas acciones no se devuelve
create or replace function public.admin_action_log(
  p_group text default null, p_from date default null, p_to date default null,
  p_limit integer default 25, p_offset integer default 0
) returns table (
  at timestamptz, source text, action text, action_group text, actor_alias text, actor_role text,
  target_alias text, target_label text, target_id text, detail jsonb, total bigint
)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
declare
  v_tz constant text := 'America/Mexico_City';
  v_limit integer := least(greatest(coalesce(p_limit, 25), 1), 100);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_from timestamptz;
  v_until timestamptz;
begin
  perform public.course_admin_gate();
  if p_group is not null and p_group not in ('prices', 'coupons', 'royalty', 'commissions', 'settings', 'access',
     'roles', 'accounts', 'content', 'other') then
    raise exception 'Ese tipo de acción no existe' using errcode = '22023';
  end if;
  if p_from is not null and p_to is not null and p_from > p_to then
    raise exception 'La fecha inicial va antes de la final' using errcode = '22023';
  end if;
  -- El día completo en la hora de la plataforma. El fin es el inicio del día siguiente, sin incluirlo
  v_from := case when p_from is null then '-infinity'::timestamptz else p_from::timestamp at time zone v_tz end;
  v_until := case when p_to is null then 'infinity'::timestamptz else (p_to + 1)::timestamp at time zone v_tz end;
  return query
    with entries as (
      select ac.created_at as at, 'panel'::text as source, ac.action as action,
        public.admin_action_group(ac.action) as action_group, ac.actor_id as actor, ac.target_user as target_user,
        ac.target_id as target_id, ac.detail - 'note' as detail, ac.id as ord
      from public.admin_course_actions ac
      where ac.created_at >= v_from and ac.created_at < v_until and ac.action <> 'instructor_role_set'
      union all
      select ra.changed_at, 'role'::text, 'role_changed'::text, 'roles'::text, ra.changed_by, ra.user_id, null::text,
        jsonb_build_object('old_role', ra.old_role::text, 'new_role', ra.new_role::text, 'origin', ra.origin), ra.id
      from public.role_audit ra
      where ra.changed_at >= v_from and ra.changed_at < v_until
      union all
      select pl.at, 'promoter'::text, 'promoter_' || pl.action, 'commissions'::text, pl.actor, pl.user_id, null::text,
        jsonb_strip_nulls(jsonb_build_object('direct_pct', pl.direct_pct, 'second_pct', pl.second_pct)), pl.id
      from public.promoter_log pl
      where pl.at >= v_from and pl.at < v_until
    ), picked as (
      select e.at, e.source, e.action, e.action_group, e.actor, e.target_user, e.target_id, e.detail, e.ord,
        count(*) over () as total
      from entries e
      where p_group is null or e.action_group = p_group
      order by e.at desc, e.source, e.ord desc
      limit v_limit offset v_offset
    )
    select k.at, k.source, k.action, k.action_group, pa.alias::text,
      case when k.actor is null then null
        else coalesce((select r.role::text from public.user_roles r where r.user_id = k.actor), 'student') end,
      pt.alias::text,
      case when k.source = 'panel' then public.admin_log_target_label(k.action, k.target_id, k.detail) end,
      k.target_id, k.detail, k.total
    from picked k
    left join public.profiles pa on pa.id = k.actor
    left join public.profiles pt on pt.id = k.target_user
    order by k.at desc, k.source, k.ord desc;
end;
$$;

-- ===================================================================== Permisos de las funciones
-- Las ayudas no las ejecuta nadie por la API. Las tres del panel, solo quien tiene sesión, y adentro piden la compuerta
revoke all on function public.platform_settings_log() from public, anon, authenticated, service_role;
revoke all on function public.admin_panel_flags() from public, anon, authenticated, service_role;
revoke all on function public.admin_setting_rules() from public, anon, authenticated, service_role;
revoke all on function public.admin_action_group(text) from public, anon, authenticated, service_role;
revoke all on function public.admin_log_uuid(text) from public, anon, authenticated, service_role;
revoke all on function public.admin_log_target_label(text, text, jsonb) from public, anon, authenticated, service_role;

revoke all on function public.admin_set_feature_flag(text, boolean) from public, anon, authenticated, service_role;
grant execute on function public.admin_set_feature_flag(text, boolean) to authenticated;
revoke all on function public.admin_update_setting(text, jsonb) from public, anon, authenticated, service_role;
grant execute on function public.admin_update_setting(text, jsonb) to authenticated;
revoke all on function public.admin_action_log(text, date, date, integer, integer)
  from public, anon, authenticated, service_role;
grant execute on function public.admin_action_log(text, date, date, integer, integer) to authenticated;
