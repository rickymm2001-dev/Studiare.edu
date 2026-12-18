-- Pruebas del seguimiento sin sesión en vivo, de los grupos de estudio que el equipo corrige y del saldo de comisiones
-- como freno de eliminar una cuenta (migración 20270122000006_support_and_people_fixes.sql). Corre sobre la misma base
-- que las demás, con usuarios y catálogo propios (prefijo 6f) y dentro de una sola transacción que se deshace al
-- final. Los montos son datos de prueba de esta transacción, no precios reales. Prueba
--   P1  forma y permisos de cada función, que las ayudas no se ejecutan por la API y los tipos nuevos de la bitácora
--   H1  sin enlace de sesión guardado, has_live es falso en la ficha pública y en lo del alumno
--   H2  con el enlace de la materia es verdadero. Con solo el enlace de un grupo, lo es para quien está en ese grupo
--   G1  quién puede tocar un grupo. El alumno, otro instructor, anon y sin sesión no. Un grupo que no existe
--   G2  cambiar el nombre. Nota y nombre obligatorios, el renglón con el nombre anterior y el nuevo, sin repetir
--   G3  los integrantes salen con alias y una llave, nunca con el id de su cuenta
--   G4  sacar a un integrante. Sale del grupo, el código cambia, queda su renglón y una llave ajena no hace nada
--   G5  deshacer un grupo. Salen todos, el grupo se archiva y no se borra, y cada quien puede armar otro
--   G6  sacar al último integrante archiva el grupo
--   G7  la bitácora global trae los tres tipos en Contenido y sin la nota
--   D1  una cuenta con saldo de comisiones no se elimina, ni a favor ni en contra
--   D2  con el saldo en cero sí se elimina y su libro se queda completo
\set ON_ERROR_STOP on

create or replace function pg_temp.id(k text) returns uuid language plpgsql immutable as $$
declare
  v text := '{
    "adm": "6f000000-0000-0000-0000-0000000000a1",
    "ins": "6f000000-0000-0000-0000-0000000000b1", "in2": "6f000000-0000-0000-0000-0000000000b2",
    "s1": "6f000000-0000-0000-0000-0000000000c1", "s2": "6f000000-0000-0000-0000-0000000000c2",
    "s3": "6f000000-0000-0000-0000-0000000000c3", "s4": "6f000000-0000-0000-0000-0000000000c4",
    "p1": "6f000000-0000-0000-0000-0000000000d1", "p2": "6f000000-0000-0000-0000-0000000000d2",
    "p3": "6f000000-0000-0000-0000-0000000000d3", "p4": "6f000000-0000-0000-0000-0000000000d4",
    "SA": "6f100000-0000-0000-0000-000000000001", "SB": "6f100000-0000-0000-0000-000000000002",
    "B1": "6f200000-0000-0000-0000-000000000001", "BB": "6f200000-0000-0000-0000-000000000002",
    "L1": "6f300000-0000-0000-0000-000000000001", "L2": "6f300000-0000-0000-0000-000000000002",
    "LB": "6f300000-0000-0000-0000-000000000003",
    "no": "6f900000-0000-0000-0000-000000000009"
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

create or replace function pg_temp.hint(stmt text) returns text language plpgsql as $$
declare
  h text;
begin
  execute stmt;
  return 'ok';
exception when others then
  get stacked diagnostics h = pg_exception_hint;
  return coalesce(nullif(h, ''), sqlstate);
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

create or replace function pg_temp.hint_as(k text, stmt text) returns text language plpgsql as $$
declare
  v text;
begin
  perform pg_temp.as_user(k);
  v := pg_temp.hint(stmt);
  execute 'reset role';
  return v;
end $$;

-- Corre como una cuenta una llamada que devuelve un solo valor, lo pasa a texto (true, false o un número) y regresa
-- al dueño de la base. La lectura de lo que dejó va siempre en otra sentencia, ya como dueño
create or replace function pg_temp.call_as(k text, stmt text) returns text language plpgsql as $$
declare
  v text;
begin
  perform pg_temp.as_user(k);
  execute format('select x::text from (%s) as t(x)', stmt) into v;
  execute 'reset role';
  return v;
end $$;

-- Los renglones de la bitácora de una acción sobre un destino
create or replace function pg_temp.logged(p_action text, p_target text) returns bigint language sql as $$
  select count(*) from public.admin_course_actions a where a.action = p_action and a.target_id = p_target
$$;

-- El grupo vivo de la materia A que armó una cuenta. Se llama como dueño de la base
create or replace function pg_temp.grp(k text) returns uuid language sql as $$
  select g.id from public.study_groups g
  where g.subject_id = pg_temp.id('SA') and g.created_by = pg_temp.id(k) and g.archived_at is null
$$;

-- La llave de un integrante en un grupo, la misma cuenta que hace la función. Se llama como dueño de la base
create or replace function pg_temp.member_key(p_group uuid, k text) returns text language sql as $$
  select md5(p_group::text || ':' || pg_temp.id(k)::text)
$$;

