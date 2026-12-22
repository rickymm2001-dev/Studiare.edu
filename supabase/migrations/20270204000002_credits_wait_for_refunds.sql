-- Los créditos no se gastan mientras la compra que los generó se puede devolver, y otros arreglos de la segunda revisión de
-- 20270204000001 (docs/cierre/partes/creditos.md).
--
-- Qué cambia
--   1. Un crédito abre cuando cierra el plazo para devolver la compra que lo generó. Antes abría a los 7 días exactos y la
--      devolución se podía pedir hasta el final del séptimo día natural, así que se podía gastar y luego devolver
--   2. Con una solicitud de devolución abierta el crédito queda en espera. Si se rechaza vuelve a abrir. Si se hace, lo anula
--      el asiento reversal que ya escribía credit_reverse_for_order. Nada se edita ni se borra en credit_ledger
--   3. Mis créditos enseña esa misma fecha y ese mismo estado
--   4. El tope de los créditos no pasa de 50 por ciento si no hay un cobro mínimo guardado
--   5. Una compra en 0 no se puede cerrar con algún curso sin pagar
--   6. Las ventas del panel del instructor no cuentan las compras en 0
--   7. Los correos de una devolución dicen que también regresan los créditos, si la compra se pagó con dinero y créditos
--
-- Las funciones salen de su versión más reciente. credit_settings y los dos correos de 20270204000001, credit_lots,
-- credit_accrue_for_order y my_credits de 20270115000001, e instr_sales e instr_sales_by_month de 20261224000001.
--
-- Orden. Va enseguida de 20270204000001 y ANTES de subir el tope a 100. Si 20261224000001, 20270115000001, 20270122000004 o
-- 20270204000001 se vuelven a correr, después va esta. Es idempotente y no toca ninguna fila.
--
-- Cómo deshacerla. Primero el tope a 50, y luego las funciones de los archivos de arriba.

-- ===================================================================== Cuándo abre un crédito
-- Lo más tarde entre su fecha guardada y el primer momento en que su compra ya no se puede devolver. El plazo cuenta días
-- naturales y su último día entra completo, igual que en course_refund_eligibility. p_refunds es course_refund_settings().
-- Sin ese ajuste el alumno no puede pedir devoluciones y vale la fecha guardada
create or replace function public.credit_opens_at(p_available timestamptz, p_paid_at timestamptz, p_refunds jsonb)
returns timestamptz
language sql stable set search_path = public, pg_temp as $$
  select greatest(p_available,
    ((p_paid_at at time zone (p_refunds ->> 'timezone'))::date + (p_refunds ->> 'windowDays')::integer + 1)::timestamp
      at time zone (p_refunds ->> 'timezone'))
$$;

-- La de 20270115000001. available_at ya cuenta el plazo de devolución de hoy, también para los lotes que se guardaron antes
--   live     se puede usar. Puede quedar en negativo si se anuló después de gastarse, y entonces resta de los demás
--   pending  todavía no llega su fecha, o la compra que lo generó tiene una disputa o una solicitud de devolución abierta
--   expired  ya venció
create or replace function public.credit_lots(p_user uuid, p_exclude uuid default null)
returns table (lot_id bigint, state text, remaining numeric, available_at timestamptz, expires_at timestamptz)
language sql stable security definer set search_path = public, pg_temp as $$
  with refunds as materialized (select public.course_refund_settings() as v),
  lots as (
    select e.id, e.order_id, e.amount_mxn, e.expires_at, o.status as order_status, e.available_at as stored_at,
      public.credit_opens_at(e.available_at, o.paid_at, r.v) as opens_at,
      exists (select 1 from public.course_order_reversals rv where rv.order_id = e.order_id) as reversed
    from public.credit_ledger e
    cross join refunds r
    left join public.orders o on o.id = e.order_id
    where e.user_id = p_user and e.kind = 'earn'
  )
  select l.id,
    case
      when l.expires_at <= now() then 'expired'
      when l.stored_at > now() then 'pending'
      -- Ya revertida no hay nada que esperar. Si se gastó, su saldo negativo resta de los demás
      when l.reversed then 'live'
      when l.opens_at > now() or l.order_status = 'disputed' then 'pending'
      when exists (
        select 1 from public.course_refund_requests q
        where q.order_id = l.order_id and q.status in ('requested', 'approved', 'refunding')) then 'pending'
      else 'live'
    end,
    l.amount_mxn + coalesce((
      select sum(x.amount_mxn) from public.credit_ledger x
      where x.lot_id = l.id and (p_exclude is null or x.checkout_id is distinct from p_exclude)), 0),
    l.opens_at, l.expires_at
  from lots l
