-- Pruebas de asesorías y reseñas (G3, migración 20261227000001_reviews_booking.sql). Corre sobre la misma base que las
-- demás, con usuarios y catálogo propios (prefijo g3) y dentro de una sola transacción que se deshace al final. Una
-- consulta no ve lo que escribe una función volátil llamada en esa misma sentencia, así que cada escritura va en una
-- sentencia y cada lectura en otra
-- Prueba
--   P1  permisos de las funciones y de la tabla
--   P2  página de citas. Sin acceso, vencido, quitado o solo clase de muestra no sale. Con acceso sí, y solo la suya
--   P3  reseñas. Sin acceso no se guarda, una por cuenta y materia, la edita su autor
--   P4  lectura pública. Escondida no sale, borrador no sale, sin correo, promedio y conteo
--   P5  el admin esconde y muestra, con bitácora, y nadie más puede
--   P6  anon y sesión no leen la tabla
\set ON_ERROR_STOP on

create or replace function pg_temp.id(k text) returns uuid language plpgsql immutable as $$
declare
  v text := '{
    "adm": "93000000-0000-0000-0000-0000000000a1",
    "ins": "93000000-0000-0000-0000-0000000000b1", "in2": "93000000-0000-0000-0000-0000000000b2",
    "s1": "93000000-0000-0000-0000-0000000000c1", "s2": "93000000-0000-0000-0000-0000000000c2",
    "s3": "93000000-0000-0000-0000-0000000000c3", "s4": "93000000-0000-0000-0000-0000000000c4",
    "s5": "93000000-0000-0000-0000-0000000000c5", "s6": "93000000-0000-0000-0000-0000000000c6",
    "s7": "93000000-0000-0000-0000-0000000000c7",
    "SA": "93100000-0000-0000-0000-000000000001", "SB": "93100000-0000-0000-0000-000000000002",
    "SD": "93100000-0000-0000-0000-000000000003",
    "BA": "93200000-0000-0000-0000-000000000001", "BB": "93200000-0000-0000-0000-000000000002",
    "LA": "93300000-0000-0000-0000-000000000001", "LF": "93300000-0000-0000-0000-000000000002",
    "LB": "93300000-0000-0000-0000-000000000003",
    "ZZ": "93ffffff-ffff-ffff-ffff-ffffffffffff"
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
  (pg_temp.id('adm'), 'g3-admin@x.mx', '{"alias":"G3 Admin"}'),
  (pg_temp.id('ins'), 'g3-instructor@x.mx', '{"alias":"G3 Instructor"}'),
  (pg_temp.id('in2'), 'g3-instructor2@x.mx', '{"alias":"G3 Instructor 2"}'),
  (pg_temp.id('s1'), 'g3-alumno1@x.mx', '{"alias":"G3 Ana"}'),
  (pg_temp.id('s2'), 'g3-alumno2@x.mx', '{"alias":"G3 Beto"}'),
  (pg_temp.id('s3'), 'g3-alumno3@x.mx', '{"alias":"G3 Vencido"}'),
  (pg_temp.id('s4'), 'g3-alumno4@x.mx', '{"alias":"G3 Quitado"}'),
  (pg_temp.id('s5'), 'g3-alumno5@x.mx', '{"alias":"g3-alumno5-correo@x.mx"}'),
  (pg_temp.id('s6'), 'g3-alumno6@x.mx', '{"alias":"G3 Bloque"}'),
  (pg_temp.id('s7'), 'g3-alumno7@x.mx', '{"alias":"G3 Dispositivo"}');
-- s7 registró un dispositivo y su sesión activa es ses-real. Cualquier otra sesión es otro dispositivo
insert into public.device_sessions (user_id, device_id, label, session_id)
  values (pg_temp.id('s7'), 'g3-dev', 'Chrome en Windows', 'ses-real');
