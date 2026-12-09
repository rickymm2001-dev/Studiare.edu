-- B1 de pregrado. Pago único con Stripe, del pago al acceso (docs/PLAN_PREGRADO.md, B1).
--
-- Qué agrega. Todo lo de abajo lo llaman las Edge Functions create-course-checkout y payment-webhook-stripe
-- con la llave de servicio. Ninguna de estas funciones es del navegador, salvo my_order_status
--   - open_course_order. Valida y abre la orden pendiente de un alumno para un producto, con el precio
--     vigente de product_prices. Si ya hay una pendiente, la devuelve en lugar de crear otra. Nunca recibe
--     un monto, siempre sale de la base
--   - attach_checkout_session. Guarda la sesión de Stripe y su vencimiento en la orden pendiente
--   - settle_course_order. El aviso de pago. En una sola transacción revisa monto y moneda, marca la orden
--     pagada (mark_order_paid), da el acceso (grant_for_order, siempre) y llama al enganche order_paid_effects
--   - reverse_course_order. El reembolso o el contracargo. Quita el acceso (revoke_for_order) y llama al
--     enganche order_reversed_effects
--   - close_course_order_for_session. Cierra una orden pendiente por lo que dijo Stripe de ESA sesión
--   - course_order_of_intent. De qué orden es un cobro de Stripe, para los avisos de reembolso y disputa
--   - record_order_incident y order_incidents. Lo que una persona debe revisar (dinero que entró y no
--     cuadra con la orden). Solo se agrega, sin datos personales
--   - my_order_status. El alumno consulta el estado de su orden desde la pantalla de resultado
--   - order_paid_effects y order_reversed_effects. Enganches vacíos hoy. Los redefinen E2 (comisiones), E3
--     (créditos) y B2 (devoluciones). Se llaman en cada aviso, también en los repetidos, así que lo que
--     pongan ahí debe ser idempotente
--
-- Cada cobro confirmado queda en payments con order_id (F1) y purpose course. Es el registro mínimo que
-- encaja con la forma de payments, que nació para suscripciones y pases del ENARM. No lleva plan, ni
-- suscripción, ni descuento
--
-- Decisión pendiente de Ricardo. La ventana de renovación anticipada vive en platform_settings, clave
-- course_checkout, campo renewalWindowDays. Con 0 (la que queda por omisión) no se puede volver a comprar
-- algo mientras el acceso siga vigente. Con un número N se deja recomprar cuando faltan N días o menos para
-- que venza. Una recompra empieza en la fecha de pago, no se suma al tiempo que le quedaba
--
-- No redefine ninguna función de migraciones anteriores. Es idempotente. Se corre después de
-- 20261212000001_lesson_video_progress.sql

-- ===================================================================== Ajuste
insert into public.platform_settings (key, value)
  values ('course_checkout', '{"renewalWindowDays": 0}'::jsonb)
  on conflict (key) do nothing;

-- ===================================================================== payments
-- La compra de un curso es un tercer propósito. Lo que lee Admin, Pagos (purpose como texto) no cambia
alter table public.payments drop constraint if exists payments_purpose_check;
alter table public.payments
  add constraint payments_purpose_check check (purpose in ('subscription', 'pass', 'course'));

-- ===================================================================== Incidentes
-- Dinero o avisos que no cuadran con una orden y que una persona debe revisar. Solo se agrega. Sin llave
-- foránea a propósito, como lesson_playback_log, para que borrar una cuenta no choque con el freno de borrado
-- ni arrastre la evidencia. El detalle lleva ids de Stripe y montos, nunca correos ni nombres
create table if not exists public.order_incidents (
  id bigint generated always as identity primary key,
  order_id uuid not null,
  kind text not null check (kind in (
    'amount_mismatch',    -- entró un monto o una moneda distinta a la de la orden. No se pagó
    'paid_after_close',   -- entró dinero a una orden ya cerrada. Hay que reembolsar a mano
    'duplicate_payment',  -- un segundo cobro distinto para una orden ya pagada. Hay que reembolsar a mano
    'intent_conflict',    -- el cobro ya pertenece a otra orden
    'partial_refund',     -- reembolso parcial. No quita el acceso
    'partial_chargeback', -- contracargo parcial perdido. No quita el acceso
    'extra_payment_reversed' -- se reembolsó o se perdió la disputa de un cobro que no es el que pagó la orden
  )),
  detail jsonb not null default '{}'::jsonb
    check (jsonb_typeof(detail) = 'object' and char_length(detail::text) <= 2000),
  created_at timestamptz not null default now()
);
create index if not exists order_incidents_order on public.order_incidents (order_id);
-- Un mismo aviso de Stripe deja un solo incidente de cada tipo, aunque llegue repetido
create unique index if not exists order_incidents_one_per_event
  on public.order_incidents (order_id, kind, (detail ->> 'event_id'))
  where detail ->> 'event_id' is not null;

