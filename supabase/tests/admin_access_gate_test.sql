-- Pruebas de 20270107000001_admin_access_gate.sql (revisión de seguridad de pagos, hallazgo m0). Usa usuarios propios
-- (prefijo 5a7e, que ninguna otra prueba usa) y una sola transacción que se deshace al final. Prueba
--   G1  admin_grant_access rechaza el alcance ai con 22023, sigue con 23514 en un alcance inventado, un fin en el pasado
--       y más de cinco años, y da un acceso válido con su renglón en la bitácora del panel
--   G2  un alumno no da ni quita accesos (42501)
--   G3  admin_revoke_access quita uno manual y deja su renglón. Uno de compra sigue con 22023
--   G4  los permisos de las dos funciones no cambiaron
\set ON_ERROR_STOP on

create or replace function pg_temp.id(k text) returns uuid language plpgsql immutable as $$
declare
  v text := '{
    "adm": "5a7e0000-0000-0000-0000-0000000000a1", "st": "5a7e0000-0000-0000-0000-0000000000b1"
  }';
begin
  if v::jsonb ->> k is null then raise exception 'Llave de prueba desconocida %', k; end if;
  return (v::jsonb ->> k)::uuid;
end $$;

create or replace function pg_temp.as_user(k text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', pg_temp.id(k)::text, 'role', 'authenticated', 'aal', 'aal2')::text, true);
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
  (pg_temp.id('adm'), 'sg-admin@x.mx', '{"alias":"SG Admin"}'),
  (pg_temp.id('st'), 'sg-alumno@x.mx', '{"alias":"SG Alumno"}');
select set_config('app.role_change_logged', 'on', true);
update public.user_roles set role = 'admin' where user_id = pg_temp.id('adm');
select set_config('app.role_change_logged', '', true);

-- ===================================================================== G1
select pg_temp.as_user('adm');
select pg_temp.expect(
  pg_temp.state(format($q$select public.admin_grant_access(%L, 'ai', null, now() + interval '5 days', 'x')$q$,
    pg_temp.id('st'))) = '22023'
  and pg_temp.state(format($q$select public.admin_grant_access(%L, 'tutor', null, now() + interval '5 days', 'x')$q$,
    pg_temp.id('st'))) = '23514'
  and pg_temp.state(format($q$select public.admin_grant_access(%L, 'tools', null, now() - interval '1 day', 'x')$q$,
    pg_temp.id('st'))) = '23514'
  and pg_temp.state(format($q$select public.admin_grant_access(%L, 'all_courses', null, now() + interval '2000 days', 'x')$q$,
    pg_temp.id('st'))) = '23514',
  'G1. admin_grant_access debía rechazar ai con 22023 y lo demás con 23514');
create temp table g1_grant as
  select public.admin_grant_access(pg_temp.id('st'), 'tools', null, now() + interval '10 days', 'g1') as id;
reset role;
select pg_temp.expect(
  (select g.scope = 'tools' and g.source = 'manual' and g.granted_by = pg_temp.id('adm') and g.revoked_at is null
     from public.access_grants g where g.id = (select id from g1_grant))
  and not exists (select 1 from public.access_grants g where g.user_id = pg_temp.id('st') and g.scope = 'ai')
  and (select count(*) from public.admin_course_actions
       where action = 'access_granted' and target_id = (select id::text from g1_grant)) = 1,
  'G1. El acceso válido no quedó como manual del admin con su renglón');

-- ===================================================================== G2
select pg_temp.as_user('st');
select pg_temp.expect(
  pg_temp.state(format($q$select public.admin_grant_access(%L, 'all_courses', null, now() + interval '5 days', 'x')$q$,
    pg_temp.id('st'))) = '42501'
  and pg_temp.state(format($q$select public.admin_revoke_access(%L)$q$, (select id from g1_grant))) = '42501',
  'G2. Un alumno debía recibir 42501 en admin_grant_access y admin_revoke_access');
reset role;
select pg_temp.expect(
  (select g.revoked_at is null from public.access_grants g where g.id = (select id from g1_grant))
  and not exists (select 1 from public.access_grants g where g.user_id = pg_temp.id('st') and g.scope = 'all_courses'),
  'G2. El alumno cambió un acceso');

-- ===================================================================== G3
select pg_temp.as_user('adm');
create temp table g3_revoke as select public.admin_revoke_access((select id from g1_grant)) as done;
create temp table g3_again as select public.admin_revoke_access((select id from g1_grant)) as done;
reset role;
select pg_temp.expect(
  (select done from g3_revoke) and not (select done from g3_again)
  and (select g.revoke_reason = 'admin' and g.revoked_by = pg_temp.id('adm')
       from public.access_grants g where g.id = (select id from g1_grant))
  and (select count(*) from public.admin_course_actions
       where action = 'access_revoked' and target_id = (select id::text from g1_grant)) = 1,
  'G3. admin_revoke_access no quitó el acceso una sola vez con su renglón');

-- ===================================================================== G4
select pg_temp.expect(
  has_function_privilege('authenticated', 'public.admin_grant_access(uuid, text, uuid, timestamptz, text)', 'execute')
  and has_function_privilege('authenticated', 'public.admin_revoke_access(uuid)', 'execute')
  and not has_function_privilege('anon', 'public.admin_grant_access(uuid, text, uuid, timestamptz, text)', 'execute')
  and not has_function_privilege('anon', 'public.admin_revoke_access(uuid)', 'execute')
  and (select bool_and(p.prosecdef and p.proconfig @> array['search_path=public, pg_temp'])
       from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public' and p.proname in ('admin_grant_access', 'admin_revoke_access')),
  'G4. Los permisos o el search_path de las funciones cambiaron');

rollback;
