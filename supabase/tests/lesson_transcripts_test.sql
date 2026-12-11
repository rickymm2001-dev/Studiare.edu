-- Pruebas de la transcripción de la clase (migración 20270106000001_lesson_transcripts.sql). Corre sobre la misma base
-- que las demás, con usuarios y catálogo propios (prefijo lt, ids que salen del nombre) y dentro de una sola transacción
-- que se deshace al final. Los textos son de relleno, sin contenido médico. Una consulta no ve lo que escribe una
-- función volátil llamada en esa misma sentencia, así que cada escritura va en una sentencia y cada lectura de su
-- efecto en otra
-- Prueba
--   T1  la tabla no se lee ni se escribe directo, sin políticas, y la base cuida sus checks
--   T2  permisos de las funciones
--   T3  guardar, leer el borrador, publicar, corregir y reemplazar, como el instructor dueño
--   T4  lectura del alumno. Solo publicada y con acceso vigente, la clase de muestra, vencido, borrador, dispositivo,
--       sin sesión y anon. Sin acceso nunca hay texto
--   T5  quién usa las funciones del instructor. Otro instructor, alumno, admin con bitácora, otro dispositivo
--   T6  validaciones del servidor con su hint
--   T7  la limpieza del texto y de los tiempos
\set ON_ERROR_STOP on

-- Los ids salen del nombre, así no hay que listarlos
create or replace function pg_temp.id(k text) returns uuid language sql immutable as $$
  select md5('lt:' || k)::uuid
$$;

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
  return coalesce(nullif(h, ''), sqlstate);
end $$;

-- Dos segmentos válidos de relleno
create or replace function pg_temp.segs() returns jsonb language sql immutable as $$
  select '[{"start": 1, "end": 3.5, "text": "Texto de prueba uno"}, {"start": 4, "end": 6, "text": "Texto de prueba dos"}]'::jsonb
$$;

-- Lo que contesta lesson_transcript para una clase y parte
create or replace function pg_temp.read(k text, p integer default 1) returns jsonb language sql as $$
  select public.lesson_transcript(pg_temp.id(k), p)
$$;

-- ===================================================================== Preparación, dentro de la transacción
begin;

insert into auth.users (id, email, raw_user_meta_data) values
  (pg_temp.id('adm'), 'lt-admin@x.mx', '{"alias":"LT Admin"}'),
  (pg_temp.id('in1'), 'lt-instructor1@x.mx', '{"alias":"LT Instructor 1"}'),
  (pg_temp.id('in2'), 'lt-instructor2@x.mx', '{"alias":"LT Instructor 2"}'),
  (pg_temp.id('u1'), 'lt-sin-acceso@x.mx', '{"alias":"LT Sin acceso"}'),
  (pg_temp.id('u2'), 'lt-materia@x.mx', '{"alias":"LT Materia"}'),
  (pg_temp.id('u3'), 'lt-vencido@x.mx', '{"alias":"LT Vencido"}'),
  (pg_temp.id('u4'), 'lt-dispositivo@x.mx', '{"alias":"LT Dispositivo"}'),
  (pg_temp.id('u5'), 'lt-otra-clase@x.mx', '{"alias":"LT Otra clase"}');
update public.user_roles set role = 'admin' where user_id = pg_temp.id('adm');
update public.user_roles set role = 'instructor' where user_id in (pg_temp.id('in1'), pg_temp.id('in2'));

-- S1 de in1 con B1 (L1, la muestra LS, LD en borrador y L2). S2 de in2 con L9
insert into public.subjects (id, slug, title, instructor_id, status, position) values
  (pg_temp.id('S1'), 'lt-materia-uno', 'LT Materia uno', pg_temp.id('in1'), 'published', 1),
  (pg_temp.id('S2'), 'lt-materia-dos', 'LT Materia dos', pg_temp.id('in2'), 'published', 2);
insert into public.blocks (id, subject_id, slug, title, status, position) values
  (pg_temp.id('B1'), pg_temp.id('S1'), 'lt-bloque-uno', 'LT Bloque uno', 'published', 1),
  (pg_temp.id('B2'), pg_temp.id('S2'), 'lt-bloque-dos', 'LT Bloque dos', 'published', 1);
