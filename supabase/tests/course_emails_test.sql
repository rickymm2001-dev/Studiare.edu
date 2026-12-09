-- Pruebas de los correos de compra de M3 (migración 20261222000001_course_emails.sql). Corre sobre la misma base
-- que las demás, con usuarios y catálogo propios (prefijo d3). Los montos son datos de prueba de esta
-- transacción, no precios reales. Todo corre dentro de una transacción que se deshace, y deja el interruptor de
-- correos como estaba
--   M1  con el envío apagado no se encola nada y el pago y el acceso quedan igual
--   M2  con el envío prendido, una compra deja un solo correo con los datos de la orden, aunque el aviso se repita
--   M3  la ficha de OXXO y los datos de SPEI dejan un solo correo pendiente. La tarjeta y lo ya pagado, ninguno
--   M4  un fallo del correo no rompe el pago ni el acceso
--   M5  los accesos que no son de una compra no encolan, y un tipo en pausa tampoco
--   M6  permisos de las funciones y tipos sembrados
--   M7  las cuentas migradas que aún no tienen contraseña
\set ON_ERROR_STOP on

create or replace function pg_temp.id(k text) returns uuid language plpgsql immutable as $$
declare
  v text := '{
    "in1": "d3000000-0000-0000-0000-0000000000b1",
    "u1": "d3000000-0000-0000-0000-0000000000c1", "u2": "d3000000-0000-0000-0000-0000000000c2",
    "u3": "d3000000-0000-0000-0000-0000000000c3", "u4": "d3000000-0000-0000-0000-0000000000c4",
    "S1": "d3100000-0000-0000-0000-000000000001", "B1": "d3200000-0000-0000-0000-000000000001",
    "L1": "d3300000-0000-0000-0000-000000000001", "L2": "d3300000-0000-0000-0000-000000000002",
    "L3": "d3300000-0000-0000-0000-000000000003",
    "P1": "d3400000-0000-0000-0000-000000000001", "P2": "d3400000-0000-0000-0000-000000000002",
    "P3": "d3400000-0000-0000-0000-000000000003",
    "PR1": "d3500000-0000-0000-0000-000000000001", "PR2": "d3500000-0000-0000-0000-000000000002",
    "PR3": "d3500000-0000-0000-0000-000000000003"
  }';
begin
  if v::jsonb ->> k is null then raise exception 'Llave de prueba desconocida %', k; end if;
  return (v::jsonb ->> k)::uuid;
end $$;

create or replace function pg_temp.expect(ok boolean, msg text) returns void language plpgsql as $$
begin
  if not coalesce(ok, false) then raise exception 'FALLA %', msg; end if;
end $$;

create or replace function pg_temp.n(q text) returns bigint language plpgsql as $$
declare
  v bigint;
begin
  execute q into v;
  return v;
end $$;

-- Cuántos correos de un tipo hay en la cola para una orden
create or replace function pg_temp.mails(k text, o uuid) returns bigint language sql as $$
  select count(*) from public.email_outbox where kind = k and dedupe_key like '%:' || o::text
$$;

-- Abre una orden, la liga a una sesión de Stripe y la liquida, como lo haría el webhook
create or replace function pg_temp.open(u text, p text, m text) returns uuid language plpgsql as $$
begin
  return (public.open_course_order(pg_temp.id(u), pg_temp.id(p), m) ->> 'order_id')::uuid;
end $$;

create or replace function pg_temp.settle(o uuid, cents bigint, intent text, ev text default null)
returns jsonb language sql as $$
  select public.settle_course_order(o, null, intent, cents, 'mxn', ev,
    case when ev is null then null else jsonb_build_object('id', ev) end)
$$;

-- ===================================================================== Preparación
begin;
insert into auth.users (id, email, raw_user_meta_data) values
  (pg_temp.id('in1'), 'd3-instructor@x.mx', '{"alias":"D3 Instructor"}'),
  (pg_temp.id('u1'), 'd3-alumno1@x.mx', '{"alias":"D3 Alumno 1"}'),
  (pg_temp.id('u2'), 'd3-alumno2@x.mx', '{"alias":"D3 Alumno 2"}'),
  (pg_temp.id('u3'), 'd3-alumno3@x.mx', '{"alias":"D3 Alumno 3"}'),
  (pg_temp.id('u4'), 'd3-alumno4@x.mx', '{"alias":"D3 Alumno 4"}');
update public.user_roles set role = 'instructor' where user_id = pg_temp.id('in1');
insert into public.subjects (id, slug, title, instructor_id, status, position) values
  (pg_temp.id('S1'), 'd3-anatomia', 'D3 Anatomía', pg_temp.id('in1'), 'published', 1);
