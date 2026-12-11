-- Simulador de parcial cronometrado (docs/SIMULADOR_DE_PARCIAL.md, docs/REPLANTEO_ESTRUCTURA.md paso 4). Sin IA. Usa las
-- preguntas que el instructor ya publicó en los cuestionarios de las clases de un bloque.
--
-- Qué agrega
--   - El ajuste partial_exam en platform_settings. secondsPerQuestion (75 por omisión), maxQuestions (60) y graceSeconds
--     (30, la tolerancia de red al entregar). Se lee con partial_exam_settings, que acota cada valor
--   - partial_exam_attempts. Cada simulador que se arma, con sus preguntas (y la clase de cada una) en el orden en que se
--     mostraron, el tiempo por pregunta, el inicio y el límite. Solo se agrega
--   - partial_exam_results. El resultado de un intento, uno solo por intento (índice único). Lo que contestó y, por
--     pregunta, su clase y si salió bien. Nunca la correcta ni la explicación. Solo se agrega
--   - partial_exam_blocks(). Los bloques que la persona puede simular, con cuántas preguntas hay
--   - start_partial_exam(bloque, cuántas). Revisa acceso, sortea preguntas publicadas del bloque repartidas entre sus
--     clases y devuelve las preguntas SIN la correcta ni la explicación. Si ya hay un intento abierto del bloque lo
--     retoma (con el tiempo que le queda) en lugar de abrir otro
--   - submit_partial_exam(intento, respuestas). Califica en el servidor, guarda el resultado una sola vez y devuelve
--     aciertos, el desglose por clase y la revisión con la correcta y la explicación. Llamarla otra vez devuelve lo mismo
--   - my_partial_exams(bloque). El intento abierto, si lo hay, y los últimos diez resultados del bloque
--
-- Regla de oro. La correcta nunca viaja al navegador antes de entregar ni sin acceso vigente. quiz_questions sigue sin
-- política de lectura para alumnos. Las tablas nuevas no guardan la correcta
--
-- Quién puede. El alumno con has_access a todas las clases que no son borrador del bloque (su bloque y su materia
-- tampoco en borrador), la misma regla de los cuestionarios de bloque. Una compra de clases sueltas no abre el bloque.
-- El instructor dueño y el admin también, y su intento se anota como staff
--
-- Qué preguntas. Las de cuestionarios de clase publicados (status published) de clases del bloque que no son borrador.
-- Las preguntas abiertas (completar sin respuesta guardada) no entran, porque no se califican. Se sortea en rondas, una
-- de cada clase por ronda, así quedan repartidas, y luego se revuelven
--
-- Tiempo. Fijo por pregunta. El límite es el número de preguntas por secondsPerQuestion. Se acepta la entrega hasta el
-- límite más graceSeconds. Un intento que pasa de ahí sin entregar queda vencido. No se guardan respuestas a medio
-- camino, así que se califica como sin contestar (cero aciertos) con status expired. Se cierra la próxima vez que la
-- persona abre el simulador, consulta su historial o intenta entregar. Es lo más simple y no regala tiempo
--
-- Sin pronósticos. Nada de calificación estimada ni de probabilidad de aprobar. Solo lo que pasó en el intento
--
-- Idempotente. Se puede correr otra vez sin daño. Va después de 20270103000001. No edita migraciones anteriores

-- ===================================================================== Ajuste
insert into public.platform_settings (key, value)
  values ('partial_exam', '{"secondsPerQuestion": 75, "maxQuestions": 60, "graceSeconds": 30}'::jsonb)
  on conflict (key) do nothing;

-- ===================================================================== Tablas
-- Sin llaves foráneas a propósito, como quiz_attempts, para que borrar una cuenta, una clase o una pregunta no arrastre
-- la evidencia
create table if not exists public.partial_exam_attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  block_id uuid not null,
  -- El instructor dueño o el admin. No cuenta como evidencia de un alumno
  staff boolean not null default false,
  -- Las preguntas en el orden en que se mostraron, y la clase de cada una en la misma posición
  question_ids uuid[] not null,
  lesson_ids uuid[] not null,
  seconds_per_question integer not null check (seconds_per_question between 15 and 600),
  grace_seconds integer not null check (grace_seconds between 0 and 120),
  started_at timestamptz not null default now(),
  deadline_at timestamptz not null,
  constraint partial_exam_attempts_shape check (
    cardinality(question_ids) between 1 and 200
    and cardinality(lesson_ids) = cardinality(question_ids)
    and deadline_at > started_at
  )
);
create index if not exists partial_exam_attempts_user_block
  on public.partial_exam_attempts (user_id, block_id, started_at desc);
