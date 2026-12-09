-- El instructor se trata como alumno en todo lo que no es su propio catálogo (F1 endurecimiento, revisión de
-- Opus de F1, D-152).
--
-- Qué arregla
--   Varias funciones del banco y de los mazos preguntaban current_app_role() <> 'student' para saber si
--   quien llama es del equipo. Con el rol instructor (20261210000001) eso lo volvía equipo, y recibía el
--   banco completo sin el tope del plan Gratis, los mazos de pago y lecturas fuera de las alertas de
--   volumen. Aquí el equipo es solo médico, admin y dueño (is_team_role), y el instructor cuenta como
--   alumno. Con requireMfa prendido, current_app_role ya lo manda a alumno si no tiene segundo factor
--
-- Funciones que se redefinen, cada una igual que su versión más reciente salvo esa comparación
--   can_access_question, grant_question_access   (20261008000003_payments_referrals)
--   catalog_changes, bank_quota, fetch_questions (20261023000002_bank_core)
--   bank_team_role                               (20261023000003_bank_editorial)
--   deck_catalog_can_download                    (20261023000005_deck_catalog)
-- Quedan fuera a propósito la encuesta de los primeros días y los conteos de alumnos del modelo y de la IA,
-- que cuentan solo el rol alumno
--
-- Es idempotente. create or replace conserva los permisos de cada función. No edita migraciones anteriores.
-- No depende de 20261210000001_course_catalog_access.sql. Por eso también va en el plan b11, después de la
-- última migración que define estas funciones

-- Médico, admin o dueño con el rol vigente (con su segundo factor si se pide). Solo la llaman otras
-- funciones del servidor
create or replace function public.is_team_role() returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select public.current_app_role()::text in ('physician', 'admin', 'owner')
$$;
revoke all on function public.is_team_role() from public, anon, authenticated, service_role;

-- ===================================================================== Preguntas del plan Gratis
create or replace function public.can_access_question(p_question uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select case
    when auth.uid() is null then false
    when public.is_team_role() then true
    when public.user_plan(auth.uid()) <> 'free' then true
    else exists (
      select 1 from public.question_grants g
      where g.user_id = auth.uid() and g.question_id = p_question and g.day = public.study_day()
    )
  end
$$;

create or replace function public.grant_question_access(p_question uuid) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := auth.uid();
  v_count integer;
begin
  if v_uid is null then
    raise exception 'Hace falta iniciar sesión' using errcode = '28000';
  end if;
  if not public.is_active_device() then
    raise exception 'Este dispositivo no es el activo de la cuenta' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.questions q where q.id = p_question and (q.editorial_status = 'approved' or q.is_demo)
  ) then
    return false;
  end if;
  if public.is_team_role() or public.user_plan(v_uid) <> 'free' then
    return true;
  end if;
  perform pg_advisory_xact_lock(hashtextextended('qgrant:' || v_uid::text, 0));
  if exists (
    select 1 from public.question_grants g
    where g.user_id = v_uid and g.question_id = p_question and g.day = public.study_day()
  ) then
    return true;
  end if;
  select count(*) into v_count from public.question_grants g where g.user_id = v_uid and g.day = public.study_day();
  if v_count >= public.free_daily_questions() then
    raise exception 'Llegaste al límite de preguntas de hoy' using errcode = 'FR001';
  end if;
  insert into public.question_grants (user_id, question_id, day) values (v_uid, p_question, public.study_day());
  return true;
end;
$$;

-- ===================================================================== Banco
create or replace function public.catalog_changes(p_since bigint default 0, p_limit integer default 1000)
returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := auth.uid();
  v_since bigint := greatest(coalesce(p_since, 0), 0);
  v_limit integer := least(greatest(coalesce(p_limit, 1000), 1), 1000);
  v_open boolean;
  v_rows jsonb;
  v_count integer;
  v_last bigint;
begin
  if v_uid is null then
    raise exception 'Hace falta iniciar sesión' using errcode = '28000';
  end if;
  if not public.is_active_device() then
    raise exception 'Este dispositivo no es el activo de la cuenta' using errcode = '42501';
  end if;
  v_open := public.is_team_role() or public.bank_open_for_students();
  if not v_open then
    return jsonb_build_object('open', false, 'rows', '[]'::jsonb, 'nextSince', v_since, 'done', true);
  end if;
  select coalesce(jsonb_agg(public.bank_catalog_json(c) order by c.seq), '[]'::jsonb), count(*), max(c.seq)
    into v_rows, v_count, v_last
    from (
      select * from public.question_catalog where seq > v_since order by seq limit v_limit
    ) c;
  return jsonb_build_object(
    'open', true,
    'rows', v_rows,
    'nextSince', coalesce(v_last, v_since),
    'done', not exists (select 1 from public.question_catalog where seq > coalesce(v_last, v_since))
  );
end;
$$;

create or replace function public.bank_quota() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := auth.uid();
  v_role public.app_role;
