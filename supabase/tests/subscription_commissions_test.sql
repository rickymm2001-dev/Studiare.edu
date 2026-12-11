-- Pruebas de comisiones y créditos sobre suscripciones (migración 20270108000001_subscription_commissions.sql). Corre
-- sobre la misma base que las demás, con usuarios propios (prefijo 5c). Los montos y los ids de Stripe son datos de
-- prueba inventados, no precios reales. Todo el archivo corre en una transacción y se deshace al final
--   S0  permisos de tablas y funciones, el ajuste por omisión y que la bandera nace apagada
--   S1  bandera apagada. Una factura pagada no escribe nada. Al prenderla, la alta repetida rellena lo que faltó
--   S2  invitado directo de un promotor. 20 por ciento al promotor, sin créditos
--   S3  red de dos niveles. 20 por ciento al promotor (no su second_pct) y 10 por ciento en créditos a quien invitó
--   S4  red de tres niveles. 20 por ciento al promotor y créditos solo a quien invitó directo
--   S5  alumno sin promotor que invita. Solo créditos
--   S6  promotor dado de baja. Sin dinero, con su marca inactive, y sin créditos (quien invitó es ese promotor)
--   S7  el comprador es su propio origen. Un promotor que llegó solo no genera nada, y un promotor que llegó por otro
--       no se paga a sí mismo, cobra el de arriba
--   S8  correo repetido entre comprador y quien invita. Marca same_email en los dos libros
--   S9  renovación. Cada factura pagada da su comisión
--   S10 idempotencia. La misma factura y la misma reversa dos veces no duplican nada
--   S11 reembolso total por el camino de B3 (course_subscription_reverse_invoice) y contracargo perdido
--   S12 reembolso parcial acumulado, repetido, viejo y luego total
--   S13 solo la bandera del dinero, sin créditos
--   S14 los libros solo se agregan y la forma del renglón se cumple
--   S15 la comisión de suscripción entra a los saldos del corte de E2
-- Una consulta no ve lo que escribe una función volátil en la misma sentencia, así que se escribe y se lee aparte
\set ON_ERROR_STOP on

create or replace function pg_temp.id(k text) returns uuid language plpgsql immutable as $$
declare
  v text := '{
    "p": "5c000000-0000-0000-0000-000000000001", "r": "5c000000-0000-0000-0000-000000000002",
    "p2": "5c000000-0000-0000-0000-000000000003", "s1": "5c000000-0000-0000-0000-000000000004",
    "s2": "5c000000-0000-0000-0000-000000000005", "t": "5c000000-0000-0000-0000-000000000006",
    "a1": "5c000000-0000-0000-0000-000000000011", "b2": "5c000000-0000-0000-0000-000000000012",
    "b3": "5c000000-0000-0000-0000-000000000013", "c1": "5c000000-0000-0000-0000-000000000014",
    "d1": "5c000000-0000-0000-0000-000000000015", "e1": "5c000000-0000-0000-0000-000000000016",
    "f1": "5c000000-0000-0000-0000-000000000017"
  }';
begin
  if v::jsonb ->> k is null then raise exception 'Llave de prueba desconocida %', k; end if;
  return (v::jsonb ->> k)::uuid;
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

-- Anota una factura pagada como lo hace course_subscription_paid, con el acceso dado o sin él. Monto de prueba
create or replace function pg_temp.invoice(u text, n integer, cents bigint default 50000, granted boolean default true)
returns text language plpgsql as $$
declare
  v text := 'in_5c_' || u || '_' || n;
begin
  insert into public.course_subscription_invoices (invoice_id, stripe_subscription_id, amount_cents, currency,
    period_start, period_end, paid_at, price_id, grant_ends_at)
  values (v, 'sub_5c_' || u, cents, 'mxn', now() - interval '1 day', now() + interval '29 days',
    now() - interval '1 day', 'price_5c_prueba', case when granted then now() + interval '29 days' end)
  on conflict (invoice_id) do nothing;
  return v;
end $$;

