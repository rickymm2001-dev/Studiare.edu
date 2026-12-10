-- B2 de pregrado. Devoluciones y contracargos de cursos (docs/PLAN_PREGRADO.md, B2 y 4.5).
--
-- Qué agrega
--   - course_refund_eligibility(orden). UNA sola función que dice si una orden puede pedir devolución y por qué no.
--     La usan la solicitud del alumno, la lista del alumno y la del admin. Ninguna otra regla vive en otro lado
--   - course_refund_requests y su bitácora course_refund_events. Una solicitud por orden, con estados que solo
--     avanzan y cada cambio de estado deja un renglón en la bitácora, que no se edita ni se borra
--   - request_course_refund, my_course_refunds. Lo que ve y hace el alumno
--   - admin_resolve_course_refund (aprobar o rechazar), admin_open_course_refund (solicitud fuera de regla, con
--     motivo, marcada como excepción), admin_begin_course_refund y admin_record_course_refund (los dos pasos
--     que rodean la llamada a Stripe de la Edge Function course-refund), admin_complete_course_refund_transfer
--     (el reembolso por transferencia), admin_course_refund_queue, admin_find_course_orders
--   - order_incident_resolutions, admin_money_incidents, admin_resolve_money_incident. Devolver el dinero que
--     cayó en una orden cerrada (paid_after_close) o un cobro repetido (duplicate_payment) sin tocar ningún
--     acceso. order_incidents solo se agrega, así que "resuelto" es un renglón nuevo en otra tabla
--   - order_disputes y record_course_dispute. Contracargo abierto (aviso al admin, acceso intacto), ganado (la
--     orden regresa a pagada, el acceso sigue) y perdido (queda en la bitácora, lo demás lo hace
--     reverse_course_order de B1)
--   - order_reversed_effects (el enganche de B1) con lo de B2 y on_course_order_reversed, el ÚNICO punto donde E2
--     (reversa de comisión) y E3 (reversa de créditos) se enganchan. Hoy no hace nada
--
-- Una sola vía para quitar el acceso. Aprobar una solicitud NO mueve el acceso. El acceso se quita solo con
-- reverse_course_order (B1), que llama revoke_for_order. La llama el webhook cuando Stripe confirma el
-- reembolso, la disputa perdida, o admin_complete_course_refund_transfer cuando el admin registra que ya
-- transfirió. Nada más en este archivo escribe access_grants
--
-- Nunca se reembolsa dos veces. Una solicitud solo pasa a refunding desde approved, el reembolso es total y la
-- llave de idempotencia sale de la orden y del número de intento fallido (course-refund-<orden>-<n>), y Stripe
-- rechaza reembolsar de más un cobro ya devuelto. Un reintento tras un fallo de verdad usa el número siguiente
--
-- Reglas de la política pública (src/i18n/legalDocs.ts, "Devolución completa en 7 días")
--   - Plazo en días naturales contados desde el pago, en la zona horaria de platform_settings. El día del pago es
--     el día 0. Con 7 días, el día 7 entra y el día 8 no
--   - Menos del 10 % visto del contenido que cubre la orden. Con 10 % exacto ya no. Los dos números y la zona
--     viven en platform_settings, clave course_refunds, y el admin los cambia sin tocar código
--   - Cómo se mide el visto. Segundos vistos (lesson_progress, topados por la duración de cada parte) sobre la
--     duración total de las clases de video que cubre la orden (la de lesson_assets y, si falta, la de la clase)
--   - Sin duración registrada. Una clase con video cuya duración no se conoce no se puede medir. Nada se niega
--     por eso. La solicitud se acepta y queda en revisión manual (review_reasons trae no_duration), y solo se
--     niega por porcentaje si TODAS las clases con video tienen duración. Lo mismo si la orden no cubre ningún
--     video con progreso (por ejemplo una clase con video de YouTube, que no reporta progreso)
--   - Un archivo de clase descargado (lesson_file_count) no niega la devolución. La deja en revisión manual
--     (files_downloaded) y el admin necesita escribir una nota para aprobarla
--   - Una solicitud en revisión manual y una excepción se aprueban solo con motivo escrito
--   - Pagos con OXXO. Stripe no reembolsa un pago de OXXO por su API (POR VERIFICAR en modo prueba, ver
--     docs/STRIPE.md). Al aprobar, la forma de devolver (payout) sale de manualTransferMethods de
--     platform_settings. Esas solicitudes quedan por transferencia y el admin registra la referencia de su
--     transferencia, y solo entonces se quita el acceso. Los datos bancarios del alumno nunca se guardan aquí
--
-- Pendientes que este archivo cierra de B1. Una disputa ganada regresa la orden a pagada (orders_guard permite
-- disputed a paid solo desde record_course_dispute). Los incidentes de dinero fuera de lugar se devuelven desde
-- el panel
--
-- Redefine orders_guard (de F1) para esa única transición nueva y order_reversed_effects (el enganche vacío de
-- B1). Es idempotente. Se corre después de 20261216000001_course_store.sql

-- ===================================================================== Ajuste
-- Los números de la política. El texto legal dice lo mismo que estos valores y el admin los cambia aquí
insert into public.platform_settings (key, value)
  values ('course_refunds', '{"windowDays": 7, "maxWatchedPercent": 10, "timezone": "America/Mexico_City", "manualTransferMethods": ["oxxo"], "refundingStaleDays": 3}'::jsonb)
  on conflict (key) do nothing;

-- ===================================================================== Disputas
-- Cada aviso de disputa de una orden. Solo se agrega. Sin llave foránea, como order_incidents
create table if not exists public.order_disputes (
  id bigint generated always as identity primary key,
  order_id uuid not null,
  dispute_id text not null check (char_length(dispute_id) between 1 and 255),
  kind text not null,
  detail jsonb not null default '{}'::jsonb
    check (jsonb_typeof(detail) = 'object' and char_length(detail::text) <= 2000),
  created_at timestamptz not null default now()
);
-- opened (abierta), won (ganada), lost (perdida), closed (cerrada sin perder, warning_closed o prevented) y
-- partial_lost (perdida por un monto menor al cobro). Se reaplica aquí para bases donde la tabla ya existía
alter table public.order_disputes drop constraint if exists order_disputes_kind_check;
alter table public.order_disputes add constraint order_disputes_kind_check
  check (kind in ('opened', 'won', 'lost', 'closed', 'partial_lost'));
create unique index if not exists order_disputes_one_per_kind on public.order_disputes (order_id, dispute_id, kind);

create or replace function public.course_refund_log_append_only() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  raise exception 'Esta bitácora solo se agrega' using errcode = '42501';
end;
$$;
drop trigger if exists order_disputes_append_only on public.order_disputes;
create trigger order_disputes_append_only before update or delete on public.order_disputes
  for each row execute function public.course_refund_log_append_only();
drop trigger if exists order_disputes_no_truncate on public.order_disputes;
create trigger order_disputes_no_truncate before truncate on public.order_disputes
  for each statement execute function public.course_refund_log_append_only();

