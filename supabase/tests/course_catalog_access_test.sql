-- Pruebas del contrato de datos de pregrado (F1, migración 20261210000001_course_catalog_access.sql).
-- Corre sobre la misma base que las demás, con usuarios y catálogo propios (prefijo f1). Prueba por rol
--   C1  sin sesión solo la vitrina
--   C2  alumno sin acceso. No lee lesson_assets, no escribe catálogo, órdenes, accesos ni precios
--   C3  acceso vencido, quitado, futuro, por bloque, por clase, por materia y todos los cursos en has_access
--   C4  my_access y my_orders, con el dispositivo activo
--   C5  instructor. Solo escribe y ve lo protegido de su materia. No se sube de rol
--   C6  admin. Todo el catálogo, productos y precios, accesos a mano
--   C7  libros. Precios, órdenes y accesos solo se agregan o cambian lo permitido
--   C8  estructura. Permisos de tabla y de funciones, y la barrera del dispositivo
-- Los montos son de ejemplo y solo viven en esta prueba. Cada bloque falla con un error si algo no cumple
\set ON_ERROR_STOP on

-- ===================================================================== Ayudas de prueba
create or replace function pg_temp.id(k text) returns uuid language plpgsql immutable as $$
declare
  v text := '{
    "adm": "f1000000-0000-0000-0000-0000000000a1",
    "in1": "f1000000-0000-0000-0000-0000000000b1", "in2": "f1000000-0000-0000-0000-0000000000b2",
    "u1": "f1000000-0000-0000-0000-0000000000c1", "u2": "f1000000-0000-0000-0000-0000000000c2",
    "u3": "f1000000-0000-0000-0000-0000000000c3", "u4": "f1000000-0000-0000-0000-0000000000c4",
    "u5": "f1000000-0000-0000-0000-0000000000c5", "u6": "f1000000-0000-0000-0000-0000000000c6",
    "u7": "f1000000-0000-0000-0000-0000000000c7", "u8": "f1000000-0000-0000-0000-0000000000c8",
    "u9": "f1000000-0000-0000-0000-0000000000c9",
    "S1": "f1100000-0000-0000-0000-000000000001", "S2": "f1100000-0000-0000-0000-000000000002",
    "S3": "f1100000-0000-0000-0000-000000000003",
    "B1": "f1200000-0000-0000-0000-000000000001", "B2": "f1200000-0000-0000-0000-000000000002",
    "B3": "f1200000-0000-0000-0000-000000000003", "B4": "f1200000-0000-0000-0000-000000000004",
    "L1": "f1300000-0000-0000-0000-000000000001", "L2": "f1300000-0000-0000-0000-000000000002",
    "L3": "f1300000-0000-0000-0000-000000000003", "L4": "f1300000-0000-0000-0000-000000000004",
    "L5": "f1300000-0000-0000-0000-000000000005", "L6": "f1300000-0000-0000-0000-000000000006",
    "A1": "f1400000-0000-0000-0000-000000000001", "A2": "f1400000-0000-0000-0000-000000000002",
    "A3": "f1400000-0000-0000-0000-000000000003",
    "P1": "f1500000-0000-0000-0000-000000000001", "P2": "f1500000-0000-0000-0000-000000000002",
    "P3": "f1500000-0000-0000-0000-000000000003", "P4": "f1500000-0000-0000-0000-000000000004",
    "P5": "f1500000-0000-0000-0000-000000000005",
    "PR1": "f1600000-0000-0000-0000-000000000001", "PR2": "f1600000-0000-0000-0000-000000000002",
    "PR3": "f1600000-0000-0000-0000-000000000003", "PR4": "f1600000-0000-0000-0000-000000000004",
    "PR5": "f1600000-0000-0000-0000-000000000005",
    "O1": "f1700000-0000-0000-0000-000000000001", "O2": "f1700000-0000-0000-0000-000000000002"
  }';
begin
  if v::jsonb ->> k is null then raise exception 'Llave de prueba desconocida %', k; end if;
  return (v::jsonb ->> k)::uuid;
end $$;

-- Simula el token. Con aal2 por defecto, así la prueba no depende de si otra dejó prendido requireMfa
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

-- El sqlstate con el que falla una sentencia, u ok
create or replace function pg_temp.state(stmt text) returns text language plpgsql as $$
begin
  execute stmt;
  return 'ok';
exception when others then
  return sqlstate;
end $$;

-- Cuántas filas tocó una sentencia de update o delete
create or replace function pg_temp.rows_changed(stmt text) returns bigint language plpgsql as $$
declare n bigint;
begin
  execute stmt;
  get diagnostics n = row_count;
  return n;
end $$;

-- ===================================================================== Preparación, como dueño de la base
insert into auth.users (id, email, raw_user_meta_data) values
  (pg_temp.id('adm'), 'f1-admin@x.mx', '{"alias":"F1 Admin"}'),
  (pg_temp.id('in1'), 'f1-instructor1@x.mx', '{"alias":"F1 Instructor 1"}'),
  (pg_temp.id('in2'), 'f1-instructor2@x.mx', '{"alias":"F1 Instructor 2"}'),
  (pg_temp.id('u1'), 'f1-sin-acceso@x.mx', '{"alias":"F1 Sin acceso"}'),
  (pg_temp.id('u2'), 'f1-vencido@x.mx', '{"alias":"F1 Vencido"}'),
  (pg_temp.id('u3'), 'f1-materia@x.mx', '{"alias":"F1 Materia"}'),
  (pg_temp.id('u4'), 'f1-bloque@x.mx', '{"alias":"F1 Bloque"}'),
  (pg_temp.id('u5'), 'f1-clase@x.mx', '{"alias":"F1 Clase"}'),
  (pg_temp.id('u6'), 'f1-quitado@x.mx', '{"alias":"F1 Quitado"}'),
  (pg_temp.id('u7'), 'f1-todos@x.mx', '{"alias":"F1 Todos"}'),
  (pg_temp.id('u8'), 'f1-otra-materia@x.mx', '{"alias":"F1 Otra materia"}'),
  (pg_temp.id('u9'), 'f1-futuro@x.mx', '{"alias":"F1 Futuro"}');
update public.user_roles set role = 'admin' where user_id = pg_temp.id('adm');
update public.user_roles set role = 'instructor' where user_id in (pg_temp.id('in1'), pg_temp.id('in2'));

insert into public.subjects (id, slug, title, instructor_id, status, position) values
  (pg_temp.id('S1'), 'f1-anatomia', 'F1 Anatomía', pg_temp.id('in1'), 'published', 1),
  (pg_temp.id('S2'), 'f1-bioquimica', 'F1 Bioquímica', pg_temp.id('in2'), 'published', 2),
  (pg_temp.id('S3'), 'f1-borrador', 'F1 Materia en borrador', pg_temp.id('in1'), 'draft', 3);
insert into public.blocks (id, subject_id, slug, title, status, position) values
  (pg_temp.id('B1'), pg_temp.id('S1'), 'torax', 'Tórax', 'published', 1),
  (pg_temp.id('B2'), pg_temp.id('S1'), 'cuello', 'Cabeza y cuello', 'published', 2),
  (pg_temp.id('B3'), pg_temp.id('S2'), 'lipidos', 'Lípidos', 'published', 1),
  (pg_temp.id('B4'), pg_temp.id('S1'), 'borrador', 'Bloque en borrador', 'draft', 3);
insert into public.lessons (id, block_id, title, status, position, is_free_sample, duration_seconds) values
  (pg_temp.id('L1'), pg_temp.id('B1'), 'Mediastino', 'published', 1, false, 1200),
  (pg_temp.id('L2'), pg_temp.id('B2'), 'Faringe', 'published', 1, false, 900),
  (pg_temp.id('L3'), pg_temp.id('B3'), 'Beta oxidación', 'published', 1, false, 1500),
  (pg_temp.id('L4'), pg_temp.id('B1'), 'Muestra gratis', 'published', 2, true, 300),
  (pg_temp.id('L5'), pg_temp.id('B4'), 'Clase de bloque en borrador', 'published', 1, true, 300),
  (pg_temp.id('L6'), pg_temp.id('B1'), 'Clase en borrador', 'draft', 3, false, 300);
