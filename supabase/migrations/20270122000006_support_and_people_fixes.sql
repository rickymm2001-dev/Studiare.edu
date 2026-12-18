-- Seguimiento sin sesión en vivo, grupos de estudio que el equipo puede corregir y el saldo de comisiones como freno
-- de eliminar una cuenta (auditoría del 18 de diciembre de 2026)
--
-- El problema
--   - public_course_support contestaba has_live en verdadero siempre, así que la ficha vendía «sesión en vivo cada
--     semana» aunque el instructor nunca hubiera guardado el enlace de la sesión
--   - account_delete_blocker no miraba el libro de comisiones. Se podía eliminar la cuenta de un promotor al que
--     todavía se le debe dinero, y con la cuenta se van su correo y su alias, que es con lo que se le paga
--   - El nombre de un grupo de estudio lo escribe el alumno y nadie del equipo podía cambiarlo, sacar a un integrante
--     ni deshacer el grupo. Del lado del equipo solo existían staff_study_groups y staff_set_group_live
--
-- Qué cambia
--   - Tres tipos nuevos en la bitácora del panel (study_group_renamed, study_group_member_removed y
--     study_group_dissolved), sumados al CHECK sin reemplazar la lista. Caen solos en el grupo content de
--     admin_action_group, que ya reconoce todo lo que empieza con study_group_
--   - public_course_support (redefinida, misma firma y mismas columnas que en 20270116000001). has_live es verdadero
--     solo si la materia tiene guardado el enlace de su sesión semanal. Lo demás es igual
--   - my_course_support (misma firma, una columna más al final, has_live). Como cambia lo que devuelve se quita y se
--     vuelve a crear con sus permisos. Para el alumno has_live es verdadero si la materia tiene enlace o si su grupo
--     tiene el suyo. Las demás columnas salen igual que en 20270116000001
--   - account_delete_blocker (redefinida, misma firma, el cuerpo de 20270118000003 más un freno al final).
--     has_commission_balance cuando la suma del libro de comisiones de esa cuenta no es cero, sea a favor (se le debe)
--     o en contra (debe). Cuenta también lo que todavía no está disponible. admin_delete_user (redefinida, misma
--     firma) solo suma el texto de ese freno
--   - support_staff_group_subject, la compuerta de las funciones de grupos. Sesión, dispositivo activo y ser el
--     instructor del curso del grupo o un administrador, la misma puerta de staff_set_group_live
--   - staff_rename_study_group, staff_study_group_members, staff_remove_group_member y staff_dissolve_study_group.
--     Las tres que escriben piden una nota de 3 a 500 letras y dejan su renglón en la bitácora
--
-- Reglas
--   - Sacar a un integrante usa el mismo camino que cuando un alumno sale por su cuenta (leave_study_group). Se borra
--     su renglón de study_group_members y, si el grupo se queda vacío, se archiva. Un grupo nunca se borra
--   - Al sacar a alguien el grupo cambia de código, para que no vuelva a entrar con el que ya tenía. Los que se
--     quedan ven el código nuevo en Mis cursos
--   - Al instructor no le llega el id de la cuenta de ningún alumno. Cada integrante sale con una llave que solo
--     sirve para ese grupo
--   - commission_ledger, credit_ledger y admin_course_actions siguen siendo solo de agregar. Aquí nada los edita ni
--     los borra. Ningún monto está escrito aquí
--   - La bitácora lleva el nombre anterior y el nuevo del grupo y la nota, nunca correos ni nombres de personas
--
-- Lo que hay que saber
--   - Va después de 20270116000001 y de 20270118000003. Si 20270118000003 se vuelve a correr, después va esta,
--     porque aquella regresa account_delete_blocker y admin_delete_user a su versión sin el freno del saldo
--   - La página se puede publicar antes. Sin esta migración has_live sigue llegando verdadero y la ficha se ve como
--     hoy, y las acciones de los grupos avisan que llegan con la próxima actualización del servidor
--
-- Es idempotente. Sin datos y sin drop de tablas. Tiene un drop function if exists, el de my_course_support, que se
-- vuelve a crear enseguida. No edita las migraciones anteriores

-- ===================================================================== Bitácora del admin
-- Se suman los tipos nuevos a los que ya existan en el CHECK, sin reemplazar la lista. Va antes de las funciones que
-- los escriben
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
    from unnest(v_current || array['study_group_renamed', 'study_group_member_removed',
      'study_group_dissolved']) as x;
  alter table public.admin_course_actions drop constraint if exists admin_course_actions_action_check;
  execute format(
    'alter table public.admin_course_actions add constraint admin_course_actions_action_check check (action in (%s))',
    (select string_agg(quote_literal(x), ', ') from unnest(v_all) as x)
  );
