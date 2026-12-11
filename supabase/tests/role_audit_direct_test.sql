-- Pruebas de la bitácora de los cambios de rol hechos directo (migración 20270103000001_role_audit_direct.sql). Usa
-- usuarios propios (prefijo e9) y una sola transacción que se deshace al final. Prueba
--   R1  un update directo de rol, sin sesión, deja un renglón origin direct con quien lo hizo nulo
--   R2  repetir el mismo rol, tocar otra columna o crear una cuenta de alumno no dejan renglón
--   R3  un insert directo con un rol distinto de alumno deja su renglón, con rol anterior nulo
--   R4  con sesión, el renglón guarda quién fue. Una sesión que no existe en auth.users se guarda como nula
--   R5  set_user_role deja un solo renglón, origin official, y el disparador no escribe otro
--   R6  después de set_user_role, un cambio directo en la misma transacción sí se registra
--   R7  el origen solo admite official y direct, y la función del disparador no se ejecuta por la API
--   R8  admin_person_log trae el origen en el detalle de los renglones de rol
\set ON_ERROR_STOP on

create or replace function pg_temp.id(k text) returns uuid language plpgsql immutable as $$
declare
  v text := '{
    "adm": "e9000000-0000-0000-0000-0000000000a1",
    "st1": "e9000000-0000-0000-0000-0000000000c1",
    "st2": "e9000000-0000-0000-0000-0000000000c2",
    "st3": "e9000000-0000-0000-0000-0000000000c3",
    "st4": "e9000000-0000-0000-0000-0000000000c4"
  }';
begin
  if v::jsonb ->> k is null then raise exception 'Llave de prueba desconocida %', k; end if;
  return (v::jsonb ->> k)::uuid;
end $$;

create or replace function pg_temp.as_user(k text, aal text default 'aal2') returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', pg_temp.id(k)::text, 'role', 'authenticated', 'aal', aal)::text, true);
  execute 'set local role authenticated';
end $$;

create or replace function pg_temp.expect(ok boolean, msg text) returns void language plpgsql as $$
begin
  if not coalesce(ok, false) then raise exception 'FALLA %', msg; end if;
end $$;

create or replace function pg_temp.state(stmt text) returns text language plpgsql as $$
begin
  execute stmt;
  return 'ok';
exception when others then
  return sqlstate;
end $$;

begin;

-- ===================================================================== Preparación, como dueño de la base
insert into auth.users (id, email, raw_user_meta_data) values
  (pg_temp.id('adm'), 'e9-admin@x.mx', '{"alias":"E9 Admin"}'),
  (pg_temp.id('st1'), 'e9-alumno-a@x.mx', '{"alias":"E9 Alumno A"}'),
  (pg_temp.id('st2'), 'e9-alumno-b@x.mx', '{"alias":"E9 Alumno B"}'),
  (pg_temp.id('st3'), 'e9-alumno-c@x.mx', '{"alias":"E9 Alumno C"}'),
  (pg_temp.id('st4'), 'e9-alumno-d@x.mx', '{"alias":"E9 Alumno D"}');
-- El admin se arma con update directo y la marca de sesión, para que su renglón no estorbe a lo que se cuenta
select set_config('app.role_change_logged', 'on', true);
update public.user_roles set role = 'admin' where user_id = pg_temp.id('adm');
select set_config('app.role_change_logged', '', true);

-- Las cuentas nuevas nacen alumnos y eso no es un cambio de rol
select pg_temp.expect(
  (select count(*) = 0 from public.role_audit where user_id in
    (pg_temp.id('adm'), pg_temp.id('st1'), pg_temp.id('st2'), pg_temp.id('st3'), pg_temp.id('st4'))),
  'R0. Las cuentas nuevas o la preparación dejaron renglones en role_audit');
select pg_temp.expect(
  exists (select 1 from pg_trigger where tgrelid = 'public.user_roles'::regclass
    and tgname = 'user_roles_audit_direct' and not tgisinternal),
  'R0. Falta el disparador user_roles_audit_direct');

-- ===================================================================== R1. Update directo, sin sesión
update public.user_roles set role = 'physician' where user_id = pg_temp.id('st1');
select pg_temp.expect(
  (select count(*) = 1 and bool_and(origin = 'direct' and changed_by is null
      and old_role = 'student' and new_role = 'physician')
   from public.role_audit where user_id = pg_temp.id('st1')),
  'R1. Un update directo sin sesión no dejó un solo renglón direct con quien lo hizo nulo');

-- ===================================================================== R2. Lo que no es un cambio de rol
update public.user_roles set role = 'physician' where user_id = pg_temp.id('st1');
update public.user_roles set updated_by = pg_temp.id('adm') where user_id = pg_temp.id('st1');
select pg_temp.expect(
  (select count(*) = 1 from public.role_audit where user_id = pg_temp.id('st1')),
  'R2. Repetir el rol o tocar otra columna dejó un renglón');
delete from public.user_roles where user_id = pg_temp.id('st3');
insert into public.user_roles (user_id) values (pg_temp.id('st3'));
select pg_temp.expect(
  (select count(*) = 0 from public.role_audit where user_id = pg_temp.id('st3')),
  'R2. Dar de alta a un alumno dejó un renglón');

