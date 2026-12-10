-- La escalera de planes (docs/SUSCRIPCIONES.md, sección Qué da cada plan). Corrige el choque entre lo que construyó
-- B3 y la decisión comercial de Ricardo del 2026-12-10.
--
-- La escalera
--   - Plus, el más barato. Herramientas (apuntes y repaso)
--   - Premium, el intermedio. Herramientas e inteligencia artificial, SIN cursos
--   - Pro, el más alto. Todos los cursos con sus asesorías, herramientas e inteligencia artificial (esto último
--     por confirmar, ver más abajo)
--   - Regla. Todo lo que incluye un curso incluye asesorías con el instructor. Un plan que no abre cursos no las
--     incluye. Las asesorías ya cuelgan del acceso a una materia (review_has_access), así que no hace falta nada
--     más para que Premium se quede sin ellas
--
-- Qué cambia
--   - Alcance nuevo ai en access_grants y en plan_scopes. Se amplían sus CHECK y el access_grants_target. Un acceso ai
--     es como uno de tools, sin clase, bloque ni materia
--   - plan_scopes. Premium deja de abrir all_courses y pasa a abrir ai. Plus queda igual. Pro con ai va en
--     20261230000002_pro_ai.sql, que se aplica solo cuando Ricardo confirme que Pro incluye la IA
--   - has_ai_access(usuario), para que las funciones de IA del servidor sepan si el alumno tiene la IA vigente.
--     Solo la ejecuta la llave de servicio
--   - Se redefinen dos funciones, grant_access (para que un acceso ai con destino se rechace igual que uno de tools)
--     y my_access (para que Mis cursos devuelva el renglón ai y el cliente sepa que lo tiene). Nada más
--
-- Qué se revisó y NO cambia (un acceso ai nunca abre una clase, nunca cuenta como curso y nunca cuenta para
-- asesorías ni reseñas). Todas ramifican con una lista explícita de alcances, y ai no está en ninguna
--   - has_access (20261210000001), la regla de acceso a una clase. Solo lee all_courses, subject, block y lesson
--   - has_tools. Solo lee tools
--   - La compra, la tienda y el aviso de ya la tienes (20261214000001 y 20261216000001). Listas explícitas
--   - review_has_access (20261227000001), asesorías y reseñas. Lista explícita sin tools ni ai
--   - instr_students y el borrado protegido del instructor (20261224000001). Leen solo subject, block y lesson
--   - La importación de alumnos (20261220000001). Solo escribe lesson, block y subject con source migration
--   - access_grant_subject, can_manage_grant y la política de access_grants. Para ai la materia es null, igual que
--     para tools, así que solo el admin ve esos accesos
--   - admin_give_course_access (panel) valida el alcance contra una lista fija sin ai, así que el panel NO da
--     accesos ai a mano. admin_grant_access (F1) comparte el núcleo y sí lo aceptaría, con el mismo trato de tools
--   - course_subscription_paid y las demás de suscripciones (20261228000001). Recorren plan_scopes y llaman a
--     grant_access, así que dan ai solas. El revoke de fin, reembolso y contracargo no filtra por alcance, así que
--     también quita los ai
--
-- No hay suscripciones vivas que migrar. Los planes están escondidos, sin precio y con la bandera coursePlans apagada,
-- y no existe ninguna suscripción. Aun así, abajo hay una guarda que aborta la migración si hubiera una suscripción
-- de Premium sin terminar con accesos all_courses vivos, para no dejar datos incoherentes en silencio
--
-- Es idempotente. Se corre después de 20261228000001_course_subscriptions.sql. Si se vuelve a correr esa migración o
-- 20261210000001_course_catalog_access.sql (la primera redefine grant_access y my_access sin ai y la segunda vuelve a
-- sembrar a Premium con all_courses), esta va después otra vez. No depende de
-- 20261229000001_permissions_hardening.sql

-- ===================================================================== Guarda
do $$
declare
  v_n integer;
