-- E1 de pregrado. Atribución del enlace y herencia de la cadena (docs/PLAN_PREGRADO.md secciones 3 y 4.4, bloque E1).
--
-- Qué agrega
--   - referral_links. Un enlace personal por usuario con un token aleatorio de 32 caracteres hexadecimales (122 bits
--     de gen_random_uuid()). No se puede adivinar y no es dato personal. Solo lo crea my_referral_link(). El dueño
--     lo ve con esa función y el admin lee la tabla
--   - promoters. Quién es promotor, sus tasas (20 y 10 % por defecto, guardadas en la fila y nunca en el cliente) y
--     desde cuándo. Solo el admin escribe, con admin_set_promoter y admin_revoke_promoter. Dar de baja es marcar
--     revoked_at, nunca borrar. promoter_log guarda cada cambio con quién y cuándo y solo se agrega
--   - user_attribution. Con qué enlace llegó cada alumno, quién lo invitó y su promotor raíz heredado. Se escribe
--     una vez y nunca cambia, ni siquiera para el dueño de la base (un disparador niega update, delete y truncate).
--     Solo el admin la lee. Ninguna función que llame un alumno devuelve su promotor
--   - claim_attribution(token). La llama el cliente una sola vez al terminar el alta. Gana el primer enlace para
--     siempre. Toda llamada deja una fila, con o sin enlace (ver Decisiones), así la puerta se cierra sola
--   - my_referral_link(). Da el token del alumno (lo crea si falta) y cuántas personas llegaron con su enlace. Solo
--     el número, sin nombres ni correos
--   - Para E2. order_attribution(usuario), solo de service_role. Devuelve quién invitó, el promotor raíz, si sigue
--     vigente, el nivel (direct, second o none) y las tasas de la fila para que el cobro calcule comisiones
--   - Para M2. mark_arrived_alone(usuario, razón), solo de service_role, para que un alumno migrado quede como
--     llegó solo antes de que cualquier enlace lo alcance
--   - Para el admin. admin_list_attribution, admin_list_promoters, admin_set_promoter y admin_revoke_promoter
--
-- Decisiones
--   - Ventana del alta. claim_attribution solo atribuye dentro de las 24 horas siguientes a auth.users.created_at
--     y mientras la cuenta no tenga ninguna orden. Pasada la ventana, o con órdenes, la llamada deja una fila
--     llegó solo (reason late o has_orders) y ya no hay enlace que valga. Una cuenta sin enlace también deja su
--     fila (no_link) al terminar el alta, que es lo que cierra la puerta en el uso normal. 24 horas cubren a quien
--     confirma su correo horas después. Abrir un enlace semanas más tarde nunca atribuye
--   - Todo claim deja fila. Un token inválido (invalid_link) o el propio (own_link) tampoco atribuye y dejan una
--     fila llegó solo. Quien invita debe haberse creado antes que quien llega, lo que impide ciclos
--   - Herencia. Si quien invita es promotor vigente (sin baja y ya iniciado) el promotor raíz es él. Si no, el nuevo
--     hereda el promotor raíz de la fila de quien lo invitó, pero solo si ese promotor sigue vigente en este momento.
--     Si nadie de la cadena es promotor, queda sin promotor. Caso decidido. Si alguien de la cadena de un promotor se
--     vuelve promotor, sus invitados nuevos quedan con él como raíz, porque ya es promotor vigente al invitarlos. La
--     raíz se congela al crear la fila. Un promotor dado de baja después no se quita de los que ya tenía
--   - Migrados (M2). Una cuenta creada por la carga de alumnos pasa por mark_arrived_alone(usuario, 'migration'), que
--     deja su fila llegó solo antes de que entre. Si M2 olvidara llamarla, la ventana de 24 horas ya hace lo mismo
--     a la primera llamada de claim_attribution cuando el alumno entre semanas después (reason late)
--   - Borrar la cuenta. user_id lleva llave foránea con borrado en cascada y el disparador deja pasar ese borrado
--     (el usuario ya no existe). inviter_id y root_promoter_id no llevan llave foránea a propósito, para que borrar a
--     un invitador no mueva filas que no se pueden editar
--
-- Idempotente. Tablas e índices con if not exists, políticas y disparadores solo si faltan, sin drop de datos.
-- Se corre después de 20261216000001_course_store.sql. No toca el sistema de referidos de Party
-- (referral_codes, referrals, my_referral_code, redeem_referral_code), que sigue igual

