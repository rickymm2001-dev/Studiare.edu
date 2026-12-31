-- Pruebas del aviso de clase sin video en el editor de curso (migración 20270215000003_instructor_subject_video.sql). Usa
-- usuarios y catálogo propios (prefijo hv, datos inventados) y todo va en una transacción que se deshace entera
--   P1  permisos y forma de instr_get_subject. Una sola versión, solo con sesión, security definer, stable y con el
--       search_path exacto
--   V1  has_video por clase. Con video de Bunny, de YouTube, en dos partes o junto a otros materiales es true. Con solo un
--       PDF o una imagen, o sin nada, es false. Siempre es un booleano. file_count cuenta solo PDF e imágenes, y sin subidas
--       video_pending es false en todas
--   V2  lo demás del árbol sigue igual. El orden, las cuentas, la duración, la unidad vacía, el curso vacío y la clase
--       archivada, que no sale aunque tenga video
--   S1  la respuesta trae solo los campos esperados, y ningún id de video, ruta ni título de un material
--   J1  una subida que se procesa o espera confirmación no cuenta como video y sale en video_pending. Cuenta cuando queda
--       lista. Una clase con video sigue en true mientras se le sube otro y al regresar al anterior, y al quitar su único
--       video pasa a false aunque conserve un PDF
--   J2  una primera subida que falla, se cancela o lleva más de 7 días en proceso deja de salir en video_pending. La que
--       espera confirmación no caduca. Mientras hay una en camino tampoco sale su id, el del video ni su título
--   A1  quién sí puede. El instructor dueño y el admin
--   A2  quién no. El visitante, quien no tiene sesión, el alumno con acceso y el alumno ajeno, otro instructor, el dueño
--       desde otro dispositivo y el dueño sin su segundo factor cuando se pide. Lo ajeno contesta igual que lo que no existe
--   A3  si el curso cambia de instructor, el de antes deja de verlo y el nuevo lo ve
-- Una consulta no ve lo que escribe una función volátil llamada en la misma sentencia, por eso cada llamada que escribe
-- va en su propia sentencia y se lee después. Cada bloque falla con un error si algo no cumple
\set ON_ERROR_STOP on

create or replace function pg_temp.id(k text) returns uuid language sql immutable as $$
  select md5('hv:' || k)::uuid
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

-- La llamada, armada como texto para pasarla a state y a hint
create or replace function pg_temp.open(k text) returns text language sql as $$
  select format('select public.instr_get_subject(%L)', pg_temp.id(k))
$$;

-- Todas las clases del árbol, y una sola por su llave de prueba
create or replace function pg_temp.lessons(r jsonb) returns setof jsonb language sql as $$
  select l from jsonb_array_elements(r -> 'blocks') b, jsonb_array_elements(b -> 'lessons') l
$$;
create or replace function pg_temp.lesson(r jsonb, k text) returns jsonb language sql as $$
  select l from pg_temp.lessons(r) l where l ->> 'id' = pg_temp.id(k)::text
$$;

-- Un campo de una clase, has_video si no se dice otro, leído como lo ve el instructor dueño. Regresa el rol al terminar
create or replace function pg_temp.seen(k text, field text default 'has_video') returns jsonb language plpgsql as $$
declare
  v jsonb;
begin
  perform pg_temp.as_user('in1');
  v := pg_temp.lesson(public.instr_get_subject(pg_temp.id('S1')), k) -> field;
  execute 'reset role';
  return v;
end $$;

-- Los nombres de los campos de un objeto, en orden
create or replace function pg_temp.keys(o jsonb) returns text[] language sql as $$
  select array_agg(k order by k) from jsonb_object_keys(o) k
$$;

begin;

-- ===================================================================== Preparación, como dueño de la base
insert into auth.users (id, email, raw_user_meta_data) values
  (pg_temp.id('adm'), 'hv-admin@x.mx', '{"alias":"HV Admin"}'),
  (pg_temp.id('in1'), 'hv-instructor1@x.mx', '{"alias":"HV Instructor 1"}'),
  (pg_temp.id('in2'), 'hv-instructor2@x.mx', '{"alias":"HV Instructor 2"}'),
  (pg_temp.id('u1'), 'hv-con-acceso@x.mx', '{"alias":"HV Con acceso"}'),
  (pg_temp.id('u2'), 'hv-ajeno@x.mx', '{"alias":"HV Ajeno"}');
