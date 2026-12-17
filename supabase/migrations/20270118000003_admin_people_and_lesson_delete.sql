-- Eliminar una clase desde el panel y eliminar una cuenta desde Personas (lo pidió Ricardo el 17 de diciembre de 2026).
--
-- Qué cambia
--   1. Eliminar una clase. Antes instr_delete solo borraba borradores sin producto, sin intentos y sin accesos, y toda
--      clase publicada tiene producto y precio, así que en la práctica ninguna se podía quitar. Ahora
--        - la clase que nunca se publicó (borrador o pendiente de aprobación) se borra con las reglas de siempre
--        - la que ya se publicó o se escondió se archiva. Pasa al estado archived, que es nuevo. Deja de verse en el
--          catálogo, en el curso del alumno, en el panel del instructor y en el del administrador, su producto deja de
--          venderse, y su video y sus archivos ya no se entregan a nadie. No se borra ninguna fila, así que los intentos
--          de cuestionario, los accesos, las compras, los precios y el avance siguen en la base
--        - el instructor no archiva una clase que algún alumno puede ver hoy (hint has_students). Cuenta el acceso
--          vigente dado a la clase, a su unidad, a su curso o a todos los cursos, con la misma cobertura que usa
--          has_access. El administrador sí la archiva, y la confirmación le dice el número real. Nadie la archiva
--          mientras haya un pago en curso de esa clase (hint has_open_order)
--        - queda un renglón lesson_archived en admin_course_actions, lo haga el instructor dueño o el administrador.
--          Es la bitácora que ya existía (log_course_action). No hay tabla nueva
--      instr_lesson_delete_check dice antes de confirmar qué va a pasar y cuántos alumnos la pierden
--   2. Una unidad o un curso en borrador con una clase publicada, escondida o archivada debajo no se borra por la API.
--      catalog_protect_published corre con los permisos de quien escribe y sus consultas a lessons pasan por las
--      reglas por fila, que ahora esconden lo archivado, así que sola ya no vería esas clases y el borrado en cascada
--      se las llevaría con sus cuestionarios y su avance. Esa comprobación pasa a catalog_protect_below, un disparador
--      security definer que sí las ve. Va como disparador y no como función de ayuda, porque una función de ayuda
--      llamada desde un disparador que corre como la sesión necesita el permiso de ejecutar para authenticated, y eso
--      la deja a la vista de la API. Una función de disparador no lo necesita y queda revocada a todos
--   3. Eliminar una cuenta. admin_delete_user borra una cuenta con los mismos pasos que delete_my_account (el mismo
--      candado, la misma marca app.erasing_user, la invitación y la fila de auth.users), que ahora viven en
--      account_erase_core. Candados (account_delete_blocker). Solo admin o dueño con dispositivo activo, nadie se
--      borra a sí mismo, nadie borra al dueño, solo el dueño borra a un administrador, y además
--        - has_paid_orders. Una cuenta con algún cobro registrado no se elimina desde el panel. Cuenta una orden
--          pagada, devuelta o en contracargo, una compra del carrito pagada y un renglón de payments. Las órdenes y
--          los pagos se van en cascada con la cuenta, y las ventas, el saldo del instructor y las regalías se calculan
--          en vivo desde ahí, así que bajarían hacia atrás. No tiene salida desde el panel
--        - has_subjects. Tiene cursos a su nombre. Primero se reasignan
--        - active_subscription. Tiene una suscripción que la pasarela seguiría cobrando
--        - has_open_order. Tiene una orden o una compra del carrito en pending (una ficha de OXXO, una transferencia o
--          un pago en camino). Se puede cuando venza o se pague. Lo vencido lo cierra close_stale_instant_checkouts
--          (20270118000001)
--      Deja un renglón user_deleted en admin_course_actions, con el id de la cuenta y sin correo ni nombre.
--      admin_user_delete_check dice antes de confirmar si se puede
--   4. Dar el permiso de instructor no necesita cambios aquí. Un administrador ya puede dar cursos sin cambiar de rol
--      desde 20270112000001_admin_as_instructor.sql, que tiene que estar aplicada antes que esta
--
-- Lo que NO hace
--   - No redefine delete_my_account ni le pone los candados nuevos. Eliminar la cuenta propia es un derecho del alumno
--     y sigue igual, con compras o sin ellas. Su texto está amarrado a supabase/manual/pagos-b10.sql y a la herramienta
--     de despliegue, que compara la función de la base con la del plan b10. Por eso los pasos se copiaron a
--     account_erase_core y la prueba admin_people_and_lesson_delete_test.sql vigila que las dos sigan iguales
--   - No borra el video de Bunny ni los archivos de una clase archivada. Se quedan guardados y nadie los puede pedir
--   - No quita del almacén la foto de perfil de la cuenta eliminada. Queda huérfana en el cubo privado avatars, sin
--     dueño y sin que nadie la pueda leer. Es el mismo hueco que ya tenían las cuentas borradas desde el panel de
--     Supabase (20261017000001_avatar_changed_at.sql). No hay forma segura de quitarla con SQL, porque Supabase Storage
--     frena todo borrado de filas de storage.objects que no pase por su API (storage.protect_delete), y la política
--     avatars_delete solo deja al dueño de la foto, con su sesión. Cuando el alumno elimina su propia cuenta, la app
--     la quita antes con esa sesión. Aquí no hay sesión del alumno. Queda pendiente la limpieza programada con la API
--     de Storage y la llave de servicio
--   - No toca intentos, accesos, órdenes, precios ni los libros de dinero
--
-- Cómo deshacer
--   - Una clase archivada se recupera con  update public.lessons set status = 'hidden' where id = '<id>';  y después
--     se publica desde el panel. Su producto quedó escondido y se vuelve a mostrar en Cursos y precios
--   - Para quitar todo, primero ninguna clase puede seguir en archived. Después se vuelven a correr las definiciones
--     anteriores de can_manage_lesson y catalog_protect_published (20261210000001 y 20270110000001),
--     instr_user_manages_lesson, instr_list_subjects, instr_get_subject e instr_reorder (20261224000001) e instr_delete
--     (20270110000001), se regresan las dos políticas de lessons y el CHECK del estado, se quitan los dos disparadores
--     con  drop trigger subjects_protect_published_below on public.subjects;  y
--     drop trigger blocks_protect_published_below on public.blocks;  y se borran las funciones nuevas con
--     drop function public.admin_delete_user(uuid), public.admin_user_delete_check(uuid),
--     public.account_delete_blocker(uuid), public.account_erase_core(uuid), public.instr_lesson_delete_check(uuid),
--     public.instr_lesson_history(uuid), public.catalog_protect_below();
--   - Una cuenta eliminada no se recupera
--
-- Es idempotente y no edita migraciones anteriores. Va después de 20270118000002_outlines_course_access.sql. En las
-- pruebas se vuelve a correr al final de la lista de supabase/tests/lib/db.sh, porque 20261210000001, 20261224000001 y
-- 20270110000001 se repiten antes y regresarían sus funciones a la versión anterior


