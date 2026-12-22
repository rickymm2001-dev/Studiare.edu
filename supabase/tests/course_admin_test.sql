-- Pruebas del panel de administrador de cursos (D2, migración 20261219000001_course_admin.sql). Corre sobre la misma
-- base que las demás, con usuarios y catálogo propios (prefijo d2). Los precios son valores claramente de prueba.
-- Prueba
--   D1  permisos y roles. Un alumno, un instructor, una sesión sin usuario y anon no llaman nada de esto
--   D2  buscar alumno, dar acceso a mano con has_access, quitarlo con motivo y que cada acción deje su renglón
--   D3  la bitácora no se edita, no se borra y no la lee un alumno
--   D4  productos y precios. El precio nuevo es el vigente, el anterior queda en la historia y el cobro
--       (open_course_order) toma el vigente sin desplegar nada
--   D5  compras e incidentes
--   D6  instructores. El rol, el dueño de una materia y role_audit
--   D7  avisos
--   D8  cada vía deja exactamente un renglón, aunque el admin escriba directo por la API
--   D9  un acceso de compra no se quita aquí, el segundo factor, y degradar al dueño o a otro admin
-- Cada bloque falla con un error si algo no cumple. Las aserciones se filtran a los datos de esta prueba
\set ON_ERROR_STOP on

create or replace function pg_temp.id(k text) returns uuid language plpgsql immutable as $$
declare
  v text := '{
    "adm": "d2000000-0000-0000-0000-0000000000a1", "own": "d2000000-0000-0000-0000-0000000000a2",
    "adm2": "d2000000-0000-0000-0000-0000000000a3",
    "in1": "d2000000-0000-0000-0000-0000000000b1", "in2": "d2000000-0000-0000-0000-0000000000b2",
    "st1": "d2000000-0000-0000-0000-0000000000c1", "st2": "d2000000-0000-0000-0000-0000000000c2",
    "st3": "d2000000-0000-0000-0000-0000000000c3", "st4": "d2000000-0000-0000-0000-0000000000c4",
    "S1": "d2100000-0000-0000-0000-000000000001", "S2": "d2100000-0000-0000-0000-000000000002",
    "B1": "d2200000-0000-0000-0000-000000000001",
    "L1": "d2300000-0000-0000-0000-000000000001", "L2": "d2300000-0000-0000-0000-000000000002",
    "L3": "d2300000-0000-0000-0000-000000000003"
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

create or replace function pg_temp.require_mfa(p_flag jsonb) returns void language sql as $$
  insert into public.platform_settings (key, value) values ('feature_flags', jsonb_build_object('requireMfa', p_flag))
  on conflict (key) do update set value = public.platform_settings.value || jsonb_build_object('requireMfa', p_flag)
$$;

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

-- Cada llamada del panel con argumentos válidos, para probar que nadie sin rol de admin la ejecuta
create or replace function pg_temp.panel_calls() returns text[] language sql as $$
  select array[
    $q$select * from public.admin_find_student('d2-alumno')$q$,
    format($q$select * from public.admin_user_access(%L)$q$, pg_temp.id('st2')),
    format($q$select public.admin_give_course_access(%L, 'tools', null, now() + interval '5 days', 'x')$q$, pg_temp.id('st2')),
    format($q$select public.admin_revoke_course_access(%L, 'motivo')$q$, gen_random_uuid()),
    $q$select * from public.admin_list_orders(null, 10, 0)$q$,
    $q$select * from public.admin_list_order_incidents(10, 0)$q$,
    $q$select * from public.admin_list_products()$q$,
    format($q$select * from public.admin_price_history(%L)$q$, gen_random_uuid()),
    format($q$select public.admin_create_product('lesson', %L, 6)$q$, pg_temp.id('L2')),
    format($q$select public.admin_update_product(%L, 6, false)$q$, gen_random_uuid()),
    format($q$select public.admin_set_product_price(%L, 1.11, 'one_time', null)$q$, gen_random_uuid()),
    $q$select * from public.admin_list_instructors()$q$,
    $q$select * from public.admin_list_subjects()$q$,
    format($q$select public.admin_set_instructor_role(%L, true)$q$, pg_temp.id('st3')),
    format($q$select public.admin_assign_subject_instructor(%L, null)$q$, pg_temp.id('S2')),
    $q$select * from public.admin_list_alerts(true, 10, 0)$q$,
    $q$select public.admin_attend_alert(-1)$q$
  ]
$$;

-- ===================================================================== Preparación, como dueño de la base
insert into auth.users (id, email, raw_user_meta_data) values
  (pg_temp.id('adm'), 'd2-admin@x.mx', '{"alias":"D2 Admin"}'),
  (pg_temp.id('in1'), 'd2-instructor1@x.mx', '{"alias":"D2 Instructor 1"}'),
  (pg_temp.id('in2'), 'd2-instructor2@x.mx', '{"alias":"D2 Instructor 2"}'),
  (pg_temp.id('st1'), 'd2-alumno-a@x.mx', '{"alias":"D2 Alumno A"}'),
  (pg_temp.id('st2'), 'd2-alumno-b@x.mx', '{"alias":"D2 Alumno B"}'),
  (pg_temp.id('st3'), 'd2-alumno-c@x.mx', '{"alias":"D2 Alumno C"}'),
  (pg_temp.id('st4'), 'd2-alumno-d@x.mx', '{"alias":"D2 Alumno D"}'),
  (pg_temp.id('own'), 'd2-dueno@x.mx', '{"alias":"D2 Dueño"}'),
  (pg_temp.id('adm2'), 'd2-admin2@x.mx', '{"alias":"D2 Admin 2"}');
-- La preparación arma roles con update directo. Se marca como ya registrada para que el disparador de cambios
-- directos (20270103000001_role_audit_direct.sql) no meta renglones ajenos a lo que esta prueba cuenta. Va a nivel
-- de sesión porque esta parte corre fuera de una transacción
select set_config('app.role_change_logged', 'on', false);
update public.user_roles set role = 'admin' where user_id in (pg_temp.id('adm'), pg_temp.id('adm2'));
-- Solo puede haber un dueño. Si otra prueba ya dejó uno se usa ese, si no, el de esta prueba
update public.user_roles set role = 'owner'
  where user_id = pg_temp.id('own') and not exists (select 1 from public.user_roles where role = 'owner');
