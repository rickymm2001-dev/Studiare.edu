-- Buscador de compras y detalle de una orden para el administrador (auditoría de paneles del 17 de diciembre de 2026).
--
-- El problema. Cuando un alumno escribe «pagué y no tengo acceso», el panel solo dejaba filtrar las compras por estado
-- (admin_list_orders) y abrir una por su id desde un aviso (admin_order). No había forma de llegar a una compra por el
-- correo del alumno, por la fecha, por la forma de pago ni por el número que el alumno copia de su comprobante, y la
-- lista no decía qué acceso dio la compra ni si se devolvió
--
-- Qué agrega, solo lectura
--   - admin_search_orders. Las compras, de la más reciente a la más antigua, con filtros opcionales que se combinan.
--     Parte del correo del alumno, rango de fechas (el día en la hora de la plataforma, y cuenta si la compra se creó o
--     se pagó en el rango, porque una ficha de OXXO se paga días después de sacarla), estado, forma de pago y el
--     identificador de la pasarela (el cobro o la sesión de Stripe, la order o el pago de Mercado Pago, el reembolso de
--     Stripe, o el id de la orden o de la compra del carrito). Trae lo mismo que admin_list_orders más el descuento, el
--     cupón, el proveedor, el vencimiento y la compra del carrito. Pagina y topa en 1000 renglones por llamada, para
--     que el panel pueda bajar el resultado a CSV en pocas llamadas
--   - admin_order_detail. Una orden completa. Qué se compró con sus nombres (clase, unidad y curso), montos y moneda,
--     cupón, pasarela y sus identificadores, fechas (creada, pagada, vence), el acceso que generó con su vigencia y su
--     estado, la solicitud de devolución, la reversa y la última disputa. null si la orden no existe
--
-- Reglas
--   - Las dos piden course_admin_gate (sesión, admin o dueño con su segundo factor y dispositivo activo), la misma
--     compuerta que el resto del panel. Un alumno o un instructor reciben 42501 y sin sesión 28000
--   - Solo leen. No tocan órdenes, libros de dinero ni bitácoras, y no dejan renglón en la bitácora del administrador,
--     que no guarda correos ni nombres. El correo buscado viaja en el cuerpo de la petición y no se guarda
--   - Los identificadores de la pasarela solo salen aquí, para el administrador. admin_list_orders sigue sin traerlos
--
-- No redefine nada. Es idempotente y solo agrega. Sin tablas, sin datos, sin drop ni delete. Se corre después de
-- 20270119000001_mercadopago_orders.sql. No edita las migraciones anteriores

-- ===================================================================== Buscar compras
create or replace function public.admin_search_orders(
  p_email text default null, p_from date default null, p_to date default null, p_status text default null,
  p_method text default null, p_reference text default null, p_limit integer default 25, p_offset integer default 0
) returns table (
  id uuid, user_id uuid, alias text, email text, kind text, title text, list_price_mxn numeric,
  credits_applied_mxn numeric, discount_mxn numeric, charged_mxn numeric, method text, provider text, status text,
  created_at timestamptz, paid_at timestamptz, expires_at timestamptz, coupon_code text, checkout_id uuid,
  incident_count bigint, total bigint
)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
declare
  v_tz constant text := 'America/Mexico_City';
  v_limit integer := least(greatest(coalesce(p_limit, 25), 1), 1000);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_email text := nullif(btrim(coalesce(p_email, '')), '');
  v_ref text := nullif(btrim(coalesce(p_reference, '')), '');
  v_like text;
  v_from timestamptz;
  v_until timestamptz;
