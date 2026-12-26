-- Pruebas de las ventas del tablero del admin (migración 20270111000001_sales_insights.sql). Corre sobre la misma base
-- que las demás, con usuarios y catálogo propios (prefijo b7) y dentro de una sola transacción que se deshace al final.
-- Los montos son datos de prueba de esta transacción, no precios reales. Las pruebas de antes dejan ventas, así que la
-- gráfica se compara contra la foto de antes de las ventas de aquí. Prueba
--   V1  permisos por rol y rangos que no existen
--   V2  la forma de cada rango, sin huecos, en la hora de la plataforma y con su rango anterior
--   V3  ingresos y alumnos. Órdenes sueltas, carrito, planes, devolución, contracargo y disputa abierta
--   V4  ventas por instructor, con el carrito repartido, lo que llegó por un promotor, lo devuelto y el balance
--   V5  una compra por su id, con la misma forma que la lista
--   V6  la regalía de la plataforma. Sin términos, término por fecha, devolución, comisión, cursos sin instructor, base
--       negativa, centavo que sobra, rechazos y que solo se agregue. Las partes y sus porcentajes son inventados
\set ON_ERROR_STOP on

create or replace function pg_temp.id(k text) returns uuid language plpgsql immutable as $$
declare
  v text := '{
    "adm": "b7000000-0000-0000-0000-0000000000a1", "in1": "b7000000-0000-0000-0000-0000000000b1",
    "in2": "b7000000-0000-0000-0000-0000000000b2", "pro": "b7000000-0000-0000-0000-0000000000b3",
    "u1": "b7000000-0000-0000-0000-0000000000c1", "u2": "b7000000-0000-0000-0000-0000000000c2",
    "u3": "b7000000-0000-0000-0000-0000000000c3", "u4": "b7000000-0000-0000-0000-0000000000c4",
    "S1": "b7100000-0000-0000-0000-000000000001", "S2": "b7100000-0000-0000-0000-000000000002",
    "S3": "b7100000-0000-0000-0000-000000000003",
    "B1": "b7200000-0000-0000-0000-000000000001", "B2": "b7200000-0000-0000-0000-000000000002",
    "L1": "b7300000-0000-0000-0000-000000000001",
    "PL1": "b7400000-0000-0000-0000-000000000001", "PB2": "b7400000-0000-0000-0000-000000000002",
    "PS3": "b7400000-0000-0000-0000-000000000003", "S4": "b7100000-0000-0000-0000-000000000004",
    "PS4": "b7400000-0000-0000-0000-000000000004"
  }';
begin
  if v::jsonb ->> k is null then raise exception 'Llave de prueba desconocida %', k; end if;
  return (v::jsonb ->> k)::uuid;
end $$;

create or replace function pg_temp.as_user(k text, aal text default 'aal2') returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', pg_temp.id(k)::text, 'role', 'authenticated', 'aal', aal)::text, true);
  execute 'set local role authenticated';
end $$;

create or replace function pg_temp.as_no_session() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '{"role":"authenticated"}', true);
  execute 'set local role authenticated';
end $$;

create or replace function pg_temp.as_anon() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  execute 'set local role anon';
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

-- Una orden suelta pagada. Devuelve la orden
create or replace function pg_temp.pay(u text, p text, cents bigint, paid_ts timestamptz, tag text) returns uuid
language plpgsql as $$
declare
  o uuid;
  r jsonb;
begin
  o := (public.open_course_order(pg_temp.id(u), pg_temp.id(p), 'card') ->> 'order_id')::uuid;
  r := public.settle_course_order(o, paid_ts, 'pi_b7_' || tag, cents, 'mxn', 'evt_b7_' || tag,
    jsonb_build_object('id', 'evt_b7_' || tag));
  if r ->> 'status' <> 'paid' then raise exception 'La orden % no quedó pagada, %', tag, r; end if;
  return o;
end $$;

-- La gráfica de un rango, como la pide el admin
create or replace function pg_temp.series(r text) returns jsonb language plpgsql as $$
declare
  v jsonb;
begin
  perform pg_temp.as_user('adm');
  v := public.admin_sales_series(r);
  execute 'reset role';
  return v;
end $$;

-- El periodo de la gráfica donde cae una fecha
create or replace function pg_temp.point(s jsonb, at timestamptz) returns jsonb language sql as $$
  select p from jsonb_array_elements(s -> 'points') p where (p ->> 'start')::timestamptz <= at
  order by (p ->> 'start')::timestamptz desc limit 1
$$;

-- El renglón de un instructor. La llave none es el de los cursos sin instructor
create or replace function pg_temp.seller(r text, k text) returns jsonb language plpgsql as $$
declare
  v jsonb;
