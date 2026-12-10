-- B3 de pregrado. Suscripciones Plus, Pro y Premium (docs/PLAN_PREGRADO.md, 4.2 y B3, docs/SUSCRIPCIONES.md).
--
-- Qué agrega
--   - Los tres productos de plan (plus, pro y premium) en products, escondidos y sin precio. Los precios
--     mensual y anual los agrega el admin como renglones de product_prices con el Price de Stripe. Premium solo
--     queda preparado, sin pantalla propia
--   - plan_scopes. Qué alcance da cada plan. Vive en datos, no en el código del aviso de Stripe. Plus abre las
--     herramientas, Pro y Premium abren todos los cursos y también las herramientas
--   - course_subscriptions. El estado de una suscripción de pregrado. Cuenta, producto, id de la suscripción de
--     Stripe, estado, periodo vigente y si se cancela al final del periodo. Solo la escriben las funciones de
--     abajo. El alumno ve la suya con my_course_subscription
--   - course_subscription_invoices. Cada factura pagada, que solo se agrega. Es lo que hace idempotente un aviso
--     de pago repetido o tardío, y lo que ve una persona si hay que revisar un cobro
--   - course_subscription_incidents. Lo que una persona debe revisar (pago sin acceso, reembolso, contracargo),
--     que solo se agrega y deja un aviso en admin_alerts
--   - plan_scopes y course_subscriptions no llevan permisos para la API. Todo pasa por funciones definer
--
-- Cómo da y quita acceso. Un acceso (access_grants) solo se agrega y solo se quita una vez, así que renovar no
-- alarga un renglón, agrega el del periodo nuevo con la misma referencia (subscription_ref) y su propio fin.
-- Un aviso repetido no duplica nada porque (referencia, alcance, fin) es único. El fin de cada acceso es el fin
-- del periodo pagado más una holgura corta (platform_settings, clave course_plans, campo graceHours, 12 por
-- omisión y a lo más 72), porque Stripe cobra la renovación pasado el inicio del periodo y sin holgura habría
-- un hueco de algunas horas cada mes. Cuando Stripe avisa que la suscripción terminó se quitan los accesos
-- que sigan vivos con el motivo subscription_ended, así la holgura nunca alarga una cancelación
--
-- Orden de los avisos. Stripe no garantiza el orden. Una suscripción terminada no revive, ningún aviso
-- posterior la toca. Los avisos de estado (customer.subscription.updated) se ignoran si son más viejos que el
-- último aplicado. El pago de una factura da acceso por su propio periodo, llegue cuando llegue
--
-- Quién puede llamar qué. Las funciones de suscripción son de la llave de servicio (las llaman create-plan-
-- checkout y payment-webhook-stripe) y my_course_subscription es del alumno con sesión y dispositivo activo.
-- Las ayudas internas no las ejecuta nadie por la API
--
-- Comisiones. Una suscripción no genera comisión ni créditos. El plan no dice cómo se paga a un promotor un cobro
-- recurrente, y esa decisión queda como pregunta (docs/SUSCRIPCIONES.md)
--
-- No redefine ninguna función de migraciones anteriores. Es idempotente. Se corre después de
-- 20261225000001_trigger_function_grants.sql

-- ===================================================================== Ajustes
insert into public.platform_settings (key, value)
  values ('course_plans', '{"graceHours": 12}'::jsonb)
  on conflict (key) do nothing;

-- ===================================================================== Los tres planes
-- Nacen escondidos y sin precio. Sin precio vigente y sin la bandera coursePlans en el servidor no se pueden
-- contratar, aunque alguien los muestre
insert into public.products (kind, plan, visible) values
  ('plan', 'plus', false),
  ('plan', 'pro', false),
  ('plan', 'premium', false)
  on conflict (plan) where plan is not null do nothing;

-- ===================================================================== Qué da cada plan
create table if not exists public.plan_scopes (
  plan text not null check (plan in ('plus', 'pro', 'premium')),
  scope text not null check (scope in ('tools', 'all_courses')),
  primary key (plan, scope)
);
insert into public.plan_scopes (plan, scope) values
  ('plus', 'tools'),
  ('pro', 'all_courses'),
  ('pro', 'tools'),
  ('premium', 'all_courses'),
  ('premium', 'tools')
  on conflict (plan, scope) do nothing;
alter table public.plan_scopes enable row level security;
revoke all on public.plan_scopes from public, anon, authenticated, service_role;

