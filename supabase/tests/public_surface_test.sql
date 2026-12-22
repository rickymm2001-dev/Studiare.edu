-- Pruebas de lo que se ve y se llama sin cuenta (20270203000003_public_surface.sql). Prefijo e3 y se deshace entera
\set ON_ERROR_STOP on
begin;

create or replace function pg_temp.as_user(uid text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', jsonb_build_object('sub', uid, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  execute 'set local role authenticated';
end $$;
create or replace function pg_temp.as_anon() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  execute 'set local role anon';
end $$;
create or replace function pg_temp.from_ip(ip text) returns void language plpgsql as $$
begin
  perform set_config('request.headers', jsonb_build_object('cf-connecting-ip', ip)::text, true);
end $$;
create or replace function pg_temp.expect(ok boolean, msg text) returns void language plpgsql as $$
begin
  if not coalesce(ok, false) then raise exception 'FALLA %', msg; end if;
end $$;
create or replace function pg_temp.fails_with(stmt text) returns text language plpgsql as $$
begin
  execute stmt;
  return null;
exception when others then
  return sqlstate;
end $$;

insert into auth.users (id, email, raw_user_meta_data) values
  ('e3000000-0000-4000-8000-000000000001', 'e3-admin@x.mx', '{"alias":"E3 Admin"}'),
  ('e3000000-0000-4000-8000-000000000002', 'e3-alumno@x.mx', '{"alias":"E3 Alumno"}');
update public.user_roles set role = 'admin' where user_id = 'e3000000-0000-4000-8000-000000000001';

-- Algunas pruebas anteriores repiten migraciones viejas, así que se parte de la versión de hoy
\ir ../migrations/20270203000003_public_surface.sql

-- ===================================================================== PS1. Ajustes internos
insert into public.platform_settings (key, value)
  select k, '{}'::jsonb from unnest(array['device_limits', 'playback_binge_policy', 'sanction_policy', 'waitlist_limits',
    'alumni_review_limits', 'commissions', 'bank_sync', 'alert_emails', 'feature_flags', 'course_cart']) as k
  on conflict (key) do nothing;
create or replace function pg_temp.internal_visible() returns bigint language sql as $$
  select count(*) from public.platform_settings where key in ('device_limits', 'playback_binge_policy',
    'sanction_policy', 'waitlist_limits', 'alumni_review_limits', 'commissions', 'bank_sync', 'alert_emails')
$$;
create or replace function pg_temp.public_visible() returns bigint language sql as $$
  select count(*) from public.platform_settings where key in ('feature_flags', 'course_cart')
$$;
select pg_temp.as_anon();
select pg_temp.expect(pg_temp.internal_visible() = 0 and pg_temp.public_visible() = 2,
  'PS1. Un visitante leyó un ajuste interno o dejó de leer los públicos');
reset role;
select pg_temp.as_user('e3000000-0000-4000-8000-000000000002');
select pg_temp.expect(pg_temp.internal_visible() = 0 and pg_temp.public_visible() = 2,
  'PS1. Un alumno leyó un ajuste interno o dejó de leer los públicos');
reset role;
select pg_temp.as_user('e3000000-0000-4000-8000-000000000001');
select pg_temp.expect(pg_temp.internal_visible() = 8 and pg_temp.public_visible() = 2,
  'PS1. El administrador no lee todos los ajustes');
reset role;

-- ===================================================================== PS2. Registro anticipado
update public.platform_settings set value = '{"perIpPerHour":60,"globalPerHour":5000}' where key = 'waitlist_limits';
\ir ../migrations/20270203000003_public_surface.sql
select pg_temp.expect(
  (select r.per_ip_max = 15 and r.global_max = 300 from public.course_waitlist_limits() r),
  'PS2. Los topes del registro anticipado no bajaron');
update public.platform_settings set value = '{"perIpPerHour":40,"globalPerHour":2000}' where key = 'waitlist_limits';
\ir ../migrations/20270203000003_public_surface.sql
select pg_temp.expect(
  (select r.per_ip_max = 40 and r.global_max = 2000 from public.course_waitlist_limits() r),
  'PS2. Volver a correr la migración pisó lo que puso el administrador');

-- ===================================================================== PS3. Errores del navegador
delete from public.client_errors;
delete from public.client_error_networks;
select pg_temp.as_anon();
select pg_temp.from_ip('198.51.100.7');
select pg_temp.expect(
  (select bool_and(public.report_client_error('e3a00000' || lpad(to_hex(n), 4, '0'), 'error', 'm', null, '/', 'v') = 'recorded')
   from generate_series(1, 10) n),
  'PS3. No guardó los primeros 10 errores de una red');
select pg_temp.expect(
  public.report_client_error('e3a0000000ff', 'error', 'm', null, '/', 'v') = 'full'
  and public.report_client_error('e3a000000001', 'error', 'm', null, '/', 'v') = 'counted',
  'PS3. Pasó de 10 errores nuevos por red, o dejó de sumar a uno que ya estaba');
select pg_temp.from_ip('203.0.113.9');
select pg_temp.expect(public.report_client_error('e3b000000001', 'error', 'm', null, '/', 'v') = 'recorded',
  'PS3. Una red gastó el cupo de otra');
reset role;
-- Con el cupo de visitantes lleno, un alumno todavía reporta
insert into public.client_errors (day, fingerprint, kind, message, screen, version)
  select (now() at time zone 'UTC')::date, 'e3c0' || lpad(to_hex(n), 8, '0'), 'error', 'm', '/', 'v'
  from generate_series(1, 100) n;
select pg_temp.as_anon();
select pg_temp.from_ip('192.0.2.4');
select pg_temp.expect(public.report_client_error('e3d000000001', 'error', 'm', null, '/', 'v') = 'full',
  'PS3. El cupo del día sin sesión no se respetó');
reset role;
select pg_temp.as_user('e3000000-0000-4000-8000-000000000002');
select pg_temp.expect(public.report_client_error('e3d000000002', 'error', 'm', null, '/', 'v') = 'recorded',
  'PS3. Los visitantes le taparon el cupo a un alumno');
select pg_temp.expect(pg_temp.fails_with('select * from public.client_error_networks') = '42501',
  'PS3. Una sesión leyó las huellas de red');
reset role;

-- ===================================================================== PS4. Funciones abiertas a visitantes
select pg_temp.expect(
  (select bool_and(not has_function_privilege('anon', f, 'execute') and has_function_privilege('authenticated', f, 'execute')
     and has_function_privilege('service_role', f, 'execute'))
   from unnest(array['public.is_admin()', 'public.current_app_role()', 'public.avatar_owner(text)']) as f),
  'PS4. is_admin, current_app_role y avatar_owner son de sesiones y del servidor, no de visitantes');
-- La lista cerrada de lo que un visitante puede llamar con permisos elevados. Si falla por una función nueva, le falta su
-- revoke, o de verdad es pública y se agrega aquí
select pg_temp.expect(
  (select coalesce(array_agg(distinct p.proname::text order by p.proname::text), '{}') from pg_proc p
   where p.pronamespace = 'public'::regnamespace and p.prosecdef and p.prorettype <> 'trigger'::regtype
     and has_function_privilege('anon', p.oid, 'execute'))
    <@ array['alumni_survey_options', 'join_course_waitlist', 'public_alumni_reviews', 'public_blog_post',
      'public_blog_posts', 'public_course_support', 'public_instructor', 'public_instructors', 'public_reviews',
      'public_subject_instructor', 'public_upcoming_courses', 'report_client_error', 'site_notice',
      'submit_alumni_review'],
  'PS4. Hay una función con permisos elevados abierta a visitantes que no está en la lista');
-- La portada se sigue leyendo sin sesión
select pg_temp.as_anon();
select count(*) from public.subjects;
select count(*) from public.products;
select count(*) from public.current_product_prices;
select count(*) from public.quizzes;
rollback;
