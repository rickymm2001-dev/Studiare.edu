-- Panel del instructor, arreglos de la auditoría del 18 de diciembre de 2026. Cuestionario escondido, avance de los
-- alumnos con la marca de clase vista y retirar de aprobación.
--
-- Por qué
--   1. Un cuestionario escondido seguía abierto. quiz_user_can_take solo rechazaba el borrador, así que un alumno con
--      acceso lo seguía viendo en la clase, lo empezaba y lo contestaba. El panel le decía al instructor que ya no se
--      podía empezar, y no era cierto
--   2. El avance de Mis alumnos (instr_students) contaba solo las clases con 90 por ciento o más del video visto. La marca
--      de clase vista que el alumno pone a mano (lesson_seen_marks, de 20270121000009_lesson_seen_marks.sql) no contaba,
--      así que el alumno veía una clase como vista y su instructor no
--   3. Lo que el instructor enviaba a aprobación ya no se podía regresar a borrador. Si se equivocaba, solo le quedaba
--      esperar al administrador
--
-- Qué cambia
--   - quiz_user_can_take. Un alumno solo abre un cuestionario publicado. Uno escondido deja de salir en la lista de la
--     clase (lesson_quizzes), en la pantalla de inicio (quiz_overview), en las preguntas (quiz_for_attempt) y en el
--     envío (submit_quiz_attempt), porque las cuatro preguntan aquí. La única excepción es quien ya tenía corriendo un
--     intento con tiempo límite cuando se escondió. Ese intento se puede retomar y enviar mientras siga dentro de su
--     tiempo con la gracia de 30 segundos, y no abre otro. Las calificaciones que el alumno ya tenía siguen saliendo en
--     Mis calificaciones (my_quiz_grades), con can_open en falso. Quien administra el cuestionario lo sigue abriendo,
--     porque eso lo decide can_manage_quiz y no esta función. El resto de la regla (acceso a la clase, o a todas las
--     clases de la unidad o del curso) queda igual que en 20270110000001_course_approval.sql
--   - instr_students. lessons_done cuenta una clase con acceso vigente si el alumno vio 90 por ciento o más del video o
--     si la marcó como vista. Misma firma y mismas columnas. No usa la duración que cuenta el reproductor
--     (lesson_reported_percent), que es solo para mostrarle el avance al propio alumno
--   - instr_set_status acepta draft para retirar de aprobación. Solo lo que está pending vuelve a borrador. Retirar una
--     unidad regresa también sus clases pending, y retirar un curso regresa sus unidades y sus clases pending. Sin eso,
--     aprobar una de esas clases volvería a publicar la unidad y el curso que el instructor quiso retirar
--     (admin_approve_course_node publica los padres en borrador de lo que aprueba). Lo publicado o escondido no vuelve a
--     borrador y contesta 22023 con la pista not_pending. Un borrador contesta draft sin cambiar nada. Publicar y
--     esconder quedan igual. No hay acción nueva en la bitácora, se anota set_status como siempre
--
-- Depende de 20270121000009_lesson_seen_marks.sql, que crea lesson_seen_marks y la versión de lesson_watch_percent que
-- cuenta YouTube. Si esa migración no está aplicada, esta se detiene con un error claro antes de cambiar nada.
-- Redefine funciones de 20261224000001_instructor_panel.sql (instr_students) y de 20270110000001_course_approval.sql
-- (quiz_user_can_take e instr_set_status), con la misma firma. Si alguna de esas dos se vuelve a correr, esta va después
--
-- Mientras no se aplica, la página sigue funcionando. Retirar de aprobación avisa que falta la actualización del
-- servidor (la función vieja contesta la pista invalid), el avance sigue contando solo el video y un cuestionario
-- escondido sigue abierto a quien tiene acceso
--
-- Idempotente. Solo redefine funciones y repone sus permisos. Se puede correr otra vez sin daño. No toca tablas ni datos

-- ===================================================================== Requisito
do $$
begin
  if to_regclass('public.lesson_seen_marks') is null then
    raise exception 'Falta 20270121000009_lesson_seen_marks.sql. Aplícala antes de esta migración';
  end if;
end $$;

