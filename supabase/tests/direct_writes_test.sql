-- Pruebas de los permisos de tabla (20270203000004_direct_writes_closed.sql). Solo mira permisos, no escribe
\set ON_ERROR_STOP on
create or replace function pg_temp.expect(ok boolean, msg text) returns void language plpgsql as $$
begin
  if not coalesce(ok, false) then raise exception 'FALLA %', msg; end if;
end $$;

-- ===================================================================== DW1. Nadie escribe directo lo que va por funciones
select pg_temp.expect(
  (select bool_and(not has_table_privilege(r, 'public.' || t, p))
   from unnest(array['anon', 'authenticated']) r,
     unnest(array['events', 'decks', 'notes', 'cards', 'ai_artifacts']) t,
     unnest(array['insert', 'update', 'delete', 'truncate']) p),
  'DW1. Una sesión puede escribir directo en la bitácora, los mazos o los borradores de IA');
select pg_temp.expect(
  has_table_privilege('authenticated', 'public.events', 'select')
  and has_table_privilege('service_role', 'public.events', 'insert')
  and has_function_privilege('authenticated', 'public.sync_push_events(jsonb)', 'execute'),
  'DW1. La sincronización perdió un permiso que sí usa');

-- ===================================================================== DW2. Lo privado, sin permiso para visitantes
-- Varias tablas se leen por columnas y no enteras, por eso esas se miran con has_any_column_privilege
select pg_temp.expect(
  (select bool_and(not has_table_privilege('anon', 'public.' || t, 'select, insert, update, delete'))
   from unnest(array['payments', 'subscriptions', 'user_roles', 'role_audit', 'private_accounts', 'profiles',
     'privacy_acceptances']) t),
  'DW2. Un visitante tiene permiso sobre una tabla privada');
select pg_temp.expect(
  has_table_privilege('authenticated', 'public.private_accounts', 'select, update')
  and has_any_column_privilege('authenticated', 'public.profiles', 'select')
  and has_table_privilege('authenticated', 'public.user_roles', 'select')
  and has_table_privilege('authenticated', 'public.payments', 'select'),
  'DW2. Una sesión perdió la lectura de su cuenta, su rol o sus pagos');
select pg_temp.expect(
  (select bool_and(has_any_column_privilege('anon', 'public.' || t, 'select'))
   from unnest(array['subjects', 'blocks', 'lessons', 'quizzes', 'products', 'product_prices',
     'current_product_prices', 'platform_settings']) t),
  'DW2. La portada perdió una lectura pública');

-- ===================================================================== DW3. truncate se salta las políticas por fila
select pg_temp.expect(
  (select count(*) = 0 from pg_class c, unnest(array['anon', 'authenticated']) r
   where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p')
     and has_table_privilege(r, c.oid, 'truncate')),
  'DW3. Hay una tabla que una sesión puede vaciar');

\echo 'TODAS LAS PRUEBAS DE PERMISOS DE TABLA PASARON'
