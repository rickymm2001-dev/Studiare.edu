-- Pruebas de A1, acceso y dispositivos (migración 20261201000001). Corre después de device_barrier_test.sql
-- sobre la misma base, con usuarios propios. Para simular un token, as_user fija request.jwt.claims con sub,
-- session_id y amr, como hace PostgREST. Cada bloque falla con un error si algo no cumple.
\set ON_ERROR_STOP on

-- Esta prueba sí quiere la regla del código y sin bloqueo de cambios. device_policy_setup.sql los afloja o aprieta para las demás
update public.platform_settings
  set value = '{"requireCode":true,"releaseAlertAfter":3,"windowHours":24}'
  where key = 'device_policy';

-- ===================================================================== Ayudas de prueba
create or replace function pg_temp.as_user(uid text, sid text default null, amr jsonb default null) returns void
language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config(
    'request.jwt.claims',
    (jsonb_build_object('sub', uid, 'role', 'authenticated')
      || case when sid is null then '{}'::jsonb else jsonb_build_object('session_id', sid) end
      || case when amr is null then '{}'::jsonb else jsonb_build_object('amr', amr) end)::text,
    true
  );
  execute 'set local role authenticated';
end $$;

create or replace function pg_temp.expect(ok boolean, msg text) returns void language plpgsql as $$
begin
  if not coalesce(ok, false) then raise exception 'FALLA %', msg; end if;
end $$;

-- true si la sentencia la rechazan los permisos (sqlstate 42501)
create or replace function pg_temp.is_blocked(stmt text) returns boolean language plpgsql as $$
begin
  execute stmt;
  return false;
exception when insufficient_privilege then
  return true;
end $$;

-- El sqlstate con que falla una sentencia, o 'ok' si no falla
create or replace function pg_temp.state_of(stmt text) returns text language plpgsql as $$
begin
  execute stmt;
  return 'ok';
exception when others then
  return sqlstate;
end $$;

-- El id de la fila de un dispositivo registrado, para quien no puede leer la tabla (la API no la expone)
create or replace function pg_temp.did(uid text, dev text) returns bigint
language sql security definer set search_path = public, pg_temp as $$
  select id from public.user_devices
  where user_id = uid::uuid and device_hash = public.device_hash(dev) and removed_at is null
$$;

-- Un token de solo contraseña y uno que probó el correo
create or replace function pg_temp.pw() returns jsonb language sql as $$ select '[{"method":"password","timestamp":1}]'::jsonb $$;
create or replace function pg_temp.code() returns jsonb language sql as $$ select '[{"method":"magiclink","timestamp":1}]'::jsonb $$;

-- ===================================================================== Usuarios
-- U1 principal, U2 otro alumno, U3 cambios, U4 bajas, ADM administrador, U5 apagado de la regla
insert into auth.users (id, email, raw_user_meta_data) values
  ('a1d00000-0000-0000-0000-000000000001', 'a1u1@x.mx', '{"alias":"Uno"}'),
  ('a1d00000-0000-0000-0000-000000000002', 'a1u2@x.mx', '{"alias":"Dos"}'),
  ('a1d00000-0000-0000-0000-000000000003', 'a1u3@x.mx', '{"alias":"Tres"}'),
  ('a1d00000-0000-0000-0000-000000000004', 'a1u4@x.mx', '{"alias":"Cuatro"}'),
  ('a1d00000-0000-0000-0000-000000000005', 'a1u5@x.mx', '{"alias":"Cinco"}'),
  ('a1d00000-0000-0000-0000-0000000000ad', 'a1adm@x.mx', '{"alias":"Admin"}');
update public.user_roles set role = 'admin' where user_id = 'a1d00000-0000-0000-0000-0000000000ad';

-- ===================================================================== A1. El primer dispositivo no pide código
begin;
select pg_temp.as_user('a1d00000-0000-0000-0000-000000000001', 'u1-s1', pg_temp.pw());
select pg_temp.expect(public.device_status('d1') = 'ok_new', 'A1. Un primer dispositivo debía quedar como ok_new');
select public.claim_device('d1', 'Chrome en Windows');
select pg_temp.expect(public.device_status('d1') = 'registered', 'A1. El dispositivo reclamado debía quedar registrado');
select pg_temp.expect((select count(*) from public.my_devices('d1')) = 1, 'A1. El alumno debía ver un dispositivo');
select pg_temp.expect((select label from public.my_devices('d1')) = 'Chrome en Windows', 'A1. La etiqueta no se guardó');
commit;

-- ===================================================================== A2. El segundo pide código
begin;
select pg_temp.as_user('a1d00000-0000-0000-0000-000000000001', 'u1-s2', pg_temp.pw());
select pg_temp.expect(public.device_status('d2') = 'needs_code', 'A2. Un segundo dispositivo con solo contraseña debía pedir código');
select pg_temp.expect(
  pg_temp.state_of($q$select public.claim_device('d2', 'Safari en iOS')$q$) = 'DV003',
  'A2. claim_device debía rechazar con DV003 un dispositivo nuevo sin código');
select pg_temp.expect((select count(*) from public.my_devices('d1')) = 1, 'A2. El rechazo no debía registrar el dispositivo');
commit;
-- La sesión activa sigue siendo la de d1
select pg_temp.expect(
  (select device_id from public.device_sessions where user_id = 'a1d00000-0000-0000-0000-000000000001') = 'd1',
  'A2. El rechazo no debía mover la sesión activa');

