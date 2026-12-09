-- A1. Acceso con correo y contraseña, dos dispositivos por cuenta y avisos al administrador
-- (docs/PLAN_PREGRADO.md, secciones 3 y 4.6, y D-152). Construye sobre lo que ya existe y no lo duplica.
--
-- Qué se conserva de 20261007000001_single_device.sql y 20261008000001_device_barrier.sql
--   - device_sessions es la sesión activa. Una sola. Gana el último en entrar
--   - is_active_device() cambia en un punto (ver abajo). Las políticas que la usan no se tocan
--   - device_claims es la bitácora de cambios, y el tope de cambios (DV001) sigue igual
--
-- Qué suma esta migración
--   - user_devices. Hasta dos dispositivos REGISTRADOS por cuenta. Quitar uno es marcarlo (removed_at), la
--     fila no se borra. Cada quien lee solo los suyos, el administrador todos. Nadie escribe directo
--   - admin_alerts. Avisos para el administrador. Solo el administrador los lee. Los escriben funciones del
--     servidor con raise_admin_alert, que otros bloques (contracargos, reembolsos) también pueden usar
--   - claim_device ahora también registra el dispositivo. Rechaza un tercero con DV002 y un dispositivo
--     nuevo sin código verificado con DV003. Los dos errores deshacen lo que escribió la función, así que
--     el aviso al administrador del tercero lo deja log_rejected_claim, como ya hace con DV001
--   - user_devices guarda solo el HASH del device_id (sha256), nunca el id en claro, y no se lee por la API.
--     La lista sale de my_devices(device_id), con el id de la fila, las fechas y is_current calculada aquí.
--     La baja recibe el id de la fila. El device_id es la única prueba de que un equipo está registrado
--   - device_check(device_id) dice al cliente si este dispositivo es el activo (mine, other o unclaimed). La API
--     ya no puede leer device_sessions.device_id, por columna, y el cliente deja de leer esa tabla
--   - device_status(device_id) dice al cliente en qué caso está este dispositivo antes de reclamar
--   - release_my_device(id de la fila) da de baja un dispositivo propio, desde Configuración, Dispositivos.
--     Solo la sesión activa o una que probó el correo puede darlo de baja
--   - is_active_device() se vuelve a crear. Sin fila en device_sessions solo deja pasar a una cuenta que nunca
--     registró un dispositivo. Así liberar o dar de baja no abre la cuenta a todas sus sesiones
--   - admin_release_device (se vuelve a crear) también da de baja los dispositivos registrados
--   - admin_resolve_alert(id) marca un aviso como atendido. Es lo único que el administrador cambia
--
-- Código por correo solo en dispositivo nuevo (decisión de Ricardo)
--   Un dispositivo que no está registrado, en una cuenta que ya tuvo alguno, solo se registra desde una
--   sesión que probó el correo. Se lee del claim amr del token de Supabase Auth (auth.jwt() -> 'amr'). Una
--   sesión de solo contraseña trae el método password. Una que pasó por código, enlace, Google o
--   recuperación trae otro método de la lista de session_is_code_verified. El primer dispositivo de una
--   cuenta no pide código, porque crear la cuenta ya verificó el correo. La regla se apaga con
--   platform_settings, clave device_policy, requireCode en false, sin otra migración. Es un freno contra
--   compartir cuentas y no una barrera contra quien manipule su navegador, como dice la migración 7.
--   PUNTO PARA REVISAR. Los nombres exactos de los métodos amr vienen de la documentación de Auth y no se
--   pudieron probar contra un servidor real en esta máquina. Hay que verlo en el proyecto de ensayo (A2)
--
-- Es idempotente. No edita las migraciones 20261007000001 ni 20261008000001

-- ===================================================================== Política configurable
-- maxDevices dispositivos registrados por cuenta (2), requireCode (true), releaseAlertAfter bajas en
-- windowHours horas (3 en 24) para avisar al administrador, y sessionChurnAfter reclamos del mismo
-- dispositivo con sesión nueva en esa ventana (10) para el aviso device_session_churn. No pisa un valor que
-- el administrador cambió
insert into public.platform_settings (key, value)
  values ('device_policy',
    '{"maxDevices":2,"requireCode":true,"releaseAlertAfter":3,"windowHours":24,"sessionChurnAfter":10}')
  on conflict (key) do nothing;

