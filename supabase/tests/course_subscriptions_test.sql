-- Pruebas de las suscripciones de B3 (migración 20261228000001_course_subscriptions.sql). Corre sobre la misma base
-- que las demás, con usuarios y catálogo propios (prefijo b3). Los montos y los ids de Stripe son datos de prueba de
-- esta transacción, no precios reales. Cada sección va en su propia transacción y la deshace
--   P1  los planes y lo que da cada uno vienen de datos
--   P2  Plus abre herramientas y no un curso. Pro abre todos los cursos y las herramientas (la escalera completa va en plan_scopes_ladder_test.sql)
--   P3  renovar agrega el periodo nuevo sin duplicar. Un aviso repetido y una factura repetida no hacen nada
--   P4  terminar quita los accesos con subscription_ended, repetirlo no quita más y no revive
--   P5  fuera de orden. Un estado viejo, un pago tardío y un cobro fallido
--   P6  abrir el cobro de un plan. Bandera, producto, precio y suscripción vigente
--   P7  el alumno solo ve la suya
--   P9  Price ajeno, segunda suscripción, reembolso y contracargo
--   P10 quien paga primero gana aunque Stripe ya marcó activas las dos
--   P11 reembolsar una factura vieja no cancela la suscripción vigente
--   P8  permisos de cada función por rol y tablas sin permisos
-- Cada bloque falla con un error si algo no cumple
\set ON_ERROR_STOP on

create or replace function pg_temp.id(k text) returns uuid language plpgsql immutable as $$
declare
  v text := '{
    "u1": "b3000000-0000-0000-0000-0000000000c1", "u2": "b3000000-0000-0000-0000-0000000000c2",
    "u3": "b3000000-0000-0000-0000-0000000000c3", "in1": "b3000000-0000-0000-0000-0000000000b1",
    "S1": "b3100000-0000-0000-0000-000000000001", "B1": "b3200000-0000-0000-0000-000000000001",
    "L1": "b3300000-0000-0000-0000-000000000001"
  }';
begin
  if v::jsonb ->> k is null then raise exception 'Llave de prueba desconocida %', k; end if;
  return (v::jsonb ->> k)::uuid;
end $$;

create or replace function pg_temp.as_user(k text, sid text default null, aal text default 'aal2')
returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config(
    'request.jwt.claims',
    (jsonb_build_object('sub', pg_temp.id(k)::text, 'role', 'authenticated', 'aal', aal)
      || case when sid is null then '{}'::jsonb else jsonb_build_object('session_id', sid) end)::text,
    true
  );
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

-- Un pago de factura como lo haría el aviso invoice.paid. ev null no registra el aviso
create or replace function pg_temp.paid(
  ref text, inv text, ends timestamptz, starts timestamptz default null, ev text default null,
  u text default 'u1', pl text default 'pro', pr text default null
) returns jsonb language sql as $$
  select public.course_subscription_paid(ref, inv, 19900, 'mxn', coalesce(starts, ends - interval '30 days'), ends,
    null, pg_temp.id(u), pl, 'cus_b3test', ev, case when ev is null then null else jsonb_build_object('id', ev) end,
    coalesce(pr, 'price_b3' || pl), null)
$$;

-- El historial de precios de los planes de prueba. Un pago con otro Price no da acceso
create or replace function pg_temp.prices() returns void language sql as $$
  insert into public.product_prices (product_id, amount_mxn, billing, stripe_price_id)
    select id, 199.00, 'month', 'price_b3' || plan from public.products where kind = 'plan'
$$;

-- Cuántos alcances da Pro hoy, para no atar los conteos a si Pro incluye o no la IA (por confirmar con Ricardo)
create or replace function pg_temp.npro() returns bigint language sql as $$
  select count(*) from public.plan_scopes where plan = 'pro'
$$;

create or replace function pg_temp.sync(
  ref text, st text, ev_at timestamptz, ev text default null, cancel boolean default false,
  ends timestamptz default null, u text default 'u1', pl text default 'pro'
) returns jsonb language sql as $$
  select public.course_subscription_sync(ref, st, null, ends, cancel, ev_at, pg_temp.id(u), pl, 'cus_b3test', ev,
    case when ev is null then null else jsonb_build_object('id', ev) end)
$$;

-- ===================================================================== Preparación, como dueño de la base
-- Todo el archivo corre en una sola transacción y se deshace entera al final. Cada sección usa un savepoint
begin;
insert into auth.users (id, email, raw_user_meta_data) values
  (pg_temp.id('u1'), 'b3-alumno1@x.mx', '{"alias":"B3 Alumno 1"}'),
  (pg_temp.id('u2'), 'b3-alumno2@x.mx', '{"alias":"B3 Alumno 2"}'),
  (pg_temp.id('u3'), 'b3-alumno3@x.mx', '{"alias":"B3 Alumno 3"}'),
  (pg_temp.id('in1'), 'b3-instructor@x.mx', '{"alias":"B3 Instructor"}');
update public.user_roles set role = 'instructor' where user_id = pg_temp.id('in1');
insert into public.subjects (id, slug, title, instructor_id, status, position) values
  (pg_temp.id('S1'), 'b3-materia', 'B3 Materia', pg_temp.id('in1'), 'published', 1);
insert into public.blocks (id, subject_id, slug, title, status, position) values
  (pg_temp.id('B1'), pg_temp.id('S1'), 'b3-bloque', 'B3 Bloque', 'published', 1);
insert into public.lessons (id, block_id, title, status, position) values
  (pg_temp.id('L1'), pg_temp.id('B1'), 'B3 Clase', 'published', 1);

-- ===================================================================== P1. Los planes vienen de datos
select pg_temp.expect(
  (select count(*) from public.products where kind = 'plan' and plan in ('plus', 'pro', 'premium')) = 3,
  'P1. Los tres productos de plan debían existir');
select pg_temp.expect(
  (select array_agg(scope order by scope) from public.plan_scopes where plan = 'plus') = array['tools']
  and (select array_agg(scope order by scope) from public.plan_scopes where plan = 'pro') @> array['all_courses', 'tools']
  and (select array_agg(scope order by scope) from public.plan_scopes where plan = 'premium') = array['ai', 'tools'],
  'P1. Plus debía dar herramientas, Pro todos los cursos y herramientas, y Premium herramientas e IA sin cursos');
select pg_temp.expect(
  (select value from public.platform_settings where key = 'course_plans') = '{"graceHours": 12}'::jsonb,
  'P1. La holgura debía quedar en 12 horas por omisión');

