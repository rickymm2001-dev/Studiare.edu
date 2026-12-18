-- Pruebas del buscador de compras y del detalle de una orden (migración 20270121000003_admin_order_search.sql). Corre
-- sobre la misma base que las demás, con usuarios y catálogo propios (prefijo 0b) y dentro de una sola transacción que
-- se deshace al final. Los montos son datos de prueba de esta transacción, no precios reales. Las pruebas de antes
-- dejan compras, así que cada búsqueda va acotada al correo o a un identificador de aquí. Prueba
--   B1  permisos por rol y forma de las dos funciones
--   B2  filtros mal escritos
--   B3  por correo, con parte del correo, sin distinguir mayúsculas y sin que % o _ sirvan de comodín
--   B4  por estado y por forma de pago, solos y combinados
--   B5  por identificador de la pasarela, de la orden y de la compra del carrito
--   B6  por fechas, en la hora de la plataforma, por el día en que se creó o en que se pagó
--   B7  la forma del renglón, igual a la de admin_list_orders más lo nuevo, y las páginas
--   D1  el detalle de una compra suelta pagada, con su acceso vigente
--   D2  el detalle de una hija del carrito, con su unidad, su curso, su cupón y lo de la compra
--   D3  la solicitud de devolución, la disputa, la reversa y el acceso quitado
--   D4  una pendiente sin acceso y una orden que no existe
--   L1  las dos solo leen. No dejan renglón en la bitácora del panel ni mueven las órdenes
\set ON_ERROR_STOP on

create or replace function pg_temp.id(k text) returns uuid language plpgsql immutable as $$
declare
  v text := '{
    "adm": "0b000000-0000-0000-0000-0000000000a1", "in1": "0b000000-0000-0000-0000-0000000000b1",
    "u1": "0b000000-0000-0000-0000-0000000000c1", "u2": "0b000000-0000-0000-0000-0000000000c2",
    "u3": "0b000000-0000-0000-0000-0000000000c3",
    "S1": "0b100000-0000-0000-0000-000000000001", "S2": "0b100000-0000-0000-0000-000000000002",
    "B1": "0b200000-0000-0000-0000-000000000001", "B2": "0b200000-0000-0000-0000-000000000002",
    "L1": "0b300000-0000-0000-0000-000000000001",
    "PL1": "0b400000-0000-0000-0000-000000000001", "PB2": "0b400000-0000-0000-0000-000000000002",
    "PS1": "0b400000-0000-0000-0000-000000000003"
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

-- Lo que encuentra el buscador, como lo pide el admin. Un arreglo con un objeto por compra
create or replace function pg_temp.found(
  p_email text default null, p_from date default null, p_to date default null, p_status text default null,
  p_method text default null, p_reference text default null, p_limit integer default 100, p_offset integer default 0
) returns jsonb language plpgsql as $$
declare
  v jsonb;
begin
  perform pg_temp.as_user('adm');
  select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) into v
    from public.admin_search_orders(p_email, p_from, p_to, p_status, p_method, p_reference, p_limit, p_offset) x;
  execute 'reset role';
  return v;
end $$;

-- Los ids de un resultado, ordenados, para compararlos sin depender del orden
create or replace function pg_temp.ids(j jsonb) returns uuid[] language sql as $$
  select coalesce(array_agg((e ->> 'id')::uuid order by e ->> 'id'), '{}'::uuid[]) from jsonb_array_elements(j) e
$$;

create or replace function pg_temp.sorted(a uuid[]) returns uuid[] language sql as $$
  select coalesce(array_agg(x order by x::text), '{}'::uuid[]) from unnest(a) x
$$;

-- El detalle de una orden, como lo pide el admin
create or replace function pg_temp.detail(o uuid) returns jsonb language plpgsql as $$
declare
  v jsonb;
begin
  perform pg_temp.as_user('adm');
  v := public.admin_order_detail(o);
  execute 'reset role';
  return v;
end $$;

begin;