-- Con el correo probado entra, se registra y toma la sesión
begin;
select pg_temp.as_user('a1d00000-0000-0000-0000-000000000001', 'u1-s3', pg_temp.code());
select pg_temp.expect(public.device_status('d2') = 'ok_new', 'A2. Con código debía quedar ok_new');
select public.claim_device('d2', 'Safari en iOS');
select pg_temp.expect((select count(*) from public.my_devices('d2')) = 2, 'A2. Debía haber dos dispositivos registrados');
commit;
select pg_temp.expect(
  (select device_id from public.device_sessions where user_id = 'a1d00000-0000-0000-0000-000000000001') = 'd2',
  'A2. Entrar en otro equipo debía cerrar la sesión anterior (gana el último)');

-- ===================================================================== A3. Un tercero entra y el anterior sale
-- Ya no hay tope de dispositivos registrados (20261231000001). El tercero entra con su código, queda registrado y
-- toma la única sesión. El anterior sale, porque device_check ya le dice other
begin;
select pg_temp.as_user('a1d00000-0000-0000-0000-000000000001', 'u1-s4', pg_temp.code());
select pg_temp.expect(public.device_status('d3') = 'ok_new', 'A3. Un tercer dispositivo con código debía quedar ok_new');
select pg_temp.expect(
  pg_temp.state_of($q$select public.claim_device('d3', 'Firefox en Linux')$q$) = 'ok',
  'A3. claim_device ya no debía rechazar con DV002 un tercer dispositivo');
select public.claim_device('d3', 'Firefox en Linux');
select pg_temp.expect(public.device_check('d3') = 'mine', 'A3. El tercero debía quedar como la sesión activa');
select pg_temp.expect(public.device_check('d2') = 'other', 'A3. El equipo anterior debía quedar fuera (other)');
select pg_temp.expect(not public.log_rejected_claim('d3', 'Firefox en Linux'), 'A3. Ya no hay rechazo que asentar por tope de dispositivos');
commit;
select pg_temp.expect(
  (select count(*) from public.admin_alerts where kind = 'device_cap_reached') = 0,
  'A3. device_cap_reached ya no aplica');
select pg_temp.expect((select count(*) from public.user_devices where user_id = 'a1d00000-0000-0000-0000-000000000001') = 3,
  'A3. El tercero debía quedar registrado en el historial');
select pg_temp.expect(
  (select device_id from public.device_sessions where user_id = 'a1d00000-0000-0000-0000-000000000001') = 'd3',
  'A3. Solo una sesión activa por cuenta, la del último en entrar');

-- Un dispositivo ya registrado puede volver con solo contraseña (no es nuevo)
begin;
select pg_temp.as_user('a1d00000-0000-0000-0000-000000000001', 'u1-s5', pg_temp.pw());
select pg_temp.expect(public.device_status('d1') = 'registered', 'A3. d1 debía seguir registrado');
select public.claim_device('d1', 'Chrome en Windows');
commit;
select pg_temp.expect(
  (select device_id from public.device_sessions where user_id = 'a1d00000-0000-0000-0000-000000000001') = 'd1',
  'A3. Un dispositivo registrado debía poder volver con solo contraseña');

-- ===================================================================== A4. Dar de baja
begin;
select pg_temp.as_user('a1d00000-0000-0000-0000-000000000001', 'u1-s5', pg_temp.pw());
-- Un dispositivo que no es suyo o no existe no se toca
select pg_temp.expect(not public.release_my_device(999999999), 'A4. Dar de baja un id inexistente debía devolver false');
select pg_temp.expect(public.release_my_device(pg_temp.did('a1d00000-0000-0000-0000-000000000001', 'd2')), 'A4. d2 debía darse de baja');
-- Sin tope, U1 tenía tres equipos (d1, d2, d3). Dado de baja d2 quedan dos activos
select pg_temp.expect((select count(*) from public.my_devices('d1')) = 2, 'A4. Debían quedar dos dispositivos activos');
commit;
select pg_temp.expect(pg_temp.did('a1d00000-0000-0000-0000-000000000001', 'd2') is null, 'A4. d2 ya no debía estar registrado');
-- Un dispositivo que ya estaba registrado vuelve a entrar y no se duplica
begin;
select pg_temp.as_user('a1d00000-0000-0000-0000-000000000001', 'u1-s6', pg_temp.code());
select public.claim_device('d3', 'Firefox en Linux');
commit;
select pg_temp.expect(
  (select count(*) from public.user_devices where user_id = 'a1d00000-0000-0000-0000-000000000001' and removed_at is null) = 2,
  'A4. d3 ya estaba registrado, no debía duplicarse');
-- Un dispositivo dado de baja puede volver a registrarse y la baja queda como historia
select pg_temp.expect(
  (select count(*) from public.user_devices where user_id = 'a1d00000-0000-0000-0000-000000000001' and device_hash = public.device_hash('d2')) = 1
  and (select removed_at is not null from public.user_devices where user_id = 'a1d00000-0000-0000-0000-000000000001' and device_hash = public.device_hash('d2')),
  'A4. La baja debía quedar marcada y no borrada');

-- Otro alumno no da de baja el dispositivo ajeno
begin;
select pg_temp.as_user('a1d00000-0000-0000-0000-000000000002', 'u2-s1', pg_temp.pw());
-- Sin sesión activa ni código, el servidor ni siquiera deja intentarlo
select pg_temp.expect(
  pg_temp.state_of($q$select public.release_my_device(pg_temp.did('a1d00000-0000-0000-0000-000000000001', 'd1'))$q$) = '42501',
  'A4. Una sesión de solo contraseña sin sesión activa dio de baja un dispositivo');
