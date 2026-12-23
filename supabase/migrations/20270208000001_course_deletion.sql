-- Eliminar un curso (pub/eliminar-cursos). El instructor lo pide con un motivo, el administrador lo autoriza o lo elimina
-- por su cuenta, y al instructor se le avisa. Eliminar es un retiro que se puede deshacer. No borra ningún renglón
--
-- Qué es un curso
--   Es un renglón de subjects. Sus unidades son blocks y sus clases son lessons. Lo que se vende son products, uno por curso,
--   por unidad o por clase
--
-- Regla para lo que lleva dentro
--   - Se elimina el curso completo. Con eso dejan de venderse el curso, sus unidades y sus clases, porque cada una pide que
--     su curso esté publicado (course_cart_lines, open_course_order, las políticas del catálogo y las listas de espera)
--   - Las unidades, las clases, los productos y los precios no se tocan. Al restaurar, todo regresa como estaba
--   - Una sola unidad o clase se sigue escondiendo o quitando con las herramientas de siempre
--
-- Cómo funciona
--   - Un curso publicado pasa a hidden, el estado que ya existía. Sale del catálogo, de la búsqueda y de la venta, y quien
--     tiene acceso vigente lo conserva hasta que venza, porque has_access y my_access aceptan published y hidden
--   - Uno en borrador, por aprobar o escondido no cambia de estado. No pasa a hidden porque eso lo daría por aprobado
--   - course_removals guarda cada retiro con el estado que tenía. Uno sin restored_at está vigente
--   - Mientras el retiro está vigente nadie cambia el estado del curso ni lo borra (disparador subjects_removed_lock). Editar
--     su contenido sí se puede, porque hay alumnos que lo siguen viendo
--
-- Lo que agrega
--   - Tablas course_deletion_requests (las solicitudes), course_removals (los retiros) y course_deletion_log (la bitácora, que
--     solo se agrega). Se leen con sesión según sus políticas y solo las escriben las funciones de abajo
--   - Instructor. instr_request_course_deletion, instr_cancel_course_deletion, instr_course_deletions e
--     instr_dismiss_course_deletion_notice. Cada una revisa el rol, el dispositivo y que el curso o el aviso sea suyo
--   - Administrador. admin_course_deletion_impact, admin_course_deletions, admin_resolve_course_deletion,
--     admin_remove_course y admin_restore_course
--   - Alumno. my_removed_courses, los cursos eliminados de los que todavía tiene acceso, para decir que ya no se venden
--   - El tipo de correo course_deletion_notice, para el instructor. Nace en pausa. Lo prende Ricardo quitando la pausa
-- Lo que cambia
--   - open_course_checkout, igual a la de 20270204000001 con una revisión más. Una compra en espera con un curso eliminado
--     contesta unavailable en vez de devolverse para seguir pagándola
--   - admin_pending_counts deja de contar los cursos eliminados
--
-- Requisitos. Lo primero que corre es una revisión de lo que usa. Si a la base le falta algo, falla con su nombre y no
-- instala nada. La bandera courseDeletion no está en admin_panel_flags, así que el panel no la puede prender
--
-- Lo que no hace
--   - No toca órdenes, accesos, commission_ledger, credit_ledger, intentos de cuestionario ni devuelve dinero
--   - No cancela en la pasarela lo que ya se abrió. Una ficha o un formulario de pago abierto antes de eliminar el curso
--     todavía se puede pagar, y entonces el alumno recibe su acceso como siempre. El panel dice cuántas hay
--
-- Fallas. 22023 con el hint reason_required, reason_too_long, already_requested, course_removed, not_removed, not_pending o
-- invalid. Lo ajeno y lo que no existe contestan igual, 42501 con el hint not_found
--
-- Es idempotente y no borra datos. Va después de 20270204000002_credits_wait_for_refunds.sql. Para deshacerla basta apagar la bandera
-- courseDeletion y restaurar antes los cursos eliminados. Si se quitan las tablas, primero hay que quitar el disparador
-- subjects_removed_lock y volver a correr open_course_checkout y admin_pending_counts de sus migraciones anteriores

-- ===================================================================== Requisitos
-- open_course_checkout y admin_pending_counts se redefinen aquí completas. Sobre una base atrasada dejarían el cobro llamando a
-- funciones que no existen, y plpgsql no avisa hasta que un alumno paga. Por eso se revisa antes de crear nada
do $requisitos$
declare
  v_missing text[];
  v_checkout text;
