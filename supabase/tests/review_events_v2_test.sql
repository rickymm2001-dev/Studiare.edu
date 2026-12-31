-- Pruebas de los eventos de deshacer un repaso y de estado de mazo (migración 20270215000006_review_events_v2.sql). Usa
-- usuarios propios (prefijo d6) y todo va en una transacción que se deshace entera. Va después de calibration_test.sql, que
-- deja la calibración sin corridas en curso, y antes de access_devices_test.sql, que prende la regla del dispositivo
--   E0  la función vigente es la de esta migración, con su forma y sus permisos, y repetirla no los cambia
--   E1  sync_push_events acepta los dos tipos con versión 2, no los duplica y los guarda a nombre de quien los sube
--   E2  deshacer solo agrega. El repaso original queda igual, y nadie edita, borra ni escribe directo
--   E3  cada alumno lee solo sus eventos. Ni el visitante, ni otro alumno, ni un instructor, ni el admin leen los ajenos
--   E4  calibration_activity solo la ejecuta la llave de servicio
--   E5  la calibración no cuenta lo deshecho, y no quita nada de más
--   E6  lo que se deshace después del corte cuenta hasta la corrida siguiente
--   E7  las páginas de la actividad no repiten ni pierden filas
-- Una consulta no ve lo que escribe una función volátil llamada en la misma sentencia, por eso cada llamada que escribe
-- va en su propia sentencia y se lee después. Cada bloque falla con un error si algo no cumple
\set ON_ERROR_STOP on
\ir bank_helpers.sql

create or replace function pg_temp.id(k text) returns uuid language sql immutable as $$
  select md5('d6:' || k)::uuid
$$;

-- El id de un evento, con el largo de un ULID
create or replace function pg_temp.eid(k text) returns text language sql immutable as $$
  select 'D6' || upper(substr(md5('d6:' || k), 1, 24))
$$;

-- Las 10 de la mañana de Mérida, p_days días de estudio antes de hoy
create or replace function pg_temp.at(p_days integer) returns timestamptz language sql stable as $$
  select ((public.study_day() - p_days)::timestamp + interval '10 hours') at time zone 'America/Merida'
$$;

-- Un evento como lo manda la app
create or replace function pg_temp.wire(k text, p_type text, p_days integer, p_payload jsonb, p_version integer default 1)
returns jsonb language sql stable as $$
  select jsonb_build_object('id', pg_temp.eid(k), 'type', p_type, 'at', pg_temp.at(p_days), 'tz', 'America/Merida',
    'sessionId', null, 'schemaVersion', p_version, 'payload', p_payload)
$$;
create or replace function pg_temp.review(k text, p_days integer) returns jsonb language sql stable as $$
  select pg_temp.wire(k, 'card_reviewed', p_days, jsonb_build_object('cardId', pg_temp.eid('card-' || k),
    'deckId', pg_temp.eid('deck'), 'source', 'card', 'rating', 3, 'confidence', null, 'msToReveal', 3000, 'msToRate', 2000))
$$;
-- Deshace el repaso p_review con el evento k
create or replace function pg_temp.undo(k text, p_review text, p_days integer) returns jsonb language sql stable as $$
  select pg_temp.wire(k, 'card_review_undone', p_days,
    jsonb_build_object('cardId', pg_temp.eid('card-' || p_review), 'undoes', pg_temp.eid(p_review)), 2)
$$;

-- Sube eventos como la cuenta k, por la misma función que usa la app, y regresa al dueño de la base
create or replace function pg_temp.push(k text, variadic p_events jsonb[]) returns integer language plpgsql as $$
declare
  v_added integer;
begin
  perform pg_temp.as_user(pg_temp.id(k)::text);
  v_added := public.sync_push_events(to_jsonb(p_events));
  reset role;
  return v_added;
end $$;

-- Cuántos eventos de las cuentas de esta prueba ve quien llama. Sin permiso de lectura también son cero
create or replace function pg_temp.seen(p_owner uuid) returns integer language plpgsql as $$
declare
  v_count integer;
begin
  select count(*) into v_count from public.events where user_id = p_owner;
  return v_count;
exception when insufficient_privilege then
  return 0;
end $$;

