-- M3 de pregrado. Correos de la compra de un curso (docs/PLAN_PREGRADO.md, 4.10 y M3).
--
-- Qué agrega
--   - Tres tipos en email_kinds. course_purchase (compra confirmada y acceso activado, en un solo correo),
--     course_payment_pending (la ficha de OXXO o los datos de SPEI ya salieron y falta pagar) y
--     migration_welcome (el de la migración de alumnos, que NO pasa por la cola: su enlace es un secreto de
--     un solo uso y lo manda scripts/migration/send-migration-email.ts. El tipo existe para que el conteo del
--     admin y la plantilla coincidan)
--   - Un disparador en access_grants. Al nacer un acceso de una compra (source purchase) deja course_purchase
--     en la cola, con el título, el monto de la orden (charged_mxn) y el fin del acceso. Va en un disparador
--     y no en order_paid_effects porque ese enganche lo redefinen E2, E3 y B2 y lo que pongamos ahí se
--     pisaría. Es el mismo camino para tarjeta, OXXO y SPEI, porque los tres dan el acceso con grant_for_order
--   - enqueue_course_pending_email(p_order). La llama el webhook de Stripe cuando una sesión termina sin pagar
--     (la ficha ya salió). Deja course_payment_pending en la cola
--   - migration_accounts_without_password(). Las cuentas con un acceso vigente de origen migración que todavía no
--     tienen contraseña (encrypted_password vacío), con su correo. La lee solo el script de correo de migración
--     con la llave de servicio. Cuando el alumno crea su contraseña deja de aparecer, así el script es
--     reanudable aunque se pierda su archivo de avance
--
-- Reglas que se hacen cumplir aquí
--   - Un fallo de correo nunca rompe el pago ni el acceso. El disparador y la función atrapan cualquier error,
--     dejan un aviso en el registro de la base y siguen. El pago, la orden y el acceso se guardan igual
--   - Un correo no sale dos veces por la misma orden. La clave de la cola (dedupe_key) es course_purchase:orden
--     y course_payment_pending:orden. El webhook reintenta y grant_for_order es repetible, pero el disparador
--     solo corre al NACER el acceso y, aunque corriera otra vez, la clave lo frena
--   - Respeta el interruptor general. Sin email_delivery prendido, o con el tipo en pausa, no se encola nada
--     (email_delivery_on), así prender el envío el día 11 no manda de golpe los correos de pruebas viejas. La
--     consecuencia es que una compra hecha con el envío apagado no recibe correo, y es lo que se quiere
--   - La cola nunca guarda correos, referencias bancarias ni datos de la tarjeta. Solo título, monto, fechas,
--     método y el id de la orden. El título pasa sin arrobas, porque la tabla rechaza datos con arroba
--
-- Es idempotente. No lleva delete ni drop, y no redefine ninguna función de migraciones anteriores. Se corre
-- después de 20261216000001_course_store.sql

-- ===================================================================== Tipos
insert into public.email_kinds (kind, description) values
  ('course_purchase', 'Compra de un curso confirmada y acceso activado (M3)'),
  ('course_payment_pending', 'Ficha de OXXO o datos de SPEI pendientes de pago (M3)'),
  ('migration_welcome', 'Cuenta migrada, crear contraseña. Lo manda el script de migración, no la cola (M3)')
  on conflict (kind) do nothing;

-- ===================================================================== Título de la orden
-- El título de lo que compró el alumno, en una línea, sin arrobas y de a lo más 200 caracteres. Vacío si no
-- se encuentra. Ayuda interna
create or replace function public.course_email_title(p_order uuid) returns text
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(
    (select left(btrim(regexp_replace(replace(coalesce(ls.title, bk.title, sj.title, ''), '@', ' '), '\s+', ' ', 'g')), 200)
     from public.orders o
     join public.products p on p.id = o.product_id
     left join public.lessons ls on ls.id = p.lesson_id
     left join public.blocks bk on bk.id = p.block_id
     left join public.subjects sj on sj.id = p.subject_id
     where o.id = p_order),
    '')
$$;

-- ===================================================================== Compra confirmada
-- Corre después de insertar un acceso. Solo hace algo con los que vienen de una compra. Atrapa cualquier
-- error: el correo es de cortesía y nunca puede deshacer el pago ni el acceso que lo originó
create or replace function public.access_grant_purchase_email() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_order public.orders%rowtype;
  v_title text;
