-- El Calendario con título, hora, color y pendientes, y la regla de que el instructor solo ve exámenes
--
-- Qué cambia
--   1. student_dates gana title, starts_at_time, ends_at_time, color y done_at, y el tipo pending (un pendiente). Ninguna
--      columna reescribe la tabla, y las fechas que ya existen cumplen las reglas nuevas tal como están
--   2. Funciones nuevas del alumno. my_calendar_dates lee todo, save_calendar_date crea y cambia con los campos nuevos, y
--      set_calendar_date_done marca o desmarca un pendiente. Borrar sigue siendo delete_student_date
--   3. my_student_dates y save_student_date conservan firma, columnas y permisos, para que la página que ya está publicada
--      siga igual. La primera no devuelve los pendientes, porque esa página falla con toda la lista si recibe un tipo que
--      no conoce. La segunda no toca los campos nuevos de la fecha que cambia
--   4. El instructor solo ve exámenes (partial, ordinary y extraordinary). Lo cuida la base en dos lugares. Al guardar, todo
--      lo que no es examen queda privado aunque el navegador pida otra cosa. Al leer, student_dates_shown solo entrega
--      exámenes, así que una fecha de «otro» con materia que ya estaba visible deja de salirle
--   5. La lectura directa de student_dates deja de dar los pendientes. Con la bandera apagada, el archivo de Mis datos de la
--      página publicada lee la tabla sin pasar por my_student_dates, y con un pendiente fallaba toda su parte de fechas.
--      Para que el alumno no pierda sus pendientes en ese archivo, my_calendar_dates_export los da con lo demás, y contesta
--      también con la bandera apagada
--
-- Reglas
--   - No se borra ni se cambia ninguna fecha guardada, ninguna aceptación ni su frase. Una de «otro» que estaba visible
--     conserva su renglón, y las dos lecturas del alumno la dan como privada, que es lo que ya es
--   - Lo que el instructor ve de un examen no cambia. Nombre o alias, materia, tipo, día y nota. El título, la hora y el
--     color no le llegan
--   - La frase de la aceptación tampoco cambia. Es texto legal y espera el visto bueno de Ricardo
--   - Visible sigue pidiendo el aviso de privacidad vigente y la aceptación, como en 20270205000001_student_dates.sql.
--     Corregir un examen que ya era visible para esa materia no vuelve a pedir la aceptación. Pasar a examen una de «otro»
--     sí la pide, porque hasta entonces no la veía nadie
--   - En save_calendar_date p_share es la casilla «Que mi instructor vea este examen». Sin marcar, o sin mandarla, es privada
--   - El título es texto simple de hasta 80 caracteres, con la misma limpieza que la nota. Un pendiente lo necesita
--   - Las horas son de pared, sin zona, de 00:00 a 23:59 y sin segundos. Sin hora es todo el día. El fin pide inicio y va
--     después de él, el mismo día
--   - El color es una de seis claves, navy, blue, sky, aqua, lavender o graphite. null es el que le toque por su materia
--   - Hasta 100 fechas por alumno, como antes, y aparte hasta 300 pendientes. Un pendiente no le quita lugar a un examen
--   - Los accesos nuevos piden sesión, dispositivo activo y la bandera studentDates, igual que los de antes. Solo
--     my_calendar_dates_export no pide la bandera, porque lo guardado sigue siendo del alumno, como ya pasaba con la tabla
--   - Al eliminar la cuenta y con Borrar mis datos se van también los pendientes, por la misma cascada y el mismo disparador
--
-- Fallas de save_calendar_date. Las de save_student_date y además invalid_title, title_required, invalid_time e
-- invalid_color, todas 22023 con ese hint. set_calendar_date_done contesta 22023 con invalid_done o not_pending, y 42501 con
-- not_found para lo ajeno y lo que no existe
--
-- Es idempotente. Se corre después de 20270205000001_student_dates.sql, y si esa se vuelve a correr, después va esta otra
-- vez, porque regresa my_student_dates, save_student_date, student_dates_shown y la regla de lectura de la tabla a su
-- versión anterior. La página se puede
-- publicar antes o después, pero conviene hacerlo junto. La página anterior todavía deja elegir «visible» en una fecha de
-- «otro» y pide la aceptación, y desde esta migración esa fecha queda privada sin que la página lo explique. Antes de
-- aplicarla, esto cuenta las que dejan de salirle al instructor
--   select count(*) from public.student_dates where kind = 'other' and not is_private and subject_id is not null
--
-- Deshacer
--   La página anterior funciona con esta migración puesta, así que casi nunca hace falta. Para quitar lo nuevo sin perder
--   datos
--     drop function public.save_calendar_date(uuid, text, uuid, date, text, text, time, time, text, boolean, boolean);
--     drop function public.my_calendar_dates(); drop function public.set_calendar_date_done(uuid, boolean);
--     drop function public.my_calendar_dates_export();
--   y se dejan como están my_student_dates, save_student_date, student_dates_shown y la regla de lectura. Volver a su texto
--   de 20270205000001 deja otra vez que el instructor vea las de «otro», y si ya hay pendientes le rompe la lista y el
--   archivo de Mis datos a la página anterior. Las
--   columnas se quedan, porque quitarlas borra lo que escribió el alumno

