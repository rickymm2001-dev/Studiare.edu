-- Una sola sesión abierta por cuenta, sin tope de dispositivos registrados (decisión del dueño, 2026-12-10).
-- Cambia lo que puso 20261201000001_access_devices.sql y no duplica nada de lo demás.
--
-- ADVERTENCIA. Si 20261201000001 se vuelve a correr, después debe correrse esta otra vez, porque la vieja
-- redefine device_gate y claim_device con el tope de dos dispositivos y la nueva debe volver a ganar. La vieja
-- no se edita.
--
-- Por qué. El tope de dos dispositivos registrados dejaba sin salida a un alumno legítimo. El id de dispositivo
-- vive en el navegador, así que el sitio de prueba, el de producción y otro navegador de la misma computadora
-- cuentan como equipos distintos, y quien llegaba al tope solo podía escribir a soporte. La regla de fondo, que
-- la cuenta no se use en dos lugares a la vez, ya la da device_sessions (una fila por cuenta, gana el último en
-- entrar y el anterior sale con other_device). Esa regla se queda intacta.
--
-- Qué cambia
--   - Se quita el tope. claim_device ya no lanza DV002 y device_gate ya no contesta full. Cualquier equipo nuevo
--     entra y se registra en user_devices, que queda como historial de dónde se ha abierto la cuenta, para el
--     alumno y para el administrador. Un equipo registrado dado de baja puede volver a registrarse, como antes
--   - El freno de cambios de dispositivo (DV001, device_limits, 3 cambios en 24 horas) deja de bloquear. Pasa a
--     ser solo una señal. Al llegar al tope claim_device deja el aviso device_switching al administrador, que es
--     la señal de una cuenta compartida. Para volver a bloquear, device_policy.blockSwitching en true
--   - device_cap_reached ya no aplica. Su lugar lo toma device_many_devices, el aviso de una cuenta que registra
--     muchos equipos distintos en la ventana (manyDevicesAfter, 4 en windowHours)
--   - La política (platform_settings, clave device_policy) deja de tener maxDevices y suma blockSwitching (false) y
--     manyDevicesAfter (4). Una función nueva, device_rules(), la lee. device_policy() queda como estaba, sin uso. El
--     valor maxDevices que pudiera quedar guardado se quita de la fila y ya nada lo lee
--
-- Qué NO cambia
--   - El código del correo en un equipo nuevo (DV003, requireCode). Sigue gobernado por device_policy.requireCode
--     y por su valor actual. Con requireCode en false, claim_device no pide nada
--   - device_sessions, is_active_device, device_check, release_my_device, my_devices, admin_release_device y los
--     permisos de todo lo que no se redefine aquí
--
-- Es idempotente. Parte de las definiciones más recientes de cada función (20261201000001) y repite sus
-- permisos. No edita esa migración

-- ===================================================================== Política configurable
-- Los campos que faltan se agregan con su valor por omisión, y un valor que el administrador ya cambió se
-- conserva. maxDevices se quita porque ya no hay tope
update public.platform_settings
  set value = jsonb_build_object('blockSwitching', false, 'manyDevicesAfter', 4) || (value - 'maxDevices')
  where key = 'device_policy' and jsonb_typeof(value) = 'object';

insert into public.platform_settings (key, value)
  values ('device_policy',
    '{"requireCode":true,"blockSwitching":false,"releaseAlertAfter":3,"windowHours":24,"sessionChurnAfter":10,"manyDevicesAfter":4}')
  on conflict (key) do nothing;

-- device_policy() de 20261201000001 NO se toca. Cambiar sus columnas de salida pide soltarla, y esa migración se vuelve
-- a correr (idempotencia) y la recrearía con la forma vieja. Queda sin uso aquí, salvo release_my_device, que solo
-- lee window_hours y release_alert_after. La política nueva la lee device_rules(), sin max_devices y con
-- block_switching y many_devices_after
create or replace function public.device_rules(
  out require_code boolean, out block_switching boolean, out release_alert_after int, out window_hours int,
  out session_churn_after int, out many_devices_after int
) language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  cfg jsonb;
  raw numeric;