create or replace function public.order_incidents_append_only() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  raise exception 'Los incidentes de órdenes solo se agregan' using errcode = '42501';
end;
$$;
drop trigger if exists order_incidents_append_only on public.order_incidents;
create trigger order_incidents_append_only before update or delete on public.order_incidents
  for each row execute function public.order_incidents_append_only();
drop trigger if exists order_incidents_no_truncate on public.order_incidents;
create trigger order_incidents_no_truncate before truncate on public.order_incidents
  for each statement execute function public.order_incidents_append_only();

alter table public.order_incidents enable row level security;
revoke all on public.order_incidents from public, anon, authenticated, service_role;
grant select on public.order_incidents to authenticated;
drop policy if exists order_incidents_select on public.order_incidents;
create policy order_incidents_select on public.order_incidents for select to authenticated
  using (public.is_admin());

create or replace function public.record_order_incident(
  p_order uuid, p_kind text, p_detail jsonb default '{}'::jsonb
) returns bigint
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_id bigint;
begin
  if not exists (select 1 from public.orders where id = p_order) then
    raise exception 'La orden no existe' using errcode = '22023';
  end if;
  insert into public.order_incidents (order_id, kind, detail)
    values (p_order, p_kind, coalesce(p_detail, '{}'::jsonb))
    on conflict do nothing
    returning id into v_id;
  return v_id;
end;
$$;

