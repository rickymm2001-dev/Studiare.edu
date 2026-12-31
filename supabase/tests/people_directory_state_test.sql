-- Pruebas de Personas con el estado de cada cuenta (migración 20270215000005_people_directory_state.sql). Corre sobre la misma
-- base que las demás, con usuarios y catálogo propios (prefijo pe5, datos inventados) y dentro de una sola transacción que se
-- deshace al final. Va antes de access_devices_test.sql, que prende la regla del dispositivo
-- Prueba
--   E1  forma y permisos, y quién puede usarla
--   E2  el estado. La suspensión vigente gana, sin contraseña sigue la regla de la migración y lo demás es activa
--   E3  los cursos por su nombre, los que imparte, todos los cursos y el tope de las dos listas
--   E4  los filtros de rol, estado y materia, solos y combinados, con la búsqueda, el total y las páginas
--   E5  lo que comparte con admin_list_people sale igual, y sin contraseña es la misma lista de la apertura
--   E6  los valores que no existen se rechazan
\set ON_ERROR_STOP on

create or replace function pg_temp.id(k text) returns uuid language plpgsql immutable as $$
declare
  v text := '{
    "adm": "5e500000-0000-0000-0000-0000000000a1",
    "ins": "5e500000-0000-0000-0000-0000000000b1", "in2": "5e500000-0000-0000-0000-0000000000b2",
    "s1": "5e500000-0000-0000-0000-0000000000c1", "s2": "5e500000-0000-0000-0000-0000000000c2",
    "s3": "5e500000-0000-0000-0000-0000000000c3", "s4": "5e500000-0000-0000-0000-0000000000c4",
    "s5": "5e500000-0000-0000-0000-0000000000c5", "s6": "5e500000-0000-0000-0000-0000000000c6",
    "s7": "5e500000-0000-0000-0000-0000000000c7",
    "SA": "5e510000-0000-0000-0000-000000000001", "SB": "5e510000-0000-0000-0000-000000000002",
    "SD": "5e510000-0000-0000-0000-000000000003", "SR": "5e510000-0000-0000-0000-000000000004",
    "BA": "5e520000-0000-0000-0000-000000000001", "BA2": "5e520000-0000-0000-0000-000000000002",
    "BB": "5e520000-0000-0000-0000-000000000003",
    "LA": "5e530000-0000-0000-0000-000000000001", "LB": "5e530000-0000-0000-0000-000000000002",
    "ZZ": "5e5fffff-ffff-ffff-ffff-ffffffffffff"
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

-- ok, o el código de la falla con su pista
create or replace function pg_temp.state(stmt text) returns text language plpgsql as $$
declare
  v_hint text;
begin
  execute stmt;
  return 'ok';
exception when others then
  get stacked diagnostics v_hint = pg_exception_hint;
  return sqlstate || case when coalesce(v_hint, '') = '' then '' else ' ' || v_hint end;
end $$;

-- Las cuentas de prueba que salen con unos filtros, por su correo sin el prefijo y en orden alfabético, y el total que dicen
create or replace function pg_temp.found(
  r text default 'all', st text default 'all', subj text default null, q text default 'pe5-'
) returns text language sql as $$
  select coalesce(string_agg(substr(split_part(t.email, '@', 1), 5), ',' order by t.email), '')
    || '|' || coalesce(max(t.total), 0)
  from public.admin_list_people_state(q, r, st, case when subj is null then null else pg_temp.id(subj) end, 100, 0) t
$$;

-- El renglón de una cuenta de prueba
create or replace function pg_temp.person(k text) returns jsonb language sql as $$
  select to_jsonb(t) from public.admin_list_people_state('pe5-' || k || '@', 'all', 'all', null, 10, 0) t
  where t.user_id = pg_temp.id(k)
$$;

-- Los títulos de una lista de cursos, en el orden en que llegaron
create or replace function pg_temp.titles(v jsonb) returns text language sql as $$
  select coalesce(string_agg(e ->> 'title', ',' order by n), '') from jsonb_array_elements(v) with ordinality as x(e, n)
$$;

begin;

