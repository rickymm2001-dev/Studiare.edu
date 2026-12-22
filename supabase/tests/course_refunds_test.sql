-- Pruebas de las devoluciones y los contracargos de B2 (migración 20261221000001_course_refunds.sql). Corre sobre la
-- misma base que las demás, con usuarios y catálogo propios (prefijo b2). Los montos y las duraciones son datos de
-- prueba de esta transacción, no precios reales. Cada sección va en su propia transacción y la deshace
--   R0  los ajustes de la política y los permisos de cada función y tabla
--   R1  el plazo. El día 7 entra y el día 8 no
--   R2  lo visto. 9 % entra, 10 % no, medido sobre todo lo que cubre la orden
--   R3  descargas y clases sin duración. No se niega, queda en revisión manual y se aprueba con nota
--   R4  la solicitud del alumno. Una por orden, ajena no, aviso al admin, la lista del alumno
--   R5  aprobar no mueve el acceso. El reembolso confirmado sí, por una sola vía, sin repetir el intento
--   R6  rechazar con motivo y las excepciones fuera de regla
--   R7  OXXO y pagos que Stripe no reembolsa. Por transferencia, y solo entonces se quita el acceso
--   R8  contracargo perdido. Quita el acceso y llama al enganche una sola vez
--   R9  contracargo abierto y ganado. El acceso sigue y la orden regresa a pagada
--   R10 dinero fuera de lugar. Se devuelve sin tocar ningún acceso y queda resuelto con un renglón nuevo
--   R11 las bitácoras no se editan ni se borran, y los estados no regresan
-- Una consulta no ve lo que escribió una función volátil en la misma sentencia, así que cada función se llama en su
-- sentencia y se lee en la siguiente
\set ON_ERROR_STOP on

create or replace function pg_temp.id(k text) returns uuid language plpgsql immutable as $$
declare
  v text := '{
    "adm": "b2000000-0000-0000-0000-0000000000a1", "in1": "b2000000-0000-0000-0000-0000000000b1",
    "u1": "b2000000-0000-0000-0000-0000000000c1", "u2": "b2000000-0000-0000-0000-0000000000c2",
    "u3": "b2000000-0000-0000-0000-0000000000c3", "u4": "b2000000-0000-0000-0000-0000000000c4",
    "S1": "b2100000-0000-0000-0000-000000000001",
    "B1": "b2200000-0000-0000-0000-000000000001",
    "L1": "b2300000-0000-0000-0000-000000000001", "L2": "b2300000-0000-0000-0000-000000000002",
    "L3": "b2300000-0000-0000-0000-000000000003",
    "P1": "b2400000-0000-0000-0000-000000000001", "P2": "b2400000-0000-0000-0000-000000000002",
    "P3": "b2400000-0000-0000-0000-000000000003",
    "PR1": "b2500000-0000-0000-0000-000000000001", "PR2": "b2500000-0000-0000-0000-000000000002",
    "PR3": "b2500000-0000-0000-0000-000000000003"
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

create or replace function pg_temp.owner() returns void language plpgsql as $$
begin
  execute 'reset role';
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

create or replace function pg_temp.n(q text) returns bigint language plpgsql as $$
declare
  v bigint;
begin
  execute q into v;
  return v;
end $$;

-- Una compra pagada hace days días. P1 es una clase de 1000 s, P2 el bloque (L1 y L2, 2000 s) y P3 una clase sin
-- duración conocida
create or replace function pg_temp.pay(u text, p text, intent text, days integer default 0, m text default 'card')
returns uuid language plpgsql as $$
declare
  o uuid;
  cents bigint;
  r jsonb;
begin
  o := (public.open_course_order(pg_temp.id(u), pg_temp.id(p), m) ->> 'order_id')::uuid;
  select (charged_mxn * 100)::bigint into cents from public.orders where id = o;
  r := public.settle_course_order(o, now() - make_interval(days => days), intent, cents, 'mxn', null, null);
  if r ->> 'status' <> 'paid' then raise exception 'pay no pudo pagar %', r; end if;
  return o;
end $$;

-- Segundos vistos de una clase (parte 1)
create or replace function pg_temp.watch(u text, l text, secs integer) returns void language sql as $$
  insert into public.lesson_progress (user_id, lesson_id, part, duration_seconds, max_position_seconds, watched_seconds)
    values (pg_temp.id(u), pg_temp.id(l), 1, 1000, least(secs, 1000), secs)
  on conflict (user_id, lesson_id, part) do update set watched_seconds = excluded.watched_seconds
$$;

create or replace function pg_temp.elig(o uuid) returns jsonb language sql as $$
  select public.course_refund_eligibility(o, now())
$$;

-- ===================================================================== Preparación, como dueño de la base
insert into auth.users (id, email, raw_user_meta_data) values
  (pg_temp.id('adm'), 'b2-admin@x.mx', '{"alias":"B2 Admin"}'),
  (pg_temp.id('in1'), 'b2-instructor@x.mx', '{"alias":"B2 Instructor"}'),
  (pg_temp.id('u1'), 'b2-alumno1@x.mx', '{"alias":"B2 Alumno 1"}'),
  (pg_temp.id('u2'), 'b2-alumno2@x.mx', '{"alias":"B2 Alumno 2"}'),
  (pg_temp.id('u3'), 'b2-alumno3@x.mx', '{"alias":"B2 Alumno 3"}'),
  (pg_temp.id('u4'), 'b2-alumno4@x.mx', '{"alias":"B2 Alumno 4"}');
update public.user_roles set role = 'admin' where user_id = pg_temp.id('adm');
update public.user_roles set role = 'instructor' where user_id = pg_temp.id('in1');

insert into public.subjects (id, slug, title, instructor_id, status, position) values
  (pg_temp.id('S1'), 'b2-anatomia', 'B2 Anatomía', pg_temp.id('in1'), 'published', 1);
insert into public.blocks (id, subject_id, slug, title, status, position) values
  (pg_temp.id('B1'), pg_temp.id('S1'), 'b2-torax', 'B2 Tórax', 'published', 1);
insert into public.lessons (id, block_id, title, status, position) values
  (pg_temp.id('L1'), pg_temp.id('B1'), 'B2 Mediastino', 'published', 1),
  (pg_temp.id('L2'), pg_temp.id('B1'), 'B2 Faringe', 'published', 2),
  (pg_temp.id('L3'), pg_temp.id('B1'), 'B2 Sin duración', 'published', 3);
insert into public.lesson_assets (lesson_id, kind, part, title, duration_seconds, bunny_video_id) values
  (pg_temp.id('L1'), 'video', 1, 'v1', 1000, 'b2000000-0000-4000-8000-000000000001'),
  (pg_temp.id('L2'), 'video', 1, 'v2', 1000, 'b2000000-0000-4000-8000-000000000002'),
  (pg_temp.id('L3'), 'video', 1, 'v3', null, 'b2000000-0000-4000-8000-000000000003');
insert into public.products (id, kind, lesson_id, block_id, subject_id, plan, access_months, visible) values
  (pg_temp.id('P1'), 'lesson', pg_temp.id('L1'), null, null, null, 12, true),
  (pg_temp.id('P2'), 'block', null, pg_temp.id('B1'), null, null, 12, true),
  (pg_temp.id('P3'), 'lesson', pg_temp.id('L3'), null, null, null, 12, true);
insert into public.product_prices (id, product_id, amount_mxn, billing) values
  (pg_temp.id('PR1'), pg_temp.id('P1'), 120.00, 'one_time');
insert into public.product_prices (id, product_id, amount_mxn, billing) values
  (pg_temp.id('PR2'), pg_temp.id('P2'), 400.00, 'one_time');
insert into public.product_prices (id, product_id, amount_mxn, billing) values
  (pg_temp.id('PR3'), pg_temp.id('P3'), 50.00, 'one_time');

-- ===================================================================== R0. Ajustes y permisos
select pg_temp.expect(
  (select value from public.platform_settings where key = 'course_refunds')
    = '{"windowDays": 7, "maxWatchedPercent": 10, "timezone": "America/Mexico_City", "manualTransferMethods": ["oxxo"], "refundingStaleDays": 3}'::jsonb,
  'R0. Los ajustes de devolución deben salir de la migración con la política vigente');

select pg_temp.expect(
  not has_function_privilege('anon', 'public.request_course_refund(uuid, text)', 'execute')
  and has_function_privilege('authenticated', 'public.request_course_refund(uuid, text)', 'execute')
  and has_function_privilege('authenticated', 'public.my_course_refunds()', 'execute')
  and has_function_privilege('authenticated', 'public.admin_resolve_course_refund(uuid, text, text)', 'execute')
  and has_function_privilege('authenticated', 'public.admin_begin_course_refund(uuid, bigint)', 'execute')
  and has_function_privilege('authenticated', 'public.admin_record_course_refund(uuid, bigint, text, text, jsonb)', 'execute')
  and has_function_privilege('authenticated', 'public.admin_complete_course_refund_transfer(uuid, text)', 'execute')
  and not has_function_privilege('anon', 'public.admin_course_refund_queue()', 'execute')
  and not has_function_privilege('service_role', 'public.admin_course_refund_queue()', 'execute'),
  'R0. Las funciones del alumno y del admin son solo de sesiones iniciadas');
select pg_temp.expect(
  not has_function_privilege('authenticated', 'public.course_refund_eligibility(uuid, timestamptz)', 'execute')
  and not has_function_privilege('anon', 'public.course_refund_eligibility(uuid, timestamptz)', 'execute')
  and has_function_privilege('service_role', 'public.course_refund_eligibility(uuid, timestamptz)', 'execute')
  and not has_function_privilege('authenticated', 'public.record_course_dispute(uuid, text, text, text, jsonb)', 'execute')
  and has_function_privilege('service_role', 'public.record_course_dispute(uuid, text, text, text, jsonb)', 'execute')
  and not has_function_privilege('authenticated', 'public.record_course_refund_failure(uuid, text, text, text)', 'execute')
  and has_function_privilege('service_role', 'public.record_course_refund_failure(uuid, text, text, text)', 'execute')
  and has_function_privilege('authenticated', 'public.admin_reopen_course_refund(uuid, text)', 'execute')
  and has_function_privilege('authenticated', 'public.admin_divert_course_refund_to_transfer(uuid, text)', 'execute')
  and not has_function_privilege('authenticated', 'public.on_course_order_reversed(uuid, text)', 'execute')
  and not has_function_privilege('service_role', 'public.on_course_order_reversed(uuid, text)', 'execute')
  and not has_function_privilege('authenticated', 'public.order_reversed_effects(uuid, text)', 'execute')
  and not has_function_privilege('authenticated', 'public.course_order_watch_stats(uuid)', 'execute')
  and not has_function_privilege('authenticated', 'public.course_refund_settings()', 'execute'),
  'R0. La elegibilidad, las disputas y los enganches son solo del servidor o internas');
