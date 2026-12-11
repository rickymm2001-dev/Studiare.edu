-- Pruebas de la bitácora de una persona (migración 20261229000002_person_log.sql, pantalla /admin/personas).
-- Corre sobre la misma base que las demás, con usuarios propios (prefijo e7) y dentro de una sola transacción que se
-- deshace al final, porque las bitácoras de promotores y de cursos no dejan borrar lo que se les escribe. Una consulta no
-- ve lo que escribe una función volátil llamada en esa misma sentencia, así que cada escritura va en una sentencia y cada
-- lectura en otra. Dentro de una transacción now() no cambia, así que el orden se prueba con renglones de fechas propias.
-- Prueba
--   L1  permisos. Un alumno y un instructor reciben 42501, sin sesión 28000, anon no la ejecuta
--   L2  las tres fuentes salen tras un cambio de rol, un alta de promotor y una acción de cursos
--   L3  orden, de lo más nuevo a lo más viejo, y el límite acotado de 1 a 200
--   L4  no se filtra el correo ni el id de quien actuó, ni los ids de la asignación de materia
--   L5  instructor_role_set no repite el cambio de rol y repetir la migración no cambia nada
\set ON_ERROR_STOP on

create or replace function pg_temp.id(k text) returns uuid language plpgsql immutable as $$
declare
  v text := '{
    "adm": "e7000000-0000-0000-0000-0000000000a1",
    "in1": "e7000000-0000-0000-0000-0000000000b1",
    "st1": "e7000000-0000-0000-0000-0000000000c1",
    "st2": "e7000000-0000-0000-0000-0000000000c2",
    "SA": "e7100000-0000-0000-0000-000000000001"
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

create or replace function pg_temp.as_no_session() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '{"role":"authenticated"}', true);
  execute 'set local role authenticated';
end $$;

create or replace function pg_temp.as_anon() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  execute 'set local role anon';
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
  (pg_temp.id('adm'), 'e7-admin@x.mx', '{"alias":"E7 Admin"}'),
  (pg_temp.id('in1'), 'e7-instructor@x.mx', '{"alias":"E7 Instructor"}'),
  (pg_temp.id('st1'), 'e7-alumno-a@x.mx', '{"alias":"E7 Alumno A"}'),
  (pg_temp.id('st2'), 'e7-alumno-b@x.mx', '{"alias":"E7 Alumno B"}');
-- La preparación arma roles con update directo. Se marca como ya registrada para que el disparador de cambios
-- directos (20270103000001_role_audit_direct.sql) no meta renglones ajenos a lo que esta prueba cuenta
select set_config('app.role_change_logged', 'on', true);
update public.user_roles set role = 'admin' where user_id = pg_temp.id('adm');
update public.user_roles set role = 'instructor' where user_id = pg_temp.id('in1');
select set_config('app.role_change_logged', '', true);

-- ===================================================================== L1. Permisos
select pg_temp.as_user('st1');
select pg_temp.expect(
  pg_temp.state(format('select * from public.admin_person_log(%L)', pg_temp.id('st1'))) = '42501',
  'L1. Un alumno leyó la bitácora de una persona');
reset role;
select pg_temp.as_user('in1');
select pg_temp.expect(
  pg_temp.state(format('select * from public.admin_person_log(%L)', pg_temp.id('st1'))) = '42501',
  'L1. Un instructor leyó la bitácora de una persona');
reset role;
select pg_temp.as_no_session();
select pg_temp.expect(
  pg_temp.state(format('select * from public.admin_person_log(%L)', pg_temp.id('st1'))) = '28000',
  'L1. Sin sesión debía recibir 28000');
reset role;
select pg_temp.as_anon();
select pg_temp.expect(
  pg_temp.state(format('select * from public.admin_person_log(%L)', pg_temp.id('st1'))) = '42501',
  'L1. anon leyó la bitácora de una persona');