-- Sumas por factura y beneficiario. Dinero sin los pagos de corte
create or replace function pg_temp.money(inv text, who text default null) returns numeric language sql as $$
  select coalesce(sum(l.amount_mxn), 0) from public.commission_ledger l
  where l.invoice_id = inv and l.kind <> 'payout' and (who is null or l.promoter_id = pg_temp.id(who))
$$;
create or replace function pg_temp.credit(inv text, who text default null) returns numeric language sql as $$
  select coalesce(sum(c.amount_mxn), 0) from public.credit_ledger c
  where c.invoice_id = inv and (who is null or c.user_id = pg_temp.id(who))
$$;
create or replace function pg_temp.nrows(inv text) returns bigint language sql as $$
  select (select count(*) from public.commission_ledger l where l.invoice_id = inv)
    + (select count(*) from public.credit_ledger c where c.invoice_id = inv)
    + (select count(*) from public.subscription_commission_skips k where k.invoice_id = inv)
$$;

create or replace function pg_temp.flags(p_money boolean, p_credits boolean) returns void language sql as $$
  insert into public.platform_settings (key, value)
    values ('feature_flags', jsonb_build_object('subscriptionCommissions', p_money, 'subscriptionCredits', p_credits))
  on conflict (key) do update set value = public.platform_settings.value
    || jsonb_build_object('subscriptionCommissions', p_money, 'subscriptionCredits', p_credits)
$$;

begin;

-- ===================================================================== Preparación, como dueño de la base
insert into auth.users (id, email, raw_user_meta_data) values
  (pg_temp.id('p'), '5c-promotor@x.mx', '{"alias":"5C Promotor"}'),
  (pg_temp.id('r'), '5c-promotor-baja@x.mx', '{"alias":"5C Promotor Baja"}'),
  (pg_temp.id('p2'), '5c-promotor-dos@x.mx', '{"alias":"5C Promotor Dos"}'),
  (pg_temp.id('s1'), '5c-s1@x.mx', '{"alias":"5C S1"}'),
  (pg_temp.id('s2'), '5c-s2@x.mx', '{"alias":"5C S2"}'),
  (pg_temp.id('t'), '5c-t@x.mx', '{"alias":"5C T"}'),
  (pg_temp.id('a1'), '5c-a1@x.mx', '{"alias":"5C A1"}'),
  (pg_temp.id('b2'), '5c-b2@x.mx', '{"alias":"5C B2"}'),
  (pg_temp.id('b3'), '5c-b3@x.mx', '{"alias":"5C B3"}'),
  (pg_temp.id('c1'), '5c-c1@x.mx', '{"alias":"5C C1"}'),
  (pg_temp.id('d1'), '5c-d1@x.mx', '{"alias":"5C D1"}'),
  (pg_temp.id('e1'), '5c-s1+otra@x.mx', '{"alias":"5C E1"}'),
  (pg_temp.id('f1'), '5c-f1@x.mx', '{"alias":"5C F1"}');

-- Promotores. p con 20 y 10 (el 10 de segundo nivel NO debe usarse en suscripciones), p2 promotor que llegó por p, r
-- dado de baja
insert into public.promoters (user_id, direct_pct, second_pct) values
  (pg_temp.id('p'), 20, 10),
  (pg_temp.id('p2'), 20, 10);
insert into public.promoters (user_id, direct_pct, second_pct, revoked_at) values
  (pg_temp.id('r'), 20, 10, now());

-- La red, como la deja claim_attribution. p, r y t llegaron solos. p -> a1, p -> s1 -> b2, p -> s1 -> s2 -> b3,
-- t -> c1 (sin promotor), r -> d1, p -> p2, s1 -> e1 (mismo buzón que s1), p -> f1
insert into public.user_attribution (user_id, source, reason) values
  (pg_temp.id('p'), 'alone', 'no_link'),
  (pg_temp.id('r'), 'alone', 'no_link'),
  (pg_temp.id('t'), 'alone', 'no_link');
