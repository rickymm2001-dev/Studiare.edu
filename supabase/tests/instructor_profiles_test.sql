-- Pruebas del perfil público del instructor (migración 20270103000005_instructor_profiles.sql). Corre sobre la misma base que
-- las demás, con usuarios y catálogo propios (prefijo f4) y dentro de una sola transacción que se deshace al final. Una
-- consulta no ve lo que escribe una función volátil llamada en esa misma sentencia, así que cada escritura va en una
-- sentencia y cada lectura de su efecto en otra
-- Desde 20270110000003_instructor_file.sql la página solo lee lo autorizado, editar no despublica y la foto vigente se
-- queda hasta que llega la nueva. Lo de la ficha, los estados y el admin va en instructor_file_test.sql
-- Prueba
--   P1  la tabla no se lee ni se escribe directo, y el bucket de fotos es público, de JPEG y de 400 KB
--   P2  guardar el perfil. Quién puede, validaciones con su hint, dirección única, crear y editar
--   P3  lectura pública. Sin publicar no sale, publicado sí, sin id ni correo, cursos publicados, rol perdido
--   P4  moderación. Editar un perfil publicado manda esa parte a revisión y la página sigue con lo autorizado
--   P5  la foto en dos pasos y las políticas de Storage
--   P6  el admin. Lista, publica y despublica con bitácora, y nadie más puede
--   P7  el instructor de la ficha de un curso
\set ON_ERROR_STOP on

create or replace function pg_temp.id(k text) returns uuid language plpgsql immutable as $$
declare
  v text := '{
    "adm": "94000000-0000-0000-0000-0000000000a1",
    "ins": "94000000-0000-0000-0000-0000000000b1", "in2": "94000000-0000-0000-0000-0000000000b2",
    "s1": "94000000-0000-0000-0000-0000000000c1",
    "SA": "94100000-0000-0000-0000-000000000001", "SB": "94100000-0000-0000-0000-000000000002",
    "SD": "94100000-0000-0000-0000-000000000003",
    "BA": "94200000-0000-0000-0000-000000000001", "BA2": "94200000-0000-0000-0000-000000000002",
    "BD": "94200000-0000-0000-0000-000000000003", "BB": "94200000-0000-0000-0000-000000000004",
    "BS": "94200000-0000-0000-0000-000000000005",
    "ZZ": "94ffffff-ffff-ffff-ffff-ffffffffffff"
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

create or replace function pg_temp.hint(stmt text) returns text language plpgsql as $$
declare
  h text;
begin
  execute stmt;
  return 'ok';
exception when others then
  get stacked diagnostics h = pg_exception_hint;
  return coalesce(h, sqlstate);
end $$;

-- ===================================================================== Preparación, dentro de la transacción
begin;

insert into auth.users (id, email, raw_user_meta_data) values
  (pg_temp.id('adm'), 'f4-admin@x.mx', '{"alias":"F4 Admin"}'),
  (pg_temp.id('ins'), 'f4-instructor@x.mx', '{"alias":"F4 Instructor"}'),
  (pg_temp.id('in2'), 'f4-instructor2@x.mx', '{"alias":"F4 Instructor 2"}'),
  (pg_temp.id('s1'), 'f4-alumno1@x.mx', '{"alias":"F4 Ana"}');
update public.user_roles set role = 'admin' where user_id = pg_temp.id('adm');
update public.user_roles set role = 'instructor' where user_id in (pg_temp.id('ins'), pg_temp.id('in2'));

-- Materia A publicada de ins con dos bloques publicados y uno en borrador. Materia D en borrador de ins, con un bloque
-- publicado. Materia B publicada de in2
insert into public.subjects (id, slug, title, instructor_id, status, position) values
  (pg_temp.id('SA'), 'f4-materia-a', 'F4 Materia A', pg_temp.id('ins'), 'published', 940),
  (pg_temp.id('SD'), 'f4-materia-d', 'F4 Materia D', pg_temp.id('ins'), 'draft', 941),
  (pg_temp.id('SB'), 'f4-materia-b', 'F4 Materia B', pg_temp.id('in2'), 'published', 942);
insert into public.blocks (id, subject_id, slug, title, status, position) values
  (pg_temp.id('BA'), pg_temp.id('SA'), 'f4-bloque-a', 'F4 Bloque A', 'published', 0),
  (pg_temp.id('BA2'), pg_temp.id('SA'), 'f4-bloque-a2', 'F4 Bloque A dos', 'published', 1),
  (pg_temp.id('BD'), pg_temp.id('SA'), 'f4-bloque-borrador', 'F4 Bloque borrador', 'draft', 2),
  (pg_temp.id('BS'), pg_temp.id('SD'), 'f4-bloque-de-materia-borrador', 'F4 Bloque de materia borrador', 'published', 0),
  (pg_temp.id('BB'), pg_temp.id('SB'), 'f4-bloque-b', 'F4 Bloque B', 'published', 0);

