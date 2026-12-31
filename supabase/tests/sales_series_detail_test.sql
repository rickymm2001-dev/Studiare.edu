-- Pruebas de la gráfica de ventas con detalle (migración 20270215000004_sales_series_detail.sql). Corre sobre la misma base
-- que las demás, con usuarios y catálogo propios (prefijo c9) y dentro de una sola transacción que se deshace al final. Los
-- montos son datos de prueba de esta transacción, no precios reales. Va antes de access_devices_test.sql. Prueba
--   SD1  permisos por rol, la ayuda interna cerrada y rangos que no existen
--   SD2  en qué periodos se parte cada rango, con fechas fijas y con los dos cambios de horario
--   SD3  la forma de la respuesta de cada rango, sin huecos y en la hora de la plataforma
--   SD4  ingresos, ventas y alumnos. Órdenes sueltas, carrito, planes, devolución, disputa, contracargo, lo cubierto entero
--        con créditos, el borde de una hora, de un día y de una semana, y el rango anterior
--   SD5  que el dinero sea el mismo que en admin_sales_series y que esa función siga igual para la página de antes
--   SD6  que la migración se pueda repetir
\set ON_ERROR_STOP on

create or replace function pg_temp.id(k text) returns uuid language plpgsql immutable as $$
declare
  v text := '{
    "adm": "c9000000-0000-0000-0000-0000000000a1", "in1": "c9000000-0000-0000-0000-0000000000b1",
    "in2": "c9000000-0000-0000-0000-0000000000b2", "pro": "c9000000-0000-0000-0000-0000000000b3",
    "u1": "c9000000-0000-0000-0000-0000000000c1", "u2": "c9000000-0000-0000-0000-0000000000c2",
    "u3": "c9000000-0000-0000-0000-0000000000c3", "u4": "c9000000-0000-0000-0000-0000000000c4",
    "u5": "c9000000-0000-0000-0000-0000000000c5", "u6": "c9000000-0000-0000-0000-0000000000c6",
    "S1": "c9100000-0000-0000-0000-000000000001", "S2": "c9100000-0000-0000-0000-000000000002",
    "S3": "c9100000-0000-0000-0000-000000000003",
    "B1": "c9200000-0000-0000-0000-000000000001", "B2": "c9200000-0000-0000-0000-000000000002",
    "L1": "c9300000-0000-0000-0000-000000000001",
    "PL1": "c9400000-0000-0000-0000-000000000001", "PB2": "c9400000-0000-0000-0000-000000000002",
    "PS3": "c9400000-0000-0000-0000-000000000003"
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

-- Una orden suelta pagada en ese momento. Devuelve la orden
create or replace function pg_temp.pay(u text, p text, cents bigint, paid_ts timestamptz, tag text) returns uuid
language plpgsql as $$
declare
  o uuid;
  r jsonb;
begin
  o := (public.open_course_order(pg_temp.id(u), pg_temp.id(p), 'card') ->> 'order_id')::uuid;
  r := public.settle_course_order(o, paid_ts, 'pi_c9_' || tag, cents, 'mxn', 'evt_c9_' || tag,
    jsonb_build_object('id', 'evt_c9_' || tag));
  if r ->> 'status' is distinct from 'paid' then raise exception 'La orden % no quedó pagada, %', tag, r; end if;
  return o;
end $$;

-- La gráfica con detalle de un rango, como la pide el admin
create or replace function pg_temp.detail(r text) returns jsonb language plpgsql as $$
declare
  v jsonb;
begin
  perform pg_temp.as_user('adm');
  v := public.admin_sales_series_detail(r);
  execute 'reset role';
  return v;
end $$;

-- La de siempre, como la pide la página de antes
create or replace function pg_temp.series(r text) returns jsonb language plpgsql as $$
declare
  v jsonb;
begin
  perform pg_temp.as_user('adm');
  v := public.admin_sales_series(r);
  execute 'reset role';
  return v;
end $$;

-- El periodo de la gráfica donde cae una fecha, como texto. Ingreso, ventas y alumnos
create or replace function pg_temp.point(s jsonb, at timestamptz) returns text language sql as $$
  select (p ->> 'income_mxn')::numeric::integer || ' ' || (p ->> 'sales') || ' ' || (p ->> 'students')
  from jsonb_array_elements(s -> 'points') p where (p ->> 'start')::timestamptz <= at
  order by (p ->> 'start')::timestamptz desc limit 1
$$;

-- Los totales del rango y del anterior, como texto. Ingreso, ventas y alumnos de cada uno
create or replace function pg_temp.totals(s jsonb) returns text language sql as $$
  select (s ->> 'total_mxn')::numeric::integer || ' ' || (s ->> 'total_sales') || ' ' || (s ->> 'total_students')
    || ' / ' || coalesce((s ->> 'previous_mxn')::numeric::integer || ' ' || (s ->> 'previous_sales') || ' '
    || (s ->> 'previous_students'), 'nada')