update public.user_roles set role = 'admin' where user_id = pg_temp.id('adm');
update public.user_roles set role = 'instructor' where user_id in (pg_temp.id('ins'), pg_temp.id('in2'));

-- Materia A publicada de ins, con página de citas. Materia B publicada de in2, sin página de citas. Materia D en borrador
insert into public.subjects (id, slug, title, instructor_id, status, position) values
  (pg_temp.id('SA'), 'g3-materia-a', 'G3 Materia A', pg_temp.id('ins'), 'published', 900),
  (pg_temp.id('SB'), 'g3-materia-b', 'G3 Materia B', pg_temp.id('in2'), 'published', 901),
  (pg_temp.id('SD'), 'g3-materia-d', 'G3 Materia D', pg_temp.id('ins'), 'draft', 902);
insert into public.blocks (id, subject_id, slug, title, status, position) values
  (pg_temp.id('BA'), pg_temp.id('SA'), 'bloque-a', 'G3 Bloque A', 'published', 0),
  (pg_temp.id('BB'), pg_temp.id('SB'), 'bloque-b', 'G3 Bloque B', 'published', 0);
insert into public.lessons (id, block_id, title, status, position, duration_seconds, is_free_sample) values
  (pg_temp.id('LA'), pg_temp.id('BA'), 'G3 Clase A', 'published', 0, 600, false),
  (pg_temp.id('LF'), pg_temp.id('BA'), 'G3 Clase de muestra', 'published', 1, 600, true),
  (pg_temp.id('LB'), pg_temp.id('BB'), 'G3 Clase B', 'published', 0, 600, false);
insert into public.instructors (user_id, public_name, booking_url) values
  (pg_temp.id('ins'), 'G3 Profesora Uno', 'https://calendar.google.com/calendar/appointments/schedules/g3abc'),
  (pg_temp.id('in2'), 'G3 Profesor Dos', null);

-- Accesos. s1 la materia A, s3 uno vencido, s4 uno quitado, s6 solo el bloque A. s2 y s5 sin acceso a nada (s5 se da
-- acceso más abajo). Ninguna compra, todo manual o de migración
select public.grant_access(pg_temp.id('s1'), 'subject', pg_temp.id('SA'), now() - interval '1 day', now() + interval '60 days', 'migration');
select public.grant_access(pg_temp.id('s3'), 'subject', pg_temp.id('SA'), now() - interval '10 days', now() - interval '1 day', 'migration');
select public.grant_access(pg_temp.id('s4'), 'subject', pg_temp.id('SA'), now() - interval '1 day', now() + interval '60 days', 'migration');
select public.grant_access(pg_temp.id('s6'), 'block', pg_temp.id('BA'), now() - interval '1 day', now() + interval '60 days', 'migration');
select public.revoke_access(
  (select g.id from public.access_grants g where g.user_id = pg_temp.id('s4') and g.revoked_at is null), 'admin');

-- ===================================================================== P1. Permisos
do $$
declare
  f text;
begin
  foreach f in array array[
    'public.my_booking_links()', 'public.my_review(uuid)', 'public.save_review(uuid, integer, text)',
    'public.admin_set_booking_url(uuid, text)', 'public.admin_list_reviews(text, integer, integer)',
    'public.admin_set_review_hidden(uuid, boolean, text)'
  ] loop
    if has_function_privilege('anon', f, 'execute') or has_function_privilege('service_role', f, 'execute')
       or not has_function_privilege('authenticated', f, 'execute') then
      raise exception 'FALLA P1. Permisos de % distintos a los esperados', f;
    end if;
  end loop;
  -- La lectura pública es la única que anon ejecuta
  if not has_function_privilege('anon', 'public.public_reviews(uuid, integer, integer)', 'execute')
     or not has_function_privilege('authenticated', 'public.public_reviews(uuid, integer, integer)', 'execute')
     or has_function_privilege('service_role', 'public.public_reviews(uuid, integer, integer)', 'execute') then
    raise exception 'FALLA P1. Permisos de public_reviews distintos a los esperados';
  end if;
  if has_function_privilege('anon', 'public.review_has_access(uuid, uuid)', 'execute')
     or has_function_privilege('authenticated', 'public.review_has_access(uuid, uuid)', 'execute')
     or has_function_privilege('service_role', 'public.review_has_access(uuid, uuid)', 'execute') then
    raise exception 'FALLA P1. La API puede ejecutar review_has_access';
  end if;
