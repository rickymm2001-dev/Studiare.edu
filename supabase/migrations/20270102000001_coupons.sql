-- Cupones de descuento para la compra de cursos (docs/CARRITO_Y_CUPONES.md, docs/REPLANTEO_ESTRUCTURA.md paso 2).
--
-- Qué agrega
--   - coupons. Un código en mayúsculas, de porcentaje (más de 0 y menos de 100) o de monto fijo en pesos, con
--     vigencia, tope total de usos (null es sin tope), tope por alumno y alcance (todo, ciertos productos o ciertas
--     materias). Después de crearlo solo cambian active, valid_until, max_redemptions y note. Nunca se borra
--   - coupon_targets. Los productos o las materias que cubre un cupón de alcance products o subjects. Una materia
--     cubre sus bloques y sus clases. Se escriben al crear el cupón y no cambian
--   - coupon_redemptions. Un renglón por compra pagada que usó un cupón. Solo se agrega, como order_incidents. Si
--     el pago llegó cuando el cupón ya estaba agotado queda over_limit, porque el dinero ya entró y el cupón se
--     respetó en el precio
--   - admin_create_coupon y admin_update_coupon, por course_admin_gate y con su renglón en la bitácora del admin.
--     La lista con usos pagados y pendientes (admin_list_coupons) está en 20270102000002_course_cart.sql porque
--     cuenta las compras del carrito
--   - El ajuste course_cart (cuántos productos por compra y los mínimos de cobro). Los mínimos y el tope de OXXO
--     nacen vacíos. Los pone Ricardo cuando confirme con Stripe los montos de su cuenta
--
-- Decisiones por omisión, fáciles de cambiar
--   - Un cupón por compra, y nunca junto con créditos
--   - Un reembolso no libera el uso del cupón
--   - Los cupones son solo para clases, bloques y materias. Las suscripciones no los usan
--
-- Nadie de la API lee las tablas, salvo el admin. Un alumno nunca lista códigos. Es idempotente. Se corre después
-- de 20261230000002_pro_ai.sql. No edita las migraciones anteriores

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
    from unnest(v_current || array['coupon_created', 'coupon_updated']) as x;
  alter table public.admin_course_actions drop constraint if exists admin_course_actions_action_check;
  execute format(
    'alter table public.admin_course_actions add constraint admin_course_actions_action_check check (action in (%s))',
    (select string_agg(quote_literal(x), ', ') from unnest(v_all) as x)
  );
end $$;

-- ===================================================================== Ajuste del carrito
-- maxItems es cuántos productos caben en una compra. minChargeMxn es el cobro mínimo de una compra, minLineMxn el de
-- cada renglón después del descuento y oxxoMaxMxn el monto más alto que se paga en OXXO. Los tres últimos nacen
-- en null (sin tope propio) a propósito. No se inventan cifras de Stripe. Ricardo los pone con lo que diga su cuenta
insert into public.platform_settings (key, value)
  values ('course_cart', '{"maxItems": 10, "minChargeMxn": null, "minLineMxn": null, "oxxoMaxMxn": null}'::jsonb)
  on conflict (key) do nothing;

-- ===================================================================== Cupones
create table if not exists public.coupons (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-Z0-9-]{4,32}$'),
  kind text not null check (kind in ('percent', 'fixed')),
  percent_off numeric(5, 2) check (percent_off > 0 and percent_off < 100),
  amount_off_mxn numeric(10, 2) check (amount_off_mxn > 0),
  valid_from timestamptz not null default now(),
  valid_until timestamptz,
  -- null es sin tope
  max_redemptions integer check (max_redemptions is null or max_redemptions > 0),
  max_per_user integer not null default 1 check (max_per_user > 0),
  scope text not null default 'all' check (scope in ('all', 'products', 'subjects')),
  active boolean not null default true,
  note text check (note is null or char_length(note) <= 500),
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint coupons_kind_value check (
    (kind = 'percent' and percent_off is not null and amount_off_mxn is null)
    or (kind = 'fixed' and amount_off_mxn is not null and percent_off is null)
  ),
  constraint coupons_dates check (valid_until is null or valid_until > valid_from)
);

-- Después de crearlo solo cambian active, valid_until, max_redemptions y note. Nunca se borra, porque las compras
-- que lo usaron lo siguen nombrando
create or replace function public.coupons_guard() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if tg_op = 'DELETE' or tg_op = 'TRUNCATE' then
    raise exception 'Los cupones no se borran. Se desactivan' using errcode = '42501';
  end if;
  if (new.id, new.code, new.kind, new.percent_off, new.amount_off_mxn, new.valid_from, new.max_per_user, new.scope,
      new.created_by, new.created_at)
     is distinct from (old.id, old.code, old.kind, old.percent_off, old.amount_off_mxn, old.valid_from,
      old.max_per_user, old.scope, old.created_by, old.created_at) then
    raise exception 'De un cupón solo cambian si está activo, su fin, su tope de usos y su nota' using errcode = '42501';
  end if;
  new.updated_at := now();
  return new;
