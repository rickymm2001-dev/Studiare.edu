-- Comisiones y créditos sobre suscripciones (Plus, Pro y Premium). Diseño en docs/COMISIONES_SUSCRIPCIONES.md.
-- Rama de diseño y pruebas. Detrás de dos banderas que nacen apagadas por ausencia en feature_flags, así que aplicada
-- no escribe nada hasta prenderlas. Esta migración no escribe en feature_flags.
--
-- Reglas de Ricardo del 2026-12-10
--   - Las suscripciones sí dan comisión
--   - El promotor gana su porcentaje directo (direct_pct de promoters, 20 por omisión) por su invitado directo y por
--     todos los que lleguen a través de él, a cualquier profundidad. En suscripciones no se usa second_pct
--   - El alumno que invitó gana creditPct (platform_settings, clave subscription_commissions, 10) de lo que pague su
--     invitado, en créditos y no en dinero
--
-- Cómo se resuelve la red. No se recorre la cadena al cobrar. user_attribution ya congela al crear cada cuenta su
-- promotor raíz heredado (E1, attribution_root_for), sin tope de profundidad y sin ciclos posibles, porque quien
-- invita se creó antes y la fila no cambia. La red de un promotor es toda cuenta con root_promoter_id igual a él. Se
-- lee con order_attribution, igual que las comisiones de cursos
--
-- Qué agrega
--   - Dos columnas en commission_ledger (invoice_id e invoice_refunded_cents) y su forma ampliada, para que una
--     comisión de suscripción viva en el mismo libro que las de cursos y entre sola al corte mensual, al pago y a
--     my_commissions. No edita ningún renglón ni ninguna función de cursos
--   - credit_ledger. El libro de créditos, que solo se agrega. Aquí solo usa earn (ganancia) y reversal. E3 le suma
--     reserva, canje, liberación y vencimiento
--   - subscription_commission_skips. Las facturas que no dieron comisión o crédito y por qué. Solo se agrega
--   - subscription_commission_accrue(factura). Escribe la comisión del promotor y el crédito de quien invitó de una
--     factura pagada que dio acceso. Idempotente por factura y beneficiario
--   - subscription_commission_reverse(factura, razón, centavos devueltos). Reversa total o parcial. Idempotente por
--     el acumulado de lo devuelto que manda Stripe (charge.amount_refunded)
--   - Dos disparadores de enganche. Al anotarse una factura pagada en course_subscription_invoices se llama a la
--     alta, y si falla no tumba el cobro (deja un aviso). Al anotarse un reembolso total o un contracargo perdido en
--     course_subscription_incidents se llama a la reversa, y si falla el error sube, se deshace la reversa de B3
--     entera y Stripe reintenta. Así el camino de pago y el de reversa total no piden cambiar la Edge Function. El
--     reembolso parcial sí pide un cambio pequeño en el webhook, descrito en el documento
--
-- Base. invoice.amount_paid (docs.stripe.com/api/invoices/object, campo amount_paid, lo que se pagó en centavos), que
-- el webhook ya guarda en course_subscription_invoices.amount_cents. Con IVA, después de cupones y descuentos, antes
-- de la comisión de Stripe. Una factura de prueba gratis en cero no da nada. Igual que charged_mxn de los cursos
--
-- Es idempotente. Se corre después de 20270101000001_course_waitlist.sql. No edita migraciones anteriores ni
-- redefine ninguna función de ellas

-- ===================================================================== Ajuste
insert into public.platform_settings (key, value)
  values ('subscription_commissions',
    '{"creditPct": 10, "creditAvailableAfterDays": 7, "creditExpiresMonths": 12, "maxTotalPct": 30}'::jsonb)
  on conflict (key) do nothing;

-- Los números de la política, validados. Un porcentaje de crédito mal puesto o ausente vale 0, así un error de
-- captura no regala créditos. maxTotalPct es el tope del plan 4.5 (dinero más créditos de una compra)
create or replace function public.subscription_commission_settings() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v jsonb;
  v_pct numeric := 0;
  v_days integer := 7;
  v_months integer := 12;
  v_max numeric := 30;
