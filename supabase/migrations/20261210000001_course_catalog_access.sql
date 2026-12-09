-- Contrato de datos de pregrado (F1 del plan de pregrado, docs/PLAN_PREGRADO.md secciones 3 y 5, D-152).
--
-- Qué agrega
--   - El rol instructor en app_role. Lo da el admin con set_user_role, como al médico. Con requireMfa
--     prendido cuenta como equipo y pide el segundo factor, igual que médico y admin (current_app_role)
--   - El catálogo en tres niveles. subjects (materia, con su instructor dueño), blocks y lessons. Sus
--     filas solo tienen datos de vitrina. Sin sesión se lee lo publicado. El instructor ve y escribe lo
--     de sus materias y nada más. El admin todo
--   - lesson_assets, el video (id de Bunny o, de respaldo, de YouTube) o el PDF (ruta en Storage privado)
--     de cada clase. Sin lectura para alumnos ni para anon. Solo el instructor dueño y el admin. Lo que el
--     alumno ve sale de funciones del servidor que revisan has_access (C1)
--   - products y product_prices. Qué se vende y a qué precio. Un precio nunca se cambia ni se borra,
--     cambiarlo es agregar un renglón con su fecha de inicio. current_product_prices da el vigente
--   - orders. Cada intento de compra con precio de lista, créditos aplicados y monto cobrado. Solo la
--     escriben funciones del servidor (B1). El alumno ve las suyas con my_orders()
--   - access_grants. El acceso de un alumno a una clase, un bloque, una materia, las herramientas o todos
--     los cursos, siempre con fin. Solo lo escriben funciones del servidor (grant_access) y del admin
--     (admin_grant_access). Quitar es marcar con revoke_access, nunca borrar
--   - has_access(usuario, clase), la única regla de acceso al contenido. has_tools(usuario) para las
--     herramientas. my_access() da Mis cursos con su vencimiento
--
-- Regla de oro. El navegador nunca recibe el id de un video, la ruta de un PDF ni una respuesta correcta
-- sin acceso vigente. lesson_assets no tiene permisos para anon y su única política es la del instructor
-- dueño y el admin
--
-- Barrera del dispositivo único. Ninguna política nueva usa auth.uid() directo. Las del instructor van por
-- funciones (instructs_subject y las can_manage_*), como is_admin, y el alumno no lee orders ni
-- access_grants por la tabla, sino con my_access() y my_orders(), que piden el dispositivo activo. Así
-- la cuenta de políticas con la barrera no cambia (device_barrier_test.sql)
--
-- Dónde se enganchan los bloques que siguen sin reescribir esto
--   B1  escribe orders con sus funciones y liga cada cobro con payments.order_id. Al pagarse llama a
--       grant_for_order(orden), que deriva alcance, destino, inicio y fin de la orden y su producto y se
--       puede repetir sin duplicar. mark_order_paid es la única vía de pending a paid y no revive una orden
--       cerrada, reembolsada ni en disputa. close_pending_order cierra la ficha vencida para poder cobrar otra
--   B2  revoke_for_order con reason refund o chargeback (bloquea la orden, así no se cruza con
--       grant_for_order), y status refunded o disputed en orders
--   B3  products de kind plan (plus, pro, premium) con precio month o year y Price de Stripe, y
--       grant_access con source subscription y subscription_ref
--   C1  lesson_playback y lesson_pdf leen lesson_assets como definer después de has_access
--   C3  quizzes y quiz_questions apuntan a lessons, blocks o subjects y usan can_manage_* y has_access
--   D1  las políticas del instructor ya están. D2 usa admin_grant_access y admin_revoke_access
--   E2  commission_ledger y E3 credit_ledger apuntan a orders.id. credits_applied_mxn ya está en orders
--   G3  reviews por producto y alumno, con has_access
--   M1  legacy_key en materias, bloques, clases y recursos para cargar sin duplicar
--   M2  grant_access con source migration
--
-- Endurecimiento (revisión de Opus, antes de B1). La compra no la da grant_access sino grant_for_order, con
-- un acceso por orden (índice único). La orden guarda access_months al crearse. Un instructor no regresa a
-- borrador ni borra lo publicado, ni toca is_free_sample ni legacy_key. Las funciones del banco que
-- confundían al instructor con el equipo se redefinen en 20261210000002_instructor_is_not_team.sql
--
-- Es idempotente. Tablas e índices con if not exists, políticas y disparadores solo si faltan, sin drop.
-- Se corre después de 20261031000001_cognitive_level.sql. No edita las migraciones anteriores

-- ===================================================================== Rol instructor
-- Las funciones de abajo comparan el rol como texto, así nada usa el valor nuevo en la misma transacción
-- en la que se agrega
alter type public.app_role add value if not exists 'instructor';

-- ===================================================================== Catálogo
create table if not exists public.subjects (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 80),
  title text not null check (char_length(btrim(title)) between 1 and 120),
  description text not null default '' check (char_length(description) <= 4000),
  -- Instructor dueño. Sin instructor, la materia la maneja el admin
  instructor_id uuid references auth.users (id) on delete set null,
  status text not null default 'draft' check (status in ('draft', 'published', 'hidden')),
  position integer not null default 0 check (position >= 0),
  -- Llave de la carga de contenido (M1), para volver a cargar sin duplicar
  legacy_key text unique check (char_length(legacy_key) between 1 and 120),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists subjects_instructor on public.subjects (instructor_id);

create table if not exists public.blocks (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid not null references public.subjects (id) on delete cascade,
  slug text not null check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 80),
  title text not null check (char_length(btrim(title)) between 1 and 120),
  description text not null default '' check (char_length(description) <= 4000),
  status text not null default 'draft' check (status in ('draft', 'published', 'hidden')),
  position integer not null default 0 check (position >= 0),
  legacy_key text unique check (char_length(legacy_key) between 1 and 120),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (subject_id, slug)
);
create index if not exists blocks_subject on public.blocks (subject_id, position);

