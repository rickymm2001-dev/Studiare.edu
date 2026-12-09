-- Preparación de la regla de dispositivos para las pruebas anteriores a A1. Corre una vez, justo después
-- de las migraciones y antes de la primera prueba.
-- A1 (20261201000001) pide un código del correo para registrar un dispositivo nuevo y pone un tope de dos
-- dispositivos por cuenta. Las pruebas anteriores registran varios dispositivos por cuenta, sin código, para
-- probar otras cosas (permisos por fila, sincronización, pagos). Aquí se comprueba primero que la migración
-- deja la regla estricta por defecto, que es lo que llega al proyecto real, y después se afloja solo para
-- esas pruebas. access_devices_test.sql vuelve a poner la regla estricta al empezar y es quien la prueba
\set ON_ERROR_STOP on

do $$
declare
  seeded jsonb := (select value from public.platform_settings where key = 'device_policy');
  pol record;
begin
  if seeded is null then
    raise exception 'FALLA. La migración de A1 no sembró device_policy';
  end if;
  if (seeded ->> 'maxDevices')::int <> 2 or (seeded ->> 'requireCode')::boolean is not true then
    raise exception 'FALLA. La regla por defecto debía ser dos dispositivos y código obligatorio, y es %', seeded;
  end if;
  select * into pol from public.device_policy();
  if pol.max_devices <> 2 or pol.require_code is not true then
    raise exception 'FALLA. device_policy() no lee la regla por defecto';
  end if;
end $$;

update public.platform_settings
  set value = '{"maxDevices":5,"requireCode":false,"releaseAlertAfter":3,"windowHours":24,"sessionChurnAfter":10}'
  where key = 'device_policy';

do $$
declare
  pol record;
begin
  select * into pol from public.device_policy();
  if pol.max_devices <> 5 or pol.require_code is not false then
    raise exception 'FALLA. La regla de dispositivos no quedó floja para las pruebas anteriores a A1';
  end if;
end $$;

\echo 'REGLA DE DISPOSITIVOS LISTA PARA LAS PRUEBAS ANTERIORES A A1'
