-- Pruebas del cupón y los créditos en la misma compra (migración 20270204000001_coupon_with_credits.sql). Corre sobre la misma
-- base que las demás, con usuarios y catálogo propios (ids que salen de la llave, prefijo 7c). Los montos son datos de
-- prueba, no precios reales. Cada sección va en su propia transacción y la deshace
--   T1  la cuenta, con la tabla de tests/fixtures/credit-split-cases.json
--   T2  cotizar con cupón y créditos. El orden, el mínimo de una compra y lo que se le explica al alumno
--   T3  llegar a 0. Sin pasarela, con acceso, créditos usados, cupón anotado y un solo correo
--   T4  el doble clic y la otra pestaña reciben la misma compra, y nadie fuerza un 0
--   T5  una compra en 0 no da créditos, comisión ni regalía. Una pagada en parte los da sobre lo cobrado
--   T6  devolver. En 0 solo regresan créditos. Con dinero, lo de cada curso regresa a su lugar
--   T7  los créditos vencidos no cuentan, y al devolver conservan su vencimiento
--   T8  las reglas de las tablas y los permisos
--   T9  un crédito no se gasta mientras la compra que lo generó se puede devolver (20270204000002)
--   T10 lo que no puede llegar a 0. Créditos en espera, cupón vencido o agotado y cuenta suspendida. Si algo falla
--       a la mitad no queda nada
--   T11 cambiar el carrito con créditos apartados. Cuentan los de la compra que se va a reemplazar (20270214000001)
\set ON_ERROR_STOP on
\set split_cases `cat :'fixtures'/credit-split-cases.json`
select set_config('t7c.cases', :'split_cases', false) is not null as casos_leidos;

create or replace function pg_temp.id(k text) returns uuid language plpgsql immutable as $$
begin
  if not (k = any (array['adm', 'in1', 'in2', 'pro', 'ana', 'f1', 'f2', 'f3', 'dir', 'S1', 'S2', 'B1', 'B2', 'L1', 'L2',
    'L3', 'L4', 'L5', 'A', 'B', 'C', 'X', 'Z'])) then
    raise exception 'Llave de prueba desconocida %', k;
  end if;
  return ('7c' || substr(md5('coupon-credits-' || k), 3))::uuid;
end $$;
create or replace function pg_temp.ids(ks text[]) returns uuid[] language sql as $$
  select array_agg(pg_temp.id(x) order by n) from unnest(ks) with ordinality as t(x, n)