-- [repasos, respuestas] de un alumno en un día de la actividad, o null si ese día no sale
create or replace function pg_temp.day_of(p_page jsonb, p_person text, p_days integer) returns jsonb language sql immutable as $$
  select jsonb_build_array(r -> 2, r -> 3) from jsonb_array_elements(p_page -> 'rows') r
  where r ->> 0 = p_person and (r ->> 1)::integer = p_days
$$;

begin;

-- ===================================================================== E0. Forma
-- Primero, sin volver a correr la migración. Si esto falla, algo que se corrió después regresó la función a la versión de
-- 20261028000002_calibration_job.sql, y falta 20270215000006 en la lista final de lib/db.sh
create or replace function pg_temp.check_shape(p_when text) returns void language plpgsql as $$
declare
  v_fn regprocedure := 'public.calibration_activity(uuid, text, integer)'::regprocedure;
begin
  perform pg_temp.expect((select prosrc like '%card_review_undone%' from pg_proc where oid = v_fn),
    'E0. calibration_activity no es la que descuenta lo deshecho, ' || p_when);
  perform pg_temp.expect((select prosecdef and provolatile = 's' and prorettype = 'jsonb'::regtype
      and proconfig @> array['search_path=public, pg_temp', 'statement_timeout=50s'] from pg_proc where oid = v_fn),
    'E0. calibration_activity cambió su forma, ' || p_when);
  perform pg_temp.expect((select count(*) = 1 from pg_proc
      where pronamespace = 'public'::regnamespace and proname = 'calibration_activity'),
    'E0. Hay más de una calibration_activity, ' || p_when);
  perform pg_temp.expect(has_function_privilege('service_role', v_fn, 'execute')
      and not has_function_privilege('anon', v_fn, 'execute') and not has_function_privilege('authenticated', v_fn, 'execute'),
    'E0. calibration_activity debía ser solo de service_role, ' || p_when);
  perform pg_temp.expect((select indexdef like '%(user_id, seq)%card_review_undone%' from pg_indexes
      where schemaname = 'public' and indexname = 'events_review_undone'),
    'E0. Falta el índice de lo deshecho, o guarda el payload, ' || p_when);
end $$;
select pg_temp.check_shape('como la dejan las migraciones');
\ir ../migrations/20270215000006_review_events_v2.sql
select pg_temp.check_shape('al repetir la migración');

-- ===================================================================== Preparación, como dueño de la base
insert into auth.users (id, email, raw_user_meta_data) values
  (pg_temp.id('ana'), 'd6-ana@x.mx', '{"alias":"D6 Ana"}'),
  (pg_temp.id('beto'), 'd6-beto@x.mx', '{"alias":"D6 Beto"}'),
  (pg_temp.id('caro'), 'd6-caro@x.mx', '{"alias":"D6 Caro"}'),
  (pg_temp.id('ins'), 'd6-ins@x.mx', '{"alias":"D6 Ines"}'),
  (pg_temp.id('adm'), 'd6-adm@x.mx', '{"alias":"D6 Dario"}');
update public.user_roles set role = 'instructor' where user_id = pg_temp.id('ins');
update public.user_roles set role = 'admin' where user_id = pg_temp.id('adm');

-- ===================================================================== E1. Subir los eventos nuevos
-- Ana y Beto dieron su permiso para la calibración. Caro no
select pg_temp.push('ana', pg_temp.wire('ana-si', 'consent_changed', 9,
  '{"purpose":"anonymized_improvement","status":"granted","noticeVersion":"2026-10-15b"}')) as listo \gset
select pg_temp.push('beto', pg_temp.wire('beto-si', 'consent_changed', 9,
  '{"purpose":"anonymized_improvement","status":"granted","noticeVersion":"2026-10-15b"}')) as listo \gset

-- Día 3, tres repasos y una respuesta. Día 4, uno. Día 5, uno. Día 6, uno. Día 7, uno y una respuesta. Día 8, uno
select pg_temp.push('ana',
  pg_temp.review('a3x', 3), pg_temp.review('a3y', 3), pg_temp.review('a3z', 3),
  pg_temp.wire('a3q', 'question_answered', 3, '{}'),
  pg_temp.review('a4', 4), pg_temp.review('a5', 5), pg_temp.review('a6', 6),
  pg_temp.review('a7', 7), pg_temp.wire('a7q', 'question_answered', 7, '{}'),
  pg_temp.review('a8', 8)) as subidos \gset
