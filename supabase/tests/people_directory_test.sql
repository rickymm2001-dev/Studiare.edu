-- Pruebas de la tabla de personas (migración 20270110000002_people_directory.sql). Corre sobre la misma base que las demás,
-- con usuarios y catálogo propios (prefijo pd, datos inventados) y dentro de una sola transacción que se deshace al final.
-- Una consulta no ve lo que escribe una función volátil llamada en esa misma sentencia, así que cada escritura va en una
-- sentencia y cada lectura de su efecto en otra
-- Prueba
--   D1  nombre completo y universidad. Los guarda y los lee su dueño y el admin, y nadie más. Sus topes
--   D2  quién puede usar cada función
--   D3  la tabla. Búsqueda en alias, nombre y correo, filtros, total, páginas y comodines
--   D4  los cursos que puede ver hoy
--   D5  los conteos
--   D6  dar de baja un solo dispositivo. El activo cierra la sesión y otro no
--   D7  borrar mis datos vacía el nombre y la universidad, y solo los propios
\set ON_ERROR_STOP on

create or replace function pg_temp.id(k text) returns uuid language plpgsql immutable as $$
declare
  v text := '{
    "adm": "95000000-0000-0000-0000-0000000000a1",
    "ins": "95000000-0000-0000-0000-0000000000b1", "in2": "95000000-0000-0000-0000-0000000000b2",
    "s1": "95000000-0000-0000-0000-0000000000c1", "s2": "95000000-0000-0000-0000-0000000000c2",
    "s3": "95000000-0000-0000-0000-0000000000c3",
    "SA": "95100000-0000-0000-0000-000000000001", "SB": "95100000-0000-0000-0000-000000000002",
    "SD": "95100000-0000-0000-0000-000000000003",
    "BA": "95200000-0000-0000-0000-000000000001", "BA2": "95200000-0000-0000-0000-000000000002",
    "BB": "95200000-0000-0000-0000-000000000003", "BD": "95200000-0000-0000-0000-000000000004",
    "LA": "95300000-0000-0000-0000-000000000001", "LB": "95300000-0000-0000-0000-000000000002",
    "ZZ": "95ffffff-ffff-ffff-ffff-ffffffffffff"
  }';
begin
  if v::jsonb ->> k is null then raise exception 'Llave de prueba desconocida %', k; end if;
  return (v::jsonb ->> k)::uuid;
end $$;

create or replace function pg_temp.as_user(k text, sid text default null) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config(
    'request.jwt.claims',
    (jsonb_build_object('sub', pg_temp.id(k)::text, 'role', 'authenticated', 'aal', 'aal2')
      || case when sid is null then '{}'::jsonb else jsonb_build_object('session_id', sid) end)::text,
    true
  );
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

-- Las claves de las cuentas de prueba que da la tabla, en orden
create or replace function pg_temp.found(q text, f text, l integer default 100, o integer default 0) returns text
language sql as $$
  select coalesce(string_agg(split_part(t.email, '@', 1), ',' order by t.n), '')
  from (select p.*, row_number() over () as n from public.admin_list_people(q, f, l, o) p) t
$$;

begin;
insert into auth.users (id, email, raw_user_meta_data, created_at) values
  (pg_temp.id('adm'), 'pd-admin@x.mx', '{"alias":"PD Admin"}', now()),
  (pg_temp.id('ins'), 'pd-instructor@x.mx', '{"alias":"PD Instructor"}', now()),
  (pg_temp.id('in2'), 'pd-instructor2@x.mx', '{"alias":"PD Instructor 2"}', now()),
  (pg_temp.id('s1'), 'pd-alumno1@x.mx', '{"alias":"PD Uno"}', now()),
  (pg_temp.id('s2'), 'pd-alumno2@x.mx', '{"alias":"PD Dos 100%"}', now()),
  (pg_temp.id('s3'), 'pd-alumno3@x.mx', '{"alias":"PD Tres"}', now());
