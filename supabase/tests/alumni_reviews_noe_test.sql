-- Pruebas de la encuesta de alumnos de Noé (migración 20270211000001_alumni_reviews_noe.sql). Misma base que las demás,
-- con usuarios y materias propios (prefijo an, datos inventados) y dentro de una transacción que se deshace al final.
-- Cada envío va en su sentencia y su comprobación en otra
-- Prueba
--   N1  cada materia de las opciones dice qué tutor con encuesta propia la da, o null
--   N2  una reseña solo de Noé con interés en Investigación se guarda y entra al registro marcado survey_noe (desde
--       20270212000001 la marca va en course_waitlist.source y no en la nota de Otro)
--   N3  una reseña solo de Noé no puede marcar una materia que no es suya, ni un tutor que no existe. No deja fila
--   N4  la encuesta general sigue igual y marca sus registros survey_paco
--   N5  nadie lee la tabla de tutores por la API ni corre la ayuda interna
\set ON_ERROR_STOP on

create or replace function pg_temp.id(k text) returns uuid language sql immutable as $$
  select ('97' || lpad(case k when 'noe' then 'a1' when 'otro' then 'a2' when 'NA' then 'c1' when 'NB' then 'c2'
    when 'NH' then 'c3' end, 30, '0'))::uuid
$$;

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

insert into auth.users (id, email) values
  (pg_temp.id('noe'), 'an-noe@ejemplo.mx'), (pg_temp.id('otro'), 'an-otro@ejemplo.mx')
  on conflict (id) do nothing;
insert into public.subjects (id, slug, title, status, instructor_id) values
  (pg_temp.id('NA'), 'an-fisiologia', 'An Fisiología', 'published', pg_temp.id('noe')),
  (pg_temp.id('NB'), 'an-anatomia', 'An Anatomía', 'published', pg_temp.id('otro')),
  (pg_temp.id('NH'), 'an-farmacologia', 'An Farmacología', 'hidden', pg_temp.id('noe'));
delete from public.alumni_review_teachers;
insert into public.alumni_review_teachers (teacher, instructor_id) values ('noe_ceballos', pg_temp.id('noe'));
insert into public.platform_settings (key, value)
  values ('feature_flags', '{"alumniReviews": true, "courseWaitlist": true}'::jsonb)
  on conflict (key) do update set value = platform_settings.value || excluded.value;
delete from public.alumni_review_attempts;
delete from public.course_waitlist_attempts;
update public.upcoming_courses
   set is_listed = true, discount_pct = 15, discount_days = 14, early_code = 'PRUEBA15', early_code_limit = 50,
       early_codes_sent = 0
 where slug = 'investigacion';

-- ===================================================================== N1. Opciones con tutor
select pg_temp.as_anon();
select pg_temp.expect(
  (select o -> 'subjects' @> jsonb_build_array(jsonb_build_object('title', 'An Fisiología', 'teacher', 'noe_ceballos'))
     and o -> 'subjects' @> jsonb_build_array(jsonb_build_object('title', 'An Farmacología', 'teacher', 'noe_ceballos'))
     and o -> 'subjects' @> jsonb_build_array(jsonb_build_object('title', 'An Anatomía', 'teacher', null))
   from public.alumni_survey_options() as o),
  'N1. Las materias no dicen su tutor');

-- ===================================================================== N2. Reseña de Noé con interés en Investigación
select pg_temp.expect(
  (select r ->> 'research' = 'joined' from public.submit_alumni_review('Alumna De Noé', 'noe-uno@ejemplo.mx',
     array['noe_ceballos'], array[pg_temp.id('NA'), pg_temp.id('NH')], 5, 'Explica clarísimo y con calma', true, true,
     '2026-12-15') as r),
  'N2. La reseña de Noé no entró al registro de Investigación');
reset role;
select pg_temp.expect(
  (select r.teachers = array['noe_ceballos'] and r.rating = 5 and r.research_interest and r.status = 'pending'
     and (select count(*) from public.alumni_review_subjects rs where rs.review_id = r.id) = 2
   from public.alumni_reviews r where r.email_norm = 'noe-uno@ejemplo.mx'),
  'N2. La fila de la reseña de Noé no quedó como se esperaba');
select pg_temp.expect(
  (select w.interest = 'other' and w.interest_other is null and w.source = 'survey_noe'
     from public.course_waitlist w where w.email_norm = 'noe-uno@ejemplo.mx'),
  'N2. El registro de Investigación no dice que viene de la encuesta de Noé');

-- ===================================================================== N3. Lo que se rechaza
select pg_temp.as_anon();
select pg_temp.expect(
  pg_temp.state(format('select public.submit_alumni_review(%L, null, %L, %L, 4, %L, false, true, %L)', 'Persona Ajena',
    array['noe_ceballos'], array[pg_temp.id('NA'), pg_temp.id('NB')], 'No debía guardarse esta', '2026-12-15')) = '22023',
  'N3. Una reseña de Noé aceptó una materia que no es suya');
select pg_temp.expect(
  pg_temp.state(format('select public.submit_alumni_review(%L, null, %L, %L, 4, %L, false, true, %L)', 'Persona Ajena',
    array['otro_tutor'], array[pg_temp.id('NA')], 'Tampoco debía guardarse', '2026-12-15')) = '22023',
  'N3. Aceptó un tutor que no existe');
reset role;
select pg_temp.expect((select count(*) = 0 from public.alumni_reviews where name = 'Persona Ajena'),
  'N3. Un envío rechazado dejó fila');

-- ===================================================================== N4. La encuesta general no cambia
select pg_temp.as_anon();
select pg_temp.expect(
  (select r ->> 'research' = 'joined' from public.submit_alumni_review('Alumno General', 'general-uno@ejemplo.mx',
     array['paco_aviles'], array[pg_temp.id('NB')], 4, 'Muy buenas clases de repaso', true, true, '2026-12-15') as r),
  'N4. La encuesta general dejó de aceptar su envío');
reset role;
select pg_temp.expect(
  (select w.interest_other is null and w.source = 'survey_paco' from public.course_waitlist w
    where w.email_norm = 'general-uno@ejemplo.mx'),
  'N4. El registro de la encuesta general no dice que viene de la de Paco');

-- ===================================================================== N5. Permisos
select pg_temp.expect(
  not exists (
    select 1 from unnest(array['anon', 'authenticated']) as role,
      unnest(array['select', 'insert', 'update', 'delete']) as priv
    where has_table_privilege(role, 'public.alumni_review_teachers', priv))
  and not has_function_privilege('anon', 'public.alumni_subject_teacher(uuid)', 'execute')
  and not has_function_privilege('authenticated', 'public.alumni_subject_teacher(uuid)', 'execute'),
  'N5. Hay permisos de más');

rollback;

\echo 'TODAS LAS PRUEBAS DE LA ENCUESTA DE NOE PASARON'