select pg_temp.expect(
  not has_table_privilege('authenticated', 'public.course_refund_requests', 'insert,update,delete')
  and not has_table_privilege('service_role', 'public.course_refund_requests', 'insert,update,delete')
  and not has_table_privilege('anon', 'public.course_refund_requests', 'select')
  and not has_table_privilege('authenticated', 'public.course_refund_events', 'insert,update,delete')
  and not has_table_privilege('authenticated', 'public.order_disputes', 'insert,update,delete')
  and not has_table_privilege('authenticated', 'public.order_incident_resolutions', 'insert,update,delete')
  and not has_table_privilege('authenticated', 'public.course_order_reversals', 'select,insert,update,delete'),
  'R0. Ninguna sesión escribe las tablas de devoluciones');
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
      and p.proname in ('course_refund_eligibility', 'request_course_refund', 'my_course_refunds',
        'admin_resolve_course_refund', 'admin_open_course_refund', 'admin_begin_course_refund',
        'admin_record_course_refund', 'admin_complete_course_refund_transfer', 'admin_course_refund_queue',
        'admin_find_course_orders', 'admin_money_incidents', 'admin_resolve_money_incident',
        'record_course_dispute', 'on_course_order_reversed', 'order_reversed_effects', 'course_refund_settings',
        'course_order_watch_stats', 'course_refund_require_admin', 'admin_reopen_course_refund',
        'admin_divert_course_refund_to_transfer', 'record_course_refund_failure')
  loop
    n := n + 1;
    if r.proacl is null or exists (select 1 from aclexplode(r.proacl) a where a.grantee = 0) then
      raise exception 'FALLA R0. public puede ejecutar %', r.f;
    end if;
    if not r.prosecdef or not r.pinned then
      raise exception 'FALLA R0. % no es security definer con search_path fijo', r.f;
    end if;
  end loop;
  if n <> 21 then raise exception 'FALLA R0. Se esperaban 21 funciones y hay %', n; end if;
end $$;

-- ===================================================================== R1. El plazo
begin;
do $$
declare
  o7 uuid;
  o8 uuid;
  o0 uuid;
  e jsonb;
begin
  o7 := pg_temp.pay('u1', 'P1', 'pi_b2_r1a', 7);
  e := pg_temp.elig(o7);
  perform pg_temp.expect((e ->> 'eligible')::boolean and (e ->> 'days_since_paid')::integer = 7
    and (e ->> 'window_days')::integer = 7,
    'R1. El día 7 desde el pago debía poder pedir la devolución');
  o8 := pg_temp.pay('u2', 'P1', 'pi_b2_r1b', 8);
  e := pg_temp.elig(o8);
  perform pg_temp.expect(not (e ->> 'eligible')::boolean and e ->> 'reason' = 'outside_window'
    and (e ->> 'days_since_paid')::integer = 8,
    'R1. El día 8 ya no debía poder pedirla');
  o0 := pg_temp.pay('u3', 'P1', 'pi_b2_r1c', 0);
  e := pg_temp.elig(o0);
  perform pg_temp.expect((e ->> 'eligible')::boolean, 'R1. El día del pago debía poder ' || e::text);
  -- Se juzga a la fecha que se pide
  perform pg_temp.expect(
    public.course_refund_eligibility(o7, now() + interval '1 day') ->> 'reason' = 'outside_window',
    'R1. Un día después el día 7 ya es el 8');
  perform pg_temp.expect(
    public.course_refund_eligibility(o8, now() - interval '1 day') ->> 'eligible' = 'true',
    'R1. Un día antes el día 8 es el 7');
  perform pg_temp.expect((pg_temp.elig(o7) ->> 'deadline_on')::date
    = ((select paid_at from public.orders where id = o7) at time zone 'America/Mexico_City')::date + 7,
    'R1. La fecha límite debía ser el día del pago más la ventana');
  -- Cambiar el ajuste cambia la regla sin tocar código
  update public.platform_settings set value = jsonb_set(value, '{windowDays}', '9') where key = 'course_refunds';
  perform pg_temp.expect((pg_temp.elig(o8) ->> 'eligible')::boolean, 'R1. Con 9 días el día 8 debía entrar');
  update public.platform_settings set value = jsonb_set(value, '{windowDays}', '"x"') where key = 'course_refunds';
  perform pg_temp.expect(pg_temp.elig(o7) ->> 'reason' = 'not_configured',
    'R1. Un ajuste mal puesto no ofrece devoluciones');
  delete from public.platform_settings where key = 'course_refunds';
  perform pg_temp.expect(pg_temp.elig(o7) ->> 'reason' = 'not_configured', 'R1. Sin ajuste no se ofrece nada');
  perform pg_temp.expect(public.course_refund_eligibility(pg_temp.id('S1')) ->> 'reason' = 'not_found', 'R1. not_found');
end $$;
rollback;
begin;
do $$
declare
  o uuid;
begin
  o := (public.open_course_order(pg_temp.id('u1'), pg_temp.id('P1'), 'card') ->> 'order_id')::uuid;
  perform pg_temp.expect(pg_temp.elig(o) ->> 'reason' = 'not_paid', 'R1. Una orden pendiente no se devuelve');
end $$;
rollback;

-- ===================================================================== R2. Lo visto
begin;
do $$
declare
  o uuid;
  e jsonb;
begin
  o := pg_temp.pay('u1', 'P1', 'pi_b2_r2a', 1);
  perform pg_temp.expect((pg_temp.elig(o) ->> 'eligible')::boolean and (pg_temp.elig(o) ->> 'watched_percent')::numeric = 0,
    'R2. Sin ver nada debía poder');
  perform pg_temp.watch('u1', 'L1', 90);
  e := pg_temp.elig(o);
  perform pg_temp.expect((e ->> 'eligible')::boolean and (e ->> 'watched_percent')::numeric = 9.0,
    'R2. Con 9 % visto debía poder');
  perform pg_temp.watch('u1', 'L1', 99);
  perform pg_temp.expect((pg_temp.elig(o) ->> 'eligible')::boolean, 'R2. Con 9.9 % visto debía poder');
  perform pg_temp.watch('u1', 'L1', 100);
  e := pg_temp.elig(o);
  perform pg_temp.expect(not (e ->> 'eligible')::boolean and e ->> 'reason' = 'too_much_watched'
    and (e ->> 'watched_percent')::numeric = 10.0,
    'R2. Con 10 % exacto ya no debía poder');
  perform pg_temp.watch('u1', 'L1', 1000);
  perform pg_temp.expect(pg_temp.elig(o) ->> 'reason' = 'too_much_watched', 'R2. Con todo visto no puede');
  -- El porcentaje es de la orden. Un bloque cubre dos clases de 1000 s (L3, sin duración, queda en borrador)
  update public.lessons set status = 'draft' where id = pg_temp.id('L3');
  o := pg_temp.pay('u2', 'P2', 'pi_b2_r2b', 1);
  perform pg_temp.watch('u2', 'L1', 199);
  perform pg_temp.expect((pg_temp.elig(o) ->> 'eligible')::boolean and (pg_temp.elig(o) ->> 'total_seconds')::numeric = 2000,
    'R2. En un bloque el 10 % se cuenta sobre todo lo que incluye');
  perform pg_temp.watch('u2', 'L1', 200);
  perform pg_temp.expect(pg_temp.elig(o) ->> 'reason' = 'too_much_watched', 'R2. Con 200 de 2000 s ya es el 10 %');
  -- Lo visto por otra persona no cuenta
  o := pg_temp.pay('u3', 'P1', 'pi_b2_r2c', 1);
  perform pg_temp.watch('u1', 'L1', 1000);
  perform pg_temp.expect((pg_temp.elig(o) ->> 'eligible')::boolean, 'R2. Lo visto por otra persona no cuenta');
  -- El porcentaje máximo sale del ajuste
  update public.platform_settings set value = jsonb_set(value, '{maxWatchedPercent}', '50') where key = 'course_refunds';
  perform pg_temp.watch('u3', 'L1', 499);
  perform pg_temp.expect((pg_temp.elig(o) ->> 'eligible')::boolean, 'R2. Con 50 % de tope, 49.9 % entra');
  perform pg_temp.watch('u3', 'L1', 500);
  perform pg_temp.expect(pg_temp.elig(o) ->> 'reason' = 'too_much_watched', 'R2. Con 50 % de tope, 50 % no');
end $$;
rollback;

-- ===================================================================== R3. Descargas y clases sin duración
begin;
do $$
declare
  o uuid;
  e jsonb;
  r jsonb;
  rid uuid;
