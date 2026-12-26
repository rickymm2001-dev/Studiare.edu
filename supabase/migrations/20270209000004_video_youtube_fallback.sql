-- Volver a YouTube si Bunny falla o se queda sin saldo, sin tocar lesson_assets (cierre, g7)
--
-- El problema. lesson_playback_grant elige Bunny siempre que la parte tenga bunny_video_id, aunque youtube_id siga
-- guardado de respaldo. La prueba gratis de Bunny termina el 1 de enero de 2027. Si Bunny deja de servir, volver a
-- YouTube hoy pide borrar bunny_video_id en la base real, clase por clase
--
-- Qué agrega
--   - La regla video_force_youtube de platform_settings, con un solo campo, enabled. Apagada o sin guardar, todo sigue
--     igual que hoy y se usa Bunny. Prendida, cada parte que tenga youtube_id se entrega desde YouTube. La parte que
--     solo tiene Bunny sigue en Bunny, porque no hay a dónde mandarla
--   - La regla entra a la lista cerrada del panel (admin_setting_rules), así que la cambia admin_update_setting, con la
--     misma compuerta (course_admin_gate), sus validaciones y su renglón setting_updated en la bitácora, que deja el
--     disparador platform_settings_log. La página la muestra en Funciones y reglas, con su explicación y una
--     confirmación aparte al prenderla
--
-- Qué redefine, con la misma firma y los mismos permisos
--   - admin_setting_rules(). El mismo objeto de 20270121000005_admin_settings_panel.sql con una clave más al final.
--     src/data/admin/settings/rules.test.ts lee la última migración que la define y avisa si la página no coincide
--   - lesson_playback_grant(uuid, integer). La misma de 20270121000001_account_sanctions.sql. Todas las revisiones
--     (sesión, dispositivo activo, cuenta suspendida, acceso o administrar la clase, que la parte tenga video) van igual
--     y en el mismo orden. La regla se lee solo después de todas, y solo cambia de qué servicio sale el video. En modo
--     youtube no se devuelve el id de Bunny. La bitácora de entregas anota el modo que de verdad se entregó
--
-- Lo que no hace
--   - No borra ni cambia bunny_video_id ni youtube_id. Apagar la regla regresa todo a Bunny en la siguiente petición
--   - No publica ninguna Edge Function. lesson-playback ya atiende el modo youtube (supabase/functions/_shared/video.ts)
--   - No cambia quién lee platform_settings. La regla dice solo sí o no, sin datos de nadie
--
-- Lo que hay que saber
--   - Un alumno que ya tenía la clase abierta sigue con el reproductor que cargó. El cambio se nota al cambiar de clase o
--     de parte, o al recargar
--   - YouTube protege menos el video (no hay firma ni marca de agua del servidor dentro del marco). Por eso la regla nace
--     apagada y el panel pide confirmar al prenderla
--   - Si 20270121000005 o 20270121000001 se vuelven a correr, después va esta
--
-- Es idempotente. Sin datos, sin drop ni delete. Va después de 20270208000001_course_deletion.sql. Para deshacerla basta
-- apagar la regla en el panel. Quitarla del todo es volver a correr admin_setting_rules de 20270121000005 y
-- lesson_playback_grant de 20270121000001

-- ===================================================================== Requisitos
-- Las dos se redefinen completas. Sobre una base atrasada dejarían el video llamando a funciones que no existen, y plpgsql
-- no avisa hasta que un alumno abre una clase. Por eso se revisa antes de crear nada
do $requisitos$
declare
  v_missing text[];