begin
  select count(*) into v_n
    from public.course_subscriptions s
    where s.plan = 'premium' and s.status <> 'ended'
      and exists (
        select 1 from public.access_grants g
        where g.source = 'subscription' and g.subscription_ref = s.stripe_subscription_id
          and g.scope = 'all_courses' and g.revoked_at is null and g.ends_at > now()
      );
  if v_n > 0 then
    raise exception 'Hay % suscripciones de Premium vivas con acceso a todos los cursos. Resuélvelas antes de aplicar la escalera', v_n
      using errcode = '22023';
  end if;
end $$;

-- ===================================================================== El alcance ai
-- Los CHECK en línea se llaman <tabla>_<columna>_check
alter table public.access_grants drop constraint if exists access_grants_scope_check;
alter table public.access_grants add constraint access_grants_scope_check
  check (scope in ('lesson', 'block', 'subject', 'tools', 'all_courses', 'ai'));

alter table public.access_grants drop constraint if exists access_grants_target;
alter table public.access_grants add constraint access_grants_target check (
  (scope = 'lesson' and lesson_id is not null and block_id is null and subject_id is null)
  or (scope = 'block' and block_id is not null and lesson_id is null and subject_id is null)
  or (scope = 'subject' and subject_id is not null and lesson_id is null and block_id is null)
  or (scope in ('tools', 'all_courses', 'ai') and lesson_id is null and block_id is null and subject_id is null)
);

alter table public.plan_scopes drop constraint if exists plan_scopes_scope_check;
alter table public.plan_scopes add constraint plan_scopes_scope_check
  check (scope in ('tools', 'all_courses', 'ai'));

-- ===================================================================== Qué da cada plan
-- Premium ya no abre cursos. Abre herramientas (que ya tenía) e inteligencia artificial
delete from public.plan_scopes where plan = 'premium' and scope = 'all_courses';
insert into public.plan_scopes (plan, scope) values ('premium', 'ai')
  on conflict (plan, scope) do nothing;

-- Pro con ai NO va aquí. Si Pro incluye la IA de Premium es una pregunta abierta para Ricardo, y la fila vive en su propia
-- migración, 20261230000002_pro_ai.sql, que se aplica solo cuando él confirme

-- ===================================================================== Funciones
-- Como la de 20261210000001, con ai junto a tools y all_courses para que un acceso ai no lleve clase, bloque ni materia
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
  if p_scope in ('tools', 'all_courses', 'ai') and p_target is not null then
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

-- Como la de 20261210000001. La única diferencia es que el renglón ai sale igual que tools y all_courses, sin título,
-- porque no tiene materia, bloque ni clase y de otro modo el filtro de borrador lo escondería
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
    where a.a_scope in ('tools', 'all_courses', 'ai')
      or (
        sj.status <> 'draft'
        and (bk.id is null or bk.status <> 'draft')
        and (ls.id is null or ls.status <> 'draft')
      )
    order by 8 desc, 1, 5;
end;
$$;

-- true si la persona tiene la inteligencia artificial vigente (un acceso ai que empezó, no venció y no se quitó, las
-- mismas condiciones de un acceso vivo en has_access). Para las funciones de IA del servidor
create or replace function public.has_ai_access(p_user uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select p_user is not null and exists (
    select 1 from public.access_grants g
    where g.user_id = p_user and g.scope = 'ai'
      and g.revoked_at is null and g.starts_at <= now() and g.ends_at > now()
  )
$$;

-- ===================================================================== Permisos de las funciones
-- Mismos permisos que tenían las dos funciones redefinidas. has_ai_access solo es de la llave de servicio
revoke all on function public.grant_access(uuid, text, uuid, timestamptz, timestamptz, text, uuid, text, uuid, text)
  from public, anon, authenticated, service_role;
grant execute on function public.grant_access(uuid, text, uuid, timestamptz, timestamptz, text, uuid, text, uuid, text)
  to service_role;
revoke all on function public.my_access() from public, anon, authenticated, service_role;
grant execute on function public.my_access() to authenticated;
revoke all on function public.has_ai_access(uuid) from public, anon, authenticated, service_role;
grant execute on function public.has_ai_access(uuid) to service_role;
