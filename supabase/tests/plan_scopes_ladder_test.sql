-- Pruebas de la escalera de planes (migración 20261230000001_plan_scopes_ladder.sql). Corre sobre la misma base que las
-- demás, con usuarios y catálogo propios (prefijo b4). Los montos y los ids de Stripe son datos de prueba de esta
-- transacción, no precios reales. Todo corre en una sola transacción y se deshace entera
--   L1  lo que da cada plan viene de plan_scopes
--   L2  Premium da herramientas e IA, no abre ninguna clase, ni asesorías ni reseñas
--   L3  Pro abre todos los cursos con sus asesorías y las herramientas. Plus solo las herramientas
--   L4  has_ai_access, con vigencia, y falso al terminar la suscripción
--   L5  un acceso ai no lleva clase, bloque ni materia, y Mis cursos lo devuelve sin pintarlo como curso
--   L6  permisos
-- La fila (pro, ai) vive en 20261230000002_pro_ai.sql, que el CI corre pero que se aplica a la base real solo con el sí de
-- Ricardo. Las pruebas de Pro comparan contra plan_scopes en vez de contra un valor fijo, así que valen con o sin ella
-- Cada bloque falla con un error si algo no cumple
\set ON_ERROR_STOP on

create or replace function pg_temp.id(k text) returns uuid language plpgsql immutable as $$
declare
  v text := '{
    "u1": "b4000000-0000-0000-0000-0000000000c1", "u2": "b4000000-0000-0000-0000-0000000000c2",
    "u3": "b4000000-0000-0000-0000-0000000000c3", "u4": "b4000000-0000-0000-0000-0000000000c4", "in1": "b4000000-0000-0000-0000-0000000000b1",
    "S1": "b4100000-0000-0000-0000-000000000001", "B1": "b4200000-0000-0000-0000-000000000001",
    "L1": "b4300000-0000-0000-0000-000000000001"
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

-- Un pago de factura como lo haría el aviso invoice.paid
create or replace function pg_temp.paid(ref text, inv text, u text, pl text, ev text default null)
returns jsonb language sql as $$
  select public.course_subscription_paid(ref, inv, 19900, 'mxn', now() - interval '1 day', now() + interval '29 days',
    null, pg_temp.id(u), pl, 'cus_b4test', ev, case when ev is null then null else jsonb_build_object('id', ev) end,
    'price_b4' || pl, null)
$$;

-- ===================================================================== Preparación, como dueño de la base
begin;
insert into auth.users (id, email, raw_user_meta_data) values
  (pg_temp.id('u1'), 'b4-alumno1@x.mx', '{"alias":"B4 Alumno 1"}'),
  (pg_temp.id('u2'), 'b4-alumno2@x.mx', '{"alias":"B4 Alumno 2"}'),
  (pg_temp.id('u3'), 'b4-alumno3@x.mx', '{"alias":"B4 Alumno 3"}'),
  (pg_temp.id('u4'), 'b4-alumno4@x.mx', '{"alias":"B4 Alumno 4"}'),
  (pg_temp.id('in1'), 'b4-instructor@x.mx', '{"alias":"B4 Instructor"}');
update public.user_roles set role = 'instructor' where user_id = pg_temp.id('in1');
insert into public.subjects (id, slug, title, instructor_id, status, position) values
  (pg_temp.id('S1'), 'b4-materia', 'B4 Materia', pg_temp.id('in1'), 'published', 1);
insert into public.blocks (id, subject_id, slug, title, status, position) values
  (pg_temp.id('B1'), pg_temp.id('S1'), 'b4-bloque', 'B4 Bloque', 'published', 1);
insert into public.lessons (id, block_id, title, status, position) values
  (pg_temp.id('L1'), pg_temp.id('B1'), 'B4 Clase', 'published', 1);
-- El historial de precios de los planes de prueba, para que el Price de la factura cuadre
insert into public.product_prices (product_id, amount_mxn, billing, stripe_price_id)
  select id, 199.00, 'month', 'price_b4' || plan from public.products where kind = 'plan';

-- ===================================================================== L1. Lo que da cada plan
select pg_temp.expect(
  (select array_agg(scope order by scope) from public.plan_scopes where plan = 'plus') = array['tools']
  and (select array_agg(scope order by scope) from public.plan_scopes where plan = 'premium') = array['ai', 'tools']
  and not exists (select 1 from public.plan_scopes where plan = 'premium' and scope = 'all_courses')
  and (select array_agg(scope order by scope) from public.plan_scopes where plan = 'pro') @> array['all_courses', 'tools'],
  'L1. Plus herramientas, Premium herramientas e IA sin cursos, y Pro cursos y herramientas');

-- ===================================================================== L2. Premium
select pg_temp.expect(
  pg_temp.paid('sub_b4prem', 'in_b4prem1', 'u1', 'premium', 'evt_b4_p1') ->> 'status' = 'granted',
  'L2. El pago de Premium debía dar acceso');