-- ===================================================================== P1. La tabla y el bucket
select pg_temp.expect(
  not has_table_privilege('anon', 'public.instructor_profiles', 'select,insert,update,delete')
  and not has_table_privilege('authenticated', 'public.instructor_profiles', 'select,insert,update,delete')
  and not has_table_privilege('service_role', 'public.instructor_profiles', 'select,insert,update,delete')
  and (select relrowsecurity from pg_class where oid = 'public.instructor_profiles'::regclass)
  and (select count(*) = 0 from pg_policies where schemaname = 'public' and tablename = 'instructor_profiles'),
  'P1. instructor_profiles tiene permisos o políticas para la API');
select pg_temp.expect(
  (select count(*) = 0 from pg_trigger t where t.tgrelid = 'public.instructor_profiles'::regclass and not t.tgisinternal),
  'P1. instructor_profiles trae disparadores');
select pg_temp.expect(
  (select b.public and b.file_size_limit = 400000 and b.allowed_mime_types = array['image/jpeg']
   from storage.buckets b where b.id = 'instructor-photos'),
  'P1. El bucket instructor-photos no es público, de JPEG y de 400 KB');
select pg_temp.as_anon();
select pg_temp.expect(
  pg_temp.state($q$select * from public.instructor_profiles$q$) = '42501'
  and pg_temp.state($q$select count(*) from public.instructor_profiles$q$) = '42501'
  and pg_temp.state($q$insert into public.instructor_profiles (user_id, slug, display_name) values (gen_random_uuid(), 'abc', 'Abc')$q$) = '42501',
  'P1. anon pudo leer o escribir instructor_profiles');
reset role;
select pg_temp.as_user('ins');
select pg_temp.expect(
  pg_temp.state($q$select * from public.instructor_profiles$q$) = '42501'
  and pg_temp.state(format($q$update public.instructor_profiles set published = true where user_id = %L$q$, pg_temp.id('ins'))) = '42501'
  and pg_temp.state(format($q$insert into public.instructor_profiles (user_id, slug, display_name) values (%L, 'abc', 'Abc')$q$, pg_temp.id('ins'))) = '42501',
  'P1. Una sesión pudo leer o escribir instructor_profiles directo');
reset role;
-- La bitácora conserva los tipos de antes y suma los dos nuevos
select pg_temp.expect(
  (select pg_get_constraintdef(oid) ~ 'instructor_profile_published' and pg_get_constraintdef(oid) ~ 'instructor_profile_unpublished'
     and pg_get_constraintdef(oid) ~ 'access_granted' and pg_get_constraintdef(oid) ~ 'review_hidden'
   from pg_constraint where conrelid = 'public.admin_course_actions'::regclass and conname = 'admin_course_actions_action_check'),
  'P1. El check de la bitácora perdió tipos o no sumó los nuevos');
-- Borrar la cuenta borra el perfil, por llave foránea en cascada
select pg_temp.expect(
  (select count(*) = 1 from pg_constraint
   where conrelid = 'public.instructor_profiles'::regclass and contype = 'f' and confdeltype = 'c'),
  'P1. La llave de instructor_profiles no borra en cascada');

-- ===================================================================== P2. Guardar el perfil
-- Sin sesión, un alumno y anon no pueden
select pg_temp.as_no_session();
select pg_temp.expect(
  pg_temp.state($q$select public.save_my_instructor_profile('f4-ana-uno', 'F4 Ana Uno', 'Linea', 'Bio')$q$) = '28000'
  and pg_temp.state($q$select * from public.my_instructor_profile()$q$) = '28000',
  'P2. Sin sesión se pudo guardar o leer el perfil propio');
reset role;
select pg_temp.as_user('s1');
select pg_temp.expect(
  pg_temp.state($q$select public.save_my_instructor_profile('f4-alumno', 'F4 Alumno', 'Linea', 'Bio')$q$) = '42501'
  and pg_temp.state($q$select public.begin_my_instructor_photo()$q$) = '42501'
  and pg_temp.state($q$select public.set_my_instructor_photo(false)$q$) = '42501'
  and pg_temp.state($q$select * from public.my_instructor_profile()$q$) = '42501',
  'P2. Un alumno pudo usar las funciones del perfil');
