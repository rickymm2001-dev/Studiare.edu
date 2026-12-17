-- Pruebas de los apuntes en la nube con un curso vigente (migración 20270118000002_outlines_course_access.sql). Usa
-- usuarios y catálogo propios (prefijo 0c) y una sola transacción que se deshace al final. Prueba
--   O1  outlines_open. Abre con una clase, un bloque, una materia, todos los cursos, las herramientas o un plan de
--       pago. No abre sin nada, con solo la inteligencia artificial, ni con un acceso vencido, futuro o quitado
--   O2  my_outlines_open contesta lo de quien llama, false sin sesión, y anon no la ejecuta
--   O3  sync_push_records. El alumno sin plan con acceso vigente a un curso sí guarda y cambia sus apuntes. Sin
--       nada, con solo ai o con el acceso vencido o quitado no, y el mazo del mismo lote sí llega
--   O4  cuando el acceso se quita, cambiar un apunte ya no entra y borrarlo sí
--   O5  permisos, la forma de las funciones y que un curso no abre Party
-- Cada bloque falla con un error si algo no cumple
\set ON_ERROR_STOP on

create or replace function pg_temp.id(k text) returns uuid language plpgsql immutable as $$
declare
  v text := '{
    "none": "0c000000-0000-0000-0000-0000000000c1", "lesson": "0c000000-0000-0000-0000-0000000000c2",
    "block": "0c000000-0000-0000-0000-0000000000c3", "subject": "0c000000-0000-0000-0000-0000000000c4",
    "all": "0c000000-0000-0000-0000-0000000000c5", "tools": "0c000000-0000-0000-0000-0000000000c6",
    "ai": "0c000000-0000-0000-0000-0000000000c7", "expired": "0c000000-0000-0000-0000-0000000000c8",
    "future": "0c000000-0000-0000-0000-0000000000c9", "revoked": "0c000000-0000-0000-0000-0000000000ca",
    "paid": "0c000000-0000-0000-0000-0000000000cb",
    "S1": "0c100000-0000-0000-0000-000000000001", "B1": "0c200000-0000-0000-0000-000000000001",
    "L1": "0c300000-0000-0000-0000-000000000001"
  }';
begin
  if v::jsonb ->> k is null then raise exception 'Llave de prueba desconocida %', k; end if;
  return (v::jsonb ->> k)::uuid;
end $$;

