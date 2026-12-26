-- Eliminar la cuenta propia sin perder el registro de las compras, y el correo de la cuenta que no cambia por la API
-- mientras su pantalla está apagada (cierre, grupo de la cuenta, 25 de diciembre de 2026)
--
-- El problema
--   - delete_my_account quitaba la fila de auth.users con un solo freno, la suscripción del ENARM. orders,
--     course_checkouts, course_refund_requests e invoice_requests se van en cascada con la cuenta, y con ellas el registro de
--     la venta que leen los reportes, como el de regalías (20270206000001). Los libros de dinero y de créditos no tienen
--     llave y se quedan, pero sin la orden a la que apuntan. Con un pago en camino, el aviso llegaba después a una orden
--     que ya no existía
--   - El panel ya frenaba los dos casos al eliminar una cuenta ajena (account_delete_blocker, has_paid_orders y
--     has_open_order, de 20270118000003 y 20270122000006). La cuenta propia no
--   - El correo de la cuenta se podía cambiar con la API de Supabase Auth aunque la pantalla siga apagada con la bandera
--     accountEmailChange. Solo se copiaba a private_accounts (20270116000901) y dejaba la alerta account_email_changed
--     (20270203000002). El servidor todavía no sigue el cambio completo, porque el cliente de Stripe, las invitaciones y
--     la atribución se quedan con el correo viejo (src/features/admin/settings/flagCatalog.ts)
--
-- Qué cambia
--   - delete_my_account (redefinida, misma firma y mismos permisos). Los pasos que quitan la cuenta son los mismos de
--     account_erase_core, que no cambia. Antes de esos pasos toma el candado de la cuenta, como admin_delete_user, y revisa
--     en este orden. Primero va lo que no tiene salida desde aquí, como en el panel
--       FR004 (hint has_purchases)   una orden pagada, devuelta o en contracargo, o una compra del carrito pagada. Es la
--                                    regla has_paid_orders del panel sin el renglón de payments, que es de los planes del
--                                    ENARM. El registro de la compra se conserva por ley. El alumno escribe a Ayuda, que le
--                                    dice qué pasa con sus datos. Ningún camino del equipo cierra hoy esa cuenta, porque
--                                    admin_delete_user la frena igual (has_paid_orders)
--       FR002                        lo que la pasarela seguiría cobrando. La suscripción del ENARM
--                                    (billing_blocks_account_deletion), igual que antes, y la de un plan Pro, Max o Ultra en
--                                    course_subscriptions incomplete, active o past_due sin cancel_at_period_end, la misma
--                                    regla active_subscription del panel. Con coursePlans apagado no hay filas y no frena
--       FR003 (hint has_open_order)  una orden o una compra del carrito en pending. Si vence sin pagarse se puede. Si se
--                                    paga, la cuenta pasa a FR004
--     Las consultas a orders, course_checkouts y course_subscriptions van con execute y solo si la tabla existe
--     (to_regclass), así la misma función se puede pegar con supabase/manual/pagos-b10.sql en una base de B10, que todavía
--     no tiene esas tablas
--   - my_account_delete_blocker (nueva, solo lectura, solo con sesión). Contesta lo que frenaría delete_my_account para
--     quien la llama, en el mismo orden (owner, has_purchases, active_subscription, has_open_order), o null. La app la
--     pregunta antes de quitar la foto de perfil de Storage, así una cuenta que no se puede eliminar no pierde su foto en
--     el intento (src/data/cloud/privacy.ts). Sin sesión contesta 28000 y desde otro dispositivo 42501, igual que
--     delete_my_account. No toma el candado ni decide nada. delete_my_account vuelve a revisar todo al eliminar
--   - auth_users_email_change_guard, disparador BEFORE UPDATE en auth.users. Frena con 42501 (hint
--     email_change_disabled) solo cuando cambia el correo o cuando email_change pasa a un correo nuevo, y solo mientras
--     feature_flags.accountEmailChange de platform_settings no sea el booleano true
--
-- Reglas del disparador
--   - Nunca frena otra actualización. Entrar (last_sign_in_at), los metadatos, confirmar el correo, recuperar la contraseña,
--     entrar con Google sin cambiar el correo y limpiar email_change pasan igual. Tampoco frena a una cuenta que todavía no tenía correo, porque
--     quitarle el correo a una cuenta que sí tenía también cuenta como cambio
--   - Tampoco frena el borrado suave de Supabase Auth, que le cambia el correo a la cuenta al ponerle deleted_at
--   - Mayúsculas y espacios no cuentan como cambio, igual que la huella del correo (attribution_email_hash)
--   - Sin la fila feature_flags o sin la bandera cuenta como apagada, igual que billing_flag. Si leer platform_settings
--     falla, deja pasar la actualización, para que un error de configuración nunca tumbe la entrada de nadie
--   - email_change se lee con to_jsonb, así el disparador no depende de las columnas que tenga GoTrue
--   - Salida del equipo, para corregir el correo mal escrito de un alumno mientras la bandera está apagada. En el editor
--     SQL y dentro de una sola transacción, con el correo nuevo en minúsculas y sin espacios
--       begin;
--       select set_config('app.allow_email_change', 'on', true);
--       update auth.users set email = '<correo nuevo>', updated_at = now() where id = '<id de la cuenta>';
--       update auth.identities
--          set identity_data = identity_data || jsonb_build_object('email', '<correo nuevo>'), updated_at = now()
--        where user_id = '<id de la cuenta>' and provider = 'email';
--       do $$ begin
--         if (select count(*) from auth.users u
--               join auth.identities i on i.user_id = u.id and i.provider = 'email'
--              where u.id = '<id de la cuenta>' and u.email = '<correo nuevo>' and i.email = '<correo nuevo>') <> 1 then
--           raise exception 'La receta no cambió el correo en la cuenta y en su identidad';
--         end if;
--       end $$;
--       commit;
--     El editor SQL corre todo el texto en una sola petición, commit incluido, y cada Run es otra petición, así que no se
--     puede dejar la transacción abierta para revisarla y decidir. El bloque do es la revisión antes del commit. Si la
--     cuenta y su identidad de email no quedaron con el correo nuevo, frena la transacción, el commit no la guarda y no
--     cambia nada. Para ver el resultado, después y en otro Run
--       select u.email, i.email as identidad from auth.users u
--         left join auth.identities i on i.user_id = u.id and i.provider = 'email'
--        where u.id = '<id de la cuenta>';
--     La marca vale solo para esa transacción. Nadie la pone desde la API
--     La identidad de email guarda su propia copia del correo (identity_data y su columna email, que sale de ahí). Sin el
--     segundo update se queda con el viejo, que es lo que GoTrue sí cambia en un cambio de correo de verdad
--     No manda ningún correo, ni al correo viejo ni al nuevo, ni pide confirmarlo. email_confirmed_at se queda como está.
--     Antes de correrla, el equipo confirma que el correo nuevo es del alumno, por ejemplo con un mensaje que llegue desde
--     esa dirección. Si otra cuenta ya usa ese correo, el update falla y no cambia nada
--     Es para cuentas que entran con correo. Una cuenta que entra con Google no tiene identidad de email y su correo lo da
--     Google, así que no se corrige así
--     La otra salida es prender accountEmailChange un momento, cambiar el correo con la Admin API de Supabase Auth y
--     apagarla otra vez. Mientras está prendida cualquier alumno puede cambiar su correo desde la app, así que se prefiere
--     la receta de arriba. Después de cualquiera de las dos se corre el select de arriba para ver el resultado
--     docs/DESPLIEGUE.md repite la receta
--
-- Lo que no hace
--   - No toca account_erase_core, account_delete_blocker ni admin_delete_user
--   - No borra ni cambia órdenes, pagos, commission_ledger ni credit_ledger
--   - No cambia las llaves con on delete cascade. Una cuenta sin compras se sigue eliminando completa
--   - No mira public.payments, los cobros de los planes del ENARM (paid, needs_refund o refunded). Esos se siguen yendo con
--     la cuenta, como antes, y billing_plans_test y billing_portal_test eliminan cuentas que los tienen. El panel sí los
--     frena. Queda anotado para cuando vuelva el ENARM
--   - No mira access_grants. Lo que se trasladó de studiare.mx (source migration, sin orden ni compra del carrito) no
--     frena y se va con la cuenta, igual que el acceso que dio el equipo. El aviso de la app lo dice
--     (accountDeleteDescription). Frenarlo también en el servidor queda a decisión de Ricardo
--
-- Lo que hay que saber
--   - supabase/manual/pagos-b10.sql trae esta misma delete_my_account, porque la herramienta de despliegue exige que un
--     archivo manual traiga cada función igual a la última migración que la define. Sus comprobaciones no cambian
--   - Si 20261022000002 o supabase/manual/ejecutar-en-sql-editor.sql se vuelven a correr, después va esta, porque traen la
--     versión anterior de delete_my_account
--   - Va después de 20270208000001. Trae sus permisos escritos (20270203000005)
--   - Con la bandera apagada también se frena el cambio de correo desde el panel de Supabase o con la llave de servicio,
--     porque pasan por la misma fila. Para eso está la salida del equipo. Un cambio pedido con la bandera prendida que se
--     confirma ya apagada también se frena
--   - Fallas. FR003 y FR004 de delete_my_account, que la app traduce (src/data/cloud/privacy.ts). 42501 con el hint
--     email_change_disabled del disparador, que GoTrue contesta como un error de la base
--   - Mientras esta migración no esté aplicada, my_account_delete_blocker no existe. La app de pregrado recibe PGRST202
--     y frena eliminar la cuenta con server_update, porque el delete_my_account de antes se lleva las compras. La del
--     ENARM sigue como antes
--   - my_account_delete_blocker repite las revisiones de delete_my_account porque pagos-b10.sql tiene que traer
--     delete_my_account sola. account_erase_guards_test.sql comprueba que las dos contesten lo mismo para cada cuenta
--
-- Cómo deshacer
--   drop trigger if exists auth_users_email_change_guard on auth.users;
--   drop function if exists public.auth_users_email_change_guard();
--   drop function if exists public.my_account_delete_blocker();
--   y volver a correr la Sección con delete de 20261022000002_billing_plans.sql, que trae delete_my_account de antes
--
-- Es idempotente, sin datos, y no edita migraciones anteriores

