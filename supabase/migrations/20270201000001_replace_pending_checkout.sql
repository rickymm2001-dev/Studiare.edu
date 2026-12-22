-- Seguir comprando cuando ya hay una compra empezada, sin cobrar dos veces y sin perder dinero en silencio.
--
-- El problema
--   - Quien abría el pago, regresaba y cambiaba su carrito o su cupón recibía pending_overlap. La compra anterior seguía
--     viva y nada en la app la cerraba
--   - Al cotizar con el mismo cupón leía que ya lo había usado, porque su propia compra en espera contaba como un uso
--   - open_course_checkout cerraba por reloj una compra de Mercado Pago vencida hace más de una hora. SQL no puede hablar
--     con Mercado Pago, donde la order sigue pagándose los días de la ficha. Un pago así cobraba sin dar acceso
--   - Un pago que llegaba a una compra cerrada quedaba en Cobros por revisar, pero sin aviso para el admin
--
-- Qué cambia
--   - open_course_checkout. La de 20270118000001 con tres cambios marcados como lo nuevo. Ya no cierra por reloj nada que
--     tenga sesión. Cuando contesta pending_overlap, o price_changed por una compra ya abierta, agrega blocking con la
--     compra (u orden suelta) que estorba, su sesión, su proveedor y su forma de pago. create-cart-checkout la cancela en
--     la pasarela, la cierra y vuelve a intentar. Y la compra en espera que tiene apartado el cupón también cuenta como la
--     que estorba. La regla de los créditos (v_use) no cambia. Con cualquier compra que ya tiene sesión agrega
--     can_replace, para que la página solo ofrezca cancelar una ficha con esta base
--   - quote_course_cart. La de 20270115000001 sin contar el cupón apartado por la propia compra en espera
--   - close_stale_instant_checkouts. La de 20270118000001 con la gracia de Mercado Pago atada a los días de la ficha.
--     Con el valor de hoy (3) es idéntica
--   - order_incident_alert y order_incident_alert_attend. Los de 20270122000002 con dos avisos más, course_payment_late
--     (pago de una compra ya cerrada) y course_payment_duplicate (segundo pago de una compra pagada)
--
-- blocking es solo del servidor. open_course_checkout no la puede ejecutar el navegador, y create-cart-checkout no
-- reenvía la sesión
--
-- Orden. PRIMERO se publica create-cart-checkout, luego 20270118000001_stale_checkouts.sql y enseguida esta. La función
-- nueva trabaja con la base de antes. La función de antes con esta base contestaría pending_overlap más seguido
--
-- Es idempotente, no borra ni edita datos y deja las mismas firmas y permisos. Si 20270109000001, 20270115000001,
-- 20270118000001 o 20270122000002 se vuelven a correr, después va esta (supabase/tests/lib/db.sh)
--
-- Para deshacerla. Volver a correr 20270118000001_stale_checkouts.sql y las definiciones de quote_course_cart de
-- 20270115000001 y de order_incident_alert y order_incident_alert_attend de 20270122000002

-- ===================================================================== Abrir la compra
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
  -- Los créditos solo entran con la bandera prendida y sin cupón
  v_use boolean := coalesce(p_use_credits, false) and nullif(btrim(coalesce(p_coupon, '')), '') is null
    and public.billing_flag('referralRewards');
  -- Lo nuevo. Si con las compras en espera del alumno el cupón ya no le alcanza para otra
  v_coupon_held boolean := false;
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
  if not (v_lines ->> 'ok')::boolean then
    return public.coupon_student_answer(p_user, v_lines);
  end if;
  if v_use then
    v_lines := public.credit_apply_to_lines(p_user, v_lines, null, null);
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
  return public.course_checkout_json(v_id, false);
end;
$$;

-- ===================================================================== Cotizar
create or replace function public.quote_course_cart(
  p_products uuid[], p_coupon text default null, p_use_credits boolean default null
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user uuid := auth.uid();
  v_extra jsonb;
  v_base jsonb;
  v_with jsonb;
  v_held public.course_checkouts%rowtype;
  v_coupon_held uuid;
begin
  if v_user is null then
    raise exception 'Hace falta iniciar sesión' using errcode = '28000';
  end if;
  if not public.is_active_device() then
    raise exception 'Este dispositivo no es el activo de la cuenta' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('course-order:' || v_user::text, 0));
  v_extra := jsonb_build_object('oxxo_max_mxn', public.course_cart_settings() -> 'oxxoMaxMxn');
  if nullif(btrim(coalesce(p_coupon, '')), '') is not null and public.coupon_guess_blocked(v_user) then
    return jsonb_build_object('ok', false, 'reason', 'coupon_invalid', 'coupon_reason', 'too_many_attempts') || v_extra;
  end if;
  -- Lo nuevo. La compra en espera del alumno que tiene apartado este cupón no cuenta como un uso, porque al pagar se
  -- reusa o se cierra. Antes, quien abría el pago y regresaba leía que ya había usado su cupón
  if nullif(btrim(coalesce(p_coupon, '')), '') is not null then
    select c.id into v_coupon_held from public.course_checkouts c
      join public.coupons k on k.id = c.coupon_id
      where c.user_id = v_user and c.status = 'pending' and k.code = upper(btrim(p_coupon))
      order by c.created_at desc limit 1;
  end if;
  v_base := public.coupon_student_answer(v_user,
    public.course_cart_lines(v_user, p_products, p_coupon, v_coupon_held));
  if (v_base ->> 'ok')::boolean is not true or not public.billing_flag('referralRewards')
     or public.credit_settings() is null then
    return v_base || v_extra;
  end if;
  -- La compra en espera de estos mismos cursos con créditos. Lo que apartó cuenta como disponible, y si ya tiene su
  -- página de pago abierta se cotiza con los mismos créditos, porque ese total ya está fijo allá
  select c.* into v_held from public.course_checkouts c
    where c.user_id = v_user and c.status = 'pending' and c.credits_total_mxn > 0
      and array(select o.product_id from public.orders o where o.checkout_id = c.id order by 1)
        = array(select x from unnest(p_products) as x order by 1)
    order by c.created_at desc limit 1;
  v_with := public.credit_apply_to_lines(v_user, v_base, v_held.id,
    case when v_held.checkout_session_id is not null then v_held.credits_total_mxn end);
  return case when coalesce(p_use_credits, v_held.id is not null) then v_with else v_base end
    || v_extra || jsonb_build_object('credits', jsonb_build_object(
      'available_mxn', public.credit_available(v_user, v_held.id),
      'usable_mxn', coalesce((v_with ->> 'credits_total_mxn')::numeric, 0),
      'max_share_percent', public.credit_settings() -> 'maxSharePercent'));
