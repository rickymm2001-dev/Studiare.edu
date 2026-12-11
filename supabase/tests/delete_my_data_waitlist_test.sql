-- Pruebas de Borrar mis datos con el registro anticipado (migración 20270103000002_delete_my_data_waitlist.sql). Usa
-- usuarios propios (prefijo ee) y una sola transacción que se deshace al final. Prueba
--   E1  quita los registros de la cuenta, los hechos con su sesión y los hechos sin sesión con el correo de la cuenta
--       aunque venga en mayúsculas, y cuenta cuántos fueron
--   E2  no toca lo de otra persona, ni la cuenta, el perfil o el resto de lo que borra la función
--   E3  repetirlo borra cero
--   E4  sin la tabla del registro anticipado la función sigue funcionando y cuenta cero
--   E5  sigue siendo solo del alumno con sesión
\set ON_ERROR_STOP on

create or replace function pg_temp.as_user(uid text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', uid, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;

create or replace function pg_temp.as_anon() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  execute 'set local role anon';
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

begin;

-- ===================================================================== Preparación, como dueño de la base
insert into auth.users (id, email, raw_user_meta_data) values
  ('ee000000-0000-0000-0000-000000000001', 'Ee-Uno@X.mx', '{"alias":"EE Uno"}'),
  ('ee000000-0000-0000-0000-000000000002', 'ee-dos@x.mx', '{"alias":"EE Dos"}'),
  ('ee000000-0000-0000-0000-000000000003', 'ee-tres@x.mx', '{"alias":"EE Tres"}');
-- Uno y Dos ya confirmaron su correo. Tres todavía no
update auth.users set email_confirmed_at = now()
  where id in ('ee000000-0000-0000-0000-000000000001', 'ee000000-0000-0000-0000-000000000002');

-- Cuatro registros de la misma persona y dos de otra. El primero con su sesión y otro correo, el segundo sin sesión y con
-- el correo de la cuenta en minúsculas (así lo guarda join_course_waitlist), el tercero en otro curso con el mismo
-- correo, y el cuarto con su sesión en un curso nuevo. Los de la otra persona, uno con sesión y uno sin
insert into public.upcoming_courses (id, slug, title, sort)
  values ('ee100000-0000-0000-0000-000000000001', 'ee-curso-aparte', 'EE Curso aparte', 900)
  on conflict (slug) do nothing;
insert into public.course_waitlist (upcoming_course_id, name, email_norm, interest, consent_at, user_id, discount_pct, discount_days)
  select c.id, 'EE Uno', 'otro-correo-uno@x.mx', 'thesis', now(), 'ee000000-0000-0000-0000-000000000001', 15, 14
    from public.upcoming_courses c where c.slug = 'investigacion';
insert into public.course_waitlist (upcoming_course_id, name, email_norm, interest, consent_at, user_id, discount_pct, discount_days)
  select c.id, 'EE Uno sin sesión', 'ee-uno@x.mx', 'publish', now(), null, 15, 14
    from public.upcoming_courses c where c.slug = 'investigacion';
insert into public.course_waitlist (upcoming_course_id, name, email_norm, interest, consent_at, user_id, discount_pct, discount_days)
  select c.id, 'EE Uno sin sesión', 'ee-uno@x.mx', 'personal', now(), null, 0, 0
    from public.upcoming_courses c where c.slug = 'ee-curso-aparte';
insert into public.course_waitlist (upcoming_course_id, name, email_norm, interest, consent_at, user_id, discount_pct, discount_days)
  select c.id, 'EE Uno con sesión', 'tercer-correo-uno@x.mx', 'other', now(), 'ee000000-0000-0000-0000-000000000001', 0, 0
    from public.upcoming_courses c where c.slug = 'ee-curso-aparte';
insert into public.course_waitlist (upcoming_course_id, name, email_norm, interest, consent_at, user_id, discount_pct, discount_days)
  select c.id, 'EE Dos', 'ee-dos@x.mx', 'thesis', now(), 'ee000000-0000-0000-0000-000000000002', 15, 14
    from public.upcoming_courses c where c.slug = 'investigacion';
insert into public.course_waitlist (upcoming_course_id, name, email_norm, interest, consent_at, user_id, discount_pct, discount_days)
  select c.id, 'EE Ajeno', 'ee-ajeno@x.mx', 'thesis', now(), null, 15, 14
    from public.upcoming_courses c where c.slug = 'investigacion';
-- Dos casos que no se deben borrar. Un registro sin sesión con el correo de Tres, que no ha confirmado su correo, y
-- un registro que hizo Dos con su sesión escribiendo el correo de Uno, en un tercer curso
insert into public.upcoming_courses (id, slug, title, sort)
  values ('ee100000-0000-0000-0000-000000000002', 'ee-curso-tercero', 'EE Curso tercero', 901)
  on conflict (slug) do nothing;
insert into public.course_waitlist (upcoming_course_id, name, email_norm, interest, consent_at, user_id, discount_pct, discount_days)
  select c.id, 'EE Tres sin sesión', 'ee-tres@x.mx', 'thesis', now(), null, 15, 14
    from public.upcoming_courses c where c.slug = 'investigacion';
insert into public.course_waitlist (upcoming_course_id, name, email_norm, interest, consent_at, user_id, discount_pct, discount_days)
  select c.id, 'EE Dos con el correo de Uno', 'ee-uno@x.mx', 'other', now(), 'ee000000-0000-0000-0000-000000000002', 0, 0
    from public.upcoming_courses c where c.slug = 'ee-curso-tercero';
-- Un evento del alumno, para ver que el resto de la función sigue igual
insert into public.events (id, user_id, type, at, tz, payload)
  values ('ee-evt-1', 'ee000000-0000-0000-0000-000000000001', 'card_reviewed', now(), 'America/Merida', '{}');

select pg_temp.expect(
  (select count(*) = 4 from public.course_waitlist
    where user_id = 'ee000000-0000-0000-0000-000000000001' or (user_id is null and email_norm = 'ee-uno@x.mx'))
  and (select count(*) = 2 from public.course_waitlist
    where email_norm in ('ee-dos@x.mx', 'ee-ajeno@x.mx'))
  and (select count(*) = 1 from public.course_waitlist
    where email_norm = 'ee-uno@x.mx' and user_id = 'ee000000-0000-0000-0000-000000000002')
  and (select count(*) = 1 from public.course_waitlist where email_norm = 'ee-tres@x.mx'),
  'E0. La preparación no dejó los registros esperados');

-- ===================================================================== E4. Sin la tabla (va primero, se deshace)
savepoint sin_tabla;
alter table public.course_waitlist rename to course_waitlist_ausente;
select pg_temp.as_user('ee000000-0000-0000-0000-000000000001');
select pg_temp.expect(
  (select r ->> 'waitlist' = '0' and r ->> 'events' = '1' from (select public.delete_my_data() as r) d),
  'E4. Sin la tabla del registro anticipado, Borrar mis datos falló o no borró lo demás');
reset role;
rollback to savepoint sin_tabla;
select pg_temp.expect(
  (select count(*) = 4 from public.course_waitlist
    where user_id = 'ee000000-0000-0000-0000-000000000001' or (user_id is null and email_norm = 'ee-uno@x.mx'))
  and (select count(*) = 1 from public.events where user_id = 'ee000000-0000-0000-0000-000000000001'),
  'E4. La prueba sin la tabla dejó cambios');

-- ===================================================================== E1. Borra lo suyo, por cuenta y por correo
select pg_temp.as_user('ee000000-0000-0000-0000-000000000001');
select pg_temp.expect(
  (select r ->> 'waitlist' = '4' and r ->> 'events' = '1' from (select public.delete_my_data() as r) d),
  'E1. Borrar mis datos no dijo que quitó los 4 registros anticipados');
reset role;
select pg_temp.expect(
  (select count(*) = 0 from public.course_waitlist
    where user_id = 'ee000000-0000-0000-0000-000000000001' or (user_id is null and email_norm = 'ee-uno@x.mx')),
  'E1. Quedaron registros anticipados de la cuenta o de su correo');
-- El registro que hizo otra cuenta con el correo de Uno no se toca
select pg_temp.expect(
  (select count(*) = 1 from public.course_waitlist
    where email_norm = 'ee-uno@x.mx' and user_id = 'ee000000-0000-0000-0000-000000000002'),
  'E1. Se borró el registro que hizo otra cuenta con el correo de la persona');

-- ===================================================================== E2. Lo de otra persona y la cuenta siguen
select pg_temp.expect(
  (select count(*) = 2 from public.course_waitlist where email_norm in ('ee-dos@x.mx', 'ee-ajeno@x.mx')),
  'E2. Se fue el registro de otra persona');
select pg_temp.expect(
  (select count(*) = 1 from auth.users where id = 'ee000000-0000-0000-0000-000000000001')
  and (select count(*) = 1 from public.profiles where id = 'ee000000-0000-0000-0000-000000000001'),
  'E2. Borrar mis datos se llevó la cuenta o el perfil');

-- ===================================================================== E3. Repetir borra cero
select pg_temp.as_user('ee000000-0000-0000-0000-000000000001');
select pg_temp.expect(
  (select r ->> 'waitlist' = '0' from (select public.delete_my_data() as r) d),
  'E3. Repetir Borrar mis datos debía quitar 0 registros anticipados');
reset role;

-- ===================================================================== E6. Un correo sin confirmar no borra por correo
select pg_temp.as_user('ee000000-0000-0000-0000-000000000003');
select pg_temp.expect(
  (select r ->> 'waitlist' = '0' from (select public.delete_my_data() as r) d),
  'E6. Una cuenta con el correo sin confirmar quitó registros anticipados por correo');
reset role;
select pg_temp.expect(
  (select count(*) = 1 from public.course_waitlist where email_norm = 'ee-tres@x.mx'),
  'E6. Se fue el registro anticipado de un correo que nadie ha confirmado');

-- ===================================================================== E5. Solo con sesión
select pg_temp.as_anon();
select pg_temp.expect(
  pg_temp.fails_with('select public.delete_my_data()') = '42501',
  'E5. Anon pudo llamar a delete_my_data');
reset role;
select pg_temp.expect(
  has_function_privilege('authenticated', 'public.delete_my_data()', 'execute')
  and not has_function_privilege('anon', 'public.delete_my_data()', 'execute')
  and not has_function_privilege('service_role', 'public.delete_my_data()', 'execute'),
  'E5. Los permisos de delete_my_data cambiaron');

rollback;

\echo 'TODAS LAS PRUEBAS DE BORRAR MIS DATOS CON EL REGISTRO ANTICIPADO PASARON'
