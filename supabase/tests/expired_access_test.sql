-- Pruebas de los accesos vencidos y del aviso de vencimiento por correo (migración 20270121000008_expired_access.sql).
-- Usa usuarios y catálogo propios (prefijo xv). Los montos son datos de prueba de esta transacción, no precios reales.
-- La bitácora de accesos solo se agrega, así que todo va en una transacción que se deshace entera, y cada caso con
-- sesión en un punto de guardado que también regresa el rol. Ningún correo sale de aquí, solo se mira la cola
--   P1  permisos y forma de las funciones
--   V1  my_expired_access trae lo vencido, lo devuelto y lo quitado, con su estado y sin el motivo guardado
--   V2  lo que hoy vuelve a estar cubierto no sale, ni con el mismo acceso renovado ni con todos los cursos
--   V3  de cada curso sale solo su final más reciente
--   V4  un curso escondido sale sin poderse volver a comprar, uno en borrador no sale, y un plan tampoco
--   V5  cada quien ve solo lo suyo. Otro dispositivo lanza 42501 y sin sesión 28000
--   E1  el ajuste nace apagado y apagado no encola nada, aunque el envío general esté prendido
--   E2  con el ajuste prendido y el envío general apagado, o con el tipo en pausa, tampoco
--   E3  con los dos prendidos encola una vez a los 30 días y una vez a los 7, y entre 8 y 14 días nada
--   E4  los accesos que vencen el mismo día van en un solo correo
--   E5  la baja del alumno se respeta, con su última aceptación del aviso de privacidad y con la baja de recordatorios
--   E6  quien ya renovó, quien tiene todos los cursos y quien recibió una devolución no reciben aviso
--   E7  los accesos de la migración solo con includeMigration, y los manuales nunca
--   E8  la cola no lleva correos ni arrobas
-- Cada bloque falla con un error si algo no cumple
\set ON_ERROR_STOP on

create or replace function pg_temp.id(k text) returns uuid language sql immutable as $$
  select md5('xv:' || k)::uuid
$$;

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

-- Compra un producto y lo deja pagado en este instante, como lo haría el webhook. Devuelve la orden
create or replace function pg_temp.buy(uk text, pk text, cents bigint) returns uuid language plpgsql as $$
declare
  o uuid;
  r jsonb;
begin
  o := (public.open_course_order(pg_temp.id(uk), pg_temp.id(pk), 'card') ->> 'order_id')::uuid;
  r := public.settle_course_order(o, now(), 'pi_xv_' || uk || '_' || pk, cents, 'mxn', 'evt_xv_' || uk || '_' || pk,
    jsonb_build_object('id', 'evt_xv_' || uk || '_' || pk));
  if r ->> 'status' is distinct from 'paid' then
    raise exception 'La compra de prueba de % no quedó pagada, %', uk, r;
  end if;
  return o;
end $$;

-- Los avisos de vencimiento que hay en la cola para un alumno, y los de un aviso (30 o 7)
create or replace function pg_temp.notices(uk text, p_stage integer default null) returns bigint language sql as $$
  select count(*) from public.email_outbox o
  where o.recipient_user = pg_temp.id(uk) and o.kind = 'course_access_expiring'
    and (p_stage is null or (o.data ->> 'stage')::integer = p_stage)
$$;

-- Lo vencido de un alumno, como lo pide su sesión. Un arreglo con un objeto por renglón, en el orden de la función
create or replace function pg_temp.expired_of(k text) returns jsonb language plpgsql as $$
declare
  v jsonb;
begin
  perform pg_temp.as_user(k);
  select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) into v from public.my_expired_access() x;
  execute 'reset role';
  return v;
end $$;

begin;

-- ===================================================================== Preparación, como dueño de la base
insert into auth.users (id, email, raw_user_meta_data)
  select pg_temp.id(k), 'xv-' || k || '@x.mx', jsonb_build_object('alias', 'XV ' || k)
  from unnest(array['adm', 'in1', 'u1', 'u2', 'u3', 'u4', 'u5', 'u6', 'u7', 'u8',
    'b1', 'b2', 'b3', 'b4', 'b5', 'b6', 'b7', 'b8', 'm1', 'm2']) as k;