update public.user_roles set role = 'admin' where user_id = pg_temp.id('adm');
update public.user_roles set role = 'instructor' where user_id in (pg_temp.id('ins'), pg_temp.id('in2'));
update public.profiles set created_at = now() - interval '1 day' where id = pg_temp.id('s1');
update public.profiles set created_at = now() - interval '2 days' where id = pg_temp.id('s2');
update public.profiles set created_at = now() - interval '3 days' where id = pg_temp.id('s3');
insert into public.promoters (user_id, revoked_at) values (pg_temp.id('s1'), null), (pg_temp.id('s2'), now());

insert into public.subjects (id, slug, title, instructor_id, status, position) values
  (pg_temp.id('SA'), 'pd-materia-a', 'PD Materia A', pg_temp.id('ins'), 'published', 950),
  (pg_temp.id('SB'), 'pd-materia-b', 'PD Materia B', pg_temp.id('ins'), 'published', 951),
  (pg_temp.id('SD'), 'pd-materia-d', 'PD Materia en borrador', pg_temp.id('in2'), 'draft', 952);
insert into public.blocks (id, subject_id, slug, title, status, position) values
  (pg_temp.id('BA'), pg_temp.id('SA'), 'pd-bloque-a', 'PD Bloque A', 'published', 0),
  (pg_temp.id('BA2'), pg_temp.id('SA'), 'pd-bloque-a2', 'PD Bloque A dos', 'published', 1),
  (pg_temp.id('BB'), pg_temp.id('SB'), 'pd-bloque-b', 'PD Bloque B', 'published', 0),
  (pg_temp.id('BD'), pg_temp.id('SD'), 'pd-bloque-d', 'PD Bloque D', 'published', 0);
insert into public.lessons (id, block_id, title, status, position) values
  (pg_temp.id('LA'), pg_temp.id('BA'), 'PD Clase A', 'published', 0),
  (pg_temp.id('LB'), pg_temp.id('BB'), 'PD Clase B en borrador', 'draft', 0);

-- ===================================================================== D1. Nombre completo y universidad
select pg_temp.as_user('s1');
update public.private_accounts set full_name = 'Persona de Prueba Gómez', university = 'Universidad de Prueba'
  where user_id = pg_temp.id('s1');
reset role;
select pg_temp.expect(
  (select full_name = 'Persona de Prueba Gómez' and university = 'Universidad de Prueba'
   from public.private_accounts where user_id = pg_temp.id('s1')),
  'D1. La persona no pudo guardar su nombre completo y su universidad');
-- Otro alumno y el instructor no los leen ni los cambian
select pg_temp.as_user('s2');
select pg_temp.expect(
  (select count(*) = 0 from public.private_accounts where user_id = pg_temp.id('s1')), 'D1. Otro alumno leyó la fila');
update public.private_accounts set full_name = 'Otro' where user_id = pg_temp.id('s1');
reset role;
select pg_temp.as_user('ins');
select pg_temp.expect(
  (select count(*) = 0 from public.private_accounts where user_id = pg_temp.id('s1')), 'D1. El instructor leyó la fila');
reset role;
select pg_temp.expect(
  (select full_name = 'Persona de Prueba Gómez' from public.private_accounts where user_id = pg_temp.id('s1')),
  'D1. Otro alumno cambió el nombre');
-- anon no ve ninguna fila. Dividir entre cero filas da 22012
select pg_temp.as_anon();
select pg_temp.expect(
  pg_temp.state($q$select 1 / count(*) from public.private_accounts$q$) in ('22012', '42501'),
  'D1. anon leyó una fila de datos de cuenta');
reset role;
-- Los topes
select pg_temp.as_user('s1');
select pg_temp.expect(
  pg_temp.state(format($q$update public.private_accounts set full_name = %L where user_id = %L$q$, repeat('n', 121), pg_temp.id('s1'))) = '23514'
  and pg_temp.state(format($q$update public.private_accounts set university = %L where user_id = %L$q$, repeat('u', 121), pg_temp.id('s1'))) = '23514'
  and pg_temp.state(format($q$update public.private_accounts set full_name = '' where user_id = %L$q$, pg_temp.id('s1'))) = '23514'
  and pg_temp.state(format($q$update public.private_accounts set full_name = %L where user_id = %L$q$, 'Dos' || chr(10) || 'renglones', pg_temp.id('s1'))) = '23514'
  and pg_temp.state(format($q$update public.private_accounts set full_name = %L, university = null where user_id = %L$q$, repeat('n', 120), pg_temp.id('s1'))) = 'ok',
  'D1. Los topes del nombre completo o de la universidad no se cumplen');