insert into public.lessons (id, block_id, title, status, position, is_free_sample) values
  (pg_temp.id('L1'), pg_temp.id('B1'), 'LT Clase uno', 'published', 1, false),
  (pg_temp.id('LS'), pg_temp.id('B1'), 'LT Clase de muestra', 'published', 2, true),
  (pg_temp.id('LD'), pg_temp.id('B1'), 'LT Clase en borrador', 'draft', 3, false),
  (pg_temp.id('L2'), pg_temp.id('B1'), 'LT Clase dos', 'published', 4, false),
  (pg_temp.id('L9'), pg_temp.id('B2'), 'LT Clase ajena', 'published', 1, false);

-- u2 la materia 1. u3 la materia 1 vencida. u4 el bloque 1 con un dispositivo registrado. u5 solo la clase dos
select public.grant_access(pg_temp.id('u2'), 'subject', pg_temp.id('S1'), '2026-01-01 00:00:00+00', '2030-06-01 00:00:00+00', 'migration');
select public.grant_access(pg_temp.id('u3'), 'subject', pg_temp.id('S1'), now() - interval '400 days',
  now() - interval '35 days', 'migration');
select public.grant_access(pg_temp.id('u4'), 'block', pg_temp.id('B1'), '2026-01-01 00:00:00+00', '2030-06-01 00:00:00+00', 'migration');
select public.grant_access(pg_temp.id('u5'), 'lesson', pg_temp.id('L2'), '2026-01-01 00:00:00+00', '2030-06-01 00:00:00+00', 'migration');
insert into public.device_sessions (user_id, device_id, label, session_id)
  values (pg_temp.id('u4'), 'lt-dev', 'Chrome en Windows', 'ses-real');

-- ===================================================================== T1. La tabla
select pg_temp.expect(
  not has_table_privilege('anon', 'public.lesson_transcripts', 'select,insert,update,delete')
  and not has_table_privilege('authenticated', 'public.lesson_transcripts', 'select,insert,update,delete')
  and not has_table_privilege('service_role', 'public.lesson_transcripts', 'select,insert,update,delete')
  and (select relrowsecurity from pg_class where oid = 'public.lesson_transcripts'::regclass)
  and (select count(*) = 0 from pg_policies where schemaname = 'public' and tablename = 'lesson_transcripts'),
  'T1. lesson_transcripts tiene permisos o políticas para la API, o no tiene RLS');
select pg_temp.as_anon();
select pg_temp.expect(
  pg_temp.state($q$select * from public.lesson_transcripts$q$) = '42501',
  'T1. anon pudo leer lesson_transcripts');
reset role;
select pg_temp.as_user('in1');
select pg_temp.expect(
  pg_temp.state($q$select * from public.lesson_transcripts$q$) = '42501'
  and pg_temp.state(format(
    $q$insert into public.lesson_transcripts (lesson_id, part, segments, source) values (%L, 1, '[{"start":0,"end":1,"text":"x"}]', 'upload')$q$,
    pg_temp.id('L1'))) = '42501',
  'T1. Una sesión pudo leer o escribir lesson_transcripts directo');
reset role;
-- Los checks de la tabla, aunque alguien escriba sin pasar por las funciones
select pg_temp.expect(
  pg_temp.state(format($q$insert into public.lesson_transcripts (lesson_id, part, segments, source) values (%L, 0, '[{"start":0,"end":1,"text":"x"}]', 'upload')$q$, pg_temp.id('L1'))) = '23514'
  and pg_temp.state(format($q$insert into public.lesson_transcripts (lesson_id, part, segments, source) values (%L, 1, '[]', 'upload')$q$, pg_temp.id('L1'))) = '23514'
  and pg_temp.state(format($q$insert into public.lesson_transcripts (lesson_id, part, segments, source) values (%L, 1, '{}', 'upload')$q$, pg_temp.id('L1'))) = '23514'
  and pg_temp.state(format($q$insert into public.lesson_transcripts (lesson_id, part, segments, source) values (%L, 1, '[{"start":0,"end":1,"text":"x"}]', 'otra')$q$, pg_temp.id('L1'))) = '23514'
  and pg_temp.state(format($q$insert into public.lesson_transcripts (lesson_id, part, segments, source, published) values (%L, 1, '[{"start":0,"end":1,"text":"x"}]', 'upload', true)$q$, pg_temp.id('L1'))) = '23514',
  'T1. La tabla aceptó una parte, unos segmentos, un origen o una publicación sin fecha inválidos');
