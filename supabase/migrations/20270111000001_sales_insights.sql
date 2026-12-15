-- Ventas para el tablero del admin. La gráfica de ingresos y alumnos, la tabla de ventas por instructor y una compra
-- por su id para abrirla desde un aviso (contrato en src/data/admin/sales/types.ts).
--
-- Qué agrega
--   - admin_sales_series(p_range). Los puntos de la gráfica, el total del rango y el total del rango anterior
--   - admin_sales_by_instructor(p_range). Un renglón por instructor con ventas en el rango, con la regalía de la
--     plataforma y lo que cobra el instructor
--   - admin_order(p_order). Una compra con la misma forma que admin_list_orders
--   - platform_royalty_terms, las partes de la regalía con su fecha, y admin_royalty, admin_set_royalty y
--     admin_royalty_split(p_range), lo que le toca a cada parte
--   - Ayudas internas, sales_window (dónde empieza y termina cada rango), sales_rows (cada cobro con lo que queda
--     después de devoluciones), sales_course_rows (cada cobro de un curso con su instructor, su comisión y su término
--     de regalía), sales_royalty_rows (la base de la regalía) y sales_stamp (la fecha con la hora de la plataforma)
--
-- La regalía
--   El instructor cobra lo que generan sus cursos, menos lo devuelto, menos las comisiones de promotores y menos la
--   regalía por uso de la plataforma, que se reparte entre varias partes. Quiénes son y cuánto les toca lo captura el
--   admin y vive solo en la base, nunca en el código. Cada venta usa el término vigente el día de su pago, así cambiar
--   un porcentaje no mueve el balance de lo ya vendido. El primer término que se guarda vale para todo lo anterior
--
-- Qué es una venta
--   - Una orden de curso que se pagó. Su monto es lo cobrado en dinero (charged_mxn) en la fecha del pago. En una
--     compra de carrito cada producto es su propia orden con su propio cobro, así que cada renglón va con su curso
--     y las compras de varios cursos se reparten solas
--   - Una factura pagada de un plan en pesos, en la fecha del pago
--   - Lo devuelto o perdido en un contracargo vale cero en la fecha en que se pagó. Una disputa abierta todavía no
--     es una pérdida y sigue contando
--   - Alumnos son las cuentas distintas que compraron en ese periodo, aunque después hayan pedido su devolución.
--     Una factura en cero (una prueba gratis) no es una compra
--
-- Los rangos, con la hora de la plataforma (commission_settings, America/Mexico_City por omisión)
--   1D   las últimas 24 horas, por hora
--   5D   hoy y los cuatro días anteriores, por día
--   1M   desde el mismo día del mes pasado, por día
--   6M   este mes y los cinco anteriores, por mes
--   YTD  desde el 1 de enero, por mes
--   1A   este mes y los once anteriores, por mes
--   5A   este mes y los 59 anteriores, por mes
--   MAX  desde la primera venta, por mes hasta cinco años y por año después. Con poca historia empieza seis meses
--        atrás para que haya una línea que ver
-- El rango anterior es el mismo corrido hacia atrás (un día, cinco días, un mes, seis meses, un año o cinco años) y
-- termina a la misma altura que el de hoy, así se compara lo mismo con lo mismo. MAX no tiene anterior
--
-- Salvo los términos de la regalía, solo lee. Es idempotente. Se corre después de
-- 20270109000001_course_cart_mercadopago.sql

-- ===================================================================== Bitácora del admin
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
    from unnest(v_current || array['royalty_updated']) as x;
  alter table public.admin_course_actions drop constraint if exists admin_course_actions_action_check;
  execute format(
    'alter table public.admin_course_actions add constraint admin_course_actions_action_check check (action in (%s))',
    (select string_agg(quote_literal(x), ', ' order by x) from unnest(v_all) as x));
end $$;

