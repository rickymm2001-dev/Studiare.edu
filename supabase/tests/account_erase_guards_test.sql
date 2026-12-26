-- Pruebas de eliminar la cuenta propia y del correo de la cuenta (migración 20270209000001_account_erase_guards.sql). Corre
-- sobre la misma base que las demás, con usuarios y catálogo propios (prefijo 9e, datos inventados) y dentro de una sola
-- transacción que se deshace al final. Los precios son de prueba
--   G0  la migración se repite sin daño y deja un solo disparador BEFORE UPDATE en auth.users
--   G1  permisos. delete_my_account solo con sesión y el disparador nadie lo ejecuta por la API
--   G2  una orden pagada, devuelta o en contracargo, o una compra del carrito pagada, frena con FR004 y no borra nada
--   G3  una orden o una compra del carrito en espera frena con FR003 y no borra nada
--   G4  el orden de los frenos. El dueño primero, luego las compras pagadas, la suscripción y al final el pago en curso
--   G5  lo vencido, fallido o cancelado no frena, y la cuenta sin compras se elimina como antes
--   E1  con la bandera apagada se frena cambiar el correo, quitarlo o dejar uno nuevo en email_change
--   E2  todo lo demás de auth.users pasa. Entrar, metadatos, confirmar, recuperar la contraseña, limpiar email_change,
--       mayúsculas y espacios, la primera vez que una cuenta recibe correo y el borrado suave
--   E3  la bandera. Sin fila, sin la clave, en false, como texto o sin objeto frena. Solo el booleano true deja pasar
--   E4  la salida del equipo vale solo con on y solo en su transacción
--   E5  si leer platform_settings falla, deja pasar
\set ON_ERROR_STOP on

create or replace function pg_temp.id(k text) returns uuid language plpgsql immutable as $$
begin
  if not (k = any (array['ins', 'own', 'pd', 'rf', 'dp', 'pc', 'po', 'pk', 'mx', 'sb', 'sx', 'cl', 'nb',
                         'e1', 'e2', 'e3', 'S1', 'B1', 'L1', 'L2', 'P1', 'P2'])) then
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
  (pg_temp.id('e1'), '9e-correo-uno@x.mx', '{"alias":"9E Correo uno"}'),
  (pg_temp.id('e2'), '9e-correo-dos@x.mx', '{"alias":"9E Correo dos"}'),
  (pg_temp.id('e3'), '9e-correo-tres@x.mx', '{"alias":"9E Correo tres"}');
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
select pg_temp.expect(
  pg_temp.orders_of('mx') = 2 and pg_temp.orders_of('cl') = 3
  and (select status = 'paid' from public.course_checkouts where user_id = pg_temp.id('pc'))
  and (select status = 'pending' from public.course_checkouts where user_id = pg_temp.id('pk')),
  'Preparación. Las compras no empiezan como se esperaba');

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

-- ===================================================================== G5. Lo que no frena
select pg_temp.expect(pg_temp.erase('cl') = 'ok', 'G5. Lo vencido, fallido o cancelado frenó la cuenta');
select pg_temp.expect(
  not pg_temp.exists_user('cl') and pg_temp.orders_of('cl') = 0
  and not exists (select 1 from public.course_checkouts where user_id = pg_temp.id('cl')),
  'G5. La cuenta con lo vencido no se eliminó completa');
select pg_temp.expect(pg_temp.erase('nb') = 'ok' and not pg_temp.exists_user('nb'),
  'G5. La cuenta sin compras no se eliminó');
select pg_temp.expect(coalesce(current_setting('app.erasing_user', true), '') = '',
  'G5. La marca del borrado se quedó puesta');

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

rollback;
