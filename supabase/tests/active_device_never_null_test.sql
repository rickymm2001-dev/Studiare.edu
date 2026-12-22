-- Pruebas de la barrera del dispositivo sin null (20270203000006_active_device_never_null.sql). Prefijo e4 y se deshace entera.
-- expect cuenta un null como falla, así que «= false» exige un no de verdad
\set ON_ERROR_STOP on
begin;

create or replace function pg_temp.expect(ok boolean, msg text) returns void language plpgsql as $$
begin
  if not coalesce(ok, false) then raise exception 'FALLA %', msg; end if;
end $$;
create or replace function pg_temp.as_user(uid text, sid text default null) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims',
    (jsonb_build_object('sub', uid, 'role', 'authenticated', 'aal', 'aal2', 'amr', '[{"method":"password"}]'::jsonb)
      || case when sid is null then '{}'::jsonb else jsonb_build_object('session_id', sid) end)::text, true);
  execute 'set local role authenticated';
end $$;
-- El código y el mensaje con que falla una sentencia, o 'ok'
create or replace function pg_temp.outcome(stmt text) returns text language plpgsql as $$
begin
  execute stmt;
  return 'ok';
exception when others then
  return sqlstate || ' ' || sqlerrm;
end $$;

\set st '''e4000000-0000-4000-8000-000000000001'''
\set nuevo '''e4000000-0000-4000-8000-000000000002'''
\set adm '''e4000000-0000-4000-8000-000000000003'''
\set ins '''e4000000-0000-4000-8000-000000000004'''
\set denied '''42501 Este dispositivo no es el activo de la cuenta'''

insert into auth.users (id, email, raw_user_meta_data) values
  (:st, 'e4-alumno@x.mx', '{"alias":"E4 Alumno"}'),
  (:nuevo, 'e4-nuevo@x.mx', '{"alias":"E4 Nuevo"}'),
  (:adm, 'e4-admin@x.mx', '{"alias":"E4 Admin"}'),
  (:ins, 'e4-instructor@x.mx', '{"alias":"E4 Instructor"}');
update public.user_roles set role = 'admin' where user_id = :adm;
update public.user_roles set role = 'instructor' where user_id = :ins;
-- Todas menos la nueva tienen un dispositivo activo amarrado a una sesión
insert into public.user_devices (user_id, device_hash, label)
  select u::uuid, public.device_hash('e4-dev-' || u), 'Chrome' from unnest(array[:st, :adm, :ins]) as u;
insert into public.device_sessions (user_id, device_id, label, session_id)
  select u::uuid, 'e4-dev-' || u, 'Chrome', 'e4-activa' from unnest(array[:st, :adm, :ins]) as u;
select id as st_device from public.user_devices where user_id = :st \gset

-- ===================================================================== AD1. Token sin session_id y otro dispositivo activo
select pg_temp.as_user(:st);
select pg_temp.expect(public.is_active_device() = false, 'AD1. Sin session_id la barrera debía contestar false, no null');
select pg_temp.expect(pg_temp.outcome('select public.delete_my_data()') = :denied,
  'AD1. delete_my_data dejó pasar un token sin session_id');
select pg_temp.expect(
  pg_temp.outcome(format('select public.release_my_device(%s)', :st_device)) like '42501 Para dar de baja%',
  'AD1. release_my_device dejó pasar un token sin session_id ni código');
reset role;
select pg_temp.expect(
  (select removed_at is null from public.user_devices where id = :st_device)
  and exists (select 1 from public.device_sessions where user_id = :st and session_id = 'e4-activa'),
  'AD1. El dispositivo activo cambió');
-- La puerta del panel del instructor
select pg_temp.as_user(:ins);
select pg_temp.expect(pg_temp.outcome('select * from public.instr_list_subjects()') = :denied,
  'AD1. instr_gate dejó pasar un token sin session_id');
reset role;

-- ===================================================================== AD2. Token con una sesión ajena
select pg_temp.as_user(:st, 'e4-ajena');
select pg_temp.expect(public.is_active_device() = false, 'AD2. Una sesión ajena pasó la barrera');
select pg_temp.expect(pg_temp.outcome('select public.delete_my_data()') = :denied, 'AD2. delete_my_data dejó pasar una sesión ajena');
reset role;

-- ===================================================================== AD3. Token con la sesión activa
select pg_temp.as_user(:ins, 'e4-activa');
select pg_temp.expect(public.is_active_device() = true, 'AD3. La sesión activa del instructor no pasó');
select pg_temp.expect(pg_temp.outcome('select * from public.instr_list_subjects()') = 'ok', 'AD3. El instructor activo no entró a su panel');
reset role;
select pg_temp.as_user(:st, 'e4-activa');
select pg_temp.expect(public.is_active_device() = true, 'AD3. La sesión activa no pasó');
select pg_temp.expect(public.release_my_device(:st_device), 'AD3. La sesión activa no pudo dar de baja su dispositivo');
reset role;

-- ===================================================================== AD4. Cuenta sin dispositivos, antes del primer reclamo
select pg_temp.as_user(:nuevo);
select pg_temp.expect(public.is_active_device() = true, 'AD4. Una cuenta nueva sin session_id no pasó');
reset role;
select pg_temp.as_user(:nuevo, 'e4-primera');
select pg_temp.expect(public.is_active_device() = true, 'AD4. Una cuenta nueva no pasó');
reset role;

-- ===================================================================== AD5. El administrador no depende del dispositivo
select pg_temp.as_user(:adm);
select pg_temp.expect(public.is_active_device() = true, 'AD5. Un administrador sin session_id no pasó');
reset role;
select pg_temp.as_user(:adm, 'e4-ajena');
select pg_temp.expect(public.is_active_device() = true, 'AD5. Un administrador con otra sesión no pasó');
reset role;

-- ===================================================================== AD6. La forma y los permisos no cambiaron
select pg_temp.expect(
  (select count(*) = 2 and bool_and(p.prosecdef and p.prorettype = 'boolean'::regtype
      and p.proconfig = array['search_path=public, pg_temp']
      and p.provolatile = case p.proname when 'is_active_device' then 's' else 'v' end
      and has_function_privilege('authenticated', p.oid, 'execute')
      and not has_function_privilege('anon', p.oid, 'execute')
      and not has_function_privilege('service_role', p.oid, 'execute'))
   from pg_proc p
   where p.oid in ('public.is_active_device()'::regprocedure, 'public.release_my_device(bigint)'::regprocedure)),
  'AD6. Cambió la forma o los permisos de is_active_device o release_my_device');
rollback;