begin
  select s.value into v from public.platform_settings s where s.key = 'subscription_commissions';
  if v is not null and jsonb_typeof(v) = 'object' then
    begin
      v_pct := coalesce((v ->> 'creditPct')::numeric, 0);
    exception when others then
      v_pct := 0;
    end;
    begin
      v_days := coalesce((v ->> 'creditAvailableAfterDays')::integer, 7);
    exception when others then
      v_days := 7;
    end;
    begin
      v_months := coalesce((v ->> 'creditExpiresMonths')::integer, 12);
    exception when others then
      v_months := 12;
    end;
    begin
      v_max := coalesce((v ->> 'maxTotalPct')::numeric, 30);
    exception when others then
      v_max := 30;
    end;
  end if;
  if v_pct < 0 or v_pct > 30 then
    v_pct := 0;
  end if;
  if v_days < 0 or v_days > 365 then
    v_days := 7;
  end if;
  if v_months < 1 or v_months > 60 then
    v_months := 12;
  end if;
  if v_max < 0 or v_max > 30 then
    v_max := 30;
  end if;
  return jsonb_build_object('creditPct', v_pct, 'creditAvailableAfterDays', v_days,
    'creditExpiresMonths', v_months, 'maxTotalPct', v_max);
end;
$$;

-- Si una de las dos banderas está prendida en el servidor (platform_settings, clave feature_flags).
-- subscriptionCommissions es el dinero del promotor y subscriptionCredits los créditos del alumno. Apagada o
-- ausente, nada se escribe
create or replace function public.subscription_commission_flag(p_flag text) returns boolean
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_on boolean;
begin
  if p_flag is null or p_flag not in ('subscriptionCommissions', 'subscriptionCredits') then
    return false;
  end if;
  begin
    select (s.value ->> p_flag)::boolean into v_on from public.platform_settings s where s.key = 'feature_flags';
  exception when others then
    v_on := false;
  end;
  return coalesce(v_on, false);
end;
$$;

-- ===================================================================== Libro de comisiones
-- La factura de Stripe que genera o revierte el renglón, sin llave foránea (como order_id). invoice_refunded_cents
-- es cuánto de esa factura ya estaba devuelto cuando se escribió el renglón. La ganancia original lleva 0 y cada
-- reembolso parcial reversa la ganancia viva y escribe otra con el resto, con el acumulado devuelto. Así cada
-- ganancia tiene a lo más una reversa (el índice commission_ledger_one_reversal de E2 sigue igual)
alter table public.commission_ledger add column if not exists invoice_id text
  check (invoice_id ~ '^in_[A-Za-z0-9_]{1,250}$');
alter table public.commission_ledger add column if not exists invoice_refunded_cents bigint
  check (invoice_refunded_cents >= 0);

-- La forma de E2 con una sola diferencia. Una ganancia o una reversa vienen de una orden de curso o de una factura de
-- suscripción, exactamente de una de las dos. Un pago de corte no lleva ninguna
alter table public.commission_ledger drop constraint if exists commission_ledger_shape;
alter table public.commission_ledger add constraint commission_ledger_shape check (
  (kind = 'accrual' and amount_mxn > 0 and ((order_id is null) <> (invoice_id is null))
    and ((invoice_id is null) = (invoice_refunded_cents is null))
    and level is not null and pct is not null and base_mxn is not null and available_at is not null
    and reverses_id is null and reason is null and cut_id is null and reference is null)
  or (kind = 'reversal' and amount_mxn < 0 and ((order_id is null) <> (invoice_id is null))
    and reverses_id is not null and reason is not null and available_at is null and cut_id is null
    and reference is null)
  or (kind = 'payout' and amount_mxn < 0 and cut_id is not null and reference is not null
    and order_id is null and invoice_id is null and invoice_refunded_cents is null and reverses_id is null
    and available_at is null and reason is null)
);
create unique index if not exists commission_ledger_one_invoice_accrual
  on public.commission_ledger (invoice_id, promoter_id, invoice_refunded_cents)
  where kind = 'accrual' and invoice_id is not null;