$$;

-- La de 20270115000001 con lo marcado como nuevo
create or replace function public.credit_accrue_for_order(p_order uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  o public.orders%rowtype;
  a record;
  v jsonb := public.credit_settings();
  v_key text;
  v_amount numeric;
  v_from timestamptz;
begin
  select * into o from public.orders where id = p_order;
  if not found or o.paid_at is null or v is null then
    return;
  end if;
  -- Pagada, o en disputa abierta, o ya revertida (el reintento de una orden devuelta deja el lote y su reversa)
  if o.status not in ('paid', 'disputed')
     and not exists (select 1 from public.course_order_reversals rv where rv.order_id = p_order) then
    return;
  end if;
  if exists (select 1 from public.credit_ledger l where l.kind = 'earn' and l.order_id = p_order) then
    return;
  end if;
  select * into a from public.order_attribution(o.user_id);
  -- Llegó solo, o lo invitó directo el promotor que cobra dinero por su compra
  if a.inviter_id is null or a.level = 'direct' then
    return;
  end if;
  select public.commission_email_key(u.email::text) into v_key from auth.users u where u.id = o.user_id;
  if a.inviter_id = o.user_id or (coalesce(v_key, '') <> '' and exists (
    select 1 from auth.users u where u.id = a.inviter_id and public.commission_email_key(u.email::text) = v_key
  )) then
    perform public.raise_admin_alert('credit_skipped', o.user_id, jsonb_build_object(
      'order_id', p_order, 'reason', case when a.inviter_id = o.user_id then 'self' else 'same_email' end));
    return;
  end if;
  -- La cuenta de quien invitó ya no existe
  if not exists (select 1 from auth.users u where u.id = a.inviter_id) then
    return;
  end if;
  v_amount := round(o.charged_mxn * (v ->> 'percent')::numeric / 100, 2);
  if v_amount <= 0 then
    return;
  end if;
  -- Lo nuevo. Nunca antes de que cierre el plazo para devolver la compra
  v_from := public.credit_opens_at(o.paid_at + make_interval(days => (v ->> 'availableAfterDays')::integer), o.paid_at,
    public.course_refund_settings());
  insert into public.credit_ledger (kind, user_id, order_id, amount_mxn, pct, base_mxn, available_at, expires_at)
    values ('earn', a.inviter_id, p_order, v_amount, (v ->> 'percent')::numeric, o.charged_mxn, v_from,
      v_from + make_interval(months => (v ->> 'expiresMonths')::integer))
    on conflict do nothing;
end;
$$;

-- La de 20270115000001 con lo marcado como nuevo
create or replace function public.my_credits(p_limit integer default 25, p_offset integer default 0) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := auth.uid();
  v_settings jsonb := public.credit_settings();
  v_tz text := public.commission_settings() ->> 'timezone';
  v_pending numeric;
  v_next timestamptz;
  v_next_mxn numeric;
  v_total bigint;
  v_rows jsonb;
begin
  if v_uid is null then
    raise exception 'Hace falta iniciar sesión' using errcode = '28000';
  end if;
  if not public.is_active_device() then
    raise exception 'Este dispositivo no es el activo de la cuenta' using errcode = '42501';
  end if;
  if not public.billing_flag('referralRewards') or v_settings is null then
    return jsonb_build_object('enabled', false);
  end if;
  select coalesce(sum(l.remaining) filter (where l.state = 'pending'), 0),
      min(l.expires_at) filter (where l.state = 'live' and l.remaining > 0)
    into v_pending, v_next from public.credit_lots(v_uid) l;
  select sum(l.remaining) into v_next_mxn from public.credit_lots(v_uid) l
    where l.state = 'live' and l.remaining > 0
      and (l.expires_at at time zone v_tz)::date = (v_next at time zone v_tz)::date;
  with moves as (
    select 'earn'::text as kind, e.amount_mxn as amount, e.id as ord,
      (e.created_at at time zone v_tz)::date as day,
      -- Lo nuevo. La fecha y el estado salen de credit_lots, para decir lo mismo que el saldo. En pausa por una devolución
      -- o una disputa ya pasó su fecha y no se sabe cuándo llegan, así que va sin ella
      case when l.state <> 'pending' or l.available_at > now() then (l.available_at at time zone v_tz)::date end
        as available_on, (e.expires_at at time zone v_tz)::date as expires_on,
      case
        when exists (select 1 from public.credit_ledger x where x.kind = 'reversal' and x.lot_id = e.id) then 'reversed'
        when e.expires_at <= now() then 'expired'
        when l.state = 'pending' then 'pending'
        else 'available' end as status
    from public.credit_ledger e join public.credit_lots(v_uid) l on l.lot_id = e.id
    where e.user_id = v_uid and e.kind = 'earn'
    union all
    select 'use', sum(u.amount_mxn), min(u.id), (min(u.created_at) at time zone v_tz)::date, null, null,
      case when bool_or(u.kind = 'redeem') then 'used' else 'reserved' end
    from public.credit_ledger u
    where u.user_id = v_uid and u.kind in ('reserve', 'redeem', 'release', 'return')
    group by u.checkout_id having sum(u.amount_mxn) <> 0
  ), page as (
    -- Dentro de un mismo día el orden sale de un hash, para que no delate la hora
    select m.*, md5(m.kind || m.ord::text || v_uid::text) as h from moves m
    order by m.day desc, md5(m.kind || m.ord::text || v_uid::text)
    limit least(greatest(coalesce(p_limit, 25), 1), 500) offset greatest(coalesce(p_offset, 0), 0)
  )
  select (select count(*) from moves), coalesce(jsonb_agg(jsonb_build_object(
      'kind', p.kind, 'amount_mxn', p.amount, 'status', p.status, 'created_on', to_char(p.day, 'YYYY-MM-DD'),
      'available_on', to_char(p.available_on, 'YYYY-MM-DD'), 'expires_on', to_char(p.expires_on, 'YYYY-MM-DD')
    ) order by p.day desc, p.h), '[]'::jsonb)
    into v_total, v_rows from page p;
  return jsonb_build_object(
    'enabled', true,
    'rules', jsonb_build_object('percent', v_settings -> 'percent',
      -- Lo nuevo. Los días que de verdad se esperan, si el plazo de devolución es más largo
      'available_after_days', greatest((v_settings ->> 'availableAfterDays')::integer,
        (public.course_refund_settings() ->> 'windowDays')::integer),
      'expires_months', v_settings -> 'expiresMonths',
      'max_share_percent', v_settings -> 'maxSharePercent',
      -- Lo nuevo. Le dice a la página que ya vale la regla de juntarlos con un cupón
      'with_coupon', true),
    'summary', jsonb_build_object('available_mxn', public.credit_available(v_uid), 'pending_mxn', v_pending,
      'next_expiry_on', to_char((v_next at time zone v_tz)::date, 'YYYY-MM-DD'), 'next_expiry_mxn', v_next_mxn),
    'total', v_total, 'rows', v_rows);
end;
$$;

-- ===================================================================== El tope sin un mínimo guardado
-- La de 20270204000001 con lo marcado como nuevo
create or replace function public.credit_settings() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v jsonb;
  v_pct numeric;
  v_days integer;
  v_months integer;
  v_share numeric;
begin
  select s.value into v from public.platform_settings s where s.key = 'credits';
  if v is null or jsonb_typeof(v) <> 'object' then
    return null;
  end if;
  begin
    v_pct := (v ->> 'percent')::numeric;
    v_days := (v ->> 'availableAfterDays')::integer;
    v_months := (v ->> 'expiresMonths')::integer;
    v_share := (v ->> 'maxSharePercent')::numeric;
  exception when others then
    return null;
  end;
  if (v_pct > 0 and v_pct <= 30 and v_days between 0 and 365 and v_months between 1 and 60
      and v_share > 0 and v_share <= 100) is not true then
    return null;
  end if;
  -- Lo nuevo. Sin un cobro mínimo guardado no se pasa de la mitad, porque lo que falta podría ser un monto que la pasarela
  -- no cobra
  if coalesce((public.course_cart_settings() ->> 'minChargeMxn')::numeric, 0) <= 0 then
    v_share := least(v_share, 50);
  end if;
  return jsonb_build_object('percent', v_pct, 'availableAfterDays', v_days, 'expiresMonths', v_months,
    'maxSharePercent', v_share);
end;
$$;

-- ===================================================================== La compra en 0, completa
-- Todo o nada. Al terminar la transacción, una compra pagada en 0 no puede tener un curso en espera, porque ya se gastaron
-- sus créditos y nadie va a cobrar lo que falta. Es un disparador para que valga sin importar qué función la cierre
create or replace function public.course_checkouts_free_complete() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if exists (select 1 from public.orders o where o.checkout_id = new.id and o.paid_at is null) then
    raise exception 'La compra en 0 no se pudo cerrar completa' using errcode = 'P0001';
  end if;
  return null;
end;
$$;
drop trigger if exists course_checkouts_free_complete on public.course_checkouts;
create constraint trigger course_checkouts_free_complete after update of status on public.course_checkouts
  deferrable initially deferred
  for each row when (new.status = 'paid' and new.charged_total_mxn = 0)
  execute function public.course_checkouts_free_complete();

-- ===================================================================== Las ventas del instructor
-- Las de 20261224000001 sin las órdenes en 0
create or replace function public.instr_sales(
  p_from date default null, p_to date default null, p_limit integer default 100, p_offset integer default 0
) returns table (paid_at timestamptz, kind text, title text, subject_title text, amount_mxn numeric)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
begin
  perform public.instr_gate();
  return query
    select o.paid_at, p.kind, coalesce(l.title, b.title, s.title), s.title, o.charged_mxn
    from public.orders o
    join public.products p on p.id = o.product_id
    left join public.lessons l on l.id = p.lesson_id
    left join public.blocks b on b.id = coalesce(p.block_id, l.block_id)
    join public.subjects s on s.id = coalesce(p.subject_id, b.subject_id)
    where o.status = 'paid' and o.charged_mxn > 0 and s.instructor_id = auth.uid()
      and (p_from is null or o.paid_at >= (p_from::timestamp at time zone 'America/Mexico_City'))
      and (p_to is null or o.paid_at < ((p_to + 1)::timestamp at time zone 'America/Mexico_City'))
    order by o.paid_at desc, o.id
    limit greatest(1, least(coalesce(p_limit, 100), 200)) offset greatest(0, coalesce(p_offset, 0));
end;
$$;

create or replace function public.instr_sales_by_month(p_months integer default 12)
returns table (month date, orders bigint, total_mxn numeric)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
begin
  perform public.instr_gate();
  return query
    select date_trunc('month', o.paid_at at time zone 'America/Mexico_City')::date, count(*), sum(o.charged_mxn)
    from public.orders o
    join public.products p on p.id = o.product_id
    left join public.lessons l on l.id = p.lesson_id
    left join public.blocks b on b.id = coalesce(p.block_id, l.block_id)
    join public.subjects s on s.id = coalesce(p.subject_id, b.subject_id)
    where o.status = 'paid' and o.charged_mxn > 0 and s.instructor_id = auth.uid()
      and o.paid_at >= date_trunc('month', now() at time zone 'America/Mexico_City') at time zone 'America/Mexico_City'
        - make_interval(months => greatest(1, least(coalesce(p_months, 12), 36)) - 1)
    group by 1
    order by 1 desc;
end;
$$;

-- ===================================================================== Los correos de una devolución
-- Los de 20270204000001 con lo marcado como nuevo. withCredits solo va si la compra llevó dinero y créditos
create or replace function public.course_refund_request_email() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_title text;
  v_method text;
  v_route text;
  v_note text;
  v_credits boolean;
begin
  begin
    if old.status <> 'requested' or new.status not in ('approved', 'rejected') then
      return null;
    end if;
    -- La devolución solo de créditos queda hecha al aprobarse. Basta con el correo de que ya se hizo
    if new.status = 'approved' and new.payout = 'credits' then
      return null;
    end if;
    if public.email_delivery_state('course_refund_resolved') = 'off' then
      return null;
    end if;
    v_title := public.course_email_title(new.order_id);
    if v_title = '' then
      raise warning 'No se encoló el correo de la solicitud de devolución % porque su orden no tiene título', new.id;
      return null;
    end if;
    if new.status = 'approved' then
      select o.method, case when o.credits_applied_mxn > 0 then true end into v_method, v_credits
        from public.orders o where o.id = new.order_id;
      v_route := case
        when new.payout = 'transfer' and v_method = 'mercadopago' then 'mercadopago'
        when new.payout = 'transfer' then 'transfer'
        when v_method = 'card' then 'card'
        else 'original' end;
    else
      -- El motivo que escribió el admin, en una línea y sin arrobas (la cola no acepta ninguna)
      v_note := nullif(left(btrim(regexp_replace(
        replace(coalesce(new.resolution_note, ''), '@', ' (arroba) '), '\s+', ' ', 'g')), 500), '');
    end if;
    perform public.enqueue_email(
      new.user_id, null, 'course_refund_resolved',
      'course_refund_resolved:' || new.id::text || ':' || new.status,
      jsonb_strip_nulls(jsonb_build_object(
        'title', v_title, 'decision', new.status, 'route', v_route, 'note', v_note,
        -- Lo nuevo. También se pagó con créditos, y regresan
        'withCredits', v_credits)));
  exception when others then
    raise warning 'No se encoló el correo de la solicitud de devolución % (%)', new.id, sqlstate;
  end;
  return null;
end;
$$;

create or replace function public.course_order_reversal_email() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user uuid;
  v_method text;
  v_title text;
  v_by_transfer boolean;
  v_charged numeric;
  v_credits numeric;
begin
  begin
    if new.reason <> 'refund' then
      return null;
    end if;
    if public.email_delivery_state('course_refund_done') = 'off' then
      return null;
    end if;
    select o.user_id, o.method, o.charged_mxn, o.credits_applied_mxn into v_user, v_method, v_charged, v_credits
      from public.orders o where o.id = new.order_id;
    if v_user is null then
      return null;
    end if;
    v_title := public.course_email_title(new.order_id);
    if v_title = '' then
      raise warning 'No se encoló el correo de la devolución de la orden % porque no tiene título', new.order_id;
      return null;
    end if;
    v_by_transfer := exists (
      select 1 from public.course_refund_requests q
      where q.order_id = new.order_id and q.payout = 'transfer' and q.transferred_at is not null);
    perform public.enqueue_email(
      v_user, null, 'course_refund_done', 'course_refund_done:' || new.order_id::text,
      jsonb_build_object('title', v_title, 'route', case
        when v_charged = 0 then 'credits'
        when v_method = 'mercadopago' then 'mercadopago'
        when v_by_transfer then 'transfer'
        when v_method = 'card' then 'card'
        else 'original' end)
        -- Lo nuevo. Además del dinero regresaron créditos
        || case when v_charged > 0 and v_credits > 0 then '{"withCredits": true}'::jsonb else '{}'::jsonb end);
  exception when others then
    raise warning 'No se encoló el correo de la devolución de la orden % (%)', new.order_id, sqlstate;
  end;
  return null;
end;
$$;

-- ===================================================================== Permisos de las funciones
-- Internas. Nadie las ejecuta por la API
revoke all on function public.credit_opens_at(timestamptz, timestamptz, jsonb) from public, anon, authenticated, service_role;
revoke all on function public.credit_lots(uuid, uuid) from public, anon, authenticated, service_role;
revoke all on function public.credit_accrue_for_order(uuid) from public, anon, authenticated, service_role;
revoke all on function public.credit_settings() from public, anon, authenticated, service_role;
revoke all on function public.course_checkouts_free_complete() from public, anon, authenticated, service_role;
revoke all on function public.course_refund_request_email() from public, anon, authenticated, service_role;
revoke all on function public.course_order_reversal_email() from public, anon, authenticated, service_role;
-- Con sesión. Cada una revisa por dentro quién la llama
revoke all on function public.my_credits(integer, integer) from public, anon, authenticated, service_role;
grant execute on function public.my_credits(integer, integer) to authenticated;
revoke all on function public.instr_sales(date, date, integer, integer) from public, anon, authenticated, service_role;
grant execute on function public.instr_sales(date, date, integer, integer) to authenticated;
revoke all on function public.instr_sales_by_month(integer) from public, anon, authenticated, service_role;
grant execute on function public.instr_sales_by_month(integer) to authenticated;

-- La comprobación de solo lectura está en docs/DESPLIEGUE.md. Lo que hace lo revisa coupon_with_credits_test.sql