begin
  perform pg_temp.as_user('adm');
  select to_jsonb(x) into v from public.admin_sales_by_instructor(r) x
    where x.instructor_id is not distinct from case when k = 'none' then null else pg_temp.id(k) end;
  execute 'reset role';
  return v;
end $$;

-- El reparto de la regalía como texto, Parte A 1.00, Parte B 2.00
create or replace function pg_temp.split(r text) returns text language plpgsql as $$
declare
  v text;
begin
  perform pg_temp.as_user('adm');
  select string_agg(x.label || ' ' || x.amount_mxn, ', ' order by x.n) into v
    from public.admin_royalty_split(r) with ordinality x(label, amount_mxn, n);
  execute 'reset role';
  return coalesce(v, 'nada');
end $$;

-- Lo mismo que le toca a las partes tiene que ser lo que suma la tabla
create or replace function pg_temp.squares(r text) returns boolean language plpgsql as $$
declare
  v boolean;
begin
  perform pg_temp.as_user('adm');
  select (select coalesce(sum(x.amount_mxn), 0) from public.admin_royalty_split(r) x)
    = (select coalesce(sum(y.royalty_mxn), 0) from public.admin_sales_by_instructor(r) y) into v;
  execute 'reset role';
  return v;
end $$;

-- Guarda las partes como el admin. true, false o el código del error
create or replace function pg_temp.save_royalty(shares jsonb) returns text language plpgsql as $$
declare
  v text;
begin
  perform pg_temp.as_user('adm');
  begin
    v := public.admin_set_royalty(shares)::text;
  exception when others then
    v := sqlstate;
  end;
  execute 'reset role';
  return v;
end $$;

-- La regalía y el balance de un renglón, como texto
create or replace function pg_temp.owed(r text, k text) returns text language sql as $$
  select (s ->> 'royalty_mxn') || ' ' || (s ->> 'balance_mxn') from (select pg_temp.seller(r, k) as s) x
$$;

begin;

-- ===================================================================== Preparación, como dueño de la base
-- Las compras de las pruebas de antes pasan a una fecha que todavía no llega, para que el reparto de la regalía se pueda
-- comparar al centavo. El guardia de las órdenes no deja mover esa fecha, así que se aparta solo en este renglón. La
-- transacción se deshace al final
set local session_replication_role = replica;
update public.orders set paid_at = now() + interval '1 year' where paid_at is not null;
set local session_replication_role = origin;
-- Los números de aquí son los de antes de quitar el IVA. Con la tasa en 0 (20270206000001_royalty_taxes.sql) tienen que
-- salir idénticos. La cuenta con IVA la revisa royalty_taxes_test.sql
set local session_replication_role = replica;
delete from public.platform_tax_terms;
set local session_replication_role = origin;
insert into public.platform_tax_terms (effective_from, iva_pct, isr_withholding_pct, iva_withholding_pct)
  values ('-infinity', 0, 0, 0);
insert into auth.users (id, email, raw_user_meta_data) values
  (pg_temp.id('adm'), 'b7-admin@x.mx', '{"alias":"B7 Admin"}'),
  (pg_temp.id('in1'), 'b7-instructor1@x.mx', '{"alias":"B7 Instructor 1"}'),
  (pg_temp.id('in2'), 'b7-instructor2@x.mx', '{"alias":"B7 Instructor 2"}'),
  (pg_temp.id('pro'), 'b7-promotor@x.mx', '{"alias":"B7 Promotor"}'),
  (pg_temp.id('u1'), 'b7-alumno1@x.mx', '{"alias":"B7 Alumno 1"}'),
  (pg_temp.id('u2'), 'b7-alumno2@x.mx', '{"alias":"B7 Alumno 2"}'),
  (pg_temp.id('u3'), 'b7-alumno3@x.mx', '{"alias":"B7 Alumno 3"}'),
  (pg_temp.id('u4'), 'b7-alumno4@x.mx', '{"alias":"B7 Alumno 4"}');
update public.user_roles set role = 'admin' where user_id = pg_temp.id('adm');
update public.user_roles set role = 'instructor' where user_id in (pg_temp.id('in1'), pg_temp.id('in2'));
insert into public.instructor_profiles (user_id, slug, display_name) values
  (pg_temp.id('in1'), 'b7-nombre-publico', 'B7 Nombre público');