select set_config('d2.owner', (select user_id::text from public.user_roles where role = 'owner'), false);
update public.user_roles set role = 'instructor' where user_id in (pg_temp.id('in1'), pg_temp.id('in2'));
select set_config('app.role_change_logged', '', false);
-- Desde aquí cuenta la prueba D9. El dueño puede venir de otra prueba, con renglones suyos de antes
select set_config('d2.audit_from', (select coalesce(max(id), 0)::text from public.role_audit), false);

insert into public.subjects (id, slug, title, instructor_id, status, position) values
  (pg_temp.id('S1'), 'd2-anatomia', 'D2 Anatomía', pg_temp.id('in1'), 'published', 1),
  (pg_temp.id('S2'), 'd2-bioquimica', 'D2 Bioquímica', null, 'published', 2);
insert into public.blocks (id, subject_id, slug, title, status, position) values
  (pg_temp.id('B1'), pg_temp.id('S1'), 'torax', 'D2 Tórax', 'published', 1);
insert into public.lessons (id, block_id, title, status, position, is_free_sample, duration_seconds) values
  (pg_temp.id('L1'), pg_temp.id('B1'), 'D2 Mediastino', 'published', 1, false, 1000),
  (pg_temp.id('L2'), pg_temp.id('B1'), 'D2 Faringe', 'published', 2, false, 900),
  (pg_temp.id('L3'), pg_temp.id('B1'), 'D2 Borrador', 'draft', 3, false, 600);

-- ===================================================================== D1. Permisos y roles
do $$
declare
  f text;
begin
  foreach f in array array[
    'admin_find_student(text)', 'admin_user_access(uuid)',
    'admin_give_course_access(uuid, text, uuid, timestamptz, text)', 'admin_revoke_course_access(uuid, text)',
    'admin_list_orders(text, integer, integer)', 'admin_list_order_incidents(integer, integer)',
    'admin_list_products()', 'admin_price_history(uuid)', 'admin_create_product(text, uuid, integer)',
    'admin_update_product(uuid, integer, boolean)', 'admin_set_product_price(uuid, numeric, text, text)',
    'admin_list_instructors()', 'admin_list_subjects()', 'admin_set_instructor_role(uuid, boolean)',
    'admin_assign_subject_instructor(uuid, uuid)', 'admin_list_alerts(boolean, integer, integer)',
    'admin_attend_alert(bigint)'
  ] loop
    if has_function_privilege('anon', 'public.' || f, 'execute')
       or has_function_privilege('service_role', 'public.' || f, 'execute')
       or not has_function_privilege('authenticated', 'public.' || f, 'execute') then
      raise exception 'FALLA D1. Permisos de % distintos a los esperados', f;
    end if;
  end loop;
  foreach f in array array[
    'course_admin_gate()', 'log_course_action(text, uuid, text, jsonb)', 'course_target_title(uuid, uuid, uuid)',
    'admin_course_actions_append_only()', 'course_give_access_core(uuid, text, uuid, timestamptz, text)',
    'course_revoke_access_core(uuid, text)', 'products_course_log()', 'product_prices_course_log()',
    'subjects_course_log()', 'admin_alerts_course_log()', 'user_roles_instructor_owner_guard()'
  ] loop
    if has_function_privilege('anon', 'public.' || f, 'execute')
       or has_function_privilege('authenticated', 'public.' || f, 'execute')
       or has_function_privilege('service_role', 'public.' || f, 'execute') then
      raise exception 'FALLA D1. La API puede ejecutar la ayuda interna %', f;
    end if;
  end loop;
end $$;
-- La bitácora. Ninguna escritura desde la API y solo el admin la lee
select pg_temp.expect(
  not has_table_privilege('anon', 'public.admin_course_actions', 'select,insert,update,delete')
  and has_table_privilege('authenticated', 'public.admin_course_actions', 'select')
  and not has_table_privilege('authenticated', 'public.admin_course_actions', 'insert,update,delete')
  and not has_table_privilege('service_role', 'public.admin_course_actions', 'insert,update,delete')
  and (select relrowsecurity from pg_class where oid = 'public.admin_course_actions'::regclass),
  'D1. Los permisos de admin_course_actions no son los esperados');

do $$
declare
  c text;
  k text;
  r text;
  before_n bigint;
begin
  select count(*) into before_n from public.admin_course_actions;
  -- Alumno e instructor lanzan 42501 en cada llamada. Una sesión sin usuario, 28000. anon, 42501
  foreach k in array array['st1', 'in1', 'in2'] loop
    perform pg_temp.as_user(k);
    foreach c in array pg_temp.panel_calls() loop
      r := pg_temp.state(c);
      if r <> '42501' then
        raise exception 'FALLA D1. % debía recibir 42501 en % y recibió %', k, c, r;
      end if;
    end loop;
    reset role;
  end loop;
  perform pg_temp.as_no_session();
  foreach c in array pg_temp.panel_calls() loop
    r := pg_temp.state(c);
    if r <> '28000' then
      raise exception 'FALLA D1. Sin usuario debía recibir 28000 en % y recibió %', c, r;
    end if;
  end loop;
  reset role;
  perform pg_temp.as_anon();
  foreach c in array pg_temp.panel_calls() loop
    r := pg_temp.state(c);
    if r <> '42501' then
      raise exception 'FALLA D1. anon debía recibir 42501 en % y recibió %', c, r;
    end if;
  end loop;
  reset role;
  -- Las dos de F1 también piden admin
  perform pg_temp.as_user('in1');
  if pg_temp.state(format($q$select public.admin_grant_access(%L, 'tools', null, now() + interval '5 days', 'x')$q$,
       pg_temp.id('st2'))) <> '42501'
     or pg_temp.state(format($q$select public.admin_revoke_access(%L)$q$, gen_random_uuid())) <> '42501' then
    raise exception 'FALLA D1. Un instructor llamó admin_grant_access o admin_revoke_access';
  end if;
  reset role;
  if (select count(*) from public.admin_course_actions) <> before_n then
    raise exception 'FALLA D1. Una llamada rechazada dejó renglones en la bitácora';
  end if;