-- ===================================================================== 1. La tabla
do $$
begin
  -- La función está en uso. Si algo tiene tomada la tabla, mejor fallar pronto que hacer fila
  set local lock_timeout = '3s';
  alter table public.student_dates
    add column if not exists title text not null default '',
    add column if not exists starts_at_time time,
    add column if not exists ends_at_time time,
    add column if not exists color text,
    add column if not exists done_at timestamptz,
    drop constraint if exists student_dates_kind,
    add constraint student_dates_kind check (kind in ('partial', 'ordinary', 'extraordinary', 'other', 'pending')),
    drop constraint if exists student_dates_subject,
    add constraint student_dates_subject check (subject_id is not null or kind in ('other', 'pending')),
    drop constraint if exists student_dates_title,
    add constraint student_dates_title check (char_length(title) <= 80 and title !~ '[[:cntrl:]]'),
    drop constraint if exists student_dates_times,
    add constraint student_dates_times check (
      (starts_at_time is null and ends_at_time is null)
      or (starts_at_time is not null and starts_at_time < time '24:00'
        and (ends_at_time is null or (ends_at_time > starts_at_time and ends_at_time < time '24:00')))),
    drop constraint if exists student_dates_color,
    add constraint student_dates_color check (color in ('navy', 'blue', 'sky', 'aqua', 'lavender', 'graphite')),
    drop constraint if exists student_dates_done,
    add constraint student_dates_done check (done_at is null or kind = 'pending'),
    -- Solo para pending, que es nuevo. En «otro» hay filas visibles de antes, y no se tocan
    drop constraint if exists student_dates_pending_private,
    add constraint student_dates_pending_private check (kind <> 'pending' or is_private);
  -- El índice que no deja repetir un examen no cuenta los pendientes. Conserva su nombre, para que repetir la migración
  -- anterior no vuelva a crear el de antes
  if not exists (
    select 1 from pg_index i join pg_class c on c.oid = i.indexrelid
    where c.relnamespace = 'public'::regnamespace and c.relname = 'student_dates_one_exam'
      and pg_get_expr(i.indpred, i.indrelid) like '%pending%') then
    drop index if exists public.student_dates_one_exam;
    create unique index student_dates_one_exam on public.student_dates (user_id, kind, subject_id, day)
      where kind not in ('other', 'pending');
  end if;
  -- La de 20270205000001 más el tipo. Quien lee la tabla directo es la página anterior, que no conoce los pendientes. La
  -- página nueva los lee con sus funciones
  drop policy if exists student_dates_select_own on public.student_dates;
  create policy student_dates_select_own on public.student_dates for select to authenticated
    using (user_id = (select auth.uid()) and kind <> 'pending' and (select public.is_active_device()));
end $$;

-- ===================================================================== 2. Ayudas internas
-- Un texto del alumno en un renglón y sin caracteres que engañan. Es la limpieza que ya tenía la nota
create or replace function public.calendar_date_text(p_text text, p_max integer, p_hint text) returns text
language plpgsql immutable set search_path = public, pg_temp as $$
declare
  v_text text;
begin
  -- El largo se revisa antes de limpiar, para no trabajar un texto enorme
  if char_length(coalesce(p_text, '')) > 1000 then
    raise exception 'El texto es muy largo' using errcode = '22023', hint = p_hint;
  end if;
  v_text := btrim(regexp_replace(coalesce(p_text, ''), '\s+', ' ', 'g'));
  if char_length(v_text) > p_max or v_text ~ '[[:cntrl:]]'
     or v_text ~ '[\u200B\u200E\u200F\u202A-\u202E\u2060\u2066-\u2069\uFEFF]' then
    raise exception 'El texto no es válido' using errcode = '22023', hint = p_hint;
  end if;
  return v_text;
