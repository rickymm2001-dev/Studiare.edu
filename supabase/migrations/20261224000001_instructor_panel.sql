-- Panel de instructor (D1 del plan de pregrado, docs/PLAN_PREGRADO.md sección 3 y bloque D1, docs/PANEL-INSTRUCTOR.md).
--
-- Qué agrega, solo lo que faltaba
--   - Funciones del instructor para crear y editar su materia, sus bloques, sus clases y sus cuestionarios,
--     publicar o esconder, borrar borradores y reordenar. Todas son security definer con search_path fijo, y todas
--     empiezan con instr_gate (sesión, rol instructor o admin y dispositivo activo)
--   - Archivos de clase (PDF e imágenes). La Edge Function lesson-file-upload valida dueño, tipo y tamaño, arma la
--     ruta <clase>/<uuid>.<ext> y llama a register_lesson_file con la llave de servicio. El instructor nunca
--     escribe storage_path, ya lo cierra lesson_assets_storage_guard de C2
--   - Consultas del instructor. Sus alumnos con acceso vigente (alias y avance, sin correo, sin teléfono y sin
--     promotor ni atribución), sus ventas (órdenes pagadas de sus productos, sin datos de pago ni del comprador) y
--     los totales por mes
--   - instructors, con la dirección de su página de citas. Solo https, validada aquí y con un check en la tabla
--
-- Reglas que se repiten aquí porque una función security definer se salta los disparadores de F1 (corren con
-- current_user igual al dueño, y esos disparadores solo actúan sobre authenticated y anon)
--   - Lo publicado no vuelve a borrador, no se mueve de lugar y no se borra. Para sacarlo de la vitrina se esconde
--   - Un borrador con algo publicado debajo no se borra. Nada con producto, con intentos o con inicios se borra
--   - Nunca se escribe instructor_id, is_free_sample, legacy_key, question_count, bunny_video_id ni storage_path
--     con la sesión. Los precios y los productos no se tocan en ninguna función de aquí
--   - Publicar pide lo mínimo. Una clase, un archivo o una pregunta. Un bloque, una clase publicada. Una materia,
--     un bloque publicado. Un cuestionario, al menos una pregunta
--   - Una materia, bloque, clase o cuestionario ajeno contesta igual que uno que no existe (42501, hint not_found)
--   - Los intentos de cuestionario ya hechos no se tocan. Con intentos de alumnos una pregunta no cambia de tipo y
--     un cuestionario no se borra. Quitar una pregunta sí se puede, C3 ya ignora sus respuestas
--
-- Qué decide el cliente de cada fallo lo dice el hint del error. Los mensajes van en español y no llevan datos
--
-- Es idempotente. Se corre después de 20261222000001_course_emails.sql. No edita las migraciones anteriores

-- ===================================================================== Dirección de la página de citas
create or replace function public.instr_valid_booking_url(p_url text) returns boolean
language sql immutable set search_path = public, pg_temp as $$
  select p_url is not null
    and char_length(p_url) <= 300
    and split_part(substr(p_url, 9), '/', 1) !~* 'xn--'
    and p_url ~* '^https://[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+(:[0-9]{1,5})?(/[^[:space:]<>"''\\]*)?$'
$$;

-- Nombre público, semblanza y página de citas de cada instructor (3 del plan). Ningún permiso para la API. Se lee y se
-- escribe por funciones, así la página de otra persona no se ve ni se pisa
create table if not exists public.instructors (
  user_id uuid primary key references auth.users (id) on delete cascade,
  public_name text check (char_length(public_name) between 1 and 80),
  bio text check (char_length(bio) <= 2000),
  booking_url text check (booking_url is null or public.instr_valid_booking_url(booking_url)),
  updated_at timestamptz not null default now()
);
alter table public.instructors enable row level security;
revoke all on public.instructors from public, anon, authenticated, service_role;

-- Rutas del cubo lesson-files que quedaron sin dueño al borrar un borrador. Solo las toca el servidor
create table if not exists public.lesson_file_cleanup (
  path text primary key check (char_length(path) <= 300),
  queued_at timestamptz not null default now()
);
alter table public.lesson_file_cleanup enable row level security;
revoke all on public.lesson_file_cleanup from public, anon, authenticated, service_role;

-- ===================================================================== Ayudas internas
-- Sesión, rol instructor o admin y dispositivo activo. Nadie la ejecuta por la API
create or replace function public.instr_gate() returns void
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null then
    raise exception 'Hace falta iniciar sesión' using errcode = '28000';
  end if;
  if not (public.is_admin() or public.current_app_role()::text = 'instructor') then
    raise exception 'Solo un instructor usa este panel' using errcode = '42501';
  end if;
  if not public.is_active_device() then
    raise exception 'Este dispositivo no es el activo de la cuenta' using errcode = '42501';
  end if;
end;
$$;

-- Lo ajeno y lo que no existe contestan igual
create or replace function public.instr_deny() returns void
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  raise exception 'No encontramos eso' using errcode = '42501', hint = 'not_found';
end;
$$;

create or replace function public.instr_fail(p_message text, p_hint text) returns void
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  raise exception '%', p_message using errcode = '22023', hint = p_hint;
end;
$$;

-- Texto recortado y de largo válido
create or replace function public.instr_text(p_text text, p_min integer, p_max integer, p_hint text) returns text
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v text := btrim(coalesce(p_text, ''));
begin
  if char_length(v) < p_min or char_length(v) > p_max then
    perform public.instr_fail('El texto no tiene un largo válido', p_hint);
  end if;
  return v;
