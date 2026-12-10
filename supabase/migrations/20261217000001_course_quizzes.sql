-- C3 de pregrado. Cuestionarios de curso (docs/PLAN_PREGRADO.md secciones 3 y 4.7, bloque C3).
--
-- Qué agrega
--   - quizzes. Cuestionario de una clase, un bloque o una materia (exactamente uno de los tres), con estado
--     (draft, published, hidden), título, tiempo límite opcional y question_count, que mantiene un disparador.
--     Sin sesión y con sesión se lee solo la vitrina de lo publicado (título, alcance, número de preguntas y
--     tiempo). Escriben el instructor dueño de la materia y el admin, con las mismas reglas can_manage_* de F1
--   - quiz_questions. Tipo (single, multiple, true_false, fill_blank), enunciado, opciones, correcta, explicación,
--     orden y etiquetas de sesgo con su marca de generado por IA. Ningún alumno la lee. La única política es la
--     del instructor dueño y el admin. Sale al alumno solo por quiz_for_attempt (sin correcta ni explicación) y
--     submit_quiz_attempt (con ellas, después de enviar)
--   - quiz_attempts. Cada intento enviado, con sus respuestas y su calificación. Solo se agrega. Un disparador
--     niega update, delete y truncate, como lesson_file_log. No guarda la correcta ni la explicación, solo si cada
--     pregunta salió bien
--   - quiz_attempt_starts. El inicio de un intento con tiempo límite. También solo se agrega. Nadie la lee desde la
--     API
--   - quiz_for_attempt(cuestionario). Con sesión, dispositivo activo y acceso vigente devuelve las preguntas SIN
--     la correcta ni la explicación. Si el cuestionario tiene tiempo, abre (o retoma) el inicio del intento
--   - submit_quiz_attempt(cuestionario, respuestas, intento). Califica en el servidor, guarda el intento y devuelve
--     la nota y, pregunta por pregunta, si acertó, la correcta y la explicación
--   - lesson_quizzes(clase). Los cuestionarios que el alumno puede abrir desde la página de una clase
--
-- Regla de oro. La correcta de una pregunta nunca viaja al navegador antes de enviar el intento. quiz_questions
-- no tiene política de lectura para alumnos y ninguna otra tabla ni vista la guarda
--
-- Quién puede contestar. Cuestionario de clase, has_access(alumno, clase), que ya incluye la clase de muestra.
-- De bloque o de materia, has_access a todas las clases no borrador del bloque o de la materia (con su bloque no
-- borrador), así la regla sigue siendo la única de F1 y no hay una paralela. Un cuestionario en borrador solo lo
-- abre quien lo administra. Escondido (hidden) sale de la vitrina y sigue abierto a quien ya tiene acceso. El
-- instructor dueño y el admin siempre pueden, y su intento se anota como staff
--
-- Calificación. Una correcta, verdadero o falso y completar valen todo o nada. Varias correctas valen todo o
-- nada (el conjunto elegido debe ser igual al correcto). Completar compara sin importar mayúsculas, espacios de
-- más ni acentos contra las respuestas aceptadas. Una pregunta de completar sin respuesta guardada (así vienen
-- del sitio viejo) queda abierta, no se califica y no cuenta para la nota. La nota es el porcentaje de las
-- preguntas calificadas que salieron bien, null si no hubo ninguna calificada
--
-- Tiempo límite. Para que el servidor conozca el inicio sin que se pueda editar nada, el inicio es su propia fila
-- en quiz_attempt_starts, que solo se agrega. quiz_for_attempt la crea (o retoma la abierta que sigue vigente,
-- para que volver a abrir no regale tiempo) y submit_quiz_attempt la exige, una sola vez por inicio. Un envío
-- pasado el límite más 30 segundos de gracia se guarda con late verdadero, con sus respuestas, y vale cero. Sin
-- tiempo límite el intento no necesita inicio y se puede reintentar
--
-- Idempotente. Se puede correr otra vez sin daño. Se corre después de 20261216000001_course_store.sql

-- ===================================================================== Validaciones de pregunta
-- Una pregunta bien formada, por tipo. Inmutable para poder usarse en un check. Siempre devuelve verdadero o
-- falso, nunca null, porque un check deja pasar a null
create or replace function public.quiz_question_valid(p_kind text, p_options jsonb, p_correct jsonb)
returns boolean
language plpgsql immutable set search_path = public, pg_temp as $$
declare
  ids text[] := array[]::text[];
  o jsonb;
  c jsonb;
  seen text[] := array[]::text[];
  n integer;
