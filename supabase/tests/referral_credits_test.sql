-- Pruebas de los créditos por invitar (migración 20270115000001_referral_credits.sql). Corre sobre la misma base que las
-- demás, con usuarios y catálogo propios (prefijo cd). Los montos son datos de prueba, no precios reales. Cada sección va en
-- su propia transacción y la deshace
--   R1  quién gana y quién no, una sola vez por orden, y el pago sigue aunque falte el ajuste
--   R2  con la bandera apagada nadie ve ni usa créditos
--   R3  cuánto se puede usar. Reparto al centavo, el tope por curso del ajuste, el mínimo de una compra y con cupón
--   R4  apartar, volver de la página de pago, no gastarlos dos veces y regresar al vencer
--   R5  pagar, devolver un curso y un contracargo
--   R6  anular lo que generó una compra devuelta, la deuda si ya se gastó y la disputa abierta
--   R7  vencimiento y orden en que se gastan
--   R8  lo que ve el alumno y lo que ve el admin
--   R9  si los créditos fallan, el cobro sigue, deja aviso y se repiten después
--   R10 el libro solo se agrega y nadie lo toca por la API
\set ON_ERROR_STOP on

create or replace function pg_temp.id(k text) returns uuid language plpgsql immutable as $$
declare
  v text := '{
    "adm": "cd000000-0000-0000-0000-0000000000a1", "in1": "cd000000-0000-0000-0000-0000000000b1",
    "pro": "cd000000-0000-0000-0000-0000000000b2", "ana": "cd000000-0000-0000-0000-0000000000c1",
    "dir": "cd000000-0000-0000-0000-0000000000c2", "f1": "cd000000-0000-0000-0000-0000000000c3",
    "f2": "cd000000-0000-0000-0000-0000000000c4", "f3": "cd000000-0000-0000-0000-0000000000c5",
    "dup": "cd000000-0000-0000-0000-0000000000c6", "f4": "cd000000-0000-0000-0000-0000000000cd",
    "S1": "cd100000-0000-0000-0000-000000000001", "B1": "cd200000-0000-0000-0000-000000000001",
    "L1": "cd300000-0000-0000-0000-000000000001", "L2": "cd300000-0000-0000-0000-000000000002",
    "L3": "cd300000-0000-0000-0000-000000000003",
    "A": "cd400000-0000-0000-0000-000000000001", "B": "cd400000-0000-0000-0000-000000000002",
    "C": "cd400000-0000-0000-0000-000000000003"
  }';
begin
  if v::jsonb ->> k is null then raise exception 'Llave de prueba desconocida %', k; end if;
  return (v::jsonb ->> k)::uuid;
end $$;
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
-- La cotización de un alumno, desde su sesión
create or replace function pg_temp.quote(u text, ps text[], p_use boolean default null, code text default null)
returns jsonb language plpgsql as $$
declare
  v jsonb;
  v_ids uuid[] := array(select pg_temp.id(x) from unnest(ps) as x);
begin
  perform pg_temp.as_user(u);
  v := public.quote_course_cart(v_ids, code, p_use);
  perform pg_temp.owner();
  return v;
end $$;
-- Abre la compra por el total que el alumno vio
create or replace function pg_temp.open(u text, ps text[], p_use boolean default false, code text default null)
returns jsonb language plpgsql as $$
declare
  v jsonb := pg_temp.quote(u, ps, p_use, code);
begin
  return public.open_course_checkout(pg_temp.id(u), array(select pg_temp.id(x) from unnest(ps) as x), 'card', code,
    (v ->> 'amount_cents')::bigint, p_use);
end $$;
create or replace function pg_temp.pay(c uuid, intent text, days integer default 0) returns text language sql as $$
  select public.settle_course_checkout(c, now() - make_interval(days => days), intent,
    (select (charged_total_mxn * 100)::bigint from public.course_checkouts where id = c), 'mxn') ->> 'status'
$$;
-- Una compra completa, pagada hace days días. Devuelve la compra
create or replace function pg_temp.buy(u text, ps text[], days integer, intent text) returns uuid language plpgsql as $$
declare
  c uuid := (pg_temp.open(u, ps) ->> 'checkout_id')::uuid;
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
create or replace function pg_temp.flag(v boolean) returns void language sql as $$
  insert into public.platform_settings (key, value)
    values ('feature_flags', jsonb_build_object('referralRewards', v))
    on conflict (key) do update set value = public.platform_settings.value || excluded.value;
