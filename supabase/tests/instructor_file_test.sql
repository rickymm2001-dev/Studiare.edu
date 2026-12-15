-- Pruebas de la ficha del instructor (migración 20270110000003_instructor_file.sql). Corre sobre la misma base que las
-- demás, con usuarios y catálogo propios (prefijo if, datos inventados) y dentro de una sola transacción que se deshace al
-- final. Una consulta no ve lo que escribe una función volátil llamada en esa misma sentencia, así que cada escritura va en
-- una sentencia y cada lectura de su efecto en otra
-- Prueba
--   F1  permisos por rol, y el admin solo con cuentas de instructor
--   F2  los datos nuevos con sus validaciones. La ficha solo la ven el propio instructor y el admin
--   F3  publicar muestra solo lo autorizado, y la fecha de nacimiento nunca sale en público
--   F4  cambiar, ocultar y autorizar por partes
--   F5  lo que escribe el admin queda autorizado, con bitácora sin datos de la ficha
--   F6  la foto, la del instructor y la del admin, con las políticas de Storage
--   F7  la solicitud, su correo y cómo se cierra
--   F8  el conteo de perfiles por revisar
\set ON_ERROR_STOP on

create or replace function pg_temp.id(k text) returns uuid language plpgsql immutable as $$
declare
  v text := '{
    "adm": "96000000-0000-0000-0000-0000000000a1",
    "ins": "96000000-0000-0000-0000-0000000000b1", "in2": "96000000-0000-0000-0000-0000000000b2",
    "in3": "96000000-0000-0000-0000-0000000000b3", "s1": "96000000-0000-0000-0000-0000000000c1",
    "SA": "96100000-0000-0000-0000-000000000001", "SD": "96100000-0000-0000-0000-000000000002",
    "BA": "96200000-0000-0000-0000-000000000001",
    "ZZ": "96ffffff-ffff-ffff-ffff-ffffffffffff"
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
  (pg_temp.id('adm'), 'if-admin@x.mx', '{"alias":"IF Admin"}'),
  (pg_temp.id('ins'), 'if-instructor@x.mx', '{"alias":"IF Instructor"}'),
  (pg_temp.id('in2'), 'if-instructor2@x.mx', '{"alias":"IF Instructor 2"}'),
  (pg_temp.id('in3'), 'if-instructor3@x.mx', '{"alias":"IF Instructor 3"}'),
  (pg_temp.id('s1'), 'if-alumno1@x.mx', '{"alias":"IF Alumno"}');
update public.user_roles set role = 'admin' where user_id = pg_temp.id('adm');
update public.user_roles set role = 'instructor' where user_id in (pg_temp.id('ins'), pg_temp.id('in2'), pg_temp.id('in3'));
insert into public.subjects (id, slug, title, instructor_id, status, position) values
  (pg_temp.id('SA'), 'if-materia-a', 'IF Materia A', pg_temp.id('ins'), 'published', 960),
  (pg_temp.id('SD'), 'if-materia-d', 'IF Materia en borrador', pg_temp.id('ins'), 'draft', 961);
insert into public.blocks (id, subject_id, slug, title, status, position) values
  (pg_temp.id('BA'), pg_temp.id('SA'), 'if-bloque-a', 'IF Bloque A', 'published', 0);

-- ===================================================================== F1. Permisos por rol
select pg_temp.expect(
  not has_table_privilege('anon', 'public.instructor_profile_requests', 'select,insert,update,delete')
  and not has_table_privilege('authenticated', 'public.instructor_profile_requests', 'select,insert,update,delete')
  and not has_table_privilege('service_role', 'public.instructor_profile_requests', 'select,insert,update,delete')
  and (select relrowsecurity from pg_class where oid = 'public.instructor_profile_requests'::regclass),
  'F1. La tabla de solicitudes tiene permisos para la API');

create or replace function pg_temp.admin_calls() returns text[] language sql as $$
  select array[
    format('select public.admin_instructor_file(%L)', pg_temp.id('ins')),
    format('select public.admin_save_instructor_file(%L, ''IF Nombre'', '''', '''', null, null, null, null)', pg_temp.id('ins')),
    format('select public.admin_begin_instructor_photo(%L)', pg_temp.id('ins')),
    format('select public.admin_set_instructor_photo(%L, false)', pg_temp.id('ins')),
    format('select public.admin_review_instructor_part(%L, ''bio'', ''approved'')', pg_temp.id('ins')),
    format('select public.admin_request_instructor_part(%L, ''bio'')', pg_temp.id('ins')),
    format('select public.admin_publish_instructor_profile(%L, true)', pg_temp.id('ins'))]
