-- Blog público con editor en el panel del admin (etapa 5 del replanteo, docs/REPLANTEO_ESTRUCTURA.md y docs/BLOG.md).
--
-- Qué agrega
--   - blog_posts, las entradas. Dirección corta única (slug), título, resumen, cuerpo en Markdown, nombre del autor para
--     mostrar, estado (borrador o publicada), fecha de publicación y quién la creó. Sin permisos ni políticas para la API.
--     Nadie lee ni escribe la tabla directo, ni anon ni una sesión. Todo pasa por funciones security definer con
--     search_path fijo
--   - Lectura pública, la única que ejecuta anon. public_blog_posts(limite, antes_de) es la lista, sin el cuerpo, y
--     public_blog_post(slug) es una entrada con su cuerpo. Devuelven solo entradas publicadas y columnas públicas. Nunca
--     el id de la entrada, quién la creó ni ningún correo
--   - Lo del admin, con course_admin_gate (admin o dueño, sesión y dispositivo activo). admin_list_blog_posts(),
--     admin_save_blog_post(...) y admin_set_blog_post_status(...). Cada cambio deja renglón en la bitácora del panel de
--     cursos (admin_course_actions)
--
-- Reglas
--   - Toda entrada nace en borrador y solo el admin la publica. Una entrada publicada necesita resumen y cuerpo
--   - Despublicar la regresa a borrador y quita su fecha. Publicar de nuevo pone la fecha de ese momento
--   - El texto es Markdown. La base lo guarda tal cual, el navegador lo pinta sin HTML crudo (src/engines/markdown.ts)
--
-- Es idempotente. Se corre después de 20270104000001_partial_exam.sql. No edita las migraciones anteriores

-- ===================================================================== Bitácora del admin
-- Se suman los tipos nuevos a los que ya existan en el CHECK, sin reemplazar la lista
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
    from unnest(v_current || array[
      'access_granted', 'access_revoked', 'product_created', 'product_updated', 'price_added',
      'instructor_role_set', 'subject_instructor_set', 'alert_attended',
      'blog_post_saved', 'blog_post_published', 'blog_post_unpublished'
    ]) as x;
  alter table public.admin_course_actions drop constraint if exists admin_course_actions_action_check;
  execute format(
    'alter table public.admin_course_actions add constraint admin_course_actions_action_check check (action in (%s))',
    (select string_agg(quote_literal(x), ', ') from unnest(v_all) as x)
  );
end $$;

