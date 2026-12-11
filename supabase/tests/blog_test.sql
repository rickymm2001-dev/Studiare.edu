-- Pruebas del blog (migración 20270105000001_blog.sql). Corre sobre la misma base que las demás, con usuarios propios
-- (prefijo b5) y dentro de una sola transacción que se deshace al final. Los textos de las entradas son de relleno, sin
-- contenido médico. Una consulta no ve lo que escribe una función volátil llamada en esa misma sentencia, así que cada
-- escritura va en una sentencia y cada lectura de su efecto en otra
-- Prueba
--   B1  la tabla no se lee ni se escribe directo, y la bitácora conserva sus tipos y suma los nuevos
--   B2  quién puede usar las funciones del admin
--   B3  validaciones con su hint
--   B4  crear y editar una entrada, dirección única
--   B5  lectura pública. Borrador no sale, publicada sí, sin id ni correo, solo columnas públicas
--   B6  orden, páginas y tope de la lista pública
--   B7  publicar, despublicar y editar una publicada, con bitácora
\set ON_ERROR_STOP on

create or replace function pg_temp.id(k text) returns uuid language plpgsql immutable as $$
declare
  v text := '{
    "adm": "95000000-0000-0000-0000-0000000000a1",
    "ins": "95000000-0000-0000-0000-0000000000b1",
    "s1": "95000000-0000-0000-0000-0000000000c1",
    "ZZ": "95ffffff-ffff-ffff-ffff-ffffffffffff"
  }';
begin
  if v::jsonb ->> k is null then raise exception 'Llave de prueba desconocida %', k; end if;
  return (v::jsonb ->> k)::uuid;
end $$;

create or replace function pg_temp.as_user(k text, sid text default null, aal text default 'aal2')
returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config(
    'request.jwt.claims',
    (jsonb_build_object('sub', pg_temp.id(k)::text, 'role', 'authenticated', 'aal', aal)
      || case when sid is null then '{}'::jsonb else jsonb_build_object('session_id', sid) end)::text,
    true
  );
  execute 'set local role authenticated';
end $$;

create or replace function pg_temp.as_no_session() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '{"role":"authenticated"}', true);
  execute 'set local role authenticated';
end $$;

create or replace function pg_temp.as_anon() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  execute 'set local role anon';
end $$;

create or replace function pg_temp.expect(ok boolean, msg text) returns void language plpgsql as $$
begin
  if not coalesce(ok, false) then raise exception 'FALLA %', msg; end if;
end $$;

create or replace function pg_temp.state(stmt text) returns text language plpgsql as $$
begin
  execute stmt;
  return 'ok';
exception when others then
  return sqlstate;
end $$;

create or replace function pg_temp.hint(stmt text) returns text language plpgsql as $$
declare
  h text;
begin
  execute stmt;
  return 'ok';
exception when others then
  get stacked diagnostics h = pg_exception_hint;
  return coalesce(h, sqlstate);
end $$;

-- ===================================================================== Preparación, dentro de la transacción
begin;

insert into auth.users (id, email, raw_user_meta_data) values
  (pg_temp.id('adm'), 'b5-admin@x.mx', '{"alias":"B5 Admin"}'),
  (pg_temp.id('ins'), 'b5-instructor@x.mx', '{"alias":"B5 Instructor"}'),
  (pg_temp.id('s1'), 'b5-alumno1@x.mx', '{"alias":"B5 Ana"}');
update public.user_roles set role = 'admin' where user_id = pg_temp.id('adm');
update public.user_roles set role = 'instructor' where user_id = pg_temp.id('ins');

-- ===================================================================== B1. La tabla y la bitácora
select pg_temp.expect(
  not has_table_privilege('anon', 'public.blog_posts', 'select,insert,update,delete')
  and not has_table_privilege('authenticated', 'public.blog_posts', 'select,insert,update,delete')
  and not has_table_privilege('service_role', 'public.blog_posts', 'select,insert,update,delete')
  and (select relrowsecurity from pg_class where oid = 'public.blog_posts'::regclass)
  and (select count(*) = 0 from pg_policies where schemaname = 'public' and tablename = 'blog_posts'),
  'B1. blog_posts tiene permisos o políticas para la API, o no tiene RLS');
