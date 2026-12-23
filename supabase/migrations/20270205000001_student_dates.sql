-- Fechas importantes del alumno en el Calendario (parciales, ordinarios, extraordinarios y otras)
--
-- Qué hace
--   - student_dates guarda la fecha de un alumno con tipo, materia, día, una nota corta y si es solo para él
--   - my_student_dates, save_student_date y delete_student_date son del alumno. Piden sesión y dispositivo activo, y
--     siempre trabajan con las filas de quien llama. La cuenta sale de auth.uid(), nunca de un dato que mande el navegador
--   - instr_student_dates(p_subject, p_limit, p_offset) es del instructor. Usa los mismos candados que instr_students
--     (instr_gate, can_manage_subject e instr_deny) y el mismo alcance, los alumnos con acceso vigente por curso, unidad o
--     clase a una materia suya. Devuelve nombre, materia, tipo, día y nota. Nunca correo, teléfono ni el id del alumno.
--     El nombre es el nombre completo que la cuenta tiene en private_accounts.full_name, y solo si el alumno aceptó de
--     forma expresa que el instructor lo vea. Sin esa aceptación, o si no ha dado su nombre, sale su alias.
--     Lo pidió Ricardo para que sean identificables. Es el único lugar donde un instructor lee ese nombre
--   - student_dates_consents guarda cada aceptación con la frase que se aceptó, cuándo y, si se retiró, cuándo. La escribe
--     save_student_date en la misma operación que la fecha, y solo si el navegador manda la aceptación marcada
--   - my_student_dates_consent dice desde cuándo está vigente la aceptación, o null. withdraw_student_dates_consent la
--     retira, y desde ese momento sus fechas salen con su alias
--   - El admin no tiene función propia, porque ninguna pantalla la usa. Con instr_student_dates puede leer las de una materia
--     que elija, con las mismas columnas y las mismas reglas
--   - student_dates_enabled lee la bandera studentDates. Apagada, no se guarda ni se lee ninguna fecha, ni del alumno ni del
--     instructor. Lo único que sigue abierto es lo que protege al alumno, retirar su aceptación y borrar una fecha suya
--   - privacy_notice_current dice la versión del aviso de privacidad que describe esta función, y privacy_notice_accepted si
--     una cuenta aceptó esa o una más nueva. Al cambiar PRIVACY_NOTICE_VERSION en src/config/legal.ts hay que redefinir la
--     primera en una migración nueva. Una prueba compara las dos
--   - admin_panel_flags suma studentDates, para prender y apagar la función desde el panel. Lo demás de la lista queda
--     igual que en 20270121000005_admin_settings_panel.sql
--
-- Reglas
--   - Una fecha privada no sale en ninguna función que no sea de su dueño, tampoco para el admin
--   - Una fecha sin materia (solo se puede en «otro») no la ve ningún instructor, porque no es de nadie
--   - El instructor ve las fechas de la materia de la que el alumno tiene acceso, no todas las del alumno
--   - Un acceso de todos los cursos no cuenta, igual que en Mis alumnos. Una cuenta suspendida tampoco sale
--   - La tabla se lee solo por su dueño (RLS). Nadie la escribe directo por la API. Todo pasa por save_student_date, que
--     valida tipo, materia, día, nota y tope, y la tabla repite lo que puede en sus CHECK
--   - La nota es texto simple de hasta 140 caracteres, en un renglón, sin caracteres de control, invisibles ni de los que
--     voltean el sentido del texto. El que une emojis (U+200D) sí se acepta. La página la pinta como texto
--   - Quién la ve lo elige el alumno en cada fecha. No hay valor por omisión, ni en el formulario ni en la tabla, y
--     save_student_date rechaza la que no lo diga
--   - Una fecha visible con materia pide aceptación vigente, o que venga en la misma llamada (p_accept_name). Si no, se
--     rechaza con consent_required. Corregir una que ya estaba visible para esa misma materia no la vuelve a pedir, así
--     quien retiró su aceptación puede cambiar el día o la nota sin dar su nombre otra vez
--   - Una fecha visible con materia pide además haber aceptado el aviso de privacidad vigente, porque el anterior prometía que
--     ese nombre solo lo veía el equipo. Si falta se rechaza con notice_required, también al corregir una que ya era visible.
--     En la lectura pasa lo mismo. Quien no ha aceptado el aviso vigente sale con su alias
--   - El día va de un año atrás a dos años adelante, en la hora de la plataforma. Tope de 100 fechas por alumno
--   - Al eliminar la cuenta se borran por la cascada de auth.users, como el avance de las clases
--   - Borrar mis datos (delete_my_data) también las borra. No se redefine la función, porque su versión vigente va en tres
--     archivos manuales que la herramienta de despliegue exige iguales. Lo hace un disparador sobre el borrado de events,
--     el mismo camino de people_clear_names_on_erase (20270110000002), en la misma transacción y solo cuando la función
--     avisa que está borrando (app.erasing_user). De la aceptación queda solo la constancia, la frase con la fecha en que se
--     dio y la fecha en que se retiró, sin ninguna fecha de examen. Esa constancia se va al eliminar la cuenta
--   - El instructor ve lo que viene y lo de los últimos 30 días
--
-- Fallas de save_student_date y delete_student_date. 22023 con el hint invalid_kind, invalid_subject, subject_required,
-- invalid_day, invalid_note, invalid_private, notice_required, consent_required, duplicate o too_many. Lo ajeno y lo
-- que no existe contestan igual, 42501 con el hint not_found. Con la bandera apagada, 0A000 con el hint feature_off
--
-- Es idempotente. Sin datos y sin drop de tablas. Se corre después de 20270122000006_support_and_people_fixes.sql. No edita
-- las migraciones anteriores. Para deshacerla basta apagar la bandera studentDates. Quitar las tablas borra las fechas de los
-- alumnos y la constancia de su aceptación, así que eso solo se hace a mano y con respaldo. Si se hace, antes hay que quitar
-- el disparador events_erase_clears_student_dates de events. Con el disparador puesto y sin las tablas, Borrar mis datos falla

