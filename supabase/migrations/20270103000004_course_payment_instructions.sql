-- La ficha de OXXO y los datos de SPEI de una compra pendiente, para que el alumno los vuelva a ver (hallazgo de la
-- auditoría del alumno).
--
-- El problema. Cuando una compra de curso queda pendiente por OXXO o SPEI, Stripe da el enlace de la ficha o de las
-- instrucciones en el PaymentIntent (next_action), no en la sesión de Checkout, y el servidor no lo guardaba. Si el
-- alumno cierra la página de Stripe y pierde el correo, no hay forma de volver a verlo
--
-- Qué agrega
--   - course_payment_instructions. Una fila por orden con el tipo (oxxo o spei), el enlace de la página alojada por
--     Stripe, la fecha de vencimiento de la ficha si la hay y el cobro. Solo el enlace, nunca el número de la ficha ni la
--     CLABE, que quedan en la página de Stripe. Cerrada a la API (sin permisos ni políticas), la llena el servidor
--   - record_course_payment_instructions(...). La llama la Edge Function del webhook de Stripe con la llave de servicio
--     al llegar payment_intent.requires_action. Valida el enlace (https, dominio de Stripe), que la orden exista, siga
--     pendiente y sea del mismo método. Guarda con upsert, así un aviso repetido no duplica. Contesta true si guardó
--   - my_payment_instructions(). El alumno ve el enlace de sus propias órdenes pendientes, con sesión y dispositivo
--     activo. Una orden pagada, cerrada o con la ficha de OXXO vencida no sale. Los datos de SPEI no vencen
--     mientras la orden siga pendiente
--
-- Campos de la API de Stripe (documentación vigente, revisada el 2026-12-10)
--   - OXXO. payment_intent.next_action.type es oxxo_display_details, con hosted_voucher_url y expires_after.
--     https://docs.stripe.com/payments/oxxo/accept-a-payment?payment-ui=checkout
--   - SPEI. payment_intent.next_action.type es display_bank_transfer_instructions, con hosted_instructions_url.
--     https://docs.stripe.com/payments/bank-transfers/accept-a-payment?payment-ui=direct-api&country=mx
--   - El evento es payment_intent.requires_action, que Stripe manda cuando el PaymentIntent pasa a ese estado
--     https://docs.stripe.com/api/events/types
--
-- No redefine ninguna función existente ni toca orders, así que convive con la migración de carrito y cupones. Una
-- compra del carrito (varias órdenes hijas con un solo cobro) no se cubre aquí. La tabla guarda la orden, y para el
-- carrito basta con otra función de lectura que junte las hijas de una compra. No lleva delete ni drop. Es idempotente
-- y no edita las migraciones anteriores. Va después de 20261214000001_course_checkout.sql

create table if not exists public.course_payment_instructions (
  order_id uuid primary key references public.orders (id) on delete cascade,
  kind text not null check (kind in ('oxxo', 'spei')),
  hosted_url text not null check (
    char_length(hosted_url) between 12 and 2048 and hosted_url ~ '^https://([A-Za-z0-9-]+\.)+stripe\.com/[^[:space:]]*$'),
  expires_at timestamptz,
  payment_intent text check (payment_intent is null or payment_intent ~ '^pi_[A-Za-z0-9_]{5,200}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.course_payment_instructions enable row level security;
revoke all on public.course_payment_instructions from public, anon, authenticated, service_role;

-- ===================================================================== El servidor guarda el enlace
-- Contesta true si guardó, false si la orden ya no está pendiente o es de otro método, y lanza 22023 si algo no es
-- válido o la orden no existe (el webhook no lo reintenta)
create or replace function public.record_course_payment_instructions(
  p_order uuid, p_kind text, p_url text, p_expires_at timestamptz, p_payment_intent text
) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_order public.orders%rowtype;
  v_url text := btrim(coalesce(p_url, ''));
begin
  if p_kind is null or p_kind not in ('oxxo', 'spei') then
    raise exception 'El tipo de ficha no es válido' using errcode = '22023';
  end if;
  if char_length(v_url) not between 12 and 2048 or v_url !~ '^https://([A-Za-z0-9-]+\.)+stripe\.com/[^[:space:]]*$' then
    raise exception 'El enlace de la ficha no es válido' using errcode = '22023';
  end if;
  if p_payment_intent is not null and p_payment_intent !~ '^pi_[A-Za-z0-9_]{5,200}$' then
    raise exception 'El cobro no es válido' using errcode = '22023';
  end if;
  select * into v_order from public.orders o where o.id = p_order for no key update;
  if not found then
    raise exception 'La orden no existe' using errcode = '22023';
  end if;
  if v_order.status <> 'pending' or v_order.method is distinct from p_kind then
    return false;
  end if;
  insert into public.course_payment_instructions (order_id, kind, hosted_url, expires_at, payment_intent)
    values (p_order, p_kind, v_url, p_expires_at, p_payment_intent)
    on conflict (order_id) do update
      set kind = excluded.kind, hosted_url = excluded.hosted_url,
        expires_at = coalesce(excluded.expires_at, public.course_payment_instructions.expires_at),
        payment_intent = coalesce(excluded.payment_intent, public.course_payment_instructions.payment_intent),
        updated_at = now();
  return true;
end;
$$;

-- ===================================================================== El alumno lo ve
create or replace function public.my_payment_instructions()
returns table (order_id uuid, kind text, hosted_url text, expires_at timestamptz)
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
    -- El vencimiento solo cuenta para OXXO. En SPEI Stripe no da fecha, y el de la orden es el de la sesión de
    -- Checkout (un día), que no cierra la orden. Si se usara, los datos de la transferencia se esconderían con la
    -- orden todavía pendiente
    select i.order_id, i.kind, i.hosted_url,
      case when i.kind = 'oxxo' then coalesce(i.expires_at, o.expires_at) end
    from public.course_payment_instructions i
    join public.orders o on o.id = i.order_id
    where o.user_id = v_user and o.status = 'pending'
      and (i.kind <> 'oxxo'
        or coalesce(i.expires_at, o.expires_at) is null
        or coalesce(i.expires_at, o.expires_at) > now())
    order by i.created_at desc, i.order_id
    limit 50;
end;
$$;

-- ===================================================================== Permisos
revoke all on function public.record_course_payment_instructions(uuid, text, text, timestamptz, text)
  from public, anon, authenticated, service_role;
grant execute on function public.record_course_payment_instructions(uuid, text, text, timestamptz, text) to service_role;
revoke all on function public.my_payment_instructions() from public, anon, authenticated, service_role;
grant execute on function public.my_payment_instructions() to authenticated;
