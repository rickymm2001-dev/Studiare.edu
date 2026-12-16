-- Pruebas del seguimiento por WhatsApp y Meet (20270116000001_course_support.sql). Usuarios y catálogo propios
-- (prefijo ws) dentro de una transacción que se deshace al final
-- Prueba
--   P1  permisos de funciones y tablas
--   P2  porcentaje de la materia que cubre el acceso
--   P3  apagado no se ve y solo el instructor dueño o el admin lo prende
--   P4  lo público no trae número ni enlaces
--   P5  niveles WhatsApp y grupo
--   P6  grupos, código, tope, alias sin correo
--   P7  el instructor pone el Meet del grupo
--   P8  salir y archivar
\set ON_ERROR_STOP on

create or replace function pg_temp.id(k text) returns uuid language plpgsql immutable as $$
declare
  v text := '{
    "adm": "94000000-0000-0000-0000-0000000000a1",
    "ins": "94000000-0000-0000-0000-0000000000b1", "in2": "94000000-0000-0000-0000-0000000000b2",
    "s1": "94000000-0000-0000-0000-0000000000c1", "s2": "94000000-0000-0000-0000-0000000000c2",
    "s3": "94000000-0000-0000-0000-0000000000c3", "s4": "94000000-0000-0000-0000-0000000000c4",
    "s5": "94000000-0000-0000-0000-0000000000c5",
    "SA": "94100000-0000-0000-0000-000000000001", "SB": "94100000-0000-0000-0000-000000000002",
    "B1": "94200000-0000-0000-0000-000000000001", "B2": "94200000-0000-0000-0000-000000000002",
    "BB": "94200000-0000-0000-0000-000000000003",
    "L1": "94300000-0000-0000-0000-000000000001", "L2": "94300000-0000-0000-0000-000000000002",
    "L3": "94300000-0000-0000-0000-000000000003", "L4": "94300000-0000-0000-0000-000000000004",
    "LB": "94300000-0000-0000-0000-000000000005"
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
  (pg_temp.id('adm'), 'ws-admin@x.mx', '{"alias":"WS Admin"}'),
  (pg_temp.id('ins'), 'ws-instructor@x.mx', '{"alias":"WS Instructor"}'),
  (pg_temp.id('in2'), 'ws-instructor2@x.mx', '{"alias":"WS Instructor 2"}'),
  (pg_temp.id('s1'), 'ws-alumno1@x.mx', '{"alias":"WS Ana"}'),
  (pg_temp.id('s2'), 'ws-alumno2@x.mx', '{"alias":"WS Beto"}'),
  (pg_temp.id('s3'), 'ws-alumno3@x.mx', '{"alias":"ws-correo@x.mx"}'),
  (pg_temp.id('s4'), 'ws-alumno4@x.mx', '{"alias":"WS Clase"}'),
  (pg_temp.id('s5'), 'ws-alumno5@x.mx', '{"alias":"WS Nada"}');
update public.user_roles set role = 'admin' where user_id = pg_temp.id('adm');
update public.user_roles set role = 'instructor' where user_id in (pg_temp.id('ins'), pg_temp.id('in2'));

-- Materia A de ins con cuatro clases publicadas en dos bloques (B1 con tres, B2 con una). Materia B de in2
insert into public.subjects (id, slug, title, instructor_id, status, position) values
  (pg_temp.id('SA'), 'ws-materia-a', 'WS Materia A', pg_temp.id('ins'), 'published', 950),
  (pg_temp.id('SB'), 'ws-materia-b', 'WS Materia B', pg_temp.id('in2'), 'published', 951);
insert into public.blocks (id, subject_id, slug, title, status, position) values
  (pg_temp.id('B1'), pg_temp.id('SA'), 'bloque-1', 'WS Bloque 1', 'published', 0),
  (pg_temp.id('B2'), pg_temp.id('SA'), 'bloque-2', 'WS Bloque 2', 'published', 1),
  (pg_temp.id('BB'), pg_temp.id('SB'), 'bloque-b', 'WS Bloque B', 'published', 0);
