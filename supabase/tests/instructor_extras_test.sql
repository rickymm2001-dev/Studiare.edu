-- Pruebas de los seis datos del perfil del instructor (migración 20270117000001_instructor_extras.sql, lámina 7). Usuarios y
-- catálogo propios (prefijo ix, datos inventados) dentro de una transacción que se deshace al final
-- Prueba
--   X1  permisos por rol
--   X2  validaciones con su hint, limpieza de espacios y datos vacíos
--   X3  lo que cambia el instructor vuelve a revisión y el público solo ve lo autorizado
--   X4  lo que escribe el admin queda autorizado, con bitácora sin los datos
\set ON_ERROR_STOP on

create or replace function pg_temp.id(k text) returns uuid language plpgsql immutable as $$
declare
  v text := '{
    "adm": "98000000-0000-0000-0000-0000000000a1",
    "ins": "98000000-0000-0000-0000-0000000000b1", "in2": "98000000-0000-0000-0000-0000000000b2",
    "s1": "98000000-0000-0000-0000-0000000000c1",
    "SA": "98100000-0000-0000-0000-000000000001", "BA": "98200000-0000-0000-0000-000000000001"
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

begin;
insert into auth.users (id, email, raw_user_meta_data) values
  (pg_temp.id('adm'), 'ix-admin@x.mx', '{"alias":"IX Admin"}'),
  (pg_temp.id('ins'), 'ix-instructor@x.mx', '{"alias":"IX Instructor"}'),
  (pg_temp.id('in2'), 'ix-instructor2@x.mx', '{"alias":"IX Instructor 2"}'),
  (pg_temp.id('s1'), 'ix-alumno1@x.mx', '{"alias":"IX Alumno"}');
update public.user_roles set role = 'admin' where user_id = pg_temp.id('adm');
update public.user_roles set role = 'instructor' where user_id in (pg_temp.id('ins'), pg_temp.id('in2'));
insert into public.subjects (id, slug, title, instructor_id, status, position) values
  (pg_temp.id('SA'), 'ix-materia-a', 'IX Materia A', pg_temp.id('ins'), 'published', 980);
insert into public.blocks (id, subject_id, slug, title, status, position) values
  (pg_temp.id('BA'), pg_temp.id('SA'), 'ix-bloque-a', 'IX Bloque A', 'published', 0);

-- ===================================================================== X1. Permisos por rol
select pg_temp.as_anon();
select pg_temp.expect(
  pg_temp.state($q$select public.save_my_instructor_extras('{}')$q$) = '42501'
  and pg_temp.state(format('select public.admin_save_instructor_extras(%L, ''{}'')', pg_temp.id('ins'))) = '42501'
  and pg_temp.state($q$select public.instructor_extras_clean('{}')$q$) = '42501'
  and pg_temp.state(format('select public.instructor_extras_write(%L, ''{}'', true)', pg_temp.id('ins'))) = '42501',
  'X1. anon pudo usar una función de los datos del perfil');
reset role;
select pg_temp.as_no_session();
select pg_temp.expect(pg_temp.state($q$select public.save_my_instructor_extras('{}')$q$) = '28000',
  'X1. Sin sesión se pudieron guardar los datos');
reset role;
select pg_temp.as_user('s1');
select pg_temp.expect(
  pg_temp.state($q$select public.save_my_instructor_extras('{}')$q$) = '42501'
  and pg_temp.state(format('select public.admin_save_instructor_extras(%L, ''{}'')', pg_temp.id('ins'))) = '42501',
  'X1. Un alumno pudo guardar datos del perfil');
reset role;
select pg_temp.as_user('ins');
select pg_temp.expect(
  pg_temp.state(format('select public.admin_save_instructor_extras(%L, ''{}'')', pg_temp.id('in2'))) = '42501'
  and pg_temp.hint($q$select public.save_my_instructor_extras('{"education":"UNAM"}')$q$) = 'no_profile',
  'X1. Un instructor usó la función del admin, o guardó datos sin perfil');
reset role;
select pg_temp.as_user('adm');
select pg_temp.expect(
  pg_temp.hint(format('select public.admin_save_instructor_extras(%L, ''{}'')', pg_temp.id('s1'))) = 'not_instructor',
  'X1. El admin guardó datos en una cuenta que no es instructor');
reset role;