-- ===================================================================== Tabla
create table if not exists public.blog_posts (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique
    check (char_length(slug) between 3 and 80 and slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  title text not null check (char_length(title) between 3 and 140),
  summary text not null default '' check (char_length(summary) <= 300),
  body_md text not null default '' check (char_length(body_md) <= 60000),
  author_name text not null check (char_length(author_name) between 2 and 80),
  status text not null default 'draft' check (status in ('draft', 'published')),
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Quién la creó. Solo sirve para el equipo, la lectura pública nunca lo devuelve
  created_by uuid references auth.users (id) on delete set null,
  constraint blog_posts_published_has_date check ((status = 'published') = (published_at is not null)),
  constraint blog_posts_published_has_content
    check (status = 'draft' or (char_length(summary) >= 1 and char_length(body_md) >= 1))
);
alter table public.blog_posts enable row level security;
revoke all on public.blog_posts from public, anon, authenticated, service_role;
create index if not exists blog_posts_published_idx on public.blog_posts (published_at desc, slug)
  where status = 'published';

-- ===================================================================== Lectura pública
-- La lista de entradas publicadas, de la más nueva a la más vieja, sin el cuerpo. p_limit va de 1 a 50 (12 si viene
-- vacío). p_before es para pasar de página, trae solo las publicadas antes de esa fecha. Sin sesión también
create or replace function public.public_blog_posts(p_limit integer default 12, p_before timestamptz default null)
returns table (slug text, title text, summary text, author_name text, published_at timestamptz)
language sql stable security definer set search_path = public, pg_temp as $$
  select b.slug, b.title, b.summary, b.author_name, b.published_at
  from public.blog_posts b
  where b.status = 'published'
    and (p_before is null or b.published_at < p_before)
  order by b.published_at desc, b.slug
  limit least(greatest(coalesce(p_limit, 12), 1), 50)
$$;

-- Una entrada publicada con su cuerpo. Sin entrada o sin publicar no devuelve renglones. Sin sesión también
create or replace function public.public_blog_post(p_slug text)
returns table (
  slug text, title text, summary text, body_md text, author_name text, published_at timestamptz, updated_at timestamptz
)
language sql stable security definer set search_path = public, pg_temp as $$
  select b.slug, b.title, b.summary, b.body_md, b.author_name, b.published_at, b.updated_at
  from public.blog_posts b
  where b.status = 'published'
    and b.slug = lower(btrim(coalesce(p_slug, '')))
$$;

-- ===================================================================== Lo del admin
-- Todas las entradas, las de borrador primero, con el texto completo para editarlas
create or replace function public.admin_list_blog_posts()
returns table (
  id uuid, slug text, title text, summary text, body_md text, author_name text, status text,
  published_at timestamptz, created_at timestamptz, updated_at timestamptz
)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
begin
  perform public.course_admin_gate();
  return query
    select b.id, b.slug, b.title, b.summary, b.body_md, b.author_name, b.status, b.published_at, b.created_at,
      b.updated_at
    from public.blog_posts b
    order by (b.status = 'published'), b.updated_at desc, b.id
    limit 200;
end;
$$;

-- Crea una entrada (p_id nulo, nace en borrador) o edita una. Editar no cambia su estado, así que un cambio en una
-- entrada publicada se ve de inmediato. Devuelve el id. Errores 22023 con hint, invalid_slug, invalid_title,
-- invalid_summary, invalid_body, invalid_author, slug_taken, not_found e incomplete (una publicada no queda sin
-- resumen o sin cuerpo)
create or replace function public.admin_save_blog_post(
  p_id uuid, p_slug text, p_title text, p_summary text, p_body text, p_author text
) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_slug text := lower(btrim(coalesce(p_slug, '')));
  v_title text;
  v_summary text;
  v_body text;
  v_author text;
  v_id uuid;
  r public.blog_posts%rowtype;
begin
  perform public.course_admin_gate();
  if char_length(v_slug) < 3 or char_length(v_slug) > 80 or v_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' then
    perform public.instr_fail('La dirección debe tener de 3 a 80 letras minúsculas, números o guiones', 'invalid_slug');
  end if;
  v_title := public.instr_text(p_title, 3, 140, 'invalid_title');
  v_summary := public.instr_text(p_summary, 0, 300, 'invalid_summary');
  v_body := public.instr_text(p_body, 0, 60000, 'invalid_body');
  v_author := public.instr_text(p_author, 2, 80, 'invalid_author');
  if position('@' in v_author) > 0 then
    perform public.instr_fail('El nombre del autor no puede llevar una arroba', 'invalid_author');
  end if;

  if p_id is null then
    begin
      insert into public.blog_posts (slug, title, summary, body_md, author_name, created_by)
        values (v_slug, v_title, v_summary, v_body, v_author, auth.uid())
        returning id into v_id;
    exception when unique_violation then
      perform public.instr_fail('Esa dirección ya la usa otra entrada', 'slug_taken');
    end;
  else
    select * into r from public.blog_posts where id = p_id for update;
    if not found then
      perform public.instr_fail('Esa entrada no existe', 'not_found');
    end if;
    if r.status = 'published' and (char_length(v_summary) < 1 or char_length(v_body) < 1) then
      perform public.instr_fail('Una entrada publicada necesita resumen y texto', 'incomplete');
    end if;
    begin
      update public.blog_posts
        set slug = v_slug, title = v_title, summary = v_summary, body_md = v_body, author_name = v_author,
            updated_at = now()
        where id = p_id;
    exception when unique_violation then
      perform public.instr_fail('Esa dirección ya la usa otra entrada', 'slug_taken');
    end;
    v_id := p_id;
  end if;
  perform public.log_course_action(
    'blog_post_saved', null, v_id::text, jsonb_build_object('slug', v_slug, 'new', p_id is null));
  return v_id;
end;
$$;

-- Publica o regresa a borrador una entrada. p_status es published o draft (hint invalid_status). Devuelve si cambió
-- algo, y solo entonces deja su renglón en la bitácora. Publicar pide resumen y cuerpo (hint incomplete). Hint
-- not_found si no existe
create or replace function public.admin_set_blog_post_status(p_id uuid, p_status text) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  r public.blog_posts%rowtype;
  v_status text := btrim(coalesce(p_status, ''));
begin
  perform public.course_admin_gate();
  if v_status not in ('draft', 'published') then
    perform public.instr_fail('El estado debe ser borrador o publicada', 'invalid_status');
  end if;
  select * into r from public.blog_posts where id = p_id for update;
  if not found then
    perform public.instr_fail('Esa entrada no existe', 'not_found');
  end if;
  if r.status = v_status then
    return false;
  end if;
  if v_status = 'published' and (char_length(r.summary) < 1 or char_length(r.body_md) < 1) then
    perform public.instr_fail('Una entrada publicada necesita resumen y texto', 'incomplete');
  end if;
  update public.blog_posts
    set status = v_status,
        published_at = case when v_status = 'published' then now() else null end,
        updated_at = now()
    where id = p_id;
  perform public.log_course_action(
    case when v_status = 'published' then 'blog_post_published' else 'blog_post_unpublished' end,
    null, p_id::text, jsonb_build_object('slug', r.slug));
  return true;
end;
$$;

-- ===================================================================== Permisos de las funciones
-- Lectura pública. La única que ejecuta anon
revoke all on function public.public_blog_posts(integer, timestamptz) from public, anon, authenticated, service_role;
grant execute on function public.public_blog_posts(integer, timestamptz) to anon, authenticated;
revoke all on function public.public_blog_post(text) from public, anon, authenticated, service_role;
grant execute on function public.public_blog_post(text) to anon, authenticated;
-- Del admin, con su sesión. Cada una pide course_admin_gate por dentro
revoke all on function public.admin_list_blog_posts() from public, anon, authenticated, service_role;
grant execute on function public.admin_list_blog_posts() to authenticated;
revoke all on function public.admin_save_blog_post(uuid, text, text, text, text, text)
  from public, anon, authenticated, service_role;
grant execute on function public.admin_save_blog_post(uuid, text, text, text, text, text) to authenticated;
revoke all on function public.admin_set_blog_post_status(uuid, text) from public, anon, authenticated, service_role;
grant execute on function public.admin_set_blog_post_status(uuid, text) to authenticated;
