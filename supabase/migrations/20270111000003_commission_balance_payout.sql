-- Comisiones. El segundo nivel se corta ahí, el corte del mes se arma solo y el admin paga el saldo completo de un promotor
-- (docs/COMISIONES.md).
--
-- Qué cambia sobre 20261218000001_attribution.sql y 20261223000001_commissions.sql
--   - order_attribution. Antes toda compra por debajo del primer nivel contaba como segundo nivel, sin tope. Ahora hay dos.
--     Primero, el promotor trajo al comprador. Segundo, al comprador lo trajo alguien que el promotor trajo directamente. Más
--     abajo level es none y commission_accrue_for_order no escribe nada. Solo cuenta para compras nuevas, porque cada comisión
--     ya guarda su nivel y su porcentaje en el libro, que no se toca
--   - refresh_commission_cuts arma y cierra los cortes de los meses que ya terminaron. Lo que no se pagó de un corte pasa al
--     siguiente con el estado que ya existía para eso (abandoned), con una nota automática. Lo corre Cron el día 1 de cada mes
--     y el admin al abrir el panel (admin_refresh_commission_cuts). Repetirla no duplica nada
--   - admin_pay_promoter registra el pago del saldo completo de hoy como un renglón nuevo del libro
--   - Un pago del saldo puede no ser de un corte (cut_id vacío) o cubrir el último corte y algo más. cut_mxn guarda la parte
--     que es del corte, para que su total pagado siga cuadrando. Vacío quiere decir que todo el pago es del corte
--   - admin_record_commission_payout, admin_commission_cut_draft, admin_close_commission_cut y admin_abandon_commission_cut
--     siguen igual
--
-- Quién más usa el nivel. Nadie. Los créditos del alumno salen de inviter_id, que no cambia, y Invitar y Mis comisiones leen
-- el libro y los enlaces, no order_attribution
--
-- Es idempotente. No edita las migraciones anteriores

-- ===================================================================== El nivel de una compra
-- Siempre devuelve una fila. Sin fila de atribución, source es alone. level es direct si el promotor raíz trajo al comprador,
-- second si a quien trajo al comprador lo trajo el promotor raíz, y none si no hay promotor o si está más arriba. root_active
-- dice si el promotor raíz sigue vigente hoy. Las tasas son las de la fila del promotor raíz. Solo el servidor la llama
create or replace function public.order_attribution(p_user uuid)
returns table (
  source text, inviter_id uuid, root_promoter_id uuid, root_active boolean, level text,
  direct_pct numeric, second_pct numeric
)
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  a public.user_attribution%rowtype;
  pr public.promoters%rowtype;
begin
  select * into a from public.user_attribution ua where ua.user_id = p_user;
  if not found then
    return query select 'alone'::text, null::uuid, null::uuid, false, 'none'::text, null::numeric, null::numeric;
    return;
  end if;
  if a.root_promoter_id is null then
    return query select a.source, a.inviter_id, null::uuid, false, 'none'::text, null::numeric, null::numeric;
    return;
  end if;
  select * into pr from public.promoters p where p.user_id = a.root_promoter_id;
  return query select a.source, a.inviter_id, a.root_promoter_id,
    public.is_active_promoter(a.root_promoter_id),
    case
      when a.inviter_id = a.root_promoter_id then 'direct'
      when exists (
        select 1 from public.user_attribution up
        where up.user_id = a.inviter_id and up.inviter_id = a.root_promoter_id
      ) then 'second'
      else 'none'
    end,
    pr.direct_pct, pr.second_pct;
end;
$$;
revoke all on function public.order_attribution(uuid) from public, anon, authenticated, service_role;
grant execute on function public.order_attribution(uuid) to service_role;

-- ===================================================================== El libro. Un pago del saldo
alter table public.commission_ledger add column if not exists cut_mxn numeric(12, 2);
alter table public.commission_ledger drop constraint if exists commission_ledger_shape;
alter table public.commission_ledger add constraint commission_ledger_shape check (
  (kind = 'accrual' and amount_mxn > 0 and order_id is not null and level is not null and pct is not null
    and base_mxn is not null and available_at is not null and reverses_id is null and reason is null
    and cut_id is null and cut_mxn is null and reference is null)
  or (kind = 'reversal' and amount_mxn < 0 and order_id is not null and reverses_id is not null
    and reason is not null and available_at is null and cut_id is null and cut_mxn is null and reference is null)
  or (kind = 'payout' and amount_mxn < 0 and reference is not null
    and order_id is null and reverses_id is null and available_at is null and reason is null
    and (cut_mxn is null or (cut_id is not null and cut_mxn > 0 and cut_mxn <= -amount_mxn)))
);