begin
  if p_kind is null or p_options is null or jsonb_typeof(p_options) <> 'array' then
    return false;
  end if;
  for o in select * from jsonb_array_elements(p_options) loop
    if jsonb_typeof(o) <> 'object'
       or jsonb_typeof(o -> 'id') is distinct from 'string'
       or jsonb_typeof(o -> 'text') is distinct from 'string'
       or (o ->> 'id') !~ '^[a-z0-9_]{1,20}$'
       or char_length(btrim(o ->> 'text')) not between 1 and 600
       or (o ->> 'id') = any (ids) then
      return false;
    end if;
    ids := ids || (o ->> 'id');
  end loop;
  n := coalesce(array_length(ids, 1), 0);

  if p_kind in ('single', 'multiple') then
    if n < 2 or n > 10 or p_correct is null or jsonb_typeof(p_correct) <> 'array' then
      return false;
    end if;
    if jsonb_array_length(p_correct) < 1 or jsonb_array_length(p_correct) > n
       or (p_kind = 'single' and jsonb_array_length(p_correct) <> 1) then
      return false;
    end if;
    for c in select * from jsonb_array_elements(p_correct) loop
      if jsonb_typeof(c) <> 'string' or not ((c #>> '{}') = any (ids)) or (c #>> '{}') = any (seen) then
        return false;
      end if;
      seen := seen || (c #>> '{}');
    end loop;
    return true;
  elsif p_kind = 'true_false' then
    -- El servidor pone las dos opciones. Aquí no se guardan
    return n = 0 and coalesce(p_correct in ('["true"]'::jsonb, '["false"]'::jsonb), false);
  elsif p_kind = 'fill_blank' then
    if n <> 0 then return false; end if;
    -- Sin respuesta guardada es una pregunta abierta, que no se califica
    if p_correct is null or jsonb_typeof(p_correct) = 'null' then return true; end if;
    if jsonb_typeof(p_correct) <> 'array' or jsonb_array_length(p_correct) not between 1 and 20 then
      return false;
    end if;
    for c in select * from jsonb_array_elements(p_correct) loop
      if jsonb_typeof(c) <> 'string' or char_length(btrim(c #>> '{}')) not between 1 and 200 then
        return false;
      end if;
    end loop;
    return true;
  end if;
  return false;
end;
$$;

-- Etiquetas de sesgo. Una lista de a lo más 8 con la etiqueta y si la propuso la IA. Verdadero o falso siempre
create or replace function public.quiz_bias_tags_valid(p_tags jsonb) returns boolean
language plpgsql immutable set search_path = public, pg_temp as $$
declare
  t jsonb;
begin
  if p_tags is null or jsonb_typeof(p_tags) <> 'array' or jsonb_array_length(p_tags) > 8 then
    return false;
  end if;
  for t in select * from jsonb_array_elements(p_tags) loop
    if jsonb_typeof(t) <> 'object'
       or jsonb_typeof(t -> 'tag') is distinct from 'string'
       or char_length(btrim(t ->> 'tag')) not between 1 and 80
       or jsonb_typeof(t -> 'ai_generated') is distinct from 'boolean' then
      return false;
    end if;
  end loop;
  return true;
end;
$$;

-- Texto de una respuesta para comparar. Unicode compuesto (NFC), sin mayúsculas, sin espacios ni saltos de línea de más
-- y sin acentos del español. Solo espacios y saltos de línea queda en blanco
create or replace function public.quiz_norm_text(p_text text) returns text
language sql immutable set search_path = public, pg_temp as $$
  select btrim(regexp_replace(translate(lower(normalize(coalesce(p_text, ''), NFC)), 'áéíóúüÁÉÍÓÚÜ', 'aeiouuaeiouu'),
    '\s+', ' ', 'g'))
$$;

-- ===================================================================== Tablas
create table if not exists public.quizzes (
  id uuid primary key default gen_random_uuid(),
  -- Exactamente uno de los tres es su alcance
  lesson_id uuid references public.lessons (id) on delete cascade,
  block_id uuid references public.blocks (id) on delete cascade,
  subject_id uuid references public.subjects (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 160),
  status text not null default 'draft' check (status in ('draft', 'published', 'hidden')),
  -- Segundos. Sin límite es null. De un minuto a cuatro horas
  time_limit_seconds integer check (time_limit_seconds between 60 and 14400),
  -- Cuántas preguntas tiene, con las abiertas. Lo mantiene un disparador, nadie la escribe
  question_count integer not null default 0 check (question_count >= 0),
  position integer not null default 0 check (position >= 0),
  -- Llave de la carga de contenido (M1), para volver a cargar sin duplicar
  legacy_key text unique check (char_length(legacy_key) between 1 and 120),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint quizzes_one_scope check (num_nonnulls(lesson_id, block_id, subject_id) = 1)
);
create index if not exists quizzes_lesson on public.quizzes (lesson_id) where lesson_id is not null;
create index if not exists quizzes_block on public.quizzes (block_id) where block_id is not null;
create index if not exists quizzes_subject on public.quizzes (subject_id) where subject_id is not null;

create table if not exists public.quiz_questions (
  id uuid primary key default gen_random_uuid(),
  quiz_id uuid not null references public.quizzes (id) on delete cascade,
  position integer not null default 0 check (position >= 0),
  kind text not null check (kind in ('single', 'multiple', 'true_false', 'fill_blank')),
  prompt text not null check (char_length(btrim(prompt)) between 1 and 4000),
  -- [{"id": "a", "text": "..."}]. Vacío en verdadero o falso y en completar
  options jsonb not null default '[]'::jsonb,
  -- Ids de las opciones correctas, ["true"] o ["false"], o las respuestas aceptadas de completar. null en una
  -- pregunta de completar sin respuesta guardada
  correct jsonb,
  explanation text not null default '' check (char_length(explanation) <= 4000),
  -- [{"tag": "anclaje", "ai_generated": true}]. La IA propone y el instructor corrige
  bias_tags jsonb not null default '[]'::jsonb,
  legacy_key text unique check (char_length(legacy_key) between 1 and 120),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint quiz_questions_shape check (public.quiz_question_valid(kind, options, correct)),
  constraint quiz_questions_bias_tags check (public.quiz_bias_tags_valid(bias_tags))
);
create index if not exists quiz_questions_quiz on public.quiz_questions (quiz_id, position);

-- El inicio de un intento con tiempo límite. Solo se agrega. Sin llaves foráneas a propósito, como la bitácora
-- de entregas, para que borrar una cuenta o un cuestionario no arrastre la evidencia
create table if not exists public.quiz_attempt_starts (
  id uuid primary key default gen_random_uuid(),
  quiz_id uuid not null,
  user_id uuid not null,
  started_at timestamptz not null default now()
);
create index if not exists quiz_attempt_starts_user_quiz on public.quiz_attempt_starts (user_id, quiz_id, started_at desc);

-- Cada intento enviado. Solo se agrega. No guarda la correcta ni la explicación
create table if not exists public.quiz_attempts (
  id uuid primary key default gen_random_uuid(),
  quiz_id uuid not null,
  user_id uuid not null,
  -- Inicio que abrió quiz_for_attempt, solo en cuestionarios con tiempo límite. Un inicio se envía una vez
  start_id uuid,
  -- El equipo (instructor dueño y admin) también contesta, pero no cuenta como evidencia de un alumno
  staff boolean not null default false,
  submitted_at timestamptz not null default now(),
  elapsed_seconds integer check (elapsed_seconds >= 0),
  late boolean not null default false,
  -- Lo que contestó, por id de pregunta
  answers jsonb not null default '{}'::jsonb,
  -- [{"question_id": "...", "status": "correct" | "incorrect" | "unanswered" | "open"}]
  results jsonb not null default '[]'::jsonb,
  correct_count integer not null default 0 check (correct_count >= 0),
  graded_count integer not null default 0 check (graded_count >= 0),
  open_count integer not null default 0 check (open_count >= 0),
  -- Porcentaje de 0 a 100 de las calificadas. null si no hubo ninguna
  score numeric(5, 2) check (score between 0 and 100),
  constraint quiz_attempts_counts check (correct_count <= graded_count)
);
create index if not exists quiz_attempts_user_quiz on public.quiz_attempts (user_id, quiz_id, submitted_at desc);
create index if not exists quiz_attempts_quiz on public.quiz_attempts (quiz_id);
create unique index if not exists quiz_attempts_one_per_start on public.quiz_attempts (start_id) where start_id is not null;

-- Solo se agrega. Mismo disparador de la bitácora de entregas (C1), que lanza 42501 con update, delete y truncate
drop trigger if exists quiz_attempts_append_only on public.quiz_attempts;
create trigger quiz_attempts_append_only before update or delete on public.quiz_attempts
  for each row execute function public.lesson_playback_log_append_only();
drop trigger if exists quiz_attempts_no_truncate on public.quiz_attempts;
create trigger quiz_attempts_no_truncate before truncate on public.quiz_attempts
  for each statement execute function public.lesson_playback_log_append_only();
drop trigger if exists quiz_attempt_starts_append_only on public.quiz_attempt_starts;
create trigger quiz_attempt_starts_append_only before update or delete on public.quiz_attempt_starts
  for each row execute function public.lesson_playback_log_append_only();
drop trigger if exists quiz_attempt_starts_no_truncate on public.quiz_attempt_starts;
create trigger quiz_attempt_starts_no_truncate before truncate on public.quiz_attempt_starts
  for each statement execute function public.lesson_playback_log_append_only();

-- ===================================================================== Quién administra
-- Con los datos del alcance a la mano, sin leer quizzes, para las políticas de insert. Usa las reglas de F1
create or replace function public.can_manage_quiz_scope(p_lesson uuid, p_block uuid, p_subject uuid)
returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select case
    when p_lesson is not null then public.can_manage_lesson(p_lesson)
    when p_block is not null then public.can_manage_block(p_block)
    when p_subject is not null then public.can_manage_subject(p_subject)
    else false
  end
$$;

create or replace function public.can_manage_quiz(p_quiz uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1 from public.quizzes q
    where q.id = p_quiz and public.can_manage_quiz_scope(q.lesson_id, q.block_id, q.subject_id)
  )
$$;

-- Lo que usa la política de quiz_attempts. El alumno lee los suyos desde su dispositivo activo, el instructor
-- los de su materia y el admin todos. Va por función y no con auth.uid() en la política, como las demás de pregrado
create or replace function public.quiz_attempt_visible(p_user uuid, p_quiz uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(p_user = auth.uid() and public.is_active_device(), false)
    or public.is_admin()
    or public.can_manage_quiz(p_quiz)
$$;

-- ===================================================================== Quién puede contestar
-- Interna. Lo que ve la persona del cuestionario según su alcance, con la regla de F1 (has_access). De clase,
-- has_access a esa clase. De bloque o de materia, has_access a todas las clases que no son borrador (con su
-- bloque tampoco en borrador), y que haya al menos una. Un cuestionario en borrador no lo contesta un alumno
create or replace function public.quiz_user_can_take(p_user uuid, p_quiz uuid) returns boolean
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  q public.quizzes%rowtype;
begin
  if p_user is null or p_quiz is null then return false; end if;
  select * into q from public.quizzes z where z.id = p_quiz;
  if not found or q.status = 'draft' then return false; end if;
  if q.lesson_id is not null then
    return public.has_access(p_user, q.lesson_id);
  end if;
  return exists (
      select 1 from public.lessons l join public.blocks b on b.id = l.block_id
      where l.status <> 'draft' and b.status <> 'draft'
        and ((q.block_id is not null and b.id = q.block_id) or (q.subject_id is not null and b.subject_id = q.subject_id)))
    and not exists (
      select 1 from public.lessons l join public.blocks b on b.id = l.block_id
      where l.status <> 'draft' and b.status <> 'draft'
        and ((q.block_id is not null and b.id = q.block_id) or (q.subject_id is not null and b.subject_id = q.subject_id))
        and not public.has_access(p_user, l.id));
end;
$$;

-- ===================================================================== Disparadores
create or replace function public.quizzes_guard() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  if current_user in ('authenticated', 'anon') and not public.is_admin()
     and tg_op = 'UPDATE' and old.status <> 'draft'
     and (new.lesson_id is distinct from old.lesson_id or new.block_id is distinct from old.block_id
       or new.subject_id is distinct from old.subject_id) then
    raise exception 'Un cuestionario publicado no cambia de lugar. Pídele al admin que lo mueva' using errcode = '42501';
  end if;
  return new;
end;
$$;

-- question_count de quizzes sale de contar quiz_questions. Corre con los permisos del dueño porque nadie de la API
-- escribe esa columna
create or replace function public.quiz_questions_count_sync() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if tg_op in ('INSERT', 'UPDATE') then
    update public.quizzes z set question_count = (select count(*) from public.quiz_questions k where k.quiz_id = new.quiz_id)
      where z.id = new.quiz_id;
  end if;
  if tg_op = 'DELETE' or (tg_op = 'UPDATE' and old.quiz_id is distinct from new.quiz_id) then
    update public.quizzes z set question_count = (select count(*) from public.quiz_questions k where k.quiz_id = old.quiz_id)
      where z.id = old.quiz_id;
  end if;
  return null;
end;
$$;

drop trigger if exists quizzes_touch on public.quizzes;
create trigger quizzes_touch before update on public.quizzes
  for each row execute function public.catalog_touch_updated_at();
drop trigger if exists quiz_questions_touch on public.quiz_questions;
create trigger quiz_questions_touch before update on public.quiz_questions
  for each row execute function public.catalog_touch_updated_at();
drop trigger if exists quizzes_protect_published on public.quizzes;
create trigger quizzes_protect_published before update of status or delete on public.quizzes
  for each row execute function public.catalog_protect_published();
drop trigger if exists quizzes_scope_guard on public.quizzes;
create trigger quizzes_scope_guard before update on public.quizzes
  for each row execute function public.quizzes_guard();
drop trigger if exists quizzes_legacy_key_guard on public.quizzes;
create trigger quizzes_legacy_key_guard before insert or update of legacy_key on public.quizzes
  for each row execute function public.catalog_legacy_key_guard();
drop trigger if exists quiz_questions_legacy_key_guard on public.quiz_questions;
create trigger quiz_questions_legacy_key_guard before insert or update of legacy_key on public.quiz_questions
  for each row execute function public.catalog_legacy_key_guard();
drop trigger if exists quiz_questions_count_sync on public.quiz_questions;
create trigger quiz_questions_count_sync after insert or update of quiz_id or delete on public.quiz_questions
  for each row execute function public.quiz_questions_count_sync();

-- ===================================================================== Permisos de tabla
alter table public.quizzes enable row level security;
alter table public.quiz_questions enable row level security;
alter table public.quiz_attempts enable row level security;
alter table public.quiz_attempt_starts enable row level security;

revoke all on public.quizzes, public.quiz_questions, public.quiz_attempts, public.quiz_attempt_starts
  from public, anon, authenticated, service_role;

-- La vitrina. Sin legacy_key, que solo ve el servidor
grant select (id, lesson_id, block_id, subject_id, title, status, time_limit_seconds, question_count, position,
  created_at, updated_at) on public.quizzes to anon;
grant select (id, lesson_id, block_id, subject_id, title, status, time_limit_seconds, question_count, position,
  created_at, updated_at) on public.quizzes to authenticated;
-- Nadie de la API escribe question_count. legacy_key lo cierra un disparador a quien no es admin
grant insert (id, lesson_id, block_id, subject_id, title, status, time_limit_seconds, position, legacy_key)
  on public.quizzes to authenticated;
grant update (lesson_id, block_id, subject_id, title, status, time_limit_seconds, position, legacy_key)
  on public.quizzes to authenticated;
grant delete on public.quizzes to authenticated;
grant select, insert, update, delete on public.quizzes to service_role;

-- Las preguntas, solo el instructor dueño y el admin por la política. anon no tiene nada
grant select, insert, update, delete on public.quiz_questions to authenticated, service_role;

-- Intentos. Se leen, no se escriben. Los escribe submit_quiz_attempt como dueño de la tabla
grant select on public.quiz_attempts to authenticated, service_role;
grant select on public.quiz_attempt_starts to service_role;

-- ===================================================================== Políticas
-- La vitrina publicada. La subconsulta corre con las políticas del que lee, así solo se ve si su alcance se ve
drop policy if exists quizzes_select_anon on public.quizzes;
create policy quizzes_select_anon on public.quizzes for select to anon
  using (
    status = 'published' and (
      exists (select 1 from public.lessons l where l.id = quizzes.lesson_id)
      or exists (select 1 from public.blocks b where b.id = quizzes.block_id)
      or exists (select 1 from public.subjects s where s.id = quizzes.subject_id)
    )
  );
drop policy if exists quizzes_select on public.quizzes;
create policy quizzes_select on public.quizzes for select to authenticated
  using (
    (status = 'published' and (
      exists (select 1 from public.lessons l where l.id = quizzes.lesson_id)
      or exists (select 1 from public.blocks b where b.id = quizzes.block_id)
      or exists (select 1 from public.subjects s where s.id = quizzes.subject_id)
    ))
    or public.can_manage_quiz_scope(lesson_id, block_id, subject_id)
  );
drop policy if exists quizzes_manage on public.quizzes;
create policy quizzes_manage on public.quizzes for all to authenticated
  using (public.can_manage_quiz_scope(lesson_id, block_id, subject_id))
  with check (public.can_manage_quiz_scope(lesson_id, block_id, subject_id));

-- Lo protegido. Solo el instructor dueño y el admin. No hay política para alumnos ni para anon
drop policy if exists quiz_questions_manage on public.quiz_questions;
create policy quiz_questions_manage on public.quiz_questions for all to authenticated
  using (public.can_manage_quiz(quiz_id)) with check (public.can_manage_quiz(quiz_id));

drop policy if exists quiz_attempts_select on public.quiz_attempts;
create policy quiz_attempts_select on public.quiz_attempts for select to authenticated
  using (public.quiz_attempt_visible(user_id, quiz_id));

-- ===================================================================== Lista de la página de clase
-- Devuelve jsonb. Con ok falso trae solo reason (device o no_access). Con ok verdadero, los cuestionarios de la
-- clase, de su bloque y de su materia que esta persona puede abrir, con id, título, alcance, tiempo, número de
-- preguntas y estado. Quien administra la clase los ve todos, también en borrador
create or replace function public.lesson_quizzes(p_lesson uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  uid uuid := auth.uid();
  v_block uuid;
  v_subject uuid;
  v_staff boolean;
  v_items jsonb;
begin
  if uid is null then
    raise exception 'Se necesita una sesión para ver los cuestionarios' using errcode = '42501';
  end if;
  if p_lesson is null then
    return jsonb_build_object('ok', false, 'reason', 'no_access');
  end if;
  if not public.is_active_device() then
    return jsonb_build_object('ok', false, 'reason', 'device');
  end if;
  select b.id, b.subject_id into v_block, v_subject
    from public.lessons l join public.blocks b on b.id = l.block_id where l.id = p_lesson;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'no_access');
  end if;
  v_staff := public.can_manage_lesson(p_lesson);
  if not (v_staff or public.has_access(uid, p_lesson)) then
    return jsonb_build_object('ok', false, 'reason', 'no_access');
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', q.id, 'title', q.title,
      'scope', case when q.lesson_id is not null then 'lesson' when q.block_id is not null then 'block' else 'subject' end,
      'time_limit_seconds', q.time_limit_seconds, 'question_count', q.question_count, 'status', q.status)
    order by case when q.lesson_id is not null then 0 when q.block_id is not null then 1 else 2 end,
      q.position, q.title, q.id), '[]'::jsonb)
    into v_items
    from public.quizzes q
    where (q.lesson_id = p_lesson or q.block_id = v_block or q.subject_id = v_subject)
      and (public.can_manage_quiz(q.id) or public.quiz_user_can_take(uid, q.id));
  return jsonb_build_object('ok', true, 'items', v_items);
end;
$$;

-- ===================================================================== Las preguntas, sin la correcta
-- Devuelve jsonb. Con ok falso trae solo reason (device o no_access, y no_access sirve igual para un
-- cuestionario que no existe o está en borrador, para no dejar adivinar ids). Con ok verdadero trae el
-- cuestionario y sus preguntas con id, tipo, enunciado y opciones (id y texto), y graded, que dice si cuenta
-- para la nota (una pregunta de completar sin respuesta guardada no cuenta). Nunca la correcta ni la explicación.
-- Con tiempo límite abre el inicio del intento, o retoma el que sigue vigente, y devuelve attempt_id y los
-- segundos que quedan. No es stable porque escribe
create or replace function public.quiz_for_attempt(p_quiz uuid) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  uid uuid := auth.uid();
  q public.quizzes%rowtype;
  st public.quiz_attempt_starts%rowtype;
  v_staff boolean;
  v_questions jsonb;
  v_blank jsonb;
  v_left integer;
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

  select coalesce(jsonb_agg(jsonb_build_object(
      'id', k.id, 'kind', k.kind, 'prompt', k.prompt,
      'options', case when k.kind = 'true_false'
        then '[{"id": "true", "text": "Verdadero"}, {"id": "false", "text": "Falso"}]'::jsonb
        else k.options end,
      'graded', not (k.kind = 'fill_blank' and (k.correct is null or jsonb_typeof(k.correct) = 'null')))
    order by k.position, k.id), '[]'::jsonb)
    into v_questions
    from public.quiz_questions k where k.quiz_id = p_quiz;

  if q.time_limit_seconds is null then
    return jsonb_build_object('ok', true,
      'quiz', jsonb_build_object('id', q.id, 'title', q.title, 'time_limit_seconds', null),
      'attempt_id', null, 'seconds_left', null, 'questions', v_questions);
  end if;

  -- Un candado por persona y cuestionario, para que dos pestañas no abran dos inicios a la vez. Se suelta al
  -- terminar la transacción. submit_quiz_attempt toma el mismo
  perform pg_advisory_xact_lock(hashtextextended(uid::text || ':' || p_quiz::text, 0));

  -- Un inicio vencido que nunca se envió no se borra del récord. Se guarda como intento fuera de tiempo, sin
  -- respuestas y con nota cero, para que abandonar y volver a abrir no regale otro intento limpio. Va antes de
  -- abrir uno nuevo. El índice único de start_id lo hace repetible
  select coalesce(jsonb_agg(jsonb_build_object('question_id', k.id,
      'status', case when k.kind = 'fill_blank' and (k.correct is null or jsonb_typeof(k.correct) = 'null')
        then 'open' else 'unanswered' end) order by k.position, k.id), '[]'::jsonb)
    into v_blank from public.quiz_questions k where k.quiz_id = p_quiz;
  insert into public.quiz_attempts (quiz_id, user_id, start_id, staff, elapsed_seconds, late, answers, results,
      correct_count, graded_count, open_count, score)
    select p_quiz, uid, s.id, v_staff, floor(extract(epoch from (now() - s.started_at)))::integer, true,
      '{}'::jsonb, v_blank, 0,
      (select count(*)::integer from jsonb_array_elements(v_blank) e where e ->> 'status' = 'unanswered'),
      (select count(*)::integer from jsonb_array_elements(v_blank) e where e ->> 'status' = 'open'),
      case when exists (select 1 from jsonb_array_elements(v_blank) e where e ->> 'status' = 'unanswered') then 0 else null end
    from public.quiz_attempt_starts s
    where s.quiz_id = p_quiz and s.user_id = uid
      and s.started_at + make_interval(secs => q.time_limit_seconds + 30) <= now()
      and not exists (select 1 from public.quiz_attempts a where a.start_id = s.id)
    on conflict (start_id) where start_id is not null do nothing;

  -- Retoma el inicio abierto y vigente (sin envío y dentro del límite con su gracia). Si no hay, abre uno
  select * into st from public.quiz_attempt_starts s
    where s.quiz_id = p_quiz and s.user_id = uid
      and s.started_at + make_interval(secs => q.time_limit_seconds + 30) > now()
      and not exists (select 1 from public.quiz_attempts a where a.start_id = s.id)
    order by s.started_at desc limit 1;
  if not found then
    insert into public.quiz_attempt_starts (quiz_id, user_id) values (p_quiz, uid) returning * into st;
  end if;
  v_left := greatest(0, q.time_limit_seconds - floor(extract(epoch from (now() - st.started_at)))::integer);
  return jsonb_build_object('ok', true,
    'quiz', jsonb_build_object('id', q.id, 'title', q.title, 'time_limit_seconds', q.time_limit_seconds),
    'attempt_id', st.id, 'seconds_left', v_left, 'questions', v_questions);
end;
$$;

-- ===================================================================== Calificar
-- p_answers es un objeto con el id de cada pregunta contestada. El valor es el id de la opción (una correcta y
-- verdadero o falso, "true" o "false"), una lista de ids de opción (varias correctas) o el texto (completar).
-- Una pregunta sin contestar puede faltar o venir en null. Un id que no es de este cuestionario, una opción que
-- no existe o un valor de otra forma lanzan 22023 y no se guarda nada. Una llave que no es de una pregunta de este
-- cuestionario (por ejemplo una que el instructor quitó mientras se contestaba) se ignora. Devuelve jsonb. Con ok falso trae solo
-- reason (device, no_access, no_start, already_submitted o rate_limited). Con ok verdadero trae la nota y, por
-- pregunta, status (correct, incorrect, unanswered u open), la correcta y la explicación. La correcta de una
-- abierta es null. p_attempt es el attempt_id de quiz_for_attempt y se exige si hay tiempo límite
create or replace function public.submit_quiz_attempt(p_quiz uuid, p_answers jsonb, p_attempt uuid default null)
returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  uid uuid := auth.uid();
  q public.quizzes%rowtype;
  st public.quiz_attempt_starts%rowtype;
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
  v_status text;
  v_shown jsonb;
  v_results jsonb := '[]'::jsonb;
  v_saved jsonb := '[]'::jsonb;
  v_correct integer := 0;
  v_graded integer := 0;
  v_open integer := 0;
  v_late boolean := false;
  v_elapsed integer;
  v_score numeric;
  v_attempt uuid;
begin
  if uid is null then
    raise exception 'Se necesita una sesión para enviar un cuestionario' using errcode = '42501';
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
  if jsonb_typeof(v_answers) <> 'object' or char_length(v_answers::text) > 200000 then
    raise exception 'Las respuestas no tienen la forma esperada' using errcode = '22023';
  end if;

  -- Mismo candado que quiz_for_attempt, para que dos envíos juntos no se salten el tope ni el inicio
  perform pg_advisory_xact_lock(hashtextextended(uid::text || ':' || p_quiz::text, 0));

  -- Tope. La tabla no se puede limpiar, y llamar en bucle no debe hacerla crecer sin límite
  if (select count(*) from public.quiz_attempts a
      where a.user_id = uid and a.quiz_id = p_quiz and a.submitted_at > now() - interval '10 minutes') >= 20 then
    return jsonb_build_object('ok', false, 'reason', 'rate_limited');
  end if;

  if q.time_limit_seconds is not null then
    if p_attempt is null then
      return jsonb_build_object('ok', false, 'reason', 'no_start');
    end if;
    select * into st from public.quiz_attempt_starts s
      where s.id = p_attempt and s.quiz_id = p_quiz and s.user_id = uid;
    if not found then
      return jsonb_build_object('ok', false, 'reason', 'no_start');
    end if;
    if exists (select 1 from public.quiz_attempts a where a.start_id = st.id) then
      return jsonb_build_object('ok', false, 'reason', 'already_submitted');
    end if;
    v_elapsed := floor(extract(epoch from (now() - st.started_at)))::integer;
    v_late := v_elapsed > q.time_limit_seconds + 30;
  end if;

  -- La forma de las respuestas, antes de calificar nada. Cada llave es una pregunta de este cuestionario
  for v_key, v_val in select * from jsonb_each(v_answers) loop
    select * into k from public.quiz_questions z
      where z.quiz_id = p_quiz and z.id::text = v_key;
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
      if jsonb_typeof(v_val) <> 'array' or jsonb_array_length(v_val) > array_length(v_ids, 1) then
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

  for k in select * from public.quiz_questions z where z.quiz_id = p_quiz order by z.position, z.id loop
    v_val := v_clean -> k.id::text;
    v_shown := null;
    if k.kind = 'fill_blank' and (k.correct is null or jsonb_typeof(k.correct) = 'null') then
      -- Pregunta abierta. Se guarda lo que contestó y no se califica
      v_status := 'open';
      v_open := v_open + 1;
    else
      v_graded := v_graded + 1;
      v_shown := k.correct;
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
    v_results := v_results || jsonb_build_array(jsonb_build_object(
      'question_id', k.id, 'status', v_status, 'correct', v_shown, 'explanation', k.explanation));
    v_saved := v_saved || jsonb_build_array(jsonb_build_object('question_id', k.id, 'status', v_status));
  end loop;

  -- Un envío fuera de tiempo se guarda, pero no suma
  if v_late then v_correct := 0; end if;
  v_score := case when v_graded = 0 then null else round(100.0 * v_correct / v_graded, 2) end;

  -- Dos envíos del mismo inicio chocan en el índice único. El segundo no guarda nada y recibe already_submitted
  begin
    insert into public.quiz_attempts (quiz_id, user_id, start_id, staff, elapsed_seconds, late, answers, results,
        correct_count, graded_count, open_count, score)
      values (p_quiz, uid, st.id, v_staff, v_elapsed, v_late, v_clean, v_saved, v_correct, v_graded, v_open, v_score)
      returning id into v_attempt;
  exception when unique_violation then
    return jsonb_build_object('ok', false, 'reason', 'already_submitted');
  end;

  return jsonb_build_object('ok', true, 'attempt_id', v_attempt, 'score', v_score,
    'correct_count', v_correct, 'graded_count', v_graded, 'open_count', v_open, 'late', v_late,
    'results', v_results);
end;
$$;

-- ===================================================================== Permisos de las funciones
-- Supabase da execute a todos al crear una función. Aquí se cierra y se abre solo a quien toca. Las funciones de
-- las pantallas, solo a sesiones. Las ayudas internas, a nadie de la API. Las que usan las políticas, a authenticated
-- Los dos validadores los ejecuta quien escribe una pregunta, porque Postgres revisa el permiso de una función
-- dentro de un check al escribir. Son puras y no leen nada
revoke all on function public.quiz_question_valid(text, jsonb, jsonb) from public, anon, authenticated, service_role;
grant execute on function public.quiz_question_valid(text, jsonb, jsonb) to authenticated, service_role;
revoke all on function public.quiz_bias_tags_valid(jsonb) from public, anon, authenticated, service_role;
grant execute on function public.quiz_bias_tags_valid(jsonb) to authenticated, service_role;
revoke all on function public.quiz_norm_text(text) from public, anon, authenticated, service_role;
revoke all on function public.quiz_user_can_take(uuid, uuid) from public, anon, authenticated, service_role;
revoke all on function public.quizzes_guard() from public, anon, authenticated, service_role;
revoke all on function public.quiz_questions_count_sync() from public, anon, authenticated, service_role;
revoke all on function public.can_manage_quiz_scope(uuid, uuid, uuid) from public, anon, authenticated, service_role;
grant execute on function public.can_manage_quiz_scope(uuid, uuid, uuid) to authenticated;
revoke all on function public.can_manage_quiz(uuid) from public, anon, authenticated, service_role;
grant execute on function public.can_manage_quiz(uuid) to authenticated;
revoke all on function public.quiz_attempt_visible(uuid, uuid) from public, anon, authenticated, service_role;
grant execute on function public.quiz_attempt_visible(uuid, uuid) to authenticated;
revoke all on function public.lesson_quizzes(uuid) from public, anon, authenticated, service_role;
grant execute on function public.lesson_quizzes(uuid) to authenticated;
revoke all on function public.quiz_for_attempt(uuid) from public, anon, authenticated, service_role;
grant execute on function public.quiz_for_attempt(uuid) to authenticated;
revoke all on function public.submit_quiz_attempt(uuid, jsonb, uuid) from public, anon, authenticated, service_role;
grant execute on function public.submit_quiz_attempt(uuid, jsonb, uuid) to authenticated;