create or replace function public.device_policy(
  out max_devices int, out require_code boolean, out release_alert_after int, out window_hours int,
  out session_churn_after int
) language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  cfg jsonb;
  raw numeric;
begin
  -- Valores de respaldo si platform_settings no tiene device_policy o no se entiende
  max_devices := 2;
  require_code := true;
  release_alert_after := 3;
  window_hours := 24;
  session_churn_after := 10;
  select value into cfg from public.platform_settings where key = 'device_policy';
  if jsonb_typeof(cfg -> 'maxDevices') = 'number' then
    raw := (cfg ->> 'maxDevices')::numeric;
    if raw = trunc(raw) and raw between 1 and 5 then max_devices := raw::int; end if;
  end if;
  if jsonb_typeof(cfg -> 'requireCode') = 'boolean' then
    require_code := (cfg ->> 'requireCode')::boolean;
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
end;
$$;

-- ===================================================================== Dispositivos registrados
-- Huella de un device_id. sha256 viene con Postgres (como en 20261022000002), sin pgcrypto. El id es un
-- azar de 122 bits, así que la huella no se puede invertir probando. Ayuda interna
create or replace function public.device_hash(p_device_id text) returns text
language sql immutable set search_path = public, pg_temp as $$
  select encode(sha256(convert_to(p_device_id, 'UTF8')), 'hex')
$$;

create table if not exists public.user_devices (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  -- Huella (sha256 en hexadecimal) del id aleatorio del navegador. El id en claro no se guarda aquí, porque
  -- quien lo lea puede copiarlo a otro navegador y pasar por un equipo registrado
  device_hash text not null check (char_length(device_hash) = 64),
  label text not null default '' check (char_length(label) <= 80),
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  -- Baja. Marcar y no borrar, para conservar el historial. removed_by sin llave foránea a propósito, para
  -- que borrar a un administrador no edite filas. Es el mismo usuario si se dio de baja él mismo
  removed_at timestamptz,
  removed_by uuid,
  check ((removed_at is null) = (removed_by is null))
);
-- Un mismo dispositivo no se registra dos veces a la vez, pero uno dado de baja puede volver a registrarse
create unique index if not exists user_devices_active_unique
  on public.user_devices (user_id, device_hash) where removed_at is null;
create index if not exists user_devices_user on public.user_devices (user_id, created_at);

-- Ni borrar ni deshacer una baja ni cambiar de dueño. Solo se actualizan la etiqueta, la última vez y la baja.
-- Borrar la cuenta entera sí limpia sus filas (cascada), porque entonces ya no existe el usuario
create or replace function public.guard_user_device_changes() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  -- En un disparador por sentencia NEW y OLD no existen, así que el vaciado se corta aquí
  if tg_op = 'TRUNCATE' then
    raise exception 'Los dispositivos solo se dan de baja, no se borran' using errcode = '42501';
  end if;
  if tg_op = 'DELETE' then
    if not exists (select 1 from auth.users where id = old.user_id) then return old; end if;
    raise exception 'Los dispositivos solo se dan de baja, no se borran' using errcode = '42501';
  end if;
  if new.user_id is distinct from old.user_id or new.device_hash is distinct from old.device_hash
     or new.created_at is distinct from old.created_at then
    raise exception 'Un dispositivo registrado no cambia de dueño ni de id' using errcode = '42501';
  end if;
  if old.removed_at is not null
     and (new.removed_at is distinct from old.removed_at or new.removed_by is distinct from old.removed_by) then
    raise exception 'Una baja de dispositivo no se deshace' using errcode = '42501';
  end if;
  return new;
end;
$$;
drop trigger if exists user_devices_guard on public.user_devices;
create trigger user_devices_guard before update or delete on public.user_devices
  for each row execute function public.guard_user_device_changes();
drop trigger if exists user_devices_no_truncate on public.user_devices;
create trigger user_devices_no_truncate before truncate on public.user_devices
  for each statement execute function public.guard_user_device_changes();

-- Datos que ya traían las cuentas con un dispositivo activo antes de esta migración
insert into public.user_devices (user_id, device_hash, label, created_at, last_seen_at)
  select user_id, public.device_hash(device_id), label, claimed_at, claimed_at from public.device_sessions
  on conflict (user_id, device_hash) where removed_at is null do nothing;