end $$;

-- ===================================================================== D2. Buscar, dar y quitar acceso
begin;
select pg_temp.as_user('adm');
select pg_temp.expect(
  (select count(*) from public.admin_find_student('d2-alumno-b')) = 1
  and (select email from public.admin_find_student('d2-alumno-b')) = 'd2-alumno-b@x.mx'
  and (select count(*) from public.admin_find_student('D2-ALUMNO-')) >= 4,
  'D2. La búsqueda por correo no encontró lo esperado');
select pg_temp.expect(
  pg_temp.state($q$select * from public.admin_find_student('ab')$q$) = '22023'
  and pg_temp.state($q$select * from public.admin_find_student('   ')$q$) = '22023'
  and (select count(*) from public.admin_find_student('d2%')) = 0,
  'D2. Una búsqueda corta debía rechazarse y los comodines buscarse tal cual');
rollback;

begin;
select pg_temp.as_user('adm');
-- Datos inválidos
select pg_temp.expect(
  pg_temp.state(format($q$select public.admin_give_course_access(%L, 'subject', %L, now() - interval '1 day', 'x')$q$,
    pg_temp.id('st2'), pg_temp.id('S1'))) = '22023'
  and pg_temp.state(format($q$select public.admin_give_course_access(%L, 'subject', %L, now() + interval '2000 days', 'x')$q$,
    pg_temp.id('st2'), pg_temp.id('S1'))) = '22023'
  and pg_temp.state(format($q$select public.admin_give_course_access(%L, 'subject', %L, now() + interval '5 days', 'x')$q$,
    pg_temp.id('st2'), gen_random_uuid())) = '22023'
  and pg_temp.state(format($q$select public.admin_give_course_access(%L, 'tools', %L, now() + interval '5 days', 'x')$q$,
    pg_temp.id('st2'), pg_temp.id('S1'))) = '22023'
  and pg_temp.state(format($q$select public.admin_give_course_access(%L, 'tutor', null, now() + interval '5 days', 'x')$q$,
    pg_temp.id('st2'))) = '22023'
  and pg_temp.state(format($q$select public.admin_give_course_access(%L, 'tools', null, now() + interval '5 days', 'x')$q$,
    gen_random_uuid())) = '22023',
  'D2. Un acceso a mano inválido debía rechazarse con 22023');
-- Contenido en borrador. El panel y la función de F1 lo rechazan con 22023
select pg_temp.expect(
  pg_temp.state(format($q$select public.admin_give_course_access(%L, 'lesson', %L, now() + interval '5 days', 'x')$q$,
    pg_temp.id('st2'), pg_temp.id('L3'))) = '22023'
  and pg_temp.state(format($q$select public.admin_grant_access(%L, 'lesson', %L, now() + interval '5 days', 'x')$q$,
    pg_temp.id('st2'), pg_temp.id('L3'))) = '22023',
  'D2. Un acceso a una clase en borrador debía rechazarse con 22023');
create temp table d2_grant as
  select public.admin_give_course_access(pg_temp.id('st2'), 'subject', pg_temp.id('S1'),
    now() + interval '30 days', 'prueba D2') as id;
reset role;
-- Se escribe en una sentencia y se lee en otra
select pg_temp.expect(
  public.has_access(pg_temp.id('st2'), pg_temp.id('L1')) and public.has_access(pg_temp.id('st2'), pg_temp.id('L2')),
  'D2. El acceso a mano no abrió las clases de la materia para has_access');
select pg_temp.expect(
  not public.has_access(pg_temp.id('st1'), pg_temp.id('L1')),
  'D2. El acceso a mano de un alumno abrió la clase a otro');
select pg_temp.expect(
  (select g.source = 'manual' and g.granted_by = pg_temp.id('adm') and g.revoked_at is null and g.note = 'prueba D2'
     from public.access_grants g where g.id = (select id from d2_grant)),
  'D2. El acceso a mano no quedó con origen manual y su autor');
select pg_temp.expect(
  (select count(*) = 1 and bool_and(actor_id = pg_temp.id('adm') and target_user = pg_temp.id('st2')
      and created_at > now() - interval '1 minute' and detail ->> 'scope' = 'subject')
   from public.admin_course_actions where action = 'access_granted' and target_id = (select id::text from d2_grant)),
  'D2. Dar acceso no dejó su renglón con quién y cuándo');
select pg_temp.as_user('adm');
select pg_temp.expect(
  (select a.state = 'active' and a.source = 'manual' and a.title = 'D2 Anatomía' and a.scope = 'subject'
     from public.admin_user_access(pg_temp.id('st2')) a where a.id = (select id from d2_grant)),
  'D2. El acceso a mano no salió vigente en la lista del alumno');
-- Quitar pide motivo
select pg_temp.expect(
  pg_temp.state(format($q$select public.admin_revoke_course_access(%L, '')$q$, (select id from d2_grant))) = '22023'
  and pg_temp.state(format($q$select public.admin_revoke_course_access(%L, 'ab')$q$, (select id from d2_grant))) = '22023',
  'D2. Quitar un acceso sin motivo debía rechazarse');
create temp table d2_revoke as
  select public.admin_revoke_course_access((select id from d2_grant), 'Pidió la baja, prueba D2') as done;
create temp table d2_revoke_again as
  select public.admin_revoke_course_access((select id from d2_grant), 'Otra vez') as done;
select pg_temp.expect(
  (select done from d2_revoke) and not (select done from d2_revoke_again),
  'D2. Quitar un acceso debía devolver true una vez y false la segunda');
select pg_temp.expect(
  (select a.state = 'revoked' and a.revoke_reason = 'admin' and a.revoked_at is not null
     from public.admin_user_access(pg_temp.id('st2')) a where a.id = (select id from d2_grant)),
  'D2. El acceso quitado no salió como quitado');