end $$;
select pg_temp.expect(
  not has_table_privilege('anon', 'public.reviews', 'select,insert,update,delete')
  and not has_table_privilege('authenticated', 'public.reviews', 'select,insert,update,delete')
  and not has_table_privilege('service_role', 'public.reviews', 'select,insert,update,delete')
  and (select relrowsecurity from pg_class where oid = 'public.reviews'::regclass)
  and (select count(*) = 0 from pg_policies where schemaname = 'public' and tablename = 'reviews'),
  'P1. reviews tiene permisos o políticas para la API');
-- Ninguna función nueva es de disparador
select pg_temp.expect(
  (select count(*) = 0 from pg_trigger t where t.tgrelid = 'public.reviews'::regclass and not t.tgisinternal),
  'P1. reviews trae disparadores');

-- ===================================================================== P2. Página de citas
select pg_temp.as_user('s1');
select pg_temp.expect(
  (select count(*) = 1 from public.my_booking_links())
  and (select subject_id = pg_temp.id('SA')
         and booking_url = 'https://calendar.google.com/calendar/appointments/schedules/g3abc'
         and instructor_name = 'G3 Profesora Uno'
       from public.my_booking_links()),
  'P2. Un alumno con acceso vigente no recibió la página de citas de su materia, o recibió más');
reset role;
-- Sin acceso, vencido, quitado, y la clase de muestra sola no dan la dirección
select pg_temp.as_user('s2');
select pg_temp.expect((select count(*) = 0 from public.my_booking_links()), 'P2. Un alumno sin acceso recibió una página de citas');
reset role;
select pg_temp.as_user('s3');
select pg_temp.expect((select count(*) = 0 from public.my_booking_links()), 'P2. Un acceso vencido dio la página de citas');
reset role;
select pg_temp.as_user('s4');
select pg_temp.expect((select count(*) = 0 from public.my_booking_links()), 'P2. Un acceso quitado dio la página de citas');
reset role;
-- s2 solo tiene a mano la clase de muestra de A (la reproduce cualquiera con sesión). No cuenta como acceso
select pg_temp.as_user('s2');
select pg_temp.expect(
  (select count(*) = 0 from public.my_booking_links())
  and not (select can_review from public.my_review(pg_temp.id('SA'))),
  'P2. La clase de muestra dio página de citas o permiso de reseñar');
reset role;
-- Acceso a un bloque de la materia sí cuenta
select pg_temp.as_user('s6');
select pg_temp.expect((select count(*) = 1 from public.my_booking_links()), 'P2. Un acceso a un bloque no dio la página de citas de su materia');
reset role;
-- Quien tiene acceso a la materia B, cuyo instructor no puso página, no recibe nada. Y no recibe la de A
select public.grant_access(pg_temp.id('s2'), 'subject', pg_temp.id('SB'), now() - interval '1 day', now() + interval '60 days', 'migration');
select pg_temp.as_user('s2');
select pg_temp.expect((select count(*) = 0 from public.my_booking_links()), 'P2. Sin página de citas del instructor salió algo, o salió la de otra materia');
reset role;
-- Un acceso a todos los cursos cubre las materias publicadas con instructor y página. No la del borrador
select public.grant_access(pg_temp.id('s5'), 'all_courses', null, now() - interval '1 day', now() + interval '60 days', 'migration');
select pg_temp.as_user('s5');
select pg_temp.expect(
  (select count(*) = 1 from public.my_booking_links() where subject_id = pg_temp.id('SA'))
  and (select count(*) = 0 from public.my_booking_links() where subject_id = pg_temp.id('SD')),
  'P2. Todos los cursos no dio A, o dio la materia en borrador');
