-- Pruebas del registro anticipado (migración 20270101000001_course_waitlist.sql). Corre sobre la misma base que las
-- demás, con usuarios propios (prefijo w1) y dentro de una sola transacción que se deshace al final, así la bandera
-- courseWaitlist, los topes y los registros quedan como estaban. Una consulta no ve lo que escribe una función volátil
-- llamada en esa misma sentencia, así que cada alta va en una sentencia y cada comprobación en otra. Prueba
--   W1  bandera apagada. La lista sale vacía y el alta se rechaza
--   W2  bandera prendida. La lista trae solo lo que debe, con la oferta del servidor
--   W3  alta válida. Correo normalizado, oferta copiada, consentimiento, código de invitación y cuenta
--   W4  repetir el mismo correo con mayúsculas y espacios no duplica y contesta igual
--   W5  entradas inválidas y sin consentimiento. Rechazo y nada guardado
--   W6  las tablas están cerradas a la API
--   W7  funciones de admin. Alumno, anon y sin sesión rechazados. El admin lista, cuenta y da de baja
--   W8  freno de abuso. IP de cf-connecting-ip o del último salto de x-forwarded-for, agrupada por red (/24 y /48),
--       corta por huella y por total, sin guardar la IP en claro
--   W9  permisos de las funciones y de las tablas
--   W10 borrar la cuenta se lleva su registro en cascada
\set ON_ERROR_STOP on

create or replace function pg_temp.id(k text) returns uuid language plpgsql immutable as $$
declare
  v text := '{
    "adm": "a1000000-0000-0000-0000-0000000000a1",
    "st1": "a1000000-0000-0000-0000-0000000000c1"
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

-- La IP de quien llama, como la pone la puerta de enlace. Solo x-forwarded-for
create or replace function pg_temp.from_ip(ip text) returns void language plpgsql as $$
begin
  perform set_config('request.headers', jsonb_build_object('x-forwarded-for', ip)::text, true);
end $$;

-- Con las dos cabeceras, la de Cloudflare y la de la cadena de proxies
create or replace function pg_temp.from_cf(cf text, xff text) returns void language plpgsql as $$
begin
  perform set_config('request.headers',
    jsonb_build_object('cf-connecting-ip', cf, 'x-forwarded-for', xff)::text, true);
end $$;

-- La huella esperada de una red
create or replace function pg_temp.hash_of(net text) returns text language sql immutable as $$
  select encode(sha256(convert_to(net, 'UTF8')), 'hex')
$$;

-- Una alta con valores por omisión. Se pasa a pg_temp.state con format
create or replace function pg_temp.join_sql(email text, interest text default 'thesis', consent text default 'true',
  stage text default 'null', other text default 'null', slug text default 'investigacion',
  privacy text default '2026-10-22b') returns text
language sql as $$
  select format('select public.join_course_waitlist(%L, %L, %L, %L, %s, %s, %s, %L, %L)',
    slug, 'Alumno de prueba', email, interest, other, stage, consent, privacy, 'amigo-77')
$$;

create or replace function pg_temp.set_flag(on_ boolean) returns void language plpgsql as $$
begin
  insert into public.platform_settings (key, value)
    values ('feature_flags', jsonb_build_object('courseWaitlist', on_))
    on conflict (key) do update set value = public.platform_settings.value || jsonb_build_object('courseWaitlist', on_);
end $$;

begin;

-- ===================================================================== Preparación, como dueño de la base
insert into auth.users (id, email, raw_user_meta_data) values
  (pg_temp.id('adm'), 'w1-admin@x.mx', '{"alias":"W1 Admin"}'),
  (pg_temp.id('st1'), 'w1-alumno@x.mx', '{"alias":"W1 Alumno"}');
update public.user_roles set role = 'admin' where user_id = pg_temp.id('adm');
-- Topes holgados para que las pruebas de alta no choquen con el freno. W8 los baja
insert into public.platform_settings (key, value)
  values ('waitlist_limits', '{"perIpPerHour": 1000, "globalPerHour": 100000}'::jsonb)
  on conflict (key) do update set value = excluded.value;
select pg_temp.set_flag(false);

-- La fila sembrada es el curso real anunciado, con su oferta en la tabla
select pg_temp.expect(
  (select count(*) = 1 and bool_and(title = 'Investigación' and discount_pct = 15 and discount_days = 14 and is_listed
     and terms <> '' and terms !~ '[0-9]')
   from public.upcoming_courses where slug = 'investigacion'),
  'W0. Falta la fila sembrada del curso Investigación');

-- ===================================================================== W1. Bandera apagada
select pg_temp.as_anon();
select pg_temp.expect((select count(*) = 0 from public.public_upcoming_courses()),
  'W1. Con la bandera apagada la lista debía salir vacía');
select pg_temp.expect(pg_temp.state(pg_temp.join_sql('apagada@x.mx')) = 'P0002',
  'W1. Con la bandera apagada el alta debía rechazarse con P0002');
reset role;
select pg_temp.expect((select count(*) = 0 from public.course_waitlist), 'W1. Quedó un registro con la bandera apagada');
-- Una bandera en falso explícito se comporta igual que la ausente
select pg_temp.expect((select value ->> 'courseWaitlist' = 'false' from public.platform_settings where key = 'feature_flags'),
  'W1. La bandera no quedó en falso');
