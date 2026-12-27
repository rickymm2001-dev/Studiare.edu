-- La encuesta de exalumnos de Noé Ceballos (/resena/noe). Pedido de Ricardo del 27 de diciembre de 2026. Es la misma
-- encuesta de /resena (20270113000001_alumni_reviews.sql, docs/RESENAS_EXALUMNOS.md) pero solo para quien tomó clase con
-- Noé. No pregunta quién dio la clase, ofrece solo los cursos de Noé, pide estrellas y reseña y, antes de enviar, si le
-- interesa el curso de Investigación. Quien dice que sí entra al registro anticipado marcado con la encuesta de la que
-- viene, «Encuesta de Noé» o «Encuesta de Paco» (la de /resena, que manda Paco). Lo pidió Ricardo el mismo día, para
-- saber cuántos interesados en Investigación salen de cada uno. Administración lo enseña en la columna «Viene de»
--
-- Qué cambia
--   - alumni_review_teachers liga la clave de un tutor de la encuesta con su cuenta de instructor. Nace con Noé, tomado de
--     su perfil público (noeceballos). Si el perfil no existe, no inserta nada y su encuesta se queda cerrada
--   - alumni_subject_teacher(materia), ayuda interna. Qué tutor de la encuesta da esa materia, por su instructor
--   - alumni_reviews.teachers acepta noe_ceballos, hasta tres tutores
--   - alumni_survey_options() redefinida, misma firma. Cada materia trae además su tutor (teacher), o null si no tiene.
--     La página filtra con eso, así no hace falta otra función abierta a visitantes
--   - submit_alumni_review redefinida, misma firma. Acepta noe_ceballos, y una reseña de un solo tutor con encuesta
--     propia solo puede marcar materias suyas. La nota del registro de Investigación dice de qué encuesta viene
--   - Los registros que ya habían llegado de /resena, con la nota «Encuesta de exalumnos», pasan a «Encuesta de Paco».
--     Solo cambia esa nota interna, nada de lo que escribió la persona
--
-- Lo demás (lectura pública, Administración, bandera alumniReviews, topes) no cambia. Es idempotente. Se corre después de
-- 20270210000001_instructor_payouts.sql
--
-- Deshacer
--   volver a correr las definiciones de alumni_survey_options y submit_alumni_review de 20270113000001,
--   update public.course_waitlist set interest_other = 'Encuesta de exalumnos'
--    where interest = 'other' and interest_other = 'Encuesta de Paco';
--   y después
--   drop function public.alumni_subject_teacher(uuid); drop table public.alumni_review_teachers;
--   y regresar el check alumni_reviews_teachers_check a los dos tutores si no hay reseñas de Noé

-- ===================================================================== Tutores con encuesta propia
create table if not exists public.alumni_review_teachers (
  -- Sumar un tutor es cambiar este check, el de alumni_reviews.teachers y ALUMNI_TEACHERS en la app
  teacher text primary key check (teacher in ('noe_ceballos')),
  instructor_id uuid not null unique references auth.users (id) on delete cascade
);
alter table public.alumni_review_teachers enable row level security;
revoke all on public.alumni_review_teachers from public, anon, authenticated, service_role;

insert into public.alumni_review_teachers (teacher, instructor_id)
  select 'noe_ceballos', ip.user_id from public.instructor_profiles ip
   where ip.slug = 'noeceballos' or ip.approved_slug = 'noeceballos'
   order by ip.created_at
   limit 1
  on conflict (teacher) do nothing;

alter table public.alumni_reviews drop constraint if exists alumni_reviews_teachers_check;
alter table public.alumni_reviews add constraint alumni_reviews_teachers_check check (
  cardinality(teachers) between 1 and 3 and teachers <@ array['joss_millet', 'paco_aviles', 'noe_ceballos']);

-- ===================================================================== Los registros que ya estaban
update public.course_waitlist set interest_other = 'Encuesta de Paco'
 where interest = 'other' and interest_other = 'Encuesta de exalumnos';