end;
$$;

-- Dirección corta de un título, con sufijo para que no choque
create or replace function public.instr_slug(p_title text) returns text
language sql volatile set search_path = public, pg_temp as $$
  select coalesce(nullif(left(trim(both '-' from regexp_replace(
      translate(lower(coalesce(p_title, '')), 'áéíóúüñ', 'aeiouun'), '[^a-z0-9]+', '-', 'g')), 60), ''), 'sin-titulo')
    || '-' || substr(md5(random()::text || clock_timestamp()::text), 1, 6)
$$;

-- Si ese usuario administra esa clase. Es la comprobación de register_lesson_video, para las funciones que llama el
-- servidor con su llave y por eso no tienen auth.uid()
create or replace function public.instr_user_manages_lesson(p_user uuid, p_lesson uuid) returns boolean
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_role text;
begin
  if p_user is null or p_lesson is null then return false; end if;
  select coalesce((select ur.role::text from public.user_roles ur where ur.user_id = p_user), 'student') into v_role;
  return v_role in ('admin', 'owner')
    or (v_role = 'instructor' and exists (
      select 1 from public.lessons l
        join public.blocks b on b.id = l.block_id
        join public.subjects s on s.id = b.subject_id
      where l.id = p_lesson and s.instructor_id = p_user));
end;
$$;


-- ===================================================================== Bitácora del admin
-- Cuando quien escribe es admin y no el dueño de la materia, queda un renglón en la bitácora de D2. Se suma el tipo
-- nuevo a los que ya existan en el CHECK (los de D2 y los de otros bloques), sin reemplazar la lista. Idempotente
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
    from unnest(v_current || array[
      'access_granted', 'access_revoked', 'product_created', 'product_updated', 'price_added',
      'instructor_role_set', 'subject_instructor_set', 'alert_attended',
      'instructor_panel_write'
    ]) as x;
  alter table public.admin_course_actions drop constraint if exists admin_course_actions_action_check;
  execute format(
    'alter table public.admin_course_actions add constraint admin_course_actions_action_check check (action in (%s))',
    (select string_agg(quote_literal(x), ', ') from unnest(v_all) as x)
  );
end $$;

-- Materia a la que pertenece lo que se toca
create or replace function public.instr_subject_of(p_kind text, p_id uuid) returns uuid
language sql stable security definer set search_path = public, pg_temp as $$
  select case p_kind
    when 'subject' then (select s.id from public.subjects s where s.id = p_id)
    when 'block' then (select b.subject_id from public.blocks b where b.id = p_id)
    when 'lesson' then (select b.subject_id from public.lessons l join public.blocks b on b.id = l.block_id where l.id = p_id)
    when 'quiz' then (select coalesce(z.subject_id,
        (select b.subject_id from public.blocks b where b.id = z.block_id),
        (select b.subject_id from public.lessons l join public.blocks b on b.id = l.block_id where l.id = z.lesson_id))
      from public.quizzes z where z.id = p_id)
  end
$$;

-- Deja el renglón si p_actor es admin o dueño y la materia no es suya. Sin correos ni nombres en el detalle
create or replace function public.instr_audit(p_actor uuid, p_what text, p_kind text, p_id uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_subject uuid;
  v_owner uuid;
begin
  if p_actor is null
     or coalesce((select ur.role::text from public.user_roles ur where ur.user_id = p_actor), 'student') not in ('admin', 'owner') then
    return;
  end if;
  v_subject := public.instr_subject_of(p_kind, p_id);
  select s.instructor_id into v_owner from public.subjects s where s.id = v_subject;
  if v_owner is distinct from p_actor then
    insert into public.admin_course_actions (actor_id, action, target_user, target_id, detail)
      values (p_actor, 'instructor_panel_write', v_owner, coalesce(v_subject::text, p_id::text),
        jsonb_build_object('what', p_what, 'kind', p_kind, 'target', p_id));
  end if;
end;
$$;

-- ===================================================================== Materias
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
      (select count(*) from public.lessons l join public.blocks b on b.id = l.block_id where b.subject_id = s.id)
    from public.subjects s
    where s.instructor_id = auth.uid()
    order by s.position, s.title, s.id
    limit 200;
end;
$$;

-- La materia entera para el editor, con sus bloques, sus clases y sus cuestionarios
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
          from public.lessons l where l.block_id = b.id), '[]'::jsonb)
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