begin
  -- Valores de respaldo si platform_settings no tiene device_policy o no se entiende
  require_code := true;
  block_switching := false;
  release_alert_after := 3;
  window_hours := 24;
  session_churn_after := 10;
  many_devices_after := 4;
  select value into cfg from public.platform_settings where key = 'device_policy';
  if jsonb_typeof(cfg -> 'requireCode') = 'boolean' then
    require_code := (cfg ->> 'requireCode')::boolean;
  end if;
  if jsonb_typeof(cfg -> 'blockSwitching') = 'boolean' then
    block_switching := (cfg ->> 'blockSwitching')::boolean;
  end if;
  if jsonb_typeof(cfg -> 'releaseAlertAfter') = 'number' then
    raw := (cfg ->> 'releaseAlertAfter')::numeric;
    if raw = trunc(raw) and raw between 1 and 50 then release_alert_after := raw::int; end if;
  end if;
  if jsonb_typeof(cfg -> 'windowHours') = 'number' then
    raw := (cfg ->> 'windowHours')::numeric;
    if raw = trunc(raw) and raw between 1 and 168 then window_hours := raw::int; end if;
  end if;
  if jsonb_typeof(cfg -> 'sessionChurnAfter') = 'number' then
    raw := (cfg ->> 'sessionChurnAfter')::numeric;
    if raw = trunc(raw) and raw between 1 and 200 then session_churn_after := raw::int; end if;
  end if;
  if jsonb_typeof(cfg -> 'manyDevicesAfter') = 'number' then
    raw := (cfg ->> 'manyDevicesAfter')::numeric;
    if raw = trunc(raw) and raw between 2 and 50 then many_devices_after := raw::int; end if;
  end if;
end;
$$;

-- ===================================================================== Qué pasa con este dispositivo
-- registered, ya está registrado en la cuenta. ok_new, es nuevo y se registra al reclamar. needs_code, es nuevo
-- y la sesión no probó el correo (solo con requireCode). full ya no existe. Ayuda interna de claim_device,
-- device_status y log_rejected_claim
create or replace function public.device_gate(p_user uuid, p_device_id text) returns text
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  policy record;
  total_count int;
begin
  select * into policy from public.device_rules();
  if exists (
    select 1 from public.user_devices
    where user_id = p_user and device_hash = public.device_hash(p_device_id) and removed_at is null
  ) then
    return 'registered';
  end if;
  select count(*) into total_count from public.user_devices where user_id = p_user;
  -- El primer dispositivo de la cuenta no pide código. Crear la cuenta ya verificó el correo
  if policy.require_code and total_count > 0 and not public.session_is_code_verified() then
    return 'needs_code';
  end if;
  return 'ok_new';
end;
$$;

