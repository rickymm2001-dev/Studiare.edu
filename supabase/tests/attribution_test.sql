-- Pruebas de la atribución de E1 (migración 20261218000001_attribution.sql). Corre sobre la misma base que las
-- demás, con usuarios propios (prefijo e1). Prueba
--   E1  permisos de tablas y funciones
--   E2  herencia en tres niveles y las tasas que ve E2
--   E3  primer enlace para siempre, sin enlace, token propio e inválido, y quien invita se creó antes
--   E4  el alumno no ve su promotor por ninguna vía y el admin sí
--   E5  user_attribution no se edita ni se borra, y la bitácora y los promotores tampoco
--   E6  un promotor dado de baja ya no es raíz de los nuevos, y quien se vuelve promotor en la cadena
--   E7  la ventana del alta y los alumnos migrados
--   E8  borrar la cuenta borra su fila
-- Una consulta no ve lo que escribe una función volátil en la misma sentencia, así que se escribe y se lee aparte
\set ON_ERROR_STOP on

create or replace function pg_temp.id(k text) returns uuid language plpgsql immutable as $$
declare
  v text := '{
    "adm": "e1000000-0000-0000-0000-000000000001", "p": "e1000000-0000-0000-0000-000000000002",
    "z": "e1000000-0000-0000-0000-000000000003", "a": "e1000000-0000-0000-0000-000000000004",
    "b": "e1000000-0000-0000-0000-000000000005", "c": "e1000000-0000-0000-0000-000000000006",
    "d": "e1000000-0000-0000-0000-000000000007", "q": "e1000000-0000-0000-0000-000000000008",
    "r": "e1000000-0000-0000-0000-000000000009", "w": "e1000000-0000-0000-0000-00000000000a",
    "v": "e1000000-0000-0000-0000-00000000000b", "u": "e1000000-0000-0000-0000-00000000000c",
    "s": "e1000000-0000-0000-0000-00000000000d", "own": "e1000000-0000-0000-0000-00000000000e",
    "i1": "e1000000-0000-0000-0000-00000000000f", "i2": "e1000000-0000-0000-0000-000000000010",
    "m": "e1000000-0000-0000-0000-000000000011", "e": "e1000000-0000-0000-0000-000000000012",
    "f": "e1000000-0000-0000-0000-000000000013", "l": "e1000000-0000-0000-0000-000000000014",
    "g": "e1000000-0000-0000-0000-000000000015", "l2": "e1000000-0000-0000-0000-000000000016",
    "sd": "e1000000-0000-0000-0000-000000000017", "mg": "e1000000-0000-0000-0000-000000000018",
    "su": "e1000000-0000-0000-0000-000000000019", "l3": "e1000000-0000-0000-0000-00000000001a",
    "g2": "e1000000-0000-0000-0000-00000000001b", "pe": "e1000000-0000-0000-0000-00000000001c"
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

create or replace function pg_temp.as_service() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  execute 'set local role service_role';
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

-- ===================================================================== Preparación, como dueño de la base
-- Quien invita se crea antes que quien llega. Todos los que reclaman están dentro de las 24 horas del alta, menos
-- l y l2
insert into auth.users (id, email, raw_user_meta_data, created_at) values
  (pg_temp.id('adm'), 'e1-admin@x.mx', '{"alias":"E1 Admin"}', now() - interval '200 hours'),
  (pg_temp.id('p'), 'e1-promotor@x.mx', '{"alias":"E1 Promotor"}', now() - interval '100 hours'),
  (pg_temp.id('z'), 'e1-promotor-baja@x.mx', '{"alias":"E1 Promotor baja"}', now() - interval '100 hours'),
  (pg_temp.id('a'), 'e1-a@x.mx', '{"alias":"E1 A"}', now() - interval '23 hours'),
  (pg_temp.id('b'), 'e1-b@x.mx', '{"alias":"E1 B"}', now() - interval '22 hours 30 minutes'),
  (pg_temp.id('c'), 'e1-c@x.mx', '{"alias":"E1 C"}', now() - interval '22 hours'),
  (pg_temp.id('d'), 'e1-d@x.mx', '{"alias":"E1 D"}', now() - interval '21 hours'),
  (pg_temp.id('q'), 'e1-q@x.mx', '{"alias":"E1 Q"}', now() - interval '20 hours'),
  (pg_temp.id('r'), 'e1-r@x.mx', '{"alias":"E1 R"}', now() - interval '19 hours'),
  (pg_temp.id('w'), 'e1-w@x.mx', '{"alias":"E1 W"}', now() - interval '18 hours'),
  (pg_temp.id('v'), 'e1-v@x.mx', '{"alias":"E1 V"}', now() - interval '17 hours'),
  (pg_temp.id('u'), 'e1-u@x.mx', '{"alias":"E1 U"}', now() - interval '16 hours'),
  (pg_temp.id('s'), 'e1-s@x.mx', '{"alias":"E1 S"}', now() - interval '15 hours'),
  (pg_temp.id('own'), 'e1-own@x.mx', '{"alias":"E1 Own"}', now() - interval '14 hours'),
  (pg_temp.id('i1'), 'e1-i1@x.mx', '{"alias":"E1 I1"}', now() - interval '13 hours'),
  (pg_temp.id('i2'), 'e1-i2@x.mx', '{"alias":"E1 I2"}', now() - interval '12 hours'),
  (pg_temp.id('m'), 'e1-m@x.mx', '{"alias":"E1 M"}', now() - interval '11 hours'),
  (pg_temp.id('e'), 'e1-e@x.mx', '{"alias":"E1 E"}', now() - interval '10 hours'),
  (pg_temp.id('f'), 'e1-f@x.mx', '{"alias":"E1 F"}', now() - interval '9 hours'),
  (pg_temp.id('l'), 'e1-l@x.mx', '{"alias":"E1 L"}', now() - interval '30 hours'),
  (pg_temp.id('l2'), 'e1-l2@x.mx', '{"alias":"E1 L2"}', now() - interval '31 hours'),
  (pg_temp.id('g'), 'e1-g@x.mx', '{"alias":"E1 G"}', now() - interval '8 hours'),
  (pg_temp.id('sd'), 'e1-sd@x.mx', '{"alias":"E1 SD"}', now() - interval '7 hours'),
  (pg_temp.id('mg'), 'e1-mg@x.mx', '{"alias":"E1 MG"}', now() - interval '6 hours'),
  (pg_temp.id('su'), 'e1-su@x.mx', '{"alias":"E1 SU"}', now() - interval '5 hours'),
  (pg_temp.id('pe'), 'e1-pe@x.mx', '{"alias":"E1 PE"}', now() - interval '4 hours'),
  (pg_temp.id('l3'), 'e1-l3@x.mx', '{"alias":"E1 L3"}', now() - interval '40 hours');