insert into public.subjects (id, slug, title, instructor_id, status, position) values
  (pg_temp.id('S1'), 'b7-materia-1', 'B7 Materia Uno', pg_temp.id('in1'), 'published', 1),
  (pg_temp.id('S2'), 'b7-materia-2', 'B7 Materia Dos', pg_temp.id('in2'), 'published', 2),
  (pg_temp.id('S3'), 'b7-materia-3', 'B7 Materia Tres', null, 'published', 3),
  (pg_temp.id('S4'), 'b7-materia-4', 'B7 Materia Cuatro', pg_temp.id('in1'), 'published', 4);
insert into public.blocks (id, subject_id, slug, title, status, position) values
  (pg_temp.id('B1'), pg_temp.id('S1'), 'b7-bloque-1', 'B7 Bloque Uno', 'published', 1),
  (pg_temp.id('B2'), pg_temp.id('S2'), 'b7-bloque-2', 'B7 Bloque Dos', 'published', 1);
insert into public.lessons (id, block_id, title, status, position) values
  (pg_temp.id('L1'), pg_temp.id('B1'), 'B7 Clase Uno', 'published', 1);
insert into public.products (id, kind, lesson_id, block_id, subject_id, plan, access_months, visible) values
  (pg_temp.id('PL1'), 'lesson', pg_temp.id('L1'), null, null, null, 12, true),
  (pg_temp.id('PB2'), 'block', null, pg_temp.id('B2'), null, null, 12, true),
  (pg_temp.id('PS3'), 'subject', null, null, pg_temp.id('S3'), null, 12, true),
  (pg_temp.id('PS4'), 'subject', null, null, pg_temp.id('S4'), null, 12, true);
insert into public.product_prices (product_id, amount_mxn, billing) values
  (pg_temp.id('PL1'), 100.00, 'one_time'), (pg_temp.id('PB2'), 300.00, 'one_time'),
  (pg_temp.id('PS3'), 50.00, 'one_time'), (pg_temp.id('PS4'), 33.33, 'one_time');
insert into public.promoters (user_id, direct_pct, second_pct) values (pg_temp.id('pro'), 20, 10);
insert into public.user_attribution (user_id, source, inviter_id, root_promoter_id) values
  (pg_temp.id('u1'), 'link', pg_temp.id('pro'), pg_temp.id('pro'));

-- ===================================================================== V1. Permisos y rangos
do $$
declare
  f text;
  c text;
  k text;
begin
  foreach f in array array['admin_sales_series(text)', 'admin_sales_by_instructor(text)', 'admin_order(uuid)',
    'admin_royalty()', 'admin_set_royalty(jsonb)', 'admin_royalty_split(text)'] loop
    if has_function_privilege('anon', 'public.' || f, 'execute')
       or has_function_privilege('service_role', 'public.' || f, 'execute')
       or not has_function_privilege('authenticated', 'public.' || f, 'execute') then
      raise exception 'FALLA V1. Permisos de % distintos a los esperados', f;
    end if;
  end loop;
  foreach f in array array['sales_window(text)', 'sales_rows(timestamptz, timestamptz)', 'sales_stamp(timestamptz, text)',
    'sales_course_rows(timestamptz, timestamptz)', 'sales_royalty_rows(timestamptz, timestamptz)',
    'platform_royalty_append_only()'] loop
    if has_function_privilege('anon', 'public.' || f, 'execute')
       or has_function_privilege('authenticated', 'public.' || f, 'execute')
       or has_function_privilege('service_role', 'public.' || f, 'execute') then
      raise exception 'FALLA V1. La API puede ejecutar la ayuda interna %', f;
    end if;
  end loop;
  foreach c in array array[$q$select public.admin_sales_series('1M')$q$,
    $q$select * from public.admin_sales_by_instructor('1M')$q$,
    format($q$select * from public.admin_order(%L)$q$, gen_random_uuid()), 'select public.admin_royalty()',
    $q$select public.admin_set_royalty('[{"label":"Parte A","pct":6}]')$q$,
    $q$select * from public.admin_royalty_split('1M')$q$] loop
    foreach k in array array['u1', 'in1', 'pro'] loop
      perform pg_temp.as_user(k);
      perform pg_temp.expect(pg_temp.state(c) = '42501', 'V1. ' || k || ' debía recibir 42501 en ' || c);
      reset role;
    end loop;
    perform pg_temp.as_no_session();
    perform pg_temp.expect(pg_temp.state(c) = '28000', 'V1. Sin sesión debía recibir 28000 en ' || c);
    reset role;
    perform pg_temp.as_anon();
    perform pg_temp.expect(pg_temp.state(c) = '42501', 'V1. anon debía recibir 42501 en ' || c);
    reset role;
  end loop;
  perform pg_temp.as_user('adm');
  perform pg_temp.expect(pg_temp.state($q$select public.admin_sales_series('2M')$q$) = '22023'
    and pg_temp.state('select public.admin_sales_series(null)') = '22023'
    and pg_temp.state($q$select * from public.admin_sales_by_instructor('1d')$q$) = '22023'
    and pg_temp.state($q$select * from public.admin_royalty_split('2M')$q$) = '22023',
    'V1. Un rango que no existe debía rechazarse');
  reset role;
