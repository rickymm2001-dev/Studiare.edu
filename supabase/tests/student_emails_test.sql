-- Pruebas de los correos al alumno que faltaban (migración 20270122000004_student_emails.sql). Corre sobre la misma
-- base que las demás, con usuarios y catálogo propios (prefijo 5e) y dentro de una sola transacción que se deshace al
-- final. Los montos son datos de prueba de esta transacción, no precios reales. Nada de aquí manda un correo. Solo se
-- revisa lo que queda en la cola. Prueba
--   P1  los tipos, la columna, los disparadores, la bitácora y los permisos de cada función
--   P2  email_delivery_state y quién puede llamar a las tres funciones del panel
--   E1  devoluciones. Aprobar y rechazar dejan su correo una vez por solicitud y decisión, con la vía y el motivo.
--       Reabrir y aprobar avisa otra vez. La devolución hecha deja el suyo una vez por orden, también sin solicitud. Un
--       contracargo no avisa. Con el envío apagado o la cola rota la resolución sigue y no hay correo
--   E2  aviso de apertura. La lectura previa cuenta sin mandar. Se niega con el envío apagado, con un curso sin
--       publicar y sin el cupón. Encola uno por registro de ESE curso, respeta la baja y a quien ya se le avisó, deja
--       su renglón y no repite
--   E3  acceso dado a mano. Una vez por acceso, solo si es manual y sigue vigente, con su renglón
--   E4  pago en espera que venció. OXXO y SPEI, una vez por compra, y una compra del carrito deja uno solo. El aviso
--       de pago pendiente de una compra que ya no está pendiente se salta
--   E5  la cola. El quinto reclamo de un correo que nadie pudo cerrar lo deja en failed, a la vista y con arreglo, un
--       tipo en pausa espera y los correos nuevos se reclaman como los demás
-- Una consulta no ve lo que escribió una función en la misma sentencia, así que cada función se llama en su sentencia
-- y se lee en la siguiente. Después de actuar como una cuenta se regresa al dueño de la base antes de leer
\set ON_ERROR_STOP on

-- Los ids salen de la llave, y una llave que no está en la lista falla en vez de inventar un id
create or replace function pg_temp.id(k text) returns uuid language plpgsql immutable as $$
begin
  if not (k = any (array[
    'adm', 'in1', 'r1', 'r2', 'r3', 'r4', 'r5', 'r6', 'r7', 'a1', 'a2', 'g1',
    'p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8', 'q1', 'q2', 'q3',
    'S1', 'S2', 'B1', 'L1', 'L2', 'PL1', 'PL2', 'UP1', 'UP2', 'UP3',
    'W1', 'W2', 'W3', 'W4', 'W5', 'W6', 'W7', 'X1', 'X2', 'X8', 'NOPE'
  ])) then
    raise exception 'Llave de prueba desconocida %', k;
  end if;
  return ('5e' || substr(md5('student-emails-' || k), 3))::uuid;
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

-- El estado con que contesta una sentencia corrida como esa cuenta. Regresa al dueño de la base
create or replace function pg_temp.state_as(k text, stmt text) returns text language plpgsql as $$
declare
  v text;
begin
  if k = 'anon' then perform pg_temp.as_anon();
  elsif k = 'none' then perform pg_temp.as_no_session();
  else perform pg_temp.as_user(k);
  end if;
  v := pg_temp.state(stmt);
  execute 'reset role';
  return v;
end $$;

-- Corre como esa cuenta una llamada que devuelve un solo valor y regresa al dueño de la base. El valor llega como
-- texto, y quien lo pide lo convierte. Lo que la llamada dejó se lee siempre en otra sentencia, ya como dueño
create or replace function pg_temp.run_as(k text, stmt text) returns text language plpgsql as $$
declare
  v text;
begin
  perform pg_temp.as_user(k);
  execute stmt into v;
  execute 'reset role';
  return v;
end $$;

create or replace function pg_temp.adm(stmt text) returns jsonb language sql as $$
  select pg_temp.run_as('adm', stmt)::jsonb
$$;

-- Una compra pagada hace un día, como la deja el aviso de Stripe
create or replace function pg_temp.pay(u text, p text, intent text, m text default 'card') returns uuid
language plpgsql as $$
declare
  o uuid;
  cents bigint;
  r jsonb;
begin
  o := (public.open_course_order(pg_temp.id(u), pg_temp.id(p), m) ->> 'order_id')::uuid;
  if o is null then raise exception 'pay no pudo abrir la orden de %', u; end if;
  select (charged_mxn * 100)::bigint into cents from public.orders where id = o;
  r := public.settle_course_order(o, now() - interval '1 day', intent, cents, 'mxn', null, null);
  if r ->> 'status' is distinct from 'paid' then raise exception 'pay no pudo pagar %', r; end if;
  return o;
end $$;

-- Una orden pendiente, sin pagar
create or replace function pg_temp.pending(u text, p text, m text) returns uuid language plpgsql as $$
declare
  o uuid;
begin
  o := (public.open_course_order(pg_temp.id(u), pg_temp.id(p), m) ->> 'order_id')::uuid;
  if o is null then raise exception 'pending no pudo abrir la orden de %', u; end if;
  return o;
end $$;

-- La solicitud de devolución de una orden, pedida por su dueño
create or replace function pg_temp.request(u text, o uuid) returns uuid language plpgsql as $$
declare
  r jsonb;
begin
  r := pg_temp.run_as(u, format('select public.request_course_refund(%L, %L)', o, 'Ya no la voy a usar'))::jsonb;
  if r ->> 'ok' is distinct from 'true' then raise exception 'request no pudo pedir la devolución %', r; end if;
  return (r ->> 'request_id')::uuid;
end $$;

-- Los correos de un tipo con esa clave
create or replace function pg_temp.mails(p_kind text, p_key text) returns bigint language sql as $$
  select count(*) from public.email_outbox o where o.kind = p_kind and o.dedupe_key = p_key
$$;

-- Los correos de un tipo para una cuenta
create or replace function pg_temp.mails_to(p_kind text, u text) returns bigint language sql as $$
  select count(*) from public.email_outbox o where o.kind = p_kind and o.recipient_user = pg_temp.id(u)
$$;

-- Lo que lleva el correo con esa clave
create or replace function pg_temp.mail_data(p_key text) returns jsonb language sql as $$
  select o.data from public.email_outbox o where o.dedupe_key = p_key
$$;

-- En qué quedó el correo con esa clave, estado y motivo
create or replace function pg_temp.mail_state(p_key text) returns text language sql as $$
  select o.status || ':' || coalesce(o.last_error, '') from public.email_outbox o where o.dedupe_key = p_key
$$;

-- Los avisos de apertura en la cola para los registros de esta prueba
create or replace function pg_temp.open_mails() returns bigint language sql as $$
  select count(*) from public.email_outbox o
  where o.kind = 'waitlist_course_open'
    and o.recipient_waitlist in (
      select w.id from public.course_waitlist w
      where w.upcoming_course_id in (pg_temp.id('UP1'), pg_temp.id('UP2'), pg_temp.id('UP3')))
$$;

create or replace function pg_temp.delivery(p_value text) returns void language sql as $$
  update public.platform_settings set value = p_value::jsonb where key = 'email_delivery'
$$;

-- Los renglones de la bitácora de una acción sobre un destino
create or replace function pg_temp.logged(p_action text, p_target text) returns bigint language sql as $$
  select count(*) from public.admin_course_actions a where a.action = p_action and a.target_id = p_target
$$;

begin;

-- Lo que ya estaba en la cola por otras pruebas se aparta, para que no entre en los lotes de E5. Se deshace al final
update public.email_outbox set send_after = now() + interval '1 day' where status in ('queued', 'failed');

-- ===================================================================== P1. Forma y permisos
select pg_temp.expect(
  (select count(*) from public.email_kinds where kind in ('course_refund_resolved', 'course_refund_done',
     'waitlist_course_open', 'course_access_granted', 'course_payment_expired')) = 5,
  'P1. Faltan tipos de correo');
select pg_temp.expect(
  exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'course_waitlist'
     and column_name = 'open_notice_at' and data_type = 'timestamp with time zone'),
  'P1. Falta course_waitlist.open_notice_at');
