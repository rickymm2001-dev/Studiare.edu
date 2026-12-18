-- Volver a consultar el pago de una compra del carrito que se quedó pendiente (Edge Function course-payment-recheck).
--
-- El problema. Solo el aviso de la pasarela liquida una compra (settle_course_checkout). Si un aviso de Stripe o de
-- Mercado Pago se pierde, el alumno pagó, la compra sigue pendiente y el administrador no tenía con qué destrabarla
--
-- Qué agrega
--   - Un tipo nuevo en la bitácora del panel, payment_rechecked
--   - admin_begin_payment_recheck(p_checkout). La llama la Edge Function con la sesión del administrador ANTES de hablar
--     con la pasarela. Pide course_admin_gate (sesión, admin o dueño con su segundo factor y dispositivo activo) y deja
--     el renglón de la bitácora con quién consultó, de qué alumno, de qué compra y en qué estado estaba. false, sin
--     renglón, si la compra no existe. El renglón se escribe antes y no después a propósito. Así ninguna consulta que
--     llegue a dar un acceso se queda sin rastro, aunque la función se caiga a la mitad
--   - course_payment_recheck_target(p_checkout). Lo que la Edge Function necesita para preguntarle a la pasarela. La
--     pasarela, la forma de pago, la sesión de Stripe o la order de Mercado Pago guardada, el estado y el vencimiento.
--     null si la compra no existe. Solo el servidor, con la llave de servicio
--
-- Reglas
--   - Aquí nada liquida, cierra ni revierte. Eso lo siguen haciendo settle_course_checkout, close_cart_for_session,
--     close_mercadopago_cart y reverse_course_checkout, las mismas que usa el aviso. La Edge Function las llama con un id
--     de aviso propio (recheck y la compra o la order) que no choca con el de la pasarela
--   - La bitácora nunca lleva correos ni nombres. Del detalle solo la pasarela, la forma de pago y el estado
--   - La bitácora solo se agrega. Aquí nada la edita ni la borra
--   - Ninguna de las dos devuelve datos del pagador ni de la tarjeta. La base no los guarda
--
-- No redefine ninguna función anterior. Es idempotente. Sin datos, sin drop de tablas ni delete. Se corre después de
-- 20270121000005_admin_settings_panel.sql. No edita las migraciones anteriores

-- ===================================================================== Bitácora del admin
-- Se suma el tipo nuevo a los que ya existan en el CHECK, sin reemplazar la lista. Idempotente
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
    from unnest(v_current || array['payment_rechecked']) as x;
  alter table public.admin_course_actions drop constraint if exists admin_course_actions_action_check;
  execute format(
    'alter table public.admin_course_actions add constraint admin_course_actions_action_check check (action in (%s))',
    (select string_agg(quote_literal(x), ', ') from unnest(v_all) as x)
  );
end $$;

-- ===================================================================== El permiso y el rastro
-- Con la sesión del administrador. true si la compra existe y quedó su renglón en la bitácora, false si no existe.
-- 28000 sin sesión y 42501 si no es administrador o su dispositivo no es el activo
create or replace function public.admin_begin_payment_recheck(p_checkout uuid) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v public.course_checkouts%rowtype;
begin
  perform public.course_admin_gate();
  select * into v from public.course_checkouts c where c.id = p_checkout;
  if not found then
    return false;
  end if;
  perform public.log_course_action('payment_rechecked', v.user_id, v.id::text,
    jsonb_build_object('provider', v.provider, 'method', v.method, 'status', v.status));
  return true;
end;
$$;

-- ===================================================================== La lectura del servidor
-- {checkout_id, status, provider, method, session_id, expires_at} o null si la compra no existe. session_id es la
-- sesión de Checkout de Stripe o el id de la order de Mercado Pago, y viene en null si la compra nunca abrió su página
-- de pago. Solo el servidor
create or replace function public.course_payment_recheck_target(p_checkout uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'checkout_id', c.id, 'status', c.status, 'provider', c.provider, 'method', c.method,
    'session_id', c.checkout_session_id, 'expires_at', c.expires_at)
  from public.course_checkouts c
  where c.id = p_checkout
$$;

-- ===================================================================== Permisos
revoke all on function public.admin_begin_payment_recheck(uuid) from public, anon, authenticated, service_role;
grant execute on function public.admin_begin_payment_recheck(uuid) to authenticated;
revoke all on function public.course_payment_recheck_target(uuid) from public, anon, authenticated, service_role;
grant execute on function public.course_payment_recheck_target(uuid) to service_role;