-- ===================================================================== Tablas
create table if not exists public.referral_links (
  user_id uuid primary key references auth.users (id) on delete cascade,
  token text not null unique check (token ~ '^[0-9a-f]{32}$'),
  created_at timestamptz not null default now()
);

create table if not exists public.promoters (
  -- Sin llave foránea. Lo que ya se pagó o se pagará a un promotor no desaparece con su cuenta
  user_id uuid primary key,
  direct_pct numeric(5, 2) not null default 20 check (direct_pct between 0 and 100),
  second_pct numeric(5, 2) not null default 10 check (second_pct between 0 and 100),
  since timestamptz not null default now(),
  added_by uuid,
  revoked_at timestamptz,
  revoked_by uuid,
  updated_at timestamptz not null default now()
);

-- Cada alta, cambio de tasas y baja de un promotor. Solo se agrega
create table if not exists public.promoter_log (
  id bigint generated always as identity primary key,
  user_id uuid not null,
  action text not null check (action in ('add', 'update', 'revoke')),
  direct_pct numeric(5, 2),
  second_pct numeric(5, 2),
  actor uuid,
  note text check (char_length(note) <= 500),
  at timestamptz not null default now()
);
create index if not exists promoter_log_user on public.promoter_log (user_id, at);

create table if not exists public.user_attribution (
  user_id uuid primary key references auth.users (id) on delete cascade,
  source text not null check (source in ('link', 'alone')),
  -- Por qué llegó solo, o null si llegó con enlace
  reason text check (reason in ('no_link', 'invalid_link', 'own_link', 'late', 'has_orders', 'migration')),
  inviter_id uuid,
  root_promoter_id uuid,
  created_at timestamptz not null default now(),
  constraint user_attribution_shape check (
    (source = 'link' and reason is null and inviter_id is not null and inviter_id <> user_id
      and (root_promoter_id is null or root_promoter_id <> user_id))
    or (source = 'alone' and reason is not null and inviter_id is null and root_promoter_id is null)
  )
);
create index if not exists user_attribution_inviter on public.user_attribution (inviter_id) where inviter_id is not null;
create index if not exists user_attribution_root on public.user_attribution (root_promoter_id)
  where root_promoter_id is not null;

-- ===================================================================== Disparadores
-- Bitácora. Solo se agrega
create or replace function public.attribution_append_only() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  raise exception 'La bitácora de promotores solo se agrega' using errcode = '42501';
end;
$$;

-- La atribución se escribe una vez. Nada la edita ni la borra, con una sola excepción: el borrado en cascada de
-- una cuenta que ya no existe (derecho a borrar los propios datos)
create or replace function public.user_attribution_guard() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if tg_op = 'INSERT' then
    new.created_at := now();
    return new;
  end if;
  if tg_op = 'DELETE' and not exists (select 1 from auth.users where id = old.user_id) then
    return old;
  end if;
  raise exception 'La atribución se escribe una vez y no cambia' using errcode = '42501';
end;
$$;

create or replace function public.promoters_guard() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Un promotor no se borra. Se da de baja' using errcode = '42501';
  end if;
  new.updated_at := now();
  return new;
end;
$$;

do $$
begin
  if not exists (select 1 from pg_trigger where tgname = 'user_attribution_guard'
      and tgrelid = 'public.user_attribution'::regclass) then
    create trigger user_attribution_guard before insert or update or delete on public.user_attribution
      for each row execute function public.user_attribution_guard();
  end if;
  if not exists (select 1 from pg_trigger where tgname = 'user_attribution_no_truncate'
      and tgrelid = 'public.user_attribution'::regclass) then
    create trigger user_attribution_no_truncate before truncate on public.user_attribution
      for each statement execute function public.attribution_append_only();
  end if;
  if not exists (select 1 from pg_trigger where tgname = 'promoter_log_append_only'
      and tgrelid = 'public.promoter_log'::regclass) then
    create trigger promoter_log_append_only before update or delete on public.promoter_log
      for each row execute function public.attribution_append_only();
  end if;
  if not exists (select 1 from pg_trigger where tgname = 'promoter_log_no_truncate'
      and tgrelid = 'public.promoter_log'::regclass) then
    create trigger promoter_log_no_truncate before truncate on public.promoter_log
      for each statement execute function public.attribution_append_only();
  end if;
  if not exists (select 1 from pg_trigger where tgname = 'promoters_guard'
      and tgrelid = 'public.promoters'::regclass) then
    create trigger promoters_guard before update or delete on public.promoters
      for each row execute function public.promoters_guard();
  end if;
end $$;

