-- Pruebas de las fechas importantes del alumno (migración 20270205000001_student_dates.sql). Usa usuarios y catálogo
-- propios (prefijo 7d) y todo va en una transacción que se deshace entera
--   P1  permisos y forma de la tabla y de las funciones, y repetir la migración no los cambia
--   V1  el visitante no ve ni hace nada, y sin sesión la respuesta es 28000
--   A1  el alumno guarda, edita y borra las suyas, y no ve ni toca las ajenas, ni por la función ni por la tabla
--   A2  nadie escribe directo en la tabla
--   A3  las validaciones del servidor, con su hint
--   A4  el tope de fechas por alumno
--   C1  la aceptación del nombre. Sin ella no se guarda una fecha visible, se guarda con su frase y su fecha, y al
--       retirarla el instructor vuelve a ver el alias
--   N1  el aviso de privacidad vigente. Sin aceptarlo no se guarda ni se corrige una fecha visible, y el instructor ve el
--       alias aunque el permiso del nombre siga dado. Una versión anterior o un texto que no es una versión no cuentan
--   F1  con la bandera studentDates apagada, borrada o mal escrita no se guarda ni se lee nada, y el alumno todavía puede
--       retirar su aceptación, borrar una fecha y leer su tabla
--   I1  el instructor ve las de sus alumnos con acceso vigente a su materia, por curso, unidad o clase, y nada más. Sale
--       el nombre completo de quien lo dio y aceptó que se vea, y si no su alias
--   I2  no ve las privadas, las de otra materia, las que no tienen materia, las de quien no tiene acceso, lo tiene
--       vencido, por empezar o quitado, las de una cuenta suspendida ni las de hace más de 30 días
--   I3  otro instructor no las ve, y pedir una materia ajena contesta igual que una que no existe
--   C2  una fecha visible que pasa a privada desaparece para el instructor en el momento
--   C3  si la materia cambia de instructor, el de antes deja de verlas y el nuevo las ve
--   C4  con otro dispositivo activo, o con un token sin session_id, ni el alumno ni el instructor leen ni cambian nada.
--       El instructor tampoco sin su segundo factor cuando se pide
--   C5  un alumno con acceso a todos los cursos y a ninguna materia no sale
--   I4  un alumno no usa la función del instructor
--   I5  lo próximo primero, y las páginas no repiten ni pierden renglones
--   D1  el admin lee las de una materia con la misma función y las mismas reglas, sin función propia
--   B0  Borrar mis datos quita todas las suyas y ninguna ajena, deja solo la constancia de la aceptación ya retirada, y otro borrado de events no quita nada
--   B1  al eliminar la cuenta se van sus fechas y sus aceptaciones, por la función del alumno, por la del admin y por el borrado de
--       la cuenta
-- Una consulta no ve lo que escribe una función volátil llamada en la misma sentencia, por eso cada llamada que escribe
-- va en su propia sentencia y se lee después. Cada bloque falla con un error si algo no cumple
\set ON_ERROR_STOP on

create or replace function pg_temp.id(k text) returns uuid language sql immutable as $$
  select md5('7d:' || k)::uuid
$$;

-- sid es el session_id del token. Sin él, el token no lo trae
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

-- El hint del error, o su código si no trae hint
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

-- La llamada de guardar, armada como texto para pasarla a state y a hint
create or replace function pg_temp.save(k text, s text, d date, n text default '', p boolean default false, i uuid default null,
  acc boolean default true)
returns text language sql as $$
  select format('select public.save_student_date(%L, %L, %L, %L, %L, %L, %L)', i, k,
    case when s is null then null else pg_temp.id(s) end, d, n, p, acc)
$$;

begin;

-- ===================================================================== Preparación, como dueño de la base
insert into auth.users (id, email, raw_user_meta_data) values
  (pg_temp.id('adm'), '7d-admin@x.mx', '{"alias":"7D Admin"}'),
  (pg_temp.id('in1'), '7d-instructor1@x.mx', '{"alias":"7D Instructor 1"}'),
  (pg_temp.id('in2'), '7d-instructor2@x.mx', '{"alias":"7D Instructor 2"}'),
  (pg_temp.id('u1'), '7d-alumno1@x.mx', '{"alias":"7D Ana"}'),
  (pg_temp.id('u2'), '7d-alumno2@x.mx', '{"alias":"7D Beto"}'),
  (pg_temp.id('u3'), '7d-sin-acceso@x.mx', '{"alias":"7D Sin acceso"}'),
  (pg_temp.id('u4'), '7d-vencido@x.mx', '{"alias":"7D Vencido"}'),
  (pg_temp.id('u5'), '7d-quitado@x.mx', '{"alias":"7D Quitado"}'),
  (pg_temp.id('u6'), '7d-suspendido@x.mx', '{"alias":"7D Suspendido"}'),
  (pg_temp.id('u7'), '7d-una-clase@x.mx', '{"alias":"7D Una clase"}'),
  (pg_temp.id('u8'), '7d-futuro@x.mx', '{"alias":"7D Por empezar"}'),
  (pg_temp.id('u9'), '7d-tope@x.mx', '{"alias":"7D Tope"}');
-- u1 dio su nombre completo, acepta más abajo que el instructor lo vea y sale con él. u7 lo dio pero no aceptó, y u2 no lo
-- dio. Los dos salen con su alias. El de u3 no debe salir nunca, no tiene acceso
update public.private_accounts set full_name = '7D Ana Prueba Gómez' where user_id = pg_temp.id('u1');
update public.private_accounts set full_name = 'NOMBRE OCULTO' where user_id in (pg_temp.id('u3'), pg_temp.id('u7'));
update public.user_roles set role = 'admin' where user_id = pg_temp.id('adm');
update public.user_roles set role = 'instructor' where user_id in (pg_temp.id('in1'), pg_temp.id('in2'));

-- La bandera prendida, y el aviso vigente aceptado por quienes guardan fechas visibles
insert into public.platform_settings (key, value) values ('feature_flags', '{"studentDates": true}')
  on conflict (key) do update set value = public.platform_settings.value || '{"studentDates": true}'::jsonb;
insert into public.privacy_acceptances (user_id, notice_version)
  select pg_temp.id(k), public.privacy_notice_current() from unnest(array['u1', 'u2', 'u7']) as k;