-- ===================================================================== Tabla
create table if not exists public.student_dates (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null,
  -- Un curso publicado no se borra. Un borrador que se borre no puede tener fechas, porque no se deja elegir
  subject_id uuid references public.subjects (id) on delete cascade,
  day date not null,
  note text not null default '',
  -- Sin valor por omisión. El alumno elige quién la ve, y una escritura que no lo diga se rechaza
  is_private boolean not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint student_dates_kind check (kind in ('partial', 'ordinary', 'extraordinary', 'other')),
  constraint student_dates_subject check (subject_id is not null or kind = 'other'),
  constraint student_dates_day check (day between date '2025-01-01' and date '2100-12-31'),
  constraint student_dates_note check (char_length(note) <= 140 and note !~ '[[:cntrl:]]')
);
create index if not exists student_dates_user_day on public.student_dates (user_id, day);
create index if not exists student_dates_subject_day on public.student_dates (subject_id, day);
-- El mismo examen el mismo día una sola vez, así «12 alumnos» cuenta alumnos. En «otro» sí se puede repetir
create unique index if not exists student_dates_one_exam on public.student_dates (user_id, kind, subject_id, day)
  where kind <> 'other';

-- El comentario de 20270110000002_people_directory.sql decía que solo lo ven su dueño y el administrador
comment on column public.private_accounts.full_name is
  'Nombre completo, opcional. Lo ven la propia persona y el administrador. El instructor solo lo lee con instr_student_dates, en las fechas no privadas de su materia y con la aceptación vigente del alumno. Nunca viaja a la IA ni a la analítica';

alter table public.student_dates enable row level security;
revoke all on public.student_dates from public, anon, authenticated, service_role;
grant select on public.student_dates to authenticated;
drop policy if exists student_dates_select_own on public.student_dates;
create policy student_dates_select_own on public.student_dates for select to authenticated
  using (user_id = (select auth.uid()) and (select public.is_active_device()));