end;
$$;
drop trigger if exists coupons_guard on public.coupons;
create trigger coupons_guard before update or delete on public.coupons
  for each row execute function public.coupons_guard();
drop trigger if exists coupons_no_truncate on public.coupons;
create trigger coupons_no_truncate before truncate on public.coupons
  for each statement execute function public.coupons_guard();

-- Lo que cubre un cupón de alcance products o subjects. Una materia cubre sus bloques y sus clases
create table if not exists public.coupon_targets (
  id bigint generated always as identity primary key,
  coupon_id uuid not null references public.coupons (id),
  product_id uuid references public.products (id),
  subject_id uuid references public.subjects (id),
  constraint coupon_targets_one check ((product_id is null) <> (subject_id is null))
);
create unique index if not exists coupon_targets_product on public.coupon_targets (coupon_id, product_id)
  where product_id is not null;
create unique index if not exists coupon_targets_subject on public.coupon_targets (coupon_id, subject_id)
  where subject_id is not null;

-- Lo que cubre un cupón se fija al crearlo
create or replace function public.coupon_targets_guard() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  raise exception 'Lo que cubre un cupón no cambia' using errcode = '42501';
end;
$$;
drop trigger if exists coupon_targets_guard on public.coupon_targets;
create trigger coupon_targets_guard before update or delete on public.coupon_targets
  for each row execute function public.coupon_targets_guard();
drop trigger if exists coupon_targets_no_truncate on public.coupon_targets;
create trigger coupon_targets_no_truncate before truncate on public.coupon_targets
  for each statement execute function public.coupon_targets_guard();