-- ===================================================================== Lecturas de los cortes
-- Igual que en 20261223000001. El total pagado suma la parte de cada pago que es del corte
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
      coalesce((select sum(coalesce(l.cut_mxn, -l.amount_mxn)) from public.commission_ledger l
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
      coalesce(l.cut_mxn, -l.amount_mxn, 0)::numeric, l.reference, l.created_at
    from public.commission_cut_lines s
    left join public.profiles pr on pr.id = s.promoter_id
    left join auth.users u on u.id = s.promoter_id
    left join public.commission_ledger l on l.kind = 'payout' and l.cut_id = s.cut_id and l.promoter_id = s.promoter_id
    where s.cut_id = p_cut
    order by s.payable_mxn desc, pr.alias, s.promoter_id;
end;
$$;
revoke all on function public.admin_list_commission_cuts() from public, anon, authenticated, service_role;
grant execute on function public.admin_list_commission_cuts() to authenticated;
revoke all on function public.admin_commission_cut_lines(uuid) from public, anon, authenticated, service_role;
grant execute on function public.admin_commission_cut_lines(uuid) to authenticated;

-- ===================================================================== Comisiones de órdenes devueltas sin su reversa
-- La misma regla con la que admin_close_commission_cut se niega a cerrar. Con null son las de todos
create or replace function public.commission_missing_reversals(p_promoter uuid) returns uuid[]
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(array_agg(distinct a.order_id), '{}')
  from public.commission_ledger a
  join public.course_order_reversals rv on rv.order_id = a.order_id
  where a.kind = 'accrual' and (p_promoter is null or a.promoter_id = p_promoter)
    and not exists (select 1 from public.commission_ledger r where r.kind = 'reversal' and r.reverses_id = a.id)
$$;
revoke all on function public.commission_missing_reversals(uuid) from public, anon, authenticated, service_role;

-- ===================================================================== El corte automático
-- Arma y cierra los cortes de los meses que ya terminaron, del siguiente al último corte (o del primer mes con algo
-- disponible) al mes pasado. Devuelve cuántos armó o cerró. Un borrador que el admin dejó a medias se vuelve a armar y se
-- cierra. Antes de un corte nuevo, el anterior que quedó sin pagar completo se da por terminado y su saldo entra solo al
-- nuevo, porque cada corte suma todo el libro. Si una comisión de una orden devuelta no tiene su reversa, el corte queda en
-- borrador, sale un aviso (uno por corte mientras siga abierto) y ahí se detiene. La corrida siguiente lo reintenta.
-- Lo que hace la corrida no tiene autor (created_by, closed_by y abandoned_by vacíos). Si la pidió el admin, la bitácora lo dice
create or replace function public.refresh_commission_cuts() returns integer
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_tz text := public.commission_settings() ->> 'timezone';
  v_until date := (date_trunc('month', now() at time zone v_tz) - interval '1 month')::date;
  v_month date;
  v_prev public.commission_cuts%rowtype;
  v_cut public.commission_cuts%rowtype;
  v_missing uuid[];
  v_promoters integer;
  v_total numeric;
  v_unpaid integer;
  v_unpaid_mxn numeric;
  v_new boolean;
  v_built integer := 0;
begin
  perform pg_advisory_xact_lock(hashtext('studiare.commission_cut'));
  select * into v_prev from public.commission_cuts c order by c.month desc limit 1;
  if found then
    v_month := case when v_prev.status = 'draft' then v_prev.month else (v_prev.month + interval '1 month')::date end;
  else
    select date_trunc('month', min(l.available_at) at time zone v_tz)::date into v_month
      from public.commission_ledger l where l.kind = 'accrual';
  end if;
  v_missing := public.commission_missing_reversals(null);
  while v_month <= v_until loop
    select * into v_prev from public.commission_cuts c where c.month < v_month order by c.month desc limit 1 for update;
    if v_prev.status = 'closed' then
      select count(*), coalesce(sum(s.payable_mxn), 0) into v_unpaid, v_unpaid_mxn
        from public.commission_cut_lines s
        where s.cut_id = v_prev.id and s.payable_mxn > 0 and not exists (
          select 1 from public.commission_ledger l
          where l.kind = 'payout' and l.cut_id = s.cut_id and l.promoter_id = s.promoter_id);
      update public.commission_cuts
        set status = 'abandoned', abandoned_at = now(),
          abandon_note = 'Corte automático. Lo que no se pagó pasó al corte siguiente'
        where id = v_prev.id;
      if auth.uid() is not null then
        perform public.log_course_action('commission_cut_abandoned', null, v_prev.id::text, jsonb_build_object(
          'month', v_prev.month, 'unpaid_promoters', v_unpaid, 'unpaid_mxn', v_unpaid_mxn, 'automatic', true));
      end if;
    end if;

    select * into v_cut from public.commission_cuts c where c.month = v_month for update;
    v_new := not found;
    if v_new then
      insert into public.commission_cuts (month, cutoff_at)
        values (v_month, ((v_month + interval '1 month')::timestamp) at time zone v_tz)
        returning * into v_cut;
    else
      update public.commission_cuts set drafted_at = now() where id = v_cut.id;
      delete from public.commission_cut_lines where cut_id = v_cut.id;
    end if;
    insert into public.commission_cut_lines (
      cut_id, promoter_id, accrued_mxn, reversed_mxn, previous_paid_mxn, balance_mxn, payable_mxn
    ) select v_cut.id, r.promoter_id, r.accrued_mxn, r.reversed_mxn, r.previous_paid_mxn, r.balance_mxn, r.payable_mxn
      from public.commission_cut_rows(v_cut.cutoff_at) r;

    if cardinality(v_missing) > 0 then
      if not exists (
        select 1 from public.admin_alerts x
        where x.kind = 'commission_cut_blocked' and x.resolved_at is null and x.detail ->> 'cut_id' = v_cut.id::text
      ) then
        perform public.raise_admin_alert('commission_cut_blocked', null, jsonb_build_object(
          'cut_id', v_cut.id, 'month', v_cut.month, 'order_id', v_missing[1], 'orders', cardinality(v_missing)), 0);
      end if;
      return v_built + v_new::integer;
    end if;

    select count(*) filter (where s.payable_mxn > 0), coalesce(sum(s.payable_mxn), 0)
      into v_promoters, v_total from public.commission_cut_lines s where s.cut_id = v_cut.id;
    update public.commission_cuts set status = 'closed', closed_at = now() where id = v_cut.id;
    -- Sin nada que pagar queda pagado de una vez, como al cerrarlo a mano
    if v_promoters = 0 then
      update public.commission_cuts set status = 'paid', paid_at = now() where id = v_cut.id;
    end if;
    if auth.uid() is not null then
      perform public.log_course_action('commission_cut_closed', null, v_cut.id::text, jsonb_build_object(
        'month', v_cut.month, 'promoters', v_promoters, 'payable_total', v_total, 'automatic', true));
    end if;
    v_built := v_built + 1;
    v_month := (v_month + interval '1 month')::date;
  end loop;
  return v_built;
end;
$$;
-- Interna. La corre Cron como dueño de la base, y el admin con la de abajo
revoke all on function public.refresh_commission_cuts() from public, anon, authenticated, service_role;

create or replace function public.admin_refresh_commission_cuts() returns integer
language plpgsql volatile security definer set search_path = public, pg_temp as $$
begin
  perform public.course_admin_gate();
  return public.refresh_commission_cuts();
end;
$$;
revoke all on function public.admin_refresh_commission_cuts() from public, anon, authenticated, service_role;
grant execute on function public.admin_refresh_commission_cuts() to authenticated;

-- ===================================================================== Pagar el saldo completo
-- Registra la transferencia que el admin ya hizo desde el banco por todo el saldo de hoy (lo disponible, con sus ajustes,
-- menos lo pagado). Un solo renglón del libro con la referencia. Si el último corte está cerrado y a este promotor le falta
-- su pago, el renglón queda ligado a ese corte y cut_mxn dice qué parte es suya. Cuando ya no falta ningún pago del corte,
-- queda pagado. Si entre el cierre y el pago una reversa bajó el saldo, se paga el saldo y el renglón del corte queda saldado
-- con menos. Un segundo clic encuentra el saldo en cero y no paga otra vez. Con p_expected_mxn, el monto que se transfirió,
-- no registra nada si el saldo ya es otro. Devuelve el monto registrado
create or replace function public.admin_pay_promoter(
  p_promoter uuid, p_reference text, p_expected_mxn numeric default null
) returns numeric
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_ref text := btrim(coalesce(p_reference, ''));
  v_cut public.commission_cuts%rowtype;
  v_amount numeric;
  v_payable numeric;
  v_id bigint;
begin
  perform public.course_admin_gate();
  if p_promoter is not null and p_promoter = auth.uid() then
    raise exception 'No puedes registrar un pago a tu propia cuenta' using errcode = '42501';
  end if;
  if char_length(v_ref) not between 1 and 120 then
    raise exception 'Escribe la referencia de la transferencia, de 1 a 120 caracteres' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtext('studiare.commission_cut'));
  select b.balance_mxn into v_amount from public.commission_balance_rows(now()) b where b.promoter_id = p_promoter;
  if coalesce(v_amount, 0) <= 0 then
    raise exception 'Ese promotor no tiene saldo por pagar' using errcode = '22023';
  end if;
  if p_expected_mxn is not null and round(p_expected_mxn, 2) <> v_amount then
    raise exception 'El saldo cambió y ahora es de % pesos. Revísalo antes de registrar el pago', v_amount using errcode = '22023';
  end if;
  -- Sin esa reversa el saldo trae dinero que ya se devolvió
  if cardinality(public.commission_missing_reversals(p_promoter)) > 0 then
    raise exception 'Ese promotor tiene una comisión de una orden devuelta sin su reversa. Repítela antes de pagarle' using errcode = '22023';
  end if;

  select * into v_cut from public.commission_cuts c order by c.month desc limit 1 for update;
  if v_cut.status = 'closed' then
    select s.payable_mxn into v_payable from public.commission_cut_lines s
      where s.cut_id = v_cut.id and s.promoter_id = p_promoter and s.payable_mxn > 0 and not exists (
        select 1 from public.commission_ledger l
        where l.kind = 'payout' and l.cut_id = s.cut_id and l.promoter_id = s.promoter_id);
  end if;
  if v_payable is null then
    insert into public.commission_ledger (kind, promoter_id, amount_mxn, reference)
      values ('payout', p_promoter, -v_amount, v_ref)
      returning id into v_id;
  else
    insert into public.commission_ledger (kind, promoter_id, amount_mxn, cut_id, cut_mxn, reference)
      values ('payout', p_promoter, -v_amount, v_cut.id, least(v_payable, v_amount), v_ref)
      returning id into v_id;
    if not exists (
      select 1 from public.commission_cut_lines s
      where s.cut_id = v_cut.id and s.payable_mxn > 0 and not exists (
        select 1 from public.commission_ledger l
        where l.kind = 'payout' and l.cut_id = s.cut_id and l.promoter_id = s.promoter_id)
    ) then
      update public.commission_cuts set status = 'paid', paid_at = now() where id = v_cut.id;
    end if;
  end if;
  perform public.log_course_action('commission_payout_recorded', p_promoter, v_id::text, jsonb_build_object(
    'amount_mxn', v_amount, 'ledger_id', v_id, 'full_balance', true) || case when v_payable is null then '{}'::jsonb
      else jsonb_build_object('cut_id', v_cut.id, 'month', v_cut.month, 'cut_mxn', least(v_payable, v_amount)) end);
  return v_amount;
end;
$$;
revoke all on function public.admin_pay_promoter(uuid, text, numeric) from public, anon, authenticated, service_role;
grant execute on function public.admin_pay_promoter(uuid, text, numeric) to authenticated;

-- ===================================================================== El día 1 de cada mes
-- Solo donde hay pg_cron, con el patrón de 20261023000006_bank_sync_cron.sql. A las 12 con 17 en GMT, la mañana del día 1 en
-- cualquier zona de México. El mismo nombre reemplaza el trabajo, así correr esto otra vez no lo duplica. No necesita Vault ni
-- pg_net, porque no llama a nadie. En el Postgres de las pruebas no hace nada (commission_cron_test.sql)
do $$
begin
  if to_regnamespace('cron') is null and not exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    raise notice 'Sin pg_cron. El corte de cada mes se programa en el proyecto real';
    return;
  end if;
  if to_regnamespace('cron') is null then
    execute 'create extension if not exists pg_cron with schema pg_catalog';
  end if;
  execute $sql$
    select cron.schedule('comisiones-corte', '17 12 1 * *', $job$select public.refresh_commission_cuts();$job$)
  $sql$;
end $$;