-- ===================================================================== Enganches
-- Vacíos a propósito. E2 (comisión) y E3 (créditos) redefinen el primero. B2, E2 y E3 el segundo. Se llaman
-- en cada aviso, también en los repetidos, así que lo que pongan aquí debe ser idempotente
create or replace function public.order_paid_effects(p_order uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  null;
end;
$$;

create or replace function public.order_reversed_effects(p_order uuid, p_reason text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  null;
end;
$$;

-- ===================================================================== Abrir la orden
-- Devuelve jsonb. Con ok falso trae solo reason
--   unavailable   el producto no existe, no es visible, es un plan, o su clase, bloque o materia (o un padre)
--                 no está publicado
--   no_price      no hay precio vigente de un solo pago
--   already_owned el alumno ya tiene un acceso vigente que cubre el producto (el mismo alcance o uno más
--                 amplio, también todos los cursos), salvo dentro de la ventana de renovación anticipada
--   pending_overlap el alumno tiene otra orden pendiente, ya con sesión en Stripe, que cubre este producto o
--                   que él cubre. Una sin sesión no estorba, se cierra como cancelada
-- Con ok verdadero trae order_id, method, title, charged_mxn, amount_cents (en centavos, exacto), expires_at,
-- checkout_session_id y existing. existing verdadero es una orden pendiente que ya había. Si esa orden aún no
-- tiene sesión de Stripe, se le pone el método pedido, porque nada de ella está en Stripe todavía. Si ya tiene
-- sesión, el método y la sesión se quedan como están y la Edge Function decide qué hacer leyendo Stripe. Esta
-- función nunca cierra una orden
create or replace function public.open_course_order(p_user uuid, p_product uuid, p_method text)
returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_product public.products%rowtype;
  v_title text;
  v_l uuid;
  v_b uuid;
  v_s uuid;
  v_price uuid;
  v_amount numeric(10, 2);
  v_window integer;
  v_order public.orders%rowtype;
  v_id uuid;
  v_open boolean;
  v_other record;
begin
  if p_user is null or p_product is null or p_method is null or p_method not in ('card', 'oxxo', 'spei') then
    raise exception 'Faltan datos de la compra' using errcode = '22023';
  end if;
  if not exists (select 1 from auth.users where id = p_user) then
    raise exception 'La cuenta no existe' using errcode = '22023';
  end if;
  -- Las llamadas del mismo alumno se turnan, también las de productos distintos. Así no chocan con el índice
  -- de orden pendiente única ni se cuelan dos compras que se traslapan (una materia y una clase suya)
  perform pg_advisory_xact_lock(hashtextextended('course-order:' || p_user::text, 0));

  select * into v_product from public.products where id = p_product;
  if not found or not v_product.visible or v_product.kind = 'plan' then
    return jsonb_build_object('ok', false, 'reason', 'unavailable');
  end if;
  if v_product.kind = 'lesson' then
    select l.title, l.id, b.id, s.id into v_title, v_l, v_b, v_s
      from public.lessons l
      join public.blocks b on b.id = l.block_id
      join public.subjects s on s.id = b.subject_id
      where l.id = v_product.lesson_id and l.status = 'published' and b.status = 'published'
        and s.status = 'published';
  elsif v_product.kind = 'block' then
    select b.title, null::uuid, b.id, s.id into v_title, v_l, v_b, v_s
      from public.blocks b
      join public.subjects s on s.id = b.subject_id
      where b.id = v_product.block_id and b.status = 'published' and s.status = 'published';
  else
    select s.title, null::uuid, null::uuid, s.id into v_title, v_l, v_b, v_s
      from public.subjects s
      where s.id = v_product.subject_id and s.status = 'published';
  end if;
  if v_title is null then
    return jsonb_build_object('ok', false, 'reason', 'unavailable');
  end if;

  select c.id, c.amount_mxn into v_price, v_amount
    from public.current_product_prices c where c.product_id = p_product and c.billing = 'one_time';
  if v_price is null then
    return jsonb_build_object('ok', false, 'reason', 'no_price');
  end if;

  begin
    select least(greatest((value ->> 'renewalWindowDays')::integer, 0), 365) into v_window
      from public.platform_settings where key = 'course_checkout';
  exception when others then
    v_window := 0;
  end;
  v_window := coalesce(v_window, 0);

  if exists (
    select 1 from public.access_grants g
    where g.user_id = p_user and g.revoked_at is null and g.starts_at <= now()
      and g.ends_at > now() + make_interval(days => v_window)
      and (
        g.scope = 'all_courses'
        or (g.scope = 'subject' and g.subject_id = v_s)
        or (g.scope = 'block' and v_b is not null and g.block_id = v_b)
        or (g.scope = 'lesson' and v_l is not null and g.lesson_id = v_l)
      )
  ) then
    return jsonb_build_object('ok', false, 'reason', 'already_owned');
  end if;

  select * into v_order from public.orders
    where user_id = p_user and product_id = p_product and status = 'pending';
  v_open := found;
  -- Una orden pendiente sin sesión no tiene nada en Stripe. Si el admin ya cambió el precio, se cierra y se abre
  -- otra con el vigente. No es un reloj propio, no hay nada que Stripe pueda cobrar con el precio viejo
  if v_open and v_order.checkout_session_id is null and v_order.price_id is distinct from v_price then
    update public.orders set status = 'canceled' where id = v_order.id and status = 'pending';
    v_open := false;
  end if;
  if v_open then
    if v_order.checkout_session_id is null and v_order.method is distinct from p_method then
      update public.orders set method = p_method where id = v_order.id returning * into v_order;
    end if;
    return jsonb_build_object(
      'ok', true, 'existing', true, 'order_id', v_order.id, 'checkout_session_id', v_order.checkout_session_id,
      'method', v_order.method, 'expires_at', v_order.expires_at, 'charged_mxn', v_order.charged_mxn,
      'amount_cents', (v_order.charged_mxn * 100)::bigint, 'title', v_title);
  end if;

  -- Otra orden pendiente del mismo alumno que cubre esta compra o que esta compra cubre (una materia pendiente y
  -- una clase de esa materia). Pagar las dos sería pagar dos veces lo mismo. Si la otra no tiene sesión no hay
  -- nada en Stripe que se pueda cobrar (Stripe falló al crearla o el alumno se fue antes), así que se cierra
  -- como cancelada y no estorba. Si tiene sesión solo la cierra Stripe, y esta compra espera
  for v_other in
    select o.id, o.checkout_session_id from public.orders o
    join public.products p2 on p2.id = o.product_id
    left join public.lessons l2 on l2.id = p2.lesson_id
    left join public.blocks b2 on b2.id = coalesce(p2.block_id, l2.block_id)
    left join public.subjects s2 on s2.id = coalesce(p2.subject_id, b2.subject_id)
    where o.user_id = p_user and o.status = 'pending' and o.product_id <> p_product and s2.id = v_s
      and (
        p2.kind = 'subject' or v_product.kind = 'subject'
        or (b2.id = v_b and (p2.kind = 'block' or v_product.kind = 'block' or l2.id = v_l))
      )
    order by (o.checkout_session_id is null), o.created_at
  loop
    if v_other.checkout_session_id is not null then
      return jsonb_build_object('ok', false, 'reason', 'pending_overlap');
    end if;
    update public.orders set status = 'canceled' where id = v_other.id and status = 'pending';
  end loop;

  insert into public.orders (
    user_id, product_id, price_id, list_price_mxn, credits_applied_mxn, charged_mxn, method, status, provider
  ) values (
    p_user, p_product, v_price, v_amount, 0, v_amount, p_method, 'pending', 'stripe'
  ) returning id into v_id;
  return jsonb_build_object(
    'ok', true, 'existing', false, 'order_id', v_id, 'checkout_session_id', null, 'method', p_method,
    'expires_at', null, 'charged_mxn', v_amount, 'amount_cents', (v_amount * 100)::bigint, 'title', v_title);
end;
$$;

-- ===================================================================== Ligar la sesión de Stripe
-- Guarda la sesión y su vencimiento en una orden pendiente. Se puede repetir con la misma sesión para
-- actualizar el vencimiento (la ficha de OXXO vence después que la sesión). p_expires_at null deja el que hay.
-- Una orden ya ligada a otra sesión no cambia. Devuelve false si la orden ya no está pendiente o si es de otra
-- sesión. Lanza 22023 si la orden no existe
create or replace function public.attach_checkout_session(p_order uuid, p_session text, p_expires_at timestamptz)
returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_rows integer;
begin
  if p_session is null or p_session !~ '^cs_[A-Za-z0-9_]{1,250}$' then
    raise exception 'La sesión de pago no es válida' using errcode = '22023';
  end if;
  perform 1 from public.orders o where o.id = p_order for no key update;
  if not found then
    raise exception 'La orden no existe' using errcode = '22023';
  end if;
  update public.orders
    set checkout_session_id = p_session, expires_at = coalesce(p_expires_at, expires_at)
    where id = p_order and status = 'pending'
      and (checkout_session_id is null or checkout_session_id = p_session);
  get diagnostics v_rows = row_count;
  return v_rows > 0;
end;
$$;

-- ===================================================================== Cerrar por lo que dijo Stripe
-- Cierra una orden pendiente (fallida, vencida o cancelada) solo si el aviso es de SU sesión. Una sesión
-- vieja que Stripe avisa tarde no cierra la orden que ya tiene otra sesión viva. false si no se cerró.
-- Lanza 22023 si la orden no existe
create or replace function public.close_course_order_for_session(p_order uuid, p_session text, p_status text)
returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform 1 from public.orders o where o.id = p_order for no key update;
  if not found then
    raise exception 'La orden no existe' using errcode = '22023';
  end if;
  if exists (
    select 1 from public.orders o
    where o.id = p_order and o.checkout_session_id is not null and o.checkout_session_id is distinct from p_session
  ) then
    return false;
  end if;
  return public.close_pending_order(p_order, p_status);
end;
$$;

-- ===================================================================== El aviso de pago
-- Todo en una transacción. p_event_id y p_payload (sin datos del pagador) son opcionales. Con p_event_id el
-- aviso se registra en payment_webhook_events en la misma transacción, y uno repetido contesta duplicate sin
-- tocar nada. Devuelve jsonb con status
--   paid, already_paid  la orden está pagada. Con grant_state granted o existing (o revoked si el acceso ya se
--                       quitó, y entonces no se llama al enganche). SIEMPRE se llama a grant_for_order, porque
--                       un intento anterior pudo morir entre marcar la orden y dar el acceso
--   amount_mismatch     el monto o la moneda no son los de la orden. No se paga y queda un incidente
--   closed              entró dinero a una orden cerrada. No se revive. Queda el incidente paid_after_close
--   refunded, disputed  el reembolso o el contracargo llegó antes. No se paga ni se da acceso
--   intent_conflict     el cobro ya es de otra orden. Queda un incidente
--   duplicate           el mismo aviso ya se aplicó
-- Lanza 22023 si la orden no existe. Solo la llave de servicio
create or replace function public.settle_course_order(
  p_order uuid, p_paid_at timestamptz, p_payment_intent text, p_amount_cents bigint, p_currency text,
  p_event_id text default null, p_payload jsonb default null
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_order public.orders%rowtype;
  v_status text;
  v_expected bigint;
  v_event jsonb;
  v_grant_id uuid;
  v_grant_state text;
  v_result jsonb;
begin
  if p_event_id is not null and not public.billing_register_event('stripe', p_event_id, p_payload) then
    return jsonb_build_object('status', 'duplicate');
  end if;
  select * into v_order from public.orders where id = p_order for no key update;
  if not found then
    raise exception 'La orden no existe' using errcode = '22023';
  end if;
  v_event := case when p_event_id is null then '{}'::jsonb else jsonb_build_object('event_id', p_event_id) end;
  v_expected := (v_order.charged_mxn * 100)::bigint;

  if p_amount_cents is distinct from v_expected or lower(coalesce(p_currency, '')) <> 'mxn' then
    perform public.record_order_incident(p_order, 'amount_mismatch', v_event || jsonb_build_object(
      'expected_cents', v_expected, 'received_cents', p_amount_cents,
      'currency', lower(left(coalesce(p_currency, ''), 8)), 'payment_intent', left(p_payment_intent, 80)));
    v_result := jsonb_build_object('status', 'amount_mismatch');
  else
    begin
      v_status := public.mark_order_paid(p_order, p_paid_at, p_payment_intent);
    exception when unique_violation then
      v_status := 'intent_conflict';
    end;

    if v_status in ('paid', 'already_paid') then
      select * into v_order from public.orders where id = p_order;
      -- Un segundo cobro distinto para una orden ya pagada es dinero de más. Se anota y el primero se queda
      if v_status = 'already_paid' and p_payment_intent is not null and v_order.payment_intent_id is not null
         and v_order.payment_intent_id <> p_payment_intent then
        perform public.record_order_incident(p_order, 'duplicate_payment', v_event || jsonb_build_object(
          'payment_intent', left(p_payment_intent, 80), 'first_payment_intent', left(v_order.payment_intent_id, 80)));
      else
        insert into public.payments (
          user_id, provider, provider_payment_id, amount_mxn, status, purpose, method, payment_intent_id,
          paid_at, order_id
        ) values (
          v_order.user_id, 'stripe', coalesce(v_order.payment_intent_id, 'order-' || v_order.id::text),
          v_order.charged_mxn, 'paid', 'course', v_order.method, v_order.payment_intent_id,
          v_order.paid_at, v_order.id
        ) on conflict (provider, provider_payment_id) do nothing;
      end if;
      select g.grant_id, g.state into v_grant_id, v_grant_state from public.grant_for_order(p_order) as g;
      if v_grant_state <> 'revoked' then
        perform public.order_paid_effects(p_order);
      end if;
      v_result := jsonb_build_object('status', v_status, 'grant_state', v_grant_state);
    elsif v_status = 'closed' then
      perform public.record_order_incident(p_order, 'paid_after_close', v_event || jsonb_build_object(
        'order_status', v_order.status, 'payment_intent', left(p_payment_intent, 80), 'amount_cents', p_amount_cents));
      v_result := jsonb_build_object('status', 'closed');
    elsif v_status = 'intent_conflict' then
      perform public.record_order_incident(p_order, 'intent_conflict', v_event || jsonb_build_object(
        'payment_intent', left(p_payment_intent, 80)));
      v_result := jsonb_build_object('status', 'intent_conflict');
    else
      v_result := jsonb_build_object('status', v_status);
    end if;
  end if;

  if p_event_id is not null then
    perform public.billing_event_done('stripe', p_event_id, v_result ->> 'status');
  end if;
  return v_result;
end;
$$;

-- ===================================================================== Reembolso y contracargo
-- p_reason es refund o chargeback. Quita el acceso de la orden (revoke_for_order, que deja la orden refunded
-- o disputed aunque estuviera pendiente o cerrada, así un reembolso que llega antes del aviso de pago la deja
-- sin poder pagarse), marca refunded el cobro de payments y llama al enganche order_reversed_effects. Se puede
-- repetir. Con p_event_id el aviso se registra en la misma transacción y uno repetido contesta duplicate.
-- p_payment_intent es el cobro reembolsado o disputado. Si la orden ya tiene otro cobro, no se toca nada y queda
-- un incidente extra_payment_reversed. Devuelve jsonb con status (el de la orden) y revoked (cuántos accesos quitó). Lanza 22023 si la orden no
-- existe. Solo la llave de servicio
-- La primera versión no recibía el cobro. Se quita para que no quede viva junto a la nueva
drop function if exists public.reverse_course_order(uuid, text, text, jsonb);
create or replace function public.reverse_course_order(
  p_order uuid, p_reason text, p_event_id text default null, p_payload jsonb default null,
  p_payment_intent text default null
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_revoked integer;
  v_status text;
  v_order public.orders%rowtype;
begin
  if p_reason is null or p_reason not in ('refund', 'chargeback') then
    raise exception 'El motivo debe ser refund o chargeback' using errcode = '22023';
  end if;
  if p_event_id is not null and not public.billing_register_event('stripe', p_event_id, p_payload) then
    return jsonb_build_object('status', 'duplicate');
  end if;
  select * into v_order from public.orders where id = p_order for no key update;
  if not found then
    raise exception 'La orden no existe' using errcode = '22023';
  end if;
  -- Un cobro que no es el que pagó la orden (un segundo cobro ya anotado como duplicate_payment) no quita el
  -- acceso pagado con el primero. Solo deja un incidente. Con la orden aún sin cobro, o sin saber el cobro, sí revoca
  if p_payment_intent is not null and v_order.payment_intent_id is not null
     and v_order.payment_intent_id <> p_payment_intent then
    perform public.record_order_incident(p_order, 'extra_payment_reversed', jsonb_build_object(
      'event_id', p_event_id, 'reason', p_reason, 'payment_intent', left(p_payment_intent, 80),
      'order_payment_intent', left(v_order.payment_intent_id, 80)));
    if p_event_id is not null then
      perform public.billing_event_done('stripe', p_event_id, v_order.status);
    end if;
    return jsonb_build_object('status', v_order.status, 'revoked', 0, 'extra', true);
  end if;
  v_revoked := public.revoke_for_order(p_order, p_reason, null);
  update public.payments
    set status = 'refunded', refunded_at = coalesce(refunded_at, now())
    where order_id = p_order and status = 'paid';
  perform public.order_reversed_effects(p_order, p_reason);
  select o.status into v_status from public.orders o where o.id = p_order;
  if p_event_id is not null then
    perform public.billing_event_done('stripe', p_event_id, v_status);
  end if;
  return jsonb_build_object('status', v_status, 'revoked', v_revoked);
end;
$$;

-- ===================================================================== Buscar la orden de un cobro
-- {order_id, amount_cents} de la orden que se pagó con ese cobro de Stripe, o null. Los avisos de reembolso y
-- de disputa traen el cobro y no la orden
create or replace function public.course_order_of_intent(p_intent text) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('order_id', o.id, 'amount_cents', (o.charged_mxn * 100)::bigint)
  from public.orders o
  where o.provider = 'stripe' and o.payment_intent_id = p_intent
$$;

-- ===================================================================== Lectura del alumno
-- El estado de una orden propia, para la pantalla de resultado. Con sesión y desde el dispositivo activo. Un
-- renglón, o ninguno si la orden no es suya. has_access dice si ya hay un acceso vigente de esa orden
create or replace function public.my_order_status(p_order uuid)
returns table (
  id uuid, status text, method text, title text, charged_mxn numeric, paid_at timestamptz,
  expires_at timestamptz, has_access boolean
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
    select o.id, o.status, o.method, coalesce(ls.title, bk.title, sj.title), o.charged_mxn::numeric, o.paid_at,
      o.expires_at,
      exists (
        select 1 from public.access_grants g
        where g.order_id = o.id and g.revoked_at is null and g.starts_at <= now() and g.ends_at > now()
      )
    from public.orders o
    join public.products p on p.id = o.product_id
    left join public.lessons ls on ls.id = p.lesson_id
    left join public.blocks bk on bk.id = p.block_id
    left join public.subjects sj on sj.id = p.subject_id
    where o.id = p_order and o.user_id = v_user;
end;
$$;

-- ===================================================================== Permisos de las funciones
-- Del servidor. Los enganches los llaman las otras funciones como dueño, y nadie más
revoke all on function public.open_course_order(uuid, uuid, text) from public, anon, authenticated, service_role;
grant execute on function public.open_course_order(uuid, uuid, text) to service_role;
revoke all on function public.attach_checkout_session(uuid, text, timestamptz)
  from public, anon, authenticated, service_role;
grant execute on function public.attach_checkout_session(uuid, text, timestamptz) to service_role;
revoke all on function public.close_course_order_for_session(uuid, text, text)
  from public, anon, authenticated, service_role;
grant execute on function public.close_course_order_for_session(uuid, text, text) to service_role;
revoke all on function public.settle_course_order(uuid, timestamptz, text, bigint, text, text, jsonb)
  from public, anon, authenticated, service_role;
grant execute on function public.settle_course_order(uuid, timestamptz, text, bigint, text, text, jsonb)
  to service_role;
revoke all on function public.reverse_course_order(uuid, text, text, jsonb, text)
  from public, anon, authenticated, service_role;
grant execute on function public.reverse_course_order(uuid, text, text, jsonb, text) to service_role;
revoke all on function public.course_order_of_intent(text) from public, anon, authenticated, service_role;
grant execute on function public.course_order_of_intent(text) to service_role;
revoke all on function public.record_order_incident(uuid, text, jsonb) from public, anon, authenticated, service_role;
grant execute on function public.record_order_incident(uuid, text, jsonb) to service_role;
revoke all on function public.order_paid_effects(uuid) from public, anon, authenticated, service_role;
revoke all on function public.order_reversed_effects(uuid, text) from public, anon, authenticated, service_role;
revoke all on function public.order_incidents_append_only() from public, anon, authenticated, service_role;
-- Del alumno, con sesión y dispositivo activo
revoke all on function public.my_order_status(uuid) from public, anon, authenticated, service_role;
grant execute on function public.my_order_status(uuid) to authenticated;

-- Comprobación
select
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('open_course_order', 'attach_checkout_session',
      'settle_course_order', 'reverse_course_order', 'close_course_order_for_session',
      'course_order_of_intent', 'record_order_incident', 'order_paid_effects', 'order_reversed_effects',
      'my_order_status')) as funciones_nuevas,
  has_function_privilege('authenticated', 'public.settle_course_order(uuid, timestamptz, text, bigint, text, text, jsonb)', 'execute')
    or has_function_privilege('anon', 'public.open_course_order(uuid, uuid, text)', 'execute') as la_api_paga_o_abre,
  has_function_privilege('service_role', 'public.settle_course_order(uuid, timestamptz, text, bigint, text, text, jsonb)', 'execute') as el_servidor_liquida,
  has_table_privilege('authenticated', 'public.order_incidents', 'insert,update,delete') as sesion_escribe_incidentes;