-- ===================================================================== Los términos de la regalía
-- Solo se agrega. shares es [{label, pct}] en el orden en que se muestran, y vacío es que desde ahí no se retiene nada
create table if not exists public.platform_royalty_terms (
  id bigint generated always as identity primary key,
  effective_from timestamptz not null,
  shares jsonb not null check (jsonb_typeof(shares) = 'array' and jsonb_array_length(shares) <= 6),
  created_by uuid,
  created_at timestamptz not null default now()
);
create index if not exists platform_royalty_terms_from on public.platform_royalty_terms (effective_from desc, id desc);
alter table public.platform_royalty_terms enable row level security;
revoke all on public.platform_royalty_terms from public, anon, authenticated, service_role;

create or replace function public.platform_royalty_append_only() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  raise exception 'Los términos de la regalía solo se agregan' using errcode = '42501';
end;
$$;
drop trigger if exists platform_royalty_terms_append_only on public.platform_royalty_terms;
create trigger platform_royalty_terms_append_only before update or delete on public.platform_royalty_terms
  for each row execute function public.platform_royalty_append_only();
drop trigger if exists platform_royalty_terms_no_truncate on public.platform_royalty_terms;
create trigger platform_royalty_terms_no_truncate before truncate on public.platform_royalty_terms
  for each statement execute function public.platform_royalty_append_only();

-- ===================================================================== Ayudas internas
-- El inicio de cada periodo del rango, hasta dónde llega y el rango anterior. Lanza 22023 con un rango que no existe
create or replace function public.sales_window(p_range text)
returns table (
  tz text, bucket text, starts timestamptz[], until_at timestamptz, previous_from timestamptz, previous_until timestamptz
)
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_tz text := public.commission_settings() ->> 'timezone';
  v_now timestamptz := now();
  v_local timestamp := now() at time zone v_tz;
  v_month timestamp := date_trunc('month', v_local);
  v_day timestamp := date_trunc('day', v_local);
  v_from timestamp;
  v_shift interval;
  v_first timestamptz;
begin
  if p_range is null or p_range not in ('1D', '5D', '1M', '6M', 'YTD', '1A', '5A', 'MAX') then
    raise exception 'Ese rango de fechas no existe' using errcode = '22023';
  end if;
  tz := v_tz;
  until_at := v_now;
  if p_range = '1D' then
    -- Las horas se cuentan en tiempo absoluto, así un cambio de horario no deja huecos ni horas repetidas
    bucket := 'hour';
    select array_agg(g order by g) into starts from generate_series(
      (date_trunc('hour', v_local) at time zone v_tz) - interval '23 hours',
      date_trunc('hour', v_local) at time zone v_tz, interval '1 hour') as g;
    previous_from := starts[1] - interval '24 hours';
    previous_until := v_now - interval '24 hours';
    return next;
    return;
  end if;

  case p_range
    when '5D' then bucket := 'day'; v_from := v_day - interval '4 days'; v_shift := interval '5 days';
    when '1M' then bucket := 'day'; v_from := v_day - interval '1 month'; v_shift := interval '1 month';
    when '6M' then bucket := 'month'; v_from := v_month - interval '5 months'; v_shift := interval '6 months';
    when 'YTD' then bucket := 'month'; v_from := date_trunc('year', v_local); v_shift := interval '1 year';
    when '1A' then bucket := 'month'; v_from := v_month - interval '11 months'; v_shift := interval '1 year';
    when '5A' then bucket := 'month'; v_from := v_month - interval '59 months'; v_shift := interval '5 years';
    else
      select min(r.paid_at) into v_first from public.sales_rows('-infinity'::timestamptz, v_now) r;
      v_from := least(date_trunc('month', coalesce(v_first, v_now) at time zone v_tz), v_month - interval '5 months');
      if v_from < v_month - interval '59 months' then
        bucket := 'year';
        v_from := date_trunc('year', v_from);
      else
        bucket := 'month';
      end if;
  end case;
  select array_agg(g at time zone v_tz order by g) into starts
    from generate_series(v_from, v_local, ('1 ' || bucket)::interval) as g;
  if v_shift is not null then
    previous_from := (v_from - v_shift) at time zone v_tz;
    -- Un mes corto recorta el día (31 de marzo contra 28 de febrero). Nunca se encima con el rango de hoy
    previous_until := least((v_local - v_shift) at time zone v_tz, starts[1]);
  end if;
  return next;