insert into public.user_attribution (user_id, source, inviter_id, root_promoter_id) values
  (pg_temp.id('a1'), 'link', pg_temp.id('p'), pg_temp.id('p')),
  (pg_temp.id('s1'), 'link', pg_temp.id('p'), pg_temp.id('p')),
  (pg_temp.id('b2'), 'link', pg_temp.id('s1'), pg_temp.id('p')),
  (pg_temp.id('s2'), 'link', pg_temp.id('s1'), pg_temp.id('p')),
  (pg_temp.id('b3'), 'link', pg_temp.id('s2'), pg_temp.id('p')),
  (pg_temp.id('c1'), 'link', pg_temp.id('t'), null),
  (pg_temp.id('d1'), 'link', pg_temp.id('r'), pg_temp.id('r')),
  (pg_temp.id('p2'), 'link', pg_temp.id('p'), pg_temp.id('p')),
  (pg_temp.id('e1'), 'link', pg_temp.id('s1'), pg_temp.id('p')),
  (pg_temp.id('f1'), 'link', pg_temp.id('p'), pg_temp.id('p'));

-- Una suscripción de Pro por comprador
insert into public.course_subscriptions (user_id, product_id, plan, stripe_subscription_id, status)
  select pg_temp.id(u), (select pr.id from public.products pr where pr.kind = 'plan' and pr.plan = 'pro'), 'pro',
    'sub_5c_' || u, 'active'
  from unnest(array['a1', 'b2', 'b3', 'c1', 'd1', 'e1', 'f1', 'p', 'p2']) as u;

-- Las banderas empiezan sin las llaves nuevas, como en una base recién migrada
insert into public.platform_settings (key, value) values ('feature_flags', '{}'::jsonb)
  on conflict (key) do update
  set value = public.platform_settings.value - 'subscriptionCommissions' - 'subscriptionCredits';

-- ===================================================================== S0. Permisos y ajuste
select pg_temp.expect(
  not has_table_privilege('authenticated', 'public.credit_ledger', 'select,insert,update,delete,truncate')
  and not has_table_privilege('service_role', 'public.credit_ledger', 'select,insert,update,delete,truncate')
  and not has_table_privilege('anon', 'public.credit_ledger', 'select,insert,update,delete')
  and not has_table_privilege('authenticated', 'public.subscription_commission_skips', 'select,insert,update,delete')
  and not has_table_privilege('service_role', 'public.subscription_commission_skips', 'select,insert,update,delete')
  and not has_table_privilege('authenticated', 'public.commission_ledger', 'select,insert,update,delete'),
  'S0. Los libros no deben tener permisos para la API');
select pg_temp.expect(
  (select bool_and(relrowsecurity) from pg_class
    where oid in ('public.credit_ledger'::regclass, 'public.subscription_commission_skips'::regclass)),
  'S0. Las tablas nuevas deben tener seguridad por fila');
select pg_temp.expect(
  has_function_privilege('service_role', 'public.subscription_commission_accrue(text)', 'execute')
  and has_function_privilege('service_role', 'public.subscription_commission_reverse(text, text, bigint)', 'execute')
  and not has_function_privilege('authenticated', 'public.subscription_commission_accrue(text)', 'execute')
  and not has_function_privilege('anon', 'public.subscription_commission_accrue(text)', 'execute')
  and not has_function_privilege('authenticated', 'public.subscription_commission_reverse(text, text, bigint)', 'execute')
  and not has_function_privilege('anon', 'public.subscription_commission_reverse(text, text, bigint)', 'execute')
  and not has_function_privilege('service_role', 'public.subscription_commission_settings()', 'execute')
  and not has_function_privilege('authenticated', 'public.subscription_commission_flag(text)', 'execute')
  and not has_function_privilege('authenticated', 'public.subscription_invoice_commission_hook()', 'execute')
  and not has_function_privilege('anon', 'public.subscription_incident_commission_hook()', 'execute'),
  'S0. La alta y la reversa son solo del servidor y las ayudas de nadie');
select pg_temp.expect(
  (select s.value ->> 'creditPct' from public.platform_settings s where s.key = 'subscription_commissions') = '10'
  and (public.subscription_commission_settings() ->> 'maxTotalPct')::numeric = 30
  and not public.subscription_commission_flag('subscriptionCommissions')
  and not public.subscription_commission_flag('subscriptionCredits')
  and not public.subscription_commission_flag('otraCosa'),
  'S0. El ajuste debía nacer con 10 por ciento de crédito y las banderas apagadas');

