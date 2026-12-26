-- Pruebas del libro de comisiones y el corte mensual de E2 (migración 20261223000001_commissions.sql). Corre sobre la
-- misma base que las demás, con usuarios y catálogo propios (prefijo e2). Los montos son datos de prueba de esta
-- corrida, no precios reales. Prueba
--   C1  permisos de tablas y funciones, y que el libro no lo toca nadie por la API
--   C2  20 y 10 por ciento con los valores del promotor, y tasas propias de otro promotor
--   C3  llegó solo, promotor sin vigencia y correo repetido no generan comisión, con su marca
--   C4  aviso de pago repetido
--   C5  devolución dentro de 7 días, y devolución de una orden sin comisión
--   C6  el libro y la marca de omitidas no se editan ni se borran
--   C7  roles. Alumno, instructor, anónimo, sin sesión y admin sin segundo factor
--   C8  el corte suma solo lo disponible, el cierre es inmutable, el pago doble se rechaza
--   C9  contracargo después del corte, saldo negativo que se arrastra, y borrador viejo que no cierra
--   C10 repetir la migración no cambia nada, y el relleno hacia atrás da su comisión a lo que quedó sin ella
--   C11 falla del enganche de pago (aviso sin cuenta), falla del enganche de reversa (el error sube y se deshace),
--       reintento del admin, reversa por cobro cuando la orden ya no existe, borde de la disponibilidad
--   C12 contracargo con la orden ya borrada. Lo que ve el admin, la reversa que apunta a su comisión y que un aviso repetido no reversa dos veces
--   Dentro de C2, C8 y C9, además. Un promotor dado de baja entre el pago y el corte cobra lo suyo, una orden con
--   comisión de monto cero no deja renglón, una disputa abierta deja su comisión fuera del corte, un corte atorado
--   se da por terminado y lo no pagado pasa al siguiente, y el cierre se niega con una comisión de orden revertida
--   sin su reversa
-- Una consulta no ve lo que escribe una función volátil en la misma sentencia, así que se escribe y se lee aparte. Las
-- pruebas anteriores dejan datos, así que cada aserción se filtra a lo de aquí
\set ON_ERROR_STOP on

create or replace function pg_temp.id(k text) returns uuid language plpgsql immutable as $$
declare
  v text := '{
    "adm": "e2000000-0000-0000-0000-000000000001", "in1": "e2000000-0000-0000-0000-000000000002",
    "stu": "e2000000-0000-0000-0000-000000000003", "p": "e2000000-0000-0000-0000-000000000004",
    "p2": "e2000000-0000-0000-0000-000000000005", "q": "e2000000-0000-0000-0000-000000000006",
    "s1": "e2000000-0000-0000-0000-000000000007", "b1": "e2000000-0000-0000-0000-000000000011",
    "b2": "e2000000-0000-0000-0000-000000000012", "b3": "e2000000-0000-0000-0000-000000000013",
    "b4": "e2000000-0000-0000-0000-000000000014", "b5": "e2000000-0000-0000-0000-000000000015",
    "b6": "e2000000-0000-0000-0000-000000000016", "b8": "e2000000-0000-0000-0000-000000000018",
    "b9": "e2000000-0000-0000-0000-000000000019", "bm": "e2000000-0000-0000-0000-00000000001a",
    "p3": "e2000000-0000-0000-0000-000000000008", "p4": "e2000000-0000-0000-0000-000000000009",
    "b10": "e2000000-0000-0000-0000-00000000001b", "b11": "e2000000-0000-0000-0000-00000000001c",
    "b12": "e2000000-0000-0000-0000-00000000001d", "bx": "e2000000-0000-0000-0000-00000000001e",
    "bd": "e2000000-0000-0000-0000-00000000001f", "br": "e2000000-0000-0000-0000-000000000020",
    "bb": "e2000000-0000-0000-0000-000000000021", "bf": "e2000000-0000-0000-0000-000000000022",
    "bz1": "e2000000-0000-0000-0000-000000000023", "bz2": "e2000000-0000-0000-0000-000000000024",
    "S1": "e2100000-0000-0000-0000-000000000001", "B1": "e2200000-0000-0000-0000-000000000001",
    "L1": "e2300000-0000-0000-0000-000000000001", "P1": "e2400000-0000-0000-0000-000000000001",
    "PR1": "e2500000-0000-0000-0000-000000000001"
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

create or replace function pg_temp.require_mfa(p_flag jsonb) returns void language sql as $$
  insert into public.platform_settings (key, value) values ('feature_flags', jsonb_build_object('requireMfa', p_flag))
  on conflict (key) do update set value = public.platform_settings.value || jsonb_build_object('requireMfa', p_flag)
$$;

-- Primer instante del mes pasado y del actual, en la zona de las comisiones (la de platform_settings). El corte del mes
-- de hace dos meses cierra en c1, y el del mes pasado en c2
create or replace function pg_temp.c1() returns timestamptz language sql stable as $$
  select (date_trunc('month', now() at time zone 'America/Mexico_City') - interval '1 month') at time zone 'America/Mexico_City'
$$;
create or replace function pg_temp.c2() returns timestamptz language sql stable as $$
  select date_trunc('month', now() at time zone 'America/Mexico_City') at time zone 'America/Mexico_City'
$$;
create or replace function pg_temp.mon(n integer) returns date language sql stable as $$
  select (date_trunc('month', now() at time zone 'America/Mexico_City') - make_interval(months => n))::date
$$;

-- Abre y liquida una orden de la lección de prueba, como lo haría el aviso de Stripe. Devuelve la orden
create or replace function pg_temp.pay(u text, paid_ts timestamptz) returns uuid language plpgsql as $$
declare
  o uuid;
  r jsonb;
begin
  o := (public.open_course_order(pg_temp.id(u), pg_temp.id('P1'), 'card') ->> 'order_id')::uuid;
  r := public.settle_course_order(o, paid_ts, 'pi_e2_' || u, 20000, 'mxn', 'evt_e2_' || u,
    jsonb_build_object('id', 'evt_e2_' || u));
  if r ->> 'status' <> 'paid' then raise exception 'La orden de % no quedó pagada, %', u, r; end if;
  return o;
end $$;

create or replace function pg_temp.order_of(u text) returns uuid language sql as $$
  select id from public.orders where user_id = pg_temp.id(u)
$$;

-- Los ledger de una orden, sumados
create or replace function pg_temp.sum_of(o uuid, k text) returns numeric language sql as $$
  select coalesce(sum(amount_mxn), 0) from public.commission_ledger where order_id = o and kind = k
$$;

-- ===================================================================== Preparación, como dueño de la base
insert into auth.users (id, email, raw_user_meta_data) values
  (pg_temp.id('adm'), 'e2-admin@x.mx', '{"alias":"E2 Admin"}'),
  (pg_temp.id('in1'), 'e2-instructor@x.mx', '{"alias":"E2 Instructor"}'),
  (pg_temp.id('stu'), 'e2-alumno@x.mx', '{"alias":"E2 Alumno"}'),
  (pg_temp.id('p'), 'e2-promotor@x.mx', '{"alias":"E2 Promotor"}'),
  (pg_temp.id('p2'), 'e2-promotor2@x.mx', '{"alias":"E2 Promotor Dos"}'),
  (pg_temp.id('q'), 'e2-promotor-baja@x.mx', '{"alias":"E2 Promotor Baja"}'),
  (pg_temp.id('s1'), 'e2-intermedio@x.mx', '{"alias":"E2 Intermedio"}'),
  (pg_temp.id('b1'), 'e2-b1@x.mx', '{"alias":"E2 B1"}'),
  (pg_temp.id('b2'), 'e2-b2@x.mx', '{"alias":"E2 B2"}'),
  (pg_temp.id('b3'), 'e2-b3@x.mx', '{"alias":"E2 B3"}'),
  (pg_temp.id('b4'), 'e2-b4@x.mx', '{"alias":"E2 B4"}'),
  (pg_temp.id('b5'), 'e2-b5@x.mx', '{"alias":"E2 B5"}'),
  (pg_temp.id('b6'), 'e2-b6@x.mx', '{"alias":"E2 B6"}'),
  (pg_temp.id('b8'), 'e2-b8@x.mx', '{"alias":"E2 B8"}'),
  (pg_temp.id('b9'), 'e2-b9@x.mx', '{"alias":"E2 B9"}'),
  (pg_temp.id('bm'), 'e2-promotor+otra@x.mx', '{"alias":"E2 BM"}'),
  (pg_temp.id('p3'), 'e2-promotor-cero@x.mx', '{"alias":"E2 Promotor Cero"}'),
  (pg_temp.id('p4'), 'e2-promotor-cuatro@x.mx', '{"alias":"E2 Promotor Cuatro"}'),
  (pg_temp.id('b10'), 'e2-b10@x.mx', '{"alias":"E2 B10"}'),
  (pg_temp.id('b11'), 'e2-b11@x.mx', '{"alias":"E2 B11"}'),
  (pg_temp.id('b12'), 'e2-b12@x.mx', '{"alias":"E2 B12"}'),
  (pg_temp.id('bx'), 'e2-bx@x.mx', '{"alias":"E2 BX"}'),
  (pg_temp.id('bd'), 'e2-bd@x.mx', '{"alias":"E2 BD"}'),
  (pg_temp.id('br'), 'e2-br@x.mx', '{"alias":"E2 BR"}'),
  (pg_temp.id('bb'), 'e2-bb@x.mx', '{"alias":"E2 BB"}'),
  (pg_temp.id('bf'), 'e2-bf@x.mx', '{"alias":"E2 BF"}'),
  (pg_temp.id('bz1'), 'e2-bz1@x.mx', '{"alias":"E2 BZ1"}'),
  (pg_temp.id('bz2'), 'e2-bz2@x.mx', '{"alias":"E2 BZ2"}');
