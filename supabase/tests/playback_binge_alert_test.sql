-- Pruebas de la alerta por consumo raro (migración 20270120000001_playback_binge_alert.sql). Usa usuarios y catálogo
-- propios (prefijo bb). La bitácora de entregas solo se agrega, así que todo va en transacciones que se deshacen
--   K1  sin pg_cron la migración no programa nada, y volver a correrla no cambia los permisos
--   K2  con la imitación de Cron queda un solo trabajo, a los minutos 7 y 37, aunque se repita
--   R1  una cuenta normal no dispara. Las partes y las repeticiones de una clase cuentan una sola vez
--   R2  quien pide 60 % de un curso de 8 clases o más dispara una vez, con solo ids y números en el aviso
--   R3  no duplica. Ni al correr otra vez, ni al ver más clases, ni recién atendido el aviso
--   R4  el instructor del curso, un administrador y las entregas marcadas staff no disparan
--   R5  un curso chico no dispara por proporción
--   R6  25 clases distintas de un curso disparan aunque no lleguen a 60 %, y 24 no
--   R7  lo pedido fuera de la ventana no cuenta, ni las clases sin video, en borrador o de una cuenta que ya no existe
--   R8  después de los 7 días de un aviso atendido vuelve a avisar, y antes no
--   R9  los umbrales se cambian en platform_settings, un valor mal escrito deja el de respaldo y enabled la apaga
--   R10 permisos y forma de las funciones, y el índice
-- Cada bloque falla con un error si algo no cumple
\set ON_ERROR_STOP on

create or replace function pg_temp.id(k text) returns uuid language plpgsql immutable as $$
declare
  v text := '{
    "adm": "bb000000-0000-0000-0000-0000000000a1", "in1": "bb000000-0000-0000-0000-0000000000b1",
    "calm": "bb000000-0000-0000-0000-0000000000c1", "binge": "bb000000-0000-0000-0000-0000000000c2",
    "small": "bb000000-0000-0000-0000-0000000000c3", "many": "bb000000-0000-0000-0000-0000000000c4",
    "almost": "bb000000-0000-0000-0000-0000000000c5", "old": "bb000000-0000-0000-0000-0000000000c6",
    "again": "bb000000-0000-0000-0000-0000000000c7", "recent": "bb000000-0000-0000-0000-0000000000c8",
    "wasstaff": "bb000000-0000-0000-0000-0000000000c9", "gone": "bb000000-0000-0000-0000-0000000000ca",
    "S1": "bb100000-0000-0000-0000-000000000001", "S2": "bb100000-0000-0000-0000-000000000002",
    "S3": "bb100000-0000-0000-0000-000000000003",
    "B1": "bb200000-0000-0000-0000-000000000001", "B2": "bb200000-0000-0000-0000-000000000002",
    "B3": "bb200000-0000-0000-0000-000000000003"
  }';
begin
  if v::jsonb ->> k is null then raise exception 'Llave de prueba desconocida %', k; end if;
  return (v::jsonb ->> k)::uuid;
end $$;