reset role;
select pg_temp.expect(
  not public.has_access(pg_temp.id('st2'), pg_temp.id('L1')),
  'D2. Quitar el acceso no cerró has_access');
select pg_temp.expect(
  (select g.revoked_at is not null and g.revoked_by = pg_temp.id('adm') and g.revoke_reason = 'admin'
     from public.access_grants g where g.id = (select id from d2_grant)),
  'D2. Quitar no marcó el acceso con su autor y su motivo (y no lo borró)');
select pg_temp.expect(
  (select count(*) = 1 and bool_and(actor_id = pg_temp.id('adm') and target_user = pg_temp.id('st2')
      and detail ->> 'reason' = 'Pidió la baja, prueba D2' and created_at > now() - interval '1 minute')
   from public.admin_course_actions where action = 'access_revoked' and target_id = (select id::text from d2_grant)),
  'D2. Quitar el acceso no dejó un solo renglón con su motivo, quién y cuándo');

-- Las funciones de F1 ahora también dejan su renglón
select pg_temp.as_user('adm');
create temp table d2_old_grant as
  select public.admin_grant_access(pg_temp.id('st2'), 'tools', null, now() + interval '10 days', 'vieja') as id;
create temp table d2_old_revoke as select public.admin_revoke_access((select id from d2_old_grant)) as done;
reset role;
select pg_temp.expect(
  (select done from d2_old_revoke)
  and (select count(*) from public.admin_course_actions
       where target_id = (select id::text from d2_old_grant) and actor_id = pg_temp.id('adm')
         and action in ('access_granted', 'access_revoked')) = 2,
  'D2. admin_grant_access y admin_revoke_access no dejaron su renglón');
rollback;

-- ===================================================================== D3. La bitácora solo se agrega
begin;
select pg_temp.as_user('adm');
create temp table d2_log_grant as
  select public.admin_give_course_access(pg_temp.id('st2'), 'tools', null, now() + interval '5 days', 'bitácora') as id;
reset role;
select pg_temp.expect(
  (select count(*) from public.admin_course_actions where target_id = (select id::text from d2_log_grant)) = 1,
  'D3. La acción de prueba no dejó su renglón');
select pg_temp.expect(
  pg_temp.state($q$update public.admin_course_actions set detail = '{}'::jsonb$q$) = '42501'
  and pg_temp.state('delete from public.admin_course_actions') = '42501'
  and pg_temp.state('truncate public.admin_course_actions') = '42501',
  'D3. La bitácora se pudo editar, borrar o truncar, incluso como dueño de la base');
-- Ni el admin por la API
select pg_temp.as_user('adm');
select pg_temp.expect(
  pg_temp.state($q$update public.admin_course_actions set detail = '{}'::jsonb$q$) = '42501'
  and pg_temp.state('delete from public.admin_course_actions') = '42501'
  and pg_temp.state($q$insert into public.admin_course_actions (actor_id, action) values (gen_random_uuid(), 'price_added')$q$) = '42501'
  and (select count(*) from public.admin_course_actions where target_id = (select id::text from d2_log_grant)) = 1,
  'D3. El admin pudo escribir la bitácora por la API o no pudo leerla');
-- Un alumno y un instructor no la ven
select pg_temp.as_user('st1');
select pg_temp.expect((select count(*) from public.admin_course_actions) = 0, 'D3. Un alumno leyó la bitácora');
select pg_temp.as_user('in1');
select pg_temp.expect((select count(*) from public.admin_course_actions) = 0, 'D3. Un instructor leyó la bitácora');
rollback;

-- ===================================================================== D4. Productos y precios
-- Cada cambio va en su propia transacción, porque un precio vigente es el de valid_from más reciente que ya empezó
-- y valid_from es el inicio de la transacción
begin;
select pg_temp.as_user('adm');
select pg_temp.expect(
  pg_temp.state(format($q$select public.admin_create_product('plan', %L, 6)$q$, pg_temp.id('L1'))) = '22023'
  and pg_temp.state(format($q$select public.admin_create_product('lesson', %L, 0)$q$, pg_temp.id('L1'))) = '22023'
  and pg_temp.state(format($q$select public.admin_create_product('lesson', %L, 37)$q$, pg_temp.id('L1'))) = '22023'
  and pg_temp.state(format($q$select public.admin_create_product('lesson', %L, 6)$q$, gen_random_uuid())) = '22023',
  'D4. Un producto inválido debía rechazarse con 22023');
create temp table d2_product as select public.admin_create_product('lesson', pg_temp.id('L1'), 6) as id;
select pg_temp.expect(
  pg_temp.state(format($q$select public.admin_create_product('lesson', %L, 6)$q$, pg_temp.id('L1'))) = '22023',
  'D4. Un segundo producto de la misma clase debía rechazarse');
reset role;
select pg_temp.expect(
  (select p.kind = 'lesson' and p.lesson_id = pg_temp.id('L1') and p.access_months = 6 and not p.visible
     from public.products p where p.id = (select id from d2_product)),
  'D4. El producto nuevo debía nacer escondido con sus meses');
select pg_temp.expect(
  (select count(*) = 1 and bool_and(actor_id = pg_temp.id('adm') and created_at > now() - interval '1 minute')
   from public.admin_course_actions where action = 'product_created' and target_id = (select id::text from d2_product)),
  'D4. Crear el producto no dejó su renglón');
select pg_temp.as_user('adm');
-- Sin precio no se muestra
select pg_temp.expect(
  pg_temp.state(format($q$select public.admin_update_product(%L, 6, true)$q$, (select id from d2_product))) = '22023',
  'D4. Un producto sin precio no debía poder mostrarse');
