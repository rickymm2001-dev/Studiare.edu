-- Tres herramientas del panel del administrador para el día de la apertura (11 de enero de 2027), cuando entran de
-- golpe los alumnos que vienen del sitio anterior. Hasta hoy las tres pedían la terminal o el editor SQL
--
-- Qué agrega
--   A. Quién no ha creado su contraseña
--      - admin_accounts_without_password(p_limit, p_offset). La lista, por páginas y con su total, de las cuentas
--        migradas que siguen sin contraseña. Usa la misma regla que migration_accounts_without_password
--        (20261222000001_course_emails.sql), que es solo del servidor y aquí no se toca. Una cuenta con correo, sin
--        contraseña y con un acceso de la migración vigente y sin quitar. Devuelve alias, correo, cuándo se creó la
--        cuenta, cuándo se generó su último enlace para crear contraseña y cuándo entró por última vez
--      - admin_person_sign_in(p_user). Para la ficha de una persona. Dice si ya creó su contraseña y cuándo entró por
--        última vez
--   B. Dar acceso a varios alumnos a la vez
--      - admin_give_course_access_batch(p_emails, p_scope, p_target, p_ends_at, p_note). Recibe hasta 200 correos, un
--        curso, una unidad o una clase y la fecha en que termina. A cada cuenta que existe y no lo tiene le da el acceso
--        con admin_give_course_access, la misma función del acceso manual de uno, así que valen las mismas reglas
--        (fecha en el futuro, cinco años como máximo, contenido publicado), queda el mismo renglón en access_grants
--        (origen manual, quién lo dio y la nota) y el mismo renglón access_granted en la bitácora por cada cuenta.
--        Devuelve qué pasó con cada correo (given, already o missing)
--      - El tipo access_batch_given en la bitácora del panel. Un renglón de resumen por lote, con el producto, la
--        fecha, la nota y cuántas cuentas quedaron en cada caso. Sin correos
--   C. Aviso general
--      - La clave site_notice en platform_settings, con el texto (280 letras como máximo), si está prendido y el tono
--        (notice o urgent)
--      - site_notice(). Lectura pública, para anon y authenticated. Devuelve solo eso, y el texto vacío si el aviso
--        está apagado. La ayuda site_notice_value limpia lo guardado y no se ejecuta por la API
--      - admin_site_notice(). Lo guardado, también apagado, para la tarjeta del panel
--      - admin_set_site_notice(p_text, p_enabled, p_tone). Lo guarda. El renglón de la bitácora lo deja el disparador
--        platform_settings_log (20270121000005_admin_settings_panel.sql), un setting_updated sobre site_notice, igual
--        que con cualquier otra regla. Aquí no se escribe un segundo renglón
--
-- Reglas
--   - Todas las funciones del administrador piden course_admin_gate (sesión, admin o dueño con su segundo factor y
--     dispositivo activo). Un alumno o un instructor reciben 42501 y sin sesión 28000
--   - El correo de un alumno solo sale en las funciones del administrador. La bitácora no lleva correos
--   - Ninguna función de aquí manda ni encola correos. La lista de A solo se lee. Hoy un acceso dado a mano no encola
--     ningún correo (el único disparador de correo sobre access_grants es el de las compras). Por si otro paso lo
--     llega a sumar, el lote deja la marca studiare.skip_access_email en on mientras da los accesos, para que ese
--     disparador pueda saltarse. El lote nace sin correos
--   - El lote no crea cuentas, no cobra y no escribe commission_ledger ni credit_ledger
--   - El lote es todo o nada. Si una regla del acceso manual lo rechaza (la fecha, un contenido sin publicar), no
--     queda ningún acceso dado
--   - Ya lo tenía quiere decir un acceso vigente y sin quitar a ese mismo producto que termina el mismo día o después
--     de la fecha pedida. Si el que tiene termina antes, se le da el nuevo
--   - El aviso general no lleva enlaces ni formato, solo texto. Cualquiera puede leerlo, así que no debe llevar datos
--     de nadie
--
-- Lo que hay que saber
--   - Que el correo de bienvenida ya se mandó no se guarda en la base. Ese correo sale de un script fuera de la app y
--     no pasa por email_outbox. Lo único que la base sabe es cuándo se generó el último enlace para crear contraseña
--     (auth.users.recovery_sent_at), que el script genera justo antes de mandar. Esa fecha también se mueve si el
--     alumno pide por su cuenta recuperar su contraseña, y por eso la página dice enlace generado y no correo enviado
--   - Una cuenta que entra con Google no tiene contraseña. Si llegó del sitio anterior sale en la lista, con la fecha
--     de su último ingreso para distinguirla
--   - Las columnas encrypted_password, last_sign_in_at y recovery_sent_at de auth.users solo existen en Supabase. Las
--     funciones que las leen son plpgsql para que se revisen al correr y no al crearse
--   - No se redefine admin_action_group, así que el resumen del lote sale en el grupo Otras de la bitácora. Los
--     renglones por cuenta siguen en Accesos
--
-- No redefine ninguna función anterior. Es idempotente. Sin datos, sin drop de tablas ni delete. Se corre después de
-- 20270122000003_course_payment_recheck.sql. No edita las migraciones anteriores

