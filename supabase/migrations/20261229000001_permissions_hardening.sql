-- Endurecimiento de permisos, de la auditoría de permisos del 2026-12-10.
--
-- Qué cambia
--   - access_grants. La política de lectura access_grants_select (20261210000001_course_catalog_access.sql) usaba
--     can_manage_grant, que dejaba al instructor leer directo por la API los accesos de sus materias con user_id y note.
--     Ahora la lectura directa es solo del admin. El instructor ve a sus alumnos únicamente con instr_students (security
--     definer, de 20261224000001_instructor_panel.sql), que da el alias y nunca el id de la cuenta ni la nota. El alumno
--     no leía la tabla (nunca tuvo política) y sigue viendo lo suyo con my_access. can_manage_grant ya no la usa ninguna
--     política ni función, así que se le quita el permiso de ejecutar a authenticated. access_grant_subject y
--     can_manage_grant se quedan definidas, sin uso, por si una política futura las necesita
--   - admin_set_promoter vuelve a definirse. Pasa por course_admin_gate (sesión, admin o dueño y dispositivo activo, que para
--     el admin siempre pasa por is_active_device. Lo que protege al admin es el segundo factor de current_app_role) en
--     lugar de is_admin, y un admin ya no puede darse de alta a sí mismo como promotor (42501). El resto, igual
--   - admin_revoke_promoter vuelve a definirse. Pasa por course_admin_gate. Quitarse a uno mismo sí se permite
--   - admin_record_commission_payout vuelve a definirse. Rechaza registrar un pago a la propia cuenta de quien llama
--     (42501). Ya pasaba por course_admin_gate. El resto, igual
--   - admin_list_users vuelve a definirse. El filtro de rol acepta instructor, que el enum app_role ya tiene desde
--     20261210000001. En el orden de la lista el instructor va antes que el alumno
--   - platform_settings. Un disparador impide que un admin prenda o apague requireMfa en la clave feature_flags, que dejaría
--     a todo el equipo sin segundo factor. Solo lo cambia el dueño, o quien no tiene sesión (editor SQL o llave de servicio).
--     Guardar las demás banderas no cambia
--   - No se agrega bitácora para cambios de rol hechos directo en user_roles. Un disparador diferido sobre user_roles rompería
--     pruebas que arman roles con update directo (rls_test, accounts_b9_test, course_admin_test) y queda pendiente
--
-- Las cuatro funciones se toman de su definición más reciente (ninguna migración posterior las redefine). Mismos
-- parámetros, mismos permisos. No se edita ninguna migración anterior. Es idempotente y se corre después de
-- 20261228000001_course_subscriptions.sql

-- ===================================================================== access_grants. Lectura directa solo del admin
-- La política se crea en un bloque do con una guarda de existencia, así que se quita y se vuelve a crear
drop policy if exists access_grants_select on public.access_grants;
create policy access_grants_select on public.access_grants for select to authenticated
  using ((select public.is_admin()));

-- Ninguna política ni función con los permisos de quien llama usa ya can_manage_grant. Las funciones del instructor que
-- leen accesos son security definer (instr_students, instr_sales) y no dependen de este permiso
revoke all on function public.can_manage_grant(text, uuid, uuid, uuid) from public, anon, authenticated, service_role;

-- ===================================================================== Promotores
create or replace function public.admin_set_promoter(
  p_user uuid, p_direct_pct numeric default null, p_second_pct numeric default null, p_note text default null
) returns void
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_existing public.promoters%rowtype;
  v_direct numeric;
  v_second numeric;
begin
  perform public.course_admin_gate();
  if p_user is not null and p_user = auth.uid() then
    raise exception 'No puedes darte de alta como promotor a ti mismo' using errcode = '42501';
  end if;
  if p_user is null or not exists (select 1 from auth.users where id = p_user) then
    raise exception 'La cuenta no existe' using errcode = '23503';
  end if;
  select * into v_existing from public.promoters where user_id = p_user for update;
  v_direct := coalesce(p_direct_pct, v_existing.direct_pct, 20);
  v_second := coalesce(p_second_pct, v_existing.second_pct, 10);
  if v_direct not between 0 and 30 or v_second not between 0 and 20 or v_second > v_direct then
    raise exception 'Las tasas van de 0 a 30 en el directo y de 0 a 20 en el segundo nivel, y el segundo no supera al directo' using errcode = '22023';
  end if;
  if v_existing.user_id is null then
    insert into public.promoters (user_id, direct_pct, second_pct, added_by)
      values (p_user, v_direct, v_second, auth.uid());
    insert into public.promoter_log (user_id, action, direct_pct, second_pct, actor, note)
      values (p_user, 'add', v_direct, v_second, auth.uid(), p_note);
  elsif v_existing.revoked_at is not null then
    -- Vuelve a ser promotor. Cuenta desde hoy
    update public.promoters
      set direct_pct = v_direct, second_pct = v_second, since = now(), added_by = auth.uid(),
        revoked_at = null, revoked_by = null
      where user_id = p_user;
    insert into public.promoter_log (user_id, action, direct_pct, second_pct, actor, note)
      values (p_user, 'add', v_direct, v_second, auth.uid(), p_note);
  else
    update public.promoters set direct_pct = v_direct, second_pct = v_second where user_id = p_user;
    insert into public.promoter_log (user_id, action, direct_pct, second_pct, actor, note)
      values (p_user, 'update', v_direct, v_second, auth.uid(), p_note);
  end if;
end;
$$;

