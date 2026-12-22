-- Pruebas de la regalía sin IVA (migración 20270206000001_royalty_taxes.sql). Corre sobre la misma base que las demás,
-- con usuarios y catálogo propios (prefijo f6) y dentro de una sola transacción que se deshace al final. Los montos y los
-- porcentajes de la regalía son inventados. Prueba
--   T1  permisos por rol y ayudas internas cerradas
--   T2  las tasas. Con qué valor nacen, lo que se rechaza, guardar lo mismo, quién las cambió, la bitácora y que la tabla
--       solo se agregue
--   T3  la tabla de casos, con IVA y con IVA en 0. Venta simple, devolución de una parte, comisión de promotor, créditos,
--       compra en 0, varios cursos, curso sin instructor y devolución completa. Cada caso vive en su propio mes
--   T4  que cada renglón, el total y las partes cuadren al centavo con tasas incómodas
--   T5  las retenciones solo informan
--   T6  el instructor ve lo mismo que el admin, y solo lo suyo, con el porcentaje de regalía de cada mes y el de hoy, sin
--       los nombres de sus partes
--   T7  el mes que se pide y los cursos sin instructor
--   T8  la vigencia. Una venta antes y otra después de un cambio de tasa, el mes pasado que no se mueve, una tasa programada,
--       una corrección y ninguna tasa guardada
\set ON_ERROR_STOP on

create or replace function pg_temp.id(k text) returns uuid language plpgsql immutable as $$
declare
  v text := '{
    "adm": "f6000000-0000-0000-0000-0000000000a1", "in1": "f6000000-0000-0000-0000-0000000000b1",
    "in2": "f6000000-0000-0000-0000-0000000000b2", "pro": "f6000000-0000-0000-0000-0000000000b3",
    "u1": "f6000000-0000-0000-0000-0000000000c1", "u2": "f6000000-0000-0000-0000-0000000000c2",
    "u3": "f6000000-0000-0000-0000-0000000000c3", "u4": "f6000000-0000-0000-0000-0000000000c4",
    "u5": "f6000000-0000-0000-0000-0000000000c5", "u6": "f6000000-0000-0000-0000-0000000000c6",
    "u7": "f6000000-0000-0000-0000-0000000000c7", "u8": "f6000000-0000-0000-0000-0000000000c8",
    "u9": "f6000000-0000-0000-0000-0000000000c9", "u10": "f6000000-0000-0000-0000-0000000000d1",
    "SA": "f6100000-0000-0000-0000-000000000001", "SB": "f6100000-0000-0000-0000-000000000002",
    "SC": "f6100000-0000-0000-0000-000000000003", "SN": "f6100000-0000-0000-0000-000000000004",
    "PA": "f6400000-0000-0000-0000-000000000001", "PB": "f6400000-0000-0000-0000-000000000002",
    "PC": "f6400000-0000-0000-0000-000000000003", "PN": "f6400000-0000-0000-0000-000000000004"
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

-- Una orden suelta pagada en ese momento. Devuelve la orden
create or replace function pg_temp.pay_at(u text, p text, cents bigint, paid timestamptz) returns uuid
language plpgsql as $$
declare
  v_tag text := u || '_' || p;
  o uuid;
  r jsonb;
begin
  o := (public.open_course_order(pg_temp.id(u), pg_temp.id(p), 'card') ->> 'order_id')::uuid;
  r := public.settle_course_order(o, paid, 'pi_f6_' || v_tag, cents, 'mxn', 'evt_f6_' || v_tag, jsonb_build_object('id', 'evt_f6_' || v_tag));
  if r ->> 'status' <> 'paid' then raise exception 'La orden % no quedó pagada, %', v_tag, r; end if;
  return o;
end $$;

-- Una orden suelta pagada a la mitad del mes de hace m meses
create or replace function pg_temp.pay(u text, p text, cents bigint, m integer) returns uuid language sql as $$
  select pg_temp.pay_at(u, p, cents, (pg_temp.month(m)::timestamp + interval '14 days') at time zone pg_temp.tz())
$$;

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

-- Los pasos de la cuenta en una línea. Cobrado, IVA, sin IVA, devuelto, comisión, base, regalía y lo que le toca
create or replace function pg_temp.steps(r jsonb) returns text language sql immutable as $$
  select case when r is null then 'nada' else concat_ws(' ', r ->> 'gross_mxn', r ->> 'iva_mxn', r ->> 'net_of_iva_mxn',
    r ->> 'refunded_mxn', r ->> 'commission_mxn', r ->> 'royalty_base_mxn', r ->> 'royalty_mxn', r ->> 'balance_mxn') end
$$;