-- Y una bandera AUSENTE (sin la fila feature_flags) también está apagada. Sin sesión, el disparador de la bandera lo permite
delete from public.platform_settings where key = 'feature_flags';
select pg_temp.expect(not exists (select 1 from public.platform_settings where key = 'feature_flags'),
  'W1. La fila feature_flags debía haberse borrado');
select pg_temp.as_anon();
select pg_temp.expect((select count(*) = 0 from public.public_upcoming_courses()),
  'W1. Con la bandera ausente la lista debía salir vacía');
select pg_temp.expect(pg_temp.state(pg_temp.join_sql('ausente@x.mx')) = 'P0002',
  'W1. Con la bandera ausente el alta debía rechazarse con P0002');
reset role;
select pg_temp.expect((select count(*) = 0 from public.course_waitlist), 'W1. Quedó un registro con la bandera ausente');

-- ===================================================================== W2. Bandera prendida
select pg_temp.set_flag(true);
select pg_temp.as_anon();
select pg_temp.expect(
  (select count(*) = 1 and bool_and(slug = 'investigacion' and title = 'Investigación' and discount_pct = 15
     and discount_days = 14 and blurb <> '' and terms <> '')
   from public.public_upcoming_courses()),
  'W2. La lista de cursos próximos no trae lo esperado');
select pg_temp.expect(
  (select array_agg(k order by k) = array['blurb', 'discount_days', 'discount_pct', 'slug', 'terms', 'title']
   from public.public_upcoming_courses() p, jsonb_object_keys(to_jsonb(p)) k),
  'W2. La lista pública debe traer solo slug, title, blurb, discount_pct, discount_days y terms');
reset role;
-- Un curso que no se lista no sale ni admite altas
update public.upcoming_courses set is_listed = false where slug = 'investigacion';
select pg_temp.as_anon();
select pg_temp.expect((select count(*) = 0 from public.public_upcoming_courses()), 'W2. Un curso no listado salió en la lista');
select pg_temp.expect(pg_temp.state(pg_temp.join_sql('nolistado@x.mx')) = 'P0002', 'W2. Un curso no listado admitió un alta');
reset role;
update public.upcoming_courses set is_listed = true where slug = 'investigacion';
-- Otro slug no existe
select pg_temp.as_anon();
select pg_temp.expect(pg_temp.state(pg_temp.join_sql('otro@x.mx', slug => 'no-existe')) = 'P0002',
  'W2. Un slug que no existe admitió un alta');
reset role;

-- ===================================================================== W3. Alta válida
select pg_temp.as_anon();
select pg_temp.from_ip('203.0.113.7, 10.0.0.1');
select public.join_course_waitlist('investigacion', '  Ana   María  Pérez ', '  Ana.Perez@Ejemplo.MX ', 'thesis', 'no se guarda',
  'clinical', true, '2026-10-22b', 'amigo-77') as r;
reset role;
select pg_temp.expect(
  (select count(*) = 1 and bool_and(
      name = 'Ana María Pérez' and email_norm = 'ana.perez@ejemplo.mx' and interest = 'thesis'
      and interest_other is null and stage = 'clinical' and consent_at is not null and consent_at <= now()
      and privacy_version = '2026-10-22b' and user_id is null and referral_code = 'amigo-77'
      and discount_pct = 15 and discount_days = 14)
   from public.course_waitlist),
  'W3. El alta válida no quedó como se esperaba');
-- La respuesta es solo {ok: true}
select pg_temp.as_anon();
select pg_temp.expect(
  public.join_course_waitlist('investigacion', 'Beto', 'beto@ejemplo.mx', 'other', '  Para un congreso  ', null, true, '2026-10-22b', null)
    = '{"ok": true}'::jsonb,
  'W3. La respuesta del alta debía ser {ok: true}');
reset role;
select pg_temp.expect(
  (select interest = 'other' and interest_other = 'Para un congreso' and stage is null and privacy_version = '2026-10-22b'
     and referral_code is null
   from public.course_waitlist where email_norm = 'beto@ejemplo.mx'),
  'W3. El interés Otro con texto no quedó como se esperaba');
-- La oferta copiada es la del momento del registro, aunque la tabla cambie después
update public.upcoming_courses set discount_pct = 30, discount_days = 7 where slug = 'investigacion';
select pg_temp.as_anon();
select public.join_course_waitlist('investigacion', 'Carla', 'carla@ejemplo.mx', 'residency_cv', null, null, true, '2026-10-22b',
  'código raro con espacios') as r;
reset role;
select pg_temp.expect(
  (select discount_pct = 30 and discount_days = 7 and referral_code is null from public.course_waitlist where email_norm = 'carla@ejemplo.mx')
  and (select discount_pct = 15 and discount_days = 14 from public.course_waitlist where email_norm = 'ana.perez@ejemplo.mx'),
  'W3. Cada registro debe conservar la oferta de su momento y un código raro debe descartarse');
update public.upcoming_courses set discount_pct = 15, discount_days = 14 where slug = 'investigacion';
-- Con sesión se guarda la cuenta
select pg_temp.as_user('st1');
select public.join_course_waitlist('investigacion', 'Alumno W1', 'alumno-w1@ejemplo.mx', 'publish', null, 'internship', true, '2026-10-22b', null) as r;
reset role;
select pg_temp.expect(
  (select user_id = pg_temp.id('st1') from public.course_waitlist where email_norm = 'alumno-w1@ejemplo.mx'),
  'W3. El alta con sesión no guardó la cuenta');

