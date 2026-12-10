-- Pruebas de my_commissions, la vista del promotor de sus propias comisiones (migración 20261226000001_my_commissions.sql).
-- Corre sobre la misma base que las demás, con usuarios propios (prefijo e3) y dentro de una sola transacción que se
-- deshace al final, porque el libro de comisiones no deja borrar lo que se le escribe. Los montos son datos de prueba.
-- Los renglones del libro se escriben como dueño de la base, sin órdenes ni catálogo, porque el libro no tiene llaves
-- foráneas a las órdenes. Prueba
--   M1  permisos. Solo una sesión iniciada la ejecuta, no un anónimo ni el servidor
--   M2  quien no es promotor recibe solo promoter en falso
--   M3  el promotor ve solo lo suyo, con el resumen que sale de las mismas cuentas del admin
--   M4  lo que NO viaja. Ni orden, ni cuenta, ni correo, ni referencia de la transferencia
--   M5  estados de cada renglón, páginas y topes
--   M6  un promotor dado de baja sigue viendo lo que ganó, y sin sesión no se ve nada
\set ON_ERROR_STOP on

create or replace function pg_temp.id(k text) returns uuid language plpgsql immutable as $$
declare
  v text := '{
    "adm": "e3000000-0000-0000-0000-000000000001", "pa": "e3000000-0000-0000-0000-000000000002",
    "pb": "e3000000-0000-0000-0000-000000000003", "pq": "e3000000-0000-0000-0000-000000000004",
    "st": "e3000000-0000-0000-0000-000000000005",
    "o1": "e3100000-0000-0000-0000-000000000001", "o2": "e3100000-0000-0000-0000-000000000002",
    "o3": "e3100000-0000-0000-0000-000000000003", "o4": "e3100000-0000-0000-0000-000000000004",
    "o5": "e3100000-0000-0000-0000-000000000005",
    "CUT": "e3200000-0000-0000-0000-000000000001"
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

create or replace function pg_temp.as_service() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  execute 'set local role service_role';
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

begin;

-- ===================================================================== Preparación, como dueño de la base
insert into auth.users (id, email, raw_user_meta_data) values
  (pg_temp.id('adm'), 'e3-admin@x.mx', '{"alias":"E3 Admin"}'),
  (pg_temp.id('pa'), 'e3-promotor-a@x.mx', '{"alias":"E3 Promotor A"}'),
  (pg_temp.id('pb'), 'e3-promotor-b@x.mx', '{"alias":"E3 Promotor B"}'),
  (pg_temp.id('pq'), 'e3-promotor-baja@x.mx', '{"alias":"E3 Promotor Baja"}'),
  (pg_temp.id('st'), 'e3-alumno@x.mx', '{"alias":"E3 Alumno"}');
update public.user_roles set role = 'admin' where user_id = pg_temp.id('adm');

select pg_temp.as_user('adm');
select public.admin_set_promoter(pg_temp.id('pa'), 20, 10, 'prueba E3');
select public.admin_set_promoter(pg_temp.id('pb'), 20, 10, 'prueba E3');
select public.admin_set_promoter(pg_temp.id('pq'), 20, 10, 'prueba E3');
select public.admin_revoke_promoter(pg_temp.id('pq'), 'baja de prueba');
reset role;

-- Un corte cerrado de un mes lejano, solo para colgarle un pago
insert into public.commission_cuts (id, month, cutoff_at, status, closed_at)
  values (pg_temp.id('CUT'), '2020-01-01', '2020-02-01 06:00:00+00', 'closed', now());

-- Promotor A, en este orden. Una comisión ya disponible, una por llegar, una que se devolvió con su reversa y un pago
insert into public.commission_ledger (kind, promoter_id, order_id, level, pct, base_mxn, amount_mxn, available_at, payment_intent)
  values ('accrual', pg_temp.id('pa'), pg_temp.id('o1'), 'direct', 20, 200, 40, now() - interval '1 day', 'pi_e3_o1');
