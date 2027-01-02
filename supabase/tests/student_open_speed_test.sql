-- Pruebas de abrir la app y la tienda sin cargar de más la base (20270216000001_reminder_time_zones.sql y
-- 20270216000002_student_read_speed.sql). Usuarios y catálogo propios (prefijo so) dentro de una transacción que se deshace
-- al final
--   Z1  known_time_zone contesta lo mismo que pg_timezone_names en una muestra de zonas, en las de México y en las que no
--       existen, y ninguna sesión la llama directo
--   Z2  las tres funciones que la usan ya no leen pg_timezone_names y conservan sus permisos
--   F1  ninguna política calcula is_admin() en cada renglón, y las de escritura ya no corren al leer
--   V1  lo que lee cada persona es idéntico con las reglas de antes y con las nuevas, en todas las tablas con reglas
--   E1  lo que cada persona puede insertar, cambiar y borrar es idéntico con las reglas de antes y con las nuevas
--   C1  las comparaciones de V1 y E1 sí ven diferencias entre personas, para que no pasen por vacías
--   R1  repetir las migraciones no cambia ninguna política
\set ON_ERROR_STOP on
-- run.sh vuelve a correr migraciones viejas después de todas, que regresan políticas a su forma anterior. Aquí se corre
-- otra vez para dejar la base en el orden del proyecto real
\ir ../migrations/20270216000001_reminder_time_zones.sql
\ir ../migrations/20270216000002_student_read_speed.sql

create or replace function pg_temp.id(k text) returns uuid language sql immutable as $$
  select md5('so:' || k)::uuid
$$;