update public.user_roles set role = 'admin' where user_id = pg_temp.id('adm');
update public.user_roles set role = 'instructor' where user_id = pg_temp.id('in1');

-- S1 publicada con B1 (L1) y B2 (L3). S2 escondida. S3 publicada con B4 (L5). S4 en borrador
insert into public.subjects (id, slug, title, instructor_id, status, position) values
  (pg_temp.id('S1'), 'xv-materia-1', 'XV Materia Uno', pg_temp.id('in1'), 'published', 1),
  (pg_temp.id('S2'), 'xv-materia-2', 'XV Materia Escondida', pg_temp.id('in1'), 'hidden', 2),
  (pg_temp.id('S3'), 'xv-materia-3', 'XV Materia Tres', pg_temp.id('in1'), 'published', 3),
  (pg_temp.id('S4'), 'xv-materia-4', 'XV Materia en borrador', pg_temp.id('in1'), 'draft', 4);
insert into public.blocks (id, subject_id, slug, title, status, position) values
  (pg_temp.id('B1'), pg_temp.id('S1'), 'xv-unidad-1', 'XV Unidad Uno', 'published', 1),
  (pg_temp.id('B2'), pg_temp.id('S1'), 'xv-unidad-2', 'XV Unidad Dos', 'published', 2),
  (pg_temp.id('B4'), pg_temp.id('S3'), 'xv-unidad-4', 'XV Unidad Cuatro', 'published', 1);
insert into public.lessons (id, block_id, title, status, position) values
  (pg_temp.id('L1'), pg_temp.id('B1'), 'XV Clase Uno', 'published', 1),
  (pg_temp.id('L3'), pg_temp.id('B2'), 'XV Clase Tres', 'published', 1),
  (pg_temp.id('L5'), pg_temp.id('B4'), 'XV Clase Cinco', 'published', 1);
insert into public.products (id, kind, lesson_id, block_id, subject_id, plan, access_months, visible) values
  (pg_temp.id('PS1'), 'subject', null, null, pg_temp.id('S1'), null, 12, true),
  (pg_temp.id('PL1'), 'lesson', pg_temp.id('L1'), null, null, null, 12, true),
  (pg_temp.id('PB4'), 'block', null, pg_temp.id('B4'), null, null, 12, true);
insert into public.product_prices (product_id, amount_mxn, billing) values
  (pg_temp.id('PS1'), 500.00, 'one_time'), (pg_temp.id('PL1'), 100.00, 'one_time'),
  (pg_temp.id('PB4'), 300.00, 'one_time');

-- ===================================================================== P1. Permisos y forma
select pg_temp.expect(
  has_function_privilege('authenticated', 'public.my_expired_access()', 'execute')
  and not has_function_privilege('anon', 'public.my_expired_access()', 'execute')
  and not has_function_privilege('service_role', 'public.my_expired_access()', 'execute')
  and has_function_privilege('service_role', 'public.enqueue_course_expiry_reminders()', 'execute')
  and not has_function_privilege('authenticated', 'public.enqueue_course_expiry_reminders()', 'execute')
  and not has_function_privilege('anon', 'public.enqueue_course_expiry_reminders()', 'execute')
  and not has_function_privilege('service_role', 'public.enqueue_course_expiry_reminders_at(timestamptz)', 'execute')
  and not has_function_privilege('authenticated', 'public.enqueue_course_expiry_reminders_at(timestamptz)', 'execute'),
  'P1. La lectura es solo de sesiones y el encolado solo de la llave de servicio');
select pg_temp.expect(
  (select bool_and(p.prosecdef and p.proconfig::text like '%search_path=public, pg_temp%')
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in ('my_expired_access', 'enqueue_course_expiry_reminders', 'enqueue_course_expiry_reminders_at'))
  and (select p.provolatile = 's' from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'my_expired_access'),
  'P1. Las tres debían ser security definer con search_path fijo, y la lectura stable');

