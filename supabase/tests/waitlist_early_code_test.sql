-- Pruebas del código de descuento del registro anticipado (migración 20270108000001_waitlist_early_code.sql). Corre
-- sobre la misma base que las demás, con un curso propio (slug prueba-codigo-c1) y dentro de una sola transacción que
-- se deshace al final, así la bandera courseWaitlist, los topes, los registros y la cola quedan como estaban. Una
-- consulta no ve lo que escribe una función volátil llamada en esa misma sentencia, así que cada alta va en una
-- sentencia y cada comprobación en otra. Prueba
--   C1  lo que deja la migración. Columnas, el tope de 50 de Investigación sin código, el tipo de correo y permisos
--   C2  sin código no cambia nada. La oferta se copia y no se encola ningún correo
--   C3  con código, cada alta nueva aparta un lugar y encola un correo al registro, sin dirección en la cola
--   C4  repetir un correo no gasta lugar ni encola otro correo
--   C5  al llenarse el tope ya no hay correo, el registro guarda oferta en cero y la lista deja de anunciar descuento
--   C6  waitlist_email_recipients devuelve la dirección del registro y nada de los demás correos
--   C7  la cola acepta exactamente un destinatario
--   C8  una baja se lleva su correo pendiente y no devuelve el lugar
--   C9  un título con arroba no rompe el alta ni deja la arroba en la cola
--   C10 con descuento en cero el código no se manda
\set ON_ERROR_STOP on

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

-- Una alta en el curso de prueba, como la hace la página
create or replace function pg_temp.join_sql(email text) returns text language sql as $$
  select format('select public.join_course_waitlist(%L, %L, %L, %L, null, null, true, %L, null)',
    'prueba-codigo-c1', 'Persona de prueba', email, 'thesis', '2026-12-14')
$$;

-- Cuántos correos del código hay en la cola para el curso de prueba
create or replace function pg_temp.queued() returns bigint language sql as $$
  select count(*) from public.email_outbox o
    join public.course_waitlist w on w.id = o.recipient_waitlist
    join public.upcoming_courses c on c.id = w.upcoming_course_id
   where c.slug = 'prueba-codigo-c1' and o.kind = 'waitlist_early_code'
$$;

create or replace function pg_temp.sent() returns integer language sql as $$
  select early_codes_sent from public.upcoming_courses where slug = 'prueba-codigo-c1'
$$;

-- ===================================================================== C1. Lo que deja la migración
select pg_temp.expect(
  (select count(*) = 3 from information_schema.columns
    where table_schema = 'public' and table_name = 'upcoming_courses'
      and column_name in ('early_code', 'early_code_limit', 'early_codes_sent'))
  and exists (select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'course_waitlist' and column_name = 'early_code_at')
  and exists (select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'email_outbox' and column_name = 'recipient_waitlist'),
  'C1. Faltan columnas de la migración');
-- db.sh repite las migraciones, y repetir 20270108000001 regresa el tope de 50 que 20270114000001 ya había quitado. Aquí se
-- parte de lo que dejó la primera y se corre la segunda, como pasó en la base real
update public.upcoming_courses set early_code_limit = 50, early_code_max_uses = null where slug = 'investigacion';
\ir ../migrations/20270114000001_waitlist_code_uses.sql
select pg_temp.expect(
  (select early_code is null and early_code_limit is null and early_code_max_uses = 50 and early_codes_sent = 0
     from public.upcoming_courses where slug = 'investigacion'),
  'C1. Investigación debía quedar sin tope de envíos, con 50 usos (20270114000001), sin código y con el contador en cero');
select pg_temp.expect(exists (select 1 from public.email_kinds where kind = 'waitlist_early_code'),
  'C1. Falta el tipo de correo waitlist_early_code');
select pg_temp.expect(
  not has_function_privilege('anon', 'public.waitlist_email_recipients(uuid[])', 'execute')
  and not has_function_privilege('authenticated', 'public.waitlist_email_recipients(uuid[])', 'execute')
  and has_function_privilege('service_role', 'public.waitlist_email_recipients(uuid[])', 'execute')
  and (select p.prosecdef and p.proacl is not null
         and not exists (select 1 from aclexplode(p.proacl) a where a.grantee = 0)
       from pg_proc p where p.oid = 'public.waitlist_email_recipients(uuid[])'::regprocedure),
  'C1. waitlist_email_recipients debe ser solo del servidor');
