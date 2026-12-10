-- Panel de administrador de cursos (D2 del plan de pregrado, docs/PLAN_PREGRADO.md sección 3 y bloque D2).
--
-- Qué agrega, solo lo que faltaba
--   - admin_course_actions. Bitácora de lo que hace el admin con cursos. Quién y cuándo en cada renglón. Solo
--     se agrega, un disparador niega update, delete y truncate. Sin llaves foráneas, para que la historia
--     sobreviva al borrado de cuentas. Nunca lleva correos ni nombres. El cambio de rol de un instructor queda
--     además en role_audit, que ya existía y es la bitácora de roles
--   - Búsqueda de alumno por correo, accesos de un alumno con su estado, dar acceso a mano y quitarlo con motivo
--   - Compras. Lista de órdenes con filtro de estado y lista de los incidentes de order_incidents
--   - Productos. Lista con su precio vigente, alta de producto de clase, bloque o materia, cambio de meses de
--     acceso y de visibilidad, y precio nuevo (siempre un renglón nuevo en product_prices, con su historia)
--   - Instructores. Dar o quitar el rol (por set_user_role, que escribe role_audit) y asignar el dueño de una
--     materia
--   - Avisos. Lista de admin_alerts y marcar como atendido (por admin_resolve_alert de A1)
--
-- Reglas que se repiten aquí porque las funciones security definer se saltan los disparadores de F1
--   - Toda función pide sesión y rol admin o dueño (is_admin, el instructor NO cuenta). Para el admin la
--     protección real es el segundo factor (aal2) que is_admin ya exige. is_active_device siempre da verdadero
--     para él, y se llama igual por si esa regla cambia
--   - Un precio es positivo, de a lo más dos decimales, y una clase, bloque o materia solo se vende en un pago
--   - Lo que vende un producto no se cambia, solo los meses de acceso (de lo que se vende en un pago) y si se ve
--   - Un acceso a mano tiene fin futuro y de a lo más cinco años, solo de contenido publicado, y quitar es marcar,
--     nunca borrar. Un acceso de compra no se quita aquí, se quita con la devolución de su orden
--   - La bitácora de productos, precios, dueño de materia y avisos la escriben disparadores, así cualquier vía
--     (la función del panel o la escritura directa del admin por la API) deja exactamente un renglón
--   - Los precios recurrentes de los planes no se ponen desde aquí hasta que se crucen con Stripe
--
-- Cómo llega el precio al cobro. open_course_order (B1) lee current_product_prices, la vista que toma el renglón
-- más reciente ya vigente de product_prices, y el cobro de Stripe usa price_data con ese monto en centavos. Un
-- precio agregado aquí es el que se cobra a la siguiente compra, sin desplegar nada
--
-- Es idempotente. Se corre después de 20261216000001_course_store.sql. No edita las migraciones anteriores

-- ===================================================================== Bitácora
create table if not exists public.admin_course_actions (
  id bigint generated always as identity primary key,
  actor_id uuid not null,
  action text not null check (action in (
    'access_granted', 'access_revoked', 'product_created', 'product_updated', 'price_added',
    'instructor_role_set', 'subject_instructor_set', 'alert_attended'
  )),
  -- Alumno al que toca la acción, si toca a uno. Sin llave foránea a propósito
  target_user uuid,
  -- Acceso, producto, materia o aviso sobre el que se actuó
  target_id text check (char_length(target_id) <= 80),
  detail jsonb not null default '{}'::jsonb
    check (jsonb_typeof(detail) = 'object' and char_length(detail::text) <= 2000),
  created_at timestamptz not null default now()
);
create index if not exists admin_course_actions_recent on public.admin_course_actions (created_at desc);
create index if not exists admin_course_actions_actor on public.admin_course_actions (actor_id, created_at desc);

create or replace function public.admin_course_actions_append_only() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  raise exception 'La bitácora del panel de cursos solo se agrega' using errcode = '42501';
end;
$$;
drop trigger if exists admin_course_actions_append_only on public.admin_course_actions;
create trigger admin_course_actions_append_only before update or delete on public.admin_course_actions
  for each row execute function public.admin_course_actions_append_only();
drop trigger if exists admin_course_actions_no_truncate on public.admin_course_actions;
create trigger admin_course_actions_no_truncate before truncate on public.admin_course_actions
  for each statement execute function public.admin_course_actions_append_only();