update public.user_roles set role = 'admin' where user_id = pg_temp.id('adm');

-- ===================================================================== E1. Permisos
select pg_temp.expect(
  not has_table_privilege('authenticated', 'public.user_attribution', 'insert,update,delete,truncate')
  and not has_table_privilege('service_role', 'public.user_attribution', 'insert,update,delete,truncate')
  and not has_table_privilege('anon', 'public.user_attribution', 'select')
  and not has_table_privilege('authenticated', 'public.promoters', 'insert,update,delete')
  and not has_table_privilege('authenticated', 'public.referral_links', 'insert,update,delete')
  and not has_table_privilege('authenticated', 'public.promoter_log', 'insert,update,delete')
  and not has_table_privilege('anon', 'public.promoters', 'select')
  and not has_table_privilege('anon', 'public.referral_links', 'select'),
  'E1. Las tablas de atribución no deben poder escribirse por la API ni leerse sin sesión');
select pg_temp.expect(
  (select bool_and(relrowsecurity) from pg_class where oid in ('public.referral_links'::regclass,
    'public.promoters'::regclass, 'public.promoter_log'::regclass, 'public.user_attribution'::regclass)),
  'E1. Las tablas de atribución deben tener seguridad por fila');
select pg_temp.expect(
  has_function_privilege('authenticated', 'public.claim_attribution(text)', 'execute')
  and not has_function_privilege('anon', 'public.claim_attribution(text)', 'execute')
  and not has_function_privilege('service_role', 'public.claim_attribution(text)', 'execute')
  and has_function_privilege('authenticated', 'public.my_referral_link()', 'execute')
  and not has_function_privilege('anon', 'public.my_referral_link()', 'execute')
  and has_function_privilege('service_role', 'public.order_attribution(uuid)', 'execute')
  and not has_function_privilege('authenticated', 'public.order_attribution(uuid)', 'execute')
  and not has_function_privilege('anon', 'public.order_attribution(uuid)', 'execute')
  and has_function_privilege('service_role', 'public.mark_arrived_alone(uuid, text)', 'execute')
  and not has_function_privilege('authenticated', 'public.mark_arrived_alone(uuid, text)', 'execute')
  and has_function_privilege('authenticated', 'public.admin_set_promoter(uuid, numeric, numeric, text)', 'execute')
  and not has_function_privilege('anon', 'public.admin_set_promoter(uuid, numeric, numeric, text)', 'execute')
  and has_function_privilege('authenticated', 'public.admin_list_attribution(integer, integer, uuid)', 'execute')
  and not has_function_privilege('anon', 'public.admin_list_attribution(integer, integer, uuid)', 'execute')
  and not has_function_privilege('authenticated', 'public.attribution_root_for(uuid)', 'execute')
  and not has_function_privilege('authenticated', 'public.is_active_promoter(uuid)', 'execute')
  and not has_function_privilege('authenticated', 'public.write_arrived_alone(uuid, text)', 'execute'),
  'E1. Permisos de las funciones de atribución');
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
      and p.proname in ('my_referral_link', 'claim_attribution', 'order_attribution', 'mark_arrived_alone',
        'admin_set_promoter', 'admin_revoke_promoter', 'admin_list_promoters', 'admin_list_attribution',
        'is_active_promoter', 'attribution_root_for', 'write_arrived_alone', 'user_attribution_guard',
        'promoters_guard', 'attribution_no_truncate', 'attribution_email_hash', 'attribution_tombstone_on_delete', 'attribution_in_window',
        'attribution_has_purchases')
  loop
    n := n + 1;
    if r.proacl is null or exists (select 1 from aclexplode(r.proacl) a where a.grantee = 0) then
      raise exception 'FALLA E1. public puede ejecutar %', r.f;
    end if;
    if not r.prosecdef or not r.pinned then
      raise exception 'FALLA E1. % no es security definer con search_path fijo', r.f;
    end if;
  end loop;
  if n <> 18 then raise exception 'FALLA E1. Se esperaban 18 funciones y hay %', n; end if;