-- S1 y S2 de in1, S3 de in2, las tres publicadas. S4 de in1 en borrador
insert into public.subjects (id, slug, title, instructor_id, status, position) values
  (pg_temp.id('S1'), '7d-s1', '7D Bioquímica', pg_temp.id('in1'), 'published', 971),
  (pg_temp.id('S2'), '7d-s2', '7D Fisiología', pg_temp.id('in1'), 'published', 972),
  (pg_temp.id('S3'), '7d-s3', '7D Anatomía', pg_temp.id('in2'), 'published', 973),
  (pg_temp.id('S4'), '7d-s4', '7D Borrador', pg_temp.id('in1'), 'draft', 974);
insert into public.blocks (id, subject_id, slug, title, status, position) values
  (pg_temp.id('B1'), pg_temp.id('S1'), '7d-b1', '7D Unidad uno', 'published', 1);
insert into public.lessons (id, block_id, title, status, position, is_free_sample) values
  (pg_temp.id('L1'), pg_temp.id('B1'), '7D Clase uno', 'published', 1, false);

-- u1 todo S1. u2 la unidad de S1 y todo S3. u7 una clase de S1. u6 todo S1 y suspendido. u3 nada
select public.grant_access(pg_temp.id(k), 'subject', pg_temp.id('S1'), now() - interval '10 days', now() + interval '200 days', 'migration')
  from unnest(array['u1', 'u6', 'u5']) as k;
select public.grant_access(pg_temp.id('u2'), 'block', pg_temp.id('B1'), now() - interval '10 days', now() + interval '200 days', 'migration');
select public.grant_access(pg_temp.id('u2'), 'subject', pg_temp.id('S3'), now() - interval '10 days', now() + interval '200 days', 'migration');
select public.grant_access(pg_temp.id('u7'), 'lesson', pg_temp.id('L1'), now() - interval '10 days', now() + interval '200 days', 'migration');
select public.grant_access(pg_temp.id('u4'), 'subject', pg_temp.id('S1'), now() - interval '20 days', now() - interval '1 day', 'migration');
select public.grant_access(pg_temp.id('u8'), 'subject', pg_temp.id('S1'), now() + interval '5 days', now() + interval '200 days', 'migration');
update public.access_grants set revoked_at = now(), revoke_reason = 'other' where user_id = pg_temp.id('u5');
insert into public.account_suspensions (user_id, origin, reason, suspended_by)
  values (pg_temp.id('u6'), 'admin', 'Motivo de prueba', pg_temp.id('adm'));

-- El día de hoy de la plataforma, legible con cualquier rol
create temp table d7 on commit drop as select public.student_dates_today() as hoy;
grant select on d7 to authenticated, anon;

-- ===================================================================== P1. Permisos y forma
do $$
declare
  r record;
  n integer := 0;
  v_session constant text[] := array['my_student_dates', 'my_student_dates_consent',
    'withdraw_student_dates_consent', 'save_student_date', 'delete_student_date',
    'instr_student_dates'];
  v_internal constant text[] := array['student_dates_today', 'student_dates_gate', 'student_dates_shown', 'admin_panel_flags',
    'student_dates_clear_on_erase', 'student_dates_enabled', 'privacy_notice_current', 'privacy_notice_accepted'];
begin
  for r in
    select p.oid::regprocedure::text as f, p.proname::text as name, p.proacl, p.prosecdef, p.proconfig
    from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
    where ns.nspname = 'public' and p.proname = any (v_session || v_internal)
  loop
    n := n + 1;
    if r.proacl is null or exists (select 1 from aclexplode(r.proacl) a where a.grantee = 0) then
      raise exception 'FALLA P1. public puede ejecutar %', r.f;
    end if;
    if has_function_privilege('anon', r.f, 'execute') then
      raise exception 'FALLA P1. anon puede ejecutar %', r.f;
    end if;
    if has_function_privilege('authenticated', r.f, 'execute') <> (r.name = any (v_session)) then
      raise exception 'FALLA P1. authenticated tiene un permiso equivocado en %', r.f;
    end if;
    if has_function_privilege('service_role', r.f, 'execute') then
      raise exception 'FALLA P1. service_role puede ejecutar %', r.f;
    end if;
    if not coalesce('search_path=public, pg_temp' = any (r.proconfig), false) then
      raise exception 'FALLA P1. % no tiene search_path fijo', r.f;
    end if;
    if r.name <> all (array['student_dates_today', 'admin_panel_flags', 'privacy_notice_current']) and not r.prosecdef then
      raise exception 'FALLA P1. % no es security definer', r.f;
    end if;
  end loop;
  if n <> 14 then raise exception 'FALLA P1. Se esperaban 14 funciones y hay %', n; end if;
end $$;
select pg_temp.expect(
  (select c.relrowsecurity from pg_class c where c.oid = 'public.student_dates'::regclass)
  and has_table_privilege('authenticated', 'public.student_dates', 'select')
  and not has_table_privilege('authenticated', 'public.student_dates', 'insert')
  and not has_table_privilege('authenticated', 'public.student_dates', 'update')
  and not has_table_privilege('authenticated', 'public.student_dates', 'delete')
  and not has_table_privilege('authenticated', 'public.student_dates', 'truncate')
  and not has_table_privilege('anon', 'public.student_dates', 'select')
  and not has_table_privilege('service_role', 'public.student_dates', 'select')
  and (select count(*) = 1 from pg_policies where schemaname = 'public' and tablename = 'student_dates'),
  'P1. La tabla quedó sin seguridad por fila o con permisos de más');
select pg_temp.expect(
  (select c.relrowsecurity from pg_class c where c.oid = 'public.student_dates_consents'::regclass)
  and not has_table_privilege('authenticated', 'public.student_dates_consents', 'select, insert, update, delete, truncate')
  and not has_table_privilege('anon', 'public.student_dates_consents', 'select, insert, update, delete, truncate')
  and not has_table_privilege('service_role', 'public.student_dates_consents', 'select, insert, update, delete, truncate'),
  'P1. La tabla de aceptaciones quedó abierta');
