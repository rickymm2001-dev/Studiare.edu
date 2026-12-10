-- Pruebas del endurecimiento de permisos (migración 20261229000001_permissions_hardening.sql, auditoría del 2026-12-10).
-- Corre sobre la misma base que las demás, con usuarios y catálogo propios (prefijo f9) y dentro de una sola
-- transacción que se deshace al final, porque el libro de comisiones y la bitácora de promotores no dejan borrar lo
-- que se les escribe. Una consulta no ve lo que escribe una función volátil llamada en esa misma sentencia, así que
-- cada escritura va en una sentencia y cada lectura en otra. Prueba
--   H1  access_grants. La lectura directa es solo del admin. El instructor ve a sus alumnos con instr_students, el
--       alumno ve lo suyo con my_access, y can_manage_grant ya no la ejecuta la sesión
--   H2  admin_set_promoter. Pasa por course_admin_gate, nadie se da de alta a sí mismo y a otra cuenta sí
--   H3  admin_revoke_promoter. Pasa por course_admin_gate y quitarse a uno mismo sí se permite
--   H4  admin_record_commission_payout. Nadie se registra un pago a su propia cuenta
--   H5  admin_list_users. El filtro de rol acepta instructor
--   H7  requireMfa en feature_flags. Solo lo cambia el dueño o quien no tiene sesión, y las demás banderas se guardan igual
--   H6  repetir la migración no cambia nada y los permisos de las funciones siguen siendo los del contrato
-- Nota. El dispositivo activo no se prueba con un admin, porque is_active_device() siempre da verdadero a un admin
\set ON_ERROR_STOP on

create or replace function pg_temp.id(k text) returns uuid language plpgsql immutable as $$
declare
  v text := '{
    "adm": "f9000000-0000-0000-0000-0000000000a1",
    "in1": "f9000000-0000-0000-0000-0000000000b1", "in2": "f9000000-0000-0000-0000-0000000000b2",
    "st1": "f9000000-0000-0000-0000-0000000000c1", "st2": "f9000000-0000-0000-0000-0000000000c2",
    "pr": "f9000000-0000-0000-0000-0000000000d1",
    "SA": "f9100000-0000-0000-0000-000000000001", "BA": "f9200000-0000-0000-0000-000000000001",
    "LA": "f9300000-0000-0000-0000-000000000001",
    "SB": "f9100000-0000-0000-0000-000000000002", "BB": "f9200000-0000-0000-0000-000000000002",
    "LB": "f9300000-0000-0000-0000-000000000002",
    "CUT": "f9400000-0000-0000-0000-000000000001",
    "ZZ": "f9ffffff-ffff-ffff-ffff-ffffffffffff"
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

create or replace function pg_temp.as_uid(uid text, aal text default 'aal2') returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', uid, 'role', 'authenticated', 'aal', aal)::text, true);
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

begin;

-- ===================================================================== Preparación, como dueño de la base
insert into auth.users (id, email, raw_user_meta_data) values
  (pg_temp.id('adm'), 'p9-admin@x.mx', '{"alias":"P9 Admin"}'),
  (pg_temp.id('in1'), 'p9-instructor1@x.mx', '{"alias":"P9 Instructor 1"}'),
  (pg_temp.id('in2'), 'p9-instructor2@x.mx', '{"alias":"P9 Instructor 2"}'),
  (pg_temp.id('st1'), 'p9-alumno-a@x.mx', '{"alias":"P9 Alumno A"}'),
  (pg_temp.id('st2'), 'p9-alumno-b@x.mx', '{"alias":"P9 Alumno B"}'),
  (pg_temp.id('pr'), 'p9-promotor@x.mx', '{"alias":"P9 Promotor"}');
update public.user_roles set role = 'admin' where user_id = pg_temp.id('adm');
update public.user_roles set role = 'instructor' where user_id in (pg_temp.id('in1'), pg_temp.id('in2'));

-- Materia A de in1 y materia B de in2, cada una con una clase publicada
insert into public.subjects (id, slug, title, instructor_id, status, position) values
  (pg_temp.id('SA'), 'p9-fisio-a', 'P9 Fisiología A', pg_temp.id('in1'), 'published', 900),
  (pg_temp.id('SB'), 'p9-fisio-b', 'P9 Fisiología B', pg_temp.id('in2'), 'published', 901);