$$;

-- ===================================================================== Preparación, como dueño de la base
insert into auth.users (id, email, raw_user_meta_data) values
  (pg_temp.id('adm'), 'cd-admin@x.mx', '{"alias":"CD Admin"}'),
  (pg_temp.id('in1'), 'cd-instructor@x.mx', '{"alias":"CD Instructor"}'),
  (pg_temp.id('pro'), 'cd-promotor@x.mx', '{"alias":"CD Promotor"}'),
  (pg_temp.id('ana'), 'cd.ana@gmail.com', '{"alias":"CD Ana"}'),
  (pg_temp.id('dir'), 'cd-directo@x.mx', '{"alias":"CD Directo"}'),
  (pg_temp.id('f1'), 'cd-f1@x.mx', '{"alias":"CD Amigo 1"}'),
  (pg_temp.id('f2'), 'cd-f2@x.mx', '{"alias":"CD Amigo 2"}'),
  (pg_temp.id('f3'), 'cd-f3@x.mx', '{"alias":"CD Amigo 3"}'),
  (pg_temp.id('f4'), 'cd-f4@x.mx', '{"alias":"CD Amigo 4"}'),
  (pg_temp.id('dup'), 'cdana+otra@gmail.com', '{"alias":"CD Repetida"}');
update public.user_roles set role = 'admin' where user_id = pg_temp.id('adm');
update public.user_roles set role = 'instructor' where user_id = pg_temp.id('in1');
insert into public.promoters (user_id, direct_pct, second_pct) values (pg_temp.id('pro'), 20, 10);
insert into public.user_attribution (user_id, source, inviter_id, root_promoter_id) values
  (pg_temp.id('dir'), 'link', pg_temp.id('pro'), pg_temp.id('pro')),
  (pg_temp.id('f2'), 'link', pg_temp.id('dir'), pg_temp.id('pro')),
  (pg_temp.id('f1'), 'link', pg_temp.id('ana'), null),
  (pg_temp.id('f3'), 'link', pg_temp.id('ana'), null),
  (pg_temp.id('f4'), 'link', pg_temp.id('ana'), null),
  (pg_temp.id('dup'), 'link', pg_temp.id('ana'), null);
insert into public.subjects (id, slug, title, instructor_id, status, position) values
  (pg_temp.id('S1'), 'cd-materia', 'CD Materia', pg_temp.id('in1'), 'published', 1);
insert into public.blocks (id, subject_id, slug, title, status, position) values
  (pg_temp.id('B1'), pg_temp.id('S1'), 'cd-bloque', 'CD Bloque', 'published', 1);
insert into public.lessons (id, block_id, title, status, position) values
  (pg_temp.id('L1'), pg_temp.id('B1'), 'CD Clase Uno', 'published', 1),
  (pg_temp.id('L2'), pg_temp.id('B1'), 'CD Clase Dos', 'published', 2),
  (pg_temp.id('L3'), pg_temp.id('B1'), 'CD Clase Tres', 'published', 3);
insert into public.products (id, kind, lesson_id, access_months, visible) values
  (pg_temp.id('A'), 'lesson', pg_temp.id('L1'), 12, true),
  (pg_temp.id('B'), 'lesson', pg_temp.id('L2'), 12, true),
  (pg_temp.id('C'), 'lesson', pg_temp.id('L3'), 12, true);
insert into public.product_prices (product_id, amount_mxn, billing) values
  (pg_temp.id('A'), 1000, 'one_time'), (pg_temp.id('B'), 333.33, 'one_time'), (pg_temp.id('C'), 40, 'one_time');
insert into public.coupons (code, kind, percent_off, scope, max_per_user, created_by)
  values ('CDDIEZ', 'percent', 10, 'all', 5, pg_temp.id('adm'));

-- ===================================================================== R1. Quién gana
begin;
do $$
declare
  c uuid;
  o uuid;
  -- Los 7 días naturales para devolver entran completos, así que los créditos abren al empezar el octavo (20270204000002)
  v_opens timestamptz := (((now() - interval '10 days') at time zone 'America/Mexico_City')::date + 8)::timestamp
    at time zone 'America/Mexico_City';