$$;

begin;

-- ===================================================================== Preparación, como dueño de la base
-- Lo que otras pruebas hayan vendido pasa a una fecha que todavía no llega, para comparar números enteros. Los guardias no
-- dejan mover esas fechas, así que se apartan solo en estos renglones. La transacción se deshace al final
set local session_replication_role = replica;
update public.orders set paid_at = now() + interval '1 year' where paid_at is not null;
update public.course_subscription_invoices set paid_at = now() + interval '1 year';
set local session_replication_role = origin;

insert into auth.users (id, email, raw_user_meta_data) values
  (pg_temp.id('adm'), 'c9-admin@x.mx', '{"alias":"C9 Admin"}'),
  (pg_temp.id('in1'), 'c9-instructor1@x.mx', '{"alias":"C9 Instructor 1"}'),
  (pg_temp.id('in2'), 'c9-instructor2@x.mx', '{"alias":"C9 Instructor 2"}'),
  (pg_temp.id('pro'), 'c9-promotor@x.mx', '{"alias":"C9 Promotor"}'),
  (pg_temp.id('u1'), 'c9-alumno1@x.mx', '{"alias":"C9 Alumno 1"}'),
  (pg_temp.id('u2'), 'c9-alumno2@x.mx', '{"alias":"C9 Alumno 2"}'),
  (pg_temp.id('u3'), 'c9-alumno3@x.mx', '{"alias":"C9 Alumno 3"}'),
  (pg_temp.id('u4'), 'c9-alumno4@x.mx', '{"alias":"C9 Alumno 4"}'),
  (pg_temp.id('u5'), 'c9-alumno5@x.mx', '{"alias":"C9 Alumno 5"}'),
  (pg_temp.id('u6'), 'c9-alumno6@x.mx', '{"alias":"C9 Alumno 6"}');
update public.user_roles set role = 'admin' where user_id = pg_temp.id('adm');
update public.user_roles set role = 'instructor' where user_id in (pg_temp.id('in1'), pg_temp.id('in2'));
insert into public.promoters (user_id, direct_pct, second_pct) values (pg_temp.id('pro'), 20, 10);

insert into public.subjects (id, slug, title, instructor_id, status, position) values
  (pg_temp.id('S1'), 'c9-materia-1', 'C9 Materia Uno', pg_temp.id('in1'), 'published', 1),
  (pg_temp.id('S2'), 'c9-materia-2', 'C9 Materia Dos', pg_temp.id('in1'), 'published', 2),
  (pg_temp.id('S3'), 'c9-materia-3', 'C9 Materia Tres', null, 'published', 3);
insert into public.blocks (id, subject_id, slug, title, status, position) values
  (pg_temp.id('B1'), pg_temp.id('S1'), 'c9-bloque-1', 'C9 Bloque Uno', 'published', 1),
  (pg_temp.id('B2'), pg_temp.id('S2'), 'c9-bloque-2', 'C9 Bloque Dos', 'published', 1);
insert into public.lessons (id, block_id, title, status, position) values
  (pg_temp.id('L1'), pg_temp.id('B1'), 'C9 Clase Uno', 'published', 1);
insert into public.products (id, kind, lesson_id, block_id, subject_id, plan, access_months, visible) values
  (pg_temp.id('PL1'), 'lesson', pg_temp.id('L1'), null, null, null, 12, true),
  (pg_temp.id('PB2'), 'block', null, pg_temp.id('B2'), null, null, 12, true),
  (pg_temp.id('PS3'), 'subject', null, null, pg_temp.id('S3'), null, 12, true);
insert into public.product_prices (product_id, amount_mxn, billing) values
  (pg_temp.id('PL1'), 100.00, 'one_time'), (pg_temp.id('PB2'), 300.00, 'one_time'),
  (pg_temp.id('PS3'), 50.00, 'one_time');

-- ===================================================================== SD1. Permisos y rangos
do $$
declare
  c constant text := $q$select public.admin_sales_series_detail('1M')$q$;
  h constant text := $q$select * from public.sales_detail_starts('1M', 'America/Mexico_City', now() - interval '1 day', now())$q$;
  g text;
  k text;