-- ===================================================================== Solicitudes
create table if not exists public.course_refund_requests (
  id uuid primary key default gen_random_uuid(),
  -- Una solicitud por orden
  order_id uuid not null unique references public.orders (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  -- requested (en espera del admin), approved (aprobada, falta devolver), refunding (Stripe ya recibió el pedido),
  -- refunded (dinero devuelto y acceso quitado), rejected, void (la orden se revirtió por otra vía)
  status text not null default 'requested'
    check (status in ('requested', 'approved', 'refunding', 'refunded', 'rejected', 'void')),
  request_reason text not null check (char_length(btrim(request_reason)) between 3 and 1000),
  -- Quién la abrió. El alumno, o un admin cuando es una excepción
  requested_by uuid not null,
  is_exception boolean not null default false,
  manual_review boolean not null default false,
  review_reasons text[] not null default '{}',
  -- Lo que decía course_refund_eligibility al abrirla
  eligibility jsonb not null default '{}'::jsonb check (jsonb_typeof(eligibility) = 'object'),
  -- Cómo se devuelve. Se fija al aprobar. stripe es por la API de Stripe, transfer es a mano por transferencia
  payout text check (payout in ('stripe', 'transfer')),
  resolved_by uuid,
  resolved_at timestamptz,
  resolution_note text check (char_length(resolution_note) <= 1000),
  -- Intentos con Stripe que fallaron. De ahí sale el número de la llave de idempotencia
  attempts integer not null default 0 check (attempts >= 0),
  stripe_refund_id text check (stripe_refund_id ~ '^re_[A-Za-z0-9_]{5,200}$'),
  transfer_reference text check (char_length(transfer_reference) between 3 and 120),
  transferred_by uuid,
  transferred_at timestamptz,
  -- Lo último que pasó, para la bitácora
  last_event text not null default 'requested' check (last_event ~ '^[a-z_]{3,40}$'),
  last_actor uuid,
  last_note text check (char_length(last_note) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists course_refund_requests_open on public.course_refund_requests (created_at)
  where status in ('requested', 'approved', 'refunding');
create index if not exists course_refund_requests_user on public.course_refund_requests (user_id);

-- Bitácora de cada solicitud y de cada intento de devolver un incidente. Solo se agrega. Sin llaves foráneas, para
-- que borrar una cuenta no arrastre la evidencia
create table if not exists public.course_refund_events (
  id bigint generated always as identity primary key,
  request_id uuid,
  incident_id bigint,
  order_id uuid not null,
  kind text not null check (kind ~ '^[a-z_]{3,40}$'),
  actor uuid,
  note text check (char_length(note) <= 1000),
  detail jsonb not null default '{}'::jsonb
    check (jsonb_typeof(detail) = 'object' and char_length(detail::text) <= 2000),
  created_at timestamptz not null default now(),
  check (request_id is not null or incident_id is not null)
);
create index if not exists course_refund_events_request on public.course_refund_events (request_id) where request_id is not null;
create index if not exists course_refund_events_incident on public.course_refund_events (incident_id) where incident_id is not null;
drop trigger if exists course_refund_events_append_only on public.course_refund_events;
create trigger course_refund_events_append_only before update or delete on public.course_refund_events
  for each row execute function public.course_refund_log_append_only();
drop trigger if exists course_refund_events_no_truncate on public.course_refund_events;
create trigger course_refund_events_no_truncate before truncate on public.course_refund_events
  for each statement execute function public.course_refund_log_append_only();

-- Un incidente de dinero devuelto o descartado. Un renglón por incidente, que solo se agrega
create table if not exists public.order_incident_resolutions (
  incident_id bigint primary key,
  order_id uuid not null,
  kind text not null check (kind in ('refunded', 'dismissed')),
  stripe_refund_id text check (stripe_refund_id ~ '^re_[A-Za-z0-9_]{5,200}$'),
  note text check (char_length(note) <= 1000),
  resolved_by uuid not null,
  resolved_at timestamptz not null default now(),
  check (kind <> 'dismissed' or char_length(btrim(coalesce(note, ''))) >= 3)
);
drop trigger if exists order_incident_resolutions_append_only on public.order_incident_resolutions;
create trigger order_incident_resolutions_append_only before update or delete on public.order_incident_resolutions
  for each row execute function public.course_refund_log_append_only();
drop trigger if exists order_incident_resolutions_no_truncate on public.order_incident_resolutions;
create trigger order_incident_resolutions_no_truncate before truncate on public.order_incident_resolutions
  for each statement execute function public.course_refund_log_append_only();

-- Cada orden revertida (reembolso o contracargo) queda una vez, y esa vez se llama a on_course_order_reversed
create table if not exists public.course_order_reversals (
  order_id uuid primary key,
  reason text not null check (reason in ('refund', 'chargeback')),
  created_at timestamptz not null default now()
);
drop trigger if exists course_order_reversals_append_only on public.course_order_reversals;
create trigger course_order_reversals_append_only before update or delete on public.course_order_reversals
  for each row execute function public.course_refund_log_append_only();
drop trigger if exists course_order_reversals_no_truncate on public.course_order_reversals;
create trigger course_order_reversals_no_truncate before truncate on public.course_order_reversals
  for each statement execute function public.course_refund_log_append_only();

-- Los estados de una solicitud solo avanzan, y lo que la fija no cambia
create or replace function public.course_refund_requests_guard() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if tg_op = 'DELETE' then
    if coalesce(current_setting('app.erasing_user', true), '') = old.user_id::text
       or not exists (select 1 from auth.users where id = old.user_id) then
      return old;
    end if;
    raise exception 'Las solicitudes de devolución no se borran' using errcode = '42501';
  end if;
  if tg_op = 'INSERT' then
    if new.status <> 'requested' or new.payout is not null or new.resolved_by is not null
       or new.resolved_at is not null or new.resolution_note is not null or new.attempts <> 0
       or new.stripe_refund_id is not null or new.transfer_reference is not null then
      raise exception 'Una solicitud nace en espera' using errcode = '42501';
    end if;
    new.created_at := now();
    new.updated_at := now();
    return new;
  end if;
  if (new.id, new.order_id, new.user_id, new.request_reason, new.requested_by, new.eligibility, new.created_at)
     is distinct from (old.id, old.order_id, old.user_id, old.request_reason, old.requested_by, old.eligibility, old.created_at) then
    raise exception 'Lo que fija una solicitud no cambia' using errcode = '42501';
  end if;
  -- La marca de excepción y la revisión manual solo suben, y solo al aprobar (lo visto después de pedir)
  if (new.is_exception, new.manual_review, new.review_reasons)
     is distinct from (old.is_exception, old.manual_review, old.review_reasons)
     and not (old.status = 'requested' and new.status = 'approved'
       and (new.is_exception or not old.is_exception) and (new.manual_review or not old.manual_review)
       and new.review_reasons @> old.review_reasons) then
    raise exception 'Lo que fija una solicitud no cambia' using errcode = '42501';
  end if;
  -- Una rechazada solo la reabre un admin, con la nota en last_note y sin resolución. Las demás no cambian
  if old.status in ('refunded', 'void')
     or (old.status = 'rejected' and not (new.status = 'requested' and new.last_event = 'reopened'
       and char_length(btrim(coalesce(new.last_note, ''))) >= 3
       and new.resolved_by is null and new.resolved_at is null and new.resolution_note is null)) then
    raise exception 'Una solicitud terminada no cambia' using errcode = '42501';
  end if;
  if new.status is distinct from old.status and not (
    (old.status = 'requested' and new.status in ('approved', 'rejected', 'void'))
    or (old.status = 'rejected' and new.status = 'requested')
    or (old.status = 'approved' and new.status in ('refunding', 'refunded', 'void'))
    or (old.status = 'refunding' and new.status in ('approved', 'refunded', 'void'))
  ) then
    raise exception 'Una solicitud no puede pasar de % a %', old.status, new.status using errcode = '42501';
  end if;
  -- La resolución se escribe una vez, al aprobar o rechazar
  if (new.resolved_by, new.resolved_at, new.resolution_note)
     is distinct from (old.resolved_by, old.resolved_at, old.resolution_note)
     and not (old.status = 'requested' and new.status in ('approved', 'rejected'))
     and not (old.status = 'rejected' and new.status = 'requested') then
    raise exception 'La resolución de una solicitud no cambia' using errcode = '42501';
  end if;
  if old.status = 'requested' and new.status in ('approved', 'rejected') then
    if new.resolved_by is null or new.resolved_at is null then
      raise exception 'Falta quién y cuándo resolvió' using errcode = '42501';
    end if;
    if (new.status = 'rejected' or new.is_exception or new.manual_review)
       and char_length(btrim(coalesce(new.resolution_note, ''))) < 3 then
      raise exception 'Falta el motivo escrito' using errcode = '42501';
    end if;
    if new.status = 'approved' and new.payout is null then
      raise exception 'Falta la forma de devolver' using errcode = '42501';
    end if;
  end if;
  -- La forma de devolver se fija al aprobar y solo pasa de tarjeta a transferencia
  if new.payout is distinct from old.payout and not (
    (old.payout is null and old.status = 'requested' and new.status = 'approved')
    or (old.payout = 'stripe' and new.payout = 'transfer' and old.stripe_refund_id is null)
  ) then
    raise exception 'La forma de devolver no cambia así' using errcode = '42501';
  end if;
  if new.attempts < old.attempts then
    raise exception 'Los intentos no bajan' using errcode = '42501';
  end if;
  -- El reembolso de Stripe no cambia. Solo se suelta cuando Stripe dijo que ese reembolso falló: la solicitud
  -- vuelve a approved con un intento más y el siguiente reembolso usa otra llave
  if old.stripe_refund_id is not null and new.stripe_refund_id is distinct from old.stripe_refund_id
     and not (new.stripe_refund_id is null and old.status = 'refunding' and new.status = 'approved'
       and new.attempts = old.attempts + 1) then
    raise exception 'El reembolso de Stripe no cambia' using errcode = '42501';
  end if;
  if (new.transfer_reference, new.transferred_by, new.transferred_at)
     is distinct from (old.transfer_reference, old.transferred_by, old.transferred_at)
     and (old.transfer_reference is not null or new.status <> 'refunded' or new.payout <> 'transfer') then
    raise exception 'La transferencia se registra una vez, al cerrar la devolución' using errcode = '42501';
  end if;
  new.updated_at := now();
  return new;
end;
$$;
drop trigger if exists course_refund_requests_guard on public.course_refund_requests;
create trigger course_refund_requests_guard before insert or update or delete on public.course_refund_requests
  for each row execute function public.course_refund_requests_guard();

-- Cada alta y cada cambio deja un renglón en la bitácora. No hay forma de cambiar una solicitud sin que quede
create or replace function public.course_refund_requests_log() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into public.course_refund_events (request_id, order_id, kind, actor, note, detail)
  values (
    new.id, new.order_id,
    case when tg_op = 'INSERT' then 'requested' else new.last_event end,
    case when tg_op = 'INSERT' then new.requested_by else new.last_actor end,
    case when tg_op = 'INSERT' then new.request_reason else new.last_note end,
    jsonb_build_object('status', new.status, 'payout', new.payout)
  );
  return null;
end;
$$;
drop trigger if exists course_refund_requests_log on public.course_refund_requests;
create trigger course_refund_requests_log after insert or update on public.course_refund_requests
  for each row execute function public.course_refund_requests_log();

-- ===================================================================== Permisos de las tablas
alter table public.order_disputes enable row level security;
alter table public.course_refund_requests enable row level security;
alter table public.course_refund_events enable row level security;
alter table public.order_incident_resolutions enable row level security;
alter table public.course_order_reversals enable row level security;
revoke all on public.order_disputes from public, anon, authenticated, service_role;
revoke all on public.course_refund_requests from public, anon, authenticated, service_role;
revoke all on public.course_refund_events from public, anon, authenticated, service_role;
revoke all on public.order_incident_resolutions from public, anon, authenticated, service_role;
revoke all on public.course_order_reversals from public, anon, authenticated, service_role;
-- Solo el admin lee las tablas. El alumno ve su solicitud con my_course_refunds
grant select on public.order_disputes to authenticated;
grant select on public.course_refund_requests to authenticated;
grant select on public.course_refund_events to authenticated;
grant select on public.order_incident_resolutions to authenticated;
drop policy if exists order_disputes_select on public.order_disputes;
create policy order_disputes_select on public.order_disputes for select to authenticated using (public.is_admin());
drop policy if exists course_refund_requests_select on public.course_refund_requests;
create policy course_refund_requests_select on public.course_refund_requests for select to authenticated
  using (public.is_admin());
drop policy if exists course_refund_events_select on public.course_refund_events;
create policy course_refund_events_select on public.course_refund_events for select to authenticated
  using (public.is_admin());
drop policy if exists order_incident_resolutions_select on public.order_incident_resolutions;
create policy order_incident_resolutions_select on public.order_incident_resolutions for select to authenticated
  using (public.is_admin());

-- ===================================================================== orders_guard
-- La de F1 con una sola transición nueva. Una orden en disputa regresa a pagada, y solo desde
-- record_course_dispute, que marca la orden en app.dispute_won dentro de su transacción. Nadie más escribe orders
create or replace function public.orders_guard() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if tg_op = 'DELETE' then
    if coalesce(current_setting('app.erasing_user', true), '') = old.user_id::text
       or not exists (select 1 from auth.users where id = old.user_id) then
      return old;
    end if;
    raise exception 'Las órdenes no se borran' using errcode = '42501';
  end if;
  if tg_op = 'INSERT' then
    if new.list_price_mxn is distinct from (select amount_mxn from public.product_prices where id = new.price_id) then
      raise exception 'El precio de lista no es el del producto' using errcode = '22023';
    end if;
    -- Los meses de acceso salen del producto en este momento y nadie los pasa
    select p.access_months into new.access_months from public.products p where p.id = new.product_id;
    new.created_at := now();
    new.updated_at := now();
    return new;
  end if;
  if (new.id, new.user_id, new.product_id, new.price_id, new.list_price_mxn, new.credits_applied_mxn,
      new.charged_mxn, new.provider, new.created_at, new.access_months)
     is distinct from (old.id, old.user_id, old.product_id, old.price_id, old.list_price_mxn,
      old.credits_applied_mxn, old.charged_mxn, old.provider, old.created_at, old.access_months) then
    raise exception 'Lo que fija una orden no cambia' using errcode = '42501';
  end if;
  -- El estado solo avanza. pending a paid, expired, failed o canceled. Cualquiera de esos (y paid) a refunded
  -- o disputed, que son un hecho del dinero que llega aunque la orden se haya cerrado. Nada regresa, salvo una
  -- disputa ganada (disputed a paid, con su paid_at, solo desde record_course_dispute). paid_at se pone al pasar
  -- a paid y ya no cambia
  if new.status is distinct from old.status and not (
    (old.status = 'pending' and new.status in ('paid', 'expired', 'failed', 'canceled'))
    or (old.status in ('pending', 'paid', 'expired', 'failed', 'canceled')
        and new.status in ('refunded', 'disputed'))
    or (old.status = 'disputed' and new.status = 'paid' and old.paid_at is not null
        and coalesce(current_setting('app.dispute_won', true), '') = new.id::text)
  ) then
    raise exception 'La orden no puede pasar de % a %', old.status, new.status using errcode = '42501';
  end if;
  if new.paid_at is distinct from old.paid_at
     and (old.paid_at is not null or new.status <> 'paid' or old.status <> 'pending') then
    raise exception 'La fecha de pago se pone al pasar a paid y no cambia' using errcode = '42501';
  end if;
  new.updated_at := now();
  return new;
end;
$$;

-- ===================================================================== Ayudas internas
-- Los números de la política, validados. null si falta o está mal puesta, y entonces nada se ofrece
create or replace function public.course_refund_settings() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v jsonb;
  v_days integer;
  v_pct numeric;
  v_tz text;
  v_methods jsonb;
  v_stale integer := 3;
begin
  select s.value into v from public.platform_settings s where s.key = 'course_refunds';
  if v is null or jsonb_typeof(v) <> 'object' then
    return null;
  end if;
  begin
    v_days := (v ->> 'windowDays')::integer;
    v_pct := (v ->> 'maxWatchedPercent')::numeric;
  exception when others then
    return null;
  end;
  v_tz := v ->> 'timezone';
  if v_days is null or v_days < 0 or v_days > 365 or v_pct is null or v_pct <= 0 or v_pct > 100
     or v_tz is null or not exists (select 1 from pg_timezone_names n where n.name = v_tz) then
    return null;
  end if;
  v_methods := coalesce(v -> 'manualTransferMethods', '[]'::jsonb);
  if jsonb_typeof(v_methods) <> 'array' then
    v_methods := '[]'::jsonb;
  end if;
  -- Días que una solicitud puede llevar en refunding antes de resaltarse en la cola del admin
  begin
    v_stale := coalesce((v ->> 'refundingStaleDays')::integer, 3);
  exception when others then
    v_stale := 3;
  end;
  if v_stale < 1 or v_stale > 60 then
    v_stale := 3;
  end if;
  return jsonb_build_object('windowDays', v_days, 'maxWatchedPercent', v_pct, 'timezone', v_tz,
    'manualTransferMethods', v_methods, 'refundingStaleDays', v_stale);
end;
$$;

-- El admin con sesión y desde el dispositivo activo. Devuelve su id
create or replace function public.course_refund_require_admin() returns uuid
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null then
    raise exception 'Hace falta iniciar sesión' using errcode = '28000';
  end if;
  if not public.is_admin() then
    raise exception 'Solo un administrador maneja devoluciones' using errcode = '42501';
  end if;
  if not public.is_active_device() then
    raise exception 'Este dispositivo no es el activo de la cuenta' using errcode = '42501';
  end if;
  return auth.uid();
end;
$$;

-- Lo visto y lo que dura el contenido que cubre una orden. jsonb con
--   watched_seconds  segundos vistos, cada parte topada con su duración
--   total_seconds    duración de las clases con video y duración conocida
--   unknown_lessons  clases con video cuya duración no se conoce
--   files_downloaded archivos de esas clases que el alumno bajó (sin contar al equipo)
-- La duración de una clase es la suma de las partes de video si todas la traen y, si no, la de la clase. Los
-- segundos vistos nunca vienen del navegador sin tope: record_lesson_progress ya los acota (C1)
create or replace function public.course_order_watch_stats(p_order uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_watched numeric;
  v_total numeric;
  v_unknown integer;
  v_files bigint;
  v_youtube integer;
  v_noprog integer;
begin
  with o as (
    select ord.user_id, p.kind, p.lesson_id as p_lesson, p.block_id as p_block, p.subject_id as p_subject
    from public.orders ord join public.products p on p.id = ord.product_id
    where ord.id = p_order
  ),
  scope as (
    select l.id as lesson_id, nullif(l.duration_seconds, 0) as lesson_dur, o.user_id
    from o
    join public.lessons l on l.status <> 'draft'
    join public.blocks b on b.id = l.block_id and b.status <> 'draft'
    join public.subjects s on s.id = b.subject_id and s.status <> 'draft'
    where (o.kind = 'lesson' and l.id = o.p_lesson)
       or (o.kind = 'block' and b.id = o.p_block)
       or (o.kind = 'subject' and s.id = o.p_subject)
  ),
  parts as (
    select sc.lesson_id, sc.lesson_dur, nullif(a.duration_seconds, 0) as dur,
      coalesce(pr.watched_seconds, 0) as watched
    from scope sc
    join public.lesson_assets a on a.lesson_id = sc.lesson_id and a.kind = 'video' and a.bunny_video_id is not null
    left join public.lesson_progress pr
      on pr.user_id = sc.user_id and pr.lesson_id = a.lesson_id and pr.part = a.part
  ),
  per_lesson as (
    select lesson_id, max(lesson_dur) as lesson_dur, bool_and(dur is not null) as all_known,
      coalesce(sum(dur), 0) as sum_dur, sum(least(watched, coalesce(dur, watched))) as capped, sum(watched) as raw
    from parts group by lesson_id
  ),
  resolved as (
    select case when all_known then sum_dur when lesson_dur is not null then lesson_dur end as dur,
      case when all_known then capped when lesson_dur is not null then least(raw, lesson_dur) end as watched
    from per_lesson
  )
  select coalesce(sum(r.watched) filter (where r.dur is not null), 0), coalesce(sum(r.dur), 0),
    (count(*) filter (where r.dur is null))::integer
  into v_watched, v_total, v_unknown
  from resolved r;

  select coalesce(sum(public.lesson_file_count(o.user_id, l.id)), 0) into v_files
  from public.orders o
  join public.products p on p.id = o.product_id
  join public.lessons l on l.status <> 'draft'
  join public.blocks b on b.id = l.block_id and b.status <> 'draft'
  join public.subjects s on s.id = b.subject_id and s.status <> 'draft'
  where o.id = p_order
    and ((p.kind = 'lesson' and l.id = p.lesson_id) or (p.kind = 'block' and b.id = p.block_id)
      or (p.kind = 'subject' and s.id = p.subject_id));

  -- Clases de la orden cuyo video no es de Bunny (solo YouTube): no reportan progreso ni duración, así que no se
  -- pueden medir. Y clases con entregas de reproducción de un alumno (lesson_playback_log) pero sin un solo
  -- segundo de progreso. El progreso lo reporta el navegador y se puede bloquear, así que esa señal manda a revisión
  with o as (
    select ord.user_id, p.kind, p.lesson_id as p_lesson, p.block_id as p_block, p.subject_id as p_subject
    from public.orders ord join public.products p on p.id = ord.product_id
    where ord.id = p_order
  ),
  scope as (
    select l.id as lesson_id, o.user_id
    from o
    join public.lessons l on l.status <> 'draft'
    join public.blocks b on b.id = l.block_id and b.status <> 'draft'
    join public.subjects s on s.id = b.subject_id and s.status <> 'draft'
    where (o.kind = 'lesson' and l.id = o.p_lesson)
       or (o.kind = 'block' and b.id = o.p_block)
       or (o.kind = 'subject' and s.id = o.p_subject)
  )
  select
    (count(*) filter (where exists (select 1 from public.lesson_assets a where a.lesson_id = sc.lesson_id and a.kind = 'video')
      and not exists (select 1 from public.lesson_assets a where a.lesson_id = sc.lesson_id and a.kind = 'video'
        and a.bunny_video_id is not null)))::integer,
    (count(*) filter (where exists (select 1 from public.lesson_playback_log pl
        where pl.user_id = sc.user_id and pl.lesson_id = sc.lesson_id and not pl.staff)
      and coalesce((select sum(pr.watched_seconds) from public.lesson_progress pr
        where pr.user_id = sc.user_id and pr.lesson_id = sc.lesson_id), 0) = 0))::integer
  into v_youtube, v_noprog
  from scope sc;
  v_unknown := coalesce(v_unknown, 0) + coalesce(v_youtube, 0);

  return jsonb_build_object('watched_seconds', v_watched, 'total_seconds', v_total,
    'unknown_lessons', v_unknown, 'files_downloaded', v_files, 'playback_without_progress', coalesce(v_noprog, 0));
end;
$$;

-- ===================================================================== La elegibilidad
-- LA regla de la política, en un solo lugar. p_at es el momento en que se juzga (ahora, salvo en las pruebas).
-- Devuelve jsonb. Siempre trae eligible. Si es falso trae reason
--   not_found, not_configured, not_paid, disputed, outside_window, too_much_watched
-- Si es verdadero trae manual_review y review_reasons (files_downloaded, no_duration). Siempre que se pudo medir
-- trae days_since_paid, window_days, max_percent, watched_percent (null si no hay duración), watched_seconds,
-- total_seconds y files_downloaded, y deadline_on, el último día para pedirla (en la zona de platform_settings)
-- Solo el servidor y las funciones de este archivo la ejecutan
create or replace function public.course_refund_eligibility(p_order uuid, p_at timestamptz default now())
returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_order public.orders%rowtype;
  v_settings jsonb;
  v_stats jsonb;
  v_days integer;
  v_pct numeric;
  v_tz text;
  v_since integer;
  v_watched numeric;
  v_total numeric;
  v_unknown integer;
  v_files bigint;
  v_noprog integer;
  v_percent numeric;
  v_flags text[] := '{}';
  v_base jsonb;
begin
  select * into v_order from public.orders where id = p_order;
  if not found then
    return jsonb_build_object('eligible', false, 'reason', 'not_found');
  end if;
  v_settings := public.course_refund_settings();
  if v_settings is null then
    return jsonb_build_object('eligible', false, 'reason', 'not_configured');
  end if;
  if v_order.status = 'disputed' then
    return jsonb_build_object('eligible', false, 'reason', 'disputed');
  end if;
  if v_order.status <> 'paid' or v_order.paid_at is null then
    return jsonb_build_object('eligible', false, 'reason', 'not_paid');
  end if;
  v_tz := v_settings ->> 'timezone';
  v_days := (v_settings ->> 'windowDays')::integer;
  v_pct := (v_settings ->> 'maxWatchedPercent')::numeric;
  -- Días naturales entre el día del pago y el día en que se juzga, ambos en la zona de la plataforma
  v_since := (p_at at time zone v_tz)::date - (v_order.paid_at at time zone v_tz)::date;

  v_stats := public.course_order_watch_stats(p_order);
  v_watched := (v_stats ->> 'watched_seconds')::numeric;
  v_total := (v_stats ->> 'total_seconds')::numeric;
  v_unknown := (v_stats ->> 'unknown_lessons')::integer;
  v_files := (v_stats ->> 'files_downloaded')::bigint;
  v_noprog := coalesce((v_stats ->> 'playback_without_progress')::integer, 0);
  v_percent := case when v_total > 0 then round(100.0 * v_watched / v_total, 1) end;
  v_base := jsonb_build_object(
    'days_since_paid', v_since, 'window_days', v_days, 'max_percent', v_pct,
    'watched_percent', v_percent, 'watched_seconds', v_watched, 'total_seconds', v_total,
    'files_downloaded', v_files, 'playback_without_progress', v_noprog,
    'unknown_lessons', v_unknown,
    'deadline_on', ((v_order.paid_at at time zone v_tz)::date + v_days));

  if v_since > v_days then
    return v_base || jsonb_build_object('eligible', false, 'reason', 'outside_window');
  end if;
  -- Solo se niega por lo visto cuando TODAS las clases con video tienen duración. Con una sola desconocida no se
  -- sabe cuánto es el 10 %, y la solicitud pasa a revisión manual
  if v_unknown = 0 and v_total > 0 and v_watched * 100 >= v_pct * v_total then
    return v_base || jsonb_build_object('eligible', false, 'reason', 'too_much_watched');
  end if;
  if v_files > 0 then
    v_flags := array_append(v_flags, 'files_downloaded');
  end if;
  if v_unknown > 0 or v_total = 0 then
    v_flags := array_append(v_flags, 'no_duration');
  end if;
  if v_noprog > 0 then
    v_flags := array_append(v_flags, 'playback_without_progress');
  end if;
  return v_base || jsonb_build_object('eligible', true, 'reason', null,
    'manual_review', coalesce(array_length(v_flags, 1), 0) > 0, 'review_reasons', to_jsonb(v_flags));
end;
$$;

-- ===================================================================== Lo que hace el alumno
-- Pide la devolución de una orden suya. Con ok falso trae reason
--   not_found (no existe o no es suya), already_requested, o el motivo de course_refund_eligibility
-- Con ok verdadero trae request_id. Deja un aviso al admin. Con sesión y desde el dispositivo activo
create or replace function public.request_course_refund(p_order uuid, p_reason text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user uuid := auth.uid();
  v_reason text := btrim(coalesce(p_reason, ''));
  v_order public.orders%rowtype;
  v_elig jsonb;
  v_id uuid;
  v_flags text[];
begin
  if v_user is null then
    raise exception 'Hace falta iniciar sesión' using errcode = '28000';
  end if;
  if not public.is_active_device() then
    raise exception 'Este dispositivo no es el activo de la cuenta' using errcode = '42501';
  end if;
  if char_length(v_reason) < 3 or char_length(v_reason) > 1000 then
    raise exception 'Cuéntanos el motivo, de 3 a 1000 caracteres' using errcode = '22023';
  end if;
  -- Una orden ajena y una que no existe contestan igual, para no dejar adivinar ids
  select * into v_order from public.orders where id = p_order and user_id = v_user for no key update;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;
  if exists (select 1 from public.course_refund_requests q where q.order_id = p_order) then
    return jsonb_build_object('ok', false, 'reason', 'already_requested');
  end if;
  v_elig := public.course_refund_eligibility(p_order, now());
  if (v_elig ->> 'eligible')::boolean is not true then
    return jsonb_build_object('ok', false, 'reason', coalesce(v_elig ->> 'reason', 'not_paid'));
  end if;
  select coalesce(array_agg(x), '{}') into v_flags from jsonb_array_elements_text(v_elig -> 'review_reasons') as t(x);
  insert into public.course_refund_requests (
    order_id, user_id, request_reason, requested_by, is_exception, manual_review, review_reasons, eligibility,
    last_event, last_actor
  ) values (
    p_order, v_user, v_reason, v_user, false, (v_elig ->> 'manual_review')::boolean, v_flags, v_elig,
    'requested', v_user
  ) returning id into v_id;
  perform public.raise_admin_alert('course_refund_requested', v_user, jsonb_build_object(
    'order_id', p_order, 'request_id', v_id, 'manual_review', (v_elig ->> 'manual_review')::boolean), 0);
  return jsonb_build_object('ok', true, 'request_id', v_id);
end;
$$;

-- Las compras pagadas del alumno con lo que puede hacer con cada una. can_request y reason salen de
-- course_refund_eligibility, la misma regla que usa request_course_refund. Sin cifras de lo visto
create or replace function public.my_course_refunds()
returns table (
  order_id uuid, title text, charged_mxn numeric, paid_at timestamptz, order_status text, request_id uuid,
  request_status text, resolution_note text, can_request boolean, reason text, deadline_on date
)
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_user uuid := auth.uid();
  r record;
  e jsonb;
begin
  if v_user is null then
    raise exception 'Hace falta iniciar sesión' using errcode = '28000';
  end if;
  if not public.is_active_device() then
    raise exception 'Este dispositivo no es el activo de la cuenta' using errcode = '42501';
  end if;
  for r in
    select o.id as oid, coalesce(ls.title, bk.title, sj.title) as otitle, o.charged_mxn::numeric as ocharged,
      o.paid_at as opaid, o.status as ostatus, q.id as qid, q.status as qstatus, q.resolution_note as qnote
    from public.orders o
    join public.products p on p.id = o.product_id
    left join public.lessons ls on ls.id = p.lesson_id
    left join public.blocks bk on bk.id = p.block_id
    left join public.subjects sj on sj.id = p.subject_id
    left join public.course_refund_requests q on q.order_id = o.id
    where o.user_id = v_user and o.paid_at is not null and o.status in ('paid', 'refunded', 'disputed')
    order by o.paid_at desc, o.id
    limit 100
  loop
    order_id := r.oid;
    title := r.otitle;
    charged_mxn := r.ocharged;
    paid_at := r.opaid;
    order_status := r.ostatus;
    request_id := r.qid;
    request_status := r.qstatus;
    resolution_note := case when r.qstatus = 'rejected' then r.qnote end;
    if r.qid is not null then
      can_request := false;
      reason := 'already_requested';
      deadline_on := null;
    elsif r.ostatus <> 'paid' then
      can_request := false;
      reason := case when r.ostatus = 'disputed' then 'disputed' else 'not_paid' end;
      deadline_on := null;
    else
      e := public.course_refund_eligibility(r.oid, now());
      can_request := coalesce((e ->> 'eligible')::boolean, false);
      reason := e ->> 'reason';
      deadline_on := (e ->> 'deadline_on')::date;
    end if;
    return next;
  end loop;
end;
$$;

-- ===================================================================== Lo que hace el admin
-- Aprobar o rechazar una solicitud en espera. Rechazar pide motivo. Aprobar pide motivo si es excepción o está en
-- revisión manual. Aprobar NO mueve el acceso ni llama a Stripe. Fija la forma de devolver (transfer para los
-- métodos de manualTransferMethods, como OXXO, y stripe para los demás). Con ok falso trae reason
--   not_found, not_pending, order_not_paid, not_configured
create or replace function public.admin_resolve_course_refund(p_request uuid, p_decision text, p_note text default null)
returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_admin uuid := public.course_refund_require_admin();
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  r public.course_refund_requests%rowtype;
  v_order public.orders%rowtype;
  v_settings jsonb;
  v_payout text;
  v_now jsonb;
  v_late text[] := '{}';
  v_flags text[];
begin
  if p_decision is null or p_decision not in ('approve', 'reject') then
    raise exception 'La decisión debe ser approve o reject' using errcode = '22023';
  end if;
  if v_note is not null and char_length(v_note) > 1000 then
    raise exception 'El motivo es muy largo' using errcode = '22023';
  end if;
  select * into r from public.course_refund_requests where id = p_request for update;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;
  if r.status <> 'requested' then
    return jsonb_build_object('ok', false, 'reason', 'not_pending');
  end if;
  if p_decision = 'reject' then
    if v_note is null or char_length(v_note) < 3 then
      raise exception 'Rechazar pide un motivo escrito' using errcode = '22023';
    end if;
    update public.course_refund_requests
      set status = 'rejected', resolved_by = v_admin, resolved_at = now(), resolution_note = v_note,
        last_event = 'rejected', last_actor = v_admin, last_note = v_note
      where id = p_request;
    return jsonb_build_object('ok', true, 'status', 'rejected');
  end if;
  if (r.is_exception or r.manual_review) and (v_note is null or char_length(v_note) < 3) then
    raise exception 'Una excepción o una revisión manual se aprueba con motivo escrito' using errcode = '22023';
  end if;
  select * into v_order from public.orders where id = r.order_id for no key update;
  if not found or v_order.status <> 'paid' then
    return jsonb_build_object('ok', false, 'reason', 'order_not_paid');
  end if;
  v_settings := public.course_refund_settings();
  if v_settings is null then
    return jsonb_build_object('ok', false, 'reason', 'not_configured');
  end if;
  v_payout := case
    when v_order.method is not null and (v_settings -> 'manualTransferMethods') ? v_order.method then 'transfer'
    else 'stripe' end;
  -- Lo visto o descargado DESPUÉS de pedir. La elegibilidad se vuelve a calcular con el plazo de cuando se pidió
  -- (aprobar en el día 9 una solicitud del día 7 no la vuelve tardía) y con lo visto de hoy. Si ahora ve demasiado,
  -- o hay archivos entregados nuevos, aprobar pide nota escrita y la solicitud queda como excepción
  v_now := public.course_refund_eligibility(r.order_id, r.created_at);
  if v_now ->> 'reason' = 'too_much_watched' and coalesce(r.eligibility ->> 'reason', '') <> 'too_much_watched' then
    v_late := array_append(v_late, 'watched_after_request');
  end if;
  if coalesce((v_now ->> 'files_downloaded')::bigint, 0) > coalesce((r.eligibility ->> 'files_downloaded')::bigint, 0) then
    v_late := array_append(v_late, 'files_after_request');
  end if;
  if coalesce((v_now ->> 'playback_without_progress')::integer, 0) > coalesce((r.eligibility ->> 'playback_without_progress')::integer, 0) then
    v_late := array_append(v_late, 'playback_after_request');
  end if;
  if array_length(v_late, 1) > 0 then
    if v_note is null or char_length(v_note) < 3 then
      raise exception 'Lo visto o descargado después de pedir se aprueba con motivo escrito' using errcode = '22023';
    end if;
    v_flags := r.review_reasons || (select coalesce(array_agg(x), '{}') from unnest(v_late) as t(x) where not (x = any (r.review_reasons)));
  else
    v_flags := r.review_reasons;
  end if;
  update public.course_refund_requests
    set is_exception = r.is_exception or coalesce(array_length(v_late, 1), 0) > 0,
      manual_review = r.manual_review or coalesce(array_length(v_late, 1), 0) > 0,
      review_reasons = v_flags,
      status = 'approved', payout = v_payout, resolved_by = v_admin, resolved_at = now(), resolution_note = v_note,
      last_event = case when v_payout = 'transfer' then 'approved_by_transfer' else 'approved' end,
      last_actor = v_admin, last_note = v_note
    where id = p_request;
  return jsonb_build_object('ok', true, 'status', 'approved', 'payout', v_payout);
end;
$$;

-- Un admin reabre una solicitud rechazada, con una nota. Vuelve a requested, sin resolución, y la bitácora guarda
-- quién la reabrió y por qué. El alumno no puede: sigue con una sola solicitud por orden. Con ok falso trae reason
--   not_found, not_rejected, order_not_paid
create or replace function public.admin_reopen_course_refund(p_request uuid, p_note text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_admin uuid := public.course_refund_require_admin();
  v_note text := btrim(coalesce(p_note, ''));
  r public.course_refund_requests%rowtype;
  v_status text;
begin
  if char_length(v_note) < 3 or char_length(v_note) > 1000 then
    raise exception 'Reabrir una solicitud pide un motivo escrito' using errcode = '22023';
  end if;
  select * into r from public.course_refund_requests where id = p_request for update;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;
  if r.status <> 'rejected' then
    return jsonb_build_object('ok', false, 'reason', 'not_rejected');
  end if;
  select o.status into v_status from public.orders o where o.id = r.order_id for no key update;
  if v_status is distinct from 'paid' then
    return jsonb_build_object('ok', false, 'reason', 'order_not_paid');
  end if;
  update public.course_refund_requests
    set status = 'requested', resolved_by = null, resolved_at = null, resolution_note = null,
      last_event = 'reopened', last_actor = v_admin, last_note = v_note
    where id = p_request;
  return jsonb_build_object('ok', true, 'status', 'requested');
end;
$$;

-- El admin abre una solicitud por un alumno, por ejemplo uno que escribió a soporte fuera de plazo. Pide motivo.
-- Si hoy la orden ya no cumple la regla queda marcada como excepción. Después se aprueba o rechaza igual que
-- las demás, y aprobarla pide otro motivo escrito. Con ok falso trae reason
--   not_found, already_requested, not_paid, disputed, not_configured
create or replace function public.admin_open_course_refund(p_order uuid, p_note text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_admin uuid := public.course_refund_require_admin();
  v_note text := btrim(coalesce(p_note, ''));
  v_order public.orders%rowtype;
  v_elig jsonb;
  v_eligible boolean;
  v_flags text[];
  v_id uuid;
begin
  if char_length(v_note) < 3 or char_length(v_note) > 1000 then
    raise exception 'Abrir una solicitud pide un motivo escrito' using errcode = '22023';
  end if;
  select * into v_order from public.orders where id = p_order for no key update;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;
  if exists (select 1 from public.course_refund_requests q where q.order_id = p_order) then
    return jsonb_build_object('ok', false, 'reason', 'already_requested');
  end if;
  if v_order.status <> 'paid' or v_order.paid_at is null then
    return jsonb_build_object('ok', false, 'reason', case when v_order.status = 'disputed' then 'disputed' else 'not_paid' end);
  end if;
  v_elig := public.course_refund_eligibility(p_order, now());
  if v_elig ->> 'reason' = 'not_configured' then
    return jsonb_build_object('ok', false, 'reason', 'not_configured');
  end if;
  v_eligible := (v_elig ->> 'eligible')::boolean is true;
  select coalesce(array_agg(x), '{}') into v_flags
    from jsonb_array_elements_text(coalesce(v_elig -> 'review_reasons', '[]'::jsonb)) as t(x);
  insert into public.course_refund_requests (
    order_id, user_id, request_reason, requested_by, is_exception, manual_review, review_reasons, eligibility,
    last_event, last_actor
  ) values (
    p_order, v_order.user_id, v_note, v_admin, not v_eligible,
    case when v_eligible then coalesce((v_elig ->> 'manual_review')::boolean, false) else true end,
    case when v_eligible then v_flags else array_append(v_flags, coalesce(v_elig ->> 'reason', 'out_of_rule')) end,
    v_elig, 'requested', v_admin
  ) returning id into v_id;
  return jsonb_build_object('ok', true, 'request_id', v_id, 'is_exception', not v_eligible);
end;
$$;

-- Primer paso de devolver. Lo llama la Edge Function course-refund con la sesión del admin, antes de hablar con
-- Stripe. Con una solicitud (aprobada o ya en curso) la pasa a refunding y devuelve lo que Stripe necesita. Con
-- un incidente (paid_after_close o duplicate_payment sin resolver) solo lo valida. Con ok falso trae reason
--   not_found, not_approved, order_not_paid, transfer (se devuelve a mano, no por Stripe), no_payment_intent,
--   not_configured, not_refundable_kind, already_resolved, is_order_payment
-- Con ok verdadero trae kind, order_id, payment_intent, idempotency_key y, en una solicitud, method y amount_cents
create or replace function public.admin_begin_course_refund(p_request uuid default null, p_incident bigint default null)
returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_admin uuid := public.course_refund_require_admin();
  r public.course_refund_requests%rowtype;
  v_order public.orders%rowtype;
  v_settings jsonb;
  i public.order_incidents%rowtype;
  v_pi text;
  v_failed bigint;
begin
  if (p_request is null) = (p_incident is null) then
    raise exception 'Hay que pedir una solicitud o un incidente, no los dos' using errcode = '22023';
  end if;
  if p_request is not null then
    select * into r from public.course_refund_requests where id = p_request for update;
    if not found then
      return jsonb_build_object('ok', false, 'reason', 'not_found');
    end if;
    if r.status not in ('approved', 'refunding') then
      return jsonb_build_object('ok', false, 'reason', 'not_approved');
    end if;
    select * into v_order from public.orders where id = r.order_id for no key update;
    if not found or v_order.status <> 'paid' then
      return jsonb_build_object('ok', false, 'reason', 'order_not_paid');
    end if;
    v_settings := public.course_refund_settings();
    if v_settings is null then
      return jsonb_build_object('ok', false, 'reason', 'not_configured');
    end if;
    -- Un pago que Stripe no reembolsa se desvía a transferencia, aunque se haya aprobado antes de que cambiara
    -- el ajuste. Nunca se pide a Stripe
    -- Salvo que Stripe ya tenga un reembolso vivo de esta solicitud (id guardado o enviado/hecho). Entonces nunca se
    -- desvía, porque se pagaría dos veces
    if r.payout = 'transfer'
       or (v_order.method is not null and (v_settings -> 'manualTransferMethods') ? v_order.method
           and r.stripe_refund_id is null
           and r.last_event not in ('refund_submitted', 'refund_already_done')) then
      if r.payout is distinct from 'transfer' then
        update public.course_refund_requests
          set payout = 'transfer', status = 'approved', last_event = 'diverted_to_transfer', last_actor = v_admin,
            last_note = 'El método de pago no se reembolsa por Stripe'
          where id = r.id;
      end if;
      return jsonb_build_object('ok', false, 'reason', 'transfer');
    end if;
    if v_order.payment_intent_id is null then
      return jsonb_build_object('ok', false, 'reason', 'no_payment_intent');
    end if;
    update public.course_refund_requests
      set status = 'refunding', last_event = 'refund_started', last_actor = v_admin, last_note = null
      where id = r.id;
    return jsonb_build_object(
      'ok', true, 'kind', 'request', 'request_id', r.id, 'order_id', r.order_id,
      'payment_intent', v_order.payment_intent_id, 'method', v_order.method,
      'amount_cents', (v_order.charged_mxn * 100)::bigint,
      'idempotency_key', 'course-refund-' || r.order_id::text || '-' || (r.attempts + 1)::text);
  end if;

  select * into i from public.order_incidents where id = p_incident;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;
  if i.kind not in ('paid_after_close', 'duplicate_payment') then
    return jsonb_build_object('ok', false, 'reason', 'not_refundable_kind');
  end if;
  if exists (select 1 from public.order_incident_resolutions x where x.incident_id = p_incident) then
    return jsonb_build_object('ok', false, 'reason', 'already_resolved');
  end if;
  v_pi := i.detail ->> 'payment_intent';
  if v_pi is null or v_pi !~ '^pi_[A-Za-z0-9_]{5,200}$' then
    return jsonb_build_object('ok', false, 'reason', 'no_payment_intent');
  end if;
  select * into v_order from public.orders where id = i.order_id;
  -- El cobro que pagó la orden nunca se devuelve desde aquí: quitaría un acceso pagado sin pasar por la solicitud
  if found and v_order.payment_intent_id = v_pi then
    return jsonb_build_object('ok', false, 'reason', 'is_order_payment');
  end if;
  select count(*) into v_failed from public.course_refund_events e
    where e.incident_id = p_incident and e.kind = 'refund_failed';
  return jsonb_build_object(
    'ok', true, 'kind', 'incident', 'incident_id', p_incident, 'order_id', i.order_id, 'payment_intent', v_pi,
    'idempotency_key', 'course-incident-refund-' || p_incident::text || '-' || (v_failed + 1)::text);
end;
$$;

-- Segundo paso. Lo que pasó con Stripe. p_outcome es
--   submitted        Stripe aceptó el reembolso (p_refund_id es el re_...). Una solicitud sigue en refunding hasta que
--                    el webhook confirme y quite el acceso. Un incidente queda resuelto como refunded
--   already_refunded Stripe dijo que el cobro ya estaba devuelto. Igual que submitted, sin id
--   failed           Stripe falló. Una solicitud vuelve a approved (con un intento más). Un incidente solo deja la
--                    bitácora
--   unsupported      Stripe dice que ese pago no se reembolsa por su API. Una solicitud pasa a transferencia
-- p_detail es lo que dijo Stripe, sin datos del alumno
create or replace function public.admin_record_course_refund(
  p_request uuid, p_incident bigint, p_outcome text, p_refund_id text default null, p_detail jsonb default '{}'::jsonb
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_admin uuid := public.course_refund_require_admin();
  r public.course_refund_requests%rowtype;
  i public.order_incidents%rowtype;
  v_detail jsonb := case when jsonb_typeof(coalesce(p_detail, '{}'::jsonb)) = 'object'
    and char_length(coalesce(p_detail, '{}'::jsonb)::text) <= 1500 then coalesce(p_detail, '{}'::jsonb) else '{}'::jsonb end;
  v_refund text := nullif(btrim(coalesce(p_refund_id, '')), '');
  v_rows integer;
begin
  if (p_request is null) = (p_incident is null) then
    raise exception 'Hay que decir una solicitud o un incidente, no los dos' using errcode = '22023';
  end if;
  if p_outcome is null or p_outcome not in ('submitted', 'already_refunded', 'failed', 'unsupported') then
    raise exception 'El resultado no es válido' using errcode = '22023';
  end if;
  if v_refund is not null and v_refund !~ '^re_[A-Za-z0-9_]{5,200}$' then
    raise exception 'El reembolso de Stripe no es válido' using errcode = '22023';
  end if;
  if p_request is not null then
    select * into r from public.course_refund_requests where id = p_request for update;
    if not found then
      return jsonb_build_object('ok', false, 'reason', 'not_found');
    end if;
    if r.status <> 'refunding' then
      return jsonb_build_object('ok', false, 'reason', 'not_refunding');
    end if;
    if p_outcome in ('submitted', 'already_refunded') then
      update public.course_refund_requests
        set stripe_refund_id = coalesce(stripe_refund_id, v_refund),
          last_event = case when p_outcome = 'submitted' then 'refund_submitted' else 'refund_already_done' end,
          last_actor = v_admin, last_note = null
        where id = r.id;
    elsif p_outcome = 'failed' then
      update public.course_refund_requests
        set status = 'approved', attempts = attempts + 1, last_event = 'refund_failed', last_actor = v_admin,
          last_note = left(coalesce(v_detail::text, ''), 1000)
        where id = r.id;
    else
      update public.course_refund_requests
        set status = 'approved', payout = 'transfer', last_event = 'diverted_to_transfer', last_actor = v_admin,
          last_note = 'Stripe no reembolsa este pago'
        where id = r.id;
    end if;
    return jsonb_build_object('ok', true, 'outcome', p_outcome);
  end if;

  select * into i from public.order_incidents where id = p_incident;
  if not found or i.kind not in ('paid_after_close', 'duplicate_payment') then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;
  -- Un incidente ya resuelto no recibe otro renglón ni otro evento
  if exists (select 1 from public.order_incident_resolutions x where x.incident_id = p_incident) then
    return jsonb_build_object('ok', true, 'outcome', p_outcome, 'already_resolved', true);
  end if;
  if p_outcome in ('submitted', 'already_refunded') then
    insert into public.order_incident_resolutions (incident_id, order_id, kind, stripe_refund_id, note, resolved_by)
      values (p_incident, i.order_id, 'refunded', v_refund, case when p_outcome = 'already_refunded' then 'Stripe ya lo tenía devuelto' end, v_admin)
      on conflict (incident_id) do nothing;
    get diagnostics v_rows = row_count;
    if v_rows = 0 then
      return jsonb_build_object('ok', true, 'outcome', p_outcome, 'already_resolved', true);
    end if;
    insert into public.course_refund_events (incident_id, order_id, kind, actor, detail)
      values (p_incident, i.order_id, case when p_outcome = 'submitted' then 'incident_refunded' else 'incident_already_refunded' end,
        v_admin, jsonb_build_object('refund', v_refund));
  else
    insert into public.course_refund_events (incident_id, order_id, kind, actor, detail)
      values (p_incident, i.order_id, case when p_outcome = 'failed' then 'refund_failed' else 'refund_unsupported' end,
        v_admin, v_detail);
  end if;
  return jsonb_build_object('ok', true, 'outcome', p_outcome);
end;
$$;

-- Cuando Stripe falla siempre (al menos un intento fallido y ningún reembolso vivo), el admin pasa la solicitud a
-- transferencia a mano, con una nota. Nunca si hay un stripe_refund_id. Con ok falso trae reason
--   not_found, not_approved, no_failed_attempt, refund_in_flight
create or replace function public.admin_divert_course_refund_to_transfer(p_request uuid, p_note text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_admin uuid := public.course_refund_require_admin();
  v_note text := btrim(coalesce(p_note, ''));
  r public.course_refund_requests%rowtype;
begin
  if char_length(v_note) < 3 or char_length(v_note) > 1000 then
    raise exception 'Pasar a transferencia pide un motivo escrito' using errcode = '22023';
  end if;
  select * into r from public.course_refund_requests where id = p_request for update;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;
  if r.status <> 'approved' or r.payout is distinct from 'stripe' then
    return jsonb_build_object('ok', false, 'reason', 'not_approved');
  end if;
  if r.stripe_refund_id is not null or r.last_event in ('refund_submitted', 'refund_already_done') then
    return jsonb_build_object('ok', false, 'reason', 'refund_in_flight');
  end if;
  if r.attempts < 1 then
    return jsonb_build_object('ok', false, 'reason', 'no_failed_attempt');
  end if;
  update public.course_refund_requests
    set payout = 'transfer', last_event = 'diverted_manually', last_actor = v_admin, last_note = v_note
    where id = r.id;
  return jsonb_build_object('ok', true, 'payout', 'transfer');
end;
$$;

-- El admin registra que ya transfirió el dinero de una solicitud por transferencia. Solo entonces se quita el
-- acceso y se cierra la orden, por la misma vía que el reembolso de Stripe (reverse_course_order). Con ok falso
-- trae reason: not_found, not_by_transfer, order_not_paid
create or replace function public.admin_complete_course_refund_transfer(p_request uuid, p_reference text)
returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_admin uuid := public.course_refund_require_admin();
  v_reference text := btrim(coalesce(p_reference, ''));
  r public.course_refund_requests%rowtype;
  v_order public.orders%rowtype;
  v_result jsonb;
begin
  if char_length(v_reference) < 3 or char_length(v_reference) > 120 then
    raise exception 'Falta la referencia de la transferencia' using errcode = '22023';
  end if;
  select * into r from public.course_refund_requests where id = p_request for update;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;
  if r.status <> 'approved' or r.payout is distinct from 'transfer' then
    return jsonb_build_object('ok', false, 'reason', 'not_by_transfer');
  end if;
  -- Nunca con un reembolso de Stripe vivo: se devolvería dos veces
  if r.stripe_refund_id is not null or r.last_event in ('refund_submitted', 'refund_already_done') then
    return jsonb_build_object('ok', false, 'reason', 'refund_in_flight');
  end if;
  select * into v_order from public.orders where id = r.order_id for no key update;
  if not found or v_order.status <> 'paid' then
    return jsonb_build_object('ok', false, 'reason', 'order_not_paid');
  end if;
  -- Primero la solicitud (así el enganche de la orden ya la encuentra cerrada) y después, en la misma
  -- transacción, la única vía que quita el acceso
  update public.course_refund_requests
    set status = 'refunded', transfer_reference = v_reference, transferred_by = v_admin, transferred_at = now(),
      last_event = 'transfer_done', last_actor = v_admin, last_note = v_reference
    where id = r.id;
  v_result := public.reverse_course_order(r.order_id, 'refund', null, null, null);
  return jsonb_build_object('ok', true, 'status', v_result ->> 'status', 'revoked', (v_result ->> 'revoked')::integer);
end;
$$;

-- Las solicitudes para el panel del admin, con lo que decide. Las abiertas primero. Las cifras de lo visto son
-- las de hoy (current_*), y eligibility trae las de cuando se pidió
-- Se agregan columnas (stale, refunding_since), así que cambia el tipo que devuelve. Se suelta y se vuelve a crear
drop function if exists public.admin_course_refund_queue();
create function public.admin_course_refund_queue()
returns table (
  request_id uuid, order_id uuid, status text, student_alias text, student_email text, title text, method text,
  charged_mxn numeric, paid_at timestamptz, requested_at timestamptz, request_reason text, is_exception boolean,
  manual_review boolean, review_reasons text[], payout text, resolution_note text, resolved_at timestamptz,
  stripe_refund_id text, transfer_reference text, attempts integer, order_status text, days_since_paid integer,
  watched_percent_at_request numeric, current_watched_percent numeric, files_downloaded bigint,
  current_eligible boolean, current_reason text, stale boolean, refunding_since timestamptz
)
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  r record;
  e jsonb;
  v_stale_days integer := coalesce((public.course_refund_settings() ->> 'refundingStaleDays')::integer, 3);
begin
  perform public.course_refund_require_admin();
  for r in
    select q.id as qid, q.order_id as qorder, q.status as qstatus, pr.alias as alias, pa.email as email,
      coalesce(ls.title, bk.title, sj.title) as otitle, o.method as omethod, o.charged_mxn::numeric as ocharged,
      o.paid_at as opaid, q.created_at as qcreated, q.request_reason as qreason, q.is_exception as qexc,
      q.manual_review as qmanual, q.review_reasons as qflags, q.payout as qpayout, q.resolution_note as qnote,
      q.resolved_at as qresolved, q.stripe_refund_id as qrefund, q.transfer_reference as qref,
      q.attempts as qattempts, o.status as ostatus, q.eligibility as qeligibility, q.updated_at as qupdated
    from public.course_refund_requests q
    join public.orders o on o.id = q.order_id
    join public.products p on p.id = o.product_id
    left join public.lessons ls on ls.id = p.lesson_id
    left join public.blocks bk on bk.id = p.block_id
    left join public.subjects sj on sj.id = p.subject_id
    left join public.profiles pr on pr.id = q.user_id
    left join public.private_accounts pa on pa.user_id = q.user_id
    order by (q.status in ('requested', 'approved', 'refunding')) desc, q.created_at desc
    limit 200
  loop
    request_id := r.qid;
    order_id := r.qorder;
    status := r.qstatus;
    student_alias := r.alias;
    student_email := r.email;
    title := r.otitle;
    method := r.omethod;
    charged_mxn := r.ocharged;
    paid_at := r.opaid;
    requested_at := r.qcreated;
    request_reason := r.qreason;
    is_exception := r.qexc;
    manual_review := r.qmanual;
    review_reasons := r.qflags;
    payout := r.qpayout;
    resolution_note := r.qnote;
    resolved_at := r.qresolved;
    stripe_refund_id := r.qrefund;
    transfer_reference := r.qref;
    attempts := r.qattempts;
    order_status := r.ostatus;
    watched_percent_at_request := (r.qeligibility ->> 'watched_percent')::numeric;
    e := public.course_refund_eligibility(r.qorder, now());
    days_since_paid := (e ->> 'days_since_paid')::integer;
    current_watched_percent := (e ->> 'watched_percent')::numeric;
    files_downloaded := coalesce((e ->> 'files_downloaded')::bigint, 0);
    current_eligible := coalesce((e ->> 'eligible')::boolean, false);
    current_reason := e ->> 'reason';
    -- Una solicitud que lleva más de N días en refunding está atorada: Stripe no confirmó ni falló
    stale := r.qstatus = 'refunding' and r.qupdated < now() - make_interval(days => v_stale_days);
    refunding_since := case when r.qstatus = 'refunding' then r.qupdated end;
    return next;
  end loop;
end;
$$;

-- Las compras pagadas de un alumno, por su correo, para abrirle una solicitud fuera de regla
create or replace function public.admin_find_course_orders(p_email text)
returns table (
  order_id uuid, title text, charged_mxn numeric, paid_at timestamptz, order_status text, has_request boolean
)
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform public.course_refund_require_admin();
  if p_email is null or char_length(btrim(p_email)) < 3 then
    return;
  end if;
  return query
    select o.id, coalesce(ls.title, bk.title, sj.title), o.charged_mxn::numeric, o.paid_at, o.status,
      exists (select 1 from public.course_refund_requests q where q.order_id = o.id)
    from public.private_accounts pa
    join public.orders o on o.user_id = pa.user_id
    join public.products p on p.id = o.product_id
    left join public.lessons ls on ls.id = p.lesson_id
    left join public.blocks bk on bk.id = p.block_id
    left join public.subjects sj on sj.id = p.subject_id
    where lower(pa.email) = lower(btrim(p_email)) and o.paid_at is not null
    order by o.paid_at desc
    limit 50;
end;
$$;

-- Dinero que cayó donde no debía, sin resolver. Solo los incidentes que se devuelven desde el panel
create or replace function public.admin_money_incidents()
returns table (
  incident_id bigint, order_id uuid, kind text, payment_intent text, amount_cents bigint, student_alias text,
  created_at timestamptz
)
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform public.course_refund_require_admin();
  return query
    select i.id, i.order_id, i.kind, i.detail ->> 'payment_intent',
      coalesce(nullif(i.detail ->> 'amount_cents', '')::bigint, (o.charged_mxn * 100)::bigint), pr.alias, i.created_at
    from public.order_incidents i
    left join public.orders o on o.id = i.order_id
    left join public.profiles pr on pr.id = o.user_id
    where i.kind in ('paid_after_close', 'duplicate_payment')
      and not exists (select 1 from public.order_incident_resolutions x where x.incident_id = i.id)
    order by i.created_at desc, i.id desc
    limit 200;
end;
$$;

-- Descartar un incidente que se resolvió fuera del panel (por ejemplo, se devolvió desde el tablero de Stripe).
-- Pide motivo. Queda como un renglón nuevo, el incidente no se toca
create or replace function public.admin_resolve_money_incident(p_incident bigint, p_note text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_admin uuid := public.course_refund_require_admin();
  v_note text := btrim(coalesce(p_note, ''));
  i public.order_incidents%rowtype;
  v_rows integer;
begin
  if char_length(v_note) < 3 or char_length(v_note) > 1000 then
    raise exception 'Descartar un incidente pide un motivo escrito' using errcode = '22023';
  end if;
  select * into i from public.order_incidents where id = p_incident;
  if not found or i.kind not in ('paid_after_close', 'duplicate_payment') then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;
  insert into public.order_incident_resolutions (incident_id, order_id, kind, note, resolved_by)
    values (p_incident, i.order_id, 'dismissed', v_note, v_admin)
    on conflict (incident_id) do nothing;
  get diagnostics v_rows = row_count;
  if v_rows = 0 then
    return jsonb_build_object('ok', false, 'reason', 'already_resolved');
  end if;
  insert into public.course_refund_events (incident_id, order_id, kind, actor, note)
    values (p_incident, i.order_id, 'incident_dismissed', v_admin, v_note);
  return jsonb_build_object('ok', true);
end;
$$;

-- ===================================================================== Disputas
-- Un aviso de disputa de una orden. Lo llama el webhook con la llave de servicio. kind es
--   opened  queda un aviso al admin. La orden pagada pasa a disputed (un hecho del dinero, el acceso NO cambia) solo
--           si p_detail.status es needs_response o under_review. Una consulta (warning_*) no marca la orden
--   won, closed (warning_closed o prevented) y partial_lost (perdida por menos del cobro)
--           si la orden estaba en disputa, regresa a pagada, con las mismas guardas. partial_lost además deja un
--           aviso al admin, porque el banco se llevó una parte del dinero
--   lost    solo queda en la bitácora. Quitar el acceso lo hace reverse_course_order, la única vía
-- La orden regresa a pagada solo si ninguna disputa perdió, ningún acceso se revocó, no hay un renglón en
-- course_order_reversals (la orden ya se revirtió), el cobro no está reembolsado y no queda otra disputa abierta
-- Un aviso repetido no hace nada. Una disputa de un cobro que no es el de la orden se ignora. Devuelve jsonb con
-- status (opened, won, lost, duplicate, extra) y restored. Lanza 22023 si la orden no existe
create or replace function public.record_course_dispute(
  p_order uuid, p_dispute text, p_kind text, p_payment_intent text default null, p_detail jsonb default '{}'::jsonb
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_order public.orders%rowtype;
  v_id bigint;
  v_restored boolean := false;
begin
  if p_kind is null or p_kind not in ('opened', 'won', 'lost', 'closed', 'partial_lost')
     or p_dispute is null or btrim(p_dispute) = '' then
    raise exception 'El aviso de disputa no es válido' using errcode = '22023';
  end if;
  select * into v_order from public.orders where id = p_order for no key update;
  if not found then
    raise exception 'La orden no existe' using errcode = '22023';
  end if;
  if p_payment_intent is not null and v_order.payment_intent_id is not null
     and v_order.payment_intent_id <> p_payment_intent then
    return jsonb_build_object('status', 'extra', 'restored', false);
  end if;
  insert into public.order_disputes (order_id, dispute_id, kind, detail)
    values (p_order, left(btrim(p_dispute), 255), p_kind,
      case when jsonb_typeof(coalesce(p_detail, '{}'::jsonb)) = 'object' then coalesce(p_detail, '{}'::jsonb) else '{}'::jsonb end)
    on conflict (order_id, dispute_id, kind) do nothing
    returning id into v_id;
  if v_id is null then
    return jsonb_build_object('status', 'duplicate', 'restored', false);
  end if;
  if p_kind = 'opened' then
    if v_order.status = 'paid' and (p_detail ->> 'status') in ('needs_response', 'under_review') then
      update public.orders set status = 'disputed' where id = p_order;
    end if;
    perform public.raise_admin_alert('course_dispute_opened', v_order.user_id, jsonb_build_object(
      'order_id', p_order, 'dispute_id', left(btrim(p_dispute), 80),
      'reason', left(coalesce(p_detail ->> 'reason', ''), 60)), 0);
  elsif p_kind in ('won', 'closed', 'partial_lost') then
    if p_kind = 'partial_lost' then
      perform public.raise_admin_alert('course_dispute_partial_lost', v_order.user_id, jsonb_build_object(
        'order_id', p_order, 'dispute_id', left(btrim(p_dispute), 80)), 0);
    end if;
    if v_order.status = 'disputed' and v_order.paid_at is not null
       and not exists (select 1 from public.order_disputes d where d.order_id = p_order and d.kind = 'lost')
       and not exists (select 1 from public.access_grants g where g.order_id = p_order and g.revoked_at is not null)
       and not exists (select 1 from public.course_order_reversals rv where rv.order_id = p_order)
       and not exists (select 1 from public.payments pm where pm.order_id = p_order and pm.status = 'refunded')
       and not exists (
         select 1 from public.order_disputes od
         where od.order_id = p_order and od.kind = 'opened' and od.dispute_id <> left(btrim(p_dispute), 255)
           and not exists (select 1 from public.order_disputes cl
             where cl.order_id = od.order_id and cl.dispute_id = od.dispute_id
               and cl.kind in ('won', 'lost', 'closed', 'partial_lost'))) then
      perform set_config('app.dispute_won', p_order::text, true);
      update public.orders set status = 'paid' where id = p_order;
      perform set_config('app.dispute_won', '', true);
      v_restored := true;
    end if;
  end if;
  return jsonb_build_object('status', p_kind, 'restored', v_restored);
end;
$$;

-- ===================================================================== Reembolso que Stripe no completó
-- Un reembolso puede quedar pending y luego fallar (refund.updated o refund.failed con status failed o canceled).
-- Sin esto la solicitud se quedaría en refunding para siempre. Lo llama el webhook con la llave de servicio.
-- Solo actúa si la solicitud está en refunding y su stripe_refund_id es ese reembolso. La pasa a approved con un
-- intento más (el siguiente reembolso usa otra llave de idempotencia) y deja un aviso al admin. Un aviso repetido
-- no hace nada. Devuelve jsonb con status (reset, ignored)
create or replace function public.record_course_refund_failure(
  p_order uuid, p_refund text, p_status text, p_reason text default null
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  r public.course_refund_requests%rowtype;
begin
  if p_status is null or p_status not in ('failed', 'canceled') or p_refund is null
     or p_refund !~ '^re_[A-Za-z0-9_]{5,200}$' then
    raise exception 'El aviso de reembolso no es válido' using errcode = '22023';
  end if;
  select * into r from public.course_refund_requests where order_id = p_order for update;
  if not found or r.status <> 'refunding' or r.stripe_refund_id is distinct from p_refund then
    return jsonb_build_object('status', 'ignored');
  end if;
  update public.course_refund_requests
    set status = 'approved', attempts = attempts + 1, stripe_refund_id = null,
      last_event = 'refund_failed_by_stripe', last_actor = null,
      last_note = left('Stripe marcó el reembolso como ' || p_status || coalesce('. ' || p_reason, ''), 1000)
    where id = r.id;
  perform public.raise_admin_alert('course_refund_failed', r.user_id, jsonb_build_object(
    'order_id', p_order, 'request_id', r.id, 'status', p_status, 'reason', left(coalesce(p_reason, ''), 80)), 0);
  return jsonb_build_object('status', 'reset');
end;
$$;

-- ===================================================================== Enganches de la reversa
-- EL punto de enganche de E2 (reversa de comisión) y E3 (reversa de créditos). Hoy no hace nada. Se llama
-- exactamente UNA vez por orden revertida que llegó a pagarse, ya con el acceso quitado, dentro de la misma
-- transacción de reverse_course_order, y su error la deshace (Stripe reintenta). p_reason es refund o chargeback.
-- E2 y E3 la redefinen con create or replace. Los libros se agregan, no se editan, y por llamarse una vez no
-- necesitan guardas de repetición propias
create or replace function public.on_course_order_reversed(p_order uuid, p_reason text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  null;
end;
$$;

-- El enganche vacío de B1, ahora con lo de B2. Se llama en cada aviso de reversa, también en los repetidos, así
-- que todo lo de aquí es idempotente
--   1. Cierra la solicitud de devolución de la orden. Con un reembolso confirmado y la solicitud aprobada, pasa a
--      refunded. Cualquier otra solicitud abierta pasa a void, porque la orden ya se revirtió por otro lado
--   2. Llama a on_course_order_reversed una sola vez por orden, y solo si la orden llegó a pagarse. Un reembolso
--      o un contracargo que llega antes del pago no tiene qué revertir
create or replace function public.order_reversed_effects(p_order uuid, p_reason text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_paid_at timestamptz;
  v_rows integer;
begin
  update public.course_refund_requests q
    set status = case when p_reason = 'refund' and q.status in ('approved', 'refunding') then 'refunded' else 'void' end,
      last_event = case when p_reason = 'refund' and q.status in ('approved', 'refunding') then 'refund_confirmed' else 'order_reversed' end,
      last_actor = null,
      last_note = case
        when p_reason = 'refund' and q.status in ('approved', 'refunding') then 'Stripe confirmó el reembolso'
        when p_reason = 'chargeback' then 'La orden se revirtió por un contracargo'
        else 'La orden se devolvió por otra vía' end
    where q.order_id = p_order and q.status in ('requested', 'approved', 'refunding');
  select o.paid_at into v_paid_at from public.orders o where o.id = p_order;
  if v_paid_at is not null and p_reason in ('refund', 'chargeback') then
    insert into public.course_order_reversals (order_id, reason) values (p_order, p_reason)
      on conflict (order_id) do nothing;
    get diagnostics v_rows = row_count;
    if v_rows = 1 then
      perform public.on_course_order_reversed(p_order, p_reason);
    end if;
  end if;
end;
$$;

-- ===================================================================== Permisos de las funciones
-- Internas. Nadie las ejecuta por la API
revoke all on function public.course_refund_log_append_only() from public, anon, authenticated, service_role;
revoke all on function public.course_refund_requests_guard() from public, anon, authenticated, service_role;
revoke all on function public.course_refund_requests_log() from public, anon, authenticated, service_role;
revoke all on function public.course_refund_settings() from public, anon, authenticated, service_role;
revoke all on function public.course_refund_require_admin() from public, anon, authenticated, service_role;
revoke all on function public.course_order_watch_stats(uuid) from public, anon, authenticated, service_role;
revoke all on function public.on_course_order_reversed(uuid, text) from public, anon, authenticated, service_role;
revoke all on function public.order_reversed_effects(uuid, text) from public, anon, authenticated, service_role;
revoke all on function public.orders_guard() from public, anon, authenticated, service_role;
-- Del servidor
revoke all on function public.course_refund_eligibility(uuid, timestamptz) from public, anon, authenticated, service_role;
grant execute on function public.course_refund_eligibility(uuid, timestamptz) to service_role;
revoke all on function public.record_course_dispute(uuid, text, text, text, jsonb)
  from public, anon, authenticated, service_role;
grant execute on function public.record_course_dispute(uuid, text, text, text, jsonb) to service_role;
-- Del alumno, con sesión y dispositivo activo
revoke all on function public.record_course_refund_failure(uuid, text, text, text)
  from public, anon, authenticated, service_role;
grant execute on function public.record_course_refund_failure(uuid, text, text, text) to service_role;
revoke all on function public.request_course_refund(uuid, text) from public, anon, authenticated, service_role;
grant execute on function public.request_course_refund(uuid, text) to authenticated;
revoke all on function public.my_course_refunds() from public, anon, authenticated, service_role;
grant execute on function public.my_course_refunds() to authenticated;
-- Del admin. Cualquier sesión iniciada las ejecuta, pero ellas piden is_admin() y el dispositivo activo
revoke all on function public.admin_resolve_course_refund(uuid, text, text) from public, anon, authenticated, service_role;
grant execute on function public.admin_resolve_course_refund(uuid, text, text) to authenticated;
revoke all on function public.admin_reopen_course_refund(uuid, text) from public, anon, authenticated, service_role;
grant execute on function public.admin_reopen_course_refund(uuid, text) to authenticated;
revoke all on function public.admin_divert_course_refund_to_transfer(uuid, text)
  from public, anon, authenticated, service_role;
grant execute on function public.admin_divert_course_refund_to_transfer(uuid, text) to authenticated;
revoke all on function public.admin_open_course_refund(uuid, text) from public, anon, authenticated, service_role;
grant execute on function public.admin_open_course_refund(uuid, text) to authenticated;
revoke all on function public.admin_begin_course_refund(uuid, bigint) from public, anon, authenticated, service_role;
grant execute on function public.admin_begin_course_refund(uuid, bigint) to authenticated;
revoke all on function public.admin_record_course_refund(uuid, bigint, text, text, jsonb)
  from public, anon, authenticated, service_role;
grant execute on function public.admin_record_course_refund(uuid, bigint, text, text, jsonb) to authenticated;
revoke all on function public.admin_complete_course_refund_transfer(uuid, text)
  from public, anon, authenticated, service_role;
grant execute on function public.admin_complete_course_refund_transfer(uuid, text) to authenticated;
revoke all on function public.admin_course_refund_queue() from public, anon, authenticated, service_role;
grant execute on function public.admin_course_refund_queue() to authenticated;
revoke all on function public.admin_find_course_orders(text) from public, anon, authenticated, service_role;
grant execute on function public.admin_find_course_orders(text) to authenticated;
revoke all on function public.admin_money_incidents() from public, anon, authenticated, service_role;
grant execute on function public.admin_money_incidents() to authenticated;
revoke all on function public.admin_resolve_money_incident(bigint, text) from public, anon, authenticated, service_role;
grant execute on function public.admin_resolve_money_incident(bigint, text) to authenticated;

-- Comprobación
select
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('course_refund_eligibility', 'request_course_refund',
      'my_course_refunds', 'admin_resolve_course_refund', 'admin_open_course_refund', 'admin_begin_course_refund',
      'admin_record_course_refund', 'admin_complete_course_refund_transfer', 'admin_course_refund_queue',
      'admin_find_course_orders', 'admin_money_incidents', 'admin_resolve_money_incident',
      'record_course_dispute', 'on_course_order_reversed')) as funciones_nuevas,
  has_function_privilege('anon', 'public.request_course_refund(uuid, text)', 'execute')
    or has_function_privilege('authenticated', 'public.course_refund_eligibility(uuid, timestamptz)', 'execute')
    or has_function_privilege('authenticated', 'public.record_course_dispute(uuid, text, text, text, jsonb)', 'execute')
    as la_api_decide_sola,
  has_table_privilege('authenticated', 'public.course_refund_requests', 'insert,update,delete') as sesion_escribe_solicitudes;
