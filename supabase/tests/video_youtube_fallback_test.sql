-- Pruebas de 20270209000004_video_youtube_fallback.sql, el respaldo con YouTube que el admin prende desde el panel. Usa
-- usuarios y catálogo propios (prefijo 9a7) y se deshace entera. Prueba
--   Y1  solo el admin cambia la regla. Alumno, instructor, sin usuario y anon reciben su error y nada se guarda
--   Y2  valores y campos que la base rechaza
--   Y3  sin la regla guardada todo sale de Bunny, como siempre
--   Y4  prenderla devuelve lo guardado y deja un renglón setting_updated con su sí o no
--   Y5  prendida, la parte con YouTube sale de YouTube sin el id de Bunny, la que solo tiene Bunny sigue en Bunny, la que
--       solo tiene YouTube sigue igual, quien administra la clase también la ve así y la bitácora de entregas anota youtube
--   Y6  prendida, las revisiones de antes siguen igual. Sin acceso, otro dispositivo, parte fuera de rango o sin video y
--       cuenta suspendida no reciben nada
--   Y7  apagarla regresa a Bunny en la siguiente petición, con otro renglón
--   Y8  un valor guardado a mano que no es un sí claro deja Bunny, y escribir sin sesión de la API no deja renglón
--   Y9  permisos de las dos funciones redefinidas y la regla en la lista cerrada
\set ON_ERROR_STOP on
begin;

create or replace function pg_temp.id(k text) returns uuid language sql immutable as $$
  select ('9a700000-0000-4000-8000-0000000000' || k)::uuid
$$;
create or replace function pg_temp.vid(k text) returns text language sql immutable as $$
  select '9a7a9a7a-0000-4000-8000-0000000000' || k
$$;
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
-- Con sesión de la API como el usuario k. session es el id de sesión del token, para la barrera del dispositivo
create or replace function pg_temp.as_user(k text, session text default null) returns void language plpgsql as $$
declare
  claims jsonb := jsonb_build_object('sub', pg_temp.id(k)::text, 'role', 'authenticated', 'aal', 'aal2');
begin
  if session is not null then
    claims := claims || jsonb_build_object('session_id', session);
  end if;
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', claims::text, true);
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
-- Lo que contesta la sentencia como el usuario k. Deja el rol como estaba
create or replace function pg_temp.state_as(k text, stmt text) returns text language plpgsql as $$
declare
  v text;
begin
  perform pg_temp.as_user(k);
  v := pg_temp.state(stmt);
  execute 'reset role';
  return v;
end $$;
-- Cambia la regla como el admin. Devuelve lo que quedó guardado
create or replace function pg_temp.rule(p_patch jsonb) returns jsonb language plpgsql as $$
declare
  v jsonb;
begin
  perform pg_temp.as_user('a1');
  v := public.admin_update_setting('video_force_youtube', p_patch);
  execute 'reset role';
  return v;
end $$;
-- Lo que contesta la puerta del video al usuario k
create or replace function pg_temp.play(k text, lesson text, part integer, session text default null) returns jsonb
language plpgsql as $$
declare
  v jsonb;
begin
  perform pg_temp.as_user(k, session);
  v := public.lesson_playback_grant(pg_temp.id(lesson), part);
  execute 'reset role';
  return v;
end $$;
-- Los renglones de la regla que dejó el admin de aquí
create or replace function pg_temp.rows_of() returns bigint language sql volatile as $$
  select count(*) from public.admin_course_actions a
  where a.actor_id = pg_temp.id('a1') and a.action = 'setting_updated' and a.target_id = 'video_force_youtube'
$$;
create or replace function pg_temp.last_detail() returns jsonb language sql volatile as $$
  select a.detail from public.admin_course_actions a
  where a.actor_id = pg_temp.id('a1') and a.action = 'setting_updated' and a.target_id = 'video_force_youtube'
  order by a.id desc limit 1
$$;
-- Lo guardado en la regla. null si no hay fila
create or replace function pg_temp.saved() returns jsonb language sql volatile as $$
  select s.value from public.platform_settings s where s.key = 'video_force_youtube'