create table if not exists public.lessons (
  id uuid primary key default gen_random_uuid(),
  block_id uuid not null references public.blocks (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 160),
  description text not null default '' check (char_length(description) <= 4000),
  duration_seconds integer check (duration_seconds >= 0),
  position integer not null default 0 check (position >= 0),
  -- Clase de muestra. La reproduce cualquiera con sesión si toda su cadena está publicada
  is_free_sample boolean not null default false,
  status text not null default 'draft' check (status in ('draft', 'published', 'hidden')),
  legacy_key text unique check (char_length(legacy_key) between 1 and 120),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists lessons_block on public.lessons (block_id, position);

-- Lo protegido de cada clase. Nadie la lee desde la app salvo el instructor dueño y el admin
create table if not exists public.lesson_assets (
  id uuid primary key default gen_random_uuid(),
  lesson_id uuid not null references public.lessons (id) on delete cascade,
  kind text not null check (kind in ('video', 'pdf', 'image')),
  -- Parte de la clase, 1 y 2 en una clase en dos partes
  part integer not null default 1 check (part between 1 and 20),
  title text not null default '' check (char_length(title) <= 200),
  duration_seconds integer check (duration_seconds >= 0),
  -- Id del video en Bunny Stream, un GUID
  bunny_video_id text
    check (bunny_video_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
  -- Respaldo mientras el original no esté en Bunny (4.1 del plan). Menos protección, y se dice así
  youtube_id text check (youtube_id ~ '^[A-Za-z0-9_-]{11}$'),
  -- Ruta dentro del bucket privado, sin .. ni diagonal al inicio
  storage_path text
    check (storage_path ~ '^[A-Za-z0-9_][A-Za-z0-9/_.-]*$' and char_length(storage_path) <= 300 and storage_path !~ '\.\.'),
  legacy_key text unique check (char_length(legacy_key) between 1 and 120),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (lesson_id, kind, part),
  constraint lesson_assets_kind_source check (
    (kind = 'video' and storage_path is null and (bunny_video_id is not null or youtube_id is not null))
    or (kind in ('pdf', 'image') and bunny_video_id is null and youtube_id is null and storage_path is not null)
  )
);
create index if not exists lesson_assets_lesson on public.lesson_assets (lesson_id);

-- ===================================================================== Productos y precios
-- Qué se vende. Una clase, un bloque o una materia con meses de acceso, o un plan (Plus, Pro, Premium)
create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('lesson', 'block', 'subject', 'plan')),
  lesson_id uuid references public.lessons (id),
  block_id uuid references public.blocks (id),
  subject_id uuid references public.subjects (id),
  plan text check (plan in ('plus', 'pro', 'premium')),
  -- Meses de acceso de una compra de un solo pago. En un plan por suscripción el acceso sigue al periodo
  access_months integer check (access_months between 1 and 36),
  visible boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint products_target check (
    (kind = 'lesson' and lesson_id is not null and block_id is null and subject_id is null
      and plan is null and access_months is not null)
    or (kind = 'block' and block_id is not null and lesson_id is null and subject_id is null
      and plan is null and access_months is not null)
    or (kind = 'subject' and subject_id is not null and lesson_id is null and block_id is null
      and plan is null and access_months is not null)
    or (kind = 'plan' and plan is not null and lesson_id is null and block_id is null and subject_id is null)
  )
);
create unique index if not exists products_one_per_lesson on public.products (lesson_id) where lesson_id is not null;
create unique index if not exists products_one_per_block on public.products (block_id) where block_id is not null;
create unique index if not exists products_one_per_subject on public.products (subject_id) where subject_id is not null;
create unique index if not exists products_one_per_plan on public.products (plan) where plan is not null;

-- Precios. Solo se agregan. El vigente de cada producto y cobro es el de valid_from más reciente que ya
-- empezó. El monto es en pesos mexicanos con IVA incluido. Ninguna cifra vive en el código
create table if not exists public.product_prices (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id),
  amount_mxn numeric(10, 2) not null check (amount_mxn > 0),
  billing text not null check (billing in ('one_time', 'month', 'year')),
  stripe_price_id text check (stripe_price_id ~ '^price_[A-Za-z0-9]{1,250}$'),
  valid_from timestamptz not null default now(),
  -- Quién lo agregó. Sin llave a auth.users para que la historia sobreviva al borrado de la cuenta
  created_by uuid,
  created_at timestamptz not null default now(),
  unique (id, product_id),
  unique (product_id, billing, valid_from),
  constraint product_prices_recurring_has_stripe check (billing = 'one_time' or stripe_price_id is not null)
);
create index if not exists product_prices_current on public.product_prices (product_id, billing, valid_from desc);

-- ===================================================================== Órdenes
create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  product_id uuid not null references public.products (id),
  price_id uuid not null,
  list_price_mxn numeric(10, 2) not null check (list_price_mxn > 0),
  credits_applied_mxn numeric(10, 2) not null default 0 check (credits_applied_mxn >= 0),
  charged_mxn numeric(10, 2) not null check (charged_mxn > 0),
  method text check (method in ('card', 'oxxo', 'spei')),
  status text not null default 'pending'
    check (status in ('pending', 'paid', 'expired', 'failed', 'canceled', 'refunded', 'disputed')),
  provider text not null default 'stripe' check (provider in ('stripe')),
  checkout_session_id text unique check (char_length(checkout_session_id) between 1 and 255),
  payment_intent_id text check (char_length(payment_intent_id) between 1 and 255),
  -- Meses de acceso que da esta compra. Lo copia el disparador del producto al crear la orden y ya no
  -- cambia, así un cambio posterior del producto no mueve lo ya vendido. null en un plan por suscripción
  access_months integer check (access_months between 1 and 36),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  paid_at timestamptz,
  -- Vencimiento de la ficha OXXO o de la sesión de pago
  expires_at timestamptz,
  -- El precio es de este mismo producto
  constraint orders_price_of_product foreign key (price_id, product_id)
    references public.product_prices (id, product_id),
  -- Los créditos cubren a lo más la mitad (4.3 del plan) y lo cobrado es el resto
  constraint orders_amounts check (
    charged_mxn = list_price_mxn - credits_applied_mxn and credits_applied_mxn * 2 <= list_price_mxn
  ),
  constraint orders_paid_has_date check (status <> 'paid' or paid_at is not null)
);
create index if not exists orders_user on public.orders (user_id, created_at desc);
-- Un cobro de la pasarela es de una sola orden
create unique index if not exists orders_intent_unique on public.orders (provider, payment_intent_id)
  where payment_intent_id is not null;
-- Una sola orden pendiente por alumno y producto. Para comprar otra vez hay que cerrar la pendiente
-- (close_pending_order) y así una ficha de OXXO vencida se reemplaza sin dejar dos abiertas
create unique index if not exists orders_one_pending on public.orders (user_id, product_id)
  where status = 'pending';

-- Cada cobro confirmado queda ligado a su orden (B1 lo llena)
alter table public.payments add column if not exists order_id uuid references public.orders (id);
create index if not exists payments_order on public.payments (order_id) where order_id is not null;

-- ===================================================================== Accesos
-- Todo acceso tiene fin, de a lo más unos cinco años. Quitar es marcar revoked_at, nunca borrar
create table if not exists public.access_grants (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  scope text not null check (scope in ('lesson', 'block', 'subject', 'tools', 'all_courses')),
  lesson_id uuid references public.lessons (id),
  block_id uuid references public.blocks (id),
  subject_id uuid references public.subjects (id),
  starts_at timestamptz not null default now(),
  ends_at timestamptz not null,
  source text not null check (source in ('purchase', 'subscription', 'manual', 'migration')),
  order_id uuid references public.orders (id),
  subscription_ref text check (char_length(subscription_ref) between 1 and 255),
  -- Quién lo dio o lo quitó. Sin llave a auth.users para que la bitácora sobreviva al borrado del admin
  granted_by uuid,
  note text check (char_length(note) <= 500),
  created_at timestamptz not null default now(),
  revoked_at timestamptz,
  revoked_by uuid,
  revoke_reason text check (revoke_reason in ('refund', 'chargeback', 'admin', 'subscription_ended', 'other')),
  constraint access_grants_target check (
    (scope = 'lesson' and lesson_id is not null and block_id is null and subject_id is null)
    or (scope = 'block' and block_id is not null and lesson_id is null and subject_id is null)
    or (scope = 'subject' and subject_id is not null and lesson_id is null and block_id is null)
    or (scope in ('tools', 'all_courses') and lesson_id is null and block_id is null and subject_id is null)
  ),
  constraint access_grants_window check (ends_at > starts_at and ends_at - starts_at <= interval '1830 days'),
  constraint access_grants_revoked check ((revoked_at is null) = (revoke_reason is null)),
  constraint access_grants_purchase_has_order check (source <> 'purchase' or order_id is not null),
  constraint access_grants_subscription_has_ref check (source <> 'subscription' or subscription_ref is not null),
  constraint access_grants_manual_has_author check (source <> 'manual' or granted_by is not null)
);
create index if not exists access_grants_user on public.access_grants (user_id, ends_at) where revoked_at is null;
create index if not exists access_grants_lesson on public.access_grants (lesson_id) where lesson_id is not null;
create index if not exists access_grants_block on public.access_grants (block_id) where block_id is not null;
create index if not exists access_grants_subject on public.access_grants (subject_id) where subject_id is not null;
create index if not exists access_grants_order on public.access_grants (order_id) where order_id is not null;
-- Una compra da un solo acceso. grant_for_order lo usa para repetirse sin duplicar
create unique index if not exists access_grants_one_per_purchase on public.access_grants (order_id)
  where source = 'purchase';

