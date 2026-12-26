-- El libro de pagos a instructores. Qué se le debe a cada uno, qué ya se le pagó y qué queda pendiente
--
-- Por qué
--   - El reporte del mes (20270206000001) se calcula cada vez con el instructor que el curso tiene hoy. Si un curso cambia
--     de instructor, sus ventas pasadas se mueven con él
--   - sales_rows (20270111000001) resta una devolución en el mes en que se cobró la orden. Un mes que ya se pagó cambia sin
--     que nadie lo note
--   - No había dónde anotar lo que ya se le transfirió a cada instructor. El reporte decía que era un reporte, no un libro
--
-- Qué agrega
--   - orders.instructor_id_at_sale, el instructor que tenía el curso cuando la orden pasó a pagada. Lo llena el disparador
--     orders_sale_instructor y después ya no cambia, tampoco con una disputa ganada. null es que el curso no tenía
--     instructor. Las órdenes pagadas de antes se llenan una sola vez, al agregar la columna, con el instructor que su
--     curso tiene hoy, sin mover su updated_at
--   - instructor_month_closes, el cierre de cada mes, uno tras otro y sin saltar ninguno. Al cerrar se guarda la foto de cada
--     venta nueva o que cambió (instructor_close_orders) y los renglones del cierre por mes de venta e instructor
--     (instructor_close_lines). Lo que cambió después de un cierre, una devolución, un contracargo, un pago que llegó con
--     fecha de un mes cerrado o la venta de un curso sin instructor que recibió uno, entra como ajuste en el cierre
--     siguiente. Un mes cerrado no se mueve
--   - instructor_payouts, los pagos que el admin ya hizo por transferencia, con el mes cerrado que pagan, el monto, la fecha,
--     la referencia y la ruta del comprobante si la hay. Un pago equivocado se anula con otro renglón en negativo que lo
--     señala y lleva el motivo
--   - Las cuatro tablas solo se agregan y no tienen llave foránea a auth.users, igual que commission_ledger. Nadie las lee
--     ni las escribe por la API, tampoco la llave de servicio. Todo pasa por las funciones
--   - Admin. admin_close_royalty_month(mes), admin_record_instructor_payout(...), admin_void_instructor_payout(...) y
--     admin_instructor_balance(). Piden admin y dispositivo activo (course_admin_gate) y cada escritura deja su renglón en
--     la bitácora (log_course_action), sin la referencia ni la ruta
--   - Instructor. instr_my_payouts(), sus meses cerrados, lo pagado y lo pendiente. Solo lo suyo y sin la ruta del
--     comprobante ni el motivo de una anulación
--   - Ayudas internas sales_course_order_rows y sales_tax_order_rows, la cuenta de siempre orden por orden
--
-- Qué redefine, con la misma firma y las mismas columnas
--   - sales_course_rows (20270111000001). Usa el instructor del momento de la venta. Si no había, el primero con el que
--     un cierre anotó esa venta y, si ningún cierre la ha anotado con instructor, el que el curso tiene hoy
--   - sales_tax_rows (20270206000001). Sale de sales_tax_order_rows, así la cuenta vive en un solo lugar
--   - admin_royalty_report (20270206000001). Lo único distinto es que los títulos de cada renglón siguen al mismo
--     instructor que el dinero
--   - admin_action_group (20270121000005). Las acciones que empiezan con royalty_ van al grupo Regalía de la bitácora
--   Con eso el reporte del mes, la tabla del tablero y Mis ventas dejan de mover las ventas ya cobradas al cambiar el
--   instructor de un curso. La lista de ventas del instructor (instr_sales) no cambia y sigue al curso
--
-- La cuenta del cierre
--   - Cada venta usa los mismos pasos del reporte del mes, con su IVA, su devolución y su comisión. Los renglones de un mes
--     de venta se arman igual que royalty_report_rows, así que el cierre de un mes recién terminado da lo mismo que su
--     reporte
--   - Al cerrar el mes M se vuelve a calcular cada mes desde el primero cerrado hasta M. Un renglón nuevo guarda solo la
--     diferencia contra lo que ya estaba en los cierres anteriores. La suma de todos los cierres de un mes de venta es su
--     cuenta de hoy
--   - Si se borra la cuenta de un alumno sus órdenes desaparecen, pero la foto de esas ventas se queda y no hay ajuste
--   - Lo que le toca a cada instructor es la suma de sus renglones. Lo pendiente es eso menos sus pagos
--   - Una venta de un curso sin instructor va en el renglón con instructor null y no se le paga a nadie mientras el curso
--     no tenga uno. El primer cierre después de que el curso recibe instructor se la pasa a él como ajuste, una sola vez.
--     Si después el curso cambia otra vez de instructor, esa venta se queda con el primero
--
-- Lo que hay que saber
--   - El primer cierre puede ser de cualquier mes que ya terminó. Lo vendido antes de ese mes no entra en el libro
--   - Sin la tasa de IVA o sin la regalía de la plataforma guardadas no se cierra. La primera regalía que se guarda vale
--     desde siempre, así que guardarla después de cerrar le quitaría a los instructores parte de meses ya pagados
--   - Un pago no puede pasar de lo pendiente de ese instructor ni ser a la cuenta de quien lo registra
--   - El comprobante no se sube aquí. Se guarda solo el texto de su ruta, sin validar que el archivo exista
--   - No escribe commission_ledger ni credit_ledger y no cambia ningún monto de las órdenes
--
-- Es idempotente. Agrega una columna y cuatro tablas y no borra datos. Va después de 20270208000001_course_deletion.sql. Si
-- 20270111000001 o 20270206000001 se vuelven a correr, después va esta. Para deshacerla hay que volver a correr de
-- 20270111000001 la función sales_course_rows, de 20270206000001 sales_tax_rows y admin_royalty_report, de 20270121000005
-- admin_action_group, y quitar las funciones nuevas y el disparador orders_sale_instructor. La columna y las tablas se
-- conservan, porque son el rastro de lo que se pagó

-- ===================================================================== Requisitos
-- Se redefinen funciones que leen orders, el catálogo y las tasas. Sobre una base atrasada quedarían a medias, así que
-- antes de crear nada se revisa lo que usan
do $requisitos$
declare
  v_missing text[];