-- Un instructor crea materias a su nombre. El admin no, para que el dueño sea siempre un instructor. Nace en borrador
create or replace function public.instr_create_subject(p_title text, p_description text default '') returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_id uuid;
begin
  perform public.instr_gate();
  if public.current_app_role()::text <> 'instructor' then
    raise exception 'Pídele al admin que cree la materia y te la asigne' using errcode = '42501', hint = 'not_instructor';
  end if;
  insert into public.subjects (slug, title, description, instructor_id, status, position)
    values (
      public.instr_slug(p_title),
      public.instr_text(p_title, 1, 120, 'invalid_title'),
      public.instr_text(p_description, 0, 4000, 'invalid_text'),
      auth.uid(), 'draft',
      coalesce((select max(s.position) + 1 from public.subjects s where s.instructor_id = auth.uid()), 0))
    returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.instr_update_subject(p_subject uuid, p_title text, p_description text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.instr_gate();
  if p_subject is null or not public.can_manage_subject(p_subject) then
    perform public.instr_deny();
  end if;
  perform public.instr_audit(auth.uid(), 'update_subject', 'subject', p_subject);
  update public.subjects set
    title = public.instr_text(p_title, 1, 120, 'invalid_title'),
    description = public.instr_text(p_description, 0, 4000, 'invalid_text')
  where id = p_subject;
  if not found then
    perform public.instr_deny();
  end if;
end;
$$;

-- ===================================================================== Bloques
create or replace function public.instr_create_block(p_subject uuid, p_title text, p_description text default '')
returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_id uuid;
begin
  perform public.instr_gate();
  if p_subject is null or not public.can_manage_subject(p_subject) then
    perform public.instr_deny();
  end if;
  perform public.instr_audit(auth.uid(), 'create_block', 'subject', p_subject);
  perform 1 from public.subjects s where s.id = p_subject for update;
  if not found then
    perform public.instr_deny();
  end if;
  insert into public.blocks (subject_id, slug, title, description, status, position)
    values (
      p_subject,
      public.instr_slug(p_title),
      public.instr_text(p_title, 1, 120, 'invalid_title'),
      public.instr_text(p_description, 0, 4000, 'invalid_text'),
      'draft',
      coalesce((select max(b.position) + 1 from public.blocks b where b.subject_id = p_subject), 0))
    returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.instr_update_block(p_block uuid, p_title text, p_description text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.instr_gate();
  if p_block is null or not public.can_manage_block(p_block) then
    perform public.instr_deny();
  end if;
  perform public.instr_audit(auth.uid(), 'update_block', 'block', p_block);
  update public.blocks set
    title = public.instr_text(p_title, 1, 120, 'invalid_title'),
    description = public.instr_text(p_description, 0, 4000, 'invalid_text')
  where id = p_block;
  if not found then
    perform public.instr_deny();
  end if;
end;
$$;

-- ===================================================================== Clases
create or replace function public.instr_create_lesson(
  p_block uuid, p_title text, p_description text default '', p_duration_seconds integer default null
) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_id uuid;
begin
  perform public.instr_gate();
  if p_block is null or not public.can_manage_block(p_block) then
    perform public.instr_deny();
  end if;
  perform public.instr_audit(auth.uid(), 'create_lesson', 'block', p_block);
  perform 1 from public.blocks b where b.id = p_block for update;
  if not found then
    perform public.instr_deny();
  end if;
  if p_duration_seconds is not null and p_duration_seconds not between 0 and 86400 then
    perform public.instr_fail('La duración no es válida', 'invalid_duration');
  end if;
  insert into public.lessons (block_id, title, description, duration_seconds, status, position)
    values (
      p_block,
      public.instr_text(p_title, 1, 160, 'invalid_title'),
      public.instr_text(p_description, 0, 4000, 'invalid_text'),
      p_duration_seconds, 'draft',
      coalesce((select max(l.position) + 1 from public.lessons l where l.block_id = p_block), 0))
    returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.instr_update_lesson(
  p_lesson uuid, p_title text, p_description text, p_duration_seconds integer
) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.instr_gate();
  if p_lesson is null or not public.can_manage_lesson(p_lesson) then
    perform public.instr_deny();
  end if;
  if p_duration_seconds is not null and p_duration_seconds not between 0 and 86400 then
    perform public.instr_fail('La duración no es válida', 'invalid_duration');
  end if;
  perform public.instr_audit(auth.uid(), 'update_lesson', 'lesson', p_lesson);
  update public.lessons set
    title = public.instr_text(p_title, 1, 160, 'invalid_title'),
    description = public.instr_text(p_description, 0, 4000, 'invalid_text'),
    duration_seconds = p_duration_seconds
  where id = p_lesson;
  if not found then
    perform public.instr_deny();
  end if;
end;
$$;

-- La clase para el editor, con lo que tiene cargado. Sin el id del video ni la ruta de los archivos, que el editor no
-- necesita. Solo qué hay y de dónde viene
create or replace function public.instr_get_lesson(p_lesson uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v jsonb;
begin
  perform public.instr_gate();
  if p_lesson is null or not public.can_manage_lesson(p_lesson) then
    perform public.instr_deny();
  end if;
  select jsonb_build_object(
    'id', l.id, 'block_id', l.block_id, 'subject_id', b.subject_id, 'title', l.title,
    'description', l.description, 'duration_seconds', l.duration_seconds, 'status', l.status,
    'is_free_sample', l.is_free_sample,
    'assets', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', a.id, 'kind', a.kind, 'part', a.part, 'title', a.title, 'duration_seconds', a.duration_seconds,
        'source', case when a.bunny_video_id is not null then 'bunny' when a.youtube_id is not null then 'youtube' else 'storage' end
      ) order by a.kind, a.part)
      from public.lesson_assets a where a.lesson_id = l.id), '[]'::jsonb)
  ) into v
  from public.lessons l join public.blocks b on b.id = l.block_id
  where l.id = p_lesson;
  if v is null then
    perform public.instr_deny();
  end if;
  return v;
end;
$$;

-- ===================================================================== Estado, borrado y orden
-- Publicar o esconder una materia, un bloque o una clase. Lo que ya salió de borrador no vuelve
create or replace function public.instr_set_status(p_kind text, p_id uuid, p_status text) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_old text;
  v_ok boolean;