-- ===================================================================== P2. Plus abre herramientas y Pro todos los cursos
savepoint sp1;
select pg_temp.prices();
select pg_temp.expect(
  pg_temp.paid('sub_b3plus', 'in_b3plus1', now() + interval '30 days', null, 'evt_b3_plus1', 'u1', 'plus') ->> 'status' = 'granted'
  and pg_temp.paid('sub_b3pro', 'in_b3pro1', now() + interval '30 days', null, 'evt_b3_pro1', 'u2', 'pro') ->> 'status' = 'granted',
  'P2. El primer pago de cada plan debía dar acceso');
select pg_temp.expect(
  public.has_tools(pg_temp.id('u1')) and not public.has_access(pg_temp.id('u1'), pg_temp.id('L1')),
  'P2. Plus debía abrir herramientas y no una clase');
select pg_temp.expect(
  public.has_tools(pg_temp.id('u2')) and public.has_access(pg_temp.id('u2'), pg_temp.id('L1')),
  'P2. Pro debía abrir las herramientas y toda clase publicada');
select pg_temp.expect(
  not public.has_tools(pg_temp.id('u3')) and not public.has_access(pg_temp.id('u3'), pg_temp.id('L1')),
  'P2. Quien no se suscribió no debía tener nada');
select pg_temp.expect(
  (select count(*) from public.access_grants where subscription_ref = 'sub_b3plus' and source = 'subscription') = 1
  and (select count(*) from public.access_grants where subscription_ref = 'sub_b3pro' and source = 'subscription') = pg_temp.npro()
  and (select bool_and(source = 'subscription' and order_id is null) from public.access_grants
        where subscription_ref in ('sub_b3plus', 'sub_b3pro')),
  'P2. Plus debía dar un acceso y Pro dos, todos de suscripción y sin orden');
-- El acceso termina con el periodo más la holgura de 12 horas
select pg_temp.expect(
  (select max(ends_at) from public.access_grants where subscription_ref = 'sub_b3plus')
    between now() + interval '30 days 11 hours' and now() + interval '30 days 13 hours',
  'P2. El acceso debía terminar con el periodo más la holgura');
select pg_temp.expect(
  (select status from public.course_subscriptions where stripe_subscription_id = 'sub_b3plus') = 'active'
  and (select plan from public.course_subscriptions where stripe_subscription_id = 'sub_b3pro') = 'pro',
  'P2. La suscripción debía quedar activa y con su plan');
-- Un plan que no se conoce no crea suscripción
select pg_temp.expect(
  pg_temp.paid('sub_b3x', 'in_b3x1', now() + interval '30 days', null, null, 'u3', 'oro') ->> 'status' = 'unknown',
  'P2. Un plan desconocido no debía crear la suscripción');
rollback to savepoint sp1;

-- ===================================================================== P3. Renovar sin duplicar
savepoint sp2;
select pg_temp.prices();
select pg_temp.paid('sub_b3r', 'in_b3r1', now() + interval '10 days', now() - interval '20 days', 'evt_b3_r1');
select pg_temp.expect(
  (select count(*) from public.access_grants where subscription_ref = 'sub_b3r') = pg_temp.npro(),
  'P3. El primer periodo debía dar dos accesos de Pro');
-- La renovación llega cuando empieza el periodo siguiente
select pg_temp.paid('sub_b3r', 'in_b3r2', now() + interval '40 days', now() + interval '10 days', 'evt_b3_r2') ->> 'status' as st \gset
select pg_temp.expect(
  :'st' = 'granted'
  and (select count(*) from public.access_grants where subscription_ref = 'sub_b3r') = 2 * pg_temp.npro()
  and (select max(ends_at) from public.access_grants where subscription_ref = 'sub_b3r' and scope = 'all_courses')
    > now() + interval '40 days',
  'P3. La renovación debía agregar el periodo siguiente y extender el acceso');
select pg_temp.expect(
  (select current_period_end from public.course_subscriptions where stripe_subscription_id = 'sub_b3r')
    between now() + interval '39 days' and now() + interval '41 days',
  'P3. El fin del periodo de la suscripción debía avanzar');
-- Mis cursos junta los accesos del mismo alcance en un solo renglón con el fin más lejano
select pg_temp.expect(
  (select count(*) from public.access_grants g where g.subscription_ref = 'sub_b3r' and g.scope = 'all_courses') = 2,
  'P3. Cada periodo debía ser su propio acceso');
-- El mismo aviso otra vez, y la misma factura con otro aviso
select pg_temp.paid('sub_b3r', 'in_b3r2', now() + interval '40 days', now() + interval '10 days', 'evt_b3_r2') ->> 'status' as st1 \gset
select pg_temp.paid('sub_b3r', 'in_b3r2', now() + interval '40 days', now() + interval '10 days', 'evt_b3_r2otro') ->> 'status' as st2 \gset
select pg_temp.expect(
  :'st1' = 'duplicate' and :'st2' = 'duplicate'
  and (select count(*) from public.access_grants where subscription_ref = 'sub_b3r') = 2 * pg_temp.npro()
  and (select count(*) from public.course_subscription_invoices where stripe_subscription_id = 'sub_b3r') = 2,
  'P3. Un aviso o una factura repetidos no debían duplicar nada');
-- Un periodo que ya pasó, con su holgura, no da acceso
select pg_temp.paid('sub_b3r', 'in_b3r0', now() - interval '3 days', now() - interval '33 days') ->> 'status' as st \gset
select pg_temp.expect(
  :'st' = 'stale'
  and (select count(*) from public.access_grants where subscription_ref = 'sub_b3r') = 2 * pg_temp.npro(),
  'P3. El pago de un periodo vencido no debía dar acceso');
-- Lo ya pagado no se puede cambiar ni borrar
select pg_temp.expect(
  pg_temp.state($q$update public.course_subscription_invoices set amount_cents = 1$q$) = '42501'
  and pg_temp.state($q$delete from public.course_subscription_invoices$q$) = '42501',
  'P3. Las facturas solo se agregan');
rollback to savepoint sp2;

-- ===================================================================== P4. Terminar
savepoint sp3;
select pg_temp.prices();
select pg_temp.paid('sub_b3e', 'in_b3e1', now() + interval '20 days', null, 'evt_b3_e1');
select pg_temp.expect(
  public.has_access(pg_temp.id('u1'), pg_temp.id('L1')) and public.has_tools(pg_temp.id('u1')),
  'P4. Antes de terminar debía haber acceso');
