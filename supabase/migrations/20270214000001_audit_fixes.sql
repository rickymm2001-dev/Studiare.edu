-- Arreglos de la auditoría del 28 de diciembre de 2026 que piden cambio en la base. No borra ni reescribe datos, y las
-- funciones conservan su firma y sus permisos, así que la página de antes sigue igual con esta migración
--
-- Qué cambia
--   1. quote_course_cart cuenta como disponibles los créditos apartados por una compra en espera que se va a reemplazar.
--      Quien abría el pago con créditos y luego cambiaba su carrito leía que tenía 0, y podía pagar de más. Una compra
--      en espera de otros cursos no se cierra al abrir esta, así que sus créditos siguen apartados
--   2. profiles con tope de tamaño en settings y time_zone, que cada alumno escribe en su propia fila
--   3. Un alumno no puede llamarse como el equipo (Studiare, soporte, administrador) en reseñas y grupos
--   4. admin_panel_flags suma courseDeletion, porque su migración (20270208000001) ya está aplicada
--
-- Deshacer
--   Volver a crear quote_course_cart con el texto de 20270204000001 y admin_panel_flags con el de 20270205000001.
--   drop trigger profile_alias_guard on public.profiles; drop function public.profile_alias_guard();
--   alter table public.profiles drop constraint profiles_settings_size, drop constraint profiles_time_zone_size;

-- ===================================================================== 1. La cotización con créditos apartados
create or replace function public.quote_course_cart(
  p_products uuid[], p_coupon text default null, p_use_credits boolean default null
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user uuid := auth.uid();
  v_extra jsonb;
  v_base jsonb;
  v_with jsonb;
  v_held public.course_checkouts%rowtype;
  v_replaced uuid;
  v_coupon_held uuid;
  v_result jsonb;
begin
  if v_user is null then
    raise exception 'Hace falta iniciar sesión' using errcode = '28000';
  end if;
  if not public.is_active_device() then
    raise exception 'Este dispositivo no es el activo de la cuenta' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('course-order:' || v_user::text, 0));
  v_extra := jsonb_build_object('oxxo_max_mxn', public.course_cart_settings() -> 'oxxoMaxMxn');
  if nullif(btrim(coalesce(p_coupon, '')), '') is not null and public.coupon_guess_blocked(v_user) then
    return jsonb_build_object('ok', false, 'reason', 'coupon_invalid', 'coupon_reason', 'too_many_attempts') || v_extra;
  end if;
  -- Lo nuevo. La compra en espera del alumno que tiene apartado este cupón no cuenta como un uso, porque al pagar se
  -- reusa o se cierra. Antes, quien abría el pago y regresaba leía que ya había usado su cupón
  if nullif(btrim(coalesce(p_coupon, '')), '') is not null then
    select c.id into v_coupon_held from public.course_checkouts c
      join public.coupons k on k.id = c.coupon_id
      where c.user_id = v_user and c.status = 'pending' and k.code = upper(btrim(p_coupon))
      order by c.created_at desc limit 1;
  end if;
  v_base := public.coupon_student_answer(v_user,
    public.course_cart_lines(v_user, p_products, p_coupon, v_coupon_held));
  -- Lo nuevo. Un total debajo del mínimo sigue adelante, porque los créditos podrían cubrirlo todo
  if ((v_base ->> 'ok')::boolean is not true and not v_base ? 'priced') or not public.billing_flag('referralRewards')
     or public.credit_settings() is null then
    return (v_base - 'priced') || v_extra;
  end if;
  -- La compra en espera de estos mismos cursos con créditos. Lo que apartó cuenta como disponible, y si ya tiene su
  -- página de pago abierta con el mismo cupón se cotiza con los mismos créditos, porque ese total ya está fijo allá.
  -- Con otro cupón es otra compra, y al abrirla la de antes se cierra y regresa lo que apartó
  select c.* into v_held from public.course_checkouts c
    where c.user_id = v_user and c.status = 'pending' and c.credits_total_mxn > 0
      and array(select o.product_id from public.orders o where o.checkout_id = c.id order by 1)
        = array(select x from unnest(p_products) as x order by 1)
    order by c.created_at desc limit 1;
  -- Lo nuevo. Sin compra de estos mismos cursos, la que está en espera y se traslapa con ellos. Al abrir esta se cierra y
  -- regresa lo que apartó, así que esos créditos también cuentan. Antes se leía que no quedaba ninguno
  if v_held.id is null then
    select c.id into v_replaced from public.course_checkouts c
      where c.user_id = v_user and c.status = 'pending' and c.credits_total_mxn > 0
        and exists (
          select 1 from public.orders o, unnest(p_products) as x(pid)
          where o.checkout_id = c.id and o.status = 'pending' and public.course_products_overlap(x.pid, o.product_id))
      order by c.created_at desc limit 1;
  end if;
  v_with := public.credit_apply_to_lines(v_user, v_base, coalesce(v_held.id, v_replaced),
    case when v_held.checkout_session_id is not null and v_held.coupon_id is not distinct from
        coalesce(v_base ->> 'coupon_id', v_base -> 'priced' ->> 'coupon_id')::uuid
      then v_held.credits_total_mxn end);
  v_result := case when coalesce(p_use_credits, v_held.id is not null) then v_with else v_base end;
  -- limited_by_min dice que cabían más créditos y se frenaron para que lo que falta por pagar llegue al mínimo
  return (v_result - 'priced' - 'credits_limited')
    || v_extra || jsonb_build_object('credits', jsonb_build_object(
      'available_mxn', public.credit_available(v_user, coalesce(v_held.id, v_replaced)),
      'usable_mxn', coalesce((v_with ->> 'credits_total_mxn')::numeric, 0),
      'max_share_percent', public.credit_settings() -> 'maxSharePercent',
      'limited_by_min', coalesce((v_with ->> 'credits_limited')::boolean, false),
      'min_charge_mxn', public.course_cart_settings() -> 'minChargeMxn'));
