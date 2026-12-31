-- Pruebas del plazo de respuesta de 6 horas por omisión (20270215000007_support_reply_default.sql). Usuarios y catálogo
-- propios (prefijo sr) dentro de una transacción que se deshace al final
--   P1  permisos y forma. Una sola versión de cada función, misma firma y mismas columnas que lee la página de hoy
--   D1  un curso que nadie ha guardado sale con 6 y 6 para el admin y para su instructor, y leerlo no crea el renglón
--   D2  un renglón nuevo de la tabla nace con 6 y 6
--   G1  guardar sin plazo pone 6 y 6, y así lo ven el visitante y el alumno con acceso
--   G2  lo que alguien escribe se conserva tal cual, también 4 y 6
--   G3  guardar sin plazo encima de uno escrito no lo pisa y sí guarda lo demás. Si llega solo uno de los dos, el otro no
--       se mueve, y si quedan cruzados falla con su aviso y no guarda nada
--   G4  los topes de la tabla siguen, también con un solo plazo, y un plazo malo no cambia lo guardado
--   A1  el visitante, la sesión vacía, el alumno y otro instructor no leen ni guardan
--   R1  repetir la migración no toca ningún renglón guardado ni deja nada en la bitácora, y vuelve a dejar el valor por
--       omisión, la forma y los permisos
-- Una consulta no ve lo que escribe una función volátil llamada en la misma sentencia, por eso cada llamada que escribe
-- va en su propia sentencia y se lee después
\set ON_ERROR_STOP on

create or replace function pg_temp.id(k text) returns uuid language sql immutable as $$
  select md5('sr:' || k)::uuid
$$;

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

create or replace function pg_temp.state(stmt text) returns text language plpgsql as $$
begin
  execute stmt;
  return 'ok';
exception when others then
  return sqlstate;
end $$;

-- Código y hint del error, como 23514/invalid_reply_hours
create or replace function pg_temp.state_hint(stmt text) returns text language plpgsql as $$
declare
  v_hint text;
begin
  execute stmt;
  return 'ok';
exception when others then
  get stacked diagnostics v_hint = pg_exception_hint;
  return sqlstate || '/' || coalesce(v_hint, '');
end $$;

-- Guarda el seguimiento prendido con ese plazo y lo demás fijo. Corre con el rol de quien la llama
create or replace function pg_temp.save(k text, p_min integer, p_max integer) returns void language plpgsql as $$
begin
  perform public.staff_set_subject_support(pg_temp.id(k), true, '+525512345678', p_min, p_max, 'de 8 a 22 h', 50,
    null, null, null, null, 8, null);
end $$;

-- El plazo que ve el equipo, como 6-6
create or replace function pg_temp.seen(k text) returns text language sql as $$
  select x.reply_hours_min || '-' || x.reply_hours_max from public.staff_subject_support(pg_temp.id(k)) x
$$;

-- ===================================================================== Preparación, dentro de la transacción
begin;

insert into auth.users (id, email, raw_user_meta_data) values
  (pg_temp.id('adm'), 'sr-admin@x.mx', '{"alias":"SR Admin"}'),
  (pg_temp.id('ins'), 'sr-instructor@x.mx', '{"alias":"SR Instructor"}'),
  (pg_temp.id('in2'), 'sr-instructor2@x.mx', '{"alias":"SR Instructor 2"}'),
  (pg_temp.id('st'), 'sr-alumno@x.mx', '{"alias":"SR Ana"}');
update public.user_roles set role = 'admin' where user_id = pg_temp.id('adm');
update public.user_roles set role = 'instructor' where user_id in (pg_temp.id('ins'), pg_temp.id('in2'));

-- SA y SC son de ins, SB de in2. SA lleva una clase publicada para que el alumno tenga acceso
insert into public.subjects (id, slug, title, instructor_id, status, position) values
  (pg_temp.id('SA'), 'sr-materia-a', 'SR Materia A', pg_temp.id('ins'), 'published', 970),
  (pg_temp.id('SB'), 'sr-materia-b', 'SR Materia B', pg_temp.id('in2'), 'published', 971),
  (pg_temp.id('SC'), 'sr-materia-c', 'SR Materia C', pg_temp.id('ins'), 'published', 972);
insert into public.blocks (id, subject_id, slug, title, status, position) values
  (pg_temp.id('B1'), pg_temp.id('SA'), 'bloque-1', 'SR Bloque 1', 'published', 0);
insert into public.lessons (id, block_id, title, status, position, duration_seconds, is_free_sample) values
  (pg_temp.id('L1'), pg_temp.id('B1'), 'SR Clase 1', 'published', 0, 600, false);
