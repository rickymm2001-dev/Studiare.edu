-- Deshacer un repaso y el estado de un mazo, versión 2 de los eventos de la bitácora. Lo que toca al servidor
--
-- Qué hace
--   - calibration_activity deja de contar los repasos que el alumno deshizo. Es la única función de la base que cuenta
--     card_reviewed. Releva a la versión de 20261028000002_calibration_job.sql, que no se edita. No cambian su firma, lo
--     que devuelve, su límite de tiempo ni quién la ejecuta
--   - events_review_undone, un índice parcial con solo los eventos de deshacer, para no recorrer la bitácora por ellos
--
-- Qué no cambia y por qué
--   - sync_push_events (20261024000001_catalog_free_access_and_caps.sql) ya acepta los eventos nuevos. Pide un type de 1 a
--     64 letras, sin lista cerrada, un payload que sea objeto de hasta 64 KB y un schemaVersion entero de 1 a 1000. El
--     payload de cada tipo lo valida el navegador
--   - deck_state_changed no necesita nada aquí. Ninguna función de la base lee el estado de un mazo
--   - Los permisos de la bitácora. Cada quien lee solo la suya, y nadie la escribe directo ni la edita ni la borra
--
-- Los eventos nuevos, con schemaVersion 2
--   card_review_undone  {cardId, undoes}, donde undoes es el id del card_reviewed que se deshace
--   deck_state_changed  {deckIds, state}
--
-- Reglas
--   - Deshacer agrega un evento. El repaso original se queda en la bitácora tal como se guardó
--   - Un repaso no cuenta si hay un card_review_undone de la misma cuenta con su id en undoes. El id se compara tal cual.
--     Deshacer dos veces el mismo repaso lo quita una sola vez
--   - Nadie deshace el repaso de otra cuenta. La cuenta del evento sale de auth.uid() en sync_push_events
--   - No importa el día en que se deshizo, ni si el evento de deshacer llegó antes que su repaso. Un undoes que no es texto,
--     que no mide de 1 a 64 letras como los ids, que no existe o que apunta a otro tipo de evento no quita nada. Una
--     respuesta a una pregunta no se deshace por aquí
--   - Solo valen los que llegaron antes del corte de la corrida (as_of_seq), así las páginas de una corrida no cambian.
--     Los que llegan después entran en la siguiente
--   - Un día en el que todo se deshizo no sale, igual que un día sin actividad
--
-- Es idempotente, solo agrega un índice y redefine una función. No cambia ni borra datos y no edita las migraciones
-- anteriores. Si 20261028000002_calibration_job.sql se vuelve a correr, después va esta, porque aquella regresa la función a
-- su versión anterior. Crear el índice detiene las escrituras de la bitácora mientras se crea, así que se aplica a una hora
-- de poco uso
--
-- Deshacer. Volver a correr el bloque de calibration_activity de 20261028000002_calibration_job.sql, y si se quiere
--   drop index if exists public.events_review_undone;
-- Los eventos que ya se guardaron se quedan y esa versión los ignora

-- ===================================================================== Índice
-- Sin el valor de undoes a propósito. Lo escribe el navegador y puede medir hasta 64 KB, más de lo que cabe en un índice, y
-- entonces fallaría la subida entera del alumno
create index if not exists events_review_undone on public.events (user_id, seq)
  where type = 'card_review_undone';