-- Las dos funciones que se volvieron a definir conservan sus permisos
select pg_temp.expect(
  has_function_privilege('anon', 'public.public_upcoming_courses()', 'execute')
  and has_function_privilege('anon',
    'public.join_course_waitlist(text, text, text, text, text, text, boolean, text, text, integer, text, text, text)', 'execute')
  and not has_function_privilege('service_role', 'public.public_upcoming_courses()', 'execute'),
  'C1. Las funciones públicas del registro anticipado cambiaron de permisos');
-- El código solo acepta la forma de un cupón
select pg_temp.expect(
  pg_temp.state($q$update public.upcoming_courses set early_code = 'con espacios' where slug = 'investigacion'$q$) = '23514'
  and pg_temp.state($q$update public.upcoming_courses set early_code_limit = 0 where slug = 'investigacion'$q$) = '23514',
  'C1. El código o el tope aceptaron un valor inválido');

begin;

-- ===================================================================== Preparación, como dueño de la base
insert into public.platform_settings (key, value)
  values ('waitlist_limits', '{"perIpPerHour": 1000, "globalPerHour": 100000}'::jsonb)
  on conflict (key) do update set value = excluded.value;
insert into public.platform_settings (key, value)
  values ('feature_flags', '{"courseWaitlist": true}'::jsonb)
  on conflict (key) do update set value = public.platform_settings.value || '{"courseWaitlist": true}'::jsonb;
insert into public.upcoming_courses (slug, title, blurb, sort, is_listed, discount_pct, discount_days, terms, early_code_limit)
  values ('prueba-codigo-c1', 'Curso de prueba', 'Solo para la prueba.', 999, true, 15, 14, 'Condiciones de prueba.', 2);
select set_config('request.headers', '{"x-forwarded-for":"203.0.113.77"}', true);

-- ===================================================================== C2. Sin código no cambia nada
select pg_temp.as_anon();
select pg_temp.expect(pg_temp.state(pg_temp.join_sql('antes@ejemplo.mx')) = 'ok', 'C2. El alta sin código falló');
reset role;
select pg_temp.expect(
  (select count(*) = 1 and bool_and(discount_pct = 15 and discount_days = 14 and early_code_at is null)
     from public.course_waitlist where email_norm = 'antes@ejemplo.mx'),
  'C2. Sin código, el registro debía copiar la oferta y no apartar lugar');
select pg_temp.expect(pg_temp.queued() = 0 and pg_temp.sent() = 0, 'C2. Sin código no debía encolarse ningún correo');

-- ===================================================================== C3. Con código, lugar y correo
update public.upcoming_courses set early_code = 'PRUEBA-15' where slug = 'prueba-codigo-c1';
select pg_temp.as_anon();
select pg_temp.expect(pg_temp.state(pg_temp.join_sql('uno@ejemplo.mx')) = 'ok', 'C3. La primera alta con código falló');
select pg_temp.expect(pg_temp.state(pg_temp.join_sql('dos@ejemplo.mx')) = 'ok', 'C3. La segunda alta con código falló');
reset role;
select pg_temp.expect(pg_temp.sent() = 2 and pg_temp.queued() = 2, 'C3. Debían apartarse dos lugares y encolarse dos correos');
select pg_temp.expect(
  (select count(*) = 2 and bool_and(early_code_at is not null and discount_pct = 15 and discount_days = 14)
     from public.course_waitlist where email_norm in ('uno@ejemplo.mx', 'dos@ejemplo.mx')),
  'C3. Los registros con lugar debían guardar la oferta y la fecha del código');
select pg_temp.expect(
  (select count(*) = 2 and bool_and(
      o.recipient_user is null and o.recipient_role is null and o.status = 'queued'
      and o.dedupe_key = 'waitlist_early_code:' || w.id::text
      and o.data = jsonb_build_object('title', 'Curso de prueba', 'slug', 'prueba-codigo-c1', 'code', 'PRUEBA-15',
        'discountPct', 15, 'codeLimit', 2, 'maxUses', null)
      and strpos(o.data::text, '@') = 0 and strpos(o.data::text, 'Persona de prueba') = 0)
     from public.email_outbox o join public.course_waitlist w on w.id = o.recipient_waitlist
    where w.email_norm in ('uno@ejemplo.mx', 'dos@ejemplo.mx')),
  'C3. El correo encolado no quedó como se esperaba, o lleva la dirección o el nombre');