begin
  select array_agg(x.name order by x.name) into v_missing from (
    select 'public.' || f as name from unnest(array[
      'is_active_device()', 'account_is_suspended(uuid)', 'can_manage_lesson(uuid)', 'has_access(uuid, uuid)',
      'course_admin_gate()', 'admin_update_setting(text, jsonb)', 'platform_settings_log()'
    ]) as f
    where to_regprocedure('public.' || f) is null
    union all
    select 'public.' || t.name || '.' || c
    from (values
      ('lesson_assets', array['lesson_id', 'kind', 'part', 'title', 'duration_seconds', 'bunny_video_id', 'youtube_id']),
      ('lesson_playback_log', array['user_id', 'lesson_id', 'part', 'mode', 'staff', 'delivered_at']),
      ('lesson_progress', array['user_id', 'lesson_id', 'part', 'max_position_seconds']),
      ('platform_settings', array['key', 'value'])
    ) as t(name, columns), unnest(t.columns) as c
    where not exists (
      select 1 from information_schema.columns ic
      where ic.table_schema = 'public' and ic.table_name = t.name and ic.column_name = c)
  ) x;
  if v_missing is not null then
    raise exception 'Falta en la base % . Aplica antes las migraciones que lo crean', array_to_string(v_missing, ', ')
      using errcode = '55000';
  end if;
end $requisitos$;

-- ===================================================================== La regla en el panel
-- La lista cerrada de 20270121000005 con video_force_youtube al final. La página tiene la misma lista
-- (src/data/admin/settings/rules.ts) y una prueba compara este texto con ella, así que el objeto va tal cual
create or replace function public.admin_setting_rules() returns jsonb
language sql immutable set search_path = public, pg_temp as $$
  select '{
    "device_policy": {
      "requireCode": {"type": "boolean"},
      "blockSwitching": {"type": "boolean"},
      "releaseAlertAfter": {"type": "integer", "min": 1, "max": 50},
      "windowHours": {"type": "integer", "min": 1, "max": 168},
      "sessionChurnAfter": {"type": "integer", "min": 2, "max": 200},
      "manyDevicesAfter": {"type": "integer", "min": 2, "max": 50}
    },
    "playback_binge_policy": {
      "enabled": {"type": "boolean"},
      "windowHours": {"type": "integer", "min": 1, "max": 168},
      "minCourseLessons": {"type": "integer", "min": 3, "max": 500},
      "ratioPercent": {"type": "integer", "min": 20, "max": 100},
      "absoluteLessons": {"type": "integer", "min": 5, "max": 5000},
      "cooldownDays": {"type": "integer", "min": 1, "max": 90}
    },
    "course_refunds": {
      "windowDays": {"type": "integer", "min": 0, "max": 60},
      "maxWatchedPercent": {"type": "integer", "min": 1, "max": 100},
      "refundingStaleDays": {"type": "integer", "min": 1, "max": 30}
    },
    "waitlist_limits": {
      "perIpPerHour": {"type": "integer", "min": 1, "max": 1000},
      "globalPerHour": {"type": "integer", "min": 100, "max": 100000}
    },
    "alumni_review_limits": {
      "perIpPerHour": {"type": "integer", "min": 1, "max": 1000},
      "globalPerHour": {"type": "integer", "min": 100, "max": 100000}
    },
    "course_cart": {
      "maxItems": {"type": "integer", "min": 1, "max": 10}
    },
    "course_expiry_emails": {
      "enabled": {"type": "boolean"},
      "includeMigration": {"type": "boolean"}
    },
    "video_force_youtube": {
      "enabled": {"type": "boolean"}
    }
  }'::jsonb
$$;

-- ===================================================================== El video
-- La de 20270121000001 con una decisión más al final. Si la regla está prendida y la parte tiene youtube_id, se entrega
-- YouTube. Nada de lo que se revisa antes cambia
create or replace function public.lesson_playback_grant(p_lesson uuid, p_part integer default 1)
returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  uid uuid := auth.uid();
  staff boolean;
  asset public.lesson_assets%rowtype;
  mail text;
  resume integer;
  parts jsonb;
  force_youtube boolean;
  use_youtube boolean;
