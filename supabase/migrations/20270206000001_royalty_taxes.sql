-- La regalía sin IVA y el reporte del mes para el contador
--
-- Por qué
--   Los precios de product_prices ya traen el IVA adentro (docs/PLAN_PREGRADO.md). La regalía de la plataforma y lo que
--   le toca al instructor se calculaban sobre lo cobrado con todo y ese IVA, que no es ingreso de nadie de los dos. Aquí
--   la cuenta empieza por quitarlo
--
-- Qué agrega
--   - platform_tax_terms, las tasas con la fecha desde la que valen. iva_pct es la tasa que ya viene adentro del precio.
--     Las otras dos, isr_withholding_pct e iva_withholding_pct, son retenciones que define el contador. Solo informan,
--     no mueven ninguna cuenta. La tabla solo se agrega y guarda quién hizo cada cambio, igual que platform_royalty_terms
--   - royalty_tax_settings(momento) y royalty_tax_history(), las lecturas internas, y admin_royalty_taxes() y
--     admin_set_royalty_taxes(...), la lectura y el cambio desde el panel. Cada cambio deja su renglón en la bitácora
--   - sales_tax_rows y royalty_report_rows, ayudas internas. La cuenta entera vive en un solo lugar
--   - admin_royalty_report(mes), el reporte del mes para el panel y para el archivo del contador
--   - instr_royalty_by_month(meses), los mismos números para el instructor, solo de lo suyo, con el porcentaje de regalía que
--     se usó cada mes
--   - instr_royalty_now(), el porcentaje total de regalía vigente, para que el instructor lo vea aunque no tenga ventas. Es
--     solo el total. Cómo se reparte la regalía por dentro no sale de aquí
--
-- Qué redefine, con la misma firma y las mismas columnas
--   - sales_royalty_rows (20270111000001). La base de la regalía ya va sin IVA. admin_royalty_split la usa y no cambia
--   - admin_sales_by_instructor (20270111000001). La regalía y el balance ya van sin IVA. Los porcentajes no cambian
--   - instr_earnings_by_month (20270121000004). Queda para una página abierta desde antes y trae la cuenta nueva
--   Nada de lo que comparten otras migraciones se redefine aquí, ni sales_rows ni sales_course_rows
--
-- La cuenta, por cada cobro y en centavos
--   base sin IVA = lo cobrado / (1 + tasa / 100), redondeado a centavos
--   IVA = lo cobrado - base sin IVA. Así las dos partes siempre suman lo cobrado
--   Los totales suman renglones ya redondeados, así que cuadran sin ajuste
--     cobrado - IVA = base sin IVA
--     base sin IVA - devoluciones sin IVA - comisión de promotor = base de la regalía
--     base de la regalía - regalía = lo que le toca al instructor, o lo que queda sin asignar si el curso no tiene
--   La comisión del promotor se resta completa, porque eso es lo que se le paga. La regalía se redondea una vez por
--   instructor y periodo, como antes, y admin_royalty_split la reparte sin perder ni inventar un centavo
--
-- Lo que hay que saber
--   - Cada venta usa la tasa vigente el día en que se cobró. Una tasa nueva vale desde el día 1 de un mes, del actual en
--     adelante, así cada mes tiene una sola tasa y los meses que ya pasaron no se mueven. La primera vale desde siempre
--   - Con la tasa en 0 la cuenta queda exactamente como antes de esta migración, desde ese mes
--   - Es un reporte, no un libro, y no escribe commission_ledger ni credit_ledger
--   - Sin ninguna tasa guardada no se separa el IVA y la lectura lo dice (configured en false). La tasa no tiene un valor
--     de respaldo en el código
--   - Solo cuenta lo cobrado en dinero (orders.charged_mxn, que ya va sin créditos ni descuento). Una compra en 0 no
--     entra
--   - Un curso sin instructor sale en su propio renglón del reporte, con instructor_id null. No lleva regalía, lo que le
--     toca a un instructor va en 0 y su dinero va aparte, en unassigned_mxn. instructors es el total de los renglones con
--     instructor, el que sirve para pagar, y total suma los dos para cuadrar con lo cobrado
--
-- Es idempotente. Agrega una tabla y no borra datos. Se corre después de 20270122000005_opening_tools.sql
-- Para dejar de separar el IVA sin tocar funciones, guardar la tasa en 0 desde el panel. Vale desde el mes en curso o uno que
-- viene y NO cambia los meses pasados, que siguen con la tasa que tenían. Para deshacerla del todo, también en los meses
-- pasados, hacen falta los dos pasos, en este orden y a mano
--   1. Volver a correr de 20270111000001 las funciones sales_royalty_rows y admin_sales_by_instructor, y de 20270121000004 la
--      función instr_earnings_by_month
--   2. Quitar las nuevas, instr_royalty_by_month(integer) e instr_royalty_now(), y admin_royalty_report(date). Si se quedan,
--      el instructor sigue viendo la cuenta sin IVA. Sin ellas la página enseña lo cobrado
-- La tabla platform_tax_terms se conserva, porque es el rastro de las tasas

