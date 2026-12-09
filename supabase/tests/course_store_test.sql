-- Pruebas de Tienda y Mis cursos de C2 (migración 20261216000001_course_store.sql). Corre sobre la misma base
-- que las demás, con usuarios y catálogo propios (prefijo c2). Prueba por rol
--   S1  permisos de las tres funciones y del bucket
--   S2  lesson_materials. Sin sesión, sin acceso, con acceso, instructor, admin y dispositivo
--   S3  can_read_lesson_file. Las mismas reglas, ruta por ruta
--   S4  la política de lectura de storage.objects y que nadie escribe en el bucket
--   S5  my_course_lessons. Por materia, bloque, clase y todos los cursos, fin más lejano y lo visto
-- Cada bloque falla con un error si algo no cumple
\set ON_ERROR_STOP on

create or replace function pg_temp.id(k text) returns uuid language plpgsql immutable as $$
declare
  v text := '{
    "adm": "c2000000-0000-0000-0000-0000000000a1",
    "in1": "c2000000-0000-0000-0000-0000000000b1", "in2": "c2000000-0000-0000-0000-0000000000b2",
    "u1": "c2000000-0000-0000-0000-0000000000c1", "u2": "c2000000-0000-0000-0000-0000000000c2",
    "u3": "c2000000-0000-0000-0000-0000000000c3", "u4": "c2000000-0000-0000-0000-0000000000c4",
    "u5": "c2000000-0000-0000-0000-0000000000c5", "u6": "c2000000-0000-0000-0000-0000000000c6",
    "u7": "c2000000-0000-0000-0000-0000000000c7", "u8": "c2000000-0000-0000-0000-0000000000c8",
    "u9": "c2000000-0000-0000-0000-0000000000c9", "u10": "c2000000-0000-0000-0000-0000000000ca",
    "u11": "c2000000-0000-0000-0000-0000000000cb",
    "S1": "c2100000-0000-0000-0000-000000000001", "S2": "c2100000-0000-0000-0000-000000000002",
    "S3": "c2100000-0000-0000-0000-000000000003",
    "B1": "c2200000-0000-0000-0000-000000000001", "B2": "c2200000-0000-0000-0000-000000000002",
    "B3": "c2200000-0000-0000-0000-000000000003", "B4": "c2200000-0000-0000-0000-000000000004",
    "B5": "c2200000-0000-0000-0000-000000000005",
    "L1": "c2300000-0000-0000-0000-000000000001", "L2": "c2300000-0000-0000-0000-000000000002",
    "L3": "c2300000-0000-0000-0000-000000000003", "L4": "c2300000-0000-0000-0000-000000000004",
    "L5": "c2300000-0000-0000-0000-000000000005", "L6": "c2300000-0000-0000-0000-000000000006",
    "L7": "c2300000-0000-0000-0000-000000000007", "L8": "c2300000-0000-0000-0000-000000000008",
    "L9": "c2300000-0000-0000-0000-000000000009"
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

-- Rol authenticated sin sesión de usuario, como un token sin sub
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

-- Las rutas de los materiales de una clase en el orden en que salen
create or replace function pg_temp.paths(r jsonb) returns text[] language sql as $$
  select coalesce(array_agg(i.v ->> 'path' order by i.n), array[]::text[])
  from jsonb_array_elements(coalesce(r -> 'items', '[]'::jsonb)) with ordinality as i(v, n)
$$;

-- Los objetos del bucket, como los dejaría la carga de contenido (llave de servicio). Se llama como dueño
create or replace function pg_temp.seed_objects() returns void language sql as $$
  insert into storage.objects (bucket_id, name) values
    ('lesson-files', 'c2/l1/apuntes.pdf'),
    ('lesson-files', 'c2/l1/esquema.png'),
    ('lesson-files', 'c2/l4/borrador.pdf'),
    ('lesson-files', 'c2/l7/b.pdf'),
    ('lesson-files', 'c2/huerfano.pdf');
$$;

-- ===================================================================== Preparación, como dueño de la base
insert into auth.users (id, email, raw_user_meta_data) values
  (pg_temp.id('adm'), 'c2-admin@x.mx', '{"alias":"C2 Admin"}'),
  (pg_temp.id('in1'), 'c2-instructor1@x.mx', '{"alias":"C2 Instructor 1"}'),
  (pg_temp.id('in2'), 'c2-instructor2@x.mx', '{"alias":"C2 Instructor 2"}'),
  (pg_temp.id('u1'), 'c2-sin-acceso@x.mx', '{"alias":"C2 Sin acceso"}'),
  (pg_temp.id('u2'), 'c2-materia@x.mx', '{"alias":"C2 Materia"}'),
  (pg_temp.id('u3'), 'c2-otra-materia@x.mx', '{"alias":"C2 Otra materia"}'),
  (pg_temp.id('u4'), 'c2-vencido@x.mx', '{"alias":"C2 Vencido"}'),
  (pg_temp.id('u5'), 'c2-revocado@x.mx', '{"alias":"C2 Revocado"}'),
  (pg_temp.id('u6'), 'c2-bloque@x.mx', '{"alias":"C2 Bloque"}'),
  (pg_temp.id('u7'), 'c2-clases@x.mx', '{"alias":"C2 Clases"}'),
  (pg_temp.id('u8'), 'c2-dos-a@x.mx', '{"alias":"C2 Dos A"}'),
  (pg_temp.id('u9'), 'c2-todos@x.mx', '{"alias":"C2 Todos"}'),
  (pg_temp.id('u10'), 'c2-dispositivo@x.mx', '{"alias":"C2 Dispositivo"}'),
  (pg_temp.id('u11'), 'c2-dos-b@x.mx', '{"alias":"C2 Dos B"}');
