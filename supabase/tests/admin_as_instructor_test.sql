-- Pruebas de que un administrador también puede ser instructor (migración 20270112000001_admin_as_instructor.sql). Corre
-- sobre la misma base que las demás, con usuarios y catálogo propios (prefijo ad, datos inventados) y dentro de una sola
-- transacción que se deshace al final
-- Prueba
--   N1  nombrar instructor de un curso a un administrador, al dueño o a un instructor, nunca a un alumno
--   N2  el administrador sigue siendo administrador y crea cursos a su nombre
--   N3  su ficha, su página de citas y su foto
--   N4  en Personas sale entre los instructores solo si da cursos o tiene ficha, y los conteos lo suman
--   N5  quien da un curso no se queda con un rol que no puede darlo, y de instructor a administrador conserva sus cursos
--   N6  la ayuda interna no la llama nadie por la API
\set ON_ERROR_STOP on

create or replace function pg_temp.id(k text) returns uuid language plpgsql immutable as $$
declare
  v text := '{
    "own": "97000000-0000-0000-0000-0000000000a0", "adm": "97000000-0000-0000-0000-0000000000a1",
    "ad2": "97000000-0000-0000-0000-0000000000a2", "ins": "97000000-0000-0000-0000-0000000000b1",
    "in2": "97000000-0000-0000-0000-0000000000b2", "s1": "97000000-0000-0000-0000-0000000000c1",
    "SA": "97100000-0000-0000-0000-000000000001", "SB": "97100000-0000-0000-0000-000000000002"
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

-- El hint con que falla una sentencia, o 'ok' si no falla
create or replace function pg_temp.hint(stmt text) returns text language plpgsql as $$
declare
  h text;
begin
  execute stmt;
  return 'ok';
exception when others then
  get stacked diagnostics h = pg_exception_hint;
  return coalesce(nullif(h, ''), sqlstate);
end $$;

-- El rol de una cuenta, leído sin sesión
create or replace function pg_temp.role_of(k text) returns text language sql as $$
  select role::text from public.user_roles where user_id = pg_temp.id(k)
$$;

begin;
insert into auth.users (id, email, raw_user_meta_data) values
  (pg_temp.id('own'), 'ad-dueno@x.mx', '{"alias":"AD Dueño"}'),
  (pg_temp.id('adm'), 'ad-admin@x.mx', '{"alias":"AD Admin"}'),
  (pg_temp.id('ad2'), 'ad-admin2@x.mx', '{"alias":"AD Admin 2"}'),
  (pg_temp.id('ins'), 'ad-instructor@x.mx', '{"alias":"AD Instructor"}'),
  (pg_temp.id('in2'), 'ad-instructor2@x.mx', '{"alias":"AD Instructor 2"}'),
  (pg_temp.id('s1'), 'ad-alumno@x.mx', '{"alias":"AD Alumno"}');
-- Solo puede haber un dueño y otras pruebas ya dejaron el suyo. Se aparta dentro de esta transacción
update public.user_roles set role = 'admin' where role = 'owner';
update public.user_roles set role = 'owner' where user_id = pg_temp.id('own');
update public.user_roles set role = 'admin' where user_id in (pg_temp.id('adm'), pg_temp.id('ad2'));
update public.user_roles set role = 'instructor' where user_id in (pg_temp.id('ins'), pg_temp.id('in2'));
insert into public.subjects (id, slug, title, instructor_id, status, position) values
  (pg_temp.id('SA'), 'ad-materia-a', 'AD Materia A', null, 'published', 970),
  (pg_temp.id('SB'), 'ad-materia-b', 'AD Materia B', pg_temp.id('in2'), 'published', 971);

select pg_temp.as_user('adm');
select set_config('ad.n', public.admin_people_counts() ->> 'active_instructors', true);
select set_config('ad.p', public.admin_people_counts() ->> 'profiles_to_review', true);