-- Un precio inválido
select pg_temp.expect(
  pg_temp.state(format($q$select public.admin_set_product_price(%L, 0, 'one_time', null)$q$, (select id from d2_product))) = '22023'
  and pg_temp.state(format($q$select public.admin_set_product_price(%L, -1.00, 'one_time', null)$q$, (select id from d2_product))) = '22023'
  and pg_temp.state(format($q$select public.admin_set_product_price(%L, 1.234, 'one_time', null)$q$, (select id from d2_product))) = '22023'
  and pg_temp.state(format($q$select public.admin_set_product_price(%L, null, 'one_time', null)$q$, (select id from d2_product))) = '22023'
  and pg_temp.state(format($q$select public.admin_set_product_price(%L, 1.11, 'month', 'price_prueba')$q$, (select id from d2_product))) = '22023'
  and pg_temp.state(format($q$select public.admin_set_product_price(%L, 1.11, 'tri', null)$q$, (select id from d2_product))) = '22023'
  and pg_temp.state(format($q$select public.admin_set_product_price(%L, 1.11, 'one_time', null)$q$, gen_random_uuid())) = '22023',
  'D4. Un precio inválido debía rechazarse con 22023');
-- Los renglones de precio no se escriben ni se editan por la API, ni siquiera el admin
select pg_temp.expect(
  pg_temp.state($q$update public.product_prices set amount_mxn = 1$q$) = '42501'
  and pg_temp.state('delete from public.product_prices') = '42501',
  'D4. El admin pudo editar o borrar un precio');
reset role;
-- Los precios recurrentes de los planes se rechazan por ahora, con su propio texto
do $$
declare
  v uuid;
  m text;
begin
  select id into v from public.products where kind = 'plan' limit 1;
  if v is null then
    insert into public.products (kind, plan, visible) values ('plan', 'plus', false) returning id into v;
  end if;
  perform pg_temp.as_user('adm');
  begin
    perform public.admin_set_product_price(v, 5, 'month', 'price_abc123');
    raise exception 'FALLA D4. Se aceptó un precio mensual de un plan';
  exception when sqlstate '22023' then
    m := sqlerrm;
  end;
  if m not like '%planes se configuran después%' then
    raise exception 'FALLA D4. El rechazo del precio mensual no explica que los planes van después: %', m;
  end if;
  begin
    perform public.admin_set_product_price(v, 50, 'year', 'price_abc123');
    raise exception 'FALLA D4. Se aceptó un precio anual de un plan';
  exception when sqlstate '22023' then
    null;
  end;
  begin
    perform public.admin_set_product_price(v, 5, 'one_time', null);
    raise exception 'FALLA D4. Se aceptó un pago único para un plan';
  exception when sqlstate '22023' then
    null;
  end;
  reset role;
end $$;
commit;

begin;
select pg_temp.as_user('adm');
create temp table d2_price1 as
  select public.admin_set_product_price((select id from d2_product), 12.34, 'one_time', null) as id;
commit;
select pg_temp.expect(
  (select c.amount_mxn = 12.34 and c.id = (select id from d2_price1) and c.billing = 'one_time'
     from public.current_product_prices c where c.product_id = (select id from d2_product)),
  'D4. El primer precio no es el vigente');
select pg_temp.expect(
  (select pp.created_by = pg_temp.id('adm') from public.product_prices pp where pp.id = (select id from d2_price1)),
  'D4. El precio no guardó quién lo agregó');

begin;
select pg_temp.as_user('adm');
create temp table d2_price2 as
  select public.admin_set_product_price((select id from d2_product), 23.45, 'one_time', null) as id;
commit;
select pg_temp.expect(
  (select c.amount_mxn = 23.45 and c.id = (select id from d2_price2)
     from public.current_product_prices c where c.product_id = (select id from d2_product)),
  'D4. El precio nuevo no es el vigente');
select pg_temp.expect(
  (select count(*) = 2 and bool_or(id = (select id from d2_price1) and amount_mxn = 12.34)
   from public.product_prices where product_id = (select id from d2_product)),
  'D4. El precio anterior no sigue en la historia');
select pg_temp.expect(
  (select count(*) = 2 and bool_and(actor_id = pg_temp.id('adm') and created_at > now() - interval '5 minutes')
      and bool_or((detail ->> 'before_amount_mxn')::numeric = 12.34 and (detail ->> 'amount_mxn')::numeric = 23.45)
   from public.admin_course_actions where action = 'price_added' and detail ->> 'product' = (select id::text from d2_product)),
  'D4. Los dos precios no dejaron su renglón con el monto anterior y el nuevo');

begin;
select pg_temp.as_user('adm');
select pg_temp.expect(
  (select count(*) = 2 and bool_or(h.is_current and h.amount_mxn = 23.45) and bool_or(not h.is_current and h.amount_mxn = 12.34)
   from public.admin_price_history((select id from d2_product)) h),
  'D4. admin_price_history debía mostrar los dos precios y cuál es el vigente');
select pg_temp.expect(
  pg_temp.state(format($q$select public.admin_update_product(%L, 99, true)$q$, (select id from d2_product))) = '22023'
  and pg_temp.state(format($q$select public.admin_update_product(%L, 6, null)$q$, (select id from d2_product))) = '22023',
  'D4. Meses o visibilidad inválidos debían rechazarse');
select public.admin_update_product((select id from d2_product), 12, true);
select pg_temp.expect(
  (select p.product_id = (select id from d2_product) and p.amount_mxn = 23.45 and p.access_months = 12 and p.visible
     and p.title = 'D2 Mediastino' and p.context_title = 'D2 Anatomía'
   from public.admin_list_products() p where p.product_id = (select id from d2_product)),
  'D4. admin_list_products no mostró el producto con su precio vigente');
commit;
select pg_temp.expect(
  (select access_months = 12 and visible and kind = 'lesson' and lesson_id = pg_temp.id('L1')
   from public.products where id = (select id from d2_product)),
  'D4. Los meses y la visibilidad no cambiaron, o cambió lo que vende el producto');
select pg_temp.expect(
  (select count(*) = 1 and bool_and(actor_id = pg_temp.id('adm') and (detail ->> 'access_months')::int = 12)
   from public.admin_course_actions where action = 'product_updated' and target_id = (select id::text from d2_product)),
  'D4. Cambiar el producto no dejó su renglón');

-- El cobro lee el precio vigente, sin desplegar nada. open_course_order es la de B1
create temp table d2_open1 as select public.open_course_order(pg_temp.id('st3'), (select id from d2_product), 'card') as r;
select pg_temp.expect(
  (select (r ->> 'ok')::boolean and (r ->> 'charged_mxn')::numeric = 23.45 and (r ->> 'amount_cents')::bigint = 2345
   from d2_open1),
  'D4. open_course_order no cobró el precio vigente puesto desde el panel');