update public.user_roles set role = 'admin' where user_id = pg_temp.id('adm');
update public.user_roles set role = 'instructor' where user_id = pg_temp.id('in1');

insert into public.subjects (id, slug, title, instructor_id, status, position) values
  (pg_temp.id('S1'), 'e2-materia', 'E2 Materia', pg_temp.id('in1'), 'published', 1);
insert into public.blocks (id, subject_id, slug, title, status, position) values
  (pg_temp.id('B1'), pg_temp.id('S1'), 'e2-bloque', 'E2 Bloque', 'published', 1);
insert into public.lessons (id, block_id, title, status, position) values
  (pg_temp.id('L1'), pg_temp.id('B1'), 'E2 Clase', 'published', 1);
insert into public.products (id, kind, lesson_id, block_id, subject_id, plan, access_months, visible) values
  (pg_temp.id('P1'), 'lesson', pg_temp.id('L1'), null, null, null, 12, true);
insert into public.product_prices (id, product_id, amount_mxn, billing) values
  (pg_temp.id('PR1'), pg_temp.id('P1'), 200.00, 'one_time');

-- Promotores. E2 Promotor con las tasas por omisión (20 y 10), el otro con tasas propias para ver que nada está
-- escrito en el código, y el de baja que se da de baja antes de que nadie le compre
begin;
select pg_temp.as_user('adm');
select public.admin_set_promoter(pg_temp.id('p'), 20, 10, 'prueba E2');
select public.admin_set_promoter(pg_temp.id('p2'), 25, 12, 'prueba E2');
select public.admin_set_promoter(pg_temp.id('q'), 20, 10, 'prueba E2');
select public.admin_set_promoter(pg_temp.id('p3'), 0, 0, 'prueba E2');
select public.admin_set_promoter(pg_temp.id('p4'), 20, 10, 'prueba E2');
commit;
begin;
select pg_temp.as_user('adm');
select public.admin_revoke_promoter(pg_temp.id('q'), 'baja de prueba');
commit;

-- La atribución, escrita como la deja claim_attribution. s1 llegó con el enlace del promotor, b2 con el de s1
insert into public.user_attribution (user_id, source, inviter_id, root_promoter_id) values
  (pg_temp.id('s1'), 'link', pg_temp.id('p'), pg_temp.id('p')),
  (pg_temp.id('b1'), 'link', pg_temp.id('p'), pg_temp.id('p')),
  (pg_temp.id('b2'), 'link', pg_temp.id('s1'), pg_temp.id('p')),
  (pg_temp.id('b4'), 'link', pg_temp.id('q'), pg_temp.id('q')),
  (pg_temp.id('b5'), 'link', pg_temp.id('p'), pg_temp.id('p')),
  (pg_temp.id('b6'), 'link', pg_temp.id('p'), pg_temp.id('p')),
  (pg_temp.id('b8'), 'link', pg_temp.id('p2'), pg_temp.id('p2')),
  (pg_temp.id('b9'), 'link', pg_temp.id('p2'), pg_temp.id('p2')),
  (pg_temp.id('bm'), 'link', pg_temp.id('p'), pg_temp.id('p')),
  (pg_temp.id('b10'), 'link', pg_temp.id('p3'), pg_temp.id('p3')),
  (pg_temp.id('b11'), 'link', pg_temp.id('p4'), pg_temp.id('p4')),
  (pg_temp.id('b12'), 'link', pg_temp.id('p'), pg_temp.id('p')),
  (pg_temp.id('bx'), 'link', pg_temp.id('p'), pg_temp.id('p')),
  (pg_temp.id('bd'), 'link', pg_temp.id('p'), pg_temp.id('p')),
  (pg_temp.id('br'), 'link', pg_temp.id('p'), pg_temp.id('p')),
  (pg_temp.id('bb'), 'link', pg_temp.id('p'), pg_temp.id('p')),
  (pg_temp.id('bf'), 'link', pg_temp.id('p'), pg_temp.id('p')),
  (pg_temp.id('bz1'), 'link', pg_temp.id('p2'), pg_temp.id('p2')),
  (pg_temp.id('bz2'), 'link', pg_temp.id('p2'), pg_temp.id('p2'));
insert into public.user_attribution (user_id, source, reason) values (pg_temp.id('b3'), 'alone', 'no_link');

-- ===================================================================== C1. Permisos
select pg_temp.expect(
  not has_table_privilege('authenticated', 'public.commission_ledger', 'select,insert,update,delete,truncate')
  and not has_table_privilege('service_role', 'public.commission_ledger', 'select,insert,update,delete,truncate')
  and not has_table_privilege('anon', 'public.commission_ledger', 'select,insert,update,delete')
  and not has_table_privilege('authenticated', 'public.commission_cuts', 'select,insert,update,delete')
  and not has_table_privilege('service_role', 'public.commission_cuts', 'select,insert,update,delete')
  and not has_table_privilege('authenticated', 'public.commission_cut_lines', 'select,insert,update,delete')
  and not has_table_privilege('authenticated', 'public.commission_skips', 'select,insert,update,delete')
  and not has_table_privilege('service_role', 'public.commission_skips', 'select,insert,update,delete')
  and not has_table_privilege('authenticated', 'public.commission_cuts', 'truncate'),
  'C1. Las tablas de comisiones no deben tener permisos para la API');
select pg_temp.expect(
  (select bool_and(relrowsecurity) from pg_class where oid in ('public.commission_ledger'::regclass,
    'public.commission_skips'::regclass, 'public.commission_cuts'::regclass, 'public.commission_cut_lines'::regclass)),
  'C1. Las tablas de comisiones deben tener seguridad por fila');
select pg_temp.expect(
  has_function_privilege('authenticated', 'public.admin_commission_cut_draft(date)', 'execute')
  and has_function_privilege('authenticated', 'public.admin_close_commission_cut(uuid)', 'execute')
  and has_function_privilege('authenticated', 'public.admin_record_commission_payout(uuid, uuid, text)', 'execute')
  and has_function_privilege('authenticated', 'public.admin_abandon_commission_cut(uuid, text)', 'execute')
  and has_function_privilege('authenticated', 'public.admin_retry_commission(uuid)', 'execute')
  and not has_function_privilege('anon', 'public.admin_retry_commission(uuid)', 'execute')
  and not has_function_privilege('service_role', 'public.admin_retry_commission(uuid)', 'execute')
  and has_function_privilege('service_role', 'public.commission_reverse_by_intent(text, text)', 'execute')
  and not has_function_privilege('authenticated', 'public.commission_reverse_by_intent(text, text)', 'execute')
  and not has_function_privilege('anon', 'public.commission_reverse_by_intent(text, text)', 'execute')
  and has_function_privilege('authenticated', 'public.admin_list_commission_balances()', 'execute')
  and not has_function_privilege('anon', 'public.admin_commission_cut_draft(date)', 'execute')
  and not has_function_privilege('anon', 'public.admin_list_commission_balances()', 'execute')
  and not has_function_privilege('service_role', 'public.admin_record_commission_payout(uuid, uuid, text)', 'execute')
  and not has_function_privilege('authenticated', 'public.commission_accrue_for_order(uuid)', 'execute')
  and not has_function_privilege('service_role', 'public.commission_accrue_for_order(uuid)', 'execute')
  and not has_function_privilege('authenticated', 'public.commission_reverse_for_order(uuid, text)', 'execute')
  and not has_function_privilege('service_role', 'public.commission_reverse_for_order(uuid, text)', 'execute')
  and not has_function_privilege('authenticated', 'public.on_course_order_reversed(uuid, text)', 'execute')
  and not has_function_privilege('authenticated', 'public.order_paid_effects(uuid)', 'execute')
  and not has_function_privilege('authenticated', 'public.commission_balance_rows(timestamptz)', 'execute'),
  'C1. Permisos de las funciones de comisiones');
do $$
declare
  r record;
  n integer := 0;
begin
  for r in
    select p.oid::regprocedure::text as f, p.proacl, p.prosecdef,
      exists (select 1 from unnest(p.proconfig) c where c like 'search_path=%') as pinned
    from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
    where ns.nspname = 'public'
      and p.proname in ('commission_settings', 'commission_cuts_guard', 'commission_cut_lines_guard',
        'commission_failure_alert', 'commission_balance_rows', 'commission_cut_rows', 'commission_accrue_for_order',
        'commission_reverse_for_order', 'order_paid_effects', 'on_course_order_reversed',
        'admin_list_commission_balances', 'admin_list_commission_ledger', 'admin_list_commission_skips',
        'admin_list_commission_cuts', 'admin_commission_cut_lines', 'admin_commission_cut_draft',
        'admin_close_commission_cut', 'admin_record_commission_payout', 'commission_reverse_by_intent',
        'admin_abandon_commission_cut', 'admin_retry_commission')
  loop
    n := n + 1;
    if r.proacl is null or exists (select 1 from aclexplode(r.proacl) a where a.grantee = 0) then
      raise exception 'FALLA C1. public puede ejecutar %', r.f;
    end if;
    if not r.prosecdef or not r.pinned then
      raise exception 'FALLA C1. % no es security definer con search_path fijo', r.f;
    end if;
  end loop;
  if n <> 21 then raise exception 'FALLA C1. Se esperaban 21 funciones y hay %', n; end if;
