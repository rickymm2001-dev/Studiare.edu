-- Editar y eliminar un cupón, y los códigos nuevos sin guion (docs/CARRITO_Y_CUPONES.md).
--
-- Qué cambia sobre 20270102000001_coupons.sql y 20270102000002_course_cart.sql
--   - admin_update_coupon acepta todo menos el código. Suma kind, value, validFrom, maxPerUser, scope, productIds y
--     subjectIds a lo que ya aceptaba (active, validUntil, maxRedemptions y note)
--   - admin_remove_coupon. Marca removed_at y apaga el cupón. Deja de listarse y de aceptarse. El renglón, lo que cubría
--     y sus usos se quedan, y el código queda ocupado para siempre
--   - admin_create_coupon pide códigos de 4 a 15 letras o números. Los que ya existen con guion o más largos siguen
--     sirviendo igual, porque la tabla y el carrito los siguen aceptando
--   - admin_list_coupons ya no trae los eliminados
--
-- Por qué una edición no toca lo ya comprado
--   El descuento se calcula al abrir la compra y se guarda en course_checkouts y en cada orden. El pago se liquida con
--   lo guardado y nunca vuelve a leer el cupón para el monto. Una compra abierta con su sesión de pago conserva su
--   descuento. Solo una compra nueva lee el cupón como quedó
--
-- Qué sigue prohibido
--   El código, quién lo creó y cuándo no cambian nunca. El valor, el tipo, el alcance y lo que cubre solo cambian desde
--   admin_update_coupon, que deja su renglón en la bitácora. Un update directo, aunque sea del dueño de la base, sigue
--   dando 42501. La puerta es app.coupon_edit, que la función pone con el id del cupón y quita al terminar. Un cupón
--   eliminado no cambia más
--
-- Es idempotente. No edita las migraciones anteriores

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
    from unnest(v_current || array['coupon_removed']) as x;
  alter table public.admin_course_actions drop constraint if exists admin_course_actions_action_check;
  execute format(
    'alter table public.admin_course_actions add constraint admin_course_actions_action_check check (action in (%s))',
    (select string_agg(quote_literal(x), ', ') from unnest(v_all) as x)
  );
end $$;

-- ===================================================================== Eliminar
alter table public.coupons add column if not exists removed_at timestamptz;
alter table public.coupons drop constraint if exists coupons_removed_inactive;
alter table public.coupons add constraint coupons_removed_inactive check (removed_at is null or not active);

-- ===================================================================== Disparadores
create or replace function public.coupons_guard() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if tg_op = 'DELETE' or tg_op = 'TRUNCATE' then
    raise exception 'Los cupones no se borran. Se desactivan' using errcode = '42501';
  end if;
  if old.removed_at is not null then
    raise exception 'Un cupón eliminado no cambia' using errcode = '42501';
  end if;
  if (new.id, new.code, new.created_by, new.created_at)
     is distinct from (old.id, old.code, old.created_by, old.created_at) then
    raise exception 'El código de un cupón no cambia' using errcode = '42501';
  end if;
  if (new.kind, new.percent_off, new.amount_off_mxn, new.valid_from, new.max_per_user, new.scope, new.removed_at)
     is distinct from (old.kind, old.percent_off, old.amount_off_mxn, old.valid_from, old.max_per_user, old.scope,
      old.removed_at)
     and coalesce(current_setting('app.coupon_edit', true), '') <> old.id::text then
    raise exception 'El valor y el alcance de un cupón solo cambian desde el panel' using errcode = '42501';
  end if;
  new.updated_at := now();
  return new;
end;
$$;

-- Lo que cubre un cupón se reemplaza entero y solo desde admin_update_coupon. Un renglón nunca se edita ni se vacía
-- la tabla
create or replace function public.coupon_targets_guard() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if tg_op = 'DELETE' then
    if coalesce(current_setting('app.coupon_edit', true), '') = old.coupon_id::text then
      return old;
    end if;
  end if;
  raise exception 'Lo que cubre un cupón solo cambia desde el panel' using errcode = '42501';