begin
  perform public.instr_gate();
  if coalesce(p_kind not in ('subject', 'block', 'lesson'), true) or coalesce(p_status not in ('published', 'hidden'), true)
     or p_id is null then
    perform public.instr_fail('Datos no válidos', 'invalid');
  end if;
  if p_kind = 'subject' then
    if not public.can_manage_subject(p_id) then perform public.instr_deny(); end if;
    select s.status into v_old from public.subjects s where s.id = p_id for update;
  elsif p_kind = 'block' then
    if not public.can_manage_block(p_id) then perform public.instr_deny(); end if;
    select b.status into v_old from public.blocks b where b.id = p_id for update;
  else
    if not public.can_manage_lesson(p_id) then perform public.instr_deny(); end if;
    select l.status into v_old from public.lessons l where l.id = p_id for update;
  end if;
  if v_old is null then
    perform public.instr_deny();
  end if;
  perform public.instr_audit(auth.uid(), 'set_status', p_kind, p_id);
  if v_old = p_status then
    return p_status;
  end if;
  if p_status = 'hidden' then
    if v_old = 'draft' then
      perform public.instr_fail('Un borrador no se esconde, se publica o se borra', 'cannot_hide_draft');
    end if;
  else
    -- Publicar pide lo mínimo
    if p_kind = 'lesson' then
      v_ok := exists (select 1 from public.lesson_assets a where a.lesson_id = p_id)
        or exists (select 1 from public.quizzes z where z.lesson_id = p_id and z.status = 'published' and z.question_count > 0);
      if not v_ok then
        perform public.instr_fail('Sube un video o un archivo, o arma un cuestionario, antes de publicar la clase', 'needs_content');
      end if;
    elsif p_kind = 'block' then
      if not exists (select 1 from public.lessons l where l.block_id = p_id and l.status = 'published') then
        perform public.instr_fail('Publica al menos una clase antes de publicar el bloque', 'needs_lesson');
      end if;
    else
      if not exists (select 1 from public.blocks b where b.subject_id = p_id and b.status = 'published') then
        perform public.instr_fail('Publica al menos un bloque antes de publicar la materia', 'needs_block');
      end if;
    end if;
  end if;
  if p_kind = 'subject' then
    update public.subjects set status = p_status where id = p_id;
  elsif p_kind = 'block' then
    update public.blocks set status = p_status where id = p_id;
  else
    update public.lessons set status = p_status where id = p_id;
  end if;
  return p_status;
end;
$$;

-- Borra solo un borrador. Con algo publicado debajo, con un producto o con cuestionarios que ya se contestaron no
create or replace function public.instr_delete(p_kind text, p_id uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_status text;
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
  if v_status <> 'draft' then
    perform public.instr_fail('Lo publicado no se borra. Para sacarlo de la vitrina se esconde', 'not_draft');
  end if;
  perform public.instr_audit(auth.uid(), 'delete', p_kind, p_id);
  if (p_kind = 'subject' and (
        exists (select 1 from public.blocks b where b.subject_id = p_id and b.status <> 'draft')
        or exists (select 1 from public.lessons l join public.blocks b on b.id = l.block_id
                   where b.subject_id = p_id and l.status <> 'draft')))
     or (p_kind = 'block' and exists (select 1 from public.lessons l where l.block_id = p_id and l.status <> 'draft')) then
    perform public.instr_fail('Hay contenido publicado debajo. Primero se esconde', 'has_published_below');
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

-- Nuevo orden de los bloques de una materia (p_parent es la materia) o de las clases de un bloque (p_parent es el
-- bloque). Debe traer todos los hermanos, una vez cada uno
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
    select coalesce(array_agg(l.id order by l.id), '{}') into v_current from public.lessons l where l.block_id = p_parent;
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

-- ===================================================================== Cuestionarios
create or replace function public.instr_list_quizzes(p_scope text, p_id uuid)
returns table (id uuid, title text, status text, time_limit_seconds integer, question_count integer, "position" integer)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
begin
  perform public.instr_gate();
  if coalesce(p_scope not in ('lesson', 'block', 'subject'), true) or p_id is null
     or not public.can_manage_quiz_scope(
       case when p_scope = 'lesson' then p_id end, case when p_scope = 'block' then p_id end,
       case when p_scope = 'subject' then p_id end) then
    perform public.instr_deny();
  end if;
  return query
    select z.id, z.title, z.status, z.time_limit_seconds, z.question_count, z.position
    from public.quizzes z
    where (p_scope = 'lesson' and z.lesson_id = p_id) or (p_scope = 'block' and z.block_id = p_id)
       or (p_scope = 'subject' and z.subject_id = p_id)
    order by z.position, z.created_at, z.id;
end;
$$;

-- El cuestionario completo, con las correctas. Solo para quien lo administra
create or replace function public.instr_get_quiz(p_quiz uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v jsonb;
begin
  perform public.instr_gate();
  if p_quiz is null or not public.can_manage_quiz(p_quiz) then
    perform public.instr_deny();
  end if;
  select jsonb_build_object(
    'id', z.id, 'title', z.title, 'status', z.status, 'time_limit_seconds', z.time_limit_seconds,
    'question_count', z.question_count,
    'scope', case when z.lesson_id is not null then 'lesson' when z.block_id is not null then 'block' else 'subject' end,
    'has_attempts', exists (select 1 from public.quiz_attempts t where t.quiz_id = z.id and not t.staff),
    'questions', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', k.id, 'position', k.position, 'kind', k.kind, 'prompt', k.prompt, 'options', k.options,
        'correct', k.correct, 'explanation', k.explanation, 'bias_tags', k.bias_tags
      ) order by k.position, k.created_at, k.id)
      from public.quiz_questions k where k.quiz_id = z.id), '[]'::jsonb)
  ) into v
  from public.quizzes z where z.id = p_quiz;
  if v is null then
    perform public.instr_deny();
  end if;
  return v;