begin
  -- Los créditos se ganan aunque la bandera siga apagada, para no perder lo que se compre antes de prenderla
  perform pg_temp.flag(false);
  c := pg_temp.buy('f1', array['A'], 10, 'pi_cd_1');
  o := pg_temp.child(c, 'A');
  perform pg_temp.expect((select count(*) = 1 and bool_and(kind = 'earn' and user_id = pg_temp.id('ana')
      and amount_mxn = 100 and pct = 10 and base_mxn = 1000 and available_at = v_opens
      and expires_at = v_opens + interval '12 months') from public.credit_ledger where order_id = o),
    'R1. Ana debía ganar el 10 % de lo que pagó su amigo, al cerrar el plazo de devolución y por 12 meses');
  perform public.order_paid_effects(o);
  perform pg_temp.expect((select count(*) = 1 from public.credit_ledger where order_id = o),
    'R1. Un aviso repetido no debía dar otra vez');
  perform pg_temp.expect(not exists (select 1 from public.commission_ledger where order_id = o),
    'R1. Sin promotor no hay comisión');

  -- Cuando invita directo un promotor, le toca dinero y no créditos
  c := pg_temp.buy('dir', array['A'], 0, 'pi_cd_2');
  o := pg_temp.child(c, 'A');
  perform pg_temp.expect(not exists (select 1 from public.credit_ledger where order_id = o)
      and exists (select 1 from public.commission_ledger where order_id = o and promoter_id = pg_temp.id('pro')),
    'R1. Un promotor que invita directo gana comisión y no créditos');
  -- En el segundo nivel, el alumno que invitó gana créditos y el promotor su comisión
  c := pg_temp.buy('f2', array['A'], 0, 'pi_cd_3');
  o := pg_temp.child(c, 'A');
  perform pg_temp.expect((select user_id = pg_temp.id('dir') and amount_mxn = 100 from public.credit_ledger where order_id = o)
      and exists (select 1 from public.commission_ledger where order_id = o and level = 'second'),
    'R1. En el segundo nivel debían salir créditos al alumno y comisión al promotor');
  -- Quien llegó solo no le da nada a nadie
  c := pg_temp.buy('ana', array['C'], 0, 'pi_cd_4');
  perform pg_temp.expect(not exists (select 1 from public.credit_ledger where order_id = pg_temp.child(c, 'C')),
    'R1. Quien llegó solo no genera créditos');
  -- Una segunda cuenta con el mismo correo
  c := pg_temp.buy('dup', array['A'], 0, 'pi_cd_5');
  perform pg_temp.expect(not exists (select 1 from public.credit_ledger where order_id = pg_temp.child(c, 'A'))
      and exists (select 1 from public.admin_alerts where kind = 'credit_skipped' and user_id = pg_temp.id('dup')
        and detail ->> 'reason' = 'same_email'),
    'R1. Invitarse con otra forma del mismo correo no da créditos y deja un aviso');
  -- Con el ajuste mal escrito nadie gana y el pago sigue
  update public.platform_settings set value = '{"percent": 90}' where key = 'credits';
  c := pg_temp.buy('f3', array['A'], 0, 'pi_cd_6');
  perform pg_temp.expect(not exists (select 1 from public.credit_ledger where order_id = pg_temp.child(c, 'A')),
    'R1. Sin un ajuste válido no se gana');
end $$;
rollback;

-- ===================================================================== R2. Bandera apagada
begin;
do $$
declare
  q jsonb;
begin
  perform pg_temp.buy('f1', array['A'], 10, 'pi_cd_r2');
  perform pg_temp.flag(false);
  q := pg_temp.quote('ana', array['A'], true);
  perform pg_temp.expect((q ->> 'ok')::boolean and not q ? 'credits' and (q ->> 'amount_cents')::bigint = 100000,
    'R2. Con la bandera apagada la cotización no habla de créditos');
  q := public.open_course_checkout(pg_temp.id('ana'), array[pg_temp.id('A')], 'card', null, 100000, true);
  perform pg_temp.expect((q ->> 'ok')::boolean and (q ->> 'amount_cents')::bigint = 100000
      and not exists (select 1 from public.credit_ledger where kind = 'reserve' and user_id = pg_temp.id('ana')),
    'R2. Con la bandera apagada la compra no aparta créditos');
  perform pg_temp.as_user('ana');
  perform pg_temp.expect(public.my_credits() = '{"enabled": false}'::jsonb, 'R2. Mis créditos debía salir apagado');
end $$;
rollback;

