-- Historial de cuestionarios del alumno (auditoría de pregrado, enero de 2027).
--
-- Por qué. El servidor ya guarda cada intento en quiz_attempts (20261217000001_course_quizzes.sql), pero el alumno solo
-- veía su último resultado, guardado en su navegador. Además, abrir la pantalla de un cuestionario con tiempo llamaba a
-- quiz_for_attempt, que abre el inicio del intento, así que el reloj arrancaba sin que el alumno diera «Empezar». Faltaba
-- una lectura que no escribiera nada
--
-- Qué agrega. Dos funciones de lectura, sin tablas, sin datos y sin tocar ninguna función anterior
--   - quiz_overview(cuestionario, clase). Lo que pinta la pantalla de inicio de un cuestionario. Título, número de
--     preguntas, tiempo límite, el curso al que pertenece, el inicio abierto si lo hay (con los segundos que le quedan)
--     y los intentos de quien llama, el más reciente primero. No abre ningún inicio ni escribe nada, por eso es stable.
--     Pide lo mismo que quiz_for_attempt (sesión, dispositivo activo y acceso vigente o administrar el cuestionario)
--   - my_quiz_grades(curso). «Mis calificaciones» de un curso (un bloque). Los cuestionarios de sus clases, los del
--     curso y los de su materia que quien llama puede abrir o ya contestó, con cuántos intentos lleva, su mejor y su
--     último resultado y los intentos recientes
--
-- Regla de oro. Ninguna de las dos devuelve la respuesta correcta, la explicación, lo que el alumno contestó ni si
-- cada pregunta salió bien. Solo fecha, calificación y conteos. Así el historial no revela respuestas, tampoco las de
-- un cuestionario que el alumno ya no puede abrir (de ese solo salen su título y sus calificaciones, con can_open
-- falso). Cada quien ve solo sus intentos, también el equipo. Lo de los demás sigue en el panel del instructor
--
-- Los intentos no se tocan. quiz_attempts y quiz_attempt_starts siguen siendo solo de agregar, y aquí solo se leen.
-- Un inicio vencido que nunca se envió se anota como intento fuera de tiempo la siguiente vez que se abre el
-- cuestionario (quiz_for_attempt), así que hasta entonces no sale en el historial
--
-- Idempotente y solo aditiva. Se puede correr otra vez sin daño. Va después de 20270110000001_course_approval.sql, que
-- trae la versión vigente de quiz_user_can_take. Si la página se publica antes de aplicarla, la pantalla de inicio lee
-- la vitrina de quizzes y sus intentos con las reglas por fila que ya existen, y «Mis calificaciones» avisa que
-- todavía no está disponible

-- ===================================================================== Pantalla de inicio
-- Devuelve jsonb. Con ok falso trae solo reason (device o no_access, y no_access sirve igual para un cuestionario que
-- no existe o está en borrador, para no dejar adivinar ids). Con ok verdadero trae quiz (id, título, tiempo y número de
-- preguntas), course (id y título del curso, o null), open (attempt_id y seconds_left del inicio abierto y vigente, o
-- null), attempt_count, best_score y attempts (hasta 30, el más reciente primero). p_lesson es la clase desde la que
-- se abrió y solo sirve para saber a qué curso volver en un cuestionario de toda la materia
create or replace function public.quiz_overview(p_quiz uuid, p_lesson uuid default null) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  uid uuid := auth.uid();
  q public.quizzes%rowtype;
  v_staff boolean;
  v_block uuid;
  v_course jsonb;
  v_open jsonb;
  v_attempts jsonb;
  v_count integer;
  v_best numeric;