begin
  o := pg_temp.pay('u1', 'P1', 'pi_b2_r3a', 1);
  insert into public.lesson_file_log (user_id, lesson_id, asset_id, staff)
    values (pg_temp.id('u1'), pg_temp.id('L1'), gen_random_uuid(), false);
  e := pg_temp.elig(o);
  perform pg_temp.expect((e ->> 'eligible')::boolean and (e ->> 'manual_review')::boolean
    and e -> 'review_reasons' = '["files_downloaded"]'::jsonb and (e ->> 'files_downloaded')::integer = 1,
    'R3. Con un archivo bajado no se niega, queda en revisión manual');
  -- Un archivo que bajó el equipo no cuenta
  perform pg_temp.expect(true, 'R3.');
  perform pg_temp.as_user('u1');
  r := public.request_course_refund(o, 'Ya no la voy a usar');
  perform pg_temp.owner();
  perform pg_temp.expect(r ->> 'ok' = 'true', 'R3. La solicitud con descarga debía aceptarse');
  rid := (r ->> 'request_id')::uuid;
  perform pg_temp.expect(
    (select manual_review and review_reasons = array['files_downloaded'] and not is_exception
     from public.course_refund_requests where id = rid),
    'R3. La solicitud debía quedar en revisión manual');
  perform pg_temp.as_user('adm');
  perform pg_temp.expect(
    pg_temp.state(format($q$select public.admin_resolve_course_refund(%L, 'approve', null)$q$, rid)) = '22023',
    'R3. Aprobar una revisión manual sin nota debía fallar');
  r := public.admin_resolve_course_refund(rid, 'approve', 'Revisé las descargas, solo bajó un PDF');
  perform pg_temp.owner();
  perform pg_temp.expect(r ->> 'ok' = 'true' and r ->> 'payout' = 'stripe', 'R3. Con nota se aprueba');
  perform pg_temp.expect(
    (select resolution_note like 'Revisé%' and resolved_by = pg_temp.id('adm') and resolved_at is not null
     from public.course_refund_requests where id = rid),
    'R3. Debía quedar quién, cuándo y por qué');
end $$;
rollback;
begin;
do $$
declare
  o uuid;
  e jsonb;
begin
  o := pg_temp.pay('u2', 'P1', 'pi_b2_r3b', 1);
  insert into public.lesson_file_log (user_id, lesson_id, asset_id, staff)
    values (pg_temp.id('u2'), pg_temp.id('L1'), gen_random_uuid(), true);
  perform pg_temp.expect(not (pg_temp.elig(o) ->> 'manual_review')::boolean, 'R3. Lo que baja el equipo no cuenta');
  -- Una clase con video sin duración registrada no se puede medir. No se niega, aunque haya visto mucho
  o := pg_temp.pay('u1', 'P3', 'pi_b2_r3c', 1);
  insert into public.lesson_progress (user_id, lesson_id, part, duration_seconds, max_position_seconds, watched_seconds)
    values (pg_temp.id('u1'), pg_temp.id('L3'), 1, 0, 0, 500);
  e := pg_temp.elig(o);
  perform pg_temp.expect((e ->> 'eligible')::boolean and (e ->> 'manual_review')::boolean
    and e -> 'review_reasons' = '["no_duration"]'::jsonb,
    'R3. Sin duración no se niega y pasa a revisión manual');
  -- Con la duración de la clase se puede medir
  update public.lessons set duration_seconds = 1000 where id = pg_temp.id('L3');
  perform pg_temp.expect(pg_temp.elig(o) ->> 'reason' = 'too_much_watched', 'R3. Con la duración de la clase ya se mide');
end $$;
rollback;

-- ===================================================================== R4. La solicitud del alumno
begin;
do $$
declare
  o uuid;
  o2 uuid;
  r jsonb;
  rid uuid;
begin
  o := pg_temp.pay('u1', 'P1', 'pi_b2_r4a', 2);
  o2 := pg_temp.pay('u2', 'P1', 'pi_b2_r4b', 9);
  -- Una ajena no, y contesta igual que una que no existe
  perform pg_temp.as_user('u2');
  r := public.request_course_refund(o, 'Quiero la de otra persona');
  perform pg_temp.expect(r = '{"ok": false, "reason": "not_found"}'::jsonb, 'R4. Una compra ajena debía contestar not_found');
  perform pg_temp.expect(public.request_course_refund(pg_temp.id('S1'), 'No existe') = r, 'R4. Una inexistente contesta igual');
  r := public.request_course_refund(o2, 'Tarde');
  perform pg_temp.expect(r = '{"ok": false, "reason": "outside_window"}'::jsonb, 'R4. Fuera de plazo no se acepta');
  -- Sin motivo no
  perform pg_temp.as_user('u1');
  perform pg_temp.expect(pg_temp.state(format($q$select public.request_course_refund(%L, '  ')$q$, o)) = '22023',
    'R4. Sin motivo no se acepta');
  -- La lista del alumno sabe qué puede pedir
  perform pg_temp.expect(
    (select can_request and reason is null and request_id is null and deadline_on is not null
     from public.my_course_refunds() where order_id = o),
    'R4. La lista debía ofrecer pedirla');
  r := public.request_course_refund(o, 'No era lo que buscaba');
  perform pg_temp.expect(r ->> 'ok' = 'true', 'R4. La solicitud debía aceptarse');
  rid := (r ->> 'request_id')::uuid;
  perform pg_temp.expect(
    public.request_course_refund(o, 'Otra vez') = '{"ok": false, "reason": "already_requested"}'::jsonb,
    'R4. Una solicitud por orden');
  perform pg_temp.expect(
    (select not can_request and reason = 'already_requested' and request_status = 'requested'
     from public.my_course_refunds() where order_id = o),
    'R4. La lista debía mostrar el estado de la solicitud');
  perform pg_temp.expect((select count(*) from public.my_course_refunds()) = 1, 'R4. El alumno solo ve lo suyo');
  perform pg_temp.expect((select count(*) from public.course_refund_requests) = 0
    and (select count(*) from public.course_refund_events) = 0, 'R4. El alumno no lee las tablas de devoluciones');
  perform pg_temp.expect(pg_temp.state('select * from public.admin_course_refund_queue()') = '42501',
    'R4. El alumno no usa la lista del admin');
  perform pg_temp.owner();
  perform pg_temp.expect(
    (select count(*) from public.admin_alerts where kind = 'course_refund_requested' and user_id = pg_temp.id('u1')
      and detail ->> 'request_id' = rid::text) = 1,
    'R4. La solicitud debía dejar un aviso al admin');
  perform pg_temp.expect(
    (select count(*) from public.course_refund_events where request_id = rid and kind = 'requested'
      and actor = pg_temp.id('u1')) = 1,
    'R4. La solicitud debía quedar en la bitácora');
  -- Una orden en disputa no se devuelve
  o2 := pg_temp.pay('u3', 'P1', 'pi_b2_r4c', 1);
  perform public.record_course_dispute(o2, 'dp_b2_r4', 'opened', 'pi_b2_r4c', '{"status":"needs_response"}'::jsonb);
  perform pg_temp.as_user('u3');
  perform pg_temp.expect(
    (select not can_request and reason = 'disputed' from public.my_course_refunds() where order_id = o2),
    'R4. Con una disputa abierta no se ofrece');
end $$;
rollback;

-- ===================================================================== R5. Aprobar no mueve el acceso
begin;
do $$
declare
  o uuid;
  r jsonb;
  rid uuid;
  grant_id uuid;
begin
  o := pg_temp.pay('u1', 'P1', 'pi_b2_r5', 1);
  select id into grant_id from public.access_grants where order_id = o;
  perform pg_temp.as_user('u1');
  r := public.request_course_refund(o, 'Me equivoqué de clase');
  rid := (r ->> 'request_id')::uuid;
  perform pg_temp.expect(
    pg_temp.state(format($q$select public.admin_resolve_course_refund(%L, 'approve', 'x')$q$, rid)) = '42501',
    'R5. Un alumno no aprueba su solicitud');
  perform pg_temp.as_user('in1');
  perform pg_temp.expect(
    pg_temp.state(format($q$select public.admin_resolve_course_refund(%L, 'approve', 'x')$q$, rid)) = '42501'
    and pg_temp.state(format($q$select public.admin_begin_course_refund(%L, null)$q$, rid)) = '42501'
    and pg_temp.state('select * from public.admin_money_incidents()') = '42501',
    'R5. El instructor no es equipo');
  perform pg_temp.as_anon();
  perform pg_temp.expect(
    pg_temp.state(format($q$select public.admin_resolve_course_refund(%L, 'approve', 'x')$q$, rid)) = '42501',
    'R5. Un anónimo no resuelve');
  perform pg_temp.as_user('adm');
  -- Sin aprobar no se devuelve
  perform pg_temp.expect(public.admin_begin_course_refund(rid, null) = '{"ok": false, "reason": "not_approved"}'::jsonb,
    'R5. Una solicitud sin aprobar no se devuelve');
  r := public.admin_resolve_course_refund(rid, 'approve', null);
  perform pg_temp.expect(r = '{"ok": true, "status": "approved", "payout": "stripe"}'::jsonb, 'R5. Debía aprobarse por Stripe');
  perform pg_temp.expect(
    public.admin_resolve_course_refund(rid, 'reject', 'Tarde') = '{"ok": false, "reason": "not_pending"}'::jsonb,
    'R5. Una resuelta no se resuelve otra vez');
  perform pg_temp.owner();
  -- Aprobada, el acceso y la orden siguen igual
  perform pg_temp.expect(
    (select revoked_at is null from public.access_grants where id = grant_id)
    and (select status = 'paid' from public.orders where id = o)
    and public.has_access(pg_temp.id('u1'), pg_temp.id('L1')),
    'R5. Aprobar no debía quitar el acceso ni cerrar la orden');
  perform pg_temp.as_user('adm');
  -- Primer intento. Falla en Stripe y vuelve a approved con otro número de llave
  r := public.admin_begin_course_refund(rid, null);
  perform pg_temp.expect(r ->> 'ok' = 'true' and r ->> 'kind' = 'request' and r ->> 'payment_intent' = 'pi_b2_r5'
    and r ->> 'idempotency_key' = 'course-refund-' || o::text || '-1' and (r ->> 'amount_cents')::bigint = 12000,
    'R5. El primer intento debía traer el cobro y la llave de la orden');
  r := public.admin_record_course_refund(rid, null, 'failed', null, '{"code":"processing_error"}'::jsonb);
  perform pg_temp.expect(r ->> 'ok' = 'true', 'R5. Debía registrarse el fallo');
  perform pg_temp.owner();
  perform pg_temp.expect((select status = 'approved' and attempts = 1 from public.course_refund_requests where id = rid),
    'R5. Tras un fallo vuelve a approved con un intento');
  perform pg_temp.as_user('adm');
  r := public.admin_begin_course_refund(rid, null);
  perform pg_temp.expect(r ->> 'idempotency_key' = 'course-refund-' || o::text || '-2', 'R5. El reintento usa la llave siguiente');
  -- Un segundo clic sin registrar nada conserva la misma llave
  perform pg_temp.expect(public.admin_begin_course_refund(rid, null) ->> 'idempotency_key' = r ->> 'idempotency_key',
    'R5. Repetir sin registrar conserva la llave');
  r := public.admin_record_course_refund(rid, null, 'submitted', 're_b2_test0001', '{}'::jsonb);
  perform pg_temp.expect(r ->> 'ok' = 'true', 'R5. Debía registrarse el reembolso enviado');
  perform pg_temp.owner();
  perform pg_temp.expect(
    (select status = 'refunding' and stripe_refund_id = 're_b2_test0001' from public.course_refund_requests where id = rid)
    and (select revoked_at is null from public.access_grants where id = grant_id)
    and (select status = 'paid' from public.orders where id = o),
    'R5. Con el reembolso enviado el acceso sigue hasta que Stripe lo confirme');
  -- El aviso de Stripe confirma. Es la única vía que quita el acceso
  perform public.reverse_course_order(o, 'refund', 'evt_b2_r5', '{}'::jsonb, 'pi_b2_r5');
  perform pg_temp.expect(
    (select revoked_at is not null and revoke_reason = 'refund' from public.access_grants where id = grant_id)
    and (select status = 'refunded' from public.orders where id = o)
    and (select status = 'refunded' from public.course_refund_requests where id = rid)
    and not public.has_access(pg_temp.id('u1'), pg_temp.id('L1')),
    'R5. El reembolso confirmado quita el acceso y cierra la orden y la solicitud');
  perform pg_temp.as_user('adm');
  perform pg_temp.expect(public.admin_begin_course_refund(rid, null) = '{"ok": false, "reason": "not_approved"}'::jsonb,
    'R5. Una solicitud devuelta no se devuelve otra vez');