update public.user_roles set role = 'admin' where user_id = pg_temp.id('adm');
update public.user_roles set role = 'instructor' where user_id in (pg_temp.id('in1'), pg_temp.id('in2'));

-- S1 de in1 con la unidad B1 llena y la B2 vacía. S2 de in2 con una clase. S3 de in1 sin unidades
insert into public.subjects (id, slug, title, description, instructor_id, status, position) values
  (pg_temp.id('S1'), 'hv-s1', 'HV Bioquímica', 'HV Descripción', pg_temp.id('in1'), 'published', 961),
  (pg_temp.id('S2'), 'hv-s2', 'HV Anatomía', '', pg_temp.id('in2'), 'published', 962),
  (pg_temp.id('S3'), 'hv-s3', 'HV Curso vacío', '', pg_temp.id('in1'), 'draft', 963);
insert into public.blocks (id, subject_id, slug, title, status, position) values
  (pg_temp.id('B1'), pg_temp.id('S1'), 'hv-b1', 'HV Unidad uno', 'published', 1),
  (pg_temp.id('B2'), pg_temp.id('S1'), 'hv-b2', 'HV Unidad vacía', 'draft', 2),
  (pg_temp.id('B9'), pg_temp.id('S2'), 'hv-b9', 'HV Unidad ajena', 'published', 1);
-- Las posiciones van al revés del orden en que se insertan, para ver que manda la posición
insert into public.lessons (id, block_id, title, status, position, duration_seconds) values
  (pg_temp.id('Larch'), pg_temp.id('B1'), 'HV Archivada con video', 'archived', 8, 600),
  (pg_temp.id('Lnada'), pg_temp.id('B1'), 'HV Sin material', 'draft', 7, null),
  (pg_temp.id('Limg'), pg_temp.id('B1'), 'HV Solo imagen', 'draft', 6, null),
  (pg_temp.id('Lpdf'), pg_temp.id('B1'), 'HV Solo PDF', 'published', 5, null),
  (pg_temp.id('Lmix'), pg_temp.id('B1'), 'HV Video, PDF e imagen', 'pending', 4, 900),
  (pg_temp.id('Ldos'), pg_temp.id('B1'), 'HV Dos partes', 'hidden', 3, 1200),
  (pg_temp.id('Lyt'), pg_temp.id('B1'), 'HV De YouTube', 'published', 2, 600),
  (pg_temp.id('Lbun'), pg_temp.id('B1'), 'HV De Bunny', 'published', 1, 600),
  (pg_temp.id('L9'), pg_temp.id('B9'), 'HV Clase ajena', 'published', 1, 600);
-- Todos los ids, rutas y títulos llevan una marca que no debe salir nunca
insert into public.lesson_assets (lesson_id, kind, part, title, bunny_video_id, youtube_id) values
  (pg_temp.id('Lbun'), 'video', 1, 'HV-TITULO-SECRETO', 'facade01-5ec2-4e70-8a11-0000000000a1', null),
  (pg_temp.id('Lyt'), 'video', 1, 'HV-TITULO-SECRETO', null, 'HVSECRETO01'),
  (pg_temp.id('Ldos'), 'video', 1, 'HV-TITULO-SECRETO', 'facade01-5ec2-4e70-8a11-0000000000a2', 'HVSECRETO02'),
  (pg_temp.id('Ldos'), 'video', 2, 'HV-TITULO-SECRETO', 'facade01-5ec2-4e70-8a11-0000000000a3', null),
  (pg_temp.id('Lmix'), 'video', 1, 'HV-TITULO-SECRETO', 'facade01-5ec2-4e70-8a11-0000000000a4', null),
  (pg_temp.id('Larch'), 'video', 1, 'HV-TITULO-SECRETO', 'facade01-5ec2-4e70-8a11-0000000000a5', null),
  (pg_temp.id('L9'), 'video', 1, 'HV-TITULO-SECRETO', 'facade01-5ec2-4e70-8a11-0000000000a6', null);