end;
$$;

-- Lo que comparten las dos formas de guardar. Quien la llama ya pasó por student_dates_gate y manda su propia cuenta. Con
-- p_details en false es la página anterior, que no conoce los pendientes ni los campos nuevos. Entonces un pendiente no
-- existe para ella y los campos nuevos de la fecha se quedan como estaban
create or replace function public.calendar_date_store(
  p_user uuid, p_id uuid, p_kind text, p_subject uuid, p_day date, p_note text, p_private boolean, p_accept_name boolean,
  p_details boolean, p_title text, p_starts time, p_ends time, p_color text
) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_exams constant text[] := array['partial', 'ordinary', 'extraordinary'];
  v_today date := public.student_dates_today();
  v_note text;
  v_title text;
  v_private boolean;
  v_needs_consent boolean;
  v_before public.student_dates%rowtype;
  v_id uuid;
begin
  if not public.student_dates_enabled() then
    raise exception 'Las fechas importantes están apagadas' using errcode = '0A000', hint = 'feature_off';
  end if;
  -- Una escritura a la vez por alumno, para que dos equipos no pasen juntos el tope. Es el candado de delete_my_data y de
  -- admin_delete_user, para que una fecha a medio guardar no sobreviva al borrado
  perform pg_advisory_xact_lock(hashtextextended('sync:' || p_user::text, 0));
  if p_id is not null then
    select d.* into v_before from public.student_dates d
      where d.id = p_id and d.user_id = p_user and (p_details or d.kind <> 'pending') for update;
    if not found then
      raise exception 'No encontramos esa fecha' using errcode = '42501', hint = 'not_found';
    end if;
  end if;

  if p_kind is null or not (p_kind = any (v_exams) or p_kind = 'other' or (p_details and p_kind = 'pending')) then
    raise exception 'Ese tipo de fecha no existe' using errcode = '22023', hint = 'invalid_kind';
  end if;
  if p_subject is null and p_kind = any (v_exams) then
    raise exception 'Falta la materia' using errcode = '22023', hint = 'subject_required';
  end if;
  -- Solo cursos publicados. Si la fecha ya era de uno que después se escondió, se puede seguir editando
  if p_subject is not null and p_subject is distinct from v_before.subject_id
     and not exists (select 1 from public.subjects s where s.id = p_subject and s.status = 'published') then
    raise exception 'Esa materia no está en el catálogo' using errcode = '22023', hint = 'invalid_subject';
  end if;
  if p_day is null or p_day < v_today - 366 or p_day > v_today + 731 then
    raise exception 'Ese día queda fuera de lo que se puede registrar' using errcode = '22023', hint = 'invalid_day';
  end if;
  if p_private is null then
    raise exception 'Falta decir quién ve la fecha' using errcode = '22023', hint = 'invalid_private';
  end if;
  v_note := public.calendar_date_text(p_note, 140, 'invalid_note');
  if p_details then
    v_title := public.calendar_date_text(p_title, 80, 'invalid_title');
    if p_kind = 'pending' and v_title = '' then
      raise exception 'Falta decir qué hay que hacer' using errcode = '22023', hint = 'title_required';
    end if;
    if (p_starts is null and p_ends is not null) or p_ends <= p_starts
       or p_starts >= time '24:00' or p_ends >= time '24:00'
       or extract(second from p_starts) <> 0 or extract(second from p_ends) <> 0 then
      raise exception 'Esa hora no es válida' using errcode = '22023', hint = 'invalid_time';
    end if;
    if p_color not in ('navy', 'blue', 'sky', 'aqua', 'lavender', 'graphite') then
      raise exception 'Ese color no existe' using errcode = '22023', hint = 'invalid_color';
    end if;
  end if;
  if p_kind = any (v_exams) and exists (
    select 1 from public.student_dates d
    where d.user_id = p_user and d.kind = p_kind and d.subject_id = p_subject and d.day = p_day
      and d.id is distinct from p_id) then
    raise exception 'Esa fecha ya está registrada' using errcode = '22023', hint = 'duplicate';
  end if;

  -- Solo un examen puede ser visible. Lo demás queda privado aunque el navegador pida otra cosa
  v_private := p_private or not (p_kind = any (v_exams));
  -- Visible para un instructor. Primero el aviso de privacidad vigente, que es el que explica quién ve el nombre
  if not v_private and not public.privacy_notice_accepted(p_user) then
    raise exception 'Falta aceptar el aviso de privacidad vigente' using errcode = '22023', hint = 'notice_required';
  end if;
  -- Hace falta la aceptación, la que ya está guardada o la que viene en esta llamada. Solo se salta al corregir un examen
  -- que ya era visible para esa misma materia
  v_needs_consent := not v_private
    and not coalesce(v_before.kind = any (v_exams) and not v_before.is_private and v_before.subject_id = p_subject, false)
    and not exists (
      select 1 from public.student_dates_consents c where c.user_id = p_user and c.withdrawn_at is null);
  if v_needs_consent and p_accept_name is not true then
    raise exception 'Falta aceptar que el instructor vea el nombre' using errcode = '22023', hint = 'consent_required';
  end if;

  -- Los pendientes llevan su propio tope. También se revisa cuando una fecha pasa de un grupo al otro
  if (p_id is null or (v_before.kind = 'pending') <> (p_kind = 'pending'))
     and (select count(*) from public.student_dates d
          where d.user_id = p_user and (d.kind = 'pending') = (p_kind = 'pending'))
         >= (case when p_kind = 'pending' then 300 else 100 end) then
    raise exception 'Llegaste al tope de fechas' using errcode = '22023', hint = 'too_many';
  end if;
  if v_needs_consent then
    insert into public.student_dates_consents (user_id, phrase)
      values (p_user, 'Acepto que el instructor de la materia vea esta fecha con mi nombre completo');
  end if;
  if p_id is null then
    insert into public.student_dates
        (user_id, kind, subject_id, day, note, is_private, title, starts_at_time, ends_at_time, color)
      values (p_user, p_kind, p_subject, p_day, v_note, v_private, coalesce(v_title, ''), p_starts, p_ends, p_color)
      returning student_dates.id into v_id;
    return v_id;
  end if;
  update public.student_dates d
    set kind = p_kind, subject_id = p_subject, day = p_day, note = v_note, is_private = v_private,
      title = case when p_details then v_title else d.title end,
      starts_at_time = case when p_details then p_starts else d.starts_at_time end,
      ends_at_time = case when p_details then p_ends else d.ends_at_time end,
      color = case when p_details then p_color else d.color end,
      -- Lo hecho se conserva al corregir un pendiente y se pierde si deja de serlo
      done_at = case when p_kind = 'pending' then d.done_at end,
      updated_at = now()
    where d.id = p_id and d.user_id = p_user;
  return p_id;
