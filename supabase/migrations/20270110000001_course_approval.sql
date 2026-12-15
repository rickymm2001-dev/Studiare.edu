-- Aprobación de cursos, clases de muestra y precios en borrador (tablero del administrador).
--
-- Qué agrega
--   - El estado pending (pendiente de aprobación) en subjects, blocks y lessons, con approved_at y approved_by. Lo que
--     un instructor pide publicar y nunca se ha aprobado queda en pending. Lo que publica un admin o dueño queda
--     published directo. Lo que ya estaba publicado o escondido se marca como aprobado aquí mismo, así nada cambia
--   - Aprobado una vez, aprobado siempre. Esconder y volver a publicar no pide otra aprobación, ni editar una clase
--   - admin_approve_course_node(tipo, id). Aprueba una clase, una unidad o el curso con lo pending que tenga dentro, y
--     publica a los padres que estén draft o pending. Una clase sin precio de un solo pago y que no es de muestra no se
--     aprueba y sale en missing_price. Los borradores que el instructor no ha enviado se quedan como están
--   - admin_pending_counts(). Clases pending y cursos con algo pending dentro
--   - admin_set_free_sample(tipo, id, sí o no). Marca o desmarca una clase, o todas las de una unidad o un curso
--   - course_price_drafts. Los precios que el admin va tecleando, guardados por curso y sin efecto en la tienda. Solo
--     se leen y se escriben con admin_read_price_draft, admin_save_price_draft y admin_clear_price_draft
--
-- Quién ve pending
--   Nadie de fuera, igual que draft. Las políticas de lectura ya piden published. Las funciones que aceptaban todo
--   menos el borrador (has_access y las que cuentan clases de un bloque) ahora piden published o hidden. Si no, una clase
--   pending dentro de un bloque ya publicado le quitaría al alumno el cuestionario del bloque, porque esa clase contaría
--   como una que no puede abrir. El instructor dueño y el admin la siguen viendo y editando
--   Los cuestionarios no llevan aprobación, siguen con draft, published y hidden
--
-- Las dos puertas
--   - instr_set_status, la del panel. Contesta el estado en que quedó, que puede ser pending
--   - La escritura directa por la API, que las políticas le permiten al instructor en lo suyo. El disparador
--     catalog_approval_guard aplica la misma regla, y ninguna sesión escribe approved_at ni approved_by
--
-- Es idempotente. Se corre después de 20270104000001_partial_exam.sql. No edita las migraciones anteriores

-- ===================================================================== Estado y sello de aprobación
alter table public.subjects add column if not exists approved_at timestamptz;
alter table public.subjects add column if not exists approved_by uuid;
alter table public.blocks add column if not exists approved_at timestamptz;
alter table public.blocks add column if not exists approved_by uuid;
alter table public.lessons add column if not exists approved_at timestamptz;
alter table public.lessons add column if not exists approved_by uuid;
comment on column public.lessons.approved_by is
  'Quién la aprobó. Vacío si se publicó antes de la aprobación o la publicó el servidor. Sin llave a auth.users';

alter table public.subjects drop constraint if exists subjects_status_check;
alter table public.subjects add constraint subjects_status_check
  check (status in ('draft', 'pending', 'published', 'hidden'));
alter table public.blocks drop constraint if exists blocks_status_check;
alter table public.blocks add constraint blocks_status_check
  check (status in ('draft', 'pending', 'published', 'hidden'));
alter table public.lessons drop constraint if exists lessons_status_check;
alter table public.lessons add constraint lessons_status_check
  check (status in ('draft', 'pending', 'published', 'hidden'));

-- Lo que ya se vendía queda aprobado. Con el disparador de updated_at apagado, para no mover la fecha de cambio de todo
-- el catálogo
alter table public.subjects disable trigger subjects_touch;
alter table public.blocks disable trigger blocks_touch;
alter table public.lessons disable trigger lessons_touch;
update public.subjects set approved_at = now() where status in ('published', 'hidden') and approved_at is null;
update public.blocks set approved_at = now() where status in ('published', 'hidden') and approved_at is null;
update public.lessons set approved_at = now() where status in ('published', 'hidden') and approved_at is null;
alter table public.subjects enable trigger subjects_touch;
alter table public.blocks enable trigger blocks_touch;
alter table public.lessons enable trigger lessons_touch;