begin
  select array_agg(x.name order by x.name) into v_missing from (
    select 'public.' || f as name from unnest(array[
      'course_admin_gate()', 'instr_gate()', 'log_course_action(text, uuid, text, jsonb)', 'commission_settings()',
      'course_of_product(uuid)', 'sales_rows(timestamptz, timestamptz)', 'sales_course_rows(timestamptz, timestamptz)',
      'sales_tax_rows(timestamptz, timestamptz)', 'sales_royalty_rows(timestamptz, timestamptz)',
      'royalty_report_rows(timestamptz, timestamptz)', 'royalty_tax_settings(timestamptz)', 'royalty_tax_history()',
      'admin_royalty_report(date)', 'admin_action_group(text)'
    ]) as f
    where to_regprocedure('public.' || f) is null
    union all
    select 'public.' || t.name || '.' || c
    from (values
      ('orders', array['id', 'user_id', 'product_id', 'status', 'paid_at', 'charged_mxn', 'updated_at']),
      ('products', array['id', 'kind', 'subject_id', 'block_id', 'lesson_id']),
      ('subjects', array['id', 'title', 'instructor_id', 'status']),
      ('platform_royalty_terms', array['id', 'effective_from', 'shares']),
      ('platform_tax_terms', array['id', 'effective_from', 'iva_pct']),
      ('commission_ledger', array['order_id', 'kind', 'amount_mxn']),
      ('course_order_reversals', array['order_id']),
      ('admin_course_actions', array['action', 'target_id', 'detail']),
      ('instructor_profiles', array['user_id', 'display_name']),
      ('profiles', array['id', 'alias'])
    ) as t (name, cols), unnest(t.cols) as c
    where not exists (
      select 1 from pg_attribute a
      where a.attrelid = to_regclass('public.' || t.name) and a.attname = c and a.attnum > 0 and not a.attisdropped)
  ) x;
  if v_missing is not null then
    raise exception 'No se instaló el libro de pagos a instructores. A esta base le falta %', array_to_string(v_missing, ', ')
      using hint = 'Aplica primero las migraciones anteriores, hasta 20270208000001_course_deletion.sql';
  end if;
end
$requisitos$;

-- ===================================================================== El instructor de cada venta
-- La columna es solo del disparador. Al crear una orden pagada, o cuando pasa de pendiente a pagada, guarda el instructor
-- que el curso tiene en ese momento. Después no cambia. Una disputa ganada (de disputed a paid) no la vuelve a llenar, así
-- la venta de un curso que no tenía instructor no toma el que el curso tenga ese día. Lo que se mande en la columna se
-- ignora al llenarla, y cambiarla ya llena falla. Con app.sale_instructor_backfill en on, solo dentro de esta migración,
-- llena las órdenes cobradas de antes sin mover su updated_at, que orders_guard acaba de poner en ahora. Corre después de
-- orders_guard por el orden alfabético
create or replace function public.orders_sale_instructor() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_backfill boolean := coalesce(current_setting('app.sale_instructor_backfill', true), '') = 'on';
begin
  if tg_op = 'INSERT' then
    new.instructor_id_at_sale := null;
    if new.status = 'paid' then
      select s.instructor_id into new.instructor_id_at_sale
        from public.subjects s where s.id = public.course_of_product(new.product_id);
    end if;
    return new;
  end if;
  if old.instructor_id_at_sale is null and (
       (new.status = 'paid' and old.status = 'pending')
       or (v_backfill and new.status in ('paid', 'disputed', 'refunded'))) then
    new.instructor_id_at_sale := null;
    select s.instructor_id into new.instructor_id_at_sale
      from public.subjects s where s.id = public.course_of_product(new.product_id);
    if v_backfill then
      new.updated_at := old.updated_at;
    end if;
    return new;
  end if;
  if new.instructor_id_at_sale is distinct from old.instructor_id_at_sale then
    raise exception 'El instructor de una venta no cambia' using errcode = '42501';
  end if;
  return new;
end;
$$;

-- Solo la primera vez. Si la columna ya existe no se vuelve a llenar nada
do $columna$
begin
  if exists (
    select 1 from pg_attribute a
    where a.attrelid = 'public.orders'::regclass and a.attname = 'instructor_id_at_sale' and a.attnum > 0
      and not a.attisdropped
  ) then
    return;
  end if;
  -- Sin llave foránea, igual que commission_ledger. La venta sigue diciendo quién era su instructor aunque esa cuenta
  -- se borre
  alter table public.orders add column instructor_id_at_sale uuid;
  drop trigger if exists orders_sale_instructor on public.orders;
  create trigger orders_sale_instructor before insert or update on public.orders
    for each row execute function public.orders_sale_instructor();
  -- Las órdenes cobradas de antes, con el instructor que su curso tiene hoy. Solo cambia esta columna, así que los
  -- disparadores de update of status no corren
  perform set_config('app.sale_instructor_backfill', 'on', true);
  update public.orders set instructor_id_at_sale = null
    where status in ('paid', 'disputed', 'refunded') and instructor_id_at_sale is null;
  perform set_config('app.sale_instructor_backfill', '', true);
end
$columna$;
drop trigger if exists orders_sale_instructor on public.orders;
create trigger orders_sale_instructor before insert or update on public.orders
  for each row execute function public.orders_sale_instructor();

-- ===================================================================== El libro
-- El cierre de cada mes. month es el día 1
create table if not exists public.instructor_month_closes (
  month date primary key check (extract(day from month) = 1),
  closed_by uuid not null,
  closed_at timestamptz not null default now()
);

-- La foto de cada venta en el cierre donde apareció o cambió. La última de cada orden es lo que se sabe de ella. Sin llave
-- foránea a orders, para que la venta se quede aunque se borre la cuenta del alumno
create table if not exists public.instructor_close_orders (
  close_month date not null references public.instructor_month_closes (month),
  order_id uuid not null,
  source_month date not null,
  instructor_id uuid,
  term_id bigint,
  gross_mxn numeric not null,
  iva_mxn numeric not null,
  net_of_iva_mxn numeric not null,
  refunded_mxn numeric not null,
  commission_mxn numeric not null,
  primary key (close_month, order_id),
  constraint instructor_close_orders_month check (source_month <= close_month)
);
create index if not exists instructor_close_orders_latest
  on public.instructor_close_orders (order_id, close_month desc);

