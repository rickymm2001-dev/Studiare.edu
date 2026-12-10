-- E2 de pregrado. Libro de comisiones y corte mensual (docs/PLAN_PREGRADO.md secciones 3 y 4.5, bloque E2).
--
-- Qué agrega
--   - commission_ledger. El libro de comisiones. Solo se agrega (disparadores contra update, delete y truncate, y
--     sin permisos de tabla para nadie por la API). Tres clases de renglón con monto con signo, así el saldo sale
--     de sumar. accrual es la ganancia de una orden pagada (positiva, con nivel, porcentaje congelado, base y la
--     fecha en que queda disponible). reversal la anula por devolución o contracargo y apunta al renglón original
--     (negativa). payout es el pago de un corte por transferencia (negativo, con la referencia). Una comisión por
--     orden y promotor como mucho, una reversa por renglón como mucho, un pago por corte y promotor como mucho
--   - commission_skips. Las órdenes que no generaron comisión y por qué (el comprador es el mismo promotor, el
--     correo de la cuenta coincide con el del promotor o de quien invita, o el promotor ya no está vigente). Solo
--     se agrega y el admin la lee. Las dos primeras razones además dejan un aviso al admin (commission_skipped)
--   - commission_cuts y commission_cut_lines. El corte mensual con su borrador. Un renglón por promotor con lo
--     disponible, las reversas, lo ya pagado, el saldo y lo que se paga (el saldo si es positivo). Cerrado no
--     cambia nada del corte, solo pasa a pagado cuando se registran todos sus pagos
--   - Enganches. order_paid_effects (B1) llama a commission_accrue_for_order. on_course_order_reversed (B2, el único
--     punto de reversa) llama a commission_reverse_for_order. Ninguna falla de comisión tumba el cobro ni el
--     reembolso. En el pago, una falla deja un aviso commission_failed y el cobro sigue. En la reversa NO se traga el error,
--     sube, se deshace la transacción de B2 y Stripe reintenta (una devolución sin su reversa no se queda a medias)
--   - admin_retry_commission repite el alta y la reversa de una orden (idempotente). Un relleno hacia atrás da comisión
--     a las órdenes pagadas que quedaron sin comisión ni marca, con el porcentaje y la vigencia del promotor de HOY y
--     available_at contado desde la fecha del pago. Es una decisión de esta migración, porque el porcentaje que valía
--     el día del pago no quedó guardado en ninguna parte
--   - Para el admin (todas piden sesión, is_admin y dispositivo activo por course_admin_gate, y dejan renglón en
--     admin_course_actions). admin_list_commission_balances, admin_list_commission_ledger,
--     admin_list_commission_skips, admin_list_commission_cuts, admin_commission_cut_lines,
--     admin_commission_cut_draft, admin_close_commission_cut y admin_record_commission_payout
--
-- Reglas (plan 4.5)
--   - Invitado directo de un promotor, el porcentaje directo del promotor. Invitado por un alumno de su cadena, el
--     porcentaje de segundo nivel. Sin promotor o llegó solo, nada. Los porcentajes salen de promoters (nunca de
--     este archivo) y se congelan en el renglón al pagar. Un promotor dado de baja no gana comisión nueva, y lo
--     que ya ganó se conserva y se paga
--   - Base. El monto cobrado en dinero de la orden (charged_mxn, con IVA), sin los créditos. Los créditos al
--     alumno que invitó son del bloque E3 y aquí no se tocan
--   - Disponible a los availableAfterDays días del pago (platform_settings, clave commissions, 8 por omisión),
--     pasado el plazo de devolución. Las reversas de una comisión todavía no disponible la anulan sin tocar el saldo
--   - Saldo de un promotor al cierre de un mes. Comisiones disponibles a esa hora, menos sus reversas, menos lo ya
--     pagado. Un saldo negativo (un contracargo después de pagar) no se paga y se arrastra solo, porque cada corte
--     suma todo el libro hasta su fecha. Un pago registrado es un renglón negativo y nunca se edita
--   - Cierre del mes en la zona horaria de platform_settings (America/Mexico_City por omisión). El corte de un
--     mes junta lo disponible hasta el primer instante del mes siguiente, y solo se puede armar cuando ese
--     instante ya pasó
--   - Un corte nuevo exige que el anterior esté pagado, así una cantidad nunca se paga en dos cortes
--
-- Lo que NO hay y qué haría falta (docs/COMISIONES.md)
--   - La huella de la tarjeta y el correo de facturación de Stripe. B1 no los guarda (el aviso llega sin datos del
--     pagador a propósito, ver PAYER_KEYS en supabase/functions/_shared/stripe.ts) y no se inventan columnas en
--     payments ni en orders. Hoy solo se compara el correo de la cuenta, normalizado. Para comparar la tarjeta
--     B1 tendría que guardar un hash con llave de card.fingerprint en una tabla propia, y commission_accrue_for_order
--     leerlo donde dice
--   - Retenciones de ISR e IVA y el CFDI de las comisiones. Esperan al contador. Los montos son brutos
--
-- Es idempotente. Se corre después de 20261222000001_course_emails.sql. No edita las migraciones anteriores, redefine
-- order_paid_effects y on_course_order_reversed, que sus bloques dejaron para este

-- ===================================================================== Ajuste
insert into public.platform_settings (key, value)
  values ('commissions', '{"availableAfterDays": 8, "timezone": "America/Mexico_City"}'::jsonb)
  on conflict (key) do nothing;

-- Los números de la política, validados. Con algo mal puesto vuelven los de siempre
create or replace function public.commission_settings() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v jsonb;
  v_days integer := 8;
  v_tz text := 'America/Mexico_City';
begin
  select s.value into v from public.platform_settings s where s.key = 'commissions';
  if v is not null and jsonb_typeof(v) = 'object' then
    begin
      v_days := coalesce((v ->> 'availableAfterDays')::integer, 8);
    exception when others then
      v_days := 8;
    end;
    if v_days < 0 or v_days > 365 then
      v_days := 8;
    end if;
    if (v ->> 'timezone') is not null
       and exists (select 1 from pg_timezone_names n where n.name = v ->> 'timezone') then
      v_tz := v ->> 'timezone';
    end if;
  end if;
  return jsonb_build_object('availableAfterDays', v_days, 'timezone', v_tz);