update public.user_roles set role = 'admin' where user_id = pg_temp.id('adm');
update public.user_roles set role = 'instructor' where user_id in (pg_temp.id('in1'), pg_temp.id('in2'));

-- S1 de in1 con dos bloques publicados y uno en borrador. S2 de in2. S3 en borrador con un bloque y una clase
-- publicados, para probar que la cadena en borrador no abre nada
insert into public.subjects (id, slug, title, instructor_id, status, position) values
  (pg_temp.id('S1'), 'c2-anatomia', 'C2 Anatomía', pg_temp.id('in1'), 'published', 1),
  (pg_temp.id('S2'), 'c2-bioquimica', 'C2 Bioquímica', pg_temp.id('in2'), 'published', 2),
  (pg_temp.id('S3'), 'c2-borrador', 'C2 Materia en borrador', pg_temp.id('in1'), 'draft', 3);
insert into public.blocks (id, subject_id, slug, title, status, position) values
  (pg_temp.id('B1'), pg_temp.id('S1'), 'torax', 'Tórax', 'published', 1),
  (pg_temp.id('B2'), pg_temp.id('S1'), 'abdomen', 'Abdomen', 'published', 2),
  (pg_temp.id('B5'), pg_temp.id('S1'), 'bloque-borrador', 'Bloque en borrador', 'draft', 3),
  (pg_temp.id('B3'), pg_temp.id('S2'), 'lipidos', 'Lípidos', 'published', 1),
  (pg_temp.id('B4'), pg_temp.id('S3'), 'bloque-publicado', 'Bloque publicado de materia en borrador', 'published', 1);
insert into public.lessons (id, block_id, title, status, position, is_free_sample, duration_seconds) values
  (pg_temp.id('L1'), pg_temp.id('B1'), 'Mediastino', 'published', 1, false, 1000),
  (pg_temp.id('L2'), pg_temp.id('B1'), 'Faringe', 'published', 2, false, 900),
  (pg_temp.id('L3'), pg_temp.id('B1'), 'Clase escondida', 'hidden', 3, false, 300),
  (pg_temp.id('L4'), pg_temp.id('B1'), 'Clase en borrador', 'draft', 4, false, 300),
  (pg_temp.id('L5'), pg_temp.id('B1'), 'Muestra gratis', 'published', 5, true, 300),
  (pg_temp.id('L6'), pg_temp.id('B2'), 'Clase del abdomen', 'published', 1, false, 600),
  (pg_temp.id('L7'), pg_temp.id('B3'), 'Beta oxidación', 'published', 1, false, 1500),
  (pg_temp.id('L8'), pg_temp.id('B4'), 'Clase de cadena en borrador', 'published', 1, false, 300),
  (pg_temp.id('L9'), pg_temp.id('B5'), 'Clase de bloque en borrador', 'published', 1, false, 300);
-- L1 con dos partes de video en Bunny (600 y 400) y materiales. L2 y L6 sin video
insert into public.lesson_assets (lesson_id, kind, part, title, duration_seconds, bunny_video_id, storage_path) values
  (pg_temp.id('L1'), 'video', 1, 'Parte uno', 600, 'c2c2c2c2-0000-4000-8000-000000000001', null),
  (pg_temp.id('L1'), 'video', 2, 'Parte dos', 400, 'c2c2c2c2-0000-4000-8000-000000000002', null),
  (pg_temp.id('L1'), 'pdf', 1, 'Apuntes', null, null, 'c2/l1/apuntes.pdf'),
  (pg_temp.id('L1'), 'image', 1, 'Esquema', null, null, 'c2/l1/esquema.png'),
  (pg_temp.id('L1'), 'pdf', 2, 'Resumen', null, null, 'c2/l1/resumen.pdf'),
  (pg_temp.id('L4'), 'pdf', 1, 'Borrador', null, null, 'c2/l4/borrador.pdf'),
  (pg_temp.id('L5'), 'pdf', 1, 'Muestra', null, null, 'c2/l5/muestra.pdf'),
  (pg_temp.id('L6'), 'pdf', 1, 'Abdomen', null, null, 'c2/l6/a.pdf'),
  (pg_temp.id('L7'), 'pdf', 1, 'Lípidos', null, null, 'c2/l7/b.pdf'),
  (pg_temp.id('L8'), 'pdf', 1, 'Cadena en borrador', null, null, 'c2/l8/x.pdf');