-- ===================================================================== Disparadores
-- Aprobación en cualquier vía. Su nombre va antes que *_protect_published en orden alfabético, así la protección de lo
-- publicado ve el estado que de verdad va a quedar
create or replace function public.catalog_approval_guard() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  if current_user in ('authenticated', 'anon') then
    if (tg_op = 'INSERT' and (new.approved_at is not null or new.approved_by is not null))
       or (tg_op = 'UPDATE' and (new.approved_at is distinct from old.approved_at
            or new.approved_by is distinct from old.approved_by)) then
      raise exception 'La aprobación la guarda el servidor' using errcode = '42501';
    end if;
    if new.approved_at is null and not public.is_admin() then
      if new.status = 'published' then
        new.status := 'pending';
      elsif new.status = 'hidden' then
        raise exception 'Lo que todavía no se aprueba no se esconde' using errcode = '42501';
      end if;
    end if;
  end if;
  -- Lo que llega a publicado o escondido queda aprobado para siempre. auth.uid() es vacío si lo publicó el servidor
  if new.status in ('published', 'hidden') and new.approved_at is null then
    new.approved_at := now();
    new.approved_by := auth.uid();
  end if;
  return new;
end;
$$;

do $$
declare
  t text;
begin
  foreach t in array array['subjects', 'blocks', 'lessons'] loop
    if not exists (
      select 1 from pg_trigger where tgname = t || '_approval_guard' and tgrelid = ('public.' || t)::regclass
    ) then
      execute format('create trigger %I before insert or update of status, approved_at, approved_by on public.%I
        for each row execute function public.catalog_approval_guard()', t || '_approval_guard', t);
    end if;
  end loop;
end $$;

-- Lo publicado o escondido no vuelve atrás, no se mueve ni se borra. Lo pending se trata como un borrador. La usan
-- también los cuestionarios, que no tienen pending
create or replace function public.catalog_protect_published() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  if current_user not in ('authenticated', 'anon') or public.is_admin() then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  if tg_op = 'UPDATE' then
    if old.status in ('published', 'hidden') and new.status in ('draft', 'pending') then
      raise exception 'Lo publicado no vuelve a borrador. Para sacarlo de la vitrina se esconde' using errcode = '42501';
    end if;
    if old.status in ('published', 'hidden') and (
      (tg_table_name = 'lessons' and to_jsonb(new) ->> 'block_id' is distinct from to_jsonb(old) ->> 'block_id')
      or (tg_table_name = 'blocks' and to_jsonb(new) ->> 'subject_id' is distinct from to_jsonb(old) ->> 'subject_id')
    ) then
      raise exception 'Lo publicado no se cambia de lugar. Pídele al admin que lo mueva' using errcode = '42501';
    end if;
    return new;
  end if;
  if old.status in ('published', 'hidden') then
    raise exception 'Lo publicado no se borra. Para sacarlo de la vitrina se esconde' using errcode = '42501';
  end if;
  if (tg_table_name = 'subjects' and (
        exists (select 1 from public.blocks b where b.subject_id = old.id and b.status in ('published', 'hidden'))
        or exists (select 1 from public.lessons l join public.blocks b on b.id = l.block_id
                   where b.subject_id = old.id and l.status in ('published', 'hidden'))))
     or (tg_table_name = 'blocks'
        and exists (select 1 from public.lessons l where l.block_id = old.id and l.status in ('published', 'hidden'))) then
    raise exception 'Hay contenido publicado debajo. Primero se esconde o lo mueve el admin' using errcode = '42501';
  end if;
  return old;
end;
$$;

-- Un curso pending se borra como un borrador. Bloques y clases no miran el estado en su política, lo hace el disparador
drop policy if exists subjects_delete on public.subjects;
create policy subjects_delete on public.subjects for delete to authenticated
  using (public.is_admin() or (status in ('draft', 'pending') and public.is_instructor_self(instructor_id)));

-- ===================================================================== Lo que ve el alumno
-- Todas son iguales a su definición anterior, solo cambia el filtro de estado. Antes pasaba todo lo que no fuera
-- borrador y ahora solo lo publicado o escondido

-- Definición vigente en 20261210000001_course_catalog_access.sql
create or replace function public.has_access(p_user uuid, p_lesson uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select p_user is not null and exists (
    select 1
    from public.lessons l
    join public.blocks b on b.id = l.block_id
    join public.subjects s on s.id = b.subject_id
    where l.id = p_lesson
      and l.status in ('published', 'hidden') and b.status in ('published', 'hidden') and s.status in ('published', 'hidden')
      and (
        (l.is_free_sample and l.status = 'published' and b.status = 'published' and s.status = 'published')
        or exists (
          select 1 from public.access_grants g
          where g.user_id = p_user
            and g.revoked_at is null
            and g.starts_at <= now() and g.ends_at > now()
            and (
              g.scope = 'all_courses'
              or (g.scope = 'subject' and g.subject_id = s.id)
              or (g.scope = 'block' and g.block_id = b.id)
              or (g.scope = 'lesson' and g.lesson_id = l.id)
            )
        )
      )
  )
$$;

-- Definición vigente en 20261230000001_plan_scopes_ladder.sql
create or replace function public.my_access()
returns table (
  scope text, subject_id uuid, block_id uuid, lesson_id uuid, title text, subject_title text,
  starts_at timestamptz, ends_at timestamptz, source text
)
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then
    raise exception 'Hace falta iniciar sesión' using errcode = '28000';
  end if;
  if not public.is_active_device() then
    raise exception 'Este dispositivo no es el activo de la cuenta' using errcode = '42501';
  end if;
  return query
    with active as (
      select g.scope as a_scope, g.lesson_id as a_lesson, g.block_id as a_block, g.subject_id as a_subject,
        min(g.starts_at) as a_starts, max(g.ends_at) as a_ends,
        (array_agg(g.source order by g.ends_at desc))[1] as a_source
      from public.access_grants g
      where g.user_id = v_user and g.revoked_at is null and g.starts_at <= now() and g.ends_at > now()
      group by g.scope, g.lesson_id, g.block_id, g.subject_id
    )
    select a.a_scope, coalesce(a.a_subject, bk.subject_id), coalesce(a.a_block, ls.block_id), a.a_lesson,
      coalesce(ls.title, bk.title, sj.title), sj.title, a.a_starts, a.a_ends, a.a_source
    from active a
    left join public.lessons ls on ls.id = a.a_lesson
    left join public.blocks bk on bk.id = coalesce(a.a_block, ls.block_id)
    left join public.subjects sj on sj.id = coalesce(a.a_subject, bk.subject_id)
    where a.a_scope in ('tools', 'all_courses', 'ai')
      or (
        sj.status in ('published', 'hidden')
        and (bk.id is null or bk.status in ('published', 'hidden'))
        and (ls.id is null or ls.status in ('published', 'hidden'))
      )
    order by 8 desc, 1, 5;
end;
$$;

-- Definición vigente en 20261216000001_course_store.sql
create or replace function public.my_course_lessons()
returns table (
  subject_id uuid, subject_slug text, subject_title text, subject_position integer,
  block_id uuid, block_slug text, block_title text, block_position integer,
  lesson_id uuid, lesson_title text, lesson_description text, lesson_position integer,
  duration_seconds integer, ends_at timestamptz, watched_seconds integer, watched_percent numeric
)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then
    raise exception 'Hace falta iniciar sesión' using errcode = '28000';
  end if;
  if not public.is_active_device() then
    raise exception 'Este dispositivo no es el activo de la cuenta' using errcode = '42501';
  end if;
  return query
    with covered as (
      select l.id as c_lesson, max(g.ends_at) as c_ends
      from public.lessons l
      join public.blocks b on b.id = l.block_id
      join public.subjects s on s.id = b.subject_id
      join public.access_grants g on g.user_id = v_user
        and g.revoked_at is null and g.starts_at <= now() and g.ends_at > now()
        and (
          g.scope = 'all_courses'
          or (g.scope = 'subject' and g.subject_id = s.id)
          or (g.scope = 'block' and g.block_id = b.id)
          or (g.scope = 'lesson' and g.lesson_id = l.id)
        )
      where l.status in ('published', 'hidden') and b.status in ('published', 'hidden') and s.status in ('published', 'hidden')
      group by l.id
    )
    select s.id, s.slug, s.title, s.position,
      b.id, b.slug, b.title, b.position,
      l.id, l.title, l.description, l.position,
      l.duration_seconds, c.c_ends,
      coalesce((select sum(p.watched_seconds) from public.lesson_progress p
        where p.user_id = v_user and p.lesson_id = l.id), 0)::integer,
      public.lesson_watch_percent(v_user, l.id)
    from covered c
    join public.lessons l on l.id = c.c_lesson
    join public.blocks b on b.id = l.block_id
    join public.subjects s on s.id = b.subject_id
    order by s.position, s.title, s.id, b.position, b.title, b.id, l.position, l.title, l.id;
end;
$$;

-- Definición vigente en 20261217000001_course_quizzes.sql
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
      where l.status in ('published', 'hidden') and b.status in ('published', 'hidden')
        and ((q.block_id is not null and b.id = q.block_id) or (q.subject_id is not null and b.subject_id = q.subject_id)))
    and not exists (
      select 1 from public.lessons l join public.blocks b on b.id = l.block_id
      where l.status in ('published', 'hidden') and b.status in ('published', 'hidden')
        and ((q.block_id is not null and b.id = q.block_id) or (q.subject_id is not null and b.subject_id = q.subject_id))
        and not public.has_access(p_user, l.id));
end;
$$;

-- Definición vigente en 20261221000001_course_refunds.sql
create or replace function public.course_order_watch_stats(p_order uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_watched numeric;
  v_total numeric;
  v_unknown integer;
  v_files bigint;
  v_youtube integer;
  v_noprog integer;
begin
  with o as (
    select ord.user_id, p.kind, p.lesson_id as p_lesson, p.block_id as p_block, p.subject_id as p_subject
    from public.orders ord join public.products p on p.id = ord.product_id
    where ord.id = p_order
  ),
  scope as (
    select l.id as lesson_id, nullif(l.duration_seconds, 0) as lesson_dur, o.user_id
    from o
    join public.lessons l on l.status in ('published', 'hidden')
    join public.blocks b on b.id = l.block_id and b.status in ('published', 'hidden')
    join public.subjects s on s.id = b.subject_id and s.status in ('published', 'hidden')
    where (o.kind = 'lesson' and l.id = o.p_lesson)
       or (o.kind = 'block' and b.id = o.p_block)
       or (o.kind = 'subject' and s.id = o.p_subject)
  ),
  parts as (
    select sc.lesson_id, sc.lesson_dur, nullif(a.duration_seconds, 0) as dur,
      coalesce(pr.watched_seconds, 0) as watched
    from scope sc
    join public.lesson_assets a on a.lesson_id = sc.lesson_id and a.kind = 'video' and a.bunny_video_id is not null
    left join public.lesson_progress pr
      on pr.user_id = sc.user_id and pr.lesson_id = a.lesson_id and pr.part = a.part
  ),
  per_lesson as (
    select lesson_id, max(lesson_dur) as lesson_dur, bool_and(dur is not null) as all_known,
      coalesce(sum(dur), 0) as sum_dur, sum(least(watched, coalesce(dur, watched))) as capped, sum(watched) as raw
    from parts group by lesson_id
  ),
  resolved as (
    select case when all_known then sum_dur when lesson_dur is not null then lesson_dur end as dur,
      case when all_known then capped when lesson_dur is not null then least(raw, lesson_dur) end as watched
    from per_lesson
  )
  select coalesce(sum(r.watched) filter (where r.dur is not null), 0), coalesce(sum(r.dur), 0),
    (count(*) filter (where r.dur is null))::integer
  into v_watched, v_total, v_unknown
  from resolved r;

  select coalesce(sum(public.lesson_file_count(o.user_id, l.id)), 0) into v_files
  from public.orders o
  join public.products p on p.id = o.product_id
  join public.lessons l on l.status in ('published', 'hidden')
  join public.blocks b on b.id = l.block_id and b.status in ('published', 'hidden')
  join public.subjects s on s.id = b.subject_id and s.status in ('published', 'hidden')
  where o.id = p_order
    and ((p.kind = 'lesson' and l.id = p.lesson_id) or (p.kind = 'block' and b.id = p.block_id)
      or (p.kind = 'subject' and s.id = p.subject_id));

  -- Clases de la orden cuyo video no es de Bunny (solo YouTube): no reportan progreso ni duración, así que no se
  -- pueden medir. Y clases con entregas de reproducción de un alumno (lesson_playback_log) pero sin un solo
  -- segundo de progreso. El progreso lo reporta el navegador y se puede bloquear, así que esa señal manda a revisión
  with o as (
    select ord.user_id, p.kind, p.lesson_id as p_lesson, p.block_id as p_block, p.subject_id as p_subject
    from public.orders ord join public.products p on p.id = ord.product_id
    where ord.id = p_order
  ),
  scope as (
    select l.id as lesson_id, o.user_id
    from o
    join public.lessons l on l.status in ('published', 'hidden')
    join public.blocks b on b.id = l.block_id and b.status in ('published', 'hidden')
    join public.subjects s on s.id = b.subject_id and s.status in ('published', 'hidden')
    where (o.kind = 'lesson' and l.id = o.p_lesson)
       or (o.kind = 'block' and b.id = o.p_block)
       or (o.kind = 'subject' and s.id = o.p_subject)
  )
  select
    (count(*) filter (where exists (select 1 from public.lesson_assets a where a.lesson_id = sc.lesson_id and a.kind = 'video')
      and not exists (select 1 from public.lesson_assets a where a.lesson_id = sc.lesson_id and a.kind = 'video'
        and a.bunny_video_id is not null)))::integer,
    (count(*) filter (where exists (select 1 from public.lesson_playback_log pl
        where pl.user_id = sc.user_id and pl.lesson_id = sc.lesson_id and not pl.staff)
      and coalesce((select sum(pr.watched_seconds) from public.lesson_progress pr
        where pr.user_id = sc.user_id and pr.lesson_id = sc.lesson_id), 0) = 0))::integer
  into v_youtube, v_noprog
  from scope sc;
  v_unknown := coalesce(v_unknown, 0) + coalesce(v_youtube, 0);

  return jsonb_build_object('watched_seconds', v_watched, 'total_seconds', v_total,
    'unknown_lessons', v_unknown, 'files_downloaded', v_files, 'playback_without_progress', coalesce(v_noprog, 0));
end;
$$;

-- Definición vigente en 20261227000001_reviews_booking.sql
create or replace function public.review_has_access(p_user uuid, p_subject uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select p_user is not null and exists (
    select 1
    from public.subjects s
    where s.id = p_subject
      and s.status in ('published', 'hidden')
      and exists (
        select 1 from public.access_grants g
        where g.user_id = p_user
          and g.revoked_at is null
          and g.starts_at <= now() and g.ends_at > now()
          and (
            g.scope = 'all_courses'
            or (g.scope = 'subject' and g.subject_id = s.id)
            or (g.scope = 'block' and exists (
              select 1 from public.blocks b
              where b.id = g.block_id and b.subject_id = s.id and b.status in ('published', 'hidden')))
            or (g.scope = 'lesson' and exists (
              select 1 from public.lessons l join public.blocks b on b.id = l.block_id
              where l.id = g.lesson_id and b.subject_id = s.id and l.status in ('published', 'hidden') and b.status in ('published', 'hidden')))
          )
      )
  )
$$;

-- Definición vigente en 20270104000001_partial_exam.sql
create or replace function public.partial_exam_can_take(p_user uuid, p_block uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select p_user is not null and p_block is not null
    and exists (
      select 1 from public.blocks b join public.subjects s on s.id = b.subject_id
      where b.id = p_block and b.status in ('published', 'hidden') and s.status in ('published', 'hidden'))
    and exists (select 1 from public.lessons l where l.block_id = p_block and l.status in ('published', 'hidden'))
    and not exists (
      select 1 from public.lessons l
      where l.block_id = p_block and l.status in ('published', 'hidden') and not public.has_access(p_user, l.id))
$$;

-- Definición vigente en 20270104000001_partial_exam.sql
create or replace function public.partial_exam_pool_count(p_block uuid) returns integer
language sql stable security definer set search_path = public, pg_temp as $$
  select count(*)::integer
  from public.quiz_questions k
  join public.quizzes q on q.id = k.quiz_id
  join public.lessons l on l.id = q.lesson_id
  where l.block_id = p_block and l.status in ('published', 'hidden') and q.status = 'published'
    and not (k.kind = 'fill_blank' and (k.correct is null or jsonb_typeof(k.correct) = 'null'))
$$;

-- Definición vigente en 20270104000001_partial_exam.sql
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
    where b.status in ('published', 'hidden') and s.status in ('published', 'hidden') and public.partial_exam_can_take(v_uid, b.id);
  return jsonb_build_object('ok', true, 'items', v_items);
end;
$$;

-- Definición vigente en 20270104000001_partial_exam.sql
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
          where l.block_id = p_block and l.status in ('published', 'hidden') and q.status = 'published'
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

-- ===================================================================== Panel del instructor
-- Publicar y esconder. Con aprobación pendiente contesta pending, que es como quedó
create or replace function public.instr_set_status(p_kind text, p_id uuid, p_status text) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_old text;
  v_new text := p_status;
  v_approved timestamptz;
  v_ok boolean;
begin
  perform public.instr_gate();
  if coalesce(p_kind not in ('subject', 'block', 'lesson'), true) or coalesce(p_status not in ('published', 'hidden'), true)
     or p_id is null then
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

-- Borrar. Lo pending que nunca se publicó se borra con las mismas reglas que un borrador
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
-- Se suman los tipos nuevos a los que ya existan en el CHECK, sin reemplazar la lista. Idempotente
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
    from unnest(v_current || array['course_node_approved', 'free_sample_set']) as x;
  alter table public.admin_course_actions drop constraint if exists admin_course_actions_action_check;
  execute format(
    'alter table public.admin_course_actions add constraint admin_course_actions_action_check check (action in (%s))',
    (select string_agg(quote_literal(x), ', ') from unnest(v_all) as x)
  );
end $$;

-- ===================================================================== Aprobar
-- Devuelve approved, cuántas clases quedaron publicadas, y missing_price, las que siguen pending por no tener precio.
-- Puede contestar cero y la lista vacía si solo se publicó la unidad o el curso (sus clases ya estaban publicadas) o si
-- todo estaba aprobado de antes
create or replace function public.admin_approve_course_node(p_kind text, p_id uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_subject uuid;
  v_status text;
  v_ready uuid[];
  v_missing jsonb;
  v_blocks integer := 0;
  v_subjects integer := 0;
begin
  perform public.course_admin_gate();
  if coalesce(p_kind not in ('subject', 'block', 'lesson'), true) or p_id is null then
    raise exception 'Datos no válidos' using errcode = '22023';
  end if;
  v_subject := public.instr_subject_of(p_kind, p_id);
  -- El curso completo queda apartado mientras se decide, para que el instructor no borre ni mueva nada a la mitad
  perform 1 from public.subjects s where s.id = v_subject for update;
  perform 1 from public.blocks b where b.subject_id = v_subject order by b.id for update;
  perform 1 from public.lessons l join public.blocks b on b.id = l.block_id
    where b.subject_id = v_subject order by l.id for update of l;
  v_status := case p_kind
    when 'subject' then (select s.status from public.subjects s where s.id = p_id)
    when 'block' then (select b.status from public.blocks b where b.id = p_id)
    else (select l.status from public.lessons l where l.id = p_id)
  end;
  if v_status is null then
    raise exception 'Eso ya no existe' using errcode = '22023';
  end if;

  select coalesce(array_agg(x.id) filter (where x.ready), '{}'),
      coalesce(jsonb_agg(jsonb_build_object('lesson_id', x.id, 'title', x.title)
        order by x.block_position, x.block_id, x.position, x.id) filter (where not x.ready), '[]'::jsonb)
    into v_ready, v_missing
    from (
      select l.id, l.title, l.position, l.block_id, b.position as block_position,
        l.is_free_sample or exists (
          select 1 from public.products p
          join public.current_product_prices c on c.product_id = p.id and c.billing = 'one_time'
          where p.lesson_id = l.id) as ready
      from public.lessons l join public.blocks b on b.id = l.block_id
      where l.status = 'pending' and b.subject_id = v_subject
        and (p_kind = 'subject' or (p_kind = 'block' and b.id = p_id) or (p_kind = 'lesson' and l.id = p_id))
    ) x;

  -- Si ninguna de las pendientes se pudo aprobar, los padres se quedan como están
  if cardinality(v_ready) = 0 and jsonb_array_length(v_missing) > 0 then
    return jsonb_build_object('approved', 0, 'missing_price', v_missing);
  end if;

  update public.lessons set status = 'published' where id = any (v_ready);
  -- Las unidades de lo recién aprobado, y las que estaban pending dentro de lo pedido y ya tenían una clase publicada
  update public.blocks b set status = 'published'
    where b.subject_id = v_subject
      and (
        (b.status in ('draft', 'pending') and exists (
          select 1 from public.lessons l where l.block_id = b.id and l.id = any (v_ready)))
        or (b.status = 'pending' and (p_kind = 'subject' or (p_kind = 'block' and b.id = p_id)) and exists (
          select 1 from public.lessons l where l.block_id = b.id and l.status = 'published'))
      );
  get diagnostics v_blocks = row_count;
  update public.subjects s set status = 'published'
    where s.id = v_subject and s.status in ('draft', 'pending')
      and (cardinality(v_ready) > 0 or v_blocks > 0 or (p_kind = 'subject' and s.status = 'pending'))
      and exists (
        select 1 from public.blocks b join public.lessons l on l.block_id = b.id
        where b.subject_id = s.id and b.status = 'published' and l.status = 'published');
  get diagnostics v_subjects = row_count;

  if cardinality(v_ready) = 0 and v_blocks = 0 and v_subjects = 0 then
    if v_status = 'draft' then
      raise exception 'Todavía es un borrador. Se aprueba cuando el instructor lo envía' using errcode = '22023';
    elsif v_status = 'pending' then
      raise exception 'No tiene clases enviadas a aprobación, así que no hay nada que publicar' using errcode = '22023';
    end if;
  else
    perform public.log_course_action('course_node_approved', null, p_id::text,
      jsonb_build_object('kind', p_kind, 'subject', v_subject, 'lessons', cardinality(v_ready),
        'blocks', v_blocks, 'subjects', v_subjects, 'missing_price', jsonb_array_length(v_missing)));
  end if;
  return jsonb_build_object('approved', cardinality(v_ready), 'missing_price', v_missing);
end;
$$;

-- Lo que espera aprobación. subjects cuenta los cursos con algo pending, sea el curso, una unidad o una clase
create or replace function public.admin_pending_counts() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform public.course_admin_gate();
  return jsonb_build_object(
    'lessons', (select count(*) from public.lessons l where l.status = 'pending'),
    'subjects', (select count(*) from public.subjects s
      where s.status = 'pending'
        or exists (select 1 from public.blocks b where b.subject_id = s.id and b.status = 'pending')
        or exists (select 1 from public.lessons l join public.blocks b on b.id = l.block_id
                   where b.subject_id = s.id and l.status = 'pending'))
  );
end;
$$;

-- ===================================================================== Clases de muestra
-- Una clase, o todas las de una unidad o un curso, en cualquier estado. Contesta cuántas cambiaron
create or replace function public.admin_set_free_sample(p_kind text, p_id uuid, p_on boolean) returns integer
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_subject uuid;
  v_changed integer;
begin
  perform public.course_admin_gate();
  if coalesce(p_kind not in ('subject', 'block', 'lesson'), true) or p_id is null or p_on is null then
    raise exception 'Datos no válidos' using errcode = '22023';
  end if;
  v_subject := public.instr_subject_of(p_kind, p_id);
  if v_subject is null then
    raise exception 'Eso ya no existe' using errcode = '22023';
  end if;
  update public.lessons l set is_free_sample = p_on
    from public.blocks b
    where b.id = l.block_id and l.is_free_sample <> p_on
      and ((p_kind = 'lesson' and l.id = p_id) or (p_kind = 'block' and b.id = p_id)
        or (p_kind = 'subject' and b.subject_id = p_id));
  get diagnostics v_changed = row_count;
  if v_changed > 0 then
    perform public.log_course_action('free_sample_set', null, p_id::text,
      jsonb_build_object('kind', p_kind, 'subject', v_subject, 'on', p_on, 'lessons', v_changed));
  end if;
  return v_changed;
end;
$$;

-- ===================================================================== Precios en borrador
-- Forma de los renglones. Arreglo de {key, amount_mxn, months} con key tipo:id sin repetir. Un monto o unos meses vacíos
-- son que no se tocaron. No se revisa que la clase siga existiendo, así borrar una no estorba al borrador
create or replace function public.price_draft_rows_ok(p_rows jsonb) returns boolean
language plpgsql immutable set search_path = public, pg_temp as $$
declare
  r jsonb;
  v_keys text[] := '{}';
  v_key text;
  v_num numeric;
begin
  if jsonb_typeof(p_rows) is distinct from 'array' then return false; end if;
  if jsonb_array_length(p_rows) > 1000 then return false; end if;
  for r in select x from jsonb_array_elements(p_rows) as e(x) loop
    if jsonb_typeof(r) <> 'object' then return false; end if;
    if not r ?& array['key', 'amount_mxn', 'months'] or (select count(*) from jsonb_object_keys(r)) <> 3 then
      return false;
    end if;
    v_key := r ->> 'key';
    if coalesce(v_key !~ '^(subject|block|lesson):[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$', true)
       or v_key = any (v_keys) then
      return false;
    end if;
    v_keys := v_keys || v_key;
    if jsonb_typeof(r -> 'amount_mxn') = 'number' then
      v_num := (r ->> 'amount_mxn')::numeric;
      if v_num <= 0 or v_num >= 100000000 or v_num <> round(v_num, 2) then return false; end if;
    elsif jsonb_typeof(r -> 'amount_mxn') <> 'null' then
      return false;
    end if;
    if jsonb_typeof(r -> 'months') = 'number' then
      v_num := (r ->> 'months')::numeric;
      if v_num < 1 or v_num > 36 or v_num <> round(v_num) then return false; end if;
    elsif jsonb_typeof(r -> 'months') <> 'null' then
      return false;
    end if;
  end loop;
  return true;
end;
$$;

create table if not exists public.course_price_drafts (
  subject_id uuid primary key references public.subjects (id) on delete cascade,
  rows jsonb not null,
  -- Quién lo guardó por última vez. Sin llave a auth.users, como en product_prices
  saved_by uuid not null,
  saved_at timestamptz not null default now()
);
alter table public.course_price_drafts drop constraint if exists course_price_drafts_rows_check;
alter table public.course_price_drafts add constraint course_price_drafts_rows_check
  check (public.price_draft_rows_ok(rows));
alter table public.course_price_drafts enable row level security;
-- Sin políticas ni permisos. Solo se toca con las tres funciones de abajo
revoke all on public.course_price_drafts from public, anon, authenticated, service_role;

create or replace function public.admin_read_price_draft(p_subject uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform public.course_admin_gate();
  return (
    select jsonb_build_object('rows', d.rows, 'saved_at', d.saved_at)
    from public.course_price_drafts d where d.subject_id = p_subject);
end;
$$;

create or replace function public.admin_save_price_draft(p_subject uuid, p_rows jsonb) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.course_admin_gate();
  if not exists (select 1 from public.subjects s where s.id = p_subject) then
    raise exception 'Ese curso ya no existe' using errcode = '22023';
  end if;
  if not public.price_draft_rows_ok(p_rows) then
    raise exception 'Los precios en borrador no son válidos' using errcode = '22023';
  end if;
  insert into public.course_price_drafts (subject_id, rows, saved_by, saved_at)
    values (p_subject, p_rows, auth.uid(), now())
    on conflict (subject_id) do update
      set rows = excluded.rows, saved_by = excluded.saved_by, saved_at = excluded.saved_at;
end;
$$;

create or replace function public.admin_clear_price_draft(p_subject uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.course_admin_gate();
  delete from public.course_price_drafts d where d.subject_id = p_subject;
end;
$$;

-- ===================================================================== Permisos de funciones
-- Las internas no las ejecuta nadie de la API
revoke all on function public.catalog_approval_guard() from public, anon, authenticated, service_role;
revoke all on function public.catalog_protect_published() from public, anon, authenticated, service_role;
revoke all on function public.price_draft_rows_ok(jsonb) from public, anon, authenticated, service_role;
revoke all on function public.quiz_user_can_take(uuid, uuid) from public, anon, authenticated, service_role;
revoke all on function public.course_order_watch_stats(uuid) from public, anon, authenticated, service_role;
revoke all on function public.review_has_access(uuid, uuid) from public, anon, authenticated, service_role;
revoke all on function public.partial_exam_can_take(uuid, uuid) from public, anon, authenticated, service_role;
revoke all on function public.partial_exam_pool_count(uuid) from public, anon, authenticated, service_role;
revoke all on function public.has_access(uuid, uuid) from public, anon, authenticated, service_role;
grant execute on function public.has_access(uuid, uuid) to service_role;

-- De la sesión. Cada una revisa por dentro quién llama
do $$
declare
  f text;
begin
  foreach f in array array[
    'my_access()', 'my_course_lessons()', 'partial_exam_blocks()', 'start_partial_exam(uuid, integer)',
    'instr_set_status(text, uuid, text)', 'instr_delete(text, uuid)',
    'admin_approve_course_node(text, uuid)', 'admin_pending_counts()', 'admin_set_free_sample(text, uuid, boolean)',
    'admin_read_price_draft(uuid)', 'admin_save_price_draft(uuid, jsonb)', 'admin_clear_price_draft(uuid)'
  ] loop
    execute format('revoke all on function public.%s from public, anon, authenticated, service_role', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