-- ===================================================================== Suscripciones
create table if not exists public.course_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  product_id uuid not null references public.products (id),
  plan text not null check (plan in ('plus', 'pro', 'premium')),
  stripe_subscription_id text not null unique check (stripe_subscription_id ~ '^sub_[A-Za-z0-9_]{1,250}$'),
  stripe_customer_id text check (char_length(stripe_customer_id) between 1 and 255),
  -- incomplete es la que Stripe abrió y todavía no se paga. past_due es un cobro de renovación que falló. ended
  -- es final
  status text not null default 'incomplete' check (status in ('incomplete', 'active', 'past_due', 'ended')),
  current_period_start timestamptz,
  current_period_end timestamptz,
  cancel_at_period_end boolean not null default false,
  ended_at timestamptz,
  -- La hora del último aviso de estado aplicado, para ignorar uno más viejo que llegue tarde
  last_event_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint course_subscriptions_ended_has_date check (status <> 'ended' or ended_at is not null)
);
create index if not exists course_subscriptions_user on public.course_subscriptions (user_id, created_at desc);
alter table public.course_subscriptions enable row level security;
revoke all on public.course_subscriptions from public, anon, authenticated, service_role;

-- Una suscripción solo da un acceso por alcance y por periodo, aunque el aviso llegue dos veces
create unique index if not exists access_grants_one_per_subscription_period
  on public.access_grants (subscription_ref, scope, ends_at) where source = 'subscription';

-- ===================================================================== Facturas pagadas
-- Solo se agrega. Sin llave foránea a propósito, como order_incidents, para que borrar una cuenta no choque con
-- el freno de borrado. No lleva datos personales, solo ids de Stripe, montos y fechas
create table if not exists public.course_subscription_invoices (
  invoice_id text primary key check (invoice_id ~ '^in_[A-Za-z0-9_]{1,250}$'),
  stripe_subscription_id text not null check (stripe_subscription_id ~ '^sub_[A-Za-z0-9_]{1,250}$'),
  amount_cents bigint not null check (amount_cents >= 0),
  currency text not null check (currency ~ '^[a-z]{3}$'),
  period_start timestamptz,
  period_end timestamptz not null,
  paid_at timestamptz not null default now(),
  -- El Price de Stripe de la línea y hasta cuándo quedó el acceso que dio. grant_ends_at es null si no dio acceso
  price_id text,
  grant_ends_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists course_subscription_invoices_sub
  on public.course_subscription_invoices (stripe_subscription_id, period_end desc);

create or replace function public.course_subscription_invoices_append_only() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  raise exception 'Las facturas de suscripción solo se agregan' using errcode = '42501';
end;
$$;
drop trigger if exists course_subscription_invoices_append_only on public.course_subscription_invoices;
create trigger course_subscription_invoices_append_only before update or delete on public.course_subscription_invoices
  for each row execute function public.course_subscription_invoices_append_only();
drop trigger if exists course_subscription_invoices_no_truncate on public.course_subscription_invoices;
create trigger course_subscription_invoices_no_truncate before truncate on public.course_subscription_invoices
  for each statement execute function public.course_subscription_invoices_append_only();
alter table public.course_subscription_invoices enable row level security;
revoke all on public.course_subscription_invoices from public, anon, authenticated, service_role;

-- Lo que una persona debe revisar de una factura de suscripción (pago sin acceso, reembolso, contracargo). Solo se
-- agrega, una vez por factura y tipo. Sin llave foránea, igual que las facturas
create table if not exists public.course_subscription_incidents (
  id bigint generated always as identity primary key,
  invoice_id text not null check (invoice_id ~ '^in_[A-Za-z0-9_]{1,250}$'),
  stripe_subscription_id text not null check (stripe_subscription_id ~ '^sub_[A-Za-z0-9_]{1,250}$'),
  kind text not null check (kind in (
    'paid_after_end', 'bad_price', 'second_subscription', 'refund', 'chargeback', 'dispute_opened')),
  detail jsonb not null default '{}' check (jsonb_typeof(detail) = 'object'),
  created_at timestamptz not null default now(),
  unique (invoice_id, kind)
);
drop trigger if exists course_subscription_incidents_append_only on public.course_subscription_incidents;
create trigger course_subscription_incidents_append_only before update or delete on public.course_subscription_incidents
  for each row execute function public.course_subscription_invoices_append_only();
drop trigger if exists course_subscription_incidents_no_truncate on public.course_subscription_incidents;
create trigger course_subscription_incidents_no_truncate before truncate on public.course_subscription_incidents
  for each statement execute function public.course_subscription_invoices_append_only();
alter table public.course_subscription_incidents enable row level security;
revoke all on public.course_subscription_incidents from public, anon, authenticated, service_role;

-- ===================================================================== Ayudas internas
-- La holgura después del fin del periodo pagado
create or replace function public.course_plan_grace() returns interval
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_hours integer;
begin
  begin
    select least(greatest((value ->> 'graceHours')::integer, 0), 72) into v_hours
      from public.platform_settings where key = 'course_plans';
  exception when others then
    v_hours := null;
  end;
  return make_interval(hours => coalesce(v_hours, 12));
end;
$$;

-- Si la bandera coursePlans está prendida en el servidor (platform_settings, clave feature_flags). Apagada o
-- ausente, nadie puede abrir un cobro de plan
create or replace function public.course_plans_enabled() returns boolean
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_on boolean;
begin
  begin
    select (value ->> 'coursePlans')::boolean into v_on
      from public.platform_settings where key = 'feature_flags';
  exception when others then
    v_on := false;
  end;
  return coalesce(v_on, false);
end;
$$;

-- El id de la suscripción de esa referencia. Si no existe y se dan cuenta y plan válidos, la crea en incomplete.
-- null si no existe y no hay con qué crearla
create or replace function public.course_subscription_ensure(
  p_ref text, p_user uuid, p_plan text, p_customer text
) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_id uuid;
  v_product uuid;
begin
  select s.id into v_id from public.course_subscriptions s where s.stripe_subscription_id = p_ref;
  if v_id is not null then
    return v_id;
  end if;
  if p_user is null or p_plan is null or p_plan not in ('plus', 'pro', 'premium')
     or not exists (select 1 from auth.users where id = p_user) then
    return null;
  end if;
  select p.id into v_product from public.products p where p.kind = 'plan' and p.plan = p_plan;
  if v_product is null then
    return null;
  end if;
  insert into public.course_subscriptions (user_id, product_id, plan, stripe_subscription_id, stripe_customer_id)
    values (p_user, v_product, p_plan, p_ref, p_customer)
    on conflict (stripe_subscription_id) do nothing;
  select s.id into v_id from public.course_subscriptions s where s.stripe_subscription_id = p_ref;
  return v_id;
end;
$$;

-- Si el alumno ya tiene otra suscripción (distinta de p_exclude_ref) que no terminó y que tiene un pago con acceso
-- vigente, sea por una factura con grant_ends_at en el futuro o por un acceso vivo. Una suscripción que Stripe
-- marcó activa sin que se haya pagado no cuenta, así quien paga primero gana y la otra se rechaza
create or replace function public.course_subscription_has_live_access(p_user uuid, p_exclude_ref text)
returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1 from public.course_subscriptions o
    where o.user_id = p_user and o.status <> 'ended'
      and (p_exclude_ref is null or o.stripe_subscription_id <> p_exclude_ref)
      and (
        exists (select 1 from public.course_subscription_invoices i
                where i.stripe_subscription_id = o.stripe_subscription_id and i.grant_ends_at > now()
                  and not exists (select 1 from public.course_subscription_incidents n
                                  where n.invoice_id = i.invoice_id and n.kind in ('refund', 'chargeback')))
        or exists (select 1 from public.access_grants g
                   where g.source = 'subscription' and g.subscription_ref = o.stripe_subscription_id
                     and g.revoked_at is null and g.ends_at > now())
      )
  )