$$;

-- ===================================================================== Preparación, como dueño de la base
-- Ninguna prueba de antes guarda la regla. Si alguna lo hiciera, aquí se quita dentro de esta transacción
delete from public.platform_settings where key = 'video_force_youtube';
-- La puerta del video tiene que ser la de esta migración. Si una prueba anterior repite 20261212000001 o 20270121000001
-- fuera de una transacción que se deshace, deja la versión sin respaldo y Y5 fallaría sin decir por qué
select pg_temp.expect(
  position('video_force_youtube' in pg_get_functiondef('public.lesson_playback_grant(uuid, integer)'::regprocedure)) > 0,
  'Preparación. lesson_playback_grant no es la de 20270209000004. Una prueba anterior la regresó a su versión de antes');

insert into auth.users (id, email, raw_user_meta_data) values
  (pg_temp.id('a1'), '9a7-admin@x.mx', '{"alias":"Y Admin"}'),
  (pg_temp.id('b1'), '9a7-instructor@x.mx', '{"alias":"Y Instructor"}'),
  (pg_temp.id('c1'), '9a7-alumno1@x.mx', '{"alias":"Y Alumno 1"}'),
  (pg_temp.id('c2'), '9a7-alumno2@x.mx', '{"alias":"Y Alumno 2"}'),
  (pg_temp.id('c3'), '9a7-alumno3@x.mx', '{"alias":"Y Alumno 3"}'),
  (pg_temp.id('c4'), '9a7-alumno4@x.mx', '{"alias":"Y Alumno 4"}'),
  (pg_temp.id('c5'), '9a7-alumno5@x.mx', '{"alias":"Y Alumno 5"}');
update public.user_roles set role = 'admin' where user_id = pg_temp.id('a1');
update public.user_roles set role = 'instructor' where user_id = pg_temp.id('b1');

insert into public.subjects (id, slug, title, instructor_id, status, position) values
  (pg_temp.id('51'), '9a7-curso', 'Y Curso', pg_temp.id('b1'), 'published', 1);
insert into public.blocks (id, subject_id, slug, title, status, position) values
  (pg_temp.id('61'), pg_temp.id('51'), '9a7-unidad', 'Y Unidad', 'published', 1);
insert into public.lessons (id, block_id, title, status, position) values
  (pg_temp.id('11'), pg_temp.id('61'), 'Y Clase con dos partes', 'published', 1),
  (pg_temp.id('12'), pg_temp.id('61'), 'Y Clase solo en YouTube', 'published', 2);
-- La parte 1 tiene Bunny y su respaldo de YouTube. La parte 2 solo Bunny. La otra clase solo YouTube
insert into public.lesson_assets (lesson_id, kind, part, title, duration_seconds, bunny_video_id, youtube_id) values
  (pg_temp.id('11'), 'video', 1, 'Parte uno', 600, pg_temp.vid('e1'), 'dQw4w9WgXcQ'),
  (pg_temp.id('11'), 'video', 2, 'Parte dos', 400, pg_temp.vid('e2'), null),
  (pg_temp.id('12'), 'video', 1, 'Única', 300, null, 'aaaaaaaaaaa');
-- c4 no tiene acceso. Los demás alumnos sí
select public.grant_access(pg_temp.id(k), 'subject', pg_temp.id('51'), now(), now() + interval '30 days', 'migration')
  from unnest(array['c1', 'c2', 'c3', 'c5']) as k;
-- c3 tiene su dispositivo activo amarrado a la sesión 9a7-activa. Un token sin esa sesión no pasa la barrera
insert into public.user_devices (user_id, device_hash, label)
  values (pg_temp.id('c3'), public.device_hash('9a7-dev-c3'), 'Chrome');
insert into public.device_sessions (user_id, device_id, label, session_id)
  values (pg_temp.id('c3'), '9a7-dev-c3', 'Chrome', '9a7-activa');

-- ===================================================================== Y1. Solo el admin cambia la regla
do $$
declare
  c text := $q$select public.admin_update_setting('video_force_youtube', '{"enabled": true}')$q$;
  k text;
  r text;