select pg_temp.expect(
  (select array_agg(scope order by scope) from public.access_grants where subscription_ref = 'sub_b4prem') = array['ai', 'tools']
  and not exists (select 1 from public.access_grants where subscription_ref = 'sub_b4prem' and scope = 'all_courses'),
  'L2. Premium debía dar solo los accesos tools y ai, nunca all_courses');
select pg_temp.expect(
  public.has_tools(pg_temp.id('u1')) and public.has_ai_access(pg_temp.id('u1')),
  'L2. Premium debía abrir herramientas e IA');
select pg_temp.expect(
  not public.has_access(pg_temp.id('u1'), pg_temp.id('L1')),
  'L2. Premium no debía abrir ninguna clase');
-- Ni asesorías ni reseñas, que cuelgan del acceso a una materia
select pg_temp.expect(
  not public.review_has_access(pg_temp.id('u1'), pg_temp.id('S1')),
  'L2. Premium no debía contar como curso para asesorías ni reseñas');
-- Un acceso ai suelto, a mano, tampoco abre una clase ni cuenta para asesorías
select public.grant_access(pg_temp.id('in1'), 'ai', null, now(), now() + interval '30 days', 'migration');
select pg_temp.expect(
  public.has_ai_access(pg_temp.id('in1')) and not public.has_tools(pg_temp.id('in1'))
  and not public.has_access(pg_temp.id('in1'), pg_temp.id('L1'))
  and not public.review_has_access(pg_temp.id('in1'), pg_temp.id('S1')),
  'L2. Un acceso ai solo debía dar IA, ni herramientas ni clases ni asesorías');

-- ===================================================================== L3. Pro y Plus
select pg_temp.expect(
  pg_temp.paid('sub_b4pro', 'in_b4pro1', 'u2', 'pro', 'evt_b4_r1') ->> 'status' = 'granted',
  'L3. El pago de Pro debía dar acceso');
select pg_temp.expect(
  public.has_tools(pg_temp.id('u2')) and public.has_access(pg_temp.id('u2'), pg_temp.id('L1'))
  and public.review_has_access(pg_temp.id('u2'), pg_temp.id('S1'))
  and exists (select 1 from public.access_grants where subscription_ref = 'sub_b4pro' and scope = 'all_courses'),
  'L3. Pro debía abrir todos los cursos con sus asesorías y las herramientas');
select pg_temp.expect(
  public.has_ai_access(pg_temp.id('u2'))
    = exists (select 1 from public.plan_scopes where plan = 'pro' and scope = 'ai'),
  'L3. Pro debía tener la IA si y solo si plan_scopes se la da');

-- Plus, con otra cuenta
-- El pago va en su propia sentencia. Las lecturas de la misma sentencia no ven lo que el pago acaba de escribir
select pg_temp.expect(
  pg_temp.paid('sub_b4plus', 'in_b4plus1', 'u3', 'plus', 'evt_b4_l1') ->> 'status' = 'granted',
  'L3. El pago de Plus debía dar acceso');
select pg_temp.expect(
  public.has_tools(pg_temp.id('u3'))
  and not public.has_ai_access(pg_temp.id('u3'))
  and not public.has_access(pg_temp.id('u3'), pg_temp.id('L1'))
  and not public.review_has_access(pg_temp.id('u3'), pg_temp.id('S1'))
  and (select array_agg(scope) from public.access_grants where subscription_ref = 'sub_b4plus') = array['tools'],
  'L3. Plus debía dar solo herramientas');

-- ===================================================================== L4. has_ai_access
select pg_temp.expect(
  not public.has_ai_access(null) and not public.has_ai_access(pg_temp.id('u3')),
  'L4. Sin cuenta o sin acceso ai no debía haber IA');
-- Terminar la suscripción de Premium quita el acceso ai junto con el resto
select pg_temp.expect(
  public.course_subscription_sync('sub_b4prem', 'ended', null, null, false, now(), null, null, null, 'evt_b4_e1', '{}'::jsonb) ->> 'status' = 'ended',
  'L4. El aviso de fin debía terminar la suscripción de Premium');
select pg_temp.expect(
  not public.has_ai_access(pg_temp.id('u1')) and not public.has_tools(pg_temp.id('u1'))
  and (select count(*) from public.access_grants where subscription_ref = 'sub_b4prem' and scope = 'ai'
        and revoke_reason = 'subscription_ended') = 1,
  'L4. Al terminar Premium debía quitarse también el acceso ai');
-- Vigencia. Uno por empezar, uno vencido y uno quitado no cuentan. Uno vigente sí
select public.grant_access(pg_temp.id('u4'), 'ai', null, now() + interval '2 days', now() + interval '9 days', 'migration');
select public.grant_access(pg_temp.id('u4'), 'ai', null, now() - interval '10 days', now() - interval '1 day', 'migration');
select pg_temp.expect(not public.has_ai_access(pg_temp.id('u4')), 'L4. Un acceso ai por empezar o vencido no debía contar');
select public.grant_access(pg_temp.id('u4'), 'ai', null, now() - interval '3 days', now() + interval '9 days', 'migration') as gid \gset
select pg_temp.expect(public.has_ai_access(pg_temp.id('u4')), 'L4. Un acceso ai vigente debía contar');
select public.revoke_access(:'gid'::uuid, 'admin', null);
select pg_temp.expect(not public.has_ai_access(pg_temp.id('u4')), 'L4. Un acceso ai quitado no debía contar');

