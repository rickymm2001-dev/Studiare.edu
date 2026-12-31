-- Actividad por semana de los cursos del instructor, para la gráfica de su Resumen
--
-- Qué agrega
--   - instr_weekly_activity(p_subject, p_weeks). Cuántos alumnos distintos estudiaron y cuántas compras hubo en cada
--     semana, en los cursos de quien llama. Solo lee, y solo entrega conteos. Nunca sale el id, el alias, el nombre ni el
--     correo de un alumno, ni montos, ni qué clase o cuestionario abrió
--   - Dos índices, lesson_playback_log_lesson_time y lesson_file_log_lesson_time, porque las dos bitácoras solo crecen y
--     hasta hoy se buscaban por alumno o por fecha, no por clase
--
-- Qué cuenta como alumno activo de la semana. Abrió un video de una clase (lesson_playback_log), bajó un archivo de una
-- clase (lesson_file_log) o le quedó enviado un cuestionario de la clase, de la unidad o del curso (quiz_attempts). El
-- mismo alumno cuenta una vez por semana aunque haga las tres cosas o entre a varios cursos. Lo del equipo (staff) no
-- cuenta. No cuentan el repaso ni los apuntes, porque no son de un curso, ni la marca de clase vista
-- (lesson_seen_marks), porque el alumno la pone y la quita y movería semanas que ya pasaron. La pantalla debe decir qué
-- se cuenta
--
-- Qué cuenta como compra. Lo mismo que instr_sales, las órdenes pagadas con dinero del curso, de una unidad o de una clase.
-- Una compra devuelta, en contracargo o pagada solo con créditos no cuenta. Es un conteo para la gráfica. Ninguna regla de
-- dinero cambia y lo que le toca al instructor sigue saliendo de instr_royalty_by_month
--
-- Estado calibrando. Con menos de 5 alumnos activos distintos en todo el periodo pedido, calibrating va en true y active va
-- en null en cada semana, para que la gráfica no enseñe qué días estudia una sola persona. Es el mismo umbral de
-- instr_quiz_results y viaja en la respuesta (min_students) para que la pantalla no lo repita. Las compras sí salen,
-- porque el instructor ya las ve una por una en Ventas
--
-- Las semanas van de lunes a domingo en la hora de la Ciudad de México, de la más vieja a la más reciente y sin huecos. Una
-- semana sin nada sale en 0. La última es la semana en curso, que todavía no termina
--
-- Mismos candados que el resto del panel (instr_gate, can_manage_subject e instr_deny). Sin p_subject son los cursos a
-- nombre de quien llama. Con p_subject, ese curso si lo administra. El admin puede pedir cualquiera. Uno ajeno contesta igual
-- que uno que no existe
--
-- Idempotente y solo agrega. Una función y dos índices, sin tablas, sin datos y sin tocar nada de lo que ya hay. Las
-- bitácoras y los intentos solo se leen. Va después de 20270205000001_student_dates.sql y no depende de las demás
-- 20270215. Si la página se publica antes de aplicarla, la tarjeta de la gráfica no se muestra. Nada se rompe
--
-- Para deshacer
--   drop function if exists public.instr_weekly_activity(uuid, integer);
--   drop index if exists public.lesson_playback_log_lesson_time;
--   drop index if exists public.lesson_file_log_lesson_time;

-- ===================================================================== Índices
create index if not exists lesson_playback_log_lesson_time on public.lesson_playback_log (lesson_id, delivered_at);
create index if not exists lesson_file_log_lesson_time on public.lesson_file_log (lesson_id, delivered_at);

-- ===================================================================== Actividad por semana
-- Devuelve jsonb con min_students, calibrating y weeks. Cada semana trae week_start (el lunes, AAAA-MM-DD), active
-- (alumnos distintos, null mientras calibra) y orders (compras). p_weeks va de 1 a 53 contando la semana en curso. Fuera de
-- ese rango se ajusta al límite, y null son 14
create or replace function public.instr_weekly_activity(p_subject uuid default null, p_weeks integer default 14)
returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_min constant integer := 5;
  v_tz constant text := 'America/Mexico_City';
  v_count integer := greatest(1, least(coalesce(p_weeks, 14), 53));
  v_first date;
  v_from timestamptz;
  v_result jsonb;