end;
$$;

create or replace function public.instr_create_quiz(
  p_scope text, p_scope_id uuid, p_title text, p_time_limit_seconds integer default null
) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_id uuid;
begin
  perform public.instr_gate();
  if coalesce(p_scope not in ('lesson', 'block', 'subject'), true) or p_scope_id is null
     or not public.can_manage_quiz_scope(
       case when p_scope = 'lesson' then p_scope_id end, case when p_scope = 'block' then p_scope_id end,
       case when p_scope = 'subject' then p_scope_id end) then
    perform public.instr_deny();
  end if;
  if p_time_limit_seconds is not null and p_time_limit_seconds not between 60 and 14400 then
    perform public.instr_fail('El tiempo límite no es válido', 'invalid_time');
  end if;
  perform public.instr_audit(auth.uid(), 'create_quiz', p_scope, p_scope_id);
  insert into public.quizzes (lesson_id, block_id, subject_id, title, status, time_limit_seconds, position)
    values (
      case when p_scope = 'lesson' then p_scope_id end,
      case when p_scope = 'block' then p_scope_id end,
      case when p_scope = 'subject' then p_scope_id end,
      public.instr_text(p_title, 1, 160, 'invalid_title'), 'draft', p_time_limit_seconds,
      coalesce((select max(z.position) + 1 from public.quizzes z
        where (p_scope = 'lesson' and z.lesson_id = p_scope_id) or (p_scope = 'block' and z.block_id = p_scope_id)
          or (p_scope = 'subject' and z.subject_id = p_scope_id)), 0))
    returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.instr_update_quiz(p_quiz uuid, p_title text, p_time_limit_seconds integer) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.instr_gate();
  if p_quiz is null or not public.can_manage_quiz(p_quiz) then
    perform public.instr_deny();
  end if;
  if p_time_limit_seconds is not null and p_time_limit_seconds not between 60 and 14400 then
    perform public.instr_fail('El tiempo límite no es válido', 'invalid_time');
  end if;
  perform public.instr_audit(auth.uid(), 'update_quiz', 'quiz', p_quiz);
  update public.quizzes set
    title = public.instr_text(p_title, 1, 160, 'invalid_title'),
    time_limit_seconds = p_time_limit_seconds
  where id = p_quiz;
  if not found then
    perform public.instr_deny();
  end if;
end;
$$;

create or replace function public.instr_set_quiz_status(p_quiz uuid, p_status text) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_old text;
  v_count integer;
begin
  perform public.instr_gate();
  if coalesce(p_status not in ('published', 'hidden'), true) or p_quiz is null then
    perform public.instr_fail('Datos no válidos', 'invalid');
  end if;
  if not public.can_manage_quiz(p_quiz) then
    perform public.instr_deny();
  end if;
  select z.status, z.question_count into v_old, v_count from public.quizzes z where z.id = p_quiz for update;
  if v_old is null then
    perform public.instr_deny();
  end if;
  if v_old = p_status then
    return p_status;
  end if;
  perform public.instr_audit(auth.uid(), 'set_quiz_status', 'quiz', p_quiz);
  if p_status = 'hidden' and v_old = 'draft' then
    perform public.instr_fail('Un borrador no se esconde, se publica o se borra', 'cannot_hide_draft');
  end if;
  if p_status = 'published' and v_count < 1 then
    perform public.instr_fail('Agrega al menos una pregunta antes de publicar', 'needs_questions');
  end if;
  update public.quizzes set status = p_status where id = p_quiz;
  return p_status;
end;
$$;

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
  if exists (select 1 from public.quiz_attempts t where t.quiz_id = p_quiz)
     or exists (select 1 from public.quiz_attempt_starts t where t.quiz_id = p_quiz) then
    perform public.instr_fail('Este cuestionario ya tiene intentos y no se borra', 'has_attempts');
  end if;
  perform public.instr_audit(auth.uid(), 'delete_quiz', 'quiz', p_quiz);
  delete from public.quizzes where id = p_quiz;
end;
$$;

-- Crea la pregunta (p_id nulo) o la reemplaza. La forma de cada tipo la revisa el check de la tabla, con el
-- contrato de docs/CUESTIONARIOS.md. Con intentos de alumnos una pregunta no cambia de tipo
create or replace function public.instr_save_question(
  p_quiz uuid, p_id uuid, p_kind text, p_prompt text, p_options jsonb, p_correct jsonb,
  p_explanation text default '', p_bias_tags jsonb default '[]'::jsonb
) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_id uuid := p_id;
  v_old_kind text;
