-- Pruebas del libro de pagos a instructores (migración 20270210000001_instructor_payouts.sql). Corre sobre la misma base que
-- las demás, con usuarios y catálogo propios (prefijo f8) y dentro de una sola transacción que se deshace al final. Los
-- montos, el IVA de 16 y la regalía de 10 por ciento son datos de prueba. Prueba
--   P1  permisos por rol, ayudas internas cerradas y tablas cerradas a la API
--   P2  el instructor de cada venta. Se guarda al pagar, no se mueve al cambiar el curso de instructor, no se puede
--       cambiar, una orden sin pagar no lo tiene, un curso sin instructor toma el de hoy mientras ningún cierre la anote
--       con uno, una disputa ganada no lo llena, el llenado de las órdenes de antes no mueve updated_at y los títulos del
--       reporte siguen al mismo instructor que el dinero
--   P3  cerrar un mes. Lo que se rechaza (también sin tasa de IVA o sin regalía guardadas), quién puede y en qué orden
--   P4  el cierre de un mes recién terminado da lo mismo que su reporte, con su renglón en la bitácora
--   P5  lo que cambia después de un cierre entra como ajuste en el siguiente. Una devolución, un pago con fecha de un mes
--       cerrado y un curso sin instructor que recibe uno. Lo que no cambió no deja renglón
--   P6  borrar la cuenta de un alumno no deja ajuste y el libro conserva su venta. La venta del curso sin instructor que
--       ya pasó a uno no se mueve si el curso cambia otra vez de instructor, ni en el libro ni en el reporte
--   P7  los pagos. Lo que se rechaza, el tope de lo pendiente, la anulación, el saldo del admin y la bitácora
--   P8  lo que ve el instructor. Solo lo suyo, sin la ruta del comprobante ni el motivo de una anulación
--   P9  el libro solo se agrega y la suma de los cierres de un mes es su cuenta de hoy
\set ON_ERROR_STOP on

create or replace function pg_temp.id(k text) returns uuid language plpgsql immutable as $$
declare
  v text := '{
    "adm": "f8000000-0000-0000-0000-0000000000a1", "in1": "f8000000-0000-0000-0000-0000000000b1",
    "in2": "f8000000-0000-0000-0000-0000000000b2", "in3": "f8000000-0000-0000-0000-0000000000b3",
    "in4": "f8000000-0000-0000-0000-0000000000b4",
    "u1": "f8000000-0000-0000-0000-0000000000c1", "u2": "f8000000-0000-0000-0000-0000000000c2",
    "u3": "f8000000-0000-0000-0000-0000000000c3", "u4": "f8000000-0000-0000-0000-0000000000c4",
    "u5": "f8000000-0000-0000-0000-0000000000c5", "u6": "f8000000-0000-0000-0000-0000000000c6",
    "u7": "f8000000-0000-0000-0000-0000000000c7", "u8": "f8000000-0000-0000-0000-0000000000c8",
    "SA": "f8100000-0000-0000-0000-000000000001", "SB": "f8100000-0000-0000-0000-000000000002",
    "SN": "f8100000-0000-0000-0000-000000000003",
    "PA": "f8400000-0000-0000-0000-000000000001", "PB": "f8400000-0000-0000-0000-000000000002",
    "PN": "f8400000-0000-0000-0000-000000000003"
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

create or replace function pg_temp.tz() returns text language sql stable as $$
  select coalesce(public.commission_settings() ->> 'timezone', 'America/Mexico_City')
$$;

-- El primer día del mes de hace m meses, en la hora de la plataforma
create or replace function pg_temp.month(m integer) returns date language sql stable as $$
  select (date_trunc('month', now() at time zone pg_temp.tz()) - make_interval(months => m))::date
$$;

-- Hoy en la hora de la plataforma
create or replace function pg_temp.today() returns date language sql stable as $$
  select (now() at time zone pg_temp.tz())::date
$$;

-- Una orden suelta pagada a la mitad del mes de hace m meses. Devuelve la orden
create or replace function pg_temp.pay(u text, p text, cents bigint, m integer) returns uuid language plpgsql as $$
declare
  v_tag text := u || '_' || p;
  o uuid;
  r jsonb;
begin
  o := (public.open_course_order(pg_temp.id(u), pg_temp.id(p), 'card') ->> 'order_id')::uuid;
  r := public.settle_course_order(o, (pg_temp.month(m)::timestamp + interval '14 days') at time zone pg_temp.tz(),
    'pi_f8_' || v_tag, cents, 'mxn', 'evt_f8_' || v_tag, jsonb_build_object('id', 'evt_f8_' || v_tag));
  if r ->> 'status' <> 'paid' then raise exception 'La orden % no quedó pagada, %', v_tag, r; end if;
  return o;
end $$;

-- Qué instructor es, con su llave de prueba. none es sin instructor
create or replace function pg_temp.who(v uuid) returns text language sql immutable as $$
  select case when v is null then 'none' else coalesce(
    (select k from unnest(array['adm', 'in1', 'in2', 'in3', 'in4']) as k where pg_temp.id(k) = v), 'otro') end
$$;

-- El reporte vivo de hace m meses, un renglón por instructor. Pedidos, cobrado, IVA, sin IVA, devuelto, comisión, base,
-- regalía y lo que le toca
create or replace function pg_temp.live(p_m integer) returns text language sql as $$
  select coalesce(string_agg(pg_temp.who(x.instructor_id) || ' ' || concat_ws(' ', x.orders, x.gross_mxn, x.iva_mxn,
      x.net_of_iva_mxn, x.refunded_mxn, x.commission_mxn, x.royalty_base_mxn, x.royalty_mxn, x.balance_mxn), ' | '
      order by pg_temp.who(x.instructor_id)), 'nada')
  from public.royalty_report_rows(pg_temp.month(p_m)::timestamp at time zone pg_temp.tz(),
    (pg_temp.month(p_m)::timestamp + interval '1 month') at time zone pg_temp.tz()) x
$$;