end;
$$;

-- ===================================================================== Alta
-- La de 20270102000001 con el código de 4 a 15 letras o números. Lanza 22023 si algo no es válido y 23505 si el código
-- ya existe, también si es de un cupón eliminado. Devuelve el id
create or replace function public.admin_create_coupon(
  p_code text, p_kind text, p_value numeric, p_valid_from timestamptz default null,
  p_valid_until timestamptz default null, p_max_redemptions integer default null, p_max_per_user integer default 1,
  p_scope text default 'all', p_products uuid[] default null, p_subjects uuid[] default null, p_note text default null
) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_code text := upper(btrim(coalesce(p_code, '')));
  v_from timestamptz := coalesce(p_valid_from, now());
  v_id uuid;
  v_products uuid[] := coalesce(p_products, '{}');
  v_subjects uuid[] := coalesce(p_subjects, '{}');
begin
  perform public.course_admin_gate();
  if v_code !~ '^[A-Z0-9]{4,15}$' then
    raise exception 'El código lleva de 4 a 15 letras o números, sin espacios ni guiones' using errcode = '22023';
  end if;
  if p_valid_until is not null and p_valid_until <= v_from then
    raise exception 'El cupón termina antes de empezar' using errcode = '22023';
  end if;
  perform public.coupon_check(p_kind, p_value, p_max_redemptions, p_max_per_user, p_scope, v_products, v_subjects);
  if exists (select 1 from public.coupons c where c.code = v_code) then
    raise exception 'Ese código ya existe' using errcode = '23505';
  end if;
  insert into public.coupons (
    code, kind, percent_off, amount_off_mxn, valid_from, valid_until, max_redemptions, max_per_user, scope, note,
    created_by
  ) values (
    v_code, p_kind, case when p_kind = 'percent' then p_value end, case when p_kind = 'fixed' then p_value end,
    v_from, p_valid_until, p_max_redemptions, p_max_per_user, p_scope, nullif(left(btrim(coalesce(p_note, '')), 500), ''),
    auth.uid()
  ) returning id into v_id;
  insert into public.coupon_targets (coupon_id, product_id)
    select v_id, x from (select distinct x from unnest(v_products) as x) d;
  insert into public.coupon_targets (coupon_id, subject_id)
    select v_id, x from (select distinct x from unnest(v_subjects) as x) d;
  perform public.log_course_action('coupon_created', null, v_id::text, jsonb_build_object(
    'code', v_code, 'kind', p_kind, 'value', p_value, 'scope', p_scope, 'max_redemptions', p_max_redemptions,
    'max_per_user', p_max_per_user));
  return v_id;
end;
$$;

-- Las reglas del descuento, los topes y el alcance, iguales al crear y al editar. Lanza 22023 con lo que hay que corregir
create or replace function public.coupon_check(
  p_kind text, p_value numeric, p_max_redemptions integer, p_max_per_user integer, p_scope text, p_products uuid[],
  p_subjects uuid[]
) returns void
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if p_kind is null or p_kind not in ('percent', 'fixed') or p_value is null or p_value <= 0
     or (p_kind = 'percent' and p_value >= 100) or p_value <> round(p_value, 2) or p_value >= 100000000 then
    raise exception 'El descuento no es válido' using errcode = '22023';
  end if;
  if (p_max_redemptions is not null and p_max_redemptions <= 0) or p_max_per_user is null or p_max_per_user <= 0 then
    raise exception 'Los topes de uso no son válidos' using errcode = '22023';
  end if;
  if p_scope is null or p_scope not in ('all', 'products', 'subjects')
     or (p_scope = 'all' and (cardinality(p_products) > 0 or cardinality(p_subjects) > 0))
     or (p_scope = 'products' and (cardinality(p_products) = 0 or cardinality(p_subjects) > 0))
     or (p_scope = 'subjects' and (cardinality(p_subjects) = 0 or cardinality(p_products) > 0))
     or array_position(p_products, null) is not null or array_position(p_subjects, null) is not null then
    raise exception 'Lo que cubre el cupón no coincide con su alcance' using errcode = '22023';
  end if;
  if exists (
    select 1 from unnest(p_products) as x(id)
    where not exists (select 1 from public.products p where p.id = x.id and p.kind <> 'plan')
  ) or exists (
    select 1 from unnest(p_subjects) as x(id) where not exists (select 1 from public.subjects s where s.id = x.id)
  ) then
    raise exception 'Un producto o una materia del cupón no existe' using errcode = '22023';
  end if;