-- ===================================================================== X2. Validaciones
select pg_temp.as_user('ins');
select public.save_my_instructor_file('ix-ana', 'IX Ana', 'Linea', 'Semblanza', null, null, null, null);
select pg_temp.expect(
  pg_temp.hint($q$select public.save_my_instructor_extras('[]')$q$) = 'invalid_extras'
  and pg_temp.hint($q$select public.save_my_instructor_extras('{"correo":"x@x.mx"}')$q$) = 'invalid_extras'
  and pg_temp.hint($q$select public.save_my_instructor_extras('{"education":5}')$q$) = 'invalid_extras'
  and pg_temp.hint($q$select public.save_my_instructor_extras('{"education":"U"}')$q$) = 'invalid_extras'
  and pg_temp.hint(format('select public.save_my_instructor_extras(%L)',
        jsonb_build_object('motivation', repeat('m', 301)))) = 'invalid_extras',
  'X2. Un dato inválido no falló con invalid_extras');
select pg_temp.expect(
  public.save_my_instructor_extras(jsonb_build_object(
    'education', '  Medicina,   UNAM ', 'specialty', 'Fisiología', 'teaching', '',
    'achievements', null, 'motivation', repeat('m', 300), 'availability', 'Lunes a viernes')) = 'review',
  'X2. Guardar los datos no dejó la semblanza en revisión');
select pg_temp.expect(
  (select f -> 'extras' = jsonb_build_object('education', 'Medicina, UNAM', 'specialty', 'Fisiología',
      'motivation', repeat('m', 300), 'availability', 'Lunes a viernes')
   from public.my_instructor_file() f),
  'X2. Los datos no quedaron limpios en la ficha');
reset role;

-- ===================================================================== X3. Revisión y lo público
select pg_temp.as_user('adm');
select public.admin_publish_instructor_profile(pg_temp.id('ins'), true);
reset role;
select pg_temp.as_anon();
select pg_temp.expect(
  (select p -> 'extras' = '{}'::jsonb from public.public_instructor('ix-ana') p),
  'X3. Sin autorizar se vieron los datos en público');
reset role;
select pg_temp.as_user('adm');
select public.admin_review_instructor_part(pg_temp.id('ins'), 'bio', 'approved');
reset role;
select pg_temp.as_anon();
select pg_temp.expect(
  (select p -> 'extras' ->> 'education' = 'Medicina, UNAM' and p -> 'extras' ->> 'availability' = 'Lunes a viernes'
   from public.public_instructor('ix-ana') p),
  'X3. Autorizar no mostró los datos en público');
reset role;
-- Guardar lo mismo no lo regresa a revisión. Cambiarlo sí, y el público sigue viendo lo autorizado
select pg_temp.as_user('ins');
select pg_temp.expect(
  public.save_my_instructor_extras((select f -> 'extras' from public.my_instructor_file() f)) = 'approved',
  'X3. Guardar lo mismo regresó a revisión');
select pg_temp.expect(public.save_my_instructor_extras('{"education":"IPN"}') = 'review',
  'X3. Cambiar los datos no regresó a revisión');
reset role;
select pg_temp.as_anon();
select pg_temp.expect(
  (select p -> 'extras' ->> 'education' = 'Medicina, UNAM' from public.public_instructor('ix-ana') p),
  'X3. El público vio un dato sin autorizar');
reset role;

-- ===================================================================== X4. Lo que escribe el admin
select pg_temp.as_user('adm');
select pg_temp.expect(
  public.admin_save_instructor_extras(pg_temp.id('ins'), '{"education":"IPN","specialty":"Bioquímica"}') = 'approved',
  'X4. Lo que escribe el admin no quedó autorizado');
reset role;
select pg_temp.as_anon();
select pg_temp.expect(
  (select p -> 'extras' = '{"education":"IPN","specialty":"Bioquímica"}'::jsonb from public.public_instructor('ix-ana') p),
  'X4. El público no ve lo que autorizó el admin');
reset role;
select pg_temp.expect(
  exists (select 1 from public.admin_course_actions l where l.action = 'instructor_profile_saved'
            and l.target_id = pg_temp.id('ins')::text and l.detail::text !~ 'IPN|Bioqu'),
  'X4. No quedó bitácora, o la bitácora lleva los datos');

rollback;

\echo 'TODAS LAS PRUEBAS DE LOS DATOS DEL PERFIL DEL INSTRUCTOR PASARON'
