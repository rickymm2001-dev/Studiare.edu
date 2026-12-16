-- Pruebas de los próximos cursos desde el panel del admin (migración 20270111000004_upcoming_admin.sql). Corre sobre la
-- misma base que las demás, con usuarios propios (prefijo ba) y cursos inventados, dentro de una sola transacción que se
-- deshace al final. Una consulta no ve lo que escribe una función volátil llamada en esa misma sentencia, así que cada
-- escritura va en una sentencia y su comprobación en otra. Prueba
--   U1  permisos por rol, por sesión y las ayudas internas
--   U2  crear. El curso nace apagado, el slug sale del título y no se repite
--   U3  editar. El slug no cambia, un código viejo con guion se conserva y guardar lo mismo no es un cambio
--   U4  los rechazos, que no dejan nada a medias
--   U5  activar y apagar. Solo activo sale en la página y recibe registros
--   U6  los conteos por interés y por etapa, y la lista de registros filtrada por curso
--   U7  el código sin tope se le manda a todos, y con tope se respeta
--   U8  eliminar solo esconde. Los registros se quedan y el slug no se vuelve a usar
--   U9  la bitácora
\set ON_ERROR_STOP on

create or replace function pg_temp.id(k text) returns uuid language plpgsql immutable as $$
declare
  v text := '{"adm": "ba000000-0000-0000-0000-0000000000a1", "ins": "ba000000-0000-0000-0000-0000000000b1",
    "alu": "ba000000-0000-0000-0000-0000000000c1"}';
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

-- Un curso como lo ve el admin en su lista
create or replace function pg_temp.seen(k uuid) returns jsonb language plpgsql as $$
declare
  v jsonb;
begin
  perform pg_temp.as_user('adm');
  select to_jsonb(x) into v from public.admin_list_upcoming() x where x.id = k;
  execute 'reset role';
  return v;
end $$;

-- Un registro, como lo hace la página. Devuelve ok o el código del error
create or replace function pg_temp.joins(slug text, email text, interest text, stage text) returns text
language plpgsql as $$
declare
  v text;
begin
  perform pg_temp.as_anon();
  v := pg_temp.state(format('select public.join_course_waitlist(%L, %L, %L, %L, null, %L, true, %L, null)',
    slug, 'Persona de prueba', email, interest, stage, '2026-12-14'));
  execute 'reset role';
  return v;
end $$;

-- Si un curso sale en la página
create or replace function pg_temp.public_row(k text) returns jsonb language plpgsql as $$
declare
  v jsonb;
begin
  perform pg_temp.as_anon();
  select to_jsonb(x) into v from public.public_upcoming_courses() x where x.slug = k;
  execute 'reset role';
  return v;
end $$;

-- Los correos con el código que se encolaron para un curso
create or replace function pg_temp.queued(k uuid) returns bigint language sql as $$
  select count(*) from public.email_outbox o join public.course_waitlist w on w.id = o.recipient_waitlist
    where w.upcoming_course_id = k and o.kind = 'waitlist_early_code'
$$;

begin;

-- ===================================================================== Preparación, como dueño de la base
insert into auth.users (id, email, raw_user_meta_data) values
  (pg_temp.id('adm'), 'ba-admin@x.mx', '{"alias":"BA Admin"}'),
  (pg_temp.id('ins'), 'ba-instructor@x.mx', '{"alias":"BA Instructor"}'),
  (pg_temp.id('alu'), 'ba-alumno@x.mx', '{"alias":"BA Alumno"}');
update public.user_roles set role = 'admin' where user_id = pg_temp.id('adm');
update public.user_roles set role = 'instructor' where user_id = pg_temp.id('ins');
insert into public.platform_settings (key, value)
  values ('waitlist_limits', '{"perIpPerHour": 1000, "globalPerHour": 100000}'::jsonb)
  on conflict (key) do update set value = excluded.value;
