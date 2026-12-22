-- Pruebas de los cobros por atender, los correos fallidos y los huecos de la bitácora del admin (migración
-- 20270122000002_admin_money_attention.sql). Corre sobre la misma base que las demás, con usuarios y catálogo propios
-- (prefijo 4a) y dentro de una sola transacción que se deshace al final. Los montos son datos de prueba de esta
-- transacción, no precios reales. Las pruebas de antes dejan compras e incidentes, así que todo se busca por los ids
-- de aquí. Prueba
--   P1  forma y permisos de cada función, y que las ayudas no se ejecutan por la API
--   P2  los tipos nuevos de la bitácora y las formas nuevas de cerrar un cobro
--   A1  un pago con otro monto deja su incidente, su aviso y a la alumna sin acceso. Un pago tardío no deja aviso
--   A2  la lista nueva trae lo comprado, la pasarela, lo que entró, lo esperado y la cuenta. La de antes no cambia
--   A3  dar el acceso. Nota obligatoria, acceso a mano por los meses de la compra, la orden sigue sin pagar, sin
--       payments ni libros, incidente cerrado, aviso atendido y renglón en la bitácora. Una sola vez
--   B1  una compra del carrito. Da los accesos que faltan y se salta el que ya tiene
--   C1  un cobro que ya era de otra orden deja su aviso y se cierra como devuelto por fuera, sin dar acceso
--   C2  el mismo choque en una compra del carrito dice el total de la compra, no el precio de su primera orden
--   D1  un carrito de Mercado Pago sale con su pasarela y se descarta con motivo
--   E1  un pago tardío a una orden vencida también puede recibir su acceso, y la orden no revive
--   F1  no se da acceso a una compra ya pagada ni a un contenido sin publicar, y no queda nada escrito
--   G1  los correos fallidos, sin direcciones ni contenido, y volver a poner uno en la cola con su renglón
--   H1  quitar un registro de la lista de espera deja renglón, sin nombre ni correo
--   I1  publicar, apartar y borrar una reseña de exalumno dejan renglón, solo si algo cambió
\set ON_ERROR_STOP on

create or replace function pg_temp.id(k text) returns uuid language plpgsql immutable as $$
declare
  v text := '{
    "adm": "4a000000-0000-0000-0000-0000000000a1", "in1": "4a000000-0000-0000-0000-0000000000b1",
    "u1": "4a000000-0000-0000-0000-0000000000c1", "u2": "4a000000-0000-0000-0000-0000000000c2",
    "u3": "4a000000-0000-0000-0000-0000000000c3", "u4": "4a000000-0000-0000-0000-0000000000c4",
    "u5": "4a000000-0000-0000-0000-0000000000c5", "u6": "4a000000-0000-0000-0000-0000000000c6",
    "u7": "4a000000-0000-0000-0000-0000000000c7", "u8": "4a000000-0000-0000-0000-0000000000c8",
    "u9": "4a000000-0000-0000-0000-0000000000c9",
    "S1": "4a100000-0000-0000-0000-000000000001", "S2": "4a100000-0000-0000-0000-000000000002",
    "B1": "4a200000-0000-0000-0000-000000000001", "B2": "4a200000-0000-0000-0000-000000000002",
    "L1": "4a300000-0000-0000-0000-000000000001", "L2": "4a300000-0000-0000-0000-000000000002",
    "L3": "4a300000-0000-0000-0000-000000000003",
    "PL1": "4a400000-0000-0000-0000-000000000001", "PL2": "4a400000-0000-0000-0000-000000000002",
    "PL3": "4a400000-0000-0000-0000-000000000003", "PB2": "4a400000-0000-0000-0000-000000000004",
    "UP1": "4a500000-0000-0000-0000-000000000001", "W1": "4a600000-0000-0000-0000-000000000001",
    "R1": "4a700000-0000-0000-0000-000000000001",
    "M1": "4a800000-0000-0000-0000-000000000001", "M2": "4a800000-0000-0000-0000-000000000002",
    "M3": "4a800000-0000-0000-0000-000000000003"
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

create or replace function pg_temp.state_as(k text, stmt text) returns text language plpgsql as $$
declare
  v text;
begin
  perform pg_temp.as_user(k);
  v := pg_temp.state(stmt);
  execute 'reset role';
  return v;
end $$;

-- Corre como el admin una llamada que devuelve un jsonb y regresa al dueño de la base. La lectura de lo que dejó va
-- siempre en otra sentencia, ya como dueño
create or replace function pg_temp.adm(stmt text) returns jsonb language plpgsql as $$
declare
  v jsonb;
begin
  perform pg_temp.as_user('adm');
  execute stmt into v;
  execute 'reset role';
  return v;
end $$;

-- El renglón de un cobro en la lista nueva, como lo ve el admin. null si no sale
create or replace function pg_temp.attention(p_incident bigint) returns jsonb language plpgsql as $$
declare
  v jsonb;
begin
  perform pg_temp.as_user('adm');
  select to_jsonb(x) into v from public.admin_money_attention() x where x.incident_id = p_incident;
  execute 'reset role';
  return v;
end $$;

-- El incidente de un tipo de una orden. Se llama como dueño de la base
create or replace function pg_temp.incident(p_order uuid, p_kind text) returns bigint language sql as $$
  select i.id from public.order_incidents i where i.order_id = p_order and i.kind = p_kind
$$;

-- Los avisos de un tipo sobre una cuenta, abiertos o no
create or replace function pg_temp.alerts(p_user text, p_kind text) returns bigint language sql as $$
  select count(*) from public.admin_alerts a where a.user_id = pg_temp.id(p_user) and a.kind = p_kind
$$;

-- Los renglones de la bitácora de una acción sobre un destino
create or replace function pg_temp.logged(p_action text, p_target text) returns bigint language sql as $$
  select count(*) from public.admin_course_actions a where a.action = p_action and a.target_id = p_target
$$;

begin;

-- ===================================================================== P1. Forma y permisos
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
      and p.proname in ('order_incident_alert', 'order_incident_alert_attend', 'admin_money_attention',
        'admin_resolve_money_incident', 'admin_close_money_incident_by_transfer', 'admin_grant_incident_access',
        'admin_failed_emails', 'admin_requeue_email', 'admin_remove_waitlist_entry',
        'admin_set_alumni_review_status', 'admin_remove_alumni_review')
  loop
    n := n + 1;
    if r.proacl is null or exists (select 1 from aclexplode(r.proacl) a where a.grantee = 0) then
      raise exception 'FALLA P1. public puede ejecutar %', r.f;
    end if;
    if not r.prosecdef or not r.pinned then
      raise exception 'FALLA P1. % no es security definer con search_path fijo', r.f;
    end if;
  end loop;
  if n <> 11 then raise exception 'FALLA P1. Se esperaban 11 funciones y hay %', n; end if;
end $$;

select pg_temp.expect(
  not has_function_privilege('anon', 'public.admin_money_attention()', 'execute')
  and not has_function_privilege('anon', 'public.admin_grant_incident_access(bigint, text)', 'execute')
  and not has_function_privilege('anon', 'public.admin_close_money_incident_by_transfer(bigint, text)', 'execute')
  and not has_function_privilege('anon', 'public.admin_failed_emails(integer)', 'execute')
  and not has_function_privilege('anon', 'public.admin_requeue_email(uuid)', 'execute')
  and has_function_privilege('authenticated', 'public.admin_money_attention()', 'execute')
  and has_function_privilege('authenticated', 'public.admin_grant_incident_access(bigint, text)', 'execute')
  and has_function_privilege('authenticated', 'public.admin_requeue_email(uuid)', 'execute'),
  'P1. Las funciones del panel son solo para quien tiene sesión');