begin
  foreach g in array array['anon', 'service_role'] loop
    perform pg_temp.expect(not has_function_privilege(g, 'public.admin_sales_series_detail(text)', 'execute'),
      'SD1. ' || g || ' puede ejecutar la gráfica');
  end loop;
  perform pg_temp.expect(has_function_privilege('authenticated', 'public.admin_sales_series_detail(text)', 'execute'),
    'SD1. Una sesión no puede ejecutar la gráfica');
  foreach g in array array['anon', 'authenticated', 'service_role'] loop
    perform pg_temp.expect(not has_function_privilege(g,
      'public.sales_detail_starts(text, text, timestamptz, timestamptz)', 'execute'),
      'SD1. ' || g || ' puede ejecutar la ayuda interna');
  end loop;

  -- Un alumno, el instructor de los cursos que se venden, otro instructor y un promotor reciben lo mismo. Nada
  foreach k in array array['u1', 'in1', 'in2', 'pro'] loop
    perform pg_temp.as_user(k);
    perform pg_temp.expect(pg_temp.state(c) = '42501', 'SD1. ' || k || ' debía recibir 42501');
    perform pg_temp.expect(pg_temp.state(h) = '42501', 'SD1. ' || k || ' llegó a la ayuda interna');
    reset role;
  end loop;
  perform pg_temp.as_no_session();
  perform pg_temp.expect(pg_temp.state(c) = '28000', 'SD1. Sin sesión debía recibir 28000');
  reset role;
  perform pg_temp.as_anon();
  perform pg_temp.expect(pg_temp.state(c) = '42501', 'SD1. anon debía recibir 42501');
  reset role;

  perform pg_temp.as_user('adm');
  perform pg_temp.expect(pg_temp.state(c) = 'ok', 'SD1. El admin debía poder leerla');
  perform pg_temp.expect(pg_temp.state($q$select public.admin_sales_series_detail('2M')$q$) = '22023'
    and pg_temp.state($q$select public.admin_sales_series_detail('1d')$q$) = '22023'
    and pg_temp.state('select public.admin_sales_series_detail(null)') = '22023',
    'SD1. Un rango que no existe debía rechazarse');
  reset role;
end $$;

-- Solo lee. Postgres no deja escribir a una función stable
select pg_temp.expect((select p.provolatile = 's' and p.prosecdef and p.proconfig @> array['search_path=public, pg_temp']
  from pg_proc p where p.oid = 'public.admin_sales_series_detail(text)'::regprocedure),
  'SD1. La función debía ser stable, security definer y con search_path fijo');

-- ===================================================================== SD2. En qué periodos se parte cada rango
-- Fechas fijas, escritas en la hora de la plataforma. Así la prueba no depende del día en que corra
create temp table cuts (n integer generated always as identity, r text, f timestamp, u timestamp, bucket text, points integer);
insert into cuts (r, f, u, bucket, points) values
  ('1D', '2027-01-03 11:00', '2027-01-04 10:30', 'hour', 24),
  ('5D', '2026-12-31 00:00', '2027-01-04 10:30', 'hour', 107),
  ('1M', '2026-12-04 00:00', '2027-01-04 10:30', 'day', 32),
  ('6M', '2026-08-01 00:00', '2027-01-04 10:30', 'day', 157),
  -- Los primeros cinco días del año van por hora. Desde el sexto, por día
  ('YTD', '2027-01-01 00:00', '2027-01-01 00:20', 'hour', 1),
  ('YTD', '2027-01-01 00:00', '2027-01-04 10:30', 'hour', 83),
  ('YTD', '2027-01-01 00:00', '2027-01-05 23:59', 'hour', 120),
  ('YTD', '2027-01-01 00:00', '2027-01-06 00:00', 'day', 6),
  ('YTD', '2027-01-01 00:00', '2027-12-31 12:00', 'day', 365),
  ('1A', '2026-02-01 00:00', '2027-01-04 10:30', 'day', 338),
  ('5A', '2022-02-01 00:00', '2027-01-04 10:30', 'week', 257),
  ('MAX', '2026-08-01 00:00', '2027-01-04 10:30', 'day', 157),
  ('MAX', '2025-06-01 00:00', '2027-01-04 10:30', 'week', 84),
  ('MAX', '2020-01-01 00:00', '2027-01-04 10:30', 'month', 85);
do $$
declare
  c record;
  d record;
  v_tz constant text := 'America/Mexico_City';
