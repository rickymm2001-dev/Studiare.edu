-- Rendimiento de las reglas por fila (auditoría del 16 de diciembre de 2026). Sin cambiar quién ve qué
--
-- Supabase marcó 33 políticas que llaman auth.uid() en cada fila. Envuelto en (select auth.uid()) Postgres lo calcula
-- una vez por consulta. Lo mismo con is_active_device() donde quedó suelto. La condición es la misma, solo cambia
-- cuántas veces se evalúa. Se hace leyendo cada política de pg_policies, así cubre también las que se redefinieron en
-- migraciones posteriores, y volver a correrla no cambia nada
--
-- También quita questions_case_id_idx, un índice idéntico a questions_case que se creó fuera del repo en la base real

do $$
declare
  p record;
  v_qual text;
  v_check text;
  v_sql text;
begin
  for p in
    select tablename, policyname, qual, with_check
    from pg_policies
    where schemaname = 'public'
      and (coalesce(qual, '') || ' ' || coalesce(with_check, '')) ~ '(?<!SELECT )(auth\.uid\(\)|is_active_device\(\))'
  loop
    v_qual := regexp_replace(p.qual, '(?<!SELECT )auth\.uid\(\)', '( SELECT auth.uid() AS uid)', 'g');
    v_qual := regexp_replace(v_qual, '(?<!SELECT )is_active_device\(\)', '( SELECT is_active_device() AS is_active_device)', 'g');
    v_check := regexp_replace(p.with_check, '(?<!SELECT )auth\.uid\(\)', '( SELECT auth.uid() AS uid)', 'g');
    v_check := regexp_replace(v_check, '(?<!SELECT )is_active_device\(\)', '( SELECT is_active_device() AS is_active_device)', 'g');
    v_sql := format('alter policy %I on public.%I', p.policyname, p.tablename);
    if v_qual is not null then v_sql := v_sql || format(' using (%s)', v_qual); end if;
    if v_check is not null then v_sql := v_sql || format(' with check (%s)', v_check); end if;
    execute v_sql;
  end loop;
end $$;

do $$
begin
  if to_regclass('public.questions_case') is not null and to_regclass('public.questions_case_id_idx') is not null then
    drop index public.questions_case_id_idx;
  end if;
end $$;