begin
  select array_agg(x.name order by x.name) into v_missing from (
    -- Funciones, con sus argumentos
    select 'public.' || f as name from unnest(array[
      'is_admin()', 'is_active_device()', 'course_admin_gate()', 'instr_gate()', 'instr_deny()', 'instr_fail(text, text)',
      'email_delivery_on(text)', 'enqueue_email(uuid, text, text, text, jsonb, timestamptz)', 'admin_pending_counts()',
      'billing_flag(text)', 'course_cart_settings()', 'course_cart_lines(uuid, uuid[], text, uuid)',
      'course_cart_close(uuid, text)', 'close_pending_order(uuid, text)', 'course_products_overlap(uuid, uuid)',
      'coupon_guess_blocked(uuid)', 'coupon_pending_uses(uuid, uuid, uuid)', 'coupon_student_answer(uuid, jsonb)',
      'credit_apply_to_lines(uuid, jsonb, uuid, numeric)', 'credit_reserve_for_checkout(uuid)',
      'course_checkout_json(uuid, boolean)', 'open_course_checkout(uuid, uuid[], text, text, bigint, boolean)',
      'settle_course_checkout(uuid, timestamptz, text, bigint, text, text, jsonb)',
      -- Las que nacieron en 20270201000001, 20270204000001 y 20270204000002. Dicen que esas migraciones ya corrieron
      'order_incident_alert_attend(bigint, uuid)', 'close_stale_instant_checkouts()',
      'credit_split(bigint[], bigint, numeric, bigint, bigint)', 'credit_opens_at(timestamptz, timestamptz, jsonb)'
    ]) as f
    where to_regprocedure('public.' || f) is null
    union all
    -- Tablas con las columnas que se leen o se escriben. Sin la tabla faltan todas
    select 'public.' || t.name || '.' || c
    from (values
      ('subjects', array['id', 'title', 'instructor_id', 'status']),
      ('blocks', array['id', 'subject_id', 'status']),
      ('lessons', array['id', 'block_id', 'status']),
      ('products', array['id', 'subject_id', 'block_id', 'lesson_id']),
      ('profiles', array['id', 'alias']),
      ('access_grants', array['user_id', 'scope', 'subject_id', 'block_id', 'lesson_id', 'order_id', 'source',
        'starts_at', 'ends_at', 'revoked_at']),
      ('orders', array['id', 'user_id', 'product_id', 'price_id', 'list_price_mxn', 'credits_applied_mxn',
        'discount_mxn', 'charged_mxn', 'method', 'status', 'provider', 'checkout_id', 'checkout_session_id',
        'coupon_id', 'created_at']),
      ('course_checkouts', array['id', 'user_id', 'method', 'provider', 'status', 'coupon_id', 'list_total_mxn',
        'discount_total_mxn', 'credits_total_mxn', 'charged_total_mxn', 'checkout_session_id', 'created_at', 'paid_at']),
      ('coupons', array['id', 'code', 'max_per_user']),
      ('coupon_redemptions', array['coupon_id', 'user_id']),
      ('email_kinds', array['kind', 'description']),
      ('platform_settings', array['key', 'value'])
    ) as t (name, cols), unnest(t.cols) as c
    where not exists (
      select 1 from pg_attribute a
      where a.attrelid = to_regclass('public.' || t.name) and a.attname = c and a.attnum > 0 and not a.attisdropped)
  ) x;
  if v_missing is not null then
    raise exception 'No se instaló eliminar cursos. A esta base le falta %', array_to_string(v_missing, ', ')
      using hint = 'Aplica primero las migraciones anteriores, hasta 20270204000002_credits_wait_for_refunds.sql';
  end if;
  -- 20270201000001 y 20270204000001 cambiaron open_course_checkout sin cambiar sus argumentos. Se reconocen por lo que
  -- agregaron, can_replace y la compra en 0 que se devuelve otra vez
  select p.prosrc into v_checkout from pg_proc p
    where p.oid = to_regprocedure('public.open_course_checkout(uuid, uuid[], text, text, bigint, boolean)');
  if strpos(v_checkout, '''can_replace''') = 0 or strpos(v_checkout, 'course_checkout_json(v_free') = 0 then
    raise exception 'No se instaló eliminar cursos. open_course_checkout es de una versión anterior a 20270204000001'
      using hint = 'Aplica primero 20270201000001, 20270204000001 y 20270204000002, en ese orden';
  end if;
end
$requisitos$;

-- ===================================================================== Tablas
create table if not exists public.course_deletion_requests (
  id uuid primary key default gen_random_uuid(),
  -- Sin llave foránea a propósito, para que la solicitud sobreviva a un borrador que se borre
  subject_id uuid not null,
  subject_title text not null check (char_length(subject_title) <= 120),
  requested_by uuid not null,
  reason text not null check (char_length(btrim(reason)) between 3 and 500),
  status text not null default 'pending' check (status in ('pending', 'canceled', 'approved', 'rejected')),
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  decided_by uuid,
  decision_note text check (char_length(decision_note) <= 500),
  constraint course_deletion_requests_decided check ((status = 'pending') = (decided_at is null))
);
create unique index if not exists course_deletion_requests_one_pending
  on public.course_deletion_requests (subject_id) where status = 'pending';
create index if not exists course_deletion_requests_author
  on public.course_deletion_requests (requested_by, created_at desc);

create table if not exists public.course_removals (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid not null,
  subject_title text not null check (char_length(subject_title) <= 120),
  -- El estado que tenía el curso. A ese regresa al restaurarlo
  status_before text not null check (status_before in ('draft', 'pending', 'published', 'hidden')),
  reason text not null check (char_length(btrim(reason)) between 3 and 500),
  request_id uuid references public.course_deletion_requests (id),
  removed_by uuid not null,
  removed_at timestamptz not null default now(),
  restored_by uuid,
  restored_at timestamptz,
  constraint course_removals_restored check ((restored_at is null) = (restored_by is null))
);
create unique index if not exists course_removals_one_active
  on public.course_removals (subject_id) where restored_at is null;
create index if not exists course_removals_request on public.course_removals (request_id) where request_id is not null;

create table if not exists public.course_deletion_log (
  id bigint generated always as identity primary key,
  actor_id uuid not null,
  action text not null check (action in (
    'requested', 'canceled', 'approved', 'rejected', 'removed', 'restored', 'notice_seen'
  )),
  subject_id uuid not null,
  subject_title text not null check (char_length(subject_title) <= 120),
  -- A quién se le avisa. En lo que cambia el curso, su instructor en ese momento. En un rechazo, quien lo pidió
  instructor_id uuid,
  request_id uuid,
  -- El motivo de quien lo pide o lo elimina, o la nota de quien decide
  note text check (char_length(note) <= 500),
  -- En notice_seen, el renglón que el instructor ya leyó
  notice_id bigint,
  created_at timestamptz not null default now(),
  constraint course_deletion_log_notice check ((action = 'notice_seen') = (notice_id is not null))
);
create index if not exists course_deletion_log_instructor
  on public.course_deletion_log (instructor_id, created_at desc) where instructor_id is not null;
create unique index if not exists course_deletion_log_seen_once
  on public.course_deletion_log (notice_id) where notice_id is not null;

create or replace function public.course_deletion_log_append_only() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  raise exception 'La bitácora de cursos eliminados solo se agrega' using errcode = '42501';
end;
$$;
drop trigger if exists course_deletion_log_append_only on public.course_deletion_log;
create trigger course_deletion_log_append_only before update or delete on public.course_deletion_log
  for each row execute function public.course_deletion_log_append_only();
drop trigger if exists course_deletion_log_no_truncate on public.course_deletion_log;
create trigger course_deletion_log_no_truncate before truncate on public.course_deletion_log
  for each statement execute function public.course_deletion_log_append_only();