end $$;

-- La llave y las lápidas no las toca nadie por la API
select pg_temp.expect(
  not has_table_privilege('authenticated', 'public.attribution_secret', 'select,insert,update,delete')
  and not has_table_privilege('service_role', 'public.attribution_secret', 'select,insert,update,delete')
  and not has_table_privilege('anon', 'public.attribution_secret', 'select')
  and not has_table_privilege('authenticated', 'public.attribution_tombstones', 'select,insert,update,delete')
  and not has_table_privilege('service_role', 'public.attribution_tombstones', 'select,insert,update,delete')
  and not has_table_privilege('anon', 'public.attribution_tombstones', 'select'),
  'E1. La llave y las lápidas no deben tener permisos para la API');
select pg_temp.expect((select count(*) = 1 and bool_and(octet_length(key) >= 32) from public.attribution_secret),
  'E1. Debía haber una sola llave de al menos 32 bytes');
-- Repetir la migración no regenera la llave
select encode(key, 'hex') as k0 from public.attribution_secret \gset
\ir ../migrations/20261218000001_attribution.sql
-- Repetir la migración vuelve a dejar las funciones del admin como las definió la de atribución. El endurecimiento de
-- permisos (20261229000001) las redefine, así que se vuelve a correr para que las pruebas siguientes las vean como llegan
\ir ../migrations/20261229000001_permissions_hardening.sql
-- Y order_attribution con sus dos niveles la define 20270111000003
\ir ../migrations/20270111000003_commission_balance_payout.sql
select pg_temp.expect((select count(*) = 1 and bool_and(encode(key, 'hex') = :'k0') from public.attribution_secret),
  'E1. Repetir la migración regeneró la llave');

-- ===================================================================== E2. Herencia en tres niveles
-- Solo el admin da de alta a un promotor
begin;
select pg_temp.as_user('a');
select pg_temp.expect(pg_temp.state(format('select public.admin_set_promoter(%L)', pg_temp.id('p'))) = '42501',
  'E2. Un alumno dio de alta a un promotor');
commit;
begin;
select pg_temp.as_user('adm');
select public.admin_set_promoter(pg_temp.id('p'), null, null, 'alta de prueba');
select public.admin_set_promoter(pg_temp.id('z'));
commit;
select pg_temp.expect(
  (select direct_pct = 20 and second_pct = 10 and revoked_at is null and added_by = pg_temp.id('adm')
   from public.promoters where user_id = pg_temp.id('p')),
  'E2. El promotor debía quedar con 20 y 10 por ciento, y con quién lo dio de alta');
select pg_temp.expect(
  (select count(*) = 1 and bool_and(action = 'add' and actor = pg_temp.id('adm'))
   from public.promoter_log where user_id = pg_temp.id('p')),
  'E2. La bitácora debía tener el alta con su autor');

-- P pide su enlace. Es el mismo cada vez y empieza en cero
begin;
select pg_temp.as_user('p');
select public.claim_attribution(null) as r_p0 \gset
select public.my_referral_link() ->> 'token' as tp \gset
select pg_temp.expect(:'tp' ~ '^[0-9a-f]{32}$' and public.my_referral_link() ->> 'token' = :'tp'
  and (public.my_referral_link() ->> 'registered')::int = 0, 'E2. El enlace de P debía ser estable y empezar en cero');
commit;
select pg_temp.expect(
  (select count(*) = 1 from public.referral_links where user_id = pg_temp.id('p') and token = :'tp'),
  'E2. Debía haber un enlace de P');

-- A llega con el enlace del promotor
begin;
select pg_temp.as_user('a');
select public.claim_attribution(:'tp') as r_a \gset
select public.my_referral_link() ->> 'token' as ta \gset
commit;
select pg_temp.expect(:'r_a' = 'linked', 'E2. A debía quedar atribuida');
select pg_temp.expect(
  (select source = 'link' and inviter_id = pg_temp.id('p') and root_promoter_id = pg_temp.id('p')
   from public.user_attribution where user_id = pg_temp.id('a')),
  'E2. A debía venir de P con P de raíz');

-- B llega con el enlace de A, que es alumna. Hereda la raíz de A
begin;
select pg_temp.as_user('b');
select public.claim_attribution(:'ta') as r_b \gset
select public.my_referral_link() ->> 'token' as tb \gset
commit;
select pg_temp.expect(:'r_b' = 'linked', 'E2. B debía quedar atribuida');
select pg_temp.expect(
  (select inviter_id = pg_temp.id('a') and root_promoter_id = pg_temp.id('p')
   from public.user_attribution where user_id = pg_temp.id('b')),
  'E2. B debía venir de A con P de raíz heredada');