select pg_temp.expect(
  not has_function_privilege('authenticated', 'public.order_incident_alert()', 'execute')
  and not has_function_privilege('service_role', 'public.order_incident_alert()', 'execute')
  and not has_function_privilege('authenticated', 'public.order_incident_alert_attend(bigint, uuid)', 'execute')
  and not has_function_privilege('authenticated', 'public.order_incident_cents(text)', 'execute'),
  'P1. El disparador y las ayudas no se ejecutan por la API');
select pg_temp.expect(
  (select count(*) from pg_trigger t where t.tgrelid = 'public.order_incidents'::regclass
     and t.tgname = 'order_incidents_alert' and not t.tgisinternal) = 1,
  'P1. Falta el disparador del aviso en order_incidents');

insert into auth.users (id, email, raw_user_meta_data) values
  (pg_temp.id('adm'), '4a-admin@x.mx', '{"alias":"4A Admin"}'),
  (pg_temp.id('in1'), '4a-instructor@x.mx', '{"alias":"4A Instructor"}'),
  (pg_temp.id('u1'), '4a-alumno1@x.mx', '{"alias":"4A Alumno 1"}'),
  (pg_temp.id('u2'), '4a-alumno2@x.mx', '{"alias":"4A Alumno 2"}'),
  (pg_temp.id('u3'), '4a-alumno3@x.mx', '{"alias":"4A Alumno 3"}'),
  (pg_temp.id('u4'), '4a-alumno4@x.mx', '{"alias":"4A Alumno 4"}'),
  (pg_temp.id('u5'), '4a-alumno5@x.mx', '{"alias":"4A Alumno 5"}'),
  (pg_temp.id('u6'), '4a-alumno6@x.mx', '{"alias":"4A Alumno 6"}'),
  (pg_temp.id('u7'), '4a-alumno7@x.mx', '{"alias":"4A Alumno 7"}'),
  (pg_temp.id('u8'), '4a-alumno8@x.mx', '{"alias":"4A Alumno 8"}'),
  (pg_temp.id('u9'), '4a-alumno9@x.mx', '{"alias":"4A Alumno 9"}');
update public.user_roles set role = 'admin' where user_id = pg_temp.id('adm');
update public.user_roles set role = 'instructor' where user_id = pg_temp.id('in1');

do $$
declare
  calls text[] := array[
    $q$select * from public.admin_money_attention()$q$,
    $q$select public.admin_resolve_money_incident(1, 'nota de prueba')$q$,
    $q$select public.admin_close_money_incident_by_transfer(1, 'nota de prueba')$q$,
    $q$select public.admin_grant_incident_access(1, 'nota de prueba')$q$,
    $q$select * from public.admin_failed_emails(10)$q$,
    $q$select public.admin_requeue_email(gen_random_uuid())$q$,
    $q$select public.admin_remove_waitlist_entry(gen_random_uuid())$q$,
    $q$select public.admin_set_alumni_review_status(gen_random_uuid(), 'published')$q$,
    $q$select public.admin_remove_alumni_review(gen_random_uuid())$q$
  ];
  c text;
  k text;
  r text;
  before_n bigint := (select count(*) from public.admin_course_actions);
begin
  foreach k in array array['u1', 'in1'] loop
    foreach c in array calls loop
      r := pg_temp.state_as(k, c);
      perform pg_temp.expect(r = '42501', format('P1. %s debía recibir 42501 en %s y recibió %s', k, c, r));
    end loop;
  end loop;
  perform pg_temp.as_no_session();
  foreach c in array calls loop
    r := pg_temp.state(c);
    perform pg_temp.expect(r = '28000', format('P1. Sin usuario debía recibir 28000 en %s y recibió %s', c, r));
  end loop;
  execute 'reset role';
  perform pg_temp.as_anon();
  foreach c in array calls loop
    r := pg_temp.state(c);
    perform pg_temp.expect(r = '42501', format('P1. anon debía recibir 42501 en %s y recibió %s', c, r));
  end loop;
  execute 'reset role';
  foreach c in array array[
    $q$select public.order_incident_alert_attend(1, gen_random_uuid())$q$,
    $q$select public.order_incident_cents('1')$q$
  ] loop
    r := pg_temp.state_as('adm', c);
    perform pg_temp.expect(r = '42501', format('P1. La ayuda %s no debe ejecutarse por la API, %s', c, r));
  end loop;
  perform pg_temp.expect((select count(*) from public.admin_course_actions) = before_n,
    'P1. Una llamada rechazada dejó renglones en la bitácora');
end $$;

-- ===================================================================== P2. Bitácora y formas de cerrar
select pg_temp.expect(
  (select pg_get_constraintdef(oid) like '%''email_requeued''%'
     and pg_get_constraintdef(oid) like '%''upcoming_waitlist_removed''%'
     and pg_get_constraintdef(oid) like '%''review_alumni_published''%'
     and pg_get_constraintdef(oid) like '%''review_alumni_hidden''%'
     and pg_get_constraintdef(oid) like '%''review_alumni_pending''%'
     and pg_get_constraintdef(oid) like '%''review_alumni_removed''%'
     and pg_get_constraintdef(oid) like '%''access_granted''%'
     and pg_get_constraintdef(oid) like '%''feature_flag_set''%'
     and pg_get_constraintdef(oid) like '%''user_deleted''%'
     and pg_get_constraintdef(oid) like '%''alert_attended''%'
   from pg_constraint where conrelid = 'public.admin_course_actions'::regclass
     and conname = 'admin_course_actions_action_check'),
  'P2. El CHECK de la bitácora perdió tipos o no sumó los nuevos');
select pg_temp.expect(
  (select count(*) from pg_constraint where conrelid = 'public.order_incident_resolutions'::regclass
     and contype = 'c' and pg_get_constraintdef(oid) like '%''refunded''%') = 1
  and (select pg_get_constraintdef(oid) like '%''dismissed''%' and pg_get_constraintdef(oid) like '%''access_granted''%'
         and pg_get_constraintdef(oid) like '%''transfer_refunded''%'
       from pg_constraint where conrelid = 'public.order_incident_resolutions'::regclass
         and conname = 'order_incident_resolutions_kind_check')
  -- La regla de que descartar pide nota sigue en su lugar
  and (select count(*) from pg_constraint where conrelid = 'public.order_incident_resolutions'::regclass
     and contype = 'c' and pg_get_constraintdef(oid) like '%''dismissed''%'
     and pg_get_constraintdef(oid) like '%btrim%') = 1,
  'P2. Las formas de cerrar un cobro no quedaron como se esperaba');
select pg_temp.expect(
  public.order_incident_cents('9900') = 9900 and public.order_incident_cents(null) is null
  and public.order_incident_cents('-5') is null and public.order_incident_cents('12.5') is null
  and public.order_incident_cents('') is null,
  'P2. order_incident_cents debía leer solo enteros sin signo');
select pg_temp.expect(
  public.admin_action_group('upcoming_waitlist_removed') = 'content'
  and public.admin_action_group('review_alumni_published') = 'content'
  and public.admin_action_group('review_alumni_removed') = 'content'
  and public.admin_action_group('email_requeued') = 'other',
  'P2. Los tipos nuevos debían caer en su grupo de la bitácora global');

-- ===================================================================== Preparación, como dueño de la base
insert into public.subjects (id, slug, title, instructor_id, status, position) values
  (pg_temp.id('S1'), '4a-materia-1', '4A Materia Uno', pg_temp.id('in1'), 'published', 1),
  (pg_temp.id('S2'), '4a-materia-2', '4A Materia Dos', pg_temp.id('in1'), 'published', 2);
