-- Pruebas del endurecimiento de F1 (migraciones 20261210000001 y 20261210000002, revisión de Opus de F1).
-- Corre después de course_catalog_access_test.sql, con usuarios y catálogo propios (prefijo f1b). Un bloque
-- por hallazgo, por rol (sin sesión, alumno, instructor dueño, instructor ajeno, admin y llave de servicio)
--   H1  el instructor cuenta como alumno en el banco y los mazos (is_team_role)
--   H2  grant_for_order. Un acceso por orden, sin repetirse, con lo que dice la orden y su producto
--   H3  órdenes. payment_intent único, una sola pendiente por alumno y producto, cerrar la pendiente
--   H8  el estado de la orden solo avanza y mark_order_paid
--   H4  lo publicado no regresa a borrador ni se borra, y escondido sigue abierto a quien lo compró
--   H5  solo el admin cambia is_free_sample y legacy_key
--   H6  fugas pequeñas. access_grant_subject, precios a futuro y columnas de vitrina para anon
--   H7  lesson_assets lleva su fuente
-- Los montos son de ejemplo y solo viven en esta prueba. Cada bloque falla con un error si algo no cumple
\set ON_ERROR_STOP on
\ir bank_helpers.sql

-- ===================================================================== Ayudas de prueba
create or replace function pg_temp.h(k text) returns uuid language plpgsql immutable as $$
declare
  v text := '{
    "adm": "f1b00000-0000-0000-0000-0000000000a1",
    "i1": "f1b00000-0000-0000-0000-0000000000b1", "i2": "f1b00000-0000-0000-0000-0000000000b2",
    "s1": "f1b00000-0000-0000-0000-0000000000c1", "s2": "f1b00000-0000-0000-0000-0000000000c2",
    "s3": "f1b00000-0000-0000-0000-0000000000c3", "ph": "f1b00000-0000-0000-0000-0000000000d1",
    "SA": "f1b10000-0000-0000-0000-000000000001", "SB": "f1b10000-0000-0000-0000-000000000002",
    "SD": "f1b10000-0000-0000-0000-000000000003",
    "BA1": "f1b20000-0000-0000-0000-000000000001", "BA2": "f1b20000-0000-0000-0000-000000000002",
    "BA3": "f1b20000-0000-0000-0000-000000000003", "BB1": "f1b20000-0000-0000-0000-000000000004",
    "BD1": "f1b20000-0000-0000-0000-000000000005",
    "LA1": "f1b30000-0000-0000-0000-000000000001", "LA2": "f1b30000-0000-0000-0000-000000000002",
    "LA3": "f1b30000-0000-0000-0000-000000000003", "LB1": "f1b30000-0000-0000-0000-000000000004",
    "LD1": "f1b30000-0000-0000-0000-000000000005", "LA4": "f1b30000-0000-0000-0000-000000000006",
    "LA5": "f1b30000-0000-0000-0000-000000000007",
    "AA1": "f1b40000-0000-0000-0000-000000000001",
    "PA": "f1b50000-0000-0000-0000-000000000001", "PBk": "f1b50000-0000-0000-0000-000000000002",
    "PL": "f1b50000-0000-0000-0000-000000000003", "PP": "f1b50000-0000-0000-0000-000000000004",
    "PRA1": "f1b60000-0000-0000-0000-000000000001", "PRA2": "f1b60000-0000-0000-0000-000000000002",
    "PRB": "f1b60000-0000-0000-0000-000000000003", "PRL": "f1b60000-0000-0000-0000-000000000004",
    "PRP": "f1b60000-0000-0000-0000-000000000005",
    "OA": "f1b70000-0000-0000-0000-000000000001", "OB": "f1b70000-0000-0000-0000-000000000002",
    "OP": "f1b70000-0000-0000-0000-000000000003", "OC": "f1b70000-0000-0000-0000-0000000000c1",
    "OPL": "f1b70000-0000-0000-0000-000000000005",
    "ORF": "f1b70000-0000-0000-0000-000000000006", "ORD": "f1b70000-0000-0000-0000-000000000007",
    "ORX": "f1b70000-0000-0000-0000-000000000008"
  }';
begin
  if v::jsonb ->> k is null then raise exception 'Llave de prueba desconocida %', k; end if;
  return (v::jsonb ->> k)::uuid;
end $$;

-- Una sesión con aal2 por defecto, así la prueba no depende de si otra dejó prendido requireMfa
create or replace function pg_temp.as_h(k text, aal text default 'aal2') returns void language plpgsql as $$
begin
  perform pg_temp.as_user(pg_temp.h(k)::text, null, aal);
end $$;

-- El sqlstate con el que falla una sentencia, u ok
create or replace function pg_temp.st(stmt text) returns text language plpgsql as $$
begin
  execute stmt;
  return 'ok';
exception when others then
  return sqlstate;
end $$;

create or replace function pg_temp.rows_changed(stmt text) returns bigint language plpgsql as $$
declare n bigint;
begin
  execute stmt;
  get diagnostics n = row_count;
  return n;
end $$;

-- ===================================================================== Preparación, como dueño de la base
insert into auth.users (id, email, raw_user_meta_data) values
  (pg_temp.h('adm'), 'f1b-admin@x.mx', '{"alias":"F1B Admin"}'),
  (pg_temp.h('i1'), 'f1b-instructor1@x.mx', '{"alias":"F1B Instructor 1"}'),
  (pg_temp.h('i2'), 'f1b-instructor2@x.mx', '{"alias":"F1B Instructor 2"}'),
  (pg_temp.h('s1'), 'f1b-alumno1@x.mx', '{"alias":"F1B Alumno 1"}'),
  (pg_temp.h('s2'), 'f1b-alumno2@x.mx', '{"alias":"F1B Alumno 2"}'),
  (pg_temp.h('s3'), 'f1b-alumno3@x.mx', '{"alias":"F1B Alumno 3"}'),
  (pg_temp.h('ph'), 'f1b-medico@x.mx', '{"alias":"F1B Médico"}');
update public.user_roles set role = 'admin' where user_id = pg_temp.h('adm');
update public.user_roles set role = 'instructor' where user_id in (pg_temp.h('i1'), pg_temp.h('i2'));
update public.user_roles set role = 'physician' where user_id = pg_temp.h('ph');

insert into public.subjects (id, slug, title, instructor_id, status, position) values
  (pg_temp.h('SA'), 'f1b-anatomia', 'F1B Anatomía', pg_temp.h('i1'), 'published', 1),
  (pg_temp.h('SB'), 'f1b-bioquimica', 'F1B Bioquímica', pg_temp.h('i2'), 'published', 2),
  (pg_temp.h('SD'), 'f1b-borrador', 'F1B Materia en borrador', pg_temp.h('i1'), 'draft', 3);
insert into public.blocks (id, subject_id, slug, title, status, position) values
  (pg_temp.h('BA1'), pg_temp.h('SA'), 'torax', 'Tórax', 'published', 1),
  (pg_temp.h('BA2'), pg_temp.h('SA'), 'cuello', 'Cuello', 'published', 2),
  (pg_temp.h('BA3'), pg_temp.h('SA'), 'borrador', 'Bloque en borrador', 'draft', 3),
  (pg_temp.h('BB1'), pg_temp.h('SB'), 'lipidos', 'Lípidos', 'published', 1),
  (pg_temp.h('BD1'), pg_temp.h('SD'), 'publicado-en-borrador', 'Bloque publicado de una materia en borrador', 'published', 1);
insert into public.lessons (id, block_id, title, status, position) values
  (pg_temp.h('LA1'), pg_temp.h('BA1'), 'Mediastino', 'published', 1),
  (pg_temp.h('LA2'), pg_temp.h('BA1'), 'Clase en borrador', 'draft', 2),
  (pg_temp.h('LA3'), pg_temp.h('BA1'), 'Pericardio', 'published', 3),
  (pg_temp.h('LB1'), pg_temp.h('BB1'), 'Beta oxidación', 'published', 1),
  (pg_temp.h('LD1'), pg_temp.h('BD1'), 'Clase publicada de una materia en borrador', 'published', 1),
  (pg_temp.h('LA4'), pg_temp.h('BA1'), 'Pleura', 'published', 4),
  (pg_temp.h('LA5'), pg_temp.h('BA1'), 'Diafragma', 'published', 5);
insert into public.lesson_assets (id, lesson_id, kind, part, youtube_id)
  values (pg_temp.h('AA1'), pg_temp.h('LA1'), 'video', 1, 'dQw4w9WgXcQ');

insert into public.products (id, kind, lesson_id, block_id, subject_id, plan, access_months, visible) values
  (pg_temp.h('PA'), 'subject', null, null, pg_temp.h('SA'), null, 12, true),
  (pg_temp.h('PBk'), 'block', null, pg_temp.h('BA1'), null, null, 6, true),
  (pg_temp.h('PL'), 'lesson', pg_temp.h('LA1'), null, null, null, 3, true);
-- B3. El producto de Premium ya viene sembrado por la migración de suscripciones. Se adopta como PP y se muestra
update public.products set id = pg_temp.h('PP'), visible = true where kind = 'plan' and plan = 'premium';
insert into public.product_prices (id, product_id, amount_mxn, billing)
  values (pg_temp.h('PRA1'), pg_temp.h('PA'), 100.00, 'one_time');