-- El libro de comisiones se escribe aquí a mano, como lo deja el servidor. Una comisión de una orden que ya no existe,
-- su reversa y un pago
create or replace function pg_temp.earn(k text, amount numeric) returns bigint language sql as $$
  insert into public.commission_ledger (kind, promoter_id, order_id, level, pct, base_mxn, amount_mxn, available_at)
    values ('accrual', pg_temp.id(k), gen_random_uuid(), 'direct', 20, amount * 5, amount, now()) returning id
$$;
create or replace function pg_temp.undo(r bigint) returns void language sql as $$
  insert into public.commission_ledger (kind, promoter_id, order_id, amount_mxn, reverses_id, reason)
    select 'reversal', l.promoter_id, l.order_id, -l.amount_mxn, l.id, 'refund' from public.commission_ledger l where l.id = r
$$;
create or replace function pg_temp.paid(k text, amount numeric, ref text) returns void language sql as $$
  insert into public.commission_ledger (kind, promoter_id, amount_mxn, reference)
    values ('payout', pg_temp.id(k), -amount, ref)
$$;

begin;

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
      and p.proname in ('public_course_support', 'my_course_support', 'account_delete_blocker', 'admin_delete_user',
        'support_staff_group_subject', 'staff_rename_study_group', 'staff_study_group_members',
        'staff_remove_group_member', 'staff_dissolve_study_group')
  loop
    n := n + 1;
    if r.proacl is null or exists (select 1 from aclexplode(r.proacl) a where a.grantee = 0) then
      raise exception 'FALLA P1. public puede ejecutar %', r.f;
    end if;
    if not r.prosecdef or not r.pinned then
      raise exception 'FALLA P1. % no es security definer con search_path fijo', r.f;
    end if;
  end loop;
  if n <> 9 then raise exception 'FALLA P1. Se esperaban 9 funciones y hay %', n; end if;
end $$;

select pg_temp.expect(
  has_function_privilege('anon', 'public.public_course_support(uuid)', 'execute')
  and has_function_privilege('authenticated', 'public.public_course_support(uuid)', 'execute')
  and not has_function_privilege('anon', 'public.my_course_support()', 'execute')
  and has_function_privilege('authenticated', 'public.my_course_support()', 'execute')
  and not has_function_privilege('service_role', 'public.my_course_support()', 'execute'),
  'P1. Las lecturas del seguimiento perdieron o ganaron permisos al redefinirse');
select pg_temp.expect(
  not has_function_privilege('anon', 'public.staff_rename_study_group(uuid, text, text)', 'execute')
  and not has_function_privilege('anon', 'public.staff_study_group_members(uuid)', 'execute')
  and not has_function_privilege('anon', 'public.staff_remove_group_member(uuid, text, text)', 'execute')
  and not has_function_privilege('anon', 'public.staff_dissolve_study_group(uuid, text)', 'execute')
  and has_function_privilege('authenticated', 'public.staff_rename_study_group(uuid, text, text)', 'execute')
  and has_function_privilege('authenticated', 'public.staff_study_group_members(uuid)', 'execute')
  and has_function_privilege('authenticated', 'public.staff_remove_group_member(uuid, text, text)', 'execute')
  and has_function_privilege('authenticated', 'public.staff_dissolve_study_group(uuid, text)', 'execute'),
  'P1. Las funciones de grupos son solo para quien tiene sesión');
select pg_temp.expect(
  not has_function_privilege('authenticated', 'public.support_staff_group_subject(uuid)', 'execute')
  and not has_function_privilege('service_role', 'public.support_staff_group_subject(uuid)', 'execute')
  and not has_function_privilege('authenticated', 'public.support_staff_note(text)', 'execute')
  and not has_function_privilege('anon', 'public.support_staff_note(text)', 'execute')
  and not has_function_privilege('authenticated', 'public.account_delete_blocker(uuid)', 'execute')
  and not has_function_privilege('service_role', 'public.account_delete_blocker(uuid)', 'execute')
  and not has_function_privilege('anon', 'public.admin_delete_user(uuid)', 'execute')
  and has_function_privilege('authenticated', 'public.admin_delete_user(uuid)', 'execute'),
  'P1. Las ayudas no se ejecutan por la API y eliminar una cuenta sigue siendo de quien tiene sesión');
-- Los tipos nuevos se sumaron sin perder los de antes
select pg_temp.expect(
  (select pg_get_constraintdef(oid) like '%study_group_renamed%'
     and pg_get_constraintdef(oid) like '%study_group_member_removed%'
     and pg_get_constraintdef(oid) like '%study_group_dissolved%'
     and pg_get_constraintdef(oid) like '%study_group_live_set%' and pg_get_constraintdef(oid) like '%support_set%'
     and pg_get_constraintdef(oid) like '%user_deleted%' and pg_get_constraintdef(oid) like '%access_granted%'
     and pg_get_constraintdef(oid) like '%email_requeued%'
   from pg_constraint where conrelid = 'public.admin_course_actions'::regclass and conname = 'admin_course_actions_action_check'),
  'P1. El CHECK de la bitácora perdió tipos o no sumó los nuevos');