-- ===================================================================== Avisos para el administrador
create table if not exists public.admin_alerts (
  id bigint generated always as identity primary key,
  -- Texto libre con forma fija, para que otros bloques sumen sus tipos sin otra migración. Los de A1 son
  -- device_switching, device_releases, device_cap_reached y device_session_churn
  kind text not null check (kind ~ '^[a-z][a-z0-9_]{2,39}$'),
  -- Cuenta de la que trata el aviso, si trata de una. Sin llave foránea con borrado, el aviso se va con la cuenta
  user_id uuid references auth.users (id) on delete cascade,
  detail jsonb not null default '{}' check (jsonb_typeof(detail) = 'object'),
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid,
  check ((resolved_at is null) = (resolved_by is null))
);
create index if not exists admin_alerts_open on public.admin_alerts (created_at desc) where resolved_at is null;
create index if not exists admin_alerts_user_kind on public.admin_alerts (user_id, kind, created_at desc);

-- Solo se cambia resolved_at y resolved_by, una vez. No se borra
create or replace function public.guard_admin_alert_changes() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if tg_op = 'TRUNCATE' then
    raise exception 'Los avisos del administrador no se borran' using errcode = '42501';
  end if;
  if tg_op = 'DELETE' then
    if old.user_id is not null and not exists (select 1 from auth.users where id = old.user_id) then
      return old;
    end if;
    raise exception 'Los avisos del administrador no se borran' using errcode = '42501';
  end if;
  if new.id is distinct from old.id or new.kind is distinct from old.kind
     or new.user_id is distinct from old.user_id or new.detail is distinct from old.detail
     or new.created_at is distinct from old.created_at then
    raise exception 'Un aviso solo cambia al atenderlo' using errcode = '42501';
  end if;
  if old.resolved_at is not null
     and (new.resolved_at is distinct from old.resolved_at or new.resolved_by is distinct from old.resolved_by) then
    raise exception 'Un aviso atendido no se reabre' using errcode = '42501';
  end if;
  return new;
end;
$$;
drop trigger if exists admin_alerts_guard on public.admin_alerts;
create trigger admin_alerts_guard before update or delete on public.admin_alerts
  for each row execute function public.guard_admin_alert_changes();
drop trigger if exists admin_alerts_no_truncate on public.admin_alerts;
create trigger admin_alerts_no_truncate before truncate on public.admin_alerts
  for each statement execute function public.guard_admin_alert_changes();

-- Deja un aviso, salvo que ya haya uno igual sin atender de la misma cuenta en las últimas p_dedupe_hours
-- horas. Lo llaman otras funciones del servidor y no se ejecuta por la API. Devuelve si lo escribió
create or replace function public.raise_admin_alert(
  p_kind text, p_user uuid, p_detail jsonb default '{}'::jsonb, p_dedupe_hours int default 24
) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if p_user is not null and exists (
    select 1 from public.admin_alerts
    where user_id = p_user and kind = p_kind and resolved_at is null
      and created_at > now() - make_interval(hours => greatest(p_dedupe_hours, 0))
  ) then
    return false;
  end if;
  insert into public.admin_alerts (kind, user_id, detail) values (p_kind, p_user, coalesce(p_detail, '{}'::jsonb));
  return true;
end;
$$;

-- El administrador marca un aviso como atendido. Es idempotente. Devuelve si lo cambió
create or replace function public.admin_resolve_alert(p_id bigint) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  changed int;
begin
  if not public.is_admin() then
    raise exception 'Solo un administrador puede atender avisos' using errcode = '42501';
  end if;
  update public.admin_alerts set resolved_at = now(), resolved_by = auth.uid()
    where id = p_id and resolved_at is null;
  get diagnostics changed = row_count;
  return changed > 0;
end;
$$;

-- ===================================================================== Permisos por fila
-- Como device_claims, sin permisos de tabla para la API salvo la lectura que las políticas acotan. En
-- Supabase las tablas nuevas nacen con permisos para anon, authenticated y service_role
alter table public.user_devices enable row level security;
revoke all on public.user_devices from public, anon, authenticated, service_role;
revoke all on sequence public.user_devices_id_seq from public, anon, authenticated, service_role;
-- Sin lectura directa y sin política. Cada quien ve los suyos con my_devices y el administrador con
-- admin_user_devices. Así ni las huellas salen por la API
drop policy if exists user_devices_select on public.user_devices;

