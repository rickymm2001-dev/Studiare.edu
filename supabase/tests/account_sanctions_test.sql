-- Pruebas de las sanciones a una cuenta (migración 20270121000001_account_sanctions.sql). Corre sobre la misma base que
-- las demás, con usuarios y catálogo propios (prefijo a5, datos inventados) y dentro de una sola transacción que se
-- deshace al final
--   K1  la migración se repite sin daño. El ajuste nace apagado y una sola vez, y cada disparador queda una vez
--   S1  solo el equipo pregunta, suspende, levanta y quita por sanción
--   S2  los candados de suspender. La propia cuenta, un administrador, un instructor, una cuenta que no existe, un plan
--       con cobro automático y el motivo obligatorio
--   S3  suspender quita el acceso al contenido, también a la clase de muestra, y el video contesta suspended sin
--       entregar nada. Los accesos no se tocan. Otra cuenta no se entera. Queda en la bitácora sin correo ni nombre
--   S4  una cuenta suspendida no abre una orden, una compra del carrito ni el cobro de un plan. Un pago que ya existe sí
--       se registra
--   S5  levantar la suspensión regresa todo. Una suspensión solo se levanta una vez y no se borra
--   S6  quitar un acceso de compra por sanción nace apagado. Prendido, pide motivo, solo acepta accesos de compra, deja
--       la orden pagada y los libros de dinero intactos, no se revive y queda en la bitácora
--   S7  el correo de una cuenta eliminada estando suspendida deja su huella, el de una cuenta sin suspensión no. Si
--       cambió de correo ya suspendida quedan las dos, la de entonces y la de hoy. Quien se registra con ese correo
--       genera un aviso, y con el ajuste prendido nace suspendido
--   S8  permisos de las tablas y volver a correr la migración no pisa un ajuste que el administrador cambió
-- has_access solo la ejecuta la llave de servicio, así que se llama sin rol de sesión, después de reset role
\set ON_ERROR_STOP on

create or replace function pg_temp.id(k text) returns uuid language plpgsql immutable as $$
declare
  v text := '{
    "adm": "a5000000-0000-0000-0000-0000000000a1", "ad2": "a5000000-0000-0000-0000-0000000000a2",
    "ins": "a5000000-0000-0000-0000-0000000000b1",
    "s1": "a5000000-0000-0000-0000-0000000000c1", "s2": "a5000000-0000-0000-0000-0000000000c2",
    "s3": "a5000000-0000-0000-0000-0000000000c3", "s4": "a5000000-0000-0000-0000-0000000000c4",
    "s5": "a5000000-0000-0000-0000-0000000000c5", "s6": "a5000000-0000-0000-0000-0000000000c6",
    "s7": "a5000000-0000-0000-0000-0000000000c7",
    "n1": "a5000000-0000-0000-0000-0000000000d1", "n2": "a5000000-0000-0000-0000-0000000000d2",
    "n3": "a5000000-0000-0000-0000-0000000000d3", "n4": "a5000000-0000-0000-0000-0000000000d4",
    "no": "a5000000-0000-0000-0000-0000000000ff",
    "SA": "a5100000-0000-0000-0000-000000000001", "BA": "a5200000-0000-0000-0000-000000000001",
    "LA": "a5300000-0000-0000-0000-000000000001", "LF": "a5300000-0000-0000-0000-000000000002",
    "PA": "a5500000-0000-0000-0000-000000000001", "PB": "a5500000-0000-0000-0000-000000000002"
  }';
begin
  if v::jsonb ->> k is null then raise exception 'Llave de prueba desconocida %', k; end if;
  return (v::jsonb ->> k)::uuid;
end $$;

