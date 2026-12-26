-- Pruebas de las alertas por correo y de las alertas nuevas (20270203000002_security_alerts.sql). Prefijo e2 y se deshace
-- entera. Nada manda un correo, solo se revisa lo que queda en la cola
\set ON_ERROR_STOP on
begin;

create or replace function pg_temp.expect(ok boolean, msg text) returns void language plpgsql as $$
begin
  if not coalesce(ok, false) then raise exception 'FALLA %', msg; end if;
end $$;
create or replace function pg_temp.id(k text) returns uuid language sql immutable as $$
  select case k
    when 'adm' then 'e2000000-0000-4000-8000-000000000001'
    when 'st' then 'e2000000-0000-4000-8000-000000000002'
    when 'ad2' then 'e2000000-0000-4000-8000-000000000003'
    when 'sub' then 'e2000000-0000-4000-8000-0000000000a1'
    when 'prod' then 'e2000000-0000-4000-8000-0000000000b1'
  end::uuid
$$;
-- Las alertas y los correos que dejó esta prueba. Se comparan contra lo que ya había
create temp table e2_before as
  select coalesce((select max(id) from public.admin_alerts), 0) as alert_id;
create or replace function pg_temp.alerts(k text) returns bigint language sql as $$
  select count(*) from public.admin_alerts a, e2_before b where a.id > b.alert_id and a.kind = k
$$;
create or replace function pg_temp.mails(k text, who text) returns bigint language sql as $$
  select count(*) from public.email_outbox o
  where o.kind = 'security_alert' and o.recipient_user = pg_temp.id(who) and o.data ->> 'alert' = k
$$;

insert into auth.users (id, email, raw_user_meta_data) values
  (pg_temp.id('adm'), 'e2-admin@x.mx', '{"alias":"E2 Admin"}'),
  (pg_temp.id('ad2'), 'e2-admin2@x.mx', '{"alias":"E2 Admin 2"}'),
  (pg_temp.id('st'), 'e2-alumno@x.mx', '{"alias":"E2 Alumno"}');
select pg_temp.expect(pg_temp.alerts('role_changed') = 0, 'SA1. Una cuenta nueva levantó una alerta de rol');

-- ===================================================================== SA1. Sin cuenta puesta hay alerta y no hay correo
update public.platform_settings set value = '{"userId":null}' where key = 'alert_emails';
update public.user_roles set role = 'admin' where user_id in (pg_temp.id('adm'), pg_temp.id('ad2'));
select pg_temp.expect(
  pg_temp.alerts('role_changed') = 2
  and (select a.detail ->> 'from' = 'student' and a.detail ->> 'to' = 'admin'
       from public.admin_alerts a, e2_before b
       where a.id > b.alert_id and a.kind = 'role_changed' and a.user_id = pg_temp.id('adm')),
  'SA1. Volverse administrador no dejó su alerta');
select pg_temp.expect(pg_temp.mails('role_changed', 'adm') = 0, 'SA1. Salió un correo sin cuenta que lo reciba');

-- ===================================================================== SA2. Con cuenta puesta, uno por tipo y hora
update public.platform_settings set value = jsonb_build_object('userId', pg_temp.id('adm')) where key = 'alert_emails';
select pg_temp.expect(pg_temp.alerts('alert_recipient_changed') = 0, 'SA2. Poner la primera cuenta no es un cambio');
update public.user_roles set role = 'instructor' where user_id = pg_temp.id('st');
update public.user_roles set role = 'student' where user_id = pg_temp.id('st');
select pg_temp.expect(pg_temp.alerts('role_changed') = 4 and pg_temp.mails('role_changed', 'adm') = 1,
  'SA2. Debía haber una alerta por cambio y un solo correo en la hora');
select pg_temp.expect(
  (select o.data = '{"alert":"role_changed"}'::jsonb from public.email_outbox o
   where o.kind = 'security_alert' and o.recipient_user = pg_temp.id('adm')),
  'SA2. El correo lleva más datos que el tipo de alerta');

-- ===================================================================== SA3. Banderas
insert into public.platform_settings (key, value) values ('feature_flags', '{"e2Bandera":false}')
  on conflict (key) do update set value = public.platform_settings.value || '{"e2Bandera":false}';
create temp table e2_flags as select pg_temp.alerts('feature_flags_changed') as n;
update public.platform_settings set value = value || '{"e2Bandera":true}' where key = 'feature_flags';
update public.platform_settings set updated_at = now() where key = 'feature_flags';
select pg_temp.expect(
  pg_temp.alerts('feature_flags_changed') = (select n + 1 from e2_flags)
  and (select a.detail -> 'flags' = '["e2Bandera"]'::jsonb from public.admin_alerts a
       where a.kind = 'feature_flags_changed' order by a.id desc limit 1),
  'SA3. Cambiar una bandera debía dejar una alerta con su nombre, y no cambiarla ninguna');
