-- Pruebas de eliminar la cuenta propia y del correo de la cuenta (migración 20270209000001_account_erase_guards.sql). Corre
-- sobre la misma base que las demás, con usuarios y catálogo propios (prefijo 9e, datos inventados) y dentro de una sola
-- transacción que se deshace al final. Los precios son de prueba
--   G0  la migración se repite sin daño y deja un solo disparador BEFORE UPDATE en auth.users
--   G1  permisos. delete_my_account y my_account_delete_blocker solo con sesión y el disparador nadie lo ejecuta por la API
--   G2  una orden pagada, devuelta o en contracargo, o una compra del carrito pagada, frena con FR004 y no borra nada
--   G3  una orden o una compra del carrito en espera frena con FR003 y no borra nada
--   G4  el orden de los frenos. El dueño primero, luego las compras pagadas, la suscripción y al final el pago en curso
--   G5  un plan de cursos (course_subscriptions) incompleto o vigente sin cancelar frena con FR002, como en el panel
--   G6  my_account_delete_blocker contesta lo mismo que delete_my_account para cada cuenta y no cambia nada
--   G7  lo vencido, fallido o cancelado no frena, y la cuenta sin compras se elimina como antes
--   E1  con la bandera apagada se frena cambiar el correo, quitarlo o dejar uno nuevo en email_change
--   E2  todo lo demás de auth.users pasa. Entrar, metadatos, confirmar, recuperar la contraseña, limpiar email_change,
--       mayúsculas y espacios, la primera vez que una cuenta recibe correo y el borrado suave
--   E3  la bandera. Sin fila, sin la clave, en false, como texto o sin objeto frena. Solo el booleano true deja pasar
--   E4  la salida del equipo vale solo con on y solo en su transacción
--   E5  si leer platform_settings falla, deja pasar
--   E6  la receta del equipo de la cabecera cambia el correo de la cuenta y el de su identidad de email, y nada más. Su
--       bloque do frena antes del commit si falta el segundo update o si el correo no es el nuevo
\set ON_ERROR_STOP on

create or replace function pg_temp.id(k text) returns uuid language plpgsql immutable as $$
begin
  if not (k = any (array['ins', 'own', 'pd', 'rf', 'dp', 'pc', 'po', 'pk', 'mx', 'sb', 'sx', 'cl', 'nb',
                         'cs', 'ci', 'cc', 'ot', 'e1', 'e2', 'e3', 'e4', 'S1', 'B1', 'L1', 'L2', 'P1', 'P2'])) then
    raise exception 'Llave de prueba desconocida %', k;
  end if;
  return ('9e' || substr(md5('account-erase-guards-' || k), 3))::uuid;