$$;
select pg_temp.as_no_session();
select pg_temp.expect((select bool_and(pg_temp.state(c) = '28000') from unnest(pg_temp.admin_calls()) c),
  'F1. Sin sesión se pudo usar una función del admin');
select pg_temp.expect(
  pg_temp.state($q$select public.my_instructor_file()$q$) = '28000'
  and pg_temp.state($q$select public.save_my_instructor_file('if-x-uno', 'IF Uno', '', '', null, null, null, null)$q$) = '28000',
  'F1. Sin sesión se pudo usar una función del instructor');
reset role;
select pg_temp.as_anon();
select pg_temp.expect((select bool_and(pg_temp.state(c) = '42501') from unnest(pg_temp.admin_calls()) c),
  'F1. anon pudo usar una función del admin');
select pg_temp.expect(
  pg_temp.state($q$select public.my_instructor_file()$q$) = '42501'
  and pg_temp.state($q$select public.save_my_instructor_file('if-x-uno', 'IF Uno', '', '', null, null, null, null)$q$) = '42501',
  'F1. anon pudo usar una función del instructor');
reset role;
select pg_temp.as_user('ins');
select pg_temp.expect((select bool_and(pg_temp.state(c) = '42501') from unnest(pg_temp.admin_calls()) c),
  'F1. Un instructor pudo usar una función del admin');
reset role;
select pg_temp.as_user('s1');
select pg_temp.expect((select bool_and(pg_temp.state(c) = '42501') from unnest(pg_temp.admin_calls()) c),
  'F1. Un alumno pudo usar una función del admin');
select pg_temp.expect(
  pg_temp.state($q$select public.my_instructor_file()$q$) = '42501'
  and pg_temp.state($q$select public.save_my_instructor_file('if-x-uno', 'IF Uno', '', '', null, null, null, null)$q$) = '42501',
  'F1. Un alumno pudo usar una función del instructor');
reset role;
-- El admin, solo con cuentas de instructor
select pg_temp.as_user('adm');
select pg_temp.expect(
  (select bool_and(pg_temp.hint(replace(c, pg_temp.id('ins')::text, pg_temp.id('s1')::text)) in ('not_instructor', 'no_profile'))
   from unnest(pg_temp.admin_calls()) c)
  and pg_temp.hint(format('select public.admin_instructor_file(%L)', pg_temp.id('ZZ'))) = 'not_instructor',
  'F1. El admin pudo abrir la ficha de una cuenta que no es instructor');
select pg_temp.expect(
  public.admin_instructor_file(pg_temp.id('ins')) is null
  and pg_temp.hint(format('select public.admin_begin_instructor_photo(%L)', pg_temp.id('ins'))) = 'no_profile'
  and pg_temp.hint(format('select public.admin_review_instructor_part(%L, ''bio'', ''approved'')', pg_temp.id('ins'))) = 'no_profile',
  'F1. Sin perfil la ficha no fue null, o una función no dio no_profile');
reset role;

-- ===================================================================== F2. Los datos del instructor y sus validaciones
select pg_temp.as_user('ins');
create or replace function pg_temp.save(d text, l text, u text, b text) returns text language sql as $$
  select pg_temp.hint(format(
    'select public.save_my_instructor_file(''if-ana-uno'', ''IF Ana Uno'', ''Linea'', ''Semblanza'', %L, %L, %L, %L)', d, l, u, b))
$$;
select pg_temp.expect(
  pg_temp.save('x', null, null, null) = 'invalid_discipline' and pg_temp.save(repeat('d', 81), null, null, null) = 'invalid_discipline'
  and pg_temp.save('con@arroba', null, null, null) = 'invalid_discipline' and pg_temp.save('<b>Fisio</b>', null, null, null) = 'invalid_discipline'
  and pg_temp.save(null, '1234', null, null) = 'invalid_license' and pg_temp.save(null, '12345678901', null, null) = 'invalid_license'
  and pg_temp.save(null, 'ABC12345', null, null) = 'invalid_license'
  and pg_temp.save(null, null, 'u', null) = 'invalid_university' and pg_temp.save(null, null, repeat('u', 121), null) = 'invalid_university'
  and pg_temp.save(null, null, null, '1919-12-31') = 'invalid_birth_date'
  and pg_temp.save(null, null, null, (current_date - 365 * 17)::text) = 'invalid_birth_date'
  and pg_temp.hint($q$select public.save_my_instructor_file('', 'IF Ana', '', '', null, null, null, null)$q$) = 'invalid_slug',
  'F2. Un dato inválido no dio su hint');
