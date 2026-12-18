-- Pruebas de las herramientas del día de la apertura (migración 20270122000005_opening_tools.sql). Quién no ha creado
-- su contraseña, dar acceso a varios a la vez y el aviso general. Corre sobre la misma base que las demás, con usuarios
-- y catálogo propios (prefijo 4b) y dentro de una sola transacción que se deshace al final. Las pruebas de antes dejan
-- cuentas y renglones, así que todo se busca por los ids de aquí. Prueba
--   P1  forma y permisos de cada función, y que la ayuda no se ejecuta por la API
--   P2  el tipo nuevo de la bitácora, sin perder los anteriores
--   A1  la lista de cuentas sin contraseña. Quién sale y quién no, sus datos, el total y las páginas
--   A2  la ficha de una persona. Si ya creó su contraseña y cuándo entró, sin nada de la contraseña
--   B1  un lote. Dado, ya lo tenía y la cuenta no existe, con el renglón de siempre por cuenta, el resumen del lote,
--       sin correos, sin cuentas nuevas y sin tocar los libros
--   B2  repetir el lote no da nada dos veces
--   B3  lo que la base rechaza, y que un lote rechazado no deja nada a medias
--   B4  una clase y una unidad
--   C1  el aviso apagado o sin guardar, y lo que la base rechaza
--   C2  prender, leer como cualquiera, el renglón de la bitácora sin el texto, y apagar
--   C3  un valor mal escrito a mano sale limpio en la lectura pública
\set ON_ERROR_STOP on

create or replace function pg_temp.id(k text) returns uuid language plpgsql immutable as $$
declare
  v text := '{
    "adm": "4b000000-0000-0000-0000-0000000000a1", "in1": "4b000000-0000-0000-0000-0000000000b1",
    "u1": "4b000000-0000-0000-0000-0000000000c1", "u2": "4b000000-0000-0000-0000-0000000000c2",
    "u3": "4b000000-0000-0000-0000-0000000000c3", "u4": "4b000000-0000-0000-0000-0000000000c4",
    "u5": "4b000000-0000-0000-0000-0000000000c5", "u6": "4b000000-0000-0000-0000-0000000000c6",
    "u7": "4b000000-0000-0000-0000-0000000000c7",
    "S1": "4b100000-0000-0000-0000-000000000001", "S2": "4b100000-0000-0000-0000-000000000002",
    "B1": "4b200000-0000-0000-0000-000000000001", "B2": "4b200000-0000-0000-0000-000000000002",
    "L1": "4b300000-0000-0000-0000-000000000001", "L2": "4b300000-0000-0000-0000-000000000002",
    "X1": "4b900000-0000-0000-0000-000000000001"
  }';
begin
  if v::jsonb ->> k is null then raise exception 'Llave de prueba desconocida %', k; end if;
  return (v::jsonb ->> k)::uuid;
end $$;

create or replace function pg_temp.as_user(k text, aal text default 'aal2') returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', pg_temp.id(k)::text, 'role', 'authenticated', 'aal', aal)::text, true);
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

create or replace function pg_temp.state_as(k text, stmt text) returns text language plpgsql as $$
declare
  v text;
begin
  perform pg_temp.as_user(k);
  v := pg_temp.state(stmt);
  execute 'reset role';
  return v;
end $$;

-- Corre como el admin una llamada que devuelve un jsonb y regresa al dueño de la base. La lectura de lo que dejó va
-- siempre en otra sentencia, ya como dueño
create or replace function pg_temp.adm(stmt text) returns jsonb language plpgsql as $$
declare
  v jsonb;
begin
  perform pg_temp.as_user('adm');
  execute stmt into v;
  execute 'reset role';
  return v;
end $$;

-- El aviso general como lo lee alguien sin sesión
create or replace function pg_temp.notice_as_anon() returns jsonb language plpgsql as $$
declare
  v jsonb;
begin
  perform pg_temp.as_anon();
  v := public.site_notice();
  execute 'reset role';
  return v;
end $$;

-- Un lote como el admin. Un arreglo con un objeto por correo, en el orden en que salió
create or replace function pg_temp.batch(
  p_emails text[], p_scope text, p_target uuid, p_ends_at timestamptz, p_note text
) returns jsonb language plpgsql as $$
declare
  v jsonb;
begin
  perform pg_temp.as_user('adm');
  select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) into v
    from public.admin_give_course_access_batch(p_emails, p_scope, p_target, p_ends_at, p_note) x;
  execute 'reset role';
  return v;
end $$;

-- Lo que pasó con un correo en la respuesta de un lote. null si el correo no salió
create or replace function pg_temp.status_of(p_result jsonb, p_email text) returns text language sql as $$
  select r ->> 'status' from jsonb_array_elements(p_result) r where r ->> 'email' = p_email
$$;

-- Los accesos de una cuenta a un producto, quitados o no
create or replace function pg_temp.grants(p_user text, p_scope text, p_target text) returns bigint language sql as $$
  select count(*) from public.access_grants g
  where g.user_id = pg_temp.id(p_user) and g.scope = p_scope
    and coalesce(g.lesson_id, g.block_id, g.subject_id) = pg_temp.id(p_target)
$$;

-- Los renglones de la bitácora de una acción que dejó el admin de aquí
create or replace function pg_temp.logged(p_action text) returns bigint language sql as $$
  select count(*) from public.admin_course_actions a where a.actor_id = pg_temp.id('adm') and a.action = p_action
$$;

begin;

-- En Supabase estas columnas ya existen. El doble de las pruebas no las trae, y esta transacción se deshace
alter table auth.users add column if not exists encrypted_password text;
alter table auth.users add column if not exists last_sign_in_at timestamptz;
alter table auth.users add column if not exists recovery_sent_at timestamptz;

-- ===================================================================== P1. Forma y permisos
do $$
declare
  r record;
  n integer := 0;
