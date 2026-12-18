-- Sanciones a una cuenta que grabó o repartió contenido (17 de diciembre de 2026). Los Términos publicados ese día
-- (sección «Si grabas o compartes el contenido») reservan suspender o cerrar la cuenta y quitar el acceso a lo comprado.
-- Hasta hoy el panel no podía hacer ninguna de las dos cosas. Esta migración trae la herramienta.
--
-- Qué agrega
--   1. Suspender una cuenta y levantar la suspensión, desde la ficha de Personas. Tabla account_suspensions, que guarda
--      cada suspensión con su motivo, quién y cuándo, y cuándo se levantó. Una cuenta tiene a lo más una vigente
--        - admin_user_sanction_state(p_user)  lo que la ficha muestra antes de ofrecer los botones
--        - admin_suspend_user(p_user, p_reason)  con motivo obligatorio de 3 a 300 letras
--        - admin_unsuspend_user(p_user, p_note)  la levanta. Todo vuelve como estaba, porque suspender no quita nada
--   2. Qué bloquea una suspensión vigente
--        - El contenido de los cursos. has_access contesta false, y de ahí cuelgan el video, los archivos, los
--          cuestionarios, las transcripciones, las reseñas y el examen parcial. También las clases de muestra
--        - El video contesta su propia razón, suspended, para que la página le diga al alumno qué pasa en lugar de
--          ofrecerle comprar (lesson_playback_grant)
--        - Las compras nuevas. Abrir una orden o una compra del carrito en pending falla (disparador
--          suspended_account_no_purchase), y open_plan_checkout contesta unavailable
--      Qué NO bloquea. Entrar a la cuenta, Mis cursos y Mis compras (my_access no cambia), los recibos, los apuntes y
--      las tarjetas propias, el portal para cancelar un plan y eliminar la cuenta propia (delete_my_account no cambia).
--      Así la persona puede leer el aviso, reclamar y ejercer sus derechos sobre sus datos. Los accesos no se tocan, solo
--      dejan de contar mientras dure la suspensión
--   3. Quitar un acceso que viene de una compra sin devolver el dinero. admin_revoke_purchased_access(p_grant, p_reason),
--      con motivo obligatorio. Marca el acceso como quitado (revoke_access, motivo admin) y deja la orden como estaba,
--      pagada. No toca orders, payments, commission_ledger ni credit_ledger. grant_for_order no revive un acceso quitado,
--      así que un aviso repetido de la pasarela no lo regresa. Se repone dando un acceso a mano
--      NACE APAGADO. Tiene implicación legal sin resolver (preguntas 16 y 24 de docs/legal/PREGUNTAS-ABOGADO-Y-CONTADOR.md).
--      Con el ajuste apagado la función rechaza con el hint sanction_revoke_disabled
--   4. El correo de una cuenta sancionada. Si una cuenta se elimina estando suspendida (la elimine el alumno o el
--      administrador), queda la huella de su correo en sanctioned_emails. Es el mismo HMAC con llave que ya usan las
--      invitaciones (attribution_email_hash), no el correo. Si alguien se registra después con ese correo, llega un aviso
--      sanctioned_signup a admin_alerts con el id de la cuenta nueva, sin correo ni nombre
--      Quedan dos huellas si hacen falta. La del correo que la cuenta tenía al suspenderla, que se guarda en ese momento
--      en la fila de la suspensión (email_hmac), y la del correo que tiene al eliminarse. Una sesión puede cambiar su
--      correo con Supabase Auth aunque la página no lo ofrezca, y sin la primera bastaría cambiarlo antes de eliminar la
--      cuenta para volver a registrarse con el de siempre sin que nadie se entere
--      Que además la cuenta nueva nazca suspendida NACE APAGADO, por la misma razón legal
--   5. El ajuste sanction_policy en platform_settings, con las dos llaves apagadas
--        revokePurchasedAccess     prende el punto 3
--        suspendSanctionedSignup   prende que la cuenta nueva del punto 4 nazca suspendida
--      Se prenden desde el editor SQL, sin otra migración, con los campos que se quieran
--        update public.platform_settings
--          set value = value || '{"revokePurchasedAccess": true}'::jsonb, updated_at = now()
--          where key = 'sanction_policy';
--   6. Tres tipos nuevos en la bitácora del administrador (admin_course_actions), sumados a los que ya existan sin
--      reemplazar la lista. user_suspended, user_unsuspended y access_revoked_sanction. El detalle lleva el motivo que
--      escribió el administrador y, en el acceso, el id de la orden. Nunca correo ni nombre
--
-- Candados (account_suspend_blocker)
--   account_missing      la cuenta no existe
--   self                 nadie suspende su propia cuenta
--   staff                solo se suspende a un alumno. A un instructor o a un administrador primero se le quita el permiso.
--                        Con eso el dueño tampoco se puede suspender
--   already_suspended    ya tiene una suspensión vigente
--   active_subscription  tiene un plan que la pasarela seguiría cobrando. Primero se cancela, para no cobrarle a alguien
--                        que no puede ver nada. Es la misma regla que frena eliminar una cuenta
--
-- Lo que hay que saber
--   - Una dirección de video ya firmada sigue sirviendo los minutos que le queden. La siguiente ya no se entrega
--   - Un pago en curso (OXXO, transferencia) abierto antes de suspender se puede pagar todavía. El acceso nace y no
--     cuenta mientras dure la suspensión
--   - Las cuentas suspendidas dejan de contar como alumnos con acceso en los conteos del instructor, que usan has_access
--   - La suspensión que nace sola al registrarse (origin sanctioned_signup) no deja renglón en admin_course_actions,
--     porque ahí no hay un administrador con sesión. Queda en account_suspensions y en el aviso
--   - Guardar la huella del correo después de eliminar la cuenta es un uso nuevo de un dato que ya se conservaba para
--     las invitaciones (pregunta 23). Conviene que el abogado lo vea junto con la 16 y la 24
--   - Si la persona se registra con un correo que nunca tuvo la cuenta sancionada, nada la detecta. Tampoco si cambia
--     el correo de una cuenta que ya existe por uno sancionado, porque la revisión corre al registrarse
--   - La huella del correo que la cuenta tenía al suspenderla vive en la fila de la suspensión mientras exista la cuenta,
--     también si la suspensión se levanta. Solo pasa a sanctioned_emails si la cuenta se elimina con la suspensión vigente
--
-- Qué redefine, con su misma firma y sus mismos permisos
--   has_access (20270110000001), lesson_playback_grant (20261212000001) y open_plan_checkout (20261228000001). Cada una
--   es la definición vigente con una sola condición más, la de la suspensión. En las pruebas esta migración se vuelve a
--   correr al final de la lista de supabase/tests/lib/db.sh, porque esas tres migraciones se repiten antes y regresarían
--   sus funciones a la versión sin suspensión
--
-- Cómo deshacer
--   - Sin tocar nada más, levantar las suspensiones vigentes desde la ficha deja todo como estaba
--   - Para quitar la migración, primero no puede quedar ninguna suspensión vigente. Después se vuelven a correr las
--     definiciones anteriores de has_access, lesson_playback_grant y open_plan_checkout, se quitan los disparadores con
--       drop trigger if exists orders_suspended_no_purchase on public.orders;
--       drop trigger if exists course_checkouts_suspended_no_purchase on public.course_checkouts;
--       drop trigger if exists sanctioned_signup_check on auth.users;
--       drop trigger if exists sanctioned_email_on_delete on auth.users;
--     y se borran las funciones nuevas. Las tablas account_suspensions y sanctioned_emails son historia y se conservan
--   - Un acceso quitado por sanción no se revive. Se da uno nuevo a mano
--
-- Es idempotente y no edita migraciones anteriores. No tiene drop ni delete de datos. Va después de
-- 20270120000001_playback_binge_alert.sql