begin
  if uid is null then
    raise exception 'Se necesita una sesión para ver un cuestionario' using errcode = '42501';
  end if;
  if p_quiz is null then
    return jsonb_build_object('ok', false, 'reason', 'no_access');
  end if;
  if not public.is_active_device() then
    return jsonb_build_object('ok', false, 'reason', 'device');
  end if;
  select * into q from public.quizzes z where z.id = p_quiz;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'no_access');
  end if;
  v_staff := public.can_manage_quiz(p_quiz);
  if not (v_staff or public.quiz_user_can_take(uid, p_quiz)) then
    return jsonb_build_object('ok', false, 'reason', 'no_access');
  end if;

  -- El curso (bloque) del cuestionario. De clase, el de su clase. De curso, él mismo. De materia no hay uno solo, así
  -- que vale el de la clase desde la que se abrió, si es de esa materia
  if q.lesson_id is not null then
    select l.block_id into v_block from public.lessons l where l.id = q.lesson_id;
  elsif q.block_id is not null then
    v_block := q.block_id;
  elsif p_lesson is not null then
    select b.id into v_block
      from public.lessons l join public.blocks b on b.id = l.block_id
      where l.id = p_lesson and b.subject_id = q.subject_id;
  end if;
  if v_block is not null then
    select jsonb_build_object('id', b.id, 'title', b.title) into v_course
      from public.blocks b
      where b.id = v_block and (v_staff or b.status in ('published', 'hidden'));
  end if;

  -- El inicio abierto y vigente, con la misma regla de quiz_for_attempt (sin envío y dentro del límite con su gracia)
  if q.time_limit_seconds is not null then
    select jsonb_build_object('attempt_id', s.id,
        'seconds_left', greatest(0, q.time_limit_seconds - floor(extract(epoch from (now() - s.started_at)))::integer))
      into v_open
      from public.quiz_attempt_starts s
      where s.quiz_id = p_quiz and s.user_id = uid
        and s.started_at + make_interval(secs => q.time_limit_seconds + 30) > now()
        and not exists (select 1 from public.quiz_attempts a where a.start_id = s.id)
      order by s.started_at desc limit 1;
  end if;

  select count(*)::integer, max(a.score) into v_count, v_best
    from public.quiz_attempts a where a.user_id = uid and a.quiz_id = p_quiz;

  select coalesce(jsonb_agg(jsonb_build_object(
      'id', h.id, 'submitted_at', h.submitted_at, 'score', h.score, 'correct_count', h.correct_count,
      'graded_count', h.graded_count, 'open_count', h.open_count, 'late', h.late)
    order by h.submitted_at desc, h.id), '[]'::jsonb)
    into v_attempts
    from (
      select a.id, a.submitted_at, a.score, a.correct_count, a.graded_count, a.open_count, a.late
      from public.quiz_attempts a
      where a.user_id = uid and a.quiz_id = p_quiz
      order by a.submitted_at desc, a.id
      limit 30
    ) h;

  return jsonb_build_object('ok', true,
    'quiz', jsonb_build_object('id', q.id, 'title', q.title, 'time_limit_seconds', q.time_limit_seconds,
      'question_count', q.question_count),
    'course', v_course, 'open', v_open,
    'attempt_count', v_count, 'best_score', v_best, 'attempts', v_attempts);
end;
$$;