insert into public.lesson_assets (lesson_id, kind, part, title, storage_path) values
  (pg_temp.id('Lmix'), 'pdf', 1, 'HV-TITULO-SECRETO', 'hv-ruta-secreta/mix.pdf'),
  (pg_temp.id('Lmix'), 'image', 1, 'HV-TITULO-SECRETO', 'hv-ruta-secreta/mix.png'),
  (pg_temp.id('Lpdf'), 'pdf', 1, 'HV-TITULO-SECRETO', 'hv-ruta-secreta/solo.pdf'),
  (pg_temp.id('Limg'), 'image', 1, 'HV-TITULO-SECRETO', 'hv-ruta-secreta/solo.png');
insert into public.quizzes (id, lesson_id, title, status, position) values
  (pg_temp.id('Q1'), pg_temp.id('Lpdf'), 'HV Cuestionario', 'draft', 1);
-- u1 sí tiene acceso al curso. Aun así no usa el panel
select public.grant_access(pg_temp.id('u1'), 'subject', pg_temp.id('S1'), now() - interval '1 day',
  now() + interval '100 days', 'migration');

-- ===================================================================== P1. Permisos y forma
do $$
declare
  r record;
  n integer := 0;
begin
  if has_function_privilege('anon', 'public.instr_get_subject(uuid)', 'execute')
     or has_function_privilege('service_role', 'public.instr_get_subject(uuid)', 'execute')
     or not has_function_privilege('authenticated', 'public.instr_get_subject(uuid)', 'execute') then
    raise exception 'FALLA P1. Los permisos de instr_get_subject no son los esperados';
  end if;
  for r in
    select p.proacl, p.prosecdef, p.provolatile, p.prorettype,
      p.proconfig is not distinct from array['search_path=public, pg_temp'] as pinned
    from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
    where ns.nspname = 'public' and p.proname = 'instr_get_subject'
  loop
    n := n + 1;
    if r.proacl is null or exists (select 1 from aclexplode(r.proacl) a where a.grantee = 0) then
      raise exception 'FALLA P1. public puede ejecutar instr_get_subject';
    end if;
    if not r.pinned or not r.prosecdef or r.provolatile <> 's' or r.prorettype <> 'jsonb'::regtype then
      raise exception 'FALLA P1. instr_get_subject cambió de forma';
    end if;
  end loop;
  if n <> 1 then raise exception 'FALLA P1. Debía haber una sola instr_get_subject y hay %', n; end if;
end $$;

-- ===================================================================== V1. Qué clases tienen video
savepoint s;
select pg_temp.as_user('in1');
select set_config('hv.tree', public.instr_get_subject(pg_temp.id('S1'))::text, true);
select pg_temp.expect(
  (select jsonb_object_agg(l ->> 'title', l -> 'has_video')
   from pg_temp.lessons(current_setting('hv.tree')::jsonb) l) = '{
     "HV De Bunny": true, "HV De YouTube": true, "HV Dos partes": true, "HV Video, PDF e imagen": true,
     "HV Solo PDF": false, "HV Solo imagen": false, "HV Sin material": false
   }'::jsonb,
  'V1. has_video no dice qué clases tienen video. Salió ' || current_setting('hv.tree'));
select pg_temp.expect(
  (select bool_and(coalesce(jsonb_typeof(l -> 'has_video') = 'boolean', false))
   from pg_temp.lessons(current_setting('hv.tree')::jsonb) l),
  'V1. has_video debía ser siempre true o false');
select pg_temp.expect(
  (select bool_and(l -> 'video_pending' is not distinct from 'false'::jsonb)
   from pg_temp.lessons(current_setting('hv.tree')::jsonb) l),
  'V1. Sin ninguna subida, video_pending debía ser false en todas');
select pg_temp.expect(
  (select jsonb_object_agg(l ->> 'title', l -> 'file_count')
   from pg_temp.lessons(current_setting('hv.tree')::jsonb) l) = '{
     "HV De Bunny": 0, "HV De YouTube": 0, "HV Dos partes": 0, "HV Video, PDF e imagen": 2,
     "HV Solo PDF": 1, "HV Solo imagen": 1, "HV Sin material": 0
   }'::jsonb,
  'V1. file_count no cuenta solo los PDF y las imágenes');