insert into public.blocks (id, subject_id, slug, title, status, position) values
  (pg_temp.id('B1'), pg_temp.id('S1'), '4a-bloque-1', '4A Bloque Uno', 'published', 1),
  (pg_temp.id('B2'), pg_temp.id('S2'), '4a-bloque-2', '4A Bloque Dos', 'published', 1);
insert into public.lessons (id, block_id, title, status, position) values
  (pg_temp.id('L1'), pg_temp.id('B1'), '4A Clase Uno', 'published', 1),
  (pg_temp.id('L2'), pg_temp.id('B1'), '4A Clase Dos', 'published', 2),
  (pg_temp.id('L3'), pg_temp.id('B1'), '4A Clase Tres', 'published', 3);
insert into public.products (id, kind, lesson_id, block_id, subject_id, plan, access_months, visible) values
  (pg_temp.id('PL1'), 'lesson', pg_temp.id('L1'), null, null, null, 12, true),
  (pg_temp.id('PL2'), 'lesson', pg_temp.id('L2'), null, null, null, 12, true),
  (pg_temp.id('PL3'), 'lesson', pg_temp.id('L3'), null, null, null, 3, true),
  (pg_temp.id('PB2'), 'block', null, pg_temp.id('B2'), null, null, 6, true);
insert into public.product_prices (product_id, amount_mxn, billing) values (pg_temp.id('PL1'), 100.00, 'one_time');
insert into public.product_prices (product_id, amount_mxn, billing) values (pg_temp.id('PL2'), 200.00, 'one_time');
insert into public.product_prices (product_id, amount_mxn, billing) values (pg_temp.id('PL3'), 150.00, 'one_time');
insert into public.product_prices (product_id, amount_mxn, billing) values (pg_temp.id('PB2'), 300.00, 'one_time');
-- Mercado Pago prendido para la compra de D1, como lo deja el admin. Se deshace con la transacción
insert into public.platform_settings (key, value) values ('feature_flags', '{"courseMercadoPago": true}'::jsonb)
  on conflict (key) do update
    set value = public.platform_settings.value || '{"courseMercadoPago": true}'::jsonb;

-- Las órdenes y los incidentes de cada caso. Los ids quedan aquí, y el rol authenticated puede leerlos
create temp table t (k text primary key, o uuid, i bigint);
grant select on t to authenticated;

-- ===================================================================== A1. Un pago con otro monto
do $$
declare
  o uuid;
  r jsonb;
  inc bigint;
begin
  o := (public.open_course_order(pg_temp.id('u1'), pg_temp.id('PL1'), 'card') ->> 'order_id')::uuid;
  perform pg_temp.expect(o is not null, 'A1. La orden de u1 no se abrió');
  r := public.settle_course_order(o, now(), 'pi_4a_a1', 9900, 'mxn', 'evt_4a_a1', '{"id":"evt_4a_a1"}');
  perform pg_temp.expect(r ->> 'status' = 'amount_mismatch', 'A1. El pago con otro monto debía contestar amount_mismatch, '
    || r::text);
  inc := pg_temp.incident(o, 'amount_mismatch');
  perform pg_temp.expect(inc is not null, 'A1. Debía existir el incidente');
  insert into t values ('a', o, inc);
  perform pg_temp.expect(
    (select status from public.orders where id = o) = 'pending'
    and (select count(*) from public.access_grants where user_id = pg_temp.id('u1')) = 0,
    'A1. La alumna debía quedar con la orden pendiente y sin acceso');
  perform pg_temp.expect(pg_temp.alerts('u1', 'course_payment_mismatch') = 1,
    'A1. El pago con otro monto debía dejar un aviso al admin');
  perform pg_temp.expect(
    (select a.resolved_at is null and a.detail ->> 'order_id' = o::text and a.detail ->> 'incident_id' = inc::text
       and a.detail::text not like '%@%' and not (a.detail ? 'expected_cents') and not (a.detail ? 'received_cents')
     from public.admin_alerts a where a.user_id = pg_temp.id('u1') and a.kind = 'course_payment_mismatch'),
    'A1. El aviso debía llevar la orden y el incidente, sin montos ni correos');
  -- El mismo aviso de la pasarela repetido no deja otro incidente ni otro aviso
  r := public.settle_course_order(o, now(), 'pi_4a_a1', 9900, 'mxn', 'evt_4a_a1', '{"id":"evt_4a_a1"}');
  perform pg_temp.expect(r ->> 'status' = 'duplicate', 'A1. El mismo aviso repetido debía contestar duplicate');
  perform pg_temp.expect(
    (select count(*) from public.order_incidents where order_id = o) = 1
    and pg_temp.alerts('u1', 'course_payment_mismatch') = 1,
    'A1. Un aviso repetido no debía duplicar el incidente ni el aviso');
end $$;

-- ===================================================================== A2. La lista
do $$
declare
  o uuid := (select t.o from t where t.k = 'a');
  inc bigint := (select t.i from t where t.k = 'a');
  v jsonb;
  n bigint;
begin
  v := pg_temp.attention(inc);
  perform pg_temp.expect(v is not null, 'A2. El pago con otro monto debía salir en la lista nueva');
  perform pg_temp.expect(
    v ->> 'kind' = 'amount_mismatch' and v ->> 'order_id' = o::text and (v ->> 'amount_cents')::bigint = 9900
    and (v ->> 'expected_cents')::bigint = 10000 and v ->> 'payment_intent' = 'pi_4a_a1'
    and v ->> 'title' = '4A Clase Uno' and (v ->> 'items')::integer = 1 and v ->> 'provider' = 'stripe'
    and v ->> 'order_status' = 'pending' and v -> 'checkout_id' = 'null'::jsonb
    and v ->> 'user_id' = pg_temp.id('u1')::text and v ->> 'student_alias' = '4A Alumno 1'
    and v ->> 'student_email' = '4a-alumno1@x.mx',
    'A2. El renglón no trae con qué actuar, ' || v::text);
  -- La lista de antes sigue con sus dos tipos y su forma
  perform pg_temp.as_user('adm');
  select count(*) into n from public.admin_money_incidents() x where x.incident_id = inc;
  execute 'reset role';
  perform pg_temp.expect(n = 0, 'A2. admin_money_incidents no debía cambiar');
end $$;

-- ===================================================================== A3. Dar el acceso
do $$
declare
  o uuid := (select t.o from t where t.k = 'a');
  inc bigint := (select t.i from t where t.k = 'a');
  v jsonb;
  s text;
  ledger bigint := (select count(*) from public.commission_ledger);
  credits bigint := (select count(*) from public.credit_ledger);
  pays bigint := (select count(*) from public.payments);
  updated timestamptz := (select updated_at from public.orders where id = o);