-- ===================================================================== Las tasas y su fecha
-- Solo se agrega. Con la misma fecha vale el último renglón, así una corrección no borra el rastro de la anterior
create table if not exists public.platform_tax_terms (
  id bigint generated always as identity primary key,
  effective_from timestamptz not null,
  iva_pct numeric not null check (iva_pct between 0 and 50),
  isr_withholding_pct numeric not null check (isr_withholding_pct between 0 and 50),
  iva_withholding_pct numeric not null check (iva_withholding_pct between 0 and 50),
  created_by uuid,
  created_at timestamptz not null default now()
);
create index if not exists platform_tax_terms_from on public.platform_tax_terms (effective_from desc, id desc);
alter table public.platform_tax_terms enable row level security;
revoke all on public.platform_tax_terms from public, anon, authenticated, service_role;

create or replace function public.platform_tax_append_only() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  raise exception 'Las tasas del reporte solo se agregan' using errcode = '42501';
end;
$$;
drop trigger if exists platform_tax_terms_append_only on public.platform_tax_terms;
create trigger platform_tax_terms_append_only before update or delete on public.platform_tax_terms
  for each row execute function public.platform_tax_append_only();
drop trigger if exists platform_tax_terms_no_truncate on public.platform_tax_terms;
create trigger platform_tax_terms_no_truncate before truncate on public.platform_tax_terms
  for each statement execute function public.platform_tax_append_only();

-- El valor inicial vale desde siempre. Al repetir la migración no se agrega otro
insert into public.platform_tax_terms (effective_from, iva_pct, isr_withholding_pct, iva_withholding_pct)
  select '-infinity'::timestamptz, 16, 0, 0 where not exists (select 1 from public.platform_tax_terms);

-- Las tasas vigentes en un momento. since es el día desde el que valen, y null es desde siempre. Sin ninguna guardada
-- van en 0 y configured en false
create or replace function public.royalty_tax_settings(p_at timestamptz) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'ivaPct', coalesce(t.iva_pct, 0),
    'isrWithholdingPct', coalesce(t.isr_withholding_pct, 0),
    'ivaWithholdingPct', coalesce(t.iva_withholding_pct, 0),
    'since', case when isfinite(t.effective_from) then
      (t.effective_from at time zone coalesce(public.commission_settings() ->> 'timezone', 'America/Mexico_City'))::date
      end,
    'configured', t.id is not null
  )
  from (select 1) one
  left join lateral (
    select x.* from public.platform_tax_terms x where x.effective_from <= p_at
    order by x.effective_from desc, x.id desc limit 1
  ) t on true
$$;

-- Todos los cambios, del que vale más tarde al primero, con quién lo hizo. El valor inicial no tiene autor
create or replace function public.royalty_tax_history() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'ivaPct', t.iva_pct, 'isrWithholdingPct', t.isr_withholding_pct, 'ivaWithholdingPct', t.iva_withholding_pct,
    'since', case when isfinite(t.effective_from) then
      (t.effective_from at time zone coalesce(public.commission_settings() ->> 'timezone', 'America/Mexico_City'))::date
      end,
    'changedAt', t.created_at, 'changedBy', pr.alias::text
  ) order by t.effective_from desc, t.id desc), '[]'::jsonb)
  from public.platform_tax_terms t
  left join public.profiles pr on pr.id = t.created_by