insert into public.lessons (id, block_id, title, status, position, duration_seconds, is_free_sample) values
  (pg_temp.id('L1'), pg_temp.id('B1'), 'WS Clase 1', 'published', 0, 600, true),
  (pg_temp.id('L2'), pg_temp.id('B1'), 'WS Clase 2', 'published', 1, 600, false),
  (pg_temp.id('L3'), pg_temp.id('B1'), 'WS Clase 3', 'published', 2, 600, false),
  (pg_temp.id('L4'), pg_temp.id('B2'), 'WS Clase 4', 'published', 0, 600, false),
  (pg_temp.id('LB'), pg_temp.id('BB'), 'WS Clase B', 'published', 0, 600, false);
insert into public.instructors (user_id, public_name) values (pg_temp.id('ins'), 'WS Residente');

-- s1 materia completa, s2 y s3 el bloque 1 (75 %), s4 una clase (25 %), s5 nada
select public.grant_access(pg_temp.id('s1'), 'subject', pg_temp.id('SA'), now() - interval '1 day', now() + interval '60 days', 'migration');
select public.grant_access(pg_temp.id('s2'), 'block', pg_temp.id('B1'), now() - interval '1 day', now() + interval '60 days', 'migration');
select public.grant_access(pg_temp.id('s3'), 'block', pg_temp.id('B1'), now() - interval '1 day', now() + interval '60 days', 'migration');
select public.grant_access(pg_temp.id('s4'), 'lesson', pg_temp.id('L4'), now() - interval '1 day', now() + interval '60 days', 'migration');

-- ===================================================================== P1. Permisos y tablas cerradas
do $$
declare
  f text;
begin
  foreach f in array array[
    'public.support_coverage_pct(uuid, uuid)', 'public.support_session_gate()', 'public.support_staff_gate(uuid)',
    'public.support_display_alias(uuid)', 'public.support_new_join_code()'
  ] loop
    perform pg_temp.expect(not has_function_privilege('authenticated', f, 'execute'), f || ' no la ejecuta la sesión');
    perform pg_temp.expect(not has_function_privilege('anon', f, 'execute'), f || ' no la ejecuta anon');
  end loop;
  perform pg_temp.expect(has_function_privilege('anon', 'public.public_course_support(uuid)', 'execute'), 'anon lee lo público');
  perform pg_temp.expect(not has_function_privilege('anon', 'public.my_course_support()', 'execute'), 'anon no lee lo del alumno');
  perform pg_temp.expect(not has_table_privilege('authenticated', 'public.subject_support', 'select'), 'tabla cerrada');
  perform pg_temp.expect(not has_table_privilege('authenticated', 'public.study_groups', 'select'), 'grupos cerrados');
  perform pg_temp.expect(not has_table_privilege('authenticated', 'public.study_group_members', 'select'), 'miembros cerrados');
end $$;

-- ===================================================================== P2. Porcentaje
do $$
begin
  perform pg_temp.expect(public.support_coverage_pct(pg_temp.id('s1'), pg_temp.id('SA')) = 100, 'materia completa es 100');
  perform pg_temp.expect(public.support_coverage_pct(pg_temp.id('s2'), pg_temp.id('SA')) = 75, 'bloque de tres de cuatro es 75');
  perform pg_temp.expect(public.support_coverage_pct(pg_temp.id('s4'), pg_temp.id('SA')) = 25, 'una clase es 25');
  perform pg_temp.expect(public.support_coverage_pct(pg_temp.id('s5'), pg_temp.id('SA')) = 0, 'la muestra no cuenta');
  perform pg_temp.expect(public.support_coverage_pct(pg_temp.id('s1'), pg_temp.id('SB')) = 0, 'otra materia es 0');
end $$;

create temp table ws_ids as select pg_temp.id('SA') as sa;
grant select on ws_ids to authenticated, anon;
create temp table ws_code (code text);
grant select, insert on ws_code to authenticated;