reset role;
select pg_temp.expect(
  has_function_privilege('authenticated', 'public.admin_person_log(uuid, integer)', 'execute')
  and not has_function_privilege('anon', 'public.admin_person_log(uuid, integer)', 'execute')
  and not has_function_privilege('service_role', 'public.admin_person_log(uuid, integer)', 'execute')
  and exists (select 1 from pg_proc p where p.oid = 'public.admin_person_log(uuid, integer)'::regprocedure
    and p.prosecdef and p.provolatile = 's'
    and exists (select 1 from unnest(p.proconfig) c where c like 'search_path=%')),
  'L1. admin_person_log debe ser stable, security definer con search_path fijo y solo de authenticated');

-- ===================================================================== L2. Las tres fuentes
-- Un cambio de rol, un alta de promotor y una acción de cursos sobre st1, hechos por el admin
select pg_temp.as_user('adm');
select public.set_user_role(pg_temp.id('st1'), 'instructor'::public.app_role);
select public.admin_set_promoter(pg_temp.id('st1'), 20, 10, 'nota e7');
reset role;
-- La acción de cursos y la asignación de materia, como las dejan los disparadores de la bitácora del panel
insert into public.admin_course_actions (actor_id, action, target_user, target_id, detail) values
  (pg_temp.id('adm'), 'access_granted', pg_temp.id('st1'), 'e7-acceso', '{"scope":"tools"}'),
  (pg_temp.id('adm'), 'instructor_role_set', pg_temp.id('st1'), pg_temp.id('st1')::text, '{"enabled":true}'),
  (pg_temp.id('adm'), 'access_granted', pg_temp.id('st2'), 'e7-acceso-b', '{"scope":"tools"}');
insert into public.subjects (id, slug, title, instructor_id, status, position)
  values (pg_temp.id('SA'), 'e7-fisio', 'E7 Fisiología', pg_temp.id('in1'), 'published', 950);
insert into public.admin_course_actions (actor_id, action, target_user, target_id, detail) values
  (pg_temp.id('adm'), 'subject_instructor_set', pg_temp.id('st1'), pg_temp.id('SA')::text,
    jsonb_build_object('before', pg_temp.id('in1'), 'after', pg_temp.id('st1')));

select pg_temp.as_user('adm');
select pg_temp.expect(
  (select count(*) from public.admin_person_log(pg_temp.id('st1'))) = 4
  and (select count(*) from public.admin_person_log(pg_temp.id('st1')) where source = 'role') = 1
  and (select count(*) from public.admin_person_log(pg_temp.id('st1')) where source = 'promoter') = 1
  and (select count(*) from public.admin_person_log(pg_temp.id('st1')) where source = 'course') = 2,
  'L2. Debían salir un rol, un promotor y dos de cursos para la persona');
select pg_temp.expect(
  (select detail ->> 'old_role' = 'student' and detail ->> 'new_role' = 'instructor' and action = 'role_changed'
     and actor_alias = 'E7 Admin' and note is null
   from public.admin_person_log(pg_temp.id('st1')) where source = 'role')
  and (select action = 'add' and (detail ->> 'direct_pct')::numeric = 20 and (detail ->> 'second_pct')::numeric = 10
     and note = 'nota e7' and actor_alias = 'E7 Admin'
   from public.admin_person_log(pg_temp.id('st1')) where source = 'promoter')
  and (select bool_or(action = 'access_granted' and detail ->> 'scope' = 'tools')
     and bool_or(action = 'subject_instructor_set' and detail ->> 'subject_title' = 'E7 Fisiología')
   from public.admin_person_log(pg_temp.id('st1')) where source = 'course'),
  'L2. El contenido de los renglones no es el esperado');
-- Lo de otra persona no se mezcla
select pg_temp.expect(
  (select count(*) from public.admin_person_log(pg_temp.id('st2'))) = 1
  and (select count(*) from public.admin_person_log(pg_temp.id('adm'))) = 0
  and (select count(*) from public.admin_person_log(null)) = 0,
  'L2. La bitácora de otra persona trajo renglones ajenos');
reset role;

-- ===================================================================== L3. Orden y límite
-- Tres renglones de fechas propias sobre st2, uno por fuente, con el de cursos que ya trae now()
insert into public.role_audit (user_id, old_role, new_role, changed_by, changed_at)
  values (pg_temp.id('st2'), 'student', 'instructor', pg_temp.id('adm'), now() - interval '3 hours');
