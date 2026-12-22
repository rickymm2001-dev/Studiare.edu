-- Cupón y créditos en la misma compra, hasta llegar a 0 (decisión de Ricardo de diciembre de 2026).
--
-- Lo que decidió. En una misma compra se pueden usar el código de descuento y los créditos. Con eso el alumno puede llegar
-- a pagar 0. Al alumno nunca se le da dinero, solo créditos acumulables.
--
-- Qué cambia
--   1. credit_settings acepta maxSharePercent hasta 100. El valor guardado no cambia aquí. Se cambia aparte con
--      supabase/manual/creditos-hasta-el-total.sql
--   2. credit_split, nueva, hace la cuenta de los créditos en centavos y sin leer tablas. credit_apply_to_lines la usa
--      sobre el precio ya descontado de cada renglón
--   3. Los créditos cubren todo el total, o dejan por pagar al menos el mínimo de course_cart. Nunca queda un resto que la
--      pasarela no cobre, ni un renglón en 0 dentro de una compra con cobro
--   4. open_course_checkout y quote_course_cart juntan cupón y créditos. Una compra en 0 se abre, se liquida y da acceso
--      en la misma transacción, sin pasarela, y repetirla devuelve la misma compra
--   5. orders y course_checkouts aceptan un cobro de 0, solo si lo cubrieron créditos
--   6. settle_course_checkout no deja un cobro en payments por una orden en 0, ni da créditos o comisión por ella
--   7. Una compra en 0 que se devuelve regresa solo sus créditos. La forma de devolver se llama credits
--   8. Las ventas del panel no cuentan las órdenes en 0. Sin esto, un instructor con puras compras en 0 dividía entre 0
--
-- Las funciones salen de su versión más reciente. open_course_checkout y quote_course_cart de 20270201000001,
-- course_cart_lines de 20270102000002, settle_course_checkout y admin_resolve_course_refund de 20270109000001,
-- sales_rows de 20270111000001, las de créditos y course_checkout_json de 20270115000001, y los dos correos de
-- 20270122000004.
--
-- Orden. Va después de 20270118000001 y de 20270201000001. Es idempotente. No borra ni cambia ninguna fila.
-- Las compras que ya existen cumplen las reglas nuevas, porque solo se aflojan.
--
-- Cómo deshacerla. Primero regresa maxSharePercent a 50 (el final del archivo manual), con eso ya nadie llega a 0. Para
-- quitar también la mezcla con cupón, vuelve a correr las funciones de los archivos de arriba. Las reglas de las tablas
-- se quedan como están si ya hay compras en 0 o con cupón y créditos, porque son historia que no se borra.

-- ===================================================================== Las reglas de las tablas
-- Lo cobrado es la lista menos el descuento y menos los créditos, y nada es negativo. Con eso los créditos nunca pasan de lo
-- que queda después del descuento. Un cobro de 0 solo existe si lo cubrieron créditos
alter table public.course_checkouts drop constraint if exists course_checkouts_charged_total_mxn_check;
alter table public.course_checkouts drop constraint if exists course_checkouts_amounts;
alter table public.course_checkouts add constraint course_checkouts_amounts check (
  charged_total_mxn = list_total_mxn - discount_total_mxn - credits_total_mxn
  and discount_total_mxn >= 0 and credits_total_mxn >= 0 and charged_total_mxn >= 0
  and (charged_total_mxn > 0 or credits_total_mxn > 0)
);
-- Una orden suelta, sin compra del carrito, sigue sin poder valer 0
alter table public.orders drop constraint if exists orders_charged_mxn_check;
alter table public.orders drop constraint if exists orders_amounts;
alter table public.orders add constraint orders_amounts check (
  charged_mxn = list_price_mxn - credits_applied_mxn - discount_mxn
  and discount_mxn >= 0 and credits_applied_mxn >= 0 and charged_mxn >= 0
  and (charged_mxn > 0 or (credits_applied_mxn > 0 and checkout_id is not null))
);
-- credits es la devolución de una compra pagada solo con créditos
alter table public.course_refund_requests drop constraint if exists course_refund_requests_payout_check;
alter table public.course_refund_requests add constraint course_refund_requests_payout_check
  check (payout in ('stripe', 'transfer', 'credits'));