-- Los renglones de cada cierre por mes de venta e instructor. El del mismo mes es su cuenta y los de meses anteriores son
-- ajustes. instructor_id null junta los cursos sin instructor
create table if not exists public.instructor_close_lines (
  id bigint generated always as identity primary key,
  close_month date not null references public.instructor_month_closes (month),
  source_month date not null check (extract(day from source_month) = 1),
  instructor_id uuid,
  orders bigint not null,
  gross_mxn numeric(14, 2) not null,
  iva_mxn numeric(14, 2) not null,
  net_of_iva_mxn numeric(14, 2) not null,
  refunded_mxn numeric(14, 2) not null,
  commission_mxn numeric(14, 2) not null,
  royalty_base_mxn numeric(14, 2) not null,
  royalty_mxn numeric(14, 2) not null,
  balance_mxn numeric(14, 2) not null,
  constraint instructor_close_lines_month check (source_month <= close_month)
);
create unique index if not exists instructor_close_lines_one on public.instructor_close_lines
  (close_month, source_month, coalesce(instructor_id, '00000000-0000-0000-0000-000000000000'::uuid));
create index if not exists instructor_close_lines_instructor
  on public.instructor_close_lines (instructor_id, close_month);

-- Los pagos. Una anulación es otro renglón en negativo que señala al pago que anula, con su motivo en note
create table if not exists public.instructor_payouts (
  id bigint generated always as identity primary key,
  instructor_id uuid not null,
  month date not null references public.instructor_month_closes (month),
  amount_mxn numeric(14, 2) not null,
  paid_on date not null,
  reference text not null check (char_length(reference) between 1 and 120),
  receipt_path text check (char_length(receipt_path) between 1 and 300),
  corrects_id bigint unique references public.instructor_payouts (id),
  note text check (char_length(note) between 1 and 300),
  created_by uuid not null,
  created_at timestamptz not null default now(),
  constraint instructor_payouts_shape check (
    (corrects_id is null and amount_mxn > 0 and note is null)
    or (corrects_id is not null and amount_mxn < 0 and note is not null)
  )
);
create index if not exists instructor_payouts_instructor on public.instructor_payouts (instructor_id, id desc);

create or replace function public.instructor_ledger_append_only() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  raise exception 'El libro de pagos a instructores solo se agrega' using errcode = '42501';
end;
$$;
do $$
declare
  t text;
begin
  foreach t in array array['instructor_month_closes', 'instructor_close_orders', 'instructor_close_lines',
    'instructor_payouts'] loop
    execute format('drop trigger if exists %I on public.%I', t || '_append_only', t);
    execute format('create trigger %I before update or delete on public.%I for each row '
      'execute function public.instructor_ledger_append_only()', t || '_append_only', t);
    execute format('drop trigger if exists %I on public.%I', t || '_no_truncate', t);
    execute format('create trigger %I before truncate on public.%I for each statement '
      'execute function public.instructor_ledger_append_only()', t || '_no_truncate', t);
  end loop;
end $$;

-- Nadie las lee ni las escribe por la API. Todo pasa por las funciones
alter table public.instructor_month_closes enable row level security;
alter table public.instructor_close_orders enable row level security;
alter table public.instructor_close_lines enable row level security;
alter table public.instructor_payouts enable row level security;
revoke all on public.instructor_month_closes, public.instructor_close_orders, public.instructor_close_lines,
  public.instructor_payouts from public, anon, authenticated, service_role;
revoke all on sequence public.instructor_close_lines_id_seq, public.instructor_payouts_id_seq
  from public, anon, authenticated, service_role;

-- ===================================================================== La cuenta por orden
-- La de sales_course_rows con la orden y su fecha de pago. El instructor es el del momento de la venta. Si el curso no
-- tenía, el primero con el que un cierre anotó esa venta, y si ningún cierre la ha anotado con instructor, el que el curso
-- tiene hoy. Así una venta de un curso sin instructor pasa al primero que lo recibe una sola vez y ya no se mueve. El
-- reporte, Mis ventas y el cierre usan esta misma regla. Va después del libro porque lo lee
create or replace function public.sales_course_order_rows(p_from timestamptz, p_until timestamptz)
returns table (
  order_id uuid, paid_at timestamptz, instructor_id uuid, buyer text, gross_mxn numeric, net_mxn numeric,
  referred boolean, commission_mxn numeric, term_id bigint
)
language sql stable security definer set search_path = public, pg_temp as $$
  select r.order_id, r.paid_at,
    coalesce(o.instructor_id_at_sale,
      (select c.instructor_id from public.instructor_close_orders c
        where c.order_id = r.order_id and c.instructor_id is not null
        order by c.close_month limit 1),
      s.instructor_id),
    r.buyer, r.gross_mxn, r.net_mxn,
    exists (select 1 from public.commission_ledger l where l.order_id = r.order_id and l.kind = 'accrual'),
    coalesce((select sum(l.amount_mxn) from public.commission_ledger l
      where l.order_id = r.order_id and l.kind in ('accrual', 'reversal')), 0),
    (select t.id from public.platform_royalty_terms t where t.effective_from <= r.paid_at
      order by t.effective_from desc, t.id desc limit 1)
  from public.sales_rows(p_from, p_until) r
  join public.orders o on o.id = r.order_id
  join public.products p on p.id = o.product_id and p.kind <> 'plan'
  left join public.lessons le on le.id = p.lesson_id
  left join public.blocks b on b.id = coalesce(p.block_id, le.block_id)
  left join public.subjects s on s.id = coalesce(p.subject_id, b.subject_id)
$$;

-- La de 20270111000001, con las mismas columnas. Ahora sale de la de arriba
create or replace function public.sales_course_rows(p_from timestamptz, p_until timestamptz)
returns table (
  instructor_id uuid, buyer text, gross_mxn numeric, net_mxn numeric, referred boolean, commission_mxn numeric,
  term_id bigint
)
language sql stable security definer set search_path = public, pg_temp as $$
  select x.instructor_id, x.buyer, x.gross_mxn, x.net_mxn, x.referred, x.commission_mxn, x.term_id
  from public.sales_course_order_rows(p_from, p_until) x
$$;