-- ===================================================================== S1. Bandera apagada
select pg_temp.invoice('f1', 1);
select pg_temp.expect(pg_temp.nrows('in_5c_f1_1') = 0,
  'S1. Con la bandera apagada una factura pagada no debía escribir nada');
select pg_temp.expect(public.subscription_commission_accrue('in_5c_f1_1') ->> 'status' = 'off',
  'S1. Con la bandera apagada la alta debía contestar off');
select pg_temp.flags(true, true);
select pg_temp.expect(public.subscription_commission_accrue('in_5c_f1_1') ->> 'commission' = 'accrued',
  'S1. Al prender la bandera, repetir la alta debía rellenar la comisión');
select pg_temp.expect(pg_temp.money('in_5c_f1_1', 'p') = 100.00,
  'S1. El relleno debía dar 20 por ciento de la factura de prueba al promotor');

-- ===================================================================== S2. Directo de promotor
select pg_temp.invoice('a1', 1);
select pg_temp.expect(
  pg_temp.money('in_5c_a1_1', 'p') = 100.00
  and pg_temp.credit('in_5c_a1_1') = 0
  and (select l.level = 'direct' and l.pct = 20 and l.base_mxn = 500.00 and l.invoice_refunded_cents = 0
         and l.order_id is null and l.available_at > now()
       from public.commission_ledger l where l.invoice_id = 'in_5c_a1_1' and l.kind = 'accrual'),
  'S2. Directo debía dar 20 por ciento al promotor, nivel direct, sin créditos y disponible después');

-- ===================================================================== S3. Red de dos niveles
select pg_temp.invoice('b2', 1);
select pg_temp.expect(
  pg_temp.money('in_5c_b2_1', 'p') = 100.00
  and (select l.level = 'second' and l.pct = 20 from public.commission_ledger l
       where l.invoice_id = 'in_5c_b2_1' and l.kind = 'accrual')
  and pg_temp.credit('in_5c_b2_1', 's1') = 50.00
  and (select c.pct = 10 and c.expires_at > c.available_at and c.source = 'subscription_referral'
       from public.credit_ledger c where c.invoice_id = 'in_5c_b2_1' and c.kind = 'earn'),
  'S3. En la red el promotor debía cobrar su 20 (no su 10 de segundo nivel) y quien invitó 10 en créditos');

-- ===================================================================== S4. Red de tres niveles
select pg_temp.invoice('b3', 1);
select pg_temp.expect(
  pg_temp.money('in_5c_b3_1', 'p') = 100.00
  and pg_temp.credit('in_5c_b3_1', 's2') = 50.00
  and pg_temp.credit('in_5c_b3_1', 's1') = 0
  and pg_temp.credit('in_5c_b3_1') = 50.00,
  'S4. En tres niveles el promotor raíz cobra 20 y solo quien invitó directo recibe créditos');

-- ===================================================================== S5. Alumno sin promotor
select pg_temp.invoice('c1', 1);
select pg_temp.expect(
  (select count(*) from public.commission_ledger l where l.invoice_id = 'in_5c_c1_1') = 0
  and pg_temp.credit('in_5c_c1_1', 't') = 50.00,
  'S5. Sin promotor solo debía haber 10 por ciento en créditos para quien invitó');

-- ===================================================================== S6. Promotor dado de baja
select pg_temp.invoice('d1', 1);
select pg_temp.expect(
  pg_temp.money('in_5c_d1_1') = 0
  and pg_temp.credit('in_5c_d1_1') = 0
  and (select k.reason = 'inactive' and k.beneficiary_id = pg_temp.id('r') from public.subscription_commission_skips k
       where k.invoice_id = 'in_5c_d1_1' and k.book = 'commission'),
  'S6. Un promotor de baja no debía cobrar, con su marca inactive, ni recibir créditos');