begin
  for c in select * from cuts order by n loop
    select * into d from public.sales_detail_starts(c.r, v_tz, c.f at time zone v_tz, c.u at time zone v_tz);
    perform pg_temp.expect(d.bucket = c.bucket and cardinality(d.starts) = c.points,
      format('SD2. %s hasta %s debía dar %s de %s y dio %s de %s', c.r, c.u, c.points, c.bucket,
        cardinality(d.starts), d.bucket));
    perform pg_temp.expect(d.starts[1] = c.f at time zone v_tz
      and d.starts[cardinality(d.starts)] <= c.u at time zone v_tz,
      format('SD2. %s hasta %s no empieza o no termina donde debe', c.r, c.u));
    -- Los días, las semanas y los meses empiezan a la medianoche de la plataforma, también de 2022 para atrás, cuando
    -- todavía había horario de verano
    perform pg_temp.expect(c.bucket = 'hour' or (select bool_and((s at time zone v_tz)::time = '00:00')
      from unnest(d.starts) s), format('SD2. %s hasta %s tiene un periodo que no empieza a medianoche', c.r, c.u));
  end loop;

  -- El 30 de octubre de 2022 se atrasó el reloj, así que ese día tuvo 25 horas. Cuatro días, una hora de más y once horas
  select * into d from public.sales_detail_starts('5D', v_tz, '2022-10-28 00:00-05', '2022-11-01 10:30-06');
  perform pg_temp.expect(d.bucket = 'hour' and cardinality(d.starts) = 108
    and d.starts[1] = '2022-10-28 00:00-05'::timestamptz and d.starts[108] = '2022-11-01 10:00-06'::timestamptz,
    'SD2. El rango del 30 de octubre no empieza o no termina donde debe');
  perform pg_temp.expect((select bool_and(d.starts[i + 1] - d.starts[i] = interval '1 hour')
    from generate_series(1, 107) i), 'SD2. Al atrasar el reloj quedó un hueco o una hora encimada');
  -- La una de la mañana pasó dos veces y cada una es su propio punto
  perform pg_temp.expect((select count(*) = 2 from unnest(d.starts) s where s at time zone v_tz = '2022-10-30 01:00'),
    'SD2. La hora que se repitió debía tener dos puntos');
  -- El 3 de abril de 2022 se adelantó, así que ese día tuvo 23 horas y no hubo dos de la mañana
  select * into d from public.sales_detail_starts('5D', v_tz, '2022-04-01 00:00-06', '2022-04-05 10:30-05');
  perform pg_temp.expect(d.bucket = 'hour' and cardinality(d.starts) = 106
    and d.starts[1] = '2022-04-01 00:00-06'::timestamptz and d.starts[106] = '2022-04-05 10:00-05'::timestamptz
    and (select bool_and(d.starts[i + 1] - d.starts[i] = interval '1 hour') from generate_series(1, 105) i)
    and not exists (select 1 from unnest(d.starts) s where s at time zone v_tz = '2022-04-03 02:00'),
    'SD2. Al adelantar el reloj quedó un hueco o una hora que no existió');
  -- Por día, el del cambio dura 25 horas y el siguiente vuelve a empezar a medianoche
  select * into d from public.sales_detail_starts('1M', v_tz, '2022-10-28 00:00-05', '2022-11-01 10:30-06');
  perform pg_temp.expect(d.bucket = 'day' and d.starts = array['2022-10-28 00:00-05', '2022-10-29 00:00-05',
    '2022-10-30 00:00-05', '2022-10-31 00:00-06', '2022-11-01 00:00-06']::timestamptz[],
    'SD2. Los días alrededor del cambio de horario no empiezan a medianoche');
  -- En una zona donde el reloj se atrasa a la medianoche (La Habana), esa medianoche pasa dos veces. El primer punto
  -- tiene que ser el instante que se pidió, o los cobros de esa hora saldrían de la gráfica. Solo se revisa el primer
  -- punto y la cuenta, porque los demás dependen de las reglas de horario que traiga cada instalación de Postgres
  select * into d from public.sales_detail_starts('1M', 'America/Havana', '2026-11-01 00:00-04', '2026-11-04 10:30-05');
  perform pg_temp.expect(d.bucket = 'day' and d.starts[1] = '2026-11-01 00:00-04'::timestamptz
    and cardinality(d.starts) = 4 and d.starts[2] > d.starts[1],
    'SD2. El primer punto debía ser el inicio del rango');
end $$;

-- ===================================================================== SD3. La forma de cada rango
do $$
declare
  r text;
  s jsonb;
  b jsonb;
  n integer;
  v_tz constant text := 'America/Mexico_City';