reset role;
select pg_temp.expect((select count(*) = 0 from public.instructor_profiles where user_id = pg_temp.id('ins')),
  'F2. Un guardado inválido dejó un perfil');
select pg_temp.as_user('ins');
select pg_temp.expect(
  public.save_my_instructor_file('if-ana-uno', 'IF Ana Uno', 'Linea de prueba', 'Semblanza de prueba', ' Fisiología ',
    '123 456-78', 'Universidad de Prueba', '1980-05-04') = 'review',
  'F2. Un perfil nuevo no nació en revisión');
select pg_temp.expect(
  (select f ->> 'slug' = 'if-ana-uno' and f ->> 'discipline' = 'Fisiología' and f ->> 'license' = '12345678'
     and f ->> 'university' = 'Universidad de Prueba' and f ->> 'birth_date' = '1980-05-04' and f ->> 'bio_state' = 'review'
     and f ->> 'photo_state' = 'review' and not (f ->> 'published')::boolean and f -> 'courses' = '["IF Materia A"]'::jsonb
     and f ->> 'member_since' is not null and f -> 'photo_path' = 'null'::jsonb
   from public.my_instructor_file() f),
  'F2. El instructor no lee su ficha completa');
reset role;
-- Otro instructor no la ve
select pg_temp.as_user('in2');
select pg_temp.expect(public.my_instructor_file() is null, 'F2. Otro instructor vio una ficha ajena');
reset role;

-- ===================================================================== F3. Publicar muestra solo lo autorizado
select pg_temp.as_user('adm');
select pg_temp.expect(public.admin_publish_instructor_profile(pg_temp.id('ins'), true), 'F3. No se publicó');
reset role;
select pg_temp.as_anon();
select pg_temp.expect(
  (select p ->> 'display_name' = 'IF Ana Uno' and p ->> 'tagline' = '' and p ->> 'bio' = '' and p -> 'discipline' = 'null'::jsonb
     and p -> 'license' = 'null'::jsonb and p -> 'university' = 'null'::jsonb and p -> 'photo_path' = 'null'::jsonb
     and jsonb_array_length(p -> 'courses') = 1
   from public.public_instructor('if-ana-uno') p),
  'F3. Publicar sin autorizar mostró algo más que el nombre y los cursos');
reset role;
select pg_temp.as_user('adm');
select pg_temp.expect(public.admin_review_instructor_part(pg_temp.id('ins'), 'bio', 'approved'), 'F3. No se autorizó la semblanza');
reset role;
select pg_temp.as_anon();
select pg_temp.expect(
  (select p ->> 'tagline' = 'Linea de prueba' and p ->> 'bio' = 'Semblanza de prueba' and p ->> 'discipline' = 'Fisiología'
     and p ->> 'license' = '12345678' and p ->> 'university' = 'Universidad de Prueba'
     -- La fecha de nacimiento no sale ni como llave ni como dato
     and not (p ? 'birth_date') and p::text !~ '1980|birth|if-instructor@x.mx|96000000'
   from public.public_instructor('if-ana-uno') p),
  'F3. La página no trae lo autorizado, o trae la fecha de nacimiento, el correo o el id');
select pg_temp.expect(
  (select count(*) = 1 from public.public_instructors() where slug = 'if-ana-uno' and tagline = 'Linea de prueba')
  and (select count(*) = 1 from public.public_subject_instructor(pg_temp.id('SA')) where slug = 'if-ana-uno'),
  'F3. Las listas públicas no traen lo autorizado');
reset role;

-- ===================================================================== F4. Cambiar, ocultar y autorizar por partes
-- El instructor cambia un dato. Vuelve a revisión y la página sigue igual
select pg_temp.as_user('ins');
select pg_temp.expect(
  public.save_my_instructor_file('if-ana-uno', 'IF Ana Uno', 'Linea de prueba', 'Semblanza nueva', 'Fisiología', '12345678',
    'Universidad de Prueba', '1980-05-04') = 'review',
  'F4. Un cambio de la semblanza no volvió a revisión');