-- ===================================================================== Accesos de la prueba de vencidos
-- u1  la materia 1 se le venció hace 35 días, la unidad 4 la compró y se la devolvieron, y la clase 3 se la quitó el admin
-- u2  la materia 1 y la clase 1 se le vencieron, pero hoy tiene la materia 1 otra vez
-- u3  dos accesos vencidos a la materia 1, hace 100 y hace 10 días
-- u4  la materia escondida vencida y la materia en borrador vencida
-- u5  la materia 1 vencida y un dispositivo registrado
-- u6  la materia 1 vencida y hoy todos los cursos por un plan
-- u7  solo un acceso de suscripción vencido
-- u8  nada
select public.grant_access(pg_temp.id('u1'), 'subject', pg_temp.id('S1'), now() - interval '400 days',
  now() - interval '35 days', 'migration');
create temp table xv (k text primary key, v uuid);
insert into xv values ('u1_refund', pg_temp.buy('u1', 'PB4', 30000));
select pg_temp.expect(public.revoke_for_order((select v from xv where k = 'u1_refund'), 'refund') = 1,
  'La devolución de prueba debía quitar un acceso');
insert into xv values ('u1_admin', public.grant_access(pg_temp.id('u1'), 'lesson', pg_temp.id('L3'),
  now() - interval '10 days', now() + interval '100 days', 'migration'));
select pg_temp.expect(public.revoke_access((select v from xv where k = 'u1_admin'), 'admin', pg_temp.id('adm')),
  'El acceso de prueba debía quitarse');

select public.grant_access(pg_temp.id('u2'), 'subject', pg_temp.id('S1'), now() - interval '400 days',
  now() - interval '35 days', 'migration');
select public.grant_access(pg_temp.id('u2'), 'lesson', pg_temp.id('L1'), now() - interval '400 days',
  now() - interval '50 days', 'migration');
select public.grant_access(pg_temp.id('u2'), 'subject', pg_temp.id('S1'), now() - interval '1 day',
  now() + interval '100 days', 'migration');

select public.grant_access(pg_temp.id('u3'), 'subject', pg_temp.id('S1'), now() - interval '500 days',
  now() - interval '100 days', 'migration');
select public.grant_access(pg_temp.id('u3'), 'subject', pg_temp.id('S1'), now() - interval '90 days',
  now() - interval '10 days', 'migration');

select public.grant_access(pg_temp.id('u4'), 'subject', pg_temp.id('S2'), now() - interval '400 days',
  now() - interval '35 days', 'migration');
select public.grant_access(pg_temp.id('u4'), 'subject', pg_temp.id('S4'), now() - interval '400 days',
  now() - interval '35 days', 'migration');

select public.grant_access(pg_temp.id('u5'), 'subject', pg_temp.id('S1'), now() - interval '400 days',
  now() - interval '35 days', 'migration');
insert into public.device_sessions (user_id, device_id, label, session_id)
  values (pg_temp.id('u5'), 'xv-dev', 'Chrome en Windows', 'ses-real');

select public.grant_access(pg_temp.id('u6'), 'subject', pg_temp.id('S1'), now() - interval '400 days',
  now() - interval '35 days', 'migration');
select public.grant_access(pg_temp.id('u6'), 'all_courses', null, now() - interval '1 day',
  now() + interval '20 days', 'subscription', null, 'sub_xv_u6');

select public.grant_access(pg_temp.id('u7'), 'subject', pg_temp.id('S3'), now() - interval '90 days',
  now() - interval '35 days', 'subscription', null, 'sub_xv_u7');