-- ===================================================================== Preparación, como dueño de la base
insert into auth.users (id, email, raw_user_meta_data) values
  (pg_temp.id('adm'), '0b-admin@x.mx', '{"alias":"0B Admin"}'),
  (pg_temp.id('in1'), '0b-instructor@x.mx', '{"alias":"0B Instructor"}'),
  (pg_temp.id('u1'), '0b-alumno1@x.mx', '{"alias":"0B Alumno 1"}'),
  (pg_temp.id('u2'), '0b-alumno2@x.mx', '{"alias":"0B Alumno 2"}'),
  (pg_temp.id('u3'), '0b-otro_3@x.mx', '{"alias":"0B Alumno 3"}');
update public.user_roles set role = 'admin' where user_id = pg_temp.id('adm');
update public.user_roles set role = 'instructor' where user_id = pg_temp.id('in1');

insert into public.subjects (id, slug, title, instructor_id, status, position) values
  (pg_temp.id('S1'), '0b-materia-1', '0B Materia Uno', pg_temp.id('in1'), 'published', 1),
  (pg_temp.id('S2'), '0b-materia-2', '0B Materia Dos', pg_temp.id('in1'), 'published', 2);
insert into public.blocks (id, subject_id, slug, title, status, position) values
  (pg_temp.id('B1'), pg_temp.id('S1'), '0b-bloque-1', '0B Bloque Uno', 'published', 1),
  (pg_temp.id('B2'), pg_temp.id('S2'), '0b-bloque-2', '0B Bloque Dos', 'published', 1);
insert into public.lessons (id, block_id, title, status, position) values
  (pg_temp.id('L1'), pg_temp.id('B1'), '0B Clase Uno', 'published', 1);
insert into public.products (id, kind, lesson_id, block_id, subject_id, plan, access_months, visible) values
  (pg_temp.id('PL1'), 'lesson', pg_temp.id('L1'), null, null, null, 12, true),
  (pg_temp.id('PB2'), 'block', null, pg_temp.id('B2'), null, null, 6, true),
  (pg_temp.id('PS1'), 'subject', null, null, pg_temp.id('S1'), null, 12, true);
insert into public.product_prices (product_id, amount_mxn, billing) values
  (pg_temp.id('PL1'), 100.00, 'one_time'), (pg_temp.id('PB2'), 300.00, 'one_time'),
  (pg_temp.id('PS1'), 500.00, 'one_time');

-- Un cupón de prueba, creado como lo hace el admin
select pg_temp.as_user('adm');
select public.admin_create_coupon('0BDIEZ', 'percent', 10);
reset role;

-- Las compras de la prueba
--   paid     u1, el curso completo con tarjeta, pagado hace tres días
--   pending  u2, la clase con OXXO, sin pagar
--   cart_l1 y cart_b2  u3, un carrito con la clase y la unidad del otro curso, con cupón, pagado hoy
create temp table t (k text primary key, o uuid);
do $$
declare
  o uuid;
  c jsonb;
  r jsonb;
begin
  o := (public.open_course_order(pg_temp.id('u1'), pg_temp.id('PS1'), 'card') ->> 'order_id')::uuid;
  r := public.settle_course_order(o, now() - interval '3 days', 'pi_0b_s1', 50000, 'mxn', 'evt_0b_s1',
    '{"id":"evt_0b_s1"}');
  if r ->> 'status' is distinct from 'paid' then raise exception 'La orden suelta no quedó pagada, %', r; end if;
  insert into t values ('paid', o);

  o := (public.open_course_order(pg_temp.id('u2'), pg_temp.id('PL1'), 'oxxo') ->> 'order_id')::uuid;
  if o is null then raise exception 'La orden pendiente no se abrió'; end if;
  insert into t values ('pending', o);

  c := public.open_course_checkout(pg_temp.id('u3'), array[pg_temp.id('PL1'), pg_temp.id('PB2')], 'card', '0BDIEZ',
    36000);
  if c ->> 'ok' is distinct from 'true' then raise exception 'El carrito no se abrió, %', c; end if;
  perform public.attach_cart_session((c ->> 'checkout_id')::uuid, 'cs_test_0b_cart', now() + interval '30 minutes');
  -- Pagado en este instante, para que caiga en el día de hoy aunque la prueba corra a medianoche
  r := public.settle_course_checkout((c ->> 'checkout_id')::uuid, now(), 'pi_0b_cart', 36000, 'mxn', 'evt_0b_cart',
    '{"id":"evt_0b_cart"}');
  if r ->> 'status' is distinct from 'paid' then raise exception 'El carrito no quedó pagado, %', r; end if;
  insert into t select 'cart_' || case when x.product_id = pg_temp.id('PL1') then 'l1' else 'b2' end, x.id
    from public.orders x where x.checkout_id = (c ->> 'checkout_id')::uuid;
  insert into t values ('checkout', (c ->> 'checkout_id')::uuid);
