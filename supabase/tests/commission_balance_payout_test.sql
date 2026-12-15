-- Pruebas de los dos niveles, el corte automático y el pago del saldo (migración 20270111000003). Corre sobre la misma base
-- que las demás, con usuarios y catálogo propios (prefijo b9) y dentro de una sola transacción que se deshace al final. Las
-- pruebas anteriores dejan cortes y renglones, así que aquí se apartan y el rollback los regresa. Los montos son datos de
-- prueba, no precios reales. Prueba
--   P1  permisos por rol, sin sesión y de lo interno
--   P2  los dos niveles. Más abajo no hay comisión y lo ya ganado no cambia
--   P3  el corte automático. Varios meses, lo no pagado pasa al siguiente, y repetirlo no hace nada
--   P4  el pago del saldo completo, con sus rechazos, el doble clic y el corte cuadrado
--   P5  una reversa entre el cierre y el pago. Nunca se paga más que el saldo
--   P6  una comisión sin su reversa deja el corte en borrador con un aviso, y al arreglarla se cierra
--   P7  un borrador que el admin dejó a medias se vuelve a armar y se cierra, y el camino a mano sigue igual
\set ON_ERROR_STOP on

create or replace function pg_temp.id(k text) returns uuid language plpgsql immutable as $$
declare
  v text := '{
    "adm": "b9000000-0000-0000-0000-0000000000a1", "adp": "b9000000-0000-0000-0000-0000000000a2",
    "in1": "b9000000-0000-0000-0000-0000000000b1", "stu": "b9000000-0000-0000-0000-0000000000c0",
    "p": "b9000000-0000-0000-0000-0000000000d1", "z": "b9000000-0000-0000-0000-0000000000d2",
    "n1": "b9000000-0000-0000-0000-0000000000e1", "n2": "b9000000-0000-0000-0000-0000000000e2",
    "n3": "b9000000-0000-0000-0000-0000000000e3", "n4": "b9000000-0000-0000-0000-0000000000e4",
    "S1": "b9100000-0000-0000-0000-000000000001", "P1": "b9400000-0000-0000-0000-000000000001"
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

-- De vuelta al dueño de la base y sin sesión, como corre Cron
create or replace function pg_temp.as_cron() returns void language plpgsql as $$
begin
  execute 'reset role';
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '', true);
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

-- Lo que contesta admin_pay_promoter al admin. El monto, o el código y el texto del error
create or replace function pg_temp.pay_all(k text, ref text, expected numeric default null, who text default 'adm') returns text
language plpgsql as $$
declare
  v numeric;
  v_msg text;
begin
  perform pg_temp.as_user(who);
  begin
    v := public.admin_pay_promoter(pg_temp.id(k), ref, expected);
  exception when others then
    v_msg := sqlstate || ' ' || sqlerrm;
  end;
  perform pg_temp.as_cron();
  return coalesce(v_msg, v::text);
end $$;

create or replace function pg_temp.admin_refresh() returns integer language plpgsql as $$
declare
  v integer;
begin
  perform pg_temp.as_user('adm');
  v := public.admin_refresh_commission_cuts();
  perform pg_temp.as_cron();
  return v;
end $$;

-- El primer día de hace n meses, en la zona de las comisiones, y un momento de ese mes
create or replace function pg_temp.mon(n integer) returns date language sql stable as $$
  select (date_trunc('month', now() at time zone 'America/Mexico_City') - make_interval(months => n))::date
$$;
create or replace function pg_temp.day(n integer, d integer) returns timestamptz language sql stable as $$
  select (pg_temp.mon(n) + make_interval(days => d))::timestamp at time zone 'America/Mexico_City'
$$;

-- Una comisión ya escrita en el libro, de una orden que ya no existe. Devuelve su renglón
create or replace function pg_temp.earn(k text, amount numeric, at_ts timestamptz) returns bigint
language sql as $$
  insert into public.commission_ledger (kind, promoter_id, order_id, level, pct, base_mxn, amount_mxn, available_at)
    values ('accrual', pg_temp.id(k), gen_random_uuid(), 'direct', 20, amount * 5, amount, at_ts) returning id