alter table public.admin_course_actions enable row level security;
revoke all on public.admin_course_actions from public, anon, authenticated, service_role;
revoke all on sequence public.admin_course_actions_id_seq from public, anon, authenticated, service_role;
grant select on public.admin_course_actions to authenticated;
drop policy if exists admin_course_actions_select on public.admin_course_actions;
create policy admin_course_actions_select on public.admin_course_actions for select to authenticated
  using ((select public.is_admin()));

-- ===================================================================== Ayudas internas
-- Sesión, admin o dueño y dispositivo activo. Nadie la ejecuta por la API, solo las funciones de abajo
create or replace function public.course_admin_gate() returns void
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null then
    raise exception 'Hace falta iniciar sesión' using errcode = '28000';
  end if;
  if not public.is_admin() then
    raise exception 'Solo un administrador usa el panel de cursos' using errcode = '42501';
  end if;
  if not public.is_active_device() then
    raise exception 'Este dispositivo no es el activo de la cuenta' using errcode = '42501';
  end if;
end;
$$;

-- Deja el renglón de la bitácora con quién (auth.uid) y cuándo (now). Nada de correos en el detalle
create or replace function public.log_course_action(
  p_action text, p_target_user uuid, p_target_id text, p_detail jsonb default '{}'::jsonb
) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into public.admin_course_actions (actor_id, action, target_user, target_id, detail)
    values (auth.uid(), p_action, p_target_user, p_target_id, coalesce(p_detail, '{}'::jsonb));
end;
$$;

-- Título de lo que cubre un acceso o un producto, de la clase, el bloque o la materia
create or replace function public.course_target_title(p_lesson uuid, p_block uuid, p_subject uuid)
returns text
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(
    (select l.title from public.lessons l where l.id = p_lesson),
    (select b.title from public.blocks b where b.id = p_block),
    (select s.title from public.subjects s where s.id = p_subject)
  )
$$;

-- ===================================================================== Disparadores de la bitácora
-- Dejan el renglón con auth.uid() como autor sea cual sea la vía. Sin sesión (el servidor, las migraciones) no
-- hay quién y no dejan renglón. Las funciones del panel ya no escriben el renglón de estas tablas, así que
-- cada cambio deja uno solo
create or replace function public.products_course_log() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null then
    return null;
  end if;
  if tg_op = 'INSERT' then
    perform public.log_course_action('product_created', null, new.id::text,
      jsonb_build_object('kind', new.kind, 'target', coalesce(new.lesson_id, new.block_id, new.subject_id),
        'access_months', new.access_months));
  elsif new.access_months is distinct from old.access_months or new.visible is distinct from old.visible then
    perform public.log_course_action('product_updated', null, new.id::text,
      jsonb_build_object('access_months', new.access_months, 'visible', new.visible,
        'before_months', old.access_months, 'before_visible', old.visible));
  end if;
  return null;
end;
$$;
drop trigger if exists products_course_log on public.products;
create trigger products_course_log after insert or update on public.products
  for each row execute function public.products_course_log();

create or replace function public.product_prices_course_log() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_before numeric;
begin
  if auth.uid() is null then
    return null;
  end if;
  select pp.amount_mxn into v_before from public.product_prices pp
    where pp.product_id = new.product_id and pp.billing = new.billing and pp.id <> new.id
      and pp.valid_from <= now()
    order by pp.valid_from desc, pp.created_at desc limit 1;
  perform public.log_course_action('price_added', null, new.id::text,
    jsonb_build_object('product', new.product_id, 'billing', new.billing, 'amount_mxn', new.amount_mxn,
      'before_amount_mxn', v_before));
  return null;
end;
$$;
drop trigger if exists product_prices_course_log on public.product_prices;
create trigger product_prices_course_log after insert on public.product_prices
  for each row execute function public.product_prices_course_log();

create or replace function public.subjects_course_log() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null then
    return null;
  end if;
  if tg_op = 'INSERT' then
    if new.instructor_id is null then
      return null;
    end if;
    perform public.log_course_action('subject_instructor_set', new.instructor_id, new.id::text,
      jsonb_build_object('before', null, 'after', new.instructor_id));
  elsif new.instructor_id is distinct from old.instructor_id then
    perform public.log_course_action('subject_instructor_set', new.instructor_id, new.id::text,
      jsonb_build_object('before', old.instructor_id, 'after', new.instructor_id));
  end if;
  return null;
end;
$$;
drop trigger if exists subjects_course_log on public.subjects;
create trigger subjects_course_log after insert or update on public.subjects
  for each row execute function public.subjects_course_log();