-- ===================================================================== R3. Cuánto se puede usar
begin;
do $$
declare
  q jsonb;
begin
  insert into public.platform_settings (key, value) values ('course_cart', '{"maxItems": 10, "minChargeMxn": 10}')
    on conflict (key) do update set value = excluded.value;
  perform pg_temp.flag(true);
  perform pg_temp.buy('f1', array['A'], 10, 'pi_cd_r3');
  q := pg_temp.quote('ana', array['A', 'B']);
  perform pg_temp.expect((q ->> 'amount_cents')::bigint = 133333
      and q -> 'credits' = '{"available_mxn": 100, "usable_mxn": 100, "max_share_percent": 50, "limited_by_min": false,
        "min_charge_mxn": 10}'::jsonb,
    'R3. Sin pedirlo no se usan, pero se dice cuánto hay y cuánto cabe ' || q::text);
  q := pg_temp.quote('ana', array['A', 'B'], true);
  perform pg_temp.expect((q ->> 'amount_cents')::bigint = 123333 and (q ->> 'credits_total_mxn')::numeric = 100
      and (q -> 'lines' -> 0 ->> 'credits_cents')::bigint = 7501
      and (q -> 'lines' -> 1 ->> 'credits_cents')::bigint = 2499
      and (select sum((l ->> 'amount_cents')::bigint) = 123333 from jsonb_array_elements(q -> 'lines') as l),
    'R3. El reparto entre cursos debía cuadrar al centavo ' || q::text);
  -- Un curso de 40 se cubre a lo más en 20
  q := pg_temp.quote('ana', array['C'], true);
  perform pg_temp.expect((q ->> 'credits_total_mxn')::numeric = 20 and (q ->> 'amount_cents')::bigint = 2000,
    'R3. Con el tope del ajuste en 50 nunca más de la mitad');
  -- Y el total no baja del mínimo de una compra
  update public.platform_settings set value = '{"maxItems": 10, "minChargeMxn": 35}' where key = 'course_cart';
  q := pg_temp.quote('ana', array['C'], true);
  perform pg_temp.expect((q ->> 'credits_total_mxn')::numeric = 5 and (q -> 'credits' ->> 'limited_by_min')::boolean,
    'R3. Los créditos no bajan la compra del mínimo, y se dice');
  -- Con un cupón se usan sobre lo que queda (20270204000001). Lo demás de esa mezcla va en coupon_with_credits_test.sql
  q := pg_temp.quote('ana', array['A'], true, 'CDDIEZ');
  perform pg_temp.expect((q ->> 'amount_cents')::bigint = 80000 and (q ->> 'discount_total_mxn')::numeric = 100
      and (q ->> 'credits_total_mxn')::numeric = 100, 'R3. Un cupón y los créditos se juntan');
  q := pg_temp.open('ana', array['A'], true, 'CDDIEZ');
  perform pg_temp.expect((q ->> 'amount_cents')::bigint = 80000 and pg_temp.avail('ana') = 0,
    'R3. La compra con cupón debía apartar los créditos');
  perform public.course_cart_close((q ->> 'checkout_id')::uuid, 'canceled');
  -- Un total distinto del que el alumno vio no abre nada
  q := public.open_course_checkout(pg_temp.id('ana'), array[pg_temp.id('B')], 'card', null, 33333, true);
  perform pg_temp.expect(q ->> 'reason' = 'price_changed' and pg_temp.avail('ana') = 100,
    'R3. Con otro total no se abre ni se aparta');
end $$;
rollback;

-- ===================================================================== R4. Apartar y regresar
begin;
do $$
declare
  q jsonb;
  v jsonb;
  c uuid;
  ab uuid[] := array[pg_temp.id('A'), pg_temp.id('B')];