begin
  for r in
    select p.oid::regprocedure::text as f, p.proacl, p.prosecdef,
      exists (select 1 from unnest(p.proconfig) c where c like 'search_path=%') as pinned
    from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
    where ns.nspname = 'public'
      and p.proname in ('admin_accounts_without_password', 'admin_person_sign_in', 'admin_give_course_access_batch',
        'site_notice', 'admin_site_notice', 'admin_set_site_notice')
  loop
    n := n + 1;
    if r.proacl is null or exists (select 1 from aclexplode(r.proacl) a where a.grantee = 0) then
      raise exception 'FALLA P1. public puede ejecutar %', r.f;
    end if;
    if not r.prosecdef or not r.pinned then
      raise exception 'FALLA P1. % no es security definer con search_path fijo', r.f;
    end if;
  end loop;
  if n <> 6 then raise exception 'FALLA P1. Se esperaban 6 funciones y hay %', n; end if;
end $$;

select pg_temp.expect(
  not has_function_privilege('anon', 'public.admin_accounts_without_password(integer, integer)', 'execute')
  and not has_function_privilege('anon', 'public.admin_person_sign_in(uuid)', 'execute')
  and not has_function_privilege('anon',
    'public.admin_give_course_access_batch(text[], text, uuid, timestamptz, text)', 'execute')
  and not has_function_privilege('anon', 'public.admin_site_notice()', 'execute')
  and not has_function_privilege('anon', 'public.admin_set_site_notice(text, boolean, text)', 'execute')
  and has_function_privilege('authenticated', 'public.admin_accounts_without_password(integer, integer)', 'execute')
  and has_function_privilege('authenticated', 'public.admin_person_sign_in(uuid)', 'execute')
  and has_function_privilege('authenticated',
    'public.admin_give_course_access_batch(text[], text, uuid, timestamptz, text)', 'execute')
  and has_function_privilege('authenticated', 'public.admin_site_notice()', 'execute')
  and has_function_privilege('authenticated', 'public.admin_set_site_notice(text, boolean, text)', 'execute'),
  'P1. Las funciones del panel son solo para quien tiene sesión');
select pg_temp.expect(
  has_function_privilege('anon', 'public.site_notice()', 'execute')
  and has_function_privilege('authenticated', 'public.site_notice()', 'execute')
  and not has_function_privilege('service_role', 'public.site_notice()', 'execute'),
  'P1. El aviso general lo lee cualquiera, con sesión o sin ella');
select pg_temp.expect(
  not has_function_privilege('anon', 'public.site_notice_value(jsonb)', 'execute')
  and not has_function_privilege('authenticated', 'public.site_notice_value(jsonb)', 'execute')
  and not has_function_privilege('service_role', 'public.site_notice_value(jsonb)', 'execute')
  and (select p.proacl is not null and not exists (select 1 from aclexplode(p.proacl) a where a.grantee = 0)
         and exists (select 1 from unnest(p.proconfig) c where c like 'search_path=%')
       from pg_proc p where p.oid = 'public.site_notice_value(jsonb)'::regprocedure),
  'P1. La ayuda del aviso no se ejecuta por la API y lleva search_path fijo');
-- La lista que ya existía sigue siendo solo del servidor
select pg_temp.expect(
  has_function_privilege('service_role', 'public.migration_accounts_without_password()', 'execute')
  and not has_function_privilege('authenticated', 'public.migration_accounts_without_password()', 'execute'),
  'P1. migration_accounts_without_password debía seguir como estaba');

insert into auth.users (id, email, raw_user_meta_data) values
  (pg_temp.id('adm'), '4b-admin@x.mx', '{"alias":"4B Admin"}'),
  (pg_temp.id('in1'), '4b-instructor@x.mx', '{"alias":"4B Instructor"}'),
  (pg_temp.id('u1'), '4b-alumno1@x.mx', '{"alias":"4B Alumno 1"}'),
  (pg_temp.id('u2'), '4b-alumno2@x.mx', '{"alias":"4B Alumno 2"}'),
  (pg_temp.id('u3'), '4b-alumno3@x.mx', '{"alias":"4B Alumno 3"}'),
  (pg_temp.id('u4'), '4b-alumno4@x.mx', '{"alias":"4B Alumno 4"}'),
  (pg_temp.id('u5'), '4b-alumno5@x.mx', '{"alias":"4B Alumno 5"}'),
  (pg_temp.id('u6'), '4b-alumno6@x.mx', '{"alias":"4B Alumno 6"}'),
  (pg_temp.id('u7'), '4b-alumno7@x.mx', '{"alias":"4B Alumno 7"}');
update public.user_roles set role = 'admin' where user_id = pg_temp.id('adm');
update public.user_roles set role = 'instructor' where user_id = pg_temp.id('in1');

do $$
declare
  calls text[] := array[
    $q$select * from public.admin_accounts_without_password()$q$,
    $q$select public.admin_person_sign_in(gen_random_uuid())$q$,
    $q$select * from public.admin_give_course_access_batch(array['4b-alumno1@x.mx'], 'subject', gen_random_uuid(),
         now() + interval '30 days', 'nota de prueba')$q$,
    $q$select public.admin_site_notice()$q$,
    $q$select public.admin_set_site_notice('Aviso de prueba', true, 'notice')$q$
  ];
  c text;
  k text;
  r text;
  before_n bigint := (select count(*) from public.admin_course_actions);
  before_g bigint := (select count(*) from public.access_grants);
begin
  foreach k in array array['u1', 'in1'] loop
    foreach c in array calls loop
      r := pg_temp.state_as(k, c);
      perform pg_temp.expect(r = '42501', format('P1. %s debía recibir 42501 en %s y recibió %s', k, c, r));
    end loop;
  end loop;
  perform pg_temp.as_no_session();
  foreach c in array calls loop
    r := pg_temp.state(c);
    perform pg_temp.expect(r = '28000', format('P1. Sin usuario debía recibir 28000 en %s y recibió %s', c, r));
  end loop;
  execute 'reset role';
  perform pg_temp.as_anon();
  foreach c in array calls loop
    r := pg_temp.state(c);
    perform pg_temp.expect(r = '42501', format('P1. anon debía recibir 42501 en %s y recibió %s', c, r));
  end loop;
  execute 'reset role';
  r := pg_temp.state_as('adm', $q$select public.site_notice_value('{}'::jsonb)$q$);
  perform pg_temp.expect(r = '42501', format('P1. La ayuda del aviso no debe ejecutarse por la API, %s', r));
  perform pg_temp.expect((select count(*) from public.admin_course_actions) = before_n,
    'P1. Una llamada rechazada dejó renglones en la bitácora');
  perform pg_temp.expect((select count(*) from public.access_grants) = before_g,
    'P1. Una llamada rechazada dejó accesos');
  perform pg_temp.expect((select count(*) from public.platform_settings where key = 'site_notice') = 0,
    'P1. Una llamada rechazada guardó el aviso');