begin;
select pg_temp.as_user('adm');
create temp table d2_price3 as
  select public.admin_set_product_price((select id from d2_product), 34.56, 'one_time', null) as id;
commit;
create temp table d2_open2 as select public.open_course_order(pg_temp.id('st3'), (select id from d2_product), 'card') as r;
select pg_temp.expect(
  (select (r ->> 'ok')::boolean and (r ->> 'charged_mxn')::numeric = 34.56 and (r ->> 'amount_cents')::bigint = 3456
     and (r ->> 'order_id') <> (select r ->> 'order_id' from d2_open1)
   from d2_open2),
  'D4. Un precio cambiado desde el panel no llegó a la siguiente orden');
select pg_temp.expect(
  (select count(*) = 3 from public.product_prices where product_id = (select id from d2_product)),
  'D4. La historia de precios debía tener tres renglones');

-- ===================================================================== D5. Compras e incidentes
-- Las tablas temporales de arriba son del dueño de la base. Las lee también el rol authenticated
grant select on d2_open1, d2_open2 to public;
select public.record_order_incident((select (r ->> 'order_id')::uuid from d2_open2), 'duplicate_payment',
  '{"event_id":"d2-evento"}'::jsonb);
begin;
select pg_temp.as_user('adm');
select pg_temp.expect(pg_temp.state($q$select * from public.admin_list_orders('nada', 10, 0)$q$) = '22023',
  'D5. Un estado de orden inexistente debía rechazarse');
select pg_temp.expect(
  (select count(*) = 1 and bool_and(status = 'pending' and charged_mxn = 34.56 and kind = 'lesson'
      and title = 'D2 Mediastino' and method = 'card' and alias = 'D2 Alumno C' and email = 'd2-alumno-c@x.mx'
      and incident_count = 1 and total >= 1)
   from public.admin_list_orders(null, 100, 0) o where o.user_id = pg_temp.id('st3') and o.status = 'pending'),
  'D5. La lista de órdenes no mostró la orden pendiente con su monto, método, alumno e incidente');
select pg_temp.expect(
  (select count(*) from public.admin_list_orders('canceled', 100, 0) o where o.user_id = pg_temp.id('st3')) = 1
  and (select count(*) from public.admin_list_orders('paid', 100, 0) o where o.user_id = pg_temp.id('st3')) = 0,
  'D5. El filtro por estado no separó la orden cancelada de la pendiente ni de las pagadas');
select pg_temp.expect(
  (select count(*) = 1 and bool_and(kind = 'duplicate_payment' and order_status = 'pending' and alias = 'D2 Alumno C')
   from public.admin_list_order_incidents(100, 0) i where i.order_id = (select (r ->> 'order_id')::uuid from d2_open2)),
  'D5. La lista de incidentes no mostró el incidente de la orden');
rollback;

-- ===================================================================== D6. Instructores
begin;
select pg_temp.as_user('adm');
select pg_temp.expect(
  pg_temp.state(format($q$select public.admin_set_instructor_role(%L, true)$q$, pg_temp.id('adm'))) = '22023'
  and pg_temp.state(format($q$select public.admin_set_instructor_role(%L, true)$q$, gen_random_uuid())) = '22023'
  and pg_temp.state(format($q$select public.admin_assign_subject_instructor(%L, %L)$q$, pg_temp.id('S2'), pg_temp.id('st1'))) = '22023'
  and pg_temp.state(format($q$select public.admin_assign_subject_instructor(%L, null)$q$, gen_random_uuid())) = '22023',
  'D6. Operaciones inválidas de instructores debían rechazarse con 22023');
select public.admin_set_instructor_role(pg_temp.id('st4'), true);
reset role;
select pg_temp.expect(
  (select role::text = 'instructor' from public.user_roles where user_id = pg_temp.id('st4')),
  'D6. El alumno no quedó como instructor');
select pg_temp.expect(
  (select count(*) = 1 and bool_and(old_role::text = 'student' and changed_by = pg_temp.id('adm'))
   from public.role_audit where user_id = pg_temp.id('st4') and new_role::text = 'instructor'),
  'D6. role_audit no guardó quién dio el rol');
select pg_temp.expect(
  (select count(*) = 1 and bool_and(actor_id = pg_temp.id('adm') and (detail ->> 'enabled')::boolean)
   from public.admin_course_actions where action = 'instructor_role_set' and target_user = pg_temp.id('st4')),
  'D6. Dar el rol no dejó su renglón');
select pg_temp.as_user('adm');
select public.admin_assign_subject_instructor(pg_temp.id('S2'), pg_temp.id('st4'));
select pg_temp.expect(
  (select count(*) = 2 from public.admin_list_instructors() i where i.user_id in (pg_temp.id('in1'), pg_temp.id('st4')))
  and (select i.subject_count = 1 from public.admin_list_instructors() i where i.user_id = pg_temp.id('st4'))
  and (select s.instructor_id = pg_temp.id('st4') and s.instructor_alias = 'D2 Alumno D'
       from public.admin_list_subjects() s where s.id = pg_temp.id('S2')),
  'D6. Las listas de instructores y de materias no reflejaron la asignación');
-- Con materia no se quita el rol
select pg_temp.expect(
  pg_temp.state(format($q$select public.admin_set_instructor_role(%L, false)$q$, pg_temp.id('st4'))) = '22023',
  'D6. Se quitó el rol a un instructor que todavía es dueño de una materia');
select public.admin_assign_subject_instructor(pg_temp.id('S2'), null);
select public.admin_set_instructor_role(pg_temp.id('st4'), false);
reset role;
select pg_temp.expect(
  (select role::text = 'student' from public.user_roles where user_id = pg_temp.id('st4'))
  and (select instructor_id is null from public.subjects where id = pg_temp.id('S2'))
  and (select count(*) = 2 from public.role_audit where user_id = pg_temp.id('st4')),
  'D6. Quitar el rol no dejó al alumno como alumno con su renglón en role_audit');