begin
  foreach r in array array['1D', '5D', '1M', '6M', 'YTD', '1A', '5A', 'MAX'] loop
    s := pg_temp.detail(r);
    b := pg_temp.series(r);
    n := jsonb_array_length(s -> 'points');
    perform pg_temp.expect((select array_agg(k order by k) = array['bucket', 'points', 'previous_mxn', 'previous_sales',
      'previous_students', 'total_mxn', 'total_sales', 'total_students'] from jsonb_object_keys(s) k),
      'SD3. La respuesta de ' || r || ' no trae lo del contrato');
    perform pg_temp.expect((select bool_and(p ->> 'start' ~ '^\d{4}-\d\d-\d\dT\d\d:00:00-0[56]:00$'
      and jsonb_typeof(p -> 'income_mxn') = 'number' and jsonb_typeof(p -> 'sales') = 'number'
      and jsonb_typeof(p -> 'students') = 'number'
      and (select array_agg(k order by k) = array['income_mxn', 'sales', 'start', 'students'] from jsonb_object_keys(p) k))
      from jsonb_array_elements(s -> 'points') p), 'SD3. Un punto de ' || r || ' no tiene la forma esperada');
    -- Empieza en el mismo instante que la de siempre, y así cubre el mismo periodo que la tabla por instructor
    perform pg_temp.expect(s -> 'points' -> 0 ->> 'start' = b -> 'points' -> 0 ->> 'start',
      'SD3. ' || r || ' no empieza donde empieza admin_sales_series');
    perform pg_temp.expect(n >= jsonb_array_length(b -> 'points'), 'SD3. ' || r || ' trae menos puntos que antes');
    perform pg_temp.expect(s ->> 'bucket' = any (case r
        when '1D' then array['hour'] when '5D' then array['hour']
        when 'YTD' then array['hour', 'day'] when '5A' then array['week']
        else array['day'] end), 'SD3. ' || r || ' vino por ' || (s ->> 'bucket'));
    -- Sin huecos, cada punto empieza donde acaba el anterior
    perform pg_temp.expect(not exists (
      select 1 from (select (p ->> 'start')::timestamptz as at,
          lag((p ->> 'start')::timestamptz) over (order by (p ->> 'start')::timestamptz) as prev
        from jsonb_array_elements(s -> 'points') p) x
      where x.prev is not null and case when s ->> 'bucket' = 'hour' then x.prev + interval '1 hour' <> x.at
        else (x.prev at time zone v_tz) + ('1 ' || (s ->> 'bucket'))::interval <> x.at at time zone v_tz end),
      'SD3. La gráfica de ' || r || ' tiene huecos');
    perform pg_temp.expect((s -> 'previous_mxn' = 'null'::jsonb) = (r = 'MAX')
      and (s -> 'previous_sales' = 'null'::jsonb) = (r = 'MAX')
      and (s -> 'previous_students' = 'null'::jsonb) = (r = 'MAX'), 'SD3. Solo MAX va sin rango anterior, y falló ' || r);
    -- Sin ventas todo viene en cero y no falta ningún punto
    perform pg_temp.expect(pg_temp.totals(s) = '0 0 0 / ' || case when r = 'MAX' then 'nada' else '0 0 0' end
      and (select bool_and((p ->> 'income_mxn')::numeric = 0 and p ->> 'sales' = '0' and p ->> 'students' = '0')
        from jsonb_array_elements(s -> 'points') p), 'SD3. ' || r || ' sin ventas debía venir en cero');
  end loop;
end $$;

-- ===================================================================== SD4. Ingresos, ventas y alumnos
create temp table t (k text primary key, o uuid);
-- Dos compras de la misma cuenta son dos ventas y un alumno
insert into t select 'l1', pg_temp.pay('u1', 'PL1', 10000, now() - interval '1 second', 'l1');
insert into t select 's3', pg_temp.pay('u1', 'PS3', 5000, now() - interval '1 second', 's3');
select pg_temp.expect(pg_temp.point(s, now() - interval '1 second') = '150 2 1' and pg_temp.totals(s) = '150 2 1 / 0 0 0',
  'SD4. Dos compras de una cuenta debían ser dos ventas y un alumno. ' || pg_temp.totals(s))
  from (select pg_temp.detail('1D') as s) x;

-- Un carrito de dos cursos son dos ventas de un alumno
do $$
declare
  c jsonb;
  r jsonb;
begin
  c := public.open_course_checkout(pg_temp.id('u2'), array[pg_temp.id('PL1'), pg_temp.id('PB2')], 'card', null, 40000);
  r := public.settle_course_checkout((c ->> 'checkout_id')::uuid, now() - interval '1 second', 'pi_c9_cart', 40000,
    'mxn', 'evt_c9_cart', '{"id":"evt_c9_cart"}');
  if r ->> 'status' is distinct from 'paid' then raise exception 'El carrito no quedó pagado, %', r; end if;
  insert into t select 'cart_' || case when o.product_id = pg_temp.id('PL1') then 'l1' else 'b2' end, o.id
    from public.orders o where o.checkout_id = (c ->> 'checkout_id')::uuid;
end $$;
select pg_temp.expect(pg_temp.totals(s) = '550 4 2 / 0 0 0', 'SD4. El carrito debía sumar dos ventas. ' || pg_temp.totals(s))
  from (select pg_temp.detail('5D') as s) x;

-- Un plan pagado en pesos es una venta. En otra moneda o en cero no
insert into public.course_subscriptions (user_id, product_id, plan, stripe_subscription_id, status)
  select pg_temp.id('u3'), p.id, p.plan, 'sub_c9prueba', 'active' from public.products p where p.kind = 'plan' limit 1;