update public.private_accounts set full_name = 'Persona de Prueba Gómez', university = 'Universidad de Prueba'
  where user_id = pg_temp.id('s1');
reset role;

-- ===================================================================== D2. Quién puede
select pg_temp.as_no_session();
select pg_temp.expect(
  pg_temp.state($q$select * from public.admin_list_people(null, 'all', 10, 0)$q$) = '28000'
  and pg_temp.state($q$select public.admin_people_counts()$q$) = '28000'
  and pg_temp.state(format($q$select public.admin_release_device(%L, 1)$q$, pg_temp.id('s1'))) = '28000',
  'D2. Sin sesión se pudo usar una función de la tabla');
reset role;
select pg_temp.as_user('s1');
select pg_temp.expect(
  pg_temp.state($q$select * from public.admin_list_people(null, 'all', 10, 0)$q$) = '42501'
  and pg_temp.state($q$select public.admin_people_counts()$q$) = '42501'
  and pg_temp.state(format($q$select public.admin_release_device(%L, 1)$q$, pg_temp.id('s1'))) = '42501',
  'D2. Un alumno pudo usar una función de la tabla');
reset role;
select pg_temp.as_user('ins');
select pg_temp.expect(
  pg_temp.state($q$select * from public.admin_list_people(null, 'all', 10, 0)$q$) = '42501'
  and pg_temp.state($q$select public.admin_people_counts()$q$) = '42501'
  and pg_temp.state(format($q$select public.admin_release_device(%L, 1)$q$, pg_temp.id('s1'))) = '42501',
  'D2. Un instructor pudo usar una función de la tabla');
reset role;
select pg_temp.as_anon();
select pg_temp.expect(
  pg_temp.state($q$select * from public.admin_list_people(null, 'all', 10, 0)$q$) = '42501'
  and pg_temp.state($q$select public.admin_people_counts()$q$) = '42501'
  and pg_temp.state(format($q$select public.admin_release_device(%L, 1)$q$, pg_temp.id('s1'))) = '42501',
  'D2. anon pudo usar una función de la tabla');
reset role;

-- ===================================================================== D3. La tabla
select pg_temp.as_user('adm');
-- Todos los de la prueba, primero el equipo, después los instructores y al final los alumnos del más nuevo al más viejo
select pg_temp.expect(
  pg_temp.found('pd-', 'all') in (
    'pd-admin,pd-instructor,pd-instructor2,pd-alumno1,pd-alumno2,pd-alumno3',
    'pd-admin,pd-instructor2,pd-instructor,pd-alumno1,pd-alumno2,pd-alumno3'),
  'D3. La tabla no trae las seis cuentas en orden');
select pg_temp.expect(
  pg_temp.found('pd-', 'student') = 'pd-alumno1,pd-alumno2,pd-alumno3'
  and pg_temp.found('pd-', 'admin') = 'pd-admin'
  and length(pg_temp.found('pd-', 'instructor')) = length('pd-instructor,pd-instructor2')
  -- El promotor dado de baja no cuenta
  and pg_temp.found('pd-', 'promoter') = 'pd-alumno1'
  and pg_temp.found('pd-', null) = pg_temp.found('pd-', 'all'),
  'D3. Un filtro no trae a quien debe');
select pg_temp.expect(
  pg_temp.state($q$select * from public.admin_list_people(null, 'nadie', 10, 0)$q$) = '22023',
  'D3. Un filtro que no existe no se rechazó');