$$;

-- ===================================================================== Abrir el cobro de un plan
-- Valida y devuelve lo que necesita create-plan-checkout. Nunca recibe un monto. Devuelve jsonb. Con ok falso
-- trae solo reason
--   unavailable        la bandera coursePlans está apagada en el servidor, el producto no existe, no es un plan
--                      o no está visible
--   no_price           no hay precio vigente del tipo pedido (month o year) con su Price de Stripe
--   already_subscribed el alumno ya tiene una suscripción activa o con un cobro pendiente por pagar
-- Con ok verdadero trae product_id, plan, billing, stripe_price_id y amount_cents (en centavos, exacto) para que
-- la función compruebe contra Stripe que el Price cobra lo mismo que dice la base
create or replace function public.open_plan_checkout(p_user uuid, p_product uuid, p_billing text)
returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_product public.products%rowtype;
  v_price text;
  v_amount numeric(10, 2);
begin
  if p_user is null or p_product is null or p_billing is null or p_billing not in ('month', 'year') then
    raise exception 'Faltan datos de la suscripción' using errcode = '22023';
  end if;
  if not exists (select 1 from auth.users where id = p_user) then
    raise exception 'La cuenta no existe' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('course-plan:' || p_user::text, 0));

  if not public.course_plans_enabled() then
    return jsonb_build_object('ok', false, 'reason', 'unavailable');
  end if;
  select * into v_product from public.products where id = p_product;
  if not found or v_product.kind <> 'plan' or not v_product.visible then
    return jsonb_build_object('ok', false, 'reason', 'unavailable');
  end if;
  select c.stripe_price_id, c.amount_mxn into v_price, v_amount
    from public.current_product_prices c where c.product_id = p_product and c.billing = p_billing;
  if v_price is null or v_amount is null then
    return jsonb_build_object('ok', false, 'reason', 'no_price');
  end if;
  -- Una suscripción sin pago, aunque Stripe ya la marque activa, no estorba, porque quien paga primero gana. Una
  -- que ya dio acceso y sigue vigente, aunque esté marcada para cancelarse, se administra desde el portal
  if public.course_subscription_has_live_access(p_user, null) then
    return jsonb_build_object('ok', false, 'reason', 'already_subscribed');
  end if;
  return jsonb_build_object(
    'ok', true, 'product_id', v_product.id, 'plan', v_product.plan, 'billing', p_billing,
    'stripe_price_id', v_price, 'amount_cents', (v_amount * 100)::bigint);