-- ===================================================================== Bitácora del admin
-- Se suma el tipo nuevo a los que ya existan en el CHECK, sin reemplazar la lista. Idempotente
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
    from unnest(v_current || array['access_batch_given']) as x;
  alter table public.admin_course_actions drop constraint if exists admin_course_actions_action_check;
  execute format(
    'alter table public.admin_course_actions add constraint admin_course_actions_action_check check (action in (%s))',
    (select string_agg(quote_literal(x), ', ') from unnest(v_all) as x)
  );
end $$;

-- ===================================================================== A. Quién no ha creado su contraseña
-- La misma regla que migration_accounts_without_password. De la más antigua a la más nueva, con el total en cada renglón
create or replace function public.admin_accounts_without_password(
  p_limit integer default 50,
  p_offset integer default 0
) returns table (
  user_id uuid,
  alias text,
  email text,
  created_at timestamptz,
  link_sent_at timestamptz,
  last_sign_in_at timestamptz,
  total bigint
)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
declare
  v_limit integer := least(greatest(coalesce(p_limit, 50), 1), 200);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
begin
  perform public.course_admin_gate();
  return query
    select
      u.id::uuid,
      p.alias::text,
      u.email::text,
      u.created_at::timestamptz,
      u.recovery_sent_at::timestamptz,
      u.last_sign_in_at::timestamptz,
      (count(*) over ())::bigint
    from auth.users u
    left join public.profiles p on p.id = u.id
    where coalesce(u.email, '') <> ''
      and coalesce(u.encrypted_password, '') = ''
      and exists (
        select 1 from public.access_grants g
        where g.user_id = u.id and g.source = 'migration' and g.revoked_at is null and g.ends_at > now()
      )
    order by u.created_at, u.id
    limit v_limit offset v_offset;
end;
$$;

