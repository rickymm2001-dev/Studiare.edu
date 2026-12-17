-- Compras abandonadas que ya no se pueden pagar. Dejan de quedarse en pending y dejan de estorbar al reintentar con otra
-- forma de pago (pedido de Ricardo del 17 de diciembre de 2026, tras la auditoría de funciones).
--
-- El problema
--   - Una compra del carrito (course_checkouts y sus órdenes hijas) nace en pending y solo se cierra cuando alguien avisa.
--     Con tarjeta de Stripe la sesión vence a los 31 minutos y la cierra el aviso checkout.session.expired. Si ese aviso no
--     llega, se queda en pending para siempre. La auditoría encontró órdenes pendientes en la base real sin ningún pago
--   - Mercado Pago no avisa cuando vence una preferencia sin pago (60 minutos). La compra solo se cerraba si el mismo
--     alumno abría otra que se traslapara, una hora después de vencer (20270109000001_course_cart_mercadopago.sql)
--   - Mientras sigue en pending con sesión, otra compra del mismo alumno que se traslape contesta pending_overlap. Para el
--     alumno eso es no poder cambiar de forma de pago o de carrito después de haber empezado con una
--
-- Qué cambia
--   - open_course_checkout. Copia completa de la de 20270115000001_referral_credits.sql con UN cambio, marcado con el
--     número de esta migración. En el ciclo de traslapes, OTRA compra del alumno (cursos distintos que se traslapan) que es
--     de Stripe con tarjeta y cuya sesión venció hace más de una hora se cierra como expired en lugar de contestar
--     pending_overlap, igual que ya pasaba con Mercado Pago. Misma firma y mismos permisos
--   - close_stale_instant_checkouts, nueva. Cierra como expired lo pendiente que ya no se puede pagar y devuelve cuántas
--     cerró
--       a. compras de Stripe con tarjeta, con sesión y con expires_at de hace más de una hora
--       b. compras de Mercado Pago, con preferencia y con expires_at de hace más de tres días
--       c. compras de cualquier forma de pago que nunca ligaron sesión, con más de dos horas de creadas. Es el mismo plazo
--          en que coupon_pending_uses deja de apartarles el cupón. Sin sesión ligada el alumno nunca recibió la liga de pago
--       d. órdenes sueltas de Stripe (sin compra del carrito) con la regla a y la regla c. La página ya no las crea, pero
--          las que hayan quedado se limpian igual
--     Usa course_cart_close y close_pending_order, los caminos de siempre. Así las hijas se cierran con su compra y los
--     créditos apartados regresan con el disparador course_checkouts_credits
--   - El trabajo compras-vencidas de pg_cron, cada 15 minutos, solo donde hay pg_cron (el patrón de
--     20261023000006_bank_sync_cron.sql, como lo usa 20270111000003_commission_balance_payout.sql). En el Postgres de las
--     pruebas no programa nada
--
-- Qué no cambia
--   - La compra reusable (los mismos cursos) con la sesión de tarjeta vencida. open_course_checkout la sigue devolviendo
--     y create-cart-checkout la resuelve preguntándole a Stripe (courseCart.ts). Si la sesión está pagada contesta que el
--     pago está en camino, y si venció la cierra y abre otra. Cerrarla aquí sin preguntar haría que quien ya pagó, y cuyo
--     aviso se atrasó, viera una compra nueva y pagara dos veces
--   - La regla de una hora de Mercado Pago dentro de open_course_checkout (20270109000001). Sigue igual
--   - OXXO y SPEI de Stripe con sesión. La ficha o la transferencia puede pagarse días después de que venció la página de
--     pago. Los sigue cerrando solo el aviso de Stripe
--   - Una compra de Mercado Pago con ficha viva. note_mercadopago_cart_pending alarga expires_at hasta el vencimiento de la
--     ficha, así que no está vencida
--   - Una compra con sesión y sin expires_at. No se sabe si sigue viva y espera, como antes
--   - Una compra sin sesión dentro de open_course_checkout. Ya se reusaba o se cancelaba en el momento y nunca contestaba
--     pending_overlap, así que ahí no hacía falta nada. La limpieza programada es la que la cierra a las dos horas
--   - Las órdenes y las compras no se borran y el estado solo avanza (course_checkouts_guard y orders_guard). Lo que se
--     cierra queda en expired, y el alumno abre una compra nueva
--   - settle_course_checkout, los avisos de pago, las Edge Functions y todo lo que cobra o da acceso
--
-- El riesgo, y por qué las gracias
--   - Un pago que se confirme DESPUÉS del cierre no da acceso. settle_course_checkout contesta closed y deja el incidente
--     paid_after_close (20270109000001), y lo resuelve una persona. Con tarjeta de Stripe el cobro es en el momento, así que
--     solo pasa si el aviso de pago llega más de una hora después de vencida la sesión (Stripe reintenta un aviso fallido
--     hasta por tres días). Antes de esta migración ese aviso tardío todavía pagaba la compra
--   - En Mercado Pago una tarjeta en revisión (in_process) no alarga el vencimiento, solo las fichas, y puede aprobarse a
--     mano horas o días después. Por eso la limpieza programada le da tres días después de expires_at. La regla de una
--     hora que ya existía al abrir otra compra que se traslapa no cambia
--   - Por eso nada se cierra antes de su gracia, y por eso OXXO y SPEI de Stripe no se tocan
--
-- Antes de aplicarla en la base real, las dos cosas son requisito (docs/DESPLIEGUE.md trae la consulta)
--   1. El webhook de Stripe publicado de nuevo y una compra de prueba completa por cada forma de pago, con su aviso
--      recibido. Sin avisos, un pago real acabaría como incidente
--   2. Revisar en Stripe y en Mercado Pago las órdenes pendientes de hoy antes de la primera corrida, con la consulta de
--      qué se cerraría. El cierre no se deshace
--
-- Es idempotente y solo agrega o redefine. No edita las migraciones anteriores. Se corre después de
-- 20270115000001_referral_credits.sql. Si esa se vuelve a correr, después va esta, porque aquella trae la versión anterior
-- de open_course_checkout (supabase/tests/lib/db.sh)
--
-- Para deshacerla. Quitar el trabajo con cron.unschedule('compras-vencidas') y volver a correr la definición de
-- open_course_checkout de 20270115000001. Lo que ya se cerró no regresa a pending

