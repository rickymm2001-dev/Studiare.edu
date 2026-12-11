-- Carrito de cursos con una sola orden de pago y cupones (docs/CARRITO_Y_CUPONES.md).
--
-- La idea. Una compra del carrito (course_checkouts) agrupa varias órdenes hijas de siempre (orders), una por
-- producto. Cada hija conserva todo lo que ya existía por orden. Su acceso (grant_for_order), su devolución
-- (course_refund_eligibility y course_refund_requests), su comisión (commission_ledger, con base charged_mxn de la
-- hija) y su reversa (reverse_course_order). La compra solo guarda la sesión de Stripe, el cobro, el cupón y los
-- totales. Una orden suelta (checkout_id null) se comporta igual que antes
--
-- Qué agrega
--   - course_checkouts y, en orders, checkout_id, discount_mxn y coupon_id. La regla de montos pasa a ser
--     charged = list - credits - discount. El índice único del cobro de Stripe queda solo para órdenes sueltas,
--     porque las hijas de una compra comparten el cobro
--   - course_cart_lines. La ÚNICA función que arma los renglones, aplica el cupón y revisa los topes. La usan la
--     cotización del alumno y la apertura de la compra
--   - quote_course_cart (el alumno, sin reservar nada), open_course_checkout, attach_cart_session,
--     close_cart_for_session, settle_course_checkout, reverse_course_checkout, course_checkout_of_intent,
--     enqueue_cart_pending_email (el servidor), my_checkout_status y my_checkouts (el alumno) y admin_list_coupons
--   - Redefine, con el mismo nombre y los mismos argumentos
--       orders_guard              las columnas nuevas no cambian y la compra debe ser del mismo alumno
--       open_course_order         una hija pendiente de una compra del carrito no se toma como orden suelta
--       course_order_of_intent    solo órdenes sueltas. Con un cobro compartido devolvería una hija cualquiera
--       admin_begin_course_refund dice si la orden es hija de una compra (checkout_id y partial). La Edge Function
--                                 course-refund manda entonces el monto exacto de la hija a Stripe
--       access_grant_purchase_email una compra del carrito manda UN correo, desde settle_course_checkout
--
-- Es idempotente y solo agrega. Se corre después de 20270102000001_coupons.sql. No edita las migraciones anteriores

-- ===================================================================== La compra del carrito
create table if not exists public.course_checkouts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  method text not null check (method in ('card', 'oxxo', 'spei')),
  status text not null default 'pending' check (status in ('pending', 'paid', 'expired', 'failed', 'canceled')),
  provider text not null default 'stripe' check (provider = 'stripe'),
  checkout_session_id text unique check (char_length(checkout_session_id) between 1 and 255),
  payment_intent_id text unique check (char_length(payment_intent_id) between 1 and 255),
  coupon_id uuid references public.coupons (id),
  list_total_mxn numeric(10, 2) not null check (list_total_mxn > 0),
  discount_total_mxn numeric(10, 2) not null default 0 check (discount_total_mxn >= 0),
  charged_total_mxn numeric(10, 2) not null check (charged_total_mxn > 0),
  expires_at timestamptz,
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint course_checkouts_amounts check (charged_total_mxn = list_total_mxn - discount_total_mxn),
  constraint course_checkouts_coupon check ((coupon_id is null) = (discount_total_mxn = 0)),
  constraint course_checkouts_paid_has_date check ((status = 'paid') = (paid_at is not null))
);
create index if not exists course_checkouts_user on public.course_checkouts (user_id, created_at desc);
create index if not exists course_checkouts_coupon_pending on public.course_checkouts (coupon_id)
  where coupon_id is not null and status = 'pending';

-- Lo que fija una compra no cambia. El estado solo avanza (pending a paid, expired, failed o canceled). La sesión y el
-- cobro se ponen una vez. La forma de pago solo cambia mientras no hay sesión. No se borra, salvo al borrar la cuenta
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
      new.charged_total_mxn, new.created_at)
     is distinct from (old.id, old.user_id, old.provider, old.coupon_id, old.list_total_mxn, old.discount_total_mxn,
      old.charged_total_mxn, old.created_at) then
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
drop trigger if exists course_checkouts_guard on public.course_checkouts;
create trigger course_checkouts_guard before insert or update or delete on public.course_checkouts
  for each row execute function public.course_checkouts_guard();

alter table public.course_checkouts enable row level security;
revoke all on public.course_checkouts from public, anon, authenticated, service_role;
grant select on public.course_checkouts to authenticated;
drop policy if exists course_checkouts_select on public.course_checkouts;
create policy course_checkouts_select on public.course_checkouts for select to authenticated
  using (public.is_admin());

-- ===================================================================== Las órdenes hijas
alter table public.orders add column if not exists checkout_id uuid references public.course_checkouts (id);
alter table public.orders add column if not exists discount_mxn numeric(10, 2) not null default 0;
alter table public.orders add column if not exists coupon_id uuid references public.coupons (id);

-- Todas las órdenes que ya existen tienen descuento 0, así que la regla nueva se cumple al agregarla
alter table public.orders drop constraint if exists orders_amounts;
alter table public.orders add constraint orders_amounts check (
  charged_mxn = list_price_mxn - credits_applied_mxn - discount_mxn
  and credits_applied_mxn * 2 <= list_price_mxn
  and discount_mxn >= 0
  -- Un cupón por compra y nunca junto con créditos
  and (discount_mxn = 0 or credits_applied_mxn = 0)
);
alter table public.orders drop constraint if exists orders_coupon_shape;
alter table public.orders add constraint orders_coupon_shape check (
  (coupon_id is null) = (discount_mxn = 0) and (coupon_id is null or checkout_id is not null)
);

-- Las hijas de una compra comparten el cobro de Stripe. El índice único queda para las órdenes sueltas y un índice
-- simple busca las hijas por su cobro
drop index if exists public.orders_intent_unique;
create unique index if not exists orders_intent_unique on public.orders (provider, payment_intent_id)
  where payment_intent_id is not null and checkout_id is null;
create index if not exists orders_intent on public.orders (provider, payment_intent_id)
  where payment_intent_id is not null;
create index if not exists orders_checkout on public.orders (checkout_id) where checkout_id is not null;