insert into public.blocks (id, subject_id, slug, title, status, position) values
  (pg_temp.id('B1'), pg_temp.id('S1'), 'd3-torax', 'D3 Tórax', 'published', 1);
insert into public.lessons (id, block_id, title, status, position) values
  (pg_temp.id('L1'), pg_temp.id('B1'), 'D3 Mediastino con arroba @ rara', 'published', 1),
  (pg_temp.id('L2'), pg_temp.id('B1'), 'D3 Faringe', 'published', 2),
  (pg_temp.id('L3'), pg_temp.id('B1'), 'D3 Tráquea', 'published', 3);
insert into public.products (id, kind, lesson_id, block_id, subject_id, plan, access_months, visible) values
  (pg_temp.id('P1'), 'lesson', pg_temp.id('L1'), null, null, null, 12, true),
  (pg_temp.id('P2'), 'lesson', pg_temp.id('L2'), null, null, null, 12, true),
  (pg_temp.id('P3'), 'lesson', pg_temp.id('L3'), null, null, null, 12, true);
insert into public.product_prices (id, product_id, amount_mxn, billing) values
  (pg_temp.id('PR1'), pg_temp.id('P1'), 120.00, 'one_time');
insert into public.product_prices (id, product_id, amount_mxn, billing) values
  (pg_temp.id('PR2'), pg_temp.id('P2'), 250.50, 'one_time');
insert into public.product_prices (id, product_id, amount_mxn, billing) values
  (pg_temp.id('PR3'), pg_temp.id('P3'), 80.00, 'one_time');
delete from public.email_outbox
  where recipient_user in (pg_temp.id('u1'), pg_temp.id('u2'), pg_temp.id('u3'), pg_temp.id('u4'));

-- ===================================================================== M1. Envío apagado
update public.platform_settings set value = '{"enabled":false,"paused":[]}'::jsonb where key = 'email_delivery';
do $$
declare
  o uuid := pg_temp.open('u1', 'P1', 'card');
  r jsonb;
begin
  r := pg_temp.settle(o, 12000, 'pi_d3_off');
  perform pg_temp.expect(r ->> 'status' = 'paid' and r ->> 'grant_state' = 'granted',
    'M1. El pago debía quedar pagado y con acceso aunque el envío esté apagado');
  perform pg_temp.expect(pg_temp.mails('course_purchase', o) = 0,
    'M1. Con el envío apagado no debía encolarse ningún correo de compra');
  perform pg_temp.expect(
    (select count(*) from public.access_grants where order_id = o and source = 'purchase') = 1,
    'M1. El acceso debía existir');
end $$;

-- ===================================================================== M2. Compra confirmada
update public.platform_settings set value = '{"enabled":true,"paused":[]}'::jsonb where key = 'email_delivery';
do $$
declare
  o uuid := pg_temp.open('u2', 'P2', 'card');
  g public.access_grants%rowtype;
  m public.email_outbox%rowtype;
  r jsonb;
begin
  r := pg_temp.settle(o, 25050, 'pi_d3_on', 'evt_d3_1');
  perform pg_temp.expect(r ->> 'status' = 'paid', 'M2. La compra debía quedar pagada');
  select * into g from public.access_grants where order_id = o and source = 'purchase';
  select * into m from public.email_outbox where kind = 'course_purchase' and dedupe_key = 'course_purchase:' || o::text;
  perform pg_temp.expect(
    m.id is not null and m.recipient_user = pg_temp.id('u2') and m.status = 'queued',
    'M2. La compra debía dejar un correo en la cola para el alumno');
  perform pg_temp.expect(
    m.data ->> 'title' = 'D3 Faringe' and (m.data ->> 'amountMxn')::numeric = 250.50
    and (m.data ->> 'accessEnd')::timestamptz = g.ends_at and m.data ->> 'orderId' = o::text,
    'M2. El correo debía llevar el título, el monto de la orden y el fin del acceso');
  perform pg_temp.expect(strpos(m.data::text, '@') = 0, 'M2. La cola no debía llevar arrobas');
  -- El aviso repetido, con otro id de evento o con el mismo, no manda un segundo correo
  perform pg_temp.settle(o, 25050, 'pi_d3_on', 'evt_d3_1');
  perform pg_temp.settle(o, 25050, 'pi_d3_on', 'evt_d3_2');
  perform pg_temp.settle(o, 25050, 'pi_d3_on');
  perform pg_temp.expect(pg_temp.mails('course_purchase', o) = 1,
    'M2. Un aviso repetido no debía encolar otro correo');