-- ===================================================================== El ajuste
-- La de 20270115000001. Lo nuevo, el tope llega a 100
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
  return jsonb_build_object('percent', v_pct, 'availableAfterDays', v_days, 'expiresMonths', v_months,
    'maxSharePercent', v_share);
end;
$$;

-- ===================================================================== La cuenta de los créditos
-- Todo en centavos y sin leer nada, para probarla con una tabla de casos (tests/fixtures/credit-split-cases.json).
--   p_net         lo que queda por pagar de cada renglón, ya con el cupón
--   p_available   los créditos que el alumno puede usar
--   p_share       la parte de cada renglón que pueden cubrir, en porcentaje
--   p_min_line    lo mínimo que queda en un renglón cuando sí hay cobro
--   p_min_charge  lo mínimo que acepta la pasarela por una compra
-- Contesta {use, total, limited}. use son los créditos de cada renglón y total su suma. limited es que cabían más y se
-- frenaron por los mínimos. Si los créditos alcanzan para todo y el tope lo permite, cubren todo. Si no, dejan por pagar
-- al menos los dos mínimos
create or replace function public.credit_split(
  p_net bigint[], p_available bigint, p_share numeric, p_min_line bigint, p_min_charge bigint
) returns jsonb
language plpgsql immutable set search_path = public, pg_temp as $$
declare
  v_n integer := coalesce(cardinality(p_net), 0);
  v_available bigint := greatest(coalesce(p_available, 0), 0);
  v_net bigint := 0;
  v_share_sum bigint := 0;
  v_cap bigint;
  v_caps bigint[] := '{}';
  v_cap_sum bigint := 0;
  v_use bigint[] := '{}';
  v_total bigint;
  v_left bigint;
  v_extra bigint;
  i integer;
begin
  for i in 1 .. v_n loop
    v_net := v_net + p_net[i];
    v_cap := floor(p_net[i] * p_share / 100)::bigint;
    v_share_sum := v_share_sum + v_cap;
    v_caps := v_caps || greatest(0, least(v_cap, p_net[i] - greatest(coalesce(p_min_line, 1), 1)));
    v_cap_sum := v_cap_sum + v_caps[i];
  end loop;
  if v_net > 0 and v_share_sum = v_net and v_available >= v_net then
    return jsonb_build_object('use', to_jsonb(p_net), 'total', v_net, 'limited', false);
  end if;
  v_total := greatest(0, least(v_available, v_cap_sum, v_net - greatest(coalesce(p_min_charge, 1), 1)));
  v_left := v_total;
  for i in 1 .. v_n loop
    v_use := v_use || case when v_cap_sum > 0 then floor(v_total::numeric * v_caps[i] / v_cap_sum)::bigint else 0 end;
    v_left := v_left - v_use[i];
  end loop;
  -- Los centavos que sobran del redondeo van al primer renglón con espacio
  for i in 1 .. v_n loop
    v_extra := least(v_left, v_caps[i] - v_use[i]);
    v_use[i] := v_use[i] + v_extra;
    v_left := v_left - v_extra;
  end loop;
  return jsonb_build_object('use', to_jsonb(v_use), 'total', v_total,
    'limited', v_total < least(v_available, v_share_sum));
end;
$$;

-- La de 20270115000001. Lo nuevo
--   - parte del precio ya descontado de cada renglón, así que sirve con un cupón
--   - puede cubrir todo. También rescata un total debajo del mínimo (priced), pero solo si lo cubre completo
--   - credits_limited avisa que los mínimos frenaron los créditos
create or replace function public.credit_apply_to_lines(p_user uuid, p_result jsonb, p_exclude uuid, p_cap numeric)
returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v jsonb := public.credit_settings();
  v_cart jsonb := public.course_cart_settings();
  v_short boolean := (p_result ->> 'ok')::boolean is not true;
  v_base jsonb := case when (p_result ->> 'ok')::boolean then p_result else p_result -> 'priced' end;
  v_net bigint[];
  v_charged bigint;
  v_split jsonb;
  v_total bigint;
  v_use bigint;
  v_line jsonb;
  v_out jsonb := '[]'::jsonb;
  i integer;
