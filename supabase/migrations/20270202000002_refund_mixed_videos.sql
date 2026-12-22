-- Una clase con unas partes en Bunny y otras en YouTube no se puede medir para una devolución (segunda revisión del cambio
-- de video, 21 de diciembre de 2026, docs/VIDEO.md)
--
-- Antes course_order_watch_stats sumaba solo las partes de Bunny y daba por medida la clase. Con dos partes de 20 minutos y
-- una sola en Bunny, quien vio 2 minutos y medio salía con 12 por ciento y no podía ni pedir la devolución. Y quien vio
-- completa la parte de YouTube salía con cero
--
-- Ahora, si cualquier video de la clase no es de Bunny, la clase entera cuenta como desconocida y no suma ni a lo visto ni
-- al total. course_refund_eligibility ya manda esas solicitudes a que las revise una persona, y no cambia
--
-- Lo demás de la función es igual a 20270110000001_course_approval.sql. Si esa se vuelve a correr, después va esta. No toca
-- cobros, órdenes, saldos ni solicitudes. Sin tablas ni datos, y es idempotente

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
    join public.lesson_assets a on a.lesson_id = sc.lesson_id and a.kind = 'video'
    left join public.lesson_progress pr
      on pr.user_id = sc.user_id and pr.lesson_id = a.lesson_id and pr.part = a.part
    -- Una clase a medio pasar no se mide. Solo entra si todos sus videos son de Bunny
    where not exists (select 1 from public.lesson_assets m
      where m.lesson_id = sc.lesson_id and m.kind = 'video' and m.bunny_video_id is null)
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

  -- Clases de la orden con algún video que no es de Bunny. Con uno solo ya no se sabe qué tanto de la clase se vio, así que
  -- toda la clase cuenta como desconocida. Y clases con entregas de reproducción de un alumno (lesson_playback_log) pero sin un solo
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
    (count(*) filter (where exists (select 1 from public.lesson_assets a where a.lesson_id = sc.lesson_id and a.kind = 'video'
        and a.bunny_video_id is null)))::integer,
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

revoke all on function public.course_order_watch_stats(uuid) from public, anon, authenticated, service_role;