$$;
create or replace function pg_temp.as_user(k text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', pg_temp.id(k)::text, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  execute 'set local role authenticated';
end $$;
create or replace function pg_temp.owner() returns void language plpgsql as $$
begin
  execute 'reset role';
end $$;
create or replace function pg_temp.expect(ok boolean, msg text) returns void language plpgsql as $$
begin
  if not coalesce(ok, false) then raise exception 'FALLA %', msg; end if;
end $$;
create or replace function pg_temp.state(stmt text) returns text language plpgsql as $$
begin
  execute stmt;
  return 'ok';
exception when others then
  return sqlstate;
end $$;
create or replace function pg_temp.quote(u text, ps text[], p_use boolean, code text default null)
returns jsonb language plpgsql as $$
declare
  v jsonb;
  v_ids uuid[] := pg_temp.ids(ps);
begin
  perform pg_temp.as_user(u);
  v := public.quote_course_cart(v_ids, code, p_use);
  perform pg_temp.owner();
  return v;
end $$;
create or replace function pg_temp.open_for(u text, ps text[], cents bigint, p_use boolean, code text default null)
returns jsonb language sql as $$
  select public.open_course_checkout(pg_temp.id(u), pg_temp.ids(ps), 'card', code, cents, p_use)
$$;
create or replace function pg_temp.open(u text, ps text[], p_use boolean, code text default null)
returns jsonb language plpgsql as $$
begin
  return pg_temp.open_for(u, ps, (pg_temp.quote(u, ps, p_use, code) ->> 'amount_cents')::bigint, p_use, code);
end $$;
create or replace function pg_temp.pay(c uuid, intent text, days integer default 0) returns text language sql as $$
  select public.settle_course_checkout(c, now() - make_interval(days => days), intent,
    (select (charged_total_mxn * 100)::bigint from public.course_checkouts where id = c), 'mxn') ->> 'status'
$$;
-- Una compra pagada con dinero hace days días. Es lo que le da créditos a quien invitó
create or replace function pg_temp.buy(u text, ps text[], days integer, intent text) returns uuid language plpgsql as $$
declare
  c uuid := (pg_temp.open(u, ps, false) ->> 'checkout_id')::uuid;
begin
  perform pg_temp.expect(pg_temp.pay(c, intent, days) = 'paid', 'Preparación. La compra ' || intent || ' debía pagarse');
  return c;
end $$;
create or replace function pg_temp.child(c uuid, p text) returns uuid language sql as $$
  select o.id from public.orders o where o.checkout_id = c and o.product_id = pg_temp.id(p)
$$;
create or replace function pg_temp.avail(u text) returns numeric language sql as $$
  select public.credit_available(pg_temp.id(u))
$$;
-- Los ajustes de esta prueba. El tope de los créditos, la bandera y los mínimos
create or replace function pg_temp.setup(p_share integer, p_min numeric) returns void language plpgsql as $$
begin
  insert into public.platform_settings (key, value) values
    ('feature_flags', '{"referralRewards": true}'),
    ('credits', jsonb_build_object('percent', 10, 'availableAfterDays', 7, 'expiresMonths', 12,
      'maxSharePercent', p_share)),
    ('course_cart', jsonb_build_object('maxItems', 10, 'minChargeMxn', p_min, 'minLineMxn', 1)),
    ('course_refunds', '{"windowDays": 7, "maxWatchedPercent": 10, "timezone": "America/Mexico_City",
      "manualTransferMethods": ["oxxo"], "refundingStaleDays": 3}')
  on conflict (key) do update set value = case
    when excluded.key = 'feature_flags' then public.platform_settings.value || excluded.value else excluded.value end;
end $$;

-- ===================================================================== Preparación, como dueño de la base
insert into auth.users (id, email, raw_user_meta_data)
  select pg_temp.id(k), '7c-' || k || '@x.mx', jsonb_build_object('alias', '7C ' || k)
  from unnest(array['adm', 'in1', 'in2', 'pro', 'ana', 'f1', 'f2', 'f3', 'dir']) as k;
update public.user_roles set role = 'admin' where user_id = pg_temp.id('adm');
update public.user_roles set role = 'instructor' where user_id in (pg_temp.id('in1'), pg_temp.id('in2'));
insert into public.promoters (user_id, direct_pct, second_pct) values (pg_temp.id('pro'), 20, 10);
-- Ana invitó a f1, f2 y f3. A dir lo invitó directo el promotor, y dir invitó a ana
insert into public.user_attribution (user_id, source, inviter_id, root_promoter_id) values
  (pg_temp.id('dir'), 'link', pg_temp.id('pro'), pg_temp.id('pro')),
  (pg_temp.id('ana'), 'link', pg_temp.id('dir'), pg_temp.id('pro')),
  (pg_temp.id('f1'), 'link', pg_temp.id('ana'), null),
  (pg_temp.id('f2'), 'link', pg_temp.id('ana'), null),
  (pg_temp.id('f3'), 'link', pg_temp.id('ana'), null);
insert into public.subjects (id, slug, title, instructor_id, status, position) values
  (pg_temp.id('S1'), '7c-materia', '7C Materia', pg_temp.id('in1'), 'published', 1),
  (pg_temp.id('S2'), '7c-otra', '7C Otra materia', pg_temp.id('in2'), 'published', 2);
insert into public.blocks (id, subject_id, slug, title, status, position) values
  (pg_temp.id('B1'), pg_temp.id('S1'), '7c-bloque', '7C Bloque', 'published', 1),
  (pg_temp.id('B2'), pg_temp.id('S2'), '7c-bloque-dos', '7C Bloque dos', 'published', 1);
insert into public.lessons (id, block_id, title, status, position) values
  (pg_temp.id('L1'), pg_temp.id('B1'), '7C Clase Uno', 'published', 1),
  (pg_temp.id('L2'), pg_temp.id('B1'), '7C Clase Dos', 'published', 2),
  (pg_temp.id('L3'), pg_temp.id('B1'), '7C Clase Tres', 'published', 3),
  (pg_temp.id('L4'), pg_temp.id('B1'), '7C Clase Cuatro', 'published', 4),
  (pg_temp.id('L5'), pg_temp.id('B2'), '7C Clase Cinco', 'published', 1);
insert into public.products (id, kind, lesson_id, access_months, visible) values
  (pg_temp.id('A'), 'lesson', pg_temp.id('L1'), 12, true), (pg_temp.id('B'), 'lesson', pg_temp.id('L2'), 12, true),
  (pg_temp.id('C'), 'lesson', pg_temp.id('L3'), 12, true), (pg_temp.id('X'), 'lesson', pg_temp.id('L4'), 12, true),
  (pg_temp.id('Z'), 'lesson', pg_temp.id('L5'), 12, true);
-- X da justo los créditos que cuesta A con el cupón. 10 % de 9000 es 900
insert into public.product_prices (product_id, amount_mxn, billing) values
  (pg_temp.id('A'), 1000, 'one_time'), (pg_temp.id('B'), 333.33, 'one_time'), (pg_temp.id('C'), 40, 'one_time'),
  (pg_temp.id('X'), 9000, 'one_time'), (pg_temp.id('Z'), 200, 'one_time');
insert into public.coupons (code, kind, percent_off, scope, max_per_user, created_by) values
  ('SIETEDIEZ', 'percent', 10, 'all', 1, pg_temp.id('adm')),
  ('SIETENOVENTA', 'percent', 90, 'all', 1, pg_temp.id('adm'));

-- ===================================================================== T1. La cuenta
do $$
declare
  k jsonb;
  v jsonb;
  n integer := 0;
begin
  for k in select c from jsonb_array_elements(current_setting('t7c.cases')::jsonb -> 'cases') as c loop
    v := public.credit_split(array(select x::bigint from jsonb_array_elements_text(k -> 'net') with ordinality t(x, i) order by i),
      (k ->> 'available')::bigint, (k ->> 'share')::numeric, (k ->> 'minLine')::bigint, (k ->> 'minCharge')::bigint);
    perform pg_temp.expect(v = jsonb_build_object('use', k -> 'use', 'total', k -> 'total', 'limited', k -> 'limited'),
      'T1. ' || (k ->> 'name') || ' ' || v::text);
    n := n + 1;
  end loop;
  perform pg_temp.expect(n >= 18, 'T1. No se leyó la tabla de casos');
end $$;

-- ===================================================================== T11. Cambiar el carrito con créditos apartados
-- Las pruebas de antes vuelven a correr 20270204000001, que regresa la cotización a su versión anterior
\ir ../migrations/20270214000001_audit_fixes.sql
begin;
do $$
declare
  q jsonb;
  c uuid;
begin
  perform pg_temp.setup(100, 10);
  perform pg_temp.buy('f1', array['A'], 10, 'pi_7c_t11');
  perform pg_temp.expect(pg_temp.avail('ana') = 100, 'T11. Ana debía tener 100 y tiene ' || pg_temp.avail('ana'));
  q := pg_temp.open('ana', array['A'], true);
  c := (q ->> 'checkout_id')::uuid;
  perform pg_temp.expect(pg_temp.avail('ana') = 0, 'T11. Los 100 debían quedar apartados ' || q::text);
  -- Agrega otro curso. Lo apartado regresa al abrir esta, así que ya se ve y se puede usar
  q := pg_temp.quote('ana', array['A', 'B'], null);
  perform pg_temp.expect((q -> 'credits' ->> 'available_mxn')::numeric = 100
      and (q -> 'credits' ->> 'usable_mxn')::numeric = 100 and coalesce((q ->> 'credits_total_mxn')::numeric, 0) = 0,
    'T11. Debía ofrecer los 100 sin usarlos solos ' || q::text);
  q := pg_temp.quote('ana', array['A', 'B'], true);
  perform pg_temp.expect((q ->> 'credits_total_mxn')::numeric = 100, 'T11. Debía descontar los 100 ' || q::text);
  -- Un carrito que no se traslapa no cierra la otra compra, así que sus créditos siguen apartados
  perform pg_temp.expect((pg_temp.quote('ana', array['Z'], true) -> 'credits' ->> 'available_mxn')::numeric = 0,
    'T11. Lo apartado por otro curso no se ofrece');
  -- Lo que se cotizó es lo que se abre, y la compra de antes queda cerrada
  q := pg_temp.open('ana', array['A', 'B'], true);
  perform pg_temp.expect((q ->> 'ok')::boolean and (q ->> 'credits_total_mxn')::numeric = 100
      and (select status = 'canceled' from public.course_checkouts where id = c) and pg_temp.avail('ana') = 0,
    'T11. Debía abrir con el mismo total ' || q::text);
end $$;
rollback;

-- ===================================================================== T2. Cotizar
begin;
do $$
declare
  q jsonb;
begin
  perform pg_temp.setup(100, 10);
  perform pg_temp.buy('f1', array['A'], 10, 'pi_7c_t2a');
  -- 100 de créditos sobre el precio ya descontado
  q := pg_temp.quote('ana', array['A'], true, 'SIETEDIEZ');
  perform pg_temp.expect((q ->> 'ok')::boolean and (q ->> 'discount_total_mxn')::numeric = 100
      and (q ->> 'credits_total_mxn')::numeric = 100 and (q ->> 'amount_cents')::bigint = 80000
      and q ->> 'coupon_code' = 'SIETEDIEZ' and not q ? 'priced' and not q ? 'credits_limited',
    'T2. El cupón y los créditos debían juntarse ' || q::text);
  -- Varios cursos. Cada renglón cuadra solo y la suma también
  q := pg_temp.quote('ana', array['A', 'B', 'C'], true, 'SIETEDIEZ');
  perform pg_temp.expect((q ->> 'credits_total_mxn')::numeric = 100
      and (select bool_and((l ->> 'amount_cents')::bigint = (l ->> 'list_cents')::bigint - (l ->> 'discount_cents')::bigint
          - (l ->> 'credits_cents')::bigint and (l ->> 'amount_cents')::bigint > 0)
        and sum((l ->> 'amount_cents')::bigint) = (q ->> 'amount_cents')::bigint
        from jsonb_array_elements(q -> 'lines') as l),
    'T2. Los renglones debían cuadrar al centavo ' || q::text);
  -- El 90 % de C deja 4 pesos, menos del mínimo. Sin créditos no se puede cobrar, pero se dice que los créditos lo cubren
  q := pg_temp.quote('ana', array['C'], false, 'SIETENOVENTA');
  perform pg_temp.expect(q ->> 'reason' = 'min_charge' and (q -> 'credits' ->> 'usable_mxn')::numeric = 4
      and not q ? 'priced', 'T2. Debajo del mínimo debía ofrecer los créditos ' || q::text);
  q := pg_temp.quote('ana', array['C'], true, 'SIETENOVENTA');
  perform pg_temp.expect((q ->> 'ok')::boolean and (q ->> 'amount_cents')::bigint = 0
      and (q ->> 'credits_total_mxn')::numeric = 4, 'T2. Con los créditos debía quedar en 0 ' || q::text);
  -- Casi alcanza. B con cupón vale 300 y hay 274.66. Con un mínimo de 50 se frenan en 250
  perform pg_temp.buy('f2', array['A', 'B', 'C'], 10, 'pi_7c_t2b');
  perform pg_temp.buy('f3', array['B', 'C'], 10, 'pi_7c_t2c');
  perform pg_temp.expect(pg_temp.avail('ana') = 274.66, 'T2. Ana debía tener 274.66 y tiene ' || pg_temp.avail('ana'));
  perform pg_temp.setup(100, 50);
  q := pg_temp.quote('ana', array['B'], true, 'SIETEDIEZ');
  perform pg_temp.expect((q ->> 'amount_cents')::bigint = 5000 and (q -> 'credits' ->> 'limited_by_min')::boolean
      and (q -> 'credits' ->> 'min_charge_mxn')::numeric = 50,
    'T2. El resto debía quedar en el mínimo y decir por qué ' || q::text);
  -- Con el tope de hoy sigue valiendo la mitad, ahora de lo que queda después del cupón
  perform pg_temp.setup(50, 10);
  q := pg_temp.quote('ana', array['B'], true, 'SIETEDIEZ');
  perform pg_temp.expect((q ->> 'credits_total_mxn')::numeric = 150.00
      and not (q -> 'credits' ->> 'limited_by_min')::boolean, 'T2. Con tope de 50 debía cubrir la mitad ' || q::text);
end $$;
rollback;

-- ===================================================================== T3. Llegar a 0
begin;
update public.platform_settings set value = '{"enabled":true,"paused":[]}'::jsonb where key = 'email_delivery';
do $$
declare
  q jsonb;
  c uuid;
  o uuid;
begin
  perform pg_temp.setup(100, 10);
  perform pg_temp.buy('f1', array['X'], 10, 'pi_7c_t3');
  perform pg_temp.expect(pg_temp.avail('ana') = 900, 'T3. Ana debía tener 900');
  q := pg_temp.open('ana', array['A'], true, 'SIETEDIEZ');
  c := (q ->> 'checkout_id')::uuid;
  o := pg_temp.child(c, 'A');
  perform pg_temp.expect((q ->> 'ok')::boolean and q ->> 'status' = 'paid' and (q ->> 'amount_cents')::bigint = 0
      and q ->> 'checkout_session_id' is null and not (q ->> 'existing')::boolean,
    'T3. La compra en 0 debía volver ya pagada ' || q::text);
  perform pg_temp.expect((select status = 'paid' and paid_at is not null and charged_total_mxn = 0
      and discount_total_mxn = 100 and credits_total_mxn = 900 and payment_intent_id is null
      from public.course_checkouts where id = c), 'T3. La compra debía quedar pagada con cobro de 0');
  perform pg_temp.expect((select status = 'paid' and charged_mxn = 0 and credits_applied_mxn = 900 and discount_mxn = 100
      from public.orders where id = o), 'T3. La orden debía quedar pagada con cobro de 0');
  perform pg_temp.expect((select count(*) = 1 from public.access_grants where order_id = o and source = 'purchase'
      and revoked_at is null and ends_at > now()), 'T3. Debía dar el acceso enseguida');
  perform pg_temp.expect(pg_temp.avail('ana') = 0
      and (select count(*) = 1 and sum(amount_mxn) = -900 from public.credit_ledger where order_id = o and kind = 'reserve')
      and (select count(*) = 1 from public.credit_ledger where checkout_id = c and kind = 'redeem')
      and not exists (select 1 from public.credit_ledger where checkout_id = c and kind = 'release'),
    'T3. Los créditos debían quedar usados en el libro');
  perform pg_temp.expect(not exists (select 1 from public.payments where order_id = o),
    'T3. Sin pasarela no debía quedar un cobro');
  perform pg_temp.expect((select count(*) = 1 and bool_and(discount_mxn = 100 and not over_limit)
      from public.coupon_redemptions where checkout_id = c), 'T3. El uso del cupón debía anotarse');
  perform pg_temp.expect((select count(*) = 1 and bool_and((data ->> 'amountMxn')::numeric = 0)
      from public.email_outbox where recipient_user = pg_temp.id('ana') and kind = 'course_purchase'),
    'T3. Debía salir el mismo correo de compra, una vez');
end $$;
rollback;

-- ===================================================================== T4. Repetir y forzar
begin;
do $$
declare
  q jsonb;
  c uuid;
begin
  perform pg_temp.setup(100, 10);
  perform pg_temp.buy('f1', array['X'], 10, 'pi_7c_t4');
  -- Un 0 que manda el navegador sin que la base llegue a 0
  q := pg_temp.open_for('ana', array['A'], 0, false);
  perform pg_temp.expect(q ->> 'reason' = 'price_changed' and (q ->> 'amount_cents')::bigint = 100000,
    'T4. Sin créditos no hay un 0 ' || q::text);
  q := pg_temp.open_for('ana', array['A'], 0, true);
  perform pg_temp.expect(q ->> 'reason' = 'price_changed' and (q ->> 'amount_cents')::bigint = 10000,
    'T4. Sin el cupón los créditos no alcanzan ' || q::text);
  perform pg_temp.expect(pg_temp.open_for('ana', array['A'], -100, true) ->> 'reason' = 'invalid',
    'T4. Un total negativo no es válido');
  perform pg_temp.expect(pg_temp.open_for('f2', array['A'], 0, true, 'SIETEDIEZ') ->> 'reason' = 'price_changed',
    'T4. Quien no tiene créditos no llega a 0');
  perform pg_temp.expect(pg_temp.avail('ana') = 900
      and not exists (select 1 from public.course_checkouts where user_id in (pg_temp.id('ana'), pg_temp.id('f2'))),
    'T4. Nada de eso debía abrir una compra ni apartar créditos');
  -- El mismo clic dos veces, con un cupón de un solo uso
  q := pg_temp.open('ana', array['A'], true, 'SIETEDIEZ');
  c := (q ->> 'checkout_id')::uuid;
  q := pg_temp.open_for('ana', array['A'], 0, true, 'SIETEDIEZ');
  perform pg_temp.expect((q ->> 'ok')::boolean and (q ->> 'checkout_id')::uuid = c and (q ->> 'existing')::boolean
      and q ->> 'status' = 'paid', 'T4. La segunda petición debía recibir la misma compra ' || q::text);
  perform pg_temp.expect((select count(*) = 1 from public.course_checkouts where user_id = pg_temp.id('ana'))
      and (select count(*) = 1 from public.credit_ledger where user_id = pg_temp.id('ana') and kind = 'reserve')
      and (select count(*) = 1 from public.access_grants where user_id = pg_temp.id('ana')),
    'T4. La segunda petición no debía repetir nada');
  -- Pasado el rato, es una compra de algo que ya tiene
  perform set_config('session_replication_role', 'replica', true);
  update public.course_checkouts set paid_at = now() - interval '1 hour' where id = c;
  perform set_config('session_replication_role', 'origin', true);
  perform pg_temp.expect(pg_temp.open_for('ana', array['A'], 0, true, 'SIETEDIEZ') ->> 'reason' = 'already_owned',
    'T4. Más tarde debía decir que ya lo tiene');
end $$;
rollback;

-- Una compra con sesión contesta can_replace en las tres respuestas, igual que en 20270201000001. Sin ese dato la página
-- deja de ofrecer cancelar una ficha sin pagar
begin;
do $$
declare
  c uuid;
  q jsonb;
begin
  perform pg_temp.setup(100, 10);
  q := pg_temp.open('f2', array['A'], false);
  c := (q ->> 'checkout_id')::uuid;
  perform pg_temp.expect((q ->> 'ok')::boolean and not q ? 'can_replace', 'T4. Una compra nueva no lleva can_replace ' || q::text);
  perform public.attach_cart_session(c, 'cs_test_7c_t4', now() + interval '30 minutes');
  q := pg_temp.open_for('f2', array['A'], 100000, false);
  perform pg_temp.expect((q ->> 'checkout_id')::uuid = c and (q ->> 'existing')::boolean
      and q -> 'can_replace' = 'true'::jsonb, 'T4. La misma compra en espera debía llevar can_replace ' || q::text);
  q := pg_temp.open_for('f2', array['A'], 99999, false);
  perform pg_temp.expect(q ->> 'reason' = 'price_changed' and (q -> 'blocking' ->> 'checkout_id')::uuid = c
      and q -> 'can_replace' = 'true'::jsonb, 'T4. Con otro total debía llevar blocking y can_replace ' || q::text);
  q := pg_temp.open_for('f2', array['A'], 90000, false, 'SIETEDIEZ');
  perform pg_temp.expect(q ->> 'reason' = 'pending_overlap' and (q -> 'blocking' ->> 'checkout_id')::uuid = c
      and q -> 'can_replace' = 'true'::jsonb, 'T4. Con un cupón debía llevar blocking y can_replace ' || q::text);
  perform pg_temp.expect((select status from public.course_checkouts where id = c) = 'pending',
    'T4. Nada de eso debía cerrar la compra en espera');
end $$;
rollback;

-- ===================================================================== T5. Lo que genera
begin;
do $$
declare
  c uuid;
  v numeric;
begin
  perform pg_temp.setup(100, 10);
  perform pg_temp.buy('f1', array['X'], 10, 'pi_7c_t5');
  -- A Ana la invitó dir, que gana créditos, y el promotor gana de segundo nivel
  c := (pg_temp.open('ana', array['A'], true, 'SIETEDIEZ') ->> 'checkout_id')::uuid;
  perform pg_temp.expect((select charged_total_mxn = 0 from public.course_checkouts where id = c)
      and not exists (select 1 from public.credit_ledger where order_id = pg_temp.child(c, 'A') and kind = 'earn')
      and not exists (select 1 from public.commission_ledger where order_id = pg_temp.child(c, 'A')),
    'T5. Una compra en 0 no debía dar créditos ni comisión');
  -- Aunque alguien repita los efectos del pago
  perform public.order_paid_effects(pg_temp.child(c, 'A'));
  perform pg_temp.expect(not exists (select 1 from public.credit_ledger where order_id = pg_temp.child(c, 'A') and kind = 'earn')
      and not exists (select 1 from public.commission_ledger where order_id = pg_temp.child(c, 'A')),
    'T5. Repetir los efectos tampoco');
  -- Pagada en parte. 333.33 menos 33.33 de créditos. Todo sale de lo cobrado
  perform pg_temp.buy('f2', array['B'], 10, 'pi_7c_t5b');
  c := (pg_temp.open('ana', array['B'], true) ->> 'checkout_id')::uuid;
  perform pg_temp.expect(pg_temp.pay(c, 'pi_7c_t5c') = 'paid', 'T5. Debía pagarse');
  select charged_mxn into v from public.orders where id = pg_temp.child(c, 'B');
  perform pg_temp.expect(v = 300 and (select base_mxn = v and amount_mxn = 30 from public.credit_ledger
        where order_id = pg_temp.child(c, 'B') and kind = 'earn')
      and (select amount_mxn = 30 from public.commission_ledger where order_id = pg_temp.child(c, 'B')),
    'T5. Los créditos y la comisión debían salir de lo cobrado ' || v);
end $$;
-- Un instructor con una sola venta, en 0. El panel no divide entre 0 y no le toca regalía
do $$
declare
  n integer;
begin
  perform pg_temp.buy('f3', array['X'], 10, 'pi_7c_t5d');
  perform pg_temp.expect((pg_temp.open('ana', array['Z'], true) ->> 'amount_cents')::bigint = 0, 'T5. Z debía salir en 0');
  perform pg_temp.as_user('adm');
  select count(*) into n from public.admin_sales_by_instructor('1M') x where x.instructor_id = pg_temp.id('in2');
  perform pg_temp.owner();
  perform pg_temp.expect(n = 0, 'T5. Una venta en 0 no es base de regalía');
  perform pg_temp.as_user('in2');
  perform pg_temp.expect(not exists (select 1 from public.instr_sales()) and not exists (select 1 from public.instr_sales_by_month()),
    'T5. El panel del instructor no debía contar la venta en 0');
  perform pg_temp.owner();
end $$;
rollback;

-- ===================================================================== T6. Devolver
begin;
update public.platform_settings set value = '{"enabled":true,"paused":[]}'::jsonb where key = 'email_delivery';
do $$
declare
  c uuid;
  o uuid;
  r jsonb;
begin
  perform pg_temp.setup(100, 10);
  perform pg_temp.buy('f1', array['X'], 10, 'pi_7c_t6');
  c := (pg_temp.open('ana', array['A'], true, 'SIETEDIEZ') ->> 'checkout_id')::uuid;
  o := pg_temp.child(c, 'A');
  perform pg_temp.as_user('ana');
  r := public.request_course_refund(o, 'Ya no la voy a usar');
  perform pg_temp.owner();
  perform pg_temp.expect((r ->> 'ok')::boolean, 'T6. Una compra en 0 también se puede devolver ' || r::text);
  perform pg_temp.as_user('adm');
  -- Los cursos de prueba no tienen video, así que la solicitud va a revisión manual y aprobarla pide un motivo
  r := public.admin_resolve_course_refund((r ->> 'request_id')::uuid, 'approve', 'Aprobada tras revisar a mano');
  perform pg_temp.owner();
  perform pg_temp.expect(r = '{"ok": true, "status": "refunded", "payout": "credits"}'::jsonb,
    'T6. Debía quedar devuelta de una vez ' || r::text);
  perform pg_temp.expect((select status = 'refunded' and payout = 'credits' from public.course_refund_requests where order_id = o)
      and (select status = 'refunded' from public.orders where id = o)
      and not exists (select 1 from public.access_grants where order_id = o and revoked_at is null),
    'T6. La solicitud, la orden y el acceso debían terminar');
  perform pg_temp.expect(pg_temp.avail('ana') = 900
      and (select count(*) = 1 and sum(amount_mxn) = 900 from public.credit_ledger where order_id = o and kind = 'return'),
    'T6. Los créditos debían regresar en un asiento nuevo');
  perform pg_temp.expect((select count(*) = 1 and bool_and(data ->> 'route' = 'credits') from public.email_outbox
        where recipient_user = pg_temp.id('ana') and kind = 'course_refund_done')
      and not exists (select 1 from public.email_outbox where recipient_user = pg_temp.id('ana')
        and kind = 'course_refund_resolved'), 'T6. Debía salir un solo correo, por la vía de créditos');
  perform public.reverse_course_order(o, 'refund', null, null, null);
  perform pg_temp.expect(pg_temp.avail('ana') = 900, 'T6. Repetir la devolución no regresa dos veces');
  -- Con dinero y créditos. A y B, 1333.33 menos 900. Devolver A regresa solo los créditos de A
  c := (pg_temp.open('ana', array['A', 'B'], true) ->> 'checkout_id')::uuid;
  perform pg_temp.expect(pg_temp.pay(c, 'pi_7c_t6b') = 'paid' and pg_temp.avail('ana') = 0, 'T6. Debía pagarse');
  o := pg_temp.child(c, 'A');
  perform public.reverse_course_order(o, 'refund', 'evt_7c_t6', '{}'::jsonb, 'pi_7c_t6b');
  perform pg_temp.expect(pg_temp.avail('ana') = (select credits_applied_mxn from public.orders where id = o)
      and (select status = 'refunded' and amount_mxn = (select charged_mxn from public.orders where id = o)
        from public.payments where order_id = o),
    'T6. El dinero cobrado va por la pasarela y los créditos de ese curso regresan');
  perform pg_temp.expect((select count(*) = 1 and bool_and(data ->> 'route' = 'card' and (data ->> 'withCredits')::boolean)
      from public.email_outbox where dedupe_key = 'course_refund_done:' || o::text),
    'T6. El correo debía decir que también regresan los créditos');
  -- Una compra solo con dinero no los menciona
  c := pg_temp.buy('f2', array['B'], 1, 'pi_7c_t6c');
  o := pg_temp.child(c, 'B');
  perform public.reverse_course_order(o, 'refund', 'evt_7c_t6b', '{}'::jsonb, 'pi_7c_t6c');
  perform pg_temp.expect((select count(*) = 1 and bool_and(not data ? 'withCredits') from public.email_outbox
      where dedupe_key = 'course_refund_done:' || o::text), 'T6. Sin créditos el correo no los menciona');
end $$;
rollback;

-- ===================================================================== T7. Vencimiento
begin;
do $$
declare
  q jsonb;
  c uuid;
  v_ends timestamptz;
begin
  perform pg_temp.setup(100, 10);
  perform pg_temp.buy('f1', array['X'], 400, 'pi_7c_t7a');
  q := pg_temp.quote('ana', array['A'], true, 'SIETEDIEZ');
  perform pg_temp.expect((q -> 'credits' ->> 'available_mxn')::numeric = 0 and (q ->> 'amount_cents')::bigint = 90000,
    'T7. Los vencidos no cuentan ' || q::text);
  perform pg_temp.buy('f2', array['X'], 300, 'pi_7c_t7b');
  select expires_at into v_ends from public.credit_ledger where kind = 'earn' and user_id = pg_temp.id('ana')
    order by expires_at desc limit 1;
  c := (pg_temp.open('ana', array['A'], true, 'SIETEDIEZ') ->> 'checkout_id')::uuid;
  perform public.reverse_course_order(pg_temp.child(c, 'A'), 'refund', null, null, null);
  perform pg_temp.expect((select count(*) = 1 and bool_and(l.expires_at = v_ends and l.remaining = 900)
      from public.credit_lots(pg_temp.id('ana')) l where l.state = 'live'),
    'T7. Al devolver, los créditos conservan su vencimiento original');
end $$;
rollback;

-- ===================================================================== T8. Reglas y permisos
begin;
select pg_temp.expect(pg_temp.state(format(
    'insert into public.course_checkouts (user_id, method, list_total_mxn, %s) values (%L, ''card'', 100, %s)',
    x.cols, pg_temp.id('ana'), x.vals)) = x.want, 'T8. ' || x.name)
from (values
  ('Un cobro de 0 cubierto con créditos sí vale', 'credits_total_mxn, charged_total_mxn', '100, 0', 'ok'),
  ('Un cobro de 0 sin créditos no', 'charged_total_mxn', '0', '23514'),
  ('Lo que no cuadra no', 'credits_total_mxn, charged_total_mxn', '50, 40', '23514'),
  ('Los créditos no pasan de lo que queda', 'credits_total_mxn, charged_total_mxn', '110, -10', '23514')
) as x(name, cols, vals, want);
-- Una orden suelta no vale 0
select pg_temp.expect(pg_temp.state(format(
    'insert into public.orders (user_id, product_id, price_id, list_price_mxn, credits_applied_mxn, charged_mxn, method, '
    || 'status, provider) values (%L, %L, %L, 1000, 1000, 0, ''card'', ''pending'', ''stripe'')',
    pg_temp.id('ana'), pg_temp.id('A'), p.id)) = '23514', 'T8. Una orden suelta en 0 no vale')
from public.product_prices p where p.product_id = pg_temp.id('A');
select pg_temp.expect(not has_function_privilege(r, f, 'execute'), 'T8. ' || r || ' no debía ejecutar ' || f)
from unnest(array['anon', 'authenticated', 'service_role']) as r,
  unnest(array['public.credit_split(bigint[], bigint, numeric, bigint, bigint)',
    'public.credit_apply_to_lines(uuid, jsonb, uuid, numeric)', 'public.credit_settings()',
    'public.credit_opens_at(timestamptz, timestamptz, jsonb)',
    'public.course_cart_lines(uuid, uuid[], text, uuid)', 'public.course_checkout_json(uuid, boolean)',
    'public.sales_rows(timestamptz, timestamptz)']) as f;
select pg_temp.expect(
  not has_function_privilege('authenticated', 'public.open_course_checkout(uuid, uuid[], text, text, bigint, boolean)', 'execute')
  and not has_function_privilege('authenticated',
    'public.settle_course_checkout(uuid, timestamptz, text, bigint, text, text, jsonb)', 'execute')
  and has_function_privilege('service_role', 'public.open_course_checkout(uuid, uuid[], text, text, bigint, boolean)', 'execute')
  and has_function_privilege('service_role',
    'public.settle_course_checkout(uuid, timestamptz, text, bigint, text, text, jsonb)', 'execute')
  and has_function_privilege('authenticated', 'public.quote_course_cart(uuid[], text, boolean)', 'execute')
  and not has_function_privilege('anon', 'public.quote_course_cart(uuid[], text, boolean)', 'execute')
  and has_function_privilege('authenticated', 'public.admin_resolve_course_refund(uuid, text, text)', 'execute'),
  'T8. Abrir y liquidar es solo del servidor, y cotizar pide sesión');
-- Repetir la migración no cambia nada ni falla
\ir ../migrations/20270204000001_coupon_with_credits.sql
\ir ../migrations/20270204000002_credits_wait_for_refunds.sql
rollback;

-- ===================================================================== T9. Devolver la compra que generó los créditos
begin;
do $$
declare
  c uuid;
  o uuid;
  r jsonb;
  m jsonb;
  v_lot bigint;
begin
  perform pg_temp.setup(100, 10);
  -- En el séptimo día natural la compra de f1 todavía se puede devolver, así que sus créditos no abren
  c := pg_temp.buy('f1', array['X'], 7, 'pi_7c_t9a');
  o := pg_temp.child(c, 'X');
  select id into v_lot from public.credit_ledger where kind = 'earn' and order_id = o;
  perform pg_temp.expect((public.course_refund_eligibility(o) ->> 'eligible')::boolean and pg_temp.avail('ana') = 0
      and (select l.state = 'pending' and l.remaining = 900 and l.available_at > now()
        from public.credit_lots(pg_temp.id('ana')) l where l.lot_id = v_lot),
    'T9. Los créditos abrieron con la devolución todavía abierta');
  perform pg_temp.expect(pg_temp.open_for('ana', array['A'], 0, true, 'SIETEDIEZ') ->> 'reason' = 'price_changed',
    'T9. Con esos créditos no se llega a 0');
  -- Un lote guardado antes, con su fecha a 7 días exactos, tampoco abre antes que el plazo
  perform pg_temp.expect(public.credit_opens_at(now() - interval '1 minute', now() - interval '7 days',
      public.course_refund_settings()) > now()
      and public.credit_opens_at(now() - interval '1 day', now() - interval '8 days', public.course_refund_settings()) <= now()
      and public.credit_opens_at(now(), now() - interval '9 days', null) = now(),
    'T9. La fecha en que abren no respetó el plazo de devolución');
  perform pg_temp.as_user('f1');
  r := public.request_course_refund(o, 'Ya no la quiero');
  perform pg_temp.owner();
  perform pg_temp.expect((r ->> 'ok')::boolean, 'T9. f1 debía poder pedir su devolución ' || r::text);
  -- Al devolverse, un asiento nuevo los anula y el que los dio queda igual
  perform public.reverse_course_order(o, 'refund', 'evt_7c_t9', '{}'::jsonb, 'pi_7c_t9a');
  perform pg_temp.expect((select amount_mxn = 900 from public.credit_ledger where id = v_lot)
      and (select count(*) = 1 and sum(amount_mxn) = -900 from public.credit_ledger where lot_id = v_lot and kind = 'reversal')
      and pg_temp.avail('ana') = 0, 'T9. La devolución debía anularlos con un asiento nuevo');

  -- Pasado el plazo sí abren. Una devolución por excepción los pone en espera, y si se rechaza vuelven
  c := pg_temp.buy('f2', array['X'], 8, 'pi_7c_t9b');
  o := pg_temp.child(c, 'X');
  perform pg_temp.expect(pg_temp.avail('ana') = 900 and not (public.course_refund_eligibility(o) ->> 'eligible')::boolean,
    'T9. Cerrado el plazo los créditos debían estar disponibles');
  perform pg_temp.as_user('adm');
  r := public.admin_open_course_refund(o, 'Excepción de prueba');
  perform pg_temp.owner();
  perform pg_temp.expect((r ->> 'ok')::boolean and pg_temp.avail('ana') = 0
      and pg_temp.open_for('ana', array['A'], 0, true, 'SIETEDIEZ') ->> 'reason' = 'price_changed',
    'T9. Con una solicitud abierta no se gastan');
  perform pg_temp.as_user('ana');
  m := public.my_credits();
  perform pg_temp.owner();
  perform pg_temp.expect((m -> 'summary' ->> 'available_mxn')::numeric = 0 and (m -> 'summary' ->> 'pending_mxn')::numeric = 900
      and (m -> 'rules' ->> 'with_coupon')::boolean and exists (select 1 from jsonb_array_elements(m -> 'rows') x
        where x ->> 'status' = 'pending' and x -> 'available_on' = 'null'::jsonb),
    'T9. Mis créditos debía decir por llegar y sin fecha ' || m::text);
  perform pg_temp.as_user('adm');
  perform public.admin_resolve_course_refund((r ->> 'request_id')::uuid, 'reject', 'No procede en esta prueba');
  perform pg_temp.owner();
  perform pg_temp.expect(pg_temp.avail('ana') = 900, 'T9. Rechazada la solicitud debían volver');
  perform pg_temp.expect((pg_temp.open('ana', array['A'], true, 'SIETEDIEZ') ->> 'amount_cents')::bigint = 0,
    'T9. Ya cerrada la devolución se puede llegar a 0');
end $$;
rollback;

-- ===================================================================== T10. Lo que no llega a 0
begin;
insert into public.coupons (code, kind, percent_off, scope, max_per_user, max_redemptions, valid_from, valid_until, created_by)
  values ('SIETEVENCIDO', 'percent', 10, 'all', 1, null, now() - interval '9 days', now() - interval '1 day', pg_temp.id('adm')),
    ('SIETEUNO', 'percent', 10, 'all', 1, 1, now() - interval '9 days', null, pg_temp.id('adm'));
do $$
declare
  r jsonb;
begin
  perform pg_temp.setup(100, 10);
  -- En sus días de espera no cuentan
  perform pg_temp.buy('f1', array['X'], 3, 'pi_7c_t10a');
  perform pg_temp.expect(pg_temp.open_for('ana', array['A'], 0, true, 'SIETEDIEZ') ->> 'reason' = 'price_changed',
    'T10. Los créditos en espera no pagan nada');
  perform pg_temp.buy('f2', array['X'], 10, 'pi_7c_t10b');
  perform pg_temp.expect(pg_temp.avail('ana') = 900, 'T10. Ana debía tener 900');
  r := pg_temp.open_for('ana', array['A'], 0, true, 'SIETEVENCIDO');
  -- Al alumno no se le dice que venció, para no confirmar que el código existe
  perform pg_temp.expect(r ->> 'reason' = 'coupon_invalid' and r ->> 'coupon_reason' = 'not_found',
    'T10. Un cupón vencido no sirve para llegar a 0 ' || r::text);
  -- Otra persona se lleva el único uso
  perform pg_temp.expect(pg_temp.pay((pg_temp.open('f3', array['B'], false, 'SIETEUNO') ->> 'checkout_id')::uuid, 'pi_7c_t10c')
    = 'paid', 'T10. f3 debía usar el cupón');
  r := pg_temp.open_for('ana', array['A'], 0, true, 'SIETEUNO');
  perform pg_temp.expect(r ->> 'reason' = 'coupon_invalid', 'T10. Un cupón agotado no sirve para llegar a 0 ' || r::text);
  perform pg_temp.expect(not exists (select 1 from public.course_checkouts where user_id = pg_temp.id('ana'))
      and pg_temp.avail('ana') = 900, 'T10. Nada de eso debía abrir una compra ni apartar créditos');
  -- Una cuenta suspendida tampoco compra, aunque no haya nada que cobrar
  insert into public.account_suspensions (user_id, reason, suspended_by)
    values (pg_temp.id('ana'), 'Suspensión de prueba', pg_temp.id('adm'));
  perform pg_temp.expect(pg_temp.state(format('select public.open_course_checkout(%L, array[%L]::uuid[], ''card'', ''SIETEDIEZ'', 0, true)',
      pg_temp.id('ana'), pg_temp.id('A'))) = '42501' and pg_temp.avail('ana') = 900,
    'T10. Una cuenta suspendida no debía comprar ni gastar créditos');
  update public.account_suspensions set lifted_at = now(), lifted_by = pg_temp.id('adm') where user_id = pg_temp.id('ana');
  -- Sin un cobro mínimo guardado el tope no pasa de la mitad
  perform pg_temp.setup(100, null);
  perform pg_temp.expect((public.credit_settings() ->> 'maxSharePercent')::numeric = 50
      and pg_temp.open_for('ana', array['A'], 0, true, 'SIETEDIEZ') ->> 'reason' = 'price_changed',
    'T10. Sin mínimo guardado no se debía llegar a 0');
end $$;
rollback;
-- Una falla al dar el acceso deshace todo, también los créditos y el cupón
begin;
do $$
begin
  perform pg_temp.setup(100, 10);
  perform pg_temp.buy('f1', array['X'], 10, 'pi_7c_t10d');
end $$;
create function public.t10_fail_grant() returns trigger language plpgsql as $$
begin
  raise exception 'Falla de prueba' using errcode = 'P0001';
end $$;
create trigger t10_fail before insert on public.access_grants for each row execute function public.t10_fail_grant();
do $$
begin
  perform pg_temp.expect(pg_temp.state(format('select public.open_course_checkout(%L, array[%L]::uuid[], ''card'', ''SIETEDIEZ'', 0, true)',
      pg_temp.id('ana'), pg_temp.id('A'))) = 'P0001', 'T10. La falla debía salir');
  perform pg_temp.expect(pg_temp.avail('ana') = 900
      and not exists (select 1 from public.course_checkouts where user_id = pg_temp.id('ana'))
      and not exists (select 1 from public.credit_ledger where user_id = pg_temp.id('ana') and kind <> 'earn')
      and not exists (select 1 from public.coupon_redemptions where user_id = pg_temp.id('ana')),
    'T10. Una falla a la mitad no debía dejar nada');
end $$;
rollback;
-- Una compra en 0 marcada pagada con un curso en espera no se puede guardar
begin;
do $$
declare
  c uuid;
begin
  insert into public.course_checkouts (user_id, method, list_total_mxn, credits_total_mxn, charged_total_mxn)
    values (pg_temp.id('ana'), 'card', 1000, 1000, 0) returning id into c;
  insert into public.orders (user_id, product_id, price_id, list_price_mxn, credits_applied_mxn, charged_mxn, method, status,
      provider, checkout_id)
    select pg_temp.id('ana'), pg_temp.id('A'), p.id, 1000, 1000, 0, 'card', 'pending', 'stripe', c
    from public.product_prices p where p.product_id = pg_temp.id('A');
  update public.course_checkouts set status = 'paid', paid_at = now() where id = c;
  perform pg_temp.expect(pg_temp.state('set constraints all immediate') = 'P0001',
    'T10. Debía frenar una compra en 0 con un curso sin pagar');
end $$;
rollback;
select 'coupon_with_credits_test. Todo en orden' as resultado;
