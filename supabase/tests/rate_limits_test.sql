-- Pruebas del tope de peticiones por cuenta (20270203000001_rate_limits.sql y 20270203000007_rate_limit_actions.sql). Prefijo e1 y se deshace entera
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
  ('e1000000-0000-4000-8000-000000000001', 'rl1@x.mx', '{"alias":"Uno"}'),
  ('e1000000-0000-4000-8000-000000000002', 'rl2@x.mx', '{"alias":"Dos"}');

-- RL1. Deja pasar hasta el tope y luego no. now() no avanza dentro de la transacción, así que es la misma ventana
select pg_temp.as_user('e1000000-0000-4000-8000-000000000001');
select pg_temp.expect(public.take_rate_limit('lesson_progress', 2, 60), 'RL1. No dejó pasar la primera');
select pg_temp.expect(public.take_rate_limit('lesson_progress', 2, 60), 'RL1. No dejó pasar la segunda');
select pg_temp.expect(not public.take_rate_limit('lesson_progress', 2, 60), 'RL1. Dejó pasar la tercera');
-- RL2. Otra acción y otra ventana llevan su propia cuenta, y no reinician la primera
select pg_temp.expect(public.take_rate_limit('lesson_file', 2, 60), 'RL2. Otra acción gastó el mismo cupo');
select pg_temp.expect(public.take_rate_limit('lesson_progress', 2, 3600), 'RL2. Otra ventana gastó el mismo cupo');
select pg_temp.expect(not public.take_rate_limit('lesson_progress', 2, 60), 'RL2. Otra ventana reinició el contador');
-- RL3. Lo que no está en las listas no cuenta ni crea renglones
select pg_temp.expect(
  pg_temp.fails_with($q$select public.take_rate_limit('inventada', 2, 60)$q$) = '22023'
  and pg_temp.fails_with($q$select public.take_rate_limit('lesson_file', 2, 1)$q$) = '22023'
  and pg_temp.fails_with($q$select public.take_rate_limit('lesson_file', 0, 60)$q$) = '22023',
  'RL3. Aceptó una acción, una ventana o un tope inválido');
-- RL4. La tabla no se toca por la API
select pg_temp.expect(
  pg_temp.fails_with('select * from public.rate_limit_counters') = '42501'
  and pg_temp.fails_with('delete from public.rate_limit_counters') = '42501',
  'RL4. Una sesión leyó o borró los contadores');
reset role;

-- RL5. El cupo es de cada cuenta
select pg_temp.as_user('e1000000-0000-4000-8000-000000000002');
select pg_temp.expect(public.take_rate_limit('lesson_progress', 1, 60), 'RL5. Una cuenta gastó el cupo de otra');
reset role;

-- RL6. Al cambiar la ventana empieza de cero en el mismo renglón
update public.rate_limit_counters set window_start = window_start - interval '60 seconds'
  where user_id = 'e1000000-0000-4000-8000-000000000001' and action = 'lesson_progress' and window_seconds = 60;
select pg_temp.as_user('e1000000-0000-4000-8000-000000000001');
select pg_temp.expect(public.take_rate_limit('lesson_progress', 1, 60), 'RL6. La ventana nueva no empezó de cero');
reset role;
select pg_temp.expect(
  (select count(*) from public.rate_limit_counters where user_id = 'e1000000-0000-4000-8000-000000000001') = 3,
  'RL6. La tabla creció con el uso');

-- RL7. Solo una sesión la ejecuta
select pg_temp.expect(
  has_function_privilege('authenticated', 'public.take_rate_limit(text, integer, integer)', 'execute')
  and not has_function_privilege('anon', 'public.take_rate_limit(text, integer, integer)', 'execute')
  and not has_function_privilege('service_role', 'public.take_rate_limit(text, integer, integer)', 'execute'),
  'RL7. Los permisos de take_rate_limit no son los esperados');

-- RL8. Las acciones que sumó 20270203000007 cuentan, y cada una lleva su propio cupo
select pg_temp.as_user('e1000000-0000-4000-8000-000000000002');
select pg_temp.expect(
  bool_and(public.take_rate_limit(action, 1, 600)) and count(*) = 6, 'RL8. Una acción nueva no contó aparte')
from unnest(array[
  'lesson_video_status', 'lesson_file_upload', 'course_checkout', 'plan_checkout', 'course_refund', 'ai_proxy'
]) as action;
select pg_temp.expect(not public.take_rate_limit('course_checkout', 1, 600), 'RL8. Una acción nueva no frenó');
reset role;
rollback;