select pg_temp.expect(pg_temp.mails('feature_flags_changed', 'adm') = 1, 'SA3. La alerta de banderas no encoló su correo');
-- Un valor que no es un objeto no tumba el cambio
update public.platform_settings set value = '[]' where key = 'feature_flags';
select pg_temp.expect((select value = '[]'::jsonb from public.platform_settings where key = 'feature_flags'),
  'SA3. La alerta impidió guardar el ajuste');

-- ===================================================================== SA4. Precios
insert into public.subjects (id, slug, title, status) values (pg_temp.id('sub'), 'e2-alertas-materia', 'E2 Materia', 'draft');
insert into public.products (id, kind, subject_id, access_months, visible)
  values (pg_temp.id('prod'), 'subject', pg_temp.id('sub'), 12, false);
insert into public.product_prices (product_id, amount_mxn, billing, valid_from)
  values (pg_temp.id('prod'), 100, 'one_time', now());
select pg_temp.expect(pg_temp.alerts('price_changed') = 0, 'SA4. El primer precio de un producto levantó una alerta');
insert into public.product_prices (product_id, amount_mxn, billing, valid_from) values
  (pg_temp.id('prod'), 90, 'one_time', now() + interval '1 day'),
  (pg_temp.id('prod'), 80, 'one_time', now() + interval '2 days');
select pg_temp.expect(
  pg_temp.alerts('price_changed') = 1
  and (select (a.detail ->> 'changes')::int = 2 from public.admin_alerts a
       where a.kind = 'price_changed' order by a.id desc limit 1),
  'SA4. Un cambio de precio debía dejar una sola alerta por sentencia');

-- ===================================================================== SA5. Accesos en lote
insert into public.admin_course_actions (actor_id, action, target_id, detail)
  values (pg_temp.id('adm'), 'access_granted', 'x', '{}');
insert into public.admin_course_actions (actor_id, action, target_id, detail)
  values (pg_temp.id('adm'), 'access_batch_given', pg_temp.id('sub')::text, '{"given":3,"scope":"subject"}');
select pg_temp.expect(
  pg_temp.alerts('access_batch_given') = 1
  and (select a.detail ->> 'given' = '3' and a.detail ->> 'by' = pg_temp.id('adm')::text from public.admin_alerts a
       where a.kind = 'access_batch_given' order by a.id desc limit 1),
  'SA5. Dar accesos en lote debía dejar una alerta, y uno solo ninguna');

-- ===================================================================== SA6. Cambio de correo
-- Con la bandera accountEmailChange apagada el correo solo cambia con la salida del equipo (20270209000001)
select set_config('app.allow_email_change', 'on', true);
update auth.users set email = 'e2-otro@x.mx' where id = pg_temp.id('st');
update auth.users set email = 'e2-otro@x.mx' where id = pg_temp.id('st');
select set_config('app.allow_email_change', '', true);
select pg_temp.expect(
  pg_temp.alerts('account_email_changed') = 1
  and (select strpos(a.detail::text, '@') = 0 and a.user_id = pg_temp.id('st') from public.admin_alerts a
       where a.kind = 'account_email_changed' order by a.id desc limit 1)
  and (select p.email = 'e2-otro@x.mx' from public.private_accounts p where p.user_id = pg_temp.id('st')),
  'SA6. El cambio de correo no dejó una alerta sin correos, o el correo guardado ya no se copia');

-- ===================================================================== SA7. Quitar a quien recibe no pasa en silencio
update public.platform_settings set value = jsonb_build_object('userId', pg_temp.id('ad2')) where key = 'alert_emails';
select pg_temp.expect(
  pg_temp.alerts('alert_recipient_changed') = 1
  and pg_temp.mails('alert_recipient_changed', 'adm') = 1
  and pg_temp.mails('alert_recipient_changed', 'ad2') = 1,
  'SA7. La cuenta anterior no se enteró de que ya no recibe las alertas');

-- ===================================================================== SA8. Quien ya no es del equipo no recibe, y un ajuste roto no tumba nada
update public.platform_settings set value = jsonb_build_object('userId', pg_temp.id('st')) where key = 'alert_emails';
select pg_temp.expect(public.raise_admin_alert('e2_prueba', null, '{}'::jsonb, 0) and pg_temp.mails('e2_prueba', 'st') = 0,
  'SA8. Un alumno recibió una alerta');
update public.platform_settings set value = '{"userId":"no es un id"}' where key = 'alert_emails';
select pg_temp.expect(public.raise_admin_alert('e2_prueba_dos', null, '{}'::jsonb, 0),
  'SA8. Un ajuste roto impidió guardar la alerta');

-- ===================================================================== SA9. Nada se llama por la API
select pg_temp.expect(
  (select bool_and(not has_function_privilege(r.rol, f.fn, 'execute'))
   from unnest(array['anon', 'authenticated', 'service_role']) as r(rol),
        unnest(array['public.alert_recipient_of(jsonb)', 'public.enqueue_alert_email(uuid, text)',
          'public.admin_alert_email()', 'public.role_audit_alert()', 'public.platform_settings_alert()',
          'public.product_prices_alert()', 'public.access_batch_alert()', 'public.auth_user_email_alert()']) as f(fn)),
  'SA9. Una función interna de las alertas se puede llamar por la API');
rollback;