begin
  begin
    if new.source <> 'purchase' or new.order_id is null then
      return null;
    end if;
    if not public.email_delivery_on('course_purchase') then
      return null;
    end if;
    select * into v_order from public.orders where id = new.order_id;
    if not found then
      return null;
    end if;
    v_title := public.course_email_title(new.order_id);
    if v_title = '' then
      raise warning 'No se encoló el correo de la compra de la orden % porque no tiene título', new.order_id;
      return null;
    end if;
    if not public.enqueue_email(
      new.user_id, null, 'course_purchase', 'course_purchase:' || new.order_id::text,
      jsonb_build_object(
        'orderId', new.order_id, 'title', v_title, 'amountMxn', v_order.charged_mxn, 'accessEnd', new.ends_at)
    ) then
      raise warning 'No se encoló el correo de la compra de la orden % (ya existía o la cuenta no existe)', new.order_id;
    end if;
  exception when others then
    raise warning 'No se encoló el correo de la compra de la orden %', new.order_id;
  end;
  return null;
end;
$$;

drop trigger if exists access_grant_purchase_email on public.access_grants;
create trigger access_grant_purchase_email after insert on public.access_grants
  for each row when (new.source = 'purchase') execute function public.access_grant_purchase_email();

-- ===================================================================== Ficha o SPEI pendiente
-- La llama el webhook de Stripe cuando una sesión de pago termina sin pagar (checkout.session.completed sin
-- payment_status paid), que es cuando la ficha de OXXO o los datos de SPEI ya salieron. Devuelve true si
-- encoló el correo. False si no toca (la orden ya no está pendiente, paga con tarjeta, el envío está apagado,
-- ya estaba encolado o hubo un error atrapado). Lanza 22023 si la orden no existe, como las demás funciones
-- de B1. Solo la llave de servicio
create or replace function public.enqueue_course_pending_email(p_order uuid) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_order public.orders%rowtype;
  v_title text;
begin
  select * into v_order from public.orders where id = p_order;
  if not found then
    raise exception 'La orden no existe' using errcode = '22023';
  end if;
  begin
    if v_order.status <> 'pending' or v_order.method is null or v_order.method not in ('oxxo', 'spei') then
      return false;
    end if;
    if not public.email_delivery_on('course_payment_pending') then
      return false;
    end if;
    v_title := public.course_email_title(p_order);
    if v_title = '' then
      raise warning 'No se encoló el correo de pago pendiente de la orden % porque no tiene título', p_order;
      return false;
    end if;
    if public.enqueue_email(
      v_order.user_id, null, 'course_payment_pending', 'course_payment_pending:' || p_order::text,
      jsonb_build_object(
        'orderId', p_order, 'title', v_title, 'amountMxn', v_order.charged_mxn, 'method', v_order.method,
        'expiresAt', v_order.expires_at)
    ) then
      return true;
    end if;
    raise warning 'No se encoló el correo de pago pendiente de la orden % (ya existía o la cuenta no existe)', p_order;
    return false;
  exception when others then
    raise warning 'No se encoló el correo de pago pendiente de la orden %', p_order;
    return false;
  end;
end;
$$;

-- ===================================================================== Cuentas migradas sin contraseña
-- Para el script de correo de migración. Un alumno que ya creó su contraseña (o que entró de otra forma y la
-- puso) tiene encrypted_password lleno y no sale. Un acceso quitado o vencido tampoco cuenta. Es plpgsql para
-- que auth.users se revise al ejecutarla y no al crearla
create or replace function public.migration_accounts_without_password()
returns table (user_id uuid, email text)
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  return query
    select u.id, u.email::text
    from auth.users u
    where coalesce(u.email, '') <> ''
      and coalesce(u.encrypted_password, '') = ''
      and exists (
        select 1 from public.access_grants g
        where g.user_id = u.id and g.source = 'migration' and g.revoked_at is null and g.ends_at > now()
      )
    order by u.created_at, u.id;
end;
$$;

-- ===================================================================== Permisos
revoke all on function public.course_email_title(uuid) from public, anon, authenticated, service_role;
revoke all on function public.access_grant_purchase_email() from public, anon, authenticated, service_role;
revoke all on function public.enqueue_course_pending_email(uuid) from public, anon, authenticated, service_role;
grant execute on function public.enqueue_course_pending_email(uuid) to service_role;
revoke all on function public.migration_accounts_without_password() from public, anon, authenticated, service_role;
grant execute on function public.migration_accounts_without_password() to service_role;

-- Comprobación
select
  (select count(*) from public.email_kinds where kind in ('course_purchase', 'course_payment_pending', 'migration_welcome')) as tipos,
  has_function_privilege('service_role', 'public.enqueue_course_pending_email(uuid)', 'execute') as el_servidor_encola,
  has_function_privilege('authenticated', 'public.enqueue_course_pending_email(uuid)', 'execute')
    or has_function_privilege('anon', 'public.enqueue_course_pending_email(uuid)', 'execute') as la_api_encola;