-- Las aceptaciones. Una fila por cada vez que se acepta, y a lo más una vigente por cuenta. Nadie la lee ni la escribe por
-- la API, ni su dueño, que la conoce por my_student_dates_consent
create table if not exists public.student_dates_consents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  -- La frase que se mostró, tal cual. La pone el servidor, no el navegador
  phrase text not null,
  accepted_at timestamptz not null default now(),
  withdrawn_at timestamptz,
  constraint student_dates_consents_order check (withdrawn_at is null or withdrawn_at >= accepted_at)
);
create unique index if not exists student_dates_consents_one_active on public.student_dates_consents (user_id)
  where withdrawn_at is null;
create index if not exists student_dates_consents_user on public.student_dates_consents (user_id);
alter table public.student_dates_consents enable row level security;
revoke all on public.student_dates_consents from public, anon, authenticated, service_role;

-- ===================================================================== Ayudas internas
-- El día de hoy en la hora de la plataforma
create or replace function public.student_dates_today() returns date
language sql stable set search_path = public, pg_temp as $$
  select (now() at time zone 'America/Mexico_City')::date
$$;

-- Sesión y dispositivo activo de quien llama. Devuelve su cuenta. Va con «is not true» y no con «not», porque
-- is_active_device() contesta null cuando la cuenta tiene un dispositivo activo y el token no trae session_id, y un
-- «if not null» deja pasar
create or replace function public.student_dates_gate() returns uuid
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null then
    raise exception 'Hace falta iniciar sesión' using errcode = '28000';
  end if;
  if public.is_active_device() is not true then
    raise exception 'Este dispositivo no es el activo de la cuenta' using errcode = '42501';
  end if;
  return auth.uid();
end;
$$;

-- La bandera studentDates. Si el ajuste falta o no se entiende, cuenta como apagada
create or replace function public.student_dates_enabled() returns boolean
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_on boolean;
begin
  begin
    select (value ->> 'studentDates')::boolean into v_on
      from public.platform_settings where key = 'feature_flags';
  exception when others then
    v_on := false;
  end;
  return coalesce(v_on, false);
end;
$$;

-- La versión del aviso de privacidad que cuenta que el instructor puede ver el nombre. Es PRIVACY_NOTICE_VERSION
create or replace function public.privacy_notice_current() returns text
language sql immutable set search_path = public, pg_temp as $$
  select '2026-12-22'::text
$$;

-- Si una cuenta aceptó el aviso vigente. Una versión más nueva también cuenta, por si la página se publica antes que su
-- migración. Solo se comparan las que tienen forma de fecha, para que otro texto no pase por una versión posterior
create or replace function public.privacy_notice_accepted(p_user uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1 from public.privacy_acceptances pa
    where pa.user_id = p_user
      and pa.notice_version ~ '^\d{4}-\d{2}-\d{2}[a-z]?$'
      and pa.notice_version collate "C" >= public.privacy_notice_current() collate "C"
  )
$$;

-- Las fechas que se pueden mostrar de unas materias. No comprueba quién pregunta, eso lo hace quien la llama, y por eso
-- nadie la ejecuta por la API. El acceso vigente se lee igual que en instr_students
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

-- ===================================================================== Del alumno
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
    select d.id, d.kind, d.subject_id, s.title, d.day, d.note, d.is_private
    from public.student_dates d left join public.subjects s on s.id = d.subject_id
    where d.user_id = v_user
    order by d.day, d.created_at, d.id;
end;
$$;

-- Desde cuándo está vigente la aceptación de quien llama. null si no hay
create or replace function public.my_student_dates_consent() returns timestamptz
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_user uuid := public.student_dates_gate();
begin
  if not public.student_dates_enabled() then
    raise exception 'Las fechas importantes están apagadas' using errcode = '0A000', hint = 'feature_off';
  end if;
  return (select c.accepted_at from public.student_dates_consents c where c.user_id = v_user and c.withdrawn_at is null);
end;
$$;

-- Retira la aceptación. Las fechas se quedan como están y salen con el alias. Repetirla no falla. Funciona también con la
-- bandera apagada, porque retirar el permiso no puede depender de un ajuste
create or replace function public.withdraw_student_dates_consent() returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user uuid := public.student_dates_gate();
begin
  perform pg_advisory_xact_lock(hashtextextended('sync:' || v_user::text, 0));
  update public.student_dates_consents c set withdrawn_at = greatest(now(), c.accepted_at)
    where c.user_id = v_user and c.withdrawn_at is null;