-- ===================================================================== S7. Propio origen
select pg_temp.invoice('p', 1);
select pg_temp.expect(pg_temp.nrows('in_5c_p_1') = 0,
  'S7. Un promotor que llegó solo y compra no debía generar nada');
select pg_temp.invoice('p2', 1);
select pg_temp.expect(
  pg_temp.money('in_5c_p2_1', 'p') = 100.00
  and pg_temp.money('in_5c_p2_1', 'p2') = 0
  and pg_temp.credit('in_5c_p2_1') = 0,
  'S7. Un promotor que compra no se paga a sí mismo. Cobra el promotor de arriba y nadie recibe créditos');

-- ===================================================================== S8. Correo repetido
select pg_temp.invoice('e1', 1);
select pg_temp.expect(
  pg_temp.money('in_5c_e1_1') = 0 and pg_temp.credit('in_5c_e1_1') = 0
  and (select count(*) from public.subscription_commission_skips k
       where k.invoice_id = 'in_5c_e1_1' and k.reason = 'same_email') = 2
  and exists (select 1 from public.admin_alerts a where a.kind = 'subscription_commission_skipped'
              and a.user_id = pg_temp.id('e1')),
  'S8. El mismo buzón que quien invita debía dejar marca same_email en los dos libros y un aviso');

-- ===================================================================== S9. Renovación
select pg_temp.invoice('a1', 2);
select pg_temp.expect(
  pg_temp.money('in_5c_a1_2', 'p') = 100.00
  and (select count(*) from public.commission_ledger l
       where l.invoice_id in ('in_5c_a1_1', 'in_5c_a1_2') and l.kind = 'accrual') = 2,
  'S9. Cada renovación pagada debía dar su propia comisión');
-- Una factura que no dio acceso (Price ajeno, segunda suscripción, periodo vencido) no da nada
select pg_temp.invoice('a1', 3, 50000, false);
select pg_temp.expect(pg_temp.nrows('in_5c_a1_3') = 0,
  'S9. Una factura sin acceso no debía dar comisión');
-- Una factura de prueba gratis en cero no da nada
select pg_temp.invoice('a1', 4, 0);
select pg_temp.expect(pg_temp.nrows('in_5c_a1_4') = 0
  and public.subscription_commission_accrue('in_5c_a1_4') ->> 'status' = 'zero',
  'S9. Una factura en cero no debía dar comisión');

-- ===================================================================== S10. Idempotencia
select pg_temp.expect(
  public.subscription_commission_accrue('in_5c_b2_1') = '{"status": "done", "commission": "exists", "credit": "exists"}'::jsonb,
  'S10. Repetir la alta de la misma factura debía contestar exists en los dos libros');
select pg_temp.invoice('b2', 1);
select pg_temp.expect(pg_temp.nrows('in_5c_b2_1') = 2,
  'S10. La misma factura otra vez no debía duplicar renglones');
select pg_temp.expect(public.subscription_commission_accrue('in_5c_d1_1') ->> 'commission' = 'exists'
  and (select count(*) from public.subscription_commission_skips k where k.invoice_id = 'in_5c_d1_1') = 1,
  'S10. Repetir una factura con marca no debía duplicar la marca');
select pg_temp.expect(public.subscription_commission_accrue('in_5c_nada_1') ->> 'status' = 'not_found'
  and pg_temp.state($q$select public.subscription_commission_accrue('no_es_factura')$q$) = '22023'
  and pg_temp.state($q$select public.subscription_commission_reverse('in_5c_a1_1', 'otra', null)$q$) = '22023'
  and pg_temp.state($q$select public.subscription_commission_reverse('in_5c_a1_1', 'refund', -1)$q$) = '22023',
  'S10. Una factura desconocida o datos sin forma debían contestarse sin escribir');

-- ===================================================================== S11. Reembolso total y contracargo
select public.course_subscription_reverse_invoice('in_5c_b2_1', 'refund');
select pg_temp.expect(
  pg_temp.money('in_5c_b2_1') = 0 and pg_temp.credit('in_5c_b2_1') = 0
  and (select count(*) from public.commission_ledger l
       where l.invoice_id = 'in_5c_b2_1' and l.kind = 'reversal' and l.reason = 'refund') = 1
  and (select count(*) from public.credit_ledger c
       where c.invoice_id = 'in_5c_b2_1' and c.kind = 'reversal' and c.reason = 'refund') = 1,
  'S11. El reembolso total por el camino de B3 debía anular la comisión y el crédito con un renglón negativo');