end;
$$;

-- Cada cobro pagado entre dos fechas, con lo cobrado y lo que queda. buyer junta las compras y los planes de una misma
-- cuenta. Un plan cuya cuenta ya se borró se cuenta por su suscripción
create or replace function public.sales_rows(p_from timestamptz, p_until timestamptz)
returns table (paid_at timestamptz, order_id uuid, buyer text, gross_mxn numeric, net_mxn numeric)
language sql stable security definer set search_path = public, pg_temp as $$
  select o.paid_at, o.id, o.user_id::text, o.charged_mxn::numeric,
    case when o.status = 'refunded'
        or exists (select 1 from public.course_order_reversals rv where rv.order_id = o.id)
      then 0 else o.charged_mxn end::numeric
  from public.orders o
  where o.paid_at >= p_from and o.paid_at < p_until and o.status in ('paid', 'disputed', 'refunded')
  union all
  select i.paid_at, null::uuid, coalesce(s.user_id::text, i.stripe_subscription_id), (i.amount_cents / 100.0)::numeric,
    case when exists (select 1 from public.course_subscription_incidents n
        where n.invoice_id = i.invoice_id and n.kind in ('refund', 'chargeback'))
      then 0 else i.amount_cents / 100.0 end::numeric
  from public.course_subscription_invoices i
  left join public.course_subscriptions s on s.stripe_subscription_id = i.stripe_subscription_id
  where i.paid_at >= p_from and i.paid_at < p_until and i.currency = 'mxn' and i.amount_cents > 0
$$;

-- Una fecha escrita con la hora y la diferencia de esa zona, como 2026-12-01T00:00:00-06:00. Así la pantalla sabe en qué
-- día cae sin importar dónde esté quien la ve
create or replace function public.sales_stamp(p_at timestamptz, p_tz text) returns text
language sql stable set search_path = public, pg_temp as $$
  select to_char(x.here, 'YYYY-MM-DD"T"HH24:MI:SS')
    || case when x.gap < interval '0' then '-' else '+' end
    || to_char(case when x.gap < interval '0' then -x.gap else x.gap end, 'HH24:MI')
  from (select p_at at time zone p_tz as here, (p_at at time zone p_tz) - (p_at at time zone 'UTC') as gap) x
$$;

-- ===================================================================== Gráfica
-- Devuelve {bucket, points: [{start, income_mxn, students}], total_mxn, previous_mxn}. Un periodo sin ventas viene en
-- cero. previous_mxn es null en MAX
create or replace function public.admin_sales_series(p_range text) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  w record;
  v_points jsonb;
  v_total numeric;
  v_previous numeric;
begin
  perform public.course_admin_gate();
  select * into w from public.sales_window(p_range);
  with periods as (
    select x.start_at, coalesce(lead(x.start_at) over (order by x.start_at), 'infinity'::timestamptz) as end_at
    from unnest(w.starts) as x(start_at)
  ), filled as (
    select p.start_at, coalesce(sum(r.net_mxn), 0)::numeric(14, 2) as income, count(distinct r.buyer) as students
    from periods p
    left join public.sales_rows(w.starts[1], w.until_at) r on r.paid_at >= p.start_at and r.paid_at < p.end_at
    group by p.start_at
  )
  select jsonb_agg(jsonb_build_object('start', public.sales_stamp(f.start_at, w.tz), 'income_mxn', f.income,
      'students', f.students) order by f.start_at), coalesce(sum(f.income), 0)
    into v_points, v_total from filled f;
  if w.previous_from is not null then
    select coalesce(sum(r.net_mxn), 0)::numeric(14, 2) into v_previous
      from public.sales_rows(w.previous_from, w.previous_until) r;
  end if;
  return jsonb_build_object('bucket', w.bucket, 'points', v_points, 'total_mxn', v_total, 'previous_mxn', v_previous);
end;
$$;