end $$;

-- ===================================================================== P2. Bitácora
select pg_temp.expect(
  (select pg_get_constraintdef(oid) like '%''access_batch_given''%'
     and pg_get_constraintdef(oid) like '%''access_granted''%'
     and pg_get_constraintdef(oid) like '%''setting_updated''%'
     and pg_get_constraintdef(oid) like '%''feature_flag_set''%'
     and pg_get_constraintdef(oid) like '%''email_requeued''%'
     and pg_get_constraintdef(oid) like '%''payment_rechecked''%'
     and pg_get_constraintdef(oid) like '%''user_deleted''%'
     and pg_get_constraintdef(oid) like '%''alert_attended''%'
   from pg_constraint where conrelid = 'public.admin_course_actions'::regclass
     and conname = 'admin_course_actions_action_check'),
  'P2. El CHECK de la bitácora perdió tipos o no sumó el nuevo');
select pg_temp.expect(
  public.admin_action_group('access_batch_given') = 'other' and public.admin_action_group('access_granted') = 'access',
  'P2. El resumen del lote cae en Otras y el renglón por cuenta sigue en Accesos');

-- ===================================================================== Preparación, como dueño de la base
insert into public.subjects (id, slug, title, instructor_id, status, position) values
  (pg_temp.id('S1'), '4b-materia-1', '4B Materia Uno', pg_temp.id('in1'), 'published', 1),
  (pg_temp.id('S2'), '4b-materia-2', '4B Materia Dos', pg_temp.id('in1'), 'draft', 2);
insert into public.blocks (id, subject_id, slug, title, status, position) values
  (pg_temp.id('B1'), pg_temp.id('S1'), '4b-bloque-1', '4B Bloque Uno', 'published', 1),
  (pg_temp.id('B2'), pg_temp.id('S1'), '4b-bloque-2', '4B Bloque Dos', 'published', 2);
insert into public.lessons (id, block_id, title, status, position) values
  (pg_temp.id('L1'), pg_temp.id('B1'), '4B Clase Uno', 'published', 1),
  (pg_temp.id('L2'), pg_temp.id('B1'), '4B Clase Dos', 'published', 2);

-- Lo que no debe moverse en toda la prueba. Los libros, los pagos, las compras, la cola de correos y las cuentas
create temp table base (k text primary key, n bigint);
grant select on base to authenticated;
insert into base values
  ('ledger', (select count(*) from public.commission_ledger)),
  ('credits', (select count(*) from public.credit_ledger)),
  ('payments', (select count(*) from public.payments)),
  ('orders', (select count(*) from public.orders)),
  ('outbox', (select count(*) from public.email_outbox)),
  ('users', (select count(*) from auth.users));

-- Las cuentas migradas. u1 y u2 sin contraseña, las más antiguas de la base para que salgan primero. u3 con contraseña,
-- u4 sin acceso de la migración, u5 con el acceso quitado y u6 con el acceso vencido
insert into public.access_grants (user_id, scope, lesson_id, ends_at, source, note) values
  (pg_temp.id('u1'), 'lesson', pg_temp.id('L1'), now() + interval '1 year', 'migration', 'prueba 4b'),
  (pg_temp.id('u2'), 'lesson', pg_temp.id('L1'), now() + interval '1 year', 'migration', 'prueba 4b'),
  (pg_temp.id('u3'), 'lesson', pg_temp.id('L1'), now() + interval '1 year', 'migration', 'prueba 4b');
insert into public.access_grants (user_id, scope, lesson_id, ends_at, source, note, revoked_at, revoke_reason) values
  (pg_temp.id('u5'), 'lesson', pg_temp.id('L1'), now() + interval '1 year', 'migration', 'prueba 4b', now(), 'admin');
insert into public.access_grants (user_id, scope, lesson_id, starts_at, ends_at, source, note) values
  (pg_temp.id('u6'), 'lesson', pg_temp.id('L1'), now() - interval '2 years', now() - interval '1 day', 'migration',
   'prueba 4b');
update auth.users set encrypted_password = '', created_at = '2001-01-01 00:00:00+00',
  recovery_sent_at = '2027-01-05 12:00:00+00' where id = pg_temp.id('u1');
update auth.users set created_at = '2001-01-02 00:00:00+00', last_sign_in_at = '2027-01-06 09:30:00+00'
  where id = pg_temp.id('u2');
update auth.users set encrypted_password = '$2a$10$hashdeprueba4b', last_sign_in_at = '2027-01-07 08:00:00+00'
  where id = pg_temp.id('u3');
update auth.users set encrypted_password = '' where id in (pg_temp.id('u4'), pg_temp.id('u5'), pg_temp.id('u6'));

-- ===================================================================== A1. La lista de cuentas sin contraseña
do $$
declare
  v jsonb;
  expected bigint := (select count(*) from public.migration_accounts_without_password());
  before_n bigint := (select count(*) from public.admin_course_actions);