end $$;

create or replace function pg_temp.ord(p_key text) returns uuid language sql as $$
  select t.o from t where t.k = p_key
$$;
select pg_temp.expect((select count(*) = 5 from t), 'Preparación. Debían quedar cuatro órdenes y la compra del carrito');

-- ===================================================================== B1. Permisos y forma
do $$
declare
  f text;
  c text;
  k text;
begin
  foreach f in array array['admin_search_orders(text, date, date, text, text, text, integer, integer)',
    'admin_order_detail(uuid)'] loop
    if has_function_privilege('anon', 'public.' || f, 'execute')
       or has_function_privilege('service_role', 'public.' || f, 'execute')
       or not has_function_privilege('authenticated', 'public.' || f, 'execute') then
      raise exception 'FALLA B1. Permisos de % distintos a los esperados', f;
    end if;
  end loop;
  foreach c in array array['select * from public.admin_search_orders()',
    format('select public.admin_order_detail(%L)', gen_random_uuid())] loop
    foreach k in array array['u1', 'in1'] loop
      perform pg_temp.as_user(k);
      perform pg_temp.expect(pg_temp.state(c) = '42501', 'B1. ' || k || ' debía recibir 42501 en ' || c);
      reset role;
    end loop;
    perform pg_temp.as_no_session();
    perform pg_temp.expect(pg_temp.state(c) = '28000', 'B1. Sin sesión debía recibir 28000 en ' || c);
    reset role;
    perform pg_temp.as_anon();
    perform pg_temp.expect(pg_temp.state(c) = '42501', 'B1. anon debía recibir 42501 en ' || c);
    reset role;
  end loop;
end $$;
select pg_temp.expect(
  (select count(*) = 2 and bool_and(p.prosecdef) and bool_and(p.provolatile = 's')
     and bool_and(exists (select 1 from unnest(p.proconfig) c where c like 'search_path=%'))
     and bool_and(not exists (select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
                              where a.grantee = 0))
   from pg_proc p
   where p.oid in ('public.admin_search_orders(text, date, date, text, text, text, integer, integer)'::regprocedure,
     'public.admin_order_detail(uuid)'::regprocedure)),
  'B1. Las dos funciones deben ser de solo lectura, security definer, con search_path fijo y sin permiso para public');

-- ===================================================================== B2. Filtros mal escritos
do $$
declare
  c text;
begin
  perform pg_temp.as_user('adm');
  foreach c in array array[
    $q$select * from public.admin_search_orders(p_status => 'pagada')$q$,
    $q$select * from public.admin_search_orders(p_method => 'efectivo')$q$,
    $q$select * from public.admin_search_orders(p_email => 'ab')$q$,
    $q$select * from public.admin_search_orders(p_reference => 'pi_')$q$,
    $q$select * from public.admin_search_orders(p_from => '2027-02-01', p_to => '2027-01-31')$q$] loop
    perform pg_temp.expect(pg_temp.state(c) = '22023', 'B2. Debía rechazarse ' || c);
  end loop;
  -- Vacío o con puros espacios es sin filtro, no un error
  perform pg_temp.expect(pg_temp.state($q$select * from public.admin_search_orders('  ', null, null, null, null, ' ')$q$)
    = 'ok', 'B2. Un filtro vacío no es un error');
  reset role;
end $$;

-- ===================================================================== B3. Por correo
select pg_temp.expect(pg_temp.ids(pg_temp.found('0b-alumno1@x.mx')) = array[pg_temp.ord('paid')],
  'B3. El correo completo debía traer solo su compra');
select pg_temp.expect(pg_temp.ids(pg_temp.found('  0B-ALUMNO1 ')) = array[pg_temp.ord('paid')],
  'B3. Parte del correo, en mayúsculas y con espacios, debía traer la misma compra');