end $$;

-- ===================================================================== Lectura pública
-- La de 20270116000001 con has_live de verdad. Sin enlace de sesión guardado la ficha no debe vender la sesión en
-- vivo. Nunca el número ni los enlaces
create or replace function public.public_course_support(p_subject uuid)
returns table (
  active boolean, reply_hours_min integer, reply_hours_max integer, service_hours text,
  live_threshold_pct integer, has_live boolean, group_max integer, instructor_name text,
  instructor_credential text, live_weekday integer, live_time text, live_minutes integer
)
language sql stable security definer set search_path = public, pg_temp as $$
  select true, ss.reply_hours_min::integer, ss.reply_hours_max::integer, ss.service_hours,
    ss.live_threshold_pct::integer, ss.live_url is not null, ss.group_max::integer,
    coalesce(nullif(btrim(i.public_name), ''), 'Tu instructor'), ss.instructor_credential,
    ss.live_weekday::integer, to_char(ss.live_time, 'HH24:MI'), coalesce(ss.live_minutes, 60)::integer
  from public.subject_support ss
  join public.subjects s on s.id = ss.subject_id
  left join public.instructors i on i.user_id = s.instructor_id
  where ss.subject_id = p_subject and ss.active and s.status = 'published'
$$;

-- ===================================================================== El alumno
-- La de 20270116000001 con una columna más al final. has_live dice si hay sesión en vivo que ofrecerle, la de la
-- materia o la de su grupo. No revela ningún enlace. Los enlaces siguen llegando solo con tier group
drop function if exists public.my_course_support();
create function public.my_course_support()
returns table (
  subject_id uuid, subject_slug text, subject_title text, instructor_name text, instructor_credential text,
  coverage_pct integer, live_threshold_pct integer, tier text,
  whatsapp_e164 text, reply_hours_min integer, reply_hours_max integer, service_hours text,
  live_url text, live_weekday integer, live_time text, live_minutes integer, group_max integer,
  group_id uuid, group_name text, group_code text, group_live_url text,
  group_live_weekday integer, group_live_time text, group_live_minutes integer,
  group_members text[], group_is_mine boolean, has_live boolean
)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
declare
  v_user uuid := public.support_session_gate();
begin
  return query
    with mine as (
      select s.id as sid, s.slug, s.title, s.position, ss.*,
        coalesce(nullif(btrim(i.public_name), ''), 'Tu instructor') as iname,
        public.support_coverage_pct(v_user, s.id) as pct
      from public.subject_support ss
      join public.subjects s on s.id = ss.subject_id
      left join public.instructors i on i.user_id = s.instructor_id
      where ss.active and s.status <> 'draft'
    )
    select m.sid, m.slug, m.title, m.iname, m.instructor_credential, m.pct, m.live_threshold_pct::integer,
      case when m.pct >= m.live_threshold_pct then 'group' else 'whatsapp' end,
      m.whatsapp_e164, m.reply_hours_min::integer, m.reply_hours_max::integer, m.service_hours,
      case when m.pct >= m.live_threshold_pct then m.live_url end,
      m.live_weekday::integer, to_char(m.live_time, 'HH24:MI'), coalesce(m.live_minutes, 60)::integer,
      m.group_max::integer,
      g.id, g.name,
      g.join_code,
      case when m.pct >= m.live_threshold_pct then coalesce(g.live_url, m.live_url) end,
      case when g.live_weekday is not null then g.live_weekday else m.live_weekday end::integer,
      to_char(case when g.live_weekday is not null then g.live_time else m.live_time end, 'HH24:MI'),
      coalesce(g.live_minutes, m.live_minutes, 60)::integer,
      case when g.id is null then null else (
        select array_agg(public.support_display_alias(x.user_id) order by x.joined_at, x.user_id)
        from public.study_group_members x where x.group_id = g.id) end,
      coalesce(g.created_by = v_user, false),
      (m.live_url is not null or g.live_url is not null)
    from mine m
    left join public.study_group_members me on me.subject_id = m.sid and me.user_id = v_user
    left join public.study_groups g on g.id = me.group_id and g.archived_at is null
    where m.pct > 0
    order by m.position, m.title, m.sid;
end;
$$;