select pg_temp.expect(
  (select count(*) from pg_trigger t where not t.tgisinternal and (
     (t.tgrelid = 'public.course_refund_requests'::regclass and t.tgname = 'course_refund_requests_email')
     or (t.tgrelid = 'public.course_order_reversals'::regclass and t.tgname = 'course_order_reversals_email')
     or (t.tgrelid = 'public.orders'::regclass and t.tgname = 'orders_payment_expired_email')
     or (t.tgrelid = 'public.email_outbox'::regclass and t.tgname = 'email_outbox_exhausted'))) = 4,
  'P1. Faltan disparadores');
select pg_temp.expect(
  (select pg_get_constraintdef(oid) like '%''upcoming_open_notified''%'
     and pg_get_constraintdef(oid) like '%''access_email_sent''%'
     -- Los de antes siguen
     and pg_get_constraintdef(oid) like '%''access_granted''%'
     and pg_get_constraintdef(oid) like '%''email_requeued''%'
     and pg_get_constraintdef(oid) like '%''upcoming_waitlist_removed''%'
     and pg_get_constraintdef(oid) like '%''feature_flag_set''%'
   from pg_constraint where conrelid = 'public.admin_course_actions'::regclass
     and conname = 'admin_course_actions_action_check'),
  'P1. El CHECK de la bitácora perdió tipos o no sumó los nuevos');
select pg_temp.expect(
  public.admin_action_group('upcoming_open_notified') = 'content'
  and public.admin_action_group('access_email_sent') = 'other',
  'P1. Los tipos nuevos debían caer en su grupo de la bitácora global');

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
      and p.proname in ('email_delivery_state', 'course_refund_request_email', 'course_order_reversal_email',
        'order_payment_expired_email', 'upcoming_open_pending', 'upcoming_coupon_ready',
        'admin_upcoming_open_preview', 'admin_notify_upcoming_open', 'admin_notify_course_access',
        'email_outbox_exhausted')
  loop
    n := n + 1;
    if r.proacl is null or exists (select 1 from aclexplode(r.proacl) a where a.grantee = 0) then
      raise exception 'FALLA P1. public puede ejecutar %', r.f;
    end if;
    if not r.prosecdef or not r.pinned then
      raise exception 'FALLA P1. % no es security definer con search_path fijo', r.f;
    end if;
  end loop;
  if n <> 10 then raise exception 'FALLA P1. Se esperaban 10 funciones y hay %', n; end if;
end $$;

select pg_temp.expect(
  has_function_privilege('authenticated', 'public.admin_upcoming_open_preview(uuid)', 'execute')
  and has_function_privilege('authenticated', 'public.admin_notify_upcoming_open(uuid, text)', 'execute')
  and has_function_privilege('authenticated', 'public.admin_notify_course_access(uuid)', 'execute')
  and not has_function_privilege('anon', 'public.admin_upcoming_open_preview(uuid)', 'execute')
  and not has_function_privilege('anon', 'public.admin_notify_upcoming_open(uuid, text)', 'execute')
  and not has_function_privilege('anon', 'public.admin_notify_course_access(uuid)', 'execute')
  and not has_function_privilege('service_role', 'public.admin_notify_upcoming_open(uuid, text)', 'execute')
  and not has_function_privilege('service_role', 'public.admin_notify_course_access(uuid)', 'execute'),
  'P1. Las tres funciones del panel son solo para quien tiene sesión');
select pg_temp.expect(
  not has_function_privilege('authenticated', 'public.email_delivery_state(text)', 'execute')
  and not has_function_privilege('authenticated', 'public.upcoming_open_pending(uuid)', 'execute')
  and not has_function_privilege('authenticated', 'public.upcoming_coupon_ready(text)', 'execute')
  and not has_function_privilege('authenticated', 'public.course_refund_request_email()', 'execute')
  and not has_function_privilege('service_role', 'public.course_refund_request_email()', 'execute')
  and not has_function_privilege('authenticated', 'public.course_order_reversal_email()', 'execute')
  and not has_function_privilege('service_role', 'public.course_order_reversal_email()', 'execute')
  and not has_function_privilege('authenticated', 'public.order_payment_expired_email()', 'execute')
  and not has_function_privilege('service_role', 'public.order_payment_expired_email()', 'execute')
  and not has_function_privilege('authenticated', 'public.email_outbox_exhausted()', 'execute')
  and not has_function_privilege('service_role', 'public.email_outbox_exhausted()', 'execute')
  and not has_function_privilege('service_role', 'public.upcoming_open_pending(uuid)', 'execute'),
  'P1. Las ayudas y los disparadores no se ejecutan por la API');
-- Esta migración no toca el reclamo de la cola. Sigue siendo solo del servidor
select pg_temp.expect(
  has_function_privilege('service_role', 'public.claim_email_batch(integer)', 'execute')
  and not has_function_privilege('authenticated', 'public.claim_email_batch(integer)', 'execute')
  and not has_function_privilege('anon', 'public.claim_email_batch(integer)', 'execute'),
  'P1. Solo el servidor reclama la cola');

-- ===================================================================== Preparación, como dueño de la base
insert into auth.users (id, email, raw_user_meta_data)
  select pg_temp.id(k), '5e-' || k || '@x.mx', jsonb_build_object('alias', '5E ' || k)
  from unnest(array['adm', 'in1', 'r1', 'r2', 'r3', 'r4', 'r5', 'r6', 'r7', 'a1', 'a2', 'g1',
    'p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8', 'q1', 'q2', 'q3']) as k;
update public.user_roles set role = 'admin' where user_id = pg_temp.id('adm');
update public.user_roles set role = 'instructor' where user_id = pg_temp.id('in1');

insert into public.subjects (id, slug, title, instructor_id, status, position) values
  (pg_temp.id('S1'), '5e-curso-abierto', '5E Curso Abierto', pg_temp.id('in1'), 'published', 1),
  (pg_temp.id('S2'), '5e-curso-borrador', '5E Curso Borrador', pg_temp.id('in1'), 'draft', 2);
insert into public.blocks (id, subject_id, slug, title, status, position) values
  (pg_temp.id('B1'), pg_temp.id('S1'), '5e-bloque-1', '5E Bloque Uno', 'published', 1);
insert into public.lessons (id, block_id, title, status, position) values
  (pg_temp.id('L1'), pg_temp.id('B1'), '5E Clase Uno', 'published', 1),
  (pg_temp.id('L2'), pg_temp.id('B1'), '5E Clase Dos', 'published', 2);
-- Con duración conocida, para que la solicitud de devolución entre por la regla y no por revisión manual
insert into public.lesson_assets (lesson_id, kind, part, title, duration_seconds, bunny_video_id) values
  (pg_temp.id('L1'), 'video', 1, 'v1', 1000, '5e000000-0000-4000-8000-000000000001'),
  (pg_temp.id('L2'), 'video', 1, 'v2', 1000, '5e000000-0000-4000-8000-000000000002');
insert into public.products (id, kind, lesson_id, block_id, subject_id, plan, access_months, visible) values
  (pg_temp.id('PL1'), 'lesson', pg_temp.id('L1'), null, null, null, 12, true),
  (pg_temp.id('PL2'), 'lesson', pg_temp.id('L2'), null, null, null, 12, true);
insert into public.product_prices (product_id, amount_mxn, billing) values (pg_temp.id('PL1'), 120.00, 'one_time');
insert into public.product_prices (product_id, amount_mxn, billing) values (pg_temp.id('PL2'), 200.00, 'one_time');

-- ===================================================================== P2. El estado del envío y la compuerta
select pg_temp.delivery('{"enabled":false,"paused":[]}');
select pg_temp.expect(public.email_delivery_state('course_refund_done') = 'off', 'P2. Con el envío apagado debía decir off');
select pg_temp.delivery('{"enabled":true,"paused":["course_refund_done"]}');
select pg_temp.expect(
  public.email_delivery_state('course_refund_done') = 'paused' and public.email_delivery_state('course_refund_resolved') = 'on',
  'P2. Un tipo en pausa dice paused y los demás on');
select pg_temp.delivery('{"enabled":true}');
select pg_temp.expect(public.email_delivery_state('course_refund_done') = 'on', 'P2. Sin lista de pausas debía decir on');
select pg_temp.delivery('{"enabled":false,"paused":[]}');