-- ===================================================================== V2. Lo demás del árbol sigue igual
select pg_temp.expect(
  (select array_agg(i.v ->> 'title' order by i.n)
   from jsonb_array_elements(current_setting('hv.tree')::jsonb -> 'blocks' -> 0 -> 'lessons') with ordinality as i(v, n))
  = array['HV De Bunny', 'HV De YouTube', 'HV Dos partes', 'HV Video, PDF e imagen', 'HV Solo PDF', 'HV Solo imagen',
      'HV Sin material'],
  'V2. Las clases no salieron por su posición, o salió la archivada');
select pg_temp.expect(
  (select v ->> 'id' = pg_temp.id('S1')::text and v ->> 'title' = 'HV Bioquímica' and v ->> 'description' = 'HV Descripción'
     and v ->> 'status' = 'published' and jsonb_array_length(v -> 'blocks') = 2
     and v -> 'blocks' -> 0 ->> 'title' = 'HV Unidad uno' and v -> 'blocks' -> 1 ->> 'title' = 'HV Unidad vacía'
     and v -> 'blocks' -> 1 -> 'lessons' = '[]'::jsonb
   from (select current_setting('hv.tree')::jsonb as v) x),
  'V2. Los datos del curso o sus unidades cambiaron');
select pg_temp.expect(
  pg_temp.lesson(current_setting('hv.tree')::jsonb, 'Lmix')
    @> '{"asset_count": 3, "quiz_count": 0, "duration_seconds": 900, "status": "pending", "position": 4}'::jsonb
  and pg_temp.lesson(current_setting('hv.tree')::jsonb, 'Ldos') @> '{"asset_count": 2, "status": "hidden"}'::jsonb
  and pg_temp.lesson(current_setting('hv.tree')::jsonb, 'Lpdf')
    @> '{"asset_count": 1, "quiz_count": 1, "duration_seconds": null}'::jsonb
  and pg_temp.lesson(current_setting('hv.tree')::jsonb, 'Lnada') @> '{"asset_count": 0, "quiz_count": 0}'::jsonb,
  'V2. Las cuentas, la duración o el estado de una clase cambiaron');
select pg_temp.expect(
  public.instr_get_subject(pg_temp.id('S3')) -> 'blocks' = '[]'::jsonb,
  'V2. Un curso sin unidades debía abrir con la lista vacía');

-- ===================================================================== S1. Nada de lo protegido sale
select pg_temp.expect(
  pg_temp.keys(current_setting('hv.tree')::jsonb) = array['blocks', 'description', 'id', 'status', 'title']
  and (select bool_and(pg_temp.keys(b) = array['description', 'id', 'lessons', 'position', 'status', 'title'])
    from jsonb_array_elements(current_setting('hv.tree')::jsonb -> 'blocks') b)
  and (select bool_and(pg_temp.keys(l) = array['asset_count', 'duration_seconds', 'file_count', 'has_video', 'id',
      'position', 'quiz_count', 'status', 'title', 'video_pending'])
    from pg_temp.lessons(current_setting('hv.tree')::jsonb) l),
  'S1. La respuesta trae un campo que no se esperaba');
select pg_temp.expect(
  current_setting('hv.tree') !~* 'facade01|HVSECRETO|hv-ruta-secreta|HV-TITULO-SECRETO|bunny_video_id|youtube_id|storage_path',
  'S1. Salió un id de video, una ruta o el título de un material');
rollback to savepoint s;

-- ===================================================================== J1. Subir, dejar lista y quitar
savepoint s;
select pg_temp.expect(pg_temp.seen('Lpdf') = 'false'::jsonb, 'J1. Preparación. La clase con solo un PDF no tiene video');
-- Una subida en camino no cuenta
select set_config('hv.job', public.register_lesson_video(pg_temp.id('in1'), pg_temp.id('Lpdf'), 1,
  'facade01-5ec2-4e70-8a11-0000000000b1', 'HV Subida')::text, true);
select pg_temp.expect(pg_temp.seen('Lpdf') = 'false'::jsonb, 'J1. Una subida que se procesa contó como video');
select pg_temp.expect(pg_temp.seen('Lpdf', 'video_pending') = 'true'::jsonb,
  'J1. La primera subida que se procesa no salió en video_pending');