-- Lo que el libro dice hoy del mes de venta de hace m meses, sumando todos sus cierres. Un instructor que quedó en cero
-- no sale, igual que en el reporte
create or replace function pg_temp.booked(p_m integer) returns text language sql as $$
  select coalesce(string_agg(g.who || ' ' || concat_ws(' ', g.orders, g.gross, g.iva, g.net, g.refunded, g.commission,
      g.base, g.royalty, g.balance), ' | ' order by g.who), 'nada')
  from (
    select pg_temp.who(l.instructor_id) as who, sum(l.orders) as orders, sum(l.gross_mxn) as gross,
      sum(l.iva_mxn) as iva, sum(l.net_of_iva_mxn) as net, sum(l.refunded_mxn) as refunded,
      sum(l.commission_mxn) as commission, sum(l.royalty_base_mxn) as base, sum(l.royalty_mxn) as royalty,
      sum(l.balance_mxn) as balance
    from public.instructor_close_lines l
    where l.source_month = pg_temp.month(p_m)
    group by l.instructor_id
    having (sum(l.orders), sum(l.gross_mxn), sum(l.iva_mxn), sum(l.net_of_iva_mxn), sum(l.refunded_mxn),
      sum(l.commission_mxn), sum(l.royalty_base_mxn), sum(l.royalty_mxn), sum(l.balance_mxn))
      <> (0, 0, 0, 0, 0, 0, 0, 0, 0)
  ) g
$$;

-- Los renglones del cierre de hace c meses. Cada uno empieza con su mes de venta (M3 es hace tres meses) y su instructor
create or replace function pg_temp.closed(p_c integer) returns text language sql as $$
  select coalesce(string_agg(x.line, ' | ' order by x.line), 'nada')
  from (
    select 'M' || (select g from generate_series(0, 36) as g where pg_temp.month(g) = l.source_month) || ' '
      || pg_temp.who(l.instructor_id) || ' ' || concat_ws(' ', l.orders, l.gross_mxn, l.iva_mxn, l.net_of_iva_mxn,
      l.refunded_mxn, l.commission_mxn, l.royalty_base_mxn, l.royalty_mxn, l.balance_mxn) as line
    from public.instructor_close_lines l where l.close_month = pg_temp.month(p_c)
  ) x
$$;

-- Cierra el mes de hace m meses como el admin. La fecha del mes cerrado o el código del error. El mes se calcula antes de
-- cambiar de rol, porque commission_settings no está abierta para authenticated
create or replace function pg_temp.close_month(p_m integer, k text default 'adm') returns text language plpgsql as $$
declare
  v_month date := pg_temp.month(p_m);
  v text;
begin
  perform pg_temp.as_user(k);
  begin
    v := public.admin_close_royalty_month(v_month)::text;
  exception when others then
    v := sqlstate;
  end;
  execute 'reset role';
  return v;
end $$;

-- Anota un pago como el admin. El id del pago o el código del error
create or replace function pg_temp.payout(
  k text, p_m integer, amount numeric, paid date default pg_temp.today(), ref text default 'SPEI de prueba',
  path text default null
) returns text language plpgsql as $$
declare
  v_who uuid := case when k is null then null else pg_temp.id(k) end;
  v_month date := pg_temp.month(p_m);
  v text;
begin
  perform pg_temp.as_user('adm');
  begin
    v := public.admin_record_instructor_payout(v_who, v_month, amount, paid, ref, path)::text;
  exception when others then
    v := sqlstate;
  end;
  execute 'reset role';
  return v;
end $$;

-- Anula un pago como el admin. El id de la anulación o el código del error
create or replace function pg_temp.void_payout(p bigint, why text) returns text language plpgsql as $$
declare
  v text;
begin
  perform pg_temp.as_user('adm');
  begin
    v := public.admin_void_instructor_payout(p, why)::text;
  exception when others then
    v := sqlstate;
  end;
  execute 'reset role';
  return v;
end $$;

-- El saldo como lo ve el admin
create or replace function pg_temp.balance() returns jsonb language plpgsql as $$
declare
  v jsonb;
begin
  perform pg_temp.as_user('adm');
  v := public.admin_instructor_balance();
  execute 'reset role';
  return v;
end $$;

-- Lo que ve un instructor de sus pagos
create or replace function pg_temp.mine(k text) returns jsonb language plpgsql as $$
declare
  v jsonb;
begin
  perform pg_temp.as_user(k);
  v := public.instr_my_payouts();
  execute 'reset role';
  return v;
end $$;

-- El reporte de un mes, como lo pide el admin
create or replace function pg_temp.report(d date) returns jsonb language plpgsql as $$
declare
  v jsonb;
begin
  perform pg_temp.as_user('adm');
  v := public.admin_royalty_report(d);
  execute 'reset role';
  return v;
end $$;

-- Lo que le toca a un instructor en un mes según Mis ventas. null si ese mes no tiene renglón
create or replace function pg_temp.instr_balance(k text, d date) returns numeric language plpgsql as $$
declare
  v numeric;
begin
  perform pg_temp.as_user(k);
  select x.balance_mxn into v from public.instr_royalty_by_month(6) x where x.month = d;
  execute 'reset role';
  return v;
end $$;

-- El renglón de un instructor en el saldo del admin
create or replace function pg_temp.owed_row(k text) returns jsonb language sql as $$
  select e.value from jsonb_array_elements(pg_temp.balance() -> 'rows') e where e.value ->> 'instructor_id' = pg_temp.id(k)::text
$$;

begin;

-- ===================================================================== Preparación, como dueño de la base
-- Las compras de las pruebas de antes pasan a una fecha que todavía no llega, la regalía empieza de cero con una sola tasa
-- de IVA desde siempre, y el libro empieza vacío. Todo regresa con el rollback
set local session_replication_role = replica;
update public.orders set paid_at = now() + interval '1 year' where paid_at is not null;
delete from public.platform_royalty_terms;
delete from public.platform_tax_terms;
delete from public.instructor_payouts;
delete from public.instructor_close_lines;
delete from public.instructor_close_orders;
delete from public.instructor_month_closes;
set local session_replication_role = origin;
insert into public.platform_tax_terms (effective_from, iva_pct, isr_withholding_pct, iva_withholding_pct)
  values ('-infinity', 16, 0, 0);

insert into auth.users (id, email, raw_user_meta_data)
  select pg_temp.id(k), 'f8-' || k || '@x.mx', jsonb_build_object('alias', 'F8 ' || k)
  from unnest(array['adm', 'in1', 'in2', 'in3', 'in4', 'u1', 'u2', 'u3', 'u4', 'u5', 'u6', 'u7', 'u8']) as k;