select pg_temp.expect(
  pg_temp.sync('sub_b3e', 'ended', now(), 'evt_b3_e2') ->> 'status' = 'ended',
  'P4. Terminar debía responder ended');
select pg_temp.expect(
  pg_temp.sync('sub_b3e', 'ended', now(), 'evt_b3_e2') ->> 'status' = 'duplicate',
  'P4. El mismo aviso de fin otra vez debía responder duplicate');
select pg_temp.expect(
  not public.has_access(pg_temp.id('u1'), pg_temp.id('L1')) and not public.has_tools(pg_temp.id('u1'))
  and (select count(*) from public.access_grants where subscription_ref = 'sub_b3e' and revoked_at is not null
        and revoke_reason = 'subscription_ended') = pg_temp.npro()
  and (select status from public.course_subscriptions where stripe_subscription_id = 'sub_b3e') = 'ended'
  and (select ended_at from public.course_subscriptions where stripe_subscription_id = 'sub_b3e') is not null,
  'P4. Terminar debía quitar los dos accesos con subscription_ended');
-- Otro aviso de terminada con otro id no quita nada más
select pg_temp.expect(
  (pg_temp.sync('sub_b3e', 'ended', now(), 'evt_b3_e3') ->> 'revoked')::integer = 0,
  'P4. Repetir el fin con otro aviso no debía quitar más accesos');
-- No revive. Ni un estado activo ni una factura pagada después
select pg_temp.sync('sub_b3e', 'active', now() + interval '1 minute', 'evt_b3_e4') ->> 'status' as st1 \gset
select pg_temp.paid('sub_b3e', 'in_b3e2', now() + interval '50 days', now() + interval '20 days', 'evt_b3_e5') ->> 'status' as st2 \gset
select pg_temp.expect(
  :'st1' = 'ended' and :'st2' = 'ended'
  and not public.has_access(pg_temp.id('u1'), pg_temp.id('L1'))
  and (select count(*) from public.access_grants where subscription_ref = 'sub_b3e') = pg_temp.npro(),
  'P4. Una suscripción terminada no debía revivir');
-- Terminar una suscripción que no se conoce, sin alumno ni plan, no crea nada
select public.course_subscription_sync('sub_b3nunca', 'ended', null, null, false, now(), null, null, null, 'evt_b3_e6', '{}'::jsonb) ->> 'status' as st \gset
select pg_temp.expect(
  :'st' = 'unknown'
  and not exists (select 1 from public.course_subscriptions where stripe_subscription_id = 'sub_b3nunca'),
  'P4. Terminar algo desconocido y sin datos no debía crear una suscripción');
-- Con alumno y plan la crea ya terminada, como lápida. El alta y el pago que lleguen después no la reviven
select pg_temp.sync('sub_b3lapida', 'ended', now(), 'evt_b3_e7') ->> 'status' as st \gset
select pg_temp.expect(
  :'st' = 'ended'
  and (select status from public.course_subscriptions where stripe_subscription_id = 'sub_b3lapida') = 'ended',
  'P4. Terminar algo desconocido con alumno y plan debía dejar la lápida');
select public.course_subscription_open('sub_b3lapida', pg_temp.id('u1'), 'pro', 'cus_b3test', 'evt_b3_e8', '{}'::jsonb) ->> 'status' as st1 \gset
select pg_temp.paid('sub_b3lapida', 'in_b3lap1', now() + interval '30 days', null, 'evt_b3_e9', 'u1', 'pro') ->> 'status' as st2 \gset
select pg_temp.expect(
  :'st1' = 'exists' and :'st2' = 'ended'
  and (select status from public.course_subscriptions where stripe_subscription_id = 'sub_b3lapida') = 'ended'
  and not exists (select 1 from public.access_grants where subscription_ref = 'sub_b3lapida')
  and exists (select 1 from public.course_subscription_incidents where invoice_id = 'in_b3lap1' and kind = 'paid_after_end')
  and exists (select 1 from public.admin_alerts where kind = 'subscription_paid_after_end' and user_id = pg_temp.id('u1')),
  'P4. Un pago tardío de una suscripción terminada no debía dar acceso y sí avisar al administrador');
rollback to savepoint sp3;

-- Cancelación al final del periodo. Marca el aviso y el acceso sigue hasta que Stripe avisa que terminó
savepoint sp4;
select pg_temp.prices();
select pg_temp.paid('sub_b3c', 'in_b3c1', now() + interval '5 days', null, 'evt_b3_c1');
select pg_temp.sync('sub_b3c', 'active', now(), 'evt_b3_c2', true) ->> 'status' as st \gset
select pg_temp.expect(
  :'st' = 'updated'
  and (select cancel_at_period_end from public.course_subscriptions where stripe_subscription_id = 'sub_b3c')
  and public.has_access(pg_temp.id('u1'), pg_temp.id('L1')),
  'P4. Cancelar al final del periodo debía marcarse sin quitar el acceso');
select pg_temp.sync('sub_b3c', 'ended', now() + interval '1 minute', 'evt_b3_c3') ->> 'status' as st \gset
select pg_temp.expect(
  :'st' = 'ended'
  and not public.has_access(pg_temp.id('u1'), pg_temp.id('L1')),
  'P4. Al terminar el periodo el acceso debía quitarse aunque quedara holgura');
rollback to savepoint sp4;

-- ===================================================================== P5. Fuera de orden
savepoint sp5;
select pg_temp.prices();
select pg_temp.paid('sub_b3o', 'in_b3o1', now() + interval '20 days', null, 'evt_b3_o1');
select pg_temp.sync('sub_b3o', 'active', now(), 'evt_b3_o2', true);
-- Un aviso más viejo llega después y se ignora
select pg_temp.sync('sub_b3o', 'active', now() - interval '1 hour', 'evt_b3_o3', false) ->> 'status' as st \gset
select pg_temp.expect(
  :'st' = 'stale'
  and (select cancel_at_period_end from public.course_subscriptions where stripe_subscription_id = 'sub_b3o'),
  'P5. Un estado más viejo que el último no debía cambiar nada');
-- Un cobro fallido de la renovación deja past_due y el acceso pagado sigue
select pg_temp.expect(
  public.course_subscription_payment_failed('sub_b3o', now() + interval '1 minute', 'evt_b3_o4') ->> 'status' = 'past_due',
  'P5. Un cobro fallido debía responder past_due');