select public.grant_access(pg_temp.id('st'), 'subject', pg_temp.id('SA'), now() - interval '1 day', now() + interval '60 days', 'migration');

-- ===================================================================== P1. Permisos y forma
-- En una función porque R1 lo vuelve a revisar después de repetir la migración
create or replace function pg_temp.check_shape(tag text) returns void language plpgsql as $$
declare
  r record;
  n integer := 0;
begin
  for r in
    select p.oid, p.oid::regprocedure::text as f, p.proacl, p.prosecdef,
      exists (select 1 from unnest(p.proconfig) c where c like 'search_path=%') as pinned
    from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
    where ns.nspname = 'public' and p.proname in ('staff_subject_support', 'staff_set_subject_support')
  loop
    n := n + 1;
    if r.proacl is null or exists (select 1 from aclexplode(r.proacl) a where a.grantee = 0) then
      raise exception 'FALLA %. public puede ejecutar %', tag, r.f;
    end if;
    if not r.prosecdef or not r.pinned then
      raise exception 'FALLA %. % no es security definer con search_path fijo', tag, r.f;
    end if;
    if has_function_privilege('anon', r.oid, 'execute') or has_function_privilege('service_role', r.oid, 'execute')
       or not has_function_privilege('authenticated', r.oid, 'execute') then
      raise exception 'FALLA %. % es solo para quien tiene sesión', tag, r.f;
    end if;
  end loop;
  if n <> 2 then raise exception 'FALLA %. Se esperaban 2 funciones y hay %', tag, n; end if;
  perform pg_temp.expect(
    pg_get_function_result('public.staff_subject_support(uuid)'::regprocedure) =
      'TABLE(active boolean, whatsapp_e164 text, reply_hours_min integer, reply_hours_max integer, service_hours text, '
      || 'live_threshold_pct integer, live_url text, live_weekday integer, live_time text, live_minutes integer, '
      || 'group_max integer, instructor_credential text, updated_at timestamp with time zone)',
    tag || '. La lectura cambió de columnas y la página de hoy las lee así');
  perform pg_temp.expect(
    pg_get_function_arguments('public.staff_set_subject_support(uuid, boolean, text, integer, integer, text, integer, text, integer, text, integer, integer, text)'::regprocedure) =
      'p_subject uuid, p_active boolean, p_whatsapp text, p_reply_min integer, p_reply_max integer, '
      || 'p_service_hours text, p_live_threshold integer, p_live_url text, p_live_weekday integer, p_live_time text, '
      || 'p_live_minutes integer, p_group_max integer, p_credential text',
    tag || '. El guardado cambió de parámetros y la página de hoy los manda por nombre');
  perform pg_temp.expect(
    not has_table_privilege('anon', 'public.subject_support', 'select')
    and not has_table_privilege('authenticated', 'public.subject_support', 'select')
    and not has_table_privilege('authenticated', 'public.subject_support', 'insert')
    and not has_table_privilege('authenticated', 'public.subject_support', 'update'),
    tag || '. La tabla sigue cerrada');
end $$;
select pg_temp.check_shape('P1');

-- ===================================================================== D1. Un curso que nadie ha guardado
select pg_temp.as_user('ins');
select pg_temp.expect(pg_temp.seen('SA') = '6-6', 'D1. El instructor ve 6 y 6 en su curso sin guardar');
select pg_temp.expect(
  (select not active and whatsapp_e164 is null and live_threshold_pct = 50 and live_minutes = 60 and group_max = 8
     and updated_at is null from public.staff_subject_support(pg_temp.id('SA'))),
  'D1. Lo demás de un curso sin guardar sale como antes');
reset role;
select pg_temp.as_user('adm');
select pg_temp.expect(pg_temp.seen('SA') = '6-6', 'D1. El admin ve 6 y 6 en un curso sin guardar');
reset role;
select pg_temp.expect(
  not exists (select 1 from public.subject_support where subject_id = pg_temp.id('SA')), 'D1. Leer no crea el renglón');

-- ===================================================================== D2. El valor por omisión de la tabla
insert into public.subject_support (subject_id) values (pg_temp.id('SC'));
select pg_temp.expect(
  (select reply_hours_min = 6 and reply_hours_max = 6 and not active from public.subject_support
    where subject_id = pg_temp.id('SC')),
  'D2. Un renglón nuevo nace apagado con 6 y 6');

-- ===================================================================== G1. Guardar sin plazo
select pg_temp.as_user('ins');
select pg_temp.save('SA', null, null);
select pg_temp.expect(pg_temp.seen('SA') = '6-6', 'G1. Guardar sin plazo pone 6 y 6');
reset role;
select pg_temp.expect(
  (select count(*) from public.admin_course_actions where action = 'support_set' and target_id = pg_temp.id('SA')::text) = 1,
  'G1. Guardar deja su renglón en la bitácora');