-- La versión de B2 (20261221000001) con lo del carrito. Las tres columnas nuevas no cambian. Una hija nace con su
-- compra pendiente y del mismo alumno, y con el cupón de esa compra
create or replace function public.orders_guard() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if tg_op = 'DELETE' then
    if coalesce(current_setting('app.erasing_user', true), '') = old.user_id::text
       or not exists (select 1 from auth.users where id = old.user_id) then
      return old;
    end if;
    raise exception 'Las órdenes no se borran' using errcode = '42501';
  end if;
  if tg_op = 'INSERT' then
    if new.list_price_mxn is distinct from (select amount_mxn from public.product_prices where id = new.price_id) then
      raise exception 'El precio de lista no es el del producto' using errcode = '22023';
    end if;
    if new.checkout_id is not null and not exists (
      select 1 from public.course_checkouts c
      where c.id = new.checkout_id and c.user_id = new.user_id and c.status = 'pending'
        and (new.coupon_id is null or c.coupon_id = new.coupon_id)
    ) then
      raise exception 'La compra del carrito no es de este alumno o ya se cerró' using errcode = '22023';
    end if;
    -- Los meses de acceso salen del producto en este momento y nadie los pasa
    select p.access_months into new.access_months from public.products p where p.id = new.product_id;
    new.created_at := now();
    new.updated_at := now();
    return new;
  end if;
  if (new.id, new.user_id, new.product_id, new.price_id, new.list_price_mxn, new.credits_applied_mxn,
      new.charged_mxn, new.provider, new.created_at, new.access_months, new.checkout_id, new.discount_mxn,
      new.coupon_id)
     is distinct from (old.id, old.user_id, old.product_id, old.price_id, old.list_price_mxn,
      old.credits_applied_mxn, old.charged_mxn, old.provider, old.created_at, old.access_months, old.checkout_id,
      old.discount_mxn, old.coupon_id) then
    raise exception 'Lo que fija una orden no cambia' using errcode = '42501';
  end if;
  -- El estado solo avanza. pending a paid, expired, failed o canceled. Cualquiera de esos (y paid) a refunded
  -- o disputed, que son un hecho del dinero que llega aunque la orden se haya cerrado. Nada regresa, salvo una
  -- disputa ganada (disputed a paid, con su paid_at, solo desde record_course_dispute). paid_at se pone al pasar
  -- a paid y ya no cambia
  if new.status is distinct from old.status and not (
    (old.status = 'pending' and new.status in ('paid', 'expired', 'failed', 'canceled'))
    or (old.status in ('pending', 'paid', 'expired', 'failed', 'canceled')
        and new.status in ('refunded', 'disputed'))
    or (old.status = 'disputed' and new.status = 'paid' and old.paid_at is not null
        and coalesce(current_setting('app.dispute_won', true), '') = new.id::text)
  ) then
    raise exception 'La orden no puede pasar de % a %', old.status, new.status using errcode = '42501';
  end if;
  if new.paid_at is distinct from old.paid_at
     and (old.paid_at is not null or new.status <> 'paid' or old.status <> 'pending') then
    raise exception 'La fecha de pago se pone al pasar a paid y no cambia' using errcode = '42501';
  end if;
  new.updated_at := now();
  return new;
end;
$$;

-- ===================================================================== Ayudas internas
-- El ajuste course_cart, validado. maxItems entre 1 y 50 (10 si falta). Los mínimos y el tope de OXXO, null si faltan
-- o están mal puestos (sin tope propio)
create or replace function public.course_cart_settings() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v jsonb;
  v_max integer;
  v_min_charge numeric;
  v_min_line numeric;
  v_oxxo numeric;
begin
  select s.value into v from public.platform_settings s where s.key = 'course_cart';
  v := coalesce(v, '{}'::jsonb);
  begin
    v_max := least(greatest((v ->> 'maxItems')::integer, 1), 50);
  exception when others then
    v_max := null;
  end;
  begin
    v_min_charge := round((v ->> 'minChargeMxn')::numeric, 2);
    if v_min_charge <= 0 then v_min_charge := null; end if;
  exception when others then
    v_min_charge := null;
  end;
  begin
    v_min_line := round((v ->> 'minLineMxn')::numeric, 2);
    if v_min_line <= 0 then v_min_line := null; end if;
  exception when others then
    v_min_line := null;
  end;
  begin
    v_oxxo := round((v ->> 'oxxoMaxMxn')::numeric, 2);
    if v_oxxo <= 0 then v_oxxo := null; end if;
  exception when others then
    v_oxxo := null;
  end;
  return jsonb_build_object('maxItems', coalesce(v_max, 10), 'minChargeMxn', v_min_charge, 'minLineMxn', v_min_line,
    'oxxoMaxMxn', v_oxxo);
end;
$$;