reset role;
-- Otro dispositivo no la lee, ni lee su reseña, ni la guarda. El dispositivo activo sí
select public.grant_access(pg_temp.id('s7'), 'subject', pg_temp.id('SA'), now() - interval '1 day', now() + interval '60 days', 'migration');
select pg_temp.as_user('s7', 'ses-otra');
select pg_temp.expect(
  pg_temp.state($q$select * from public.my_booking_links()$q$) = '42501'
  and pg_temp.state(format($q$select * from public.my_review(%L)$q$, pg_temp.id('SA'))) = '42501'
  and pg_temp.state(format($q$select public.save_review(%L, 5, 'x')$q$, pg_temp.id('SA'))) = '42501',
  'P2. Otro dispositivo pudo leer la página de citas o la reseña, o guardarla');
reset role;
select pg_temp.as_user('s7', 'ses-real');
select pg_temp.expect(
  (select count(*) = 1 from public.my_booking_links())
  and (select can_review from public.my_review(pg_temp.id('SA'))),
  'P2. El dispositivo activo no pudo leer');
reset role;
-- Sin sesión, anon y otro dispositivo no la leen
select pg_temp.as_no_session();
select pg_temp.expect(pg_temp.state($q$select * from public.my_booking_links()$q$) = '28000', 'P2. Sin usuario no contestó 28000');
reset role;
select pg_temp.as_anon();
select pg_temp.expect(pg_temp.state($q$select * from public.my_booking_links()$q$) = '42501', 'P2. anon pudo ejecutar my_booking_links');
reset role;
-- El admin la pone para un instructor, el alumno no, y una dirección inválida no pasa
select pg_temp.as_user('adm');
select public.admin_set_booking_url(pg_temp.id('in2'), '  https://citas.ejemplo.mx/dos  ');
reset role;
select pg_temp.expect(
  (select booking_url = 'https://citas.ejemplo.mx/dos' from public.instructors where user_id = pg_temp.id('in2')),
  'P2. El admin no pudo poner la página de citas recortada');
select pg_temp.as_user('adm');
select pg_temp.expect(
  pg_temp.state($q$select public.admin_set_booking_url('93000000-0000-0000-0000-0000000000b2', 'http://citas.ejemplo.mx')$q$) = '22023'
  and pg_temp.state(format($q$select public.admin_set_booking_url(%L, 'https://citas.ejemplo.mx/x')$q$, pg_temp.id('s1'))) = '22023',
  'P2. El admin guardó una dirección sin https o la puso a una cuenta que no es instructor');
reset role;
select pg_temp.as_user('s1');
select pg_temp.expect(
  pg_temp.state(format($q$select public.admin_set_booking_url(%L, 'https://citas.ejemplo.mx/x')$q$, pg_temp.id('ins'))) = '42501',
  'P2. Un alumno pudo poner una página de citas');
reset role;
select pg_temp.expect(
  (select count(*) = 1 from public.admin_course_actions where action = 'booking_url_set' and target_user = pg_temp.id('in2')),
  'P2. La bitácora no tiene el renglón de la página de citas');
-- Ahora s2 (acceso a B) ya la recibe
select pg_temp.as_user('s2');
select pg_temp.expect(
  (select count(*) = 1 from public.my_booking_links() where subject_id = pg_temp.id('SB') and booking_url = 'https://citas.ejemplo.mx/dos'),
  'P2. Con acceso a B y página puesta por el admin no salió');
reset role;