begin
  perform public.instr_gate();
  if p_quiz is null or not public.can_manage_quiz(p_quiz) then
    perform public.instr_deny();
  end if;
  perform 1 from public.quizzes z where z.id = p_quiz for update;
  if not found then
    perform public.instr_deny();
  end if;
  if p_kind is null or p_kind not in ('single', 'multiple', 'true_false', 'fill_blank') then
    perform public.instr_fail('El tipo de pregunta no es válido', 'invalid_question');
  end if;
  perform public.instr_audit(auth.uid(), 'save_question', 'quiz', p_quiz);
  begin
    if p_id is null then
      insert into public.quiz_questions (quiz_id, position, kind, prompt, options, correct, explanation, bias_tags)
        values (
          p_quiz,
          coalesce((select max(k.position) + 1 from public.quiz_questions k where k.quiz_id = p_quiz), 0),
          p_kind, public.instr_text(p_prompt, 1, 4000, 'invalid_question'),
          coalesce(p_options, '[]'::jsonb), p_correct,
          public.instr_text(p_explanation, 0, 4000, 'invalid_text'), coalesce(p_bias_tags, '[]'::jsonb))
        returning id into v_id;
    else
      select k.kind into v_old_kind from public.quiz_questions k where k.id = p_id and k.quiz_id = p_quiz for update;
      if v_old_kind is null then
        perform public.instr_deny();
      end if;
      if v_old_kind <> p_kind
         and exists (select 1 from public.quiz_attempts t where t.quiz_id = p_quiz and not t.staff) then
        perform public.instr_fail('Con intentos ya hechos la pregunta no cambia de tipo. Crea otra', 'has_attempts');
      end if;
      update public.quiz_questions set
        kind = p_kind, prompt = public.instr_text(p_prompt, 1, 4000, 'invalid_question'),
        options = coalesce(p_options, '[]'::jsonb), correct = p_correct,
        explanation = public.instr_text(p_explanation, 0, 4000, 'invalid_text'),
        bias_tags = coalesce(p_bias_tags, '[]'::jsonb)
      where id = p_id and quiz_id = p_quiz;
    end if;
  exception when check_violation then
    raise exception 'La pregunta no tiene una forma válida' using errcode = '22023', hint = 'invalid_question';
  end;
  return v_id;
end;
$$;

create or replace function public.instr_delete_question(p_question uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_quiz uuid;
  v_status text;
  v_count integer;
begin
  perform public.instr_gate();
  select k.quiz_id into v_quiz from public.quiz_questions k where k.id = p_question;
  if v_quiz is null or not public.can_manage_quiz(v_quiz) then
    perform public.instr_deny();
  end if;
  select z.status into v_status from public.quizzes z where z.id = v_quiz for update;
  select count(*) into v_count from public.quiz_questions k where k.quiz_id = v_quiz;
  if v_status <> 'draft' and v_count <= 1 then
    perform public.instr_fail('Un cuestionario publicado conserva al menos una pregunta', 'last_question');
  end if;
  perform public.instr_audit(auth.uid(), 'delete_question', 'quiz', v_quiz);
  delete from public.quiz_questions where id = p_question and quiz_id = v_quiz;
end;
$$;

create or replace function public.instr_reorder_questions(p_quiz uuid, p_ids uuid[]) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.instr_gate();
  if p_quiz is null or p_ids is null or not public.can_manage_quiz(p_quiz) then
    perform public.instr_deny();
  end if;
  perform 1 from public.quizzes z where z.id = p_quiz for update;
  if (select coalesce(array_agg(x order by x), '{}') from unnest(p_ids) x)
     is distinct from (select coalesce(array_agg(k.id order by k.id), '{}') from public.quiz_questions k where k.quiz_id = p_quiz) then
    perform public.instr_fail('El orden debe traer todas las preguntas, una vez cada una', 'bad_order');
  end if;
  perform public.instr_audit(auth.uid(), 'reorder_questions', 'quiz', p_quiz);
  update public.quiz_questions k set position = o.n - 1
    from unnest(p_ids) with ordinality as o(id, n) where k.id = o.id and k.quiz_id = p_quiz;
end;
$$;

-- ===================================================================== Archivos de clase (los llama el servidor)
-- Solo con la llave de servicio. La Edge Function lesson-file-upload ya comprobó con el token del instructor que
-- administra la clase, sniffeó el tipo del archivo, lo subió al bucket privado y armó la ruta. Aquí se vuelve a
-- comprobar al usuario y se exige que la ruta tenga la forma exacta <clase>/<uuid>.<ext>. La parte sale de lo
-- que ya hay, y no se escribe desde la sesión
create or replace function public.register_lesson_file(
  p_user uuid, p_lesson uuid, p_path text, p_kind text, p_title text default ''
) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_id uuid;
  v_part integer;
begin
  if p_user is null or p_lesson is null or p_path is null or p_kind not in ('pdf', 'image') then
    raise exception 'Faltan datos' using errcode = '22023';
  end if;
  if not public.instr_user_manages_lesson(p_user, p_lesson) then
    raise exception 'No puedes administrar esa clase' using errcode = '42501';
  end if;
  if p_path !~ ('^' || p_lesson::text || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(pdf|png|jpg|webp)$')
     or (p_kind = 'pdf') <> (p_path like '%.pdf') then
    raise exception 'La ruta del archivo no es válida' using errcode = '22023', hint = 'invalid_file';
  end if;
  perform 1 from public.lessons l where l.id = p_lesson for update;
  select min(n) into v_part from generate_series(1, 20) n
    where not exists (select 1 from public.lesson_assets a where a.lesson_id = p_lesson and a.kind = p_kind and a.part = n);
  if v_part is null then
    raise exception 'Ya hay demasiados archivos de ese tipo en la clase' using errcode = '22023', hint = 'too_many_files';
  end if;
  perform public.instr_audit(p_user, 'upload_file', 'lesson', p_lesson);
  insert into public.lesson_assets (lesson_id, kind, part, title, storage_path)
    values (p_lesson, p_kind, v_part, left(btrim(coalesce(p_title, '')), 200), p_path)
    returning id into v_id;
  return v_id;
end;
$$;

-- Quita un archivo (no un video) y devuelve su ruta para que la función borre el objeto del bucket. En una clase ya
-- publicada no se quita lo último que tiene, para que no quede vacía
create or replace function public.remove_lesson_file(p_user uuid, p_asset uuid) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_lesson uuid;
  v_kind text;
  v_path text;
  v_status text;
begin
  select a.lesson_id, a.kind, a.storage_path into v_lesson, v_kind, v_path
    from public.lesson_assets a where a.id = p_asset for update;
  if v_lesson is null or not public.instr_user_manages_lesson(p_user, v_lesson) then
    raise exception 'No encontramos eso' using errcode = '42501', hint = 'not_found';
  end if;
  if v_kind not in ('pdf', 'image') then
    raise exception 'Solo se quitan archivos desde aquí' using errcode = '22023', hint = 'invalid_file';
  end if;
  select l.status into v_status from public.lessons l where l.id = v_lesson for update;
  if v_status <> 'draft'
     and (select count(*) from public.lesson_assets a where a.lesson_id = v_lesson) <= 1
     and not exists (select 1 from public.quizzes z where z.lesson_id = v_lesson and z.status = 'published' and z.question_count > 0) then
    raise exception 'Una clase publicada conserva al menos un archivo, un video o un cuestionario'
      using errcode = '22023', hint = 'last_asset';
  end if;
  perform public.instr_audit(p_user, 'remove_file', 'lesson', v_lesson);
  delete from public.lesson_assets where id = p_asset;
  return v_path;
end;
$$;


-- ===================================================================== Candado de archivos (las llama la Edge Function con el token del usuario)
-- Sesión, rol instructor o admin con segundo factor, dispositivo activo y administrar esa clase. Antes de tocar nada
-- con la llave de servicio
create or replace function public.instr_can_upload_file(p_lesson uuid) returns boolean
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform public.instr_gate();
  if p_lesson is null or not public.can_manage_lesson(p_lesson) then
    perform public.instr_deny();
  end if;
  return true;
end;
$$;

-- Que el archivo sea de una clase que quien llama administra, y sea un PDF o una imagen. Devuelve la clase
create or replace function public.instr_check_remove_file(p_asset uuid) returns uuid
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_lesson uuid;
  v_kind text;
begin
  perform public.instr_gate();
  select a.lesson_id, a.kind into v_lesson, v_kind from public.lesson_assets a where a.id = p_asset;
  if v_lesson is null or not public.can_manage_lesson(v_lesson) then
    perform public.instr_deny();
  end if;
  if v_kind not in ('pdf', 'image') then
    perform public.instr_fail('Solo se quitan archivos desde aquí', 'invalid_file');
  end if;
  return v_lesson;
end;
$$;

-- Limpieza del cubo, solo con la llave de servicio
create or replace function public.take_lesson_file_cleanup(p_limit integer default 50) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(c.path), '[]'::jsonb)
  from (select path from public.lesson_file_cleanup order by queued_at, path limit greatest(1, least(coalesce(p_limit, 50), 200))) c
$$;

create or replace function public.clear_lesson_file_cleanup(p_paths text[]) returns integer
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_n integer;
begin
  delete from public.lesson_file_cleanup where path = any(coalesce(p_paths, '{}'));
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;

-- ===================================================================== Alumnos
-- Quién tiene acceso vigente a sus materias, por materia. Solo el alias (el seudónimo de la cuenta), nunca correo,
-- teléfono, promotor ni atribución, y sin el id de la cuenta. Cuenta el acceso de compra o dado a mano a la materia,
-- a uno de sus bloques o a una de sus clases. El de todos los cursos no entra, porque no es de esta materia. El
-- avance son las clases a las que esa persona tiene acceso en la materia y que vio casi completas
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
          and coalesce(public.lesson_watch_percent(pg.uid, l.id), 0) >= 90),
      (select count(*)::integer from public.lessons l join public.blocks b on b.id = l.block_id
        where b.subject_id = pg.sid and public.has_access(pg.uid, l.id))
    from paged pg
    order by pg.who, pg.uid, pg.sid;