select pg_temp.expect(
  (select count(*) = 2 and bool_and(actor_id = pg_temp.id('adm'))
   from public.admin_course_actions where action = 'subject_instructor_set' and target_id = pg_temp.id('S2')::text),
  'D6. Asignar la materia no dejó sus dos renglones');
rollback;

-- ===================================================================== D7. Avisos
begin;
-- Las pruebas anteriores dejan avisos de cambio de rol (20270203000002). Se atienden para que no llenen la página de 100
update public.admin_alerts set resolved_at = now() - interval '1 day', resolved_by = pg_temp.id('adm') where resolved_at is null;
insert into public.admin_alerts (kind, user_id, detail) values ('d2_prueba', pg_temp.id('st2'), '{"nota":"prueba"}');
select pg_temp.as_user('adm');
select pg_temp.expect(
  (select count(*) = 1 and bool_and(a.alias = 'D2 Alumno B' and a.resolved_at is null)
   from public.admin_list_alerts(false, 100, 0) a where a.kind = 'd2_prueba'),
  'D7. La lista de avisos no mostró el aviso abierto');
create temp table d2_alert as
  select a.id from public.admin_list_alerts(false, 100, 0) a where a.kind = 'd2_prueba';
create temp table d2_alert_done as select public.admin_attend_alert((select id from d2_alert)) as done;
create temp table d2_alert_again as select public.admin_attend_alert((select id from d2_alert)) as done;
select pg_temp.expect((select done from d2_alert_done) and not (select done from d2_alert_again),
  'D7. Atender un aviso debía devolver true una vez y false la segunda');
select pg_temp.expect(
  (select count(*) = 0 from public.admin_list_alerts(false, 100, 0) a where a.kind = 'd2_prueba')
  and (select count(*) = 1 from public.admin_list_alerts(true, 100, 0) a
       where a.kind = 'd2_prueba' and a.resolved_at is not null),
  'D7. El aviso atendido no salió de los abiertos o no quedó en los resueltos');
reset role;
select pg_temp.expect(
  (select a.resolved_by = pg_temp.id('adm') and a.resolved_at is not null
   from public.admin_alerts a where a.id = (select id from d2_alert)),
  'D7. El aviso no guardó quién lo atendió');
select pg_temp.expect(
  (select count(*) = 1 and bool_and(actor_id = pg_temp.id('adm'))
   from public.admin_course_actions where action = 'alert_attended' and target_id = (select id::text from d2_alert)),
  'D7. Atender el aviso no dejó su renglón');
rollback;

-- ===================================================================== D8. Cada vía deja exactamente un renglón
-- El admin tiene escritura directa en estas tablas por las políticas de F1. Los disparadores dejan el renglón
-- con auth.uid() como autor. Se escribe en una sentencia y se cuenta en otra
begin;
select pg_temp.as_user('adm');
do $$
declare
  v uuid;
begin
  insert into public.products (kind, lesson_id, access_months, visible)
    values ('lesson', pg_temp.id('L2'), 3, false) returning id into v;
  perform set_config('d2.direct_product', v::text, true);
end $$;
reset role;
select pg_temp.expect(
  (select count(*) = 1 and bool_and(actor_id = pg_temp.id('adm') and detail ->> 'kind' = 'lesson')
   from public.admin_course_actions
   where action = 'product_created' and target_id = current_setting('d2.direct_product')),
  'D8. Crear un producto directo por la API no dejó un solo renglón');
select pg_temp.as_user('adm');
update public.products set access_months = 4 where id = current_setting('d2.direct_product')::uuid;
reset role;
select pg_temp.expect(
  (select count(*) = 1 and bool_and(actor_id = pg_temp.id('adm') and (detail ->> 'before_months')::int = 3
      and (detail ->> 'access_months')::int = 4)
   from public.admin_course_actions
   where action = 'product_updated' and target_id = current_setting('d2.direct_product')),
  'D8. Editar un producto directo no dejó un solo renglón');
select pg_temp.as_user('adm');
insert into public.product_prices (product_id, amount_mxn, billing)
  values (current_setting('d2.direct_product')::uuid, 9.99, 'one_time');
reset role;
select pg_temp.expect(
  (select count(*) = 1 and bool_and(actor_id = pg_temp.id('adm') and (detail ->> 'amount_mxn')::numeric = 9.99)
   from public.admin_course_actions
   where action = 'price_added' and detail ->> 'product' = current_setting('d2.direct_product')),
  'D8. Agregar un precio directo no dejó un solo renglón');
-- El dueño de la base sin sesión (el servidor, las migraciones) no tiene quién y no deja renglón
select set_config('request.jwt.claim.sub', '', true), set_config('request.jwt.claims', '{}', true);
update public.products set access_months = 5 where id = current_setting('d2.direct_product')::uuid;
select pg_temp.expect(
  (select count(*) = 1 from public.admin_course_actions
   where action = 'product_updated' and target_id = current_setting('d2.direct_product')),
  'D8. Un cambio sin sesión dejó renglón');
-- Dueño de una materia directo
select pg_temp.as_user('adm');
update public.subjects set instructor_id = pg_temp.id('in2') where id = pg_temp.id('S2');
reset role;
select pg_temp.expect(
  (select count(*) = 1 and bool_and(actor_id = pg_temp.id('adm') and target_user = pg_temp.id('in2'))
   from public.admin_course_actions
   where action = 'subject_instructor_set' and target_id = pg_temp.id('S2')::text),
  'D8. Cambiar el dueño de una materia directo no dejó un solo renglón');
-- Atender un aviso con la función de A1, sin pasar por el panel
insert into public.admin_alerts (kind, user_id, detail) values ('d2_directo', pg_temp.id('st2'), '{}');
select pg_temp.as_user('adm');
create temp table d2_direct_alert as select id from public.admin_alerts where kind = 'd2_directo';
select public.admin_resolve_alert((select id from d2_direct_alert));
reset role;
select pg_temp.expect(
  (select count(*) = 1 and bool_and(actor_id = pg_temp.id('adm'))
   from public.admin_course_actions where action = 'alert_attended' and target_id = (select id::text from d2_direct_alert)),
  'D8. Atender un aviso con admin_resolve_alert no dejó un solo renglón');
