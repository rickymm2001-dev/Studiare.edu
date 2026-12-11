-- Bitácora de los cambios de rol hechos directo en user_roles (hallazgo pendiente de la auditoría de permisos de
-- 2026-12-10, que 20261229000001_permissions_hardening.sql dejó anotado).
--
-- Qué cambia
--   - role_audit gana la columna origin. official es un cambio hecho con set_user_role, que ya escribía su renglón, y
--     direct es uno hecho con SQL directo sobre user_roles (editor SQL, llave de servicio, una función de otra
--     migración). Los renglones que ya existían quedan como official, porque hasta hoy solo set_user_role escribía ahí
--   - Un disparador AFTER sobre user_roles (user_roles_audit_direct) escribe un renglón origin direct cada vez que el
--     rol cambia con un update, o nace con un rol distinto de student. Guarda quién lo hizo con auth.uid(), que queda
--     nulo cuando no hay sesión (editor SQL o llave de servicio), y por eso mismo el renglón trae su marca de origen
--   - Para no escribir doble, set_user_role vuelve a definirse. Prende la variable de sesión app.role_change_logged
--     (set_config con local, vale solo dentro de la transacción) antes de escribir en user_roles y la apaga en cuanto
--     escribió su propio renglón, así un cambio directo posterior en la misma transacción sí se registra. Las demás
--     funciones que dan o quitan roles (admin_set_instructor_role) pasan por set_user_role y no necesitan nada
--   - admin_person_log vuelve a definirse y suma origin al detalle de los renglones de rol. Nada más cambia
--
-- Lo que NO hace
--   - No registra el borrado de una fila de user_roles. Borrar la cuenta se lleva user_roles y role_audit en cascada
--     (user_id on delete cascade), y un renglón nuevo en medio de esa cascada violaría la llave foránea. Quitar al
--     dueño por borrado ya lo frena user_roles_protect_owner
--   - No impide que quien tenga SQL directo apague el registro con la variable de sesión. Es una bitácora contra el
--     olvido y para que el equipo vea lo que pasó, no un control contra quien ya es dueño de la base. role_audit solo
--     se agrega, nunca se edita ni se borra, y esta migración tampoco lo hace
--   - Las pruebas que arman roles con update directo marcan la variable en su preparación para no ensuciar sus cuentas
--     (ver supabase/tests/role_audit_direct_test.sql)
--
-- Es idempotente y no edita migraciones anteriores. set_user_role parte de su única definición,
-- 20261002000001_platform.sql, que 20261014000001_function_grants.sql solo cambió en permisos. admin_person_log parte
-- de 20261229000002_person_log.sql. Va después de 20270101000001_course_waitlist.sql


-- ===================================================================== La columna de origen
alter table public.role_audit add column if not exists origin text not null default 'official';
alter table public.role_audit drop constraint if exists role_audit_origin_check;
alter table public.role_audit add constraint role_audit_origin_check check (origin in ('official', 'direct'));

-- ===================================================================== set_user_role con la marca de sesión
-- Igual que en 20261002000001_platform.sql, salvo el set_config de antes del upsert y el de después del renglón
create or replace function public.set_user_role(target uuid, new_role public.app_role) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  caller_role public.app_role := public.current_app_role();
  old public.app_role;
begin
  if caller_role not in ('admin', 'owner') then
    raise exception 'Solo un administrador puede cambiar roles' using errcode = '42501';
  end if;
  if target = auth.uid() then
    raise exception 'Nadie cambia su propio rol' using errcode = '42501';
  end if;
  if new_role = 'owner' then
    raise exception 'El rol de dueño no se asigna desde la app' using errcode = '42501';
  end if;
  select role into old from public.user_roles where user_id = target for update;
  if old = 'owner' then
    raise exception 'Nadie puede quitar al dueño' using errcode = '42501';
  end if;
  if (old = 'admin' or new_role = 'admin') and caller_role <> 'owner' then
    raise exception 'Solo el dueño nombra o quita administradores' using errcode = '42501';
  end if;
  -- Esta función escribe su propio renglón de role_audit. El disparador de user_roles se calla mientras tanto
  perform set_config('app.role_change_logged', 'on', true);
  insert into public.user_roles (user_id, role, updated_at, updated_by)
    values (target, new_role, now(), auth.uid())
    on conflict (user_id) do update set role = excluded.role, updated_at = now(), updated_by = auth.uid();
  insert into public.role_audit (user_id, old_role, new_role, changed_by, origin)
    values (target, old, new_role, auth.uid(), 'official');
  perform set_config('app.role_change_logged', '', true);