end $$;

-- ===================================================================== V2. La forma de cada rango
-- La foto de antes de las ventas de esta prueba
create temp table before_sales as
  select x.r, pg_temp.series(x.r) as s from unnest(array['1D', '5D', '1M', '6M', 'YTD', '1A', '5A', 'MAX']) as x(r);

-- Cuánto cambió un número de la gráfica desde la foto de antes
create or replace function pg_temp.grew(r text, what text) returns numeric language sql as $$
  select coalesce((pg_temp.series(r) ->> what)::numeric, 0) - coalesce((b.s ->> what)::numeric, 0)
  from before_sales b where b.r = grew.r
$$;

do $$
declare
  b record;
  v_tz constant text := 'America/Mexico_City';
  v_day timestamp := date_trunc('day', now() at time zone 'America/Mexico_City');
  n integer;
  v_first timestamp;
  v_last timestamp;
begin
  for b in select * from before_sales loop
    n := jsonb_array_length(b.s -> 'points');
    v_first := (b.s -> 'points' -> 0 ->> 'start')::timestamptz at time zone v_tz;
    v_last := (b.s -> 'points' -> (n - 1) ->> 'start')::timestamptz at time zone v_tz;
    perform pg_temp.expect((select array_agg(k order by k) = array['bucket', 'points', 'previous_mxn', 'total_mxn']
      from jsonb_object_keys(b.s) k), 'V2. La respuesta de ' || b.r || ' no trae lo del contrato');
    perform pg_temp.expect((select bool_and(p ->> 'start' ~ '^\d{4}-\d\d-\d\dT\d\d:00:00-0[56]:00$'
      and jsonb_typeof(p -> 'income_mxn') = 'number' and jsonb_typeof(p -> 'students') = 'number')
      from jsonb_array_elements(b.s -> 'points') p), 'V2. Un punto de ' || b.r || ' no tiene la forma esperada');
    perform pg_temp.expect((b.s ->> 'total_mxn')::numeric =
      (select sum((p ->> 'income_mxn')::numeric) from jsonb_array_elements(b.s -> 'points') p),
      'V2. El total de ' || b.r || ' no es la suma de sus puntos');
    -- Sin huecos, cada punto empieza donde acaba el anterior
    perform pg_temp.expect(not exists (
      select 1 from (select (p ->> 'start')::timestamptz at time zone v_tz as at,
          lag((p ->> 'start')::timestamptz at time zone v_tz) over (order by p ->> 'start') as prev
        from jsonb_array_elements(b.s -> 'points') p) x
      where x.prev is not null and x.prev + ('1 ' || (b.s ->> 'bucket'))::interval <> x.at),
      'V2. La gráfica de ' || b.r || ' tiene huecos');
    perform pg_temp.expect((b.s -> 'previous_mxn' = 'null'::jsonb) = (b.r = 'MAX'),
      'V2. Solo MAX va sin rango anterior, y falló ' || b.r);
    case b.r
      when '1D' then perform pg_temp.expect(b.s ->> 'bucket' = 'hour' and n = 24
        and v_last = date_trunc('hour', now() at time zone v_tz), 'V2. 1D');
      when '5D' then perform pg_temp.expect(b.s ->> 'bucket' = 'day' and n = 5 and v_last = v_day, 'V2. 5D');
      when '1M' then perform pg_temp.expect(b.s ->> 'bucket' = 'day' and v_first = v_day - interval '1 month'
        and v_last = v_day, 'V2. 1M');
      when '6M' then perform pg_temp.expect(b.s ->> 'bucket' = 'month' and n = 6
        and v_last = date_trunc('month', v_day), 'V2. 6M');
      when 'YTD' then perform pg_temp.expect(b.s ->> 'bucket' = 'month' and v_first = date_trunc('year', v_day)
        and n = extract(month from v_day), 'V2. YTD');
      when '1A' then perform pg_temp.expect(b.s ->> 'bucket' = 'month' and n = 12, 'V2. 1A');
      when '5A' then perform pg_temp.expect(b.s ->> 'bucket' = 'month' and n = 60, 'V2. 5A');
      else perform pg_temp.expect(b.s ->> 'bucket' = 'month' and n >= 6, 'V2. MAX');
    end case;
  end loop;
end $$;