-- La clase n de la materia s (1, 2 o 3)
create or replace function pg_temp.lesson(s integer, n integer) returns uuid language sql immutable as $$
  select ('bb30000' || s::text || '-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid
$$;

create or replace function pg_temp.expect(ok boolean, msg text) returns void language plpgsql as $$
begin
  if not coalesce(ok, false) then raise exception 'FALLA %', msg; end if;
end $$;

-- Deja en la bitácora que la cuenta k pidió las clases de la a la b de la materia s, hace p_ago
create or replace function pg_temp.watch(
  k text, s integer, a integer, b integer, p_ago interval default interval '1 hour', p_staff boolean default false,
  p_part integer default 1
) returns void language sql as $$
  insert into public.lesson_playback_log (user_id, lesson_id, part, mode, staff, delivered_at)
    select pg_temp.id(k), pg_temp.lesson(s, n), p_part, 'bunny', p_staff, now() - p_ago
    from generate_series(a, b) as n
$$;

-- Cuántos avisos de consumo raro tiene la cuenta k, de la materia s si se da
create or replace function pg_temp.alerts(k text, s text default null) returns bigint language sql as $$
  select count(*) from public.admin_alerts a
  where a.kind = 'playback_binge' and a.user_id = pg_temp.id(k)
    and (s is null or a.detail ->> 'subject_id' = pg_temp.id(s)::text)
$$;

-- ===================================================================== K1. Sin pg_cron
\ir ../migrations/20270120000001_playback_binge_alert.sql
select pg_temp.expect(to_regnamespace('cron') is null, 'K1. Sin pg_cron la migración creó algo');
select pg_temp.expect(
  not has_function_privilege('anon', 'public.detect_playback_binges()', 'execute')
  and not has_function_privilege('authenticated', 'public.detect_playback_binges()', 'execute')
  and not has_function_privilege('service_role', 'public.detect_playback_binges()', 'execute'),
  'K1. Volver a correr la migración abrió la detección a la API');
select pg_temp.expect(
  (select count(*) = 1 from public.platform_settings where key = 'playback_binge_policy'),
  'K1. Los umbrales debían quedar sembrados una sola vez');

-- ===================================================================== K2. Con la imitación de Cron
begin;
\ir stub_cron_vault.sql
\ir ../migrations/20270120000001_playback_binge_alert.sql
\ir ../migrations/20270120000001_playback_binge_alert.sql
select pg_temp.expect(
  (select count(*) = 1 and bool_and(jobname = 'consumo-raro' and schedule = '7,37 * * * *'
     and command = 'select public.detect_playback_binges();') from cron.job),
  'K2. El trabajo debía quedar una sola vez, a los minutos 7 y 37');
-- Corre como el dueño de la base, sin sesión
do $$ begin execute (select command from cron.job where jobname = 'consumo-raro'); end $$;
rollback;

select pg_temp.expect(to_regnamespace('cron') is null, 'K2. La imitación de Cron no se deshizo');

-- ===================================================================== Preparación, como dueño de la base
begin;

insert into auth.users (id, email, raw_user_meta_data)
  select pg_temp.id(k), 'bb-' || k || '@x.mx', jsonb_build_object('alias', 'BB ' || k)
  from unnest(array['adm', 'in1', 'calm', 'binge', 'small', 'many', 'almost', 'old', 'again', 'recent',
    'wasstaff']) as k;
update public.user_roles set role = 'admin' where user_id = pg_temp.id('adm');
update public.user_roles set role = 'instructor' where user_id = pg_temp.id('in1');

-- S1 con 10 clases reproducibles, S2 con 5 y S3 con 45. in1 es el instructor de las tres
insert into public.subjects (id, slug, title, instructor_id, status, position) values
  (pg_temp.id('S1'), 'bb-fisiologia', 'BB Fisiología', pg_temp.id('in1'), 'published', 1),
  (pg_temp.id('S2'), 'bb-taller', 'BB Taller', pg_temp.id('in1'), 'published', 2),
  (pg_temp.id('S3'), 'bb-anatomia', 'BB Anatomía', pg_temp.id('in1'), 'hidden', 3);
insert into public.blocks (id, subject_id, slug, title, status, position) values
  (pg_temp.id('B1'), pg_temp.id('S1'), 'unidad', 'Unidad', 'published', 1),
  (pg_temp.id('B2'), pg_temp.id('S2'), 'unidad', 'Unidad', 'published', 1),
  (pg_temp.id('B3'), pg_temp.id('S3'), 'unidad', 'Unidad', 'published', 1);
insert into public.lessons (id, block_id, title, status, position)
  select pg_temp.lesson(1, n), pg_temp.id('B1'), 'Clase ' || n, 'published', n from generate_series(1, 9) as n;
insert into public.lessons (id, block_id, title, status, position)
  select pg_temp.lesson(2, n), pg_temp.id('B2'), 'Clase ' || n, 'published', n from generate_series(1, 5) as n;
insert into public.lessons (id, block_id, title, status, position)
  select pg_temp.lesson(3, n), pg_temp.id('B3'), 'Clase ' || n, 'published', n from generate_series(1, 45) as n;
-- En S1, además, la 10 y la 12 en borrador con video, la 11 publicada sin video y la 13 escondida con video de YouTube.
-- La 13 sí cuenta, porque quien tiene acceso la reproduce. Con ella S1 queda en 10 clases que cuentan, de la 1 a la 9
-- y la 13
insert into public.lessons (id, block_id, title, status, position) values
  (pg_temp.lesson(1, 10), pg_temp.id('B1'), 'En borrador', 'draft', 10),
  (pg_temp.lesson(1, 11), pg_temp.id('B1'), 'Sin video', 'published', 11),
  (pg_temp.lesson(1, 12), pg_temp.id('B1'), 'Otra en borrador', 'draft', 12),
  (pg_temp.lesson(1, 13), pg_temp.id('B1'), 'Escondida', 'hidden', 13);
insert into public.lesson_assets (lesson_id, kind, part, bunny_video_id)
  select l.id, 'video', 1, 'bbbbbbbb-0000-4000-8000-' || substr(l.id::text, 8, 1) || right(l.id::text, 11)
  from public.lessons l
  where l.block_id in (pg_temp.id('B2'), pg_temp.id('B3'))
     or (l.block_id = pg_temp.id('B1') and l.id not in (pg_temp.lesson(1, 11), pg_temp.lesson(1, 13)));
-- La 1 de S1 tiene dos partes
insert into public.lesson_assets (lesson_id, kind, part, bunny_video_id)
  values (pg_temp.lesson(1, 1), 'video', 2, 'bbbbbbbb-0000-4000-8000-0000000000f2');
insert into public.lesson_assets (lesson_id, kind, part, youtube_id)
  values (pg_temp.lesson(1, 13), 'video', 1, 'dQw4w9WgXcQ');

-- Lo que otras pruebas dejaron en la bitácora da sus avisos aquí, antes de los casos, para que las cuentas de abajo sean
-- solo las de esta prueba
select public.detect_playback_binges();
select pg_temp.expect(
  (select count(*) = 0 from public.admin_alerts a
   where a.kind = 'playback_binge' and a.user_id::text like 'bb000000-%'),
  'Preparación. Ya había avisos de las cuentas de esta prueba');

-- ===================================================================== Los casos
-- calm. 5 de 10 de S1 (50 %). La clase 1 la pidió con sus dos partes y la 2 tres veces
select pg_temp.watch('calm', 1, 1, 5);
select pg_temp.watch('calm', 1, 1, 1, interval '2 hours', false, 2);
select pg_temp.watch('calm', 1, 2, 2, interval '3 hours');
select pg_temp.watch('calm', 1, 2, 2, interval '4 hours');
-- calm también pidió la que no tiene video (11), la del borrador (10 y 12) y nada de eso cuenta
select pg_temp.watch('calm', 1, 10, 12);
-- binge. 6 de 10 de S1 (60 %), la escondida incluida
select pg_temp.watch('binge', 1, 1, 5);
select pg_temp.watch('binge', 1, 13, 13);
-- small. 5 de 5 de S2 (100 %), un curso de menos de 8 clases
select pg_temp.watch('small', 2, 1, 5);
-- many. 25 de 45 de S3 (55 %). almost. 24 de 45
select pg_temp.watch('many', 3, 1, 25);
select pg_temp.watch('almost', 3, 1, 24);
-- old. 9 de 10 de S1, pero hace 25 horas
select pg_temp.watch('old', 1, 1, 9, interval '25 hours');
-- in1 es el instructor de S1 y adm es administrador. Sus entregas van sin la marca staff a propósito, para ver que el
-- rol de hoy también los saca
select pg_temp.watch('in1', 1, 1, 9);
select pg_temp.watch('adm', 1, 1, 9);
-- wasstaff. Un alumno de hoy cuyas entregas llevan la marca staff, porque entonces administraba la clase
select pg_temp.watch('wasstaff', 1, 1, 9, interval '1 hour', true);
-- gone. Una cuenta que ya no existe en auth.users
select pg_temp.watch('gone', 1, 1, 9);
-- again. Tuvo un aviso de S1 atendido hace 8 días y vuelve a pedir 6 de 10. recent. Atendido hace 3 días
select pg_temp.watch('again', 1, 1, 6);
select pg_temp.watch('recent', 1, 1, 6);
insert into public.admin_alerts (kind, user_id, detail, created_at, resolved_at, resolved_by) values
  ('playback_binge', pg_temp.id('again'), jsonb_build_object('subject_id', pg_temp.id('S1')),
    now() - interval '10 days', now() - interval '8 days', pg_temp.id('adm')),
  ('playback_binge', pg_temp.id('recent'), jsonb_build_object('subject_id', pg_temp.id('S1')),
    now() - interval '5 days', now() - interval '3 days', pg_temp.id('adm')),
  -- Un aviso atendido de OTRO curso no frena el de S1. Lo ve binge en R2
  ('playback_binge', pg_temp.id('binge'), jsonb_build_object('subject_id', pg_temp.id('S2')),
    now() - interval '2 days', now() - interval '1 day', pg_temp.id('adm'));

-- La corrida. Tres avisos nuevos, binge en S1, many en S3 y again en S1
select pg_temp.expect(public.detect_playback_binges() = 3, 'R2. La corrida debía dejar tres avisos');

-- ===================================================================== R1. Cuenta normal
select pg_temp.expect(pg_temp.alerts('calm') = 0, 'R1. Una cuenta con 5 de 10 clases disparó');

-- ===================================================================== R2. 60 % dispara una vez
select pg_temp.expect(pg_temp.alerts('binge', 'S1') = 1, 'R2. 6 de 10 clases debían dar un aviso');
select pg_temp.expect(
  (select a.detail = jsonb_build_object('subject_id', pg_temp.id('S1'), 'lessons_seen', 6, 'lessons_total', 10,
      'window_hours', 24, 'rule', 'ratio')
     and a.resolved_at is null
   from public.admin_alerts a
   where a.kind = 'playback_binge' and a.user_id = pg_temp.id('binge') and a.detail ->> 'subject_id' = pg_temp.id('S1')::text),
  'R2. El aviso debía llevar el curso, 6 de 10, 24 horas y la regla, y nada más');
select pg_temp.expect(
  (select bool_and(a.detail::text !~ '@'
     and not exists (
       select 1 from jsonb_object_keys(a.detail) as k
       where k not in ('subject_id', 'lessons_seen', 'lessons_total', 'window_hours', 'rule')))
   from public.admin_alerts a
   where a.kind = 'playback_binge' and a.user_id::text like 'bb000000-%'),
  'R2. Un aviso lleva algo más que ids y números');

-- ===================================================================== R3. Sin duplicar
select pg_temp.expect(public.detect_playback_binges() = 0, 'R3. Correr otra vez dejó avisos nuevos');
select pg_temp.watch('binge', 1, 6, 9, interval '10 minutes');
select pg_temp.expect(public.detect_playback_binges() = 0, 'R3. Ver más clases con el aviso abierto dejó otro');
select pg_temp.expect(pg_temp.alerts('binge', 'S1') = 1, 'R3. La cuenta debía seguir con un solo aviso del curso');
-- Recién atendido tampoco, ni por los 7 días ni por la ventana
update public.admin_alerts set resolved_at = now(), resolved_by = pg_temp.id('adm')
  where kind = 'playback_binge' and user_id = pg_temp.id('binge') and resolved_at is null;
select pg_temp.expect(public.detect_playback_binges() = 0, 'R3. Un aviso recién atendido se repitió');
select pg_temp.expect(pg_temp.alerts('binge', 'S1') = 1, 'R3. Recién atendido debía seguir con un solo aviso del curso');
-- Otro curso de la misma cuenta sí da su aviso
select pg_temp.watch('binge', 3, 1, 27);
select pg_temp.expect(public.detect_playback_binges() = 1, 'R3. Otro curso de la misma cuenta debía dar un aviso');
select pg_temp.expect(pg_temp.alerts('binge', 'S3') = 1, 'R3. El aviso nuevo debía ser del otro curso');
select pg_temp.expect(
  (select a.detail ->> 'rule' = 'ratio' and (a.detail ->> 'lessons_seen')::int = 27
     and (a.detail ->> 'lessons_total')::int = 45
   from public.admin_alerts a
   where a.kind = 'playback_binge' and a.user_id = pg_temp.id('binge') and a.detail ->> 'subject_id' = pg_temp.id('S3')::text),
  'R3. 27 de 45 es 60 % y la regla debía ser la proporción');

-- ===================================================================== R4. El equipo
select pg_temp.expect(pg_temp.alerts('in1') = 0, 'R4. El instructor del curso disparó');
select pg_temp.expect(pg_temp.alerts('adm') = 0, 'R4. Un administrador disparó');
select pg_temp.expect(pg_temp.alerts('wasstaff') = 0, 'R4. Las entregas marcadas staff dispararon');

-- ===================================================================== R5. Curso chico
select pg_temp.expect(pg_temp.alerts('small') = 0, 'R5. Un curso de 5 clases disparó por proporción');

-- ===================================================================== R6. Número absoluto
select pg_temp.expect(pg_temp.alerts('many', 'S3') = 1, 'R6. 25 clases distintas debían dar un aviso');
select pg_temp.expect(
  (select a.detail ->> 'rule' = 'absolute' and (a.detail ->> 'lessons_seen')::int = 25
     and (a.detail ->> 'lessons_total')::int = 45
   from public.admin_alerts a where a.kind = 'playback_binge' and a.user_id = pg_temp.id('many')),
  'R6. El aviso debía decir 25 de 45 por la regla del número absoluto');
select pg_temp.expect(pg_temp.alerts('almost') = 0, 'R6. 24 clases de 45 dispararon');

-- ===================================================================== R7. Fuera de la ventana y cuentas borradas
select pg_temp.expect(pg_temp.alerts('old') = 0, 'R7. Lo pedido hace 25 horas disparó');
select pg_temp.expect(
  (select count(*) = 0 from public.admin_alerts where user_id = pg_temp.id('gone')),
  'R7. Una cuenta que ya no existe dejó un aviso');

-- ===================================================================== R8. Después de atendido
select pg_temp.expect(pg_temp.alerts('again', 'S1') = 2, 'R8. Pasados los 7 días debía avisar otra vez');
select pg_temp.expect(pg_temp.alerts('recent', 'S1') = 1, 'R8. A los 3 días de atendido avisó otra vez');

-- ===================================================================== R9. Umbrales
select pg_temp.expect(
  (select r.enabled and r.window_hours = 24 and r.min_course_lessons = 8 and r.ratio_percent = 60
     and r.absolute_lessons = 25 and r.cooldown_days = 7 from public.playback_binge_rules() as r),
  'R9. Los umbrales de fábrica no son los esperados');
-- Apagada no avisa aunque haya de qué
update public.platform_settings set value = value || '{"enabled": false, "ratioPercent": 50}'::jsonb
  where key = 'playback_binge_policy';
select pg_temp.expect(public.detect_playback_binges() = 0, 'R9. Apagada dejó un aviso');
select pg_temp.expect(pg_temp.alerts('calm') = 0, 'R9. Apagada dejó un aviso de la cuenta con 5 de 10');
-- Desde aquí los umbrales son más bajos que los de fábrica y lo que dejaron otras pruebas también puede disparar, así que
-- se mira cada cuenta y no cuántos avisos dejó la corrida.
-- Con 50 % ya disparan calm (5 de 10) y almost (24 de 45), y small sigue sin disparar
update public.platform_settings set value = value || '{"enabled": true}'::jsonb where key = 'playback_binge_policy';
select pg_temp.expect(public.detect_playback_binges() >= 2, 'R9. Con 50 % debía dejar al menos dos avisos');
select pg_temp.expect(pg_temp.alerts('calm', 'S1') = 1 and pg_temp.alerts('almost', 'S3') = 1,
  'R9. Con 50 % debía avisar de 5 de 10 y de 24 de 45');
select pg_temp.expect(pg_temp.alerts('small') = 0 and pg_temp.alerts('old') = 0,
  'R9. Con 50 % avisó del curso chico o de lo viejo');
-- Con cursos desde 5 clases, small (5 de 5) dispara
update public.platform_settings set value = value || '{"minCourseLessons": 5}'::jsonb
  where key = 'playback_binge_policy';
select pg_temp.expect(public.detect_playback_binges() >= 1, 'R9. Con cursos desde 5 clases debía dejar un aviso');
select pg_temp.expect(pg_temp.alerts('small', 'S2') = 1, 'R9. Con cursos desde 5 clases debía avisar del curso chico');
-- Con la ventana en 48 horas entra lo de hace 25
update public.platform_settings set value = value || '{"windowHours": 48}'::jsonb where key = 'playback_binge_policy';
select pg_temp.expect(public.detect_playback_binges() >= 1, 'R9. Con 48 horas debía dejar un aviso');
select pg_temp.expect(pg_temp.alerts('old', 'S1') = 1, 'R9. Con 48 horas debía avisar de lo pedido hace 25');
select pg_temp.expect(
  (select (a.detail ->> 'window_hours')::int = 48 from public.admin_alerts a
   where a.kind = 'playback_binge' and a.user_id = pg_temp.id('old')),
  'R9. El aviso debía decir la ventana de 48 horas');
-- Valores mal escritos. Cada uno deja el de respaldo y los demás no se pierden
update public.platform_settings
  set value = '{"enabled": "no", "windowHours": 0, "minCourseLessons": 2.5, "ratioPercent": 101,
    "absoluteLessons": "25", "cooldownDays": 30}'::jsonb
  where key = 'playback_binge_policy';