end $$;

-- ===================================================================== C2. 20 y 10 por ciento
select pg_temp.pay('b1', pg_temp.c1() - interval '30 days') as o1 \gset
select pg_temp.pay('b2', pg_temp.c1() - interval '30 days') as o2 \gset
select pg_temp.pay('b8', pg_temp.c1() - interval '30 days') as o8 \gset
select pg_temp.pay('b5', pg_temp.c1() + interval '2 days') as o5 \gset
select pg_temp.pay('b6', now()) as o6 \gset
select pg_temp.pay('b3', pg_temp.c1() - interval '30 days') as o3 \gset
select pg_temp.pay('b4', pg_temp.c1() - interval '30 days') as o4 \gset
select pg_temp.pay('bm', pg_temp.c1() - interval '30 days') as om \gset
select pg_temp.pay('b10', pg_temp.c1() - interval '30 days') as o10 \gset
select pg_temp.pay('b11', pg_temp.c1() - interval '30 days') as o11 \gset
select pg_temp.pay('b12', pg_temp.c1() - interval '30 days') as o12 \gset

select pg_temp.expect(
  (select count(*) = 1 and bool_and(promoter_id = pg_temp.id('p') and level = 'direct' and pct = pr.direct_pct
      and pct = 20 and base_mxn = 200 and amount_mxn = round(200 * pr.direct_pct / 100, 2) and amount_mxn = 40)
   from public.commission_ledger l, public.promoters pr
   where l.order_id = :'o1' and l.kind = 'accrual' and pr.user_id = pg_temp.id('p')),
  'C2. El invitado directo debía dar el porcentaje directo del promotor, 20 por ciento de la base');
select pg_temp.expect(
  (select count(*) = 1 and bool_and(promoter_id = pg_temp.id('p') and level = 'second' and pct = pr.second_pct
      and pct = 10 and base_mxn = 200 and amount_mxn = 20)
   from public.commission_ledger l, public.promoters pr
   where l.order_id = :'o2' and l.kind = 'accrual' and pr.user_id = pg_temp.id('p')),
  'C2. El invitado de un alumno de la cadena debía dar el porcentaje de segundo nivel, 10 por ciento');
select pg_temp.expect(
  (select count(*) = 1 and bool_and(pct = 25 and amount_mxn = 50 and promoter_id = pg_temp.id('p2'))
   from public.commission_ledger where order_id = :'o8' and kind = 'accrual'),
  'C2. Las tasas propias de otro promotor debían respetarse, sin porcentajes en el código');
select pg_temp.expect(
  (select bool_and(available_at = o.paid_at + interval '8 days')
   from public.commission_ledger l join public.orders o on o.id = l.order_id
   where l.order_id in (:'o1', :'o2', :'o5', :'o6') and l.kind = 'accrual'),
  'C2. La comisión debía quedar disponible 8 días después del pago');
-- Una orden con comisión de monto cero (promotor con tasa 0) no deja renglón ni marca
select pg_temp.expect(
  (select count(*) = 0 from public.commission_ledger where order_id = :'o10')
  and (select count(*) = 0 from public.commission_skips where order_id = :'o10')
  and (select status = 'paid' from public.orders where id = :'o10'),
  'C2. Una orden de monto cero no debía dejar renglón ni marca, y el cobro debía seguir pagado');
-- El pago guarda el cobro de Stripe en el renglón, para reversar si la orden ya no existe
select pg_temp.expect(
  (select payment_intent = 'pi_e2_b1' from public.commission_ledger where order_id = :'o1' and kind = 'accrual'),
  'C2. El renglón debía guardar el cobro de la orden');
-- Un promotor se da de baja entre el pago y el corte. Lo que ya ganó se conserva y se paga en el corte
begin;
select pg_temp.as_user('adm');
select public.admin_revoke_promoter(pg_temp.id('p4'), 'baja entre el pago y el corte');
commit;
select pg_temp.expect(
  (select count(*) = 1 and bool_and(amount_mxn = 40) from public.commission_ledger
   where order_id = :'o11' and kind = 'accrual' and promoter_id = pg_temp.id('p4')),
  'C2. La comisión del promotor dado de baja debía seguir en el libro');
-- Una disputa abierta de la orden de b12 la deja fuera del corte mientras siga abierta
select public.record_course_dispute(:'o12', 'dp_e2_1', 'opened', 'pi_e2_b12',
  jsonb_build_object('status', 'needs_response', 'reason', 'fraudulent')) ->> 'status' as dsp \gset
select pg_temp.expect(:'dsp' = 'opened' and (select status = 'disputed' from public.orders where id = :'o12'),
  'C2. La orden debía quedar en disputa');
-- Mis comisiones con una orden en disputa. El renglón no la delata (sigue disponible, sin razón ni hora) y solo el
-- resumen la cuenta como por llegar, igual que commission_balance_rows
begin;
select pg_temp.as_user('p');
select public.my_commissions(500, 0)::text as mc_disp \gset
commit;
select pg_temp.expect(
  (select count(*) filter (where e ->> 'status' = 'available')
     = (select count(*) from public.commission_ledger l where l.promoter_id = pg_temp.id('p') and l.kind = 'accrual'
          and l.available_at <= now() and not exists (select 1 from public.commission_ledger r where r.reverses_id = l.id))
   from jsonb_array_elements(:'mc_disp'::jsonb -> 'rows') e)
  and not exists (
    select 1 from jsonb_array_elements(:'mc_disp'::jsonb -> 'rows') e, jsonb_object_keys(e) k
    where k not in ('kind', 'amount_mxn', 'level', 'pct', 'status', 'created_on', 'available_on'))
  and not exists (
    select 1 from jsonb_array_elements(:'mc_disp'::jsonb -> 'rows') e
    where e ->> 'created_on' !~ '^\d{4}-\d{2}-\d{2}$'
       or (e ->> 'available_on' is not null and e ->> 'available_on' !~ '^\d{4}-\d{2}-\d{2}$'))
  and (select b.pending_mxn = (:'mc_disp'::jsonb -> 'summary' ->> 'pending_mxn')::numeric
         and b.available_mxn + b.reversed_mxn = (:'mc_disp'::jsonb -> 'summary' ->> 'available_mxn')::numeric
         and b.balance_mxn = (:'mc_disp'::jsonb -> 'summary' ->> 'balance_mxn')::numeric
       from public.commission_balance_rows(now()) b where b.promoter_id = pg_temp.id('p')),
  'C2. Mis comisiones no debía delatar la disputa en el renglón, ni traer hora, y su resumen debía coincidir con el del admin');
-- El porcentaje queda congelado aunque después cambie la tasa del promotor
begin;
select pg_temp.as_user('adm');
select public.admin_set_promoter(pg_temp.id('p'), 22, 11, 'cambio de prueba');
commit;
begin;
select pg_temp.as_user('adm');
select public.admin_set_promoter(pg_temp.id('p'), 20, 10, 'regreso de prueba');
commit;
select pg_temp.expect(
  (select pct = 20 and amount_mxn = 40 from public.commission_ledger where order_id = :'o1' and kind = 'accrual'),
  'C2. El porcentaje del renglón debía quedar congelado');

-- ===================================================================== C3. Sin comisión
select pg_temp.expect(
  (select count(*) = 0 from public.commission_ledger where order_id = :'o3')
  and (select count(*) = 0 from public.commission_skips where order_id = :'o3'),
  'C3. Quien llegó solo no debía dar comisión ni marca');
select pg_temp.expect(
  (select count(*) = 0 from public.commission_ledger where order_id = :'o4')
  and (select count(*) = 1 and bool_and(reason = 'inactive' and promoter_id = pg_temp.id('q'))
       from public.commission_skips where order_id = :'o4'),
  'C3. Un promotor sin vigencia no gana comisión nueva y debía quedar la marca');
select pg_temp.expect(
  (select count(*) = 0 from public.admin_alerts where user_id = pg_temp.id('b4') and kind = 'commission_skipped'),
  'C3. Un promotor sin vigencia no es sospecha y no debía dejar aviso');
select pg_temp.expect(
  (select count(*) = 0 from public.commission_ledger where order_id = :'om')
  and (select count(*) = 1 and bool_and(reason = 'same_email' and promoter_id = pg_temp.id('p'))
       from public.commission_skips where order_id = :'om')
  and (select count(*) = 1 from public.admin_alerts
       where user_id = pg_temp.id('bm') and kind = 'commission_skipped' and detail ->> 'reason' = 'same_email'
         and detail ->> 'order_id' = :'om'),
  'C3. El correo del promotor con otro aspecto debía negar la comisión, con marca y aviso al admin');
select pg_temp.expect(public.commission_email_key('  Mi.Nombre+x@GMAIL.com ') = 'minombre@gmail.com'
  and public.commission_email_key('A.b+c@dominio.mx') = 'a.b@dominio.mx',
  'C3. La clave del correo debía quitar la etiqueta y los puntos solo en Gmail');
-- Comprarse a sí mismo (reason self) no se puede armar. user_attribution no deja que alguien sea su propia raíz
select pg_temp.expect(
  (select count(*) = 0 from public.commission_ledger where promoter_id = pg_temp.id('q')),
  'C3. El promotor sin vigencia no debía tener renglones');

