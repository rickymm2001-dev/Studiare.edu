-- Pruebas de la importación de alumnos de M2 (migración 20261220000001_student_import.sql). Corre sobre la
-- misma base que las demás, con usuarios y catálogo propios (ids 5d y llaves m2test). Prueba
--   I1  permisos. Solo service_role ejecuta las tres funciones. Ni un alumno, ni un admin por la app, ni anon
--   I2  import_student_access da los accesos de migración y has_access los reconoce, y vencen a los 12 meses
--   I3  idempotencia. Repetirla no duplica, y un acceso quitado no regresa
--   I4  todo o nada. Una llave desconocida o inexistente no deja nada escrito
--   I5  las lecturas del en seco. Qué correos tienen cuenta y qué llaves existen
-- Las aserciones se filtran a los datos de esta prueba. Cada bloque falla con un error si algo no cumple
\set ON_ERROR_STOP on

create or replace function pg_temp.id(k text) returns uuid language plpgsql immutable as $$
declare
  v text := '{
    "adm": "5d000000-0000-0000-0000-0000000000a1",
    "st": "5d000000-0000-0000-0000-0000000000b1",
    "u1": "5d000000-0000-0000-0000-0000000000c1", "u2": "5d000000-0000-0000-0000-0000000000c2",
    "u3": "5d000000-0000-0000-0000-0000000000c3", "u4": "5d000000-0000-0000-0000-0000000000c4",
    "S1": "5d100000-0000-0000-0000-000000000001",
    "B1": "5d200000-0000-0000-0000-000000000001", "B2": "5d200000-0000-0000-0000-000000000002",
    "L1": "5d300000-0000-0000-0000-000000000001", "L2": "5d300000-0000-0000-0000-000000000002",
    "L3": "5d300000-0000-0000-0000-000000000003", "L4": "5d300000-0000-0000-0000-000000000004"
  }';
begin
  if v::jsonb ->> k is null then raise exception 'Llave de prueba desconocida %', k; end if;
  return (v::jsonb ->> k)::uuid;
end $$;

create or replace function pg_temp.as_user(k text, sid text default null, aal text default 'aal2')
returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config(
    'request.jwt.claims',
    (jsonb_build_object('sub', pg_temp.id(k)::text, 'role', 'authenticated', 'aal', aal)
      || case when sid is null then '{}'::jsonb else jsonb_build_object('session_id', sid) end)::text,
    true
  );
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

-- ===================================================================== Preparación, como dueño de la base
insert into auth.users (id, email, raw_user_meta_data) values
  (pg_temp.id('adm'), 'm2-admin@x.mx', '{"alias":"M2 Admin"}'),
  (pg_temp.id('st'), 'm2-alumno@x.mx', '{"alias":"M2 Alumno"}'),
  (pg_temp.id('u1'), 'm2-uno@x.mx', '{"alias":"M2 Uno"}'),
  (pg_temp.id('u2'), 'm2-dos@x.mx', '{"alias":"M2 Dos"}'),
  (pg_temp.id('u3'), 'm2-tres@x.mx', '{"alias":"M2 Tres"}'),
  (pg_temp.id('u4'), 'M2-Cuatro@X.mx', '{"alias":"M2 Cuatro"}');
update public.user_roles set role = 'admin' where user_id = pg_temp.id('adm');

insert into public.subjects (id, slug, title, status, position, legacy_key) values
  (pg_temp.id('S1'), 'm2test-anatomia', 'M2 Anatomía', 'published', 1, 'subject:m2test-anatomia');
insert into public.blocks (id, subject_id, slug, title, status, position, legacy_key) values
  (pg_temp.id('B1'), pg_temp.id('S1'), 'torax', 'Tórax', 'published', 1, 'block:m2test-anatomia/torax'),
  (pg_temp.id('B2'), pg_temp.id('S1'), 'abdomen', 'Abdomen', 'published', 2, 'block:m2test-anatomia/abdomen');
insert into public.lessons (id, block_id, title, status, position, legacy_key) values
  (pg_temp.id('L1'), pg_temp.id('B1'), 'Mediastino', 'published', 1, 'lesson:m2test-c1'),
  (pg_temp.id('L2'), pg_temp.id('B1'), 'Faringe', 'published', 2, 'lesson:m2test-c2-l1'),
  (pg_temp.id('L3'), pg_temp.id('B2'), 'Abdomen', 'published', 1, 'lesson:m2test-c3');
-- Una clase sin llave de carga en el bloque 2, para el chequeo de bloques de un solo curso
insert into public.lessons (id, block_id, title, status, position) values
  (pg_temp.id('L4'), pg_temp.id('B2'), 'Clase sin llave', 'published', 2);