$$;

create or replace function public.admin_royalty_taxes() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform public.course_admin_gate();
  return public.royalty_tax_settings(now()) || jsonb_build_object('history', public.royalty_tax_history());
end;
$$;

-- Agrega las tres tasas desde el día 1 de un mes, del actual hasta doce adelante, en la hora de la plataforma. Los meses
-- que ya pasaron no se pueden cambiar. Hasta 4 decimales, porque una retención puede ser una fracción. Si ese mes ya
-- tiene las mismas no escribe nada y devuelve false. La primera de todas vale desde siempre
create or replace function public.admin_set_royalty_taxes(
  p_iva_pct numeric,
  p_isr_withholding_pct numeric,
  p_iva_withholding_pct numeric,
  p_from date
) returns boolean
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_tz text := coalesce(public.commission_settings() ->> 'timezone', 'America/Mexico_City');
  v_pct numeric;
  v_month date;
  v_from timestamptz;
  v_before public.platform_tax_terms%rowtype;
begin
  perform public.course_admin_gate();
  foreach v_pct in array array[p_iva_pct, p_isr_withholding_pct, p_iva_withholding_pct] loop
    if v_pct is null or v_pct < 0 or v_pct > 50 then
      raise exception 'Cada porcentaje va de 0 a 50' using errcode = '22023';
    end if;
    if v_pct <> round(v_pct, 4) then
      raise exception 'Cada porcentaje lleva hasta 4 decimales' using errcode = '22023';
    end if;
  end loop;
  v_month := date_trunc('month', now() at time zone v_tz)::date;
  if p_from is null or not isfinite(p_from) or extract(day from p_from) <> 1 then
    raise exception 'Una tasa vale desde el día 1 de un mes' using errcode = '22023';
  end if;
  if p_from < v_month then
    raise exception 'Los meses que ya pasaron no cambian de tasa' using errcode = '22023';
  end if;
  if p_from > (v_month + interval '12 months')::date then
    raise exception 'La tasa se guarda a lo más con doce meses de anticipación' using errcode = '22023';
  end if;
  v_from := p_from::timestamp at time zone v_tz;
  -- Uno a la vez, para que dos cambios no se crean los dos el primero
  perform pg_advisory_xact_lock(hashtext('studiare.platform_tax_terms'));
  select * into v_before from public.platform_tax_terms t where t.effective_from <= v_from
    order by t.effective_from desc, t.id desc limit 1;
  if v_before.id is not null and v_before.iva_pct = p_iva_pct
     and v_before.isr_withholding_pct = p_isr_withholding_pct
     and v_before.iva_withholding_pct = p_iva_withholding_pct then
    return false;
  end if;
  if not exists (select 1 from public.platform_tax_terms) then
    v_from := '-infinity';
  end if;
  insert into public.platform_tax_terms (effective_from, iva_pct, isr_withholding_pct, iva_withholding_pct, created_by)
    values (v_from, trim_scale(p_iva_pct), trim_scale(p_isr_withholding_pct), trim_scale(p_iva_withholding_pct),
      auth.uid());
  -- El mismo renglón que deja un ajuste de platform_settings, con lo que cambió y desde cuándo
  perform public.log_course_action('setting_updated', null, 'royalty_taxes', (
    select jsonb_build_object('changes', jsonb_object_agg(c.k, jsonb_build_object('from', c.a, 'to', trim_scale(c.b))),
      'fields', '[]'::jsonb, 'changed', count(*), 'removed', false,
      'effective_from', case when isfinite(v_from) then p_from end)
    from (values ('ivaPct', v_before.iva_pct, p_iva_pct),
      ('isrWithholdingPct', v_before.isr_withholding_pct, p_isr_withholding_pct),
      ('ivaWithholdingPct', v_before.iva_withholding_pct, p_iva_withholding_pct)) as c(k, a, b)
    where c.a is distinct from c.b));
  return true;
end;
$$;