-- La cuenta de sales_tax_rows (20270206000001) orden por orden, con la tasa vigente el día en que se cobró. Un cobro en
-- 0 no entra
create or replace function public.sales_tax_order_rows(p_from timestamptz, p_until timestamptz)
returns table (
  order_id uuid, paid_at timestamptz, instructor_id uuid, term_id bigint, gross_mxn numeric, iva_mxn numeric,
  net_of_iva_mxn numeric, refunded_mxn numeric, commission_mxn numeric
)
language sql stable security definer set search_path = public, pg_temp as $$
  select z.order_id, z.paid_at, z.instructor_id, z.term_id, z.gross_mxn, z.gross_mxn - z.sold, z.sold, z.sold - z.kept,
    z.commission_mxn
  from (
    select x.order_id, x.paid_at, x.instructor_id, x.term_id, x.gross_mxn, x.commission_mxn,
      round(x.gross_mxn / f.factor, 2) as sold, round(x.net_mxn / f.factor, 2) as kept
    from (
      select 1 + t.iva_pct / 100 as factor, t.effective_from as since,
        coalesce(lead(t.effective_from) over (order by t.effective_from, t.id), 'infinity'::timestamptz) as until_at
      from public.platform_tax_terms t
      union all
      select 1::numeric, '-infinity'::timestamptz, coalesce(min(t.effective_from), 'infinity'::timestamptz)
      from public.platform_tax_terms t
    ) f
    cross join lateral public.sales_course_order_rows(greatest(p_from, f.since), least(p_until, f.until_at)) x
    where f.since < f.until_at and f.since < p_until and f.until_at > p_from and x.gross_mxn > 0
  ) z
$$;

-- La de 20270206000001, con las mismas columnas. Ahora sale de la de arriba
create or replace function public.sales_tax_rows(p_from timestamptz, p_until timestamptz)
returns table (
  instructor_id uuid, term_id bigint, gross_mxn numeric, iva_mxn numeric, net_of_iva_mxn numeric, refunded_mxn numeric,
  commission_mxn numeric
)
language sql stable security definer set search_path = public, pg_temp as $$
  select x.instructor_id, x.term_id, x.gross_mxn, x.iva_mxn, x.net_of_iva_mxn, x.refunded_mxn, x.commission_mxn
  from public.sales_tax_order_rows(p_from, p_until) x
$$;

-- ===================================================================== Bitácora del admin
-- Se suman los tipos nuevos a los que ya existan en el CHECK, sin reemplazar la lista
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
    from unnest(v_current || array['royalty_month_closed', 'royalty_payout_recorded', 'royalty_payout_voided']) as x;
  alter table public.admin_course_actions drop constraint if exists admin_course_actions_action_check;
  execute format(
    'alter table public.admin_course_actions add constraint admin_course_actions_action_check check (action in (%s))',
    (select string_agg(quote_literal(x), ', ') from unnest(v_all) as x)
  );
end $$;

-- La de 20270121000005. Lo único distinto es que todo lo que empieza con royalty_ va al grupo de la regalía
create or replace function public.admin_action_group(p_action text) returns text
language sql immutable set search_path = public, pg_temp as $$
  select case
    when p_action in ('price_added', 'product_created', 'product_updated') then 'prices'
    when p_action like 'coupon\_%' then 'coupons'
    when p_action like 'royalty\_%' then 'royalty'
    when p_action like 'commission\_%' or p_action like 'promoter\_%' then 'commissions'
    when p_action in ('feature_flag_set', 'setting_updated') then 'settings'
    when p_action in ('access_granted', 'access_revoked', 'access_revoked_sanction') then 'access'
    when p_action in ('role_changed', 'instructor_role_set', 'subject_instructor_set') then 'roles'
    when p_action like 'user\_%' then 'accounts'
    when p_action like 'course\_%' or p_action like 'lesson\_%' or p_action like 'upcoming\_%'
      or p_action like 'blog\_%' or p_action like 'review\_%' or p_action like 'study_group\_%'
      or p_action like 'instructor\_%'
      or p_action in ('free_sample_set', 'support_set', 'booking_url_set') then 'content'
    else 'other'
  end
$$;

-- ===================================================================== Cerrar un mes
-- Cierra el mes que se pide, en la hora de la plataforma. Tiene que haber terminado y ser el que sigue del último cerrado.
-- El primero puede ser cualquiera desde 2020. Sin tasa de IVA guardada no se cierra, porque la cuenta saldría más alta.
-- Sin la regalía de la plataforma tampoco. Saldría más alta igual, y la primera regalía que se guarda vale desde siempre,
-- así que el cierre siguiente le restaría a cada instructor la regalía de los meses que ya se le pagaron completos.
-- Devuelve el mes cerrado
create or replace function public.admin_close_royalty_month(p_month date) returns date
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_tz text := coalesce(public.commission_settings() ->> 'timezone', 'America/Mexico_City');
  v_today date;
  v_month date;
  v_last date;
  v_first date;
  v_from timestamptz;
  v_until timestamptz;
  v_lines integer;
  v_adjustments integer;
  v_owed numeric;