-- ===================================================================== N1. Nombrar al instructor de un curso
select pg_temp.expect(
  (select count(*) = 5 from public.admin_list_instructors() i
   where i.user_id in (pg_temp.id('own'), pg_temp.id('adm'), pg_temp.id('ad2'), pg_temp.id('ins'), pg_temp.id('in2')))
  and not exists (select 1 from public.admin_list_instructors() i where i.user_id = pg_temp.id('s1')),
  'N1. La lista para elegir instructor no trae a los administradores, o trae a un alumno');
select pg_temp.expect(
  pg_temp.state(format('select public.admin_assign_subject_instructor(%L, %L)', pg_temp.id('SA'), pg_temp.id('s1'))) = '22023',
  'N1. Un alumno quedó como instructor de un curso');
select pg_temp.expect(
  pg_temp.state(format('select public.admin_assign_subject_instructor(%L, %L)', pg_temp.id('SA'), pg_temp.id('own'))) = 'ok',
  'N1. El dueño no pudo quedar como instructor');
-- Se nombra a sí mismo
select public.admin_assign_subject_instructor(pg_temp.id('SA'), pg_temp.id('adm'));
select pg_temp.expect(
  (select s.instructor_id = pg_temp.id('adm') and s.instructor_alias = 'AD Admin'
   from public.admin_list_subjects() s where s.id = pg_temp.id('SA'))
  and (select i.subject_count = 1 from public.admin_list_instructors() i where i.user_id = pg_temp.id('adm')),
  'N1. El administrador no quedó como instructor del curso');
reset role;

-- ===================================================================== N2. Sigue siendo administrador
select pg_temp.expect(pg_temp.role_of('adm') = 'admin', 'N2. Nombrarlo instructor le cambió el rol');
select pg_temp.as_user('adm');
select pg_temp.expect(
  public.is_admin()
  and (select count(*) = 1 from public.instr_list_subjects() s where s.id = pg_temp.id('SA')),
  'N2. Dejó de administrar o no ve su curso en el panel del instructor');
select set_config('ad.s', public.instr_create_subject('AD Curso del admin', 'Prueba')::text, true);
select pg_temp.expect(
  (select s.status = 'draft' from public.instr_list_subjects() s where s.id = current_setting('ad.s')::uuid),
  'N2. El administrador no pudo crear un curso a su nombre, o no nació en borrador');
reset role;
select pg_temp.expect(
  (select instructor_id = pg_temp.id('adm') from public.subjects where id = current_setting('ad.s')::uuid),
  'N2. El curso que creó no quedó a su nombre');
select pg_temp.as_user('s1');
select pg_temp.expect(
  pg_temp.state($q$select public.instr_create_subject('x', '')$q$) = '42501',
  'N2. Un alumno pudo crear un curso');
reset role;

-- ===================================================================== N3. Su ficha
select pg_temp.as_user('adm');
select pg_temp.expect(
  public.admin_instructor_file(pg_temp.id('ad2')) is null
  and pg_temp.hint(format('select public.admin_instructor_file(%L)', pg_temp.id('s1'))) = 'not_instructor',
  'N3. La ficha de un administrador no se pudo abrir, o la de un alumno sí');
select pg_temp.expect(
  public.admin_save_instructor_file(pg_temp.id('adm'), 'AD Ana Prueba', 'Linea', 'Semblanza de prueba', 'Fisiología',
    null, null, null) = 'approved',
  'N3. No se guardó la ficha del administrador');
select pg_temp.expect(
  public.admin_set_booking_url(pg_temp.id('adm'), 'https://citas.ejemplo.mx/ad') = 'https://citas.ejemplo.mx/ad'
  and pg_temp.state(format('select public.admin_set_booking_url(%L, %L)', pg_temp.id('s1'), 'https://citas.ejemplo.mx/x')) = '22023',
  'N3. La página de citas del administrador no se guardó, o la de un alumno sí');
select set_config('ad.t', public.admin_begin_instructor_photo(pg_temp.id('adm')), true);
select pg_temp.expect(
  public.instructor_photo_admin_ok(current_setting('ad.t')) and not public.instructor_photo_admin_ok('otra/photo.jpg'),
  'N3. La foto del administrador no se puede subir, o se abrió otra ruta');
