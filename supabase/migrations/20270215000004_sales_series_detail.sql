-- La gráfica de ventas del tablero del admin con más puntos por rango y con el número de ventas
--
-- Qué agrega
--   - admin_sales_series_detail(p_range). La misma cuenta que admin_sales_series (20270111000001_sales_insights.sql), con
--     periodos más finos, las ventas de cada punto y los totales de ventas y de alumnos del rango y del rango anterior
--   - sales_detail_starts(p_range, p_tz, p_from, p_until), ayuda interna. Dice en qué periodos se parte un rango
--
-- Por qué es una función nueva
--   admin_sales_series no se toca, así la página que ya está publicada sigue recibiendo lo mismo que hoy. La página nueva
--   llama a la de detalle y, si la base todavía no la tiene, usa la de siempre
--
-- Los rangos
--   Dónde empieza y termina cada uno, y contra qué se compara, sale de sales_window sin cambios. Por eso el total coincide
--   con admin_sales_series y el periodo con la tabla de ventas por instructor. Solo cambia en cuántos puntos se parte
--     1D   por hora, 24 puntos
--     5D   por hora, hasta 120 (antes por día, 5)
--     1M   por día, igual que antes
--     6M   por día, hasta 184 (antes por mes, 6)
--     YTD  por hora los primeros cinco días del año y después por día (antes por mes, un solo punto en enero)
--     1A   por día, hasta 366 (antes por mes, 12)
--     5A   por semana, hasta 262 (antes por mes, 60)
--     MAX  por día con hasta un año de historia, por semana hasta cinco años y por mes después
--   Una semana son siete días seguidos contados desde el inicio del rango, no de lunes a domingo, así ninguna queda
--   cortada al principio. Todo va con la hora de la plataforma (commission_settings)
--
-- Reglas
--   - Ninguna regla de dinero cambia. Cada cobro sale de sales_rows. Es lo cobrado con IVA, lo devuelto o perdido en un
--     contracargo vale cero en la fecha en que se pagó, y lo que se cubrió entero con créditos no es una venta
--   - Una venta es un cobro. En un carrito cada curso es su propia venta, y cada factura pagada de un plan también. Una
--     venta que después se devolvió sigue contando como venta y su alumno como alumno, aunque su ingreso sea cero
--   - total_students son cuentas distintas en todo el rango. No es la suma de los puntos, porque quien compra en dos
--     periodos sale en los dos
--   - Un periodo sin ventas viene en cero. No se inventan puntos
--   - Solo el admin, con sesión y dispositivo activo (course_admin_gate). Devuelve cifras juntas, ningún dato de personas
--
-- Solo lee. No crea tablas ni guarda nada. Es idempotente. Va después de 20270111000001_sales_insights.sql y de
-- 20270204000001_coupon_with_credits.sql, que trae la versión vigente de sales_rows
--
-- Deshacer
--   drop function if exists public.admin_sales_series_detail(text);
--   drop function if exists public.sales_detail_starts(text, text, timestamptz, timestamptz);
--   La página vuelve sola a admin_sales_series. No se pierde ningún dato

-- Lo que usa tiene que estar antes. Postgres no lo revisa al crear una función de plpgsql
do $requisitos$
declare
  v_missing text;
begin
  select string_agg(f, ', ' order by f) into v_missing
    from unnest(array['course_admin_gate()', 'sales_window(text)', 'sales_rows(timestamptz, timestamptz)',
      'sales_stamp(timestamptz, text)']) as f
    where to_regprocedure('public.' || f) is null;
  if v_missing is not null then
    raise exception 'Falta aplicar antes 20270111000001_sales_insights.sql. No existe %', v_missing;
  end if;
end $requisitos$;

-- ===================================================================== Ayuda interna
-- El inicio de cada periodo de un rango que ya viene revisado por sales_window. No lee tablas ni la hora, así se puede
-- probar con cualquier fecha. Las horas se cuentan en tiempo absoluto y los días y las semanas en la hora de esa zona, así
-- un cambio de horario no deja huecos ni periodos repetidos. El primer inicio es siempre p_from, el mismo instante
-- desde donde se leen los cobros, así ninguno queda antes del primer punto
create or replace function public.sales_detail_starts(
  p_range text, p_tz text, p_from timestamptz, p_until timestamptz
) returns table (bucket text, starts timestamptz[])
language plpgsql stable set search_path = public, pg_temp as $$
declare
  v_from timestamp := p_from at time zone p_tz;
  v_until timestamp := p_until at time zone p_tz;
  v_step interval;