end $$;
-- El título con una arroba sale limpio
do $$
declare
  o uuid := pg_temp.open('u3', 'P1', 'card');
begin
  perform pg_temp.settle(o, 12000, 'pi_d3_title');
  perform pg_temp.expect(
    (select data ->> 'title' from public.email_outbox where dedupe_key = 'course_purchase:' || o::text)
      = 'D3 Mediastino con arroba rara',
    'M2. El título debía salir sin arroba y en una línea');
end $$;

-- ===================================================================== M3. Ficha de OXXO y SPEI
do $$
declare
  o uuid := pg_temp.open('u4', 'P3', 'oxxo');
  p uuid;
  m public.email_outbox%rowtype;
begin
  perform public.attach_checkout_session(o, 'cs_test_d3oxxo', now() + interval '3 days');
  perform pg_temp.expect(public.enqueue_course_pending_email(o), 'M3. La ficha debía encolar su correo');
  select * into m from public.email_outbox where kind = 'course_payment_pending' and dedupe_key like '%:' || o::text;
  perform pg_temp.expect(
    m.recipient_user = pg_temp.id('u4') and m.data ->> 'method' = 'oxxo' and m.data ->> 'title' = 'D3 Tráquea'
    and (m.data ->> 'amountMxn')::numeric = 80 and m.data ->> 'orderId' = o::text
    and m.data ->> 'expiresAt' is not null,
    'M3. El correo debía llevar método, título, monto, orden y vencimiento');
  perform pg_temp.expect(not public.enqueue_course_pending_email(o) and pg_temp.mails('course_payment_pending', o) = 1,
    'M3. El aviso repetido no debía encolar otro correo');
  -- Ya pagada, el pendiente no se encola otra vez ni uno nuevo
  perform pg_temp.settle(o, 8000, 'pi_d3_oxxo');
  perform pg_temp.expect(not public.enqueue_course_pending_email(o), 'M3. Una orden pagada no es pendiente');
  perform pg_temp.expect(pg_temp.mails('course_purchase', o) = 1, 'M3. El pago de la ficha debía dejar su correo de compra');
  -- Una orden con tarjeta no tiene ficha
  p := pg_temp.open('u1', 'P2', 'card');
  perform pg_temp.expect(not public.enqueue_course_pending_email(p) and pg_temp.mails('course_payment_pending', p) = 0,
    'M3. Con tarjeta no hay correo de ficha');
  -- SPEI no trae vencimiento
  perform pg_temp.expect(public.enqueue_course_pending_email(
    (select o2 from (select pg_temp.open('u3', 'P2', 'spei') as o2) x)),
    'M3. SPEI debía encolar su correo');
  perform pg_temp.expect(
    (select data -> 'expiresAt' from public.email_outbox
       where kind = 'course_payment_pending' and recipient_user = pg_temp.id('u3')) = 'null'::jsonb,
    'M3. SPEI no lleva fecha límite');
  perform pg_temp.expect(
    (select count(*) from public.email_outbox where kind = 'course_payment_pending' and data::text ~* 'clabe|referencia|reference') = 0,
    'M3. La cola no debía guardar referencias bancarias');
  -- Una orden que no existe se avisa igual que en el resto de B1
  begin
    perform public.enqueue_course_pending_email(gen_random_uuid());
    raise exception 'FALLA M3. Una orden inexistente debía lanzar 22023';
  exception when sqlstate '22023' then null; end;
end $$;

-- ===================================================================== M4. Un fallo del correo no rompe el pago
create or replace function public.d3_break_outbox() returns trigger language plpgsql as $$
begin raise exception 'cola rota a propósito'; end $$;
create trigger d3_break before insert on public.email_outbox for each row execute function public.d3_break_outbox();
do $$
declare
  o uuid := pg_temp.open('u1', 'P3', 'card');
  r jsonb;
begin
  r := pg_temp.settle(o, 8000, 'pi_d3_broken');
  perform pg_temp.expect(r ->> 'status' = 'paid' and r ->> 'grant_state' = 'granted',
    'M4. Con la cola rota el pago debía seguir pagado y con acceso');
  perform pg_temp.expect(
    (select status from public.orders where id = o) = 'paid'
    and (select count(*) from public.access_grants where order_id = o and source = 'purchase') = 1
    and (select count(*) from public.payments where order_id = o) = 1
    and pg_temp.mails('course_purchase', o) = 0,
    'M4. La orden, el acceso y el cobro debían quedar y el correo no');
  -- Lo mismo con la ficha pendiente
  o := pg_temp.open('u2', 'P3', 'oxxo');
  perform pg_temp.expect(not public.enqueue_course_pending_email(o), 'M4. Con la cola rota la ficha no debía lanzar');
