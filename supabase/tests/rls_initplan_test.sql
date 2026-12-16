-- Pruebas de 20270116000902_rls_initplan.sql. Ninguna política queda con auth.uid() suelto y la migración se puede repetir.
-- run.sh vuelve a correr migraciones viejas después de todas, que regresan políticas a su forma anterior, así que aquí
-- se corre otra vez para dejar la base en el orden del proyecto real
\set ON_ERROR_STOP on
\ir ../migrations/20270116000902_rls_initplan.sql
do $$
declare
  missing text;
begin
  select string_agg(policyname, ', ' order by policyname) into missing
  from pg_policies
  where schemaname = 'public'
    and (coalesce(qual, '') || ' ' || coalesce(with_check, '')) ~ '(?<!SELECT )(auth\.uid\(\)|is_active_device\(\))';
  if missing is not null then
    raise exception 'FALLA ri1. Políticas que todavía calculan la sesión en cada fila: %', missing;
  end if;
end $$;

begin;
create temp table ri_before as select policyname, qual, with_check from pg_policies where schemaname = 'public';
\ir ../migrations/20270116000902_rls_initplan.sql
do $$
begin
  if exists (
    select 1 from pg_policies p join ri_before b using (policyname)
    where p.schemaname = 'public'
      and (p.qual is distinct from b.qual or p.with_check is distinct from b.with_check)
  ) then
    raise exception 'FALLA ri2. Repetir la migración cambió alguna política';
  end if;
end $$;
rollback;
\echo 'TODAS LAS PRUEBAS DE LAS REGLAS POR FILA PASARON'