begin
  perform public.course_admin_gate();
  if p_month is null or not isfinite(p_month) then
    raise exception 'Elige el mes que vas a cerrar' using errcode = '22023';
  end if;
  v_today := date_trunc('month', now() at time zone v_tz)::date;
  v_month := date_trunc('month', p_month::timestamp)::date;
  if v_month >= v_today then
    raise exception 'Un mes se cierra cuando ya terminó' using errcode = '22023';
  end if;
  if v_month < date '2020-01-01' then
    raise exception 'Ese mes no tiene reporte' using errcode = '22023';
  end if;
  if not exists (select 1 from public.platform_tax_terms) then
    raise exception 'Guarda primero la tasa de IVA. Sin ella el cierre saldría más alto de lo que es'
      using errcode = '22023';
  end if;
  if not exists (select 1 from public.platform_royalty_terms) then
    raise exception 'Guarda primero la regalía de la plataforma. Sin ella el cierre le daría al instructor toda la base'
      using errcode = '22023';
  end if;
  -- Uno a la vez. Cerrar, pagar y anular comparten el candado
  perform pg_advisory_xact_lock(hashtext('studiare.instructor_payouts'));
  select max(c.month), min(c.month) into v_last, v_first from public.instructor_month_closes c;
  if v_last is not null and v_month <= v_last then
    raise exception 'Ese mes ya está cerrado' using errcode = '22023';
  end if;
  if v_last is not null and v_month <> (v_last + interval '1 month')::date then
    raise exception 'Los meses se cierran en orden. Falta cerrar el de %',
      to_char(v_last + interval '1 month', 'MM/YYYY') using errcode = '22023';
  end if;
  v_first := coalesce(v_first, v_month);
  v_from := v_first::timestamp at time zone v_tz;
  v_until := (v_month::timestamp + interval '1 month') at time zone v_tz;

  insert into public.instructor_month_closes (month, closed_by) values (v_month, auth.uid());

  -- La foto de cada venta nueva o que cambió desde el último cierre. Una orden que ya no existe conserva su última foto.
  -- El instructor sale de sales_course_order_rows, que para una venta sin instructor usa el primero con el que un cierre
  -- la anotó. Así pasa de sin instructor al que recibe el curso una sola vez y un cambio posterior ya no la mueve
  insert into public.instructor_close_orders (close_month, order_id, source_month, instructor_id, term_id, gross_mxn,
    iva_mxn, net_of_iva_mxn, refunded_mxn, commission_mxn)
  select v_month, x.order_id, x.source_month, x.instructor_id, x.term_id, x.gross_mxn, x.iva_mxn, x.net_of_iva_mxn,
    x.refunded_mxn, x.commission_mxn
  from (
    select r.order_id, date_trunc('month', r.paid_at at time zone v_tz)::date as source_month, r.instructor_id,
      r.term_id, r.gross_mxn, r.iva_mxn, r.net_of_iva_mxn, r.refunded_mxn, r.commission_mxn
    from public.sales_tax_order_rows(v_from, v_until) r
  ) x
  left join lateral (
    select c.* from public.instructor_close_orders c
    where c.order_id = x.order_id
    order by c.close_month desc limit 1
  ) l on true
  where l.order_id is null
     or (l.source_month, l.instructor_id, l.term_id, l.gross_mxn, l.iva_mxn, l.net_of_iva_mxn, l.refunded_mxn,
         l.commission_mxn)
        is distinct from (x.source_month, x.instructor_id, x.term_id, x.gross_mxn, x.iva_mxn, x.net_of_iva_mxn,
         x.refunded_mxn, x.commission_mxn);

  -- Cada mes de venta con lo que se sabe hoy, con los mismos pasos de royalty_report_rows. El renglón nuevo es la
  -- diferencia contra la suma de los cierres anteriores. El del mes que se cierra va siempre, los ajustes solo si algo
  -- cambió
  with latest as (
    select distinct on (l.order_id) l.*
    from public.instructor_close_orders l
    order by l.order_id, l.close_month desc
  ), sold as (
    select x.source_month, x.instructor_id, count(*) as n, sum(x.gross_mxn) as gross, sum(x.iva_mxn) as iva,
      sum(x.net_of_iva_mxn) as net_of_iva, sum(x.refunded_mxn) as refunded, sum(x.commission_mxn) as commission,
      sum(x.net_of_iva_mxn - x.refunded_mxn - x.commission_mxn) as base
    from latest x
    group by x.source_month, x.instructor_id
  ), bases as (
    select x.source_month, x.instructor_id, x.term_id,
      sum(x.net_of_iva_mxn - x.refunded_mxn - x.commission_mxn) as base
    from latest x
    where x.instructor_id is not null and x.term_id is not null
    group by x.source_month, x.instructor_id, x.term_id
  ), royalty as (
    select g.source_month, g.instructor_id, round(sum(g.base * (e.value ->> 'pct')::numeric / 100), 2) as amount
    from bases g
    join public.platform_royalty_terms t on t.id = g.term_id
    cross join lateral jsonb_array_elements(t.shares) as e(value)
    where g.base > 0 and jsonb_array_length(t.shares) > 0
    group by g.source_month, g.instructor_id
  ), today as (
    select s.source_month, s.instructor_id, s.n as orders, s.gross::numeric(14, 2) as gross_mxn,
      s.iva::numeric(14, 2) as iva_mxn, s.net_of_iva::numeric(14, 2) as net_of_iva_mxn,
      s.refunded::numeric(14, 2) as refunded_mxn, s.commission::numeric(14, 2) as commission_mxn,
      s.base::numeric(14, 2) as royalty_base_mxn, coalesce(y.amount, 0)::numeric(14, 2) as royalty_mxn,
      (s.base - coalesce(y.amount, 0))::numeric(14, 2) as balance_mxn
    from sold s
    left join royalty y on y.source_month = s.source_month and y.instructor_id = s.instructor_id
  ), delta as (
    select d.source_month, d.instructor_id, sum(d.orders) as orders, sum(d.gross_mxn) as gross_mxn,
      sum(d.iva_mxn) as iva_mxn, sum(d.net_of_iva_mxn) as net_of_iva_mxn, sum(d.refunded_mxn) as refunded_mxn,
      sum(d.commission_mxn) as commission_mxn, sum(d.royalty_base_mxn) as royalty_base_mxn,
      sum(d.royalty_mxn) as royalty_mxn, sum(d.balance_mxn) as balance_mxn
    from (
      select t.source_month, t.instructor_id, t.orders, t.gross_mxn, t.iva_mxn, t.net_of_iva_mxn, t.refunded_mxn,
        t.commission_mxn, t.royalty_base_mxn, t.royalty_mxn, t.balance_mxn
      from today t
      union all
      select l.source_month, l.instructor_id, -l.orders, -l.gross_mxn, -l.iva_mxn, -l.net_of_iva_mxn, -l.refunded_mxn,
        -l.commission_mxn, -l.royalty_base_mxn, -l.royalty_mxn, -l.balance_mxn
      from public.instructor_close_lines l
    ) d
    group by d.source_month, d.instructor_id
  )
  insert into public.instructor_close_lines (close_month, source_month, instructor_id, orders, gross_mxn, iva_mxn,
    net_of_iva_mxn, refunded_mxn, commission_mxn, royalty_base_mxn, royalty_mxn, balance_mxn)
  select v_month, d.source_month, d.instructor_id, d.orders, d.gross_mxn, d.iva_mxn, d.net_of_iva_mxn, d.refunded_mxn,
    d.commission_mxn, d.royalty_base_mxn, d.royalty_mxn, d.balance_mxn
  from delta d
  where d.source_month = v_month
     or (d.orders, d.gross_mxn, d.iva_mxn, d.net_of_iva_mxn, d.refunded_mxn, d.commission_mxn, d.royalty_base_mxn,
         d.royalty_mxn, d.balance_mxn) <> (0, 0, 0, 0, 0, 0, 0, 0, 0);

  select count(*), count(*) filter (where l.source_month < v_month),
    coalesce(sum(l.balance_mxn) filter (where l.instructor_id is not null), 0)
    into v_lines, v_adjustments, v_owed
    from public.instructor_close_lines l where l.close_month = v_month;
  perform public.log_course_action('royalty_month_closed', null, v_month::text, jsonb_build_object(
    'month', v_month, 'lines', v_lines, 'adjustments', v_adjustments, 'owed_mxn', v_owed));
  return v_month;