insert into public.product_prices (id, product_id, amount_mxn, billing, valid_from)
  values (pg_temp.h('PRA2'), pg_temp.h('PA'), 90.00, 'one_time', now() + interval '1 day');
insert into public.product_prices (id, product_id, amount_mxn, billing)
  values (pg_temp.h('PRB'), pg_temp.h('PBk'), 60.00, 'one_time');
insert into public.product_prices (id, product_id, amount_mxn, billing)
  values (pg_temp.h('PRL'), pg_temp.h('PL'), 30.00, 'one_time');
insert into public.product_prices (id, product_id, amount_mxn, billing, stripe_price_id)
  values (pg_temp.h('PRP'), pg_temp.h('PP'), 70.00, 'month', 'price_f1btest');

-- OA y OB pagadas por s1. OP pendiente de s2. OC pagada por s2 que ninguna prueba de aquí deja con acceso
-- (la usa la prueba de varias conexiones). OPL, un plan pagado
insert into public.orders (id, user_id, product_id, price_id, list_price_mxn, charged_mxn, method, status, paid_at,
  checkout_session_id, payment_intent_id) values
  (pg_temp.h('OA'), pg_temp.h('s1'), pg_temp.h('PA'), pg_temp.h('PRA1'), 100.00, 100.00, 'card', 'paid',
    now() - interval '10 days', 'cs_test_f1b_oa', 'pi_test_f1b_oa'),
  (pg_temp.h('OB'), pg_temp.h('s1'), pg_temp.h('PBk'), pg_temp.h('PRB'), 60.00, 60.00, 'card', 'paid',
    now() - interval '2 days', 'cs_test_f1b_ob', 'pi_test_f1b_ob'),
  (pg_temp.h('OC'), pg_temp.h('s2'), pg_temp.h('PBk'), pg_temp.h('PRB'), 60.00, 60.00, 'card', 'paid',
    now(), 'cs_test_f1b_oc', 'pi_test_f1b_oc'),
  (pg_temp.h('OPL'), pg_temp.h('s3'), pg_temp.h('PP'), pg_temp.h('PRP'), 70.00, 70.00, 'card', 'paid',
    now(), 'cs_test_f1b_opl', 'pi_test_f1b_opl');
insert into public.orders (id, user_id, product_id, price_id, list_price_mxn, charged_mxn, method, status,
  checkout_session_id) values
  (pg_temp.h('OP'), pg_temp.h('s2'), pg_temp.h('PA'), pg_temp.h('PRA1'), 100.00, 100.00, 'oxxo', 'pending',
    'cs_test_f1b_op');

-- Los meses de acceso los copia el disparador del producto, y pasarlos al crear la orden no cambia nada
select pg_temp.expect(
  (select access_months from public.orders where id = pg_temp.h('OA')) = 12
  and (select access_months from public.orders where id = pg_temp.h('OB')) = 6
  and (select access_months from public.orders where id = pg_temp.h('OPL')) is null,
  'Preparación. Las órdenes no copiaron los meses de su producto');

-- ===================================================================== H1. El instructor cuenta como alumno
-- Todo en una transacción que se deshace, porque siembra preguntas del banco y abre y cierra la bandera
begin;
select pg_temp.set_flag('cloudBank', true);
select public.free_daily_questions() as h1_limit \gset
select pg_temp.bank_seed('H1-' || lpad(g::text, 4, '0')) from generate_series(1, public.free_daily_questions() + 5) g;
select array_agg(question_id order by source_key)::text as h1_q
  from public.bank_questions where source_key like 'sheet:H1-%' \gset
select (array_agg(question_id order by source_key))[1]::text as h1_q1
  from public.bank_questions where source_key like 'sheet:H1-%' \gset
select published_version_id::text as h1_v1 from public.bank_questions where question_id = :'h1_q1'::uuid \gset

-- Un alumno Gratis y el instructor reciben lo mismo. El médico no tiene tope
select pg_temp.as_h('s3');
select public.fetch_questions(:'h1_q'::uuid[]) as r \gset h1s_
select pg_temp.as_h('i1');
select public.fetch_questions(:'h1_q'::uuid[]) as r \gset h1i_
select pg_temp.as_h('ph');
select public.fetch_questions(:'h1_q'::uuid[]) as r \gset h1p_
select pg_temp.expect(
  jsonb_array_length((:'h1s_r')::jsonb -> 'questions') = :h1_limit
  and jsonb_array_length((:'h1s_r')::jsonb -> 'denied') = 5,
  'H1. Un alumno Gratis no quedó en su tope');
select pg_temp.expect(
  jsonb_array_length((:'h1i_r')::jsonb -> 'questions') = :h1_limit
  and jsonb_array_length((:'h1i_r')::jsonb -> 'denied') = 5
  and (:'h1i_r')::jsonb -> 'quota' ->> 'plan' = 'free'
  and ((:'h1i_r')::jsonb -> 'quota' ->> 'limit')::int = :h1_limit
  and (select bool_and(d ->> 'reason' = 'daily_limit') from jsonb_array_elements((:'h1i_r')::jsonb -> 'denied') d),
  'H1. El instructor recibió el banco sin el tope del plan Gratis');
select pg_temp.expect(
  jsonb_array_length((:'h1p_r')::jsonb -> 'questions') = :h1_limit + 5
  and jsonb_array_length((:'h1p_r')::jsonb -> 'denied') = 0
  and (:'h1p_r')::jsonb -> 'quota' ->> 'plan' = 'physician',
  'H1. El médico dejó de leer el banco completo');
select pg_temp.as_h('i1');
select pg_temp.expect(public.bank_quota() ->> 'plan' = 'free' and (public.bank_quota() ->> 'limit') is not null,
  'H1. La cuota del instructor no es la de un alumno Gratis');
select pg_temp.as_h('ph');
select pg_temp.expect(public.bank_quota() ->> 'plan' = 'physician' and (public.bank_quota() ->> 'limit') is null,
  'H1. La cuota del médico cambió');
-- Sin avisos de volumen para el equipo, con avisos para el instructor como para el alumno. Aquí solo se
-- comprueba que el instructor no recibió lectura libre de ver
reset role;
select pg_temp.expect(
  (select count(*) from public.bank_reads where user_id = pg_temp.h('i1')) = :h1_limit
  and (select count(*) from public.bank_reads where user_id = pg_temp.h('ph')) = :h1_limit + 5,
  'H1. Las lecturas del instructor no se contaron como las de un alumno');

-- Preguntas abiertas del día. El instructor Gratis solo las que abrió
select pg_temp.as_h('i1');
reset role;
select pg_temp.expect(not public.can_access_question(gen_random_uuid()), 'H1. El instructor abrió una pregunta que no abrió hoy');
select pg_temp.as_h('s3');
reset role;
select pg_temp.expect(not public.can_access_question(gen_random_uuid()), 'H1. El alumno abrió una pregunta que no abrió hoy');
select pg_temp.as_h('ph');
reset role;
select pg_temp.expect(public.can_access_question(gen_random_uuid()), 'H1. El médico dejó de abrir preguntas');
select pg_temp.as_h('i1');
reset role;
select public.grant_question_access(:'h1_v1'::uuid) as h1_gi \gset
select (select count(*) from public.question_grants where user_id = pg_temp.h('i1')) as h1_gn,
  (select editorial_status from public.questions where id = :'h1_v1'::uuid) as h1_st \gset
select pg_temp.expect(:'h1_gi'::boolean and :h1_gn = 1,
  'H1. El instructor abrió una pregunta sin gastar su cupo del día (grant=' || :'h1_gi' || ', grants=' || :'h1_gn' || ', estado=' || :'h1_st' || ')');
select pg_temp.as_h('ph');
reset role;
select public.grant_question_access(:'h1_v1'::uuid) as h1_gp \gset
select pg_temp.expect(:'h1_gp'::boolean
  and (select count(*) from public.question_grants where user_id = pg_temp.h('ph')) = 0,
  'H1. El médico gastó cupo al abrir una pregunta');

-- El editorial del banco es del equipo médico, no del instructor
select pg_temp.as_h('i1');
reset role;
select pg_temp.expect(pg_temp.fails_with('select public.bank_team_role()') = '42501', 'H1. El instructor pasó por el equipo del banco');
select pg_temp.as_h('i2');
reset role;
select pg_temp.expect(pg_temp.fails_with('select public.bank_team_role()') = '42501', 'H1. El otro instructor pasó por el equipo del banco');
select pg_temp.as_h('s3');
reset role;
select pg_temp.expect(pg_temp.fails_with('select public.bank_team_role()') = '42501', 'H1. Un alumno pasó por el equipo del banco');
select pg_temp.as_h('ph');
reset role;
select pg_temp.expect(public.bank_team_role()::text = 'physician', 'H1. El médico dejó de pasar por el equipo del banco');
select pg_temp.as_h('adm');
reset role;
select pg_temp.expect(public.bank_team_role()::text = 'admin', 'H1. El admin dejó de pasar por el equipo del banco');
select pg_temp.as_anon();
select pg_temp.expect(pg_temp.is_blocked('select public.bank_team_role()'), 'H1. anon ejecutó bank_team_role');
reset role;
select pg_temp.as_service();
select pg_temp.expect(pg_temp.is_blocked('select public.is_team_role()'), 'H1. La llave de servicio ejecutó is_team_role');
reset role;