update public.user_roles set role = 'admin' where user_id = pg_temp.id('adm');
update public.user_roles set role = 'instructor'
  where user_id in (pg_temp.id('in1'), pg_temp.id('in2'), pg_temp.id('in3'), pg_temp.id('in4'));
insert into public.subjects (id, slug, title, instructor_id, status, position) values
  (pg_temp.id('SA'), 'f8-materia-a', 'F8 Materia A', pg_temp.id('in1'), 'published', 1),
  (pg_temp.id('SB'), 'f8-materia-b', 'F8 Materia B', pg_temp.id('in2'), 'published', 2),
  (pg_temp.id('SN'), 'f8-materia-n', 'F8 Materia N', null, 'published', 3);
insert into public.products (id, kind, lesson_id, block_id, subject_id, plan, access_months, visible) values
  (pg_temp.id('PA'), 'subject', null, null, pg_temp.id('SA'), null, 12, true),
  (pg_temp.id('PB'), 'subject', null, null, pg_temp.id('SB'), null, 12, true),
  (pg_temp.id('PN'), 'subject', null, null, pg_temp.id('SN'), null, 12, true);
insert into public.product_prices (product_id, amount_mxn, billing) values
  (pg_temp.id('PA'), 1000.00, 'one_time'), (pg_temp.id('PB'), 500.00, 'one_time'),
  (pg_temp.id('PN'), 1000.00, 'one_time');
select pg_temp.as_user('adm');
select pg_temp.expect(public.admin_set_royalty('[{"label":"Parte A","pct":6},{"label":"Parte B","pct":4}]'),
  'Preparación. La regalía de prueba debía guardarse');
reset role;

-- ===================================================================== P1. Permisos
do $$
declare
  f text;
  c text;
  k text;
begin
  foreach f in array array['admin_close_royalty_month(date)',
    'admin_record_instructor_payout(uuid, date, numeric, date, text, text)', 'admin_void_instructor_payout(bigint, text)',
    'admin_instructor_balance()', 'admin_royalty_report(date)', 'instr_my_payouts()'] loop
    if has_function_privilege('anon', 'public.' || f, 'execute')
       or has_function_privilege('service_role', 'public.' || f, 'execute')
       or not has_function_privilege('authenticated', 'public.' || f, 'execute') then
      raise exception 'FALLA P1. Permisos de % distintos a los esperados', f;
    end if;
  end loop;
  foreach f in array array['orders_sale_instructor()', 'instructor_ledger_append_only()', 'instructor_pending_mxn(uuid)',
    'sales_course_order_rows(timestamptz, timestamptz)', 'sales_course_rows(timestamptz, timestamptz)',
    'sales_tax_order_rows(timestamptz, timestamptz)', 'sales_tax_rows(timestamptz, timestamptz)',
    'admin_action_group(text)'] loop
    if has_function_privilege('anon', 'public.' || f, 'execute')
       or has_function_privilege('authenticated', 'public.' || f, 'execute')
       or has_function_privilege('service_role', 'public.' || f, 'execute') then
      raise exception 'FALLA P1. La API puede ejecutar la ayuda interna %', f;
    end if;
  end loop;
  -- Las que leen o escriben dinero son security definer con search_path fijo
  if exists (
    select 1 from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.proname in ('orders_sale_instructor', 'instructor_pending_mxn', 'sales_course_order_rows',
        'sales_tax_order_rows', 'admin_close_royalty_month', 'admin_record_instructor_payout',
        'admin_void_instructor_payout', 'admin_instructor_balance', 'instr_my_payouts')
      and not (p.prosecdef and exists (select 1 from unnest(p.proconfig) x where x like 'search_path=%'))
  ) then
    raise exception 'FALLA P1. Una función del libro no es security definer con search_path fijo';
  end if;
  foreach f in array array['instructor_month_closes', 'instructor_close_orders', 'instructor_close_lines',
    'instructor_payouts'] loop
    if exists (select 1 from unnest(array['anon', 'authenticated', 'service_role']) g
        where has_table_privilege(g, 'public.' || f, 'select, insert, update, delete, truncate'))
       or not (select relrowsecurity from pg_class where oid = ('public.' || f)::regclass) then
      raise exception 'FALLA P1. La tabla % quedó abierta a la API', f;
    end if;
  end loop;
  if exists (select 1 from unnest(array['anon', 'authenticated', 'service_role']) g
      where has_sequence_privilege(g, 'public.instructor_payouts_id_seq', 'usage, select, update')
        or has_sequence_privilege(g, 'public.instructor_close_lines_id_seq', 'usage, select, update')) then
    raise exception 'FALLA P1. Una secuencia del libro quedó abierta a la API';
  end if;
  foreach c in array array[
    format('select public.admin_close_royalty_month(%L)', pg_temp.month(1)),
    format('select public.admin_record_instructor_payout(%L, %L, 1, current_date, %L)', pg_temp.id('in1'),
      pg_temp.month(1), 'x'),
    'select public.admin_void_instructor_payout(1, ''motivo'')',
    'select public.admin_instructor_balance()'] loop
    foreach k in array array['u1', 'in1'] loop
      perform pg_temp.as_user(k);
      perform pg_temp.expect(pg_temp.state(c) = '42501', 'P1. ' || k || ' debía recibir 42501 en ' || c);
      reset role;
    end loop;
    perform pg_temp.as_no_session();
    perform pg_temp.expect(pg_temp.state(c) = '28000', 'P1. Sin sesión debía recibir 28000 en ' || c);
    reset role;
  end loop;
  perform pg_temp.as_user('u1');
  perform pg_temp.expect(pg_temp.state('select public.instr_my_payouts()') = '42501',
    'P1. Un alumno no debía leer los pagos de un instructor');
  reset role;
  perform pg_temp.as_no_session();
  perform pg_temp.expect(pg_temp.state('select public.instr_my_payouts()') = '28000',
    'P1. Sin sesión debía recibir 28000 en instr_my_payouts');
  reset role;
end $$;

-- ===================================================================== P2. El instructor de cada venta
create temp table sale (k text primary key, o uuid);
insert into sale select 's1', pg_temp.pay('u1', 'PA', 100000, 3);
select pg_temp.expect((select instructor_id_at_sale = pg_temp.id('in1') from public.orders where id = (select o from sale where k = 's1')),
  'P2. La venta debía guardar el instructor que tenía el curso');