-- ===================================================================== P3. Reseñas, quién y cuántas
-- Sin acceso, vencido, quitado, clase de muestra, materia en borrador, sin sesión y anon, rechazados
select pg_temp.as_user('s2');
select pg_temp.expect(
  pg_temp.hint(format($q$select public.save_review(%L, 5, 'x')$q$, pg_temp.id('SA'))) = 'no_access'
  and pg_temp.hint(format($q$select public.save_review(%L, 5, 'x')$q$, pg_temp.id('SD'))) = 'no_access'
  and pg_temp.hint(format($q$select public.save_review(%L, 5, 'x')$q$, pg_temp.id('ZZ'))) = 'no_access',
  'P3. Sin acceso se guardó una reseña, o no contestó no_access');
reset role;
select pg_temp.as_user('s3');
select pg_temp.expect(
  pg_temp.hint(format($q$select public.save_review(%L, 5, 'x')$q$, pg_temp.id('SA'))) = 'no_access',
  'P3. Un acceso vencido dejó reseñar');
reset role;
select pg_temp.as_user('s4');
select pg_temp.expect(
  pg_temp.hint(format($q$select public.save_review(%L, 5, 'x')$q$, pg_temp.id('SA'))) = 'no_access',
  'P3. Un acceso quitado dejó reseñar');
reset role;
select pg_temp.as_no_session();
select pg_temp.expect(
  pg_temp.state(format($q$select public.save_review(%L, 5, 'x')$q$, pg_temp.id('SA'))) = '28000',
  'P3. Sin usuario no contestó 28000');
reset role;
select pg_temp.as_anon();
select pg_temp.expect(
  pg_temp.state(format($q$select public.save_review(%L, 5, 'x')$q$, pg_temp.id('SA'))) = '42501',
  'P3. anon pudo ejecutar save_review');
reset role;
select pg_temp.expect((select count(*) = 0 from public.reviews where subject_id in (pg_temp.id('SA'), pg_temp.id('SD'))),
  'P3. Quedó una reseña de quien no tenía acceso');

-- Con acceso. Calificación y texto con sus topes
select pg_temp.as_user('s1');
select pg_temp.expect(
  pg_temp.hint(format($q$select public.save_review(%L, 0, 'x')$q$, pg_temp.id('SA'))) = 'invalid_rating'
  and pg_temp.hint(format($q$select public.save_review(%L, 6, 'x')$q$, pg_temp.id('SA'))) = 'invalid_rating'
  and pg_temp.hint(format($q$select public.save_review(%L, null, 'x')$q$, pg_temp.id('SA'))) = 'invalid_rating'
  and pg_temp.hint(format($q$select public.save_review(%L, 4, %L)$q$, pg_temp.id('SA'), repeat('a', 601))) = 'invalid_text',
  'P3. Una calificación fuera de 1 a 5 o un texto de más de 600 letras se aceptó');
select pg_temp.expect(
  (select can_review and rating is null from public.my_review(pg_temp.id('SA'))),
  'P3. my_review no dijo que podía reseñar y que no había reseña');
select public.save_review(pg_temp.id('SA'), 4, '  Buena clase  ');
reset role;
select pg_temp.expect(
  (select count(*) = 1 and min(body) = 'Buena clase' and min(rating) = 4 from public.reviews where user_id = pg_temp.id('s1')),
  'P3. La reseña no se guardó recortada');
-- Editar es la misma fila, no una segunda
select pg_temp.as_user('s1');
select pg_temp.expect((select public.save_review(pg_temp.id('SA'), 5, '')) = false, 'P3. Editar no contestó false');
reset role;
select pg_temp.expect(
  (select count(*) = 1 and min(rating) = 5 and min(body) = '' from public.reviews where user_id = pg_temp.id('s1')),
  'P3. Editar creó otra reseña o no cambió la calificación');
select pg_temp.as_user('s1');
select pg_temp.expect(
  (select can_review and rating = 5 from public.my_review(pg_temp.id('SA'))),
  'P3. my_review no devolvió la reseña propia');