-- ===================================================================== V1. Vencido, devuelto y quitado
select pg_temp.expect(
  jsonb_array_length(pg_temp.expired_of('u1')) = 3
  and (select e ->> 'state' = 'expired' and (e ->> 'listed')::boolean
      and e ->> 'subject_slug' = 'xv-materia-1' and e ->> 'subject_title' = 'XV Materia Uno'
      and e -> 'block_id' = 'null'::jsonb and e -> 'lesson_id' = 'null'::jsonb
      and (e ->> 'ended_at')::timestamptz = now() - interval '35 days'
    from jsonb_array_elements(pg_temp.expired_of('u1')) e where e ->> 'scope' = 'subject')
  and (select e ->> 'state' = 'refunded' and (e ->> 'listed')::boolean
      and e ->> 'subject_slug' = 'xv-materia-3' and e ->> 'block_title' = 'XV Unidad Cuatro'
      and e -> 'lesson_id' = 'null'::jsonb and (e ->> 'ended_at')::timestamptz = now()
    from jsonb_array_elements(pg_temp.expired_of('u1')) e where e ->> 'scope' = 'block')
  and (select e ->> 'state' = 'revoked' and (e ->> 'listed')::boolean
      and e ->> 'subject_slug' = 'xv-materia-1' and e ->> 'block_title' = 'XV Unidad Dos'
      and e ->> 'lesson_title' = 'XV Clase Tres' and (e ->> 'ended_at')::timestamptz = now()
    from jsonb_array_elements(pg_temp.expired_of('u1')) e where e ->> 'scope' = 'lesson'),
  'V1. Debían salir la materia vencida, la unidad devuelta y la clase quitada, cada una con su estado. Salió '
    || pg_temp.expired_of('u1')::text);
-- Lo más reciente primero. La devolución y el retiro son de este instante y la materia venció hace 35 días
select pg_temp.expect(
  pg_temp.expired_of('u1') -> 2 ->> 'scope' = 'subject',
  'V1. Lo vencido debía salir de lo más reciente a lo más viejo');
-- El motivo guardado, quién lo quitó, la orden y la nota nunca salen
select pg_temp.expect(
  (select array_agg(distinct k.key order by k.key)
    from jsonb_array_elements(pg_temp.expired_of('u1')) e, jsonb_object_keys(e) as k(key))
    = array['block_id', 'block_title', 'ended_at', 'lesson_id', 'lesson_title', 'listed', 'scope', 'state',
      'subject_id', 'subject_slug', 'subject_title'],
  'V1. El renglón no debía traer más que el curso, la fecha y el estado');
select pg_temp.expect(
  pg_temp.expired_of('u1')::text !~* 'revoke_reason|revoked_by|order_id|chargeback|pi_xv|evt_xv',
  'V1. La respuesta no debía llevar el motivo guardado ni datos de la orden');

-- ===================================================================== V2. Lo que hoy vuelve a estar cubierto
select pg_temp.expect(pg_temp.expired_of('u2') = '[]'::jsonb,
  'V2. Con la materia renovada no debía salir ni la materia ni su clase vencida');
select pg_temp.expect(pg_temp.expired_of('u6') = '[]'::jsonb,
  'V2. Con todos los cursos por un plan no debía salir nada vencido');

-- ===================================================================== V3. Solo el final más reciente
select pg_temp.expect(
  jsonb_array_length(pg_temp.expired_of('u3')) = 1
  and (pg_temp.expired_of('u3') -> 0 ->> 'ended_at')::timestamptz = now() - interval '10 days'
  and pg_temp.expired_of('u3') -> 0 ->> 'state' = 'expired',
  'V3. De dos accesos vencidos al mismo curso debía salir uno, con la fecha más reciente');

-- ===================================================================== V4. Escondido, borrador y plan
select pg_temp.expect(
  jsonb_array_length(pg_temp.expired_of('u4')) = 1
  and pg_temp.expired_of('u4') -> 0 ->> 'subject_slug' = 'xv-materia-2'
  and not (pg_temp.expired_of('u4') -> 0 ->> 'listed')::boolean,
  'V4. El curso escondido debía salir sin poderse volver a comprar y el borrador no debía salir');
select pg_temp.expect(pg_temp.expired_of('u7') = '[]'::jsonb,
  'V4. Un acceso de suscripción vencido no es un curso por volver a comprar');

-- ===================================================================== V5. Solo lo propio, dispositivo y sesión
select pg_temp.expect(pg_temp.expired_of('u8') = '[]'::jsonb,
  'V5. Quien no tuvo nada no debía ver lo de otros');