-- El rol por set_user_role queda en role_audit, un solo renglón, y no se quita a quien es dueño de una materia
select pg_temp.as_user('adm');
select public.set_user_role(pg_temp.id('st3'), 'instructor');
select pg_temp.expect(
  pg_temp.state(format($q$select public.set_user_role(%L, 'student')$q$, pg_temp.id('in2'))) = '22023',
  'D8. set_user_role quitó el rol a un instructor que es dueño de una materia');
reset role;
select pg_temp.expect(
  (select count(*) = 1 from public.role_audit where user_id = pg_temp.id('st3') and new_role::text = 'instructor')
  and (select role::text = 'instructor' from public.user_roles where user_id = pg_temp.id('in2')),
  'D8. set_user_role no dejó un solo renglón en role_audit o cambió el rol bloqueado');
rollback;

-- ===================================================================== D9. Compras, segundo factor y degradar roles
-- Un acceso de compra no se quita desde el panel. Se quita con la devolución de su orden
begin;
select public.mark_order_paid((select (r ->> 'order_id')::uuid from d2_open2), now(), 'pi_d2_prueba');
create temp table d2_paid_grant as
  select g.grant_id from public.grant_for_order((select (r ->> 'order_id')::uuid from d2_open2)) g;
grant select on d2_paid_grant to public;
select pg_temp.expect(
  (select source = 'purchase' and revoked_at is null from public.access_grants where id = (select grant_id from d2_paid_grant)),
  'D9. La compra de prueba no quedó con su acceso');
select pg_temp.as_user('adm');
select pg_temp.expect(
  (select a.source = 'purchase' and a.state = 'active'
   from public.admin_user_access(pg_temp.id('st3')) a where a.id = (select grant_id from d2_paid_grant)),
  'D9. La lista del alumno no mostró el acceso de compra con su origen');
select pg_temp.expect(
  pg_temp.state(format($q$select public.admin_revoke_course_access(%L, 'Motivo de prueba')$q$,
    (select grant_id from d2_paid_grant))) = '22023'
  and pg_temp.state(format($q$select public.admin_revoke_access(%L)$q$, (select grant_id from d2_paid_grant))) = '22023',
  'D9. Se pudo quitar un acceso de compra desde el panel');
reset role;
select pg_temp.expect(
  (select revoked_at is null from public.access_grants where id = (select grant_id from d2_paid_grant))
  and (select o.status = 'paid' from public.orders o where o.id = (select (r ->> 'order_id')::uuid from d2_open2))
  and (select count(*) = 0 from public.admin_course_actions where target_id = (select grant_id::text from d2_paid_grant)),
  'D9. Rechazar el retiro cambió el acceso, la orden o dejó renglón');
rollback;

-- Con la bandera del segundo factor, el admin sin él (aal1) no es admin y recibe 42501 en todo
begin;
select pg_temp.require_mfa('true'::jsonb);
do $$
declare
  c text;
  r text;
begin
  perform pg_temp.as_user('adm', null, 'aal1');
  foreach c in array pg_temp.panel_calls() loop
    r := pg_temp.state(c);
    if r <> '42501' then
      raise exception 'FALLA D9. El admin sin segundo factor debía recibir 42501 en % y recibió %', c, r;
    end if;
  end loop;
  if pg_temp.state(format($q$select public.admin_grant_access(%L, 'tools', null, now() + interval '5 days', 'x')$q$,
       pg_temp.id('st2'))) <> '42501'
     or pg_temp.state(format($q$select public.admin_revoke_access(%L)$q$, gen_random_uuid())) <> '42501' then
    raise exception 'FALLA D9. El admin sin segundo factor llamó las funciones de F1';
  end if;
  reset role;
  perform pg_temp.as_user('adm', null, 'aal2');
  if pg_temp.state($q$select * from public.admin_list_subjects()$q$) <> 'ok' then
    raise exception 'FALLA D9. El admin con segundo factor no pudo usar el panel';
  end if;
  reset role;
end $$;
rollback;

-- Degradar al dueño o a otro admin. Un admin no puede, ni por set_user_role ni por el panel
begin;
select pg_temp.as_user('adm');
select pg_temp.expect(
  pg_temp.state(format($q$select public.set_user_role(%L, 'student')$q$, current_setting('d2.owner')::uuid)) = '42501'
  and pg_temp.state(format($q$select public.set_user_role(%L, 'student')$q$, pg_temp.id('adm2'))) = '42501'
  and pg_temp.state(format($q$select public.set_user_role(%L, 'instructor')$q$, pg_temp.id('adm2'))) = '42501'
  and pg_temp.state(format($q$select public.set_user_role(%L, 'student')$q$, pg_temp.id('adm'))) = '42501'
  and pg_temp.state(format($q$select public.set_user_role(%L, 'admin')$q$, pg_temp.id('st1'))) = '42501'
  and pg_temp.state(format($q$select public.admin_set_instructor_role(%L, true)$q$, current_setting('d2.owner')::uuid)) = '22023'
  and pg_temp.state(format($q$select public.admin_set_instructor_role(%L, true)$q$, pg_temp.id('adm2'))) = '22023',
  'D9. Un admin degradó al dueño o a otro admin, o se nombró administrador a alguien');
reset role;
select pg_temp.expect(
  (select role::text = 'owner' from public.user_roles where user_id = current_setting('d2.owner')::uuid)
  and (select role::text = 'admin' from public.user_roles where user_id = pg_temp.id('adm2'))
  and (select role::text = 'admin' from public.user_roles where user_id = pg_temp.id('adm'))
  and (select count(*) = 0 from public.role_audit
    where id > current_setting('d2.audit_from')::bigint
      and user_id in (current_setting('d2.owner')::uuid, pg_temp.id('adm2'), pg_temp.id('adm'))),
  'D9. Un rol cambió o dejó renglón en role_audit sin haberse permitido');
rollback;

\echo 'TODAS LAS PRUEBAS DEL PANEL DE CURSOS PASARON'