begin
  v := pg_temp.adm($q$select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb)
    from public.admin_accounts_without_password(2, 0) x$q$);
  perform pg_temp.expect(jsonb_array_length(v) = 2, 'A1. La primera página debía traer dos cuentas, ' || v::text);
  perform pg_temp.expect(
    (v -> 0 ->> 'user_id')::uuid = pg_temp.id('u1') and (v -> 1 ->> 'user_id')::uuid = pg_temp.id('u2'),
    'A1. Debían salir primero las dos cuentas más antiguas, en orden');
  perform pg_temp.expect(
    v -> 0 ->> 'email' = '4b-alumno1@x.mx' and v -> 0 ->> 'alias' = '4B Alumno 1'
    and (v -> 0 ->> 'created_at')::timestamptz = '2001-01-01 00:00:00+00'::timestamptz
    and (v -> 0 ->> 'link_sent_at')::timestamptz = '2027-01-05 12:00:00+00'::timestamptz
    and v -> 0 -> 'last_sign_in_at' = 'null'::jsonb,
    'A1. El renglón de u1 no trae lo esperado, ' || (v -> 0)::text);
  perform pg_temp.expect(
    v -> 1 ->> 'email' = '4b-alumno2@x.mx' and v -> 1 -> 'link_sent_at' = 'null'::jsonb
    and (v -> 1 ->> 'last_sign_in_at')::timestamptz = '2027-01-06 09:30:00+00'::timestamptz,
    'A1. El renglón de u2 no trae lo esperado, ' || (v -> 1)::text);
  perform pg_temp.expect(
    (v -> 0 ->> 'total')::bigint = expected and (v -> 1 ->> 'total')::bigint = expected and expected >= 2,
    format('A1. El total debía ser el de la lista del servidor, %s, y salió %s', expected, v -> 0 ->> 'total'));
  perform pg_temp.expect(
    (select count(*) from jsonb_object_keys(v -> 0)) = 7 and v::text not like '%hashdeprueba%',
    'A1. Cada renglón trae siete campos y nada de la contraseña');

  -- La segunda página de a una
  v := pg_temp.adm($q$select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb)
    from public.admin_accounts_without_password(1, 1) x$q$);
  perform pg_temp.expect(jsonb_array_length(v) = 1 and (v -> 0 ->> 'user_id')::uuid = pg_temp.id('u2'),
    'A1. La segunda página de a una debía traer a u2');
  -- Un límite de cero o menos trae una, y una página más allá del final viene vacía
  v := pg_temp.adm($q$select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb)
    from public.admin_accounts_without_password(0, -5) x$q$);
  perform pg_temp.expect(jsonb_array_length(v) = 1 and (v -> 0 ->> 'user_id')::uuid = pg_temp.id('u1'),
    'A1. Un límite de cero debía traer una cuenta desde el principio');
  v := pg_temp.adm($q$select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb)
    from public.admin_accounts_without_password(50, 100000) x$q$);
  perform pg_temp.expect(jsonb_array_length(v) = 0, 'A1. Una página más allá del final debía venir vacía');

  -- Con contraseña, sin acceso de la migración, con el acceso quitado o vencido no salen
  v := pg_temp.adm($q$select coalesce(jsonb_agg(x.user_id), '[]'::jsonb)
    from public.admin_accounts_without_password(200, 0) x$q$);
  perform pg_temp.expect(
    v ? pg_temp.id('u1')::text and v ? pg_temp.id('u2')::text
    and not v ? pg_temp.id('u3')::text and not v ? pg_temp.id('u4')::text
    and not v ? pg_temp.id('u5')::text and not v ? pg_temp.id('u6')::text,
    'A1. Solo debían salir las cuentas migradas sin contraseña y con acceso vigente');
  perform pg_temp.expect((select count(*) from public.admin_course_actions) = before_n,
    'A1. Leer la lista no deja renglones en la bitácora');
end $$;

-- ===================================================================== A2. La ficha de una persona
do $$
declare
  v jsonb;
  r text;
begin
  v := pg_temp.adm(format('select public.admin_person_sign_in(%L)', pg_temp.id('u3')));
  perform pg_temp.expect(
    v -> 'has_password' = 'true'::jsonb
    and (v ->> 'last_sign_in_at')::timestamptz = '2027-01-07 08:00:00+00'::timestamptz
    and (select count(*) from jsonb_object_keys(v)) = 2 and v::text not like '%hashdeprueba%',
    'A2. u3 ya creó su contraseña y entró, ' || v::text);
  v := pg_temp.adm(format('select public.admin_person_sign_in(%L)', pg_temp.id('u1')));
  perform pg_temp.expect(v -> 'has_password' = 'false'::jsonb and v -> 'last_sign_in_at' = 'null'::jsonb,
    'A2. u1 no ha creado su contraseña ni ha entrado, ' || v::text);
  -- u2 tiene la contraseña en null, como una cuenta que solo entra con Google
  v := pg_temp.adm(format('select public.admin_person_sign_in(%L)', pg_temp.id('u2')));
  perform pg_temp.expect(v -> 'has_password' = 'false'::jsonb and v ->> 'last_sign_in_at' is not null,
    'A2. u2 no tiene contraseña y ya entró, ' || v::text);
  r := pg_temp.state_as('adm', format('select public.admin_person_sign_in(%L)', pg_temp.id('X1')));
  perform pg_temp.expect(r = '22023', 'A2. Una cuenta que no existe debía contestar 22023, ' || r);
  r := pg_temp.state_as('adm', 'select public.admin_person_sign_in(null)');
  perform pg_temp.expect(r = '22023', 'A2. Sin cuenta debía contestar 22023, ' || r);
end $$;

-- ===================================================================== B1. Un lote
-- u2 ya tiene el curso hasta después de la fecha pedida. u3 lo tiene, pero se le acaba antes. u4 lo tuvo y se le quitó
insert into public.access_grants (user_id, scope, subject_id, ends_at, source, note) values
  (pg_temp.id('u2'), 'subject', pg_temp.id('S1'), now() + interval '1 year', 'migration', 'prueba 4b'),
  (pg_temp.id('u3'), 'subject', pg_temp.id('S1'), now() + interval '10 days', 'migration', 'prueba 4b');
insert into public.access_grants (user_id, scope, subject_id, ends_at, source, note, revoked_at, revoke_reason) values
  (pg_temp.id('u4'), 'subject', pg_temp.id('S1'), now() + interval '1 year', 'migration', 'prueba 4b', now(), 'admin');

do $$
declare
  v jsonb;
  ends timestamptz := date_trunc('day', now()) + interval '90 days';
  g record;