-- ===================================================================== Por instructor
-- Cada cobro de un curso entre dos fechas, con el instructor que el curso tiene asignado hoy (null si no tiene), la
-- comisión de esa venta según el libro (una reversada ya no resta) y el término de la regalía vigente el día del pago.
-- Los planes no entran, porque no son de ningún instructor
create or replace function public.sales_course_rows(p_from timestamptz, p_until timestamptz)
returns table (
  instructor_id uuid, buyer text, gross_mxn numeric, net_mxn numeric, referred boolean, commission_mxn numeric,
  term_id bigint
)
language sql stable security definer set search_path = public, pg_temp as $$
  select s.instructor_id, r.buyer, r.gross_mxn, r.net_mxn,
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

-- La base de la regalía por instructor y término, lo vendido menos lo devuelto y las comisiones. Una base negativa no
-- genera regalía. Los cursos sin instructor no llevan
create or replace function public.sales_royalty_rows(p_from timestamptz, p_until timestamptz)
returns table (instructor_id uuid, term_id bigint, base_mxn numeric, shares jsonb)
language sql stable security definer set search_path = public, pg_temp as $$
  select g.instructor_id, g.term_id, g.base_mxn, t.shares
  from (
    select x.instructor_id, x.term_id, sum(x.net_mxn - x.commission_mxn) as base_mxn
    from public.sales_course_rows(p_from, p_until) x
    where x.instructor_id is not null and x.term_id is not null
    group by x.instructor_id, x.term_id
  ) g
  join public.platform_royalty_terms t on t.id = g.term_id
  where g.base_mxn > 0 and jsonb_array_length(t.shares) > 0
$$;

-- Un renglón con instructor_id null junta los cursos sin instructor. promoter_pct es la parte de lo vendido que dejó
-- comisión a un promotor y refund_pct la que se devolvió, las dos sobre lo cobrado. royalty_mxn es la suma de las partes
-- sobre la base de cada término, redondeada a centavos al final. balance_mxn es lo que cobra el instructor, la base
-- menos la regalía
create or replace function public.admin_sales_by_instructor(p_range text)
returns table (
  instructor_id uuid, name text, students bigint, promoter_pct numeric, refund_pct numeric, royalty_mxn numeric,
  balance_mxn numeric
)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
declare
  w record;
begin
  perform public.course_admin_gate();
  select * into w from public.sales_window(p_range);
  return query
    with sold as (
      select x.instructor_id, count(distinct x.buyer) as students,
        round(100 * coalesce(sum(x.gross_mxn) filter (where x.referred), 0) / sum(x.gross_mxn), 1) as promoter_pct,
        round(100 * sum(x.gross_mxn - x.net_mxn) / sum(x.gross_mxn), 1) as refund_pct,
        sum(x.net_mxn - x.commission_mxn) as base_mxn
      from public.sales_course_rows(w.starts[1], w.until_at) x
      group by x.instructor_id
    ), royalty as (
      select g.instructor_id, round(sum(g.base_mxn * (e.value ->> 'pct')::numeric / 100), 2) as amount
      from public.sales_royalty_rows(w.starts[1], w.until_at) g, jsonb_array_elements(g.shares) e
      group by g.instructor_id
    )
    select s.instructor_id, coalesce(ip.display_name, pr.alias::text), s.students, s.promoter_pct, s.refund_pct,
      coalesce(y.amount, 0)::numeric(14, 2), (s.base_mxn - coalesce(y.amount, 0))::numeric(14, 2)
    from sold s
    left join royalty y on y.instructor_id = s.instructor_id
    left join public.instructor_profiles ip on ip.user_id = s.instructor_id
    left join public.profiles pr on pr.id = s.instructor_id
    order by 7 desc, 2 nulls last, 1;
end;
$$;

-- ===================================================================== La regalía
-- Las partes vigentes, [{label, pct}]. Vacío es que no se retiene nada
create or replace function public.admin_royalty() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform public.course_admin_gate();
  return coalesce((select t.shares from public.platform_royalty_terms t
    order by t.effective_from desc, t.id desc limit 1), '[]'::jsonb);
end;
$$;