insert into public.commission_ledger (kind, promoter_id, order_id, level, pct, base_mxn, amount_mxn, available_at, payment_intent)
  values ('accrual', pg_temp.id('pa'), pg_temp.id('o2'), 'second', 10, 200, 20, now() + interval '5 days', 'pi_e3_o2');
insert into public.commission_ledger (kind, promoter_id, order_id, level, pct, base_mxn, amount_mxn, available_at, payment_intent)
  values ('accrual', pg_temp.id('pa'), pg_temp.id('o3'), 'direct', 20, 200, 40, now() - interval '10 days', 'pi_e3_o3');
insert into public.commission_ledger (kind, promoter_id, order_id, level, pct, base_mxn, amount_mxn, reverses_id, reason, payment_intent)
  select 'reversal', l.promoter_id, l.order_id, l.level, l.pct, l.base_mxn, -l.amount_mxn, l.id, 'refund', l.payment_intent
  from public.commission_ledger l where l.order_id = pg_temp.id('o3') and l.kind = 'accrual';
insert into public.commission_ledger (kind, promoter_id, amount_mxn, cut_id, reference)
  values ('payout', pg_temp.id('pa'), -10, pg_temp.id('CUT'), 'ref-secreta-e3');
-- Promotor B, con una sola comisión que A no debe ver. Promotor dado de baja, con la suya
insert into public.commission_ledger (kind, promoter_id, order_id, level, pct, base_mxn, amount_mxn, available_at, payment_intent)
  values ('accrual', pg_temp.id('pb'), pg_temp.id('o4'), 'direct', 20, 500, 100, now() - interval '2 days', 'pi_e3_o4');
insert into public.commission_ledger (kind, promoter_id, order_id, level, pct, base_mxn, amount_mxn, available_at, payment_intent)
  values ('accrual', pg_temp.id('pq'), pg_temp.id('o5'), 'direct', 20, 100, 20, now() - interval '2 days', 'pi_e3_o5');

-- ===================================================================== M1. Permisos
select pg_temp.expect(
  has_function_privilege('authenticated', 'public.my_commissions(integer, integer)', 'execute')
  and not has_function_privilege('anon', 'public.my_commissions(integer, integer)', 'execute')
  and not has_function_privilege('service_role', 'public.my_commissions(integer, integer)', 'execute'),
  'M1. my_commissions solo debe ejecutarla una sesión iniciada');
select pg_temp.expect(
  (select count(*) = 1 and bool_and(p.prosecdef) and bool_and(exists (select 1 from unnest(p.proconfig) c where c like 'search_path=%'))
     and bool_and(p.proacl is not null and not exists (select 1 from aclexplode(p.proacl) a where a.grantee = 0))
   from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'my_commissions'),
  'M1. my_commissions debe ser security definer, con search_path fijo y sin permiso para public');
select pg_temp.as_anon();
select pg_temp.expect(pg_temp.state($q$select public.my_commissions()$q$) = '42501',
  'M1. Un anónimo pudo llamar a my_commissions');
reset role;
select pg_temp.as_service();
select pg_temp.expect(pg_temp.state($q$select public.my_commissions()$q$) = '42501',
  'M1. El servidor pudo llamar a my_commissions');
reset role;
select pg_temp.as_no_session();
select pg_temp.expect(pg_temp.state($q$select public.my_commissions()$q$) = '28000',
  'M6. Sin usuario debía recibir 28000');
reset role;

-- ===================================================================== M2. Quien no es promotor
select pg_temp.as_user('st');
select public.my_commissions()::text as mc_st \gset
reset role;
select pg_temp.expect(
  :'mc_st'::jsonb = '{"promoter": false}'::jsonb,
  'M2. Quien no es promotor debía recibir solo promoter en falso');

-- ===================================================================== M3. El promotor ve solo lo suyo
select pg_temp.as_user('pa');
select public.my_commissions()::text as mc_pa \gset
reset role;
select pg_temp.expect(
  (:'mc_pa'::jsonb ->> 'promoter')::boolean and (:'mc_pa'::jsonb ->> 'active')::boolean
  and (:'mc_pa'::jsonb ->> 'total')::int = 5
  and jsonb_array_length(:'mc_pa'::jsonb -> 'rows') = 5,
  'M3. A debía ver sus cinco renglones y estar vigente');