-- Busca en el alias, en el nombre completo y en el correo, sin acentos ni mayúsculas
select pg_temp.expect(
  pg_temp.found('pd uno', 'all') = 'pd-alumno1'
  and pg_temp.found('PRUEBA GOMEZ', 'all') = 'pd-alumno1'
  and pg_temp.found('gómez', 'all') = 'pd-alumno1'
  and pg_temp.found('pd-alumno2@', 'all') = 'pd-alumno2'
  and pg_temp.found('pd-nadie', 'all') = '',
  'D3. La búsqueda no encuentra por alias, nombre completo o correo');
-- Los comodines se buscan tal cual
select pg_temp.expect(
  pg_temp.found('pd dos 100%', 'all') = 'pd-alumno2' and pg_temp.found('pd%uno', 'all') = '' and pg_temp.found('pd_uno', 'all') = '',
  'D3. Un comodín de la búsqueda no se buscó tal cual');
-- Las páginas, con el total de toda la búsqueda
select pg_temp.expect(
  pg_temp.found('pd-', 'student', 2, 0) = 'pd-alumno1,pd-alumno2' and pg_temp.found('pd-', 'student', 2, 2) = 'pd-alumno3'
  and (select bool_and(total = 3) from public.admin_list_people('pd-', 'student', 2, 0)),
  'D3. Las páginas o el total no son los esperados');
select pg_temp.expect(
  (select alias = 'PD Uno' and full_name = 'Persona de Prueba Gómez' and university = 'Universidad de Prueba'
     and role = 'student' and promoter and courses = 0 and user_id = pg_temp.id('s1') and created_at is not null
   from public.admin_list_people('pd-alumno1', 'all', 10, 0)),
  'D3. El renglón no trae los datos de la cuenta');
reset role;

-- ===================================================================== D4. Los cursos que puede ver hoy
-- s1 ve SA por una clase y por un bloque (un solo curso). Lo vencido, lo revocado, lo que no empieza y lo que está en
-- borrador no cuentan
insert into public.access_grants (user_id, scope, lesson_id, block_id, subject_id, starts_at, ends_at, source, granted_by, revoked_at, revoke_reason) values
  (pg_temp.id('s1'), 'lesson', pg_temp.id('LA'), null, null, now() - interval '1 day', now() + interval '30 days', 'manual', pg_temp.id('adm'), null, null),
  (pg_temp.id('s1'), 'block', null, pg_temp.id('BA2'), null, now() - interval '1 day', now() + interval '30 days', 'manual', pg_temp.id('adm'), null, null),
  (pg_temp.id('s1'), 'lesson', pg_temp.id('LB'), null, null, now() - interval '1 day', now() + interval '30 days', 'manual', pg_temp.id('adm'), null, null),
  (pg_temp.id('s1'), 'subject', null, null, pg_temp.id('SD'), now() - interval '1 day', now() + interval '30 days', 'manual', pg_temp.id('adm'), null, null),
  (pg_temp.id('s1'), 'subject', null, null, pg_temp.id('SB'), now() - interval '9 days', now() - interval '1 day', 'manual', pg_temp.id('adm'), null, null),
  (pg_temp.id('s1'), 'subject', null, null, pg_temp.id('SB'), now() + interval '1 day', now() + interval '9 days', 'manual', pg_temp.id('adm'), null, null),
  (pg_temp.id('s1'), 'subject', null, null, pg_temp.id('SB'), now() - interval '1 day', now() + interval '9 days', 'manual', pg_temp.id('adm'), now(), 'admin'),
  (pg_temp.id('s2'), 'tools', null, null, null, now() - interval '1 day', now() + interval '30 days', 'manual', pg_temp.id('adm'), null, null),
  (pg_temp.id('s3'), 'subject', null, null, pg_temp.id('SB'), now() - interval '9 days', now() - interval '1 day', 'manual', pg_temp.id('adm'), null, null);
select pg_temp.as_user('adm');
select pg_temp.expect(
  (select courses = 1 from public.admin_list_people('pd-alumno1', 'all', 10, 0))
  and (select courses = 0 from public.admin_list_people('pd-alumno2', 'all', 10, 0))
  and (select courses = 0 from public.admin_list_people('pd-alumno3', 'all', 10, 0)),
  'D4. Los cursos contados no son los que puede ver hoy');
