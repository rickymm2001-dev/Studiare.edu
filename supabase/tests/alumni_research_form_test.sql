-- Pruebas de las preguntas de Investigación dentro de las encuestas de exalumnos (migración
-- 20270212000001_alumni_research_form.sql). Misma base que las demás, con usuarios y materias propios (prefijo 96, datos
-- inventados) y dentro de una transacción que se deshace al final. Cada envío va en su sentencia y su comprobación en otra
-- Prueba
--   F1  las opciones dicen que la base ya guarda las preguntas
--   F2  una reseña de Noé con Sí guarda para qué le interesa y su etapa, y el registro queda marcado survey_noe
--   F3  la general con Otro guarda su texto, sin etapa, marcada survey_paco
--   F4  un motivo o una etapa que no están en la lista se rechazan sin dejar reseña
--   F5  quien ya estaba registrado por su cuenta se queda como estaba, sin marca
--   F6  la página anterior, que manda nueve parámetros con nombre, sigue funcionando y queda en Otro
--   F7  solo hay una submit_alumni_review, y admin_waitlist_origins es solo del admin
--   F8  nadie escribe la marca desde la API
\set ON_ERROR_STOP on

create or replace function pg_temp.id(k text) returns uuid language sql immutable as $$
  select ('96' || lpad(case k when 'noe' then 'a1' when 'otro' then 'a2' when 'adm' then 'a3' when 'st1' then 'a4'
    when 'FA' then 'c1' when 'FB' then 'c2' end, 30, '0'))::uuid
$$;

create or replace function pg_temp.as_anon() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  execute 'set local role anon';
end $$;