-- ===================================================================== 1. El estado archived de una clase
alter table public.lessons drop constraint if exists lessons_status_check;
alter table public.lessons add constraint lessons_status_check
  check (status in ('draft', 'pending', 'published', 'hidden', 'archived'));

-- Una clase archivada no sale en ninguna lectura directa de la tabla, ni para el administrador, y nadie la escribe por
-- la API. Solo instr_delete la deja así. Las políticas son las de 20261210000001 con esa condición delante. alter policy
-- falla si la política no existe, a propósito. Sin ellas lo archivado quedaría a la vista y la migración no debe pasar
alter policy lessons_select on public.lessons using (
  status <> 'archived' and (
    (status = 'published' and exists (
      select 1 from public.blocks b join public.subjects s on s.id = b.subject_id
      where b.id = lessons.block_id and b.status = 'published' and s.status = 'published'))
    or public.can_manage_block(block_id)
  ));
alter policy lessons_write on public.lessons
  using (status <> 'archived' and public.can_manage_block(block_id))
  with check (status <> 'archived' and public.can_manage_block(block_id));

-- Lo archivado se protege como lo publicado. No vuelve a borrador, no se mueve y no se borra. Es la de 20270110000001
-- con archived en cada lista y sin la comprobación de lo que hay debajo, que pasa a catalog_protect_below
create or replace function public.catalog_protect_published() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  if current_user not in ('authenticated', 'anon') or public.is_admin() then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  if tg_op = 'UPDATE' then
    if old.status in ('published', 'hidden', 'archived') and new.status in ('draft', 'pending') then
      raise exception 'Lo publicado no vuelve a borrador. Para sacarlo de la vitrina se esconde' using errcode = '42501';
    end if;
    if old.status in ('published', 'hidden', 'archived') and (
      (tg_table_name = 'lessons' and to_jsonb(new) ->> 'block_id' is distinct from to_jsonb(old) ->> 'block_id')
      or (tg_table_name = 'blocks' and to_jsonb(new) ->> 'subject_id' is distinct from to_jsonb(old) ->> 'subject_id')
    ) then
      raise exception 'Lo publicado no se cambia de lugar. Pídele al admin que lo mueva' using errcode = '42501';
    end if;
    return new;
  end if;
  if old.status in ('published', 'hidden', 'archived') then
    raise exception 'Lo publicado no se borra. Para sacarlo de la vitrina se esconde' using errcode = '42501';
  end if;
  return old;