reset role;
select pg_temp.as_anon();
select pg_temp.expect((public.public_instructor('if-ana-uno') ->> 'bio') = 'Semblanza de prueba', 'F4. La página no siguió con lo autorizado');
reset role;
select pg_temp.as_user('adm');
select pg_temp.expect(public.admin_review_instructor_part(pg_temp.id('ins'), 'bio', 'approved'), 'F4. No se autorizó el cambio');
select pg_temp.expect(not public.admin_review_instructor_part(pg_temp.id('ins'), 'bio', 'approved'), 'F4. Autorizar dos veces contestó que cambió');
select pg_temp.expect(
  pg_temp.hint(format('select public.admin_review_instructor_part(%L, ''otra'', ''approved'')', pg_temp.id('ins'))) = 'invalid_part'
  and pg_temp.hint(format('select public.admin_review_instructor_part(%L, ''bio'', ''review'')', pg_temp.id('ins'))) = 'invalid_state'
  and pg_temp.hint(format('select public.admin_review_instructor_part(%L, ''photo'', ''approved'')', pg_temp.id('ins'))) = 'photo_missing',
  'F4. Una revisión que no existe no dio su hint');
reset role;
-- Cambiar solo la fecha de nacimiento no manda a revisión, porque no es pública
select pg_temp.as_user('ins');
select pg_temp.expect(
  public.save_my_instructor_file('if-ana-uno', 'IF Ana Uno', 'Linea de prueba', 'Semblanza nueva', 'Fisiología', '12345678',
    'Universidad de Prueba', '1981-05-04') = 'approved',
  'F4. Cambiar la fecha de nacimiento mandó la semblanza a revisión');
reset role;
-- La versión anterior de la app, con cuatro textos, conserva los datos nuevos
select pg_temp.as_user('ins');
select pg_temp.expect(
  public.save_my_instructor_profile('if-ana-uno', 'IF Ana Uno', 'Linea de prueba', 'Semblanza nueva'),
  'F4. Guardar sin cambios con la firma anterior no contestó que sigue publicado');
reset role;
select pg_temp.expect(
  (select discipline = 'Fisiología' and license = '12345678' and birth_date = '1981-05-04'
   from public.instructor_profiles where user_id = pg_temp.id('ins')),
  'F4. La firma anterior borró los datos nuevos');
-- Ocultar quita la semblanza de la página y deja el nombre. Lo que guarde el instructor después no la regresa
select pg_temp.as_user('adm');
select pg_temp.expect(public.admin_review_instructor_part(pg_temp.id('ins'), 'bio', 'hidden'), 'F4. No se ocultó la semblanza');
reset role;
select pg_temp.as_user('ins');
select pg_temp.expect(
  public.save_my_instructor_file('if-ana-uno', 'IF Ana Uno', 'Linea de prueba', 'Semblanza nueva', 'Fisiología', '12345678',
    'Universidad de Prueba', '1981-05-04') = 'hidden',
  'F4. Guardar sin cambios sacó la semblanza de oculta');
select pg_temp.expect(
  public.save_my_instructor_file('if-ana-uno', 'IF Ana Uno', 'Linea de prueba', 'Semblanza corregida', 'Fisiología', '12345678',
    'Universidad de Prueba', '1981-05-04') = 'review',
  'F4. Cambiar una semblanza oculta no la mandó a revisión');
reset role;
select pg_temp.as_anon();
select pg_temp.expect(
  (select p ->> 'display_name' = 'IF Ana Uno' and p ->> 'bio' = '' and p -> 'license' = 'null'::jsonb
   from public.public_instructor('if-ana-uno') p),
  'F4. Una semblanza oculta siguió en la página');
reset role;

-- ===================================================================== F5. Lo que escribe el admin queda autorizado
select pg_temp.as_user('adm');
select pg_temp.expect(
  public.admin_save_instructor_file(pg_temp.id('ins'), 'IF Ana Uno', 'Linea del admin', 'Semblanza del admin', 'Fisiología',
    '12345678', 'Universidad de Prueba', '1981-05-04') = 'approved',
  'F5. Lo que escribió el admin no quedó autorizado');
