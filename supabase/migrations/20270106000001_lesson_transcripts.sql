-- Transcripción de la clase (docs/TRANSCRIPCION.md, docs/CLASE_COMO_CENTRO.md «Hueco para la transcripción»).
--
-- Qué agrega
--   - lesson_transcripts, una transcripción por clase y parte del video. Segmentos en jsonb ({start, end, text} con
--     los segundos dentro de la parte), de dónde vino (upload, un archivo VTT o SRT o texto pegado por el instructor,
--     o auto, el servicio de voz a texto que todavía no existe), si el instructor ya la corrigió, si está publicada,
--     y quién y cuándo la cambió. Sin permisos ni políticas para la API. Nadie la lee ni la escribe directo
--   - Lectura del alumno. lesson_transcript(clase, parte) devuelve los segmentos solo si la transcripción está
--     publicada y quien llama tiene acceso vigente a la clase, con la misma regla que lesson_playback_grant
--     (dispositivo activo, y can_manage_lesson o has_access, que ya incluye la clase de muestra con toda su cadena
--     publicada). Sin acceso no devuelve texto, solo la razón
--   - Lo del instructor dueño de la materia y del admin, con instr_gate (sesión, rol y dispositivo activo) y
--     can_manage_lesson, como el resto del panel. instructor_lesson_transcript lee también el borrador,
--     instructor_save_lesson_transcript guarda y instructor_publish_lesson_transcript publica o despublica. Lo que
--     escribe un admin en una materia ajena deja renglón en la bitácora (instr_audit)
--   - lesson_transcript_clean, la ayuda interna que valida y limpia los segmentos. Nadie la ejecuta por la API
--
-- Reglas
--   - De 1 a 4,000 segmentos por parte, cada uno con texto de 1 a 500 caracteres, texto plano sin < ni >, inicio y
--     fin entre 0 y 86,400 segundos, el fin no antes del inicio y los inicios en orden. Fallas 22023 con hint
--   - Guardar con p_source upload o auto reemplaza la transcripción completa y la deja en borrador y sin corregir.
--     Guardar con p_source edit es la corrección del instructor. Conserva de dónde vino y si estaba publicada, y la
--     marca como corregida
--   - Publicar no pide que la clase esté publicada. El alumno solo la ve si además tiene acceso a la clase
--   - No hay función para borrar. Una transcripción equivocada se reemplaza o se despublica. Borrar la clase la borra
--
-- Es idempotente. Se corre después de 20270105000001_blog.sql. No edita las migraciones anteriores ni redefine
-- funciones anteriores

-- ===================================================================== Tabla
create table if not exists public.lesson_transcripts (
  lesson_id uuid not null references public.lessons (id) on delete cascade,
  part integer not null check (part between 1 and 20),
  -- Con case, porque jsonb_array_length falla con lo que no es lista y un and no asegura el orden
  segments jsonb not null
    check (case when jsonb_typeof(segments) = 'array' then jsonb_array_length(segments) between 1 and 4000 else false end),
  source text not null check (source in ('upload', 'auto')),
  corrected boolean not null default false,
  published boolean not null default false,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Quién la cambió por última vez. Solo sirve al equipo, la lectura del alumno nunca lo devuelve
  updated_by uuid references auth.users (id) on delete set null,
  primary key (lesson_id, part),
  constraint lesson_transcripts_published_has_date check (published = (published_at is not null))
);
alter table public.lesson_transcripts enable row level security;
revoke all on public.lesson_transcripts from public, anon, authenticated, service_role;

-- ===================================================================== Bitácora del admin
-- Lo que escribe un admin en una materia ajena usa el tipo instructor_panel_write de 20261224000001, que ya está en
-- el CHECK. No se agrega ningún tipo