begin
  s := pg_temp.state_as('adm', format('select public.admin_grant_incident_access(%s, %L)', inc, ' x '));
  perform pg_temp.expect(s = '22023', 'A3. Dar el acceso pide una nota, ' || s);
  perform pg_temp.expect((select count(*) from public.access_grants where user_id = pg_temp.id('u1')) = 0,
    'A3. Sin nota no debía darse nada');
  v := pg_temp.adm(format('select public.admin_grant_incident_access(%s, %L)', inc, '  Pagó de menos, revisado en Stripe  '));
  perform pg_temp.expect(v ->> 'ok' = 'true' and (v ->> 'grants')::integer = 1 and (v ->> 'skipped')::integer = 0,
    'A3. Debía dar un acceso, ' || v::text);
  perform pg_temp.expect(
    (select count(*) from public.access_grants g where g.user_id = pg_temp.id('u1')) = 1
    and (select g.scope = 'lesson' and g.lesson_id = pg_temp.id('L1') and g.source = 'manual' and g.order_id is null
           and g.granted_by = pg_temp.id('adm') and g.revoked_at is null
           and g.ends_at = now() + make_interval(months => 12)
           and g.note = 'Cobro por revisar ' || inc::text || '. Pagó de menos, revisado en Stripe'
         from public.access_grants g where g.user_id = pg_temp.id('u1')),
    'A3. El acceso debía ser a mano, a la clase comprada y por los meses de la compra');
  perform pg_temp.expect(
    (select status = 'pending' and paid_at is null and payment_intent_id is null and updated_at = updated
       from public.orders where id = o)
    and (select count(*) from public.payments) = pays
    and (select count(*) from public.payments p where p.order_id = o) = 0
    and (select count(*) from public.commission_ledger) = ledger
    and (select count(*) from public.credit_ledger) = credits,
    'A3. Dar el acceso no debe marcar la orden pagada ni tocar payments, comisiones ni créditos');
  perform pg_temp.expect(
    (select x.kind = 'access_granted' and x.order_id = o and x.resolved_by = pg_temp.id('adm')
       and x.note = 'Pagó de menos, revisado en Stripe'
     from public.order_incident_resolutions x where x.incident_id = inc)
    and (select count(*) from public.course_refund_events e where e.incident_id = inc
           and e.kind = 'incident_access_granted' and e.actor = pg_temp.id('adm')
           and (e.detail ->> 'grants')::integer = 1) = 1,
    'A3. El incidente debía quedar cerrado con su nota y su evento');
  perform pg_temp.expect(
    (select a.resolved_at is not null and a.resolved_by = pg_temp.id('adm')
     from public.admin_alerts a where a.user_id = pg_temp.id('u1') and a.kind = 'course_payment_mismatch'),
    'A3. El aviso del incidente debía quedar atendido');
  perform pg_temp.expect(
    (select count(*) from public.admin_course_actions a where a.action = 'access_granted'
       and a.actor_id = pg_temp.id('adm') and a.target_user = pg_temp.id('u1')
       and a.target_id = (select g.id::text from public.access_grants g where g.user_id = pg_temp.id('u1'))) = 1,
    'A3. Dar el acceso debía dejar su renglón en la bitácora del panel');
  perform pg_temp.expect(pg_temp.attention(inc) is null, 'A3. Resuelto, ya no sale en la lista');
  -- Una sola vez, por cualquiera de las tres salidas
  v := pg_temp.adm(format('select public.admin_grant_incident_access(%s, %L)', inc, 'otra vez'));
  perform pg_temp.expect(v ->> 'ok' = 'false' and v ->> 'reason' = 'already_resolved', 'A3. No se da dos veces, ' || v::text);
  v := pg_temp.adm(format('select public.admin_resolve_money_incident(%s, %L)', inc, 'otra vez'));
  perform pg_temp.expect(v ->> 'ok' = 'false' and v ->> 'reason' = 'already_resolved', 'A3. Ya no se descarta, ' || v::text);
  v := pg_temp.adm(format('select public.admin_close_money_incident_by_transfer(%s, %L)', inc, 'otra vez'));
  perform pg_temp.expect(v ->> 'ok' = 'false' and v ->> 'reason' = 'already_resolved', 'A3. Ya no se cierra, ' || v::text);
  perform pg_temp.expect((select count(*) from public.access_grants where user_id = pg_temp.id('u1')) = 1,
    'A3. Repetir no debía dar otro acceso');
  -- Lo ya escrito no se edita ni se borra
  perform pg_temp.expect(
    pg_temp.state(format('update public.order_incident_resolutions set note = %L where incident_id = %s', 'x', inc)) <> 'ok'
    and pg_temp.state(format('delete from public.order_incident_resolutions where incident_id = %s', inc)) <> 'ok',
    'A3. La resolución de un incidente solo se agrega');
end $$;

-- ===================================================================== B1. Una compra del carrito
do $$
declare
  c jsonb;
  r jsonb;
  ck uuid;
  first_order uuid;
  inc bigint;
  v jsonb;
begin
  c := public.open_course_checkout(pg_temp.id('u2'), array[pg_temp.id('PL1'), pg_temp.id('PB2')], 'card', null, 40000);
  perform pg_temp.expect(c ->> 'ok' = 'true', 'B1. El carrito no se abrió, ' || c::text);
  ck := (c ->> 'checkout_id')::uuid;
  r := public.settle_course_checkout(ck, now(), 'pi_4a_b1', 39000, 'mxn', 'evt_4a_b1', '{"id":"evt_4a_b1"}');
  perform pg_temp.expect(r ->> 'status' = 'amount_mismatch', 'B1. El carrito debía contestar amount_mismatch, ' || r::text);
  select i.id, i.order_id into inc, first_order from public.order_incidents i
    join public.orders o on o.id = i.order_id
    where o.checkout_id = ck and i.kind = 'amount_mismatch';
  perform pg_temp.expect(inc is not null, 'B1. Debía existir el incidente del carrito');
  insert into t values ('b', first_order, inc);
  perform pg_temp.expect(pg_temp.alerts('u2', 'course_payment_mismatch') = 1, 'B1. El carrito debía dejar su aviso');
  v := pg_temp.attention(inc);
  perform pg_temp.expect(
    (v ->> 'items')::integer = 2 and v ->> 'checkout_id' = ck::text and (v ->> 'amount_cents')::bigint = 39000
    and (v ->> 'expected_cents')::bigint = 40000 and v ->> 'title' in ('4A Clase Uno', '4A Bloque Dos')
    and v ->> 'user_id' = pg_temp.id('u2')::text,
    'B1. El renglón del carrito debía decir que lleva dos productos, ' || coalesce(v::text, 'nada'));
end $$;

-- La alumna ya tiene la clase por otro lado. El admin se la dio a mano
select pg_temp.as_user('adm');
select public.admin_give_course_access(pg_temp.id('u2'), 'lesson', pg_temp.id('L1'), now() + interval '30 days',
  'Cortesía de prueba');
reset role;

do $$
declare
  inc bigint := (select t.i from t where t.k = 'b');
  v jsonb;
begin
  v := pg_temp.adm(format('select public.admin_grant_incident_access(%s, %L)', inc, 'Carrito revisado'));
  perform pg_temp.expect(v ->> 'ok' = 'true' and (v ->> 'grants')::integer = 1 and (v ->> 'skipped')::integer = 1,
    'B1. Debía dar la unidad y saltarse la clase que ya tenía, ' || v::text);
  perform pg_temp.expect(
    (select count(*) from public.access_grants g where g.user_id = pg_temp.id('u2')) = 2
    and (select count(*) from public.access_grants g where g.user_id = pg_temp.id('u2') and g.scope = 'lesson') = 1
    and (select g.source = 'manual' and g.ends_at = now() + make_interval(months => 6)
         from public.access_grants g where g.user_id = pg_temp.id('u2') and g.scope = 'block'
           and g.block_id = pg_temp.id('B2')),
    'B1. La unidad debía quedar con sus seis meses y la clase sin duplicar');
  perform pg_temp.expect(
    (select count(*) from public.orders o
       where o.checkout_id = (select x.checkout_id from public.orders x where x.id = (select t.o from t where t.k = 'b'))
         and o.status = 'pending') = 2,
    'B1. Las dos órdenes del carrito debían seguir sin pagar');