insert into public.promoter_log (user_id, action, direct_pct, second_pct, actor, note, at)
  values (pg_temp.id('st2'), 'add', 20, 10, pg_temp.id('adm'), 'primero', now() - interval '2 hours');
insert into public.promoter_log (user_id, action, direct_pct, second_pct, actor, note, at)
  values (pg_temp.id('st2'), 'revoke', 20, 10, pg_temp.id('adm'), 'baja', now() - interval '30 minutes');
select pg_temp.as_user('adm');
select pg_temp.expect(
  (select array_agg(source || ':' || action order by ord) = array['course:access_granted', 'promoter:revoke', 'promoter:add', 'role:role_changed']
   from (select source, action, row_number() over () as ord from public.admin_person_log(pg_temp.id('st2'))) o),
  'L3. Los renglones debían salir del más nuevo al más viejo');
select pg_temp.expect(
  (select count(*) from public.admin_person_log(pg_temp.id('st2'), 2)) = 2
  and (select count(*) from public.admin_person_log(pg_temp.id('st2'), 0)) = 1
  and (select count(*) from public.admin_person_log(pg_temp.id('st2'), -5)) = 1
  and (select count(*) from public.admin_person_log(pg_temp.id('st2'), 100000)) = 4
  and (select count(*) from public.admin_person_log(pg_temp.id('st2'), null)) = 4,
  'L3. El límite no quedó acotado de 1 a 200');
reset role;

-- ===================================================================== L4. Nada de correos ni ids de quien actuó
select pg_temp.as_user('adm');
select pg_temp.expect(
  (select count(*) from public.admin_person_log(pg_temp.id('st1')) l
   where l::text ilike '%e7-admin@x.mx%' or l::text ilike '%' || pg_temp.id('adm')::text || '%'
     or l::text ilike '%' || pg_temp.id('in1')::text || '%') = 0
  and (select count(*) from public.admin_person_log(pg_temp.id('st2')) l
   where l::text ilike '%e7-admin@x.mx%' or l::text ilike '%' || pg_temp.id('adm')::text || '%') = 0
  and (select count(*) from public.admin_person_log(pg_temp.id('st1')) l, lateral jsonb_object_keys(l.detail) k
   where k in ('before', 'after', 'email', 'actor', 'actor_id', 'user_id')) = 0
  and (select array_agg(c order by c) = array['action', 'actor_alias', 'at', 'detail', 'note', 'source']
   from (select jsonb_object_keys(to_jsonb(l)) c from public.admin_person_log(pg_temp.id('st1'), 1) l) k),
  'L4. La bitácora filtró un correo, un id o columnas de más');
reset role;

-- ===================================================================== L5. instructor_role_set y repetir la migración
select pg_temp.as_user('adm');
select pg_temp.expect(
  (select count(*) from public.admin_person_log(pg_temp.id('st1')) where action = 'instructor_role_set') = 0,
  'L5. instructor_role_set repitió el cambio de rol');
reset role;
\ir ../migrations/20261229000002_person_log.sql
\ir ../migrations/20261229000002_person_log.sql
select pg_temp.as_user('adm');
select pg_temp.expect(
  (select count(*) from public.admin_person_log(pg_temp.id('st1'))) = 4,
  'L5. Repetir la migración cambió lo que devuelve la función');
reset role;
select pg_temp.as_user('st1');
select pg_temp.expect(
  pg_temp.state(format('select * from public.admin_person_log(%L)', pg_temp.id('st1'))) = '42501',
  'L5. Tras repetir la migración un instructor leyó la bitácora');
reset role;
select pg_temp.expect(
  has_function_privilege('authenticated', 'public.admin_person_log(uuid, integer)', 'execute')
  and not has_function_privilege('anon', 'public.admin_person_log(uuid, integer)', 'execute')
  and not has_function_privilege('service_role', 'public.admin_person_log(uuid, integer)', 'execute'),
  'L5. Repetir la migración cambió los permisos');

rollback;

\echo 'TODAS LAS PRUEBAS DE LA BITACORA DE UNA PERSONA PASARON'