-- El curso cambia de instructor. La venta nueva es del nuevo y la de antes se queda con el suyo
update public.subjects set instructor_id = pg_temp.id('in2') where id = pg_temp.id('SA');
insert into sale select 's2', pg_temp.pay('u2', 'PA', 100000, 3);
select pg_temp.expect(
  (select instructor_id_at_sale = pg_temp.id('in2') from public.orders where id = (select o from sale where k = 's2'))
  and (select instructor_id_at_sale = pg_temp.id('in1') from public.orders where id = (select o from sale where k = 's1')),
  'P2. Cambiar el instructor del curso movió una venta ya cobrada');
-- Con el curso en manos de alguien más, el reporte y Mis ventas siguen dando cada venta a quien la tenía
update public.subjects set instructor_id = pg_temp.id('in3') where id = pg_temp.id('SA');
select pg_temp.expect(pg_temp.live(3) =
    'in1 1 1000.00 137.93 862.07 0.00 0.00 862.07 86.21 775.86 | in2 1 1000.00 137.93 862.07 0.00 0.00 862.07 86.21 775.86',
  'P2. El reporte debía quedarse con el instructor de cada venta, ' || pg_temp.live(3));
select pg_temp.expect(
  (select e.value -> 'courses' = '["F8 Materia A"]'::jsonb
   from jsonb_array_elements(r -> 'rows') e where e.value ->> 'instructor_id' = pg_temp.id('in1')::text)
  and (select e.value -> 'courses' = '["F8 Materia A"]'::jsonb
   from jsonb_array_elements(r -> 'rows') e where e.value ->> 'instructor_id' = pg_temp.id('in2')::text)
  and not exists (select 1 from jsonb_array_elements(r -> 'rows') e
    where e.value ->> 'instructor_id' = pg_temp.id('in3')::text),
  'P2. Los títulos del reporte debían ir con el instructor de la venta, ' || (r -> 'rows')::text)
from (select pg_temp.report(pg_temp.month(3)) as r) x;
select pg_temp.expect(pg_temp.instr_balance('in1', pg_temp.month(3)) = 775.86,
  'P2. Mis ventas del instructor de antes perdió su venta');
select pg_temp.expect(pg_temp.instr_balance('in3', pg_temp.month(3)) is null,
  'P2. El instructor nuevo vio ventas que no le tocan');
update public.subjects set instructor_id = pg_temp.id('in1') where id = pg_temp.id('SA');
-- La columna no se cambia a mano, ni con la marca del llenado
select pg_temp.expect(pg_temp.state(format('update public.orders set instructor_id_at_sale = %L where id = %L',
    pg_temp.id('in2'), (select o from sale where k = 's1'))) = '42501',
  'P2. Se pudo cambiar el instructor de una venta');
select set_config('app.sale_instructor_backfill', 'on', true);
select pg_temp.expect(pg_temp.state(format('update public.orders set instructor_id_at_sale = %L where id = %L',
    pg_temp.id('in2'), (select o from sale where k = 's1'))) = '42501',
  'P2. La marca del llenado cambió el instructor de una venta que ya lo tenía');
select set_config('app.sale_instructor_backfill', '', true);
-- Una orden abierta sin pagar no tiene instructor. Abrirla y leerla van en dos sentencias, una sola no ve la orden nueva
create temp table p2_open on commit drop as
  select (public.open_course_order(pg_temp.id('u8'), pg_temp.id('PA'), 'card') ->> 'order_id')::uuid as id;
select pg_temp.expect(
  (select o.status = 'pending' and o.instructor_id_at_sale is null
   from public.orders o join p2_open p on p.id = o.id),
  'P2. Una orden sin pagar no debía tener instructor');
-- Un curso sin instructor. La venta no guarda ninguno y cuenta con el que el curso tenga hoy
insert into sale select 's3', pg_temp.pay('u3', 'PN', 100000, 3);
select pg_temp.expect((select instructor_id_at_sale is null from public.orders where id = (select o from sale where k = 's3'))
  and pg_temp.live(3) like '%none 1 1000.00 137.93 862.07 0.00 0.00 862.07 0.00 862.07',
  'P2. La venta de un curso sin instructor debía ir en su renglón, ' || pg_temp.live(3));
update public.subjects set instructor_id = pg_temp.id('in3') where id = pg_temp.id('SN');
select pg_temp.expect(pg_temp.live(3) like '%in3 1 1000.00 137.93 862.07 0.00 0.00 862.07 86.21 775.86'
  and pg_temp.live(3) not like '%none%'
  and (select instructor_id_at_sale is null from public.orders where id = (select o from sale where k = 's3')),
  'P2. Una venta sin instructor debía contar con el que el curso tiene hoy, ' || pg_temp.live(3));
update public.subjects set instructor_id = null where id = pg_temp.id('SN');
-- El llenado de las órdenes de antes, como lo hace la migración. Con la marca toma el instructor que el curso tiene hoy y
-- no mueve updated_at. Sin la marca no llena nada. La orden se deja sin instructor con el disparador apartado
savepoint backfill;
set local session_replication_role = replica;
update public.orders set instructor_id_at_sale = null, updated_at = '2026-06-01T12:00:00Z'
  where id = (select o from sale where k = 's2');
set local session_replication_role = origin;
select set_config('app.sale_instructor_backfill', 'on', true);
update public.orders set instructor_id_at_sale = null where id = (select o from sale where k = 's2');
select set_config('app.sale_instructor_backfill', '', true);
select pg_temp.expect((select instructor_id_at_sale = pg_temp.id('in1') and updated_at = '2026-06-01T12:00:00Z'
    from public.orders where id = (select o from sale where k = 's2')),
  'P2. El llenado debía tomar el instructor de hoy sin mover updated_at');
set local session_replication_role = replica;
update public.orders set instructor_id_at_sale = null where id = (select o from sale where k = 's2');
set local session_replication_role = origin;
update public.orders set instructor_id_at_sale = null where id = (select o from sale where k = 's2');
select pg_temp.expect((select instructor_id_at_sale is null from public.orders where id = (select o from sale where k = 's2')),
  'P2. Sin la marca no se debía llenar el instructor');
