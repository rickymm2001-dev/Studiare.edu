-- La barrera del dispositivo contesta sí o no, nunca null
--
-- is_active_device() y release_my_device comparan la sesión guardada con el session_id del token. Aquí esa comparación queda
-- con coalesce, así el resultado siempre es verdadero o falso
--
-- Los tokens normales de Supabase traen session_id, así que nadie que use la página nota el cambio
--
-- Las dos salen de la definición que hay en la base (20261201000001) y solo cambia una línea de cada una. create or replace
-- conserva el dueño y los permisos (execute solo para authenticated), así que no hay revoke ni grant. Si 20261008000001 o
-- 20261201000001 se vuelven a correr, después va esta
--
-- No depende de las otras migraciones de seguridad. Es idempotente. Deshacer. Vuelve a crear las dos con su línea anterior
--   is_active_device     return held = nullif(auth.jwt() ->> 'session_id', '');
--   release_my_device    caller_is_active := found and held.session_id is not null and held.session_id = sid;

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
  return coalesce(held = nullif(auth.jwt() ->> 'session_id', ''), false);
end;
$$;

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
  caller_is_active := coalesce(found and held.session_id is not null and held.session_id = sid, false);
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