select public.course_subscription_payment_failed('sub_b3o', now() + interval '1 minute', 'evt_b3_o4') ->> 'status' as st \gset
select pg_temp.expect(
  :'st' = 'duplicate'
  and (select status from public.course_subscriptions where stripe_subscription_id = 'sub_b3o') = 'past_due'
  and public.has_access(pg_temp.id('u1'), pg_temp.id('L1')),
  'P5. Un cobro fallido debía dejar past_due sin quitar el acceso pagado');
-- Cuando se paga después vuelve a activa
select pg_temp.paid('sub_b3o', 'in_b3o2', now() + interval '50 days', now() + interval '20 days', 'evt_b3_o5') ->> 'status' as st \gset
select pg_temp.expect(
  :'st' = 'granted'
  and (select status from public.course_subscriptions where stripe_subscription_id = 'sub_b3o') = 'active',
  'P5. Pagar la renovación debía regresar la suscripción a activa');
-- Una factura de un periodo anterior que llega tarde no regresa el periodo ni el estado
select pg_temp.paid('sub_b3o', 'in_b3o0', now() + interval '20 days', now() - interval '10 days', 'evt_b3_o6') ->> 'status' as st \gset
select pg_temp.expect(
  :'st' in ('granted', 'duplicate')
  and (select current_period_end from public.course_subscriptions where stripe_subscription_id = 'sub_b3o')
    > now() + interval '49 days',
  'P5. Una factura vieja no debía regresar el periodo');
-- El pago llega antes que el alta. Crea la suscripción con la metadata del aviso
select pg_temp.expect(
  pg_temp.paid('sub_b3pre', 'in_b3pre1', now() + interval '30 days', null, 'evt_b3_o7', 'u2', 'plus') ->> 'status' = 'granted'
  and public.course_subscription_open('sub_b3pre', pg_temp.id('u2'), 'plus', 'cus_b3test', 'evt_b3_o8', '{}'::jsonb) ->> 'status' = 'exists',
  'P5. El pago antes que el alta debía crear la suscripción y el alta después no cambiarla');
-- Un cobro fallido de una suscripción que todavía no pagó no la marca
select public.course_subscription_open('sub_b3inc', pg_temp.id('u3'), 'pro', 'cus_b3test', 'evt_b3_o9', '{}'::jsonb) ->> 'status' as st1 \gset
select public.course_subscription_payment_failed('sub_b3inc', now(), 'evt_b3_o10') ->> 'status' as st2 \gset
select pg_temp.expect(
  :'st1' = 'opened' and :'st2' = 'ignored'
  and (select status from public.course_subscriptions where stripe_subscription_id = 'sub_b3inc') = 'incomplete'
  and not public.has_tools(pg_temp.id('u3')),
  'P5. Una suscripción abierta sin pagar no debía dar acceso ni cambiar con un cobro fallido');
-- Un aviso de incompleta que llega tarde no regresa una suscripción que ya pagó, ni un cobro fallido viejo la marca
select pg_temp.sync('sub_b3o', 'incomplete', now() + interval '2 minutes', 'evt_b3_o11') ->> 'status' as st \gset
select pg_temp.expect(
  :'st' = 'stale'
  and (select status from public.course_subscriptions where stripe_subscription_id = 'sub_b3o') = 'active',
  'P5. Después de un pago no se debía volver a incompleta');
select public.course_subscription_payment_failed('sub_b3o', now(), 'evt_b3_o12') ->> 'status' as st \gset
select pg_temp.expect(
  :'st' = 'stale'
  and (select status from public.course_subscriptions where stripe_subscription_id = 'sub_b3o') = 'active',
  'P5. Un cobro fallido anterior a una factura pagada no debía marcar la suscripción');
-- invoice.paid también avanza la hora del último aviso, y un estado anterior se ignora
-- Va con u3, que aquí solo tiene una suscripción sin pagar. Con u1 sería una segunda suscripción y no daría acceso
select pg_temp.paid('sub_b3t', 'in_b3t1', now() + interval '20 days', null, 'evt_b3_t1', 'u3', 'pro') ->> 'status' as st \gset
select pg_temp.expect(:'st' = 'granted', 'P5. El primer pago de la suscripción de prueba debía dar acceso');
select public.course_subscription_paid('sub_b3t', 'in_b3t2', 19900, 'mxn', now() + interval '20 days', now() + interval '50 days', null, null, null, null, 'evt_b3_t2', '{}'::jsonb, 'price_b3pro', now() + interval '1 hour');
select pg_temp.expect(
  pg_temp.sync('sub_b3t', 'past_due', now() + interval '30 minutes', 'evt_b3_t3') ->> 'status' = 'stale',
  'P5. Un estado anterior al último pago no debía aplicarse');
rollback to savepoint sp5;

-- ===================================================================== P6. Abrir el cobro de un plan
savepoint sp6;
-- Sin precio, escondido y con la bandera apagada no se abre
update public.products set visible = false where kind = 'plan';
delete from public.platform_settings where key = 'feature_flags';
select pg_temp.expect(
  public.open_plan_checkout(pg_temp.id('u1'), (select id from public.products where plan = 'pro'), 'month') = '{"ok": false, "reason": "unavailable"}'::jsonb,
  'P6. Con la bandera apagada no debía abrirse');
insert into public.platform_settings (key, value) values ('feature_flags', '{"coursePlans": true}'::jsonb);
select pg_temp.expect(
  public.open_plan_checkout(pg_temp.id('u1'), (select id from public.products where plan = 'pro'), 'month') = '{"ok": false, "reason": "unavailable"}'::jsonb,
  'P6. Un plan escondido no debía abrirse');
update public.products set visible = true where plan = 'pro';
select pg_temp.expect(
  public.open_plan_checkout(pg_temp.id('u1'), (select id from public.products where plan = 'pro'), 'month') = '{"ok": false, "reason": "no_price"}'::jsonb,
  'P6. Sin precio vigente no debía abrirse');
insert into public.product_prices (product_id, amount_mxn, billing, stripe_price_id)
  select id, 250.00, 'month', 'price_b3mensual' from public.products where plan = 'pro';
select pg_temp.expect(
  public.open_plan_checkout(pg_temp.id('u1'), (select id from public.products where plan = 'pro'), 'month')
    = jsonb_build_object('ok', true, 'product_id', (select id from public.products where plan = 'pro'), 'plan', 'pro',
        'billing', 'month', 'stripe_price_id', 'price_b3mensual', 'amount_cents', 25000)
  and public.open_plan_checkout(pg_temp.id('u1'), (select id from public.products where plan = 'pro'), 'year') ->> 'reason' = 'no_price',
  'P6. Con el precio mensual debía abrirse con su Price y su monto exacto, y el anual no');