-- Los mazos de pago. El instructor Gratis no los baja
select pg_temp.as_h('i1');
reset role;
select pg_temp.expect(not public.deck_catalog_can_download(), 'H1. El instructor Gratis puede bajar mazos de pago');
select pg_temp.as_h('s3');
reset role;
select pg_temp.expect(not public.deck_catalog_can_download(), 'H1. El alumno Gratis puede bajar mazos de pago');
select pg_temp.as_h('ph');
reset role;
select pg_temp.expect(public.deck_catalog_can_download(), 'H1. El médico dejó de bajar mazos');
select pg_temp.as_h('adm');
reset role;
select pg_temp.expect(public.deck_catalog_can_download(), 'H1. El admin dejó de bajar mazos');

-- Con el banco cerrado, el catálogo solo lo lee el equipo
select pg_temp.set_flag('cloudBank', false);
select pg_temp.as_h('i1');
select pg_temp.expect((public.catalog_changes() ->> 'open')::boolean = false,
  'H1. El instructor leyó el catálogo del banco cerrado');
select pg_temp.expect(public.fetch_questions(:'h1_q'::uuid[]) -> 'denied' -> 0 ->> 'reason' = 'closed',
  'H1. El instructor leyó cuerpos con el banco cerrado');
select pg_temp.expect((public.bank_quota() ->> 'open')::boolean = false, 'H1. La cuota del instructor decía abierto');
select pg_temp.as_h('ph');
select pg_temp.expect((public.catalog_changes() ->> 'open')::boolean, 'H1. El médico no leyó el catálogo cerrado');
select pg_temp.as_h('adm');
select pg_temp.expect((public.catalog_changes() ->> 'open')::boolean, 'H1. El admin no leyó el catálogo cerrado');
reset role;
-- Ninguna función de las que redefine la migración sigue comparando contra el alumno
select pg_temp.expect(
  not exists (
    select 1 from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.proname in ('can_access_question', 'grant_question_access', 'catalog_changes', 'bank_quota',
        'fetch_questions', 'bank_team_role', 'deck_catalog_can_download')
      and p.prosrc ~ $re$<> 'student'$re$),
  'H1. Una función del banco sigue tomando al instructor por equipo');
rollback;

-- ===================================================================== H2. grant_for_order
-- Un acceso por orden, con lo que dice la orden y su producto. Se puede repetir sin duplicar
begin;
select grant_id as g1, state as g1s from public.grant_for_order(pg_temp.h('OA')) \gset
select grant_id as g2, state as g2s from public.grant_for_order(pg_temp.h('OA')) \gset
select pg_temp.expect(:'g1' = :'g2' and :'g1s' = 'granted' and :'g2s' = 'existing', 'H2. Repetir grant_for_order dio otro acceso o no avisó el estado');
select pg_temp.expect(
  (select count(*) from public.access_grants where order_id = pg_temp.h('OA')) = 1,
  'H2. La orden quedó con más de un acceso');
select pg_temp.expect(
  (select g.scope = 'subject' and g.subject_id = pg_temp.h('SA') and g.lesson_id is null and g.block_id is null
     and g.user_id = pg_temp.h('s1') and g.source = 'purchase' and g.starts_at = o.paid_at
     and g.ends_at = o.paid_at + interval '12 months' and g.revoked_at is null
   from public.access_grants g join public.orders o on o.id = g.order_id where g.id = :'g1'::uuid),
  'H2. El acceso de una materia no sale de la orden y su producto');
select grant_id as g3 from public.grant_for_order(pg_temp.h('OB')) \gset
select pg_temp.expect(
  (select g.scope = 'block' and g.block_id = pg_temp.h('BA1') and g.ends_at = o.paid_at + interval '6 months'
   from public.access_grants g join public.orders o on o.id = g.order_id where g.id = :'g3'::uuid),
  'H2. El acceso de un bloque no sale de la orden y su producto');
select pg_temp.expect(public.has_access(pg_temp.h('s1'), pg_temp.h('LA1')), 'H2. La compra no abrió la clase');
select pg_temp.expect(not public.has_access(pg_temp.h('s2'), pg_temp.h('LA1')), 'H2. La compra de otro abrió la clase');
-- Un reembolso quita el acceso de la orden, una vez, y volver a dar acceso no lo revive ni lo duplica
select pg_temp.expect(public.revoke_for_order(pg_temp.h('OA'), 'refund', pg_temp.h('adm')) = 1,
  'H2. revoke_for_order no quitó el acceso de la orden');
select pg_temp.expect(public.revoke_for_order(pg_temp.h('OA'), 'refund', pg_temp.h('adm')) = 0,
  'H2. revoke_for_order quitó dos veces');
select pg_temp.expect((select grant_id from public.grant_for_order(pg_temp.h('OA'))) = :'g1'::uuid
  and (select state from public.grant_for_order(pg_temp.h('OA'))) = 'revoked'
  and (select status from public.orders where id = pg_temp.h('OA')) = 'refunded'
  and (select count(*) from public.access_grants where order_id = pg_temp.h('OA')) = 1
  and (select revoked_at is not null and revoke_reason = 'refund' from public.access_grants where id = :'g1'::uuid),
  'H2. grant_for_order revivió o duplicó un acceso quitado');
update public.orders set status = 'refunded' where id = pg_temp.h('OA');
select pg_temp.expect((select grant_id from public.grant_for_order(pg_temp.h('OA'))) = :'g1'::uuid,
  'H2. Repetir grant_for_order con la orden ya reembolsada no devolvió el mismo acceso');
-- Una orden reembolsada antes de dar acceso no lo da
update public.orders set status = 'refunded' where id = pg_temp.h('OC');
select pg_temp.expect(pg_temp.st($q$select public.grant_for_order(pg_temp.h('OC'))$q$) = '22023',
  'H2. Una orden reembolsada dio acceso');
select pg_temp.expect(pg_temp.st($q$select public.grant_for_order(pg_temp.h('OP'))$q$) = '22023',
  'H2. Una orden pendiente dio acceso');
select pg_temp.expect(pg_temp.st($q$select public.grant_for_order(pg_temp.h('OPL'))$q$) = '22023',
  'H2. Una orden de un plan dio acceso por orden');
select pg_temp.expect(pg_temp.st($q$select public.grant_for_order('f1b70000-0000-0000-0000-0000000000ff')$q$) = '22023',
  'H2. Una orden que no existe dio acceso');
select pg_temp.expect(pg_temp.st($q$select public.revoke_for_order('f1b70000-0000-0000-0000-0000000000ff', 'refund')$q$) = '22023',
  'H2. Se quitó el acceso de una orden que no existe');
rollback;

-- Dos accesos de compra para la misma orden no caben ni a mano
begin;
select public.grant_for_order(pg_temp.h('OA'));
select pg_temp.expect(
  pg_temp.st($q$insert into public.access_grants (user_id, scope, subject_id, starts_at, ends_at, source, order_id)
    values (pg_temp.h('s1'), 'subject', pg_temp.h('SA'), now(), now() + interval '1 day', 'purchase', pg_temp.h('OA'))$q$) = '23505',
  'H2. Se insertó un segundo acceso de compra para la misma orden');
rollback;

-- grant_access ya no da compras
begin;
select pg_temp.expect(
  pg_temp.st($q$select public.grant_access(pg_temp.h('s1'), 'subject', pg_temp.h('SA'), now(), now() + interval '30 days',
    'purchase', pg_temp.h('OA'))$q$) = '22023',
  'H2. grant_access dio una compra');
select pg_temp.expect(
  pg_temp.st($q$select public.grant_access(pg_temp.h('s1'), 'subject', pg_temp.h('SB'), now(), now() + interval '3650 days',
    'purchase', pg_temp.h('OA'))$q$) = '22023',
  'H2. grant_access dio una compra con un fin a su gusto');
select pg_temp.expect(
  pg_temp.st($q$select public.grant_access(pg_temp.h('s1'), 'subject', pg_temp.h('SA'), now(), now() + interval '30 days',
    'purchase')$q$) = '22023',
  'H2. grant_access dio una compra sin orden');
select pg_temp.expect(
  pg_temp.st($q$select public.grant_access(pg_temp.h('s1'), 'subject', pg_temp.h('SA'), now(), now() + interval '30 days',
    'migration', pg_temp.h('OA'))$q$) = '22023',
  'H2. grant_access dejó ligar un acceso que no es compra a una orden');
select pg_temp.expect(
  pg_temp.st($q$select public.grant_access(pg_temp.h('s1'), 'subject', pg_temp.h('SA'), now(), now() + interval '30 days',
    'migration')$q$) = 'ok',
  'H2. grant_access dejó de dar accesos de migración');
rollback;

-- Lo que fija la orden no cambia con el producto. Los meses se copian al crearla y nadie los pasa
begin;
update public.products set access_months = 24 where id = pg_temp.h('PA');
select grant_id as g1 from public.grant_for_order(pg_temp.h('OA')) \gset
select pg_temp.expect(
  (select g.ends_at = o.paid_at + interval '12 months'
   from public.access_grants g join public.orders o on o.id = g.order_id where g.id = :'g1'::uuid),
  'H2. Un cambio posterior del producto movió el fin de una compra ya hecha');