end;
$$;

-- ===================================================================== 3. Lo que ve el instructor
-- La de 20270205000001 más una línea, el tipo. instr_student_dates no cambia, porque solo lee por aquí
create or replace function public.student_dates_shown(p_subjects uuid[], p_limit integer, p_offset integer)
returns table (student_name text, subject_id uuid, subject_title text, kind text, day date, note text)
language sql stable security definer set search_path = public, pg_temp as $$
  -- El nombre completo solo se busca con la aceptación vigente y con el aviso de privacidad vigente aceptado. Si falta
  -- cualquiera de las dos, a queda vacía y sale el alias
  select coalesce(a.full_name, p.alias, 'Alumno'), s.id, s.title, d.kind, d.day, d.note
  from public.student_dates d
  join public.subjects s on s.id = d.subject_id
  left join public.profiles p on p.id = d.user_id
  left join public.student_dates_consents c on c.user_id = d.user_id and c.withdrawn_at is null
    and public.privacy_notice_accepted(d.user_id)
  left join public.private_accounts a on a.user_id = c.user_id
  where d.subject_id = any (p_subjects)
    and d.kind in ('partial', 'ordinary', 'extraordinary')
    and not d.is_private
    and d.day >= public.student_dates_today() - 30
    and not public.account_is_suspended(d.user_id)
    and exists (
      select 1 from public.access_grants g
      where g.user_id = d.user_id
        and g.revoked_at is null and g.starts_at <= now() and g.ends_at > now()
        and (
          (g.scope = 'subject' and g.subject_id = d.subject_id)
          or (g.scope = 'block' and exists (
            select 1 from public.blocks b where b.id = g.block_id and b.subject_id = d.subject_id))
          or (g.scope = 'lesson' and exists (
            select 1 from public.lessons l join public.blocks b on b.id = l.block_id
            where l.id = g.lesson_id and b.subject_id = d.subject_id))
        ))
  -- Lo que viene primero, del día más cercano al más lejano. Luego lo que ya pasó, de lo más reciente a lo más viejo
  order by (d.day < public.student_dates_today()), abs(d.day - public.student_dates_today()),
    s.title, s.id, d.kind, coalesce(a.full_name, p.alias, 'Alumno'), d.id
  limit greatest(1, least(coalesce(p_limit, 200), 500)) offset greatest(0, coalesce(p_offset, 0))