insert into public.course_subscription_invoices (invoice_id, stripe_subscription_id, amount_cents, currency, period_end, paid_at)
  values ('in_c9uno', 'sub_c9prueba', 20000, 'mxn', now() + interval '1 month', now() - interval '1 second'),
    ('in_c9usd', 'sub_c9prueba', 99900, 'usd', now() + interval '1 month', now() - interval '1 second'),
    ('in_c9cero', 'sub_c9huerfana', 0, 'mxn', now() + interval '1 month', now() - interval '1 second');
select pg_temp.expect(pg_temp.totals(s) = '750 5 3 / 0 0 0', 'SD4. El plan en pesos debía sumar una venta. ' || pg_temp.totals(s))
  from (select pg_temp.detail('5D') as s) x;

-- Una devolución quita el ingreso en la fecha del pago. La venta y el alumno siguen contando
select public.reverse_course_order((select o from t where k = 'cart_b2'), 'refund', 'evt_c9_refund', '{"id":"evt_c9_refund"}');
select pg_temp.expect(pg_temp.totals(s) = '450 5 3 / 0 0 0' and pg_temp.point(s, now() - interval '1 second') = '450 5 3',
  'SD4. Lo devuelto debía restarse sin borrar la venta. ' || pg_temp.totals(s))
  from (select pg_temp.detail('5D') as s) x;

-- Una compra justo al empezar una hora cae en esa hora. Quien compra en dos periodos sale en los dos y es un solo alumno
insert into t select 'edge', pg_temp.pay('u4', 'PB2', 30000, date_trunc('hour', now() - interval '3 days'), 'edge');
insert into t select 'again', pg_temp.pay('u4', 'PS3', 5000, now() - interval '1 second', 'again');
select pg_temp.expect(pg_temp.point(s, date_trunc('hour', now() - interval '3 days')) = '300 1 1'
  and pg_temp.point(s, date_trunc('hour', now() - interval '3 days') - interval '1 second') = '0 0 0'
  and pg_temp.point(s, now() - interval '1 second') = '500 6 4',
  'SD4. Una venta no cayó en su hora') from (select pg_temp.detail('5D') as s) x;
select pg_temp.expect(pg_temp.totals(s) = '800 7 4 / 0 0 0'
  and (select sum((p ->> 'students')::integer) = 5 from jsonb_array_elements(s -> 'points') p),
  'SD4. Los alumnos del rango son cuentas distintas y no la suma de los puntos. ' || pg_temp.totals(s))
  from (select pg_temp.detail('5D') as s) x;

-- El rango anterior. Una venta de hace siete días cae en los cinco días de antes. Una orden sin pagar en ninguno
insert into t select 'old', pg_temp.pay('u3', 'PB2', 30000, now() - interval '7 days', 'old');
select pg_temp.expect(public.open_course_order(pg_temp.id('u3'), pg_temp.id('PL1'), 'card') ->> 'order_id' is not null,
  'SD4. La orden sin pagar debía abrirse');
select pg_temp.expect(pg_temp.totals(pg_temp.detail('5D')) = '800 7 4 / 300 1 1'
  and pg_temp.totals(pg_temp.detail('1D')) = '500 6 4 / 0 0 0'
  and pg_temp.totals(pg_temp.detail('1M')) = '1100 8 4 / 0 0 0'
  and pg_temp.totals(pg_temp.detail('MAX')) = '1100 8 4 / nada',
  'SD4. La venta de hace siete días no cayó en su rango. ' || pg_temp.totals(pg_temp.detail('5D')) || ', '
    || pg_temp.totals(pg_temp.detail('1D')) || ', ' || pg_temp.totals(pg_temp.detail('1M')));

-- Lo que se cubrió entero con créditos no es una venta y quien lo compró no cuenta como alumno. El lote de créditos se
-- pone directo en el libro. Su orden no existe, y el libro no tiene llave foránea para que eso se pueda
insert into public.platform_settings (key, value) values
  ('feature_flags', '{"referralRewards": true}'),
  ('credits', '{"percent": 10, "availableAfterDays": 7, "expiresMonths": 12, "maxSharePercent": 100}'),
  ('course_cart', '{"maxItems": 10, "minChargeMxn": 10, "minLineMxn": 1}')
  on conflict (key) do update set value = case when excluded.key = 'feature_flags'
    then public.platform_settings.value || excluded.value else excluded.value end;
insert into public.credit_ledger (kind, user_id, order_id, amount_mxn, pct, base_mxn, available_at, expires_at)
  values ('earn', pg_temp.id('u5'), gen_random_uuid(), 100, 10, 1000, now() - interval '1 day', now() + interval '1 year');