-- Para la ficha de una persona. Solo un sí o no y una fecha, nunca la contraseña ni nada de ella
create or replace function public.admin_person_sign_in(p_user uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_found boolean := false;
  v_has boolean;
  v_last timestamptz;
begin
  perform public.course_admin_gate();
  select true, coalesce(u.encrypted_password, '') <> '', u.last_sign_in_at
    into v_found, v_has, v_last
    from auth.users u where u.id = p_user;
  if not coalesce(v_found, false) then
    raise exception 'Esa cuenta no existe' using errcode = '22023', hint = 'no_account';
  end if;
  return jsonb_build_object('has_password', v_has, 'last_sign_in_at', v_last);
end;
$$;

-- ===================================================================== B. Dar acceso a varios a la vez
-- Cada acceso lo da admin_give_course_access, la función del acceso manual de uno. Aquí solo se limpia la lista de
-- correos, se busca cada cuenta y se decide si ya lo tenía
create or replace function public.admin_give_course_access_batch(
  p_emails text[],
  p_scope text,
  p_target uuid,
  p_ends_at timestamptz,
  p_note text
) returns table (
  email text,
  status text,
  user_id uuid
)
language plpgsql security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
declare
  v_note text := btrim(coalesce(p_note, ''));
  v_emails text[];
  v_email text;
  v_user uuid;
  v_status text;
  v_given integer := 0;
  v_already integer := 0;
  v_missing integer := 0;
begin
  perform public.course_admin_gate();
  if p_scope is null or p_scope not in ('lesson', 'block', 'subject') then
    raise exception 'A varios a la vez solo se da un curso, una unidad o una clase'
      using errcode = '22023', hint = 'invalid_scope';
  end if;
  if p_target is null then
    raise exception 'Falta decir a qué se da el acceso' using errcode = '22023', hint = 'invalid_target';
  end if;
  if p_ends_at is null or p_ends_at <= now() then
    raise exception 'El acceso debe terminar en el futuro' using errcode = '22023', hint = 'invalid_end';
  end if;
  if char_length(v_note) < 3 or char_length(v_note) > 500 then
    raise exception 'Escribe la nota, de 3 a 500 letras' using errcode = '22023', hint = 'note_required';
  end if;

  -- Sin espacios, en minúsculas y sin repetidos, en el orden en que llegaron
  select coalesce(array_agg(d.e order by d.first_at), '{}'::text[]) into v_emails
    from (
      select lower(btrim(x.raw)) as e, min(x.n) as first_at
      from unnest(coalesce(p_emails, '{}'::text[])) with ordinality as x(raw, n)
      where btrim(coalesce(x.raw, '')) <> ''
      group by lower(btrim(x.raw))
    ) d;
  if coalesce(array_length(v_emails, 1), 0) = 0 then
    raise exception 'Falta la lista de correos' using errcode = '22023', hint = 'no_emails';
  end if;
  if array_length(v_emails, 1) > 200 then
    raise exception 'Son a lo más 200 correos por lote' using errcode = '22023', hint = 'too_many';
  end if;

  -- Un lote a la vez por producto, para que dos administradores no den dos veces lo mismo
  perform pg_advisory_xact_lock(hashtext('studiare.access_batch.' || p_target::text));
  -- El lote nace sin correos. Un disparador de correo sobre access_grants puede leer esta marca y saltarse
  perform set_config('studiare.skip_access_email', 'on', true);

  foreach v_email in array v_emails loop
    v_user := null;
    select u.id into v_user
      from auth.users u
      where lower(u.email) = v_email and u.deleted_at is null
      order by u.created_at, u.id
      limit 1;
    if v_user is null then
      v_status := 'missing';
      v_missing := v_missing + 1;
    elsif exists (
      select 1 from public.access_grants g
      where g.user_id = v_user and g.scope = p_scope and g.revoked_at is null
        and g.starts_at <= now() and g.ends_at > now() and g.ends_at >= p_ends_at
        and coalesce(g.lesson_id, g.block_id, g.subject_id) = p_target
    ) then
      v_status := 'already';
      v_already := v_already + 1;
    else
      perform public.admin_give_course_access(v_user, p_scope, p_target, p_ends_at, v_note);
      v_status := 'given';
      v_given := v_given + 1;
    end if;
    email := v_email;
    status := v_status;
    user_id := v_user;
    return next;
  end loop;

  perform set_config('studiare.skip_access_email', 'off', true);

  -- El resumen del lote. Los renglones por cuenta ya los dejó el acceso manual
  if v_given > 0 then
    perform public.log_course_action('access_batch_given', null, p_target::text, jsonb_build_object(
      'scope', p_scope, 'target', p_target, 'ends_at', p_ends_at,
      'requested', array_length(v_emails, 1), 'given', v_given, 'already', v_already, 'missing', v_missing,
      'note', v_note));
  end if;
  return;
end;
$$;

-- ===================================================================== C. Aviso general
-- Lo guardado, ya limpio. El texto nunca pasa de 280 letras y el tono es uno de los dos, lo haya escrito quien lo haya
-- escrito
create or replace function public.site_notice_value(p_value jsonb) returns jsonb
language sql immutable set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'enabled', coalesce(p_value -> 'enabled' = 'true'::jsonb, false)
      and btrim(coalesce(p_value ->> 'text', '')) <> '',
    'text', left(btrim(coalesce(p_value ->> 'text', '')), 280),
    'tone', case when p_value ->> 'tone' = 'urgent' then 'urgent' else 'notice' end
  )