do $$
declare
  before_mail bigint := (select count(*) from public.email_outbox);
  before_log bigint := (select count(*) from public.admin_course_actions);
  k text;
  expected text;
  got text;
begin
  -- Un alumno y un instructor no son admin, un anónimo no tiene permiso y sin sesión no se entra
  foreach k in array array['r1', 'in1', 'anon', 'none'] loop
    expected := case when k = 'none' then '28000' else '42501' end;
    got := pg_temp.state_as(k, format('select public.admin_upcoming_open_preview(%L)', pg_temp.id('UP1')));
    perform pg_temp.expect(got = expected, format('P2. La lectura previa como %s debía dar %s y dio %s', k, expected, got));
    got := pg_temp.state_as(k, format('select public.admin_notify_upcoming_open(%L, %L)', pg_temp.id('UP1'), '5e-curso-abierto'));
    perform pg_temp.expect(got = expected, format('P2. Avisar como %s debía dar %s y dio %s', k, expected, got));
    got := pg_temp.state_as(k, format('select public.admin_notify_course_access(%L)', pg_temp.id('NOPE')));
    perform pg_temp.expect(got = expected, format('P2. Avisar de un acceso como %s debía dar %s y dio %s', k, expected, got));
  end loop;
  perform pg_temp.expect(
    (select count(*) from public.email_outbox) = before_mail
    and (select count(*) from public.admin_course_actions) = before_log,
    'P2. Una llamada rechazada dejó correos o renglones');
end $$;

-- ===================================================================== E1. Devoluciones
select pg_temp.delivery('{"enabled":true,"paused":[]}');

-- Tarjeta. Aprobar avisa una vez, un intento fallido en Stripe no avisa otra vez, y la devolución hecha avisa una vez
do $$
declare
  o uuid := pg_temp.pay('r1', 'PL1', 'pi_5e_r1');
  rid uuid := pg_temp.request('r1', o);
  r jsonb;
  d jsonb;
begin
  perform pg_temp.expect(pg_temp.mails_to('course_refund_resolved', 'r1') = 0, 'E1. Pedir la devolución no debía avisar');
  r := pg_temp.adm(format('select public.admin_resolve_course_refund(%L, %L, null)', rid, 'approve'));
  perform pg_temp.expect(r ->> 'ok' = 'true' and r ->> 'status' = 'approved', 'E1. La solicitud debía aprobarse, ' || r::text);
  d := pg_temp.mail_data('course_refund_resolved:' || rid::text || ':approved');
  perform pg_temp.expect(
    pg_temp.mails_to('course_refund_resolved', 'r1') = 1
    and d = '{"title": "5E Clase Uno", "decision": "approved", "route": "card"}'::jsonb,
    'E1. Aprobar debía dejar un correo con el título y la vía, ' || coalesce(d::text, 'nada'));
  perform pg_temp.expect(
    (select o2.recipient_user = pg_temp.id('r1') and o2.recipient_role is null and o2.status = 'queued' and o2.attempts = 0
     from public.email_outbox o2 where o2.dedupe_key = 'course_refund_resolved:' || rid::text || ':approved'),
    'E1. El correo va a la cuenta que pidió la devolución y queda en la cola');
  -- El primer intento falla en Stripe y la solicitud vuelve de refunding a approved. No es otra decisión
  r := pg_temp.adm(format('select public.admin_begin_course_refund(%L, null)', rid));
  perform pg_temp.expect(r ->> 'ok' = 'true', 'E1. Debía empezar el reembolso, ' || r::text);
  r := pg_temp.adm(format('select public.admin_record_course_refund(%L, null, %L, null, %L)', rid, 'failed', '{}'));
  perform pg_temp.expect(
    (select status = 'approved' from public.course_refund_requests where id = rid)
    and pg_temp.mails_to('course_refund_resolved', 'r1') = 1,
    'E1. Volver de refunding a approved no avisa otra vez');
  perform pg_temp.expect(pg_temp.mails_to('course_refund_done', 'r1') = 0, 'E1. Sin devolución hecha no hay ese correo');
  -- El aviso de Stripe confirma el reembolso. Es lo que quita el acceso y lo que avisa
  perform public.reverse_course_order(o, 'refund', 'evt_5e_r1', '{}'::jsonb, 'pi_5e_r1');
  d := pg_temp.mail_data('course_refund_done:' || o::text);
  perform pg_temp.expect(
    (select status = 'refunded' from public.orders where id = o)
    and pg_temp.mails_to('course_refund_done', 'r1') = 1
    and d = '{"title": "5E Clase Uno", "route": "card"}'::jsonb,
    'E1. La devolución hecha debía dejar un correo con el título y la vía, ' || coalesce(d::text, 'nada'));
  -- Un aviso repetido de Stripe no repite el correo
  perform public.reverse_course_order(o, 'refund', 'evt_5e_r1b', '{}'::jsonb, 'pi_5e_r1');
  perform pg_temp.expect(pg_temp.mails_to('course_refund_done', 'r1') = 1, 'E1. La devolución hecha avisa una sola vez');
end $$;

-- Rechazo con motivo, sin arrobas en la cola. Reabrir no avisa y aprobar después sí
do $$
declare
  o uuid := pg_temp.pay('r2', 'PL1', 'pi_5e_r2');
  rid uuid := pg_temp.request('r2', o);
  r jsonb;
  d jsonb;
begin
  r := pg_temp.adm(format('select public.admin_resolve_course_refund(%L, %L, %L)', rid, 'reject',
    E'  Ya viste la clase.\nEscribe a ayuda@studiare.mx  '));
  perform pg_temp.expect(r ->> 'ok' = 'true', 'E1. La solicitud debía rechazarse, ' || r::text);
  d := pg_temp.mail_data('course_refund_resolved:' || rid::text || ':rejected');
  perform pg_temp.expect(
    d = '{"title": "5E Clase Uno", "decision": "rejected", "note": "Ya viste la clase. Escribe a ayuda (arroba) studiare.mx"}'::jsonb,
    'E1. El rechazo lleva el motivo en una línea y sin arroba, ' || coalesce(d::text, 'nada'));
  perform pg_temp.expect(
    pg_temp.mails_to('course_refund_resolved', 'r2') = 1 and pg_temp.mails_to('course_refund_done', 'r2') = 0,
    'E1. Rechazar deja un solo correo y ninguno de devolución hecha');
  r := pg_temp.adm(format('select public.admin_reopen_course_refund(%L, %L)', rid, 'Se revisa otra vez'));
  perform pg_temp.expect(r ->> 'ok' = 'true', 'E1. La solicitud debía reabrirse, ' || r::text);
  perform pg_temp.expect(pg_temp.mails_to('course_refund_resolved', 'r2') = 1, 'E1. Reabrir no avisa');
  r := pg_temp.adm(format('select public.admin_resolve_course_refund(%L, %L, %L)', rid, 'approve', 'Aprobada tras revisar'));
  perform pg_temp.expect(r ->> 'ok' = 'true', 'E1. La solicitud reabierta debía aprobarse, ' || r::text);
  d := pg_temp.mail_data('course_refund_resolved:' || rid::text || ':approved');
  perform pg_temp.expect(
    pg_temp.mails_to('course_refund_resolved', 'r2') = 2
    -- La nota de una aprobación es interna y no viaja
    and d = '{"title": "5E Clase Uno", "decision": "approved", "route": "card"}'::jsonb,
    'E1. Aprobar después de reabrir avisa de la decisión nueva, ' || coalesce(d::text, 'nada'));
end $$;

-- OXXO. Se devuelve por transferencia, y el correo de la devolución hecha lo dice
do $$
declare
  o uuid := pg_temp.pay('r3', 'PL1', 'pi_5e_r3', 'oxxo');
  rid uuid := pg_temp.request('r3', o);
  r jsonb;