end;
$$;

-- Una unidad o un curso con algo vivo o archivado debajo no se borra por la API, porque el borrado en cascada se lo
-- llevaría. Es security definer para ver las clases archivadas, que las reglas por fila esconden a todos. Por eso no
-- puede mirar current_user, que aquí siempre es el dueño de la función. Mira el rol de la sesión (current_setting
-- role, que PostgREST fija con set local role), como platform_settings_mfa_guard (20261229000001). Así frena a quien
-- entra por la API con sesión y no es administrador, y deja pasar al editor SQL, a la llave de servicio y a las
-- pruebas sin ese rol. Dentro de instr_delete también corre, y ahí no estorba, porque instr_delete ya revisó lo mismo
-- antes de borrar. En el borrado en cascada de un curso corre otra vez por cada unidad, con el mismo resultado
create or replace function public.catalog_protect_below() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if coalesce(current_setting('role', true), '') not in ('authenticated', 'anon') or public.is_admin() then
    return old;
  end if;
  if (tg_table_name = 'subjects' and (
        exists (select 1 from public.blocks b where b.subject_id = old.id and b.status in ('published', 'hidden'))
        or exists (select 1 from public.lessons l join public.blocks b on b.id = l.block_id
                   where b.subject_id = old.id and l.status in ('published', 'hidden', 'archived'))))
     or (tg_table_name = 'blocks'
        and exists (select 1 from public.lessons l
                    where l.block_id = old.id and l.status in ('published', 'hidden', 'archived'))) then
    raise exception 'Hay contenido publicado debajo. Primero se esconde o lo mueve el admin' using errcode = '42501';
  end if;
  return old;
end;
$$;

-- El nombre empieza igual que el de catalog_protect_published y es más largo, así que corre después de él y los
-- mensajes de siempre salen primero. Idempotente, con el patrón de 20261210000001
do $$
declare
  t record;
begin
  for t in select * from (values
    ('subjects', 'subjects_protect_published_below'),
    ('blocks', 'blocks_protect_published_below')
  ) as x(tbl, name) loop
    if not exists (
      select 1 from pg_trigger where tgname = t.name and tgrelid = ('public.' || t.tbl)::regclass
    ) then
      execute format('create trigger %I before delete on public.%I for each row execute function public.catalog_protect_below()',
        t.name, t.tbl);
    end if;
  end loop;
end $$;

-- ===================================================================== 1. Quién maneja una clase
-- Una clase archivada no la maneja nadie, tampoco el administrador. Con esto dejan de contestar por ella las funciones
-- del panel (instr_get_lesson, instr_update_lesson, instr_set_status, los archivos y la transcripción) y las que
-- entregan el video y los archivos al equipo (lesson_playback_grant y lesson_file_grant). Al alumno ya no se le
-- entregaban, porque has_access solo deja pasar lo publicado o escondido
create or replace function public.can_manage_lesson(p_lesson uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1 from public.lessons l join public.blocks b on b.id = l.block_id
    where l.id = p_lesson and l.status <> 'archived'
      and (public.is_admin() or public.instructs_subject(b.subject_id))
  )
$$;