-- Fechas fijas para comparar el fin de cada acceso. Empiezan en 2026 y duran menos de cinco años
-- u2 materia 1. u3 materia 2. u4 vencido. u5 revocado. u6 bloque 2. u7 clases 2 y 3 y la de borrador 4.
-- u8 clase 1 hasta A y materia 1 hasta B. u11 clase 1 hasta B y materia 1 hasta A. u9 todos los cursos.
-- u10 materia 1 con un dispositivo registrado
select public.grant_access(pg_temp.id('u2'), 'subject', pg_temp.id('S1'), '2026-01-01 00:00:00+00', '2030-06-01 00:00:00+00', 'migration');
select public.grant_access(pg_temp.id('u3'), 'subject', pg_temp.id('S2'), '2026-01-01 00:00:00+00', '2030-06-01 00:00:00+00', 'migration');
select public.grant_access(pg_temp.id('u4'), 'subject', pg_temp.id('S1'), now() - interval '400 days',
  now() - interval '35 days', 'migration');
select public.revoke_access(
  public.grant_access(pg_temp.id('u5'), 'subject', pg_temp.id('S1'), '2026-01-01 00:00:00+00', '2030-06-01 00:00:00+00', 'migration'),
  'admin', null);
select public.grant_access(pg_temp.id('u6'), 'block', pg_temp.id('B2'), '2026-01-01 00:00:00+00', '2030-06-01 00:00:00+00', 'migration');
select public.grant_access(pg_temp.id('u7'), 'lesson', pg_temp.id('L2'), '2026-01-01 00:00:00+00', '2030-06-01 00:00:00+00', 'migration');
select public.grant_access(pg_temp.id('u7'), 'lesson', pg_temp.id('L3'), '2026-01-01 00:00:00+00', '2030-06-01 00:00:00+00', 'migration');
select public.grant_access(pg_temp.id('u7'), 'lesson', pg_temp.id('L4'), '2026-01-01 00:00:00+00', '2030-06-01 00:00:00+00', 'migration');
select public.grant_access(pg_temp.id('u8'), 'lesson', pg_temp.id('L1'), '2026-01-01 00:00:00+00', '2030-06-01 00:00:00+00', 'migration');
select public.grant_access(pg_temp.id('u8'), 'subject', pg_temp.id('S1'), '2026-01-01 00:00:00+00', '2030-12-01 00:00:00+00', 'migration');
select public.grant_access(pg_temp.id('u11'), 'lesson', pg_temp.id('L1'), '2026-01-01 00:00:00+00', '2030-12-01 00:00:00+00', 'migration');
select public.grant_access(pg_temp.id('u11'), 'subject', pg_temp.id('S1'), '2026-01-01 00:00:00+00', '2030-06-01 00:00:00+00', 'migration');
select public.grant_access(pg_temp.id('u9'), 'all_courses', null, '2026-01-01 00:00:00+00', '2030-06-01 00:00:00+00', 'migration');
select public.grant_access(pg_temp.id('u10'), 'subject', pg_temp.id('S1'), '2026-01-01 00:00:00+00', '2030-06-01 00:00:00+00', 'migration');
-- La sesión registrada de u10 es ses-real. Una sesión distinta no es el dispositivo activo
insert into public.device_sessions (user_id, device_id, label, session_id)
  values (pg_temp.id('u10'), 'c2-dev', 'Chrome en Windows', 'ses-real');

-- Lo visto por u2. L1 son 300 de la parte 1 y 200 de la parte 2 (500 de 1000). L2 no tiene video
insert into public.lesson_progress (user_id, lesson_id, part, duration_seconds, max_position_seconds, watched_seconds)
  values
  (pg_temp.id('u2'), pg_temp.id('L1'), 1, 600, 300, 300),
  (pg_temp.id('u2'), pg_temp.id('L1'), 2, 400, 200, 200),
  (pg_temp.id('u2'), pg_temp.id('L2'), 1, 0, 100, 100);

-- ===================================================================== S1. Permisos
select pg_temp.expect(
  not has_function_privilege('anon', 'public.can_read_lesson_file(text)', 'execute')
  and not has_function_privilege('anon', 'public.lesson_materials(uuid)', 'execute')
  and not has_function_privilege('anon', 'public.my_course_lessons()', 'execute')
  and has_function_privilege('authenticated', 'public.can_read_lesson_file(text)', 'execute')
  and has_function_privilege('authenticated', 'public.lesson_materials(uuid)', 'execute')
  and has_function_privilege('authenticated', 'public.my_course_lessons()', 'execute')
  and not has_function_privilege('service_role', 'public.can_read_lesson_file(text)', 'execute')
  and not has_function_privilege('service_role', 'public.lesson_materials(uuid)', 'execute')
  and not has_function_privilege('service_role', 'public.my_course_lessons()', 'execute'),
  'S1. Las tres funciones solo deben ejecutarlas las sesiones iniciadas');
do $$
declare
  r record;
  n integer := 0;
