-- Dinero por atender, correos fallidos y huecos de la bitácora del administrador (auditoría del panel del admin del 18 de
-- diciembre de 2026, hallazgos D2, D3, D8 y D18).
--
-- El problema
--   - Un pago cuyo monto no coincide con el de la compra (amount_mismatch) o que ya pertenece a otra compra
--     (intent_conflict) dejaba al alumno con el dinero cobrado y sin acceso, y solo quedaba un renglón en order_incidents
--     que ninguna pantalla mostraba. admin_money_incidents solo trae paid_after_close y duplicate_payment
--   - Los cobros por revisar no decían qué se compró, con qué pasarela ni de quién, y la única salida era devolver por
--     Stripe, que con un cobro de Mercado Pago falla siempre
--   - Un correo que falla cinco veces se queda atorado. admin_email_overview solo da conteos
--   - Quitar un registro de la lista de espera y publicar, ocultar o borrar una reseña de exalumno no dejaban renglón en
--     la bitácora del panel
--
-- Qué agrega
--   - Tipos nuevos en la bitácora del panel (email_requeued, upcoming_waitlist_removed y review_alumni_published,
--     review_alumni_hidden, review_alumni_pending y review_alumni_removed), sumados al CHECK sin reemplazar la lista
--   - Dos formas más de cerrar un cobro por revisar en order_incident_resolutions, access_granted y transfer_refunded
--   - order_incident_alert, un disparador AFTER INSERT en order_incidents. Un amount_mismatch deja el aviso
--     course_payment_mismatch y un intent_conflict el aviso course_payment_conflict, con raise_admin_alert, uno por
--     incidente. Si el aviso falla, el pago no se cae. record_order_incident no se toca
--   - admin_money_attention(). Los cuatro tipos de cobro por revisar sin resolver, con el título de lo comprado, cuántos
--     productos lleva la compra, la pasarela, el estado y el id de la orden, lo esperado y lo recibido, y la cuenta del
--     alumno (id, alias y correo, lo mismo que ya ve el admin en Compras y en Devoluciones). admin_money_incidents queda
--     como estaba, con su forma, para la página anterior
--   - admin_resolve_money_incident (redefinida, misma firma). Descarta también amount_mismatch e intent_conflict y
--     atiende el aviso del incidente. Lo demás es igual
--   - admin_close_money_incident_by_transfer(p_incident, p_note). Cierra un cobro que se devolvió fuera de Studiare (una
--     transferencia, el panel de Mercado Pago o el de Stripe), con nota. No mueve dinero
--   - admin_grant_incident_access(p_incident, p_note). Da a mano el acceso de la compra de ese cobro, con el mismo núcleo
--     que el panel (course_give_access_core, que deja su renglón access_granted en la bitácora), por los meses que daba
--     la compra contados desde hoy, y cierra el incidente con nota. NO marca la orden pagada, no toca payments, ni las
--     comisiones ni los créditos, ni ningún libro
--   - admin_failed_emails(p_limit) y admin_requeue_email(p_id). Los correos fallidos con su tipo, fecha, intentos y el
--     último error recortado y sin direcciones, y volver a poner UNO en la cola, con su renglón email_requeued
--   - admin_remove_waitlist_entry, admin_set_alumni_review_status y admin_remove_alumni_review (redefinidas, misma firma
--     y mismo cuerpo que en 20270101000001 y 20270113000001) más su renglón en la bitácora, sin nombres ni correos
--
-- Reglas
--   - Las funciones de dinero piden course_refund_require_admin y las demás course_admin_gate (sesión, admin y
--     dispositivo activo). Un alumno o un instructor reciben 42501 y sin sesión 28000
--   - order_incidents, order_incident_resolutions, course_refund_events y admin_course_actions siguen siendo solo de
--     agregar. Aquí nada los edita ni los borra. commission_ledger y credit_ledger no se tocan
--   - Ningún monto está escrito aquí. Lo que se muestra sale del incidente y de la orden
--   - La bitácora nunca lleva correos ni nombres
--
-- Lo que hay que saber
--   - Devolver por Stripe desde el panel (admin_begin_course_refund y la función course-refund) sigue aceptando solo
--     paid_after_close y duplicate_payment con un cobro pi_. Esta migración no cambia ninguna función de pago ni de
--     webhook. Un amount_mismatch se resuelve dando el acceso, cerrándolo como devuelto fuera de Studiare o descartándolo
--   - Dar el acceso crea un acceso a mano (source manual). No es el acceso de la compra, así que no entra en la regla de
--     devoluciones ni en el aviso de vencimiento, y se quita desde la ficha de la persona
--   - Va después de 20261221000001, 20270101000001 y 20270113000001 en la lista de las que se repiten en las pruebas,
--     porque al repetirse regresan las cuatro funciones redefinidas a su versión anterior
--
-- Es idempotente. Sin datos, sin drop de tablas ni delete. No edita las migraciones anteriores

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
    from unnest(v_current || array['email_requeued', 'upcoming_waitlist_removed', 'review_alumni_published',
      'review_alumni_hidden', 'review_alumni_pending', 'review_alumni_removed']) as x;
  alter table public.admin_course_actions drop constraint if exists admin_course_actions_action_check;
  execute format(
    'alter table public.admin_course_actions add constraint admin_course_actions_action_check check (action in (%s))',
    (select string_agg(quote_literal(x), ', ') from unnest(v_all) as x)
  );