begin
  if v is null or v_base is null then
    return p_result;
  end if;
  select array_agg((l.line ->> 'amount_cents')::bigint order by l.pos) into v_net
    from jsonb_array_elements(v_base -> 'lines') with ordinality as l(line, pos);
  v_charged := (v_base ->> 'amount_cents')::bigint;
  v_split := public.credit_split(v_net,
    least(floor(public.credit_available(p_user, p_exclude) * 100)::bigint, (p_cap * 100)::bigint),
    (v ->> 'maxSharePercent')::numeric,
    ((v_cart ->> 'minLineMxn')::numeric * 100)::bigint, ((v_cart ->> 'minChargeMxn')::numeric * 100)::bigint);
  v_total := (v_split ->> 'total')::bigint;
  if v_short and v_total < v_charged then
    return p_result;
  end if;
  if v_total <= 0 then
    return v_base || jsonb_build_object('credits_limited', v_split -> 'limited');
  end if;
  for i in 1 .. cardinality(v_net) loop
    v_line := v_base -> 'lines' -> (i - 1);
    v_use := (v_split -> 'use' ->> (i - 1))::bigint;
    v_out := v_out || jsonb_build_array(v_line || jsonb_build_object(
      'credits_mxn', v_use::numeric / 100,
      'credits_cents', v_use,
      'charged_mxn', (v_net[i] - v_use)::numeric / 100,
      'amount_cents', v_net[i] - v_use));
  end loop;
  return v_base || jsonb_build_object('lines', v_out, 'credits_total_mxn', v_total::numeric / 100,
    'charged_total_mxn', (v_charged - v_total)::numeric / 100, 'amount_cents', v_charged - v_total,
    'credits_limited', v_split -> 'limited');
end;
$$;

-- ===================================================================== Los renglones del carrito
-- La de 20270102000002. Lo nuevo, la falla min_charge lleva priced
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
  v_result jsonb;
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

  for i in 1 .. v_n loop
    v_lines := v_lines || jsonb_build_object(
      'product_id', v_ids[i], 'price_id', v_prices[i], 'title', v_titles[i], 'kind', v_kinds[i],
      'list_mxn', v_lists[i], 'discount_mxn', v_disc[i], 'charged_mxn', v_lists[i] - v_disc[i],
      'list_cents', (v_lists[i] * 100)::bigint, 'discount_cents', (v_disc[i] * 100)::bigint,
      'amount_cents', ((v_lists[i] - v_disc[i]) * 100)::bigint);
  end loop;
  v_result := jsonb_build_object(
    'ok', true, 'lines', v_lines, 'list_total_mxn', v_list_total, 'discount_total_mxn', v_disc_total,
    'charged_total_mxn', v_list_total - v_disc_total, 'amount_cents', ((v_list_total - v_disc_total) * 100)::bigint,
    'coupon_id', case when v_disc_total > 0 then v_coupon.id end,
    'coupon_code', case when v_disc_total > 0 then v_coupon.code end);
  -- Lo nuevo. Debajo del mínimo no se cobra nada, pero los créditos podrían cubrirlo todo. Por eso la falla lleva en
  -- priced lo que se calculó. Es interno, quien contesta al navegador lo quita
  if v_min_charge is not null and v_list_total - v_disc_total < v_min_charge then
    return jsonb_build_object('ok', false, 'reason', 'min_charge', 'min_charge_mxn', v_min_charge, 'priced', v_result);
  end if;
  return v_result;
end;
$$;