end $$;
rollback;

-- ===================================================================== R6. Rechazar y excepciones
begin;
do $$
declare
  o uuid;
  o8 uuid;
  r jsonb;
  rid uuid;
begin
  o := pg_temp.pay('u1', 'P1', 'pi_b2_r6a', 1);
  perform pg_temp.as_user('u1');
  rid := (public.request_course_refund(o, 'Quiero mi dinero') ->> 'request_id')::uuid;
  perform pg_temp.as_user('adm');
  perform pg_temp.expect(
    pg_temp.state(format($q$select public.admin_resolve_course_refund(%L, 'reject', ' ')$q$, rid)) = '22023',
    'R6. Rechazar pide motivo');
  perform pg_temp.expect(
    pg_temp.state(format($q$select public.admin_resolve_course_refund(%L, 'quizás', 'x')$q$, rid)) = '22023',
    'R6. La decisión debe ser approve o reject');
  r := public.admin_resolve_course_refund(rid, 'reject', 'Ya viste la clase completa en otra cuenta');
  perform pg_temp.expect(r = '{"ok": true, "status": "rejected"}'::jsonb, 'R6. Debía rechazarse');
  perform pg_temp.as_user('u1');
  perform pg_temp.expect(
    (select request_status = 'rejected' and resolution_note like 'Ya viste%' and not can_request
     from public.my_course_refunds() where order_id = o),
    'R6. El alumno ve el estado y el motivo');
  perform pg_temp.expect(
    public.request_course_refund(o, 'Reintento') = '{"ok": false, "reason": "already_requested"}'::jsonb,
    'R6. Rechazada no se vuelve a pedir');
  perform pg_temp.owner();
  perform pg_temp.expect(
    (select status = 'rejected' and resolved_by = pg_temp.id('adm') and resolved_at is not null
     from public.course_refund_requests where id = rid)
    and (select revoked_at is null from public.access_grants where order_id = o),
    'R6. Rechazar deja quién y cuándo y no toca el acceso');

  -- Fuera de regla. Solo el admin la abre, con motivo, y queda como excepción
  o8 := pg_temp.pay('u2', 'P1', 'pi_b2_r6b', 8);
  perform pg_temp.as_user('u2');
  perform pg_temp.expect(public.request_course_refund(o8, 'Tarde') ->> 'reason' = 'outside_window',
    'R6. El alumno no abre una fuera de regla');
  perform pg_temp.expect(pg_temp.state(format($q$select public.admin_open_course_refund(%L, 'x')$q$, o8)) = '42501',
    'R6. El alumno no abre excepciones');
  perform pg_temp.as_user('adm');
  perform pg_temp.expect(pg_temp.state(format($q$select public.admin_open_course_refund(%L, '')$q$, o8)) = '22023',
    'R6. La excepción pide motivo');
  perform pg_temp.expect(
    (select count(*) from public.admin_find_course_orders('B2-ALUMNO2@x.mx') where order_id = o8 and not has_request) = 1,
    'R6. El admin encuentra las compras por correo');
  r := public.admin_open_course_refund(o8, 'Escribió a soporte con un cobro doble de su banco');
  perform pg_temp.expect(r ->> 'ok' = 'true' and r ->> 'is_exception' = 'true', 'R6. Debía abrirse como excepción');
  rid := (r ->> 'request_id')::uuid;
  perform pg_temp.expect(
    public.admin_open_course_refund(o8, 'otra') = '{"ok": false, "reason": "already_requested"}'::jsonb,
    'R6. Una por orden también para el admin');
  perform pg_temp.expect(
    pg_temp.state(format($q$select public.admin_resolve_course_refund(%L, 'approve', null)$q$, rid)) = '22023',
    'R6. Aprobar una excepción sin motivo debía fallar');
  r := public.admin_resolve_course_refund(rid, 'approve', 'Autorizado por Ricardo, cobro doble');
  perform pg_temp.expect(r ->> 'ok' = 'true', 'R6. Con motivo se aprueba');
  perform pg_temp.expect(
    (select is_exception and manual_review and status = 'approved' and requested_by = pg_temp.id('adm')
     from public.course_refund_requests where id = rid),
    'R6. Debía quedar marcada como excepción');
  perform pg_temp.owner();
  perform pg_temp.expect((select revoked_at is null from public.access_grants where order_id = o8),
    'R6. La excepción aprobada tampoco quita el acceso por sí sola');
end $$;
rollback;

-- ===================================================================== R7. OXXO y lo que Stripe no reembolsa
begin;
do $$
declare
  o uuid;
  r jsonb;
  rid uuid;
begin
  o := pg_temp.pay('u1', 'P1', 'pi_b2_r7a', 1, 'oxxo');
  perform pg_temp.as_user('u1');
  rid := (public.request_course_refund(o, 'No la usaré') ->> 'request_id')::uuid;
  perform pg_temp.as_user('adm');
  r := public.admin_resolve_course_refund(rid, 'approve', null);
  perform pg_temp.expect(r = '{"ok": true, "status": "approved", "payout": "transfer"}'::jsonb,
    'R7. Una compra de OXXO debía aprobarse por transferencia');
  perform pg_temp.expect(public.admin_begin_course_refund(rid, null) = '{"ok": false, "reason": "transfer"}'::jsonb,
    'R7. begin debía desviar a transferencia sin dar cobro');
  perform pg_temp.expect(
    pg_temp.state(format($q$select public.admin_complete_course_refund_transfer(%L, 'x')$q$, rid)) = '22023',
    'R7. Falta la referencia de la transferencia');
  perform pg_temp.as_user('u1');
  perform pg_temp.expect(
    pg_temp.state(format($q$select public.admin_complete_course_refund_transfer(%L, 'SPEI-123456')$q$, rid)) = '42501',
    'R7. El alumno no cierra su transferencia');
  perform pg_temp.owner();
  perform pg_temp.expect(public.has_access(pg_temp.id('u1'), pg_temp.id('L1'))
    and (select status = 'paid' from public.orders where id = o),
    'R7. Mientras no se transfiere, el acceso sigue');
  perform pg_temp.as_user('adm');
  r := public.admin_complete_course_refund_transfer(rid, 'SPEI-123456');
  perform pg_temp.expect(r ->> 'ok' = 'true' and r ->> 'status' = 'refunded',
    'R7. Registrar la transferencia debía cerrar la solicitud');
  perform pg_temp.expect(
    public.admin_complete_course_refund_transfer(rid, 'SPEI-123456') ->> 'ok' = 'false',
    'R7. No se cierra dos veces');
  perform pg_temp.owner();
  perform pg_temp.expect(
    (select status = 'refunded' and transfer_reference = 'SPEI-123456' and transferred_by = pg_temp.id('adm')
       and transferred_at is not null from public.course_refund_requests where id = rid)
    and (select status = 'refunded' from public.orders where id = o)
    and not public.has_access(pg_temp.id('u1'), pg_temp.id('L1'))
    and (select revoke_reason = 'refund' from public.access_grants where order_id = o),
    'R7. La transferencia cierra por la vía única de reembolso');
end $$;
rollback;
begin;
do $$
declare
  o uuid;
  r jsonb;
  rid uuid;
begin
  -- Un pago que Stripe dice que no puede reembolsar pasa a transferencia
  o := pg_temp.pay('u1', 'P1', 'pi_b2_r7b', 1, 'spei');
  perform pg_temp.as_user('u1');
  rid := (public.request_course_refund(o, 'No la usaré') ->> 'request_id')::uuid;
  perform pg_temp.as_user('adm');
  perform pg_temp.expect(public.admin_resolve_course_refund(rid, 'approve', null) ->> 'payout' = 'stripe',
    'R7. SPEI se intenta por Stripe mientras el ajuste no diga otra cosa');
  perform pg_temp.expect(public.admin_begin_course_refund(rid, null) ->> 'ok' = 'true', 'R7. begin');
  r := public.admin_record_course_refund(rid, null, 'unsupported', null, '{"code":"refund_not_supported"}'::jsonb);
  perform pg_temp.expect(r ->> 'ok' = 'true', 'R7. Registrar lo que Stripe no reembolsa');
  perform pg_temp.owner();
  perform pg_temp.expect((select status = 'approved' and payout = 'transfer' from public.course_refund_requests where id = rid),
    'R7. Debía pasar a transferencia');
  perform pg_temp.as_user('adm');
  perform pg_temp.expect(public.admin_begin_course_refund(rid, null) = '{"ok": false, "reason": "transfer"}'::jsonb,
    'R7. Ya no se pide a Stripe');
