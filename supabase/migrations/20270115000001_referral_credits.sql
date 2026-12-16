-- Créditos por invitar (bloque E3 de docs/PLAN_PREGRADO.md, docs/CREDITOS.md). Quien invita a otro alumno recibe en créditos
-- una parte de lo que esa persona paga, y los usa para pagar menos en su siguiente compra del carrito.
--
-- Reglas
--   - 1 crédito vale 1 peso. El porcentaje, los días de espera, los meses que duran y la parte del precio que pueden cubrir
--     viven en platform_settings, clave credits. Sin ese ajuste, o con uno mal escrito, nadie gana ni usa créditos
--   - Gana quien invitó directo al comprador (user_attribution.inviter_id). Si quien invitó es el promotor que cobra
--     comisión por esa persona (order_attribution con level direct) no gana créditos, porque ya recibe dinero. La base es
--     lo cobrado en dinero, sin contar los créditos que usó el comprador
--   - Una cuenta no gana por sí misma ni por otra con su mismo correo (la misma llave de las comisiones). Deja el aviso
--     credit_skipped
--   - Al pagar, el alumno decide si los usa. La base calcula cuánto, nunca el navegador. No se juntan con un cupón y no
--     aplican a planes
--   - Se apartan al abrir la compra, quedan usados al pagarse y regresan si la compra vence, falla o se cancela. Con una
--     devolución regresan los que se usaron en esa orden, con la fecha de vencimiento que ya tenían. Con un contracargo no
--   - Si la compra que los generó se devuelve o se pierde en una disputa, se anulan. Si ya se habían gastado, el saldo
--     queda en deuda y se descuenta de los siguientes. Con una disputa abierta no se pueden usar
--
-- Qué agrega
--   - credit_ledger, el libro. Solo se agrega. Nadie lo lee ni lo escribe por la API
--       earn      lo ganado por una orden. Cada uno es un lote, con su fecha de disponible y de vencimiento
--       reserve   lo apartado de un lote para una orden hija de una compra (negativo)
--       redeem    esa reserva ya se pagó (monto 0, marca la reserva)
--       release   la compra no se pagó y la reserva regresa a su lote
--       return    la orden pagada con créditos se devolvió y regresan a su lote
--       reversal  la orden que generó el lote se revirtió (negativo)
--     El vencimiento no escribe nada. Un lote vencido deja de contar al sumar, así no depende de una tarea programada
--   - credits_total_mxn en course_checkouts, y el apartado y el cierre de las reservas con un disparador sobre su estado
--   - quote_course_cart y open_course_checkout con un argumento más, p_use_credits. Las versiones anteriores se quitan y
--     quien las llama sin ese argumento sigue funcionando igual
--   - my_credits (lo propio) y admin_list_credit_balances (el admin)
--   - Enganches. order_paid_effects y on_course_order_reversed conservan las comisiones y suman los créditos. En el pago
--     una falla de créditos deja el aviso commission_failed y el cobro sigue. En la reversa el error sube, como en E2.
--     admin_retry_commission repite las dos cosas
--
-- La bandera referralRewards de platform_settings, clave feature_flags, nace apagada por AUSENCIA. Apagada nadie ve ni usa
-- créditos, pero lo ganado sí se anota, para que no se pierda nada de lo que se compre antes de prenderla.
--
-- Es idempotente. Se corre después de 20270114000001_waitlist_code_uses.sql. No edita las migraciones anteriores. Lleva drop
-- function de las dos firmas viejas

-- ===================================================================== El ajuste
insert into public.platform_settings (key, value)
  values ('credits', '{"percent": 10, "availableAfterDays": 7, "expiresMonths": 12, "maxSharePercent": 50}'::jsonb)
  on conflict (key) do nothing;

-- El ajuste validado, o null si falta algo o algo está fuera de rango. maxSharePercent nunca pasa de 50, que es la regla
-- orders_amounts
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
      and v_share > 0 and v_share <= 50) is not true then
    return null;
  end if;
  return jsonb_build_object('percent', v_pct, 'availableAfterDays', v_days, 'expiresMonths', v_months,
    'maxSharePercent', v_share);