reset role;
select pg_temp.as_anon();
select pg_temp.expect(
  (public.public_instructor('if-ana-uno') ->> 'bio') = 'Semblanza del admin', 'F5. La página no trae lo que escribió el admin');
reset role;
-- Crea el perfil de quien no tiene, con una dirección armada del nombre, y otra si ya está ocupada. Nace sin publicar
select pg_temp.as_user('adm');
select pg_temp.expect(
  public.admin_save_instructor_file(pg_temp.id('in2'), 'IF Ána Uno', '', '', null, null, null, null) = 'approved'
  and public.admin_save_instructor_file(pg_temp.id('in3'), 'Ñu', '', '', null, null, null, null) = 'approved',
  'F5. El admin no pudo crear un perfil');
reset role;
select pg_temp.expect(
  (select slug ~ '^if-ana-uno-[0-9a-f]{6}$' and approved_slug = slug and not published
   from public.instructor_profiles where user_id = pg_temp.id('in2'))
  and (select slug = 'instructor-nu' from public.instructor_profiles where user_id = pg_temp.id('in3')),
  'F5. La dirección armada no es la esperada');
select pg_temp.as_user('adm');
select pg_temp.expect(
  pg_temp.hint(format('select public.admin_save_instructor_file(%L, ''x@y'', '''', '''', null, null, null, null)', pg_temp.id('ins'))) = 'invalid_name'
  and pg_temp.hint(format('select public.admin_save_instructor_file(%L, ''IF Ana'', '''', '''', null, ''abc'', null, null)', pg_temp.id('ins'))) = 'invalid_license',
  'F5. El admin guardó un dato inválido');
reset role;
-- La bitácora dice quién y a quién, sin los datos de la ficha
select pg_temp.expect(
  (select count(*) = 1 from public.admin_course_actions
   where action = 'instructor_profile_saved' and target_user = pg_temp.id('ins') and actor_id = pg_temp.id('adm'))
  and (select count(*) = 2 from public.admin_course_actions where action = 'instructor_part_approved' and target_user = pg_temp.id('ins'))
  and (select count(*) = 1 from public.admin_course_actions where action = 'instructor_part_hidden' and target_user = pg_temp.id('ins'))
  and (select count(*) = 0 from public.admin_course_actions
       where target_user = pg_temp.id('ins') and detail::text ~ '12345678|1981|1980|Universidad|Semblanza'),
  'F5. La bitácora no quedó completa, o trae datos de la ficha');
-- Un admin con su propio perfil no espera revisión
select pg_temp.as_user('adm');
select pg_temp.expect(
  public.save_my_instructor_file('if-admin', 'IF Admin', '', 'Propia', null, null, null, null) = 'approved',
  'F5. El perfil propio de un admin quedó en revisión');
reset role;

-- ===================================================================== F6. La foto
-- La del instructor. La vigente se queda mientras llega la nueva, y la nueva espera revisión
select pg_temp.as_user('ins');
select set_config('if.t1', public.begin_my_instructor_photo(), true);
insert into storage.objects (bucket_id, name) values ('instructor-photos', current_setting('if.t1'));
select pg_temp.expect(not public.set_my_instructor_photo(true), 'F6. Una foto nueva no quedó en revisión');
reset role;
select pg_temp.as_user('adm');
select pg_temp.expect(
  (public.admin_instructor_file(pg_temp.id('ins')) ->> 'photo_path') = current_setting('if.t1')
  and public.admin_review_instructor_part(pg_temp.id('ins'), 'photo', 'approved'),
  'F6. El admin no vio o no autorizó la foto');
reset role;
select pg_temp.as_user('ins');
select set_config('if.t2', public.begin_my_instructor_photo(), true);
reset role;
select pg_temp.as_anon();
select pg_temp.expect((public.public_instructor('if-ana-uno') ->> 'photo_path') = current_setting('if.t1'),
  'F6. Empezar otra foto quitó de la página la autorizada');
