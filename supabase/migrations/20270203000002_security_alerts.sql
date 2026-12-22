-- Que las alertas le lleguen a alguien, y alertas de los cambios delicados (hallazgos M4 y B10 de la auditoría de cierre)
--
-- Las alertas se guardaban en admin_alerts y solo se veían al abrir el panel. Aquí
--   1. Cada alerta nueva encola un correo security_alert, a lo más uno por tipo y por hora. Va a la cuenta que diga el
--      ajuste alert_emails, nunca a un correo escrito en el código. El ajuste nace vacío, así que nada sale hasta que se
--      ponga la cuenta. El correo solo lleva el tipo de alerta, sin nombres ni datos
--   2. Alertas nuevas. role_changed, feature_flags_changed, price_changed, access_batch_given, account_email_changed y
--      alert_recipient_changed
--
-- Reglas
--   - Una alerta que falla nunca tumba lo que la causó. Cada disparador se traga su error
--   - La cuenta de alert_emails tiene que ser dueña o administradora en el momento de avisar. Si deja de serlo, no se le
--     manda nada
--   - Quien cambie la cuenta que recibe no lo hace en silencio. Se le avisa también a la cuenta anterior
--   - 20270116000901 ya copia el correo nuevo a private_accounts con su propio disparador. Este solo deja la alerta
--
-- ORDEN. Antes de aplicarla hay que publicar la función send-emails, que trae la plantilla security_alert. Una versión
-- anterior de esa función saltaría estos correos por no conocer el tipo
--
-- Para prenderla, con el id de la cuenta que recibe (se ve en Authentication, Users)
--   update public.platform_settings set value = '{"userId":"PEGA-AQUI-EL-ID"}'::jsonb where key = 'alert_emails';
--
-- Es idempotente. Deshacer
--   drop trigger if exists admin_alert_email on public.admin_alerts;
--   drop trigger if exists role_audit_alert on public.role_audit;
--   drop trigger if exists platform_settings_alert on public.platform_settings;
--   drop trigger if exists product_prices_alert on public.product_prices;
--   drop trigger if exists access_batch_alert on public.admin_course_actions;
--   drop trigger if exists on_auth_user_email_alert on auth.users;

insert into public.email_kinds (kind, description) values
  ('security_alert', 'Alerta de seguridad o de dinero, a la cuenta del ajuste alert_emails')
  on conflict (kind) do nothing;
insert into public.platform_settings (key, value) values ('alert_emails', '{"userId":null}')
  on conflict (key) do nothing;

-- La cuenta que recibe, sacada del valor del ajuste, o null si no hay o ya no es del equipo. Ayuda interna
create or replace function public.alert_recipient_of(p_value jsonb) returns uuid
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_user uuid;
begin
  v_user := (p_value ->> 'userId')::uuid;
  if exists (select 1 from public.user_roles r where r.user_id = v_user and r.role::text in ('owner', 'admin')) then
    return v_user;
  end if;
  return null;
exception when others then
  return null;
end;
$$;