end;
$$;

-- ===================================================================== El libro
create table if not exists public.credit_ledger (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('earn', 'reserve', 'redeem', 'release', 'return', 'reversal')),
  -- De quién son los créditos. Sin llaves foráneas, como commission_ledger. El libro no desaparece con una cuenta
  user_id uuid not null,
  -- En earn y reversal, la orden de la persona invitada. En lo demás, la orden que se paga con créditos
  order_id uuid not null,
  -- La compra del carrito que aparta. Solo en reserve, redeem, release y return
  checkout_id uuid,
  amount_mxn numeric(12, 2) not null,
  -- Porcentaje y base congelados al momento del pago, solo en earn
  pct numeric(5, 2) check (pct > 0 and pct <= 30),
  base_mxn numeric(10, 2) check (base_mxn > 0),
  available_at timestamptz,
  expires_at timestamptz,
  -- El renglón earn del que salen o al que regresan
  lot_id bigint references public.credit_ledger (id),
  -- La reserva que se cierra, en redeem, release y return
  reserve_id bigint references public.credit_ledger (id),
  reason text check (reason in ('refund', 'chargeback')),
  created_at timestamptz not null default now(),
  constraint credit_ledger_shape check (
    (kind = 'earn' and amount_mxn > 0 and pct is not null and base_mxn is not null and available_at is not null
      and expires_at > available_at and lot_id is null and reserve_id is null and checkout_id is null and reason is null)
    or (kind <> 'earn' and pct is null and base_mxn is null and available_at is null and expires_at is null
      and lot_id is not null and (
        (kind = 'reserve' and amount_mxn < 0 and checkout_id is not null and reserve_id is null and reason is null)
        or (kind = 'redeem' and amount_mxn = 0 and checkout_id is not null and reserve_id is not null and reason is null)
        or (kind = 'release' and amount_mxn > 0 and checkout_id is not null and reserve_id is not null and reason is null)
        or (kind = 'return' and amount_mxn > 0 and checkout_id is not null and reserve_id is not null
          and reason = 'refund')
        or (kind = 'reversal' and amount_mxn < 0 and checkout_id is null and reserve_id is null and reason is not null)))
  )
);
-- Una orden genera a lo más un lote, un lote se anula una vez, una reserva se cierra una vez y regresa una vez
create unique index if not exists credit_ledger_one_earn on public.credit_ledger (order_id) where kind = 'earn';
create unique index if not exists credit_ledger_one_reversal on public.credit_ledger (lot_id) where kind = 'reversal';
create unique index if not exists credit_ledger_one_reserve on public.credit_ledger (order_id, lot_id)
  where kind = 'reserve';
create unique index if not exists credit_ledger_one_close on public.credit_ledger (reserve_id)
  where kind in ('redeem', 'release');
create unique index if not exists credit_ledger_one_return on public.credit_ledger (reserve_id) where kind = 'return';
create index if not exists credit_ledger_user on public.credit_ledger (user_id, id desc);
create index if not exists credit_ledger_lot on public.credit_ledger (lot_id) where lot_id is not null;
create index if not exists credit_ledger_checkout on public.credit_ledger (checkout_id) where checkout_id is not null;

create or replace function public.credit_append_only() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  raise exception 'El libro de créditos solo se agrega' using errcode = '42501';
end;
$$;
drop trigger if exists credit_ledger_append_only on public.credit_ledger;
create trigger credit_ledger_append_only before update or delete on public.credit_ledger
  for each row execute function public.credit_append_only();
drop trigger if exists credit_ledger_no_truncate on public.credit_ledger;
create trigger credit_ledger_no_truncate before truncate on public.credit_ledger
  for each statement execute function public.credit_append_only();

alter table public.credit_ledger enable row level security;
revoke all on public.credit_ledger from public, anon, authenticated, service_role;
revoke all on sequence public.credit_ledger_id_seq from public, anon, authenticated, service_role;