-- ===================================================================== Quién puede contestar
-- Definición anterior en 20270110000001_course_approval.sql. Cambia la regla del estado. Antes pasaba todo lo que no
-- fuera borrador, ahora pasa lo publicado y, de lo escondido, solo el intento con tiempo que ya estaba corriendo. La
-- vigencia de ese inicio es la misma de quiz_for_attempt (sin envío y dentro del límite con su gracia de 30 segundos),
-- así que quiz_for_attempt lo retoma y nunca abre uno nuevo en un cuestionario escondido
create or replace function public.quiz_user_can_take(p_user uuid, p_quiz uuid) returns boolean
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  q public.quizzes%rowtype;
begin
  if p_user is null or p_quiz is null then return false; end if;
  select * into q from public.quizzes z where z.id = p_quiz;
  if not found or q.status = 'draft' then return false; end if;
  if q.status <> 'published' then
    if q.time_limit_seconds is null then return false; end if;
    if not exists (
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

-- ===================================================================== Alumnos
-- Definición anterior en 20261224000001_instructor_panel.sql. Mismo cuerpo. Solo cambia lessons_done, que ahora cuenta
-- también la marca de clase vista. lessons_total queda igual
create or replace function public.instr_students(
  p_subject uuid default null, p_limit integer default 100, p_offset integer default 0
) returns table (
  alias text, subject_id uuid, subject_title text, access_until timestamptz, lessons_done integer, lessons_total integer
)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
begin
  perform public.instr_gate();
  if p_subject is not null and not public.can_manage_subject(p_subject) then
    perform public.instr_deny();
  end if;
  return query
    with mine as (
      select s.id as sid, s.title as stitle from public.subjects s
      where (p_subject is not null and s.id = p_subject) or (p_subject is null and s.instructor_id = auth.uid())
    ), held as (
      select g.user_id as uid, m.sid, m.stitle, max(g.ends_at) as ends
      from public.access_grants g
      join mine m on (g.scope = 'subject' and g.subject_id = m.sid)
        or (g.scope = 'block' and exists (select 1 from public.blocks b where b.id = g.block_id and b.subject_id = m.sid))
        or (g.scope = 'lesson' and exists (
          select 1 from public.lessons l join public.blocks b on b.id = l.block_id
          where l.id = g.lesson_id and b.subject_id = m.sid))
      where g.revoked_at is null and g.starts_at <= now() and g.ends_at > now()
      group by g.user_id, m.sid, m.stitle
    ), paged as (
      select h.*, coalesce(p.alias, 'Alumno') as who
      from held h left join public.profiles p on p.id = h.uid
      order by coalesce(p.alias, 'Alumno'), h.uid, h.sid
      limit greatest(1, least(coalesce(p_limit, 100), 200)) offset greatest(0, coalesce(p_offset, 0))
    )
    select pg.who, pg.sid, pg.stitle, pg.ends,
      (select count(*)::integer from public.lessons l join public.blocks b on b.id = l.block_id
        where b.subject_id = pg.sid and public.has_access(pg.uid, l.id)
          and (coalesce(public.lesson_watch_percent(pg.uid, l.id), 0) >= 90
            or exists (select 1 from public.lesson_seen_marks k where k.user_id = pg.uid and k.lesson_id = l.id))),
      (select count(*)::integer from public.lessons l join public.blocks b on b.id = l.block_id
        where b.subject_id = pg.sid and public.has_access(pg.uid, l.id))
    from paged pg
    order by pg.who, pg.uid, pg.sid;
end;
$$;

-- ===================================================================== Publicar, esconder y retirar de aprobación
-- Definición anterior en 20270110000001_course_approval.sql. Publicar y esconder quedan igual. Lo nuevo es draft, que
-- regresa a borrador lo que espera aprobación, con lo pending que tenga dentro
create or replace function public.instr_set_status(p_kind text, p_id uuid, p_status text) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_old text;
  v_new text := p_status;
  v_approved timestamptz;
  v_ok boolean;
begin
  perform public.instr_gate();
  if coalesce(p_kind not in ('subject', 'block', 'lesson'), true)
     or coalesce(p_status not in ('published', 'hidden', 'draft'), true) or p_id is null then
    perform public.instr_fail('Datos no válidos', 'invalid');
  end if;
  if p_kind = 'subject' then
    if not public.can_manage_subject(p_id) then perform public.instr_deny(); end if;
    select s.status, s.approved_at into v_old, v_approved from public.subjects s where s.id = p_id for update;
  elsif p_kind = 'block' then
    if not public.can_manage_block(p_id) then perform public.instr_deny(); end if;
    select b.status, b.approved_at into v_old, v_approved from public.blocks b where b.id = p_id for update;
  else
    if not public.can_manage_lesson(p_id) then perform public.instr_deny(); end if;
    select l.status, l.approved_at into v_old, v_approved from public.lessons l where l.id = p_id for update;
  end if;
  if v_old is null then
    perform public.instr_deny();
  end if;
  perform public.instr_audit(auth.uid(), 'set_status', p_kind, p_id);
  -- Retirar de aprobación. Solo lo que espera al administrador vuelve a borrador, con lo pending que tenga dentro
  if p_status = 'draft' then
    if v_old = 'draft' then
      return 'draft';
    end if;
    if v_old <> 'pending' then
      perform public.instr_fail('Solo lo que espera aprobación se regresa a borrador', 'not_pending');
    end if;
    if p_kind = 'subject' then
      update public.lessons l set status = 'draft'
        from public.blocks b
        where b.id = l.block_id and b.subject_id = p_id and l.status = 'pending';
      update public.blocks set status = 'draft' where subject_id = p_id and status = 'pending';
      update public.subjects set status = 'draft' where id = p_id;
    elsif p_kind = 'block' then
      update public.lessons set status = 'draft' where block_id = p_id and status = 'pending';
      update public.blocks set status = 'draft' where id = p_id;
    else
      update public.lessons set status = 'draft' where id = p_id;
    end if;
    return 'draft';
  end if;
  -- Lo que nunca se ha aprobado espera al administrador, salvo que lo publique él mismo
  if p_status = 'published' and v_approved is null and not public.is_admin() then
    v_new := 'pending';
  end if;
  if v_old = v_new then
    return v_new;
  end if;
  if p_status = 'hidden' then
    if v_old in ('draft', 'pending') then
      perform public.instr_fail('Lo que todavía no se publica no se esconde, se publica o se borra', 'cannot_hide_draft');
    end if;
  else
    -- Publicar pide lo mínimo. Lo de adentro cuenta igual si ya está publicado o si espera aprobación
    if p_kind = 'lesson' then
      v_ok := exists (select 1 from public.lesson_assets a where a.lesson_id = p_id)
        or exists (select 1 from public.quizzes z where z.lesson_id = p_id and z.status = 'published' and z.question_count > 0);
      if not v_ok then
        perform public.instr_fail('Sube un video o un archivo, o arma un cuestionario, antes de publicar la clase', 'needs_content');
      end if;
    elsif p_kind = 'block' then
      if not exists (select 1 from public.lessons l where l.block_id = p_id and l.status in ('published', 'pending')) then
        perform public.instr_fail('Publica al menos una clase antes de publicar el bloque', 'needs_lesson');
      end if;
    else
      if not exists (select 1 from public.blocks b where b.subject_id = p_id and b.status in ('published', 'pending')) then
        perform public.instr_fail('Publica al menos un bloque antes de publicar la materia', 'needs_block');
      end if;
    end if;
  end if;
  if p_kind = 'subject' then
    update public.subjects set status = v_new where id = p_id;
  elsif p_kind = 'block' then
    update public.blocks set status = v_new where id = p_id;
  else
    update public.lessons set status = v_new where id = p_id;
  end if;
  return v_new;
end;
$$;

-- ===================================================================== Permisos de las funciones
-- Supabase da execute a todos al crear una función. Aquí se repone lo que ya tenían. quiz_user_can_take es interna y no
-- la llama nadie por la API. Las dos del panel, solo con sesión, y cada una pide por dentro rol de instructor o admin y
-- dispositivo activo
revoke all on function public.quiz_user_can_take(uuid, uuid) from public, anon, authenticated, service_role;
revoke all on function public.instr_students(uuid, integer, integer) from public, anon, authenticated, service_role;
grant execute on function public.instr_students(uuid, integer, integer) to authenticated;
revoke all on function public.instr_set_status(text, uuid, text) from public, anon, authenticated, service_role;
grant execute on function public.instr_set_status(text, uuid, text) to authenticated;

-- Comprobación. Debe dar true, true, true, false y true
select
  position('quiz_attempt_starts' in pg_get_functiondef('public.quiz_user_can_take(uuid, uuid)'::regprocedure)) > 0
    as escondido_cerrado_al_alumno,
  position('lesson_seen_marks' in pg_get_functiondef('public.instr_students(uuid, integer, integer)'::regprocedure)) > 0
    as avance_cuenta_la_marca,
  position('not_pending' in pg_get_functiondef('public.instr_set_status(text, uuid, text)'::regprocedure)) > 0
    as retirar_de_aprobacion,
  has_function_privilege('anon', 'public.instr_students(uuid, integer, integer)', 'execute')
    or has_function_privilege('anon', 'public.instr_set_status(text, uuid, text)', 'execute')
    or has_function_privilege('anon', 'public.quiz_user_can_take(uuid, uuid)', 'execute')
    or has_function_privilege('authenticated', 'public.quiz_user_can_take(uuid, uuid)', 'execute')
    as la_api_usa_de_mas,
  has_function_privilege('authenticated', 'public.instr_students(uuid, integer, integer)', 'execute')
    and has_function_privilege('authenticated', 'public.instr_set_status(text, uuid, text)', 'execute')
    as el_panel_sigue_abierto;
