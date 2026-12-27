-- Las preguntas del registro de Investigación dentro de las encuestas de exalumnos (/resena y /resena/noe). Pedido de
-- Ricardo del 27 de diciembre de 2026. Quien dice que sí le interesa el curso contesta ahí mismo las preguntas de
-- /proximamente/investigacion, para qué le interesa (con Otro y su texto) y en qué etapa está (opcional), y sus respuestas
-- entran a las cuentas de Encuestas en Administración como las de cualquier registro. Antes quedaba Otro y Sin etapa
--
-- Qué cambia
--   - course_waitlist.source, de qué encuesta de exalumnos viene un registro (survey_paco o survey_noe). Solo lo escribe
--     submit_alumni_review, nadie lo puede escribir desde el registro público. Reemplaza a la nota «Encuesta de Paco» o
--     «Encuesta de Noé» que 20270211000001 dejaba en el texto de Otro
--   - Los registros con esa nota y con su reseña de exalumno pasan la marca a source y se les quita la nota. Siguen en
--     Otro, porque nadie les preguntó para qué
--   - admin_waitlist_origins(ids), de qué encuesta viene cada registro de una página de Administración. Pasa por
--     course_admin_gate. admin_list_waitlist no cambia, porque cambiar lo que devuelve obligaría a borrarla
--   - alumni_survey_options() redefinida, misma firma. Dice researchQuestions true para que la página despliegue las
--     preguntas solo cuando la base ya las guarda
--   - submit_alumni_review con tres parámetros más al final, con valor por omisión (p_research_interest,
--     p_research_interest_other, p_research_stage). Se borra la de nueve parámetros y se crea la de doce, así la página
--     anterior, que manda nueve, sigue llamando a esta sin cambio
--
-- Lo demás (reseñas, Administración de reseñas, bandera alumniReviews, topes, código por correo) no cambia. Es
-- idempotente. Se corre después de 20270211000001_alumni_reviews_noe.sql, y si 20270113000001 o 20270211000001 se
-- vuelven a correr, después va esta
--
-- Deshacer
--   volver a correr 20270211000001_alumni_reviews_noe.sql después de
--   drop function public.submit_alumni_review(text, text, text[], uuid[], integer, text, boolean, boolean, text, text,
--     text, text);
--   update public.course_waitlist set interest_other = case source when 'survey_noe' then 'Encuesta de Noé'
--     else 'Encuesta de Paco' end where source is not null and interest = 'other' and interest_other is null;
--   y después drop function public.admin_waitlist_origins(uuid[]); alter table public.course_waitlist drop column source;
--   Los registros que llegaron con otro motivo que Otro, o con su propio texto en Otro, no tienen dónde guardar la nota
--   y pierden de qué encuesta vienen al borrar la columna
-- Orden. Va después de publicar la página, porque la anterior lee el origen solo en la nota que esta quita

-- ===================================================================== De qué encuesta viene
alter table public.course_waitlist add column if not exists source text;
alter table public.course_waitlist drop constraint if exists course_waitlist_source_check;
alter table public.course_waitlist add constraint course_waitlist_source_check
  check (source is null or source in ('survey_paco', 'survey_noe'));

-- Solo los que de verdad llegaron por una encuesta, los que tienen su reseña de exalumno con interés en Investigación
update public.course_waitlist w
   set source = case w.interest_other when 'Encuesta de Noé' then 'survey_noe' else 'survey_paco' end,
       interest_other = null
 where w.source is null and w.interest = 'other'
   and w.interest_other in ('Encuesta de Paco', 'Encuesta de Noé', 'Encuesta de exalumnos')
   and exists (select 1 from public.alumni_reviews a where a.email_norm = w.email_norm and a.research_interest);

-- ===================================================================== Administración
create or replace function public.admin_waitlist_origins(p_ids uuid[])
returns table (id uuid, source text)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
begin
  perform public.course_admin_gate();
  if coalesce(cardinality(p_ids), 0) > 200 then
    raise exception 'Demasiados registros a la vez' using errcode = '22023';
  end if;
  return query
    select w.id, w.source from public.course_waitlist w
     where w.id = any (coalesce(p_ids, '{}')) and w.source is not null;
end;
$$;

-- ===================================================================== Lo público
create or replace function public.alumni_survey_options() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_subjects jsonb;
  v_pct integer;
  v_open boolean;
