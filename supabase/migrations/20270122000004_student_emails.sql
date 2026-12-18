-- Los correos que la plataforma le promete al alumno y que no existían (auditoría de correos del 18 de diciembre de 2026).
--
-- El problema
--   - Una solicitud de devolución se aprobaba o se rechazaba y el alumno no se enteraba. Tampoco cuando el dinero ya se
--     había devuelto y su acceso terminaba
--   - Quien se registró antes de que abriera un curso nunca recibía el aviso de que ya abrió, que el correo de su código
--     le prometía
--   - Un acceso dado a mano desde el panel no avisaba a nadie
--   - La plantilla de la ficha vencida (course_payment_expired) existía, pero ninguna migración la encolaba ni sembraba
--     su tipo
--   - Un correo cuyo cierre fallaba cinco veces se quedaba en la cola para siempre, sin verse en ningún lado, y un aviso
--     de ficha pendiente podía salir con la ficha ya vencida o la compra ya cerrada
--
-- Qué agrega
--   - Cinco tipos en email_kinds. course_refund_resolved, course_refund_done, waitlist_course_open,
--     course_access_granted y course_payment_expired
--   - email_delivery_state(tipo). Dice off, paused u on leyendo el ajuste email_delivery. Con el envío apagado estos
--     correos no se encolan. Con su tipo en pausa se encolan y esperan en la cola (claim_email_batch no toma un tipo en
--     pausa), y salen al reanudar
--   - E1. course_refund_request_email, un disparador AFTER UPDATE en course_refund_requests. Cuando una solicitud pasa
--     de requested a approved o a rejected deja course_refund_resolved, una vez por solicitud y por decisión
--     (course_refund_resolved:<solicitud>:<decisión>). El rechazo lleva el motivo que escribió el admin, el mismo que el
--     alumno ya ve en Mis compras. course_order_reversal_email, un disparador AFTER INSERT en course_order_reversals. Una
--     orden revertida por devolución (nunca por contracargo) deja course_refund_done, una vez por orden
--     (course_refund_done:<orden>), y como hay una solicitud por orden, una vez por solicitud. Los dos atrapan cualquier
--     error, así que un correo que no se pudo encolar nunca deshace la resolución ni la reversa. No se redefine ninguna
--     función de devoluciones
--   - E2. course_waitlist.open_notice_at, cuándo se le avisó a ese registro que su curso ya abrió.
--     admin_upcoming_open_preview(curso próximo) dice a cuántos les llegaría, a cuántos ya se les avisó, cuántos llevan
--     código y si el cupón de ese código existe y está vigente. admin_notify_upcoming_open(curso próximo, slug del curso
--     abierto) encola waitlist_course_open a los registros de ESE curso próximo que no lo han recibido, uno por registro
--     (waitlist_course_open:<registro>), marca open_notice_at, deja un renglón upcoming_open_notified en la bitácora y
--     devuelve cuántos encoló. Se niega si el envío está apagado, si el curso abierto no está publicado o si hay que
--     mandar un código cuyo cupón todavía no existe
--   - E3. admin_notify_course_access(acceso). Encola course_access_granted para un acceso dado a mano que sigue vigente,
--     una vez por acceso (course_access_granted:<acceso>), y deja un renglón access_email_sent. admin_give_course_access
--     no cambia, la página llama a esta después de dar el acceso y solo si el admin marcó la casilla
--   - E4. order_payment_expired_email, un disparador AFTER UPDATE OF status en orders. Cuando una orden pendiente de
--     OXXO o SPEI se cierra como failed (Stripe avisó que la ficha venció sin pago) o como expired con su aviso de pago
--     pendiente ya encolado (la ficha sí había salido), deja course_payment_expired, una vez por compra
--     (course_payment_expired:<orden> o course_payment_expired:checkout:<compra> si es del carrito). No toca ningún
--     webhook ni ninguna función de pago. Una compra de Mercado Pago no entra, su forma de pago no es oxxo ni spei
--   - E5. claim_email_batch (redefinida, misma firma). Es el cuerpo de 20261029000001_email_reminders.sql, la última
--     migración que la define, más tres cosas. Un correo en queued que ya gastó sus cinco intentos pasa a failed, para
--     que salga en Correos fallidos y se pueda volver a intentar. Un course_payment_pending se salta (stale) si su ficha
--     ya venció o si su orden o su compra ya no está pendiente. Un course_payment_expired se salta si lleva más de 7 días
--     en la cola
--
-- Reglas
--   - Al correo nunca viajan datos de otra persona. La cola lleva el título de lo comprado, fechas, la vía de la
--     devolución y, en el rechazo, el motivo del admin sin arrobas. Ningún correo, nombre ni referencia bancaria
--   - Ningún monto está escrito aquí. El de la ficha vencida sale de la orden o de la compra, como en el aviso de pago
--     pendiente
--   - admin_course_actions sigue siendo solo de agregar. Se suman dos tipos al CHECK sin reemplazar la lista
--   - Las tres funciones del panel piden course_admin_gate (sesión, admin y dispositivo activo). Un alumno o un instructor
--     reciben 42501 y sin sesión 28000
--   - El aviso de apertura respeta la lista de espera. Va solo a quien aceptó recibir correos de ese curso (consent_at es
--     obligatorio al registrarse), una baja borra el registro y con él su correo pendiente, y no va a quien después de
--     registrarse se negó a las finalidades secundarias en el aviso de privacidad de su cuenta (marketing_opt_out)
--
-- Lo que hay que saber
--   - Aplicarla no manda ni encola ningún correo. Desde ese momento, con email_delivery prendido, cada resolución,
--     devolución y ficha vencida deja su correo en la cola, y send-emails lo manda en su siguiente vuelta. Los avisos de
--     apertura y de acceso solo salen cuando el admin los pide y confirma
--   - send-emails tiene que estar publicada con las plantillas nuevas ANTES de aplicar esta migración. Una función vieja
--     salta un tipo que no conoce (unknown_kind) y ese correo ya no sale
--   - Va después de 20261029000001 en la lista de las que se repiten en las pruebas, porque esa al repetirse regresa
--     claim_email_batch a su versión anterior
--
-- Es idempotente. Sin datos, sin drop de tablas ni delete. Tiene drop trigger if exists y drop constraint para reponer
-- lo suyo. No edita las migraciones anteriores