-- ===================================================================== Actividad por día
-- Repasos y respuestas por alumno y día de estudio, solo dentro de la ventana de la comparación, los
-- comparisonWindowDays días completos anteriores al corte. Cada fila es seudónimo, días antes del corte, repasos sin los
-- deshechos y respuestas de ese día. La página sigue el orden de seudónimo y días. p_after es el next de la página
-- anterior, con la forma seudónimo:días
create or replace function public.calibration_activity(
  p_run uuid, p_after text default null, p_limit integer default 20000
) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp set statement_timeout = '50s' as $$
declare
  v_run public.calibration_runs%rowtype := public.calibration_run_row(p_run);
  v_limit integer := least(greatest(coalesce(p_limit, 20000), 1), 50000);
  v_window integer := (public.model_settings_json() #>> '{thresholds,comparisonWindowDays}')::integer;
  v_from timestamptz := ((v_run.study_day - v_window)::timestamp + interval '4 hours') at time zone 'America/Merida';
  v_to timestamptz := (v_run.study_day::timestamp + interval '4 hours') at time zone 'America/Merida';
  v_after_person text;
  v_after_days integer;
  v_rows jsonb;
  v_last_person text;
  v_last_days integer;
  v_fetched integer;
begin
  if p_after is not null and p_after <> '' then
    if p_after !~ '^[0-9a-f]{16}:[0-9]{1,3}$' then
      raise exception 'Cursor de actividad inválido' using errcode = '22023';
    end if;
    v_after_person := split_part(p_after, ':', 1);
    v_after_days := split_part(p_after, ':', 2)::integer;
  end if;

  -- Se piden limit + 1 filas. La de más solo sirve para saber si hay otra página
  with consenters as materialized (
    select user_id from public.calibration_consenters(v_run.as_of_seq)
  ),
  -- Los repasos que su dueño deshizo, hasta el corte. El valor se lee solo si es texto y mide lo que un id de evento, así
  -- uno enorme no ocupa memoria
  undone as materialized (
    select distinct u.user_id, u.payload ->> 'undoes' as review_id
    from public.events u
    where u.type = 'card_review_undone'
      and u.seq <= v_run.as_of_seq
      and u.user_id in (select user_id from consenters)
      and jsonb_typeof(u.payload -> 'undoes') = 'string'
      and char_length(u.payload ->> 'undoes') between 1 and 64
  ),
  -- El not exists va suelto en el where, con el tipo adentro, para que Postgres lo pueda resolver como anti join. Dentro de
  -- un not (... and exists ...) sería una subconsulta por fila. Una respuesta nunca tiene pareja, así que siempre se queda
  daily as (
    select public.calibration_hash(v_run.salt, e.user_id::text) as person,
           v_run.study_day - public.calibration_study_day(e.at) as days,
           count(*) filter (where e.type = 'card_reviewed') as reviews,
           count(*) filter (where e.type = 'question_answered') as answers
    from public.events e
    where e.user_id in (select user_id from consenters)
      and e.type in ('card_reviewed', 'question_answered')
      and e.seq <= v_run.as_of_seq
      and e.at >= v_from and e.at < v_to
      and not exists (
        select 1 from undone x
        where e.type = 'card_reviewed' and x.user_id = e.user_id and x.review_id = e.id
      )
    group by 1, 2
  ),
  fetched as materialized (
    select d.person, d.days, d.reviews, d.answers
    from daily d
    where v_after_person is null or (d.person, d.days) > (v_after_person, v_after_days)
    order by d.person, d.days
    limit v_limit + 1
  ),
  page as (
    select f.person, f.days, f.reviews, f.answers from fetched f order by f.person, f.days limit v_limit
  )
  select
    (select coalesce(jsonb_agg(jsonb_build_array(p.person, p.days, p.reviews, p.answers)
        order by p.person, p.days), '[]'::jsonb) from page p),
    (select p.person from page p order by p.person desc, p.days desc limit 1),
    (select p.days from page p order by p.person desc, p.days desc limit 1),
    (select count(*) from fetched)
  into v_rows, v_last_person, v_last_days, v_fetched;

  return jsonb_build_object(
    'rows', v_rows,
    'next', case when v_last_person is null then p_after else v_last_person || ':' || v_last_days end,
    'done', v_fetched <= v_limit
  );
end;
$$;

-- ===================================================================== Permisos
-- Solo el corredor, con la llave de servicio
revoke all on function public.calibration_activity(uuid, text, integer) from public, anon, authenticated, service_role;
grant execute on function public.calibration_activity(uuid, text, integer) to service_role;

-- Comprobación. Debe dar true, true, true y false
select
  (select p.prosrc like '%card_review_undone%' from pg_proc p
    where p.oid = 'public.calibration_activity(uuid, text, integer)'::regprocedure) as descuenta_lo_deshecho,
  to_regclass('public.events_review_undone') is not null as indice_listo,
  has_function_privilege('service_role', 'public.calibration_activity(uuid, text, integer)', 'execute') as el_corredor_puede,
  has_function_privilege('anon', 'public.calibration_activity(uuid, text, integer)', 'execute')
    or has_function_privilege('authenticated', 'public.calibration_activity(uuid, text, integer)', 'execute')
    as la_api_puede;