-- ===================================================================== C4. Aviso de pago repetido
select public.settle_course_order(:'o5', null, 'pi_e2_b5', 20000, 'mxn', 'evt_e2_b5',
  jsonb_build_object('id', 'evt_e2_b5')) ->> 'status' as dup \gset
select pg_temp.expect(:'dup' = 'duplicate', 'C4. El mismo aviso debía contestar duplicate');
select public.settle_course_order(:'o5', null, 'pi_e2_b5', 20000, 'mxn', 'evt_e2_b5_otro',
  jsonb_build_object('id', 'evt_e2_b5_otro')) ->> 'status' as again \gset
select pg_temp.expect(:'again' = 'already_paid', 'C4. Otro aviso de una orden pagada debía contestar already_paid');
select public.commission_accrue_for_order(:'o5');
select public.commission_accrue_for_order(:'o5');
select pg_temp.expect(
  (select count(*) = 1 from public.commission_ledger where order_id = :'o5' and kind = 'accrual')
  and (select count(*) = 0 from public.commission_skips where order_id = :'o5'),
  'C4. Repetir el aviso de pago no debía duplicar la comisión');
select public.commission_accrue_for_order(:'om');
select pg_temp.expect((select count(*) = 1 from public.admin_alerts where user_id = pg_temp.id('bm') and kind = 'commission_skipped'),
  'C4. Repetir el aviso no debía repetir el aviso al admin');

-- ===================================================================== C5. Devolución dentro de 7 días
select public.reverse_course_order(:'o6', 'refund', 'evt_e2_rev6', jsonb_build_object('id', 'evt_e2_rev6'),
  'pi_e2_b6') ->> 'status' as rev6 \gset
select pg_temp.expect(:'rev6' = 'refunded', 'C5. La orden devuelta debía quedar refunded');
select pg_temp.expect(
  (select count(*) = 1 from public.commission_ledger where order_id = :'o6' and kind = 'reversal'
     and amount_mxn = -40 and reason = 'refund'
     and reverses_id = (select id from public.commission_ledger where order_id = :'o6' and kind = 'accrual'))
  and pg_temp.sum_of(:'o6', 'accrual') + pg_temp.sum_of(:'o6', 'reversal') = 0,
  'C5. La devolución debía agregar la reversa de su comisión, referida al renglón original');
-- Otro aviso de reembolso de la misma orden no agrega otra
select public.reverse_course_order(:'o6', 'refund', 'evt_e2_rev6b', jsonb_build_object('id', 'evt_e2_rev6b'),
  'pi_e2_b6');
select pg_temp.expect((select count(*) = 1 from public.commission_ledger where order_id = :'o6' and kind = 'reversal'),
  'C5. Repetir la reversa no debía duplicarla');
-- Reembolsar una orden sin comisión no falla ni escribe nada
select public.reverse_course_order(:'o3', 'refund', 'evt_e2_rev3', jsonb_build_object('id', 'evt_e2_rev3'),
  'pi_e2_b3') ->> 'status' as rev3 \gset
select pg_temp.expect(:'rev3' = 'refunded' and (select count(*) = 0 from public.commission_ledger where order_id = :'o3'),
  'C5. Reembolsar una orden sin comisión no debía fallar ni escribir en el libro');
select public.reverse_course_order(:'om', 'chargeback', 'evt_e2_revm', jsonb_build_object('id', 'evt_e2_revm'),
  'pi_e2_bm');
select pg_temp.expect((select count(*) = 0 from public.commission_ledger where order_id = :'om'),
  'C5. Un contracargo de una orden con comisión negada no debía escribir en el libro');
-- El acceso de la orden devuelta quedó quitado y lo que ya hacía B2 sigue igual
select pg_temp.expect(
  (select count(*) = 1 and bool_and(revoked_at is not null) from public.access_grants where order_id = :'o6')
  and (select status = 'refunded' from public.orders where id = :'o6')
  and (select count(*) = 1 from public.course_order_reversals where order_id = :'o6'),
  'C5. La devolución debía seguir quitando el acceso y dejando su registro de B2');

-- ===================================================================== C6. El libro solo se agrega
select pg_temp.expect(pg_temp.state('update public.commission_ledger set amount_mxn = 1') = '42501',
  'C6. Se editó el libro de comisiones');
select pg_temp.expect(pg_temp.state('delete from public.commission_ledger') = '42501',
  'C6. Se borró el libro de comisiones');
select pg_temp.expect(pg_temp.state('truncate public.commission_ledger') = '42501',
  'C6. Se vació el libro de comisiones');
select pg_temp.expect(pg_temp.state('update public.commission_skips set reason = ''self''') = '42501'
  and pg_temp.state('delete from public.commission_skips') = '42501'
  and pg_temp.state('truncate public.commission_skips') = '42501',
  'C6. Se cambió la marca de comisiones omitidas');
select pg_temp.expect(
  pg_temp.state(format($q$insert into public.commission_ledger (kind, promoter_id, order_id, level, pct, base_mxn,
    amount_mxn, available_at) values ('accrual', %L, %L, 'direct', 20, 200, 40, now())$q$, pg_temp.id('p'), :'o1')) = '23505',
  'C6. Una segunda comisión de la misma orden y promotor debía chocar con el índice único');
select pg_temp.expect(
  pg_temp.state(format($q$insert into public.commission_ledger (kind, promoter_id, order_id, amount_mxn, reverses_id,
    reason) values ('reversal', %L, %L, -40, (select id from public.commission_ledger
    where order_id = %L and kind = 'accrual'), 'refund')$q$, pg_temp.id('p'), :'o6', :'o6')) = '23505',
  'C6. Una segunda reversa del mismo renglón debía chocar con el índice único');
select pg_temp.expect(
  pg_temp.state(format($q$insert into public.commission_ledger (kind, promoter_id, amount_mxn, cut_id, reference)
    values ('payout', %L, 5, gen_random_uuid(), 'x')$q$, pg_temp.id('p'))) in ('23514', '23503'),
  'C6. Un pago positivo o sin corte debía rechazarse');
-- Por la API tampoco
begin;
select pg_temp.as_user('adm');
select pg_temp.expect(pg_temp.state('select * from public.commission_ledger') = '42501'
  and pg_temp.state('update public.commission_ledger set amount_mxn = 1') = '42501'
  and pg_temp.state('select * from public.commission_cuts') = '42501'
  and pg_temp.state('select * from public.commission_skips') = '42501',
  'C6. La API no debía tocar las tablas de comisiones, ni el admin');
rollback;
begin;
set local role service_role;
select pg_temp.expect(pg_temp.state('select * from public.commission_ledger') = '42501'
  and pg_temp.state('insert into public.commission_skips (order_id, promoter_id, reason) values (gen_random_uuid(), gen_random_uuid(), ''self'')') = '42501',
  'C6. La llave de servicio no debía tocar el libro');
rollback;

-- ===================================================================== C7. Roles
create or replace function pg_temp.panel_calls() returns text[] language sql as $$
  select array[
    $q$select * from public.admin_list_commission_balances()$q$,
    $q$select * from public.admin_list_commission_ledger(null, 10, 0)$q$,
    $q$select * from public.admin_list_commission_skips(10, 0)$q$,
    $q$select * from public.admin_list_commission_cuts()$q$,
    format($q$select * from public.admin_commission_cut_lines(%L)$q$, gen_random_uuid()),
    format($q$select public.admin_commission_cut_draft(%L)$q$, pg_temp.mon(2)),
    format($q$select public.admin_close_commission_cut(%L)$q$, gen_random_uuid()),
    format($q$select public.admin_record_commission_payout(%L, %L, 'x')$q$, gen_random_uuid(), pg_temp.id('p')),
    format($q$select public.admin_abandon_commission_cut(%L, 'una nota')$q$, gen_random_uuid()),
    format($q$select public.admin_retry_commission(%L)$q$, gen_random_uuid())
  ]
$$;
do $$
declare
  k text;
  c text;
  r text;
begin
  foreach k in array array['stu', 'in1', 'p'] loop
    perform pg_temp.as_user(k);
    foreach c in array pg_temp.panel_calls() loop
      r := pg_temp.state(c);
      if r <> '42501' then
        raise exception 'FALLA C7. % debía recibir 42501 en % y recibió %', k, c, r;
      end if;
    end loop;
    reset role;
  end loop;
  perform pg_temp.as_no_session();
  foreach c in array pg_temp.panel_calls() loop
    r := pg_temp.state(c);
    if r <> '28000' then
      raise exception 'FALLA C7. Sin usuario debía recibir 28000 en % y recibió %', c, r;
    end if;
  end loop;
  reset role;
  perform pg_temp.as_anon();
  foreach c in array pg_temp.panel_calls() loop
    r := pg_temp.state(c);
    if r <> '42501' then
      raise exception 'FALLA C7. Un anónimo debía recibir 42501 en % y recibió %', c, r;
    end if;
  end loop;
  reset role;
end $$;
-- Con la bandera del segundo factor, el admin sin él (aal1) no es admin
begin;
select pg_temp.require_mfa('true'::jsonb);
do $$
declare
  c text;
  r text;
