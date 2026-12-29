-- Pruebas de 20270214000001_audit_fixes.sql, los topes de profiles y los nombres reservados. Usa usuarios propios (prefijo
-- af) y se deshace entera. La cotización con créditos apartados está en coupon_with_credits_test.sql, T11
\set ON_ERROR_STOP on
begin;
create or replace function pg_temp.expect(ok boolean, msg text) returns void language plpgsql as $$
begin
  if not coalesce(ok, false) then raise exception 'FALLA %', msg; end if;
end $$;
create or replace function pg_temp.act_as(p uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', p::text, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  execute 'set local role authenticated';
end $$;
create or replace function pg_temp.state(stmt text) returns text language plpgsql as $$
begin
  execute stmt;
  return 'ok';
exception when others then
  return sqlstate;
end $$;

insert into auth.users (id, email, raw_user_meta_data) values
  ('af000000-0000-4000-8000-000000000001', 'af-uno@x.mx', '{"alias": "Soporte Studiare"}'),
  ('af000000-0000-4000-8000-000000000002', 'af-dos@x.mx', '{"alias": "Ana López"}'),
  ('af000000-0000-4000-8000-000000000003', 'af-admin@x.mx', '{"alias": "Paz"}');
update public.user_roles set role = 'admin' where user_id = 'af000000-0000-4000-8000-000000000003';

-- El alta no se cae, y se queda con el alias de siempre
select pg_temp.expect((select alias from public.profiles where id = 'af000000-0000-4000-8000-000000000001') = 'Alumno',
  'El alta con un nombre reservado debía quedar como Alumno');
select pg_temp.expect((select alias from public.profiles where id = 'af000000-0000-4000-8000-000000000002') = 'Ana López',
  'Un alias normal no cambia');

select pg_temp.act_as('af000000-0000-4000-8000-000000000002');
select pg_temp.expect(pg_temp.state(
  $q$update public.profiles set alias = 'SOPORTE oficial' where id = 'af000000-0000-4000-8000-000000000002'$q$) = '22023',
  'Un alumno no puede llamarse Soporte');
select pg_temp.expect(pg_temp.state(
  $q$update public.profiles set alias = 'Ana Lu' where id = 'af000000-0000-4000-8000-000000000002'$q$) = 'ok',
  'Un alumno sí cambia su alias');
select pg_temp.expect(pg_temp.state(
  $q$update public.profiles set settings = jsonb_build_object('x', repeat('a', 40000))
     where id = 'af000000-0000-4000-8000-000000000002'$q$) = '23514', 'settings debía tener tope');
select pg_temp.expect(pg_temp.state(
  $q$update public.profiles set settings = '{"x": 1}', time_zone = 'America/Merida'
     where id = 'af000000-0000-4000-8000-000000000002'$q$) = 'ok', 'Un ajuste normal sí se guarda');
select pg_temp.expect(pg_temp.state(
  $q$update public.profiles set time_zone = repeat('a', 65)
     where id = 'af000000-0000-4000-8000-000000000002'$q$) = '23514', 'time_zone debía tener tope');
reset role;

select pg_temp.act_as('af000000-0000-4000-8000-000000000003');
select pg_temp.expect(pg_temp.state(
  $q$update public.profiles set alias = 'Soporte Studiare' where id = 'af000000-0000-4000-8000-000000000003'$q$) = 'ok',
  'El equipo sí puede');
reset role;
rollback;