insert into public.orders (id, user_id, product_id, price_id, list_price_mxn, charged_mxn, access_months)
  values ('f1b70000-0000-0000-0000-0000000000e1', pg_temp.h('s3'), pg_temp.h('PA'), pg_temp.h('PRA1'), 100, 100, 36);
select pg_temp.expect(
  (select access_months from public.orders where id = 'f1b70000-0000-0000-0000-0000000000e1') = 24,
  'H2. La orden nueva no tomó los meses de su producto');
select pg_temp.expect(pg_temp.st($q$update public.orders set access_months = 1 where id = pg_temp.h('OA')$q$) = '42501',
  'H2. Se cambiaron los meses de una orden');
rollback;

-- Quién llama a las funciones de la compra. Solo la llave de servicio
begin;
select pg_temp.as_anon();
select pg_temp.expect(pg_temp.st($q$select public.grant_for_order(pg_temp.h('OA'))$q$) = '42501', 'H2. anon llamó a grant_for_order');
select pg_temp.expect(pg_temp.st($q$select public.revoke_for_order(pg_temp.h('OA'), 'refund')$q$) = '42501', 'H2. anon llamó a revoke_for_order');
select pg_temp.as_h('s1');
select pg_temp.expect(pg_temp.st($q$select public.grant_for_order(pg_temp.h('OA'))$q$) = '42501', 'H2. El alumno se dio el acceso de su orden');
select pg_temp.expect(pg_temp.st($q$select public.revoke_for_order(pg_temp.h('OA'), 'refund')$q$) = '42501', 'H2. El alumno llamó a revoke_for_order');
select pg_temp.as_h('i1');
select pg_temp.expect(pg_temp.st($q$select public.grant_for_order(pg_temp.h('OA'))$q$) = '42501', 'H2. El instructor dueño llamó a grant_for_order');
select pg_temp.as_h('i2');
select pg_temp.expect(pg_temp.st($q$select public.grant_for_order(pg_temp.h('OA'))$q$) = '42501', 'H2. El instructor ajeno llamó a grant_for_order');
select pg_temp.as_h('adm');
select pg_temp.expect(pg_temp.st($q$select public.grant_for_order(pg_temp.h('OA'))$q$) = '42501', 'H2. El admin llamó a grant_for_order directo');
select pg_temp.expect(pg_temp.st($q$select public.revoke_for_order(pg_temp.h('OA'), 'refund')$q$) = '42501', 'H2. El admin llamó a revoke_for_order directo');
reset role;
select pg_temp.as_service();
select pg_temp.expect(pg_temp.st($q$select public.grant_for_order(pg_temp.h('OA'))$q$) = 'ok', 'H2. La llave de servicio no pudo dar el acceso');
select pg_temp.expect(pg_temp.st($q$select public.revoke_for_order(pg_temp.h('OA'), 'refund')$q$) = 'ok', 'H2. La llave de servicio no pudo quitar el acceso');
rollback;

-- ===================================================================== H3. Órdenes
-- Un cobro de la pasarela es de una sola orden. Los cobros todavía sin id pueden repetirse en nulo
begin;
select pg_temp.expect(
  pg_temp.st($q$insert into public.orders (user_id, product_id, price_id, list_price_mxn, charged_mxn, payment_intent_id)
    values (pg_temp.h('s3'), pg_temp.h('PBk'), pg_temp.h('PRB'), 60, 60, 'pi_test_f1b_oa')$q$) = '23505',
  'H3. Dos órdenes quedaron con el mismo payment_intent_id');
select pg_temp.expect(
  pg_temp.st($q$insert into public.orders (user_id, product_id, price_id, list_price_mxn, charged_mxn)
    values (pg_temp.h('s3'), pg_temp.h('PBk'), pg_temp.h('PRB'), 60, 60)$q$) = 'ok'
  and pg_temp.st($q$insert into public.orders (user_id, product_id, price_id, list_price_mxn, charged_mxn)
    values (pg_temp.h('s3'), pg_temp.h('PL'), pg_temp.h('PRL'), 30, 30)$q$) = 'ok',
  'H3. Dos órdenes sin payment_intent_id no caben');
rollback;

-- Una sola orden pendiente por alumno y producto. close_pending_order la cierra para comprar otra vez
begin;
select pg_temp.expect(
  pg_temp.st($q$insert into public.orders (user_id, product_id, price_id, list_price_mxn, charged_mxn)
    values (pg_temp.h('s2'), pg_temp.h('PA'), pg_temp.h('PRA1'), 100, 100)$q$) = '23505',
  'H3. Un alumno quedó con dos órdenes pendientes del mismo producto');
select pg_temp.expect(
  pg_temp.st($q$insert into public.orders (user_id, product_id, price_id, list_price_mxn, charged_mxn)
    values (pg_temp.h('s3'), pg_temp.h('PA'), pg_temp.h('PRA1'), 100, 100)$q$) = 'ok',
  'H3. Otro alumno no pudo tener su orden pendiente del mismo producto');
select pg_temp.expect(
  pg_temp.st($q$insert into public.orders (user_id, product_id, price_id, list_price_mxn, charged_mxn)
    values (pg_temp.h('s1'), pg_temp.h('PA'), pg_temp.h('PRA1'), 100, 100)$q$) = 'ok',
  'H3. Un alumno con la compra pagada no pudo abrir otra orden del mismo producto');
select pg_temp.as_h('s2');
select pg_temp.expect(pg_temp.st($q$select public.close_pending_order(pg_temp.h('OP'), 'expired')$q$) = '42501',
  'H3. El alumno cerró su orden pendiente');
select pg_temp.as_h('i1');
select pg_temp.expect(pg_temp.st($q$select public.close_pending_order(pg_temp.h('OP'), 'expired')$q$) = '42501',
  'H3. El instructor cerró una orden');
select pg_temp.as_h('adm');
select pg_temp.expect(pg_temp.st($q$select public.close_pending_order(pg_temp.h('OP'), 'expired')$q$) = '42501',
  'H3. El admin cerró una orden directo');
select pg_temp.as_anon();
select pg_temp.expect(pg_temp.st($q$select public.close_pending_order(pg_temp.h('OP'), 'expired')$q$) = '42501',
  'H3. anon cerró una orden');
reset role;
select pg_temp.as_service();
select pg_temp.expect(pg_temp.st($q$select public.close_pending_order(pg_temp.h('OP'), 'paid')$q$) = '22023',
  'H3. Una orden pendiente se cerró como pagada');
select pg_temp.expect(pg_temp.st($q$select public.close_pending_order(pg_temp.h('OP'), 'refunded')$q$) = '22023',
  'H3. Una orden pendiente se cerró como reembolsada');
select pg_temp.expect(public.close_pending_order(pg_temp.h('OA'), 'canceled') = false,
  'H3. Una orden pagada se cerró como cancelada');
select pg_temp.expect(public.close_pending_order(pg_temp.h('OP'), 'expired') = true,
  'H3. La llave de servicio no pudo vencer la orden pendiente');
select pg_temp.expect((select status from public.orders where id = pg_temp.h('OP')) = 'expired',
  'H3. La orden pendiente no quedó vencida');
select pg_temp.expect(public.close_pending_order(pg_temp.h('OP'), 'expired') = false,
  'H3. Una orden vencida se cerró otra vez');
reset role;
-- Ya sin la pendiente, el alumno compra de nuevo
select pg_temp.expect(
  pg_temp.st($q$insert into public.orders (user_id, product_id, price_id, list_price_mxn, charged_mxn)
    values (pg_temp.h('s2'), pg_temp.h('PA'), pg_temp.h('PRA1'), 100, 100)$q$) = 'ok',
  'H3. Con la ficha vencida el alumno no pudo abrir otra orden');
rollback;

-- ===================================================================== H8. El estado de la orden solo avanza
-- Tres órdenes pendientes de s3, una por producto (solo cabe una pendiente por alumno y producto)
create or replace function pg_temp.new_pending(k text, prod text, price text, amount numeric) returns void
language plpgsql as $$
begin
  insert into public.orders (id, user_id, product_id, price_id, list_price_mxn, charged_mxn, status)
    values (pg_temp.h(k), pg_temp.h('s3'), pg_temp.h(prod), pg_temp.h(price), amount, amount, 'pending');
end $$;

-- mark_order_paid. Pendiente a pagada, repetible, y da acceso después
begin;
select pg_temp.as_service();
select pg_temp.expect(public.mark_order_paid(pg_temp.h('OP'), null, 'pi_test_f1b_op') = 'paid', 'H8. mark_order_paid no pagó la orden pendiente');
select pg_temp.expect(
  (select status = 'paid' and paid_at is not null and payment_intent_id = 'pi_test_f1b_op' from public.orders where id = pg_temp.h('OP')),
  'H8. La orden pagada no quedó con su fecha y su cobro');
select paid_at::text as h8_paid from public.orders where id = pg_temp.h('OP') \gset
select pg_temp.expect(public.mark_order_paid(pg_temp.h('OP'), now() + interval '1 day', 'pi_otro') = 'already_paid'
  and (select paid_at::text = :'h8_paid' and payment_intent_id = 'pi_test_f1b_op' from public.orders where id = pg_temp.h('OP')),
  'H8. Repetir mark_order_paid cambió la orden');