create index if not exists commission_ledger_invoice
  on public.commission_ledger (invoice_id) where invoice_id is not null;

-- ===================================================================== Libro de créditos
-- 1 crédito es 1 peso. Solo se agrega. Aquí nace con dos clases de renglón, earn (ganancia, positiva, con fecha en
-- que queda disponible y fecha en que vence) y reversal (anulación, negativa, apunta a la ganancia). E3 suma reserva,
-- canje, liberación y vencimiento ampliando la lista de kind y la forma
create table if not exists public.credit_ledger (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('earn', 'reversal')),
  -- Sin llave foránea, como en commission_ledger
  user_id uuid not null,
  source text not null check (source in ('subscription_referral')),
  invoice_id text check (invoice_id ~ '^in_[A-Za-z0-9_]{1,250}$'),
  invoice_refunded_cents bigint check (invoice_refunded_cents >= 0),
  pct numeric(5, 2) check (pct between 0 and 30),
  base_mxn numeric(10, 2) check (base_mxn > 0),
  -- Con signo. La ganancia suma y la reversa resta
  amount_mxn numeric(12, 2) not null,
  available_at timestamptz,
  expires_at timestamptz,
  reverses_id bigint references public.credit_ledger (id),
  reason text check (reason in ('refund', 'chargeback')),
  created_at timestamptz not null default now(),
  constraint credit_ledger_shape check (
    (kind = 'earn' and amount_mxn > 0 and invoice_id is not null and invoice_refunded_cents is not null
      and pct is not null and base_mxn is not null and available_at is not null and expires_at > available_at
      and reverses_id is null and reason is null)
    or (kind = 'reversal' and amount_mxn < 0 and invoice_id is not null and reverses_id is not null
      and reason is not null and available_at is null and expires_at is null)
  )
);
create unique index if not exists credit_ledger_one_invoice_earn
  on public.credit_ledger (invoice_id, user_id, invoice_refunded_cents) where kind = 'earn';
create unique index if not exists credit_ledger_one_reversal
  on public.credit_ledger (reverses_id) where kind = 'reversal';
create index if not exists credit_ledger_user on public.credit_ledger (user_id, id desc);
create index if not exists credit_ledger_invoice on public.credit_ledger (invoice_id) where invoice_id is not null;

-- Las facturas que no dieron comisión (book commission) o crédito (book credit), con la razón. Solo se agrega
create table if not exists public.subscription_commission_skips (
  invoice_id text not null check (invoice_id ~ '^in_[A-Za-z0-9_]{1,250}$'),
  book text not null check (book in ('commission', 'credit')),
  beneficiary_id uuid not null,
  reason text not null check (reason in ('self', 'same_email', 'inactive')),
  created_at timestamptz not null default now(),
  primary key (invoice_id, book)
);

create or replace function public.credit_ledger_append_only() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  raise exception 'Los libros de créditos solo se agregan' using errcode = '42501';
end;
$$;
drop trigger if exists credit_ledger_append_only on public.credit_ledger;
create trigger credit_ledger_append_only before update or delete on public.credit_ledger
  for each row execute function public.credit_ledger_append_only();
drop trigger if exists credit_ledger_no_truncate on public.credit_ledger;
create trigger credit_ledger_no_truncate before truncate on public.credit_ledger
  for each statement execute function public.credit_ledger_append_only();
drop trigger if exists subscription_commission_skips_append_only on public.subscription_commission_skips;
create trigger subscription_commission_skips_append_only before update or delete on public.subscription_commission_skips
  for each row execute function public.credit_ledger_append_only();
drop trigger if exists subscription_commission_skips_no_truncate on public.subscription_commission_skips;
create trigger subscription_commission_skips_no_truncate before truncate on public.subscription_commission_skips
  for each statement execute function public.credit_ledger_append_only();

alter table public.credit_ledger enable row level security;
alter table public.subscription_commission_skips enable row level security;
revoke all on public.credit_ledger from public, anon, authenticated, service_role;
revoke all on public.subscription_commission_skips from public, anon, authenticated, service_role;
revoke all on sequence public.credit_ledger_id_seq from public, anon, authenticated, service_role;