select pg_temp.expect(
  public.admin_action_group('study_group_renamed') = 'content'
  and public.admin_action_group('study_group_member_removed') = 'content'
  and public.admin_action_group('study_group_dissolved') = 'content',
  'P1. Los tipos nuevos no caen en Contenido en la bitácora global');
-- El candado de la cuenta sigue antes de revisar los frenos
select pg_temp.expect(
  position('pg_advisory_xact_lock' in pg_get_functiondef('public.admin_delete_user(uuid)'::regprocedure))
    between 1 and position('account_delete_blocker' in pg_get_functiondef('public.admin_delete_user(uuid)'::regprocedure)) - 1,
  'P1. admin_delete_user ya no toma el candado de la cuenta antes de revisar');

-- ===================================================================== Preparación
insert into auth.users (id, email, raw_user_meta_data) values
  (pg_temp.id('adm'), '6f-admin@x.mx', '{"alias":"6F Admin"}'),
  (pg_temp.id('ins'), '6f-instructor@x.mx', '{"alias":"6F Instructor"}'),
  (pg_temp.id('in2'), '6f-instructor2@x.mx', '{"alias":"6F Instructor 2"}'),
  (pg_temp.id('s1'), '6f-alumno1@x.mx', '{"alias":"6F Ana"}'),
  (pg_temp.id('s2'), '6f-alumno2@x.mx', '{"alias":"6F Beto"}'),
  (pg_temp.id('s3'), '6f-alumno3@x.mx', '{"alias":"6F Caro"}'),
  (pg_temp.id('s4'), '6f-alumno4@x.mx', '{"alias":"6F Dani"}'),
  (pg_temp.id('p1'), '6f-promotor1@x.mx', '{"alias":"6F Promotor 1"}'),
  (pg_temp.id('p2'), '6f-promotor2@x.mx', '{"alias":"6F Promotor 2"}'),
  (pg_temp.id('p3'), '6f-promotor3@x.mx', '{"alias":"6F Promotor 3"}'),
  (pg_temp.id('p4'), '6f-promotor4@x.mx', '{"alias":"6F Promotor 4"}');
update public.user_roles set role = 'admin' where user_id = pg_temp.id('adm');
update public.user_roles set role = 'instructor' where user_id in (pg_temp.id('ins'), pg_temp.id('in2'));

-- Curso A de ins con dos clases publicadas. Curso B de in2 con una
insert into public.subjects (id, slug, title, instructor_id, status, position) values
  (pg_temp.id('SA'), '6f-curso-a', '6F Curso A', pg_temp.id('ins'), 'published', 960),
  (pg_temp.id('SB'), '6f-curso-b', '6F Curso B', pg_temp.id('in2'), 'published', 961);
insert into public.blocks (id, subject_id, slug, title, status, position) values
  (pg_temp.id('B1'), pg_temp.id('SA'), 'unidad-1', '6F Unidad 1', 'published', 0),
  (pg_temp.id('BB'), pg_temp.id('SB'), 'unidad-b', '6F Unidad B', 'published', 0);
insert into public.lessons (id, block_id, title, status, position, duration_seconds, is_free_sample) values
  (pg_temp.id('L1'), pg_temp.id('B1'), '6F Clase 1', 'published', 0, 600, false),
  (pg_temp.id('L2'), pg_temp.id('B1'), '6F Clase 2', 'published', 1, 600, false),
  (pg_temp.id('LB'), pg_temp.id('BB'), '6F Clase B', 'published', 0, 600, false);

-- s1 a s4 con el curso A completo
select public.grant_access(pg_temp.id('s1'), 'subject', pg_temp.id('SA'), now() - interval '1 day', now() + interval '60 days', 'migration');
select public.grant_access(pg_temp.id('s2'), 'subject', pg_temp.id('SA'), now() - interval '1 day', now() + interval '60 days', 'migration');
select public.grant_access(pg_temp.id('s3'), 'subject', pg_temp.id('SA'), now() - interval '1 day', now() + interval '60 days', 'migration');
select public.grant_access(pg_temp.id('s4'), 'subject', pg_temp.id('SA'), now() - interval '1 day', now() + interval '60 days', 'migration');

create temp table sf_ids as select pg_temp.id('SA') as sa, pg_temp.id('SB') as sb;
grant select on sf_ids to authenticated, anon;
-- Los códigos de los grupos, para que el alumno los lea con su sesión
create temp table sf_code (tag text primary key, code text);
grant select, insert on sf_code to authenticated;
-- El grupo que se está probando, para que el equipo lo lea con su sesión
create temp table sf_group (tag text primary key, id uuid);
grant select on sf_group to authenticated;

-- ===================================================================== H1. Sin enlace de sesión
-- El instructor prende el seguimiento con su WhatsApp y sin enlace de la sesión
select pg_temp.as_user('ins');
select public.staff_set_subject_support((select sa from sf_ids), true, '+525512345678', 4, 6, null, 50,
  null, null, null, null, 8, null);
reset role;
select pg_temp.as_anon();
select pg_temp.expect(
  (select active and not has_live and live_threshold_pct = 50 and group_max = 8
   from public.public_course_support((select sa from sf_ids))),
  'H1. Sin enlace guardado la ficha pública sigue diciendo que hay sesión en vivo');