-- Un producto que no es un plan, y datos inválidos
select pg_temp.expect(
  pg_temp.state($q$select public.open_plan_checkout(null, null, 'month')$q$) = '22023'
  and pg_temp.state($q$select public.open_plan_checkout(gen_random_uuid(), gen_random_uuid(), 'month')$q$) = '22023'
  and pg_temp.state($q$select public.open_plan_checkout('b3000000-0000-0000-0000-0000000000c1', gen_random_uuid(), 'week')$q$) = '22023'
  and public.open_plan_checkout(pg_temp.id('u1'), gen_random_uuid(), 'month') ->> 'reason' = 'unavailable',
  'P6. Datos inválidos o un producto inexistente debían rechazarse');
-- Con una suscripción activa no se abre otra. Con una incompleta sí
select public.course_subscription_open('sub_b3dos', pg_temp.id('u1'), 'pro', 'cus_b3test', null, null);
select pg_temp.expect(
  public.open_plan_checkout(pg_temp.id('u1'), (select id from public.products where plan = 'pro'), 'month') ->> 'ok' = 'true',
  'P6. Una suscripción sin pagar no debía impedir abrir el cobro');
select pg_temp.paid('sub_b3dos', 'in_b3dos1', now() + interval '30 days', null, null, 'u1', 'pro', 'price_b3mensual');
select pg_temp.expect(
  public.open_plan_checkout(pg_temp.id('u1'), (select id from public.products where plan = 'pro'), 'month') = '{"ok": false, "reason": "already_subscribed"}'::jsonb
  and public.open_plan_checkout(pg_temp.id('u2'), (select id from public.products where plan = 'pro'), 'month') ->> 'ok' = 'true',
  'P6. Con una suscripción activa no debía abrirse otra, y a otro alumno sí');
rollback to savepoint sp6;

-- ===================================================================== P7. El alumno solo ve la suya
savepoint sp7;
select pg_temp.prices();
select pg_temp.paid('sub_b3v1', 'in_b3v1', now() + interval '30 days', null, null, 'u1', 'plus');
select pg_temp.paid('sub_b3v2', 'in_b3v2', now() + interval '30 days', null, null, 'u2', 'pro');
select public.course_subscription_open('sub_b3v3', pg_temp.id('u3'), 'pro', 'cus_b3test', null, null);
select pg_temp.as_user('u1');
select pg_temp.expect(
  (select count(*) from public.my_course_subscription()) = 1
  and (select plan from public.my_course_subscription()) = 'plus'
  and (select status from public.my_course_subscription()) = 'active'
  and (select access_until from public.my_course_subscription()) > now() + interval '29 days'
  and (select cancel_at_period_end from public.my_course_subscription()) = false,
  'P7. El alumno 1 debía ver solo su suscripción Plus');
select pg_temp.expect(
  pg_temp.state($q$select * from public.course_subscriptions$q$) = '42501'
  and pg_temp.state($q$select * from public.course_subscription_invoices$q$) = '42501'
  and pg_temp.state($q$select * from public.plan_scopes$q$) = '42501'
  and pg_temp.state($q$insert into public.course_subscriptions (user_id, product_id, plan, stripe_subscription_id) select auth.uid(), id, 'pro', 'sub_b3mia' from public.products where plan = 'pro'$q$) = '42501',
  'P7. El alumno no debía leer ni escribir las tablas');
reset role;
select pg_temp.as_user('u3');
select pg_temp.expect(
  (select count(*) from public.my_course_subscription()) = 0,
  'P7. Una suscripción sin pagar no se debía mostrar');
reset role;
select pg_temp.as_user('u2');
select pg_temp.expect(
  (select plan from public.my_course_subscription()) = 'pro'
  and (select count(*) from public.my_course_subscription()) = 1,
  'P7. El alumno 2 debía ver la suya');
-- Mis cursos suma el acceso a todos los cursos con el origen suscripción
select pg_temp.expect(
  exists (select 1 from public.my_access() a where a.scope = 'all_courses' and a.source = 'subscription')
  and exists (select 1 from public.my_course_lessons() l where l.lesson_id = pg_temp.id('L1')),
  'P7. Pro debía ver todos los cursos en Mis cursos');
reset role;
select pg_temp.as_anon();
select pg_temp.expect(
  pg_temp.state($q$select * from public.my_course_subscription()$q$) = '42501',
  'P7. Un anónimo no debía llamar my_course_subscription');
rollback to savepoint sp7;

-- ===================================================================== P9. Precio, segunda suscripción, reembolso y contracargo
savepoint sp9;
select pg_temp.prices();
-- Un pago con el Price de otro producto, o sin Price, no da acceso y queda anotado con aviso
select pg_temp.paid('sub_b3m', 'in_b3m1', now() + interval '30 days', null, 'evt_b3_m1', 'u1', 'plus', 'price_b3pro') ->> 'status' as st \gset
select pg_temp.expect(
  :'st' = 'bad_price'
  and not public.has_tools(pg_temp.id('u1'))
  and not exists (select 1 from public.access_grants where subscription_ref = 'sub_b3m')
  and (select grant_ends_at from public.course_subscription_invoices where invoice_id = 'in_b3m1') is null
  and exists (select 1 from public.course_subscription_incidents where invoice_id = 'in_b3m1' and kind = 'bad_price')
  and exists (select 1 from public.admin_alerts where kind = 'subscription_bad_price' and user_id = pg_temp.id('u1')),
  'P9. Un Price que no es del plan no debía dar acceso y sí avisar');
select public.course_subscription_paid('sub_b3m2', 'in_b3m2', 19900, 'mxn', now(), now() + interval '30 days', null, pg_temp.id('u2'), 'plus', 'cus_b3test', null, null, null, null) ->> 'status' as st \gset
select pg_temp.expect(
  :'st' = 'bad_price'
  and not public.has_tools(pg_temp.id('u2')),
  'P9. Un pago sin Price no debía dar acceso');
-- Con el Price correcto sí
select pg_temp.paid('sub_b3m3', 'in_b3m3', now() + interval '30 days', null, 'evt_b3_m3', 'u3', 'plus') ->> 'status' as st \gset
select pg_temp.expect(
  :'st' = 'granted'
  and public.has_tools(pg_temp.id('u3')),
  'P9. Con el Price del plan debía dar acceso');