insert into public.platform_settings (key, value)
  values ('feature_flags', '{"courseWaitlist": true}'::jsonb)
  on conflict (key) do update set value = public.platform_settings.value || '{"courseWaitlist": true}'::jsonb;
select set_config('request.headers', '{"x-forwarded-for":"203.0.113.99"}', true);
create temp table u (k text primary key, id uuid);
grant select, insert on u to authenticated;

-- ===================================================================== U1. Permisos
do $$
declare
  f text;
  c text;
  k text;
begin
  foreach f in array array['admin_list_upcoming()',
    'admin_create_upcoming(text, text, text, text, integer, integer, integer)',
    'admin_update_upcoming(uuid, text, text, text, text, integer, integer, integer)',
    'admin_set_upcoming_active(uuid, boolean)', 'admin_remove_upcoming(uuid)'] loop
    if has_function_privilege('anon', 'public.' || f, 'execute')
       or has_function_privilege('service_role', 'public.' || f, 'execute')
       or not has_function_privilege('authenticated', 'public.' || f, 'execute') then
      raise exception 'FALLA U1. Permisos de % distintos a los esperados', f;
    end if;
  end loop;
  foreach f in array array['upcoming_slug(text)',
    'upcoming_fields(text, text, text, text, integer, integer, integer, text)'] loop
    if has_function_privilege('anon', 'public.' || f, 'execute')
       or has_function_privilege('authenticated', 'public.' || f, 'execute')
       or has_function_privilege('service_role', 'public.' || f, 'execute') then
      raise exception 'FALLA U1. La API puede ejecutar la ayuda interna %', f;
    end if;
  end loop;
  foreach c in array array['select * from public.admin_list_upcoming()',
    $q$select public.admin_create_upcoming('BA Curso de intruso')$q$,
    $q$select public.admin_update_upcoming(gen_random_uuid(), 'BA Intruso', '', '', '', 0, 0, null)$q$,
    'select public.admin_set_upcoming_active(gen_random_uuid(), true)',
    'select public.admin_remove_upcoming(gen_random_uuid())'] loop
    foreach k in array array['alu', 'ins'] loop
      perform pg_temp.as_user(k);
      perform pg_temp.expect(pg_temp.state(c) = '42501', 'U1. ' || k || ' debía recibir 42501 en ' || c);
      reset role;
    end loop;
    perform pg_temp.as_no_session();
    perform pg_temp.expect(pg_temp.state(c) = '28000', 'U1. Sin sesión debía recibir 28000 en ' || c);
    reset role;
    perform pg_temp.as_anon();
    perform pg_temp.expect(pg_temp.state(c) = '42501', 'U1. anon debía recibir 42501 en ' || c);
    reset role;
  end loop;
end $$;

-- ===================================================================== U2. Crear
select pg_temp.as_user('adm');
insert into u select 'a', public.admin_create_upcoming('  BA  Curso de Anatomía Clínica (Ñandú) ', ' Solo para la prueba. ',
  'Condiciones de prueba.', ' prueba15 ', 15, 14, 2);
reset role;
select pg_temp.expect(s ->> 'slug' = 'ba-curso-de-anatomia-clinica-nandu'
  and s ->> 'title' = 'BA Curso de Anatomía Clínica (Ñandú)' and s ->> 'blurb' = 'Solo para la prueba.'
  and s ->> 'coupon_code' = 'PRUEBA15' and (s ->> 'discount_pct')::integer = 15 and (s ->> 'discount_days')::integer = 14
  and (s ->> 'code_limit')::integer = 2 and (s ->> 'codes_sent')::integer = 0 and (s ->> 'registered')::integer = 0
  and s -> 'interests' = '{}'::jsonb and s -> 'stages' = '{}'::jsonb and s -> 'active' = 'false'::jsonb,
  'U2. El curso nuevo no quedó como se esperaba. ' || coalesce(s::text, 'nada'))
  from (select pg_temp.seen((select id from u where k = 'a')) as s) x;
