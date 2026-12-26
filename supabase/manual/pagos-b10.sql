-- Piezas de la migración 20261022000002_billing_plans.sql que se pegan a mano en el SQL Editor de
-- Supabase (B10 del plan del cambio, 1.11 y 8.12 del diseño).
--
-- Por qué existe
--   La herramienta con la que Claude aplica migraciones pide una confirmación humana para toda sentencia
--   con drop o delete, y en una sesión en la nube no hay dónde darla (D-113). La migración de B10 lleva
--   dos piezas así, marcadas como Sección con drop y Sección con delete. Aquí están las dos. La pieza 1 es
--   igual a la de la migración. La pieza 2 lleva la versión vigente de delete_my_account, la de
--   20270209000001_account_erase_guards.sql, porque la herramienta de despliegue pide que un archivo manual
--   traiga cada función igual a la última migración que la define. Así, correr este archivo otra vez no
--   regresa la versión de B10
--
-- Cómo usarlo
--   Aplica primero las tres migraciones de B10 (20261022000001 a 20261022000003). Si el conector no pudo
--   con estas dos piezas, pega este archivo completo en Supabase, SQL Editor, y ejecútalo una vez. Es
--   repetible, así que correrlo dos veces no daña nada. La consulta del final dice si quedó.
--
-- Qué pasa si no se corre
--   Sin la pieza 1 la base rechaza el plan Fundador anual y la prueba gratis (estado trialing), así que
--   un aviso de Stripe de una prueba fallaría y Stripe lo reintentaría. Sin la pieza 2 borrar la cuenta
--   sigue con el freno de antes, que no mira la prueba ni Mercado Pago, y deja el correo de la invitación.

-- ################ 1. Planes y estados que acepta subscriptions
alter table public.subscriptions drop constraint if exists subscriptions_plan_check;
alter table public.subscriptions add constraint subscriptions_plan_check
  check (plan in ('free', 'founder', 'founder_annual', 'monthly', 'annual'));
alter table public.subscriptions drop constraint if exists subscriptions_status_check;
alter table public.subscriptions add constraint subscriptions_status_check
  check (status in ('trialing', 'active', 'past_due', 'canceled'));

-- ################ 2. Borrar mi cuenta con el freno de B10
-- Pide cancelar antes una suscripción de Stripe o de Mercado Pago en prueba, activa o con cobro fallido
-- (8.20). Una cancelada al final del periodo sí se puede. El freno lo decide
-- billing_blocks_account_deletion, de la migración 20261022000002. También borra el correo de la
-- invitación de esa persona, como dice el aviso de privacidad (B16). Desde 20270209000001 además frena una
-- cuenta con compras pagadas (FR004), con un plan de cursos sin cancelar (también FR002) o con un pago en
-- curso (FR003). Esas revisiones solo corren si la tabla existe, así que en una base de B10 sin orders,
-- course_checkouts ni course_subscriptions se comporta como antes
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

-- Comprobación. Las cuatro columnas deben salir en true
select
  (select pg_get_constraintdef(oid) like '%founder_annual%'
     from pg_constraint where conname = 'subscriptions_plan_check') as plan_fundador_anual,
  (select pg_get_constraintdef(oid) like '%trialing%'
     from pg_constraint where conname = 'subscriptions_status_check') as estado_prueba,
  position('billing_blocks_account_deletion' in pg_get_functiondef('public.delete_my_account()'::regprocedure)) > 0
    as borrar_cuenta_b10,
  position('signup_invitations' in pg_get_functiondef('public.delete_my_account()'::regprocedure)) > 0
    as borra_la_invitacion;