end;
$$;

-- ===================================================================== Cortes
create table if not exists public.commission_cuts (
  id uuid primary key default gen_random_uuid(),
  -- Primer día del mes que se cierra
  month date not null unique check (month = date_trunc('month', month)::date),
  -- Hasta cuándo cuenta lo disponible. El primer instante del mes siguiente
  cutoff_at timestamptz not null,
  status text not null default 'draft' check (status in ('draft', 'closed', 'paid', 'abandoned')),
  created_by uuid,
  created_at timestamptz not null default now(),
  drafted_at timestamptz not null default now(),
  closed_by uuid,
  closed_at timestamptz,
  paid_at timestamptz,
  -- Un corte cerrado que no se terminó de pagar se da por terminado con una nota. Lo no pagado pasa al corte siguiente
  abandoned_at timestamptz,
  abandoned_by uuid,
  abandon_note text check (char_length(abandon_note) between 3 and 500),
  constraint commission_cuts_dates check (
    ((status = 'draft') = (closed_at is null))
    and ((status = 'paid') = (paid_at is not null))
    and ((status = 'abandoned') = (abandoned_at is not null))
  )
);

create table if not exists public.commission_cut_lines (
  cut_id uuid not null references public.commission_cuts (id),
  promoter_id uuid not null,
  -- Todo lo disponible al corte, menos nada. Acumulado desde el primer renglón del libro
  accrued_mxn numeric(12, 2) not null check (accrued_mxn >= 0),
  reversed_mxn numeric(12, 2) not null check (reversed_mxn <= 0),
  previous_paid_mxn numeric(12, 2) not null check (previous_paid_mxn <= 0),
  balance_mxn numeric(12, 2) not null,
  -- El saldo si es positivo. Un saldo negativo no se paga y se arrastra al corte siguiente
  payable_mxn numeric(12, 2) not null check (payable_mxn >= 0),
  primary key (cut_id, promoter_id),
  constraint commission_cut_lines_sum check (balance_mxn = accrued_mxn + reversed_mxn + previous_paid_mxn),
  constraint commission_cut_lines_payable check (payable_mxn = greatest(balance_mxn, 0))
);

-- ===================================================================== Libro
create table if not exists public.commission_ledger (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('accrual', 'reversal', 'payout')),
  -- Sin llave foránea, ni a auth.users ni a promoters. Lo que se le debe o pagó a un promotor no desaparece con su cuenta, y
  -- una llave a promoters impediría el truncate negado de E1 (PostgreSQL rechaza vaciar una tabla referenciada)
  promoter_id uuid not null,
  -- La orden que la genera o revierte. Sin llave foránea: borrar la cuenta del alumno borra sus órdenes y el libro se queda
  order_id uuid,
  level text check (level in ('direct', 'second')),
  -- Porcentaje y base congelados al momento del pago
  pct numeric(5, 2) check (pct between 0 and 30),
  base_mxn numeric(10, 2) check (base_mxn > 0),
  -- Con signo. La ganancia suma, la reversa y el pago restan
  amount_mxn numeric(12, 2) not null,
  available_at timestamptz,
  reverses_id bigint references public.commission_ledger (id),
  reason text check (reason in ('refund', 'chargeback')),
  cut_id uuid references public.commission_cuts (id),
  -- Referencia de la transferencia, solo en un pago. Nunca una cuenta bancaria
  reference text check (char_length(reference) between 1 and 120),
  -- El cobro de Stripe de la orden, solo en accrual y reversal. Sin llave foránea. Si la cuenta del comprador se borra
  -- la orden se va, y un contracargo posterior se reversa por este dato (commission_reverse_by_intent)
  payment_intent text check (char_length(payment_intent) between 1 and 255),
  created_at timestamptz not null default now(),
  constraint commission_ledger_shape check (
    (kind = 'accrual' and amount_mxn > 0 and order_id is not null and level is not null and pct is not null
      and base_mxn is not null and available_at is not null and reverses_id is null and reason is null
      and cut_id is null and reference is null)
    or (kind = 'reversal' and amount_mxn < 0 and order_id is not null and reverses_id is not null
      and reason is not null and available_at is null and cut_id is null and reference is null)
    or (kind = 'payout' and amount_mxn < 0 and cut_id is not null and reference is not null
      and order_id is null and reverses_id is null and available_at is null and reason is null)
  )
);
create unique index if not exists commission_ledger_one_accrual
  on public.commission_ledger (order_id, promoter_id) where kind = 'accrual';
create unique index if not exists commission_ledger_one_reversal
  on public.commission_ledger (reverses_id) where kind = 'reversal';
create unique index if not exists commission_ledger_one_payout
  on public.commission_ledger (cut_id, promoter_id) where kind = 'payout';
create index if not exists commission_ledger_promoter on public.commission_ledger (promoter_id, id desc);
create index if not exists commission_ledger_order on public.commission_ledger (order_id) where order_id is not null;
create index if not exists commission_ledger_intent on public.commission_ledger (payment_intent) where payment_intent is not null;

-- Las órdenes que no generaron comisión, con la razón. Solo se agrega
create table if not exists public.commission_skips (
  order_id uuid primary key,
  promoter_id uuid not null,
  reason text not null check (reason in ('self', 'same_email', 'inactive')),
  created_at timestamptz not null default now()
);

-- ===================================================================== Disparadores
create or replace function public.commission_append_only() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  raise exception 'Los libros de comisiones solo se agregan' using errcode = '42501';
end;
$$;

drop trigger if exists commission_ledger_append_only on public.commission_ledger;
create trigger commission_ledger_append_only before update or delete on public.commission_ledger
  for each row execute function public.commission_append_only();
drop trigger if exists commission_ledger_no_truncate on public.commission_ledger;
create trigger commission_ledger_no_truncate before truncate on public.commission_ledger
  for each statement execute function public.commission_append_only();
drop trigger if exists commission_skips_append_only on public.commission_skips;
create trigger commission_skips_append_only before update or delete on public.commission_skips
  for each row execute function public.commission_append_only();
