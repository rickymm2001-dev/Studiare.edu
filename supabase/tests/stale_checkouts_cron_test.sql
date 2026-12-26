-- Prueba de la limpieza de compras vencidas programada con Cron (migración 20270118000001_stale_checkouts.sql). Sin pg_cron
-- la migración no programa nada, y con la imitación de stub_cron_vault.sql deja un solo trabajo cada 15 minutos, aunque se
-- repita. Lo que la limpieza cierra y lo que no toca está en course_cart_mercadopago_test.sql, P13. Todo se deshace al final
\set ON_ERROR_STOP on

create or replace function pg_temp.expect(ok boolean, msg text) returns void language plpgsql as $$
begin
  if not coalesce(ok, false) then raise exception 'FALLA %', msg; end if;
end $$;

\ir ../migrations/20270118000001_stale_checkouts.sql
-- La que sigue deja la versión del proyecto real de las dos funciones y no toca el trabajo programado
\ir ../migrations/20270201000001_replace_pending_checkout.sql
-- open_course_checkout y quote_course_cart quedan como las deja la última que las toca. La de eliminar cursos va al
-- final, porque redefine otra vez open_course_checkout
\ir ../migrations/20270204000001_coupon_with_credits.sql
\ir ../migrations/20270204000002_credits_wait_for_refunds.sql
\ir ../migrations/20270208000001_course_deletion.sql
select pg_temp.expect(to_regnamespace('cron') is null, 'K1. Sin pg_cron la migración creó algo');
-- Volver a correrla no cambia los permisos. La limpieza sigue interna y abrir la compra sigue siendo solo del servidor
select pg_temp.expect(
  not has_function_privilege('anon', 'public.close_stale_instant_checkouts()', 'execute')
  and not has_function_privilege('authenticated', 'public.close_stale_instant_checkouts()', 'execute')
  and not has_function_privilege('service_role', 'public.close_stale_instant_checkouts()', 'execute')
  and not has_function_privilege('anon', 'public.open_course_checkout(uuid, uuid[], text, text, bigint, boolean)', 'execute')
  and not has_function_privilege('authenticated', 'public.open_course_checkout(uuid, uuid[], text, text, bigint, boolean)', 'execute')
  and has_function_privilege('service_role', 'public.open_course_checkout(uuid, uuid[], text, text, bigint, boolean)', 'execute'),
  'K1. Los permisos de la limpieza o de open_course_checkout cambiaron');
-- La migración no deja una segunda versión de open_course_checkout
select pg_temp.expect(
  (select count(*) = 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'open_course_checkout'),
  'K1. Debía quedar una sola open_course_checkout');

begin;
\ir stub_cron_vault.sql
\ir ../migrations/20270118000001_stale_checkouts.sql
\ir ../migrations/20270118000001_stale_checkouts.sql
\ir ../migrations/20270201000001_replace_pending_checkout.sql
select pg_temp.expect(
  (select count(*) = 1 and bool_and(jobname = 'compras-vencidas' and schedule = '*/15 * * * *'
     and command = 'select public.close_stale_instant_checkouts();') from cron.job),
  'K2. El trabajo debía quedar una sola vez, cada 15 minutos');
-- Corre como el dueño de la base, sin sesión
do $$ begin execute (select command from cron.job where jobname = 'compras-vencidas'); end $$;
rollback;

select pg_temp.expect(to_regnamespace('cron') is null, 'K2. La imitación de Cron no se deshizo');

\echo 'TODAS LAS PRUEBAS DE LA LIMPIEZA CON CRON PASARON'