-- ===================================================================== El ajuste
insert into public.platform_settings (key, value)
  values ('sanction_policy', '{"revokePurchasedAccess":false,"suspendSanctionedSignup":false}')
  on conflict (key) do nothing;

-- true solo si la llave está escrita como true. Si falta el ajuste, la llave o no es un booleano, es false. Ayuda interna
create or replace function public.sanction_policy_on(p_flag text) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(
    (select (s.value -> p_flag) = 'true'::jsonb from public.platform_settings s where s.key = 'sanction_policy'),
    false)
$$;

-- ===================================================================== Suspensiones
-- Una fila por suspensión. Se agrega al suspender y solo cambia una vez, al levantarla. Se va con la cuenta
create table if not exists public.account_suspensions (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  -- admin la puso un administrador desde la ficha. sanctioned_signup nació sola al registrarse un correo sancionado
  origin text not null default 'admin' check (origin in ('admin', 'sanctioned_signup')),
  reason text not null check (char_length(btrim(reason)) between 3 and 300),
  suspended_at timestamptz not null default now(),
  -- Quién la puso o la levantó. Sin llave a auth.users para que la historia sobreviva al borrado del administrador
  suspended_by uuid,
  lifted_at timestamptz,
  lifted_by uuid,
  lift_note text check (lift_note is null or char_length(lift_note) <= 300),
  -- La huella del correo que la cuenta tenía al suspenderla. Nunca el correo. null si no había llave o correo
  email_hmac text check (email_hmac is null or email_hmac ~ '^[0-9a-f]{64}$'),
  constraint account_suspensions_author check (origin <> 'admin' or suspended_by is not null),
  constraint account_suspensions_lift check ((lifted_at is null) = (lifted_by is null))
);
-- Por si la tabla ya existía sin la huella
alter table public.account_suspensions add column if not exists email_hmac text
  check (email_hmac is null or email_hmac ~ '^[0-9a-f]{64}$');