-- ===================================================================== Eliminar mi cuenta
create or replace function public.delete_my_account() returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user uuid := auth.uid();
  v_email text;
  v_paid boolean := false;
  v_billing boolean := false;
  v_open boolean := false;
begin
  if v_user is null then
    raise exception 'Hace falta iniciar sesión' using errcode = '28000';
  end if;
  if not public.is_active_device() then
    raise exception 'Este dispositivo no es el activo de la cuenta' using errcode = '42501';
  end if;
  if public.current_app_role() = 'owner' then
    raise exception 'El dueño no puede borrar su propia cuenta' using errcode = '42501';
  end if;

  -- El candado de la cuenta va antes de revisar las compras, como en admin_delete_user
  perform pg_advisory_xact_lock(hashtextextended('sync:' || v_user::text, 0));
  -- Las compras con cobro se conservan, las mismas de has_paid_orders del panel salvo payments
  if to_regclass('public.orders') is not null then
    execute 'select exists (select 1 from public.orders o where o.user_id = $1'
      || ' and o.status in (''paid'', ''refunded'', ''disputed''))'
      into v_paid using v_user;
  end if;
  if not v_paid and to_regclass('public.course_checkouts') is not null then
    execute 'select exists (select 1 from public.course_checkouts c where c.user_id = $1 and c.status = ''paid'')'
      into v_paid using v_user;
  end if;
  if v_paid then
    raise exception 'Tu cuenta tiene compras pagadas y su registro se conserva. Escríbenos desde Ayuda'
      using errcode = 'FR004', hint = 'has_purchases';
  end if;
  -- Lo que la pasarela seguiría cobrando. La suscripción del ENARM y la de un plan sin cancelar, como active_subscription
  -- del panel
  v_billing := public.billing_blocks_account_deletion(v_user);
  if not v_billing and to_regclass('public.course_subscriptions') is not null then
    execute 'select exists (select 1 from public.course_subscriptions cs where cs.user_id = $1'
      || ' and cs.status in (''incomplete'', ''active'', ''past_due'') and not cs.cancel_at_period_end'
      || ' and (cs.current_period_end is null or cs.current_period_end > now()))'
      into v_billing using v_user;
  end if;
  if v_billing then
    raise exception 'Cancela tu suscripción antes de eliminar tu cuenta' using errcode = 'FR002';
  end if;
  -- Un pago en camino que todavía puede llegar. Se libera si vence sin pagarse. Si se paga, aplica lo de arriba
  if to_regclass('public.orders') is not null then
    execute 'select exists (select 1 from public.orders o where o.user_id = $1 and o.status = ''pending'')'
      into v_open using v_user;
  end if;
  if not v_open and to_regclass('public.course_checkouts') is not null then
    execute 'select exists (select 1 from public.course_checkouts c where c.user_id = $1 and c.status = ''pending'')'
      into v_open using v_user;
  end if;
  if v_open then
    raise exception 'Tienes un pago en curso. Si vence sin pagarse, podrás eliminar tu cuenta'
      using errcode = 'FR003', hint = 'has_open_order';
  end if;

  select lower(btrim(email)) into v_email from auth.users where id = v_user;
  perform set_config('app.erasing_user', v_user::text, true);
  -- El correo de la invitación tampoco se queda, como dice el aviso de privacidad (B16)
  delete from public.signup_invitations where email = v_email;
  delete from auth.users where id = v_user;
  perform set_config('app.erasing_user', '', true);
