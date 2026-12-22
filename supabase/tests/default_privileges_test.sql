-- Lo nuevo nace cerrado (20270203000005_default_privileges.sql). La corre pg_migrate en lib/db.sh, antes de que las pruebas
-- devuelvan el execute de todos para sus ayudas de pg_temp. Se deshace entera
\set ON_ERROR_STOP on
begin;
create table public.dp_prueba (id integer);
create function public.dp_prueba_fn() returns integer language sql as 'select 1';
do $$ begin
  if has_table_privilege('anon', 'public.dp_prueba', 'select, insert, update, delete, truncate')
     or has_table_privilege('authenticated', 'public.dp_prueba', 'select, insert, update, delete, truncate') then
    raise exception 'FALLA DP1. Una tabla nueva nació abierta';
  end if;
  if has_function_privilege('anon', 'public.dp_prueba_fn()', 'execute')
     or has_function_privilege('authenticated', 'public.dp_prueba_fn()', 'execute') then
    raise exception 'FALLA DP2. Una función nueva nació abierta';
  end if;
  if not has_table_privilege('service_role', 'public.dp_prueba', 'insert')
     or not has_function_privilege('service_role', 'public.dp_prueba_fn()', 'execute') then
    raise exception 'FALLA DP3. El servidor perdió sus permisos automáticos';
  end if;
end $$;
rollback;
