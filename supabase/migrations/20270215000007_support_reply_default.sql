-- Plazo de respuesta de 6 horas por omisión en el seguimiento de cada curso (decisión de Ricardo, diciembre de 2026)
--
-- El problema
--   - Un curso sin plazo escrito nacía con «4 a 6 horas» (20270116000001_course_support.sql). Ricardo decidió 6 horas,
--     igual en lo que ve el alumno y en administración. La página ya escribe «6 horas» cuando el mínimo y el máximo son
--     iguales, así que solo falta el valor por omisión
--
-- Qué cambia
--   - subject_support.reply_hours_min nace en 6. El máximo ya era 6 y aquí se repite para que quede escrito
--   - staff_subject_support (redefinida, misma firma y mismas columnas). Un curso que nadie ha guardado sale con 6 y 6
--     en vez de 4 y 6. Lo demás es igual
--   - staff_set_subject_support (redefinida, misma firma). Si el plazo llega vacío usa el que el curso ya tenía y, si no
--     tenía, 6 y 6. Antes un plazo vacío ponía 4 y 6 encima de lo guardado. Si solo llega uno de los dos, el otro se
--     queda como estaba, y si así el mínimo pasa del máximo no se guarda nada y sale un error que lo explica (23514 con
--     hint invalid_reply_hours). Nunca se mueve un plazo que nadie mandó. La página siempre manda los dos, así que para
--     ella nada cambia
--
-- Reglas
--   - Se respeta lo que ya está escrito. Esta migración no toca ningún renglón de subject_support. Un curso guardado con
--     4 y 6 sigue en 4 y 6, porque la tabla no distingue si alguien lo eligió o si dejó lo que ya venía en el
--     formulario. Para que ese curso diga 6 horas, se escribe 6 y 6 en su seguimiento y se guarda
--   - Quien manda un plazo lo conserva tal cual, también 4 y 6. Los topes de la tabla (1 a 72, mínimo hasta el máximo) no
--     cambian
--   - public_course_support y my_course_support no se tocan. Leen el renglón guardado y siguen devolviendo lo mismo
--
-- Lo que hay que saber
--   - Orden. Va después de 20270116000001 y de 20270122000006. Si las definiciones de staff_subject_support o de
--     staff_set_subject_support de 20270116000001 se vuelven a correr, después va esta, porque aquellas regresan el plazo
--     de 4 y 6. La página se puede publicar antes o después
--   - Solo el plazo vacío conserva lo guardado. El porcentaje de la sesión y el tope del grupo vacíos siguen valiendo 50 y
--     8, como antes
--
-- Cómo deshacerla. alter table public.subject_support alter column reply_hours_min set default 4, y volver a correr solo
-- las definiciones de staff_subject_support y de staff_set_subject_support de 20270116000001_course_support.sql. Ese
-- archivo no se corre entero, porque my_course_support cambió de columnas en 20270122000006. Los cursos que se hayan
-- guardado con 6 y 6 se quedan así
--
-- Es idempotente. Sin datos y sin drop. No edita las migraciones anteriores

-- ===================================================================== El valor por omisión de la tabla
-- Solo vale para renglones nuevos. Los que ya existen no se mueven
alter table public.subject_support
  alter column reply_hours_min set default 6,
  alter column reply_hours_max set default 6;

-- ===================================================================== Instructor y admin
-- La de 20270116000001 con 6 y 6 para el curso que nadie ha guardado. Siempre una fila
create or replace function public.staff_subject_support(p_subject uuid)
returns table (
  active boolean, whatsapp_e164 text, reply_hours_min integer, reply_hours_max integer, service_hours text,
  live_threshold_pct integer, live_url text, live_weekday integer, live_time text, live_minutes integer,
  group_max integer, instructor_credential text,
  updated_at timestamptz
)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
begin
  perform public.support_staff_gate(p_subject);
  return query
    select coalesce(ss.active, false), ss.whatsapp_e164, coalesce(ss.reply_hours_min, 6)::integer,
      coalesce(ss.reply_hours_max, 6)::integer, ss.service_hours, coalesce(ss.live_threshold_pct, 50)::integer,
      ss.live_url, ss.live_weekday::integer, to_char(ss.live_time, 'HH24:MI'), coalesce(ss.live_minutes, 60)::integer,
      coalesce(ss.group_max, 8)::integer, ss.instructor_credential, ss.updated_at
    from (select 1) as one
    left join public.subject_support ss on ss.subject_id = p_subject;
end;
$$;

-- La de 20270116000001 con el plazo vacío resuelto arriba, en v_min y v_max. Lo demás es igual. Los textos vacíos se
-- guardan como nulos
create or replace function public.staff_set_subject_support(
  p_subject uuid, p_active boolean, p_whatsapp text, p_reply_min integer, p_reply_max integer,
  p_service_hours text, p_live_threshold integer, p_live_url text, p_live_weekday integer, p_live_time text, p_live_minutes integer, p_group_max integer,
  p_credential text
) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_whatsapp text := nullif(regexp_replace(coalesce(p_whatsapp, ''), '[[:space:]()-]', '', 'g'), '');
  v_url text := nullif(btrim(coalesce(p_live_url, '')), '');
  v_saved_min integer;
  v_saved_max integer;
  v_min integer;
  v_max integer;