end;
$$;

revoke all on function public.delete_my_account() from public, anon, authenticated, service_role;
grant execute on function public.delete_my_account() to authenticated;

-- ===================================================================== Qué frena eliminar mi cuenta
-- Solo lee. Contesta lo que frenaría delete_my_account para quien llama, en su mismo orden, o null si nada frena
--   owner                el dueño de la plataforma (42501 en delete_my_account)
--   has_purchases        FR004
--   active_subscription  FR002
--   has_open_order       FR003
-- Sin sesión contesta 28000 y desde un dispositivo que no es el activo 42501, igual que delete_my_account. No toma el
-- candado. La app la pregunta antes de tocar la foto de perfil, y delete_my_account vuelve a revisar todo al eliminar.
-- Repite las revisiones de arriba a propósito (ver la cabecera). Si una cambia, la otra también
create or replace function public.my_account_delete_blocker() returns text
language plpgsql stable security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_found boolean := false;
begin
  if v_user is null then
    raise exception 'Hace falta iniciar sesión' using errcode = '28000';
  end if;
  if not public.is_active_device() then
    raise exception 'Este dispositivo no es el activo de la cuenta' using errcode = '42501';
  end if;
  if public.current_app_role()::text = 'owner' then
    return 'owner';
  end if;

  if to_regclass('public.orders') is not null then
    execute 'select exists (select 1 from public.orders o where o.user_id = $1'
      || ' and o.status in (''paid'', ''refunded'', ''disputed''))'
      into v_found using v_user;
  end if;
  if not v_found and to_regclass('public.course_checkouts') is not null then
    execute 'select exists (select 1 from public.course_checkouts c where c.user_id = $1 and c.status = ''paid'')'
      into v_found using v_user;
  end if;
  if v_found then
    return 'has_purchases';
  end if;

  v_found := public.billing_blocks_account_deletion(v_user);
  if not v_found and to_regclass('public.course_subscriptions') is not null then
    execute 'select exists (select 1 from public.course_subscriptions cs where cs.user_id = $1'
      || ' and cs.status in (''incomplete'', ''active'', ''past_due'') and not cs.cancel_at_period_end'
      || ' and (cs.current_period_end is null or cs.current_period_end > now()))'
      into v_found using v_user;
  end if;
  if v_found then
    return 'active_subscription';
  end if;

  if to_regclass('public.orders') is not null then
    execute 'select exists (select 1 from public.orders o where o.user_id = $1 and o.status = ''pending'')'
      into v_found using v_user;
  end if;
  if not v_found and to_regclass('public.course_checkouts') is not null then
    execute 'select exists (select 1 from public.course_checkouts c where c.user_id = $1 and c.status = ''pending'')'
      into v_found using v_user;
  end if;
  if v_found then
    return 'has_open_order';
  end if;
  return null;