-- ===================================================================== W3b. Semestre, universidad y especialidad
select pg_temp.as_anon();
select public.join_course_waitlist('investigacion', 'Fer', 'fer@ejemplo.mx', 'residency_cv', null, 'basic_sciences', true,
  '2026-10-22b', null, 3, '  Universidad   Autónoma de Yucatán ', 'other', '  Medicina del deporte  ') as r;
select public.join_course_waitlist('investigacion', 'Gil', 'gil@ejemplo.mx', 'personal', null, null, true, '2026-10-22b', null,
  null, '   ', 'pediatrics', 'esto no se guarda') as r;
select public.join_course_waitlist('investigacion', 'Hana', 'hana@ejemplo.mx', 'thesis', null, null, true, '2026-10-22b', null,
  12, U&'UADY\200B\202E', 'other', U&'Cardio\2066log\00EDa') as r;
select public.join_course_waitlist('investigacion', 'Ivo', 'ivo@ejemplo.mx', 'publish', null, null, true, '2026-10-22b', null,
  null, null, 'other', repeat('x', 100)) as r;
reset role;
select pg_temp.expect(
  (select semester = 3 and university = 'Universidad Autónoma de Yucatán' and specialty = 'other'
     and specialty_other = 'Medicina del deporte' from public.course_waitlist where email_norm = 'fer@ejemplo.mx')
  and (select semester is null and university is null and specialty = 'pediatrics' and specialty_other is null
     from public.course_waitlist where email_norm = 'gil@ejemplo.mx')
  and (select semester = 12 and university = 'UADY' and specialty_other = 'Cardiología'
     from public.course_waitlist where email_norm = 'hana@ejemplo.mx')
  and (select semester is null and university is null and char_length(specialty_other) = 80
     from public.course_waitlist where email_norm = 'ivo@ejemplo.mx'),
  'W3b. Semestre, universidad y especialidad no quedaron como se esperaba');
select count(*) as antes_b from public.course_waitlist \gset
select pg_temp.as_anon();
select pg_temp.expect(
  pg_temp.state($q$select public.join_course_waitlist('investigacion', 'X', 'sem@x.mx', 'thesis', null, null, true, '2026-10-22b', null, 13)$q$) = '22023'
  and pg_temp.state($q$select public.join_course_waitlist('investigacion', 'X', 'sem0@x.mx', 'thesis', null, null, true, '2026-10-22b', null, 0)$q$) = '22023'
  and pg_temp.state(format('select public.join_course_waitlist(%L, %L, %L, %L, null, null, true, %L, null, null, %L)',
    'investigacion', 'X', 'uni@x.mx', 'thesis', '2026-10-22b', repeat('u', 121))) = '22023'
  and pg_temp.state($q$select public.join_course_waitlist('investigacion', 'X', 'esp@x.mx', 'thesis', null, null, true, '2026-10-22b', null, null, null, 'astronauta')$q$) = '22023'
  and pg_temp.state($q$select public.join_course_waitlist('investigacion', 'X', 'viejo@x.mx', 'ongoing_project', null, null, true, '2026-10-22b', null)$q$) = '22023',
  'W3b. Un semestre, una universidad, una especialidad o un interés inválidos debían dar 22023');
reset role;
select count(*) as despues_b from public.course_waitlist \gset
select pg_temp.expect(:antes_b = :despues_b, 'W3b. Una entrada inválida dejó un registro');

-- ===================================================================== W4. El mismo correo no duplica
select pg_temp.as_anon();
select public.join_course_waitlist('investigacion', 'Otro nombre', '  ANA.PEREZ@EJEMPLO.MX  ', 'personal', null, 'resident', true, '2026-10-23', null) as r;
reset role;
select pg_temp.expect(
  (select count(*) = 1 and bool_and(name = 'Ana María Pérez' and interest = 'thesis' and stage = 'clinical')
   from public.course_waitlist where email_norm = 'ana.perez@ejemplo.mx'),
  'W4. Un correo repetido duplicó o cambió el registro');
select pg_temp.as_anon();
select pg_temp.expect(
  public.join_course_waitlist('investigacion', 'Ana', 'ANA.PEREZ@ejemplo.mx', 'thesis', null, null, true, '2026-10-22b', null)
    = public.join_course_waitlist('investigacion', 'Alguien nuevo', 'nuevo-w4@ejemplo.mx', 'thesis', null, null, true, '2026-10-22b', null),
  'W4. La respuesta de un correo repetido debía ser igual a la de uno nuevo');
reset role;

-- ===================================================================== W5. Entradas inválidas
select count(*) as antes from public.course_waitlist \gset
select pg_temp.as_anon();
select pg_temp.expect(pg_temp.state(pg_temp.join_sql('sin-consentimiento@x.mx', consent => 'false')) = '22023',
  'W5. Un alta sin consentimiento debía dar 22023');
select pg_temp.expect(pg_temp.state(pg_temp.join_sql('consentimiento-nulo@x.mx', consent => 'null')) = '22023',
  'W5. Un consentimiento nulo debía dar 22023');