insert into public.lesson_assets (id, lesson_id, kind, part, bunny_video_id, youtube_id, storage_path) values
  (pg_temp.id('A1'), pg_temp.id('L1'), 'video', 1, '0b8f6a2e-1c3d-4e5f-8a9b-0c1d2e3f4a5b', null, null),
  (pg_temp.id('A2'), pg_temp.id('L3'), 'video', 1, null, 'dQw4w9WgXcQ', null),
  (pg_temp.id('A3'), pg_temp.id('L2'), 'pdf', 1, null, null, 'f1/s1/faringe.pdf');

insert into public.products (id, kind, lesson_id, block_id, subject_id, plan, access_months, visible) values
  (pg_temp.id('P1'), 'subject', null, null, pg_temp.id('S1'), null, 12, true),
  (pg_temp.id('P2'), 'block', null, pg_temp.id('B3'), null, null, 12, true),
  (pg_temp.id('P3'), 'lesson', pg_temp.id('L5'), null, null, null, 12, true),
  (pg_temp.id('P4'), 'lesson', pg_temp.id('L1'), null, null, null, 12, false);
-- B3. Los tres productos de plan ya vienen sembrados por la migración de suscripciones y solo cabe uno por plan.
-- Se adopta el de Plus como P5, visible como lo dejaba esta preparación
update public.products set id = pg_temp.id('P5'), visible = true where kind = 'plan' and plan = 'plus';
-- Cada precio en su propia sentencia para que valid_from (now()) sea distinto. PR2 empieza mañana
insert into public.product_prices (id, product_id, amount_mxn, billing) values
  (pg_temp.id('PR1'), pg_temp.id('P1'), 100.00, 'one_time');
insert into public.product_prices (id, product_id, amount_mxn, billing, valid_from) values
  (pg_temp.id('PR2'), pg_temp.id('P1'), 90.00, 'one_time', now() + interval '1 day');
insert into public.product_prices (id, product_id, amount_mxn, billing) values
  (pg_temp.id('PR3'), pg_temp.id('P1'), 120.00, 'one_time');
insert into public.product_prices (id, product_id, amount_mxn, billing) values
  (pg_temp.id('PR4'), pg_temp.id('P2'), 80.00, 'one_time');
insert into public.product_prices (id, product_id, amount_mxn, billing) values
  (pg_temp.id('PR5'), pg_temp.id('P3'), 50.00, 'one_time');

insert into public.orders (id, user_id, product_id, price_id, list_price_mxn, credits_applied_mxn, charged_mxn,
  method, status, paid_at, checkout_session_id, payment_intent_id) values
  (pg_temp.id('O1'), pg_temp.id('u3'), pg_temp.id('P1'), pg_temp.id('PR1'), 100.00, 0, 100.00, 'card', 'paid', now(),
    'cs_test_f1_o1', 'pi_test_f1_o1'),
  (pg_temp.id('O2'), pg_temp.id('u1'), pg_temp.id('P2'), pg_temp.id('PR4'), 80.00, 20.00, 60.00, 'oxxo', 'pending', null,
    'cs_test_f1_o2', null);

select public.grant_access(pg_temp.id('u2'), 'subject', pg_temp.id('S1'), now() - interval '400 days',
  now() - interval '35 days', 'migration');
select public.grant_for_order(pg_temp.id('O1'));
select public.grant_access(pg_temp.id('u4'), 'block', pg_temp.id('B1'), now(), now() + interval '30 days',
  'manual', null, null, pg_temp.id('adm'), 'Prueba F1');
select public.grant_access(pg_temp.id('u5'), 'lesson', pg_temp.id('L2'), now(), now() + interval '365 days', 'migration');
select public.grant_access(pg_temp.id('u6'), 'subject', pg_temp.id('S1'), now(), now() + interval '365 days', 'migration');
select public.grant_access(pg_temp.id('u7'), 'all_courses', null, now(), now() + interval '30 days',
  'subscription', null, 'sub_test_f1');
select public.grant_access(pg_temp.id('u7'), 'tools', null, now(), now() + interval '30 days',
  'subscription', null, 'sub_test_f1');
select public.grant_access(pg_temp.id('u8'), 'subject', pg_temp.id('S2'), now(), now() + interval '365 days', 'migration');
select public.grant_access(pg_temp.id('u9'), 'subject', pg_temp.id('S1'), now() + interval '1 day',
  now() + interval '30 days', 'migration');
select pg_temp.expect(
  public.revoke_access((select id from public.access_grants where user_id = pg_temp.id('u6')), 'refund'),
  'Preparación. No se pudo quitar el acceso de u6');

-- ===================================================================== C1. Sin sesión solo la vitrina
begin;
select pg_temp.as_anon();
select pg_temp.expect(
  (select count(*) from public.subjects where id in (pg_temp.id('S1'), pg_temp.id('S2'), pg_temp.id('S3'))) = 2,
  'C1. Sin sesión se deben ver solo las dos materias publicadas');
select pg_temp.expect(
  (select count(*) from public.blocks
    where id in (pg_temp.id('B1'), pg_temp.id('B2'), pg_temp.id('B3'), pg_temp.id('B4'))) = 3,
  'C1. Sin sesión se deben ver solo los tres bloques publicados');
select pg_temp.expect(
  (select array_agg(id order by id) from public.lessons where title is not null and id in (pg_temp.id('L1'),
    pg_temp.id('L2'), pg_temp.id('L3'), pg_temp.id('L4'), pg_temp.id('L5'), pg_temp.id('L6')))
  = array[pg_temp.id('L1'), pg_temp.id('L2'), pg_temp.id('L3'), pg_temp.id('L4')],
  'C1. Sin sesión no se ve la clase de un bloque en borrador ni la clase en borrador');
select pg_temp.expect(pg_temp.state('select count(*) from public.lesson_assets') = '42501',
  'C1. Sin sesión se pudo consultar lesson_assets');
select pg_temp.expect(pg_temp.state('select count(*) from public.orders') = '42501',
  'C1. Sin sesión se pudo consultar orders');
select pg_temp.expect(pg_temp.state('select count(*) from public.access_grants') = '42501',
  'C1. Sin sesión se pudo consultar access_grants');
select pg_temp.expect(pg_temp.state('select * from public.my_access()') = '42501',
  'C1. Sin sesión se pudo llamar a my_access');
select pg_temp.expect(pg_temp.state('select * from public.my_orders()') = '42501',
  'C1. Sin sesión se pudo llamar a my_orders');
select pg_temp.expect(
  pg_temp.state($q$select public.has_access(pg_temp.id('u3'), pg_temp.id('L1'))$q$) = '42501',
  'C1. Sin sesión se pudo preguntar por el acceso de otra cuenta');
select pg_temp.expect(
  pg_temp.state($q$insert into public.subjects (slug, title) values ('f1-anonima', 'Anónima')$q$) = '42501',
  'C1. Sin sesión se pudo crear una materia');
select pg_temp.expect(
  pg_temp.state($q$update public.lessons set title = 'x' where id = pg_temp.id('L1')$q$) = '42501',
  'C1. Sin sesión se pudo editar una clase');
-- Productos visibles de lo que se ve. P3 es de una clase de un bloque en borrador y P4 está escondido
select pg_temp.expect(
  (select array_agg(id order by id) from public.products where id in (pg_temp.id('P1'), pg_temp.id('P2'),
    pg_temp.id('P3'), pg_temp.id('P4'), pg_temp.id('P5')))
  = array[pg_temp.id('P1'), pg_temp.id('P2'), pg_temp.id('P5')],
  'C1. Sin sesión se deben ver solo los productos visibles de lo publicado');
select pg_temp.expect(
  (select count(*) from public.product_prices where id in (pg_temp.id('PR1'), pg_temp.id('PR2'), pg_temp.id('PR3'),
    pg_temp.id('PR4'), pg_temp.id('PR5'))) = 3,
  'C1. Sin sesión no se debe ver el precio de un producto que no se ve ni un precio programado a futuro');