$$;
create or replace function pg_temp.undo(r bigint) returns void language sql as $$
  insert into public.commission_ledger (kind, promoter_id, order_id, amount_mxn, reverses_id, reason)
    select 'reversal', l.promoter_id, l.order_id, -l.amount_mxn, l.id, 'refund' from public.commission_ledger l where l.id = r
$$;

create or replace function pg_temp.cut_id(n integer) returns uuid language sql as $$
  select c.id from public.commission_cuts c where c.month = pg_temp.mon(n)
$$;
-- El estado, el total a pagar y el pagado de un corte, como los lee el admin
create or replace function pg_temp.totals(n integer) returns text language plpgsql as $$
declare
  v text;
begin
  perform pg_temp.as_user('adm');
  select c.status || ' ' || c.payable_mxn || ' ' || c.paid_mxn into v
    from public.admin_list_commission_cuts() c where c.month = pg_temp.mon(n);
  perform pg_temp.as_cron();
  return v;
end $$;

begin;

-- ===================================================================== Preparación, como dueño de la base
alter table public.commission_cut_lines disable trigger user;
alter table public.commission_ledger disable trigger user;
alter table public.commission_cuts disable trigger user;
delete from public.commission_cut_lines;
delete from public.commission_ledger;
delete from public.commission_cuts;
alter table public.commission_cut_lines enable trigger user;
alter table public.commission_ledger enable trigger user;
alter table public.commission_cuts enable trigger user;

insert into auth.users (id, email, raw_user_meta_data) values
  (pg_temp.id('adm'), 'b9-admin@x.mx', '{"alias":"B9 Admin"}'),
  (pg_temp.id('adp'), 'b9-admin-promotor@x.mx', '{"alias":"B9 Admin Promotor"}'),
  (pg_temp.id('in1'), 'b9-instructor@x.mx', '{"alias":"B9 Instructor"}'),
  (pg_temp.id('stu'), 'b9-alumno@x.mx', '{"alias":"B9 Alumno"}'),
  (pg_temp.id('p'), 'b9-promotor@x.mx', '{"alias":"B9 Promotor"}'),
  (pg_temp.id('z'), 'b9-promotor2@x.mx', '{"alias":"B9 Promotor Dos"}'),
  (pg_temp.id('n1'), 'b9-n1@x.mx', '{"alias":"B9 N1"}'),
  (pg_temp.id('n2'), 'b9-n2@x.mx', '{"alias":"B9 N2"}'),
  (pg_temp.id('n3'), 'b9-n3@x.mx', '{"alias":"B9 N3"}'),
  (pg_temp.id('n4'), 'b9-n4@x.mx', '{"alias":"B9 N4"}');
update public.user_roles set role = 'admin' where user_id in (pg_temp.id('adm'), pg_temp.id('adp'));
update public.user_roles set role = 'instructor' where user_id = pg_temp.id('in1');
insert into public.subjects (id, slug, title, instructor_id, status, position) values
  (pg_temp.id('S1'), 'b9-materia', 'B9 Materia', pg_temp.id('in1'), 'published', 1);
insert into public.products (id, kind, lesson_id, block_id, subject_id, plan, access_months, visible) values
  (pg_temp.id('P1'), 'subject', null, null, pg_temp.id('S1'), null, 12, true);
insert into public.product_prices (product_id, amount_mxn, billing) values (pg_temp.id('P1'), 200.00, 'one_time');
insert into public.promoters (user_id, direct_pct, second_pct, added_by, since) values
  (pg_temp.id('p'), 20, 10, pg_temp.id('adm'), now() - interval '1 year'),
  (pg_temp.id('z'), 20, 10, pg_temp.id('adm'), now() - interval '1 year'),
  (pg_temp.id('adp'), 20, 10, pg_temp.id('adm'), now() - interval '1 year');