create unique index if not exists account_suspensions_one_active
  on public.account_suspensions (user_id) where lifted_at is null;
create index if not exists account_suspensions_user on public.account_suspensions (user_id, suspended_at desc);

-- Solo se levanta, una vez. No se borra, salvo con la cuenta
create or replace function public.account_suspensions_guard() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if tg_op = 'TRUNCATE' then
    raise exception 'Las suspensiones no se borran' using errcode = '42501';
  end if;
  if tg_op = 'DELETE' then
    if coalesce(current_setting('app.erasing_user', true), '') = old.user_id::text
       or not exists (select 1 from auth.users where id = old.user_id) then
      return old;
    end if;
    raise exception 'Las suspensiones no se borran. Se levantan' using errcode = '42501';
  end if;
  if old.lifted_at is not null or new.lifted_at is null
     or (to_jsonb(new) - array['lifted_at', 'lifted_by', 'lift_note'])
        is distinct from (to_jsonb(old) - array['lifted_at', 'lifted_by', 'lift_note']) then
    raise exception 'Una suspensión solo se levanta, una vez' using errcode = '42501';
  end if;
  return new;
end;
$$;
drop trigger if exists account_suspensions_guard on public.account_suspensions;
create trigger account_suspensions_guard before update or delete on public.account_suspensions
  for each row execute function public.account_suspensions_guard();
drop trigger if exists account_suspensions_no_truncate on public.account_suspensions;
create trigger account_suspensions_no_truncate before truncate on public.account_suspensions
  for each statement execute function public.account_suspensions_guard();

-- Nadie la lee ni la escribe por la API. La ficha la lee con admin_user_sanction_state
alter table public.account_suspensions enable row level security;
revoke all on public.account_suspensions from public, anon, authenticated, service_role;
revoke all on sequence public.account_suspensions_id_seq from public, anon, authenticated, service_role;