begin
  v := pg_temp.batch(
    array['  4B-Alumno1@X.MX ', '4b-alumno2@x.mx', '4b-alumno1@x.mx', '', null, '4b-alumno3@x.mx', '4b-alumno4@x.mx',
      'nadie-4b@x.mx'],
    'subject', pg_temp.id('S1'), ends, '  Apertura 4b  ');
  perform pg_temp.expect(jsonb_array_length(v) = 5,
    'B1. Debía salir un renglón por correo distinto, sin los vacíos, ' || v::text);
  perform pg_temp.expect(
    pg_temp.status_of(v, '4b-alumno1@x.mx') = 'given' and pg_temp.status_of(v, '4b-alumno2@x.mx') = 'already'
    and pg_temp.status_of(v, '4b-alumno3@x.mx') = 'given' and pg_temp.status_of(v, '4b-alumno4@x.mx') = 'given'
    and pg_temp.status_of(v, 'nadie-4b@x.mx') = 'missing',
    'B1. Lo que pasó con cada correo no es lo esperado, ' || v::text);
  perform pg_temp.expect(
    v -> 0 ->> 'email' = '4b-alumno1@x.mx' and v -> 1 ->> 'email' = '4b-alumno2@x.mx'
    and v -> 4 ->> 'email' = 'nadie-4b@x.mx' and (v -> 0 ->> 'user_id')::uuid = pg_temp.id('u1')
    and v -> 4 -> 'user_id' = 'null'::jsonb,
    'B1. La respuesta va en el orden en que llegaron los correos, con la cuenta de cada uno, ' || v::text);

  -- El acceso de u1 es el mismo renglón que deja el acceso manual de uno
  select * into g from public.access_grants x
    where x.user_id = pg_temp.id('u1') and x.scope = 'subject' and x.subject_id = pg_temp.id('S1');
  perform pg_temp.expect(
    pg_temp.grants('u1', 'subject', 'S1') = 1 and g.source = 'manual' and g.granted_by = pg_temp.id('adm')
    and g.note = 'Apertura 4b' and g.ends_at = ends and g.revoked_at is null and g.order_id is null
    and g.lesson_id is null and g.block_id is null and g.starts_at <= now(),
    'B1. El acceso de u1 debía quedar como un acceso dado a mano, con quién, la nota y la fecha');
  perform pg_temp.expect(
    pg_temp.grants('u2', 'subject', 'S1') = 1 and pg_temp.grants('u3', 'subject', 'S1') = 2
    and pg_temp.grants('u4', 'subject', 'S1') = 2,
    'B1. u2 debía quedar igual, y u3 y u4 con su acceso nuevo además del anterior');
  -- El acceso anterior de u3 no se tocó. Los accesos solo se agregan
  perform pg_temp.expect(
    (select count(*) from public.access_grants x where x.user_id = pg_temp.id('u3') and x.scope = 'subject'
       and x.source = 'migration' and x.revoked_at is null) = 1,
    'B1. El acceso que u3 ya tenía no debía cambiar');

  -- El renglón de siempre por cuenta
  perform pg_temp.expect(
    (select count(*) from public.admin_course_actions a where a.actor_id = pg_temp.id('adm')
       and a.action = 'access_granted'
       and a.target_user in (pg_temp.id('u1'), pg_temp.id('u3'), pg_temp.id('u4'))) = 3
    and (select count(*) from public.admin_course_actions a where a.action = 'access_granted'
       and a.target_user = pg_temp.id('u2')) = 0,
    'B1. Debía quedar un renglón access_granted por cada cuenta que recibió el acceso, y ninguno por u2');
  perform pg_temp.expect(
    (select a.target_id = g.id::text and a.detail ->> 'scope' = 'subject'
       and (a.detail ->> 'target')::uuid = pg_temp.id('S1') and (a.detail ->> 'ends_at')::timestamptz = ends
     from public.admin_course_actions a where a.action = 'access_granted' and a.target_user = pg_temp.id('u1')),
    'B1. El renglón de u1 debía apuntar a su acceso, con el producto y la fecha');

  -- El resumen del lote, sin correos
  perform pg_temp.expect(pg_temp.logged('access_batch_given') = 1, 'B1. Debía quedar un solo renglón de resumen');
  perform pg_temp.expect(
    (select a.target_user is null and a.target_id = pg_temp.id('S1')::text and a.detail ->> 'scope' = 'subject'
       and (a.detail ->> 'requested')::integer = 5 and (a.detail ->> 'given')::integer = 3
       and (a.detail ->> 'already')::integer = 1 and (a.detail ->> 'missing')::integer = 1
       and a.detail ->> 'note' = 'Apertura 4b' and (a.detail ->> 'ends_at')::timestamptz = ends
       and a.detail::text not like '%@%'
     from public.admin_course_actions a where a.actor_id = pg_temp.id('adm') and a.action = 'access_batch_given'),
    'B1. El resumen debía llevar el producto, la fecha, la nota y cuántas cuentas en cada caso, sin correos');
  perform pg_temp.expect(
    (select count(*) from public.admin_course_actions a where a.actor_id = pg_temp.id('adm')
       and a.action in ('access_granted', 'access_batch_given') and a.detail::text like '%@%') = 0,
    'B1. Ningún renglón de la bitácora lleva correos');

  -- Sin correos, sin cuentas nuevas y sin tocar los libros
  perform pg_temp.expect(
    (select count(*) from public.email_outbox) = (select n from base where k = 'outbox'),
    'B1. El lote no debía encolar ningún correo');
  perform pg_temp.expect(
    (select count(*) from auth.users) = (select n from base where k = 'users'),
    'B1. El lote no debía crear cuentas');
  perform pg_temp.expect(
    (select count(*) from public.commission_ledger) = (select n from base where k = 'ledger')
    and (select count(*) from public.credit_ledger) = (select n from base where k = 'credits')
    and (select count(*) from public.payments) = (select n from base where k = 'payments')
    and (select count(*) from public.orders) = (select n from base where k = 'orders'),
    'B1. El lote no debía tocar los libros, los pagos ni las compras');
end $$;

-- En la bitácora global el renglón por cuenta sale en Accesos y el resumen en Otras, sin la nota y sin correos
do $$
declare
  n_access bigint;
  n_other bigint;
  n_bad bigint;