select pg_temp.expect(
  (select count(*) = 0 from pg_trigger t where t.tgrelid = 'public.blog_posts'::regclass and not t.tgisinternal),
  'B1. blog_posts trae disparadores');
select pg_temp.as_anon();
select pg_temp.expect(
  pg_temp.state($q$select * from public.blog_posts$q$) = '42501'
  and pg_temp.state($q$select count(*) from public.blog_posts$q$) = '42501'
  and pg_temp.state($q$insert into public.blog_posts (slug, title, author_name) values ('b5-directo', 'Directo', 'Autor')$q$) = '42501',
  'B1. anon pudo leer o escribir blog_posts');
reset role;
select pg_temp.as_user('ins');
select pg_temp.expect(
  pg_temp.state($q$select * from public.blog_posts$q$) = '42501'
  and pg_temp.state($q$update public.blog_posts set status = 'published'$q$) = '42501'
  and pg_temp.state($q$insert into public.blog_posts (slug, title, author_name) values ('b5-directo', 'Directo', 'Autor')$q$) = '42501',
  'B1. Una sesión pudo leer o escribir blog_posts directo');
reset role;
select pg_temp.expect(
  (select pg_get_constraintdef(oid) ~ 'blog_post_saved' and pg_get_constraintdef(oid) ~ 'blog_post_published'
     and pg_get_constraintdef(oid) ~ 'blog_post_unpublished'
     and pg_get_constraintdef(oid) ~ 'access_granted' and pg_get_constraintdef(oid) ~ 'alert_attended'
   from pg_constraint where conrelid = 'public.admin_course_actions'::regclass and conname = 'admin_course_actions_action_check'),
  'B1. El check de la bitácora perdió tipos o no sumó los nuevos');
-- Borrar la cuenta que creó una entrada no borra la entrada
select pg_temp.expect(
  (select count(*) = 1 from pg_constraint
   where conrelid = 'public.blog_posts'::regclass and contype = 'f' and confdeltype = 'n'),
  'B1. La llave created_by no deja la entrada al borrar la cuenta');
-- La base misma cuida el slug, el estado y la fecha, aunque alguien escriba sin pasar por las funciones
select pg_temp.expect(
  pg_temp.state($q$insert into public.blog_posts (slug, title, author_name) values ('Mal Slug', 'Titulo', 'Autor')$q$) = '23514'
  and pg_temp.state($q$insert into public.blog_posts (slug, title, author_name, status) values ('b5-sin-fecha', 'Titulo', 'Autor', 'published')$q$) = '23514'
  and pg_temp.state($q$insert into public.blog_posts (slug, title, author_name, status, published_at) values ('b5-sin-texto', 'Titulo', 'Autor', 'published', now())$q$) = '23514'
  and pg_temp.state($q$insert into public.blog_posts (slug, title, author_name, status) values ('b5-estado', 'Titulo', 'Autor', 'archivada')$q$) = '23514',
  'B1. La tabla aceptó un slug, un estado o una fecha inválidos');

-- ===================================================================== B2. Quién puede usar las funciones del admin
select pg_temp.as_no_session();
select pg_temp.expect(
  pg_temp.state($q$select * from public.admin_list_blog_posts()$q$) = '28000'
  and pg_temp.state($q$select public.admin_save_blog_post(null, 'b5-sin-sesion', 'Titulo', 'Resumen', 'Cuerpo', 'Autor')$q$) = '28000',
  'B2. Sin sesión se pudo usar el editor del blog');
reset role;
select pg_temp.as_user('s1');
select pg_temp.expect(
  pg_temp.state($q$select * from public.admin_list_blog_posts()$q$) = '42501'
  and pg_temp.state($q$select public.admin_save_blog_post(null, 'b5-alumno', 'Titulo', 'Resumen', 'Cuerpo', 'Autor')$q$) = '42501'
  and pg_temp.state(format($q$select public.admin_set_blog_post_status(%L, 'published')$q$, pg_temp.id('ZZ'))) = '42501',
  'B2. Un alumno pudo usar el editor del blog');
reset role;
select pg_temp.as_user('ins');
select pg_temp.expect(
  pg_temp.state($q$select * from public.admin_list_blog_posts()$q$) = '42501'
  and pg_temp.state($q$select public.admin_save_blog_post(null, 'b5-instructor', 'Titulo', 'Resumen', 'Cuerpo', 'Autor')$q$) = '42501'
  and pg_temp.state(format($q$select public.admin_set_blog_post_status(%L, 'published')$q$, pg_temp.id('ZZ'))) = '42501',
  'B2. Un instructor pudo usar el editor del blog');