begin
  for r in
    select p.oid::regprocedure::text as f, p.proacl, p.prosecdef,
      exists (select 1 from unnest(p.proconfig) c where c like 'search_path=%') as pinned
    from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
    where ns.nspname = 'public' and p.proname in ('can_read_lesson_file', 'lesson_materials', 'my_course_lessons')
  loop
    n := n + 1;
    if r.proacl is null or exists (select 1 from aclexplode(r.proacl) a where a.grantee = 0) then
      raise exception 'FALLA S1. public puede ejecutar %', r.f;
    end if;
    if not r.prosecdef or not r.pinned then
      raise exception 'FALLA S1. % no es security definer con search_path fijo', r.f;
    end if;
  end loop;
  if n <> 3 then raise exception 'FALLA S1. Se esperaban 3 funciones y hay %', n; end if;
end $$;
-- El bucket es privado, de 50 MB y solo con PDF e imágenes
select pg_temp.expect(
  (select not public and file_size_limit = 52428800
    and allowed_mime_types = array['application/pdf', 'image/png', 'image/jpeg', 'image/webp']
   from storage.buckets where id = 'lesson-files'),
  'S1. El bucket lesson-files no es privado de 50 MB con PDF e imágenes');
-- Solo hay una política del bucket y es de lectura para authenticated
select pg_temp.expect(
  (select array_agg(policyname::text || ':' || cmd || ':' || roles::text order by policyname) from pg_policies
    where schemaname = 'storage' and tablename = 'objects'
      and (coalesce(qual, '') || coalesce(with_check, '')) like '%lesson-files%')
  = array['lesson_files_select:SELECT:{authenticated}'],
  'S1. Las políticas de lesson-files no son solo de lectura para authenticated');

-- Sin sesión. anon no llega al cuerpo. authenticated sin usuario lanza o da falso
begin;
select pg_temp.as_anon();
select pg_temp.expect(
  pg_temp.state($q$select public.lesson_materials(pg_temp.id('L1'))$q$) = '42501'
  and pg_temp.state($q$select public.can_read_lesson_file('c2/l1/apuntes.pdf')$q$) = '42501'
  and pg_temp.state($q$select * from public.my_course_lessons()$q$) = '42501',
  'S1. anon pudo ejecutar una de las funciones');
select pg_temp.expect((select count(*) from storage.objects where bucket_id = 'lesson-files') = 0,
  'S1. anon vio objetos del bucket');
rollback;
begin;
select pg_temp.as_no_session();
select pg_temp.expect(
  pg_temp.state($q$select public.lesson_materials(pg_temp.id('L1'))$q$) = '42501',
  'S1. Sin sesión, lesson_materials debía lanzar 42501');
select pg_temp.expect(
  pg_temp.state($q$select * from public.my_course_lessons()$q$) = '28000',
  'S1. Sin sesión, my_course_lessons debía lanzar 28000');
select pg_temp.expect(public.can_read_lesson_file('c2/l1/apuntes.pdf') = false,
  'S1. Sin sesión no se puede leer ningún archivo');
rollback;

-- ===================================================================== S2. lesson_materials
-- Alumno con acceso por la materia. Recibe sus materiales en orden de parte y tipo, sin videos
begin;
select pg_temp.as_user('u2');
select pg_temp.expect(
  (public.lesson_materials(pg_temp.id('L1')) ->> 'ok') = 'true'
  and pg_temp.paths(public.lesson_materials(pg_temp.id('L1')))
    = array['c2/l1/esquema.png', 'c2/l1/apuntes.pdf', 'c2/l1/resumen.pdf'],
  'S2. Con acceso se debían recibir las rutas en orden de parte y tipo');
select pg_temp.expect(
  (select array_agg(t.i ->> 'kind' order by t.n)
    from jsonb_array_elements(public.lesson_materials(pg_temp.id('L1')) -> 'items') with ordinality as t(i, n))
    = array['image', 'pdf', 'pdf']
  and (select array_agg(k order by k) from jsonb_object_keys(public.lesson_materials(pg_temp.id('L1')) -> 'items' -> 0) k)
    = array['id', 'kind', 'part', 'path', 'title'],
  'S2. Los items no traen los campos esperados o traen un video');
select pg_temp.expect(
  (public.lesson_materials(pg_temp.id('L1')) -> 'items' -> 1 ->> 'title') = 'Apuntes'
  and (public.lesson_materials(pg_temp.id('L1')) -> 'items' -> 2 ->> 'part') = '2',
  'S2. Los items deben traer título y parte');
select pg_temp.expect(
  public.lesson_materials(pg_temp.id('L2')) = '{"ok": true, "items": []}'::jsonb,
  'S2. Una clase sin materiales debe responder una lista vacía');
-- Una clase en borrador no se abre a un alumno
select pg_temp.expect(
  public.lesson_materials(pg_temp.id('L4')) = '{"ok": false, "reason": "no_access"}'::jsonb
  and public.lesson_materials(pg_temp.id('L8')) = '{"ok": false, "reason": "no_access"}'::jsonb
  and public.lesson_materials(pg_temp.id('L9')) = '{"ok": false, "reason": "no_access"}'::jsonb,
  'S2. Una clase con la cadena en borrador no debía abrirse');
