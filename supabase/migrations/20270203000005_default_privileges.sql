-- Lo nuevo nace cerrado (segunda parte de M2). Va separada porque cambia cómo se escriben las migraciones siguientes
--
-- DESDE AQUÍ, cada migración que cree una tabla, una vista o una función en public tiene que dar sus permisos a mano. Sin su grant,
-- la página recibe permiso denegado. También cuenta quitar una función con drop y volver a crearla, porque pierde los
-- permisos que tenía. create or replace los conserva
--   grant select on public.mi_tabla to authenticated;
--   grant execute on function public.mi_funcion(uuid) to authenticated;
--
-- No cambia nada de lo que ya existe. service_role conserva sus permisos automáticos y las secuencias quedan igual. Vale
-- para lo que cree el rol postgres, que es quien corre las migraciones y el SQL Editor. Lo que cree supabase_admin sigue
-- con los permisos de Supabase y no se puede cambiar desde aquí
--
-- El execute de public (todos los roles) solo se quita sin in schema. Postgres no deja quitarlo por esquema
--
-- Es idempotente. Deshacer
--   alter default privileges in schema public grant all on tables to anon, authenticated;
--   alter default privileges in schema public grant execute on functions to anon, authenticated;
--   alter default privileges grant execute on functions to public;

alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke execute on functions from anon, authenticated;
alter default privileges revoke execute on functions from public;