reset role;
select pg_temp.as_user('s1');
select pg_temp.expect(
  (select tier = 'group' and not has_live and live_url is null and group_live_url is null and group_id is null
   from public.my_course_support() where subject_id = (select sa from sf_ids)),
  'H1. Sin enlace guardado el alumno recibe has_live verdadero');
reset role;

-- ===================================================================== H2. Con enlace
-- s1 arma su grupo y s2 y s3 entran. s4 se queda sin grupo
select pg_temp.as_user('s1');
insert into sf_code select 'g1', public.create_study_group((select sa from sf_ids), 'Nombre Feo');
reset role;
select pg_temp.as_user('s2');
select public.join_study_group((select code from sf_code where tag = 'g1'));
reset role;
select pg_temp.as_user('s3');
select public.join_study_group((select code from sf_code where tag = 'g1'));
reset role;
insert into sf_group select 'g1', pg_temp.grp('s1');
select pg_temp.expect((select id is not null from sf_group where tag = 'g1'), 'H2. Preparación. No quedó el grupo de s1');

-- Solo el grupo tiene enlace. La ficha pública sigue sin sesión, quien está en el grupo sí la tiene
select pg_temp.as_user('ins');
select public.staff_set_group_live((select id from sf_group where tag = 'g1'), 'https://meet.google.com/grp-abcd-efg', 2, '19:00');
reset role;
select pg_temp.as_anon();
select pg_temp.expect(
  (select not has_live from public.public_course_support((select sa from sf_ids))),
  'H2. El enlace de un grupo prendió has_live en la ficha pública');
reset role;
select pg_temp.as_user('s2');
select pg_temp.expect(
  (select has_live and group_live_url = 'https://meet.google.com/grp-abcd-efg' and live_url is null
   from public.my_course_support() where subject_id = (select sa from sf_ids)),
  'H2. Quien está en un grupo con enlace no recibe has_live');
reset role;
select pg_temp.as_user('s4');
select pg_temp.expect(
  (select not has_live and group_id is null from public.my_course_support() where subject_id = (select sa from sf_ids)),
  'H2. Quien no está en el grupo recibió has_live por el enlace de otros');
reset role;

-- El instructor guarda el enlace del curso. Ahora sí hay sesión para todos
select pg_temp.as_user('ins');
select public.staff_set_subject_support((select sa from sf_ids), true, '+525512345678', 4, 6, null, 50,
  'https://meet.google.com/abc-defg-hij', 4, '20:00', 60, 8, null);
reset role;
select pg_temp.as_anon();
select pg_temp.expect(
  (select has_live and live_weekday = 4 and live_time = '20:00' and live_minutes = 60
   from public.public_course_support((select sa from sf_ids))),
  'H2. Con el enlace guardado la ficha pública no dice que hay sesión en vivo');
select pg_temp.expect(
  (select to_jsonb(x) from public.public_course_support((select sa from sf_ids)) x) ::text not like '%meet.google.com%',
  'H2. La ficha pública trae el enlace de la sesión');
reset role;
select pg_temp.as_user('s4');
select pg_temp.expect(
  (select has_live and live_url = 'https://meet.google.com/abc-defg-hij'
   from public.my_course_support() where subject_id = (select sa from sf_ids)),
  'H2. Con el enlace del curso el alumno no recibe has_live');
reset role;

-- ===================================================================== G1. Quién puede tocar un grupo
do $$
declare
  g uuid := (select id from sf_group where tag = 'g1');
  calls text[] := array[
    format($q$select public.staff_rename_study_group(%L, 'Otro nombre', 'nota de prueba')$q$, g),
    format($q$select * from public.staff_study_group_members(%L)$q$, g),
    format($q$select public.staff_remove_group_member(%L, 'x', 'nota de prueba')$q$, g),
    format($q$select public.staff_dissolve_study_group(%L, 'nota de prueba')$q$, g)
  ];
  c text;
  k text;
  r text;
  before_n bigint := (select count(*) from public.admin_course_actions);
begin
  -- Un alumno del grupo, otro alumno y el instructor de otro curso
  foreach k in array array['s1', 's4', 'in2'] loop
    foreach c in array calls loop
      r := pg_temp.state_as(k, c);
      perform pg_temp.expect(r = '42501', format('G1. %s debía recibir 42501 en %s y recibió %s', k, c, r));
    end loop;
  end loop;
  foreach c in array calls loop
    perform pg_temp.as_anon();
    r := pg_temp.state(c);
    execute 'reset role';
    perform pg_temp.expect(r = '42501', format('G1. anon debía recibir 42501 en %s y recibió %s', c, r));
    perform pg_temp.as_no_session();
    r := pg_temp.state(c);
    execute 'reset role';
    perform pg_temp.expect(r = '28000', format('G1. Sin sesión debía recibir 28000 en %s y recibió %s', c, r));
  end loop;
  perform pg_temp.expect((select count(*) from public.admin_course_actions) = before_n,
    'G1. Una llamada rechazada dejó renglón en la bitácora');
  perform pg_temp.expect(
    (select name = 'Nombre Feo' and archived_at is null from public.study_groups where id = g)
    and (select count(*) from public.study_group_members where group_id = g) = 3,
    'G1. Una llamada rechazada cambió el grupo');
