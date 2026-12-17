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
--        - el instructor no archiva una clase con alumnos que tienen un acceso vigente comprado para esa clase (hint
--          has_students). El administrador sí. Nadie la archiva mientras haya un pago en curso (hint has_open_order)
--      instr_lesson_delete_check dice antes de confirmar qué va a pasar y cuántos alumnos la pierden
--   2. Eliminar una cuenta. admin_delete_user borra una cuenta con los mismos pasos que delete_my_account (el mismo
--      candado, la misma marca app.erasing_user, la invitación y la fila de auth.users), que ahora viven en
--      account_erase_core. Candados. Solo admin o dueño con dispositivo activo, nadie se borra a sí mismo, nadie borra
--      al dueño, solo el dueño borra a un administrador, no se borra a quien tiene cursos a su nombre ni a quien tiene
--      una suscripción que la pasarela seguiría cobrando. Deja un renglón user_deleted en admin_course_actions, con el
--      id de la cuenta y sin correo ni nombre. admin_user_delete_check dice antes de confirmar si se puede y cuántas
--      compras pagadas tiene
--   3. Dar el permiso de instructor no necesita cambios aquí. Un administrador ya puede dar cursos sin cambiar de rol
--      desde 20270112000001_admin_as_instructor.sql, que tiene que estar aplicada antes que esta
--
-- Lo que NO hace
--   - No redefine delete_my_account. Su texto está amarrado a supabase/manual/pagos-b10.sql y a la herramienta de
--     despliegue, que compara la función de la base con la del plan b10. Por eso los pasos se copiaron a
--     account_erase_core y la prueba admin_people_and_lesson_delete_test.sql vigila que las dos sigan iguales
--   - No borra el video de Bunny ni los archivos de una clase archivada. Se quedan guardados y nadie los puede pedir
--   - No quita del almacén la foto de perfil de la cuenta eliminada. Queda en el cubo privado avatars sin dueño
--   - No toca intentos, accesos, órdenes, precios ni los libros de dinero
--
-- Cómo deshacer
--   - Una clase archivada se recupera con  update public.lessons set status = 'hidden' where id = '<id>';  y después
--     se publica desde el panel. Su producto quedó escondido y se vuelve a mostrar en Cursos y precios
--   - Para quitar todo, primero ninguna clase puede seguir en archived. Después se vuelven a correr las definiciones
--     anteriores de can_manage_lesson y catalog_protect_published (20261210000001 y 20270110000001),
--     instr_user_manages_lesson, instr_list_subjects, instr_get_subject e instr_reorder (20261224000001) e instr_delete
--     (20270110000001), se regresan las dos políticas de lessons y el CHECK del estado, y se borran las funciones nuevas
--     con  drop function public.admin_delete_user(uuid), public.admin_user_delete_check(uuid),
--     public.account_delete_blocker(uuid), public.account_erase_core(uuid), public.instr_lesson_delete_check(uuid),
--     public.instr_lesson_history(uuid);
--   - Una cuenta eliminada no se recupera
--
-- Es idempotente y no edita migraciones anteriores. Va después de 20270117000001_instructor_extras.sql


-- ===================================================================== 1. El estado archived de una clase
alter table public.lessons drop constraint if exists lessons_status_check;
alter table public.lessons add constraint lessons_status_check
  check (status in ('draft', 'pending', 'published', 'hidden', 'archived'));

-- Una clase archivada no sale en ninguna lectura directa de la tabla, ni para el administrador, y nadie la escribe por
-- la API. Solo instr_delete la deja así. Las políticas son las de 20261210000001 con esa condición delante
do $$
begin
  if exists (select 1 from pg_policies
             where schemaname = 'public' and tablename = 'lessons' and policyname = 'lessons_select') then
    execute $p$alter policy lessons_select on public.lessons using (
      status <> 'archived' and (
        (status = 'published' and exists (
          select 1 from public.blocks b join public.subjects s on s.id = b.subject_id
          where b.id = lessons.block_id and b.status = 'published' and s.status = 'published'))
        or public.can_manage_block(block_id)
      ))$p$;
  end if;
  if exists (select 1 from pg_policies
             where schemaname = 'public' and tablename = 'lessons' and policyname = 'lessons_write') then
    execute $p$alter policy lessons_write on public.lessons
      using (status <> 'archived' and public.can_manage_block(block_id))
      with check (status <> 'archived' and public.can_manage_block(block_id))$p$;
  end if;
end $$;

-- Lo archivado se protege como lo publicado. No vuelve a borrador, no se mueve, no se borra y cuenta como contenido
-- debajo de su unidad y de su curso. Es la de 20270110000001 con archived en cada lista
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
-- students son los alumnos con un acceso vigente dado a esa clase en particular, que la dejarían de ver. open_order es
-- un pago que todavía puede llegar. Nadie la ejecuta por la API
create or replace function public.instr_lesson_history(p_lesson uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'students', (
      select count(distinct g.user_id)::integer from public.access_grants g
      where g.lesson_id = p_lesson and g.revoked_at is null
        and g.starts_at <= now() and g.ends_at > now()),
    'open_order', exists (
      select 1 from public.orders o join public.products pr on pr.id = o.product_id
      where pr.lesson_id = p_lesson and o.status = 'pending'
        and coalesce(o.expires_at, o.created_at + interval '7 days') > now()))