begin
  perform pg_temp.as_user('adm', 'aal1');
  foreach c in array pg_temp.panel_calls() loop
    r := pg_temp.state(c);
    if r <> '42501' then
      raise exception 'FALLA C7. El admin sin segundo factor debía recibir 42501 en % y recibió %', c, r;
    end if;
  end loop;
  reset role;
  perform pg_temp.as_user('adm', 'aal2');
  if pg_temp.state($q$select * from public.admin_list_commission_balances()$q$) <> 'ok' then
    raise exception 'FALLA C7. El admin con segundo factor no pudo ver los saldos';
  end if;
  reset role;
end $$;
rollback;

-- ===================================================================== C8. El corte suma solo lo disponible
-- Saldos antes del corte. E2 Promotor tiene 100 disponibles (la orden reembolsada no cuenta) y el otro 50
begin;
select pg_temp.as_user('adm');
do $$
declare
  b record;
begin
  select * into b from public.admin_list_commission_balances() where promoter_id = pg_temp.id('p');
  -- Los 40 de la orden en disputa abierta no están disponibles, quedan por llegar
  if not (b.active and b.direct_pct = 20 and b.second_pct = 10 and b.available_mxn = 100 and b.pending_mxn = 40
          and b.paid_mxn = 0 and b.balance_mxn = 100) then
    raise exception 'FALLA C8. Saldos del promotor %', b;
  end if;
  select * into b from public.admin_list_commission_balances() where promoter_id = pg_temp.id('p2');
  if not (b.available_mxn = 50 and b.balance_mxn = 50) then
    raise exception 'FALLA C8. Saldos del segundo promotor %', b;
  end if;
  select * into b from public.admin_list_commission_balances() where promoter_id = pg_temp.id('p4');
  if b.active or b.available_mxn <> 40 then
    raise exception 'FALLA C8. El promotor dado de baja conserva lo que ganó %', b;
  end if;
  select * into b from public.admin_list_commission_balances() where promoter_id = pg_temp.id('q');
  if b.active or b.balance_mxn <> 0 then
    raise exception 'FALLA C8. El promotor sin vigencia debía salir inactivo y en cero %', b;
  end if;
end $$;
commit;

-- El mes todavía abierto y los meses mal escritos se rechazan
select pg_temp.expect(
  pg_temp.state(format($q$select public.admin_commission_cut_draft(%L)$q$, pg_temp.mon(0))) in ('42501', '28000')
  , 'C8. Sin sesión de admin el borrador debía rechazarse');
begin;
select pg_temp.as_user('adm');
select pg_temp.expect(
  pg_temp.state(format($q$select public.admin_commission_cut_draft(%L)$q$, pg_temp.mon(0))) = '22023'
  and pg_temp.state(format($q$select public.admin_commission_cut_draft(%L)$q$, pg_temp.mon(2) + 3)) = '22023'
  and pg_temp.state($q$select public.admin_commission_cut_draft(null)$q$) = '22023',
  'C8. El mes en curso o que no es primero de mes debía dar 22023');
select set_config('e2.cut1', public.admin_commission_cut_draft(pg_temp.mon(2)) ->> 'cut_id', false);
commit;
select pg_temp.expect(
  (select status = 'draft' and month = pg_temp.mon(2) and cutoff_at = pg_temp.c1() from public.commission_cuts
   where id = current_setting('e2.cut1')::uuid),
  'C8. El borrador debía cerrar el mes en el primer instante del mes siguiente');
begin;
select pg_temp.as_user('adm');
do $$
declare
  l record;
  n integer;
begin
  -- Solo lo disponible al cierre. El de las 40 por llegar y la devolución dentro del plazo quedan fuera
  select * into l from public.admin_commission_cut_lines(current_setting('e2.cut1')::uuid)
    where promoter_id = pg_temp.id('p');
  if not (l.accrued_mxn = 60 and l.reversed_mxn = 0 and l.previous_paid_mxn = 0 and l.balance_mxn = 60
          and l.payable_mxn = 60 and l.paid_mxn = 0) then
    raise exception 'FALLA C8. Renglón del promotor en el primer corte %', l;
  end if;
  select * into l from public.admin_commission_cut_lines(current_setting('e2.cut1')::uuid)
    where promoter_id = pg_temp.id('p2');
  if not (l.accrued_mxn = 50 and l.payable_mxn = 50) then
    raise exception 'FALLA C8. Renglón del segundo promotor en el primer corte %', l;
  end if;
  -- El promotor dado de baja entre el pago y el corte cobra lo suyo. El de tasa cero no sale
  select * into l from public.admin_commission_cut_lines(current_setting('e2.cut1')::uuid)
    where promoter_id = pg_temp.id('p4');
  if not (l.accrued_mxn = 40 and l.payable_mxn = 40 and l.email = 'e2-promotor-cuatro@x.mx') then
    raise exception 'FALLA C8. Renglón del promotor dado de baja %', l;
  end if;
  select count(*) into n from public.admin_commission_cut_lines(current_setting('e2.cut1')::uuid)
    where promoter_id in (pg_temp.id('q'), pg_temp.id('p3'));
  if n <> 0 then raise exception 'FALLA C8. El promotor sin movimiento no debía salir en el corte'; end if;
end $$;
commit;
-- Volver a armar un borrador lo recalcula, no lo duplica
begin;
select pg_temp.as_user('adm');
select public.admin_commission_cut_draft(pg_temp.mon(2)) ->> 'cut_id' as again \gset
select pg_temp.expect(:'again' = current_setting('e2.cut1'), 'C8. El mismo mes debía dar el mismo corte');
commit;
select pg_temp.expect(
  (select count(*) = 1 from public.commission_cuts where month = pg_temp.mon(2))
  and (select count(*) = 2 from public.commission_cut_lines where cut_id = current_setting('e2.cut1')::uuid
       and promoter_id in (pg_temp.id('p'), pg_temp.id('p2'))),
  'C8. Rearmar el borrador no debía duplicar nada');

-- Un mes anterior al de un corte que ya existe no se arma
begin;
select pg_temp.as_user('adm');
select pg_temp.expect(pg_temp.state(format($q$select public.admin_commission_cut_draft(%L)$q$, pg_temp.mon(3))) = '22023',
  'C8. No debía armarse el corte de un mes anterior al de uno que ya existe');
-- Antes de cerrar no se registra ningún pago
select pg_temp.expect(
  pg_temp.state(format($q$select public.admin_record_commission_payout(%L, %L, 'SPEI-0')$q$,
    current_setting('e2.cut1')::uuid, pg_temp.id('p'))) = '22023',
  'C8. Un corte en borrador no debía aceptar pagos');
commit;

-- Una comisión de una orden que B2 ya revirtió y que no tiene su reversa impide cerrar. Se arma con una orden a la que
-- solo se le anota la reversa de B2, como habría quedado una devolución cuya reversa de comisión falló
select pg_temp.pay('bx', pg_temp.c1() - interval '30 days') as ox \gset
insert into public.course_order_reversals (order_id, reason) values (:'ox', 'refund');
select set_config('e2.ox', :'ox', false);
begin;
select pg_temp.as_user('adm');
select public.admin_commission_cut_draft(pg_temp.mon(2));
do $$
begin
  perform public.admin_close_commission_cut(current_setting('e2.cut1')::uuid);
  raise exception 'FALLA C8. Se cerró un corte con una comisión revertida sin su reversa';
exception when sqlstate '22023' then
  if sqlerrm not like '%sin su reversa%' or sqlerrm not like '%' || current_setting('e2.ox') || '%' then
    raise exception 'FALLA C8. El rechazo debía decir cuál orden, dijo %', sqlerrm;
  end if;
end $$;
commit;
-- El reintento del admin escribe la reversa que faltaba, y repetirlo no agrega nada
begin;
select pg_temp.as_user('adm');
select public.admin_retry_commission(:'ox') ->> 'rows_added' as r1 \gset
select public.admin_retry_commission(:'ox') ->> 'rows_added' as r2 \gset
select public.admin_commission_cut_draft(pg_temp.mon(2));
commit;
select pg_temp.expect(:'r1' = '1' and :'r2' = '0'
  and (select count(*) = 1 and bool_and(reason = 'refund' and amount_mxn = -40) from public.commission_ledger
       where order_id = :'ox' and kind = 'reversal'),
  'C8. El reintento debía escribir la reversa una sola vez');

-- Cerrar. Desde ahí es inmutable
begin;
select pg_temp.as_user('adm');
select public.admin_close_commission_cut(current_setting('e2.cut1')::uuid) ->> 'status' as st \gset
commit;
select pg_temp.expect(:'st' = 'closed', 'C8. El corte debía quedar cerrado');
select pg_temp.expect(
  (select status = 'closed' and closed_by = pg_temp.id('adm') and closed_at is not null from public.commission_cuts
   where id = current_setting('e2.cut1')::uuid),
  'C8. El corte cerrado debía guardar quién y cuándo');
select pg_temp.expect(
  pg_temp.state(format($q$update public.commission_cut_lines set payable_mxn = 0, balance_mxn = 0, accrued_mxn = 0,
    reversed_mxn = 0, previous_paid_mxn = 0 where cut_id = %L$q$, current_setting('e2.cut1'))) = '42501'
  and pg_temp.state(format($q$delete from public.commission_cut_lines where cut_id = %L$q$, current_setting('e2.cut1'))) = '42501'
  and pg_temp.state(format($q$insert into public.commission_cut_lines values (%L, %L, 1, 0, 0, 1, 1)$q$,
    current_setting('e2.cut1'), pg_temp.id('q'))) = '42501'
  and pg_temp.state(format($q$update public.commission_cuts set status = 'draft', closed_at = null, closed_by = null where id = %L$q$,
    current_setting('e2.cut1'))) = '42501'
  and pg_temp.state(format($q$update public.commission_cuts set closed_at = now() where id = %L$q$, current_setting('e2.cut1'))) = '42501'
  and pg_temp.state(format($q$delete from public.commission_cuts where id = %L$q$, current_setting('e2.cut1'))) = '42501'
  and pg_temp.state('truncate public.commission_cut_lines') = '42501'
  and pg_temp.state('truncate public.commission_cuts') in ('42501', '0A000'),
  'C8. Un corte cerrado debía ser inmutable');