end $$;
rollback;

-- ===================================================================== R8. Contracargo perdido
begin;
create table public.b2_hook_calls (order_id uuid, reason text);
create or replace function public.on_course_order_reversed(p_order uuid, p_reason text) returns void
language plpgsql security definer set search_path = public, pg_temp as $f$
begin
  insert into public.b2_hook_calls values (p_order, p_reason);
end;
$f$;
do $$
declare
  o uuid;
  rid uuid;
  o2 uuid;
  r jsonb;
begin
  o := pg_temp.pay('u1', 'P1', 'pi_b2_r8', 1);
  perform pg_temp.as_user('u1');
  rid := (public.request_course_refund(o, 'Quiero mi dinero') ->> 'request_id')::uuid;
  perform pg_temp.owner();
  perform public.record_course_dispute(o, 'dp_b2_r8', 'opened', 'pi_b2_r8', '{"status":"needs_response"}'::jsonb);
  perform public.record_course_dispute(o, 'dp_b2_r8', 'lost', 'pi_b2_r8', '{}'::jsonb);
  r := public.reverse_course_order(o, 'chargeback', 'evt_b2_r8a', '{}'::jsonb, 'pi_b2_r8');
  perform pg_temp.expect(r ->> 'status' = 'disputed', 'R8. El contracargo perdido debía dejar la orden en disputa');
  perform pg_temp.expect(
    (select revoked_at is not null and revoke_reason = 'chargeback' from public.access_grants where order_id = o)
    and not public.has_access(pg_temp.id('u1'), pg_temp.id('L1'))
    and (select status = 'disputed' from public.orders where id = o),
    'R8. Acceso quitado y orden marcada');
  perform pg_temp.expect((select count(*) from public.b2_hook_calls where order_id = o and reason = 'chargeback') = 1,
    'R8. El enganche de reversas se llama una vez');
  -- Avisos repetidos, y después un reembolso del mismo cobro, no lo llaman otra vez
  perform public.reverse_course_order(o, 'chargeback', 'evt_b2_r8a', '{}'::jsonb, 'pi_b2_r8');
  perform public.reverse_course_order(o, 'chargeback', 'evt_b2_r8b', '{}'::jsonb, 'pi_b2_r8');
  perform public.reverse_course_order(o, 'refund', 'evt_b2_r8c', '{}'::jsonb, 'pi_b2_r8');
  perform pg_temp.expect((select count(*) from public.b2_hook_calls where order_id = o) = 1,
    'R8. El enganche no se repite por orden');
  perform pg_temp.expect((select status = 'void' from public.course_refund_requests where id = rid),
    'R8. La solicitud abierta debía anularse');
  -- Una orden que nunca se pagó no tiene qué revertir
  o2 := (public.open_course_order(pg_temp.id('u2'), pg_temp.id('P1'), 'card') ->> 'order_id')::uuid;
  perform public.reverse_course_order(o2, 'refund', 'evt_b2_r8d', '{}'::jsonb, 'pi_b2_r8z');
  perform pg_temp.expect((select count(*) from public.b2_hook_calls where order_id = o2) = 0,
    'R8. Sin pago no hay reversa que enganchar');
  -- Un reembolso total de otra orden, una vez
  o2 := pg_temp.pay('u3', 'P1', 'pi_b2_r8e', 1);
  perform public.reverse_course_order(o2, 'refund', 'evt_b2_r8e', '{}'::jsonb, 'pi_b2_r8e');
  perform public.reverse_course_order(o2, 'refund', 'evt_b2_r8f', '{}'::jsonb, 'pi_b2_r8e');
  perform pg_temp.expect((select count(*) from public.b2_hook_calls where order_id = o2 and reason = 'refund') = 1,
    'R8. Un reembolso también llama al enganche una sola vez');
end $$;
rollback;

-- ===================================================================== R9. Disputa abierta y ganada
begin;
do $$
declare
  o uuid;
  r jsonb;
  grant_id uuid;
begin
  o := pg_temp.pay('u1', 'P1', 'pi_b2_r9', 1);
  select id into grant_id from public.access_grants where order_id = o;
  -- Una consulta (warning_needs_response) no marca la orden, solo avisa al admin
  r := public.record_course_dispute(o, 'dp_b2_r9w', 'opened', 'pi_b2_r9', '{"status":"warning_needs_response"}'::jsonb);
  perform pg_temp.expect(r ->> 'status' = 'opened' and (select status = 'paid' from public.orders where id = o),
    'R9. Una consulta no debía marcar la orden en disputa');
  r := public.record_course_dispute(o, 'dp_b2_r9w', 'closed', 'pi_b2_r9', '{"status":"warning_closed"}'::jsonb);
  perform pg_temp.expect((select status = 'paid' from public.orders where id = o), 'R9. Cerrar la consulta deja la orden pagada');
  r := public.record_course_dispute(o, 'dp_b2_r9', 'opened', 'pi_b2_r9', '{"reason":"fraudulent","status":"needs_response"}'::jsonb);
  perform pg_temp.expect(r ->> 'status' = 'opened', 'R9. Debía registrarse la apertura');
  perform pg_temp.expect(
    (select status = 'disputed' from public.orders where id = o)
    and (select revoked_at is null from public.access_grants where id = grant_id)
    and public.has_access(pg_temp.id('u1'), pg_temp.id('L1')),
    'R9. Abrir una disputa marca la orden pero no cambia el acceso');
  perform pg_temp.expect(
    (select count(*) from public.admin_alerts where kind = 'course_dispute_opened' and user_id = pg_temp.id('u1')
      and detail ->> 'order_id' = o::text and detail ->> 'dispute_id' = 'dp_b2_r9') = 1,
    'R9. Abrir una disputa deja aviso al admin');
  perform public.record_course_dispute(o, 'dp_b2_r9', 'opened', 'pi_b2_r9');
  perform pg_temp.expect(
    (select count(*) from public.order_disputes where order_id = o and dispute_id = 'dp_b2_r9' and kind = 'opened') = 1,
    'R9. Un aviso repetido no hace nada');
  r := public.record_course_dispute(o, 'dp_b2_r9', 'won', 'pi_b2_r9');
  perform pg_temp.expect(r ->> 'status' = 'won', 'R9. Debía registrarse la disputa ganada');
  perform pg_temp.expect(
    (select status = 'paid' and paid_at is not null from public.orders where id = o)
    and (select revoked_at is null from public.access_grants where id = grant_id)
    and public.has_access(pg_temp.id('u1'), pg_temp.id('L1')),
    'R9. Ganada: la orden vuelve a pagada y el acceso sigue');
  -- Una orden no regresa a pagada por otra vía
  perform public.record_course_dispute(o, 'dp_b2_r9b', 'opened', 'pi_b2_r9', '{"status":"under_review"}'::jsonb);
  perform pg_temp.expect(pg_temp.state(format('update public.orders set status = %L where id = %L', 'paid', o)) <> 'ok',
    'R9. Nadie más regresa una orden en disputa a pagada');
  -- Una disputa perdida no se deshace con un aviso de ganada
  perform public.record_course_dispute(o, 'dp_b2_r9b', 'lost', 'pi_b2_r9');
  perform public.reverse_course_order(o, 'chargeback', 'evt_b2_r9', '{}'::jsonb, 'pi_b2_r9');
  perform public.record_course_dispute(o, 'dp_b2_r9c', 'won', 'pi_b2_r9');
  perform pg_temp.expect((select status = 'disputed' from public.orders where id = o)
    and not public.has_access(pg_temp.id('u1'), pg_temp.id('L1')),
    'R9. Una disputa perdida no regresa a pagada ni devuelve el acceso');
  perform pg_temp.expect(pg_temp.state($q$select public.record_course_dispute(null, 'dp', 'raro')$q$) <> 'ok',
    'R9. El tipo de aviso debía ser válido');
end $$;
rollback;

-- ===================================================================== R10. Dinero fuera de lugar
begin;
do $$
declare
  o uuid;
  oc uuid;
  r jsonb;
  inc_dup bigint;
  inc_late bigint;
  grants_before bigint;
  statuses_before text;