select pg_temp.expect(
  pg_temp.ids(pg_temp.found('0b-alumno')) = pg_temp.sorted(array[pg_temp.ord('paid'), pg_temp.ord('pending')]),
  'B3. Parte del correo debía traer las compras de los dos alumnos');
select pg_temp.expect(pg_temp.ids(pg_temp.found('0b-otro_3')) =
    pg_temp.sorted(array[pg_temp.ord('cart_l1'), pg_temp.ord('cart_b2')]),
  'B3. El guion bajo del correo se busca tal cual');
select pg_temp.expect(jsonb_array_length(pg_temp.found('0b-%@x.mx')) = 0
  and jsonb_array_length(pg_temp.found('0b-alumno_@x.mx')) = 0,
  'B3. % y _ no deben servir de comodín');
select pg_temp.expect(jsonb_array_length(pg_temp.found('0b-nadie@x.mx')) = 0, 'B3. Un correo sin compras viene vacío');

-- ===================================================================== B4. Por estado y por forma de pago
select pg_temp.expect(pg_temp.ids(pg_temp.found('0b-', p_status => 'pending')) = array[pg_temp.ord('pending')],
  'B4. Pendientes debía traer solo la de OXXO');
select pg_temp.expect(pg_temp.ids(pg_temp.found('0b-', p_status => 'paid')) =
    pg_temp.sorted(array[pg_temp.ord('paid'), pg_temp.ord('cart_l1'), pg_temp.ord('cart_b2')]),
  'B4. Pagadas debía traer la suelta y las dos del carrito');
select pg_temp.expect(pg_temp.ids(pg_temp.found('0b-', p_method => 'oxxo')) = array[pg_temp.ord('pending')],
  'B4. OXXO debía traer solo la pendiente');
select pg_temp.expect(jsonb_array_length(pg_temp.found('0b-', p_method => 'card')) = 3
  and jsonb_array_length(pg_temp.found('0b-', p_method => 'spei')) = 0
  and jsonb_array_length(pg_temp.found('0b-', p_method => 'mercadopago')) = 0,
  'B4. Tarjeta debía traer tres y SPEI y Mercado Pago ninguna');
select pg_temp.expect(jsonb_array_length(pg_temp.found('0b-', p_status => 'paid', p_method => 'oxxo')) = 0,
  'B4. Los filtros se combinan, no se suman');

-- ===================================================================== B5. Por identificador
select pg_temp.expect(pg_temp.ids(pg_temp.found(p_reference => 'pi_0b_s1')) = array[pg_temp.ord('paid')],
  'B5. El cobro de la orden suelta debía traerla');
select pg_temp.expect(pg_temp.ids(pg_temp.found(p_reference => ' pi_0b_cart ')) =
    pg_temp.sorted(array[pg_temp.ord('cart_l1'), pg_temp.ord('cart_b2')]),
  'B5. El cobro del carrito debía traer sus dos hijas');
select pg_temp.expect(pg_temp.ids(pg_temp.found(p_reference => 'cs_test_0b_cart')) =
    pg_temp.sorted(array[pg_temp.ord('cart_l1'), pg_temp.ord('cart_b2')]),
  'B5. La sesión del carrito debía traer sus dos hijas');
select pg_temp.expect(pg_temp.ids(pg_temp.found(p_reference => pg_temp.ord('checkout')::text)) =
    pg_temp.sorted(array[pg_temp.ord('cart_l1'), pg_temp.ord('cart_b2')]),
  'B5. El id de la compra del carrito debía traer sus dos hijas');
select pg_temp.expect(pg_temp.ids(pg_temp.found(p_reference => upper(pg_temp.ord('pending')::text))) =
    array[pg_temp.ord('pending')], 'B5. El id de la orden, aun en mayúsculas, debía traerla');
select pg_temp.expect(jsonb_array_length(pg_temp.found(p_reference => 'pi_0b_')) = 0
  and jsonb_array_length(pg_temp.found(p_reference => 'PI_0B_S1')) = 0,
  'B5. El identificador de la pasarela se busca completo y tal cual');
select pg_temp.expect(jsonb_array_length(pg_temp.found('0b-alumno2', p_reference => 'pi_0b_s1')) = 0,
  'B5. El identificador también se combina con el correo');