reset role;
-- La base misma tampoco deja dos por cuenta y materia
select pg_temp.expect(
  pg_temp.state(format($q$insert into public.reviews (user_id, subject_id, rating) values (%L, %L, 3)$q$, pg_temp.id('s1'), pg_temp.id('SA'))) = '23505',
  'P3. La tabla aceptó dos reseñas de la misma cuenta y materia');
-- Con el acceso a un bloque también se puede, y quien lo perdió ya no puede editar
select pg_temp.as_user('s6');
select public.save_review(pg_temp.id('SA'), 3, 'Regular');
reset role;
select pg_temp.as_user('s5');
select public.save_review(pg_temp.id('SA'), 2, '');
reset role;
-- Alguien con reseña cuyo acceso se quitó ya no puede editarla
select public.grant_access(pg_temp.id('s3'), 'subject', pg_temp.id('SA'), now() - interval '1 day', now() + interval '60 days', 'migration');
select pg_temp.as_user('s3');
select public.save_review(pg_temp.id('SA'), 1, 'Mala');
reset role;
select public.revoke_access(
  (select g.id from public.access_grants g where g.user_id = pg_temp.id('s3') and g.revoked_at is null and g.ends_at > now()), 'admin');
select pg_temp.as_user('s3');
select pg_temp.expect(
  pg_temp.hint(format($q$select public.save_review(%L, 5, 'cambio')$q$, pg_temp.id('SA'))) = 'no_access'
  and (select not can_review and rating = 1 from public.my_review(pg_temp.id('SA'))),
  'P3. Sin acceso vigente se pudo editar la reseña, o my_review no la mostró');
reset role;

-- ===================================================================== P4. Lectura pública
-- Reseñas en A: s1 5, s6 3, s5 2 (con un correo como alias), s3 1. Promedio 2.75, conteo 4
select pg_temp.as_anon();
select pg_temp.expect(
  (select count(*) = 4 from public.public_reviews(pg_temp.id('SA'), 20, 0))
  and (select min(review_count) = 4 and min(average_rating) = 2.75 from public.public_reviews(pg_temp.id('SA'), 20, 0)),
  'P4. anon no leyó las cuatro reseñas con su promedio y conteo');
-- El nombre sale del alias, y un alias con arroba sale como Alumno. Ningún renglón trae un correo
select pg_temp.expect(
  (select count(*) = 1 from public.public_reviews(pg_temp.id('SA'), 20, 0) where display_name = 'G3 Ana')
  and (select count(*) = 1 from public.public_reviews(pg_temp.id('SA'), 20, 0) where display_name = 'Alumno')
  and (select count(*) = 0 from public.public_reviews(pg_temp.id('SA'), 20, 0) where display_name like '%@%' or body like '%@%'),
  'P4. El nombre para mostrar no salió del alias, o salió un correo');
-- Solo trae las columnas públicas
select pg_temp.expect(
  (select array_agg(t.n order by t.o) = array[
     'rating', 'body', 'created_at', 'updated_at', 'display_name', 'average_rating', 'review_count']
   from pg_proc p, unnest(p.proargnames) with ordinality as t(n, o)
   where p.oid = 'public.public_reviews(uuid, integer, integer)'::regprocedure and t.o > 3),
  'P4. public_reviews devuelve columnas distintas de las públicas');
-- Sin reseñas, una materia sin nada, la de borrador y una que no existe, cero renglones
select pg_temp.expect(
  (select count(*) = 0 from public.public_reviews(pg_temp.id('SB'), 20, 0))
  and (select count(*) = 0 from public.public_reviews(pg_temp.id('SD'), 20, 0))
  and (select count(*) = 0 from public.public_reviews(pg_temp.id('ZZ'), 20, 0)),
  'P4. Una materia sin reseñas, en borrador o inexistente devolvió renglones');