select pg_temp.expect(:subidos = 10, 'E1. No se guardaron los repasos de Ana');
select pg_temp.push('beto', pg_temp.review('b4', 4)) as listo \gset
select pg_temp.push('caro', pg_temp.review('c4', 4)) as listo \gset

-- La foto de los repasos antes de deshacer, para comparar al final
create temp table d6_before as select e.* from public.events e where e.user_id = pg_temp.id('ana') and e.type = 'card_reviewed';

-- a3z se deshace otro día, el 2, y dos veces. a5, a7 y a8 el mismo día
select pg_temp.push('ana',
  pg_temp.undo('u3z', 'a3z', 2), pg_temp.undo('u3z-otra', 'a3z', 2),
  pg_temp.undo('u5', 'a5', 5), pg_temp.undo('u7', 'a7', 7), pg_temp.undo('u8', 'a8', 8),
  pg_temp.wire('mazo', 'deck_state_changed', 2,
    jsonb_build_object('deckIds', jsonb_build_array(pg_temp.eid('deck')), 'state', 'paused'), 2)) as subidos \gset
select pg_temp.expect(:subidos = 6, 'E1. sync_push_events no guardó los eventos de la versión 2');
select pg_temp.expect((select count(*) = 6 and bool_and(schema_version = 2) from public.events
    where user_id = pg_temp.id('ana') and type in ('card_review_undone', 'deck_state_changed')),
  'E1. Los eventos nuevos no quedaron con versión 2 y a nombre de Ana');
select pg_temp.expect((select payload = jsonb_build_object('cardId', pg_temp.eid('card-a5'), 'undoes', pg_temp.eid('a5'))
    from public.events where id = pg_temp.eid('u5')), 'E1. El payload de deshacer no se guardó tal como llegó');
-- Subir otra vez el mismo evento no lo duplica
select pg_temp.push('ana', pg_temp.undo('u5', 'a5', 5)) as repetidos \gset
select pg_temp.expect(:repetidos = 0, 'E1. Subir dos veces el mismo evento lo duplicó');
-- Sin sesión no se sube nada
select pg_temp.as_anon();
select pg_temp.expect(pg_temp.fails_with('select public.sync_push_events(''[]''::jsonb)') = '42501',
  'E1. El visitante pudo llamar a sync_push_events');
reset role;

-- Mal formados. Un undoes que no es texto, que falta, que no existe o que apunta a una respuesta. Se guardan y no quitan nada
select pg_temp.push('ana',
  pg_temp.wire('m1', 'card_review_undone', 6, jsonb_build_object('undoes', jsonb_build_array(pg_temp.eid('a6'))), 2),
  pg_temp.wire('m2', 'card_review_undone', 6, jsonb_build_object('undoes', jsonb_build_object('id', pg_temp.eid('a6'))), 2),
  pg_temp.wire('m3', 'card_review_undone', 6, '{}', 2),
  pg_temp.wire('m4', 'card_review_undone', 6, '{"undoes":null}', 2),
  pg_temp.wire('m5', 'card_review_undone', 6, '{"undoes":7}', 2),
  pg_temp.undo('m6', 'no-existe', 6),
  pg_temp.undo('m7', 'a3q', 3),
  -- Uno enorme tampoco rompe la subida, porque el índice no guarda el payload
  pg_temp.wire('m8', 'card_review_undone', 6,
    jsonb_build_object('undoes', (select string_agg(md5(g::text), '') from generate_series(1, 1000) g)), 2)
) as subidos \gset
select pg_temp.expect(:subidos = 8, 'E1. Un evento de deshacer mal formado tiró la subida');
-- Otra cuenta que apunta a los repasos de Ana. El evento queda a nombre de quien lo sube
select pg_temp.push('beto', pg_temp.undo('robo', 'a4', 4)) as listo \gset
select pg_temp.push('caro', pg_temp.undo('robo-caro', 'a4', 4)) as listo \gset
select pg_temp.push('ins', pg_temp.undo('robo-ins', 'a4', 4)) as listo \gset
select pg_temp.push('adm', pg_temp.undo('robo-adm', 'a4', 4)) as listo \gset
select pg_temp.expect((select count(*) = 4 and count(*) filter (where user_id = pg_temp.id('ana')) = 0 from public.events
    where id in (pg_temp.eid('robo'), pg_temp.eid('robo-caro'), pg_temp.eid('robo-ins'), pg_temp.eid('robo-adm'))),
  'E1. Un evento de otra cuenta quedó a nombre de Ana');