-- ===================================================================== Permisos de tabla y políticas
alter table public.referral_links enable row level security;
alter table public.promoters enable row level security;
alter table public.promoter_log enable row level security;
alter table public.user_attribution enable row level security;

revoke all on public.referral_links, public.promoters, public.promoter_log, public.user_attribution
  from public, anon, authenticated, service_role;
-- Solo lectura, y las políticas dejan pasar al admin. Nadie escribe por la API, escriben las funciones de abajo
grant select on public.referral_links, public.promoters, public.promoter_log, public.user_attribution
  to authenticated;
grant select on public.promoters, public.user_attribution to service_role;

do $$
declare
  p record;
begin
  for p in select * from (values
    ('referral_links', 'referral_links_admin_select',
      $p$create policy referral_links_admin_select on public.referral_links for select to authenticated
        using (public.is_admin())$p$),
    ('promoters', 'promoters_admin_select',
      $p$create policy promoters_admin_select on public.promoters for select to authenticated
        using (public.is_admin())$p$),
    ('promoter_log', 'promoter_log_admin_select',
      $p$create policy promoter_log_admin_select on public.promoter_log for select to authenticated
        using (public.is_admin())$p$),
    ('user_attribution', 'user_attribution_admin_select',
      $p$create policy user_attribution_admin_select on public.user_attribution for select to authenticated
        using (public.is_admin())$p$)
  ) as x(tbl, name, ddl) loop
    if not exists (
      select 1 from pg_policies where schemaname = 'public' and tablename = p.tbl and policyname = p.name
    ) then
      execute p.ddl;
    end if;
  end loop;
end $$;

-- ===================================================================== Ayudas internas
-- Si alguien es promotor vigente. Sin baja y ya iniciado. Nadie la llama desde la API
create or replace function public.is_active_promoter(p_user uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1 from public.promoters
    where user_id = p_user and revoked_at is null and since <= now()
  )
$$;

-- El promotor raíz que le toca a quien llega con el enlace de p_inviter. Quien invita, si es promotor vigente.
-- Si no, el promotor raíz que ya tenía congelado quien invita, si ese sigue vigente. Si no, nadie
create or replace function public.attribution_root_for(p_inviter uuid) returns uuid
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_root uuid;
begin
  if public.is_active_promoter(p_inviter) then
    return p_inviter;
  end if;
  select root_promoter_id into v_root from public.user_attribution where user_id = p_inviter;
  if v_root is not null and public.is_active_promoter(v_root) then
    return v_root;
  end if;
  return null;
end;
$$;

-- Escribe la fila de llegó solo. Devuelve si la escribió o ya había una
create or replace function public.write_arrived_alone(p_user uuid, p_reason text) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  n integer;
begin
  insert into public.user_attribution (user_id, source, reason) values (p_user, 'alone', p_reason)
    on conflict (user_id) do nothing;
  get diagnostics n = row_count;
  return n > 0;
end;
$$;

-- ===================================================================== El enlace de cada alumno
create or replace function public.my_referral_link() returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := auth.uid();
  v_token text;
  v_count bigint;
begin
  if v_uid is null then
    raise exception 'Hace falta iniciar sesión' using errcode = '28000';
  end if;
  if not public.is_active_device() then
    raise exception 'Este dispositivo no es el activo de la cuenta' using errcode = '42501';
  end if;
  select token into v_token from public.referral_links where user_id = v_uid;
  if v_token is null then
    loop
      v_token := replace(gen_random_uuid()::text, '-', '');
      begin
        insert into public.referral_links (user_id, token) values (v_uid, v_token)
          on conflict (user_id) do nothing;
        select token into v_token from public.referral_links where user_id = v_uid;
        exit;
      exception when unique_violation then
        -- Otro enlace tenía ese token. Se prueba con otro
        null;
      end;
    end loop;
  end if;
  -- Solo el número. Ni nombres ni correos, y nada del promotor
  select count(*) into v_count from public.user_attribution where inviter_id = v_uid and source = 'link';
  return jsonb_build_object('token', v_token, 'registered', v_count);
end;
$$;

-- ===================================================================== Reclamar el enlace al terminar el alta
-- Devuelve linked, alone (sin enlace), invalid, own, late (fuera de la ventana o con órdenes) o already. Nunca dice
-- quién es el promotor ni si lo hay
create or replace function public.claim_attribution(p_token text default null) returns text
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := auth.uid();
  v_created timestamptz;
  v_token text := lower(btrim(coalesce(p_token, '')));
  v_inviter uuid;
  v_inviter_created timestamptz;