begin
  perform pg_temp.flag(true);
  perform pg_temp.buy('f1', array['A'], 10, 'pi_cd_r4');
  v := pg_temp.open('ana', array['A', 'B'], true);
  c := (v ->> 'checkout_id')::uuid;
  perform pg_temp.expect((v ->> 'amount_cents')::bigint = 123333 and (v ->> 'credits_total_mxn')::numeric = 100
      and (select sum((l ->> 'amount_cents')::bigint) = 123333 from jsonb_array_elements(v -> 'lines') as l)
      and (select credits_total_mxn = 100 and charged_total_mxn = 1233.33 from public.course_checkouts where id = c)
      and (select sum(credits_applied_mxn) = 100 from public.orders where checkout_id = c)
      and (select sum(amount_mxn) = -100 from public.credit_ledger where checkout_id = c and kind = 'reserve'),
    'R4. La compra debía abrir con sus créditos apartados ' || v::text);
  perform pg_temp.expect(pg_temp.avail('ana') = 0
      and (pg_temp.quote('ana', array['C'], true) -> 'credits' ->> 'available_mxn')::numeric = 0,
    'R4. Lo apartado no se puede usar en otra compra');
  -- Sale de la página de pago y regresa al carrito. Sin decir nada se cotiza igual y abre la misma compra
  perform public.attach_cart_session(c, 'cs_test_cdr4', now() + interval '30 minutes');
  perform pg_temp.buy('f3', array['A'], 10, 'pi_cd_r4b');
  q := pg_temp.quote('ana', array['B', 'A']);
  perform pg_temp.expect((q ->> 'amount_cents')::bigint = 123333 and (q -> 'credits' ->> 'available_mxn')::numeric = 200,
    'R4. Al regresar debía salir el mismo total aunque ya tenga más créditos ' || q::text);
  v := public.open_course_checkout(pg_temp.id('ana'), ab, 'card', null, 123333, true);
  perform pg_temp.expect((v ->> 'checkout_id')::uuid = c and (v ->> 'existing')::boolean, 'R4. Debía abrir la misma compra');
  v := public.open_course_checkout(pg_temp.id('ana'), ab, 'card', null, 133333, false);
  perform pg_temp.expect(v ->> 'reason' = 'pending_overlap',
    'R4. Sin créditos es otra compra y la primera sigue en espera');
  -- Vence. Los créditos regresan una sola vez
  perform public.close_cart_for_session(c, 'cs_test_cdr4', 'expired');
  perform public.close_cart_for_session(c, 'cs_test_cdr4', 'expired');
  perform pg_temp.expect(pg_temp.avail('ana') = 200
      and (select sum(amount_mxn) = 0 from public.credit_ledger where checkout_id = c),
    'R4. Al vencer la compra los créditos debían regresar');
  -- Sin página de pago, cambiar de opinión cancela la compra y regresa lo apartado
  perform pg_temp.open('ana', array['A'], true);
  perform pg_temp.expect(pg_temp.avail('ana') = 0, 'R4. Debía apartar los 200');
  v := public.open_course_checkout(pg_temp.id('ana'), array[pg_temp.id('A')], 'card', null, 100000, false);
  perform pg_temp.expect((v ->> 'amount_cents')::bigint = 100000 and pg_temp.avail('ana') = 200,
    'R4. Al quitarlos debían regresar');
  -- La limpieza programada (20270118000001_stale_checkouts.sql) cierra la compra con tarjeta que venció hace más de una
  -- hora y regresa lo apartado, una sola vez
  c := (pg_temp.open('ana', array['A'], true) ->> 'checkout_id')::uuid;
  perform public.attach_cart_session(c, 'cs_test_cdr4c', now() - interval '2 hours');
  perform pg_temp.expect(pg_temp.avail('ana') = 0 and (select credits_total_mxn = 200 from public.course_checkouts where id = c),
    'R4. La compra con créditos debía apartar los 200 antes de la limpieza');
  perform public.close_stale_instant_checkouts();
  perform public.close_stale_instant_checkouts();
  perform pg_temp.expect(pg_temp.avail('ana') = 200 and (select status from public.course_checkouts where id = c) = 'expired'
      and (select sum(amount_mxn) = 0 from public.credit_ledger where checkout_id = c),
    'R4. Al cerrarla la limpieza programada los créditos debían regresar una sola vez');
  -- Una reserva nunca pasa del saldo, aunque la compra la pida
  insert into public.course_checkouts (user_id, method, list_total_mxn, credits_total_mxn, charged_total_mxn)
    values (pg_temp.id('f1'), 'card', 333.33, 100, 233.33) returning id into c;
  insert into public.orders (user_id, product_id, price_id, list_price_mxn, credits_applied_mxn, charged_mxn, method,
      status, provider, checkout_id)
    select pg_temp.id('f1'), pg_temp.id('B'), p.id, 333.33, 100, 233.33, 'card', 'pending', 'stripe', c
    from public.product_prices p where p.product_id = pg_temp.id('B');
  perform pg_temp.expect(pg_temp.state(format('select public.credit_reserve_for_checkout(%L)', c)) = '22023',
    'R4. Sin saldo no se aparta nada');