create or replace function public.admin_revoke_promoter(p_user uuid, p_note text default null) returns boolean
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_row public.promoters%rowtype;
begin
  perform public.course_admin_gate();
  select * into v_row from public.promoters where user_id = p_user and revoked_at is null for update;
  if not found then
    return false;
  end if;
  update public.promoters set revoked_at = now(), revoked_by = auth.uid() where user_id = p_user;
  insert into public.promoter_log (user_id, action, direct_pct, second_pct, actor, note)
    values (p_user, 'revoke', v_row.direct_pct, v_row.second_pct, auth.uid(), p_note);
  return true;
end;
$$;

revoke all on function public.admin_set_promoter(uuid, numeric, numeric, text)
  from public, anon, authenticated, service_role;
grant execute on function public.admin_set_promoter(uuid, numeric, numeric, text) to authenticated;
revoke all on function public.admin_revoke_promoter(uuid, text) from public, anon, authenticated, service_role;
grant execute on function public.admin_revoke_promoter(uuid, text) to authenticated;

-- ===================================================================== Pago de comisiones
-- Igual que en 20261223000001_commissions.sql, con una regla más. Un admin que también es promotor no se registra un
-- pago a su propia cuenta. El rechazo va antes de bloquear y de leer cualquier corte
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
  if p_promoter is not null and p_promoter = auth.uid() then
    raise exception 'No puedes registrar un pago a tu propia cuenta' using errcode = '42501';
  end if;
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

revoke all on function public.admin_record_commission_payout(uuid, uuid, text)
  from public, anon, authenticated, service_role;
grant execute on function public.admin_record_commission_payout(uuid, uuid, text) to authenticated;

-- ===================================================================== Usuarios del admin. Filtro por instructor
create or replace function public.admin_list_users(
  p_query text default null,
  p_role text default null,
  p_limit integer default 50,
  p_offset integer default 0
) returns table (
  user_id uuid,
  alias text,
  email text,
  role text,
  plan text,
  created_at timestamptz,
  total bigint
)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
declare
  v_like text;
  v_role public.app_role;
  v_limit integer := least(greatest(coalesce(p_limit, 50), 1), 100);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
begin
  if auth.uid() is null then
    raise exception 'Hace falta iniciar sesión' using errcode = '28000';
  end if;
  if not public.is_admin() then
    raise exception 'Solo un administrador puede ver los usuarios' using errcode = '42501';
  end if;
  -- Los comodines del texto buscado se buscan tal cual
  if p_query is not null and btrim(p_query) <> '' then
    v_like := '%' || replace(replace(replace(btrim(p_query), '\', '\\'), '%', '\%'), '_', '\_') || '%';
  end if;
  if p_role in ('student', 'instructor', 'physician', 'admin', 'owner') then
    v_role := p_role::public.app_role;
  end if;
  return query
    select
      p.id,
      p.alias,
      a.email,
      coalesce(r.role, 'student'::public.app_role)::text,
      public.user_plan(p.id),
      p.created_at,
      count(*) over ()
    from public.profiles p
    left join public.private_accounts a on a.user_id = p.id
    left join public.user_roles r on r.user_id = p.id
    where (v_role is null or coalesce(r.role, 'student'::public.app_role) = v_role)
      and (v_like is null or p.alias ilike v_like or a.email ilike v_like)
    order by
      case coalesce(r.role, 'student'::public.app_role)::text
        when 'owner' then 0 when 'admin' then 1 when 'physician' then 2 when 'instructor' then 3 else 4
      end,
      p.created_at desc,
      p.id
    limit v_limit offset v_offset;
end;
$$;

revoke all on function public.admin_list_users(text, text, integer, integer) from public, anon, service_role;
grant execute on function public.admin_list_users(text, text, integer, integer) to authenticated;

-- ===================================================================== platform_settings. requireMfa solo lo cambia el dueño
-- La política settings_write deja a cualquier admin escribir feature_flags, y con requireMfa apagado todo el equipo queda sin
-- segundo factor. El disparador rechaza (42501) cambiar ese valor, en un insert, update o delete de la fila feature_flags
-- (ausente cuenta como apagado), cuando quien lo hace entra por la API con sesión y no es el dueño. Se usa el rol guardado
-- (assigned_app_role) y no current_app_role, porque el dueño debe poder prenderlo la primera vez, cuando todavía no tiene aal2.
-- Sin sesión (editor SQL, llave de servicio) se permite, porque así se prende en la base real. Es security definer, porque assigned_app_role no la
-- ejecuta la API, y mira el rol de la sesión (current_setting role, que PostgREST fija con set local role), así que solo frena
-- a los roles de la API y no a pruebas ni a funciones del servidor sin ese rol. Guardar otras banderas, con requireMfa igual, no cambia
create or replace function public.platform_settings_mfa_guard() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_old boolean := false;
  v_new boolean := false;
begin
  if tg_op in ('UPDATE', 'DELETE') and old.key = 'feature_flags' then
    v_old := coalesce(old.value -> 'requireMfa' = 'true'::jsonb, false);
  end if;
  if tg_op in ('INSERT', 'UPDATE') and new.key = 'feature_flags' then
    v_new := coalesce(new.value -> 'requireMfa' = 'true'::jsonb, false);
  end if;
  if v_old <> v_new and coalesce(current_setting('role', true), '') in ('authenticated', 'anon') and auth.uid() is not null
     and public.assigned_app_role() is distinct from 'owner'::public.app_role then
    raise exception 'Solo el dueño cambia la verificación en dos pasos' using errcode = '42501';
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

revoke all on function public.platform_settings_mfa_guard() from public, anon, authenticated, service_role;

drop trigger if exists platform_settings_mfa_guard on public.platform_settings;
create trigger platform_settings_mfa_guard before insert or update or delete on public.platform_settings
  for each row execute function public.platform_settings_mfa_guard();
