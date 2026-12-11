-- Las dos funciones de accesos a mano de F1 con la misma puerta que el panel (revisión de seguridad de pagos,
-- docs/revisiones/seguridad-pagos-2026-12-11.md, hallazgo m0).
--
-- El problema. admin_grant_access y admin_revoke_access (redefinidas en 20261219000001_course_admin.sql) siguen
-- abiertas a authenticated y solo piden is_admin(). admin_grant_access no valida el alcance (acepta ai, que el panel no
-- deja dar a mano) ni que el fin esté en el futuro. La barrera del dispositivo no cambia, porque is_active_device ya
-- contesta true para todo admin
--
-- Qué cambia
--   - admin_grant_access delega en admin_give_course_access, el del panel, con course_admin_gate (sesión, admin con
--     su segundo factor y dispositivo activo), la lista cerrada de alcances, el fin en el futuro, el tope de cinco
--     años, la nota y que el destino exista y esté publicado
--   - admin_revoke_access pide course_admin_gate antes de quitar. Lo demás es igual
-- Misma firma y mismos permisos que ya tenían. No lleva delete ni drop. Es idempotente y no edita las migraciones
-- anteriores. Va después de 20261219000001_course_admin.sql

create or replace function public.admin_grant_access(
  p_user uuid, p_scope text, p_target uuid, p_ends_at timestamptz, p_note text default null
) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  return public.admin_give_course_access(p_user, p_scope, p_target, p_ends_at, p_note);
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