end $$;
rollback;

-- ===================================================================== R5. Pagar, devolver y contracargo
begin;
do $$
declare
  c uuid;
  a uuid;
  b uuid;
begin
  perform pg_temp.flag(true);
  perform pg_temp.buy('f1', array['A'], 10, 'pi_cd_r5');
  c := (pg_temp.open('ana', array['A', 'B'], true) ->> 'checkout_id')::uuid;
  a := pg_temp.child(c, 'A');
  b := pg_temp.child(c, 'B');
  perform pg_temp.expect(pg_temp.pay(c, 'pi_cd_r5p') = 'paid', 'R5. Debía pagarse');
  perform pg_temp.expect(pg_temp.pay(c, 'pi_cd_r5p') = 'already_paid', 'R5. El aviso repetido no paga otra vez');
  perform pg_temp.expect((select count(*) = 2 from public.credit_ledger where checkout_id = c and kind = 'redeem')
      and not exists (select 1 from public.credit_ledger where checkout_id = c and kind = 'release')
      and pg_temp.avail('ana') = 0
      and (select count(*) = 2 from public.access_grants where order_id in (a, b) and revoked_at is null)
      and (select sum(amount_mxn) = 1233.33 from public.payments where order_id in (a, b)),
    'R5. Pagada la compra los créditos quedan usados, hay acceso y el cobro es solo el dinero');
  -- La devolución de un curso regresa los créditos de ese curso, una vez
  perform public.reverse_course_order(a, 'refund', 'evt_cd_r5', '{}'::jsonb, 'pi_cd_r5p');
  perform public.reverse_course_order(a, 'refund', 'evt_cd_r5b', '{}'::jsonb, 'pi_cd_r5p');
  perform pg_temp.expect(pg_temp.avail('ana') = 75.01, 'R5. Debían regresar los créditos del curso devuelto');
  -- Un contracargo no los regresa
  perform public.reverse_course_order(b, 'chargeback', 'evt_cd_r5c', '{}'::jsonb, 'pi_cd_r5p');
  perform pg_temp.expect(pg_temp.avail('ana') = 75.01, 'R5. Con un contracargo no regresan');
end $$;
rollback;

-- ===================================================================== R6. La compra del amigo se revierte
begin;
do $$
declare
  c uuid;
  o uuid;
begin
  perform pg_temp.flag(true);
  -- Dentro de los 7 días. Nunca llegaron a estar disponibles
  c := pg_temp.buy('f1', array['B'], 2, 'pi_cd_r6a');
  perform pg_temp.expect(pg_temp.avail('ana') = 0
      and (select l.state = 'pending' and l.remaining = 33.33 from public.credit_lots(pg_temp.id('ana')) l),
    'R6. Antes de 7 días están por llegar');
  perform public.reverse_course_order(pg_temp.child(c, 'B'), 'refund', 'evt_cd_r6a', '{}'::jsonb, 'pi_cd_r6a');
  perform pg_temp.expect((select l.remaining = 0 from public.credit_lots(pg_temp.id('ana')) l),
    'R6. La devolución debía anularlos');
  -- Con una disputa abierta no se pueden usar, y ganada regresan
  c := pg_temp.buy('f3', array['A'], 10, 'pi_cd_r6b');
  o := pg_temp.child(c, 'A');
  perform public.record_course_dispute(o, 'dp_cd', 'opened', 'pi_cd_r6b', '{"status": "needs_response"}');
  perform pg_temp.expect(pg_temp.avail('ana') = 0, 'R6. Con la disputa abierta no se usan');
  perform public.record_course_dispute(o, 'dp_cd', 'won', 'pi_cd_r6b', '{"status": "won"}');
  perform pg_temp.expect(pg_temp.avail('ana') = 100, 'R6. Ganada la disputa vuelven a estar disponibles');
  -- Ya gastados y luego un contracargo. Queda una deuda que se descuenta de los siguientes
  perform pg_temp.expect(pg_temp.pay((pg_temp.open('ana', array['A'], true) ->> 'checkout_id')::uuid, 'pi_cd_r6c') = 'paid',
    'R6. Debía pagarse con créditos');
  perform public.reverse_course_order(o, 'chargeback', 'evt_cd_r6b', '{}'::jsonb, 'pi_cd_r6b');
  perform pg_temp.expect(pg_temp.avail('ana') = 0, 'R6. El saldo nunca se muestra en negativo');
  perform pg_temp.buy('f4', array['A', 'B'], 10, 'pi_cd_r6d');
  perform pg_temp.expect(pg_temp.avail('ana') = 33.33, 'R6. La deuda debía descontarse de lo siguiente');
  perform pg_temp.expect((pg_temp.open('ana', array['B'], true) ->> 'credits_total_mxn')::numeric = 33.33,
    'R6. Con deuda solo se usa lo que queda');
  perform pg_temp.expect(pg_temp.avail('ana') = 0, 'R6. Debía quedar en cero');