select pg_temp.expect((select count(*) = 0 from public.lesson_transcripts where lesson_id = pg_temp.id('L1')),
  'T1. Un renglón inválido quedó en la tabla');

-- ===================================================================== T2. Permisos de las funciones
do $$
declare
  r record;
  n integer := 0;
  v_session constant text[] := array['lesson_transcript', 'instructor_lesson_transcript',
    'instructor_save_lesson_transcript', 'instructor_publish_lesson_transcript'];
  v_internal constant text[] := array['lesson_transcript_clean'];
begin
  for r in
    select p.oid::regprocedure::text as f, p.proname::text as name, p.proacl, p.prosecdef,
      exists (select 1 from unnest(p.proconfig) c where c like 'search_path=%') as pinned
    from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
    where ns.nspname = 'public' and p.proname = any (v_session || v_internal)
  loop
    n := n + 1;
    if r.proacl is null or exists (select 1 from aclexplode(r.proacl) a where a.grantee = 0) then
      raise exception 'FALLA T2. public puede ejecutar %', r.f;
    end if;
    if has_function_privilege('anon', r.f, 'execute') or has_function_privilege('service_role', r.f, 'execute') then
      raise exception 'FALLA T2. anon o service_role pueden ejecutar %', r.f;
    end if;
    if has_function_privilege('authenticated', r.f, 'execute') <> (r.name = any (v_session)) then
      raise exception 'FALLA T2. authenticated tiene un permiso equivocado en %', r.f;
    end if;
    if not r.prosecdef or not r.pinned then
      raise exception 'FALLA T2. % no es security definer con search_path fijo', r.f;
    end if;
  end loop;
  if n <> cardinality(v_session || v_internal) then
    raise exception 'FALLA T2. Se esperaban % funciones y hay %', cardinality(v_session || v_internal), n;
  end if;
end $$;

-- ===================================================================== T3. El instructor dueño
-- Sin transcripción el editor recibe null y el alumno none
select pg_temp.as_user('in1');
select pg_temp.expect(public.instructor_lesson_transcript(pg_temp.id('L1'), 1) is null,
  'T3. Una parte sin transcripción no devolvió null al instructor');
reset role;
select pg_temp.as_user('u2');
select pg_temp.expect(pg_temp.read('L1') = '{"ok": false, "reason": "none"}'::jsonb,
  'T3. Sin transcripción el alumno no recibió none');
reset role;

-- Sube un archivo. Queda en borrador y sin corregir
select pg_temp.as_user('in1');
select pg_temp.expect(
  (select r ->> 'source' = 'upload' and (r ->> 'corrected')::boolean = false and (r ->> 'published')::boolean = false
     and (r ->> 'segment_count')::integer = 2 and r ->> 'published_at' is null and not (r ? 'segments')
   from (select public.instructor_save_lesson_transcript(pg_temp.id('L1'), 1, pg_temp.segs(), 'upload') as r) x),
  'T3. Guardar una subida no devolvió su estado de borrador');
select pg_temp.expect(
  (select r -> 'segments' = pg_temp.segs() and (r ->> 'published')::boolean = false and r ->> 'source' = 'upload'
   from (select public.instructor_lesson_transcript(pg_temp.id('L1'), 1) as r) x),
  'T3. El instructor no lee su borrador con los segmentos');
reset role;
select pg_temp.expect(
  (select updated_by = pg_temp.id('in1') and not published and not corrected
   from public.lesson_transcripts where lesson_id = pg_temp.id('L1') and part = 1),
  'T3. El renglón guardado no tiene a quien lo guardó o no quedó en borrador');
-- El borrador no lo ve el alumno, ni siquiera con acceso
select pg_temp.as_user('u2');
select pg_temp.expect(pg_temp.read('L1') = '{"ok": false, "reason": "none"}'::jsonb,
  'T3. El alumno vio un borrador');
reset role;

-- Publica. La segunda vez no cambia nada
select pg_temp.as_user('in1');
select pg_temp.expect(public.instructor_publish_lesson_transcript(pg_temp.id('L1'), 1, true) = true,
  'T3. Publicar no devolvió true');