reset role;
select pg_temp.as_anon();
select pg_temp.expect(
  pg_temp.state($q$select public.save_my_instructor_profile('f4-anon', 'F4 Anon', 'Linea', 'Bio')$q$) = '42501',
  'P2. anon pudo guardar un perfil');
reset role;

-- Validaciones, cada una con su hint
select pg_temp.as_user('ins');
select pg_temp.expect(
  pg_temp.hint($q$select public.save_my_instructor_profile('ab', 'F4 Ana Uno', 'Linea', 'Bio')$q$) = 'invalid_slug'
  and pg_temp.hint($q$select public.save_my_instructor_profile('Ana Uno', 'F4 Ana Uno', 'Linea', 'Bio')$q$) = 'invalid_slug'
  and pg_temp.hint($q$select public.save_my_instructor_profile('-ana-uno', 'F4 Ana Uno', 'Linea', 'Bio')$q$) = 'invalid_slug'
  and pg_temp.hint($q$select public.save_my_instructor_profile('ana--uno', 'F4 Ana Uno', 'Linea', 'Bio')$q$) = 'invalid_slug'
  and pg_temp.hint($q$select public.save_my_instructor_profile('ana_uno', 'F4 Ana Uno', 'Linea', 'Bio')$q$) = 'invalid_slug'
  and pg_temp.hint(format($q$select public.save_my_instructor_profile(%L, 'F4 Ana Uno', 'Linea', 'Bio')$q$, repeat('a', 61))) = 'invalid_slug'
  and pg_temp.hint($q$select public.save_my_instructor_profile(null, 'F4 Ana Uno', 'Linea', 'Bio')$q$) = 'invalid_slug',
  'P2. Una dirección inválida no dio invalid_slug');
select pg_temp.expect(
  pg_temp.hint($q$select public.save_my_instructor_profile('f4-ana-uno', 'A', 'Linea', 'Bio')$q$) = 'invalid_name'
  and pg_temp.hint($q$select public.save_my_instructor_profile('f4-ana-uno', '   ', 'Linea', 'Bio')$q$) = 'invalid_name'
  and pg_temp.hint($q$select public.save_my_instructor_profile('f4-ana-uno', null, 'Linea', 'Bio')$q$) = 'invalid_name'
  and pg_temp.hint(format($q$select public.save_my_instructor_profile('f4-ana-uno', %L, 'Linea', 'Bio')$q$, repeat('n', 81))) = 'invalid_name'
  and pg_temp.hint($q$select public.save_my_instructor_profile('f4-ana-uno', 'ana@correo.mx', 'Linea', 'Bio')$q$) = 'invalid_name',
  'P2. Un nombre inválido no dio invalid_name');
select pg_temp.expect(
  pg_temp.hint(format($q$select public.save_my_instructor_profile('f4-ana-uno', 'F4 Ana Uno', %L, 'Bio')$q$, repeat('t', 141))) = 'invalid_tagline'
  and pg_temp.hint(format($q$select public.save_my_instructor_profile('f4-ana-uno', 'F4 Ana Uno', 'Linea', %L)$q$, repeat('b', 2001))) = 'invalid_bio',
  'P2. Una línea o una semblanza demasiado larga no dio su hint');
reset role;
-- Nada de lo inválido dejó un perfil
select pg_temp.expect((select count(*) = 0 from public.instructor_profiles where user_id in (pg_temp.id('ins'), pg_temp.id('s1'))),
  'P2. Un guardado inválido dejó un perfil');

-- Crear. Nace sin publicar. La dirección se guarda en minúsculas y recortada
select pg_temp.as_user('ins');
select pg_temp.expect(
  (select public.save_my_instructor_profile('  F4-Ana-Uno ', '  F4 Ana Uno ', ' Fisióloga ', 'Semblanza de Ana')) = false,
  'P2. Crear el perfil no contestó que sigue sin publicar');
reset role;
select pg_temp.expect(
  (select slug = 'f4-ana-uno' and display_name = 'F4 Ana Uno' and tagline = 'Fisióloga' and bio = 'Semblanza de Ana'
     and not published and published_at is null and photo_path is null
   from public.instructor_profiles where user_id = pg_temp.id('ins')),
  'P2. El perfil creado no quedó como se esperaba');
-- Lo leo con mi_instructor_profile
select pg_temp.as_user('ins');
select pg_temp.expect(
  (select count(*) = 1 from public.my_instructor_profile())
  and (select slug = 'f4-ana-uno' and not published and photo_path is null and photo_target ~ '^[0-9a-f-]{36}/photo\.jpg$'
       from public.my_instructor_profile()),
  'P2. my_instructor_profile no devolvió el perfil propio');