begin
  foreach k in array array['c1', 'b1'] loop
    r := pg_temp.state_as(k, c);
    perform pg_temp.expect(r = '42501', format('Y1. %s debía recibir 42501 y recibió %s', k, r));
  end loop;
  perform pg_temp.as_no_session();
  r := pg_temp.state(c);
  execute 'reset role';
  perform pg_temp.expect(r = '28000', 'Y1. Sin usuario debía recibir 28000 y recibió ' || r);
  perform pg_temp.as_anon();
  r := pg_temp.state(c);
  execute 'reset role';
  perform pg_temp.expect(r = '42501', 'Y1. anon debía recibir 42501 y recibió ' || r);
  perform pg_temp.expect(pg_temp.saved() is null and pg_temp.rows_of() = 0,
    'Y1. Un intento sin permiso guardó la regla o dejó renglón');
end $$;

-- ===================================================================== Y2. Lo que la base rechaza
do $$
declare
  p text;
  r text;
begin
  foreach p in array array['{"enabled": 1}', '{"enabled": "true"}', '{"enabled": null}', '{"forceYoutube": true}',
    '{"includeMigration": true}', '{}', '[]', 'true'] loop
    r := pg_temp.state_as('a1', format('select public.admin_update_setting(%L, %L::jsonb)', 'video_force_youtube', p));
    perform pg_temp.expect(r = '22023', format('Y2. %s debía recibir 22023 y recibió %s', p, r));
  end loop;
  perform pg_temp.expect(pg_temp.saved() is null and pg_temp.rows_of() = 0, 'Y2. Un valor rechazado se guardó');
end $$;

-- ===================================================================== Y3. Sin la regla, Bunny como siempre
do $$
declare
  g jsonb;
begin
  g := pg_temp.play('c1', '11', 1);
  perform pg_temp.expect((g -> 'ok')::boolean and g ->> 'mode' = 'bunny' and g ->> 'video_id' = pg_temp.vid('e1')
    and g -> 'youtube_id' = 'null'::jsonb, 'Y3. Sin la regla la parte con Bunny debía salir de Bunny, ' || g::text);
  perform pg_temp.expect((select mode from public.lesson_playback_log where user_id = pg_temp.id('c1')
      and lesson_id = pg_temp.id('11') and part = 1) = 'bunny', 'Y3. La entrega debía anotarse como bunny');
  g := pg_temp.play('c1', '12', 1);
  perform pg_temp.expect(g ->> 'mode' = 'youtube' and g ->> 'youtube_id' = 'aaaaaaaaaaa' and g -> 'video_id' = 'null'::jsonb,
    'Y3. La clase que solo tiene YouTube sale de YouTube, ' || g::text);
end $$;

-- ===================================================================== Y4. Prenderla
do $$
declare
  v jsonb;
  d jsonb;
begin
  v := pg_temp.rule('{"enabled": true}');
  perform pg_temp.expect(v = '{"enabled": true}'::jsonb and pg_temp.saved() = '{"enabled": true}'::jsonb,
    'Y4. Debía guardarse el sí, ' || coalesce(v::text, 'null'));
  d := pg_temp.last_detail();
  perform pg_temp.expect(pg_temp.rows_of() = 1 and d #> '{changes,enabled,to}' = 'true'::jsonb
    and d #> '{changes,enabled,from}' = 'null'::jsonb,
    'Y4. Debía quedar un renglón con el cambio de sí o no, ' || coalesce(d::text, 'null'));
  -- Guardar lo mismo no escribe nada
  perform pg_temp.rule('{"enabled": true}');
  perform pg_temp.expect(pg_temp.rows_of() = 1, 'Y4. Guardar lo mismo dejó otro renglón');
end $$;

-- ===================================================================== Y5. Prendida
do $$
declare
  g jsonb;