select pg_temp.expect(pg_temp.state(pg_temp.join_sql('interes@x.mx', interest => 'dinero')) = '22023',
  'W5. Un interés fuera de la lista debía dar 22023');
select pg_temp.expect(pg_temp.state(pg_temp.join_sql('interes-nulo@x.mx', interest => '')) = '22023',
  'W5. Un interés vacío debía dar 22023');
select pg_temp.expect(pg_temp.state(pg_temp.join_sql('etapa@x.mx', stage => quote_literal('astronauta'))) = '22023',
  'W5. Una etapa fuera de la lista debía dar 22023');
select pg_temp.expect(pg_temp.state(pg_temp.join_sql('correo-sin-arroba')) = '22023', 'W5. Un correo sin arroba debía dar 22023');
select pg_temp.expect(pg_temp.state(pg_temp.join_sql('dos@@x.mx')) = '22023', 'W5. Un correo con dos arrobas debía dar 22023');
select pg_temp.expect(pg_temp.state(pg_temp.join_sql('con espacio@x.mx')) = '22023', 'W5. Un correo con espacio debía dar 22023');
select pg_temp.expect(pg_temp.state(pg_temp.join_sql('sin-punto@x')) = '22023', 'W5. Un correo sin punto en el dominio debía dar 22023');
select pg_temp.expect(pg_temp.state(pg_temp.join_sql(repeat('a', 250) || '@x.mx')) = '22023', 'W5. Un correo de más de 254 caracteres debía dar 22023');
select pg_temp.expect(
  pg_temp.state(format('select public.join_course_waitlist(%L, %L, %L, %L, null, null, true, ''2026-10-22b'', null)',
    'investigacion', '   ', 'nombre-vacio@x.mx', 'thesis')) = '22023',
  'W5. Un nombre vacío debía dar 22023');
select pg_temp.expect(
  pg_temp.state(format('select public.join_course_waitlist(%L, %L, %L, %L, null, null, true, ''2026-10-22b'', null)',
    'investigacion', repeat('n', 121), 'nombre-largo@x.mx', 'thesis')) = '22023',
  'W5. Un nombre de más de 120 caracteres debía dar 22023');
-- La versión del aviso no se acepta a ciegas
select pg_temp.expect(pg_temp.state(pg_temp.join_sql('pv1@x.mx', privacy => 'null')) = '22023', 'W5. Sin versión del aviso debía dar 22023');
select pg_temp.expect(pg_temp.state(pg_temp.join_sql('pv2@x.mx', privacy => '')) = '22023', 'W5. Una versión vacía debía dar 22023');
select pg_temp.expect(pg_temp.state(pg_temp.join_sql('pv3@x.mx', privacy => 'privacidad-test')) = '22023',
  'W5. Una versión con otra forma debía dar 22023');
select pg_temp.expect(pg_temp.state(pg_temp.join_sql('pv4@x.mx', privacy => '2026-10-22bb')) = '22023',
  'W5. Una versión con dos letras debía dar 22023');
select pg_temp.expect(pg_temp.state(pg_temp.join_sql('pv5@x.mx', privacy => '2026-10-22; drop table x')) = '22023',
  'W5. Una versión con texto extra debía dar 22023');
select pg_temp.expect(pg_temp.state(pg_temp.join_sql('pv6@x.mx', privacy => repeat('1', 21))) = '22023',
  'W5. Una versión de más de 20 caracteres debía dar 22023');
-- Un nombre hecho solo de caracteres de formato invisibles queda vacío
select pg_temp.expect(
  pg_temp.state(format('select public.join_course_waitlist(%L, %L, %L, %L, null, null, true, %L, null)',
    'investigacion', U&'\200B\202E\2066', 'invisible@x.mx', 'thesis', '2026-10-22b')) = '22023',
  'W5. Un nombre de solo caracteres de formato debía dar 22023');
reset role;
select count(*) as despues from public.course_waitlist \gset
select pg_temp.expect(:antes = :despues, 'W5. Una entrada inválida dejó un registro');
-- Los caracteres de formato invisibles se quitan del nombre y del texto de Otro
select pg_temp.as_anon();
select public.join_course_waitlist('investigacion', U&'Zo\200B\202E\2066e  Ruiz\200F', 'zoe@ejemplo.mx', 'other',
  U&'Para\200B un \202Econgreso', null, true, '2026-10-22b', null) as r;
reset role;
select pg_temp.expect(
  (select name = 'Zoe Ruiz' and interest_other = 'Para un congreso' from public.course_waitlist where email_norm = 'zoe@ejemplo.mx'),
  'W5. Los caracteres de formato invisibles debían quitarse del nombre y del texto de Otro');
-- El texto de Otro solo se guarda con interés Otro, y se recorta a 200
select pg_temp.as_anon();
select public.join_course_waitlist('investigacion', 'Dora', 'dora@ejemplo.mx', 'personal', 'esto no se guarda', null, true, '2026-10-22b', null) as r;
select public.join_course_waitlist('investigacion', 'Eva', 'eva@ejemplo.mx', 'other', repeat('x', 500), null, true, '2026-10-22b', null) as r;
reset role;
select pg_temp.expect(
  (select interest_other is null from public.course_waitlist where email_norm = 'dora@ejemplo.mx')
  and (select char_length(interest_other) = 200 from public.course_waitlist where email_norm = 'eva@ejemplo.mx'),
  'W5. El texto de Otro debía guardarse solo con interés Otro y recortarse a 200');