reset role;
-- La dirección ya la usa otro
select pg_temp.as_user('in2');
select pg_temp.expect(
  (select count(*) = 0 from public.my_instructor_profile())
  and pg_temp.hint($q$select public.save_my_instructor_profile('f4-ana-uno', 'F4 Beto Dos', 'Linea', 'Bio')$q$) = 'slug_taken',
  'P2. Una dirección repetida no dio slug_taken, o in2 vio el perfil de otro');
reset role;
select pg_temp.expect((select count(*) = 0 from public.instructor_profiles where user_id = pg_temp.id('in2')),
  'P2. Una dirección repetida dejó un perfil');
select pg_temp.as_user('in2');
select pg_temp.expect(
  (select public.save_my_instructor_profile('f4-beto-dos', 'F4 Beto Dos', '', '')) = false,
  'P2. El segundo instructor no pudo crear su perfil con línea y semblanza vacías');
reset role;
-- Cambiar a la dirección de otro también falla y no cambia nada
select pg_temp.as_user('in2');
select pg_temp.expect(
  pg_temp.hint($q$select public.save_my_instructor_profile('f4-ana-uno', 'F4 Beto Dos', '', '')$q$) = 'slug_taken',
  'P2. Editar a la dirección de otro no dio slug_taken');
reset role;
select pg_temp.expect(
  (select slug = 'f4-beto-dos' from public.instructor_profiles where user_id = pg_temp.id('in2')),
  'P2. Un cambio a una dirección repetida modificó el perfil');

-- ===================================================================== P3. Lectura pública
select pg_temp.as_anon();
select pg_temp.expect(
  (select count(*) = 0 from public.public_instructors())
  and (select public.public_instructor('f4-ana-uno')) is null
  and (select count(*) = 0 from public.public_subject_instructor(pg_temp.id('SA'))),
  'P3. Un perfil sin publicar salió en la lectura pública');
reset role;
-- La autoriza y la publica el admin
select pg_temp.as_user('adm');
select pg_temp.expect(
  (select public.admin_review_instructor_part(pg_temp.id('ins'), 'bio', 'approved')) = true,
  'P3. El admin no pudo autorizar la semblanza');
select pg_temp.expect(
  (select public.admin_publish_instructor_profile(pg_temp.id('ins'), true)) = true,
  'P3. El admin no pudo publicar el perfil');
reset role;
select pg_temp.as_anon();
select pg_temp.expect(
  (select count(*) = 1 from public.public_instructors() where slug = 'f4-ana-uno')
  and (select display_name = 'F4 Ana Uno' and tagline = 'Fisióloga' and photo_path is null
       from public.public_instructors() where slug = 'f4-ana-uno'),
  'P3. El perfil publicado no salió en la lista pública');
reset role;
-- Las listas solo traen las cuatro columnas públicas
select pg_temp.expect(
  (select pg_get_function_result('public.public_instructors()'::regprocedure) = 'TABLE(slug text, display_name text, tagline text, photo_path text)'
     and pg_get_function_result('public.public_subject_instructor(uuid)'::regprocedure) = 'TABLE(slug text, display_name text, tagline text, photo_path text)'),
  'P3. Las listas públicas devuelven columnas que no son las públicas');
select pg_temp.as_anon();
-- El perfil trae solo texto de vitrina y los cursos publicados de materias publicadas
select pg_temp.expect(
  (select public.public_instructor('F4-ANA-UNO ') is not null)
  and (select not exists (
         select 1 from jsonb_object_keys(public.public_instructor('f4-ana-uno')) k
         where k not in ('slug', 'display_name', 'tagline', 'bio', 'discipline', 'license', 'university', 'photo_path',
           'courses', 'extras')))
  and (select not exists (
         select 1 from jsonb_array_elements(public.public_instructor('f4-ana-uno') -> 'courses') c, jsonb_object_keys(c) k
         where k not in ('subject_slug', 'subject_title', 'block_slug', 'block_title'))),
  'P3. El perfil público trae llaves que no son de vitrina');