-- ===================================================================== V3. Ingresos y alumnos
create temp table t (k text primary key, o uuid);
insert into t select 'l1', pg_temp.pay('u1', 'PL1', 10000, now() - interval '1 second', 'l1');
insert into t select 's3', pg_temp.pay('u1', 'PS3', 5000, now() - interval '1 second', 's3');

-- Dos compras de la misma cuenta son un alumno y dos cobros
select pg_temp.expect(pg_temp.grew(x.r, 'total_mxn') = 150, 'V3. El total de ' || x.r || ' debía subir 150')
  from (values ('1D'), ('5D'), ('1M'), ('6M'), ('1A'), ('5A'), ('MAX')) as x(r);
select pg_temp.expect(
  (pg_temp.point(pg_temp.series('1D'), now() - interval '1 second') ->> 'students')::integer
    - (pg_temp.point(b.s, now() - interval '1 second') ->> 'students')::integer = 1
  and (pg_temp.point(pg_temp.series('1D'), now() - interval '1 second') ->> 'income_mxn')::numeric
    - (pg_temp.point(b.s, now() - interval '1 second') ->> 'income_mxn')::numeric = 150,
  'V3. Dos compras de una cuenta en la misma hora debían ser un alumno y 150 pesos')
  from before_sales b where b.r = '1D';

-- Un carrito de dos cursos, cada uno con su cobro
do $$
declare
  c jsonb;
  r jsonb;
begin
  c := public.open_course_checkout(pg_temp.id('u2'), array[pg_temp.id('PL1'), pg_temp.id('PB2')], 'card', null, 40000);
  r := public.settle_course_checkout((c ->> 'checkout_id')::uuid, now() - interval '1 second', 'pi_b7_cart', 40000,
    'mxn', 'evt_b7_cart', '{"id":"evt_b7_cart"}');
  if r ->> 'status' is distinct from 'paid' then raise exception 'El carrito no quedó pagado, %', r; end if;
  insert into t select 'cart_' || case when o.product_id = pg_temp.id('PL1') then 'l1' else 'b2' end, o.id
    from public.orders o where o.checkout_id = (c ->> 'checkout_id')::uuid;
end $$;
select pg_temp.expect(pg_temp.grew('5D', 'total_mxn') = 550, 'V3. El carrito debía sumar sus dos cobros');

-- Un plan pagado en pesos cuenta. En otra moneda o en cero no
insert into public.course_subscriptions (user_id, product_id, plan, stripe_subscription_id, status)
  select pg_temp.id('u3'), p.id, p.plan, 'sub_b7prueba', 'active' from public.products p where p.kind = 'plan' limit 1;
insert into public.course_subscription_invoices (invoice_id, stripe_subscription_id, amount_cents, currency, period_end, paid_at)
  values ('in_b7uno', 'sub_b7prueba', 20000, 'mxn', now() + interval '1 month', now() - interval '1 second'),
    ('in_b7usd', 'sub_b7prueba', 99900, 'usd', now() + interval '1 month', now() - interval '1 second'),
    ('in_b7cero', 'sub_b7huerfana', 0, 'mxn', now() + interval '1 month', now() - interval '1 second'),
    ('in_b7dos', 'sub_b7prueba', 7000, 'mxn', now() + interval '1 month', now() - interval '1 second');
select pg_temp.expect(pg_temp.grew('5D', 'total_mxn') = 820, 'V3. Los planes en pesos debían sumar 270');
select pg_temp.expect(
  (pg_temp.point(pg_temp.series('5A'), now() - interval '1 second') ->> 'students')::integer
    - (pg_temp.point(b.s, now() - interval '1 second') ->> 'students')::integer = 3,
  'V3. Debían ser tres alumnos, sin contar la factura en cero') from before_sales b where b.r = '5A';

-- La devolución de un plan y la de una orden restan en la fecha del pago. El alumno sigue contando
insert into public.course_subscription_incidents (invoice_id, stripe_subscription_id, kind)
  values ('in_b7dos', 'sub_b7prueba', 'refund');
select public.reverse_course_order((select o from t where k = 'cart_b2'), 'refund', 'evt_b7_refund', '{"id":"evt_b7_refund"}');
select pg_temp.expect(pg_temp.grew('5D', 'total_mxn') = 450, 'V3. Lo devuelto debía restarse');
select pg_temp.expect(
  (pg_temp.point(pg_temp.series('5A'), now() - interval '1 second') ->> 'students')::integer
    - (pg_temp.point(b.s, now() - interval '1 second') ->> 'students')::integer = 3,
  'V3. Una devolución no borra al alumno que compró') from before_sales b where b.r = '5A';