-- El instructor nunca recibe una columna que identifique la cuenta
select pg_temp.expect(
  (select bool_and(pg_get_function_result(p.oid)
      = 'TABLE(student_name text, subject_id uuid, subject_title text, kind text, day date, note text)')
    from pg_proc p where p.pronamespace = 'public'::regnamespace
      and p.proname in ('instr_student_dates', 'student_dates_shown')),
  'P1. Una función de los paneles devuelve columnas que no debe');
select pg_temp.expect('studentDates' = any (public.admin_panel_flags())
  and cardinality(public.admin_panel_flags()) = 27, 'P1. La lista de banderas del panel perdió o ganó de más');

create temp table d7acl on commit drop as
  select p.oid, p.proacl from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
  where ns.nspname = 'public' and (p.proname like '%student_date%' or p.proname like 'privacy_notice%' or p.proname = 'admin_panel_flags');
\ir ../migrations/20270205000001_student_dates.sql
select pg_temp.expect(
  not exists (select 1 from d7acl a left join pg_proc p on p.oid = a.oid where p.oid is null or p.proacl::text is distinct from a.proacl::text)
  and (select count(*) = 1 from pg_policies where schemaname = 'public' and tablename = 'student_dates'),
  'P1. Repetir la migración cambió los permisos');

-- ===================================================================== V1. Visitante y sin sesión
do $$
declare
  c text;
  r text;
  v_calls constant text[] := array[
    'select * from public.my_student_dates()',
    'select public.my_student_dates_consent()',
    'select public.withdraw_student_dates_consent()',
    pg_temp.save('partial', 'S1', (select hoy + 5 from d7)),
    format('select public.delete_student_date(%L)', pg_temp.id('x')),
    'select * from public.instr_student_dates()'];
begin
  perform pg_temp.as_anon();
  foreach c in array v_calls || array['select * from public.student_dates'] loop
    r := pg_temp.state(c);
    perform pg_temp.expect(r = '42501', format('V1. El visitante debía recibir 42501 en %s y recibió %s', c, r));
  end loop;
  execute 'reset role';
  perform pg_temp.as_no_session();
  foreach c in array v_calls loop
    r := pg_temp.state(c);
    perform pg_temp.expect(r = '28000', format('V1. Sin sesión debía recibir 28000 en %s y recibió %s', c, r));
  end loop;
  execute 'reset role';
end $$;

-- ===================================================================== A1. El alumno y sus fechas
create temp table d7ids (k text primary key, id uuid) on commit drop;
grant select, insert on d7ids to authenticated;

select pg_temp.as_user('u1');
insert into d7ids select 'parcial', public.save_student_date(null, 'partial', pg_temp.id('S1'), (select hoy + 20 from d7), E'  Temas 1 a 4,\n <b>enzimas</b>  ', false, true);
insert into d7ids select 'privada', public.save_student_date(null, 'ordinary', pg_temp.id('S1'), (select hoy + 40 from d7), 'SECRETA', true);
insert into d7ids select 'otra', public.save_student_date(null, 'other', null, (select hoy + 3 from d7), 'SIN MATERIA', false);
insert into d7ids select 'ajena-a-in1', public.save_student_date(null, 'partial', pg_temp.id('S3'), (select hoy + 9 from d7), 'DE ANATOMIA', false);
select pg_temp.expect(
  (select array_agg(kind || ':' || coalesce(subject_title, '-') || ':' || is_private::text order by day) from public.my_student_dates())
    = array['other:-:false', 'partial:7D Anatomía:false', 'partial:7D Bioquímica:false', 'ordinary:7D Bioquímica:true'],
  'A1. El alumno no ve sus fechas completas y en orden');
-- La nota queda en un renglón y tal cual, como texto
select pg_temp.expect(
  (select note = 'Temas 1 a 4, <b>enzimas</b>' from public.my_student_dates() where id = (select id from d7ids where k = 'parcial')),
  'A1. La nota no se guardó como texto limpio');
select pg_temp.expect((select count(*) = 4 from public.student_dates), 'A1. Por la tabla el alumno no ve exactamente las suyas');
reset role;

-- Otro alumno no las ve ni las toca
select pg_temp.as_user('u2');
select pg_temp.expect((select count(*) = 0 from public.my_student_dates())
  and (select count(*) = 0 from public.student_dates), 'A1. Un alumno ve fechas ajenas');
select pg_temp.expect(
  pg_temp.hint(format('select public.delete_student_date(%L)', (select id from d7ids where k = 'parcial'))) = 'not_found'
  and pg_temp.hint(pg_temp.save('partial', 'S1', (select hoy + 21 from d7), 'x', false, (select id from d7ids where k = 'parcial'))) = 'not_found'
  and pg_temp.hint(format('select public.delete_student_date(%L)', pg_temp.id('no-existe'))) = 'not_found',
  'A1. Un alumno pudo tocar una fecha ajena, o la respuesta delata que existe');
reset role;
-- Tampoco un instructor ni el admin por la tabla
select pg_temp.as_user('in1');
select pg_temp.expect((select count(*) = 0 from public.student_dates), 'A1. Un instructor lee la tabla directo');
reset role;
select pg_temp.as_user('adm');
select pg_temp.expect((select count(*) = 0 from public.student_dates), 'A1. El admin lee la tabla directo');
reset role;

-- Editar la propia, y borrar
select pg_temp.as_user('u1');
select public.save_student_date((select id from d7ids where k = 'parcial'), 'extraordinary', pg_temp.id('S1'), (select hoy + 22 from d7), 'Cambió', false);
select pg_temp.expect(
  (select kind = 'extraordinary' and day = (select hoy + 22 from d7) and note = 'Cambió' and not is_private
    from public.my_student_dates() where id = (select id from d7ids where k = 'parcial'))
  and (select count(*) = 4 from public.my_student_dates()), 'A1. Editar no cambió la fecha o creó otra');
select public.save_student_date((select id from d7ids where k = 'parcial'), 'partial', pg_temp.id('S1'), (select hoy + 20 from d7), 'Temas <i>1</i>', false);
select public.delete_student_date((select id from d7ids where k = 'otra'));
select pg_temp.expect((select count(*) = 3 from public.my_student_dates()), 'A1. Borrar no quitó la fecha');
-- Otra sin materia, para ver que nadie más la recibe
select public.save_student_date(null, 'other', null, (select hoy + 3 from d7), 'SIN MATERIA', false);