savepoint s;
select pg_temp.as_user('u5', 'ses-otra');
select pg_temp.expect(pg_temp.state('select * from public.my_expired_access()') = '42501',
  'V5. Desde otro dispositivo debía lanzar 42501');
rollback to savepoint s;
savepoint s;
select pg_temp.as_user('u5', 'ses-real');
select pg_temp.expect((select count(*) from public.my_expired_access()) = 1,
  'V5. Desde el dispositivo activo debía contestar');
rollback to savepoint s;
savepoint s;
select pg_temp.as_no_session();
select pg_temp.expect(pg_temp.state('select * from public.my_expired_access()') = '28000',
  'V5. Sin sesión debía lanzar 28000');
rollback to savepoint s;
savepoint s;
set local role anon;
select pg_temp.expect(pg_temp.state('select * from public.my_expired_access()') = '42501',
  'V5. La llave pública no debía poder ejecutarla');
rollback to savepoint s;
-- Leer no escribe. La bitácora de accesos queda igual
select pg_temp.expect(
  (select count(*) from public.access_grants g where g.user_id = pg_temp.id('u1')) = 3,
  'V5. La lectura no debía agregar ni quitar accesos');

-- ===================================================================== Accesos de la prueba del aviso
-- Todas las compras se pagan en este instante y duran 12 meses, así que vencen en el mismo momento, que es el reloj
-- de la prueba. La función recibe la hora, y con ella se viaja a 40, 20, 10 y 5 días antes de ese vencimiento
--   b1  compró la materia 1
--   b2  compró la clase 1 y la unidad 4, de dos cursos distintos
--   b3  compró la materia 1 y en su última aceptación del aviso se negó a las finalidades secundarias
--   b4  compró la materia 1 y se dio de baja de los recordatorios
--   b5  compró la materia 1, se negó en una aceptación vieja y aceptó en la última
--   b6  compró la materia 1 y además tiene la materia 1 por más tiempo
--   b7  compró la materia 1 y tiene todos los cursos por un plan
--   b8  compró la materia 1 y se la devolvieron
--   m1  tiene la materia 1 por la migración, hasta el mismo día
--   m2  tiene la materia 1 a mano, hasta el mismo día
insert into xv values ('b1', pg_temp.buy('b1', 'PS1', 50000));
select pg_temp.buy('b2', 'PL1', 10000);
select pg_temp.buy('b2', 'PB4', 30000);
select pg_temp.buy('b3', 'PS1', 50000);
select pg_temp.buy('b4', 'PS1', 50000);
select pg_temp.buy('b5', 'PS1', 50000);
select pg_temp.buy('b6', 'PS1', 50000);
select pg_temp.buy('b7', 'PS1', 50000);
insert into xv values ('b8', pg_temp.buy('b8', 'PS1', 50000));
select public.revoke_for_order((select v from xv where k = 'b8'), 'refund');

-- El vencimiento común de las compras de la prueba
create temp table xv_clock on commit drop as
  select g.ends_at as e from public.access_grants g where g.order_id = (select v from xv where k = 'b1');
select pg_temp.expect((select e > now() + interval '300 days' from xv_clock),
  'La compra de prueba debía dar un acceso de 12 meses');

insert into public.privacy_acceptances (user_id, notice_version, accepted_at, marketing_opt_out) values
  (pg_temp.id('b3'), '2026-10-01', now() - interval '60 days', false),
  (pg_temp.id('b3'), '2026-12-01', now() - interval '5 days', true),
  (pg_temp.id('b5'), '2026-10-01', now() - interval '60 days', true),
  (pg_temp.id('b5'), '2026-12-01', now() - interval '5 days', false);
insert into public.review_reminder_prefs (user_id, enabled, unsubscribed_at)
  values (pg_temp.id('b4'), false, now() - interval '3 days');
select public.grant_access(pg_temp.id('b6'), 'subject', pg_temp.id('S1'), now(),
  (select e + interval '100 days' from xv_clock), 'migration');