-- El renglón de un instructor en el reporte de hace m meses. none es el de los cursos sin instructor
create or replace function pg_temp.line(m integer, k text) returns jsonb language sql as $$
  select (select e.value from jsonb_array_elements(pg_temp.report(pg_temp.month(m)) -> 'rows') e
    where (e.value ->> 'instructor_id') is not distinct from
      (case when k = 'none' then null else pg_temp.id(k)::text end))
$$;

-- Deja una sola tasa, desde siempre, para revisar la cuenta de los meses pasados. Por la API eso no se puede
create or replace function pg_temp.only_taxes(iva numeric, isr numeric, withheld numeric) returns void
language plpgsql as $$
begin
  perform set_config('session_replication_role', 'replica', true);
  delete from public.platform_tax_terms;
  perform set_config('session_replication_role', 'origin', true);
  insert into public.platform_tax_terms (effective_from, iva_pct, isr_withholding_pct, iva_withholding_pct)
    values ('-infinity', iva, isr, withheld);
end $$;

-- Guarda las tasas como el admin, desde el mes de hoy si no se dice otro. true, false o el código del error
create or replace function pg_temp.save_taxes(
  iva numeric, isr numeric, withheld numeric, since date default pg_temp.month(0)
) returns text
language plpgsql as $$
declare
  v text;
begin
  perform pg_temp.as_user('adm');
  begin
    v := public.admin_set_royalty_taxes(iva, isr, withheld, since)::text;
  exception when others then
    v := sqlstate;
  end;
  execute 'reset role';
  return v;
end $$;

begin;

-- ===================================================================== Preparación, como dueño de la base
-- Una compra en 0 y una con más de la mitad en créditos no caben en las reglas de orders de todas las versiones de la
-- base. Se apartan aquí, antes de escribir nada, y regresan con el rollback
alter table public.orders drop constraint if exists orders_charged_mxn_check;
alter table public.orders drop constraint if exists orders_amounts;
-- Las compras de las pruebas de antes pasan a una fecha que todavía no llega y sus términos de regalía se apartan, para
-- comparar al centavo
set local session_replication_role = replica;
update public.orders set paid_at = now() + interval '1 year' where paid_at is not null;
delete from public.platform_royalty_terms;
set local session_replication_role = origin;

insert into auth.users (id, email, raw_user_meta_data)
  select pg_temp.id(k), 'f6-' || k || '@x.mx', jsonb_build_object('alias', 'F6 ' || k)
  from unnest(array['adm', 'in1', 'in2', 'pro', 'u1', 'u2', 'u3', 'u4', 'u5', 'u6', 'u7', 'u8', 'u9', 'u10']) as k;
update public.user_roles set role = 'admin' where user_id = pg_temp.id('adm');
update public.user_roles set role = 'instructor' where user_id in (pg_temp.id('in1'), pg_temp.id('in2'));
insert into public.subjects (id, slug, title, instructor_id, status, position) values
  (pg_temp.id('SA'), 'f6-materia-a', 'F6 Materia A', pg_temp.id('in1'), 'published', 1),
  (pg_temp.id('SB'), 'f6-materia-b', 'F6 Materia B', pg_temp.id('in1'), 'published', 2),
  (pg_temp.id('SC'), 'f6-materia-c', 'F6 Materia C', pg_temp.id('in2'), 'published', 3),
  (pg_temp.id('SN'), 'f6-materia-n', 'F6 Materia N', null, 'published', 4);
insert into public.products (id, kind, lesson_id, block_id, subject_id, plan, access_months, visible) values
  (pg_temp.id('PA'), 'subject', null, null, pg_temp.id('SA'), null, 12, true),
  (pg_temp.id('PB'), 'subject', null, null, pg_temp.id('SB'), null, 12, true),
  (pg_temp.id('PC'), 'subject', null, null, pg_temp.id('SC'), null, 12, true),
  (pg_temp.id('PN'), 'subject', null, null, pg_temp.id('SN'), null, 12, true);
insert into public.product_prices (product_id, amount_mxn, billing) values
  (pg_temp.id('PA'), 1000.00, 'one_time'), (pg_temp.id('PB'), 500.00, 'one_time'),
  (pg_temp.id('PC'), 333.33, 'one_time'), (pg_temp.id('PN'), 1000.00, 'one_time');
insert into public.promoters (user_id, direct_pct, second_pct) values (pg_temp.id('pro'), 20, 10);
insert into public.user_attribution (user_id, source, inviter_id, root_promoter_id) values
  (pg_temp.id('u3'), 'link', pg_temp.id('pro'), pg_temp.id('pro'));

-- ===================================================================== T1. Permisos
do $$
declare
  f text;
  c text;
  k text;