reset role;
-- Todos los cursos son los publicados o escondidos
insert into public.access_grants (user_id, scope, starts_at, ends_at, source, granted_by) values
  (pg_temp.id('in2'), 'all_courses', now() - interval '1 day', now() + interval '30 days', 'manual', pg_temp.id('adm'));
select pg_temp.as_user('adm');
select set_config('pd.all', (select courses::text from public.admin_list_people('pd-instructor2', 'all', 10, 0)), true);
reset role;
select pg_temp.expect(
  current_setting('pd.all')::integer = (select count(*) from public.subjects where status in ('published', 'hidden')),
  'D4. all_courses no contó todos los cursos publicados');

-- ===================================================================== D5. Los conteos
-- s1 y s2 tienen un acceso vigente, s3 no, y el instructor con acceso no es alumno. ins tiene materias publicadas e in2 no
select pg_temp.as_user('adm');
select set_config('pd.counts', public.admin_people_counts()::text, true);
reset role;
select pg_temp.expect(
  (current_setting('pd.counts')::jsonb ->> 'active_students')::bigint = (
    select count(distinct g.user_id) from public.access_grants g join public.user_roles r on r.user_id = g.user_id
    where r.role = 'student' and g.revoked_at is null and g.starts_at <= now() and g.ends_at > now())
  and (current_setting('pd.counts')::jsonb ->> 'active_instructors')::bigint = (
    select count(distinct s.instructor_id) from public.subjects s join public.user_roles r on r.user_id = s.instructor_id
    where s.status = 'published' and r.role = 'instructor')
  and (current_setting('pd.counts')::jsonb ->> 'profiles_to_review') is not null,
  'D5. Los conteos no son los esperados');
-- Quitarle el acceso a s2 baja uno. Pasar a borrador las materias de ins también
update public.access_grants set revoked_at = now(), revoke_reason = 'admin' where user_id = pg_temp.id('s2');
update public.subjects set status = 'draft' where instructor_id = pg_temp.id('ins');
select pg_temp.as_user('adm');
select pg_temp.expect(
  (public.admin_people_counts() ->> 'active_students')::bigint = (current_setting('pd.counts')::jsonb ->> 'active_students')::bigint - 1
  and (public.admin_people_counts() ->> 'active_instructors')::bigint = (current_setting('pd.counts')::jsonb ->> 'active_instructors')::bigint - 1,
  'D5. Los conteos no siguieron al acceso o a la materia');
reset role;

-- ===================================================================== D6. Dar de baja un solo dispositivo
insert into public.user_devices (user_id, device_hash, label, created_at, last_seen_at) values
  (pg_temp.id('s1'), public.device_hash('pd-d1'), 'Chrome en Windows', now() - interval '3 days', now()),
  (pg_temp.id('s1'), public.device_hash('pd-d2'), 'Safari en iOS', now() - interval '2 days', now() - interval '1 day'),
  (pg_temp.id('s2'), public.device_hash('pd-d3'), 'Firefox en Linux', now(), now());
insert into public.device_sessions (user_id, device_id, label, session_id, claimed_at)
  values (pg_temp.id('s1'), 'pd-d1', 'Chrome en Windows', 'pd-s1', now());
select set_config('pd.d1', (select id::text from public.user_devices where user_id = pg_temp.id('s1') and label = 'Chrome en Windows'), true),
  set_config('pd.d2', (select id::text from public.user_devices where user_id = pg_temp.id('s1') and label = 'Safari en iOS'), true),
  set_config('pd.d3', (select id::text from public.user_devices where user_id = pg_temp.id('s2')), true);
-- El que no es el activo. La sesión sigue
select pg_temp.as_user('adm');
select pg_temp.expect(public.admin_release_device(pg_temp.id('s1'), current_setting('pd.d2')::bigint), 'D6. No dio de baja el dispositivo');
reset role;
select pg_temp.expect(
  (select removed_at is not null and removed_by = pg_temp.id('adm') from public.user_devices where id = current_setting('pd.d2')::bigint)
  and (select removed_at is null from public.user_devices where id = current_setting('pd.d1')::bigint)
  and (select count(*) = 1 from public.device_sessions where user_id = pg_temp.id('s1'))
  and (select count(*) = 1 from public.device_claims
       where user_id = pg_temp.id('s1') and kind = 'release' and actor_id = pg_temp.id('adm') and device_id = '' and label = 'Safari en iOS'),
  'D6. La baja de un dispositivo que no era el activo no quedó como se esperaba');