-- Sin duración medida se queda esperando a una persona, y tampoco cuenta
select set_config('hv.r', public.settle_lesson_video(pg_temp.id('in1'), current_setting('hv.job')::uuid, 'ready', null), true);
select pg_temp.expect(
  current_setting('hv.r') = 'review' and pg_temp.seen('Lpdf') = 'false'::jsonb,
  'J1. Una subida que espera confirmación contó como video');
select pg_temp.expect(pg_temp.seen('Lpdf', 'video_pending') = 'true'::jsonb,
  'J1. La primera subida que espera confirmación no salió en video_pending');
select set_config('hv.r', public.settle_lesson_video(pg_temp.id('in1'), current_setting('hv.job')::uuid, 'ready', 700), true);
select pg_temp.expect(
  current_setting('hv.r') = 'live' and pg_temp.seen('Lpdf') = 'true'::jsonb,
  'J1. El video que quedó listo no contó');
select pg_temp.expect(
  pg_temp.seen('Lpdf', 'video_pending') = 'false'::jsonb and pg_temp.seen('Lpdf', 'file_count') = '1'::jsonb,
  'J1. Con el video listo, video_pending debía ser false y file_count seguir en 1');
-- Cambiar el video de una clase que ya tiene uno no la deja sin video
select set_config('hv.job', public.register_lesson_video(pg_temp.id('in1'), pg_temp.id('Lbun'), 1,
  'facade01-5ec2-4e70-8a11-0000000000b2', 'HV Cambio')::text, true);
select pg_temp.expect(pg_temp.seen('Lbun') = 'true'::jsonb, 'J1. La clase salió sin video mientras se le sube otro');
select pg_temp.expect(pg_temp.seen('Lbun', 'video_pending') = 'false'::jsonb,
  'J1. video_pending es solo de la primera subida, no de un cambio de video');
-- Regresar al video anterior tampoco la deja sin video
select set_config('hv.r', public.settle_lesson_video(pg_temp.id('in1'), current_setting('hv.job')::uuid, 'ready', 600), true);
select pg_temp.expect(current_setting('hv.r') = 'live' and pg_temp.seen('Lbun') = 'true'::jsonb,
  'J1. El cambio de video no quedó listo');
select set_config('hv.r', public.restore_lesson_video(pg_temp.id('in1'), pg_temp.id('Lbun'), 1,
  'facade01-5ec2-4e70-8a11-0000000000a1'), true);
select pg_temp.expect(
  current_setting('hv.r') = 'reverted' and pg_temp.seen('Lbun') = 'true'::jsonb
  and pg_temp.seen('Lbun', 'video_pending') = 'false'::jsonb,
  'J1. La clase salió sin video al regresar al anterior');
-- Con dos partes, quitar una no la deja sin video. Quitar la última sí
delete from public.lesson_assets where lesson_id = pg_temp.id('Ldos') and kind = 'video' and part = 1;
select pg_temp.expect(pg_temp.seen('Ldos') = 'true'::jsonb, 'J1. Con la parte 2 todavía tiene video');
delete from public.lesson_assets where lesson_id = pg_temp.id('Ldos') and kind = 'video' and part = 2;
select pg_temp.expect(pg_temp.seen('Ldos') = 'false'::jsonb, 'J1. Sin ninguna parte ya no tiene video');
-- La que conserva su PDF y su imagen también avisa
delete from public.lesson_assets where lesson_id = pg_temp.id('Lmix') and kind = 'video';
select pg_temp.expect(pg_temp.seen('Lmix') = 'false'::jsonb, 'J1. Con solo PDF e imagen no tiene video');
rollback to savepoint s;

-- ===================================================================== J2. La primera subida que no llega a verse
savepoint s;
-- Mientras va en camino no sale el id del video, el de la subida ni su título
select set_config('hv.job', public.register_lesson_video(pg_temp.id('in1'), pg_temp.id('Lnada'), 1,
  'facade01-5ec2-4e70-8a11-0000000000b3', 'HV-TITULO-SECRETO')::text, true);
select pg_temp.expect(pg_temp.seen('Lnada', 'video_pending') = 'true'::jsonb,
  'J2. Preparación. La primera subida no salió en video_pending');
select pg_temp.as_user('in1');
select set_config('hv.tree', public.instr_get_subject(pg_temp.id('S1'))::text, true);
reset role;
select pg_temp.expect(
  current_setting('hv.tree') !~* 'facade01|HV-TITULO-SECRETO'
  and position(current_setting('hv.job') in current_setting('hv.tree')) = 0,
  'J2. Salió el id del video, el de la subida o su título');