begin
  g := pg_temp.play('c2', '11', 1);
  perform pg_temp.expect((g -> 'ok')::boolean and g ->> 'mode' = 'youtube' and g ->> 'youtube_id' = 'dQw4w9WgXcQ'
    and g -> 'video_id' = 'null'::jsonb, 'Y5. La parte con respaldo debía salir de YouTube, ' || g::text);
  perform pg_temp.expect(position('9a7a9a7a' in g::text) = 0, 'Y5. En modo youtube viajó el id de Bunny, ' || g::text);
  -- Lo demás de la respuesta no cambia
  perform pg_temp.expect(g ->> 'part' = '1' and g ->> 'duration_seconds' = '600' and g ->> 'email' = '9a7-alumno2@x.mx'
    and g ->> 'staff' = 'false' and jsonb_array_length(g -> 'parts') = 2,
    'Y5. Cambió algo más que el modo, ' || g::text);
  perform pg_temp.expect((select mode from public.lesson_playback_log where user_id = pg_temp.id('c2')
      and lesson_id = pg_temp.id('11') and part = 1) = 'youtube', 'Y5. La entrega debía anotarse como youtube');

  g := pg_temp.play('c2', '11', 2);
  perform pg_temp.expect(g ->> 'mode' = 'bunny' and g ->> 'video_id' = pg_temp.vid('e2') and g -> 'youtube_id' = 'null'::jsonb,
    'Y5. La parte que solo tiene Bunny debía seguir en Bunny, ' || g::text);
  g := pg_temp.play('c2', '12', 1);
  perform pg_temp.expect(g ->> 'mode' = 'youtube' and g ->> 'youtube_id' = 'aaaaaaaaaaa',
    'Y5. La clase que solo tiene YouTube sigue igual, ' || g::text);
  -- Quien ya la había pedido en Bunny la recibe de YouTube en la siguiente petición
  g := pg_temp.play('c1', '11', 1);
  perform pg_temp.expect(g ->> 'mode' = 'youtube' and g -> 'video_id' = 'null'::jsonb,
    'Y5. La siguiente petición debía salir de YouTube, ' || g::text);
  g := pg_temp.play('b1', '11', 1);
  perform pg_temp.expect(g ->> 'mode' = 'youtube' and g ->> 'staff' = 'true',
    'Y5. Quien administra la clase también la ve desde YouTube, ' || g::text);
end $$;

-- ===================================================================== Y6. Las revisiones siguen igual
do $$
declare
  g jsonb;
begin
  g := pg_temp.play('c4', '11', 1);
  perform pg_temp.expect(g = '{"ok": false, "reason": "no_access"}'::jsonb,
    'Y6. Sin acceso debía recibir solo la razón, ' || g::text);
  g := pg_temp.play('c3', '11', 1);
  perform pg_temp.expect(g = '{"ok": false, "reason": "device"}'::jsonb,
    'Y6. Otro dispositivo debía recibir solo la razón, ' || g::text);
  g := pg_temp.play('c3', '11', 1, '9a7-activa');
  perform pg_temp.expect(g ->> 'mode' = 'youtube', 'Y6. Con su dispositivo activo debía ver el video, ' || g::text);
  -- Fuera de 1 a 20 se niega antes de mirar nada más. Dentro del rango, una parte que la clase no tiene no tiene video
  g := pg_temp.play('c5', '11', 21);
  perform pg_temp.expect(g = '{"ok": false, "reason": "no_access"}'::jsonb, 'Y6. Una parte fuera de rango, ' || g::text);
  g := pg_temp.play('c5', '11', 9);
  perform pg_temp.expect(g = '{"ok": false, "reason": "no_video"}'::jsonb, 'Y6. Una parte sin video, ' || g::text);

  perform pg_temp.as_user('a1');
  perform public.admin_suspend_user(pg_temp.id('c5'), 'Motivo de prueba');
  execute 'reset role';
  g := pg_temp.play('c5', '11', 1);
  perform pg_temp.expect(g = '{"ok": false, "reason": "suspended"}'::jsonb,
    'Y6. Una cuenta suspendida debía recibir solo la razón, ' || g::text);
  -- Solo la entrega que sí salió queda anotada
  perform pg_temp.expect(
    not exists (select 1 from public.lesson_playback_log where user_id in (pg_temp.id('c4'), pg_temp.id('c5')))
    and (select count(*) from public.lesson_playback_log where user_id = pg_temp.id('c3')) = 1,
    'Y6. Una petición negada dejó renglón en la bitácora de entregas');
  perform pg_temp.as_no_session();
  perform pg_temp.expect(pg_temp.state(format('select public.lesson_playback_grant(%L, 1)', pg_temp.id('11'))) = '42501',
    'Y6. Sin usuario la puerta debía contestar 42501');
  execute 'reset role';