select pg_temp.expect((select state from public.grant_for_order(pg_temp.h('OP'))) = 'granted', 'H8. La orden pagada no dio acceso');
select pg_temp.expect(pg_temp.st($q$select public.mark_order_paid('f1b70000-0000-0000-0000-0000000000ff')$q$) = '22023',
  'H8. Se pagó una orden que no existe');
-- Un motivo que no es reembolso ni contracargo quita el acceso sin tocar el estado de la orden
select pg_temp.expect(public.revoke_for_order(pg_temp.h('OP'), 'admin') = 1
  and (select status from public.orders where id = pg_temp.h('OP')) = 'paid',
  'H8. Un motivo administrativo cambió el estado de la orden');
reset role;
rollback;

-- Un reembolso o un contracargo que llega antes que el aviso de pago deja la orden sin poder pagarse
begin;
select pg_temp.new_pending('ORF', 'PL', 'PRL', 30);
select pg_temp.new_pending('ORD', 'PBk', 'PRB', 60);
select pg_temp.as_service();
select pg_temp.expect(public.revoke_for_order(pg_temp.h('ORF'), 'refund') = 0, 'H8. revoke_for_order inventó un acceso');
select pg_temp.expect(public.revoke_for_order(pg_temp.h('ORD'), 'chargeback') = 0, 'H8. revoke_for_order inventó un acceso');
select pg_temp.expect(
  (select status from public.orders where id = pg_temp.h('ORF')) = 'refunded'
  and (select status from public.orders where id = pg_temp.h('ORD')) = 'disputed',
  'H8. El reembolso o el contracargo no marcaron la orden');
select pg_temp.expect(public.mark_order_paid(pg_temp.h('ORF'), now(), 'pi_f1b_orf') = 'refunded'
  and public.mark_order_paid(pg_temp.h('ORD'), now(), 'pi_f1b_ord') = 'disputed',
  'H8. Una orden reembolsada o en disputa se pagó');
select pg_temp.expect(
  (select count(*) from public.orders where id in (pg_temp.h('ORF'), pg_temp.h('ORD')) and paid_at is null and payment_intent_id is null) = 2,
  'H8. La orden reembolsada quedó con fecha de pago o cobro');
select pg_temp.expect(pg_temp.st($q$select public.grant_for_order(pg_temp.h('ORF'))$q$) = '22023'
  and pg_temp.st($q$select public.grant_for_order(pg_temp.h('ORD'))$q$) = '22023',
  'H8. Una orden reembolsada antes de pagarse dio acceso');
select pg_temp.expect(
  (select count(*) from public.access_grants where order_id in (pg_temp.h('ORF'), pg_temp.h('ORD'))) = 0,
  'H8. Nació un acceso de una orden reembolsada');
reset role;
rollback;

-- Una ficha cerrada no se revive con un pago tardío
begin;
select pg_temp.new_pending('ORX', 'PA', 'PRA1', 100);
select pg_temp.as_service();
select pg_temp.expect(public.close_pending_order(pg_temp.h('ORX'), 'expired'), 'H8. No se cerró la ficha');
select pg_temp.expect(public.mark_order_paid(pg_temp.h('ORX'), now(), 'pi_f1b_orx') = 'closed'
  and (select status = 'expired' and paid_at is null and payment_intent_id is null from public.orders where id = pg_temp.h('ORX')),
  'H8. Un pago tardío revivió la orden vencida');
select pg_temp.expect(pg_temp.st($q$select public.grant_for_order(pg_temp.h('ORX'))$q$) = '22023',
  'H8. Una orden vencida dio acceso');
reset role;
rollback;

-- Transiciones. El disparador las rechaza para cualquiera, incluso el dueño de la base
begin;
select pg_temp.new_pending('ORX', 'PA', 'PRA1', 100);
select pg_temp.new_pending('ORF', 'PL', 'PRL', 30);
select pg_temp.new_pending('ORD', 'PBk', 'PRB', 60);
update public.orders set status = 'expired' where id = pg_temp.h('ORX');
update public.orders set status = 'refunded' where id = pg_temp.h('ORF');
select pg_temp.expect(
  pg_temp.st($q$update public.orders set status = 'paid', paid_at = now() where id = pg_temp.h('ORX')$q$) = '42501'
  and pg_temp.st($q$update public.orders set status = 'paid', paid_at = now() where id = pg_temp.h('ORF')$q$) = '42501'
  and pg_temp.st($q$update public.orders set status = 'pending' where id = pg_temp.h('ORX')$q$) = '42501'
  and pg_temp.st($q$update public.orders set status = 'expired' where id = pg_temp.h('ORF')$q$) = '42501'
  and pg_temp.st($q$update public.orders set status = 'paid', paid_at = now() where id = pg_temp.h('OC')$q$) = '42501',
  'H8. Una transición prohibida pasó, o una orden pagada cambió su fecha de pago');
select pg_temp.expect(
  pg_temp.st($q$update public.orders set status = 'expired' where id = pg_temp.h('OA')$q$) = '42501'
  and pg_temp.st($q$update public.orders set status = 'pending' where id = pg_temp.h('OA')$q$) = '42501'
  and pg_temp.st($q$update public.orders set status = 'canceled' where id = pg_temp.h('OA')$q$) = '42501'
  and pg_temp.st($q$update public.orders set status = 'failed' where id = pg_temp.h('OB')$q$) = '42501',
  'H8. Una orden pagada regresó a un estado de antes del pago');
-- paid_at se pone al pagar y no cambia
select pg_temp.expect(
  pg_temp.st($q$update public.orders set paid_at = now() - interval '400 days' where id = pg_temp.h('OA')$q$) = '42501'
  and pg_temp.st($q$update public.orders set paid_at = null where id = pg_temp.h('OA')$q$) in ('42501', '23514')
  and pg_temp.st($q$update public.orders set paid_at = now() where id = pg_temp.h('ORD')$q$) = '42501',
  'H8. La fecha de pago cambió, o se puso a una orden que no se pagó');
-- Lo que sí cabe, un hecho del dinero llega en cualquier estado
select pg_temp.expect(
  pg_temp.st($q$update public.orders set status = 'disputed' where id = pg_temp.h('OA')$q$) = 'ok'
  and pg_temp.st($q$update public.orders set status = 'refunded' where id = pg_temp.h('ORD')$q$) = 'ok'
  and pg_temp.st($q$update public.orders set status = 'refunded' where id = pg_temp.h('ORX')$q$) = 'ok',
  'H8. Un reembolso o una disputa dejó de caber');
rollback;

-- Quién llama a mark_order_paid
begin;
select pg_temp.as_anon();
select pg_temp.expect(pg_temp.st($q$select public.mark_order_paid(pg_temp.h('OP'))$q$) = '42501', 'H8. anon pagó una orden');
select pg_temp.as_h('s2');
select pg_temp.expect(pg_temp.st($q$select public.mark_order_paid(pg_temp.h('OP'))$q$) = '42501', 'H8. El alumno pagó su propia orden');
select pg_temp.as_h('i1');
select pg_temp.expect(pg_temp.st($q$select public.mark_order_paid(pg_temp.h('OP'))$q$) = '42501', 'H8. El instructor pagó una orden');
select pg_temp.as_h('adm');
select pg_temp.expect(pg_temp.st($q$select public.mark_order_paid(pg_temp.h('OP'))$q$) = '42501', 'H8. El admin pagó una orden directo');
select pg_temp.as_service();
select pg_temp.expect(pg_temp.st($q$select public.mark_order_paid(pg_temp.h('OP'))$q$) = 'ok', 'H8. La llave de servicio no pudo pagar la orden');
reset role;
rollback;

-- ===================================================================== H4. Lo publicado no se retira ni se borra
-- Instructor dueño
begin;
select pg_temp.as_h('i1');
select pg_temp.expect(pg_temp.st($q$update public.lessons set status = 'draft' where id = pg_temp.h('LA1')$q$) = '42501',
  'H4. El instructor regresó a borrador una clase publicada');
select pg_temp.expect(pg_temp.st($q$update public.blocks set status = 'draft' where id = pg_temp.h('BA1')$q$) = '42501',
  'H4. El instructor regresó a borrador un bloque publicado');
select pg_temp.expect(pg_temp.st($q$update public.subjects set status = 'draft' where id = pg_temp.h('SA')$q$) = '42501',
  'H4. El instructor regresó a borrador una materia publicada');
select pg_temp.expect(
  pg_temp.rows_changed($q$update public.lessons set status = 'hidden' where id = pg_temp.h('LA1')$q$) = 1,
  'H4. El instructor no pudo esconder una clase');
select pg_temp.expect(pg_temp.st($q$update public.lessons set status = 'draft' where id = pg_temp.h('LA1')$q$) = '42501',
  'H4. El instructor regresó a borrador una clase escondida');
select pg_temp.expect(
  pg_temp.rows_changed($q$update public.blocks set status = 'hidden' where id = pg_temp.h('BA1')$q$) = 1
  and pg_temp.rows_changed($q$update public.subjects set status = 'hidden' where id = pg_temp.h('SA')$q$) = 1,
  'H4. El instructor no pudo esconder su bloque y su materia');
select pg_temp.expect(pg_temp.st($q$update public.blocks set status = 'draft' where id = pg_temp.h('BA1')$q$) = '42501'
  and pg_temp.st($q$update public.subjects set status = 'draft' where id = pg_temp.h('SA')$q$) = '42501',
  'H4. El instructor regresó a borrador un bloque o una materia escondidos');