begin
  perform pg_temp.as_user('adm');
  select count(*) into n_access from public.admin_action_log('access', null, null, 100, 0) x
    where x.action = 'access_granted' and x.target_alias in ('4B Alumno 1', '4B Alumno 3', '4B Alumno 4');
  select count(*), count(*) filter (where x.detail ? 'note' or to_jsonb(x)::text like '%@%') into n_other, n_bad
    from public.admin_action_log('other', null, null, 100, 0) x
    where x.action = 'access_batch_given' and x.target_id = pg_temp.id('S1')::text;
  execute 'reset role';
  perform pg_temp.expect(n_access = 3 and n_other = 1 and n_bad = 0,
    format('B1. La bitácora global debía traer tres accesos y un resumen sin nota ni correos, %s, %s y %s',
      n_access, n_other, n_bad));
end $$;

-- ===================================================================== B2. Repetir el lote
do $$
declare
  v jsonb;
  ends timestamptz := date_trunc('day', now()) + interval '90 days';
  before_g bigint := (select count(*) from public.access_grants);
  before_n bigint := (select count(*) from public.admin_course_actions);
begin
  v := pg_temp.batch(
    array['4b-alumno1@x.mx', '4b-alumno2@x.mx', '4b-alumno3@x.mx', '4b-alumno4@x.mx', 'nadie-4b@x.mx'],
    'subject', pg_temp.id('S1'), ends, 'Apertura 4b');
  perform pg_temp.expect(
    pg_temp.status_of(v, '4b-alumno1@x.mx') = 'already' and pg_temp.status_of(v, '4b-alumno2@x.mx') = 'already'
    and pg_temp.status_of(v, '4b-alumno3@x.mx') = 'already' and pg_temp.status_of(v, '4b-alumno4@x.mx') = 'already'
    and pg_temp.status_of(v, 'nadie-4b@x.mx') = 'missing',
    'B2. Al repetir, todos los que existen ya lo tenían, ' || v::text);
  perform pg_temp.expect(
    (select count(*) from public.access_grants) = before_g
    and (select count(*) from public.admin_course_actions) = before_n,
    'B2. Repetir el lote no debía dejar accesos ni renglones nuevos');
end $$;

-- ===================================================================== B3. Lo que la base rechaza
do $$
declare
  r text;
  c text;
  many text;
  before_g bigint := (select count(*) from public.access_grants);
  before_n bigint := (select count(*) from public.admin_course_actions);
  bad text[] := array[
    -- sin nota, con una nota de dos letras y con una de más de 500
    $q$select * from public.admin_give_course_access_batch(array['4b-alumno5@x.mx'], 'subject', pg_temp.id('S1'),
         now() + interval '30 days', null)$q$,
    $q$select * from public.admin_give_course_access_batch(array['4b-alumno5@x.mx'], 'subject', pg_temp.id('S1'),
         now() + interval '30 days', ' ab ')$q$,
    $q$select * from public.admin_give_course_access_batch(array['4b-alumno5@x.mx'], 'subject', pg_temp.id('S1'),
         now() + interval '30 days', repeat('n', 501))$q$,
    -- un alcance que el lote no da
    $q$select * from public.admin_give_course_access_batch(array['4b-alumno5@x.mx'], 'all_courses', null,
         now() + interval '30 days', 'nota de prueba')$q$,
    $q$select * from public.admin_give_course_access_batch(array['4b-alumno5@x.mx'], 'tools', pg_temp.id('S1'),
         now() + interval '30 days', 'nota de prueba')$q$,
    $q$select * from public.admin_give_course_access_batch(array['4b-alumno5@x.mx'], null, pg_temp.id('S1'),
         now() + interval '30 days', 'nota de prueba')$q$,
    -- sin producto
    $q$select * from public.admin_give_course_access_batch(array['4b-alumno5@x.mx'], 'subject', null,
         now() + interval '30 days', 'nota de prueba')$q$,
    -- sin fecha, con una fecha pasada y con más de cinco años
    $q$select * from public.admin_give_course_access_batch(array['4b-alumno5@x.mx'], 'subject', pg_temp.id('S1'),
         null, 'nota de prueba')$q$,
    $q$select * from public.admin_give_course_access_batch(array['4b-alumno5@x.mx'], 'subject', pg_temp.id('S1'),
         now() - interval '1 day', 'nota de prueba')$q$,
    $q$select * from public.admin_give_course_access_batch(array['4b-alumno5@x.mx'], 'subject', pg_temp.id('S1'),
         now() + interval '6 years', 'nota de prueba')$q$,
    -- sin correos
    $q$select * from public.admin_give_course_access_batch(null, 'subject', pg_temp.id('S1'),
         now() + interval '30 days', 'nota de prueba')$q$,
    $q$select * from public.admin_give_course_access_batch(array['', '   ', null]::text[], 'subject',
         pg_temp.id('S1'), now() + interval '30 days', 'nota de prueba')$q$,
    -- un producto que no existe, uno sin publicar y uno de otro tipo
    $q$select * from public.admin_give_course_access_batch(array['4b-alumno5@x.mx'], 'subject', pg_temp.id('X1'),
         now() + interval '30 days', 'nota de prueba')$q$,
    $q$select * from public.admin_give_course_access_batch(array['4b-alumno5@x.mx'], 'subject', pg_temp.id('S2'),
         now() + interval '30 days', 'nota de prueba')$q$,
    $q$select * from public.admin_give_course_access_batch(array['4b-alumno5@x.mx'], 'lesson', pg_temp.id('S1'),
         now() + interval '30 days', 'nota de prueba')$q$
  ];