-- ===================================================================== Mis calificaciones de un curso
-- Devuelve jsonb. Con ok falso trae solo reason (device o no_access). Con ok verdadero trae course (id, título y
-- título de la materia) y quizzes. Cada cuestionario trae id, título, alcance (lesson, block o subject), la clase si
-- es de clase, número de preguntas, tiempo, can_open (si hoy lo puede abrir), attempt_count, best_score, last_score,
-- last_at y attempts (hasta 10, el más reciente primero). Sale un cuestionario si quien llama lo puede abrir o si ya
-- lo contestó. Un curso que no está a la vista (borrador, en revisión o archivado) solo sale para quien lo administra
-- o para quien tiene intentos en él, y un curso que no existe contesta no_access
create or replace function public.my_quiz_grades(p_block uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  uid uuid := auth.uid();
  v_subject uuid;
  v_status text;
  v_course jsonb;
  v_items jsonb;
begin
  if uid is null then
    raise exception 'Se necesita una sesión para ver tus calificaciones' using errcode = '42501';
  end if;
  if p_block is null then
    return jsonb_build_object('ok', false, 'reason', 'no_access');
  end if;
  if not public.is_active_device() then
    return jsonb_build_object('ok', false, 'reason', 'device');
  end if;
  select b.subject_id, b.status, jsonb_build_object('id', b.id, 'title', b.title, 'subject_title', s.title)
    into v_subject, v_status, v_course
    from public.blocks b join public.subjects s on s.id = b.subject_id
    where b.id = p_block;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'no_access');
  end if;

  with mine as (
    select a.quiz_id, count(*)::integer as n, max(a.score) as best, max(a.submitted_at) as last_at
    from public.quiz_attempts a where a.user_id = uid group by a.quiz_id
  ), in_course as (
    select z.id, z.title, z.lesson_id, z.question_count, z.time_limit_seconds, z.position,
      l.title as lesson_title, coalesce(l.position, 0) as lesson_position,
      case when z.lesson_id is not null then 'lesson' when z.block_id is not null then 'block' else 'subject' end as scope,
      (public.can_manage_quiz(z.id) or public.quiz_user_can_take(uid, z.id)) as can_open
    from public.quizzes z left join public.lessons l on l.id = z.lesson_id
    where l.block_id = p_block or z.block_id = p_block or z.subject_id = v_subject
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', c.id, 'title', c.title, 'scope', c.scope, 'lesson_id', c.lesson_id, 'lesson_title', c.lesson_title,
      'question_count', c.question_count, 'time_limit_seconds', c.time_limit_seconds, 'can_open', c.can_open,
      'attempt_count', coalesce(m.n, 0), 'best_score', m.best, 'last_at', m.last_at,
      'last_score', (select a.score from public.quiz_attempts a
        where a.user_id = uid and a.quiz_id = c.id order by a.submitted_at desc, a.id limit 1),
      'attempts', (select coalesce(jsonb_agg(jsonb_build_object(
            'id', h.id, 'submitted_at', h.submitted_at, 'score', h.score, 'correct_count', h.correct_count,
            'graded_count', h.graded_count, 'open_count', h.open_count, 'late', h.late)
          order by h.submitted_at desc, h.id), '[]'::jsonb)
        from (
          select a.id, a.submitted_at, a.score, a.correct_count, a.graded_count, a.open_count, a.late
          from public.quiz_attempts a
          where a.user_id = uid and a.quiz_id = c.id
          order by a.submitted_at desc, a.id
          limit 10
        ) h))
    order by case c.scope when 'lesson' then 0 when 'block' then 1 else 2 end,
      c.lesson_position, c.position, c.title, c.id), '[]'::jsonb)
    into v_items
    from in_course c left join mine m on m.quiz_id = c.id
    where c.can_open or m.quiz_id is not null;

  -- Un curso que no está a la vista no se le nombra a quien no tiene nada que ver con él
  if v_status not in ('published', 'hidden') and not public.can_manage_block(p_block)
     and not exists (select 1 from jsonb_array_elements(v_items) e where (e ->> 'attempt_count')::integer > 0) then
    return jsonb_build_object('ok', false, 'reason', 'no_access');
  end if;

  return jsonb_build_object('ok', true, 'course', v_course, 'quizzes', v_items);
end;
$$;

-- ===================================================================== Permisos de las funciones
-- Supabase da execute a todos al crear una función. Aquí se cierra y se abre solo a sesiones. Las dos piden sesión y
-- dispositivo activo por dentro
revoke all on function public.quiz_overview(uuid, uuid) from public, anon, authenticated, service_role;
grant execute on function public.quiz_overview(uuid, uuid) to authenticated;
revoke all on function public.my_quiz_grades(uuid) from public, anon, authenticated, service_role;
grant execute on function public.my_quiz_grades(uuid) to authenticated;

-- Comprobación. Debe dar true, false y true
select
  to_regprocedure('public.quiz_overview(uuid, uuid)') is not null
    and to_regprocedure('public.my_quiz_grades(uuid)') is not null as historial_creado,
  has_function_privilege('anon', 'public.quiz_overview(uuid, uuid)', 'execute')
    or has_function_privilege('anon', 'public.my_quiz_grades(uuid)', 'execute') as anonimo_lee_calificaciones,
  has_function_privilege('authenticated', 'public.quiz_overview(uuid, uuid)', 'execute')
    and has_function_privilege('authenticated', 'public.my_quiz_grades(uuid)', 'execute') as sesion_lee_las_suyas;