select pg_temp.expect(pg_temp.public_row('ba-curso-de-anatomia-clinica-nandu') is null, 'U2. Un curso nuevo debía nacer apagado');
-- El mismo título da otro slug, y uno sin letras también tiene el suyo
select pg_temp.as_user('adm');
insert into u select 'b', public.admin_create_upcoming('BA Curso de anatomía clínica ñandú');
reset role;
select pg_temp.as_user('adm');
insert into u select 'c', public.admin_create_upcoming('¿¡!?');
insert into u select 'd', public.admin_create_upcoming('BA ' || repeat('palabra ', 14));
reset role;
select pg_temp.expect(pg_temp.seen((select id from u where k = 'b')) ->> 'slug' = 'ba-curso-de-anatomia-clinica-nandu-2',
  'U2. Dos cursos con el mismo título debían tener slug distinto');
select pg_temp.expect(pg_temp.seen((select id from u where k = 'c')) ->> 'slug' ~ '^curso(-\d+)?$',
  'U2. Un título sin letras debía tener un slug');
select pg_temp.expect(s ->> 'slug' ~ '^ba(-[a-z]+)+$' and char_length(s ->> 'slug') <= 50, 'U2. El slug largo no se recortó bien')
  from (select pg_temp.seen((select id from u where k = 'd')) as s) x;
-- Cada uno va al final de la lista
select pg_temp.as_user('adm');
select pg_temp.expect((select (array_agg(x.id order by x.n))[count(*)::integer - 3:] = array[
    (select id from u where k = 'a'), (select id from u where k = 'b'), (select id from u where k = 'c'),
    (select id from u where k = 'd')]
  from public.admin_list_upcoming() with ordinality x(id, slug, title, blurb, terms, active, coupon_code, discount_pct,
    discount_days, code_limit, codes_sent, registered, interests, stages, created_at, n)), 'U2. Los nuevos debían ir al final');
reset role;

-- ===================================================================== U3. Editar
select pg_temp.as_user('adm');
select pg_temp.expect(public.admin_update_upcoming((select id from u where k = 'a'), 'BA Otro título', 'Otra descripción.',
  '', 'OTRA20', 20, 7, 3), 'U3. Editar debía decir que cambió');
select pg_temp.expect(not public.admin_update_upcoming((select id from u where k = 'a'), ' BA Otro  título', 'Otra descripción. ',
  '', 'otra20', 20, 7, 3), 'U3. Guardar lo mismo no es un cambio');
reset role;
select pg_temp.expect(s ->> 'slug' = 'ba-curso-de-anatomia-clinica-nandu' and s ->> 'title' = 'BA Otro título'
  and s ->> 'terms' = '' and s ->> 'coupon_code' = 'OTRA20' and (s ->> 'discount_pct')::integer = 20
  and (s ->> 'code_limit')::integer = 3, 'U3. La edición no quedó o cambió el slug. ' || s::text)
  from (select pg_temp.seen((select id from u where k = 'a')) as s) x;
-- Un código de antes, con guion, se puede dejar como está pero no escribir uno nuevo así
update public.upcoming_courses set early_code = 'VIEJO-DE-ANTES-2026' where id = (select id from u where k = 'b');
select pg_temp.as_user('adm');
select pg_temp.expect(public.admin_update_upcoming((select id from u where k = 'b'), 'BA Con código viejo', '', '',
  'VIEJO-DE-ANTES-2026', 10, 7, null), 'U3. Un código viejo debía poder quedarse');
select pg_temp.expect(pg_temp.state(format($q$select public.admin_update_upcoming(%L, 'BA Con código viejo', '', '',
  'NUEVO-10', 10, 7, null)$q$, (select id from u where k = 'b'))) = '22023', 'U3. Un código nuevo no lleva guion');
reset role;

-- ===================================================================== U4. Rechazos
create temp table before_bad as select count(*) as n from public.upcoming_courses;
do $$
declare
  a text;