-- Acceso a otra materia no abre esta
select pg_temp.expect(
  public.lesson_materials(pg_temp.id('L7')) = '{"ok": false, "reason": "no_access"}'::jsonb,
  'S2. El acceso a una materia no debía abrir otra');
rollback;

-- Sin acceso, vencido, revocado, clase inexistente y nula. Solo la razón, ninguna ruta
begin;
select pg_temp.as_user('u1');
select pg_temp.expect(
  public.lesson_materials(pg_temp.id('L1')) = '{"ok": false, "reason": "no_access"}'::jsonb
  and public.lesson_materials(pg_temp.id('L1'))::text !~ '(c2/|\.pdf|\.png|path|items)',
  'S2. Un alumno sin acceso debe recibir solo no_access');
select pg_temp.expect(
  public.lesson_materials('c2300000-0000-0000-0000-0000000000ee') = '{"ok": false, "reason": "no_access"}'::jsonb
  and public.lesson_materials(null) = '{"ok": false, "reason": "no_access"}'::jsonb,
  'S2. Una clase que no existe o nula debe responder igual que una sin acceso');
-- La clase de muestra gratis publicada sí, con sesión, porque así lo define has_access
select pg_temp.expect(
  (public.lesson_materials(pg_temp.id('L5')) ->> 'ok') = 'true'
  and pg_temp.paths(public.lesson_materials(pg_temp.id('L5'))) = array['c2/l5/muestra.pdf'],
  'S2. La clase de muestra gratis debía abrirse a cualquiera con sesión');
rollback;
begin;
select pg_temp.as_user('u4');
select pg_temp.expect(
  public.lesson_materials(pg_temp.id('L1')) = '{"ok": false, "reason": "no_access"}'::jsonb,
  'S2. Un acceso vencido no debía abrir los materiales');
rollback;
begin;
select pg_temp.as_user('u5');
select pg_temp.expect(
  public.lesson_materials(pg_temp.id('L1')) = '{"ok": false, "reason": "no_access"}'::jsonb,
  'S2. Un acceso revocado no debía abrir los materiales');
rollback;

-- Acceso por bloque, por clase y por todos los cursos
begin;
select pg_temp.as_user('u6');
select pg_temp.expect(
  pg_temp.paths(public.lesson_materials(pg_temp.id('L6'))) = array['c2/l6/a.pdf']
  and public.lesson_materials(pg_temp.id('L1')) = '{"ok": false, "reason": "no_access"}'::jsonb,
  'S2. El acceso por bloque debía abrir solo ese bloque');
select pg_temp.as_user('u7');
select pg_temp.expect(
  (public.lesson_materials(pg_temp.id('L2')) ->> 'ok') = 'true'
  and public.lesson_materials(pg_temp.id('L1')) = '{"ok": false, "reason": "no_access"}'::jsonb
  -- Un acceso a una clase en borrador no la abre
  and public.lesson_materials(pg_temp.id('L4')) = '{"ok": false, "reason": "no_access"}'::jsonb,
  'S2. El acceso por clase debía abrir solo esa clase');
rollback;
begin;
select pg_temp.as_user('u9');
select pg_temp.expect(
  pg_temp.paths(public.lesson_materials(pg_temp.id('L7'))) = array['c2/l7/b.pdf']
  and (public.lesson_materials(pg_temp.id('L1')) ->> 'ok') = 'true'
  and public.lesson_materials(pg_temp.id('L8')) = '{"ok": false, "reason": "no_access"}'::jsonb,
  'S2. Todos los cursos debía abrir lo no borrador y nada de una cadena en borrador');
rollback;

-- Dispositivo. Una sesión que no es la activa recibe device. La activa recibe sus materiales
begin;
select pg_temp.as_user('u10', 'ses-otra');
select pg_temp.expect(
  public.lesson_materials(pg_temp.id('L1')) = '{"ok": false, "reason": "device"}'::jsonb,
  'S2. Un dispositivo que no es el activo debía recibir device');
select pg_temp.as_user('u10', 'ses-real');
select pg_temp.expect(
  (public.lesson_materials(pg_temp.id('L1')) ->> 'ok') = 'true',
  'S2. El dispositivo activo debía recibir sus materiales');
rollback;

-- Quien administra la clase. El instructor dueño la ve también en borrador, el de otra materia no
begin;
select pg_temp.as_user('in1');
select pg_temp.expect(
  pg_temp.paths(public.lesson_materials(pg_temp.id('L4'))) = array['c2/l4/borrador.pdf']
  and (public.lesson_materials(pg_temp.id('L1')) ->> 'ok') = 'true'
  and pg_temp.paths(public.lesson_materials(pg_temp.id('L8'))) = array['c2/l8/x.pdf'],
  'S2. El instructor dueño debía ver los materiales de sus clases, también en borrador');
select pg_temp.expect(
  public.lesson_materials(pg_temp.id('L7')) = '{"ok": false, "reason": "no_access"}'::jsonb,
  'S2. El instructor de otra materia no debía ver una clase ajena');