-- Reemplaza las partes. El primer término vale desde siempre y los demás desde ahora. Con las mismas partes no agrega
-- nada y devuelve false. La bitácora guarda cuántas partes son y cuánto suman, sin los nombres, que ya están en el término
create or replace function public.admin_set_royalty(p_shares jsonb) returns boolean
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_shares jsonb := '[]'::jsonb;
  v_current jsonb;
  v_last timestamptz;
  v_seen text[] := '{}';
  v_sum numeric := 0;
  v_label text;
  v_pct numeric;
  v_id bigint;
  e jsonb;
begin
  perform public.course_admin_gate();
  if p_shares is null or jsonb_typeof(p_shares) <> 'array' then
    raise exception 'Las partes de la regalía no llegaron bien' using errcode = '22023';
  end if;
  if jsonb_array_length(p_shares) > 6 then
    raise exception 'La regalía lleva hasta 6 partes' using errcode = '22023';
  end if;
  for e in select x.value from jsonb_array_elements(p_shares) with ordinality x(value, n) order by x.n loop
    if jsonb_typeof(e) <> 'object' or jsonb_typeof(e -> 'label') is distinct from 'string'
       or jsonb_typeof(e -> 'pct') is distinct from 'number' then
      raise exception 'Cada parte lleva un nombre y un porcentaje' using errcode = '22023';
    end if;
    v_label := btrim(regexp_replace(regexp_replace(e ->> 'label', '[[:cntrl:]]', ' ', 'g'), '\s+', ' ', 'g'));
    v_pct := (e ->> 'pct')::numeric;
    if char_length(v_label) not between 1 and 60 then
      raise exception 'El nombre de cada parte lleva de 1 a 60 letras' using errcode = '22023';
    end if;
    if lower(v_label) = any (v_seen) then
      raise exception 'Dos partes tienen el mismo nombre' using errcode = '22023';
    end if;
    if v_pct <= 0 or v_pct <> round(v_pct, 2) then
      raise exception 'Cada porcentaje es mayor a 0 y lleva hasta 2 decimales' using errcode = '22023';
    end if;
    v_seen := v_seen || lower(v_label);
    v_sum := v_sum + v_pct;
    v_shares := v_shares || jsonb_build_array(jsonb_build_object('label', v_label, 'pct', trim_scale(v_pct)));
  end loop;
  if v_sum >= 100 then
    raise exception 'La suma de las partes tiene que ser menor a 100' using errcode = '22023';
  end if;
  -- Uno a la vez, para que dos cambios no se crean los dos el primero ni queden en desorden
  perform pg_advisory_xact_lock(hashtext('studiare.platform_royalty'));
  select t.shares, t.effective_from into v_current, v_last from public.platform_royalty_terms t
    order by t.effective_from desc, t.id desc limit 1;
  if v_shares = coalesce(v_current, '[]'::jsonb) then
    return false;
  end if;
  insert into public.platform_royalty_terms (effective_from, shares, created_by)
    values (case when v_last is null then '-infinity'::timestamptz else greatest(now(), v_last) end, v_shares, auth.uid())
    returning id into v_id;
  perform public.log_course_action('royalty_updated', null, v_id::text, jsonb_build_object(
    'parts', jsonb_array_length(v_shares), 'total_pct', trim_scale(v_sum)));
  return true;
end;
$$;

-- Lo que le toca a cada parte en un rango. Van las partes vigentes, aunque sea en cero, y después las que solo están en
-- términos anteriores con ventas en el rango. La regalía de cada instructor se reparte por separado. Cada parte recibe
-- sus centavos completos y lo que sobra del redondeo va a la última, así la suma es la de royalty_mxn de la tabla
create or replace function public.admin_royalty_split(p_range text)
returns table (label text, amount_mxn numeric)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
declare
  w record;