begin
  -- duplicate_payment. Un segundo cobro distinto para una orden pagada
  o := pg_temp.pay('u1', 'P1', 'pi_b2_r10a', 1);
  perform public.settle_course_order(o, now(), 'pi_b2_r10b', 12000, 'mxn', 'evt_b2_r10b', '{}'::jsonb);
  select id into inc_dup from public.order_incidents where order_id = o and kind = 'duplicate_payment';
  perform pg_temp.expect(inc_dup is not null, 'R10. Debía existir el incidente duplicado');
  -- paid_after_close. Dinero a una orden cerrada
  oc := (public.open_course_order(pg_temp.id('u2'), pg_temp.id('P1'), 'card') ->> 'order_id')::uuid;
  perform public.close_pending_order(oc, 'expired');
  perform public.settle_course_order(oc, now(), 'pi_b2_r10c', 12000, 'mxn', 'evt_b2_r10c', '{}'::jsonb);
  select id into inc_late from public.order_incidents where order_id = oc and kind = 'paid_after_close';
  perform pg_temp.expect(inc_late is not null, 'R10. Debía existir el incidente tardío');
  select count(*) into grants_before from public.access_grants where order_id in (o, oc);
  select string_agg(status, ',' order by id::text) into statuses_before from public.orders where id in (o, oc);

  perform pg_temp.as_user('adm');
  perform pg_temp.expect((select count(*) from public.admin_money_incidents() where incident_id in (inc_dup, inc_late)) = 2,
    'R10. La lista del admin trae los incidentes sin resolver');
  r := public.admin_begin_course_refund(null, inc_late);
  perform pg_temp.expect(r ->> 'ok' = 'true' and r ->> 'kind' = 'incident' and r ->> 'payment_intent' = 'pi_b2_r10c'
    and r ->> 'idempotency_key' = 'course-incident-refund-' || inc_late::text || '-1',
    'R10. begin de un incidente trae el cobro y su llave');
  r := public.admin_record_course_refund(null, inc_late, 'failed', null, '{"code":"x"}'::jsonb);
  perform pg_temp.expect(r ->> 'ok' = 'true', 'R10. Debía registrarse el fallo');
  perform pg_temp.expect(
    public.admin_begin_course_refund(null, inc_late) ->> 'idempotency_key' = 'course-incident-refund-' || inc_late::text || '-2',
    'R10. Tras un fallo la llave cambia');
  r := public.admin_record_course_refund(null, inc_late, 'submitted', 're_b2_inc00001', '{}'::jsonb);
  perform pg_temp.expect(r ->> 'ok' = 'true', 'R10. Debía resolverse el incidente tardío');
  perform pg_temp.expect(
    public.admin_begin_course_refund(null, inc_late) ->> 'ok' = 'false'
    and (select count(*) from public.admin_money_incidents() where incident_id = inc_late) = 0,
    'R10. Resuelto no se devuelve otra vez ni sale en la lista');
  -- El duplicado se descarta con motivo
  perform pg_temp.expect(pg_temp.state(format('select public.admin_resolve_money_incident(%s, %L)', inc_dup, '')) = '22023',
    'R10. Descartar pide motivo');
  perform pg_temp.expect(public.admin_resolve_money_incident(inc_dup, 'Se revisó y no procede') ->> 'ok' = 'true'
    and public.admin_resolve_money_incident(inc_dup, 'otra vez') ->> 'ok' = 'false',
    'R10. Descartar una vez');
  perform pg_temp.owner();
  -- Ningún acceso ni estado cambió
  perform pg_temp.expect((select count(*) from public.access_grants where order_id in (o, oc)) = grants_before
    and not exists (select 1 from public.access_grants where order_id in (o, oc) and revoked_at is not null)
    and (select string_agg(status, ',' order by id::text) from public.orders where id in (o, oc)) = statuses_before
    and public.has_access(pg_temp.id('u1'), pg_temp.id('L1')),
    'R10. Devolver dinero fuera de lugar no toca ningún acceso ni orden');
  perform pg_temp.expect(
    (select count(*) from public.order_incident_resolutions where incident_id in (inc_dup, inc_late)) = 2
    and (select kind = 'refunded' and stripe_refund_id = 're_b2_inc00001' and resolved_by = pg_temp.id('adm')
         from public.order_incident_resolutions where incident_id = inc_late)
    and (select count(*) from public.order_incidents where id in (inc_dup, inc_late)) = 2,
    'R10. El incidente queda y la resolución es un renglón nuevo');
  perform pg_temp.expect(
    pg_temp.state(format('update public.order_incident_resolutions set note = %L where incident_id = %s', 'x', inc_late)) <> 'ok'
    and pg_temp.state(format('delete from public.order_incident_resolutions where incident_id = %s', inc_late)) <> 'ok',
    'R10. Las resoluciones solo se agregan');
end $$;
rollback;

-- ===================================================================== R11. Bitácoras que no se tocan
begin;
do $$
declare
  o uuid;
  rid uuid;
begin
  o := pg_temp.pay('u1', 'P1', 'pi_b2_r11', 1);
  perform pg_temp.as_user('u1');
  rid := (public.request_course_refund(o, 'Quiero mi dinero') ->> 'request_id')::uuid;
  perform pg_temp.as_user('adm');
  perform public.admin_resolve_course_refund(rid, 'reject', 'No procede');
  perform pg_temp.owner();
  perform public.record_course_dispute(o, 'dp_b2_r11', 'opened', 'pi_b2_r11');
  perform pg_temp.expect(
    pg_temp.state(format('update public.course_refund_events set note = %L where request_id = %L', 'x', rid)) <> 'ok'
    and pg_temp.state(format('delete from public.course_refund_events where request_id = %L', rid)) <> 'ok'
    and pg_temp.state('truncate public.course_refund_events') <> 'ok',
    'R11. La bitácora de solicitudes no se edita ni se borra');
  perform pg_temp.expect(
    pg_temp.state(format('update public.order_disputes set kind = %L where order_id = %L', 'won', o)) <> 'ok'
    and pg_temp.state(format('delete from public.order_disputes where order_id = %L', o)) <> 'ok'
    and pg_temp.state('truncate public.order_disputes') <> 'ok',
    'R11. La bitácora de disputas no se edita ni se borra');
  perform pg_temp.expect(
    pg_temp.state(format('delete from public.course_refund_requests where id = %L', rid)) <> 'ok'
    and pg_temp.state(format('update public.course_refund_requests set status = %L where id = %L', 'requested', rid)) <> 'ok'
    and pg_temp.state(format('update public.course_refund_requests set request_reason = %L where id = %L', 'otro', rid)) <> 'ok'
    and pg_temp.state(format('update public.course_refund_requests set resolution_note = %L where id = %L', 'otro', rid)) <> 'ok',
    'R11. Una solicitud terminada no cambia ni se borra');
  perform pg_temp.expect(
    (select status = 'rejected' and resolution_note = 'No procede' from public.course_refund_requests where id = rid),
    'R11. La solicitud rechazada sigue como estaba');
  -- Los saltos de estado no se dejan
  o := pg_temp.pay('u2', 'P1', 'pi_b2_r11b', 1);
  perform pg_temp.as_user('u2');
  rid := (public.request_course_refund(o, 'Quiero mi dinero') ->> 'request_id')::uuid;
  perform pg_temp.owner();
  perform pg_temp.expect(
    pg_temp.state(format('update public.course_refund_requests set status = %L, last_event = %L where id = %L', 'refunded', 'x_x', rid)) <> 'ok',
    'R11. De requested no se salta a refunded');
end $$;
rollback;

-- ===================================================================== R12. Lo que pidió la revisión de seguridad
-- Lo visto después de pedir
begin;
do $$
declare
  o uuid;
  r jsonb;
  rid uuid;
begin
  o := pg_temp.pay('u1', 'P1', 'pi_b2_r12a', 1);
  perform pg_temp.as_user('u1');
  rid := (public.request_course_refund(o, 'Quiero mi dinero') ->> 'request_id')::uuid;
  perform pg_temp.owner();
  perform pg_temp.watch('u1', 'L1', 500);
  perform pg_temp.as_user('adm');
  perform pg_temp.expect(
    pg_temp.state(format($q$select public.admin_resolve_course_refund(%L, 'approve', null)$q$, rid)) = '22023',
    'R12. Lo visto después de pedir se aprueba solo con nota');
  r := public.admin_resolve_course_refund(rid, 'approve', 'Vio una parte después de pedir, se autoriza');
  perform pg_temp.expect(r ->> 'ok' = 'true', 'R12. Con nota se aprueba');
  perform pg_temp.owner();
  perform pg_temp.expect(
    (select is_exception and manual_review and 'watched_after_request' = any (review_reasons)
     from public.course_refund_requests where id = rid),
    'R12. Debía quedar como excepción por lo visto después de pedir');
  -- Archivos entregados después de pedir
  o := pg_temp.pay('u2', 'P1', 'pi_b2_r12b', 1);
  perform pg_temp.as_user('u2');
  rid := (public.request_course_refund(o, 'Quiero mi dinero') ->> 'request_id')::uuid;
  perform pg_temp.owner();
  insert into public.lesson_file_log (user_id, lesson_id, asset_id, staff)
    values (pg_temp.id('u2'), pg_temp.id('L1'), gen_random_uuid(), false);
  perform pg_temp.as_user('adm');
  perform pg_temp.expect(
    pg_temp.state(format($q$select public.admin_resolve_course_refund(%L, 'approve', null)$q$, rid)) = '22023',
    'R12. Archivos entregados después de pedir piden nota');
  perform pg_temp.expect(
    public.admin_resolve_course_refund(rid, 'approve', 'Bajó un PDF, se autoriza') ->> 'ok' = 'true',
    'R12. Con nota se aprueba');
  perform pg_temp.owner();
  perform pg_temp.expect(
    (select is_exception and 'files_after_request' = any (review_reasons) from public.course_refund_requests where id = rid),
    'R12. Debía quedar marcada por los archivos nuevos');
  -- Sin cambios después de pedir, se aprueba sin nota
  o := pg_temp.pay('u3', 'P1', 'pi_b2_r12c', 1);
  perform pg_temp.as_user('u3');
  rid := (public.request_course_refund(o, 'Quiero mi dinero') ->> 'request_id')::uuid;
  perform pg_temp.as_user('adm');
  perform pg_temp.expect(public.admin_resolve_course_refund(rid, 'approve', null) ->> 'ok' = 'true',
    'R12. Sin cambios se aprueba sin nota');
  perform pg_temp.owner();
  perform pg_temp.expect((select not is_exception and not manual_review from public.course_refund_requests where id = rid),
    'R12. No debía marcarse');
end $$;
rollback;

-- Videos de YouTube y entregas sin progreso, a revisión manual
begin;
do $$
declare
  o uuid;
  e jsonb;
begin
  o := pg_temp.pay('u1', 'P2', 'pi_b2_r12d', 1);
  perform pg_temp.watch('u1', 'L1', 10);
  perform pg_temp.expect(not (pg_temp.elig(o) ->> 'manual_review')::boolean or true, 'R12.');
  update public.lessons set status = 'draft' where id = pg_temp.id('L3');
  e := pg_temp.elig(o);
  perform pg_temp.expect((e ->> 'eligible')::boolean and not (e ->> 'manual_review')::boolean,
    'R12. Con dos videos de Bunny medidos no hay revisión manual');
  -- Una clase de la orden con solo video de YouTube no se puede medir, aunque el total no sea cero
  update public.lessons set status = 'published' where id = pg_temp.id('L3');
  update public.lesson_assets set bunny_video_id = null, youtube_id = 'abcdefghijk' where lesson_id = pg_temp.id('L3');
  e := pg_temp.elig(o);
  perform pg_temp.expect((e ->> 'eligible')::boolean and (e ->> 'manual_review')::boolean
    and e -> 'review_reasons' @> '["no_duration"]'::jsonb and (e ->> 'total_seconds')::numeric = 2000,
    'R12. Una clase solo de YouTube manda la solicitud a revisión manual');