end;
$$;

-- ===================================================================== Pagos
-- Lo que le toca a un instructor en todos los cierres menos lo que ya se le pagó
create or replace function public.instructor_pending_mxn(p_instructor uuid) returns numeric
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce((select sum(l.balance_mxn) from public.instructor_close_lines l where l.instructor_id = p_instructor), 0)
    - coalesce((select sum(p.amount_mxn) from public.instructor_payouts p where p.instructor_id = p_instructor), 0)
$$;

-- Anota una transferencia que el admin ya hizo. month es el mes cerrado que paga. La ruta del comprobante es opcional, solo
-- texto, sin .. ni / al principio. Devuelve el id del pago
create or replace function public.admin_record_instructor_payout(
  p_instructor uuid,
  p_month date,
  p_amount numeric,
  p_paid_on date,
  p_reference text,
  p_receipt_path text default null
) returns bigint
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_tz text := coalesce(public.commission_settings() ->> 'timezone', 'America/Mexico_City');
  v_ref text := btrim(coalesce(p_reference, ''));
  v_path text := nullif(btrim(coalesce(p_receipt_path, '')), '');
  v_month date;
  v_pending numeric;
  v_id bigint;
begin
  perform public.course_admin_gate();
  if p_instructor is null then
    raise exception 'Elige al instructor' using errcode = '22023';
  end if;
  if p_instructor = auth.uid() then
    raise exception 'No puedes registrar un pago a tu propia cuenta' using errcode = '22023';
  end if;
  if p_month is null or not isfinite(p_month) then
    raise exception 'Elige el mes cerrado que paga' using errcode = '22023';
  end if;
  if p_amount is null or p_amount <= 0 or p_amount <> round(p_amount, 2) then
    raise exception 'El monto va en pesos, mayor que cero y con hasta dos decimales' using errcode = '22023';
  end if;
  if p_paid_on is null or not isfinite(p_paid_on) or p_paid_on < date '2020-01-01'
     or p_paid_on > (now() at time zone v_tz)::date then
    raise exception 'La fecha del pago va desde 2020 y hasta hoy' using errcode = '22023';
  end if;
  if char_length(v_ref) not between 1 and 120 then
    raise exception 'Escribe la referencia de la transferencia, de 1 a 120 caracteres' using errcode = '22023';
  end if;
  if v_path is not null and (char_length(v_path) > 300 or v_path !~ '^[A-Za-z0-9_-][A-Za-z0-9._/ -]*$'
     or strpos(v_path, '..') > 0 or strpos(v_path, '//') > 0) then
    raise exception 'La ruta del comprobante no es válida. Usa letras sin acento, números, guiones, puntos y /'
      using errcode = '22023';
  end if;
  v_month := date_trunc('month', p_month::timestamp)::date;
  perform pg_advisory_xact_lock(hashtext('studiare.instructor_payouts'));
  if not exists (select 1 from public.instructor_month_closes c where c.month = v_month) then
    raise exception 'Ese mes no está cerrado. Ciérralo antes de registrar su pago' using errcode = '22023';
  end if;
  v_pending := public.instructor_pending_mxn(p_instructor);
  if v_pending <= 0 then
    raise exception 'Ese instructor no tiene saldo por pagar' using errcode = '22023';
  end if;
  if p_amount > v_pending then
    raise exception 'El pago es mayor a lo pendiente, que es de % pesos', v_pending using errcode = '22023';
  end if;
  insert into public.instructor_payouts (instructor_id, month, amount_mxn, paid_on, reference, receipt_path, created_by)
    values (p_instructor, v_month, p_amount, p_paid_on, v_ref, v_path, auth.uid())
    returning id into v_id;
  perform public.log_course_action('royalty_payout_recorded', p_instructor, v_id::text, jsonb_build_object(
    'month', v_month, 'amount_mxn', p_amount, 'paid_on', p_paid_on, 'receipt', v_path is not null));
  return v_id;
end;
$$;

-- Anula un pago anotado por error con un renglón en negativo que lo señala. El pago original no se toca y lo pendiente
-- vuelve a subir. Un pago se anula una sola vez. Devuelve el id de la anulación
create or replace function public.admin_void_instructor_payout(p_payout bigint, p_reason text) returns bigint
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_tz text := coalesce(public.commission_settings() ->> 'timezone', 'America/Mexico_City');
  v_reason text := btrim(coalesce(p_reason, ''));
  v_row public.instructor_payouts%rowtype;
  v_id bigint;
begin
  perform public.course_admin_gate();
  if char_length(v_reason) not between 3 and 300 then
    raise exception 'Escribe por qué se anula, de 3 a 300 caracteres' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtext('studiare.instructor_payouts'));
  select * into v_row from public.instructor_payouts p where p.id = p_payout;
  if v_row.id is null or v_row.corrects_id is not null then
    raise exception 'Ese pago no existe' using errcode = '22023';
  end if;
  if v_row.instructor_id = auth.uid() then
    raise exception 'No puedes anular un pago a tu propia cuenta' using errcode = '22023';
  end if;
  if exists (select 1 from public.instructor_payouts p where p.corrects_id = v_row.id) then
    raise exception 'Ese pago ya está anulado' using errcode = '22023';
  end if;
  insert into public.instructor_payouts (instructor_id, month, amount_mxn, paid_on, reference, corrects_id, note,
    created_by)
    values (v_row.instructor_id, v_row.month, -v_row.amount_mxn, (now() at time zone v_tz)::date, v_row.reference,
      v_row.id, v_reason, auth.uid())
    returning id into v_id;
  perform public.log_course_action('royalty_payout_voided', v_row.instructor_id, v_id::text, jsonb_build_object(
    'month', v_row.month, 'amount_mxn', v_row.amount_mxn, 'payout_id', v_row.id));
  return v_id;
end;
$$;

-- ===================================================================== Lo que ve el admin
-- El estado del libro. closed_through es el último mes cerrado y next_month el que sigue, null si todavía no hay ninguno.
-- rows es lo de cada instructor, lo que le toca en todos los cierres, lo pagado y lo pendiente. unassigned_mxn es lo de
-- las ventas de cursos que todavía no tienen instructor. Pasa al que reciba el curso en el cierre siguiente. closes son
-- los últimos 36 cierres y payouts los últimos 100 pagos, con sus anulaciones
create or replace function public.admin_instructor_balance() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_tz text := coalesce(public.commission_settings() ->> 'timezone', 'America/Mexico_City');
  v_last date;