-- La tabla también se defiende sola. Un renglón directo con un interés inválido o un correo sin normalizar no entra
select pg_temp.expect(
  pg_temp.state($q$insert into public.course_waitlist (upcoming_course_id, name, email_norm, interest, consent_at, discount_pct, discount_days)
    select id, 'X', 'directo@x.mx', 'dinero', now(), 0, 0 from public.upcoming_courses where slug = 'investigacion'$q$) = '23514'
  and pg_temp.state($q$insert into public.course_waitlist (upcoming_course_id, name, email_norm, interest, consent_at, discount_pct, discount_days)
    select id, 'X', 'Directo@X.mx', 'thesis', now(), 0, 0 from public.upcoming_courses where slug = 'investigacion'$q$) = '23514'
  and pg_temp.state($q$insert into public.course_waitlist (upcoming_course_id, name, email_norm, interest, interest_other, consent_at, discount_pct, discount_days)
    select id, 'X', 'directo@x.mx', 'thesis', 'texto', now(), 0, 0 from public.upcoming_courses where slug = 'investigacion'$q$) = '23514'
  and pg_temp.state($q$insert into public.course_waitlist (upcoming_course_id, name, email_norm, interest, consent_at, discount_pct, discount_days)
    select id, 'X', 'directo@x.mx', 'thesis', null, 0, 0 from public.upcoming_courses where slug = 'investigacion'$q$) = '23502',
  'W5. La tabla aceptó un renglón que sus restricciones deben rechazar');

-- ===================================================================== W6. Tablas cerradas a la API
select pg_temp.expect(
  not has_table_privilege('anon', 'public.course_waitlist', 'select,insert,update,delete')
  and not has_table_privilege('authenticated', 'public.course_waitlist', 'select,insert,update,delete')
  and not has_table_privilege('service_role', 'public.course_waitlist', 'select,insert,update,delete')
  and not has_table_privilege('anon', 'public.upcoming_courses', 'select,insert,update,delete')
  and not has_table_privilege('authenticated', 'public.upcoming_courses', 'select,insert,update,delete')
  and not has_table_privilege('anon', 'public.course_waitlist_attempts', 'select,insert,update,delete')
  and not has_table_privilege('authenticated', 'public.course_waitlist_attempts', 'select,insert,update,delete'),
  'W6. Las tablas del registro anticipado no deben tener permisos para la API');
select pg_temp.expect(
  (select bool_and(c.relrowsecurity) from pg_class c where c.oid in
    ('public.course_waitlist'::regclass, 'public.upcoming_courses'::regclass, 'public.course_waitlist_attempts'::regclass))
  and not exists (select 1 from pg_policies where schemaname = 'public'
    and tablename in ('course_waitlist', 'upcoming_courses', 'course_waitlist_attempts')),
  'W6. Las tablas deben tener RLS prendida y ninguna política');
select pg_temp.as_anon();
select pg_temp.expect(pg_temp.state('select count(*) from public.course_waitlist') = '42501', 'W6. anon leyó course_waitlist');
select pg_temp.expect(pg_temp.state('select count(*) from public.upcoming_courses') = '42501', 'W6. anon leyó upcoming_courses');
select pg_temp.expect(
  pg_temp.state($q$insert into public.course_waitlist (upcoming_course_id, name, email_norm, interest, consent_at, discount_pct, discount_days)
    values (gen_random_uuid(), 'X', 'x@x.mx', 'thesis', now(), 0, 0)$q$) = '42501',
  'W6. anon insertó directo en course_waitlist');
reset role;
select pg_temp.as_user('st1');
select pg_temp.expect(pg_temp.state('select count(*) from public.course_waitlist') = '42501', 'W6. Un alumno leyó course_waitlist');
select pg_temp.expect(pg_temp.state('delete from public.course_waitlist') = '42501', 'W6. Un alumno borró de course_waitlist');
reset role;

-- ===================================================================== W7. Funciones de admin
select pg_temp.as_user('st1');
select pg_temp.expect(pg_temp.state($q$select * from public.admin_list_waitlist('investigacion', 10, 0)$q$) = '42501',
  'W7. Un alumno listó el registro anticipado');
select pg_temp.expect(pg_temp.state($q$select public.admin_waitlist_counts('investigacion')$q$) = '42501',
  'W7. Un alumno contó el registro anticipado');
select pg_temp.expect(pg_temp.state($q$select public.admin_remove_waitlist_entry(gen_random_uuid())$q$) = '42501',
  'W7. Un alumno dio de baja un registro');
reset role;
select pg_temp.as_anon();
select pg_temp.expect(pg_temp.state($q$select * from public.admin_list_waitlist('investigacion', 10, 0)$q$) = '42501',
  'W7. anon listó el registro anticipado');
select pg_temp.expect(pg_temp.state($q$select public.admin_waitlist_counts('investigacion')$q$) = '42501',
  'W7. anon contó el registro anticipado');