-- ===================================================================== Cotizar
-- La de 20270201000001 con lo marcado como nuevo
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
  v_result jsonb;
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
  -- Lo nuevo. Un total debajo del mínimo sigue adelante, porque los créditos podrían cubrirlo todo
  if ((v_base ->> 'ok')::boolean is not true and not v_base ? 'priced') or not public.billing_flag('referralRewards')
     or public.credit_settings() is null then
    return (v_base - 'priced') || v_extra;
  end if;
  -- La compra en espera de estos mismos cursos con créditos. Lo que apartó cuenta como disponible, y si ya tiene su
  -- página de pago abierta con el mismo cupón se cotiza con los mismos créditos, porque ese total ya está fijo allá.
  -- Con otro cupón es otra compra, y al abrirla la de antes se cierra y regresa lo que apartó
  select c.* into v_held from public.course_checkouts c
    where c.user_id = v_user and c.status = 'pending' and c.credits_total_mxn > 0
      and array(select o.product_id from public.orders o where o.checkout_id = c.id order by 1)
        = array(select x from unnest(p_products) as x order by 1)
    order by c.created_at desc limit 1;
  v_with := public.credit_apply_to_lines(v_user, v_base, v_held.id,
    case when v_held.checkout_session_id is not null and v_held.coupon_id is not distinct from
        coalesce(v_base ->> 'coupon_id', v_base -> 'priced' ->> 'coupon_id')::uuid
      then v_held.credits_total_mxn end);
  v_result := case when coalesce(p_use_credits, v_held.id is not null) then v_with else v_base end;
  -- limited_by_min dice que cabían más créditos y se frenaron para que lo que falta por pagar llegue al mínimo
  return (v_result - 'priced' - 'credits_limited')
    || v_extra || jsonb_build_object('credits', jsonb_build_object(
      'available_mxn', public.credit_available(v_user, v_held.id),
      'usable_mxn', coalesce((v_with ->> 'credits_total_mxn')::numeric, 0),
      'max_share_percent', public.credit_settings() -> 'maxSharePercent',
      'limited_by_min', coalesce((v_with ->> 'credits_limited')::boolean, false),
      'min_charge_mxn', public.course_cart_settings() -> 'minChargeMxn'));
end;
$$;

-- ===================================================================== Abrir la compra
-- La de 20270115000001 con el estado de la compra, para que create-cart-checkout sepa que una en 0 ya quedó pagada
create or replace function public.course_checkout_json(p_checkout uuid, p_existing boolean) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'ok', true, 'existing', p_existing, 'checkout_id', c.id, 'checkout_session_id', c.checkout_session_id,
    'status', c.status, 'method', c.method, 'expires_at', c.expires_at, 'amount_cents', (c.charged_total_mxn * 100)::bigint,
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

-- La de 20270109000001 con lo marcado como nuevo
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
        -- Lo nuevo. Una orden en 0 no pasó por ninguna pasarela, así que no deja un cobro
        if v_order.charged_mxn > 0 then
          insert into public.payments (
            user_id, provider, provider_payment_id, amount_mxn, status, purpose, method, payment_intent_id,
            paid_at, order_id
          ) values (
            v_order.user_id, v.provider,
            coalesce(v.payment_intent_id, 'checkout-' || p_checkout::text) || ':' || v_order.id::text,
            v_order.charged_mxn, 'paid', 'course', v_order.method, v.payment_intent_id, v_order.paid_at, v_order.id
          ) on conflict (provider, provider_payment_id) do nothing;
        end if;
        select g.state into v_state from public.grant_for_order(r.id) as g;
        -- Sin dinero cobrado no hay créditos para quien invitó ni comisión, y tampoco avisos de que se saltaron
        if v_state <> 'revoked' and v_order.charged_mxn > 0 then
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

-- La de 20270201000001 con lo marcado como nuevo. Las otras notas de Lo nuevo son de esa migración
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
  -- Los créditos solo entran con la bandera prendida. Lo nuevo. También con un cupón, sobre el precio ya descontado
  v_use boolean := coalesce(p_use_credits, false) and public.billing_flag('referralRewards');
  v_free uuid;
  v_settled jsonb;
  -- Si con las compras en espera del alumno el cupón ya no le alcanza para otra
  v_coupon_held boolean := false;