rollback to savepoint backfill;
-- Una disputa ganada regresa la orden a pagada, pero no llena el instructor de una venta que no lo tenía, aunque el curso
-- ya tenga uno
savepoint dispute_won;
update public.subjects set instructor_id = pg_temp.id('in3') where id = pg_temp.id('SN');
-- Registrar la disputa y leer la orden van en sentencias separadas, una sola lee la foto de antes
select pg_temp.expect(
  public.record_course_dispute((select o from sale where k = 's3'), 'dp_f8_s3', 'opened', 'pi_f8_u3_PN',
    '{"status":"needs_response"}'::jsonb) ->> 'status' = 'opened',
  'P2. La disputa de prueba no se registró');
select pg_temp.expect(
  (select status = 'disputed' from public.orders where id = (select o from sale where k = 's3')),
  'P2. La disputa de prueba debía dejar la orden en disputa');
select pg_temp.expect(
  public.record_course_dispute((select o from sale where k = 's3'), 'dp_f8_s3', 'won', 'pi_f8_u3_PN',
    '{"status":"won"}'::jsonb) ->> 'restored' = 'true',
  'P2. La disputa ganada no regresó la orden a pagada');
select pg_temp.expect(
  (select status = 'paid' and instructor_id_at_sale is null from public.orders
    where id = (select o from sale where k = 's3')),
  'P2. Una disputa ganada llenó el instructor de una venta que no lo tenía');
rollback to savepoint dispute_won;

-- ===================================================================== P3. Cerrar un mes, lo que se rechaza
select pg_temp.expect(pg_temp.close_month(0) = '22023', 'P3. Se cerró el mes que todavía no termina');
select pg_temp.expect(pg_temp.close_month(-1) = '22023', 'P3. Se cerró un mes que viene');
select pg_temp.expect(pg_temp.close_month(null) = '22023', 'P3. Se cerró un mes vacío');
select pg_temp.as_user('adm');
select pg_temp.expect(pg_temp.state('select public.admin_close_royalty_month(''2019-12-01'')') = '22023'
  and pg_temp.state('select public.admin_close_royalty_month(''infinity'')') = '22023',
  'P3. Se cerró un mes de antes de 2020 o infinito');
reset role;
-- Sin tasa de IVA guardada no se cierra
savepoint no_taxes;
set local session_replication_role = replica;
delete from public.platform_tax_terms;
set local session_replication_role = origin;
select pg_temp.expect(pg_temp.close_month(3) = '22023', 'P3. Se cerró un mes sin tasa de IVA');
rollback to savepoint no_taxes;
-- Sin la regalía de la plataforma tampoco. La primera que se guarda vale desde siempre y movería los meses ya cerrados
savepoint no_royalty;
set local session_replication_role = replica;
delete from public.platform_royalty_terms;
set local session_replication_role = origin;
select pg_temp.expect(pg_temp.close_month(3) = '22023', 'P3. Se cerró un mes sin la regalía de la plataforma');
rollback to savepoint no_royalty;
select pg_temp.expect(pg_temp.close_month(3, 'in1') = '42501' and pg_temp.close_month(3, 'u1') = '42501',
  'P3. Alguien que no es admin cerró un mes');
select pg_temp.expect(not exists (select 1 from public.instructor_month_closes), 'P3. Un rechazo dejó un cierre');

-- ===================================================================== P4. El primer cierre da lo mismo que el reporte
select pg_temp.expect(pg_temp.close_month(3) = pg_temp.month(3)::text, 'P4. El primer cierre debía aceptarse');
select pg_temp.expect(pg_temp.closed(3) =
    'M3 in1 1 1000.00 137.93 862.07 0.00 0.00 862.07 86.21 775.86 | '
    || 'M3 in2 1 1000.00 137.93 862.07 0.00 0.00 862.07 86.21 775.86 | '
    || 'M3 none 1 1000.00 137.93 862.07 0.00 0.00 862.07 0.00 862.07',
  'P4. El cierre no quedó como se esperaba, ' || pg_temp.closed(3));
select pg_temp.expect(pg_temp.booked(3) = pg_temp.live(3),
  'P4. El cierre debía dar lo mismo que el reporte, ' || pg_temp.booked(3) || ' contra ' || pg_temp.live(3));
select pg_temp.expect((select count(*) = 3 from public.instructor_close_orders where close_month = pg_temp.month(3)),
  'P4. Faltó la foto de alguna venta');
select pg_temp.expect((select closed_by = pg_temp.id('adm') from public.instructor_month_closes where month = pg_temp.month(3)),
  'P4. El cierre no guardó quién lo hizo');
select pg_temp.expect((select count(*) = 1 from public.admin_course_actions a
    where a.actor_id = pg_temp.id('adm') and a.action = 'royalty_month_closed' and a.target_id = pg_temp.month(3)::text
      and (a.detail ->> 'lines')::integer = 3 and (a.detail ->> 'adjustments')::integer = 0
      and (a.detail ->> 'owed_mxn')::numeric = 1551.72),
  'P4. El cierre debía dejar su renglón en la bitácora');
select pg_temp.expect(public.admin_action_group('royalty_month_closed') = 'royalty'
  and public.admin_action_group('royalty_payout_recorded') = 'royalty'
  and public.admin_action_group('royalty_payout_voided') = 'royalty'
  and public.admin_action_group('royalty_updated') = 'royalty'
  and public.admin_action_group('commission_payout_recorded') = 'commissions',
  'P4. Las acciones del libro debían ir al grupo de la regalía');
-- El mismo mes otra vez, uno anterior y uno que se salta el que sigue
select pg_temp.expect(pg_temp.close_month(3) = '22023', 'P4. Se cerró dos veces el mismo mes');
select pg_temp.expect(pg_temp.close_month(4) = '22023', 'P4. Se cerró un mes de antes del último cerrado');
select pg_temp.expect(pg_temp.close_month(1) = '22023', 'P4. Se cerró un mes saltando el que sigue');
select pg_temp.expect((select count(*) = 1 from public.instructor_month_closes), 'P4. Un rechazo dejó un cierre');