create or replace function pg_temp.as_user(k text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', pg_temp.id(k)::text, 'role', 'authenticated', 'aal', 'aal2')::text, true);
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

-- Un apunte como lo sube el navegador. Con borrado, la marca va también dentro de data
create or replace function pg_temp.outline(
  p_id text, p_title text, p_updated timestamptz, p_deleted timestamptz default null
) returns jsonb language sql as $$
  select jsonb_build_object(
    'kind', 'outline',
    'id', p_id,
    'updatedAt', p_updated,
    'deletedAt', p_deleted,
    'data', jsonb_build_object('id', p_id, 'ownerId', '$self', 'title', p_title, 'nodes', '[]'::jsonb,
      'updatedAt', p_updated)
      || case when p_deleted is null then '{}'::jsonb else jsonb_build_object('deletedAt', p_deleted) end
  )
$$;

-- Un mazo propio, que se sincroniza con o sin curso
create or replace function pg_temp.deck(p_id text, p_updated timestamptz) returns jsonb language sql as $$
  select jsonb_build_object(
    'kind', 'deck', 'id', p_id, 'updatedAt', p_updated, 'deletedAt', null,
    'data', jsonb_build_object('id', p_id, 'ownerId', '$self', 'name', 'Mi mazo', 'updatedAt', p_updated)
  )
$$;

-- El título que la nube tiene de un apunte de alguien, o null si no lo tiene
create or replace function pg_temp.cloud_title(k text, p_record text) returns text language sql as $$
  select data ->> 'title' from public.sync_records
  where user_id = pg_temp.id(k) and kind = 'outline' and record_id = p_record
$$;

begin;

-- ===================================================================== Preparación, como dueño de la base
-- Ninguno tiene plan de pago salvo paid, que no tiene ningún acceso a cursos
insert into auth.users (id, email, raw_user_meta_data) values
  (pg_temp.id('none'), '0c-nada@x.mx', '{"alias":"0C Nada"}'),
  (pg_temp.id('lesson'), '0c-clase@x.mx', '{"alias":"0C Clase"}'),
  (pg_temp.id('block'), '0c-bloque@x.mx', '{"alias":"0C Bloque"}'),
  (pg_temp.id('subject'), '0c-materia@x.mx', '{"alias":"0C Materia"}'),
  (pg_temp.id('all'), '0c-todos@x.mx', '{"alias":"0C Todos"}'),
  (pg_temp.id('tools'), '0c-herramientas@x.mx', '{"alias":"0C Herramientas"}'),
  (pg_temp.id('ai'), '0c-ia@x.mx', '{"alias":"0C IA"}'),
  (pg_temp.id('expired'), '0c-vencido@x.mx', '{"alias":"0C Vencido"}'),
  (pg_temp.id('future'), '0c-futuro@x.mx', '{"alias":"0C Futuro"}'),
  (pg_temp.id('revoked'), '0c-quitado@x.mx', '{"alias":"0C Quitado"}'),
  (pg_temp.id('paid'), '0c-paga@x.mx', '{"alias":"0C Paga"}');
insert into public.subjects (id, slug, title, status, position)
  values (pg_temp.id('S1'), '0c-materia', '0C Materia', 'published', 1);
insert into public.blocks (id, subject_id, slug, title, status, position)
  values (pg_temp.id('B1'), pg_temp.id('S1'), '0c-bloque', '0C Bloque', 'published', 1);
insert into public.lessons (id, block_id, title, status, position)
  values (pg_temp.id('L1'), pg_temp.id('B1'), '0C Clase', 'published', 1);
select public.grant_access(pg_temp.id('lesson'), 'lesson', pg_temp.id('L1'), now() - interval '1 day',
  now() + interval '30 days', 'migration');
select public.grant_access(pg_temp.id('block'), 'block', pg_temp.id('B1'), now() - interval '1 day',
  now() + interval '30 days', 'migration');
select public.grant_access(pg_temp.id('subject'), 'subject', pg_temp.id('S1'), now() - interval '1 day',
  now() + interval '30 days', 'migration');
select public.grant_access(pg_temp.id('all'), 'all_courses', null, now() - interval '1 day',
  now() + interval '30 days', 'migration');
select public.grant_access(pg_temp.id('tools'), 'tools', null, now() - interval '1 day',
  now() + interval '30 days', 'migration');
select public.grant_access(pg_temp.id('ai'), 'ai', null, now() - interval '1 day',
  now() + interval '30 days', 'migration');
select public.grant_access(pg_temp.id('expired'), 'subject', pg_temp.id('S1'), now() - interval '40 days',
  now() - interval '1 day', 'migration');
select public.grant_access(pg_temp.id('future'), 'subject', pg_temp.id('S1'), now() + interval '1 day',
  now() + interval '30 days', 'migration');
select public.grant_access(pg_temp.id('revoked'), 'subject', pg_temp.id('S1'), now() - interval '1 day',
  now() + interval '30 days', 'migration');
select public.revoke_access(
  (select id from public.access_grants where user_id = pg_temp.id('revoked')), 'admin');
-- Como la dejaría un aviso de pago ya aplicado
insert into public.subscriptions (user_id, plan, status, provider, current_period_end)
  values (pg_temp.id('paid'), 'monthly', 'active', 'stripe', now() + interval '20 days');

-- ===================================================================== O1. Quién guarda apuntes en la nube
do $$
declare
  r record;
begin
  for r in
    select * from (values
      ('none', false, 'sin plan ni acceso'),
      ('lesson', true, 'con una clase'),
      ('block', true, 'con un bloque'),
      ('subject', true, 'con una materia'),
      ('all', true, 'con todos los cursos'),
      ('tools', true, 'con las herramientas'),
      ('ai', false, 'con solo la inteligencia artificial'),
      ('expired', false, 'con el acceso vencido'),
      ('future', false, 'con un acceso que todavía no empieza'),
      ('revoked', false, 'con el acceso quitado'),
      ('paid', true, 'con un plan de pago')
    ) as v(k, open, who)
  loop
    if public.outlines_open(pg_temp.id(r.k)) is distinct from r.open then
      raise exception 'FALLA O1. outlines_open de alguien % no es %', r.who, r.open;
    end if;
  end loop;
end $$;
select pg_temp.expect(public.outlines_open(null) is false, 'O1. outlines_open sin cuenta debía dar false');

-- ===================================================================== O2. La pregunta de quien llama
select pg_temp.as_user('lesson');
select pg_temp.expect(public.my_outlines_open(), 'O2. Quien tiene una clase debía ver sus apuntes abiertos');
reset role;
select pg_temp.as_user('paid');
select pg_temp.expect(public.my_outlines_open(), 'O2. Quien paga un plan debía ver sus apuntes abiertos');
reset role;
select pg_temp.as_user('none');
select pg_temp.expect(public.my_outlines_open() is false, 'O2. Sin plan ni acceso debía ver sus apuntes cerrados');
select pg_temp.expect(
  pg_temp.state(format('select public.outlines_open(%L)', pg_temp.id('lesson'))) = '42501',
  'O2. Una sesión preguntó por los apuntes de otra cuenta');
reset role;
select pg_temp.as_no_session();
select pg_temp.expect(public.my_outlines_open() is false, 'O2. Sin sesión debía dar false');
reset role;
select pg_temp.as_anon();
select pg_temp.expect(pg_temp.state('select public.my_outlines_open()') = '42501',
  'O2. Anon pudo llamar a my_outlines_open');
reset role;

-- ===================================================================== O3. Subir apuntes con y sin curso
-- Con una materia vigente y sin plan, el apunte nuevo entra y su cambio también
select pg_temp.as_user('subject');
select pg_temp.expect(
  public.sync_push_records(jsonb_build_array(pg_temp.outline('0c-apunte-s', 'Glucólisis', now() - interval '1 hour'))) = 1,
  'O3. Quien tiene una materia vigente no subió su apunte');
select pg_temp.expect(
  public.sync_push_records(jsonb_build_array(
    pg_temp.outline('0c-apunte-s', 'Glucólisis y Krebs', now() - interval '30 minutes'))) = 1,
  'O3. Quien tiene una materia vigente no cambió su apunte');
reset role;
select pg_temp.expect(pg_temp.cloud_title('subject', '0c-apunte-s') = 'Glucólisis y Krebs',
  'O3. El apunte de quien tiene una materia no quedó en la nube con su cambio');

-- Con una sola clase, con un bloque, con todos los cursos y con las herramientas también
select pg_temp.as_user('lesson');
select pg_temp.expect(
  public.sync_push_records(jsonb_build_array(pg_temp.outline('0c-apunte-l', 'Membrana', now() - interval '1 hour'))) = 1,
  'O3. Quien tiene una clase vigente no subió su apunte');
reset role;
select pg_temp.as_user('block');
select pg_temp.expect(
  public.sync_push_records(jsonb_build_array(pg_temp.outline('0c-apunte-b', 'Enzimas', now() - interval '1 hour'))) = 1,
  'O3. Quien tiene un bloque vigente no subió su apunte');
reset role;
select pg_temp.as_user('all');
select pg_temp.expect(
  public.sync_push_records(jsonb_build_array(pg_temp.outline('0c-apunte-a', 'Lípidos', now() - interval '1 hour'))) = 1,
  'O3. Quien tiene todos los cursos no subió su apunte');
reset role;
select pg_temp.as_user('tools');
select pg_temp.expect(
  public.sync_push_records(jsonb_build_array(pg_temp.outline('0c-apunte-t', 'Núcleo', now() - interval '1 hour'))) = 1,
  'O3. Quien tiene las herramientas no subió su apunte');
reset role;

-- Sin plan ni acceso el apunte se ignora sin error y el mazo del mismo lote sí llega
select pg_temp.as_user('none');
select pg_temp.expect(
  public.sync_push_records(jsonb_build_array(
    pg_temp.outline('0c-apunte-n', 'Sin curso', now() - interval '1 hour'),
    pg_temp.deck('0c-mazo-n', now() - interval '1 hour'))) = 1,
  'O3. Sin plan ni acceso el lote con un apunte no guardó solo el mazo');
reset role;
select pg_temp.expect(
  pg_temp.cloud_title('none', '0c-apunte-n') is null
  and exists (select 1 from public.sync_records
    where user_id = pg_temp.id('none') and kind = 'deck' and record_id = '0c-mazo-n'),
  'O3. Sin plan ni acceso la nube debía quedar con el mazo y sin el apunte');

-- Solo ai, vencido, futuro o quitado tampoco guardan
do $$
declare
  k text;
begin
  foreach k in array array['ai', 'expired', 'future', 'revoked'] loop
    perform pg_temp.as_user(k);
    if public.sync_push_records(jsonb_build_array(
         pg_temp.outline('0c-apunte-' || k, 'No debe entrar', now() - interval '1 hour'))) <> 0 then
      raise exception 'FALLA O3. % guardó un apunte sin acceso vigente a un curso', k;
    end if;
    reset role;
  end loop;
end $$;
select pg_temp.expect(
  (select count(*) from public.sync_records
    where kind = 'outline' and user_id in (pg_temp.id('ai'), pg_temp.id('expired'), pg_temp.id('future'),
      pg_temp.id('revoked'))) = 0,
  'O3. Quedó en la nube un apunte de alguien sin acceso vigente a un curso');

-- ===================================================================== O4. Cuando el acceso se quita
select public.revoke_access(
  (select id from public.access_grants where user_id = pg_temp.id('subject')), 'admin');
select pg_temp.as_user('subject');
select pg_temp.expect(public.my_outlines_open() is false, 'O4. Con el acceso quitado los apuntes debían cerrarse');
select pg_temp.expect(
  public.sync_push_records(jsonb_build_array(
    pg_temp.outline('0c-apunte-s', 'Cambio sin curso', now() - interval '20 minutes'))) = 0,
  'O4. Con el acceso quitado se cambió un apunte');
reset role;
select pg_temp.expect(pg_temp.cloud_title('subject', '0c-apunte-s') = 'Glucólisis y Krebs',
  'O4. Con el acceso quitado el apunte de la nube debía quedar como estaba');
-- Borrar sí llega, sobre lo que ya tenía la nube
select pg_temp.as_user('subject');
select pg_temp.expect(
  public.sync_push_records(jsonb_build_array(
    pg_temp.outline('0c-apunte-s', 'Cambio sin curso', now() - interval '10 minutes', now() - interval '10 minutes'))) = 1,
  'O4. Con el acceso quitado no se pudo borrar un apunte');
reset role;
select pg_temp.expect(
  (select deleted_at is not null and data ->> 'title' = 'Glucólisis y Krebs' and data ? 'deletedAt'
   from public.sync_records
   where user_id = pg_temp.id('subject') and kind = 'outline' and record_id = '0c-apunte-s'),
  'O4. El borrado no quedó con su marca sobre lo que ya tenía la nube');

-- ===================================================================== O5. Permisos y forma
select pg_temp.expect(
  not has_function_privilege('anon', 'public.outlines_open(uuid)', 'execute')
  and not has_function_privilege('authenticated', 'public.outlines_open(uuid)', 'execute')
  and not has_function_privilege('service_role', 'public.outlines_open(uuid)', 'execute')
  and has_function_privilege('authenticated', 'public.my_outlines_open()', 'execute')
  and not has_function_privilege('anon', 'public.my_outlines_open()', 'execute')
  and not has_function_privilege('service_role', 'public.my_outlines_open()', 'execute')
  and has_function_privilege('authenticated', 'public.sync_push_records(jsonb)', 'execute')
  and not has_function_privilege('anon', 'public.sync_push_records(jsonb)', 'execute'),
  'O5. outlines_open es interna, y my_outlines_open y sync_push_records solo de una sesión');
select pg_temp.expect(
  (select bool_and(p.prosecdef and p.provolatile = 's'
      and exists (select 1 from unnest(p.proconfig) c where c like 'search_path=%'))
   from pg_proc p
   where p.oid in ('public.outlines_open(uuid)'::regprocedure, 'public.my_outlines_open()'::regprocedure)),
  'O5. Las dos funciones nuevas deben ser stable, security definer y con search_path fijo');
select pg_temp.expect(
  position('outlines_open(v_user)' in pg_get_functiondef('public.sync_push_records(jsonb)'::regprocedure)) > 0
  and position('caller_has_paid_plan' in pg_get_functiondef('public.sync_push_records(jsonb)'::regprocedure)) = 0,
  'O5. sync_push_records debía quedar con outlines_open y sin la regla anterior');
-- Un curso abre los apuntes, no Party, que sigue pidiendo un plan de pago
select pg_temp.as_user('lesson');
select pg_temp.expect(public.party_open() is false, 'O5. Un curso no debía abrir Party');
reset role;

rollback;

\echo 'TODAS LAS PRUEBAS DE LOS APUNTES CON UN CURSO VIGENTE PASARON'
