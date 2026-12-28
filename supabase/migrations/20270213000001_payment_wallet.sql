-- La billetera de una compra de curso. Una compra pagada con Apple Pay o Google Pay salía como Tarjeta en Mis compras,
-- porque Stripe la cobra como tarjeta y orders.method y course_checkouts.method guardan card, y nada guardaba la
-- billetera. Ahora va aparte, en wallet. Solo la escribe el webhook de Stripe, con record_payment_wallet, después de
-- liquidar la compra y con lo que dice el cargo del cobro (payment_method_details.card.wallet.type, ver
-- supabase/functions/_shared/paymentWallet.ts). El alumno la lee con my_purchase_wallets()
--
-- Qué cambia
--   - orders.wallet y course_checkouts.wallet, apple_pay o google_pay. null en la tarjeta directa, OXXO, SPEI, Mercado
--     Pago, un pago en 0 y las compras de antes. method no cambia, sigue en card. Los disparadores de guarda no la fijan
--     y ningún disparador de update of status corre al llenarla
--   - record_payment_wallet(p_payment_intent, p_wallet), solo service_role. Anota la billetera en la compra del carrito
--     de ese cobro y en sus hijas, o en la orden suelta de ese cobro. Solo llena lo que está vacío y devuelve cuántas
--     filas llenó. Un cobro que no es de ninguna compra devuelve 0
--   - my_purchase_wallets(), el alumno con sesión y desde el dispositivo activo, como my_orders. Los ids de sus compras
--     del carrito y de sus órdenes que tienen billetera. Va aparte de my_orders y my_checkouts porque el cliente valida
--     estrictas las filas de my_orders, y cambiar lo que devuelven obligaría a borrarlas. Así la app de antes sigue
--     igual con esta migración, y la nueva, sin esta migración, solo deja de ver la billetera
--
-- Lo demás (montos, accesos, devoluciones, method) no cambia. Es idempotente y solo agrega. Se corre después de
-- 20270102000002_course_cart.sql y de 20270109000001_course_cart_mercadopago.sql
--
-- Deshacer
--   drop function public.my_purchase_wallets(); drop function public.record_payment_wallet(text, text);
--   alter table public.orders drop column wallet; alter table public.course_checkouts drop column wallet;

-- ===================================================================== La billetera
alter table public.orders add column if not exists wallet text;
alter table public.orders drop constraint if exists orders_wallet_check;
alter table public.orders add constraint orders_wallet_check check (wallet in ('apple_pay', 'google_pay'));

alter table public.course_checkouts add column if not exists wallet text;
alter table public.course_checkouts drop constraint if exists course_checkouts_wallet_check;
alter table public.course_checkouts add constraint course_checkouts_wallet_check
  check (wallet in ('apple_pay', 'google_pay'));

-- ===================================================================== Anotarla (el webhook de Stripe)
-- El cobro es de una compra del carrito (course_checkouts.payment_intent_id, y entonces también de sus hijas) o de una
-- orden suelta (orders.payment_intent_id). Solo Stripe cobra con billetera. Lo ya anotado no cambia
create or replace function public.record_payment_wallet(p_payment_intent text, p_wallet text)
returns integer
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_checkout uuid;
  v_rows integer;
  v_total integer := 0;
begin
  if p_payment_intent is null or char_length(p_payment_intent) not between 1 and 255
     or p_wallet is null or p_wallet not in ('apple_pay', 'google_pay') then
    raise exception 'El cobro o la billetera no son válidos' using errcode = '22023';
  end if;

  select c.id into v_checkout
    from public.course_checkouts c
    where c.provider = 'stripe' and c.payment_intent_id = p_payment_intent;
  if v_checkout is not null then
    update public.course_checkouts set wallet = p_wallet where id = v_checkout and wallet is null;
    get diagnostics v_rows = row_count;
    v_total := v_total + v_rows;
    update public.orders set wallet = p_wallet where checkout_id = v_checkout and wallet is null;
    get diagnostics v_rows = row_count;
    v_total := v_total + v_rows;
  end if;

  update public.orders set wallet = p_wallet
    where provider = 'stripe' and payment_intent_id = p_payment_intent and wallet is null;
  get diagnostics v_rows = row_count;
  return v_total + v_rows;
end;
$$;

-- ===================================================================== Leerla (el alumno)
-- Sin los ids de la pasarela. Con sesión y desde el dispositivo activo, igual que my_orders
create or replace function public.my_purchase_wallets()
returns table (id uuid, wallet text)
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
    (select c.id, c.wallet
      from public.course_checkouts c
      where c.user_id = v_user and c.wallet is not null
      order by c.created_at desc
      limit 200)
    union all
    (select o.id, o.wallet
      from public.orders o
      where o.user_id = v_user and o.wallet is not null
      order by o.created_at desc
      limit 200);
end;
$$;

revoke all on function public.record_payment_wallet(text, text) from public, anon, authenticated, service_role;
grant execute on function public.record_payment_wallet(text, text) to service_role;
revoke all on function public.my_purchase_wallets() from public, anon, authenticated, service_role;
grant execute on function public.my_purchase_wallets() to authenticated;