-- En Supabase estas columnas ya existen. El doble de las pruebas no las trae, y esta transacción se deshace
alter table auth.users add column if not exists encrypted_password text;
alter table auth.users add column if not exists last_sign_in_at timestamptz;
alter table auth.users add column if not exists recovery_sent_at timestamptz;

-- ===================================================================== E1. Forma y permisos
select pg_temp.expect(
  (select p.prosecdef and p.provolatile = 's'
     and exists (select 1 from unnest(p.proconfig) c where c like 'search_path=%')
     and p.proacl is not null and not exists (select 1 from aclexplode(p.proacl) a where a.grantee = 0)
   from pg_proc p
   where p.oid = 'public.admin_list_people_state(text, text, text, uuid, integer, integer)'::regprocedure),
  'E1. La función debe ser de solo lectura, security definer, con search_path fijo y sin permiso para public');
select pg_temp.expect(
  (select count(*) = 1 from pg_proc
   where pronamespace = 'public'::regnamespace and proname = 'admin_list_people_state')
  and not has_function_privilege('anon',
    'public.admin_list_people_state(text, text, text, uuid, integer, integer)', 'execute')
  and not has_function_privilege('service_role',
    'public.admin_list_people_state(text, text, text, uuid, integer, integer)', 'execute')
  and has_function_privilege('authenticated',
    'public.admin_list_people_state(text, text, text, uuid, integer, integer)', 'execute'),
  'E1. Solo debe ejecutarla una sesión iniciada, y en una sola versión');
-- La tabla de siempre no cambió, porque la página sin actualizar la sigue usando
select pg_temp.expect(
  (select count(*) = 1 from pg_proc where pronamespace = 'public'::regnamespace and proname = 'admin_list_people')
  and (select pg_get_function_result('public.admin_list_people(text, text, integer, integer)'::regprocedure)
    not like '%state%'),
  'E1. admin_list_people cambió');

insert into auth.users (id, email, raw_user_meta_data)
  select pg_temp.id(k), 'pe5-' || k || '@x.mx', jsonb_build_object('alias', 'PE5 ' || k)
  from unnest(array['adm', 'ins', 'in2', 's1', 's2', 's3', 's4', 's5', 's6', 's7']) k;
update public.user_roles set role = 'admin' where user_id = pg_temp.id('adm');
update public.user_roles set role = 'instructor' where user_id in (pg_temp.id('ins'), pg_temp.id('in2'));
insert into public.promoters (user_id, revoked_at) values (pg_temp.id('s1'), null), (pg_temp.id('s2'), now());

insert into public.subjects (id, slug, title, instructor_id, status, position) values
  (pg_temp.id('SA'), 'pe5-materia-a', 'PE5 Materia A', pg_temp.id('ins'), 'published', 0),
  (pg_temp.id('SB'), 'pe5-materia-b', 'PE5 Materia B', pg_temp.id('ins'), 'hidden', 1),
  (pg_temp.id('SD'), 'pe5-materia-d', 'PE5 Materia en borrador', pg_temp.id('ins'), 'draft', 2),
  (pg_temp.id('SR'), 'pe5-materia-r', 'PE5 Materia eliminada', pg_temp.id('in2'), 'hidden', 3);
insert into public.course_removals (subject_id, subject_title, status_before, reason, removed_by) values
  (pg_temp.id('SR'), 'PE5 Materia eliminada', 'published', 'Prueba de curso eliminado', pg_temp.id('adm'));
-- Doce más, para pasar el tope de course_list. La primera la imparte el admin
insert into public.subjects (slug, title, instructor_id, status, position)
  select 'pe5-extra-' || n, 'PE5 Extra ' || n, case when n = 1 then pg_temp.id('adm') end, 'published', 900 + n
  from generate_series(1, 12) n;
-- Trece en borrador de in2, para pasar el tope de teaches sin mover lo que ven los alumnos
insert into public.subjects (slug, title, instructor_id, status, position)
  select 'pe5-borrador-' || n, 'PE5 Borrador ' || n, pg_temp.id('in2'), 'draft', 950 + n from generate_series(1, 13) n;