begin
  perform pg_temp.as_user('adm');
  foreach a in array array[$q$'  ', '', '', '', 0, 0, null$q$, $q$null, '', '', '', 0, 0, null$q$,
    format($q$%L, '', '', '', 0, 0, null$q$, repeat('x', 121)), format($q$'BA Malo', %L, '', '', 0, 0, null$q$, repeat('x', 401)),
    format($q$'BA Malo', '', %L, '', 0, 0, null$q$, repeat('x', 1001)), $q$'BA Malo', '', '', 'ABC', 10, 0, null$q$,
    $q$'BA Malo', '', '', 'ABCDEFGHIJKLMNOP', 10, 0, null$q$, $q$'BA Malo', '', '', 'CON-GUION', 10, 0, null$q$,
    $q$'BA Malo', '', '', 'CÓDIGO', 10, 0, null$q$, $q$'BA Malo', '', '', '', -1, 0, null$q$, $q$'BA Malo', '', '', '', 101, 0, null$q$,
    $q$'BA Malo', '', '', '', null, 0, null$q$, $q$'BA Malo', '', '', 'CODIGO', 0, 0, null$q$,
    $q$'BA Malo', '', '', 'CODIGO', 100, 0, null$q$, $q$'BA Malo', '', '', '', 10, -1, null$q$, $q$'BA Malo', '', '', '', 10, 366, null$q$,
    $q$'BA Malo', '', '', '', 10, 7, 0$q$, $q$'BA Malo', '', '', '', 10, 7, 100001$q$] loop
    perform pg_temp.expect(pg_temp.state('select public.admin_create_upcoming(' || a || ')') = '22023',
      'U4. Se creó con ' || left(a, 80));
    perform pg_temp.expect(pg_temp.state(format('select public.admin_update_upcoming(%L, ', (select id from u where k = 'a'))
      || a || ')') = '22023', 'U4. Se editó con ' || left(a, 80));
  end loop;
  perform pg_temp.expect(
    pg_temp.state($q$select public.admin_update_upcoming(gen_random_uuid(), 'BA Nadie', '', '', '', 0, 0, null)$q$) = '22023'
    and pg_temp.state('select public.admin_set_upcoming_active(gen_random_uuid(), true)') = '22023'
    and pg_temp.state('select public.admin_remove_upcoming(gen_random_uuid())') = '22023'
    and pg_temp.state(format('select public.admin_set_upcoming_active(%L, null)', (select id from u where k = 'a'))) = '22023',
    'U4. Un curso que no existe debía rechazarse');
  reset role;
end $$;
select pg_temp.expect((select count(*) from public.upcoming_courses) = (select n from before_bad)
  and pg_temp.seen((select id from u where k = 'a')) ->> 'title' = 'BA Otro título', 'U4. Un rechazo dejó algo a medias');

-- ===================================================================== U5. Activar y apagar
select pg_temp.expect(pg_temp.joins('ba-curso-de-anatomia-clinica-nandu', 'ba-uno@ejemplo.mx', 'thesis', null) = 'P0002',
  'U5. Un curso apagado no debía recibir registros');
select pg_temp.as_user('adm');
select pg_temp.expect(public.admin_set_upcoming_active((select id from u where k = 'a'), true), 'U5. Activar debía decir que cambió');
select pg_temp.expect(not public.admin_set_upcoming_active((select id from u where k = 'a'), true), 'U5. Activar otra vez no es un cambio');
reset role;
select pg_temp.expect(r ->> 'title' = 'BA Otro título' and (r ->> 'discount_pct')::integer = 20 and not r ? 'early_code',
  'U5. El curso activo debía salir en la página sin su código')
  from (select pg_temp.public_row('ba-curso-de-anatomia-clinica-nandu') as r) x;