begin
  foreach f in array array['admin_royalty_taxes()', 'admin_set_royalty_taxes(numeric, numeric, numeric, date)',
    'admin_royalty_report(date)', 'admin_sales_by_instructor(text)', 'instr_royalty_by_month(integer)',
    'instr_earnings_by_month(integer)', 'instr_royalty_now()'] loop
    if has_function_privilege('anon', 'public.' || f, 'execute')
       or has_function_privilege('service_role', 'public.' || f, 'execute')
       or not has_function_privilege('authenticated', 'public.' || f, 'execute') then
      raise exception 'FALLA T1. Permisos de % distintos a los esperados', f;
    end if;
  end loop;
  foreach f in array array['royalty_tax_settings(timestamptz)', 'royalty_tax_history()',
    'platform_tax_append_only()', 'sales_tax_rows(timestamptz, timestamptz)',
    'sales_royalty_rows(timestamptz, timestamptz)', 'royalty_report_rows(timestamptz, timestamptz)'] loop
    if has_function_privilege('anon', 'public.' || f, 'execute')
       or has_function_privilege('authenticated', 'public.' || f, 'execute')
       or has_function_privilege('service_role', 'public.' || f, 'execute') then
      raise exception 'FALLA T1. La API puede ejecutar la ayuda interna %', f;
    end if;
  end loop;
  foreach c in array array['select public.admin_royalty_taxes()', 
    'select public.admin_set_royalty_taxes(0, 0, 0, current_date)',
    'select public.admin_royalty_report(null)'] loop
    foreach k in array array['u1', 'in1', 'pro'] loop
      perform pg_temp.as_user(k);
      perform pg_temp.expect(pg_temp.state(c) = '42501', 'T1. ' || k || ' debía recibir 42501 en ' || c);
      reset role;
    end loop;
    perform pg_temp.as_no_session();
    perform pg_temp.expect(pg_temp.state(c) = '28000', 'T1. Sin sesión debía recibir 28000 en ' || c);
    reset role;
  end loop;
  perform pg_temp.as_user('u1');
  perform pg_temp.expect(pg_temp.state('select * from public.instr_royalty_by_month(12)') = '42501',
    'T1. Un alumno no debía leer las ventas de un instructor');
  perform pg_temp.expect(pg_temp.state('select public.instr_royalty_now()') = '42501',
    'T1. Un alumno no debía leer el porcentaje de la regalía');
  reset role;
end $$;

-- ===================================================================== T2. Las tasas
select pg_temp.expect(public.royalty_tax_settings(now())
    = '{"ivaPct":16,"isrWithholdingPct":0,"ivaWithholdingPct":0,"since":null,"configured":true}'::jsonb,
  'T2. Las tasas no nacieron como debían, ' || public.royalty_tax_settings(now())::text);
select pg_temp.expect(pg_temp.save_taxes(x.a, x.b, x.c) = '22023', 'T2. Se aceptó ' || concat_ws(' ', x.a, x.b, x.c))
  from (values (null::numeric, 0::numeric, 0::numeric), (16, null, 0), (16, 0, null), (-1, 0, 0), (50.01, 0, 0),
    (16, 51, 0), (16, 0, -0.1), (16.00001, 0, 0), ('NaN', 0, 0)) as x(a, b, c);
-- Un mes pasado, un día que no es 1, sin fecha y más de un año adelante
select pg_temp.expect(pg_temp.save_taxes(8, 0, 0, x.d) = '22023', 'T2. Se aceptó la fecha ' || coalesce(x.d::text, 'vacía'))
  from (values (pg_temp.month(1)), (pg_temp.month(0) + 1), (null::date), (pg_temp.month(-13)), ('infinity'::date),
    ('-infinity'::date)) as x(d);
select pg_temp.expect(pg_temp.save_taxes(16.0, 0, 0) = 'false', 'T2. Guardar lo mismo no es un cambio');
select pg_temp.expect((select count(*) = 1 from public.platform_tax_terms), 'T2. Un rechazo dejó un renglón');
select pg_temp.expect(pg_temp.save_taxes(8, 10.5, 10.6667) = 'true', 'T2. El cambio debía guardarse');
select pg_temp.expect((select count(*) = 1 from public.platform_tax_terms t
    where t.created_by = pg_temp.id('adm') and t.iva_pct = 8 and t.isr_withholding_pct = 10.5
      and t.iva_withholding_pct = 10.6667 and t.effective_from = pg_temp.month(0)::timestamp at time zone pg_temp.tz()),
  'T2. No quedó guardado lo que se pidió, desde cuándo y por quién');