-- ===================================================================== Tipos de correo
insert into public.email_kinds (kind, description) values
  ('course_refund_resolved', 'Solicitud de devolución aprobada o rechazada, al alumno'),
  ('course_refund_done', 'Devolución hecha y acceso terminado, al alumno'),
  ('waitlist_course_open', 'El curso del registro anticipado ya abrió, a quien se registró'),
  ('course_access_granted', 'Acceso dado a mano por el equipo, al alumno'),
  ('course_payment_expired', 'Ficha de OXXO o SPEI vencida sin pago, al alumno')
  on conflict (kind) do nothing;

-- ===================================================================== Columna
alter table public.course_waitlist add column if not exists open_notice_at timestamptz;

-- ===================================================================== Bitácora del admin
-- Se suman los tipos nuevos a los que ya existan en el CHECK, sin reemplazar la lista. Va antes de las funciones que
-- los escriben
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
    from unnest(v_current || array['upcoming_open_notified', 'access_email_sent']) as x;
  alter table public.admin_course_actions drop constraint if exists admin_course_actions_action_check;
  execute format(
    'alter table public.admin_course_actions add constraint admin_course_actions_action_check check (action in (%s))',
    (select string_agg(quote_literal(x), ', ') from unnest(v_all) as x)
  );
end $$;

-- ===================================================================== Estado del envío
-- off si el envío de correos está apagado, paused si ese tipo está en pausa y on en otro caso. Los correos de esta
-- migración no se encolan con off. Con paused se encolan y esperan, porque claim_email_batch no toma un tipo en pausa
create or replace function public.email_delivery_state(p_kind text) returns text
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_value jsonb;
begin
  select value into v_value from public.platform_settings where key = 'email_delivery';
  if v_value is null or v_value -> 'enabled' is distinct from 'true'::jsonb then
    return 'off';
  end if;
  if jsonb_typeof(v_value -> 'paused') = 'array' and (v_value -> 'paused') ? p_kind then
    return 'paused';
  end if;
  return 'on';
end;
$$;