insert into public.blocks (id, subject_id, slug, title, status, position) values
  (pg_temp.id('BA'), pg_temp.id('SA'), 'p9-bloque-a', 'P9 Bloque A', 'published', 0),
  (pg_temp.id('BB'), pg_temp.id('SB'), 'p9-bloque-b', 'P9 Bloque B', 'published', 0);
insert into public.lessons (id, block_id, title, status, position, duration_seconds) values
  (pg_temp.id('LA'), pg_temp.id('BA'), 'P9 Clase A', 'published', 0, 600),
  (pg_temp.id('LB'), pg_temp.id('BB'), 'P9 Clase B', 'published', 0, 600);
-- Accesos. st1 tiene la materia A y st2 la B, las dos con una nota que el instructor no debe leer por la tabla
select public.grant_access(pg_temp.id('st1'), 'subject', pg_temp.id('SA'), now() - interval '1 day', now() + interval '60 days', 'manual',
  null, null, pg_temp.id('adm'), 'nota-privada-f9');
select public.grant_access(pg_temp.id('st2'), 'subject', pg_temp.id('SB'), now() - interval '1 day', now() + interval '60 days', 'manual',
  null, null, pg_temp.id('adm'), 'nota-privada-f9');

-- ===================================================================== H1. access_grants
-- Una sola política de lectura, solo para authenticated, y ya no usa can_manage_grant
select pg_temp.expect(
  (select array_agg(policyname::text order by policyname) = array['access_grants_select']
     and bool_and(cmd = 'SELECT' and roles = '{authenticated}'::name[] and qual not like '%can_manage_grant%'
       and qual like '%is_admin%')
   from pg_policies where schemaname = 'public' and tablename = 'access_grants'),
  'H1. access_grants debe tener solo la política de lectura del admin');
select pg_temp.expect(
  not has_function_privilege('authenticated', 'public.can_manage_grant(text, uuid, uuid, uuid)', 'execute')
  and not has_function_privilege('anon', 'public.can_manage_grant(text, uuid, uuid, uuid)', 'execute')
  and not has_function_privilege('service_role', 'public.can_manage_grant(text, uuid, uuid, uuid)', 'execute')
  and not has_function_privilege('authenticated', 'public.access_grant_subject(text, uuid, uuid, uuid)', 'execute'),
  'H1. can_manage_grant y access_grant_subject no debe ejecutarlas nadie por la API');
-- El instructor dueño de la materia no lee accesos por la tabla, ni de lo suyo ni de lo ajeno
select pg_temp.as_user('in1');
select pg_temp.expect(
  (select count(*) from public.access_grants) = 0
  and (select count(*) from public.access_grants where user_id in (pg_temp.id('st1'), pg_temp.id('st2'))) = 0
  and (select count(*) from public.access_grants where note is not null) = 0,
  'H1. El instructor leyó accesos por la tabla');
-- Y su lista de alumnos sigue saliendo por instr_students, con el alias y sin id de cuenta ni nota
select pg_temp.expect(
  (select count(*) = 1 and bool_and(alias = 'P9 Alumno A' and subject_id = pg_temp.id('SA') and access_until > now())
   from public.instr_students(null, 100, 0))
  and (select count(*) = 0
       from public.instr_students(null, 100, 0) s, lateral jsonb_object_keys(to_jsonb(s)) k
       where k not in ('alias', 'subject_id', 'subject_title', 'access_until', 'lessons_done', 'lessons_total')),
  'H1. instr_students no devolvió a su alumno, o devolvió columnas de más');
reset role;
-- El otro instructor ve solo el suyo
select pg_temp.as_user('in2');
select pg_temp.expect(
  (select count(*) from public.access_grants) = 0
  and (select count(*) = 1 and bool_and(alias = 'P9 Alumno B') from public.instr_students(null, 100, 0)),
  'H1. El instructor ajeno leyó accesos por la tabla o no vio a su alumno');
reset role;
-- El alumno nunca leyó la tabla, y sigue viendo lo suyo con my_access
select pg_temp.as_user('st1');
select pg_temp.expect(
  (select count(*) from public.access_grants) = 0
  and (select count(*) = 1 from public.my_access()),
  'H1. El alumno leyó accesos por la tabla, o no vio lo suyo con my_access');