create index if not exists partial_exam_attempts_user_started
  on public.partial_exam_attempts (user_id, started_at desc);

create table if not exists public.partial_exam_results (
  id uuid primary key default gen_random_uuid(),
  attempt_id uuid not null,
  user_id uuid not null,
  block_id uuid not null,
  staff boolean not null default false,
  -- submitted, entregado a tiempo. expired, venció sin entregar
  status text not null check (status in ('submitted', 'expired')),
  submitted_at timestamptz not null default now(),
  elapsed_seconds integer check (elapsed_seconds >= 0),
  -- Lo que contestó, por id de pregunta
  answers jsonb not null default '{}'::jsonb,
  -- [{"question_id": "...", "lesson_id": "...", "status": "correct" | "incorrect" | "unanswered" | "open"}]
  results jsonb not null default '[]'::jsonb,
  correct_count integer not null default 0 check (correct_count >= 0),
  graded_count integer not null default 0 check (graded_count >= 0),
  open_count integer not null default 0 check (open_count >= 0),
  question_count integer not null default 0 check (question_count >= 0),
  constraint partial_exam_results_counts check (correct_count <= graded_count)
);
create unique index if not exists partial_exam_results_one_per_attempt on public.partial_exam_results (attempt_id);
create index if not exists partial_exam_results_user_block
  on public.partial_exam_results (user_id, block_id, submitted_at desc);

-- Solo se agregan. El mismo disparador de la bitácora de entregas (C1) que usan los intentos de cuestionario
drop trigger if exists partial_exam_attempts_append_only on public.partial_exam_attempts;
create trigger partial_exam_attempts_append_only before update or delete on public.partial_exam_attempts
  for each row execute function public.lesson_playback_log_append_only();
drop trigger if exists partial_exam_attempts_no_truncate on public.partial_exam_attempts;
create trigger partial_exam_attempts_no_truncate before truncate on public.partial_exam_attempts
  for each statement execute function public.lesson_playback_log_append_only();
drop trigger if exists partial_exam_results_append_only on public.partial_exam_results;
create trigger partial_exam_results_append_only before update or delete on public.partial_exam_results
  for each row execute function public.lesson_playback_log_append_only();
drop trigger if exists partial_exam_results_no_truncate on public.partial_exam_results;
create trigger partial_exam_results_no_truncate before truncate on public.partial_exam_results
  for each statement execute function public.lesson_playback_log_append_only();

-- ===================================================================== Ayudas internas
-- El ajuste, con respaldo y acotado. Un valor que no es número o se sale del rango no rompe nada
create or replace function public.partial_exam_settings() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_cfg jsonb;
  v_spq integer := 75;
  v_max integer := 60;
  v_grace integer := 30;
begin
  select s.value into v_cfg from public.platform_settings s where s.key = 'partial_exam';
  if v_cfg is not null and jsonb_typeof(v_cfg) = 'object' then
    if jsonb_typeof(v_cfg -> 'secondsPerQuestion') = 'number' then
      v_spq := least(600, greatest(15, round((v_cfg ->> 'secondsPerQuestion')::numeric)))::integer;
    end if;
    if jsonb_typeof(v_cfg -> 'maxQuestions') = 'number' then
      v_max := least(200, greatest(1, round((v_cfg ->> 'maxQuestions')::numeric)))::integer;
    end if;
    if jsonb_typeof(v_cfg -> 'graceSeconds') = 'number' then
      v_grace := least(120, greatest(0, round((v_cfg ->> 'graceSeconds')::numeric)))::integer;
    end if;
  end if;
  return jsonb_build_object('seconds_per_question', v_spq, 'max_questions', v_max, 'grace_seconds', v_grace);
end;
$$;