-- ===================================================================== A2. Nadie escribe directo
select pg_temp.expect(
  pg_temp.state(format('insert into public.student_dates (user_id, kind, subject_id, day) values (%L, ''partial'', %L, current_date)',
    pg_temp.id('u1'), pg_temp.id('S1'))) = '42501'
  and pg_temp.state('update public.student_dates set is_private = false') = '42501'
  and pg_temp.state('delete from public.student_dates') = '42501'
  and pg_temp.state('select * from public.student_dates_shown(array[]::uuid[], 10, 0)') = '42501',
  'A2. Se puede escribir directo en la tabla o usar la ayuda interna');

-- ===================================================================== A3. Validaciones
select pg_temp.expect(pg_temp.hint(pg_temp.save('quiz', 'S1', (select hoy + 5 from d7))) = 'invalid_kind', 'A3. Acepta un tipo que no existe');
select pg_temp.expect(pg_temp.hint(pg_temp.save(null, 'S1', (select hoy + 5 from d7))) = 'invalid_kind', 'A3. Acepta una fecha sin tipo');
select pg_temp.expect(pg_temp.hint(pg_temp.save('partial', null, (select hoy + 5 from d7))) = 'subject_required', 'A3. Acepta un parcial sin materia');
select pg_temp.expect(pg_temp.hint(pg_temp.save('partial', 'S4', (select hoy + 5 from d7))) = 'invalid_subject', 'A3. Acepta un curso en borrador');
select pg_temp.expect(pg_temp.hint(pg_temp.save('other', 'no-existe', (select hoy + 5 from d7))) = 'invalid_subject', 'A3. Acepta un curso que no existe');
select pg_temp.expect(pg_temp.hint(pg_temp.save('partial', 'S1', null)) = 'invalid_day', 'A3. Acepta una fecha sin día');
select pg_temp.expect(pg_temp.hint(pg_temp.save('partial', 'S1', (select hoy + 732 from d7))) = 'invalid_day'
  and pg_temp.hint(pg_temp.save('partial', 'S1', (select hoy - 367 from d7))) = 'invalid_day', 'A3. Acepta un día muy lejano');
select pg_temp.expect(pg_temp.hint(pg_temp.save('partial', 'S1', (select hoy + 5 from d7), repeat('a', 141))) = 'invalid_note', 'A3. Acepta una nota de 141');
select pg_temp.expect(pg_temp.hint(pg_temp.save('partial', 'S1', (select hoy + 5 from d7), 'a' || chr(8238) || 'b')) = 'invalid_note'
  and pg_temp.hint(pg_temp.save('partial', 'S1', (select hoy + 5 from d7), 'a' || chr(7) || 'b')) = 'invalid_note', 'A3. Acepta caracteres que engañan');
select pg_temp.expect(
  (select bool_and(pg_temp.hint(pg_temp.save('partial', 'S1', (select hoy + 5 from d7), 'a' || chr(c) || 'b')) = 'invalid_note')
    from unnest(array[8203, 8206, 8207, 8288, 65279]) c), 'A3. Acepta caracteres invisibles');
select pg_temp.expect(pg_temp.hint(pg_temp.save('partial', 'S1', (select hoy + 5 from d7), '', null)) = 'invalid_private', 'A3. Acepta no decir quién la ve');
select pg_temp.expect(
  (select not a.atthasdef and a.attnotnull from pg_attribute a
    where a.attrelid = 'public.student_dates'::regclass and a.attname = 'is_private'),
  'A3. La tabla decide sola quién ve una fecha');
select pg_temp.expect(pg_temp.hint(pg_temp.save('partial', 'S1', (select hoy + 20 from d7))) = 'duplicate', 'A3. Repite el mismo examen el mismo día');
select pg_temp.expect((select count(*) = 4 from public.my_student_dates()), 'A3. Algo que se rechazó quedó guardado');
reset role;

-- ===================================================================== A4. Tope
insert into public.student_dates (user_id, kind, day, note, is_private)
  select pg_temp.id('u9'), 'other', (select hoy from d7), n::text, true from generate_series(1, 99) n;
select pg_temp.as_user('u9');
select public.save_student_date(null, 'other', null, (select hoy + 1 from d7), 'la cien', true);
select pg_temp.expect(pg_temp.hint(pg_temp.save('other', null, (select hoy + 1 from d7))) = 'too_many', 'A4. Se pasa del tope');
-- Con el tope lleno todavía se puede editar
select pg_temp.expect(pg_temp.state(pg_temp.save('other', null, (select hoy + 2 from d7), 'editada', true,
  (select id from public.my_student_dates() where note = 'la cien'))) = 'ok', 'A4. Con el tope lleno no deja editar');
reset role;

-- ===================================================================== I1 e I2. Lo que ve el instructor
-- Escribe el dueño de la base, porque hay fechas viejas y de cuentas sin acceso
insert into public.student_dates (user_id, kind, subject_id, day, note, is_private) values
  (pg_temp.id('u2'), 'partial', pg_temp.id('S1'), (select hoy + 20 from d7), 'nota beto', false),
  (pg_temp.id('u2'), 'partial', pg_temp.id('S2'), (select hoy + 20 from d7), 'BETO SIN ACCESO A S2', false),
  (pg_temp.id('u2'), 'partial', pg_temp.id('S3'), (select hoy + 6 from d7), 'beto anatomia', false),
  (pg_temp.id('u7'), 'ordinary', pg_temp.id('S1'), (select hoy from d7), 'nota clase', false),
  (pg_temp.id('u7'), 'partial', pg_temp.id('S1'), (select hoy - 30 from d7), 'hace treinta', false),
  (pg_temp.id('u7'), 'partial', pg_temp.id('S1'), (select hoy - 31 from d7), 'VIEJA', false),
  (pg_temp.id('u7'), 'partial', pg_temp.id('S1'), (select hoy - 2 from d7), 'hace dos', false),
  (pg_temp.id('u3'), 'partial', pg_temp.id('S1'), (select hoy + 20 from d7), 'SIN ACCESO', false),
  (pg_temp.id('u4'), 'partial', pg_temp.id('S1'), (select hoy + 20 from d7), 'VENCIDO', false),
  (pg_temp.id('u5'), 'partial', pg_temp.id('S1'), (select hoy + 20 from d7), 'QUITADO', false),
  (pg_temp.id('u6'), 'partial', pg_temp.id('S1'), (select hoy + 20 from d7), 'SUSPENDIDO', false),
  (pg_temp.id('u8'), 'partial', pg_temp.id('S1'), (select hoy + 20 from d7), 'POR EMPEZAR', false);