alter table public.admin_alerts enable row level security;
revoke all on public.admin_alerts from public, anon, authenticated, service_role;
revoke all on sequence public.admin_alerts_id_seq from public, anon, authenticated, service_role;
grant select on public.admin_alerts to authenticated;
drop policy if exists admin_alerts_select on public.admin_alerts;
create policy admin_alerts_select on public.admin_alerts for select to authenticated
  using ((select public.is_admin()));

-- ===================================================================== Sesión que probó el correo
-- true si el token trae un método de Auth que prueba el correo. Una sesión solo de contraseña, o solo de
-- renovación de token, no lo prueba. Acepta el claim amr como lista de objetos {method} y como lista de textos
create or replace function public.session_is_code_verified() returns boolean
language plpgsql stable set search_path = public, pg_temp as $$
declare
  amr jsonb := auth.jwt() -> 'amr';
  item jsonb;
  method text;
begin
  if amr is null or jsonb_typeof(amr) <> 'array' then return false; end if;
  for item in select value from jsonb_array_elements(amr) loop
    method := case jsonb_typeof(item) when 'object' then item ->> 'method' when 'string' then item #>> '{}' else null end;
    if method in ('otp', 'magiclink', 'email/signup', 'recovery', 'invite', 'email_change', 'oauth', 'sso/saml') then
      return true;
    end if;
  end loop;
  return false;
end;
$$;

-- ===================================================================== Qué pasa con este dispositivo
-- registered, ya está registrado en la cuenta. ok_new, es nuevo y hay lugar (se registra al reclamar). full,
-- la cuenta ya tiene el máximo de dispositivos. needs_code, es nuevo y hay lugar, pero la sesión no probó
-- el correo. Ayuda interna de claim_device, device_status y log_rejected_claim
create or replace function public.device_gate(p_user uuid, p_device_id text) returns text
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  policy record;
  active_count int;
  total_count int;
begin
  select * into policy from public.device_policy();
  if exists (
    select 1 from public.user_devices
    where user_id = p_user and device_hash = public.device_hash(p_device_id) and removed_at is null
  ) then
    return 'registered';
  end if;
  select count(*) filter (where removed_at is null), count(*) into active_count, total_count
    from public.user_devices where user_id = p_user;
  if active_count >= policy.max_devices then return 'full'; end if;
  -- El primer dispositivo de la cuenta no pide código. Crear la cuenta ya verificó el correo
  if policy.require_code and total_count > 0 and not public.session_is_code_verified() then
    return 'needs_code';
  end if;
  return 'ok_new';
end;
$$;

-- Lo que el cliente pregunta antes de reclamar, para saber si pide el código. Solo de quien llama
create or replace function public.device_status(p_device_id text) returns text
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'Se necesita una sesión para consultar el dispositivo' using errcode = '42501';
  end if;
  perform public.assert_device_input(p_device_id, null);
  return public.device_gate(uid, p_device_id);
end;
$$;

-- Lo que el cliente necesita saber de la sesión activa sin leer la fila. mine, este dispositivo es el activo.
-- other, ganó otro. unclaimed, la cuenta no tiene sesión activa (nadie ha reclamado o la liberaron), o el id
-- está vacío. Nunca devuelve el device_id ni la huella de otro equipo. Es el reemplazo de leer device_sessions,
-- cuyo device_id ya no puede leer la API
create or replace function public.device_check(p_device_id text) returns text
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  uid uuid := auth.uid();
  held text;
begin
  if uid is null then
    raise exception 'Se necesita una sesión para consultar el dispositivo' using errcode = '42501';
  end if;
  select device_id into held from public.device_sessions where user_id = uid;
  if not found or held = '' or p_device_id is null or p_device_id = '' then return 'unclaimed'; end if;
  return case when held = p_device_id then 'mine' else 'other' end;
end;
$$;