begin;
select pg_temp.as_user('adm');
select pg_temp.expect(
  pg_temp.state(format($q$select public.admin_close_commission_cut(%L)$q$, current_setting('e2.cut1'))) = '22023',
  'C8. Cerrar dos veces el mismo corte debía dar 22023');
select pg_temp.expect(
  public.admin_commission_cut_draft(pg_temp.mon(2)) ->> 'status' = 'closed'
  and public.admin_commission_cut_draft(pg_temp.mon(2)) ->> 'refreshed' = 'false',
  'C8. Pedir el borrador de un mes ya cerrado debía devolver el corte tal cual');
-- Antes de pagar todo, el corte siguiente no se arma
select pg_temp.expect(pg_temp.state(format($q$select public.admin_commission_cut_draft(%L)$q$, pg_temp.mon(1))) = '22023',
  'C8. El corte siguiente no debía armarse con el anterior sin pagar');
commit;

-- Pagar. Una sola vez por corte y promotor, con referencia
begin;
select pg_temp.as_user('adm');
select pg_temp.expect(
  pg_temp.state(format($q$select public.admin_record_commission_payout(%L, %L, '   ')$q$,
    current_setting('e2.cut1'), pg_temp.id('p'))) = '22023'
  and pg_temp.state(format($q$select public.admin_record_commission_payout(%L, %L, 'SPEI-X')$q$,
    current_setting('e2.cut1'), pg_temp.id('q'))) = '22023'
  and pg_temp.state(format($q$select public.admin_record_commission_payout(%L, %L, 'SPEI-X')$q$,
    gen_random_uuid(), pg_temp.id('p'))) = '22023',
  'C8. El pago sin referencia, de quien no tiene saldo o de un corte que no existe debía dar 22023');
select public.admin_record_commission_payout(current_setting('e2.cut1')::uuid, pg_temp.id('p'), 'SPEI-1') as pay1 \gset
commit;
select pg_temp.expect(
  (select count(*) = 1 and bool_and(kind = 'payout' and amount_mxn = -60 and reference = 'SPEI-1'
      and cut_id = current_setting('e2.cut1')::uuid and promoter_id = pg_temp.id('p') and order_id is null)
   from public.commission_ledger where id = :'pay1')
  and (select status = 'closed' from public.commission_cuts where id = current_setting('e2.cut1')::uuid),
  'C8. El pago debía quedar como renglón negativo del libro y el corte seguir cerrado con un pago pendiente');
begin;
select pg_temp.as_user('adm');
select pg_temp.expect(
  pg_temp.state(format($q$select public.admin_record_commission_payout(%L, %L, 'SPEI-1-OTRA-VEZ')$q$,
    current_setting('e2.cut1'), pg_temp.id('p'))) = '22023',
  'C8. El pago doble debía rechazarse');
select public.admin_record_commission_payout(current_setting('e2.cut1')::uuid, pg_temp.id('p2'), 'SPEI-2');
commit;
-- El promotor dado de baja no tiene cuenta para la transferencia. El corte queda cerrado con ese pago pendiente
select pg_temp.expect(
  (select count(*) = 2 from public.commission_ledger where kind = 'payout' and cut_id = current_setting('e2.cut1')::uuid)
  and (select status = 'closed' and paid_at is null from public.commission_cuts where id = current_setting('e2.cut1')::uuid),
  'C8. Con un pago pendiente el corte debía seguir cerrado');
-- Se da por terminado, con nota
begin;
select pg_temp.as_user('adm');
select pg_temp.expect(
  pg_temp.state(format($q$select public.admin_abandon_commission_cut(%L, '  ')$q$, current_setting('e2.cut1'))) = '22023'
  and pg_temp.state(format($q$select public.admin_abandon_commission_cut(%L, 'sin cuenta')$q$, gen_random_uuid())) = '22023',
  'C8. Dar por terminado sin nota o un corte que no existe debía dar 22023');
select (public.admin_abandon_commission_cut(current_setting('e2.cut1')::uuid, 'El promotor no dio cuenta') ->> 'unpaid_mxn')::numeric as un \gset
select pg_temp.expect(
  pg_temp.state(format($q$select public.admin_abandon_commission_cut(%L, 'otra vez')$q$, current_setting('e2.cut1'))) = '22023'
  and pg_temp.state(format($q$select public.admin_record_commission_payout(%L, %L, 'SPEI-TARDE')$q$,
    current_setting('e2.cut1'), pg_temp.id('p4'))) = '22023',
  'C8. Un corte dado por terminado no se vuelve a terminar ni acepta pagos');
commit;
select pg_temp.expect(:un = 40
  and (select status = 'abandoned' and abandoned_by = pg_temp.id('adm') and abandoned_at is not null
         and abandon_note = 'El promotor no dio cuenta' and paid_at is null
       from public.commission_cuts where id = current_setting('e2.cut1')::uuid)
  and (select count(*) = 1 from public.admin_course_actions where action = 'commission_cut_abandoned'
       and target_id = current_setting('e2.cut1') and actor_id = pg_temp.id('adm')
       and detail ->> 'note' = 'El promotor no dio cuenta')
  and (select count(*) = 2 from public.commission_ledger where kind = 'payout' and cut_id = current_setting('e2.cut1')::uuid),
  'C8. Dar por terminado debía dejar el estado, la nota y la bitácora, sin tocar el libro');
select pg_temp.expect(
  pg_temp.state(format($q$update public.commission_cuts set status = 'paid', paid_at = now() where id = %L$q$,
    current_setting('e2.cut1'))) = '42501'
  and pg_temp.state(format($q$update public.commission_cuts set status = 'closed' where id = %L$q$,
    current_setting('e2.cut1'))) = '42501',
  'C8. Un corte dado por terminado debía ser inmutable');
select pg_temp.expect(
  (select count(*) = 3 from public.admin_course_actions
   where action in ('commission_cut_drafted', 'commission_cut_closed', 'commission_payout_recorded')
     and target_id = current_setting('e2.cut1') and actor_id = pg_temp.id('adm') and action <> 'commission_cut_drafted')
  and (select count(*) >= 2 from public.admin_course_actions where action = 'commission_cut_drafted'
       and target_id = current_setting('e2.cut1')),
  'C8. Cada cambio de estado del corte debía quedar en la bitácora con su autor');

-- ===================================================================== C9. Contracargo después del corte
select public.reverse_course_order(:'o8', 'chargeback', 'evt_e2_cb8', jsonb_build_object('id', 'evt_e2_cb8'),
  'pi_e2_b8') ->> 'status' as cb8 \gset
select pg_temp.expect(:'cb8' = 'disputed', 'C9. La orden con contracargo debía quedar disputed');
select pg_temp.expect(
  (select count(*) = 1 from public.commission_ledger where order_id = :'o8' and kind = 'reversal'
     and amount_mxn = -50 and reason = 'chargeback')
  and pg_temp.sum_of(:'o8', 'accrual') = 50,
  'C9. El contracargo después del corte debía agregar una reversa sin tocar nada de lo pagado');
-- El corte siguiente arrastra el saldo negativo y no lo paga
begin;
select pg_temp.as_user('adm');
select set_config('e2.cut2', public.admin_commission_cut_draft(pg_temp.mon(1)) ->> 'cut_id', false);
commit;
begin;
select pg_temp.as_user('adm');
do $$
declare
  l record;
begin
  select * into l from public.admin_commission_cut_lines(current_setting('e2.cut2')::uuid)
    where promoter_id = pg_temp.id('p2');
  -- 50 ganados, 50 revertidos, 50 pagados antes. Debe -50 y no se paga
  if not (l.accrued_mxn = 50 and l.reversed_mxn = -50 and l.previous_paid_mxn = -50 and l.balance_mxn = -50
          and l.payable_mxn = 0) then
    raise exception 'FALLA C9. Renglón del saldo negativo %', l;
  end if;
  -- Ahora entran las 40 de la orden que llegó después del primer cierre y las 60 de antes ya están pagadas
  select * into l from public.admin_commission_cut_lines(current_setting('e2.cut2')::uuid)
    where promoter_id = pg_temp.id('p');
  -- 60 del corte anterior, las 40 de b12 siguen fuera (disputa abierta), las 40 de la orden de bx se anularon
  if not (l.accrued_mxn = 140 and l.reversed_mxn = -40 and l.previous_paid_mxn = -60 and l.balance_mxn = 40
          and l.payable_mxn = 40) then
    raise exception 'FALLA C9. Renglón del promotor en el segundo corte %', l;
  end if;
  -- Lo que quedó sin pagar en el corte terminado pasa solo a este
  select * into l from public.admin_commission_cut_lines(current_setting('e2.cut2')::uuid)
    where promoter_id = pg_temp.id('p4');
  if not (l.accrued_mxn = 40 and l.previous_paid_mxn = 0 and l.balance_mxn = 40 and l.payable_mxn = 40) then
    raise exception 'FALLA C9. Lo no pagado del corte terminado debía pasar al siguiente %', l;
  end if;