-- Disponible 80 menos la reversa de 40, por llegar 20, pagado 10 y saldo 30, igual que las cuentas del admin
select pg_temp.expect(
  (:'mc_pa'::jsonb -> 'summary' ->> 'available_mxn')::numeric = 40
  and (:'mc_pa'::jsonb -> 'summary' ->> 'pending_mxn')::numeric = 20
  and (:'mc_pa'::jsonb -> 'summary' ->> 'paid_mxn')::numeric = 10
  and (:'mc_pa'::jsonb -> 'summary' ->> 'balance_mxn')::numeric = 30,
  'M3. El resumen de A no coincidió con lo disponible, lo que llega, lo pagado y el saldo');
select pg_temp.expect(
  (select b.available_mxn + b.reversed_mxn = (:'mc_pa'::jsonb -> 'summary' ->> 'available_mxn')::numeric
     and b.pending_mxn = (:'mc_pa'::jsonb -> 'summary' ->> 'pending_mxn')::numeric
     and -b.paid_mxn = (:'mc_pa'::jsonb -> 'summary' ->> 'paid_mxn')::numeric
     and b.balance_mxn = (:'mc_pa'::jsonb -> 'summary' ->> 'balance_mxn')::numeric
   from public.commission_balance_rows(now()) b where b.promoter_id = pg_temp.id('pa')),
  'M3. El resumen debía salir de las mismas cuentas que ve el admin');
-- B ve la suya y nada de A
select pg_temp.as_user('pb');
select public.my_commissions()::text as mc_pb \gset
reset role;
select pg_temp.expect(
  (:'mc_pb'::jsonb ->> 'total')::int = 1 and jsonb_array_length(:'mc_pb'::jsonb -> 'rows') = 1
  and (:'mc_pb'::jsonb -> 'rows' -> 0 ->> 'amount_mxn')::numeric = 100
  and (:'mc_pb'::jsonb -> 'summary' ->> 'balance_mxn')::numeric = 100,
  'M3. B debía ver solo su comisión de cien');
select pg_temp.expect(
  not exists (select 1 from jsonb_array_elements(:'mc_pa'::jsonb -> 'rows') e where (e ->> 'amount_mxn')::numeric = 100),
  'M3. A vio la comisión de B');

-- ===================================================================== M4. Lo que no viaja
select pg_temp.expect(
  not exists (
    select 1 from jsonb_array_elements(:'mc_pa'::jsonb -> 'rows') e, jsonb_object_keys(e) k
    where k not in ('kind', 'amount_mxn', 'level', 'pct', 'status', 'created_on', 'available_on')
  )
  and not exists (select 1 from jsonb_object_keys(:'mc_pa'::jsonb) k where k not in ('promoter', 'active', 'summary', 'total', 'rows'))
  and not exists (select 1 from jsonb_object_keys(:'mc_pa'::jsonb -> 'summary') k
    where k not in ('available_mxn', 'pending_mxn', 'paid_mxn', 'balance_mxn')),
  'M4. La respuesta traía un dato que no es de las columnas permitidas');
select pg_temp.expect(
  :'mc_pa' not like '%e3100000%' and :'mc_pa' not like '%e3000000%' and :'mc_pa' not like '%pi_e3%'
  and :'mc_pa' not like '%ref-secreta%' and :'mc_pa' not like '%@x.mx%' and :'mc_pa' not like '%E3 %'
  and :'mc_pa' not like '%order%' and :'mc_pa' not like '%email%' and :'mc_pa' not like '%alias%',
  'M4. La respuesta traía el id de una orden o de una cuenta, un cobro, un correo, un alias o la referencia de un pago');