-- true si la cuenta tiene una suspensión vigente. Ayuda interna
create or replace function public.account_is_suspended(p_user uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select p_user is not null and exists (
    select 1 from public.account_suspensions sp where sp.user_id = p_user and sp.lifted_at is null)
$$;

-- ===================================================================== Correos sancionados
-- La huella (HMAC con llave, la de attribution_email_hash) del correo de una cuenta que se eliminó estando suspendida.
-- Nunca el correo. Solo se agrega
create table if not exists public.sanctioned_emails (
  email_hmac text primary key check (email_hmac ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now()
);

create or replace function public.sanctioned_emails_append_only() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  raise exception 'Los correos sancionados solo se agregan' using errcode = '42501';
end;
$$;
drop trigger if exists sanctioned_emails_append_only on public.sanctioned_emails;
create trigger sanctioned_emails_append_only before update or delete on public.sanctioned_emails
  for each row execute function public.sanctioned_emails_append_only();
drop trigger if exists sanctioned_emails_no_truncate on public.sanctioned_emails;
create trigger sanctioned_emails_no_truncate before truncate on public.sanctioned_emails
  for each statement execute function public.sanctioned_emails_append_only();

alter table public.sanctioned_emails enable row level security;
revoke all on public.sanctioned_emails from public, anon, authenticated, service_role;

-- Antes de borrar una cuenta con suspensión vigente deja la huella de su correo, la del que tenía al suspenderla y la
-- del que tiene hoy. Nunca impide el borrado, que es un
-- derecho del alumno. Si algo falla aquí, la cuenta se borra igual y queda una advertencia en el registro de la base
create or replace function public.sanctioned_email_on_delete() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_then text;
  v_now text;
begin
  begin
    select sp.email_hmac into v_then
      from public.account_suspensions sp where sp.user_id = old.id and sp.lifted_at is null;
    if found then
      if nullif(btrim(old.email), '') is not null then
        v_now := public.attribution_email_hash(old.email);
      end if;
      -- La del correo de cuando se suspendió y la del de hoy, por si lo cambió entre una cosa y otra
      insert into public.sanctioned_emails (email_hmac)
        select distinct h from unnest(array[v_then, v_now]) as h where h is not null
        on conflict (email_hmac) do nothing;
    end if;
  exception when others then
    raise warning 'No se pudo guardar la huella del correo sancionado (%)', sqlstate;
  end;
  return old;
end;
$$;

-- Al registrarse alguien con un correo sancionado deja el aviso y, si el ajuste lo pide, la cuenta nace suspendida.
-- Nunca impide el registro. El aviso lleva el id de la cuenta nueva y si nació suspendida, sin correo ni nombre.
-- El disparador se llama sanctioned_signup_check a propósito. Postgres los corre por orden alfabético y este va después
-- de on_auth_user_created, que crea el perfil y el rol
create or replace function public.sanctioned_signup_check() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_hash text;
  v_suspend boolean;
begin
  begin
    if nullif(btrim(new.email), '') is null then
      return new;
    end if;
    v_hash := public.attribution_email_hash(new.email);
    if v_hash is null or not exists (select 1 from public.sanctioned_emails e where e.email_hmac = v_hash) then
      return new;
    end if;
    v_suspend := public.sanction_policy_on('suspendSanctionedSignup');
    if v_suspend then
      insert into public.account_suspensions (user_id, origin, reason, email_hmac)
        values (new.id, 'sanctioned_signup', 'Registro con un correo sancionado', v_hash)
        on conflict do nothing;
    end if;
    perform public.raise_admin_alert('sanctioned_signup', new.id, jsonb_build_object('suspended', v_suspend), 0);
  exception when others then
    raise warning 'No se pudo revisar el registro de un correo sancionado (%)', sqlstate;
  end;
  return new;
end;
$$;

-- En auth.users los disparadores se crean solo si faltan, como los de avatars y attribution. Quien corre las migraciones
-- puede crearlos pero no es el dueño de esa tabla
do $$
begin
  if not exists (select 1 from pg_trigger where tgname = 'sanctioned_email_on_delete'
      and tgrelid = 'auth.users'::regclass) then
    create trigger sanctioned_email_on_delete before delete on auth.users
      for each row execute function public.sanctioned_email_on_delete();
  end if;
  if not exists (select 1 from pg_trigger where tgname = 'sanctioned_signup_check'
      and tgrelid = 'auth.users'::regclass) then
    create trigger sanctioned_signup_check after insert on auth.users
      for each row execute function public.sanctioned_signup_check();
  end if;
end $$;

-- ===================================================================== El acceso al contenido
-- La de 20270110000001 con una condición más. Una cuenta con suspensión vigente no tiene acceso a ninguna clase, ni a
-- las de muestra. Los accesos no se tocan y vuelven a contar al levantar la suspensión
create or replace function public.has_access(p_user uuid, p_lesson uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select p_user is not null
    and not exists (
      select 1 from public.account_suspensions sp where sp.user_id = p_user and sp.lifted_at is null)
    and exists (
    select 1
    from public.lessons l
    join public.blocks b on b.id = l.block_id
    join public.subjects s on s.id = b.subject_id
    where l.id = p_lesson
      and l.status in ('published', 'hidden') and b.status in ('published', 'hidden') and s.status in ('published', 'hidden')
      and (
        (l.is_free_sample and l.status = 'published' and b.status = 'published' and s.status = 'published')
        or exists (
          select 1 from public.access_grants g
          where g.user_id = p_user
            and g.revoked_at is null
            and g.starts_at <= now() and g.ends_at > now()
            and (
              g.scope = 'all_courses'
              or (g.scope = 'subject' and g.subject_id = s.id)
              or (g.scope = 'block' and g.block_id = b.id)
              or (g.scope = 'lesson' and g.lesson_id = l.id)
            )
        )
      )
  )
$$;

-- ===================================================================== El video
-- La de 20261212000001 con una condición más, después de la del dispositivo y antes de todo lo demás. La cuenta
-- suspendida recibe su propia razón y nada del video. No queda renglón en la bitácora de entregas, porque no se entregó
create or replace function public.lesson_playback_grant(p_lesson uuid, p_part integer default 1)
returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  uid uuid := auth.uid();
  staff boolean;
  asset public.lesson_assets%rowtype;
  mail text;
  resume integer;
  parts jsonb;
begin
  if uid is null then
    raise exception 'Se necesita una sesión para reproducir' using errcode = '42501';
  end if;
  if p_lesson is null or p_part is null or p_part not between 1 and 20 then
    return jsonb_build_object('ok', false, 'reason', 'no_access');
  end if;
  if not public.is_active_device() then
    return jsonb_build_object('ok', false, 'reason', 'device');
  end if;
  if public.account_is_suspended(uid) then
    return jsonb_build_object('ok', false, 'reason', 'suspended');
  end if;
  staff := public.can_manage_lesson(p_lesson);
  if not (staff or public.has_access(uid, p_lesson)) then
    return jsonb_build_object('ok', false, 'reason', 'no_access');
  end if;

  select * into asset from public.lesson_assets a
    where a.lesson_id = p_lesson and a.kind = 'video' and a.part = p_part
      and (a.bunny_video_id is not null or a.youtube_id is not null);
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'no_video');
  end if;

  -- Las partes, solo con título y duración. Nunca ids
  select coalesce(jsonb_agg(jsonb_build_object('part', a.part, 'title', a.title,
      'duration_seconds', a.duration_seconds) order by a.part), '[]'::jsonb)
    into parts
    from public.lesson_assets a
    where a.lesson_id = p_lesson and a.kind = 'video'
      and (a.bunny_video_id is not null or a.youtube_id is not null);

  -- Queda anotada la entrega. Es lo que B2 usa de evidencia aunque el progreso diga cero. Una fila por
  -- usuario, clase y parte cada minuto como mucho, porque la bitácora no se puede limpiar y el reproductor
  -- pide una dirección nueva cada vez que vence la firma. Así llamar en bucle no la hace crecer sin tope
  insert into public.lesson_playback_log (user_id, lesson_id, part, mode, staff)
    select uid, p_lesson, p_part,
      case when asset.bunny_video_id is not null then 'bunny' else 'youtube' end, staff
    where not exists (
      select 1 from public.lesson_playback_log l
      where l.user_id = uid and l.lesson_id = p_lesson and l.part = p_part
        and l.delivered_at > now() - interval '60 seconds');

  select u.email into mail from auth.users u where u.id = uid;
  select pr.max_position_seconds into resume from public.lesson_progress pr
    where pr.user_id = uid and pr.lesson_id = p_lesson and pr.part = p_part;

  return jsonb_build_object(
    'ok', true,
    'mode', case when asset.bunny_video_id is not null then 'bunny' else 'youtube' end,
    'video_id', asset.bunny_video_id,
    'youtube_id', case when asset.bunny_video_id is null then asset.youtube_id else null end,
    'part', asset.part,
    'duration_seconds', asset.duration_seconds,
    'parts', parts,
    'email', coalesce(mail, ''),
    -- Código opaco de la marca de agua. Se puede recalcular con el id de la cuenta para saber de quién es
    'watermark_code', upper(substr(encode(sha256(convert_to('studiare-wm-v1:' || uid::text, 'UTF8')), 'hex'), 1, 8)),
    'resume_seconds', coalesce(resume, 0),
    'staff', staff
  );
end;
$$;

-- ===================================================================== Las compras nuevas
-- Una cuenta suspendida no abre una orden ni una compra del carrito. Solo frena lo que nace en pending, que es como
-- nacen las dos desde open_course_order y open_course_checkout. Los avisos de la pasarela no insertan aquí, cambian el
-- estado de lo que ya existe, así que un pago abierto antes de suspender se registra igual y el dinero no se pierde de
-- vista. No va en course_subscriptions, porque ahí sí inserta el aviso de Stripe cuando el cobro ya ocurrió
create or replace function public.suspended_account_no_purchase() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.status = 'pending' and public.account_is_suspended(new.user_id) then
    raise exception 'Esta cuenta está suspendida y no puede comprar' using errcode = '42501', hint = 'suspended';
  end if;
  return new;
end;
$$;
drop trigger if exists orders_suspended_no_purchase on public.orders;
create trigger orders_suspended_no_purchase before insert on public.orders
  for each row execute function public.suspended_account_no_purchase();
drop trigger if exists course_checkouts_suspended_no_purchase on public.course_checkouts;
create trigger course_checkouts_suspended_no_purchase before insert on public.course_checkouts
  for each row execute function public.suspended_account_no_purchase();

-- La de 20261228000001 con una condición más. Una cuenta suspendida no abre el cobro de un plan. Contesta unavailable,
-- una razón que create-plan-checkout ya conoce, así que no hay que volver a publicar esa función
create or replace function public.open_plan_checkout(p_user uuid, p_product uuid, p_billing text)
returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_product public.products%rowtype;
  v_price text;
  v_amount numeric(10, 2);
begin
  if p_user is null or p_product is null or p_billing is null or p_billing not in ('month', 'year') then
    raise exception 'Faltan datos de la suscripción' using errcode = '22023';
  end if;
  if not exists (select 1 from auth.users where id = p_user) then
    raise exception 'La cuenta no existe' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('course-plan:' || p_user::text, 0));

  if not public.course_plans_enabled() then
    return jsonb_build_object('ok', false, 'reason', 'unavailable');
  end if;
  if public.account_is_suspended(p_user) then
    return jsonb_build_object('ok', false, 'reason', 'unavailable');
  end if;
  select * into v_product from public.products where id = p_product;
  if not found or v_product.kind <> 'plan' or not v_product.visible then
    return jsonb_build_object('ok', false, 'reason', 'unavailable');
  end if;
  select c.stripe_price_id, c.amount_mxn into v_price, v_amount
    from public.current_product_prices c where c.product_id = p_product and c.billing = p_billing;
  if v_price is null or v_amount is null then
    return jsonb_build_object('ok', false, 'reason', 'no_price');
  end if;
  -- Una suscripción sin pago, aunque Stripe ya la marque activa, no estorba, porque quien paga primero gana. Una
  -- que ya dio acceso y sigue vigente, aunque esté marcada para cancelarse, se administra desde el portal
  if public.course_subscription_has_live_access(p_user, null) then
    return jsonb_build_object('ok', false, 'reason', 'already_subscribed');
  end if;
  return jsonb_build_object(
    'ok', true, 'product_id', v_product.id, 'plan', v_product.plan, 'billing', p_billing,
    'stripe_price_id', v_price, 'amount_cents', (v_amount * 100)::bigint);
end;
$$;

-- ===================================================================== Bitácora del admin
-- Se suman los tres tipos nuevos a los que ya existan en el CHECK, sin reemplazar la lista. Idempotente. Es el mismo
-- bloque de 20270118000003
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
    from unnest(v_current || array['user_suspended', 'user_unsuspended', 'access_revoked_sanction']) as x;
  alter table public.admin_course_actions drop constraint if exists admin_course_actions_action_check;
  execute format(
    'alter table public.admin_course_actions add constraint admin_course_actions_action_check check (action in (%s))',
    (select string_agg(quote_literal(x), ', ') from unnest(v_all) as x)
  );
end $$;

-- ===================================================================== Suspender y levantar
-- Por qué quien llama no puede suspender esa cuenta, o null si puede. Nadie la ejecuta por la API
create or replace function public.account_suspend_blocker(p_user uuid) returns text
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if p_user is null or not exists (select 1 from auth.users u where u.id = p_user) then
    return 'account_missing';
  end if;
  if p_user = auth.uid() then
    return 'self';
  end if;
  if coalesce((select r.role::text from public.user_roles r where r.user_id = p_user), 'student') <> 'student' then
    return 'staff';
  end if;
  if public.account_is_suspended(p_user) then
    return 'already_suspended';
  end if;
  if public.billing_blocks_account_deletion(p_user)
     or exists (
       select 1 from public.course_subscriptions cs
       where cs.user_id = p_user and cs.status in ('incomplete', 'active', 'past_due')
         and not cs.cancel_at_period_end
         and (cs.current_period_end is null or cs.current_period_end > now())) then
    return 'active_subscription';
  end if;
  return null;
end;
$$;

-- Lo que la ficha muestra. suspension es la vigente (motivo, desde cuándo y origen) o null. blocker es por qué no se
-- puede suspender, o null. times es cuántas veces se le ha suspendido, contando la vigente. purchase_revoke_enabled
-- dice si el ajuste deja quitar un acceso de compra por sanción
create or replace function public.admin_user_sanction_state(p_user uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform public.course_admin_gate();
  return jsonb_build_object(
    'suspension', (
      select jsonb_build_object('reason', sp.reason, 'suspended_at', sp.suspended_at, 'origin', sp.origin)
      from public.account_suspensions sp where sp.user_id = p_user and sp.lifted_at is null),
    'blocker', public.account_suspend_blocker(p_user),
    'times', (select count(*)::integer from public.account_suspensions sp where sp.user_id = p_user),
    'purchase_revoke_enabled', public.sanction_policy_on('revokePurchasedAccess'));
end;
$$;

-- Suspende una cuenta, con motivo. Toma el candado de la cuenta, el mismo de admin_delete_user y delete_my_account,
-- y revisa los candados ya con él. Dos administradores a la vez dejan una sola suspensión y un solo renglón
create or replace function public.admin_suspend_user(p_user uuid, p_reason text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_blocker text;
  v_id bigint;
  v_hash text;
begin
  perform public.course_admin_gate();
  if p_reason is null or char_length(btrim(p_reason)) < 3 or char_length(p_reason) > 300 then
    raise exception 'Escribe el motivo, de 3 a 300 letras' using errcode = '22023', hint = 'reason';
  end if;
  if p_user is not null then
    perform pg_advisory_xact_lock(hashtextextended('sync:' || p_user::text, 0));
  end if;
  v_blocker := public.account_suspend_blocker(p_user);
  if v_blocker is not null then
    raise exception '%', case v_blocker
        when 'account_missing' then 'La cuenta no existe'
        when 'self' then 'Nadie suspende su propia cuenta'
        when 'staff' then 'Solo se suspende a un alumno. Primero quítale el permiso de instructor o de administrador'
        when 'already_suspended' then 'Esta cuenta ya está suspendida'
        else 'Esta cuenta tiene un plan con cobro automático. Primero se cancela'
      end
      using errcode = '22023', hint = v_blocker;
  end if;
  -- La huella del correo de hoy, por si lo cambia antes de eliminar la cuenta. Si no se puede calcular, se suspende igual
  begin
    select case when nullif(btrim(u.email), '') is null then null else public.attribution_email_hash(u.email) end
      into v_hash from auth.users u where u.id = p_user;
  exception when others then
    v_hash := null;
  end;
  insert into public.account_suspensions (user_id, origin, reason, suspended_by, email_hmac)
    values (p_user, 'admin', btrim(p_reason), auth.uid(), v_hash)
    returning id into v_id;
  perform public.log_course_action('user_suspended', p_user, v_id::text, jsonb_build_object('reason', btrim(p_reason)));
end;
$$;

-- Levanta la suspensión vigente. Devuelve false si no había ninguna. La nota es opcional
create or replace function public.admin_unsuspend_user(p_user uuid, p_note text default null) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_id bigint;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  perform public.course_admin_gate();
  if v_note is not null and char_length(v_note) > 300 then
    raise exception 'La nota no pasa de 300 letras' using errcode = '22023', hint = 'reason';
  end if;
  if p_user is not null then
    perform pg_advisory_xact_lock(hashtextextended('sync:' || p_user::text, 0));
  end if;
  update public.account_suspensions
    set lifted_at = now(), lifted_by = auth.uid(), lift_note = v_note
    where user_id = p_user and lifted_at is null
    returning id into v_id;
  if v_id is null then
    return false;
  end if;
  perform public.log_course_action('user_unsuspended', p_user, v_id::text,
    jsonb_strip_nulls(jsonb_build_object('reason', v_note)));
  return true;
end;
$$;

-- ===================================================================== Quitar un acceso de compra por sanción
-- Sin devolución. Solo marca el acceso, una vez, y deja la orden como estaba. No toca dinero. Devuelve false si ya
-- estaba quitado. Rechaza con 22023 y un hint
--   sanction_revoke_disabled  el ajuste revokePurchasedAccess está apagado
--   reason                    falta el motivo
--   grant_missing             el acceso no existe
--   not_purchase              el acceso no viene de una compra. Ese se quita con admin_revoke_course_access
create or replace function public.admin_revoke_purchased_access(p_grant uuid, p_reason text) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user uuid;
  v_source text;
  v_order uuid;
  v_done boolean;
begin
  perform public.course_admin_gate();
  if not public.sanction_policy_on('revokePurchasedAccess') then
    raise exception 'Quitar un acceso comprado sin devolución está apagado' using errcode = '22023',
      hint = 'sanction_revoke_disabled';
  end if;
  if p_reason is null or char_length(btrim(p_reason)) < 3 or char_length(p_reason) > 300 then
    raise exception 'Escribe el motivo, de 3 a 300 letras' using errcode = '22023', hint = 'reason';
  end if;
  select g.user_id, g.source, g.order_id into v_user, v_source, v_order
    from public.access_grants g where g.id = p_grant;
  if v_user is null then
    raise exception 'El acceso no existe' using errcode = '22023', hint = 'grant_missing';
  end if;
  if v_source <> 'purchase' then
    raise exception 'Este acceso no viene de una compra. Se quita con el botón Quitar' using errcode = '22023',
      hint = 'not_purchase';
  end if;
  v_done := public.revoke_access(p_grant, 'admin', auth.uid());
  if v_done then
    perform public.log_course_action('access_revoked_sanction', v_user, p_grant::text,
      jsonb_build_object('reason', btrim(p_reason), 'order', v_order, 'refunded', false));
  end if;
  return v_done;
end;
$$;

-- ===================================================================== Permisos
-- Ayudas internas y disparadores. No las ejecuta nadie por la API
revoke all on function public.sanction_policy_on(text) from public, anon, authenticated, service_role;
revoke all on function public.account_is_suspended(uuid) from public, anon, authenticated, service_role;
revoke all on function public.account_suspend_blocker(uuid) from public, anon, authenticated, service_role;
revoke all on function public.account_suspensions_guard() from public, anon, authenticated, service_role;
revoke all on function public.sanctioned_emails_append_only() from public, anon, authenticated, service_role;
revoke all on function public.sanctioned_email_on_delete() from public, anon, authenticated, service_role;
revoke all on function public.sanctioned_signup_check() from public, anon, authenticated, service_role;
revoke all on function public.suspended_account_no_purchase() from public, anon, authenticated, service_role;

-- Las tres redefinidas quedan con los permisos que ya tenían
revoke all on function public.has_access(uuid, uuid) from public, anon, authenticated, service_role;
grant execute on function public.has_access(uuid, uuid) to service_role;
revoke all on function public.lesson_playback_grant(uuid, integer) from public, anon, authenticated, service_role;
grant execute on function public.lesson_playback_grant(uuid, integer) to authenticated;
revoke all on function public.open_plan_checkout(uuid, uuid, text) from public, anon, authenticated, service_role;
grant execute on function public.open_plan_checkout(uuid, uuid, text) to service_role;

-- El panel, con sesión. Cada una revisa por dentro quién llama
revoke all on function public.admin_user_sanction_state(uuid) from public, anon, service_role;
grant execute on function public.admin_user_sanction_state(uuid) to authenticated;
revoke all on function public.admin_suspend_user(uuid, text) from public, anon, service_role;
grant execute on function public.admin_suspend_user(uuid, text) to authenticated;
revoke all on function public.admin_unsuspend_user(uuid, text) from public, anon, service_role;
grant execute on function public.admin_unsuspend_user(uuid, text) to authenticated;
revoke all on function public.admin_revoke_purchased_access(uuid, text) from public, anon, service_role;
grant execute on function public.admin_revoke_purchased_access(uuid, text) to authenticated;

-- Comprobación. Debe dar true, true, false, true y true
select
  to_regclass('public.account_suspensions') is not null
    and to_regclass('public.sanctioned_emails') is not null as tablas_de_sancion,
  exists (select 1 from public.platform_settings where key = 'sanction_policy') as ajuste_de_sancion,
  has_function_privilege('anon', 'public.admin_suspend_user(uuid, text)', 'execute')
    or has_function_privilege('anon', 'public.admin_revoke_purchased_access(uuid, text)', 'execute')
    or has_function_privilege('authenticated', 'public.account_is_suspended(uuid)', 'execute') as la_api_sanciona,
  position('account_suspensions' in pg_get_functiondef('public.has_access(uuid, uuid)'::regprocedure)) > 0
    as acceso_revisa_suspension,
  (select count(*) = 2 from pg_trigger
    where tgrelid = 'auth.users'::regclass
      and tgname in ('sanctioned_email_on_delete', 'sanctioned_signup_check')) as disparadores_de_registro;