-- El tope de página
select pg_temp.expect(
  (select count(*) = 2 from public.public_reviews(pg_temp.id('SA'), 2, 0))
  and (select count(*) = 2 from public.public_reviews(pg_temp.id('SA'), 2, 2))
  and (select count(*) = 4 from public.public_reviews(pg_temp.id('SA'), 1000, 0)),
  'P4. La paginación o el tope de renglones no funcionó');
reset role;
-- Una materia que vuelve a borrador deja de mostrar sus reseñas
update public.subjects set status = 'draft' where id = pg_temp.id('SA');
select pg_temp.as_anon();
select pg_temp.expect((select count(*) = 0 from public.public_reviews(pg_temp.id('SA'), 20, 0)),
  'P4. Una materia en borrador mostró sus reseñas');
reset role;
update public.subjects set status = 'published' where id = pg_temp.id('SA');

-- ===================================================================== P5. El admin esconde y muestra
select set_config('g3.review_s1', (select id::text from public.reviews where user_id = pg_temp.id('s1')), true);
select set_config('g3.review_s3', (select id::text from public.reviews where user_id = pg_temp.id('s3')), true);

select pg_temp.as_user('s1');
select pg_temp.expect(
  pg_temp.state(format($q$select public.admin_set_review_hidden(%L, true, 'motivo')$q$,
    current_setting('g3.review_s1')::uuid)) = '42501'
  and pg_temp.state($q$select * from public.admin_list_reviews('all', 10, 0)$q$) = '42501',
  'P5. Un alumno pudo esconder o listar reseñas');
reset role;
select pg_temp.as_user('ins');
select pg_temp.expect(
  pg_temp.state($q$select * from public.admin_list_reviews('all', 10, 0)$q$) = '42501',
  'P5. Un instructor pudo listar reseñas del admin');
reset role;
select pg_temp.as_user('adm');
select pg_temp.expect(
  (select count(*) = 4 from public.admin_list_reviews('all', 50, 0))
  and (select count(*) = 4 from public.admin_list_reviews('visible', 50, 0))
  and (select count(*) = 0 from public.admin_list_reviews('hidden', 50, 0))
  and pg_temp.state($q$select * from public.admin_list_reviews('otro', 50, 0)$q$) = '22023',
  'P5. El admin no vio las cuatro reseñas, o aceptó un estado inválido');
-- Sin motivo no se esconde
select pg_temp.expect(
  pg_temp.state(format($q$select public.admin_set_review_hidden(%L, true, '')$q$,
    current_setting('g3.review_s1')::uuid)) = '22023'
  and pg_temp.state(format($q$select public.admin_set_review_hidden(%L, true, 'ab')$q$,
    current_setting('g3.review_s1')::uuid)) = '22023'
  and pg_temp.state(format($q$select public.admin_set_review_hidden(%L, true, 'Motivo de prueba')$q$, pg_temp.id('ZZ'))) = '22023',
  'P5. Se escondió sin motivo o una reseña que no existe');
select public.admin_set_review_hidden(current_setting('g3.review_s3')::uuid, true, 'Lenguaje ofensivo');
-- Repetir no cambia nada y no deja otro renglón
select pg_temp.expect(
  (select public.admin_set_review_hidden(current_setting('g3.review_s3')::uuid, true, 'Lenguaje ofensivo')) = false,
  'P5. Esconder lo escondido no contestó false');
reset role;
select pg_temp.expect(
  (select count(*) = 1 from public.admin_course_actions
   where action = 'review_hidden' and target_id = current_setting('g3.review_s3') and target_user = pg_temp.id('s3')
     and actor_id = pg_temp.id('adm') and detail ->> 'subject' = pg_temp.id('SA')::text and detail::text not like '%ofensivo%'),
  'P5. La bitácora no tiene un solo renglón de esconder, o trae el motivo');
select pg_temp.as_anon();
select pg_temp.expect(
  (select count(*) = 3 from public.public_reviews(pg_temp.id('SA'), 20, 0))
  and (select min(review_count) = 3 and min(average_rating) = 3.33 from public.public_reviews(pg_temp.id('SA'), 20, 0)),
  'P5. La reseña escondida salió en la lectura pública o contó en el promedio');