select public.grant_access(pg_temp.id('b7'), 'all_courses', null, now() - interval '1 day',
  (select e + interval '30 days' from xv_clock), 'subscription', null, 'sub_xv_b7');
select public.grant_access(pg_temp.id('m1'), 'subject', pg_temp.id('S1'), now(), (select e from xv_clock), 'migration');
select public.grant_access(pg_temp.id('m2'), 'subject', pg_temp.id('S1'), now(), (select e from xv_clock), 'manual',
  null, null, pg_temp.id('adm'));

-- ===================================================================== E1. El ajuste nace apagado
select pg_temp.expect(
  (select value -> 'enabled' = 'false'::jsonb from public.platform_settings where key = 'course_expiry_emails'),
  'E1. course_expiry_emails debía nacer apagado');
update public.platform_settings set value = '{"enabled":true,"paused":[]}'::jsonb where key = 'email_delivery';
select public.enqueue_course_expiry_reminders_at((select e - interval '20 days' from xv_clock));
select public.enqueue_course_expiry_reminders_at((select e - interval '5 days' from xv_clock));
select pg_temp.expect(
  (select count(*) from public.email_outbox where kind = 'course_access_expiring') = 0,
  'E1. Con el ajuste apagado no debía encolarse ningún aviso, aunque el envío general esté prendido');

-- ===================================================================== E2. Envío general apagado o tipo en pausa
update public.platform_settings set value = '{"enabled":true,"includeMigration":false}'::jsonb
  where key = 'course_expiry_emails';
update public.platform_settings set value = '{"enabled":false,"paused":[]}'::jsonb where key = 'email_delivery';
select pg_temp.expect(
  public.enqueue_course_expiry_reminders_at((select e - interval '20 days' from xv_clock)) = 0
  and (select count(*) from public.email_outbox where kind = 'course_access_expiring') = 0,
  'E2. Con el envío general apagado no debía encolarse ningún aviso');
update public.platform_settings set value = '{"enabled":true,"paused":["course_access_expiring"]}'::jsonb
  where key = 'email_delivery';
select pg_temp.expect(
  public.enqueue_course_expiry_reminders_at((select e - interval '20 days' from xv_clock)) = 0
  and (select count(*) from public.email_outbox where kind = 'course_access_expiring') = 0,
  'E2. Con el tipo en pausa no debía encolarse ningún aviso');

-- ===================================================================== E3. A los 30 y a los 7 días, una vez
update public.platform_settings set value = '{"enabled":true,"paused":[]}'::jsonb where key = 'email_delivery';
select public.enqueue_course_expiry_reminders_at((select e - interval '40 days' from xv_clock));
select pg_temp.expect(pg_temp.notices('b1') = 0, 'E3. A 40 días todavía no toca ningún aviso');
select public.enqueue_course_expiry_reminders_at((select e - interval '20 days' from xv_clock));
select pg_temp.expect(pg_temp.notices('b1') = 1 and pg_temp.notices('b1', 30) = 1,
  'E3. A 20 días debía encolarse el aviso de 30');
select public.enqueue_course_expiry_reminders_at((select e - interval '20 days' from xv_clock));
select public.enqueue_course_expiry_reminders_at((select e - interval '19 days' from xv_clock));
select pg_temp.expect(pg_temp.notices('b1') = 1, 'E3. Correrla otra vez no debía repetir el aviso de 30');
select public.enqueue_course_expiry_reminders_at((select e - interval '10 days' from xv_clock));
select pg_temp.expect(pg_temp.notices('b1') = 1, 'E3. Entre 8 y 14 días no debía salir ningún aviso');
select public.enqueue_course_expiry_reminders_at((select e - interval '5 days' from xv_clock));
select public.enqueue_course_expiry_reminders_at((select e - interval '4 days' from xv_clock));
select pg_temp.expect(pg_temp.notices('b1') = 2 and pg_temp.notices('b1', 7) = 1,
  'E3. A 5 días debía encolarse el aviso de 7, una sola vez');