begin
  perform public.instr_gate();
  -- instr_gate pregunta con «not» y deja pasar el null, igual que en instr_student_dates. Aquí se cierra
  if public.is_active_device() is not true then
    raise exception 'Este dispositivo no es el activo de la cuenta' using errcode = '42501';
  end if;
  if p_subject is not null and not public.can_manage_subject(p_subject) then
    perform public.instr_deny();
  end if;

  -- El lunes de la primera semana y el instante en que empezó. date_trunc de week siempre da lunes
  v_first := date_trunc('week', now() at time zone v_tz)::date - 7 * (v_count - 1);
  v_from := v_first::timestamp at time zone v_tz;

  with mine as (
    select s.id
    from public.subjects s
    where (p_subject is not null and s.id = p_subject) or (p_subject is null and s.instructor_id = auth.uid())
  ), my_lessons as (
    select l.id
    from public.lessons l
    join public.blocks b on b.id = l.block_id
    join mine m on m.id = b.subject_id
  ), my_quizzes as (
    select z.id
    from public.quizzes z
    left join public.lessons l on l.id = z.lesson_id
    left join public.blocks b on b.id = coalesce(z.block_id, l.block_id)
    join mine m on m.id = coalesce(z.subject_id, b.subject_id)
  ), seen as (
    -- union y no union all. Deja un renglón por alumno y semana aunque haya hecho varias cosas
    select date_trunc('week', p.delivered_at at time zone v_tz)::date as week_start, p.user_id
    from public.lesson_playback_log p
    join my_lessons ml on ml.id = p.lesson_id
    where not p.staff and p.delivered_at >= v_from
    union
    select date_trunc('week', f.delivered_at at time zone v_tz)::date, f.user_id
    from public.lesson_file_log f
    join my_lessons ml on ml.id = f.lesson_id
    where not f.staff and f.delivered_at >= v_from
    union
    select date_trunc('week', a.submitted_at at time zone v_tz)::date, a.user_id
    from public.quiz_attempts a
    join my_quizzes mq on mq.id = a.quiz_id
    where not a.staff and a.submitted_at >= v_from
  ), active_by_week as (
    select e.week_start, count(*) as total from seen e group by e.week_start
  ), sold_by_week as (
    -- Las mismas órdenes que cuenta instr_sales
    select date_trunc('week', o.paid_at at time zone v_tz)::date as week_start, count(*) as total
    from public.orders o
    join public.products p on p.id = o.product_id
    left join public.lessons l on l.id = p.lesson_id
    left join public.blocks b on b.id = coalesce(p.block_id, l.block_id)
    join mine m on m.id = coalesce(p.subject_id, b.subject_id)
    where o.status = 'paid' and o.charged_mxn > 0 and o.paid_at >= v_from
    group by 1
  ), reach as (
    select count(distinct e.user_id) < v_min as calibrating from seen e
  )
  select jsonb_build_object(
      'min_students', v_min,
      'calibrating', r.calibrating,
      'weeks', (
        select jsonb_agg(jsonb_build_object(
            'week_start', w.week_start,
            'active', case when not r.calibrating then coalesce(av.total, 0) end,
            'orders', coalesce(sv.total, 0))
          order by w.week_start)
        from (select v_first + 7 * n as week_start from generate_series(0, v_count - 1) as g(n)) w
        left join active_by_week av on av.week_start = w.week_start
        left join sold_by_week sv on sv.week_start = w.week_start))
    into v_result
    from reach r;
  return v_result;
end;
$$;

-- ===================================================================== Permisos de la función
-- Solo con sesión, y por dentro pide ser instructor o admin
revoke all on function public.instr_weekly_activity(uuid, integer) from public, anon, authenticated, service_role;
grant execute on function public.instr_weekly_activity(uuid, integer) to authenticated;

-- Comprobación. Debe dar true, false, true y true
select
  to_regprocedure('public.instr_weekly_activity(uuid, integer)') is not null as actividad_creada,
  has_function_privilege('anon', 'public.instr_weekly_activity(uuid, integer)', 'execute')
    or has_function_privilege('service_role', 'public.instr_weekly_activity(uuid, integer)', 'execute')
    as la_usa_quien_no_debe,
  has_function_privilege('authenticated', 'public.instr_weekly_activity(uuid, integer)', 'execute')
    as con_sesion_funciona,
  to_regclass('public.lesson_playback_log_lesson_time') is not null
    and to_regclass('public.lesson_file_log_lesson_time') is not null as indices_creados;