-- El vigente es el más reciente que ya empezó. PR2 empieza mañana
select pg_temp.expect(
  (select id from public.current_product_prices where product_id = pg_temp.id('P1') and billing = 'one_time')
    = pg_temp.id('PR3'),
  'C1. El precio vigente de P1 debe ser PR3');
select pg_temp.expect(
  (select count(*) from public.current_product_prices where product_id = pg_temp.id('P3')) = 0,
  'C1. Sin sesión se ve el precio vigente de un producto que no se ve');
rollback;

-- ===================================================================== C2. Alumno sin acceso
begin;
select pg_temp.as_user('u1');
-- La tabla protegida no devuelve nada, aunque la sesión tenga permiso de select para que el instructor la lea
select pg_temp.expect((select count(*) from public.lesson_assets) = 0, 'C2. Un alumno sin acceso leyó lesson_assets');
select pg_temp.expect((select count(*) from public.orders) = 0, 'C2. Un alumno leyó órdenes por la tabla');
select pg_temp.expect((select count(*) from public.access_grants) = 0, 'C2. Un alumno leyó accesos por la tabla');
select pg_temp.expect(
  (select count(*) from public.subjects where id = pg_temp.id('S3')) = 0, 'C2. Un alumno vio una materia en borrador');
select pg_temp.expect(
  pg_temp.state($q$select public.has_access(pg_temp.id('u1'), pg_temp.id('L1'))$q$) = '42501',
  'C2. La sesión pudo llamar a has_access');
select pg_temp.expect(
  pg_temp.state($q$select public.grant_access(pg_temp.id('u1'), 'all_courses', null, now(), now() + interval '1 year', 'manual')$q$)
    = '42501',
  'C2. Un alumno llamó a grant_access');
select pg_temp.expect(
  pg_temp.state($q$select public.revoke_access((select id from public.access_grants limit 1), 'other')$q$) = '42501',
  'C2. Un alumno llamó a revoke_access');
select pg_temp.expect(
  pg_temp.state($q$select public.admin_grant_access(pg_temp.id('u1'), 'all_courses', null, now() + interval '1 year')$q$)
    = '42501',
  'C2. Un alumno se dio acceso con admin_grant_access');
-- Escritura directa a órdenes y accesos
select pg_temp.expect(
  pg_temp.state($q$insert into public.access_grants (user_id, scope, ends_at, source, granted_by)
    values (pg_temp.id('u1'), 'all_courses', now() + interval '1 year', 'manual', pg_temp.id('u1'))$q$) = '42501',
  'C2. Un alumno insertó un acceso directo');
select pg_temp.expect(
  pg_temp.state($q$update public.access_grants set ends_at = now() + interval '1 year'$q$) = '42501',
  'C2. Un alumno pudo intentar alargar accesos');
select pg_temp.expect(
  pg_temp.state($q$delete from public.access_grants$q$) = '42501', 'C2. Un alumno pudo intentar borrar accesos');
select pg_temp.expect(
  pg_temp.state($q$insert into public.orders (user_id, product_id, price_id, list_price_mxn, charged_mxn, status, paid_at)
    values (pg_temp.id('u1'), pg_temp.id('P1'), pg_temp.id('PR3'), 120, 120, 'paid', now())$q$) = '42501',
  'C2. Un alumno insertó una orden pagada');
select pg_temp.expect(
  pg_temp.state($q$update public.orders set status = 'paid', paid_at = now() where id = pg_temp.id('O2')$q$) = '42501',
  'C2. Un alumno pudo intentar marcar su orden como pagada');
-- Catálogo, productos y precios
select pg_temp.expect(
  pg_temp.state($q$insert into public.subjects (slug, title, instructor_id) values ('f1-alumno', 'Del alumno', pg_temp.id('u1'))$q$)
    = '42501',
  'C2. Un alumno creó una materia poniéndose de instructor');
select pg_temp.expect(
  pg_temp.rows_changed($q$update public.lessons set is_free_sample = true where id = pg_temp.id('L1')$q$) = 0,
  'C2. Un alumno volvió gratis una clase');
select pg_temp.expect(
  pg_temp.rows_changed($q$delete from public.lessons where id = pg_temp.id('L1')$q$) = 0, 'C2. Un alumno borró una clase');
select pg_temp.expect(
  pg_temp.state($q$insert into public.lesson_assets (lesson_id, kind, part, youtube_id)
    values (pg_temp.id('L1'), 'video', 9, 'aaaaaaaaaaa')$q$) = '42501',
  'C2. Un alumno agregó un video a una clase');
select pg_temp.expect(
  pg_temp.state($q$insert into public.products (kind, plan, visible) values ('plan', 'premium', true)$q$) = '42501',
  'C2. Un alumno creó un producto');
select pg_temp.expect(
  pg_temp.state($q$insert into public.product_prices (product_id, amount_mxn, billing)
    values (pg_temp.id('P1'), 1, 'one_time')$q$) = '42501',
  'C2. Un alumno agregó un precio');
select pg_temp.expect(
  pg_temp.state($q$update public.product_prices set amount_mxn = 1 where id = pg_temp.id('PR3')$q$) = '42501',
  'C2. Un alumno pudo intentar cambiar un precio');
select pg_temp.expect(
  pg_temp.state($q$delete from public.product_prices where id = pg_temp.id('PR3')$q$) = '42501',
  'C2. Un alumno pudo intentar borrar un precio');
-- Escalada de rol
select pg_temp.expect(
  pg_temp.state($q$select public.set_user_role(pg_temp.id('u1'), 'instructor')$q$) = '42501',
  'C2. Un alumno se hizo instructor');
select pg_temp.state($q$update public.user_roles set role = 'instructor' where user_id = pg_temp.id('u1')$q$);
select pg_temp.state($q$insert into public.user_roles (user_id, role) values (pg_temp.id('u1'), 'admin')$q$);
reset role;
select pg_temp.expect(
  (select role::text from public.user_roles where user_id = pg_temp.id('u1')) = 'student',
  'C2. Un alumno cambió su propio rol por la tabla');
select pg_temp.expect(not public.has_access(pg_temp.id('u1'), pg_temp.id('L1')), 'C2. u1 no debe tener acceso a L1');
select pg_temp.expect(public.has_access(pg_temp.id('u1'), pg_temp.id('L4')),
  'C2. La clase de muestra publicada debe abrirse con cualquier sesión');
select pg_temp.expect(not public.has_access(pg_temp.id('u1'), pg_temp.id('L5')),
  'C2. Una clase de muestra en un bloque en borrador no debe abrirse');
select pg_temp.expect(not public.has_access(null, pg_temp.id('L4')),
  'C2. Sin cuenta no se abre ni la clase de muestra');
select pg_temp.expect(not public.has_tools(pg_temp.id('u1')), 'C2. u1 no debe tener herramientas');
rollback;

-- ===================================================================== C3. La regla has_access
-- Vencido, quitado y futuro no pasan
select pg_temp.expect(not public.has_access(pg_temp.id('u2'), pg_temp.id('L1')), 'C3. El acceso vencido pasó');
select pg_temp.expect(not public.has_access(pg_temp.id('u6'), pg_temp.id('L1')), 'C3. El acceso quitado pasó');
select pg_temp.expect(not public.has_access(pg_temp.id('u9'), pg_temp.id('L1')), 'C3. El acceso que empieza mañana pasó');
-- Materia. Todo lo suyo que no está en borrador, nada de otra materia
select pg_temp.expect(
  public.has_access(pg_temp.id('u3'), pg_temp.id('L1')) and public.has_access(pg_temp.id('u3'), pg_temp.id('L2'))
  and not public.has_access(pg_temp.id('u3'), pg_temp.id('L3'))
  and not public.has_access(pg_temp.id('u3'), pg_temp.id('L5'))
  and not public.has_access(pg_temp.id('u3'), pg_temp.id('L6')),
  'C3. El acceso por materia no abre lo que debe');
