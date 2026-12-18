-- Panel del instructor, auditoría de pregrado (enero de 2027). Intentos de cuestionario a salvo, resultados por
-- cuestionario, lo que le toca de sus ventas y mover una clase a otra unidad.
--
-- Por qué
--   1. Privacidad. La regla por fila de quiz_attempts (20261217000001_course_quizzes.sql) dejaba al instructor leer por
--      la API cada intento de los cuestionarios de sus cursos, con el id de la cuenta del alumno y lo que contestó. Su
--      panel nunca lo usó y Mis alumnos evita a propósito ese id (instr_students solo da el alias). Era un hueco, no una
--      función. Ninguna pantalla ni Edge Function leía esos renglones como instructor
--   2. El instructor no tenía dónde ver cómo les va a sus alumnos en sus cuestionarios
--   3. Mis ventas mostraba lo cobrado, no lo que le toca
--   4. Una clase no se podía pasar a otra unidad
--
-- Qué cambia
--   - quiz_attempt_visible ya no deja pasar a quien administra el cuestionario. El alumno sigue leyendo los suyos desde
--     su dispositivo activo y el administrador sigue leyendo todos. Misma firma, así que la regla por fila
--     quiz_attempts_select no se toca. El instructor lee solo sus propios intentos, como cualquier cuenta
--   - instr_quiz_results(curso). Un renglón por cuestionario de los cursos de quien llama, con intentos, alumnos
--     distintos, intentos fuera de tiempo y promedio. Solo agregados. Nunca sale el id ni el alias de un alumno
--   - instr_quiz_result(cuestionario). El porcentaje de acierto de cada pregunta, para ver las más falladas
--   - instr_earnings_by_month(meses). Por mes, lo cobrado, lo devuelto, las comisiones de promotores, la regalía de la
--     plataforma y lo que le toca al instructor. Usa las mismas ayudas que el tablero del administrador
--     (sales_course_rows y sales_royalty_rows de 20270111000001_sales_insights.sql), así las dos pantallas dicen lo mismo.
--     Ningún porcentaje vive aquí. Salen del libro de comisiones y de los términos de la regalía que captura el admin
--   - instr_move_lesson(clase, unidad). Pasa una clase a otra unidad del mismo curso y la deja al final
--
-- Estado calibrando. Con menos de 5 alumnos distintos con un intento dentro de tiempo, un cuestionario no da su promedio ni el
-- acierto por pregunta, solo cuántos intentos lleva. Cada pregunta pide también 5 respuestas calificadas. Con tan pocos
-- datos el número no dice nada y además deja ver cómo le fue a una sola persona. El umbral viaja en la respuesta
-- (min_attempts) para que la pantalla no lo repita
--
-- Qué cuenta en los resultados
--   - Solo intentos de alumnos. Los del equipo (staff) no entran
--   - El promedio y el acierto por pregunta usan los intentos dentro de tiempo. Uno fuera de tiempo vale cero para el
--     alumno aunque haya contestado bien, así que revolverlo hundiría el promedio sin decir nada de la pregunta. Se
--     cuentan aparte (late_attempts)
--   - Una pregunta sin contestar cuenta como fallada. Una abierta no se califica y no lleva porcentaje
--   - Una pregunta que ya se quitó del cuestionario no sale. Un cuestionario en borrador o de una clase eliminada tampoco
--
-- Mover una clase. Sigue la regla de siempre, lo publicado no se cambia de lugar (catalog_protect_published). El
-- instructor mueve lo que nunca se ha publicado (borrador o pendiente de aprobación), que ningún alumno ve, así que
-- nadie gana ni pierde acceso. Una clase publicada o escondida solo la mueve el administrador (hint published_move),
-- porque quien compró la unidad de origen la dejaría de ver y quien compró la de destino la recibiría. Queda en la
-- bitácora cuando un administrador mueve la clase de otro (instr_audit). Ordenar con más de una posición por clic no
-- necesita nada nuevo, instr_reorder ya recibe el orden completo
--
-- Los intentos no se tocan. quiz_attempts sigue siendo solo de agregar y aquí solo se lee
--
-- Idempotente. Solo funciones y permisos, sin tablas, sin datos y sin borrar nada. Va después de
-- 20270118000003_admin_people_and_lesson_delete.sql (can_manage_lesson con el estado archived) y de
-- 20270111000001_sales_insights.sql. Si la página se publica antes de aplicarla, Resultados avisa que todavía no está
-- disponible, Mis ventas muestra lo cobrado como antes y mover una clase avisa lo mismo. Nada se rompe