create or replace function public.admin_alerts_course_log() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is not null and old.resolved_at is null and new.resolved_at is not null then
    perform public.log_course_action('alert_attended', null, new.id::text, '{}'::jsonb);
  end if;
  return null;
end;
$$;
drop trigger if exists admin_alerts_course_log on public.admin_alerts;
create trigger admin_alerts_course_log after update on public.admin_alerts
  for each row execute function public.admin_alerts_course_log();

-- Quien sigue siendo dueño de una materia no deja de ser instructor por una sesión, sea por set_user_role o por
-- la vía que sea. Primero se reasigna la materia. El servidor (sin sesión) conserva su paso libre, que F1 usa
create or replace function public.user_roles_instructor_owner_guard() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is not null and old.role::text = 'instructor' and new.role::text <> 'instructor'
     and exists (select 1 from public.subjects s where s.instructor_id = old.user_id) then
    raise exception 'Primero reasigna sus materias' using errcode = '22023';
  end if;
  return new;
end;
$$;
drop trigger if exists user_roles_instructor_owner_guard on public.user_roles;
create trigger user_roles_instructor_owner_guard before update on public.user_roles
  for each row execute function public.user_roles_instructor_owner_guard();

-- ===================================================================== Alumnos
-- Busca por correo. Al menos tres letras, los comodines se buscan tal cual, a lo más 20 resultados. Es la
-- única forma de llegar a un alumno desde el panel, y no deja rastro del correo buscado
create or replace function public.admin_find_student(p_email text)
returns table (user_id uuid, alias text, email text, role text, created_at timestamptz)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
declare
  v_like text;