begin
  if not public.alumni_reviews_enabled() then
    return jsonb_build_object('open', false, 'subjects', '[]'::jsonb, 'researchOpen', false, 'researchDiscountPct', 0,
      'researchQuestions', false);
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', s.id, 'title', s.title, 'teacher', public.alumni_subject_teacher(s.id)) order by s.title), '[]'::jsonb)
    into v_subjects
    from public.subjects s
   where public.alumni_survey_subject(s.id);
  select c.discount_pct into v_pct from public.public_upcoming_courses() c where c.slug = 'investigacion';
  v_open := found;
  return jsonb_build_object(
    'open', true, 'subjects', v_subjects, 'researchOpen', v_open, 'researchDiscountPct', coalesce(v_pct, 0),
    -- La página despliega las preguntas del registro de Investigación solo si la base ya las guarda
    'researchQuestions', true);
end;
$$;

-- La de nueve parámetros se va. La de doce la atiende igual, con los tres nuevos en su valor por omisión
drop function if exists public.submit_alumni_review(text, text, text[], uuid[], integer, text, boolean, boolean, text);

-- El envío. Contesta {ok: true, research: none | joined | failed}
--   22023  un dato no cumple
--   P0002  la encuesta está cerrada
--   54000  demasiados intentos
create or replace function public.submit_alumni_review(
  p_name text, p_email text, p_teachers text[], p_subjects uuid[], p_rating integer, p_body text,
  p_research boolean, p_consent boolean, p_privacy_version text,
  p_research_interest text default null, p_research_interest_other text default null, p_research_stage text default null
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
  v_interest text;
  v_stage text;
  v_source text;
  v_existed boolean;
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

  -- Las preguntas del registro de Investigación, las mismas de /proximamente/investigacion. Se revisan antes de guardar
  -- la reseña, para que un dato inválido no la deje sin su registro. Sin motivo (la página anterior no lo manda) queda
  -- Otro, como antes
  if v_research then
    v_interest := coalesce(nullif(btrim(coalesce(p_research_interest, '')), ''), 'other');
    if v_interest not in ('thesis', 'publish', 'residency_cv', 'personal', 'other') then
      raise exception 'Elige para qué te interesa el curso' using errcode = '22023';
    end if;
    if char_length(coalesce(p_research_interest_other, '')) > 2000 then
      raise exception 'El texto es demasiado largo' using errcode = '22023';
    end if;
    v_stage := nullif(btrim(coalesce(p_research_stage, '')), '');
    if v_stage is not null
       and v_stage not in ('basic_sciences', 'clinical', 'internship', 'social_service', 'general_physician', 'resident') then
      raise exception 'Elige una etapa de la lista o déjala vacía' using errcode = '22023';
    end if;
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

  -- El registro de Investigación es el de siempre, con su tope de códigos, su correo y las respuestas de la persona, así
  -- entra a las cuentas de Encuestas en Administración. Un registro nuevo queda marcado con la encuesta de la que viene.
  -- Uno que ya estaba (se registró antes por su cuenta) se queda como estaba. Un fallo ahí no tira la reseña
  if v_research then
    begin
      v_source := case when v_teachers = array['noe_ceballos'] then 'survey_noe' else 'survey_paco' end;
      select exists (
        select 1 from public.course_waitlist w join public.upcoming_courses c on c.id = w.upcoming_course_id
         where c.slug = 'investigacion' and w.email_norm = v_email) into v_existed;
      perform public.join_course_waitlist(
        'investigacion', v_name, v_email, v_interest,
        case when v_interest = 'other' then p_research_interest_other end,
        v_stage, true, v_privacy, null);
      if not v_existed then
        update public.course_waitlist w set source = v_source
          from public.upcoming_courses c
         where c.id = w.upcoming_course_id and c.slug = 'investigacion' and w.email_norm = v_email
           and w.source is null;
      end if;
      v_outcome := 'joined';
    exception when others then
      v_outcome := 'failed';
    end;
  end if;
  return jsonb_build_object('ok', true, 'research', v_outcome);
end;
$$;

-- ===================================================================== Permisos
revoke all on function public.admin_waitlist_origins(uuid[]) from public, anon, authenticated, service_role;
grant execute on function public.admin_waitlist_origins(uuid[]) to authenticated;

revoke all on function public.alumni_survey_options() from public, anon, authenticated, service_role;
grant execute on function public.alumni_survey_options() to anon, authenticated;
revoke all on function public.submit_alumni_review(text, text, text[], uuid[], integer, text, boolean, boolean, text, text,
  text, text) from public, anon, authenticated, service_role;
grant execute on function public.submit_alumni_review(text, text, text[], uuid[], integer, text, boolean, boolean, text, text,
  text, text) to anon, authenticated;
