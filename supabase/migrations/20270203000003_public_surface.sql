-- Lo que se ve y se llama sin cuenta (hallazgos M6, B1 y B2 de la auditoría de cierre, y las funciones abiertas a visitantes)
--
--   1. M6. waitlist_limits baja de 60 a 15 altas por hora por red, y de 5000 a 300 en total. Solo toca los valores de hoy.
--      Si alguien ya puso otros en Configuración, se respetan. En la semana de lanzamiento se pueden subir ahí mismo
--   2. B1. Los umbrales internos de platform_settings solo los lee un administrador. La política settings_write ya le da
--      esa lectura (es for all con is_admin), así que basta con sacarlos de settings_read
--   3. B2. report_client_error separa el cupo del día, 100 sin sesión y 400 con sesión, y acepta 10 errores nuevos por
--      hora por red. Un error que ya está guardado sigue sumando, sin gastar cupo
--   4. is_admin, current_app_role y avatar_owner dejan de poder llamarse sin sesión
--
-- QUIÉN USABA CADA PERMISO Y POR QUÉ SIGUE FUNCIONANDO
--   - Lectura sin admin de los ocho ajustes. La página solo los lee en Administración (settingsApi.ts, bankAdmin.ts). Las
--     funciones de la base que los usan son security definer y no pasan por la política. before_user_created_hook lee con
--     su propia política (settings_auth_hook_read)
--   - is_admin y current_app_role sin sesión. Ninguna política para anon las llama. Las que las llaman son para
--     authenticated, que conserva su permiso, igual que service_role, que las corre dentro de los disparadores del
--     catálogo. ai-proxy pide current_app_role con el token de la persona
--   - avatar_owner sin sesión. Solo la usan las políticas del cajón de fotos, todas para authenticated
--
-- LAS OTRAS 14 FUNCIONES SIGUEN ABIERTAS A VISITANTES, porque son la portada, el catálogo y los formularios sin cuenta
--   alumni_survey_options y submit_alumni_review, la encuesta de exalumnos
--   join_course_waitlist y public_upcoming_courses, el registro anticipado
--   public_alumni_reviews, public_reviews, public_blog_post, public_blog_posts, public_course_support, public_instructor,
--   public_instructors y public_subject_instructor, las páginas públicas
--   site_notice, el aviso general. report_client_error, los errores de quien no ha entrado
--
-- Es idempotente. Deshacer
--   update public.platform_settings set value = value || '{"perIpPerHour":60,"globalPerHour":5000}' where key = 'waitlist_limits';
--   drop policy settings_read on public.platform_settings;
--   create policy settings_read on public.platform_settings for select to anon, authenticated using (true);
--   grant execute on function public.is_admin(), public.current_app_role(), public.avatar_owner(text) to anon;
--   y volver a correr la sección 3 de 20270116000901_audit_hardening.sql

-- ===================================================================== 1. Registro anticipado (M6)
update public.platform_settings set value = value || '{"perIpPerHour":15}'::jsonb, updated_at = now()
  where key = 'waitlist_limits' and value -> 'perIpPerHour' = '60'::jsonb;
update public.platform_settings set value = value || '{"globalPerHour":300}'::jsonb, updated_at = now()
  where key = 'waitlist_limits' and value -> 'globalPerHour' = '5000'::jsonb;

-- ===================================================================== 2. Ajustes internos (B1)
drop policy if exists settings_read on public.platform_settings;
create policy settings_read on public.platform_settings for select to anon, authenticated
  using (key <> all (array[
    'device_limits', 'playback_binge_policy', 'sanction_policy', 'waitlist_limits', 'alumni_review_limits',
    'commissions', 'bank_sync', 'alert_emails'
  ]));

-- ===================================================================== 3. Errores del navegador (B2)
alter table public.client_errors add column if not exists signed_in boolean not null default false;