-- Un renglón por compra pagada con cupón. Solo se agrega. checkout_id sin llave foránea, como order_incidents. user_id
-- sin llave foránea para que el uso siga contando aunque la cuenta se borre
create table if not exists public.coupon_redemptions (
  id bigint generated always as identity primary key,
  coupon_id uuid not null references public.coupons (id),
  checkout_id uuid not null unique,
  user_id uuid not null,
  discount_mxn numeric(10, 2) not null check (discount_mxn > 0),
  -- El pago llegó con el cupón ya agotado (en total o para ese alumno). El precio se respetó igual
  over_limit boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists coupon_redemptions_coupon on public.coupon_redemptions (coupon_id, user_id);

create or replace function public.coupon_redemptions_append_only() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  raise exception 'Los usos de un cupón solo se agregan' using errcode = '42501';
end;
$$;
drop trigger if exists coupon_redemptions_append_only on public.coupon_redemptions;
create trigger coupon_redemptions_append_only before update or delete on public.coupon_redemptions
  for each row execute function public.coupon_redemptions_append_only();
drop trigger if exists coupon_redemptions_no_truncate on public.coupon_redemptions;
create trigger coupon_redemptions_no_truncate before truncate on public.coupon_redemptions
  for each statement execute function public.coupon_redemptions_append_only();

-- ===================================================================== Permisos por fila
-- Solo el admin lee. Nadie escribe por la API. Las funciones de abajo escriben como dueño
alter table public.coupons enable row level security;
alter table public.coupon_targets enable row level security;
alter table public.coupon_redemptions enable row level security;
revoke all on public.coupons from public, anon, authenticated, service_role;
revoke all on public.coupon_targets from public, anon, authenticated, service_role;
revoke all on public.coupon_redemptions from public, anon, authenticated, service_role;
grant select on public.coupons to authenticated;
grant select on public.coupon_targets to authenticated;
grant select on public.coupon_redemptions to authenticated;
drop policy if exists coupons_select on public.coupons;
create policy coupons_select on public.coupons for select to authenticated using (public.is_admin());
drop policy if exists coupon_targets_select on public.coupon_targets;
create policy coupon_targets_select on public.coupon_targets for select to authenticated using (public.is_admin());
drop policy if exists coupon_redemptions_select on public.coupon_redemptions;
create policy coupon_redemptions_select on public.coupon_redemptions for select to authenticated
  using (public.is_admin());

-- ===================================================================== Funciones del admin
-- Crea un cupón. p_value es el porcentaje (percent) o los pesos (fixed). p_products y p_subjects son lo que cubre,
-- solo con su alcance. Lanza 22023 si algo no es válido y 23505 si el código ya existe. Devuelve el id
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
  if v_code !~ '^[A-Z0-9-]{4,32}$' then
    raise exception 'El código lleva de 4 a 32 letras, números o guiones' using errcode = '22023';
  end if;
  if p_kind is null or p_kind not in ('percent', 'fixed') or p_value is null or p_value <= 0
     or (p_kind = 'percent' and p_value >= 100) or p_value <> round(p_value, 2) then
    raise exception 'El descuento no es válido' using errcode = '22023';
  end if;
  if p_valid_until is not null and p_valid_until <= v_from then
    raise exception 'El cupón termina antes de empezar' using errcode = '22023';
  end if;
  if (p_max_redemptions is not null and p_max_redemptions <= 0) or p_max_per_user is null or p_max_per_user <= 0 then
    raise exception 'Los topes de uso no son válidos' using errcode = '22023';
  end if;
  if p_scope is null or p_scope not in ('all', 'products', 'subjects')
     or (p_scope = 'all' and (cardinality(v_products) > 0 or cardinality(v_subjects) > 0))
     or (p_scope = 'products' and (cardinality(v_products) = 0 or cardinality(v_subjects) > 0))
     or (p_scope = 'subjects' and (cardinality(v_subjects) = 0 or cardinality(v_products) > 0))
     or array_position(v_products, null) is not null or array_position(v_subjects, null) is not null then
    raise exception 'Lo que cubre el cupón no coincide con su alcance' using errcode = '22023';
  end if;
  if exists (
    select 1 from unnest(v_products) as x(id)
    where not exists (select 1 from public.products p where p.id = x.id and p.kind <> 'plan')
  ) or exists (
    select 1 from unnest(v_subjects) as x(id) where not exists (select 1 from public.subjects s where s.id = x.id)
  ) then
    raise exception 'Un producto o una materia del cupón no existe' using errcode = '22023';
  end if;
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

-- Cambia un cupón. p_patch lleva solo las llaves que cambian: active (true o false), validUntil (fecha o null para
-- quitar el fin), maxRedemptions (entero o null para quitar el tope) y note. Cualquier otra llave es un error.
-- Devuelve true si cambió algo. Lanza 22023 si el cupón no existe o el cambio no es válido
create or replace function public.admin_update_coupon(p_coupon uuid, p_patch jsonb) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v public.coupons%rowtype;
  v_new public.coupons%rowtype;
  v_key text;
begin
  perform public.course_admin_gate();
  if p_patch is null or jsonb_typeof(p_patch) <> 'object' then
    raise exception 'El cambio no es válido' using errcode = '22023';
  end if;
  for v_key in select jsonb_object_keys(p_patch) loop
    if v_key not in ('active', 'validUntil', 'maxRedemptions', 'note') then
      raise exception 'De un cupón no se cambia %', v_key using errcode = '22023';
    end if;
  end loop;
  select * into v from public.coupons where id = p_coupon for update;
  if not found then
    raise exception 'El cupón no existe' using errcode = '22023';
  end if;
  v_new := v;
  begin
    if p_patch ? 'active' then
      if jsonb_typeof(p_patch -> 'active') <> 'boolean' then raise exception 'active'; end if;
      v_new.active := (p_patch ->> 'active')::boolean;
    end if;
    if p_patch ? 'validUntil' then
      v_new.valid_until := (p_patch ->> 'validUntil')::timestamptz;
    end if;
    if p_patch ? 'maxRedemptions' then
      if jsonb_typeof(p_patch -> 'maxRedemptions') not in ('number', 'null') then raise exception 'max'; end if;
      v_new.max_redemptions := (p_patch ->> 'maxRedemptions')::integer;
    end if;
    if p_patch ? 'note' then
      v_new.note := nullif(left(btrim(coalesce(p_patch ->> 'note', '')), 500), '');
    end if;
  exception when others then
    raise exception 'El cambio no es válido' using errcode = '22023';
  end;
  if (v_new.max_redemptions is not null and v_new.max_redemptions <= 0)
     or (v_new.valid_until is not null and v_new.valid_until <= v_new.valid_from) then
    raise exception 'El cambio no es válido' using errcode = '22023';
  end if;
  if (v_new.active, v_new.valid_until, v_new.max_redemptions, v_new.note)
     is not distinct from (v.active, v.valid_until, v.max_redemptions, v.note) then
    return false;
  end if;
  update public.coupons
    set active = v_new.active, valid_until = v_new.valid_until, max_redemptions = v_new.max_redemptions,
      note = v_new.note
    where id = p_coupon;
  perform public.log_course_action('coupon_updated', null, p_coupon::text, jsonb_build_object(
    'code', v.code, 'changes', p_patch - 'note' || case when p_patch ? 'note' then '{"note": "cambió"}'::jsonb
      else '{}'::jsonb end));
  return true;
end;
$$;

-- ===================================================================== Permisos de las funciones
revoke all on function public.coupons_guard() from public, anon, authenticated, service_role;
revoke all on function public.coupon_targets_guard() from public, anon, authenticated, service_role;
revoke all on function public.coupon_redemptions_append_only() from public, anon, authenticated, service_role;
revoke all on function public.admin_create_coupon(text, text, numeric, timestamptz, timestamptz, integer, integer,
  text, uuid[], uuid[], text) from public, anon, authenticated, service_role;
grant execute on function public.admin_create_coupon(text, text, numeric, timestamptz, timestamptz, integer, integer,
  text, uuid[], uuid[], text) to authenticated;
revoke all on function public.admin_update_coupon(uuid, jsonb) from public, anon, authenticated, service_role;
grant execute on function public.admin_update_coupon(uuid, jsonb) to authenticated;