reset role;
select pg_temp.as_anon();
select pg_temp.expect(
  pg_temp.state($q$select * from public.admin_list_blog_posts()$q$) = '42501'
  and pg_temp.state($q$select public.admin_save_blog_post(null, 'b5-anon', 'Titulo', 'Resumen', 'Cuerpo', 'Autor')$q$) = '42501'
  and pg_temp.state(format($q$select public.admin_set_blog_post_status(%L, 'published')$q$, pg_temp.id('ZZ'))) = '42501',
  'B2. anon pudo usar el editor del blog');
reset role;
select pg_temp.expect((select count(*) = 0 from public.blog_posts), 'B2. Un intento sin permiso dejó una entrada');

-- ===================================================================== B3. Validaciones
select pg_temp.as_user('adm');
select pg_temp.expect(
  pg_temp.hint($q$select public.admin_save_blog_post(null, 'ab', 'Titulo', 'Resumen', 'Cuerpo', 'Autor')$q$) = 'invalid_slug'
  and pg_temp.hint($q$select public.admin_save_blog_post(null, 'Dos Palabras', 'Titulo', 'Resumen', 'Cuerpo', 'Autor')$q$) = 'invalid_slug'
  and pg_temp.hint($q$select public.admin_save_blog_post(null, '-guion', 'Titulo', 'Resumen', 'Cuerpo', 'Autor')$q$) = 'invalid_slug'
  and pg_temp.hint($q$select public.admin_save_blog_post(null, 'doble--guion', 'Titulo', 'Resumen', 'Cuerpo', 'Autor')$q$) = 'invalid_slug'
  and pg_temp.hint($q$select public.admin_save_blog_post(null, 'con_guion_bajo', 'Titulo', 'Resumen', 'Cuerpo', 'Autor')$q$) = 'invalid_slug'
  and pg_temp.hint($q$select public.admin_save_blog_post(null, 'con/diagonal', 'Titulo', 'Resumen', 'Cuerpo', 'Autor')$q$) = 'invalid_slug'
  and pg_temp.hint(format($q$select public.admin_save_blog_post(null, %L, 'Titulo', 'Resumen', 'Cuerpo', 'Autor')$q$, repeat('a', 81))) = 'invalid_slug'
  and pg_temp.hint($q$select public.admin_save_blog_post(null, null, 'Titulo', 'Resumen', 'Cuerpo', 'Autor')$q$) = 'invalid_slug',
  'B3. Una dirección inválida no dio invalid_slug');
select pg_temp.expect(
  pg_temp.hint($q$select public.admin_save_blog_post(null, 'b5-valida', 'Ab', 'Resumen', 'Cuerpo', 'Autor')$q$) = 'invalid_title'
  and pg_temp.hint($q$select public.admin_save_blog_post(null, 'b5-valida', '   ', 'Resumen', 'Cuerpo', 'Autor')$q$) = 'invalid_title'
  and pg_temp.hint($q$select public.admin_save_blog_post(null, 'b5-valida', null, 'Resumen', 'Cuerpo', 'Autor')$q$) = 'invalid_title'
  and pg_temp.hint(format($q$select public.admin_save_blog_post(null, 'b5-valida', %L, 'Resumen', 'Cuerpo', 'Autor')$q$, repeat('t', 141))) = 'invalid_title',
  'B3. Un título inválido no dio invalid_title');
select pg_temp.expect(
  pg_temp.hint(format($q$select public.admin_save_blog_post(null, 'b5-valida', 'Titulo', %L, 'Cuerpo', 'Autor')$q$, repeat('r', 301))) = 'invalid_summary'
  and pg_temp.hint(format($q$select public.admin_save_blog_post(null, 'b5-valida', 'Titulo', 'Resumen', %L, 'Autor')$q$, repeat('c', 60001))) = 'invalid_body',
  'B3. Un resumen o un cuerpo demasiado largo no dio su hint');