select pg_temp.expect(pg_temp.state($q$select public.admin_remove_waitlist_entry(gen_random_uuid())$q$) = '42501',
  'W7. anon dio de baja un registro');
reset role;
select pg_temp.as_no_session();
select pg_temp.expect(pg_temp.state($q$select * from public.admin_list_waitlist('investigacion', 10, 0)$q$) = '28000',
  'W7. Sin sesión debía recibir 28000');
reset role;

select count(*) as total from public.course_waitlist where upcoming_course_id = (select id from public.upcoming_courses where slug = 'investigacion') \gset
select pg_temp.as_user('adm');
select pg_temp.expect((select count(*) = :total from public.admin_list_waitlist('investigacion', 200, 0)),
  'W7. El admin no ve todos los registros');
select pg_temp.expect((select count(*) = 2 from public.admin_list_waitlist('investigacion', 2, 0)), 'W7. El límite de la página no se respeta');
select pg_temp.expect(
  (select count(*) = :total - 2 from public.admin_list_waitlist('investigacion', 200, 2)),
  'W7. El desplazamiento de la página no se respeta');
select pg_temp.expect(
  (select count(*) = 1 and bool_and(email = 'ana.perez@ejemplo.mx' and name = 'Ana María Pérez' and interest = 'thesis'
     and stage = 'clinical' and referral_code = 'amigo-77' and discount_pct = 15 and discount_days = 14)
   from public.admin_list_waitlist('investigacion', 200, 0) where email = 'ana.perez@ejemplo.mx'),
  'W7. La lista del admin no trae lo esperado');
select pg_temp.expect((select count(*) = 0 from public.admin_list_waitlist('no-existe', 50, 0)), 'W7. Un slug que no existe debía dar lista vacía');
select pg_temp.expect(
  (public.admin_waitlist_counts('investigacion') ->> 'total')::int = :total
  and (select sum(v::int) = :total from jsonb_each_text(public.admin_waitlist_counts('investigacion') -> 'byInterest') e(k, v))
  and (select sum(v::int) = :total from jsonb_each_text(public.admin_waitlist_counts('investigacion') -> 'byStage') e(k, v))
  and (public.admin_waitlist_counts('investigacion') -> 'byInterest' ->> 'thesis')::int
    = (select count(*) from public.admin_list_waitlist('investigacion', 200, 0) where interest = 'thesis')
  and (public.admin_waitlist_counts('investigacion') -> 'byStage' ->> 'clinical')::int
    = (select count(*) from public.admin_list_waitlist('investigacion', 200, 0) where stage = 'clinical')
  and (public.admin_waitlist_counts('investigacion') -> 'byStage' ->> 'none')::int
    = (select count(*) from public.admin_list_waitlist('investigacion', 200, 0) where stage is null),
  'W7. Los conteos por interés y etapa no cuadran con la lista');
reset role;
-- La baja
select id as victim from public.course_waitlist where email_norm = 'dora@ejemplo.mx' \gset
select pg_temp.as_user('adm');
select pg_temp.expect(public.admin_remove_waitlist_entry(:'victim'::uuid), 'W7. La baja debía dar verdadero');
select pg_temp.expect(not public.admin_remove_waitlist_entry(:'victim'::uuid), 'W7. Una segunda baja debía dar falso');
reset role;
select pg_temp.expect(not exists (select 1 from public.course_waitlist where email_norm = 'dora@ejemplo.mx'),
  'W7. La baja no borró el registro');
-- Quien se dio de baja puede volver a registrarse
select pg_temp.as_anon();
select public.join_course_waitlist('investigacion', 'Dora', 'dora@ejemplo.mx', 'personal', null, null, true, '2026-10-22b', null) as r;
reset role;
select pg_temp.expect(exists (select 1 from public.course_waitlist where email_norm = 'dora@ejemplo.mx'),
  'W7. Quien se dio de baja no pudo volver a registrarse');

-- ===================================================================== W8. Freno de abuso
-- La huella es de la RED (/24 en IPv4, /48 en IPv6), con la IP de cf-connecting-ip y, si falta, la del último salto de
-- x-forwarded-for. El primer salto lo escribe el cliente y no cuenta
update public.platform_settings set value = '{"perIpPerHour": 3, "globalPerHour": 100000}'::jsonb where key = 'waitlist_limits';
select pg_temp.as_anon();
select pg_temp.from_cf('198.51.100.9', '203.0.113.50, 10.1.1.1');
select public.join_course_waitlist('investigacion', 'F1', 'f1-w8@ejemplo.mx', 'thesis', null, null, true, '2026-10-22b', null) as r;
-- Otra IP de la misma red /24 comparte el cupo
select pg_temp.from_cf('198.51.100.77', '203.0.113.51, 10.1.1.1');
select public.join_course_waitlist('investigacion', 'F2', 'f2-w8@ejemplo.mx', 'thesis', null, null, true, '2026-10-22b', null) as r;
select pg_temp.from_cf('198.51.100.200', '203.0.113.52, 10.1.1.1');
select public.join_course_waitlist('investigacion', 'F3', 'f3-w8@ejemplo.mx', 'thesis', null, null, true, '2026-10-22b', null) as r;
-- Una alta inválida no gasta intentos
select pg_temp.state(pg_temp.join_sql('invalida-w8@x.mx', consent => 'false')) as ignorar \gset
-- Cambiar el primer salto de x-forwarded-for no da un cupo nuevo
select pg_temp.from_cf('198.51.100.1', '8.8.8.8');
select pg_temp.expect(pg_temp.state(pg_temp.join_sql('f4-w8@ejemplo.mx')) = '54000',
  'W8. La cuarta alta de la misma red debía dar 54000');