select pg_temp.expect((select count(*) = 1 from public.admin_course_actions a
    where a.actor_id = pg_temp.id('adm') and a.action = 'setting_updated' and a.target_id = 'royalty_taxes'
      and a.detail -> 'changes' -> 'ivaPct' = '{"from":16,"to":8}'::jsonb
      and a.detail ->> 'effective_from' = pg_temp.month(0)::text),
  'T2. El cambio debía dejar un renglón en la bitácora');
select pg_temp.as_user('adm');
select pg_temp.expect(v ->> 'ivaPct' = '8' and jsonb_array_length(v -> 'history') = 2, 'T2. La lectura no trae el historial')
  from (select public.admin_royalty_taxes() as v) x;
reset role;
-- Solo se agrega, y la API no toca la tabla
select pg_temp.expect(pg_temp.state(x.q) = '42501', 'T2. Se pudo cambiar el historial con ' || x.q)
  from (values ('update public.platform_tax_terms set iva_pct = 0'), ('delete from public.platform_tax_terms'),
    ('truncate public.platform_tax_terms')) as x(q);
select pg_temp.expect(not exists (select 1 from unnest(array['anon', 'authenticated', 'service_role']) g
    where has_table_privilege(g, 'public.platform_tax_terms', 'select, insert, update, delete, truncate'))
  and (select relrowsecurity from pg_class where oid = 'public.platform_tax_terms'::regclass),
  'T2. La tabla de tasas quedó abierta a la API');

-- ===================================================================== T3. La tabla de casos
select pg_temp.as_user('adm');
select pg_temp.expect(public.admin_set_royalty('[{"label":"Parte A","pct":6},{"label":"Parte B","pct":4}]'),
  'T3. La regalía de prueba debía guardarse');
reset role;

create temp table sale (k text primary key, o uuid);
insert into sale select 'simple', pg_temp.pay('u1', 'PA', 100000, 1);
insert into sale select 'part_kept', pg_temp.pay('u2', 'PA', 100000, 2);
insert into sale select 'part_back', pg_temp.pay('u2', 'PB', 50000, 2);
insert into sale select 'promoter', pg_temp.pay('u3', 'PA', 100000, 3);
insert into sale select 'credits', pg_temp.pay('u4', 'PA', 100000, 4);
insert into sale select 'zero', pg_temp.pay('u5', 'PA', 100000, 5);
insert into sale select 'many_a', pg_temp.pay('u6', 'PA', 100000, 6);
insert into sale select 'many_b', pg_temp.pay('u6', 'PB', 50000, 6);
insert into sale select 'many_c', pg_temp.pay('u6', 'PC', 33333, 6);
insert into sale select 'nobody', pg_temp.pay('u7', 'PN', 100000, 7);
insert into sale select 'returned', pg_temp.pay('u8', 'PA', 100000, 8);
select public.reverse_course_order((select o from sale where k = 'part_back'), 'refund', 'evt_f6_back1', '{"id":"evt_f6_back1"}');
select public.reverse_course_order((select o from sale where k = 'returned'), 'refund', 'evt_f6_back2', '{"id":"evt_f6_back2"}');
-- Lo que fija una orden no cambia, así que el guardia se aparta para dejar una con 400 de créditos y otra pagada entera
set local session_replication_role = replica;
update public.orders set credits_applied_mxn = 400, charged_mxn = 600 where id = (select o from sale where k = 'credits');
update public.orders set credits_applied_mxn = 1000, charged_mxn = 0 where id = (select o from sale where k = 'zero');
set local session_replication_role = origin;

-- Cobrado, IVA, sin IVA, devuelto sin IVA, comisión, base de la regalía, regalía (10 por ciento) y lo que le toca
create temp table cases (what text, m integer, who text, with_iva text, no_iva text);
insert into cases values
  ('venta simple', 1, 'in1', '1000.00 137.93 862.07 0.00 0.00 862.07 86.21 775.86',
    '1000.00 0.00 1000.00 0.00 0.00 1000.00 100.00 900.00'),
  ('devolución de una parte', 2, 'in1', '1500.00 206.90 1293.10 431.03 0.00 862.07 86.21 775.86',
    '1500.00 0.00 1500.00 500.00 0.00 1000.00 100.00 900.00'),
  ('comisión de promotor', 3, 'in1', '1000.00 137.93 862.07 0.00 200.00 662.07 66.21 595.86',
    '1000.00 0.00 1000.00 0.00 200.00 800.00 80.00 720.00'),
  ('una parte con créditos', 4, 'in1', '600.00 82.76 517.24 0.00 0.00 517.24 51.72 465.52',
    '600.00 0.00 600.00 0.00 0.00 600.00 60.00 540.00'),
  ('compra en 0', 5, 'in1', 'nada', 'nada'),
  ('varios cursos, el primer instructor', 6, 'in1', '1500.00 206.90 1293.10 0.00 0.00 1293.10 129.31 1163.79',
    '1500.00 0.00 1500.00 0.00 0.00 1500.00 150.00 1350.00'),
  ('varios cursos, el segundo instructor', 6, 'in2', '333.33 45.98 287.35 0.00 0.00 287.35 28.74 258.61',
    '333.33 0.00 333.33 0.00 0.00 333.33 33.33 300.00'),
  ('curso sin instructor', 7, 'none', '1000.00 137.93 862.07 0.00 0.00 862.07 0.00 0.00',
    '1000.00 0.00 1000.00 0.00 0.00 1000.00 0.00 0.00'),
  ('devolución completa', 8, 'in1', '1000.00 137.93 862.07 862.07 0.00 0.00 0.00 0.00',
    '1000.00 0.00 1000.00 1000.00 0.00 0.00 0.00 0.00');