-- ===================================================================== La cuenta
-- Cada cobro de un curso con su IVA aparte, con la tasa vigente el día en que se cobró. Las fechas pedidas se parten en
-- los tramos de cada tasa. El último renglón de la lista es el tramo sin tasa, antes de la primera, que casi siempre
-- está vacío. Un cobro en 0 no entra
create or replace function public.sales_tax_rows(p_from timestamptz, p_until timestamptz)
returns table (
  instructor_id uuid, term_id bigint, gross_mxn numeric, iva_mxn numeric, net_of_iva_mxn numeric, refunded_mxn numeric,
  commission_mxn numeric
)
language sql stable security definer set search_path = public, pg_temp as $$
  select z.instructor_id, z.term_id, z.gross_mxn, z.gross_mxn - z.sold, z.sold, z.sold - z.kept, z.commission_mxn
  from (
    select x.instructor_id, x.term_id, x.gross_mxn, x.commission_mxn,
      round(x.gross_mxn / f.factor, 2) as sold, round(x.net_mxn / f.factor, 2) as kept
    from (
      select 1 + t.iva_pct / 100 as factor, t.effective_from as since,
        coalesce(lead(t.effective_from) over (order by t.effective_from, t.id), 'infinity'::timestamptz) as until_at
      from public.platform_tax_terms t
      union all
      select 1::numeric, '-infinity'::timestamptz, coalesce(min(t.effective_from), 'infinity'::timestamptz)
      from public.platform_tax_terms t
    ) f
    cross join lateral public.sales_course_rows(greatest(p_from, f.since), least(p_until, f.until_at)) x
    where f.since < f.until_at and f.since < p_until and f.until_at > p_from and x.gross_mxn > 0
  ) z
$$;

-- La base de la regalía por instructor y término, lo vendido sin IVA menos lo devuelto y las comisiones. Una base
-- negativa no genera regalía. Los cursos sin instructor no llevan
create or replace function public.sales_royalty_rows(p_from timestamptz, p_until timestamptz)
returns table (instructor_id uuid, term_id bigint, base_mxn numeric, shares jsonb)
language sql stable security definer set search_path = public, pg_temp as $$
  select g.instructor_id, g.term_id, g.base_mxn, t.shares
  from (
    select x.instructor_id, x.term_id, sum(x.net_of_iva_mxn - x.refunded_mxn - x.commission_mxn) as base_mxn
    from public.sales_tax_rows(p_from, p_until) x
    where x.instructor_id is not null and x.term_id is not null
    group by x.instructor_id, x.term_id
  ) g
  join public.platform_royalty_terms t on t.id = g.term_id
  where g.base_mxn > 0 and jsonb_array_length(t.shares) > 0
$$;

-- Un renglón por instructor con todos los pasos de la cuenta. El de instructor_id null junta los cursos sin instructor.
-- La tabla del tablero, el reporte del mes y el panel del instructor salen de aquí
create or replace function public.royalty_report_rows(p_from timestamptz, p_until timestamptz)
returns table (
  instructor_id uuid, orders bigint, gross_mxn numeric, iva_mxn numeric, net_of_iva_mxn numeric, refunded_mxn numeric,
  commission_mxn numeric, royalty_base_mxn numeric, royalty_mxn numeric, balance_mxn numeric
)
language sql stable security definer set search_path = public, pg_temp as $$
  with sold as (
    select x.instructor_id, count(*) as n, sum(x.gross_mxn) as gross, sum(x.iva_mxn) as iva,
      sum(x.net_of_iva_mxn) as net_of_iva, sum(x.refunded_mxn) as refunded, sum(x.commission_mxn) as commission,
      sum(x.net_of_iva_mxn - x.refunded_mxn - x.commission_mxn) as base
    from public.sales_tax_rows(p_from, p_until) x
    group by x.instructor_id
  ), royalty as (
    select g.instructor_id, round(sum(g.base_mxn * (e.value ->> 'pct')::numeric / 100), 2) as amount
    from public.sales_royalty_rows(p_from, p_until) g
    cross join lateral jsonb_array_elements(g.shares) as e(value)
    group by g.instructor_id
  )
  select s.instructor_id, s.n, s.gross::numeric(14, 2), s.iva::numeric(14, 2), s.net_of_iva::numeric(14, 2),
    s.refunded::numeric(14, 2), s.commission::numeric(14, 2), s.base::numeric(14, 2),
    coalesce(y.amount, 0)::numeric(14, 2), (s.base - coalesce(y.amount, 0))::numeric(14, 2)
  from sold s
  left join royalty y on y.instructor_id = s.instructor_id