select pg_temp.expect(public.instructor_publish_lesson_transcript(pg_temp.id('L1'), 1, true) = false,
  'T3. Publicar una publicada no devolvió false');
reset role;
select pg_temp.expect(
  (select published and published_at is not null from public.lesson_transcripts
   where lesson_id = pg_temp.id('L1') and part = 1),
  'T3. La transcripción no quedó publicada con fecha');
select pg_temp.as_user('u2');
select pg_temp.expect(
  (select r ->> 'ok' = 'true' and (r ->> 'part')::integer = 1 and (r ->> 'corrected')::boolean = false
     and r -> 'segments' = pg_temp.segs() and not (r ? 'updated_by') and not (r ? 'source')
     and r::text !~* '@'
   from (select pg_temp.read('L1') as r) x),
  'T3. El alumno con acceso no recibió la transcripción publicada, o recibió de más');
-- Otra parte de la misma clase no tiene
select pg_temp.expect(pg_temp.read('L1', 2) = '{"ok": false, "reason": "none"}'::jsonb,
  'T3. Una parte sin transcripción no dio none');
reset role;

-- Corrige. Sigue publicada, conserva el origen y queda corregida
select pg_temp.as_user('in1');
select pg_temp.expect(
  (select r ->> 'source' = 'upload' and (r ->> 'corrected')::boolean and (r ->> 'published')::boolean
     and (r ->> 'segment_count')::integer = 1
   from (select public.instructor_save_lesson_transcript(pg_temp.id('L1'), 1,
     '[{"start": 2, "end": 4, "text": "Texto corregido de prueba"}]'::jsonb, 'edit') as r) x),
  'T3. Corregir no conservó la publicación y el origen, o no marcó corregida');
reset role;
select pg_temp.as_user('u2');
select pg_temp.expect(
  (select (r ->> 'corrected')::boolean and r -> 'segments' -> 0 ->> 'text' = 'Texto corregido de prueba'
   from (select pg_temp.read('L1') as r) x),
  'T3. El alumno no vio la corrección');
reset role;

-- Una subida nueva reemplaza todo y la regresa a borrador sin corregir
select pg_temp.as_user('in1');
select public.instructor_save_lesson_transcript(pg_temp.id('L1'), 1, pg_temp.segs(), 'auto');
reset role;
select pg_temp.expect(
  (select source = 'auto' and not corrected and not published and published_at is null
     and jsonb_array_length(segments) = 2
   from public.lesson_transcripts where lesson_id = pg_temp.id('L1') and part = 1),
  'T3. Reemplazar no regresó la transcripción a borrador sin corregir');
-- Despublicar una en borrador no cambia nada. Publicar y despublicar cambian la fecha
select pg_temp.as_user('in1');
select pg_temp.expect(public.instructor_publish_lesson_transcript(pg_temp.id('L1'), 1, false) = false,
  'T3. Despublicar un borrador no devolvió false');
select public.instructor_publish_lesson_transcript(pg_temp.id('L1'), 1, true);
select pg_temp.expect(public.instructor_publish_lesson_transcript(pg_temp.id('L1'), 1, false) = true,
  'T3. Despublicar no devolvió true');
reset role;
select pg_temp.expect(
  (select not published and published_at is null from public.lesson_transcripts
   where lesson_id = pg_temp.id('L1') and part = 1),
  'T3. Despublicar no quitó la fecha');
-- Una corrección sin transcripción previa nace en borrador, corregida y como subida a mano
select pg_temp.as_user('in1');
select public.instructor_save_lesson_transcript(pg_temp.id('L1'), 3, pg_temp.segs(), 'edit');
reset role;
select pg_temp.expect(
  (select source = 'upload' and corrected and not published from public.lesson_transcripts
   where lesson_id = pg_temp.id('L1') and part = 3),
  'T3. Una corrección nueva no nació en borrador y corregida');
-- El dueño no deja renglón en la bitácora del admin
select pg_temp.expect(
  (select count(*) = 0 from public.admin_course_actions
   where action = 'instructor_panel_write' and actor_id = pg_temp.id('in1')),
  'T3. El dueño dejó renglón en la bitácora del admin');