end $$;

-- ===================================================================== Cómo se cierra un cobro por revisar
-- Dos formas más. El CHECK de la columna nació sin nombre propio, así que se busca por lo que dice y se repone con
-- nombre. El otro CHECK de la tabla (descartar pide nota) no menciona refunded y no se toca
do $$
declare
  c record;
begin
  for c in
    select k.conname from pg_constraint k
     where k.conrelid = 'public.order_incident_resolutions'::regclass and k.contype = 'c'
       and pg_get_constraintdef(k.oid) like '%''refunded''%'
  loop
    execute format('alter table public.order_incident_resolutions drop constraint %I', c.conname);
  end loop;
end $$;
alter table public.order_incident_resolutions add constraint order_incident_resolutions_kind_check
  check (kind in ('refunded', 'dismissed', 'access_granted', 'transfer_refunded'));

-- ===================================================================== El aviso de un cobro que no cuadra
-- Solo los dos tipos que dejan al alumno pagado y sin acceso. Un aviso por incidente (sin ventana de repetidos, porque
-- order_incidents ya deja un solo renglón por aviso de la pasarela). El detalle lleva ids, nunca montos, correos ni
-- nombres. Si el aviso no se puede escribir, el incidente queda igual y el pago no se cae
create or replace function public.order_incident_alert() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user uuid;
begin
  if new.kind not in ('amount_mismatch', 'intent_conflict') then
    return null;
  end if;
  begin
    select o.user_id into v_user from public.orders o where o.id = new.order_id;
    perform public.raise_admin_alert(
      case when new.kind = 'amount_mismatch' then 'course_payment_mismatch' else 'course_payment_conflict' end,
      v_user,
      jsonb_strip_nulls(jsonb_build_object(
        'order_id', new.order_id, 'incident_id', new.id, 'checkout_id', new.detail ->> 'checkout_id')),
      0);
  exception when others then
    raise warning 'order_incident_alert: el incidente % quedó sin aviso (%)', new.id, sqlstate;
  end;
  return null;
end;
$$;

drop trigger if exists order_incidents_alert on public.order_incidents;
create trigger order_incidents_alert after insert on public.order_incidents
  for each row execute function public.order_incident_alert();