drop trigger if exists commission_skips_no_truncate on public.commission_skips;
create trigger commission_skips_no_truncate before truncate on public.commission_skips
  for each statement execute function public.commission_append_only();

-- Un corte no se borra. Su estado solo avanza (borrador, cerrado, pagado) y lo que lo fija no cambia nunca. Un
-- corte cerrado no cambia ni una fecha
create or replace function public.commission_cuts_guard() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Los cortes de comisiones no se borran' using errcode = '42501';
  end if;
  if (new.id, new.month, new.cutoff_at, new.created_by, new.created_at)
     is distinct from (old.id, old.month, old.cutoff_at, old.created_by, old.created_at) then
    raise exception 'Lo que fija un corte no cambia' using errcode = '42501';
  end if;
  if old.status = 'draft' and new.status in ('draft', 'closed') then
    return new;
  end if;
  if old.status = 'closed' and new.status = 'paid'
     and (new.closed_by, new.closed_at) is not distinct from (old.closed_by, old.closed_at)
     and new.drafted_at = old.drafted_at and new.abandoned_at is null then
    return new;
  end if;
  if old.status = 'closed' and new.status = 'abandoned'
     and (new.closed_by, new.closed_at) is not distinct from (old.closed_by, old.closed_at)
     and new.drafted_at = old.drafted_at and new.paid_at is null then
    return new;
  end if;
  raise exception 'Un corte cerrado no cambia' using errcode = '42501';
end;
$$;
drop trigger if exists commission_cuts_guard on public.commission_cuts;
create trigger commission_cuts_guard before update or delete on public.commission_cuts
  for each row execute function public.commission_cuts_guard();
drop trigger if exists commission_cuts_no_truncate on public.commission_cuts;
create trigger commission_cuts_no_truncate before truncate on public.commission_cuts
  for each statement execute function public.commission_append_only();

-- Los renglones de un corte solo se escriben mientras es borrador
create or replace function public.commission_cut_lines_guard() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_status text;
begin
  select c.status into v_status from public.commission_cuts c
    where c.id = case when tg_op = 'INSERT' then new.cut_id else old.cut_id end;
  if v_status is distinct from 'draft' then
    raise exception 'Un corte cerrado no cambia' using errcode = '42501';
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;
drop trigger if exists commission_cut_lines_guard on public.commission_cut_lines;
create trigger commission_cut_lines_guard before insert or update or delete on public.commission_cut_lines
  for each row execute function public.commission_cut_lines_guard();
drop trigger if exists commission_cut_lines_no_truncate on public.commission_cut_lines;
create trigger commission_cut_lines_no_truncate before truncate on public.commission_cut_lines
  for each statement execute function public.commission_append_only();

-- ===================================================================== Permisos por fila
-- En Supabase las tablas nuevas nacen con permisos para anon, authenticated y service_role. Aquí nadie escribe ni
-- lee por la API. El admin ve el libro con sus funciones
alter table public.commission_ledger enable row level security;
alter table public.commission_skips enable row level security;
alter table public.commission_cuts enable row level security;
alter table public.commission_cut_lines enable row level security;
revoke all on public.commission_ledger from public, anon, authenticated, service_role;
revoke all on public.commission_skips from public, anon, authenticated, service_role;
revoke all on public.commission_cuts from public, anon, authenticated, service_role;
revoke all on public.commission_cut_lines from public, anon, authenticated, service_role;
revoke all on sequence public.commission_ledger_id_seq from public, anon, authenticated, service_role;

-- ===================================================================== Bitácora del panel
-- Los tipos nuevos de acción. Se SUMAN a los que ya tenga la restricción, sin reemplazar la lista, para que
-- esta migración conviva con las de otros bloques que también agregan tipos, en cualquier orden y al repetirse
do $$
declare
  v_current text[];
  v_all text[];