-- La misma comprobación para las funciones que llama el servidor con su llave (20261224000001)
create or replace function public.instr_user_manages_lesson(p_user uuid, p_lesson uuid) returns boolean
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_role text;
begin
  if p_user is null or p_lesson is null then return false; end if;
  if not exists (select 1 from public.lessons l where l.id = p_lesson and l.status <> 'archived') then
    return false;
  end if;
  select coalesce((select ur.role::text from public.user_roles ur where ur.user_id = p_user), 'student') into v_role;
  return v_role in ('admin', 'owner')
    or (v_role = 'instructor' and exists (
      select 1 from public.lessons l
        join public.blocks b on b.id = l.block_id
        join public.subjects s on s.id = b.subject_id
      where l.id = p_lesson and s.instructor_id = p_user));
end;
$$;

-- ===================================================================== 1. El panel no muestra lo archivado
-- Las tres son las de 20261224000001 y solo dejan fuera las clases archivadas
create or replace function public.instr_list_subjects()
returns table (
  id uuid, slug text, title text, description text, status text, "position" integer,
  block_count bigint, lesson_count bigint
)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
begin
  perform public.instr_gate();
  return query
    select s.id, s.slug, s.title, s.description, s.status, s.position,
      (select count(*) from public.blocks b where b.subject_id = s.id),
      (select count(*) from public.lessons l join public.blocks b on b.id = l.block_id
        where b.subject_id = s.id and l.status <> 'archived')
    from public.subjects s
    where s.instructor_id = auth.uid()
    order by s.position, s.title, s.id
    limit 200;
end;
$$;

create or replace function public.instr_get_subject(p_subject uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v jsonb;
begin
  perform public.instr_gate();
  if p_subject is null or not public.can_manage_subject(p_subject) then
    perform public.instr_deny();
  end if;
  select jsonb_build_object(
    'id', s.id, 'title', s.title, 'description', s.description, 'status', s.status,
    'blocks', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', b.id, 'title', b.title, 'description', b.description, 'status', b.status, 'position', b.position,
        'lessons', coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', l.id, 'title', l.title, 'status', l.status, 'position', l.position,
            'duration_seconds', l.duration_seconds,
            'asset_count', (select count(*) from public.lesson_assets a where a.lesson_id = l.id),
            'quiz_count', (select count(*) from public.quizzes z where z.lesson_id = l.id)
          ) order by l.position, l.id)
          from public.lessons l where l.block_id = b.id and l.status <> 'archived'), '[]'::jsonb)
      ) order by b.position, b.id)
      from public.blocks b where b.subject_id = s.id), '[]'::jsonb)
  ) into v
  from public.subjects s where s.id = p_subject;
  if v is null then
    perform public.instr_deny();
  end if;
  return v;
end;
$$;

-- El orden nuevo trae todas las clases que se ven, una vez cada una. Las archivadas no cuentan
create or replace function public.instr_reorder(p_kind text, p_parent uuid, p_ids uuid[]) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_current uuid[];
begin
  perform public.instr_gate();
  if coalesce(p_kind not in ('block', 'lesson'), true) or p_parent is null or p_ids is null then
    perform public.instr_fail('Datos no válidos', 'invalid');
  end if;
  if p_kind = 'block' then
    if not public.can_manage_subject(p_parent) then perform public.instr_deny(); end if;
    perform 1 from public.subjects s where s.id = p_parent for update;
    select coalesce(array_agg(b.id order by b.id), '{}') into v_current from public.blocks b where b.subject_id = p_parent;
  else
    if not public.can_manage_block(p_parent) then perform public.instr_deny(); end if;
    perform 1 from public.blocks b where b.id = p_parent for update;
    select coalesce(array_agg(l.id order by l.id), '{}') into v_current
      from public.lessons l where l.block_id = p_parent and l.status <> 'archived';
  end if;
  perform public.instr_audit(auth.uid(), 'reorder', case when p_kind = 'block' then 'subject' else 'block' end, p_parent);
  if (select coalesce(array_agg(x order by x), '{}') from unnest(p_ids) x) is distinct from v_current then
    perform public.instr_fail('El orden debe traer todos, una vez cada uno', 'bad_order');
  end if;
  if p_kind = 'block' then
    update public.blocks b set position = o.n - 1
      from unnest(p_ids) with ordinality as o(id, n) where b.id = o.id and b.subject_id = p_parent;
  else
    update public.lessons l set position = o.n - 1
      from unnest(p_ids) with ordinality as o(id, n) where l.id = o.id and l.block_id = p_parent;
  end if;
