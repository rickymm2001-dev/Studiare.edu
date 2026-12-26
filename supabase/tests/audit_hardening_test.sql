-- Pruebas del endurecimiento de la auditoría (20270116000901_audit_hardening.sql). Prefijo ah y se deshace entera
\set ON_ERROR_STOP on
begin;

create or replace function pg_temp.as_user(uid text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', jsonb_build_object('sub', uid, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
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
  ('a4000000-0000-0000-0000-000000000001', 'ah1@x.mx', '{"alias":"Ah"}');

-- 1. El alumno cambia su perfil pero no su correo ni su id
select pg_temp.as_user('a4000000-0000-0000-0000-000000000001');
select pg_temp.expect(
  pg_temp.fails_with($q$update public.private_accounts set state = 'YUC' where user_id = auth.uid()$q$) is null,
  'ah1. El alumno no pudo cambiar su estado');
select pg_temp.expect(
  pg_temp.fails_with($q$update public.private_accounts set email = 'otro@x.mx' where user_id = auth.uid()$q$) = '42501',
  'ah2. El alumno pudo cambiar el correo de su cuenta');
reset role;

-- El correo se copia de auth.users cuando cambia
-- Con la bandera accountEmailChange apagada el correo solo cambia con la salida del equipo (20270209000001)
select set_config('app.allow_email_change', 'on', true);
update auth.users set email = 'ah1-nuevo@x.mx' where id = 'a4000000-0000-0000-0000-000000000001';
select set_config('app.allow_email_change', '', true);
select pg_temp.expect(
  (select email from public.private_accounts where user_id = 'a4000000-0000-0000-0000-000000000001') = 'ah1-nuevo@x.mx',
  'ah3. El correo de la cuenta no siguió al de auth.users');

-- 2. Las constancias del aviso se leen y se agregan, no se cambian ni se borran
select pg_temp.as_user('a4000000-0000-0000-0000-000000000001');
insert into public.privacy_acceptances (user_id, notice_version) values ('a4000000-0000-0000-0000-000000000001', 'ah-v1');
select pg_temp.expect(
  (select count(*) from public.privacy_acceptances where notice_version = 'ah-v1') = 1,
  'ah4. El alumno no ve su constancia');
update public.privacy_acceptances set notice_version = 'ah-v2' where notice_version = 'ah-v1';
delete from public.privacy_acceptances where notice_version = 'ah-v1';
reset role;
select pg_temp.expect(
  (select count(*) from public.privacy_acceptances where notice_version = 'ah-v1') = 1,
  'ah5. El alumno cambió o borró su constancia');
select pg_temp.expect(
  pg_temp.fails_with($q$update public.privacy_acceptances set accepted_at = now() where notice_version = 'ah-v1'$q$) = '42501',
  'ah6. Una constancia guardada se pudo cambiar');

-- Borrar la cuenta sigue borrando sus constancias en cascada
delete from auth.users where id = 'a4000000-0000-0000-0000-000000000001';
select pg_temp.expect(
  (select count(*) from public.privacy_acceptances where notice_version = 'ah-v1') = 0,
  'ah7. Borrar la cuenta no borró sus constancias');

-- 3. Un texto enorme se corta y se guarda sin error
select pg_temp.expect(
  public.report_client_error('ab12cd34', 'error', repeat('x', 500000), repeat('y', 500000), repeat('z', 9000), repeat('1', 9000))
    in ('recorded', 'counted', 'full'),
  'ah8. El reporte de un error enorme no se guardó');

rollback;