reset role;
-- El admin sí lee todos, con la nota
select pg_temp.as_user('adm');
select pg_temp.expect(
  (select count(*) from public.access_grants where user_id in (pg_temp.id('st1'), pg_temp.id('st2'))) = 2
  and (select count(*) from public.access_grants where note = 'nota-privada-f9') = 2,
  'H1. El admin no leyó los accesos por la tabla');
reset role;
-- anon y sin sesión
select pg_temp.as_anon();
select pg_temp.expect(pg_temp.state('select count(*) from public.access_grants') = '42501', 'H1. anon leyó accesos');
reset role;
select pg_temp.as_no_session();
select pg_temp.expect(
  (select count(*) from public.access_grants) = 0
  and pg_temp.state(format($q$select public.can_manage_grant('subject', null, null, %L)$q$, pg_temp.id('SA'))) = '42501',
  'H1. Una sesión sin usuario leyó accesos o ejecutó can_manage_grant');
reset role;
select pg_temp.as_user('in1');
select pg_temp.expect(
  pg_temp.state(format($q$select public.can_manage_grant('subject', null, null, %L)$q$, pg_temp.id('SA'))) = '42501',
  'H1. El instructor ejecutó can_manage_grant');
reset role;

-- ===================================================================== H2. admin_set_promoter
select pg_temp.as_user('st1');
select pg_temp.expect(pg_temp.state(format('select public.admin_set_promoter(%L)', pg_temp.id('pr'))) = '42501',
  'H2. Un alumno dio de alta a un promotor');
reset role;
select pg_temp.as_user('in1');
select pg_temp.expect(pg_temp.state(format('select public.admin_set_promoter(%L)', pg_temp.id('pr'))) = '42501',
  'H2. Un instructor dio de alta a un promotor');
reset role;
select pg_temp.as_anon();
select pg_temp.expect(pg_temp.state(format('select public.admin_set_promoter(%L)', pg_temp.id('pr'))) = '42501',
  'H2. anon dio de alta a un promotor');
reset role;
-- Sin usuario la compuerta contesta 28000, como las demás funciones del admin
select pg_temp.as_no_session();
select pg_temp.expect(pg_temp.state(format('select public.admin_set_promoter(%L)', pg_temp.id('pr'))) = '28000',
  'H2. Sin sesión debía recibir 28000');
reset role;
-- Un admin no se da de alta a sí mismo, y no queda ni el renglón ni la bitácora
select pg_temp.as_user('adm');
select pg_temp.expect(
  pg_temp.state(format('select public.admin_set_promoter(%L)', pg_temp.id('adm'))) = '42501'
  and pg_temp.state(format('select public.admin_set_promoter(%L, 20, 10, %L)', pg_temp.id('adm'), 'a mí mismo')) = '42501',
  'H2. Un admin se dio de alta como promotor a sí mismo');
reset role;
select pg_temp.expect(
  not exists (select 1 from public.promoters where user_id = pg_temp.id('adm'))
  and not exists (select 1 from public.promoter_log where user_id = pg_temp.id('adm')),
  'H2. El alta de uno mismo dejó un renglón de promotor o de bitácora');
-- A otra cuenta sí, con sus tasas, y las reglas de siempre siguen
select pg_temp.as_user('adm');
select public.admin_set_promoter(pg_temp.id('pr'), 20, 10, 'prueba P9');
select pg_temp.expect(
  pg_temp.state(format('select public.admin_set_promoter(%L, 31, 10)', pg_temp.id('pr'))) = '22023'
  and pg_temp.state(format('select public.admin_set_promoter(%L, 10, 15)', pg_temp.id('pr'))) = '22023'
  and pg_temp.state(format('select public.admin_set_promoter(%L)', pg_temp.id('ZZ'))) = '23503',
  'H2. Las tasas fuera de rango o la cuenta que no existe debían seguir fallando');
reset role;
select pg_temp.expect(
  (select direct_pct = 20 and second_pct = 10 and revoked_at is null and added_by = pg_temp.id('adm')
   from public.promoters where user_id = pg_temp.id('pr'))
  and (select count(*) = 1 and bool_and(action = 'add' and actor = pg_temp.id('adm'))
       from public.promoter_log where user_id = pg_temp.id('pr')),
  'H2. El alta de otra cuenta no quedó con sus tasas y su bitácora');