begin
  r := pg_temp.adm(format('select public.admin_resolve_course_refund(%L, %L, null)', rid, 'approve'));
  perform pg_temp.expect(r ->> 'payout' = 'transfer', 'E1. Una compra de OXXO debía aprobarse por transferencia, ' || r::text);
  perform pg_temp.expect(
    pg_temp.mail_data('course_refund_resolved:' || rid::text || ':approved') ->> 'route' = 'transfer',
    'E1. La aprobación de una compra de OXXO dice que regresa por transferencia');
  r := pg_temp.adm(format('select public.admin_complete_course_refund_transfer(%L, %L)', rid, 'SPEI-5E-0001'));
  perform pg_temp.expect(r ->> 'ok' = 'true', 'E1. Debía registrarse la transferencia, ' || r::text);
  perform pg_temp.expect(
    pg_temp.mail_data('course_refund_done:' || o::text) = '{"title": "5E Clase Uno", "route": "transfer"}'::jsonb
    and pg_temp.mails_to('course_refund_done', 'r3') = 1,
    'E1. La devolución por transferencia dice su vía y no lleva la referencia');
end $$;

-- Contracargo. No es una devolución que se le avise al alumno
do $$
declare
  o uuid := pg_temp.pay('r4', 'PL1', 'pi_5e_r4');
  rid uuid := pg_temp.request('r4', o);
begin
  perform public.record_course_dispute(o, 'dp_5e_r4', 'opened', 'pi_5e_r4', '{}'::jsonb);
  perform public.record_course_dispute(o, 'dp_5e_r4', 'lost', 'pi_5e_r4', '{}'::jsonb);
  perform public.reverse_course_order(o, 'chargeback', 'evt_5e_r4', '{}'::jsonb, 'pi_5e_r4');
  perform pg_temp.expect(
    (select count(*) from public.course_order_reversals where order_id = o and reason = 'chargeback') = 1
    and pg_temp.mails_to('course_refund_done', 'r4') = 0 and pg_temp.mails_to('course_refund_resolved', 'r4') = 0,
    'E1. Un contracargo no manda correos de devolución');
end $$;

-- Una devolución hecha directo en Stripe, sin solicitud, también avisa que el acceso terminó
do $$
declare
  o uuid := pg_temp.pay('r5', 'PL1', 'pi_5e_r5');
begin
  perform public.reverse_course_order(o, 'refund', 'evt_5e_r5', '{}'::jsonb, 'pi_5e_r5');
  perform pg_temp.expect(
    pg_temp.mail_data('course_refund_done:' || o::text) = '{"title": "5E Clase Uno", "route": "card"}'::jsonb,
    'E1. Una devolución sin solicitud debía avisar');
end $$;

-- Con el envío apagado no se encola nada, y la resolución sigue
select pg_temp.delivery('{"enabled":false,"paused":[]}');
do $$
declare
  o uuid := pg_temp.pay('r6', 'PL1', 'pi_5e_r6');
  rid uuid := pg_temp.request('r6', o);
  r jsonb;
begin
  r := pg_temp.adm(format('select public.admin_resolve_course_refund(%L, %L, null)', rid, 'approve'));
  perform pg_temp.expect(r ->> 'ok' = 'true', 'E1. Con el envío apagado la solicitud debía aprobarse igual, ' || r::text);
  perform public.reverse_course_order(o, 'refund', 'evt_5e_r6', '{}'::jsonb, 'pi_5e_r6');
  perform pg_temp.expect(
    (select status = 'refunded' from public.orders where id = o)
    and pg_temp.mails_to('course_refund_resolved', 'r6') = 0 and pg_temp.mails_to('course_refund_done', 'r6') = 0,
    'E1. Con el envío apagado no se encola ningún correo de devolución');
end $$;

-- Con la cola rota la resolución y la reversa siguen. El correo es de cortesía
select pg_temp.delivery('{"enabled":true,"paused":[]}');
create or replace function public.e5_break_outbox() returns trigger language plpgsql as $$
begin raise exception 'cola rota a propósito'; end $$;
do $$
declare
  o uuid := pg_temp.pay('r7', 'PL1', 'pi_5e_r7');
  rid uuid := pg_temp.request('r7', o);
  r jsonb;
begin
  -- La cola se rompe con la compra y la solicitud ya hechas, para que lo único que falle sea el correo
  execute 'create trigger e5_break before insert on public.email_outbox for each row execute function public.e5_break_outbox()';
  r := pg_temp.adm(format('select public.admin_resolve_course_refund(%L, %L, null)', rid, 'approve'));
  perform pg_temp.expect(r ->> 'ok' = 'true', 'E1. Con la cola rota la solicitud debía aprobarse, ' || r::text);
  perform pg_temp.expect((select status = 'approved' from public.course_refund_requests where id = rid),
    'E1. Con la cola rota la solicitud debía quedar aprobada');
  perform public.reverse_course_order(o, 'refund', 'evt_5e_r7', '{}'::jsonb, 'pi_5e_r7');
  perform pg_temp.expect(
    (select status = 'refunded' from public.orders where id = o)
    and (select status = 'refunded' from public.course_refund_requests where id = rid)
    and (select count(*) from public.course_order_reversals where order_id = o) = 1
    and pg_temp.mails_to('course_refund_resolved', 'r7') = 0 and pg_temp.mails_to('course_refund_done', 'r7') = 0,
    'E1. Con la cola rota la devolución debía cerrarse igual y sin correo');
  execute 'drop trigger e5_break on public.email_outbox';
end $$;

-- Ningún correo de devolución lleva montos, direcciones ni referencias
select pg_temp.expect(
  (select count(*) > 0 and bool_and((o.data - 'title' - 'decision' - 'route' - 'note') = '{}'::jsonb
     and strpos(o.data::text, '@') = 0 and o.dedupe_key not like '%@%')
   from public.email_outbox o where o.kind in ('course_refund_resolved', 'course_refund_done')
     and o.recipient_user in (pg_temp.id('r1'), pg_temp.id('r2'), pg_temp.id('r3'), pg_temp.id('r5'))),
  'E1. Los correos de devolución solo llevan título, decisión, vía y motivo');

-- ===================================================================== E2. Aviso de apertura
select pg_temp.delivery('{"enabled":false,"paused":[]}');
insert into public.upcoming_courses (id, slug, title, blurb, sort, is_listed, discount_pct, discount_days, early_code) values
  (pg_temp.id('UP1'), '5e-curso-abierto', '5E Curso Abierto', '', 990, false, 15, 14, 'E5ABRE15'),
  (pg_temp.id('UP2'), '5e-otro-proximo', '5E Otro Próximo', '', 991, false, 0, 0, null),
  (pg_temp.id('UP3'), '5e-proximo-quitado', '5E Próximo Quitado', '', 992, false, 0, 0, null);
update public.upcoming_courses set removed_at = now() where id = pg_temp.id('UP3');
-- a1 se negó a las finalidades secundarias DESPUÉS de registrarse. a2 se había negado antes, y luego se registró y
-- aceptó recibir correos de este curso. Vale lo último que dijo cada quien
insert into public.privacy_acceptances (user_id, notice_version, accepted_at, marketing_opt_out) values
  (pg_temp.id('a1'), 'v-prueba', now() - interval '1 hour', true),
  (pg_temp.id('a2'), 'v-prueba', now() - interval '10 days', true);
insert into public.course_waitlist (id, upcoming_course_id, name, email_norm, interest, consent_at, discount_pct,
  discount_days, user_id, open_notice_at, created_at) values
  -- Sin cuenta, con la promesa del descuento
  (pg_temp.id('W1'), pg_temp.id('UP1'), 'Uno Prueba', 'uno.5e@ejemplo.mx', 'thesis', now() - interval '2 days', 15, 14,
    null, null, now() - interval '5 days'),
  -- Llegó cuando ya no quedaban códigos. Se le avisa sin código
  (pg_temp.id('W2'), pg_temp.id('UP1'), 'Dos Prueba', 'dos.5e@ejemplo.mx', 'thesis', now() - interval '2 days', 0, 0,
    null, null, now() - interval '4 days'),
  -- Su cuenta se negó después. Queda fuera
  (pg_temp.id('W3'), pg_temp.id('UP1'), 'Tres Prueba', 'tres.5e@ejemplo.mx', 'thesis', now() - interval '2 days', 15, 14,
    pg_temp.id('a1'), null, now() - interval '3 days'),
  -- Mismo correo que la cuenta a2, que se negó antes de registrarse. Entra
  (pg_temp.id('W4'), pg_temp.id('UP1'), 'Cuatro Prueba', '5e-a2@x.mx', 'thesis', now() - interval '2 days', 15, 14,
    null, null, now() - interval '2 days'),
  -- Ya se le avisó
  (pg_temp.id('W5'), pg_temp.id('UP1'), 'Cinco Prueba', 'cinco.5e@ejemplo.mx', 'thesis', now() - interval '2 days', 15, 14,
    null, now() - interval '1 day', now() - interval '1 day'),
  -- De otro curso próximo. No le toca
  (pg_temp.id('W6'), pg_temp.id('UP2'), 'Seis Prueba', 'seis.5e@ejemplo.mx', 'thesis', now() - interval '2 days', 0, 0,
    null, null, now() - interval '1 day');