-- ===================================================================== B6. Por fechas
do $$
declare
  v_today date := (now() at time zone 'America/Mexico_City')::date;
  v_paid uuid := pg_temp.ord('paid');
  v_pending uuid := pg_temp.ord('pending');
begin
  -- Todas se crearon hoy
  perform pg_temp.expect(jsonb_array_length(pg_temp.found('0b-', v_today, v_today)) = 4,
    'B6. Hoy debía traer las cuatro');
  perform pg_temp.expect(jsonb_array_length(pg_temp.found('0b-', v_today)) = 4
    and jsonb_array_length(pg_temp.found('0b-', null, v_today)) = 4,
    'B6. Con solo una de las dos fechas el otro lado queda abierto');
  -- La suelta se creó hoy y se pagó hace tres días. Sale por el día del pago
  perform pg_temp.expect(pg_temp.ids(pg_temp.found('0b-', v_today - 3, v_today - 3)) = array[v_paid],
    'B6. El día del pago debía traer la compra pagada ese día');
  perform pg_temp.expect(pg_temp.ids(pg_temp.found('0b-', v_today - 5, v_today - 1)) = array[v_paid],
    'B6. Un rango que cubre el pago debía traerla');
  perform pg_temp.expect(jsonb_array_length(pg_temp.found('0b-', v_today - 2, v_today - 1)) = 0
    and jsonb_array_length(pg_temp.found('0b-', v_today - 30, v_today - 4)) = 0
    and jsonb_array_length(pg_temp.found('0b-', v_today + 1)) = 0,
    'B6. Un rango sin compras ni pagos debía venir vacío');
  perform pg_temp.expect(jsonb_array_length(pg_temp.found('0b-', null, v_today - 1)) = 1,
    'B6. Hasta ayer solo debía traer la que se pagó antes');
  -- Una pendiente no tiene día de pago
  perform pg_temp.expect(pg_temp.ids(pg_temp.found('0b-alumno2', v_today, v_today)) = array[v_pending]
    and jsonb_array_length(pg_temp.found('0b-alumno2', v_today - 3, v_today - 1)) = 0,
    'B6. Una pendiente solo sale por el día en que se creó');
end $$;

-- ===================================================================== B7. La forma del renglón y las páginas
do $$
declare
  v_paid uuid := pg_temp.ord('paid');
  v_cart uuid := pg_temp.ord('cart_l1');
  v_checkout uuid := pg_temp.ord('checkout');
  v_row jsonb;
  v_list jsonb;
  v_new constant text[] := array['discount_mxn', 'provider', 'expires_at', 'coupon_code', 'checkout_id', 'total'];
  v_page jsonb;