insert into public.blocks (id, subject_id, slug, title, status, position) values
  (pg_temp.id('BA'), pg_temp.id('SA'), 'pe5-bloque-a', 'PE5 Bloque A', 'published', 0),
  (pg_temp.id('BA2'), pg_temp.id('SA'), 'pe5-bloque-a2', 'PE5 Bloque A dos', 'published', 1),
  (pg_temp.id('BB'), pg_temp.id('SB'), 'pe5-bloque-b', 'PE5 Bloque B', 'published', 0);
insert into public.lessons (id, block_id, title, status, position) values
  (pg_temp.id('LA'), pg_temp.id('BA'), 'PE5 Clase A', 'published', 0),
  (pg_temp.id('LB'), pg_temp.id('BB'), 'PE5 Clase B en borrador', 'draft', 0);

-- s1 ve SA por una clase y por una unidad. Lo que está en borrador, lo vencido, lo que no empieza y lo quitado no cuentan
-- s2 todos los cursos, dado a mano. s3, s4 y s5 llegaron del sitio anterior con SB. s6 el curso eliminado. s7 llegó del sitio
-- anterior y su acceso ya venció
insert into public.access_grants (user_id, scope, lesson_id, block_id, subject_id, starts_at, ends_at, source, granted_by, revoked_at, revoke_reason) values
  (pg_temp.id('s1'), 'lesson', pg_temp.id('LA'), null, null, now() - interval '1 day', now() + interval '30 days', 'manual', pg_temp.id('adm'), null, null),
  (pg_temp.id('s1'), 'block', null, pg_temp.id('BA2'), null, now() - interval '1 day', now() + interval '30 days', 'manual', pg_temp.id('adm'), null, null),
  (pg_temp.id('s1'), 'lesson', pg_temp.id('LB'), null, null, now() - interval '1 day', now() + interval '30 days', 'manual', pg_temp.id('adm'), null, null),
  (pg_temp.id('s1'), 'subject', null, null, pg_temp.id('SD'), now() - interval '1 day', now() + interval '30 days', 'manual', pg_temp.id('adm'), null, null),
  (pg_temp.id('s1'), 'subject', null, null, pg_temp.id('SB'), now() - interval '9 days', now() - interval '1 day', 'manual', pg_temp.id('adm'), null, null),
  (pg_temp.id('s1'), 'subject', null, null, pg_temp.id('SB'), now() + interval '1 day', now() + interval '9 days', 'manual', pg_temp.id('adm'), null, null),
  (pg_temp.id('s1'), 'subject', null, null, pg_temp.id('SB'), now() - interval '1 day', now() + interval '9 days', 'manual', pg_temp.id('adm'), now(), 'admin'),
  (pg_temp.id('s2'), 'all_courses', null, null, null, now() - interval '1 day', now() + interval '30 days', 'manual', pg_temp.id('adm'), null, null),
  (pg_temp.id('s3'), 'subject', null, null, pg_temp.id('SB'), now() - interval '1 day', now() + interval '30 days', 'migration', null, null, null),
  (pg_temp.id('s4'), 'subject', null, null, pg_temp.id('SB'), now() - interval '1 day', now() + interval '30 days', 'migration', null, null, null),
  (pg_temp.id('s5'), 'subject', null, null, pg_temp.id('SB'), now() - interval '1 day', now() + interval '30 days', 'migration', null, null, null),
  (pg_temp.id('s6'), 'subject', null, null, pg_temp.id('SR'), now() - interval '1 day', now() + interval '30 days', 'manual', pg_temp.id('adm'), null, null),
  (pg_temp.id('s7'), 'subject', null, null, pg_temp.id('SB'), now() - interval '9 days', now() - interval '1 day', 'migration', null, null, null);
-- Solo s4 ya creó su contraseña. s3 y s5 la tienen en cadena vacía y los demás en NULL, que también es no tener
update auth.users set encrypted_password = '' where id in (pg_temp.id('s3'), pg_temp.id('s5'));
update auth.users set encrypted_password = '$2a$10$hashdepruebape5' where id = pg_temp.id('s4');
-- s5 está suspendida. A s6 ya se la levantaron
insert into public.account_suspensions (user_id, origin, reason, suspended_by) values
  (pg_temp.id('s5'), 'admin', 'Prueba de suspensión vigente', pg_temp.id('adm'));