-- Una segunda suscripción pagada mientras hay otra vigente no da acceso y se encola cancelarla
select pg_temp.expect(
  pg_temp.paid('sub_b3a', 'in_b3a1', now() + interval '30 days', null, 'evt_b3_a1', 'u1', 'pro') ->> 'status' = 'granted',
  'P9. La primera suscripción debía dar acceso');
select pg_temp.paid('sub_b3b', 'in_b3b1', now() + interval '30 days', null, 'evt_b3_a2', 'u1', 'pro') ->> 'status' as st \gset
select pg_temp.expect(
  :'st' = 'second_subscription'
  and not exists (select 1 from public.access_grants where subscription_ref = 'sub_b3b')
  and exists (select 1 from public.billing_actions where provider = 'stripe' and kind = 'cancel_subscription'
        and target = 'sub_b3b' and reason = 'second_subscription' and user_id = pg_temp.id('u1'))
  and exists (select 1 from public.course_subscription_incidents where invoice_id = 'in_b3b1' and kind = 'second_subscription')
  and exists (select 1 from public.admin_alerts where kind = 'subscription_second_subscription' and user_id = pg_temp.id('u1')),
  'P9. La segunda suscripción debía quedar sin acceso, con cancelación encolada y aviso');
-- Un reembolso total quita el acceso de ese periodo y encola cancelar
select pg_temp.paid('sub_b3f', 'in_b3f1', now() + interval '10 days', now() - interval '20 days', 'evt_b3_f1', 'u2', 'pro');
select pg_temp.paid('sub_b3f', 'in_b3f2', now() + interval '40 days', now() + interval '10 days', 'evt_b3_f2', 'u2', 'pro');
select pg_temp.expect(
  public.course_subscription_reverse_invoice('in_b3f2', 'refund', 'evt_b3_f3', '{}'::jsonb) ->> 'status' = 'reversed',
  'P9. Un reembolso debía revertir la factura');
select pg_temp.expect(
  public.course_subscription_reverse_invoice('in_b3f2', 'refund', 'evt_b3_f3', '{}'::jsonb) ->> 'status' = 'duplicate',
  'P9. El mismo aviso de reembolso otra vez debía contestar duplicate');
select pg_temp.expect(
  (select count(*) from public.access_grants where subscription_ref = 'sub_b3f' and revoked_at is not null and revoke_reason = 'refund') = pg_temp.npro()
  and (select count(*) from public.access_grants where subscription_ref = 'sub_b3f' and revoked_at is null) = pg_temp.npro()
  and public.has_access(pg_temp.id('u2'), pg_temp.id('L1'))
  and exists (select 1 from public.billing_actions where target = 'sub_b3f' and reason = 'refund' and kind = 'cancel_subscription')
  and exists (select 1 from public.admin_alerts where kind = 'subscription_refund' and user_id = pg_temp.id('u2')),
  'P9. Un reembolso debía quitar solo el periodo reembolsado, encolar cancelar y avisar');
-- Una factura que no es de un plan no se toca ni registra el aviso
select public.course_subscription_reverse_invoice('in_b3noplan', 'refund', 'evt_b3_f4', '{}'::jsonb) ->> 'status' as st \gset
select pg_temp.expect(
  :'st' = 'not_found'
  and not exists (select 1 from public.payment_webhook_events where event_id = 'evt_b3_f4'),
  'P9. Una factura ajena debía contestar not_found sin registrar el aviso');
-- Un contracargo abierto solo avisa. Perdido quita el periodo y encola cancelar
-- u3 ya tiene activa sub_b3m3 de arriba. Se termina primero, si no esta sería una segunda suscripción sin acceso
select pg_temp.sync('sub_b3m3', 'ended', now(), 'evt_b3_m4', false, null, 'u3', 'plus');
select pg_temp.paid('sub_b3g', 'in_b3g1', now() + interval '30 days', null, 'evt_b3_g1', 'u3', 'pro') ->> 'status' as st \gset
select pg_temp.expect(:'st' = 'granted', 'P9. El pago de la suscripción del contracargo debía dar acceso');
select public.course_subscription_reverse_invoice('in_b3g1', 'dispute_opened', 'evt_b3_g2', '{}'::jsonb) ->> 'status' as st \gset
select pg_temp.expect(
  :'st' = 'noted'
  and public.has_access(pg_temp.id('u3'), pg_temp.id('L1'))
  and exists (select 1 from public.admin_alerts where kind = 'subscription_dispute_opened' and user_id = pg_temp.id('u3')),
  'P9. Un contracargo abierto solo debía avisar');
select public.course_subscription_reverse_invoice('in_b3g1', 'chargeback', 'evt_b3_g3', '{}'::jsonb) ->> 'status' as st \gset
select pg_temp.expect(
  :'st' = 'reversed'
  and not public.has_access(pg_temp.id('u3'), pg_temp.id('L1'))
  and exists (select 1 from public.access_grants where subscription_ref = 'sub_b3g' and revoke_reason = 'chargeback')
  and exists (select 1 from public.billing_actions where target = 'sub_b3g' and reason = 'refund')
  and exists (select 1 from public.admin_alerts where kind = 'subscription_chargeback' and user_id = pg_temp.id('u3')),
  'P9. Un contracargo perdido debía quitar el acceso del periodo, encolar cancelar y avisar');
select pg_temp.expect(
  pg_temp.state($q$select public.course_subscription_reverse_invoice('in_b3g1', 'otro')$q$) = '22023'
  and pg_temp.state($q$update public.course_subscription_incidents set kind = 'bad_price'$q$) = '42501',
  'P9. Un tipo desconocido se rechaza y los avisos anotados solo se agregan');
rollback to savepoint sp9;

-- ===================================================================== P10. Quien paga primero gana
-- Dos suscripciones del mismo alumno que Stripe ya marcó activas antes de cualquier pago no se tapan entre sí
savepoint sp10;
select pg_temp.prices();
update public.products set visible = true where kind = 'plan';
delete from public.platform_settings where key = 'feature_flags';
insert into public.platform_settings (key, value) values ('feature_flags', '{"coursePlans": true}'::jsonb);
select public.course_subscription_open('sub_b3x1', pg_temp.id('u1'), 'plus', 'cus_b3test', null, null);
select public.course_subscription_open('sub_b3x2', pg_temp.id('u1'), 'pro', 'cus_b3test', null, null);
select pg_temp.sync('sub_b3x1', 'active', now(), null, false, null, 'u1', 'plus') ->> 'status' as st \gset
select pg_temp.expect(:'st' = 'updated', 'P10. El estado activo de la primera debía aplicarse');
select pg_temp.sync('sub_b3x2', 'active', now(), null, false, null, 'u1', 'pro') ->> 'status' as st \gset
select pg_temp.expect(:'st' = 'updated', 'P10. El estado activo de la segunda debía aplicarse');
-- Con las dos activas y sin pago, todavía se puede abrir un cobro
select pg_temp.expect(
  public.open_plan_checkout(pg_temp.id('u1'), (select id from public.products where plan = 'pro'), 'month') ->> 'ok' = 'true',
  'P10. Dos suscripciones activas sin pago no debían impedir abrir el cobro');