-- Si falla, vuelve a faltar el video. Volver a subir la pone otra vez en camino
select set_config('hv.r', public.settle_lesson_video(pg_temp.id('in1'), current_setting('hv.job')::uuid, 'failed'), true);
select pg_temp.expect(
  current_setting('hv.r') = 'failed' and pg_temp.seen('Lnada') = 'false'::jsonb
  and pg_temp.seen('Lnada', 'video_pending') = 'false'::jsonb,
  'J2. Una subida que falló siguió contando');
select set_config('hv.job', public.register_lesson_video(pg_temp.id('in1'), pg_temp.id('Lnada'), 1,
  'facade01-5ec2-4e70-8a11-0000000000b4', 'HV Otra vez')::text, true);
select pg_temp.expect(pg_temp.seen('Lnada', 'video_pending') = 'true'::jsonb,
  'J2. Volver a subir después de una falla no salió en video_pending');
select set_config('hv.r', public.settle_lesson_video(pg_temp.id('in1'), current_setting('hv.job')::uuid, 'canceled'), true);
select pg_temp.expect(
  current_setting('hv.r') = 'canceled' and pg_temp.seen('Lnada') = 'false'::jsonb
  and pg_temp.seen('Lnada', 'video_pending') = 'false'::jsonb,
  'J2. Una subida cancelada siguió contando');
-- La que se quedó en proceso y ya nadie revisa caduca a los 7 días. La que espera a una persona, no
select set_config('hv.job', public.register_lesson_video(pg_temp.id('in1'), pg_temp.id('Limg'), 1,
  'facade01-5ec2-4e70-8a11-0000000000b5', 'HV Vieja')::text, true);
update public.lesson_video_jobs set created_at = now() - interval '6 days' where id = current_setting('hv.job')::uuid;
select pg_temp.expect(pg_temp.seen('Limg', 'video_pending') = 'true'::jsonb,
  'J2. Una subida de 6 días en proceso debía seguir en video_pending');
update public.lesson_video_jobs set created_at = now() - interval '8 days' where id = current_setting('hv.job')::uuid;
select pg_temp.expect(pg_temp.seen('Limg', 'video_pending') = 'false'::jsonb,
  'J2. Una subida de 8 días en proceso siguió en video_pending');
select set_config('hv.r', public.settle_lesson_video(pg_temp.id('in1'), current_setting('hv.job')::uuid, 'ready', null), true);
select pg_temp.expect(
  current_setting('hv.r') = 'review' and pg_temp.seen('Limg', 'video_pending') = 'true'::jsonb,
  'J2. La que espera confirmación debía seguir en video_pending aunque tenga 8 días');
rollback to savepoint s;

-- ===================================================================== A1. Quién sí puede
savepoint s;
select pg_temp.as_user('in1');
select pg_temp.expect(pg_temp.state(pg_temp.open('S1')) = 'ok', 'A1. El instructor dueño no pudo abrir su curso');
rollback to savepoint s;
-- El admin ve cualquier curso con el mismo campo y sin nada protegido
savepoint s;
select pg_temp.as_user('adm');
select pg_temp.expect(
  pg_temp.lesson(public.instr_get_subject(pg_temp.id('S1')), 'Lpdf') -> 'has_video' = 'false'::jsonb
  and pg_temp.lesson(public.instr_get_subject(pg_temp.id('S1')), 'Lyt') -> 'has_video' = 'true'::jsonb
  and pg_temp.lesson(public.instr_get_subject(pg_temp.id('S2')), 'L9') -> 'has_video' = 'true'::jsonb
  and (public.instr_get_subject(pg_temp.id('S1'))::text || public.instr_get_subject(pg_temp.id('S2'))::text)
    !~* 'facade01|HVSECRETO|hv-ruta-secreta|HV-TITULO-SECRETO',
  'A1. El admin no vio los cursos con has_video, o le salió algo protegido');
select pg_temp.expect(pg_temp.hint(pg_temp.open('no-existe')) = 'not_found',
  'A1. Un curso que no existe debía contestar not_found también al admin');