-- ===================================================================== U6. Conteos y lista por curso
select pg_temp.expect(pg_temp.joins('ba-curso-de-anatomia-clinica-nandu', 'ba-uno@ejemplo.mx', 'thesis', null) = 'ok', 'U6. Alta uno');
select pg_temp.expect(pg_temp.joins('ba-curso-de-anatomia-clinica-nandu', 'ba-dos@ejemplo.mx', 'thesis', 'internship') = 'ok', 'U6. Alta dos');
select pg_temp.expect(pg_temp.joins('ba-curso-de-anatomia-clinica-nandu', 'ba-tres@ejemplo.mx', 'other', '') = 'ok', 'U6. Alta tres');
select pg_temp.expect((s ->> 'registered')::integer = 3 and s -> 'interests' = '{"thesis": 2, "other": 1}'::jsonb
  and s -> 'stages' = '{"none": 2, "internship": 1}'::jsonb, 'U6. Los conteos no cuadran. ' || s::text)
  from (select pg_temp.seen((select id from u where k = 'a')) as s) x;
select pg_temp.expect((pg_temp.seen((select id from u where k = 'b')) ->> 'registered')::integer = 0,
  'U6. Los registros de un curso contaron en otro');
select pg_temp.as_user('adm');
select pg_temp.expect((select count(*) = 3 and bool_and(x.email like 'ba-%')
  from public.admin_list_waitlist('ba-curso-de-anatomia-clinica-nandu', 50, 0) x), 'U6. La lista no se filtró por curso');
select pg_temp.expect((select count(*) = 0 from public.admin_list_waitlist('ba-curso-de-anatomia-clinica-nandu-2', 50, 0)),
  'U6. Otro curso debía venir sin registros');
reset role;

-- ===================================================================== U7. El código con y sin tope
select pg_temp.expect(pg_temp.queued((select id from u where k = 'a')) = 3, 'U7. Con tope de tres debían salir tres correos');
select pg_temp.expect(pg_temp.joins('ba-curso-de-anatomia-clinica-nandu', 'ba-cuatro@ejemplo.mx', 'thesis', null) = 'ok', 'U7. Alta cuatro');
select pg_temp.expect(pg_temp.queued((select id from u where k = 'a')) = 3, 'U7. El tope no se respetó');
select pg_temp.as_user('adm');
select public.admin_update_upcoming((select id from u where k = 'a'), 'BA Otro título', 'Otra descripción.', '', 'OTRA20', 20, 7, null);
reset role;
select pg_temp.expect(pg_temp.joins('ba-curso-de-anatomia-clinica-nandu', 'ba-cinco@ejemplo.mx', 'thesis', null) = 'ok', 'U7. Alta cinco');
select pg_temp.expect(pg_temp.queued((select id from u where k = 'a')) = 4
  and (select o.data -> 'codeLimit' = 'null'::jsonb and o.data ->> 'code' = 'OTRA20' from public.email_outbox o
    join public.course_waitlist w on w.id = o.recipient_waitlist where w.email_norm = 'ba-cinco@ejemplo.mx'),
  'U7. Sin tope el código debía mandarse a todos');
-- Los usos que anuncia el correo van aparte del tope de envíos, y guardar desde el panel no los borra (20270114000001)
update public.upcoming_courses set early_code_max_uses = 7 where id = (select id from u where k = 'a');
select pg_temp.as_user('adm');
select public.admin_update_upcoming((select id from u where k = 'a'), 'BA Otro título', 'Otra descripción nueva.', '', 'OTRA20', 20, 7, null);
reset role;
select pg_temp.expect(pg_temp.joins('ba-curso-de-anatomia-clinica-nandu', 'ba-usos@ejemplo.mx', 'thesis', null) = 'ok', 'U7. Alta con usos');
select pg_temp.expect((select o.data -> 'codeLimit' = 'null'::jsonb and o.data -> 'maxUses' = '7'::jsonb from public.email_outbox o
    join public.course_waitlist w on w.id = o.recipient_waitlist where w.email_norm = 'ba-usos@ejemplo.mx'),
  'U7. El correo debía llevar los usos aparte del tope de envíos');