end;
$$;
revoke all on function public.set_user_role(uuid, public.app_role) from public, anon, authenticated, service_role;
grant execute on function public.set_user_role(uuid, public.app_role) to authenticated;

-- ===================================================================== El disparador de los cambios directos
create or replace function public.user_roles_audit_direct() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_old public.app_role;
  v_actor uuid := auth.uid();
begin
  -- Lo hizo set_user_role, que ya dejó su renglón
  if coalesce(current_setting('app.role_change_logged', true), '') = 'on' then
    return null;
  end if;
  if tg_op = 'INSERT' then
    -- Toda cuenta nueva nace alumno (handle_new_user) y eso no es un cambio de rol
    if new.role = 'student' then
      return null;
    end if;
    v_old := null;
  else
    if new.role is not distinct from old.role then
      return null;
    end if;
    v_old := old.role;
  end if;
  -- changed_by es una llave foránea a auth.users. Una sesión que ya no existe se guarda como nula
  if v_actor is not null and not exists (select 1 from auth.users u where u.id = v_actor) then
    v_actor := null;
  end if;
  insert into public.role_audit (user_id, old_role, new_role, changed_by, origin)
    values (new.user_id, v_old, new.role, v_actor, 'direct');
  return null;
end;
$$;
revoke all on function public.user_roles_audit_direct() from public, anon, authenticated, service_role;

drop trigger if exists user_roles_audit_direct on public.user_roles;
create trigger user_roles_audit_direct after insert or update of role on public.user_roles
  for each row execute function public.user_roles_audit_direct();

-- ===================================================================== La bitácora de la persona con el origen
create or replace function public.admin_person_log(p_user uuid, p_limit integer default 50)
returns table (
  at timestamptz,
  source text,
  action text,
  actor_alias text,
  detail jsonb,
  note text
)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
declare
  v_limit integer := least(greatest(coalesce(p_limit, 50), 1), 200);
begin
  perform public.course_admin_gate();
  return query
    select x.at, x.source, x.action, pr.alias, x.detail, x.note
    from (
      select ra.changed_at as at, 'role'::text as source, 'role_changed'::text as action, ra.changed_by as actor,
        jsonb_build_object('old_role', ra.old_role::text, 'new_role', ra.new_role::text,
          'origin', ra.origin) as detail,
        null::text as note, ra.id as ord
      from public.role_audit ra
      where ra.user_id = p_user
      union all
      select pl.at, 'promoter'::text, pl.action, pl.actor,
        jsonb_build_object('direct_pct', pl.direct_pct, 'second_pct', pl.second_pct),
        pl.note, pl.id
      from public.promoter_log pl
      where pl.user_id = p_user
      union all
      select ac.created_at, 'course'::text, ac.action, ac.actor_id,
        case
          when ac.action = 'subject_instructor_set'
            then jsonb_strip_nulls(jsonb_build_object('subject_title', s.title))
          else ac.detail - 'before' - 'after'
        end,
        null::text, ac.id
      from public.admin_course_actions ac
      left join public.subjects s on s.id::text = ac.target_id and ac.action = 'subject_instructor_set'
      where ac.target_user = p_user and ac.action <> 'instructor_role_set'
    ) x
    left join public.profiles pr on pr.id = x.actor
    order by x.at desc, x.source, x.ord desc
    limit v_limit;
end;
$$;

revoke all on function public.admin_person_log(uuid, integer) from public, anon, authenticated, service_role;
grant execute on function public.admin_person_log(uuid, integer) to authenticated;