select pg_temp.paid('sub_b3x1', 'in_b3x1', now() + interval '30 days', null, 'evt_b3_x1', 'u1', 'plus') ->> 'status' as st \gset
select pg_temp.expect(:'st' = 'granted', 'P10. La primera en pagar debía dar acceso');
select pg_temp.paid('sub_b3x2', 'in_b3x2', now() + interval '30 days', null, 'evt_b3_x2', 'u1', 'pro') ->> 'status' as st \gset
select pg_temp.expect(
  :'st' = 'second_subscription'
  and public.has_tools(pg_temp.id('u1'))
  and not public.has_access(pg_temp.id('u1'), pg_temp.id('L1'))
  and not exists (select 1 from public.access_grants where subscription_ref = 'sub_b3x2')
  and exists (select 1 from public.billing_actions where target = 'sub_b3x2' and reason = 'second_subscription')
  and not exists (select 1 from public.billing_actions where target = 'sub_b3x1')
  and exists (select 1 from public.course_subscription_incidents where invoice_id = 'in_b3x2' and kind = 'second_subscription'),
  'P10. Pagó primero Plus. La segunda debía quedar sin acceso y con cancelación, y la primera intacta');
select pg_temp.expect(
  public.open_plan_checkout(pg_temp.id('u1'), (select id from public.products where plan = 'pro'), 'month') ->> 'reason' = 'already_subscribed',
  'P10. Con la primera ya pagada no debía abrirse otro cobro');
-- En el orden contrario gana la que paga primero, sea la que sea
select public.course_subscription_open('sub_b3y1', pg_temp.id('u2'), 'plus', 'cus_b3test', null, null);
select public.course_subscription_open('sub_b3y2', pg_temp.id('u2'), 'pro', 'cus_b3test', null, null);
select pg_temp.sync('sub_b3y1', 'active', now(), null, false, null, 'u2', 'plus') ->> 'status' as st \gset
select pg_temp.sync('sub_b3y2', 'active', now(), null, false, null, 'u2', 'pro') ->> 'status' as st \gset
select pg_temp.paid('sub_b3y2', 'in_b3y2', now() + interval '30 days', null, 'evt_b3_y2', 'u2', 'pro') ->> 'status' as st \gset
select pg_temp.expect(:'st' = 'granted', 'P10. Pagó primero Pro y debía dar acceso');
select pg_temp.paid('sub_b3y1', 'in_b3y1', now() + interval '30 days', null, 'evt_b3_y1', 'u2', 'plus') ->> 'status' as st \gset
select pg_temp.expect(
  :'st' = 'second_subscription'
  and public.has_access(pg_temp.id('u2'), pg_temp.id('L1'))
  and not exists (select 1 from public.access_grants where subscription_ref = 'sub_b3y1')
  and exists (select 1 from public.billing_actions where target = 'sub_b3y1' and reason = 'second_subscription'),
  'P10. Pagó después Plus. Debía quedar sin acceso y con cancelación, y Pro intacta');
-- Una suscripción terminada no cuenta, y una reembolsada tampoco
select pg_temp.sync('sub_b3y2', 'ended', now() + interval '1 second', null, false, null, 'u2', 'pro') ->> 'status' as st \gset
select pg_temp.paid('sub_b3y3', 'in_b3y3', now() + interval '30 days', null, 'evt_b3_y3', 'u2', 'plus') ->> 'status' as st \gset
select pg_temp.expect(:'st' = 'granted', 'P10. Con la otra terminada el pago debía dar acceso');
rollback to savepoint sp10;

-- ===================================================================== P11. Reembolsar una factura vieja
-- La cancelación es inmediata, así que solo se encola con la factura del periodo vigente
savepoint sp11;
select pg_temp.prices();
select pg_temp.paid('sub_b3r', 'in_b3r2', now() + interval '30 days', null, 'evt_b3_r2', 'u2', 'pro') ->> 'status' as st \gset
select pg_temp.expect(:'st' = 'granted', 'P11. El periodo vigente debía dar acceso');
select pg_temp.paid('sub_b3r', 'in_b3r1', now() - interval '40 days', now() - interval '70 days', 'evt_b3_r1', 'u2', 'pro') ->> 'status' as st \gset
select pg_temp.expect(:'st' = 'stale', 'P11. La factura vieja y vencida debía anotarse sin acceso');
select public.course_subscription_reverse_invoice('in_b3r1', 'refund', 'evt_b3_r3', '{}'::jsonb) ->> 'status' as st \gset
select pg_temp.expect(
  :'st' = 'reversed'
  and public.has_access(pg_temp.id('u2'), pg_temp.id('L1'))
  and not exists (select 1 from public.billing_actions where target = 'sub_b3r')
  and (select count(*) from public.access_grants where subscription_ref = 'sub_b3r' and revoked_at is null) = pg_temp.npro()
  and exists (select 1 from public.course_subscription_incidents where invoice_id = 'in_b3r1' and kind = 'refund')
  and exists (select 1 from public.admin_alerts where kind = 'subscription_refund' and user_id = pg_temp.id('u2')),
  'P11. Reembolsar la factura vieja no debía cancelar ni quitar el periodo actual, solo anotar y avisar');
-- Con la del periodo vigente sí cancela
select public.course_subscription_reverse_invoice('in_b3r2', 'refund', 'evt_b3_r4', '{}'::jsonb) ->> 'status' as st \gset
select pg_temp.expect(
  :'st' = 'reversed'
  and exists (select 1 from public.billing_actions where target = 'sub_b3r' and reason = 'refund' and kind = 'cancel_subscription'),
  'P11. Reembolsar la factura del periodo vigente debía encolar cancelar');
rollback to savepoint sp11;

