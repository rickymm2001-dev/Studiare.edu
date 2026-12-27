-- Pruebas de la encuesta y las reseñas de exalumnos (migración 20270113000001_alumni_reviews.sql). Corre sobre la misma
-- base que las demás, con usuario y materias propios (prefijo ar, datos inventados) y dentro de una sola transacción que se
-- deshace al final, así la bandera, los topes, los registros y la cola quedan como estaban. Una consulta no ve lo que
-- escribe una función volátil llamada en esa misma sentencia, así que cada envío va en una y su comprobación en otra
-- Prueba
--   R1  apagada. La encuesta dice que está cerrada, rechaza el envío y no da reseñas
--   R2  prendida. Ofrece las materias publicadas y las ocultas, sin las de prueba ni los borradores
--   R3  un envío completo queda por revisar, con sus materias, y no sale en lo público
--   R4  al publicarla sale en cada materia marcada y en ninguna otra, sin correo
--   R5  lo que se rechaza con 22023. Nada de eso deja fila
--   R6  el mismo envío dos veces no crea otra
--   R7  con interés en Investigación entra al registro anticipado y se encola su código. Sin interés, no
--   R8  si el registro de Investigación falla, la reseña se guarda y lo dice
--   R9  el freno por huella
--   R10 las funciones del admin. Lista con correo, cambia de estado y borra. Un alumno no puede
--   R11 nadie lee ni escribe las tablas por la API, y las ayudas internas no se ejecutan
\set ON_ERROR_STOP on

create or replace function pg_temp.id(k text) returns uuid language sql immutable as $$
  select ('98' || lpad(case k when 'adm' then 'a1' when 'stu' then 'b1' when 'SA' then 'c1' when 'SB' then 'c2'
    when 'SC' then 'c3' when 'SP' then 'c4' when 'SD' then 'c5' when 'SH' then 'c6' end, 30, '0'))::uuid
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

-- Un envío, como lo hace la página
create or replace function pg_temp.send(
  p_name text default 'Persona Uno', p_email text default null, p_teachers text[] default array['paco_aviles'],
  p_subjects uuid[] default null, p_rating integer default 5, p_body text default 'Me ayudó mucho a entender',
  p_research boolean default false, p_consent boolean default true, p_privacy text default '2026-12-15'
) returns text language sql as $$
  select format('select public.submit_alumni_review(%L, %L, %L, %L, %L, %L, %L, %L, %L)', p_name, p_email, p_teachers,
    coalesce(p_subjects, array[pg_temp.id('SA'), pg_temp.id('SB')]), p_rating, p_body, p_research, p_consent, p_privacy)
$$;

create or replace function pg_temp.flag(p_on boolean) returns void language sql as $$
  insert into public.platform_settings (key, value)
    values ('feature_flags', jsonb_build_object('alumniReviews', p_on, 'courseWaitlist', true))
  on conflict (key) do update set value = platform_settings.value || excluded.value
$$;

begin;

insert into auth.users (id, email) values
  (pg_temp.id('adm'), 'ar-adm@ejemplo.mx'), (pg_temp.id('stu'), 'ar-stu@ejemplo.mx')
  on conflict (id) do nothing;
delete from public.user_roles where user_id in (pg_temp.id('adm'), pg_temp.id('stu'));
insert into public.user_roles (user_id, role) values (pg_temp.id('adm'), 'admin');

insert into public.subjects (id, slug, title, status) values
  (pg_temp.id('SA'), 'ar-materia-a', 'Materia A', 'published'),
  (pg_temp.id('SB'), 'ar-materia-b', 'Materia B', 'published'),
  (pg_temp.id('SC'), 'ar-materia-c', 'Materia C', 'published'),
  (pg_temp.id('SP'), 'prueba-ar', 'Materia de prueba', 'published'),
  (pg_temp.id('SD'), 'ar-borrador', 'Materia en borrador', 'draft'),
  (pg_temp.id('SH'), 'ar-oculta', 'Materia oculta', 'hidden');
delete from public.alumni_review_attempts;
delete from public.course_waitlist_attempts;
update public.upcoming_courses
   set is_listed = true, discount_pct = 15, discount_days = 14, early_code = 'PRUEBA15', early_code_limit = 50,
       early_codes_sent = 0
 where slug = 'investigacion';

-- ===================================================================== R1. Apagada
select pg_temp.flag(false);
select pg_temp.as_anon();
select pg_temp.expect(
  (select o ->> 'open' = 'false' and o -> 'subjects' = '[]'::jsonb from public.alumni_survey_options() as o),
  'R1. Apagada debía decir que está cerrada');