select pg_temp.expect(
  pg_temp.rows_changed($q$update public.subjects set status = 'published' where id = pg_temp.h('SA')$q$) = 1
  and pg_temp.rows_changed($q$update public.blocks set status = 'published' where id = pg_temp.h('BA1')$q$) = 1
  and pg_temp.rows_changed($q$update public.lessons set status = 'published' where id = pg_temp.h('LA1')$q$) = 1,
  'H4. El instructor no pudo volver a publicar lo escondido');
-- Lo que sigue en borrador sí se puede mover y editar. Desde 20270110000001 lo que publica el instructor espera
-- aprobación, y mientras espera sí puede volver a borrador
select pg_temp.expect(
  pg_temp.rows_changed($q$update public.lessons set status = 'published' where id = pg_temp.h('LA2')$q$) = 1,
  'H4. El instructor no pudo enviar su clase a aprobación');
select pg_temp.expect(
  (select status = 'pending' from public.lessons where id = pg_temp.h('LA2'))
  and pg_temp.rows_changed($q$update public.lessons set status = 'draft' where id = pg_temp.h('LA2')$q$) = 1,
  'H4. Una clase se publicó sin aprobación, o no se pudo retirar antes de aprobarla');
-- Cambiarlo de padre es otra forma de retirarlo. Lo que está en borrador sí se mueve
select pg_temp.expect(
  pg_temp.st($q$update public.lessons set block_id = pg_temp.h('BA3') where id = pg_temp.h('LA1')$q$) = '42501'
  and pg_temp.st($q$update public.lessons set block_id = pg_temp.h('BA2') where id = pg_temp.h('LA1')$q$) = '42501',
  'H4. El instructor movió una clase publicada a otro bloque');
select pg_temp.expect(
  pg_temp.st($q$update public.blocks set subject_id = pg_temp.h('SD') where id = pg_temp.h('BA1')$q$) = '42501',
  'H4. El instructor movió un bloque publicado a una materia en borrador');
select pg_temp.expect(
  pg_temp.st($q$insert into public.lessons (block_id, title, status, position)
    values (pg_temp.h('BA3'), 'F1B Clase movible', 'draft', 9)$q$) = 'ok'
  and pg_temp.rows_changed($q$update public.lessons set block_id = pg_temp.h('BA2') where title = 'F1B Clase movible'$q$) = 1,
  'H4. El instructor no pudo mover una clase en borrador');
select pg_temp.expect(
  (select count(*) from public.lessons where id = pg_temp.h('LA1') and block_id = pg_temp.h('BA1')) = 1,
  'H4. La clase publicada cambió de bloque');
-- Borrar
select pg_temp.expect(pg_temp.st($q$delete from public.lessons where id = pg_temp.h('LA3')$q$) = '42501',
  'H4. El instructor borró una clase publicada');
select pg_temp.expect(pg_temp.st($q$delete from public.blocks where id = pg_temp.h('BA2')$q$) = '42501',
  'H4. El instructor borró un bloque publicado');
select pg_temp.expect(
  pg_temp.rows_changed($q$delete from public.subjects where id = pg_temp.h('SA')$q$) = 0,
  'H4. El instructor borró una materia publicada');
select pg_temp.expect(
  pg_temp.rows_changed($q$delete from public.blocks where id = pg_temp.h('BA3')$q$) = 1,
  'H4. El instructor no pudo borrar su bloque en borrador');
-- Una materia en borrador con algo publicado debajo no se borra, porque el cascade se lo llevaría
select pg_temp.expect(
  pg_temp.st($q$delete from public.subjects where id = pg_temp.h('SD')$q$) = '42501',
  'H4. El instructor borró una materia en borrador con un bloque y una clase publicados');
select pg_temp.expect(
  pg_temp.st($q$insert into public.blocks (subject_id, slug, title, status) values (pg_temp.h('SA'), 'f1b-be2', 'F1B BE2', 'draft')$q$) = 'ok'
  and pg_temp.st($q$insert into public.lessons (block_id, title, status, position)
    values ((select id from public.blocks where slug = 'f1b-be2'), 'F1B Clase viva', 'draft', 1)$q$) = 'ok',
  'H4. El instructor no pudo crear un bloque y una clase en borrador');
-- La aprueba la base, aprobar se prueba en course_approval_test.sql
reset role;
update public.lessons set status = 'published' where title = 'F1B Clase viva';
select pg_temp.as_h('i1');
select pg_temp.expect(
  pg_temp.st($q$delete from public.blocks where slug = 'f1b-be2'$q$) = '42501',
  'H4. El instructor borró un bloque en borrador con una clase publicada debajo');
reset role;
select pg_temp.expect(
  exists (select 1 from public.blocks where slug = 'f1b-be2') and exists (select 1 from public.lessons where title = 'F1B Clase viva'),
  'H4. El bloque en borrador o su clase publicada se perdieron');
select pg_temp.as_h('i1');
-- Una materia en borrador con todo en borrador sí se va con sus bloques y clases
select pg_temp.expect(
  pg_temp.st($q$insert into public.subjects (slug, title, instructor_id, status) values ('f1b-se', 'F1B SE', pg_temp.h('i1'), 'draft')$q$) = 'ok'
  and pg_temp.st($q$insert into public.blocks (subject_id, slug, title, status)
    values ((select id from public.subjects where slug = 'f1b-se'), 'f1b-be', 'F1B BE', 'draft')$q$) = 'ok'
  and pg_temp.st($q$insert into public.lessons (block_id, title, status, position)
    values ((select id from public.blocks where slug = 'f1b-be'), 'F1B Clase vieja', 'draft', 1)$q$) = 'ok',
  'H4. El instructor no pudo crear una materia en borrador completa');
select pg_temp.expect(
  pg_temp.rows_changed($q$delete from public.subjects where slug = 'f1b-se'$q$) = 1,
  'H4. El instructor no pudo borrar su materia en borrador completa');
reset role;
select pg_temp.expect(
  not exists (select 1 from public.blocks where slug = 'f1b-be')
  and not exists (select 1 from public.lessons where title = 'F1B Clase vieja'),
  'H4. Los bloques y las clases de la materia en borrador no se fueron con ella');
rollback;

-- Instructor ajeno
begin;
select pg_temp.as_h('i2');
select pg_temp.expect(
  pg_temp.rows_changed($q$update public.lessons set status = 'draft' where id = pg_temp.h('LA1')$q$) = 0
  and pg_temp.rows_changed($q$update public.lessons set status = 'hidden' where id = pg_temp.h('LA1')$q$) = 0
  and pg_temp.rows_changed($q$delete from public.lessons where id = pg_temp.h('LA3')$q$) = 0
  and pg_temp.rows_changed($q$delete from public.blocks where id = pg_temp.h('BA2')$q$) = 0
  and pg_temp.rows_changed($q$update public.lessons set block_id = pg_temp.h('BB1') where id = pg_temp.h('LA1')$q$) = 0,
  'H4. El instructor ajeno tocó lo de otro');
rollback;

-- Alumno y sin sesión
begin;
select pg_temp.as_h('s1');
select pg_temp.expect(
  pg_temp.rows_changed($q$update public.lessons set status = 'draft' where id = pg_temp.h('LA1')$q$) = 0
  and pg_temp.rows_changed($q$delete from public.lessons where id = pg_temp.h('LA3')$q$) = 0,
  'H4. Un alumno tocó una clase');
select pg_temp.as_anon();
select pg_temp.expect(pg_temp.st($q$update public.lessons set status = 'draft' where id = pg_temp.h('LA1')$q$) = '42501'
  and pg_temp.st($q$delete from public.lessons where id = pg_temp.h('LA3')$q$) = '42501',
  'H4. Sin sesión se tocó una clase');
rollback;

-- Admin y llave de servicio sí pueden
begin;
select pg_temp.as_h('adm');
select pg_temp.expect(
  pg_temp.rows_changed($q$update public.lessons set status = 'draft' where id = pg_temp.h('LA3')$q$) = 1
  and pg_temp.rows_changed($q$delete from public.blocks where id = pg_temp.h('BA2')$q$) = 1,
  'H4. El admin no pudo retirar o borrar lo publicado');
select pg_temp.expect(
  pg_temp.rows_changed($q$update public.subjects set status = 'draft' where id = pg_temp.h('SB')$q$) = 1
  and pg_temp.rows_changed($q$update public.lessons set block_id = pg_temp.h('BB1') where id = pg_temp.h('LA1')$q$) = 1
  and pg_temp.rows_changed($q$update public.blocks set subject_id = pg_temp.h('SB') where id = pg_temp.h('BA1')$q$) = 1,
  'H4. El admin no pudo regresar una materia a borrador ni mover lo publicado');
reset role;
select pg_temp.as_service();
select pg_temp.expect(
  pg_temp.rows_changed($q$update public.lessons set status = 'draft' where id = pg_temp.h('LA5')$q$) = 1
  and pg_temp.rows_changed($q$delete from public.lessons where id = pg_temp.h('LA4')$q$) = 1
  and pg_temp.rows_changed($q$update public.lessons set block_id = pg_temp.h('BA1') where id = pg_temp.h('LB1')$q$) = 1,
  'H4. La llave de servicio no pudo retirar o borrar lo publicado');