end;
$$;

-- Crea la fecha si p_id es null y si no cambia la que ya es suya. Devuelve su id. p_accept_name es la casilla de la
-- aceptación, y solo cuenta cuando hace falta
create or replace function public.save_student_date(
  p_id uuid, p_kind text, p_subject uuid, p_day date, p_note text, p_private boolean,
  p_accept_name boolean default false
) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user uuid := public.student_dates_gate();
  v_today date := public.student_dates_today();
  v_note text;
  v_needs_consent boolean;
  v_before public.student_dates%rowtype;
  v_id uuid;
begin
  if not public.student_dates_enabled() then
    raise exception 'Las fechas importantes están apagadas' using errcode = '0A000', hint = 'feature_off';
  end if;
  -- Una escritura a la vez por alumno, para que dos equipos no pasen juntos el tope. Es el candado de delete_my_data y de
  -- admin_delete_user, para que una fecha a medio guardar no sobreviva al borrado
  perform pg_advisory_xact_lock(hashtextextended('sync:' || v_user::text, 0));
  if p_id is not null then
    select d.* into v_before from public.student_dates d where d.id = p_id and d.user_id = v_user for update;
    if not found then
      raise exception 'No encontramos esa fecha' using errcode = '42501', hint = 'not_found';
    end if;
  end if;

  if coalesce(p_kind not in ('partial', 'ordinary', 'extraordinary', 'other'), true) then
    raise exception 'Ese tipo de fecha no existe' using errcode = '22023', hint = 'invalid_kind';
  end if;
  if p_subject is null and p_kind <> 'other' then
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
  -- El largo se revisa antes de limpiar, para no trabajar un texto enorme
  if char_length(coalesce(p_note, '')) > 1000 then
    raise exception 'La nota es muy larga' using errcode = '22023', hint = 'invalid_note';
  end if;
  v_note := btrim(regexp_replace(coalesce(p_note, ''), '\s+', ' ', 'g'));
  if char_length(v_note) > 140 or v_note ~ '[[:cntrl:]]' or v_note ~ '[\u200B\u200E\u200F\u202A-\u202E\u2060\u2066-\u2069\uFEFF]' then
    raise exception 'La nota no es válida' using errcode = '22023', hint = 'invalid_note';
  end if;
  if p_kind <> 'other' and exists (
    select 1 from public.student_dates d
    where d.user_id = v_user and d.kind = p_kind and d.subject_id = p_subject and d.day = p_day
      and d.id is distinct from p_id) then
    raise exception 'Esa fecha ya está registrada' using errcode = '22023', hint = 'duplicate';
  end if;

  -- Visible para un instructor. Primero el aviso de privacidad vigente, que es el que explica quién ve el nombre
  if not p_private and p_subject is not null and not public.privacy_notice_accepted(v_user) then
    raise exception 'Falta aceptar el aviso de privacidad vigente' using errcode = '22023', hint = 'notice_required';
  end if;
  -- Hace falta la aceptación, la que ya está guardada o la que viene en esta llamada
  v_needs_consent := not p_private and p_subject is not null
    and not coalesce(not v_before.is_private and v_before.subject_id = p_subject, false)
    and not exists (
      select 1 from public.student_dates_consents c where c.user_id = v_user and c.withdrawn_at is null);
  if v_needs_consent and p_accept_name is not true then
    raise exception 'Falta aceptar que el instructor vea el nombre' using errcode = '22023', hint = 'consent_required';
  end if;

  if p_id is null then
    if (select count(*) from public.student_dates d where d.user_id = v_user) >= 100 then
      raise exception 'Llegaste al tope de fechas' using errcode = '22023', hint = 'too_many';
    end if;
  end if;
  if v_needs_consent then
    insert into public.student_dates_consents (user_id, phrase)
      values (v_user, 'Acepto que el instructor de la materia vea esta fecha con mi nombre completo');
  end if;
  if p_id is null then
    insert into public.student_dates (user_id, kind, subject_id, day, note, is_private)
      values (v_user, p_kind, p_subject, p_day, v_note, p_private)
      returning student_dates.id into v_id;
    return v_id;
  end if;
  update public.student_dates d
    set kind = p_kind, subject_id = p_subject, day = p_day, note = v_note, is_private = p_private, updated_at = now()
    where d.id = p_id and d.user_id = v_user;
  return p_id;