do $$
declare
  up text := pg_temp.id('UP1')::text;
  v jsonb;
  d jsonb;
  ok boolean;
begin
  -- La lectura previa cuenta y no manda nada
  v := pg_temp.adm(format('select public.admin_upcoming_open_preview(%L)', up));
  perform pg_temp.expect(
    (v ->> 'total')::integer = 5 and (v ->> 'already')::integer = 1 and (v ->> 'pending')::integer = 3
    and (v ->> 'with_code')::integer = 2 and (v ->> 'opted_out')::integer = 1
    and v ->> 'coupon_code' = 'E5ABRE15' and v -> 'coupon_ready' = 'false'::jsonb and v ->> 'delivery' = 'off'
    and v ->> 'suggested' = '5e-curso-abierto'
    and v -> 'subjects' @> '[{"slug": "5e-curso-abierto", "title": "5E Curso Abierto"}]'::jsonb
    and not (v -> 'subjects' @> '[{"slug": "5e-curso-borrador"}]'::jsonb),
    'E2. La lectura previa, ' || v::text);
  -- Sin la lista de cursos publicados, que trae también los de otras pruebas
  perform pg_temp.expect((v - 'subjects')::text not like '%@%' and (v - 'subjects')::text not ilike '%prueba%',
    'E2. La lectura previa no lleva nombres ni correos');
  perform pg_temp.expect(pg_temp.open_mails() = 0, 'E2. La lectura previa no encola nada');
  v := pg_temp.adm(format('select public.admin_upcoming_open_preview(%L)', pg_temp.id('UP2')));
  perform pg_temp.expect(
    (v ->> 'total')::integer = 1 and (v ->> 'pending')::integer = 1 and (v ->> 'with_code')::integer = 0
    and v -> 'coupon_code' = 'null'::jsonb and v -> 'suggested' = 'null'::jsonb,
    'E2. La lectura previa de otro curso cuenta solo los suyos, ' || v::text);
  perform pg_temp.expect(
    pg_temp.state_as('adm', format('select public.admin_upcoming_open_preview(%L)', pg_temp.id('UP3'))) = '22023'
    and pg_temp.state_as('adm', format('select public.admin_notify_upcoming_open(%L, %L)', pg_temp.id('UP3'), '5e-curso-abierto')) = '22023'
    and pg_temp.state_as('adm', format('select public.admin_upcoming_open_preview(%L)', pg_temp.id('NOPE'))) = '22023',
    'E2. Un curso próximo eliminado o que no existe da 22023');

  -- Con el envío apagado se niega
  v := pg_temp.adm(format('select public.admin_notify_upcoming_open(%L, %L)', up, '5e-curso-abierto'));
  perform pg_temp.expect(v = '{"ok": false, "reason": "delivery_off"}'::jsonb, 'E2. Con el envío apagado, ' || v::text);
  perform pg_temp.delivery('{"enabled":true,"paused":[]}');
  -- Con un curso sin publicar o que no existe se niega
  v := pg_temp.adm(format('select public.admin_notify_upcoming_open(%L, %L)', up, '5e-curso-borrador'));
  perform pg_temp.expect(v = '{"ok": false, "reason": "subject_not_published"}'::jsonb, 'E2. Con un curso en borrador, ' || v::text);
  v := pg_temp.adm(format('select public.admin_notify_upcoming_open(%L, %L)', up, '5e-no-existe'));
  perform pg_temp.expect(v = '{"ok": false, "reason": "subject_not_published"}'::jsonb, 'E2. Con un curso que no existe, ' || v::text);
  v := pg_temp.adm(format('select public.admin_notify_upcoming_open(%L, null)', up));
  perform pg_temp.expect(v = '{"ok": false, "reason": "subject_not_published"}'::jsonb, 'E2. Sin curso, ' || v::text);
  -- Sin el cupón del código se niega, también si existe y está apagado
  v := pg_temp.adm(format('select public.admin_notify_upcoming_open(%L, %L)', up, '5e-curso-abierto'));
  perform pg_temp.expect(v = '{"ok": false, "reason": "coupon_missing"}'::jsonb, 'E2. Sin el cupón, ' || v::text);
  insert into public.coupons (code, kind, percent_off, active) values ('E5ABRE15', 'percent', 15, false);
  v := pg_temp.adm(format('select public.admin_notify_upcoming_open(%L, %L)', up, '5e-curso-abierto'));
  perform pg_temp.expect(v = '{"ok": false, "reason": "coupon_missing"}'::jsonb, 'E2. Con el cupón apagado, ' || v::text);
  perform pg_temp.expect(
    pg_temp.open_mails() = 0
    and (select count(*) from public.course_waitlist where upcoming_course_id = pg_temp.id('UP1') and open_notice_at is not null) = 1
    and pg_temp.logged('upcoming_open_notified', up) = 0,
    'E2. Una llamada que se niega no encola, no marca y no deja renglón');
  update public.coupons set active = true where code = 'E5ABRE15';
  v := pg_temp.adm(format('select public.admin_upcoming_open_preview(%L)', up));
  perform pg_temp.expect(v -> 'coupon_ready' = 'true'::jsonb and v ->> 'delivery' = 'on',
    'E2. Con el cupón vigente la lectura previa lo dice, ' || v::text);

  -- Ahora sí. El slug llega con espacios y mayúsculas y se guarda el del curso
  v := pg_temp.adm(format('select public.admin_notify_upcoming_open(%L, %L)', up, '  5E-Curso-Abierto '));
  perform pg_temp.expect(v = '{"ok": true, "queued": 3, "with_code": 2}'::jsonb, 'E2. Debía encolar tres, ' || v::text);
  perform pg_temp.expect(
    (select count(*) = 3 and bool_and(o.recipient_user is null and o.recipient_role is null and o.status = 'queued'
        and o.dedupe_key = 'waitlist_course_open:' || o.recipient_waitlist::text
        and strpos(o.data::text, '@') = 0 and o.data::text not ilike '%prueba%')
     from public.email_outbox o where o.kind = 'waitlist_course_open'
       and o.recipient_waitlist in (select w.id from public.course_waitlist w where w.upcoming_course_id = pg_temp.id('UP1')))
    and (select array_agg(o.recipient_waitlist order by o.recipient_waitlist) from public.email_outbox o
          where o.kind = 'waitlist_course_open'
            and o.recipient_waitlist in (select w.id from public.course_waitlist w where w.upcoming_course_id = pg_temp.id('UP1')))
      = (select array_agg(x order by x) from unnest(array[pg_temp.id('W1'), pg_temp.id('W2'), pg_temp.id('W4')]) as x),
    'E2. Un correo por registro pendiente de ese curso, sin nombres ni direcciones');
  d := pg_temp.mail_data('waitlist_course_open:' || pg_temp.id('W1')::text);
  perform pg_temp.expect(
    d = '{"title": "5E Curso Abierto", "slug": "5e-curso-abierto", "code": "E5ABRE15", "discountPct": 15}'::jsonb,
    'E2. A quien se le prometió descuento le llega el código, ' || coalesce(d::text, 'nada'));
  d := pg_temp.mail_data('waitlist_course_open:' || pg_temp.id('W2')::text);
  perform pg_temp.expect(d = '{"title": "5E Curso Abierto", "slug": "5e-curso-abierto"}'::jsonb,
    'E2. A quien no se le prometió descuento no le llega código, ' || coalesce(d::text, 'nada'));
  perform pg_temp.expect(
    (select count(*) from public.course_waitlist w where w.id in (pg_temp.id('W1'), pg_temp.id('W2'), pg_temp.id('W4'))
       and w.open_notice_at is not null) = 3
    and (select w.open_notice_at is null from public.course_waitlist w where w.id = pg_temp.id('W3'))
    and (select w.open_notice_at is null from public.course_waitlist w where w.id = pg_temp.id('W6')),
    'E2. Se marca a quien se le avisó, y no a quien se negó ni a los de otro curso');
  perform pg_temp.expect(
    (select count(*) from public.admin_course_actions a where a.action = 'upcoming_open_notified'
       and a.actor_id = pg_temp.id('adm') and a.target_id = up and a.target_user is null
       and a.detail ->> 'slug' = '5e-curso-abierto' and a.detail ->> 'subject' = '5e-curso-abierto'
       and (a.detail ->> 'queued')::integer = 3 and (a.detail ->> 'with_code')::integer = 2
       and a.detail::text not like '%@%' and a.detail::text not ilike '%prueba%') = 1,
    'E2. Avisar deja su renglón, con cuántos y sin nombres ni correos');

  -- Repetir no manda nada dos veces ni deja otro renglón
  v := pg_temp.adm(format('select public.admin_notify_upcoming_open(%L, %L)', up, '5e-curso-abierto'));
  perform pg_temp.expect(v = '{"ok": true, "queued": 0, "with_code": 0}'::jsonb, 'E2. Repetir no encola, ' || v::text);
  perform pg_temp.expect(
    pg_temp.open_mails() = 3 and pg_temp.logged('upcoming_open_notified', up) = 1,
    'E2. Repetir no duplica correos ni renglones');
  v := pg_temp.adm(format('select public.admin_upcoming_open_preview(%L)', up));
  perform pg_temp.expect(
    (v ->> 'total')::integer = 5 and (v ->> 'already')::integer = 4 and (v ->> 'pending')::integer = 0
    and (v ->> 'opted_out')::integer = 1,
    'E2. Después de avisar la lectura previa lo refleja, ' || v::text);

  -- Alguien que se registra después recibe el suyo. Con el tipo en pausa se encola igual y espera
  perform pg_temp.delivery('{"enabled":true,"paused":["waitlist_course_open"]}');
  insert into public.course_waitlist (id, upcoming_course_id, name, email_norm, interest, consent_at, discount_pct,
    discount_days) values
    (pg_temp.id('W7'), pg_temp.id('UP1'), 'Siete Prueba', 'siete.5e@ejemplo.mx', 'thesis', now(), 15, 14);
  v := pg_temp.adm(format('select public.admin_upcoming_open_preview(%L)', up));
  perform pg_temp.expect((v ->> 'pending')::integer = 1 and v ->> 'delivery' = 'paused',
    'E2. Con el tipo en pausa la lectura previa lo dice, ' || v::text);
  v := pg_temp.adm(format('select public.admin_notify_upcoming_open(%L, %L)', up, '5e-curso-abierto'));
  perform pg_temp.expect(v = '{"ok": true, "queued": 1, "with_code": 1}'::jsonb, 'E2. Debía encolar al nuevo, ' || v::text);
  perform pg_temp.expect(
    pg_temp.mails('waitlist_course_open', 'waitlist_course_open:' || pg_temp.id('W7')::text) = 1
    and pg_temp.open_mails() = 4 and pg_temp.logged('upcoming_open_notified', up) = 2,
    'E2. El registro nuevo recibe uno y los demás no reciben otro');

  -- Una baja borra el registro y con él su correo pendiente
  ok := pg_temp.run_as('adm', format('select public.admin_remove_waitlist_entry(%L)', pg_temp.id('W7')))::boolean;
  perform pg_temp.expect(ok, 'E2. La baja debía dar verdadero');
  perform pg_temp.expect(
    (select count(*) from public.email_outbox o where o.dedupe_key = 'waitlist_course_open:' || pg_temp.id('W7')::text) = 0
    and pg_temp.open_mails() = 3,
    'E2. La baja se lleva el correo pendiente de ese registro');
  -- El otro curso sigue sin tocar
  perform pg_temp.expect(
    (select count(*) from public.email_outbox o where o.recipient_waitlist = pg_temp.id('W6')) = 0,
    'E2. Nadie de otro curso recibió el aviso');
