-- Alerta por consumo raro (pedido de Ricardo del 17 de diciembre de 2026). Avisa al administrador cuando una cuenta pide
-- el video de casi todo un curso de corrido, que es la huella típica de alguien que lo está grabando.
--
-- Solo avisa. No suspende, no bloquea, no quita accesos y no toca al alumno. El administrador decide qué hacer
--
-- Qué agrega
--   - El ajuste playback_binge_policy en platform_settings, con los umbrales. No pisa un valor que el administrador ya
--     cambió
--   - playback_binge_rules(). Lee ese ajuste, con valores de respaldo si falta o no se entiende. Ayuda interna
--   - detect_playback_binges(). La detección. Lee lesson_playback_log, la bitácora de entregas de video concedidas, y
--     deja un aviso playback_binge en admin_alerts con raise_admin_alert. Devuelve cuántos avisos dejó. Interna
--   - El índice lesson_playback_log_delivered_at, porque la detección lee la bitácora por fecha y la bitácora solo crece
--   - El trabajo consumo-raro de pg_cron, a los minutos 7 y 37 de cada hora, solo donde hay pg_cron
--
-- La regla
--   En las últimas windowHours horas (24), una cuenta que no es del equipo pidió el video de
--     a. ratioPercent por ciento (60) o más de las clases de un mismo curso, si el curso tiene al menos
--        minCourseLessons clases (8), o
--     b. absoluteLessons clases distintas (25) o más de un mismo curso, tenga las que tenga
--   Las clases del curso son las que un alumno con acceso puede reproducir hoy. Clase, unidad y curso publicados o
--   escondidos (la misma regla de has_access) y con video. Una clase sin video no cuenta, porque nadie puede pedirla y
--   solo bajaría la proporción. Lo que se cuenta son clases distintas, no partes ni repeticiones
--
-- Quién no dispara
--   - Las entregas marcadas staff en la bitácora. Las pidió quien administraba esa clase en ese momento
--   - Quien hoy es administrador o dueño, y quien hoy es el instructor de ese curso, aunque sus entregas viejas no
--     lleven la marca
--   - Una cuenta que ya no existe. La bitácora no tiene llave foránea y conserva sus renglones
--
-- Sin duplicar
--   Una cuenta no genera otro aviso del mismo curso mientras tenga uno abierto, ni en los cooldownDays días (7) que
--   siguen a uno ya atendido, ni con las mismas entregas que ya dieron un aviso (uno creado dentro de la ventana).
--   Otro curso de la misma cuenta sí da su propio aviso. Dos corridas a la vez no se cruzan, la segunda no hace nada
--
-- El aviso
--   kind playback_binge. admin_alerts.kind no tiene lista cerrada, solo una forma (minúsculas, números y guion bajo), así
--   que no hay ninguna regla que ampliar. detail lleva solo ids y números
--     subject_id, lessons_seen, lessons_total, window_hours y rule (ratio o absolute)
--   Nunca correo ni nombre. El panel pone el título del curso con la lista de cursos que ya lee
--
-- Cómo se ajusta, sin otra migración. Desde el editor SQL, con los campos que se quieran cambiar
--   update public.platform_settings
--     set value = value || '{"ratioPercent": 70, "absoluteLessons": 30}'::jsonb, updated_at = now()
--     where key = 'playback_binge_policy';
--   enabled en false apaga la detección sin quitar el trabajo programado. Un valor fuera de rango o que no es un número
--   entero se ignora y queda el de respaldo (windowHours de 1 a 168, minCourseLessons de 1 a 500, ratioPercent de 1 a
--   100, absoluteLessons de 1 a 5000 y cooldownDays de 1 a 90)
--
-- Lo que hay que saber
--   - platform_settings se lee sin sesión, como todas sus claves, igual que device_policy. Los umbrales no son un secreto
--     fuerte. La página nunca pide esta clave
--   - Cuenta videos pedidos, no minutos vistos. Abrir muchas clases sin verlas también cuenta
--   - Es por curso. Quien reparte sus clases entre varios cursos sin pasar el umbral en ninguno no dispara
--
-- Qué no cambia
--   lesson_playback_grant, record_lesson_progress y todo el camino del video. Esta migración solo lee la bitácora. No
--   edita migraciones anteriores ni redefine ninguna función que ya existía
--
-- Es idempotente. Se puede correr otra vez sin daño. Va después de 20261212000001_lesson_video_progress.sql (la
-- bitácora) y de 20261201000001_access_devices.sql (los avisos)
--
-- Para deshacerla. Quitar el trabajo con cron.unschedule('consumo-raro'). Las dos funciones, el índice y el ajuste se
-- pueden quedar sin efecto alguno. Los avisos ya escritos no se borran, se atienden