-- La regla de acceso del bloque. Bloque y materia que no son borrador, al menos una clase que no es borrador y
-- has_access a todas ellas. Es la misma de los cuestionarios de bloque (quiz_user_can_take)
create or replace function public.partial_exam_can_take(p_user uuid, p_block uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select p_user is not null and p_block is not null
    and exists (
      select 1 from public.blocks b join public.subjects s on s.id = b.subject_id
      where b.id = p_block and b.status <> 'draft' and s.status <> 'draft')
    and exists (select 1 from public.lessons l where l.block_id = p_block and l.status <> 'draft')
    and not exists (
      select 1 from public.lessons l
      where l.block_id = p_block and l.status <> 'draft' and not public.has_access(p_user, l.id))
$$;

-- Cuántas preguntas del bloque pueden entrar a un simulador. Publicadas, de clase, calificables
create or replace function public.partial_exam_pool_count(p_block uuid) returns integer
language sql stable security definer set search_path = public, pg_temp as $$
  select count(*)::integer
  from public.quiz_questions k
  join public.quizzes q on q.id = k.quiz_id
  join public.lessons l on l.id = q.lesson_id
  where l.block_id = p_block and l.status <> 'draft' and q.status = 'published'
    and not (k.kind = 'fill_blank' and (k.correct is null or jsonb_typeof(k.correct) = 'null'))
$$;

-- Cierra como vencidos los intentos de la persona (de un bloque, o de todos con null) que pasaron su límite con la
-- tolerancia sin entregar. Sin respuestas, todo sin contestar y cero aciertos. El índice único lo hace repetible.
-- Devuelve cuántos cerró
create or replace function public.partial_exam_close_expired(p_user uuid, p_block uuid) returns integer
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_closed integer;
begin
  insert into public.partial_exam_results (attempt_id, user_id, block_id, staff, status, submitted_at,
      elapsed_seconds, answers, results, correct_count, graded_count, open_count, question_count)
    select x.id, x.user_id, x.block_id, x.staff, 'expired', now(),
      floor(extract(epoch from (x.deadline_at - x.started_at)))::integer,
      '{}'::jsonb,
      (select coalesce(jsonb_agg(jsonb_build_object('question_id', t.qid, 'lesson_id', t.lid, 'status', 'unanswered')
          order by t.n), '[]'::jsonb)
        from unnest(x.question_ids, x.lesson_ids) with ordinality as t(qid, lid, n)),
      0, cardinality(x.question_ids), 0, cardinality(x.question_ids)
    from public.partial_exam_attempts x
    where x.user_id = p_user and (p_block is null or x.block_id = p_block)
      and x.deadline_at + make_interval(secs => x.grace_seconds) <= now()
      and not exists (select 1 from public.partial_exam_results r where r.attempt_id = x.id)
    on conflict (attempt_id) do nothing;
  get diagnostics v_closed = row_count;
  return v_closed;
end;
$$;

-- El resultado guardado como lo recibe el alumno. Aciertos, desglose por clase y la revisión de cada pregunta con su
-- enunciado, sus opciones, lo que contestó, la correcta y la explicación. Solo la llaman submit_partial_exam y
-- my_partial_exams después de revisar que el intento es de quien llama y que ya tiene resultado. Volátil a propósito,
-- para que siempre vea el resultado recién guardado
create or replace function public.partial_exam_result_json(p_result uuid) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_res public.partial_exam_results%rowtype;
  v_by_lesson jsonb;
  v_review jsonb;
begin
  select * into v_res from public.partial_exam_results r where r.id = p_result;
  if not found then
    return null;
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
      'lesson_id', g.lid, 'title', coalesce(l.title, ''), 'position', coalesce(l.position, 0),
      'correct', g.right_count, 'graded', g.graded)
    order by l.position nulls last, l.title, g.lid), '[]'::jsonb)
    into v_by_lesson
    from (
      select (e ->> 'lesson_id')::uuid as lid,
        count(*) filter (where e ->> 'status' = 'correct')::integer as right_count,
        count(*) filter (where e ->> 'status' in ('correct', 'incorrect', 'unanswered'))::integer as graded
      from jsonb_array_elements(v_res.results) e
      group by 1
    ) g
    left join public.lessons l on l.id = g.lid;

  -- Una pregunta que el instructor borró después ya no tiene enunciado y no sale en la revisión. Sí cuenta en los aciertos
  select coalesce(jsonb_agg(jsonb_build_object(
      'question_id', k.id, 'lesson_id', (i.item ->> 'lesson_id')::uuid, 'kind', k.kind, 'prompt', k.prompt,
      'options', case when k.kind = 'true_false'
        then '[{"id": "true", "text": "Verdadero"}, {"id": "false", "text": "Falso"}]'::jsonb
        else k.options end,
      'status', i.item ->> 'status',
      'answer', v_res.answers -> (i.item ->> 'question_id'),
      'correct', case when i.item ->> 'status' = 'open' then null else k.correct end,
      'explanation', k.explanation)
    order by i.n), '[]'::jsonb)
    into v_review
    from jsonb_array_elements(v_res.results) with ordinality as i(item, n)
    join public.quiz_questions k on k.id = (i.item ->> 'question_id')::uuid;

  return jsonb_build_object('ok', true,
    'attempt_id', v_res.attempt_id, 'status', v_res.status, 'submitted_at', v_res.submitted_at,
    'question_count', v_res.question_count, 'correct_count', v_res.correct_count,
    'graded_count', v_res.graded_count, 'open_count', v_res.open_count,
    'by_lesson', v_by_lesson, 'review', v_review);