select pg_temp.only_taxes(16, 0, 0);
select pg_temp.expect(x.got = x.with_iva, 'T3. Con IVA, ' || x.what || ' dio ' || x.got || ' y se esperaba ' || x.with_iva)
  from (select c.*, pg_temp.steps(pg_temp.line(c.m, c.who)) as got from cases c) x;
select pg_temp.only_taxes(0, 0, 0);
select pg_temp.expect(x.got = x.no_iva, 'T3. Con IVA en 0, ' || x.what || ' dio ' || x.got || ' y se esperaba ' || x.no_iva)
  from (select c.*, pg_temp.steps(pg_temp.line(c.m, c.who)) as got from cases c) x;

-- ===================================================================== T4. Todo cuadra al centavo
do $$
declare
  v_rate numeric;
  m integer;
  v jsonb;
  e jsonb;
  k text;
  v_parts numeric;
  v_table numeric;
  v_report numeric;
begin
  foreach v_rate in array array[0, 8, 16, 7.77, 33.3333] loop
    perform pg_temp.only_taxes(v_rate, 0, 0);
    v_report := 0;
    for m in 0..8 loop
      v := pg_temp.report(pg_temp.month(m));
      for e in select r.value from jsonb_array_elements((v -> 'rows')
          || jsonb_build_array(v -> 'total', v -> 'instructors')) r loop
        perform pg_temp.expect(
          (e ->> 'gross_mxn')::numeric - (e ->> 'iva_mxn')::numeric = (e ->> 'net_of_iva_mxn')::numeric
          and (e ->> 'net_of_iva_mxn')::numeric - (e ->> 'refunded_mxn')::numeric - (e ->> 'commission_mxn')::numeric
            = (e ->> 'royalty_base_mxn')::numeric
          and (e ->> 'royalty_base_mxn')::numeric - (e ->> 'royalty_mxn')::numeric
            = (e ->> 'balance_mxn')::numeric + (e ->> 'unassigned_mxn')::numeric,
          'T4. Con ' || v_rate || ' no cuadra ' || e::text);
      end loop;
      foreach k in array array['orders', 'gross_mxn', 'iva_mxn', 'net_of_iva_mxn', 'refunded_mxn', 'commission_mxn',
        'royalty_base_mxn', 'royalty_mxn', 'balance_mxn', 'unassigned_mxn', 'isr_withholding_mxn', 'iva_withholding_mxn'] loop
        perform pg_temp.expect((v -> 'total' ->> k)::numeric = (select coalesce(sum((r.value ->> k)::numeric), 0)
          from jsonb_array_elements(v -> 'rows') r), 'T4. El total de ' || k || ' no es la suma de sus renglones');
        perform pg_temp.expect((v -> 'instructors' ->> k)::numeric = (select coalesce(sum((r.value ->> k)::numeric), 0)
          from jsonb_array_elements(v -> 'rows') r where r.value ->> 'instructor_id' is not null),
          'T4. El total de instructores de ' || k || ' no es la suma de los suyos');
      end loop;
      v_report := v_report + (v -> 'total' ->> 'royalty_mxn')::numeric;
    end loop;
    -- Las partes suman la regalía de la tabla del tablero
    perform pg_temp.as_user('adm');
    select coalesce(sum(s.amount_mxn), 0) into v_parts from public.admin_royalty_split('1A') s;
    select coalesce(sum(s.royalty_mxn), 0) into v_table from public.admin_sales_by_instructor('1A') s;
    reset role;
    perform pg_temp.expect(v_parts = v_table and v_table > 0, 'T4. Las partes no suman la regalía de la tabla');
    -- Cada mes redondea por su cuenta, así que el año puede quedar a unos centavos de la suma de sus meses
    perform pg_temp.expect(abs(v_report - v_table) <= 0.09, 'T4. Los meses y el año no dicen lo mismo');
  end loop;
end $$;