-- ===================================================================== M5. Estados, páginas y topes
select pg_temp.expect(
  (select array_agg(((e ->> 'status') || ':' || (e ->> 'kind')) order by ((e ->> 'status') || ':' || (e ->> 'kind')))
     = array['available:accrual', 'paid:payout', 'pending:accrual', 'reversed:accrual', 'reversed:reversal']
   from jsonb_array_elements(:'mc_pa'::jsonb -> 'rows') e),
  'M5. Los renglones de A debían traer cada uno su estado');
select pg_temp.expect(
  (select array_agg((e ->> 'amount_mxn')::numeric order by (e ->> 'amount_mxn')::numeric)
     = array[-40, -10, 20, 40, 40]::numeric[]
   from jsonb_array_elements(:'mc_pa'::jsonb -> 'rows') e)
  and (select count(*) = 1 and bool_and((e ->> 'pct')::numeric = 10 and e ->> 'available_on' is not null)
       from jsonb_array_elements(:'mc_pa'::jsonb -> 'rows') e where e ->> 'level' = 'second'),
  'M5. Los montos con signo, el nivel y el porcentaje debían venir en su renglón');
-- Solo el día, sin hora ni razón de la reversa, y el mismo día para lo que se escribió hoy
select pg_temp.expect(
  not exists (
    select 1 from jsonb_array_elements(:'mc_pa'::jsonb -> 'rows') e
    where e ->> 'created_on' !~ '^\d{4}-\d{2}-\d{2}$'
       or (e ->> 'available_on' is not null and e ->> 'available_on' !~ '^\d{4}-\d{2}-\d{2}$')
       or e ? 'reason' or e ? 'created_at' or e ? 'available_at')
  and (select bool_and(e ->> 'created_on' = to_char((now() at time zone (public.commission_settings() ->> 'timezone'))::date, 'YYYY-MM-DD'))
       from jsonb_array_elements(:'mc_pa'::jsonb -> 'rows') e),
  'M5. Las fechas debían ser solo el día en la zona de las comisiones, sin hora y sin razón');
select pg_temp.as_user('pa');
select public.my_commissions(2, 1)::text as mc_page \gset
select public.my_commissions(0, -5)::text as mc_low \gset
select public.my_commissions(100000, 0)::text as mc_high \gset
select public.my_commissions(null, null)::text as mc_null \gset
reset role;
select pg_temp.expect(
  jsonb_array_length(:'mc_page'::jsonb -> 'rows') = 2 and (:'mc_page'::jsonb ->> 'total')::int = 5
  and :'mc_page'::jsonb -> 'rows' -> 0 = :'mc_pa'::jsonb -> 'rows' -> 1
  and :'mc_page'::jsonb -> 'rows' -> 1 = :'mc_pa'::jsonb -> 'rows' -> 2,
  'M5. La página de dos desde el segundo debía traer el segundo y el tercero, con el total de cinco');
select pg_temp.expect(
  jsonb_array_length(:'mc_low'::jsonb -> 'rows') = 1 and :'mc_low'::jsonb -> 'rows' -> 0 = :'mc_pa'::jsonb -> 'rows' -> 0
  and jsonb_array_length(:'mc_high'::jsonb -> 'rows') = 5 and jsonb_array_length(:'mc_null'::jsonb -> 'rows') = 5,
  'M5. Un tamaño de página de cero debía subir a uno, y uno enorme o sin dato debía quedar dentro del tope');

-- ===================================================================== M6. Promotor dado de baja
select pg_temp.as_user('pq');
select public.my_commissions()::text as mc_pq \gset
reset role;
select pg_temp.expect(
  (:'mc_pq'::jsonb ->> 'promoter')::boolean and not (:'mc_pq'::jsonb ->> 'active')::boolean
  and (:'mc_pq'::jsonb ->> 'total')::int = 1
  and (:'mc_pq'::jsonb -> 'summary' ->> 'balance_mxn')::numeric = 20,
  'M6. Un promotor dado de baja debía seguir viendo lo que ganó, y sin estar vigente');

rollback;

\echo 'TODAS LAS PRUEBAS DE MIS COMISIONES PASARON'