-- ===================================================================== Reclamar la cuenta
-- Misma firma que la de 20261008000001. Suma el registro de dispositivos, el tope de dos, el código del
-- dispositivo nuevo y el aviso al administrador. Una sola transacción por llamada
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
begin
  if uid is null then
    raise exception 'Se necesita una sesión para reclamar el dispositivo' using errcode = '42501';
  end if;
  perform public.assert_device_input(p_device_id, p_label);
  -- Dos reclamos a la vez de la misma cuenta esperan su turno, así el conteo del límite no se burla
  perform pg_advisory_xact_lock(hashtextextended('device:' || uid::text, 0));

  select * into held from public.device_sessions where user_id = uid;
  has_held := found;
  gate := public.device_gate(uid, p_device_id);
  if gate = 'full' then
    select * into pol from public.device_policy();
    raise exception 'Esta cuenta ya tiene % dispositivos registrados', pol.max_devices
      using errcode = 'DV002',
            hint = 'Da de baja uno en Configuración, Dispositivos, desde uno de los que ya tienes registrados';
  elsif gate = 'needs_code' then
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
    select * into limit_state from public.device_limit_status(uid);
    if limit_state.blocked then
      raise exception 'Cambiaste de dispositivo demasiadas veces en poco tiempo'
        using errcode = 'DV001',
              detail = to_char(limit_state.retry_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
              hint = 'Vuelve a intentarlo a la hora indicada o pide ayuda para que liberen tu cuenta';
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
  end if;

  -- Volver a confirmar el mismo dispositivo con la misma sesión no cambia nada y no se registra
  if claim_kind <> 'refresh' or held.session_id is distinct from sid then
    insert into public.device_claims (user_id, device_id, label, claimed_at, kind)
      values (uid, p_device_id, coalesce(p_label, ''), clock_timestamp(), claim_kind);
  end if;

  -- Quien tiene el device_id puede reclamar con sesiones nuevas una y otra vez como el mismo dispositivo. Un
  -- uso normal (salir y volver a entrar en el mismo navegador) deja pocos reclamos al día. Muchos, avisa
  if claim_kind = 'refresh' and held.session_id is distinct from sid then
    select * into pol from public.device_policy();
    select count(*) into churn from public.device_claims
      where user_id = uid and kind = 'refresh' and not rejected
        and claimed_at > now() - make_interval(hours => pol.window_hours);
    if churn >= pol.session_churn_after then
      perform public.raise_admin_alert('device_session_churn', uid, jsonb_build_object('refreshes', churn));
    end if;
  end if;

  -- Si con este cambio la cuenta llegó al tope de cambios, el siguiente se va a rechazar. Se avisa ya, en
  -- la misma transacción, porque un rechazo deshace lo que escribe la función
  if claim_kind = 'switch' then
    select * into limit_state from public.device_limit_status(uid);
    if limit_state.blocked then
      perform public.raise_admin_alert('device_switching', uid, jsonb_build_object('source', 'claim_device'));
    end if;
  end if;
end;
$$;

-- Deja asentado un reclamo que el servidor rechazó, y el aviso al administrador. claim_device no puede,
-- porque su excepción deshace sus escrituras. Solo escribe si el servidor confirma que ese reclamo se
-- rechazaría ahora mismo y no repite el mismo rechazo en pocos minutos. Devuelve si escribió algo
create or replace function public.log_rejected_claim(p_device_id text, p_label text) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  uid uuid := auth.uid();
  dedupe_minutes constant int := 5;
  held public.device_sessions%rowtype;
  limit_state record;
  gate text;
begin
  if uid is null then
    raise exception 'Se necesita una sesión para registrar el reclamo' using errcode = '42501';
  end if;
  perform public.assert_device_input(p_device_id, p_label);
  perform pg_advisory_xact_lock(hashtextextended('device:' || uid::text, 0));

  gate := public.device_gate(uid, p_device_id);
  if gate = 'full' then
    -- Un tercer dispositivo. No hay renglón en device_claims, que solo guarda cambios de dispositivo
    return public.raise_admin_alert(
      'device_cap_reached', uid, jsonb_build_object('label', left(coalesce(p_label, ''), 80)));
  end if;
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

-- ===================================================================== Dar de baja un dispositivo
-- Lista de los dispositivos registrados de quien llama, sin los dados de baja. No entrega el device_id ni su
-- huella, solo el id de la fila. is_current dice si p_device_id es el de este equipo, y se calcula aquí. La
-- puede llamar cualquier sesión de la cuenta, también una que el servidor rechazó, para mostrarle qué hay
create or replace function public.my_devices(p_device_id text default null)
returns table (id bigint, label text, created_at timestamptz, last_seen_at timestamptz, is_current boolean)
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  uid uuid := auth.uid();
  mine text;
begin
  if uid is null then
    raise exception 'Se necesita una sesión para ver los dispositivos' using errcode = '42501';
  end if;
  if p_device_id is not null and btrim(p_device_id) <> '' and char_length(p_device_id) <= 80 then
    mine := public.device_hash(p_device_id);
  end if;
  return query
    select d.id, d.label, d.created_at, d.last_seen_at, (mine is not null and d.device_hash = mine)
    from public.user_devices d
    where d.user_id = uid and d.removed_at is null
    order by d.created_at, d.id;
end;
$$;

-- Desde Configuración, Dispositivos. Solo un dispositivo propio y registrado, por el id de su fila. Devuelve
-- si lo dio de baja. Pide que la sesión que llama sea la activa de la cuenta o que haya probado el correo con
-- un código. Una sesión de solo contraseña que el servidor rechazó (DV002 o DV003) no lo cumple, y sin esto
-- bastaría la contraseña para dar de baja el dispositivo activo y abrirse paso.
-- Si el dispositivo era el que tenía la sesión activa, la cuenta queda libre (el que quede registrado la
-- reclama) y la baja cuenta como un cambio de dispositivo para el tope, para que dar de baja y volver a
-- registrar no sirva de atajo. Si el alumno da de baja seguido, se avisa al administrador
create or replace function public.release_my_device(p_id bigint) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  uid uuid := auth.uid();
  sid text := nullif(auth.jwt() ->> 'session_id', '');
  policy record;
  released public.user_devices%rowtype;
  held public.device_sessions%rowtype;
  caller_is_active boolean;
  recent int;
begin
  if uid is null then
    raise exception 'Se necesita una sesión para dar de baja un dispositivo' using errcode = '42501';
  end if;
  if p_id is null then
    raise exception 'Falta el dispositivo que se da de baja' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('device:' || uid::text, 0));

  select * into held from public.device_sessions where user_id = uid;
  caller_is_active := found and held.session_id is not null and held.session_id = sid;
  if not caller_is_active and not public.session_is_code_verified() then
    raise exception 'Para dar de baja un dispositivo hace falta la sesión activa o confirmar tu correo con un código'
      using errcode = '42501';
  end if;

  update public.user_devices set removed_at = now(), removed_by = uid
    where id = p_id and user_id = uid and removed_at is null
    returning * into released;
  if released.id is null then return false; end if;

  if held.user_id is not null and public.device_hash(held.device_id) = released.device_hash then
    delete from public.device_sessions where user_id = uid;
    insert into public.device_claims (user_id, device_id, label, claimed_at, kind)
      values (uid, held.device_id, released.label, clock_timestamp(), 'switch');
  end if;

  select * into policy from public.device_policy();
  select count(*) into recent from public.user_devices
    where user_id = uid and removed_by = uid and removed_at > now() - make_interval(hours => policy.window_hours);
  if recent >= policy.release_alert_after then
    perform public.raise_admin_alert('device_releases', uid, jsonb_build_object('releases', recent));
  end if;
  return true;
