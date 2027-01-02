-- Abrir la app y la tienda sin cargar de más la base (auditoría previa a la apertura, 1 de enero de 2027). Sin cambiar
-- quién ve qué ni qué contesta cada función
--
-- El problema, medido en la base real
--   - my_reminder_prefs tarda medio segundo y corre cada vez que un alumno abre la app. Busca la zona horaria en
--     pg_timezone_names, que lee del disco los archivos de todas las zonas en cada consulta
--   - Con sesión abierta, products y current_product_prices tardan cerca de 0.3 s cada una y lessons 0.15 s. is_admin() se
--     calcula en cada renglón, y las reglas de escritura de blocks, lessons y quizzes eran FOR ALL, así que también
--     corrían al leer, renglón por renglón. Con 30 alumnos entrando a la vez las consultas se forman y topan con el límite
--     de 8 s
--
-- Qué cambia
--   - known_time_zone (nueva, interna). Las zonas de México se reconocen sin leer el disco. Las demás se buscan igual que
--     antes, así que acepta y rechaza exactamente lo mismo
--   - reminder_prefs_json, set_reminder_prefs y put_due_snapshot (redefinidas, misma firma) la usan. Lo demás es igual
--   - Toda política con is_admin() suelto lo calcula una vez por consulta, como hizo 20270116000902_rls_initplan.sql con
--     auth.uid(). is_admin() no recibe nada del renglón, así que el resultado es el mismo
--   - blocks_write, lessons_write y quizzes_manage se parten en insertar, cambiar y borrar, con la misma condición. Leer no
--     pierde nada, porque blocks_select, lessons_select y quizzes_select ya incluyen a quien puede editar
--
-- Lo que hay que saber
--   - La página se puede publicar antes o después. No cambia ninguna respuesta
--   - course_refund_settings y commission_settings también leen pg_timezone_names. No se tocan aquí, porque son reglas de
--     dinero y casi no corren para el alumno
--   - Si una migración vieja que crea blocks_write, lessons_write o quizzes_manage se vuelve a correr, después va esta
--
-- Cómo deshacerla. Borrar las nueve políticas nuevas y crear las tres de antes, for all to authenticated, con la misma
-- condición en using y en with check. Las funciones regresan con sus definiciones de 20261029000001_email_reminders.sql.
-- El (select is_admin()) no hace falta deshacerlo
--
-- Es idempotente. No toca datos. No edita las migraciones anteriores

-- ===================================================================== Zonas horarias
-- Si la base conoce esa zona. Primero las de México, que son casi todas, y solo si no es una de ellas la busca en el disco
create or replace function public.known_time_zone(p_zone text) returns boolean
language sql stable set search_path = public, pg_temp as $$
  select case
    when p_zone is null then false
    when p_zone in (
      'America/Merida', 'America/Mexico_City', 'America/Cancun', 'America/Monterrey', 'America/Tijuana',
      'America/Hermosillo', 'America/Chihuahua', 'America/Mazatlan', 'America/Matamoros', 'America/Bahia_Banderas'
    ) then true
    else exists (select 1 from pg_catalog.pg_timezone_names z where z.name = p_zone)
  end
$$;
revoke all on function public.known_time_zone(text) from public, anon, authenticated, service_role;