$$;

-- ===================================================================== La tabla del tablero
-- La de 20270111000001 con la regalía y el balance sin IVA. promoter_pct y refund_pct siguen sobre lo cobrado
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
        round(100 * sum(x.gross_mxn - x.net_mxn) / sum(x.gross_mxn), 1) as refund_pct
      from public.sales_course_rows(w.starts[1], w.until_at) x
      where x.gross_mxn > 0
      group by x.instructor_id
    )
    select s.instructor_id, coalesce(ip.display_name, pr.alias::text), s.students, s.promoter_pct, s.refund_pct,
      m.royalty_mxn, m.balance_mxn
    from sold s
    join public.royalty_report_rows(w.starts[1], w.until_at) m on m.instructor_id is not distinct from s.instructor_id
    left join public.instructor_profiles ip on ip.user_id = s.instructor_id
    left join public.profiles pr on pr.id = s.instructor_id
    order by 7 desc, 2 nulls last, 1;
end;
$$;

-- ===================================================================== El reporte del mes
-- El mes se pide con cualquier fecha de ese mes, en la hora de la plataforma. Sin fecha es el mes de hoy. Las dos
-- retenciones son la tasa de ese mes sobre lo que le toca al instructor, solo para informar, y nada las resta. courses
-- son los títulos vendidos en el mes y unassigned los cursos que hoy no tienen instructor, con o sin ventas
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
    select s.instructor_id, jsonb_agg(distinct s.title order by s.title) as courses
    from public.sales_rows(v_from, v_until) r
    join public.orders o on o.id = r.order_id
    join public.products p on p.id = o.product_id and p.kind <> 'plan'
    left join public.lessons le on le.id = p.lesson_id
    left join public.blocks b on b.id = coalesce(p.block_id, le.block_id)
    join public.subjects s on s.id = coalesce(p.subject_id, b.subject_id)
    where r.gross_mxn > 0
    group by s.instructor_id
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

-- ===================================================================== El panel del instructor
-- Los mismos pasos que ve el admin, por mes y solo de los cursos de quien llama. Un mes sin ventas no sale. iva_pct es
-- la tasa de ese mes e iva_since desde cuándo vale, null si es desde siempre. Con iva_pct en null no hay tasa guardada.
-- royalty_pcts son los porcentajes totales de regalía de los términos que usaron las ventas de ese mes, sin repetir. Casi
-- siempre es uno. Son dos si la regalía cambió a mitad del mes, y ninguno si no había regalía definida
create or replace function public.instr_royalty_by_month(p_months integer default 12)
returns table (
  month date, orders bigint, gross_mxn numeric, iva_mxn numeric, net_of_iva_mxn numeric, refunded_mxn numeric,
  commission_mxn numeric, royalty_base_mxn numeric, royalty_mxn numeric, balance_mxn numeric, iva_pct numeric,
  iva_since date, royalty_pcts numeric[]
)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
declare
  v_tz text := coalesce(public.commission_settings() ->> 'timezone', 'America/Mexico_City');
  v_n integer := greatest(1, least(coalesce(p_months, 12), 36));
  v_last timestamp;