end;
$$;

-- Lo que usa la política de las dos tablas. El alumno lee lo suyo desde su dispositivo activo y el admin todo. Va por
-- función y no con auth.uid() en la política, como las demás de pregrado
create or replace function public.partial_exam_row_visible(p_user uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(p_user = auth.uid() and public.is_active_device(), false) or public.is_admin()
$$;

-- ===================================================================== Permisos de tabla y políticas
alter table public.partial_exam_attempts enable row level security;
alter table public.partial_exam_results enable row level security;

revoke all on public.partial_exam_attempts, public.partial_exam_results from public, anon, authenticated, service_role;
-- Se leen, no se escriben. Las escriben las funciones de abajo como dueñas de las tablas
grant select on public.partial_exam_attempts, public.partial_exam_results to authenticated, service_role;

drop policy if exists partial_exam_attempts_select on public.partial_exam_attempts;
create policy partial_exam_attempts_select on public.partial_exam_attempts for select to authenticated
  using (public.partial_exam_row_visible(user_id));
drop policy if exists partial_exam_results_select on public.partial_exam_results;
create policy partial_exam_results_select on public.partial_exam_results for select to authenticated
  using (public.partial_exam_row_visible(user_id));

-- ===================================================================== Los bloques que se pueden simular
-- Con ok falso trae solo reason (device). Con ok verdadero, los bloques con acceso vigente a todas sus clases, con su
-- materia y cuántas preguntas hay, en el orden del catálogo
create or replace function public.partial_exam_blocks() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := auth.uid();
  v_items jsonb;
begin
  if v_uid is null then
    raise exception 'Se necesita una sesión para ver tus simuladores' using errcode = '42501';
  end if;
  if not public.is_active_device() then
    return jsonb_build_object('ok', false, 'reason', 'device');
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
      'block_id', b.id, 'title', b.title, 'subject_title', s.title,
      'available', public.partial_exam_pool_count(b.id))
    order by s.position, s.title, b.position, b.title, b.id), '[]'::jsonb)
    into v_items
    from public.blocks b join public.subjects s on s.id = b.subject_id
    where b.status <> 'draft' and s.status <> 'draft' and public.partial_exam_can_take(v_uid, b.id);
  return jsonb_build_object('ok', true, 'items', v_items);
end;
$$;

-- ===================================================================== Armar o retomar
-- p_count es cuántas preguntas quiere. null es todas las que haya, con el tope maxQuestions. Más de las que hay se
-- recorta sin error. Menos de una lanza 22023. Con ok falso trae solo reason (device, no_access, no_questions o
-- rate_limited). Con ok verdadero trae el intento, el bloque, sus clases y las preguntas con id, clase, tipo,
-- enunciado y opciones. Nunca la correcta ni la explicación. resumed dice si retomó uno abierto
create or replace function public.start_partial_exam(p_block uuid, p_count integer default null) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := auth.uid();
  v_att public.partial_exam_attempts%rowtype;
  v_staff boolean;
  v_cfg jsonb;
  v_spq integer;
  v_max integer;
  v_avail integer;
  v_n integer;
  v_qids uuid[];
  v_lids uuid[];
  v_resumed boolean := false;
  v_left integer;
  v_block jsonb;
  v_lessons jsonb;
  v_questions jsonb;