-- ===================================================================== P3. Apagado no se ve, y solo el staff lo prende
select pg_temp.as_anon();
select pg_temp.expect((select count(*) from public.public_course_support((select sa from ws_ids))) = 0, 'apagado no sale en público');
reset role;
select pg_temp.as_user('s1');
select pg_temp.expect((select count(*) from public.my_course_support() where subject_id = (select sa from ws_ids)) = 0, 'apagado no sale al alumno');
select pg_temp.expect(pg_temp.state('select public.staff_set_subject_support((select sa from ws_ids), true, ''+525512345678'', 4, 6, null, 50, null, null, null, null, 8, null)') = '42501', 'el alumno no lo prende');
reset role;
select pg_temp.as_user('in2');
select pg_temp.expect(pg_temp.state('select public.staff_set_subject_support((select sa from ws_ids), true, ''+525512345678'', 4, 6, null, 50, null, null, null, null, 8, null)') = '42501', 'otro instructor no lo prende');
reset role;
select pg_temp.as_user('ins');
select pg_temp.expect(pg_temp.hint('select public.staff_set_subject_support((select sa from ws_ids), true, null, 4, 6, null, 50, null, null, null, null, 8, null)') = 'needs_whatsapp', 'prendido pide WhatsApp');
select pg_temp.expect(pg_temp.hint('select public.staff_set_subject_support((select sa from ws_ids), true, ''5512345678'', 4, 6, null, 50, null, null, null, null, 8, null)') = 'invalid_whatsapp', 'pide lada');
select pg_temp.expect(pg_temp.hint('select public.staff_set_subject_support((select sa from ws_ids), true, ''+525512345678'', 4, 6, null, 50, ''http://meet.google.com/abc'', null, null, null, 8, null)') = 'invalid_url', 'sesión con https');
select pg_temp.expect(pg_temp.hint('select public.staff_set_subject_support((select sa from ws_ids), true, ''+525512345678'', 4, 6, null, 50, null, 4, ''8 pm'', 60, 8, null)') = 'invalid_time', 'hora de 24 horas');
select public.staff_set_subject_support((select sa from ws_ids), true, '+52 (55) 1234-5678', 4, 6, 'de 8 a 22 h', 50,
  'https://meet.google.com/abc-defg-hij', 4, '20:00', 60, 3, 'Médico de Medicina Interna');
select pg_temp.expect((select whatsapp_e164 from public.staff_subject_support((select sa from ws_ids))) = '+525512345678', 'limpia el número');
reset role;
select pg_temp.expect((select count(*) from public.admin_course_actions where action = 'support_set' and target_id = pg_temp.id('SA')::text) = 1, 'deja bitácora');

-- ===================================================================== P4. Lo público, sin número ni enlaces
select pg_temp.as_anon();
select pg_temp.expect((select active and live_threshold_pct = 50 and instructor_name = 'WS Residente' and service_hours = 'de 8 a 22 h'
  and instructor_credential = 'Médico de Medicina Interna'
  from public.public_course_support((select sa from ws_ids))), 'lo público');
reset role;

-- ===================================================================== P5. Niveles
select pg_temp.as_user('s4');
select pg_temp.expect((select tier = 'whatsapp' and whatsapp_e164 = '+525512345678' and live_url is null and group_live_url is null
  from public.my_course_support() where subject_id = (select sa from ws_ids)), 'una clase da WhatsApp sin Meet');
reset role;
select pg_temp.as_user('s2');
select pg_temp.expect((select tier = 'group' and live_url = 'https://meet.google.com/abc-defg-hij' and live_weekday = 4 and live_time = '20:00'
  from public.my_course_support() where subject_id = (select sa from ws_ids)), '75 por ciento da Meet');
reset role;
select pg_temp.as_user('s5');
select pg_temp.expect((select count(*) from public.my_course_support()) = 0, 'sin compra no ve nada');
reset role;