insert into public.account_suspensions (user_id, origin, reason, suspended_by, lifted_at, lifted_by, lift_note) values
  (pg_temp.id('s6'), 'admin', 'Prueba de suspensión levantada', pg_temp.id('adm'), now(), pg_temp.id('adm'), 'Ya quedó');

-- Quién puede. Un alumno, un instructor que tiene alumnos ahí y uno ajeno no, ni sin sesión ni un visitante
do $$
declare
  c constant text := $q$select * from public.admin_list_people_state('pe5-')$q$;
  k text;
  r text;
begin
  foreach k in array array['s1', 'ins', 'in2'] loop
    perform pg_temp.as_user(k);
    r := pg_temp.state(c);
    execute 'reset role';
    perform pg_temp.expect(r = '42501', format('E1. %s debía recibir 42501 y recibió %s', k, r));
  end loop;
  perform pg_temp.as_no_session();
  r := pg_temp.state(c);
  execute 'reset role';
  perform pg_temp.expect(r = '28000', format('E1. Sin usuario debía recibir 28000 y recibió %s', r));
  perform pg_temp.as_anon();
  r := pg_temp.state(c);
  execute 'reset role';
  perform pg_temp.expect(r = '42501', format('E1. anon debía recibir 42501 y recibió %s', r));
  perform pg_temp.as_user('adm');
  r := pg_temp.state(c);
  execute 'reset role';
  perform pg_temp.expect(r = 'ok', format('E1. El admin debía poder y recibió %s', r));
end $$;

-- ===================================================================== E2. El estado
select pg_temp.as_user('adm');
select pg_temp.expect(
  pg_temp.person('s3') ->> 'state' = 'no_password' and pg_temp.person('s4') ->> 'state' = 'active',
  'E2. Sin contraseña debía ser s3 y no s4, que ya la creó');
-- La contraseña en NULL cuenta igual que la cadena vacía. s3 se queda así, y E4 y E5 lo vuelven a revisar
reset role;
update auth.users set encrypted_password = null where id = pg_temp.id('s3');
select pg_temp.as_user('adm');
select pg_temp.expect(pg_temp.person('s3') ->> 'state' = 'no_password',
  'E2. Con la contraseña en NULL y acceso vigente de la migración debía salir sin contraseña');
select pg_temp.expect(pg_temp.person('s5') ->> 'state' = 'suspended',
  'E2. La suspensión vigente debía ganar sobre la contraseña que falta');
select pg_temp.expect(pg_temp.person('s6') ->> 'state' = 'active', 'E2. Una suspensión levantada no cuenta');
select pg_temp.expect(pg_temp.person('s7') ->> 'state' = 'active' and pg_temp.person('s1') ->> 'state' = 'active',
  'E2. Sin acceso vigente de la migración, y con la contraseña en NULL, no es una contraseña que falte');
select pg_temp.expect(
  (select array_agg(k order by k) from jsonb_object_keys(pg_temp.person('s4')) k) = array['alias', 'all_courses',
    'course_list', 'courses', 'created_at', 'email', 'full_name', 'promoter', 'role', 'state', 'teaches',
    'teaches_total', 'total', 'university', 'user_id']
  and pg_temp.person('s4')::text not like '%hashdepruebape5%',
  'E2. El renglón trae una columna de más o algo de la contraseña');
reset role;

-- ===================================================================== E3. Los cursos
select pg_temp.as_user('adm');
select pg_temp.expect(
  (pg_temp.person('s1') ->> 'courses')::integer = 1
  and pg_temp.titles(pg_temp.person('s1') -> 'course_list') = 'PE5 Materia A'
  and pg_temp.person('s1') -> 'course_list' -> 0
    = jsonb_build_object('id', pg_temp.id('SA'), 'slug', 'pe5-materia-a', 'title', 'PE5 Materia A')
  and pg_temp.person('s1') -> 'all_courses' = 'false'::jsonb
  and pg_temp.person('s1') -> 'teaches' = '[]'::jsonb
  and pg_temp.person('s1') -> 'teaches_total' = '0'::jsonb,
  'E3. s1 debía ver solo la materia A, una vez');