-- Encola el correo de una alerta para una cuenta. Uno por cuenta, tipo y hora. Ayuda interna
create or replace function public.enqueue_alert_email(p_user uuid, p_alert text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if p_user is null then return; end if;
  perform public.enqueue_email(p_user, null, 'security_alert',
    'security_alert:' || p_user::text || ':' || p_alert || ':' || to_char(now() at time zone 'UTC', 'YYYYMMDDHH24'),
    jsonb_build_object('alert', p_alert));
end;
$$;

-- ===================================================================== 1. El correo de cada alerta
create or replace function public.admin_alert_email() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.enqueue_alert_email(
    public.alert_recipient_of((select s.value from public.platform_settings s where s.key = 'alert_emails')), new.kind);
  return null;
exception when others then
  return null;
end;
$$;
drop trigger if exists admin_alert_email on public.admin_alerts;
create trigger admin_alert_email after insert on public.admin_alerts
  for each row execute function public.admin_alert_email();

-- ===================================================================== 2. Las alertas nuevas
-- Cambio de rol. role_audit recibe el cambio oficial y el directo, así que basta con mirar ahí
create or replace function public.role_audit_alert() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.raise_admin_alert('role_changed', new.user_id, jsonb_build_object(
    'from', new.old_role::text, 'to', new.new_role::text, 'by', new.changed_by), 0);
  return null;
exception when others then
  return null;
end;
$$;
drop trigger if exists role_audit_alert on public.role_audit;
create trigger role_audit_alert after insert on public.role_audit
  for each row execute function public.role_audit_alert();

-- Cambio de feature_flags y de la cuenta que recibe las alertas, lo haga quien lo haga
create or replace function public.platform_settings_alert() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_key text;
  v_old jsonb;
  v_new jsonb;
  v_before uuid;
begin
  if tg_op <> 'INSERT' then
    v_key := old.key;
    v_old := old.value;
  end if;
  if tg_op <> 'DELETE' then
    v_key := new.key;
    v_new := new.value;
  end if;
  if v_key not in ('feature_flags', 'alert_emails') or v_old is not distinct from v_new then
    return null;
  end if;
  if v_key = 'alert_emails' then
    v_before := public.alert_recipient_of(v_old);
    if v_before is null then return null; end if;
    perform public.raise_admin_alert('alert_recipient_changed', null, jsonb_build_object('by', auth.uid()), 0);
    perform public.enqueue_alert_email(v_before, 'alert_recipient_changed');
    return null;
  end if;
  v_old := case when jsonb_typeof(v_old) = 'object' then v_old else '{}'::jsonb end;
  v_new := case when jsonb_typeof(v_new) = 'object' then v_new else '{}'::jsonb end;
  perform public.raise_admin_alert('feature_flags_changed', null, jsonb_build_object(
    'flags', (
      select coalesce(jsonb_agg(left(d.k, 60) order by d.k), '[]'::jsonb)
      from (
        select u.k from (select jsonb_object_keys(v_old) as k union select jsonb_object_keys(v_new)) u
        where (v_old -> u.k) is distinct from (v_new -> u.k)
        order by u.k limit 20
      ) d),
    'by', auth.uid()), 0);
  return null;
exception when others then
  return null;
end;
$$;
drop trigger if exists platform_settings_alert on public.platform_settings;
create trigger platform_settings_alert after insert or update or delete on public.platform_settings
  for each row execute function public.platform_settings_alert();

-- Cambio de precio. Una alerta por sentencia, y solo si el producto ya tenía precio. El primer precio de un producto
-- nuevo no es un cambio. La historia de precios no se edita, así que basta con mirar lo que se agrega
create or replace function public.product_prices_alert() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_products jsonb;
  v_total integer;
begin
  select count(*), coalesce(jsonb_agg(c.product_id) filter (where c.n <= 10), '[]'::jsonb) into v_total, v_products
    from (
      select a.product_id, row_number() over (order by a.product_id) as n
      from added a
      where exists (
        select 1 from public.product_prices p
        where p.product_id = a.product_id and p.billing = a.billing and p.id <> a.id
      )
    ) c;
  if v_total = 0 then return null; end if;
  perform public.raise_admin_alert('price_changed', null, jsonb_build_object(
    'changes', v_total, 'products', v_products, 'by', auth.uid()), 0);
  return null;
exception when others then
  return null;
end;
$$;
drop trigger if exists product_prices_alert on public.product_prices;
create trigger product_prices_alert after insert on public.product_prices
  referencing new table as added
  for each statement execute function public.product_prices_alert();

-- Accesos dados en lote. admin_give_course_access_batch deja un renglón access_batch_given en la bitácora
create or replace function public.access_batch_alert() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.raise_admin_alert('access_batch_given', null, jsonb_build_object(
    'given', new.detail -> 'given', 'scope', new.detail -> 'scope', 'target', new.target_id, 'by', new.actor_id), 0);
  return null;
exception when others then
  return null;
end;
$$;
drop trigger if exists access_batch_alert on public.admin_course_actions;
create trigger access_batch_alert after insert on public.admin_course_actions
  for each row when (new.action = 'access_batch_given')
  execute function public.access_batch_alert();

-- Cambio de correo de una cuenta, para que alguien del equipo lo vea. Sin el correo en el detalle
create or replace function public.auth_user_email_alert() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.raise_admin_alert('account_email_changed', new.id, '{}'::jsonb, 0);
  return null;
exception when others then
  return null;
end;
$$;
drop trigger if exists on_auth_user_email_alert on auth.users;
create trigger on_auth_user_email_alert after update of email on auth.users
  for each row when (coalesce(old.email, '') <> '' and old.email is distinct from new.email)
  execute function public.auth_user_email_alert();

-- ===================================================================== Permisos. Nada de esto se llama por la API
revoke all on function public.alert_recipient_of(jsonb) from public, anon, authenticated, service_role;
revoke all on function public.enqueue_alert_email(uuid, text) from public, anon, authenticated, service_role;
revoke all on function public.admin_alert_email() from public, anon, authenticated, service_role;
revoke all on function public.role_audit_alert() from public, anon, authenticated, service_role;
revoke all on function public.platform_settings_alert() from public, anon, authenticated, service_role;
revoke all on function public.product_prices_alert() from public, anon, authenticated, service_role;
revoke all on function public.access_batch_alert() from public, anon, authenticated, service_role;
revoke all on function public.auth_user_email_alert() from public, anon, authenticated, service_role;
