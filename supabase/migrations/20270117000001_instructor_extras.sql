-- Seis datos más en el perfil público del instructor (lámina 7 del PPT de vistas que Ricardo editó el 16 de diciembre de
-- 2026, con su sí del mismo día). Formación académica, especialidad, experiencia docente, logros destacados, motivación
-- para enseñar y disponibilidad y estilo para resolver dudas. Todos opcionales. Viven en una sola columna jsonb para no
-- cambiar la firma de las funciones de la ficha. Siguen la misma regla que la semblanza. Lo que cambia el instructor
-- vuelve a revisión y el público solo ve lo autorizado, que se copia dentro de approved_text con la llave extras. Lo que
-- escribe el administrador queda autorizado. Ningún dato de personas vive aquí

alter table public.instructor_profiles add column if not exists extras jsonb not null default '{}'::jsonb
  check (jsonb_typeof(extras) = 'object');

-- Limpia y valida los seis datos. Solo las llaves conocidas, texto de 2 a 300 letras sin espacios de sobra. Un dato vacío
-- se quita. Hint invalid_extras
create or replace function public.instructor_extras_clean(p_extras jsonb) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_keys constant text[] := array['education', 'specialty', 'teaching', 'achievements', 'motivation', 'availability'];
  v_out jsonb := '{}'::jsonb;
  v_key text;
  v_value text;
begin
  if p_extras is null then return v_out; end if;
  if jsonb_typeof(p_extras) <> 'object' then
    perform public.instr_fail('Los datos del perfil no son válidos', 'invalid_extras');
  end if;
  for v_key in select jsonb_object_keys(p_extras) loop
    if not (v_key = any (v_keys)) then
      perform public.instr_fail('Los datos del perfil no son válidos', 'invalid_extras');
    end if;
    if jsonb_typeof(p_extras -> v_key) = 'null' then continue; end if;
    if jsonb_typeof(p_extras -> v_key) <> 'string' then
      perform public.instr_fail('Los datos del perfil no son válidos', 'invalid_extras');
    end if;
    v_value := regexp_replace(btrim(p_extras ->> v_key), '\s+', ' ', 'g');
    if v_value = '' then continue; end if;
    if char_length(v_value) < 2 or char_length(v_value) > 300 then
      perform public.instr_fail('Cada dato lleva de 2 a 300 letras', 'invalid_extras');
    end if;
    v_out := v_out || jsonb_build_object(v_key, v_value);
  end loop;
  return v_out;
end;
$$;