select pg_temp.as_user('in1');
select pg_temp.expect(
  (select array_agg(student_name || '|' || subject_title || '|' || note order by note) from public.instr_student_dates())
    = (select array_agg(x order by split_part(x, '|', 3)) from unnest(array[
      '7D Ana Prueba Gómez|7D Bioquímica|Temas <i>1</i>', '7D Beto|7D Bioquímica|nota beto', '7D Una clase|7D Bioquímica|nota clase',
      '7D Una clase|7D Bioquímica|hace treinta', '7D Una clase|7D Bioquímica|hace dos']) x),
  'I1. El instructor no ve exactamente las fechas de sus alumnos con acceso vigente');
select pg_temp.expect(
  (select count(*) = 5 from public.instr_student_dates(pg_temp.id('S1')))
  and (select count(*) = 0 from public.instr_student_dates(pg_temp.id('S2'))), 'I2. Con una materia elegida ve de más o de menos');
select pg_temp.expect(
  not exists (select 1 from public.instr_student_dates() r where r::text ~ 'SECRETA|SIN MATERIA|DE ANATOMIA|SIN ACCESO|VENCIDO|QUITADO|SUSPENDIDO|POR EMPEZAR|VIEJA|NOMBRE OCULTO')
  and not exists (select 1 from public.instr_student_dates() r, unnest(array['u1', 'u2', 'u7']) k where r::text like '%' || pg_temp.id(k)::text || '%')
  and not exists (select 1 from public.instr_student_dates() r where r::text like '%@%'),
  'I2. Se escapó una fecha privada, ajena o de quien no tiene acceso, o un dato que identifica la cuenta');

-- ===================================================================== I3. Materia ajena
select pg_temp.expect(
  pg_temp.hint(format('select * from public.instr_student_dates(%L)', pg_temp.id('S3'))) = 'not_found'
  and pg_temp.hint(format('select * from public.instr_student_dates(%L)', pg_temp.id('no-existe'))) = 'not_found',
  'I3. Una materia ajena no contesta igual que una que no existe');

-- ===================================================================== I5. Orden y páginas
select pg_temp.expect(
  (select array_agg(note order by n) from (
    select r.note, row_number() over () as n from public.instr_student_dates() r) q)
    = array['nota clase', 'Temas <i>1</i>', 'nota beto', 'hace dos', 'hace treinta'], 'I5. No sale lo próximo primero');
select pg_temp.expect(
  (select array_agg(note) from public.instr_student_dates(null, 2, 0)) = array['nota clase', 'Temas <i>1</i>']
  and (select array_agg(note) from public.instr_student_dates(null, 2, 2)) = array['nota beto', 'hace dos']
  and (select array_agg(note) from public.instr_student_dates(null, 2, 4)) = array['hace treinta'],
  'I5. Las páginas repiten o pierden renglones');
reset role;

-- in2 solo ve lo de S3, y ahí solo a quien tiene acceso. u1 no lo tiene
select pg_temp.as_user('in2');
select pg_temp.expect(
  (select array_agg(note) from public.instr_student_dates()) = array['beto anatomia'], 'I3. Otro instructor ve de más o de menos');
reset role;

-- Quitar el acceso las esconde en el momento
savepoint s;
update public.access_grants set revoked_at = now(), revoke_reason = 'other' where user_id = pg_temp.id('u1');
select pg_temp.as_user('in1');
select pg_temp.expect(not exists (select 1 from public.instr_student_dates() where student_name like '7D Ana%'), 'I2. Sin acceso sigue saliendo');
rollback to savepoint s;

-- ===================================================================== N1. El aviso de privacidad vigente
savepoint n1;
delete from public.privacy_acceptances where user_id = pg_temp.id('u1');
insert into public.privacy_acceptances (user_id, notice_version) values
  (pg_temp.id('u1'), '2026-12-15b'), (pg_temp.id('u1'), 'zz'), (pg_temp.id('u1'), 'barrera-v1');
select pg_temp.as_user('in1');
select pg_temp.expect(
  exists (select 1 from public.instr_student_dates() where student_name = '7D Ana' and note = 'Temas <i>1</i>')
  and not exists (select 1 from public.instr_student_dates() r where r::text like '%Ana Prueba%'),
  'N1. El instructor ve el nombre de quien no ha aceptado el aviso vigente');
reset role;
select pg_temp.as_user('u1');
select pg_temp.expect(
  pg_temp.hint(pg_temp.save('ordinary', 'S1', (select hoy + 60 from d7), 'n1 visible')) = 'notice_required'
  and pg_temp.hint(pg_temp.save('partial', 'S1', (select hoy + 20 from d7), 'n1 corregida', false,
    (select id from d7ids where k = 'parcial'))) = 'notice_required',
  'N1. Se guarda una fecha visible sin el aviso vigente aceptado');
select pg_temp.expect(
  pg_temp.state(pg_temp.save('ordinary', 'S1', (select hoy + 61 from d7), 'n1 privada', true)) = 'ok'
  and pg_temp.state(pg_temp.save('other', null, (select hoy + 61 from d7), 'n1 sin materia')) = 'ok',
  'N1. Una fecha que ningún instructor ve no debía pedir el aviso');
-- Acepta el vigente, como lo hace la página. Ya guarda, y su nombre vuelve porque nunca retiró el permiso
insert into public.privacy_acceptances (user_id, notice_version) values (pg_temp.id('u1'), '2026-12-22');
select pg_temp.expect(pg_temp.state(pg_temp.save('ordinary', 'S1', (select hoy + 60 from d7), 'n1 visible')) = 'ok',
  'N1. Con el aviso vigente aceptado no deja guardar');
reset role;
select pg_temp.as_user('in1');
select pg_temp.expect(
  (select count(*) = 2 from public.instr_student_dates() where student_name = '7D Ana Prueba Gómez'),
  'N1. Con el aviso vigente aceptado no sale el nombre');