-- ===================================================================== T4. Lectura del alumno
-- Se deja publicada la parte 1 de L1, una de la muestra, una de la clase en borrador y una de L2
select pg_temp.as_user('in1');
select public.instructor_publish_lesson_transcript(pg_temp.id('L1'), 1, true);
select public.instructor_save_lesson_transcript(pg_temp.id('LS'), 1, pg_temp.segs(), 'upload');
select public.instructor_publish_lesson_transcript(pg_temp.id('LS'), 1, true);
select public.instructor_save_lesson_transcript(pg_temp.id('LD'), 1, pg_temp.segs(), 'upload');
select public.instructor_publish_lesson_transcript(pg_temp.id('LD'), 1, true);
select public.instructor_save_lesson_transcript(pg_temp.id('L2'), 1, pg_temp.segs(), 'upload');
select public.instructor_publish_lesson_transcript(pg_temp.id('L2'), 1, true);
reset role;

-- Sin acceso. Solo la razón, nunca el texto
select pg_temp.as_user('u1');
select pg_temp.expect(
  pg_temp.read('L1') = '{"ok": false, "reason": "no_access"}'::jsonb
  and pg_temp.read('L2') = '{"ok": false, "reason": "no_access"}'::jsonb
  and pg_temp.read('L9') = '{"ok": false, "reason": "no_access"}'::jsonb
  and public.lesson_transcript(pg_temp.id('nada'), 1) = '{"ok": false, "reason": "no_access"}'::jsonb
  and public.lesson_transcript(null, 1) = '{"ok": false, "reason": "no_access"}'::jsonb,
  'T4. Sin acceso no se recibió no_access, o se recibió texto');
-- La clase de muestra sí, sin comprar
select pg_temp.expect((pg_temp.read('LS') ->> 'ok') = 'true',
  'T4. La clase de muestra no dio su transcripción');
-- Una parte fuera de rango no deja adivinar
select pg_temp.expect(
  pg_temp.read('LS', 0) = '{"ok": false, "reason": "no_access"}'::jsonb
  and pg_temp.read('LS', 21) = '{"ok": false, "reason": "no_access"}'::jsonb
  and public.lesson_transcript(pg_temp.id('LS'), null) = '{"ok": false, "reason": "no_access"}'::jsonb,
  'T4. Una parte fuera de rango no dio no_access');
reset role;
-- Acceso vencido
select pg_temp.as_user('u3');
select pg_temp.expect(pg_temp.read('L1') = '{"ok": false, "reason": "no_access"}'::jsonb,
  'T4. Con el acceso vencido se recibió la transcripción');
reset role;
-- Acceso a otra clase del bloque, no a esta
select pg_temp.as_user('u5');
select pg_temp.expect(
  pg_temp.read('L1') = '{"ok": false, "reason": "no_access"}'::jsonb and (pg_temp.read('L2') ->> 'ok') = 'true',
  'T4. El acceso de una clase no se limitó a esa clase');
reset role;
-- La clase en borrador no la ve el alumno aunque tenga la materia. El dueño sí, porque la administra
select pg_temp.as_user('u2');
select pg_temp.expect(pg_temp.read('LD') = '{"ok": false, "reason": "no_access"}'::jsonb,
  'T4. Una clase en borrador dio su transcripción al alumno');
reset role;
select pg_temp.as_user('in1');
select pg_temp.expect((pg_temp.read('LD') ->> 'ok') = 'true',
  'T4. El dueño no vio la transcripción de su clase en borrador');
reset role;
-- Dispositivo. Una sesión que no es la activa recibe device y ningún texto. La activa sí lee
select pg_temp.as_user('u4', 'ses-otra');
select pg_temp.expect(pg_temp.read('L1') = '{"ok": false, "reason": "device"}'::jsonb,
  'T4. Un dispositivo que no es el activo no recibió device');
reset role;
select pg_temp.as_user('u4', 'ses-real');
select pg_temp.expect((pg_temp.read('L1') ->> 'ok') = 'true',
  'T4. El dispositivo activo no recibió la transcripción');
reset role;
-- Sin sesión lanza 28000. anon ni llega al cuerpo
select pg_temp.as_no_session();
select pg_temp.expect(
  pg_temp.state(format($q$select public.lesson_transcript(%L, 1)$q$, pg_temp.id('LS'))) = '28000',
  'T4. Sin sesión no lanzó 28000');
