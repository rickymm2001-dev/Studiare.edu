-- Pruebas del Calendario con título, hora, color y pendientes (migración 20270215000001_calendar_dates.sql). Usa usuarios y
-- catálogo propios (prefijo 7e) y todo va en una transacción que se deshace entera. Lo que no cambió lo revisa
-- student_dates_test.sql, que dentro de su transacción vuelve a correr la migración anterior y prueba esa versión
--   M1  se aplica sobre la tabla de antes, con fechas guardadas, sin cambiarlas, y se repite sola o después de la anterior
--       con el mismo resultado
--   P1  permisos y forma de las funciones, y las columnas que ve cada quien
--   V1  el visitante y quien no tiene sesión no entran
--   A1  el alumno guarda, cambia y lee título, hora, color y nota, y no ve ni toca las ajenas
--   A2  las validaciones nuevas, con su hint, también en la tabla
--   T1  los pendientes. Sin materia, marcar y desmarcar, qué pasa al corregirlos, y su propio tope
--   O1  la página anterior. No recibe los pendientes, tampoco si lee la tabla, no los toca y no borra los campos nuevos
--   R1  solo un examen puede ser visible. Lo demás queda privado por las dos funciones y sin pedir ni registrar aceptación
--   R2  una de «otro» que ya era visible deja de salirle al instructor, con su renglón y su aceptación intactos
--   R3  el instructor ve el examen con la casilla marcada como hoy, sin título, hora ni color, y no ve los demás
--   R4  el instructor no ve los exámenes de quien no tiene acceso, lo tiene vencido, por empezar, quitado o de todos los
--       cursos, de una cuenta suspendida, de otra materia ni de hace más de 30 días. Sin el aviso vigente sale el alias, y si
--       la materia cambia de instructor los ve el nuevo. student_dates_test.sql revisa lo mismo, pero en la versión anterior
--   C1  la casilla pide aviso y aceptación, y guarda la frase de siempre. Al retirar la aceptación el nombre deja de salir
--   I1  otro instructor, un alumno y el admin
--   F1  con la bandera apagada no se lee ni se guarda, y todavía se puede borrar y descargar lo guardado
--   D1  con otro dispositivo activo no se lee ni se cambia nada
--   B1  Borrar mis datos y eliminar la cuenta se llevan los pendientes
-- Una consulta no ve lo que escribe una función volátil llamada en la misma sentencia, por eso cada llamada que escribe
-- va en su propia sentencia y se lee después. Cada bloque falla con un error si algo no cumple
\set ON_ERROR_STOP on

create or replace function pg_temp.id(k text) returns uuid language sql immutable as $$
  select md5('7e:' || k)::uuid
$$;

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

-- La llamada de la página anterior y la de la nueva, armadas como texto para pasarlas a state y a hint
create or replace function pg_temp.old_save(k text, s text, d date, n text default '', p boolean default false,
  i uuid default null, acc boolean default false)
returns text language sql as $$
  select format('select public.save_student_date(%L, %L, %L, %L, %L, %L, %L)', i, k,
    case when s is null then null else pg_temp.id(s) end, d, n, p, acc)
$$;
create or replace function pg_temp.new_save(k text, s text, d date, t text default '', ini text default null,
  fin text default null, col text default null, share boolean default false, acc boolean default false,
  i uuid default null, n text default '')
returns text language sql as $$
  select format('select public.save_calendar_date(%L, %L, %L, %L, %L, %L, %L, %L, %L, %L, %L)', i, k,
    case when s is null then null else pg_temp.id(s) end, d, t, n, ini, fin, col, share, acc)
$$;

begin;

-- ===================================================================== Preparación, como dueño de la base
insert into auth.users (id, email, raw_user_meta_data) values
  (pg_temp.id('adm'), '7e-admin@x.mx', '{"alias":"7E Admin"}'),
  (pg_temp.id('in1'), '7e-instructor1@x.mx', '{"alias":"7E Instructor 1"}'),
  (pg_temp.id('in2'), '7e-instructor2@x.mx', '{"alias":"7E Instructor 2"}'),
  (pg_temp.id('u1'), '7e-alumno1@x.mx', '{"alias":"7E Ana"}'),
  (pg_temp.id('u2'), '7e-alumno2@x.mx', '{"alias":"7E Beto"}'),
  (pg_temp.id('u3'), '7e-viejo@x.mx', '{"alias":"7E Carla"}'),
  (pg_temp.id('u4'), '7e-tope@x.mx', '{"alias":"7E Tope"}');
update public.private_accounts set full_name = '7E Ana Prueba Gómez' where user_id = pg_temp.id('u1');
update public.private_accounts set full_name = '7E Carla Prueba Ruiz' where user_id = pg_temp.id('u3');
update public.user_roles set role = 'admin' where user_id = pg_temp.id('adm');
update public.user_roles set role = 'instructor' where user_id in (pg_temp.id('in1'), pg_temp.id('in2'));

insert into public.platform_settings (key, value) values ('feature_flags', '{"studentDates": true}')
  on conflict (key) do update set value = public.platform_settings.value || '{"studentDates": true}'::jsonb;
-- u2 no ha aceptado el aviso vigente
insert into public.privacy_acceptances (user_id, notice_version)
  select pg_temp.id(k), public.privacy_notice_current() from unnest(array['u1', 'u3', 'u4']) as k;

insert into public.subjects (id, slug, title, instructor_id, status, position) values
  (pg_temp.id('S1'), '7e-s1', '7E Bioquímica', pg_temp.id('in1'), 'published', 981),
  (pg_temp.id('S2'), '7e-s2', '7E Anatomía', pg_temp.id('in2'), 'published', 982),
  (pg_temp.id('S3'), '7e-s3', '7E Borrador', pg_temp.id('in1'), 'draft', 983);
select public.grant_access(pg_temp.id(k), 'subject', pg_temp.id('S1'), now() - interval '10 days', now() + interval '200 days', 'migration')
  from unnest(array['u1', 'u2', 'u3']) as k;

create temp table d7e on commit drop as select public.student_dates_today() as hoy;
grant select on d7e to authenticated, anon;
create temp table d7eids (k text primary key, id uuid) on commit drop;
grant select, insert on d7eids to authenticated;