end $$;

-- ===================================================================== E3. Acceso dado a mano
select pg_temp.delivery('{"enabled":false,"paused":[]}');
do $$
declare
  g uuid;
  g2 uuid;
  g3 uuid;
  bought uuid;
  v jsonb;
  d jsonb;
  ends timestamptz;
begin
  g := pg_temp.run_as('adm', format('select public.admin_give_course_access(%L, %L, %L, %L, %L)',
    pg_temp.id('g1'), 'lesson', pg_temp.id('L1'), now() + interval '30 days', 'Cortesía de prueba'))::uuid;
  perform pg_temp.expect(pg_temp.mails_to('course_access_granted', 'g1') = 0, 'E3. Dar un acceso no manda correo por sí solo');
  v := pg_temp.adm(format('select public.admin_notify_course_access(%L)', g));
  perform pg_temp.expect(v = '{"ok": false, "reason": "delivery_off"}'::jsonb, 'E3. Con el envío apagado, ' || v::text);
  perform pg_temp.expect(
    pg_temp.mails_to('course_access_granted', 'g1') = 0 and pg_temp.logged('access_email_sent', g::text) = 0,
    'E3. Con el envío apagado no hay correo ni renglón');
  perform pg_temp.delivery('{"enabled":true,"paused":[]}');

  v := pg_temp.adm(format('select public.admin_notify_course_access(%L)', g));
  perform pg_temp.expect(v = '{"ok": true}'::jsonb, 'E3. Debía avisar, ' || v::text);
  d := pg_temp.mail_data('course_access_granted:' || g::text);
  select ends_at into ends from public.access_grants where id = g;
  perform pg_temp.expect(
    pg_temp.mails_to('course_access_granted', 'g1') = 1
    and d ->> 'scope' = 'lesson' and d ->> 'title' = '5E Clase Uno' and (d ->> 'accessEnd')::timestamptz = ends
    and (d - 'scope' - 'title' - 'accessEnd') = '{}'::jsonb and strpos(d::text, '@') = 0
    -- La nota del admin es interna y no viaja
    and d::text not ilike '%cortes%',
    'E3. El correo lleva qué se abrió y hasta cuándo, nada más, ' || coalesce(d::text, 'nada'));
  perform pg_temp.expect(
    (select count(*) from public.admin_course_actions a where a.action = 'access_email_sent'
       and a.actor_id = pg_temp.id('adm') and a.target_user = pg_temp.id('g1') and a.target_id = g::text
       and a.detail = '{"scope": "lesson"}'::jsonb) = 1,
    'E3. Avisar de un acceso deja su renglón');
  -- Una vez por acceso
  v := pg_temp.adm(format('select public.admin_notify_course_access(%L)', g));
  perform pg_temp.expect(v = '{"ok": false, "reason": "already_sent"}'::jsonb, 'E3. La segunda vez, ' || v::text);
  perform pg_temp.expect(
    pg_temp.mails_to('course_access_granted', 'g1') = 1 and pg_temp.logged('access_email_sent', g::text) = 1,
    'E3. Repetir no duplica el correo ni el renglón');

  -- Las herramientas no llevan título
  g2 := pg_temp.run_as('adm', format('select public.admin_give_course_access(%L, %L, null, %L, null)',
    pg_temp.id('g1'), 'tools', now() + interval '30 days'))::uuid;
  v := pg_temp.adm(format('select public.admin_notify_course_access(%L)', g2));
  perform pg_temp.expect(v = '{"ok": true}'::jsonb, 'E3. Debía avisar de las herramientas, ' || v::text);
  d := pg_temp.mail_data('course_access_granted:' || g2::text);
  perform pg_temp.expect(d ->> 'scope' = 'tools' and not d ? 'title' and d ? 'accessEnd',
    'E3. El correo de las herramientas va sin título, ' || coalesce(d::text, 'nada'));

  -- Un acceso quitado no se avisa
  g3 := pg_temp.run_as('adm', format('select public.admin_give_course_access(%L, %L, %L, %L, null)',
    pg_temp.id('g1'), 'lesson', pg_temp.id('L2'), now() + interval '30 days'))::uuid;
  perform pg_temp.run_as('adm', format('select public.admin_revoke_course_access(%L, %L)', g3, 'Baja de prueba'));
  v := pg_temp.adm(format('select public.admin_notify_course_access(%L)', g3));
  perform pg_temp.expect(v = '{"ok": false, "reason": "not_active"}'::jsonb, 'E3. Un acceso quitado, ' || v::text);
  -- Un acceso de compra no es a mano, y uno que no existe tampoco
  select a.id into bought from public.access_grants a where a.user_id = pg_temp.id('r2') and a.source = 'purchase' limit 1;
  v := pg_temp.adm(format('select public.admin_notify_course_access(%L)', bought));
  perform pg_temp.expect(bought is not null and v = '{"ok": false, "reason": "not_manual"}'::jsonb,
    'E3. Un acceso de compra, ' || coalesce(v::text, 'nada'));
  v := pg_temp.adm(format('select public.admin_notify_course_access(%L)', pg_temp.id('NOPE')));
  perform pg_temp.expect(v = '{"ok": false, "reason": "not_found"}'::jsonb, 'E3. Un acceso que no existe, ' || v::text);
  perform pg_temp.expect(
    pg_temp.mails_to('course_access_granted', 'g1') = 2
    and (select count(*) from public.admin_course_actions where action = 'access_email_sent'
          and target_user = pg_temp.id('g1')) = 2,
    'E3. Solo los dos avisos que sí salieron dejaron correo y renglón');