begin
  if uid is null then
    raise exception 'Se necesita una sesión para reproducir' using errcode = '42501';
  end if;
  if p_lesson is null or p_part is null or p_part not between 1 and 20 then
    return jsonb_build_object('ok', false, 'reason', 'no_access');
  end if;
  if not public.is_active_device() then
    return jsonb_build_object('ok', false, 'reason', 'device');
  end if;
  if public.account_is_suspended(uid) then
    return jsonb_build_object('ok', false, 'reason', 'suspended');
  end if;
  staff := public.can_manage_lesson(p_lesson);
  if not (staff or public.has_access(uid, p_lesson)) then
    return jsonb_build_object('ok', false, 'reason', 'no_access');
  end if;

  select * into asset from public.lesson_assets a
    where a.lesson_id = p_lesson and a.kind = 'video' and a.part = p_part
      and (a.bunny_video_id is not null or a.youtube_id is not null);
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'no_video');
  end if;

  -- El respaldo con YouTube. Solo un sí guardado como true lo prende. Sin la fila, con otro tipo o con un valor que no se
  -- entiende, se queda en Bunny como siempre
  select coalesce(bool_or(s.value -> 'enabled' = 'true'::jsonb), false) into force_youtube
    from public.platform_settings s
    where s.key = 'video_force_youtube' and jsonb_typeof(s.value) = 'object';
  use_youtube := asset.bunny_video_id is null or (force_youtube and asset.youtube_id is not null);

  -- Las partes, solo con título y duración. Nunca ids
  select coalesce(jsonb_agg(jsonb_build_object('part', a.part, 'title', a.title,
      'duration_seconds', a.duration_seconds) order by a.part), '[]'::jsonb)
    into parts
    from public.lesson_assets a
    where a.lesson_id = p_lesson and a.kind = 'video'
      and (a.bunny_video_id is not null or a.youtube_id is not null);

  -- Queda anotada la entrega, con el modo que de verdad salió. Es lo que B2 usa de evidencia aunque el progreso diga cero.
  -- Una fila por usuario, clase y parte cada minuto como mucho, porque la bitácora no se puede limpiar y el reproductor
  -- vuelve a pedir la dirección al cambiar de parte o al recargar. Así llamar en bucle no la hace crecer sin tope
  insert into public.lesson_playback_log (user_id, lesson_id, part, mode, staff)
    select uid, p_lesson, p_part, case when use_youtube then 'youtube' else 'bunny' end, staff
    where not exists (
      select 1 from public.lesson_playback_log l
      where l.user_id = uid and l.lesson_id = p_lesson and l.part = p_part
        and l.delivered_at > now() - interval '60 seconds');

  select u.email into mail from auth.users u where u.id = uid;
  select pr.max_position_seconds into resume from public.lesson_progress pr
    where pr.user_id = uid and pr.lesson_id = p_lesson and pr.part = p_part;

  return jsonb_build_object(
    'ok', true,
    'mode', case when use_youtube then 'youtube' else 'bunny' end,
    -- En modo youtube no viaja el id de Bunny, aunque la parte lo tenga
    'video_id', case when use_youtube then null else asset.bunny_video_id end,
    'youtube_id', case when use_youtube then asset.youtube_id else null end,
    'part', asset.part,
    'duration_seconds', asset.duration_seconds,
    'parts', parts,
    'email', coalesce(mail, ''),
    -- Código opaco de la marca de agua. Se puede recalcular con el id de la cuenta para saber de quién es
    'watermark_code', upper(substr(encode(sha256(convert_to('studiare-wm-v1:' || uid::text, 'UTF8')), 'hex'), 1, 8)),
    'resume_seconds', coalesce(resume, 0),
    'staff', staff
  );
end;
$$;

-- ===================================================================== Permisos de las funciones
-- Los mismos que ya tenían. Desde 20270203000005 lo nuevo nace cerrado, así que se escriben a mano aunque se reemplacen
revoke all on function public.admin_setting_rules() from public, anon, authenticated, service_role;
revoke all on function public.lesson_playback_grant(uuid, integer) from public, anon, authenticated, service_role;
grant execute on function public.lesson_playback_grant(uuid, integer) to authenticated;