begin
  if p_range in ('1D', '5D') or (p_range = 'YTD' and v_until < v_from + interval '5 days') then
    bucket := 'hour';
    select array_agg(g order by g) into starts from generate_series(p_from, p_until, interval '1 hour') as g;
    return next;
    return;
  end if;

  if p_range in ('1M', '6M', 'YTD', '1A') or (p_range = 'MAX' and v_until <= v_from + interval '1 year') then
    bucket := 'day';
    v_step := interval '1 day';
  elsif p_range = '5A' or v_until <= v_from + interval '5 years' then
    bucket := 'week';
    v_step := interval '7 days';
  else
    bucket := 'month';
    v_step := interval '1 month';
  end if;
  select array_agg(g at time zone p_tz order by g) into starts from generate_series(v_from, v_until, v_step) as g;
  -- Pasar a la hora local y regresar puede dar otro instante si en esa zona la medianoche se repite por un cambio de
  -- horario. En la Ciudad de México da el mismo
  starts[1] := p_from;
  return next;
end;
$$;

-- ===================================================================== Gráfica con detalle
-- Devuelve {bucket, points: [{start, income_mxn, sales, students}], total_mxn, previous_mxn, total_sales, previous_sales,
-- total_students, previous_students}. Trae todo lo de admin_sales_series con los mismos nombres. Los tres previous_ son
-- null en MAX. Un rango que no existe lanza 22023
create or replace function public.admin_sales_series_detail(p_range text) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  w record;
  d record;
  v_points jsonb;
  v_total numeric;
  v_sales bigint;
  v_students bigint;
  v_previous numeric;
  v_previous_sales bigint;
  v_previous_students bigint;
begin
  perform public.course_admin_gate();
  select * into w from public.sales_window(p_range);
  select * into d from public.sales_detail_starts(p_range, w.tz, w.starts[1], w.until_at);

  -- width_bucket da el número del periodo donde cae cada cobro, sin comparar cada cobro contra cada periodo
  with sold as materialized (
    select r.buyer, r.net_mxn, width_bucket(r.paid_at, d.starts) as slot
    from public.sales_rows(w.starts[1], w.until_at) r
  ), filled as (
    select p.start_at, coalesce(sum(s.net_mxn), 0)::numeric(14, 2) as income, count(s.slot) as orders,
      count(distinct s.buyer) as buyers
    from unnest(d.starts) with ordinality as p(start_at, slot)
    left join sold s on s.slot = p.slot
    group by p.start_at
  )
  select
    (select jsonb_agg(jsonb_build_object('start', public.sales_stamp(f.start_at, w.tz), 'income_mxn', f.income,
      'sales', f.orders, 'students', f.buyers) order by f.start_at) from filled f),
    (select coalesce(sum(s.net_mxn), 0)::numeric(14, 2) from sold s),
    (select count(*) from sold),
    (select count(distinct s.buyer) from sold s)
    into v_points, v_total, v_sales, v_students;

  if w.previous_from is not null then
    select coalesce(sum(r.net_mxn), 0)::numeric(14, 2), count(*), count(distinct r.buyer)
      into v_previous, v_previous_sales, v_previous_students
      from public.sales_rows(w.previous_from, w.previous_until) r;
  end if;

  return jsonb_build_object('bucket', d.bucket, 'points', v_points,
    'total_mxn', v_total, 'previous_mxn', v_previous,
    'total_sales', v_sales, 'previous_sales', v_previous_sales,
    'total_students', v_students, 'previous_students', v_previous_students);
end;
$$;

-- ===================================================================== Permisos de las funciones
-- Supabase da execute a todos al crear una función. La ayuda no la llama nadie por la API. La gráfica, solo con sesión, y
-- por dentro pide ser admin
revoke all on function public.sales_detail_starts(text, text, timestamptz, timestamptz)
  from public, anon, authenticated, service_role;
revoke all on function public.admin_sales_series_detail(text) from public, anon, authenticated, service_role;
grant execute on function public.admin_sales_series_detail(text) to authenticated;

-- Comprobación. Debe dar false, true, false y true
select
  has_function_privilege('anon', 'public.admin_sales_series_detail(text)', 'execute') as el_visitante_puede_algo,
  has_function_privilege('authenticated', 'public.admin_sales_series_detail(text)', 'execute') as con_sesion_funciona,
  has_function_privilege('authenticated', 'public.sales_detail_starts(text, text, timestamptz, timestamptz)', 'execute')
    as la_ayuda_esta_abierta,
  has_function_privilege('authenticated', 'public.admin_sales_series(text)', 'execute') as la_de_siempre_sigue;