select pg_temp.expect(
  (select public.public_instructor('f4-ana-uno') ->> 'bio') = 'Semblanza de Ana'
  and jsonb_array_length(public.public_instructor('f4-ana-uno') -> 'courses') = 2
  and (public.public_instructor('f4-ana-uno') -> 'courses' -> 0 ->> 'block_slug') = 'f4-bloque-a'
  and (public.public_instructor('f4-ana-uno') -> 'courses' -> 0 ->> 'subject_slug') = 'f4-materia-a'
  and (public.public_instructor('f4-ana-uno') -> 'courses' -> 1 ->> 'block_slug') = 'f4-bloque-a2'
  and not (public.public_instructor('f4-ana-uno')::text ~ 'f4-bloque-borrador|f4-bloque-de-materia-borrador|f4-materia-d')
  and not (public.public_instructor('f4-ana-uno')::text ~ '94000000|f4-instructor@x.mx'),
  'P3. Los cursos del perfil no son los publicados, o salió un id o un correo');
select pg_temp.expect(
  (select public.public_instructor('no-existe')) is null
  and (select public.public_instructor(null)) is null
  and (select public.public_instructor('f4-beto-dos')) is null,
  'P3. Un perfil que no existe o sin publicar contestó algo');
reset role;
-- Un perfil publicado deja de verse si la cuenta ya no es instructor. Se quita la sesión de la prueba, que el guarda de
-- roles solo deja pasar al servidor
select set_config('request.jwt.claims', '', true), set_config('request.jwt.claim.sub', '', true);
update public.user_roles set role = 'student' where user_id = pg_temp.id('ins');
select pg_temp.as_anon();
select pg_temp.expect(
  (select count(*) = 0 from public.public_instructors() where slug = 'f4-ana-uno')
  and (select public.public_instructor('f4-ana-uno')) is null
  and (select count(*) = 0 from public.public_subject_instructor(pg_temp.id('SA'))),
  'P3. Un perfil de una cuenta que ya no es instructor siguió visible');
reset role;
update public.user_roles set role = 'instructor' where user_id = pg_temp.id('ins');
select pg_temp.as_anon();
select pg_temp.expect((select count(*) = 1 from public.public_instructors() where slug = 'f4-ana-uno'),
  'P3. El perfil no volvió al recuperar el rol');
reset role;

-- ===================================================================== P4. Editar manda a revisión
-- Sin cambios sigue publicado
select pg_temp.as_user('ins');
select pg_temp.expect(
  (select public.save_my_instructor_profile('f4-ana-uno', 'F4 Ana Uno', 'Fisióloga', 'Semblanza de Ana')) = true,
  'P4. Guardar sin cambios quitó la publicación');
reset role;
select pg_temp.expect(
  (select published and published_at is not null from public.instructor_profiles where user_id = pg_temp.id('ins')),
  'P4. Guardar sin cambios dejó el perfil sin publicar');
-- Un cambio de texto manda la semblanza a revisión. El perfil sigue publicado con lo que estaba autorizado
select pg_temp.as_user('ins');
select pg_temp.expect(
  (select public.save_my_instructor_profile('f4-ana-uno', 'F4 Ana Uno', 'Fisióloga y docente', 'Semblanza de Ana')) = false,
  'P4. Un cambio de la línea no mandó la semblanza a revisión');
reset role;
select pg_temp.expect(
  (select published and published_at is not null and bio_state = 'review' and tagline = 'Fisióloga y docente'
   from public.instructor_profiles where user_id = pg_temp.id('ins')),
  'P4. El perfil editado no quedó publicado, en revisión y con su texto nuevo');
select pg_temp.as_anon();
select pg_temp.expect(
  (select tagline = 'Fisióloga' from public.public_instructors() where slug = 'f4-ana-uno')
  and (public.public_instructor('f4-ana-uno') ->> 'tagline') = 'Fisióloga',
  'P4. La página no siguió con la línea autorizada');
reset role;
-- Un cambio solo de dirección también. La dirección autorizada sigue sirviendo y la nueva todavía no
select pg_temp.as_user('ins');
select pg_temp.expect(
  (select public.save_my_instructor_profile('f4-ana-dos', 'F4 Ana Uno', 'Fisióloga y docente', 'Semblanza de Ana')) = false,
  'P4. Un cambio de dirección no mandó la semblanza a revisión');
reset role;
select pg_temp.as_anon();
select pg_temp.expect(
  public.public_instructor('f4-ana-uno') is not null and public.public_instructor('f4-ana-dos') is null,
  'P4. La dirección nueva se vio sin autorizarse, o la autorizada dejó de servir');
reset role;
-- Nadie más toma la dirección que todavía se ve
select pg_temp.as_user('in2');
select pg_temp.expect(
  pg_temp.hint($q$select public.save_my_instructor_profile('f4-ana-uno', 'F4 Beto Dos', '', '')$q$) = 'slug_taken',
  'P4. Otro instructor tomó una dirección que todavía se ve');