-- Días 9 a 12, un repaso cada uno. El del 9 llega después de su deshacer, como pasa entre dos dispositivos. El del 10 se
-- apunta con el id en minúsculas, que es otro id. El del 11 se deshace hoy y el del 12 con fecha de hace 100 días, los dos
-- fuera de la ventana de la comparación. Hoy es now() porque las 10 de la mañana podrían no haber llegado
select pg_temp.push('ana', pg_temp.undo('u9', 'a9', 9)) as listo \gset
select pg_temp.push('ana',
  pg_temp.review('a9', 9), pg_temp.review('a10', 10), pg_temp.review('a11', 11), pg_temp.review('a12', 12),
  pg_temp.wire('u10', 'card_review_undone', 10, jsonb_build_object('undoes', lower(pg_temp.eid('a10'))), 2),
  pg_temp.undo('u11', 'a11', 0) || jsonb_build_object('at', now()),
  pg_temp.undo('u12', 'a12', 100)) as subidos \gset
select pg_temp.expect(:subidos = 7, 'E1. No se guardaron los eventos de los días 9 a 12');
select pg_temp.expect((select u.seq < r.seq from public.events u, public.events r
    where u.id = pg_temp.eid('u9') and r.id = pg_temp.eid('a9')), 'E1. El deshacer del día 9 debía ir antes que su repaso');

-- Los bordes del largo de undoes. El repaso del día 13 tiene un id de 64 letras, lo más que acepta la subida, y sí se
-- deshace. El del 14 se apunta con su id y 64 letras de más, y no se quita
select pg_temp.push('ana',
  pg_temp.review('a13', 13) || jsonb_build_object('id', rpad(pg_temp.eid('a13'), 64, 'X')),
  pg_temp.wire('u13', 'card_review_undone', 13, jsonb_build_object('undoes', rpad(pg_temp.eid('a13'), 64, 'X')), 2),
  pg_temp.review('a14', 14),
  pg_temp.wire('u14', 'card_review_undone', 14,
    jsonb_build_object('undoes', pg_temp.eid('a14') || repeat('X', 64)), 2)) as subidos \gset
select pg_temp.expect(:subidos = 4, 'E1. No se guardaron los eventos de los días 13 y 14');

-- ===================================================================== E2. Solo se agrega
select pg_temp.expect((select count(*) = 8 from d6_before)
  and not exists (select * from d6_before except select e.* from public.events e where e.user_id = pg_temp.id('ana')),
  'E2. Deshacer cambió o quitó un repaso original');
select pg_temp.expect(pg_temp.fails_with(format('update public.events set payload = ''{}'' where id = %L', pg_temp.eid('u5'))) = '42501'
  and pg_temp.fails_with(format('delete from public.events where id = %L', pg_temp.eid('a5'))) = '42501'
  and pg_temp.fails_with(format('delete from public.events where id = %L', pg_temp.eid('u5'))) = '42501',
  'E2. Se pudo editar o borrar la bitácora');
select pg_temp.as_user(pg_temp.id('ana')::text);
select pg_temp.expect(pg_temp.is_blocked(format(
    'insert into public.events (id, user_id, type, at, tz, payload) values (''d6-directo'', %L, ''card_review_undone'', now(), ''America/Merida'', ''{}'')',
    pg_temp.id('ana')))
  and pg_temp.is_blocked(format('update public.events set payload = ''{}'' where id = %L', pg_temp.eid('u5')))
  and pg_temp.is_blocked(format('delete from public.events where id = %L', pg_temp.eid('a5'))),
  'E2. La alumna pudo escribir directo en la bitácora');