end $$;
rollback;

-- ===================================================================== R7. Vencimiento
begin;
do $$
declare
  c uuid;
  v_old bigint;
begin
  perform pg_temp.flag(true);
  perform pg_temp.buy('f1', array['B'], 400, 'pi_cd_r7a');
  perform pg_temp.expect(pg_temp.avail('ana') = 0
      and (select l.state = 'expired' from public.credit_lots(pg_temp.id('ana')) l), 'R7. A los 12 meses vencen');
  perform pg_temp.buy('f3', array['A'], 10, 'pi_cd_r7b');
  c := pg_temp.buy('f4', array['A'], 300, 'pi_cd_r7c');
  select id into v_old from public.credit_ledger where kind = 'earn' and order_id = pg_temp.child(c, 'A');
  c := (pg_temp.open('ana', array['A'], true) ->> 'checkout_id')::uuid;
  perform pg_temp.expect((select sum(amount_mxn) = -200 from public.credit_ledger where checkout_id = c),
    'R7. Debía apartar los dos lotes vigentes');
  perform public.course_cart_close(c, 'canceled');
  c := (pg_temp.open('ana', array['B'], true) ->> 'checkout_id')::uuid;
  perform pg_temp.expect((select amount_mxn = -100 from public.credit_ledger
        where checkout_id = c and lot_id = v_old and kind = 'reserve')
      and (select sum(amount_mxn) = -166.66 from public.credit_ledger where checkout_id = c),
    'R7. Primero se gasta lo que vence antes');
end $$;
rollback;

-- ===================================================================== R8. Lo que ve cada quien
begin;
do $$
declare
  m jsonb;
  c uuid;
  r record;
begin
  perform pg_temp.flag(true);
  perform pg_temp.buy('f1', array['A'], 10, 'pi_cd_r8a');
  perform pg_temp.buy('f3', array['B'], 1, 'pi_cd_r8b');
  c := (pg_temp.open('ana', array['C'], true) ->> 'checkout_id')::uuid;
  perform pg_temp.as_user('ana');
  m := public.my_credits();
  perform pg_temp.expect((m ->> 'enabled')::boolean and (m ->> 'total')::int = 3
      and (m -> 'summary' ->> 'available_mxn')::numeric = 80 and (m -> 'summary' ->> 'pending_mxn')::numeric = 33.33
      and (m -> 'summary' ->> 'next_expiry_mxn')::numeric = 80 and m -> 'summary' ->> 'next_expiry_on' is not null
      and (m -> 'rules' ->> 'percent')::numeric = 10 and (m -> 'rules' ->> 'max_share_percent')::numeric = 50
      and exists (select 1 from jsonb_array_elements(m -> 'rows') x where x ->> 'kind' = 'use'
        and x ->> 'status' = 'reserved' and (x ->> 'amount_mxn')::numeric = -20),
    'R8. Mis créditos debía traer saldo, por llegar y movimientos ' || m::text);
  perform pg_temp.expect(position('cd-f1' in m::text) = 0 and position(pg_temp.id('f1')::text in m::text) = 0
      and not exists (select 1 from jsonb_array_elements(m -> 'rows') x, jsonb_object_keys(x) k
        where k not in ('kind', 'amount_mxn', 'status', 'created_on', 'available_on', 'expires_on')),
    'R8. No debía salir nada de quien compró');
  perform pg_temp.expect((public.my_credits(1, 0) ->> 'total')::int = 3
      and jsonb_array_length(public.my_credits(1, 0) -> 'rows') = 1, 'R8. La lista debía ir por páginas');
  perform pg_temp.expect(pg_temp.state('select * from public.admin_list_credit_balances()') = '42501',
    'R8. Un alumno no ve los saldos de los demás');
  perform pg_temp.owner();
  perform pg_temp.expect(pg_temp.pay(c, 'pi_cd_r8c') = 'paid', 'R8. Debía pagarse');
  perform pg_temp.as_user('ana');
  perform pg_temp.expect(exists (select 1 from jsonb_array_elements(public.my_credits() -> 'rows') x
    where x ->> 'status' = 'used'), 'R8. Pagada debía decir usado');
  perform pg_temp.expect((select (s.items -> 0 ->> 'credits_mxn')::numeric = 20 from public.my_checkout_status(c) s),
    'R8. El resultado de la compra debía traer los créditos');
  perform pg_temp.as_user('f1');
  perform pg_temp.expect((public.my_credits() ->> 'total')::int = 0, 'R8. Quien no ha invitado no tiene nada');
  perform pg_temp.as_user('adm');
  select b.* into r from public.admin_list_credit_balances() b where b.user_id = pg_temp.id('ana');
  perform pg_temp.expect(r.alias = 'CD Ana' and r.earned_mxn = 133.33 and r.available_mxn = 80 and r.pending_mxn = 33.33
      and r.reserved_mxn = 0 and r.used_mxn = 20 and r.expired_mxn = 0 and r.net_mxn = 80,
    'R8. El admin debía ver el saldo ' || r::text);