-- Atiende el aviso de un incidente cuando el incidente se cierra, para que no quede pendiente dos veces. Un aviso solo
-- cambia al atenderlo, y eso es lo único que se escribe. Devuelve cuántos atendió. Interna
create or replace function public.order_incident_alert_attend(p_incident bigint, p_admin uuid) returns integer
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_rows integer;
begin
  update public.admin_alerts a
     set resolved_at = now(), resolved_by = p_admin
   where a.resolved_at is null
     and a.kind in ('course_payment_mismatch', 'course_payment_conflict')
     and a.detail ->> 'incident_id' = p_incident::text;
  get diagnostics v_rows = row_count;
  return v_rows;
end;
$$;

-- Un texto del detalle de un incidente como centavos, o null si no es un entero sin signo. El detalle lo escribe el
-- servidor, pero un valor raro no debe tirar la lista entera
create or replace function public.order_incident_cents(p_text text) returns bigint
language sql immutable set search_path = public, pg_temp as $$
  select case when p_text ~ '^[0-9]{1,15}$' then p_text::bigint end
$$;

-- ===================================================================== Cobros por revisar, con con qué actuar
-- Los cuatro tipos sin resolver, del más reciente al más antiguo. amount_cents es lo que entró (received_cents en un
-- monto que no coincide) y expected_cents lo que la compra esperaba, solo en ese tipo. Un cobro que ya era de otra
-- compra (intent_conflict) no guarda su monto en el incidente. Como pasó la revisión del monto antes de chocar, lo que
-- entró es el total de esta compra, el del carrito completo si la orden es hija de uno y, si es una orden suelta, su
-- precio. Nunca el precio de la primera orden hija, que es solo una parte del cobro. title es lo comprado (en una
-- compra del carrito, el primer producto) e items cuántos productos lleva la compra. La cuenta del alumno va con su
-- id, su alias y su correo, como en admin_list_orders y en admin_course_refund_queue
create or replace function public.admin_money_attention()
returns table (
  incident_id bigint, order_id uuid, kind text, payment_intent text, amount_cents bigint, expected_cents bigint,
  student_alias text, created_at timestamptz, title text, items integer, provider text, order_status text,
  checkout_id uuid, user_id uuid, student_email text
)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
begin
  perform public.course_refund_require_admin();
  return query
    select i.id, i.order_id, i.kind, i.detail ->> 'payment_intent',
      case when i.kind = 'amount_mismatch' then public.order_incident_cents(i.detail ->> 'received_cents')
        when i.kind = 'intent_conflict' then
          coalesce((ck.charged_total_mxn * 100)::bigint, (o.charged_mxn * 100)::bigint)
        else coalesce(public.order_incident_cents(i.detail ->> 'amount_cents'), (o.charged_mxn * 100)::bigint) end,
      case when i.kind = 'amount_mismatch' then public.order_incident_cents(i.detail ->> 'expected_cents') end,
      pr.alias::text, i.created_at,
      public.course_target_title(p.lesson_id, p.block_id, p.subject_id),
      case when o.id is null then null
        when o.checkout_id is null then 1
        else (select count(*)::integer from public.orders x where x.checkout_id = o.checkout_id) end,
      o.provider, o.status, o.checkout_id, o.user_id, pa.email::text
    from public.order_incidents i
    left join public.orders o on o.id = i.order_id
    left join public.course_checkouts ck on ck.id = o.checkout_id
    left join public.products p on p.id = o.product_id
    left join public.profiles pr on pr.id = o.user_id
    left join public.private_accounts pa on pa.user_id = o.user_id
    where i.kind in ('paid_after_close', 'duplicate_payment', 'amount_mismatch', 'intent_conflict')
      and not exists (select 1 from public.order_incident_resolutions x where x.incident_id = i.id)
    order by i.created_at desc, i.id desc
    limit 200;
end;
$$;

