-- Carrito de cursos cobrado con Mercado Pago (Checkout Pro). Hasta hoy una compra del carrito (course_checkouts y sus
-- órdenes hijas, 20270102000002_course_cart.sql) solo se cobraba con Stripe (tarjeta, OXXO o SPEI). Se agrega Mercado
-- Pago como otra forma de pago del carrito. Dentro de Mercado Pago el alumno elige tarjeta, OXXO, SPEI o saldo, y la
-- compra solo guarda mercadopago
--
-- Nombres fijos, los mismos en la base, en las Edge Functions y en la app
--   - La forma de pago mercadopago y el proveedor mercadopago, en course_checkouts y en orders. Siempre
--     provider = 'mercadopago' si y solo si method = 'mercadopago'
--   - La bandera courseMercadoPago de platform_settings, clave feature_flags. Nace apagada por ausencia, igual que
--     las demás, y el servidor la lee con billing_flag('courseMercadoPago')
--   - En una compra de Mercado Pago checkout_session_id guarda el id de la preferencia de Checkout Pro (dígitos, guion
--     y letras, números o guiones) y payment_intent_id el id del pago (solo dígitos)
--
-- Qué agrega
--   - Las reglas de method y provider de course_checkouts y de orders aceptan mercadopago. Una regla nueva en cada
--     tabla pide que los dos vayan juntos. Las filas que ya existen son de Stripe con card, oxxo o spei (o una orden
--     sin método), así que se cumplen al agregarlas
--   - note_mercadopago_cart_pending. La ficha de OXXO o la transferencia de una compra de Mercado Pago quedó
--     pendiente. Alarga el vencimiento de la compra y de sus hijas pendientes hasta el de la ficha, nunca lo acorta
--   - close_mercadopago_cart. Cierra una compra pendiente de Mercado Pago y sus hijas pendientes (el pago se canceló y
--     no queda otro vivo) con course_cart_close
--   - course_checkout_summary. La compra con su proveedor, su preferencia, su pago, su vencimiento y sus hijas, para el
--     aviso de Mercado Pago
--   - Redefine, con el mismo nombre y los mismos argumentos, a partir de la versión viva del proyecto (la de
--     20270102000002_course_cart.sql, la de reverse_course_order de 20261214000001_course_checkout.sql y la de
--     admin_resolve_course_refund de 20261221000001_course_refunds.sql)
--       open_course_checkout        acepta mercadopago solo con la bandera prendida (si no, not_configured antes de
--                                   todo). La compra y sus hijas nacen con el proveedor que toca. Una compra reusable sin
--                                   sesión de otro proveedor se cancela y se abre otra. Con sesión de otro proveedor
--                                   contesta pending_overlap. Una compra de Mercado Pago con sesión cuyo vencimiento
--                                   pasó hace más de una hora se cierra como expired en lugar de estorbar, porque
--                                   Mercado Pago no avisa cuando vence una preferencia sin pago. El tope de OXXO sigue
--                                   solo para oxxo
--       attach_cart_session         acepta el id de la preferencia en una compra de Mercado Pago. Una compra de Stripe
--                                   sigue aceptando solo la sesión cs_
--       settle_course_checkout      registra el aviso y escribe payments con el proveedor de la compra. El cobro de
--                                   otra compra u orden se busca solo entre las del mismo proveedor
--       reverse_course_checkout     registra el aviso con el proveedor de la compra
--       reverse_course_order        registra el aviso con el proveedor de la orden
--       admin_resolve_course_refund una orden de Mercado Pago se devuelve por transferencia (payout transfer). El admin
--                                   la devuelve desde el panel de Mercado Pago y anota la referencia en Studiare
--     Con Stripe todo sigue igual. La única diferencia es que una compra u orden que no existe contesta 22023 antes de
--     registrar el aviso, porque hay que leer su proveedor primero (antes, un aviso repetido de una compra que ya no
--     existe contestaba duplicate). Para la Edge Function las dos respuestas terminan igual, sin reintento
--
-- Es idempotente y solo agrega o redefine. No edita las migraciones anteriores. Se corre después de
-- 20270108000001_waitlist_early_code.sql

-- ===================================================================== Las reglas de las tablas
-- La compra del carrito. Los nombres son los que Postgres dio a las reglas de 20270102000002
alter table public.course_checkouts drop constraint if exists course_checkouts_method_check;
alter table public.course_checkouts add constraint course_checkouts_method_check
  check (method in ('card', 'oxxo', 'spei', 'mercadopago'));