-- ===================================================================== E3. Quién lee
select pg_temp.expect((select count(*) from public.events where id = pg_temp.eid('u5')) = 1,
  'E3. Ana no lee su propio evento de deshacer');
reset role;
select pg_temp.as_user(pg_temp.id('beto')::text);
select pg_temp.expect(pg_temp.seen(pg_temp.id('ana')) = 0, 'E3. Otro alumno leyó los eventos de Ana');
reset role;
select pg_temp.as_user(pg_temp.id('ins')::text, null, 'aal2');
select pg_temp.expect(pg_temp.seen(pg_temp.id('ana')) = 0, 'E3. Un instructor leyó los eventos de Ana');
reset role;
select pg_temp.as_user(pg_temp.id('adm')::text, null, 'aal2');
select pg_temp.expect(pg_temp.seen(pg_temp.id('ana')) = 0, 'E3. El admin leyó los eventos de Ana');
reset role;
select pg_temp.as_anon();
select pg_temp.expect(pg_temp.seen(pg_temp.id('ana')) = 0, 'E3. El visitante leyó los eventos de Ana');
reset role;

-- ===================================================================== E5. La calibración no cuenta lo deshecho
update public.platform_settings set value = jsonb_set(value, '{calibration,enabled}', 'true') where key = 'model_settings';
select pg_temp.as_service();
select public.calibration_begin('selftest', true, '{}') as run1 \gset
select :'run1'::jsonb ->> 'runId' as run1id \gset
select pg_temp.expect(:'run1'::jsonb ->> 'status' = 'running', 'E5. No empezó la corrida');
reset role;

-- Llega después del corte. Es de E6
select pg_temp.push('ana', pg_temp.undo('u3y', 'a3y', 3)) as listo \gset

select public.calibration_pseudonym(:'run1id', pg_temp.id('ana')) as ana1,
  public.calibration_pseudonym(:'run1id', pg_temp.id('beto')) as beto1,
  public.calibration_pseudonym(:'run1id', pg_temp.id('caro')) as caro1,
  public.calibration_pseudonym(:'run1id', pg_temp.id('ins')) as ins1 \gset
select pg_temp.as_service();
select public.calibration_activity(:'run1id') as act1 \gset
reset role;
select pg_temp.expect(pg_temp.day_of(:'act1', :'ana1', 3) = '[2, 1]',
  'E5. El día 3 debía traer 2 repasos y 1 respuesta, aunque se deshizo otro día y dos veces');
select pg_temp.expect(pg_temp.day_of(:'act1', :'ana1', 4) = '[1, 0]', 'E5. Otra cuenta le quitó un repaso a Ana');
select pg_temp.expect(pg_temp.day_of(:'act1', :'ana1', 5) is null and pg_temp.day_of(:'act1', :'ana1', 8) is null,
  'E5. Salió un día en el que todo se deshizo');
select pg_temp.expect(pg_temp.day_of(:'act1', :'ana1', 6) = '[1, 0]', 'E5. Un evento mal formado quitó un repaso');
select pg_temp.expect(pg_temp.day_of(:'act1', :'ana1', 7) = '[0, 1]',
  'E5. El día 7 debía conservar su respuesta sin el repaso deshecho');
select pg_temp.expect(pg_temp.day_of(:'act1', :'ana1', 2) is null,
  'E5. Deshacer o cambiar un mazo contó como actividad de ese día');
select pg_temp.expect(pg_temp.day_of(:'act1', :'ana1', 9) is null, 'E5. Contó un repaso cuyo deshacer llegó antes que él');
select pg_temp.expect(pg_temp.day_of(:'act1', :'ana1', 10) = '[1, 0]', 'E5. Un id con otras mayúsculas quitó un repaso');
select pg_temp.expect(pg_temp.day_of(:'act1', :'ana1', 11) is null and pg_temp.day_of(:'act1', :'ana1', 12) is null,
  'E5. Contó un repaso que se deshizo con fecha fuera de la ventana');