select public.course_subscription_reverse_invoice('in_5c_b2_1', 'refund');
select pg_temp.expect(
  public.subscription_commission_reverse('in_5c_b2_1', 'refund', null) ->> 'status' = 'nothing'
  and (select count(*) from public.commission_ledger l where l.invoice_id = 'in_5c_b2_1') = 2
  and (select count(*) from public.credit_ledger c where c.invoice_id = 'in_5c_b2_1') = 2,
  'S11. Un reembolso repetido no debía reversar dos veces');
select pg_temp.expect(public.subscription_commission_accrue('in_5c_b2_1') ->> 'status' = 'reversed',
  'S11. Una factura ya devuelta no debía volver a dar comisión');
select public.course_subscription_reverse_invoice('in_5c_c1_1', 'dispute_opened');
select pg_temp.expect(pg_temp.credit('in_5c_c1_1', 't') = 50.00,
  'S11. Un contracargo abierto no debía tocar los créditos');
select public.course_subscription_reverse_invoice('in_5c_c1_1', 'chargeback');
select pg_temp.expect(pg_temp.credit('in_5c_c1_1', 't') = 0
  and exists (select 1 from public.credit_ledger c
              where c.invoice_id = 'in_5c_c1_1' and c.kind = 'reversal' and c.reason = 'chargeback'),
  'S11. Un contracargo perdido debía anular los créditos');

-- ===================================================================== S12. Reembolso parcial
-- 200 de 500 pesos de prueba devueltos. Queda una base de 300, 60 de comisión y 30 de crédito
select pg_temp.expect(public.subscription_commission_reverse('in_5c_b3_1', 'refund', 20000) ->> 'status' = 'reversed',
  'S12. El primer reembolso parcial debía escribir renglones');
select pg_temp.expect(
  pg_temp.money('in_5c_b3_1', 'p') = 60.00 and pg_temp.credit('in_5c_b3_1', 's2') = 30.00
  and (select l.base_mxn = 300.00 and l.invoice_refunded_cents = 20000
         and l.available_at = (select o.available_at from public.commission_ledger o
                               where o.invoice_id = 'in_5c_b3_1' and o.kind = 'accrual'
                                 and o.invoice_refunded_cents = 0)
       from public.commission_ledger l
       where l.invoice_id = 'in_5c_b3_1' and l.kind = 'accrual' and l.invoice_refunded_cents = 20000),
  'S12. Tras el parcial debía quedar la comisión y el crédito del resto, con la misma fecha de disponible');
select pg_temp.expect(public.subscription_commission_reverse('in_5c_b3_1', 'refund', 20000) ->> 'status' = 'nothing',
  'S12. El mismo parcial repetido no debía hacer nada');
select public.subscription_commission_reverse('in_5c_b3_1', 'refund', 30000);
select pg_temp.expect(pg_temp.money('in_5c_b3_1', 'p') = 40.00 and pg_temp.credit('in_5c_b3_1', 's2') = 20.00,
  'S12. Un segundo parcial acumulado debía dejar la comisión y el crédito del nuevo resto');
select pg_temp.expect(public.subscription_commission_reverse('in_5c_b3_1', 'refund', 10000) ->> 'status' = 'nothing'
  and pg_temp.money('in_5c_b3_1', 'p') = 40.00,
  'S12. Un aviso viejo con menos devuelto no debía hacer nada');
select public.subscription_commission_reverse('in_5c_b3_1', 'refund', 50000);
select pg_temp.expect(pg_temp.money('in_5c_b3_1') = 0 and pg_temp.credit('in_5c_b3_1') = 0
  and (select count(*) from public.commission_ledger l
       where l.invoice_id = 'in_5c_b3_1' and l.kind = 'accrual'
         and not exists (select 1 from public.commission_ledger r where r.reverses_id = l.id)) = 0,
  'S12. Al completar el reembolso no debía quedar ninguna ganancia viva');