-- ===================================================================== Validación
-- Revisa la forma y los topes, y devuelve los segmentos limpios, con el texto sin espacios de sobra y los tiempos a
-- milésimas. Cada falla es 22023 con su hint. invalid_segments (no es una lista de objetos {start, end, text}),
-- empty_transcript, too_many_segments, invalid_time, segment_order, segment_empty, segment_too_long y segment_html
create or replace function public.lesson_transcript_clean(p_segments jsonb) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_count integer;
  v_item jsonb;
  v_start numeric;
  v_end numeric;
  v_text text;
  v_previous numeric := 0;
  v_out jsonb;
begin
  if p_segments is null or jsonb_typeof(p_segments) <> 'array' then
    perform public.instr_fail('La transcripción no tiene la forma esperada', 'invalid_segments');
  end if;
  v_count := jsonb_array_length(p_segments);
  if v_count = 0 then
    perform public.instr_fail('La transcripción no tiene ningún segmento', 'empty_transcript');
  end if;
  if v_count > 4000 then
    perform public.instr_fail('La transcripción pasa de 4,000 segmentos', 'too_many_segments');
  end if;
  for v_item in
    select t.item from jsonb_array_elements(p_segments) with ordinality as t (item, n) order by t.n
  loop
    if jsonb_typeof(v_item) <> 'object'
       or jsonb_typeof(v_item -> 'start') is distinct from 'number'
       or jsonb_typeof(v_item -> 'end') is distinct from 'number'
       or jsonb_typeof(v_item -> 'text') is distinct from 'string' then
      perform public.instr_fail('Un segmento no tiene inicio, fin y texto', 'invalid_segments');
    end if;
    v_start := round((v_item ->> 'start')::numeric, 3);
    v_end := round((v_item ->> 'end')::numeric, 3);
    if v_start < 0 or v_end < v_start or v_end > 86400 then
      perform public.instr_fail('Un segmento tiene un minuto que no vale', 'invalid_time');
    end if;
    if v_start < v_previous then
      perform public.instr_fail('Los segmentos deben ir en orden de minuto', 'segment_order');
    end if;
    v_previous := v_start;
    v_text := btrim(regexp_replace(v_item ->> 'text', '\s+', ' ', 'g'));
    if v_text = '' then
      perform public.instr_fail('Un segmento no tiene texto', 'segment_empty');
    end if;
    if char_length(v_text) > 500 then
      perform public.instr_fail('Un segmento pasa de 500 caracteres', 'segment_too_long');
    end if;
    if v_text ~ '[<>]' then
      perform public.instr_fail('El texto de la transcripción no lleva < ni >', 'segment_html');
    end if;
  end loop;
  -- Ya validados, se arman de una vez. Concatenar en el ciclo copiaría la lista entera en cada vuelta
  select jsonb_agg(jsonb_build_object(
      'start', round((t.item ->> 'start')::numeric, 3),
      'end', round((t.item ->> 'end')::numeric, 3),
      'text', btrim(regexp_replace(t.item ->> 'text', '\s+', ' ', 'g'))) order by t.n)
    into v_out
    from jsonb_array_elements(p_segments) with ordinality as t (item, n);
  return v_out;
end;
$$;

-- ===================================================================== Lectura del alumno
-- Devuelve jsonb. Con acceso y la transcripción publicada, {ok true, part, corrected, segments, updated_at}. Si no,
-- {ok false, reason} con device (otro dispositivo), no_access (sin acceso vigente, o una clase o parte que no existe,
-- para no dejar adivinar ids) o none (la clase no tiene transcripción publicada en esa parte). Nunca el texto sin
-- acceso, ni quién la escribió. Sin sesión es 28000
create or replace function public.lesson_transcript(p_lesson uuid, p_part integer default 1)
returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  uid uuid := auth.uid();
  r public.lesson_transcripts%rowtype;