select pg_temp.expect(
  (select r.enabled and r.window_hours = 24 and r.min_course_lessons = 8 and r.ratio_percent = 60
     and r.absolute_lessons = 25 and r.cooldown_days = 30 from public.playback_binge_rules() as r),
  'R9. Un valor mal escrito no dejó el de respaldo');
update public.platform_settings set value = '[1, 2]'::jsonb where key = 'playback_binge_policy';
select pg_temp.expect(
  (select r.enabled and r.window_hours = 24 and r.ratio_percent = 60 from public.playback_binge_rules() as r),
  'R9. Un ajuste que no es un objeto no dejó los de respaldo');
delete from public.platform_settings where key = 'playback_binge_policy';
select pg_temp.expect(
  (select r.enabled and r.absolute_lessons = 25 and r.cooldown_days = 7 from public.playback_binge_rules() as r),
  'R9. Sin el ajuste no quedaron los de respaldo');

-- ===================================================================== R10. Permisos y forma
select pg_temp.expect(
  not has_function_privilege('anon', 'public.playback_binge_rules()', 'execute')
  and not has_function_privilege('authenticated', 'public.playback_binge_rules()', 'execute')
  and not has_function_privilege('service_role', 'public.playback_binge_rules()', 'execute')
  and not has_function_privilege('anon', 'public.detect_playback_binges()', 'execute')
  and not has_function_privilege('authenticated', 'public.detect_playback_binges()', 'execute')
  and not has_function_privilege('service_role', 'public.detect_playback_binges()', 'execute'),
  'R10. Las dos funciones debían quedar cerradas a la API');