select pg_temp.expect(
  pg_temp.hint($q$select public.admin_save_blog_post(null, 'b5-valida', 'Titulo', 'Resumen', 'Cuerpo', 'A')$q$) = 'invalid_author'
  and pg_temp.hint($q$select public.admin_save_blog_post(null, 'b5-valida', 'Titulo', 'Resumen', 'Cuerpo', null)$q$) = 'invalid_author'
  and pg_temp.hint(format($q$select public.admin_save_blog_post(null, 'b5-valida', 'Titulo', 'Resumen', 'Cuerpo', %L)$q$, repeat('n', 81))) = 'invalid_author'
  and pg_temp.hint($q$select public.admin_save_blog_post(null, 'b5-valida', 'Titulo', 'Resumen', 'Cuerpo', 'autor@correo.mx')$q$) = 'invalid_author',
  'B3. Un autor inválido no dio invalid_author');
select pg_temp.expect(
  pg_temp.hint(format($q$select public.admin_save_blog_post(%L, 'b5-valida', 'Titulo', 'Resumen', 'Cuerpo', 'Autor')$q$, pg_temp.id('ZZ'))) = 'not_found'
  and pg_temp.hint(format($q$select public.admin_set_blog_post_status(%L, 'published')$q$, pg_temp.id('ZZ'))) = 'not_found'
  and pg_temp.hint(format($q$select public.admin_set_blog_post_status(%L, 'archivada')$q$, pg_temp.id('ZZ'))) = 'invalid_status'
  and pg_temp.hint(format($q$select public.admin_set_blog_post_status(%L, null)$q$, pg_temp.id('ZZ'))) = 'invalid_status',
  'B3. Una entrada que no existe o un estado inválido no dio su hint');
reset role;
select pg_temp.expect((select count(*) = 0 from public.blog_posts), 'B3. Un guardado inválido dejó una entrada');
select pg_temp.expect((select count(*) = 0 from public.admin_course_actions where action like 'blog_post_%'),
  'B3. Un guardado inválido dejó renglón en la bitácora');

-- ===================================================================== B4. Crear y editar
select pg_temp.as_user('adm');
select set_config('b5.p1', public.admin_save_blog_post(
  null, '  B5-Primera-Entrada ', '  Entrada de prueba uno ', ' Resumen de relleno uno ', E'Texto de relleno uno.\n\nOtro párrafo.', ' Autor de prueba ')::text, true);
reset role;
select pg_temp.expect(
  (select slug = 'b5-primera-entrada' and title = 'Entrada de prueba uno' and summary = 'Resumen de relleno uno'
     and author_name = 'Autor de prueba' and status = 'draft' and published_at is null
     and created_by = pg_temp.id('adm') and body_md like 'Texto de relleno uno.%'
   from public.blog_posts where id = current_setting('b5.p1')::uuid),
  'B4. La entrada creada no quedó como borrador con sus textos recortados');
-- Una dirección repetida, al crear y al editar
select pg_temp.as_user('adm');
select pg_temp.expect(
  pg_temp.hint($q$select public.admin_save_blog_post(null, 'b5-primera-entrada', 'Otra', 'Resumen', 'Cuerpo', 'Autor')$q$) = 'slug_taken',
  'B4. Crear con una dirección repetida no dio slug_taken');
select set_config('b5.p2', public.admin_save_blog_post(
  null, 'b5-segunda-entrada', 'Entrada de prueba dos', 'Resumen de relleno dos', 'Texto de relleno dos.', 'Autor de prueba')::text, true);
reset role;
select pg_temp.as_user('adm');
select pg_temp.expect(
  pg_temp.hint(format($q$select public.admin_save_blog_post(%L, 'b5-primera-entrada', 'Entrada dos', 'Resumen', 'Cuerpo', 'Autor')$q$, current_setting('b5.p2'))) = 'slug_taken',
  'B4. Editar a la dirección de otra no dio slug_taken');
reset role;
select pg_temp.expect(
  (select count(*) = 2 from public.blog_posts where slug like 'b5-%')
  and (select slug = 'b5-segunda-entrada' from public.blog_posts where id = current_setting('b5.p2')::uuid),
  'B4. Un guardado con dirección repetida dejó entradas de más o cambió la otra');
-- Editar un borrador, con el mismo id. No cambia su estado
select pg_temp.as_user('adm');
select pg_temp.expect(
  (select public.admin_save_blog_post(current_setting('b5.p2')::uuid, 'b5-segunda-entrada-editada', 'Entrada de prueba dos editada', '', 'Texto editado.', 'Otro autor')) = current_setting('b5.p2')::uuid,
  'B4. Editar no devolvió el mismo id');