-- Una disputa abierta todavía cuenta. Perdida ya no
select public.record_course_dispute((select o from t where k = 's3'), 'dp_b7_1', 'opened', 'pi_b7_s3', '{"status":"needs_response"}');
select pg_temp.expect((select status = 'disputed' from public.orders where id = (select o from t where k = 's3'))
  and pg_temp.grew('5D', 'total_mxn') = 450, 'V3. Una disputa abierta no es una pérdida');
select public.reverse_course_order((select o from t where k = 's3'), 'chargeback', 'evt_b7_lost', '{"id":"evt_b7_lost"}');
select pg_temp.expect(pg_temp.grew('5D', 'total_mxn') = 400, 'V3. Un contracargo perdido debía restarse');

-- El rango anterior. Una venta de hace siete días cae en los cinco días de antes, y una orden sin pagar en ninguno
insert into t select 'old', pg_temp.pay('u4', 'PB2', 30000, now() - interval '7 days', 'old');
select pg_temp.expect(public.open_course_order(pg_temp.id('u3'), pg_temp.id('PL1'), 'card') ->> 'order_id' is not null,
  'V3. La orden sin pagar debía abrirse');
select pg_temp.expect(pg_temp.grew('5D', 'total_mxn') = 400 and pg_temp.grew('5D', 'previous_mxn') = 300
  and pg_temp.grew('1D', 'previous_mxn') = 0, 'V3. La venta de hace siete días debía caer en el rango anterior de 5D');
-- Con una venta de hace siete años MAX se agrupa por año y empieza ese año
savepoint history;
insert into t select 'older', pg_temp.pay('u4', 'PS3', 5000, now() - interval '7 years', 'older');
select pg_temp.expect(s ->> 'bucket' = 'year' and jsonb_array_length(s -> 'points') between 8 and 9
  and (s -> 'points' -> 0 ->> 'income_mxn')::numeric = 50,
  'V3. Con siete años de historia MAX debía ir por año') from (select pg_temp.series('MAX') as s) x;
rollback to savepoint history;

-- ===================================================================== V4. Por instructor
-- Instructor 1. Dos clases de 100, una por el promotor con su comisión de 20
select pg_temp.expect(s ->> 'name' = 'B7 Nombre público' and (s ->> 'students')::integer = 2
  and (s ->> 'promoter_pct')::numeric = 50 and (s ->> 'refund_pct')::numeric = 0 and (s ->> 'balance_mxn')::numeric = 180,
  'V4. El instructor 1 no quedó como se esperaba, ' || s::text) from (select pg_temp.seller('5D', 'in1') as s) x;
-- Instructor 2. El bloque del carrito devuelto y el de hace siete días, que solo entra en el mes
select pg_temp.expect(s ->> 'name' = 'B7 Instructor 2' and (s ->> 'students')::integer = 1
  and (s ->> 'refund_pct')::numeric = 100 and (s ->> 'balance_mxn')::numeric = 0,
  'V4. El instructor 2 en cinco días no quedó como se esperaba, ' || s::text) from (select pg_temp.seller('5D', 'in2') as s) x;
select pg_temp.expect((s ->> 'students')::integer = 2 and (s ->> 'promoter_pct')::numeric = 0
  and (s ->> 'refund_pct')::numeric = 50 and (s ->> 'balance_mxn')::numeric = 300,
  'V4. El instructor 2 en el mes no quedó como se esperaba, ' || s::text) from (select pg_temp.seller('1M', 'in2') as s) x;
-- Los cursos sin instructor van en su propio renglón. El contracargo también reversó la comisión, así que no resta
select pg_temp.expect(s is not null and s ->> 'name' is null, 'V4. Faltó el renglón de los cursos sin instructor')
  from (select pg_temp.seller('5D', 'none') as s) x;
-- Los planes no entran en ningún renglón. Desde 20270210000001_instructor_payouts.sql cada venta se queda con el instructor
-- que tenía el curso cuando se cobró, aunque el curso cambie de instructor después
update public.subjects set instructor_id = pg_temp.id('in2') where id = pg_temp.id('S1');
select pg_temp.expect((pg_temp.seller('5D', 'in1') ->> 'balance_mxn')::numeric = 180
    and (pg_temp.seller('5D', 'in2') ->> 'balance_mxn')::numeric = 0,
  'V4. Las ventas debían quedarse con el instructor que tenía el curso al cobrarse');

-- ===================================================================== V5. Una compra
do $$
declare
  v_one jsonb;
  v_list jsonb;
  v_id uuid := (select o from t where k = 'l1');