rollback to savepoint s;

-- ===================================================================== A2. Quién no
-- Al visitante lo detiene el permiso de la función, y a quien no trae sesión, la función
savepoint s;
select pg_temp.as_anon();
select pg_temp.expect(pg_temp.state(pg_temp.open('S1')) = '42501', 'A2. El visitante pudo llamar la función');
rollback to savepoint s;
savepoint s;
select pg_temp.as_no_session();
select pg_temp.expect(pg_temp.state(pg_temp.open('S1')) = '28000', 'A2. Sin sesión debía responder 28000');
rollback to savepoint s;
-- El alumno, con acceso al curso o sin él
savepoint s;
select pg_temp.as_user('u1');
select pg_temp.expect(pg_temp.state(pg_temp.open('S1')) = '42501', 'A2. Un alumno con acceso usó el panel del instructor');
rollback to savepoint s;
savepoint s;
select pg_temp.as_user('u2');
select pg_temp.expect(pg_temp.state(pg_temp.open('S1')) = '42501', 'A2. Un alumno ajeno usó el panel del instructor');
rollback to savepoint s;
-- Otro instructor abre el suyo. El ajeno, el que no existe y ninguno contestan igual
savepoint s;
select pg_temp.as_user('in2');
select pg_temp.expect(
  pg_temp.state(pg_temp.open('S2')) = 'ok'
  and pg_temp.state(pg_temp.open('S1')) = '42501' and pg_temp.hint(pg_temp.open('S1')) = 'not_found'
  and pg_temp.state(pg_temp.open('no-existe')) = '42501' and pg_temp.hint(pg_temp.open('no-existe')) = 'not_found'
  and pg_temp.hint('select public.instr_get_subject(null)') = 'not_found',
  'A2. Otro instructor vio un curso ajeno, o la respuesta dejó saber que existe');
rollback to savepoint s;
-- El dueño, solo desde su dispositivo activo
savepoint s;
insert into public.device_sessions (user_id, device_id, label, session_id)
  values (pg_temp.id('in1'), 'hv-dev', 'Chrome en Windows', 'ses-real');
select pg_temp.as_user('in1', 'ses-otra');
select pg_temp.expect(pg_temp.state(pg_temp.open('S1')) = '42501', 'A2. El dueño abrió el curso desde otro dispositivo');
select pg_temp.as_user('in1');
select pg_temp.expect(pg_temp.state(pg_temp.open('S1')) = '42501', 'A2. El dueño abrió el curso con un token sin session_id');
select pg_temp.as_user('in1', 'ses-real');
select pg_temp.expect(pg_temp.state(pg_temp.open('S1')) = 'ok', 'A2. El dueño no pudo abrir el curso desde su dispositivo');
rollback to savepoint s;
-- El dueño sin su segundo factor, cuando se pide
savepoint s;
insert into public.platform_settings (key, value) values ('feature_flags', '{"requireMfa": true}')
  on conflict (key) do update set value = public.platform_settings.value || '{"requireMfa": true}'::jsonb;
select pg_temp.as_user('in1', null, 'aal1');
select pg_temp.expect(pg_temp.state(pg_temp.open('S1')) = '42501', 'A2. El dueño abrió el curso sin su segundo factor');
select pg_temp.as_user('in1', null, 'aal2');
select pg_temp.expect(pg_temp.state(pg_temp.open('S1')) = 'ok', 'A2. El dueño con segundo factor no pudo abrir el curso');
rollback to savepoint s;

-- ===================================================================== A3. El curso cambia de instructor
savepoint s;
update public.subjects set instructor_id = pg_temp.id('in2') where id = pg_temp.id('S1');
select pg_temp.as_user('in1');
select pg_temp.expect(pg_temp.hint(pg_temp.open('S1')) = 'not_found', 'A3. El instructor de antes todavía ve el curso');
select pg_temp.as_user('in2');
select pg_temp.expect(
  pg_temp.lesson(public.instr_get_subject(pg_temp.id('S1')), 'Lnada') -> 'has_video' = 'false'::jsonb,
  'A3. El instructor nuevo no ve el curso con has_video');
rollback to savepoint s;

rollback;

\echo 'TODAS LAS PRUEBAS DEL AVISO DE CLASE SIN VIDEO PASARON'