-- Bloque
select pg_temp.expect(
  public.has_access(pg_temp.id('u4'), pg_temp.id('L1')) and not public.has_access(pg_temp.id('u4'), pg_temp.id('L2'))
  and not public.has_access(pg_temp.id('u4'), pg_temp.id('L6')),
  'C3. El acceso por bloque no abre lo que debe');
-- Clase
select pg_temp.expect(
  public.has_access(pg_temp.id('u5'), pg_temp.id('L2')) and not public.has_access(pg_temp.id('u5'), pg_temp.id('L1')),
  'C3. El acceso por clase no abre lo que debe');
-- Todos los cursos y herramientas
select pg_temp.expect(
  public.has_access(pg_temp.id('u7'), pg_temp.id('L1')) and public.has_access(pg_temp.id('u7'), pg_temp.id('L3'))
  and not public.has_access(pg_temp.id('u7'), pg_temp.id('L5')) and public.has_tools(pg_temp.id('u7'))
  and not public.has_tools(pg_temp.id('u3')),
  'C3. Todos los cursos o las herramientas no abren lo que deben');
-- El rol no da acceso en la regla. Instructor y admin ven lo suyo por can_manage_lesson
select pg_temp.expect(
  not public.has_access(pg_temp.id('in1'), pg_temp.id('L1')) and not public.has_access(pg_temp.id('adm'), pg_temp.id('L1')),
  'C3. El rol abrió una clase en has_access');
-- Escondido sigue abierto a quien ya tiene acceso pero sale de la vitrina. Borrador cierra
begin;
update public.blocks set status = 'hidden' where id = pg_temp.id('B2');
select pg_temp.expect(
  public.has_access(pg_temp.id('u3'), pg_temp.id('L2')) and public.has_access(pg_temp.id('u5'), pg_temp.id('L2')),
  'C3. Un bloque escondido le quitó el acceso a quien ya lo tenía');
select pg_temp.as_anon();
select pg_temp.expect((select count(*) from public.lessons where id = pg_temp.id('L2')) = 0,
  'C3. La clase de un bloque escondido sigue en la vitrina');
reset role;
update public.subjects set status = 'draft' where id = pg_temp.id('S1');
select pg_temp.expect(not public.has_access(pg_temp.id('u3'), pg_temp.id('L1')),
  'C3. Una materia que volvió a borrador sigue abierta');
select pg_temp.expect(not public.has_access(pg_temp.id('u1'), pg_temp.id('L4')),
  'C3. La clase de muestra de una materia en borrador sigue abierta');
rollback;

-- ===================================================================== C4. Mis cursos y mis compras
begin;
select pg_temp.as_user('u3');
select pg_temp.expect(
  (select count(*) from public.my_access()) = 1
  and (select scope = 'subject' and subject_id = pg_temp.id('S1') and title = 'F1 Anatomía' and source = 'purchase'
         and ends_at > now() + interval '364 days'
       from public.my_access()),
  'C4. my_access de u3 debe dar su materia con su vencimiento');
select pg_temp.expect(
  (select count(*) from public.my_orders()) = 1
  and (select id = pg_temp.id('O1') and status = 'paid' and charged_mxn = 100 from public.my_orders()),
  'C4. my_orders de u3 debe dar solo su orden');
select pg_temp.as_user('u5');
select pg_temp.expect(
  (select lesson_id = pg_temp.id('L2') and block_id = pg_temp.id('B2') and subject_id = pg_temp.id('S1')
     and title = 'Faringe' and subject_title = 'F1 Anatomía' from public.my_access()),
  'C4. my_access de una clase debe traer su bloque y su materia');
select pg_temp.as_user('u7');
select pg_temp.expect(
  (select array_agg(scope order by scope) from public.my_access()) = array['all_courses', 'tools'],
  'C4. my_access de u7 debe dar todos los cursos y las herramientas');
select pg_temp.as_user('u1');
select pg_temp.expect((select count(*) from public.my_access()) = 0, 'C4. u1 no tiene cursos');
select pg_temp.expect(
  (select count(*) from public.my_orders()) = 1
  and (select credits_applied_mxn = 20 and charged_mxn = 60 from public.my_orders()),
  'C4. my_orders de u1 debe dar su orden pendiente con los créditos');
select pg_temp.as_user('u2');
select pg_temp.expect((select count(*) from public.my_access()) = 0, 'C4. El acceso vencido sale en Mis cursos');
select pg_temp.as_user('u6');
select pg_temp.expect((select count(*) from public.my_access()) = 0, 'C4. El acceso quitado sale en Mis cursos');
select pg_temp.as_user('u9');
select pg_temp.expect((select count(*) from public.my_access()) = 0, 'C4. El acceso futuro sale en Mis cursos');
-- Sin el dispositivo activo no hay Mis cursos ni compras
select pg_temp.as_user('u3', 'f1-ses-1');
select public.claim_device('f1-dev-1', 'Chrome');
select pg_temp.as_user('u3', 'f1-ses-2');
select public.claim_device('f1-dev-2', 'Safari');
select pg_temp.as_user('u3', 'f1-ses-1');
select pg_temp.expect(pg_temp.state('select * from public.my_access()') = '42501',
  'C4. El dispositivo desplazado leyó Mis cursos');
select pg_temp.expect(pg_temp.state('select * from public.my_orders()') = '42501',
  'C4. El dispositivo desplazado leyó sus compras');
select pg_temp.as_user('u3', 'f1-ses-2');
select pg_temp.expect((select count(*) from public.my_access()) = 1, 'C4. El dispositivo activo no leyó Mis cursos');
rollback;

-- ===================================================================== C5. Instructor
begin;
select pg_temp.as_user('in1');
-- Lee lo protegido de su materia y no lo de otra
select pg_temp.expect(
  (select array_agg(id order by id) from public.lesson_assets
    where id in (pg_temp.id('A1'), pg_temp.id('A2'), pg_temp.id('A3')))
  = array[pg_temp.id('A1'), pg_temp.id('A3')],
  'C5. El instructor debe leer los recursos de su materia y no los de otra');
select pg_temp.expect((select count(*) from public.subjects where id = pg_temp.id('S3')) = 1,
  'C5. El instructor no ve su materia en borrador');
select pg_temp.expect((select count(*) from public.lessons where id = pg_temp.id('L6')) = 1,
  'C5. El instructor no ve su clase en borrador');
-- Escribe lo suyo
select pg_temp.expect(
  pg_temp.rows_changed($q$update public.lessons set title = 'Mediastino y pericardio' where id = pg_temp.id('L1')$q$) = 1,
  'C5. El instructor no pudo editar su clase');
select pg_temp.expect(
  pg_temp.state($q$insert into public.blocks (subject_id, slug, title) values (pg_temp.id('S1'), 'abdomen', 'Abdomen')$q$) = 'ok',
  'C5. El instructor no pudo crear un bloque en su materia');
-- Desde C1 el id de Bunny solo lo escribe el servidor. El instructor sí agrega un video de respaldo con YouTube
select pg_temp.expect(
  pg_temp.state($q$insert into public.lesson_assets (lesson_id, kind, part, youtube_id)
    values (pg_temp.id('L1'), 'video', 2, 'dQw4w9WgXcQ')$q$) = 'ok',
  'C5. El instructor no pudo agregar un video a su clase');
select pg_temp.expect(
  pg_temp.state($q$insert into public.lesson_assets (lesson_id, kind, part, bunny_video_id)
    values (pg_temp.id('L1'), 'video', 3, '1b8f6a2e-1c3d-4e5f-8a9b-0c1d2e3f4a5b')$q$) = '42501',
  'C5. El instructor fijó bunny_video_id directo');
-- Crea una materia suya y la recibe de vuelta en el mismo insert
select pg_temp.expect(
  pg_temp.state($q$insert into public.subjects (slug, title, instructor_id) values ('f1-nueva', 'Nueva', pg_temp.id('in1')) returning id$q$)
    = 'ok',
  'C5. El instructor no pudo crear su materia');
select pg_temp.expect(
  pg_temp.rows_changed($q$update public.subjects set status = 'published' where id = pg_temp.id('S3')$q$) = 1,
  'C5. El instructor no pudo publicar su materia');