begin
  foreach c in array bad loop
    r := pg_temp.state_as('adm', c);
    perform pg_temp.expect(r = '22023', format('B3. Debía contestar 22023 en %s y contestó %s', c, r));
  end loop;
  -- Más de 200 correos distintos no pasan. 200 sí, aunque ninguno exista
  select string_agg(quote_literal('lote-4b-' || i || '@x.mx'), ', ') into many from generate_series(1, 201) i;
  r := pg_temp.state_as('adm', format(
    $q$select * from public.admin_give_course_access_batch(array[%s], 'subject', pg_temp.id('S1'),
         now() + interval '30 days', 'nota de prueba')$q$, many));
  perform pg_temp.expect(r = '22023', 'B3. Un lote de 201 correos debía contestar 22023, ' || r);
  select string_agg(quote_literal('lote-4b-' || i || '@x.mx'), ', ') into many from generate_series(1, 200) i;
  r := pg_temp.state_as('adm', format(
    $q$select * from public.admin_give_course_access_batch(array[%s], 'subject', pg_temp.id('S1'),
         now() + interval '30 days', 'nota de prueba')$q$, many));
  perform pg_temp.expect(r = 'ok', 'B3. Un lote de 200 correos debía pasar, ' || r);
  -- Todo o nada. La primera cuenta sí podía recibirlo, pero el producto no está publicado
  r := pg_temp.state_as('adm',
    $q$select * from public.admin_give_course_access_batch(array['4b-alumno5@x.mx', '4b-alumno6@x.mx'], 'subject',
         pg_temp.id('S2'), now() + interval '30 days', 'nota de prueba')$q$);
  perform pg_temp.expect(r = '22023', 'B3. Un producto sin publicar debía contestar 22023, ' || r);
  perform pg_temp.expect(
    (select count(*) from public.access_grants) = before_g
    and (select count(*) from public.admin_course_actions) = before_n,
    'B3. Un lote rechazado, o uno sin cuentas que existan, no debía dejar accesos ni renglones');
end $$;

-- ===================================================================== B4. Una clase y una unidad
do $$
declare
  v jsonb;
  ends timestamptz := date_trunc('day', now()) + interval '30 days';
begin
  v := pg_temp.batch(array['4b-alumno5@x.mx', '4b-alumno7@x.mx'], 'lesson', pg_temp.id('L2'), ends, 'Clase de regalo');
  perform pg_temp.expect(
    pg_temp.status_of(v, '4b-alumno5@x.mx') = 'given' and pg_temp.status_of(v, '4b-alumno7@x.mx') = 'given'
    and pg_temp.grants('u5', 'lesson', 'L2') = 1 and pg_temp.grants('u7', 'lesson', 'L2') = 1,
    'B4. Las dos cuentas debían recibir la clase, ' || v::text);
  v := pg_temp.batch(array['4b-alumno7@x.mx'], 'block', pg_temp.id('B2'), ends, 'Unidad de regalo');
  perform pg_temp.expect(
    pg_temp.status_of(v, '4b-alumno7@x.mx') = 'given' and pg_temp.grants('u7', 'block', 'B2') = 1
    and (select x.block_id = pg_temp.id('B2') and x.lesson_id is null and x.subject_id is null and x.source = 'manual'
         from public.access_grants x where x.user_id = pg_temp.id('u7') and x.scope = 'block'),
    'B4. La cuenta debía recibir la unidad, ' || v::text);
  -- El acceso quitado de la migración de u5 a otra clase no cuenta como que ya la tenía, y el de la migración de L1
  -- de u1 no le da L2
  perform pg_temp.expect(pg_temp.grants('u1', 'lesson', 'L2') = 0, 'B4. u1 no estaba en el lote y no recibe la clase');
  perform pg_temp.expect(pg_temp.logged('access_batch_given') = 3, 'B4. Cada lote con accesos dados deja su resumen');
  perform pg_temp.expect(
    (select count(*) from public.email_outbox) = (select n from base where k = 'outbox')
    and (select count(*) from auth.users) = (select n from base where k = 'users')
    and (select count(*) from public.commission_ledger) = (select n from base where k = 'ledger')
    and (select count(*) from public.credit_ledger) = (select n from base where k = 'credits')
    and (select count(*) from public.payments) = (select n from base where k = 'payments')
    and (select count(*) from public.orders) = (select n from base where k = 'orders'),
    'B4. Ningún lote debía encolar correos, crear cuentas ni tocar los libros, los pagos o las compras');
end $$;

-- ===================================================================== C1. Apagado o sin guardar
do $$
declare
  v jsonb;
  r text;
  c text;
  before_n bigint := (select count(*) from public.admin_course_actions);
  bad text[] := array[
    $q$select public.admin_set_site_notice('Aviso de prueba', null, 'notice')$q$,
    $q$select public.admin_set_site_notice('Aviso de prueba', true, 'rojo')$q$,
    $q$select public.admin_set_site_notice('Aviso de prueba', true, null)$q$,
    $q$select public.admin_set_site_notice(repeat('a', 281), false, 'notice')$q$,
    $q$select public.admin_set_site_notice('   ', true, 'notice')$q$,
    $q$select public.admin_set_site_notice(null, true, 'urgent')$q$
  ];
begin
  v := pg_temp.notice_as_anon();
  perform pg_temp.expect(
    v = '{"enabled": false, "text": "", "tone": "notice"}'::jsonb,
    'C1. Sin guardar, el aviso sale apagado y vacío, ' || v::text);
  v := pg_temp.adm('select public.admin_site_notice()');
  perform pg_temp.expect(
    v -> 'enabled' = 'false'::jsonb and v ->> 'text' = '' and v ->> 'tone' = 'notice'
    and v -> 'updated_at' = 'null'::jsonb and (select count(*) from jsonb_object_keys(v)) = 4,
    'C1. Sin guardar, el panel lo ve apagado, vacío y sin fecha, ' || v::text);
  foreach c in array bad loop
    r := pg_temp.state_as('adm', c);
    perform pg_temp.expect(r = '22023', format('C1. Debía contestar 22023 en %s y contestó %s', c, r));
  end loop;
  perform pg_temp.expect(
    (select count(*) from public.platform_settings where key = 'site_notice') = 0
    and (select count(*) from public.admin_course_actions) = before_n,
    'C1. Un aviso rechazado no debía guardarse ni dejar renglón');
end $$;

-- ===================================================================== C2. Prender, leer y apagar
do $$
declare
  v jsonb;
  s jsonb;