begin
  -- Mercado Pago solo con su bandera prendida. Antes de cualquier otra cosa, para no tocar nada
  if p_method = 'mercadopago' and public.billing_flag('courseMercadoPago') is not true then
    return jsonb_build_object('ok', false, 'reason', 'not_configured');
  end if;
  if p_user is null or p_method is null or p_method not in ('card', 'oxxo', 'spei', 'mercadopago')
     or p_expected_cents is null or p_expected_cents < 0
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

  -- Lo nuevo. Una compra en 0 se cierra en la misma llamada que la abre. Un doble clic, otra pestaña o un reintento
  -- después de perder la respuesta la reciben otra vez, en vez de leer que ya tienen el curso. Solo si sigue vigente
  if v_use and p_expected_cents = 0 then
    select c.id into v_free from public.course_checkouts c
      where c.user_id = p_user and c.status = 'paid' and c.charged_total_mxn = 0
        and c.paid_at > now() - interval '15 minutes'
        and array(select o.product_id from public.orders o where o.checkout_id = c.id order by 1) = v_set
        and not exists (
          select 1 from public.orders o
          where o.checkout_id = c.id and (o.status <> 'paid' or not exists (
            select 1 from public.access_grants g
            where g.order_id = o.id and g.source = 'purchase' and g.revoked_at is null)))
      order by c.paid_at desc
      limit 1;
    if v_free is not null then
      return public.course_checkout_json(v_free, true);
    end if;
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
  -- Lo nuevo. Los créditos van antes de rechazar, porque un total debajo del mínimo sí se puede cubrir completo con ellos
  if v_use then
    v_lines := public.credit_apply_to_lines(p_user, v_lines, null, null);
  end if;
  if not (v_lines ->> 'ok')::boolean then
    return public.coupon_student_answer(p_user, v_lines - 'priced');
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
  -- Lo nuevo. Sin nada que cobrar no hay pasarela. El total de 0 lo calculó la base, así que la compra se liquida aquí
  -- mismo, con sus créditos, su acceso y su correo. Si algo falla se deshace todo, también lo apartado
  if (v_lines ->> 'amount_cents')::bigint = 0 then
    v_settled := public.settle_course_checkout(v_id, now(), null, 0, 'mxn');
    if v_settled ->> 'status' is distinct from 'paid' then
      raise exception 'La compra en 0 no se pudo cerrar' using errcode = 'P0001';
    end if;
  end if;
  return public.course_checkout_json(v_id, false);
end;
$$;

-- ===================================================================== Las devoluciones
-- La de 20270109000001 con lo marcado como nuevo. Los créditos gastados regresan con su vencimiento original, como hasta hoy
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
    -- Lo nuevo. Una compra pagada solo con créditos no tiene dinero que regresar
    when v_order.charged_mxn = 0 then 'credits'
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
      last_event = case v_payout when 'transfer' then 'approved_by_transfer' when 'credits' then 'approved_by_credits'
        else 'approved' end,
      last_actor = v_admin, last_note = v_note
    where id = p_request;
  -- Lo nuevo. Sin pasarela ni transferencia que esperar, la devolución se cierra aquí. Regresan los créditos y termina
  -- el acceso, en la misma transacción
  if v_payout = 'credits' then
    update public.course_refund_requests
      set status = 'refunded', last_event = 'credits_returned', last_actor = v_admin, last_note = null
      where id = p_request;
    perform public.reverse_course_order(r.order_id, 'refund', null, null, null);
    return jsonb_build_object('ok', true, 'status', 'refunded', 'payout', v_payout);
  end if;
  return jsonb_build_object('ok', true, 'status', 'approved', 'payout', v_payout);
end;
$$;

-- La de 20270122000004 con lo marcado como nuevo
create or replace function public.course_refund_request_email() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_title text;
  v_method text;
  v_route text;
  v_note text;
begin
  begin
    if old.status <> 'requested' or new.status not in ('approved', 'rejected') then
      return null;
    end if;
    -- Lo nuevo. La devolución solo de créditos queda hecha al aprobarse. Basta con el correo de que ya se hizo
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
      select o.method into v_method from public.orders o where o.id = new.order_id;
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
        'title', v_title, 'decision', new.status, 'route', v_route, 'note', v_note)));
  exception when others then
    raise warning 'No se encoló el correo de la solicitud de devolución % (%)', new.id, sqlstate;
  end;
  return null;
end;
$$;

-- La de 20270122000004. Lo nuevo, la vía credits
create or replace function public.course_order_reversal_email() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user uuid;
  v_method text;
  v_title text;
  v_by_transfer boolean;
  v_charged numeric;