end $$;

-- ===================================================================== E4. Pago en espera que venció
select pg_temp.delivery('{"enabled":true,"paused":[]}');
create temp table e4 (k text primary key, o uuid) on commit drop;
grant select on e4 to authenticated;

do $$
declare
  o uuid;
  c jsonb;
  v uuid;
  d jsonb;
  cents bigint;
begin
  -- OXXO con su ficha ya avisada, cerrada como vencida
  o := pg_temp.pending('p1', 'PL1', 'oxxo');
  insert into e4 values ('p1', o);
  perform pg_temp.expect(public.enqueue_course_pending_email(o), 'E4. El aviso de pago pendiente de p1 debía encolarse');
  perform pg_temp.expect(pg_temp.mail_state('course_payment_pending:' || o::text) = 'queued:',
    'E4. El aviso de pago pendiente de p1 debía esperar en la cola');
  perform pg_temp.expect(public.close_pending_order(o, 'expired'), 'E4. La orden de p1 debía cerrarse');
  perform pg_temp.expect(pg_temp.mail_state('course_payment_pending:' || o::text) = 'skipped:stale',
    'E4. El aviso de pago pendiente de una orden vencida ya no debía salir');
  d := pg_temp.mail_data('course_payment_expired:' || o::text);
  perform pg_temp.expect(
    pg_temp.mails_to('course_payment_expired', 'p1') = 1
    and d ->> 'orderId' = o::text and d ->> 'title' = '5E Clase Uno' and (d ->> 'amountMxn')::numeric = 120
    and d ->> 'method' = 'oxxo' and (d ->> 'expiredAt')::timestamptz = now()
    and (d - 'orderId' - 'title' - 'amountMxn' - 'method' - 'expiredAt') = '{}'::jsonb and strpos(d::text, '@') = 0,
    'E4. La ficha vencida de p1, ' || coalesce(d::text, 'nada'));
  -- Cerrar otra vez no cambia nada
  perform pg_temp.expect(not public.close_pending_order(o, 'expired'), 'E4. Una orden cerrada no se cierra otra vez');
  perform pg_temp.expect(pg_temp.mails_to('course_payment_expired', 'p1') = 1, 'E4. Una compra avisa una sola vez');

  -- OXXO que nunca dio ficha (sin aviso de pago pendiente), cerrada como vencida. No hay ficha que avisar
  o := pg_temp.pending('p2', 'PL1', 'oxxo');
  perform public.close_pending_order(o, 'expired');
  perform pg_temp.expect(pg_temp.mails_to('course_payment_expired', 'p2') = 0,
    'E4. Una sesión que venció antes de dar la ficha no avisa');

  -- SPEI que Stripe da por fallida. Avisa aunque el aviso de pago pendiente no esté en la cola
  o := pg_temp.pending('p3', 'PL2', 'spei');
  perform public.close_pending_order(o, 'failed');
  d := pg_temp.mail_data('course_payment_expired:' || o::text);
  perform pg_temp.expect(
    pg_temp.mails_to('course_payment_expired', 'p3') = 1 and d ->> 'method' = 'spei'
    and (d ->> 'amountMxn')::numeric = 200 and d ->> 'title' = '5E Clase Dos',
    'E4. El pago por SPEI que falló, ' || coalesce(d::text, 'nada'));

  -- Tarjeta. No es un pago en espera
  o := pg_temp.pending('p4', 'PL1', 'card');
  perform public.close_pending_order(o, 'failed');
  perform pg_temp.expect(pg_temp.mails_to('course_payment_expired', 'p4') = 0, 'E4. Una tarjeta rechazada no manda este correo');

  -- OXXO cancelada por el alumno, con su ficha avisada. Cancelar no es vencer
  o := pg_temp.pending('p5', 'PL1', 'oxxo');
  insert into e4 values ('p5', o);
  perform pg_temp.expect(public.enqueue_course_pending_email(o), 'E4. El aviso de pago pendiente de p5 debía encolarse');
  perform public.close_pending_order(o, 'canceled');
  perform pg_temp.expect(pg_temp.mails_to('course_payment_expired', 'p5') = 0, 'E4. Una compra cancelada no avisa');
  perform pg_temp.expect(pg_temp.mail_state('course_payment_pending:' || o::text) = 'skipped:stale',
    'E4. El aviso de pago pendiente de una orden cancelada ya no debía salir');

  -- Una compra del carrito por OXXO. Cierra dos órdenes y deja UN correo, con el total de la compra
  c := public.open_course_checkout(pg_temp.id('p6'), array[pg_temp.id('PL1'), pg_temp.id('PL2')], 'oxxo', null, 32000);
  v := (c ->> 'checkout_id')::uuid;
  perform pg_temp.expect(v is not null, 'E4. La compra del carrito no se abrió, ' || c::text);
  insert into e4 values ('p6', v);
  perform pg_temp.expect(public.enqueue_cart_pending_email(v), 'E4. El aviso de pago pendiente del carrito debía encolarse');
  perform pg_temp.expect(public.close_cart_for_session(v, null, 'expired'), 'E4. La compra del carrito debía cerrarse');
  d := pg_temp.mail_data('course_payment_expired:checkout:' || v::text);
  perform pg_temp.expect(
    (select count(*) = 2 and bool_and(status = 'expired') from public.orders where checkout_id = v)
    and pg_temp.mails_to('course_payment_expired', 'p6') = 1
    and d ->> 'checkoutId' = v::text and (d ->> 'amountMxn')::numeric = 320 and d ->> 'method' = 'oxxo'
    and coalesce(d ->> 'title', '') <> '' and not d ? 'orderId' and strpos(d::text, '@') = 0,
    'E4. La compra del carrito deja un solo correo, ' || coalesce(d::text, 'nada'));
  perform pg_temp.expect(pg_temp.mail_state('course_payment_pending:checkout:' || v::text) = 'skipped:stale',
    'E4. El aviso de pago pendiente de una compra del carrito vencida ya no debía salir');

  -- Una orden que se paga no avisa de vencimiento, y su aviso de pago pendiente que seguía en la cola ya no sale
  o := pg_temp.pending('p7', 'PL1', 'oxxo');
  perform pg_temp.expect(public.enqueue_course_pending_email(o), 'E4. El aviso de pago pendiente de p7 debía encolarse');
  select (charged_mxn * 100)::bigint into cents from public.orders where id = o;
  c := public.settle_course_order(o, now() - interval '1 day', 'pi_5e_p7', cents, 'mxn', null, null);
  perform pg_temp.expect(c ->> 'status' is not distinct from 'paid', 'E4. La orden de p7 debía pagarse, ' || c::text);
  perform pg_temp.expect(pg_temp.mails_to('course_payment_expired', 'p7') = 0, 'E4. Una compra pagada no avisa de vencimiento');
  perform pg_temp.expect(pg_temp.mail_state('course_payment_pending:' || o::text) = 'skipped:stale',
    'E4. El aviso de pago pendiente de una orden ya pagada no debía salir');
  -- Un aviso que ya salió no se toca
  o := pg_temp.pending('q1', 'PL1', 'oxxo');
  perform pg_temp.expect(public.enqueue_course_pending_email(o), 'E4. El aviso de pago pendiente de q1 debía encolarse');
  update public.email_outbox set status = 'sent', sent_at = now() where dedupe_key = 'course_payment_pending:' || o::text;
  perform public.close_pending_order(o, 'canceled');
  perform pg_temp.expect(pg_temp.mail_state('course_payment_pending:' || o::text) = 'sent:',
    'E4. Un aviso de pago pendiente que ya salió se queda como enviado');