reset role;
-- La del admin. Solo en la ruta que dio la base, y con la foto puesta se cierra
select pg_temp.as_user('adm');
select set_config('if.t3', public.admin_begin_instructor_photo(pg_temp.id('ins')), true);
select pg_temp.expect(
  pg_temp.state(format($q$insert into storage.objects (bucket_id, name) values ('instructor-photos', %L)$q$, current_setting('if.t2'))) = '42501'
  and pg_temp.state(format($q$insert into storage.objects (bucket_id, name) values ('instructor-photos', %L)$q$, pg_temp.id('ins')::text || '/photo.jpg')) = '42501'
  and pg_temp.state(format($q$insert into storage.objects (bucket_id, name) values ('avatars', %L)$q$, current_setting('if.t3'))) = '42501'
  and pg_temp.hint(format('select public.admin_set_instructor_photo(%L, true)', pg_temp.id('ins'))) = 'photo_missing',
  'F6. El admin pudo subir fuera de la ruta, o marcar una foto sin subir');
select pg_temp.expect(
  pg_temp.state(format($q$insert into storage.objects (bucket_id, name) values ('instructor-photos', %L)$q$, current_setting('if.t3'))) = 'ok',
  'F6. El admin no pudo subir a la ruta del instructor');
select pg_temp.expect(public.admin_set_instructor_photo(pg_temp.id('ins'), true) = 'approved', 'F6. La foto del admin no quedó autorizada');
select pg_temp.expect(not public.instructor_photo_admin_ok(current_setting('if.t3')), 'F6. La ruta de una foto puesta sigue abierta');
reset role;
select pg_temp.as_user('s1');
select pg_temp.expect(
  not public.instructor_photo_admin_ok(current_setting('if.t3'))
  and pg_temp.state(format($q$insert into storage.objects (bucket_id, name) values ('instructor-photos', %L)$q$, current_setting('if.t2'))) = '42501',
  'F6. Un alumno pudo subir una foto de instructor');
reset role;
select pg_temp.as_anon();
select pg_temp.expect((public.public_instructor('if-ana-uno') ->> 'photo_path') = current_setting('if.t3'),
  'F6. La página no trae la foto que puso el admin');
reset role;
-- Ocultar la foto no toca la semblanza
select pg_temp.as_user('adm');
select pg_temp.expect(public.admin_review_instructor_part(pg_temp.id('ins'), 'photo', 'hidden'), 'F6. No se ocultó la foto');
reset role;
select pg_temp.as_anon();
select pg_temp.expect(
  (select p -> 'photo_path' = 'null'::jsonb and p ->> 'bio' = 'Semblanza del admin' from public.public_instructor('if-ana-uno') p),
  'F6. La foto oculta siguió en la página, o se fue la semblanza');
reset role;
select pg_temp.as_user('adm');
select pg_temp.expect(public.admin_set_instructor_photo(pg_temp.id('ins'), false) = 'review', 'F6. No se quitó la foto');
reset role;
select pg_temp.expect(
  (select photo_path is null and approved_photo_path is null from public.instructor_profiles where user_id = pg_temp.id('ins')),
  'F6. Quitar la foto la dejó en la página');

-- ===================================================================== F7. La solicitud y su correo
-- Con los correos apagados solo queda el aviso
insert into public.platform_settings (key, value) values ('email_delivery', '{"enabled":false,"paused":[]}')
  on conflict (key) do update set value = excluded.value;
delete from public.instructor_profiles where user_id = pg_temp.id('in3');
select pg_temp.as_user('adm');
select pg_temp.expect(not public.admin_request_instructor_part(pg_temp.id('in3'), 'bio'), 'F7. Con los correos apagados se encoló uno');
select pg_temp.expect(
  pg_temp.hint(format('select public.admin_request_instructor_part(%L, ''otra'')', pg_temp.id('in3'))) = 'invalid_part',
  'F7. Pedir una parte que no existe no dio invalid_part');
-- A quien todavía no arma su perfil también se le puede pedir. La ficha sale sin dirección
select pg_temp.expect(
  (select f -> 'slug' = 'null'::jsonb and f ->> 'bio_requested_at' is not null and f -> 'photo_requested_at' = 'null'::jsonb
     and f ->> 'display_name' = 'IF Instructor 3' and not (f ->> 'published')::boolean
   from public.admin_instructor_file(pg_temp.id('in3')) f),
  'F7. La solicitud a quien no tiene perfil no sale en su ficha');
reset role;
select pg_temp.expect((select count(*) = 0 from public.email_outbox where kind = 'instructor_profile_request'),
  'F7. Con los correos apagados quedó uno en la cola');