alter table public.course_checkouts drop constraint if exists course_checkouts_provider_check;
alter table public.course_checkouts add constraint course_checkouts_provider_check
  check (provider in ('stripe', 'mercadopago'));
alter table public.course_checkouts drop constraint if exists course_checkouts_provider_method;
alter table public.course_checkouts add constraint course_checkouts_provider_method
  check ((provider = 'mercadopago') = (method = 'mercadopago'));

-- Las órdenes. method puede ir vacío en una orden vieja, que cuenta como no Mercado Pago
alter table public.orders drop constraint if exists orders_method_check;
alter table public.orders add constraint orders_method_check
  check (method in ('card', 'oxxo', 'spei', 'mercadopago'));
alter table public.orders drop constraint if exists orders_provider_check;
alter table public.orders add constraint orders_provider_check
  check (provider in ('stripe', 'mercadopago'));
alter table public.orders drop constraint if exists orders_provider_method;
alter table public.orders add constraint orders_provider_method
  check ((provider = 'mercadopago') = coalesce(method = 'mercadopago', false));

-- ===================================================================== Abrir la compra
-- La de 20270102000002 con el proveedor. Lo nuevo
--   - mercadopago con la bandera apagada contesta not_configured antes de todo
--   - la compra y sus hijas nacen con provider mercadopago si method es mercadopago, y stripe si no
--   - la compra reusable (mismo alumno, mismos productos y mismo cupón) de otro proveedor no se reusa. Sin sesión se
--     cancela y se abre otra. Con sesión contesta pending_overlap
--   - una compra de Mercado Pago con sesión cuyo expires_at pasó hace más de una hora ya no se cobra. Se cierra como
--     expired, sea la reusable o una que se traslapa, en lugar de reusarla o de contestar pending_overlap
-- Lo demás, incluido todo lo de Stripe, no cambia
create or replace function public.open_course_checkout(
  p_user uuid, p_products uuid[], p_method text, p_coupon text default null, p_expected_cents bigint default null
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
begin
  -- Mercado Pago solo con su bandera prendida. Antes de cualquier otra cosa, para no tocar nada
  if p_method = 'mercadopago' and public.billing_flag('courseMercadoPago') is not true then
    return jsonb_build_object('ok', false, 'reason', 'not_configured');
  end if;
  if p_user is null or p_method is null or p_method not in ('card', 'oxxo', 'spei', 'mercadopago')
     or p_expected_cents is null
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

  if v_code is null or v_coupon is not null then
    select c.* into v_existing from public.course_checkouts c
      where c.user_id = p_user and c.status = 'pending' and c.coupon_id is not distinct from v_coupon
        and array(select o.product_id from public.orders o where o.checkout_id = c.id order by 1) = v_set
      order by c.created_at desc
      limit 1
      for update;
  end if;
  if v_existing.id is not null and v_existing.provider = 'mercadopago' and v_existing.checkout_session_id is not null
     and v_existing.expires_at < now() - interval '1 hour' then
    -- Lo nuevo. Una preferencia de Mercado Pago vencida hace más de una hora y sin ficha viva (una ficha pendiente
    -- alarga expires_at con note_mercadopago_cart_pending). Se cierra y se sigue como si no hubiera compra que reusar
    perform public.course_cart_close(v_existing.id, 'expired');
  elsif v_existing.id is not null and v_existing.provider is distinct from v_provider then
    -- Lo nuevo. La compra reusable es de otro proveedor. Con sesión el alumno puede estar pagando allá y esta compra
    -- espera. Sin sesión no hay nada que cobrar y se cancela para abrir otra con el proveedor nuevo
    if v_existing.checkout_session_id is not null then
      return jsonb_build_object('ok', false, 'reason', 'pending_overlap');
    end if;
    perform public.course_cart_close(v_existing.id, 'canceled');
  elsif v_existing.id is not null then
    if v_existing.checkout_session_id is not null then
      if (v_existing.charged_total_mxn * 100)::bigint <> p_expected_cents then
        return jsonb_build_object('ok', false, 'reason', 'price_changed',
          'amount_cents', (v_existing.charged_total_mxn * 100)::bigint);
      end if;
      return public.course_checkout_json(v_existing.id, true);
    end if;
    v_lines := public.course_cart_lines(p_user, p_products, v_code, v_existing.id);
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

  -- Otra orden pendiente del alumno que se traslapa con algo del carrito. Pagar las dos sería pagar dos veces lo
  -- mismo. Con sesión solo la cierra Stripe y esta compra espera. Sin sesión no hay nada que cobrar y se cancela
  for v_other in
    select o.id, o.checkout_id, coalesce(c.checkout_session_id, o.checkout_session_id) as session_id,
      c.provider as checkout_provider, c.expires_at as checkout_expires_at
    from public.orders o
    left join public.course_checkouts c on c.id = o.checkout_id
    where o.user_id = p_user and o.status = 'pending'
      and exists (select 1 from unnest(v_set) as x(pid) where public.course_products_overlap(x.pid, o.product_id))
    order by (coalesce(c.checkout_session_id, o.checkout_session_id) is null), o.created_at
  loop
    -- Lo nuevo. Una compra de Mercado Pago con sesión vencida hace más de una hora se cierra como expired en lugar de
    -- contestar pending_overlap
    if v_other.session_id is not null and v_other.checkout_provider = 'mercadopago'
       and v_other.checkout_expires_at < now() - interval '1 hour' then
      perform public.course_cart_close(v_other.checkout_id, 'expired');
      continue;
    end if;
    if v_other.session_id is not null then
      return jsonb_build_object('ok', false, 'reason', 'pending_overlap');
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
  if not (v_lines ->> 'ok')::boolean then
    return public.coupon_student_answer(p_user, v_lines);
  end if;
  if p_method = 'oxxo' and v_oxxo is not null and (v_lines ->> 'charged_total_mxn')::numeric > v_oxxo then
    return jsonb_build_object('ok', false, 'reason', 'method_limit', 'oxxo_max_mxn', v_oxxo);
  end if;
  if (v_lines ->> 'amount_cents')::bigint <> p_expected_cents then
    return jsonb_build_object('ok', false, 'reason', 'price_changed', 'amount_cents', (v_lines ->> 'amount_cents')::bigint);
  end if;

  insert into public.course_checkouts (
    user_id, method, provider, coupon_id, list_total_mxn, discount_total_mxn, charged_total_mxn
  ) values (
    p_user, p_method, v_provider, (v_lines ->> 'coupon_id')::uuid, (v_lines ->> 'list_total_mxn')::numeric,
    (v_lines ->> 'discount_total_mxn')::numeric, (v_lines ->> 'charged_total_mxn')::numeric
  ) returning id into v_id;
  for v_line in select l from jsonb_array_elements(v_lines -> 'lines') as l loop
    insert into public.orders (
      user_id, product_id, price_id, list_price_mxn, credits_applied_mxn, discount_mxn, charged_mxn, method, status,
      provider, checkout_id, coupon_id
    ) values (
      p_user, (v_line ->> 'product_id')::uuid, (v_line ->> 'price_id')::uuid, (v_line ->> 'list_mxn')::numeric, 0,
      (v_line ->> 'discount_mxn')::numeric, (v_line ->> 'charged_mxn')::numeric, p_method, 'pending', v_provider, v_id,
      case when (v_line ->> 'discount_mxn')::numeric > 0 then (v_lines ->> 'coupon_id')::uuid end
    ) returning id into v_order;
  end loop;
  return public.course_checkout_json(v_id, false);
end;
$$;

-- ===================================================================== Ligar la sesión o la preferencia
-- La de 20270102000002 con la preferencia de Mercado Pago. Una sesión con ninguna de las dos formas sigue dando 22023
-- antes de buscar la compra. Después, cada compra solo acepta la forma de su proveedor. La sesión de Checkout de Stripe
-- empieza con cs_. La preferencia de Checkout Pro es dígitos, guion y letras, números o guiones. El vencimiento se
-- copia a las hijas. Lanza 22023 si no existe
create or replace function public.attach_cart_session(p_checkout uuid, p_session text, p_expires_at timestamptz)
returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_rows integer;
  v_provider text;
  v_stripe constant text := '^cs_[A-Za-z0-9_]{1,250}$';
  v_mercadopago constant text := '^[0-9]{1,30}-[A-Za-z0-9-]{1,220}$';
begin
  if p_session is null or (p_session !~ v_stripe and p_session !~ v_mercadopago) then
    raise exception 'La sesión de pago no es válida' using errcode = '22023';
  end if;
  select c.provider into v_provider from public.course_checkouts c where c.id = p_checkout for update;
  if not found then
    raise exception 'La compra no existe' using errcode = '22023';
  end if;
  if (v_provider = 'stripe' and p_session !~ v_stripe)
     or (v_provider = 'mercadopago' and p_session !~ v_mercadopago) then
    raise exception 'La sesión de pago no es válida' using errcode = '22023';
  end if;
  update public.course_checkouts
    set checkout_session_id = p_session, expires_at = coalesce(p_expires_at, expires_at)
    where id = p_checkout and status = 'pending'
      and (checkout_session_id is null or checkout_session_id = p_session);
  get diagnostics v_rows = row_count;
  if v_rows > 0 and p_expires_at is not null then
    update public.orders set expires_at = p_expires_at where checkout_id = p_checkout and status = 'pending';
  end if;
  return v_rows > 0;
end;
$$;

-- ===================================================================== El aviso de pago
-- La de 20270102000002 con el proveedor de la compra. Se lee antes de registrar el aviso, porque cada proveedor lleva
-- sus propios ids de aviso (payment_webhook_events es única por proveedor y evento). El renglón de payments lleva el
-- proveedor de la compra y el cobro de otra compra u orden se busca solo entre las del mismo proveedor. Lo demás no
-- cambia. status como en B1 (paid, already_paid, amount_mismatch, closed, intent_conflict, duplicate). Lanza 22023 si
-- no existe. Solo el servidor
create or replace function public.settle_course_checkout(
  p_checkout uuid, p_paid_at timestamptz, p_payment_intent text, p_amount_cents bigint, p_currency text,
  p_event_id text default null, p_payload jsonb default null
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v public.course_checkouts%rowtype;
  v_coupon public.coupons%rowtype;
  v_order public.orders%rowtype;
  v_provider text;
  v_first uuid;
  v_expected bigint;
  v_event jsonb;
  v_status text;
  v_child text;
  v_state text;
  v_paid integer := 0;
  v_used bigint;
  v_mine bigint;
  v_result jsonb;
  r record;
begin
  select c.provider into v_provider from public.course_checkouts c where c.id = p_checkout;
  if not found then
    raise exception 'La compra no existe' using errcode = '22023';
  end if;
  if p_event_id is not null and not public.billing_register_event(v_provider, p_event_id, p_payload) then
    return jsonb_build_object('status', 'duplicate');
  end if;
  select * into v from public.course_checkouts where id = p_checkout for update;
  if not found then
    raise exception 'La compra no existe' using errcode = '22023';
  end if;
  select o.id into v_first from public.orders o where o.checkout_id = p_checkout order by o.created_at, o.id limit 1;
  v_event := jsonb_build_object('checkout_id', p_checkout)
    || case when p_event_id is null then '{}'::jsonb else jsonb_build_object('event_id', p_event_id) end;
  v_expected := (v.charged_total_mxn * 100)::bigint;

  if p_amount_cents is distinct from v_expected or lower(coalesce(p_currency, '')) <> 'mxn' then
    perform public.record_order_incident(v_first, 'amount_mismatch', v_event || jsonb_build_object(
      'expected_cents', v_expected, 'received_cents', p_amount_cents,
      'currency', lower(left(coalesce(p_currency, ''), 8)), 'payment_intent', left(p_payment_intent, 80)));
    v_result := jsonb_build_object('status', 'amount_mismatch');
  elsif p_payment_intent is not null and (
    exists (select 1 from public.orders o
            where o.provider = v.provider and o.payment_intent_id = p_payment_intent
              and o.checkout_id is distinct from p_checkout)
    or exists (select 1 from public.course_checkouts c
               where c.provider = v.provider and c.payment_intent_id = p_payment_intent and c.id <> p_checkout)
  ) then
    perform public.record_order_incident(v_first, 'intent_conflict', v_event || jsonb_build_object(
      'payment_intent', left(p_payment_intent, 80)));
    v_result := jsonb_build_object('status', 'intent_conflict');
  elsif v.status in ('expired', 'failed', 'canceled') then
    perform public.record_order_incident(v_first, 'paid_after_close', v_event || jsonb_build_object(
      'order_status', v.status, 'payment_intent', left(p_payment_intent, 80), 'amount_cents', p_amount_cents));
    v_result := jsonb_build_object('status', 'closed');
  elsif v.status = 'paid' and p_payment_intent is not null and v.payment_intent_id is not null
        and v.payment_intent_id <> p_payment_intent then
    perform public.record_order_incident(v_first, 'duplicate_payment', v_event || jsonb_build_object(
      'payment_intent', left(p_payment_intent, 80), 'first_payment_intent', left(v.payment_intent_id, 80)));
    v_result := jsonb_build_object('status', 'already_paid');
  else
    if v.status = 'pending' then
      update public.course_checkouts
        set status = 'paid', paid_at = coalesce(p_paid_at, now()),
          payment_intent_id = coalesce(p_payment_intent, payment_intent_id)
        where id = p_checkout
        returning * into v;
      v_status := 'paid';
    else
      v_status := 'already_paid';
    end if;
    -- SIEMPRE se recorren las hijas, porque un intento anterior pudo morir a la mitad
    for r in select o.id from public.orders o where o.checkout_id = p_checkout order by o.created_at, o.id loop
      v_child := public.mark_order_paid(r.id, v.paid_at, v.payment_intent_id);
      if v_child in ('paid', 'already_paid') then
        select * into v_order from public.orders where id = r.id;
        insert into public.payments (
          user_id, provider, provider_payment_id, amount_mxn, status, purpose, method, payment_intent_id,
          paid_at, order_id
        ) values (
          v_order.user_id, v.provider,
          coalesce(v.payment_intent_id, 'checkout-' || p_checkout::text) || ':' || v_order.id::text,
          v_order.charged_mxn, 'paid', 'course', v_order.method, v.payment_intent_id, v_order.paid_at, v_order.id
        ) on conflict (provider, provider_payment_id) do nothing;
        select g.state into v_state from public.grant_for_order(r.id) as g;
        if v_state <> 'revoked' then
          perform public.order_paid_effects(r.id);
        end if;
        v_paid := v_paid + 1;
      end if;
    end loop;

    -- El uso del cupón. Se anota aunque ya esté agotado, porque el dinero ya entró con ese precio
    if v.coupon_id is not null then
      select * into v_coupon from public.coupons where id = v.coupon_id;
      perform pg_advisory_xact_lock(hashtextextended('coupon:' || v.coupon_id::text, 0));
      if not exists (select 1 from public.coupon_redemptions x where x.checkout_id = p_checkout) then
        select count(*) into v_used from public.coupon_redemptions x where x.coupon_id = v.coupon_id;
        select count(*) into v_mine from public.coupon_redemptions x
          where x.coupon_id = v.coupon_id and x.user_id = v.user_id;
        insert into public.coupon_redemptions (coupon_id, checkout_id, user_id, discount_mxn, over_limit)
          values (v.coupon_id, p_checkout, v.user_id, v.discount_total_mxn,
            (v_coupon.max_redemptions is not null and v_used >= v_coupon.max_redemptions)
              or v_mine >= v_coupon.max_per_user)
          on conflict (checkout_id) do nothing;
      end if;
    end if;

    if v_paid > 0 then
      perform public.enqueue_cart_purchase_email(p_checkout);
    end if;
    v_result := jsonb_build_object('status', v_status, 'orders', v_paid);
  end if;

  if p_event_id is not null then
    perform public.billing_event_done(v.provider, p_event_id, v_result ->> 'status');
  end if;
  return v_result;
end;
$$;

-- ===================================================================== Reembolso total y contracargo
-- La de 20270102000002 con el proveedor de la compra al registrar y cerrar el aviso. Lo demás no cambia. Lanza 22023 si
-- no existe. Solo el servidor
create or replace function public.reverse_course_checkout(
  p_checkout uuid, p_reason text, p_event_id text default null, p_payload jsonb default null,
  p_payment_intent text default null
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v public.course_checkouts%rowtype;
  v_provider text;
  v_first uuid;
  v_revoked integer := 0;
  v_n integer := 0;
  v_one jsonb;
  r record;
begin
  if p_reason is null or p_reason not in ('refund', 'chargeback') then
    raise exception 'El motivo debe ser refund o chargeback' using errcode = '22023';
  end if;
  select c.provider into v_provider from public.course_checkouts c where c.id = p_checkout;
  if not found then
    raise exception 'La compra no existe' using errcode = '22023';
  end if;
  if p_event_id is not null and not public.billing_register_event(v_provider, p_event_id, p_payload) then
    return jsonb_build_object('status', 'duplicate');
  end if;
  select * into v from public.course_checkouts where id = p_checkout for update;
  if not found then
    raise exception 'La compra no existe' using errcode = '22023';
  end if;
  if p_payment_intent is not null and v.payment_intent_id is not null and v.payment_intent_id <> p_payment_intent then
    select o.id into v_first from public.orders o where o.checkout_id = p_checkout order by o.created_at, o.id limit 1;
    perform public.record_order_incident(v_first, 'extra_payment_reversed', jsonb_build_object(
      'event_id', p_event_id, 'checkout_id', p_checkout, 'reason', p_reason,
      'payment_intent', left(p_payment_intent, 80), 'order_payment_intent', left(v.payment_intent_id, 80)));
    if p_event_id is not null then
      perform public.billing_event_done(v.provider, p_event_id, v.status);
    end if;
    return jsonb_build_object('status', v.status, 'revoked', 0, 'extra', true);
  end if;
  for r in select o.id from public.orders o where o.checkout_id = p_checkout order by o.created_at, o.id loop
    v_one := public.reverse_course_order(r.id, p_reason, null, null, p_payment_intent);
    v_revoked := v_revoked + coalesce((v_one ->> 'revoked')::integer, 0);
    v_n := v_n + 1;
  end loop;
  -- El reembolso o el contracargo llegó antes que el aviso de pago y la compra seguía pendiente. Se cancela, para
  -- que el aviso de pago que llegue después conteste closed con el incidente paid_after_close, sin dar acceso ni
  -- gastar el uso del cupón
  if v.status = 'pending' and public.course_cart_close(p_checkout, 'canceled') then
    v.status := 'canceled';
  end if;
  if p_event_id is not null then
    perform public.billing_event_done(v.provider, p_event_id, v.status);
  end if;
  return jsonb_build_object('status', v.status, 'revoked', v_revoked, 'orders', v_n);
end;
$$;

-- ===================================================================== Reembolso y contracargo de una orden
-- La de 20261214000001 con el proveedor de la orden al registrar y cerrar el aviso. El renglón de payments se busca
-- por la orden, así que ya era de su proveedor. Lo demás no cambia. Lanza 22023 si la orden no existe. Solo la llave
-- de servicio
create or replace function public.reverse_course_order(
  p_order uuid, p_reason text, p_event_id text default null, p_payload jsonb default null,
  p_payment_intent text default null
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_revoked integer;
  v_status text;
  v_provider text;
  v_order public.orders%rowtype;
begin
  if p_reason is null or p_reason not in ('refund', 'chargeback') then
    raise exception 'El motivo debe ser refund o chargeback' using errcode = '22023';
  end if;
  select o.provider into v_provider from public.orders o where o.id = p_order;
  if not found then
    raise exception 'La orden no existe' using errcode = '22023';
  end if;
  if p_event_id is not null and not public.billing_register_event(v_provider, p_event_id, p_payload) then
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
      perform public.billing_event_done(v_order.provider, p_event_id, v_order.status);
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
    perform public.billing_event_done(v_order.provider, p_event_id, v_status);
  end if;
  return jsonb_build_object('status', v_status, 'revoked', v_revoked);
end;
$$;

-- ===================================================================== Aprobar o rechazar una devolución
-- La de 20261221000001 con una regla más al fijar la forma de devolver. Una orden de Mercado Pago se devuelve por
-- transferencia (payout transfer), porque el reembolso automático solo existe para Stripe. El admin la devuelve desde
-- el panel de Mercado Pago y anota la referencia en Studiare. Lo demás no cambia. Con ok falso trae reason
--   not_found, not_pending, order_not_paid, not_configured
create or replace function public.admin_resolve_course_refund(p_request uuid, p_decision text, p_note text default null)
returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_admin uuid := public.course_refund_require_admin();
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  r public.course_refund_requests%rowtype;
  v_order public.orders%rowtype;
  v_settings jsonb;
  v_payout text;
  v_now jsonb;
  v_late text[] := '{}';
  v_flags text[];
begin
  if p_decision is null or p_decision not in ('approve', 'reject') then
    raise exception 'La decisión debe ser approve o reject' using errcode = '22023';
  end if;
  if v_note is not null and char_length(v_note) > 1000 then
    raise exception 'El motivo es muy largo' using errcode = '22023';
  end if;
  select * into r from public.course_refund_requests where id = p_request for update;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;
  if r.status <> 'requested' then
    return jsonb_build_object('ok', false, 'reason', 'not_pending');
  end if;
  if p_decision = 'reject' then
    if v_note is null or char_length(v_note) < 3 then
      raise exception 'Rechazar pide un motivo escrito' using errcode = '22023';
    end if;
    update public.course_refund_requests
      set status = 'rejected', resolved_by = v_admin, resolved_at = now(), resolution_note = v_note,
        last_event = 'rejected', last_actor = v_admin, last_note = v_note
      where id = p_request;
    return jsonb_build_object('ok', true, 'status', 'rejected');
  end if;
  if (r.is_exception or r.manual_review) and (v_note is null or char_length(v_note) < 3) then
    raise exception 'Una excepción o una revisión manual se aprueba con motivo escrito' using errcode = '22023';
  end if;
  select * into v_order from public.orders where id = r.order_id for no key update;
  if not found or v_order.status <> 'paid' then
    return jsonb_build_object('ok', false, 'reason', 'order_not_paid');
  end if;
  v_settings := public.course_refund_settings();
  if v_settings is null then
    return jsonb_build_object('ok', false, 'reason', 'not_configured');
  end if;
  v_payout := case
    when v_order.provider = 'mercadopago' then 'transfer'
    when v_order.method is not null and (v_settings -> 'manualTransferMethods') ? v_order.method then 'transfer'
    else 'stripe' end;
  -- Lo visto o descargado DESPUÉS de pedir. La elegibilidad se vuelve a calcular con el plazo de cuando se pidió
  -- (aprobar en el día 9 una solicitud del día 7 no la vuelve tardía) y con lo visto de hoy. Si ahora ve demasiado,
  -- o hay archivos entregados nuevos, aprobar pide nota escrita y la solicitud queda como excepción
  v_now := public.course_refund_eligibility(r.order_id, r.created_at);
  if v_now ->> 'reason' = 'too_much_watched' and coalesce(r.eligibility ->> 'reason', '') <> 'too_much_watched' then
    v_late := array_append(v_late, 'watched_after_request');
  end if;
  if coalesce((v_now ->> 'files_downloaded')::bigint, 0) > coalesce((r.eligibility ->> 'files_downloaded')::bigint, 0) then
    v_late := array_append(v_late, 'files_after_request');
  end if;
  if coalesce((v_now ->> 'playback_without_progress')::integer, 0) > coalesce((r.eligibility ->> 'playback_without_progress')::integer, 0) then
    v_late := array_append(v_late, 'playback_after_request');
  end if;
  if array_length(v_late, 1) > 0 then
    if v_note is null or char_length(v_note) < 3 then
      raise exception 'Lo visto o descargado después de pedir se aprueba con motivo escrito' using errcode = '22023';
    end if;
    v_flags := r.review_reasons || (select coalesce(array_agg(x), '{}') from unnest(v_late) as t(x) where not (x = any (r.review_reasons)));
  else
    v_flags := r.review_reasons;
  end if;
  update public.course_refund_requests
    set is_exception = r.is_exception or coalesce(array_length(v_late, 1), 0) > 0,
      manual_review = r.manual_review or coalesce(array_length(v_late, 1), 0) > 0,
      review_reasons = v_flags,
      status = 'approved', payout = v_payout, resolved_by = v_admin, resolved_at = now(), resolution_note = v_note,
      last_event = case when v_payout = 'transfer' then 'approved_by_transfer' else 'approved' end,
      last_actor = v_admin, last_note = v_note
    where id = p_request;
  return jsonb_build_object('ok', true, 'status', 'approved', 'payout', v_payout);
end;
$$;

-- ===================================================================== Las funciones nuevas de Mercado Pago
-- La ficha de OXXO o la transferencia de una compra de Mercado Pago quedó pendiente (aviso con status pending o
-- in_process). Pone expires_at = greatest(coalesce(expires_at, p_expires_at), p_expires_at) en la compra y en sus hijas
-- pendientes. Así el vencimiento solo se alarga, una compra con ficha viva no se toma como vencida y su cupón sigue
-- apartado. Sin fecha no cambia nada. false si la compra ya no estaba pendiente. Lanza 22023 si no existe o no es de
-- Mercado Pago. Solo el servidor
create or replace function public.note_mercadopago_cart_pending(p_checkout uuid, p_expires_at timestamptz)
returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v public.course_checkouts%rowtype;
begin
  select * into v from public.course_checkouts where id = p_checkout for update;
  if not found or v.provider <> 'mercadopago' then
    raise exception 'La compra no existe o no es de Mercado Pago' using errcode = '22023';
  end if;
  if v.status <> 'pending' then
    return false;
  end if;
  update public.course_checkouts
    set expires_at = greatest(coalesce(expires_at, p_expires_at), p_expires_at)
    where id = p_checkout;
  update public.orders
    set expires_at = greatest(coalesce(expires_at, p_expires_at), p_expires_at)
    where checkout_id = p_checkout and status = 'pending';
  return true;
end;
$$;

-- Cierra una compra pendiente de Mercado Pago y sus hijas pendientes como vencidas, fallidas o canceladas, con
-- course_cart_close. La llama el aviso cuando un pago se canceló y no queda otro aprobado ni pendiente con la misma
-- referencia. false si ya no estaba pendiente. Lanza 22023 con otro estado, si no existe o si no es de Mercado Pago.
-- Solo el servidor
create or replace function public.close_mercadopago_cart(p_checkout uuid, p_status text) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_provider text;
begin
  if p_status is null or p_status not in ('expired', 'failed', 'canceled') then
    raise exception 'Una compra pendiente solo se cierra como vencida, fallida o cancelada' using errcode = '22023';
  end if;
  select c.provider into v_provider from public.course_checkouts c where c.id = p_checkout for update;
  if not found or v_provider <> 'mercadopago' then
    raise exception 'La compra no existe o no es de Mercado Pago' using errcode = '22023';
  end if;
  return public.course_cart_close(p_checkout, p_status);
end;
$$;

-- La compra y sus hijas para el aviso de pago. {checkout_id, status, provider, method, session_id, payment_id,
-- expires_at, amount_cents, orders [{order_id, status, amount_cents}]} o null si no existe. Las hijas van en el orden
-- en que se crearon. Solo el servidor
create or replace function public.course_checkout_summary(p_checkout uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'checkout_id', c.id, 'status', c.status, 'provider', c.provider, 'method', c.method,
    'session_id', c.checkout_session_id, 'payment_id', c.payment_intent_id, 'expires_at', c.expires_at,
    'amount_cents', (c.charged_total_mxn * 100)::bigint,
    'orders', coalesce((
      select jsonb_agg(jsonb_build_object('order_id', o.id, 'status', o.status,
        'amount_cents', (o.charged_mxn * 100)::bigint) order by o.created_at, o.id)
      from public.orders o where o.checkout_id = c.id), '[]'::jsonb))
  from public.course_checkouts c
  where c.id = p_checkout
$$;

-- ===================================================================== Permisos de las funciones
-- Las nuevas son del servidor, con la llave de servicio
revoke all on function public.note_mercadopago_cart_pending(uuid, timestamptz)
  from public, anon, authenticated, service_role;
grant execute on function public.note_mercadopago_cart_pending(uuid, timestamptz) to service_role;
revoke all on function public.close_mercadopago_cart(uuid, text) from public, anon, authenticated, service_role;
grant execute on function public.close_mercadopago_cart(uuid, text) to service_role;
revoke all on function public.course_checkout_summary(uuid) from public, anon, authenticated, service_role;
grant execute on function public.course_checkout_summary(uuid) to service_role;
-- Las redefinidas conservan sus permisos de antes
revoke all on function public.open_course_checkout(uuid, uuid[], text, text, bigint)
  from public, anon, authenticated, service_role;
grant execute on function public.open_course_checkout(uuid, uuid[], text, text, bigint) to service_role;
revoke all on function public.attach_cart_session(uuid, text, timestamptz) from public, anon, authenticated, service_role;
grant execute on function public.attach_cart_session(uuid, text, timestamptz) to service_role;
revoke all on function public.settle_course_checkout(uuid, timestamptz, text, bigint, text, text, jsonb)
  from public, anon, authenticated, service_role;
grant execute on function public.settle_course_checkout(uuid, timestamptz, text, bigint, text, text, jsonb)
  to service_role;
revoke all on function public.reverse_course_checkout(uuid, text, text, jsonb, text)
  from public, anon, authenticated, service_role;
grant execute on function public.reverse_course_checkout(uuid, text, text, jsonb, text) to service_role;
revoke all on function public.reverse_course_order(uuid, text, text, jsonb, text)
  from public, anon, authenticated, service_role;
grant execute on function public.reverse_course_order(uuid, text, text, jsonb, text) to service_role;
revoke all on function public.admin_resolve_course_refund(uuid, text, text) from public, anon, authenticated, service_role;
grant execute on function public.admin_resolve_course_refund(uuid, text, text) to authenticated;