-- ===================================================================== Ayuda interna
create or replace function public.alumni_subject_teacher(p_subject uuid) returns text
language sql stable security definer set search_path = public, pg_temp as $$
  select t.teacher
    from public.subjects s
    join public.alumni_review_teachers t on t.instructor_id = s.instructor_id
   where s.id = p_subject
$$;

-- ===================================================================== Lo público
-- Igual que antes, y cada materia dice qué tutor con encuesta propia la da
create or replace function public.alumni_survey_options() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_subjects jsonb;
  v_pct integer;
  v_open boolean;
begin
  if not public.alumni_reviews_enabled() then
    return jsonb_build_object('open', false, 'subjects', '[]'::jsonb, 'researchOpen', false, 'researchDiscountPct', 0);
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', s.id, 'title', s.title, 'teacher', public.alumni_subject_teacher(s.id)) order by s.title), '[]'::jsonb)
    into v_subjects
    from public.subjects s
   where public.alumni_survey_subject(s.id);
  select c.discount_pct into v_pct from public.public_upcoming_courses() c where c.slug = 'investigacion';
  v_open := found;
  return jsonb_build_object(
    'open', true, 'subjects', v_subjects, 'researchOpen', v_open, 'researchDiscountPct', coalesce(v_pct, 0));
end;
$$;

