-- Prueba del corte de comisiones programado con Cron (migración 20270111000003). Sin pg_cron la migración no programa nada, y
-- con la imitación de stub_cron_vault.sql deja un solo trabajo el día 1 de cada mes, aunque se repita. Todo se deshace al final
\set ON_ERROR_STOP on

create or replace function pg_temp.expect(ok boolean, msg text) returns void language plpgsql as $$
begin
  if not coalesce(ok, false) then raise exception 'FALLA %', msg; end if;
end $$;

\ir ../migrations/20270111000003_commission_balance_payout.sql
select pg_temp.expect(to_regnamespace('cron') is null, 'K1. Sin pg_cron la migración creó algo');

begin;
\ir stub_cron_vault.sql
\ir ../migrations/20270111000003_commission_balance_payout.sql
\ir ../migrations/20270111000003_commission_balance_payout.sql
select pg_temp.expect(
  (select count(*) = 1 and bool_and(jobname = 'comisiones-corte' and schedule = '17 12 1 * *'
     and command = 'select public.refresh_commission_cuts();') from cron.job),
  'K2. El trabajo debía quedar una sola vez, el día 1 de cada mes');
-- Corre como el dueño de la base, sin sesión
do $$ begin execute (select command from cron.job where jobname = 'comisiones-corte'); end $$;
rollback;

select pg_temp.expect(to_regnamespace('cron') is null, 'K2. La imitación de Cron no se deshizo');

\echo 'TODAS LAS PRUEBAS DEL CORTE CON CRON PASARON'