select pg_temp.as_user('in2');
select pg_temp.expect(
  public.lesson_materials(pg_temp.id('L1')) = '{"ok": false, "reason": "no_access"}'::jsonb
  and (public.lesson_materials(pg_temp.id('L7')) ->> 'ok') = 'true',
  'S2. El otro instructor solo debía ver lo suyo');
rollback;
begin;
select pg_temp.as_user('adm');
select pg_temp.expect(
  pg_temp.paths(public.lesson_materials(pg_temp.id('L8'))) = array['c2/l8/x.pdf']
  and pg_temp.paths(public.lesson_materials(pg_temp.id('L4'))) = array['c2/l4/borrador.pdf'],
  'S2. El admin debía ver los materiales de cualquier clase');
rollback;

-- ===================================================================== S3. can_read_lesson_file
begin;
select pg_temp.as_user('u2');
select pg_temp.expect(
  public.can_read_lesson_file('c2/l1/apuntes.pdf') and public.can_read_lesson_file('c2/l1/esquema.png')
  and public.can_read_lesson_file('c2/l1/resumen.pdf') and public.can_read_lesson_file('c2/l6/a.pdf'),
  'S3. Con acceso se debían poder leer los archivos de la materia');
select pg_temp.expect(
  not public.can_read_lesson_file('c2/l7/b.pdf')
  and not public.can_read_lesson_file('c2/l4/borrador.pdf')
  and not public.can_read_lesson_file('c2/l8/x.pdf')
  and not public.can_read_lesson_file('c2/no-existe.pdf')
  and not public.can_read_lesson_file(null)
  and not public.can_read_lesson_file(''),
  'S3. Otra materia, un borrador, una cadena en borrador o una ruta que no existe no se leen');
rollback;
begin;
select pg_temp.as_user('u1');
select pg_temp.expect(
  not public.can_read_lesson_file('c2/l1/apuntes.pdf')
  -- Muestra gratis publicada. Da true con sesión porque así lo define has_access
  and public.can_read_lesson_file('c2/l5/muestra.pdf'),
  'S3. Sin acceso no se lee, salvo la clase de muestra gratis');
rollback;
begin;
select pg_temp.as_user('u4');
select pg_temp.expect(not public.can_read_lesson_file('c2/l1/apuntes.pdf'), 'S3. Un acceso vencido no debía leer');
select pg_temp.as_user('u5');
select pg_temp.expect(not public.can_read_lesson_file('c2/l1/apuntes.pdf'), 'S3. Un acceso revocado no debía leer');
select pg_temp.as_user('u10', 'ses-otra');
select pg_temp.expect(not public.can_read_lesson_file('c2/l1/apuntes.pdf'),
  'S3. Un dispositivo que no es el activo no debía leer');
select pg_temp.as_user('u10', 'ses-real');
select pg_temp.expect(public.can_read_lesson_file('c2/l1/apuntes.pdf'), 'S3. El dispositivo activo debía leer');
select pg_temp.as_user('u7');
select pg_temp.expect(not public.can_read_lesson_file('c2/l4/borrador.pdf'),
  'S3. Un acceso a una clase en borrador no debía leer');
rollback;
begin;
select pg_temp.as_user('in1');
select pg_temp.expect(
  public.can_read_lesson_file('c2/l4/borrador.pdf') and public.can_read_lesson_file('c2/l8/x.pdf')
  and not public.can_read_lesson_file('c2/l7/b.pdf') and not public.can_read_lesson_file('c2/no-existe.pdf'),
  'S3. El instructor dueño lee lo suyo y no lo ajeno');
select pg_temp.as_user('adm');
select pg_temp.expect(
  public.can_read_lesson_file('c2/l8/x.pdf') and public.can_read_lesson_file('c2/l7/b.pdf')
  and not public.can_read_lesson_file('c2/no-existe.pdf'),
  'S3. El admin lee cualquier archivo con registro');
rollback;

-- ===================================================================== S4. Política de storage.objects
begin;
select pg_temp.seed_objects();
select pg_temp.as_user('u2');
select pg_temp.expect(
  (select array_agg(name order by name) from storage.objects where bucket_id = 'lesson-files')
    = array['c2/l1/apuntes.pdf', 'c2/l1/esquema.png'],
  'S4. El alumno con acceso debía ver solo los objetos de sus clases');
select pg_temp.expect(
  pg_temp.state($q$insert into storage.objects (bucket_id, name) values ('lesson-files', 'c2/l1/nuevo.pdf')$q$) = '42501'
  and pg_temp.state($q$insert into storage.objects (bucket_id, name) values ('lesson-files', 'c2/l7/otro.pdf')$q$) = '42501',
  'S4. Un alumno subió un archivo al bucket');
-- Cambiar no alcanza ninguna fila. Borrar falla o no alcanza ninguna
select pg_temp.expect(
  pg_temp.state($q$update storage.objects set metadata = '{"x":1}'::jsonb where bucket_id = 'lesson-files'$q$) = 'ok'
  and pg_temp.state($q$delete from storage.objects where bucket_id = 'lesson-files'$q$) in ('ok', '42501'),
  'S4. Cambiar o borrar objetos del bucket dio un error inesperado');