-- ===================================================================== E1. Solicitud resuelta
-- Corre después de cambiar una solicitud. Solo hace algo cuando pasa de requested a approved o a rejected, que es la
-- decisión del admin. Una solicitud que vuelve de refunding a approved por un fallo de Stripe no avisa otra vez. Atrapa
-- cualquier error. El correo es de cortesía y nunca puede deshacer la resolución
create or replace function public.course_refund_request_email() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_title text;
  v_method text;
  v_route text;
  v_note text;
begin
  begin
    if old.status <> 'requested' or new.status not in ('approved', 'rejected') then
      return null;
    end if;
    if public.email_delivery_state('course_refund_resolved') = 'off' then
      return null;
    end if;
    v_title := public.course_email_title(new.order_id);
    if v_title = '' then
      raise warning 'No se encoló el correo de la solicitud de devolución % porque su orden no tiene título', new.id;
      return null;
    end if;
    if new.status = 'approved' then
      select o.method into v_method from public.orders o where o.id = new.order_id;
      v_route := case
        when new.payout = 'transfer' and v_method = 'mercadopago' then 'mercadopago'
        when new.payout = 'transfer' then 'transfer'
        when v_method = 'card' then 'card'
        else 'original' end;
    else
      -- El motivo que escribió el admin, en una línea y sin arrobas (la cola no acepta ninguna)
      v_note := nullif(left(btrim(regexp_replace(
        replace(coalesce(new.resolution_note, ''), '@', ' (arroba) '), '\s+', ' ', 'g')), 500), '');
    end if;
    perform public.enqueue_email(
      new.user_id, null, 'course_refund_resolved',
      'course_refund_resolved:' || new.id::text || ':' || new.status,
      jsonb_strip_nulls(jsonb_build_object(
        'title', v_title, 'decision', new.status, 'route', v_route, 'note', v_note)));
  exception when others then
    raise warning 'No se encoló el correo de la solicitud de devolución % (%)', new.id, sqlstate;
  end;
  return null;
end;
$$;

drop trigger if exists course_refund_requests_email on public.course_refund_requests;
create trigger course_refund_requests_email after update of status on public.course_refund_requests
  for each row execute function public.course_refund_request_email();

-- ===================================================================== E1. Devolución hecha
-- Corre después de anotar la reversa de una orden, que pasa una sola vez por orden (order_reversed_effects,
-- 20261221000001). Solo con una devolución, nunca con un contracargo. La vía por la que regresa el dinero sale de la
-- solicitud (si el admin registró una transferencia) o de la forma de pago de la orden. Atrapa cualquier error. El
-- correo nunca puede deshacer la reversa
create or replace function public.course_order_reversal_email() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user uuid;
  v_method text;
  v_title text;
  v_by_transfer boolean;
begin
  begin
    if new.reason <> 'refund' then
      return null;
    end if;
    if public.email_delivery_state('course_refund_done') = 'off' then
      return null;
    end if;
    select o.user_id, o.method into v_user, v_method from public.orders o where o.id = new.order_id;
    if v_user is null then
      return null;
    end if;
    v_title := public.course_email_title(new.order_id);
    if v_title = '' then
      raise warning 'No se encoló el correo de la devolución de la orden % porque no tiene título', new.order_id;
      return null;
    end if;
    v_by_transfer := exists (
      select 1 from public.course_refund_requests q
      where q.order_id = new.order_id and q.payout = 'transfer' and q.transferred_at is not null);
    perform public.enqueue_email(
      v_user, null, 'course_refund_done', 'course_refund_done:' || new.order_id::text,
      jsonb_build_object('title', v_title, 'route', case
        when v_method = 'mercadopago' then 'mercadopago'
        when v_by_transfer then 'transfer'
        when v_method = 'card' then 'card'
        else 'original' end));
  exception when others then
    raise warning 'No se encoló el correo de la devolución de la orden % (%)', new.order_id, sqlstate;
  end;
  return null;
end;
$$;

drop trigger if exists course_order_reversals_email on public.course_order_reversals;
create trigger course_order_reversals_email after insert on public.course_order_reversals
  for each row execute function public.course_order_reversal_email();