end;
$$;

-- ===================================================================== Avisos de Stripe
-- Todas registran su aviso en payment_webhook_events (p_event_id) y uno repetido contesta duplicate sin tocar
-- nada. Devuelven jsonb con status. Todas lanzan 22023 si los datos no tienen forma

-- El alta. checkout.session.completed de una sesión de plan. Crea la suscripción en incomplete si no existía.
-- No da acceso, el acceso lo da el pago de la factura. Nunca cambia una que ya existe
create or replace function public.course_subscription_open(
  p_ref text, p_user uuid, p_plan text, p_customer text default null, p_event_id text default null,
  p_payload jsonb default null
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_known boolean;
  v_id uuid;
  v_result jsonb;
begin
  if p_ref is null or p_ref !~ '^sub_[A-Za-z0-9_]{1,250}$' or p_user is null or p_plan is null then
    raise exception 'Faltan datos de la suscripción' using errcode = '22023';
  end if;
  if p_event_id is not null and not public.billing_register_event('stripe', p_event_id, p_payload) then
    return jsonb_build_object('status', 'duplicate');
  end if;
  select exists (select 1 from public.course_subscriptions s where s.stripe_subscription_id = p_ref) into v_known;
  v_id := public.course_subscription_ensure(p_ref, p_user, p_plan, p_customer);
  if v_id is null then
    v_result := jsonb_build_object('status', 'unknown');
  elsif v_known then
    v_result := jsonb_build_object('status', 'exists');
  else
    v_result := jsonb_build_object('status', 'opened');
  end if;
  if p_event_id is not null then
    perform public.billing_event_done('stripe', p_event_id, v_result ->> 'status');
  end if;
  return v_result;
end;
$$;

-- El pago de una factura (invoice.paid), que es la alta y cada renovación. Da el acceso de ese periodo a cada
-- alcance del plan, sin repetirlo. p_user y p_plan solo hacen falta si la suscripción todavía no existe (el
-- aviso llegó antes que el alta). p_price es el Price de Stripe de la línea de la factura y debe ser uno del
-- historial de product_prices del producto de la suscripción. p_event_at es la hora del aviso. Todo lo que no da
-- acceso deja la factura anotada y un aviso al administrador, porque hay dinero cobrado sin acceso
--   granted             se dio el acceso de ese periodo (grants dice cuántos renglones nuevos)
--   stale               el periodo ya pasó, incluida la holgura, y no se da acceso
--   ended               la suscripción ya terminó. La factura queda anotada y con aviso
--   bad_price           el Price de la factura no es de este plan. No se da acceso
--   second_subscription el alumno ya tiene otra suscripción vigente. No se da acceso y se encola cancelar esta
--   duplicate           el aviso o la factura ya se habían aplicado
--   unknown             no se conoce la suscripción y no hay con qué crearla
create or replace function public.course_subscription_paid(
  p_ref text, p_invoice text, p_amount_cents bigint, p_currency text, p_period_start timestamptz,
  p_period_end timestamptz, p_paid_at timestamptz default null, p_user uuid default null,
  p_plan text default null, p_customer text default null, p_event_id text default null,
  p_payload jsonb default null, p_price text default null, p_event_at timestamptz default null
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_id uuid;
  v_sub public.course_subscriptions%rowtype;
  v_rows integer;
  v_start timestamptz;
  v_end timestamptz;
  v_scope text;
  v_granted integer := 0;
  v_newest boolean;
  v_price_ok boolean;
  v_other boolean;
  v_decision text;
  v_result jsonb;
begin
  if p_ref is null or p_ref !~ '^sub_[A-Za-z0-9_]{1,250}$'
     or p_invoice is null or p_invoice !~ '^in_[A-Za-z0-9_]{1,250}$'
     or p_period_end is null or p_amount_cents is null or p_amount_cents < 0 then
    raise exception 'Faltan datos del cobro de la suscripción' using errcode = '22023';
  end if;
  if p_period_end > now() + interval '800 days' then
    raise exception 'El periodo de la suscripción es demasiado largo' using errcode = '22023';
  end if;
  if p_event_id is not null and not public.billing_register_event('stripe', p_event_id, p_payload) then
    return jsonb_build_object('status', 'duplicate');
  end if;
  v_id := public.course_subscription_ensure(p_ref, p_user, p_plan, p_customer);
  if v_id is null then
    v_result := jsonb_build_object('status', 'unknown');
  else
    -- El mismo candado que open_plan_checkout, para que dos suscripciones del mismo alumno no se crucen
    perform pg_advisory_xact_lock(hashtextextended(
      'course-plan:' || (select s.user_id::text from public.course_subscriptions s where s.id = v_id), 0));
    select * into v_sub from public.course_subscriptions where id = v_id for update;
    v_end := p_period_end + public.course_plan_grace();
    v_start := least(coalesce(p_period_start, p_paid_at, now()), now());
    v_price_ok := p_price is not null and exists (
      select 1 from public.product_prices pp where pp.product_id = v_sub.product_id and pp.stripe_price_id = p_price);
    v_other := public.course_subscription_has_live_access(v_sub.user_id, p_ref);
    v_decision := case
      when v_sub.status = 'ended' then 'ended'
      when not v_price_ok then 'bad_price'
      when v_other then 'second_subscription'
      when v_end <= now() then 'stale'
      else 'granted' end;
    insert into public.course_subscription_invoices (
      invoice_id, stripe_subscription_id, amount_cents, currency, period_start, period_end, paid_at, price_id,
      grant_ends_at
    ) values (
      p_invoice, p_ref, p_amount_cents, lower(coalesce(nullif(btrim(p_currency), ''), 'mxn')), p_period_start,
      p_period_end, coalesce(p_paid_at, now()), p_price, case when v_decision = 'granted' then v_end end
    ) on conflict (invoice_id) do nothing;
    get diagnostics v_rows = row_count;
    if v_rows = 0 then
      v_decision := 'duplicate';
    elsif v_decision = 'granted' then
      for v_scope in select s.scope from public.plan_scopes s where s.plan = v_sub.plan order by s.scope loop
        if not exists (
          select 1 from public.access_grants g
          where g.source = 'subscription' and g.subscription_ref = p_ref and g.scope = v_scope
            and g.ends_at = v_end
        ) then
          perform public.grant_access(v_sub.user_id, v_scope, null, v_start, v_end, 'subscription', null, p_ref, null, null);
          v_granted := v_granted + 1;
        end if;
      end loop;
      -- Una factura de un periodo anterior que llega tarde no regresa el estado ni el periodo
      v_newest := v_sub.current_period_end is null or p_period_end >= v_sub.current_period_end;
      update public.course_subscriptions
        set status = case when v_newest then 'active' else status end,
            current_period_start = case when v_newest then coalesce(p_period_start, current_period_start) else current_period_start end,
            current_period_end = case when v_newest then p_period_end else current_period_end end,
            last_event_at = case when v_newest and p_event_at is not null
              then greatest(coalesce(last_event_at, p_event_at), p_event_at) else last_event_at end,
            stripe_customer_id = coalesce(stripe_customer_id, p_customer),
            updated_at = now()
        where id = v_sub.id;
    elsif v_decision in ('ended', 'bad_price', 'second_subscription') then
      perform public.course_subscription_incident(p_invoice, p_ref, case v_decision
          when 'ended' then 'paid_after_end' else v_decision end,
        jsonb_build_object('amount_cents', p_amount_cents, 'price', p_price));
      if v_decision = 'second_subscription' then
        perform public.billing_queue_cancel(v_sub.user_id, 'stripe', p_ref, 'second_subscription');
      end if;
    end if;
    v_result := case when v_decision = 'granted'
      then jsonb_build_object('status', 'granted', 'grants', v_granted)
      else jsonb_build_object('status', v_decision) end;
  end if;
  if p_event_id is not null then
    perform public.billing_event_done('stripe', p_event_id, v_result ->> 'status');
  end if;
  return v_result;
end;
$$;

-- El estado de la suscripción (customer.subscription.created, updated y deleted). p_status es incomplete, active,
-- past_due o ended. Con ended quita los accesos de la suscripción que sigan vivos con el motivo subscription_ended,
-- sin importar la hora del aviso, porque una suscripción terminada no revive. Si no se conocía, se crea ya
-- terminada. Con otro estado se ignora un aviso más viejo que el último aplicado y no se vuelve a incomplete
-- después de un pago. No da acceso, el acceso lo da el pago de la factura
--   updated     se aplicó el estado
--   ended       terminó (revoked dice cuántos accesos quitó). Repetirlo no quita nada más
--   stale       un aviso más viejo que el último aplicado, o un regreso a incompleta después de un pago
--   unknown     no se conoce la suscripción y no hay con qué crearla (sin alumno ni plan)
--   duplicate   el aviso ya se había aplicado
create or replace function public.course_subscription_sync(
  p_ref text, p_status text, p_period_start timestamptz, p_period_end timestamptz,
  p_cancel_at_period_end boolean, p_event_at timestamptz, p_user uuid default null,
  p_plan text default null, p_customer text default null, p_event_id text default null,
  p_payload jsonb default null
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_id uuid;
  v_sub public.course_subscriptions%rowtype;
  v_revoked integer;
  v_result jsonb;
begin
  if p_ref is null or p_ref !~ '^sub_[A-Za-z0-9_]{1,250}$'
     or p_status is null or p_status not in ('incomplete', 'active', 'past_due', 'ended') then
    raise exception 'Faltan datos del estado de la suscripción' using errcode = '22023';
  end if;
  if p_event_id is not null and not public.billing_register_event('stripe', p_event_id, p_payload) then
    return jsonb_build_object('status', 'duplicate');
  end if;
  -- Un aviso de que terminó sin conocer la suscripción la crea y la termina de una vez, como lápida, para que
  -- un pago o un alta que lleguen después no la revivan
  v_id := public.course_subscription_ensure(p_ref, p_user, p_plan, p_customer);
  if v_id is null then
    v_result := jsonb_build_object('status', 'unknown');
  else
    select * into v_sub from public.course_subscriptions where id = v_id for update;
    if p_status = 'ended' then
      update public.course_subscriptions
        set status = 'ended', ended_at = coalesce(ended_at, now()), cancel_at_period_end = false,
            stripe_customer_id = coalesce(stripe_customer_id, p_customer), updated_at = now()
        where id = v_sub.id and status <> 'ended';
      update public.access_grants
        set revoked_at = now(), revoked_by = null, revoke_reason = 'subscription_ended'
        where source = 'subscription' and subscription_ref = p_ref and revoked_at is null and ends_at > now();
      get diagnostics v_revoked = row_count;
      v_result := jsonb_build_object('status', 'ended', 'revoked', v_revoked);
    elsif v_sub.status = 'ended' then
      v_result := jsonb_build_object('status', 'ended');
    elsif p_status = 'incomplete' and exists (
      select 1 from public.course_subscription_invoices i where i.stripe_subscription_id = p_ref) then
      -- Una suscripción que ya tuvo un pago no vuelve a incompleta por un aviso viejo
      v_result := jsonb_build_object('status', 'stale');
    elsif v_sub.last_event_at is not null and p_event_at is not null and p_event_at < v_sub.last_event_at then
      v_result := jsonb_build_object('status', 'stale');
    else
      update public.course_subscriptions
        set status = p_status,
            current_period_start = coalesce(p_period_start, current_period_start),
            current_period_end = coalesce(p_period_end, current_period_end),
            cancel_at_period_end = coalesce(p_cancel_at_period_end, cancel_at_period_end),
            stripe_customer_id = coalesce(stripe_customer_id, p_customer),
            last_event_at = coalesce(p_event_at, last_event_at),
            updated_at = now()
        where id = v_sub.id;
      v_result := jsonb_build_object('status', 'updated');
    end if;
  end if;
  if p_event_id is not null then
    perform public.billing_event_done('stripe', p_event_id, v_result ->> 'status');
  end if;
  return v_result;
end;
$$;

-- Un cobro de renovación que falló (invoice.payment_failed). Marca past_due una suscripción activa. No quita el
-- acceso, que ya estaba pagado hasta el fin de su periodo. Si Stripe se rinde y la cancela, llega ended por
-- customer.subscription.deleted
--   past_due, ignored (no estaba activa), stale, ended, unknown, duplicate
create or replace function public.course_subscription_payment_failed(
  p_ref text, p_event_at timestamptz, p_event_id text default null, p_payload jsonb default null
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_sub public.course_subscriptions%rowtype;
  v_result jsonb;
begin
  if p_ref is null or p_ref !~ '^sub_[A-Za-z0-9_]{1,250}$' then
    raise exception 'Falta la suscripción' using errcode = '22023';
  end if;
  if p_event_id is not null and not public.billing_register_event('stripe', p_event_id, p_payload) then
    return jsonb_build_object('status', 'duplicate');
  end if;
  select * into v_sub from public.course_subscriptions where stripe_subscription_id = p_ref for update;
  if not found then
    v_result := jsonb_build_object('status', 'unknown');
  elsif v_sub.status = 'ended' then
    v_result := jsonb_build_object('status', 'ended');
  elsif v_sub.last_event_at is not null and p_event_at is not null and p_event_at < v_sub.last_event_at then
    v_result := jsonb_build_object('status', 'stale');
  elsif p_event_at is not null and exists (
    select 1 from public.course_subscription_invoices i
    where i.stripe_subscription_id = p_ref and i.paid_at >= p_event_at) then
    -- Ya hay una factura pagada igual o posterior a este cobro fallido
    v_result := jsonb_build_object('status', 'stale');
  elsif v_sub.status <> 'active' then
    v_result := jsonb_build_object('status', 'ignored');
  else
    update public.course_subscriptions
      set status = 'past_due', last_event_at = coalesce(p_event_at, last_event_at), updated_at = now()
      where id = v_sub.id;
    v_result := jsonb_build_object('status', 'past_due');
  end if;
  if p_event_id is not null then
    perform public.billing_event_done('stripe', p_event_id, v_result ->> 'status');
  end if;
  return v_result;
end;
$$;

-- Anota algo que una persona debe revisar de una factura de suscripción, una sola vez por factura y tipo, y deja
-- un aviso al administrador (admin_alerts). Solo se agrega. Devuelve si lo anotó ahora
create or replace function public.course_subscription_incident(
  p_invoice text, p_ref text, p_kind text, p_detail jsonb default '{}'::jsonb
) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_rows integer;
  v_user uuid;
begin
  insert into public.course_subscription_incidents (invoice_id, stripe_subscription_id, kind, detail)
    values (p_invoice, p_ref, p_kind, coalesce(p_detail, '{}'::jsonb))
    on conflict (invoice_id, kind) do nothing;
  get diagnostics v_rows = row_count;
  if v_rows = 0 then
    return false;
  end if;
  select s.user_id into v_user from public.course_subscriptions s where s.stripe_subscription_id = p_ref;
  perform public.raise_admin_alert(
    'subscription_' || p_kind, v_user,
    jsonb_build_object('invoice', p_invoice, 'subscription', p_ref) || coalesce(p_detail, '{}'::jsonb), 0);
  return true;
end;
$$;

-- Un reembolso total o un contracargo perdido de una factura de plan, o un contracargo abierto. p_kind es
-- refund, chargeback o dispute_opened. Se ubica la factura por su id (la función de Stripe la halla por el
-- PaymentIntent). Si la factura no es de un plan responde not_found y no toca nada, ni siquiera el registro del
-- aviso, para que el aviso siga su camino. Con refund y chargeback quita el acceso de ese periodo con el motivo
-- refund o chargeback, encola cancelar la suscripción para que no se renueve sin que
-- alguien lo vea y deja un aviso al administrador. La cancelación es inmediata, por eso solo se encola si la
-- factura es del periodo vigente. Una factura vieja ya vencida solo se anota y avisa. dispute_opened solo deja el aviso
--   reversed   se quitó el acceso del periodo (revoked dice cuántos renglones)
--   noted      solo se anotó
--   not_found  no es una factura de plan
--   duplicate  el aviso ya se había aplicado
create or replace function public.course_subscription_reverse_invoice(
  p_invoice text, p_kind text, p_event_id text default null, p_payload jsonb default null,
  p_detail jsonb default '{}'::jsonb
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_inv public.course_subscription_invoices%rowtype;
  v_user uuid;
  v_revoked integer := 0;
  v_result jsonb;
begin
  if p_invoice is null or p_kind is null or p_kind not in ('refund', 'chargeback', 'dispute_opened') then
    raise exception 'Faltan datos de la reversa de la suscripción' using errcode = '22023';
  end if;
  select * into v_inv from public.course_subscription_invoices where invoice_id = p_invoice;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;
  if p_event_id is not null and not public.billing_register_event('stripe', p_event_id, p_payload) then
    return jsonb_build_object('status', 'duplicate');
  end if;
  select s.user_id into v_user from public.course_subscriptions s
    where s.stripe_subscription_id = v_inv.stripe_subscription_id;
  if p_kind = 'dispute_opened' then
    perform public.course_subscription_incident(p_invoice, v_inv.stripe_subscription_id, p_kind, p_detail);
    v_result := jsonb_build_object('status', 'noted');
  else
    if v_inv.grant_ends_at is not null then
      update public.access_grants
        set revoked_at = now(), revoked_by = null,
            revoke_reason = p_kind
        where source = 'subscription' and subscription_ref = v_inv.stripe_subscription_id
          and ends_at = v_inv.grant_ends_at and revoked_at is null;
      get diagnostics v_revoked = row_count;
    end if;
    perform public.course_subscription_incident(p_invoice, v_inv.stripe_subscription_id, p_kind, p_detail);
    -- La cancelación es inmediata. Solo se encola si la factura es del periodo vigente. Reembolsar una vieja ya
    -- vencida solo se anota y avisa, para no terminar un periodo actual que sí está pagado
    if v_inv.grant_ends_at is not null and v_inv.grant_ends_at > now() then
      perform public.billing_queue_cancel(v_user, 'stripe', v_inv.stripe_subscription_id, 'refund');
    end if;
    v_result := jsonb_build_object('status', 'reversed', 'revoked', v_revoked);
  end if;
  if p_event_id is not null then
    perform public.billing_event_done('stripe', p_event_id, v_result ->> 'status');
  end if;
  return v_result;
end;
$$;

-- Si una suscripción de esa referencia ya se conoce. Los avisos de factura de algunas versiones de Stripe no
-- traen la metadata de la suscripción, y así se sabe si son de un plan o del ENARM
create or replace function public.course_subscription_exists(p_ref text) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.course_subscriptions s where s.stripe_subscription_id = p_ref)
$$;

-- La suscripción más reciente de un alumno que ya pasó de incomplete, para abrir su portal. El cliente de
-- Stripe, su estado y su plan. null si no tiene
create or replace function public.course_subscription_of_user(p_user uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('customer_id', s.stripe_customer_id, 'status', s.status, 'plan', s.plan)
  from public.course_subscriptions s
  where s.user_id = p_user and s.status <> 'incomplete'
  order by (s.status <> 'ended') desc, s.created_at desc
  limit 1
$$;

-- ===================================================================== Lectura del alumno
-- Su suscripción más reciente, o ninguna. Con sesión y desde el dispositivo activo. access_until es el fin más
-- lejano de sus accesos de suscripción vigentes (con la holgura), null si no tiene ninguno. Sin ids de Stripe
create or replace function public.my_course_subscription()
returns table (
  plan text, status text, current_period_end timestamptz, cancel_at_period_end boolean,
  access_until timestamptz, ended_at timestamptz
)
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then
    raise exception 'Hace falta iniciar sesión' using errcode = '28000';
  end if;
  if not public.is_active_device() then
    raise exception 'Este dispositivo no es el activo de la cuenta' using errcode = '42501';
  end if;
  return query
    select s.plan, s.status, s.current_period_end, s.cancel_at_period_end,
      (select max(g.ends_at) from public.access_grants g
        where g.source = 'subscription' and g.subscription_ref = s.stripe_subscription_id
          and g.user_id = v_user and g.revoked_at is null and g.starts_at <= now() and g.ends_at > now()),
      s.ended_at
    from public.course_subscriptions s
    where s.user_id = v_user and s.status <> 'incomplete'
    order by (s.status <> 'ended') desc, s.created_at desc
    limit 1;
end;
$$;

-- ===================================================================== Permisos de las funciones
-- Del servidor. Las ayudas las llaman las otras funciones como dueño, y nadie más
revoke all on function public.course_plan_grace() from public, anon, authenticated, service_role;
revoke all on function public.course_plans_enabled() from public, anon, authenticated, service_role;
revoke all on function public.course_subscription_ensure(text, uuid, text, text)
  from public, anon, authenticated, service_role;
revoke all on function public.course_subscription_invoices_append_only()
  from public, anon, authenticated, service_role;
revoke all on function public.open_plan_checkout(uuid, uuid, text) from public, anon, authenticated, service_role;
grant execute on function public.open_plan_checkout(uuid, uuid, text) to service_role;
revoke all on function public.course_subscription_open(text, uuid, text, text, text, jsonb)
  from public, anon, authenticated, service_role;
grant execute on function public.course_subscription_open(text, uuid, text, text, text, jsonb) to service_role;
revoke all on function public.course_subscription_paid(
  text, text, bigint, text, timestamptz, timestamptz, timestamptz, uuid, text, text, text, jsonb, text, timestamptz
) from public, anon, authenticated, service_role;
grant execute on function public.course_subscription_paid(
  text, text, bigint, text, timestamptz, timestamptz, timestamptz, uuid, text, text, text, jsonb, text, timestamptz
) to service_role;
revoke all on function public.course_subscription_has_live_access(uuid, text)
  from public, anon, authenticated, service_role;
revoke all on function public.course_subscription_incident(text, text, text, jsonb)
  from public, anon, authenticated, service_role;
revoke all on function public.course_subscription_reverse_invoice(text, text, text, jsonb, jsonb)
  from public, anon, authenticated, service_role;
grant execute on function public.course_subscription_reverse_invoice(text, text, text, jsonb, jsonb) to service_role;
revoke all on function public.course_subscription_sync(
  text, text, timestamptz, timestamptz, boolean, timestamptz, uuid, text, text, text, jsonb
) from public, anon, authenticated, service_role;
grant execute on function public.course_subscription_sync(
  text, text, timestamptz, timestamptz, boolean, timestamptz, uuid, text, text, text, jsonb
) to service_role;
revoke all on function public.course_subscription_payment_failed(text, timestamptz, text, jsonb)
  from public, anon, authenticated, service_role;
grant execute on function public.course_subscription_payment_failed(text, timestamptz, text, jsonb) to service_role;
revoke all on function public.course_subscription_exists(text) from public, anon, authenticated, service_role;
grant execute on function public.course_subscription_exists(text) to service_role;
revoke all on function public.course_subscription_of_user(uuid) from public, anon, authenticated, service_role;
grant execute on function public.course_subscription_of_user(uuid) to service_role;
-- Del alumno, con sesión y dispositivo activo
revoke all on function public.my_course_subscription() from public, anon, authenticated, service_role;
grant execute on function public.my_course_subscription() to authenticated;