-- Sin código no se manda nada
select pg_temp.as_user('adm');
select public.admin_update_upcoming((select id from u where k = 'a'), 'BA Otro título', 'Otra descripción.', '', '', 20, 7, null);
reset role;
select pg_temp.expect(pg_temp.joins('ba-curso-de-anatomia-clinica-nandu', 'ba-seis@ejemplo.mx', 'thesis', null) = 'ok', 'U7. Alta seis');
select pg_temp.expect(pg_temp.queued((select id from u where k = 'a')) = 5, 'U7. Sin código no debía salir correo');

-- ===================================================================== U8. Eliminar
select pg_temp.as_user('adm');
select pg_temp.expect(public.admin_remove_upcoming((select id from u where k = 'a')), 'U8. Eliminar debía decir que cambió');
select pg_temp.expect(not public.admin_remove_upcoming((select id from u where k = 'a')), 'U8. Eliminar otra vez no es un cambio');
reset role;
select pg_temp.expect(pg_temp.seen((select id from u where k = 'a')) is null
  and pg_temp.public_row('ba-curso-de-anatomia-clinica-nandu') is null, 'U8. El curso eliminado sigue saliendo');
select pg_temp.expect(pg_temp.joins('ba-curso-de-anatomia-clinica-nandu', 'ba-siete@ejemplo.mx', 'thesis', null) = 'P0002',
  'U8. Un curso eliminado no debía recibir registros');
select pg_temp.expect((select count(*) = 7 from public.course_waitlist where upcoming_course_id = (select id from u where k = 'a'))
  and pg_temp.queued((select id from u where k = 'a')) = 5, 'U8. Eliminar borró registros o correos');
select pg_temp.as_user('adm');
select pg_temp.expect((select count(*) = 7 from public.admin_list_waitlist('ba-curso-de-anatomia-clinica-nandu', 50, 0)),
  'U8. Los registros de un curso eliminado debían seguir a la vista del admin');
select pg_temp.expect(pg_temp.state(format($q$select public.admin_update_upcoming(%L, 'BA Revive', '', '', '', 0, 0, null)$q$,
    (select id from u where k = 'a'))) = '22023'
  and pg_temp.state(format('select public.admin_set_upcoming_active(%L, true)', (select id from u where k = 'a'))) = '22023',
  'U8. Un curso eliminado no se edita ni se activa');
insert into u select 'e', public.admin_create_upcoming('BA Curso de anatomía clínica ñandú');
reset role;
select pg_temp.expect(pg_temp.seen((select id from u where k = 'e')) ->> 'slug' = 'ba-curso-de-anatomia-clinica-nandu-3',
  'U8. El slug de un curso eliminado no se vuelve a usar');
select pg_temp.expect(pg_temp.state(format('update public.upcoming_courses set is_listed = true where id = %L',
  (select id from u where k = 'a'))) = '23514', 'U8. Un curso eliminado no puede quedar a la vista');

-- ===================================================================== U9. La bitácora
select pg_temp.expect((select jsonb_object_agg(x.action, x.n) = '{"upcoming_created": 1, "upcoming_updated": 4,
    "upcoming_listed": 1, "upcoming_removed": 1}'::jsonb from (
  select a.action, count(*) as n from public.admin_course_actions a
    where a.target_id = (select id::text from u where k = 'a') and a.actor_id = pg_temp.id('adm') group by a.action) x),
  'U9. La bitácora no quedó como debía');
select pg_temp.expect((select (a.detail ->> 'registered')::integer = 7 and a.detail::text not like '%@%'
  from public.admin_course_actions a where a.target_id = (select id::text from u where k = 'a') and a.action = 'upcoming_removed'),
  'U9. La bitácora de eliminar debía decir cuántos registros se quedaron, sin correos');

rollback;

\echo 'TODAS LAS PRUEBAS DE LOS PROXIMOS CURSOS DEL PANEL PASARON'
