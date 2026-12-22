-- Tope de peticiones por cuenta para las funciones caras (hallazgo M3 de la auditoría de cierre)
--
-- lesson-playback, lesson-file, lesson-progress, lesson-video-upload, create-cart-checkout y course-payment-recheck
-- cuentan cuántas veces las llama cada cuenta. Esta migración agrega el contador y la función que lo sube. Las
-- funciones la llaman con el token de quien pide (supabase/functions/_shared/rateLimit.ts)
--
-- Reglas
--   - Hay un renglón por cuenta, acción y tamaño de ventana, y se reusa. La tabla no crece con el uso
--   - La acción y la ventana salen de listas cerradas, así nadie llena la tabla con nombres inventados
--   - El tamaño de la ventana es parte de la llave. Quien llame a mano a la función con otra ventana sube otro contador y
--     no reinicia el que usan las funciones. Llamarla a mano solo gasta el cupo propio
--   - La cuenta sale de auth.uid(). Nadie puede gastar el cupo de otra persona
--
-- No cambia nada por sí sola, porque ninguna función la llama todavía. Es idempotente
-- Deshacer
--   drop function if exists public.take_rate_limit(text, integer, integer);
--   drop table if exists public.rate_limit_counters;

create table if not exists public.rate_limit_counters (
  user_id uuid not null references auth.users (id) on delete cascade,
  action text not null check (char_length(action) <= 40),
  window_seconds integer not null check (window_seconds in (60, 600, 3600)),
  window_start timestamptz not null,
  hits integer not null default 1 check (hits >= 1),
  primary key (user_id, action, window_seconds)
);
alter table public.rate_limit_counters enable row level security;
revoke all on public.rate_limit_counters from public, anon, authenticated, service_role;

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
    'lesson_playback', 'lesson_file', 'lesson_progress', 'lesson_video_upload', 'cart_checkout', 'payment_recheck'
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
