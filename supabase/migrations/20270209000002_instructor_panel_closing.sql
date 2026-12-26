-- Cierre del panel del instructor (grupo g4). Cuatro arreglos de la base que van juntos porque tocan las mismas piezas:
-- borrar un cuestionario en borrador que probó el equipo, la transcripción y la duración al cambiar un video, y enviar un
-- cuestionario sin tiempo límite que se escondió mientras el alumno lo contestaba
--
-- Por qué
--   1. Un cuestionario en borrador que el instructor o el admin probaron ya no se podía borrar. instr_delete_quiz e
--      instr_delete rechazaban con has_attempts ante cualquier intento o inicio, también los del equipo. El editor
--      (instr_get_quiz) no los cuenta, así que dejaba ver el botón y después el servidor decía que no
--   2. Al cambiar el video de una parte, su transcripción seguía publicada con los tiempos del video anterior
--   3. Con varios videos la duración de la clase no se llenaba sola. Ricardo decidió que se sume cuando todas las partes
--      tienen su duración
--   4. Un cuestionario sin tiempo límite que se escondía a medio intento ya no se podía enviar. quiz_user_can_take solo
--      dejaba pasar el intento con tiempo que ya corría. Sin tiempo no quedaba constancia de cuándo lo abrió el alumno, y
--      la base no sabía cuándo se escondió
--
-- Qué cambia
--   - quiz_attempt_starts suma staff, que anota quiz_for_attempt al abrir el inicio, igual que submit_quiz_attempt lo
--     anota en el intento. Los inicios de antes lo tienen en null. Un inicio vencido que quiz_for_attempt guarda como
--     intento fuera de tiempo lleva el staff de su inicio, no el rol de hoy
--   - quiz_user_manages (interna) dice si una cuenta administra un cuestionario, con la regla de can_manage_quiz pero sin
--     auth.uid(). quiz_has_student_attempts (interna) dice si un cuestionario tiene intentos de alumnos. Cuentan los
--     quiz_attempts con staff en falso y los quiz_attempt_starts de alumno. Un inicio es del equipo si su intento enviado
--     es staff o si se abrió como staff. Solo un inicio de antes y sin enviar se juzga con el rol de hoy de la cuenta
--     (quiz_user_manages). Así un instructor que probó un borrador y después dejó de administrar el curso no lo frena
--   - instr_delete_quiz e instr_delete, con la misma firma y el mismo cuerpo, solo rechazan con has_attempts lo que es de
--     alumnos. Los intentos y los inicios del equipo no se borran. Se quedan, porque no tienen llave foránea y solo se
--     agregan
--   - lesson_transcripts suma video_changed. settle_lesson_video y restore_lesson_video, con la misma firma, regresan a
--     borrador y sin corregir la transcripción de la parte cuyo video cambió, y la marcan con video_changed.
--     instructor_lesson_transcript la devuelve. Guardar (instructor_save_lesson_transcript) o publicar
--     (instructor_publish_lesson_transcript) la quitan. Mismas firmas
--   - sync_lesson_video_seconds suma la duración de todas las partes de video cuando cada una tiene la suya, hasta 36,000
--     segundos. Si a alguna le falta, no toca la duración de la clase y la escribe el instructor. Se sigue llamando al
--     cambiar o al regresar un video
--   - quizzes suma hidden_at. La pone el disparador quizzes_hidden_at al esconder y la quita al volver a publicar, cambie
--     el estado quien lo cambie
--   - quiz_openings, tabla nueva que solo se agrega, guarda cuándo abrió un alumno un cuestionario publicado sin tiempo
--     límite. La escribe quiz_for_attempt, con la misma firma y la misma respuesta. Una apertura sin envío de la última
--     hora se reusa, para que recargar la página no llene la tabla. No va en quiz_attempt_starts a propósito. Esa es la
--     tabla del reloj, y si el instructor le pone tiempo límite después, quiz_for_attempt guardaría cada apertura vieja
--     como un intento fuera de tiempo con cero
--   - quiz_user_can_take, misma firma. De un cuestionario escondido sin tiempo límite deja pasar al alumno que lo abrió
--     antes de que se escondiera, hace menos de 24 horas y sin enviarlo después. Lo envía una vez y se le cierra. No abre
--     una apertura nueva. Lo demás queda igual que en 20270122000001_instructor_fixes.sql
--
-- Lo que no hace
--   - No edita ni borra intentos, inicios ni aperturas. No toca commission_ledger, credit_ledger ni accesos
--   - No cambia submit_quiz_attempt ni la regla del tiempo límite
--   - Un cuestionario que ya estaba escondido antes de aplicarla no tiene hidden_at y sigue cerrado al alumno, como hoy
--
-- Redefine, con la misma firma y los mismos permisos, quiz_for_attempt de 20261217000001_course_quizzes.sql,
-- instr_delete_quiz de 20261224000001_instructor_panel.sql, las tres del instructor de 20270106000001_lesson_transcripts.sql,
-- instr_delete de 20270118000003_admin_people_and_lesson_delete.sql, quiz_user_can_take de
-- 20270122000001_instructor_fixes.sql y sync_lesson_video_seconds, settle_lesson_video y restore_lesson_video de
-- 20270202000001_video_swap_when_ready.sql. Si alguna de esas se vuelve a correr, después va esta
--
-- Va antes que la página. Mientras no se aplica, la página sigue funcionando. El editor de la transcripción no avisa del
-- video nuevo, borrar un borrador probado sigue contestando has_attempts y el cuestionario escondido sigue cerrado
--
-- Es idempotente. Agrega tres columnas, una tabla, un disparador y funciones, y repone sus permisos. No borra datos