reset role;
select pg_temp.expect(
  (select count(*) from storage.objects where bucket_id = 'lesson-files') = 5
  and (select count(*) from storage.objects where bucket_id = 'lesson-files' and metadata is not null) = 0,
  'S4. Un alumno cambió o borró objetos del bucket');
rollback;

begin;
select pg_temp.seed_objects();
select pg_temp.as_user('u1');
select pg_temp.expect((select count(*) from storage.objects where bucket_id = 'lesson-files') = 0,
  'S4. Un alumno sin acceso vio objetos del bucket');
select pg_temp.as_user('u4');
select pg_temp.expect((select count(*) from storage.objects where bucket_id = 'lesson-files') = 0,
  'S4. Un acceso vencido vio objetos del bucket');
select pg_temp.as_user('u5');
select pg_temp.expect((select count(*) from storage.objects where bucket_id = 'lesson-files') = 0,
  'S4. Un acceso revocado vio objetos del bucket');
select pg_temp.as_user('u10', 'ses-otra');
select pg_temp.expect((select count(*) from storage.objects where bucket_id = 'lesson-files') = 0,
  'S4. Un dispositivo que no es el activo vio objetos del bucket');
select pg_temp.as_user('u10', 'ses-real');
select pg_temp.expect((select count(*) from storage.objects where bucket_id = 'lesson-files') = 2,
  'S4. El dispositivo activo debía ver sus objetos');
select pg_temp.as_user('u3');
select pg_temp.expect(
  (select array_agg(name) from storage.objects where bucket_id = 'lesson-files') = array['c2/l7/b.pdf'],
  'S4. El alumno de la otra materia debía ver solo su objeto');
rollback;

begin;
select pg_temp.seed_objects();
select pg_temp.as_user('in1');
select pg_temp.expect(
  (select array_agg(name order by name) from storage.objects where bucket_id = 'lesson-files')
    = array['c2/l1/apuntes.pdf', 'c2/l1/esquema.png', 'c2/l4/borrador.pdf'],
  'S4. El instructor dueño debía ver los objetos de sus clases y no los ajenos');
select pg_temp.expect(
  pg_temp.state($q$insert into storage.objects (bucket_id, name) values ('lesson-files', 'c2/l1/nuevo.pdf')$q$) = '42501',
  'S4. Un instructor subió un archivo con su sesión. La subida es de D1, con la llave de servicio');
select pg_temp.as_user('adm');
select pg_temp.expect(
  (select array_agg(name order by name) from storage.objects where bucket_id = 'lesson-files')
    = array['c2/l1/apuntes.pdf', 'c2/l1/esquema.png', 'c2/l4/borrador.pdf', 'c2/l7/b.pdf'],
  'S4. El admin debía ver todo objeto con registro y no el huérfano');
select pg_temp.expect(
  pg_temp.state($q$insert into storage.objects (bucket_id, name) values ('lesson-files', 'c2/l1/nuevo.pdf')$q$) = '42501',
  'S4. El admin subió un archivo con su sesión');
rollback;

-- ===================================================================== S5. my_course_lessons
-- Por la materia. Todas sus clases no borrador, con una escondida, sin la de borrador ni las del bloque en borrador
begin;
select pg_temp.as_user('u2');
create temp table s5a as select row_number() over () as n, * from public.my_course_lessons();
select pg_temp.expect(
  (select array_agg(lesson_title order by n) from s5a)
    = array['Mediastino', 'Faringe', 'Clase escondida', 'Muestra gratis', 'Clase del abdomen'],
  'S5. El acceso por materia debía listar sus clases no borrador en orden. Salió ' ||
    coalesce((select array_agg(lesson_title order by n)::text from s5a), 'nada'));
select pg_temp.expect(
  (select subject_slug = 'c2-anatomia' and subject_title = 'C2 Anatomía' and subject_position = 1
    and block_slug = 'torax' and block_title = 'Tórax' and block_position = 1
    and lesson_title = 'Mediastino' and lesson_position = 1 and lesson_description = ''
    and subject_id = pg_temp.id('S1') and block_id = pg_temp.id('B1') and lesson_id = pg_temp.id('L1')
    and duration_seconds = 1000 and ends_at = '2030-06-01 00:00:00+00'::timestamptz
   from s5a where n = 1),
  'S5. El primer renglón no trae los datos de su materia, bloque y clase');
select pg_temp.expect(
  (select block_slug from s5a where lesson_title = 'Clase del abdomen') = 'abdomen',
  'S5. La clase del segundo bloque debía traer su bloque');
-- Lo visto. u2 vio 300 y 200 de las dos partes de L1, y 100 de L2, que no tiene video
select pg_temp.expect(
  (select watched_seconds = 500 and watched_percent = 50.0 from s5a where lesson_id = pg_temp.id('L1'))
  and (select watched_seconds = 100 and watched_percent is null from s5a where lesson_id = pg_temp.id('L2'))
  and (select watched_seconds = 0 and watched_percent is null from s5a where lesson_id = pg_temp.id('L6')),
  'S5. Lo visto debía sumar las partes y el porcentaje salir de lesson_watch_percent');