reset role;
select pg_temp.as_user('adm');
select pg_temp.expect(
  (select count(*) = 1 from public.admin_list_reviews('hidden', 50, 0) where hidden_reason = 'Lenguaje ofensivo'),
  'P5. El admin no ve el motivo de la escondida');
reset role;
-- Su autora (s3, la escondida) la sigue viendo como suya, pero no sale en lo público
select pg_temp.as_user('s3');
select pg_temp.expect((select rating = 1 from public.my_review(pg_temp.id('SA'))), 'P5. my_review perdió la reseña propia escondida');
reset role;
-- Mostrarla otra vez
select pg_temp.as_user('adm');
select pg_temp.expect(
  (select public.admin_set_review_hidden(current_setting('g3.review_s3')::uuid, false, null)) = true
  and (select public.admin_set_review_hidden(current_setting('g3.review_s3')::uuid, false, null)) = false,
  'P5. Mostrar la escondida no contestó true y luego false');
reset role;
select pg_temp.expect(
  (select count(*) = 1 from public.admin_course_actions
     where action = 'review_shown' and target_id = current_setting('g3.review_s3'))
  and (select hidden_at is null and hidden_reason is null and hidden_by is null from public.reviews
       where id = current_setting('g3.review_s3')::uuid),
  'P5. Mostrar no dejó su renglón o dejó restos del motivo');
select pg_temp.as_anon();
select pg_temp.expect((select count(*) = 4 from public.public_reviews(pg_temp.id('SA'), 20, 0)),
  'P5. La reseña vuelta a mostrar no salió');
reset role;

-- ===================================================================== P6. La tabla no se lee directo
select pg_temp.as_anon();
select pg_temp.expect(
  pg_temp.state($q$select * from public.reviews$q$) = '42501'
  and pg_temp.state($q$select count(*) from public.reviews$q$) = '42501'
  and pg_temp.state($q$insert into public.reviews (user_id, subject_id, rating) values (gen_random_uuid(), gen_random_uuid(), 5)$q$) = '42501',
  'P6. anon pudo leer o escribir reviews');
reset role;
select pg_temp.as_user('s1');
select pg_temp.expect(
  pg_temp.state($q$select * from public.reviews$q$) = '42501'
  and pg_temp.state(format($q$update public.reviews set rating = 5 where user_id = %L$q$, pg_temp.id('s1'))) = '42501'
  and pg_temp.state(format($q$insert into public.reviews (user_id, subject_id, rating) values (%L, %L, 5)$q$, pg_temp.id('s1'), pg_temp.id('SB'))) = '42501',
  'P6. Una sesión pudo leer o escribir reviews directo');
reset role;
-- La lista de acciones de la bitácora quedó con los tipos de antes y los tres nuevos
select pg_temp.expect(
  (select pg_get_constraintdef(oid) ~ 'review_hidden' and pg_get_constraintdef(oid) ~ 'review_shown'
     and pg_get_constraintdef(oid) ~ 'booking_url_set' and pg_get_constraintdef(oid) ~ 'access_granted'
     and pg_get_constraintdef(oid) ~ 'alert_attended'
   from pg_constraint where conrelid = 'public.admin_course_actions'::regclass and conname = 'admin_course_actions_action_check'),
  'P6. El check de la bitácora perdió tipos o no sumó los nuevos');
-- Borrar la cuenta o la materia borra sus reseñas, por llave foránea en cascada
select pg_temp.expect(
  (select count(*) = 2 from pg_constraint
   where conrelid = 'public.reviews'::regclass and contype = 'f' and confdeltype = 'c'),
  'P6. Las llaves de reviews no borran en cascada');

rollback;

\echo 'TODAS LAS PRUEBAS DE ASESORIAS Y RESENAS PASARON'