-- ===================================================================== Alta
-- La comisión del promotor y el crédito de quien invitó de una factura de suscripción pagada. Solo cuenta una factura
-- que dio acceso (grant_ends_at), en pesos, por más de cero y sin reembolso total ni contracargo anotado. Cada
-- factura deja a lo más una ganancia original o una marca por libro, así que repetirla no duplica nada. Devuelve
-- jsonb con status (off, not_found, no_access, zero, currency, reversed, unknown o done) y, con done, commission y
-- credit (off, none, exists, accrued, zero o skipped_razón)
create or replace function public.subscription_commission_accrue(p_invoice text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_money boolean := public.subscription_commission_flag('subscriptionCommissions');
  v_credit boolean := public.subscription_commission_flag('subscriptionCredits');
  inv public.course_subscription_invoices%rowtype;
  a record;
  v_user uuid;
  v_settings jsonb;
  v_base numeric;
  v_amount numeric;
  v_reason text;
  v_buyer_key text;
  v_rows integer;
  v_money_pct numeric := 0;
  v_credit_pct numeric;
  v_available timestamptz;
  v_money_status text := 'off';
  v_credit_status text := 'off';
begin
  if p_invoice is null or p_invoice !~ '^in_[A-Za-z0-9_]{1,250}$' then
    raise exception 'Falta la factura' using errcode = '22023';
  end if;
  if not v_money and not v_credit then
    return jsonb_build_object('status', 'off');
  end if;
  perform pg_advisory_xact_lock(hashtextextended('subscription-commission:' || p_invoice, 0));
  select * into inv from public.course_subscription_invoices i where i.invoice_id = p_invoice;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;
  if inv.grant_ends_at is null then
    return jsonb_build_object('status', 'no_access');
  end if;
  if inv.amount_cents <= 0 then
    return jsonb_build_object('status', 'zero');
  end if;
  if inv.currency <> 'mxn' then
    return jsonb_build_object('status', 'currency');
  end if;
  if exists (select 1 from public.course_subscription_incidents n
             where n.invoice_id = p_invoice and n.kind in ('refund', 'chargeback')) then
    return jsonb_build_object('status', 'reversed');
  end if;
  select s.user_id into v_user from public.course_subscriptions s
    where s.stripe_subscription_id = inv.stripe_subscription_id;
  if v_user is null then
    return jsonb_build_object('status', 'unknown');
  end if;

  select * into a from public.order_attribution(v_user);
  v_settings := public.subscription_commission_settings();
  v_base := round(inv.amount_cents::numeric / 100, 2);
  select public.commission_email_key(u.email::text) into v_buyer_key from auth.users u where u.id = v_user;
  v_buyer_key := coalesce(v_buyer_key, '');
  -- Lo que cobraría el promotor vigente de esta compra, para el tope de dinero más créditos
  if a.root_promoter_id is not null and a.root_active and a.level in ('direct', 'second') then
    v_money_pct := coalesce(a.direct_pct, 0);
  end if;

  -- Dinero del promotor raíz. Su porcentaje directo a cualquier profundidad de su red
  if v_money then
    if a.root_promoter_id is null or a.level not in ('direct', 'second') then
      v_money_status := 'none';
    elsif exists (select 1 from public.commission_ledger l
                  where l.kind = 'accrual' and l.invoice_id = p_invoice and l.promoter_id = a.root_promoter_id)
       or exists (select 1 from public.subscription_commission_skips k
                  where k.invoice_id = p_invoice and k.book = 'commission') then
      v_money_status := 'exists';
    else
      v_reason := null;
      if v_user = a.root_promoter_id then
        v_reason := 'self';
      elsif v_buyer_key <> '' and exists (
        select 1 from auth.users u
        where u.id in (a.root_promoter_id, a.inviter_id) and public.commission_email_key(u.email::text) = v_buyer_key
      ) then
        v_reason := 'same_email';
      elsif not a.root_active then
        v_reason := 'inactive';
      end if;
      if v_reason is not null then
        insert into public.subscription_commission_skips (invoice_id, book, beneficiary_id, reason)
          values (p_invoice, 'commission', a.root_promoter_id, v_reason)
          on conflict do nothing;
        get diagnostics v_rows = row_count;
        if v_rows = 1 and v_reason in ('self', 'same_email') then
          perform public.raise_admin_alert('subscription_commission_skipped', v_user, jsonb_build_object(
            'invoice', p_invoice, 'promoter_id', a.root_promoter_id, 'reason', v_reason), 0);
        end if;
        v_money_status := 'skipped_' || v_reason;
      else
        v_amount := round(v_base * v_money_pct / 100, 2);
        if v_amount > 0 then
          v_available := inv.paid_at
            + make_interval(days => (public.commission_settings() ->> 'availableAfterDays')::integer);
          insert into public.commission_ledger (kind, promoter_id, invoice_id, invoice_refunded_cents, level, pct,
            base_mxn, amount_mxn, available_at)
            values ('accrual', a.root_promoter_id, p_invoice, 0, a.level, v_money_pct, v_base, v_amount, v_available)
            on conflict do nothing;
          v_money_status := 'accrued';
        else
          v_money_status := 'zero';
        end if;
      end if;
    end if;
  end if;

  -- Créditos de quien invitó, si no es el promotor que cobra el dinero y su cuenta existe
  if v_credit then
    if a.inviter_id is null or a.inviter_id is not distinct from a.root_promoter_id
       or not exists (select 1 from auth.users u where u.id = a.inviter_id) then
      v_credit_status := 'none';
    elsif exists (select 1 from public.credit_ledger c
                  where c.kind = 'earn' and c.invoice_id = p_invoice and c.user_id = a.inviter_id)
       or exists (select 1 from public.subscription_commission_skips k
                  where k.invoice_id = p_invoice and k.book = 'credit') then
      v_credit_status := 'exists';
    else
      v_reason := null;
      if v_user = a.inviter_id then
        v_reason := 'self';
      elsif v_buyer_key <> '' and exists (
        select 1 from auth.users u
        where u.id = a.inviter_id and public.commission_email_key(u.email::text) = v_buyer_key
      ) then
        v_reason := 'same_email';
      end if;
      if v_reason is not null then
        insert into public.subscription_commission_skips (invoice_id, book, beneficiary_id, reason)
          values (p_invoice, 'credit', a.inviter_id, v_reason)
          on conflict do nothing;
        get diagnostics v_rows = row_count;
        if v_rows = 1 then
          perform public.raise_admin_alert('subscription_credit_skipped', v_user, jsonb_build_object(
            'invoice', p_invoice, 'inviter_id', a.inviter_id, 'reason', v_reason), 0);
        end if;
        v_credit_status := 'skipped_' || v_reason;
      else
        v_credit_pct := least((v_settings ->> 'creditPct')::numeric,
          greatest((v_settings ->> 'maxTotalPct')::numeric - v_money_pct, 0));
        v_amount := round(v_base * v_credit_pct / 100, 2);
        if v_amount > 0 then
          v_available := inv.paid_at
            + make_interval(days => (v_settings ->> 'creditAvailableAfterDays')::integer);
          insert into public.credit_ledger (kind, user_id, source, invoice_id, invoice_refunded_cents, pct, base_mxn,
            amount_mxn, available_at, expires_at)
            values ('earn', a.inviter_id, 'subscription_referral', p_invoice, 0, v_credit_pct, v_base, v_amount,
              v_available,
              v_available + make_interval(months => (v_settings ->> 'creditExpiresMonths')::integer))
            on conflict do nothing;
          v_credit_status := 'accrued';
        else
          v_credit_status := 'zero';
        end if;
      end if;
    end if;
  end if;

  return jsonb_build_object('status', 'done', 'commission', v_money_status, 'credit', v_credit_status);
end;
$$;

-- ===================================================================== Reversa
-- Reembolso total o parcial, o contracargo perdido, de una factura de suscripción. p_refunded_cents es lo devuelto
-- ACUMULADO de la factura (charge.amount_refunded, docs.stripe.com/api/charges/object, que es menor que amount en un
-- reembolso parcial). null es todo. Para cada ganancia viva (sin reversa) que refleje menos de lo devuelto, escribe su
-- reversa y, si queda algo, una ganancia nueva por el resto con la misma fecha de disponible y de vencimiento. Un
-- aviso repetido o uno más viejo (con menos devuelto) no hace nada. No mira las banderas, porque solo actúa sobre
-- renglones que ya existen. Devuelve jsonb con status (not_found, nothing o reversed) y rows
create or replace function public.subscription_commission_reverse(
  p_invoice text, p_reason text, p_refunded_cents bigint default null
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  inv public.course_subscription_invoices%rowtype;
  v_refunded bigint;
  v_rest numeric;
  v_amount numeric;
  v_rows integer := 0;
  v_n integer;
  l record;
begin
  if p_invoice is null or p_invoice !~ '^in_[A-Za-z0-9_]{1,250}$'
     or p_reason is null or p_reason not in ('refund', 'chargeback')
     or (p_refunded_cents is not null and p_refunded_cents < 0) then
    raise exception 'El aviso de reversa de la suscripción no es válido' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('subscription-commission:' || p_invoice, 0));
  select * into inv from public.course_subscription_invoices i where i.invoice_id = p_invoice;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;
  v_refunded := least(coalesce(p_refunded_cents, inv.amount_cents), inv.amount_cents);
  if v_refunded <= 0 then
    return jsonb_build_object('status', 'nothing', 'rows', 0);
  end if;
  v_rest := round((inv.amount_cents - v_refunded)::numeric / 100, 2);

  for l in
    select x.* from public.commission_ledger x
    where x.kind = 'accrual' and x.invoice_id = p_invoice and x.invoice_refunded_cents < v_refunded
      and not exists (select 1 from public.commission_ledger r where r.kind = 'reversal' and r.reverses_id = x.id)
    order by x.id
  loop
    insert into public.commission_ledger (kind, promoter_id, invoice_id, invoice_refunded_cents, level, pct, base_mxn,
      amount_mxn, reverses_id, reason)
      values ('reversal', l.promoter_id, l.invoice_id, v_refunded, l.level, l.pct, l.base_mxn, -l.amount_mxn, l.id,
        p_reason)
      on conflict do nothing;
    get diagnostics v_n = row_count;
    v_rows := v_rows + v_n;
    if v_n = 1 and v_rest > 0 then
      v_amount := round(v_rest * l.pct / 100, 2);
      if v_amount > 0 then
        insert into public.commission_ledger (kind, promoter_id, invoice_id, invoice_refunded_cents, level, pct,
          base_mxn, amount_mxn, available_at)
          values ('accrual', l.promoter_id, l.invoice_id, v_refunded, l.level, l.pct, v_rest, v_amount, l.available_at)
          on conflict do nothing;
        get diagnostics v_n = row_count;
        v_rows := v_rows + v_n;
      end if;
    end if;
  end loop;

  for l in
    select x.* from public.credit_ledger x
    where x.kind = 'earn' and x.invoice_id = p_invoice and x.invoice_refunded_cents < v_refunded
      and not exists (select 1 from public.credit_ledger r where r.kind = 'reversal' and r.reverses_id = x.id)
    order by x.id
  loop
    insert into public.credit_ledger (kind, user_id, source, invoice_id, invoice_refunded_cents, pct, base_mxn,
      amount_mxn, reverses_id, reason)
      values ('reversal', l.user_id, l.source, l.invoice_id, v_refunded, l.pct, l.base_mxn, -l.amount_mxn, l.id,
        p_reason)
      on conflict do nothing;
    get diagnostics v_n = row_count;
    v_rows := v_rows + v_n;
    if v_n = 1 and v_rest > 0 then
      v_amount := round(v_rest * l.pct / 100, 2);
      if v_amount > 0 then
        insert into public.credit_ledger (kind, user_id, source, invoice_id, invoice_refunded_cents, pct, base_mxn,
          amount_mxn, available_at, expires_at)
          values ('earn', l.user_id, l.source, l.invoice_id, v_refunded, l.pct, v_rest, v_amount, l.available_at,
            l.expires_at)
          on conflict do nothing;
        get diagnostics v_n = row_count;
        v_rows := v_rows + v_n;
      end if;
    end if;
  end loop;

  return jsonb_build_object('status', case when v_rows > 0 then 'reversed' else 'nothing' end, 'rows', v_rows);
end;
$$;

-- ===================================================================== Enganches
-- Cada factura pagada que B3 anota (course_subscription_paid, en el alta y en cada renovación) pasa por la alta. Una
-- factura repetida no se vuelve a anotar (on conflict do nothing), así que el disparador no corre dos veces. Una
-- falla no tumba el cobro ni el acceso. Deja un aviso y el servidor la repite con subscription_commission_accrue
create or replace function public.subscription_invoice_commission_hook() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  begin
    perform public.subscription_commission_accrue(new.invoice_id);
  exception when others then
    begin
      perform public.raise_admin_alert('subscription_commission_failed', null,
        jsonb_build_object('invoice', new.invoice_id, 'step', 'accrual', 'sqlstate', sqlstate), 0);
    exception when others then
      null;
    end;
  end;
  return null;
end;
$$;
drop trigger if exists course_subscription_invoices_commission on public.course_subscription_invoices;
create trigger course_subscription_invoices_commission after insert on public.course_subscription_invoices
  for each row execute function public.subscription_invoice_commission_hook();

-- Un reembolso total o un contracargo perdido que B3 anota (course_subscription_reverse_invoice) reversa todo lo de
-- esa factura. Un incidente repetido no se vuelve a anotar. NO traga el error. Si la reversa falla, sube, se deshace
-- la reversa de B3 entera y Stripe reintenta el aviso, para que nunca quede viva la comisión de un dinero devuelto
create or replace function public.subscription_incident_commission_hook() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.kind in ('refund', 'chargeback') then
    perform public.subscription_commission_reverse(new.invoice_id, new.kind, null);
  end if;
  return null;
end;
$$;
drop trigger if exists course_subscription_incidents_commission on public.course_subscription_incidents;
create trigger course_subscription_incidents_commission after insert on public.course_subscription_incidents
  for each row execute function public.subscription_incident_commission_hook();

-- ===================================================================== Permisos de las funciones
-- Internas. Nadie las ejecuta por la API
revoke all on function public.subscription_commission_settings() from public, anon, authenticated, service_role;
revoke all on function public.subscription_commission_flag(text) from public, anon, authenticated, service_role;
revoke all on function public.credit_ledger_append_only() from public, anon, authenticated, service_role;
revoke all on function public.subscription_invoice_commission_hook() from public, anon, authenticated, service_role;
revoke all on function public.subscription_incident_commission_hook() from public, anon, authenticated, service_role;
-- Del servidor. La alta, para repetir una que dejó el aviso subscription_commission_failed o para el relleno hacia
-- atrás al prender la bandera. La reversa, para el reembolso parcial que el webhook todavía no manda
revoke all on function public.subscription_commission_accrue(text) from public, anon, authenticated, service_role;
grant execute on function public.subscription_commission_accrue(text) to service_role;
revoke all on function public.subscription_commission_reverse(text, text, bigint)
  from public, anon, authenticated, service_role;
grant execute on function public.subscription_commission_reverse(text, text, bigint) to service_role;

-- Comprobación
select
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname like 'subscription\_%commission%') as funciones_de_suscripcion,
  has_table_privilege('authenticated', 'public.credit_ledger', 'select,insert,update,delete')
    or has_table_privilege('service_role', 'public.credit_ledger', 'select,insert,update,delete')
    as la_api_toca_los_creditos,
  has_function_privilege('authenticated', 'public.subscription_commission_accrue(text)', 'execute') as la_api_acredita;