begin
  perform pg_temp.as_user('adm');
  select to_jsonb(x) into v_one from public.admin_order(v_id) x;
  select to_jsonb(x) into v_list from public.admin_list_orders(null, 100, 0) x where x.id = v_id;
  perform pg_temp.expect(v_one - 'total' = v_list - 'total' and (v_one ->> 'total')::integer = 1,
    'V5. La compra no trae lo mismo que la lista');
  perform pg_temp.expect((select count(*) = 0 from public.admin_order(gen_random_uuid())),
    'V5. Una compra que no existe debía venir vacía');
  reset role;
end $$;

-- ===================================================================== V6. La regalía de la plataforma
update public.subjects set instructor_id = pg_temp.id('in1') where id = pg_temp.id('S1');
insert into t select 'cents', pg_temp.pay('u2', 'PS4', 3333, now() - interval '1 second', 'cents');
insert into t select 'nobody', pg_temp.pay('u2', 'PS3', 5000, now() - interval '1 second', 'nobody');
-- Sin términos no se retiene nada. El instructor 1 vendió 233.33 con 20 de comisión, el 2 vendió 600 y devolvió 300
select pg_temp.expect(pg_temp.owed('1M', 'in1') = '0.00 213.33' and pg_temp.owed('1M', 'in2') = '0.00 300.00'
  and pg_temp.owed('1M', 'none') = '0.00 50.00' and pg_temp.split('1M') = 'nada',
  'V6. Sin términos la regalía debía ir en cero');
select pg_temp.as_user('adm');
select pg_temp.expect(public.admin_royalty() = '[]'::jsonb, 'V6. Sin términos las partes debían venir vacías');
reset role;
select pg_temp.expect(pg_temp.save_royalty('[]') = 'false', 'V6. Guardar nada sobre nada no es un cambio');

-- Datos mal formados
select pg_temp.expect(pg_temp.save_royalty(x.j::jsonb) = '22023', 'V6. Se aceptó ' || coalesce(x.j, 'null'))
  from (values (null), ('{}'), ('"Parte A"'), ('[1]'), ('[{"label":"Parte A"}]'), ('[{"pct":6}]'),
    ('[{"label":"Parte A","pct":"6"}]'), ('[{"label":"  ","pct":6}]'), ('[{"label":7,"pct":6}]'),
    ('[{"label":"Parte A","pct":0}]'), ('[{"label":"Parte A","pct":-1}]'), ('[{"label":"Parte A","pct":6.005}]'),
    ('[{"label":"Parte A","pct":100}]'), ('[{"label":"Parte A","pct":60},{"label":"Parte B","pct":40}]'),
    ('[{"label":"Parte A","pct":6},{"label":" parte  a ","pct":4}]'),
    ('[{"label":"' || repeat('x', 61) || '","pct":6}]'),
    ('[{"label":"1","pct":1},{"label":"2","pct":1},{"label":"3","pct":1},{"label":"4","pct":1},'
      || '{"label":"5","pct":1},{"label":"6","pct":1},{"label":"7","pct":1}]')
  ) as x(j);
select pg_temp.expect(not exists (select 1 from public.platform_royalty_terms), 'V6. Un rechazo dejó un término');

-- El primer término vale desde siempre. 213.33 al 10 por ciento son 21.333, y el centavo que sobra va a la última parte
select pg_temp.expect(
  pg_temp.save_royalty('[{"label":" Parte A ","pct":6.0},{"label":"Parte B","pct":4}]') = 'true', 'V6. Debía guardarse');
select pg_temp.expect((select count(*) = 1 and bool_and(effective_from = '-infinity' and created_by = pg_temp.id('adm')
  and shares = '[{"label":"Parte A","pct":6},{"label":"Parte B","pct":4}]'::jsonb) from public.platform_royalty_terms),
  'V6. El primer término debía valer desde siempre');
select pg_temp.expect(pg_temp.owed('1M', 'in1') = '21.33 192.00' and pg_temp.owed('1M', 'in2') = '30.00 270.00'
  and pg_temp.owed('1M', 'none') = '0.00 50.00', 'V6. La regalía del mes no es la esperada. '
  || concat_ws(', ', pg_temp.owed('1M', 'in1'), pg_temp.owed('1M', 'in2'), pg_temp.owed('1M', 'none')));
select pg_temp.expect(pg_temp.split('1M') = 'Parte A 30.79, Parte B 20.54' and pg_temp.squares('1M')
  and pg_temp.squares('MAX'), 'V6. El reparto no cuadra. ' || pg_temp.split('1M'));