-- ===================================================================== M1. Aplicarla con datos y repetirla
-- La tabla y las funciones como estaban antes de esta migración, sin importar cómo dejó la base db.sh. El índice y las
-- funciones anteriores los repone la migración anterior
alter table public.student_dates
  drop constraint if exists student_dates_kind,
  drop constraint if exists student_dates_subject,
  drop constraint if exists student_dates_title,
  drop constraint if exists student_dates_times,
  drop constraint if exists student_dates_color,
  drop constraint if exists student_dates_done,
  drop constraint if exists student_dates_pending_private,
  drop column if exists title,
  drop column if exists starts_at_time,
  drop column if exists ends_at_time,
  drop column if exists color,
  drop column if exists done_at,
  add constraint student_dates_kind check (kind in ('partial', 'ordinary', 'extraordinary', 'other')),
  add constraint student_dates_subject check (subject_id is not null or kind = 'other');
drop index if exists public.student_dates_one_exam;
drop function if exists public.save_calendar_date(uuid, text, uuid, date, text, text, time, time, text, boolean, boolean);
drop function if exists public.my_calendar_dates();
drop function if exists public.my_calendar_dates_export();
drop function if exists public.set_calendar_date_done(uuid, boolean);
drop function if exists public.calendar_date_store(uuid, uuid, text, uuid, date, text, boolean, boolean, boolean, text, time, time, text);
drop function if exists public.calendar_date_text(text, integer, text);
\ir ../migrations/20270205000001_student_dates.sql
select pg_temp.expect(
  (select count(*) = 9 from pg_attribute a
    where a.attrelid = 'public.student_dates'::regclass and a.attnum > 0 and not a.attisdropped)
  and (select pg_get_expr(i.indpred, i.indrelid) not like '%pending%' from pg_index i
    where i.indexrelid = 'public.student_dates_one_exam'::regclass)
  and (select qual not like '%pending%' from pg_policies
    where schemaname = 'public' and tablename = 'student_dates' and policyname = 'student_dates_select_own')
  and not exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like '%calendar_date%'),
  'M1. La prueba no partió de la tabla y las funciones anteriores');
-- Lo que u3 guardó con la versión anterior. Un examen visible, una de «otro» visible con materia y otra sin materia
insert into public.student_dates (id, user_id, kind, subject_id, day, note, is_private) values
  (pg_temp.id('v-parcial'), pg_temp.id('u3'), 'partial', pg_temp.id('S1'), (select hoy + 10 from d7e), 'viejo parcial', false),
  (pg_temp.id('v-otra'), pg_temp.id('u3'), 'other', pg_temp.id('S1'), (select hoy + 11 from d7e), 'VIEJA OTRA', false),
  (pg_temp.id('v-suelta'), pg_temp.id('u3'), 'other', null, (select hoy + 12 from d7e), 'VIEJA SUELTA', false);
insert into public.student_dates_consents (user_id, phrase)
  values (pg_temp.id('u3'), 'Acepto que el instructor de la materia vea esta fecha con mi nombre completo');
create temp table d7erows on commit drop as
  select to_jsonb(d) as r from public.student_dates d where d.user_id = pg_temp.id('u3')
  union all select to_jsonb(c) from public.student_dates_consents c where c.user_id = pg_temp.id('u3');
-- La primera vez, sobre la tabla anterior y con datos. Después, sola y tras la anterior
\ir ../migrations/20270215000001_calendar_dates.sql
create temp table d7eshape on commit drop as
  select p.oid::regprocedure::text as what, coalesce(p.proacl::text, '') || md5(p.prosrc) as v
    from pg_proc p where p.pronamespace = 'public'::regnamespace
      and (p.proname like '%student_date%' or p.proname like '%calendar_date%')
  union all select c.conname::text, pg_get_constraintdef(c.oid) from pg_constraint c
    where c.conrelid = 'public.student_dates'::regclass
  union all select i.indexrelid::regclass::text, pg_get_indexdef(i.indexrelid) from pg_index i
    where i.indrelid = 'public.student_dates'::regclass
  union all select policyname::text, concat_ws(' ', cmd, roles::text, qual, with_check) from pg_policies
    where schemaname = 'public' and tablename = 'student_dates';
\ir ../migrations/20270215000001_calendar_dates.sql
\ir ../migrations/20270205000001_student_dates.sql
\ir ../migrations/20270215000001_calendar_dates.sql
select pg_temp.expect(
  not exists (
    (select what, v from d7eshape except
      (select p.oid::regprocedure::text, coalesce(p.proacl::text, '') || md5(p.prosrc)
          from pg_proc p where p.pronamespace = 'public'::regnamespace
            and (p.proname like '%student_date%' or p.proname like '%calendar_date%')
        union all select c.conname::text, pg_get_constraintdef(c.oid) from pg_constraint c
          where c.conrelid = 'public.student_dates'::regclass
        union all select i.indexrelid::regclass::text, pg_get_indexdef(i.indexrelid) from pg_index i
          where i.indrelid = 'public.student_dates'::regclass
        union all select policyname::text, concat_ws(' ', cmd, roles::text, qual, with_check) from pg_policies
          where schemaname = 'public' and tablename = 'student_dates')))
  and (select count(*) = 2 from pg_proc p where p.pronamespace = 'public'::regnamespace
    and p.proname in ('save_student_date', 'save_calendar_date')),
  'M1. Repetir la migración cambió funciones, permisos, reglas o índices');
select pg_temp.expect(
  (select count(*) = 4 from d7erows)
  and not exists (
    select r from d7erows except
    (select to_jsonb(d) - array['title', 'starts_at_time', 'ends_at_time', 'color', 'done_at']
        from public.student_dates d where d.user_id = pg_temp.id('u3')
      union all select to_jsonb(c) from public.student_dates_consents c where c.user_id = pg_temp.id('u3')))
  and (select count(*) = 3 and bool_and(d.title = '' and d.starts_at_time is null and d.ends_at_time is null
      and d.color is null and d.done_at is null)
    from public.student_dates d where d.user_id = pg_temp.id('u3')),
  'M1. La migración cambió una fecha o una aceptación que ya existía');
select pg_temp.expect(
  (select pg_get_expr(i.indpred, i.indrelid) like '%pending%' and i.indisunique from pg_index i
    where i.indexrelid = 'public.student_dates_one_exam'::regclass), 'M1. El índice de un examen por día cuenta los pendientes');

-- ===================================================================== P1. Permisos y forma
do $$
declare
  r record;
  n integer := 0;
  v_session constant text[] := array['my_student_dates', 'save_student_date', 'my_calendar_dates', 'save_calendar_date',
    'set_calendar_date_done', 'my_calendar_dates_export'];
  v_internal constant text[] := array['calendar_date_text', 'calendar_date_store', 'student_dates_shown'];