-- La respuesta sigue siendo solo {ok: true}, alcance o no
select pg_temp.as_anon();
select pg_temp.expect(
  public.join_course_waitlist('prueba-codigo-c1', 'Persona de prueba', 'uno@ejemplo.mx', 'thesis', null, null, true,
    '2026-12-14', null) = '{"ok": true}'::jsonb,
  'C3. La respuesta debía ser solo {ok: true}');
reset role;

-- ===================================================================== C4. Repetir no gasta lugar
select pg_temp.as_anon();
select pg_temp.expect(pg_temp.state(pg_temp.join_sql('  UNO@Ejemplo.MX ')) = 'ok', 'C4. Repetir el correo falló');
reset role;
select pg_temp.expect(pg_temp.sent() = 2 and pg_temp.queued() = 2, 'C4. Repetir un correo gastó un lugar o encoló otro correo');
select pg_temp.expect(
  (select count(*) = 1 from public.course_waitlist where email_norm = 'uno@ejemplo.mx'),
  'C4. Repetir un correo duplicó el registro');

-- ===================================================================== C5. Tope lleno
select pg_temp.as_anon();
select pg_temp.expect(pg_temp.state(pg_temp.join_sql('tres@ejemplo.mx')) = 'ok', 'C5. El alta después del tope falló');
reset role;
select pg_temp.expect(pg_temp.sent() = 2 and pg_temp.queued() = 2, 'C5. Después del tope no debía apartarse lugar ni encolarse correo');
select pg_temp.expect(
  (select count(*) = 1 and bool_and(early_code_at is null and discount_pct = 0 and discount_days = 0)
     from public.course_waitlist where email_norm = 'tres@ejemplo.mx'),
  'C5. A quien no alcanzó lugar no se le debía guardar la oferta');
select pg_temp.as_anon();
select pg_temp.expect(
  (select count(*) = 1 and bool_and(discount_pct = 0 and discount_days = 0 and terms = 'Condiciones de prueba.')
     from public.public_upcoming_courses() where slug = 'prueba-codigo-c1'),
  'C5. Con el tope lleno la lista debía dejar de anunciar el descuento');
select pg_temp.expect(
  (select array_agg(k order by k) = array['blurb', 'discount_days', 'discount_pct', 'slug', 'terms', 'title']
     from public.public_upcoming_courses() p, jsonb_object_keys(to_jsonb(p)) k where p.slug = 'prueba-codigo-c1'),
  'C5. La lista pública no debe traer el código ni los contadores');
reset role;
-- Con lugares otra vez, la lista vuelve a anunciarlo
update public.upcoming_courses set early_code_limit = 5 where slug = 'prueba-codigo-c1';
select pg_temp.as_anon();
select pg_temp.expect(
  (select discount_pct = 15 and discount_days = 14 from public.public_upcoming_courses() where slug = 'prueba-codigo-c1'),
  'C5. Con lugares libres la lista debía anunciar el descuento');
reset role;

-- ===================================================================== C6. A quién va cada correo
insert into public.email_outbox (id, recipient_user, recipient_role, kind, dedupe_key, data) values
  ('c1000000-0000-0000-0000-0000000000e1', null, 'team', 'invoice_requested', 'c6-equipo', '{"amountMxn":149}');
create temp table c6 as
  select r.id, r.emails from public.waitlist_email_recipients(
    (select array_agg(o.id) from public.email_outbox o
      where o.recipient_waitlist is not null or o.id = 'c1000000-0000-0000-0000-0000000000e1')
    || gen_random_uuid()) r;
select pg_temp.expect(
  (select count(*) = 2 from c6)
  and (select array_agg(e order by e) = array['dos@ejemplo.mx', 'uno@ejemplo.mx'] from c6, unnest(c6.emails) e)
  and not exists (select 1 from c6 where id = 'c1000000-0000-0000-0000-0000000000e1'),
  'C6. waitlist_email_recipients debía devolver solo los dos registros, con su dirección');