reset role;
-- Una versión más nueva también cuenta, y una más vieja sola no
select pg_temp.expect(not public.privacy_notice_accepted(pg_temp.id('u3')), 'N1. Cuenta como aceptado sin haberlo aceptado');
insert into public.privacy_acceptances (user_id, notice_version) values (pg_temp.id('u3'), '2026-12-22b');
select pg_temp.expect(public.privacy_notice_accepted(pg_temp.id('u3')), 'N1. Una versión más nueva no cuenta');
rollback to savepoint n1;

-- ===================================================================== F1. La bandera apagada
savepoint f1;
do $$
declare
  v_value jsonb;
  c text;
  r text;
begin
  foreach v_value in array array['{"studentDates": false}', '{}', '{"studentDates": "tal vez"}']::jsonb[] loop
    update public.platform_settings set value = (value - 'studentDates') || v_value where key = 'feature_flags';
    perform pg_temp.as_user('u1');
    foreach c in array array[
      'select * from public.my_student_dates()',
      'select public.my_student_dates_consent()',
      pg_temp.save('partial', 'S1', (select hoy + 70 from d7)),
      pg_temp.save('other', null, (select hoy + 70 from d7), '', true)] loop
      r := pg_temp.state(c);
      perform pg_temp.expect(r = '0A000', format('F1. Con %s debía recibir 0A000 en %s y recibió %s', v_value, c, r));
    end loop;
    execute 'reset role';
    perform pg_temp.as_user('in1');
    r := pg_temp.state('select * from public.instr_student_dates()');
    perform pg_temp.expect(r = '0A000', format('F1. Con %s el instructor debía recibir 0A000 y recibió %s', v_value, r));
    execute 'reset role';
  end loop;
end $$;
select pg_temp.as_user('u1');
select pg_temp.expect((select count(*) = 4 from public.student_dates), 'F1. Apagada, el alumno no puede descargar sus fechas');
select public.withdraw_student_dates_consent();
select public.delete_student_date((select id from d7ids where k = 'parcial'));
select pg_temp.expect((select count(*) = 3 from public.student_dates), 'F1. Apagada, el alumno no puede borrar una fecha');
reset role;
select pg_temp.expect((select bool_and(withdrawn_at is not null) from public.student_dates_consents
  where user_id = pg_temp.id('u1')), 'F1. Apagada, el alumno no puede retirar su aceptación');
rollback to savepoint f1;