begin
  if v_uid is null then
    raise exception 'Hace falta iniciar sesión' using errcode = '28000';
  end if;
  if not public.is_active_device() then
    raise exception 'Este dispositivo no es el activo de la cuenta' using errcode = '42501';
  end if;
  v_role := public.current_app_role();
  return public.bank_quota_json(
    v_uid, public.is_team_role(),
    case when public.is_team_role() then v_role::text else public.user_plan(v_uid) end,
    public.is_team_role() or public.bank_open_for_students(), null
  );
end;
$$;

create or replace function public.fetch_questions(
  p_question_ids uuid[] default null,
  p_version_ids uuid[] default null,
  p_purpose text default 'practice'
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := auth.uid();
  v_role public.app_role;
  v_team boolean;
  v_plan text;
  v_open boolean;
  v_day date := public.study_day();
  v_ids uuid[] := '{}';
  v_versions uuid[] := '{}';
  v_questions uuid[] := '{}';
  v_cases uuid[] := '{}';
  v_reasons text[] := '{}';
  v_done boolean[] := '{}';
  v_granted uuid[] := '{}';
  v_denied jsonb := '[]'::jsonb;
  v_left integer;
  v_minute integer;
  v_hour integer;
  v_per_minute integer := public.bank_limit('perMinute', 300)::integer;
  v_per_hour integer := public.bank_limit('perHour', 900)::integer;
  v_retry timestamptz;
  v_braked boolean := false;
  v_id uuid;
  v_row record;
  v_index integer;
  v_other integer;
  v_unit integer[];
  v_new integer;
  v_total integer;
  v_published integer;
  v_distinct integer;
begin
  if v_uid is null then
    raise exception 'Hace falta iniciar sesión' using errcode = '28000';
  end if;
  if not public.is_active_device() then
    raise exception 'Este dispositivo no es el activo de la cuenta' using errcode = '42501';
  end if;
  if p_purpose is null or p_purpose not in ('practice', 'exam', 'duel', 'review', 'other') then
    raise exception 'Propósito de lectura desconocido' using errcode = '22023';
  end if;
  if coalesce(cardinality(p_question_ids), 0) + coalesce(cardinality(p_version_ids), 0)
     > public.bank_limit('maxFetch', 100) then
    raise exception 'Se piden demasiadas preguntas a la vez' using errcode = '22023';
  end if;
  v_role := public.current_app_role();
  v_team := public.is_team_role();
  v_plan := case when v_team then v_role::text else public.user_plan(v_uid) end;
  v_open := v_team or public.bank_open_for_students();

  -- Qué versión corresponde a cada id pedido, en el orden pedido
  foreach v_id in array coalesce(p_question_ids, '{}') loop
    select r.question_id, r.status, r.published_version_id, q.case_id into v_row
      from public.bank_questions r
      left join public.questions q on q.id = r.published_version_id
      where r.question_id = v_id;
    v_ids := array_append(v_ids, v_id);
    v_questions := array_append(v_questions, v_row.question_id);
    v_versions := array_append(v_versions, v_row.published_version_id);
    v_cases := array_append(v_cases, v_row.case_id);
    v_reasons := array_append(v_reasons, case
      when not v_open then 'closed'
      when v_row.question_id is null or v_row.published_version_id is null then 'not_found'
      when v_row.status = 'retired' then 'retired' end);
    v_done := array_append(v_done, false);
    v_row := null;
  end loop;
  foreach v_id in array coalesce(p_version_ids, '{}') loop
    select q.id, q.question_id, q.case_id, q.editorial_status, r.status into v_row
      from public.questions q
      join public.bank_questions r on r.question_id = q.question_id
      where q.id = v_id;
    v_ids := array_append(v_ids, v_id);
    v_questions := array_append(v_questions, v_row.question_id);
    v_versions := array_append(v_versions, v_row.id);
    v_cases := array_append(v_cases, v_row.case_id);
    v_reasons := array_append(v_reasons, case
      when not v_open then 'closed'
      when v_row.id is null or v_row.editorial_status <> 'approved' then 'not_found'
      when v_row.status = 'retired' then 'retired' end);
    v_done := array_append(v_done, false);
    v_row := null;
  end loop;

  -- Un alumno a la vez por cuenta, así dos pestañas no se brincan el tope
  perform pg_advisory_xact_lock(hashtextextended('bank-read:' || v_uid::text, 0));
  if not v_team and v_plan = 'free' then
    select public.free_daily_questions() - count(*) into v_left
      from public.bank_reads where user_id = v_uid and day = v_day;
  end if;

  for v_index in 1 .. coalesce(array_length(v_ids, 1), 0) loop
    continue when v_done[v_index] or v_reasons[v_index] is not null;
    -- La unidad es la pregunta, o todo lo pedido de su caso seriado
    v_unit := array[v_index];
    if v_cases[v_index] is not null then
      for v_other in v_index + 1 .. array_length(v_ids, 1) loop
        if not v_done[v_other] and v_reasons[v_other] is null and v_cases[v_other] = v_cases[v_index] then
          v_unit := array_append(v_unit, v_other);
        end if;
      end loop;
    end if;
    -- Preguntas nuevas del día en la unidad. Lo ya abierto hoy no gasta
    select count(distinct q) into v_new
      from unnest(v_unit) as u (i)
      cross join lateral (select v_questions[u.i] as q) s
      where not exists (
        select 1 from public.bank_reads b where b.user_id = v_uid and b.question_id = s.q and b.day = v_day
      );
    if not v_team and v_plan = 'free' then
      if v_new > v_left then
        foreach v_other in array v_unit loop
          v_reasons[v_other] := 'daily_limit';
        end loop;
        continue;
      end if;
      v_left := v_left - v_new;
    elsif not v_team and v_new > 0 then
      select count(*) filter (where created_at > now() - interval '1 minute'),
             count(*) filter (where created_at > now() - interval '1 hour')
        into v_minute, v_hour
        from public.bank_reads where user_id = v_uid and created_at > now() - interval '1 hour';
      if v_minute + v_new > v_per_minute or v_hour + v_new > v_per_hour then
        v_braked := true;
        v_retry := greatest(
          coalesce(v_retry, now()),
          case when v_minute + v_new > v_per_minute then coalesce((
            select min(created_at) from public.bank_reads
            where user_id = v_uid and created_at > now() - interval '1 minute'), now()) + interval '1 minute' end,
          case when v_hour + v_new > v_per_hour then coalesce((
            select min(created_at) from public.bank_reads
            where user_id = v_uid and created_at > now() - interval '1 hour'), now()) + interval '1 hour' end
        );
        foreach v_other in array v_unit loop
          v_reasons[v_other] := 'brake';
        end loop;
        continue;
      end if;
    end if;
    foreach v_other in array v_unit loop
      v_done[v_other] := true;
      insert into public.bank_reads (user_id, question_id, version_id, day, plan, purpose)
        values (v_uid, v_questions[v_other], v_versions[v_other], v_day, v_plan, p_purpose)
        on conflict (user_id, question_id, day) do nothing;
      if not v_versions[v_other] = any (v_granted) then
        v_granted := array_append(v_granted, v_versions[v_other]);
      end if;
    end loop;
  end loop;

  for v_index in 1 .. coalesce(array_length(v_ids, 1), 0) loop
    if v_reasons[v_index] is not null then
      v_denied := v_denied || jsonb_build_array(jsonb_build_object('id', v_ids[v_index], 'reason', v_reasons[v_index]));
    end if;
  end loop;

  -- Avisos al admin, sin bloquear (PC 4.10). Solo de alumnos
  if not v_team then
    select count(*) into v_total from public.bank_reads where user_id = v_uid and day = v_day;
    if v_total >= public.bank_limit('alertDaily', 600) then
      insert into public.bank_read_alerts (user_id, day, kind, value)
        values (v_uid, v_day, 'daily_volume', v_total) on conflict (user_id, day, kind) do nothing;
    end if;
    select count(*) into v_published from public.question_catalog where status = 'published';
    if v_published > 0 then
      select count(distinct question_id) into v_distinct
        from public.bank_reads where user_id = v_uid and day > v_day - 7;
      if v_distinct::numeric / v_published > public.bank_limit('alertWeekShare', 0.5) then
        insert into public.bank_read_alerts (user_id, day, kind, value)
          values (v_uid, v_day, 'week_share', round(v_distinct::numeric / v_published, 4))
          on conflict (user_id, day, kind) do nothing;
      end if;
    end if;
    if v_braked then
      insert into public.bank_read_alerts (user_id, day, kind, value)
        values (v_uid, v_day, 'brake', coalesce(v_minute, 0)) on conflict (user_id, day, kind) do nothing;
    end if;
  end if;

  return jsonb_build_object(
    'questions', coalesce((
      select jsonb_agg(public.bank_body_json(g.id) order by g.ord)
      from unnest(v_granted) with ordinality as g (id, ord)
    ), '[]'::jsonb),
    'cases', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', c.id, 'vignette', c.vignette, 'createdAt', public.bank_iso(c.created_at)) order by c.id)
      from public.clinical_cases c
      where c.id in (select q.case_id from public.questions q where q.id = any (v_granted))
    ), '[]'::jsonb),
    'denied', v_denied,
    'quota', public.bank_quota_json(v_uid, v_team, v_plan, v_open, case when v_braked then v_retry end)
  );
end;
$$;

-- ===================================================================== Editorial
create or replace function public.bank_team_role() returns public.app_role
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_role public.app_role;
begin
  if auth.uid() is null then
    raise exception 'Hace falta iniciar sesión' using errcode = '28000';
  end if;
  v_role := public.current_app_role();
  if not public.is_team_role() then
    raise exception 'Solo el equipo médico' using errcode = '42501';
  end if;
  return v_role;
end;
$$;

-- ===================================================================== Mazos
create or replace function public.deck_catalog_can_download() returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select auth.uid() is not null
    and (public.is_team_role() or public.user_plan(auth.uid()) <> 'free')
$$;