select pg_temp.expect(pg_temp.state(pg_temp.send()) = 'P0002', 'R1. Apagada aceptó un envío');
reset role;

-- ===================================================================== R2. Prendida
select pg_temp.flag(true);
select pg_temp.as_anon();
select pg_temp.expect(
  (select o ->> 'open' = 'true' and o ->> 'researchOpen' = 'true' and o ->> 'researchDiscountPct' = '15'
     and o -> 'subjects' @> jsonb_build_array(jsonb_build_object('title', 'Materia A'))
     and o -> 'subjects' @> jsonb_build_array(jsonb_build_object('title', 'Materia oculta'))
     and not o -> 'subjects' @> jsonb_build_array(jsonb_build_object('title', 'Materia de prueba'))
     and not o -> 'subjects' @> jsonb_build_array(jsonb_build_object('title', 'Materia en borrador'))
   from public.alumni_survey_options() as o),
  'R2. Las opciones no son las esperadas');

-- ===================================================================== R3. Un envío
select pg_temp.expect(
  (select r = '{"ok": true, "research": "none"}'::jsonb
     from public.submit_alumni_review(E'  Ana ​  Pérez ', ' ANA@Ejemplo.MX ', array['paco_aviles', 'joss_millet', 'paco_aviles'],
       array[pg_temp.id('SA'), pg_temp.id('SB'), pg_temp.id('SA')], 5, E'Entendí todo.\r\nMuy claro.', false, true, '2026-12-15') as r),
  'R3. La respuesta del envío no es la esperada');
select pg_temp.expect((select count(*) = 0 from public.public_alumni_reviews(pg_temp.id('SA'))), 'R3. Salió sin aprobar');
reset role;
select pg_temp.expect(
  (select r.name = 'Ana Pérez' and r.email_norm = 'ana@ejemplo.mx' and r.teachers = array['joss_millet', 'paco_aviles']
     and r.body = E'Entendí todo.\nMuy claro.' and r.status = 'pending' and not r.research_interest
     and (select count(*) from public.alumni_review_subjects rs where rs.review_id = r.id) = 2
   from public.alumni_reviews r where r.email_norm = 'ana@ejemplo.mx'),
  'R3. La fila no quedó como se esperaba');

-- ===================================================================== R10 y R4. Publicar
select pg_temp.as_user('stu');
select pg_temp.expect(
  pg_temp.state('select * from public.admin_list_alumni_reviews()') = '42501'
  and pg_temp.state(format('select public.admin_set_alumni_review_status(%L, %L)', gen_random_uuid(), 'published')) = '42501'
  and pg_temp.state(format('select public.admin_remove_alumni_review(%L)', gen_random_uuid())) = '42501',
  'R10. Un alumno usó las funciones del admin');
reset role;
select pg_temp.as_user('adm');
select pg_temp.expect(
  (select l.email = 'ana@ejemplo.mx' and l.subjects = array['Materia A', 'Materia B'] and l.total >= 1
     from public.admin_list_alumni_reviews('pending') l where l.display_name = 'Ana Pérez'),
  'R10. La lista del admin no trae la reseña');
select pg_temp.expect(
  (select public.admin_set_alumni_review_status(l.id, 'published')
     from public.admin_list_alumni_reviews('pending') l where l.display_name = 'Ana Pérez'),
  'R10. No se pudo publicar');
select pg_temp.expect(
  pg_temp.state(format('select public.admin_set_alumni_review_status(%L, %L)', gen_random_uuid(), 'otro')) = '22023',
  'R10. Aceptó un estado que no existe');
reset role;
select pg_temp.as_anon();
select pg_temp.expect(
  (select count(*) = 1 from public.public_alumni_reviews(pg_temp.id('SA')))
  and (select count(*) = 1 from public.public_alumni_reviews(pg_temp.id('SB')))
  and (select count(*) = 0 from public.public_alumni_reviews(pg_temp.id('SC'))),
  'R4. Debía salir en las dos materias marcadas y en ninguna otra');
select pg_temp.expect(
  (select to_jsonb(p)::text not like '%ejemplo.mx%' from public.public_alumni_reviews(pg_temp.id('SA')) p),
  'R4. La lectura pública trae el correo');

