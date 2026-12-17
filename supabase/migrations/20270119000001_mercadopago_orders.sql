-- El carrito de cursos con Mercado Pago pasa de Preferences a la API de Orders (17 de diciembre de 2026). Mercado Pago
-- avisa en su panel que Preferences se descontinuará y Checkout Pro con Orders ofrece en México tarjeta, SPEI, OXXO,
-- Paycash, pago en bancos y saldo. La compra guarda el id de la order (ORD y letras o números) como su sesión y como su
-- cobro. Lo único que cambia en la base es que attach_cart_session acepte ese id en una compra de Mercado Pago. Las
-- preferencias de antes se siguen aceptando, para no romper una compra que ya tenga una ligada. El resto de funciones
-- (settle_course_checkout, reverse_course_checkout, close_cart_for_session) no revisa la forma del id
create or replace function public.attach_cart_session(p_checkout uuid, p_session text, p_expires_at timestamptz)
returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_rows integer;
  v_provider text;
  v_stripe constant text := '^cs_[A-Za-z0-9_]{1,250}$';
  v_mercadopago constant text := '^([0-9]{1,30}-[A-Za-z0-9-]{1,220}|ORD[A-Za-z0-9]{4,60})$';
begin
  if p_session is null or (p_session !~ v_stripe and p_session !~ v_mercadopago) then
    raise exception 'La sesión de pago no es válida' using errcode = '22023';
  end if;
  select c.provider into v_provider from public.course_checkouts c where c.id = p_checkout for update;
  if not found then
    raise exception 'La compra no existe' using errcode = '22023';
  end if;
  if (v_provider = 'stripe' and p_session !~ v_stripe)
     or (v_provider = 'mercadopago' and p_session !~ v_mercadopago) then
    raise exception 'La sesión de pago no es válida' using errcode = '22023';
  end if;
  update public.course_checkouts
    set checkout_session_id = p_session, expires_at = coalesce(p_expires_at, expires_at)
    where id = p_checkout and status = 'pending'
      and (checkout_session_id is null or checkout_session_id = p_session);
  get diagnostics v_rows = row_count;
  if v_rows > 0 and p_expires_at is not null then
    update public.orders set expires_at = p_expires_at where checkout_id = p_checkout and status = 'pending';
  end if;
  return v_rows > 0;
end;
$$;