begin
  if v_uid is null then
    raise exception 'Hace falta iniciar sesión' using errcode = '28000';
  end if;
  if not public.is_active_device() then
    raise exception 'Este dispositivo no es el activo de la cuenta' using errcode = '42501';
  end if;
  -- Dos llamadas a la vez de la misma cuenta no se cruzan
  perform pg_advisory_xact_lock(hashtextextended('attribution:' || v_uid::text, 0));
  if exists (select 1 from public.user_attribution where user_id = v_uid) then
    return 'already';
  end if;
  select created_at into v_created from auth.users where id = v_uid;

  if v_token = '' then
    perform public.write_arrived_alone(v_uid, 'no_link');
    return 'alone';
  end if;
  -- Fuera de la ventana del alta, o con órdenes, ya no se atribuye
  if v_created is null or v_created < now() - interval '24 hours' then
    perform public.write_arrived_alone(v_uid, 'late');
    return 'late';
  end if;
  if exists (select 1 from public.orders where user_id = v_uid) then
    perform public.write_arrived_alone(v_uid, 'has_orders');
    return 'late';
  end if;
  if v_token !~ '^[0-9a-f]{32}$' then
    perform public.write_arrived_alone(v_uid, 'invalid_link');
    return 'invalid';
  end if;
  select user_id into v_inviter from public.referral_links where token = v_token;
  if v_inviter is null then
    perform public.write_arrived_alone(v_uid, 'invalid_link');
    return 'invalid';
  end if;
  if v_inviter = v_uid then
    perform public.write_arrived_alone(v_uid, 'own_link');
    return 'own';
  end if;
  -- Quien invita se creó antes. Así la cadena no puede dar la vuelta
  select created_at into v_inviter_created from auth.users where id = v_inviter;
  if v_inviter_created is null or v_inviter_created >= v_created then
    perform public.write_arrived_alone(v_uid, 'invalid_link');
    return 'invalid';
  end if;

  insert into public.user_attribution (user_id, source, inviter_id, root_promoter_id)
    values (v_uid, 'link', v_inviter, public.attribution_root_for(v_inviter));
  return 'linked';
end;
$$;

-- ===================================================================== Para M2. Alumnos migrados
-- Deja la fila llegó solo de una cuenta creada por la carga, antes de que entre. Devuelve si la escribió. Solo la
-- llama el servidor
create or replace function public.mark_arrived_alone(p_user uuid, p_reason text default 'migration') returns boolean
language plpgsql volatile security definer set search_path = public, pg_temp as $$
begin
  if p_user is null or not exists (select 1 from auth.users where id = p_user) then
    raise exception 'La cuenta no existe' using errcode = '23503';
  end if;
  if p_reason is distinct from 'migration' then
    raise exception 'La razón debe ser migration' using errcode = '22023';
  end if;
  return public.write_arrived_alone(p_user, p_reason);
end;
$$;

-- ===================================================================== Para E2. La atribución de una compra
-- Siempre devuelve una fila. Sin fila de atribución, source es alone. level es direct si el invitador es el promotor
-- raíz, second si el promotor raíz está más arriba en la cadena y none si no hay promotor. root_active dice si el
-- promotor raíz sigue vigente hoy. Las tasas son las de la fila del promotor raíz. Solo el servidor la llama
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
    case when a.inviter_id = a.root_promoter_id then 'direct' else 'second' end,
    pr.direct_pct, pr.second_pct;
end;
$$;

-- ===================================================================== Para el admin
create or replace function public.admin_set_promoter(
  p_user uuid, p_direct_pct numeric default null, p_second_pct numeric default null, p_note text default null
) returns void
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_existing public.promoters%rowtype;
  v_direct numeric;
  v_second numeric;
begin
  if not public.is_admin() then
    raise exception 'Solo un administrador da de alta a un promotor' using errcode = '42501';
  end if;
  if p_user is null or not exists (select 1 from auth.users where id = p_user) then
    raise exception 'La cuenta no existe' using errcode = '23503';
  end if;
  select * into v_existing from public.promoters where user_id = p_user for update;
  v_direct := coalesce(p_direct_pct, v_existing.direct_pct, 20);
  v_second := coalesce(p_second_pct, v_existing.second_pct, 10);
  if v_direct not between 0 and 100 or v_second not between 0 and 100 then
    raise exception 'Las tasas van de 0 a 100' using errcode = '22023';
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
  if not public.is_admin() then
    raise exception 'Solo un administrador da de baja a un promotor' using errcode = '42501';
  end if;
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