$$;

-- Lectura pública. Apagado, o sin guardar, no devuelve el texto
create or replace function public.site_notice() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select case when (v.n ->> 'enabled')::boolean then v.n
    else jsonb_build_object('enabled', false, 'text', '', 'tone', 'notice') end
  from (
    select public.site_notice_value(
      (select s.value from public.platform_settings s where s.key = 'site_notice')
    ) as n
  ) v
$$;

-- Para la tarjeta del panel. Lo guardado aunque esté apagado, y cuándo se guardó
create or replace function public.admin_site_notice() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_value jsonb;
  v_at timestamptz;
begin
  perform public.course_admin_gate();
  select s.value, s.updated_at into v_value, v_at from public.platform_settings s where s.key = 'site_notice';
  return public.site_notice_value(v_value) || jsonb_build_object('updated_at', v_at);
end;
$$;

-- Guarda el aviso. Prendido pide texto. El renglón de la bitácora lo deja platform_settings_log
create or replace function public.admin_set_site_notice(
  p_text text,
  p_enabled boolean,
  p_tone text
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  -- Un solo renglón de texto. Los saltos de línea y los espacios seguidos quedan como un espacio
  v_text text := btrim(regexp_replace(coalesce(p_text, ''), '\s+', ' ', 'g'));
  v_current jsonb;
  v_next jsonb;
begin
  perform public.course_admin_gate();
  if p_enabled is null then
    raise exception 'Falta decir si el aviso queda prendido o apagado' using errcode = '22023', hint = 'invalid_enabled';
  end if;
  if p_tone is null or p_tone not in ('notice', 'urgent') then
    raise exception 'Ese tono no existe' using errcode = '22023', hint = 'invalid_tone';
  end if;
  if char_length(v_text) > 280 then
    raise exception 'El aviso es de a lo más 280 letras' using errcode = '22023', hint = 'text_too_long';
  end if;
  if p_enabled and v_text = '' then
    raise exception 'Escribe el aviso antes de prenderlo' using errcode = '22023', hint = 'text_required';
  end if;
  v_next := jsonb_build_object('text', v_text, 'enabled', p_enabled, 'tone', p_tone);
  -- Uno a la vez, para que dos cambios no se pisen
  perform pg_advisory_xact_lock(hashtext('studiare.platform_setting.site_notice'));
  select s.value into v_current from public.platform_settings s where s.key = 'site_notice' for update;
  if v_current is null or v_next <> v_current then
    insert into public.platform_settings (key, value, updated_at) values ('site_notice', v_next, now())
      on conflict (key) do update set value = excluded.value, updated_at = excluded.updated_at;
  end if;
  return v_next;
end;
$$;

-- ===================================================================== Permisos
-- Nada queda para public. Las del administrador las ejecuta su sesión y revisan adentro quién llama. La lectura pública
-- del aviso es la única que también ejecuta anon. La ayuda no se ejecuta por la API
revoke all on function public.admin_accounts_without_password(integer, integer)
  from public, anon, authenticated, service_role;
grant execute on function public.admin_accounts_without_password(integer, integer) to authenticated;
revoke all on function public.admin_person_sign_in(uuid) from public, anon, authenticated, service_role;
grant execute on function public.admin_person_sign_in(uuid) to authenticated;
revoke all on function public.admin_give_course_access_batch(text[], text, uuid, timestamptz, text)
  from public, anon, authenticated, service_role;
grant execute on function public.admin_give_course_access_batch(text[], text, uuid, timestamptz, text)
  to authenticated;
revoke all on function public.site_notice_value(jsonb) from public, anon, authenticated, service_role;
revoke all on function public.site_notice() from public, anon, authenticated, service_role;
grant execute on function public.site_notice() to anon, authenticated;
revoke all on function public.admin_site_notice() from public, anon, authenticated, service_role;
grant execute on function public.admin_site_notice() to authenticated;
revoke all on function public.admin_set_site_notice(text, boolean, text)
  from public, anon, authenticated, service_role;
grant execute on function public.admin_set_site_notice(text, boolean, text) to authenticated;
