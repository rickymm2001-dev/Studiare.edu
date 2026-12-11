-- Las dos funciones de accesos a mano de F1 con la misma puerta que el panel (revisión de seguridad de pagos,
-- docs/revisiones/seguridad-pagos-2026-12-11.md, hallazgo m0).
--
-- El problema. admin_grant_access y admin_revoke_access (redefinidas en 20261219000001_course_admin.sql) siguen
-- abiertas a authenticated y solo piden is_admin(). admin_grant_access acepta el alcance ai, que el panel no deja dar
-- a mano. La barrera del dispositivo no cambia, porque is_active_device ya contesta true para todo admin
--
-- Qué cambia
--   - las dos piden course_admin_gate (sesión, admin con su segundo factor y dispositivo activo) en lugar de
--     is_admin(). Un alumno sigue recibiendo 42501
--   - admin_grant_access rechaza el alcance ai con 22023
-- Lo demás es igual. Parte de la última definición y conserva los códigos de error de F1 (23502 sin fin, 23514 con el
-- fin en el pasado, más de cinco años o un alcance que no existe), que course_catalog_access_test.sql fija. Misma firma
-- y mismos permisos. No lleva delete ni drop. Es idempotente y no edita las migraciones anteriores. Va después de
-- 20261219000001_course_admin.sql

create or replace function public.admin_grant_access(
  p_user uuid, p_scope text, p_target uuid, p_ends_at timestamptz, p_note text default null
) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.course_admin_gate();
  if p_scope = 'ai' then
    raise exception 'La inteligencia artificial no se da a mano' using errcode = '22023';
  end if;
  return public.course_give_access_core(p_user, p_scope, p_target, p_ends_at, p_note);
end;
$$;

create or replace function public.admin_revoke_access(p_grant uuid) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.course_admin_gate();
  return public.course_revoke_access_core(p_grant, null);
end;
$$;

revoke all on function public.admin_grant_access(uuid, text, uuid, timestamptz, text)
  from public, anon, authenticated, service_role;
grant execute on function public.admin_grant_access(uuid, text, uuid, timestamptz, text) to authenticated;
revoke all on function public.admin_revoke_access(uuid) from public, anon, authenticated, service_role;
grant execute on function public.admin_revoke_access(uuid) to authenticated;