-- ===================================================================== T5. Las retenciones solo informan
select pg_temp.only_taxes(16, 10.5, 10.6667);
select pg_temp.expect(x.got = x.with_iva, 'T5. Una retención movió la cuenta de ' || x.what)
  from (select c.*, pg_temp.steps(pg_temp.line(c.m, c.who)) as got from cases c) x;
select pg_temp.expect(l ->> 'isr_withholding_mxn' = '81.47' and l ->> 'iva_withholding_mxn' = '82.76',
  'T5. Las retenciones de la venta simple no son las esperadas, ' || l::text) from (select pg_temp.line(1, 'in1') as l) x;
-- Sin instructor no hay a quién retenerle
select pg_temp.expect(l ->> 'isr_withholding_mxn' = '0.00' and l ->> 'iva_withholding_mxn' = '0.00',
  'T5. Un curso sin instructor no lleva retención') from (select pg_temp.line(7, 'none') as l) x;

-- ===================================================================== T6. El instructor ve lo mismo
create or replace function pg_temp.mine(k text) returns jsonb language plpgsql as $$
declare
  v jsonb;
begin
  perform pg_temp.as_user(k);
  select coalesce(jsonb_agg(to_jsonb(x) order by x.month desc), '[]'::jsonb) into v
    from public.instr_royalty_by_month(12) x;
  execute 'reset role';
  return v;
end $$;
select pg_temp.expect(jsonb_array_length(pg_temp.mine('in1')) = 6 and jsonb_array_length(pg_temp.mine('in2')) = 1
  and jsonb_array_length(pg_temp.mine('adm')) = 0, 'T6. Cada quien debía ver solo sus meses con ventas');
select pg_temp.expect(pg_temp.steps(e.value) = c.with_iva, 'T6. El instructor no ve lo mismo que el admin en ' || c.what)
  from cases c
  left join lateral jsonb_array_elements(pg_temp.mine(c.who)) e on (e.value ->> 'month')::date = pg_temp.month(c.m)
  where c.who in ('in1', 'in2') and c.with_iva <> 'nada';
-- La función anterior sigue viva para una página abierta desde antes, con la misma regalía y lo mismo que le toca
select pg_temp.as_user('in1');
select pg_temp.expect((select count(*) = 6 and bool_and(a.balance_mxn = b.balance_mxn and a.royalty_mxn = b.royalty_mxn)
  from public.instr_earnings_by_month(12) a join public.instr_royalty_by_month(12) b on b.month = a.month),
  'T6. Las dos lecturas del instructor no dicen lo mismo');
-- El porcentaje es el total de las dos partes, 6 y 4, sin sus nombres. También lo ve quien no ha vendido este mes
select pg_temp.expect(public.instr_royalty_now() = 10, 'T6. El porcentaje de hoy no es el total de las partes');
reset role;
select pg_temp.expect(bool_and(e.value -> 'royalty_pcts' = '[10]'::jsonb) and not pg_temp.mine('in1')::text like '%Parte%',
  'T6. Un mes no dice el porcentaje de su regalía, o dice cómo se reparte')
  from jsonb_array_elements(pg_temp.mine('in1')) e;
savepoint no_royalty;
set local session_replication_role = replica;
delete from public.platform_royalty_terms;
set local session_replication_role = origin;
select pg_temp.as_user('in1');
select pg_temp.expect(public.instr_royalty_now() is null, 'T6. Sin regalía definida debía contestar null');
reset role;
select pg_temp.expect(bool_and(e.value -> 'royalty_pcts' = '[]'::jsonb), 'T6. Sin regalía definida un mes trae un porcentaje')
  from jsonb_array_elements(pg_temp.mine('in1')) e;
-- Dos porcentajes en el mismo mes. La venta de ese mes usa el que valía ese día, y el de hoy es el último
insert into public.platform_royalty_terms (effective_from, shares) values
  ('-infinity', '[{"label":"Parte A","pct":10}]'),
  ((pg_temp.month(6)::timestamp + interval '20 days') at time zone pg_temp.tz(), '[{"label":"Parte A","pct":12.5}]');
select pg_temp.pay_at('u9', 'PB', 50000, (pg_temp.month(6)::timestamp + interval '22 days') at time zone pg_temp.tz());
select pg_temp.expect((select e.value -> 'royalty_pcts' = '[10, 12.5]'::jsonb from jsonb_array_elements(pg_temp.mine('in1')) e
  where (e.value ->> 'month')::date = pg_temp.month(6)), 'T6. Un mes con dos porcentajes debía decir los dos');
select pg_temp.as_user('in1');
select pg_temp.expect(public.instr_royalty_now() = 12.5, 'T6. El porcentaje de hoy no es el último');
reset role;
rollback to savepoint no_royalty;