begin
  select e into v_row from jsonb_array_elements(pg_temp.found(p_reference => 'pi_0b_s1')) e;
  perform pg_temp.as_user('adm');
  select to_jsonb(x) into v_list from public.admin_list_orders(null, 100, 0) x where x.id = v_paid;
  reset role;
  perform pg_temp.expect(v_list is not null and v_row - v_new = v_list - 'total',
    'B7. El renglón del buscador no trae lo mismo que la lista, ' || coalesce(v_row::text, 'nada'));
  perform pg_temp.expect((select array_agg(k order by k collate "C") from jsonb_object_keys(v_row) k) = array['alias',
    'charged_mxn', 'checkout_id', 'coupon_code', 'created_at', 'credits_applied_mxn', 'discount_mxn', 'email',
    'expires_at', 'id', 'incident_count', 'kind', 'list_price_mxn', 'method', 'paid_at', 'provider', 'status',
    'title', 'total', 'user_id'], 'B7. El renglón no trae las columnas del contrato');
  perform pg_temp.expect(v_row ->> 'email' = '0b-alumno1@x.mx' and v_row ->> 'alias' = '0B Alumno 1'
    and v_row ->> 'title' = '0B Materia Uno' and v_row ->> 'kind' = 'subject' and v_row ->> 'provider' = 'stripe'
    and (v_row ->> 'charged_mxn')::numeric = 500 and (v_row ->> 'discount_mxn')::numeric = 0
    and v_row -> 'coupon_code' = 'null'::jsonb and v_row -> 'checkout_id' = 'null'::jsonb
    and (v_row ->> 'total')::integer = 1, 'B7. La compra suelta no quedó como se esperaba, ' || v_row::text);
  -- La hija del carrito lleva su descuento, el cupón y la compra
  select e into v_row from jsonb_array_elements(pg_temp.found(p_reference => 'pi_0b_cart')) e
    where (e ->> 'id')::uuid = v_cart;
  perform pg_temp.expect(v_row ->> 'coupon_code' = '0BDIEZ' and (v_row ->> 'discount_mxn')::numeric = 10
    and (v_row ->> 'charged_mxn')::numeric = 90 and (v_row ->> 'checkout_id')::uuid = v_checkout
    and v_row ->> 'expires_at' is not null and (v_row ->> 'total')::integer = 2,
    'B7. La hija del carrito no quedó como se esperaba, ' || coalesce(v_row::text, 'nada'));
  -- Las páginas. El total es el de toda la búsqueda y no se repite ninguna
  v_page := pg_temp.found('0b-', p_limit => 3, p_offset => 0);
  perform pg_temp.expect(jsonb_array_length(v_page) = 3 and (v_page -> 0 ->> 'total')::integer = 4,
    'B7. La primera página debía traer tres de cuatro');
  perform pg_temp.expect(jsonb_array_length(pg_temp.found('0b-', p_limit => 3, p_offset => 3)) = 1
    and not (pg_temp.ids(pg_temp.found('0b-', p_limit => 3, p_offset => 3)) && pg_temp.ids(v_page)),
    'B7. La segunda página debía traer la que faltaba');
  perform pg_temp.expect(jsonb_array_length(pg_temp.found('0b-', p_limit => 0)) = 1
    and jsonb_array_length(pg_temp.found('0b-', p_limit => 5000, p_offset => -3)) = 4,
    'B7. Un tope o un inicio fuera de rango se acomodan');
end $$;

-- ===================================================================== D1. Una compra suelta pagada
do $$
declare
  d jsonb := pg_temp.detail(pg_temp.ord('paid'));
begin
  perform pg_temp.expect(d ->> 'id' = pg_temp.ord('paid')::text and (d ->> 'user_id')::uuid = pg_temp.id('u1')
    and d ->> 'email' = '0b-alumno1@x.mx' and d ->> 'alias' = '0B Alumno 1' and d ->> 'status' = 'paid'
    and d ->> 'method' = 'card' and d ->> 'provider' = 'stripe' and d ->> 'kind' = 'subject'
    and d ->> 'title' = '0B Materia Uno' and d -> 'block_title' = 'null'::jsonb
    and d -> 'subject_title' = 'null'::jsonb and (d ->> 'access_months')::integer = 12,
    'D1. Lo que se compró no quedó como se esperaba, ' || coalesce(d::text, 'nada'));
  perform pg_temp.expect(d ->> 'currency' = 'MXN' and (d ->> 'list_price_mxn')::numeric = 500
    and (d ->> 'credits_applied_mxn')::numeric = 0 and (d ->> 'discount_mxn')::numeric = 0
    and (d ->> 'charged_mxn')::numeric = 500 and d -> 'coupon_code' = 'null'::jsonb,
    'D1. Los montos no quedaron como se esperaba');
  perform pg_temp.expect(d ->> 'payment_intent_id' = 'pi_0b_s1' and d -> 'checkout_id' = 'null'::jsonb
    and d -> 'checkout_items' = 'null'::jsonb and d -> 'checkout_charged_mxn' = 'null'::jsonb,
    'D1. La pasarela no quedó como se esperaba');
  perform pg_temp.expect((d ->> 'paid_at')::timestamptz < (d ->> 'created_at')::timestamptz
    and (d ->> 'paid_at')::timestamptz = (select paid_at from public.orders where id = pg_temp.ord('paid'))
    and (d ->> 'incident_count')::integer = 0, 'D1. Las fechas no quedaron como se esperaba');
  perform pg_temp.expect(d -> 'access' ->> 'state' = 'active' and d -> 'access' ->> 'scope' = 'subject'
    and (d -> 'access' ->> 'ends_at')::timestamptz > now() and d -> 'access' -> 'revoked_at' = 'null'::jsonb
    and (d -> 'access' ->> 'id')::uuid = (select g.id from public.access_grants g where g.order_id = pg_temp.ord('paid')),
    'D1. El acceso que dio la compra no quedó como se esperaba, ' || coalesce((d -> 'access')::text, 'nada'));
  perform pg_temp.expect(d -> 'refund' = 'null'::jsonb and d -> 'reversal' = 'null'::jsonb
    and d -> 'dispute' = 'null'::jsonb, 'D1. Una compra sin devolución ni disputa no debía traerlas');
  perform pg_temp.expect((select array_agg(k order by k collate "C") from jsonb_object_keys(d) k) = array['access',
    'access_months', 'alias', 'block_title', 'charged_mxn', 'checkout_charged_mxn', 'checkout_id', 'checkout_items',
    'checkout_session_id', 'coupon_code', 'created_at', 'credits_applied_mxn', 'currency', 'discount_mxn', 'dispute',
    'email', 'expires_at', 'id', 'incident_count', 'kind', 'list_price_mxn', 'method', 'paid_at',
    'payment_intent_id', 'provider', 'refund', 'reversal', 'status', 'subject_title', 'title', 'updated_at',
    'user_id'], 'D1. El detalle no trae lo del contrato');