end;
$$;

-- ===================================================================== Edición
-- Cambia un cupón. p_patch lleva solo las llaves que cambian
--   active           true o false
--   kind y value     percent o fixed, y el porcentaje o los pesos. Si cambia el tipo tiene que venir el valor
--   validFrom        fecha, o null para que empiece ahora
--   validUntil       fecha, o null para quitar el fin
--   maxRedemptions   entero, o null para quitar el tope
--   maxPerUser       entero
--   scope            all, products o subjects, con productIds o subjectIds como la lista completa de lo que cubre. Si el
--                    alcance cambia, la lista del anterior se descarta
--   note             texto o null
-- Cualquier otra llave es un error, también code. Devuelve true si cambió algo. Lanza 22023 si el cupón no existe, ya se
-- eliminó o el cambio no es válido. Solo afecta compras nuevas
create or replace function public.admin_update_coupon(p_coupon uuid, p_patch jsonb) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v public.coupons%rowtype;
  v_new public.coupons%rowtype;
  v_key text;
  v_value numeric;
  v_old_products uuid[];
  v_old_subjects uuid[];
  v_products uuid[];
  v_subjects uuid[];
  v_retarget boolean;
begin
  perform public.course_admin_gate();
  if p_patch is null or jsonb_typeof(p_patch) <> 'object' then
    raise exception 'El cambio no es válido' using errcode = '22023';
  end if;
  for v_key in select jsonb_object_keys(p_patch) loop
    if v_key = 'code' then
      raise exception 'El código de un cupón no cambia' using errcode = '22023';
    end if;
    if v_key not in ('active', 'kind', 'value', 'validFrom', 'validUntil', 'maxRedemptions', 'maxPerUser', 'scope',
        'productIds', 'subjectIds', 'note') then
      raise exception 'De un cupón no se cambia %', v_key using errcode = '22023';
    end if;
  end loop;
  select * into v from public.coupons where id = p_coupon for update;
  if not found or v.removed_at is not null then
    raise exception 'El cupón no existe' using errcode = '22023';
  end if;
  v_new := v;
  v_value := coalesce(v.percent_off, v.amount_off_mxn);
  v_old_products := array(select t.product_id from public.coupon_targets t
    where t.coupon_id = p_coupon and t.product_id is not null order by 1);
  v_old_subjects := array(select t.subject_id from public.coupon_targets t
    where t.coupon_id = p_coupon and t.subject_id is not null order by 1);
  v_products := v_old_products;
  v_subjects := v_old_subjects;
  if p_patch ? 'kind' and p_patch ->> 'kind' is distinct from v.kind and not p_patch ? 'value' then
    raise exception 'Escribe el descuento nuevo' using errcode = '22023';
  end if;
  begin
    if p_patch ? 'active' then
      if jsonb_typeof(p_patch -> 'active') <> 'boolean' then raise exception 'active'; end if;
      v_new.active := (p_patch ->> 'active')::boolean;
    end if;
    if p_patch ? 'kind' then
      v_new.kind := p_patch ->> 'kind';
    end if;
    if p_patch ? 'value' then
      if jsonb_typeof(p_patch -> 'value') <> 'number' then raise exception 'value'; end if;
      v_value := (p_patch ->> 'value')::numeric;
    end if;
    if p_patch ? 'validFrom' then
      v_new.valid_from := coalesce((p_patch ->> 'validFrom')::timestamptz, now());
    end if;
    if p_patch ? 'validUntil' then
      v_new.valid_until := (p_patch ->> 'validUntil')::timestamptz;
    end if;
    if p_patch ? 'maxRedemptions' then
      if jsonb_typeof(p_patch -> 'maxRedemptions') not in ('number', 'null') then raise exception 'max'; end if;
      v_new.max_redemptions := (p_patch ->> 'maxRedemptions')::integer;
    end if;
    if p_patch ? 'maxPerUser' then
      if jsonb_typeof(p_patch -> 'maxPerUser') <> 'number' then raise exception 'maxPerUser'; end if;
      v_new.max_per_user := (p_patch ->> 'maxPerUser')::integer;
    end if;
    if p_patch ? 'scope' then
      v_new.scope := p_patch ->> 'scope';
      if v_new.scope is distinct from v.scope then
        v_products := '{}';
        v_subjects := '{}';
      end if;
    end if;
    if p_patch ? 'productIds' then
      if jsonb_typeof(p_patch -> 'productIds') <> 'array' then raise exception 'productIds'; end if;
      v_products := array(select distinct x::uuid from jsonb_array_elements_text(p_patch -> 'productIds') as x order by 1);
    end if;
    if p_patch ? 'subjectIds' then
      if jsonb_typeof(p_patch -> 'subjectIds') <> 'array' then raise exception 'subjectIds'; end if;
      v_subjects := array(select distinct x::uuid from jsonb_array_elements_text(p_patch -> 'subjectIds') as x order by 1);
    end if;
    if p_patch ? 'note' then
      v_new.note := nullif(left(btrim(coalesce(p_patch ->> 'note', '')), 500), '');
    end if;
  exception when others then
    raise exception 'El cambio no es válido' using errcode = '22023';
  end;
  perform public.coupon_check(v_new.kind, v_value, v_new.max_redemptions, v_new.max_per_user, v_new.scope, v_products,
    v_subjects);
  if v_new.valid_until is not null and v_new.valid_until <= v_new.valid_from then
    raise exception 'El cupón termina antes de empezar' using errcode = '22023';
  end if;
  v_new.percent_off := case when v_new.kind = 'percent' then v_value end;
  v_new.amount_off_mxn := case when v_new.kind = 'fixed' then v_value end;
  v_retarget := (v_products, v_subjects) is distinct from (v_old_products, v_old_subjects);
  if not v_retarget and v_new is not distinct from v then
    return false;
  end if;

  perform set_config('app.coupon_edit', p_coupon::text, true);
  update public.coupons
    set active = v_new.active, kind = v_new.kind, percent_off = v_new.percent_off,
      amount_off_mxn = v_new.amount_off_mxn, valid_from = v_new.valid_from, valid_until = v_new.valid_until,
      max_redemptions = v_new.max_redemptions, max_per_user = v_new.max_per_user, scope = v_new.scope, note = v_new.note
    where id = p_coupon;
  if v_retarget then
    delete from public.coupon_targets where coupon_id = p_coupon;
    insert into public.coupon_targets (coupon_id, product_id) select p_coupon, x from unnest(v_products) as x;
    insert into public.coupon_targets (coupon_id, subject_id) select p_coupon, x from unnest(v_subjects) as x;
  end if;
  perform set_config('app.coupon_edit', '', true);

  -- La bitácora guarda lo pedido y cómo estaba el descuento. De las listas solo cuántos renglones quedaron
  perform public.log_course_action('coupon_updated', null, p_coupon::text, jsonb_build_object(
    'code', v.code,
    'changes', (p_patch - array['note', 'productIds', 'subjectIds'])
      || case when p_patch ? 'note' then '{"note": "cambió"}'::jsonb else '{}'::jsonb end
      || case when v_retarget then jsonb_build_object('targets', cardinality(v_products) + cardinality(v_subjects))
        else '{}'::jsonb end,
    'before', jsonb_build_object('kind', v.kind, 'value', coalesce(v.percent_off, v.amount_off_mxn), 'scope', v.scope,
      'valid_from', v.valid_from, 'valid_until', v.valid_until, 'max_redemptions', v.max_redemptions,
      'max_per_user', v.max_per_user, 'targets', cardinality(v_old_products) + cardinality(v_old_subjects))));
  return true;