-- ===================================================================== El saldo
-- Los lotes de una persona con lo que les queda. p_exclude no cuenta lo que apartó esa compra, para volver a cotizarla.
--   live     se puede usar. Puede quedar en negativo si se anuló después de gastarse, y entonces resta de los demás
--   pending  todavía no llega su fecha, o la compra que lo generó tiene una disputa abierta
--   expired  ya venció
create or replace function public.credit_lots(p_user uuid, p_exclude uuid default null)
returns table (lot_id bigint, state text, remaining numeric, available_at timestamptz, expires_at timestamptz)
language sql stable security definer set search_path = public, pg_temp as $$
  select e.id,
    case
      when e.expires_at <= now() then 'expired'
      when e.available_at > now() then 'pending'
      when exists (select 1 from public.orders o where o.id = e.order_id and o.status = 'disputed')
        and not exists (select 1 from public.course_order_reversals rv where rv.order_id = e.order_id) then 'pending'
      else 'live'
    end,
    e.amount_mxn + coalesce((
      select sum(x.amount_mxn) from public.credit_ledger x
      where x.lot_id = e.id and (p_exclude is null or x.checkout_id is distinct from p_exclude)), 0),
    e.available_at, e.expires_at
  from public.credit_ledger e
  where e.user_id = p_user and e.kind = 'earn'
$$;

create or replace function public.credit_available(p_user uuid, p_exclude uuid default null) returns numeric
language sql stable security definer set search_path = public, pg_temp as $$
  select greatest(coalesce(sum(l.remaining) filter (where l.state = 'live'), 0), 0)
  from public.credit_lots(p_user, p_exclude) l
$$;

-- ===================================================================== Ganar
-- La llama order_paid_effects en cada aviso de pago, también en los repetidos. Una orden deja a lo más un lote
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
  v_from := o.paid_at + make_interval(days => (v ->> 'availableAfterDays')::integer);
  insert into public.credit_ledger (kind, user_id, order_id, amount_mxn, pct, base_mxn, available_at, expires_at)
    values ('earn', a.inviter_id, p_order, v_amount, (v ->> 'percent')::numeric, o.charged_mxn, v_from,
      v_from + make_interval(months => (v ->> 'expiresMonths')::integer))
    on conflict do nothing;
end;
$$;