begin
  perform public.course_admin_gate();
  select max(c.month) into v_last from public.instructor_month_closes c;
  return jsonb_build_object(
    'current_month', date_trunc('month', now() at time zone v_tz)::date,
    'closed_through', v_last,
    'next_month', (v_last + interval '1 month')::date,
    'closes', coalesce((
      select jsonb_agg(jsonb_build_object(
        'month', c.month, 'closed_at', c.closed_at, 'closed_by', pr.alias::text,
        'owed_mxn', coalesce(t.owed, 0), 'adjustments_mxn', coalesce(t.adjustments, 0)
      ) order by c.month desc)
      from (select * from public.instructor_month_closes x order by x.month desc limit 36) c
      left join public.profiles pr on pr.id = c.closed_by
      left join lateral (
        select sum(l.balance_mxn) filter (where l.instructor_id is not null) as owed,
          sum(l.balance_mxn) filter (where l.instructor_id is not null and l.source_month < l.close_month)
            as adjustments
        from public.instructor_close_lines l where l.close_month = c.month
      ) t on true
    ), '[]'::jsonb),
    'rows', coalesce((
      select jsonb_agg(jsonb_build_object(
        'instructor_id', b.instructor_id, 'name', coalesce(ip.display_name, pr.alias::text),
        'owed_mxn', b.owed, 'paid_mxn', b.paid, 'pending_mxn', b.owed - b.paid
      ) order by b.owed - b.paid desc, coalesce(ip.display_name, pr.alias::text) nulls last, b.instructor_id)
      from (
        select x.instructor_id, sum(x.owed)::numeric(14, 2) as owed, sum(x.paid)::numeric(14, 2) as paid
        from (
          select l.instructor_id, l.balance_mxn as owed, 0::numeric as paid
          from public.instructor_close_lines l where l.instructor_id is not null
          union all
          select p.instructor_id, 0::numeric, p.amount_mxn from public.instructor_payouts p
        ) x
        group by x.instructor_id
      ) b
      left join public.instructor_profiles ip on ip.user_id = b.instructor_id
      left join public.profiles pr on pr.id = b.instructor_id
    ), '[]'::jsonb),
    'unassigned_mxn', coalesce((
      select sum(l.balance_mxn) from public.instructor_close_lines l where l.instructor_id is null), 0),
    'payouts', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.id, 'instructor_id', p.instructor_id, 'name', coalesce(ip.display_name, pr.alias::text),
        'month', p.month, 'amount_mxn', p.amount_mxn, 'paid_on', p.paid_on, 'reference', p.reference,
        'receipt_path', p.receipt_path, 'note', p.note, 'corrects_id', p.corrects_id,
        'voided', exists (select 1 from public.instructor_payouts v where v.corrects_id = p.id),
        'created_at', p.created_at, 'created_by', cb.alias::text
      ) order by p.id desc)
      from (select * from public.instructor_payouts x order by x.id desc limit 100) p
      left join public.instructor_profiles ip on ip.user_id = p.instructor_id
      left join public.profiles pr on pr.id = p.instructor_id
      left join public.profiles cb on cb.id = p.created_by
    ), '[]'::jsonb)
  );
end;
$$;

-- ===================================================================== Lo que ve el instructor
-- Solo lo suyo. Por cada mes cerrado, lo que le tocó en ese cierre (con los ajustes de meses anteriores aparte) y lo que
-- se le pagó por ese mes. Los totales y los últimos 50 pagos, sin la ruta del comprobante ni el motivo de una anulación
create or replace function public.instr_my_payouts() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_me uuid;
  v_owed numeric;
  v_paid numeric;
begin
  perform public.instr_gate();
  v_me := auth.uid();
  select coalesce(sum(l.balance_mxn), 0) into v_owed from public.instructor_close_lines l where l.instructor_id = v_me;
  select coalesce(sum(p.amount_mxn), 0) into v_paid from public.instructor_payouts p where p.instructor_id = v_me;
  return jsonb_build_object(
    'closed_through', (select max(c.month) from public.instructor_month_closes c),
    'owed_mxn', v_owed,
    'paid_mxn', v_paid,
    'pending_mxn', v_owed - v_paid,
    'months', coalesce((
      select jsonb_agg(jsonb_build_object(
        'month', m.month, 'owed_mxn', m.owed, 'adjustments_mxn', m.adjustments, 'paid_mxn', m.paid
      ) order by m.month desc)
      from (
        select x.month, sum(x.owed)::numeric(14, 2) as owed, sum(x.adjustments)::numeric(14, 2) as adjustments,
          sum(x.paid)::numeric(14, 2) as paid
        from (
          select l.close_month as month, l.balance_mxn as owed,
            case when l.source_month < l.close_month then l.balance_mxn else 0 end as adjustments, 0::numeric as paid
          from public.instructor_close_lines l where l.instructor_id = v_me
          union all
          select p.month, 0::numeric, 0::numeric, p.amount_mxn
          from public.instructor_payouts p where p.instructor_id = v_me
        ) x
        group by x.month
        order by x.month desc
        limit 24
      ) m
    ), '[]'::jsonb),
    'payouts', coalesce((
      select jsonb_agg(jsonb_build_object(
        'month', p.month, 'amount_mxn', p.amount_mxn, 'paid_on', p.paid_on, 'reference', p.reference,
        'voids', p.corrects_id is not null
      ) order by p.id desc)
      from (
        select * from public.instructor_payouts x where x.instructor_id = v_me order by x.id desc limit 50
      ) p
    ), '[]'::jsonb)
  );
end;
$$;

-- ===================================================================== El reporte del mes
-- La de 20270206000001. Lo único distinto es que los títulos de cada renglón van con el instructor de la venta, el mismo
-- del dinero y con la misma regla (sales_course_order_rows), y no con el que el curso tiene hoy
create or replace function public.admin_royalty_report(p_month date default null) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_tz text := coalesce(public.commission_settings() ->> 'timezone', 'America/Mexico_City');
  v_taxes jsonb;
  v_today date;
  v_month date;
  v_from timestamptz;
  v_until timestamptz;
  v_body jsonb;