begin
  if uid is null then
    raise exception 'Hace falta iniciar sesión' using errcode = '28000';
  end if;
  if p_lesson is null or p_part is null or p_part not between 1 and 20 then
    return jsonb_build_object('ok', false, 'reason', 'no_access');
  end if;
  if not public.is_active_device() then
    return jsonb_build_object('ok', false, 'reason', 'device');
  end if;
  -- La misma regla que lesson_playback_grant. Quien administra la clase la ve, y el alumno con has_access
  if not (public.can_manage_lesson(p_lesson) or public.has_access(uid, p_lesson)) then
    return jsonb_build_object('ok', false, 'reason', 'no_access');
  end if;
  select * into r from public.lesson_transcripts t
    where t.lesson_id = p_lesson and t.part = p_part and t.published;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'none');
  end if;
  return jsonb_build_object(
    'ok', true,
    'part', r.part,
    'corrected', r.corrected,
    'segments', r.segments,
    'updated_at', r.updated_at
  );
end;
$$;

-- ===================================================================== Lo del instructor
-- La transcripción de una parte para el editor, publicada o en borrador. null si esa parte no tiene. Una clase ajena
-- o que no existe contesta 42501 con hint not_found, como el resto del panel. Una parte fuera de 1 a 20 es 22023
-- con hint invalid_part
create or replace function public.instructor_lesson_transcript(p_lesson uuid, p_part integer)
returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  r public.lesson_transcripts%rowtype;
begin
  perform public.instr_gate();
  if p_lesson is null or not public.can_manage_lesson(p_lesson) then
    perform public.instr_deny();
  end if;
  perform 1 from public.lessons l where l.id = p_lesson;
  if not found then
    perform public.instr_deny();
  end if;
  if p_part is null or p_part not between 1 and 20 then
    perform public.instr_fail('La parte debe ir de 1 a 20', 'invalid_part');
  end if;
  select * into r from public.lesson_transcripts t where t.lesson_id = p_lesson and t.part = p_part;
  if not found then
    return null;
  end if;
  return jsonb_build_object(
    'lesson_id', r.lesson_id,
    'part', r.part,
    'segments', r.segments,
    'source', r.source,
    'corrected', r.corrected,
    'published', r.published,
    'published_at', r.published_at,
    'updated_at', r.updated_at
  );
end;
$$;