select pg_temp.expect(
  pg_temp.person('s7') -> 'course_list' = '[]'::jsonb and (pg_temp.person('s7') ->> 'courses')::integer = 0,
  'E3. Un acceso vencido no debía dar cursos, y la cuenta debía seguir en la tabla');
-- Lo escondido cuenta. La cuenta suspendida conserva los suyos y el curso eliminado sigue para quien ya lo tenía
select pg_temp.expect(
  pg_temp.titles(pg_temp.person('s5') -> 'course_list') = 'PE5 Materia B'
  and pg_temp.titles(pg_temp.person('s6') -> 'course_list') = 'PE5 Materia eliminada',
  'E3. No salieron los cursos que la cuenta conserva');
-- Todos los cursos. La lista llega hasta 12 y courses dice cuántos son
select set_config('pe5.s2', pg_temp.person('s2')::text, true);
reset role;
select pg_temp.expect(
  current_setting('pe5.s2')::jsonb -> 'all_courses' = 'true'::jsonb
  and (current_setting('pe5.s2')::jsonb ->> 'courses')::integer
    = (select count(*) from public.subjects where status in ('published', 'hidden'))
  and (current_setting('pe5.s2')::jsonb ->> 'courses')::integer > 12
  and jsonb_array_length(current_setting('pe5.s2')::jsonb -> 'course_list') = 12,
  'E3. Todos los cursos no se contaron, o la lista pasó de 12');
-- Los que imparte, también en borrador, con su estado y sin el eliminado
select pg_temp.as_user('adm');
select pg_temp.expect(
  pg_temp.titles(pg_temp.person('ins') -> 'teaches') = 'PE5 Materia A,PE5 Materia B,PE5 Materia en borrador'
  and pg_temp.person('ins') -> 'teaches' -> 2 ->> 'status' = 'draft'
  and pg_temp.person('ins') -> 'teaches_total' = '3'::jsonb
  and (pg_temp.person('ins') ->> 'courses')::integer = 0
  and pg_temp.titles(pg_temp.person('adm') -> 'teaches') = 'PE5 Extra 1'
  and pg_temp.person('adm') -> 'teaches_total' = '1'::jsonb,
  'E3. Los cursos que imparte no son los esperados');
-- La lista llega hasta 12 y teaches_total dice cuántos son. El eliminado iría primero y no sale ni cuenta
select pg_temp.expect(
  jsonb_array_length(pg_temp.person('in2') -> 'teaches') = 12
  and pg_temp.person('in2') -> 'teaches' -> 0 ->> 'title' = 'PE5 Borrador 1'
  and pg_temp.person('in2') -> 'teaches' -> 11 ->> 'title' = 'PE5 Borrador 12'
  and pg_temp.person('in2') -> 'teaches_total' = '13'::jsonb,
  'E3. Los cursos que imparte pasaron de 12, no se contaron o salió el eliminado');

-- ===================================================================== E4. Los filtros
select pg_temp.expect(pg_temp.found() = 'adm,in2,ins,s1,s2,s3,s4,s5,s6,s7|10', 'E4. Sin filtros, ' || pg_temp.found());
select pg_temp.expect(
  pg_temp.found('student') = 's1,s2,s3,s4,s5,s6,s7|7'
  -- El admin sale también aquí porque imparte una materia
  and pg_temp.found('instructor') = 'adm,in2,ins|3'
  and pg_temp.found('admin') = 'adm|1'
  -- El promotor dado de baja no cuenta
  and pg_temp.found('promoter') = 's1|1',
  'E4. El filtro de rol no trae a quien debe');
select pg_temp.expect(
  pg_temp.found('all', 'suspended') = 's5|1'
  and pg_temp.found('all', 'no_password') = 's3|1'
  and pg_temp.found('all', 'active') = 'adm,in2,ins,s1,s2,s4,s6,s7|8',
  'E4. El filtro de estado no trae a quien debe');