begin
  perform public.course_admin_gate();
  v_today := date_trunc('month', now() at time zone v_tz)::date;
  v_month := date_trunc('month', coalesce(p_month, v_today)::timestamp)::date;
  if v_month > v_today or v_month < date '2020-01-01' then
    raise exception 'Ese mes no tiene reporte' using errcode = '22023';
  end if;
  v_from := v_month::timestamp at time zone v_tz;
  v_until := (v_month::timestamp + interval '1 month') at time zone v_tz;
  -- Cada mes tiene una sola tasa, la que valía el día 1
  v_taxes := public.royalty_tax_settings(v_from);

  with titles as (
    select x.instructor_id, jsonb_agg(distinct s.title order by s.title) as courses
    from public.sales_course_order_rows(v_from, v_until) x
    join public.orders o on o.id = x.order_id
    join public.products p on p.id = o.product_id
    left join public.lessons le on le.id = p.lesson_id
    left join public.blocks b on b.id = coalesce(p.block_id, le.block_id)
    join public.subjects s on s.id = coalesce(p.subject_id, b.subject_id)
    where x.gross_mxn > 0
    group by x.instructor_id
  ), listed as (
    select m.instructor_id, m.orders, m.gross_mxn, m.iva_mxn, m.net_of_iva_mxn, m.refunded_mxn, m.commission_mxn,
      m.royalty_base_mxn, m.royalty_mxn,
      -- Sin instructor el dinero todavía no le toca a nadie, así que no se mezcla con lo que hay que pagar
      case when m.instructor_id is null then 0 else m.balance_mxn end::numeric(14, 2) as balance_mxn,
      case when m.instructor_id is null then m.balance_mxn else 0 end::numeric(14, 2) as unassigned_mxn,
      coalesce(ip.display_name, pr.alias::text) as shown_name, coalesce(t.courses, '[]'::jsonb) as courses,
      -- Sin instructor no se le paga a nadie, así que tampoco hay a quién retenerle
      case when m.instructor_id is null then 0 else
        round(greatest(m.balance_mxn, 0) * (v_taxes ->> 'isrWithholdingPct')::numeric / 100, 2)
      end::numeric(14, 2) as isr,
      case when m.instructor_id is null then 0 else
        round(greatest(m.balance_mxn, 0) * (v_taxes ->> 'ivaWithholdingPct')::numeric / 100, 2)
      end::numeric(14, 2) as withheld
    from public.royalty_report_rows(v_from, v_until) m
    left join titles t on t.instructor_id is not distinct from m.instructor_id
    left join public.instructor_profiles ip on ip.user_id = m.instructor_id
    left join public.profiles pr on pr.id = m.instructor_id
  ), sums as (
    -- all_rows es true en el total de todo y false en el de los instructores
    select a.all_rows, jsonb_build_object(
      'orders', coalesce(sum(l.orders), 0), 'gross_mxn', coalesce(sum(l.gross_mxn), 0),
      'iva_mxn', coalesce(sum(l.iva_mxn), 0), 'net_of_iva_mxn', coalesce(sum(l.net_of_iva_mxn), 0),
      'refunded_mxn', coalesce(sum(l.refunded_mxn), 0), 'commission_mxn', coalesce(sum(l.commission_mxn), 0),
      'royalty_base_mxn', coalesce(sum(l.royalty_base_mxn), 0), 'royalty_mxn', coalesce(sum(l.royalty_mxn), 0),
      'balance_mxn', coalesce(sum(l.balance_mxn), 0), 'unassigned_mxn', coalesce(sum(l.unassigned_mxn), 0),
      'isr_withholding_mxn', coalesce(sum(l.isr), 0), 'iva_withholding_mxn', coalesce(sum(l.withheld), 0)
    ) as body
    from (values (true), (false)) as a(all_rows)
    left join listed l on a.all_rows or l.instructor_id is not null
    group by a.all_rows
  )
  select jsonb_build_object(
    'rows', coalesce(jsonb_agg(jsonb_build_object(
      'instructor_id', l.instructor_id, 'name', l.shown_name, 'courses', l.courses, 'orders', l.orders,
      'gross_mxn', l.gross_mxn, 'iva_mxn', l.iva_mxn, 'net_of_iva_mxn', l.net_of_iva_mxn,
      'refunded_mxn', l.refunded_mxn, 'commission_mxn', l.commission_mxn, 'royalty_base_mxn', l.royalty_base_mxn,
      'royalty_mxn', l.royalty_mxn, 'balance_mxn', l.balance_mxn, 'unassigned_mxn', l.unassigned_mxn,
      'isr_withholding_mxn', l.isr, 'iva_withholding_mxn', l.withheld
    ) order by (l.instructor_id is null), l.balance_mxn desc, l.shown_name nulls last, l.instructor_id), '[]'::jsonb),
    'instructors', (select s.body from sums s where not s.all_rows),
    'total', (select s.body from sums s where s.all_rows)
  ) into v_body
  from listed l;

  return v_body || jsonb_build_object(
    'month', v_month,
    'taxes', v_taxes,
    'history', public.royalty_tax_history(),
    'unassigned', coalesce((select jsonb_agg(s.title order by s.title) from public.subjects s
      where s.instructor_id is null and s.status <> 'archived'), '[]'::jsonb)
  );
end;
$$;

-- ===================================================================== Permisos de las funciones
do $$
declare
  f text;
begin
  -- Internas y disparadores. Nadie las llama por la API
  foreach f in array array[
    'orders_sale_instructor()', 'instructor_ledger_append_only()', 'instructor_pending_mxn(uuid)',
    'sales_course_order_rows(timestamptz, timestamptz)', 'sales_course_rows(timestamptz, timestamptz)',
    'sales_tax_order_rows(timestamptz, timestamptz)', 'sales_tax_rows(timestamptz, timestamptz)',
    'admin_action_group(text)'
  ] loop
    execute format('revoke all on function public.%s from public, anon, authenticated, service_role', f);
  end loop;
  -- Con sesión. Cada una revisa por dentro quién llama
  foreach f in array array[
    'admin_close_royalty_month(date)', 'admin_record_instructor_payout(uuid, date, numeric, date, text, text)',
    'admin_void_instructor_payout(bigint, text)', 'admin_instructor_balance()', 'admin_royalty_report(date)',
    'instr_my_payouts()'
  ] loop
    execute format('revoke all on function public.%s from public, anon, authenticated, service_role', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

-- La comprobación de solo lectura está en docs/DESPLIEGUE.md. Lo que hace lo revisa instructor_payouts_test.sql