rollback;

-- Sin acceso, vencido y revocado no listan nada. La muestra gratis sola tampoco
begin;
select pg_temp.as_user('u1');
select pg_temp.expect((select count(*) from public.my_course_lessons()) = 0,
  'S5. Un alumno sin acceso listó clases. La muestra gratis no entra a Mis cursos');
select pg_temp.as_user('u4');
select pg_temp.expect((select count(*) from public.my_course_lessons()) = 0, 'S5. Un acceso vencido listó clases');
select pg_temp.as_user('u5');
select pg_temp.expect((select count(*) from public.my_course_lessons()) = 0, 'S5. Un acceso revocado listó clases');
rollback;

-- El instructor y el admin no tienen accesos de alumno, así que no listan por ser quienes administran
begin;
select pg_temp.as_user('in1');
select pg_temp.expect((select count(*) from public.my_course_lessons()) = 0,
  'S5. Un instructor listó clases sin tener un acceso');
select pg_temp.as_user('adm');
select pg_temp.expect((select count(*) from public.my_course_lessons()) = 0,
  'S5. El admin listó clases sin tener un acceso');
rollback;

-- Por bloque
begin;
select pg_temp.as_user('u6');
select pg_temp.expect(
  (select array_agg(lesson_title) from public.my_course_lessons()) = array['Clase del abdomen']
  and (select ends_at from public.my_course_lessons()) = '2030-06-01 00:00:00+00'::timestamptz,
  'S5. El acceso por bloque debía listar solo las clases de ese bloque');
rollback;

-- Por clase. La escondida sí. La de borrador no, aunque tenga el acceso
begin;
select pg_temp.as_user('u7');
select pg_temp.expect(
  (select array_agg(lesson_title order by lesson_position) from public.my_course_lessons())
    = array['Faringe', 'Clase escondida'],
  'S5. El acceso por clase debía listar solo esas clases, sin la de borrador');
rollback;

-- Dos accesos que cubren la misma clase. Un renglón con el fin más lejano, en cualquier orden de los accesos
begin;
select pg_temp.as_user('u8');
create temp table s5b as select * from public.my_course_lessons();
select pg_temp.expect(
  (select count(*) from s5b where lesson_id = pg_temp.id('L1')) = 1
  and (select ends_at from s5b where lesson_id = pg_temp.id('L1')) = '2030-12-01 00:00:00+00'::timestamptz
  and (select count(*) from s5b) = 5,
  'S5. Dos accesos a la misma clase debían dar un renglón con el fin más lejano (la materia)');
select pg_temp.as_user('u11');
create temp table s5c as select * from public.my_course_lessons();
select pg_temp.expect(
  (select count(*) from s5c where lesson_id = pg_temp.id('L1')) = 1
  and (select ends_at from s5c where lesson_id = pg_temp.id('L1')) = '2030-12-01 00:00:00+00'::timestamptz
  and (select ends_at from s5c where lesson_id = pg_temp.id('L2')) = '2030-06-01 00:00:00+00'::timestamptz
  and (select count(*) from s5c) = 5,
  'S5. Dos accesos a la misma clase debían dar un renglón con el fin más lejano (la clase)');
rollback;

-- Todos los cursos. Lo no borrador de todas las materias, sin la materia en borrador ni su bloque publicado
begin;
select pg_temp.as_user('u9');
create temp table s5d as select row_number() over () as n, * from public.my_course_lessons();
select pg_temp.expect(
  (select array_agg(lesson_title order by n) from s5d)
    = array['Mediastino', 'Faringe', 'Clase escondida', 'Muestra gratis', 'Clase del abdomen', 'Beta oxidación'],
  'S5. Todos los cursos debía listar lo no borrador en orden. Salió ' ||
    coalesce((select array_agg(lesson_title order by n)::text from s5d), 'nada'));
select pg_temp.expect(
  (select watched_percent = 0 from s5d where lesson_id = pg_temp.id('L1')),
  'S5. Sin progreso, una clase con video debía dar 0 por ciento');
rollback;

-- Cada alumno ve solo lo suyo. u3 tiene la otra materia
begin;
select pg_temp.as_user('u3');
select pg_temp.expect((select array_agg(lesson_title) from public.my_course_lessons()) = array['Beta oxidación'],
  'S5. El alumno de la otra materia debía listar solo la suya');
rollback;

-- Dispositivo. Una sesión que no es la activa lanza 42501. La activa lista
begin;
select pg_temp.as_user('u10', 'ses-otra');
select pg_temp.expect(pg_temp.state($q$select * from public.my_course_lessons()$q$) = '42501',
  'S5. Un dispositivo que no es el activo debía recibir 42501');
select pg_temp.as_user('u10', 'ses-real');
select pg_temp.expect((select count(*) from public.my_course_lessons()) = 5,
  'S5. El dispositivo activo debía listar sus clases');
rollback;

\echo 'TODAS LAS PRUEBAS DE TIENDA Y MIS CURSOS PASARON'