-- Una orden pagada se revirtió. Anula el lote que generó y, si fue una devolución, regresa a quien compró los créditos que
-- usó en ella. Idempotente
create or replace function public.credit_reverse_for_order(p_order uuid, p_reason text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if p_reason is null or p_reason not in ('refund', 'chargeback') then
    return;
  end if;
  insert into public.credit_ledger (kind, user_id, order_id, amount_mxn, lot_id, reason)
    select 'reversal', e.user_id, e.order_id, -e.amount_mxn, e.id, p_reason
    from public.credit_ledger e
    where e.kind = 'earn' and e.order_id = p_order
    on conflict do nothing;
  if p_reason = 'refund' then
    insert into public.credit_ledger (kind, user_id, order_id, checkout_id, amount_mxn, lot_id, reserve_id, reason)
      select 'return', r.user_id, r.order_id, r.checkout_id, -r.amount_mxn, r.lot_id, r.id, 'refund'
      from public.credit_ledger r
      where r.kind = 'reserve' and r.order_id = p_order
        and exists (select 1 from public.credit_ledger x where x.kind = 'redeem' and x.reserve_id = r.id)
      on conflict do nothing;
  end if;
end;
$$;

-- ===================================================================== Usar en el carrito
-- Aplica créditos a lo que calculó course_cart_lines. Con cupón, con el carrito rechazado o sin saldo lo devuelve igual.
-- Cada renglón se cubre a lo más en maxSharePercent y nunca baja de minLineMxn, y el total no baja de minChargeMxn. Se
-- reparte en proporción, en centavos hacia abajo, y los centavos que sobran van al primer renglón donde quepan. p_cap es un
-- tope más, para que una compra que ya tiene su página de pago abierta se cotice igual que como se abrió. No escribe nada
create or replace function public.credit_apply_to_lines(p_user uuid, p_result jsonb, p_exclude uuid, p_cap numeric)
returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v jsonb := public.credit_settings();
  v_cart jsonb := public.course_cart_settings();
  v_min_line bigint := coalesce(((v_cart ->> 'minLineMxn')::numeric * 100)::bigint, 1);
  v_min_charge bigint := coalesce(((v_cart ->> 'minChargeMxn')::numeric * 100)::bigint, 1);
  v_lines jsonb := p_result -> 'lines';
  v_out jsonb := '[]'::jsonb;
  v_n integer;
  v_caps bigint[] := '{}';
  v_use bigint[] := '{}';
  v_sum bigint := 0;
  v_total bigint;
  v_left bigint;
  v_list bigint;
  v_extra bigint;
  v_charged bigint := (p_result ->> 'amount_cents')::bigint;
  i integer;
begin
  if (p_result ->> 'ok')::boolean is not true or v is null or (p_result ->> 'discount_total_mxn')::numeric > 0 then
    return p_result;
  end if;
  v_n := jsonb_array_length(v_lines);
  for i in 0 .. v_n - 1 loop
    v_list := (v_lines -> i ->> 'list_cents')::bigint;
    v_caps := v_caps || greatest(0,
      least(floor(v_list * (v ->> 'maxSharePercent')::numeric / 100)::bigint, v_list - v_min_line));
    v_sum := v_sum + v_caps[i + 1];
  end loop;
  v_total := least(floor(public.credit_available(p_user, p_exclude) * 100)::bigint, v_sum, v_charged - v_min_charge,
    (p_cap * 100)::bigint);
  if v_total <= 0 then
    return p_result;
  end if;
  v_left := v_total;
  for i in 1 .. v_n loop
    v_use := v_use || floor(v_total::numeric * v_caps[i] / v_sum)::bigint;
    v_left := v_left - v_use[i];
  end loop;
  for i in 1 .. v_n loop
    v_extra := least(v_left, v_caps[i] - v_use[i]);
    v_use[i] := v_use[i] + v_extra;
    v_left := v_left - v_extra;
    v_out := v_out || jsonb_build_array((v_lines -> (i - 1)) || jsonb_build_object(
      'credits_mxn', v_use[i]::numeric / 100,
      'credits_cents', v_use[i],
      'charged_mxn', ((v_lines -> (i - 1) ->> 'list_cents')::bigint - v_use[i])::numeric / 100,
      'amount_cents', (v_lines -> (i - 1) ->> 'list_cents')::bigint - v_use[i]));
  end loop;
  return p_result || jsonb_build_object('lines', v_out, 'credits_total_mxn', v_total::numeric / 100,
    'charged_total_mxn', (v_charged - v_total)::numeric / 100, 'amount_cents', v_charged - v_total);
end;
$$;

-- Aparta los créditos de una compra recién abierta, orden por orden, empezando por los que vencen antes. La llama
-- open_course_checkout con el candado del alumno tomado. Si el saldo no alcanza lanza un error y la compra no se abre
create or replace function public.credit_reserve_for_checkout(p_checkout uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  o record;
  l record;
  v_need numeric;
  v_take numeric;
begin
  for o in
    select x.id, x.user_id, x.credits_applied_mxn from public.orders x
    where x.checkout_id = p_checkout and x.credits_applied_mxn > 0 order by x.created_at, x.id
  loop
    if public.credit_available(o.user_id) < o.credits_applied_mxn then
      raise exception 'No hay créditos suficientes' using errcode = '22023';
    end if;
    v_need := o.credits_applied_mxn;
    for l in
      select c.lot_id, c.remaining from public.credit_lots(o.user_id) c
      where c.state = 'live' and c.remaining > 0 order by c.expires_at, c.lot_id
    loop
      exit when v_need <= 0;
      v_take := least(v_need, l.remaining);
      insert into public.credit_ledger (kind, user_id, order_id, checkout_id, amount_mxn, lot_id)
        values ('reserve', o.user_id, o.id, p_checkout, -v_take, l.lot_id);
      v_need := v_need - v_take;
    end loop;
  end loop;
end;
$$;

-- ===================================================================== La compra del carrito
alter table public.course_checkouts add column if not exists credits_total_mxn numeric(10, 2) not null default 0;
alter table public.course_checkouts drop constraint if exists course_checkouts_amounts;
alter table public.course_checkouts add constraint course_checkouts_amounts check (
  charged_total_mxn = list_total_mxn - discount_total_mxn - credits_total_mxn
  and credits_total_mxn >= 0 and credits_total_mxn * 2 <= list_total_mxn
  -- Un cupón nunca se junta con créditos, igual que en orders_amounts
  and (discount_total_mxn = 0 or credits_total_mxn = 0)
);

-- La de 20270102000002 con credits_total_mxn entre lo que no cambia
create or replace function public.course_checkouts_guard() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if tg_op = 'DELETE' then
    if coalesce(current_setting('app.erasing_user', true), '') = old.user_id::text
       or not exists (select 1 from auth.users where id = old.user_id) then
      return old;
    end if;
    raise exception 'Las compras no se borran' using errcode = '42501';
  end if;
  if tg_op = 'INSERT' then
    new.created_at := now();
    new.updated_at := now();
    new.paid_at := null;
    new.status := 'pending';
    return new;
  end if;
  if (new.id, new.user_id, new.provider, new.coupon_id, new.list_total_mxn, new.discount_total_mxn,
      new.credits_total_mxn, new.charged_total_mxn, new.created_at)
     is distinct from (old.id, old.user_id, old.provider, old.coupon_id, old.list_total_mxn, old.discount_total_mxn,
      old.credits_total_mxn, old.charged_total_mxn, old.created_at) then
    raise exception 'Lo que fija una compra no cambia' using errcode = '42501';
  end if;
  if new.status is distinct from old.status
     and not (old.status = 'pending' and new.status in ('paid', 'expired', 'failed', 'canceled')) then
    raise exception 'La compra no puede pasar de % a %', old.status, new.status using errcode = '42501';
  end if;
  if new.method is distinct from old.method and (old.status <> 'pending' or old.checkout_session_id is not null) then
    raise exception 'La forma de pago solo cambia antes de abrir la sesión' using errcode = '42501';
  end if;
  if old.checkout_session_id is not null and new.checkout_session_id is distinct from old.checkout_session_id then
    raise exception 'La sesión de una compra no cambia' using errcode = '42501';
  end if;
  if old.payment_intent_id is not null and new.payment_intent_id is distinct from old.payment_intent_id then
    raise exception 'El cobro de una compra no cambia' using errcode = '42501';
  end if;
  if new.paid_at is distinct from old.paid_at and (old.paid_at is not null or new.status <> 'paid') then
    raise exception 'La fecha de pago se pone al pasar a paid y no cambia' using errcode = '42501';
  end if;
  new.updated_at := now();
  return new;
end;
$$;

-- El único lugar donde se cierra una reserva. Pagada la compra, los créditos quedan usados. Vencida, fallida o cancelada,
-- regresan. Va en un disparador para que valga sin importar qué función cierre la compra
create or replace function public.course_checkouts_credits() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into public.credit_ledger (kind, user_id, order_id, checkout_id, amount_mxn, lot_id, reserve_id)
    select case when new.status = 'paid' then 'redeem' else 'release' end, r.user_id, r.order_id, r.checkout_id,
      case when new.status = 'paid' then 0 else -r.amount_mxn end, r.lot_id, r.id
    from public.credit_ledger r
    where r.kind = 'reserve' and r.checkout_id = new.id
    on conflict do nothing;
  return null;
end;
$$;
drop trigger if exists course_checkouts_credits on public.course_checkouts;
create trigger course_checkouts_credits after update of status on public.course_checkouts
  for each row when (old.status = 'pending' and new.status <> 'pending' and new.credits_total_mxn > 0)
  execute function public.course_checkouts_credits();

-- La de 20270102000002 con los créditos de la compra y de cada renglón
create or replace function public.course_checkout_json(p_checkout uuid, p_existing boolean) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'ok', true, 'existing', p_existing, 'checkout_id', c.id, 'checkout_session_id', c.checkout_session_id,
    'method', c.method, 'expires_at', c.expires_at, 'amount_cents', (c.charged_total_mxn * 100)::bigint,
    'list_total_mxn', c.list_total_mxn, 'discount_total_mxn', c.discount_total_mxn,
    'credits_total_mxn', c.credits_total_mxn,
    'charged_total_mxn', c.charged_total_mxn, 'coupon_code', cp.code,
    'lines', coalesce((
      select jsonb_agg(jsonb_build_object(
        'order_id', o.id, 'product_id', o.product_id, 'title', public.course_email_title(o.id),
        'list_cents', (o.list_price_mxn * 100)::bigint, 'discount_cents', (o.discount_mxn * 100)::bigint,
        'credits_cents', (o.credits_applied_mxn * 100)::bigint,
        'amount_cents', (o.charged_mxn * 100)::bigint) order by o.created_at, o.id)
      from public.orders o where o.checkout_id = c.id), '[]'::jsonb))
  from public.course_checkouts c
  left join public.coupons cp on cp.id = c.coupon_id
  where c.id = p_checkout
$$;

-- La cotización, con créditos. p_use_credits en null decide sola. Los usa si el alumno ya tiene una compra en espera de
-- estos mismos cursos abierta con créditos (salió de la página de pago y regresó), y si no, no. Con la bandera prendida
-- agrega credits {available_mxn, usable_mxn, max_share_percent}, lo que tiene y lo que cabe en este carrito. Con cupón lo que
-- cabe es 0. Lo demás no cambia
drop function if exists public.quote_course_cart(uuid[], text);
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
  v_base := public.coupon_student_answer(v_user, public.course_cart_lines(v_user, p_products, p_coupon, null));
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

-- La de 20270109000001 con p_use_credits. Una compra con créditos y una sin ellos no se reusan entre sí. Si el saldo cambió
-- y el total ya no es el que el alumno vio, contesta price_changed como siempre
drop function if exists public.open_course_checkout(uuid, uuid[], text, text, bigint);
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

-- La de 20270102000002 con credits_mxn en cada curso
create or replace function public.my_checkout_status(p_checkout uuid)
returns table (
  id uuid, status text, method text, list_total_mxn numeric, discount_total_mxn numeric, charged_total_mxn numeric,
  coupon_code text, paid_at timestamptz, expires_at timestamptz, items jsonb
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
    select c.id, c.status, c.method, c.list_total_mxn::numeric, c.discount_total_mxn::numeric,
      c.charged_total_mxn::numeric, cp.code, c.paid_at, c.expires_at,
      coalesce((
        select jsonb_agg(jsonb_build_object(
          'order_id', o.id, 'product_id', o.product_id, 'title', public.course_email_title(o.id),
          'status', o.status, 'charged_mxn', o.charged_mxn, 'discount_mxn', o.discount_mxn,
          'credits_mxn', o.credits_applied_mxn,
          'has_access', exists (
            select 1 from public.access_grants g
            where g.order_id = o.id and g.revoked_at is null and g.starts_at <= now() and g.ends_at > now()))
          order by o.created_at, o.id)
        from public.orders o where o.checkout_id = c.id), '[]'::jsonb)
    from public.course_checkouts c
    left join public.coupons cp on cp.id = c.coupon_id
    where c.id = p_checkout and c.user_id = v_user;
end;
$$;

-- ===================================================================== Los enganches
create or replace function public.order_paid_effects(p_order uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  begin
    perform public.commission_accrue_for_order(p_order);
  exception when others then
    perform public.commission_failure_alert(p_order, 'accrual', sqlstate);
  end;
  begin
    perform public.credit_accrue_for_order(p_order);
  exception when others then
    perform public.commission_failure_alert(p_order, 'credits', sqlstate);
  end;
end;
$$;

create or replace function public.on_course_order_reversed(p_order uuid, p_reason text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.commission_reverse_for_order(p_order, p_reason);
  perform public.credit_reverse_for_order(p_order, p_reason);
end;
$$;

-- La de 20261223000001 con los créditos. rows_added cuenta los renglones de los dos libros
create or replace function public.admin_retry_commission(p_order uuid) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_reason text;
  v_before integer;
  v_after integer;
begin
  perform public.course_admin_gate();
  if p_order is null or not exists (select 1 from public.orders o where o.id = p_order) then
    raise exception 'Esa orden no existe' using errcode = '22023';
  end if;
  select (select count(*) from public.commission_ledger l where l.order_id = p_order)
    + (select count(*) from public.credit_ledger c where c.order_id = p_order) into v_before;
  perform public.commission_accrue_for_order(p_order);
  perform public.credit_accrue_for_order(p_order);
  select rv.reason into v_reason from public.course_order_reversals rv where rv.order_id = p_order;
  if v_reason is not null then
    perform public.commission_reverse_for_order(p_order, v_reason);
    perform public.credit_reverse_for_order(p_order, v_reason);
  end if;
  select (select count(*) from public.commission_ledger l where l.order_id = p_order)
    + (select count(*) from public.credit_ledger c where c.order_id = p_order) into v_after;
  perform public.log_course_action('commission_retried', null, p_order::text,
    jsonb_build_object('rows_added', v_after - v_before));
  return jsonb_build_object('order_id', p_order, 'rows_added', v_after - v_before, 'reversed', v_reason is not null);
end;
$$;

-- ===================================================================== Lo que ve cada quien
-- Mis créditos. Solo lo de quien la llama, con sesión y dispositivo activo. Con la bandera apagada devuelve enabled en
-- falso. Como my_commissions, no lleva nada de quien compró, ni la hora, ni la razón de una anulación, ni rastro de una
-- disputa. Los renglones son lo ganado (earn) y lo usado por compra (use), del más nuevo al más viejo. Una compra que no
-- se pagó o que se devolvió completa no deja renglón, porque sus créditos ya regresaron al saldo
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
      (e.available_at at time zone v_tz)::date as available_on, (e.expires_at at time zone v_tz)::date as expires_on,
      case
        when exists (select 1 from public.credit_ledger x where x.kind = 'reversal' and x.lot_id = e.id) then 'reversed'
        when e.expires_at <= now() then 'expired'
        when e.available_at > now() then 'pending'
        else 'available' end as status
    from public.credit_ledger e where e.user_id = v_uid and e.kind = 'earn'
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
      'available_after_days', v_settings -> 'availableAfterDays', 'expires_months', v_settings -> 'expiresMonths',
      'max_share_percent', v_settings -> 'maxSharePercent'),
    'summary', jsonb_build_object('available_mxn', public.credit_available(v_uid), 'pending_mxn', v_pending,
      'next_expiry_on', to_char((v_next at time zone v_tz)::date, 'YYYY-MM-DD'), 'next_expiry_mxn', v_next_mxn),
    'total', v_total, 'rows', v_rows);
end;
$$;

-- El saldo de cada persona, para el admin. reserved es lo apartado en compras en espera y used lo ya usado. net es la suma
-- de lo vigente sin recortar, y en negativo es una deuda
create or replace function public.admin_list_credit_balances()
returns table (
  user_id uuid, alias text, email text, earned_mxn numeric, available_mxn numeric, pending_mxn numeric,
  reserved_mxn numeric, used_mxn numeric, expired_mxn numeric, net_mxn numeric
)
language plpgsql volatile security definer set search_path = public, pg_temp as $$
begin
  perform public.course_admin_gate();
  return query
    with people as (
      select c.user_id as uid,
        sum(c.amount_mxn) filter (where c.kind in ('earn', 'reversal')) as earned,
        -coalesce(sum(c.amount_mxn) filter (where c.kind = 'reserve' and not exists (
          select 1 from public.credit_ledger x where x.reserve_id = c.id)), 0) as reserved,
        -coalesce(sum(c.amount_mxn) filter (where (c.kind = 'reserve' and exists (
          select 1 from public.credit_ledger x where x.reserve_id = c.id and x.kind = 'redeem')) or c.kind = 'return'), 0)
          as used
      from public.credit_ledger c group by c.user_id
    )
    select p.uid, pr.alias::text, u.email::text, coalesce(p.earned, 0), public.credit_available(p.uid),
      coalesce(s.pending, 0), p.reserved, p.used, coalesce(s.expired, 0), coalesce(s.net, 0)
    from people p
    left join auth.users u on u.id = p.uid
    left join public.profiles pr on pr.id = p.uid
    cross join lateral (
      select sum(l.remaining) filter (where l.state = 'pending') as pending,
        sum(l.remaining) filter (where l.state = 'expired' and l.remaining > 0) as expired,
        sum(l.remaining) filter (where l.state = 'live') as net
      from public.credit_lots(p.uid) l
    ) s
    order by 5 desc, p.uid;
end;
$$;

-- ===================================================================== Relleno hacia atrás
-- Las órdenes pagadas que todavía no tienen su lote. available_at se cuenta desde la fecha del pago. Idempotente. Una orden
-- que falla deja su aviso y no frena a las demás
do $$
declare
  r record;
begin
  for r in
    select o.id from public.orders o
    where o.paid_at is not null and o.status in ('paid', 'disputed')
      and not exists (select 1 from public.credit_ledger l where l.kind = 'earn' and l.order_id = o.id)
    order by o.paid_at, o.id
  loop
    begin
      perform public.credit_accrue_for_order(r.id);
    exception when others then
      perform public.commission_failure_alert(r.id, 'credits_backfill', sqlstate);
    end;
  end loop;
end $$;

-- ===================================================================== Permisos de las funciones
-- Internas. Nadie las ejecuta por la API
revoke all on function public.credit_settings() from public, anon, authenticated, service_role;
revoke all on function public.credit_append_only() from public, anon, authenticated, service_role;
revoke all on function public.credit_lots(uuid, uuid) from public, anon, authenticated, service_role;
revoke all on function public.credit_available(uuid, uuid) from public, anon, authenticated, service_role;
revoke all on function public.credit_accrue_for_order(uuid) from public, anon, authenticated, service_role;
revoke all on function public.credit_reverse_for_order(uuid, text) from public, anon, authenticated, service_role;
revoke all on function public.credit_apply_to_lines(uuid, jsonb, uuid, numeric)
  from public, anon, authenticated, service_role;
revoke all on function public.credit_reserve_for_checkout(uuid) from public, anon, authenticated, service_role;
revoke all on function public.course_checkouts_credits() from public, anon, authenticated, service_role;
revoke all on function public.course_checkouts_guard() from public, anon, authenticated, service_role;
revoke all on function public.course_checkout_json(uuid, boolean) from public, anon, authenticated, service_role;
revoke all on function public.order_paid_effects(uuid) from public, anon, authenticated, service_role;
revoke all on function public.on_course_order_reversed(uuid, text) from public, anon, authenticated, service_role;
-- Del servidor
revoke all on function public.open_course_checkout(uuid, uuid[], text, text, bigint, boolean)
  from public, anon, authenticated, service_role;
grant execute on function public.open_course_checkout(uuid, uuid[], text, text, bigint, boolean) to service_role;
-- Del alumno, con sesión y dispositivo activo
revoke all on function public.quote_course_cart(uuid[], text, boolean) from public, anon, authenticated, service_role;
grant execute on function public.quote_course_cart(uuid[], text, boolean) to authenticated;
revoke all on function public.my_checkout_status(uuid) from public, anon, authenticated, service_role;
grant execute on function public.my_checkout_status(uuid) to authenticated;
revoke all on function public.my_credits(integer, integer) from public, anon, authenticated, service_role;
grant execute on function public.my_credits(integer, integer) to authenticated;
-- Del admin. Cualquier sesión iniciada las ejecuta, pero ellas piden is_admin() y el dispositivo activo
revoke all on function public.admin_retry_commission(uuid) from public, anon, authenticated, service_role;
grant execute on function public.admin_retry_commission(uuid) to authenticated;
revoke all on function public.admin_list_credit_balances() from public, anon, authenticated, service_role;
grant execute on function public.admin_list_credit_balances() to authenticated;