end $$;
rollback;

-- ===================================================================== R9. Una falla no detiene el cobro
begin;
alter table public.credit_ledger
  add constraint cd_falla check (user_id <> 'cd000000-0000-0000-0000-0000000000c1') not valid;
do $$
declare
  c uuid;
  o uuid;
begin
  c := pg_temp.buy('f1', array['A'], 0, 'pi_cd_r9');
  o := pg_temp.child(c, 'A');
  perform pg_temp.expect(exists (select 1 from public.access_grants where order_id = o and revoked_at is null)
      and not exists (select 1 from public.credit_ledger where order_id = o)
      and exists (select 1 from public.admin_alerts where kind = 'commission_failed' and detail ->> 'step' = 'credits'
        and detail ->> 'order_id' = o::text),
    'R9. El pago debía dar acceso y dejar un aviso');
  perform set_config('cd.o', o::text, true);
end $$;
alter table public.credit_ledger drop constraint cd_falla;
do $$
declare
  o uuid := current_setting('cd.o')::uuid;
begin
  perform pg_temp.as_user('adm');
  perform pg_temp.expect((public.admin_retry_commission(o) ->> 'rows_added')::int = 1,
    'R9. Repetir debía dar los créditos que faltaban');
  perform pg_temp.expect((public.admin_retry_commission(o) ->> 'rows_added')::int = 0,
    'R9. Repetir otra vez no agrega nada');
end $$;
rollback;

-- ===================================================================== R10. El libro y los permisos
begin;
do $$
declare
  t text;
  k text;
begin
  perform pg_temp.buy('f1', array['A'], 10, 'pi_cd_r10');
  foreach t in array array['update public.credit_ledger set amount_mxn = 5', 'delete from public.credit_ledger',
    'truncate public.credit_ledger cascade'] loop
    perform pg_temp.expect(pg_temp.state(t) = '42501', 'R10. Ni el dueño cambia el libro con ' || t);
  end loop;
  foreach k in array array['anon', 'authenticated', 'service_role'] loop
    perform pg_temp.expect(not has_table_privilege(k, 'public.credit_ledger', 'select,insert,update,delete,truncate'),
      'R10. ' || k || ' no debía tocar el libro');
  end loop;
  perform pg_temp.expect((select count(*) = 2 from pg_proc where pronamespace = 'public'::regnamespace
      and proname in ('open_course_checkout', 'quote_course_cart')),
    'R10. No debían quedar dos versiones de la cotización ni de la compra');
  perform pg_temp.as_user('ana');
  perform pg_temp.expect(pg_temp.state('select * from public.credit_ledger') = '42501'
      and pg_temp.state(format('select public.credit_available(%L)', pg_temp.id('f1'))) = '42501'
      and pg_temp.state(format('select public.open_course_checkout(%L, array[%L::uuid], %L, null, 100, true)',
        pg_temp.id('ana'), pg_temp.id('A'), 'card')) = '42501',
    'R10. El alumno solo tiene su cotización y Mis créditos');
end $$;
rollback;

select 'Créditos por invitar, bien' as resultado;