-- ===================================================================== H3. admin_revoke_promoter
select pg_temp.as_user('st1');
select pg_temp.expect(pg_temp.state(format('select public.admin_revoke_promoter(%L)', pg_temp.id('pr'))) = '42501',
  'H3. Un alumno dio de baja a un promotor');
reset role;
select pg_temp.as_user('in1');
select pg_temp.expect(pg_temp.state(format('select public.admin_revoke_promoter(%L)', pg_temp.id('pr'))) = '42501',
  'H3. Un instructor dio de baja a un promotor');
reset role;
select pg_temp.as_anon();
select pg_temp.expect(pg_temp.state(format('select public.admin_revoke_promoter(%L)', pg_temp.id('pr'))) = '42501',
  'H3. anon dio de baja a un promotor');
reset role;
select pg_temp.as_no_session();
select pg_temp.expect(pg_temp.state(format('select public.admin_revoke_promoter(%L)', pg_temp.id('pr'))) = '28000',
  'H3. Sin sesión debía recibir 28000');
reset role;
select pg_temp.expect(
  (select revoked_at is null from public.promoters where user_id = pg_temp.id('pr')),
  'H3. Un rechazo dio de baja al promotor');
select pg_temp.as_user('adm');
select pg_temp.expect(public.admin_revoke_promoter(pg_temp.id('pr'), 'baja de prueba P9'), 'H3. La baja debía dar verdadero');
select pg_temp.expect(not public.admin_revoke_promoter(pg_temp.id('pr')), 'H3. Una segunda baja debía dar falso');
reset role;
select pg_temp.expect(
  (select revoked_at is not null and revoked_by = pg_temp.id('adm') from public.promoters where user_id = pg_temp.id('pr'))
  and (select count(*) = 1 from public.promoter_log where user_id = pg_temp.id('pr') and action = 'revoke'),
  'H3. La baja no quedó con quién y cuándo');
-- Quitarse a uno mismo sí se permite. Se arma el renglón como dueño de la base, porque el alta propia ya no existe
insert into public.promoters (user_id, direct_pct, second_pct, added_by)
  values (pg_temp.id('adm'), 20, 10, pg_temp.id('adm'));
select pg_temp.as_user('adm');
select pg_temp.expect(public.admin_revoke_promoter(pg_temp.id('adm'), 'baja propia'),
  'H3. Un admin debía poder darse de baja a sí mismo');
reset role;
select pg_temp.expect(
  (select revoked_at is not null from public.promoters where user_id = pg_temp.id('adm')),
  'H3. La baja propia no quedó');

-- ===================================================================== H4. admin_record_commission_payout
-- Quien llama no se registra un pago a su propia cuenta. El rechazo llega antes de buscar el corte, así que sirve
-- cualquier corte. A otra cuenta el mismo corte que no existe da 22023, y eso prueba que el rechazo es solo por uno mismo
select pg_temp.as_user('adm');
select pg_temp.expect(
  pg_temp.state(format($q$select public.admin_record_commission_payout(%L, %L, 'SPEI-P9')$q$,
    pg_temp.id('CUT'), pg_temp.id('adm'))) = '42501'
  and pg_temp.state(format($q$select public.admin_record_commission_payout(%L, %L, 'SPEI-P9')$q$,
    pg_temp.id('CUT'), pg_temp.id('pr'))) = '22023',
  'H4. Un admin pudo registrarse un pago a su propia cuenta, o el rechazo no es solo por uno mismo');
reset role;
select pg_temp.as_user('st1');
select pg_temp.expect(
  pg_temp.state(format($q$select public.admin_record_commission_payout(%L, %L, 'SPEI-P9')$q$,
    pg_temp.id('CUT'), pg_temp.id('pr'))) = '42501',
  'H4. Un alumno registró un pago');
reset role;
select pg_temp.as_no_session();
select pg_temp.expect(
  pg_temp.state(format($q$select public.admin_record_commission_payout(%L, %L, 'SPEI-P9')$q$,
    pg_temp.id('CUT'), pg_temp.id('pr'))) = '28000',
  'H4. Sin sesión debía recibir 28000');