end $$;
commit;
-- Un contracargo que llega después del borrador impide cerrarlo con cifras viejas
select public.reverse_course_order(:'o2', 'chargeback', 'evt_e2_cb2', jsonb_build_object('id', 'evt_e2_cb2'),
  'pi_e2_b2') ->> 'status' as cb2 \gset
begin;
select pg_temp.as_user('adm');
select pg_temp.expect(
  pg_temp.state(format($q$select public.admin_close_commission_cut(%L)$q$, current_setting('e2.cut2'))) = '22023',
  'C9. Un borrador que ya no coincide con el libro no debía cerrarse');
select public.admin_commission_cut_draft(pg_temp.mon(1));
commit;
begin;
select pg_temp.as_user('adm');
do $$
declare
  l record;
begin
  select * into l from public.admin_commission_cut_lines(current_setting('e2.cut2')::uuid)
    where promoter_id = pg_temp.id('p');
  if not (l.accrued_mxn = 140 and l.reversed_mxn = -60 and l.balance_mxn = 20 and l.payable_mxn = 20) then
    raise exception 'FALLA C9. El borrador rearmado debía traer la reversa de segundo nivel %', l;
  end if;
end $$;
select public.admin_close_commission_cut(current_setting('e2.cut2')::uuid) ->> 'status' as st2 \gset
select pg_temp.expect(:'st2' = 'closed', 'C9. El borrador rearmado debía cerrar');
-- El negativo no se paga y lo de otro promotor ni lo de otro corte tampoco
select pg_temp.expect(
  pg_temp.state(format($q$select public.admin_record_commission_payout(%L, %L, 'SPEI-N')$q$,
    current_setting('e2.cut2'), pg_temp.id('p2'))) = '22023',
  'C9. Un saldo negativo no se paga, se arrastra');
select public.admin_record_commission_payout(current_setting('e2.cut2')::uuid, pg_temp.id('p'), 'SPEI-3');
select public.admin_record_commission_payout(current_setting('e2.cut2')::uuid, pg_temp.id('p4'), 'SPEI-4');
commit;
select pg_temp.expect(
  (select status = 'paid' from public.commission_cuts where id = current_setting('e2.cut2')::uuid)
  and (select count(*) = 1 from public.commission_ledger where kind = 'payout' and cut_id = current_setting('e2.cut2')::uuid
       and amount_mxn = -20),
  'C9. El segundo corte debía quedar pagado con el pago de lo positivo');
-- Arrastre. Una orden nueva del mismo promotor se suma al saldo negativo en el corte que sigue
select pg_temp.pay('b9', now()) as o9 \gset
select pg_temp.expect(
  (select balance_mxn = 0 and available_mxn = 100 and reversed_mxn = -50 and paid_mxn = -50
   from public.commission_balance_rows(now() + interval '30 days') where promoter_id = pg_temp.id('p2')),
  'C9. El saldo negativo debía arrastrarse y descontarse de lo que se gane después');
begin;
select pg_temp.as_user('adm');
select pg_temp.expect(
  (select balance_mxn = -50 and available_mxn = 0 and pending_mxn = 50 and paid_mxn = -50
   from public.admin_list_commission_balances() where promoter_id = pg_temp.id('p2')),
  'C9. Hoy el saldo del promotor sigue en -50, la orden nueva todavía no está disponible');
select pg_temp.expect(
  (select count(*) = 4 and bool_and(total >= 4) from public.admin_list_commission_ledger(pg_temp.id('p2'), 50, 0)),
  'C9. El libro del promotor debía traer su comisión, su reversa, su pago y la orden nueva');
select pg_temp.expect(
  (select count(*) >= 2 from public.admin_list_commission_skips(50, 0) where reason in ('inactive', 'same_email')),
  'C9. Las comisiones omitidas debían poder consultarse con su razón');
select pg_temp.expect(
  (select count(*) = 2 and count(*) filter (where status = 'abandoned') = 1 and count(*) filter (where status = 'paid') = 1
   from public.admin_list_commission_cuts() where month in (pg_temp.mon(2), pg_temp.mon(1))),
  'C9. La lista de cortes debía traer el terminado y el pagado');
commit;

-- ===================================================================== C11. Fallas, reintento y reversa por cobro
-- Disputa ganada. La orden regresa a pagada, la comisión sigue viva una sola vez y entra al saldo
select balance_mxn as b0 from public.commission_balance_rows(now()) where promoter_id = pg_temp.id('p') \gset
select public.record_course_dispute(:'o12', 'dp_e2_1', 'won', 'pi_e2_b12', jsonb_build_object('status', 'won')) ->> 'restored' as rs \gset
select pg_temp.expect(:'rs' = 'true' and (select status = 'paid' from public.orders where id = :'o12')
  and (select count(*) = 1 from public.commission_ledger where order_id = :'o12' and kind = 'accrual')
  and (select count(*) = 0 from public.commission_ledger where order_id = :'o12' and kind = 'reversal')
  and (select balance_mxn = :b0 + 40 from public.commission_balance_rows(now()) where promoter_id = pg_temp.id('p')),
  'C11. La disputa ganada debía dejar la comisión viva, una sola vez, y sumarla al saldo');
select public.commission_accrue_for_order(:'o12');
select pg_temp.expect((select count(*) = 1 from public.commission_ledger where order_id = :'o12'),
  'C11. Repetir el alta tras la disputa no debía duplicar la comisión');

-- Zona horaria. El corte cierra a medianoche de la Ciudad de México, no a la de UTC
select pg_temp.expect(
  (select bool_and(extract(hour from cutoff_at at time zone 'UTC') <> 0) from public.commission_cuts
   where month in (pg_temp.mon(2), pg_temp.mon(1))),
  'C11. El corte debía cerrar en la medianoche de la zona de comisiones');
-- Borde de la disponibilidad. Disponible justo a la hora del corte entra, un segundo después no
select (now() - interval '20 days')::text as tt \gset
select pg_temp.pay('bz1', :'tt'::timestamptz - interval '8 days') as obz1 \gset
select pg_temp.pay('bz2', :'tt'::timestamptz - interval '8 days' + interval '1 second') as obz2 \gset
select pg_temp.expect(
  (select a.available_mxn - z.available_mxn = 50 from public.commission_balance_rows(:'tt'::timestamptz) a,
     public.commission_balance_rows(:'tt'::timestamptz - interval '1 second') z
   where a.promoter_id = pg_temp.id('p2') and z.promoter_id = pg_temp.id('p2'))
  and (select b.available_mxn - a.available_mxn = 50 from public.commission_balance_rows(:'tt'::timestamptz + interval '1 second') b,
     public.commission_balance_rows(:'tt'::timestamptz) a
   where a.promoter_id = pg_temp.id('p2') and b.promoter_id = pg_temp.id('p2')),
  'C11. La comisión disponible a la hora exacta debía entrar, y la de un segundo después no');

create or replace function public.e2_fail() returns trigger language plpgsql as $$
begin
  raise exception 'falla de prueba E2' using errcode = 'XX999';
end $$;

-- Falla del enganche de pago. El cobro y el acceso siguen, queda un aviso sin cuenta con la orden en el detalle
create trigger e2_fail_accrual before insert on public.commission_ledger
  for each row when (new.kind = 'accrual') execute function public.e2_fail();
select pg_temp.pay('br', now() - interval '10 days') as obr \gset
select pg_temp.pay('bb', now() - interval '10 days') as obb \gset
drop trigger e2_fail_accrual on public.commission_ledger;
select pg_temp.expect(
  (select count(*) = 0 from public.commission_ledger where order_id in (:'obr', :'obb'))
  and (select count(*) = 1 from public.orders where id = :'obr' and status = 'paid')
  and (select count(*) = 1 from public.access_grants where order_id = :'obr' and revoked_at is null)
  and (select count(*) = 1 and bool_and(user_id is null and detail ->> 'step' = 'accrual') from public.admin_alerts
       where kind = 'commission_failed' and detail ->> 'order_id' = :'obr')
  and (select count(*) = 1 from public.admin_alerts where kind = 'commission_failed' and detail ->> 'order_id' = :'obb'),
  'C11. Una falla de la comisión en el pago no debía tumbar el cobro, y el aviso debía ir sin cuenta y con la orden');
-- El reintento del admin la acumula, una sola vez, con la disponibilidad contada desde el pago
begin;
select pg_temp.as_user('adm');
select public.admin_retry_commission(:'obr') ->> 'rows_added' as q1 \gset
select public.admin_retry_commission(:'obr') ->> 'rows_added' as q2 \gset
commit;
select pg_temp.expect(:'q1' = '1' and :'q2' = '0'
  and (select count(*) = 1 and bool_and(amount_mxn = 40 and available_at = o.paid_at + interval '8 days')
       from public.commission_ledger l join public.orders o on o.id = l.order_id
       where l.order_id = :'obr' and l.kind = 'accrual')
  and (select count(*) = 2 from public.admin_course_actions where action = 'commission_retried'
       and target_id = :'obr' and actor_id = pg_temp.id('adm')),
  'C11. El reintento debía acumular una sola vez y dejar bitácora');
begin;
select pg_temp.as_user('adm');
select pg_temp.expect(pg_temp.state(format($q$select public.admin_retry_commission(%L)$q$, gen_random_uuid())) = '22023',
  'C11. Reintentar una orden que no existe debía dar 22023');
