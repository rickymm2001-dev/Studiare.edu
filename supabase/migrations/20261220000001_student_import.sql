-- M2. Importación de alumnos de studiare.mx (8.3 del plan de pregrado).
-- La carga la hace un script fuera del repo (scripts/migration) con la llave de servicio. Aquí solo hay tres
-- funciones que solo ejecuta service_role, ninguna toca tablas nuevas
--   import_student_access        da a una cuenta los accesos de migración que le tocan, en una sola transacción y
--                                sin repetir. Es lo que vuelve idempotente la carga
--   student_import_existing_users  qué correos ya tienen cuenta (lectura, para el en seco contra el servidor)
--   student_import_known_keys    qué llaves de carga (legacy_key de M1) existen en el catálogo (lectura)
--   student_import_block_lessons las clases de cada bloque pedido, para comprobar que un bloque es de un solo curso (lectura)
-- Una llave lleva su tipo al frente. lesson:c53, block:anatomia-i/torax o subject:anatomia-i. Es la legacy_key
-- que M1 guarda en lessons, blocks y subjects, tal cual
-- Repetible. Todo es create or replace (menos la lectura de cuentas, que se suelta y se crea) y los permisos se vuelven a poner
-- Prueba en supabase/tests/student_import_test.sql

-- Qué correos ya tienen cuenta. Devuelve el correo en minúsculas, si la cuenta confirmó su correo y si está
-- borrada. La carga no da accesos a una cuenta sin correo confirmado ni a una borrada. Cambia el tipo que
-- devuelve, así que se suelta la versión anterior (solo la usaba este script)
drop function if exists public.student_import_existing_users(text[]);
create function public.student_import_existing_users(p_emails text[])
returns table (email text, user_id uuid, email_confirmed_at timestamptz, deleted_at timestamptz)
language sql stable security definer set search_path = public, pg_temp as $$
  select lower(u.email)::text, u.id, u.email_confirmed_at, u.deleted_at
  from auth.users u
  where u.email is not null
    and lower(u.email) = any (select lower(e) from unnest(coalesce(p_emails, array[]::text[])) as e)
$$;

-- De las llaves pedidas, las que existen en el catálogo
create or replace function public.student_import_known_keys(p_keys text[])
returns text[]
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(array_agg(k.legacy_key order by k.legacy_key), array[]::text[])
  from (
    select s.legacy_key from public.subjects s where s.legacy_key = any (coalesce(p_keys, array[]::text[]))
    union
    select b.legacy_key from public.blocks b where b.legacy_key = any (coalesce(p_keys, array[]::text[]))
    union
    select l.legacy_key from public.lessons l where l.legacy_key = any (coalesce(p_keys, array[]::text[]))
  ) k
$$;

-- Las clases de cada bloque pedido, con su llave de carga (nula si no la tiene). Sirve para comprobar que un
-- bloque que se da por comprar un curso solo contiene clases de ese curso
create or replace function public.student_import_block_lessons(p_keys text[])
returns table (block_key text, lesson_key text)
language sql stable security definer set search_path = public, pg_temp as $$
  select b.legacy_key, l.legacy_key
  from public.blocks b
  join public.lessons l on l.block_id = b.id
  where b.legacy_key = any (coalesce(p_keys, array[]::text[]))
  order by b.legacy_key, l.legacy_key nulls first
$$;

-- Da los accesos de migración de una cuenta. Todo o nada, porque es una sola función
--   granted   el acceso nació en esta llamada
--   existing  la cuenta ya tenía un acceso de migración a eso (vivo, vencido o quitado). No se revive ni se repite,
--             así un acceso que el admin quitó después de la carga no regresa al repetir la corrida
-- Lanza 22023 si la cuenta no existe, si el periodo no es válido o si una llave no es de un tipo conocido o no
-- existe en el catálogo. Un bloqueo por cuenta evita que dos corridas a la vez den el mismo acceso dos veces.
-- Las reglas del periodo (fin después del inicio, menos de unos cinco años) las hace cumplir la tabla
create or replace function public.import_student_access(
  p_user uuid, p_keys text[], p_starts_at timestamptz, p_ends_at timestamptz
) returns table (legacy_key text, state text)
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_key text;
  v_scope text;
  v_target uuid;
  v_exists boolean;
begin
  if p_user is null or not exists (select 1 from auth.users u where u.id = p_user) then
    raise exception 'La cuenta no existe' using errcode = '22023';
  end if;
  if p_starts_at is null or p_ends_at is null or p_ends_at <= p_starts_at then
    raise exception 'El periodo del acceso no es válido' using errcode = '22023';
  end if;
  if p_keys is null or cardinality(p_keys) = 0 then
    return;
  end if;
  perform pg_advisory_xact_lock(hashtextextended('student_import:' || p_user::text, 0));
  for v_key in select distinct x from unnest(p_keys) as x order by x loop
    v_scope := null;
    v_target := null;
    if v_key like 'lesson:%' then
      v_scope := 'lesson';
      select l.id into v_target from public.lessons l where l.legacy_key = v_key;
    elsif v_key like 'block:%' then
      v_scope := 'block';
      select b.id into v_target from public.blocks b where b.legacy_key = v_key;
    elsif v_key like 'subject:%' then
      v_scope := 'subject';
      select s.id into v_target from public.subjects s where s.legacy_key = v_key;
    else
      raise exception 'La llave % no es de un tipo conocido', v_key using errcode = '22023';
    end if;
    if v_target is null then
      raise exception 'La llave % no existe en el catálogo', v_key using errcode = '22023';
    end if;
    select exists (
      select 1 from public.access_grants g
      where g.user_id = p_user and g.source = 'migration' and g.scope = v_scope
        and coalesce(g.lesson_id, g.block_id, g.subject_id) = v_target
    ) into v_exists;
    if not v_exists then
      perform public.grant_access(
        p_user, v_scope, v_target, p_starts_at, p_ends_at, 'migration', null, null, null,
        'Migración de studiare.mx'
      );
    end if;
    legacy_key := v_key;
    state := case when v_exists then 'existing' else 'granted' end;
    return next;
  end loop;
end;
$$;

-- Solo la llave de servicio. Ni una sesión de alumno ni la de un admin por la app llegan a estas funciones
revoke all on function public.student_import_existing_users(text[]) from public, anon, authenticated, service_role;
grant execute on function public.student_import_existing_users(text[]) to service_role;
revoke all on function public.student_import_block_lessons(text[]) from public, anon, authenticated, service_role;
grant execute on function public.student_import_block_lessons(text[]) to service_role;
revoke all on function public.student_import_known_keys(text[]) from public, anon, authenticated, service_role;
grant execute on function public.student_import_known_keys(text[]) to service_role;
revoke all on function public.import_student_access(uuid, text[], timestamptz, timestamptz)
  from public, anon, authenticated, service_role;
grant execute on function public.import_student_access(uuid, text[], timestamptz, timestamptz) to service_role;