-- C llega con el enlace de B. Tercer nivel, misma raíz
begin;
select pg_temp.as_user('c');
select public.claim_attribution(:'tb') as r_c \gset
commit;
select pg_temp.expect(:'r_c' = 'linked', 'E2. C debía quedar atribuida');
select pg_temp.expect(
  (select inviter_id = pg_temp.id('b') and root_promoter_id = pg_temp.id('p')
   from public.user_attribution where user_id = pg_temp.id('c')),
  'E2. C debía venir de B con P de raíz heredada en el tercer nivel');

-- Lo que ve E2. Invitado directo, de segundo nivel, más abajo (sin comisión desde 20270111000003) y sin atribución
begin;
select pg_temp.as_service();
select pg_temp.expect(
  (select source = 'link' and level = 'direct' and root_promoter_id = pg_temp.id('p') and root_active
     and direct_pct = 20 and second_pct = 10 and inviter_id = pg_temp.id('p')
   from public.order_attribution(pg_temp.id('a'))),
  'E2. A debía ser invitada directa con las tasas del promotor');
select pg_temp.expect(
  (select level = 'second' and root_promoter_id = pg_temp.id('p') and inviter_id = pg_temp.id('a')
   from public.order_attribution(pg_temp.id('b'))),
  'E2. B debía ser de segundo nivel');
select pg_temp.expect(
  (select level = 'none' and root_promoter_id = pg_temp.id('p') and inviter_id = pg_temp.id('b')
   from public.order_attribution(pg_temp.id('c'))),
  'E2. C está más abajo del segundo nivel y no debía dar comisión, aunque conserva su promotor raíz');
select pg_temp.expect(
  (select count(*) = 1 and bool_and(source = 'alone' and level = 'none' and root_promoter_id is null
     and inviter_id is null and not root_active)
   from public.order_attribution(pg_temp.id('d'))),
  'E2. Quien no tiene fila debía salir como llegó solo, sin promotor');
commit;

-- Cuántos se registraron con el enlace de cada quien. Solo el número
begin;
select pg_temp.as_user('a');
select pg_temp.expect((public.my_referral_link() ->> 'registered')::int = 1, 'E2. A debía tener uno registrado');
select pg_temp.expect(
  (select array_agg(k order by k) from jsonb_object_keys(public.my_referral_link()) k) = array['registered', 'token'],
  'E2. my_referral_link solo debía dar el token y el número');
commit;

-- Cambiar las tasas queda en la bitácora y no toca lo ya atribuido
begin;
select pg_temp.as_user('adm');
select public.admin_set_promoter(pg_temp.id('p'), 25, 12, 'cambio de tasas');
commit;
select pg_temp.expect(
  (select direct_pct = 25 and second_pct = 12 from public.promoters where user_id = pg_temp.id('p'))
  and (select count(*) = 2 and bool_or(action = 'update') from public.promoter_log where user_id = pg_temp.id('p')),
  'E2. El cambio de tasas debía quedar y registrarse');
begin;
select pg_temp.as_user('adm');
select pg_temp.expect(
  pg_temp.state(format('select public.admin_set_promoter(%L, 101, 10)', pg_temp.id('p'))) = '22023',
  'E2. Una tasa de 101 por ciento debía fallar');
commit;

-- Topes de las tasas. Directo hasta 30, segundo nivel hasta 20 y nunca más que el directo
begin;
select pg_temp.as_user('adm');
select pg_temp.expect(pg_temp.state(format('select public.admin_set_promoter(%L, 31, 10)', pg_temp.id('p'))) = '22023', 'E2. Directo de 31 debía fallar');
select pg_temp.expect(pg_temp.state(format('select public.admin_set_promoter(%L, 30, 21)', pg_temp.id('p'))) = '22023', 'E2. Segundo de 21 debía fallar');
select pg_temp.expect(pg_temp.state(format('select public.admin_set_promoter(%L, 10, 15)', pg_temp.id('p'))) = '22023', 'E2. Segundo mayor que el directo debía fallar');
select pg_temp.expect(pg_temp.state(format('select public.admin_set_promoter(%L, null, 30)', pg_temp.id('p'))) = '22023', 'E2. Segundo de 30 con directo de 25 debía fallar');
commit;
select pg_temp.expect(
  pg_temp.state(format('update public.promoters set second_pct = 25 where user_id = %L', pg_temp.id('p'))) = '23514',
  'E2. La tabla debía negar un segundo nivel de 25');
select pg_temp.expect(
  pg_temp.state(format('update public.promoters set direct_pct = 5 where user_id = %L', pg_temp.id('p'))) = '23514',
  'E2. La tabla debía negar un directo menor que el segundo nivel');
select pg_temp.expect(pg_temp.state('truncate public.promoters') = '42501', 'E2. promoters se vació');

-- ===================================================================== E3. Primer enlace para siempre
-- D llega sin enlace
begin;
select pg_temp.as_user('d');
select public.claim_attribution(null) as r_d \gset
select public.claim_attribution(:'tp') as r_d2 \gset
commit;
select pg_temp.expect(:'r_d' = 'alone' and :'r_d2' = 'already', 'E3. D debía quedar sola y no poder cambiar después');
select pg_temp.expect(
  (select source = 'alone' and reason = 'no_link' and inviter_id is null and root_promoter_id is null
   from public.user_attribution where user_id = pg_temp.id('d')),
  'E3. D debía llegar sola por no traer enlace');