-- ===================================================================== 1. Quién lee un intento
-- Lo que usa la regla por fila de quiz_attempts. El alumno lee los suyos desde su dispositivo activo y el admin todos.
-- El segundo argumento se conserva para no cambiar la firma que la regla ya usa
create or replace function public.quiz_attempt_visible(p_user uuid, p_quiz uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(p_user = auth.uid() and public.is_active_device(), false)
    or public.is_admin()
$$;

-- ===================================================================== 2. Resultados por cuestionario
-- Devuelve jsonb con min_attempts y quizzes. Cada cuestionario trae id, título, estado, alcance (lesson, block o
-- subject), el curso, la unidad y la clase a las que pertenece, número de preguntas, attempts (intentos de alumnos),
-- students (alumnos distintos), late_attempts, calibrating y average (null mientras calibra). Sin p_subject son los
-- cursos a nombre de quien llama. Con p_subject, ese curso si lo administra. Uno ajeno contesta como no encontrado.
-- Salen en el orden del curso. Los de cada clase, después el de su unidad y al final los de todo el curso
create or replace function public.instr_quiz_results(p_subject uuid default null) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_min constant integer := 5;
  v_items jsonb;
begin
  perform public.instr_gate();
  if p_subject is not null and not public.can_manage_subject(p_subject) then
    perform public.instr_deny();
  end if;
  with mine as (
    select s.id, s.title, s.position
    from public.subjects s
    where (p_subject is not null and s.id = p_subject) or (p_subject is null and s.instructor_id = auth.uid())
  ), owned as (
    select z.id, z.title, z.status, z.question_count, z.position,
      case when z.lesson_id is not null then 'lesson' when z.block_id is not null then 'block' else 'subject' end as scope,
      m.id as subject_id, m.title as subject_title, m.position as subject_position,
      b.title as block_title, coalesce(b.position, -1) as block_position,
      l.title as lesson_title, coalesce(l.position, -1) as lesson_position
    from public.quizzes z
    left join public.lessons l on l.id = z.lesson_id
    left join public.blocks b on b.id = coalesce(z.block_id, l.block_id)
    join mine m on m.id = coalesce(z.subject_id, b.subject_id)
    where z.status <> 'draft' and (z.lesson_id is null or l.status <> 'archived')
  ), stats as (
    select a.quiz_id, count(*) as attempts, count(distinct a.user_id) as students,
      count(*) filter (where a.late) as late_attempts,
      count(*) filter (where not a.late) as counted,
      count(distinct a.user_id) filter (where not a.late) as counted_students,
      round(avg(a.score) filter (where not a.late), 1) as average
    from public.quiz_attempts a
    where not a.staff and a.quiz_id in (select o.id from owned o)
    group by a.quiz_id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', o.id, 'title', o.title, 'status', o.status, 'scope', o.scope, 'question_count', o.question_count,
      'subject_id', o.subject_id, 'subject_title', o.subject_title,
      'block_title', o.block_title, 'lesson_title', o.lesson_title,
      'attempts', coalesce(s.attempts, 0), 'students', coalesce(s.students, 0),
      'late_attempts', coalesce(s.late_attempts, 0),
      'calibrating', coalesce(s.counted_students, 0) < v_min,
      'average', case when coalesce(s.counted_students, 0) >= v_min then s.average end)
    order by o.subject_position, o.subject_title, o.subject_id, (o.scope = 'subject'), o.block_position,
      (o.scope = 'block'), o.lesson_position, o.position, o.title, o.id), '[]'::jsonb)
    into v_items
    from owned o left join stats s on s.quiz_id = o.id;
  return jsonb_build_object('min_attempts', v_min, 'quizzes', v_items);
end;
$$;