end $$;

-- ===================================================================== Y7. Apagarla
do $$
declare
  g jsonb;
  v jsonb;
begin
  -- Primero se guarda y después se cuenta, en sentencias aparte
  v := pg_temp.rule('{"enabled": false}');
  perform pg_temp.expect(v = '{"enabled": false}'::jsonb and pg_temp.rows_of() = 2
    and pg_temp.last_detail() #> '{changes,enabled,to}' = 'false'::jsonb, 'Y7. Apagarla debía guardar el no con su renglón');
  g := pg_temp.play('c1', '11', 1);
  perform pg_temp.expect(g ->> 'mode' = 'bunny' and g ->> 'video_id' = pg_temp.vid('e1') and g -> 'youtube_id' = 'null'::jsonb,
    'Y7. Apagada debía regresar a Bunny, ' || g::text);
  perform pg_temp.expect(
    (select count(*) from public.lesson_assets where lesson_id = pg_temp.id('11') and bunny_video_id is not null) = 2
    and (select youtube_id from public.lesson_assets where lesson_id = pg_temp.id('11') and part = 1) = 'dQw4w9WgXcQ',
    'Y7. Prender y apagar la regla tocó lesson_assets');
end $$;

-- ===================================================================== Y8. Valores guardados a mano
do $$
declare
  v text;
begin
  -- Como dueño de la base, sin rol de la API. No deja renglón
  foreach v in array array['{"enabled": "true"}', '{"enabled": 1}', 'true', '[true]', '{"enabled": null}', '{}'] loop
    update public.platform_settings set value = v::jsonb where key = 'video_force_youtube';
    perform pg_temp.expect(pg_temp.play('c1', '11', 1) ->> 'mode' = 'bunny',
      format('Y8. Con %s guardado a mano debía seguir en Bunny', v));
  end loop;
  update public.platform_settings set value = '{"enabled": true, "nota": "a mano"}' where key = 'video_force_youtube';
  perform pg_temp.expect(pg_temp.play('c1', '11', 1) ->> 'mode' = 'youtube', 'Y8. Un sí claro guardado a mano debía valer');
  perform pg_temp.expect(pg_temp.rows_of() = 2, 'Y8. Escribir sin sesión de la API dejó renglón');
end $$;

-- ===================================================================== Y9. Permisos y la lista cerrada
select pg_temp.expect(
  has_function_privilege('authenticated', 'public.lesson_playback_grant(uuid, integer)', 'execute')
  and not has_function_privilege('anon', 'public.lesson_playback_grant(uuid, integer)', 'execute')
  and not has_function_privilege('service_role', 'public.lesson_playback_grant(uuid, integer)', 'execute')
  and (select p.prosecdef from pg_proc p where p.oid = 'public.lesson_playback_grant(uuid, integer)'::regprocedure),
  'Y9. lesson_playback_grant debía quedar solo para authenticated y con security definer');
select pg_temp.expect(
  not has_function_privilege('authenticated', 'public.admin_setting_rules()', 'execute')
  and not has_function_privilege('anon', 'public.admin_setting_rules()', 'execute')
  and not has_function_privilege('service_role', 'public.admin_setting_rules()', 'execute'),
  'Y9. admin_setting_rules es una ayuda y no se ejecuta por la API');
select pg_temp.expect(
  public.admin_setting_rules() -> 'video_force_youtube' = '{"enabled": {"type": "boolean"}}'::jsonb
  and public.admin_setting_rules() ? 'course_expiry_emails' and public.admin_setting_rules() ? 'device_policy',
  'Y9. La regla debía estar en la lista cerrada sin quitar las demás');

rollback;