end;
$$;

-- ===================================================================== Ventas
-- Órdenes pagadas de productos de sus cursos, con fecha, de qué materia y el monto cobrado. Sin quién compró ni
-- datos de pago. Una orden reembolsada o en disputa ya no cuenta, porque su estado deja de ser pagada. Solo lo
-- que se vende de sus materias. Los planes no son de ninguna materia y no salen
create or replace function public.instr_sales(
  p_from date default null, p_to date default null, p_limit integer default 100, p_offset integer default 0
) returns table (paid_at timestamptz, kind text, title text, subject_title text, amount_mxn numeric)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
begin
  perform public.instr_gate();
  return query
    select o.paid_at, p.kind, coalesce(l.title, b.title, s.title), s.title, o.charged_mxn
    from public.orders o
    join public.products p on p.id = o.product_id
    left join public.lessons l on l.id = p.lesson_id
    left join public.blocks b on b.id = coalesce(p.block_id, l.block_id)
    join public.subjects s on s.id = coalesce(p.subject_id, b.subject_id)
    where o.status = 'paid' and s.instructor_id = auth.uid()
      and (p_from is null or o.paid_at >= (p_from::timestamp at time zone 'America/Mexico_City'))
      and (p_to is null or o.paid_at < ((p_to + 1)::timestamp at time zone 'America/Mexico_City'))
    order by o.paid_at desc, o.id
    limit greatest(1, least(coalesce(p_limit, 100), 200)) offset greatest(0, coalesce(p_offset, 0));
end;
$$;