end;
$$;

-- ===================================================================== Funciones del administrador
-- Misma firma y mismo efecto que la de 20261008000001, y además da de baja los dispositivos registrados, para
-- que quien recupera su cuenta empiece de cero
create or replace function public.admin_release_device(target uuid) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  released public.device_sessions%rowtype;
begin
  if not public.is_admin() then
    raise exception 'Solo un administrador puede liberar una cuenta' using errcode = '42501';
  end if;
  if target is null or not exists (select 1 from auth.users where id = target) then
    raise exception 'No existe esa cuenta' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('device:' || target::text, 0));

  delete from public.device_sessions where user_id = target returning * into released;
  update public.user_devices set removed_at = now(), removed_by = auth.uid()
    where user_id = target and removed_at is null;
  insert into public.device_claims (user_id, device_id, label, claimed_at, kind, actor_id)
    values (target, coalesce(released.device_id, ''), coalesce(released.label, ''),
            clock_timestamp(), 'release', auth.uid());
  return released.user_id is not null;
end;
$$;

-- Los dispositivos de una cuenta, con los dados de baja, del más reciente al más antiguo
create or replace function public.admin_user_devices(target uuid)
returns table (id bigint, label text, created_at timestamptz, last_seen_at timestamptz,
               removed_at timestamptz, removed_by uuid)
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  max_rows constant int := 50;
begin
  if not public.is_admin() then
    raise exception 'Solo un administrador puede ver los dispositivos' using errcode = '42501';
  end if;
  return query
    select d.id, d.label, d.created_at, d.last_seen_at, d.removed_at, d.removed_by
    from public.user_devices d
    where d.user_id = target
    order by d.created_at desc, d.id desc
    limit max_rows;