-- ===================================================================== E4. Ficha vencida
-- Corre después de cambiar el estado de una orden. Solo hace algo cuando una orden pendiente de OXXO o SPEI se cierra
-- sin pago y su ficha sí había salido. failed es el aviso de Stripe de que la ficha venció
-- (checkout.session.async_payment_failed). expired cuenta solo si el aviso de pago pendiente de esa compra está en la
-- cola, porque una sesión que vence antes de dar la ficha también cierra como expired y ahí no hay ficha que avisar.
-- Una compra del carrito cierra todas sus órdenes hijas y la clave del correo es la de la compra, así que sale uno
-- solo. Atrapa cualquier error. El correo nunca puede deshacer el cierre de la orden
create or replace function public.order_payment_expired_email() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_checkout public.course_checkouts%rowtype;
  v_title text;
begin
  begin
    if old.status <> 'pending' or new.status not in ('expired', 'failed') then
      return null;
    end if;
    if new.checkout_id is null and (new.method is null or new.method not in ('oxxo', 'spei')) then
      return null;
    end if;
    if public.email_delivery_state('course_payment_expired') = 'off' then
      return null;
    end if;
    if new.checkout_id is not null then
      select * into v_checkout from public.course_checkouts c where c.id = new.checkout_id;
      -- La compra entera tiene que haber cerrado sin pago. course_cart_close la cierra antes que a sus hijas
      if not found or v_checkout.status not in ('expired', 'failed') or v_checkout.method not in ('oxxo', 'spei') then
        return null;
      end if;
      if new.status <> 'failed' and not exists (
        select 1 from public.email_outbox o
        where o.dedupe_key = 'course_payment_pending:checkout:' || new.checkout_id::text
      ) then
        return null;
      end if;
      v_title := public.course_cart_title(new.checkout_id);
      if v_title = '' then
        return null;
      end if;
      perform public.enqueue_email(
        new.user_id, null, 'course_payment_expired',
        'course_payment_expired:checkout:' || new.checkout_id::text,
        jsonb_build_object('checkoutId', new.checkout_id, 'title', v_title,
          'amountMxn', v_checkout.charged_total_mxn, 'method', v_checkout.method, 'expiredAt', now()));
    else
      if new.status <> 'failed' and not exists (
        select 1 from public.email_outbox o
        where o.dedupe_key = 'course_payment_pending:' || new.id::text
      ) then
        return null;
      end if;
      v_title := public.course_email_title(new.id);
      if v_title = '' then
        return null;
      end if;
      perform public.enqueue_email(
        new.user_id, null, 'course_payment_expired', 'course_payment_expired:' || new.id::text,
        jsonb_build_object('orderId', new.id, 'title', v_title, 'amountMxn', new.charged_mxn,
          'method', new.method, 'expiredAt', now()));
    end if;
  exception when others then
    raise warning 'No se encoló el correo de pago vencido de la orden % (%)', new.id, sqlstate;
  end;
  return null;
end;
$$;

drop trigger if exists orders_payment_expired_email on public.orders;
create trigger orders_payment_expired_email after update of status on public.orders
  for each row execute function public.order_payment_expired_email();

-- ===================================================================== E2. Aviso de apertura
-- Los registros de un curso próximo a los que todavía no se les avisa que abrió. Quedan fuera los ya avisados y quien,
-- después de registrarse, se negó a las finalidades secundarias en el aviso de privacidad de su cuenta (la de su
-- registro, o la que tenga ese mismo correo). with_code dice si su correo lleva el código, que es cuando el curso tiene
-- código y a ese registro se le prometió descuento. Ayuda interna
create or replace function public.upcoming_open_pending(p_upcoming uuid)
returns table (waitlist_id uuid, with_code boolean, discount_pct integer)
language sql stable security definer set search_path = public, pg_temp as $$
  select w.id, c.early_code is not null and w.discount_pct between 1 and 99, w.discount_pct
  from public.course_waitlist w
  join public.upcoming_courses c on c.id = w.upcoming_course_id
  where w.upcoming_course_id = p_upcoming
    and w.open_notice_at is null
    and not coalesce((
      select pa.marketing_opt_out and pa.accepted_at > w.consent_at
      from public.privacy_acceptances pa
      where pa.user_id = coalesce(w.user_id,
        (select u.id from auth.users u where lower(u.email) = w.email_norm order by u.created_at limit 1))
      order by pa.accepted_at desc, pa.id desc limit 1), false)
  order by w.created_at, w.id