end $$;

-- ===================================================================== D2. Una hija del carrito
do $$
declare
  d jsonb := pg_temp.detail(pg_temp.ord('cart_l1'));
  b jsonb := pg_temp.detail(pg_temp.ord('cart_b2'));
begin
  perform pg_temp.expect(d ->> 'kind' = 'lesson' and d ->> 'title' = '0B Clase Uno'
    and d ->> 'block_title' = '0B Bloque Uno' and d ->> 'subject_title' = '0B Materia Uno',
    'D2. La clase debía venir con su unidad y su curso, ' || coalesce(d::text, 'nada'));
  perform pg_temp.expect(b ->> 'kind' = 'block' and b ->> 'title' = '0B Bloque Dos'
    and b -> 'block_title' = 'null'::jsonb and b ->> 'subject_title' = '0B Materia Dos'
    and (b ->> 'access_months')::integer = 6, 'D2. La unidad debía venir con su curso');
  perform pg_temp.expect(d ->> 'coupon_code' = '0BDIEZ' and (d ->> 'list_price_mxn')::numeric = 100
    and (d ->> 'discount_mxn')::numeric = 10 and (d ->> 'charged_mxn')::numeric = 90,
    'D2. El cupón y el descuento de la hija no quedaron como se esperaba');
  perform pg_temp.expect((d ->> 'checkout_id')::uuid = pg_temp.ord('checkout') and (d ->> 'checkout_items')::integer = 2
    and (d ->> 'checkout_charged_mxn')::numeric = 360 and d ->> 'checkout_session_id' = 'cs_test_0b_cart'
    and d ->> 'payment_intent_id' = 'pi_0b_cart' and d ->> 'expires_at' is not null,
    'D2. Lo de la compra del carrito no quedó como se esperaba');
  perform pg_temp.expect(d -> 'access' ->> 'state' = 'active' and d -> 'access' ->> 'scope' = 'lesson'
    and b -> 'access' ->> 'scope' = 'block', 'D2. Cada hija debía traer su propio acceso');
end $$;

-- ===================================================================== D3. Devolución, disputa y reversa
-- Una solicitud en espera sobre la clase del carrito
insert into public.course_refund_requests (order_id, user_id, request_reason, requested_by)
  values (pg_temp.ord('cart_l1'), pg_temp.id('u3'), 'Prueba 0B de devolución', pg_temp.id('u3'));
select pg_temp.expect(d -> 'refund' ->> 'status' = 'requested' and d -> 'refund' -> 'payout' = 'null'::jsonb
  and d -> 'refund' ->> 'is_exception' = 'false' and d -> 'refund' ->> 'requested_at' is not null
  and d -> 'refund' -> 'resolved_at' = 'null'::jsonb and d ->> 'status' = 'paid'
  and d -> 'access' ->> 'state' = 'active',
  'D3. La solicitud en espera no quedó como se esperaba, ' || coalesce((d -> 'refund')::text, 'nada'))
  from (select pg_temp.detail(pg_temp.ord('cart_l1')) as d) x;