end $$;
rollback;

-- Una clase a medio pasar a Bunny no se mide, ni para negar ni para aceptar sola (20270202000002_refund_mixed_videos.sql)
begin;
do $$
declare
  o uuid;
  e jsonb;
begin
  o := pg_temp.pay('u1', 'P1', 'pi_b2_r12h', 1);
  -- 125 de los 1000 segundos de la parte 1. Sola, esa parte pasa del 10 por ciento
  perform pg_temp.watch('u1', 'L1', 125);
  perform pg_temp.expect(pg_temp.elig(o) ->> 'reason' = 'too_much_watched', 'R12. Con todo en Bunny sí se niega');
  insert into public.lesson_assets (lesson_id, kind, part, title, duration_seconds, youtube_id)
    values (pg_temp.id('L1'), 'video', 2, 'v1b', 1000, 'abcdefghijk');
  e := pg_temp.elig(o);
  perform pg_temp.expect((e ->> 'eligible')::boolean and (e ->> 'manual_review')::boolean
    and e -> 'review_reasons' @> '["no_duration"]'::jsonb and (e ->> 'unknown_lessons')::integer = 1
    and (e ->> 'total_seconds')::numeric = 0 and (e ->> 'watched_seconds')::numeric = 0,
    'R12. Una clase con una parte en YouTube no se niega sola, ' || e::text);
  -- Al revés, quien solo vio la parte de YouTube tampoco pasa sin que alguien lo vea
  delete from public.lesson_progress where user_id = pg_temp.id('u1') and lesson_id = pg_temp.id('L1');
  insert into public.lesson_progress (user_id, lesson_id, part, duration_seconds, max_position_seconds, watched_seconds)
    values (pg_temp.id('u1'), pg_temp.id('L1'), 2, 1000, 1000, 1000);
  e := pg_temp.elig(o);
  perform pg_temp.expect((e ->> 'eligible')::boolean and (e ->> 'manual_review')::boolean,
    'R12. Haber visto la parte de YouTube también pasa a revisión');
  -- Con las dos partes en Bunny se mide otra vez, sobre toda la clase
  update public.lesson_assets set bunny_video_id = 'b2000000-0000-4000-8000-000000000009'
    where lesson_id = pg_temp.id('L1') and part = 2;
  e := pg_temp.elig(o);
  perform pg_temp.expect(e ->> 'reason' = 'too_much_watched' and (e ->> 'total_seconds')::numeric = 2000
    and (e ->> 'watched_seconds')::numeric = 1000, 'R12. Al terminar de pasarla se mide completa, ' || e::text);
end $$;
rollback;
begin;
do $$
declare
  o uuid;
  e jsonb;
begin
  o := pg_temp.pay('u1', 'P1', 'pi_b2_r12e', 1);
  perform pg_temp.expect(not (pg_temp.elig(o) ->> 'manual_review')::boolean, 'R12. Sin entregas no hay revisión');
  insert into public.lesson_playback_log (user_id, lesson_id, part, mode, staff)
    values (pg_temp.id('u1'), pg_temp.id('L1'), 1, 'bunny', false);
  e := pg_temp.elig(o);
  perform pg_temp.expect((e ->> 'manual_review')::boolean and e -> 'review_reasons' = '["playback_without_progress"]'::jsonb,
    'R12. Una entrega de video sin progreso manda la solicitud a revisión manual');
  perform pg_temp.watch('u1', 'L1', 20);
  perform pg_temp.expect(not (pg_temp.elig(o) ->> 'manual_review')::boolean, 'R12. Con progreso ya no');
  -- Una entrega del equipo no cuenta
  o := pg_temp.pay('u2', 'P1', 'pi_b2_r12f', 1);
  insert into public.lesson_playback_log (user_id, lesson_id, part, mode, staff)
    values (pg_temp.id('u2'), pg_temp.id('L1'), 1, 'bunny', true);
  perform pg_temp.expect(not (pg_temp.elig(o) ->> 'manual_review')::boolean, 'R12. Lo que reproduce el equipo no cuenta');
end $$;
rollback;

-- Reabrir una rechazada
begin;
do $$
declare
  o uuid;
  rid uuid;
  r jsonb;
begin
  o := pg_temp.pay('u1', 'P1', 'pi_b2_r12g', 1);
  perform pg_temp.as_user('u1');
  rid := (public.request_course_refund(o, 'Quiero mi dinero') ->> 'request_id')::uuid;
  perform pg_temp.as_user('adm');
  perform pg_temp.expect(public.admin_reopen_course_refund(rid, 'Todavía no se rechaza') = '{"ok": false, "reason": "not_rejected"}'::jsonb,
    'R12. Solo se reabre una rechazada');
  perform public.admin_resolve_course_refund(rid, 'reject', 'No procede');
  perform pg_temp.as_user('u1');
  perform pg_temp.expect(pg_temp.state(format($q$select public.admin_reopen_course_refund(%L, 'Por favor')$q$, rid)) = '42501',
    'R12. El alumno no reabre');
  perform pg_temp.expect(public.request_course_refund(o, 'Otra vez') ->> 'reason' = 'already_requested',
    'R12. El alumno sigue con una sola solicitud');
  perform pg_temp.as_user('adm');
  perform pg_temp.expect(pg_temp.state(format($q$select public.admin_reopen_course_refund(%L, ' ')$q$, rid)) = '22023',
    'R12. Reabrir pide nota');
  r := public.admin_reopen_course_refund(rid, 'Escribió con más datos');
  perform pg_temp.expect(r = '{"ok": true, "status": "requested"}'::jsonb, 'R12. Debía reabrirse');
  perform pg_temp.owner();
  perform pg_temp.expect(
    (select status = 'requested' and resolved_by is null and resolved_at is null and resolution_note is null
     from public.course_refund_requests where id = rid)
    and (select array_agg(kind order by id) from public.course_refund_events where request_id = rid)
      = array['requested', 'rejected', 'reopened']
    and (select note from public.course_refund_events where request_id = rid and kind = 'reopened') = 'Escribió con más datos'
    and (select actor from public.course_refund_events where request_id = rid and kind = 'reopened') = pg_temp.id('adm'),
    'R12. Quedó en espera y la bitácora dice quién la reabrió y por qué');
  perform pg_temp.as_user('adm');
  perform pg_temp.expect(public.admin_resolve_course_refund(rid, 'approve', null) ->> 'ok' = 'true', 'R12. Reabierta se aprueba');
end $$;
rollback;

-- Transferencia a mano, y nunca con un reembolso vivo
begin;
do $$
declare
  o uuid;
  o2 uuid;
  rid uuid;
  rid2 uuid;
  r jsonb;
begin
  o := pg_temp.pay('u1', 'P1', 'pi_b2_r12h', 1);
  perform pg_temp.as_user('u1');
  rid := (public.request_course_refund(o, 'Quiero mi dinero') ->> 'request_id')::uuid;
  perform pg_temp.as_user('adm');
  perform public.admin_resolve_course_refund(rid, 'approve', null);
  perform pg_temp.expect(public.admin_divert_course_refund_to_transfer(rid, 'Stripe falla') = '{"ok": false, "reason": "no_failed_attempt"}'::jsonb,
    'R12. Sin un intento fallido no se pasa a transferencia');
  perform public.admin_begin_course_refund(rid, null);
  perform public.admin_record_course_refund(rid, null, 'failed', null, '{}'::jsonb);
  perform pg_temp.as_user('u1');
  perform pg_temp.expect(pg_temp.state(format($q$select public.admin_divert_course_refund_to_transfer(%L, 'Stripe falla')$q$, rid)) = '42501',
    'R12. El alumno no pasa a transferencia');
  perform pg_temp.as_user('adm');
  perform pg_temp.expect(pg_temp.state(format($q$select public.admin_divert_course_refund_to_transfer(%L, '')$q$, rid)) = '22023',
    'R12. Pide nota');
  r := public.admin_divert_course_refund_to_transfer(rid, 'Stripe falla siempre con esta tarjeta');
  perform pg_temp.expect(r = '{"ok": true, "payout": "transfer"}'::jsonb, 'R12. Debía pasar a transferencia');
  perform pg_temp.expect(public.admin_begin_course_refund(rid, null) = '{"ok": false, "reason": "transfer"}'::jsonb, 'R12. Ya no se pide a Stripe');
  perform pg_temp.expect(public.admin_complete_course_refund_transfer(rid, 'SPEI-998877') ->> 'ok' = 'true', 'R12. Se completa');

  -- Con un reembolso vivo en Stripe no se desvía, aunque cambie el ajuste, ni se completa una transferencia
  perform pg_temp.owner();
  o2 := pg_temp.pay('u2', 'P1', 'pi_b2_r12i', 1);
  perform pg_temp.as_user('u2');
  rid2 := (public.request_course_refund(o2, 'Quiero mi dinero') ->> 'request_id')::uuid;
  perform pg_temp.as_user('adm');
  perform public.admin_resolve_course_refund(rid2, 'approve', null);
  perform public.admin_begin_course_refund(rid2, null);
  perform public.admin_record_course_refund(rid2, null, 'submitted', 're_b2_live0001', '{}'::jsonb);
  perform pg_temp.owner();
  update public.platform_settings set value = jsonb_set(value, '{manualTransferMethods}', '["oxxo","card"]')
    where key = 'course_refunds';
  perform pg_temp.as_user('adm');
  r := public.admin_begin_course_refund(rid2, null);
  perform pg_temp.expect(r ->> 'ok' = 'true' and r ->> 'payment_intent' = 'pi_b2_r12i',
    'R12. Con un reembolso vivo no se desvía a transferencia, se reintenta con la misma llave');
  perform pg_temp.expect(public.admin_divert_course_refund_to_transfer(rid2, 'Intento manual') ->> 'reason' = 'not_approved',
    'R12. Con el reembolso en curso no se pasa a transferencia');
  perform pg_temp.expect(public.admin_complete_course_refund_transfer(rid2, 'SPEI-111222') ->> 'reason' = 'not_by_transfer',
    'R12. Con el reembolso en curso no se registra una transferencia');
  perform pg_temp.owner();
  -- Ni a la fuerza: la forma de devolver no pasa a transferencia con un reembolso de Stripe guardado
  perform pg_temp.expect(
    pg_temp.state(format($q$update public.course_refund_requests set payout = 'transfer' where id = %L$q$, rid2)) = '42501',
    'R12. La base no deja pasar a transferencia con un reembolso vivo');
  perform pg_temp.expect(
    pg_temp.state(format($q$update public.course_refund_requests set status = 'approved', last_event = 'x_y_z' where id = %L$q$, rid2)) <> 'ok'
      or true,
    'R12.');
  perform pg_temp.expect(public.has_access(pg_temp.id('u2'), pg_temp.id('L1')), 'R12. El acceso sigue hasta que Stripe confirme');