begin
  perform public.course_admin_gate();
  if p_email is null or char_length(btrim(p_email)) < 3 then
    raise exception 'Escribe al menos tres letras del correo' using errcode = '22023';
  end if;
  v_like := '%' || replace(replace(replace(btrim(p_email), '\', '\\'), '%', '\%'), '_', '\_') || '%';
  return query
    select u.id, p.alias, u.email::text, coalesce(r.role, 'student'::public.app_role)::text, u.created_at
    from auth.users u
    left join public.profiles p on p.id = u.id
    left join public.user_roles r on r.user_id = u.id
    where u.email ilike v_like
    order by u.email
    limit 20;
end;
$$;

-- Todos los accesos de un alumno, vigentes, por empezar, vencidos y quitados, del más reciente al más antiguo
create or replace function public.admin_user_access(p_user uuid)
returns table (
  id uuid, scope text, title text, source text, state text, starts_at timestamptz, ends_at timestamptz,
  created_at timestamptz, note text, revoked_at timestamptz, revoke_reason text
)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
begin
  perform public.course_admin_gate();
  return query
    select g.id, g.scope, public.course_target_title(g.lesson_id, g.block_id, g.subject_id), g.source,
      case
        when g.revoked_at is not null then 'revoked'
        when g.ends_at <= now() then 'expired'
        when g.starts_at > now() then 'upcoming'
        else 'active'
      end,
      g.starts_at, g.ends_at, g.created_at, g.note, g.revoked_at, g.revoke_reason
    from public.access_grants g
    where g.user_id = p_user
    order by g.created_at desc, g.id
    limit 200;
end;
$$;

-- Núcleo de dar un acceso a mano. Lo comparten el panel y la función de F1, que conserva sus propios códigos de
-- error (los de las restricciones de la tabla). Rechaza contenido que no está publicado y deja el renglón
create or replace function public.course_give_access_core(
  p_user uuid, p_scope text, p_target uuid, p_ends_at timestamptz, p_note text
) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_status text;
  v_id uuid;
begin
  if p_scope = 'lesson' then
    select l.status into v_status from public.lessons l where l.id = p_target;
  elsif p_scope = 'block' then
    select b.status into v_status from public.blocks b where b.id = p_target;
  elsif p_scope = 'subject' then
    select s.status into v_status from public.subjects s where s.id = p_target;
  end if;
  if v_status is not null and v_status <> 'published' then
    raise exception 'Ese contenido todavía no está publicado. Publícalo antes de dar acceso' using errcode = '22023';
  end if;
  v_id := public.grant_access(p_user, p_scope, p_target, now(), p_ends_at, 'manual', null, null, auth.uid(),
    nullif(btrim(coalesce(p_note, '')), ''));
  perform public.log_course_action('access_granted', p_user, v_id::text,
    jsonb_build_object('scope', p_scope, 'target', p_target, 'ends_at', p_ends_at));
  return v_id;
end;
$$;

-- Núcleo de quitar un acceso. Un acceso de compra no se quita aquí, porque la orden seguiría pagada y el alumno
-- podría pagar dos veces. Se quita con la devolución de su orden
create or replace function public.course_revoke_access_core(p_grant uuid, p_log_reason text) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user uuid;
  v_source text;
  v_done boolean;
begin
  select g.user_id, g.source into v_user, v_source from public.access_grants g where g.id = p_grant;
  if v_source = 'purchase' then
    raise exception 'Un acceso de compra se quita con la devolución de su orden' using errcode = '22023';
  end if;
  v_done := public.revoke_access(p_grant, 'admin', auth.uid());
  if v_done then
    perform public.log_course_action('access_revoked', v_user, p_grant::text,
      jsonb_strip_nulls(jsonb_build_object('reason', p_log_reason)));
  end if;
  return v_done;
end;
$$;

-- Da un acceso a mano, desde ahora hasta la fecha que elige el admin
create or replace function public.admin_give_course_access(
  p_user uuid, p_scope text, p_target uuid, p_ends_at timestamptz, p_note text default null
) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.course_admin_gate();
  if p_scope is null or p_scope not in ('lesson', 'block', 'subject', 'tools', 'all_courses') then
    raise exception 'Ese alcance no existe' using errcode = '22023';
  end if;
  if p_ends_at is null or p_ends_at <= now() then
    raise exception 'El acceso debe terminar en el futuro' using errcode = '22023';
  end if;
  if p_ends_at - now() > interval '1830 days' then
    raise exception 'Un acceso dura como máximo cinco años' using errcode = '22023';
  end if;
  if p_note is not null and char_length(p_note) > 500 then
    raise exception 'La nota es de a lo más 500 letras' using errcode = '22023';
  end if;
  if (p_scope = 'lesson' and not exists (select 1 from public.lessons where id = p_target))
     or (p_scope = 'block' and not exists (select 1 from public.blocks where id = p_target))
     or (p_scope = 'subject' and not exists (select 1 from public.subjects where id = p_target)) then
    raise exception 'Eso no existe en el catálogo' using errcode = '22023';
  end if;
  return public.course_give_access_core(p_user, p_scope, p_target, p_ends_at, p_note);
end;
$$;

-- Quita un acceso con su motivo. Solo marca, una vez. Devuelve false si ya estaba quitado o no existe
create or replace function public.admin_revoke_course_access(p_grant uuid, p_reason text) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.course_admin_gate();
  if p_reason is null or char_length(btrim(p_reason)) < 3 or char_length(p_reason) > 300 then
    raise exception 'Escribe el motivo, de 3 a 300 letras' using errcode = '22023';
  end if;
  return public.course_revoke_access_core(p_grant, btrim(p_reason));
end;
$$;

-- Las funciones de F1 siguen con su firma, sus permisos y sus códigos de error, y comparten el núcleo del panel,
-- así que también rechazan lo no publicado, no quitan accesos de compra y dejan su renglón
create or replace function public.admin_grant_access(
  p_user uuid, p_scope text, p_target uuid, p_ends_at timestamptz, p_note text default null
) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not public.is_admin() then
    raise exception 'Solo un administrador da accesos a mano' using errcode = '42501';
  end if;
  return public.course_give_access_core(p_user, p_scope, p_target, p_ends_at, p_note);
end;
$$;

create or replace function public.admin_revoke_access(p_grant uuid) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not public.is_admin() then
    raise exception 'Solo un administrador quita accesos' using errcode = '42501';
  end if;
  return public.course_revoke_access_core(p_grant, null);
end;
$$;

-- ===================================================================== Compras
-- Órdenes, de la más reciente a la más antigua, con filtro opcional de estado. Con el correo del alumno, que
-- solo ve el admin. Sin ids de la pasarela
create or replace function public.admin_list_orders(
  p_status text default null, p_limit integer default 50, p_offset integer default 0
) returns table (
  id uuid, user_id uuid, alias text, email text, kind text, title text, list_price_mxn numeric,
  credits_applied_mxn numeric, charged_mxn numeric, method text, status text, created_at timestamptz,
  paid_at timestamptz, incident_count bigint, total bigint
)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
declare
  v_limit integer := least(greatest(coalesce(p_limit, 50), 1), 100);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
begin
  perform public.course_admin_gate();
  if p_status is not null and p_status not in
     ('pending', 'paid', 'expired', 'failed', 'canceled', 'refunded', 'disputed') then
    raise exception 'Ese estado de orden no existe' using errcode = '22023';
  end if;
  return query
    select o.id, o.user_id, pr.alias, u.email::text, p.kind,
      coalesce(public.course_target_title(p.lesson_id, p.block_id, p.subject_id), p.plan),
      o.list_price_mxn::numeric, o.credits_applied_mxn::numeric, o.charged_mxn::numeric, o.method, o.status,
      o.created_at, o.paid_at,
      (select count(*) from public.order_incidents i where i.order_id = o.id),
      count(*) over ()
    from public.orders o
    join public.products p on p.id = o.product_id
    left join auth.users u on u.id = o.user_id
    left join public.profiles pr on pr.id = o.user_id
    where p_status is null or o.status = p_status
    order by o.created_at desc, o.id
    limit v_limit offset v_offset;
end;
$$;

-- Incidentes de dinero que una persona debe revisar (pagos tras cierre, cobros repetidos y demás)
create or replace function public.admin_list_order_incidents(
  p_limit integer default 50, p_offset integer default 0
) returns table (
  id bigint, order_id uuid, kind text, detail jsonb, created_at timestamptz, order_status text,
  alias text, total bigint
)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
declare
  v_limit integer := least(greatest(coalesce(p_limit, 50), 1), 100);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
begin
  perform public.course_admin_gate();
  return query
    select i.id, i.order_id, i.kind, i.detail, i.created_at, o.status, pr.alias, count(*) over ()
    from public.order_incidents i
    left join public.orders o on o.id = i.order_id
    left join public.profiles pr on pr.id = o.user_id
    order by i.created_at desc, i.id desc
    limit v_limit offset v_offset;
end;
$$;

-- ===================================================================== Productos y precios
-- Cada producto con su precio vigente por tipo de cobro. Un producto sin precio sale con el precio vacío
create or replace function public.admin_list_products()
returns table (
  product_id uuid, kind text, plan text, target_id uuid, title text, context_title text, access_months integer,
  visible boolean, price_id uuid, amount_mxn numeric, billing text, valid_from timestamptz,
  stripe_price_id text, created_at timestamptz
)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
begin
  perform public.course_admin_gate();
  return query
    select p.id, p.kind, p.plan, coalesce(p.lesson_id, p.block_id, p.subject_id),
      coalesce(public.course_target_title(p.lesson_id, p.block_id, p.subject_id), p.plan),
      -- La materia, o el bloque y la materia, de lo que se vende
      case p.kind
        when 'lesson' then (select s.title from public.lessons l join public.blocks b on b.id = l.block_id
          join public.subjects s on s.id = b.subject_id where l.id = p.lesson_id)
        when 'block' then (select s.title from public.blocks b join public.subjects s on s.id = b.subject_id
          where b.id = p.block_id)
        else null
      end,
      p.access_months, p.visible, c.id, c.amount_mxn::numeric, c.billing, c.valid_from, c.stripe_price_id,
      p.created_at
    from public.products p
    left join public.current_product_prices c on c.product_id = p.id
    order by p.created_at desc, p.id, c.billing
    limit 500;
end;
$$;

-- La historia de precios de un producto, del más reciente al más antiguo. Incluye los que empiezan a futuro
create or replace function public.admin_price_history(p_product uuid)
returns table (
  id uuid, amount_mxn numeric, billing text, stripe_price_id text, valid_from timestamptz,
  created_by uuid, is_current boolean
)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
begin
  perform public.course_admin_gate();
  return query
    select pp.id, pp.amount_mxn::numeric, pp.billing, pp.stripe_price_id, pp.valid_from, pp.created_by,
      exists (select 1 from public.current_product_prices c where c.id = pp.id)
    from public.product_prices pp
    where pp.product_id = p_product
    order by pp.valid_from desc, pp.id
    limit 100;
end;
$$;

-- Crea el producto de una clase, un bloque o una materia. Nace escondido y sin precio. Los planes (Plus, Pro y
-- Premium) los crea su propio bloque
create or replace function public.admin_create_product(
  p_kind text, p_target uuid, p_access_months integer
) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_id uuid;
begin
  perform public.course_admin_gate();
  if p_kind is null or p_kind not in ('lesson', 'block', 'subject') then
    raise exception 'Solo se crean productos de clase, bloque o materia' using errcode = '22023';
  end if;
  if p_access_months is null or p_access_months < 1 or p_access_months > 36 then
    raise exception 'Los meses de acceso van de 1 a 36' using errcode = '22023';
  end if;
  if (p_kind = 'lesson' and not exists (select 1 from public.lessons where id = p_target))
     or (p_kind = 'block' and not exists (select 1 from public.blocks where id = p_target))
     or (p_kind = 'subject' and not exists (select 1 from public.subjects where id = p_target)) then
    raise exception 'Eso no existe en el catálogo' using errcode = '22023';
  end if;
  begin
    insert into public.products (kind, lesson_id, block_id, subject_id, access_months, visible)
    values (
      p_kind,
      case when p_kind = 'lesson' then p_target end,
      case when p_kind = 'block' then p_target end,
      case when p_kind = 'subject' then p_target end,
      p_access_months, false
    ) returning id into v_id;
  exception when unique_violation then
    raise exception 'Eso ya tiene su producto' using errcode = '22023';
  end;
  return v_id;
end;
$$;

-- Cambia los meses de acceso y si se ve en la tienda. Lo que vende el producto no cambia. Los meses solo
-- valen para lo que se vende en un pago, y no mueven lo ya vendido porque cada orden guarda los suyos. Para
-- mostrarlo hace falta un precio vigente de un solo pago
create or replace function public.admin_update_product(
  p_product uuid, p_access_months integer, p_visible boolean
) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_product public.products%rowtype;
begin
  perform public.course_admin_gate();
  select * into v_product from public.products where id = p_product for update;
  if not found then
    raise exception 'El producto no existe' using errcode = '22023';
  end if;
  if p_visible is null then
    raise exception 'Falta decir si se ve en la tienda' using errcode = '22023';
  end if;
  if v_product.kind = 'plan' then
    if p_access_months is not null then
      raise exception 'Un plan no lleva meses de acceso' using errcode = '22023';
    end if;
  elsif p_access_months is null or p_access_months < 1 or p_access_months > 36 then
    raise exception 'Los meses de acceso van de 1 a 36' using errcode = '22023';
  end if;
  if p_visible and v_product.kind <> 'plan' and not exists (
    select 1 from public.current_product_prices c where c.product_id = p_product and c.billing = 'one_time'
  ) then
    raise exception 'Agrega primero un precio vigente' using errcode = '22023';
  end if;
  update public.products set access_months = p_access_months, visible = p_visible where id = p_product;
end;
$$;

-- Agrega un renglón de precio con vigencia desde ahora. Nunca edita ni borra uno. El monto es en pesos con IVA.
-- Una clase, un bloque o una materia solo se venden en un pago. Los precios recurrentes de los planes (mensual y
-- anual) todavía no se ponen desde aquí, porque falta cruzarlos con Stripe. Los parámetros de cobro y de Price
-- se conservan en la firma para cuando llegue ese bloque
create or replace function public.admin_set_product_price(
  p_product uuid, p_amount_mxn numeric, p_billing text default 'one_time', p_stripe_price_id text default null
) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_kind text;
  v_id uuid;
begin
  perform public.course_admin_gate();
  select kind into v_kind from public.products where id = p_product for update;
  if v_kind is null then
    raise exception 'El producto no existe' using errcode = '22023';
  end if;
  if p_amount_mxn is null or p_amount_mxn <= 0 or p_amount_mxn <> round(p_amount_mxn, 2)
     or p_amount_mxn >= 100000000 then
    raise exception 'El precio debe ser mayor a cero y con a lo más dos decimales' using errcode = '22023';
  end if;
  if p_billing is distinct from 'one_time' then
    raise exception 'Los precios de los planes se configuran después. Aquí solo hay pagos únicos' using errcode = '22023';
  end if;
  if v_kind not in ('lesson', 'block', 'subject') then
    raise exception 'Los precios de los planes se configuran después. Aquí solo hay pagos únicos' using errcode = '22023';
  end if;
  if exists (
    select 1 from public.product_prices pp
    where pp.product_id = p_product and pp.billing = p_billing and pp.valid_from >= now()
  ) then
    raise exception 'Ya hay un precio que empieza ahora o más adelante. Espera un momento' using errcode = '22023';
  end if;
  insert into public.product_prices (product_id, amount_mxn, billing, stripe_price_id, valid_from, created_by)
    values (p_product, p_amount_mxn, p_billing, null, now(), auth.uid())
    returning id into v_id;
  return v_id;
end;
$$;

-- ===================================================================== Instructores
create or replace function public.admin_list_instructors()
returns table (user_id uuid, alias text, email text, subject_count bigint)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
begin
  perform public.course_admin_gate();
  return query
    select r.user_id, p.alias, u.email::text,
      (select count(*) from public.subjects s where s.instructor_id = r.user_id)
    from public.user_roles r
    left join public.profiles p on p.id = r.user_id
    left join auth.users u on u.id = r.user_id
    where r.role::text = 'instructor'
    order by p.alias, r.user_id
    limit 200;
end;
$$;

create or replace function public.admin_list_subjects()
returns table (id uuid, title text, status text, instructor_id uuid, instructor_alias text)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
begin
  perform public.course_admin_gate();
  return query
    select s.id, s.title, s.status, s.instructor_id, p.alias
    from public.subjects s
    left join public.profiles p on p.id = s.instructor_id
    order by s.position, s.title, s.id
    limit 500;
end;
$$;

-- Da o quita el rol instructor. Pasa por set_user_role, que revisa quién llama y escribe role_audit. Solo un
-- alumno pasa a instructor, y un instructor que todavía es dueño de una materia no se quita sin reasignarla
create or replace function public.admin_set_instructor_role(p_user uuid, p_enabled boolean) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_current text;
begin
  perform public.course_admin_gate();
  if p_user is null or p_enabled is null or not exists (select 1 from auth.users where id = p_user) then
    raise exception 'La cuenta no existe' using errcode = '22023';
  end if;
  select coalesce((select r.role::text from public.user_roles r where r.user_id = p_user), 'student')
    into v_current;
  if p_enabled then
    if v_current = 'instructor' then
      return;
    end if;
    if v_current <> 'student' then
      raise exception 'Esa cuenta ya tiene otro rol' using errcode = '22023';
    end if;
    perform public.set_user_role(p_user, 'instructor'::public.app_role);
  else
    if v_current <> 'instructor' then
      return;
    end if;
    if exists (select 1 from public.subjects s where s.instructor_id = p_user) then
      raise exception 'Primero reasigna sus materias' using errcode = '22023';
    end if;
    perform public.set_user_role(p_user, 'student'::public.app_role);
  end if;
  perform public.log_course_action('instructor_role_set', p_user, p_user::text,
    jsonb_build_object('enabled', p_enabled));
end;
$$;

-- Asigna el instructor dueño de una materia, o la deja sin dueño (null) para que la maneje el admin. Solo un
-- instructor puede ser dueño. No toca el estado de la materia
create or replace function public.admin_assign_subject_instructor(p_subject uuid, p_instructor uuid)
returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_before uuid;
begin
  perform public.course_admin_gate();
  select s.instructor_id into v_before from public.subjects s where s.id = p_subject for update;
  if not found then
    raise exception 'La materia no existe' using errcode = '22023';
  end if;
  if p_instructor is not null and not exists (
    select 1 from public.user_roles r where r.user_id = p_instructor and r.role::text = 'instructor'
  ) then
    raise exception 'Esa cuenta no es instructor' using errcode = '22023';
  end if;
  update public.subjects set instructor_id = p_instructor where id = p_subject;
end;
$$;

-- ===================================================================== Avisos
-- Los avisos del admin, abiertos primero. Con el alumno al que tocan, si toca a uno
create or replace function public.admin_list_alerts(
  p_include_resolved boolean default false, p_limit integer default 50, p_offset integer default 0
) returns table (
  id bigint, kind text, user_id uuid, alias text, email text, detail jsonb, created_at timestamptz,
  resolved_at timestamptz, total bigint
)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
declare
  v_limit integer := least(greatest(coalesce(p_limit, 50), 1), 100);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
begin
  perform public.course_admin_gate();
  return query
    select a.id, a.kind, a.user_id, pr.alias, u.email::text, a.detail, a.created_at, a.resolved_at,
      count(*) over ()
    from public.admin_alerts a
    left join public.profiles pr on pr.id = a.user_id
    left join auth.users u on u.id = a.user_id
    where coalesce(p_include_resolved, false) or a.resolved_at is null
    order by (a.resolved_at is not null), a.created_at desc, a.id desc
    limit v_limit offset v_offset;
end;
$$;

-- Marca un aviso como atendido, con admin_resolve_alert de A1. Devuelve si lo cambió
create or replace function public.admin_attend_alert(p_id bigint) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_done boolean;
begin
  perform public.course_admin_gate();
  v_done := public.admin_resolve_alert(p_id);
  return v_done;
end;
$$;

-- ===================================================================== Permisos de funciones
-- Ayudas internas, nadie por la API
revoke all on function public.admin_course_actions_append_only() from public, anon, authenticated, service_role;
revoke all on function public.course_admin_gate() from public, anon, authenticated, service_role;
revoke all on function public.log_course_action(text, uuid, text, jsonb) from public, anon, authenticated, service_role;
revoke all on function public.course_target_title(uuid, uuid, uuid) from public, anon, authenticated, service_role;
revoke all on function public.course_give_access_core(uuid, text, uuid, timestamptz, text)
  from public, anon, authenticated, service_role;
revoke all on function public.course_revoke_access_core(uuid, text) from public, anon, authenticated, service_role;
revoke all on function public.products_course_log() from public, anon, authenticated, service_role;
revoke all on function public.product_prices_course_log() from public, anon, authenticated, service_role;
revoke all on function public.subjects_course_log() from public, anon, authenticated, service_role;
revoke all on function public.admin_alerts_course_log() from public, anon, authenticated, service_role;
revoke all on function public.user_roles_instructor_owner_guard() from public, anon, authenticated, service_role;
-- Del admin, con sesión. Cada una pide admin o dueño y dispositivo activo por dentro
revoke all on function public.admin_find_student(text) from public, anon, service_role;
grant execute on function public.admin_find_student(text) to authenticated;
revoke all on function public.admin_user_access(uuid) from public, anon, service_role;
grant execute on function public.admin_user_access(uuid) to authenticated;
revoke all on function public.admin_give_course_access(uuid, text, uuid, timestamptz, text) from public, anon, service_role;
grant execute on function public.admin_give_course_access(uuid, text, uuid, timestamptz, text) to authenticated;
revoke all on function public.admin_revoke_course_access(uuid, text) from public, anon, service_role;
grant execute on function public.admin_revoke_course_access(uuid, text) to authenticated;
revoke all on function public.admin_list_orders(text, integer, integer) from public, anon, service_role;
grant execute on function public.admin_list_orders(text, integer, integer) to authenticated;
revoke all on function public.admin_list_order_incidents(integer, integer) from public, anon, service_role;
grant execute on function public.admin_list_order_incidents(integer, integer) to authenticated;
revoke all on function public.admin_list_products() from public, anon, service_role;
grant execute on function public.admin_list_products() to authenticated;
revoke all on function public.admin_price_history(uuid) from public, anon, service_role;
grant execute on function public.admin_price_history(uuid) to authenticated;
revoke all on function public.admin_create_product(text, uuid, integer) from public, anon, service_role;
grant execute on function public.admin_create_product(text, uuid, integer) to authenticated;
revoke all on function public.admin_update_product(uuid, integer, boolean) from public, anon, service_role;
grant execute on function public.admin_update_product(uuid, integer, boolean) to authenticated;
revoke all on function public.admin_set_product_price(uuid, numeric, text, text) from public, anon, service_role;
grant execute on function public.admin_set_product_price(uuid, numeric, text, text) to authenticated;
revoke all on function public.admin_list_instructors() from public, anon, service_role;
grant execute on function public.admin_list_instructors() to authenticated;
revoke all on function public.admin_list_subjects() from public, anon, service_role;
grant execute on function public.admin_list_subjects() to authenticated;
revoke all on function public.admin_set_instructor_role(uuid, boolean) from public, anon, service_role;
grant execute on function public.admin_set_instructor_role(uuid, boolean) to authenticated;
revoke all on function public.admin_assign_subject_instructor(uuid, uuid) from public, anon, service_role;
grant execute on function public.admin_assign_subject_instructor(uuid, uuid) to authenticated;
revoke all on function public.admin_list_alerts(boolean, integer, integer) from public, anon, service_role;
grant execute on function public.admin_list_alerts(boolean, integer, integer) to authenticated;
revoke all on function public.admin_attend_alert(bigint) from public, anon, service_role;
grant execute on function public.admin_attend_alert(bigint) to authenticated;
-- Las dos de F1, con la misma firma y los mismos permisos que ya tenían
revoke all on function public.admin_grant_access(uuid, text, uuid, timestamptz, text)
  from public, anon, authenticated, service_role;
grant execute on function public.admin_grant_access(uuid, text, uuid, timestamptz, text) to authenticated;
revoke all on function public.admin_revoke_access(uuid) from public, anon, authenticated, service_role;
grant execute on function public.admin_revoke_access(uuid) to authenticated;