reset role;
select pg_temp.as_user('adm');
select pg_temp.expect((select public.admin_review_instructor_part(pg_temp.id('ins'), 'bio', 'approved')) = true,
  'P4. El admin no pudo autorizar la dirección nueva');
reset role;
select pg_temp.as_anon();
select pg_temp.expect(
  public.public_instructor('f4-ana-uno') is null
  and (public.public_instructor('f4-ana-dos') ->> 'tagline') = 'Fisióloga y docente',
  'P4. Autorizar no pasó a la página la dirección y la línea nuevas');
reset role;

-- ===================================================================== P5. La foto en dos pasos
-- Sin perfil no hay dónde subir
select pg_temp.as_user('s1');
select pg_temp.expect(pg_temp.state($q$select public.begin_my_instructor_photo()$q$) = '42501', 'P5. Un alumno empezó una foto');
reset role;
-- Un instructor sin perfil
update public.user_roles set role = 'instructor' where user_id = pg_temp.id('s1');
select pg_temp.as_user('s1');
select pg_temp.expect(
  pg_temp.hint($q$select public.begin_my_instructor_photo()$q$) = 'no_profile'
  and pg_temp.hint($q$select public.set_my_instructor_photo(true)$q$) = 'no_profile'
  and (select public.instructor_photo_target()) is null,
  'P5. Sin perfil no dio no_profile, o ya había ruta para subir');
reset role;
update public.user_roles set role = 'student' where user_id = pg_temp.id('s1');

-- Marcar la foto sin que esté subida no se puede
select pg_temp.as_user('ins');
select pg_temp.expect(pg_temp.hint($q$select public.set_my_instructor_photo(true)$q$) = 'photo_missing',
  'P5. Marcar una foto que no se subió no dio photo_missing');
reset role;
-- Empezar da la ruta nueva, con una carpeta que no es el id de la cuenta, y no toca nada más
select pg_temp.as_user('ins');
select set_config('f4.key0', (select photo_target from public.my_instructor_profile()), true);
select set_config('f4.target', public.begin_my_instructor_photo(), true);
reset role;
select pg_temp.expect(
  current_setting('f4.target') ~ '^[0-9a-f-]{36}/photo\.jpg$'
  and current_setting('f4.target') <> current_setting('f4.key0')
  and current_setting('f4.target') not like pg_temp.id('ins')::text || '%'
  and (select published and photo_path is null and photo_key::text || '/photo.jpg' = current_setting('f4.target')
       from public.instructor_profiles where user_id = pg_temp.id('ins')),
  'P5. Empezar la foto no giró la carpeta, usó el id de la cuenta o despublicó el perfil');
-- Las políticas de Storage. Solo la ruta propia, desde su sesión
select pg_temp.as_anon();
select pg_temp.expect(
  pg_temp.state(format($q$insert into storage.objects (bucket_id, name) values ('instructor-photos', %L)$q$, current_setting('f4.target'))) = '42501',
  'P5. anon pudo subir una foto');
reset role;
select pg_temp.as_user('in2');
select pg_temp.expect(
  pg_temp.state(format($q$insert into storage.objects (bucket_id, name) values ('instructor-photos', %L)$q$, current_setting('f4.target'))) = '42501',
  'P5. Otro instructor pudo subir a la carpeta ajena');
reset role;
select pg_temp.as_user('ins');
select pg_temp.expect(
  pg_temp.state(format($q$insert into storage.objects (bucket_id, name) values ('instructor-photos', %L)$q$, pg_temp.id('ins')::text || '/photo.jpg')) = '42501'
  and pg_temp.state(format($q$insert into storage.objects (bucket_id, name) values ('instructor-photos', %L)$q$, split_part(current_setting('f4.target'), '/', 1) || '/otra.jpg')) = '42501'
  and pg_temp.state(format($q$insert into storage.objects (bucket_id, name) values ('avatars', %L)$q$, current_setting('f4.target'))) = '42501',
  'P5. Un instructor pudo subir fuera de su ruta o a otro bucket');
select pg_temp.expect(
  pg_temp.state(format($q$insert into storage.objects (bucket_id, name) values ('instructor-photos', %L)$q$, current_setting('f4.target'))) = 'ok',
  'P5. El instructor no pudo subir a su propia ruta');
reset role;
select pg_temp.expect(
  (select count(*) = 1 from storage.objects where bucket_id = 'instructor-photos' and name = current_setting('f4.target')),
  'P5. La foto no quedó en el bucket');