select pg_temp.as_anon();
select pg_temp.expect(
  (select active and reply_hours_min = 6 and reply_hours_max = 6 from public.public_course_support(pg_temp.id('SA'))),
  'G1. El visitante lee 6 horas');
select pg_temp.expect(
  (select to_jsonb(x)::text from public.public_course_support(pg_temp.id('SA')) x) not like '%5512345678%',
  'G1. El visitante no recibe el número');
reset role;
select pg_temp.as_user('st');
select pg_temp.expect(
  (select reply_hours_min = 6 and reply_hours_max = 6 from public.my_course_support() where subject_id = pg_temp.id('SA')),
  'G1. El alumno con acceso lee 6 horas');
reset role;

-- ===================================================================== G2. Lo escrito se conserva
select pg_temp.as_user('ins');
select pg_temp.save('SA', 4, 6);
select pg_temp.expect(pg_temp.seen('SA') = '4-6', 'G2. El instructor escribe 4 y 6 y así se queda');
reset role;
select pg_temp.as_user('adm');
select pg_temp.save('SA', 2, 12);
select pg_temp.expect(pg_temp.seen('SA') = '2-12', 'G2. El admin escribe 2 y 12 y así se queda');
reset role;
select pg_temp.as_anon();
select pg_temp.expect(
  (select reply_hours_min = 2 and reply_hours_max = 12 from public.public_course_support(pg_temp.id('SA'))),
  'G2. El visitante lee lo escrito');
reset role;

-- ===================================================================== G3. Un plazo vacío no pisa lo escrito
select pg_temp.as_user('adm');
select pg_temp.save('SA', null, null);
select pg_temp.expect(pg_temp.seen('SA') = '2-12', 'G3. Guardar sin plazo conserva el que tenía');
select pg_temp.save('SA', null, 8);
select pg_temp.expect(pg_temp.seen('SA') = '2-8', 'G3. Solo el máximo conserva el mínimo');
select pg_temp.save('SA', 3, null);
select pg_temp.expect(pg_temp.seen('SA') = '3-8', 'G3. Solo el mínimo conserva el máximo');
select pg_temp.save('SA', null, 3);
select pg_temp.expect(pg_temp.seen('SA') = '3-3', 'G3. Un máximo igual al mínimo guardado sí cabe');
select pg_temp.expect(
  pg_temp.state_hint('select pg_temp.save(''SA'', 10, null)') = '23514/invalid_reply_hours',
  'G3. Un mínimo arriba del máximo guardado falla con su aviso');
select pg_temp.expect(
  pg_temp.state_hint('select pg_temp.save(''SA'', null, 2)') = '23514/invalid_reply_hours',
  'G3. Un máximo abajo del mínimo guardado falla con su aviso');
select pg_temp.expect(pg_temp.seen('SA') = '3-3', 'G3. El plazo que nadie mandó no se movió');
-- SB no tiene renglón, así que el plazo que falta es 6
select pg_temp.expect(
  pg_temp.state_hint('select pg_temp.save(''SB'', null, 5)') = '23514/invalid_reply_hours',
  'G3. En un curso nuevo, un máximo abajo de 6 sin mínimo falla');
select pg_temp.expect(
  pg_temp.state_hint('select pg_temp.save(''SB'', 7, null)') = '23514/invalid_reply_hours',
  'G3. En un curso nuevo, un mínimo arriba de 6 sin máximo falla');
reset role;
select pg_temp.expect(
  not exists (select 1 from public.subject_support where subject_id = pg_temp.id('SB'))
  and not exists (select 1 from public.admin_course_actions
    where action = 'support_set' and target_id = pg_temp.id('SB')::text),
  'G3. Un guardado que falla no deja renglón ni bitácora');
select pg_temp.as_user('adm');
select pg_temp.save('SB', null, 9);
select pg_temp.expect(pg_temp.seen('SB') = '6-9', 'G3. En un curso nuevo el plazo que falta es 6');
reset role;
-- El instructor dueño apaga su seguimiento, borra el WhatsApp y cambia el horario sin mandar plazo
select pg_temp.as_user('ins');
select public.staff_set_subject_support(pg_temp.id('SA'), false, null, null, null, 'de 9 a 18 h', 50, null, null, null,
  null, 8, null);