reset role;
select pg_temp.expect(
  (select slug = 'b5-segunda-entrada-editada' and title = 'Entrada de prueba dos editada' and summary = ''
     and author_name = 'Otro autor' and status = 'draft' and updated_at >= created_at
   from public.blog_posts where id = current_setting('b5.p2')::uuid)
  and (select count(*) = 2 from public.blog_posts where slug like 'b5-%'),
  'B4. La edición no cambió la entrada, o creó otra');
-- La lista del admin trae las dos con su texto completo
select pg_temp.as_user('adm');
select pg_temp.expect(
  (select count(*) = 2 from public.admin_list_blog_posts() where slug like 'b5-%' and status = 'draft' and body_md <> ''),
  'B4. La lista del admin no trae las dos entradas con su texto');
reset role;
-- La bitácora, un renglón por cada guardado bueno y sin texto de la entrada
select pg_temp.expect(
  (select count(*) = 3 from public.admin_course_actions where action = 'blog_post_saved' and actor_id = pg_temp.id('adm'))
  and (select count(*) = 1 from public.admin_course_actions
         where action = 'blog_post_saved' and target_id = current_setting('b5.p1')
           and detail = jsonb_build_object('slug', 'b5-primera-entrada', 'new', true))
  and (select count(*) = 1 from public.admin_course_actions
         where action = 'blog_post_saved' and target_id = current_setting('b5.p2')
           and detail = jsonb_build_object('slug', 'b5-segunda-entrada-editada', 'new', false)),
  'B4. La bitácora no tiene los tres guardados esperados');

-- ===================================================================== B5. Lectura pública
select pg_temp.as_anon();
select pg_temp.expect(
  (select count(*) = 0 from public.public_blog_posts())
  and (select count(*) = 0 from public.public_blog_post('b5-primera-entrada'))
  and (select count(*) = 0 from public.public_blog_post('b5-segunda-entrada-editada')),
  'B5. Un borrador salió en la lectura pública');
reset role;
-- Publicar pide resumen y cuerpo
select pg_temp.as_user('adm');
select pg_temp.expect(
  pg_temp.hint(format($q$select public.admin_set_blog_post_status(%L, 'published')$q$, current_setting('b5.p2'))) = 'incomplete',
  'B5. Publicar una entrada sin resumen no dio incomplete');
reset role;
select pg_temp.expect(
  (select status = 'draft' and published_at is null from public.blog_posts where id = current_setting('b5.p2')::uuid),
  'B5. Un intento de publicar sin resumen la dejó publicada');
select pg_temp.as_user('adm');
select pg_temp.expect((select public.admin_set_blog_post_status(current_setting('b5.p1')::uuid, 'published')) = true,
  'B5. El admin no pudo publicar la primera entrada');
reset role;
select pg_temp.expect(
  (select status = 'published' and published_at is not null from public.blog_posts where id = current_setting('b5.p1')::uuid),
  'B5. La primera entrada no quedó publicada con fecha');
select pg_temp.as_anon();
select pg_temp.expect(
  (select count(*) = 1 from public.public_blog_posts())
  and (select slug = 'b5-primera-entrada' and title = 'Entrada de prueba uno' and summary = 'Resumen de relleno uno'
         and author_name = 'Autor de prueba' and published_at is not null
       from public.public_blog_posts())
  and (select count(*) = 0 from public.public_blog_posts() where slug = 'b5-segunda-entrada-editada'),
  'B5. La lista pública no trae solo la entrada publicada');
select pg_temp.expect(
  (select count(*) = 1 from public.public_blog_post('b5-primera-entrada'))
  and (select body_md like 'Texto de relleno uno.%' and updated_at is not null and author_name = 'Autor de prueba'
       from public.public_blog_post('B5-PRIMERA-ENTRADA '))
  and (select count(*) = 0 from public.public_blog_post('no-existe'))
  and (select count(*) = 0 from public.public_blog_post(null))
  and (select count(*) = 0 from public.public_blog_post('b5-segunda-entrada-editada')),
  'B5. La entrada pública no salió por su dirección, o salió una que no existe o sin publicar');