select pg_temp.expect(pg_temp.day_of(:'act1', :'ana1', 13) is null, 'E5. No se deshizo un repaso con un id de 64 letras');
select pg_temp.expect(pg_temp.day_of(:'act1', :'ana1', 14) = '[1, 0]', 'E5. Un undoes más largo que un id quitó un repaso');
select pg_temp.expect(pg_temp.day_of(:'act1', :'beto1', 4) = '[1, 0]', 'E5. El repaso de Beto no salió');
select pg_temp.expect(position(:'caro1' in :'act1') = 0 and position(:'ins1' in :'act1') = 0,
  'E5. Salió alguien sin permiso o del equipo');
select pg_temp.expect(position(pg_temp.id('ana')::text in :'act1') = 0 and position(pg_temp.eid('a5') in :'act1') = 0
  and (select bool_and(jsonb_array_length(r) = 4) from jsonb_array_elements(:'act1'::jsonb -> 'rows') r)
  and (select array_agg(k order by k) from jsonb_object_keys(:'act1'::jsonb) k) = array['done', 'next', 'rows'],
  'E5. La página cambió de forma o trae ids de la cuenta o de los eventos');

-- ===================================================================== E4. Solo la llave de servicio
create or replace function pg_temp.closed(p_run uuid) returns boolean language sql as $$
  select pg_temp.fails_with(format('select public.calibration_activity(%L, null, 10)', p_run)) = '42501'
$$;
select pg_temp.as_anon();
select pg_temp.expect(pg_temp.closed(:'run1id'), 'E4. El visitante ejecutó calibration_activity');
reset role;
select pg_temp.as_user(pg_temp.id('ana')::text);
select pg_temp.expect(pg_temp.closed(:'run1id'), 'E4. Una alumna ejecutó calibration_activity');
reset role;
select pg_temp.as_user(pg_temp.id('ins')::text, null, 'aal2');
select pg_temp.expect(pg_temp.closed(:'run1id'), 'E4. Un instructor ejecutó calibration_activity');
reset role;
select pg_temp.as_user(pg_temp.id('adm')::text, null, 'aal2');
select pg_temp.expect(pg_temp.closed(:'run1id'), 'E4. El admin ejecutó calibration_activity desde la API');
reset role;

-- ===================================================================== E7. Las páginas
select set_config('d6.run', :'run1id', true) as listo \gset
do $$
declare
  v_run uuid := current_setting('d6.run')::uuid;
  v_all jsonb := '[]'::jsonb;
  v_page jsonb;
  v_cursor text;
  v_loops integer := 0;
begin
  loop
    v_page := public.calibration_activity(v_run, v_cursor, 1);
    v_all := v_all || (v_page -> 'rows');
    v_loops := v_loops + 1;
    exit when (v_page ->> 'done')::boolean;
    if v_loops > 5000 or (v_page ->> 'next') is not distinct from v_cursor then
      raise exception 'FALLA E7. La paginación no avanza';
    end if;
    v_cursor := v_page ->> 'next';
  end loop;
  if v_all <> public.calibration_activity(v_run) -> 'rows' or v_loops < 5 then
    raise exception 'FALLA E7. Las páginas repiten o pierden filas';
  end if;
end $$;
select pg_temp.expect(pg_temp.fails_with(format('select public.calibration_activity(%L, ''cualquier cosa'', 5)', :'run1id')) = '22023',
  'E7. Aceptó un cursor inválido');

-- ===================================================================== E6. El corte
-- a3y se deshizo después del corte de la primera corrida, que lo contó (E5). La siguiente ya no
select pg_temp.as_service();
select public.calibration_finish(:'run1id', 'failed', 'selftest_stop', '{}') as listo \gset
select public.calibration_begin('selftest', true, '{}') as run2 \gset
select :'run2'::jsonb ->> 'runId' as run2id \gset
reset role;
select public.calibration_pseudonym(:'run2id', pg_temp.id('ana')) as ana2 \gset
select pg_temp.as_service();
select public.calibration_activity(:'run2id') as act2 \gset
reset role;
select pg_temp.expect(pg_temp.day_of(:'act2', :'ana2', 3) = '[1, 1]',
  'E6. La corrida siguiente no descontó lo que se deshizo después del corte anterior');

rollback;
select 'TODAS LAS PRUEBAS DE DESHACER UN REPASO PASARON' as resultado;
