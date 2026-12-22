-- Más acciones para el tope de peticiones por cuenta (hallazgo M3 de la auditoría de cierre)
--
-- take_rate_limit (20270203000001_rate_limits.sql) solo acepta las acciones de una lista cerrada. Esta migración le suma
-- seis, las de lesson-video-status, lesson-file-upload, create-course-checkout, create-plan-checkout, course-refund y
-- ai-proxy. Es la misma función con la misma firma, el mismo cuerpo y los mismos permisos. Solo crece la lista
--
-- El tope de cada función está en supabase/functions/_shared/rateLimit.ts. Una función publicada antes de aplicar esta
-- migración sigue contestando, deja pasar la petición y lo anota en el registro
--
-- No toca la tabla ni datos y es idempotente. Va después de 20270203000001. Si esa se vuelve a correr, después va esta
-- Deshacer
--   Volver a correr la parte de take_rate_limit de 20270203000001_rate_limits.sql

-- Cuenta una petición y dice si cabe. true, adelante. false, ya pasó de p_max en esta ventana. p_window va en segundos
create or replace function public.take_rate_limit(p_action text, p_max integer, p_window integer) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user uuid := auth.uid();
  v_start timestamptz;
  v_hits integer;
begin
  if v_user is null then
    raise exception 'Hace falta iniciar sesión' using errcode = '28000';
  end if;
  if p_action is null or p_action not in (
    'lesson_playback', 'lesson_file', 'lesson_progress', 'lesson_video_upload', 'cart_checkout', 'payment_recheck',
    'lesson_video_status', 'lesson_file_upload', 'course_checkout', 'plan_checkout', 'course_refund', 'ai_proxy'
  ) then
    raise exception 'Acción desconocida' using errcode = '22023';
  end if;
  if p_window is null or p_window not in (60, 600, 3600) or p_max is null or p_max < 1 then
    raise exception 'Tope inválido' using errcode = '22023';
  end if;
  v_start := to_timestamp(floor(extract(epoch from now()) / p_window) * p_window);
  insert into public.rate_limit_counters as c (user_id, action, window_seconds, window_start, hits)
    values (v_user, p_action, p_window, v_start, 1)
    on conflict (user_id, action, window_seconds) do update
      set hits = case when c.window_start = excluded.window_start then least(c.hits + 1, 1000000) else 1 end,
          window_start = excluded.window_start
    returning c.hits into v_hits;
  return v_hits <= p_max;
end;
$$;
revoke all on function public.take_rate_limit(text, integer, integer) from public, anon, authenticated, service_role;
grant execute on function public.take_rate_limit(text, integer, integer) to authenticated;