reset role;
select pg_temp.expect(
  (select reply_hours_min = 3 and reply_hours_max = 3 and not active and whatsapp_e164 is null
     and service_hours = 'de 9 a 18 h' and updated_by = pg_temp.id('ins')
   from public.subject_support where subject_id = pg_temp.id('SA')),
  'G3. Sin plazo se conserva el escrito y lo demás sí se guarda');

-- ===================================================================== G4. Los topes siguen
select pg_temp.as_user('adm');
select pg_temp.expect(pg_temp.state('select pg_temp.save(''SA'', 0, 6)') = '23514', 'G4. Cero horas no pasa');
select pg_temp.expect(pg_temp.state('select pg_temp.save(''SA'', 6, 73)') = '23514', 'G4. Más de 72 horas no pasa');
select pg_temp.expect(pg_temp.state('select pg_temp.save(''SA'', 8, 6)') = '23514', 'G4. El mínimo no pasa del máximo');
select pg_temp.expect(pg_temp.state('select pg_temp.save(''SA'', null, 73)') = '23514', 'G4. Solo el máximo, fuera de tope');
select pg_temp.expect(pg_temp.state('select pg_temp.save(''SA'', 0, null)') = '23514', 'G4. Solo el mínimo, fuera de tope');
select pg_temp.expect(pg_temp.seen('SA') = '3-3', 'G4. Un plazo malo no cambia lo guardado');
reset role;

-- ===================================================================== A1. Quien no debe
select pg_temp.as_anon();
select pg_temp.expect(pg_temp.state('select pg_temp.seen(''SA'')') = '42501', 'A1. El visitante no lee');
select pg_temp.expect(pg_temp.state('select pg_temp.save(''SA'', 6, 6)') = '42501', 'A1. El visitante no guarda');
reset role;
select pg_temp.as_no_session();
select pg_temp.expect(pg_temp.state('select pg_temp.seen(''SA'')') = '28000', 'A1. Sin sesión no se lee');
select pg_temp.expect(pg_temp.state('select pg_temp.save(''SA'', 6, 6)') = '28000', 'A1. Sin sesión no se guarda');
reset role;
select pg_temp.as_user('st');
select pg_temp.expect(pg_temp.state('select pg_temp.seen(''SA'')') = '42501', 'A1. El alumno no lee lo del equipo');
select pg_temp.expect(pg_temp.state('select pg_temp.save(''SA'', 6, 6)') = '42501', 'A1. El alumno no guarda');
reset role;
select pg_temp.as_user('in2');
select pg_temp.expect(pg_temp.state('select pg_temp.seen(''SA'')') = '42501', 'A1. Otro instructor no lee');
select pg_temp.expect(pg_temp.state('select pg_temp.save(''SA'', 6, 6)') = '42501', 'A1. Otro instructor no guarda');
reset role;
select pg_temp.expect(
  (select reply_hours_min = 3 and reply_hours_max = 3 from public.subject_support where subject_id = pg_temp.id('SA')),
  'A1. Ningún intento ajeno cambió el plazo');

-- ===================================================================== R1. Repetir la migración
-- Con 4 y 6 y 2 y 12 ya escritos, que es lo que puede haber en la base real
select pg_temp.as_user('adm');
select pg_temp.save('SA', 4, 6);
select pg_temp.save('SB', 2, 12);
reset role;
create temp table sr_before as select to_jsonb(ss) as fila from public.subject_support ss;
create temp table sr_log as select count(*) as n from public.admin_course_actions;
-- Como si alguien hubiera regresado el valor por omisión de antes y abierto las funciones de más
alter table public.subject_support alter column reply_hours_min set default 4;
grant execute on function public.staff_subject_support(uuid) to anon, service_role;
\ir ../migrations/20270215000007_support_reply_default.sql
select pg_temp.expect(
  not exists (select fila from sr_before except select to_jsonb(ss) from public.subject_support ss)
  and not exists (select to_jsonb(ss) from public.subject_support ss except select fila from sr_before),
  'R1. La migración no toca lo ya guardado');
select pg_temp.expect((select n from sr_log) = (select count(*) from public.admin_course_actions),
  'R1. La migración no escribe en la bitácora');
select pg_temp.as_user('adm');
select pg_temp.expect(pg_temp.seen('SA') = '4-6' and pg_temp.seen('SB') = '2-12', 'R1. El panel sigue leyendo lo escrito');
reset role;
select pg_temp.check_shape('R1');
delete from public.subject_support where subject_id = pg_temp.id('SC');
insert into public.subject_support (subject_id) values (pg_temp.id('SC'));
select pg_temp.expect(
  (select reply_hours_min = 6 and reply_hours_max = 6 from public.subject_support where subject_id = pg_temp.id('SC')),
  'R1. Un renglón nuevo vuelve a nacer con 6 y 6');

rollback;