reset role;
select pg_temp.expect(not exists (select 1 from public.course_waitlist where email_norm = 'f4-w8@ejemplo.mx'),
  'W8. El alta frenada dejó un registro');
select pg_temp.expect(
  (select count(*) = 3 from public.course_waitlist_attempts where ip_hash = pg_temp.hash_of('198.51.100.0/24')),
  'W8. La huella debía ser el sha256 de la red /24 de cf-connecting-ip, con tres intentos');
select pg_temp.expect(
  not exists (select 1 from public.course_waitlist_attempts
    where ip_hash like '%198.51.100%' or ip_hash like '%10.1.1.1%' or ip_hash like '%203.0.113%'),
  'W8. Quedó una IP en claro');
select pg_temp.expect(
  not exists (select 1 from public.course_waitlist_attempts
    where ip_hash in (pg_temp.hash_of('203.0.113.0/24'), pg_temp.hash_of('8.8.8.0/24'), pg_temp.hash_of('10.1.1.0/24'))),
  'W8. Con cf-connecting-ip, x-forwarded-for no debía contar');
-- Sin cf-connecting-ip rige el ÚLTIMO salto de x-forwarded-for, no el primero que escribe el cliente
select pg_temp.as_anon();
select pg_temp.from_ip('9.9.9.9, 100.64.5.20');
select public.join_course_waitlist('investigacion', 'X1', 'x1-w8@ejemplo.mx', 'thesis', null, null, true, '2026-10-22b', null) as r;
select pg_temp.from_ip('8.8.8.8,100.64.5.99');
select public.join_course_waitlist('investigacion', 'X2', 'x2-w8@ejemplo.mx', 'thesis', null, null, true, '2026-10-22b', null) as r;
reset role;
select pg_temp.expect(
  (select count(*) = 2 from public.course_waitlist_attempts where ip_hash = pg_temp.hash_of('100.64.5.0/24'))
  and not exists (select 1 from public.course_waitlist_attempts
    where ip_hash in (pg_temp.hash_of('9.9.9.0/24'), pg_temp.hash_of('8.8.8.0/24'))),
  'W8. Sin cf-connecting-ip debía contar el último salto de x-forwarded-for');
-- La forma de la huella, directo en la ayuda. IPv4 /24, IPv6 /48, y lo que no es una IP cae en la fija
select pg_temp.from_cf('192.0.2.200', '');
select pg_temp.expect(public.course_waitlist_ip_hash() = pg_temp.hash_of('192.0.2.0/24'), 'W8. IPv4 debía agruparse en /24');
select pg_temp.from_cf('2001:db8:abcd:1234::1', '');
select pg_temp.expect(public.course_waitlist_ip_hash() = pg_temp.hash_of('2001:db8:abcd::/48'), 'W8. IPv6 debía agruparse en /48');
select pg_temp.from_cf('2001:db8:abcd:ffff::99', '');
select pg_temp.expect(public.course_waitlist_ip_hash() = pg_temp.hash_of('2001:db8:abcd::/48'),
  'W8. Dos IPv6 de la misma /48 debían compartir huella');
select pg_temp.from_cf('no-es-una-ip', '');
select pg_temp.expect(public.course_waitlist_ip_hash() = pg_temp.hash_of('sin-ip'), 'W8. Una IP ilegible debía caer en la huella fija');
-- Otra red sigue pasando
select pg_temp.as_anon();
select pg_temp.from_ip('192.0.2.55');
select public.join_course_waitlist('investigacion', 'G1', 'g1-w8@ejemplo.mx', 'thesis', null, null, true, '2026-10-22b', null) as r;
reset role;
select pg_temp.expect(exists (select 1 from public.course_waitlist where email_norm = 'g1-w8@ejemplo.mx'),
  'W8. Otra red debía poder registrarse');
-- Los intentos viejos no cuentan
update public.course_waitlist_attempts set created_at = now() - interval '61 minutes'
  where ip_hash = pg_temp.hash_of('198.51.100.0/24');
select pg_temp.as_anon();
select pg_temp.from_ip('198.51.100.9');
select pg_temp.expect(pg_temp.state(pg_temp.join_sql('f5-w8@ejemplo.mx')) = 'ok',
  'W8. Pasada una hora la red debía poder registrarse otra vez');
reset role;
-- Los intentos de más de dos días se limpian en la siguiente alta que llega al final
insert into public.course_waitlist_attempts (ip_hash, created_at) values (pg_temp.hash_of('vieja'), now() - interval '3 days');
select pg_temp.as_anon();
select pg_temp.from_ip('192.0.2.56');
select public.join_course_waitlist('investigacion', 'G2', 'g2-w8@ejemplo.mx', 'thesis', null, null, true, '2026-10-22b', null) as r;
reset role;
select pg_temp.expect(not exists (select 1 from public.course_waitlist_attempts where ip_hash = pg_temp.hash_of('vieja')),
  'W8. Un intento de hace tres días debía haberse limpiado');