end;
$$;

-- ===================================================================== Dispositivo activo
-- Misma firma y mismas reglas que la de 20261008000001, con un cambio. Sin fila en device_sessions ya no pasa
-- cualquier sesión. Solo pasa una cuenta que nunca registró un dispositivo (cuenta nueva, antes del primer
-- reclamo). Si la cuenta tiene o tuvo dispositivos registrados y no hay sesión activa, porque la liberó el
-- propio alumno o un administrador, nadie pasa hasta que un dispositivo reclame de nuevo. Sin esto, liberar
-- la cuenta dejaba pasar a todas sus sesiones, también a una que el servidor había rechazado
create or replace function public.is_active_device() returns boolean
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  uid uuid := auth.uid();
  held text;
  has_row boolean;
begin
  if uid is null then return false; end if;
  if public.is_admin() then return true; end if;
  select true, session_id into has_row, held from public.device_sessions where user_id = uid;
  if has_row is null then
    return not exists (select 1 from public.user_devices where user_id = uid);
  end if;
  if held is null then return true; end if;
  return held = nullif(auth.jwt() ->> 'session_id', '');
end;
$$;

-- ===================================================================== Nadie lee el device_id por la API
-- El device_id es lo único que prueba que un navegador es el registrado. La política device_sessions_select
-- sigue acotando por fila (cada quien la suya), pero la columna device_id ya no se puede leer. El cliente usa
-- device_check. user_id, label, session_id y claimed_at siguen legibles para quien lea esas columnas. Las
-- escrituras directas siguen sin permiso. device_claims no tiene permisos para la API desde 20261008000001
revoke all on public.device_sessions from public, anon, authenticated;
grant select (user_id, label, session_id, claimed_at) on public.device_sessions to authenticated;

-- ===================================================================== Permisos de las funciones
-- Las ayudas internas no las ejecuta nadie por la API. Las que ve el cliente las ejecuta solo una sesión
-- iniciada. Las del administrador las ejecuta cualquier sesión iniciada, pero ellas mismas piden is_admin()
revoke all on function public.device_policy() from public, anon, authenticated, service_role;
revoke all on function public.guard_user_device_changes() from public, anon, authenticated, service_role;
revoke all on function public.guard_admin_alert_changes() from public, anon, authenticated, service_role;
revoke all on function public.raise_admin_alert(text, uuid, jsonb, int) from public, anon, authenticated, service_role;
revoke all on function public.session_is_code_verified() from public, anon, authenticated, service_role;
revoke all on function public.device_gate(uuid, text) from public, anon, authenticated, service_role;
revoke all on function public.device_check(text) from public, anon, service_role;
grant execute on function public.device_check(text) to authenticated;
revoke all on function public.device_status(text) from public, anon, service_role;
grant execute on function public.device_status(text) to authenticated;
revoke all on function public.claim_device(text, text) from public, anon, service_role;
grant execute on function public.claim_device(text, text) to authenticated;
revoke all on function public.log_rejected_claim(text, text) from public, anon, service_role;
grant execute on function public.log_rejected_claim(text, text) to authenticated;
revoke all on function public.my_devices(text) from public, anon, service_role;
grant execute on function public.my_devices(text) to authenticated;
revoke all on function public.release_my_device(bigint) from public, anon, service_role;
grant execute on function public.release_my_device(bigint) to authenticated;
revoke all on function public.device_hash(text) from public, anon, authenticated, service_role;
revoke all on function public.admin_release_device(uuid) from public, anon, service_role;
grant execute on function public.admin_release_device(uuid) to authenticated;
revoke all on function public.admin_resolve_alert(bigint) from public, anon, service_role;
grant execute on function public.admin_resolve_alert(bigint) to authenticated;
revoke all on function public.admin_user_devices(uuid) from public, anon, service_role;
grant execute on function public.admin_user_devices(uuid) to authenticated;