-- ===================================================================== S13. Solo el dinero
select pg_temp.flags(true, false);
select pg_temp.invoice('b2', 2);
select pg_temp.expect(pg_temp.money('in_5c_b2_2', 'p') = 100.00 and pg_temp.credit('in_5c_b2_2') = 0,
  'S13. Con la bandera de créditos apagada solo debía haber dinero');
select pg_temp.flags(false, false);
select pg_temp.invoice('b2', 3);
select pg_temp.expect(pg_temp.nrows('in_5c_b2_3') = 0,
  'S13. Con las dos banderas apagadas otra vez no debía escribirse nada');

-- ===================================================================== S14. Solo se agregan y tienen forma
select pg_temp.expect(
  pg_temp.state($q$update public.credit_ledger set amount_mxn = 1 where invoice_id = 'in_5c_c1_1'$q$) = '42501'
  and pg_temp.state($q$delete from public.credit_ledger where invoice_id = 'in_5c_c1_1'$q$) = '42501'
  and pg_temp.state('truncate public.credit_ledger') = '42501'
  and pg_temp.state($q$delete from public.subscription_commission_skips where invoice_id = 'in_5c_d1_1'$q$) = '42501'
  and pg_temp.state($q$delete from public.commission_ledger where invoice_id = 'in_5c_a1_1'$q$) = '42501',
  'S14. Los libros y las marcas no debían editarse ni borrarse');
select pg_temp.expect(
  pg_temp.state(format($q$insert into public.commission_ledger (kind, promoter_id, level, pct, base_mxn, amount_mxn,
    available_at) values ('accrual', %L, 'direct', 20, 100, 20, now())$q$, pg_temp.id('p'))) = '23514'
  and pg_temp.state(format($q$insert into public.commission_ledger (kind, promoter_id, order_id, invoice_id,
    invoice_refunded_cents, level, pct, base_mxn, amount_mxn, available_at)
    values ('accrual', %L, gen_random_uuid(), 'in_5c_x', 0, 'direct', 20, 100, 20, now())$q$, pg_temp.id('p'))) = '23514'
  and pg_temp.state(format($q$insert into public.commission_ledger (kind, promoter_id, invoice_id, level, pct, base_mxn,
    amount_mxn, available_at) values ('accrual', %L, 'in_5c_y', 'direct', 20, 100, 20, now())$q$, pg_temp.id('p'))) = '23514'
  and pg_temp.state(format($q$insert into public.commission_ledger (kind, promoter_id, invoice_id,
    invoice_refunded_cents, level, pct, base_mxn, amount_mxn, available_at)
    values ('accrual', %L, 'in_5c_a1_1', 0, 'direct', 20, 500, 100, now())$q$, pg_temp.id('p'))) = '23505'
  and pg_temp.state(format($q$insert into public.credit_ledger (kind, user_id, source, invoice_id,
    invoice_refunded_cents, pct, base_mxn, amount_mxn, available_at, expires_at)
    values ('earn', %L, 'subscription_referral', 'in_5c_z', 0, 10, 100, 10, now(), now())$q$, pg_temp.id('s1'))) = '23514',
  'S14. Una ganancia sin origen, con dos orígenes, sin acumulado, repetida o que vence al nacer debía rechazarse');

-- ===================================================================== S15. Entra al corte de E2
select pg_temp.expect(
  (select b.balance_mxn from public.commission_balance_rows(now() + interval '60 days') b
   where b.promoter_id = pg_temp.id('p'))
  = (select sum(l.amount_mxn) from public.commission_ledger l where l.promoter_id = pg_temp.id('p'))
  and (select b.pending_mxn from public.commission_balance_rows(now()) b where b.promoter_id = pg_temp.id('p'))
  = (select sum(l.amount_mxn) from public.commission_ledger l where l.promoter_id = pg_temp.id('p')),
  'S15. La comisión de suscripción debía contar en los saldos del corte, por llegar hasta su fecha');

rollback;