create or replace function public.admin_list_promoters()
returns table (
  user_id uuid, alias text, email text, direct_pct numeric, second_pct numeric, since timestamptz,
  revoked_at timestamptz, students bigint
)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
begin
  if not public.is_admin() then
    raise exception 'Solo un administrador ve a los promotores' using errcode = '42501';
  end if;
  return query
    select p.user_id, pr.alias, a.email, p.direct_pct, p.second_pct, p.since, p.revoked_at,
      (select count(*) from public.user_attribution ua where ua.root_promoter_id = p.user_id)
    from public.promoters p
    left join public.profiles pr on pr.id = p.user_id
    left join public.private_accounts a on a.user_id = p.user_id
    order by p.revoked_at is not null, p.since desc, p.user_id;
end;
$$;

create or replace function public.admin_list_attribution(
  p_limit integer default 100, p_offset integer default 0, p_root uuid default null
)
returns table (
  user_id uuid, alias text, email text, source text, reason text, inviter_id uuid, inviter_alias text,
  root_promoter_id uuid, root_alias text, created_at timestamptz
)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
begin
  if not public.is_admin() then
    raise exception 'Solo un administrador ve la atribución' using errcode = '42501';
  end if;
  return query
    select ua.user_id, pu.alias, au.email, ua.source, ua.reason, ua.inviter_id, pi.alias,
      ua.root_promoter_id, pr.alias, ua.created_at
    from public.user_attribution ua
    left join public.profiles pu on pu.id = ua.user_id
    left join public.private_accounts au on au.user_id = ua.user_id
    left join public.profiles pi on pi.id = ua.inviter_id
    left join public.profiles pr on pr.id = ua.root_promoter_id
    where p_root is null or ua.root_promoter_id = p_root
    order by ua.created_at desc, ua.user_id
    limit least(greatest(coalesce(p_limit, 100), 1), 500)
    offset greatest(coalesce(p_offset, 0), 0);
end;
$$;

-- ===================================================================== Permisos de funciones
-- Supabase da execute a todos al crear una función. Aquí se cierra y se abre solo a quien toca
revoke all on function public.is_active_promoter(uuid) from public, anon, authenticated, service_role;
revoke all on function public.attribution_root_for(uuid) from public, anon, authenticated, service_role;
revoke all on function public.write_arrived_alone(uuid, text) from public, anon, authenticated, service_role;
revoke all on function public.attribution_append_only() from public, anon, authenticated, service_role;
revoke all on function public.user_attribution_guard() from public, anon, authenticated, service_role;
revoke all on function public.promoters_guard() from public, anon, authenticated, service_role;
-- Del alumno, con sesión y dispositivo activo
revoke all on function public.my_referral_link() from public, anon, authenticated, service_role;
grant execute on function public.my_referral_link() to authenticated;
revoke all on function public.claim_attribution(text) from public, anon, authenticated, service_role;
grant execute on function public.claim_attribution(text) to authenticated;
-- Del servidor
revoke all on function public.order_attribution(uuid) from public, anon, authenticated, service_role;
grant execute on function public.order_attribution(uuid) to service_role;
revoke all on function public.mark_arrived_alone(uuid, text) from public, anon, authenticated, service_role;
grant execute on function public.mark_arrived_alone(uuid, text) to service_role;
-- Del admin, con is_admin() por dentro
revoke all on function public.admin_set_promoter(uuid, numeric, numeric, text)
  from public, anon, authenticated, service_role;
grant execute on function public.admin_set_promoter(uuid, numeric, numeric, text) to authenticated;
revoke all on function public.admin_revoke_promoter(uuid, text) from public, anon, authenticated, service_role;
grant execute on function public.admin_revoke_promoter(uuid, text) to authenticated;
revoke all on function public.admin_list_promoters() from public, anon, authenticated, service_role;
grant execute on function public.admin_list_promoters() to authenticated;
revoke all on function public.admin_list_attribution(integer, integer, uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.admin_list_attribution(integer, integer, uuid) to authenticated;

-- Comprobación
select
  (select count(*) from pg_tables where schemaname = 'public'
    and tablename in ('referral_links', 'promoters', 'promoter_log', 'user_attribution')) as tablas_nuevas,
  has_table_privilege('authenticated', 'public.user_attribution', 'insert,update,delete') as sesion_escribe_atribucion,
  has_function_privilege('anon', 'public.claim_attribution(text)', 'execute') as anonimo_reclama,
  has_function_privilege('authenticated', 'public.order_attribution(uuid)', 'execute') as sesion_ve_atribucion;