end;
$$;

-- También funciona con la bandera apagada
create or replace function public.delete_student_date(p_id uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user uuid := public.student_dates_gate();
begin
  delete from public.student_dates d where d.id = p_id and d.user_id = v_user;
  if not found then
    raise exception 'No encontramos esa fecha' using errcode = '42501', hint = 'not_found';
  end if;
end;
$$;

-- ===================================================================== Borrar mis datos
-- delete_my_data marca app.erasing_user y borra events, aunque la cuenta no tenga ninguno. Ese borrado, y solo ese, quita
-- todas las fechas de quien llama, también las privadas. La aceptación vigente queda retirada en ese momento y las filas se
-- conservan como constancia. No dicen de qué examen ni de qué materia. Se van con la cuenta, por la cascada de auth.users
create or replace function public.student_dates_clear_on_erase() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user text := nullif(current_setting('app.erasing_user', true), '');
begin
  if v_user is not null and v_user = auth.uid()::text then
    delete from public.student_dates d where d.user_id = auth.uid();
    update public.student_dates_consents c set withdrawn_at = greatest(now(), c.accepted_at)
      where c.user_id = auth.uid() and c.withdrawn_at is null;
  end if;
  return null;
end;
$$;
drop trigger if exists events_erase_clears_student_dates on public.events;
create trigger events_erase_clears_student_dates after delete on public.events
  for each statement execute function public.student_dates_clear_on_erase();

-- ===================================================================== Del instructor
create or replace function public.instr_student_dates(
  p_subject uuid default null, p_limit integer default 200, p_offset integer default 0
) returns table (student_name text, subject_id uuid, subject_title text, kind text, day date, note text)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
declare
  v_subjects uuid[];
begin
  perform public.instr_gate();
  -- instr_gate pregunta con «not» y deja pasar el null, ver student_dates_gate. Aquí salen nombres, así que se cierra
  if public.is_active_device() is not true then
    raise exception 'Este dispositivo no es el activo de la cuenta' using errcode = '42501';
  end if;
  if not public.student_dates_enabled() then
    raise exception 'Las fechas importantes están apagadas' using errcode = '0A000', hint = 'feature_off';
  end if;
  if p_subject is not null and not public.can_manage_subject(p_subject) then
    perform public.instr_deny();
  end if;
  select coalesce(array_agg(s.id), array[]::uuid[]) into v_subjects from public.subjects s
    where (p_subject is not null and s.id = p_subject) or (p_subject is null and s.instructor_id = auth.uid());
  return query select r.* from public.student_dates_shown(v_subjects, p_limit, p_offset) r;
end;
$$;

-- ===================================================================== Las banderas que el panel cambia
-- La lista de 20270121000005_admin_settings_panel.sql más studentDates, que también lee la base en
-- student_dates_enabled. La página tiene la misma lista y una prueba las compara
create or replace function public.admin_panel_flags() returns text[]
language sql immutable set search_path = public, pg_temp as $$
  select array[
    'googleSignIn', 'appleSignIn', 'guidedTour', 'emailReminders', 'deckCatalogCloud', 'productAnalytics',
    'errorMonitoring', 'courseArea', 'inviteArea', 'referralRewards', 'courseReviews', 'courseBooking',
    'courseSupport', 'coursePlans', 'courseCart', 'courseMercadoPago', 'courseWallets', 'instructorProfiles',
    'lessonTranscript', 'partialExam', 'blog', 'courseWaitlist', 'alumniReviews', 'fileCards', 'landingInstructors',
    'studentDates'
  ]::text[]
$$;

-- ===================================================================== Permisos de las funciones
-- Supabase da execute a todos al crear una función. Aquí se quita y se da uno por uno. Las cinco del alumno y la del
-- instructor, solo con sesión, y cada una comprueba por dentro. Las ayudas no las llama nadie por la API
revoke all on function public.student_dates_today() from public, anon, authenticated, service_role;
revoke all on function public.student_dates_gate() from public, anon, authenticated, service_role;
revoke all on function public.student_dates_enabled() from public, anon, authenticated, service_role;
revoke all on function public.privacy_notice_current() from public, anon, authenticated, service_role;
revoke all on function public.privacy_notice_accepted(uuid) from public, anon, authenticated, service_role;
revoke all on function public.student_dates_shown(uuid[], integer, integer) from public, anon, authenticated, service_role;
revoke all on function public.student_dates_clear_on_erase() from public, anon, authenticated, service_role;
revoke all on function public.admin_panel_flags() from public, anon, authenticated, service_role;
revoke all on function public.my_student_dates() from public, anon, authenticated, service_role;
grant execute on function public.my_student_dates() to authenticated;
revoke all on function public.my_student_dates_consent() from public, anon, authenticated, service_role;
grant execute on function public.my_student_dates_consent() to authenticated;
revoke all on function public.withdraw_student_dates_consent() from public, anon, authenticated, service_role;
grant execute on function public.withdraw_student_dates_consent() to authenticated;
revoke all on function public.save_student_date(uuid, text, uuid, date, text, boolean, boolean)
  from public, anon, authenticated, service_role;
grant execute on function public.save_student_date(uuid, text, uuid, date, text, boolean, boolean) to authenticated;
revoke all on function public.delete_student_date(uuid) from public, anon, authenticated, service_role;
grant execute on function public.delete_student_date(uuid) to authenticated;
revoke all on function public.instr_student_dates(uuid, integer, integer) from public, anon, authenticated, service_role;
grant execute on function public.instr_student_dates(uuid, integer, integer) to authenticated;

-- Comprobación. Debe dar true, false, false, true, false y true
select
  (select bool_and(c.relrowsecurity) from pg_class c
    where c.oid in ('public.student_dates'::regclass, 'public.student_dates_consents'::regclass)) as tabla_con_seguridad_por_fila,
  has_table_privilege('anon', 'public.student_dates', 'select')
    or has_function_privilege('anon', 'public.my_student_dates()', 'execute')
    or has_table_privilege('anon', 'public.student_dates_consents', 'select')
    or has_function_privilege('anon', 'public.my_student_dates_consent()', 'execute')
    or has_function_privilege('anon', 'public.withdraw_student_dates_consent()', 'execute')
    or has_function_privilege('anon', 'public.save_student_date(uuid, text, uuid, date, text, boolean, boolean)', 'execute')
    or has_function_privilege('anon', 'public.delete_student_date(uuid)', 'execute')
    or has_function_privilege('anon', 'public.instr_student_dates(uuid, integer, integer)', 'execute')
    as el_visitante_puede_algo,
  has_table_privilege('authenticated', 'public.student_dates', 'insert')
    or has_table_privilege('authenticated', 'public.student_dates', 'update')
    or has_table_privilege('authenticated', 'public.student_dates', 'delete')
    or has_table_privilege('authenticated', 'public.student_dates_consents', 'select, insert, update, delete') as se_escribe_directo,
  has_function_privilege('authenticated', 'public.save_student_date(uuid, text, uuid, date, text, boolean, boolean)', 'execute')
    and has_function_privilege('authenticated', 'public.withdraw_student_dates_consent()', 'execute')
    and has_function_privilege('authenticated', 'public.instr_student_dates(uuid, integer, integer)', 'execute')
    as con_sesion_funciona,
  has_function_privilege('authenticated', 'public.student_dates_shown(uuid[], integer, integer)', 'execute')
    or has_function_privilege('authenticated', 'public.privacy_notice_accepted(uuid)', 'execute')
    as la_ayuda_esta_abierta,
  'studentDates' = any (public.admin_panel_flags()) as bandera_en_el_panel;