reset role;
select pg_temp.expect(
  not exists (select 1 from public.commission_ledger where promoter_id in (pg_temp.id('adm'), pg_temp.id('pr')) and kind = 'payout'),
  'H4. Quedó un pago en el libro');

-- ===================================================================== H5. admin_list_users con filtro de instructor
select pg_temp.as_user('adm');
select pg_temp.expect(
  (select count(*) = 2 and bool_and(role = 'instructor')
   from public.admin_list_users('p9-', 'instructor', 100, 0))
  and (select count(*) = 3 and bool_and(role = 'student')
       from public.admin_list_users('p9-', 'student', 100, 0))
  and (select count(*) = 1 and bool_and(role = 'admin') from public.admin_list_users('p9-', 'admin', 100, 0))
  and (select count(*) = 6 from public.admin_list_users('p9-', null, 100, 0))
  and (select count(*) = 6 from public.admin_list_users('p9-', 'superusuario', 100, 0)),
  'H5. El filtro por rol no separa a los instructores de los alumnos, o un rol desconocido dejó de ignorarse');
-- En la lista sin filtro el orden es dueño, admin, médico, instructor y alumno
select pg_temp.expect(
  (select array_agg(u.role order by u.ord)
   from public.admin_list_users('p9-', null, 100, 0)
     with ordinality as u(user_id, alias, email, role, plan, created_at, total, ord))
    = array['admin', 'instructor', 'instructor', 'student', 'student', 'student'],
  'H5. El instructor debía ir antes que el alumno en la lista');
reset role;
select pg_temp.as_user('in1');
select pg_temp.expect(pg_temp.state($q$select * from public.admin_list_users('p9-', 'instructor', 10, 0)$q$) = '42501',
  'H5. Un instructor listó usuarios');
reset role;
select pg_temp.as_no_session();
select pg_temp.expect(pg_temp.state($q$select * from public.admin_list_users('p9-', 'instructor', 10, 0)$q$) = '28000',
  'H5. Sin sesión debía recibir 28000');
reset role;
select pg_temp.as_anon();
select pg_temp.expect(pg_temp.state($q$select * from public.admin_list_users('p9-', 'instructor', 10, 0)$q$) = '42501',
  'H5. anon listó usuarios');
reset role;

-- ===================================================================== H7. requireMfa solo lo cambia el dueño
-- Hay un dueño, el que ya exista o pr si no hay ninguno
update public.user_roles set role = 'owner'
  where user_id = pg_temp.id('pr') and not exists (select 1 from public.user_roles where role = 'owner');
select set_config('f9.owner', (select user_id::text from public.user_roles where role = 'owner'), false);
insert into public.platform_settings (key, value) values ('feature_flags', '{"requireMfa": false, "otra": false}')
  on conflict (key) do update set value = public.platform_settings.value || '{"requireMfa": false, "otra": false}'::jsonb;
select pg_temp.as_user('adm');
select pg_temp.expect(
  pg_temp.state($q$update public.platform_settings set value = value || '{"requireMfa": true}' where key = 'feature_flags'$q$) = '42501',
  'H7. Un admin prendió requireMfa');
select pg_temp.expect(
  pg_temp.state($q$update public.platform_settings set value = value || '{"otra": true}' where key = 'feature_flags'$q$) = 'ok',
  'H7. Un admin no pudo guardar otra bandera sin tocar requireMfa');
reset role;
select pg_temp.expect(
  (select (value ->> 'otra')::boolean and not (value ->> 'requireMfa')::boolean from public.platform_settings where key = 'feature_flags'),
  'H7. El estado de las banderas no quedó como se esperaba');
-- El dueño la prende aunque su sesión todavía no tenga el segundo factor
select pg_temp.as_uid(current_setting('f9.owner'), 'aal1');
select pg_temp.expect(
  pg_temp.state($q$update public.platform_settings set value = value || '{"requireMfa": true}' where key = 'feature_flags'$q$) = 'ok',
  'H7. El dueño no pudo prender requireMfa');