select pg_temp.expect(
  (select count(*) = 2 and bool_and(p.prosecdef)
     and bool_and(exists (select 1 from unnest(p.proconfig) c where c like 'search_path=%'))
     and bool_and(not exists (select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
                              where a.grantee = 0))
   from pg_proc p
   where p.oid in ('public.playback_binge_rules()'::regprocedure, 'public.detect_playback_binges()'::regprocedure)),
  'R10. Las dos funciones deben ser security definer, con search_path fijo y sin permiso para public');
select pg_temp.expect(
  to_regclass('public.lesson_playback_log_delivered_at') is not null,
  'R10. Falta el índice por fecha de la bitácora de entregas');
-- La detección no redefinió la puerta del video
select pg_temp.expect(
  position('playback_binge' in pg_get_functiondef('public.lesson_playback_grant(uuid, integer)'::regprocedure)) = 0
  and has_function_privilege('authenticated', 'public.lesson_playback_grant(uuid, integer)', 'execute')
  and not has_function_privilege('anon', 'public.lesson_playback_grant(uuid, integer)', 'execute'),
  'R10. La puerta del video no debía cambiar');
-- Un alumno con sesión no llega a la detección
set local role authenticated;
do $$ begin
  begin
    perform public.detect_playback_binges();
    raise exception 'FALLA R10. Una sesión corrió la detección';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

rollback;

\echo 'TODAS LAS PRUEBAS DE LA ALERTA POR CONSUMO RARO PASARON'
