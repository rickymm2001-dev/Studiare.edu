-- Pruebas de eliminar un curso (migración 20270208000001_course_deletion.sql). Corre sobre la misma base que las demás, con
-- usuarios y catálogo propios (prefijo 8d) y dentro de una sola transacción que se deshace al final. Los precios son de prueba
-- Prueba
--   E0  sin sus requisitos la migración falla antes de crear nada y dice qué falta
--   E1  permisos de tablas y funciones. El visitante, el alumno y el instructor ajeno no pueden
--   E2  pedirlo. Motivo obligatorio, solo lo propio, una a la vez y cancelar
--   E3  lo que ve el administrador y rechazar con nota
--   E4  autorizar. Deja de venderse el curso con lo que lleva dentro y quien tenía acceso lo conserva
--   E5  una compra en espera con el curso ya no se devuelve para pagarse
--   E6  mientras está eliminado nadie cambia su estado ni lo borra
--   E7  restaurar deja todo como estaba
--   E8  eliminar directo, con el aviso al instructor, y con una solicitud en espera
--   E9  un borrador no queda aprobado por eliminarlo y restaurarlo
--   E10 la bitácora solo se agrega
--   E11 el correo nace en pausa y repetir la migración no la regresa
--   E13 si el curso cambió de instructor la solicitud ya no vale, y el aviso va a quien lo da hoy
--   E12 las órdenes, los accesos y los libros no cambian
\set ON_ERROR_STOP on

create or replace function pg_temp.id(k text) returns uuid language plpgsql immutable as $$
begin
  if not (k = any (array['adm', 'in1', 'in2', 'st1', 'st2', 'S1', 'S2', 'S3', 'B1', 'B2', 'L1', 'L2', 'PS', 'PB', 'PL', 'PO'])) then
    raise exception 'Llave de prueba desconocida %', k;
  end if;
  return ('8d' || substr(md5('course-deletion-' || k), 3))::uuid;