rollback;

-- Escondido sigue abierto a quien ya lo compró y sale de la vitrina
begin;
select public.grant_for_order(pg_temp.h('OA'));
select pg_temp.as_h('i1');
update public.lessons set status = 'hidden' where id = pg_temp.h('LA1');
update public.blocks set status = 'hidden' where id = pg_temp.h('BA1');
update public.subjects set status = 'hidden' where id = pg_temp.h('SA');
reset role;
select pg_temp.expect(public.has_access(pg_temp.h('s1'), pg_temp.h('LA1')),
  'H4. Esconder la materia le quitó la clase a quien ya la compró');
select pg_temp.as_anon();
select pg_temp.expect((select count(*) from public.lessons where id = pg_temp.h('LA1')) = 0
  and (select count(*) from public.subjects where id = pg_temp.h('SA')) = 0,
  'H4. Lo escondido sigue en la vitrina');
reset role;
rollback;

-- ===================================================================== H5. is_free_sample y legacy_key
begin;
select pg_temp.as_h('i1');
select pg_temp.expect(pg_temp.st($q$update public.lessons set is_free_sample = true where id = pg_temp.h('LA1')$q$) = '42501',
  'H5. El instructor marcó una clase de muestra');
select pg_temp.expect(
  pg_temp.st($q$insert into public.lessons (block_id, title, is_free_sample) values (pg_temp.h('BA1'), 'Muestra', true)$q$) = '42501',
  'H5. El instructor creó una clase de muestra');
select pg_temp.expect(
  pg_temp.rows_changed($q$update public.lessons set title = 'Mediastino y pleura', is_free_sample = false where id = pg_temp.h('LA1')$q$) = 1
  and pg_temp.st($q$insert into public.lessons (block_id, title) values (pg_temp.h('BA1'), 'Normal')$q$) = 'ok',
  'H5. El instructor ya no puede editar ni crear clases normales');
select pg_temp.expect(pg_temp.st($q$update public.lessons set legacy_key = 'k-1' where id = pg_temp.h('LA1')$q$) = '42501',
  'H5. El instructor escribió legacy_key de una clase');
select pg_temp.expect(pg_temp.st($q$update public.blocks set legacy_key = 'k-2' where id = pg_temp.h('BA1')$q$) = '42501',
  'H5. El instructor escribió legacy_key de un bloque');
select pg_temp.expect(pg_temp.st($q$update public.subjects set legacy_key = 'k-3' where id = pg_temp.h('SA')$q$) = '42501',
  'H5. El instructor escribió legacy_key de una materia');
select pg_temp.expect(pg_temp.st($q$update public.lesson_assets set legacy_key = 'k-4' where id = pg_temp.h('AA1')$q$) = '42501',
  'H5. El instructor escribió legacy_key de un recurso');
select pg_temp.expect(
  pg_temp.st($q$insert into public.blocks (subject_id, slug, title, legacy_key) values (pg_temp.h('SA'), 'k5', 'K5', 'k-5')$q$) = '42501'
  and pg_temp.st($q$insert into public.subjects (slug, title, instructor_id, legacy_key)
    values ('f1b-k6', 'K6', pg_temp.h('i1'), 'k-6')$q$) = '42501',
  'H5. El instructor creó algo con legacy_key');
select pg_temp.expect(
  pg_temp.st($q$insert into public.blocks (subject_id, slug, title) values (pg_temp.h('SA'), 'k7', 'K7')$q$) = 'ok',
  'H5. El instructor ya no puede crear un bloque sin legacy_key');
select pg_temp.as_h('i2');
select pg_temp.expect(
  pg_temp.rows_changed($q$update public.lessons set is_free_sample = true where id = pg_temp.h('LA1')$q$) = 0
  and pg_temp.rows_changed($q$update public.lessons set legacy_key = 'k-8' where id = pg_temp.h('LA1')$q$) = 0,
  'H5. El instructor ajeno cambió una clase');
select pg_temp.as_h('s1');
select pg_temp.expect(
  pg_temp.rows_changed($q$update public.lessons set is_free_sample = true where id = pg_temp.h('LA1')$q$) = 0,
  'H5. Un alumno marcó una clase de muestra');
select pg_temp.as_h('adm');
select pg_temp.expect(
  pg_temp.rows_changed($q$update public.lessons set is_free_sample = true, legacy_key = 'k-9' where id = pg_temp.h('LA1')$q$) = 1
  and pg_temp.rows_changed($q$update public.blocks set legacy_key = 'k-10' where id = pg_temp.h('BA1')$q$) = 1
  and pg_temp.rows_changed($q$update public.subjects set legacy_key = 'k-11' where id = pg_temp.h('SA')$q$) = 1
  and pg_temp.rows_changed($q$update public.lesson_assets set legacy_key = 'k-12' where id = pg_temp.h('AA1')$q$) = 1,
  'H5. El admin no pudo marcar la muestra ni escribir legacy_key');
reset role;
select pg_temp.as_service();
select pg_temp.expect(
  pg_temp.rows_changed($q$update public.lessons set is_free_sample = false, legacy_key = 'k-13' where id = pg_temp.h('LA1')$q$) = 1
  and pg_temp.st($q$insert into public.blocks (subject_id, slug, title, legacy_key) values (pg_temp.h('SA'), 'k14', 'K14', 'k-14')$q$) = 'ok',
  'H5. La llave de servicio no pudo escribir legacy_key ni quitar la muestra');
reset role;
select pg_temp.as_anon();
select pg_temp.expect(pg_temp.st($q$update public.lessons set is_free_sample = true where id = pg_temp.h('LA1')$q$) = '42501',
  'H5. Sin sesión se marcó una clase de muestra');
rollback;

-- ===================================================================== H6. Fugas pequeñas
-- access_grant_subject ya no la ejecuta la sesión, y la política de accesos sigue dando lo suyo a cada quien
select pg_temp.expect(
  not has_function_privilege('authenticated', 'public.access_grant_subject(text, uuid, uuid, uuid)', 'execute')
  and not has_function_privilege('anon', 'public.access_grant_subject(text, uuid, uuid, uuid)', 'execute')
  and not has_function_privilege('service_role', 'public.access_grant_subject(text, uuid, uuid, uuid)', 'execute')
  and not has_function_privilege('authenticated', 'public.can_manage_grant(text, uuid, uuid, uuid)', 'execute')
  and not has_function_privilege('anon', 'public.can_manage_grant(text, uuid, uuid, uuid)', 'execute'),
  'H6. Los permisos de access_grant_subject y can_manage_grant no son los del contrato');
begin;
select public.grant_for_order(pg_temp.h('OA'));
select public.grant_access(pg_temp.h('s2'), 'subject', pg_temp.h('SB'), now(), now() + interval '30 days', 'manual',
  null, null, pg_temp.h('adm'));
select public.grant_access(pg_temp.h('s2'), 'tools', null, now(), now() + interval '30 days', 'manual',
  null, null, pg_temp.h('adm'));
select pg_temp.as_h('i1');
select pg_temp.expect(
  pg_temp.st($q$select public.access_grant_subject('subject', null, null, pg_temp.h('SB'))$q$) = '42501',
  'H6. La sesión ejecutó access_grant_subject');
select pg_temp.expect(
  (select count(*) from public.access_grants where user_id in (pg_temp.h('s1'), pg_temp.h('s2'))) = 0
  and (select count(*) from public.access_grants) = 0,
  'H6. El instructor dueño leyó accesos por la tabla');
select pg_temp.as_h('i2');
select pg_temp.expect(
  (select count(*) from public.access_grants where user_id in (pg_temp.h('s1'), pg_temp.h('s2'))) = 0
  and (select count(*) from public.access_grants) = 0,
  'H6. El instructor ajeno leyó accesos por la tabla');
select pg_temp.as_h('s1');
select pg_temp.expect((select count(*) from public.access_grants) = 0, 'H6. Un alumno leyó accesos por la tabla');
select pg_temp.as_h('adm');
select pg_temp.expect(
  (select count(*) from public.access_grants where user_id in (pg_temp.h('s1'), pg_temp.h('s2'))) = 3,
  'H6. El admin no ve todos los accesos');
select pg_temp.as_anon();
select pg_temp.expect(pg_temp.st('select count(*) from public.access_grants') = '42501', 'H6. anon leyó accesos');
rollback;

-- Un precio programado a futuro no lo ve ni el alumno, ni el instructor ni quien no tiene sesión
begin;
select pg_temp.as_anon();
select pg_temp.expect(
  (select count(*) from public.product_prices where id = pg_temp.h('PRA1')) = 1
  and (select count(*) from public.product_prices where id = pg_temp.h('PRA2')) = 0,
  'H6. Sin sesión se ve un precio futuro, o dejó de verse el vigente');
select pg_temp.as_h('s1');
select pg_temp.expect(
  (select count(*) from public.product_prices where id = pg_temp.h('PRA1')) = 1
  and (select count(*) from public.product_prices where id = pg_temp.h('PRA2')) = 0,
  'H6. Un alumno ve un precio futuro, o dejó de ver el vigente');
select pg_temp.as_h('i1');
select pg_temp.expect((select count(*) from public.product_prices where id = pg_temp.h('PRA2')) = 0,
  'H6. El instructor dueño ve un precio futuro');