end;
$$;

-- ===================================================================== 1. Lo que frena archivar una clase
-- students son los alumnos que hoy pueden ver la clase por un acceso vigente y la dejarían de ver. Cuenta cada alumno
-- una vez y usa la misma cobertura que has_access (20270110000001). El acceso dado a la clase, a su unidad, a su curso
-- o a todos los cursos. No cuenta a quien solo la ve como muestra gratis. open_order es un pago de esa clase que
-- todavía puede llegar. Nadie la ejecuta por la API
create or replace function public.instr_lesson_history(p_lesson uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'students', (
      select count(distinct g.user_id)::integer
      from public.lessons l
        join public.blocks b on b.id = l.block_id
        join public.access_grants g on g.revoked_at is null and g.starts_at <= now() and g.ends_at > now()
          and (
            g.scope = 'all_courses'
            or (g.scope = 'subject' and g.subject_id = b.subject_id)
            or (g.scope = 'block' and g.block_id = b.id)
            or (g.scope = 'lesson' and g.lesson_id = l.id)
          )
      where l.id = p_lesson),
    'open_order', exists (
      select 1 from public.orders o join public.products pr on pr.id = o.product_id
      where pr.lesson_id = p_lesson and o.status = 'pending'
        and coalesce(o.expires_at, o.created_at + interval '7 days') > now()))
$$;