begin
  perform public.course_admin_gate();
  select * into w from public.sales_window(p_range);
  return query
    with terms as (
      select t.id, t.shares, row_number() over (order by t.effective_from desc, t.id desc) as age
      from public.platform_royalty_terms t
    ), base as materialized (
      select g.instructor_id, g.term_id, g.base_mxn from public.sales_royalty_rows(w.starts[1], w.until_at) g
    ), parts as (
      select t.id as term_id, t.age, e.n, e.value ->> 'label' as label, (e.value ->> 'pct')::numeric as pct
      from terms t, jsonb_array_elements(t.shares) with ordinality e(value, n)
      where t.age = 1 or exists (select 1 from base g where g.term_id = t.id)
    ), listed as (
      -- El lugar de cada parte es el que tiene en el término más reciente donde aparece
      select z.label, row_number() over (order by z.age, z.n) as place
      from (select distinct on (p.label) p.label, p.age, p.n from parts p order by p.label, p.age) z
    ), owed as (
      select g.instructor_id, l.label, l.place, sum(g.base_mxn * p.pct / 100) as raw
      from base g join parts p on p.term_id = g.term_id join listed l on l.label = p.label
      group by g.instructor_id, l.label, l.place
    ), cut as (
      select o.label,
        case when o.place = max(o.place) over per
          then round(sum(o.raw) over per, 2) - (sum(trunc(o.raw, 2)) over per - trunc(o.raw, 2))
          else trunc(o.raw, 2) end as amount
      from owed o
      window per as (partition by o.instructor_id)
    )
    select l.label, coalesce((select sum(c.amount) from cut c where c.label = l.label), 0)::numeric(14, 2)
    from listed l order by l.place;
end;
$$;

-- ===================================================================== Una compra
-- La misma forma que admin_list_orders, con total en uno. Sin renglones si la compra no existe
create or replace function public.admin_order(p_order uuid)
returns table (
  id uuid, user_id uuid, alias text, email text, kind text, title text, list_price_mxn numeric,
  credits_applied_mxn numeric, charged_mxn numeric, method text, status text, created_at timestamptz,
  paid_at timestamptz, incident_count bigint, total bigint
)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
begin
  perform public.course_admin_gate();
  return query
    select o.id, o.user_id, pr.alias, u.email::text, p.kind,
      coalesce(public.course_target_title(p.lesson_id, p.block_id, p.subject_id), p.plan),
      o.list_price_mxn::numeric, o.credits_applied_mxn::numeric, o.charged_mxn::numeric, o.method, o.status,
      o.created_at, o.paid_at,
      (select count(*) from public.order_incidents i where i.order_id = o.id),
      1::bigint
    from public.orders o
    join public.products p on p.id = o.product_id
    left join auth.users u on u.id = o.user_id
    left join public.profiles pr on pr.id = o.user_id
    where o.id = p_order;
end;
$$;

-- ===================================================================== Permisos de las funciones
revoke all on function public.sales_window(text) from public, anon, authenticated, service_role;
revoke all on function public.sales_rows(timestamptz, timestamptz) from public, anon, authenticated, service_role;
revoke all on function public.sales_course_rows(timestamptz, timestamptz)
  from public, anon, authenticated, service_role;
revoke all on function public.sales_royalty_rows(timestamptz, timestamptz)
  from public, anon, authenticated, service_role;
revoke all on function public.sales_stamp(timestamptz, text) from public, anon, authenticated, service_role;
revoke all on function public.platform_royalty_append_only() from public, anon, authenticated, service_role;
revoke all on function public.admin_sales_series(text) from public, anon, authenticated, service_role;
grant execute on function public.admin_sales_series(text) to authenticated;
revoke all on function public.admin_sales_by_instructor(text) from public, anon, authenticated, service_role;
grant execute on function public.admin_sales_by_instructor(text) to authenticated;
revoke all on function public.admin_order(uuid) from public, anon, authenticated, service_role;
grant execute on function public.admin_order(uuid) to authenticated;
revoke all on function public.admin_royalty() from public, anon, authenticated, service_role;
grant execute on function public.admin_royalty() to authenticated;
revoke all on function public.admin_set_royalty(jsonb) from public, anon, authenticated, service_role;
grant execute on function public.admin_set_royalty(jsonb) to authenticated;
revoke all on function public.admin_royalty_split(text) from public, anon, authenticated, service_role;
grant execute on function public.admin_royalty_split(text) to authenticated;