end;
$$;

-- ===================================================================== La limpieza programada
create or replace function public.close_stale_instant_checkouts() returns integer
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  -- La gracia después de vencida la sesión de tarjeta de Stripe, la de Mercado Pago (una tarjeta en revisión puede
  -- aprobarse días después) y lo que espera una compra que nunca ligó sesión
  v_grace constant interval := interval '1 hour';
  -- Lo nuevo. Nunca menos que lo que vive la order en Mercado Pago (los días de la ficha, billing_rules)
  v_grace_mercadopago constant interval := make_interval(days =>
    greatest(3, least(coalesce(public.billing_rule('oxxoExpiresDays', 3), 3), 30)));
  v_unlinked constant interval := interval '2 hours';
  v_closed integer := 0;
  r record;
begin
  for r in
    select c.id from public.course_checkouts c
    where c.status = 'pending'
      and (
        (c.checkout_session_id is not null and c.provider = 'stripe' and c.method = 'card'
          and c.expires_at < now() - v_grace)
        or (c.checkout_session_id is not null and c.provider = 'mercadopago'
          and c.expires_at < now() - v_grace_mercadopago)
        or (c.checkout_session_id is null and c.created_at < now() - v_unlinked)
      )
    order by c.created_at, c.id
    for update skip locked
  loop
    begin
      if public.course_cart_close(r.id, 'expired') then
        v_closed := v_closed + 1;
      end if;
    exception when others then
      raise warning 'close_stale_instant_checkouts no pudo cerrar la compra % (%)', r.id, sqlstate;
    end;
  end loop;

  -- Las órdenes sueltas. Las hijas de una compra ya se cerraron arriba con ella
  for r in
    select o.id from public.orders o
    where o.status = 'pending' and o.checkout_id is null and o.provider = 'stripe'
      and (
        (o.checkout_session_id is not null and o.method = 'card' and o.expires_at < now() - v_grace)
        or (o.checkout_session_id is null and o.created_at < now() - v_unlinked)
      )
    order by o.created_at, o.id
    for update skip locked
  loop
    begin
      if public.close_pending_order(r.id, 'expired') then
        v_closed := v_closed + 1;
      end if;
    exception when others then
      raise warning 'close_stale_instant_checkouts no pudo cerrar la orden % (%)', r.id, sqlstate;
    end;
  end loop;
  return v_closed;
end;
$$;

-- ===================================================================== El aviso de un cobro por atender
create or replace function public.order_incident_alert() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user uuid;
begin
  if new.kind not in ('amount_mismatch', 'intent_conflict', 'paid_after_close', 'duplicate_payment') then
    return null;
  end if;
  begin
    select o.user_id into v_user from public.orders o where o.id = new.order_id;
    perform public.raise_admin_alert(
      case new.kind when 'amount_mismatch' then 'course_payment_mismatch'
        when 'intent_conflict' then 'course_payment_conflict'
        when 'paid_after_close' then 'course_payment_late'
        else 'course_payment_duplicate' end,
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

create or replace function public.order_incident_alert_attend(p_incident bigint, p_admin uuid) returns integer
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_rows integer;
begin
  update public.admin_alerts a
     set resolved_at = now(), resolved_by = p_admin
   where a.resolved_at is null
     and a.kind in ('course_payment_mismatch', 'course_payment_conflict', 'course_payment_late',
       'course_payment_duplicate')
     and a.detail ->> 'incident_id' = p_incident::text;
  get diagnostics v_rows = row_count;
  return v_rows;
end;
$$;

-- ===================================================================== Permisos, como estaban
revoke all on function public.open_course_checkout(uuid, uuid[], text, text, bigint, boolean)
  from public, anon, authenticated, service_role;
grant execute on function public.open_course_checkout(uuid, uuid[], text, text, bigint, boolean) to service_role;
revoke all on function public.quote_course_cart(uuid[], text, boolean) from public, anon, authenticated, service_role;
grant execute on function public.quote_course_cart(uuid[], text, boolean) to authenticated;
revoke all on function public.close_stale_instant_checkouts() from public, anon, authenticated, service_role;
revoke all on function public.order_incident_alert() from public, anon, authenticated, service_role;
revoke all on function public.order_incident_alert_attend(bigint, uuid) from public, anon, authenticated, service_role;