-- Prendidos, uno por parte y por día, y solo con la parte
update public.platform_settings set value = '{"enabled":true,"paused":[]}' where key = 'email_delivery';
select pg_temp.as_user('adm');
select pg_temp.expect(public.admin_request_instructor_part(pg_temp.id('ins'), 'bio'), 'F7. No se encoló el correo de la semblanza');
select pg_temp.expect(not public.admin_request_instructor_part(pg_temp.id('ins'), 'bio'), 'F7. Se encoló dos veces el mismo día');
select pg_temp.expect(public.admin_request_instructor_part(pg_temp.id('ins'), 'photo'), 'F7. No se encoló el correo de la foto');
reset role;
select pg_temp.expect(
  (select count(*) = 2 and bool_and(recipient_user = pg_temp.id('ins')) and bool_and(data in ('{"part":"bio"}', '{"part":"photo"}'))
   from public.email_outbox where kind = 'instructor_profile_request')
  and (select count(*) = 3 from public.admin_course_actions
       where action = 'instructor_part_requested' and target_user = pg_temp.id('ins')),
  'F7. El correo no lleva solo la parte, o falta la bitácora');
-- El instructor las ve y cada una se cierra cuando guarda esa parte
select pg_temp.as_user('ins');
select pg_temp.expect(
  (select f ->> 'bio_requested_at' is not null and f ->> 'photo_requested_at' is not null from public.my_instructor_file() f),
  'F7. El instructor no ve lo que le pidieron');
select public.save_my_instructor_file('if-ana-uno', 'IF Ana Uno', 'Linea', 'Semblanza pedida', 'Fisiología', '12345678',
  'Universidad de Prueba', null);
select pg_temp.expect(
  (select f -> 'bio_requested_at' = 'null'::jsonb and f ->> 'photo_requested_at' is not null from public.my_instructor_file() f),
  'F7. Guardar la semblanza no cerró solo su solicitud');
select set_config('if.t4', public.begin_my_instructor_photo(), true);
insert into storage.objects (bucket_id, name) values ('instructor-photos', current_setting('if.t4'));
select public.set_my_instructor_photo(true);
select pg_temp.expect((public.my_instructor_file() -> 'photo_requested_at') = 'null'::jsonb, 'F7. Guardar la foto no cerró su solicitud');
reset role;
-- En pausa tampoco se encola
update public.platform_settings set value = '{"enabled":true,"paused":["instructor_profile_request"]}' where key = 'email_delivery';
select pg_temp.as_user('adm');
select pg_temp.expect(not public.admin_request_instructor_part(pg_temp.id('in2'), 'bio'), 'F7. Con el tipo en pausa se encoló un correo');
reset role;

-- ===================================================================== F8. El conteo por revisar y lo que ya estaba publicado
-- ins espera con semblanza y foto y cuenta una vez. in2 está autorizado. El admin con perfil propio no cuenta
select pg_temp.as_user('adm');
select set_config('if.n', public.admin_people_counts() ->> 'profiles_to_review', true);
reset role;
select pg_temp.expect(
  current_setting('if.n')::bigint = (
    select count(*) from public.instructor_profiles i join public.user_roles r on r.user_id = i.user_id
    where r.role = 'instructor' and (i.bio_state = 'review' or (i.photo_state = 'review' and i.photo_path is not null)))
  and current_setting('if.n')::bigint >= 1,
  'F8. Los perfiles por revisar no son los esperados');
select pg_temp.as_user('adm');
select public.admin_review_instructor_part(pg_temp.id('ins'), 'bio', 'approved');
select public.admin_review_instructor_part(pg_temp.id('ins'), 'photo', 'approved');
select pg_temp.expect(
  (public.admin_people_counts() ->> 'profiles_to_review')::bigint = current_setting('if.n')::bigint - 1,
  'F8. Autorizar las dos partes no bajó el conteo');
reset role;
-- Un perfil publicado siempre tiene nombre y dirección autorizados
select pg_temp.expect(
  pg_temp.state(format('update public.instructor_profiles set approved_slug = null where user_id = %L', pg_temp.id('ins'))) = '23514',
  'F8. Un perfil publicado se pudo quedar sin dirección autorizada');

rollback;

\echo 'TODAS LAS PRUEBAS DE LA FICHA DEL INSTRUCTOR PASARON'