create or replace function pg_temp.as_user(k text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', pg_temp.id(k)::text, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  execute 'set local role authenticated';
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

insert into auth.users (id, email) values
  (pg_temp.id('noe'), 'fr-noe@ejemplo.mx'), (pg_temp.id('otro'), 'fr-otro@ejemplo.mx'),
  (pg_temp.id('adm'), 'fr-admin@ejemplo.mx'), (pg_temp.id('st1'), 'fr-alumno@ejemplo.mx')
  on conflict (id) do nothing;
update public.user_roles set role = 'admin' where user_id = pg_temp.id('adm');
insert into public.subjects (id, slug, title, status, instructor_id) values
  (pg_temp.id('FA'), 'fr-fisiologia', 'Fr Fisiología', 'published', pg_temp.id('noe')),
  (pg_temp.id('FB'), 'fr-anatomia', 'Fr Anatomía', 'published', pg_temp.id('otro'));
delete from public.alumni_review_teachers;
insert into public.alumni_review_teachers (teacher, instructor_id) values ('noe_ceballos', pg_temp.id('noe'));
insert into public.platform_settings (key, value)
  values ('feature_flags', '{"alumniReviews": true, "courseWaitlist": true}'::jsonb)
  on conflict (key) do update set value = platform_settings.value || excluded.value;
insert into public.platform_settings (key, value)
  values ('waitlist_limits', '{"perIpPerHour": 1000, "globalPerHour": 100000}'::jsonb)
  on conflict (key) do update set value = excluded.value;
delete from public.alumni_review_attempts;
delete from public.course_waitlist_attempts;
update public.upcoming_courses
   set is_listed = true, discount_pct = 15, discount_days = 14, early_code = 'PRUEBA15', early_code_limit = 50,
       early_codes_sent = 0
 where slug = 'investigacion';

-- ===================================================================== F1. Las opciones
select pg_temp.as_anon();
select pg_temp.expect(
  (select (o ->> 'researchQuestions')::boolean and (o ->> 'researchOpen')::boolean from public.alumni_survey_options() as o),
  'F1. Las opciones no dicen que la base guarda las preguntas de Investigación');

-- ===================================================================== F2. Noé, con motivo y etapa
select pg_temp.expect(
  (select r ->> 'research' = 'joined' from public.submit_alumni_review('Alumna Fr Noé', 'fr-noe-uno@ejemplo.mx',
     array['noe_ceballos'], array[pg_temp.id('FA')], 5, 'Explica clarísimo y con calma', true, true, '2026-12-15',
     'thesis', 'no debía guardarse sin Otro', 'clinical') as r),
  'F2. La reseña de Noé con Sí no entró al registro');
reset role;
select pg_temp.expect(
  (select w.interest = 'thesis' and w.interest_other is null and w.stage = 'clinical' and w.source = 'survey_noe'
     and w.early_code_at is not null
   from public.course_waitlist w where w.email_norm = 'fr-noe-uno@ejemplo.mx'),
  'F2. El registro no guardó el motivo, la etapa o la marca de Noé');
select pg_temp.expect(
  (select count(*) = 1 from public.alumni_reviews r where r.email_norm = 'fr-noe-uno@ejemplo.mx' and r.research_interest),
  'F2. La reseña no quedó');

-- ===================================================================== F3. La general, con Otro
select pg_temp.as_anon();
select pg_temp.expect(
  (select r ->> 'research' = 'joined' from public.submit_alumni_review('Alumno Fr General', 'fr-general@ejemplo.mx',
     array['paco_aviles'], array[pg_temp.id('FB')], 4, 'Muy buenas clases de repaso', true, true, '2026-12-15',
     'other', ' Para un congreso ', null) as r),
  'F3. La encuesta general con Sí no entró al registro');
reset role;
select pg_temp.expect(
  (select w.interest = 'other' and w.interest_other = 'Para un congreso' and w.stage is null and w.source = 'survey_paco'
   from public.course_waitlist w where w.email_norm = 'fr-general@ejemplo.mx'),
  'F3. El registro de la general no quedó con Otro, su texto y la marca de Paco');

-- ===================================================================== F4. Lo que se rechaza
select pg_temp.as_anon();
select pg_temp.expect(
  pg_temp.state(format('select public.submit_alumni_review(%L, %L, %L, %L, 4, %L, true, true, %L, %L, null, null)',
    'Persona Fr Ajena', 'fr-ajena@ejemplo.mx', array['paco_aviles'], array[pg_temp.id('FB')], 'No debía guardarse esta',
    '2026-12-15', 'congreso')) = '22023',
  'F4. Aceptó un motivo que no está en la lista');
select pg_temp.expect(
  pg_temp.state(format('select public.submit_alumni_review(%L, %L, %L, %L, 4, %L, true, true, %L, %L, null, %L)',
    'Persona Fr Ajena', 'fr-ajena@ejemplo.mx', array['paco_aviles'], array[pg_temp.id('FB')], 'Tampoco debía guardarse',
    '2026-12-15', 'publish', 'astronauta')) = '22023',
  'F4. Aceptó una etapa que no está en la lista');
reset role;
select pg_temp.expect(
  (select count(*) = 0 from public.alumni_reviews where name = 'Persona Fr Ajena')
  and not exists (select 1 from public.course_waitlist where email_norm = 'fr-ajena@ejemplo.mx'),
  'F4. Un envío rechazado dejó fila');

-- ===================================================================== F5. Ya estaba registrado por su cuenta
select pg_temp.as_anon();
select public.join_course_waitlist('investigacion', 'Ya Registrada Fr', 'fr-antes@ejemplo.mx', 'publish', null,
  'internship', true, '2026-12-15', null);
select pg_temp.expect(
  (select r ->> 'research' = 'joined' from public.submit_alumni_review('Ya Registrada Fr', 'fr-antes@ejemplo.mx',
     array['paco_aviles'], array[pg_temp.id('FB')], 5, 'Me encantó el repaso de anatomía', true, true, '2026-12-15',
     'thesis', null, 'clinical') as r),
  'F5. La reseña de quien ya estaba registrado no contestó joined');
reset role;
select pg_temp.expect(
  (select count(*) = 1 and bool_and(w.interest = 'publish' and w.stage = 'internship' and w.source is null)
   from public.course_waitlist w where w.email_norm = 'fr-antes@ejemplo.mx'),
  'F5. El registro que ya estaba cambió o quedó marcado como si viniera de la encuesta');

-- ===================================================================== F6. La página anterior
select pg_temp.as_anon();
select pg_temp.expect(
  (select r ->> 'research' = 'joined' from public.submit_alumni_review(
     p_name => 'Alumno Fr Anterior', p_email => 'fr-anterior@ejemplo.mx', p_teachers => array['joss_millet'],
     p_subjects => array[pg_temp.id('FB')], p_rating => 4, p_body => 'Aprendí muchísimo con ellos', p_research => true,
     p_consent => true, p_privacy_version => '2026-12-15') as r),
  'F6. La llamada con nueve parámetros dejó de funcionar');
reset role;
select pg_temp.expect(
  (select w.interest = 'other' and w.interest_other is null and w.stage is null and w.source = 'survey_paco'
   from public.course_waitlist w where w.email_norm = 'fr-anterior@ejemplo.mx'),
  'F6. El registro de la página anterior no quedó en Otro con la marca de Paco');

-- ===================================================================== F7. Funciones
select pg_temp.expect(
  (select count(*) = 1 from pg_proc where pronamespace = 'public'::regnamespace and proname = 'submit_alumni_review'),
  'F7. Quedó más de una submit_alumni_review');
select pg_temp.expect(
  has_function_privilege('anon', 'public.submit_alumni_review(text, text, text[], uuid[], integer, text, boolean, boolean, text, text, text, text)', 'execute')
  and not has_function_privilege('anon', 'public.admin_waitlist_origins(uuid[])', 'execute')
  and has_function_privilege('authenticated', 'public.admin_waitlist_origins(uuid[])', 'execute'),
  'F7. Los permisos de las funciones no son los esperados');
select array_agg(w.id) as ids from public.course_waitlist w
 where w.email_norm in ('fr-noe-uno@ejemplo.mx', 'fr-general@ejemplo.mx', 'fr-antes@ejemplo.mx') \gset
select pg_temp.as_user('st1');
select pg_temp.expect(pg_temp.state(format('select * from public.admin_waitlist_origins(%L)', :'ids')) = '42501',
  'F7. Un alumno leyó de qué encuesta viene cada registro');
reset role;
select pg_temp.as_user('adm');
select pg_temp.expect(
  (select count(*) = 2
     and bool_or(o.source = 'survey_noe') and bool_or(o.source = 'survey_paco')
   from public.admin_waitlist_origins(:'ids'::uuid[]) as o),
  'F7. El admin no ve la marca de los registros que vienen de una encuesta, o ve una de más');
reset role;

-- ===================================================================== F8. La marca no se escribe desde la API
select pg_temp.expect(
  not has_column_privilege('anon', 'public.course_waitlist', 'source', 'update')
  and not has_column_privilege('authenticated', 'public.course_waitlist', 'source', 'update')
  and not has_column_privilege('anon', 'public.course_waitlist', 'source', 'insert'),
  'F8. La marca de la encuesta se puede escribir desde la API');

rollback;

\echo 'TODAS LAS PRUEBAS DE LAS PREGUNTAS DE INVESTIGACION PASARON'