reset role;
-- Solo columnas públicas. La lista no trae el cuerpo. Ninguna trae el id de la entrada ni quién la creó
select pg_temp.expect(
  pg_get_function_result('public.public_blog_posts(integer, timestamptz)'::regprocedure)
    = 'TABLE(slug text, title text, summary text, author_name text, published_at timestamp with time zone)'
  and pg_get_function_result('public.public_blog_post(text)'::regprocedure)
    = 'TABLE(slug text, title text, summary text, body_md text, author_name text, published_at timestamp with time zone, updated_at timestamp with time zone)',
  'B5. Las funciones públicas devuelven columnas que no son las públicas');
select pg_temp.as_anon();
select pg_temp.expect(
  not (select row_to_json(p)::text ~ '95000000|b5-admin@x.mx|@' from public.public_blog_posts() p limit 1)
  and not (select row_to_json(p)::text ~ '95000000|b5-admin@x.mx|@' from public.public_blog_post('b5-primera-entrada') p limit 1),
  'B5. La lectura pública trae un id o un correo');
reset role;

-- ===================================================================== B6. Orden, páginas y tope
-- Tres entradas más, ya publicadas y con fecha fija. Se escriben con permisos de dueño de la base, que solo la prueba tiene
insert into public.blog_posts (slug, title, summary, body_md, author_name, status, published_at) values
  ('b5-antigua', 'Entrada antigua de prueba', 'Resumen de relleno', 'Texto de relleno', 'Autor de prueba', 'published', '2025-01-01 10:00+00'),
  ('b5-media-a', 'Entrada media A de prueba', 'Resumen de relleno', 'Texto de relleno', 'Autor de prueba', 'published', '2025-06-01 10:00+00'),
  ('b5-media-b', 'Entrada media B de prueba', 'Resumen de relleno', 'Texto de relleno', 'Autor de prueba', 'published', '2025-06-01 10:00+00');
select pg_temp.as_anon();
-- De la más nueva a la más vieja. La primera es la publicada hoy. A igual fecha, por dirección
select pg_temp.expect(
  array(select slug from public.public_blog_posts())
    = array['b5-primera-entrada', 'b5-media-a', 'b5-media-b', 'b5-antigua'],
  'B6. La lista pública no va de la más nueva a la más vieja');
-- Páginas. El límite corta, y p_before trae las anteriores a esa fecha
select pg_temp.expect(
  (select count(*) = 1 from public.public_blog_posts(1))
  and (select slug = 'b5-primera-entrada' from public.public_blog_posts(1))
  and array(select slug from public.public_blog_posts(10, '2025-06-01 10:00+00')) = array['b5-antigua']
  and (select count(*) = 0 from public.public_blog_posts(10, '2025-01-01 10:00+00'))
  and (select count(*) = 1 from public.public_blog_posts(0))
  and (select count(*) = 1 from public.public_blog_posts(-5))
  and (select count(*) = 4 from public.public_blog_posts(null)),
  'B6. El límite o p_before no pasaron de página como se esperaba');
reset role;
-- El tope es de 50 aunque pidan más
insert into public.blog_posts (slug, title, summary, body_md, author_name, status, published_at)
  select 'b5-relleno-' || g, 'Entrada de relleno ' || g, 'Resumen de relleno', 'Texto de relleno', 'Autor de prueba',
    'published', '2024-01-01 10:00+00'::timestamptz + (g || ' hours')::interval
  from generate_series(1, 55) g;
select pg_temp.as_anon();
select pg_temp.expect(
  (select count(*) = 50 from public.public_blog_posts(1000))
  and (select count(*) = 12 from public.public_blog_posts())
  and (select count(*) = 12 from public.public_blog_posts(null)),
  'B6. El tope de la lista pública no es de 50, o el valor por omisión no es de 12');
reset role;
delete from public.blog_posts where slug like 'b5-relleno-%';

-- ===================================================================== B7. Despublicar y editar una publicada
-- Publicar dos veces: la segunda no cambia nada
select pg_temp.as_user('adm');
select pg_temp.expect((select public.admin_set_blog_post_status(current_setting('b5.p1')::uuid, 'published')) = false,
  'B7. Publicar una entrada ya publicada contestó que cambió');