begin
  if v_uid is null then
    raise exception 'Se necesita una sesión para armar un simulador' using errcode = '42501';
  end if;
  if p_block is null then
    return jsonb_build_object('ok', false, 'reason', 'no_access');
  end if;
  if not public.is_active_device() then
    return jsonb_build_object('ok', false, 'reason', 'device');
  end if;
  v_staff := public.can_manage_block(p_block);
  if not (v_staff or public.partial_exam_can_take(v_uid, p_block)) then
    return jsonb_build_object('ok', false, 'reason', 'no_access');
  end if;
  if p_count is not null and p_count < 1 then
    raise exception 'El simulador necesita al menos una pregunta' using errcode = '22023';
  end if;

  -- Un candado por persona y bloque, para que dos pestañas no armen dos intentos a la vez. submit_partial_exam y
  -- my_partial_exams toman el mismo
  perform pg_advisory_xact_lock(hashtextextended('partial_exam:' || v_uid::text || ':' || p_block::text, 0));
  perform public.partial_exam_close_expired(v_uid, p_block);

  -- Retoma el intento abierto, si lo hay, con el tiempo que le queda
  select * into v_att from public.partial_exam_attempts x
    where x.user_id = v_uid and x.block_id = p_block
      and x.deadline_at + make_interval(secs => x.grace_seconds) > now()
      and not exists (select 1 from public.partial_exam_results r where r.attempt_id = x.id)
    order by x.started_at desc limit 1;
  if found then
    v_resumed := true;
  else
    -- Tope. La tabla no se puede limpiar, y llamar en bucle no debe hacerla crecer sin límite
    if (select count(*) from public.partial_exam_attempts x
        where x.user_id = v_uid and x.started_at > now() - interval '1 day') >= 40 then
      return jsonb_build_object('ok', false, 'reason', 'rate_limited');
    end if;
    v_cfg := public.partial_exam_settings();
    v_spq := (v_cfg ->> 'seconds_per_question')::integer;
    v_max := (v_cfg ->> 'max_questions')::integer;
    v_avail := public.partial_exam_pool_count(p_block);
    if v_avail = 0 then
      return jsonb_build_object('ok', false, 'reason', 'no_questions');
    end if;
    v_n := least(coalesce(p_count, v_max), v_max, v_avail);

    -- Rondas. Cada clase pone su primera pregunta al azar, luego la segunda, y así. Se toman las primeras v_n y se
    -- revuelven
    select array_agg(y.qid order by y.shuffle), array_agg(y.lid order by y.shuffle)
      into v_qids, v_lids
      from (
        select z.qid, z.lid, random() as shuffle
        from (
          select k.id as qid, l.id as lid,
            row_number() over (partition by l.id order by random()) as round_no,
            random() as tie
          from public.quiz_questions k
          join public.quizzes q on q.id = k.quiz_id
          join public.lessons l on l.id = q.lesson_id
          where l.block_id = p_block and l.status <> 'draft' and q.status = 'published'
            and not (k.kind = 'fill_blank' and (k.correct is null or jsonb_typeof(k.correct) = 'null'))
        ) z
        order by z.round_no, z.tie
        limit v_n
      ) y;

    insert into public.partial_exam_attempts (user_id, block_id, staff, question_ids, lesson_ids,
        seconds_per_question, grace_seconds, started_at, deadline_at)
      values (v_uid, p_block, v_staff, v_qids, v_lids, v_spq, (v_cfg ->> 'grace_seconds')::integer, now(),
        now() + make_interval(secs => cardinality(v_qids) * v_spq))
      returning * into v_att;
  end if;

  v_left := greatest(0, ceil(extract(epoch from (v_att.deadline_at - now())))::integer);

  select jsonb_build_object('id', b.id, 'title', b.title, 'subject_title', s.title)
    into v_block
    from public.blocks b join public.subjects s on s.id = b.subject_id where b.id = p_block;

  select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'title', l.title, 'position', l.position)
      order by l.position, l.title, l.id), '[]'::jsonb)
    into v_lessons
    from public.lessons l where l.id = any (v_att.lesson_ids);

  -- Sin la correcta ni la explicación. Una pregunta que el instructor borró mientras tanto no sale
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', k.id, 'lesson_id', t.lid, 'kind', k.kind, 'prompt', k.prompt,
      'options', case when k.kind = 'true_false'
        then '[{"id": "true", "text": "Verdadero"}, {"id": "false", "text": "Falso"}]'::jsonb
        else k.options end)
    order by t.n), '[]'::jsonb)
    into v_questions
    from unnest(v_att.question_ids, v_att.lesson_ids) with ordinality as t(qid, lid, n)
    join public.quiz_questions k on k.id = t.qid;

  return jsonb_build_object('ok', true, 'resumed', v_resumed,
    'attempt', jsonb_build_object(
      'id', v_att.id, 'question_count', cardinality(v_att.question_ids),
      'seconds_per_question', v_att.seconds_per_question,
      'time_limit_seconds', floor(extract(epoch from (v_att.deadline_at - v_att.started_at)))::integer,
      'seconds_left', v_left),
    'block', v_block, 'lessons', v_lessons, 'questions', v_questions);
end;
$$;