begin
  select coalesce(array_agg(m[1]), '{}') into v_current
    from pg_constraint c,
         regexp_matches(pg_get_constraintdef(c.oid), '''([^'']+)''::text', 'g') as m
   where c.conrelid = 'public.admin_course_actions'::regclass
     and c.conname = 'admin_course_actions_action_check';
  select array_agg(distinct x order by x) into v_all
    from unnest(v_current || array[
      'access_granted', 'access_revoked', 'product_created', 'product_updated', 'price_added',
      'instructor_role_set', 'subject_instructor_set', 'alert_attended',
      'commission_cut_drafted', 'commission_cut_closed', 'commission_payout_recorded', 'commission_cut_abandoned',
      'commission_retried'
    ]) as x;
  alter table public.admin_course_actions drop constraint if exists admin_course_actions_action_check;
  execute format(
    'alter table public.admin_course_actions add constraint admin_course_actions_action_check check (action in (%s))',
    (select string_agg(quote_literal(x), ', ') from unnest(v_all) as x)
  );
end $$;

-- ===================================================================== Ayudas internas
-- El correo comparable. Minúsculas, sin la parte +etiqueta y, en Gmail, sin puntos. Un mismo buzón con otro
-- aspecto da la misma clave
create or replace function public.commission_email_key(p_email text) returns text
language sql immutable set search_path = public, pg_temp as $$
  select case
    when p_email is null or position('@' in p_email) = 0 then lower(btrim(coalesce(p_email, '')))
    else (
      select case when s.d in ('gmail.com', 'googlemail.com')
        then replace(split_part(s.l, '+', 1), '.', '') || '@gmail.com'
        else split_part(s.l, '+', 1) || '@' || s.d end
      from (select lower(split_part(btrim(p_email), '@', 1)) as l, lower(split_part(btrim(p_email), '@', 2)) as d) s
    )
  end
$$;

create or replace function public.commission_failure_alert(p_order uuid, p_step text, p_sqlstate text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  -- Sin user_id: el aviso no es de una cuenta y no se descarta por repetido. La orden va en el detalle
  perform public.raise_admin_alert('commission_failed', null,
    jsonb_build_object('order_id', p_order, 'step', p_step, 'sqlstate', p_sqlstate), 0);
exception when others then
  null;
end;
$$;

-- Saldos por promotor a una hora dada, de todo el libro. Con available_mxn lo disponible, reversed_mxn las
-- reversas de lo disponible, paid_mxn lo pagado (todo pago cuenta), balance_mxn la suma de las tres y pending_mxn
-- lo que todavía no está disponible (ya neto de sus reversas). Una reversa tiene la disponibilidad de su original
create or replace function public.commission_balance_rows(p_at timestamptz)
returns table (
  promoter_id uuid, available_mxn numeric, reversed_mxn numeric, paid_mxn numeric, balance_mxn numeric,
  pending_mxn numeric
)
language sql stable security definer set search_path = public, pg_temp as $$
  with e as (
    select l.promoter_id, l.kind, l.amount_mxn,
      -- Una orden con una disputa abierta (disputed y sin reversa de B2) no está disponible mientras siga abierta. Al
      -- ganarse regresa a pagada y entra. Si se pierde la cubre la reversa
      case when l.kind <> 'payout' and ord.status = 'disputed'
             and not exists (select 1 from public.course_order_reversals rv where rv.order_id = ord.id)
        then 'infinity'::timestamptz
        else coalesce(l.available_at, o.available_at) end as avail_at
    from public.commission_ledger l
    left join public.commission_ledger o on o.id = l.reverses_id
    left join public.orders ord on ord.id = l.order_id
  )
  select e.promoter_id,
    coalesce(sum(e.amount_mxn) filter (where e.kind = 'accrual' and e.avail_at <= p_at), 0)::numeric,
    coalesce(sum(e.amount_mxn) filter (where e.kind = 'reversal' and e.avail_at <= p_at), 0)::numeric,
    coalesce(sum(e.amount_mxn) filter (where e.kind = 'payout'), 0)::numeric,
    (coalesce(sum(e.amount_mxn) filter (where e.kind <> 'payout' and e.avail_at <= p_at), 0)
      + coalesce(sum(e.amount_mxn) filter (where e.kind = 'payout'), 0))::numeric,
    coalesce(sum(e.amount_mxn) filter (where e.kind <> 'payout' and e.avail_at > p_at), 0)::numeric
  from e
  group by e.promoter_id
$$;

-- Los renglones que tendría un corte con esa hora de cierre. Solo promotores con algo en el libro que se mueva
create or replace function public.commission_cut_rows(p_cutoff timestamptz)
returns table (
  promoter_id uuid, accrued_mxn numeric, reversed_mxn numeric, previous_paid_mxn numeric, balance_mxn numeric,
  payable_mxn numeric
)
language sql stable security definer set search_path = public, pg_temp as $$
  select b.promoter_id, b.available_mxn, b.reversed_mxn, b.paid_mxn, b.balance_mxn, greatest(b.balance_mxn, 0)
  from public.commission_balance_rows(p_cutoff) b
  where b.balance_mxn <> 0 or b.available_mxn <> 0 or b.reversed_mxn <> 0 or b.paid_mxn <> 0
$$;

-- ===================================================================== Alta de la comisión
-- La llama order_paid_effects en cada aviso de pago, también en los repetidos. Una orden deja a lo más un renglón
-- de comisión o una marca en commission_skips, así que repetirla no duplica nada
create or replace function public.commission_accrue_for_order(p_order uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  o public.orders%rowtype;
  a record;
  v_settings jsonb;
  v_pct numeric;
  v_amount numeric;
  v_reason text;
  v_buyer_key text;
  v_rows integer;
begin
  select * into o from public.orders where id = p_order;
  if not found or o.paid_at is null then
    return;
  end if;
  -- Pagada, o en disputa abierta, o ya revertida (el reintento de una orden devuelta deja la ganancia y su reversa)
  if o.status not in ('paid', 'disputed')
     and not exists (select 1 from public.course_order_reversals rv where rv.order_id = p_order) then
    return;
  end if;
  if exists (select 1 from public.commission_ledger l where l.kind = 'accrual' and l.order_id = p_order)
     or exists (select 1 from public.commission_skips k where k.order_id = p_order) then
    return;
  end if;
  select * into a from public.order_attribution(o.user_id);
  if a.root_promoter_id is null or a.level not in ('direct', 'second') then
    return;
  end if;

  -- Sin comisión. Se anota con su razón y, si parece trampa, se avisa al admin
  select u.email::text into v_buyer_key from auth.users u where u.id = o.user_id;
  v_buyer_key := public.commission_email_key(v_buyer_key);
  if o.user_id = a.root_promoter_id then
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
    insert into public.commission_skips (order_id, promoter_id, reason)
      values (p_order, a.root_promoter_id, v_reason)
      on conflict do nothing;
    get diagnostics v_rows = row_count;
    if v_rows = 1 and v_reason in ('self', 'same_email') then
      perform public.raise_admin_alert('commission_skipped', o.user_id, jsonb_build_object(
        'order_id', p_order, 'promoter_id', a.root_promoter_id, 'reason', v_reason), 0);
    end if;
    return;
  end if;

  v_pct := case when a.level = 'direct' then a.direct_pct else a.second_pct end;
  v_amount := round(o.charged_mxn * coalesce(v_pct, 0) / 100, 2);
  if v_amount <= 0 then
    return;
  end if;
  v_settings := public.commission_settings();
  insert into public.commission_ledger (kind, promoter_id, order_id, level, pct, base_mxn, amount_mxn, available_at,
    payment_intent)
    values ('accrual', a.root_promoter_id, p_order, a.level, v_pct, o.charged_mxn, v_amount,
      o.paid_at + make_interval(days => (v_settings ->> 'availableAfterDays')::integer),
      o.payment_intent_id)
    on conflict do nothing;
end;
$$;

-- La reversa. Anula con un renglón negativo cada comisión de la orden que no tenga ya su reversa. No hace nada si la
-- orden no generó comisión. La llama on_course_order_reversed una vez por orden revertida, y repetirla no duplica
create or replace function public.commission_reverse_for_order(p_order uuid, p_reason text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if p_reason is null or p_reason not in ('refund', 'chargeback') then
    return;
  end if;
  insert into public.commission_ledger (kind, promoter_id, order_id, level, pct, base_mxn, amount_mxn, reverses_id, reason,
    payment_intent)
    select 'reversal', l.promoter_id, l.order_id, l.level, l.pct, l.base_mxn, -l.amount_mxn, l.id, p_reason,
      l.payment_intent
    from public.commission_ledger l
    where l.kind = 'accrual' and l.order_id = p_order
    on conflict do nothing;
end;
$$;

-- La reversa de una orden que ya no existe (se borró la cuenta del comprador y con ella la orden), por el cobro de
-- Stripe guardado en la comisión. Solo del servidor, la llama el aviso de reembolso o de contracargo cuando no halla la
-- orden. Anula con un renglón negativo cada comisión de ese cobro que no tenga ya su reversa. Idempotente. Devuelve
-- cuántas reversas escribió
create or replace function public.commission_reverse_by_intent(p_intent text, p_reason text) returns integer
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_rows integer;
begin
  if p_intent is null or btrim(p_intent) = '' or char_length(p_intent) > 255
     or p_reason is null or p_reason not in ('refund', 'chargeback') then
    raise exception 'El aviso de reversa no es válido' using errcode = '22023';
  end if;
  insert into public.commission_ledger (kind, promoter_id, order_id, level, pct, base_mxn, amount_mxn, reverses_id, reason,
    payment_intent)
    select 'reversal', l.promoter_id, l.order_id, l.level, l.pct, l.base_mxn, -l.amount_mxn, l.id, p_reason,
      l.payment_intent
    from public.commission_ledger l
    where l.kind = 'accrual' and l.payment_intent = p_intent
    on conflict do nothing;
  get diagnostics v_rows = row_count;
  return v_rows;
end;
$$;

-- ===================================================================== Enganches de B1 y B2
-- order_paid_effects de B1 estaba vacío y solo lo llamaba settle_course_order. Aquí llama a la comisión. Una falla
-- no tumba el cobro ni el acceso. Deja un aviso y el admin la repite con admin_retry_commission. Si E3 también lo
-- redefine, debe conservar esta llamada
create or replace function public.order_paid_effects(p_order uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  begin
    perform public.commission_accrue_for_order(p_order);
  exception when others then
    perform public.commission_failure_alert(p_order, 'accrual', sqlstate);
  end;
end;
$$;

-- on_course_order_reversed de B2 estaba vacío. Se llama una sola vez por orden revertida que llegó a pagarse, con
-- el acceso ya quitado, dentro de la transacción de reverse_course_order. Sin comisión no hace nada. NO traga el
-- error. Si la reversa falla, sube, se deshace la devolución entera y Stripe reintenta el aviso. Dejar la orden
-- devuelta y la comisión viva sería pagar una comisión de dinero que ya se devolvió. Si E3 también lo redefine, debe
-- conservar esta llamada y no atrapar el error
create or replace function public.on_course_order_reversed(p_order uuid, p_reason text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.commission_reverse_for_order(p_order, p_reason);
end;
$$;

-- ===================================================================== Lecturas del admin
create or replace function public.admin_list_commission_balances()
returns table (
  promoter_id uuid, alias text, email text, active boolean, direct_pct numeric, second_pct numeric,
  available_mxn numeric, pending_mxn numeric, paid_mxn numeric, balance_mxn numeric
)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
begin
  perform public.course_admin_gate();
  return query
    select p.user_id, pr.alias::text, u.email::text, public.is_active_promoter(p.user_id),
      p.direct_pct::numeric, p.second_pct::numeric,
      coalesce(b.available_mxn + b.reversed_mxn, 0)::numeric, coalesce(b.pending_mxn, 0)::numeric,
      coalesce(b.paid_mxn, 0)::numeric, coalesce(b.balance_mxn, 0)::numeric
    from public.promoters p
    left join public.commission_balance_rows(now()) b on b.promoter_id = p.user_id
    left join public.profiles pr on pr.id = p.user_id
    left join auth.users u on u.id = p.user_id
    order by coalesce(b.balance_mxn, 0) desc, pr.alias, p.user_id;
end;
$$;

create or replace function public.admin_list_commission_ledger(
  p_promoter uuid default null, p_limit integer default 50, p_offset integer default 0
) returns table (
  id bigint, kind text, promoter_id uuid, alias text, order_id uuid, level text, pct numeric, base_mxn numeric,
  amount_mxn numeric, available_at timestamptz, reason text, cut_id uuid, reference text, created_at timestamptz,
  total bigint
)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
declare
  v_limit integer := least(greatest(coalesce(p_limit, 50), 1), 100);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
begin
  perform public.course_admin_gate();
  return query
    select l.id, l.kind, l.promoter_id, pr.alias::text, l.order_id, l.level, l.pct::numeric, l.base_mxn::numeric,
      l.amount_mxn::numeric, l.available_at, l.reason, l.cut_id, l.reference, l.created_at, count(*) over ()
    from public.commission_ledger l
    left join public.profiles pr on pr.id = l.promoter_id
    where p_promoter is null or l.promoter_id = p_promoter
    order by l.id desc
    limit v_limit offset v_offset;
end;
$$;

create or replace function public.admin_list_commission_skips(p_limit integer default 50, p_offset integer default 0)
returns table (
  order_id uuid, promoter_id uuid, alias text, reason text, created_at timestamptz, total bigint
)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
declare
  v_limit integer := least(greatest(coalesce(p_limit, 50), 1), 100);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
begin
  perform public.course_admin_gate();
  return query
    select k.order_id, k.promoter_id, pr.alias::text, k.reason, k.created_at, count(*) over ()
    from public.commission_skips k
    left join public.profiles pr on pr.id = k.promoter_id
    order by k.created_at desc, k.order_id
    limit v_limit offset v_offset;
end;
$$;

create or replace function public.admin_list_commission_cuts()
returns table (
  id uuid, month date, cutoff_at timestamptz, status text, promoters bigint, payable_mxn numeric,
  paid_mxn numeric, created_at timestamptz, closed_at timestamptz
)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
begin
  perform public.course_admin_gate();
  return query
    select c.id, c.month, c.cutoff_at, c.status,
      (select count(*) from public.commission_cut_lines s where s.cut_id = c.id and s.payable_mxn > 0),
      coalesce((select sum(s.payable_mxn) from public.commission_cut_lines s where s.cut_id = c.id), 0)::numeric,
      coalesce((select -sum(l.amount_mxn) from public.commission_ledger l
        where l.kind = 'payout' and l.cut_id = c.id), 0)::numeric,
      c.created_at, c.closed_at
    from public.commission_cuts c
    order by c.month desc;
end;
$$;

create or replace function public.admin_commission_cut_lines(p_cut uuid)
returns table (
  promoter_id uuid, alias text, email text, accrued_mxn numeric, reversed_mxn numeric, previous_paid_mxn numeric,
  balance_mxn numeric, payable_mxn numeric, paid_mxn numeric, reference text, paid_at timestamptz
)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
begin
  perform public.course_admin_gate();
  return query
    select s.promoter_id, pr.alias::text, u.email::text, s.accrued_mxn::numeric, s.reversed_mxn::numeric,
      s.previous_paid_mxn::numeric, s.balance_mxn::numeric, s.payable_mxn::numeric,
      coalesce(-l.amount_mxn, 0)::numeric, l.reference, l.created_at
    from public.commission_cut_lines s
    left join public.profiles pr on pr.id = s.promoter_id
    left join auth.users u on u.id = s.promoter_id
    left join public.commission_ledger l on l.kind = 'payout' and l.cut_id = s.cut_id and l.promoter_id = s.promoter_id
    where s.cut_id = p_cut
    order by s.payable_mxn desc, pr.alias, s.promoter_id;
end;
$$;

-- ===================================================================== Escrituras del admin
-- Arma el borrador del corte de un mes (el primer día del mes, que ya debe haber cerrado). Si ya hay un borrador de ese
-- mes lo vuelve a calcular. Si ya está cerrado lo devuelve tal cual. Un corte nuevo pide que el anterior esté pagado y
-- que no haya uno de un mes posterior. Devuelve cut_id, month, status, cutoff_at, promoters y payable_total
create or replace function public.admin_commission_cut_draft(p_month date) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_cut public.commission_cuts%rowtype;
  v_tz text;
  v_cutoff timestamptz;
  v_promoters integer;
  v_total numeric;
begin
  perform public.course_admin_gate();
  if p_month is null or p_month <> date_trunc('month', p_month)::date then
    raise exception 'El mes debe ser el primer día del mes' using errcode = '22023';
  end if;
  v_tz := public.commission_settings() ->> 'timezone';
  v_cutoff := ((p_month + interval '1 month')::timestamp) at time zone v_tz;
  if v_cutoff > now() then
    raise exception 'Ese mes todavía no cierra' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtext('studiare.commission_cut'));
  select * into v_cut from public.commission_cuts where month = p_month for update;
  if found then
    if v_cut.status <> 'draft' then
      return jsonb_build_object('cut_id', v_cut.id, 'month', v_cut.month, 'status', v_cut.status,
        'cutoff_at', v_cut.cutoff_at, 'refreshed', false);
    end if;
  else
    if exists (select 1 from public.commission_cuts c where c.month > p_month) then
      raise exception 'Ya hay un corte de un mes posterior' using errcode = '22023';
    end if;
  end if;
  if exists (select 1 from public.commission_cuts c where c.month < p_month and c.status not in ('paid', 'abandoned')) then
    raise exception 'Primero termina el corte anterior, cierra y paga todos sus pagos, o dalo por terminado' using errcode = '22023';
  end if;
  if v_cut.id is null then
    insert into public.commission_cuts (month, cutoff_at, created_by) values (p_month, v_cutoff, auth.uid())
      returning * into v_cut;
  else
    update public.commission_cuts set drafted_at = now() where id = v_cut.id;
    delete from public.commission_cut_lines where cut_id = v_cut.id;
  end if;
  insert into public.commission_cut_lines (
    cut_id, promoter_id, accrued_mxn, reversed_mxn, previous_paid_mxn, balance_mxn, payable_mxn
  ) select v_cut.id, r.promoter_id, r.accrued_mxn, r.reversed_mxn, r.previous_paid_mxn, r.balance_mxn, r.payable_mxn
    from public.commission_cut_rows(v_cut.cutoff_at) r;
  select count(*) filter (where s.payable_mxn > 0), coalesce(sum(s.payable_mxn), 0)
    into v_promoters, v_total from public.commission_cut_lines s where s.cut_id = v_cut.id;
  perform public.log_course_action('commission_cut_drafted', null, v_cut.id::text,
    jsonb_build_object('month', v_cut.month, 'promoters', v_promoters, 'payable_total', v_total));
  return jsonb_build_object('cut_id', v_cut.id, 'month', v_cut.month, 'status', 'draft',
    'cutoff_at', v_cut.cutoff_at, 'promoters', v_promoters, 'payable_total', v_total, 'refreshed', true);
end;
$$;

-- Cierra el borrador. Desde ahí nada del corte cambia. Si el libro se movió después de armarlo (una reversa que llegó),
-- no cierra, y hay que armarlo otra vez. Un corte sin nada que pagar queda pagado de una vez
create or replace function public.admin_close_commission_cut(p_cut uuid) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_cut public.commission_cuts%rowtype;
  v_promoters integer;
  v_total numeric;
  v_missing text;
begin
  perform public.course_admin_gate();
  perform pg_advisory_xact_lock(hashtext('studiare.commission_cut'));
  select * into v_cut from public.commission_cuts where id = p_cut for update;
  if not found then
    raise exception 'Ese corte no existe' using errcode = '22023';
  end if;
  if v_cut.status <> 'draft' then
    raise exception 'Ese corte ya está cerrado' using errcode = '22023';
  end if;
  if exists (
    select 1
    from (select * from public.commission_cut_lines s where s.cut_id = p_cut) s
    full join public.commission_cut_rows(v_cut.cutoff_at) c on c.promoter_id = s.promoter_id
    where row(s.accrued_mxn, s.reversed_mxn, s.previous_paid_mxn, s.balance_mxn, s.payable_mxn)
      is distinct from row(c.accrued_mxn, c.reversed_mxn, c.previous_paid_mxn, c.balance_mxn, c.payable_mxn)
  ) then
    raise exception 'El libro cambió después de armar el borrador. Vuelve a armarlo y revísalo' using errcode = '22023';
  end if;
  -- Respaldo de la reversa. Una comisión de una orden que B2 ya revirtió y que no tiene su reversa no se cierra en un corte
  select string_agg(distinct a.order_id::text, ', ') into v_missing
    from public.commission_ledger a
    join public.course_order_reversals rv on rv.order_id = a.order_id
    where a.kind = 'accrual'
      and not exists (select 1 from public.commission_ledger r where r.kind = 'reversal' and r.reverses_id = a.id);
  if v_missing is not null then
    raise exception 'Hay comisiones de órdenes devueltas sin su reversa. Repite cada una con la acción de reintento. Órdenes: %',
      v_missing using errcode = '22023';
  end if;
  update public.commission_cuts set status = 'closed', closed_by = auth.uid(), closed_at = now() where id = p_cut;
  select count(*) filter (where s.payable_mxn > 0), coalesce(sum(s.payable_mxn), 0)
    into v_promoters, v_total from public.commission_cut_lines s where s.cut_id = p_cut;
  if v_promoters = 0 then
    update public.commission_cuts set status = 'paid', paid_at = now() where id = p_cut;
  end if;
  perform public.log_course_action('commission_cut_closed', null, p_cut::text,
    jsonb_build_object('month', v_cut.month, 'promoters', v_promoters, 'payable_total', v_total));
  return jsonb_build_object('cut_id', p_cut, 'status', case when v_promoters = 0 then 'paid' else 'closed' end,
    'promoters', v_promoters, 'payable_total', v_total);
end;
$$;

-- Registra el pago por transferencia de un promotor en un corte cerrado, una sola vez. Escribe un renglón negativo en
-- el libro con la referencia que dio el banco. Cuando se pagan todos, el corte pasa a pagado. Devuelve el id del renglón
create or replace function public.admin_record_commission_payout(p_cut uuid, p_promoter uuid, p_reference text)
returns bigint
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_cut public.commission_cuts%rowtype;
  v_line public.commission_cut_lines%rowtype;
  v_ref text := btrim(coalesce(p_reference, ''));
  v_id bigint;
begin
  perform public.course_admin_gate();
  if char_length(v_ref) not between 1 and 120 then
    raise exception 'Escribe la referencia de la transferencia, de 1 a 120 caracteres' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtext('studiare.commission_cut'));
  select * into v_cut from public.commission_cuts where id = p_cut for update;
  if not found then
    raise exception 'Ese corte no existe' using errcode = '22023';
  end if;
  if v_cut.status = 'draft' then
    raise exception 'Cierra el corte antes de registrar pagos' using errcode = '22023';
  end if;
  if v_cut.status = 'abandoned' then
    raise exception 'Ese corte se dio por terminado. Lo no pagado va en el corte siguiente' using errcode = '22023';
  end if;
  if exists (select 1 from public.commission_cuts c where c.month > v_cut.month) then
    raise exception 'Ya hay un corte posterior. Los pagos se registran en el último corte' using errcode = '22023';
  end if;
  select * into v_line from public.commission_cut_lines where cut_id = p_cut and promoter_id = p_promoter;
  if not found or v_line.payable_mxn <= 0 then
    raise exception 'Ese promotor no tiene nada que pagar en este corte' using errcode = '22023';
  end if;
  if exists (select 1 from public.commission_ledger l
      where l.kind = 'payout' and l.cut_id = p_cut and l.promoter_id = p_promoter) then
    raise exception 'Ese pago ya está registrado' using errcode = '22023';
  end if;
  insert into public.commission_ledger (kind, promoter_id, amount_mxn, cut_id, reference)
    values ('payout', p_promoter, -v_line.payable_mxn, p_cut, v_ref)
    returning id into v_id;
  if not exists (
    select 1 from public.commission_cut_lines s
    where s.cut_id = p_cut and s.payable_mxn > 0 and not exists (
      select 1 from public.commission_ledger l
      where l.kind = 'payout' and l.cut_id = s.cut_id and l.promoter_id = s.promoter_id)
  ) then
    update public.commission_cuts set status = 'paid', paid_at = now() where id = p_cut and status = 'closed';
  end if;
  perform public.log_course_action('commission_payout_recorded', p_promoter, p_cut::text,
    jsonb_build_object('month', v_cut.month, 'amount_mxn', v_line.payable_mxn, 'ledger_id', v_id));
  return v_id;
end;
$$;

-- Da por terminado un corte cerrado que no se pudo pagar completo (un banco que rechazó, un promotor sin cuenta). Pide
-- una nota y deja la bitácora. Los renglones sin pago quedan sin pagar y pasan solos al corte siguiente, porque cada
-- corte suma todo el libro. No escribe nada en el libro. Después de esto no se registran pagos en ese corte
create or replace function public.admin_abandon_commission_cut(p_cut uuid, p_note text) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_cut public.commission_cuts%rowtype;
  v_note text := btrim(coalesce(p_note, ''));
  v_unpaid integer;
  v_amount numeric;
begin
  perform public.course_admin_gate();
  if char_length(v_note) not between 3 and 500 then
    raise exception 'Escribe una nota de 3 a 500 caracteres' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtext('studiare.commission_cut'));
  select * into v_cut from public.commission_cuts where id = p_cut for update;
  if not found then
    raise exception 'Ese corte no existe' using errcode = '22023';
  end if;
  if v_cut.status <> 'closed' then
    raise exception 'Solo un corte cerrado y sin terminar se da por terminado' using errcode = '22023';
  end if;
  select count(*), coalesce(sum(s.payable_mxn), 0) into v_unpaid, v_amount
    from public.commission_cut_lines s
    where s.cut_id = p_cut and s.payable_mxn > 0 and not exists (
      select 1 from public.commission_ledger l
      where l.kind = 'payout' and l.cut_id = s.cut_id and l.promoter_id = s.promoter_id);
  update public.commission_cuts
    set status = 'abandoned', abandoned_at = now(), abandoned_by = auth.uid(), abandon_note = v_note
    where id = p_cut;
  perform public.log_course_action('commission_cut_abandoned', null, p_cut::text,
    jsonb_build_object('month', v_cut.month, 'unpaid_promoters', v_unpaid, 'unpaid_mxn', v_amount, 'note', v_note));
  return jsonb_build_object('cut_id', p_cut, 'status', 'abandoned', 'unpaid_promoters', v_unpaid, 'unpaid_mxn', v_amount);
end;
$$;

-- Repite el alta y la reversa de la comisión de una orden. Sirve cuando el pago dejó el aviso commission_failed. Idempotente.
-- Si la orden ya está revertida (hay renglón en course_order_reversals) escribe también la reversa. Devuelve cuántos
-- renglones agregó. Si algo falla, el error sube
create or replace function public.admin_retry_commission(p_order uuid) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_reason text;
  v_before integer;
  v_after integer;
begin
  perform public.course_admin_gate();
  if p_order is null or not exists (select 1 from public.orders o where o.id = p_order) then
    raise exception 'Esa orden no existe' using errcode = '22023';
  end if;
  select count(*) into v_before from public.commission_ledger l where l.order_id = p_order;
  perform public.commission_accrue_for_order(p_order);
  select rv.reason into v_reason from public.course_order_reversals rv where rv.order_id = p_order;
  if v_reason is not null then
    perform public.commission_reverse_for_order(p_order, v_reason);
  end if;
  select count(*) into v_after from public.commission_ledger l where l.order_id = p_order;
  perform public.log_course_action('commission_retried', null, p_order::text,
    jsonb_build_object('rows_added', v_after - v_before));
  return jsonb_build_object('order_id', p_order, 'rows_added', v_after - v_before, 'reversed', v_reason is not null);
end;
$$;

-- ===================================================================== Relleno hacia atrás
-- Las órdenes pagadas que no tienen comisión ni marca (el enganche de pago no existía o falló). Se evalúan con el porcentaje
-- y la vigencia del promotor de hoy y con available_at contado desde la fecha del pago. Es la mejor información que queda.
-- Idempotente. Una orden que falla deja su aviso y no frena a las demás
do $$
declare
  r record;
begin
  for r in
    select o.id from public.orders o
    where o.paid_at is not null and o.status in ('paid', 'disputed')
      and not exists (select 1 from public.commission_ledger l where l.kind = 'accrual' and l.order_id = o.id)
      and not exists (select 1 from public.commission_skips k where k.order_id = o.id)
    order by o.paid_at, o.id
  loop
    begin
      perform public.commission_accrue_for_order(r.id);
    exception when others then
      perform public.commission_failure_alert(r.id, 'backfill', sqlstate);
    end;
  end loop;
end $$;

-- ===================================================================== Permisos de las funciones
-- Internas. Nadie las ejecuta por la API
revoke all on function public.commission_settings() from public, anon, authenticated, service_role;
revoke all on function public.commission_append_only() from public, anon, authenticated, service_role;
revoke all on function public.commission_cuts_guard() from public, anon, authenticated, service_role;
revoke all on function public.commission_cut_lines_guard() from public, anon, authenticated, service_role;
revoke all on function public.commission_email_key(text) from public, anon, authenticated, service_role;
revoke all on function public.commission_failure_alert(uuid, text, text) from public, anon, authenticated, service_role;
revoke all on function public.commission_balance_rows(timestamptz) from public, anon, authenticated, service_role;
revoke all on function public.commission_cut_rows(timestamptz) from public, anon, authenticated, service_role;
revoke all on function public.commission_accrue_for_order(uuid) from public, anon, authenticated, service_role;
revoke all on function public.commission_reverse_for_order(uuid, text) from public, anon, authenticated, service_role;
-- Del servidor
revoke all on function public.commission_reverse_by_intent(text, text) from public, anon, authenticated, service_role;
grant execute on function public.commission_reverse_by_intent(text, text) to service_role;
revoke all on function public.order_paid_effects(uuid) from public, anon, authenticated, service_role;
revoke all on function public.on_course_order_reversed(uuid, text) from public, anon, authenticated, service_role;
-- Del admin. Cualquier sesión iniciada las ejecuta, pero ellas piden is_admin() y el dispositivo activo
revoke all on function public.admin_list_commission_balances() from public, anon, authenticated, service_role;
grant execute on function public.admin_list_commission_balances() to authenticated;
revoke all on function public.admin_list_commission_ledger(uuid, integer, integer)
  from public, anon, authenticated, service_role;
grant execute on function public.admin_list_commission_ledger(uuid, integer, integer) to authenticated;
revoke all on function public.admin_list_commission_skips(integer, integer) from public, anon, authenticated, service_role;
grant execute on function public.admin_list_commission_skips(integer, integer) to authenticated;
revoke all on function public.admin_list_commission_cuts() from public, anon, authenticated, service_role;
grant execute on function public.admin_list_commission_cuts() to authenticated;
revoke all on function public.admin_commission_cut_lines(uuid) from public, anon, authenticated, service_role;
grant execute on function public.admin_commission_cut_lines(uuid) to authenticated;
revoke all on function public.admin_commission_cut_draft(date) from public, anon, authenticated, service_role;
grant execute on function public.admin_commission_cut_draft(date) to authenticated;
revoke all on function public.admin_close_commission_cut(uuid) from public, anon, authenticated, service_role;
grant execute on function public.admin_close_commission_cut(uuid) to authenticated;
revoke all on function public.admin_abandon_commission_cut(uuid, text) from public, anon, authenticated, service_role;
grant execute on function public.admin_abandon_commission_cut(uuid, text) to authenticated;
revoke all on function public.admin_retry_commission(uuid) from public, anon, authenticated, service_role;
grant execute on function public.admin_retry_commission(uuid) to authenticated;
revoke all on function public.admin_record_commission_payout(uuid, uuid, text)
  from public, anon, authenticated, service_role;
grant execute on function public.admin_record_commission_payout(uuid, uuid, text) to authenticated;

-- Comprobación
select
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and (p.proname like 'commission\_%' or p.proname like 'admin\_%commission%')) as funciones_de_comisiones,
  has_table_privilege('authenticated', 'public.commission_ledger', 'select,insert,update,delete')
    or has_table_privilege('service_role', 'public.commission_ledger', 'select,insert,update,delete')
    as la_api_toca_el_libro,
  has_function_privilege('authenticated', 'public.commission_accrue_for_order(uuid)', 'execute') as la_api_acredita;