$$;

-- Qué pasaría al eliminar la clase, para decirlo antes de confirmar. mode es delete (nunca se publicó y se borra con
-- las reglas de siempre) o archive (ya se publicó, se archiva y conserva su historia). blocked trae el motivo si quien
-- pregunta no puede archivarla, o null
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
    'students', (v_history ->> 'students')::integer,
    'blocked', case
      when v_archive and (v_history ->> 'open_order')::boolean then 'has_open_order'
      when v_archive and (v_history ->> 'students')::integer > 0 and not public.is_admin() then 'has_students'
      else null
    end);
end;
$$;

-- ===================================================================== 1. Borrar o archivar
-- La de 20270110000001. Cambia solo la clase que ya se publicó o se escondió, que se archiva en lugar de rechazarse. Lo
-- que nunca se publicó sigue las reglas de siempre, y una unidad o un curso con clases archivadas no se borra
create or replace function public.instr_delete(p_kind text, p_id uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_status text;
  v_history jsonb;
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
    perform public.instr_audit(auth.uid(), 'archive', 'lesson', p_id);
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

-- ===================================================================== 2. Bitácora del admin
-- Se suma el tipo nuevo a los que ya existan en el CHECK, sin reemplazar la lista. Idempotente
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
    from unnest(v_current || array['user_deleted']) as x;
  alter table public.admin_course_actions drop constraint if exists admin_course_actions_action_check;
  execute format(
    'alter table public.admin_course_actions add constraint admin_course_actions_action_check check (action in (%s))',
    (select string_agg(quote_literal(x), ', ') from unnest(v_all) as x)
  );
end $$;

-- ===================================================================== 2. Los pasos de borrar una cuenta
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

-- Por qué quien llama no puede eliminar esa cuenta, o null si puede. Nadie la ejecuta por la API
--   account_missing      la cuenta no existe
--   self                 es la propia. Cada quien elimina la suya en su Perfil
--   owner                es el dueño de la plataforma
--   admin_needs_owner    es un administrador y quien llama no es el dueño
--   has_subjects         tiene cursos a su nombre. Primero se reasignan
--   active_subscription  tiene una suscripción que la pasarela seguiría cobrando. Es el freno de delete_my_account
--                        (billing_blocks_account_deletion) más los planes de pregrado (course_subscriptions)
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
  return null;
end;
$$;

-- Lo que la ficha dice antes de confirmar. blocker es el motivo si no se puede, o null. paid_orders son sus compras
-- pagadas, que se van con la cuenta. Los libros de dinero y las bitácoras se quedan
create or replace function public.admin_user_delete_check(p_user uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform public.course_admin_gate();
  return jsonb_build_object(
    'blocker', public.account_delete_blocker(p_user),
    'paid_orders', (select count(*)::integer from public.orders o where o.user_id = p_user and o.status = 'paid'));
end;
$$;

-- Elimina una cuenta desde Personas. Deja lo mismo que delete_my_account. El renglón de la bitácora lleva el id de la
-- cuenta, su rol y cuántas compras pagadas tenía, nunca su correo ni su nombre
create or replace function public.admin_delete_user(p_user uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_blocker text;
  v_role text;
  v_paid integer;
begin
  perform public.course_admin_gate();
  v_blocker := public.account_delete_blocker(p_user);
  if v_blocker is not null then
    raise exception '%', case v_blocker
        when 'account_missing' then 'La cuenta no existe'
        when 'self' then 'Nadie elimina su propia cuenta desde el panel'
        when 'owner' then 'Nadie puede eliminar al dueño'
        when 'admin_needs_owner' then 'Solo el dueño elimina a un administrador'
        when 'has_subjects' then 'Primero reasigna sus materias'
        else 'Esa cuenta tiene una suscripción activa. Primero se cancela'
      end
      using errcode = '22023', hint = v_blocker;
  end if;
  select coalesce((select r.role::text from public.user_roles r where r.user_id = p_user), 'student') into v_role;
  select count(*)::integer into v_paid from public.orders o where o.user_id = p_user and o.status = 'paid';
  perform public.account_erase_core(p_user);
  perform public.log_course_action('user_deleted', p_user, p_user::text,
    jsonb_build_object('role', v_role, 'paid_orders', v_paid));
end;
$$;

-- ===================================================================== Permisos
-- Ayudas internas. No las ejecuta nadie por la API
revoke all on function public.instr_lesson_history(uuid) from public, anon, authenticated, service_role;
revoke all on function public.account_erase_core(uuid) from public, anon, authenticated, service_role;
revoke all on function public.account_delete_blocker(uuid) from public, anon, authenticated, service_role;
revoke all on function public.catalog_protect_published() from public, anon, authenticated, service_role;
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