commit;
begin;
select pg_temp.as_user('a1d00000-0000-0000-0000-000000000002', 'u2-s9', pg_temp.code());
select pg_temp.expect(not public.release_my_device(pg_temp.did('a1d00000-0000-0000-0000-000000000001', 'd1')), 'A4. Un alumno dio de baja el dispositivo de otro');
commit;
select pg_temp.expect(
  (select removed_at is null from public.user_devices where user_id = 'a1d00000-0000-0000-0000-000000000001' and device_hash = public.device_hash('d1')),
  'A4. El dispositivo de U1 no debía cambiar');

-- ===================================================================== A5. Permisos por fila
begin;
select pg_temp.as_user('a1d00000-0000-0000-0000-000000000002', 'u2-s1', pg_temp.pw());
select public.claim_device('u2-d1', 'Edge en Windows');
select pg_temp.expect((select count(*) from public.my_devices('u2-d1')) = 1, 'A5. Cada alumno debía ver solo los suyos');
select pg_temp.expect((select bool_and(is_current) from public.my_devices('u2-d1')), 'A5. El dispositivo propio debía salir como is_current');
select pg_temp.expect((select count(*) from public.my_devices('otro-id') where is_current) = 0, 'A5. Un id ajeno no debía salir como is_current');
select pg_temp.expect(pg_temp.is_blocked($q$select * from public.user_devices$q$), 'A5. Un alumno leyó user_devices directo');
select pg_temp.expect(pg_temp.is_blocked($q$insert into public.user_devices (user_id, device_hash) values (auth.uid(), repeat('a', 64))$q$), 'A5. Insertó directo en user_devices');
select pg_temp.expect(pg_temp.is_blocked($q$update public.user_devices set label = 'x'$q$), 'A5. Actualizó directo user_devices');
select pg_temp.expect(pg_temp.is_blocked($q$delete from public.user_devices$q$), 'A5. Borró directo user_devices');
-- Los avisos son solo del administrador
select pg_temp.expect((select count(*) from public.admin_alerts) = 0, 'A5. Un alumno vio avisos del administrador');
select pg_temp.expect(pg_temp.is_blocked($q$insert into public.admin_alerts (kind) values ('device_switching')$q$), 'A5. Un alumno escribió un aviso');
select pg_temp.expect(pg_temp.is_blocked($q$select public.admin_resolve_alert(1)$q$), 'A5. Un alumno atendió un aviso');
commit;

begin;
select pg_temp.as_user('a1d00000-0000-0000-0000-0000000000ad', 'adm-s1', pg_temp.pw());
select pg_temp.expect(pg_temp.is_blocked($q$select * from public.user_devices$q$), 'A5. Ni el administrador lee user_devices directo');
select pg_temp.expect((select count(*) from public.admin_alerts where resolved_at is null) >= 1, 'A5. El administrador debía ver los avisos');
select pg_temp.expect(
  (select count(*) from public.admin_user_devices('a1d00000-0000-0000-0000-000000000001')) = 3,
  'A5. admin_user_devices debía listar tres filas de U1, dos activas y una baja');
select pg_temp.expect(
  public.admin_resolve_alert((select id from public.admin_alerts where kind = 'device_switching' and user_id = 'a1d00000-0000-0000-0000-000000000001' limit 1)),
  'A5. El administrador debía poder atender un aviso');
select pg_temp.expect(
  not public.admin_resolve_alert((select id from public.admin_alerts where kind = 'device_switching' and user_id = 'a1d00000-0000-0000-0000-000000000001' limit 1)),
  'A5. Atender dos veces el mismo aviso debía devolver false');
-- El administrador no escribe en las tablas directo, solo con funciones
select pg_temp.expect(pg_temp.is_blocked($q$update public.admin_alerts set kind = 'otro_tipo'$q$), 'A5. El administrador editó un aviso directo');
commit;

-- Sin sesión, nada
begin;
set local role anon;
select pg_temp.expect(pg_temp.is_blocked($q$select * from public.user_devices$q$), 'A5. anon leyó user_devices');
select pg_temp.expect(pg_temp.is_blocked($q$select * from public.admin_alerts$q$), 'A5. anon leyó admin_alerts');
select pg_temp.expect(pg_temp.is_blocked($q$select public.device_status('x')$q$), 'A5. anon llamó device_status');
select pg_temp.expect(pg_temp.is_blocked($q$select public.release_my_device(1)$q$), 'A5. anon llamó release_my_device');
select pg_temp.expect(pg_temp.is_blocked($q$select * from public.my_devices('x')$q$), 'A5. anon llamó my_devices');
select pg_temp.expect(pg_temp.is_blocked($q$select public.admin_resolve_alert(1)$q$), 'A5. anon llamó admin_resolve_alert');
commit;