-- No toca otra materia
select pg_temp.expect(
  pg_temp.rows_changed($q$update public.subjects set title = 'Robada' where id = pg_temp.id('S2')$q$) = 0,
  'C5. El instructor editó una materia ajena');
select pg_temp.expect(
  pg_temp.rows_changed($q$update public.lessons set title = 'Robada' where id = pg_temp.id('L3')$q$) = 0,
  'C5. El instructor editó una clase ajena');
select pg_temp.expect(
  pg_temp.rows_changed($q$delete from public.lessons where id = pg_temp.id('L3')$q$) = 0,
  'C5. El instructor borró una clase ajena');
select pg_temp.expect(
  pg_temp.rows_changed($q$update public.lesson_assets set youtube_id = 'aaaaaaaaaaa' where id = pg_temp.id('A2')$q$) = 0,
  'C5. El instructor cambió un video ajeno');
select pg_temp.expect(
  pg_temp.state($q$insert into public.blocks (subject_id, slug, title) values (pg_temp.id('S2'), 'intruso', 'Intruso')$q$)
    = '42501',
  'C5. El instructor creó un bloque en una materia ajena');
select pg_temp.expect(
  pg_temp.state($q$insert into public.lessons (block_id, title) values (pg_temp.id('B3'), 'Intrusa')$q$) = '42501',
  'C5. El instructor creó una clase en un bloque ajeno');
select pg_temp.expect(
  pg_temp.state($q$insert into public.lesson_assets (lesson_id, kind, part, youtube_id)
    values (pg_temp.id('L3'), 'video', 2, 'aaaaaaaaaaa')$q$) = '42501',
  'C5. El instructor agregó un video a una clase ajena');
-- No mueve lo suyo a una materia ajena ni se apropia de lo ajeno
select pg_temp.expect(
  pg_temp.state($q$update public.lessons set block_id = pg_temp.id('B3') where id = pg_temp.id('L1')$q$) = '42501',
  'C5. El instructor movió su clase a un bloque ajeno');
select pg_temp.expect(
  pg_temp.rows_changed($q$update public.lessons set block_id = pg_temp.id('B1') where id = pg_temp.id('L3')$q$) = 0,
  'C5. El instructor se llevó una clase ajena a su bloque');
select pg_temp.expect(
  pg_temp.state($q$update public.blocks set subject_id = pg_temp.id('S2') where id = pg_temp.id('B1')$q$) = '42501',
  'C5. El instructor movió su bloque a una materia ajena');
select pg_temp.expect(
  pg_temp.state($q$update public.subjects set instructor_id = pg_temp.id('in2') where id = pg_temp.id('S1')$q$) = '42501',
  'C5. El instructor le pasó su materia a otro');
select pg_temp.expect(
  pg_temp.state($q$insert into public.subjects (slug, title, instructor_id) values ('f1-ajena', 'Ajena', pg_temp.id('in2'))$q$)
    = '42501',
  'C5. El instructor creó una materia a nombre de otro');
select pg_temp.expect(
  pg_temp.state($q$insert into public.subjects (slug, title) values ('f1-sin-dueno', 'Sin dueño')$q$) = '42501',
  'C5. El instructor creó una materia sin dueño');
-- Borra solo lo suyo en borrador
select pg_temp.expect(
  pg_temp.rows_changed($q$delete from public.subjects where id = pg_temp.id('S1')$q$) = 0,
  'C5. El instructor borró una materia publicada');
-- Precios, productos, órdenes y accesos no son suyos
select pg_temp.expect(
  pg_temp.state($q$insert into public.products (kind, subject_id, access_months, visible) values ('subject', pg_temp.id('S3'), 12, true)$q$)
    = '42501',
  'C5. El instructor creó un producto');
select pg_temp.expect(
  pg_temp.state($q$insert into public.product_prices (product_id, amount_mxn, billing) values (pg_temp.id('P1'), 1, 'one_time')$q$)
    = '42501',
  'C5. El instructor puso un precio');
select pg_temp.expect(
  pg_temp.rows_changed($q$update public.products set visible = false where id = pg_temp.id('P1')$q$) = 0,
  'C5. El instructor escondió un producto');
select pg_temp.expect((select count(*) from public.orders) = 0, 'C5. El instructor leyó órdenes');
select pg_temp.expect(
  pg_temp.state($q$select public.admin_grant_access(pg_temp.id('u1'), 'subject', pg_temp.id('S1'), now() + interval '1 year')$q$)
    = '42501',
  'C5. El instructor dio un acceso a mano');
-- Ya no lee accesos por la tabla, ni los de su materia ni otros (20261229000001). Sus alumnos los ve con instr_students
select pg_temp.expect(
  (select count(*) from public.access_grants where user_id in (pg_temp.id('u2'), pg_temp.id('u3'), pg_temp.id('u4'),
    pg_temp.id('u5'), pg_temp.id('u6'), pg_temp.id('u7'), pg_temp.id('u8'), pg_temp.id('u9'))) = 0
  and (select count(*) from public.access_grants) = 0,
  'C5. El instructor leyó accesos por la tabla');
-- No se sube de rol
select pg_temp.expect(
  pg_temp.state($q$select public.set_user_role(pg_temp.id('in1'), 'admin')$q$) = '42501',
  'C5. El instructor se hizo admin');
select pg_temp.expect(
  pg_temp.state($q$select public.set_user_role(pg_temp.id('u1'), 'instructor')$q$) = '42501',
  'C5. El instructor nombró a otro instructor');
select pg_temp.state($q$update public.user_roles set role = 'admin' where user_id = pg_temp.id('in1')$q$);
reset role;
select pg_temp.expect(
  (select role::text from public.user_roles where user_id = pg_temp.id('in1')) = 'instructor',
  'C5. El instructor cambió su rol por la tabla');
select pg_temp.expect(
  (select title from public.subjects where id = pg_temp.id('S2')) = 'F1 Bioquímica'
  and (select instructor_id from public.subjects where id = pg_temp.id('S1')) = pg_temp.id('in1'),
  'C5. Algo ajeno cambió');
rollback;

-- Borra su materia en borrador
begin;
select pg_temp.as_user('in1');
select pg_temp.expect(
  pg_temp.rows_changed($q$delete from public.subjects where id = pg_temp.id('S3')$q$) = 1,
  'C5. El instructor no pudo borrar su materia en borrador');
rollback;

-- Sin el segundo factor cuando se pide, el instructor cuenta como alumno
begin;
-- Se pisa el valor completo dentro de la transacción, porque otra prueba pudo dejarlo como algo que no es objeto
insert into public.platform_settings (key, value) values ('feature_flags', '{"requireMfa":true}')
  on conflict (key) do update set value = excluded.value;
select pg_temp.as_user('in1', null, 'aal1');
select pg_temp.expect((select count(*) from public.lesson_assets where id = pg_temp.id('A1')) = 0,
  'C5. Sin segundo factor el instructor leyó lo protegido');
select pg_temp.expect(
  pg_temp.rows_changed($q$update public.lessons set title = 'x' where id = pg_temp.id('L1')$q$) = 0,
  'C5. Sin segundo factor el instructor editó su clase');
select pg_temp.as_user('in1', null, 'aal2');
select pg_temp.expect((select count(*) from public.lesson_assets where id = pg_temp.id('A1')) = 1,
  'C5. Con segundo factor el instructor no leyó lo suyo');
rollback;

-- Al dejar de ser instructor pierde su materia aunque siga como dueño en la fila
begin;
update public.user_roles set role = 'student' where user_id = pg_temp.id('in1');
select pg_temp.as_user('in1');
select pg_temp.expect((select count(*) from public.lesson_assets) = 0, 'C5. Un exinstructor leyó lo protegido');
select pg_temp.expect(
  pg_temp.rows_changed($q$update public.lessons set title = 'x' where id = pg_temp.id('L1')$q$) = 0,
  'C5. Un exinstructor editó su clase');
select pg_temp.expect(
  pg_temp.state($q$insert into public.subjects (slug, title, instructor_id) values ('f1-ex', 'Ex', pg_temp.id('in1'))$q$)
    = '42501',
  'C5. Un exinstructor creó una materia');