create or replace function public.reminder_prefs_json(p_user uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_row public.review_reminder_prefs;
  v_zone text;
begin
  select * into v_row from public.review_reminder_prefs where user_id = p_user;
  if not found then
    -- Sin ajustes guardados, la zona del perfil si es una que la base conoce
    select p.time_zone into v_zone from public.profiles p where p.id = p_user;
    if not public.known_time_zone(v_zone) then
      v_zone := null;
    end if;
    return jsonb_build_object(
      'available', true, 'enabled', false, 'hour', 20, 'days', jsonb_build_array(0, 1, 2, 3, 4, 5, 6),
      'frequency', 'daily', 'onlyWhenDue', true, 'timeZone', coalesce(v_zone, 'America/Merida'),
      'unsubscribed', false
    );
  end if;
  return jsonb_build_object(
    'available', true, 'enabled', v_row.enabled, 'hour', v_row.hour, 'days', to_jsonb(v_row.days),
    'frequency', public.reminder_frequency_of(v_row.days), 'onlyWhenDue', v_row.only_when_due,
    'timeZone', v_row.time_zone, 'unsubscribed', v_row.unsubscribed_at is not null
  );
end;
$$;

create or replace function public.set_reminder_prefs(
  p_enabled boolean,
  p_hour integer,
  p_days integer[],
  p_only_when_due boolean,
  p_time_zone text
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user uuid := public.engagement_user();
  v_days smallint[];
begin
  if p_enabled is null or p_only_when_due is null then
    raise exception 'Faltan los datos del recordatorio' using errcode = '22023';
  end if;
  if p_hour is null or p_hour not between 5 and 23 then
    raise exception 'La hora va de las 5 a las 23' using errcode = '22023';
  end if;
  if p_days is null or cardinality(p_days) not between 1 and 14
     or exists (select 1 from unnest(p_days) d where d is null or d not between 0 and 6) then
    raise exception 'Los días van de 0 a 6' using errcode = '22023';
  end if;
  if p_time_zone is null or not public.known_time_zone(p_time_zone) then
    raise exception 'Esa zona horaria no existe' using errcode = '22023';
  end if;
  v_days := array(select distinct d::smallint from unnest(p_days) d order by 1);

  insert into public.review_reminder_prefs as r (user_id, enabled, hour, days, only_when_due, time_zone)
    values (v_user, p_enabled, p_hour, v_days, p_only_when_due, p_time_zone)
    on conflict (user_id) do update set
      enabled = excluded.enabled,
      hour = excluded.hour,
      days = excluded.days,
      only_when_due = excluded.only_when_due,
      time_zone = excluded.time_zone,
      unsubscribe_token = case
        when excluded.enabled and (not r.enabled or r.unsubscribed_at is not null) then public.email_new_token()
        else r.unsubscribe_token
      end,
      unsubscribed_at = case when excluded.enabled then null else r.unsubscribed_at end,
      updated_at = now();
  return public.reminder_prefs_json(v_user);
end;
$$;

create or replace function public.put_due_snapshot(p_snapshot jsonb) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user uuid := public.engagement_user();
  v_computed timestamptz;
  v_zone text;
  v_new integer;
  v_days jsonb := '[]'::jsonb;
  v_item jsonb;
  v_day date;
  v_due integer;
begin
  if p_snapshot is null or jsonb_typeof(p_snapshot) <> 'object'
     or exists (select 1 from jsonb_object_keys(p_snapshot) k where k not in ('computedAt', 'timeZone', 'days', 'newAvailable')) then
    raise exception 'La foto de tarjetas vencidas no es válida' using errcode = '22023';
  end if;
  begin
    if jsonb_typeof(p_snapshot -> 'computedAt') is distinct from 'string'
       or jsonb_typeof(p_snapshot -> 'timeZone') is distinct from 'string'
       or jsonb_typeof(p_snapshot -> 'days') is distinct from 'array'
       or jsonb_typeof(p_snapshot -> 'newAvailable') is distinct from 'number' then
      raise exception 'forma' using errcode = '22023';
    end if;
    v_computed := (p_snapshot ->> 'computedAt')::timestamptz;
    v_zone := p_snapshot ->> 'timeZone';
    v_new := (p_snapshot ->> 'newAvailable')::integer;
    if jsonb_array_length(p_snapshot -> 'days') > 14 then
      raise exception 'forma' using errcode = '22023';
    end if;
    for v_item in select value from jsonb_array_elements(p_snapshot -> 'days') loop
      if jsonb_typeof(v_item) is distinct from 'object' or jsonb_typeof(v_item -> 'day') is distinct from 'string'
         or jsonb_typeof(v_item -> 'due') is distinct from 'number'
         or exists (select 1 from jsonb_object_keys(v_item) k where k not in ('day', 'due')) then
        raise exception 'forma' using errcode = '22023';
      end if;
      v_day := (v_item ->> 'day')::date;
      v_due := (v_item ->> 'due')::integer;
      if v_due not between 0 and 100000 or (v_item ->> 'day') !~ '^\d{4}-\d{2}-\d{2}$' then
        raise exception 'forma' using errcode = '22023';
      end if;
      v_days := v_days || jsonb_build_array(jsonb_build_object('day', v_day, 'due', v_due));
    end loop;
  exception when others then
    raise exception 'La foto de tarjetas vencidas no es válida' using errcode = '22023';
  end;
  if v_new not between 0 and 100000
     or not public.known_time_zone(v_zone)
     or v_computed > now() + interval '1 day' then
    raise exception 'La foto de tarjetas vencidas no es válida' using errcode = '22023';
  end if;

  insert into public.review_due_snapshots (user_id, computed_at, time_zone, days, new_available, received_at)
    values (v_user, v_computed, v_zone, v_days, v_new, now())
    on conflict (user_id) do update set
      computed_at = excluded.computed_at, time_zone = excluded.time_zone, days = excluded.days,
      new_available = excluded.new_available, received_at = excluded.received_at;
end;
$$;

-- Los permisos de las tres no cambian con create or replace. Se repiten para que queden escritos
revoke all on function public.reminder_prefs_json(uuid) from public, anon, authenticated, service_role;
revoke all on function public.set_reminder_prefs(boolean, integer, integer[], boolean, text) from public, anon, service_role;
revoke all on function public.put_due_snapshot(jsonb) from public, anon, service_role;
grant execute on function public.set_reminder_prefs(boolean, integer, integer[], boolean, text) to authenticated;
grant execute on function public.put_due_snapshot(jsonb) to authenticated;

-- ===================================================================== Escribir ya no se revisa al leer
drop policy if exists blocks_write on public.blocks;
drop policy if exists blocks_insert on public.blocks;
drop policy if exists blocks_update on public.blocks;
drop policy if exists blocks_delete on public.blocks;
create policy blocks_insert on public.blocks for insert to authenticated
  with check (public.can_manage_subject(subject_id));
create policy blocks_update on public.blocks for update to authenticated
  using (public.can_manage_subject(subject_id)) with check (public.can_manage_subject(subject_id));
create policy blocks_delete on public.blocks for delete to authenticated
  using (public.can_manage_subject(subject_id));

drop policy if exists lessons_write on public.lessons;
drop policy if exists lessons_insert on public.lessons;
drop policy if exists lessons_update on public.lessons;
drop policy if exists lessons_delete on public.lessons;
create policy lessons_insert on public.lessons for insert to authenticated
  with check (status <> 'archived' and public.can_manage_block(block_id));
create policy lessons_update on public.lessons for update to authenticated
  using (status <> 'archived' and public.can_manage_block(block_id))
  with check (status <> 'archived' and public.can_manage_block(block_id));
create policy lessons_delete on public.lessons for delete to authenticated
  using (status <> 'archived' and public.can_manage_block(block_id));

drop policy if exists quizzes_manage on public.quizzes;
drop policy if exists quizzes_insert on public.quizzes;
drop policy if exists quizzes_update on public.quizzes;
drop policy if exists quizzes_delete on public.quizzes;
create policy quizzes_insert on public.quizzes for insert to authenticated
  with check (public.can_manage_quiz_scope(lesson_id, block_id, subject_id));
create policy quizzes_update on public.quizzes for update to authenticated
  using (public.can_manage_quiz_scope(lesson_id, block_id, subject_id))
  with check (public.can_manage_quiz_scope(lesson_id, block_id, subject_id));
create policy quizzes_delete on public.quizzes for delete to authenticated
  using (public.can_manage_quiz_scope(lesson_id, block_id, subject_id));

-- ===================================================================== is_admin() una vez por consulta
do $$
declare
  p record;
  v_qual text;
  v_check text;
  v_sql text;
begin
  for p in
    select tablename, policyname, qual, with_check
    from pg_policies
    where schemaname = 'public'
      and (coalesce(qual, '') || ' ' || coalesce(with_check, '')) ~ '(?<!SELECT )\mis_admin\(\)'
  loop
    v_qual := regexp_replace(p.qual, '(?<!SELECT )\mis_admin\(\)', '( SELECT is_admin() AS is_admin)', 'g');
    v_check := regexp_replace(p.with_check, '(?<!SELECT )\mis_admin\(\)', '( SELECT is_admin() AS is_admin)', 'g');
    v_sql := format('alter policy %I on public.%I', p.policyname, p.tablename);
    if v_qual is not null then v_sql := v_sql || format(' using (%s)', v_qual); end if;
    if v_check is not null then v_sql := v_sql || format(' with check (%s)', v_check); end if;
    execute v_sql;
  end loop;
end $$;