reset role;
select pg_temp.as_anon();
select pg_temp.expect(
  pg_temp.state(format($q$select public.lesson_transcript(%L, 1)$q$, pg_temp.id('LS'))) = '42501',
  'T4. anon pudo leer una transcripción, aun de la clase de muestra');
reset role;

-- ===================================================================== T5. Quién usa las funciones del instructor
-- Otro instructor contesta como si no existiera, sin escribir nada
select pg_temp.as_user('in2');
select pg_temp.expect(
  pg_temp.hint(format($q$select public.instructor_lesson_transcript(%L, 1)$q$, pg_temp.id('L1'))) = 'not_found'
  and pg_temp.hint(format($q$select public.instructor_save_lesson_transcript(%L, 1, %L::jsonb, 'upload')$q$,
    pg_temp.id('L1'), pg_temp.segs())) = 'not_found'
  and pg_temp.hint(format($q$select public.instructor_publish_lesson_transcript(%L, 1, false)$q$, pg_temp.id('L1'))) = 'not_found'
  and pg_temp.hint(format($q$select public.instructor_lesson_transcript(%L, 1)$q$, pg_temp.id('nada'))) = 'not_found'
  and pg_temp.hint($q$select public.instructor_lesson_transcript(null, 1)$q$) = 'not_found',
  'T5. Otro instructor no recibió not_found');
reset role;
select pg_temp.expect(
  (select published from public.lesson_transcripts where lesson_id = pg_temp.id('L1') and part = 1),
  'T5. Otro instructor despublicó una transcripción ajena');
-- El alumno, aun con acceso, no usa el panel
select pg_temp.as_user('u2');
select pg_temp.expect(
  pg_temp.state(format($q$select public.instructor_lesson_transcript(%L, 1)$q$, pg_temp.id('L1'))) = '42501'
  and pg_temp.state(format($q$select public.instructor_save_lesson_transcript(%L, 1, %L::jsonb, 'upload')$q$,
    pg_temp.id('L1'), pg_temp.segs())) = '42501'
  and pg_temp.state(format($q$select public.instructor_publish_lesson_transcript(%L, 1, false)$q$, pg_temp.id('L1'))) = '42501',
  'T5. Un alumno pudo usar las funciones del instructor');
reset role;
-- Sin sesión 28000 y anon no llega
select pg_temp.as_no_session();
select pg_temp.expect(
  pg_temp.state(format($q$select public.instructor_lesson_transcript(%L, 1)$q$, pg_temp.id('L1'))) = '28000',
  'T5. Sin sesión no lanzó 28000');
reset role;
select pg_temp.as_anon();
select pg_temp.expect(
  pg_temp.state(format($q$select public.instructor_save_lesson_transcript(%L, 1, %L::jsonb, 'upload')$q$,
    pg_temp.id('L1'), pg_temp.segs())) = '42501',
  'T5. anon pudo guardar una transcripción');
reset role;
-- El instructor desde un dispositivo que no es el activo
insert into public.device_sessions (user_id, device_id, label, session_id)
  values (pg_temp.id('in1'), 'lt-dev-in1', 'Chrome en Windows', 'ses-in1');
select pg_temp.as_user('in1', 'ses-otra');
select pg_temp.expect(
  pg_temp.state(format($q$select public.instructor_save_lesson_transcript(%L, 1, %L::jsonb, 'upload')$q$,
    pg_temp.id('L1'), pg_temp.segs())) = '42501',
  'T5. Un instructor pudo guardar desde un dispositivo que no es el activo');
reset role;
delete from public.device_sessions where user_id = pg_temp.id('in1');
-- El admin escribe en una materia ajena y deja su renglón, sin correos
select pg_temp.as_user('adm');
select public.instructor_save_lesson_transcript(pg_temp.id('L9'), 1, pg_temp.segs(), 'upload');
select public.instructor_publish_lesson_transcript(pg_temp.id('L9'), 1, true);
reset role;
select pg_temp.expect(
  (select count(*) = 2
     and bool_and(target_user = pg_temp.id('in2') and detail::text !~* '@')
     and bool_or(detail ->> 'what' = 'save_transcript')
     and bool_or(detail ->> 'what' = 'publish_transcript')
   from public.admin_course_actions
   where action = 'instructor_panel_write' and actor_id = pg_temp.id('adm')),
  'T5. El admin no dejó sus renglones en la bitácora');