-- La cadena. P trajo a N1, N1 a N2, N2 a N3 y N3 a N4. Todos heredan a P de raíz
insert into public.user_attribution (user_id, source, inviter_id, root_promoter_id) values
  (pg_temp.id('n1'), 'link', pg_temp.id('p'), pg_temp.id('p')),
  (pg_temp.id('n2'), 'link', pg_temp.id('n1'), pg_temp.id('p')),
  (pg_temp.id('n3'), 'link', pg_temp.id('n2'), pg_temp.id('p')),
  (pg_temp.id('n4'), 'link', pg_temp.id('n3'), pg_temp.id('p'));

-- ===================================================================== P1. Permisos
do $$
declare
  s text;
  k text;
begin
  perform pg_temp.expect(
    has_function_privilege('authenticated', 'public.admin_pay_promoter(uuid, text, numeric)', 'execute')
    and has_function_privilege('authenticated', 'public.admin_refresh_commission_cuts()', 'execute')
    and has_function_privilege('service_role', 'public.order_attribution(uuid)', 'execute')
    and not exists (
      select 1 from unnest(array['anon', 'service_role']) r,
        unnest(array['public.admin_pay_promoter(uuid, text, numeric)', 'public.admin_refresh_commission_cuts()']) f
      where has_function_privilege(r, f, 'execute'))
    and not exists (
      select 1 from unnest(array['anon', 'authenticated', 'service_role']) r,
        unnest(array['public.refresh_commission_cuts()', 'public.commission_missing_reversals(uuid)']) f
      where has_function_privilege(r, f, 'execute')),
    'P1. Los permisos de las funciones no son los esperados');
  foreach s in array array[
    format('select public.admin_pay_promoter(%L, %L)', pg_temp.id('p'), 'SPEI-PRUEBA'),
    'select public.admin_refresh_commission_cuts()'] loop
    -- El propio promotor tampoco
    foreach k in array array['stu', 'in1', 'p'] loop
      perform pg_temp.as_user(k);
      perform pg_temp.expect(pg_temp.state(s) = '42501', 'P1. ' || k || ' debía recibir 42501 en ' || s);
      reset role;
    end loop;
    perform pg_temp.as_no_session();
    perform pg_temp.expect(pg_temp.state(s) = '28000', 'P1. Sin sesión debía recibir 28000 en ' || s);
    reset role;
    perform pg_temp.as_anon();
    perform pg_temp.expect(pg_temp.state(s) = '42501', 'P1. anon debía recibir 42501 en ' || s);
    reset role;
  end loop;
  perform pg_temp.as_user('stu');
  perform pg_temp.expect(pg_temp.state('select public.refresh_commission_cuts()') = '42501', 'P1. Un alumno corrió el corte interno');
  perform pg_temp.as_cron();
end $$;

-- ===================================================================== P2. Dos niveles y nada más abajo
do $$
declare
  k text;
  r jsonb;
  v_before bigint;
begin
  perform pg_temp.expect(
    (select level = 'direct' and direct_pct = 20 and second_pct = 10 and root_active from public.order_attribution(pg_temp.id('n1')))
    and (select level = 'second' and inviter_id = pg_temp.id('n1') from public.order_attribution(pg_temp.id('n2')))
    and (select level = 'none' and inviter_id = pg_temp.id('n2') and root_promoter_id = pg_temp.id('p')
         from public.order_attribution(pg_temp.id('n3')))
    and (select level = 'none' from public.order_attribution(pg_temp.id('n4')))
    and (select level = 'none' and source = 'alone' and root_promoter_id is null from public.order_attribution(pg_temp.id('stu'))),
    'P2. Los niveles no son los esperados');
  -- Lo que ganó antes con una compra de más abajo se queda
  insert into public.commission_ledger (kind, promoter_id, order_id, level, pct, base_mxn, amount_mxn, available_at)
    values ('accrual', pg_temp.id('p'), gen_random_uuid(), 'second', 10, 70, 7, now() - interval '1 hour') returning id into v_before;
  foreach k in array array['n1', 'n2', 'n3', 'n4'] loop
    r := public.open_course_checkout(pg_temp.id(k), array[pg_temp.id('P1')], 'card', null, 20000);
    r := public.settle_course_checkout((r ->> 'checkout_id')::uuid, now(), 'pi_b9_' || k, 20000, 'mxn', 'evt_b9_' || k,
      jsonb_build_object('id', 'evt_b9_' || k));
    perform pg_temp.expect(r ->> 'status' = 'paid', 'P2. La compra de ' || k || ' debía quedar pagada');
  end loop;
  perform pg_temp.expect(
    (select array_agg(l.level || ' ' || l.amount_mxn order by l.amount_mxn desc) = array['direct 40.00', 'second 20.00']
     from public.commission_ledger l join public.orders o on o.id = l.order_id where l.promoter_id = pg_temp.id('p')),
    'P2. P debía ganar 20 por ciento de N1 y 10 por ciento de N2, y nada de N3 ni N4');
  perform pg_temp.expect(
    not exists (select 1 from public.commission_skips s join public.orders o on o.id = s.order_id
      where o.user_id in (pg_temp.id('n3'), pg_temp.id('n4')))
    and (select amount_mxn = 7 and level = 'second' from public.commission_ledger where id = v_before)
    and (select available_mxn = 7 and pending_mxn = 60 from public.commission_balance_rows(now()) where promoter_id = pg_temp.id('p')),
    'P2. Lo ganado antes debía quedarse y una compra de más abajo no debía dejar marca');