$$;

-- Si el cupón de un código existe y hoy se puede usar. El cupón se crea al abrir el curso, con admin_create_coupon
create or replace function public.upcoming_coupon_ready(p_code text) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select p_code is not null and exists (
    select 1 from public.coupons k
    where k.code = p_code and k.active and k.valid_from <= now()
      and (k.valid_until is null or k.valid_until > now()))
$$;

-- Lo que el admin ve antes de avisar. Cuántos registros tiene el curso próximo, a cuántos ya se les avisó, a cuántos
-- les llegaría ahora, cuántos de esos llevan código, cuántos quedan fuera por su baja, el código y si su cupón ya
-- existe, el estado del envío y los cursos publicados entre los que se elige el que abrió (suggested es el que tiene el
-- mismo slug, si lo hay). Sin nombres ni correos. No escribe nada
create or replace function public.admin_upcoming_open_preview(p_upcoming uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  c public.upcoming_courses%rowtype;
  v_total integer;
  v_already integer;
  v_pending integer;
  v_with_code integer;
begin
  perform public.course_admin_gate();
  select * into c from public.upcoming_courses u where u.id = p_upcoming and u.removed_at is null;
  if not found then
    raise exception 'Ese curso no existe o ya se eliminó' using errcode = '22023';
  end if;
  select count(*), count(*) filter (where w.open_notice_at is not null) into v_total, v_already
    from public.course_waitlist w where w.upcoming_course_id = p_upcoming;
  select count(*), count(*) filter (where p.with_code) into v_pending, v_with_code
    from public.upcoming_open_pending(p_upcoming) p;
  return jsonb_build_object(
    'total', v_total,
    'already', v_already,
    'pending', v_pending,
    'with_code', v_with_code,
    'opted_out', greatest(v_total - v_already - v_pending, 0),
    'coupon_code', c.early_code,
    'coupon_ready', public.upcoming_coupon_ready(c.early_code),
    'delivery', public.email_delivery_state('waitlist_course_open'),
    'suggested', (select s.slug from public.subjects s where s.slug = c.slug and s.status = 'published'),
    'subjects', coalesce((
      select jsonb_agg(jsonb_build_object('slug', s.slug, 'title', s.title) order by s.position, s.title, s.id)
      from public.subjects s where s.status = 'published'), '[]'::jsonb));
end;
$$;

-- Avisa que el curso ya abrió a los registros de UN curso próximo que no lo han recibido. p_subject_slug es el curso
-- publicado al que lleva el botón del correo. Cada registro recibe el aviso una sola vez. La marca open_notice_at y la
-- clave del correo lo cuidan, así que repetir la llamada no manda nada dos veces. Devuelve ok y cuántos encoló. Con ok
-- falso trae reason. subject_not_published, delivery_off (el envío de correos está apagado) o coupon_missing (hay
-- registros con código y su cupón no existe, no está activo o no está vigente). La cola no guarda la dirección de
-- nadie, solo a qué registro va, y el nombre que la persona escribió no viaja al correo
create or replace function public.admin_notify_upcoming_open(p_upcoming uuid, p_subject_slug text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c public.upcoming_courses%rowtype;
  v_slug text;
  v_with_code integer;
  v_rows integer;
  v_queued integer := 0;
  v_coded integer := 0;
  r record;
begin
  perform public.course_admin_gate();
  select * into c from public.upcoming_courses u where u.id = p_upcoming and u.removed_at is null for update;
  if not found then
    raise exception 'Ese curso no existe o ya se eliminó' using errcode = '22023';
  end if;
  select s.slug into v_slug from public.subjects s
    where s.slug = lower(btrim(coalesce(p_subject_slug, ''))) and s.status = 'published';
  if v_slug is null then
    return jsonb_build_object('ok', false, 'reason', 'subject_not_published');
  end if;
  if public.email_delivery_state('waitlist_course_open') = 'off' then
    return jsonb_build_object('ok', false, 'reason', 'delivery_off');
  end if;
  select count(*) filter (where p.with_code) into v_with_code from public.upcoming_open_pending(p_upcoming) p;
  if v_with_code > 0 and not public.upcoming_coupon_ready(c.early_code) then
    return jsonb_build_object('ok', false, 'reason', 'coupon_missing');
  end if;

  for r in select p.waitlist_id, p.with_code, p.discount_pct from public.upcoming_open_pending(p_upcoming) p loop
    insert into public.email_outbox (recipient_waitlist, kind, dedupe_key, data)
      values (
        r.waitlist_id, 'waitlist_course_open', 'waitlist_course_open:' || r.waitlist_id::text,
        jsonb_strip_nulls(jsonb_build_object(
          'title', btrim(regexp_replace(replace(c.title, '@', ' '), '\s+', ' ', 'g')),
          'slug', v_slug,
          'code', case when r.with_code then c.early_code end,
          'discountPct', case when r.with_code then r.discount_pct end)))
      on conflict (dedupe_key) do nothing;
    get diagnostics v_rows = row_count;
    update public.course_waitlist w set open_notice_at = now() where w.id = r.waitlist_id;
    v_queued := v_queued + v_rows;
    if v_rows > 0 and r.with_code then
      v_coded := v_coded + 1;
    end if;
  end loop;

  if v_queued > 0 then
    perform public.log_course_action('upcoming_open_notified', null, p_upcoming::text, jsonb_build_object(
      'slug', c.slug, 'title', c.title, 'subject', v_slug, 'queued', v_queued, 'with_code', v_coded));
  end if;
  return jsonb_build_object('ok', true, 'queued', v_queued, 'with_code', v_coded);
end;
$$;

-- ===================================================================== E3. Acceso dado a mano
-- Avisa por correo de UN acceso dado a mano que sigue vigente. Lo llama la página después de admin_give_course_access,
-- solo si el admin marcó la casilla. Una vez por acceso. Devuelve ok. Con ok falso trae reason. not_found, not_manual
-- (el acceso viene de una compra, de un plan o de la migración), not_active (quitado o vencido), not_supported (un
-- alcance sin correo, como el de IA), delivery_off o already_sent. La cola lleva qué se abrió y hasta cuándo, nada más
create or replace function public.admin_notify_course_access(p_grant uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  g public.access_grants%rowtype;
  v_title text;
begin
  perform public.course_admin_gate();
  select * into g from public.access_grants a where a.id = p_grant;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;
  if g.source <> 'manual' then
    return jsonb_build_object('ok', false, 'reason', 'not_manual');
  end if;
  if g.revoked_at is not null or g.ends_at <= now() then
    return jsonb_build_object('ok', false, 'reason', 'not_active');
  end if;
  if g.scope not in ('lesson', 'block', 'subject', 'tools', 'all_courses') then
    return jsonb_build_object('ok', false, 'reason', 'not_supported');
  end if;
  if g.scope in ('lesson', 'block', 'subject') then
    v_title := left(btrim(regexp_replace(replace(coalesce(
      public.course_target_title(g.lesson_id, g.block_id, g.subject_id), ''), '@', ' '), '\s+', ' ', 'g')), 200);
    if v_title = '' then
      return jsonb_build_object('ok', false, 'reason', 'not_supported');
    end if;
  end if;
  if public.email_delivery_state('course_access_granted') = 'off' then
    return jsonb_build_object('ok', false, 'reason', 'delivery_off');
  end if;
  if not public.enqueue_email(
    g.user_id, null, 'course_access_granted', 'course_access_granted:' || g.id::text,
    jsonb_strip_nulls(jsonb_build_object('scope', g.scope, 'title', v_title, 'accessEnd', g.ends_at))
  ) then
    return jsonb_build_object('ok', false, 'reason', 'already_sent');
  end if;
  perform public.log_course_action('access_email_sent', g.user_id, g.id::text,
    jsonb_build_object('scope', g.scope));
  return jsonb_build_object('ok', true);
end;
$$;

-- ===================================================================== E5. Reclamar la cola
-- El cuerpo de 20261029000001_email_reminders.sql, la última migración que la define, más
--   - Un correo en queued con cinco intentos gastados y sin envío en curso pasa a failed. Antes se quedaba en la cola
--     para siempre, porque el reclamo solo toma los de menos de cinco intentos, y no salía en Correos fallidos. Pasa
--     cuando send-emails mandó el correo y la base no pudo cerrarlo. Desde Correos fallidos se puede volver a intentar
--   - Un course_payment_pending se salta si su ficha ya venció (expiresAt) o si su orden o su compra ya no está
--     pendiente, porque ya se pagó, venció o se canceló
--   - Un course_payment_expired se salta si lleva más de 7 días en la cola
create or replace function public.claim_email_batch(p_limit integer default 20)
returns setof public.email_outbox
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_value jsonb;
  v_paused text[] := '{}';
begin
  select value into v_value from public.platform_settings where key = 'email_delivery';
  if v_value is null or v_value -> 'enabled' is distinct from 'true'::jsonb then
    return;
  end if;
  if jsonb_typeof(v_value -> 'paused') = 'array' then
    select coalesce(array_agg(item), '{}') into v_paused from jsonb_array_elements_text(v_value -> 'paused') item;
  end if;

  update public.email_outbox o
    set status = 'failed',
        last_error = coalesce(o.last_error, 'No se pudo confirmar el envío después de cinco intentos')
    where o.status = 'queued' and o.attempts >= 5 and o.send_after <= now();

  update public.email_outbox o
    set status = 'skipped', last_error = 'stale'
    where o.status in ('queued', 'failed') and o.send_after <= now() and o.kind <> all (v_paused)
      and (
        (o.kind = 'daily_review_reminder' and o.created_at < now() - interval '6 hours')
        or (o.kind = 'trial_ending' and public.email_data_time(o.data, 'trialEnd') < now())
        or (o.kind = 'pass_expiring' and public.email_data_time(o.data, 'passEnd') < now())
        or (o.kind = 'course_payment_pending' and (
          public.email_data_time(o.data, 'expiresAt') < now()
          or exists (
            select 1 from public.orders d
            where d.id = public.admin_log_uuid(o.data ->> 'orderId') and d.status <> 'pending')
          or exists (
            select 1 from public.course_checkouts k
            where k.id = public.admin_log_uuid(o.data ->> 'checkoutId') and k.status <> 'pending')))
        or (o.kind = 'course_payment_expired' and o.created_at < now() - interval '7 days')
      );

  return query
    update public.email_outbox o
      set attempts = o.attempts + 1, send_after = now() + interval '10 minutes'
      where o.id in (
        select q.id from public.email_outbox q
        where q.status in ('queued', 'failed') and q.attempts < 5 and q.send_after <= now()
          and q.kind <> all (v_paused)
        order by q.send_after, q.created_at
        limit least(greatest(coalesce(p_limit, 20), 1), 100)
        for update skip locked
      )
      returning o.*;
end;
$$;

-- ===================================================================== Permisos de las funciones
-- Supabase da execute a todos al crear una función. Aquí se cierra. Las ayudas y los disparadores no los ejecuta nadie
-- por la API. Las tres del panel, solo quien tiene sesión, y adentro piden su compuerta. claim_email_batch conserva sus
-- permisos y aquí se repiten para que queden escritos
revoke all on function public.email_delivery_state(text) from public, anon, authenticated, service_role;
revoke all on function public.course_refund_request_email() from public, anon, authenticated, service_role;
revoke all on function public.course_order_reversal_email() from public, anon, authenticated, service_role;
revoke all on function public.order_payment_expired_email() from public, anon, authenticated, service_role;
revoke all on function public.upcoming_open_pending(uuid) from public, anon, authenticated, service_role;
revoke all on function public.upcoming_coupon_ready(text) from public, anon, authenticated, service_role;

revoke all on function public.admin_upcoming_open_preview(uuid) from public, anon, authenticated, service_role;
grant execute on function public.admin_upcoming_open_preview(uuid) to authenticated;
revoke all on function public.admin_notify_upcoming_open(uuid, text) from public, anon, authenticated, service_role;
grant execute on function public.admin_notify_upcoming_open(uuid, text) to authenticated;
revoke all on function public.admin_notify_course_access(uuid) from public, anon, authenticated, service_role;
grant execute on function public.admin_notify_course_access(uuid) to authenticated;

revoke all on function public.claim_email_batch(integer) from public, anon, authenticated, service_role;
grant execute on function public.claim_email_batch(integer) to service_role;