select pg_temp.as_h('i2');
select pg_temp.expect((select count(*) from public.product_prices where id = pg_temp.h('PRA2')) = 0,
  'H6. El instructor ajeno ve un precio futuro');
select pg_temp.as_h('adm');
select pg_temp.expect((select count(*) from public.product_prices where id = pg_temp.h('PRA2')) = 1,
  'H6. El admin no ve un precio futuro');
reset role;
select pg_temp.as_service();
select pg_temp.expect((select count(*) from public.product_prices where id = pg_temp.h('PRA2')) = 1,
  'H6. La llave de servicio no ve un precio futuro');
reset role;
rollback;

-- Sin sesión, la vitrina no trae el instructor dueño ni la llave de carga, y el catálogo público sigue leyéndose
begin;
select pg_temp.expect(
  not has_column_privilege('anon', 'public.subjects', 'instructor_id', 'select')
  and not has_column_privilege('anon', 'public.subjects', 'legacy_key', 'select')
  and not has_column_privilege('anon', 'public.blocks', 'legacy_key', 'select')
  and not has_column_privilege('anon', 'public.lessons', 'legacy_key', 'select')
  and has_column_privilege('anon', 'public.subjects', 'title', 'select')
  and has_column_privilege('anon', 'public.blocks', 'title', 'select')
  and has_column_privilege('anon', 'public.lessons', 'title', 'select')
  and has_column_privilege('anon', 'public.lessons', 'is_free_sample', 'select'),
  'H6. Los permisos de columnas de anon no son los del contrato');
select pg_temp.as_anon();
select pg_temp.expect(pg_temp.st('select instructor_id from public.subjects') = '42501',
  'H6. anon leyó subjects.instructor_id');
select pg_temp.expect(pg_temp.st('select legacy_key from public.lessons') = '42501'
  and pg_temp.st('select legacy_key from public.blocks') = '42501'
  and pg_temp.st('select legacy_key from public.subjects') = '42501',
  'H6. anon leyó legacy_key');
select pg_temp.expect(pg_temp.st('select * from public.lessons') = '42501',
  'H6. anon leyó lessons con todas sus columnas');
select pg_temp.expect(
  (select count(*) from public.subjects where id in (pg_temp.h('SA'), pg_temp.h('SB'), pg_temp.h('SD'))) = 2
  and (select count(*) from public.blocks where id in (pg_temp.h('BA1'), pg_temp.h('BA3'), pg_temp.h('BB1'))) = 2
  and (select count(*) from public.lessons where id in (pg_temp.h('LA1'), pg_temp.h('LA2'), pg_temp.h('LB1'))) = 2
  and pg_temp.st('select id, slug, title, description, status, position from public.subjects') = 'ok'
  and pg_temp.st('select id, subject_id, slug, title, description, status, position from public.blocks') = 'ok'
  and pg_temp.st('select id, block_id, title, description, duration_seconds, position, is_free_sample, status from public.lessons') = 'ok',
  'H6. El catálogo público dejó de leerse sin sesión');
select pg_temp.expect(
  (select count(*) from public.products where id in (pg_temp.h('PA'), pg_temp.h('PBk'), pg_temp.h('PL'), pg_temp.h('PP'))) = 4
  and (select count(*) from public.current_product_prices where product_id = pg_temp.h('PA')) = 1,
  'H6. Los productos y precios públicos dejaron de leerse sin sesión');
select pg_temp.as_h('s1');
select pg_temp.expect(pg_temp.st('select instructor_id from public.subjects') = 'ok'
  and pg_temp.st('select id, slug, title, description, status, position from public.subjects') = 'ok',
  'H6. Un alumno con sesión dejó de leer las columnas de materias');
select pg_temp.expect(pg_temp.st('select legacy_key from public.subjects') = '42501'
  and pg_temp.st('select legacy_key from public.blocks') = '42501'
  and pg_temp.st('select legacy_key from public.lessons') = '42501',
  'H6. Un alumno con sesión leyó legacy_key');
select pg_temp.as_h('i1');
select pg_temp.expect(pg_temp.st('select id, block_id, title, description, duration_seconds, position, is_free_sample, status from public.lessons') = 'ok'
  and pg_temp.st('select id, title, instructor_id from public.subjects') = 'ok'
  and pg_temp.st('select * from public.lesson_assets') = 'ok',
  'H6. El instructor dejó de leer sus clases, materias o recursos');
select pg_temp.expect(pg_temp.st('select legacy_key from public.lessons') = '42501',
  'H6. El instructor leyó legacy_key por la API');
rollback;

-- ===================================================================== H7. lesson_assets lleva su fuente
begin;
select pg_temp.expect(
  pg_temp.st($q$insert into public.lesson_assets (lesson_id, kind, part) values (pg_temp.h('LA2'), 'video', 1)$q$) = '23514',
  'H7. Un video sin ninguna fuente pasó');
select pg_temp.expect(
  pg_temp.st($q$insert into public.lesson_assets (lesson_id, kind, part, youtube_id) values (pg_temp.h('LA2'), 'video', 1, 'dQw4w9WgXcQ')$q$) = 'ok',
  'H7. Un video con YouTube no pasó');
select pg_temp.expect(
  pg_temp.st($q$insert into public.lesson_assets (lesson_id, kind, part, bunny_video_id)
    values (pg_temp.h('LA2'), 'video', 2, '2b8f6a2e-1c3d-4e5f-8a9b-0c1d2e3f4a5b')$q$) = 'ok',
  'H7. Un video con Bunny no pasó');
select pg_temp.expect(
  pg_temp.st($q$insert into public.lesson_assets (lesson_id, kind, part) values (pg_temp.h('LA2'), 'pdf', 1)$q$) = '23514',
  'H7. Un PDF sin ruta pasó');
select pg_temp.expect(
  pg_temp.st($q$insert into public.lesson_assets (lesson_id, kind, part) values (pg_temp.h('LA2'), 'image', 1)$q$) = '23514',
  'H7. Una imagen sin ruta pasó');
select pg_temp.expect(
  pg_temp.st($q$insert into public.lesson_assets (lesson_id, kind, part, storage_path) values (pg_temp.h('LA2'), 'pdf', 1, 'f1b/apunte.pdf')$q$) = 'ok'
  and pg_temp.st($q$insert into public.lesson_assets (lesson_id, kind, part, storage_path) values (pg_temp.h('LA2'), 'image', 1, 'f1b/mapa.png')$q$) = 'ok',
  'H7. Un PDF o una imagen con ruta no pasaron');
select pg_temp.expect(
  pg_temp.st($q$insert into public.lesson_assets (lesson_id, kind, part, youtube_id, storage_path)
    values (pg_temp.h('LA2'), 'video', 3, 'dQw4w9WgXcQ', 'f1b/otro.mp4')$q$) = '23514',
  'H7. Un video con ruta de Storage pasó');
select pg_temp.expect(
  pg_temp.st($q$insert into public.lesson_assets (lesson_id, kind, part, youtube_id, storage_path)
    values (pg_temp.h('LA2'), 'pdf', 2, 'dQw4w9WgXcQ', 'f1b/otro.pdf')$q$) = '23514',
  'H7. Un PDF con id de video pasó');
select pg_temp.expect(
  pg_temp.st($q$update public.lesson_assets set youtube_id = null where id = pg_temp.h('AA1')$q$) = '23514',
  'H7. Un video se quedó sin su única fuente');
-- Por rol. El instructor dueño sube bien y mal, el ajeno y el alumno no
select pg_temp.as_h('i1');
select pg_temp.expect(
  pg_temp.st($q$insert into public.lesson_assets (lesson_id, kind, part) values (pg_temp.h('LA3'), 'video', 1)$q$) = '23514'
  and pg_temp.st($q$insert into public.lesson_assets (lesson_id, kind, part, youtube_id) values (pg_temp.h('LA3'), 'video', 1, 'dQw4w9WgXcQ')$q$) = 'ok',
  'H7. El instructor dueño sube un video sin fuente, o ya no puede subir uno con fuente');
select pg_temp.as_h('i2');
select pg_temp.expect(
  pg_temp.st($q$insert into public.lesson_assets (lesson_id, kind, part, youtube_id) values (pg_temp.h('LA3'), 'video', 2, 'dQw4w9WgXcQ')$q$) = '42501',
  'H7. El instructor ajeno subió un video');
select pg_temp.as_h('s1');
select pg_temp.expect(
  pg_temp.st($q$insert into public.lesson_assets (lesson_id, kind, part, youtube_id) values (pg_temp.h('LA3'), 'video', 2, 'dQw4w9WgXcQ')$q$) = '42501',
  'H7. Un alumno subió un video');
select pg_temp.as_h('adm');
select pg_temp.expect(
  pg_temp.st($q$insert into public.lesson_assets (lesson_id, kind, part) values (pg_temp.h('LB1'), 'pdf', 1)$q$) = '23514',
  'H7. El admin subió un PDF sin ruta');
reset role;
select pg_temp.as_service();
select pg_temp.expect(
  pg_temp.st($q$insert into public.lesson_assets (lesson_id, kind, part) values (pg_temp.h('LB1'), 'video', 1)$q$) = '23514',
  'H7. La llave de servicio cargó un video sin fuente');
reset role;
rollback;

select 'TODAS LAS PRUEBAS DEL ENDURECIMIENTO DE F1 PASARON' as resultado;