-- A ya tenía a P. Otro enlace después no cambia nada
begin;
select pg_temp.as_user('a');
select public.claim_attribution(:'tb') as r_a2 \gset
commit;
select pg_temp.expect(:'r_a2' = 'already', 'E3. A no debía cambiar de enlace');
select pg_temp.expect(
  (select inviter_id = pg_temp.id('p') from public.user_attribution where user_id = pg_temp.id('a')),
  'E3. A debía seguir con P');

-- El propio token no atribuye
-- Sin fila dentro de la ventana no hay token, solo claim_first. Con la fila, el propio enlace ya no atribuye
begin;
select pg_temp.as_user('own');
select pg_temp.expect(public.my_referral_link() = '{"claim_first": true}'::jsonb, 'E3. Sin fila no debía entregar el token');
select public.claim_attribution(null) as r_own0 \gset
select public.my_referral_link() ->> 'token' as town \gset
select public.claim_attribution(:'town') as r_own \gset
commit;
select pg_temp.expect(:'r_own0' = 'alone' and :'r_own' = 'already', 'E3. El propio enlace no debía atribuir');
select pg_temp.expect(
  (select source = 'alone' and reason = 'no_link' from public.user_attribution where user_id = pg_temp.id('own')),
  'E3. Quien reclama sin enlace debía llegar solo');

-- Un token inválido no atribuye, ni mal escrito ni con la forma correcta
begin;
select pg_temp.as_user('i1');
select public.claim_attribution('no-es-un-token') as r_i1 \gset
commit;
begin;
select pg_temp.as_user('i2');
select public.claim_attribution('0123456789abcdef0123456789abcdef') as r_i2 \gset
commit;
select pg_temp.expect(:'r_i1' = 'invalid' and :'r_i2' = 'invalid', 'E3. Un token inválido no debía atribuir');
select pg_temp.expect(
  (select count(*) = 2 and bool_and(source = 'alone' and reason = 'invalid_link' and root_promoter_id is null)
   from public.user_attribution where user_id in (pg_temp.id('i1'), pg_temp.id('i2'))),
  'E3. Un token inválido debía dejar la fila de llegó solo');

-- Quien invita debe haberse creado antes. E se creó antes que F, así que F no puede invitar a E
begin;
select pg_temp.as_user('f');
select public.claim_attribution(null) as r_f0 \gset
select public.my_referral_link() ->> 'token' as tf \gset
commit;
begin;
select pg_temp.as_user('e');
select public.claim_attribution(:'tf') as r_e \gset
commit;
select pg_temp.expect(:'r_e' = 'invalid', 'E3. Un enlace de alguien creado después no debía atribuir');

-- Sin sesión no se reclama
begin;
select pg_temp.as_no_session();
select pg_temp.expect(pg_temp.state('select public.claim_attribution(null)') = '28000', 'E3. Sin sesión no se reclama');
commit;
begin;
select pg_temp.as_anon();
select pg_temp.expect(pg_temp.state('select public.claim_attribution(null)') = '42501', 'E3. Un anónimo no reclama');
select pg_temp.expect(pg_temp.state('select public.my_referral_link()') = '42501', 'E3. Un anónimo no pide enlace');
commit;

-- ===================================================================== E4. El alumno no ve su promotor
begin;
select pg_temp.as_user('a');
select pg_temp.expect((select count(*) from public.user_attribution) = 0, 'E4. Un alumno leyó user_attribution');
select pg_temp.expect((select count(*) from public.promoters) = 0, 'E4. Un alumno leyó promoters');
select pg_temp.expect((select count(*) from public.referral_links) = 0, 'E4. Un alumno leyó referral_links');
select pg_temp.expect((select count(*) from public.promoter_log) = 0, 'E4. Un alumno leyó promoter_log');
select pg_temp.expect(pg_temp.state(format('select * from public.order_attribution(%L)', pg_temp.id('a'))) = '42501',
  'E4. Un alumno llamó a order_attribution');
select pg_temp.expect(pg_temp.state(format('select public.attribution_root_for(%L)', pg_temp.id('p'))) = '42501',
  'E4. Un alumno llamó a attribution_root_for');
select pg_temp.expect(pg_temp.state('select * from public.admin_list_attribution()') = '42501',
  'E4. Un alumno llamó a admin_list_attribution');
select pg_temp.expect(pg_temp.state('select * from public.admin_list_promoters()') = '42501',
  'E4. Un alumno llamó a admin_list_promoters');
select pg_temp.expect(pg_temp.state(format('select public.admin_revoke_promoter(%L)', pg_temp.id('p'))) = '42501',
  'E4. Un alumno dio de baja a un promotor');
select pg_temp.expect(pg_temp.state(format('select public.mark_arrived_alone(%L)', pg_temp.id('a'))) = '42501',
  'E4. Un alumno llamó a mark_arrived_alone');
select pg_temp.expect(public.my_referral_link()::text not like '%' || pg_temp.id('p')::text || '%',
  'E4. my_referral_link nombró al promotor');
select pg_temp.expect(
  pg_temp.state('insert into public.user_attribution (user_id, source, reason) values (gen_random_uuid(), ''alone'', ''no_link'')') <> 'ok',
  'E4. Un alumno escribió user_attribution');