-- ===================================================================== T7. El mes y los cursos sin instructor
select pg_temp.expect(r ->> 'month' = pg_temp.month(1)::text and (r -> 'taxes' ->> 'ivaPct')::numeric = 16
  and r -> 'rows' -> 0 -> 'courses' = '["F6 Materia A"]'::jsonb and r -> 'rows' -> 0 ->> 'name' = 'F6 in1'
  and r -> 'unassigned' ? 'F6 Materia N' and not r -> 'unassigned' ? 'F6 Materia A',
  'T7. El reporte no trae lo esperado, ' || r::text)
  from (select pg_temp.report(pg_temp.month(1) + 9) as r) x;
select pg_temp.expect(r ->> 'month' = pg_temp.month(0)::text and r -> 'rows' = '[]'::jsonb
  and (r -> 'total' ->> 'gross_mxn')::numeric = 0, 'T7. Un mes sin ventas debía venir vacío y en cero')
  from (select pg_temp.report(null) as r) x;
select pg_temp.expect(pg_temp.steps(pg_temp.line(7, 'none')) like '1000.00 %'
  and pg_temp.line(7, 'none') -> 'courses' = '["F6 Materia N"]'::jsonb and pg_temp.line(7, 'none') ->> 'name' is null,
  'T7. El curso sin instructor debía salir en su renglón, sin nombre');
-- Una venta con instructor y otra sin él en el mismo mes. Lo que hay que pagar es solo lo del instructor
select pg_temp.pay('u8', 'PN', 100000, 6);
select pg_temp.expect((r -> 'instructors' ->> 'balance_mxn')::numeric = 1422.40
  and (r -> 'instructors' ->> 'unassigned_mxn')::numeric = 0 and (r -> 'instructors' ->> 'gross_mxn')::numeric = 1833.33
  and (r -> 'total' ->> 'balance_mxn')::numeric = 1422.40 and (r -> 'total' ->> 'unassigned_mxn')::numeric = 862.07
  and (r -> 'total' ->> 'gross_mxn')::numeric = 2833.33,
  'T7. Lo de un curso sin instructor se mezcló con lo que hay que pagar, ' || (r -> 'total')::text)
  from (select pg_temp.report(pg_temp.month(6)) as r) x;
select pg_temp.as_user('adm');
select pg_temp.expect(pg_temp.state('select public.admin_royalty_report((current_date + 62)::date)') = '22023'
  and pg_temp.state($q$select public.admin_royalty_report('2019-12-31')$q$) = '22023',
  'T7. Un mes que no ha llegado debía rechazarse');
reset role;

-- ===================================================================== T8. La vigencia
select pg_temp.only_taxes(16, 0, 0);
-- La última del mes pasado y la primera de este mes, en la hora de la plataforma
select pg_temp.pay_at('u9', 'PA', 100000,
  (pg_temp.month(0)::timestamp at time zone pg_temp.tz()) - interval '1 second');
select pg_temp.pay_at('u10', 'PA', 100000, pg_temp.month(0)::timestamp at time zone pg_temp.tz());
create temp table before_change as
  select pg_temp.report(pg_temp.month(1)) - 'history' as report, pg_temp.mine('in1') as mine;
select pg_temp.expect(pg_temp.steps(pg_temp.line(0, 'in1')) = '1000.00 137.93 862.07 0.00 0.00 862.07 86.21 775.86',
  'T8. La venta de este mes no empezó con la tasa de siempre');
select pg_temp.expect(pg_temp.save_taxes(8, 0, 0) = 'true', 'T8. El cambio desde este mes debía guardarse');
select pg_temp.expect(pg_temp.steps(pg_temp.line(0, 'in1')) = '1000.00 74.07 925.93 0.00 0.00 925.93 92.59 833.34',
  'T8. La venta de después no usa la tasa nueva, ' || pg_temp.steps(pg_temp.line(0, 'in1')));
select pg_temp.expect(pg_temp.steps(pg_temp.line(1, 'in1')) = '2000.00 275.86 1724.14 0.00 0.00 1724.14 172.41 1551.73',
  'T8. Las ventas de antes no usan la tasa de su mes, ' || pg_temp.steps(pg_temp.line(1, 'in1')));
select pg_temp.expect(pg_temp.report(pg_temp.month(1)) - 'history' = b.report, 'T8. El mes pasado cambió')
  from before_change b;
select pg_temp.expect((select jsonb_agg(e.value order by e.value ->> 'month') from jsonb_array_elements(b.mine) e
    where (e.value ->> 'month')::date < pg_temp.month(0))
  = (select jsonb_agg(e.value order by e.value ->> 'month') from jsonb_array_elements(pg_temp.mine('in1')) e
    where (e.value ->> 'month')::date < pg_temp.month(0)), 'T8. Al instructor le cambió un mes pasado')
  from before_change b;