end;
$$;

-- ===================================================================== 2. Topes de tamaño
alter table public.profiles drop constraint if exists profiles_settings_size;
alter table public.profiles add constraint profiles_settings_size
  check (octet_length(settings::text) <= 32768);
alter table public.profiles drop constraint if exists profiles_time_zone_size;
alter table public.profiles add constraint profiles_time_zone_size check (char_length(time_zone) <= 64);

-- ===================================================================== 3. Nombres del equipo
-- El alta crea el perfil sin sesión, con el alias que mandó el formulario. Ahí no se rechaza, porque tiraría el alta
-- entera. Se deja el alias de siempre, Alumno
create or replace function public.profile_alias_guard() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.alias !~* '(studiare|soporte|administrador)' then
    return new;
  end if;
  if tg_op = 'UPDATE' then
    if new.alias is not distinct from old.alias or auth.uid() is null then
      return new;
    end if;
  elsif auth.uid() is null then
    new.alias := 'Alumno';
    return new;
  elsif exists (select 1 from public.profiles p where p.id = new.id and p.alias = new.alias) then
    -- Guardar encima de su propia fila sin cambiar el alias
    return new;
  end if;
  if public.is_admin() then
    return new;
  end if;
  raise exception 'Ese nombre está reservado para el equipo de Studiare' using errcode = '22023';
end;
$$;
revoke all on function public.profile_alias_guard() from public, anon, authenticated, service_role;
drop trigger if exists profile_alias_guard on public.profiles;
create trigger profile_alias_guard before insert or update of alias on public.profiles
  for each row execute function public.profile_alias_guard();

-- ===================================================================== 4. Las banderas que el panel cambia
-- La lista de 20270205000001_student_dates.sql más courseDeletion. La página tiene la misma lista y una prueba las compara
create or replace function public.admin_panel_flags() returns text[]
language sql immutable set search_path = public, pg_temp as $$
  select array[
    'googleSignIn', 'appleSignIn', 'guidedTour', 'emailReminders', 'deckCatalogCloud', 'productAnalytics',
    'errorMonitoring', 'courseArea', 'inviteArea', 'referralRewards', 'courseReviews', 'courseBooking',
    'courseSupport', 'coursePlans', 'courseCart', 'courseMercadoPago', 'courseWallets', 'instructorProfiles',
    'lessonTranscript', 'partialExam', 'blog', 'courseWaitlist', 'alumniReviews', 'fileCards', 'landingInstructors',
    'studentDates', 'courseDeletion'
  ]::text[]
$$;