end $$;
drop trigger d3_break on public.email_outbox;

-- ===================================================================== M5. Lo que no es una compra, y el tipo en pausa
do $$
declare
  before_n bigint := (select count(*) from public.email_outbox);
  o uuid;
begin
  insert into public.access_grants (user_id, scope, lesson_id, ends_at, source, note)
    values (pg_temp.id('u3'), 'lesson', pg_temp.id('L2'), now() + interval '1 year', 'migration', 'prueba d3');
  perform pg_temp.expect((select count(*) from public.email_outbox) = before_n,
    'M5. Un acceso de migración no debía encolar correos');
  -- Con el tipo en pausa tampoco se encola
  update public.platform_settings set value = '{"enabled":true,"paused":["course_purchase","course_payment_pending"]}'::jsonb
    where key = 'email_delivery';
  o := pg_temp.open('u4', 'P2', 'card');
  perform pg_temp.settle(o, 25050, 'pi_d3_paused');
  perform pg_temp.expect(pg_temp.mails('course_purchase', o) = 0, 'M5. Un tipo en pausa no debía encolarse');
  perform pg_temp.expect(
    not public.enqueue_course_pending_email(pg_temp.open('u2', 'P1', 'oxxo')),
    'M5. La ficha en pausa no debía encolarse');
end $$;

-- ===================================================================== M6. Permisos y tipos
select pg_temp.expect(
  (select count(*) from public.email_kinds where kind in ('course_purchase', 'course_payment_pending', 'migration_welcome')) = 3,
  'M6. Faltan los tres tipos de correo de M3');
select pg_temp.expect(
  has_function_privilege('service_role', 'public.enqueue_course_pending_email(uuid)', 'execute')
  and not has_function_privilege('authenticated', 'public.enqueue_course_pending_email(uuid)', 'execute')
  and not has_function_privilege('anon', 'public.enqueue_course_pending_email(uuid)', 'execute')
  and not has_function_privilege('service_role', 'public.access_grant_purchase_email()', 'execute')
  and not has_function_privilege('authenticated', 'public.course_email_title(uuid)', 'execute'),
  'M6. Solo el servidor encola el correo pendiente y el disparador no se llama desde la API');

-- ===================================================================== M7. Migradas sin contraseña
-- En Supabase la columna ya existe. El doble de las pruebas no la trae, y esta transacción se deshace
alter table auth.users add column if not exists encrypted_password text;
do $$
declare
  listed uuid[];
begin
  -- u1 migrada sin contraseña, u2 migrada con contraseña, u3 sin acceso de migración, u4 migrada con el acceso quitado
  insert into public.access_grants (user_id, scope, lesson_id, ends_at, source, note) values
    (pg_temp.id('u1'), 'lesson', pg_temp.id('L1'), now() + interval '1 year', 'migration', 'prueba d3'),
    (pg_temp.id('u2'), 'lesson', pg_temp.id('L3'), now() + interval '1 year', 'migration', 'prueba d3');
  insert into public.access_grants (user_id, scope, lesson_id, ends_at, source, note, revoked_at, revoke_reason) values
    (pg_temp.id('u4'), 'lesson', pg_temp.id('L1'), now() + interval '1 year', 'migration', 'prueba d3', now(), 'admin');
  update auth.users set encrypted_password = '' where id in (pg_temp.id('u1'), pg_temp.id('u3'), pg_temp.id('u4'));
  update auth.users set encrypted_password = '$2a$10$hashdeprueba' where id = pg_temp.id('u2');
  select array_agg(user_id) into listed from public.migration_accounts_without_password()
    where user_id in (pg_temp.id('u1'), pg_temp.id('u2'), pg_temp.id('u3'), pg_temp.id('u4'));
  perform pg_temp.expect(listed = array[pg_temp.id('u1')],
    'M7. Solo la cuenta migrada sin contraseña y con acceso vigente debía salir');
  perform pg_temp.expect(
    (select email from public.migration_accounts_without_password() where user_id = pg_temp.id('u1')) = 'd3-alumno1@x.mx',
    'M7. Debía traer el correo de la cuenta');
  perform pg_temp.expect(
    has_function_privilege('service_role', 'public.migration_accounts_without_password()', 'execute')
    and not has_function_privilege('authenticated', 'public.migration_accounts_without_password()', 'execute')
    and not has_function_privilege('anon', 'public.migration_accounts_without_password()', 'execute'),
    'M7. Solo el servidor lee las cuentas migradas');
end $$;
rollback;
