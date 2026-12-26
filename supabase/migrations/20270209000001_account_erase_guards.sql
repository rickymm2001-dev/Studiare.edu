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
--                                    ENARM. El alumno escribe a Ayuda para cerrar la cuenta
--       FR002                        la suscripción que la pasarela seguiría cobrando (billing_blocks_account_deletion),
--                                    igual que antes
--       FR003 (hint has_open_order)  una orden o una compra del carrito en pending. Se puede cuando venza
--     Las consultas a orders y course_checkouts van con execute y solo si la tabla existe (to_regclass), así la misma
--     función se puede pegar con supabase/manual/pagos-b10.sql en una base de B10, que todavía no tiene esas tablas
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
--   - Salida del equipo. En el editor SQL y dentro de una transacción
--       begin;
--       select set_config('app.allow_email_change', 'on', true);
--       update auth.users set email = '<correo nuevo>' where id = '<id de la cuenta>';
--       commit;
--     La marca vale solo para esa transacción. Nadie la pone desde la API
--
-- Lo que no hace
--   - No toca account_erase_core, account_delete_blocker ni admin_delete_user
--   - No borra ni cambia órdenes, pagos, commission_ledger ni credit_ledger
--   - No cambia las llaves con on delete cascade. Una cuenta sin compras se sigue eliminando completa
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
--
-- Cómo deshacer
--   drop trigger if exists auth_users_email_change_guard on auth.users;
--   drop function if exists public.auth_users_email_change_guard();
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
    raise exception 'Tu cuenta tiene compras pagadas. Escríbenos desde Ayuda para eliminarla'
      using errcode = 'FR004', hint = 'has_purchases';
  end if;
  if public.billing_blocks_account_deletion(v_user) then
    raise exception 'Cancela tu suscripción antes de eliminar tu cuenta' using errcode = 'FR002';
  end if;
  -- Un pago en camino que todavía puede llegar. Se libera cuando vence o cuando se paga, y entonces aplica lo de arriba
  if to_regclass('public.orders') is not null then
    execute 'select exists (select 1 from public.orders o where o.user_id = $1 and o.status = ''pending'')'
      into v_open using v_user;
  end if;
  if not v_open and to_regclass('public.course_checkouts') is not null then
    execute 'select exists (select 1 from public.course_checkouts c where c.user_id = $1 and c.status = ''pending'')'
      into v_open using v_user;
  end if;
  if v_open then
    raise exception 'Tienes un pago en curso. Podrás eliminar tu cuenta cuando venza'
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