-- ===================================================================== Requisitos
-- Lo que se redefine aquí llama a estas piezas. Sobre una base atrasada plpgsql no avisa hasta que alguien usa la función,
-- por eso se revisa antes de crear nada
do $requisitos$
declare
  v_missing text[];
begin
  select array_agg(x.name order by x.name) into v_missing from (
    select 'public.' || f as name from unnest(array[
      'instr_gate()', 'instr_deny()', 'instr_fail(text, text)', 'instr_audit(uuid, text, text, uuid)',
      'instr_subject_of(text, uuid)', 'instr_lesson_history(uuid)', 'log_course_action(text, uuid, text, jsonb)',
      'instr_user_manages_lesson(uuid, uuid)', 'can_manage_quiz(uuid)', 'can_manage_subject(uuid)',
      'can_manage_block(uuid)', 'can_manage_lesson(uuid)', 'is_admin()', 'is_active_device()', 'has_access(uuid, uuid)',
      'lesson_transcript_clean(jsonb)', 'lesson_playback_log_append_only()',
      'settle_lesson_video(uuid, uuid, text, integer, boolean)', 'restore_lesson_video(uuid, uuid, integer, text)',
      'sync_lesson_video_seconds(uuid)', 'quiz_user_can_take(uuid, uuid)', 'quiz_for_attempt(uuid)'
    ]) as f
    where to_regprocedure('public.' || f) is null
    union all
    select 'public.' || t from unnest(array[
      'quizzes', 'quiz_questions', 'quiz_attempts', 'quiz_attempt_starts', 'lesson_transcripts', 'lesson_video_jobs',
      'lesson_assets', 'lesson_file_cleanup', 'user_roles'
    ]) as t
    where to_regclass('public.' || t) is null
  ) x;
  if v_missing is not null then
    raise exception 'No se instaló el cierre del panel del instructor. A esta base le falta %',
      array_to_string(v_missing, ', ')
      using hint = 'Aplica primero las migraciones anteriores, hasta 20270208000001_course_deletion.sql';
  end if;
end
$requisitos$;

-- ===================================================================== 1. Borrar un borrador que probó el equipo
-- La regla de can_manage_quiz para una cuenta dada. Admin o dueño, o el instructor del curso del cuestionario. Es para
-- saber de quién es un inicio, así que no usa auth.uid()
create or replace function public.quiz_user_manages(p_user uuid, p_quiz uuid) returns boolean
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_role text;
begin
  if p_user is null or p_quiz is null then return false; end if;
  select coalesce((select ur.role::text from public.user_roles ur where ur.user_id = p_user), 'student') into v_role;
  return v_role in ('admin', 'owner')
    or (v_role = 'instructor' and exists (
      select 1 from public.subjects s
      where s.id = public.instr_subject_of('quiz', p_quiz) and s.instructor_id = p_user));
end;
$$;

-- Si se abrió como staff, igual que en quiz_attempts. Lo anota quiz_for_attempt (abajo). null en los de antes
alter table public.quiz_attempt_starts add column if not exists staff boolean;

-- Si un cuestionario tiene intentos de alumnos. Los del equipo no cuentan, igual que en instr_get_quiz e
-- instr_save_question. Un intento lo dice con staff. Un inicio es del equipo si su intento enviado es staff o si se abrió
-- como staff, aunque esa cuenta ya no administre el curso. Solo el que se abrió antes de esta migración y nunca se envió
-- se juzga con el rol de hoy
create or replace function public.quiz_has_student_attempts(p_quiz uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.quiz_attempts t where t.quiz_id = p_quiz and not t.staff)
    or exists (
      select 1 from public.quiz_attempt_starts t
      where t.quiz_id = p_quiz
        and not exists (select 1 from public.quiz_attempts a where a.start_id = t.id and a.staff)
        and not coalesce(t.staff, public.quiz_user_manages(t.user_id, p_quiz)))
$$;