end $$;

-- Desde aquí, sin lo que ya estaba disponible
alter table public.commission_ledger disable trigger user;
delete from public.commission_ledger where available_at <= now();
alter table public.commission_ledger enable trigger user;
savepoint clean;

-- ===================================================================== P3. El corte automático
do $$
declare
  n integer;
begin
  -- Solo con comisiones que todavía no se liberan no hay nada que cortar
  n := public.refresh_commission_cuts();
  perform pg_temp.expect(n = 0 and not exists (select 1 from public.commission_cuts), 'P3. Sin nada disponible no debía armar cortes');
  -- Una que se libera este mes tampoco
  perform pg_temp.earn('p', 30, pg_temp.day(0, 0) + interval '1 second');
  perform pg_temp.expect(public.refresh_commission_cuts() = 0, 'P3. El mes en curso no se corta');
  perform pg_temp.earn('p', 100, pg_temp.day(3, 5));
  perform pg_temp.earn('p', 50, pg_temp.day(2, 5));
  perform pg_temp.earn('z', 80, pg_temp.day(1, 5));
  n := public.refresh_commission_cuts();
  perform pg_temp.expect(n = 3, 'P3. Debía armar tres cortes y armó ' || n);
end $$;
select pg_temp.expect(
  (select array_agg(c.status order by c.month) = array['abandoned', 'abandoned', 'closed']
     and bool_and(c.created_by is null and c.closed_by is null and c.abandoned_by is null)
     and bool_and(c.cutoff_at = (c.month + interval '1 month')::timestamp at time zone 'America/Mexico_City')
     and count(*) filter (where c.abandon_note like 'Corte automático%') = 2
   from public.commission_cuts c),
  'P3. Los dos primeros debían darse por terminados con su nota y el del mes pasado quedar cerrado, sin autor');
select pg_temp.expect(
  pg_temp.totals(3) = 'abandoned 100.00 0' and pg_temp.totals(2) = 'abandoned 150.00 0' and pg_temp.totals(1) = 'closed 230.00 0',
  'P3. Lo no pagado debía pasar de un corte al siguiente. ' || concat_ws(', ', pg_temp.totals(3), pg_temp.totals(2), pg_temp.totals(1)));
select pg_temp.expect(
  not exists (select 1 from public.admin_course_actions a where a.detail ->> 'automatic' = 'true')
  and not exists (select 1 from public.admin_alerts x where x.kind = 'commission_cut_blocked')
  and not exists (select 1 from public.commission_ledger where kind = 'payout'),
  'P3. Cron no debía dejar bitácora de un admin, ni avisos, ni pagos');
-- Repetirlo, por Cron o al abrir el panel, no cambia nada
create temp table before_again as select to_jsonb(c) as j from public.commission_cuts c;
select pg_temp.expect(public.refresh_commission_cuts() = 0, 'P3. La segunda corrida no debía armar nada');
select pg_temp.expect(pg_temp.admin_refresh() = 0, 'P3. Abrir el panel no debía armar nada');
select pg_temp.expect((select count(*) = 3 from public.commission_cuts)
  and not exists (select to_jsonb(c) from public.commission_cuts c except select j from before_again), 'P3. Repetirlo cambió un corte');