-- u1 confirmó su correo. u2 está borrada. u3 y u4 no han confirmado
update auth.users set email_confirmed_at = now() where id = pg_temp.id('u1');
update auth.users set email_confirmed_at = now(), deleted_at = now() where id = pg_temp.id('u2');

-- ===================================================================== I1. Permisos
select pg_temp.expect(
  has_function_privilege('service_role', 'public.import_student_access(uuid, text[], timestamptz, timestamptz)', 'execute')
  and has_function_privilege('service_role', 'public.student_import_existing_users(text[])', 'execute')
  and has_function_privilege('service_role', 'public.student_import_known_keys(text[])', 'execute')
  and has_function_privilege('service_role', 'public.student_import_block_lessons(text[])', 'execute')
  and not has_function_privilege('anon', 'public.student_import_block_lessons(text[])', 'execute')
  and not has_function_privilege('authenticated', 'public.student_import_block_lessons(text[])', 'execute')
  and not has_function_privilege('anon', 'public.import_student_access(uuid, text[], timestamptz, timestamptz)', 'execute')
  and not has_function_privilege('authenticated', 'public.import_student_access(uuid, text[], timestamptz, timestamptz)', 'execute')
  and not has_function_privilege('anon', 'public.student_import_existing_users(text[])', 'execute')
  and not has_function_privilege('authenticated', 'public.student_import_existing_users(text[])', 'execute')
  and not has_function_privilege('anon', 'public.student_import_known_keys(text[])', 'execute')
  and not has_function_privilege('authenticated', 'public.student_import_known_keys(text[])', 'execute'),
  'I1. Solo service_role debía ejecutar las funciones de la importación');

-- Un alumno, un admin por la app y un anónimo reciben permiso denegado, también en las lecturas
begin;
select pg_temp.as_user('st');
select pg_temp.expect(
  pg_temp.state($q$select * from public.import_student_access(pg_temp.id('st'), array['lesson:m2test-c1'], now(), now() + interval '12 months')$q$) = '42501'
  and pg_temp.state($q$select * from public.student_import_existing_users(array['m2-uno@x.mx'])$q$) = '42501'
  and pg_temp.state($q$select public.student_import_known_keys(array['lesson:m2test-c1'])$q$) = '42501',
  'I1. Un alumno pudo llamar a las funciones de la importación');
rollback;
begin;
select pg_temp.as_user('adm');
select pg_temp.expect(
  pg_temp.state($q$select * from public.import_student_access(pg_temp.id('u1'), array['lesson:m2test-c1'], now(), now() + interval '12 months')$q$) = '42501'
  and pg_temp.state($q$select * from public.student_import_existing_users(array['m2-uno@x.mx'])$q$) = '42501',
  'I1. Un admin por la app pudo llamar a las funciones de la importación');
rollback;
begin;
select pg_temp.as_anon();
select pg_temp.expect(
  pg_temp.state($q$select * from public.import_student_access(pg_temp.id('u1'), array['lesson:m2test-c1'], now(), now() + interval '12 months')$q$) = '42501'
  and pg_temp.state($q$select * from public.student_import_block_lessons(array['block:m2test-anatomia/torax'])$q$) = '42501',
  'I1. Un anónimo pudo llamar a las funciones de la importación');
rollback;

-- ===================================================================== I2. Accesos de migración y has_access
-- El periodo empieza ayer y dura 12 meses. u1 recibe una clase, un bloque y la materia. Se lee en sentencias
-- aparte de la escritura, porque una consulta no ve lo que escribe una función volátil de su misma sentencia
begin;
set local role service_role;
select pg_temp.expect(
  (select count(*) from public.import_student_access(
    pg_temp.id('u1'),
    array['lesson:m2test-c1', 'block:m2test-anatomia/abdomen', 'subject:m2test-anatomia'],
    now() - interval '1 day', now() - interval '1 day' + interval '12 months')) = 3,
  'I2. La función debía devolver un renglón por llave');
select pg_temp.expect(
  (select count(*) from public.access_grants where user_id = pg_temp.id('u1')) = 3
  and (select count(*) from public.access_grants
       where user_id = pg_temp.id('u1') and source = 'migration' and revoked_at is null) = 3
  and (select count(*) from public.access_grants
       where user_id = pg_temp.id('u1') and scope = 'lesson' and lesson_id = pg_temp.id('L1')) = 1
  and (select count(*) from public.access_grants
       where user_id = pg_temp.id('u1') and scope = 'block' and block_id = pg_temp.id('B2')) = 1
  and (select count(*) from public.access_grants
       where user_id = pg_temp.id('u1') and scope = 'subject' and subject_id = pg_temp.id('S1')) = 1,
  'I2. Los tres accesos debían ser de migración y del tipo y destino de su llave');
select pg_temp.expect(
  (select bool_and(ends_at = starts_at + interval '12 months') from public.access_grants
    where user_id = pg_temp.id('u1')),
  'I2. Cada acceso debía durar 12 meses');