select pg_temp.expect(
  (select count(*) from public.waitlist_email_recipients(null)) = 0
  and (select count(*) from public.waitlist_email_recipients('{}')) = 0,
  'C6. Sin ids no debía devolver nada');
select pg_temp.as_anon();
select pg_temp.expect(
  pg_temp.state('select * from public.waitlist_email_recipients(array[gen_random_uuid()])') = '42501',
  'C6. anon pudo llamar waitlist_email_recipients');
reset role;

-- ===================================================================== C7. Exactamente un destinatario
select pg_temp.expect(
  pg_temp.state($q$insert into public.email_outbox (kind, dedupe_key, data)
    values ('waitlist_early_code', 'c7-nadie', '{}')$q$) = '23514',
  'C7. La cola aceptó un correo sin destinatario');
select pg_temp.expect(
  pg_temp.state($q$insert into public.email_outbox (recipient_role, recipient_waitlist, kind, dedupe_key, data)
    select 'team', w.id, 'waitlist_early_code', 'c7-dos', '{}'::jsonb
      from public.course_waitlist w where w.email_norm = 'uno@ejemplo.mx'$q$) = '23514',
  'C7. La cola aceptó un correo con dos destinatarios');
select pg_temp.expect(
  pg_temp.state($q$insert into public.email_outbox (recipient_waitlist, kind, dedupe_key, data)
    select w.id, 'waitlist_early_code', 'c7-arroba', '{"title":"a@b.mx"}'::jsonb
      from public.course_waitlist w where w.email_norm = 'uno@ejemplo.mx'$q$) = '23514',
  'C7. La cola aceptó una dirección en los datos');

-- ===================================================================== C8. La baja
delete from public.course_waitlist where email_norm = 'dos@ejemplo.mx';
select pg_temp.expect(pg_temp.queued() = 1, 'C8. La baja debía llevarse su correo pendiente');
select pg_temp.expect(pg_temp.sent() = 2, 'C8. La baja no debía devolver el lugar');
-- Si vuelve a registrarse gasta un lugar nuevo, porque el contador solo sube
select pg_temp.as_anon();
select pg_temp.expect(pg_temp.state(pg_temp.join_sql('dos@ejemplo.mx')) = 'ok', 'C8. Volver a registrarse falló');
reset role;
select pg_temp.expect(pg_temp.sent() = 3 and pg_temp.queued() = 2, 'C8. Volver a registrarse debía apartar un lugar nuevo');

-- ===================================================================== C9. Título con arroba
update public.upcoming_courses set title = 'Curso @ de prueba' where slug = 'prueba-codigo-c1';
select pg_temp.as_anon();
select pg_temp.expect(pg_temp.state(pg_temp.join_sql('cuatro@ejemplo.mx')) = 'ok', 'C9. Un título con arroba rompió el alta');
reset role;
select pg_temp.expect(
  (select o.data ->> 'title' = 'Curso  de prueba'
     from public.email_outbox o join public.course_waitlist w on w.id = o.recipient_waitlist
    where w.email_norm = 'cuatro@ejemplo.mx'),
  'C9. El título debía viajar sin la arroba');
select pg_temp.expect(pg_temp.sent() = 4, 'C9. El alta debía apartar su lugar');

-- ===================================================================== C10. Descuento en cero
update public.upcoming_courses set discount_pct = 0, discount_days = 0 where slug = 'prueba-codigo-c1';
select pg_temp.as_anon();
select pg_temp.expect(pg_temp.state(pg_temp.join_sql('cinco@ejemplo.mx')) = 'ok', 'C10. El alta sin descuento falló');
reset role;
select pg_temp.expect(
  pg_temp.sent() = 4
  and (select early_code_at is null and discount_pct = 0 from public.course_waitlist where email_norm = 'cinco@ejemplo.mx')
  and not exists (select 1 from public.email_outbox o join public.course_waitlist w on w.id = o.recipient_waitlist
                   where w.email_norm = 'cinco@ejemplo.mx'),
  'C10. Sin descuento no debía apartarse lugar ni mandarse el código');

rollback;

\echo 'TODAS LAS PRUEBAS DEL CODIGO DEL REGISTRO ANTICIPADO PASARON'