select pg_temp.as_user('adm');
select pg_temp.expect(
  (select (r ->> 'published')::boolean from (select public.instructor_lesson_transcript(pg_temp.id('L9'), 1) as r) x),
  'T5. El admin no lee la transcripción de una materia ajena');
reset role;

-- ===================================================================== T6. Validaciones del servidor
select pg_temp.as_user('in1');
select pg_temp.expect(
  pg_temp.hint(format($q$select public.instructor_save_lesson_transcript(%L, 1, null, 'upload')$q$, pg_temp.id('L2'))) = 'invalid_segments'
  and pg_temp.hint(format($q$select public.instructor_save_lesson_transcript(%L, 1, '{"a": 1}', 'upload')$q$, pg_temp.id('L2'))) = 'invalid_segments'
  and pg_temp.hint(format($q$select public.instructor_save_lesson_transcript(%L, 1, '["texto"]', 'upload')$q$, pg_temp.id('L2'))) = 'invalid_segments'
  and pg_temp.hint(format($q$select public.instructor_save_lesson_transcript(%L, 1, '[{"start": 1, "end": 2}]', 'upload')$q$, pg_temp.id('L2'))) = 'invalid_segments'
  and pg_temp.hint(format($q$select public.instructor_save_lesson_transcript(%L, 1, '[{"start": "1", "end": 2, "text": "x"}]', 'upload')$q$, pg_temp.id('L2'))) = 'invalid_segments'
  and pg_temp.hint(format($q$select public.instructor_save_lesson_transcript(%L, 1, '[{"start": 1, "end": 2, "text": 5}]', 'upload')$q$, pg_temp.id('L2'))) = 'invalid_segments'
  and pg_temp.hint(format($q$select public.instructor_save_lesson_transcript(%L, 1, '[]', 'upload')$q$, pg_temp.id('L2'))) = 'empty_transcript',
  'T6. Una forma inválida no dio invalid_segments o empty_transcript');
select pg_temp.expect(
  pg_temp.hint(format($q$select public.instructor_save_lesson_transcript(%L, 1, %L::jsonb, 'upload')$q$, pg_temp.id('L2'),
    (select jsonb_agg(jsonb_build_object('start', n, 'end', n, 'text', 'x')) from generate_series(1, 4001) n))) = 'too_many_segments',
  'T6. Más de 4,000 segmentos no dio too_many_segments');
select pg_temp.expect(
  pg_temp.hint(format($q$select public.instructor_save_lesson_transcript(%L, 1, '[{"start": -1, "end": 2, "text": "x"}]', 'upload')$q$, pg_temp.id('L2'))) = 'invalid_time'
  and pg_temp.hint(format($q$select public.instructor_save_lesson_transcript(%L, 1, '[{"start": 3, "end": 2, "text": "x"}]', 'upload')$q$, pg_temp.id('L2'))) = 'invalid_time'
  and pg_temp.hint(format($q$select public.instructor_save_lesson_transcript(%L, 1, '[{"start": 1, "end": 86401, "text": "x"}]', 'upload')$q$, pg_temp.id('L2'))) = 'invalid_time'
  and pg_temp.hint(format($q$select public.instructor_save_lesson_transcript(%L, 1, '[{"start": 5, "end": 6, "text": "a"}, {"start": 1, "end": 2, "text": "b"}]', 'upload')$q$, pg_temp.id('L2'))) = 'segment_order',
  'T6. Un minuto inválido o fuera de orden no dio su hint');
select pg_temp.expect(
  pg_temp.hint(format($q$select public.instructor_save_lesson_transcript(%L, 1, '[{"start": 1, "end": 2, "text": "   "}]', 'upload')$q$, pg_temp.id('L2'))) = 'segment_empty'
  and pg_temp.hint(format($q$select public.instructor_save_lesson_transcript(%L, 1, %L::jsonb, 'upload')$q$, pg_temp.id('L2'),
    jsonb_build_array(jsonb_build_object('start', 1, 'end', 2, 'text', repeat('t', 501))))) = 'segment_too_long'
  and pg_temp.hint(format($q$select public.instructor_save_lesson_transcript(%L, 1, '[{"start": 1, "end": 2, "text": "<b>negrita</b>"}]', 'upload')$q$, pg_temp.id('L2'))) = 'segment_html'
  and pg_temp.hint(format($q$select public.instructor_save_lesson_transcript(%L, 1, '[{"start": 1, "end": 2, "text": "a > b"}]', 'upload')$q$, pg_temp.id('L2'))) = 'segment_html',
  'T6. Un texto vacío, largo o con HTML no dio su hint');