reset role;
-- Con la bandera prendida, el admin no la apaga ni borra la fila, pero otra bandera sí. Se prueba con aal2 para que
-- siga contando como admin
select pg_temp.as_user('adm');
select pg_temp.expect(
  pg_temp.state($q$update public.platform_settings set value = value || '{"requireMfa": false}' where key = 'feature_flags'$q$) = '42501'
  and pg_temp.state($q$update public.platform_settings set value = '{"otra": true}' where key = 'feature_flags'$q$) = '42501'
  and pg_temp.state($q$delete from public.platform_settings where key = 'feature_flags'$q$) = '42501'
  and pg_temp.state($q$update public.platform_settings set value = value || '{"otra": false}' where key = 'feature_flags'$q$) = 'ok',
  'H7. Un admin apagó requireMfa, o no pudo guardar otra bandera');
reset role;
-- Sin sesión (editor SQL o llave de servicio) se permite, y el dueño también la apaga
select pg_temp.as_no_session();
select pg_temp.expect(
  pg_temp.state($q$update public.platform_settings set value = value || '{"requireMfa": false}' where key = 'feature_flags'$q$) = 'ok',
  'H7. Sin sesión no se pudo cambiar requireMfa');
reset role;
select pg_temp.as_uid(current_setting('f9.owner'));
select pg_temp.expect(
  pg_temp.state($q$update public.platform_settings set value = value || '{"requireMfa": true}' where key = 'feature_flags'$q$) = 'ok'
  and pg_temp.state($q$update public.platform_settings set value = value || '{"requireMfa": false}' where key = 'feature_flags'$q$) = 'ok',
  'H7. El dueño no pudo prender y apagar requireMfa');
reset role;
-- Como dueño de la base (sin rol de la API) también se puede, aunque queden claims de una sesión
select pg_temp.expect(
  pg_temp.state($q$update public.platform_settings set value = value || '{"requireMfa": true}' where key = 'feature_flags'$q$) = 'ok',
  'H7. Quien no entra por la API no pudo cambiar requireMfa');

-- ===================================================================== H6. Repetir la migración y permisos
\ir ../migrations/20261229000001_permissions_hardening.sql
\ir ../migrations/20261229000001_permissions_hardening.sql
select pg_temp.expect(
  (select array_agg(policyname::text) = array['access_grants_select']
   from pg_policies where schemaname = 'public' and tablename = 'access_grants')
  and not has_function_privilege('authenticated', 'public.can_manage_grant(text, uuid, uuid, uuid)', 'execute'),
  'H6. Repetir la migración cambió la política o los permisos de access_grants');
select pg_temp.as_user('in1');
select pg_temp.expect((select count(*) from public.access_grants) = 0, 'H6. Tras repetir la migración el instructor leyó accesos');
reset role;
do $$
declare
  f text;
begin
  foreach f in array array[
    'public.admin_set_promoter(uuid, numeric, numeric, text)',
    'public.admin_revoke_promoter(uuid, text)',
    'public.admin_record_commission_payout(uuid, uuid, text)'
  ] loop
    if not has_function_privilege('authenticated', f, 'execute')
       or has_function_privilege('anon', f, 'execute')
       or has_function_privilege('service_role', f, 'execute') then
      raise exception 'FALLA H6. Permisos de % distintos a los esperados', f;
    end if;
  end loop;
  if not has_function_privilege('authenticated', 'public.admin_list_users(text, text, integer, integer)', 'execute')
     or has_function_privilege('anon', 'public.admin_list_users(text, text, integer, integer)', 'execute')
     or has_function_privilege('service_role', 'public.admin_list_users(text, text, integer, integer)', 'execute') then
    raise exception 'FALLA H6. Permisos de admin_list_users distintos a los esperados';
  end if;
  for f in select p.oid::regprocedure::text from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.proname in ('admin_set_promoter', 'admin_revoke_promoter', 'admin_record_commission_payout', 'admin_list_users') loop
    if not exists (select 1 from pg_proc p where p.oid = f::regprocedure and p.prosecdef
         and exists (select 1 from unnest(p.proconfig) c where c like 'search_path=%')) then
      raise exception 'FALLA H6. % debe ser security definer con search_path fijo', f;
    end if;
  end loop;
end $$;

rollback;

\echo 'TODAS LAS PRUEBAS DEL ENDURECIMIENTO DE PERMISOS PASARON'