end $$;
-- Un grupo que no existe. Al equipo le dice que no existe y a un alumno no le dice nada
select pg_temp.expect(
  pg_temp.hint_as('ins', format($q$select public.staff_dissolve_study_group(%L, 'nota de prueba')$q$, pg_temp.id('no'))) = 'not_found'
  and pg_temp.hint_as('adm', format($q$select public.staff_rename_study_group(%L, 'Otro nombre', 'nota de prueba')$q$, pg_temp.id('no'))) = 'not_found'
  and pg_temp.state_as('s1', format($q$select public.staff_dissolve_study_group(%L, 'nota de prueba')$q$, pg_temp.id('no'))) = '42501',
  'G1. Un grupo que no existe no contestó lo esperado');

-- ===================================================================== G2. Cambiar el nombre
select pg_temp.expect(
  pg_temp.hint_as('ins', format($q$select public.staff_rename_study_group(%L, 'Grupo de la tarde', '')$q$, pg_temp.grp('s1'))) = 'invalid_note'
  and pg_temp.hint_as('ins', format($q$select public.staff_rename_study_group(%L, 'Grupo de la tarde', null)$q$, pg_temp.grp('s1'))) = 'invalid_note'
  and pg_temp.hint_as('ins', format($q$select public.staff_rename_study_group(%L, 'Grupo de la tarde', ' ab ')$q$, pg_temp.grp('s1'))) = 'invalid_note'
  and pg_temp.hint_as('ins', format($q$select public.staff_rename_study_group(%L, 'ab', 'nota de prueba')$q$, pg_temp.grp('s1'))) = 'invalid_name'
  and pg_temp.hint_as('ins', format($q$select public.staff_rename_study_group(%L, %L, 'nota de prueba')$q$, pg_temp.grp('s1'), repeat('x', 41))) = 'invalid_name',
  'G2. Cambiar el nombre sin nota o con un nombre fuera de rango no se rechazó');
select pg_temp.expect(
  (select name = 'Nombre Feo' from public.study_groups where id = pg_temp.grp('s1'))
  and pg_temp.logged('study_group_renamed', pg_temp.grp('s1')::text) = 0,
  'G2. Un cambio rechazado dejó algo escrito');
select pg_temp.expect(
  pg_temp.call_as('ins', format($q$select public.staff_rename_study_group(%L, '  Grupo de la tarde ', ' El nombre era ofensivo ')$q$, pg_temp.grp('s1'))) = 'true',
  'G2. El instructor del curso no pudo cambiar el nombre');
select pg_temp.expect(
  (select name = 'Grupo de la tarde' from public.study_groups where id = pg_temp.grp('s1'))
  and (select count(*) = 1 from public.admin_course_actions a
       where a.action = 'study_group_renamed' and a.target_id = pg_temp.grp('s1')::text
         and a.actor_id = pg_temp.id('ins') and a.target_user is null
         and a.detail = jsonb_build_object('subject', pg_temp.id('SA'), 'from', 'Nombre Feo', 'to', 'Grupo de la tarde',
           'note', 'El nombre era ofensivo')),
  'G2. El nombre no cambió o el renglón no trae el nombre anterior, el nuevo y la nota');
-- El mismo nombre no cambia nada ni deja otro renglón
select pg_temp.expect(
  pg_temp.call_as('adm', format($q$select public.staff_rename_study_group(%L, 'Grupo de la tarde', 'nota de prueba')$q$, pg_temp.grp('s1'))) = 'false',
  'G2. Poner el mismo nombre dijo que cambió');
select pg_temp.expect(pg_temp.logged('study_group_renamed', pg_temp.grp('s1')::text) = 1,
  'G2. Poner el mismo nombre dejó otro renglón');
select pg_temp.as_user('s2');
select pg_temp.expect(
  (select group_name = 'Grupo de la tarde' from public.my_course_support() where subject_id = (select sa from sf_ids)),
  'G2. El alumno no ve el nombre nuevo de su grupo');
reset role;

-- ===================================================================== G3. Los integrantes
select pg_temp.as_user('ins');
select pg_temp.expect(
  (select count(*) = 3 and array_agg(m.alias order by m.joined_at, m.member_key) @> array['6F Ana', '6F Beto', '6F Caro']
     and count(*) filter (where m.is_creator) = 1
     and bool_and(m.member_key ~ '^[0-9a-f]{32}$')
   from public.staff_study_group_members((select id from sf_group where tag = 'g1')) m),
  'G3. Los integrantes no salen con su alias y su llave');
select pg_temp.expect(
  (select m.alias = '6F Ana' from public.staff_study_group_members((select id from sf_group where tag = 'g1')) m
   where m.is_creator),
  'G3. Quien armó el grupo no sale marcado');