commit;
begin;
select pg_temp.as_anon();
select pg_temp.expect(pg_temp.state('select count(*) from public.user_attribution') = '42501',
  'E4. Un anónimo leyó user_attribution');
commit;
begin;
select pg_temp.as_service();
select pg_temp.expect(pg_temp.state('update public.user_attribution set inviter_id = null') <> 'ok',
  'E4. El servidor editó user_attribution');
commit;

-- El admin sí ve
begin;
select pg_temp.as_user('adm');
select pg_temp.expect((select count(*) from public.user_attribution where user_id::text like 'e1000000%') >= 8,
  'E4. El admin debía leer user_attribution');
select pg_temp.expect(
  (select count(*) = 3 and bool_and(root_promoter_id = pg_temp.id('p') and root_alias = 'E1 Promotor')
   from public.admin_list_attribution(500, 0, pg_temp.id('p'))),
  'E4. El admin debía ver a A, B y C con su promotor raíz');
select pg_temp.expect(
  (select count(*) = 1 and bool_and(students = 3 and revoked_at is null and alias = 'E1 Promotor')
   from public.admin_list_promoters() where user_id = pg_temp.id('p')),
  'E4. El admin debía ver al promotor con tres alumnos');
select pg_temp.expect((select count(*) from public.promoters where user_id::text like 'e1000000%') = 2,
  'E4. El admin debía leer promoters');
commit;

-- ===================================================================== E5. Lo que no se edita ni se borra
select pg_temp.expect(
  pg_temp.state(format('update public.user_attribution set root_promoter_id = null where user_id = %L', pg_temp.id('a'))) = '42501',
  'E5. user_attribution se editó');
select pg_temp.expect(
  pg_temp.state(format('update public.user_attribution set source = ''alone'' where user_id = %L', pg_temp.id('a'))) = '42501',
  'E5. user_attribution cambió de fuente');
select pg_temp.expect(
  pg_temp.state(format('delete from public.user_attribution where user_id = %L', pg_temp.id('a'))) = '42501',
  'E5. user_attribution se borró');
select pg_temp.expect(pg_temp.state('truncate public.user_attribution') = '42501', 'E5. user_attribution se vació');
select pg_temp.expect(pg_temp.state('update public.promoter_log set note = ''x''') = '42501', 'E5. promoter_log se editó');
select pg_temp.expect(pg_temp.state('delete from public.promoter_log') = '42501', 'E5. promoter_log se borró');
select pg_temp.expect(pg_temp.state('truncate public.promoter_log') = '42501', 'E5. promoter_log se vació');
select pg_temp.expect(pg_temp.state('delete from public.promoters') = '42501', 'E5. Un promotor se borró');
select pg_temp.expect(
  (select inviter_id = pg_temp.id('p') and root_promoter_id = pg_temp.id('p')
   from public.user_attribution where user_id = pg_temp.id('a')),
  'E5. La atribución de A cambió');

-- ===================================================================== E6. Baja y promotores nuevos en la cadena
-- W llega con el enlace de Z, que es promotor. Luego Z se da de baja
begin;
select pg_temp.as_user('z');
select public.claim_attribution(null) as r_z0 \gset
select public.my_referral_link() ->> 'token' as tz \gset
commit;
begin;
select pg_temp.as_user('w');
select public.claim_attribution(:'tz') as r_w \gset
select public.my_referral_link() ->> 'token' as tw \gset
commit;
select pg_temp.expect(
  :'r_w' = 'linked' and (select root_promoter_id = pg_temp.id('z') from public.user_attribution where user_id = pg_temp.id('w')),
  'E6. W debía venir de Z con Z de raíz');
begin;
select pg_temp.as_user('adm');
select pg_temp.expect(public.admin_revoke_promoter(pg_temp.id('z'), 'baja de prueba'), 'E6. La baja debía dar verdadero');
select pg_temp.expect(not public.admin_revoke_promoter(pg_temp.id('z')), 'E6. Una segunda baja debía dar falso');
commit;
select pg_temp.expect(
  (select revoked_at is not null and revoked_by = pg_temp.id('adm') from public.promoters where user_id = pg_temp.id('z')),
  'E6. La baja debía marcar quién y cuándo, sin borrar');
select pg_temp.expect(
  (select count(*) = 1 from public.promoter_log where user_id = pg_temp.id('z') and action = 'revoke'),
  'E6. La baja debía quedar en la bitácora');
-- V llega con el enlace de W, cuya raíz ya no es promotor. U llega con el de Z, que ya no es promotor
begin;
select pg_temp.as_user('v');
select public.claim_attribution(:'tw') as r_v \gset
commit;
begin;
select pg_temp.as_user('u');
select public.claim_attribution(:'tz') as r_u \gset
commit;
select pg_temp.expect(:'r_v' = 'linked' and :'r_u' = 'linked', 'E6. Con el promotor dado de baja se atribuye igual al invitador');
select pg_temp.expect(
  (select inviter_id = pg_temp.id('w') and root_promoter_id is null from public.user_attribution where user_id = pg_temp.id('v')),
  'E6. Un promotor dado de baja no debía ser raíz de V');
select pg_temp.expect(
  (select inviter_id = pg_temp.id('z') and root_promoter_id is null from public.user_attribution where user_id = pg_temp.id('u')),
  'E6. Un promotor dado de baja no debía ser raíz de U');