-- ===================================================================== L5. La forma del acceso ai
select pg_temp.expect(
  pg_temp.state(format($q$select public.grant_access(%L, 'ai', %L, now(), now() + interval '5 days', 'migration')$q$,
    pg_temp.id('u1'), pg_temp.id('L1'))) = '22023'
  and pg_temp.state(format($q$insert into public.access_grants (user_id, scope, lesson_id, ends_at, source)
      values (%L, 'ai', %L, now() + interval '5 days', 'migration')$q$, pg_temp.id('u1'), pg_temp.id('L1'))) = '23514'
  and pg_temp.state(format($q$insert into public.access_grants (user_id, scope, block_id, ends_at, source)
      values (%L, 'ai', %L, now() + interval '5 days', 'migration')$q$, pg_temp.id('u1'), pg_temp.id('B1'))) = '23514'
  and pg_temp.state(format($q$insert into public.access_grants (user_id, scope, subject_id, ends_at, source)
      values (%L, 'ai', %L, now() + interval '5 days', 'migration')$q$, pg_temp.id('u1'), pg_temp.id('S1'))) = '23514'
  and pg_temp.state($q$insert into public.plan_scopes (plan, scope) values ('plus', 'lesson')$q$) = '23514'
  and pg_temp.state(format($q$insert into public.access_grants (user_id, scope, ends_at, source)
      values (%L, 'otra', now() + interval '5 days', 'migration')$q$, pg_temp.id('u1'))) = '23514',
  'L5. Un acceso ai no debía aceptar clase, bloque ni materia, ni un alcance desconocido');
-- Mis cursos devuelve el renglón ai del alumno, pero no lo cuenta como una clase. Premium vigente con la cuenta u1
select pg_temp.expect(
  pg_temp.paid('sub_b4prem2', 'in_b4prem2', 'u1', 'premium', 'evt_b4_p2') ->> 'status' = 'granted',
  'L5. Un Premium nuevo debía dar acceso');
select pg_temp.as_user('u1');
select pg_temp.expect(
  (select array_agg(scope order by scope) from public.my_access()) = array['ai', 'tools']
  and exists (select 1 from public.my_access() a where a.scope = 'ai' and a.source = 'subscription'
              and a.lesson_id is null and a.block_id is null and a.subject_id is null and a.title is null)
  and not exists (select 1 from public.my_course_lessons() l where l.lesson_id = pg_temp.id('L1')),
  'L5. Mis cursos debía mostrar ai y tools, sin ninguna clase');
reset role;

-- ===================================================================== L6. Permisos
select pg_temp.expect(
  has_function_privilege('service_role', 'public.has_ai_access(uuid)', 'execute')
  and not has_function_privilege('anon', 'public.has_ai_access(uuid)', 'execute')
  and not has_function_privilege('authenticated', 'public.has_ai_access(uuid)', 'execute'),
  'L6. has_ai_access solo debía ejecutarla la llave de servicio');
select pg_temp.expect(
  has_function_privilege('service_role', 'public.grant_access(uuid, text, uuid, timestamptz, timestamptz, text, uuid, text, uuid, text)', 'execute')
  and not has_function_privilege('authenticated', 'public.grant_access(uuid, text, uuid, timestamptz, timestamptz, text, uuid, text, uuid, text)', 'execute')
  and not has_function_privilege('anon', 'public.grant_access(uuid, text, uuid, timestamptz, timestamptz, text, uuid, text, uuid, text)', 'execute')
  and has_function_privilege('authenticated', 'public.my_access()', 'execute')
  and not has_function_privilege('anon', 'public.my_access()', 'execute')
  and not has_function_privilege('service_role', 'public.my_access()', 'execute'),
  'L6. grant_access y my_access debían conservar sus permisos');
-- Definida con permisos de dueño y con la ruta de búsqueda fija, como las demás de acceso
select pg_temp.expect(
  (select p.prosecdef and exists (select 1 from unnest(p.proconfig) c where c like 'search_path=%')
     from pg_proc p where p.oid = 'public.has_ai_access(uuid)'::regprocedure),
  'L6. has_ai_access debía ser security definer con search_path fijo');
select pg_temp.as_user('u1');
select pg_temp.expect(
  pg_temp.state(format($q$select public.has_ai_access(%L)$q$, pg_temp.id('u1'))) = '42501',
  'L6. Un alumno no debía llamar has_ai_access');
reset role;

rollback;
\echo 'TODAS LAS PRUEBAS DE LA ESCALERA DE PLANES PASARON'