-- El tope total corta aunque la red sea nueva. Con >=, llegar al tope ya corta
select count(*) as hora from public.course_waitlist_attempts where created_at > now() - interval '1 hour' \gset
update public.platform_settings set value = jsonb_build_object('perIpPerHour', 1000, 'globalPerHour', :hora) where key = 'waitlist_limits';
select pg_temp.as_anon();
select pg_temp.from_ip('203.0.113.200');
select pg_temp.expect(pg_temp.state(pg_temp.join_sql('h1-w8@ejemplo.mx')) = '54000',
  'W8. El tope total debía cortar aunque la red fuera nueva');
reset role;
select pg_temp.expect(not exists (select 1 from public.course_waitlist where email_norm = 'h1-w8@ejemplo.mx'),
  'W8. El alta frenada por el tope total dejó un registro');
-- Sin ajuste o con uno ilegible rigen los topes de respaldo, 5 por huella y 5000 en total
update public.platform_settings set value = '"texto"'::jsonb where key = 'waitlist_limits';
select pg_temp.expect((select per_ip_max = 5 and global_max = 5000 from public.course_waitlist_limits()),
  'W8. Un ajuste ilegible debía dar los topes de respaldo');
delete from public.platform_settings where key = 'waitlist_limits';
select pg_temp.expect((select per_ip_max = 5 and global_max = 5000 from public.course_waitlist_limits()),
  'W8. Sin ajuste debían regir los topes de respaldo');
-- Sin cabeceras todos comparten una huella fija
select set_config('request.headers', '', true);
select pg_temp.expect(public.course_waitlist_ip_hash() = pg_temp.hash_of('sin-ip'),
  'W8. Sin cabecera la huella debía ser la fija');

-- ===================================================================== W9. Permisos y forma de las funciones
do $$
declare
  f text;
begin
  foreach f in array array[
    'public.public_upcoming_courses()',
    'public.join_course_waitlist(text, text, text, text, text, text, boolean, text, text, integer, text, text, text)'
  ] loop
    if not has_function_privilege('anon', f, 'execute') or not has_function_privilege('authenticated', f, 'execute')
       or has_function_privilege('service_role', f, 'execute') then
      raise exception 'FALLA W9. Permisos de % distintos a los esperados', f;
    end if;
  end loop;
  foreach f in array array[
    'public.admin_list_waitlist(text, integer, integer)',
    'public.admin_waitlist_counts(text)',
    'public.admin_remove_waitlist_entry(uuid)'
  ] loop
    if not has_function_privilege('authenticated', f, 'execute') or has_function_privilege('anon', f, 'execute')
       or has_function_privilege('service_role', f, 'execute') then
      raise exception 'FALLA W9. Permisos de % distintos a los esperados', f;
    end if;
  end loop;
  foreach f in array array[
    'public.course_waitlist_enabled()', 'public.course_waitlist_limits()', 'public.course_waitlist_ip_hash()'
  ] loop
    if has_function_privilege('authenticated', f, 'execute') or has_function_privilege('anon', f, 'execute')
       or has_function_privilege('service_role', f, 'execute') then
      raise exception 'FALLA W9. La ayuda % no debe ejecutarla ningún rol de la API', f;
    end if;
  end loop;
  for f in select p.oid::regprocedure::text from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.proname in ('public_upcoming_courses', 'join_course_waitlist', 'admin_list_waitlist', 'admin_waitlist_counts',
        'admin_remove_waitlist_entry', 'course_waitlist_enabled', 'course_waitlist_limits', 'course_waitlist_ip_hash') loop
    if not exists (select 1 from pg_proc p where p.oid = f::regprocedure and p.prosecdef
         and exists (select 1 from unnest(p.proconfig) c where c like 'search_path=%')) then
      raise exception 'FALLA W9. % debe ser security definer con search_path fijo', f;
    end if;
  end loop;
end $$;

-- ===================================================================== W10. Borrar la cuenta borra su registro
select pg_temp.expect(
  (select confdeltype = 'c' from pg_constraint where conname = 'course_waitlist_user_id_fkey'
     and conrelid = 'public.course_waitlist'::regclass),
  'W10. La llave foránea de user_id debía ser on delete cascade');
select pg_temp.expect(
  exists (select 1 from public.course_waitlist where email_norm = 'alumno-w1@ejemplo.mx' and user_id = pg_temp.id('st1')),
  'W10. Faltaba el registro hecho con sesión');
select count(*) as sin_cuenta from public.course_waitlist where user_id is null \gset
select count(*) as con_otra from public.course_waitlist where user_id is not null and user_id <> pg_temp.id('st1') \gset
delete from auth.users where id = pg_temp.id('st1');
select pg_temp.expect(not exists (select 1 from public.course_waitlist where email_norm = 'alumno-w1@ejemplo.mx'),
  'W10. Borrar la cuenta debía borrar su registro');
select pg_temp.expect(
  (select count(*) = :sin_cuenta from public.course_waitlist where user_id is null)
  and (select count(*) = :con_otra from public.course_waitlist where user_id is not null),
  'W10. Borrar una cuenta no debía tocar los demás registros');

rollback;

\echo 'TODAS LAS PRUEBAS DEL REGISTRO ANTICIPADO PASARON'