-- ===================================================================== P5. Lo que cambia después de un cierre
-- La venta de in1 del mes cerrado se devuelve, llega un pago con fecha de ese mes y el curso sin instructor recibe uno.
-- Además hay ventas del mes que sigue
select public.reverse_course_order((select o from sale where k = 's1'), 'refund', 'evt_f8_back1', '{"id":"evt_f8_back1"}');
insert into sale select 's4', pg_temp.pay('u4', 'PB', 50000, 3);
update public.subjects set instructor_id = pg_temp.id('in3') where id = pg_temp.id('SN');
insert into sale select 's5', pg_temp.pay('u5', 'PA', 100000, 2);
insert into sale select 's6', pg_temp.pay('u6', 'PA', 100000, 2);
-- El mes cerrado no se mueve
select pg_temp.expect(pg_temp.booked(3) <> pg_temp.live(3) and (pg_temp.balance() -> 'closes' -> 0 ->> 'owed_mxn')::numeric = 1551.72,
  'P5. El mes cerrado se movió antes del siguiente cierre');
select pg_temp.expect(pg_temp.close_month(2) = pg_temp.month(2)::text, 'P5. El segundo cierre debía aceptarse');
select pg_temp.expect(pg_temp.closed(2) =
    'M2 in1 2 2000.00 275.86 1724.14 0.00 0.00 1724.14 172.41 1551.73 | '
    || 'M3 in1 0 0.00 0.00 0.00 862.07 0.00 -862.07 -86.21 -775.86 | '
    || 'M3 in2 1 500.00 68.97 431.03 0.00 0.00 431.03 43.10 387.93 | '
    || 'M3 in3 1 1000.00 137.93 862.07 0.00 0.00 862.07 86.21 775.86 | '
    || 'M3 none -1 -1000.00 -137.93 -862.07 0.00 0.00 -862.07 0.00 -862.07',
  'P5. Los ajustes del segundo cierre no quedaron como se esperaba, ' || pg_temp.closed(2));
-- El primer cierre sigue igual y la suma de los dos es la cuenta de hoy del mes cerrado
select pg_temp.expect(pg_temp.closed(3) like 'M3 in1 1 1000.00 137.93 862.07 0.00 0.00 862.07 86.21 775.86 | %'
  and pg_temp.booked(3) = pg_temp.live(3) and pg_temp.booked(2) = pg_temp.live(2),
  'P5. La suma de los cierres debía ser la cuenta de hoy, ' || pg_temp.booked(3) || ' contra ' || pg_temp.live(3));
-- Solo la venta devuelta, la que llegó tarde y la que cambió de instructor dejan una foto nueva, más las dos del mes
select pg_temp.expect((select count(*) = 5 from public.instructor_close_orders where close_month = pg_temp.month(2))
  and (select count(*) = 0 from public.instructor_close_orders
    where close_month = pg_temp.month(2) and order_id = (select o from sale where k = 's2')),
  'P5. Una venta que no cambió dejó otra foto');
select pg_temp.expect((select count(*) = 1 from public.admin_course_actions a
    where a.action = 'royalty_month_closed' and a.target_id = pg_temp.month(2)::text
      and (a.detail ->> 'lines')::integer = 5 and (a.detail ->> 'adjustments')::integer = 4
      and (a.detail ->> 'owed_mxn')::numeric = 1939.66),
  'P5. El segundo cierre no dejó su renglón como se esperaba');

-- ===================================================================== P6. Borrar la cuenta de un alumno
delete from auth.users where id = pg_temp.id('u6');
select pg_temp.expect(not exists (select 1 from public.orders where id = (select o from sale where k = 's6'))
  and exists (select 1 from public.instructor_close_orders where order_id = (select o from sale where k = 's6')),
  'P6. La orden debía desaparecer y su foto quedarse en el libro');
select pg_temp.expect(pg_temp.live(2) = 'in1 1 1000.00 137.93 862.07 0.00 0.00 862.07 86.21 775.86',
  'P6. El reporte vivo debía perder la venta, ' || pg_temp.live(2));
insert into sale select 's7', pg_temp.pay('u7', 'PA', 100000, 1);
-- El curso que no tenía instructor pasa de in3 a in4. Su venta ya se le anotó a in3 en el segundo cierre y ahí se queda,
-- en el reporte, en Mis ventas y en sus títulos
update public.subjects set instructor_id = pg_temp.id('in4') where id = pg_temp.id('SN');
select pg_temp.expect(pg_temp.live(3) like '%in3 1 1000.00 137.93 862.07 0.00 0.00 862.07 86.21 775.86%'
  and pg_temp.live(3) not like '%in4%' and pg_temp.live(3) not like '%none%'
  and pg_temp.instr_balance('in3', pg_temp.month(3)) = 775.86
  and pg_temp.instr_balance('in4', pg_temp.month(3)) is null,
  'P6. La venta que el libro ya le anotó a in3 se movió al nuevo instructor del curso, ' || pg_temp.live(3));
select pg_temp.expect(
  (select e.value -> 'courses' = '["F8 Materia N"]'::jsonb
   from jsonb_array_elements(r -> 'rows') e where e.value ->> 'instructor_id' = pg_temp.id('in3')::text)
  and not exists (select 1 from jsonb_array_elements(r -> 'rows') e
    where e.value ->> 'instructor_id' = pg_temp.id('in4')::text),
  'P6. Los títulos del reporte debían seguir con in3, ' || (r -> 'rows')::text)
from (select pg_temp.report(pg_temp.month(3)) as r) x;
select pg_temp.expect(pg_temp.close_month(1) = pg_temp.month(1)::text, 'P6. El tercer cierre debía aceptarse');
select pg_temp.expect(pg_temp.closed(1) = 'M1 in1 1 1000.00 137.93 862.07 0.00 0.00 862.07 86.21 775.86',
  'P6. Borrar la cuenta de un alumno o cambiar otra vez el instructor del curso dejó un ajuste, ' || pg_temp.closed(1));
select pg_temp.expect((select count(*) = 1 from public.instructor_close_orders where close_month = pg_temp.month(1)),
  'P6. El tercer cierre solo debía guardar la foto de la venta nueva');
select pg_temp.expect(pg_temp.booked(2) = 'in1 2 2000.00 275.86 1724.14 0.00 0.00 1724.14 172.41 1551.73'
  and pg_temp.booked(1) = pg_temp.live(1) and pg_temp.booked(3) = pg_temp.live(3),
  'P6. El libro debía conservar la venta de la cuenta borrada, ' || pg_temp.booked(2));