begin
  for r in
    select p.oid::regprocedure::text as f, p.proname::text as name, p.proacl, p.prosecdef, p.proconfig
    from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = any (v_session || v_internal)
  loop
    n := n + 1;
    if r.proacl is null or exists (select 1 from aclexplode(r.proacl) a where a.grantee = 0) then
      raise exception 'FALLA P1. public puede ejecutar %', r.f;
    end if;
    if has_function_privilege('anon', r.f, 'execute') or has_function_privilege('service_role', r.f, 'execute') then
      raise exception 'FALLA P1. anon o service_role puede ejecutar %', r.f;
    end if;
    if has_function_privilege('authenticated', r.f, 'execute') <> (r.name = any (v_session)) then
      raise exception 'FALLA P1. authenticated tiene un permiso equivocado en %', r.f;
    end if;
    if not coalesce('search_path=public, pg_temp' = any (r.proconfig), false) then
      raise exception 'FALLA P1. % no tiene search_path fijo', r.f;
    end if;
    if r.name <> 'calendar_date_text' and not r.prosecdef then
      raise exception 'FALLA P1. % no es security definer', r.f;
    end if;
  end loop;
  if n <> 9 then raise exception 'FALLA P1. Se esperaban 9 funciones y hay %', n; end if;
end $$;
select pg_temp.expect(
  (select pg_get_function_result('public.my_student_dates()'::regprocedure)
    = 'TABLE(id uuid, kind text, subject_id uuid, subject_title text, day date, note text, is_private boolean)')
  and (select bool_and(pg_get_function_result(p.oid)
      = 'TABLE(student_name text, subject_id uuid, subject_title text, kind text, day date, note text)')
    from pg_proc p where p.pronamespace = 'public'::regnamespace
      and p.proname in ('instr_student_dates', 'student_dates_shown')),
  'P1. Cambiaron las columnas que lee la página anterior o el instructor');
select pg_temp.expect(
  not has_table_privilege('authenticated', 'public.student_dates', 'insert, update, delete, truncate')
  and not has_table_privilege('anon', 'public.student_dates', 'select')
  and not has_any_column_privilege('authenticated', 'public.student_dates', 'insert, update')
  and (select count(*) = 1 from pg_policies where schemaname = 'public' and tablename = 'student_dates'),
  'P1. La tabla quedó con permisos de más');

-- ===================================================================== V1. Visitante y sin sesión
do $$
declare
  c text;
  r text;
  v_calls constant text[] := array[
    'select * from public.my_calendar_dates()',
    'select * from public.my_calendar_dates_export()',
    pg_temp.new_save('pending', null, (select hoy + 5 from d7e), 'x'),
    format('select public.set_calendar_date_done(%L, true)', pg_temp.id('x'))];
begin
  perform pg_temp.as_anon();
  foreach c in array v_calls loop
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

-- ===================================================================== A1. Guardar, cambiar y leer
select pg_temp.as_user('u1');
insert into d7eids select 'parcial', public.save_calendar_date(null, 'partial', pg_temp.id('S1'), (select hoy + 20 from d7e),
  E'  Primer\n parcial ', ' Temas 1 a 4 ', '08:00', '09:30', 'lavender', true, true);
insert into d7eids select 'ordinario', public.save_calendar_date(null, 'ordinary', pg_temp.id('S1'), (select hoy + 40 from d7e),
  p_note => 'SECRETO');
insert into d7eids select 'descanso', public.save_calendar_date(null, 'other', null, (select hoy + 20 from d7e), 'Día de descanso',
  p_color => 'graphite');
insert into d7eids select 'temprano', public.save_calendar_date(null, 'other', null, (select hoy + 20 from d7e), 'Desayuno',
  p_starts_at => '07:00');
select pg_temp.expect(
  (select kind = 'partial' and title = 'Primer parcial' and note = 'Temas 1 a 4' and starts_at_time = time '08:00'
      and ends_at_time = time '09:30' and color = 'lavender' and not is_private and done_at is null
      and subject_title = '7E Bioquímica' and day = (select hoy + 20 from d7e)
    from public.my_calendar_dates() where id = (select id from d7eids where k = 'parcial')),
  'A1. La fecha no se guardó con todos sus campos');
select pg_temp.expect(
  (select title = '' and starts_at_time is null and ends_at_time is null and color is null and is_private
    from public.my_calendar_dates() where id = (select id from d7eids where k = 'ordinario')),
  'A1. Lo que no se manda no queda vacío, o la casilla sin marcar no queda privada');
-- En el mismo día, primero lo de todo el día y luego por hora
select pg_temp.expect(
  (select array_agg(q.title order by q.n) from (
    select c.title, row_number() over () as n from public.my_calendar_dates() c) q)
    = array['Día de descanso', 'Desayuno', 'Primer parcial', ''], 'A1. No salen por día y hora');
-- Moverla de día y quitarle la hora
select public.save_calendar_date((select id from d7eids where k = 'temprano'), 'other', null, (select hoy + 21 from d7e), 'Desayuno');
select pg_temp.expect(
  (select day = (select hoy + 21 from d7e) and starts_at_time is null from public.my_calendar_dates()
    where id = (select id from d7eids where k = 'temprano'))
  and (select count(*) = 4 from public.my_calendar_dates()), 'A1. Cambiarla no la movió o creó otra');
reset role;
-- Otro alumno, un instructor y el admin no las leen ni las tocan
do $$
declare
  k text;
  v_id uuid := (select id from d7eids where d7eids.k = 'parcial');
begin
  foreach k in array array['u2', 'in1', 'adm'] loop
    perform pg_temp.as_user(k);
    perform pg_temp.expect(not exists (select 1 from public.my_calendar_dates())
      and not exists (select 1 from public.my_calendar_dates_export())
      and not exists (select 1 from public.student_dates), format('A1. %s lee fechas ajenas', k));
    perform pg_temp.expect(
      pg_temp.hint(pg_temp.new_save('other', null, (select hoy + 1 from d7e), 'ajena', i => v_id)) = 'not_found'
      and pg_temp.hint(format('select public.set_calendar_date_done(%L, true)', v_id)) = 'not_found'
      and pg_temp.hint(format('select public.set_calendar_date_done(%L, true)', pg_temp.id('no-existe'))) = 'not_found',
      format('A1. %s toca una fecha ajena, o la respuesta delata que existe', k));
    execute 'reset role';
  end loop;