-- El envío. Contesta {ok: true, research: none | joined | failed}
--   22023  un dato no cumple
--   P0002  la encuesta está cerrada
--   54000  demasiados intentos
create or replace function public.submit_alumni_review(
  p_name text, p_email text, p_teachers text[], p_subjects uuid[], p_rating integer, p_body text,
  p_research boolean, p_consent boolean, p_privacy_version text
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_name text;
  v_email text;
  v_body text;
  v_teachers text[];
  v_subjects uuid[];
  v_privacy text := btrim(coalesce(p_privacy_version, ''));
  v_research boolean := coalesce(p_research, false);
  v_hash text;
  v_limits record;
  v_id uuid;
  v_outcome text := 'none';
begin
  if not public.alumni_reviews_enabled() then
    raise exception 'La encuesta está cerrada' using errcode = 'P0002';
  end if;
  if p_consent is distinct from true then
    raise exception 'Hace falta aceptar que se publique la reseña' using errcode = '22023';
  end if;
  if v_privacy !~ '^\d{4}-\d{2}-\d{2}[a-z]?$' then
    raise exception 'La versión del aviso de privacidad no es válida' using errcode = '22023';
  end if;

  -- Fuera los caracteres de control y los de formato que no se ven, como en el registro anticipado. El largo se revisa
  -- antes, para no limpiar un texto enorme
  if char_length(coalesce(p_name, '')) > 500 or char_length(coalesce(p_body, '')) > 2000 then
    raise exception 'El texto es demasiado largo' using errcode = '22023';
  end if;
  v_name := btrim(regexp_replace(regexp_replace(regexp_replace(coalesce(p_name, ''),
    '[​-‏‪-‮⁦-⁩]', '', 'g'), '[[:cntrl:]]', ' ', 'g'), '\s+', ' ', 'g'));
  if char_length(v_name) not between 1 and 80 or not public.survey_comment_ok(v_name) then
    raise exception 'Escribe tu nombre, hasta 80 letras y sin correo ni teléfono' using errcode = '22023';
  end if;
  -- La reseña conserva sus saltos de línea
  v_body := btrim(regexp_replace(replace(coalesce(p_body, ''), E'\r\n', E'\n'),
    '[\u0001-\u0009\u000B-\u001F\u007F​-‏‪-‮⁦-⁩]', '', 'g'), E' \n');
  if char_length(v_body) not between 10 and 500 or not public.survey_comment_ok(v_body) then
    raise exception 'La reseña va de 10 a 500 letras, sin correo ni teléfono' using errcode = '22023';
  end if;
  if p_rating is null or p_rating not between 1 and 5 then
    raise exception 'La calificación va de 1 a 5' using errcode = '22023';
  end if;

  v_email := nullif(lower(btrim(coalesce(p_email, ''))), '');
  if v_email is not null
     and (char_length(v_email) > 254 or v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]{2,}$') then
    raise exception 'Escribe un correo válido o déjalo vacío' using errcode = '22023';
  end if;
  if v_research and v_email is null then
    raise exception 'Para Investigación hace falta un correo' using errcode = '22023';
  end if;

  select array_agg(distinct x order by x) into v_teachers from unnest(p_teachers) as x;
  if v_teachers is null or not v_teachers <@ array['joss_millet', 'paco_aviles', 'noe_ceballos'] then
    raise exception 'Marca quién te dio clase' using errcode = '22023';
  end if;
  if coalesce(cardinality(p_subjects), 0) not between 1 and 20 then
    raise exception 'Marca las materias que tomaste' using errcode = '22023';
  end if;
  select array_agg(distinct x) into v_subjects from unnest(p_subjects) as x;
  if exists (select 1 from unnest(v_subjects) as x where x is null or not public.alumni_survey_subject(x)) then
    raise exception 'Una de las materias ya no está disponible' using errcode = '22023';
  end if;
  -- La encuesta de un solo instructor (hoy /resena/noe) solo acepta materias suyas
  if cardinality(v_teachers) = 1
     and exists (select 1 from public.alumni_review_teachers t where t.teacher = v_teachers[1])
     and exists (select 1 from unnest(v_subjects) as x
                  where public.alumni_subject_teacher(x) is distinct from v_teachers[1]) then
    raise exception 'Marca solo materias de quien te dio clase' using errcode = '22023';
  end if;

  -- Freno de abuso, con un lock por huella para que dos envíos a la vez no se salten el conteo
  delete from public.alumni_review_attempts where created_at < now() - interval '2 days';
  v_hash := public.course_waitlist_ip_hash();
  perform pg_advisory_xact_lock(hashtext('alumni:' || v_hash));
  select * into v_limits from public.alumni_review_limits();
  if (select count(*) from public.alumni_review_attempts a
        where a.ip_hash = v_hash and a.created_at > now() - interval '1 hour') >= v_limits.per_ip_max
     or (select count(*) from public.alumni_review_attempts a
        where a.created_at > now() - interval '1 hour') >= v_limits.global_max then
    raise exception 'Demasiados intentos. Prueba de nuevo más tarde' using errcode = '54000';
  end if;
  insert into public.alumni_review_attempts (ip_hash) values (v_hash);

  insert into public.alumni_reviews (
    name, email_norm, teachers, rating, body, research_interest, consent_at, privacy_version)
    values (v_name, v_email, v_teachers, p_rating::smallint, v_body, v_research, now(), v_privacy)
    on conflict (lower(name), md5(body)) do nothing
    returning id into v_id;
  if v_id is not null then
    insert into public.alumni_review_subjects (review_id, subject_id) select v_id, x from unnest(v_subjects) as x;
  end if;

  -- El registro de Investigación es el de siempre, con su tope de códigos y su correo. Un fallo ahí no tira la reseña
  if v_research then
    begin
      perform public.join_course_waitlist(
        'investigacion', v_name, v_email, 'other',
        case when v_teachers = array['noe_ceballos'] then 'Encuesta de Noé' else 'Encuesta de Paco' end,
        null, true, v_privacy, null);
      v_outcome := 'joined';
    exception when others then
      v_outcome := 'failed';
    end;
  end if;
  return jsonb_build_object('ok', true, 'research', v_outcome);
end;
$$;

-- ===================================================================== Permisos
revoke all on function public.alumni_subject_teacher(uuid) from public, anon, authenticated, service_role;

revoke all on function public.alumni_survey_options() from public, anon, authenticated, service_role;
grant execute on function public.alumni_survey_options() to anon, authenticated;
revoke all on function public.submit_alumni_review(text, text, text[], uuid[], integer, text, boolean, boolean, text)
  from public, anon, authenticated, service_role;
grant execute on function public.submit_alumni_review(text, text, text[], uuid[], integer, text, boolean, boolean, text)
  to anon, authenticated;