end $$;

-- ===================================================================== C1. Un cobro que ya era de otra orden
do $$
declare
  o1 uuid;
  o2 uuid;
  r jsonb;
  inc bigint;
  v jsonb;
  s text;
begin
  o1 := (public.open_course_order(pg_temp.id('u3'), pg_temp.id('PL2'), 'card') ->> 'order_id')::uuid;
  r := public.settle_course_order(o1, now(), 'pi_4a_c1', 20000, 'mxn', 'evt_4a_c1a', '{"id":"evt_4a_c1a"}');
  perform pg_temp.expect(r ->> 'status' = 'paid', 'C1. La primera orden debía pagarse, ' || r::text);
  o2 := (public.open_course_order(pg_temp.id('u4'), pg_temp.id('PL2'), 'card') ->> 'order_id')::uuid;
  r := public.settle_course_order(o2, now(), 'pi_4a_c1', 20000, 'mxn', 'evt_4a_c1b', '{"id":"evt_4a_c1b"}');
  perform pg_temp.expect(r ->> 'status' = 'intent_conflict', 'C1. El mismo cobro en otra orden debía contestar intent_conflict, '
    || r::text);
  inc := pg_temp.incident(o2, 'intent_conflict');
  perform pg_temp.expect(inc is not null, 'C1. Debía existir el incidente');
  insert into t values ('c', o2, inc);
  perform pg_temp.expect(
    pg_temp.alerts('u4', 'course_payment_conflict') = 1 and pg_temp.alerts('u4', 'course_payment_mismatch') = 0
    and pg_temp.alerts('u3', 'course_payment_conflict') = 0,
    'C1. El cobro ajeno debía dejar su aviso, y solo a la cuenta de la orden sin acceso');
  v := pg_temp.attention(inc);
  -- La orden de u4 es suelta, sin carrito. Lo que entró es su precio, 200.00, o sea 20000 centavos
  perform pg_temp.expect(
    v ->> 'kind' = 'intent_conflict' and v ->> 'payment_intent' = 'pi_4a_c1' and v -> 'expected_cents' = 'null'::jsonb
    and (v ->> 'amount_cents')::bigint = 20000 and v ->> 'title' = '4A Clase Dos'
    and v -> 'checkout_id' = 'null'::jsonb and (v ->> 'items')::integer = 1,
    'C1. El renglón del cobro ajeno, ' || coalesce(v::text, 'nada'));
  s := pg_temp.state_as('adm', format('select public.admin_close_money_incident_by_transfer(%s, %L)', inc, ''));
  perform pg_temp.expect(s = '22023', 'C1. Cerrar como devuelto pide una nota, ' || s);
  v := pg_temp.adm(format('select public.admin_close_money_incident_by_transfer(%s, %L)', inc, 'SPEI 4A-001'));
  perform pg_temp.expect(v ->> 'ok' = 'true', 'C1. Debía cerrarse como devuelto, ' || v::text);
  perform pg_temp.expect(
    (select x.kind = 'transfer_refunded' and x.note = 'SPEI 4A-001' and x.stripe_refund_id is null
     from public.order_incident_resolutions x where x.incident_id = inc)
    and (select count(*) from public.course_refund_events e where e.incident_id = inc
           and e.kind = 'incident_transfer_refunded' and e.actor = pg_temp.id('adm')) = 1
    and (select a.resolved_at is not null from public.admin_alerts a
          where a.user_id = pg_temp.id('u4') and a.kind = 'course_payment_conflict')
    and (select status from public.orders where id = o2) = 'pending'
    and (select count(*) from public.access_grants g where g.user_id = pg_temp.id('u4')) = 0
    and pg_temp.attention(inc) is null,
    'C1. Cerrar como devuelto no mueve la orden ni da acceso, y atiende el aviso');
  v := pg_temp.adm(format('select public.admin_close_money_incident_by_transfer(%s, %L)', inc, 'otra vez'));
  perform pg_temp.expect(v ->> 'ok' = 'false' and v ->> 'reason' = 'already_resolved', 'C1. Una sola vez, ' || v::text);
  -- Un incidente que no existe o de un tipo que no se atiende aquí
  v := pg_temp.adm('select public.admin_close_money_incident_by_transfer(-1, ''nota'')');
  perform pg_temp.expect(v ->> 'reason' = 'not_found', 'C1. Un incidente que no existe, ' || v::text);
  v := pg_temp.adm('select public.admin_grant_incident_access(-1, ''nota'')');
  perform pg_temp.expect(v ->> 'reason' = 'not_found', 'C1. Dar acceso a un incidente que no existe, ' || v::text);
end $$;

-- ===================================================================== C2. El mismo choque en un carrito
-- u9 compra la clase uno (100.00) y la unidad dos (300.00) en un carrito de 400.00. El aviso de pago llega con el monto
-- correcto, 40000 centavos, y con el cobro pi_4a_c1, que ya es de la orden de u3. El incidente queda en la primera orden
-- hija, que vale 100.00 o 300.00, y no guarda monto. Lo que entró son los 400.00 de la compra completa
do $$
declare
  c jsonb;
  r jsonb;
  ck uuid;
  first_order uuid;
  inc bigint;
  v jsonb;
begin
  c := public.open_course_checkout(pg_temp.id('u9'), array[pg_temp.id('PL1'), pg_temp.id('PB2')], 'card', null, 40000);
  perform pg_temp.expect(c ->> 'ok' = 'true', 'C2. El carrito no se abrió, ' || c::text);
  ck := (c ->> 'checkout_id')::uuid;
  r := public.settle_course_checkout(ck, now(), 'pi_4a_c1', 40000, 'mxn', 'evt_4a_c2', '{"id":"evt_4a_c2"}');
  perform pg_temp.expect(r ->> 'status' = 'intent_conflict', 'C2. El carrito debía contestar intent_conflict, ' || r::text);
  select i.id, i.order_id into inc, first_order from public.order_incidents i
    join public.orders o on o.id = i.order_id
    where o.checkout_id = ck and i.kind = 'intent_conflict';
  perform pg_temp.expect(inc is not null, 'C2. Debía existir el incidente del carrito');
  perform pg_temp.expect(
    (select i.detail -> 'amount_cents' is null from public.order_incidents i where i.id = inc)
    and (select (o.charged_mxn * 100)::bigint in (10000, 30000) from public.orders o where o.id = first_order)
    and (select (k.charged_total_mxn * 100)::bigint = 40000 from public.course_checkouts k where k.id = ck),
    'C2. Preparación. El incidente trae monto, o la orden o la compra no valen lo esperado');
  perform pg_temp.expect(pg_temp.alerts('u9', 'course_payment_conflict') = 1, 'C2. El carrito debía dejar su aviso');
  v := pg_temp.attention(inc);
  perform pg_temp.expect(
    v ->> 'kind' = 'intent_conflict' and v ->> 'payment_intent' = 'pi_4a_c1' and v -> 'expected_cents' = 'null'::jsonb
    and (v ->> 'amount_cents')::bigint = 40000 and (v ->> 'items')::integer = 2 and v ->> 'checkout_id' = ck::text
    and v ->> 'order_id' = first_order::text and v ->> 'user_id' = pg_temp.id('u9')::text,
    'C2. El renglón debía decir el total de la compra, 40000, ' || coalesce(v::text, 'nada'));
  -- Se descarta para que la lista quede como estaba
  v := pg_temp.adm(format('select public.admin_resolve_money_incident(%s, %L)', inc, 'Choque de prueba del carrito'));
  perform pg_temp.expect(v ->> 'ok' = 'true' and pg_temp.attention(inc) is null,
    'C2. El choque del carrito debía poder descartarse, ' || v::text);
  perform pg_temp.expect(
    (select count(*) from public.orders o where o.checkout_id = ck and o.status = 'pending') = 2
    and (select count(*) from public.access_grants g where g.user_id = pg_temp.id('u9')) = 0,
    'C2. Descartar no paga la compra ni da acceso');
