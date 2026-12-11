-- Hasta cuándo tiene acceso el alumno por cada compra pagada (hallazgo de la auditoría del alumno).
--
-- Qué agrega
--   - my_order_access(). Un renglón por cada orden propia que dio un acceso, con order_id, el inicio y el fin de ese
--     acceso (access_grants.starts_at y ends_at) y active, que es true mientras el acceso no se haya quitado y esté
--     dentro de su vigencia. Con sesión y desde el dispositivo activo, como my_orders. Solo lee las órdenes y los accesos
--     de quien llama. No trae la razón de un acceso quitado ni quién lo quitó, solo que ya no está activo. Una orden
--     pendiente, vencida o sin acceso no sale. Las compras del carrito (cada orden hija con su acceso) salen igual,
--     porque el acceso se liga a la orden con access_grants.order_id
--
-- Por qué una función nueva y no una columna en my_orders. my_orders se queda como está, así esta migración no
-- redefine ninguna función de otra y no choca con la de carrito y cupones. La pantalla junta los dos resultados por
-- el id de la orden (src/data/catalog/orderAccess.ts)
--
-- No lleva delete ni drop. Es idempotente y no edita las migraciones anteriores. Va después de
-- 20261210000001_course_catalog_access.sql, que crea access_grants y my_orders

create or replace function public.my_order_access()
returns table (order_id uuid, starts_at timestamptz, ends_at timestamptz, active boolean)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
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
    select g.order_id, g.starts_at, g.ends_at,
      (g.revoked_at is null and g.starts_at <= now() and g.ends_at > now())
    from public.access_grants g
    join public.orders o on o.id = g.order_id
    where o.user_id = v_user and g.user_id = v_user and g.order_id is not null
    order by g.created_at desc, g.id
    limit 200;
end;
$$;
revoke all on function public.my_order_access() from public, anon, authenticated, service_role;
grant execute on function public.my_order_access() to authenticated;