select pg_temp.expect(
  (select string_agg(to_jsonb(m)::text, ' ') from public.staff_study_group_members((select id from sf_group where tag = 'g1')) m)
    !~ '6f000000-0000-0000-0000-0000000000c[1-4]|@x\.mx',
  'G3. La lista de integrantes trae el id o el correo de una cuenta');
reset role;
select pg_temp.as_user('adm');
select pg_temp.expect(
  (select count(*) = 3 from public.staff_study_group_members((select id from sf_group where tag = 'g1'))),
  'G3. El administrador no ve a los integrantes');
reset role;

-- ===================================================================== G4. Sacar a un integrante
select pg_temp.expect(
  pg_temp.hint_as('ins', format($q$select public.staff_remove_group_member(%L, %L, 'x')$q$,
    pg_temp.grp('s1'), pg_temp.member_key(pg_temp.grp('s1'), 's2'))) = 'invalid_note',
  'G4. Sacar a un integrante sin nota no se rechazó');
-- Una llave que no es de nadie del grupo, y el id de la cuenta en lugar de la llave. No hacen nada
select pg_temp.expect(
  pg_temp.call_as('ins', format($q$select public.staff_remove_group_member(%L, %L, 'nota de prueba')$q$,
    pg_temp.grp('s1'), pg_temp.member_key(pg_temp.grp('s1'), 's4'))) = 'false'
  and pg_temp.call_as('ins', format($q$select public.staff_remove_group_member(%L, %L, 'nota de prueba')$q$,
    pg_temp.grp('s1'), pg_temp.id('s2')::text)) = 'false',
  'G4. Una llave ajena sacó a alguien');
select pg_temp.expect(
  (select count(*) = 3 from public.study_group_members where group_id = pg_temp.grp('s1'))
  and pg_temp.logged('study_group_member_removed', pg_temp.grp('s1')::text) = 0
  and (select join_code = (select code from sf_code where tag = 'g1') from public.study_groups where id = pg_temp.grp('s1')),
  'G4. Una llave ajena dejó algo escrito o cambió el código');
select pg_temp.expect(
  pg_temp.call_as('ins', format($q$select public.staff_remove_group_member(%L, %L, 'Molestaba a sus compañeros')$q$,
    pg_temp.grp('s1'), pg_temp.member_key(pg_temp.grp('s1'), 's2'))) = 'true',
  'G4. El instructor del curso no pudo sacar a un integrante');
select pg_temp.expect(
  not exists (select 1 from public.study_group_members where group_id = pg_temp.grp('s1') and user_id = pg_temp.id('s2'))
  and (select count(*) = 2 from public.study_group_members where group_id = pg_temp.grp('s1'))
  and (select archived_at is null and join_code ~ '^[A-HJKMNP-Z2-9]{8}$'
         and join_code <> (select code from sf_code where tag = 'g1')
       from public.study_groups where id = pg_temp.grp('s1'))
  and (select count(*) = 1 from public.admin_course_actions a
       where a.action = 'study_group_member_removed' and a.target_id = pg_temp.grp('s1')::text
         and a.actor_id = pg_temp.id('ins') and a.target_user = pg_temp.id('s2')
         and a.detail = jsonb_build_object('subject', pg_temp.id('SA'), 'archived', false,
           'note', 'Molestaba a sus compañeros')),
  'G4. El integrante no salió, el código no cambió o falta su renglón');
-- s2 ya no ve el grupo y el código que tenía ya no abre. Sacarlo otra vez no hace nada
select pg_temp.as_user('s2');
select pg_temp.expect(
  (select group_id is null and group_name is null from public.my_course_support() where subject_id = (select sa from sf_ids)),
  'G4. Quien salió sigue viendo el grupo');
select pg_temp.expect(
  pg_temp.hint('select public.join_study_group((select code from sf_code where tag = ''g1''))') = 'not_found',
  'G4. Quien salió volvió a entrar con el código anterior');
reset role;
select pg_temp.expect(
  pg_temp.call_as('ins', format($q$select public.staff_remove_group_member(%L, %L, 'nota de prueba')$q$,
    pg_temp.grp('s1'), pg_temp.member_key(pg_temp.grp('s1'), 's2'))) = 'false',
  'G4. Sacar dos veces a la misma cuenta dijo que sacó a alguien');
select pg_temp.expect(pg_temp.logged('study_group_member_removed', pg_temp.grp('s1')::text) = 1,
  'G4. Sacar dos veces dejó otro renglón');
-- Los que se quedan ven el código nuevo
select pg_temp.as_user('s3');
select pg_temp.expect(
  (select group_code <> (select code from sf_code where tag = 'g1') and group_members = array['6F Ana', '6F Caro']
   from public.my_course_support() where subject_id = (select sa from sf_ids)),
  'G4. Los que se quedan no ven el código nuevo o siguen viendo a quien salió');
reset role;

-- ===================================================================== G5. Deshacer un grupo
select pg_temp.expect(
  pg_temp.hint_as('adm', format($q$select public.staff_dissolve_study_group(%L, '  ')$q$, pg_temp.grp('s1'))) = 'invalid_note',
  'G5. Deshacer un grupo sin nota no se rechazó');
