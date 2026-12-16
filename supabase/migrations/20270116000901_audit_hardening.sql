-- Endurecimiento de la auditoría del 16 de diciembre de 2026. Tres cambios pequeños, sin tocar datos
--
-- 1. private_accounts. El alumno podía cambiar su propio correo guardado ahí por la API, y el panel de administración
--    busca y muestra a las personas por ese correo (devoluciones, directorio, facturas, promotores). Ahora el alumno solo
--    puede cambiar sus datos de perfil, nunca email ni user_id, y el correo se copia solo de auth.users cuando cambia
-- 2. privacy_acceptances. Son la constancia de que aceptó el aviso de privacidad. El alumno podía editarlas o borrarlas.
--    Ahora solo las lee y agrega las suyas, y nadie cambia una ya guardada. Borrar la cuenta sigue borrándolas en cascada
-- 3. report_client_error, que se llama sin sesión, corta el texto antes de limpiarlo con expresiones regulares, para que
--    un texto enorme no gaste CPU de la base

-- 1. Correo de la cuenta
revoke update on public.private_accounts from authenticated;
grant update (birth_year, sex, state, situation, attempt, target_specialty, avatar, avatar_changed_at,
  details_changed_at, adult_confirmed_at, full_name, university, updated_at)
  on public.private_accounts to authenticated;

create or replace function public.sync_private_account_email() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  update public.private_accounts set email = coalesce(new.email, '') where user_id = new.id;
  return null;
end;
$$;
revoke all on function public.sync_private_account_email() from public, anon, authenticated, service_role;

drop trigger if exists on_auth_user_email_change on auth.users;
create trigger on_auth_user_email_change
  after update of email on auth.users
  for each row when (old.email is distinct from new.email)
  execute function public.sync_private_account_email();

-- 2. Constancias del aviso de privacidad
drop policy if exists privacy_own on public.privacy_acceptances;
drop policy if exists privacy_select on public.privacy_acceptances;
drop policy if exists privacy_insert on public.privacy_acceptances;
create policy privacy_select on public.privacy_acceptances for select to authenticated
  using (user_id = (select auth.uid()));
create policy privacy_insert on public.privacy_acceptances for insert to authenticated
  with check (user_id = (select auth.uid()));

create or replace function public.privacy_acceptances_no_update() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  raise exception 'privacy_acceptances solo se agrega' using errcode = '42501';
end;
$$;
revoke all on function public.privacy_acceptances_no_update() from public, anon, authenticated, service_role;
drop trigger if exists privacy_acceptances_no_update on public.privacy_acceptances;
create trigger privacy_acceptances_no_update before update on public.privacy_acceptances
  for each row execute function public.privacy_acceptances_no_update();

-- 3. Reporte de errores del navegador. La misma función, con el texto cortado antes de limpiarlo

-- Devuelve recorded, counted, full o invalid. Nunca lanza por datos raros, para que un error al
-- reportar un error no cause otro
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

  if (select count(*) from public.client_errors where day = v_day) >= public.client_errors_daily_cap() then
    return 'full';
  end if;
  insert into public.client_errors (day, fingerprint, kind, message, stack, screen, version)
    values (v_day, p_fingerprint, p_kind, v_message, nullif(v_stack, ''), v_screen, v_version)
    on conflict (day, fingerprint) do update
      set occurrences = public.client_errors.occurrences + 1, last_seen = now();
  return 'recorded';
exception when others then
  return 'invalid';
end;
$$;
revoke all on function public.report_client_error(text, text, text, text, text, text) from public, anon, authenticated, service_role;
grant execute on function public.report_client_error(text, text, text, text, text, text) to anon, authenticated;