-- Guarda la transcripción de una parte. p_source es upload o auto (reemplaza todo, queda en borrador y sin corregir)
-- o edit (la corrección del instructor, conserva de dónde vino y si estaba publicada, y queda corregida). Valida en el
-- servidor con lesson_transcript_clean. Devuelve el estado guardado, sin los segmentos. Hints invalid_source,
-- invalid_part y los de lesson_transcript_clean
create or replace function public.instructor_save_lesson_transcript(
  p_lesson uuid, p_part integer, p_segments jsonb, p_source text
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_source text := btrim(coalesce(p_source, ''));
  v_segments jsonb;
  r public.lesson_transcripts%rowtype;
begin
  perform public.instr_gate();
  if p_lesson is null or not public.can_manage_lesson(p_lesson) then
    perform public.instr_deny();
  end if;
  -- Bloquea la clase, así dos guardados de la misma parte no chocan al crear la fila
  perform 1 from public.lessons l where l.id = p_lesson for update;
  if not found then
    perform public.instr_deny();
  end if;
  if p_part is null or p_part not between 1 and 20 then
    perform public.instr_fail('La parte debe ir de 1 a 20', 'invalid_part');
  end if;
  if v_source not in ('upload', 'auto', 'edit') then
    perform public.instr_fail('El origen debe ser upload, auto o edit', 'invalid_source');
  end if;
  v_segments := public.lesson_transcript_clean(p_segments);
  perform public.instr_audit(auth.uid(), 'save_transcript', 'lesson', p_lesson);

  if v_source = 'edit' then
    -- La corrección. Sin transcripción previa nace como subida a mano, en borrador
    insert into public.lesson_transcripts (lesson_id, part, segments, source, corrected, published, updated_by)
      values (p_lesson, p_part, v_segments, 'upload', true, false, auth.uid())
    on conflict (lesson_id, part) do update
      set segments = excluded.segments,
          corrected = true,
          updated_at = now(),
          updated_by = excluded.updated_by;
  else
    insert into public.lesson_transcripts (lesson_id, part, segments, source, corrected, published, updated_by)
      values (p_lesson, p_part, v_segments, v_source, false, false, auth.uid())
    on conflict (lesson_id, part) do update
      set segments = excluded.segments,
          source = excluded.source,
          corrected = false,
          published = false,
          published_at = null,
          updated_at = now(),
          updated_by = excluded.updated_by;
  end if;

  select * into r from public.lesson_transcripts t where t.lesson_id = p_lesson and t.part = p_part;
  return jsonb_build_object(
    'lesson_id', r.lesson_id,
    'part', r.part,
    'segment_count', jsonb_array_length(r.segments),
    'source', r.source,
    'corrected', r.corrected,
    'published', r.published,
    'published_at', r.published_at,
    'updated_at', r.updated_at
  );
end;
$$;

-- Publica (p_publish true) o regresa a borrador (false) la transcripción de una parte. Devuelve si cambió algo.
-- Hint no_transcript si esa parte no tiene transcripción guardada, invalid_part y not_found como el resto del panel
create or replace function public.instructor_publish_lesson_transcript(
  p_lesson uuid, p_part integer, p_publish boolean
) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  r public.lesson_transcripts%rowtype;
begin
  perform public.instr_gate();
  if p_lesson is null or not public.can_manage_lesson(p_lesson) then
    perform public.instr_deny();
  end if;
  perform 1 from public.lessons l where l.id = p_lesson;
  if not found then
    perform public.instr_deny();
  end if;
  if p_part is null or p_part not between 1 and 20 then
    perform public.instr_fail('La parte debe ir de 1 a 20', 'invalid_part');
  end if;
  if p_publish is null then
    perform public.instr_fail('Falta decir si se publica o no', 'invalid');
  end if;
  select * into r from public.lesson_transcripts t
    where t.lesson_id = p_lesson and t.part = p_part for update;
  if not found then
    perform public.instr_fail('Esta parte todavía no tiene transcripción guardada', 'no_transcript');
  end if;
  if r.published = p_publish then
    return false;
  end if;
  perform public.instr_audit(auth.uid(),
    case when p_publish then 'publish_transcript' else 'unpublish_transcript' end, 'lesson', p_lesson);
  update public.lesson_transcripts
    set published = p_publish,
        published_at = case when p_publish then now() else null end,
        updated_at = now(),
        updated_by = auth.uid()
    where lesson_id = p_lesson and part = p_part;
  return true;
end;
$$;

-- ===================================================================== Permisos de las funciones
-- La ayuda interna, nadie de la API
revoke all on function public.lesson_transcript_clean(jsonb) from public, anon, authenticated, service_role;
-- Las demás, solo con sesión. Cada una pide sesión y dispositivo activo por dentro
revoke all on function public.lesson_transcript(uuid, integer) from public, anon, authenticated, service_role;
grant execute on function public.lesson_transcript(uuid, integer) to authenticated;
revoke all on function public.instructor_lesson_transcript(uuid, integer)
  from public, anon, authenticated, service_role;
grant execute on function public.instructor_lesson_transcript(uuid, integer) to authenticated;
revoke all on function public.instructor_save_lesson_transcript(uuid, integer, jsonb, text)
  from public, anon, authenticated, service_role;
grant execute on function public.instructor_save_lesson_transcript(uuid, integer, jsonb, text) to authenticated;
revoke all on function public.instructor_publish_lesson_transcript(uuid, integer, boolean)
  from public, anon, authenticated, service_role;
grant execute on function public.instructor_publish_lesson_transcript(uuid, integer, boolean) to authenticated;