-- Permisos de las tablas. Con sesión solo las lee un administrador. El instructor ve lo suyo con instr_course_deletions, que
-- no trae decided_by, porque quién del equipo decidió no es asunto suyo. Nadie las escribe por la API, tampoco la llave de
-- servicio. Todo pasa por las funciones
alter table public.course_deletion_requests enable row level security;
alter table public.course_removals enable row level security;
alter table public.course_deletion_log enable row level security;
revoke all on public.course_deletion_requests, public.course_removals, public.course_deletion_log
  from public, anon, authenticated, service_role;
revoke all on sequence public.course_deletion_log_id_seq from public, anon, authenticated, service_role;
grant select on public.course_deletion_requests, public.course_removals, public.course_deletion_log to authenticated;

drop policy if exists course_deletion_requests_select on public.course_deletion_requests;
create policy course_deletion_requests_select on public.course_deletion_requests for select to authenticated
  using ((select public.is_active_device()) and (select public.is_admin()));
drop policy if exists course_removals_select on public.course_removals;
create policy course_removals_select on public.course_removals for select to authenticated
  using ((select public.is_active_device()) and (select public.is_admin()));
drop policy if exists course_deletion_log_select on public.course_deletion_log;
create policy course_deletion_log_select on public.course_deletion_log for select to authenticated
  using ((select public.is_active_device()) and (select public.is_admin()));

-- ===================================================================== Ayudas internas. Nadie las llama por la API
create or replace function public.course_is_removed(p_subject uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.course_removals r where r.subject_id = p_subject and r.restored_at is null)
$$;

-- El curso de un producto, sea del curso, de una unidad o de una clase. null en un plan
create or replace function public.course_of_product(p_product uuid) returns uuid
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(p.subject_id, b.subject_id)
  from public.products p
  left join public.lessons l on l.id = p.lesson_id
  left join public.blocks b on b.id = coalesce(p.block_id, l.block_id)
  where p.id = p_product
$$;

create or replace function public.course_deletion_reason(p_text text, p_required boolean) returns text
language plpgsql stable set search_path = public, pg_temp as $$
declare
  v text := nullif(btrim(coalesce(p_text, '')), '');
begin
  if p_required and (v is null or char_length(v) < 3) then
    raise exception 'Escribe el motivo' using errcode = '22023', hint = 'reason_required';
  end if;
  if char_length(v) > 500 then
    raise exception 'El motivo es muy largo' using errcode = '22023', hint = 'reason_too_long';
  end if;
  return v;
end;
$$;

-- Un renglón de la bitácora. En lo que decide el equipo, además encola el correo al instructor si su tipo está prendido. Si el
-- correo falla, la decisión se queda
create or replace function public.course_deletion_note(
  p_action text, p_subject uuid, p_title text, p_instructor uuid, p_request uuid, p_note text
) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_id bigint;
begin
  insert into public.course_deletion_log (actor_id, action, subject_id, subject_title, instructor_id, request_id, note)
    values (auth.uid(), p_action, p_subject, p_title, p_instructor, p_request, p_note)
    returning id into v_id;
  if p_action not in ('approved', 'rejected', 'removed', 'restored')
     or p_instructor is null or p_instructor = auth.uid() then
    return;
  end if;
  begin
    if public.email_delivery_on('course_deletion_notice') then
      perform public.enqueue_email(p_instructor, null, 'course_deletion_notice', 'course_deletion_notice:' || v_id::text,
        jsonb_build_object('outcome', p_action, 'title', p_title, 'note', p_note));
    end if;
  exception when others then
    raise warning 'course_deletion_note: el correo no se encoló (%)', sqlstate;
  end;
end;
$$;