-- ===================================================================== P7. Los pagos
-- Lo que le toca a cada uno. in1 2327.59, in2 1163.79, in3 775.86 y nada sin instructor
select pg_temp.expect((pg_temp.owed_row('in1') ->> 'pending_mxn')::numeric = 2327.59
  and (pg_temp.owed_row('in2') ->> 'pending_mxn')::numeric = 1163.79
  and (pg_temp.owed_row('in3') ->> 'pending_mxn')::numeric = 775.86
  and pg_temp.owed_row('in4') is null
  and (pg_temp.balance() ->> 'unassigned_mxn')::numeric = 0,
  'P7. Lo que le toca a cada instructor no quedó como se esperaba, ' || (pg_temp.balance() -> 'rows')::text);
-- Lo que se rechaza
select pg_temp.expect(pg_temp.payout(x.k, x.m, x.amount, x.paid, x.ref, x.path) = '22023',
    'P7. Se aceptó el pago ' || concat_ws(' ', x.k, x.m, x.amount, x.paid, x.ref, x.path))
  from (values
    ('in1', 1, 0::numeric, pg_temp.today(), 'SPEI', null::text),
    ('in1', 1, -5, pg_temp.today(), 'SPEI', null),
    ('in1', 1, 10.005, pg_temp.today(), 'SPEI', null),
    ('in1', 1, null, pg_temp.today(), 'SPEI', null),
    ('in1', 1, 10, pg_temp.today() + 1, 'SPEI', null),
    ('in1', 1, 10, null, 'SPEI', null),
    ('in1', 1, 10, date '2019-12-31', 'SPEI', null),
    ('in1', 1, 10, pg_temp.today(), '   ', null),
    ('in1', 1, 10, pg_temp.today(), repeat('x', 121), null),
    ('in1', 1, 10, pg_temp.today(), 'SPEI', '../fuera.pdf'),
    ('in1', 1, 10, pg_temp.today(), 'SPEI', '/raiz.pdf'),
    ('in1', 1, 10, pg_temp.today(), 'SPEI', 'a\b.pdf'),
    ('in1', 1, 10, pg_temp.today(), 'SPEI', 'a//b.pdf'),
    ('in1', 1, 10, pg_temp.today(), 'SPEI', 'año/recibo.pdf'),
    ('in1', 1, 10, pg_temp.today(), 'SPEI', repeat('a', 301)),
    ('in1', 0, 10, pg_temp.today(), 'SPEI', null),
    ('in1', null, 10, pg_temp.today(), 'SPEI', null),
    ('in1', 1, 2327.60, pg_temp.today(), 'SPEI', null),
    ('in4', 1, 10, pg_temp.today(), 'SPEI', null),
    ('adm', 1, 10, pg_temp.today(), 'SPEI', null),
    (null, 1, 10, pg_temp.today(), 'SPEI', null)
  ) as x(k, m, amount, paid, ref, path);
select pg_temp.expect(not exists (select 1 from public.instructor_payouts), 'P7. Un rechazo dejó un pago');
-- Un pago con comprobante, otro que pasa del pendiente, el que lo salda y uno más que ya no cabe
select set_config('f8.a', pg_temp.payout('in1', 3, 1000.00, pg_temp.today(), '  SPEI 0001  ',
  'comprobantes/2027-01/in1 enero.pdf'), true);
select pg_temp.expect(current_setting('f8.a') ~ '^\d+$', 'P7. El pago debía guardarse, ' || current_setting('f8.a'));
select pg_temp.expect((select instructor_id = pg_temp.id('in1') and month = pg_temp.month(3) and amount_mxn = 1000
    and paid_on = pg_temp.today() and reference = 'SPEI 0001' and receipt_path = 'comprobantes/2027-01/in1 enero.pdf'
    and created_by = pg_temp.id('adm') and corrects_id is null
    from public.instructor_payouts where id = current_setting('f8.a')::bigint),
  'P7. El pago no guardó lo que se pidió');
select pg_temp.expect(pg_temp.payout('in1', 2, 1327.60) = '22023', 'P7. Se pagó más de lo pendiente');
select set_config('f8.b', pg_temp.payout('in1', 2, 1327.59), true);
select pg_temp.expect(current_setting('f8.b') ~ '^\d+$' and (pg_temp.owed_row('in1') ->> 'pending_mxn')::numeric = 0,
  'P7. El pago que salda debía dejar lo pendiente en cero, ' || current_setting('f8.b'));
select pg_temp.expect(pg_temp.payout('in1', 1, 0.01) = '22023', 'P7. Se pagó a quien ya no tenía saldo');
-- La anulación. Pide motivo, deja un renglón en negativo, sube lo pendiente y solo se hace una vez
select pg_temp.expect(pg_temp.void_payout(current_setting('f8.a')::bigint, 'ab') = '22023', 'P7. Se anuló sin motivo');
select set_config('f8.v', pg_temp.void_payout(current_setting('f8.a')::bigint, 'Monto equivocado'), true);
select pg_temp.expect(current_setting('f8.v') ~ '^\d+$', 'P7. La anulación debía guardarse, ' || current_setting('f8.v'));
select pg_temp.expect((select amount_mxn = -1000 and corrects_id = current_setting('f8.a')::bigint
    and note = 'Monto equivocado' and reference = 'SPEI 0001' and month = pg_temp.month(3) and receipt_path is null
    from public.instructor_payouts where id = current_setting('f8.v')::bigint)
  and (select amount_mxn = 1000 from public.instructor_payouts where id = current_setting('f8.a')::bigint),
  'P7. La anulación no quedó como se esperaba');
select pg_temp.expect(pg_temp.void_payout(current_setting('f8.a')::bigint, 'Otra vez') = '22023'
  and pg_temp.void_payout(current_setting('f8.v')::bigint, 'La anulación misma') = '22023'
  and pg_temp.void_payout(-1, 'No existe') = '22023',
  'P7. Se anuló dos veces, una anulación o un pago que no existe');