-- Ahora sí se puede marcar. La foto queda en revisión y la página todavía no la trae
select pg_temp.as_user('ins');
select pg_temp.expect((select public.set_my_instructor_photo(true)) = false, 'P5. Marcar la foto no contestó que espera revisión');
reset role;
select pg_temp.expect(
  (select photo_path = current_setting('f4.target') and photo_state = 'review' and published
   from public.instructor_profiles where user_id = pg_temp.id('ins')),
  'P5. La foto marcada no quedó como la ruta, en revisión y con el perfil publicado');
select pg_temp.as_anon();
select pg_temp.expect((public.public_instructor('f4-ana-dos') -> 'photo_path') = 'null'::jsonb,
  'P5. La página trajo una foto sin autorizar');
reset role;
-- Autorizada, la lectura pública da la ruta de la foto
select pg_temp.as_user('adm');
select pg_temp.expect((select public.admin_review_instructor_part(pg_temp.id('ins'), 'photo', 'approved')) = true,
  'P5. El admin no pudo autorizar la foto');
reset role;
select pg_temp.as_anon();
select pg_temp.expect(
  (select photo_path = current_setting('f4.target') from public.public_instructors() where slug = 'f4-ana-dos')
  and (select public.public_instructor('f4-ana-dos') ->> 'photo_path') = current_setting('f4.target'),
  'P5. La lectura pública no dio la ruta de la foto');
reset role;
-- Con la foto ya marcada la ruta deja de ser escribible. Si no, el instructor cambiaría su foto pública sin revisión
select pg_temp.as_user('ins');
select pg_temp.expect((select public.instructor_photo_target()) is null,
  'P5. La ruta de una foto ya marcada sigue abierta para escribir');
reset role;
-- Quitar la foto no manda a revisión
select pg_temp.as_user('ins');
select pg_temp.expect((select public.set_my_instructor_photo(false)) = true, 'P5. Quitar la foto sacó el perfil de la publicación');
reset role;
select pg_temp.expect(
  (select photo_path is null and published from public.instructor_profiles where user_id = pg_temp.id('ins')),
  'P5. Quitar la foto no dejó el perfil publicado y sin foto');
-- Cambiar la foto otra vez gira la carpeta, y la ruta vieja ya no se puede escribir
select pg_temp.as_user('ins');
select set_config('f4.target2', public.begin_my_instructor_photo(), true);
reset role;
select pg_temp.expect(
  current_setting('f4.target2') <> current_setting('f4.target')
  and (select published from public.instructor_profiles where user_id = pg_temp.id('ins')),
  'P5. Cambiar la foto no giró la carpeta o despublicó el perfil');
select pg_temp.as_user('ins');
select pg_temp.expect(
  pg_temp.state(format($q$update storage.objects set name = name where bucket_id = 'instructor-photos' and name = %L$q$, current_setting('f4.target'))) = 'ok'
  and (select count(*) = 0 from storage.objects where bucket_id = 'instructor-photos' and name = current_setting('f4.target')),
  'P5. La ruta vieja siguió visible o editable para su dueño');
reset role;
select pg_temp.expect(
  (select count(*) = 1 from storage.objects where bucket_id = 'instructor-photos' and name = current_setting('f4.target')),
  'P5. La ruta vieja perdió su objeto');

-- ===================================================================== P6. El admin
select pg_temp.as_user('ins');
select pg_temp.expect(
  pg_temp.state($q$select * from public.admin_list_instructor_profiles()$q$) = '42501'
  and pg_temp.state(format($q$select public.admin_publish_instructor_profile(%L, true)$q$, pg_temp.id('in2'))) = '42501',
  'P6. Un instructor pudo listar o publicar perfiles');
reset role;
select pg_temp.as_user('s1');
select pg_temp.expect(
  pg_temp.state($q$select * from public.admin_list_instructor_profiles()$q$) = '42501'
  and pg_temp.state(format($q$select public.admin_publish_instructor_profile(%L, true)$q$, pg_temp.id('in2'))) = '42501',
  'P6. Un alumno pudo listar o publicar perfiles');
reset role;
select pg_temp.as_anon();
select pg_temp.expect(
  pg_temp.state($q$select * from public.admin_list_instructor_profiles()$q$) = '42501'
  and pg_temp.state(format($q$select public.admin_publish_instructor_profile(%L, true)$q$, pg_temp.id('in2'))) = '42501',
  'P6. anon pudo listar o publicar perfiles');
reset role;
select pg_temp.expect(
  (select count(*) = 0 from public.instructor_profiles where user_id = pg_temp.id('in2') and published),
  'P6. Un intento sin permiso publicó un perfil');