rollback;

-- Falla del enganche de reversa. El error sube y la devolución entera se deshace, para que Stripe reintente
select pg_temp.pay('bf', now()) as obf \gset
create trigger e2_fail_reversal before insert on public.commission_ledger
  for each row when (new.kind = 'reversal') execute function public.e2_fail();
select pg_temp.state(format($q$select public.reverse_course_order(%L, 'refund', 'evt_e2_bf_rev', '{"id":"evt_e2_bf_rev"}'::jsonb, 'pi_e2_bf')$q$,
  :'obf')) as fst \gset
drop trigger e2_fail_reversal on public.commission_ledger;
select pg_temp.expect(:'fst' = 'XX999'
  and (select status = 'paid' from public.orders where id = :'obf')
  and (select count(*) = 0 from public.course_order_reversals where order_id = :'obf')
  and (select count(*) = 1 from public.access_grants where order_id = :'obf' and revoked_at is null)
  and (select count(*) = 0 from public.commission_ledger where order_id = :'obf' and kind = 'reversal'),
  format('C11. Si la reversa de la comisión falla, el error debía subir y deshacer la devolución. estado=%s status=%s reversals=%s grants=%s ledger=%s accrual=%s',
    :'fst', (select status from public.orders where id = :'obf'),
    (select count(*) from public.course_order_reversals where order_id = :'obf'),
    (select count(*) from public.access_grants where order_id = :'obf' and revoked_at is null),
    (select count(*) from public.commission_ledger where order_id = :'obf' and kind = 'reversal'),
    (select count(*) from public.commission_ledger where order_id = :'obf' and kind = 'accrual')));
select public.reverse_course_order(:'obf', 'refund', 'evt_e2_bf_rev', '{"id":"evt_e2_bf_rev"}'::jsonb, 'pi_e2_bf') ->> 'status' as again_bf \gset
select pg_temp.expect(:'again_bf' = 'refunded'
  and (select count(*) = 1 from public.commission_ledger where order_id = :'obf' and kind = 'reversal')
  and pg_temp.sum_of(:'obf', 'accrual') + pg_temp.sum_of(:'obf', 'reversal') = 0,
  'C11. El reintento del aviso, sin la falla, debía completar la devolución y su reversa');

-- Contracargo después de borrar la cuenta del comprador. La orden ya no existe y la reversa va por el cobro
select pg_temp.pay('bd', now()) as obd \gset
select pg_temp.expect(
  (select count(*) = 1 and bool_and(payment_intent = 'pi_e2_bd' and amount_mxn = 40) from public.commission_ledger
   where order_id = :'obd' and kind = 'accrual'),
  'C11. La comisión debía guardar el cobro');
delete from auth.users where id = pg_temp.id('bd');
select pg_temp.expect(
  (select count(*) = 0 from public.orders where id = :'obd')
  and (select count(*) = 1 from public.commission_ledger where order_id = :'obd' and kind = 'accrual')
  and pg_temp.state(format($q$select public.reverse_course_order(%L, 'chargeback', 'evt_e2_bd_cb', '{"id":"evt_e2_bd_cb"}'::jsonb, 'pi_e2_bd')$q$,
    :'obd')) = '22023',
  'C11. Borrada la cuenta, la orden no existe y su comisión sigue en el libro');
begin;
select pg_temp.as_user('adm');
select pg_temp.expect(pg_temp.state($q$select public.commission_reverse_by_intent('pi_e2_bd', 'chargeback')$q$) = '42501',
  'C11. Solo el servidor reversa por cobro, no el admin');
rollback;
begin;
set local role service_role;
select pg_temp.expect(
  pg_temp.state($q$select public.commission_reverse_by_intent('', 'chargeback')$q$) = '22023'
  and pg_temp.state($q$select public.commission_reverse_by_intent('pi_e2_bd', 'otra')$q$) = '22023'
  and public.commission_reverse_by_intent('pi_e2_nunca', 'chargeback') = 0,
  'C11. La reversa por cobro debía validar sus datos y no hacer nada sin comisión');
select public.commission_reverse_by_intent('pi_e2_bd', 'chargeback') as n1 \gset
select public.commission_reverse_by_intent('pi_e2_bd', 'chargeback') as n2 \gset
commit;
select pg_temp.expect(:n1 = 1 and :n2 = 0
  and (select count(*) = 1 and bool_and(amount_mxn = -40 and reason = 'chargeback' and payment_intent = 'pi_e2_bd')
       from public.commission_ledger where order_id = :'obd' and kind = 'reversal')
  and pg_temp.sum_of(:'obd', 'accrual') + pg_temp.sum_of(:'obd', 'reversal') = 0,
  'C11. La reversa por cobro debía anular la comisión de la orden borrada una sola vez');
drop function public.e2_fail();

-- ===================================================================== C12. Contracargo con la orden ya borrada, más a fondo
-- C11 dejó la orden de bd borrada y su comisión reversada por el cobro. Aquí se revisa lo que ve el admin, que la reversa
-- apunta a su comisión, y que un aviso repetido o de otra razón, o por el cobro de una orden ya devuelta, no reversa dos veces
begin;
select pg_temp.as_user('adm');
select count(*) as led_n, coalesce(sum(amount_mxn), 0) as led_sum
  from public.admin_list_commission_ledger(pg_temp.id('p'), 100, 0) where order_id = :'obd' \gset
commit;
select pg_temp.expect(:led_n = 2 and :led_sum = 0,
  'C12. El admin debía ver la comisión y su reversa de la orden borrada, y sumar cero');
select pg_temp.expect(
  (select r.reverses_id = a.id and r.order_id = a.order_id and r.promoter_id = a.promoter_id and r.amount_mxn = -a.amount_mxn
     and r.payment_intent = a.payment_intent and r.reason = 'chargeback'
   from public.commission_ledger r join public.commission_ledger a on a.id = r.reverses_id
   where r.order_id = :'obd' and r.kind = 'reversal'),
  'C12. La reversa de la orden borrada debía apuntar a su comisión, con el mismo promotor, monto y cobro');
begin;
set local role service_role;
select public.commission_reverse_by_intent('pi_e2_bd', 'refund') as again_refund \gset
select public.commission_reverse_by_intent('pi_e2_bf', 'refund') as already_refunded \gset
commit;
select pg_temp.expect(:again_refund = 0 and :already_refunded = 0
  and (select count(*) = 1 and bool_and(reason = 'chargeback') from public.commission_ledger
       where order_id = :'obd' and kind = 'reversal')
  and (select count(*) = 1 from public.commission_ledger where order_id = :'obf' and kind = 'reversal'),
  'C12. Otro aviso por el mismo cobro, o por el de una orden ya devuelta, no debía reversar dos veces');

-- ===================================================================== C10. Repetir la migración
select count(*) as n_ledger from public.commission_ledger \gset
select count(*) as n_cuts from public.commission_cuts \gset
\ir ../migrations/20261223000001_commissions.sql
select pg_temp.expect(
  (select count(*) = :n_ledger + 1 from public.commission_ledger)
  and (select count(*) = :n_cuts from public.commission_cuts)
  and (select value ->> 'availableAfterDays' = '8' from public.platform_settings where key = 'commissions'),
  'C10. Repetir la migración solo debía rellenar la comisión que faltaba, sin tocar los cortes ni el ajuste');
-- El relleno de la orden que quedó sin comisión. Porcentaje de hoy y disponibilidad desde la fecha del pago
select pg_temp.expect(
  (select count(*) = 1 and bool_and(pct = 20 and amount_mxn = 40 and available_at = o.paid_at + interval '8 days')
   from public.commission_ledger l join public.orders o on o.id = l.order_id
   where l.order_id = :'obb' and l.kind = 'accrual'),
  'C10. El relleno debía dar la comisión con el porcentaje de hoy y la disponibilidad desde el pago');
\ir ../migrations/20261223000001_commissions.sql
-- El endurecimiento de permisos (20261229000001) redefine admin_record_commission_payout, y 20270111000003 las lecturas de
-- los cortes, así que se vuelven a correr
\ir ../migrations/20261229000001_permissions_hardening.sql
\ir ../migrations/20270111000003_commission_balance_payout.sql
-- Repetir la de comisiones deja los enganches sin créditos. La de créditos los regresa a como están en el proyecto real
\ir ../migrations/20270115000001_referral_credits.sql
-- La de créditos trae la versión anterior de open_course_checkout. La de compras abandonadas la deja como en el proyecto real
\ir ../migrations/20270118000001_stale_checkouts.sql
-- Y esta la deja sin cierres por reloj y con blocking
\ir ../migrations/20270201000001_replace_pending_checkout.sql
-- Y la del cupón con créditos, porque redefine funciones de las tres
\ir ../migrations/20270204000001_coupon_with_credits.sql
\ir ../migrations/20270204000002_credits_wait_for_refunds.sql
-- La de eliminar cursos va al final. Redefine open_course_checkout con la revisión de los cursos eliminados
\ir ../migrations/20270208000001_course_deletion.sql
select pg_temp.expect((select count(*) = :n_ledger + 1 from public.commission_ledger),
  'C10. Una segunda repetición no debía agregar nada más');
select pg_temp.expect(pg_temp.state('update public.commission_ledger set amount_mxn = 1') = '42501',
  'C10. Después de repetir la migración el libro debía seguir cerrado a cambios');