select pg_temp.expect(
  pg_temp.hint(format($q$select public.instructor_save_lesson_transcript(%L, 1, %L::jsonb, 'otro')$q$, pg_temp.id('L2'), pg_temp.segs())) = 'invalid_source'
  and pg_temp.hint(format($q$select public.instructor_save_lesson_transcript(%L, 1, %L::jsonb, null)$q$, pg_temp.id('L2'), pg_temp.segs())) = 'invalid_source'
  and pg_temp.hint(format($q$select public.instructor_save_lesson_transcript(%L, 0, %L::jsonb, 'upload')$q$, pg_temp.id('L2'), pg_temp.segs())) = 'invalid_part'
  and pg_temp.hint(format($q$select public.instructor_save_lesson_transcript(%L, 21, %L::jsonb, 'upload')$q$, pg_temp.id('L2'), pg_temp.segs())) = 'invalid_part'
  and pg_temp.hint(format($q$select public.instructor_lesson_transcript(%L, 0)$q$, pg_temp.id('L2'))) = 'invalid_part'
  and pg_temp.hint(format($q$select public.instructor_publish_lesson_transcript(%L, 0, true)$q$, pg_temp.id('L2'))) = 'invalid_part'
  and pg_temp.hint(format($q$select public.instructor_publish_lesson_transcript(%L, 1, null)$q$, pg_temp.id('L2'))) = 'invalid'
  and pg_temp.hint(format($q$select public.instructor_publish_lesson_transcript(%L, 5, true)$q$, pg_temp.id('L2'))) = 'no_transcript',
  'T6. Un origen, una parte o una publicación inválida no dio su hint');
reset role;
-- Nada de lo inválido cambió la transcripción de L2 ni dejó partes nuevas
select pg_temp.expect(
  (select count(*) = 1 from public.lesson_transcripts where lesson_id = pg_temp.id('L2'))
  and (select segments = pg_temp.segs() and published from public.lesson_transcripts
       where lesson_id = pg_temp.id('L2') and part = 1),
  'T6. Un guardado inválido cambió la transcripción');

-- ===================================================================== T7. La limpieza
select pg_temp.as_user('in1');
select public.instructor_save_lesson_transcript(pg_temp.id('L2'), 2,
  '[{"start": 1.23456, "end": 2.0004, "text": "  Texto   con\n espacios  "}, {"start": 1.2346, "end": 3, "text": "Otro"}]'::jsonb,
  'upload');
reset role;
select pg_temp.expect(
  (select segments = '[{"start": 1.235, "end": 2.000, "text": "Texto con espacios"}, {"start": 1.235, "end": 3, "text": "Otro"}]'::jsonb
   from public.lesson_transcripts where lesson_id = pg_temp.id('L2') and part = 2),
  'T7. Los segmentos no quedaron limpios y a milésimas');
-- Cuatro mil segmentos sí caben
select pg_temp.as_user('in1');
select public.instructor_save_lesson_transcript(pg_temp.id('L2'), 4,
  (select jsonb_agg(jsonb_build_object('start', n, 'end', n + 1, 'text', 'Segmento de prueba ' || n) order by n)
   from generate_series(1, 4000) n), 'upload');
reset role;
select pg_temp.expect(
  (select jsonb_array_length(segments) = 4000 from public.lesson_transcripts
   where lesson_id = pg_temp.id('L2') and part = 4),
  'T7. Cuatro mil segmentos no cupieron');
-- Borrar la clase borra su transcripción
delete from public.lesson_transcripts where lesson_id = pg_temp.id('LD');
select pg_temp.expect(
  (select confdeltype = 'c' from pg_constraint
   where conrelid = 'public.lesson_transcripts'::regclass and contype = 'f'
     and confrelid = 'public.lessons'::regclass),
  'T7. La transcripción no se borra con su clase');

rollback;

\echo 'TODAS LAS PRUEBAS DE LA TRANSCRIPCIÓN PASARON'