end $$;

-- ===================================================================== D1. Mercado Pago
do $$
declare
  c jsonb;
  r jsonb;
  ck uuid;
  inc bigint;
  v jsonb;
begin
  c := public.open_course_checkout(pg_temp.id('u5'), array[pg_temp.id('PL1'), pg_temp.id('PB2')], 'mercadopago', null,
    40000);
  perform pg_temp.expect(c ->> 'ok' = 'true', 'D1. El carrito de Mercado Pago no se abrió, ' || c::text);
  ck := (c ->> 'checkout_id')::uuid;
  r := public.settle_course_checkout(ck, now(), '4a00000001', 41000, 'mxn', '4a00000001:approved',
    '{"id":"4a00000001","status":"approved"}');
  perform pg_temp.expect(r ->> 'status' = 'amount_mismatch', 'D1. Debía contestar amount_mismatch, ' || r::text);
  select i.id into inc from public.order_incidents i join public.orders o on o.id = i.order_id
    where o.checkout_id = ck and i.kind = 'amount_mismatch';
  perform pg_temp.expect(inc is not null, 'D1. Debía existir el incidente de Mercado Pago');
  v := pg_temp.attention(inc);
  perform pg_temp.expect(v ->> 'provider' = 'mercadopago' and (v ->> 'amount_cents')::bigint = 41000
    and (v ->> 'expected_cents')::bigint = 40000,
    'D1. El renglón debía decir Mercado Pago, ' || coalesce(v::text, 'nada'));
  v := pg_temp.adm(format('select public.admin_resolve_money_incident(%s, %L)', inc, 'Era una prueba del equipo'));
  perform pg_temp.expect(v ->> 'ok' = 'true', 'D1. Un pago con otro monto también se descarta, ' || v::text);
  perform pg_temp.expect(
    (select x.kind = 'dismissed' from public.order_incident_resolutions x where x.incident_id = inc)
    and (select count(*) from public.course_refund_events e where e.incident_id = inc
           and e.kind = 'incident_dismissed') = 1
    and (select a.resolved_at is not null from public.admin_alerts a
          where a.user_id = pg_temp.id('u5') and a.kind = 'course_payment_mismatch')
    and (select count(*) from public.access_grants g where g.user_id = pg_temp.id('u5')) = 0,
    'D1. Descartar cierra el incidente y atiende el aviso, sin dar acceso');
end $$;

-- ===================================================================== E1. Un pago tardío
do $$
declare
  o uuid;
  r jsonb;
  inc bigint;
  v jsonb;
begin
  o := (public.open_course_order(pg_temp.id('u6'), pg_temp.id('PL3'), 'oxxo') ->> 'order_id')::uuid;
  perform pg_temp.expect(public.close_pending_order(o, 'expired'), 'E1. La orden debía cerrarse como vencida');
  r := public.settle_course_order(o, now(), 'pi_4a_e1', 15000, 'mxn', 'evt_4a_e1', '{"id":"evt_4a_e1"}');
  perform pg_temp.expect(r ->> 'status' = 'closed', 'E1. El pago tardío debía contestar closed, ' || r::text);
  inc := pg_temp.incident(o, 'paid_after_close');
  perform pg_temp.expect(inc is not null, 'E1. Debía existir el incidente tardío');
  -- Desde 20270201000001 también deja su aviso, porque el alumno ya pagó y no tiene acceso
  perform pg_temp.expect(
    pg_temp.alerts('u6', 'course_payment_late') = 1
    and pg_temp.alerts('u6', 'course_payment_mismatch') = 0 and pg_temp.alerts('u6', 'course_payment_conflict') = 0
    and (select a.detail ->> 'incident_id' = inc::text and a.resolved_at is null from public.admin_alerts a
          where a.user_id = pg_temp.id('u6') and a.kind = 'course_payment_late'),
    'E1. Un pago tardío debía dejar un solo aviso, el suyo');
  v := pg_temp.attention(inc);
  perform pg_temp.expect(
    v ->> 'kind' = 'paid_after_close' and (v ->> 'amount_cents')::bigint = 15000 and v -> 'expected_cents' = 'null'::jsonb
    and v ->> 'order_status' = 'expired' and v ->> 'title' = '4A Clase Tres',
    'E1. El renglón del pago tardío, ' || coalesce(v::text, 'nada'));
  v := pg_temp.adm(format('select public.admin_grant_incident_access(%s, %L)', inc, 'Pagó en OXXO un día tarde'));
  perform pg_temp.expect(v ->> 'ok' = 'true' and (v ->> 'grants')::integer = 1, 'E1. Debía dar el acceso, ' || v::text);
  perform pg_temp.expect(
    (select a.resolved_at is not null from public.admin_alerts a
      where a.user_id = pg_temp.id('u6') and a.kind = 'course_payment_late'),
    'E1. Al dar el acceso el aviso debía quedar atendido');
  perform pg_temp.expect(
    (select g.lesson_id = pg_temp.id('L3') and g.source = 'manual' and g.ends_at = now() + make_interval(months => 3)
     from public.access_grants g where g.user_id = pg_temp.id('u6'))
    and (select status = 'expired' and paid_at is null from public.orders where id = o),
    'E1. El acceso debía durar lo de la compra y la orden seguir vencida');
end $$;

-- ===================================================================== F1. Lo que no se da
do $$
declare
  o uuid;
  o8 uuid;
  r jsonb;
  inc bigint;
  inc8 bigint;
  v jsonb;
  actions bigint;
begin
  -- Un duplicado no entra a dar acceso. Se arma con la orden pagada de C1
  o := (select x.id from public.orders x where x.user_id = pg_temp.id('u3') and x.status = 'paid');
  r := public.settle_course_order(o, now(), 'pi_4a_f0', 20000, 'mxn', 'evt_4a_f0', '{"id":"evt_4a_f0"}');
  inc := pg_temp.incident(o, 'duplicate_payment');
  perform pg_temp.expect(inc is not null, 'F1. Debía existir el incidente duplicado, ' || r::text);
  perform pg_temp.expect(pg_temp.alerts('u3', 'course_payment_duplicate') = 1,
    'F1. Un segundo pago de la misma compra debía dejar su aviso');
  v := pg_temp.adm(format('select public.admin_grant_incident_access(%s, %L)', inc, 'nota'));
  perform pg_temp.expect(v ->> 'ok' = 'false' and v ->> 'reason' = 'not_found',
    'F1. A un cobro repetido no se le da otro acceso, ' || v::text);

  -- Una orden que primero recibió otro monto y luego se pagó bien ya dio su acceso
  o := (public.open_course_order(pg_temp.id('u7'), pg_temp.id('PL3'), 'card') ->> 'order_id')::uuid;
  r := public.settle_course_order(o, now(), 'pi_4a_f1a', 100, 'mxn', 'evt_4a_f1a', '{"id":"evt_4a_f1a"}');
  inc := pg_temp.incident(o, 'amount_mismatch');
  perform pg_temp.expect(inc is not null, 'F1. Debía existir el incidente de u7, ' || r::text);
  r := public.settle_course_order(o, now(), 'pi_4a_f1b', 15000, 'mxn', 'evt_4a_f1b', '{"id":"evt_4a_f1b"}');
  perform pg_temp.expect(r ->> 'status' = 'paid', 'F1. La orden de u7 debía pagarse, ' || r::text);
  select count(*) into actions from public.admin_course_actions;
  v := pg_temp.adm(format('select public.admin_grant_incident_access(%s, %L)', inc, 'nota'));
  perform pg_temp.expect(v ->> 'ok' = 'false' and v ->> 'reason' = 'order_paid', 'F1. Una compra ya pagada, ' || v::text);
  perform pg_temp.expect(
    (select count(*) from public.access_grants g where g.user_id = pg_temp.id('u7') and g.source = 'manual') = 0
    and (select count(*) from public.order_incident_resolutions x where x.incident_id = inc) = 0
    and (select count(*) from public.admin_course_actions) = actions
    and (select a.resolved_at is null from public.admin_alerts a
          where a.user_id = pg_temp.id('u7') and a.kind = 'course_payment_mismatch'),
    'F1. Un rechazo no debía dejar nada escrito');

  -- Lo comprado dejó de estar publicado
  o8 := (public.open_course_order(pg_temp.id('u8'), pg_temp.id('PL3'), 'card') ->> 'order_id')::uuid;
  r := public.settle_course_order(o8, now(), 'pi_4a_f2', 100, 'mxn', 'evt_4a_f2', '{"id":"evt_4a_f2"}');
  inc8 := pg_temp.incident(o8, 'amount_mismatch');
  perform pg_temp.expect(inc8 is not null, 'F1. Debía existir el incidente de u8, ' || r::text);
  insert into t values ('f', o8, inc8);