-- ===================================================================== P8. Permisos
select pg_temp.expect(
  has_function_privilege('service_role', 'public.open_plan_checkout(uuid, uuid, text)', 'execute')
  and has_function_privilege('service_role', 'public.course_subscription_open(text, uuid, text, text, text, jsonb)', 'execute')
  and has_function_privilege('service_role', 'public.course_subscription_paid(text, text, bigint, text, timestamptz, timestamptz, timestamptz, uuid, text, text, text, jsonb, text, timestamptz)', 'execute')
  and has_function_privilege('service_role', 'public.course_subscription_sync(text, text, timestamptz, timestamptz, boolean, timestamptz, uuid, text, text, text, jsonb)', 'execute')
  and has_function_privilege('service_role', 'public.course_subscription_payment_failed(text, timestamptz, text, jsonb)', 'execute')
  and has_function_privilege('service_role', 'public.course_subscription_reverse_invoice(text, text, text, jsonb, jsonb)', 'execute')
  and has_function_privilege('service_role', 'public.course_subscription_exists(text)', 'execute')
  and has_function_privilege('service_role', 'public.course_subscription_of_user(uuid)', 'execute'),
  'P8. La llave de servicio debía ejecutar las funciones de suscripción');
select pg_temp.expect(
  not has_function_privilege('anon', 'public.open_plan_checkout(uuid, uuid, text)', 'execute')
  and not has_function_privilege('authenticated', 'public.open_plan_checkout(uuid, uuid, text)', 'execute')
  and not has_function_privilege('anon', 'public.course_subscription_open(text, uuid, text, text, text, jsonb)', 'execute')
  and not has_function_privilege('authenticated', 'public.course_subscription_open(text, uuid, text, text, text, jsonb)', 'execute')
  and not has_function_privilege('anon', 'public.course_subscription_paid(text, text, bigint, text, timestamptz, timestamptz, timestamptz, uuid, text, text, text, jsonb, text, timestamptz)', 'execute')
  and not has_function_privilege('authenticated', 'public.course_subscription_paid(text, text, bigint, text, timestamptz, timestamptz, timestamptz, uuid, text, text, text, jsonb, text, timestamptz)', 'execute')
  and not has_function_privilege('anon', 'public.course_subscription_sync(text, text, timestamptz, timestamptz, boolean, timestamptz, uuid, text, text, text, jsonb)', 'execute')
  and not has_function_privilege('authenticated', 'public.course_subscription_sync(text, text, timestamptz, timestamptz, boolean, timestamptz, uuid, text, text, text, jsonb)', 'execute')
  and not has_function_privilege('authenticated', 'public.course_subscription_payment_failed(text, timestamptz, text, jsonb)', 'execute')
  and not has_function_privilege('authenticated', 'public.course_subscription_exists(text)', 'execute')
  and not has_function_privilege('authenticated', 'public.course_subscription_reverse_invoice(text, text, text, jsonb, jsonb)', 'execute')
  and not has_function_privilege('anon', 'public.course_subscription_reverse_invoice(text, text, text, jsonb, jsonb)', 'execute')
  and not has_function_privilege('service_role', 'public.course_subscription_incident(text, text, text, jsonb)', 'execute')
  and not has_function_privilege('authenticated', 'public.course_subscription_of_user(uuid)', 'execute')
  and not has_function_privilege('anon', 'public.my_course_subscription()', 'execute')
  and has_function_privilege('authenticated', 'public.my_course_subscription()', 'execute')
  and not has_function_privilege('service_role', 'public.my_course_subscription()', 'execute'),
  'P8. Ni anon ni authenticated debían ejecutar las funciones del servidor');
select pg_temp.expect(
  not has_function_privilege('anon', 'public.course_plan_grace()', 'execute')
  and not has_function_privilege('authenticated', 'public.course_plan_grace()', 'execute')
  and not has_function_privilege('service_role', 'public.course_plan_grace()', 'execute')
  and not has_function_privilege('authenticated', 'public.course_plans_enabled()', 'execute')
  and not has_function_privilege('service_role', 'public.course_subscription_ensure(text, uuid, text, text)', 'execute')
  and not has_function_privilege('authenticated', 'public.course_subscription_invoices_append_only()', 'execute')
  and not has_function_privilege('service_role', 'public.course_subscription_invoices_append_only()', 'execute'),
  'P8. Las ayudas internas y el disparador no debía ejecutarlos nadie');
select pg_temp.expect(
  not has_table_privilege('anon', 'public.course_subscriptions', 'select,insert,update,delete')
  and not has_table_privilege('authenticated', 'public.course_subscriptions', 'select,insert,update,delete')
  and not has_table_privilege('authenticated', 'public.course_subscription_invoices', 'select,insert,update,delete')
  and not has_table_privilege('authenticated', 'public.plan_scopes', 'select,insert,update,delete')
  and not has_table_privilege('authenticated', 'public.course_subscription_incidents', 'select,insert,update,delete')
  and (select relrowsecurity from pg_class where oid = 'public.course_subscription_incidents'::regclass)
  and (select relrowsecurity from pg_class where oid = 'public.course_subscriptions'::regclass)
  and (select relrowsecurity from pg_class where oid = 'public.course_subscription_invoices'::regclass)
  and (select relrowsecurity from pg_class where oid = 'public.plan_scopes'::regclass),
  'P8. Las tablas de suscripción no debían tener permisos para la API y sí seguridad por fila');
-- Con la llave de servicio el trabajo completo funciona
savepoint sp8;
select pg_temp.prices();
set local role service_role;
select pg_temp.expect(
  public.course_subscription_open('sub_b3svc', pg_temp.id('u1'), 'plus', 'cus_b3test', 'evt_b3_s1', '{}'::jsonb) ->> 'status' = 'opened',
  'P8. La llave de servicio debía poder abrir');
select pg_temp.expect(
  public.course_subscription_paid('sub_b3svc', 'in_b3svc1', 19900, 'mxn', now(), now() + interval '30 days', now(), null, null, null, 'evt_b3_s2', '{}'::jsonb, 'price_b3plus', null) ->> 'status' = 'granted',
  'P8. La llave de servicio debía poder cobrar');
select pg_temp.expect(
  public.course_subscription_exists('sub_b3svc')
  and (public.course_subscription_of_user(pg_temp.id('u1')) ->> 'status') = 'active',
  'P8. La llave de servicio debía poder leer la suscripción');
select pg_temp.expect(
  public.course_subscription_sync('sub_b3svc', 'ended', null, null, false, now(), null, null, null, 'evt_b3_s3', '{}'::jsonb) ->> 'status' = 'ended',
  'P8. La llave de servicio debía poder terminar');
reset role;
rollback to savepoint sp8;

rollback;
\echo 'TODAS LAS PRUEBAS DE SUSCRIPCIONES PASARON'