-- El saldo del admin. Del que tiene más pendiente al que menos
select pg_temp.expect(
  (select array_agg(e.value ->> 'name' order by e.n) from jsonb_array_elements(b -> 'rows') with ordinality e(value, n))
    = array['F8 in2', 'F8 in1', 'F8 in3']
  and (pg_temp.owed_row('in1') ->> 'owed_mxn')::numeric = 2327.59
  and (pg_temp.owed_row('in1') ->> 'paid_mxn')::numeric = 1327.59
  and (pg_temp.owed_row('in1') ->> 'pending_mxn')::numeric = 1000
  and b ->> 'closed_through' = pg_temp.month(1)::text and b ->> 'next_month' = pg_temp.month(0)::text
  and b ->> 'current_month' = pg_temp.month(0)::text
  and jsonb_array_length(b -> 'closes') = 3
  and b -> 'closes' -> 1 ->> 'month' = pg_temp.month(2)::text
  and (b -> 'closes' -> 1 ->> 'owed_mxn')::numeric = 1939.66
  and (b -> 'closes' -> 1 ->> 'adjustments_mxn')::numeric = 387.93
  and b -> 'closes' -> 0 ->> 'closed_by' = 'F8 adm'
  and jsonb_array_length(b -> 'payouts') = 3
  and (b -> 'payouts' -> 2 ->> 'voided')::boolean and not (b -> 'payouts' -> 1 ->> 'voided')::boolean
  and b -> 'payouts' -> 2 ->> 'receipt_path' = 'comprobantes/2027-01/in1 enero.pdf'
  and b -> 'payouts' -> 0 ->> 'note' = 'Monto equivocado',
  'P7. El saldo del admin no quedó como se esperaba, ' || b::text)
from (select pg_temp.balance() as b) x;
-- La bitácora no guarda la referencia ni la ruta
select pg_temp.expect((select count(*) = 2 from public.admin_course_actions a
    where a.actor_id = pg_temp.id('adm') and a.action = 'royalty_payout_recorded' and a.target_user = pg_temp.id('in1')
      and a.target_id in (current_setting('f8.a'), current_setting('f8.b'))
      and a.detail::text not like '%SPEI%' and a.detail::text not like '%comprobantes%')
  and (select count(*) = 1 from public.admin_course_actions a
    where a.action = 'royalty_payout_voided' and a.target_id = current_setting('f8.v')
      and (a.detail ->> 'payout_id')::bigint = current_setting('f8.a')::bigint
      and a.detail::text not like '%equivocado%')
  and (select count(*) = 3 from public.admin_course_actions a where a.action = 'royalty_month_closed'),
  'P7. La bitácora no quedó como se esperaba');

-- ===================================================================== P8. Lo que ve el instructor
select pg_temp.expect((v ->> 'owed_mxn')::numeric = 2327.59 and (v ->> 'paid_mxn')::numeric = 1327.59
  and (v ->> 'pending_mxn')::numeric = 1000 and v ->> 'closed_through' = pg_temp.month(1)::text
  and (select array_agg(concat_ws(' ', e.value ->> 'month', (e.value ->> 'owed_mxn')::numeric,
      (e.value ->> 'adjustments_mxn')::numeric, (e.value ->> 'paid_mxn')::numeric) order by e.n)
    from jsonb_array_elements(v -> 'months') with ordinality e(value, n)) = array[
      pg_temp.month(1)::text || ' 775.86 0.00 0.00',
      pg_temp.month(2)::text || ' 775.87 -775.86 1327.59',
      pg_temp.month(3)::text || ' 775.86 0.00 0.00']
  and (select array_agg(concat_ws(' ', (e.value ->> 'amount_mxn')::numeric, e.value ->> 'voids', e.value ->> 'reference')
      order by e.n) from jsonb_array_elements(v -> 'payouts') with ordinality e(value, n))
    = array['-1000.00 true SPEI 0001', '1327.59 false SPEI de prueba', '1000.00 false SPEI 0001']
  and v::text not like '%comprobantes%' and v::text not like '%equivocado%'
  and v::text not like '%receipt%' and v::text not like '%note%',
  'P8. Lo que ve in1 no quedó como se esperaba, ' || v::text)
from (select pg_temp.mine('in1') as v) x;
select pg_temp.expect((v ->> 'pending_mxn')::numeric = 1163.79 and v -> 'payouts' = '[]'::jsonb
  and (select array_agg(concat_ws(' ', e.value ->> 'month', (e.value ->> 'owed_mxn')::numeric,
      (e.value ->> 'adjustments_mxn')::numeric) order by e.n)
    from jsonb_array_elements(v -> 'months') with ordinality e(value, n)) = array[
      pg_temp.month(2)::text || ' 387.93 387.93', pg_temp.month(3)::text || ' 775.86 0.00'],
  'P8. Lo que ve in2 no quedó como se esperaba, ' || v::text)
from (select pg_temp.mine('in2') as v) x;
select pg_temp.expect(v -> 'months' = '[]'::jsonb and v -> 'payouts' = '[]'::jsonb
  and (v ->> 'pending_mxn')::numeric = 0,
  'P8. Un instructor sin ventas debía ver todo vacío, ' || v::text)
from (select pg_temp.mine('in4') as v) x;

-- ===================================================================== P9. Solo se agrega
select pg_temp.expect(pg_temp.state(format('update public.%I set created_at = created_at', 'instructor_payouts')) = '42501'
  and pg_temp.state('update public.instructor_month_closes set closed_at = closed_at') = '42501'
  and pg_temp.state('update public.instructor_close_orders set gross_mxn = gross_mxn') = '42501'
  and pg_temp.state('update public.instructor_close_lines set orders = orders') = '42501'
  and pg_temp.state('delete from public.instructor_payouts') = '42501'
  and pg_temp.state('delete from public.instructor_month_closes') = '42501'
  and pg_temp.state('delete from public.instructor_close_orders') = '42501'
  and pg_temp.state('delete from public.instructor_close_lines') = '42501'
  and pg_temp.state('truncate public.instructor_payouts') <> 'ok'
  and pg_temp.state('truncate public.instructor_month_closes cascade') <> 'ok'
  and pg_temp.state('truncate public.instructor_close_orders') <> 'ok'
  and pg_temp.state('truncate public.instructor_close_lines') <> 'ok',
  'P9. Se pudo cambiar o borrar el libro');
select pg_temp.expect((select count(*) = 3 from public.instructor_month_closes)
  and (select count(*) = 3 from public.instructor_payouts)
  and (select count(*) = 9 from public.instructor_close_lines),
  'P9. El libro perdió renglones');

rollback;