-- ===================================================================== Entregar
-- p_answers es un objeto con el id de cada pregunta contestada y el mismo formato de submit_quiz_attempt. El id de la
-- opción (una correcta y verdadero o falso), una lista de ids (varias correctas) o el texto (completar). Una llave que
-- no es de una pregunta del intento se ignora. Una respuesta de otra forma lanza 22023 y no se guarda nada. Con ok falso
-- trae solo reason (device o no_access, que sirve igual para un intento ajeno o que no existe). Con ok verdadero trae el
-- resultado de partial_exam_result_json. Si el intento ya tenía resultado devuelve ese mismo, sin cambiarlo, y repeated
-- en verdadero. Pasado el límite con la tolerancia el intento queda vencido y devuelve ese resultado, con status expired
create or replace function public.submit_partial_exam(p_attempt uuid, p_answers jsonb) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := auth.uid();
  v_att public.partial_exam_attempts%rowtype;
  k public.quiz_questions%rowtype;
  v_staff boolean;
  v_answers jsonb := coalesce(p_answers, '{}'::jsonb);
  v_clean jsonb := '{}'::jsonb;
  v_key text;
  v_val jsonb;
  v_ids text[];
  v_given text[];
  v_want text[];
  v_item jsonb;
  v_qid uuid;
  v_lid uuid;
  v_status text;
  v_saved jsonb := '[]'::jsonb;
  v_correct integer := 0;
  v_graded integer := 0;
  v_open integer := 0;
  v_total integer := 0;
  v_result uuid;