savepoint with_cuts;

-- ===================================================================== P4. Pagar el saldo completo
do $$
declare
  v text;
  v_rows bigint;
begin
  select count(*) into v_rows from public.commission_ledger;
  foreach v in array array['', '   ', repeat('x', 121)] loop
    perform pg_temp.expect(pg_temp.pay_all('p', v) like '22023%', 'P4. Se aceptó una referencia mal puesta');
  end loop;
  perform pg_temp.expect(pg_temp.pay_all('n1', 'SPEI-PRUEBA') like '22023%no tiene saldo%', 'P4. Se pagó a quien no tiene saldo');
  perform pg_temp.expect(pg_temp.pay_all('p', 'SPEI-PRUEBA', 150) like '22023%180.00 pesos%', 'P4. Se registró un monto que ya no es el saldo');
  -- A uno mismo, aunque tenga saldo
  perform pg_temp.earn('adp', 25, pg_temp.day(0, 0));
  perform pg_temp.expect(pg_temp.pay_all('adp', 'SPEI-PRUEBA', null, 'adp') like '42501%', 'P4. Un admin se registró un pago');
  perform pg_temp.expect((select count(*) = v_rows + 1 from public.commission_ledger), 'P4. Un rechazo dejó algo en el libro');

  -- P tiene 150 del corte y 30 de este mes. Un renglón de 180, con 150 para el corte
  v := pg_temp.pay_all('p', '  SPEI-PRUEBA-1  ', 180);
  perform pg_temp.expect(v = '180.00', 'P4. Debía devolver 180 y devolvió ' || coalesce(v, 'null'));
  perform pg_temp.expect(
    (select count(*) = 1 and bool_and(amount_mxn = -180 and cut_mxn = 150 and cut_id = pg_temp.cut_id(1) and reference = 'SPEI-PRUEBA-1')
     from public.commission_ledger where kind = 'payout')
    and (select balance_mxn = 0 and pending_mxn = 60 from public.commission_balance_rows(now()) where promoter_id = pg_temp.id('p')),
    'P4. El renglón del pago no quedó como debía, o tocó lo que todavía no se libera');
  v := pg_temp.totals(1);
  perform pg_temp.expect(v = 'closed 230.00 150.00', 'P4. El corte debía llevar 150 pagados y seguir cerrado. ' || v);
  perform pg_temp.expect(
    (select count(*) = 1 and bool_and(a.actor_id = pg_temp.id('adm') and a.detail ->> 'amount_mxn' = '180.00'
        and a.detail ->> 'cut_mxn' = '150.00' and a.detail ->> 'cut_id' = pg_temp.cut_id(1)::text)
     from public.admin_course_actions a where a.action = 'commission_payout_recorded' and a.target_user = pg_temp.id('p')),
    'P4. Faltó el renglón de la bitácora');
  -- El doble clic
  v := pg_temp.pay_all('p', 'SPEI-PRUEBA-1');
  perform pg_temp.expect(v like '22023%no tiene saldo%' and (select count(*) = 1 from public.commission_ledger where kind = 'payout'),
    'P4. Un segundo clic volvió a pagar');
  -- En ese corte P ya está pagado también para el camino a mano, y el de Z sigue funcionando y termina el corte
  perform set_config('b9.cut', pg_temp.cut_id(1)::text, true);
  perform pg_temp.as_user('adm');
  perform pg_temp.expect(pg_temp.state(format('select public.admin_record_commission_payout(%L, %L, %L)', current_setting('b9.cut'),
    pg_temp.id('p'), 'OTRA')) = '22023', 'P4. El camino a mano volvió a pagar lo mismo');
  perform public.admin_record_commission_payout(current_setting('b9.cut')::uuid, pg_temp.id('z'), 'SPEI-PRUEBA-2');
  perform pg_temp.expect(
    (select array_agg(l.paid_mxn || ' ' || l.reference order by l.paid_mxn) = array['80.00 SPEI-PRUEBA-2', '150.00 SPEI-PRUEBA-1']
     from public.admin_commission_cut_lines(current_setting('b9.cut')::uuid) l),
    'P4. Los renglones del corte no cuadran con los pagos');
  perform pg_temp.as_cron();
  v := pg_temp.totals(1);
  perform pg_temp.expect(v = 'paid 230.00 230.00', 'P4. El corte debía quedar pagado y cuadrado. ' || v);

  -- Lo que se libera después se paga sin tocar el corte, aunque ya esté pagado
  perform pg_temp.earn('p', 40, now() - interval '1 minute');
  perform pg_temp.expect(pg_temp.pay_all('p', 'SPEI-PRUEBA-3') = '40.00', 'P4. Lo nuevo debía pagarse');
  v := pg_temp.totals(1);
  perform pg_temp.expect((select cut_id is null and cut_mxn is null from public.commission_ledger where reference = 'SPEI-PRUEBA-3')
    and v = 'paid 230.00 230.00', 'P4. Un pago fuera del corte no debía tocarlo');