-- ===================================================================== P6. Grupos
select pg_temp.as_user('s4');
select pg_temp.expect(pg_temp.hint('select public.create_study_group((select sa from ws_ids), ''Los de la 4'')') = 'needs_more', '25 por ciento no arma grupo');
reset role;
select pg_temp.as_user('s1');
select pg_temp.expect(pg_temp.hint('select public.create_study_group((select sa from ws_ids), ''ab'')') = 'invalid_name', 'nombre corto');
insert into ws_code select public.create_study_group((select sa from ws_ids), 'Los Mitocondrios');
select pg_temp.expect((select code ~ '^[A-HJKMNP-Z2-9]{8}$' from ws_code), 'código de ocho');
select pg_temp.expect(pg_temp.hint('select public.create_study_group((select sa from ws_ids), ''Otro grupo'')') = 'already_in_group', 'uno por materia');
select pg_temp.expect((select group_name = 'Los Mitocondrios' and group_is_mine and group_members = array['WS Ana']
  from public.my_course_support() where subject_id = (select sa from ws_ids)), 've su grupo');
reset role;
select pg_temp.as_user('s4');
select pg_temp.expect((select not already_member and my_coverage_pct = 25 and members = 1
  from public.study_group_preview((select lower(code) from ws_code))), 'vista previa sin alcanzar');
select pg_temp.expect(pg_temp.hint('select public.join_study_group((select code from ws_code))') = 'needs_more', 'no entra sin el porcentaje');
reset role;
select pg_temp.as_user('s2');
select pg_temp.expect(public.join_study_group((select code from ws_code)) = (select sa from ws_ids), 's2 entra');
select pg_temp.expect(public.join_study_group((select code from ws_code)) = (select sa from ws_ids), 'entrar dos veces no falla');
reset role;
select pg_temp.as_user('s3');
select public.join_study_group((select code from ws_code));
select pg_temp.expect((select group_members = array['WS Ana', 'WS Beto', 'Alumno'] from public.my_course_support()
  where subject_id = (select sa from ws_ids)), 'alias sin correo');
reset role;
-- Tope de tres. Un cuarto con nivel no entra
select public.grant_access(pg_temp.id('s5'), 'subject', pg_temp.id('SA'), now() - interval '1 day', now() + interval '60 days', 'migration');
select pg_temp.as_user('s5');
select pg_temp.expect(pg_temp.hint('select public.join_study_group((select code from ws_code))') = 'group_full', 'grupo lleno');
select pg_temp.expect(pg_temp.hint('select public.join_study_group(''ZZZZZZZZ'')') = 'not_found', 'código que no existe');
reset role;

-- ===================================================================== P7. El instructor pone el Meet del grupo
select pg_temp.as_user('ins');
select pg_temp.expect((select count(*) from public.staff_study_groups((select sa from ws_ids))) = 1, 've el grupo');
select public.staff_set_group_live((select id from public.staff_study_groups((select sa from ws_ids))), 'https://meet.google.com/xyz-abcd-efg', 2, '19:00');
reset role;
select pg_temp.as_user('s2');
select pg_temp.expect((select group_live_url = 'https://meet.google.com/xyz-abcd-efg' and group_live_weekday = 2 and group_live_time = '19:00' and group_live_minutes = 60
  from public.my_course_support() where subject_id = (select sa from ws_ids)), 'el grupo usa su Meet');
reset role;
select pg_temp.as_user('in2');
select pg_temp.expect(pg_temp.state('select public.staff_study_groups((select sa from ws_ids))') = '42501', 'otro instructor no ve los grupos');
reset role;

-- ===================================================================== P8. Salir y archivar
select pg_temp.as_user('s1');
select pg_temp.expect(public.leave_study_group((select sa from ws_ids)), 's1 sale');
reset role;
select pg_temp.as_user('s2');
select public.leave_study_group((select sa from ws_ids));
reset role;
select pg_temp.as_user('s3');
select public.leave_study_group((select sa from ws_ids));
reset role;
select pg_temp.expect((select archived_at is not null from public.study_groups where subject_id = pg_temp.id('SA')), 'vacío se archiva');
select pg_temp.as_user('s2');
select pg_temp.expect(public.create_study_group((select sa from ws_ids), 'Segundo intento') is not null, 'puede armar otro');
reset role;

rollback;
select 'TODAS LAS PRUEBAS DEL SEGUIMIENTO POR WHATSAPP Y GOOGLE MEET PASARON' as resultado;