$$;

-- ===================================================================== 4. Las del alumno que ya existían, con la misma firma
create or replace function public.my_student_dates()
returns table (
  id uuid, kind text, subject_id uuid, subject_title text, day date, note text, is_private boolean
)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
declare
  v_user uuid := public.student_dates_gate();
begin
  if not public.student_dates_enabled() then
    raise exception 'Las fechas importantes están apagadas' using errcode = '0A000', hint = 'feature_off';
  end if;
  return query
    select d.id, d.kind, d.subject_id, s.title, d.day, d.note,
      d.is_private or d.kind not in ('partial', 'ordinary', 'extraordinary')
    from public.student_dates d left join public.subjects s on s.id = d.subject_id
    where d.user_id = v_user and d.kind <> 'pending'
    order by d.day, d.created_at, d.id;
end;
$$;

create or replace function public.save_student_date(
  p_id uuid, p_kind text, p_subject uuid, p_day date, p_note text, p_private boolean,
  p_accept_name boolean default false
) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user uuid := public.student_dates_gate();
begin
  return public.calendar_date_store(
    v_user, p_id, p_kind, p_subject, p_day, p_note, p_private, p_accept_name, false, null, null, null, null);
end;
$$;

-- ===================================================================== 5. Las nuevas del alumno
-- Todas sus fechas y pendientes, para el archivo de Mis datos. No pide la bandera, porque lo guardado sigue siendo suyo.
-- Dentro del día, primero lo de todo el día y luego por hora
create or replace function public.my_calendar_dates_export()
returns table (
  id uuid, kind text, subject_id uuid, subject_title text, day date, starts_at_time time, ends_at_time time,
  title text, note text, color text, is_private boolean, done_at timestamptz
)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
declare
  v_user uuid := public.student_dates_gate();
begin
  return query
    select d.id, d.kind, d.subject_id, s.title, d.day, d.starts_at_time, d.ends_at_time, d.title, d.note, d.color,
      d.is_private or d.kind not in ('partial', 'ordinary', 'extraordinary'), d.done_at
    from public.student_dates d left join public.subjects s on s.id = d.subject_id
    where d.user_id = v_user
    order by d.day, d.starts_at_time nulls first, d.created_at, d.id;
end;
$$;

-- Lo mismo y en el mismo orden, para el Calendario. Con la bandera apagada no contesta
create or replace function public.my_calendar_dates()
returns table (
  id uuid, kind text, subject_id uuid, subject_title text, day date, starts_at_time time, ends_at_time time,
  title text, note text, color text, is_private boolean, done_at timestamptz
)
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform public.student_dates_gate();
  if not public.student_dates_enabled() then
    raise exception 'Las fechas importantes están apagadas' using errcode = '0A000', hint = 'feature_off';
  end if;
  return query select e.* from public.my_calendar_dates_export() e;
end;
$$;

-- Crea si p_id es null y si no cambia la que ya es suya, con todos sus campos. Lo que no se manda queda vacío. Devuelve su id
create or replace function public.save_calendar_date(
  p_id uuid, p_kind text, p_subject uuid, p_day date, p_title text default '', p_note text default '',
  p_starts_at time default null, p_ends_at time default null, p_color text default null,
  p_share boolean default false, p_accept_name boolean default false
) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user uuid := public.student_dates_gate();
begin
  return public.calendar_date_store(
    v_user, p_id, p_kind, p_subject, p_day, p_note, p_share is not true, p_accept_name,
    true, p_title, p_starts_at, p_ends_at, p_color);
end;
$$;

-- Marca o desmarca un pendiente. Devuelve cuándo quedó hecho, o null. Repetirla no cambia la hora en que se marcó
create or replace function public.set_calendar_date_done(p_id uuid, p_done boolean) returns timestamptz
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user uuid := public.student_dates_gate();
  v_kind text;
  v_done timestamptz;