select pg_temp.expect(public.admin_publish_instructor_profile(pg_temp.id('adm'), true), 'N3. No se publicó su perfil');
reset role;
set local role anon;
select pg_temp.expect(
  (select count(*) = 1 from public.public_instructors() p where p::text like '%AD Ana Prueba%'),
  'N3. Su perfil publicado no sale en la página');
reset role;

-- ===================================================================== N4. Personas y los conteos
select pg_temp.as_user('adm');
select pg_temp.expect(
  (select count(*) = 1 from public.admin_list_people('ad-admin@', 'instructor') p where p.user_id = pg_temp.id('adm') and p.role = 'admin')
  and (select count(*) = 1 from public.admin_list_people('ad-admin@', 'admin'))
  and (select count(*) = 0 from public.admin_list_people('ad-admin2@', 'instructor'))
  and (select count(*) = 1 from public.admin_list_people('ad-instructor@', 'instructor'))
  and (select count(*) = 0 from public.admin_list_people('ad-alumno@', 'instructor')),
  'N4. El filtro de instructores no trae a quien administra y da cursos, o trae a quien no');
select pg_temp.expect(
  (public.admin_people_counts() ->> 'active_instructors')::bigint = current_setting('ad.n')::bigint + 1,
  'N4. El conteo de instructores activos no sumó al administrador');
reset role;
-- Lo que escribe un administrador en su propia ficha nace autorizado
select pg_temp.as_user('ad2');
select pg_temp.expect(
  public.save_my_instructor_file('ad-beto', 'AD Beto Prueba', 'Linea', 'Semblanza', null, null, null, null) = 'approved',
  'N4. Un administrador no pudo escribir su propia ficha, o quedó por revisar');
reset role;
-- Quien mandó su semblanza como instructor y después pasó a administrador la tiene por revisar, y también cuenta
update public.instructor_profiles set bio_state = 'review' where user_id = pg_temp.id('ad2');
select pg_temp.as_user('adm');
select pg_temp.expect(
  (public.admin_people_counts() ->> 'profiles_to_review')::bigint = current_setting('ad.p')::bigint + 1,
  'N4. El conteo de perfiles por revisar no sumó al administrador');
reset role;

-- ===================================================================== N5. Cambios de rol con cursos a su nombre
select pg_temp.as_user('own');
select pg_temp.expect(
  pg_temp.state(format($q$select public.set_user_role(%L, 'student')$q$, pg_temp.id('adm'))) = '22023',
  'N5. Un administrador que da un curso se quedó como alumno');
select pg_temp.expect(
  pg_temp.state(format($q$select public.set_user_role(%L, 'admin')$q$, pg_temp.id('in2'))) = 'ok',
  'N5. Un instructor con cursos no pudo pasar a administrador');
select pg_temp.expect(
  pg_temp.state(format($q$select public.set_user_role(%L, 'admin')$q$, pg_temp.id('ins'))) = 'ok'
  and pg_temp.state(format($q$select public.set_user_role(%L, 'student')$q$, pg_temp.id('ins'))) = 'ok',
  'N5. Sin cursos, el cambio de rol debía seguir libre');
reset role;
select pg_temp.expect(
  pg_temp.role_of('adm') = 'admin' and pg_temp.role_of('in2') = 'admin' and pg_temp.role_of('ins') = 'student'
  and (select instructor_id = pg_temp.id('in2') from public.subjects where id = pg_temp.id('SB')),
  'N5. Los roles no quedaron como se pidió o el curso perdió a su instructor');

-- ===================================================================== N6. La ayuda interna
select pg_temp.expect(
  not has_function_privilege('anon', 'public.can_be_instructor(uuid)', 'execute')
  and not has_function_privilege('authenticated', 'public.can_be_instructor(uuid)', 'execute')
  and not has_function_privilege('service_role', 'public.can_be_instructor(uuid)', 'execute'),
  'N6. can_be_instructor se puede llamar por la API');

rollback;

\echo 'TODAS LAS PRUEBAS DE ADMINISTRADOR COMO INSTRUCTOR PASARON'