begin
  perform public.instr_gate();
  v_last := date_trunc('month', now() at time zone v_tz);
  return query
    select p.period, x.orders, x.gross_mxn, x.iva_mxn, x.net_of_iva_mxn, x.refunded_mxn, x.commission_mxn,
      x.royalty_base_mxn, x.royalty_mxn, x.balance_mxn,
      case when (t.v ->> 'configured')::boolean then (t.v ->> 'ivaPct')::numeric end, (t.v ->> 'since')::date,
      coalesce((
        select array_agg(distinct q.pct order by q.pct)
        from (select distinct r.term_id from public.sales_tax_rows(p.start_at, p.end_at) r
          where r.instructor_id = auth.uid() and r.term_id is not null) u
        join public.platform_royalty_terms rt on rt.id = u.term_id
        cross join lateral (
          select trim_scale(coalesce(sum((e.value ->> 'pct')::numeric), 0)) as pct
          from jsonb_array_elements(rt.shares) as e(value)
        ) q
      ), array[]::numeric[])
    from (
      select g::date as period, g at time zone v_tz as start_at, (g + interval '1 month') at time zone v_tz as end_at
      from generate_series(v_last - make_interval(months => v_n - 1), v_last, interval '1 month') as g
    ) p
    cross join lateral public.royalty_report_rows(p.start_at, p.end_at) x
    cross join lateral (select public.royalty_tax_settings(p.start_at) as v) t
    where x.instructor_id = auth.uid()
    order by p.period desc;
end;
$$;

-- El porcentaje total de regalía vigente hoy. null si no hay ninguno definido
create or replace function public.instr_royalty_now() returns numeric
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform public.instr_gate();
  return (
    select trim_scale(coalesce((
      select sum((e.value ->> 'pct')::numeric) from jsonb_array_elements(t.shares) as e(value)), 0))
    from public.platform_royalty_terms t where t.effective_from <= now()
    order by t.effective_from desc, t.id desc limit 1
  );
end;
$$;

-- La de 20270121000004, para una página abierta desde antes. Las devoluciones van sin IVA. El IVA no sale en su propia
-- columna, así que la cuenta completa se ve en instr_royalty_by_month
create or replace function public.instr_earnings_by_month(p_months integer default 12)
returns table (
  month date, orders bigint, gross_mxn numeric, refunded_mxn numeric, commission_mxn numeric, royalty_mxn numeric,
  balance_mxn numeric
)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
begin
  perform public.instr_gate();
  return query
    select x.month, x.orders, x.gross_mxn, x.refunded_mxn, x.commission_mxn, x.royalty_mxn, x.balance_mxn
    from public.instr_royalty_by_month(p_months) x
    order by x.month desc;
end;
$$;

-- ===================================================================== Permisos de las funciones
-- Internas. Nadie las ejecuta por la API
revoke all on function public.platform_tax_append_only() from public, anon, authenticated, service_role;
revoke all on function public.royalty_tax_settings(timestamptz) from public, anon, authenticated, service_role;
revoke all on function public.royalty_tax_history() from public, anon, authenticated, service_role;
revoke all on function public.sales_tax_rows(timestamptz, timestamptz) from public, anon, authenticated, service_role;
revoke all on function public.sales_royalty_rows(timestamptz, timestamptz)
  from public, anon, authenticated, service_role;
revoke all on function public.royalty_report_rows(timestamptz, timestamptz)
  from public, anon, authenticated, service_role;
-- Del admin y del instructor, que se revisan por dentro
revoke all on function public.admin_royalty_taxes() from public, anon, authenticated, service_role;
grant execute on function public.admin_royalty_taxes() to authenticated;
revoke all on function public.admin_set_royalty_taxes(numeric, numeric, numeric, date)
  from public, anon, authenticated, service_role;
grant execute on function public.admin_set_royalty_taxes(numeric, numeric, numeric, date) to authenticated;
revoke all on function public.admin_sales_by_instructor(text) from public, anon, authenticated, service_role;
grant execute on function public.admin_sales_by_instructor(text) to authenticated;
revoke all on function public.admin_royalty_report(date) from public, anon, authenticated, service_role;
grant execute on function public.admin_royalty_report(date) to authenticated;
revoke all on function public.instr_royalty_by_month(integer) from public, anon, authenticated, service_role;
grant execute on function public.instr_royalty_by_month(integer) to authenticated;
revoke all on function public.instr_royalty_now() from public, anon, authenticated, service_role;
grant execute on function public.instr_royalty_now() to authenticated;
revoke all on function public.instr_earnings_by_month(integer) from public, anon, authenticated, service_role;
grant execute on function public.instr_earnings_by_month(integer) to authenticated;

-- La comprobación de solo lectura está en docs/DESPLIEGUE.md. Lo que hace lo revisa royalty_taxes_test.sql