end $$;

-- Con el envío apagado no se encola, y con la cola rota la orden se cierra igual
select pg_temp.delivery('{"enabled":false,"paused":[]}');
do $$
declare
  o uuid := pg_temp.pending('p8', 'PL1', 'oxxo');
begin
  perform pg_temp.expect(public.close_pending_order(o, 'failed'), 'E4. Con el envío apagado la orden debía cerrarse');
  perform pg_temp.expect(pg_temp.mails_to('course_payment_expired', 'p8') = 0, 'E4. Con el envío apagado no se encola');
end $$;
select pg_temp.delivery('{"enabled":true,"paused":[]}');
do $$
declare
  o uuid := pg_temp.pending('p7', 'PL2', 'spei');
begin
  execute 'create trigger e5_break before insert on public.email_outbox for each row execute function public.e5_break_outbox()';
  perform pg_temp.expect(public.close_pending_order(o, 'failed'), 'E4. Con la cola rota la orden debía cerrarse');
  perform pg_temp.expect(
    (select status = 'failed' from public.orders where id = o) and pg_temp.mails_to('course_payment_expired', 'p7') = 0,
    'E4. Con la cola rota la orden queda cerrada y sin correo');
  execute 'drop trigger e5_break on public.email_outbox';
end $$;

-- ===================================================================== E5. La cola
-- Lo que hay en la cola de las secciones anteriores sigue ahí. Se suman tres correos a punto de gastar sus intentos.
-- X1 y X2 siguen en queued con cuatro intentos, como queda un correo que send-emails mandó y la base no pudo cerrar.
-- X8 ya estaba en failed con su motivo
insert into public.email_outbox (id, recipient_user, kind, dedupe_key, data, status, attempts, last_error, send_after) values
  (pg_temp.id('X1'), pg_temp.id('q1'), 'course_purchase', '5e-prueba-x1', '{}'::jsonb, 'queued', 4, null, now() - interval '1 minute'),
  (pg_temp.id('X2'), pg_temp.id('q1'), 'course_purchase', '5e-prueba-x2', '{}'::jsonb, 'queued', 4, null, now() - interval '1 minute'),
  (pg_temp.id('X8'), pg_temp.id('q1'), 'course_purchase', '5e-prueba-x8', '{}'::jsonb, 'failed', 3, 'resend_500', now() - interval '1 minute');

-- Un tipo en pausa no se reclama
select pg_temp.delivery('{"enabled":true,"paused":["course_refund_done"]}');
create temp table e5_batch on commit drop as select * from public.claim_email_batch(100);
grant select on e5_batch to authenticated;

select pg_temp.expect(
  (select count(*) from e5_batch b where b.id in (pg_temp.id('X1'), pg_temp.id('X2')) and b.attempts = 5) = 2
  and (select bool_and(o.status = 'failed' and o.attempts = 5
         and o.last_error = 'No se pudo confirmar el envío después de cinco intentos')
       from public.email_outbox o where o.id in (pg_temp.id('X1'), pg_temp.id('X2'))),
  'E5. El quinto reclamo de un correo que sigue en queued lo entrega y lo deja en failed con su motivo');
select pg_temp.expect(
  (select o.status = 'failed' and o.attempts = 4 and o.last_error = 'resend_500'
   from public.email_outbox o where o.id = pg_temp.id('X8')),
  'E5. Un correo fallido con intentos de sobra se reclama y conserva su motivo');
select pg_temp.expect(
  (select count(*) from e5_batch b where b.kind = 'course_payment_expired'
     and b.recipient_user in (pg_temp.id('p1'), pg_temp.id('p3'), pg_temp.id('p6'))) = 3,
  'E5. Las fichas vencidas se reclaman');
select pg_temp.expect(
  (select count(*) from e5_batch b where b.kind = 'course_payment_pending'
     and b.recipient_user in (pg_temp.id('p1'), pg_temp.id('p5'), pg_temp.id('p6'), pg_temp.id('p7'), pg_temp.id('q1'))) = 0,
  'E5. Un aviso de pago pendiente que ya se saltó o ya salió no se reclama');
select pg_temp.expect(
  (select count(*) from e5_batch b where b.kind = 'course_refund_done') = 0
  and (select count(*) > 0 and bool_and(o.status = 'queued' and o.attempts = 0) from public.email_outbox o
        where o.kind = 'course_refund_done' and o.recipient_user in (pg_temp.id('r1'), pg_temp.id('r3'), pg_temp.id('r5'))),
  'E5. Un tipo en pausa espera en la cola sin gastar intentos');
select pg_temp.expect(
  (select count(*) from e5_batch b where b.kind = 'course_refund_resolved' and b.recipient_user = pg_temp.id('r2')) = 2
  and (select count(*) from e5_batch b where b.kind = 'waitlist_course_open'
        and b.recipient_waitlist in (pg_temp.id('W1'), pg_temp.id('W2'), pg_temp.id('W4'))) = 3
  and (select count(*) from e5_batch b where b.kind = 'course_access_granted' and b.recipient_user = pg_temp.id('g1')) = 2
  and (select bool_and(b.attempts = 1 and b.status = 'queued' and b.send_after > now() + interval '9 minutes')
       from e5_batch b
       where b.kind in ('course_refund_resolved', 'waitlist_course_open', 'course_access_granted', 'course_payment_expired')),
  'E5. Los correos nuevos se reclaman como los demás');

-- send-emails sí logra cerrar X2. Queda como lo cierra, sin el motivo provisional
select public.finish_email(pg_temp.id('X2'), 'sent', null);
select pg_temp.expect(
  (select o.status = 'sent' and o.last_error is null and o.sent_at is not null
   from public.email_outbox o where o.id = pg_temp.id('X2')),
  'E5. Un correo cerrado en su quinto intento queda como enviado');

-- A X1 nadie lo cierra. No vuelve a reclamarse, sale en Correos fallidos y se puede volver a intentar desde ahí
update public.email_outbox set send_after = now() - interval '1 minute' where id = pg_temp.id('X1');
select pg_temp.expect(
  (select count(*) from public.claim_email_batch(100) b where b.id = pg_temp.id('X1')) = 0,
  'E5. Un correo con sus cinco intentos gastados no se reclama otra vez');
do $$
declare
  v jsonb;
begin
  v := pg_temp.adm('select coalesce(jsonb_agg(to_jsonb(f)), ''[]''::jsonb) from public.admin_failed_emails(100) f');
  perform pg_temp.expect(
    (select count(*) from jsonb_array_elements(v) e
      where e ->> 'id' = pg_temp.id('X1')::text and (e ->> 'exhausted')::boolean and (e ->> 'attempts')::integer = 5) = 1,
    'E5. El correo que nadie pudo cerrar debía salir en Correos fallidos');
  v := pg_temp.adm(format('select public.admin_requeue_email(%L)', pg_temp.id('X1')));
  perform pg_temp.expect(v ->> 'ok' is not distinct from 'true', 'E5. El correo fallido debía volver a la cola, ' || v::text);
  perform pg_temp.expect(
    (select o.status = 'queued' and o.attempts = 0 from public.email_outbox o where o.id = pg_temp.id('X1')),
    'E5. Volver a intentar regresa el correo a la cola con sus intentos en cero');
end $$;

rollback;