-- ===================================================================== Umbrales
insert into public.platform_settings (key, value)
  values ('playback_binge_policy',
    '{"enabled":true,"windowHours":24,"minCourseLessons":8,"ratioPercent":60,"absoluteLessons":25,"cooldownDays":7}')
  on conflict (key) do nothing;

-- Los umbrales vigentes. Un campo que falta, que no es un entero o que se sale de su rango deja el valor de respaldo, así
-- un ajuste mal escrito nunca apaga la detección ni la vuelve ruidosa. Ayuda interna
create or replace function public.playback_binge_rules(
  out enabled boolean, out window_hours int, out min_course_lessons int, out ratio_percent int,
  out absolute_lessons int, out cooldown_days int
) language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  cfg jsonb;
  raw numeric;
begin
  -- Valores de respaldo si platform_settings no tiene playback_binge_policy o no se entiende
  enabled := true;
  window_hours := 24;
  min_course_lessons := 8;
  ratio_percent := 60;
  absolute_lessons := 25;
  cooldown_days := 7;
  select value into cfg from public.platform_settings where key = 'playback_binge_policy';
  if cfg is null or jsonb_typeof(cfg) <> 'object' then
    return;
  end if;
  if jsonb_typeof(cfg -> 'enabled') = 'boolean' then
    enabled := (cfg ->> 'enabled')::boolean;
  end if;
  if jsonb_typeof(cfg -> 'windowHours') = 'number' then
    raw := (cfg ->> 'windowHours')::numeric;
    if raw = trunc(raw) and raw between 1 and 168 then window_hours := raw::int; end if;
  end if;
  if jsonb_typeof(cfg -> 'minCourseLessons') = 'number' then
    raw := (cfg ->> 'minCourseLessons')::numeric;
    if raw = trunc(raw) and raw between 1 and 500 then min_course_lessons := raw::int; end if;
  end if;
  if jsonb_typeof(cfg -> 'ratioPercent') = 'number' then
    raw := (cfg ->> 'ratioPercent')::numeric;
    if raw = trunc(raw) and raw between 1 and 100 then ratio_percent := raw::int; end if;
  end if;
  if jsonb_typeof(cfg -> 'absoluteLessons') = 'number' then
    raw := (cfg ->> 'absoluteLessons')::numeric;
    if raw = trunc(raw) and raw between 1 and 5000 then absolute_lessons := raw::int; end if;
  end if;
  if jsonb_typeof(cfg -> 'cooldownDays') = 'number' then
    raw := (cfg ->> 'cooldownDays')::numeric;
    if raw = trunc(raw) and raw between 1 and 90 then cooldown_days := raw::int; end if;
  end if;
end;
$$;

-- ===================================================================== Índice
-- La detección lee las entregas de las últimas horas. La bitácora solo tenía índice por cuenta y clase
create index if not exists lesson_playback_log_delivered_at on public.lesson_playback_log (delivered_at);

-- ===================================================================== La detección
-- Deja un aviso playback_binge por cada cuenta y curso que pasa la regla y no tiene ya su aviso. Devuelve cuántos dejó.
-- Solo lee la bitácora de entregas y el catálogo, y solo escribe en admin_alerts, por raise_admin_alert. El 0 del final
-- apaga el filtro por horas de esa función, porque aquí el filtro es por cuenta Y curso y va en la consulta.
-- La corre Cron como dueño de la base. Nadie la ejecuta por la API
create or replace function public.detect_playback_binges() returns integer
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_enabled boolean;
  v_window int;
  v_min_lessons int;
  v_ratio int;
  v_absolute int;
  v_cooldown int;
  v_since timestamptz;
  v_raised integer := 0;
  r record;