-- Cuántos errores nuevos mandó cada red en cada hora. Sin dirección IP, solo la huella que ya usa el registro anticipado
create table if not exists public.client_error_networks (
  network_hash text not null check (network_hash ~ '^[0-9a-f]{64}$'),
  hour timestamptz not null,
  reports integer not null default 1 check (reports >= 1),
  primary key (network_hash, hour)
);
alter table public.client_error_networks enable row level security;
revoke all on public.client_error_networks from public, anon, authenticated, service_role;

create or replace function public.report_client_error(
  p_fingerprint text,
  p_kind text,
  p_message text,
  p_stack text,
  p_screen text,
  p_version text
) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_day date := (now() at time zone 'UTC')::date;
  v_message text;
  v_stack text;
  v_screen text;
  v_version text;
  v_signed_in boolean := auth.uid() is not null;
  v_reports integer;
begin
  if p_kind is null or p_kind not in ('error', 'rejection', 'render')
     or p_fingerprint is null or p_fingerprint !~ '^[0-9a-f]{8,64}$' then
    return 'invalid';
  end if;
  v_message := left(btrim(regexp_replace(public.client_errors_scrub(left(p_message, 2000)), '[[:cntrl:]]+', ' ', 'g')), 300);
  v_stack := left(regexp_replace(public.client_errors_scrub(left(p_stack, 6000)), '[^[:print:]' || chr(10) || ']+', ' ', 'g'), 1500);
  v_screen := left(regexp_replace(public.client_errors_scrub(left(p_screen, 400)), '[[:cntrl:]]+', ' ', 'g'), 80);
  v_version := left(regexp_replace(left(coalesce(p_version, ''), 200), '[[:cntrl:]]+', ' ', 'g'), 40);
  if v_message = '' then return 'invalid'; end if;

  -- El primer reporte del día limpia lo viejo
  if not exists (select 1 from public.client_errors where day = v_day) then
    delete from public.client_errors where day < v_day - public.client_errors_keep_days();
  end if;

  update public.client_errors set occurrences = occurrences + 1, last_seen = now()
    where day = v_day and fingerprint = p_fingerprint;
  if found then return 'counted'; end if;

  -- Cupo del día, aparte para quien no tiene sesión, así un visitante no tapa los errores de los alumnos
  if (select count(*) from public.client_errors where day = v_day and signed_in = v_signed_in)
     >= (case when v_signed_in then 400 else 100 end) then
    return 'full';
  end if;
  -- Cupo por red y por hora. Solo cuentan los errores nuevos. La red va como huella y se borra al día siguiente
  delete from public.client_error_networks where hour < now() - interval '1 day';
  insert into public.client_error_networks as n (network_hash, hour, reports)
    values (public.course_waitlist_ip_hash(), date_trunc('hour', now()), 1)
    on conflict (network_hash, hour) do update set reports = least(n.reports + 1, 1000000)
    returning n.reports into v_reports;
  if v_reports > 10 then return 'full'; end if;

  insert into public.client_errors (day, fingerprint, kind, message, stack, screen, version, signed_in)
    values (v_day, p_fingerprint, p_kind, v_message, nullif(v_stack, ''), v_screen, v_version, v_signed_in)
    on conflict (day, fingerprint) do update
      set occurrences = public.client_errors.occurrences + 1, last_seen = now();
  return 'recorded';
exception when others then
  return 'invalid';
end;
$$;
revoke all on function public.report_client_error(text, text, text, text, text, text) from public, anon, authenticated, service_role;
grant execute on function public.report_client_error(text, text, text, text, text, text) to anon, authenticated;

-- ===================================================================== 4. Funciones que no necesita un visitante
-- Primero el permiso a mano para quien sí las usa y después se quita el de todos
grant execute on function public.is_admin() to authenticated, service_role;
grant execute on function public.current_app_role() to authenticated, service_role;
revoke execute on function public.is_admin() from public, anon;
revoke execute on function public.current_app_role() from public, anon;
revoke execute on function public.avatar_owner(text) from public, anon;