-- Definición anterior en 20261224000001_instructor_panel.sql. Solo cambia la revisión de intentos
create or replace function public.instr_delete_quiz(p_quiz uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_status text;
begin
  perform public.instr_gate();
  if p_quiz is null or not public.can_manage_quiz(p_quiz) then
    perform public.instr_deny();
  end if;
  select z.status into v_status from public.quizzes z where z.id = p_quiz for update;
  if v_status is null then
    perform public.instr_deny();
  end if;
  if v_status <> 'draft' then
    perform public.instr_fail('Lo publicado no se borra. Para sacarlo de la vitrina se esconde', 'not_draft');
  end if;
  if public.quiz_has_student_attempts(p_quiz) then
    perform public.instr_fail('Este cuestionario ya tiene intentos y no se borra', 'has_attempts');
  end if;
  perform public.instr_audit(auth.uid(), 'delete_quiz', 'quiz', p_quiz);
  delete from public.quizzes where id = p_quiz;
end;
$$;

-- Definición anterior en 20270118000003_admin_people_and_lesson_delete.sql. Solo cambia la revisión de intentos de los
-- cuestionarios que lleva dentro
create or replace function public.instr_delete(p_kind text, p_id uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_status text;
  v_history jsonb;
  v_subject uuid;
begin
  perform public.instr_gate();
  if coalesce(p_kind not in ('subject', 'block', 'lesson'), true) or p_id is null then
    perform public.instr_fail('Datos no válidos', 'invalid');
  end if;
  if p_kind = 'subject' then
    if not public.can_manage_subject(p_id) then perform public.instr_deny(); end if;
    select s.status into v_status from public.subjects s where s.id = p_id for update;
  elsif p_kind = 'block' then
    if not public.can_manage_block(p_id) then perform public.instr_deny(); end if;
    select b.status into v_status from public.blocks b where b.id = p_id for update;
  else
    if not public.can_manage_lesson(p_id) then perform public.instr_deny(); end if;
    select l.status into v_status from public.lessons l where l.id = p_id for update;
  end if;
  if v_status is null then
    perform public.instr_deny();
  end if;
  if p_kind = 'lesson' and v_status in ('published', 'hidden') then
    v_history := public.instr_lesson_history(p_id);
    if (v_history ->> 'open_order')::boolean then
      perform public.instr_fail('Alguien está pagando esta clase en este momento. Espera a que termine su pago',
        'has_open_order');
    end if;
    if (v_history ->> 'students')::integer > 0 and not public.is_admin() then
      perform public.instr_fail(
        'Esta clase tiene alumnos con acceso vigente. Escóndela o pídele al administrador que la elimine',
        'has_students');
    end if;
    -- Queda en la bitácora siempre, lo haga el instructor dueño o el administrador. El renglón apunta al instructor
    -- del curso, para que salga en su historial de Personas, y no lleva correo ni nombre de nadie
    v_subject := public.instr_subject_of('lesson', p_id);
    perform public.log_course_action('lesson_archived',
      (select s.instructor_id from public.subjects s where s.id = v_subject), p_id::text,
      jsonb_build_object('subject', v_subject, 'status', v_status,
        'students', (v_history ->> 'students')::integer, 'by_admin', public.is_admin()));
    -- Deja de venderse y de ser muestra. Nada se borra, así que su historia queda completa
    update public.products set visible = false where lesson_id = p_id and visible;
    update public.lessons set status = 'archived', is_free_sample = false where id = p_id;
    return;
  end if;
  if v_status not in ('draft', 'pending') then
    perform public.instr_fail('Lo publicado no se borra. Para sacarlo de la vitrina se esconde', 'not_draft');
  end if;
  perform public.instr_audit(auth.uid(), 'delete', p_kind, p_id);
  if (p_kind = 'subject' and (
        exists (select 1 from public.blocks b where b.subject_id = p_id and b.status in ('published', 'hidden'))
        or exists (select 1 from public.lessons l join public.blocks b on b.id = l.block_id
                   where b.subject_id = p_id and l.status in ('published', 'hidden'))))
     or (p_kind = 'block' and exists (select 1 from public.lessons l where l.block_id = p_id and l.status in ('published', 'hidden'))) then
    perform public.instr_fail('Hay contenido publicado debajo. Primero se esconde', 'has_published_below');
  end if;
  if (p_kind = 'subject' and exists (select 1 from public.lessons l join public.blocks b on b.id = l.block_id
                                     where b.subject_id = p_id and l.status = 'archived'))
     or (p_kind = 'block' and exists (select 1 from public.lessons l where l.block_id = p_id and l.status = 'archived')) then
    perform public.instr_fail('Aquí hay clases eliminadas que conservan su historial, así que esto no se borra',
      'has_archived_below');
  end if;
  if exists (
       select 1 from public.products pr
       where (p_kind = 'subject' and (pr.subject_id = p_id
                or pr.block_id in (select b.id from public.blocks b where b.subject_id = p_id)
                or pr.lesson_id in (select l.id from public.lessons l join public.blocks b on b.id = l.block_id where b.subject_id = p_id)))
          or (p_kind = 'block' and (pr.block_id = p_id
                or pr.lesson_id in (select l.id from public.lessons l where l.block_id = p_id)))
          or (p_kind = 'lesson' and pr.lesson_id = p_id)
     ) then
    perform public.instr_fail('Esto ya tiene un producto a la venta. Pídele al admin que lo quite', 'has_product');
  end if;
  if exists (
       select 1 from public.quizzes z
       where ((p_kind = 'subject' and (z.subject_id = p_id
                or z.block_id in (select b.id from public.blocks b where b.subject_id = p_id)
                or z.lesson_id in (select l.id from public.lessons l join public.blocks b on b.id = l.block_id where b.subject_id = p_id)))
          or (p_kind = 'block' and (z.block_id = p_id
                or z.lesson_id in (select l.id from public.lessons l where l.block_id = p_id)))
          or (p_kind = 'lesson' and z.lesson_id = p_id))
         and public.quiz_has_student_attempts(z.id)
     ) then
    perform public.instr_fail('Un cuestionario de aquí ya tiene intentos y no se borra', 'has_attempts');
  end if;
  if exists (
       select 1 from public.access_grants g
       where (p_kind = 'subject' and (g.subject_id = p_id
                or g.block_id in (select b.id from public.blocks b where b.subject_id = p_id)
                or g.lesson_id in (select l.id from public.lessons l join public.blocks b on b.id = l.block_id where b.subject_id = p_id)))
          or (p_kind = 'block' and (g.block_id = p_id
                or g.lesson_id in (select l.id from public.lessons l where l.block_id = p_id)))
          or (p_kind = 'lesson' and g.lesson_id = p_id)
     ) then
    perform public.instr_fail('Alguien tiene acceso dado a esto. Pídele al admin que lo revise', 'has_access');
  end if;
  -- Los archivos de lo borrado quedan pendientes de limpiar en el cubo. Los vacía lesson-file-upload (sweep)
  insert into public.lesson_file_cleanup (path)
    select a.storage_path from public.lesson_assets a
    where a.storage_path is not null and a.kind in ('pdf', 'image') and a.lesson_id in (
      select l.id from public.lessons l join public.blocks b on b.id = l.block_id
      where (p_kind = 'subject' and b.subject_id = p_id) or (p_kind = 'block' and b.id = p_id)
         or (p_kind = 'lesson' and l.id = p_id))
    on conflict do nothing;
  if p_kind = 'subject' then
    delete from public.subjects where id = p_id;
  elsif p_kind = 'block' then
    delete from public.blocks where id = p_id;
  else
    delete from public.lessons where id = p_id;
  end if;
end;
$$;

-- ===================================================================== 2. El video cambia y la transcripción se revisa
alter table public.lesson_transcripts add column if not exists video_changed boolean not null default false;

-- La transcripción de esa parte deja de verse, queda sin corregir y avisa que el video cambió. Sin transcripción no hace
-- nada. Solo la llaman settle_lesson_video y restore_lesson_video
create or replace function public.lesson_transcript_video_changed(p_user uuid, p_lesson uuid, p_part integer)
returns void
language sql security definer set search_path = public, pg_temp as $$
  update public.lesson_transcripts t set
    published = false,
    published_at = null,
    corrected = false,
    video_changed = true,
    updated_at = now(),
    updated_by = coalesce(p_user, t.updated_by)
  where t.lesson_id = p_lesson and t.part = p_part
$$;

-- ===================================================================== 3. La duración de la clase
-- Definición anterior en 20270202000001_video_swap_when_ready.sql. Antes solo con un video. Ahora la suma de todas las
-- partes de video, si cada una tiene su duración. Si a alguna le falta, la pone quien administra la clase. Más de 600
-- minutos es lo que no acepta la pantalla, así que una suma así no se copia. Solo la llaman las dos funciones de abajo
create or replace function public.sync_lesson_video_seconds(p_lesson uuid) returns void
language sql security definer set search_path = public, pg_temp as $$
  update public.lessons l set duration_seconds = v.seconds
  from (
    select sum(a.duration_seconds) as seconds from public.lesson_assets a
    where a.lesson_id = p_lesson and a.kind = 'video'
    having count(*) = count(a.duration_seconds) and min(a.duration_seconds) >= 1
  ) v
  where l.id = p_lesson and v.seconds between 1 and 36000 and l.duration_seconds is distinct from v.seconds
$$;

-- Definiciones anteriores en 20270202000001_video_swap_when_ready.sql. Mismo cuerpo, y al poner el video nuevo o regresar
-- al anterior marcan la transcripción de esa parte
create or replace function public.settle_lesson_video(
  p_user uuid, p_job uuid, p_outcome text, p_seconds integer default null, p_confirm boolean default false
) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_job public.lesson_video_jobs%rowtype;
  v_asset public.lesson_assets%rowtype;
  v_seconds integer := nullif(greatest(coalesce(p_seconds, 0), 0), 0);
  v_confirm boolean := coalesce(p_confirm, false);
begin
  select * into v_job from public.lesson_video_jobs j where j.id = p_job;
  if not found then
    raise exception 'Esa subida no existe' using errcode = '22023', hint = 'not_found';
  end if;
  if not public.instr_user_manages_lesson(p_user, v_job.lesson_id) then
    raise exception 'No puedes administrar esa clase' using errcode = '42501';
  end if;
  if p_outcome is null or p_outcome not in ('ready', 'failed', 'canceled') then
    raise exception 'Resultado no válido' using errcode = '22023';
  end if;
  perform 1 from public.lessons l where l.id = v_job.lesson_id for update;
  select * into v_job from public.lesson_video_jobs j where j.id = p_job for update;

  if p_outcome in ('failed', 'canceled') then
    if v_job.status not in ('processing', 'review', 'failed') then
      return v_job.status;
    end if;
    update public.lesson_video_jobs j set status = p_outcome, settled_by = p_user, updated_at = now()
      where j.id = p_job;
    return p_outcome;
  end if;

  if v_job.status = 'live' then
    return 'live';
  end if;
  if v_job.status in ('canceled', 'replaced') or (v_job.status = 'reverted' and not v_confirm) then
    return v_job.status;
  end if;
  if v_job.status = 'reverted' and v_seconds is null then
    return 'reverted';
  end if;
  -- Muchas duraciones guardadas están redondeadas al minuto. Se perdona minuto y medio, o el 3 por ciento si es más
  if v_seconds is null or (
    not v_confirm and v_job.expected_seconds is not null
    and abs(v_seconds - v_job.expected_seconds) > greatest(90, v_job.expected_seconds * 0.03)
  ) then
    update public.lesson_video_jobs j
      set status = 'review', measured_seconds = v_seconds, updated_at = now()
      where j.id = p_job;
    return 'review';
  end if;

  select * into v_asset from public.lesson_assets a
    where a.lesson_id = v_job.lesson_id and a.kind = 'video' and a.part = v_job.part for update;
  update public.lesson_video_jobs j set status = 'replaced', updated_at = now()
    where j.lesson_id = v_job.lesson_id and j.part = v_job.part and j.status = 'live';
  if v_asset.id is null then
    insert into public.lesson_assets (lesson_id, kind, part, title, bunny_video_id, duration_seconds)
      values (v_job.lesson_id, 'video', v_job.part, v_job.title, v_job.bunny_video_id, v_seconds);
  else
    update public.lesson_assets a set
      bunny_video_id = v_job.bunny_video_id,
      title = case when v_job.title <> '' then v_job.title else a.title end,
      duration_seconds = v_seconds,
      updated_at = now()
      where a.id = v_asset.id;
  end if;
  update public.lesson_video_jobs j set
    status = 'live',
    measured_seconds = v_seconds,
    previous_bunny_video_id = v_asset.bunny_video_id,
    previous_seconds = v_asset.duration_seconds,
    settled_by = p_user,
    updated_at = now()
    where j.id = p_job;
  -- La transcripción de esta parte tiene los tiempos del video anterior
  perform public.lesson_transcript_video_changed(p_user, v_job.lesson_id, v_job.part);
  perform public.sync_lesson_video_seconds(v_job.lesson_id);
  return 'live';
end;
$$;

create or replace function public.restore_lesson_video(
  p_user uuid, p_lesson uuid, p_part integer, p_previous text default null
) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_job public.lesson_video_jobs%rowtype;
  v_asset public.lesson_assets%rowtype;
  v_seconds integer;
begin
  if not public.instr_user_manages_lesson(p_user, p_lesson) then
    raise exception 'No puedes administrar esa clase' using errcode = '42501';
  end if;
  perform 1 from public.lessons l where l.id = p_lesson for update;
  select * into v_job from public.lesson_video_jobs j
    where j.lesson_id = p_lesson and j.part = p_part and j.status = 'live' for update;
  select * into v_asset from public.lesson_assets a
    where a.lesson_id = p_lesson and a.kind = 'video' and a.part = p_part for update;
  if v_asset.id is null or v_asset.bunny_video_id is null then
    raise exception 'Ese video no tiene un cambio que regresar' using errcode = '22023', hint = 'nothing_to_restore';
  end if;
  if p_previous is null then
    if v_asset.youtube_id is null then
      raise exception 'Ese video no viene de YouTube' using errcode = '22023', hint = 'no_previous';
    end if;
    -- La duración que tenía cuando se veía desde YouTube, que guardó la última subida que lo reemplazó
    select j.previous_seconds into v_seconds from public.lesson_video_jobs j
      where j.lesson_id = p_lesson and j.part = p_part and j.previous_bunny_video_id is null
        and j.status in ('live', 'reverted', 'replaced')
      order by j.seq desc limit 1;
  else
    if v_job.id is null or v_asset.bunny_video_id is distinct from v_job.bunny_video_id
       or v_job.previous_bunny_video_id is distinct from p_previous then
      raise exception 'Ese video no tiene un cambio que regresar' using errcode = '22023', hint = 'nothing_to_restore';
    end if;
    v_seconds := v_job.previous_seconds;
  end if;
  update public.lesson_assets a set
    bunny_video_id = p_previous,
    duration_seconds = v_seconds,
    updated_at = now()
    where a.id = v_asset.id;
  update public.lesson_video_jobs j set status = 'reverted', settled_by = p_user, updated_at = now()
    where j.id = v_job.id;
  -- El de Bunny que vuelve a verse recupera su lugar
  update public.lesson_video_jobs j set status = 'live', updated_at = now()
    where j.lesson_id = p_lesson and j.part = p_part and j.status = 'replaced'
      and j.bunny_video_id = p_previous;
  -- La transcripción de esta parte tiene los tiempos del video que se quitó
  perform public.lesson_transcript_video_changed(p_user, p_lesson, p_part);
  perform public.sync_lesson_video_seconds(p_lesson);
  return 'reverted';
end;
$$;

-- ===================================================================== 4. La transcripción del editor
-- Definiciones anteriores en 20270106000001_lesson_transcripts.sql. Mismo cuerpo. La lectura devuelve video_changed,
-- guardar la quita siempre y publicar la quita
create or replace function public.instructor_lesson_transcript(p_lesson uuid, p_part integer)
returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  r public.lesson_transcripts%rowtype;
begin
  perform public.instr_gate();
  if p_lesson is null or not public.can_manage_lesson(p_lesson) then
    perform public.instr_deny();
  end if;
  perform 1 from public.lessons l where l.id = p_lesson;
  if not found then
    perform public.instr_deny();
  end if;
  if p_part is null or p_part not between 1 and 20 then
    perform public.instr_fail('La parte debe ir de 1 a 20', 'invalid_part');
  end if;
  select * into r from public.lesson_transcripts t where t.lesson_id = p_lesson and t.part = p_part;
  if not found then
    return null;
  end if;
  return jsonb_build_object(
    'lesson_id', r.lesson_id,
    'part', r.part,
    'segments', r.segments,
    'source', r.source,
    'corrected', r.corrected,
    'published', r.published,
    'published_at', r.published_at,
    'updated_at', r.updated_at,
    'video_changed', r.video_changed
  );
end;
$$;

create or replace function public.instructor_save_lesson_transcript(
  p_lesson uuid, p_part integer, p_segments jsonb, p_source text
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_source text := btrim(coalesce(p_source, ''));
  v_segments jsonb;
  r public.lesson_transcripts%rowtype;
begin
  perform public.instr_gate();
  if p_lesson is null or not public.can_manage_lesson(p_lesson) then
    perform public.instr_deny();
  end if;
  -- Bloquea la clase, así dos guardados de la misma parte no chocan al crear la fila
  perform 1 from public.lessons l where l.id = p_lesson for update;
  if not found then
    perform public.instr_deny();
  end if;
  if p_part is null or p_part not between 1 and 20 then
    perform public.instr_fail('La parte debe ir de 1 a 20', 'invalid_part');
  end if;
  if v_source not in ('upload', 'auto', 'edit') then
    perform public.instr_fail('El origen debe ser upload, auto o edit', 'invalid_source');
  end if;
  v_segments := public.lesson_transcript_clean(p_segments);
  perform public.instr_audit(auth.uid(), 'save_transcript', 'lesson', p_lesson);

  if v_source = 'edit' then
    -- La corrección. Sin transcripción previa nace como subida a mano, en borrador
    insert into public.lesson_transcripts (lesson_id, part, segments, source, corrected, published, updated_by)
      values (p_lesson, p_part, v_segments, 'upload', true, false, auth.uid())
    on conflict (lesson_id, part) do update
      set segments = excluded.segments,
          corrected = true,
          video_changed = false,
          updated_at = now(),
          updated_by = excluded.updated_by;
  else
    insert into public.lesson_transcripts (lesson_id, part, segments, source, corrected, published, updated_by)
      values (p_lesson, p_part, v_segments, v_source, false, false, auth.uid())
    on conflict (lesson_id, part) do update
      set segments = excluded.segments,
          source = excluded.source,
          corrected = false,
          published = false,
          published_at = null,
          video_changed = false,
          updated_at = now(),
          updated_by = excluded.updated_by;
  end if;

  select * into r from public.lesson_transcripts t where t.lesson_id = p_lesson and t.part = p_part;
  return jsonb_build_object(
    'lesson_id', r.lesson_id,
    'part', r.part,
    'segment_count', jsonb_array_length(r.segments),
    'source', r.source,
    'corrected', r.corrected,
    'published', r.published,
    'published_at', r.published_at,
    'updated_at', r.updated_at,
    'video_changed', r.video_changed
  );
end;
$$;

create or replace function public.instructor_publish_lesson_transcript(
  p_lesson uuid, p_part integer, p_publish boolean
) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  r public.lesson_transcripts%rowtype;
begin
  perform public.instr_gate();
  if p_lesson is null or not public.can_manage_lesson(p_lesson) then
    perform public.instr_deny();
  end if;
  perform 1 from public.lessons l where l.id = p_lesson;
  if not found then
    perform public.instr_deny();
  end if;
  if p_part is null or p_part not between 1 and 20 then
    perform public.instr_fail('La parte debe ir de 1 a 20', 'invalid_part');
  end if;
  if p_publish is null then
    perform public.instr_fail('Falta decir si se publica o no', 'invalid');
  end if;
  select * into r from public.lesson_transcripts t
    where t.lesson_id = p_lesson and t.part = p_part for update;
  if not found then
    perform public.instr_fail('Esta parte todavía no tiene transcripción guardada', 'no_transcript');
  end if;
  if r.published = p_publish then
    return false;
  end if;
  perform public.instr_audit(auth.uid(),
    case when p_publish then 'publish_transcript' else 'unpublish_transcript' end, 'lesson', p_lesson);
  -- Publicarla es el sí del instructor a la transcripción con el video nuevo
  update public.lesson_transcripts
    set published = p_publish,
        published_at = case when p_publish then now() else null end,
        video_changed = case when p_publish then false else video_changed end,
        updated_at = now(),
        updated_by = auth.uid()
    where lesson_id = p_lesson and part = p_part;
  return true;
end;
$$;

-- ===================================================================== 5. El cuestionario escondido a medio intento
-- Cuándo se escondió. null si no está escondido, o si ya lo estaba antes de esta migración
alter table public.quizzes add column if not exists hidden_at timestamptz;

-- Pone hidden_at al esconder y la quita al salir de escondido. Va en un disparador para que valga lo mismo desde el panel
-- (instr_set_quiz_status) que desde cualquier otra escritura del estado. Al crear uno ya escondido respeta la fecha que
-- traiga
create or replace function public.quizzes_hidden_at() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  if tg_op = 'INSERT' then
    new.hidden_at := case when new.status = 'hidden' then coalesce(new.hidden_at, now()) end;
  elsif new.status is distinct from old.status then
    new.hidden_at := case when new.status = 'hidden' then now() end;
  end if;
  return new;
end;
$$;
drop trigger if exists quizzes_hidden_at on public.quizzes;
create trigger quizzes_hidden_at before insert or update of status on public.quizzes
  for each row execute function public.quizzes_hidden_at();

-- Cuándo abrió un alumno un cuestionario publicado sin tiempo límite. Solo se agrega. Sin llaves foráneas a propósito, como
-- quiz_attempt_starts, para que borrar una cuenta o un cuestionario no arrastre la evidencia. Nadie de la API la lee ni la
-- escribe. La escribe quiz_for_attempt y la lee quiz_user_can_take
create table if not exists public.quiz_openings (
  id uuid primary key default gen_random_uuid(),
  quiz_id uuid not null,
  user_id uuid not null,
  opened_at timestamptz not null default now()
);
create index if not exists quiz_openings_user_quiz on public.quiz_openings (user_id, quiz_id, opened_at desc);
alter table public.quiz_openings enable row level security;
revoke all on public.quiz_openings from public, anon, authenticated, service_role;
grant select on public.quiz_openings to service_role;
drop trigger if exists quiz_openings_append_only on public.quiz_openings;
create trigger quiz_openings_append_only before update or delete on public.quiz_openings
  for each row execute function public.lesson_playback_log_append_only();
drop trigger if exists quiz_openings_no_truncate on public.quiz_openings;
create trigger quiz_openings_no_truncate before truncate on public.quiz_openings
  for each statement execute function public.lesson_playback_log_append_only();

-- Definición anterior en 20261217000001_course_quizzes.sql. Mismo cuerpo y misma respuesta. Sin tiempo límite deja la
-- apertura del alumno en quiz_openings. Con tiempo anota en el inicio si lo abre el equipo, y un inicio vencido se
-- guarda como intento con ese mismo staff, no con el rol de hoy (quiz_has_student_attempts)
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
    -- La apertura del alumno, para que pueda enviarlo si lo esconden mientras contesta (quiz_user_can_take). Solo de lo
    -- publicado y solo de alumnos. Una apertura de la última hora sin envío después se reusa. Mismo candado que abajo
    if not v_staff and q.status = 'published' then
      perform pg_advisory_xact_lock(hashtextextended(uid::text || ':' || p_quiz::text, 0));
      if not exists (
        select 1 from public.quiz_openings o
        where o.quiz_id = p_quiz and o.user_id = uid and o.opened_at > now() - interval '1 hour'
          and not exists (
            select 1 from public.quiz_attempts a
            where a.quiz_id = p_quiz and a.user_id = uid and a.submitted_at >= o.opened_at)
      ) then
        insert into public.quiz_openings (quiz_id, user_id) values (p_quiz, uid);
      end if;
    end if;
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
    select p_quiz, uid, s.id, coalesce(s.staff, v_staff),
      floor(extract(epoch from (now() - s.started_at)))::integer, true, '{}'::jsonb, v_blank, 0,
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
    insert into public.quiz_attempt_starts (quiz_id, user_id, staff) values (p_quiz, uid, v_staff) returning * into st;
  end if;
  v_left := greatest(0, q.time_limit_seconds - floor(extract(epoch from (now() - st.started_at)))::integer);
  return jsonb_build_object('ok', true,
    'quiz', jsonb_build_object('id', q.id, 'title', q.title, 'time_limit_seconds', q.time_limit_seconds),
    'attempt_id', st.id, 'seconds_left', v_left, 'questions', v_questions);
end;
$$;

-- Definición anterior en 20270122000001_instructor_fixes.sql. Cambia solo lo escondido sin tiempo límite. Pasa quien lo
-- abrió antes de que se escondiera, hace menos de 24 horas y sin enviarlo después. Como no abre aperturas nuevas en un
-- escondido, al enviarlo se le cierra
create or replace function public.quiz_user_can_take(p_user uuid, p_quiz uuid) returns boolean
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  q public.quizzes%rowtype;
begin
  if p_user is null or p_quiz is null then return false; end if;
  select * into q from public.quizzes z where z.id = p_quiz;
  if not found or q.status = 'draft' then return false; end if;
  if q.status <> 'published' then
    if q.time_limit_seconds is null then
      if q.hidden_at is null or not exists (
        select 1 from public.quiz_openings o
        where o.quiz_id = p_quiz and o.user_id = p_user
          and o.opened_at <= q.hidden_at
          and o.opened_at > now() - interval '24 hours'
          and not exists (
            select 1 from public.quiz_attempts a
            where a.quiz_id = p_quiz and a.user_id = p_user and a.submitted_at >= o.opened_at)
      ) then
        return false;
      end if;
    elsif not exists (
      select 1 from public.quiz_attempt_starts s
      where s.quiz_id = p_quiz and s.user_id = p_user
        and s.started_at + make_interval(secs => q.time_limit_seconds + 30) > now()
        and not exists (select 1 from public.quiz_attempts a where a.start_id = s.id)
    ) then
      return false;
    end if;
  end if;
  if q.lesson_id is not null then
    return public.has_access(p_user, q.lesson_id);
  end if;
  return exists (
      select 1 from public.lessons l join public.blocks b on b.id = l.block_id
      where l.status in ('published', 'hidden') and b.status in ('published', 'hidden')
        and ((q.block_id is not null and b.id = q.block_id) or (q.subject_id is not null and b.subject_id = q.subject_id)))
    and not exists (
      select 1 from public.lessons l join public.blocks b on b.id = l.block_id
      where l.status in ('published', 'hidden') and b.status in ('published', 'hidden')
        and ((q.block_id is not null and b.id = q.block_id) or (q.subject_id is not null and b.subject_id = q.subject_id))
        and not public.has_access(p_user, l.id));
end;
$$;

-- ===================================================================== Permisos de las funciones
-- Supabase da execute a todos al crear una función. Aquí se repone lo que ya tenían y se cierran las nuevas
-- Internas y disparadores. Nadie las llama por la API
revoke all on function public.quiz_user_manages(uuid, uuid) from public, anon, authenticated, service_role;
revoke all on function public.quiz_has_student_attempts(uuid) from public, anon, authenticated, service_role;
revoke all on function public.lesson_transcript_video_changed(uuid, uuid, integer)
  from public, anon, authenticated, service_role;
revoke all on function public.sync_lesson_video_seconds(uuid) from public, anon, authenticated, service_role;
revoke all on function public.quizzes_hidden_at() from public, anon, authenticated, service_role;
revoke all on function public.quiz_user_can_take(uuid, uuid) from public, anon, authenticated, service_role;
-- Con sesión. Cada una revisa por dentro quién llama
do $$
declare
  f text;
begin
  foreach f in array array[
    'instr_delete_quiz(uuid)', 'instr_delete(text, uuid)', 'instructor_lesson_transcript(uuid, integer)',
    'instructor_save_lesson_transcript(uuid, integer, jsonb, text)',
    'instructor_publish_lesson_transcript(uuid, integer, boolean)', 'quiz_for_attempt(uuid)'
  ] loop
    execute format('revoke all on function public.%s from public, anon, authenticated, service_role', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
-- Del servidor, con su llave. Revisan por dentro que la cuenta administre la clase
revoke all on function public.settle_lesson_video(uuid, uuid, text, integer, boolean)
  from public, anon, authenticated, service_role;
grant execute on function public.settle_lesson_video(uuid, uuid, text, integer, boolean) to service_role;
revoke all on function public.restore_lesson_video(uuid, uuid, integer, text)
  from public, anon, authenticated, service_role;
grant execute on function public.restore_lesson_video(uuid, uuid, integer, text) to service_role;