-- Cambia de persona. anon y nadie no tienen cuenta
create or replace function pg_temp.soy(k text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', '', true);
  if k = 'anon' then
    perform set_config('request.jwt.claims', '{"role":"anon"}', true);
    execute 'set local role anon';
  elsif k = 'nadie' then
    perform set_config('request.jwt.claims', '{"role":"authenticated"}', true);
    execute 'set local role authenticated';
  else
    perform set_config('request.jwt.claims',
      jsonb_build_object('sub', pg_temp.id(k)::text, 'role', 'authenticated', 'aal', 'aal2')::text, true);
    execute 'set local role authenticated';
  end if;
end $$;

create or replace function pg_temp.expect(ok boolean, msg text) returns void language plpgsql as $$
begin
  if not coalesce(ok, false) then raise exception 'FALLA %', msg; end if;
end $$;

-- Las filas de una consulta en orden, o el código del error
create or replace function pg_temp.lee(k text, q text) returns text language plpgsql as $$
declare
  r text;
begin
  perform pg_temp.soy(k);
  begin
    execute format('select coalesce(string_agg(x::text, '','' order by x::text), ''vacio'') from (%s) s(x)', q) into r;
  exception when others then
    r := 'error ' || sqlstate;
  end;
  execute 'reset role';
  return r;
end $$;

-- Cuántas filas tocó una escritura, o el código del error. Nunca se queda guardada
create or replace function pg_temp.escribe(k text, q text) returns text language plpgsql as $$
declare
  r text;
  n integer;
begin
  perform pg_temp.soy(k);
  begin
    execute q;
    get diagnostics n = row_count;
    raise exception using errcode = 'S0S0S', message = n::text;
  exception
    when sqlstate 'S0S0S' then r := 'filas ' || sqlerrm;
    when others then r := 'error ' || sqlstate;
  end;
  execute 'reset role';
  return r;
end $$;

-- Las reglas como estaban antes de la migración
create or replace function pg_temp.reglas_de_antes() returns void language plpgsql as $$
declare
  p record;
  v_sql text;
begin
  for p in
    select tablename, policyname, qual, with_check from pg_policies
    where schemaname = 'public' and (coalesce(qual, '') || ' ' || coalesce(with_check, '')) like '%SELECT is_admin() AS is_admin%'
  loop
    v_sql := format('alter policy %I on public.%I', p.policyname, p.tablename);
    if p.qual is not null then
      v_sql := v_sql || format(' using (%s)', replace(p.qual, '( SELECT is_admin() AS is_admin)', 'is_admin()'));
    end if;
    if p.with_check is not null then
      v_sql := v_sql || format(' with check (%s)', replace(p.with_check, '( SELECT is_admin() AS is_admin)', 'is_admin()'));
    end if;
    execute v_sql;
  end loop;
  drop policy blocks_insert on public.blocks;
  drop policy blocks_update on public.blocks;
  drop policy blocks_delete on public.blocks;
  drop policy lessons_insert on public.lessons;
  drop policy lessons_update on public.lessons;
  drop policy lessons_delete on public.lessons;
  drop policy quizzes_insert on public.quizzes;
  drop policy quizzes_update on public.quizzes;
  drop policy quizzes_delete on public.quizzes;
  create policy blocks_write on public.blocks for all to authenticated
    using (public.can_manage_subject(subject_id)) with check (public.can_manage_subject(subject_id));
  create policy lessons_write on public.lessons for all to authenticated
    using (status <> 'archived' and public.can_manage_block(block_id))
    with check (status <> 'archived' and public.can_manage_block(block_id));
  create policy quizzes_manage on public.quizzes for all to authenticated
    using (public.can_manage_quiz_scope(lesson_id, block_id, subject_id))
    with check (public.can_manage_quiz_scope(lesson_id, block_id, subject_id));
end $$;

-- ===================================================================== Z1 y Z2. Zonas horarias
do $$
declare
  v text;
  v_n integer;
begin
  -- Una muestra, porque cada zona fuera de la lista vuelve a leer todas del disco
  select string_agg(z.name, ', ') into v
    from (select name from pg_catalog.pg_timezone_names
      where name like 'America/%' and name ~ 'Me|Mex|Can|Mont|Tij|Herm|Chih|Maz|Mata|Bah|Jua|Oji'
        or name in ('UTC', 'Europe/Madrid', 'Asia/Tokyo')) z
    where not public.known_time_zone(z.name);
  perform pg_temp.expect(v is null, 'Z1. No reconoce zonas que la base sí conoce ' || coalesce(v, ''));
  select string_agg(z, ', ') into v
    from unnest(array['Marte/Olimpo', 'america/merida', 'America/Merida ', '', 'Merida', 'UTC+6', '+05:00']) z
    where public.known_time_zone(z) is distinct from exists (select 1 from pg_catalog.pg_timezone_names n where n.name = z);
  perform pg_temp.expect(v is null, 'Z1. Contesta distinto que la base en ' || coalesce(v, ''));
  perform pg_temp.expect(public.known_time_zone(null) is false, 'Z1. Sin zona debía ser falso');
  select string_agg(m[1], ', ') filter (where not exists (select 1 from pg_catalog.pg_timezone_names n where n.name = m[1])),
      count(*) into v, v_n
    from regexp_matches(pg_get_functiondef('public.known_time_zone(text)'::regprocedure), '''(America/[A-Za-z_]+)''', 'g') m;
  perform pg_temp.expect(v is null and v_n = 10,
    'Z1. La lista de México no trae diez zonas o trae alguna que la base no conoce ' || coalesce(v, ''));
  perform pg_temp.expect(
    not has_function_privilege('anon', 'public.known_time_zone(text)', 'execute')
    and not has_function_privilege('authenticated', 'public.known_time_zone(text)', 'execute')
    and not has_function_privilege('service_role', 'public.known_time_zone(text)', 'execute'),
    'Z1. known_time_zone es interna');
  perform pg_temp.expect(
    not exists (
      select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace
        and p.proname in ('reminder_prefs_json', 'my_reminder_prefs', 'set_reminder_prefs', 'put_due_snapshot')
        and (pg_get_functiondef(p.oid) like '%pg_timezone_names%' or not p.prosecdef)),
    'Z2. Un recordatorio todavía lee todas las zonas del disco o perdió security definer');
  perform pg_temp.expect(
    has_function_privilege('authenticated', 'public.set_reminder_prefs(boolean,integer,integer[],boolean,text)', 'execute')
    and has_function_privilege('authenticated', 'public.put_due_snapshot(jsonb)', 'execute')
    and not has_function_privilege('anon', 'public.set_reminder_prefs(boolean,integer,integer[],boolean,text)', 'execute')
    and not has_function_privilege('anon', 'public.put_due_snapshot(jsonb)', 'execute')
    and not has_function_privilege('authenticated', 'public.reminder_prefs_json(uuid)', 'execute')
    and not has_function_privilege('anon', 'public.reminder_prefs_json(uuid)', 'execute'),
    'Z2. Cambiaron los permisos de los recordatorios');
end $$;

-- ===================================================================== F1. Forma de las reglas
do $$
declare
  v text;
begin
  select string_agg(tablename || '.' || policyname, ', ') into v from pg_policies
    where schemaname = 'public'
      and (coalesce(qual, '') || ' ' || coalesce(with_check, '')) ~ '(?<!SELECT )\mis_admin\(\)';
  perform pg_temp.expect(v is null, 'F1. Políticas que calculan is_admin() en cada renglón ' || coalesce(v, ''));
  select string_agg(tablename || '.' || policyname, ', ') into v from pg_policies
    where schemaname = 'public' and tablename in ('blocks', 'lessons', 'quizzes') and cmd = 'ALL';
  perform pg_temp.expect(v is null, 'F1. Una regla de escritura todavía corre al leer ' || coalesce(v, ''));
end $$;

begin;
-- ===================================================================== Preparación, como dueño de la base
insert into auth.users (id, email, raw_user_meta_data) values
  (pg_temp.id('adm'), 'so-admin@x.mx', '{"alias":"SO Admin"}'),
  (pg_temp.id('in1'), 'so-instructor1@x.mx', '{"alias":"SO Instructor 1"}'),
  (pg_temp.id('in2'), 'so-instructor2@x.mx', '{"alias":"SO Instructor 2"}'),
  (pg_temp.id('u1'), 'so-con-acceso@x.mx', '{"alias":"SO Con acceso"}'),
  (pg_temp.id('u2'), 'so-sin-acceso@x.mx', '{"alias":"SO Sin acceso"}');
update public.user_roles set role = 'admin' where user_id = pg_temp.id('adm');
update public.user_roles set role = 'instructor' where user_id in (pg_temp.id('in1'), pg_temp.id('in2'));

-- S1 publicada de in1 con todo tipo de estados. S2 publicada de in2. S3 en borrador y S4 escondida, las dos de in1
insert into public.subjects (id, slug, title, instructor_id, status, position) values
  (pg_temp.id('S1'), 'so-s1', 'SO Anatomía', pg_temp.id('in1'), 'published', 981),
  (pg_temp.id('S2'), 'so-s2', 'SO Bioquímica', pg_temp.id('in2'), 'published', 982),
  (pg_temp.id('S3'), 'so-s3', 'SO Borrador', pg_temp.id('in1'), 'draft', 983),
  (pg_temp.id('S4'), 'so-s4', 'SO Escondida', pg_temp.id('in1'), 'hidden', 984);
insert into public.blocks (id, subject_id, slug, title, status, position) values
  (pg_temp.id('B1'), pg_temp.id('S1'), 'so-b1', 'SO Unidad', 'published', 1),
  (pg_temp.id('B2'), pg_temp.id('S1'), 'so-b2', 'SO Unidad en borrador', 'draft', 2),
  (pg_temp.id('B3'), pg_temp.id('S2'), 'so-b3', 'SO Unidad ajena', 'published', 1),
  (pg_temp.id('B4'), pg_temp.id('S3'), 'so-b4', 'SO Publicada en curso en borrador', 'published', 1),
  (pg_temp.id('B5'), pg_temp.id('S4'), 'so-b5', 'SO Publicada en curso escondido', 'published', 1);
insert into public.lessons (id, block_id, title, status, position, duration_seconds) values
  (pg_temp.id('L1'), pg_temp.id('B1'), 'SO Publicada', 'published', 1, 600),
  (pg_temp.id('L2'), pg_temp.id('B1'), 'SO Borrador', 'draft', 2, 600),
  (pg_temp.id('L3'), pg_temp.id('B1'), 'SO Escondida', 'hidden', 3, 600),
  (pg_temp.id('L4'), pg_temp.id('B1'), 'SO Archivada', 'archived', 4, 600),
  (pg_temp.id('L5'), pg_temp.id('B2'), 'SO Publicada en unidad en borrador', 'published', 1, 600),
  (pg_temp.id('L6'), pg_temp.id('B3'), 'SO Ajena', 'published', 1, 600),
  (pg_temp.id('L7'), pg_temp.id('B4'), 'SO De curso en borrador', 'published', 1, 600),
  (pg_temp.id('L8'), pg_temp.id('B5'), 'SO De curso escondido', 'published', 1, 600);
insert into public.quizzes (id, lesson_id, block_id, subject_id, title, status, position) values
  (pg_temp.id('Q1'), pg_temp.id('L1'), null, null, 'SO De clase', 'draft', 1),
  (pg_temp.id('Q2'), null, pg_temp.id('B1'), null, 'SO De unidad', 'draft', 2),
  (pg_temp.id('Q3'), null, null, pg_temp.id('S2'), 'SO De curso ajeno', 'draft', 3),
  (pg_temp.id('Q4'), pg_temp.id('L4'), null, null, 'SO De clase archivada', 'draft', 4);
insert into public.products (id, kind, lesson_id, block_id, subject_id, access_months, visible) values
  (pg_temp.id('P1'), 'subject', null, null, pg_temp.id('S1'), 12, true),
  (pg_temp.id('P2'), 'block', null, pg_temp.id('B1'), null, 12, true),
  (pg_temp.id('P3'), 'lesson', pg_temp.id('L1'), null, null, 12, true),
  (pg_temp.id('P4'), 'lesson', pg_temp.id('L2'), null, null, 12, true),
  (pg_temp.id('P5'), 'lesson', pg_temp.id('L6'), null, null, 12, false),
  (pg_temp.id('P6'), 'subject', null, null, pg_temp.id('S4'), 12, true)
  on conflict do nothing;
insert into public.product_prices (product_id, amount_mxn, billing, valid_from)
  select p.id, 100, 'one_time', now() - interval '1 minute' from public.products p where p.id in
    (pg_temp.id('P1'), pg_temp.id('P2'), pg_temp.id('P3'), pg_temp.id('P4'), pg_temp.id('P5'), pg_temp.id('P6'));
insert into public.product_prices (product_id, amount_mxn, billing, valid_from)
  select p.id, 50, 'one_time', now() + interval '2 days' from public.products p where p.id = pg_temp.id('P1');
select public.grant_access(pg_temp.id('u1'), 'subject', pg_temp.id('S1'), now() - interval '1 day',
  now() + interval '100 days', 'migration');

-- Todo lo que se lee. Cada tabla con reglas, por su llave, y lo que lee la tienda con sus columnas
create temp table lecturas as
  select 'tabla ' || c.relname as que,
    format('select (%s)::text from public.%I', (
      select string_agg(format('%I::text', a.attname), ' || ''/'' || ' order by k.ord)
      from pg_index i cross join lateral unnest(i.indkey::smallint[]) with ordinality k(num, ord)
        join pg_attribute a on a.attrelid = i.indrelid and a.attnum = k.num
      where i.indrelid = c.oid and i.indisprimary), c.relname) as q
  from pg_class c
  where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
    and exists (select 1 from pg_policy p where p.polrelid = c.oid)
    and exists (select 1 from pg_index i where i.indrelid = c.oid and i.indisprimary)
  union all select 'precios vigentes', 'select product_id::text || ''/'' || amount_mxn || ''/'' || billing from public.current_product_prices';

-- Lo que se intenta escribir. id es de quien escribe cuando hace falta
create temp table escrituras (que text, q text);
insert into escrituras values
  ('unidad nueva en S1', $q$insert into public.blocks (subject_id, slug, title) values (pg_temp.id('S1'), 'so-nueva', 'SO Nueva')$q$),
  ('unidad nueva en S2', $q$insert into public.blocks (subject_id, slug, title) values (pg_temp.id('S2'), 'so-nueva', 'SO Nueva')$q$),
  ('unidad nueva que regresa su id', $q$insert into public.blocks (subject_id, slug, title) values (pg_temp.id('S3'), 'so-nueva', 'SO Nueva') returning id$q$),
  ('cambiar B1', $q$update public.blocks set title = 'SO Otra' where id = pg_temp.id('B1')$q$),
  ('cambiar todas las unidades', $q$update public.blocks set description = 'x' where title like 'SO %'$q$),
  ('mover B2 al curso ajeno', $q$update public.blocks set subject_id = pg_temp.id('S2') where id = pg_temp.id('B2')$q$),
  ('borrar B2', $q$delete from public.blocks where id = pg_temp.id('B2')$q$),
  ('borrar B3', $q$delete from public.blocks where id = pg_temp.id('B3')$q$),
  ('clase nueva en B1', $q$insert into public.lessons (block_id, title) values (pg_temp.id('B1'), 'SO Nueva')$q$),
  ('clase nueva en B3', $q$insert into public.lessons (block_id, title) values (pg_temp.id('B3'), 'SO Nueva')$q$),
  ('clase nueva archivada', $q$insert into public.lessons (block_id, title, status) values (pg_temp.id('B1'), 'SO Nueva', 'archived')$q$),
  ('clase nueva que regresa su id', $q$insert into public.lessons (block_id, title) values (pg_temp.id('B2'), 'SO Nueva') returning id$q$),
  ('cambiar L2', $q$update public.lessons set title = 'SO Otra' where id = pg_temp.id('L2')$q$),
  ('cambiar la archivada', $q$update public.lessons set title = 'SO Otra' where id = pg_temp.id('L4')$q$),
  ('archivar L2', $q$update public.lessons set status = 'archived' where id = pg_temp.id('L2')$q$),
  ('mover L2 a la unidad ajena', $q$update public.lessons set block_id = pg_temp.id('B3') where id = pg_temp.id('L2')$q$),
  ('cambiar todas las clases', $q$update public.lessons set description = 'x' where title like 'SO %'$q$),
  ('borrar L2', $q$delete from public.lessons where id = pg_temp.id('L2')$q$),
  ('borrar L6', $q$delete from public.lessons where id = pg_temp.id('L6')$q$),
  ('cuestionario nuevo en L1', $q$insert into public.quizzes (lesson_id, title) values (pg_temp.id('L1'), 'SO Nuevo')$q$),
  ('cuestionario nuevo en S2', $q$insert into public.quizzes (subject_id, title) values (pg_temp.id('S2'), 'SO Nuevo')$q$),
  ('cambiar Q2', $q$update public.quizzes set title = 'SO Otro' where id = pg_temp.id('Q2')$q$),
  ('cambiar todos los cuestionarios', $q$update public.quizzes set position = 9 where title like 'SO %'$q$),
  ('mover Q2 al curso ajeno', $q$update public.quizzes set block_id = null, subject_id = pg_temp.id('S2') where id = pg_temp.id('Q2')$q$),
  ('borrar Q2', $q$delete from public.quizzes where id = pg_temp.id('Q2')$q$),
  ('borrar Q3', $q$delete from public.quizzes where id = pg_temp.id('Q3')$q$),
  ('curso nuevo sin instructor', $q$insert into public.subjects (slug, title) values ('so-nuevo', 'SO Nuevo')$q$),
  ('curso nuevo de in1', $q$insert into public.subjects (slug, title, instructor_id) values ('so-nuevo', 'SO Nuevo', pg_temp.id('in1'))$q$),
  ('cambiar S1', $q$update public.subjects set title = 'SO Otro' where id = pg_temp.id('S1')$q$),
  ('regalar S1 a in2', $q$update public.subjects set instructor_id = pg_temp.id('in2') where id = pg_temp.id('S1')$q$),
  ('borrar S3', $q$delete from public.subjects where id = pg_temp.id('S3')$q$),
  ('producto nuevo', $q$insert into public.products (kind, block_id, access_months, visible) values ('block', pg_temp.id('B3'), 12, false)$q$),
  ('esconder P1', $q$update public.products set visible = false where id = pg_temp.id('P1')$q$),
  ('precio nuevo', $q$insert into public.product_prices (product_id, amount_mxn, billing) values (pg_temp.id('P1'), 1, 'one_time')$q$),
  ('cambiar un ajuste', $q$update public.platform_settings set value = value where key = 'feature_flags'$q$),
  ('invitar', $q$insert into public.signup_invitations (email) values ('so-invitado@x.mx')$q$),
  ('crear o cambiar B1 en un paso', $q$insert into public.blocks (id, subject_id, slug, title) values (pg_temp.id('B1'), pg_temp.id('S1'), 'so-b1', 'SO Otra') on conflict (id) do update set title = excluded.title$q$),
  ('darse un rol', $q$update public.user_roles set role = 'admin' where user_id = auth.uid()$q$);

create temp table quienes (k text);
insert into quienes values ('adm'), ('in1'), ('in2'), ('u1'), ('u2'), ('anon'), ('nadie');
grant select on lecturas, escrituras, quienes to public;

create temp table nuevas as
  select k, 'lee' as tipo, que, pg_temp.lee(k, q) as r from quienes cross join lecturas
  union all select k, 'escribe', que, pg_temp.escribe(k, q) from quienes cross join escrituras;

-- ===================================================================== C1. La comparación sí distingue
do $$
declare
  ve text[];
begin
  select array_agg(r order by k) into ve from nuevas where tipo = 'lee' and que = 'tabla lessons' and k in ('adm', 'in1', 'u2', 'anon');
  perform pg_temp.expect(ve[1] like '%' || pg_temp.id('L2') || '%', 'C1. El admin debía ver el borrador');
  perform pg_temp.expect(
    (select r like '%' || pg_temp.id('L2') || '%' and r like '%' || pg_temp.id('L7') || '%' and r not like '%' || pg_temp.id('L4') || '%'
      from nuevas where tipo = 'lee' and que = 'tabla lessons' and k = 'in1'),
    'C1. El instructor debía ver sus borradores y no la archivada');
  perform pg_temp.expect(
    (select bool_and(r like '%' || pg_temp.id('L1') || '%' and r like '%' || pg_temp.id('L6') || '%'
        and r not like '%' || pg_temp.id('L2') || '%' and r not like '%' || pg_temp.id('L3') || '%'
        and r not like '%' || pg_temp.id('L5') || '%' and r not like '%' || pg_temp.id('L7') || '%'
        and r not like '%' || pg_temp.id('L8') || '%')
      from nuevas where tipo = 'lee' and que = 'tabla lessons' and k in ('u1', 'u2', 'anon')),
    'C1. El alumno y el visitante debían ver solo lo publicado en curso publicado');
  perform pg_temp.expect(
    (select bool_and(r like '%' || pg_temp.id('P1') || '/100%' and r not like '%' || pg_temp.id('P4') || '%' and r not like '%' || pg_temp.id('P1') || '/50.%')
      from nuevas where que = 'precios vigentes' and k in ('u1', 'u2', 'anon')),
    'C1. La tienda debía dar el precio vigente de lo publicado y nada más');
  perform pg_temp.expect(
    (select r from nuevas where tipo = 'escribe' and que = 'cambiar B1' and k = 'in1') = 'filas 1'
    and (select r from nuevas where tipo = 'escribe' and que = 'cambiar B1' and k = 'in2') = 'filas 0'
    and (select r from nuevas where tipo = 'escribe' and que = 'cambiar B1' and k = 'u1') = 'filas 0'
    and (select r from nuevas where tipo = 'escribe' and que = 'unidad nueva en S1' and k = 'in1') = 'filas 1'
    and (select r from nuevas where tipo = 'escribe' and que = 'unidad nueva en S1' and k = 'u1') = 'error 42501'
    and (select r from nuevas where tipo = 'escribe' and que = 'unidad nueva que regresa su id' and k = 'in1') = 'filas 1'
    and (select r from nuevas where tipo = 'escribe' and que = 'clase nueva en B3' and k = 'in1') = 'error 42501'
    and (select r from nuevas where tipo = 'escribe' and que = 'clase nueva que regresa su id' and k = 'in1') = 'filas 1'
    and (select r from nuevas where tipo = 'escribe' and que = 'cambiar Q2' and k = 'in1') = 'filas 1'
    and (select r from nuevas where tipo = 'escribe' and que = 'cambiar Q2' and k = 'u1') = 'filas 0',
    'C1. Una escritura del dueño o del ajeno no salió como debía');
end $$;

-- ===================================================================== V1 y E1. Antes y después
select pg_temp.reglas_de_antes();
create temp table viejas as
  select k, 'lee' as tipo, que, pg_temp.lee(k, q) as r from quienes cross join lecturas
  union all select k, 'escribe', que, pg_temp.escribe(k, q) from quienes cross join escrituras;
do $$
declare
  v text;
begin
  select string_agg(format('%s %s %s. Antes %s, ahora %s', n.k, n.tipo, n.que, left(v.r, 80), left(n.r, 80)), E'\n') into v
  from nuevas n join viejas v using (k, tipo, que) where n.r is distinct from v.r;
  perform pg_temp.expect(v is null, E'V1 y E1. Las reglas nuevas no contestan lo mismo\n' || coalesce(v, ''));
  perform pg_temp.expect((select count(*) from nuevas) = (select count(*) from viejas) and (select count(*) from nuevas) > 300,
    'V1 y E1. Faltaron casos por comparar');
end $$;
rollback;

-- ===================================================================== R1. Repetir no cambia nada
begin;
create temp table so_antes as select tablename, policyname, cmd, qual, with_check from pg_policies where schemaname = 'public';
\ir ../migrations/20270216000001_reminder_time_zones.sql
\ir ../migrations/20270216000002_student_read_speed.sql
do $$
begin
  if exists (
    (select tablename, policyname, cmd, qual, with_check from pg_policies where schemaname = 'public' except select * from so_antes)
    union all
    (select * from so_antes except select tablename, policyname, cmd, qual, with_check from pg_policies where schemaname = 'public')
  ) then
    raise exception 'FALLA R1. Repetir la migración cambió alguna política';
  end if;
end $$;
rollback;
\echo 'TODAS LAS PRUEBAS DE ABRIR LA APP SIN CARGAR LA BASE PASARON'