select pg_temp.expect(
  pg_temp.call_as('adm', format($q$select public.staff_dissolve_study_group(%L, 'Se armó para compartir respuestas')$q$,
    (select id from sf_group where tag = 'g1'))) = '2',
  'G5. El administrador no pudo deshacer el grupo o no devolvió sus dos integrantes');
select pg_temp.expect(
  (select archived_at is not null and name = 'Grupo de la tarde' from public.study_groups
   where id = (select id from sf_group where tag = 'g1'))
  and not exists (select 1 from public.study_group_members where group_id = (select id from sf_group where tag = 'g1'))
  and (select count(*) = 1 from public.admin_course_actions a
       where a.action = 'study_group_dissolved' and a.target_id = (select id::text from sf_group where tag = 'g1')
         and a.actor_id = pg_temp.id('adm') and a.target_user is null
         and a.detail = jsonb_build_object('subject', pg_temp.id('SA'), 'members', 2,
           'note', 'Se armó para compartir respuestas')),
  'G5. El grupo no quedó archivado y vacío o falta su renglón');
-- Ya deshecho no se vuelve a tocar, y no deja más renglones
select pg_temp.expect(
  pg_temp.hint_as('adm', format($q$select public.staff_dissolve_study_group(%L, 'nota de prueba')$q$,
    (select id from sf_group where tag = 'g1'))) = 'not_found'
  and pg_temp.hint_as('ins', format($q$select public.staff_rename_study_group(%L, 'Otro nombre', 'nota de prueba')$q$,
    (select id from sf_group where tag = 'g1'))) = 'not_found'
  and pg_temp.hint_as('ins', format($q$select * from public.staff_study_group_members(%L)$q$,
    (select id from sf_group where tag = 'g1'))) = 'not_found'
  and pg_temp.hint_as('ins', format($q$select public.staff_remove_group_member(%L, 'x', 'nota de prueba')$q$,
    (select id from sf_group where tag = 'g1'))) = 'not_found',
  'G5. Un grupo deshecho se pudo volver a tocar');
select pg_temp.expect(
  (select count(*) = 1 from public.admin_course_actions a
   where a.action like 'study\_group\_d%' and a.target_id = (select id::text from sf_group where tag = 'g1')),
  'G5. Deshacer dos veces dejó otro renglón');
select pg_temp.as_user('ins');
select pg_temp.expect((select count(*) = 0 from public.staff_study_groups((select sa from sf_ids))),
  'G5. El grupo deshecho sigue saliendo en la lista del instructor');
reset role;
-- Cada quien puede armar otro
select pg_temp.as_user('s3');
select pg_temp.expect(
  (select group_id is null from public.my_course_support() where subject_id = (select sa from sf_ids)),
  'G5. Quien estaba en el grupo deshecho lo sigue viendo');
insert into sf_code select 'g2', public.create_study_group((select sa from sf_ids), 'Los de Caro');
reset role;
select pg_temp.expect(pg_temp.grp('s3') is not null, 'G5. Quien estaba en el grupo deshecho no pudo armar otro');

-- ===================================================================== G6. Sacar al último integrante
select pg_temp.expect(
  pg_temp.call_as('ins', format($q$select public.staff_remove_group_member(%L, %L, 'Grupo de una sola persona')$q$,
    pg_temp.grp('s3'), pg_temp.member_key(pg_temp.grp('s3'), 's3'))) = 'true',
  'G6. No se pudo sacar al único integrante');
select pg_temp.expect(
  pg_temp.grp('s3') is null
  and (select archived_at is not null and join_code = (select code from sf_code where tag = 'g2')
       from public.study_groups where subject_id = pg_temp.id('SA') and created_by = pg_temp.id('s3'))
  and (select count(*) = 1 from public.admin_course_actions a
       where a.action = 'study_group_member_removed' and a.target_user = pg_temp.id('s3')
         and a.detail ->> 'archived' = 'true'),
  'G6. Sacar al último no archivó el grupo o no lo dijo en su renglón');
select pg_temp.expect(
  (select count(*) = 2 from public.study_groups where subject_id = pg_temp.id('SA')),
  'G6. Un grupo se borró en lugar de archivarse');

-- ===================================================================== G7. La bitácora global
select pg_temp.as_user('adm');
select pg_temp.expect(
  (select count(*) = 4 and bool_and(l.action_group = 'content') and bool_and(not (l.detail ? 'note'))
     and bool_and(l.source = 'panel')
   from public.admin_action_log('content', null, null, 100, 0) l
   where l.action in ('study_group_renamed', 'study_group_member_removed', 'study_group_dissolved')
     and l.detail ->> 'subject' = (select sa::text from sf_ids)),
  'G7. La bitácora global no trae los cuatro renglones en Contenido o trae la nota');
reset role;