-- La unidad del carrito se devuelve. La orden queda reembolsada y su acceso quitado
select public.reverse_course_order(pg_temp.ord('cart_b2'), 'refund', 'evt_0b_refund', '{"id":"evt_0b_refund"}');
select pg_temp.expect(d ->> 'status' = 'refunded' and d -> 'reversal' ->> 'reason' = 'refund'
  and d -> 'reversal' ->> 'created_at' is not null and d -> 'access' ->> 'state' = 'revoked'
  and d -> 'access' ->> 'revoke_reason' = 'refund' and d -> 'access' ->> 'revoked_at' is not null,
  'D3. La devolución no quedó como se esperaba, ' || coalesce(d::text, 'nada'))
  from (select pg_temp.detail(pg_temp.ord('cart_b2')) as d) x;
select pg_temp.expect(pg_temp.ids(pg_temp.found('0b-', p_status => 'refunded')) = array[pg_temp.ord('cart_b2')],
  'D3. Reembolsadas debía traer solo la devuelta');

-- Una disputa abierta sobre la suelta, y después perdida
select public.record_course_dispute(pg_temp.ord('paid'), 'dp_0b_1', 'opened', 'pi_0b_s1', '{"status":"needs_response"}');
select pg_temp.expect(d ->> 'status' = 'disputed' and d -> 'dispute' ->> 'kind' = 'opened'
  and d -> 'dispute' ->> 'created_at' is not null and d -> 'reversal' = 'null'::jsonb,
  'D3. La disputa abierta no quedó como se esperaba, ' || coalesce(d::text, 'nada'))
  from (select pg_temp.detail(pg_temp.ord('paid')) as d) x;
select pg_temp.expect(pg_temp.ids(pg_temp.found('0b-', p_status => 'disputed')) = array[pg_temp.ord('paid')],
  'D3. En disputa debía traer solo la disputada');
select public.reverse_course_order(pg_temp.ord('paid'), 'chargeback', 'evt_0b_lost', '{"id":"evt_0b_lost"}');
select pg_temp.expect(d -> 'reversal' ->> 'reason' = 'chargeback' and d -> 'access' ->> 'state' = 'revoked'
  and d -> 'access' ->> 'revoke_reason' = 'chargeback',
  'D3. El contracargo no quedó como se esperaba, ' || coalesce(d::text, 'nada'))
  from (select pg_temp.detail(pg_temp.ord('paid')) as d) x;

-- ===================================================================== D4. Sin acceso y sin orden
select pg_temp.expect(d ->> 'status' = 'pending' and d ->> 'method' = 'oxxo' and d -> 'paid_at' = 'null'::jsonb
  and d -> 'access' = 'null'::jsonb and d -> 'refund' = 'null'::jsonb and d -> 'payment_intent_id' = 'null'::jsonb
  and d ->> 'email' = '0b-alumno2@x.mx',
  'D4. Una pendiente no debía traer acceso ni pago, ' || coalesce(d::text, 'nada'))
  from (select pg_temp.detail(pg_temp.ord('pending')) as d) x;
select pg_temp.expect(pg_temp.detail(gen_random_uuid()) is null and pg_temp.detail(null) is null,
  'D4. Una orden que no existe debía venir en null');

-- ===================================================================== L1. Solo leen
do $$
declare
  v_paid uuid := pg_temp.ord('paid');
  v_actions bigint := (select count(*) from public.admin_course_actions);
  v_orders text := (select md5(string_agg(o.id::text || o.status || o.updated_at::text, ',' order by o.id))
    from public.orders o);
begin
  perform pg_temp.found('0b-');
  perform pg_temp.found(p_reference => 'pi_0b_cart');
  perform pg_temp.detail(v_paid);
  perform pg_temp.expect((select count(*) from public.admin_course_actions) = v_actions,
    'L1. Buscar y abrir una orden no debe dejar renglón en la bitácora del panel');
  perform pg_temp.expect(v_orders = (select md5(string_agg(o.id::text || o.status || o.updated_at::text, ','
    order by o.id)) from public.orders o), 'L1. Buscar y abrir una orden no debe mover ninguna orden');
end $$;

rollback;

\echo 'TODAS LAS PRUEBAS DEL BUSCADOR DE COMPRAS PASARON'