-- Pasa la semblanza vigente a lo autorizado, ahora con los seis datos
create or replace function public.instructor_file_approve_bio(p_user uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  update public.instructor_profiles
    set bio_state = 'approved', approved_slug = slug, approved_name = display_name,
        approved_text = jsonb_build_object('tagline', tagline, 'bio', bio, 'discipline', discipline,
          'license', license, 'university', university, 'extras', extras),
        updated_at = now()
    where user_id = p_user;
exception when unique_violation then
  perform public.instr_fail('Esa dirección ya la usa otro perfil', 'slug_taken');
end;
$$;

-- Guarda los seis datos de un perfil que ya existe (hint no_profile). Si cambian, la semblanza vuelve a revisión. Con
-- p_approve, que es el administrador, queda autorizado. Devuelve cómo quedó la semblanza
create or replace function public.instructor_extras_write(p_user uuid, p_extras jsonb, p_approve boolean) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_extras jsonb := public.instructor_extras_clean(p_extras);
  r public.instructor_profiles%rowtype;
  v_state text;
begin
  select * into r from public.instructor_profiles where user_id = p_user for update;
  if not found then
    perform public.instr_fail('Guarda primero los datos de tu perfil', 'no_profile');
  end if;
  if r.extras is not distinct from v_extras then return r.bio_state; end if;
  update public.instructor_profiles
    set extras = v_extras, bio_state = 'review', updated_at = now()
    where user_id = p_user;
  v_state := 'review';
  if coalesce(p_approve, false) then
    perform public.instructor_file_approve_bio(p_user);
    v_state := 'approved';
  end if;
  return v_state;
end;
$$;

create or replace function public.save_my_instructor_extras(p_extras jsonb) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.instr_gate();
  return public.instructor_extras_write(auth.uid(), p_extras, public.is_admin());
end;
$$;

create or replace function public.admin_save_instructor_extras(p_user uuid, p_extras jsonb) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_state text;
begin
  perform public.instructor_file_gate(p_user);
  v_state := public.instructor_extras_write(p_user, p_extras, true);
  perform public.log_course_action('instructor_profile_saved', p_user, p_user::text,
    jsonb_build_object('state', v_state));
  return v_state;
end;
$$;

-- La ficha completa, ahora con los seis datos vigentes
create or replace function public.instructor_file_json(p_user uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'user_id', pr.id,
    'slug', i.slug,
    'display_name', coalesce(i.display_name, pr.alias, ''),
    'tagline', coalesce(i.tagline, ''),
    'bio', coalesce(i.bio, ''),
    'photo_path', i.photo_path,
    'discipline', i.discipline,
    'license', i.license,
    'university', i.university,
    'extras', coalesce(i.extras, '{}'::jsonb),
    'birth_date', i.birth_date,
    'courses', coalesce((
      select jsonb_agg(s.title order by s.position, s.id) from public.subjects s
      where s.instructor_id = pr.id and s.status = 'published'), '[]'::jsonb),
    'member_since', pr.created_at,
    'bio_state', coalesce(i.bio_state, 'review'),
    'photo_state', coalesce(i.photo_state, 'review'),
    'bio_requested_at', q.bio_requested_at,
    'photo_requested_at', q.photo_requested_at,
    'published', coalesce(i.published, false))
  from public.profiles pr
  left join public.instructor_profiles i on i.user_id = pr.id
  left join public.instructor_profile_requests q on q.user_id = pr.id
  where pr.id = p_user
    and (i.user_id is not null or q.bio_requested_at is not null or q.photo_requested_at is not null)
$$;

-- El perfil público, con los seis datos autorizados. Un perfil autorizado antes de esta migración da un objeto vacío
create or replace function public.public_instructor(p_slug text) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'slug', i.approved_slug,
    'display_name', i.approved_name,
    'tagline', coalesce(i.approved_text ->> 'tagline', ''),
    'bio', coalesce(i.approved_text ->> 'bio', ''),
    'discipline', i.approved_text ->> 'discipline',
    'license', i.approved_text ->> 'license',
    'university', i.approved_text ->> 'university',
    'extras', coalesce(i.approved_text -> 'extras', '{}'::jsonb),
    'photo_path', i.approved_photo_path,
    'courses', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'subject_slug', s.slug, 'subject_title', s.title, 'block_slug', b.slug, 'block_title', b.title)
        order by s.position, s.id, b.position, b.id)
      from public.subjects s
      join public.blocks b on b.subject_id = s.id
      where s.instructor_id = i.user_id and s.status = 'published' and b.status = 'published'
    ), '[]'::jsonb))
  from public.instructor_profiles i
  where i.approved_slug = lower(btrim(coalesce(p_slug, '')))
    and i.published
    and exists (
      select 1 from public.user_roles ur
      where ur.user_id = i.user_id and ur.role::text in ('instructor', 'admin', 'owner'))
$$;

revoke all on function public.instructor_extras_clean(jsonb) from public, anon, authenticated, service_role;
revoke all on function public.instructor_file_approve_bio(uuid) from public, anon, authenticated, service_role;
revoke all on function public.instructor_extras_write(uuid, jsonb, boolean)
  from public, anon, authenticated, service_role;
revoke all on function public.instructor_file_json(uuid) from public, anon, authenticated, service_role;
revoke all on function public.public_instructor(text) from public, anon, authenticated, service_role;
grant execute on function public.public_instructor(text) to anon, authenticated;
revoke all on function public.save_my_instructor_extras(jsonb) from public, anon, authenticated, service_role;
grant execute on function public.save_my_instructor_extras(jsonb) to authenticated;
revoke all on function public.admin_save_instructor_extras(uuid, jsonb)
  from public, anon, authenticated, service_role;
grant execute on function public.admin_save_instructor_extras(uuid, jsonb) to authenticated;