-- ===================================================================== C1. La aceptación del nombre
savepoint c1;
update public.private_accounts set full_name = '7D Beto Completo' where user_id = pg_temp.id('u2');
select pg_temp.as_user('u2');
select pg_temp.expect(public.my_student_dates_consent() is null, 'C1. Hay una aceptación que nadie dio');
-- Sin aceptar no se guarda, ni diciendo que no, ni mandando null, ni omitiendo el dato
select pg_temp.expect(
  pg_temp.hint(pg_temp.save('ordinary', 'S1', (select hoy + 50 from d7), 'sin aceptar', false, null, false)) = 'consent_required'
  and pg_temp.hint(pg_temp.save('ordinary', 'S1', (select hoy + 50 from d7), 'sin aceptar', false, null, null)) = 'consent_required'
  and pg_temp.hint(format('select public.save_student_date(null, ''ordinary'', %L, %L, '''', false)',
    pg_temp.id('S1'), (select hoy + 50 from d7))) = 'consent_required',
  'C1. Se guarda una fecha visible sin aceptación');
select pg_temp.expect(not exists (select 1 from public.my_student_dates() where day = (select hoy + 50 from d7))
  and public.my_student_dates_consent() is null, 'C1. Lo rechazado dejó algo');
-- Una privada o una sin materia no la piden, y aunque llegue marcada no la registran
select public.save_student_date(null, 'ordinary', pg_temp.id('S1'), (select hoy + 51 from d7), 'c1 privada', true, true);
select public.save_student_date(null, 'other', null, (select hoy + 51 from d7), 'c1 sin materia', false, true);
select pg_temp.expect(public.my_student_dates_consent() is null, 'C1. Una fecha que nadie ve registró una aceptación');
-- Corregir una que ya estaba visible para esa materia no la pide
select public.save_student_date((select id from public.my_student_dates() where note = 'nota beto'), 'partial', pg_temp.id('S1'),
  (select hoy + 20 from d7), 'nota beto', false, false);
-- Pasarla de privada a visible sí, y cambiarla de materia también. Va en otro día, porque ya tiene un parcial de S2 ese día
select pg_temp.expect(
  pg_temp.hint(pg_temp.save('ordinary', 'S1', (select hoy + 51 from d7), 'c1 privada', false,
    (select id from public.my_student_dates() where note = 'c1 privada'), false)) = 'consent_required'
  and pg_temp.hint(pg_temp.save('partial', 'S2', (select hoy + 21 from d7), 'nota beto', false,
    (select id from public.my_student_dates() where note = 'nota beto'), false)) = 'consent_required',
  'C1. Una fecha se vuelve visible sin aceptación');
reset role;
select pg_temp.as_user('in1');
select pg_temp.expect(
  exists (select 1 from public.instr_student_dates() where student_name = '7D Beto' and note = 'nota beto')
  and not exists (select 1 from public.instr_student_dates() r where r::text like '%Beto Completo%'),
  'C1. Sin aceptación el instructor ve el nombre completo');
reset role;

-- Acepta al guardar. Queda con su frase y su fecha, y vale para todas sus visibles
select pg_temp.as_user('u2');
select public.save_student_date(null, 'ordinary', pg_temp.id('S1'), (select hoy + 52 from d7), 'c1 visible', false, true);
select pg_temp.expect(public.my_student_dates_consent() = now(), 'C1. La aceptación no quedó con su fecha');
select public.save_student_date(null, 'ordinary', pg_temp.id('S1'), (select hoy + 53 from d7), 'c1 segunda', false);
reset role;
select pg_temp.expect(
  (select count(*) = 1 and bool_and(withdrawn_at is null
      and phrase = 'Acepto que el instructor de la materia vea esta fecha con mi nombre completo')
    from public.student_dates_consents where user_id = pg_temp.id('u2')), 'C1. La aceptación no quedó una sola vez y con su frase');
select pg_temp.as_user('in1');
select pg_temp.expect(
  (select count(*) = 3 and bool_and(student_name = '7D Beto Completo') from public.instr_student_dates() where note in ('nota beto', 'c1 visible', 'c1 segunda'))
  and not exists (select 1 from public.instr_student_dates() where note = 'c1 privada'),
  'C1. Con aceptación no sale el nombre completo');
reset role;

-- La retira. Las fechas siguen, con el alias, y la de otro alumno no cambia
select pg_temp.as_user('u2');
select public.withdraw_student_dates_consent();
select public.withdraw_student_dates_consent();
select pg_temp.expect(public.my_student_dates_consent() is null, 'C1. La aceptación sigue después de retirarla');
select pg_temp.expect(pg_temp.hint(pg_temp.save('ordinary', 'S1', (select hoy + 54 from d7), '', false, null, false)) = 'consent_required',
  'C1. Después de retirarla no se vuelve a pedir');
reset role;
select pg_temp.expect(
  (select count(*) = 1 and bool_and(withdrawn_at is not null) from public.student_dates_consents where user_id = pg_temp.id('u2')),
  'C1. No quedó cuándo se retiró');
select pg_temp.as_user('in1');
select pg_temp.expect(
  (select count(*) = 3 and bool_and(student_name = '7D Beto') from public.instr_student_dates() where note in ('nota beto', 'c1 visible', 'c1 segunda'))
  and not exists (select 1 from public.instr_student_dates() r where r::text like '%Beto Completo%')
  and exists (select 1 from public.instr_student_dates() where student_name = '7D Ana Prueba Gómez'),
  'C1. Al retirarla sigue saliendo el nombre completo, o cambió el de otro alumno');
reset role;
-- La puede volver a dar, y queda otra fila
select pg_temp.as_user('u2');
select public.save_student_date(null, 'ordinary', pg_temp.id('S1'), (select hoy + 54 from d7), 'c1 otra vez', false, true);
reset role;
select pg_temp.expect((select count(*) = 2 from public.student_dates_consents where user_id = pg_temp.id('u2')), 'C1. No se puede volver a aceptar');
rollback to savepoint c1;

-- ===================================================================== C2. De visible a privada
savepoint c2;
select pg_temp.as_user('u1');
select public.save_student_date((select id from d7ids where k = 'parcial'), 'partial', pg_temp.id('S1'), (select hoy + 20 from d7), 'Temas <i>1</i>', true);
reset role;
select pg_temp.as_user('in1');
select pg_temp.expect(
  (select count(*) = 4 from public.instr_student_dates())
  and (select count(*) = 4 from public.instr_student_dates(pg_temp.id('S1')))
  and not exists (select 1 from public.instr_student_dates() r where r::text ~ 'Ana|Temas'),
  'C2. Una fecha que pasó a privada le sigue saliendo al instructor');
reset role;
select pg_temp.as_user('u1');
select pg_temp.expect((select is_private from public.my_student_dates() where id = (select id from d7ids where k = 'parcial')),
  'C2. Su dueño ya no la ve, o no quedó privada');
reset role;
rollback to savepoint c2;

-- ===================================================================== C3. La materia cambia de instructor
savepoint c3;
update public.subjects set instructor_id = pg_temp.id('in2') where id = pg_temp.id('S1');
select pg_temp.as_user('in1');
select pg_temp.expect((select count(*) = 0 from public.instr_student_dates())
  and pg_temp.hint(format('select * from public.instr_student_dates(%L)', pg_temp.id('S1'))) = 'not_found',
  'C3. El instructor de antes sigue viendo las fechas');
reset role;
select pg_temp.as_user('in2');
select pg_temp.expect((select count(*) = 5 from public.instr_student_dates(pg_temp.id('S1')))
  and (select count(*) = 6 from public.instr_student_dates())
  and not exists (select 1 from public.instr_student_dates() r where r::text ~ 'SECRETA|SIN MATERIA|SIN ACCESO|NOMBRE OCULTO'),
  'C3. El instructor nuevo ve de más o de menos');
reset role;
rollback to savepoint c3;

-- ===================================================================== C4. Dispositivo y segundo factor
savepoint c4;
insert into public.device_sessions (user_id, device_id, label, session_id) values
  (pg_temp.id('in1'), '7d-otro', 'Otro equipo', '7d-sesion-activa'),
  (pg_temp.id('u1'), '7d-otro-u1', 'Otro equipo', '7d-sesion-activa-u1');
-- Con la sesión de otro equipo, y con un token que no dice de qué sesión es
do $$
declare
  v_sid text;
  c text;
  r text;
  n bigint;
begin
  foreach v_sid in array array['7d-sesion-vieja', null] loop
    perform pg_temp.as_user('in1', v_sid);
    r := pg_temp.state('select * from public.instr_student_dates()');
    perform pg_temp.expect(r = '42501',
      format('C4. Un equipo que no es el activo lee las fechas. Sesión %s, respuesta %s', coalesce(v_sid, 'ninguna'), r));
    execute 'reset role';
    perform pg_temp.as_user('u1', v_sid);
    -- Borra una suya que sí existe, así 42501 solo puede venir del dispositivo
    foreach c in array array[
      'select * from public.my_student_dates()',
      'select public.my_student_dates_consent()',
      'select public.withdraw_student_dates_consent()',
      pg_temp.save('other', null, (select hoy + 60 from d7)),
      format('select public.delete_student_date(%L)', (select id from d7ids where k = 'parcial'))] loop
      r := pg_temp.state(c);
      perform pg_temp.expect(r = '42501',
        format('C4. Un equipo del alumno que no es el activo pudo con %s. Sesión %s, respuesta %s', c, coalesce(v_sid, 'ninguna'), r));
    end loop;
    select count(*) into n from public.student_dates;
    perform pg_temp.expect(n = 0, 'C4. Un equipo que no es el activo lee la tabla');
    execute 'reset role';
  end loop;
end $$;
select pg_temp.as_user('in1', '7d-sesion-activa');
select pg_temp.expect((select count(*) = 5 from public.instr_student_dates()), 'C4. El equipo activo del instructor no puede leer');
reset role;
select pg_temp.as_user('u1', '7d-sesion-activa-u1');
select pg_temp.expect((select count(*) = 4 from public.my_student_dates()), 'C4. El equipo activo del alumno no puede leer');
reset role;
rollback to savepoint c4;
insert into public.platform_settings (key, value) values ('feature_flags', '{"requireMfa": true}')
  on conflict (key) do update set value = public.platform_settings.value || '{"requireMfa": true}'::jsonb;
select pg_temp.as_user('in1');
select pg_temp.expect(pg_temp.state('select * from public.instr_student_dates()') = 'ok', 'C4. Con segundo factor no puede leer');
select set_config('request.jwt.claims',
  jsonb_build_object('sub', pg_temp.id('in1')::text, 'role', 'authenticated', 'aal', 'aal1')::text, true);
select pg_temp.expect(pg_temp.state('select * from public.instr_student_dates()') = '42501', 'C4. Sin segundo factor lee las fechas');
reset role;
rollback to savepoint c4;

-- ===================================================================== C5. Acceso a todos los cursos
savepoint c5;
select public.grant_access(pg_temp.id('u3'), 'all_courses', null, now() - interval '1 day', now() + interval '200 days', 'migration');
select pg_temp.as_user('in1');
select pg_temp.expect((select count(*) = 5 from public.instr_student_dates())
  and not exists (select 1 from public.instr_student_dates() r where r::text ~ 'SIN ACCESO|Sin acceso|NOMBRE OCULTO'),
  'C5. Sale un alumno que solo tiene acceso a todos los cursos');
reset role;
rollback to savepoint c5;

-- ===================================================================== I4. Un alumno no usa los paneles
select pg_temp.as_user('u1');
select pg_temp.expect(
  pg_temp.state('select * from public.instr_student_dates()') = '42501'
  and pg_temp.state(format('select * from public.instr_student_dates(%L)', pg_temp.id('S1'))) = '42501', 'I4. Un alumno usa la función de un panel');
reset role;

-- ===================================================================== D1. El admin
select pg_temp.as_user('adm');
select pg_temp.expect(
  (select count(*) = 5 from public.instr_student_dates(pg_temp.id('S1')))
  and not exists (select 1 from public.instr_student_dates(pg_temp.id('S1')) r where r::text ~ 'SECRETA|SIN ACCESO|SUSPENDIDO|NOMBRE OCULTO')
  and not exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and proname = 'admin_student_dates'),
  'D1. El admin ve de más o de menos');
reset role;

-- ===================================================================== B0. Borrar mis datos
savepoint b0;
-- Un borrado de events que no viene de Borrar mis datos no toca las fechas, aunque haya una cuenta en la sesión
select pg_temp.as_user('u1');
reset role;
delete from public.events where false;
select pg_temp.expect((select count(*) = 4 from public.student_dates where user_id = pg_temp.id('u1')), 'B0. Un borrado ajeno a Borrar mis datos quitó fechas');
-- Con eventos de verdad, uno suyo y uno ajeno
insert into public.events (id, user_id, type, at, tz, payload) values
  ('7d-evt-1', pg_temp.id('u1'), 'card_reviewed', now(), 'America/Merida', '{}'),
  ('7d-evt-2', pg_temp.id('u2'), 'card_reviewed', now(), 'America/Merida', '{}');
create temp table d7others on commit drop as
  select count(*) as n from public.student_dates where user_id <> pg_temp.id('u1');
select pg_temp.as_user('u1');
select public.delete_my_data();
select pg_temp.expect((select count(*) = 0 from public.my_student_dates()), 'B0. Borrar mis datos dejó fechas');
reset role;
select pg_temp.expect((select count(*) = 0 from public.student_dates where user_id = pg_temp.id('u1'))
  and (select array_agg(id) = array['7d-evt-2'] from public.events where id in ('7d-evt-1', '7d-evt-2'))
  and (select count(*) = (select n from d7others) from public.student_dates where user_id <> pg_temp.id('u1')),
  'B0. Borrar mis datos dejó fechas propias o quitó ajenas');
-- De la aceptación queda la constancia, con su frase y sus dos fechas, y ya retirada
select pg_temp.expect((select count(*) = 1 and bool_and(accepted_at is not null and withdrawn_at is not null
    and phrase = 'Acepto que el instructor de la materia vea esta fecha con mi nombre completo')
  from public.student_dates_consents where user_id = pg_temp.id('u1')), 'B0. Borrar mis datos no dejó la constancia, o la dejó vigente');
select pg_temp.expect((select array_agg(a.attname::text order by a.attname) from pg_attribute a
    where a.attrelid = 'public.student_dates_consents'::regclass and a.attnum > 0 and not a.attisdropped)
  = array['accepted_at', 'id', 'phrase', 'user_id', 'withdrawn_at'], 'B0. La constancia guarda algo más que la aceptación');
select pg_temp.as_user('in1');
select pg_temp.expect(not exists (select 1 from public.instr_student_dates() where student_name like '7D Ana%'), 'B0. El instructor las sigue viendo');
reset role;
rollback to savepoint b0;

-- ===================================================================== B1. Eliminar la cuenta
insert into public.student_dates_consents (user_id, phrase)
  select pg_temp.id(k), 'prueba' from unnest(array['u3', 'u7', 'u9']) as k;
select pg_temp.as_user('u9');
select public.delete_my_account();
reset role;
select pg_temp.expect((select count(*) = 0 from public.student_dates where user_id = pg_temp.id('u9')), 'B1. Al eliminar la cuenta quedaron sus fechas');
select pg_temp.as_user('adm');
select public.admin_delete_user(pg_temp.id('u7'));
reset role;
select pg_temp.expect((select count(*) = 0 from public.student_dates where user_id = pg_temp.id('u7')), 'B1. Al eliminarla el admin quedaron sus fechas');
delete from auth.users where id = pg_temp.id('u3');
select pg_temp.expect((select count(*) = 0 from public.student_dates where user_id = pg_temp.id('u3')), 'B1. Al borrar el usuario quedaron sus fechas');
select pg_temp.expect((select count(*) = 0 from public.student_dates_consents
  where user_id in (pg_temp.id('u3'), pg_temp.id('u7'), pg_temp.id('u9'))), 'B1. Al eliminar la cuenta quedó su aceptación');

rollback;

\echo 'TODAS LAS PRUEBAS DE LAS FECHAS DEL ALUMNO PASARON'
