-- La tienda y los cursos sin cargar de más la base (auditoría previa a la apertura, 1 de enero de 2027). Sin cambiar quién
-- ve qué ni quién puede cambiar qué
--
-- El problema, medido en la base real
--   - Con sesión abierta, products y current_product_prices tardan cerca de 0.3 s cada una y lessons 0.15 s. is_admin() se
--     calcula en cada renglón, y las reglas de escritura de blocks, lessons y quizzes eran FOR ALL, así que también
--     corrían al leer, renglón por renglón. Con 30 alumnos entrando a la vez las consultas se forman y topan con el límite
--     de 8 s
--
-- Qué cambia
--   - Toda política con is_admin() suelto lo calcula una vez por consulta, como hizo 20270116000902_rls_initplan.sql con
--     auth.uid(). is_admin() no recibe nada del renglón, así que el resultado es el mismo
--   - blocks_write, lessons_write y quizzes_manage se parten en insertar, cambiar y borrar, con la misma condición. Leer no
--     pierde nada, porque blocks_select, lessons_select y quizzes_select ya incluyen a quien puede editar
--
-- Lo que hay que saber
--   - La página se puede publicar antes o después
--   - Bloquea un momento las tablas con políticas. Se aplica con poco tráfico
--   - Si una migración vieja que crea blocks_write, lessons_write o quizzes_manage se vuelve a correr, después va esta
--
-- Cómo deshacerla. Borrar las nueve políticas nuevas y crear las tres de antes, for all to authenticated, con la misma
-- condición en using y en with check. El (select is_admin()) no hace falta deshacerlo
--
-- Es idempotente. No toca datos. No edita las migraciones anteriores

-- ===================================================================== Escribir ya no se revisa al leer
drop policy if exists blocks_write on public.blocks;
drop policy if exists blocks_insert on public.blocks;
drop policy if exists blocks_update on public.blocks;
drop policy if exists blocks_delete on public.blocks;
create policy blocks_insert on public.blocks for insert to authenticated
  with check (public.can_manage_subject(subject_id));
create policy blocks_update on public.blocks for update to authenticated
  using (public.can_manage_subject(subject_id)) with check (public.can_manage_subject(subject_id));
create policy blocks_delete on public.blocks for delete to authenticated
  using (public.can_manage_subject(subject_id));

drop policy if exists lessons_write on public.lessons;
drop policy if exists lessons_insert on public.lessons;
drop policy if exists lessons_update on public.lessons;
drop policy if exists lessons_delete on public.lessons;
create policy lessons_insert on public.lessons for insert to authenticated
  with check (status <> 'archived' and public.can_manage_block(block_id));
create policy lessons_update on public.lessons for update to authenticated
  using (status <> 'archived' and public.can_manage_block(block_id))
  with check (status <> 'archived' and public.can_manage_block(block_id));
create policy lessons_delete on public.lessons for delete to authenticated
  using (status <> 'archived' and public.can_manage_block(block_id));

drop policy if exists quizzes_manage on public.quizzes;
drop policy if exists quizzes_insert on public.quizzes;
drop policy if exists quizzes_update on public.quizzes;
drop policy if exists quizzes_delete on public.quizzes;
create policy quizzes_insert on public.quizzes for insert to authenticated
  with check (public.can_manage_quiz_scope(lesson_id, block_id, subject_id));
create policy quizzes_update on public.quizzes for update to authenticated
  using (public.can_manage_quiz_scope(lesson_id, block_id, subject_id))
  with check (public.can_manage_quiz_scope(lesson_id, block_id, subject_id));
create policy quizzes_delete on public.quizzes for delete to authenticated
  using (public.can_manage_quiz_scope(lesson_id, block_id, subject_id));

-- ===================================================================== is_admin() una vez por consulta
-- Si una tabla está ocupada se detiene en 5 segundos y no cambia nada, en lugar de dejar formada a la página
do $$
declare
  p record;
  v_qual text;
  v_check text;
  v_sql text;
begin
  perform set_config('lock_timeout', '5s', true);
  for p in
    select tablename, policyname, qual, with_check
    from pg_policies
    where schemaname = 'public'
      and (coalesce(qual, '') || ' ' || coalesce(with_check, '')) ~ '(?<!SELECT )\mis_admin\(\)'
  loop
    v_qual := regexp_replace(p.qual, '(?<!SELECT )\mis_admin\(\)', '( SELECT is_admin() AS is_admin)', 'g');
    v_check := regexp_replace(p.with_check, '(?<!SELECT )\mis_admin\(\)', '( SELECT is_admin() AS is_admin)', 'g');
    v_sql := format('alter policy %I on public.%I', p.policyname, p.tablename);
    if v_qual is not null then v_sql := v_sql || format(' using (%s)', v_qual); end if;
    if v_check is not null then v_sql := v_sql || format(' with check (%s)', v_check); end if;
    execute v_sql;
  end loop;
end $$;