-- Si dos productos se traslapan. El mismo producto, una materia y algo de esa materia, o un bloque y una clase suya
create or replace function public.course_products_overlap(p_a uuid, p_b uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  with x as (
    select p.id, p.kind, l.id as lid, coalesce(p.block_id, l.block_id) as bid,
      coalesce(p.subject_id, b.subject_id) as sid
    from public.products p
    left join public.lessons l on l.id = p.lesson_id
    left join public.blocks b on b.id = coalesce(p.block_id, l.block_id)
    where p.id in (p_a, p_b)
  )
  select p_a = p_b or exists (
    select 1 from x x1, x x2
    where x1.id = p_a and x2.id = p_b and x1.sid = x2.sid
      and (x1.kind = 'subject' or x2.kind = 'subject'
        or (x1.bid = x2.bid and (x1.kind = 'block' or x2.kind = 'block' or x1.lid = x2.lid)))
  )
$$;

-- Usos de un cupón que todavía no se pagan. Una compra pendiente con sesión viva, o una sin sesión de las últimas dos
-- horas (la que se está abriendo). Con p_user, solo las de ese alumno. p_exclude deja fuera la compra que se reusa.
-- En SPEI el vencimiento guardado es el de la página de pago, no el de la transferencia, que puede llegar días después.
-- Por eso una compra por SPEI con sesión sigue apartando su uso mientras esté pendiente, hasta 7 días desde que se abrió.
-- Si no, el mismo cupón de un solo uso entraría en otra compra y al pagarse las dos el descuento saldría doble
create or replace function public.coupon_pending_uses(p_coupon uuid, p_user uuid, p_exclude uuid) returns bigint
language sql stable security definer set search_path = public, pg_temp as $$
  select count(*) from public.course_checkouts c
  where c.coupon_id = p_coupon and c.status = 'pending'
    and (p_user is null or c.user_id = p_user)
    and (p_exclude is null or c.id <> p_exclude)
    and (
      (c.checkout_session_id is not null and c.method <> 'spei'
        and (c.expires_at is null or c.expires_at > now()))
      or (c.checkout_session_id is not null and c.method = 'spei'
        and c.created_at > now() - interval '7 days')
      or (c.checkout_session_id is null and c.created_at > now() - interval '2 hours')
    )
$$;

-- Cierra una compra pendiente y sus hijas pendientes como vencidas, fallidas o canceladas. false si ya no estaba
-- pendiente
create or replace function public.course_cart_close(p_checkout uuid, p_status text) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_rows integer;
begin
  if p_status is null or p_status not in ('expired', 'failed', 'canceled') then
    raise exception 'Una compra pendiente solo se cierra como vencida, fallida o cancelada' using errcode = '22023';
  end if;
  update public.course_checkouts set status = p_status where id = p_checkout and status = 'pending';
  get diagnostics v_rows = row_count;
  if v_rows > 0 then
    update public.orders set status = p_status where checkout_id = p_checkout and status = 'pending';
  end if;
  return v_rows > 0;
end;
$$;

-- El título de una compra para el correo. El primero y cuántos más, en una línea, a lo más 200 caracteres
create or replace function public.course_cart_title(p_checkout uuid) returns text
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_first text;
  v_n integer;
begin
  select count(*) into v_n from public.orders o where o.checkout_id = p_checkout;
  select public.course_email_title(o.id) into v_first from public.orders o
    where o.checkout_id = p_checkout order by o.created_at, o.id limit 1;
  if coalesce(v_first, '') = '' then
    return '';
  end if;
  if v_n <= 1 then
    return v_first;
  end if;
  return left(v_first, 160) || ' y ' || (v_n - 1)::text || case when v_n = 2 then ' curso más' else ' cursos más' end;
end;
$$;

-- ===================================================================== Los renglones del carrito
-- La única función que arma una compra. Para cada producto (en el orden recibido) revisa que se venda, su precio
-- vigente y que el alumno no lo tenga ya (con la misma ventana de renovación que open_course_order). Revisa que dos
-- productos no se traslapen y aplica el cupón
--   percent  round(lista * pct / 100, 2) en cada renglón que cubre
--   fixed    repartido en proporción a la lista de los renglones que cubre, en centavos hacia abajo. Los centavos que
--            sobran van al renglón más caro (el primero si empatan)
-- Ningún renglón baja de minLineMxn (0.01 si no hay ajuste). El descuento que no cabe se pierde, no pasa a otro
-- renglón. El total no baja de minChargeMxn. El tope total cuenta usos pagados y compras pendientes, bajo un candado
-- por cupón, y el tope por alumno lo mismo de ese alumno. p_exclude_checkout no cuenta la compra que se reusa
-- Devuelve {ok true, lines, list_total_mxn, discount_total_mxn, charged_total_mxn, coupon_id, coupon_code} o
-- {ok false, reason, ...}. Motivos invalid, too_many_items, unavailable, no_price, already_owned, cart_overlap,
-- coupon_invalid (con coupon_reason not_found, inactive, not_started, expired, exhausted, user_limit,
-- not_applicable) y min_charge. No escribe nada. Solo del servidor. Al alumno le contestan quote_course_cart y
-- open_course_checkout, que pasan la respuesta por coupon_student_answer (ver el tope de intentos más abajo)
create or replace function public.course_cart_lines(
  p_user uuid, p_products uuid[], p_coupon text default null, p_exclude_checkout uuid default null
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_settings jsonb := public.course_cart_settings();
  v_min_line numeric(10, 2) := coalesce((v_settings ->> 'minLineMxn')::numeric, 0.01);
  v_min_charge numeric(10, 2) := (v_settings ->> 'minChargeMxn')::numeric;
  v_n integer := coalesce(cardinality(p_products), 0);
  v_window integer;
  v_code text := nullif(upper(btrim(coalesce(p_coupon, ''))), '');
  v_coupon public.coupons%rowtype;
  v_product public.products%rowtype;
  v_title text;
  v_l uuid;
  v_b uuid;
  v_s uuid;
  v_price uuid;
  v_amount numeric(10, 2);
  v_ids uuid[] := '{}';
  v_prices uuid[] := '{}';
  v_titles text[] := '{}';
  v_kinds text[] := '{}';
  v_subjects uuid[] := '{}';
  v_lists numeric[] := '{}';
  v_disc numeric[] := '{}';
  v_apply boolean[] := '{}';
  v_base numeric;
  v_off numeric;
  v_big integer;
  v_used bigint;
  v_list_total numeric(10, 2) := 0;
  v_disc_total numeric(10, 2) := 0;
  v_lines jsonb := '[]'::jsonb;
  i integer;
  j integer;
begin
  if p_user is null or v_n = 0 or array_position(p_products, null) is not null
     or (select count(distinct x) from unnest(p_products) as x) <> v_n then
    return jsonb_build_object('ok', false, 'reason', 'invalid');
  end if;
  if v_n > (v_settings ->> 'maxItems')::integer then
    return jsonb_build_object('ok', false, 'reason', 'too_many_items', 'max_items', (v_settings ->> 'maxItems')::integer);
  end if;
  begin
    select least(greatest((value ->> 'renewalWindowDays')::integer, 0), 365) into v_window
      from public.platform_settings where key = 'course_checkout';
  exception when others then
    v_window := 0;
  end;
  v_window := coalesce(v_window, 0);

  for i in 1 .. v_n loop
    v_title := null;
    select * into v_product from public.products where id = p_products[i];
    if not found or not v_product.visible or v_product.kind = 'plan' then
      return jsonb_build_object('ok', false, 'reason', 'unavailable', 'product_id', p_products[i]);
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
      return jsonb_build_object('ok', false, 'reason', 'unavailable', 'product_id', p_products[i]);
    end if;
    v_price := null;
    select c.id, c.amount_mxn into v_price, v_amount
      from public.current_product_prices c where c.product_id = p_products[i] and c.billing = 'one_time';
    if v_price is null then
      return jsonb_build_object('ok', false, 'reason', 'no_price', 'product_id', p_products[i]);
    end if;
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
      return jsonb_build_object('ok', false, 'reason', 'already_owned', 'product_id', p_products[i]);
    end if;
    v_ids := v_ids || p_products[i];
    v_prices := v_prices || v_price;
    v_titles := v_titles || v_title;
    v_kinds := v_kinds || v_product.kind;
    v_subjects := v_subjects || v_s;
    v_lists := v_lists || v_amount;
    v_disc := v_disc || 0::numeric;
    v_apply := v_apply || false;
    v_list_total := v_list_total + v_amount;
  end loop;

  for i in 1 .. v_n loop
    for j in i + 1 .. v_n loop
      if public.course_products_overlap(v_ids[i], v_ids[j]) then
        return jsonb_build_object('ok', false, 'reason', 'cart_overlap', 'product_ids', jsonb_build_array(v_ids[i], v_ids[j]));
      end if;
    end loop;
  end loop;

  if v_code is not null then
    if v_code ~ '^[A-Z0-9-]{4,32}$' then
      select * into v_coupon from public.coupons where code = v_code;
    end if;
    if v_coupon.id is null then
      return jsonb_build_object('ok', false, 'reason', 'coupon_invalid', 'coupon_reason', 'not_found');
    elsif not v_coupon.active then
      return jsonb_build_object('ok', false, 'reason', 'coupon_invalid', 'coupon_reason', 'inactive');
    elsif v_coupon.valid_from > now() then
      return jsonb_build_object('ok', false, 'reason', 'coupon_invalid', 'coupon_reason', 'not_started');
    elsif v_coupon.valid_until is not null and v_coupon.valid_until <= now() then
      return jsonb_build_object('ok', false, 'reason', 'coupon_invalid', 'coupon_reason', 'expired');
    end if;
    for i in 1 .. v_n loop
      v_apply[i] := v_coupon.scope = 'all'
        or (v_coupon.scope = 'products' and exists (
          select 1 from public.coupon_targets t where t.coupon_id = v_coupon.id and t.product_id = v_ids[i]))
        or (v_coupon.scope = 'subjects' and exists (
          select 1 from public.coupon_targets t where t.coupon_id = v_coupon.id and t.subject_id = v_subjects[i]));
    end loop;
    if not (true = any (v_apply)) then
      return jsonb_build_object('ok', false, 'reason', 'coupon_invalid', 'coupon_reason', 'not_applicable');
    end if;
    -- Los topes se cuentan con el cupón tomado, para que dos compras al mismo tiempo no se cuelen las dos
    perform pg_advisory_xact_lock(hashtextextended('coupon:' || v_coupon.id::text, 0));
    select count(*) into v_used from public.coupon_redemptions r where r.coupon_id = v_coupon.id and r.user_id = p_user;
    if v_used + public.coupon_pending_uses(v_coupon.id, p_user, p_exclude_checkout) >= v_coupon.max_per_user then
      return jsonb_build_object('ok', false, 'reason', 'coupon_invalid', 'coupon_reason', 'user_limit');
    end if;
    if v_coupon.max_redemptions is not null then
      select count(*) into v_used from public.coupon_redemptions r where r.coupon_id = v_coupon.id;
      if v_used + public.coupon_pending_uses(v_coupon.id, null, p_exclude_checkout) >= v_coupon.max_redemptions then
        return jsonb_build_object('ok', false, 'reason', 'coupon_invalid', 'coupon_reason', 'exhausted');
      end if;
    end if;

    if v_coupon.kind = 'percent' then
      for i in 1 .. v_n loop
        if v_apply[i] then
          v_disc[i] := round(v_lists[i] * v_coupon.percent_off / 100, 2);
        end if;
      end loop;
    else
      select sum(v_lists[k]) into v_base from generate_subscripts(v_lists, 1) as k where v_apply[k];
      v_off := least(v_coupon.amount_off_mxn, v_base);
      v_big := null;
      for i in 1 .. v_n loop
        if v_apply[i] then
          v_disc[i] := floor(v_off * v_lists[i] / v_base * 100) / 100;
          if v_big is null or v_lists[i] > v_lists[v_big] then
            v_big := i;
          end if;
        end if;
      end loop;
      v_disc[v_big] := v_disc[v_big] + (v_off - (select sum(d) from unnest(v_disc) as d));
    end if;
    for i in 1 .. v_n loop
      v_disc[i] := greatest(0, least(v_disc[i], v_lists[i] - v_min_line));
      v_disc_total := v_disc_total + v_disc[i];
    end loop;
    if v_disc_total <= 0 then
      return jsonb_build_object('ok', false, 'reason', 'coupon_invalid', 'coupon_reason', 'not_applicable');
    end if;
  end if;

  if v_min_charge is not null and v_list_total - v_disc_total < v_min_charge then
    return jsonb_build_object('ok', false, 'reason', 'min_charge', 'min_charge_mxn', v_min_charge);
  end if;
  for i in 1 .. v_n loop
    v_lines := v_lines || jsonb_build_object(
      'product_id', v_ids[i], 'price_id', v_prices[i], 'title', v_titles[i], 'kind', v_kinds[i],
      'list_mxn', v_lists[i], 'discount_mxn', v_disc[i], 'charged_mxn', v_lists[i] - v_disc[i],
      'list_cents', (v_lists[i] * 100)::bigint, 'discount_cents', (v_disc[i] * 100)::bigint,
      'amount_cents', ((v_lists[i] - v_disc[i]) * 100)::bigint);
  end loop;
  return jsonb_build_object(
    'ok', true, 'lines', v_lines, 'list_total_mxn', v_list_total, 'discount_total_mxn', v_disc_total,
    'charged_total_mxn', v_list_total - v_disc_total, 'amount_cents', ((v_list_total - v_disc_total) * 100)::bigint,
    'coupon_id', case when v_disc_total > 0 then v_coupon.id end,
    'coupon_code', case when v_disc_total > 0 then v_coupon.code end);
end;
$$;

-- ===================================================================== Tope a los intentos de adivinar cupones
-- Un código corto se adivina probando. Cada cotización o compra que le contesta not_found al alumno se anota aquí, y
-- con 10 en una hora el siguiente intento con cupón contesta too_many_attempts sin mirar el código. Además, al
-- alumno un cupón apagado, que aún no empieza o ya vencido se le contesta not_found, igual que uno que no existe,
-- para que probar códigos no diga cuáles existen. course_cart_lines sigue dando el motivo exacto por dentro.
-- Las filas solo llevan la cuenta y la hora, y se borran al pasar un día
create table if not exists public.coupon_attempts (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  attempted_at timestamptz not null default now()
);
create index if not exists coupon_attempts_user_idx on public.coupon_attempts (user_id, attempted_at);
create index if not exists coupon_attempts_time_idx on public.coupon_attempts (attempted_at);
alter table public.coupon_attempts enable row level security;
revoke all on public.coupon_attempts from public, anon, authenticated, service_role;

create or replace function public.coupon_guess_blocked(p_user uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select count(*) >= 10 from public.coupon_attempts a
  where a.user_id = p_user and a.attempted_at > now() - interval '1 hour'
$$;

-- Lo que se le contesta al alumno a partir de lo que dijo course_cart_lines. Anota el intento fallido
create or replace function public.coupon_student_answer(p_user uuid, p_result jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v jsonb := p_result;
begin
  if coalesce((v ->> 'ok')::boolean, false) or v ->> 'reason' is distinct from 'coupon_invalid' then
    return v;
  end if;
  if v ->> 'coupon_reason' in ('inactive', 'not_started', 'expired') then
    v := v || jsonb_build_object('coupon_reason', 'not_found');
  end if;
  if v ->> 'coupon_reason' = 'not_found' then
    delete from public.coupon_attempts where attempted_at < now() - interval '1 day';
    insert into public.coupon_attempts (user_id) values (p_user);
  end if;
  return v;
end;
$$;

-- ===================================================================== La cotización del alumno
-- Lo que costaría el carrito con o sin cupón, sin reservar nada. Con sesión y desde el dispositivo activo. El cupón se
-- revisa igual que al pagar, pero el uso solo se aparta al abrir la compra
create or replace function public.quote_course_cart(p_products uuid[], p_coupon text default null) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user uuid := auth.uid();
  v_oxxo jsonb;
begin
  if v_user is null then
    raise exception 'Hace falta iniciar sesión' using errcode = '28000';
  end if;
  if not public.is_active_device() then
    raise exception 'Este dispositivo no es el activo de la cuenta' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('course-order:' || v_user::text, 0));
  v_oxxo := jsonb_build_object('oxxo_max_mxn', public.course_cart_settings() -> 'oxxoMaxMxn');
  if nullif(btrim(coalesce(p_coupon, '')), '') is not null and public.coupon_guess_blocked(v_user) then
    return jsonb_build_object('ok', false, 'reason', 'coupon_invalid', 'coupon_reason', 'too_many_attempts') || v_oxxo;
  end if;
  return public.coupon_student_answer(v_user, public.course_cart_lines(v_user, p_products, p_coupon, null)) || v_oxxo;
end;
$$;

-- ===================================================================== Abrir la compra
-- La llama create-cart-checkout con la llave de servicio. p_expected_cents es el total que el alumno vio en la
-- cotización. Si la base calcula otro, contesta price_changed con el total nuevo y no abre nada. Es idempotente. Una
-- compra pendiente del mismo alumno con los mismos productos y el mismo cupón se reusa
--   - con sesión, se devuelve tal cual (la Edge Function decide con Stripe si sigue abierta, como en B1)
--   - sin sesión, se reusa si los renglones no cambiaron, cambiando la forma de pago si hace falta. Si cambiaron se
--     cancela y se abre otra
-- Otra orden pendiente que se traslapa (suelta o de otra compra) con sesión contesta pending_overlap. Sin sesión se
-- cancela. Devuelve {ok true, existing, checkout_id, checkout_session_id, method, expires_at, amount_cents,
-- list_total_mxn, discount_total_mxn, charged_total_mxn, coupon_code, lines [{order_id, product_id, title,
-- list_cents, discount_cents, amount_cents}]} o {ok false, reason, ...}. Motivos los de course_cart_lines más
-- price_changed y method_limit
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
  v_id uuid;
  v_line jsonb;
  v_out jsonb := '[]'::jsonb;
  v_order uuid;
begin
  if p_user is null or p_method is null or p_method not in ('card', 'oxxo', 'spei') or p_expected_cents is null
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
  if v_existing.id is not null then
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
    select o.id, o.checkout_id, coalesce(c.checkout_session_id, o.checkout_session_id) as session_id
    from public.orders o
    left join public.course_checkouts c on c.id = o.checkout_id
    where o.user_id = p_user and o.status = 'pending'
      and exists (select 1 from unnest(v_set) as x(pid) where public.course_products_overlap(x.pid, o.product_id))
    order by (coalesce(c.checkout_session_id, o.checkout_session_id) is null), o.created_at
  loop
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

  insert into public.course_checkouts (user_id, method, coupon_id, list_total_mxn, discount_total_mxn, charged_total_mxn)
    values (p_user, p_method, (v_lines ->> 'coupon_id')::uuid, (v_lines ->> 'list_total_mxn')::numeric,
      (v_lines ->> 'discount_total_mxn')::numeric, (v_lines ->> 'charged_total_mxn')::numeric)
    returning id into v_id;
  for v_line in select l from jsonb_array_elements(v_lines -> 'lines') as l loop
    insert into public.orders (
      user_id, product_id, price_id, list_price_mxn, credits_applied_mxn, discount_mxn, charged_mxn, method, status,
      provider, checkout_id, coupon_id
    ) values (
      p_user, (v_line ->> 'product_id')::uuid, (v_line ->> 'price_id')::uuid, (v_line ->> 'list_mxn')::numeric, 0,
      (v_line ->> 'discount_mxn')::numeric, (v_line ->> 'charged_mxn')::numeric, p_method, 'pending', 'stripe', v_id,
      case when (v_line ->> 'discount_mxn')::numeric > 0 then (v_lines ->> 'coupon_id')::uuid end
    ) returning id into v_order;
  end loop;
  return public.course_checkout_json(v_id, false);
end;
$$;

-- La forma de una compra que contestan open_course_checkout y la Edge Function. Ayuda interna. Las hijas van en el
-- orden en que se crearon, que es el del carrito
create or replace function public.course_checkout_json(p_checkout uuid, p_existing boolean) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'ok', true, 'existing', p_existing, 'checkout_id', c.id, 'checkout_session_id', c.checkout_session_id,
    'method', c.method, 'expires_at', c.expires_at, 'amount_cents', (c.charged_total_mxn * 100)::bigint,
    'list_total_mxn', c.list_total_mxn, 'discount_total_mxn', c.discount_total_mxn,
    'charged_total_mxn', c.charged_total_mxn, 'coupon_code', cp.code,
    'lines', coalesce((
      select jsonb_agg(jsonb_build_object(
        'order_id', o.id, 'product_id', o.product_id, 'title', public.course_email_title(o.id),
        'list_cents', (o.list_price_mxn * 100)::bigint, 'discount_cents', (o.discount_mxn * 100)::bigint,
        'amount_cents', (o.charged_mxn * 100)::bigint) order by o.created_at, o.id)
      from public.orders o where o.checkout_id = c.id), '[]'::jsonb))
  from public.course_checkouts c
  left join public.coupons cp on cp.id = c.coupon_id
  where c.id = p_checkout
$$;

-- ===================================================================== Ligar y cerrar la sesión de Stripe
-- Como attach_checkout_session de B1, para la compra. El vencimiento se copia a las hijas. Lanza 22023 si no existe
create or replace function public.attach_cart_session(p_checkout uuid, p_session text, p_expires_at timestamptz)
returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_rows integer;
begin
  if p_session is null or p_session !~ '^cs_[A-Za-z0-9_]{1,250}$' then
    raise exception 'La sesión de pago no es válida' using errcode = '22023';
  end if;
  perform 1 from public.course_checkouts c where c.id = p_checkout for update;
  if not found then
    raise exception 'La compra no existe' using errcode = '22023';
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

-- Como close_course_order_for_session de B1. Cierra la compra y sus hijas pendientes solo si el aviso es de su
-- sesión. Sin sesión ligada también cierra (la Edge Function la reemplaza). Lanza 22023 si no existe
create or replace function public.close_cart_for_session(p_checkout uuid, p_session text, p_status text)
returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v public.course_checkouts%rowtype;
begin
  if p_status is null or p_status not in ('expired', 'failed', 'canceled') then
    raise exception 'Una compra pendiente solo se cierra como vencida, fallida o cancelada' using errcode = '22023';
  end if;
  select * into v from public.course_checkouts where id = p_checkout for update;
  if not found then
    raise exception 'La compra no existe' using errcode = '22023';
  end if;
  if v.checkout_session_id is not null and v.checkout_session_id is distinct from p_session then
    return false;
  end if;
  return public.course_cart_close(p_checkout, p_status);
end;
$$;

-- ===================================================================== El aviso de pago
-- Como settle_course_order de B1, para toda la compra en una transacción. Registra el aviso una vez y compara el
-- monto con charged_total. Por cada hija, en orden: la marca pagada, escribe su renglón de payments
-- (provider_payment_id = cobro:orden, porque el cobro es uno para todas), da el acceso y llama a order_paid_effects
-- (la comisión de esa hija). Anota el uso del cupón (over_limit si ya estaba agotado) y encola UN correo. Los
-- incidentes de la compra quedan en su primera hija con checkout_id en el detalle. status como en B1 (paid,
-- already_paid, amount_mismatch, closed, intent_conflict, duplicate). Lanza 22023 si no existe. Solo el servidor
create or replace function public.settle_course_checkout(
  p_checkout uuid, p_paid_at timestamptz, p_payment_intent text, p_amount_cents bigint, p_currency text,
  p_event_id text default null, p_payload jsonb default null
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v public.course_checkouts%rowtype;
  v_coupon public.coupons%rowtype;
  v_order public.orders%rowtype;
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
  if p_event_id is not null and not public.billing_register_event('stripe', p_event_id, p_payload) then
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
            where o.provider = 'stripe' and o.payment_intent_id = p_payment_intent
              and o.checkout_id is distinct from p_checkout)
    or exists (select 1 from public.course_checkouts c where c.payment_intent_id = p_payment_intent and c.id <> p_checkout)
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
          v_order.user_id, 'stripe',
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
    perform public.billing_event_done('stripe', p_event_id, v_result ->> 'status');
  end if;
  return v_result;
end;
$$;

-- ===================================================================== Reembolso total y contracargo
-- El reembolso total del cobro o el contracargo perdido de una compra revierte cada hija con reverse_course_order
-- (acceso, payments, solicitud de devolución y comisión de esa hija). Se puede repetir: una hija ya revertida no
-- cambia. Con p_event_id el aviso se registra una vez. Un cobro que no es el de la compra solo deja el incidente
-- extra_payment_reversed en la primera hija. Devuelve {status (el de la compra), revoked, orders}. Lanza 22023 si no
-- existe. Solo el servidor. El reembolso de UNA hija no pasa por aquí. Lo atiende el aviso refund.* de esa hija
-- Si la compra seguía pendiente (el reembolso se hizo a mano en Stripe antes de que se aplicara el aviso de pago), sus
-- hijas quedan devueltas y la compra cancelada
create or replace function public.reverse_course_checkout(
  p_checkout uuid, p_reason text, p_event_id text default null, p_payload jsonb default null,
  p_payment_intent text default null
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v public.course_checkouts%rowtype;
  v_first uuid;
  v_revoked integer := 0;
  v_n integer := 0;
  v_one jsonb;
  r record;
begin
  if p_reason is null or p_reason not in ('refund', 'chargeback') then
    raise exception 'El motivo debe ser refund o chargeback' using errcode = '22023';
  end if;
  if p_event_id is not null and not public.billing_register_event('stripe', p_event_id, p_payload) then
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
      perform public.billing_event_done('stripe', p_event_id, v.status);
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
    perform public.billing_event_done('stripe', p_event_id, v.status);
  end if;
  return jsonb_build_object('status', v.status, 'revoked', v_revoked, 'orders', v_n);
end;
$$;

-- ===================================================================== Buscar la compra de un cobro
-- {checkout_id, status, amount_cents, orders [{order_id, status, amount_cents}]} de la compra que se pagó con ese
-- cobro, o null. Los avisos de reembolso y de disputa traen el cobro y no la compra
create or replace function public.course_checkout_of_intent(p_intent text) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'checkout_id', c.id, 'status', c.status, 'amount_cents', (c.charged_total_mxn * 100)::bigint,
    'orders', coalesce((
      select jsonb_agg(jsonb_build_object('order_id', o.id, 'status', o.status,
        'amount_cents', (o.charged_mxn * 100)::bigint) order by o.created_at, o.id)
      from public.orders o where o.checkout_id = c.id), '[]'::jsonb))
  from public.course_checkouts c
  where c.provider = 'stripe' and c.payment_intent_id = p_intent
$$;

-- La de B1 solo con órdenes sueltas. Las hijas de una compra comparten el cobro y las busca course_checkout_of_intent
create or replace function public.course_order_of_intent(p_intent text) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('order_id', o.id, 'amount_cents', (o.charged_mxn * 100)::bigint)
  from public.orders o
  where o.provider = 'stripe' and o.payment_intent_id = p_intent and o.checkout_id is null
$$;

-- ===================================================================== B1. Una orden suelta y el carrito
-- La de B1 (20261214000001) con un paso más antes de buscar la orden pendiente. Una hija pendiente de una compra del
-- carrito que es este producto o que se traslapa con él no se reusa como orden suelta. Si su compra tiene sesión,
-- pending_overlap. Si no, se cancela la compra entera. Lo demás no cambia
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

  -- Lo nuevo. Las compras del carrito pendientes que tocan este producto
  for v_other in
    select c.id, c.checkout_session_id, c.created_at from public.orders o
    join public.course_checkouts c on c.id = o.checkout_id
    where o.user_id = p_user and o.status = 'pending' and c.status = 'pending'
      and public.course_products_overlap(p_product, o.product_id)
    order by (c.checkout_session_id is null), c.created_at
  loop
    if v_other.checkout_session_id is not null then
      return jsonb_build_object('ok', false, 'reason', 'pending_overlap');
    end if;
    perform public.course_cart_close(v_other.id, 'canceled');
  end loop;

  select * into v_order from public.orders
    where user_id = p_user and product_id = p_product and status = 'pending' and checkout_id is null;
  v_open := found;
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

  for v_other in
    select o.id, o.checkout_session_id from public.orders o
    join public.products p2 on p2.id = o.product_id
    left join public.lessons l2 on l2.id = p2.lesson_id
    left join public.blocks b2 on b2.id = coalesce(p2.block_id, l2.block_id)
    left join public.subjects s2 on s2.id = coalesce(p2.subject_id, b2.subject_id)
    where o.user_id = p_user and o.status = 'pending' and o.product_id <> p_product and s2.id = v_s
      and o.checkout_id is null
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

-- ===================================================================== Correos
-- La de 20261222000001 con una sola condición más. Una hija de una compra del carrito no encola su correo. La compra
-- manda uno solo, desde settle_course_checkout
create or replace function public.access_grant_purchase_email() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_order public.orders%rowtype;
  v_title text;
begin
  begin
    if new.source <> 'purchase' or new.order_id is null then
      return null;
    end if;
    if not public.email_delivery_on('course_purchase') then
      return null;
    end if;
    select * into v_order from public.orders where id = new.order_id;
    if not found or v_order.checkout_id is not null then
      return null;
    end if;
    v_title := public.course_email_title(new.order_id);
    if v_title = '' then
      raise warning 'No se encoló el correo de la compra de la orden % porque no tiene título', new.order_id;
      return null;
    end if;
    if not public.enqueue_email(
      new.user_id, null, 'course_purchase', 'course_purchase:' || new.order_id::text,
      jsonb_build_object(
        'orderId', new.order_id, 'title', v_title, 'amountMxn', v_order.charged_mxn, 'accessEnd', new.ends_at)
    ) then
      raise warning 'No se encoló el correo de la compra de la orden % (ya existía o la cuenta no existe)', new.order_id;
    end if;
  exception when others then
    raise warning 'No se encoló el correo de la compra de la orden %', new.order_id;
  end;
  return null;
end;
$$;

-- El correo de una compra del carrito pagada. Uno por compra (course_purchase:checkout:<id>). Dice el primer curso y
-- cuántos más, el total cobrado y el fin de acceso más cercano. Atrapa cualquier error: el correo es de cortesía y
-- nunca deshace el pago. Devuelve si lo encoló
create or replace function public.enqueue_cart_purchase_email(p_checkout uuid) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v public.course_checkouts%rowtype;
  v_title text;
  v_end timestamptz;
  v_n integer;
begin
  begin
    select * into v from public.course_checkouts where id = p_checkout;
    if not found or not public.email_delivery_on('course_purchase') then
      return false;
    end if;
    select min(g.ends_at), count(distinct o.id) into v_end, v_n
      from public.orders o
      join public.access_grants g on g.order_id = o.id and g.source = 'purchase' and g.revoked_at is null
      where o.checkout_id = p_checkout;
    v_title := public.course_cart_title(p_checkout);
    if v_end is null or v_title = '' then
      return false;
    end if;
    return public.enqueue_email(
      v.user_id, null, 'course_purchase', 'course_purchase:checkout:' || p_checkout::text,
      jsonb_build_object('checkoutId', p_checkout, 'title', v_title, 'amountMxn', v.charged_total_mxn,
        'accessEnd', v_end, 'itemCount', v_n));
  exception when others then
    raise warning 'No se encoló el correo de la compra del carrito %', p_checkout;
    return false;
  end;
end;
$$;

-- Como enqueue_course_pending_email, para la compra. La ficha de OXXO o los datos de SPEI ya salieron. Uno por compra
-- (course_payment_pending:checkout:<id>). Lanza 22023 si la compra no existe. Solo el servidor
create or replace function public.enqueue_cart_pending_email(p_checkout uuid) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v public.course_checkouts%rowtype;
  v_title text;
begin
  select * into v from public.course_checkouts where id = p_checkout;
  if not found then
    raise exception 'La compra no existe' using errcode = '22023';
  end if;
  begin
    if v.status <> 'pending' or v.method not in ('oxxo', 'spei') then
      return false;
    end if;
    if not public.email_delivery_on('course_payment_pending') then
      return false;
    end if;
    v_title := public.course_cart_title(p_checkout);
    if v_title = '' then
      return false;
    end if;
    return public.enqueue_email(
      v.user_id, null, 'course_payment_pending', 'course_payment_pending:checkout:' || p_checkout::text,
      jsonb_build_object('checkoutId', p_checkout, 'title', v_title, 'amountMxn', v.charged_total_mxn,
        'method', v.method, 'expiresAt', v.expires_at));
  exception when others then
    raise warning 'No se encoló el correo de pago pendiente de la compra %', p_checkout;
    return false;
  end;
end;
$$;

-- ===================================================================== Devolución de una hija
-- La de B2 (20261221000001) con dos llaves más en la respuesta de una solicitud. checkout_id y partial (true si la
-- orden es hija de una compra del carrito). La Edge Function course-refund manda entonces a Stripe el monto exacto de
-- la hija (amount_cents) y su orden en la metadata. Una orden suelta sigue igual, sin monto
create or replace function public.admin_begin_course_refund(p_request uuid default null, p_incident bigint default null)
returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_admin uuid := public.course_refund_require_admin();
  r public.course_refund_requests%rowtype;
  v_order public.orders%rowtype;
  v_settings jsonb;
  i public.order_incidents%rowtype;
  v_pi text;
  v_failed bigint;
begin
  if (p_request is null) = (p_incident is null) then
    raise exception 'Hay que pedir una solicitud o un incidente, no los dos' using errcode = '22023';
  end if;
  if p_request is not null then
    select * into r from public.course_refund_requests where id = p_request for update;
    if not found then
      return jsonb_build_object('ok', false, 'reason', 'not_found');
    end if;
    if r.status not in ('approved', 'refunding') then
      return jsonb_build_object('ok', false, 'reason', 'not_approved');
    end if;
    select * into v_order from public.orders where id = r.order_id for no key update;
    if not found or v_order.status <> 'paid' then
      return jsonb_build_object('ok', false, 'reason', 'order_not_paid');
    end if;
    v_settings := public.course_refund_settings();
    if v_settings is null then
      return jsonb_build_object('ok', false, 'reason', 'not_configured');
    end if;
    if r.payout = 'transfer'
       or (v_order.method is not null and (v_settings -> 'manualTransferMethods') ? v_order.method
           and r.stripe_refund_id is null
           and r.last_event not in ('refund_submitted', 'refund_already_done')) then
      if r.payout is distinct from 'transfer' then
        update public.course_refund_requests
          set payout = 'transfer', status = 'approved', last_event = 'diverted_to_transfer', last_actor = v_admin,
            last_note = 'El método de pago no se reembolsa por Stripe'
          where id = r.id;
      end if;
      return jsonb_build_object('ok', false, 'reason', 'transfer');
    end if;
    if v_order.payment_intent_id is null then
      return jsonb_build_object('ok', false, 'reason', 'no_payment_intent');
    end if;
    update public.course_refund_requests
      set status = 'refunding', last_event = 'refund_started', last_actor = v_admin, last_note = null
      where id = r.id;
    return jsonb_build_object(
      'ok', true, 'kind', 'request', 'request_id', r.id, 'order_id', r.order_id,
      'payment_intent', v_order.payment_intent_id, 'method', v_order.method,
      'amount_cents', (v_order.charged_mxn * 100)::bigint,
      'checkout_id', v_order.checkout_id, 'partial', v_order.checkout_id is not null,
      'idempotency_key', 'course-refund-' || r.order_id::text || '-' || (r.attempts + 1)::text);
  end if;

  select * into i from public.order_incidents where id = p_incident;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;
  if i.kind not in ('paid_after_close', 'duplicate_payment') then
    return jsonb_build_object('ok', false, 'reason', 'not_refundable_kind');
  end if;
  if exists (select 1 from public.order_incident_resolutions x where x.incident_id = p_incident) then
    return jsonb_build_object('ok', false, 'reason', 'already_resolved');
  end if;
  v_pi := i.detail ->> 'payment_intent';
  if v_pi is null or v_pi !~ '^pi_[A-Za-z0-9_]{5,200}$' then
    return jsonb_build_object('ok', false, 'reason', 'no_payment_intent');
  end if;
  select * into v_order from public.orders where id = i.order_id;
  -- El cobro que pagó la orden nunca se devuelve desde aquí: quitaría un acceso pagado sin pasar por la solicitud
  if found and v_order.payment_intent_id = v_pi then
    return jsonb_build_object('ok', false, 'reason', 'is_order_payment');
  end if;
  select count(*) into v_failed from public.course_refund_events e
    where e.incident_id = p_incident and e.kind = 'refund_failed';
  return jsonb_build_object(
    'ok', true, 'kind', 'incident', 'incident_id', p_incident, 'order_id', i.order_id, 'payment_intent', v_pi,
    'idempotency_key', 'course-incident-refund-' || p_incident::text || '-' || (v_failed + 1)::text);
end;
$$;

-- ===================================================================== Lo que ve el alumno
-- El estado de una compra propia, para la pantalla de resultado. Con sesión y desde el dispositivo activo. Un
-- renglón, o ninguno si la compra no es suya. items lleva cada curso con su estado y si ya tiene acceso vigente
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

-- Las compras del carrito del alumno, de la más nueva a la más vieja, a lo más 50
create or replace function public.my_checkouts()
returns table (
  id uuid, status text, method text, charged_total_mxn numeric, discount_total_mxn numeric, item_count integer,
  created_at timestamptz, paid_at timestamptz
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
    select c.id, c.status, c.method, c.charged_total_mxn::numeric, c.discount_total_mxn::numeric,
      (select count(*)::integer from public.orders o where o.checkout_id = c.id), c.created_at, c.paid_at
    from public.course_checkouts c
    where c.user_id = v_user
    order by c.created_at desc, c.id
    limit 50;
end;
$$;

-- ===================================================================== La lista del admin
-- Los cupones con sus usos pagados (coupon_redemptions), los pendientes (compras abiertas que lo apartan), cuánto
-- descontaron ya y lo que cubren. Por course_admin_gate
create or replace function public.admin_list_coupons()
returns table (
  id uuid, code text, kind text, percent_off numeric, amount_off_mxn numeric, valid_from timestamptz,
  valid_until timestamptz, max_redemptions integer, max_per_user integer, scope text, active boolean, note text,
  created_at timestamptz, paid_uses bigint, pending_uses bigint, over_limit_uses bigint, discount_given_mxn numeric,
  targets jsonb
)
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform public.course_admin_gate();
  return query
    select c.id, c.code, c.kind, c.percent_off::numeric, c.amount_off_mxn::numeric, c.valid_from, c.valid_until,
      c.max_redemptions, c.max_per_user, c.scope, c.active, c.note, c.created_at,
      (select count(*) from public.coupon_redemptions r where r.coupon_id = c.id),
      public.coupon_pending_uses(c.id, null, null),
      (select count(*) from public.coupon_redemptions r where r.coupon_id = c.id and r.over_limit),
      coalesce((select sum(r.discount_mxn) from public.coupon_redemptions r where r.coupon_id = c.id), 0)::numeric,
      coalesce((
        select jsonb_agg(jsonb_build_object('product_id', t.product_id, 'subject_id', t.subject_id) order by t.id)
        from public.coupon_targets t where t.coupon_id = c.id), '[]'::jsonb)
    from public.coupons c
    order by c.created_at desc, c.id;
end;
$$;

-- ===================================================================== Permisos de las funciones
-- Internas. Las llaman las otras funciones como dueño, y nadie de la API
revoke all on function public.course_checkouts_guard() from public, anon, authenticated, service_role;
revoke all on function public.course_cart_settings() from public, anon, authenticated, service_role;
revoke all on function public.course_products_overlap(uuid, uuid) from public, anon, authenticated, service_role;
revoke all on function public.coupon_pending_uses(uuid, uuid, uuid) from public, anon, authenticated, service_role;
revoke all on function public.course_cart_close(uuid, text) from public, anon, authenticated, service_role;
revoke all on function public.coupon_guess_blocked(uuid) from public, anon, authenticated, service_role;
revoke all on function public.coupon_student_answer(uuid, jsonb) from public, anon, authenticated, service_role;
revoke all on function public.course_cart_title(uuid) from public, anon, authenticated, service_role;
revoke all on function public.course_cart_lines(uuid, uuid[], text, uuid) from public, anon, authenticated, service_role;
revoke all on function public.course_checkout_json(uuid, boolean) from public, anon, authenticated, service_role;
revoke all on function public.enqueue_cart_purchase_email(uuid) from public, anon, authenticated, service_role;
revoke all on function public.orders_guard() from public, anon, authenticated, service_role;
revoke all on function public.access_grant_purchase_email() from public, anon, authenticated, service_role;
-- Del servidor, con la llave de servicio
revoke all on function public.open_course_checkout(uuid, uuid[], text, text, bigint)
  from public, anon, authenticated, service_role;
grant execute on function public.open_course_checkout(uuid, uuid[], text, text, bigint) to service_role;
revoke all on function public.attach_cart_session(uuid, text, timestamptz) from public, anon, authenticated, service_role;
grant execute on function public.attach_cart_session(uuid, text, timestamptz) to service_role;
revoke all on function public.close_cart_for_session(uuid, text, text) from public, anon, authenticated, service_role;
grant execute on function public.close_cart_for_session(uuid, text, text) to service_role;
revoke all on function public.settle_course_checkout(uuid, timestamptz, text, bigint, text, text, jsonb)
  from public, anon, authenticated, service_role;
grant execute on function public.settle_course_checkout(uuid, timestamptz, text, bigint, text, text, jsonb)
  to service_role;
revoke all on function public.reverse_course_checkout(uuid, text, text, jsonb, text)
  from public, anon, authenticated, service_role;
grant execute on function public.reverse_course_checkout(uuid, text, text, jsonb, text) to service_role;
revoke all on function public.course_checkout_of_intent(text) from public, anon, authenticated, service_role;
grant execute on function public.course_checkout_of_intent(text) to service_role;
revoke all on function public.enqueue_cart_pending_email(uuid) from public, anon, authenticated, service_role;
grant execute on function public.enqueue_cart_pending_email(uuid) to service_role;
-- Las redefinidas conservan sus permisos de antes
revoke all on function public.open_course_order(uuid, uuid, text) from public, anon, authenticated, service_role;
grant execute on function public.open_course_order(uuid, uuid, text) to service_role;
revoke all on function public.course_order_of_intent(text) from public, anon, authenticated, service_role;
grant execute on function public.course_order_of_intent(text) to service_role;
revoke all on function public.admin_begin_course_refund(uuid, bigint) from public, anon, authenticated, service_role;
grant execute on function public.admin_begin_course_refund(uuid, bigint) to authenticated;
-- Del alumno y del admin, con su sesión
revoke all on function public.quote_course_cart(uuid[], text) from public, anon, authenticated, service_role;
grant execute on function public.quote_course_cart(uuid[], text) to authenticated;
revoke all on function public.my_checkout_status(uuid) from public, anon, authenticated, service_role;
grant execute on function public.my_checkout_status(uuid) to authenticated;
revoke all on function public.my_checkouts() from public, anon, authenticated, service_role;
grant execute on function public.my_checkouts() to authenticated;
revoke all on function public.admin_list_coupons() from public, anon, authenticated, service_role;
grant execute on function public.admin_list_coupons() to authenticated;