end $$;
-- El libro no acepta una parte del corte sin corte ni mayor que el pago
select pg_temp.expect(pg_temp.state(format(
    'insert into public.commission_ledger (kind, promoter_id, amount_mxn, cut_id, cut_mxn, reference) values (%L, %L, -10, %s, %s, %L)',
    'payout', pg_temp.id('n4'), x.cut, x.part, 'X')) = '23514', 'P4. El libro aceptó un pago mal formado')
  from (values ('null', '5'), (quote_literal(pg_temp.cut_id(1)), '11'), (quote_literal(pg_temp.cut_id(1)), '0')) as x(cut, part);

-- ===================================================================== P5. Una reversa entre el cierre y el pago
rollback to savepoint with_cuts;
do $$
declare
  v text;
begin
  -- A P se le devuelven los 100 del corte. Su saldo baja a 80, 50 del corte y 30 de este mes
  perform pg_temp.undo((select id from public.commission_ledger where amount_mxn = 100));
  perform pg_temp.expect(pg_temp.pay_all('p', 'SPEI-PRUEBA') = '80.00', 'P5. Debía pagar el saldo y no lo que decía el corte');
  v := pg_temp.totals(1);
  perform pg_temp.expect(v = 'closed 230.00 80.00'
    and (select balance_mxn = 0 from public.commission_balance_rows(now()) where promoter_id = pg_temp.id('p')),
    'P5. El corte debía llevar los 80. ' || v);
  -- A Z se le devuelve todo. No hay nada que pagar
  perform pg_temp.undo((select id from public.commission_ledger where amount_mxn = 80 and kind = 'accrual'));
  perform pg_temp.expect(pg_temp.pay_all('z', 'SPEI-PRUEBA') like '22023%no tiene saldo%', 'P5. Se pagó un saldo en cero');
  -- Un saldo negativo tampoco
  perform pg_temp.undo((select id from public.commission_ledger where amount_mxn = 50));
  perform pg_temp.expect((select balance_mxn = -50 from public.commission_balance_rows(now()) where promoter_id = pg_temp.id('p')),
    'P5. El saldo debía quedar en menos 50');
  perform pg_temp.expect(pg_temp.pay_all('p', 'SPEI-PRUEBA') like '22023%no tiene saldo%', 'P5. Se pagó un saldo negativo');
end $$;

-- ===================================================================== P6. Una comisión sin su reversa
rollback to savepoint clean;
do $$
declare
  o uuid := (select id from public.orders where user_id = pg_temp.id('n1'));
  n integer;
  v text;