-- ===================================================================== R5. Lo que se rechaza
select pg_temp.expect(pg_temp.state(pg_temp.send(p_consent => false)) = '22023', 'R5. Sin permiso');
select pg_temp.expect(pg_temp.state(pg_temp.send(p_name => '  ')) = '22023', 'R5. Sin nombre');
select pg_temp.expect(pg_temp.state(pg_temp.send(p_name => 'yo@correo.mx')) = '22023', 'R5. Correo en el nombre');
select pg_temp.expect(pg_temp.state(pg_temp.send(p_email => 'nada')) = '22023', 'R5. Correo inválido');
select pg_temp.expect(pg_temp.state(pg_temp.send(p_teachers => '{}')) = '22023', 'R5. Sin tutor');
select pg_temp.expect(pg_temp.state(pg_temp.send(p_teachers => array['otro'])) = '22023', 'R5. Tutor que no existe');
select pg_temp.expect(pg_temp.state(pg_temp.send(p_subjects => '{}')) = '22023', 'R5. Sin materias');
select pg_temp.expect(pg_temp.state(pg_temp.send(p_subjects => array[pg_temp.id('SD')])) = '22023', 'R5. Materia en borrador');
select pg_temp.expect(pg_temp.state(pg_temp.send(p_subjects => array[pg_temp.id('SP')])) = '22023', 'R5. Materia de prueba');
select pg_temp.expect(pg_temp.state(pg_temp.send(p_subjects => array[null::uuid])) = '22023', 'R5. Materia nula');
select pg_temp.expect(pg_temp.state(pg_temp.send(p_rating => 0)) = '22023', 'R5. Cero estrellas');
select pg_temp.expect(pg_temp.state(pg_temp.send(p_rating => 6)) = '22023', 'R5. Seis estrellas');
select pg_temp.expect(pg_temp.state(pg_temp.send(p_body => 'Bien')) = '22023', 'R5. Reseña corta');
select pg_temp.expect(pg_temp.state(pg_temp.send(p_body => repeat('a', 501))) = '22023', 'R5. Reseña larga');
select pg_temp.expect(pg_temp.state(pg_temp.send(p_body => 'Llámame al 55 1234 5678')) = '22023', 'R5. Teléfono en la reseña');
select pg_temp.expect(pg_temp.state(pg_temp.send(p_research => true)) = '22023', 'R5. Investigación sin correo');
select pg_temp.expect(pg_temp.state(pg_temp.send(p_privacy => 'x')) = '22023', 'R5. Versión del aviso');
reset role;
select pg_temp.expect((select count(*) = 1 from public.alumni_reviews where name in ('Ana Pérez', 'Persona Uno')),
  'R5. Un rechazo dejó fila');

-- ===================================================================== R4. Una materia oculta
-- Se puede marcar, y su reseña publicada espera a que la materia vuelva a la tienda
select pg_temp.as_anon();
select pg_temp.expect(
  pg_temp.state(pg_temp.send(p_name => 'Persona Oculta', p_subjects => array[pg_temp.id('SH')])) = 'ok',
  'R4. No dejó marcar una materia oculta');
reset role;
update public.alumni_reviews set status = 'published' where name = 'Persona Oculta';
select pg_temp.as_anon();
select pg_temp.expect((select count(*) = 0 from public.public_alumni_reviews(pg_temp.id('SH'))),
  'R4. Salió en una materia oculta');
reset role;
update public.subjects set status = 'published' where id = pg_temp.id('SH');
select pg_temp.as_anon();
select pg_temp.expect((select count(*) = 1 from public.public_alumni_reviews(pg_temp.id('SH'))),
  'R4. No salió al publicar la materia');
reset role;

-- ===================================================================== R6. Dos veces lo mismo
select pg_temp.as_anon();
select pg_temp.expect(pg_temp.state(pg_temp.send()) = 'ok' and pg_temp.state(pg_temp.send()) = 'ok', 'R6. Un reenvío falló');
reset role;
select pg_temp.expect((select count(*) = 1 from public.alumni_reviews where name = 'Persona Uno'), 'R6. Se duplicó');
select pg_temp.expect(
  not exists (select 1 from public.course_waitlist where email_norm = 'ana@ejemplo.mx'),
  'R7. Sin interés no debía entrar al registro de Investigación');

-- ===================================================================== R7. Interés en Investigación
select pg_temp.as_anon();
select pg_temp.expect(
  (select r ->> 'research' = 'joined' from public.submit_alumni_review('Persona Dos', 'dos@ejemplo.mx', array['joss_millet'],
     array[pg_temp.id('SC')], 4, 'Aprendí muchísimo con ellos', true, true, '2026-12-15') as r),
  'R7. No entró al registro de Investigación');