-- Devuelve jsonb con min_attempts, attempts (intentos de alumnos dentro de tiempo), calibrating y questions. Mientras
-- calibra, questions viene vacío. Cada pregunta trae id, posición, tipo, enunciado, open (abierta, no se califica),
-- graded_count (respuestas calificadas), correct_count, unanswered_count y correct_pct, que es null en una abierta o
-- con menos de min_attempts respuestas calificadas. Nunca trae la respuesta correcta ni lo que contestó nadie. Un cuestionario
-- ajeno, de una clase eliminada o que no existe contesta como no encontrado
create or replace function public.instr_quiz_result(p_quiz uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_min constant integer := 5;
  v_counted integer;
  v_students integer;
  v_questions jsonb := '[]'::jsonb;
begin
  perform public.instr_gate();
  if p_quiz is null or not public.can_manage_quiz(p_quiz) then
    perform public.instr_deny();
  end if;
  -- El umbral cuenta alumnos distintos y no intentos, para que cinco intentos de un mismo alumno no enseñen lo suyo
  select count(*)::integer, count(distinct a.user_id)::integer into v_counted, v_students
    from public.quiz_attempts a
    where a.quiz_id = p_quiz and not a.staff and not a.late;
  if v_students >= v_min then
    with marks as (
      select e.value ->> 'question_id' as question_id, e.value ->> 'status' as status
      from public.quiz_attempts a
      cross join lateral jsonb_array_elements(
        case when jsonb_typeof(a.results) = 'array' then a.results else '[]'::jsonb end) as e(value)
      where a.quiz_id = p_quiz and not a.staff and not a.late
    ), per as (
      select m.question_id,
        count(*) filter (where m.status in ('correct', 'incorrect', 'unanswered')) as graded,
        count(*) filter (where m.status = 'correct') as correct,
        count(*) filter (where m.status = 'unanswered') as unanswered
      from marks m
      group by m.question_id
    )
    select coalesce(jsonb_agg(jsonb_build_object(
        'id', k.id, 'position', k.position, 'kind', k.kind, 'prompt', k.prompt,
        'open', (k.kind = 'fill_blank' and (k.correct is null or jsonb_typeof(k.correct) = 'null')),
        'graded_count', coalesce(p.graded, 0), 'correct_count', coalesce(p.correct, 0),
        'unanswered_count', coalesce(p.unanswered, 0),
        'correct_pct', case when coalesce(p.graded, 0) >= v_min then round(100.0 * p.correct / p.graded, 1) end)
      order by k.position, k.created_at, k.id), '[]'::jsonb)
      into v_questions
      from public.quiz_questions k
      left join per p on p.question_id = k.id::text
      where k.quiz_id = p_quiz;
  end if;
  return jsonb_build_object('min_attempts', v_min, 'attempts', v_counted, 'calibrating', v_students < v_min,
    'questions', v_questions);
end;
$$;

-- ===================================================================== 3. Lo que le toca de sus ventas
-- Un renglón por mes con ventas, del más reciente al más viejo, en la hora de la plataforma. orders son los cobros del
-- mes, gross_mxn lo cobrado, refunded_mxn lo devuelto o perdido en un contracargo, commission_mxn las comisiones de
-- promotores, royalty_mxn la regalía de la plataforma y balance_mxn lo que le toca al instructor. Es la misma cuenta
-- de admin_sales_by_instructor, hecha mes por mes. Los cursos son los que hoy están a nombre de quien llama
create or replace function public.instr_earnings_by_month(p_months integer default 12)
returns table (
  month date, orders bigint, gross_mxn numeric, refunded_mxn numeric, commission_mxn numeric, royalty_mxn numeric,
  balance_mxn numeric
)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
declare
  v_tz text := coalesce(public.commission_settings() ->> 'timezone', 'America/Mexico_City');
  v_n integer := greatest(1, least(coalesce(p_months, 12), 36));
  v_last timestamp;
begin
  perform public.instr_gate();
  v_last := date_trunc('month', now() at time zone v_tz);
  return query
    with periods as (
      select g::date as period, g at time zone v_tz as start_at, (g + interval '1 month') at time zone v_tz as end_at
      from generate_series(v_last - make_interval(months => v_n - 1), v_last, interval '1 month') as g
    ), sold as (
      select p.period, count(*) as n, sum(x.gross_mxn) as gross, sum(x.gross_mxn - x.net_mxn) as refunded,
        sum(x.commission_mxn) as commission, sum(x.net_mxn - x.commission_mxn) as base
      from periods p
      cross join lateral public.sales_course_rows(p.start_at, p.end_at) x
      where x.instructor_id = auth.uid()
      group by p.period
    ), royalty as (
      select p.period, round(sum(r.base_mxn * (e.value ->> 'pct')::numeric / 100), 2) as amount
      from periods p
      cross join lateral public.sales_royalty_rows(p.start_at, p.end_at) r
      cross join lateral jsonb_array_elements(r.shares) as e(value)
      where r.instructor_id = auth.uid()
      group by p.period
    )
    select s.period, s.n, s.gross::numeric(14, 2), s.refunded::numeric(14, 2), s.commission::numeric(14, 2),
      coalesce(y.amount, 0)::numeric(14, 2), (s.base - coalesce(y.amount, 0))::numeric(14, 2)
    from sold s
    left join royalty y on y.period = s.period
    order by s.period desc;
end;
$$;

-- ===================================================================== 4. Mover una clase a otra unidad
-- La clase queda al final de la unidad de destino. Solo entre unidades del mismo curso. Sus archivos, su video, sus
-- cuestionarios y su producto van con ella, porque cuelgan de la clase y no de la unidad
create or replace function public.instr_move_lesson(p_lesson uuid, p_block uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_from uuid;
  v_status text;
  v_subject uuid;
  v_target_subject uuid;
begin
  perform public.instr_gate();
  if p_lesson is null or p_block is null then
    perform public.instr_fail('Datos no válidos', 'invalid');
  end if;
  if not public.can_manage_lesson(p_lesson) or not public.can_manage_block(p_block) then
    perform public.instr_deny();
  end if;
  select l.block_id, b.subject_id into v_from, v_subject
    from public.lessons l join public.blocks b on b.id = l.block_id
    where l.id = p_lesson;
  select b.subject_id into v_target_subject from public.blocks b where b.id = p_block;
  if v_from is null or v_target_subject is null then
    perform public.instr_deny();
  end if;
  if v_from = p_block then
    perform public.instr_fail('La clase ya está en esa unidad', 'same_block');
  end if;
  if v_subject <> v_target_subject then
    perform public.instr_fail('Una clase solo se mueve entre unidades del mismo curso', 'other_subject');
  end if;
  -- Las dos unidades se apartan siempre en el mismo orden, para que dos movimientos cruzados no se traben
  perform 1 from public.blocks b where b.id in (v_from, p_block) order by b.id for update;
  select l.status into v_status from public.lessons l where l.id = p_lesson and l.block_id = v_from for update;
  if v_status is null then
    perform public.instr_deny();
  end if;
  if v_status not in ('draft', 'pending') and not public.is_admin() then
    perform public.instr_fail('Una clase publicada no se cambia de unidad. Pídele al administrador que la mueva',
      'published_move');
  end if;
  perform public.instr_audit(auth.uid(), 'move_lesson', 'lesson', p_lesson);
  update public.lessons l
    set block_id = p_block,
        position = coalesce((select max(x.position) + 1 from public.lessons x where x.block_id = p_block), 0)
    where l.id = p_lesson;
end;
$$;

-- ===================================================================== Permisos de las funciones
-- La de la regla por fila la ejecuta la sesión, porque la regla corre con sus permisos. Solo contesta sobre quien llama
revoke all on function public.quiz_attempt_visible(uuid, uuid) from public, anon, authenticated, service_role;
grant execute on function public.quiz_attempt_visible(uuid, uuid) to authenticated;
-- Las del panel, solo con sesión. Cada una pide por dentro rol de instructor o admin y dispositivo activo
revoke all on function public.instr_quiz_results(uuid) from public, anon, authenticated, service_role;
grant execute on function public.instr_quiz_results(uuid) to authenticated;
revoke all on function public.instr_quiz_result(uuid) from public, anon, authenticated, service_role;
grant execute on function public.instr_quiz_result(uuid) to authenticated;
revoke all on function public.instr_earnings_by_month(integer) from public, anon, authenticated, service_role;
grant execute on function public.instr_earnings_by_month(integer) to authenticated;
revoke all on function public.instr_move_lesson(uuid, uuid) from public, anon, authenticated, service_role;
grant execute on function public.instr_move_lesson(uuid, uuid) to authenticated;

-- Comprobación. Debe dar true, false, true y true
select
  to_regprocedure('public.instr_quiz_results(uuid)') is not null
    and to_regprocedure('public.instr_quiz_result(uuid)') is not null
    and to_regprocedure('public.instr_earnings_by_month(integer)') is not null
    and to_regprocedure('public.instr_move_lesson(uuid, uuid)') is not null as panel_del_instructor_creado,
  has_function_privilege('anon', 'public.instr_quiz_results(uuid)', 'execute')
    or has_function_privilege('anon', 'public.instr_quiz_result(uuid)', 'execute')
    or has_function_privilege('anon', 'public.instr_earnings_by_month(integer)', 'execute')
    or has_function_privilege('anon', 'public.instr_move_lesson(uuid, uuid)', 'execute') as anonimo_usa_el_panel,
  has_function_privilege('authenticated', 'public.instr_quiz_results(uuid)', 'execute')
    and has_function_privilege('authenticated', 'public.instr_quiz_result(uuid)', 'execute')
    and has_function_privilege('authenticated', 'public.instr_earnings_by_month(integer)', 'execute')
    and has_function_privilege('authenticated', 'public.instr_move_lesson(uuid, uuid)', 'execute') as sesion_usa_el_panel,
  position('can_manage_quiz' in pg_get_functiondef('public.quiz_attempt_visible(uuid, uuid)'::regprocedure)) = 0
    as intentos_sin_instructor;