-- Repetir, uno de otra cuenta y uno que no existe no hacen nada
select pg_temp.as_user('adm');
select pg_temp.expect(
  not public.admin_release_device(pg_temp.id('s1'), current_setting('pd.d2')::bigint)
  and not public.admin_release_device(pg_temp.id('s1'), current_setting('pd.d3')::bigint)
  and not public.admin_release_device(pg_temp.id('s1'), 999999999)
  and pg_temp.state(format($q$select public.admin_release_device(%L, 1)$q$, pg_temp.id('ZZ'))) = '22023'
  and pg_temp.state(format($q$select public.admin_release_device(%L, null::bigint)$q$, pg_temp.id('s1'))) = '22023',
  'D6. Una baja que no toca a nadie contestó que sí, o no se rechazó');
reset role;
select pg_temp.expect(
  (select removed_at is null from public.user_devices where id = current_setting('pd.d3')::bigint)
  and (select count(*) = 1 from public.device_claims where user_id = pg_temp.id('s1') and kind = 'release'),
  'D6. Dio de baja el dispositivo de otra cuenta o dejó renglones de más');
-- El activo. Cierra su sesión y esa sesión deja de pasar
select pg_temp.as_user('s1', 'pd-s1');
select pg_temp.expect(public.is_active_device(), 'D6. La sesión activa no pasaba antes de la baja');
reset role;
select pg_temp.as_user('adm');
select pg_temp.expect(public.admin_release_device(pg_temp.id('s1'), current_setting('pd.d1')::bigint), 'D6. No dio de baja el activo');
reset role;
select pg_temp.expect(
  (select count(*) = 0 from public.device_sessions where user_id = pg_temp.id('s1'))
  and (select count(*) = 1 from public.device_claims
       where user_id = pg_temp.id('s1') and kind = 'release' and device_id = 'pd-d1'),
  'D6. Dar de baja el activo no cerró su sesión');
select pg_temp.as_user('s1', 'pd-s1');
select pg_temp.expect(not public.is_active_device(), 'D6. La sesión del dispositivo dado de baja siguió pasando');
reset role;
-- La que libera todos sigue igual
select pg_temp.as_user('adm');
select pg_temp.expect(not public.admin_release_device(target => pg_temp.id('s2')), 'D6. La función que libera todos cambió');
reset role;
select pg_temp.expect((select removed_at is not null from public.user_devices where id = current_setting('pd.d3')::bigint),
  'D6. La función que libera todos no dio de baja el dispositivo');

-- ===================================================================== D7. Borrar mis datos
update public.private_accounts set full_name = 'Otra Persona de Prueba', university = 'Otra de Prueba', birth_year = 2001
  where user_id = pg_temp.id('s3');
select pg_temp.as_user('s3');
select public.delete_my_data();
reset role;
select pg_temp.expect(
  (select full_name is null and university is null and birth_year = 2001 and details_changed_at is not null
   from public.private_accounts where user_id = pg_temp.id('s3'))
  and (select full_name = 'Persona de Prueba Gómez' from public.private_accounts where user_id = pg_temp.id('s1')),
  'D7. Borrar mis datos no vació el nombre y la universidad, o tocó a otra cuenta');
-- Eliminar la cuenta se lleva la fila, por la llave en cascada
select pg_temp.expect(
  (select count(*) = 1 from pg_constraint
   where conrelid = 'public.private_accounts'::regclass and contype = 'f' and confdeltype = 'c'),
  'D7. private_accounts ya no se borra con la cuenta');

rollback;

\echo 'TODAS LAS PRUEBAS DE LA TABLA DE PERSONAS PASARON'