do $$
declare
  v_before jsonb := pg_temp.detail('1M');
  c jsonb;
  v_after jsonb;
begin
  c := public.open_course_checkout(pg_temp.id('u5'), array[pg_temp.id('PL1')], 'card', null, 0, true);
  perform pg_temp.expect(c ->> 'status' = 'paid', 'SD4. La compra con créditos debía quedar pagada. ' || c::text);
  -- Se paga con la hora de la transacción, que es donde termina el rango. Se pasa a un segundo antes para que quede
  -- adentro, o no se estaría probando nada
  perform set_config('session_replication_role', 'replica', true);
  update public.orders set paid_at = now() - interval '1 second' where checkout_id = (c ->> 'checkout_id')::uuid;
  perform set_config('session_replication_role', 'origin', true);
  perform pg_temp.expect((select count(*) = 1 and bool_and(o.status = 'paid' and o.charged_mxn = 0
      and o.credits_applied_mxn = 100 and o.paid_at = now() - interval '1 second')
    from public.orders o where o.checkout_id = (c ->> 'checkout_id')::uuid),
    'SD4. La orden con créditos debía quedar pagada en cero y dentro del rango');
  v_after := pg_temp.detail('1M');
  perform pg_temp.expect(v_after = v_before and pg_temp.totals(v_after) = '1100 8 4 / 0 0 0',
    'SD4. Una compra cubierta entera con créditos no debía contar. ' || pg_temp.totals(v_after));
end $$;

-- Una disputa abierta no cambia nada. Perdida quita el ingreso, y la venta y el alumno siguen contando
select public.record_course_dispute((select o from t where k = 's3'), 'dp_c9_1', 'opened', 'pi_c9_s3', '{"status":"needs_response"}');
select pg_temp.expect((select status = 'disputed' from public.orders where id = (select o from t where k = 's3'))
  and pg_temp.totals(s) = '1100 8 4 / 0 0 0', 'SD4. Una disputa abierta no es una pérdida. ' || pg_temp.totals(s))
  from (select pg_temp.detail('1M') as s) x;
select public.reverse_course_order((select o from t where k = 's3'), 'chargeback', 'evt_c9_lost', '{"id":"evt_c9_lost"}');
select pg_temp.expect(pg_temp.totals(s) = '1050 8 4 / 0 0 0',
  'SD4. Un contracargo debía restar el ingreso sin borrar la venta. ' || pg_temp.totals(s))
  from (select pg_temp.detail('1M') as s) x;

-- Quien compró cursos y además paga un plan es un solo alumno
insert into public.course_subscriptions (user_id, product_id, plan, stripe_subscription_id, status)
  select pg_temp.id('u1'), p.id, p.plan, 'sub_c9alumno1', 'active' from public.products p where p.kind = 'plan' limit 1;
insert into public.course_subscription_invoices (invoice_id, stripe_subscription_id, amount_cents, currency, period_end, paid_at)
  values ('in_c9dos', 'sub_c9alumno1', 20000, 'mxn', now() + interval '1 month', now() - interval '1 second');
select pg_temp.expect(pg_temp.totals(s) = '1250 9 4 / 0 0 0',
  'SD4. Un curso y un plan de la misma cuenta debían ser un alumno. ' || pg_temp.totals(s))
  from (select pg_temp.detail('1M') as s) x;

-- El borde de un día y el de una semana, en la hora de México. Lo pagado justo a la medianoche cae en el periodo que empieza
-- y lo de un segundo antes en el que termina. Con la medianoche de otra zona las dos ventas caerían juntas. Las fechas
-- quedan lejos de las otras ventas, que son de hoy, de hace tres días y de hace siete
do $$
declare
  v_tz constant text := 'America/Mexico_City';
  v_today timestamp := date_trunc('day', now() at time zone v_tz);
  -- 5A empieza el primer día del mes de hace 59 meses y se parte cada siete días desde ahí
  v_first timestamp := date_trunc('month', v_today) - interval '59 months';
  v_day timestamptz := (v_today - interval '5 days') at time zone v_tz;
  v_week timestamptz := (v_first + make_interval(days => 7 * ((v_today::date - v_first::date) / 7 - 3))) at time zone v_tz;
  r text;
  s jsonb;