begin
  begin
    if new.reason <> 'refund' then
      return null;
    end if;
    if public.email_delivery_state('course_refund_done') = 'off' then
      return null;
    end if;
    select o.user_id, o.method, o.charged_mxn into v_user, v_method, v_charged from public.orders o where o.id = new.order_id;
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
        else 'original' end));
  exception when others then
    raise warning 'No se encoló el correo de la devolución de la orden % (%)', new.order_id, sqlstate;
  end;
  return null;
end;
$$;

-- ===================================================================== Las ventas
-- La de 20270111000001 sin las órdenes en 0, igual que ya deja fuera las facturas en 0 de un plan
create or replace function public.sales_rows(p_from timestamptz, p_until timestamptz)
returns table (paid_at timestamptz, order_id uuid, buyer text, gross_mxn numeric, net_mxn numeric)
language sql stable security definer set search_path = public, pg_temp as $$
  select o.paid_at, o.id, o.user_id::text, o.charged_mxn::numeric,
    case when o.status = 'refunded'
        or exists (select 1 from public.course_order_reversals rv where rv.order_id = o.id)
      then 0 else o.charged_mxn end::numeric
  from public.orders o
  where o.paid_at >= p_from and o.paid_at < p_until and o.status in ('paid', 'disputed', 'refunded')
    and o.charged_mxn > 0
  union all
  select i.paid_at, null::uuid, coalesce(s.user_id::text, i.stripe_subscription_id), (i.amount_cents / 100.0)::numeric,
    case when exists (select 1 from public.course_subscription_incidents n
        where n.invoice_id = i.invoice_id and n.kind in ('refund', 'chargeback'))
      then 0 else i.amount_cents / 100.0 end::numeric
  from public.course_subscription_invoices i
  left join public.course_subscriptions s on s.stripe_subscription_id = i.stripe_subscription_id
  where i.paid_at >= p_from and i.paid_at < p_until and i.currency = 'mxn' and i.amount_cents > 0
$$;

-- ===================================================================== Permisos de las funciones
-- Internas. Nadie las ejecuta por la API
revoke all on function public.credit_settings() from public, anon, authenticated, service_role;
revoke all on function public.credit_split(bigint[], bigint, numeric, bigint, bigint)
  from public, anon, authenticated, service_role;
revoke all on function public.credit_apply_to_lines(uuid, jsonb, uuid, numeric)
  from public, anon, authenticated, service_role;
revoke all on function public.course_cart_lines(uuid, uuid[], text, uuid) from public, anon, authenticated, service_role;
revoke all on function public.course_checkout_json(uuid, boolean) from public, anon, authenticated, service_role;
revoke all on function public.sales_rows(timestamptz, timestamptz) from public, anon, authenticated, service_role;
revoke all on function public.course_refund_request_email() from public, anon, authenticated, service_role;
revoke all on function public.course_order_reversal_email() from public, anon, authenticated, service_role;
-- Del servidor
revoke all on function public.open_course_checkout(uuid, uuid[], text, text, bigint, boolean)
  from public, anon, authenticated, service_role;
grant execute on function public.open_course_checkout(uuid, uuid[], text, text, bigint, boolean) to service_role;
revoke all on function public.settle_course_checkout(uuid, timestamptz, text, bigint, text, text, jsonb)
  from public, anon, authenticated, service_role;
grant execute on function public.settle_course_checkout(uuid, timestamptz, text, bigint, text, text, jsonb)
  to service_role;
-- Del alumno, con sesión y dispositivo activo
revoke all on function public.quote_course_cart(uuid[], text, boolean) from public, anon, authenticated, service_role;
grant execute on function public.quote_course_cart(uuid[], text, boolean) to authenticated;
-- Del admin, que se revisa por dentro
revoke all on function public.admin_resolve_course_refund(uuid, text, text) from public, anon, authenticated, service_role;
grant execute on function public.admin_resolve_course_refund(uuid, text, text) to authenticated;

-- La comprobación de solo lectura está en docs/DESPLIEGUE.md. Lo que hace lo revisa coupon_with_credits_test.sql