reset role;
select pg_temp.expect(
  -- Desde 20270212000001 la marca de la encuesta va en source. Esta, la de /resena, es la de Paco. Sin motivo queda Otro
  (select w.interest = 'other' and w.interest_other is null and w.source = 'survey_paco' and w.early_code_at is not null
     from public.course_waitlist w where w.email_norm = 'dos@ejemplo.mx')
  and (select count(*) = 1 from public.email_outbox o join public.course_waitlist w on w.id = o.recipient_waitlist
        where w.email_norm = 'dos@ejemplo.mx' and o.kind = 'waitlist_early_code'),
  'R7. El registro o su código no quedaron');

-- Sin códigos, la encuesta deja de ofrecer descuento
update public.upcoming_courses set early_codes_sent = early_code_limit where slug = 'investigacion';
select pg_temp.as_anon();
select pg_temp.expect(
  (select o ->> 'researchOpen' = 'true' and o ->> 'researchDiscountPct' = '0' from public.alumni_survey_options() as o),
  'R7. Sin códigos no debía ofrecer descuento');
reset role;

-- ===================================================================== R8. Investigación cerrada
update public.upcoming_courses set is_listed = false where slug = 'investigacion';
select pg_temp.as_anon();
select pg_temp.expect(
  (select o ->> 'researchOpen' = 'false' from public.alumni_survey_options() as o),
  'R8. Con el curso cerrado no debía preguntar');
select pg_temp.expect(
  (select r ->> 'research' = 'failed' from public.submit_alumni_review('Persona Tres', 'tres@ejemplo.mx', array['joss_millet'],
     array[pg_temp.id('SC')], 4, 'Aprendí muchísimo con ellos', true, true, '2026-12-15') as r),
  'R8. Debía decir que el registro falló');
reset role;
select pg_temp.expect((select count(*) = 1 from public.alumni_reviews where name = 'Persona Tres'), 'R8. Se perdió la reseña');

-- ===================================================================== R9. Freno
delete from public.alumni_review_attempts;
update public.platform_settings set value = '{"perIpPerHour": 2, "globalPerHour": 2000}'::jsonb where key = 'alumni_review_limits';
select pg_temp.as_anon();
select pg_temp.expect(pg_temp.state(pg_temp.send(p_name => 'Persona Cuatro')) = 'ok', 'R9. El primero');
select pg_temp.expect(pg_temp.state(pg_temp.send(p_name => 'Persona Cinco')) = 'ok', 'R9. El segundo');
select pg_temp.expect(pg_temp.state(pg_temp.send(p_name => 'Persona Seis')) = '54000', 'R9. El tercero debía frenarse');
reset role;

-- ===================================================================== R10. Borrar
select pg_temp.as_user('adm');
select pg_temp.expect(
  (select public.admin_remove_alumni_review(l.id) from public.admin_list_alumni_reviews('published') l
    where l.display_name = 'Ana Pérez'),
  'R10. No se pudo borrar');
reset role;
select pg_temp.expect(
  not exists (select 1 from public.alumni_reviews where name = 'Ana Pérez')
  and not exists (select 1 from public.alumni_review_subjects rs
                   where not exists (select 1 from public.alumni_reviews r where r.id = rs.review_id)),
  'R10. Quedó algo de la reseña borrada');

-- ===================================================================== R11. Permisos
select pg_temp.expect(
  not exists (
    select 1 from unnest(array['anon', 'authenticated']) as role,
      unnest(array['public.alumni_reviews', 'public.alumni_review_subjects', 'public.alumni_review_attempts']) as tbl,
      unnest(array['select', 'insert', 'update', 'delete']) as priv
    where has_table_privilege(role, tbl, priv))
  and not exists (
    select 1 from unnest(array['anon', 'authenticated']) as role,
      unnest(array['public.alumni_reviews_enabled()', 'public.alumni_review_limits()', 'public.alumni_survey_subject(uuid)']) as fn
    where has_function_privilege(role, fn, 'execute'))
  and not has_function_privilege('anon', 'public.admin_list_alumni_reviews(text, integer, integer)', 'execute')
  and not has_function_privilege('anon', 'public.admin_set_alumni_review_status(uuid, text)', 'execute')
  and not has_function_privilege('anon', 'public.admin_remove_alumni_review(uuid)', 'execute'),
  'R11. Hay permisos de más');

rollback;

\echo 'TODAS LAS PRUEBAS DE LAS RESENAS DE EXALUMNOS PASARON'