create or replace function pg_temp.as_user(k text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config(
    'request.jwt.claims',
    jsonb_build_object('sub', pg_temp.id(k)::text, 'role', 'authenticated', 'aal', 'aal2')::text,
    true
  );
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

-- El hint con que falla una sentencia, o 'ok' si no falla
create or replace function pg_temp.hint(stmt text) returns text language plpgsql as $$
declare
  h text;
begin
  execute stmt;
  return 'ok';
exception when others then
  get stacked diagnostics h = pg_exception_hint;
  return coalesce(nullif(h, ''), sqlstate);
end $$;

-- Cuántos renglones de la bitácora del administrador tiene la cuenta k con esa acción
create or replace function pg_temp.logged(k text, p_action text) returns bigint
language sql security definer set search_path = public, pg_temp as $$
  select count(*) from public.admin_course_actions a where a.target_user = pg_temp.id(k) and a.action = p_action
$$;

-- ===================================================================== K1. Se repite sin daño
-- En su propia transacción, como S8. La migración trae lesson_playback_grant sin el respaldo con YouTube de
-- 20270209000004, y repetida fuera de una transacción se la dejaba así a todas las pruebas que siguen
begin;
\ir ../migrations/20270121000001_account_sanctions.sql
select pg_temp.expect(
  (select count(*) = 1 and bool_and(value = '{"revokePurchasedAccess":false,"suspendSanctionedSignup":false}'::jsonb)
   from public.platform_settings where key = 'sanction_policy'),
  'K1. El ajuste debía quedar sembrado una sola vez y con las dos llaves apagadas');
select pg_temp.expect(
  (select count(*) = 2 from pg_trigger where tgrelid = 'auth.users'::regclass
     and tgname in ('sanctioned_email_on_delete', 'sanctioned_signup_check'))
  and (select count(*) = 1 from pg_trigger where tgrelid = 'public.orders'::regclass
     and tgname = 'orders_suspended_no_purchase')
  and (select count(*) = 1 from pg_trigger where tgrelid = 'public.course_checkouts'::regclass
     and tgname = 'course_checkouts_suspended_no_purchase'),
  'K1. Cada disparador debía quedar una sola vez');
select pg_temp.expect(
  (select pg_get_constraintdef(oid) like '%user_suspended%' and pg_get_constraintdef(oid) like '%user_unsuspended%'
     and pg_get_constraintdef(oid) like '%access_revoked_sanction%'
     and pg_get_constraintdef(oid) like '%user_deleted%' and pg_get_constraintdef(oid) like '%access_granted%'
     and pg_get_constraintdef(oid) like '%instructor_panel_write%'
   from pg_constraint where conrelid = 'public.admin_course_actions'::regclass and conname = 'admin_course_actions_action_check'),
  'K1. El CHECK de la bitácora perdió tipos o no sumó los nuevos');
rollback;

-- ===================================================================== Preparación, como dueño de la base
begin;

insert into auth.users (id, email, raw_user_meta_data) values
  (pg_temp.id('adm'), 'a5-admin@x.mx', '{"alias":"A5 Admin"}'),
  (pg_temp.id('ad2'), 'a5-admin2@x.mx', '{"alias":"A5 Admin 2"}'),
  (pg_temp.id('ins'), 'a5-instructor@x.mx', '{"alias":"A5 Instructor"}'),
  (pg_temp.id('s1'), 'a5-alumno1@x.mx', '{"alias":"A5 Alumno 1"}'),
  (pg_temp.id('s2'), 'a5-alumno2@x.mx', '{"alias":"A5 Alumno 2"}'),
  (pg_temp.id('s3'), 'a5-alumno3@x.mx', '{"alias":"A5 Alumno 3"}'),
  (pg_temp.id('s4'), 'a5-alumno4@x.mx', '{"alias":"A5 Alumno 4"}'),
  (pg_temp.id('s5'), 'a5-alumno5@x.mx', '{"alias":"A5 Alumno 5"}'),
  (pg_temp.id('s6'), 'a5-alumno6@x.mx', '{"alias":"A5 Alumno 6"}'),
  (pg_temp.id('s7'), 'a5-alumno7@x.mx', '{"alias":"A5 Alumno 7"}');
update public.user_roles set role = 'admin' where user_id in (pg_temp.id('adm'), pg_temp.id('ad2'));
update public.user_roles set role = 'instructor' where user_id = pg_temp.id('ins');
-- Un acceso a todos los cursos que haya dejado otra prueba no estorba aquí, porque las cuentas son nuevas

-- SA publicada, de ins. BA publicada con LA, de pago, y LF, de muestra
insert into public.subjects (id, slug, title, instructor_id, status, position) values
  (pg_temp.id('SA'), 'a5-materia', 'A5 Materia', pg_temp.id('ins'), 'published', 950);
insert into public.blocks (id, subject_id, slug, title, status, position) values
  (pg_temp.id('BA'), pg_temp.id('SA'), 'a5-unidad', 'A5 Unidad', 'published', 0);
insert into public.lessons (id, block_id, title, status, position, duration_seconds, is_free_sample) values
  (pg_temp.id('LA'), pg_temp.id('BA'), 'A5 Clase de pago', 'published', 0, 600, false),
  (pg_temp.id('LF'), pg_temp.id('BA'), 'A5 Clase de muestra', 'published', 1, 600, true);
insert into public.lesson_assets (lesson_id, kind, part, youtube_id) values
  (pg_temp.id('LA'), 'video', 1, 'aaaaaaaaaaa'), (pg_temp.id('LF'), 'video', 1, 'fffffffffff');
-- Productos con precios de prueba. La clase de pago y la unidad
insert into public.products (id, kind, lesson_id, access_months, visible) values
  (pg_temp.id('PA'), 'lesson', pg_temp.id('LA'), 6, true);
insert into public.products (id, kind, block_id, access_months, visible) values
  (pg_temp.id('PB'), 'block', pg_temp.id('BA'), 6, true);
insert into public.product_prices (product_id, amount_mxn, billing) values
  (pg_temp.id('PA'), 1.11, 'one_time'), (pg_temp.id('PB'), 2.22, 'one_time');
-- s1 compró la clase de pago. La orden da su acceso de compra, como en la vida real
insert into public.orders (user_id, product_id, price_id, list_price_mxn, charged_mxn, status, paid_at, access_months)
  select pg_temp.id('s1'), pp.product_id, pp.id, pp.amount_mxn, pp.amount_mxn, 'paid', now(), 6
  from public.product_prices pp where pp.product_id = pg_temp.id('PA');
select o.id as s1_order from public.orders o where o.user_id = pg_temp.id('s1') and o.status = 'paid' \gset
select grant_id as s1_grant from public.grant_for_order(:'s1_order') \gset
-- s2 tiene la unidad por un acceso dado a mano. s7 también, y es la cuenta que se suspende, se levanta y se elimina
select public.grant_access(pg_temp.id('s2'), 'block', pg_temp.id('BA'), now() - interval '1 day', now() + interval '60 days', 'migration') as s2_grant \gset
select public.grant_access(pg_temp.id('s7'), 'block', pg_temp.id('BA'), now() - interval '1 day', now() + interval '60 days', 'migration');
-- s3 tiene un plan con cobro automático
insert into public.course_subscriptions (user_id, product_id, plan, stripe_subscription_id, status)
  select pg_temp.id('s3'), p.id, p.plan, 'sub_a5prueba', 'active' from public.products p where p.kind = 'plan' limit 1;
select pg_temp.expect(
  exists (select 1 from public.course_subscriptions where user_id = pg_temp.id('s3')),
  'Preparación. No hay un producto de plan para la suscripción de prueba');
select pg_temp.expect(
  public.has_access(pg_temp.id('s1'), pg_temp.id('LA')) and public.has_access(pg_temp.id('s1'), pg_temp.id('LF'))
  and public.has_access(pg_temp.id('s2'), pg_temp.id('LA')) and public.has_access(pg_temp.id('s4'), pg_temp.id('LF'))
  and not public.has_access(pg_temp.id('s4'), pg_temp.id('LA')),
  'Preparación. Los accesos no empiezan como se esperaba');
select pg_temp.expect(public.attribution_email_hash('a5-alumno4@x.mx') ~ '^[0-9a-f]{64}$',
  'Preparación. La base de pruebas no tiene la llave de la huella del correo');

-- ===================================================================== S1. Solo el equipo
select pg_temp.as_user('s2');
select pg_temp.expect(
  pg_temp.state(format('select public.admin_user_sanction_state(%L)', pg_temp.id('s1'))) = '42501'
  and pg_temp.state(format('select public.admin_suspend_user(%L, %L)', pg_temp.id('s1'), 'Motivo de prueba')) = '42501'
  and pg_temp.state(format('select public.admin_unsuspend_user(%L)', pg_temp.id('s1'))) = '42501'
  and pg_temp.state(format('select public.admin_revoke_purchased_access(%L, %L)', :'s1_grant', 'Motivo de prueba')) = '42501',
  'S1. Un alumno pudo preguntar, suspender, levantar o quitar por sanción');
reset role;
select pg_temp.as_user('ins');
select pg_temp.expect(
  pg_temp.state(format('select public.admin_suspend_user(%L, %L)', pg_temp.id('s1'), 'Motivo de prueba')) = '42501'
  and pg_temp.state(format('select public.admin_revoke_purchased_access(%L, %L)', :'s1_grant', 'Motivo de prueba')) = '42501',
  'S1. Un instructor pudo suspender o quitar por sanción');
reset role;
select pg_temp.expect(
  not public.account_is_suspended(pg_temp.id('s1'))
  and (select revoked_at is null from public.access_grants where id = :'s1_grant'),
  'S1. Un intento sin permiso cambió algo');

-- ===================================================================== S2. Los candados
select pg_temp.as_user('adm');
select pg_temp.expect(
  pg_temp.hint(format('select public.admin_suspend_user(%L, %L)', pg_temp.id('adm'), 'Motivo de prueba')) = 'self'
  and pg_temp.hint(format('select public.admin_suspend_user(%L, %L)', pg_temp.id('ad2'), 'Motivo de prueba')) = 'staff'
  and pg_temp.hint(format('select public.admin_suspend_user(%L, %L)', pg_temp.id('ins'), 'Motivo de prueba')) = 'staff'
  and pg_temp.hint(format('select public.admin_suspend_user(%L, %L)', pg_temp.id('no'), 'Motivo de prueba')) = 'account_missing'
  and pg_temp.hint('select public.admin_suspend_user(null, ''Motivo de prueba'')') = 'account_missing'
  and pg_temp.hint(format('select public.admin_suspend_user(%L, %L)', pg_temp.id('s3'), 'Motivo de prueba')) = 'active_subscription',
  'S2. Un candado de suspender no frenó o frenó con otro motivo');
select pg_temp.expect(
  pg_temp.hint(format('select public.admin_suspend_user(%L, null)', pg_temp.id('s1'))) = 'reason'
  and pg_temp.hint(format('select public.admin_suspend_user(%L, %L)', pg_temp.id('s1'), '  a ')) = 'reason'
  and pg_temp.hint(format('select public.admin_suspend_user(%L, %L)', pg_temp.id('s1'), repeat('x', 301))) = 'reason',
  'S2. Se pudo suspender sin motivo, con uno de menos de 3 letras o con uno de más de 300');
select pg_temp.expect(
  public.admin_user_sanction_state(pg_temp.id('adm')) ->> 'blocker' = 'self'
  and public.admin_user_sanction_state(pg_temp.id('ad2')) ->> 'blocker' = 'staff'
  and public.admin_user_sanction_state(pg_temp.id('s3')) ->> 'blocker' = 'active_subscription'
  and public.admin_user_sanction_state(pg_temp.id('no')) ->> 'blocker' = 'account_missing'
  and public.admin_user_sanction_state(pg_temp.id('s1'))
    = '{"suspension":null,"blocker":null,"times":0,"purchase_revoke_enabled":false}'::jsonb,
  'S2. La pregunta de antes no dice el mismo motivo que el intento. Salió '
    || public.admin_user_sanction_state(pg_temp.id('s1'))::text);
reset role;
select pg_temp.expect(
  (select count(*) = 0 from public.account_suspensions where user_id::text like 'a5000000-%'),
  'S2. Un candado dejó una suspensión');
-- Un plan que ya no se renueva no frena
update public.course_subscriptions set cancel_at_period_end = true where user_id = pg_temp.id('s3');
select pg_temp.as_user('adm');
select pg_temp.expect(public.admin_user_sanction_state(pg_temp.id('s3')) ->> 'blocker' is null,
  'S2. Un plan cancelado siguió frenando');
reset role;

-- ===================================================================== S3. Suspender
select count(*) as log_before from public.lesson_playback_log where user_id = pg_temp.id('s1') \gset
select pg_temp.as_user('adm');
select public.admin_suspend_user(pg_temp.id('s1'), '  Subió las clases a un grupo  ');
select pg_temp.expect(
  public.admin_user_sanction_state(pg_temp.id('s1')) -> 'suspension' ->> 'reason' = 'Subió las clases a un grupo'
  and public.admin_user_sanction_state(pg_temp.id('s1')) -> 'suspension' ->> 'origin' = 'admin'
  and public.admin_user_sanction_state(pg_temp.id('s1')) ->> 'blocker' = 'already_suspended'
  and (public.admin_user_sanction_state(pg_temp.id('s1')) ->> 'times')::integer = 1,
  'S3. La ficha no muestra la suspensión vigente con su motivo');
select pg_temp.expect(
  pg_temp.hint(format('select public.admin_suspend_user(%L, %L)', pg_temp.id('s1'), 'Otra vez')) = 'already_suspended',
  'S3. Se pudo suspender dos veces');
reset role;
select pg_temp.expect(
  not public.has_access(pg_temp.id('s1'), pg_temp.id('LA')) and not public.has_access(pg_temp.id('s1'), pg_temp.id('LF')),
  'S3. La cuenta suspendida conserva acceso al contenido o a la clase de muestra');
select pg_temp.expect(
  public.has_access(pg_temp.id('s2'), pg_temp.id('LA')) and public.has_access(pg_temp.id('s4'), pg_temp.id('LF')),
  'S3. Suspender una cuenta le quitó el acceso a otra');
select pg_temp.expect(
  (select revoked_at is null from public.access_grants where id = :'s1_grant')
  and (select status = 'paid' from public.orders where id = :'s1_order'),
  'S3. Suspender tocó el acceso o la orden');
select pg_temp.expect(
  (select count(*) = 1 and bool_and(suspended_by = pg_temp.id('adm') and lifted_at is null)
   from public.account_suspensions where user_id = pg_temp.id('s1')),
  'S3. No quedó una sola suspensión con su autor');
select pg_temp.expect(
  (select email_hmac = public.attribution_email_hash('a5-alumno1@x.mx') and email_hmac ~ '^[0-9a-f]{64}$'
   from public.account_suspensions where user_id = pg_temp.id('s1') and lifted_at is null),
  'S3. La suspensión no guardó la huella del correo que la cuenta tenía ese día');
select pg_temp.expect(
  pg_temp.logged('s1', 'user_suspended') = 1
  and (select a.actor_id = pg_temp.id('adm') and a.detail = '{"reason":"Subió las clases a un grupo"}'::jsonb
         and a.detail::text not like '%@%' and a.detail::text not like '%A5 Alumno%'
       from public.admin_course_actions a where a.target_user = pg_temp.id('s1') and a.action = 'user_suspended'),
  'S3. La bitácora no guardó quién, a quién y el motivo, o guardó un correo o un nombre');
-- El video. La cuenta suspendida recibe su razón y nada más. La otra cuenta sigue viendo
select pg_temp.as_user('s1');
select pg_temp.expect(
  public.lesson_playback_grant(pg_temp.id('LA'), 1) = '{"ok": false, "reason": "suspended"}'::jsonb
  and public.lesson_playback_grant(pg_temp.id('LF'), 1) = '{"ok": false, "reason": "suspended"}'::jsonb,
  'S3. El video no contestó suspended a la cuenta suspendida');
reset role;
select pg_temp.as_user('s2');
select pg_temp.expect((public.lesson_playback_grant(pg_temp.id('LA'), 1) ->> 'ok')::boolean,
  'S3. Otra cuenta dejó de ver el video');
reset role;
select pg_temp.expect(
  (select count(*) from public.lesson_playback_log where user_id = pg_temp.id('s1')) = :log_before,
  'S3. Quedó una entrega de video anotada a la cuenta suspendida');

-- ===================================================================== S4. Las compras nuevas
select pg_temp.expect(
  pg_temp.hint(format(
    $q$insert into public.orders (user_id, product_id, price_id, list_price_mxn, charged_mxn, status, access_months)
       select %L, pp.product_id, pp.id, pp.amount_mxn, pp.amount_mxn, 'pending', 6
       from public.product_prices pp where pp.product_id = %L$q$, pg_temp.id('s1'), pg_temp.id('PB'))) = 'suspended'
  and pg_temp.hint(format(
    $q$insert into public.course_checkouts (user_id, method, list_total_mxn, charged_total_mxn)
       values (%L, 'card', 10, 10)$q$, pg_temp.id('s1'))) = 'suspended',
  'S4. Una cuenta suspendida pudo abrir una orden o una compra del carrito');
select pg_temp.expect(
  pg_temp.state(format(
    $q$insert into public.orders (user_id, product_id, price_id, list_price_mxn, charged_mxn, status, access_months)
       select %L, pp.product_id, pp.id, pp.amount_mxn, pp.amount_mxn, 'pending', 6
       from public.product_prices pp where pp.product_id = %L$q$, pg_temp.id('s2'), pg_temp.id('PB'))) = 'ok'
  and pg_temp.state(format(
    $q$insert into public.course_checkouts (user_id, method, list_total_mxn, charged_total_mxn)
       values (%L, 'card', 10, 10)$q$, pg_temp.id('s2'))) = 'ok',
  'S4. El freno de compras alcanzó a una cuenta sin suspensión');
-- Lo que no nace en pending no se frena. Es un cobro que ya ocurrió y tiene que quedar registrado
select pg_temp.expect(
  pg_temp.state(format(
    $q$insert into public.orders (user_id, product_id, price_id, list_price_mxn, charged_mxn, status, paid_at, access_months)
       select %L, pp.product_id, pp.id, pp.amount_mxn, pp.amount_mxn, 'paid', now(), 6
       from public.product_prices pp where pp.product_id = %L$q$, pg_temp.id('s1'), pg_temp.id('PB'))) = 'ok',
  'S4. El freno de compras no dejó registrar un cobro ya hecho');
select pg_temp.expect(
  public.open_plan_checkout(pg_temp.id('s1'), (select id from public.products where kind = 'plan' limit 1), 'month')
    = '{"ok": false, "reason": "unavailable"}'::jsonb
  and position('account_is_suspended' in pg_get_functiondef('public.open_plan_checkout(uuid, uuid, text)'::regprocedure)) > 0,
  'S4. Una cuenta suspendida pudo abrir el cobro de un plan');

-- ===================================================================== S5. Levantar
select pg_temp.as_user('adm');
select pg_temp.expect(
  pg_temp.hint(format('select public.admin_unsuspend_user(%L, %L)', pg_temp.id('s1'), repeat('x', 301))) = 'reason',
  'S5. La nota de levantar aceptó más de 300 letras');
select pg_temp.expect(public.admin_unsuspend_user(pg_temp.id('s1'), 'Se aclaró con el alumno'),
  'S5. Levantar la suspensión no contestó true');
select pg_temp.expect(
  not public.admin_unsuspend_user(pg_temp.id('s1'))
  and not public.admin_unsuspend_user(pg_temp.id('s2'))
  and not public.admin_unsuspend_user(pg_temp.id('no')),
  'S5. Levantar una suspensión que no existe debía contestar false');
select pg_temp.expect(
  public.admin_user_sanction_state(pg_temp.id('s1'))
    = '{"suspension":null,"blocker":null,"times":1,"purchase_revoke_enabled":false}'::jsonb,
  'S5. La ficha sigue mostrando la suspensión. Salió ' || public.admin_user_sanction_state(pg_temp.id('s1'))::text);
reset role;
select pg_temp.expect(
  public.has_access(pg_temp.id('s1'), pg_temp.id('LA')) and public.has_access(pg_temp.id('s1'), pg_temp.id('LF')),
  'S5. Levantar la suspensión no regresó el acceso');
select pg_temp.expect(
  pg_temp.logged('s1', 'user_unsuspended') = 1 and pg_temp.logged('s2', 'user_unsuspended') = 0
  and (select a.detail = '{"reason":"Se aclaró con el alumno"}'::jsonb
       from public.admin_course_actions a where a.target_user = pg_temp.id('s1') and a.action = 'user_unsuspended'),
  'S5. Levantar no dejó un solo renglón con su nota');
select pg_temp.as_user('s1');
select pg_temp.expect((public.lesson_playback_grant(pg_temp.id('LA'), 1) ->> 'ok')::boolean,
  'S5. El video no volvió al levantar la suspensión');
reset role;
-- La historia no se edita ni se borra, ni como dueño de la base
select pg_temp.expect(
  pg_temp.state(format('update public.account_suspensions set lifted_at = null, lifted_by = null where user_id = %L',
    pg_temp.id('s1'))) = '42501'
  and pg_temp.state(format('update public.account_suspensions set reason = %L where user_id = %L', 'Otro motivo',
    pg_temp.id('s1'))) = '42501'
  and pg_temp.state(format('delete from public.account_suspensions where user_id = %L', pg_temp.id('s1'))) = '42501'
  and pg_temp.state('truncate public.account_suspensions') = '42501',
  'S5. Se pudo reabrir, editar o borrar una suspensión');
-- Se puede suspender otra vez, y cuenta como la segunda
select pg_temp.as_user('adm');
select public.admin_suspend_user(pg_temp.id('s1'), 'Reincidió');
select pg_temp.expect((public.admin_user_sanction_state(pg_temp.id('s1')) ->> 'times')::integer = 2,
  'S5. La segunda suspensión no se contó');
select pg_temp.expect(public.admin_unsuspend_user(pg_temp.id('s1')), 'S5. La segunda suspensión no se levantó');
reset role;

-- ===================================================================== S6. Quitar un acceso de compra por sanción
select (select count(*) from public.commission_ledger) as commissions_before,
  (select count(*) from public.credit_ledger) as credits_before \gset
select pg_temp.as_user('adm');
select pg_temp.expect(
  pg_temp.hint(format('select public.admin_revoke_purchased_access(%L, %L)', :'s1_grant', 'Subió las clases a un grupo'))
    = 'sanction_revoke_disabled',
  'S6. Con el ajuste apagado se pudo quitar un acceso de compra');
reset role;
select pg_temp.expect((select revoked_at is null from public.access_grants where id = :'s1_grant'),
  'S6. Con el ajuste apagado el acceso se quitó');
update public.platform_settings set value = value || '{"revokePurchasedAccess": true}'::jsonb
  where key = 'sanction_policy';
select pg_temp.as_user('adm');
select pg_temp.expect(
  (public.admin_user_sanction_state(pg_temp.id('s1')) ->> 'purchase_revoke_enabled')::boolean,
  'S6. La ficha no se entera de que el ajuste está prendido');
select pg_temp.expect(
  pg_temp.hint(format('select public.admin_revoke_purchased_access(%L, null)', :'s1_grant')) = 'reason'
  and pg_temp.hint(format('select public.admin_revoke_purchased_access(%L, %L)', :'s1_grant', 'ab')) = 'reason'
  and pg_temp.hint(format('select public.admin_revoke_purchased_access(%L, %L)', :'s2_grant', 'Motivo de prueba')) = 'not_purchase'
  and pg_temp.hint(format('select public.admin_revoke_purchased_access(%L, %L)', pg_temp.id('no'), 'Motivo de prueba')) = 'grant_missing'
  and pg_temp.hint('select public.admin_revoke_purchased_access(null, ''Motivo de prueba'')') = 'grant_missing',
  'S6. Quitar por sanción aceptó un caso que debía rechazar, o lo rechazó con otro motivo');
-- El botón de siempre sigue sin quitar un acceso de compra
select pg_temp.expect(
  pg_temp.state(format('select public.admin_revoke_course_access(%L, %L)', :'s1_grant', 'Motivo de prueba')) = '22023',
  'S6. El botón Quitar de siempre quitó un acceso de compra');
select pg_temp.expect(
  public.admin_revoke_purchased_access(:'s1_grant', '  Subió las clases a un grupo  '),
  'S6. Quitar por sanción no contestó true');
select pg_temp.expect(
  not public.admin_revoke_purchased_access(:'s1_grant', 'Otra vez'),
  'S6. Quitar por sanción dos veces debía contestar false la segunda');
reset role;
select pg_temp.expect(
  (select g.revoked_at is not null and g.revoke_reason = 'admin' and g.revoked_by = pg_temp.id('adm')
   from public.access_grants g where g.id = :'s1_grant'),
  'S6. El acceso no quedó quitado con su autor');
select pg_temp.expect(
  not public.has_access(pg_temp.id('s1'), pg_temp.id('LA')) and public.has_access(pg_temp.id('s1'), pg_temp.id('LF')),
  'S6. Sin el acceso de compra la clase de pago debía cerrarse y la de muestra seguir abierta');
select pg_temp.expect(
  (select o.status = 'paid' and o.paid_at is not null from public.orders o where o.id = :'s1_order')
  and (select count(*) from public.commission_ledger) = :commissions_before
  and (select count(*) from public.credit_ledger) = :credits_before,
  'S6. Quitar por sanción tocó la orden o los libros de dinero');
select pg_temp.expect(
  pg_temp.logged('s1', 'access_revoked_sanction') = 1
  and (select a.target_id = :'s1_grant'
         and a.detail = jsonb_build_object('reason', 'Subió las clases a un grupo', 'order', :'s1_order'::uuid, 'refunded', false)
         and a.detail::text not like '%@%'
       from public.admin_course_actions a
       where a.target_user = pg_temp.id('s1') and a.action = 'access_revoked_sanction'),
  'S6. La bitácora no guardó un solo renglón con el motivo y la orden, sin correo');
-- Un aviso repetido de la pasarela no lo revive
select pg_temp.expect(
  (select g.state = 'revoked' and g.grant_id = :'s1_grant' from public.grant_for_order(:'s1_order') g)
  and not public.has_access(pg_temp.id('s1'), pg_temp.id('LA')),
  'S6. Repetir el aviso de pago revivió el acceso quitado por sanción');

-- ===================================================================== S7. El correo sancionado
select count(*) as hashes_before from public.sanctioned_emails \gset
-- s4 se elimina suspendida, desde el panel. s5 se elimina sin suspensión. s7 se suspendió y se le levantó antes
select pg_temp.as_user('adm');
select public.admin_suspend_user(pg_temp.id('s4'), 'Grabó la pantalla');
select public.admin_suspend_user(pg_temp.id('s6'), 'Compartió su cuenta');
select public.admin_suspend_user(pg_temp.id('s7'), 'Sospecha que no se confirmó');
select public.admin_unsuspend_user(pg_temp.id('s7'));
reset role;
-- s4 cambia su correo ya suspendida, como deja hacerlo Supabase Auth, y después se elimina. Quedan las dos huellas
-- Con la bandera accountEmailChange apagada hace falta la salida del equipo (20270209000001)
select set_config('app.allow_email_change', 'on', true);
update auth.users set email = 'a5-otro4@x.mx' where id = pg_temp.id('s4');
select set_config('app.allow_email_change', '', true);
select pg_temp.as_user('adm');
select public.admin_delete_user(pg_temp.id('s4'));
select public.admin_delete_user(pg_temp.id('s5'));
select public.admin_delete_user(pg_temp.id('s7'));
reset role;
-- s6 elimina su propia cuenta estando suspendida. Es su derecho y la suspensión no lo impide
select pg_temp.as_user('s6');
select public.delete_my_account();
reset role;
select pg_temp.expect(
  (select count(*) = 0 from auth.users
   where id in (pg_temp.id('s4'), pg_temp.id('s5'), pg_temp.id('s6'), pg_temp.id('s7')))
  and (select count(*) = 0 from public.account_suspensions
       where user_id in (pg_temp.id('s4'), pg_temp.id('s6'), pg_temp.id('s7'))),
  'S7. Las cuentas no se eliminaron, o su suspensión no se fue con ellas');
select pg_temp.expect(
  (select count(*) from public.sanctioned_emails) = :hashes_before + 3
  and exists (select 1 from public.sanctioned_emails where email_hmac = public.attribution_email_hash('a5-alumno4@x.mx'))
  and exists (select 1 from public.sanctioned_emails where email_hmac = public.attribution_email_hash('a5-otro4@x.mx'))
  and exists (select 1 from public.sanctioned_emails where email_hmac = public.attribution_email_hash('a5-alumno6@x.mx'))
  and not exists (select 1 from public.sanctioned_emails where email_hmac = public.attribution_email_hash('a5-alumno5@x.mx'))
  and not exists (select 1 from public.sanctioned_emails where email_hmac = public.attribution_email_hash('a5-alumno7@x.mx')),
  'S7. Debían quedar solo las huellas de las dos cuentas eliminadas con suspensión vigente, y de la que cambió de correo las dos');
select pg_temp.expect(
  (select count(*) = 0 from public.sanctioned_emails where email_hmac like '%alumno%' or email_hmac like '%@%'),
  'S7. La huella guarda el correo');
select pg_temp.expect(
  pg_temp.state('update public.sanctioned_emails set created_at = now()') = '42501'
  and pg_temp.state('delete from public.sanctioned_emails') = '42501'
  and pg_temp.state('truncate public.sanctioned_emails') = '42501',
  'S7. Se pudo editar o borrar una huella');
-- Con el ajuste apagado. El mismo correo, con otras mayúsculas, genera un aviso y la cuenta no nace suspendida.
-- Un correo sin sanción no genera nada
insert into auth.users (id, email, raw_user_meta_data) values
  (pg_temp.id('n1'), 'A5-Alumno4@X.mx', '{"alias":"A5 Otra vez"}'),
  (pg_temp.id('n2'), 'a5-alumno5@x.mx', '{"alias":"A5 Sin sanción"}'),
  (pg_temp.id('n4'), 'a5-alumno7@x.mx', '{"alias":"A5 Suspensión levantada"}');
select pg_temp.expect(
  (select count(*) = 1 and bool_and(a.detail = '{"suspended": false}'::jsonb and a.resolved_at is null)
   from public.admin_alerts a where a.kind = 'sanctioned_signup' and a.user_id = pg_temp.id('n1'))
  and (select count(*) = 0 from public.admin_alerts a
       where a.kind = 'sanctioned_signup' and a.user_id in (pg_temp.id('n2'), pg_temp.id('n4'))),
  'S7. El registro con un correo sancionado debía dejar un solo aviso, y los otros ninguno');
select pg_temp.expect(
  not public.account_is_suspended(pg_temp.id('n1')) and public.has_access(pg_temp.id('n1'), pg_temp.id('LF'))
  and (select alias = 'A5 Otra vez' from public.profiles where id = pg_temp.id('n1')),
  'S7. Con el ajuste apagado la cuenta nueva nació suspendida, o el registro se rompió');
-- Con el ajuste prendido la cuenta nueva nace suspendida, con su aviso, y el administrador la puede levantar
update public.platform_settings set value = value || '{"suspendSanctionedSignup": true}'::jsonb
  where key = 'sanction_policy';
insert into auth.users (id, email, raw_user_meta_data) values
  (pg_temp.id('n3'), 'a5-alumno6@x.mx', '{"alias":"A5 Nace suspendida"}');
select pg_temp.expect(
  public.account_is_suspended(pg_temp.id('n3')) and not public.has_access(pg_temp.id('n3'), pg_temp.id('LF'))
  and (select count(*) = 1 and bool_and(sp.origin = 'sanctioned_signup' and sp.suspended_by is null
         and sp.email_hmac = public.attribution_email_hash('a5-alumno6@x.mx'))
       from public.account_suspensions sp where sp.user_id = pg_temp.id('n3'))
  and (select count(*) = 1 and bool_and(a.detail = '{"suspended": true}'::jsonb)
       from public.admin_alerts a where a.kind = 'sanctioned_signup' and a.user_id = pg_temp.id('n3'))
  and (select alias = 'A5 Nace suspendida' from public.profiles where id = pg_temp.id('n3')),
  'S7. Con el ajuste prendido la cuenta nueva debía nacer suspendida y con su aviso');
select pg_temp.as_user('adm');
select pg_temp.expect(
  public.admin_user_sanction_state(pg_temp.id('n3')) -> 'suspension' ->> 'origin' = 'sanctioned_signup'
  and public.admin_unsuspend_user(pg_temp.id('n3'), 'Es otra persona'),
  'S7. El administrador no pudo ver o levantar la suspensión con que nació la cuenta');
reset role;
select pg_temp.expect(public.has_access(pg_temp.id('n3'), pg_temp.id('LF')),
  'S7. Levantar la suspensión de nacimiento no regresó el acceso');

-- ===================================================================== S8. Permisos y ajuste conservado
select pg_temp.expect(
  not has_table_privilege('anon', 'public.account_suspensions', 'select,insert,update,delete')
  and not has_table_privilege('authenticated', 'public.account_suspensions', 'select,insert,update,delete')
  and not has_table_privilege('anon', 'public.sanctioned_emails', 'select,insert,update,delete')
  and not has_table_privilege('authenticated', 'public.sanctioned_emails', 'select,insert,update,delete')
  and (select bool_and(relrowsecurity) from pg_class
       where oid in ('public.account_suspensions'::regclass, 'public.sanctioned_emails'::regclass)),
  'S8. Las tablas de sanción tienen permisos para la API o les falta la seguridad por fila');

rollback;

-- Volver a correr la migración no apaga lo que el administrador prendió. En su propia transacción, sin datos de prueba
begin;
update public.platform_settings
  set value = '{"revokePurchasedAccess":true,"suspendSanctionedSignup":true}'::jsonb
  where key = 'sanction_policy';
\ir ../migrations/20270121000001_account_sanctions.sql
select pg_temp.expect(
  (select value = '{"revokePurchasedAccess":true,"suspendSanctionedSignup":true}'::jsonb
   from public.platform_settings where key = 'sanction_policy'),
  'S8. Volver a correr la migración pisó el ajuste');
rollback;
select pg_temp.expect(
  (select value = '{"revokePurchasedAccess":false,"suspendSanctionedSignup":false}'::jsonb
   from public.platform_settings where key = 'sanction_policy'),
  'S8. El ajuste no volvió a quedar apagado al terminar la prueba');

select 'TODAS LAS PRUEBAS DE SANCIONES PASARON' as resultado;