begin
  select p.enabled, p.window_hours, p.min_course_lessons, p.ratio_percent, p.absolute_lessons, p.cooldown_days
    into v_enabled, v_window, v_min_lessons, v_ratio, v_absolute, v_cooldown
    from public.playback_binge_rules() as p;
  if not v_enabled then
    return 0;
  end if;
  -- Una corrida a la vez. Si otra sigue en curso, esta no hace nada y la siguiente decide
  if not pg_try_advisory_xact_lock(hashtextextended('playback-binge-scan', 0)) then
    return 0;
  end if;
  v_since := now() - make_interval(hours => v_window);

  for r in
    with playable as (
      -- Las clases que un alumno con acceso puede reproducir hoy, con su curso y el instructor de ese curso
      select ls.id as lesson_id, b.subject_id, s.instructor_id
      from public.lessons ls
      join public.blocks b on b.id = ls.block_id
      join public.subjects s on s.id = b.subject_id
      where ls.status in ('published', 'hidden') and b.status in ('published', 'hidden')
        and s.status in ('published', 'hidden')
        and exists (
          select 1 from public.lesson_assets a
          where a.lesson_id = ls.id and a.kind = 'video'
            and (a.bunny_video_id is not null or a.youtube_id is not null))
    ),
    course as (
      select p.subject_id, count(*)::int as lessons_total
      from playable p
      group by p.subject_id
    ),
    seen as (
      -- Clases distintas de cada curso que cada cuenta pidió en la ventana. Sin las entregas del equipo
      select l.user_id, p.subject_id, count(distinct l.lesson_id)::int as lessons_seen
      from public.lesson_playback_log l
      join playable p on p.lesson_id = l.lesson_id
      where l.delivered_at > v_since
        and not l.staff
        and p.instructor_id is distinct from l.user_id
      group by l.user_id, p.subject_id
    )
    select sn.user_id, sn.subject_id, sn.lessons_seen, c.lessons_total,
      case
        when c.lessons_total >= v_min_lessons and sn.lessons_seen * 100 >= v_ratio * c.lessons_total then 'ratio'
        else 'absolute'
      end as rule
    from seen sn
    join course c on c.subject_id = sn.subject_id
    where (
        sn.lessons_seen >= v_absolute
        or (c.lessons_total >= v_min_lessons and sn.lessons_seen * 100 >= v_ratio * c.lessons_total)
      )
      and exists (select 1 from auth.users u where u.id = sn.user_id)
      and not exists (
        select 1 from public.user_roles ur
        where ur.user_id = sn.user_id and ur.role::text in ('admin', 'owner'))
      and not exists (
        select 1 from public.admin_alerts a
        where a.user_id = sn.user_id and a.kind = 'playback_binge'
          and a.detail ->> 'subject_id' = sn.subject_id::text
          and (
            a.resolved_at is null
            or a.resolved_at > now() - make_interval(days => v_cooldown)
            or a.created_at > v_since
          ))
    order by sn.user_id, sn.subject_id
  loop
    if public.raise_admin_alert('playback_binge', r.user_id, jsonb_build_object(
        'subject_id', r.subject_id,
        'lessons_seen', r.lessons_seen,
        'lessons_total', r.lessons_total,
        'window_hours', v_window,
        'rule', r.rule), 0) then
      v_raised := v_raised + 1;
    end if;
  end loop;
  return v_raised;
end;
$$;

-- ===================================================================== Permisos de las funciones
-- Internas. La detección la corre Cron como dueño de la base y los umbrales los lee solo ella
revoke all on function public.playback_binge_rules() from public, anon, authenticated, service_role;
revoke all on function public.detect_playback_binges() from public, anon, authenticated, service_role;

-- ===================================================================== Cada media hora
-- Solo donde hay pg_cron. El mismo nombre reemplaza el trabajo, así correr esto otra vez no lo duplica. No necesita Vault ni
-- pg_net, porque no llama a nadie. En el Postgres de las pruebas no hace nada (playback_binge_alert_test.sql). Los minutos
-- 7 y 37 son para no caer junto con compras-vencidas, que corre cada 15
do $$
begin
  if to_regnamespace('cron') is null and not exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    raise notice 'Sin pg_cron. La alerta por consumo raro se programa en el proyecto real';
    return;
  end if;
  if to_regnamespace('cron') is null then
    execute 'create extension if not exists pg_cron with schema pg_catalog';
  end if;
  execute $sql$
    select cron.schedule('consumo-raro', '7,37 * * * *', $job$select public.detect_playback_binges();$job$)
  $sql$;
end $$;

-- Comprobación. Debe dar true, false, true y true
select
  to_regprocedure('public.detect_playback_binges()') is not null as deteccion_creada,
  has_function_privilege('anon', 'public.detect_playback_binges()', 'execute')
    or has_function_privilege('authenticated', 'public.detect_playback_binges()', 'execute')
    or has_function_privilege('service_role', 'public.detect_playback_binges()', 'execute') as la_api_detecta,
  exists (select 1 from public.platform_settings where key = 'playback_binge_policy') as umbrales_sembrados,
  to_regclass('public.lesson_playback_log_delivered_at') is not null as indice_por_fecha;