-- La materia. Quien la ve hoy, quien la imparte y el admin
select pg_temp.expect(
  pg_temp.found('all', 'all', 'SA') = 'adm,ins,s1,s2|4'
  and pg_temp.found('all', 'all', 'SB') = 'adm,ins,s2,s3,s4,s5|6'
  -- En borrador no la ve ningún alumno, aunque tenga el acceso
  and pg_temp.found('all', 'all', 'SD') = 'adm,ins|2'
  -- La eliminada ya no la imparte nadie, y quien la tenía la conserva
  and pg_temp.found('all', 'all', 'SR') = 'adm,s2,s6|3',
  'E4. El filtro de materia no trae a quien debe');
select pg_temp.expect(
  pg_temp.found('student', 'active', 'SB') = 's2,s4|2'
  and pg_temp.found('student', 'suspended', 'SA') = '|0'
  and pg_temp.found('promoter', 'active', 'SA') = 's1|1'
  and pg_temp.found('all', 'all', 'SB', 'PE5 S3') = 's3|1'
  and pg_temp.found('all', 'all', null, 'pe5%s3') = '|0',
  'E4. Los filtros o la búsqueda no se combinan');
select pg_temp.expect(
  pg_temp.found(null, null) = pg_temp.found() and pg_temp.found('', ' ') = pg_temp.found(),
  'E4. Un filtro vacío debía ser todas');
-- Las páginas, con el total de toda la búsqueda y sus topes
select pg_temp.expect(
  (select count(*) = 3 and bool_and(total = 7) from public.admin_list_people_state('pe5-', 'student', 'all', null, 3, 0))
  and (select count(*) = 1 from public.admin_list_people_state('pe5-', 'student', 'all', null, 3, 6))
  and (select count(*) = 0 from public.admin_list_people_state('pe5-', 'student', 'all', null, 3, 9))
  and (select count(*) = 1 from public.admin_list_people_state('pe5-', 'student', 'all', null, 0, -5))
  and (select count(*) <= 100 from public.admin_list_people_state(null, 'all', 'all', null, 5000, 0)),
  'E4. Las páginas, el total o los topes no son los esperados');

-- ===================================================================== E5. Igual que lo que ya hay
select pg_temp.expect(
  (select jsonb_agg(to_jsonb(o)) from public.admin_list_people('pe5-', 'all', 100, 0) o)
  = (select jsonb_agg(to_jsonb(n) - array['state', 'all_courses', 'course_list', 'teaches', 'teaches_total'])
     from public.admin_list_people_state('pe5-', 'all', 'all', null, 100, 0) n),
  'E5. Las columnas compartidas o el orden no son los de admin_list_people');
-- Sin contraseña es la lista de la apertura, menos las suspendidas
select pg_temp.expect(
  (select array_agg(w.email order by w.email) from public.admin_accounts_without_password(200, 0) w
   where w.email like 'pe5-%') = array['pe5-s3@x.mx', 'pe5-s5@x.mx'],
  'E5. La lista de la apertura ya no usa la misma regla');

-- ===================================================================== E6. Lo que se rechaza
select pg_temp.expect(
  pg_temp.state($q$select * from public.admin_list_people_state(null, 'nadie')$q$) = '22023 invalid_filter'
  -- La suspensión es un estado, no un rol
  and pg_temp.state($q$select * from public.admin_list_people_state(null, 'suspended')$q$) = '22023 invalid_filter'
  and pg_temp.state($q$select * from public.admin_list_people_state(null, 'all', 'dormida')$q$) = '22023 invalid_state'
  and pg_temp.state(format($q$select * from public.admin_list_people_state(null, 'all', 'all', %L)$q$, pg_temp.id('ZZ')))
    = '22023 invalid_subject',
  'E6. Un filtro, un estado o una materia que no existe no se rechazó');
reset role;

rollback;

\echo 'TODAS LAS PRUEBAS DE PERSONAS CON SU ESTADO PASARON'