end $$;

update public.lessons set status = 'hidden' where id = pg_temp.id('L3');

do $$
declare
  inc8 bigint := (select t.i from t where t.k = 'f');
  v jsonb;
begin
  v := pg_temp.adm(format('select public.admin_grant_incident_access(%s, %L)', inc8, 'nota'));
  perform pg_temp.expect(v ->> 'ok' = 'false' and v ->> 'reason' = 'not_published',
    'F1. Un contenido sin publicar, ' || v::text);
  perform pg_temp.expect(
    (select count(*) from public.access_grants g where g.user_id = pg_temp.id('u8')) = 0
    and (select count(*) from public.order_incident_resolutions x where x.incident_id = inc8) = 0
    and pg_temp.attention(inc8) is not null,
    'F1. El cobro debía seguir en la lista y sin acceso');
  -- Y todavía se puede descartar
  v := pg_temp.adm(format('select public.admin_resolve_money_incident(%s, %L)', inc8, 'Se devolvió en Stripe'));
  perform pg_temp.expect(v ->> 'ok' = 'true' and pg_temp.attention(inc8) is null, 'F1. Debía poder descartarse, ' || v::text);
end $$;

-- ===================================================================== G1. Correos fallidos
insert into public.email_outbox (id, recipient_user, recipient_role, kind, dedupe_key, data, status, attempts,
  last_error, send_after, created_at) values
  (pg_temp.id('M1'), pg_temp.id('u1'), null, 'course_purchase', '4a-prueba-m1', '{}'::jsonb, 'failed', 5,
    'Resend 422 para 4a-alumno1@x.mx, dominio rechazado ' || repeat('x', 300), now() + interval '75 minutes',
    now() - interval '1 second'),
  (pg_temp.id('M2'), null, 'team', 'course_purchase', '4a-prueba-m2', '{}'::jsonb, 'failed', 2, null,
    now() + interval '30 minutes', now()),
  (pg_temp.id('M3'), pg_temp.id('u2'), null, 'course_purchase', '4a-prueba-m3', '{}'::jsonb, 'queued', 0, null, now(),
    now());

do $$
declare
  v jsonb;
  n bigint;
  cols text;
begin
  perform pg_temp.as_user('adm');
  select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at), '[]'::jsonb) into v
    from public.admin_failed_emails(100) x where x.id in (pg_temp.id('M1'), pg_temp.id('M2'), pg_temp.id('M3'));
  select count(*) into n from public.admin_failed_emails(1);
  execute 'reset role';
  perform pg_temp.expect(jsonb_array_length(v) = 2, 'G1. Solo salen los fallidos, ' || v::text);
  perform pg_temp.expect(n = 1, 'G1. El tope de la lista debía respetarse');
  perform pg_temp.expect(
    v -> 0 ->> 'id' = pg_temp.id('M1')::text and v -> 0 ->> 'kind' = 'course_purchase'
    and (v -> 0 ->> 'attempts')::integer = 5 and (v -> 0 ->> 'exhausted')::boolean
    and v -> 0 ->> 'recipient' = 'user' and v -> 0 ->> 'recipient_alias' = '4A Alumno 1'
    and v -> 0 ->> 'last_error' like 'Resend 422 para [correo] dominio rechazado%'
    and char_length(v -> 0 ->> 'last_error') = 200
    and (v -> 0 ->> 'total')::bigint >= 2,
    'G1. El primer fallido no salió como se esperaba, ' || (v -> 0)::text);
  perform pg_temp.expect(
    v -> 1 ->> 'id' = pg_temp.id('M2')::text and v -> 1 ->> 'recipient' = 'team'
    and v -> 1 -> 'recipient_alias' = 'null'::jsonb and v -> 1 -> 'last_error' = 'null'::jsonb
    and not (v -> 1 ->> 'exhausted')::boolean,
    'G1. El fallido al equipo no salió como se esperaba, ' || (v -> 1)::text);
  -- Ni una dirección de correo ni el contenido del correo
  select string_agg(k, ',' order by k) into cols from jsonb_object_keys(v -> 0) k;
  perform pg_temp.expect(v::text not like '%@%'
    and cols = 'attempts,created_at,exhausted,id,kind,last_error,recipient,recipient_alias,total',
    'G1. La lista no debe traer direcciones ni contenido, ' || cols);
end $$;

do $$
declare
  v jsonb;
begin
  v := pg_temp.adm(format('select public.admin_requeue_email(%L)', pg_temp.id('M1')));
  perform pg_temp.expect(v ->> 'ok' = 'true', 'G1. Debía volver a la cola, ' || v::text);
  perform pg_temp.expect(
    (select o.status = 'queued' and o.attempts = 0 and o.send_after <= now() and o.sent_at is null
       and o.last_error is not null
     from public.email_outbox o where o.id = pg_temp.id('M1')),
    'G1. El correo debía quedar en la cola con sus intentos en cero');
  perform pg_temp.expect(
    (select count(*) from public.admin_course_actions a where a.action = 'email_requeued'
       and a.actor_id = pg_temp.id('adm') and a.target_id = pg_temp.id('M1')::text
       and a.target_user = pg_temp.id('u1') and a.detail ->> 'kind' = 'course_purchase'
       and (a.detail ->> 'attempts')::integer = 5 and a.detail::text not like '%@%') = 1,
    'G1. Volver a intentar debía dejar su renglón, sin direcciones');
  -- Uno a la vez. Lo que no está fallido no se toca
  v := pg_temp.adm(format('select public.admin_requeue_email(%L)', pg_temp.id('M1')));
  perform pg_temp.expect(v ->> 'ok' = 'false' and v ->> 'reason' = 'not_failed', 'G1. Ya no está fallido, ' || v::text);
  v := pg_temp.adm(format('select public.admin_requeue_email(%L)', pg_temp.id('M3')));
  perform pg_temp.expect(v ->> 'ok' = 'false' and v ->> 'reason' = 'not_failed', 'G1. Uno en cola no se toca, ' || v::text);
  v := pg_temp.adm(format('select public.admin_requeue_email(%L)', gen_random_uuid()));
  perform pg_temp.expect(v ->> 'ok' = 'false' and v ->> 'reason' = 'not_found', 'G1. Uno que no existe, ' || v::text);
  v := pg_temp.adm('select public.admin_requeue_email(null)');
  perform pg_temp.expect(v ->> 'ok' = 'false' and v ->> 'reason' = 'not_found', 'G1. Sin id, ' || v::text);
  perform pg_temp.expect(
    pg_temp.logged('email_requeued', pg_temp.id('M1')::text) = 1
    and (select count(*) from public.admin_course_actions a where a.action = 'email_requeued'
           and a.target_id in (pg_temp.id('M2')::text, pg_temp.id('M3')::text)) = 0
    and (select o.status = 'failed' and o.attempts = 2 from public.email_outbox o where o.id = pg_temp.id('M2')),
    'G1. Un rechazo no deja renglón ni mueve otros correos');