-- ===================================================================== D1. Con saldo de comisiones no se elimina
-- p1 tiene una comisión sin pagar. p2 la cobró completa. p3 tuvo una y se revirtió. p4 la cobró y después se revirtió,
-- así que quedó debiendo. Ninguno tiene compras, cursos ni suscripción
create temp table sf_rows (tag text primary key, id bigint);
insert into sf_rows select 'p1', pg_temp.earn('p1', 50);
insert into sf_rows select 'p2', pg_temp.earn('p2', 30);
insert into sf_rows select 'p3', pg_temp.earn('p3', 40);
insert into sf_rows select 'p4', pg_temp.earn('p4', 20);
select pg_temp.paid('p2', 30, '6f-pago-p2');
select pg_temp.undo((select id from sf_rows where tag = 'p3'));
select pg_temp.paid('p4', 20, '6f-pago-p4');
select pg_temp.undo((select id from sf_rows where tag = 'p4'));
select pg_temp.expect(
  (select sum(amount_mxn) = 50 from public.commission_ledger where promoter_id = pg_temp.id('p1'))
  and (select sum(amount_mxn) = 0 from public.commission_ledger where promoter_id = pg_temp.id('p2'))
  and (select sum(amount_mxn) = 0 from public.commission_ledger where promoter_id = pg_temp.id('p3'))
  and (select sum(amount_mxn) = -20 from public.commission_ledger where promoter_id = pg_temp.id('p4')),
  'D1. Preparación. Los saldos de prueba no son 50, 0, 0 y -20');
select pg_temp.as_user('adm');
select pg_temp.expect(
  public.admin_user_delete_check(pg_temp.id('p1')) ->> 'blocker' = 'has_commission_balance'
  and public.admin_user_delete_check(pg_temp.id('p4')) ->> 'blocker' = 'has_commission_balance'
  and public.admin_user_delete_check(pg_temp.id('p2')) = '{"blocker":null}'::jsonb
  and public.admin_user_delete_check(pg_temp.id('p3')) = '{"blocker":null}'::jsonb
  and public.admin_user_delete_check(pg_temp.id('s4')) = '{"blocker":null}'::jsonb,
  'D1. El freno del saldo de comisiones no sale donde debe o sale donde no');
select pg_temp.expect(
  pg_temp.hint(format('select public.admin_delete_user(%L)', pg_temp.id('p1'))) = 'has_commission_balance'
  and pg_temp.hint(format('select public.admin_delete_user(%L)', pg_temp.id('p4'))) = 'has_commission_balance'
  and pg_temp.state(format('select public.admin_delete_user(%L)', pg_temp.id('p1'))) = '22023',
  'D1. Eliminar una cuenta con saldo de comisiones no se rechazó con su motivo');
reset role;
select pg_temp.expect(
  exists (select 1 from auth.users where id = pg_temp.id('p1'))
  and exists (select 1 from auth.users where id = pg_temp.id('p4'))
  and not exists (select 1 from public.admin_course_actions where action = 'user_deleted'
    and target_user in (pg_temp.id('p1'), pg_temp.id('p4'))),
  'D1. Una cuenta con saldo se eliminó o dejó renglón');
-- Los frenos de antes siguen saliendo primero. ins tiene un curso y además se le debe una comisión
insert into sf_rows select 'ins', pg_temp.earn('ins', 10);
select pg_temp.as_user('adm');
select pg_temp.expect(
  public.admin_user_delete_check(pg_temp.id('ins')) ->> 'blocker' = 'has_subjects'
  and public.admin_user_delete_check(pg_temp.id('adm')) ->> 'blocker' = 'self'
  and public.admin_user_delete_check(pg_temp.id('no')) ->> 'blocker' = 'account_missing',
  'D1. El freno nuevo tapó a uno de los de antes');
reset role;

-- ===================================================================== D2. Con el saldo en cero sí se elimina
-- A p1 se le paga lo que se le debe y su cuenta ya se puede eliminar
select pg_temp.paid('p1', 50, '6f-pago-p1');
select pg_temp.as_user('adm');
select pg_temp.expect(
  public.admin_user_delete_check(pg_temp.id('p1')) = '{"blocker":null}'::jsonb,
  'D2. Con el saldo pagado la cuenta sigue frenada');
select pg_temp.expect(
  pg_temp.state(format('select public.admin_delete_user(%L)', pg_temp.id('p1'))) = 'ok'
  and pg_temp.state(format('select public.admin_delete_user(%L)', pg_temp.id('p2'))) = 'ok',
  'D2. Una cuenta con el saldo en cero no se pudo eliminar');
reset role;
select pg_temp.expect(
  not exists (select 1 from auth.users where id in (pg_temp.id('p1'), pg_temp.id('p2')))
  and (select count(*) = 2 from public.commission_ledger where promoter_id = pg_temp.id('p1'))
  and (select count(*) = 2 from public.commission_ledger where promoter_id = pg_temp.id('p2'))
  and (select count(*) = 2 from public.admin_course_actions where action = 'user_deleted'
    and target_user in (pg_temp.id('p1'), pg_temp.id('p2'))),
  'D2. La cuenta no se eliminó, su libro de comisiones perdió renglones o falta el renglón de la bitácora');

rollback;

\echo 'TODAS LAS PRUEBAS DEL SEGUIMIENTO SIN SESIÓN, LOS GRUPOS Y EL FRENO DEL SALDO PASARON'