-- ===================================================================== Ayudas de rol
-- Instructor con el rol vigente (con su segundo factor si se pide) y dueño de la materia
create or replace function public.instructs_subject(p_subject uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select public.current_app_role()::text = 'instructor'
    and exists (select 1 from public.subjects s where s.id = p_subject and s.instructor_id = auth.uid())
$$;

-- Que quien llama sea instructor y la cuenta dada sea la suya. Para que un instructor solo se ponga a sí
-- mismo como dueño de una materia
create or replace function public.is_instructor_self(p_user uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select p_user is not null and p_user = auth.uid() and public.current_app_role()::text = 'instructor'
$$;

create or replace function public.can_manage_subject(p_subject uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select public.is_admin() or public.instructs_subject(p_subject)
$$;

create or replace function public.can_manage_block(p_block uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select public.is_admin()
    or exists (select 1 from public.blocks b where b.id = p_block and public.instructs_subject(b.subject_id))
$$;

create or replace function public.can_manage_lesson(p_lesson uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select public.is_admin()
    or exists (
      select 1 from public.lessons l join public.blocks b on b.id = l.block_id
      where l.id = p_lesson and public.instructs_subject(b.subject_id)
    )
$$;

-- Materia de un acceso, para que el instructor vea los de la suya. null en herramientas y todos los cursos
create or replace function public.access_grant_subject(p_scope text, p_lesson uuid, p_block uuid, p_subject uuid)
returns uuid
language sql stable security definer set search_path = public, pg_temp as $$
  select case p_scope
    when 'subject' then p_subject
    when 'block' then (select b.subject_id from public.blocks b where b.id = p_block)
    when 'lesson' then (
      select b.subject_id from public.lessons l join public.blocks b on b.id = l.block_id where l.id = p_lesson)
    else null
  end
$$;

-- Lo que usa la política de access_grants. Lleva por dentro el cálculo de la materia, así la sesión no
-- puede preguntar por la materia de cualquier clase o bloque
create or replace function public.can_manage_grant(p_scope text, p_lesson uuid, p_block uuid, p_subject uuid)
returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select public.can_manage_subject(public.access_grant_subject(p_scope, p_lesson, p_block, p_subject))
$$;

-- ===================================================================== La regla de acceso
-- true si la persona puede ver lo protegido de la clase. Por un acceso vigente (empezó, no venció y no se
-- quitó) a la clase, su bloque, su materia o todos los cursos, o porque es la clase de muestra con toda
-- su cadena publicada. Nada en borrador pasa. Una materia, bloque o clase escondida sigue abierta a quien
-- ya tiene acceso, solo sale de la vitrina. El rol no cuenta aquí. Instructor y admin ven lo suyo por
-- can_manage_lesson. Es la única regla, y la usan las funciones de lectura con candado (C1, C2, C3)
create or replace function public.has_access(p_user uuid, p_lesson uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select p_user is not null and exists (
    select 1
    from public.lessons l
    join public.blocks b on b.id = l.block_id
    join public.subjects s on s.id = b.subject_id
    where l.id = p_lesson
      and l.status <> 'draft' and b.status <> 'draft' and s.status <> 'draft'
      and (
        (l.is_free_sample and l.status = 'published' and b.status = 'published' and s.status = 'published')
        or exists (
          select 1 from public.access_grants g
          where g.user_id = p_user
            and g.revoked_at is null
            and g.starts_at <= now() and g.ends_at > now()
            and (
              g.scope = 'all_courses'
              or (g.scope = 'subject' and g.subject_id = s.id)
              or (g.scope = 'block' and g.block_id = b.id)
              or (g.scope = 'lesson' and g.lesson_id = l.id)
            )
        )
      )
  )
$$;

-- true si la persona tiene las herramientas (apuntes y repaso) vigentes
create or replace function public.has_tools(p_user uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select p_user is not null and exists (
    select 1 from public.access_grants g
    where g.user_id = p_user and g.scope = 'tools'
      and g.revoked_at is null and g.starts_at <= now() and g.ends_at > now()
  )
$$;

-- ===================================================================== Lecturas del alumno
-- Mis cursos. Un renglón por cosa con acceso vigente, con el fin más lejano si hay varios accesos a lo
-- mismo. Las herramientas y todos los cursos salen como su propio renglón sin título. Lo que volvió a
-- borrador no sale, igual que en has_access. Con sesión y desde el dispositivo activo
create or replace function public.my_access()
returns table (
  scope text, subject_id uuid, block_id uuid, lesson_id uuid, title text, subject_title text,
  starts_at timestamptz, ends_at timestamptz, source text
)
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then
    raise exception 'Hace falta iniciar sesión' using errcode = '28000';
  end if;
  if not public.is_active_device() then
    raise exception 'Este dispositivo no es el activo de la cuenta' using errcode = '42501';
  end if;
  return query
    with active as (
      select g.scope as a_scope, g.lesson_id as a_lesson, g.block_id as a_block, g.subject_id as a_subject,
        min(g.starts_at) as a_starts, max(g.ends_at) as a_ends,
        (array_agg(g.source order by g.ends_at desc))[1] as a_source
      from public.access_grants g
      where g.user_id = v_user and g.revoked_at is null and g.starts_at <= now() and g.ends_at > now()
      group by g.scope, g.lesson_id, g.block_id, g.subject_id
    )
    select a.a_scope, coalesce(a.a_subject, bk.subject_id), coalesce(a.a_block, ls.block_id), a.a_lesson,
      coalesce(ls.title, bk.title, sj.title), sj.title, a.a_starts, a.a_ends, a.a_source
    from active a
    left join public.lessons ls on ls.id = a.a_lesson
    left join public.blocks bk on bk.id = coalesce(a.a_block, ls.block_id)
    left join public.subjects sj on sj.id = coalesce(a.a_subject, bk.subject_id)
    where a.a_scope in ('tools', 'all_courses')
      or (
        sj.status <> 'draft'
        and (bk.id is null or bk.status <> 'draft')
        and (ls.id is null or ls.status <> 'draft')
      )
    order by 8 desc, 1, 5;
end;
$$;

-- Mis compras, sin los ids de la pasarela. Con sesión y desde el dispositivo activo
create or replace function public.my_orders()
returns table (
  id uuid, product_id uuid, kind text, title text, list_price_mxn numeric, credits_applied_mxn numeric,
  charged_mxn numeric, method text, status text, created_at timestamptz, paid_at timestamptz,
  expires_at timestamptz
)
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then
    raise exception 'Hace falta iniciar sesión' using errcode = '28000';
  end if;
  if not public.is_active_device() then
    raise exception 'Este dispositivo no es el activo de la cuenta' using errcode = '42501';
  end if;
  return query
    -- Los montos van como numeric sin escala fija, el tipo que declara la función
    select o.id, o.product_id, p.kind, coalesce(ls.title, bk.title, sj.title, p.plan), o.list_price_mxn::numeric,
      o.credits_applied_mxn::numeric, o.charged_mxn::numeric, o.method, o.status, o.created_at, o.paid_at,
      o.expires_at
    from public.orders o
    join public.products p on p.id = o.product_id
    left join public.lessons ls on ls.id = p.lesson_id
    left join public.blocks bk on bk.id = p.block_id
    left join public.subjects sj on sj.id = p.subject_id
    where o.user_id = v_user
    order by o.created_at desc
    limit 200;
end;
$$;

-- Precio vigente de cada producto y tipo de cobro. Con los permisos de quien consulta, así anon solo ve
-- los de productos visibles
create or replace view public.current_product_prices with (security_invoker = true) as
  select distinct on (pp.product_id, pp.billing)
    pp.id, pp.product_id, pp.amount_mxn, pp.billing, pp.stripe_price_id, pp.valid_from
  from public.product_prices pp
  where pp.valid_from <= now()
  order by pp.product_id, pp.billing, pp.valid_from desc;

-- ===================================================================== Escrituras de accesos
-- Puerta para crear un acceso que no es una compra. La usan el servidor (B3, M2) y admin_grant_access. Una
-- compra se da solo con grant_for_order. Las reglas de forma las hacen cumplir las restricciones de la tabla
create or replace function public.grant_access(
  p_user uuid, p_scope text, p_target uuid, p_starts_at timestamptz, p_ends_at timestamptz, p_source text,
  p_order uuid default null, p_subscription_ref text default null, p_granted_by uuid default null,
  p_note text default null
) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_id uuid;
begin
  if p_source = 'purchase' or p_order is not null then
    raise exception 'Una compra da su acceso con grant_for_order' using errcode = '22023';
  end if;
  if p_user is null or not exists (select 1 from auth.users where id = p_user) then
    raise exception 'La cuenta no existe' using errcode = '22023';
  end if;
  if p_scope in ('tools', 'all_courses') and p_target is not null then
    raise exception 'Ese acceso no lleva clase, bloque ni materia' using errcode = '22023';
  end if;
  insert into public.access_grants (
    user_id, scope, lesson_id, block_id, subject_id, starts_at, ends_at, source,
    subscription_ref, granted_by, note
  ) values (
    p_user, p_scope,
    case when p_scope = 'lesson' then p_target end,
    case when p_scope = 'block' then p_target end,
    case when p_scope = 'subject' then p_target end,
    coalesce(p_starts_at, now()), p_ends_at, p_source, p_subscription_ref, p_granted_by, p_note
  ) returning id into v_id;
  return v_id;
end;
$$;

-- El acceso de una compra. Todo sale de la orden y su producto, nada lo pasa quien llama. Alcance y destino
-- son los del producto, empieza al pagarse (paid_at) y termina access_months meses después. Bloquea la
-- orden (for no key update, que no choca con el for key share de un insert en payments), así no se cruza con
-- un reembolso (revoke_for_order), y se puede repetir.
-- Devuelve una fila (grant_id, state)
--   granted   el acceso nació en esta llamada
--   existing  la orden ya lo había dado y sigue vivo
--   revoked   la orden ya lo había dado y ya se quitó (reembolso, contracargo u otro). No lo revive. B1 debe
--             tratarlo como una orden que no da acceso
-- Sin acceso previo exige la orden pagada, si no lanza 22023. Una orden reembolsada, en disputa o cerrada sin
-- acceso previo tampoco da acceso. Un plan no da acceso por una orden (22023). Solo la llave de servicio
create or replace function public.grant_for_order(p_order uuid)
returns table (grant_id uuid, state text)
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_order public.orders%rowtype;
  v_product public.products%rowtype;
  v_id uuid;
  v_revoked timestamptz;
begin
  select * into v_order from public.orders where id = p_order for no key update;
  if not found then
    raise exception 'La orden no existe' using errcode = '22023';
  end if;
  select g.id, g.revoked_at into v_id, v_revoked
    from public.access_grants g where g.order_id = p_order and g.source = 'purchase';
  if found then
    grant_id := v_id;
    state := case when v_revoked is null then 'existing' else 'revoked' end;
    return next;
    return;
  end if;
  if v_order.status <> 'paid' then
    raise exception 'La orden no está pagada' using errcode = '22023';
  end if;
  select * into v_product from public.products where id = v_order.product_id;
  if v_product.kind = 'plan' or v_order.access_months is null then
    raise exception 'Un plan da su acceso por suscripción, no por una orden' using errcode = '22023';
  end if;
  insert into public.access_grants (
    user_id, scope, lesson_id, block_id, subject_id, starts_at, ends_at, source, order_id
  ) values (
    v_order.user_id, v_product.kind, v_product.lesson_id, v_product.block_id, v_product.subject_id,
    v_order.paid_at, v_order.paid_at + make_interval(months => v_order.access_months), 'purchase', v_order.id
  )
  on conflict (order_id) where source = 'purchase' do nothing
  returning id into v_id;
  grant_id := v_id;
  state := 'granted';
  if v_id is null then
    select g.id, case when g.revoked_at is null then 'existing' else 'revoked' end into grant_id, state
      from public.access_grants g where g.order_id = p_order and g.source = 'purchase';
  end if;
  return next;
end;
$$;

-- La orden pasa a pagada. Es la única vía de pending a paid (el disparador de la orden no deja otra). Bloquea
-- la orden, así no se cruza con revoke_for_order ni con otro aviso del mismo pago, y se puede repetir.
-- Devuelve un texto
--   paid          la orden estaba pendiente y quedó pagada con p_paid_at (ahora si es null) y, si llega,
--                 el cobro p_payment_intent. Después se da el acceso con grant_for_order
--   already_paid  ya estaba pagada. No cambia nada, pero quien llama debe volver a llamar a grant_for_order,
--                 porque un intento anterior pudo morir entre marcar la orden y dar el acceso
--   closed        la ficha ya se había cerrado como vencida, fallida o cancelada. NO se revive. Si entró
--                 dinero, B1 lo reembolsa o lo manda a revisión manual
--   refunded      el reembolso llegó antes que este aviso. La orden no se paga ni da acceso
--   disputed      el contracargo llegó antes. Igual que el anterior
-- Lanza 22023 si la orden no existe. Solo la llave de servicio
create or replace function public.mark_order_paid(
  p_order uuid, p_paid_at timestamptz default null, p_payment_intent text default null
) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_order public.orders%rowtype;
begin
  select * into v_order from public.orders where id = p_order for no key update;
  if not found then
    raise exception 'La orden no existe' using errcode = '22023';
  end if;
  if v_order.status = 'paid' then
    return 'already_paid';
  elsif v_order.status in ('expired', 'failed', 'canceled') then
    return 'closed';
  elsif v_order.status in ('refunded', 'disputed') then
    return v_order.status;
  end if;
  update public.orders
    set status = 'paid',
        paid_at = coalesce(p_paid_at, now()),
        payment_intent_id = coalesce(p_payment_intent, payment_intent_id)
    where id = p_order;
  return 'paid';
end;
$$;

-- Quita un acceso. Solo marca, una vez. Devuelve false si ya estaba quitado o no existe. Si es de una compra
-- bloquea antes la orden, como grant_for_order
create or replace function public.revoke_access(p_grant uuid, p_reason text, p_by uuid default null)
returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_rows integer;
  v_order uuid;
begin
  select g.order_id into v_order from public.access_grants g where g.id = p_grant;
  if v_order is not null then
    perform 1 from public.orders o where o.id = v_order for no key update;
  end if;
  update public.access_grants
    set revoked_at = now(), revoked_by = p_by, revoke_reason = p_reason
    where id = p_grant and revoked_at is null;
  get diagnostics v_rows = row_count;
  return v_rows > 0;
end;
$$;

-- Quita los accesos de una orden (reembolso o contracargo). Bloquea la orden para no cruzarse con
-- grant_for_order ni con mark_order_paid. Con el motivo refund la orden queda refunded y con chargeback queda
-- disputed, sea cual sea el estado en que estaba (incluso pendiente o vencida, para que un reembolso que llega
-- antes del aviso de pago deje la orden sin poder pagarse). Con otro motivo el estado de la orden no cambia.
-- Devuelve cuántos accesos quitó, 0 si ya estaban quitados o no había. Solo la llave de servicio
create or replace function public.revoke_for_order(p_order uuid, p_reason text, p_by uuid default null)
returns integer
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_rows integer;
  v_status text;
begin
  perform 1 from public.orders o where o.id = p_order for no key update;
  if not found then
    raise exception 'La orden no existe' using errcode = '22023';
  end if;
  v_status := case p_reason when 'refund' then 'refunded' when 'chargeback' then 'disputed' end;
  if v_status is not null then
    update public.orders set status = v_status
      where id = p_order and status not in ('refunded', 'disputed');
  end if;
  update public.access_grants
    set revoked_at = now(), revoked_by = p_by, revoke_reason = p_reason
    where order_id = p_order and revoked_at is null;
  get diagnostics v_rows = row_count;
  return v_rows;
end;
$$;

-- Cierra una orden pendiente como vencida, fallida o cancelada, para que el alumno pueda comprar otra vez
-- (solo hay una pendiente por alumno y producto). false si ya no estaba pendiente, por ejemplo si se pagó
-- en ese momento
create or replace function public.close_pending_order(p_order uuid, p_status text) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_rows integer;
begin
  if p_status is null or p_status not in ('expired', 'failed', 'canceled') then
    raise exception 'Una orden pendiente solo se cierra como vencida, fallida o cancelada' using errcode = '22023';
  end if;
  perform 1 from public.orders o where o.id = p_order for no key update;
  update public.orders set status = p_status where id = p_order and status = 'pending';
  get diagnostics v_rows = row_count;
  return v_rows > 0;
end;
$$;

-- El admin da un acceso a mano, desde ahora hasta la fecha que elige. Queda quién y cuándo
create or replace function public.admin_grant_access(
  p_user uuid, p_scope text, p_target uuid, p_ends_at timestamptz, p_note text default null
) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not public.is_admin() then
    raise exception 'Solo un administrador da accesos a mano' using errcode = '42501';
  end if;
  return public.grant_access(p_user, p_scope, p_target, now(), p_ends_at, 'manual', null, null, auth.uid(), p_note);
end;
$$;

create or replace function public.admin_revoke_access(p_grant uuid) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not public.is_admin() then
    raise exception 'Solo un administrador quita accesos' using errcode = '42501';
  end if;
  return public.revoke_access(p_grant, 'admin', auth.uid());
end;
$$;

-- ===================================================================== Disparadores
create or replace function public.catalog_touch_updated_at() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- Lo que define a un producto no cambia una vez creado. Se crea otro y se esconde el viejo
create or replace function public.products_guard() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if (new.kind, new.lesson_id, new.block_id, new.subject_id, new.plan)
     is distinct from (old.kind, old.lesson_id, old.block_id, old.subject_id, old.plan) then
    raise exception 'Lo que vende un producto no cambia. Crea otro y esconde este' using errcode = '42501';
  end if;
  return new;
end;
$$;

-- Precios. Solo se agregan, con su autor y sin fechas hacia atrás. Una clase, un bloque o una materia
-- solo se venden en un pago
create or replace function public.product_prices_guard() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_kind text;
begin
  if tg_op <> 'INSERT' then
    raise exception 'Los precios solo se agregan' using errcode = '42501';
  end if;
  new.created_at := now();
  new.created_by := coalesce(auth.uid(), new.created_by);
  if new.valid_from < now() - interval '5 minutes' then
    raise exception 'Un precio no empieza en el pasado' using errcode = '22023';
  end if;
  select kind into v_kind from public.products where id = new.product_id;
  if v_kind in ('lesson', 'block', 'subject') and new.billing <> 'one_time' then
    raise exception 'Una clase, un bloque o una materia solo se venden en un pago' using errcode = '22023';
  end if;
  return new;
end;
$$;

-- Órdenes. El precio de lista es el del renglón de precio. Lo que fija la compra no cambia después. Solo
-- se borran con la cuenta (delete_my_account o el panel de Supabase), como la bitácora de estudio
create or replace function public.orders_guard() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if tg_op = 'DELETE' then
    if coalesce(current_setting('app.erasing_user', true), '') = old.user_id::text
       or not exists (select 1 from auth.users where id = old.user_id) then
      return old;
    end if;
    raise exception 'Las órdenes no se borran' using errcode = '42501';
  end if;
  if tg_op = 'INSERT' then
    if new.list_price_mxn is distinct from (select amount_mxn from public.product_prices where id = new.price_id) then
      raise exception 'El precio de lista no es el del producto' using errcode = '22023';
    end if;
    -- Los meses de acceso salen del producto en este momento y nadie los pasa
    select p.access_months into new.access_months from public.products p where p.id = new.product_id;
    new.created_at := now();
    new.updated_at := now();
    return new;
  end if;
  if (new.id, new.user_id, new.product_id, new.price_id, new.list_price_mxn, new.credits_applied_mxn,
      new.charged_mxn, new.provider, new.created_at, new.access_months)
     is distinct from (old.id, old.user_id, old.product_id, old.price_id, old.list_price_mxn,
      old.credits_applied_mxn, old.charged_mxn, old.provider, old.created_at, old.access_months) then
    raise exception 'Lo que fija una orden no cambia' using errcode = '42501';
  end if;
  -- El estado solo avanza. pending a paid, expired, failed o canceled. Cualquiera de esos (y paid) a refunded
  -- o disputed, que son un hecho del dinero que llega aunque la orden se haya cerrado. Nada regresa, así una
  -- orden reembolsada o vencida no se paga después. paid_at se pone al pasar a paid y ya no cambia
  if new.status is distinct from old.status and not (
    (old.status = 'pending' and new.status in ('paid', 'expired', 'failed', 'canceled'))
    or (old.status in ('pending', 'paid', 'expired', 'failed', 'canceled')
        and new.status in ('refunded', 'disputed'))
  ) then
    raise exception 'La orden no puede pasar de % a %', old.status, new.status using errcode = '42501';
  end if;
  if new.paid_at is distinct from old.paid_at
     and (old.paid_at is not null or new.status <> 'paid' or old.status <> 'pending') then
    raise exception 'La fecha de pago se pone al pagar y no cambia' using errcode = '42501';
  end if;
  new.updated_at := now();
  return new;
end;
$$;

-- Accesos. Solo se agregan. El único cambio es quitarlo una vez. Solo se borran con la cuenta
create or replace function public.access_grants_guard() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if tg_op = 'DELETE' then
    if coalesce(current_setting('app.erasing_user', true), '') = old.user_id::text
       or not exists (select 1 from auth.users where id = old.user_id) then
      return old;
    end if;
    raise exception 'Los accesos no se borran. Se quitan' using errcode = '42501';
  end if;
  if tg_op = 'INSERT' then
    new.created_at := now();
    return new;
  end if;
  if old.revoked_at is not null or new.revoked_at is null
     or (to_jsonb(new) - array['revoked_at', 'revoked_by', 'revoke_reason'])
        is distinct from (to_jsonb(old) - array['revoked_at', 'revoked_by', 'revoke_reason']) then
    raise exception 'Un acceso solo se quita, una vez' using errcode = '42501';
  end if;
  return new;
end;
$$;

-- Lo que ya se publicó no se retira, no se mueve y no se borra por quien lo escribe. El instructor no regresa a
-- borrador una materia, un bloque o una clase que ya salió de borrador, ni la borra, ni la cambia de padre
-- (una clase de bloque, un bloque de materia), porque alguien pudo haberla pagado. Para sacarla de la
-- vitrina está hidden, que sigue abierta a quien ya la tiene. Tampoco se borra un bloque o una materia en
-- borrador que todavía tenga debajo algo fuera de borrador (publicar una clase bajo un bloque en borrador
-- es un estado válido, y esa clase se puede vender), porque el cascade se la llevaría. Solo el admin y la
-- llave de servicio (o el dueño de la base) lo hacen. Corre con los permisos de quien escribe, así
-- current_user dice si es la sesión. El borrado en cascada de una materia en borrador lo hace el dueño de
-- la tabla y por eso no pasa por aquí, ya que antes se revisó que no tuviera nada vivo debajo
create or replace function public.catalog_protect_published() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  if current_user not in ('authenticated', 'anon') or public.is_admin() then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  if tg_op = 'UPDATE' then
    if old.status <> 'draft' and new.status = 'draft' then
      raise exception 'Lo publicado no vuelve a borrador. Para sacarlo de la vitrina se esconde' using errcode = '42501';
    end if;
    if old.status <> 'draft' and (
      (tg_table_name = 'lessons' and to_jsonb(new) ->> 'block_id' is distinct from to_jsonb(old) ->> 'block_id')
      or (tg_table_name = 'blocks' and to_jsonb(new) ->> 'subject_id' is distinct from to_jsonb(old) ->> 'subject_id')
    ) then
      raise exception 'Lo publicado no se cambia de lugar. Pídele al admin que lo mueva' using errcode = '42501';
    end if;
    return new;
  end if;
  if old.status <> 'draft' then
    raise exception 'Lo publicado no se borra. Para sacarlo de la vitrina se esconde' using errcode = '42501';
  end if;
  if (tg_table_name = 'subjects' and (
        exists (select 1 from public.blocks b where b.subject_id = old.id and b.status <> 'draft')
        or exists (select 1 from public.lessons l join public.blocks b on b.id = l.block_id
                   where b.subject_id = old.id and l.status <> 'draft')))
     or (tg_table_name = 'blocks'
        and exists (select 1 from public.lessons l where l.block_id = old.id and l.status <> 'draft')) then
    raise exception 'Hay contenido publicado debajo. Primero se esconde o lo mueve el admin' using errcode = '42501';
  end if;
  return old;
end;
$$;

-- La llave de la carga de contenido (M1) la escribe la llave de servicio o el admin, no el instructor
create or replace function public.catalog_legacy_key_guard() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  if current_user in ('authenticated', 'anon') and not public.is_admin() then
    if (tg_op = 'INSERT' and new.legacy_key is not null)
       or (tg_op = 'UPDATE' and new.legacy_key is distinct from old.legacy_key) then
      raise exception 'La llave de carga solo la escribe el servidor' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

-- Qué clase es de muestra lo decide el admin, porque abre la clase a cualquiera con sesión
create or replace function public.lessons_sample_guard() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  if current_user in ('authenticated', 'anon') and not public.is_admin() then
    if (tg_op = 'INSERT' and new.is_free_sample)
       or (tg_op = 'UPDATE' and new.is_free_sample is distinct from old.is_free_sample) then
      raise exception 'Solo el admin marca una clase de muestra' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

do $$
declare
  t record;
begin
  for t in select * from (values
    ('subjects', 'subjects_touch', 'before update', 'public.catalog_touch_updated_at()'),
    ('blocks', 'blocks_touch', 'before update', 'public.catalog_touch_updated_at()'),
    ('lessons', 'lessons_touch', 'before update', 'public.catalog_touch_updated_at()'),
    ('lesson_assets', 'lesson_assets_touch', 'before update', 'public.catalog_touch_updated_at()'),
    ('subjects', 'subjects_protect_published', 'before update of status or delete', 'public.catalog_protect_published()'),
    ('blocks', 'blocks_protect_published', 'before update of status, subject_id or delete', 'public.catalog_protect_published()'),
    ('lessons', 'lessons_protect_published', 'before update of status, block_id or delete', 'public.catalog_protect_published()'),
    ('subjects', 'subjects_legacy_key_guard', 'before insert or update of legacy_key', 'public.catalog_legacy_key_guard()'),
    ('blocks', 'blocks_legacy_key_guard', 'before insert or update of legacy_key', 'public.catalog_legacy_key_guard()'),
    ('lessons', 'lessons_legacy_key_guard', 'before insert or update of legacy_key', 'public.catalog_legacy_key_guard()'),
    ('lesson_assets', 'lesson_assets_legacy_key_guard', 'before insert or update of legacy_key',
      'public.catalog_legacy_key_guard()'),
    ('lessons', 'lessons_sample_guard', 'before insert or update of is_free_sample', 'public.lessons_sample_guard()'),
    ('products', 'products_touch', 'before update', 'public.catalog_touch_updated_at()'),
    ('products', 'products_guard', 'before update', 'public.products_guard()'),
    ('product_prices', 'product_prices_append_only', 'before insert or update or delete',
      'public.product_prices_guard()'),
    ('orders', 'orders_guard', 'before insert or update or delete', 'public.orders_guard()'),
    ('access_grants', 'access_grants_append_only', 'before insert or update or delete',
      'public.access_grants_guard()')
  ) as x(tbl, name, timing, fn) loop
    if not exists (
      select 1 from pg_trigger where tgname = t.name and tgrelid = ('public.' || t.tbl)::regclass
    ) then
      execute format('create trigger %I %s on public.%I for each row execute function %s',
        t.name, t.timing, t.tbl, t.fn);
    end if;
  end loop;
end $$;

-- ===================================================================== Permisos de tabla
-- En Supabase toda tabla nueva nace con todo para anon, authenticated y service_role. Se quita todo y se
-- da solo lo que cada quien necesita. Las políticas deciden las filas. TRUNCATE no se da a nadie
alter table public.subjects enable row level security;
alter table public.blocks enable row level security;
alter table public.lessons enable row level security;
alter table public.lesson_assets enable row level security;
alter table public.products enable row level security;
alter table public.product_prices enable row level security;
alter table public.orders enable row level security;
alter table public.access_grants enable row level security;

revoke all on public.subjects, public.blocks, public.lessons, public.lesson_assets, public.products,
  public.product_prices, public.orders, public.access_grants
  from public, anon, authenticated, service_role;
revoke all on public.current_product_prices from public, anon, authenticated, service_role;

-- Sin sesión, la vitrina. De materias, bloques y clases solo las columnas de vitrina. Sin sesión no se lee
-- el instructor dueño ni la llave de la carga de contenido
grant select on public.products, public.product_prices, public.current_product_prices to anon;
grant select (id, slug, title, description, status, position, created_at, updated_at) on public.subjects to anon;
grant select (id, subject_id, slug, title, description, status, position, created_at, updated_at)
  on public.blocks to anon;
grant select (id, block_id, title, description, duration_seconds, position, is_free_sample, status, created_at,
  updated_at) on public.lessons to anon;
-- Con sesión. El instructor y el admin escriben el catálogo según las políticas. De materias, bloques y clases
-- se lee todo menos legacy_key, la llave de la carga de contenido (M1), que solo ve el servidor. El instructor
-- dueño de la materia sí lee instructor_id, que las políticas necesitan y no es secreto. Por eso un select * de
-- esas tablas con sesión falla y el cliente lista sus columnas. Productos y precios solo el admin. Órdenes y
-- accesos solo el admin y el instructor los leen por la tabla
grant insert, update, delete on public.subjects, public.blocks, public.lessons to authenticated;
grant select (id, slug, title, description, instructor_id, status, position, created_at, updated_at)
  on public.subjects to authenticated;
grant select (id, subject_id, slug, title, description, status, position, created_at, updated_at)
  on public.blocks to authenticated;
grant select (id, block_id, title, description, duration_seconds, position, is_free_sample, status, created_at,
  updated_at) on public.lessons to authenticated;
grant select, insert, update, delete on public.lesson_assets to authenticated;
grant select, insert, update on public.products to authenticated;
grant select, insert on public.product_prices to authenticated;
grant select on public.current_product_prices, public.orders, public.access_grants to authenticated;
-- La llave de servicio carga el catálogo (M1). Órdenes y accesos solo por las funciones del servidor
grant select, insert, update, delete on public.subjects, public.blocks, public.lessons, public.lesson_assets
  to service_role;
grant select, insert, update on public.products to service_role;
grant select, insert on public.product_prices to service_role;
grant select on public.current_product_prices, public.orders, public.access_grants to service_role;

-- ===================================================================== Políticas
-- Ninguna usa auth.uid() directo (ver el encabezado). Lo publicado se lee sin sesión. Un bloque o una clase
-- solo se ve si su cadena se ve, porque la subconsulta corre con las mismas políticas
do $$
declare
  p record;
begin
  for p in select * from (values
    -- Materias
    ('subjects', 'subjects_select_anon',
      $p$create policy subjects_select_anon on public.subjects for select to anon
        using (status = 'published')$p$),
    -- En materias se revisa la fila misma (is_instructor_self) y no se busca la materia por id, así el
    -- instructor que crea una materia la recibe de vuelta en el mismo insert
    ('subjects', 'subjects_select',
      $p$create policy subjects_select on public.subjects for select to authenticated
        using (status = 'published' or public.is_admin() or public.is_instructor_self(instructor_id))$p$),
    ('subjects', 'subjects_insert',
      $p$create policy subjects_insert on public.subjects for insert to authenticated
        with check (public.is_admin() or public.is_instructor_self(instructor_id))$p$),
    ('subjects', 'subjects_update',
      $p$create policy subjects_update on public.subjects for update to authenticated
        using (public.is_admin() or public.is_instructor_self(instructor_id))
        with check (public.is_admin() or public.is_instructor_self(instructor_id))$p$),
    ('subjects', 'subjects_delete',
      $p$create policy subjects_delete on public.subjects for delete to authenticated
        using (public.is_admin() or (status = 'draft' and public.is_instructor_self(instructor_id)))$p$),
    -- Bloques
    ('blocks', 'blocks_select_anon',
      $p$create policy blocks_select_anon on public.blocks for select to anon
        using (status = 'published' and exists (select 1 from public.subjects s where s.id = blocks.subject_id))$p$),
    ('blocks', 'blocks_select',
      $p$create policy blocks_select on public.blocks for select to authenticated
        using (
          (status = 'published' and exists (select 1 from public.subjects s
            where s.id = blocks.subject_id and s.status = 'published'))
          or public.can_manage_subject(subject_id)
        )$p$),
    ('blocks', 'blocks_write',
      $p$create policy blocks_write on public.blocks for all to authenticated
        using (public.can_manage_subject(subject_id)) with check (public.can_manage_subject(subject_id))$p$),
    -- Clases
    ('lessons', 'lessons_select_anon',
      $p$create policy lessons_select_anon on public.lessons for select to anon
        using (status = 'published' and exists (select 1 from public.blocks b where b.id = lessons.block_id))$p$),
    ('lessons', 'lessons_select',
      $p$create policy lessons_select on public.lessons for select to authenticated
        using (
          (status = 'published' and exists (
            select 1 from public.blocks b join public.subjects s on s.id = b.subject_id
            where b.id = lessons.block_id and b.status = 'published' and s.status = 'published'))
          or public.can_manage_block(block_id)
        )$p$),
    ('lessons', 'lessons_write',
      $p$create policy lessons_write on public.lessons for all to authenticated
        using (public.can_manage_block(block_id)) with check (public.can_manage_block(block_id))$p$),
    -- Lo protegido. Solo el instructor dueño y el admin. No hay política para alumnos ni para anon
    ('lesson_assets', 'lesson_assets_manage',
      $p$create policy lesson_assets_manage on public.lesson_assets for all to authenticated
        using (public.can_manage_lesson(lesson_id)) with check (public.can_manage_lesson(lesson_id))$p$),
    -- Productos. Los visibles de lo que se ve en la vitrina. El admin todo y es el único que escribe
    ('products', 'products_select_anon',
      $p$create policy products_select_anon on public.products for select to anon
        using (visible and (
          kind = 'plan'
          or exists (select 1 from public.lessons l where l.id = products.lesson_id)
          or exists (select 1 from public.blocks b where b.id = products.block_id)
          or exists (select 1 from public.subjects s where s.id = products.subject_id)
        ))$p$),
    ('products', 'products_select',
      $p$create policy products_select on public.products for select to authenticated
        using (
          public.is_admin()
          or (visible and (
            kind = 'plan'
            or exists (select 1 from public.lessons l where l.id = products.lesson_id and l.status = 'published')
            or exists (select 1 from public.blocks b where b.id = products.block_id and b.status = 'published')
            or exists (select 1 from public.subjects s where s.id = products.subject_id and s.status = 'published')
          ))
        )$p$),
    ('products', 'products_admin_insert',
      $p$create policy products_admin_insert on public.products for insert to authenticated
        with check (public.is_admin())$p$),
    ('products', 'products_admin_update',
      $p$create policy products_admin_update on public.products for update to authenticated
        using (public.is_admin()) with check (public.is_admin())$p$),
    -- Precios. Los vigentes o pasados de los productos que se ven. Un precio programado a futuro solo lo
    -- ve el admin. Solo el admin agrega
    ('product_prices', 'product_prices_select_anon',
      $p$create policy product_prices_select_anon on public.product_prices for select to anon
        using (valid_from <= now() and exists (select 1 from public.products p where p.id = product_prices.product_id))$p$),
    ('product_prices', 'product_prices_select',
      $p$create policy product_prices_select on public.product_prices for select to authenticated
        using (
          public.is_admin()
          or (valid_from <= now() and exists (select 1 from public.products p where p.id = product_prices.product_id))
        )$p$),
    ('product_prices', 'product_prices_admin_insert',
      $p$create policy product_prices_admin_insert on public.product_prices for insert to authenticated
        with check (public.is_admin())$p$),
    -- Órdenes. El admin todas. El alumno las suyas con my_orders()
    ('orders', 'orders_admin_select',
      $p$create policy orders_admin_select on public.orders for select to authenticated
        using (public.is_admin())$p$),
    -- Accesos. El admin todos y el instructor los de su materia. El alumno los suyos con my_access()
    ('access_grants', 'access_grants_select',
      $p$create policy access_grants_select on public.access_grants for select to authenticated
        using (public.can_manage_grant(scope, lesson_id, block_id, subject_id))$p$)
  ) as x(tbl, name, ddl) loop
    if not exists (
      select 1 from pg_policies where schemaname = 'public' and tablename = p.tbl and policyname = p.name
    ) then
      execute p.ddl;
    end if;
  end loop;
end $$;

-- ===================================================================== Permisos de funciones
-- Ayudas de las políticas. Las ejecuta la sesión porque las políticas corren con sus permisos. anon no,
-- porque las políticas de anon no las usan. Solo contestan sobre quien llama
revoke all on function public.instructs_subject(uuid) from public, anon, authenticated, service_role;
grant execute on function public.instructs_subject(uuid) to authenticated;
revoke all on function public.is_instructor_self(uuid) from public, anon, authenticated, service_role;
grant execute on function public.is_instructor_self(uuid) to authenticated;
revoke all on function public.can_manage_subject(uuid) from public, anon, authenticated, service_role;
grant execute on function public.can_manage_subject(uuid) to authenticated;
revoke all on function public.can_manage_block(uuid) from public, anon, authenticated, service_role;
grant execute on function public.can_manage_block(uuid) to authenticated;
revoke all on function public.can_manage_lesson(uuid) from public, anon, authenticated, service_role;
grant execute on function public.can_manage_lesson(uuid) to authenticated;
-- access_grant_subject no la ejecuta nadie desde la API, solo can_manage_grant por dentro. Si no, la sesión
-- podría preguntar de qué materia es cualquier clase o bloque
revoke all on function public.access_grant_subject(text, uuid, uuid, uuid) from public, anon, authenticated, service_role;
revoke all on function public.can_manage_grant(text, uuid, uuid, uuid) from public, anon, authenticated, service_role;
grant execute on function public.can_manage_grant(text, uuid, uuid, uuid) to authenticated;
-- La regla de acceso. La sesión no la llama, para no preguntar por otra cuenta. La usan las funciones
-- de lectura con candado, que son del dueño de la base, y el servidor con su llave
revoke all on function public.has_access(uuid, uuid) from public, anon, authenticated, service_role;
grant execute on function public.has_access(uuid, uuid) to service_role;
revoke all on function public.has_tools(uuid) from public, anon, authenticated, service_role;
grant execute on function public.has_tools(uuid) to service_role;
-- Del alumno, con sesión y dispositivo activo
revoke all on function public.my_access() from public, anon, authenticated, service_role;
grant execute on function public.my_access() to authenticated;
revoke all on function public.my_orders() from public, anon, authenticated, service_role;
grant execute on function public.my_orders() to authenticated;
-- Del servidor
revoke all on function public.grant_access(uuid, text, uuid, timestamptz, timestamptz, text, uuid, text, uuid, text)
  from public, anon, authenticated, service_role;
grant execute on function public.grant_access(uuid, text, uuid, timestamptz, timestamptz, text, uuid, text, uuid, text)
  to service_role;
revoke all on function public.revoke_access(uuid, text, uuid) from public, anon, authenticated, service_role;
grant execute on function public.revoke_access(uuid, text, uuid) to service_role;
revoke all on function public.grant_for_order(uuid) from public, anon, authenticated, service_role;
grant execute on function public.grant_for_order(uuid) to service_role;
revoke all on function public.revoke_for_order(uuid, text, uuid) from public, anon, authenticated, service_role;
grant execute on function public.revoke_for_order(uuid, text, uuid) to service_role;
revoke all on function public.mark_order_paid(uuid, timestamptz, text) from public, anon, authenticated, service_role;
grant execute on function public.mark_order_paid(uuid, timestamptz, text) to service_role;
revoke all on function public.close_pending_order(uuid, text) from public, anon, authenticated, service_role;
grant execute on function public.close_pending_order(uuid, text) to service_role;
-- Del admin, con is_admin() por dentro
revoke all on function public.admin_grant_access(uuid, text, uuid, timestamptz, text)
  from public, anon, authenticated, service_role;
grant execute on function public.admin_grant_access(uuid, text, uuid, timestamptz, text) to authenticated;
revoke all on function public.admin_revoke_access(uuid) from public, anon, authenticated, service_role;
grant execute on function public.admin_revoke_access(uuid) to authenticated;
-- Disparadores, nadie
revoke all on function public.catalog_touch_updated_at() from public, anon, authenticated, service_role;
revoke all on function public.products_guard() from public, anon, authenticated, service_role;
revoke all on function public.product_prices_guard() from public, anon, authenticated, service_role;
revoke all on function public.orders_guard() from public, anon, authenticated, service_role;
revoke all on function public.access_grants_guard() from public, anon, authenticated, service_role;
revoke all on function public.catalog_protect_published() from public, anon, authenticated, service_role;
revoke all on function public.catalog_legacy_key_guard() from public, anon, authenticated, service_role;
revoke all on function public.lessons_sample_guard() from public, anon, authenticated, service_role;

-- Comprobación. Las columnas deben salir como las pide el plan
select
  (select count(*) from pg_tables where schemaname = 'public' and tablename in ('subjects', 'blocks', 'lessons',
    'lesson_assets', 'products', 'product_prices', 'orders', 'access_grants')) as tablas_nuevas,
  (select bool_and(relrowsecurity) from pg_class where oid in ('public.subjects'::regclass,
    'public.blocks'::regclass, 'public.lessons'::regclass, 'public.lesson_assets'::regclass,
    'public.products'::regclass, 'public.product_prices'::regclass, 'public.orders'::regclass,
    'public.access_grants'::regclass)) as tablas_con_seguridad_por_fila,
  exists (select 1 from pg_enum e join pg_type ty on ty.oid = e.enumtypid
    where ty.typname = 'app_role' and e.enumlabel = 'instructor') as rol_instructor,
  has_table_privilege('anon', 'public.lesson_assets', 'select')
    or has_table_privilege('anon', 'public.orders', 'select')
    or has_table_privilege('anon', 'public.access_grants', 'select') as anonimo_lee_lo_protegido,
  has_table_privilege('authenticated', 'public.orders', 'insert,update,delete')
    or has_table_privilege('authenticated', 'public.access_grants', 'insert,update,delete')
    or has_table_privilege('authenticated', 'public.product_prices', 'update,delete') as sesion_escribe_libros,
  (select count(*) from pg_trigger where tgname in ('product_prices_append_only', 'orders_guard',
    'access_grants_append_only')) as libros_protegidos,
  has_function_privilege('authenticated', 'public.has_access(uuid, uuid)', 'execute') as sesion_pregunta_por_otro,
  has_function_privilege('authenticated', 'public.my_access()', 'execute') as alumno_ve_sus_cursos,
  has_function_privilege('anon', 'public.my_access()', 'execute') as anonimo_ve_cursos;