-- En cinco días el instructor 2 solo tiene lo devuelto
select pg_temp.expect(pg_temp.owed('5D', 'in2') = '0.00 0.00' and pg_temp.split('5D') = 'Parte A 12.79, Parte B 8.54',
  'V6. Lo devuelto no debía dejar regalía. ' || pg_temp.split('5D'));
-- Guardar lo mismo no agrega nada
select pg_temp.expect(
  pg_temp.save_royalty('[{"label":"Parte A","pct":6},{"label":"Parte B","pct":4.00}]') = 'false',
  'V6. Las mismas partes no son un cambio');
select pg_temp.expect((select count(*) = 1 from public.platform_royalty_terms), 'V6. Repetir agregó un término');

-- Una comisión más grande que lo que quedó. La base negativa no genera regalía y el balance la muestra
savepoint before_negative;
insert into public.commission_ledger (kind, promoter_id, order_id, level, pct, base_mxn, amount_mxn, available_at)
  values ('accrual', pg_temp.id('pro'), (select o from t where k = 'cart_b2'), 'direct', 20, 300, 500, now());
select pg_temp.expect(pg_temp.owed('1M', 'in2') = '0.00 -200.00' and pg_temp.squares('1M'),
  'V6. Una base negativa no debía generar regalía. ' || pg_temp.owed('1M', 'in2'));
rollback to savepoint before_negative;

-- Cambiar las partes no mueve lo ya vendido. La parte nueva sale en cero
select pg_temp.expect(pg_temp.save_royalty('[{"label":"Parte C","pct":20}]') = 'true', 'V6. El cambio debía guardarse');
select pg_temp.expect(pg_temp.owed('1M', 'in1') = '21.33 192.00'
  and pg_temp.split('1M') = 'Parte C 0.00, Parte A 30.79, Parte B 20.54',
  'V6. El término nuevo movió lo ya vendido. ' || pg_temp.split('1M'));
select pg_temp.as_user('adm');
select pg_temp.expect(public.admin_royalty() = '[{"label":"Parte C","pct":20}]'::jsonb,
  'V6. Debían venir las partes vigentes');
reset role;
-- Con un término de hace tres días, cada venta usa el suyo. La de hace siete días sigue con el primero
insert into public.platform_royalty_terms (effective_from, shares)
  values (now() - interval '3 days', '[{"label":"Parte B","pct":10},{"label":"Parte D","pct":10}]');
select pg_temp.expect(pg_temp.owed('1M', 'in1') = '42.67 170.66' and pg_temp.owed('1M', 'in2') = '30.00 270.00',
  'V6. Cada venta debía usar el término de su fecha. '
  || concat_ws(', ', pg_temp.owed('1M', 'in1'), pg_temp.owed('1M', 'in2')));
select pg_temp.expect(pg_temp.split('1M') = 'Parte C 0.00, Parte B 33.33, Parte D 21.34, Parte A 18.00'
  and pg_temp.squares('1M'), 'V6. El reparto entre términos no cuadra. ' || pg_temp.split('1M'));
-- Quitarla de aquí en adelante
select pg_temp.expect(pg_temp.save_royalty('[]') = 'true', 'V6. Quitar la regalía debía guardarse');
select pg_temp.expect(pg_temp.owed('1M', 'in1') = '42.67 170.66'
  and pg_temp.split('1M') = 'Parte B 33.33, Parte D 21.34, Parte A 18.00',
  'V6. Quitar la regalía movió lo ya vendido. ' || pg_temp.split('1M'));

-- Solo se agrega, la API no la ve y la bitácora no guarda los nombres
select pg_temp.expect(pg_temp.state(x.q) = '42501', 'V6. Se pudo ' || x.q) from (values
  ($q$update public.platform_royalty_terms set shares = '[]'$q$), ('delete from public.platform_royalty_terms'),
  ('truncate public.platform_royalty_terms')) as x(q);
select pg_temp.expect(not exists (select 1 from unnest(array['anon', 'authenticated', 'service_role']) g
  where has_table_privilege(g, 'public.platform_royalty_terms', 'select, insert, update, delete, truncate'))
  and (select relrowsecurity from pg_class where oid = 'public.platform_royalty_terms'::regclass),
  'V6. La API puede tocar los términos');
select pg_temp.expect((select count(*) = 3 and bool_and(a.actor_id = pg_temp.id('adm'))
    and not bool_or(a.detail::text like '%Parte%')
    and count(*) filter (where a.detail = '{"parts": 2, "total_pct": 10}'::jsonb) = 1
  from public.admin_course_actions a where a.action = 'royalty_updated'),
  'V6. La bitácora de la regalía no quedó como debía');

rollback;

\echo 'TODAS LAS PRUEBAS DE LAS VENTAS DEL TABLERO PASARON'