reset role;
-- Editar una publicada se ve de inmediato y no cambia su estado ni su fecha
select set_config('b5.date1', (select published_at::text from public.blog_posts where id = current_setting('b5.p1')::uuid), true);
select pg_temp.as_user('adm');
select pg_temp.expect(
  (select public.admin_save_blog_post(current_setting('b5.p1')::uuid, 'b5-primera-entrada', 'Entrada de prueba uno corregida', 'Resumen de relleno uno', 'Texto corregido.', 'Autor de prueba')) = current_setting('b5.p1')::uuid,
  'B7. El admin no pudo editar una entrada publicada');
reset role;
select pg_temp.as_anon();
select pg_temp.expect(
  (select title = 'Entrada de prueba uno corregida' and body_md = 'Texto corregido.' from public.public_blog_post('b5-primera-entrada')),
  'B7. La edición de una entrada publicada no se vio');
reset role;
select pg_temp.expect(
  (select status = 'published' and published_at::text = current_setting('b5.date1') from public.blog_posts where id = current_setting('b5.p1')::uuid),
  'B7. Editar una publicada cambió su estado o su fecha');
-- Una publicada no queda sin resumen ni sin cuerpo
select pg_temp.as_user('adm');
select pg_temp.expect(
  pg_temp.hint(format($q$select public.admin_save_blog_post(%L, 'b5-primera-entrada', 'Entrada de prueba uno', '', 'Texto', 'Autor')$q$, current_setting('b5.p1'))) = 'incomplete'
  and pg_temp.hint(format($q$select public.admin_save_blog_post(%L, 'b5-primera-entrada', 'Entrada de prueba uno', 'Resumen', '', 'Autor')$q$, current_setting('b5.p1'))) = 'incomplete',
  'B7. Editar una publicada sin resumen o sin cuerpo no dio incomplete');
reset role;
select pg_temp.expect(
  (select summary = 'Resumen de relleno uno' and body_md = 'Texto corregido.' from public.blog_posts where id = current_setting('b5.p1')::uuid),
  'B7. Un intento incompleto cambió la entrada publicada');
-- Despublicar regresa a borrador y quita la fecha
select pg_temp.as_user('adm');
select pg_temp.expect((select public.admin_set_blog_post_status(current_setting('b5.p1')::uuid, 'draft')) = true,
  'B7. El admin no pudo despublicar');
reset role;
select pg_temp.as_user('adm');
select pg_temp.expect((select public.admin_set_blog_post_status(current_setting('b5.p1')::uuid, 'draft')) = false,
  'B7. Despublicar una entrada en borrador contestó que cambió');
reset role;
select pg_temp.expect(
  (select status = 'draft' and published_at is null from public.blog_posts where id = current_setting('b5.p1')::uuid),
  'B7. La entrada despublicada no volvió a borrador sin fecha');
select pg_temp.as_anon();
select pg_temp.expect(
  (select count(*) = 0 from public.public_blog_post('b5-primera-entrada'))
  and (select count(*) = 0 from public.public_blog_posts() where slug = 'b5-primera-entrada'),
  'B7. Una entrada despublicada siguió visible');
reset role;
-- Publicar de nuevo, con la fecha de ese momento
select pg_temp.as_user('adm');
select pg_temp.expect((select public.admin_set_blog_post_status(current_setting('b5.p1')::uuid, 'published')) = true,
  'B7. El admin no pudo volver a publicar');
reset role;
select pg_temp.expect(
  (select status = 'published' and published_at is not null from public.blog_posts where id = current_setting('b5.p1')::uuid),
  'B7. La entrada vuelta a publicar no quedó publicada con fecha');
-- La bitácora. Dos publicaciones y una despublicación de esa entrada, ninguna de más
select pg_temp.expect(
  (select count(*) = 2 from public.admin_course_actions
     where action = 'blog_post_published' and target_id = current_setting('b5.p1') and actor_id = pg_temp.id('adm')
       and detail = jsonb_build_object('slug', 'b5-primera-entrada'))
  and (select count(*) = 1 from public.admin_course_actions
         where action = 'blog_post_unpublished' and target_id = current_setting('b5.p1') and actor_id = pg_temp.id('adm'))
  and (select count(*) = 0 from public.admin_course_actions
         where action like 'blog_post_%' and target_id = current_setting('b5.p2') and action <> 'blog_post_saved'),
  'B7. La bitácora no tiene las publicaciones y la despublicación esperadas');

rollback;

\echo 'TODAS LAS PRUEBAS DEL BLOG PASARON'