begin
  perform public.support_staff_gate(p_subject);
  if not exists (select 1 from public.subjects s where s.id = p_subject) then
    raise exception 'La materia no existe' using errcode = '22023';
  end if;
  if v_whatsapp is not null and v_whatsapp !~ '^\+[1-9][0-9]{7,14}$' then
    raise exception 'Escribe el WhatsApp con + y lada, por ejemplo +52 y los diez dígitos'
      using errcode = '22023', hint = 'invalid_whatsapp';
  end if;
  if coalesce(p_active, false) and v_whatsapp is null then
    raise exception 'Para prender el seguimiento falta el WhatsApp' using errcode = '22023', hint = 'needs_whatsapp';
  end if;
  if v_url is not null and not public.instr_valid_booking_url(v_url) then
    raise exception 'El enlace de la sesión debe empezar con https' using errcode = '22023', hint = 'invalid_url';
  end if;
  -- El plazo que ya tenía el curso, solo para no pisarlo cuando llega vacío. Sin renglón quedan nulos y valen 6
  select ss.reply_hours_min, ss.reply_hours_max into v_saved_min, v_saved_max
    from public.subject_support ss where ss.subject_id = p_subject for update;
  v_min := coalesce(p_reply_min, v_saved_min, 6);
  v_max := coalesce(p_reply_max, v_saved_max, 6);
  -- Llegó solo uno y no cabe con el que se queda. Se avisa en vez de mover el que nadie mandó. Con los dos escritos, el
  -- cruce y los topes los sigue rechazando la tabla con el mismo 23514
  if (p_reply_min is null) <> (p_reply_max is null) and v_min > v_max then
    raise exception 'El plazo mínimo (% horas) queda arriba del máximo (% horas). Escribe los dos plazos', v_min, v_max
      using errcode = '23514', hint = 'invalid_reply_hours';
  end if;
  insert into public.subject_support as ss (
    subject_id, active, whatsapp_e164, reply_hours_min, reply_hours_max, service_hours, live_threshold_pct,
    live_url, live_weekday, live_time, live_minutes, group_max, instructor_credential, updated_at, updated_by
  ) values (
    p_subject, coalesce(p_active, false), v_whatsapp, v_min, v_max,
    nullif(btrim(coalesce(p_service_hours, '')), ''), coalesce(p_live_threshold, 50), v_url,
    p_live_weekday, public.support_parse_time(p_live_time), p_live_minutes, coalesce(p_group_max, 8),
    nullif(btrim(coalesce(p_credential, '')), ''), now(), auth.uid()
  )
  on conflict (subject_id) do update set
    active = excluded.active, whatsapp_e164 = excluded.whatsapp_e164, reply_hours_min = excluded.reply_hours_min,
    reply_hours_max = excluded.reply_hours_max, service_hours = excluded.service_hours,
    live_threshold_pct = excluded.live_threshold_pct, live_url = excluded.live_url,
    live_weekday = excluded.live_weekday, live_time = excluded.live_time, live_minutes = excluded.live_minutes,
    group_max = excluded.group_max,
    instructor_credential = excluded.instructor_credential, updated_at = now(),
    updated_by = auth.uid();
  perform public.log_course_action('support_set', null, p_subject::text,
    jsonb_build_object('active', coalesce(p_active, false), 'live', v_url is not null));
end;
$$;

-- ===================================================================== Permisos de las funciones
-- Las redefinidas conservan sus permisos y aquí se repiten para que queden escritos
revoke all on function public.staff_subject_support(uuid) from public, anon, authenticated, service_role;
grant execute on function public.staff_subject_support(uuid) to authenticated;
revoke all on function public.staff_set_subject_support(uuid, boolean, text, integer, integer, text, integer, text, integer, text, integer, integer, text)
  from public, anon, authenticated, service_role;
grant execute on function public.staff_set_subject_support(uuid, boolean, text, integer, integer, text, integer, text, integer, text, integer, integer, text)
  to authenticated;

-- Comprobación. Debe dar 6, 6, false y true. La última columna solo informa cuántos cursos ya guardados siguen con otro
-- plazo, para que un administrador decida si los cambia
select
  (select c.column_default from information_schema.columns c
    where c.table_schema = 'public' and c.table_name = 'subject_support' and c.column_name = 'reply_hours_min')
    as minimo_por_omision,
  (select c.column_default from information_schema.columns c
    where c.table_schema = 'public' and c.table_name = 'subject_support' and c.column_name = 'reply_hours_max')
    as maximo_por_omision,
  has_function_privilege('anon', 'public.staff_subject_support(uuid)', 'execute')
    or has_function_privilege('anon', 'public.staff_set_subject_support(uuid, boolean, text, integer, integer, text, integer, text, integer, text, integer, integer, text)', 'execute')
    as el_visitante_puede_algo,
  has_function_privilege('authenticated', 'public.staff_subject_support(uuid)', 'execute')
    and has_function_privilege('authenticated', 'public.staff_set_subject_support(uuid, boolean, text, integer, integer, text, integer, text, integer, text, integer, integer, text)', 'execute')
    as con_sesion_funciona,
  (select count(*) from public.subject_support ss where ss.reply_hours_min <> 6 or ss.reply_hours_max <> 6)
    as cursos_con_otro_plazo;