rollback;

-- ===================================================================== C6. Admin
begin;
select pg_temp.as_user('adm');
select pg_temp.expect(
  (select count(*) from public.lesson_assets where id in (pg_temp.id('A1'), pg_temp.id('A2'), pg_temp.id('A3'))) = 3,
  'C6. El admin debe leer todos los recursos');
select pg_temp.expect(
  (select count(*) from public.orders where id in (pg_temp.id('O1'), pg_temp.id('O2'))) = 2,
  'C6. El admin debe leer todas las órdenes');
select pg_temp.expect(
  (select count(*) from public.access_grants where user_id in (pg_temp.id('u2'), pg_temp.id('u3'), pg_temp.id('u4'),
    pg_temp.id('u5'), pg_temp.id('u6'), pg_temp.id('u7'), pg_temp.id('u8'), pg_temp.id('u9'))) = 9,
  'C6. El admin debe leer todos los accesos');
select pg_temp.expect(
  (select count(*) from public.products where id in (pg_temp.id('P1'), pg_temp.id('P2'), pg_temp.id('P3'),
    pg_temp.id('P4'), pg_temp.id('P5'))) = 5,
  'C6. El admin debe ver todos los productos');
select pg_temp.expect(
  pg_temp.rows_changed($q$update public.lessons set title = 'Beta oxidación de ácidos grasos' where id = pg_temp.id('L3')$q$) = 1,
  'C6. El admin no pudo editar una clase de cualquier materia');
select pg_temp.expect(
  pg_temp.rows_changed($q$update public.subjects set instructor_id = pg_temp.id('in1') where id = pg_temp.id('S2')$q$) = 1,
  'C6. El admin no pudo cambiar el instructor de una materia');
select pg_temp.expect(
  pg_temp.rows_changed($q$update public.lesson_assets set youtube_id = 'bbbbbbbbbbb' where id = pg_temp.id('A2')$q$) = 1,
  'C6. El admin no pudo cambiar un video');
select pg_temp.expect(
  pg_temp.state($q$insert into public.products (kind, lesson_id, access_months, visible) values ('lesson', pg_temp.id('L6'), 12, false)$q$) = 'ok',
  'C6. El admin no pudo crear un producto');
select pg_temp.expect(
  pg_temp.rows_changed($q$update public.products set visible = true where id = pg_temp.id('P4')$q$) = 1,
  'C6. El admin no pudo mostrar un producto');
select pg_temp.expect(
  pg_temp.state($q$insert into public.product_prices (product_id, amount_mxn, billing) values (pg_temp.id('P2'), 85, 'one_time')$q$)
    = 'ok',
  'C6. El admin no pudo agregar un precio');
select pg_temp.expect(
  (select created_by from public.product_prices where product_id = pg_temp.id('P2') and amount_mxn = 85) = pg_temp.id('adm'),
  'C6. El precio nuevo no guardó quién lo puso');
-- Un precio no se cambia ni se borra, tampoco el admin
select pg_temp.expect(
  pg_temp.state($q$update public.product_prices set amount_mxn = 1 where id = pg_temp.id('PR3')$q$) = '42501',
  'C6. El admin cambió un precio');
select pg_temp.expect(
  pg_temp.state($q$delete from public.product_prices where id = pg_temp.id('PR3')$q$) = '42501',
  'C6. El admin borró un precio');
-- Lo que vende un producto no cambia
select pg_temp.expect(
  pg_temp.state($q$update public.products set lesson_id = pg_temp.id('L2') where id = pg_temp.id('P4')$q$) = '42501',
  'C6. El admin cambió lo que vende un producto');
-- Órdenes y accesos solo por funciones
select pg_temp.expect(
  pg_temp.state($q$insert into public.access_grants (user_id, scope, ends_at, source, granted_by)
    values (pg_temp.id('u1'), 'all_courses', now() + interval '1 year', 'manual', pg_temp.id('adm'))$q$) = '42501',
  'C6. El admin insertó un acceso directo');
select pg_temp.expect(
  pg_temp.state($q$update public.orders set status = 'refunded' where id = pg_temp.id('O1')$q$) = '42501',
  'C6. El admin cambió una orden directo');
-- Acceso a mano, con quién y cuándo, y quitarlo
select pg_temp.expect(
  pg_temp.state($q$select public.admin_grant_access(pg_temp.id('u1'), 'lesson', pg_temp.id('L1'), now() + interval '30 days', 'Cortesía de prueba')$q$)
    = 'ok',
  'C6. El admin no pudo dar un acceso a mano');
select pg_temp.expect(
  (select source = 'manual' and granted_by = pg_temp.id('adm') and note = 'Cortesía de prueba'
   from public.access_grants where user_id = pg_temp.id('u1')),
  'C6. El acceso a mano no guardó su origen y su autor');
select pg_temp.expect(
  pg_temp.state($q$select public.admin_grant_access(pg_temp.id('u1'), 'subject', pg_temp.id('S1'), null)$q$) = '23502',
  'C6. Un acceso sin fin pasó');
select pg_temp.expect(
  pg_temp.state($q$select public.admin_grant_access(pg_temp.id('u1'), 'subject', pg_temp.id('S1'), now() + interval '10 years')$q$)
    = '23514',
  'C6. Un acceso de diez años pasó');
select pg_temp.expect(
  pg_temp.state($q$select public.admin_grant_access(pg_temp.id('u1'), 'tools', pg_temp.id('L1'), now() + interval '30 days')$q$)
    = '22023',
  'C6. Un acceso a herramientas con clase pasó');
select pg_temp.expect(
  pg_temp.state($q$select public.admin_grant_access(pg_temp.id('u1'), 'lesson', null, now() + interval '30 days')$q$) = '23514',
  'C6. Un acceso a una clase sin clase pasó');
-- El admin nombra instructores con set_user_role
select pg_temp.expect(
  pg_temp.state($q$select public.set_user_role(pg_temp.id('u8'), 'instructor')$q$) = 'ok',
  'C6. El admin no pudo nombrar instructor');
reset role;
select pg_temp.expect(public.has_access(pg_temp.id('u1'), pg_temp.id('L1')), 'C6. El acceso a mano no abrió la clase');
select pg_temp.expect((select role::text from public.user_roles where user_id = pg_temp.id('u8')) = 'instructor',
  'C6. u8 no quedó como instructor');
select pg_temp.expect(
  (select count(*) from public.role_audit where user_id = pg_temp.id('u8') and new_role::text = 'instructor') = 1,
  'C6. El nombramiento de instructor no quedó en role_audit');
select pg_temp.as_user('adm');
select pg_temp.expect(
  public.admin_revoke_access((select id from public.access_grants where user_id = pg_temp.id('u1'))),
  'C6. El admin no pudo quitar el acceso');
select pg_temp.expect(
  not public.admin_revoke_access((select id from public.access_grants where user_id = pg_temp.id('u1'))),
  'C6. Un acceso se quitó dos veces');
reset role;
select pg_temp.expect(not public.has_access(pg_temp.id('u1'), pg_temp.id('L1')), 'C6. El acceso quitado sigue abriendo');
select pg_temp.expect(
  (select revoke_reason = 'admin' and revoked_by = pg_temp.id('adm') and revoked_at is not null
   from public.access_grants where user_id = pg_temp.id('u1')),
  'C6. Quitar el acceso no guardó quién y por qué');
rollback;

-- ===================================================================== C7. Libros, como dueño de la base
-- Precios. Solo se agregan, nunca hacia atrás, y una clase solo se vende en un pago
begin;
select pg_temp.expect(
  pg_temp.state($q$update public.product_prices set amount_mxn = 1 where id = pg_temp.id('PR1')$q$) = '42501',
  'C7. Se cambió un precio');
select pg_temp.expect(
  pg_temp.state($q$delete from public.product_prices where id = pg_temp.id('PR1')$q$) = '42501', 'C7. Se borró un precio');