-- ===================================================================== R3. Insert directo con otro rol
delete from public.user_roles where user_id = pg_temp.id('st2');
insert into public.user_roles (user_id, role) values (pg_temp.id('st2'), 'instructor');
select pg_temp.expect(
  (select count(*) = 1 and bool_and(origin = 'direct' and old_role is null and new_role = 'instructor'
      and changed_by is null)
   from public.role_audit where user_id = pg_temp.id('st2')),
  'R3. Un insert directo con rol instructor no dejó su renglón direct con rol anterior nulo');

-- ===================================================================== R4. Con sesión
-- Un update directo hecho con la sesión del admin (por ejemplo una función de otra migración que corre con permisos
-- de dueño) guarda quién fue
select set_config('request.jwt.claims',
  jsonb_build_object('sub', pg_temp.id('adm')::text, 'role', 'service_role')::text, true);
update public.user_roles set role = 'physician' where user_id = pg_temp.id('st3');
select pg_temp.expect(
  (select count(*) = 1 and bool_and(origin = 'direct' and changed_by = pg_temp.id('adm')
      and old_role = 'student' and new_role = 'physician')
   from public.role_audit where user_id = pg_temp.id('st3')),
  'R4. Un update directo con sesión no guardó quién lo hizo');
-- Una sesión que no existe en auth.users no rompe el update y se guarda como nula
select set_config('request.jwt.claims',
  jsonb_build_object('sub', 'e9ffffff-0000-0000-0000-000000000001', 'role', 'service_role')::text, true);
update public.user_roles set role = 'physician' where user_id = pg_temp.id('st4');
select pg_temp.expect(
  (select count(*) = 1 and bool_and(origin = 'direct' and changed_by is null)
   from public.role_audit where user_id = pg_temp.id('st4')),
  'R4. Una sesión inexistente debía guardarse como nula');
select set_config('request.jwt.claims', '', true);

-- ===================================================================== R5. set_user_role, un solo renglón
select pg_temp.as_user('adm');
select public.set_user_role(pg_temp.id('st2'), 'student');
reset role;
select pg_temp.expect(
  (select count(*) = 1 and bool_and(old_role = 'instructor' and new_role = 'student' and changed_by = pg_temp.id('adm'))
   from public.role_audit where user_id = pg_temp.id('st2') and origin = 'official'),
  'R5. set_user_role no dejó un solo renglón official con su autor');
select pg_temp.expect(
  (select count(*) = 1 from public.role_audit where user_id = pg_temp.id('st2') and origin = 'direct'),
  'R5. set_user_role dejó además un renglón direct, es decir, doble renglón');
select pg_temp.expect(
  (select role = 'student' from public.user_roles where user_id = pg_temp.id('st2')),
  'R5. set_user_role no cambió el rol');
-- Quien no puede cambiar roles sigue sin poder, y no deja renglón
select pg_temp.as_user('st1');
select pg_temp.expect(
  pg_temp.state(format('select public.set_user_role(%L, %L)', pg_temp.id('st4'), 'admin')) = '42501',
  'R5. Un alumno cambió roles');
reset role;
select pg_temp.expect(
  (select count(*) = 1 from public.role_audit where user_id = pg_temp.id('st4')),
  'R5. Un cambio rechazado dejó renglón');

-- ===================================================================== R6. La marca no se queda prendida
select pg_temp.expect(
  coalesce(current_setting('app.role_change_logged', true), '') = '',
  'R6. set_user_role dejó la marca de sesión prendida');
update public.user_roles set role = 'physician' where user_id = pg_temp.id('st2');
select pg_temp.expect(
  (select count(*) = 2 from public.role_audit where user_id = pg_temp.id('st2') and origin = 'direct'),
  'R6. Un cambio directo después de set_user_role, en la misma transacción, no se registró');

-- ===================================================================== R7. Restricciones y permisos
select pg_temp.expect(
  pg_temp.state(format('insert into public.role_audit (user_id, new_role, origin) values (%L, %L, %L)',
    pg_temp.id('st1'), 'student', 'otro')) = '23514',
  'R7. role_audit aceptó un origen que no es official ni direct');
select pg_temp.expect(
  not has_function_privilege('anon', 'public.user_roles_audit_direct()', 'execute')
  and not has_function_privilege('authenticated', 'public.user_roles_audit_direct()', 'execute')
  and not has_function_privilege('service_role', 'public.user_roles_audit_direct()', 'execute')
  and exists (select 1 from pg_proc p where p.oid = 'public.user_roles_audit_direct()'::regprocedure
    and p.prosecdef and exists (select 1 from unnest(p.proconfig) c where c like 'search_path=%')),
  'R7. La función del disparador debía ser security definer, con search_path fijo y sin permiso de ejecución para la API');
select pg_temp.expect(
  has_function_privilege('authenticated', 'public.set_user_role(uuid, public.app_role)', 'execute')
  and not has_function_privilege('anon', 'public.set_user_role(uuid, public.app_role)', 'execute')
  and not has_function_privilege('service_role', 'public.set_user_role(uuid, public.app_role)', 'execute'),
  'R7. Los permisos de set_user_role cambiaron');

-- ===================================================================== R8. La bitácora de la persona
select pg_temp.as_user('adm');
select pg_temp.expect(
  (select count(*) = 3
     and count(*) filter (where detail ->> 'origin' = 'direct') = 2
     and count(*) filter (where detail ->> 'origin' = 'official') = 1
   from public.admin_person_log(pg_temp.id('st2')) where source = 'role'),
  'R8. admin_person_log no trajo el origen de los renglones de rol');
reset role;

rollback;

\echo 'TODAS LAS PRUEBAS DE LA BITACORA DE CAMBIOS DIRECTOS DE ROL PASARON'