-- ===================================================================== Abrir la compra
-- La de 20270115000001 con un cambio en el ciclo de traslapes. Lo demás no cambia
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

  -- Otra orden pendiente del alumno que se traslapa con algo del carrito. Pagar las dos sería pagar dos veces lo
  -- mismo. Con sesión solo la cierra Stripe y esta compra espera. Sin sesión no hay nada que cobrar y se cancela
  for v_other in
    select o.id, o.checkout_id, coalesce(c.checkout_session_id, o.checkout_session_id) as session_id,
      c.provider as checkout_provider, c.method as checkout_method, c.expires_at as checkout_expires_at
    from public.orders o
    left join public.course_checkouts c on c.id = o.checkout_id
    where o.user_id = p_user and o.status = 'pending'
      and exists (select 1 from unnest(v_set) as x(pid) where public.course_products_overlap(x.pid, o.product_id))
    order by (coalesce(c.checkout_session_id, o.checkout_session_id) is null), o.created_at
  loop
    -- Una compra de Mercado Pago con sesión vencida hace más de una hora se cierra como expired en lugar de contestar
    -- pending_overlap. Lo nuevo de 20270118000001, también una compra de Stripe con tarjeta. Una orden suelta no trae
    -- compra, así que sus tres datos van en null y sigue como antes
    if v_other.session_id is not null
       and (v_other.checkout_provider = 'mercadopago' or v_other.checkout_method = 'card')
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

-- ===================================================================== La limpieza programada
-- Cierra como expired lo pendiente que ya no se puede pagar. Compras con tarjeta de Stripe con la sesión vencida hace más
-- de una hora, compras de Mercado Pago con la preferencia o la ficha vencida hace más de tres días, compras que nunca
-- ligaron sesión con más de dos horas, y las órdenes sueltas de Stripe con la regla de la tarjeta y la de sin sesión.
-- Devuelve cuántas cerró, entre compras y órdenes sueltas.
-- Mercado Pago espera tres días porque una tarjeta en revisión (in_process) no alarga expires_at y puede aprobarse a mano
-- después de vencida la preferencia. Cerrar antes dejaría ese pago sin acceso, como incidente paid_after_close.
-- Cada fila se toma con for update skip locked. Si en ese momento se está pagando (settle_course_checkout la tiene tomada)
-- se salta y la siguiente corrida decide, y si cambió mientras tanto (se ligó una sesión, se alargó la ficha) la regla se
-- vuelve a revisar sobre la fila vigente. No toma el candado course-order del alumno, para no cruzarse con
-- open_course_checkout, que lo toma antes de tocar las filas. Una fila que falle deja un aviso en la bitácora de Postgres
-- y no detiene a las demás. La corre Cron como dueño de la base. Nadie la ejecuta por la API
create or replace function public.close_stale_instant_checkouts() returns integer
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  -- La gracia después de vencida la sesión de tarjeta de Stripe, la de Mercado Pago (una tarjeta en revisión puede
  -- aprobarse días después) y lo que espera una compra que nunca ligó sesión
  v_grace constant interval := interval '1 hour';
  v_grace_mercadopago constant interval := interval '3 days';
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

-- ===================================================================== Permisos de las funciones
-- Interna. La corre Cron como dueño de la base
revoke all on function public.close_stale_instant_checkouts() from public, anon, authenticated, service_role;
-- Del servidor, como estaba
revoke all on function public.open_course_checkout(uuid, uuid[], text, text, bigint, boolean)
  from public, anon, authenticated, service_role;
grant execute on function public.open_course_checkout(uuid, uuid[], text, text, bigint, boolean) to service_role;

-- ===================================================================== Cada 15 minutos
-- Solo donde hay pg_cron. El mismo nombre reemplaza el trabajo, así correr esto otra vez no lo duplica. No necesita Vault ni
-- pg_net, porque no llama a nadie. En el Postgres de las pruebas no hace nada (stale_checkouts_cron_test.sql)
do $$
begin
  if to_regnamespace('cron') is null and not exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    raise notice 'Sin pg_cron. La limpieza de compras vencidas se programa en el proyecto real';
    return;
  end if;
  if to_regnamespace('cron') is null then
    execute 'create extension if not exists pg_cron with schema pg_catalog';
  end if;
  execute $sql$
    select cron.schedule('compras-vencidas', '*/15 * * * *', $job$select public.close_stale_instant_checkouts();$job$)
  $sql$;
end $$;