end $$;
create or replace function pg_temp.as_user(k text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', pg_temp.id(k)::text, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  execute 'set local role authenticated';
end $$;
create or replace function pg_temp.expect(ok boolean, msg text) returns void language plpgsql as $$
begin
  if not coalesce(ok, false) then raise exception 'FALLA %', msg; end if;
end $$;
-- El sqlstate de la falla, u ok si no falla
create or replace function pg_temp.state(stmt text) returns text language plpgsql as $$
begin
  execute stmt;
  return 'ok';
exception when others then
  return sqlstate;
end $$;
-- El hint de la falla o, sin hint, su sqlstate. ok si no falla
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
-- La cuenta k intenta eliminarse. Contesta lo mismo que pg_temp.hint
create or replace function pg_temp.erase(k text) returns text language plpgsql as $$
declare
  v text;
begin
  perform pg_temp.as_user(k);
  v := pg_temp.hint('select public.delete_my_account()');
  execute 'reset role';
  return v;
end $$;
-- Lo mismo, con el sqlstate de la falla
create or replace function pg_temp.erase_code(k text) returns text language plpgsql as $$
declare
  v text;
begin
  perform pg_temp.as_user(k);
  v := pg_temp.state('select public.delete_my_account()');
  execute 'reset role';
  return v;
end $$;
-- Lo que contesta my_account_delete_blocker para la cuenta k. none si nada frena y el sqlstate si falla
create or replace function pg_temp.blocker(k text) returns text language plpgsql as $$
declare
  v text;
begin
  perform pg_temp.as_user(k);
  begin
    execute 'select public.my_account_delete_blocker()' into v;
    v := coalesce(v, 'none');
  exception when others then
    v := sqlstate;
  end;
  execute 'reset role';
  return v;
end $$;
create or replace function pg_temp.exists_user(k text) returns boolean language sql as $$
  select exists (select 1 from auth.users where id = pg_temp.id(k))
$$;
create or replace function pg_temp.orders_of(k text) returns bigint language sql as $$
  select count(*) from public.orders where user_id = pg_temp.id(k)
$$;
-- Cambia el correo de la cuenta k, como lo haría Supabase Auth. Contesta lo mismo que pg_temp.hint
create or replace function pg_temp.set_email(k text, p_email text) returns text language sql as $$
  select pg_temp.hint(format('update auth.users set email = %L where id = %L', p_email, pg_temp.id(k)))
$$;
create or replace function pg_temp.set_pending(k text, p_email text) returns text language sql as $$
  select pg_temp.hint(format('update auth.users set email_change = %L where id = %L', p_email, pg_temp.id(k)))
$$;
create or replace function pg_temp.email_of(k text) returns text language sql as $$
  select email from auth.users where id = pg_temp.id(k)
$$;
-- Pone la bandera accountEmailChange con el valor dado, o la quita con null
create or replace function pg_temp.flag(p_value jsonb) returns void language sql as $$
  update public.platform_settings
     set value = case when p_value is null then value - 'accountEmailChange'
                      else value || jsonb_build_object('accountEmailChange', p_value) end
   where key = 'feature_flags'
$$;

begin;
-- Algunas pruebas anteriores repiten migraciones viejas, así que se parte de la versión de hoy
\ir ../migrations/20270209000001_account_erase_guards.sql

-- Las columnas de Supabase Auth que el esqueleto no trae. Se quitan con el rollback del final
alter table auth.users add column if not exists email_change text default '';
alter table auth.users add column if not exists email_change_token_new text;
alter table auth.users add column if not exists email_change_sent_at timestamptz;
alter table auth.users add column if not exists encrypted_password text;
alter table auth.users add column if not exists last_sign_in_at timestamptz;
alter table auth.users add column if not exists raw_app_meta_data jsonb;
alter table auth.users add column if not exists recovery_token text;
alter table auth.users add column if not exists recovery_sent_at timestamptz;
alter table auth.users add column if not exists updated_at timestamptz;

-- La bandera del cambio de correo empieza sin poner, como en producción
insert into public.platform_settings (key, value) values ('feature_flags', '{}'::jsonb)
  on conflict (key) do update set value = case
    when jsonb_typeof(public.platform_settings.value) = 'object' then public.platform_settings.value - 'accountEmailChange'
    else '{}'::jsonb end;

insert into auth.users (id, email, raw_user_meta_data) values
  (pg_temp.id('ins'), '9e-instructor@x.mx', '{"alias":"9E Instructor"}'),
  (pg_temp.id('own'), '9e-duena@x.mx', '{"alias":"9E Dueña"}'),
  (pg_temp.id('pd'), '9e-pagada@x.mx', '{"alias":"9E Pagada"}'),
  (pg_temp.id('rf'), '9e-devuelta@x.mx', '{"alias":"9E Devuelta"}'),
  (pg_temp.id('dp'), '9e-contracargo@x.mx', '{"alias":"9E Contracargo"}'),
  (pg_temp.id('pc'), '9e-carrito-pagado@x.mx', '{"alias":"9E Carrito pagado"}'),
  (pg_temp.id('po'), '9e-en-espera@x.mx', '{"alias":"9E En espera"}'),
  (pg_temp.id('pk'), '9e-carrito-en-espera@x.mx', '{"alias":"9E Carrito en espera"}'),
  (pg_temp.id('mx'), '9e-pagada-y-en-espera@x.mx', '{"alias":"9E Pagada y en espera"}'),
  (pg_temp.id('sb'), '9e-suscripcion@x.mx', '{"alias":"9E Suscripción"}'),
  (pg_temp.id('sx'), '9e-suscripcion-y-pagada@x.mx', '{"alias":"9E Suscripción y pagada"}'),
  (pg_temp.id('cl'), '9e-vencidas@x.mx', '{"alias":"9E Vencidas"}'),
  (pg_temp.id('nb'), '9e-sin-compras@x.mx', '{"alias":"9E Sin compras"}'),
  (pg_temp.id('cs'), '9e-plan-vigente@x.mx', '{"alias":"9E Plan vigente"}'),
  (pg_temp.id('ci'), '9e-plan-incompleto@x.mx', '{"alias":"9E Plan incompleto"}'),
  (pg_temp.id('cc'), '9e-plan-cancelado@x.mx', '{"alias":"9E Plan cancelado"}'),
  (pg_temp.id('ot'), '9e-otro-dispositivo@x.mx', '{"alias":"9E Otro dispositivo"}'),
  (pg_temp.id('e1'), '9e-correo-uno@x.mx', '{"alias":"9E Correo uno"}'),
  (pg_temp.id('e2'), '9e-correo-dos@x.mx', '{"alias":"9E Correo dos"}'),
  (pg_temp.id('e3'), '9e-correo-tres@x.mx', '{"alias":"9E Correo tres"}'),
  (pg_temp.id('e4'), '9e-correo-cuatro-mal@x.mx', '{"alias":"9E Correo cuatro"}');
update public.user_roles set role = 'instructor' where user_id = pg_temp.id('ins');

-- Una materia publicada con dos clases de pago, cada una con su producto y su precio de prueba
insert into public.subjects (id, slug, title, instructor_id, status, position) values
  (pg_temp.id('S1'), '9e-materia', '9E Materia', pg_temp.id('ins'), 'published', 960);
insert into public.blocks (id, subject_id, slug, title, status, position) values
  (pg_temp.id('B1'), pg_temp.id('S1'), '9e-unidad', '9E Unidad', 'published', 0);
insert into public.lessons (id, block_id, title, status, position, duration_seconds, is_free_sample) values
  (pg_temp.id('L1'), pg_temp.id('B1'), '9E Clase uno', 'published', 0, 600, false),
  (pg_temp.id('L2'), pg_temp.id('B1'), '9E Clase dos', 'published', 1, 600, false);
insert into public.products (id, kind, lesson_id, access_months, visible) values
  (pg_temp.id('P1'), 'lesson', pg_temp.id('L1'), 6, true),
  (pg_temp.id('P2'), 'lesson', pg_temp.id('L2'), 6, true);
insert into public.product_prices (product_id, amount_mxn, billing) values
  (pg_temp.id('P1'), 1.11, 'one_time'), (pg_temp.id('P2'), 2.22, 'one_time');

-- Las órdenes de cada cuenta, con el precio de su producto
insert into public.orders (user_id, product_id, price_id, list_price_mxn, charged_mxn, status, paid_at)
  select pg_temp.id(x.k), pp.product_id, pp.id, pp.amount_mxn, pp.amount_mxn, x.status,
    case when x.status in ('paid', 'refunded', 'disputed') then now() end
  from (values
    ('own', 'P1', 'paid'),
    ('pd', 'P1', 'paid'),
    ('rf', 'P1', 'refunded'),
    ('dp', 'P1', 'disputed'),
    ('po', 'P1', 'pending'),
    ('mx', 'P1', 'paid'), ('mx', 'P2', 'pending'),
    ('sx', 'P1', 'paid'),
    ('cl', 'P1', 'expired'), ('cl', 'P1', 'failed'), ('cl', 'P2', 'canceled')
  ) as x(k, product, status)
  join public.product_prices pp on pp.product_id = pg_temp.id(x.product);
-- Las compras del carrito nacen en espera. La de pc se paga y la de cl vence
insert into public.course_checkouts (user_id, method, list_total_mxn, charged_total_mxn) values
  (pg_temp.id('pc'), 'card', 10, 10),
  (pg_temp.id('pk'), 'oxxo', 10, 10),
  (pg_temp.id('cl'), 'spei', 10, 10);
update public.course_checkouts set status = 'paid', paid_at = now() where user_id = pg_temp.id('pc');
update public.course_checkouts set status = 'expired' where user_id = pg_temp.id('cl');
-- Una suscripción con tarjeta vigente, la que la pasarela seguiría cobrando
insert into public.subscriptions (user_id, plan, status, provider, current_period_end) values
  (pg_temp.id('sb'), 'monthly', 'active', 'stripe', now() + interval '20 days'),
  (pg_temp.id('sx'), 'monthly', 'active', 'stripe', now() + interval '20 days');
-- Los planes de cursos con tarjeta (Pro, Max o Ultra). cs vigente, ci abierto en Stripe y sin pagar todavía, cc vigente
-- pero cancelado al final del periodo
insert into public.course_subscriptions (user_id, product_id, plan, stripe_subscription_id, status, current_period_end,
                                         cancel_at_period_end)
  select pg_temp.id(x.k), p.id, p.plan, x.sub, x.status, x.period_end, x.cancel
  from (values
    ('cs', 'sub_9evigente', 'active', now() + interval '20 days', false),
    ('ci', 'sub_9eincompleta', 'incomplete', null::timestamptz, false),
    ('cc', 'sub_9ecancelada', 'active', now() + interval '20 days', true)
  ) as x(k, sub, status, period_end, cancel)
  cross join lateral (select pr.id, pr.plan from public.products pr where pr.kind = 'plan' limit 1) as p;
-- La cuenta de ot está tomada por otra sesión. Quien llama sin esa sesión no es el dispositivo activo
insert into public.device_sessions (user_id, device_id, label, session_id)
  values (pg_temp.id('ot'), 'dev-9e', 'Chrome', 'sesion-9e-otra');
select pg_temp.expect(
  pg_temp.orders_of('mx') = 2 and pg_temp.orders_of('cl') = 3
  and (select status = 'paid' from public.course_checkouts where user_id = pg_temp.id('pc'))
  and (select status = 'pending' from public.course_checkouts where user_id = pg_temp.id('pk'))
  and (select count(*) = 3 from public.course_subscriptions
       where user_id in (pg_temp.id('cs'), pg_temp.id('ci'), pg_temp.id('cc'))),
  'Preparación. Las compras no empiezan como se esperaba, o no hay un producto de plan para las suscripciones');

-- ===================================================================== G0. Se repite sin daño
\ir ../migrations/20270209000001_account_erase_guards.sql
select pg_temp.expect(
  (select count(*) from pg_trigger t
   where t.tgrelid = 'auth.users'::regclass and t.tgname = 'auth_users_email_change_guard' and not t.tgisinternal) = 1
  and (select t.tgenabled = 'O'
            -- Por renglón (1), antes (2) y solo al actualizar (16), sin insert (4) ni delete (8)
            and t.tgtype & 1 = 1 and t.tgtype & 2 = 2 and t.tgtype & 16 = 16 and t.tgtype & 4 = 0 and t.tgtype & 8 = 0
            and t.tgfoid = 'public.auth_users_email_change_guard()'::regprocedure
       from pg_trigger t
       where t.tgrelid = 'auth.users'::regclass and t.tgname = 'auth_users_email_change_guard'),
  'G0. El disparador del correo no quedó una sola vez, antes de actualizar y por renglón');

-- ===================================================================== G1. Permisos
select pg_temp.expect(
  has_function_privilege('authenticated', 'public.delete_my_account()', 'execute')
  and not has_function_privilege('anon', 'public.delete_my_account()', 'execute')
  and not has_function_privilege('service_role', 'public.delete_my_account()', 'execute'),
  'G1. delete_my_account no es solo para quien tiene sesión');
select pg_temp.expect(
  has_function_privilege('authenticated', 'public.my_account_delete_blocker()', 'execute')
  and not has_function_privilege('anon', 'public.my_account_delete_blocker()', 'execute')
  and not has_function_privilege('service_role', 'public.my_account_delete_blocker()', 'execute')
  and not has_function_privilege('public', 'public.my_account_delete_blocker()', 'execute'),
  'G1. my_account_delete_blocker no es solo para quien tiene sesión');
select pg_temp.expect(
  (select p.prosecdef and p.provolatile = 's' and p.proconfig @> array['search_path=""']
          and p.prorettype = 'text'::regtype
   from pg_proc p where p.oid = 'public.my_account_delete_blocker()'::regprocedure),
  'G1. my_account_delete_blocker no es security definer, de solo lectura, con search_path vacío y texto');
-- Sin sesión no contesta. Como anon ni la puede llamar, y con el rol de sesión pero sin cuenta pide entrar
set local role anon;
select pg_temp.expect(pg_temp.state('select public.my_account_delete_blocker()') = '42501',
  'G1. Anon pudo preguntar qué frena eliminar la cuenta');
reset role;
select set_config('request.jwt.claim.sub', '', true), set_config('request.jwt.claims', '{"role":"authenticated"}', true);
set local role authenticated;
select pg_temp.expect(pg_temp.state('select public.my_account_delete_blocker()') = '28000',
  'G1. Sin cuenta en la sesión my_account_delete_blocker no pidió entrar');
reset role;
select pg_temp.expect(
  not has_function_privilege('anon', 'public.auth_users_email_change_guard()', 'execute')
  and not has_function_privilege('authenticated', 'public.auth_users_email_change_guard()', 'execute')
  and not has_function_privilege('service_role', 'public.auth_users_email_change_guard()', 'execute'),
  'G1. El disparador del correo se puede ejecutar por la API');
select pg_temp.expect(
  (select p.prosecdef and p.proconfig @> array['search_path=""'] from pg_proc p
   where p.oid = 'public.auth_users_email_change_guard()'::regprocedure)
  and (select p.prosecdef and p.proconfig @> array['search_path=public, pg_temp'] from pg_proc p
       where p.oid = 'public.delete_my_account()'::regprocedure),
  'G1. Las funciones no son security definer con su search_path');

-- ===================================================================== G2. Compras pagadas
select pg_temp.expect(
  pg_temp.erase('pd') = 'has_purchases' and pg_temp.erase('rf') = 'has_purchases'
  and pg_temp.erase('dp') = 'has_purchases' and pg_temp.erase('pc') = 'has_purchases',
  'G2. Una cuenta con una compra pagada, devuelta, en contracargo o del carrito pagada no frenó con has_purchases');
select pg_temp.expect(pg_temp.erase_code('pd') = 'FR004' and pg_temp.erase_code('pc') = 'FR004',
  'G2. El freno de las compras pagadas no contesta FR004');
select pg_temp.expect(
  pg_temp.exists_user('pd') and pg_temp.exists_user('rf') and pg_temp.exists_user('dp') and pg_temp.exists_user('pc')
  and pg_temp.orders_of('pd') = 1 and pg_temp.orders_of('rf') = 1 and pg_temp.orders_of('dp') = 1
  and exists (select 1 from public.course_checkouts where user_id = pg_temp.id('pc')),
  'G2. Frenar borró la cuenta o sus compras');

-- ===================================================================== G3. Un pago en curso
select pg_temp.expect(
  pg_temp.erase('po') = 'has_open_order' and pg_temp.erase('pk') = 'has_open_order',
  'G3. Una cuenta con una orden o una compra del carrito en espera no frenó con has_open_order');
select pg_temp.expect(pg_temp.erase_code('po') = 'FR003' and pg_temp.erase_code('pk') = 'FR003',
  'G3. El freno del pago en curso no contesta FR003');
select pg_temp.expect(
  pg_temp.exists_user('po') and pg_temp.exists_user('pk') and pg_temp.orders_of('po') = 1
  and exists (select 1 from public.course_checkouts where user_id = pg_temp.id('pk') and status = 'pending'),
  'G3. Frenar borró la cuenta o su pago en curso');

-- ===================================================================== G4. El orden de los frenos
-- El dueño no se elimina aunque tenga compras
update public.user_roles set role = 'admin' where role = 'owner';
update public.user_roles set role = 'owner' where user_id = pg_temp.id('own');
select pg_temp.expect(pg_temp.erase('own') = '42501' and pg_temp.exists_user('own'),
  'G4. El dueño no frenó con 42501 antes que sus compras');
-- Una compra pagada va antes que el pago en curso y que la suscripción. Sin compras, la suscripción va antes
select pg_temp.expect(pg_temp.erase('mx') = 'has_purchases' and pg_temp.orders_of('mx') = 2,
  'G4. Con una compra pagada y otra en espera no ganó la pagada');
select pg_temp.expect(pg_temp.erase('sx') = 'has_purchases' and pg_temp.exists_user('sx'),
  'G4. Con una compra pagada y una suscripción no ganó la compra');
select pg_temp.expect(pg_temp.erase('sb') = 'FR002' and pg_temp.exists_user('sb'),
  'G4. La suscripción con tarjeta vigente dejó de frenar con FR002');

-- ===================================================================== G5. Los planes de cursos
-- La regla active_subscription del panel. Vigente o abierto en Stripe sin pagar, y sin cancelar, frena con FR002
select pg_temp.expect(
  pg_temp.erase('cs') = 'FR002' and pg_temp.erase('ci') = 'FR002'
  and pg_temp.erase_code('cs') = 'FR002' and pg_temp.erase_code('ci') = 'FR002',
  'G5. Un plan de cursos vigente o sin pagar todavía no frenó con FR002');
select pg_temp.expect(
  pg_temp.exists_user('cs') and pg_temp.exists_user('ci')
  and (select count(*) = 2 from public.course_subscriptions where user_id in (pg_temp.id('cs'), pg_temp.id('ci'))),
  'G5. Frenar borró la cuenta o su plan de cursos');

-- ===================================================================== G6. Lo que frena, sin eliminar
-- my_account_delete_blocker contesta lo que frenaría delete_my_account. Primero cada cuenta por su nombre
select pg_temp.expect(
  pg_temp.blocker('pd') = 'has_purchases' and pg_temp.blocker('rf') = 'has_purchases'
  and pg_temp.blocker('dp') = 'has_purchases' and pg_temp.blocker('pc') = 'has_purchases'
  and pg_temp.blocker('mx') = 'has_purchases' and pg_temp.blocker('sx') = 'has_purchases'
  and pg_temp.blocker('sb') = 'active_subscription' and pg_temp.blocker('cs') = 'active_subscription'
  and pg_temp.blocker('ci') = 'active_subscription'
  and pg_temp.blocker('po') = 'has_open_order' and pg_temp.blocker('pk') = 'has_open_order'
  and pg_temp.blocker('own') = 'owner' and pg_temp.blocker('ot') = '42501'
  and pg_temp.blocker('cl') = 'none' and pg_temp.blocker('nb') = 'none' and pg_temp.blocker('cc') = 'none',
  'G6. my_account_delete_blocker no contestó el freno de cada cuenta');
-- Y lo mismo que delete_my_account, cuenta por cuenta, para que las dos no se separen
do $$
declare
  v_key text;
  v_erase text;
  v_blocker text;
begin
  foreach v_key in array array['pd', 'rf', 'dp', 'pc', 'mx', 'sx', 'sb', 'cs', 'ci', 'po', 'pk', 'own', 'ot'] loop
    v_erase := pg_temp.erase(v_key);
    v_blocker := pg_temp.blocker(v_key);
    -- El case va entre paréntesis porque PL/pgSQL corta la condición del if en el primer then
    if v_blocker is distinct from (case
         when v_erase = 'FR002' then 'active_subscription'
         when v_erase = '42501' and v_key = 'own' then 'owner'
         else v_erase end) then
      raise exception 'FALLA G6. Para % delete_my_account contesta % y my_account_delete_blocker %',
        v_key, v_erase, v_blocker;
    end if;
  end loop;
end $$;
-- Solo lee. Ninguna cuenta, compra ni plan cambió
select pg_temp.expect(
  pg_temp.exists_user('pd') and pg_temp.exists_user('sb') and pg_temp.exists_user('cs') and pg_temp.exists_user('po')
  and pg_temp.exists_user('own') and pg_temp.exists_user('ot') and pg_temp.exists_user('cl')
  and pg_temp.exists_user('nb') and pg_temp.exists_user('cc')
  and pg_temp.orders_of('pd') = 1 and pg_temp.orders_of('mx') = 2 and pg_temp.orders_of('cl') = 3
  and (select count(*) = 3 from public.course_subscriptions
       where user_id in (pg_temp.id('cs'), pg_temp.id('ci'), pg_temp.id('cc'))),
  'G6. Preguntar qué frena cambió una cuenta, una compra o un plan');

-- ===================================================================== G7. Lo que no frena
select pg_temp.expect(pg_temp.erase('cl') = 'ok', 'G7. Lo vencido, fallido o cancelado frenó la cuenta');
select pg_temp.expect(
  not pg_temp.exists_user('cl') and pg_temp.orders_of('cl') = 0
  and not exists (select 1 from public.course_checkouts where user_id = pg_temp.id('cl')),
  'G7. La cuenta con lo vencido no se eliminó completa');
select pg_temp.expect(pg_temp.erase('nb') = 'ok' and not pg_temp.exists_user('nb'),
  'G7. La cuenta sin compras no se eliminó');
-- Un plan de cursos cancelado al final del periodo ya no cobra, así que no frena
-- Eliminar y revisar van en dos sentencias. Una sola lee las tablas con la foto de antes de eliminar
select pg_temp.expect(pg_temp.erase('cc') = 'ok', 'G7. El plan cancelado al final del periodo frenó la cuenta');
select pg_temp.expect(
  not pg_temp.exists_user('cc')
  and not exists (select 1 from public.course_subscriptions where user_id = pg_temp.id('cc')),
  'G7. La cuenta con el plan cancelado al final del periodo no se eliminó');
select pg_temp.expect(coalesce(current_setting('app.erasing_user', true), '') = '',
  'G7. La marca del borrado se quedó puesta');

-- ===================================================================== E1. Con la bandera apagada
select pg_temp.expect(
  pg_temp.set_email('e1', '9e-otro@x.mx') = 'email_change_disabled'
  and pg_temp.set_email('e1', null) = 'email_change_disabled'
  and pg_temp.set_email('e1', '') = 'email_change_disabled'
  and pg_temp.set_pending('e1', '9e-otro@x.mx') = 'email_change_disabled',
  'E1. Con la bandera apagada se pudo cambiar el correo, quitarlo o dejar uno nuevo en espera');
select pg_temp.expect(
  pg_temp.state(format('update auth.users set email = %L where id = %L', '9e-otro@x.mx', pg_temp.id('e1'))) = '42501',
  'E1. El freno del correo no contesta 42501');
select pg_temp.expect(
  pg_temp.email_of('e1') = '9e-correo-uno@x.mx'
  and (select coalesce(email_change, '') = '' from auth.users where id = pg_temp.id('e1')),
  'E1. Frenar dejó el correo o el cambio en espera a medias');

-- ===================================================================== E2. Lo demás pasa
select pg_temp.expect(
  pg_temp.hint(format('update auth.users set last_sign_in_at = now() where id = %L', pg_temp.id('e1'))) = 'ok'
  and pg_temp.hint(format($q$update auth.users set raw_user_meta_data = raw_user_meta_data || '{"alias":"9E Otro"}'
                           where id = %L$q$, pg_temp.id('e1'))) = 'ok'
  and pg_temp.hint(format($q$update auth.users set raw_app_meta_data = '{"provider":"google","providers":["email","google"]}'
                           where id = %L$q$, pg_temp.id('e1'))) = 'ok'
  and pg_temp.hint(format('update auth.users set email_confirmed_at = now() where id = %L', pg_temp.id('e1'))) = 'ok'
  and pg_temp.hint(format($q$update auth.users set recovery_token = 'tok-9e', recovery_sent_at = now()
                           where id = %L$q$, pg_temp.id('e1'))) = 'ok'
  and pg_temp.hint(format($q$update auth.users set encrypted_password = 'hash-9e', recovery_token = ''
                           where id = %L$q$, pg_temp.id('e1'))) = 'ok',
  'E2. Entrar, los metadatos, confirmar o recuperar la contraseña quedaron frenados');
-- Mayúsculas y espacios no son otro correo, y email_change con el correo de hoy tampoco
select pg_temp.expect(
  pg_temp.set_email('e1', ' 9E-Correo-Uno@X.mx ') = 'ok' and pg_temp.set_email('e1', '9e-correo-uno@x.mx') = 'ok'
  and pg_temp.set_pending('e1', '9E-CORREO-UNO@x.mx') = 'ok',
  'E2. Cambiar mayúsculas o espacios del mismo correo quedó frenado');
-- Un cambio en espera que ya estaba no frena lo demás, y limpiarlo tampoco
select set_config('app.allow_email_change', 'on', true);
update auth.users set email_change = '9e-en-camino@x.mx', email_change_token_new = 'tok-9e', email_change_sent_at = now()
  where id = pg_temp.id('e2');
select set_config('app.allow_email_change', '', true);
select pg_temp.expect(
  pg_temp.hint(format('update auth.users set last_sign_in_at = now() where id = %L', pg_temp.id('e2'))) = 'ok'
  and pg_temp.set_pending('e2', '9e-en-camino@x.mx') = 'ok'
  and pg_temp.hint(format($q$update auth.users set email_change = '', email_change_token_new = '' where id = %L$q$,
                          pg_temp.id('e2'))) = 'ok'
  and pg_temp.set_pending('e2', null) = 'ok',
  'E2. Un cambio en espera que ya estaba frenó otra actualización, o no se pudo limpiar');
-- Una cuenta sin correo puede recibir el primero. Después ya es un cambio
select set_config('app.allow_email_change', 'on', true);
update auth.users set email = null where id = pg_temp.id('e2');
select set_config('app.allow_email_change', '', true);
select pg_temp.expect(
  pg_temp.set_email('e2', '9e-correo-dos@x.mx') = 'ok'
  and pg_temp.set_email('e2', '9e-correo-dos-b@x.mx') = 'email_change_disabled',
  'E2. La cuenta sin correo no pudo recibir el primero, o después sí pudo cambiarlo');
-- El borrado suave de Supabase Auth le cambia el correo a la cuenta
select pg_temp.expect(
  pg_temp.hint(format($q$update auth.users set email = '9e-borrada@x.mx', deleted_at = now() where id = %L$q$,
                      pg_temp.id('e3'))) = 'ok',
  'E2. El borrado suave quedó frenado');

-- ===================================================================== E3. La bandera
select pg_temp.flag('false');
select pg_temp.expect(pg_temp.set_email('e1', '9e-otro@x.mx') = 'email_change_disabled',
  'E3. Con la bandera en false se pudo cambiar el correo');
select pg_temp.flag('"true"');
select pg_temp.expect(pg_temp.set_email('e1', '9e-otro@x.mx') = 'email_change_disabled',
  'E3. Con la bandera como texto se pudo cambiar el correo');
select pg_temp.flag('1');
select pg_temp.expect(pg_temp.set_email('e1', '9e-otro@x.mx') = 'email_change_disabled',
  'E3. Con la bandera como número se pudo cambiar el correo');
select pg_temp.flag('true');
select pg_temp.expect(
  pg_temp.set_email('e1', '9e-correo-uno-nuevo@x.mx') = 'ok' and pg_temp.set_pending('e1', '9e-correo-uno-otro@x.mx') = 'ok'
  and pg_temp.email_of('e1') = '9e-correo-uno-nuevo@x.mx',
  'E3. Con la bandera prendida no se pudo cambiar el correo');
select pg_temp.flag(null);
select pg_temp.expect(pg_temp.set_email('e1', '9e-otro@x.mx') = 'email_change_disabled',
  'E3. Sin la clave en feature_flags se pudo cambiar el correo');
update public.platform_settings set value = '["accountEmailChange"]'::jsonb where key = 'feature_flags';
select pg_temp.expect(pg_temp.set_email('e1', '9e-otro@x.mx') = 'email_change_disabled',
  'E3. Con feature_flags sin objeto se pudo cambiar el correo');
delete from public.platform_settings where key = 'feature_flags';
select pg_temp.expect(pg_temp.set_email('e1', '9e-otro@x.mx') = 'email_change_disabled',
  'E3. Sin la fila feature_flags se pudo cambiar el correo');
insert into public.platform_settings (key, value) values ('feature_flags', '{}'::jsonb);

-- ===================================================================== E4. La salida del equipo
select set_config('app.allow_email_change', 'true', true);
select pg_temp.expect(pg_temp.set_email('e1', '9e-otro@x.mx') = 'email_change_disabled',
  'E4. La salida del equipo aceptó otro valor que on');
select set_config('app.allow_email_change', 'on', true);
select pg_temp.expect(pg_temp.set_email('e1', '9e-por-el-equipo@x.mx') = 'ok',
  'E4. Con la salida del equipo no se pudo cambiar el correo');
select set_config('app.allow_email_change', '', true);
select pg_temp.expect(
  pg_temp.email_of('e1') = '9e-por-el-equipo@x.mx' and pg_temp.set_email('e1', '9e-otro@x.mx') = 'email_change_disabled',
  'E4. La salida del equipo se quedó prendida');

-- ===================================================================== E5. Si la lectura falla
-- Solo cambia email_change, así no corren los disparadores de auth.users que siguen al correo
alter table public.platform_settings rename to platform_settings_9e;
select pg_temp.expect(pg_temp.set_pending('e1', '9e-sin-ajustes@x.mx') = 'ok',
  'E5. Con platform_settings ilegible el disparador frenó la actualización');
alter table public.platform_settings_9e rename to platform_settings;
select pg_temp.expect(pg_temp.set_pending('e1', '9e-ya-con-ajustes@x.mx') = 'email_change_disabled',
  'E5. Con platform_settings de vuelta el disparador dejó de frenar');

-- ===================================================================== E6. La receta del equipo
-- El esqueleto no trae auth.identities. Se crea con la forma de Supabase Auth, con la columna email que sale de
-- identity_data, y se quita con el rollback del final
create table if not exists auth.identities (
  provider_id text not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  identity_data jsonb not null,
  provider text not null,
  last_sign_in_at timestamptz,
  created_at timestamptz default now(),
  updated_at timestamptz default now(),
  email text generated always as (lower(identity_data ->> 'email')) stored,
  id uuid primary key default gen_random_uuid(),
  unique (provider_id, provider)
);
-- e4 escribió mal su correo al registrarse. Tiene su identidad de email y una de Google con otro correo
insert into auth.identities (provider_id, user_id, identity_data, provider) values
  (pg_temp.id('e4')::text, pg_temp.id('e4'),
   jsonb_build_object('sub', pg_temp.id('e4')::text, 'email', '9e-correo-cuatro-mal@x.mx', 'email_verified', true),
   'email'),
  ('9e-google-sub', pg_temp.id('e4'),
   jsonb_build_object('sub', '9e-google-sub', 'email', '9e-cuatro@gmail.example'), 'google');
select pg_temp.expect(pg_temp.set_email('e4', '9e-correo-cuatro@x.mx') = 'email_change_disabled',
  'E6. Con la bandera apagada se pudo cambiar el correo sin la receta');
-- El bloque do de la receta, igual al de la cabecera, con el id de la cuenta k y el correo nuevo. ok si deja llegar al
-- commit y su sqlstate si frena la transacción
create or replace function pg_temp.recipe_guard(k text, p_email text) returns text language sql as $f$
  select pg_temp.state(format($q$do $g$ begin
  if (select count(*) from auth.users u
        join auth.identities i on i.user_id = u.id and i.provider = 'email'
       where u.id = %L and u.email = %L and i.email = %L) <> 1 then
    raise exception 'La receta no cambió el correo en la cuenta y en su identidad';
  end if;
end $g$$q$, pg_temp.id(k), p_email, p_email))
$f$;
-- La receta de la cabecera, con la marca que vale para la transacción. Aquí la transacción es la de la prueba, así
-- que la marca se quita a mano al terminar, como en E4
select set_config('app.allow_email_change', 'on', true);
update auth.users set email = '9e-correo-cuatro@x.mx', updated_at = now() where id = pg_temp.id('e4');
-- Sin el segundo update la identidad de email sigue con el correo viejo y el bloque do frena antes del commit
select pg_temp.expect(pg_temp.recipe_guard('e4', '9e-correo-cuatro@x.mx') = 'P0001',
  'E6. El bloque do de la receta dejó llegar al commit sin el segundo update');
update auth.identities
   set identity_data = identity_data || jsonb_build_object('email', '9e-correo-cuatro@x.mx'), updated_at = now()
 where user_id = pg_temp.id('e4') and provider = 'email';
-- Con los dos updates deja llegar al commit, y con un correo que no es el nuevo frena
select pg_temp.expect(pg_temp.recipe_guard('e4', '9e-correo-cuatro@x.mx') = 'ok',
  'E6. El bloque do de la receta frenó con el correo nuevo en la cuenta y en su identidad');
select pg_temp.expect(pg_temp.recipe_guard('e4', '9e-correo-cuatro-otro@x.mx') = 'P0001',
  'E6. El bloque do de la receta dejó llegar al commit con otro correo');
select set_config('app.allow_email_change', '', true);
-- El select de después, para ver el resultado. Un solo renglón con el correo nuevo en las dos columnas
select pg_temp.expect(
  (select count(*) = 1 and bool_and(u.email = '9e-correo-cuatro@x.mx' and i.email = '9e-correo-cuatro@x.mx')
   from auth.users u
   left join auth.identities i on i.user_id = u.id and i.provider = 'email'
   where u.id = pg_temp.id('e4')),
  'E6. La revisión de la receta no dio un renglón con el correo nuevo en la cuenta y en su identidad');
-- Lo demás de la identidad se queda, y la de Google no se toca
select pg_temp.expect(
  (select identity_data ->> 'email' = '9e-correo-cuatro@x.mx' and identity_data ->> 'sub' = pg_temp.id('e4')::text
          and (identity_data ->> 'email_verified')::boolean
   from auth.identities where user_id = pg_temp.id('e4') and provider = 'email')
  and (select email = '9e-cuatro@gmail.example' and identity_data ->> 'email' = '9e-cuatro@gmail.example'
       from auth.identities where user_id = pg_temp.id('e4') and provider = 'google'),
  'E6. La receta cambió algo más que el correo de la identidad de email');
select pg_temp.expect(pg_temp.set_email('e4', '9e-correo-cuatro-otro@x.mx') = 'email_change_disabled',
  'E6. Después de la receta el correo se pudo cambiar sin ella');

rollback;