select pg_temp.expect(
  (select root_promoter_id = pg_temp.id('z') from public.user_attribution where user_id = pg_temp.id('w')),
  'E6. La raíz de W estaba congelada y no debía cambiar');
begin;
select pg_temp.as_service();
select pg_temp.expect(
  (select root_promoter_id = pg_temp.id('z') and not root_active and level = 'direct'
   from public.order_attribution(pg_temp.id('w'))),
  'E6. E2 debía ver que la raíz de W ya no está vigente');
commit;

-- Q llega con el enlace de P y después se vuelve promotor. R llega con su enlace y queda con Q de raíz. Lo de Q no cambia
begin;
select pg_temp.as_user('q');
select public.claim_attribution(:'tp') as r_q \gset
select public.my_referral_link() ->> 'token' as tq \gset
commit;
select pg_temp.expect(
  (select root_promoter_id = pg_temp.id('p') from public.user_attribution where user_id = pg_temp.id('q')),
  'E6. Q debía venir con P de raíz');
begin;
select pg_temp.as_user('adm');
select public.admin_set_promoter(pg_temp.id('q'));
commit;
begin;
select pg_temp.as_user('r');
select public.claim_attribution(:'tq') as r_r \gset
commit;
select pg_temp.expect(
  :'r_r' = 'linked' and (select inviter_id = pg_temp.id('q') and root_promoter_id = pg_temp.id('q')
    from public.user_attribution where user_id = pg_temp.id('r')),
  'E6. R debía quedar con Q, nuevo promotor de la cadena, como raíz');
select pg_temp.expect(
  (select root_promoter_id = pg_temp.id('p') from public.user_attribution where user_id = pg_temp.id('q')),
  'E6. Q debía seguir con P de raíz');

-- Volver a dar de alta a Z lo vuelve vigente desde hoy y queda en la bitácora
begin;
select pg_temp.as_user('adm');
select public.admin_set_promoter(pg_temp.id('z'), 20, 10, 'regresa');
commit;
select pg_temp.expect(
  (select revoked_at is null and since > now() - interval '1 minute' from public.promoters where user_id = pg_temp.id('z'))
  and (select count(*) = 3 from public.promoter_log where user_id = pg_temp.id('z')),
  'E6. Z debía volver a ser vigente con tres renglones en la bitácora');

-- ===================================================================== E7. La ventana del alta y los migrados
-- L se creó hace 30 horas. Con enlace, ya no atribuye
begin;
select pg_temp.as_user('l');
select public.claim_attribution(:'tp') as r_l \gset
commit;
select pg_temp.expect(:'r_l' = 'late', 'E7. Fuera de la ventana no debía atribuir');
select pg_temp.expect(
  (select source = 'alone' and reason = 'late' and inviter_id is null from public.user_attribution where user_id = pg_temp.id('l')),
  'E7. Fuera de la ventana debía quedar como llegó solo');
-- Sin enlace y fuera de la ventana también queda cerrada
begin;
select pg_temp.as_user('l2');
select public.claim_attribution(null) as r_l2 \gset
select public.claim_attribution(:'tp') as r_l3 \gset
commit;
select pg_temp.expect(:'r_l2' = 'alone' and :'r_l3' = 'already', 'E7. Sin enlace fuera de la ventana debía cerrarse');

-- M fue creada por la carga de migrados. M2 la marca antes de que entre y ningún enlace la alcanza después
begin;
select pg_temp.as_user('m');
select pg_temp.expect(pg_temp.state(format('select public.mark_arrived_alone(%L)', pg_temp.id('m'))) = '42501',
  'E7. Un alumno marcó una cuenta como migrada');
commit;
begin;
select pg_temp.as_service();
select public.mark_arrived_alone(pg_temp.id('m'), 'migration') as r_m1 \gset
select public.mark_arrived_alone(pg_temp.id('m'), 'migration') as r_m2 \gset
select pg_temp.expect(pg_temp.state(format('select public.mark_arrived_alone(%L, ''otra'')', pg_temp.id('s'))) = '22023',
  'E7. Una razón distinta de migration debía fallar');
select pg_temp.expect(pg_temp.state('select public.mark_arrived_alone(gen_random_uuid())') = '23503',
  'E7. Una cuenta que no existe debía fallar');
commit;
select pg_temp.expect(:'r_m1' = 't' and :'r_m2' = 'f', 'E7. La marca de migrado debía escribirse una vez');
begin;
select pg_temp.as_user('m');
select public.claim_attribution(:'tp') as r_m3 \gset
commit;
select pg_temp.expect(:'r_m3' = 'already', 'E7. Un enlace posterior no debía atribuir a un migrado');
select pg_temp.expect(
  (select source = 'alone' and reason = 'migration' and root_promoter_id is null
   from public.user_attribution where user_id = pg_temp.id('m')),
  'E7. El migrado debía quedar como llegó solo por migración');
-- Una cuenta que nunca reclamó no tiene fila
select pg_temp.expect(
  not exists (select 1 from public.user_attribution where user_id = pg_temp.id('s')),
  'E7. Una cuenta que no reclamó no debía tener fila');