create or replace function public.instr_sales_by_month(p_months integer default 12)
returns table (month date, orders bigint, total_mxn numeric)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
begin
  perform public.instr_gate();
  return query
    select date_trunc('month', o.paid_at at time zone 'America/Mexico_City')::date, count(*), sum(o.charged_mxn)
    from public.orders o
    join public.products p on p.id = o.product_id
    left join public.lessons l on l.id = p.lesson_id
    left join public.blocks b on b.id = coalesce(p.block_id, l.block_id)
    join public.subjects s on s.id = coalesce(p.subject_id, b.subject_id)
    where o.status = 'paid' and s.instructor_id = auth.uid()
      and o.paid_at >= date_trunc('month', now() at time zone 'America/Mexico_City') at time zone 'America/Mexico_City'
        - make_interval(months => greatest(1, least(coalesce(p_months, 12), 36)) - 1)
    group by 1
    order by 1 desc;
end;
$$;

-- ===================================================================== Página de citas
create or replace function public.instr_my_profile() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform public.instr_gate();
  return coalesce(
    (select jsonb_build_object('booking_url', i.booking_url) from public.instructors i where i.user_id = auth.uid()),
    jsonb_build_object('booking_url', null));
end;
$$;

-- Guarda la dirección de su página de citas. Vacía la quita. Solo https y sin espacios ni credenciales
create or replace function public.instr_set_booking_url(p_url text) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v text := nullif(btrim(coalesce(p_url, '')), '');
begin
  perform public.instr_gate();
  if v is not null and not public.instr_valid_booking_url(v) then
    perform public.instr_fail('La dirección debe empezar con https y ser una dirección válida', 'invalid_url');
  end if;
  insert into public.instructors (user_id, booking_url) values (auth.uid(), v)
  on conflict (user_id) do update set booking_url = excluded.booking_url, updated_at = now();
  return v;
end;
$$;

-- ===================================================================== Permisos de las funciones
-- Las ayudas internas no las ejecuta nadie por la API
revoke all on function public.instr_valid_booking_url(text) from public, anon, authenticated, service_role;
revoke all on function public.instr_gate() from public, anon, authenticated, service_role;
revoke all on function public.instr_deny() from public, anon, authenticated, service_role;
revoke all on function public.instr_fail(text, text) from public, anon, authenticated, service_role;
revoke all on function public.instr_text(text, integer, integer, text) from public, anon, authenticated, service_role;
revoke all on function public.instr_slug(text) from public, anon, authenticated, service_role;
revoke all on function public.instr_user_manages_lesson(uuid, uuid) from public, anon, authenticated, service_role;
revoke all on function public.instr_subject_of(text, uuid) from public, anon, authenticated, service_role;
revoke all on function public.instr_audit(uuid, text, text, uuid) from public, anon, authenticated, service_role;

-- Del instructor y del admin, con instr_gate por dentro
do $$
declare
  f text;
begin
  foreach f in array array[
    'instr_list_subjects()', 'instr_get_subject(uuid)', 'instr_create_subject(text, text)',
    'instr_update_subject(uuid, text, text)', 'instr_create_block(uuid, text, text)',
    'instr_update_block(uuid, text, text)', 'instr_create_lesson(uuid, text, text, integer)',
    'instr_update_lesson(uuid, text, text, integer)', 'instr_get_lesson(uuid)', 'instr_set_status(text, uuid, text)',
    'instr_delete(text, uuid)', 'instr_reorder(text, uuid, uuid[])', 'instr_list_quizzes(text, uuid)',
    'instr_get_quiz(uuid)', 'instr_create_quiz(text, uuid, text, integer)', 'instr_update_quiz(uuid, text, integer)',
    'instr_set_quiz_status(uuid, text)', 'instr_delete_quiz(uuid)',
    'instr_save_question(uuid, uuid, text, text, jsonb, jsonb, text, jsonb)', 'instr_delete_question(uuid)',
    'instr_reorder_questions(uuid, uuid[])', 'instr_students(uuid, integer, integer)',
    'instr_sales(date, date, integer, integer)', 'instr_sales_by_month(integer)', 'instr_my_profile()',
    'instr_set_booking_url(text)', 'instr_can_upload_file(uuid)', 'instr_check_remove_file(uuid)'
  ] loop
    execute format('revoke all on function public.%s from public, anon, authenticated, service_role', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

-- Del servidor
revoke all on function public.register_lesson_file(uuid, uuid, text, text, text)
  from public, anon, authenticated, service_role;
grant execute on function public.register_lesson_file(uuid, uuid, text, text, text) to service_role;
revoke all on function public.remove_lesson_file(uuid, uuid) from public, anon, authenticated, service_role;
grant execute on function public.remove_lesson_file(uuid, uuid) to service_role;
revoke all on function public.take_lesson_file_cleanup(integer) from public, anon, authenticated, service_role;
grant execute on function public.take_lesson_file_cleanup(integer) to service_role;
revoke all on function public.clear_lesson_file_cleanup(text[]) from public, anon, authenticated, service_role;
grant execute on function public.clear_lesson_file_cleanup(text[]) to service_role;

-- Comprobación
select
  (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname like 'instr\_%') as funciones_instructor,
  has_function_privilege('anon', 'public.instr_students(uuid, integer, integer)', 'execute') as anonimo_ve_alumnos,
  has_function_privilege('authenticated', 'public.register_lesson_file(uuid, uuid, text, text, text)', 'execute')
    as sesion_registra_archivos,
  has_table_privilege('authenticated', 'public.instructors', 'select') as sesion_lee_instructores;