select pg_temp.expect(pg_temp.report(pg_temp.month(0)) -> 'taxes' ->> 'ivaPct' = '8'
  and pg_temp.report(pg_temp.month(0)) -> 'taxes' ->> 'since' = pg_temp.month(0)::text
  and pg_temp.report(pg_temp.month(1)) -> 'taxes' ->> 'ivaPct' = '16'
  and pg_temp.report(pg_temp.month(1)) -> 'taxes' -> 'since' = 'null'::jsonb, 'T8. Cada mes debía decir su tasa');
select pg_temp.expect((select count(*) = 2 from jsonb_array_elements(pg_temp.mine('in1')) e
    where ((e.value ->> 'month')::date = pg_temp.month(0) and e.value ->> 'iva_pct' = '8'
        and e.value ->> 'iva_since' = pg_temp.month(0)::text)
      or ((e.value ->> 'month')::date = pg_temp.month(1) and e.value ->> 'iva_pct' = '16'
        and e.value -> 'iva_since' = 'null'::jsonb)), 'T8. El instructor no ve la tasa de cada mes');
-- Un rango que cruza el cambio usa las dos tasas y no cuenta dos veces ninguna venta
select pg_temp.expect(count(*) = 3 and sum(x.net_of_iva_mxn) = 2650.07 and sum(x.gross_mxn) = 3000,
  'T8. El rango que cruza el cambio dio ' || count(*) || ' ventas y ' || sum(x.net_of_iva_mxn))
  from public.sales_tax_rows(pg_temp.month(1)::timestamp at time zone pg_temp.tz(), now()) x;
-- Una tasa programada no mueve nada antes de su mes
select pg_temp.expect(pg_temp.save_taxes(10, 0, 0, pg_temp.month(-1)) = 'true', 'T8. La tasa programada debía guardarse');
select pg_temp.expect(pg_temp.steps(pg_temp.line(0, 'in1')) = '1000.00 74.07 925.93 0.00 0.00 925.93 92.59 833.34',
  'T8. Una tasa programada movió este mes');
-- Corregir el mismo mes deja los dos renglones y vale el último
select pg_temp.expect(pg_temp.save_taxes(0, 0, 0) = 'true', 'T8. La corrección debía guardarse');
select pg_temp.expect(pg_temp.steps(pg_temp.line(0, 'in1')) = '1000.00 0.00 1000.00 0.00 0.00 1000.00 100.00 900.00',
  'T8. La corrección no vale para este mes');
select pg_temp.expect((select count(*) = 4 from public.platform_tax_terms), 'T8. Debían quedar los cuatro renglones');
select pg_temp.expect(pg_temp.report(pg_temp.month(1)) - 'history' = b.report, 'T8. La corrección movió el mes pasado')
  from before_change b;
select pg_temp.expect(jsonb_array_length(h) = 4 and h -> 0 ->> 'since' = pg_temp.month(-1)::text
  and h -> 0 ->> 'changedBy' = 'F6 adm' and h -> 1 ->> 'ivaPct' = '0' and h -> 2 ->> 'ivaPct' = '8'
  and h -> 3 -> 'since' = 'null'::jsonb and h -> 3 -> 'changedBy' = 'null'::jsonb,
  'T8. El historial no dice quién ni desde cuándo, ' || h::text)
  from (select pg_temp.report(null) -> 'history' as h) x;
-- Sin ninguna tasa se dice, no truena, y la primera que se guarda vale desde siempre
savepoint no_rate;
set local session_replication_role = replica;
delete from public.platform_tax_terms;
set local session_replication_role = origin;
select pg_temp.expect(pg_temp.report(pg_temp.month(1)) -> 'taxes' ->> 'configured' = 'false'
  and pg_temp.steps(pg_temp.line(1, 'in1')) like '2000.00 0.00 2000.00 %', 'T8. Sin tasa guardada debía decirlo');
select pg_temp.expect(jsonb_array_length(m) > 0 and not exists (select 1 from jsonb_array_elements(m) e
    where e.value -> 'iva_pct' <> 'null'::jsonb), 'T8. Sin tasa guardada el instructor debía saberlo')
  from (select pg_temp.mine('in1') as m) x;
select pg_temp.expect(pg_temp.save_taxes(16, 0, 0) = 'true', 'T8. La primera tasa debía guardarse');
select pg_temp.expect((select count(*) = 1 and bool_and(effective_from = '-infinity') from public.platform_tax_terms),
  'T8. La primera tasa debía valer desde siempre');
rollback to savepoint no_rate;

rollback;