end $$;

-- ===================================================================== A2. Validaciones nuevas
select pg_temp.as_user('u1');
do $$
declare
  r record;
  v_day date := (select hoy + 5 from d7e);
  v_got text;
begin
  for r in
    select * from (values
      ('título largo', pg_temp.new_save('other', null, v_day, repeat('a', 81)), 'invalid_title'),
      ('título enorme', pg_temp.new_save('other', null, v_day, repeat(' ', 1001)), 'invalid_title'),
      ('título que engaña', pg_temp.new_save('other', null, v_day, 'a' || chr(8238) || 'b'), 'invalid_title'),
      ('título con control', pg_temp.new_save('other', null, v_day, 'a' || chr(7) || 'b'), 'invalid_title'),
      ('nota larga', pg_temp.new_save('other', null, v_day, 'x', n => repeat('a', 141)), 'invalid_note'),
      ('nota que engaña', pg_temp.new_save('other', null, v_day, 'x', n => 'a' || chr(8203) || 'b'), 'invalid_note'),
      ('pendiente sin título', pg_temp.new_save('pending', null, v_day, '   '), 'title_required'),
      ('fin sin inicio', pg_temp.new_save('other', null, v_day, 'x', null, '10:00'), 'invalid_time'),
      ('fin igual al inicio', pg_temp.new_save('other', null, v_day, 'x', '10:00', '10:00'), 'invalid_time'),
      ('fin antes del inicio', pg_temp.new_save('other', null, v_day, 'x', '10:00', '09:00'), 'invalid_time'),
      ('a las 24', pg_temp.new_save('other', null, v_day, 'x', '23:00', '24:00'), 'invalid_time'),
      ('con segundos', pg_temp.new_save('other', null, v_day, 'x', '10:00:30'), 'invalid_time'),
      ('color que no existe', pg_temp.new_save('other', null, v_day, 'x', col => 'red'), 'invalid_color'),
      ('tipo que no existe', pg_temp.new_save('task', null, v_day, 'x'), 'invalid_kind'),
      ('sin tipo', pg_temp.new_save(null, null, v_day, 'x'), 'invalid_kind'),
      ('examen sin materia', pg_temp.new_save('partial', null, v_day, 'x'), 'subject_required'),
      ('curso en borrador', pg_temp.new_save('pending', 'S3', v_day, 'x'), 'invalid_subject'),
      ('sin día', pg_temp.new_save('pending', null, null, 'x'), 'invalid_day'),
      ('curso que no existe', pg_temp.new_save('other', 'no-existe', v_day, 'x'), 'invalid_subject'),
      ('día muy lejano', pg_temp.new_save('pending', null, (select hoy + 732 from d7e), 'x'), 'invalid_day'),
      ('día muy viejo', pg_temp.new_save('pending', null, (select hoy - 367 from d7e), 'x'), 'invalid_day'),
      ('examen repetido', pg_temp.new_save('partial', 'S1', (select hoy + 20 from d7e), 'x'), 'duplicate')
    ) as t (what, stmt, hint)
  loop
    v_got := pg_temp.hint(r.stmt);
    perform pg_temp.expect(v_got = r.hint, format('A2. Con %s debía contestar %s y contestó %s', r.what, r.hint, v_got));
  end loop;