-- ===================================================================== E9. Otras razones para no atribuir
-- Cuenta alterna en el mismo dispositivo que quien invita
insert into public.user_devices (user_id, device_hash) values
  (pg_temp.id('p'), repeat('ab', 32)), (pg_temp.id('sd'), repeat('ab', 32));
insert into public.device_sessions (user_id, device_id) values (pg_temp.id('p'), 'e1-p'), (pg_temp.id('sd'), 'e1-sd');
begin;
select pg_temp.as_user('sd');
select public.claim_attribution(:'tp') as r_sd \gset
commit;
select pg_temp.expect(:'r_sd' = 'late', 'E9. Una cuenta en el mismo dispositivo no debía atribuirse');
select pg_temp.expect(
  (select source = 'alone' and reason = 'same_device' from public.user_attribution where user_id = pg_temp.id('sd')),
  'E9. Debía quedar como llegó solo por dispositivo compartido');

-- Alumno migrado, aunque entre dentro de la ventana
begin;
select pg_temp.as_service();
select public.grant_access(pg_temp.id('mg'), 'all_courses', null, now(), now() + interval '1 year', 'migration');
commit;
begin;
select pg_temp.as_user('mg');
select public.claim_attribution(:'tp') as r_mg \gset
commit;
select pg_temp.expect(:'r_mg' = 'late', 'E9. Un migrado no debía atribuirse');
select pg_temp.expect(
  (select source = 'alone' and reason = 'migrated' from public.user_attribution where user_id = pg_temp.id('mg')),
  'E9. Debía quedar como llegó solo por migración');

-- Cuenta con un plan de pago
insert into public.subscriptions (user_id, plan, status) values (pg_temp.id('su'), 'monthly', 'active');
begin;
select pg_temp.as_user('su');
select public.claim_attribution(:'tp') as r_su \gset
commit;
select pg_temp.expect(:'r_su' = 'late', 'E9. Una cuenta con plan de pago no debía atribuirse');
select pg_temp.expect(
  (select reason = 'has_orders' from public.user_attribution where user_id = pg_temp.id('su')),
  'E9. Debía quedar como llegó solo por compras');

-- Una cuenta con plan gratis en subscriptions sí se atribuye
insert into public.subscriptions (user_id, plan, status) values (pg_temp.id('pe'), 'free', 'active');
begin;
select pg_temp.as_user('pe');
select public.claim_attribution(:'tp') as r_pe \gset
commit;
select pg_temp.expect(:'r_pe' = 'linked', 'E9. El plan gratis no debía impedir la atribución');

-- Sin fila y fuera de la ventana, pedir el enlace deja la fila late y entrega el token
begin;
select pg_temp.as_user('l3');
select public.my_referral_link() ->> 'token' as tl3 \gset
commit;
select pg_temp.expect(:'tl3' ~ '^[0-9a-f]{32}$', 'E9. Fuera de la ventana debía entregar el token');
select pg_temp.expect(
  (select source = 'alone' and reason = 'late' from public.user_attribution where user_id = pg_temp.id('l3')),
  'E9. Fuera de la ventana debía dejar la fila late');

-- ===================================================================== E8. Borrar la cuenta
begin;
select pg_temp.as_user('g');
select public.claim_attribution(null) as r_g \gset
commit;
select pg_temp.expect(exists (select 1 from public.user_attribution where user_id = pg_temp.id('g')),
  'E8. G debía tener su fila');
select count(*) as tombs0 from public.attribution_tombstones \gset
-- Una cuenta sin fila de atribución no deja lápida
delete from auth.users where id = pg_temp.id('s');
select pg_temp.expect((select count(*) = :tombs0 from public.attribution_tombstones), 'E8. Una cuenta sin fila dejó lápida');
delete from auth.users where id = pg_temp.id('g');
select pg_temp.expect(not exists (select 1 from public.user_attribution where user_id = pg_temp.id('g')),
  'E8. La fila de una cuenta borrada debía irse con ella');
select pg_temp.expect((select count(*) = :tombs0 + 1 from public.attribution_tombstones), 'E8. Debía quedar una lápida');
select pg_temp.expect(
  not exists (select 1 from public.attribution_tombstones where email_hmac like '%e1-g%'),
  'E8. La lápida no debía traer el correo en claro');
select pg_temp.expect(pg_temp.state('update public.attribution_tombstones set created_at = now()') = '42501', 'E8. Una lápida se editó');
select pg_temp.expect(pg_temp.state('delete from public.attribution_tombstones') = '42501', 'E8. Una lápida se borró');
select pg_temp.expect(pg_temp.state('truncate public.attribution_tombstones') = '42501', 'E8. Las lápidas se vaciaron');

-- G vuelve a registrarse con el mismo correo, escrito distinto, y trae un enlace
insert into auth.users (id, email, raw_user_meta_data, created_at)
  values (pg_temp.id('g2'), ' E1-G@X.mx ', '{"alias":"E1 G2"}', now());
begin;
select pg_temp.as_user('g2');
select public.claim_attribution(:'tp') as r_g2 \gset
commit;
select pg_temp.expect(:'r_g2' = 'late', 'E8. Quien volvió con el mismo correo no debía atribuirse');
select pg_temp.expect(
  (select source = 'alone' and reason = 'returning' from public.user_attribution where user_id = pg_temp.id('g2')),
  'E8. Debía quedar como llegó solo por regresar');