end $$;
create or replace function pg_temp.as_user(k text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', pg_temp.id(k)::text, 'role', 'authenticated', 'aal', 'aal2')::text, true);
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
-- El hint de la falla o, sin hint, su sqlstate. ok si no falla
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
create or replace function pg_temp.state(stmt text) returns text language plpgsql as $$
begin
  execute stmt;
  return 'ok';
exception when others then
  return sqlstate;
end $$;
create or replace function pg_temp.ask(k text, reason text default 'Ya no lo voy a dar') returns text language sql as $$
  select format('select public.instr_request_course_deletion(%L, %L)', pg_temp.id(k), reason)
$$;
create or replace function pg_temp.remove(k text, reason text default 'Se repite con otro') returns text language sql as $$
  select format('select public.admin_remove_course(%L, %L)', pg_temp.id(k), reason)
$$;
-- La solicitud en espera de un curso y el estado de un curso, leídos como dueño de la base
create or replace function pg_temp.req(k text) returns uuid language sql security definer set search_path = public, pg_temp as $$
  select id from public.course_deletion_requests where subject_id = pg_temp.id(k) and status = 'pending'
$$;
create or replace function pg_temp.st(k text) returns text language sql security definer set search_path = public, pg_temp as $$
  select status from public.subjects where id = pg_temp.id(k)
$$;
create or replace function pg_temp.can_see(k text) returns boolean language sql as $$
  select exists (select 1 from public.subjects where id = pg_temp.id(k))
$$;

begin;
-- Algunas pruebas anteriores repiten migraciones viejas, así que se parte de la versión de hoy
\ir ../migrations/20270208000001_course_deletion.sql

-- ===================================================================== E0. Los requisitos
\set migration `cat :'fixtures'/../../supabase/migrations/20270208000001_course_deletion.sql`
create temp table t_requires on commit drop as
  select substring(:'migration' from 'do \$requisitos\$.*\$requisitos\$;') as block;
-- Rompe algo, corre solo el bloque de requisitos y regresa todo. Contesta el mensaje, u ok si no falló
create or replace function pg_temp.requires(p_break text) returns text language plpgsql as $$
declare
  v_message text := 'ok';
begin
  execute p_break;
  execute (select block from t_requires);
  raise exception 'regresar' using errcode = 'P0099';
exception
  when sqlstate 'P0099' then return 'ok';
  when others then
    get stacked diagnostics v_message = message_text;
    return v_message;
end $$;
select pg_temp.expect((select block is not null from t_requires)
  and (select strpos(:'migration', 'do $requisitos$') < strpos(:'migration', 'create ')),
  'E0. Los requisitos no son lo primero que corre');
select pg_temp.expect(pg_temp.requires('select 1') = 'ok', 'E0. Falló con la base al día');
select pg_temp.expect(
  pg_temp.requires('alter function public.credit_split(bigint[], bigint, numeric, bigint, bigint) rename to credit_split_8d')
    like '%le falta public.credit_split(%', 'E0. No vio que falta 20270204000001');
select pg_temp.expect(
  pg_temp.requires('alter function public.order_incident_alert_attend(bigint, uuid) rename to attend_8d')
    like '%le falta public.order_incident_alert_attend(%', 'E0. No vio que falta 20270201000001');
select pg_temp.expect(
  pg_temp.requires('alter table public.course_checkouts rename column credits_total_mxn to credits_8d')
    like '%le falta public.course_checkouts.credits_total_mxn', 'E0. No vio que falta una columna');
select pg_temp.expect(
  pg_temp.requires($q$create or replace function public.open_course_checkout(
      p_user uuid, p_products uuid[], p_method text, p_coupon text default null, p_expected_cents bigint default null,
      p_use_credits boolean default false) returns jsonb language plpgsql as 'begin return null; end'$q$)
    like '%versión anterior a 20270204000001', 'E0. No vio que el cobro es de una versión anterior');

insert into auth.users (id, email, raw_user_meta_data)
  select pg_temp.id(k), '8d-' || k || '@x.mx', jsonb_build_object('alias', '8D ' || k)
  from unnest(array['adm', 'in1', 'in2', 'st1', 'st2']) as k;
update public.user_roles set role = 'admin' where user_id = pg_temp.id('adm');
update public.user_roles set role = 'instructor' where user_id in (pg_temp.id('in1'), pg_temp.id('in2'));
-- S1 es de in1 y está publicado, con una unidad y una clase. S2 es de in1 y está en borrador. S3 es de in2
insert into public.subjects (id, slug, title, instructor_id, status, position) values
  (pg_temp.id('S1'), '8d-uno', '8D Curso uno', pg_temp.id('in1'), 'published', 960),
  (pg_temp.id('S2'), '8d-dos', '8D Curso dos', pg_temp.id('in1'), 'draft', 961),
  (pg_temp.id('S3'), '8d-tres', '8D Curso tres', pg_temp.id('in2'), 'published', 962);
insert into public.blocks (id, subject_id, slug, title, status, position) values
  (pg_temp.id('B1'), pg_temp.id('S1'), '8d-b1', '8D Unidad', 'published', 0),
  (pg_temp.id('B2'), pg_temp.id('S3'), '8d-b2', '8D Unidad ajena', 'published', 0);
insert into public.lessons (id, block_id, title, status, position) values
  (pg_temp.id('L1'), pg_temp.id('B1'), '8D Clase', 'published', 0),
  (pg_temp.id('L2'), pg_temp.id('B2'), '8D Clase ajena', 'published', 0);
insert into public.products (id, kind, subject_id, block_id, lesson_id, access_months, visible) values
  (pg_temp.id('PS'), 'subject', pg_temp.id('S1'), null, null, 6, true),
  (pg_temp.id('PB'), 'block', null, pg_temp.id('B1'), null, 6, true),
  (pg_temp.id('PL'), 'lesson', null, null, pg_temp.id('L1'), 6, true),
  (pg_temp.id('PO'), 'subject', pg_temp.id('S3'), null, null, 6, true);
insert into public.product_prices (product_id, amount_mxn, billing)
  select pg_temp.id(k), 100, 'one_time' from unnest(array['PS', 'PB', 'PL', 'PO']) as k;
-- st1 tiene acceso a la clase y también a la unidad. Cuenta como una sola persona
select public.grant_access(pg_temp.id('st1'), 'lesson', pg_temp.id('L1'), now() - interval '1 day', now() + interval '60 days', 'migration');
select public.grant_access(pg_temp.id('st1'), 'block', pg_temp.id('B1'), now() - interval '1 day', now() + interval '60 days', 'migration');
insert into public.platform_settings (key, value) values
  ('course_cart', '{"maxItems": 10, "minChargeMxn": 10, "minLineMxn": 1}')
  on conflict (key) do update set value = excluded.value;

-- ===================================================================== E1. Permisos
select pg_temp.expect(
  (select bool_and(
      not has_function_privilege('anon', f, 'execute') and not has_function_privilege('service_role', f, 'execute')
      and has_function_privilege('authenticated', f, 'execute'))
   from unnest(array['public.instr_request_course_deletion(uuid, text)', 'public.instr_cancel_course_deletion(uuid)',
     'public.instr_course_deletions()', 'public.instr_dismiss_course_deletion_notice(bigint)',
     'public.admin_course_deletion_impact(uuid)', 'public.admin_course_deletions()',
     'public.admin_resolve_course_deletion(uuid, text, text)', 'public.admin_remove_course(uuid, text)',
     'public.admin_restore_course(uuid, text)', 'public.my_removed_courses()']) as f),
  'E1. Las funciones solo las llama una sesión');
select pg_temp.expect(
  (select bool_and(not has_function_privilege(r, f, 'execute'))
   from unnest(array['anon', 'authenticated', 'service_role']) as r,
     unnest(array['public.course_remove_core(uuid, text, uuid)', 'public.course_deletion_counts(uuid)',
       'public.course_deletion_note(text, uuid, text, uuid, uuid, text)', 'public.course_is_removed(uuid)',
       'public.course_of_product(uuid)', 'public.subjects_removed_lock()',
       'public.course_deletion_close_stale(uuid, uuid)']) as f),
  'E1. Una ayuda interna quedó abierta');
select pg_temp.expect(
  (select bool_and(not has_table_privilege(r, 'public.' || t, 'insert, update, delete, truncate'))
     and bool_and(r = 'authenticated' or not has_table_privilege(r, 'public.' || t, 'select'))
   from unnest(array['anon', 'authenticated', 'service_role']) as r,
     unnest(array['course_deletion_requests', 'course_removals', 'course_deletion_log']) as t),
  'E1. Una tabla se escribe directo o la lee un visitante');
select pg_temp.expect(
  (select bool_and(p.prosecdef and exists (select 1 from unnest(p.proconfig) c where c like 'search_path=%'))
   from pg_proc p where p.pronamespace = 'public'::regnamespace
     and p.proname in ('instr_request_course_deletion', 'instr_cancel_course_deletion', 'instr_course_deletions',
       'instr_dismiss_course_deletion_notice', 'admin_course_deletion_impact', 'admin_course_deletions',
       'admin_resolve_course_deletion', 'admin_remove_course', 'admin_restore_course', 'my_removed_courses')),
  'E1. Una función quedó sin search_path fijo');

create or replace function pg_temp.admin_calls() returns text[] language sql as $$
  select array[pg_temp.remove('S1'), 'select public.admin_course_deletions()',
    format('select public.admin_course_deletion_impact(%L)', pg_temp.id('S1')),
    format('select public.admin_resolve_course_deletion(%L, ''approve'')', pg_temp.id('S1')),
    format('select public.admin_restore_course(%L)', pg_temp.id('S1'))]
$$;
select pg_temp.as_anon();
select pg_temp.expect((select bool_and(pg_temp.state(c) = '42501')
  from unnest(pg_temp.admin_calls() || pg_temp.ask('S1') || 'select public.my_removed_courses()'::text) as c),
  'E1. Un visitante pudo llamar algo');
reset role;
select pg_temp.as_user('st1');
select pg_temp.expect((select bool_and(pg_temp.state(c) = '42501')
  from unnest(pg_temp.admin_calls() || pg_temp.ask('S1') || 'select public.instr_course_deletions()'::text) as c),
  'E1. Un alumno pudo pedir, ver o eliminar');
reset role;
select pg_temp.as_user('in1');
select pg_temp.expect((select bool_and(pg_temp.state(c) = '42501') from unnest(pg_temp.admin_calls()) as c),
  'E1. Un instructor pudo hacer lo del administrador');
reset role;
select pg_temp.as_user('in2');
select pg_temp.expect(pg_temp.hint(pg_temp.ask('S1')) = 'not_found', 'E1. Un instructor ajeno pidió eliminar el curso');
reset role;
select pg_temp.expect((select count(*) from public.course_deletion_requests) = 0
  and pg_temp.st('S1') = 'published', 'E1. Un intento sin permiso dejó algo');

-- ===================================================================== E2. Pedirlo
select pg_temp.as_user('in1');
select pg_temp.expect(pg_temp.hint(pg_temp.ask('S1', '  ')) = 'reason_required', 'E2. Sin motivo debía rechazarse');
select pg_temp.expect(pg_temp.hint(pg_temp.ask('S1', repeat('a', 501))) = 'reason_too_long', 'E2. Un motivo largo debía rechazarse');
select pg_temp.expect(pg_temp.hint(pg_temp.ask('S1')) = 'ok', 'E2. El dueño no pudo pedirlo');
select pg_temp.expect(pg_temp.hint(pg_temp.ask('S1')) = 'already_requested', 'E2. Se aceptó una segunda solicitud');
select pg_temp.expect(jsonb_array_length(public.instr_course_deletions() -> 'pending') = 1
  and (select count(*) from public.course_deletion_requests) = 0
  and (select count(*) from public.course_deletion_log) = 0, 'E2. El instructor no ve lo suyo, o lee directo una tabla');
reset role;
select pg_temp.expect(pg_temp.st('S1') = 'published', 'E2. Pedirlo no debe quitar nada');
select pg_temp.as_user('in2');
select pg_temp.expect((select count(*) from public.course_deletion_requests) = 0
  and pg_temp.hint(format('select public.instr_cancel_course_deletion(%L)', pg_temp.req('S1'))) = 'not_found',
  'E2. Un instructor ajeno vio o canceló la solicitud');
reset role;
select pg_temp.as_user('in1');
select set_config('t8d.req', pg_temp.req('S1')::text, true) is not null as solicitud;
select public.instr_cancel_course_deletion(current_setting('t8d.req')::uuid);
select pg_temp.expect(pg_temp.hint(format('select public.instr_cancel_course_deletion(%L)', current_setting('t8d.req'))) = 'not_pending',
  'E2. Se canceló dos veces');
select pg_temp.expect(pg_temp.hint(pg_temp.ask('S1')) = 'ok', 'E2. Después de cancelar se puede volver a pedir');
reset role;

-- ===================================================================== E3. Lo que ve el administrador y rechazar
select pg_temp.as_user('adm');
select pg_temp.expect((
  select x ->> 'title' = '8D Curso uno' and x ->> 'requested_by' = '8D in1' and x ->> 'reason' = 'Ya no lo voy a dar'
    and x ->> 'active_students' = '1' and x ->> 'purchases' = '0' and x ->> 'open_orders' = '0'
  from jsonb_array_elements(public.admin_course_deletions() -> 'pending') as x
  where x ->> 'subject_id' = pg_temp.id('S1')::text), 'E3. La solicitud no trae lo que el administrador necesita');
-- Con acceso a todos los cursos se cuenta aparte, y quien también tiene acceso directo no se repite. Las pruebas
-- anteriores pueden dejar cuentas con todos los cursos, así que se compara contra las que ya había
select set_config('t8d.all', public.admin_course_deletion_impact(pg_temp.id('S3')) ->> 'all_courses_students', true) is not null as antes;
reset role;
select public.grant_access(pg_temp.id(k), 'all_courses', null, now() - interval '1 day', now() + interval '60 days', 'migration')
  from unnest(array['st1', 'st2']) as k;
select pg_temp.as_user('adm');
select pg_temp.expect((select x ->> 'active_students' = '1' and (x ->> 'all_courses_students')::int = current_setting('t8d.all')::int + 1
    from public.admin_course_deletion_impact(pg_temp.id('S1')) as x)
  and (select x ->> 'active_students' = '0' and (x ->> 'all_courses_students')::int = current_setting('t8d.all')::int + 2
    from public.admin_course_deletion_impact(pg_temp.id('S3')) as x), 'E3. No contó a quien tiene todos los cursos');
reset role;
update public.access_grants set revoked_at = now(), revoke_reason = 'Prueba'
  where scope = 'all_courses' and user_id in (pg_temp.id('st1'), pg_temp.id('st2'));
select pg_temp.as_user('adm');
select pg_temp.expect(public.admin_course_deletion_impact(pg_temp.id('S3')) ->> 'all_courses_students' = current_setting('t8d.all'),
  'E3. Contó un acceso revocado');
select pg_temp.expect(pg_temp.hint(format('select public.admin_resolve_course_deletion(%L, ''reject'')', pg_temp.req('S1'))) = 'reason_required',
  'E3. Rechazar pide una nota');
select pg_temp.expect(pg_temp.hint(format('select public.admin_resolve_course_deletion(%L, ''otra'')', pg_temp.req('S1'))) = 'invalid',
  'E3. Se aceptó una decisión que no existe');
select public.admin_resolve_course_deletion(pg_temp.req('S1'), 'reject', 'Hay alumnos a la mitad');
reset role;
select pg_temp.expect(pg_temp.st('S1') = 'published' and pg_temp.req('S1') is null, 'E3. Rechazar cambió el curso');
select pg_temp.as_user('in1');
select pg_temp.expect((select x ->> 'outcome' = 'rejected' and x ->> 'note' = 'Hay alumnos a la mitad'
  from jsonb_array_elements(public.instr_course_deletions() -> 'notices') as x), 'E3. El instructor no recibió el aviso');
-- Ni por la API ni por su función sabe quién del equipo decidió
select pg_temp.expect((select count(decided_by) from public.course_deletion_requests) = 0
  and strpos(public.instr_course_deletions()::text, pg_temp.id('adm')::text) = 0
  and strpos(public.instr_course_deletions()::text, 'decided_by') = 0, 'E3. El instructor supo quién decidió');
select set_config('t8d.notice', public.instr_course_deletions() -> 'notices' -> 0 ->> 'id', true) is not null as aviso;
reset role;
select pg_temp.as_user('in2');
select pg_temp.expect(public.instr_course_deletions() -> 'notices' = '[]'::jsonb, 'E3. Otro instructor vio el aviso');
select pg_temp.expect(pg_temp.hint(format('select public.instr_dismiss_course_deletion_notice(%s)',
  current_setting('t8d.notice'))) = 'not_found', 'E3. Otro instructor marcó un aviso ajeno');
reset role;
select pg_temp.as_user('in1');
select public.instr_dismiss_course_deletion_notice(
  (public.instr_course_deletions() -> 'notices' -> 0 ->> 'id')::bigint);
select pg_temp.expect(public.instr_course_deletions() -> 'notices' = '[]'::jsonb, 'E3. El aviso leído sigue saliendo');
reset role;

-- ===================================================================== E4 y E5. Autorizar
-- st2 abre dos compras antes de que se elimine. La del carrito queda con sesión, como quien ya está en la página de pago
create or replace function pg_temp.open_for(u text, ks text[]) returns jsonb language sql as $$
  select public.open_course_checkout(pg_temp.id(u), array(select pg_temp.id(k) from unnest(ks) as k), 'card', null,
    100 * 100 * cardinality(ks))
$$;
create temp table t_before as select
  (select count(*) from public.access_grants) as grants, (select count(*) from public.commission_ledger) as commissions,
  (select count(*) from public.credit_ledger) as credits;
create temp table t_open as select pg_temp.open_for('st2', array['PB']) as r;
select pg_temp.expect((select (r ->> 'ok')::boolean from t_open), 'E5. La compra de prueba no se abrió');
update public.course_checkouts set checkout_session_id = '8d-sesion' where user_id = pg_temp.id('st2');
select pg_temp.expect((pg_temp.open_for('st2', array['PB']) ->> 'ok')::boolean, 'E5. Antes de eliminar se reusa la compra');

select pg_temp.as_user('in1');
select pg_temp.expect(pg_temp.hint(pg_temp.ask('S1')) = 'ok', 'E4. Después de un rechazo se puede volver a pedir');
reset role;
select pg_temp.as_user('adm');
select pg_temp.expect(public.admin_course_deletion_impact(pg_temp.id('S1')) ->> 'open_orders' = '1'
  and (public.admin_course_deletion_impact(pg_temp.id('S1')) ->> 'has_request')::boolean,
  'E4. El conteo no trae la compra en espera o la solicitud');
select pg_temp.expect(public.admin_resolve_course_deletion(pg_temp.req('S1'), 'approve') = 'approved', 'E4. No se autorizó');
select pg_temp.expect(pg_temp.hint(pg_temp.remove('S1')) = 'course_removed', 'E4. Se eliminó dos veces');
select pg_temp.expect((select x ->> 'status_before' = 'published' and (x ->> 'requested')::boolean and x ->> 'removed_by' = '8D adm'
  from jsonb_array_elements(public.admin_course_deletions() -> 'removed') as x
  where x ->> 'subject_id' = pg_temp.id('S1')::text), 'E4. No salió en los eliminados');
reset role;
select pg_temp.expect(pg_temp.st('S1') = 'hidden', 'E4. El curso siguió publicado');
select pg_temp.as_anon();
select pg_temp.expect(not pg_temp.can_see('S1') and pg_temp.can_see('S3')
  and not exists (select 1 from public.blocks where id = pg_temp.id('B1'))
  and not exists (select 1 from public.lessons where id = pg_temp.id('L1')), 'E4. El visitante todavía ve algo del curso');
reset role;
select pg_temp.expect(
  (select bool_and(pg_temp.open_for('st1', array[k]) ->> 'reason' = 'unavailable') from unnest(array['PS', 'PB', 'PL']) as k),
  'E4. Todavía se vende el curso, su unidad o su clase');
select pg_temp.expect(pg_temp.open_for('st2', array['PB']) ->> 'reason' = 'unavailable'
  and pg_temp.open_for('st2', array['PB']) ->> 'product_id' = pg_temp.id('PB')::text,
  'E5. La compra en espera se devolvió para pagarse');
select pg_temp.expect(pg_temp.open_for('st1', array['PO', 'PL']) ->> 'reason' = 'unavailable', 'E5. Un carrito mixto pasó');
select pg_temp.expect((pg_temp.open_for('st1', array['PO']) ->> 'ok')::boolean, 'E4. Otro curso dejó de venderse');
-- Quien ya tenía acceso lo conserva y lo ve marcado
select pg_temp.expect(public.has_access(pg_temp.id('st1'), pg_temp.id('L1')), 'E4. El alumno perdió su acceso');
select pg_temp.as_user('st1');
select pg_temp.expect((select count(*) from public.my_access() where subject_id = pg_temp.id('S1')) = 2
  and (select array_agg(x) from public.my_removed_courses() as x) = array[pg_temp.id('S1')],
  'E4. El alumno dejó de ver su curso o no sabe que ya no se vende');
reset role;
select pg_temp.as_user('st2');
select pg_temp.expect((select count(*) from public.my_removed_courses()) = 0, 'E4. Quien no lo tiene supo que se eliminó');
reset role;
select pg_temp.as_user('in1');
select pg_temp.expect(public.instr_course_deletions() -> 'notices' -> 0 ->> 'outcome' = 'approved'
  and public.instr_course_deletions() -> 'removed' -> 0 ->> 'subject_id' = pg_temp.id('S1')::text
  and pg_temp.hint(pg_temp.ask('S1')) = 'course_removed', 'E4. El instructor no ve el resultado');

-- ===================================================================== E6. El candado
select pg_temp.expect(pg_temp.hint(format('select public.instr_set_status(''subject'', %L, ''published'')', pg_temp.id('S1'))) = 'course_removed'
  and pg_temp.hint(format('update public.subjects set status = ''published'' where id = %L', pg_temp.id('S1'))) = 'course_removed',
  'E6. El instructor volvió a publicarlo');
reset role;
select pg_temp.as_user('adm');
select pg_temp.expect(pg_temp.hint(format('update public.subjects set status = ''published'' where id = %L', pg_temp.id('S1'))) = 'course_removed',
  'E6. El administrador lo publicó sin restaurarlo');
reset role;
select pg_temp.expect(pg_temp.hint(format('delete from public.subjects where id = %L', pg_temp.id('S1'))) = 'course_removed',
  'E6. Se borró un curso eliminado');
update public.subjects set description = 'Editar sí se puede' where id = pg_temp.id('S1');

-- ===================================================================== E7. Restaurar
select pg_temp.as_user('adm');
select public.admin_restore_course(pg_temp.id('S1'), 'Regresa el próximo semestre');
select pg_temp.expect(pg_temp.hint(format('select public.admin_restore_course(%L)', pg_temp.id('S1'))) = 'not_removed',
  'E7. Se restauró dos veces');
reset role;
select pg_temp.expect(pg_temp.st('S1') = 'published' and (pg_temp.open_for('st2', array['PB']) ->> 'ok')::boolean,
  'E7. El curso no regresó a la venta');
select pg_temp.as_anon();
select pg_temp.expect(pg_temp.can_see('S1') and exists (select 1 from public.lessons where id = pg_temp.id('L1')),
  'E7. El visitante no volvió a ver el curso');
reset role;
select pg_temp.as_user('st1');
select pg_temp.expect((select count(*) from public.my_removed_courses()) = 0, 'E7. El alumno lo sigue viendo como retirado');
reset role;

-- ===================================================================== E8. Eliminar directo
select pg_temp.as_user('in1');
select pg_temp.expect(pg_temp.hint(pg_temp.ask('S1')) = 'ok', 'E8. No se pudo pedir otra vez');
reset role;
select pg_temp.as_user('adm');
select pg_temp.expect(pg_temp.hint(pg_temp.remove('S1', '')) = 'reason_required', 'E8. Eliminar pide un motivo');
select pg_temp.expect(pg_temp.hint(pg_temp.remove('S1')) = 'ok' and pg_temp.hint(pg_temp.remove('S3')) = 'ok',
  'E8. El administrador no pudo eliminar directo');
select pg_temp.expect(pg_temp.hint(format('select public.admin_remove_course(%L, ''No existe'')', gen_random_uuid())) = 'not_found',
  'E8. Se eliminó un curso que no existe');
reset role;
select pg_temp.expect(pg_temp.req('S1') is null, 'E8. La solicitud en espera se quedó colgada');
select pg_temp.as_user('in2');
select pg_temp.expect((select x ->> 'outcome' = 'removed' and x ->> 'note' = 'Se repite con otro'
  from jsonb_array_elements(public.instr_course_deletions() -> 'notices') as x), 'E8. Al instructor no se le avisó');
reset role;

-- ===================================================================== E9. Un borrador
select pg_temp.as_user('adm');
select pg_temp.expect(pg_temp.hint(pg_temp.remove('S2')) = 'ok', 'E9. No se pudo eliminar un borrador');
reset role;
select pg_temp.expect(pg_temp.st('S2') = 'draft'
  and (select approved_at is null from public.subjects where id = pg_temp.id('S2')), 'E9. El borrador quedó aprobado');
select pg_temp.as_user('adm');
select public.admin_restore_course(pg_temp.id('S2'));
reset role;
select pg_temp.expect(pg_temp.st('S2') = 'draft', 'E9. El borrador no regresó como estaba');
delete from public.subjects where id = pg_temp.id('S2');

-- ===================================================================== E10. La bitácora
select pg_temp.expect(pg_temp.state('update public.course_deletion_log set note = null') = '42501'
  and pg_temp.state('delete from public.course_deletion_log') = '42501'
  and pg_temp.state('truncate public.course_deletion_log') = '42501', 'E10. La bitácora se pudo editar o borrar');
select pg_temp.expect((select array_agg(action order by id) from public.course_deletion_log where subject_id = pg_temp.id('S1'))
  = array['requested', 'canceled', 'requested', 'rejected', 'notice_seen', 'requested', 'approved', 'restored', 'requested', 'removed'],
  'E10. La bitácora no cuenta lo que pasó');
select pg_temp.as_user('adm');
select pg_temp.expect((select count(*) from public.course_deletion_log where subject_id = pg_temp.id('S1')) = 10,
  'E10. El administrador no lee la bitácora');
select pg_temp.expect(pg_temp.state('delete from public.course_deletion_log') = '42501', 'E10. El administrador borró la bitácora');
reset role;

-- ===================================================================== E11. El correo
insert into public.platform_settings (key, value) values ('email_delivery', '{"enabled":true,"paused":["course_deletion_notice"]}')
  on conflict (key) do update set value = excluded.value;
select pg_temp.expect(not exists (select 1 from public.email_outbox where kind = 'course_deletion_notice'),
  'E11. Se encoló un correo');
select pg_temp.as_user('adm');
select public.admin_restore_course(pg_temp.id('S3'));
reset role;
select pg_temp.expect(not exists (select 1 from public.email_outbox where kind = 'course_deletion_notice'),
  'E11. En pausa no debía encolarse');
update public.platform_settings set value = '{"enabled":true,"paused":[]}' where key = 'email_delivery';
\ir ../migrations/20270208000001_course_deletion.sql
select pg_temp.expect((select value -> 'paused' = '[]'::jsonb from public.platform_settings where key = 'email_delivery'),
  'E11. Repetir la migración regresó la pausa');
select pg_temp.as_user('adm');
select public.admin_remove_course(pg_temp.id('S3'), 'Con el correo prendido');
reset role;
select pg_temp.expect((select count(*) = 1 and bool_and(recipient_user = pg_temp.id('in2')
    and data = '{"outcome":"removed","title":"8D Curso tres","note":"Con el correo prendido"}'::jsonb)
  from public.email_outbox where kind = 'course_deletion_notice'), 'E11. El correo debía ir solo al instructor');
-- La primera vez el tipo nace en pausa
delete from public.email_outbox where kind = 'course_deletion_notice';
delete from public.email_kinds where kind = 'course_deletion_notice';
\ir ../migrations/20270208000001_course_deletion.sql
select pg_temp.expect(not public.email_delivery_on('course_deletion_notice'), 'E11. El tipo nuevo nació prendido');

-- ===================================================================== E13. El curso cambió de instructor
-- in2 pide eliminar S3 y luego el curso pasa a in1. Autorizar no lo elimina, y a in1 no se le avisa de algo que no pasó
select pg_temp.as_user('adm');
select public.admin_restore_course(pg_temp.id('S3'));
reset role;
select pg_temp.as_user('in2');
select pg_temp.expect(pg_temp.hint(pg_temp.ask('S3')) = 'ok', 'E13. No se pudo pedir');
reset role;
update public.subjects set instructor_id = pg_temp.id('in1') where id = pg_temp.id('S3');
select set_config('t8d.stale', pg_temp.req('S3')::text, true) is not null as solicitud;
select pg_temp.as_user('adm');
select pg_temp.expect(public.admin_resolve_course_deletion(pg_temp.req('S3'), 'approve') = 'stale',
  'E13. Se autorizó la solicitud de quien ya no da el curso');
reset role;
select pg_temp.expect(pg_temp.st('S3') = 'published' and pg_temp.req('S3') is null
  and not exists (select 1 from public.course_removals where subject_id = pg_temp.id('S3') and restored_at is null)
  and (select status = 'rejected' and decision_note like 'Se cerró sola%' from public.course_deletion_requests
    where id = current_setting('t8d.stale')::uuid), 'E13. El curso se eliminó o la solicitud no se cerró');
select pg_temp.expect((select action = 'rejected' and instructor_id = pg_temp.id('in2') from public.course_deletion_log
  where subject_id = pg_temp.id('S3') order by id desc limit 1), 'E13. No se le avisó a quien la envió');
-- Eliminar directo con otra solicitud vieja. Se cierra, el retiro no queda a petición de nadie y el aviso va a quien lo da hoy
select pg_temp.as_user('in1');
select pg_temp.expect(pg_temp.hint(pg_temp.ask('S3')) = 'ok', 'E13. El instructor nuevo no pudo pedirlo');
reset role;
update public.subjects set instructor_id = pg_temp.id('in2') where id = pg_temp.id('S3');
select pg_temp.as_user('adm');
select public.admin_remove_course(pg_temp.id('S3'), 'Cambio de plan');
reset role;
select pg_temp.expect(pg_temp.st('S3') = 'hidden' and pg_temp.req('S3') is null
  and (select request_id is null from public.course_removals where subject_id = pg_temp.id('S3') and restored_at is null),
  'E13. La solicitud vieja quedó ligada al retiro');
select pg_temp.expect((select array_agg(action || ' ' || case instructor_id when pg_temp.id('in1') then 'in1' else 'in2' end order by id)
    from (select * from public.course_deletion_log where subject_id = pg_temp.id('S3') order by id desc limit 2) g)
  = array['rejected in1', 'removed in2'], 'E13. El aviso no fue a quien da el curso hoy');

-- ===================================================================== E12. Lo que no se toca
select pg_temp.expect((select grants = (select count(*) from public.access_grants)
    and commissions = (select count(*) from public.commission_ledger) and credits = (select count(*) from public.credit_ledger)
  from t_before), 'E12. Cambió un acceso o un libro');
select pg_temp.expect((select count(*) from public.access_grants where user_id = pg_temp.id('st1') and revoked_at is null) = 2,
  'E12. Se quitó un acceso');
select pg_temp.expect((select status from public.course_checkouts where checkout_session_id = '8d-sesion') = 'pending',
  'E12. Se tocó la compra en espera');

rollback;
\echo 'TODAS LAS PRUEBAS DE ELIMINAR CURSOS PASARON'