select pg_temp.expect(
  (select o.status = 'queued' and o.recipient_role is null
      and o.data ->> 'slug' = 'xv-materia-1' and (o.data ->> 'count')::integer = 1
      and o.data -> 'titles' = '["XV Materia Uno"]'::jsonb
      and (o.data ->> 'accessEnd')::timestamptz = (select e from xv_clock)
      and o.dedupe_key = 'course_access_expiring:' || pg_temp.id('b1')::text || ':'
        || ((select e from xv_clock) at time zone 'America/Mexico_City')::date::text || ':30'
    from public.email_outbox o
    where o.recipient_user = pg_temp.id('b1') and o.kind = 'course_access_expiring'
      and (o.data ->> 'stage')::integer = 30),
  'E3. El aviso debía llevar el curso, el día de vencimiento y su clave por alumno, día y aviso');

-- ===================================================================== E4. Un solo correo por día de vencimiento
select pg_temp.expect(
  pg_temp.notices('b2', 30) = 1 and pg_temp.notices('b2', 7) = 1
  and (select (o.data ->> 'count')::integer = 2 and jsonb_array_length(o.data -> 'titles') = 2
      and o.data -> 'titles' ? 'XV Clase Uno' and o.data -> 'titles' ? 'XV Unidad Cuatro'
      and o.data -> 'slug' = 'null'::jsonb
    from public.email_outbox o
    where o.recipient_user = pg_temp.id('b2') and o.kind = 'course_access_expiring'
      and (o.data ->> 'stage')::integer = 7),
  'E4. Dos accesos que vencen el mismo día debían ir en un solo correo, sin ficha única por ser de dos cursos');

-- ===================================================================== E5. La baja del alumno
select pg_temp.expect(pg_temp.notices('b3') = 0,
  'E5. Quien se negó a las finalidades secundarias en su última aceptación no debía recibir aviso');
select pg_temp.expect(pg_temp.notices('b4') = 0,
  'E5. Quien se dio de baja de los recordatorios no debía recibir aviso');
select pg_temp.expect(pg_temp.notices('b5') = 2,
  'E5. Quien aceptó en su última aceptación sí debía recibir los dos avisos');

-- ===================================================================== E6. Renovado, con plan y devuelto
select pg_temp.expect(pg_temp.notices('b6') = 0, 'E6. Quien ya tiene el curso por más tiempo no debía recibir aviso');
select pg_temp.expect(pg_temp.notices('b7') = 0, 'E6. Quien tiene todos los cursos por un plan no debía recibir aviso');
select pg_temp.expect(pg_temp.notices('b8') = 0, 'E6. Un acceso devuelto no debía recibir aviso');

-- ===================================================================== E7. Migración y accesos a mano
select pg_temp.expect(pg_temp.notices('m1') = 0 and pg_temp.notices('m2') = 0,
  'E7. Sin includeMigration solo se avisa de accesos comprados');
update public.platform_settings set value = '{"enabled":true,"includeMigration":true}'::jsonb
  where key = 'course_expiry_emails';
select public.enqueue_course_expiry_reminders_at((select e - interval '5 days' from xv_clock));
select pg_temp.expect(pg_temp.notices('m1') = 1 and pg_temp.notices('m1', 7) = 1,
  'E7. Con includeMigration debía avisarse también del acceso de la migración');
select pg_temp.expect(pg_temp.notices('m2') = 0, 'E7. De un acceso dado a mano nunca se avisa');

-- ===================================================================== E8. La cola no lleva correos
select pg_temp.expect(
  (select count(*) from public.email_outbox o
    where o.kind = 'course_access_expiring' and (strpos(o.data::text, '@') > 0 or o.dedupe_key like '%@%')) = 0
  and (select bool_and(o.status = 'queued' and o.attempts = 0) from public.email_outbox o
    where o.kind = 'course_access_expiring'),
  'E8. Los avisos debían quedar en la cola sin correos ni arrobas, y sin haberse mandado');

rollback;

\echo 'TODAS LAS PRUEBAS DE ACCESOS VENCIDOS Y DEL AVISO DE VENCIMIENTO PASARON'