select pg_temp.expect(
  public.has_access(pg_temp.id('u1'), pg_temp.id('L1'))
  and public.has_access(pg_temp.id('u1'), pg_temp.id('L3'))
  and public.has_access(pg_temp.id('u1'), pg_temp.id('L2')),
  'I2. has_access debía reconocer la clase, el bloque y la materia migrados');
-- u2 solo recibe el bloque 2, así que no ve las clases del bloque 1
select pg_temp.expect(
  (select count(*) from public.import_student_access(
    pg_temp.id('u2'), array['block:m2test-anatomia/abdomen'],
    now() - interval '1 day', now() - interval '1 day' + interval '12 months')) = 1,
  'I2. u2 debía recibir un acceso');
select pg_temp.expect(
  public.has_access(pg_temp.id('u2'), pg_temp.id('L3'))
  and not public.has_access(pg_temp.id('u2'), pg_temp.id('L1')),
  'I2. El acceso al bloque 2 no debía abrir las clases del bloque 1');
-- Con las fechas fijas de la plan (11 de enero de 2027 en Mérida) el fin queda un año después, a la misma hora
select pg_temp.expect(
  (select count(*) from public.import_student_access(
    pg_temp.id('u3'), array['lesson:m2test-c2-l1'], '2027-01-11 06:00:00+00', '2028-01-11 06:00:00+00')) = 1,
  'I2. u3 debía recibir un acceso');
select pg_temp.expect(
  (select starts_at from public.access_grants where user_id = pg_temp.id('u3')) = '2027-01-11 06:00:00+00'
  and (select ends_at from public.access_grants where user_id = pg_temp.id('u3')) = '2028-01-11 06:00:00+00',
  'I2. Las fechas del plan debían guardarse tal cual');
-- Un acceso cuyos 12 meses ya pasaron no abre nada
select pg_temp.expect(
  (select count(*) from public.import_student_access(
    pg_temp.id('u4'), array['lesson:m2test-c1'],
    now() - interval '13 months', now() - interval '13 months' + interval '12 months')) = 1,
  'I2. u4 debía recibir su acceso vencido');
select pg_temp.expect(
  not public.has_access(pg_temp.id('u4'), pg_temp.id('L1')),
  'I2. Un acceso de migración vencido no debía abrir la clase');
commit;

-- ===================================================================== I3. Idempotencia
begin;
set local role service_role;
-- Repetida con las mismas llaves, y con una llave repetida en la lista, todo es existing y no hay copias
select pg_temp.expect(
  (select count(*) filter (where state = 'existing') from public.import_student_access(
    pg_temp.id('u1'),
    array['lesson:m2test-c1', 'lesson:m2test-c1', 'block:m2test-anatomia/abdomen', 'subject:m2test-anatomia'],
    now() - interval '1 day', now() - interval '1 day' + interval '12 months')) = 3,
  'I3. Repetir la carga debía devolver las tres llaves como existing');
select pg_temp.expect(
  (select count(*) from public.access_grants where user_id = pg_temp.id('u1')) = 3,
  'I3. Repetir la carga no debía duplicar accesos');
-- Una llave nueva en la repetición solo agrega esa
select pg_temp.expect(
  (select count(*) filter (where state = 'granted') from public.import_student_access(
    pg_temp.id('u1'), array['lesson:m2test-c1', 'lesson:m2test-c3'],
    now() - interval '1 day', now() - interval '1 day' + interval '12 months')) = 1,
  'I3. La llave nueva debía entrar y la vieja no');
select pg_temp.expect(
  (select count(*) from public.access_grants where user_id = pg_temp.id('u1')) = 4,
  'I3. La llave nueva debía sumar un solo acceso');
-- Un acceso quitado por el admin no regresa al repetir la corrida
select public.revoke_access(
  (select id from public.access_grants
    where user_id = pg_temp.id('u1') and scope = 'lesson' and lesson_id = pg_temp.id('L1')),
  'admin', null);
select pg_temp.expect(
  (select count(*) filter (where state = 'existing') from public.import_student_access(
    pg_temp.id('u1'), array['lesson:m2test-c1'],
    now() - interval '1 day', now() - interval '1 day' + interval '12 months')) = 1,
  'I3. Un acceso quitado debía salir como existing');
select pg_temp.expect(
  (select count(*) from public.access_grants where user_id = pg_temp.id('u1')) = 4
  and (select count(*) from public.access_grants
       where user_id = pg_temp.id('u1') and scope = 'lesson' and lesson_id = pg_temp.id('L1')
         and revoked_at is not null) = 1,
  'I3. Un acceso quitado no debía regresar ni duplicarse');