begin
  perform public.course_admin_gate();
  if p_status is not null and p_status not in
     ('pending', 'paid', 'expired', 'failed', 'canceled', 'refunded', 'disputed') then
    raise exception 'Ese estado de orden no existe' using errcode = '22023';
  end if;
  if p_method is not null and p_method not in ('card', 'oxxo', 'spei', 'mercadopago') then
    raise exception 'Esa forma de pago no existe' using errcode = '22023';
  end if;
  if v_email is not null and char_length(v_email) < 3 then
    raise exception 'Escribe al menos tres letras del correo' using errcode = '22023';
  end if;
  if v_ref is not null and (char_length(v_ref) < 4 or char_length(v_ref) > 255) then
    raise exception 'El identificador lleva de 4 a 255 caracteres' using errcode = '22023';
  end if;
  if p_from is not null and p_to is not null and p_from > p_to then
    raise exception 'La fecha inicial va antes de la final' using errcode = '22023';
  end if;
  if v_email is not null then
    v_like := '%' || replace(replace(replace(v_email, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  end if;
  -- El día completo en la hora de la plataforma. El fin es el inicio del día siguiente, sin incluirlo
  v_from := case when p_from is null then '-infinity'::timestamptz else p_from::timestamp at time zone v_tz end;
  v_until := case when p_to is null then 'infinity'::timestamptz else (p_to + 1)::timestamp at time zone v_tz end;
  return query
    select o.id, o.user_id, pr.alias, u.email::text, p.kind,
      coalesce(public.course_target_title(p.lesson_id, p.block_id, p.subject_id), p.plan),
      o.list_price_mxn::numeric, o.credits_applied_mxn::numeric, o.discount_mxn::numeric, o.charged_mxn::numeric,
      o.method, o.provider, o.status, o.created_at, o.paid_at, coalesce(o.expires_at, c.expires_at),
      (select cp.code from public.coupons cp where cp.id = coalesce(o.coupon_id, c.coupon_id)),
      o.checkout_id,
      (select count(*) from public.order_incidents i where i.order_id = o.id),
      count(*) over ()
    from public.orders o
    join public.products p on p.id = o.product_id
    left join public.course_checkouts c on c.id = o.checkout_id
    left join auth.users u on u.id = o.user_id
    left join public.profiles pr on pr.id = o.user_id
    where (p_status is null or o.status = p_status)
      and (p_method is null or o.method = p_method)
      and (v_like is null or u.email ilike v_like)
      and ((p_from is null and p_to is null)
        or (o.created_at >= v_from and o.created_at < v_until)
        or (o.paid_at is not null and o.paid_at >= v_from and o.paid_at < v_until))
      and (v_ref is null
        or o.id::text = lower(v_ref)
        or o.checkout_id::text = lower(v_ref)
        or o.payment_intent_id = v_ref
        or o.checkout_session_id = v_ref
        or c.payment_intent_id = v_ref
        or c.checkout_session_id = v_ref
        or exists (select 1 from public.payments pay where pay.order_id = o.id and pay.payment_intent_id = v_ref)
        or exists (select 1 from public.course_refund_requests rr
          where rr.order_id = o.id and rr.stripe_refund_id = v_ref))
    order by o.created_at desc, o.id
    limit v_limit offset v_offset;
end;
$$;

-- ===================================================================== Una orden completa
-- Un objeto con todo lo que el administrador necesita para contestar «pagué y no tengo acceso». Una compra pagada con
-- access en null es justo ese caso, la compra entró y no dejó acceso
create or replace function public.admin_order_detail(p_order uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v jsonb;
begin
  perform public.course_admin_gate();
  select
    jsonb_build_object(
      'id', o.id,
      'user_id', o.user_id,
      'alias', pr.alias,
      'email', u.email::text,
      'status', o.status,
      'method', o.method,
      'provider', o.provider,
      'kind', p.kind,
      'title', coalesce(public.course_target_title(p.lesson_id, p.block_id, p.subject_id), p.plan),
      -- De una clase, su unidad y su curso. De una unidad, su curso
      'block_title', (select b.title from public.lessons l join public.blocks b on b.id = l.block_id
        where l.id = p.lesson_id),
      'subject_title', coalesce(
        (select s.title from public.lessons l join public.blocks b on b.id = l.block_id
          join public.subjects s on s.id = b.subject_id where l.id = p.lesson_id),
        (select s.title from public.blocks b join public.subjects s on s.id = b.subject_id where b.id = p.block_id)),
      'access_months', o.access_months,
      'currency', 'MXN',
      'list_price_mxn', o.list_price_mxn,
      'credits_applied_mxn', o.credits_applied_mxn,
      'discount_mxn', o.discount_mxn,
      'charged_mxn', o.charged_mxn,
      'coupon_code', (select cp.code from public.coupons cp where cp.id = coalesce(o.coupon_id, c.coupon_id))
    )
    || jsonb_build_object(
      'checkout_id', o.checkout_id,
      -- Cuántos productos llevó la compra del carrito y lo que se cobró por todos
      'checkout_items', case when o.checkout_id is null then null
        else (select count(*) from public.orders s where s.checkout_id = o.checkout_id) end,
      'checkout_charged_mxn', c.charged_total_mxn,
      'checkout_session_id', coalesce(o.checkout_session_id, c.checkout_session_id),
      'payment_intent_id', coalesce(o.payment_intent_id, c.payment_intent_id),
      'created_at', o.created_at,
      'paid_at', o.paid_at,
      'expires_at', coalesce(o.expires_at, c.expires_at),
      'updated_at', o.updated_at,
      'incident_count', (select count(*) from public.order_incidents i where i.order_id = o.id),
      'access', (select jsonb_build_object(
          'id', g.id, 'scope', g.scope, 'starts_at', g.starts_at, 'ends_at', g.ends_at,
          'revoked_at', g.revoked_at, 'revoke_reason', g.revoke_reason,
          'state', case
            when g.revoked_at is not null then 'revoked'
            when g.ends_at <= now() then 'expired'
            when g.starts_at > now() then 'upcoming'
            else 'active'
          end)
        from public.access_grants g where g.order_id = o.id and g.source = 'purchase'
        -- Si la orden tiene más de un acceso (uno quitado y otro repuesto), manda el que sigue vigente
        order by (g.revoked_at is null) desc, g.ends_at desc, g.id limit 1),
      'refund', (select jsonb_build_object(
          'status', r.status, 'payout', r.payout, 'is_exception', r.is_exception,
          'requested_at', r.created_at, 'resolved_at', r.resolved_at,
          'stripe_refund_id', r.stripe_refund_id, 'transfer_reference', r.transfer_reference,
          'transferred_at', r.transferred_at)
        from public.course_refund_requests r where r.order_id = o.id),
      'reversal', (select jsonb_build_object('reason', x.reason, 'created_at', x.created_at)
        from public.course_order_reversals x where x.order_id = o.id),
      'dispute', (select jsonb_build_object('kind', d.kind, 'created_at', d.created_at)
        from public.order_disputes d where d.order_id = o.id order by d.created_at desc, d.id desc limit 1)
    )
    into v
  from public.orders o
  join public.products p on p.id = o.product_id
  left join public.course_checkouts c on c.id = o.checkout_id
  left join auth.users u on u.id = o.user_id
  left join public.profiles pr on pr.id = o.user_id
  where o.id = p_order;
  return v;
end;
$$;

-- ===================================================================== Permisos de las funciones
revoke all on function public.admin_search_orders(text, date, date, text, text, text, integer, integer)
  from public, anon, authenticated, service_role;
grant execute on function public.admin_search_orders(text, date, date, text, text, text, integer, integer)
  to authenticated;
revoke all on function public.admin_order_detail(uuid) from public, anon, authenticated, service_role;
grant execute on function public.admin_order_detail(uuid) to authenticated;