begin
  if v_uid is null then
    raise exception 'Se necesita una sesión para entregar un simulador' using errcode = '42501';
  end if;
  if p_attempt is null then
    return jsonb_build_object('ok', false, 'reason', 'no_access');
  end if;
  if not public.is_active_device() then
    return jsonb_build_object('ok', false, 'reason', 'device');
  end if;
  select * into v_att from public.partial_exam_attempts x where x.id = p_attempt and x.user_id = v_uid;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'no_access');
  end if;
  v_staff := public.can_manage_block(v_att.block_id);
  if not (v_staff or public.partial_exam_can_take(v_uid, v_att.block_id)) then
    return jsonb_build_object('ok', false, 'reason', 'no_access');
  end if;

  perform pg_advisory_xact_lock(hashtextextended('partial_exam:' || v_uid::text || ':' || v_att.block_id::text, 0));

  -- Ya entregado (o vencido antes). Se devuelve lo guardado, sin tocarlo
  select r.id into v_result from public.partial_exam_results r where r.attempt_id = v_att.id;
  if found then
    return public.partial_exam_result_json(v_result) || jsonb_build_object('repeated', true);
  end if;

  -- Pasado el límite con la tolerancia. Queda vencido, sin respuestas
  if v_att.deadline_at + make_interval(secs => v_att.grace_seconds) <= now() then
    perform public.partial_exam_close_expired(v_uid, v_att.block_id);
    select r.id into v_result from public.partial_exam_results r where r.attempt_id = v_att.id;
    return public.partial_exam_result_json(v_result) || jsonb_build_object('repeated', false);
  end if;

  if jsonb_typeof(v_answers) <> 'object' or char_length(v_answers::text) > 200000 then
    raise exception 'Las respuestas no tienen la forma esperada' using errcode = '22023';
  end if;

  -- La forma de las respuestas, antes de calificar nada. Solo cuentan las preguntas del intento
  for v_key, v_val in select * from jsonb_each(v_answers) loop
    if not (v_key = any (v_att.question_ids::text[])) then continue; end if;
    select * into k from public.quiz_questions z where z.id::text = v_key;
    -- Una pregunta que ya no existe (el instructor la quitó mientras se contestaba) se ignora
    if not found then continue; end if;
    v_clean := v_clean || jsonb_build_object(v_key, v_val);
    if jsonb_typeof(v_val) = 'null' then continue; end if;
    v_ids := case when k.kind = 'true_false' then array['true', 'false']
      else coalesce((select array_agg(o ->> 'id') from jsonb_array_elements(k.options) o), array[]::text[]) end;
    if k.kind in ('single', 'true_false') then
      if jsonb_typeof(v_val) <> 'string' or not ((v_val #>> '{}') = any (v_ids)) then
        raise exception 'Una respuesta no es una opción de su pregunta' using errcode = '22023';
      end if;
    elsif k.kind = 'multiple' then
      if jsonb_typeof(v_val) <> 'array' or jsonb_array_length(v_val) > coalesce(array_length(v_ids, 1), 0) then
        raise exception 'Las respuestas de varias correctas deben ser una lista de opciones' using errcode = '22023';
      end if;
      v_given := array[]::text[];
      for v_item in select * from jsonb_array_elements(v_val) loop
        if jsonb_typeof(v_item) <> 'string' or not ((v_item #>> '{}') = any (v_ids))
           or (v_item #>> '{}') = any (v_given) then
          raise exception 'Una respuesta no es una opción de su pregunta' using errcode = '22023';
        end if;
        v_given := v_given || (v_item #>> '{}');
      end loop;
    else
      if jsonb_typeof(v_val) <> 'string' or char_length(v_val #>> '{}') > 500 then
        raise exception 'La respuesta de completar debe ser un texto de hasta 500 caracteres' using errcode = '22023';
      end if;
    end if;
  end loop;

  -- Calificar en el orden en que se mostraron. Mismas reglas que submit_quiz_attempt, todo o nada por pregunta
  for v_qid, v_lid in
    select t.qid, t.lid from unnest(v_att.question_ids, v_att.lesson_ids) with ordinality as t(qid, lid, n) order by t.n
  loop
    v_total := v_total + 1;
    select * into k from public.quiz_questions z where z.id = v_qid;
    if not found then
      -- Se borró después de armar el simulador. Cuenta sin contestar, porque el alumno no la pudo ver completa
      v_graded := v_graded + 1;
      v_saved := v_saved || jsonb_build_array(jsonb_build_object('question_id', v_qid, 'lesson_id', v_lid,
        'status', 'unanswered'));
      continue;
    end if;
    v_val := v_clean -> v_qid::text;
    if k.kind = 'fill_blank' and (k.correct is null or jsonb_typeof(k.correct) = 'null') then
      -- Quedó abierta después de armar el simulador. No se califica
      v_status := 'open';
      v_open := v_open + 1;
    else
      v_graded := v_graded + 1;
      if v_val is null or jsonb_typeof(v_val) = 'null'
         or (jsonb_typeof(v_val) = 'array' and jsonb_array_length(v_val) = 0)
         or (k.kind = 'fill_blank' and public.quiz_norm_text(v_val #>> '{}') = '') then
        v_status := 'unanswered';
      elsif k.kind in ('single', 'true_false') then
        v_status := case when (v_val #>> '{}') = (k.correct ->> 0) then 'correct' else 'incorrect' end;
      elsif k.kind = 'multiple' then
        select array_agg(e #>> '{}' order by e #>> '{}') into v_given from jsonb_array_elements(v_val) e;
        select array_agg(e #>> '{}' order by e #>> '{}') into v_want from jsonb_array_elements(k.correct) e;
        v_status := case when v_given = v_want then 'correct' else 'incorrect' end;
      else
        v_status := case when exists (
          select 1 from jsonb_array_elements(k.correct) e
          where public.quiz_norm_text(e #>> '{}') = public.quiz_norm_text(v_val #>> '{}')) then 'correct' else 'incorrect' end;
      end if;
      if v_status = 'correct' then v_correct := v_correct + 1; end if;
    end if;
    v_saved := v_saved || jsonb_build_array(jsonb_build_object('question_id', v_qid, 'lesson_id', v_lid,
      'status', v_status));
  end loop;

  -- Dos entregas juntas del mismo intento chocan en el índice único. La segunda devuelve lo de la primera
  begin
    insert into public.partial_exam_results (attempt_id, user_id, block_id, staff, status, elapsed_seconds, answers,
        results, correct_count, graded_count, open_count, question_count)
      values (v_att.id, v_uid, v_att.block_id, v_att.staff, 'submitted',
        greatest(0, floor(extract(epoch from (now() - v_att.started_at)))::integer), v_clean, v_saved,
        v_correct, v_graded, v_open, v_total)
      returning id into v_result;
  exception when unique_violation then
    select r.id into v_result from public.partial_exam_results r where r.attempt_id = v_att.id;
    return public.partial_exam_result_json(v_result) || jsonb_build_object('repeated', true);
  end;

  return public.partial_exam_result_json(v_result) || jsonb_build_object('repeated', false);
end;
$$;

-- ===================================================================== Historial y retomar
-- Con ok falso trae solo reason (device o no_access). Con ok verdadero trae el bloque, el ajuste de tiempo, cuántas
-- preguntas hay, el intento abierto (o null) y los últimos diez resultados, el más reciente primero. Cierra antes los
-- intentos vencidos del bloque, por eso no es stable
create or replace function public.my_partial_exams(p_block uuid) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := auth.uid();
  v_staff boolean;
  v_cfg jsonb;
  v_block jsonb;
  v_open jsonb;
  v_history jsonb;
begin
  if v_uid is null then
    raise exception 'Se necesita una sesión para ver tus simuladores' using errcode = '42501';
  end if;
  if p_block is null then
    return jsonb_build_object('ok', false, 'reason', 'no_access');
  end if;
  if not public.is_active_device() then
    return jsonb_build_object('ok', false, 'reason', 'device');
  end if;
  v_staff := public.can_manage_block(p_block);
  if not (v_staff or public.partial_exam_can_take(v_uid, p_block)) then
    return jsonb_build_object('ok', false, 'reason', 'no_access');
  end if;

  perform pg_advisory_xact_lock(hashtextextended('partial_exam:' || v_uid::text || ':' || p_block::text, 0));
  perform public.partial_exam_close_expired(v_uid, p_block);
  v_cfg := public.partial_exam_settings();

  select jsonb_build_object('id', b.id, 'title', b.title, 'subject_title', s.title)
    into v_block
    from public.blocks b join public.subjects s on s.id = b.subject_id where b.id = p_block;

  select jsonb_build_object('attempt_id', x.id, 'question_count', cardinality(x.question_ids),
      'started_at', x.started_at,
      'seconds_left', greatest(0, ceil(extract(epoch from (x.deadline_at - now())))::integer))
    into v_open
    from public.partial_exam_attempts x
    where x.user_id = v_uid and x.block_id = p_block
      and x.deadline_at + make_interval(secs => x.grace_seconds) > now()
      and not exists (select 1 from public.partial_exam_results r where r.attempt_id = x.id)
    order by x.started_at desc limit 1;

  select coalesce(jsonb_agg(jsonb_build_object(
      'attempt_id', h.attempt_id, 'status', h.status, 'started_at', h.started_at, 'submitted_at', h.submitted_at,
      'question_count', h.question_count, 'correct_count', h.correct_count, 'graded_count', h.graded_count)
    order by h.submitted_at desc, h.attempt_id), '[]'::jsonb)
    into v_history
    from (
      select r.attempt_id, r.status, x.started_at, r.submitted_at, r.question_count, r.correct_count, r.graded_count
      from public.partial_exam_results r
      join public.partial_exam_attempts x on x.id = r.attempt_id
      where r.user_id = v_uid and r.block_id = p_block
      order by r.submitted_at desc, r.attempt_id
      limit 10
    ) h;

  return jsonb_build_object('ok', true, 'block', v_block,
    'seconds_per_question', (v_cfg ->> 'seconds_per_question')::integer,
    'max_questions', (v_cfg ->> 'max_questions')::integer,
    'available', public.partial_exam_pool_count(p_block),
    'open', v_open, 'history', v_history);
end;
$$;

-- ===================================================================== Permisos de las funciones
-- Supabase da execute a todos al crear una función. Aquí se cierra y se abre solo a quien toca. Las de la pantalla,
-- a sesiones (piden sesión y dispositivo activo por dentro). La de la política, a authenticated. Las ayudas, a nadie
revoke all on function public.partial_exam_settings() from public, anon, authenticated, service_role;
revoke all on function public.partial_exam_can_take(uuid, uuid) from public, anon, authenticated, service_role;
revoke all on function public.partial_exam_pool_count(uuid) from public, anon, authenticated, service_role;
revoke all on function public.partial_exam_close_expired(uuid, uuid) from public, anon, authenticated, service_role;
revoke all on function public.partial_exam_result_json(uuid) from public, anon, authenticated, service_role;
revoke all on function public.partial_exam_row_visible(uuid) from public, anon, authenticated, service_role;
grant execute on function public.partial_exam_row_visible(uuid) to authenticated;
revoke all on function public.partial_exam_blocks() from public, anon, authenticated, service_role;
grant execute on function public.partial_exam_blocks() to authenticated;
revoke all on function public.start_partial_exam(uuid, integer) from public, anon, authenticated, service_role;
grant execute on function public.start_partial_exam(uuid, integer) to authenticated;
revoke all on function public.submit_partial_exam(uuid, jsonb) from public, anon, authenticated, service_role;
grant execute on function public.submit_partial_exam(uuid, jsonb) to authenticated;
revoke all on function public.my_partial_exams(uuid) from public, anon, authenticated, service_role;
grant execute on function public.my_partial_exams(uuid) to authenticated;
