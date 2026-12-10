-- Preparación de la regla de dispositivos para las pruebas anteriores a A1. Corre una vez, justo después
-- de las migraciones y antes de la primera prueba.
-- A1 (20261201000001) pide un código del correo para registrar un dispositivo nuevo, y 20261231000001 quitó el tope
-- de dispositivos y dejó el freno de cambios (DV001) como solo un aviso, salvo con blockSwitching en true. Las
-- pruebas anteriores registran varios dispositivos por cuenta, sin código, y device_barrier_test.sql prueba el
-- bloqueo DV001. Aquí se comprueba primero que la migración deja la regla por defecto, que es lo que llega al
-- proyecto real, y después se cambia solo para esas pruebas. access_devices_test.sql vuelve a poner la regla por
-- defecto al empezar y es quien la prueba
\set ON_ERROR_STOP on

do $$
declare
  seeded jsonb := (select value from public.platform_settings where key = 'device_policy');
  pol record;
begin
  if seeded is null then
    raise exception 'FALLA. La migración de A1 no sembró device_policy';
  end if;
  if seeded ? 'maxDevices' or (seeded ->> 'requireCode')::boolean is not true
     or (seeded ->> 'blockSwitching')::boolean is not false then
    raise exception 'FALLA. La regla por defecto debía ser sin tope, código obligatorio y sin bloqueo de cambios, y es %', seeded;
  end if;
  select * into pol from public.device_policy();
  if pol.require_code is not true or pol.block_switching is not false or pol.many_devices_after <> 4 then
    raise exception 'FALLA. device_policy() no lee la regla por defecto';
  end if;
end $$;

update public.platform_settings
  set value = '{"requireCode":false,"blockSwitching":true,"releaseAlertAfter":3,"windowHours":24,"sessionChurnAfter":10,"manyDevicesAfter":50}'
  where key = 'device_policy';

do $$
declare
  pol record;
begin
  select * into pol from public.device_policy();
  if pol.block_switching is not true or pol.require_code is not false then
    raise exception 'FALLA. La regla de dispositivos no quedó floja para las pruebas anteriores a A1';
  end if;
end $$;

\echo 'REGLA DE DISPOSITIVOS LISTA PARA LAS PRUEBAS ANTERIORES A A1'