-- Qué pasaría al eliminar la clase, para decirlo antes de confirmar. mode es delete (nunca se publicó y se borra con
-- las reglas de siempre) o archive (ya se publicó, se archiva y conserva su historia). students son los alumnos que la
-- dejarían de ver, y en un borrador es cero, porque un borrador no lo ve ningún alumno aunque tenga acceso al curso.
-- blocked trae el motivo si quien pregunta no puede archivarla, o null
create or replace function public.instr_lesson_delete_check(p_lesson uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_status text;
  v_history jsonb;
  v_archive boolean;
begin
  perform public.instr_gate();
  if p_lesson is null or not public.can_manage_lesson(p_lesson) then
    perform public.instr_deny();
  end if;
  select l.status into v_status from public.lessons l where l.id = p_lesson;
  if v_status is null then
    perform public.instr_deny();
  end if;
  v_history := public.instr_lesson_history(p_lesson);
  v_archive := v_status in ('published', 'hidden');
  return jsonb_build_object(
    'mode', case when v_archive then 'archive' else 'delete' end,
    'students', case when v_archive then (v_history ->> 'students')::integer else 0 end,
    'blocked', case
      when v_archive and (v_history ->> 'open_order')::boolean then 'has_open_order'
      when v_archive and (v_history ->> 'students')::integer > 0 and not public.is_admin() then 'has_students'
      else null
    end);
end;
$$;

-- ===================================================================== 1. Borrar o archivar
-- La de 20270110000001. Cambia solo la clase que ya se publicó o se escondió, que se archiva en lugar de rechazarse. Lo
-- que nunca se publicó sigue las reglas de siempre, y una unidad o un curso con clases archivadas no se borra.
-- Archivar deja el renglón lesson_archived. Borrar un borrador sigue con instr_audit, como antes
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
         and (exists (select 1 from public.quiz_attempts t where t.quiz_id = z.id)
              or exists (select 1 from public.quiz_attempt_starts t where t.quiz_id = z.id))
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

-- ===================================================================== Bitácora del admin
-- Se suman los dos tipos nuevos a los que ya existan en el CHECK, sin reemplazar la lista. Idempotente. Va antes de
-- que alguien llame a instr_delete o a admin_delete_user, que es lo único que importa, porque crear una función no
-- escribe en la tabla
do $$
declare
  v_current text[];
  v_all text[];
begin
  select coalesce(array_agg(m[1]), '{}') into v_current
    from pg_constraint c,
         regexp_matches(pg_get_constraintdef(c.oid), '''([^'']+)''::text', 'g') as m
   where c.conrelid = 'public.admin_course_actions'::regclass
     and c.conname = 'admin_course_actions_action_check';
  select array_agg(distinct x order by x) into v_all
    from unnest(v_current || array['user_deleted', 'lesson_archived']) as x;
  alter table public.admin_course_actions drop constraint if exists admin_course_actions_action_check;
  execute format(
    'alter table public.admin_course_actions add constraint admin_course_actions_action_check check (action in (%s))',
    (select string_agg(quote_literal(x), ', ') from unnest(v_all) as x)
  );
end $$;

-- ===================================================================== 3. Los pasos de borrar una cuenta
-- Los mismos de delete_my_account (20261022000002), con la cuenta como dato. El candado de la sincronización, la marca
-- que deja pasar el borrado de lo que solo se agrega y solo para esa cuenta, el correo de la invitación y la fila de
-- auth.users, que se lleva en cascada lo demás. Quien la llama ya revisó los permisos. Nadie la ejecuta por la API
create or replace function public.account_erase_core(p_user uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_email text;
begin
  if p_user is null then
    raise exception 'La cuenta no existe' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('sync:' || p_user::text, 0));
  select lower(btrim(email)) into v_email from auth.users where id = p_user;
  perform set_config('app.erasing_user', p_user::text, true);
  -- El correo de la invitación tampoco se queda, como dice el aviso de privacidad (B16)
  delete from public.signup_invitations where email = v_email;
  delete from auth.users where id = p_user;
  perform set_config('app.erasing_user', '', true);
end;
$$;

-- Por qué quien llama no puede eliminar esa cuenta, o null si puede. Nadie la ejecuta por la API. Primero va lo que no
-- tiene salida desde el panel, para no mandar a nadie a arreglar algo que después tampoco alcanza
--   account_missing      la cuenta no existe
--   self                 es la propia. Cada quien elimina la suya en su Perfil
--   owner                es el dueño de la plataforma
--   admin_needs_owner    es un administrador y quien llama no es el dueño
--   has_paid_orders      tiene algún cobro registrado. Una orden pagada, devuelta o en contracargo, una compra del
--                        carrito pagada o un renglón de payments. Todo eso se va en cascada con la cuenta, y de ahí
--                        salen las ventas, el saldo del instructor y las regalías. Se conserva
--   has_subjects         tiene cursos a su nombre. Primero se reasignan
--   active_subscription  tiene una suscripción que la pasarela seguiría cobrando. Es el freno de delete_my_account
--                        (billing_blocks_account_deletion) más los planes de pregrado (course_subscriptions)
--   has_open_order       tiene una orden o una compra del carrito en pending. Una ficha de OXXO, una transferencia o
--                        un pago en camino que todavía puede llegar. Se libera cuando se paga (y entonces aplica
--                        has_paid_orders) o cuando vence y la cierra el aviso de la pasarela o la limpieza programada
create or replace function public.account_delete_blocker(p_user uuid) returns text
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_role text;
begin
  if p_user is null or not exists (select 1 from auth.users u where u.id = p_user) then
    return 'account_missing';
  end if;
  if p_user = auth.uid() then
    return 'self';
  end if;
  select coalesce((select r.role::text from public.user_roles r where r.user_id = p_user), 'student') into v_role;
  if v_role = 'owner' then
    return 'owner';
  end if;
  if v_role = 'admin' and public.current_app_role()::text <> 'owner' then
    return 'admin_needs_owner';
  end if;
  if exists (select 1 from public.orders o
             where o.user_id = p_user and o.status in ('paid', 'refunded', 'disputed'))
     or exists (select 1 from public.course_checkouts c where c.user_id = p_user and c.status = 'paid')
     or exists (select 1 from public.payments pm
               where pm.user_id = p_user and pm.status in ('paid', 'needs_refund', 'refunded')) then
    return 'has_paid_orders';
  end if;
  if exists (select 1 from public.subjects s where s.instructor_id = p_user) then
    return 'has_subjects';
  end if;
  if public.billing_blocks_account_deletion(p_user)
     or exists (
       select 1 from public.course_subscriptions cs
       where cs.user_id = p_user and cs.status in ('incomplete', 'active', 'past_due')
         and not cs.cancel_at_period_end
         and (cs.current_period_end is null or cs.current_period_end > now())) then
    return 'active_subscription';
  end if;
  if exists (select 1 from public.orders o where o.user_id = p_user and o.status = 'pending')
     or exists (select 1 from public.course_checkouts c where c.user_id = p_user and c.status = 'pending') then
    return 'has_open_order';
  end if;
  return null;
end;
$$;

-- Lo que la ficha dice antes de confirmar. blocker es el motivo si no se puede, o null
create or replace function public.admin_user_delete_check(p_user uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform public.course_admin_gate();
  return jsonb_build_object('blocker', public.account_delete_blocker(p_user));
end;
$$;

-- Elimina una cuenta desde Personas. Deja lo mismo que delete_my_account. El renglón de la bitácora lleva el id de la
-- cuenta y su rol, nunca su correo ni su nombre.
-- Toma primero el candado de la cuenta, el mismo de account_erase_core y de delete_my_account, y revisa los candados
-- ya con él. Si dos administradores la eliminan a la vez, o el alumno elimina la suya en ese momento, el segundo espera,
-- ve que la cuenta ya no existe (account_missing) y no deja un segundo renglón user_deleted. El candado es de la
-- transacción y se puede tomar otra vez dentro de account_erase_core sin esperar
create or replace function public.admin_delete_user(p_user uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_blocker text;
  v_role text;
begin
  perform public.course_admin_gate();
  if p_user is not null then
    perform pg_advisory_xact_lock(hashtextextended('sync:' || p_user::text, 0));
  end if;
  v_blocker := public.account_delete_blocker(p_user);
  if v_blocker is not null then
    raise exception '%', case v_blocker
        when 'account_missing' then 'La cuenta no existe'
        when 'self' then 'Nadie elimina su propia cuenta desde el panel'
        when 'owner' then 'Nadie puede eliminar al dueño'
        when 'admin_needs_owner' then 'Solo el dueño elimina a un administrador'
        when 'has_paid_orders' then 'Esta cuenta tiene compras pagadas. Se conserva para no perder el registro de ventas'
        when 'has_subjects' then 'Primero reasigna sus materias'
        when 'has_open_order' then 'Esta cuenta tiene un pago en curso. Se puede eliminar cuando se pague o venza'
        else 'Esa cuenta tiene una suscripción activa. Primero se cancela'
      end
      using errcode = '22023', hint = v_blocker;
  end if;
  select coalesce((select r.role::text from public.user_roles r where r.user_id = p_user), 'student') into v_role;
  perform public.account_erase_core(p_user);
  perform public.log_course_action('user_deleted', p_user, p_user::text, jsonb_build_object('role', v_role));
end;
$$;

-- ===================================================================== Permisos
-- Ayudas internas. No las ejecuta nadie por la API
revoke all on function public.instr_lesson_history(uuid) from public, anon, authenticated, service_role;
revoke all on function public.account_erase_core(uuid) from public, anon, authenticated, service_role;
revoke all on function public.account_delete_blocker(uuid) from public, anon, authenticated, service_role;
revoke all on function public.catalog_protect_published() from public, anon, authenticated, service_role;
revoke all on function public.catalog_protect_below() from public, anon, authenticated, service_role;
revoke all on function public.can_manage_lesson(uuid) from public, anon, service_role;
revoke all on function public.instr_user_manages_lesson(uuid, uuid) from public, anon, authenticated, service_role;

-- El panel, con sesión. Cada una revisa por dentro quién llama
revoke all on function public.instr_list_subjects() from public, anon, service_role;
grant execute on function public.instr_list_subjects() to authenticated;
revoke all on function public.instr_get_subject(uuid) from public, anon, service_role;
grant execute on function public.instr_get_subject(uuid) to authenticated;
revoke all on function public.instr_reorder(text, uuid, uuid[]) from public, anon, service_role;
grant execute on function public.instr_reorder(text, uuid, uuid[]) to authenticated;
revoke all on function public.instr_delete(text, uuid) from public, anon, service_role;
grant execute on function public.instr_delete(text, uuid) to authenticated;
revoke all on function public.instr_lesson_delete_check(uuid) from public, anon, service_role;
grant execute on function public.instr_lesson_delete_check(uuid) to authenticated;
revoke all on function public.admin_user_delete_check(uuid) from public, anon, service_role;
grant execute on function public.admin_user_delete_check(uuid) to authenticated;
revoke all on function public.admin_delete_user(uuid) from public, anon, service_role;
grant execute on function public.admin_delete_user(uuid) to authenticated;