-- ===================================================================== Eliminar una cuenta
-- El cuerpo de 20270118000003 más un freno al final
--   has_commission_balance  la suma de su libro de comisiones no es cero. Se le debe dinero, lo tiene por liberarse o
--                           quedó debiendo. Con la cuenta se van su correo y su alias, que es como se le encuentra para
--                           pagarle. Se libera cuando el saldo queda en cero, casi siempre al registrar su pago en
--                           Comisiones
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
  if coalesce((select sum(l.amount_mxn) from public.commission_ledger l where l.promoter_id = p_user), 0) <> 0 then
    return 'has_commission_balance';
  end if;
  return null;
end;
$$;

-- La de 20270118000003 con el texto del freno nuevo. Lo demás es igual, con el candado de la cuenta antes de revisar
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
        when 'has_commission_balance' then 'Esta cuenta tiene saldo de comisiones por pagar. Primero se salda'
        else 'Esa cuenta tiene una suscripción activa. Primero se cancela'
      end
      using errcode = '22023', hint = v_blocker;
  end if;
  select coalesce((select r.role::text from public.user_roles r where r.user_id = p_user), 'student') into v_role;
  perform public.account_erase_core(p_user);
  perform public.log_course_action('user_deleted', p_user, p_user::text, jsonb_build_object('role', v_role));
end;
$$;

-- ===================================================================== Grupos de estudio, del lado del equipo
-- La compuerta de las funciones de abajo. Devuelve la materia del grupo. Sin sesión 28000. Quien no es el instructor
-- de ese curso ni un administrador recibe 42501, exista o no el grupo, para que nadie los enumere. Al equipo, un grupo
-- que no existe o que ya está archivado le contesta 22023 con hint not_found. Interna
create or replace function public.support_staff_group_subject(p_group uuid) returns uuid
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_user uuid := public.support_session_gate();
  v_subject uuid;
  v_archived timestamptz;
begin
  select g.subject_id, g.archived_at into v_subject, v_archived from public.study_groups g where g.id = p_group;
  if v_subject is null then
    if not (public.is_admin() or exists (select 1 from public.subjects s where s.instructor_id = v_user)) then
      raise exception 'Solo el instructor de la materia o un administrador cambia sus grupos' using errcode = '42501';
    end if;
    raise exception 'El grupo no existe' using errcode = '22023', hint = 'not_found';
  end if;
  perform public.support_staff_gate(v_subject);
  if v_archived is not null then
    raise exception 'El grupo ya no existe' using errcode = '22023', hint = 'not_found';
  end if;
  return v_subject;
end;
$$;

-- La nota de una acción sobre un grupo, limpia. De 3 a 500 letras o error con hint invalid_note. Interna
create or replace function public.support_staff_note(p_note text) returns text
language plpgsql immutable set search_path = public, pg_temp as $$
declare
  v text := btrim(coalesce(p_note, ''));
begin
  if char_length(v) < 3 or char_length(v) > 500 then
    raise exception 'Escribe por qué, de 3 a 500 letras' using errcode = '22023', hint = 'invalid_note';
  end if;
  return v;
end;
$$;

-- Cambia el nombre de un grupo. Devuelve si cambió. El mismo nombre no cambia nada ni deja renglón. Hints not_found,
-- invalid_name, invalid_note
create or replace function public.staff_rename_study_group(p_group uuid, p_name text, p_note text) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_subject uuid := public.support_staff_group_subject(p_group);
  v_name text := btrim(coalesce(p_name, ''));
  v_note text;
  v_old text;
begin
  if char_length(v_name) < 3 or char_length(v_name) > 40 then
    raise exception 'El nombre del grupo lleva de 3 a 40 letras' using errcode = '22023', hint = 'invalid_name';
  end if;
  v_note := public.support_staff_note(p_note);
  select g.name into v_old from public.study_groups g where g.id = p_group and g.archived_at is null for update;
  if not found then
    raise exception 'El grupo ya no existe' using errcode = '22023', hint = 'not_found';
  end if;
  if v_old = v_name then
    return false;
  end if;
  update public.study_groups set name = v_name where id = p_group;
  perform public.log_course_action('study_group_renamed', null, p_group::text,
    jsonb_build_object('subject', v_subject, 'from', v_old, 'to', v_name, 'note', v_note));
  return true;
end;
$$;

-- Los integrantes de un grupo, en el orden en que entraron, que es el mismo de staff_study_groups. member_key es una
-- llave que solo sirve para sacar a ese integrante de ese grupo. No es el id de su cuenta ni se puede regresar a él
create or replace function public.staff_study_group_members(p_group uuid)
returns table (member_key text, alias text, joined_at timestamptz, is_creator boolean)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
begin
  perform public.support_staff_group_subject(p_group);
  return query
    select md5(x.group_id::text || ':' || x.user_id::text), public.support_display_alias(x.user_id), x.joined_at,
      coalesce(g.created_by = x.user_id, false)
    from public.study_group_members x
    join public.study_groups g on g.id = x.group_id
    where x.group_id = p_group
    order by x.joined_at, x.user_id;