-- Las ayudas internas no las ejecuta nadie por la API
select pg_temp.expect(
  not has_function_privilege('authenticated', 'public.device_gate(uuid, text)', 'execute')
  and not has_function_privilege('authenticated', 'public.raise_admin_alert(text, uuid, jsonb, int)', 'execute')
  and not has_function_privilege('authenticated', 'public.device_policy()', 'execute')
  and not has_function_privilege('authenticated', 'public.device_rules()', 'execute')
  and not has_function_privilege('anon', 'public.device_rules()', 'execute')
  and not has_function_privilege('authenticated', 'public.session_is_code_verified()', 'execute')
  and not has_function_privilege('anon', 'public.claim_device(text, text)', 'execute')
  and has_function_privilege('authenticated', 'public.release_my_device(bigint)', 'execute')
  and has_function_privilege('authenticated', 'public.my_devices(text)', 'execute')
  and not has_function_privilege('authenticated', 'public.device_hash(text)', 'execute'),
  'A5. Permisos de ejecución de las funciones de A1');

-- ===================================================================== A6. Avisos por cambios y bajas seguidas
-- U3 cambia de dispositivo hasta el tope (3 cambios). Al llegar, claim_device deja el aviso en su transacción
begin; select pg_temp.as_user('a1d00000-0000-0000-0000-000000000003', 'u3-s1', pg_temp.code()); select public.claim_device('s-a', 'A'); commit;
begin; select pg_temp.as_user('a1d00000-0000-0000-0000-000000000003', 'u3-s2', pg_temp.code()); select public.claim_device('s-b', 'B'); commit;
begin; select pg_temp.as_user('a1d00000-0000-0000-0000-000000000003', 'u3-s3', pg_temp.code()); select public.claim_device('s-a', 'A'); commit;
select pg_temp.expect(
  (select count(*) from public.admin_alerts where kind = 'device_switching' and user_id = 'a1d00000-0000-0000-0000-000000000003') = 0,
  'A6. Con dos cambios aún no debía haber aviso');
begin; select pg_temp.as_user('a1d00000-0000-0000-0000-000000000003', 'u3-s4', pg_temp.code()); select public.claim_device('s-b', 'B'); commit;
select pg_temp.expect(
  (select count(*) from public.admin_alerts where kind = 'device_switching' and user_id = 'a1d00000-0000-0000-0000-000000000003') = 1,
  'A6. Al llegar al tope de cambios debía haber un aviso device_switching');
-- Sin blockSwitching (el valor por omisión) el cambio siguiente NO se rechaza, solo queda el aviso
begin;
select pg_temp.as_user('a1d00000-0000-0000-0000-000000000003', 'u3-s5', pg_temp.code());
select pg_temp.expect(pg_temp.state_of($q$select public.claim_device('s-a', 'A')$q$) = 'ok', 'A6. Sin blockSwitching el cuarto cambio no debía bloquearse');
commit;
select pg_temp.expect(
  (select device_id from public.device_sessions where user_id = 'a1d00000-0000-0000-0000-000000000003') = 's-a',
  'A6. El último en entrar debía quedar con la sesión');
select pg_temp.expect(
  (select count(*) from public.admin_alerts where kind = 'device_switching' and user_id = 'a1d00000-0000-0000-0000-000000000003') = 1,
  'A6. Los cambios de más no debían repetir el aviso mientras siga sin atender');
-- Con blockSwitching en true vuelve a bloquear con DV001, y log_rejected_claim asienta el rechazo
update public.platform_settings
  set value = '{"requireCode":true,"blockSwitching":true,"releaseAlertAfter":3,"windowHours":24}'
  where key = 'device_policy';
begin;
select pg_temp.as_user('a1d00000-0000-0000-0000-000000000003', 'u3-s6', pg_temp.code());
select pg_temp.expect(pg_temp.state_of($q$select public.claim_device('s-b', 'B')$q$) = 'DV001', 'A6. Con blockSwitching el siguiente cambio debía rechazarse con DV001');
select pg_temp.expect(public.log_rejected_claim('s-b', 'B'), 'A6. Con blockSwitching log_rejected_claim debía asentar el rechazo');
commit;
update public.platform_settings
  set value = '{"requireCode":true,"releaseAlertAfter":3,"windowHours":24}'
  where key = 'device_policy';
-- Sin blockSwitching log_rejected_claim ya no escribe nada
begin;
select pg_temp.as_user('a1d00000-0000-0000-0000-000000000003', 'u3-s7', pg_temp.code());
select pg_temp.expect(not public.log_rejected_claim('s-b', 'B'), 'A6. Sin blockSwitching log_rejected_claim no debía escribir');
commit;

-- U4 registra y da de baja seguido. A la tercera baja en el día hay aviso
begin; select pg_temp.as_user('a1d00000-0000-0000-0000-000000000004', 'u4-s1', pg_temp.pw()); select public.claim_device('r1', 'R1'); select public.release_my_device(pg_temp.did('a1d00000-0000-0000-0000-000000000004', 'r1')); commit;
begin; select pg_temp.as_user('a1d00000-0000-0000-0000-000000000004', 'u4-s2', pg_temp.code()); select public.claim_device('r2', 'R2'); select public.release_my_device(pg_temp.did('a1d00000-0000-0000-0000-000000000004', 'r2')); commit;
select pg_temp.expect(
  (select count(*) from public.admin_alerts where kind = 'device_releases' and user_id = 'a1d00000-0000-0000-0000-000000000004') = 0,
  'A6. Con dos bajas aún no debía haber aviso');
begin; select pg_temp.as_user('a1d00000-0000-0000-0000-000000000004', 'u4-s3', pg_temp.code()); select public.claim_device('r3', 'R3'); select public.release_my_device(pg_temp.did('a1d00000-0000-0000-0000-000000000004', 'r3')); commit;
select pg_temp.expect(
  (select count(*) from public.admin_alerts where kind = 'device_releases' and user_id = 'a1d00000-0000-0000-0000-000000000004') = 1,
  'A6. A la tercera baja debía haber un aviso device_releases');