select pg_temp.expect(
  pg_temp.state($q$insert into public.product_prices (product_id, amount_mxn, billing, valid_from)
    values (pg_temp.id('P1'), 70, 'one_time', now() - interval '1 day')$q$) = '22023',
  'C7. Se agregó un precio que empieza en el pasado');
select pg_temp.expect(
  pg_temp.state($q$insert into public.product_prices (product_id, amount_mxn, billing, stripe_price_id)
    values (pg_temp.id('P4'), 70, 'month', 'price_test123')$q$) = '22023',
  'C7. Una clase se puso a la venta por mes');
select pg_temp.expect(
  pg_temp.state($q$insert into public.product_prices (product_id, amount_mxn, billing)
    values (pg_temp.id('P5'), 70, 'month')$q$) = '23514',
  'C7. Un precio por mes sin Price de Stripe pasó');
select pg_temp.expect(
  pg_temp.state($q$insert into public.product_prices (product_id, amount_mxn, billing, stripe_price_id)
    values (pg_temp.id('P5'), 70, 'month', 'price_test123')$q$) = 'ok',
  'C7. No se pudo poner precio por mes a un plan');
select pg_temp.expect(
  pg_temp.state($q$insert into public.product_prices (product_id, amount_mxn, billing)
    values (pg_temp.id('P1'), 0, 'one_time')$q$) = '23514',
  'C7. Un precio en cero pasó');
rollback;

-- Órdenes. El precio de lista sale del renglón de precio, lo cobrado es la lista menos el descuento y menos los
-- créditos (20270204000001) y lo que fija la compra no cambia
begin;
-- La regla de la tabla que frena una sentencia, u ok. Postgres revisa los check por orden de nombre, así que una orden con los
-- montos mal cae en orders_amounts antes que en las demás reglas
create function pg_temp.broken(stmt text) returns text language plpgsql as $$
declare
  v text;
begin
  execute stmt;
  return 'ok';
exception when check_violation then
  get stacked diagnostics v = constraint_name;
  return v;
end $$;
-- Una orden de u1 por P1, que vale 100
create function pg_temp.order_with(discount numeric, credits numeric, charged numeric) returns text language sql as $$
  select format('insert into public.orders (user_id, product_id, price_id, list_price_mxn, discount_mxn, '
    || 'credits_applied_mxn, charged_mxn) values (%L, %L, %L, 100, %s, %s, %s)',
    pg_temp.id('u1'), pg_temp.id('P1'), pg_temp.id('PR1'), discount, credits, charged)
$$;
select pg_temp.expect(
  pg_temp.state($q$insert into public.orders (user_id, product_id, price_id, list_price_mxn, charged_mxn)
    values (pg_temp.id('u1'), pg_temp.id('P1'), pg_temp.id('PR1'), 1, 1)$q$) = '22023',
  'C7. Una orden con otro precio de lista pasó');
select pg_temp.expect(pg_temp.broken(pg_temp.order_with(x.discount, x.credits, x.charged)) = 'orders_amounts',
  'C7. Pasó una orden ' || x.name)
from (values
  ('que cobra de más', 0, 10, 100),
  ('que cobra de menos', 0, 10, 80),
  ('con más créditos que su precio', 0, 110, -10),
  ('con más créditos que lo que queda tras el descuento', 10, 95, -5),
  ('con más de la mitad en créditos que no resta el descuento', 10, 60, 40),
  ('con créditos negativos', 0, -10, 110),
  ('con descuento negativo', -10, 0, 110),
  ('en 0 sin créditos', 0, 0, 0),
  ('suelta en 0, sin compra del carrito', 0, 100, 0)
) as x(name, discount, credits, charged);
select pg_temp.expect(
  pg_temp.state($q$insert into public.orders (user_id, product_id, price_id, list_price_mxn, charged_mxn)
    values (pg_temp.id('u1'), pg_temp.id('P1'), pg_temp.id('PR4'), 80, 80)$q$) = '23503',
  'C7. Una orden con el precio de otro producto pasó');
select pg_temp.expect(
  pg_temp.state($q$update public.orders set charged_mxn = 1 where id = pg_temp.id('O1')$q$) = '42501',
  'C7. Se cambió el monto de una orden');
select pg_temp.expect(
  pg_temp.state($q$update public.orders set user_id = pg_temp.id('u1') where id = pg_temp.id('O1')$q$) = '42501',
  'C7. Se cambió el dueño de una orden');
select pg_temp.expect(
  pg_temp.state($q$update public.orders set status = 'paid' where id = pg_temp.id('O2')$q$) = '23514',
  'C7. Una orden pagada sin fecha de pago pasó');
select pg_temp.expect(
  pg_temp.rows_changed($q$update public.orders set status = 'refunded' where id = pg_temp.id('O1')$q$) = 1,
  'C7. El servidor no pudo cambiar el estado de una orden');
select pg_temp.expect(
  pg_temp.state($q$delete from public.orders where id = pg_temp.id('O1')$q$) = '42501', 'C7. Se borró una orden');
-- Lo que sí vale. Van al final porque dejan una orden en espera
select pg_temp.expect(pg_temp.broken(pg_temp.order_with(0, 60, 40)) = 'ok',
  'C7. No pasó una orden con más de la mitad en créditos cuya cuenta cuadra');
do $$
declare
  v_coupon uuid;
  c uuid;
begin
  insert into public.coupons (code, kind, percent_off, scope, max_per_user, created_by)
    values ('FUNODIEZ', 'percent', 10, 'all', 5, pg_temp.id('adm')) returning id into v_coupon;
  insert into public.course_checkouts (user_id, method, coupon_id, list_total_mxn, discount_total_mxn, credits_total_mxn,
      charged_total_mxn)
    values (pg_temp.id('u2'), 'card', v_coupon, 100, 10, 60, 30) returning id into c;
  perform pg_temp.expect(pg_temp.broken(format('insert into public.orders (user_id, product_id, price_id, list_price_mxn, '
      || 'discount_mxn, credits_applied_mxn, charged_mxn, method, checkout_id, coupon_id) '
      || 'values (%L, %L, %L, 100, 10, 60, 30, ''card'', %L, %L)',
      pg_temp.id('u2'), pg_temp.id('P1'), pg_temp.id('PR1'), c, v_coupon)) = 'ok',
    'C7. No pasó una orden con cupón y créditos cuya cuenta cuadra');
  insert into public.course_checkouts (user_id, method, list_total_mxn, credits_total_mxn, charged_total_mxn)
    values (pg_temp.id('u3'), 'card', 100, 100, 0) returning id into c;
  perform pg_temp.expect(pg_temp.broken(format('insert into public.orders (user_id, product_id, price_id, list_price_mxn, '
      || 'credits_applied_mxn, charged_mxn, method, checkout_id) values (%L, %L, %L, 100, 100, 0, ''card'', %L)',
      pg_temp.id('u3'), pg_temp.id('P1'), pg_temp.id('PR1'), c)) = 'ok',
    'C7. No pasó una orden del carrito que los créditos cubrieron completa');
end $$;
rollback;

-- Accesos. Solo se quitan, una vez, y nunca se borran mientras la cuenta existe
begin;
select pg_temp.expect(
  pg_temp.state($q$update public.access_grants set revoked_at = null, revoke_reason = null, revoked_by = null
    where user_id = pg_temp.id('u6')$q$) = '42501',
  'C7. Se devolvió un acceso quitado');
select pg_temp.expect(
  pg_temp.state($q$update public.access_grants set ends_at = ends_at + interval '1 year' where user_id = pg_temp.id('u3')$q$)
    = '42501',
  'C7. Se alargó un acceso');
select pg_temp.expect(
  pg_temp.state($q$update public.access_grants set revoked_at = now(), revoke_reason = 'admin', ends_at = now() + interval '1 day'
    where user_id = pg_temp.id('u3')$q$) = '42501',
  'C7. Se quitó un acceso cambiando algo más');
select pg_temp.expect(
  pg_temp.state($q$delete from public.access_grants where user_id = pg_temp.id('u3')$q$) = '42501',
  'C7. Se borró un acceso');