end;
$$;

-- Saca a un integrante. Es lo mismo que pasa cuando el alumno sale por su cuenta (leave_study_group). Se quita su
-- renglón y, si el grupo se queda vacío, se archiva. Si queda gente, el grupo cambia de código para que quien salió no
-- vuelva a entrar con el anterior. Devuelve si sacó a alguien. Una llave que no es de nadie del grupo da falso y no
-- deja renglón. Hints not_found, invalid_note
create or replace function public.staff_remove_group_member(p_group uuid, p_member_key text, p_note text)
returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_subject uuid := public.support_staff_group_subject(p_group);
  v_note text := public.support_staff_note(p_note);
  v_user uuid;
  v_archived boolean;
begin
  perform 1 from public.study_groups g where g.id = p_group and g.archived_at is null for update;
  if not found then
    raise exception 'El grupo ya no existe' using errcode = '22023', hint = 'not_found';
  end if;
  delete from public.study_group_members me
    where me.group_id = p_group and md5(me.group_id::text || ':' || me.user_id::text) = p_member_key
    returning me.user_id into v_user;
  if v_user is null then
    return false;
  end if;
  update public.study_groups g set archived_at = now()
    where g.id = p_group and g.archived_at is null
      and not exists (select 1 from public.study_group_members x where x.group_id = p_group);
  v_archived := found;
  if not v_archived then
    update public.study_groups set join_code = public.support_new_join_code() where id = p_group;
  end if;
  perform public.log_course_action('study_group_member_removed', v_user, p_group::text,
    jsonb_build_object('subject', v_subject, 'archived', v_archived, 'note', v_note));
  return true;
end;
$$;

-- Deshace un grupo. Salen todos sus integrantes y el grupo se archiva, no se borra. Cada quien puede armar otro o
-- entrar a otro. Devuelve cuántos integrantes tenía. Hints not_found, invalid_note
create or replace function public.staff_dissolve_study_group(p_group uuid, p_note text) returns integer
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_subject uuid := public.support_staff_group_subject(p_group);
  v_note text := public.support_staff_note(p_note);
  v_members integer;
begin
  perform 1 from public.study_groups g where g.id = p_group and g.archived_at is null for update;
  if not found then
    raise exception 'El grupo ya no existe' using errcode = '22023', hint = 'not_found';
  end if;
  delete from public.study_group_members me where me.group_id = p_group;
  get diagnostics v_members = row_count;
  update public.study_groups set archived_at = now() where id = p_group;
  perform public.log_course_action('study_group_dissolved', null, p_group::text,
    jsonb_build_object('subject', v_subject, 'members', v_members, 'note', v_note));
  return v_members;
end;
$$;

-- ===================================================================== Permisos de las funciones
-- Las ayudas no las ejecuta nadie por la API. Las redefinidas conservan sus permisos y aquí se repiten para que queden
-- escritos. my_course_support se volvió a crear, así que los suyos se ponen de nuevo
revoke all on function public.support_staff_group_subject(uuid) from public, anon, authenticated, service_role;
revoke all on function public.support_staff_note(text) from public, anon, authenticated, service_role;
revoke all on function public.account_delete_blocker(uuid) from public, anon, authenticated, service_role;

revoke all on function public.public_course_support(uuid) from public, anon, authenticated, service_role;
grant execute on function public.public_course_support(uuid) to anon, authenticated;
revoke all on function public.my_course_support() from public, anon, authenticated, service_role;
grant execute on function public.my_course_support() to authenticated;

revoke all on function public.admin_delete_user(uuid) from public, anon, authenticated, service_role;
grant execute on function public.admin_delete_user(uuid) to authenticated;

revoke all on function public.staff_rename_study_group(uuid, text, text) from public, anon, authenticated, service_role;
grant execute on function public.staff_rename_study_group(uuid, text, text) to authenticated;
revoke all on function public.staff_study_group_members(uuid) from public, anon, authenticated, service_role;
grant execute on function public.staff_study_group_members(uuid) to authenticated;
revoke all on function public.staff_remove_group_member(uuid, text, text) from public, anon, authenticated, service_role;
grant execute on function public.staff_remove_group_member(uuid, text, text) to authenticated;
revoke all on function public.staff_dissolve_study_group(uuid, text) from public, anon, authenticated, service_role;
grant execute on function public.staff_dissolve_study_group(uuid, text) to authenticated;