select pg_temp.as_user('adm');
-- La lista trae los dos, el que espera revisión (in2) primero
select pg_temp.expect(
  (select count(*) = 2 from public.admin_list_instructor_profiles() where slug in ('f4-beto-dos', 'f4-ana-dos'))
  and (select user_id = pg_temp.id('in2') from public.admin_list_instructor_profiles() limit 1),
  'P6. La lista del admin no trae los dos perfiles, con el que espera revisión primero');
select pg_temp.expect(
  pg_temp.hint(format($q$select public.admin_publish_instructor_profile(%L, true)$q$, pg_temp.id('ZZ'))) = 'no_profile',
  'P6. Publicar un perfil que no existe no dio no_profile');
-- Publicar dos veces: la segunda no cambia nada
select pg_temp.expect((select public.admin_publish_instructor_profile(pg_temp.id('in2'), true)) = true, 'P6. No se publicó el perfil de in2');
reset role;
select pg_temp.as_user('adm');
select pg_temp.expect((select public.admin_publish_instructor_profile(pg_temp.id('in2'), true)) = false,
  'P6. Publicar un perfil ya publicado contestó que cambió');
reset role;
select pg_temp.expect(
  (select count(*) = 1 from public.admin_course_actions
     where action = 'instructor_profile_published' and target_user = pg_temp.id('in2') and target_id = pg_temp.id('in2')::text
       and actor_id = pg_temp.id('adm') and detail = jsonb_build_object('slug', 'f4-beto-dos'))
  and (select published and published_at is not null from public.instructor_profiles where user_id = pg_temp.id('in2')),
  'P6. Publicar no dejó exactamente un renglón en la bitácora, o el perfil no quedó publicado');
-- Despublicar
select pg_temp.as_user('adm');
select pg_temp.expect((select public.admin_publish_instructor_profile(pg_temp.id('in2'), false)) = true, 'P6. No se despublicó el perfil de in2');
reset role;
select pg_temp.as_user('adm');
select pg_temp.expect((select public.admin_publish_instructor_profile(pg_temp.id('in2'), false)) = false,
  'P6. Despublicar un perfil ya sin publicar contestó que cambió');
reset role;
select pg_temp.expect(
  (select count(*) = 1 from public.admin_course_actions
     where action = 'instructor_profile_unpublished' and target_user = pg_temp.id('in2'))
  and (select not published and published_at is null from public.instructor_profiles where user_id = pg_temp.id('in2')),
  'P6. Despublicar no dejó exactamente un renglón en la bitácora, o el perfil sigue publicado');
select pg_temp.as_anon();
select pg_temp.expect((select public.public_instructor('f4-beto-dos')) is null, 'P6. Un perfil despublicado siguió visible');
reset role;
-- No se publica el perfil de una cuenta que ya no es instructor
insert into public.instructor_profiles (user_id, slug, display_name) values (pg_temp.id('s1'), 'f4-alumno-uno', 'F4 Alumno Uno');
select pg_temp.as_user('adm');
select pg_temp.expect(
  pg_temp.hint(format($q$select public.admin_publish_instructor_profile(%L, true)$q$, pg_temp.id('s1'))) = 'not_instructor',
  'P6. Se pudo publicar el perfil de un alumno');
reset role;
select pg_temp.expect((select not published from public.instructor_profiles where user_id = pg_temp.id('s1')),
  'P6. El perfil de un alumno quedó publicado');
-- La bitácora del admin no se puede editar (es de D2), y el instructor no la ve
select pg_temp.as_user('ins');
select pg_temp.expect((select count(*) = 0 from public.admin_course_actions), 'P6. Un instructor leyó la bitácora del admin');
reset role;

-- ===================================================================== P7. El instructor de la ficha de un curso
select pg_temp.as_anon();
select pg_temp.expect(
  (select count(*) = 1 from public.public_subject_instructor(pg_temp.id('SA')))
  and (select slug = 'f4-ana-dos' and display_name = 'F4 Ana Uno' from public.public_subject_instructor(pg_temp.id('SA')))
  -- La materia en borrador no da instructor. La materia de un instructor sin publicar tampoco. Una que no existe, nada
  and (select count(*) = 0 from public.public_subject_instructor(pg_temp.id('SD')))
  and (select count(*) = 0 from public.public_subject_instructor(pg_temp.id('SB')))
  and (select count(*) = 0 from public.public_subject_instructor(pg_temp.id('ZZ')))
  and (select count(*) = 0 from public.public_subject_instructor(null)),
  'P7. El instructor de la ficha no es el esperado');
reset role;

rollback;

\echo 'TODAS LAS PRUEBAS DE PERFILES DE INSTRUCTORES PASARON'