end;
$$;

revoke all on function public.my_account_delete_blocker() from public, anon, authenticated, service_role;
grant execute on function public.my_account_delete_blocker() to authenticated;

-- ===================================================================== El correo de la cuenta
-- Frena el cambio de correo mientras la bandera accountEmailChange no esté prendida. Ver las reglas en la cabecera
create or replace function public.auth_users_email_change_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_changing boolean := false;
  v_old text;
  v_new text;
  v_old_pending text;
  v_new_pending text;
  v_open boolean := false;
begin
  -- 1. Si es un cambio de correo. Si algo falla al leerlo, no lo es
  begin
    v_old := lower(btrim(coalesce(old.email, '')));
    v_new := lower(btrim(coalesce(new.email, '')));
    v_old_pending := lower(btrim(coalesce(to_jsonb(old) ->> 'email_change', '')));
    v_new_pending := lower(btrim(coalesce(to_jsonb(new) ->> 'email_change', '')));
    v_changing := v_old <> ''
      and coalesce(to_jsonb(new) ->> 'deleted_at', '') = ''
      and (v_new <> v_old
           or (v_new_pending <> '' and v_new_pending <> v_old_pending and v_new_pending <> v_old));
  exception when others then
    v_changing := false;
  end;
  if not v_changing then
    return new;
  end if;
  -- 2. La salida del equipo, solo para la transacción que la pone
  if coalesce(current_setting('app.allow_email_change', true), '') = 'on' then
    return new;
  end if;
  -- 3. La bandera. Sin fila o sin bandera queda apagada. Si la lectura falla, deja pasar
  begin
    select coalesce(s.value -> 'accountEmailChange' = 'true'::jsonb, false) into v_open
      from public.platform_settings s where s.key = 'feature_flags';
  exception when others then
    return new;
  end;
  if coalesce(v_open, false) then
    return new;
  end if;
  raise exception 'Cambiar el correo de la cuenta todavía no está disponible'
    using errcode = '42501', hint = 'email_change_disabled';
end;
$$;

-- Nadie la ejecuta por la API. Un disparador no necesita el permiso de ejecutar de quien actualiza
revoke all on function public.auth_users_email_change_guard() from public, anon, authenticated, service_role;

drop trigger if exists auth_users_email_change_guard on auth.users;
create trigger auth_users_email_change_guard before update on auth.users
  for each row execute function public.auth_users_email_change_guard();