begin
  if not public.student_dates_enabled() then
    raise exception 'Las fechas importantes están apagadas' using errcode = '0A000', hint = 'feature_off';
  end if;
  select d.kind into v_kind from public.student_dates d where d.id = p_id and d.user_id = v_user for update;
  if not found then
    raise exception 'No encontramos esa fecha' using errcode = '42501', hint = 'not_found';
  end if;
  if v_kind <> 'pending' then
    raise exception 'Solo un pendiente se marca como hecho' using errcode = '22023', hint = 'not_pending';
  end if;
  if p_done is null then
    raise exception 'Falta decir si está hecho' using errcode = '22023', hint = 'invalid_done';
  end if;
  update public.student_dates d
    set done_at = case when p_done then coalesce(d.done_at, now()) end, updated_at = now()
    where d.id = p_id and d.user_id = v_user
    returning d.done_at into v_done;
  return v_done;
end;
$$;

-- ===================================================================== Permisos de las funciones
revoke all on function public.calendar_date_text(text, integer, text) from public, anon, authenticated, service_role;
revoke all on function public.calendar_date_store(uuid, uuid, text, uuid, date, text, boolean, boolean, boolean, text, time, time, text)
  from public, anon, authenticated, service_role;
revoke all on function public.student_dates_shown(uuid[], integer, integer) from public, anon, authenticated, service_role;
revoke all on function public.my_student_dates() from public, anon, authenticated, service_role;
grant execute on function public.my_student_dates() to authenticated;
revoke all on function public.save_student_date(uuid, text, uuid, date, text, boolean, boolean)
  from public, anon, authenticated, service_role;
grant execute on function public.save_student_date(uuid, text, uuid, date, text, boolean, boolean) to authenticated;
revoke all on function public.my_calendar_dates() from public, anon, authenticated, service_role;
grant execute on function public.my_calendar_dates() to authenticated;
revoke all on function public.my_calendar_dates_export() from public, anon, authenticated, service_role;
grant execute on function public.my_calendar_dates_export() to authenticated;
revoke all on function public.save_calendar_date(uuid, text, uuid, date, text, text, time, time, text, boolean, boolean)
  from public, anon, authenticated, service_role;
grant execute on function public.save_calendar_date(uuid, text, uuid, date, text, text, time, time, text, boolean, boolean)
  to authenticated;
revoke all on function public.set_calendar_date_done(uuid, boolean) from public, anon, authenticated, service_role;
grant execute on function public.set_calendar_date_done(uuid, boolean) to authenticated;

-- Comprobación. Debe dar 5, false, true, false y true
select
  (select count(*)::integer from pg_attribute a
    where a.attrelid = 'public.student_dates'::regclass and not a.attisdropped
      and a.attname in ('title', 'starts_at_time', 'ends_at_time', 'color', 'done_at')) as calendario_columnas_nuevas,
  has_function_privilege('anon', 'public.my_calendar_dates()', 'execute')
    or has_function_privilege('anon', 'public.my_calendar_dates_export()', 'execute')
    or has_function_privilege('anon', 'public.set_calendar_date_done(uuid, boolean)', 'execute')
    or has_function_privilege('anon',
      'public.save_calendar_date(uuid, text, uuid, date, text, text, time, time, text, boolean, boolean)', 'execute')
    as calendario_abierto_al_visitante,
  has_function_privilege('authenticated', 'public.my_calendar_dates()', 'execute')
    and has_function_privilege('authenticated', 'public.my_calendar_dates_export()', 'execute')
    and has_function_privilege('authenticated', 'public.set_calendar_date_done(uuid, boolean)', 'execute')
    and has_function_privilege('authenticated',
      'public.save_calendar_date(uuid, text, uuid, date, text, text, time, time, text, boolean, boolean)', 'execute')
    and has_function_privilege('authenticated', 'public.my_student_dates()', 'execute')
    and has_function_privilege('authenticated',
      'public.save_student_date(uuid, text, uuid, date, text, boolean, boolean)', 'execute')
    as calendario_con_sesion,
  has_function_privilege('authenticated',
      'public.calendar_date_store(uuid, uuid, text, uuid, date, text, boolean, boolean, boolean, text, time, time, text)', 'execute')
    or has_function_privilege('authenticated', 'public.student_dates_shown(uuid[], integer, integer)', 'execute')
    as calendario_ayuda_abierta,
  (select p.prosrc like '%d.kind in (''partial'', ''ordinary'', ''extraordinary'')%' from pg_proc p
    where p.oid = 'public.student_dates_shown(uuid[], integer, integer)'::regprocedure) as calendario_solo_examenes;