-- El retiro. Quien la llama ya tiene bloqueado el renglón del curso y ya revisó quién es
create or replace function public.course_remove_core(p_subject uuid, p_reason text, p_request uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v public.subjects%rowtype;
begin
  select * into v from public.subjects where id = p_subject;
  if not found then
    perform public.instr_deny();
  end if;
  if public.course_is_removed(p_subject) then
    perform public.instr_fail('El curso ya está eliminado', 'course_removed');
  end if;
  -- Primero el estado y luego el retiro, porque con el retiro puesto el estado ya no se mueve
  if v.status = 'published' then
    update public.subjects set status = 'hidden' where id = p_subject;
  end if;
  insert into public.course_removals (subject_id, subject_title, status_before, reason, request_id, removed_by)
    values (p_subject, v.title, v.status, p_reason, p_request, auth.uid());
end;
$$;

-- La solicitud en espera de quien ya no da el curso no vale. Se rechaza sola con su motivo y se le avisa a quien la envió.
-- Contesta si había una así. Quien la llama ya tiene bloqueado el renglón del curso
create or replace function public.course_deletion_close_stale(p_subject uuid, p_owner uuid) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  q public.course_deletion_requests%rowtype;
  v_note constant text := 'Se cerró sola porque quien la envió ya no da este curso.';
begin
  select * into q from public.course_deletion_requests
    where subject_id = p_subject and status = 'pending' and requested_by is distinct from p_owner for update;
  if not found then
    return false;
  end if;
  update public.course_deletion_requests
    set status = 'rejected', decided_at = now(), decided_by = auth.uid(), decision_note = v_note where id = q.id;
  perform public.course_deletion_note('rejected', q.subject_id, q.subject_title, q.requested_by, q.id, v_note);
  return true;
end;
$$;

-- A cuántos toca. Personas con acceso vigente a algo del curso, las que además lo ven porque tienen acceso a todos los cursos
-- (sin repetir a las primeras), compras pagadas y compras en espera de pago
create or replace function public.course_deletion_counts(p_subject uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  with course_blocks as (
    select b.id from public.blocks b where b.subject_id = p_subject
  ), course_lessons as (
    select l.id from public.lessons l where l.block_id in (select id from course_blocks)
  ), live as (
    select g.user_id, bool_or(g.scope <> 'all_courses') as direct
    from public.access_grants g
    where g.revoked_at is null and g.starts_at <= now() and g.ends_at > now()
      and (g.scope = 'all_courses' or g.subject_id = p_subject or g.block_id in (select id from course_blocks)
        or g.lesson_id in (select id from course_lessons))
    group by g.user_id
  ), course_products as (
    select p.id from public.products p
    where p.subject_id = p_subject or p.block_id in (select id from course_blocks)
      or p.lesson_id in (select id from course_lessons)
  )
  select jsonb_build_object(
    'active_students', (select count(*) from live where direct),
    'all_courses_students', (select count(*) from live where not direct),
    'purchases', (
      select count(*) from public.orders o
      where o.status = 'paid' and o.product_id in (select id from course_products)),
    'open_orders', (
      select count(*) from public.orders o
      where o.status = 'pending' and o.product_id in (select id from course_products))
  )
$$;

-- Mientras un curso está eliminado su estado no cambia y no se borra. Vale para la página, para la API y para el servidor
create or replace function public.subjects_removed_lock() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if (tg_op = 'DELETE' or new.status is distinct from old.status) and public.course_is_removed(old.id) then
    raise exception 'El curso está eliminado. Primero lo restaura un administrador'
      using errcode = '22023', hint = 'course_removed';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;
-- Crear el disparador bloquea subjects un momento. Si otra operación la tiene ocupada, falla a los 3 segundos en vez de dejar
-- en fila a toda la página. Va dentro de un bloque para que el límite valga aunque el archivo se corra sin transacción
do $$
begin
  set local lock_timeout = '3s';
  drop trigger if exists subjects_removed_lock on public.subjects;
  create trigger subjects_removed_lock before update of status or delete on public.subjects
    for each row execute function public.subjects_removed_lock();
end $$;

-- ===================================================================== El instructor
create or replace function public.instr_request_course_deletion(p_subject uuid, p_reason text) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v public.subjects%rowtype;
  v_reason text;
  v_id uuid;
begin
  perform public.instr_gate();
  -- Solo su dueño. El administrador que no lo es lo elimina directo
  select * into v from public.subjects where id = p_subject and instructor_id = auth.uid() for update;
  if not found then
    perform public.instr_deny();
  end if;
  v_reason := public.course_deletion_reason(p_reason, true);
  if public.course_is_removed(p_subject) then
    perform public.instr_fail('El curso ya está eliminado', 'course_removed');
  end if;
  if exists (select 1 from public.course_deletion_requests q where q.subject_id = p_subject and q.status = 'pending') then
    perform public.instr_fail('Ya hay una solicitud pendiente de este curso', 'already_requested');
  end if;
  insert into public.course_deletion_requests (subject_id, subject_title, requested_by, reason)
    values (p_subject, v.title, auth.uid(), v_reason)
    returning id into v_id;
  perform public.course_deletion_note('requested', p_subject, v.title, auth.uid(), v_id, v_reason);
  return v_id;
end;
$$;

create or replace function public.instr_cancel_course_deletion(p_request uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  q public.course_deletion_requests%rowtype;
begin
  perform public.instr_gate();
  select * into q from public.course_deletion_requests where id = p_request and requested_by = auth.uid() for update;
  if not found then
    perform public.instr_deny();
  end if;
  if q.status <> 'pending' then
    perform public.instr_fail('La solicitud ya no está pendiente', 'not_pending');
  end if;
  update public.course_deletion_requests
    set status = 'canceled', decided_at = now(), decided_by = auth.uid() where id = q.id;
  perform public.course_deletion_note('canceled', q.subject_id, q.subject_title, auth.uid(), q.id, null);
end;
$$;

-- Lo del instructor en una sola lectura. pending son sus solicitudes en espera, removed los cursos suyos eliminados y notices
-- lo que el equipo decidió y todavía no marca como leído. No dice quién del equipo lo decidió
create or replace function public.instr_course_deletions() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform public.instr_gate();
  return jsonb_build_object(
    'pending', coalesce((
      select jsonb_agg(jsonb_build_object('id', q.id, 'subject_id', q.subject_id, 'reason', q.reason,
        'created_at', q.created_at) order by q.created_at desc)
      from public.course_deletion_requests q
      where q.requested_by = auth.uid() and q.status = 'pending'), '[]'::jsonb),
    'removed', coalesce((
      select jsonb_agg(jsonb_build_object('subject_id', r.subject_id, 'removed_at', r.removed_at)
        order by r.removed_at desc)
      from public.course_removals r join public.subjects s on s.id = r.subject_id
      where s.instructor_id = auth.uid() and r.restored_at is null), '[]'::jsonb),
    'notices', coalesce((
      select jsonb_agg(jsonb_build_object('id', n.id, 'outcome', n.action, 'subject_id', n.subject_id,
        'title', n.subject_title, 'note', n.note, 'created_at', n.created_at) order by n.id desc)
      from (
        select g.* from public.course_deletion_log g
        where g.instructor_id = auth.uid() and g.actor_id <> auth.uid()
          and g.action in ('approved', 'rejected', 'removed', 'restored')
          and not exists (select 1 from public.course_deletion_log d where d.notice_id = g.id)
        order by g.id desc limit 20) n), '[]'::jsonb)
  );
end;
$$;

-- Marcar un aviso como leído. No edita el aviso, agrega un renglón. Repetirlo no hace nada
create or replace function public.instr_dismiss_course_deletion_notice(p_notice bigint) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  g public.course_deletion_log%rowtype;
begin
  perform public.instr_gate();
  select * into g from public.course_deletion_log
    where id = p_notice and instructor_id = auth.uid() and action in ('approved', 'rejected', 'removed', 'restored');
  if not found then
    perform public.instr_deny();
  end if;
  insert into public.course_deletion_log (actor_id, action, subject_id, subject_title, instructor_id, request_id, notice_id)
    values (auth.uid(), 'notice_seen', g.subject_id, g.subject_title, auth.uid(), g.request_id, g.id)
    on conflict (notice_id) where notice_id is not null do nothing;
end;
$$;

-- ===================================================================== El administrador
create or replace function public.admin_course_deletion_impact(p_subject uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v public.subjects%rowtype;
begin
  perform public.course_admin_gate();
  select * into v from public.subjects where id = p_subject;
  if not found then
    perform public.instr_deny();
  end if;
  return jsonb_build_object('subject_id', v.id, 'title', v.title, 'status', v.status,
      'removed', public.course_is_removed(v.id),
      'has_request', exists (select 1 from public.course_deletion_requests q
        where q.subject_id = v.id and q.status = 'pending'))
    || public.course_deletion_counts(v.id);
end;
$$;

-- Las solicitudes en espera, de la más vieja a la más nueva, y los cursos eliminados, del más nuevo al más viejo
create or replace function public.admin_course_deletions() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform public.course_admin_gate();
  return jsonb_build_object(
    'pending', coalesce((
      select jsonb_agg(jsonb_build_object('id', q.id, 'subject_id', q.subject_id,
        'title', coalesce(s.title, q.subject_title), 'requested_by', p.alias, 'reason', q.reason,
        'created_at', q.created_at) || public.course_deletion_counts(q.subject_id) order by q.created_at, q.id)
      from (select * from public.course_deletion_requests where status = 'pending' order by created_at, id limit 100) q
      left join public.subjects s on s.id = q.subject_id
      left join public.profiles p on p.id = q.requested_by), '[]'::jsonb),
    'removed', coalesce((
      select jsonb_agg(jsonb_build_object('subject_id', r.subject_id, 'title', coalesce(s.title, r.subject_title),
        'instructor', pi.alias, 'reason', r.reason, 'removed_by', pr.alias, 'removed_at', r.removed_at,
        'status_before', r.status_before, 'requested', r.request_id is not null) order by r.removed_at desc, r.id)
      from (select * from public.course_removals where restored_at is null order by removed_at desc, id limit 200) r
      left join public.subjects s on s.id = r.subject_id
      left join public.profiles pi on pi.id = s.instructor_id
      left join public.profiles pr on pr.id = r.removed_by), '[]'::jsonb)
  );
end;
$$;

-- Autoriza (approve) o rechaza (reject). Rechazar pide una nota. Autorizar elimina el curso con el motivo de la solicitud, y
-- solo si quien la envió todavía lo da. Contesta approved, rejected o stale. Con stale el curso sigue igual y la solicitud
-- queda rechazada. No es una falla, porque una falla desharía ese cierre
create or replace function public.admin_resolve_course_deletion(p_request uuid, p_decision text, p_note text default null)
returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  q public.course_deletion_requests%rowtype;
  v_owner uuid;
  v_subject uuid;
  v_note text;
begin
  perform public.course_admin_gate();
  if p_decision is null or p_decision not in ('approve', 'reject') then
    perform public.instr_fail('La decisión no es válida', 'invalid');
  end if;
  v_note := public.course_deletion_reason(p_note, p_decision = 'reject');
  select subject_id into v_subject from public.course_deletion_requests where id = p_request;
  if v_subject is null then
    perform public.instr_deny();
  end if;
  -- Siempre el curso antes que la solicitud, igual que las demás, para que dos a la vez no se traben
  select instructor_id into v_owner from public.subjects where id = v_subject for update;
  select * into q from public.course_deletion_requests where id = p_request for update;
  if q.status <> 'pending' then
    perform public.instr_fail('La solicitud ya no está pendiente', 'not_pending');
  end if;
  if p_decision = 'approve' then
    if public.course_deletion_close_stale(q.subject_id, v_owner) then
      return 'stale';
    end if;
    perform public.course_remove_core(q.subject_id, q.reason, q.id);
  end if;
  update public.course_deletion_requests
    set status = case when p_decision = 'approve' then 'approved' else 'rejected' end,
      decided_at = now(), decided_by = auth.uid(), decision_note = v_note
    where id = q.id;
  -- Lo que cambia el curso se le avisa a quien lo da hoy. Un rechazo, a quien lo pidió
  if p_decision = 'approve' then
    perform public.course_deletion_note('approved', q.subject_id, q.subject_title, v_owner, q.id, v_note);
    return 'approved';
  end if;
  perform public.course_deletion_note('rejected', q.subject_id, q.subject_title, q.requested_by, q.id, v_note);
  return 'rejected';
end;
$$;

-- Eliminar sin solicitud. Si había una en espera de quien da el curso queda autorizada con esta decisión, para que no se quede
-- colgada. La de quien ya no lo da se cierra aparte. El aviso va a quien lo da hoy
create or replace function public.admin_remove_course(p_subject uuid, p_reason text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v public.subjects%rowtype;
  v_reason text;
  v_request uuid;
begin
  perform public.course_admin_gate();
  v_reason := public.course_deletion_reason(p_reason, true);
  select * into v from public.subjects where id = p_subject for update;
  if not found then
    perform public.instr_deny();
  end if;
  perform public.course_deletion_close_stale(p_subject, v.instructor_id);
  select id into v_request from public.course_deletion_requests
    where subject_id = p_subject and status = 'pending' for update;
  perform public.course_remove_core(p_subject, v_reason, v_request);
  update public.course_deletion_requests
    set status = 'approved', decided_at = now(), decided_by = auth.uid(), decision_note = v_reason
    where id = v_request;
  perform public.course_deletion_note('removed', p_subject, v.title, v.instructor_id, v_request, v_reason);
end;
$$;

create or replace function public.admin_restore_course(p_subject uuid, p_note text default null) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v public.subjects%rowtype;
  r public.course_removals%rowtype;
  v_note text;
begin
  perform public.course_admin_gate();
  v_note := public.course_deletion_reason(p_note, false);
  select * into v from public.subjects where id = p_subject for update;
  if not found then
    perform public.instr_deny();
  end if;
  select * into r from public.course_removals where subject_id = p_subject and restored_at is null for update;
  if not found then
    perform public.instr_fail('El curso no está eliminado', 'not_removed');
  end if;
  -- Primero se cierra el retiro, porque con él vigente el estado no se mueve
  update public.course_removals set restored_at = now(), restored_by = auth.uid() where id = r.id;
  if v.status is distinct from r.status_before then
    update public.subjects set status = r.status_before where id = p_subject;
  end if;
  perform public.course_deletion_note('restored', p_subject, v.title, v.instructor_id, r.request_id, v_note);
end;
$$;

-- Definición vigente en 20270110000001_course_approval.sql. Deja fuera los cursos eliminados
create or replace function public.admin_pending_counts() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform public.course_admin_gate();
  return jsonb_build_object(
    'lessons', (select count(*) from public.lessons l join public.blocks b on b.id = l.block_id
      where l.status = 'pending' and not public.course_is_removed(b.subject_id)),
    'subjects', (select count(*) from public.subjects s
      where not public.course_is_removed(s.id) and (
        s.status = 'pending'
        or exists (select 1 from public.blocks b where b.subject_id = s.id and b.status = 'pending')
        or exists (select 1 from public.lessons l join public.blocks b on b.id = l.block_id
                   where b.subject_id = s.id and l.status = 'pending')))
  );
end;
$$;

-- ===================================================================== El alumno
-- Los cursos eliminados de los que todavía tiene acceso. No dice por qué ni quién
create or replace function public.my_removed_courses() returns setof uuid
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null then
    raise exception 'Hace falta iniciar sesión' using errcode = '28000';
  end if;
  if public.is_active_device() is not true then
    raise exception 'Este dispositivo no es el activo de la cuenta' using errcode = '42501';
  end if;
  return query
    select r.subject_id from public.course_removals r
    where r.restored_at is null and exists (
      select 1 from public.access_grants g
      left join public.lessons l on l.id = g.lesson_id
      left join public.blocks b on b.id = coalesce(g.block_id, l.block_id)
      where g.user_id = auth.uid() and g.revoked_at is null and g.starts_at <= now() and g.ends_at > now()
        and (g.scope = 'all_courses' or coalesce(g.subject_id, b.subject_id) = r.subject_id));
end;
$$;

-- ===================================================================== El cobro
-- La de 20270204000001 con lo marcado como Lo de esta migración. Las notas de Lo nuevo son de las migraciones anteriores
create or replace function public.open_course_checkout(
  p_user uuid, p_products uuid[], p_method text, p_coupon text default null, p_expected_cents bigint default null,
  p_use_credits boolean default false
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_code text := nullif(upper(btrim(coalesce(p_coupon, ''))), '');
  v_coupon uuid;
  v_set uuid[];
  v_existing public.course_checkouts%rowtype;
  v_lines jsonb;
  v_same boolean;
  v_other record;
  v_oxxo numeric := (public.course_cart_settings() ->> 'oxxoMaxMxn')::numeric;
  v_provider text := case when p_method = 'mercadopago' then 'mercadopago' else 'stripe' end;
  v_id uuid;
  v_line jsonb;
  v_out jsonb := '[]'::jsonb;
  v_order uuid;
  -- Los créditos solo entran con la bandera prendida. Lo nuevo. También con un cupón, sobre el precio ya descontado
  v_use boolean := coalesce(p_use_credits, false) and public.billing_flag('referralRewards');
  v_free uuid;
  v_settled jsonb;
  -- Si con las compras en espera del alumno el cupón ya no le alcanza para otra
  v_coupon_held boolean := false;
  v_i integer;
begin
  -- Mercado Pago solo con su bandera prendida. Antes de cualquier otra cosa, para no tocar nada
  if p_method = 'mercadopago' and public.billing_flag('courseMercadoPago') is not true then
    return jsonb_build_object('ok', false, 'reason', 'not_configured');
  end if;
  if p_user is null or p_method is null or p_method not in ('card', 'oxxo', 'spei', 'mercadopago')
     or p_expected_cents is null or p_expected_cents < 0
     or p_products is null or cardinality(p_products) = 0 or array_position(p_products, null) is not null then
    return jsonb_build_object('ok', false, 'reason', 'invalid');
  end if;
  if not exists (select 1 from auth.users where id = p_user) then
    raise exception 'La cuenta no existe' using errcode = '22023';
  end if;
  -- El mismo candado que open_course_order. Las compras del mismo alumno se turnan, sueltas o del carrito
  perform pg_advisory_xact_lock(hashtextextended('course-order:' || p_user::text, 0));
  v_set := array(select distinct x from unnest(p_products) as x order by 1);
  if cardinality(v_set) <> cardinality(p_products) then
    return jsonb_build_object('ok', false, 'reason', 'invalid');
  end if;
  if v_code is not null then
    select c.id into v_coupon from public.coupons c where c.code = v_code;
  end if;

  -- Lo nuevo. Una compra en 0 se cierra en la misma llamada que la abre. Un doble clic, otra pestaña o un reintento
  -- después de perder la respuesta la reciben otra vez, en vez de leer que ya tienen el curso. Solo si sigue vigente
  if v_use and p_expected_cents = 0 then
    select c.id into v_free from public.course_checkouts c
      where c.user_id = p_user and c.status = 'paid' and c.charged_total_mxn = 0
        and c.paid_at > now() - interval '15 minutes'
        and array(select o.product_id from public.orders o where o.checkout_id = c.id order by 1) = v_set
        and not exists (
          select 1 from public.orders o
          where o.checkout_id = c.id and (o.status <> 'paid' or not exists (
            select 1 from public.access_grants g
            where g.order_id = o.id and g.source = 'purchase' and g.revoked_at is null)))
      order by c.paid_at desc
      limit 1;
    if v_free is not null then
      return public.course_checkout_json(v_free, true);
    end if;
  end if;

  -- Lo de esta migración. Un curso eliminado no se vende, y tampoco se reusa la compra en espera que ya lo tenía. Va
  -- antes de buscarla, porque con sesión se devolvía sin volver a revisar si lo que lleva sigue a la venta
  for v_i in 1 .. cardinality(p_products) loop
    if public.course_is_removed(public.course_of_product(p_products[v_i])) then
      return jsonb_build_object('ok', false, 'reason', 'unavailable', 'product_id', p_products[v_i]);
    end if;
  end loop;

  if v_code is null or v_coupon is not null then
    select c.* into v_existing from public.course_checkouts c
      where c.user_id = p_user and c.status = 'pending' and c.coupon_id is not distinct from v_coupon
        -- Con y sin créditos son dos compras distintas, igual que con otro cupón
        and (c.credits_total_mxn > 0) = v_use
        and array(select o.product_id from public.orders o where o.checkout_id = c.id order by 1) = v_set
      order by c.created_at desc
      limit 1
      for update;
  end if;
  -- Lo nuevo. Aquí ya no se cierra nada con sesión por reloj. La order de Mercado Pago puede seguir pagándose días después
  -- de que la compra dejó de ofrecerla, así que la compra se devuelve (o se dice cuál estorba) y create-cart-checkout la
  -- cancela primero en la pasarela
  if v_existing.id is not null and v_existing.provider is distinct from v_provider then
    -- La compra reusable es de otro proveedor. Con sesión el alumno puede estar pagando allá y esta compra
    -- espera. Sin sesión no hay nada que cobrar y se cancela para abrir otra con el proveedor nuevo
    if v_existing.checkout_session_id is not null then
      return jsonb_build_object('ok', false, 'reason', 'pending_overlap', 'can_replace', true,
        'blocking', jsonb_build_object(
        'checkout_id', v_existing.id, 'order_id', null, 'session_id', v_existing.checkout_session_id,
        'provider', v_existing.provider, 'method', v_existing.method));
    end if;
    perform public.course_cart_close(v_existing.id, 'canceled');
  elsif v_existing.id is not null then
    if v_existing.checkout_session_id is not null then
      if (v_existing.charged_total_mxn * 100)::bigint <> p_expected_cents then
        -- El total cambió desde que se abrió (otro precio, otro descuento). También dice cuál estorba, para que se cierre
        -- y se abra otra con lo vigente
        return jsonb_build_object('ok', false, 'reason', 'price_changed',
          'amount_cents', (v_existing.charged_total_mxn * 100)::bigint, 'can_replace', true, 'blocking', jsonb_build_object(
          'checkout_id', v_existing.id, 'order_id', null, 'session_id', v_existing.checkout_session_id,
          'provider', v_existing.provider, 'method', v_existing.method));
      end if;
      -- can_replace va en toda respuesta sobre una compra con sesión. Así create-cart-checkout sabe que esta base deja
      -- reemplazarla, y la página puede ofrecer cancelar la ficha
      return public.course_checkout_json(v_existing.id, true) || jsonb_build_object('can_replace', true);
    end if;
    v_lines := public.course_cart_lines(p_user, p_products, v_code, v_existing.id);
    if v_use then
      v_lines := public.credit_apply_to_lines(p_user, v_lines, v_existing.id, null);
    end if;
    v_same := (v_lines ->> 'ok')::boolean and not exists (
      select 1 from jsonb_array_elements(v_lines -> 'lines') as l
      where not exists (
        select 1 from public.orders o
        where o.checkout_id = v_existing.id and o.product_id = (l ->> 'product_id')::uuid
          and o.price_id = (l ->> 'price_id')::uuid and o.charged_mxn = (l ->> 'charged_mxn')::numeric
          and o.status = 'pending'));
    if v_same then
      if p_method = 'oxxo' and v_oxxo is not null and v_existing.charged_total_mxn > v_oxxo then
        return jsonb_build_object('ok', false, 'reason', 'method_limit', 'oxxo_max_mxn', v_oxxo);
      end if;
      if (v_existing.charged_total_mxn * 100)::bigint <> p_expected_cents then
        return jsonb_build_object('ok', false, 'reason', 'price_changed',
          'amount_cents', (v_existing.charged_total_mxn * 100)::bigint);
      end if;
      if v_existing.method is distinct from p_method then
        update public.course_checkouts set method = p_method where id = v_existing.id;
        update public.orders set method = p_method where checkout_id = v_existing.id and status = 'pending';
      end if;
      return public.course_checkout_json(v_existing.id, true);
    end if;
    -- Sin nada en Stripe y con renglones distintos. Se cancela y se abre otra con lo vigente
    perform public.course_cart_close(v_existing.id, 'canceled');
  end if;

  -- Lo nuevo. El cupón apartado en otra compra en espera del mismo alumno. Sin esto, quien cambia su carrito por otro
  -- distinto recibe que ya usó su cupón, sin haber pagado nada
  if v_coupon is not null then
    v_coupon_held := coalesce((select
      (select count(*) from public.coupon_redemptions r where r.coupon_id = c.id and r.user_id = p_user)
        + public.coupon_pending_uses(c.id, p_user, null) >= c.max_per_user
      from public.coupons c where c.id = v_coupon), false);
  end if;

  -- Otra orden pendiente del alumno que se traslapa con algo del carrito, o que tiene apartado su cupón. Pagar las dos
  -- sería pagar dos veces lo mismo. Con sesión la cierra create-cart-checkout después de preguntarle a la pasarela, y
  -- para eso va en blocking. Sin sesión no hay nada que cobrar y se cancela
  for v_other in
    select o.id, o.checkout_id, coalesce(c.checkout_session_id, o.checkout_session_id) as session_id,
      coalesce(c.provider, o.provider) as provider, coalesce(c.method, o.method) as method
    from public.orders o
    left join public.course_checkouts c on c.id = o.checkout_id
    where o.user_id = p_user and o.status = 'pending'
      and (
        exists (select 1 from unnest(v_set) as x(pid) where public.course_products_overlap(x.pid, o.product_id))
        or (v_coupon_held and c.coupon_id = v_coupon)
      )
    order by (coalesce(c.checkout_session_id, o.checkout_session_id) is null), o.created_at
  loop
    if v_other.session_id is not null then
      return jsonb_build_object('ok', false, 'reason', 'pending_overlap', 'can_replace', true,
        'blocking', jsonb_build_object(
        'checkout_id', v_other.checkout_id, 'order_id', case when v_other.checkout_id is null then v_other.id end,
        'session_id', v_other.session_id, 'provider', v_other.provider, 'method', v_other.method));
    end if;
    if v_other.checkout_id is not null then
      perform public.course_cart_close(v_other.checkout_id, 'canceled');
    else
      perform public.close_pending_order(v_other.id, 'canceled');
    end if;
  end loop;

  -- El mismo tope de intentos que la cotización, para que abrir compras no sirva para adivinar códigos
  if v_code is not null and public.coupon_guess_blocked(p_user) then
    return jsonb_build_object('ok', false, 'reason', 'coupon_invalid', 'coupon_reason', 'too_many_attempts');
  end if;
  v_lines := public.course_cart_lines(p_user, p_products, v_code, null);
  -- Lo nuevo. Los créditos van antes de rechazar, porque un total debajo del mínimo sí se puede cubrir completo con ellos
  if v_use then
    v_lines := public.credit_apply_to_lines(p_user, v_lines, null, null);
  end if;
  if not (v_lines ->> 'ok')::boolean then
    return public.coupon_student_answer(p_user, v_lines - 'priced');
  end if;
  if p_method = 'oxxo' and v_oxxo is not null and (v_lines ->> 'charged_total_mxn')::numeric > v_oxxo then
    return jsonb_build_object('ok', false, 'reason', 'method_limit', 'oxxo_max_mxn', v_oxxo);
  end if;
  if (v_lines ->> 'amount_cents')::bigint <> p_expected_cents then
    return jsonb_build_object('ok', false, 'reason', 'price_changed', 'amount_cents', (v_lines ->> 'amount_cents')::bigint);
  end if;

  insert into public.course_checkouts (
    user_id, method, provider, coupon_id, list_total_mxn, discount_total_mxn, credits_total_mxn,
    charged_total_mxn
  ) values (
    p_user, p_method, v_provider, (v_lines ->> 'coupon_id')::uuid, (v_lines ->> 'list_total_mxn')::numeric,
    (v_lines ->> 'discount_total_mxn')::numeric, coalesce((v_lines ->> 'credits_total_mxn')::numeric, 0),
    (v_lines ->> 'charged_total_mxn')::numeric
  ) returning id into v_id;
  for v_line in select l from jsonb_array_elements(v_lines -> 'lines') as l loop
    insert into public.orders (
      user_id, product_id, price_id, list_price_mxn, credits_applied_mxn, discount_mxn, charged_mxn, method, status,
      provider, checkout_id, coupon_id
    ) values (
      p_user, (v_line ->> 'product_id')::uuid, (v_line ->> 'price_id')::uuid, (v_line ->> 'list_mxn')::numeric,
      coalesce((v_line ->> 'credits_mxn')::numeric, 0),
      (v_line ->> 'discount_mxn')::numeric, (v_line ->> 'charged_mxn')::numeric, p_method, 'pending', v_provider, v_id,
      case when (v_line ->> 'discount_mxn')::numeric > 0 then (v_lines ->> 'coupon_id')::uuid end
    ) returning id into v_order;
  end loop;
  -- Los créditos quedan apartados en la misma transacción que abre la compra
  perform public.credit_reserve_for_checkout(v_id);
  -- Lo nuevo. Sin nada que cobrar no hay pasarela. El total de 0 lo calculó la base, así que la compra se liquida aquí
  -- mismo, con sus créditos, su acceso y su correo. Si algo falla se deshace todo, también lo apartado
  if (v_lines ->> 'amount_cents')::bigint = 0 then
    v_settled := public.settle_course_checkout(v_id, now(), null, 0, 'mxn');
    if v_settled ->> 'status' is distinct from 'paid' then
      raise exception 'La compra en 0 no se pudo cerrar' using errcode = 'P0001';
    end if;
  end if;
  return public.course_checkout_json(v_id, false);
end;
$$;

-- ===================================================================== El correo al instructor, en pausa
-- La pausa se pone solo la primera vez que se agrega el tipo. Si después se quita desde el panel y esto se repite, no regresa
with added as (
  insert into public.email_kinds (kind, description) values
    ('course_deletion_notice', 'Qué decidió el equipo sobre eliminar o restaurar un curso, al instructor')
  on conflict (kind) do nothing
  returning kind
)
update public.platform_settings p
  set value = jsonb_set(p.value, '{paused}',
    (case when jsonb_typeof(p.value -> 'paused') = 'array' then p.value -> 'paused' else '[]'::jsonb end)
      || to_jsonb(added.kind))
  from added
  where p.key = 'email_delivery' and jsonb_typeof(p.value) = 'object'
    and not coalesce((p.value -> 'paused') ? added.kind, false);

-- ===================================================================== Permisos de las funciones
do $$
declare
  f text;
begin
  -- Internas y disparadores. Nadie las llama por la API
  foreach f in array array[
    'course_deletion_log_append_only()', 'subjects_removed_lock()', 'course_is_removed(uuid)', 'course_of_product(uuid)',
    'course_deletion_reason(text, boolean)', 'course_deletion_note(text, uuid, text, uuid, uuid, text)',
    'course_remove_core(uuid, text, uuid)', 'course_deletion_counts(uuid)', 'course_deletion_close_stale(uuid, uuid)'
  ] loop
    execute format('revoke all on function public.%s from public, anon, authenticated, service_role', f);
  end loop;
  -- Con sesión. Cada una revisa por dentro quién llama
  foreach f in array array[
    'instr_request_course_deletion(uuid, text)', 'instr_cancel_course_deletion(uuid)', 'instr_course_deletions()',
    'instr_dismiss_course_deletion_notice(bigint)', 'admin_course_deletion_impact(uuid)', 'admin_course_deletions()',
    'admin_resolve_course_deletion(uuid, text, text)', 'admin_remove_course(uuid, text)',
    'admin_restore_course(uuid, text)', 'admin_pending_counts()', 'my_removed_courses()'
  ] loop
    execute format('revoke all on function public.%s from public, anon, authenticated, service_role', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
-- El cobro lo abre solo el servidor, como hasta hoy
revoke all on function public.open_course_checkout(uuid, uuid[], text, text, bigint, boolean)
  from public, anon, authenticated, service_role;
grant execute on function public.open_course_checkout(uuid, uuid[], text, text, bigint, boolean) to service_role;

-- Comprobación. Debe dar true, false, false y true
select
  (select bool_and(c.relrowsecurity) from pg_class c where c.oid in ('public.course_deletion_requests'::regclass,
    'public.course_removals'::regclass, 'public.course_deletion_log'::regclass)) as tablas_con_seguridad_por_fila,
  has_function_privilege('anon', 'public.admin_remove_course(uuid, text)', 'execute')
    or has_function_privilege('anon', 'public.instr_request_course_deletion(uuid, text)', 'execute')
    or has_function_privilege('anon', 'public.my_removed_courses()', 'execute')
    or has_table_privilege('anon', 'public.course_deletion_log', 'select') as el_visitante_puede_algo,
  has_table_privilege('authenticated', 'public.course_deletion_log', 'insert, update, delete')
    or has_table_privilege('authenticated', 'public.course_removals', 'insert, update, delete')
    or has_table_privilege('authenticated', 'public.course_deletion_requests', 'insert, update, delete') as se_escribe_directo,
  exists (select 1 from public.email_kinds where kind = 'course_deletion_notice') as tipo_de_correo;