-- Dar de baja el dispositivo activo libera la cuenta y cuenta como cambio
select pg_temp.expect(
  not exists (select 1 from public.device_sessions where user_id = 'a1d00000-0000-0000-0000-000000000004'),
  'A6. Dar de baja el dispositivo activo debía liberar la sesión');

-- ===================================================================== A7. La regla del código se apaga y se lee del token
update public.platform_settings set value = '{"requireCode":false}' where key = 'device_policy';
begin;
select pg_temp.as_user('a1d00000-0000-0000-0000-000000000005', 'u5-s1', pg_temp.pw());
select public.claim_device('p1', 'P1');
select public.claim_device('p2', 'P2');
commit;
select pg_temp.expect((select count(*) from public.user_devices where user_id = 'a1d00000-0000-0000-0000-000000000005') = 2,
  'A7. Con requireCode en false un dispositivo nuevo debía registrarse con solo contraseña');
update public.platform_settings
  set value = '{"requireCode":true,"releaseAlertAfter":3,"windowHours":24}' where key = 'device_policy';
-- El claim amr como lista de textos, solo con renovación de token y sin claim
select pg_temp.expect(
  (select value #>> '{requireCode}' from public.platform_settings where key = 'device_policy') = 'true',
  'A7. La política debía volver a requerir código');
-- session_is_code_verified se prueba como superusuario, porque la API no la ejecuta
begin;
select set_config('request.jwt.claims', '{"sub":"a1d00000-0000-0000-0000-000000000005","amr":["otp"]}', true);
select pg_temp.expect(public.session_is_code_verified(), 'A7. amr como lista de textos con otp debía valer');
select set_config('request.jwt.claims', '{"sub":"a1d00000-0000-0000-0000-000000000005","amr":[{"method":"oauth"}]}', true);
select pg_temp.expect(public.session_is_code_verified(), 'A7. Google debía valer');
select set_config('request.jwt.claims', '{"sub":"a1d00000-0000-0000-0000-000000000005","amr":[{"method":"password"},{"method":"token_refresh"}]}', true);
select pg_temp.expect(not public.session_is_code_verified(), 'A7. Contraseña con renovación de token no debía valer');
select set_config('request.jwt.claims', '{"sub":"a1d00000-0000-0000-0000-000000000005"}', true);
select pg_temp.expect(not public.session_is_code_verified(), 'A7. Sin amr no debía valer');
select set_config('request.jwt.claims', '{"sub":"a1d00000-0000-0000-0000-000000000005","amr":"otp"}', true);
select pg_temp.expect(not public.session_is_code_verified(), 'A7. Un amr que no es lista no debía valer');
commit;

-- ===================================================================== A8. Bitácora y bajas que no se deshacen
do $$ begin
  begin
    update public.user_devices set removed_at = null, removed_by = null where removed_at is not null;
    raise exception 'FALLA A8. Se deshizo una baja de dispositivo';
  exception when insufficient_privilege then null; end;
  begin
    delete from public.user_devices;
    raise exception 'FALLA A8. Se borraron dispositivos';
  exception when insufficient_privilege then null; end;
  begin
    update public.user_devices set device_hash = repeat('b', 64) where removed_at is null;
    raise exception 'FALLA A8. Se cambió la huella de un dispositivo';
  exception when insufficient_privilege then null; end;
  begin
    truncate public.user_devices;
    raise exception 'FALLA A8. Se vació user_devices';
  exception when insufficient_privilege then null; end;
  begin
    truncate public.admin_alerts;
    raise exception 'FALLA A8. Se vació admin_alerts';
  exception when insufficient_privilege then null; end;
  begin
    delete from public.admin_alerts;
    raise exception 'FALLA A8. Se borraron avisos';
  exception when insufficient_privilege then null; end;
  begin
    update public.admin_alerts set resolved_at = null, resolved_by = null where resolved_at is not null;
    raise exception 'FALLA A8. Se reabrió un aviso';
  exception when insufficient_privilege then null; end;
end $$;

-- ===================================================================== A9. El administrador libera la cuenta
begin;
select pg_temp.as_user('a1d00000-0000-0000-0000-0000000000ad', 'adm-s1', pg_temp.pw());
select public.admin_release_device('a1d00000-0000-0000-0000-000000000005');
commit;
select pg_temp.expect(
  (select count(*) from public.user_devices where user_id = 'a1d00000-0000-0000-0000-000000000005' and removed_at is null) = 0
  and not exists (select 1 from public.device_sessions where user_id = 'a1d00000-0000-0000-0000-000000000005'),
  'A9. Liberar la cuenta debía dar de baja sus dispositivos y su sesión');
-- Quien se libera vuelve a empezar, pero un dispositivo nuevo con solo contraseña ya pide código
begin;
select pg_temp.as_user('a1d00000-0000-0000-0000-000000000005', 'u5-s3', pg_temp.pw());
select pg_temp.expect(public.device_status('p9') = 'needs_code', 'A9. Después de liberar, un dispositivo nuevo debía pedir código');
commit;

-- ===================================================================== A10. Una sesión rechazada por falta de código no da de baja el dispositivo activo
-- U6 tiene e1 (sesión s1, solo contraseña) y e2 (sesión s2, con código). La activa es la de e2
insert into auth.users (id, email, raw_user_meta_data) values
  ('a1d00000-0000-0000-0000-000000000006', 'a1u6@x.mx', '{"alias":"Seis"}'),
  ('a1d00000-0000-0000-0000-000000000007', 'a1u7@x.mx', '{"alias":"Siete"}'),
  ('a1d00000-0000-0000-0000-000000000008', 'a1u8@x.mx', '{"alias":"Ocho"}'),
  ('a1d00000-0000-0000-0000-000000000009', 'a1u9@x.mx', '{"alias":"Nueve"}');
begin; select pg_temp.as_user('a1d00000-0000-0000-0000-000000000006', 'u6-s1', pg_temp.pw()); select public.claim_device('e1', 'E1'); commit;
begin; select pg_temp.as_user('a1d00000-0000-0000-0000-000000000006', 'u6-s2', pg_temp.code()); select public.claim_device('e2', 'E2'); commit;
begin;
select pg_temp.as_user('a1d00000-0000-0000-0000-000000000006', 'u6-sx', pg_temp.pw());
select pg_temp.expect(pg_temp.state_of($q$select public.claim_device('e3', 'E3')$q$) = 'DV003', 'A10. Un equipo nuevo con solo contraseña debía rechazarse con DV003');
select pg_temp.expect(not public.is_active_device(), 'A10. La sesión rechazada no debía ser la activa');
-- La sesión rechazada ve la lista, pero no puede dar de baja el activo ni el otro
select pg_temp.expect((select count(*) from public.my_devices('e3')) = 2, 'A10. La sesión rechazada debía poder ver la lista');
select pg_temp.expect(
  pg_temp.state_of($q$select public.release_my_device(pg_temp.did('a1d00000-0000-0000-0000-000000000006', 'e2'))$q$) = '42501',
  'A10. Una sesión de solo contraseña rechazada dio de baja el dispositivo activo');
select pg_temp.expect(
  pg_temp.state_of($q$select public.release_my_device(pg_temp.did('a1d00000-0000-0000-0000-000000000006', 'e1'))$q$) = '42501',
  'A10. Una sesión de solo contraseña rechazada dio de baja otro dispositivo');
commit;
select pg_temp.expect(
  (select device_id from public.device_sessions where user_id = 'a1d00000-0000-0000-0000-000000000006') = 'e2'
  and (select count(*) from public.user_devices where user_id = 'a1d00000-0000-0000-0000-000000000006' and removed_at is null) = 2,
  'A10. El intento rechazado no debía cambiar nada');

-- ===================================================================== A11. Liberar no abre la cuenta a todas las sesiones
-- La sesión activa de U6 da de baja su dispositivo activo. Una sesión de solo contraseña que sigue abierta
-- no debe pasar a leer tablas protegidas, porque ya no hay fila en device_sessions
begin;
select pg_temp.as_user('a1d00000-0000-0000-0000-000000000006', 'u6-s2', pg_temp.code());
select pg_temp.expect((select count(*) from public.private_accounts) = 1, 'A11. La sesión activa debía leer su cuenta');
select pg_temp.expect(public.release_my_device(pg_temp.did('a1d00000-0000-0000-0000-000000000006', 'e2')), 'A11. La sesión activa debía poder dar de baja su dispositivo');
commit;
select pg_temp.expect(
  not exists (select 1 from public.device_sessions where user_id = 'a1d00000-0000-0000-0000-000000000006'),
  'A11. Dar de baja el dispositivo activo debía quitar la fila de device_sessions');
begin;
select pg_temp.as_user('a1d00000-0000-0000-0000-000000000006', 'u6-sx', pg_temp.pw());
select pg_temp.expect(not public.is_active_device(), 'A11. Sin fila de device_sessions pasó una sesión rechazada');
select pg_temp.expect((select count(*) from public.private_accounts) = 0, 'A11. Una sesión sin reclamar leyó una tabla protegida tras la liberación');
commit;
-- Lo mismo con la liberación del administrador
begin; select pg_temp.as_user('a1d00000-0000-0000-0000-000000000007', 'u7-s1', pg_temp.pw()); select public.claim_device('f1', 'F1'); commit;
begin;
select pg_temp.as_user('a1d00000-0000-0000-0000-0000000000ad', 'adm-s1', pg_temp.pw());
select public.admin_release_device('a1d00000-0000-0000-0000-000000000007');
commit;
begin;
select pg_temp.as_user('a1d00000-0000-0000-0000-000000000007', 'u7-s1', pg_temp.pw());
select pg_temp.expect(not public.is_active_device(), 'A11. Sin fila tras la liberación del administrador pasó una sesión');
select pg_temp.expect((select count(*) from public.private_accounts) = 0, 'A11. Una sesión leyó una tabla protegida tras la liberación del administrador');
commit;
-- Una cuenta que nunca registró un dispositivo sí pasa (cuenta nueva, antes del primer reclamo)
begin;
select pg_temp.as_user('a1d00000-0000-0000-0000-000000000008', 'u8-s1', pg_temp.pw());
select pg_temp.expect(public.is_active_device(), 'A11. Una cuenta nueva sin dispositivos debía pasar');
select pg_temp.expect((select count(*) from public.private_accounts) = 1, 'A11. Una cuenta nueva debía leer su cuenta');
commit;
-- Y quien libera y vuelve a reclamar queda otra vez como activo
begin;
select pg_temp.as_user('a1d00000-0000-0000-0000-000000000006', 'u6-s5', pg_temp.code());
select public.claim_device('e1', 'E1');
select pg_temp.expect(public.is_active_device(), 'A11. Un dispositivo registrado debía recuperar la sesión al reclamar');
commit;

-- ===================================================================== A12. El device_id no se guarda en claro ni se entrega
select pg_temp.expect(
  not exists (select 1 from information_schema.columns
              where table_schema = 'public' and table_name = 'user_devices' and column_name = 'device_id'),
  'A12. user_devices no debía tener device_id');
select pg_temp.expect(
  exists (select 1 from public.user_devices
          where user_id = 'a1d00000-0000-0000-0000-000000000001' and device_hash = encode(sha256(convert_to('d1', 'UTF8')), 'hex')),
  'A12. La huella debía ser el sha256 del id');
select pg_temp.expect(
  not exists (select 1 from public.user_devices where device_hash in ('d1', 'd2', 'd3')),
  'A12. Había un id en claro en user_devices');
select pg_temp.expect(
  not exists (select 1 from information_schema.routines r
              join information_schema.parameters p on p.specific_name = r.specific_name
              where r.routine_schema = 'public' and r.routine_name = 'my_devices'
                and p.parameter_mode = 'OUT' and p.parameter_name in ('device_id', 'device_hash')),
  'A12. my_devices no debía devolver el id ni su huella');
begin;
select pg_temp.as_user('a1d00000-0000-0000-0000-000000000001', 'u1-s5', pg_temp.pw());
select pg_temp.expect((select count(*) from public.my_devices('d1') where is_current) = 1, 'A12. Debía haber un is_current para d1');
select pg_temp.expect((select count(*) from public.my_devices(null) where is_current) = 0, 'A12. Sin id no debía haber is_current');
commit;

-- ===================================================================== A13. Muchos reclamos del mismo dispositivo con sesión nueva
update public.platform_settings
  set value = '{"requireCode":true,"releaseAlertAfter":3,"windowHours":24,"sessionChurnAfter":3}'
  where key = 'device_policy';
begin; select pg_temp.as_user('a1d00000-0000-0000-0000-000000000009', 'u9-s1', pg_temp.pw()); select public.claim_device('g1', 'G1'); commit;
begin; select pg_temp.as_user('a1d00000-0000-0000-0000-000000000009', 'u9-s2', pg_temp.pw()); select public.claim_device('g1', 'G1'); commit;
begin; select pg_temp.as_user('a1d00000-0000-0000-0000-000000000009', 'u9-s3', pg_temp.pw()); select public.claim_device('g1', 'G1'); commit;
select pg_temp.expect(
  (select count(*) from public.admin_alerts where kind = 'device_session_churn' and user_id = 'a1d00000-0000-0000-0000-000000000009') = 0,
  'A13. Con dos reclamos con sesión nueva aún no debía haber aviso');
-- Repetir la misma sesión no cuenta
begin; select pg_temp.as_user('a1d00000-0000-0000-0000-000000000009', 'u9-s3', pg_temp.pw()); select public.claim_device('g1', 'G1'); commit;
select pg_temp.expect(
  (select count(*) from public.admin_alerts where kind = 'device_session_churn' and user_id = 'a1d00000-0000-0000-0000-000000000009') = 0,
  'A13. Repetir la misma sesión no debía contar');
begin; select pg_temp.as_user('a1d00000-0000-0000-0000-000000000009', 'u9-s4', pg_temp.pw()); select public.claim_device('g1', 'G1'); commit;
select pg_temp.expect(
  (select count(*) from public.admin_alerts where kind = 'device_session_churn' and user_id = 'a1d00000-0000-0000-0000-000000000009') = 1,
  'A13. Al pasar el umbral debía haber un aviso device_session_churn');
begin; select pg_temp.as_user('a1d00000-0000-0000-0000-000000000009', 'u9-s5', pg_temp.pw()); select public.claim_device('g1', 'G1'); commit;
select pg_temp.expect(
  (select count(*) from public.admin_alerts where kind = 'device_session_churn' and user_id = 'a1d00000-0000-0000-0000-000000000009') = 1,
  'A13. El aviso no debía repetirse mientras siga sin atender');
update public.platform_settings
  set value = '{"requireCode":true,"releaseAlertAfter":3,"windowHours":24}'
  where key = 'device_policy';

-- ===================================================================== A14. Nadie lee el device_id por la API
-- U1 tiene d3 activo (sesión u1-s6) y d1 registrado
begin;
select pg_temp.as_user('a1d00000-0000-0000-0000-000000000001', 'u1-s5', pg_temp.pw());
select pg_temp.expect(pg_temp.is_blocked($q$select device_id from public.device_sessions$q$), 'A14. Un alumno leyó device_sessions.device_id');
select pg_temp.expect(pg_temp.is_blocked($q$select * from public.device_sessions$q$), 'A14. select * sobre device_sessions debía fallar');
select pg_temp.expect(pg_temp.is_blocked($q$select device_id from public.device_sessions where user_id = auth.uid()$q$), 'A14. Filtrar por su fila no debía dejar leer device_id');
select pg_temp.expect(pg_temp.is_blocked($q$select * from public.device_claims$q$), 'A14. Un alumno leyó device_claims');
select pg_temp.expect(pg_temp.is_blocked($q$select device_id from public.device_claims$q$), 'A14. Un alumno leyó device_claims.device_id');
select pg_temp.expect(pg_temp.is_blocked($q$update public.device_sessions set label = 'x'$q$), 'A14. Un alumno editó device_sessions');
-- Las demás columnas siguen legibles, solo la suya
select pg_temp.expect((select count(*) from public.device_sessions) = 1, 'A14. Debía ver exactamente su fila');
select pg_temp.expect((select session_id from public.device_sessions) = 'u1-s6', 'A14. session_id debía seguir legible');
select pg_temp.expect((select label from public.device_sessions) is not null, 'A14. label debía seguir legible');
-- device_check
select pg_temp.expect(public.device_check('d3') = 'mine', 'A14. El dispositivo activo debía salir mine');
select pg_temp.expect(public.device_check('d1') = 'other', 'A14. Otro dispositivo registrado debía salir other');
select pg_temp.expect(public.device_check('desconocido') = 'other', 'A14. Un dispositivo desconocido debía salir other');
select pg_temp.expect(public.device_check('') = 'unclaimed' and public.device_check(null) = 'unclaimed', 'A14. Un id vacío debía salir unclaimed');
commit;
-- Sin fila de sesión, unclaimed. Otra cuenta no ve la de U1
begin;
select pg_temp.as_user('a1d00000-0000-0000-0000-000000000008', 'u8-s1', pg_temp.pw());
select pg_temp.expect(public.device_check('d1') = 'unclaimed', 'A14. Una cuenta sin sesión activa debía salir unclaimed');
select pg_temp.expect((select count(*) from public.device_sessions) = 0, 'A14. Una cuenta no debía ver la fila de otra');
commit;
begin;
set local role anon;
select pg_temp.expect(pg_temp.is_blocked($q$select public.device_check('d1')$q$), 'A14. anon llamó device_check');
select pg_temp.expect(pg_temp.is_blocked($q$select * from public.device_sessions$q$), 'A14. anon leyó device_sessions');
commit;
select pg_temp.expect(
  has_function_privilege('authenticated', 'public.device_check(text)', 'execute')
  and not has_function_privilege('anon', 'public.device_check(text)', 'execute')
  and not has_column_privilege('authenticated', 'public.device_sessions', 'device_id', 'select')
  and has_column_privilege('authenticated', 'public.device_sessions', 'session_id', 'select'),
  'A14. Permisos de device_check y de las columnas de device_sessions');

-- ===================================================================== A15. Sin tope. Muchos equipos, un aviso, una sola sesión
insert into auth.users (id, email, raw_user_meta_data) values ('a1d00000-0000-0000-0000-00000000000a', 'a1u10@x.mx', '{"alias":"Diez"}');
begin; select pg_temp.as_user('a1d00000-0000-0000-0000-00000000000a', 'u10-s1', pg_temp.pw()); select public.claim_device('x1', 'X1'); commit;
begin; select pg_temp.as_user('a1d00000-0000-0000-0000-00000000000a', 'u10-s2', pg_temp.code()); select public.claim_device('x2', 'X2'); commit;
begin; select pg_temp.as_user('a1d00000-0000-0000-0000-00000000000a', 'u10-s3', pg_temp.code()); select public.claim_device('x3', 'X3'); commit;
select pg_temp.expect(
  (select count(*) from public.admin_alerts where kind = 'device_many_devices' and user_id = 'a1d00000-0000-0000-0000-00000000000a') = 0,
  'A15. Con tres equipos aún no debía haber aviso de muchos equipos');
begin;
select pg_temp.as_user('a1d00000-0000-0000-0000-00000000000a', 'u10-s4', pg_temp.code());
select pg_temp.expect(public.device_status('x4') = 'ok_new', 'A15. El cuarto equipo debía quedar ok_new, sin tope');
select public.claim_device('x4', 'X4');
select pg_temp.expect(public.device_check('x4') = 'mine' and public.device_check('x3') = 'other',
  'A15. Entra el cuarto y el anterior queda fuera (other)');
commit;
select pg_temp.expect((select count(*) from public.user_devices where user_id = 'a1d00000-0000-0000-0000-00000000000a' and removed_at is null) = 4,
  'A15. Los cuatro equipos debían quedar en el historial');
select pg_temp.expect(
  (select count(*) from public.admin_alerts where kind = 'device_many_devices' and user_id = 'a1d00000-0000-0000-0000-00000000000a') = 1,
  'A15. El cuarto equipo en la ventana debía dejar un aviso device_many_devices');
-- Tres cambios de equipo dejaron el aviso device_switching y ninguno se bloqueó
select pg_temp.expect(
  (select count(*) from public.admin_alerts where kind = 'device_switching' and user_id = 'a1d00000-0000-0000-0000-00000000000a') = 1,
  'A15. Tres cambios debían dejar un aviso device_switching');
-- Un equipo ya registrado vuelve con solo contraseña y le gana la sesión al actual
begin;
select pg_temp.as_user('a1d00000-0000-0000-0000-00000000000a', 'u10-s5', pg_temp.pw());
select pg_temp.expect(public.device_status('x1') = 'registered', 'A15. x1 debía seguir registrado');
select public.claim_device('x1', 'X1');
select pg_temp.expect(public.device_check('x1') = 'mine' and public.device_check('x4') = 'other',
  'A15. Gana el último en entrar');
commit;

-- Se deja la regla del código apagada, como la dejan las demás pruebas, para las que vengan después
update public.platform_settings
  set value = '{"requireCode":false,"releaseAlertAfter":3,"windowHours":24}'
  where key = 'device_policy';

\echo 'TODAS LAS PRUEBAS DE ACCESO Y DISPOSITIVOS (A1) PASARON'