-- Las reglas de grant_access
select pg_temp.expect(
  pg_temp.state($q$select public.grant_access(pg_temp.id('u1'), 'subject', pg_temp.id('S1'), now(), now() + interval '30 days',
    'purchase', pg_temp.id('O2'))$q$) = '22023',
  'C7. Una compra dio acceso por grant_access, que ya no da compras');
select pg_temp.expect(
  pg_temp.state($q$select public.grant_access(pg_temp.id('u1'), 'subject', pg_temp.id('S1'), now(), now() + interval '30 days',
    'purchase', pg_temp.id('O1'))$q$) = '22023',
  'C7. La compra de otra cuenta dio acceso por grant_access');
select pg_temp.expect(
  pg_temp.state($q$select public.grant_access(pg_temp.id('u1'), 'subject', pg_temp.id('S1'), now(), now() + interval '30 days',
    'purchase')$q$) = '22023',
  'C7. Una compra sin orden dio acceso');
select pg_temp.expect(
  pg_temp.state($q$select public.grant_access(pg_temp.id('u1'), 'subject', pg_temp.id('S1'), now(), now() + interval '30 days',
    'manual')$q$) = '23514',
  'C7. Un acceso a mano sin autor pasó');
select pg_temp.expect(
  pg_temp.state($q$select public.grant_access(pg_temp.id('u1'), 'all_courses', null, now(), now() + interval '30 days',
    'subscription')$q$) = '23514',
  'C7. Un acceso de suscripción sin su referencia pasó');
select pg_temp.expect(
  pg_temp.state($q$select public.grant_access('f1000000-0000-0000-0000-0000000000ff', 'all_courses', null, now(),
    now() + interval '30 days', 'migration')$q$) = '22023',
  'C7. Se dio acceso a una cuenta que no existe');
select pg_temp.expect(
  pg_temp.state($q$select public.grant_access(pg_temp.id('u1'), 'subject', pg_temp.id('S1'), now(), now(), 'migration')$q$)
    = '23514',
  'C7. Un acceso que termina al empezar pasó');
rollback;

-- Borrar la cuenta sí se lleva sus órdenes y accesos, como la bitácora de estudio
begin;
delete from auth.users where id = pg_temp.id('u3');
select pg_temp.expect(
  (select count(*) from public.access_grants where user_id = pg_temp.id('u3')) = 0
  and (select count(*) from public.orders where user_id = pg_temp.id('u3')) = 0,
  'C7. Borrar la cuenta no se llevó sus órdenes y accesos');
rollback;

-- ===================================================================== C8. Estructura
select pg_temp.expect(
  not has_table_privilege('anon', 'public.lesson_assets', 'select,insert,update,delete')
  and not has_table_privilege('anon', 'public.orders', 'select,insert,update,delete')
  and not has_table_privilege('anon', 'public.access_grants', 'select,insert,update,delete')
  and not has_table_privilege('anon', 'public.subjects', 'insert,update,delete')
  and not has_table_privilege('anon', 'public.product_prices', 'insert,update,delete'),
  'C8. anon tiene permisos de más');
select pg_temp.expect(
  not has_table_privilege('authenticated', 'public.orders', 'insert,update,delete,truncate')
  and not has_table_privilege('authenticated', 'public.access_grants', 'insert,update,delete,truncate')
  and not has_table_privilege('authenticated', 'public.product_prices', 'update,delete,truncate')
  and not has_table_privilege('authenticated', 'public.products', 'delete,truncate')
  and not has_table_privilege('service_role', 'public.orders', 'insert,update,delete,truncate')
  and not has_table_privilege('service_role', 'public.access_grants', 'insert,update,delete,truncate')
  and not has_table_privilege('service_role', 'public.product_prices', 'update,delete,truncate'),
  'C8. Los libros tienen permisos de escritura directa');
-- lesson_assets tiene una sola política, la del instructor dueño y el admin
select pg_temp.expect(
  (select array_agg(policyname::text) from pg_policies where schemaname = 'public' and tablename = 'lesson_assets')
    = array['lesson_assets_manage'],
  'C8. lesson_assets debe tener solo la política del instructor dueño y el admin');
select pg_temp.expect(
  not exists (select 1 from pg_policies where schemaname = 'public'
    and tablename in ('orders', 'access_grants', 'lesson_assets') and 'anon' = any (roles)),
  'C8. anon tiene una política en lo protegido');
-- Ninguna política nueva usa auth.uid() directo, así no cambia la cuenta de la barrera del dispositivo
select pg_temp.expect(
  not exists (select 1 from pg_policies where schemaname = 'public'
    and tablename in ('subjects', 'blocks', 'lessons', 'lesson_assets', 'products', 'product_prices', 'orders', 'access_grants')
    and coalesce(qual, '') || ' ' || coalesce(with_check, '') ~ 'auth\.uid\(\)'),
  'C8. Una política nueva usa auth.uid() directo');
select pg_temp.expect(
  not has_function_privilege('authenticated', 'public.has_access(uuid, uuid)', 'execute')
  and not has_function_privilege('anon', 'public.has_access(uuid, uuid)', 'execute')
  and has_function_privilege('service_role', 'public.has_access(uuid, uuid)', 'execute')
  and not has_function_privilege('authenticated', 'public.grant_access(uuid, text, uuid, timestamptz, timestamptz, text, uuid, text, uuid, text)', 'execute')
  and not has_function_privilege('authenticated', 'public.revoke_access(uuid, text, uuid)', 'execute')
  and has_function_privilege('authenticated', 'public.admin_grant_access(uuid, text, uuid, timestamptz, text)', 'execute')
  and has_function_privilege('authenticated', 'public.my_access()', 'execute')
  and not has_function_privilege('anon', 'public.my_access()', 'execute')
  and not has_function_privilege('anon', 'public.can_manage_subject(uuid)', 'execute')
  and not has_function_privilege('authenticated', 'public.access_grant_subject(text, uuid, uuid, uuid)', 'execute')
  and has_function_privilege('service_role', 'public.grant_for_order(uuid)', 'execute')
  and has_function_privilege('service_role', 'public.revoke_for_order(uuid, text, uuid)', 'execute')
  and has_function_privilege('service_role', 'public.close_pending_order(uuid, text)', 'execute')
  and has_function_privilege('service_role', 'public.mark_order_paid(uuid, timestamptz, text)', 'execute')
  and not has_function_privilege('authenticated', 'public.mark_order_paid(uuid, timestamptz, text)', 'execute')
  and not has_function_privilege('anon', 'public.mark_order_paid(uuid, timestamptz, text)', 'execute')
  and not has_function_privilege('authenticated', 'public.grant_for_order(uuid)', 'execute')
  and not has_function_privilege('authenticated', 'public.close_pending_order(uuid, text)', 'execute'),
  'C8. Los permisos de las funciones no son los del contrato');
-- Toda función nueva con security definer fija su search_path, y ninguna queda para anon
do $$
declare
  r record;
begin
  for r in
    select p.oid::regprocedure::text as f, p.prosecdef, p.proconfig
    from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
    where ns.nspname = 'public' and p.proname in ('instructs_subject', 'is_instructor_self', 'can_manage_subject',
      'can_manage_block', 'can_manage_lesson', 'access_grant_subject', 'has_access', 'has_tools', 'my_access',
      'my_orders', 'grant_access', 'revoke_access', 'admin_grant_access', 'admin_revoke_access',
      'catalog_touch_updated_at', 'products_guard', 'product_prices_guard', 'orders_guard', 'access_grants_guard',
      'can_manage_grant', 'grant_for_order', 'revoke_for_order', 'close_pending_order', 'mark_order_paid', 'catalog_protect_published',
      'catalog_legacy_key_guard', 'lessons_sample_guard', 'is_team_role')
  loop
    if has_function_privilege('anon', r.f, 'execute') then
      raise exception 'FALLA C8. anon puede ejecutar %', r.f;
    end if;
    if not exists (select 1 from unnest(r.proconfig) c where c like 'search_path=%') then
      raise exception 'FALLA C8. % no fija search_path', r.f;
    end if;
  end loop;
end $$;

select 'TODAS LAS PRUEBAS DEL CONTRATO DE PREGRADO PASARON' as resultado;