end;
$$;

-- Elimina un cupón. Lo apaga y lo saca de la lista, sin borrar nada. Devuelve false si ya estaba eliminado. Lanza 22023 si
-- no existe. Una compra abierta con ese cupón conserva su descuento
create or replace function public.admin_remove_coupon(p_coupon uuid) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v public.coupons%rowtype;
begin
  perform public.course_admin_gate();
  select * into v from public.coupons where id = p_coupon for update;
  if not found then
    raise exception 'El cupón no existe' using errcode = '22023';
  end if;
  if v.removed_at is not null then
    return false;
  end if;
  perform set_config('app.coupon_edit', p_coupon::text, true);
  update public.coupons set active = false, removed_at = now() where id = p_coupon;
  perform set_config('app.coupon_edit', '', true);
  perform public.log_course_action('coupon_removed', null, p_coupon::text, jsonb_build_object(
    'code', v.code, 'uses', (select count(*) from public.coupon_redemptions r where r.coupon_id = p_coupon)));
  return true;
end;
$$;

-- ===================================================================== Lista
-- La de 20270102000002 sin los eliminados. targets trae el producto o la materia de cada renglón de lo que cubre
create or replace function public.admin_list_coupons()
returns table (
  id uuid, code text, kind text, percent_off numeric, amount_off_mxn numeric, valid_from timestamptz,
  valid_until timestamptz, max_redemptions integer, max_per_user integer, scope text, active boolean, note text,
  created_at timestamptz, paid_uses bigint, pending_uses bigint, over_limit_uses bigint, discount_given_mxn numeric,
  targets jsonb
)
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform public.course_admin_gate();
  return query
    select c.id, c.code, c.kind, c.percent_off::numeric, c.amount_off_mxn::numeric, c.valid_from, c.valid_until,
      c.max_redemptions, c.max_per_user, c.scope, c.active, c.note, c.created_at,
      (select count(*) from public.coupon_redemptions r where r.coupon_id = c.id),
      public.coupon_pending_uses(c.id, null, null),
      (select count(*) from public.coupon_redemptions r where r.coupon_id = c.id and r.over_limit),
      coalesce((select sum(r.discount_mxn) from public.coupon_redemptions r where r.coupon_id = c.id), 0)::numeric,
      coalesce((
        select jsonb_agg(jsonb_build_object('product_id', t.product_id, 'subject_id', t.subject_id) order by t.id)
        from public.coupon_targets t where t.coupon_id = c.id), '[]'::jsonb)
    from public.coupons c
    where c.removed_at is null
    order by c.created_at desc, c.id;
end;
$$;

-- ===================================================================== Permisos de las funciones
revoke all on function public.coupons_guard() from public, anon, authenticated, service_role;
revoke all on function public.coupon_targets_guard() from public, anon, authenticated, service_role;
revoke all on function public.coupon_check(text, numeric, integer, integer, text, uuid[], uuid[])
  from public, anon, authenticated, service_role;
revoke all on function public.admin_create_coupon(text, text, numeric, timestamptz, timestamptz, integer, integer,
  text, uuid[], uuid[], text) from public, anon, authenticated, service_role;
grant execute on function public.admin_create_coupon(text, text, numeric, timestamptz, timestamptz, integer, integer,
  text, uuid[], uuid[], text) to authenticated;
revoke all on function public.admin_update_coupon(uuid, jsonb) from public, anon, authenticated, service_role;
grant execute on function public.admin_update_coupon(uuid, jsonb) to authenticated;
revoke all on function public.admin_remove_coupon(uuid) from public, anon, authenticated, service_role;
grant execute on function public.admin_remove_coupon(uuid) to authenticated;
revoke all on function public.admin_list_coupons() from public, anon, authenticated, service_role;
grant execute on function public.admin_list_coupons() to authenticated;