end $$;

-- ===================================================================== H1. La lista de espera
insert into public.upcoming_courses (id, slug, title, blurb, sort, is_listed, discount_pct, discount_days) values
  (pg_temp.id('UP1'), '4a-curso-proximo', '4A Curso Próximo', '', 990, false, 10, 7);
insert into public.course_waitlist (id, upcoming_course_id, name, email_norm, interest, consent_at, discount_pct,
  discount_days) values
  (pg_temp.id('W1'), pg_temp.id('UP1'), 'Dora Prueba', 'dora.4a@ejemplo.mx', 'thesis', now(), 10, 7);

do $$
declare
  ok boolean;
begin
  perform pg_temp.as_user('adm');
  ok := public.admin_remove_waitlist_entry(pg_temp.id('W1'));
  execute 'reset role';
  perform pg_temp.expect(ok, 'H1. La baja debía dar verdadero');
  perform pg_temp.expect(not exists (select 1 from public.course_waitlist w where w.id = pg_temp.id('W1')),
    'H1. La baja no borró el registro');
  perform pg_temp.expect(
    (select count(*) from public.admin_course_actions a where a.action = 'upcoming_waitlist_removed'
       and a.actor_id = pg_temp.id('adm') and a.target_id = pg_temp.id('W1')::text and a.target_user is null
       and a.detail ->> 'slug' = '4a-curso-proximo' and a.detail ->> 'title' = '4A Curso Próximo'
       and a.detail::text not like '%@%' and a.detail::text not ilike '%dora%') = 1,
    'H1. La baja debía dejar su renglón, con el curso y sin el nombre ni el correo');
  perform pg_temp.as_user('adm');
  ok := public.admin_remove_waitlist_entry(pg_temp.id('W1'));
  execute 'reset role';
  perform pg_temp.expect(not ok, 'H1. Una segunda baja debía dar falso');
  perform pg_temp.expect(pg_temp.logged('upcoming_waitlist_removed', pg_temp.id('W1')::text) = 1,
    'H1. Una baja que no borró nada no deja renglón');
end $$;

-- ===================================================================== I1. Las reseñas de exalumnos
insert into public.alumni_reviews (id, name, email_norm, teachers, rating, body, consent_at, privacy_version) values
  (pg_temp.id('R1'), 'Rita Prueba', 'rita.4a@ejemplo.mx', array['joss_millet'], 5,
    'Una reseña de prueba de la migración 4A.', now(), 'v1');

do $$
declare
  ok boolean;
  rid text := pg_temp.id('R1')::text;
begin
  perform pg_temp.as_user('adm');
  ok := public.admin_set_alumni_review_status(pg_temp.id('R1'), 'published');
  execute 'reset role';
  perform pg_temp.expect(ok, 'I1. Publicar debía dar verdadero');
  perform pg_temp.expect(
    (select r.status = 'published' and r.reviewed_by = pg_temp.id('adm') and r.reviewed_at is not null
     from public.alumni_reviews r where r.id = pg_temp.id('R1'))
    and (select count(*) from public.admin_course_actions a where a.action = 'review_alumni_published'
           and a.actor_id = pg_temp.id('adm') and a.target_id = rid and a.target_user is null
           and a.detail = '{"status": "published"}'::jsonb) = 1,
    'I1. Publicar debía dejar su renglón, sin nombre, correo ni texto');
  -- El mismo estado no cambia nada ni deja renglón
  perform pg_temp.as_user('adm');
  ok := public.admin_set_alumni_review_status(pg_temp.id('R1'), 'published');
  execute 'reset role';
  perform pg_temp.expect(not ok and pg_temp.logged('review_alumni_published', rid) = 1,
    'I1. Repetir el estado no debía dejar otro renglón');
  perform pg_temp.as_user('adm');
  ok := public.admin_set_alumni_review_status(pg_temp.id('R1'), 'hidden');
  execute 'reset role';
  perform pg_temp.expect(ok and pg_temp.logged('review_alumni_hidden', rid) = 1, 'I1. Apartar debía dejar su renglón');
  perform pg_temp.as_user('adm');
  ok := public.admin_set_alumni_review_status(pg_temp.id('R1'), 'pending');
  execute 'reset role';
  perform pg_temp.expect(ok and pg_temp.logged('review_alumni_pending', rid) = 1,
    'I1. Regresar a por revisar debía dejar su renglón');
  perform pg_temp.expect(
    pg_temp.state_as('adm', format('select public.admin_set_alumni_review_status(%L, %L)', pg_temp.id('R1'), 'otro'))
      = '22023',
    'I1. Un estado que no existe debía rechazarse');
  perform pg_temp.as_user('adm');
  ok := public.admin_remove_alumni_review(pg_temp.id('R1'));
  execute 'reset role';
  perform pg_temp.expect(ok and not exists (select 1 from public.alumni_reviews r where r.id = pg_temp.id('R1')),
    'I1. Borrar debía dar verdadero y quitar la reseña');
  perform pg_temp.expect(pg_temp.logged('review_alumni_removed', rid) = 1, 'I1. Borrar debía dejar su renglón');
  perform pg_temp.as_user('adm');
  ok := public.admin_remove_alumni_review(pg_temp.id('R1'));
  execute 'reset role';
  perform pg_temp.expect(not ok and pg_temp.logged('review_alumni_removed', rid) = 1,
    'I1. Borrar lo que ya no existe no deja renglón');
  perform pg_temp.expect(
    (select count(*) from public.admin_course_actions a where a.target_id = rid
       and (a.detail::text like '%@%' or a.detail::text ilike '%rita%' or a.detail::text ilike '%reseña%')) = 0,
    'I1. Los renglones de reseñas no llevan nombre, correo ni texto');
end $$;

-- Los renglones nuevos salen en la bitácora global del admin, cada uno en su grupo
do $$
declare
  n_content bigint;
  n_other bigint;
begin
  perform pg_temp.as_user('adm');
  select count(*) into n_content from public.admin_action_log('content', null, null, 100, 0) x
    where x.action in ('upcoming_waitlist_removed', 'review_alumni_published', 'review_alumni_hidden',
      'review_alumni_pending', 'review_alumni_removed');
  select count(*) into n_other from public.admin_action_log('other', null, null, 100, 0) x
    where x.action = 'email_requeued';
  execute 'reset role';
  perform pg_temp.expect(n_content = 5 and n_other = 1,
    format('I1. La bitácora global debía traer los renglones nuevos, contenido %s y otros %s', n_content, n_other));
end $$;

rollback;

\echo 'TODAS LAS PRUEBAS DE LOS COBROS POR ATENDER PASARON'