-- Sin llaves no hace nada
select pg_temp.expect(
  (select count(*) from public.import_student_access(
    pg_temp.id('u1'), array[]::text[], now(), now() + interval '12 months')) = 0,
  'I3. Sin llaves no debía devolver nada');
commit;

-- ===================================================================== I4. Todo o nada y entradas inválidas
begin;
set local role service_role;
select pg_temp.expect(
  pg_temp.state($q$select * from public.import_student_access(pg_temp.id('u2'), array['lesson:m2test-c2-l1', 'lesson:m2test-no-existe'], now() - interval '1 day', now() + interval '12 months')$q$) = '22023'
  and pg_temp.state($q$select * from public.import_student_access(pg_temp.id('u2'), array['curso:53'], now() - interval '1 day', now() + interval '12 months')$q$) = '22023'
  and pg_temp.state($q$select * from public.import_student_access('5d000000-0000-0000-0000-0000000000ff', array['lesson:m2test-c1'], now() - interval '1 day', now() + interval '12 months')$q$) = '22023'
  and pg_temp.state($q$select * from public.import_student_access(pg_temp.id('u2'), array['lesson:m2test-c1'], now(), now())$q$) = '22023'
  and pg_temp.state($q$select * from public.import_student_access(pg_temp.id('u2'), array['lesson:m2test-c1'], null, now() + interval '12 months')$q$) = '22023',
  'I4. Las entradas inválidas debían fallar con 22023');
-- La llave buena de la lista que falló no quedó escrita (u2 solo tiene el bloque 2 de I2)
select pg_temp.expect(
  (select count(*) from public.access_grants where user_id = pg_temp.id('u2')) = 1,
  'I4. Una llave inexistente no debía dejar escrita la otra');
-- Un periodo de más de cinco años lo frena la tabla
select pg_temp.expect(
  pg_temp.state($q$select * from public.import_student_access(pg_temp.id('u2'), array['lesson:m2test-c1'], now(), now() + interval '2000 days')$q$) = '23514',
  'I4. Un periodo de más de 1830 días debía fallar por la restricción de la tabla');
commit;

-- ===================================================================== I5. Lecturas del en seco
begin;
set local role service_role;
select pg_temp.expect(
  (select count(*) from public.student_import_existing_users(
    array['M2-UNO@x.mx', 'm2-cuatro@x.mx', 'm2-nadie@x.mx'])) = 2
  and (select user_id from public.student_import_existing_users(array['m2-cuatro@x.mx'])) = pg_temp.id('u4')
  and (select email from public.student_import_existing_users(array['m2-cuatro@x.mx'])) = 'm2-cuatro@x.mx',
  'I5. Debía encontrar las cuentas sin importar mayúsculas y devolver el correo en minúsculas');
-- Confirmada, sin confirmar y borrada se distinguen. La carga solo da accesos a la confirmada y no borrada
select pg_temp.expect(
  (select email_confirmed_at is not null and deleted_at is null
     from public.student_import_existing_users(array['m2-uno@x.mx']))
  and (select email_confirmed_at is null and deleted_at is null
     from public.student_import_existing_users(array['m2-cuatro@x.mx']))
  and (select email_confirmed_at is not null and deleted_at is not null
     from public.student_import_existing_users(array['m2-dos@x.mx'])),
  'I5. Debía distinguir cuenta confirmada, sin confirmar y borrada');
-- Las clases de cada bloque, con su llave o nula
select pg_temp.expect(
  (select array_agg(lesson_key order by lesson_key) from public.student_import_block_lessons(
    array['block:m2test-anatomia/torax'])) = array['lesson:m2test-c1', 'lesson:m2test-c2-l1']
  and (select count(*) from public.student_import_block_lessons(array['block:m2test-anatomia/abdomen'])) = 2
  and (select count(*) from public.student_import_block_lessons(array['block:m2test-anatomia/abdomen'])
       where lesson_key is null) = 1
  and (select count(*) from public.student_import_block_lessons(array['block:no-existe'])) = 0
  and (select count(*) from public.student_import_block_lessons(null)) = 0,
  'I5. Debía listar las clases de cada bloque y dejar ver la que no trae llave');
select pg_temp.expect(
  public.student_import_known_keys(
    array['lesson:m2test-c1', 'block:m2test-anatomia/torax', 'subject:m2test-anatomia', 'lesson:m2test-no-existe'])
  = array['block:m2test-anatomia/torax', 'lesson:m2test-c1', 'subject:m2test-anatomia'],
  'I5. Debía devolver solo las llaves que existen, en orden');
select pg_temp.expect(
  public.student_import_known_keys(array[]::text[]) = array[]::text[]
  and public.student_import_known_keys(null) = array[]::text[],
  'I5. Sin llaves debía devolver una lista vacía');
commit;

\echo 'TODAS LAS PRUEBAS DE M2 PASARON'