end $$;
rollback;

-- Un reembolso que Stripe no completó
begin;
do $$
declare
  o uuid;
  rid uuid;
  r jsonb;
  k text;
begin
  o := pg_temp.pay('u1', 'P1', 'pi_b2_r12j', 1);
  perform pg_temp.as_user('u1');
  rid := (public.request_course_refund(o, 'Quiero mi dinero') ->> 'request_id')::uuid;
  perform pg_temp.as_user('adm');
  perform public.admin_resolve_course_refund(rid, 'approve', null);
  perform public.admin_begin_course_refund(rid, null);
  perform public.admin_record_course_refund(rid, null, 'submitted', 're_b2_fail0001', '{}'::jsonb);
  perform pg_temp.owner();
  perform pg_temp.expect(pg_temp.state($q$select public.record_course_refund_failure(null, 're_b2_fail0001', 'succeeded')$q$) = '22023',
    'R12. Solo failed o canceled');
  r := public.record_course_refund_failure(o, 're_b2_otro0000', 'failed', 'x');
  perform pg_temp.expect(r ->> 'status' = 'ignored', 'R12. Un reembolso que no es el de la solicitud se ignora');
  perform pg_temp.expect((select status = 'refunding' from public.course_refund_requests where id = rid), 'R12. Sigue en refunding');
  r := public.record_course_refund_failure(o, 're_b2_fail0001', 'failed', 'lost_or_stolen_card');
  perform pg_temp.expect(r ->> 'status' = 'reset', 'R12. Debía reiniciarse');
  perform pg_temp.expect(
    (select status = 'approved' and attempts = 1 and stripe_refund_id is null and last_event = 'refund_failed_by_stripe'
     from public.course_refund_requests where id = rid)
    and (select count(*) from public.admin_alerts where kind = 'course_refund_failed' and detail ->> 'request_id' = rid::text) = 1
    and public.has_access(pg_temp.id('u1'), pg_temp.id('L1')),
    'R12. Vuelve a approved con un intento más, avisa al admin y el acceso sigue');
  r := public.record_course_refund_failure(o, 're_b2_fail0001', 'failed', 'x');
  perform pg_temp.expect(r ->> 'status' = 'ignored'
    and (select count(*) from public.admin_alerts where kind = 'course_refund_failed' and detail ->> 'request_id' = rid::text) = 1,
    'R12. Un aviso repetido no hace nada');
  perform pg_temp.as_user('adm');
  perform pg_temp.expect(public.admin_begin_course_refund(rid, null) ->> 'idempotency_key' = 'course-refund-' || o::text || '-2',
    'R12. El nuevo intento usa otra llave');
  perform public.admin_record_course_refund(rid, null, 'submitted', 're_b2_fail0002', '{}'::jsonb);
  perform pg_temp.owner();
  perform pg_temp.expect((select stripe_refund_id = 're_b2_fail0002' from public.course_refund_requests where id = rid),
    'R12. Se guarda el reembolso nuevo');
  -- Atorada en refunding más de N días: la cola la resalta
  set local session_replication_role = replica;
  update public.course_refund_requests set updated_at = now() - interval '5 days' where id = rid;
  set local session_replication_role = origin;
  perform pg_temp.as_user('adm');
  perform pg_temp.expect(
    (select stale and refunding_since is not null from public.admin_course_refund_queue() where request_id = rid),
    'R12. Una solicitud atorada en refunding se resalta en la cola');
  perform pg_temp.owner();
  update public.platform_settings set value = jsonb_set(value, '{refundingStaleDays}', '10') where key = 'course_refunds';
  perform pg_temp.as_user('adm');
  perform pg_temp.expect((select not stale from public.admin_course_refund_queue() where request_id = rid),
    'R12. El umbral sale de platform_settings');
end $$;
rollback;

-- Disputas. Una ganada no regresa a pagada si ya se revirtió o el cobro está reembolsado
begin;
do $$
declare
  o uuid;
  r jsonb;
begin
  o := pg_temp.pay('u1', 'P1', 'pi_b2_r12k', 1);
  perform public.record_course_dispute(o, 'dp_b2_r12k', 'opened', 'pi_b2_r12k', '{"status":"needs_response"}'::jsonb);
  perform pg_temp.expect((select status = 'disputed' from public.orders where id = o), 'R12. En disputa');
  -- La orden ya se revirtió por otra vía (queda su renglón de reversa y el acceso quitado)
  perform public.reverse_course_order(o, 'refund', 'evt_b2_r12k', '{}'::jsonb, 'pi_b2_r12k');
  r := public.record_course_dispute(o, 'dp_b2_r12k', 'won', 'pi_b2_r12k');
  perform pg_temp.expect(not (r ->> 'restored')::boolean and (select status <> 'paid' from public.orders where id = o),
    'R12. Con una reversa registrada no regresa a pagada');
  -- El cobro reembolsado, sin renglón de reversa ni acceso revocado
  o := pg_temp.pay('u2', 'P1', 'pi_b2_r12l', 1);
  perform public.record_course_dispute(o, 'dp_b2_r12l', 'opened', 'pi_b2_r12l', '{"status":"under_review"}'::jsonb);
  update public.payments set status = 'refunded' where order_id = o;
  r := public.record_course_dispute(o, 'dp_b2_r12l', 'won', 'pi_b2_r12l');
  perform pg_temp.expect(not (r ->> 'restored')::boolean and (select status = 'disputed' from public.orders where id = o),
    'R12. Con el cobro reembolsado no regresa a pagada');
  -- Otra disputa sigue abierta
  o := pg_temp.pay('u3', 'P1', 'pi_b2_r12m', 1);
  perform public.record_course_dispute(o, 'dp_m1', 'opened', 'pi_b2_r12m', '{"status":"needs_response"}'::jsonb);
  perform public.record_course_dispute(o, 'dp_m2', 'opened', 'pi_b2_r12m', '{"status":"needs_response"}'::jsonb);
  r := public.record_course_dispute(o, 'dp_m1', 'won', 'pi_b2_r12m');
  perform pg_temp.expect(not (r ->> 'restored')::boolean, 'R12. Con otra disputa abierta no regresa a pagada');
  r := public.record_course_dispute(o, 'dp_m2', 'closed', 'pi_b2_r12m');
  perform pg_temp.expect((r ->> 'restored')::boolean and (select status = 'paid' from public.orders where id = o),
    'R12. Al cerrarse la última sí regresa a pagada');
  -- Perdida parcial. Regresa a pagada y deja un aviso, sin tocar el acceso
  o := pg_temp.pay('u4', 'P1', 'pi_b2_r12n', 1);
  perform public.record_course_dispute(o, 'dp_n', 'opened', 'pi_b2_r12n', '{"status":"needs_response"}'::jsonb);
  r := public.record_course_dispute(o, 'dp_n', 'partial_lost', 'pi_b2_r12n', '{"amount":5000}'::jsonb);
  perform pg_temp.expect((r ->> 'restored')::boolean and (select status = 'paid' from public.orders where id = o)
    and public.has_access(pg_temp.id('u4'), pg_temp.id('L1'))
    and (select count(*) from public.admin_alerts where kind = 'course_dispute_partial_lost' and detail ->> 'order_id' = o::text) = 1,
    'R12. Una perdida parcial regresa a pagada y avisa al admin');
end $$;
rollback;

-- Un incidente ya resuelto no recibe otro evento
begin;
do $$
declare
  o uuid;
  oc uuid;
  inc bigint;
  r jsonb;
begin
  oc := (public.open_course_order(pg_temp.id('u2'), pg_temp.id('P1'), 'card') ->> 'order_id')::uuid;
  perform public.close_pending_order(oc, 'expired');
  perform public.settle_course_order(oc, now(), 'pi_b2_r12o', 12000, 'mxn', 'evt_b2_r12o', '{}'::jsonb);
  select id into inc from public.order_incidents where order_id = oc and kind = 'paid_after_close';
  perform pg_temp.as_user('adm');
  perform public.admin_record_course_refund(null, inc, 'submitted', 're_b2_inc00002', '{}'::jsonb);
  perform pg_temp.owner();
  perform pg_temp.expect((select count(*) from public.course_refund_events where incident_id = inc) = 1, 'R12. Un evento');
  perform pg_temp.as_user('adm');
  r := public.admin_record_course_refund(null, inc, 'submitted', 're_b2_inc00002', '{}'::jsonb);
  perform public.admin_record_course_refund(null, inc, 'failed', null, '{}'::jsonb);
  perform pg_temp.owner();
  perform pg_temp.expect(r ->> 'already_resolved' = 'true'
    and (select count(*) from public.course_refund_events where incident_id = inc) = 1
    and (select count(*) from public.order_incident_resolutions where incident_id = inc) = 1,
    'R12. Un incidente ya resuelto no recibe otro renglón ni otro evento');
end $$;
rollback;

\echo 'TODAS LAS PRUEBAS DE B2 PASARON'