begin
  insert into t values ('day', pg_temp.pay('u6', 'PB2', 30000, v_day, 'day')),
    ('day_before', pg_temp.pay('u6', 'PS3', 5000, v_day - interval '1 second', 'day_before')),
    ('week', pg_temp.pay('u5', 'PB2', 30000, v_week, 'week')),
    ('week_before', pg_temp.pay('u5', 'PS3', 5000, v_week - interval '1 second', 'week_before'));
  foreach r in array array['1M', '6M', '1A'] loop
    s := pg_temp.detail(r);
    perform pg_temp.expect(s ->> 'bucket' = 'day' and pg_temp.point(s, v_day) = '300 1 1'
      and pg_temp.point(s, v_day - interval '1 second') = '50 1 1',
      format('SD4. En %s una venta no cayó en su día. %s y %s', r, pg_temp.point(s, v_day),
        pg_temp.point(s, v_day - interval '1 second')));
  end loop;
  s := pg_temp.detail('5A');
  perform pg_temp.expect(s ->> 'bucket' = 'week' and pg_temp.point(s, v_week) = '300 1 1'
    and pg_temp.point(s, v_week - interval '1 second') = '50 1 1',
    format('SD4. Una venta no cayó en su semana. %s y %s', pg_temp.point(s, v_week),
      pg_temp.point(s, v_week - interval '1 second')));
  perform pg_temp.expect(pg_temp.totals(s) = '1950 13 6 / 0 0 0',
    'SD4. Las cuatro ventas de los bordes debían sumar. ' || pg_temp.totals(s));
end $$;

-- ===================================================================== SD5. El mismo dinero que la gráfica de siempre
do $$
declare
  r text;
  s jsonb;
  b jsonb;
begin
  foreach r in array array['1D', '5D', '1M', '6M', 'YTD', '1A', '5A', 'MAX'] loop
    s := pg_temp.detail(r);
    b := pg_temp.series(r);
    perform pg_temp.expect(s -> 'total_mxn' = b -> 'total_mxn' and s -> 'previous_mxn' = b -> 'previous_mxn',
      'SD5. ' || r || ' no da el mismo dinero que admin_sales_series');
    perform pg_temp.expect((select sum((p ->> 'income_mxn')::numeric) = (s ->> 'total_mxn')::numeric
        and sum((p ->> 'sales')::integer) = (s ->> 'total_sales')::integer
      from jsonb_array_elements(s -> 'points') p), 'SD5. Los puntos de ' || r || ' no suman su total');
    -- La página de antes sigue leyendo justo lo que leía
    perform pg_temp.expect((select array_agg(k order by k) = array['bucket', 'points', 'previous_mxn', 'total_mxn']
        from jsonb_object_keys(b) k)
      and (select array_agg(k order by k) = array['income_mxn', 'start', 'students'] from jsonb_object_keys(b -> 'points' -> 0) k)
      and b ->> 'bucket' = (case r when '1D' then 'hour' when '5D' then 'day' when '1M' then 'day' else 'month' end),
      'SD5. admin_sales_series cambió en ' || r);
  end loop;
end $$;

-- Con historia de hace dos años MAX va por semana, y con siete por mes. El dinero sigue siendo el mismo
savepoint history;
insert into t select 'older', pg_temp.pay('u2', 'PS3', 5000, now() - interval '2 years', 'older');
select pg_temp.expect(s ->> 'bucket' = 'week' and pg_temp.totals(s) = '2000 14 6 / nada'
  and pg_temp.point(s, now() - interval '2 years') = '50 1 1' and s -> 'total_mxn' = pg_temp.series('MAX') -> 'total_mxn',
  'SD5. Con dos años de historia MAX debía ir por semana. ' || pg_temp.totals(s)) from (select pg_temp.detail('MAX') as s) x;
rollback to savepoint history;
insert into t select 'oldest', pg_temp.pay('u2', 'PS3', 5000, now() - interval '7 years', 'oldest');
select pg_temp.expect(s ->> 'bucket' = 'month' and jsonb_array_length(s -> 'points') between 85 and 96
  and pg_temp.point(s, now() - interval '7 years') = '50 1 1' and s -> 'total_mxn' = pg_temp.series('MAX') -> 'total_mxn',
  'SD5. Con siete años de historia MAX debía ir por mes. ' || pg_temp.totals(s)) from (select pg_temp.detail('MAX') as s) x;
rollback to savepoint history;

-- ===================================================================== SD6. Repetirla no cambia nada
create temp table before_again as select pg_temp.detail('5D') as s;
\ir ../migrations/20270215000004_sales_series_detail.sql
select pg_temp.expect((select b.s = pg_temp.detail('5D') from before_again b)
  and not has_function_privilege('anon', 'public.admin_sales_series_detail(text)', 'execute')
  and has_function_privilege('authenticated', 'public.admin_sales_series_detail(text)', 'execute')
  and not has_function_privilege('authenticated',
    'public.sales_detail_starts(text, text, timestamptz, timestamptz)', 'execute')
  and (select count(*) = 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'admin_sales_series_detail'),
  'SD6. Repetir la migración cambió algo');

rollback;

\echo 'TODAS LAS PRUEBAS DE LA GRÁFICA DE VENTAS CON DETALLE PASARON'