begin
  v := pg_temp.adm($q$select public.admin_set_site_notice(E'  Mantenimiento hoy\n   a las 22 h  ', true, 'urgent')$q$);
  perform pg_temp.expect(
    v = '{"enabled": true, "text": "Mantenimiento hoy a las 22 h", "tone": "urgent"}'::jsonb,
    'C2. Al guardar, el texto queda en un renglón y sin espacios de sobra, ' || v::text);
  -- Lo lee cualquiera. Sin sesión y una alumna
  v := pg_temp.notice_as_anon();
  perform pg_temp.expect(
    v = '{"enabled": true, "text": "Mantenimiento hoy a las 22 h", "tone": "urgent"}'::jsonb,
    'C2. Sin sesión debía leerse el aviso prendido, solo con sus tres campos, ' || v::text);
  perform pg_temp.as_user('u1');
  s := public.site_notice();
  execute 'reset role';
  perform pg_temp.expect(s = v, 'C2. Una alumna debía leer lo mismo, ' || s::text);

  -- Un solo renglón en la bitácora, con el sí o no y sin el texto
  perform pg_temp.expect(
    (select count(*) from public.admin_course_actions a where a.actor_id = pg_temp.id('adm')
       and a.action = 'setting_updated' and a.target_id = 'site_notice') = 1,
    'C2. Prender el aviso debía dejar un solo renglón en la bitácora');
  perform pg_temp.expect(
    (select a.detail -> 'changes' -> 'enabled' -> 'to' = 'true'::jsonb
       and a.detail -> 'fields' ? 'text' and a.detail -> 'fields' ? 'tone'
       and a.detail::text not like '%Mantenimiento%' and a.target_user is null
     from public.admin_course_actions a where a.actor_id = pg_temp.id('adm')
       and a.action = 'setting_updated' and a.target_id = 'site_notice'),
    'C2. El renglón debía decir que se prendió y qué campos cambiaron, sin el texto del aviso');

  -- Guardar lo mismo no deja otro renglón
  v := pg_temp.adm($q$select public.admin_set_site_notice('Mantenimiento hoy a las 22 h', true, 'urgent')$q$);
  perform pg_temp.expect(
    (select count(*) from public.admin_course_actions a where a.actor_id = pg_temp.id('adm')
       and a.action = 'setting_updated' and a.target_id = 'site_notice') = 1,
    'C2. Guardar lo mismo no debía dejar otro renglón');

  -- Apagar conserva el texto para el panel y lo esconde a los demás
  v := pg_temp.adm($q$select public.admin_set_site_notice('Mantenimiento hoy a las 22 h', false, 'urgent')$q$);
  perform pg_temp.expect(v -> 'enabled' = 'false'::jsonb, 'C2. Al apagar debía quedar apagado, ' || v::text);
  v := pg_temp.notice_as_anon();
  perform pg_temp.expect(
    v = '{"enabled": false, "text": "", "tone": "notice"}'::jsonb,
    'C2. Apagado, sin sesión no debía leerse el texto, ' || v::text);
  v := pg_temp.adm('select public.admin_site_notice()');
  perform pg_temp.expect(
    v -> 'enabled' = 'false'::jsonb and v ->> 'text' = 'Mantenimiento hoy a las 22 h' and v ->> 'tone' = 'urgent'
    and v ->> 'updated_at' is not null,
    'C2. El panel debía seguir viendo el texto guardado, apagado y con su fecha, ' || v::text);
  perform pg_temp.expect(
    (select count(*) from public.admin_course_actions a where a.actor_id = pg_temp.id('adm')
       and a.action = 'setting_updated' and a.target_id = 'site_notice') = 2
    and (select count(*) from public.admin_course_actions a where a.actor_id = pg_temp.id('adm')
       and a.action = 'setting_updated' and a.target_id = 'site_notice'
       and a.detail -> 'changes' -> 'enabled' -> 'to' = 'false'::jsonb) = 1,
    'C2. Apagar debía dejar su propio renglón');

  -- 280 letras sí caben
  v := pg_temp.adm($q$select public.admin_set_site_notice(repeat('a', 280), true, 'notice')$q$);
  perform pg_temp.expect(char_length(v ->> 'text') = 280 and v ->> 'tone' = 'notice',
    'C2. Un aviso de 280 letras debía guardarse');
  -- Una alumna no lo cambia por la escritura directa. Que la base conteste con un error o con cero renglones da igual
  perform pg_temp.state_as('u1', $q$update public.platform_settings
    set value = '{"text": "otro", "enabled": true, "tone": "urgent"}'::jsonb where key = 'site_notice'$q$);
  perform pg_temp.expect(
    (select char_length(value ->> 'text') = 280 from public.platform_settings where key = 'site_notice'),
    'C2. Una alumna no debía poder cambiar el aviso');
end $$;

-- ===================================================================== C3. Un valor mal escrito a mano
do $$
declare
  v jsonb;
begin
  -- Como dueño de la base, sin pasar por la función
  update public.platform_settings
    set value = jsonb_build_object('text', '  ' || repeat('b', 300), 'enabled', true, 'tone', 'rojo', 'otro', 'x')
    where key = 'site_notice';
  v := pg_temp.notice_as_anon();
  perform pg_temp.expect(
    v -> 'enabled' = 'true'::jsonb and char_length(v ->> 'text') = 280 and v ->> 'tone' = 'notice'
    and (select count(*) from jsonb_object_keys(v)) = 3,
    'C3. La lectura pública recorta el texto, corrige el tono y no deja pasar otros campos, ' || v::text);
  update public.platform_settings set value = '"hola"'::jsonb where key = 'site_notice';
  v := pg_temp.notice_as_anon();
  perform pg_temp.expect(v = '{"enabled": false, "text": "", "tone": "notice"}'::jsonb,
    'C3. Un valor que no es un objeto sale como apagado, ' || v::text);
  update public.platform_settings set value = '{"text": "Hola", "enabled": "true", "tone": "urgent"}'::jsonb
    where key = 'site_notice';
  v := pg_temp.notice_as_anon();
  perform pg_temp.expect(v -> 'enabled' = 'false'::jsonb and v ->> 'text' = '',
    'C3. Un prendido que no es un sí o no sale como apagado, ' || v::text);
end $$;

rollback;

\echo 'TODAS LAS PRUEBAS DE LAS HERRAMIENTAS DE LA APERTURA PASARON'