end $$;
select pg_temp.expect((select count(*) = 4 from public.my_calendar_dates()), 'A2. Algo que se rechazó quedó guardado');
reset role;
-- La tabla repite lo que puede, también para quien escribe como dueño de la base
select pg_temp.expect(
  (select bool_and(pg_temp.state(format(
      'insert into public.student_dates (user_id, day, kind, is_private, %s) values (%L, current_date, %s)', c, pg_temp.id('u1'), v)) = '23514')
    from (values
      ('title', '''other'', true, repeat(''a'', 81)'),
      ('color', '''other'', true, ''red'''),
      ('ends_at_time', '''other'', true, ''10:00'''),
      ('starts_at_time, ends_at_time', '''other'', true, ''10:00'', ''09:00'''),
      ('done_at', '''other'', true, now()'),
      ('title', '''pending'', false, ''visible''')) as t (c, v)),
  'A2. La tabla acepta algo que la función rechaza');

-- ===================================================================== T1. Pendientes
select pg_temp.as_user('u1');
-- Con los nombres de los parámetros, como los manda la página
insert into d7eids select 'bata', public.save_calendar_date(p_id => null, p_kind => 'pending', p_subject => null,
  p_day => (select hoy + 2 from d7e), p_title => 'Comprar bata');
insert into d7eids select 'krebs', public.save_calendar_date(null, 'pending', pg_temp.id('S1'), (select hoy + 2 from d7e),
  'Ver Ciclo de Krebs', '', '18:00', '19:00', null, true, true);
-- Dos de la misma materia el mismo día sí se pueden
insert into d7eids select 'quiz', public.save_calendar_date(null, 'pending', pg_temp.id('S1'), (select hoy + 2 from d7e), 'Cuestionario');
select pg_temp.expect(
  (select count(*) = 3 and bool_and(is_private and done_at is null) from public.my_calendar_dates() where kind = 'pending'),
  'T1. Los pendientes no quedaron guardados, privados y por hacer');
select pg_temp.expect(public.set_calendar_date_done((select id from d7eids where k = 'krebs'), true) = now(), 'T1. Marcarlo no contesta cuándo');
select pg_temp.expect(
  (select done_at = now() from public.my_calendar_dates() where id = (select id from d7eids where k = 'krebs'))
  and (select done_at is null from public.my_calendar_dates() where id = (select id from d7eids where k = 'bata')),
  'T1. No quedó hecho, o quedó hecho otro');
reset role;
-- Repetirla no cambia cuándo se hizo
update public.student_dates set done_at = now() - interval '1 day' where id = (select id from d7eids where k = 'krebs');
select pg_temp.as_user('u1');
select public.set_calendar_date_done((select id from d7eids where k = 'krebs'), true);
select public.save_calendar_date((select id from d7eids where k = 'krebs'), 'pending', pg_temp.id('S1'), (select hoy + 3 from d7e), 'Ver Krebs');
select pg_temp.expect(
  (select done_at = now() - interval '1 day' and title = 'Ver Krebs' from public.my_calendar_dates()
    where id = (select id from d7eids where k = 'krebs')), 'T1. Marcarlo otra vez o corregirlo cambió cuándo se hizo');
select pg_temp.expect(public.set_calendar_date_done((select id from d7eids where k = 'krebs'), false) is null, 'T1. Desmarcarlo no contesta null');
select pg_temp.expect(
  (select done_at is null from public.my_calendar_dates() where id = (select id from d7eids where k = 'krebs')), 'T1. No se desmarcó');
-- Un hecho que deja de ser pendiente ya no está hecho
select public.set_calendar_date_done((select id from d7eids where k = 'quiz'), true);
select public.save_calendar_date((select id from d7eids where k = 'quiz'), 'other', null, (select hoy + 2 from d7e), 'Cuestionario');
select pg_temp.expect(
  (select done_at is null and kind = 'other' from public.my_calendar_dates() where id = (select id from d7eids where k = 'quiz')),
  'T1. Una fecha que no es pendiente quedó hecha');
select pg_temp.expect(
  pg_temp.hint(format('select public.set_calendar_date_done(%L, true)', (select id from d7eids where k = 'quiz'))) = 'not_pending'
  and pg_temp.hint(format('select public.set_calendar_date_done(%L, null)', (select id from d7eids where k = 'bata'))) = 'invalid_done',
  'T1. Marca algo que no es pendiente, o acepta no decir si está hecho');
reset role;
-- Los topes. 100 fechas y 300 pendientes, cada uno por su lado
insert into public.student_dates (user_id, kind, day, title, is_private)
  select pg_temp.id('u4'), 'other', (select hoy from d7e), 'f' || n, true from generate_series(1, 100) n;
insert into public.student_dates (user_id, kind, day, title, is_private)
  select pg_temp.id('u4'), 'pending', (select hoy from d7e), 'p' || n, true from generate_series(1, 299) n;
select pg_temp.as_user('u4');
select public.save_calendar_date(null, 'pending', null, (select hoy + 1 from d7e), 'el trescientos');
select pg_temp.expect(
  pg_temp.hint(pg_temp.new_save('pending', null, (select hoy + 1 from d7e), 'otro')) = 'too_many'
  and pg_temp.hint(pg_temp.new_save('other', null, (select hoy + 1 from d7e), 'otra')) = 'too_many'
  and pg_temp.hint(pg_temp.old_save('other', null, (select hoy + 1 from d7e), 'otra', true)) = 'too_many',
  'T1. Se pasa de un tope');
select pg_temp.expect(
  pg_temp.hint(pg_temp.new_save('other', null, (select hoy + 1 from d7e), 'cambia', i => (select id from public.my_calendar_dates() where title = 'p1'))) = 'too_many'
  and pg_temp.hint(pg_temp.new_save('pending', null, (select hoy + 1 from d7e), 'corregido', i => (select id from public.my_calendar_dates() where title = 'p2'))) = 'ok',
  'T1. Cambiar de grupo se salta el tope, o con el tope lleno no deja corregir');
reset role;

-- ===================================================================== O1. La página anterior
select pg_temp.as_user('u1');
select pg_temp.expect(
  (select count(*) = 5 and bool_and(kind <> 'pending') from public.my_student_dates())
  and (select count(*) = 7 from public.my_calendar_dates()), 'O1. La página anterior recibe pendientes, o le faltan fechas');
select pg_temp.expect(
  (select count(*) = 5 and bool_and(kind <> 'pending') from public.student_dates),
  'O1. Por la tabla la página anterior recibe pendientes, o le faltan fechas');
select pg_temp.expect(
  pg_temp.hint(pg_temp.old_save('other', null, (select hoy + 2 from d7e), 'x', true, (select id from d7eids where k = 'bata'))) = 'not_found'
  and pg_temp.hint(pg_temp.old_save('pending', null, (select hoy + 2 from d7e), 'x', true)) = 'invalid_kind'
  and pg_temp.hint(pg_temp.old_save('partial', 'S1', (select hoy + 6 from d7e), 'x', null)) = 'invalid_private',
  'O1. La función anterior toca o crea pendientes, o acepta no decir quién ve la fecha');
-- Cambia lo que conoce y deja lo demás
select public.save_student_date((select id from d7eids where k = 'parcial'), 'partial', pg_temp.id('S1'), (select hoy + 22 from d7e), 'Temas 1 a 5', false);
select pg_temp.expect(
  (select day = (select hoy + 22 from d7e) and note = 'Temas 1 a 5' and title = 'Primer parcial' and starts_at_time = time '08:00'
      and ends_at_time = time '09:30' and color = 'lavender' and not is_private
    from public.my_calendar_dates() where id = (select id from d7eids where k = 'parcial')),
  'O1. Corregir desde la página anterior borró un campo nuevo o no guardó el cambio');
select pg_temp.expect(pg_temp.state(pg_temp.old_save('extraordinary', 'S1', (select hoy + 70 from d7e), 'desde la anterior', true)) = 'ok',
  'O1. La página anterior ya no puede guardar');
reset role;

-- ===================================================================== R1. Solo un examen puede ser visible
-- u2 no tiene aviso ni aceptación. Si alguna contara como visible, se la pedirían
select pg_temp.as_user('u2');
select pg_temp.expect(
  pg_temp.hint(pg_temp.new_save('other', 'S1', (select hoy + 7 from d7e), 'OTRA NUEVA', share => true, acc => true)) = 'ok'
  and pg_temp.hint(pg_temp.new_save('pending', 'S1', (select hoy + 7 from d7e), 'PENDIENTE', share => true, acc => true)) = 'ok'
  and pg_temp.hint(pg_temp.old_save('other', 'S1', (select hoy + 7 from d7e), 'OTRA ANTERIOR', false, null, true)) = 'ok',
  'R1. Una fecha que nadie va a ver pide aviso o aceptación');
select pg_temp.expect(public.my_student_dates_consent() is null, 'R1. Una fecha que nadie ve registró una aceptación');
reset role;
-- Como dueño de la base, porque el alumno no ve sus pendientes en la tabla
select pg_temp.expect(
  (select count(*) = 3 and bool_and(is_private) from public.student_dates where user_id = pg_temp.id('u2')),
  'R1. Algo que no es examen quedó visible');
-- Un examen visible que pasa a ser otra cosa se esconde
savepoint r1;
select pg_temp.as_user('u1');
select public.save_student_date((select id from d7eids where k = 'parcial'), 'other', pg_temp.id('S1'), (select hoy + 22 from d7e), 'x', false);
select pg_temp.expect((select is_private from public.student_dates where id = (select id from d7eids where k = 'parcial')),
  'R1. Un examen visible que pasó a ser otra fecha sigue visible');
reset role;
rollback to savepoint r1;

-- ===================================================================== R2 y R3. Lo que ve el instructor
select pg_temp.as_user('in1');
select pg_temp.expect(
  (select array_agg(student_name || '|' || kind || '|' || note order by day) from public.instr_student_dates())
    = array['7E Carla Prueba Ruiz|partial|viejo parcial', '7E Ana Prueba Gómez|partial|Temas 1 a 5'],
  'R3. El instructor no ve exactamente los exámenes que le mostraron');
select pg_temp.expect(
  (select count(*) = 2 from public.instr_student_dates(pg_temp.id('S1')))
  and not exists (select 1 from public.instr_student_dates() r
    where r::text ~ 'VIEJA|OTRA|PENDIENTE|SECRETO|Krebs|bata|descanso|Primer parcial|lavender|08:00|@'),
  'R2. Al instructor le sale una de «otro», un pendiente, un examen sin la casilla o un campo de más');
reset role;
-- El renglón viejo sigue igual, y su dueña ya lo lee como privado con las dos funciones
select pg_temp.expect(
  (select not is_private and note = 'VIEJA OTRA' from public.student_dates where id = pg_temp.id('v-otra'))
  and (select count(*) = 1 from public.student_dates_consents where user_id = pg_temp.id('u3') and withdrawn_at is null),
  'R2. Se tocó el renglón o la aceptación que ya existían');
select pg_temp.as_user('u3');
select pg_temp.expect(
  (select array_agg(is_private order by day) from public.my_student_dates()) = array[false, true, true]
  and (select array_agg(is_private order by day) from public.my_calendar_dates()) = array[false, true, true],
  'R2. La alumna lee como visible una fecha que nadie más ve');
-- Corregirla la deja privada de verdad
select public.save_student_date(pg_temp.id('v-otra'), 'other', pg_temp.id('S1'), (select hoy + 11 from d7e), 'VIEJA OTRA', false);
select pg_temp.expect((select is_private from public.student_dates where id = pg_temp.id('v-otra')), 'R2. Al corregirla sigue visible');
reset role;

-- ===================================================================== R4. Lo que el instructor no ve, en la versión vigente
savepoint r4;
-- Una cuenta por caso, todas con un parcial visible en S1. Las dos últimas sí deben salir, con acceso por unidad y por clase
insert into auth.users (id, email, raw_user_meta_data)
  select pg_temp.id(k), '7e-' || k || '@x.mx', jsonb_build_object('alias', '7E ' || k)
  from unnest(array['xsin', 'xvencido', 'xfuturo', 'xquitado', 'xtodos', 'xsuspendido', 'xunidad', 'xclase']) as k;
update public.private_accounts set full_name = 'NOMBRE OCULTO'
  where user_id in (select pg_temp.id(k)
    from unnest(array['xsin', 'xvencido', 'xfuturo', 'xquitado', 'xtodos', 'xsuspendido', 'xunidad', 'xclase']) as k);
insert into public.blocks (id, subject_id, slug, title, status, position) values
  (pg_temp.id('B1'), pg_temp.id('S1'), '7e-b1', '7E Unidad uno', 'published', 1);
insert into public.lessons (id, block_id, title, status, position, is_free_sample) values
  (pg_temp.id('L1'), pg_temp.id('B1'), '7E Clase uno', 'published', 1, false);
select public.grant_access(pg_temp.id(k), 'subject', pg_temp.id('S1'), now() - interval '10 days', now() + interval '200 days', 'migration')
  from unnest(array['xquitado', 'xsuspendido']) as k;
select public.grant_access(pg_temp.id('xvencido'), 'subject', pg_temp.id('S1'), now() - interval '20 days', now() - interval '1 day', 'migration');
select public.grant_access(pg_temp.id('xfuturo'), 'subject', pg_temp.id('S1'), now() + interval '5 days', now() + interval '200 days', 'migration');
select public.grant_access(pg_temp.id('xtodos'), 'all_courses', null, now() - interval '1 day', now() + interval '200 days', 'migration');
select public.grant_access(pg_temp.id('xunidad'), 'block', pg_temp.id('B1'), now() - interval '10 days', now() + interval '200 days', 'migration');
select public.grant_access(pg_temp.id('xclase'), 'lesson', pg_temp.id('L1'), now() - interval '10 days', now() + interval '200 days', 'migration');
update public.access_grants set revoked_at = now(), revoke_reason = 'other' where user_id = pg_temp.id('xquitado');
insert into public.account_suspensions (user_id, origin, reason, suspended_by)
  values (pg_temp.id('xsuspendido'), 'admin', 'Motivo de prueba', pg_temp.id('adm'));
insert into public.student_dates (user_id, kind, subject_id, day, note, is_private)
  select pg_temp.id(k), 'partial', pg_temp.id('S1'), (select hoy from d7e) + n::integer, 'de ' || k, false
  from unnest(array['xunidad', 'xclase', 'xsin', 'xvencido', 'xfuturo', 'xquitado', 'xtodos', 'xsuspendido'])
    with ordinality as t (k, n);
-- De u3, que sí tiene acceso a S1. El día 30 todavía sale y el 31 ya no, y S2 es de otro instructor y no tiene acceso
insert into public.student_dates (user_id, kind, subject_id, day, note, is_private) values
  (pg_temp.id('u3'), 'ordinary', pg_temp.id('S1'), (select hoy - 30 from d7e), 'hace treinta', false),
  (pg_temp.id('u3'), 'ordinary', pg_temp.id('S1'), (select hoy - 31 from d7e), 'hace treinta y uno', false),
  (pg_temp.id('u3'), 'ordinary', pg_temp.id('S2'), (select hoy + 13 from d7e), 'de otra materia', false);
select pg_temp.as_user('in1');
select pg_temp.expect(
  (select array_agg(student_name || '|' || note order by day) from public.instr_student_dates())
    = array['7E Carla Prueba Ruiz|hace treinta', '7E xunidad|de xunidad', '7E xclase|de xclase',
      '7E Carla Prueba Ruiz|viejo parcial', '7E Ana Prueba Gómez|Temas 1 a 5'],
  'R4. El instructor ve un examen de quien no tiene acceso vigente, viejo o de otra materia, o le falta uno');
select pg_temp.expect(
  (select count(*) = 5 from public.instr_student_dates(pg_temp.id('S1')))
  and pg_temp.hint(format('select * from public.instr_student_dates(%L)', pg_temp.id('S2'))) = 'not_found',
  'R4. Con una materia elegida ve de más o de menos');
reset role;
select pg_temp.as_user('in2');
select pg_temp.expect(not exists (select 1 from public.instr_student_dates()), 'R4. Sale un alumno sin acceso a esa materia');
reset role;
-- Sin el aviso vigente sale el alias aunque la aceptación siga dada, y no se corrige un examen visible
delete from public.privacy_acceptances where user_id = pg_temp.id('u3');
select pg_temp.as_user('in1');
select pg_temp.expect(
  (select count(*) = 2 and bool_and(student_name = '7E Carla') from public.instr_student_dates()
    where note in ('viejo parcial', 'hace treinta')),
  'R4. Sale el nombre de quien no ha aceptado el aviso vigente');
reset role;
select pg_temp.as_user('u3');
select pg_temp.expect(
  pg_temp.hint(pg_temp.new_save('partial', 'S1', (select hoy + 10 from d7e), share => true, acc => true, i => pg_temp.id('v-parcial'))) = 'notice_required'
  and pg_temp.hint(pg_temp.old_save('partial', 'S1', (select hoy + 10 from d7e), 'x', false, pg_temp.id('v-parcial'), true)) = 'notice_required',
  'R4. Se corrige un examen visible sin el aviso vigente');
reset role;
-- La materia cambia de instructor
update public.subjects set instructor_id = pg_temp.id('in2') where id = pg_temp.id('S1');
select pg_temp.as_user('in1');
select pg_temp.expect(
  not exists (select 1 from public.instr_student_dates())
  and pg_temp.hint(format('select * from public.instr_student_dates(%L)', pg_temp.id('S1'))) = 'not_found',
  'R4. El instructor de antes sigue viendo los exámenes');
reset role;
select pg_temp.as_user('in2');
select pg_temp.expect((select count(*) = 5 from public.instr_student_dates()), 'R4. El instructor nuevo ve de más o de menos');
reset role;
rollback to savepoint r4;

-- ===================================================================== C1. El aviso y la aceptación
savepoint c1;
-- Con nombre completo, para distinguirlo del alias cuando retire la aceptación
update public.private_accounts set full_name = '7E Beto Completo' where user_id = pg_temp.id('u2');
select pg_temp.as_user('u2');
select pg_temp.expect(
  pg_temp.hint(pg_temp.new_save('partial', 'S1', (select hoy + 30 from d7e), share => true, acc => true)) = 'notice_required',
  'C1. Se comparte un examen sin el aviso vigente');
insert into public.privacy_acceptances (user_id, notice_version) values (pg_temp.id('u2'), '2026-12-22');
select pg_temp.expect(
  pg_temp.hint(pg_temp.new_save('partial', 'S1', (select hoy + 30 from d7e), share => true)) = 'consent_required'
  and pg_temp.hint(pg_temp.new_save('partial', 'S1', (select hoy + 30 from d7e), share => true, acc => null)) = 'consent_required'
  and public.my_student_dates_consent() is null, 'C1. Se comparte un examen sin aceptación');
-- Sin la casilla, o sin decir nada, es privado y no pide nada
select pg_temp.expect(
  pg_temp.hint(pg_temp.new_save('partial', 'S1', (select hoy + 31 from d7e), 'sin casilla', share => null, acc => true)) = 'ok',
  'C1. Un examen sin la casilla no se guarda');
select pg_temp.expect(
  (select is_private from public.my_calendar_dates() where title = 'sin casilla') and public.my_student_dates_consent() is null,
  'C1. Un examen sin la casilla quedó visible o registró una aceptación');
reset role;
-- Una de «otro» que era visible antes no exime de aceptar cuando pasa a examen
insert into public.student_dates (id, user_id, kind, subject_id, day, is_private)
  values (pg_temp.id('v-u2'), pg_temp.id('u2'), 'other', pg_temp.id('S1'), (select hoy + 32 from d7e), false);
select pg_temp.as_user('u2');
select pg_temp.expect(
  pg_temp.hint(pg_temp.new_save('partial', 'S1', (select hoy + 32 from d7e), share => true, i => pg_temp.id('v-u2'))) = 'consent_required'
  and pg_temp.hint(pg_temp.old_save('partial', 'S1', (select hoy + 32 from d7e), '', false, pg_temp.id('v-u2'))) = 'consent_required',
  'C1. Una fecha que nadie veía se vuelve visible sin aceptación');
insert into d7eids select 'beto', public.save_calendar_date(null, 'partial', pg_temp.id('S1'), (select hoy + 30 from d7e),
  p_note => 'beto', p_share => true, p_accept_name => true);
select pg_temp.expect(public.my_student_dates_consent() = now(), 'C1. La aceptación no quedó guardada');
reset role;
select pg_temp.as_user('in1');
select pg_temp.expect(
  (select count(*) = 1 and bool_and(student_name = '7E Beto Completo') from public.instr_student_dates() where note = 'beto'),
  'C1. Con la aceptación vigente no sale con su nombre completo');
reset role;
select pg_temp.as_user('u2');
-- Retirada, mover el examen que ya era visible no la vuelve a pedir. Uno nuevo o cambiarlo de materia sí
select public.withdraw_student_dates_consent();
select pg_temp.expect(
  pg_temp.hint(pg_temp.new_save('partial', 'S1', (select hoy + 33 from d7e), share => true, i => (select id from d7eids where k = 'beto'), n => 'beto')) = 'ok'
  and pg_temp.hint(pg_temp.new_save('ordinary', 'S1', (select hoy + 34 from d7e), share => true)) = 'consent_required'
  and pg_temp.hint(pg_temp.new_save('partial', 'S2', (select hoy + 33 from d7e), share => true, i => (select id from d7eids where k = 'beto'))) = 'consent_required',
  'C1. Mover un examen visible pide la aceptación otra vez, o uno nuevo o de otra materia no la pide');
reset role;
select pg_temp.expect(
  (select count(*) = 1 and bool_and(phrase = 'Acepto que el instructor de la materia vea esta fecha con mi nombre completo')
    from public.student_dates_consents where user_id = pg_temp.id('u2')), 'C1. Cambió la frase de la aceptación');
select pg_temp.as_user('in1');
select pg_temp.expect(
  (select count(*) = 1 and bool_and(student_name = '7E Beto') from public.instr_student_dates() where note = 'beto')
  and not exists (select 1 from public.instr_student_dates() r where r::text like '%Beto Completo%'),
  'C1. Con la aceptación retirada sigue saliendo el nombre completo, o no sale con su alias');
reset role;
-- Quitar la casilla lo esconde en el momento
select pg_temp.as_user('u2');
select public.save_calendar_date((select id from d7eids where k = 'beto'), 'partial', pg_temp.id('S1'), (select hoy + 33 from d7e), p_note => 'beto');
reset role;
select pg_temp.as_user('in1');
select pg_temp.expect(not exists (select 1 from public.instr_student_dates() where note = 'beto'), 'C1. Sin la casilla le sigue saliendo');
reset role;
rollback to savepoint c1;

-- ===================================================================== I1. Otro instructor, un alumno y el admin
select pg_temp.as_user('in2');
select pg_temp.expect(
  (select count(*) = 0 from public.instr_student_dates())
  and pg_temp.hint(format('select * from public.instr_student_dates(%L)', pg_temp.id('S1'))) = 'not_found',
  'I1. Otro instructor ve exámenes ajenos');
reset role;
select pg_temp.as_user('u1');
select pg_temp.expect(
  pg_temp.state('select * from public.instr_student_dates()') = '42501'
  and pg_temp.state('select * from public.student_dates_shown(array[]::uuid[], 10, 0)') = '42501'
  and pg_temp.state(format('select public.calendar_date_store(%L, null, ''other'', null, current_date, '''', true, false, true, ''x'', null, null, null)',
    pg_temp.id('u2'))) = '42501',
  'I1. Un alumno usa la función del instructor o una ayuda interna');
reset role;
select pg_temp.as_user('adm');
select pg_temp.expect(
  (select count(*) = 2 and bool_and(kind = 'partial') from public.instr_student_dates(pg_temp.id('S1'))),
  'I1. El admin ve algo más que los exámenes compartidos');
reset role;

-- ===================================================================== F1. La bandera apagada
savepoint f1;
update public.platform_settings set value = value || '{"studentDates": false}'::jsonb where key = 'feature_flags';
select pg_temp.as_user('u1');
select pg_temp.expect(
  pg_temp.hint('select * from public.my_calendar_dates()') = 'feature_off'
  and pg_temp.hint('select * from public.my_student_dates()') = 'feature_off'
  and pg_temp.hint(pg_temp.new_save('pending', null, (select hoy + 5 from d7e), 'x')) = 'feature_off'
  and pg_temp.hint(pg_temp.old_save('other', null, (select hoy + 5 from d7e), 'x', true)) = 'feature_off'
  and pg_temp.hint(format('select public.set_calendar_date_done(%L, true)', (select id from d7eids where k = 'bata'))) = 'feature_off',
  'F1. Con la bandera apagada se lee o se guarda');
-- El archivo de Mis datos. La página anterior lee la tabla con estas columnas y solo entiende cuatro tipos. La nueva recibe
-- también los dos pendientes, con sus campos
select pg_temp.expect(
  (select count(*) = 6 and bool_and(t.kind in ('partial', 'ordinary', 'extraordinary', 'other'))
    from (select id, kind, subject_id, day, note, is_private from public.student_dates) t),
  'F1. El archivo de la página anterior recibe pendientes, o le faltan fechas');
select pg_temp.expect(
  (select count(*) = 8 and count(*) filter (where kind = 'pending') = 2
      and bool_or(title = 'Comprar bata') and bool_or(title = 'Primer parcial' and starts_at_time = time '08:00')
    from public.my_calendar_dates_export()),
  'F1. Con la bandera apagada el alumno no puede descargar todas sus fechas y pendientes');
select public.delete_student_date((select id from d7eids where k = 'bata'));
reset role;
select pg_temp.expect(not exists (select 1 from public.student_dates where id = (select id from d7eids where k = 'bata')),
  'F1. Con la bandera apagada no se puede borrar un pendiente');
rollback to savepoint f1;

-- ===================================================================== D1. Otro dispositivo activo
savepoint d1;
insert into public.device_sessions (user_id, device_id, label, session_id)
  values (pg_temp.id('u1'), '7e-otro', 'Otro equipo', '7e-sesion-activa');
do $$
declare
  v_sid text;
  c text;
  r text;
begin
  foreach v_sid in array array['7e-sesion-vieja', null] loop
    perform pg_temp.as_user('u1', v_sid);
    foreach c in array array[
      'select * from public.my_calendar_dates()',
      'select * from public.my_calendar_dates_export()',
      pg_temp.new_save('pending', null, (select hoy + 5 from d7e), 'x'),
      format('select public.set_calendar_date_done(%L, true)', (select id from d7eids where k = 'bata'))] loop
      -- El hint tiene que venir vacío, así 42501 solo puede ser del dispositivo
      r := pg_temp.hint(c);
      perform pg_temp.expect(r = '42501',
        format('D1. Un equipo que no es el activo pudo con %s. Sesión %s, respuesta %s', c, coalesce(v_sid, 'ninguna'), r));
    end loop;
    execute 'reset role';
  end loop;
end $$;
select pg_temp.as_user('u1', '7e-sesion-activa');
select pg_temp.expect(exists (select 1 from public.my_calendar_dates()), 'D1. El equipo activo no puede leer');
reset role;
rollback to savepoint d1;

-- ===================================================================== B1. Borrar mis datos y eliminar la cuenta
select pg_temp.as_user('u1');
select public.delete_my_data();
reset role;
select pg_temp.expect(
  not exists (select 1 from public.student_dates where user_id = pg_temp.id('u1'))
  and (select count(*) = 3 from public.student_dates where user_id = pg_temp.id('u2')),
  'B1. Borrar mis datos dejó pendientes propios o quitó ajenos');
select pg_temp.as_user('u4');
select public.delete_my_account();
reset role;
select pg_temp.expect(not exists (select 1 from public.student_dates where user_id = pg_temp.id('u4')),
  'B1. Al eliminar la cuenta quedaron sus pendientes');

rollback;

\echo 'TODAS LAS PRUEBAS DEL CALENDARIO CON HORA Y PENDIENTES PASARON'