begin
  perform pg_temp.earn('z', 80, pg_temp.day(2, 5));
  perform pg_temp.earn('p', 15, pg_temp.day(2, 5));
  insert into public.course_order_reversals (order_id, reason) values (o, 'refund');
  n := public.refresh_commission_cuts();
  perform pg_temp.expect(n = 1 and (select count(*) = 1 and bool_and(month = pg_temp.mon(2) and status = 'draft') from public.commission_cuts),
    'P6. Debía quedarse en el primer corte, en borrador');
  perform pg_temp.expect((select count(*) = 1 from public.admin_alerts x
    where x.kind = 'commission_cut_blocked' and x.user_id is null and x.detail ->> 'cut_id' = pg_temp.cut_id(2)::text
      and x.detail ->> 'order_id' = o::text and x.detail ->> 'orders' = '1'), 'P6. Debía dejar un aviso con el corte y la orden');
  -- Otra vez. Ni truena ni repite el aviso
  perform pg_temp.expect(pg_temp.admin_refresh() = 0, 'P6. Un corte que sigue detenido no cuenta otra vez');
  perform pg_temp.expect(public.refresh_commission_cuts() = 0, 'P6. Un corte que sigue detenido no cuenta otra vez');
  perform pg_temp.expect((select count(*) = 1 from public.admin_alerts where kind = 'commission_cut_blocked'), 'P6. El aviso se repitió');
  -- A ese promotor no se le paga con un saldo inflado. A los demás sí
  perform pg_temp.expect(pg_temp.pay_all('p', 'SPEI-PRUEBA') like '22023%sin su reversa%', 'P6. Se pagó a quien le falta una reversa');
  perform pg_temp.expect(pg_temp.pay_all('z', 'SPEI-PRUEBA') = '80.00', 'P6. A otro promotor debía poder pagársele');
  -- El admin la repite y los cortes se cierran solos
  perform pg_temp.as_user('adm');
  perform public.admin_retry_commission(o);
  perform pg_temp.as_cron();
  n := pg_temp.admin_refresh();
  perform pg_temp.expect(n = 2, 'P6. Con la reversa escrita debía cerrar los dos meses y cerró ' || n);
  v := concat_ws(', ', pg_temp.totals(2), pg_temp.totals(1));
  perform pg_temp.expect(v = 'abandoned 15.00 0, closed 15.00 0', 'P6. Los cortes no quedaron como debían. ' || v);
  -- Con el admin presente sí hay bitácora, marcada como automática
  perform pg_temp.expect(
    (select count(*) filter (where a.action = 'commission_cut_closed') = 2
       and count(*) filter (where a.action = 'commission_cut_abandoned') = 1 and bool_and(a.actor_id = pg_temp.id('adm'))
     from public.admin_course_actions a where a.detail ->> 'automatic' = 'true'), 'P6. La bitácora del corte automático no quedó');
end $$;

-- ===================================================================== P7. El camino a mano sigue igual
rollback to savepoint clean;
do $$
declare
  v_cut uuid;
  v text;
begin
  perform pg_temp.earn('z', 80, pg_temp.day(1, 5));
  perform pg_temp.as_user('adm');
  v_cut := (public.admin_commission_cut_draft(pg_temp.mon(1)) ->> 'cut_id')::uuid;
  perform pg_temp.as_cron();
  -- Llega otra comisión del mes y el borrador ya no cuadra. La corrida lo arma otra vez y lo cierra
  perform pg_temp.earn('z', 20, pg_temp.day(1, 6));
  perform pg_temp.expect(public.refresh_commission_cuts() = 1, 'P7. Debía cerrar el borrador del admin');
  v := pg_temp.totals(1);
  perform pg_temp.expect((select id = v_cut and created_by = pg_temp.id('adm') and closed_by is null and status = 'closed'
    from public.commission_cuts) and v = 'closed 100.00 0', 'P7. El borrador no se volvió a armar');
  perform pg_temp.as_user('adm');
  perform public.admin_record_commission_payout(v_cut, pg_temp.id('z'), 'SPEI-PRUEBA');
  perform pg_temp.as_cron();
  v := pg_temp.totals(1);
  perform pg_temp.expect(v = 'paid 100.00 100.00' and pg_temp.pay_all('z', 'SPEI-PRUEBA') like '22023%no tiene saldo%',
    'P7. El pago a mano debía dejar el corte pagado y el saldo en cero');
end $$;

rollback;

\echo 'TODAS LAS PRUEBAS DEL PAGO DEL SALDO PASARON'