-- ===================================================================== Descartar
-- La de 20261221000001 con los dos tipos nuevos y el aviso atendido. Pide motivo. Queda como un renglón nuevo, el
-- incidente no se toca
create or replace function public.admin_resolve_money_incident(p_incident bigint, p_note text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_admin uuid := public.course_refund_require_admin();
  v_note text := btrim(coalesce(p_note, ''));
  i public.order_incidents%rowtype;
  v_rows integer;
begin
  if char_length(v_note) < 3 or char_length(v_note) > 1000 then
    raise exception 'Descartar un incidente pide un motivo escrito' using errcode = '22023';
  end if;
  select * into i from public.order_incidents where id = p_incident;
  if not found or i.kind not in ('paid_after_close', 'duplicate_payment', 'amount_mismatch', 'intent_conflict') then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;
  insert into public.order_incident_resolutions (incident_id, order_id, kind, note, resolved_by)
    values (p_incident, i.order_id, 'dismissed', v_note, v_admin)
    on conflict (incident_id) do nothing;
  get diagnostics v_rows = row_count;
  if v_rows = 0 then
    return jsonb_build_object('ok', false, 'reason', 'already_resolved');
  end if;
  insert into public.course_refund_events (incident_id, order_id, kind, actor, note)
    values (p_incident, i.order_id, 'incident_dismissed', v_admin, v_note);
  perform public.order_incident_alert_attend(p_incident, v_admin);
  return jsonb_build_object('ok', true);
end;
$$;

-- ===================================================================== Devuelto fuera de Studiare
-- El admin ya devolvió el dinero por su cuenta (una transferencia, el panel de Mercado Pago o el de Stripe) y lo anota.
-- No mueve dinero ni toca la orden. Con ok falso trae reason: not_found, already_resolved
create or replace function public.admin_close_money_incident_by_transfer(p_incident bigint, p_note text)
returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_admin uuid := public.course_refund_require_admin();
  v_note text := btrim(coalesce(p_note, ''));
  i public.order_incidents%rowtype;
  v_rows integer;
begin
  if char_length(v_note) < 3 or char_length(v_note) > 1000 then
    raise exception 'Cerrar un cobro como devuelto pide una nota con la referencia' using errcode = '22023';
  end if;
  select * into i from public.order_incidents where id = p_incident;
  if not found or i.kind not in ('paid_after_close', 'duplicate_payment', 'amount_mismatch', 'intent_conflict') then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;
  insert into public.order_incident_resolutions (incident_id, order_id, kind, note, resolved_by)
    values (p_incident, i.order_id, 'transfer_refunded', v_note, v_admin)
    on conflict (incident_id) do nothing;
  get diagnostics v_rows = row_count;
  if v_rows = 0 then
    return jsonb_build_object('ok', false, 'reason', 'already_resolved');
  end if;
  insert into public.course_refund_events (incident_id, order_id, kind, actor, note)
    values (p_incident, i.order_id, 'incident_transfer_refunded', v_admin, v_note);
  perform public.order_incident_alert_attend(p_incident, v_admin);
  return jsonb_build_object('ok', true);
end;
$$;

-- ===================================================================== Dar el acceso de un cobro por revisar
-- El alumno pagó y la compra no se activó. El admin revisó el cobro en la pasarela y decide darle lo que compró. Da un
-- acceso a mano por cada producto de la compra (uno en una orden suelta, todos los del carrito en una compra del
-- carrito), con course_give_access_core, que revisa que el contenido esté publicado y deja su renglón access_granted
-- en la bitácora. Dura los meses que daba la compra, contados desde hoy. Lo que el alumno ya tiene vigente con el mismo
-- alcance no se duplica. Cierra el incidente con la nota. NO marca la orden pagada y no toca payments, comisiones,
-- créditos ni ningún libro. Un duplicate_payment no entra, porque esa compra ya dio su acceso. Con ok falso trae reason
--   not_found, already_resolved, order_missing, order_paid (la compra ya está pagada y dio su acceso),
--   order_reversed (devuelta o en disputa), not_a_course (un plan), not_published
-- Con ok verdadero trae grants (accesos dados) y skipped (los que ya tenía)
create or replace function public.admin_grant_incident_access(p_incident bigint, p_note text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_admin uuid := public.course_refund_require_admin();
  v_note text := btrim(coalesce(p_note, ''));
  i public.order_incidents%rowtype;
  v_checkout uuid;
  v_status text;
  v_target uuid;
  v_grants integer := 0;
  v_skipped integer := 0;
  v_rows integer;
  r record;
begin
  if char_length(v_note) < 3 or char_length(v_note) > 1000 then
    raise exception 'Dar el acceso pide una nota de 3 a 1000 letras' using errcode = '22023';
  end if;
  -- Uno a la vez por incidente, para que dos clics no den el acceso dos veces
  perform pg_advisory_xact_lock(hashtext('studiare.order_incident.' || coalesce(p_incident::text, '')));
  select * into i from public.order_incidents where id = p_incident;
  if not found or i.kind not in ('paid_after_close', 'amount_mismatch', 'intent_conflict') then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;
  if exists (select 1 from public.order_incident_resolutions x where x.incident_id = p_incident) then
    return jsonb_build_object('ok', false, 'reason', 'already_resolved');
  end if;
  select o.checkout_id into v_checkout from public.orders o where o.id = i.order_id;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'order_missing');
  end if;

  -- Primero se revisa todo, para no dar la mitad de una compra
  for r in
    select o.id as oid, o.status as ostatus, o.access_months as omonths, p.kind as pkind,
      p.lesson_id as plesson, p.block_id as pblock, p.subject_id as psubject
    from public.orders o
    join public.products p on p.id = o.product_id
    where o.id = i.order_id or (v_checkout is not null and o.checkout_id = v_checkout)
    order by o.created_at, o.id
  loop
    if r.ostatus = 'paid' then
      return jsonb_build_object('ok', false, 'reason', 'order_paid');
    end if;
    if r.ostatus in ('refunded', 'disputed') then
      return jsonb_build_object('ok', false, 'reason', 'order_reversed');
    end if;
    if r.pkind not in ('lesson', 'block', 'subject') or r.omonths is null then
      return jsonb_build_object('ok', false, 'reason', 'not_a_course');
    end if;
    v_status := case r.pkind
      when 'lesson' then (select l.status from public.lessons l where l.id = r.plesson)
      when 'block' then (select b.status from public.blocks b where b.id = r.pblock)
      else (select s.status from public.subjects s where s.id = r.psubject) end;
    if v_status is distinct from 'published' then
      return jsonb_build_object('ok', false, 'reason', 'not_published');
    end if;
  end loop;

  for r in
    select o.id as oid, o.user_id as ouser, o.access_months as omonths, p.kind as pkind,
      p.lesson_id as plesson, p.block_id as pblock, p.subject_id as psubject
    from public.orders o
    join public.products p on p.id = o.product_id
    where o.id = i.order_id or (v_checkout is not null and o.checkout_id = v_checkout)
    order by o.created_at, o.id
  loop
    v_target := coalesce(r.plesson, r.pblock, r.psubject);
    if exists (
      select 1 from public.access_grants g
      where g.user_id = r.ouser and g.scope = r.pkind and g.revoked_at is null
        and g.starts_at <= now() and g.ends_at > now()
        and coalesce(g.lesson_id, g.block_id, g.subject_id) = v_target
    ) then
      v_skipped := v_skipped + 1;
    else
      perform public.course_give_access_core(r.ouser, r.pkind, v_target,
        now() + make_interval(months => r.omonths),
        left('Cobro por revisar ' || p_incident::text || '. ' || v_note, 500));
      v_grants := v_grants + 1;
    end if;
  end loop;

  insert into public.order_incident_resolutions (incident_id, order_id, kind, note, resolved_by)
    values (p_incident, i.order_id, 'access_granted', v_note, v_admin)
    on conflict (incident_id) do nothing;
  get diagnostics v_rows = row_count;
  if v_rows = 0 then
    -- No debería pasar con el candado de arriba. Si pasa, se deshacen los accesos de esta llamada
    raise exception 'El cobro ya estaba resuelto' using errcode = '40001';
  end if;
  insert into public.course_refund_events (incident_id, order_id, kind, actor, note, detail)
    values (p_incident, i.order_id, 'incident_access_granted', v_admin, v_note,
      jsonb_build_object('grants', v_grants, 'skipped', v_skipped));
  perform public.order_incident_alert_attend(p_incident, v_admin);
  return jsonb_build_object('ok', true, 'grants', v_grants, 'skipped', v_skipped);
end;
$$;

-- ===================================================================== Correos fallidos
-- Los correos que quedaron en failed, del más reciente al más antiguo. Tipo, fecha, intentos y el último error,
-- recortado y sin direcciones de correo. A quién iba, por su alias si es una cuenta, o solo si era al equipo o a un
-- registro anticipado. Nunca el contenido del correo. exhausted es que ya gastó sus cinco intentos y no saldrá solo
create or replace function public.admin_failed_emails(p_limit integer default 50)
returns table (
  id uuid, kind text, created_at timestamptz, attempts integer, last_error text, recipient text,
  recipient_alias text, exhausted boolean, total bigint
)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
begin
  perform public.course_admin_gate();
  return query
    select o.id, o.kind, o.created_at, o.attempts,
      nullif(left(regexp_replace(coalesce(o.last_error, ''), '\S+@\S+', '[correo]', 'g'), 200), ''),
      case when o.recipient_user is not null then 'user' when o.recipient_role is not null then 'team'
        else 'waitlist' end,
      pr.alias::text, o.attempts >= 5, count(*) over ()
    from public.email_outbox o
    left join public.profiles pr on pr.id = o.recipient_user
    where o.status = 'failed'
    order by o.created_at desc, o.id
    limit least(greatest(coalesce(p_limit, 50), 1), 100);
end;
$$;

-- Vuelve a poner en la cola UN correo fallido, con sus intentos en cero, para que salga en el siguiente envío. Si el
-- envío está apagado o su tipo en pausa, espera en la cola. Deja su renglón en la bitácora, sin destinatario escrito
-- (solo la cuenta como target_user, igual que las demás acciones). Con ok falso trae reason: not_found, not_failed
create or replace function public.admin_requeue_email(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_kind text;
  v_status text;
  v_attempts integer;
  v_user uuid;
begin
  perform public.course_admin_gate();
  select o.kind, o.status, o.attempts, o.recipient_user into v_kind, v_status, v_attempts, v_user
    from public.email_outbox o where o.id = p_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;
  if v_status <> 'failed' then
    return jsonb_build_object('ok', false, 'reason', 'not_failed');
  end if;
  -- Solo el que ya agotó sus intentos vuelve a empezar la cuenta. Al que todavía se iba a reintentar solo se le
  -- adelanta el envío, sin regalarle intentos
  update public.email_outbox
    set status = 'queued', attempts = case when attempts >= 5 then 0 else attempts end, send_after = now()
    where id = p_id;
  perform public.log_course_action('email_requeued', v_user, p_id::text,
    jsonb_build_object('kind', v_kind, 'attempts', v_attempts));
  return jsonb_build_object('ok', true);
end;
$$;

-- ===================================================================== Huecos de la bitácora
-- Quitar un registro de la lista de espera. El cuerpo de 20270101000001 más su renglón. Del registro solo queda de qué
-- curso próximo era, nunca el nombre ni el correo de la persona
create or replace function public.admin_remove_waitlist_entry(p_id uuid) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_n integer;
  v_slug text;
  v_title text;
begin
  perform public.course_admin_gate();
  select c.slug, c.title into v_slug, v_title
    from public.course_waitlist w join public.upcoming_courses c on c.id = w.upcoming_course_id
    where w.id = p_id;
  delete from public.course_waitlist where id = p_id;
  get diagnostics v_n = row_count;
  if v_n > 0 then
    perform public.log_course_action('upcoming_waitlist_removed', null, p_id::text,
      jsonb_strip_nulls(jsonb_build_object('slug', v_slug, 'title', v_title)));
  end if;
  return v_n > 0;
end;
$$;

-- Publicar, apartar o regresar a por revisar una reseña de exalumno. El cuerpo de 20270113000001 más su renglón, solo
-- si algo cambió. Sin el nombre, el correo ni el texto de la reseña
create or replace function public.admin_set_alumni_review_status(p_id uuid, p_status text) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_changed boolean;
begin
  perform public.course_admin_gate();
  if p_status is null or p_status not in ('pending', 'published', 'hidden') then
    raise exception 'Ese estado no existe' using errcode = '22023';
  end if;
  update public.alumni_reviews r
     set status = p_status, reviewed_at = now(), reviewed_by = auth.uid()
   where r.id = p_id and r.status <> p_status;
  v_changed := found;
  if v_changed then
    perform public.log_course_action('review_alumni_' || p_status, null, p_id::text,
      jsonb_build_object('status', p_status));
  end if;
  return v_changed;
end;
$$;

-- Borrar una reseña de exalumno a petición de su titular. El cuerpo de 20270113000001 más su renglón
create or replace function public.admin_remove_alumni_review(p_id uuid) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_removed boolean;
begin
  perform public.course_admin_gate();
  delete from public.alumni_reviews where id = p_id;
  v_removed := found;
  if v_removed then
    perform public.log_course_action('review_alumni_removed', null, p_id::text, '{}'::jsonb);
  end if;
  return v_removed;
end;
$$;

-- ===================================================================== Permisos de las funciones
-- Las ayudas y el disparador no los ejecuta nadie por la API. Las del panel, solo quien tiene sesión, y adentro piden
-- su compuerta. Las redefinidas conservan sus permisos y aquí se repiten para que queden escritos
revoke all on function public.order_incident_alert() from public, anon, authenticated, service_role;
revoke all on function public.order_incident_alert_attend(bigint, uuid) from public, anon, authenticated, service_role;
revoke all on function public.order_incident_cents(text) from public, anon, authenticated, service_role;

revoke all on function public.admin_money_attention() from public, anon, authenticated, service_role;
grant execute on function public.admin_money_attention() to authenticated;
revoke all on function public.admin_resolve_money_incident(bigint, text) from public, anon, authenticated, service_role;
grant execute on function public.admin_resolve_money_incident(bigint, text) to authenticated;
revoke all on function public.admin_close_money_incident_by_transfer(bigint, text)
  from public, anon, authenticated, service_role;
grant execute on function public.admin_close_money_incident_by_transfer(bigint, text) to authenticated;
revoke all on function public.admin_grant_incident_access(bigint, text) from public, anon, authenticated, service_role;
grant execute on function public.admin_grant_incident_access(bigint, text) to authenticated;

revoke all on function public.admin_failed_emails(integer) from public, anon, authenticated, service_role;
grant execute on function public.admin_failed_emails(integer) to authenticated;
revoke all on function public.admin_requeue_email(uuid) from public, anon, authenticated, service_role;
grant execute on function public.admin_requeue_email(uuid) to authenticated;

revoke all on function public.admin_remove_waitlist_entry(uuid) from public, anon, authenticated, service_role;
grant execute on function public.admin_remove_waitlist_entry(uuid) to authenticated;
revoke all on function public.admin_set_alumni_review_status(uuid, text) from public, anon, authenticated, service_role;
grant execute on function public.admin_set_alumni_review_status(uuid, text) to authenticated;
revoke all on function public.admin_remove_alumni_review(uuid) from public, anon, authenticated, service_role;
grant execute on function public.admin_remove_alumni_review(uuid) to authenticated;