-- ===================================================================== Reclamar la cuenta
-- Misma firma que la de 20261201000001. Sin DV002. DV001 solo con blockSwitching. Una sola transacción por llamada
create or replace function public.claim_device(p_device_id text, p_label text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  uid uuid := auth.uid();
  sid text := nullif(auth.jwt() ->> 'session_id', '');
  held public.device_sessions%rowtype;
  claim_kind text;
  gate text;
  has_held boolean;
  limit_state record;
  pol record;
  churn int;
  recent_devices int;
begin
  if uid is null then
    raise exception 'Se necesita una sesión para reclamar el dispositivo' using errcode = '42501';
  end if;
  perform public.assert_device_input(p_device_id, p_label);
  -- Dos reclamos a la vez de la misma cuenta esperan su turno, así el conteo del límite no se burla
  perform pg_advisory_xact_lock(hashtextextended('device:' || uid::text, 0));

  select * into pol from public.device_rules();
  select * into held from public.device_sessions where user_id = uid;
  has_held := found;
  gate := public.device_gate(uid, p_device_id);
  if gate = 'needs_code' then
    raise exception 'Es un dispositivo nuevo y hay que confirmar tu correo con un código'
      using errcode = 'DV003',
            hint = 'Pide el código por correo y vuelve a intentarlo con la sesión que abre';
  end if;

  if not has_held then
    claim_kind := 'first';
  elsif held.device_id = p_device_id then
    claim_kind := 'refresh';
  else
    claim_kind := 'switch';
    -- El freno de cambios solo bloquea si el administrador lo pide. Si no, el cambio pasa y avisa más abajo
    if pol.block_switching then
      select * into limit_state from public.device_limit_status(uid);
      if limit_state.blocked then
        raise exception 'Cambiaste de dispositivo demasiadas veces en poco tiempo'
          using errcode = 'DV001',
                detail = to_char(limit_state.retry_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
                hint = 'Vuelve a intentarlo a la hora indicada o pide ayuda para que liberen tu cuenta';
      end if;
    end if;
  end if;

  -- Confirmar el mismo dispositivo con un token sin session_id no desamarra la cuenta de su sesión.
  -- Tomarla desde otro dispositivo sí cambia de sesión, porque la anterior ya no es la ganadora
  if claim_kind = 'refresh' then sid := coalesce(sid, held.session_id); end if;

  insert into public.device_sessions (user_id, device_id, label, session_id, claimed_at)
    values (uid, p_device_id, coalesce(p_label, ''), sid, now())
    on conflict (user_id) do update
      set device_id = excluded.device_id, label = excluded.label,
          session_id = excluded.session_id, claimed_at = excluded.claimed_at;

  -- Registro del dispositivo. Uno ya registrado solo se pone al día
  if gate = 'registered' then
    update public.user_devices
      set last_seen_at = now(), label = coalesce(nullif(p_label, ''), label)
      where user_id = uid and device_hash = public.device_hash(p_device_id) and removed_at is null;
  else
    insert into public.user_devices (user_id, device_hash, label)
      values (uid, public.device_hash(p_device_id), coalesce(p_label, ''));
    -- Muchos equipos distintos en la ventana. Es otra señal de una cuenta compartida
    select count(*) into recent_devices from public.user_devices
      where user_id = uid and created_at > now() - make_interval(hours => pol.window_hours);
    if recent_devices >= pol.many_devices_after then
      perform public.raise_admin_alert('device_many_devices', uid, jsonb_build_object('devices', recent_devices));
    end if;
  end if;

  -- Volver a confirmar el mismo dispositivo con la misma sesión no cambia nada y no se registra
  if claim_kind <> 'refresh' or held.session_id is distinct from sid then
    insert into public.device_claims (user_id, device_id, label, claimed_at, kind)
      values (uid, p_device_id, coalesce(p_label, ''), clock_timestamp(), claim_kind);
  end if;

  -- Quien tiene el device_id puede reclamar con sesiones nuevas una y otra vez como el mismo dispositivo. Un
  -- uso normal (salir y volver a entrar en el mismo navegador) deja pocos reclamos al día. Muchos, avisa
  if claim_kind = 'refresh' and held.session_id is distinct from sid then
    select count(*) into churn from public.device_claims
      where user_id = uid and kind = 'refresh' and not rejected
        and claimed_at > now() - make_interval(hours => pol.window_hours);
    if churn >= pol.session_churn_after then
      perform public.raise_admin_alert('device_session_churn', uid, jsonb_build_object('refreshes', churn));
    end if;
  end if;

  -- Si con este cambio la cuenta llegó al tope de cambios de la ventana, se avisa al administrador. Sin
  -- blockSwitching el cambio ya pasó y esto es solo la señal. Con él, el siguiente se rechaza
  if claim_kind = 'switch' then
    select * into limit_state from public.device_limit_status(uid);
    if limit_state.blocked then
      perform public.raise_admin_alert('device_switching', uid, jsonb_build_object('source', 'claim_device'));
    end if;
  end if;
end;
$$;

-- Deja asentado un reclamo que el servidor rechazó, y el aviso al administrador. Ya no hay rechazo por tope de
-- dispositivos. Solo queda el del freno de cambios, y solo con blockSwitching. claim_device no puede asentarlo
-- porque su excepción deshace sus escrituras. Solo escribe si el servidor confirma que ese reclamo se rechazaría
-- ahora mismo y no repite el mismo rechazo en pocos minutos. Devuelve si escribió algo
create or replace function public.log_rejected_claim(p_device_id text, p_label text) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  uid uuid := auth.uid();
  dedupe_minutes constant int := 5;
  held public.device_sessions%rowtype;
  limit_state record;
  gate text;
  pol record;
begin
  if uid is null then
    raise exception 'Se necesita una sesión para registrar el reclamo' using errcode = '42501';
  end if;
  perform public.assert_device_input(p_device_id, p_label);
  perform pg_advisory_xact_lock(hashtextextended('device:' || uid::text, 0));

  select * into pol from public.device_rules();
  if not pol.block_switching then return false; end if;
  gate := public.device_gate(uid, p_device_id);
  if gate = 'needs_code' then return false; end if;

  select * into held from public.device_sessions where user_id = uid;
  if not found or held.device_id = p_device_id then return false; end if;
  select * into limit_state from public.device_limit_status(uid);
  if not limit_state.blocked then return false; end if;
  if exists (
    select 1 from public.device_claims
    where user_id = uid and device_id = p_device_id and rejected
      and claimed_at > now() - make_interval(mins => dedupe_minutes)
  ) then return false; end if;

  insert into public.device_claims (user_id, device_id, label, claimed_at, kind, rejected)
    values (uid, p_device_id, coalesce(p_label, ''), clock_timestamp(), 'switch', true);
  perform public.raise_admin_alert('device_switching', uid, jsonb_build_object('source', 'rejected'));
  return true;
end;
$$;

-- ===================================================================== Permisos de las funciones
-- Los mismos de 20261201000001. device_rules es nueva y no la ejecuta nadie por la API
revoke all on function public.device_rules() from public, anon, authenticated, service_role;
revoke all on function public.device_gate(uuid, text) from public, anon, authenticated, service_role;
revoke all on function public.claim_device(text, text) from public, anon, service_role;
grant execute on function public.claim_device(text, text) to authenticated;
revoke all on function public.log_rejected_claim(text, text) from public, anon, service_role;
grant execute on function public.log_rejected_claim(text, text) to authenticated;
