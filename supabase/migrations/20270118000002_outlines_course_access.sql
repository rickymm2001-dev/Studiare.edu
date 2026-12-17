-- Los apuntes de quien compró un curso también se guardan en la nube (auditoría del 17 de diciembre de 2026).
--
-- Qué pasaba
--   En pregrado Apuntes y Repasar abren con «un curso activo» (hasToolsAccess en src/data/catalog/coverage.ts,
--   sobre my_access). Pero sync_push_records solo guardaba los apuntes (registros outline de sync_records) con
--   un plan de pago del ENARM (caller_has_paid_plan, B8). Quien compraba un curso sin plan escribía apuntes que
--   el servidor ignoraba sin error. Se quedaban en su dispositivo y se perdían al cambiar de equipo
--
-- Qué cambia
--   - outlines_open(usuario), la única regla de quién guarda apuntes en la nube. Es true con un plan de pago
--     vigente (has_paid_plan, como antes), con las herramientas vigentes (lo mismo que has_tools) o con cualquier
--     acceso vigente a un curso, sea una clase, un bloque, una materia o todos los cursos. Es la misma regla que
--     hasToolsAccess del cliente, más el plan de pago del ENARM. Si cambia una, cambia la otra. Un acceso de
--     inteligencia artificial (ai) solo no cuenta, igual que en el cliente
--   - my_outlines_open(), la misma pregunta para quien llama. La usa la sincronización del navegador
--     (src/data/sync/runSync.ts) para saber si ya puede mandar otra vez los apuntes que el servidor le ignoró.
--     Pregunta al servidor en vez de repetir la regla, así un navegador publicado antes de aplicar esta
--     migración no da por subidos apuntes que la función anterior todavía ignora
--   - sync_push_records, igual que en 20261024000001_catalog_free_access_and_caps.sql salvo una línea. Los
--     apuntes se abren con outlines_open y ya no solo con caller_has_paid_plan
--
-- Qué no cambia
--   - Sin plan y sin ningún acceso vigente los apuntes se siguen ignorando sin tumbar la subida, y la marca de
--     borrado de uno que ya estaba en la nube se sigue guardando. Los topes de la cuenta (SY003), el tope de
--     262144 bytes por registro y el dispositivo activo quedan igual
--   - Leer los apuntes propios nunca dependió del plan (sync_records_select) y Borrar mis datos los quita todos
--   - Party sigue pidiendo un plan de pago (party_open con caller_has_paid_plan). Un curso no abre Party
--   - No toca tablas ni datos. Los apuntes que ya estaban en la nube quedan como estaban
--
-- Es idempotente y no lleva sentencias delete ni drop. Va después de 20261021000001 (has_paid_plan) y de
-- 20261024000001 (la sincronización con topes). Si alguien vuelve a correr 20261021000001 o 20261024000001
-- hay que correr esta otra vez después, porque esas dos traen sync_push_records con la regla anterior. Por eso
-- los planes b11 y f2 de deploy/, que llevan 20261024000001, también la llevan después, además de a2.
-- No depende de las tablas de pregrado. outlines_open pregunta si access_grants existe antes de leerla, así
-- que en un proyecto de antes de 20261210000001 se aplica sin romperse y decide solo con el plan de pago.
-- Para volver atrás basta correr otra vez la sección Cuota de sincronización de 20261024000001, que deja
-- sync_push_records como estaba. Las dos funciones nuevas pueden quedarse, porque ya nadie las llamaría

-- ===================================================================== Quién guarda apuntes en la nube
-- true si la cuenta tiene un plan de pago vigente, las herramientas vigentes o un acceso vigente a un curso
-- (empezó, no venció y no se quitó). Es el único lugar de esta regla en el servidor y sigue a hasToolsAccess
-- del cliente. El alcance tools es lo que mira has_tools, y los otros cuatro son los que cuentan como curso.
-- Va en plpgsql y pregunta antes si access_grants existe, para que la migración se pueda aplicar en un
-- proyecto que todavía no tiene las tablas de pregrado (planes b11 y f2). Ahí decide solo el plan de pago.
-- Ayuda interna. La llaman my_outlines_open y sync_push_records, que corren con los permisos de su dueño, así
-- que ninguna sesión la ejecuta por la API ni pregunta por otra cuenta
create or replace function public.outlines_open(p_user uuid) returns boolean
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if p_user is null then
    return false;
  end if;
  if public.has_paid_plan(p_user) then
    return true;
  end if;
  if to_regclass('public.access_grants') is null then
    return false;
  end if;
  return exists (
    select 1 from public.access_grants g
    where g.user_id = p_user
      and g.scope in ('tools', 'lesson', 'block', 'subject', 'all_courses')
      and g.revoked_at is null and g.starts_at <= now() and g.ends_at > now()
  );
end;
$$;

-- Lo mismo para quien llama. Solo dice sí o no de la propia cuenta. Sin sesión da false
create or replace function public.my_outlines_open() returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select public.outlines_open(auth.uid())
$$;

-- ===================================================================== Sincronización de registros
-- Copia completa de la de 20261024000001_catalog_free_access_and_caps.sql. Lo único distinto es de dónde sale
-- v_outlines_open
create or replace function public.sync_push_records(p_records jsonb) returns integer
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user uuid := auth.uid();
  v_rec jsonb;
  v_changed integer := 0;
  v_rows integer;
  v_updated timestamptz;
  v_deleted timestamptz;
  v_outlines_open boolean;
  v_old_size integer;
  v_old_deleted timestamptz;
  v_existed boolean;
  v_new_size integer;
  v_growth bigint;
  v_grow_records bigint := 0;
  v_grow_bytes bigint := 0;
  v_used_records bigint;
  v_used_bytes bigint;
begin
  if v_user is null then
    raise exception 'Hace falta iniciar sesión' using errcode = '28000';
  end if;
  if not public.is_active_device() then
    raise exception 'Este dispositivo no es el activo de la cuenta' using errcode = '42501';
  end if;
  if p_records is null or jsonb_typeof(p_records) <> 'array' then
    raise exception 'Se esperaba un arreglo de registros' using errcode = '22023';
  end if;
  if jsonb_array_length(p_records) > 500 then
    raise exception 'Máximo 500 registros por subida' using errcode = '22023';
  end if;
  -- Apuntes es de los planes de pago (respuesta 20) y, en pregrado, de quien tiene las herramientas o un curso
  -- vigente (outlines_open). Se revisa una vez por subida
  v_outlines_open := public.outlines_open(v_user);

  perform pg_advisory_xact_lock(hashtextextended('sync:' || v_user::text, 0));

  for v_rec in select value from jsonb_array_elements(p_records) loop
    if jsonb_typeof(v_rec) <> 'object'
       or (v_rec ->> 'kind') is null
       or (v_rec ->> 'kind') not in ('deck', 'note', 'card', 'outline', 'widget_layout')
       or (v_rec ->> 'id') is null
       or char_length(v_rec ->> 'id') not between 1 and 64
       or jsonb_typeof(v_rec -> 'data') <> 'object'
       or octet_length((v_rec -> 'data')::text) > 262144 then
      raise exception 'Registro de sincronización inválido' using errcode = '22023';
    end if;
    v_updated := (v_rec ->> 'updatedAt')::timestamptz;
    v_deleted := nullif(v_rec ->> 'deletedAt', '')::timestamptz;
    if v_updated is null then
      raise exception 'Falta updatedAt' using errcode = '22023';
    end if;
    -- Una fecha en el futuro lejano ganaría todos los conflictos para siempre. Un navegador sano
    -- ya revisó su reloj contra sync_clock, así que esto solo frena a uno manipulado
    if v_updated > clock_timestamp() + interval '10 minutes' then
      raise exception 'updatedAt está en el futuro' using errcode = 'SY002';
    end if;

    -- Lo que el registro pesaba y si estaba borrado antes de escribir. Sin fila quedan en null
    select pg_column_size(r.data), r.deleted_at, true into v_old_size, v_old_deleted, v_existed
      from public.sync_records r
      where r.user_id = v_user and r.kind = v_rec ->> 'kind' and r.record_id = v_rec ->> 'id';

    if (v_rec ->> 'kind') = 'outline' and not v_outlines_open then
      -- Sin plan ni curso un apunte no se crea ni se cambia en la nube. Se ignora sin tumbar la subida, así
      -- los mazos y las tarjetas del mismo lote siguen llegando, y la app lo vuelve a mandar con el
      -- primer plan de pago o curso. Borrar sí se puede. Al apunte que ya estaba se le pone la marca de borrado
      -- sobre lo que ya tenía la nube, con la fecha de borrado y la de cambio también dentro de data,
      -- porque es lo que leen los otros dispositivos. El resto de data que mande el navegador no se
      -- guarda. Una marca sin apunte en la nube no crea nada
      if v_deleted is null then
        continue;
      end if;
      -- La app borra con la misma fecha en las dos. Una marca infinita o posterior al cambio no es
      -- una fecha de borrado
      if not isfinite(v_deleted) or v_deleted > v_updated then
        raise exception 'La marca de borrado no es una fecha válida' using errcode = '22023';
      end if;
      update public.sync_records r
        set data = r.data || jsonb_build_object(
              'deletedAt', to_char(v_deleted at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
              'updatedAt', to_char(v_updated at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
            ),
            updated_at = v_updated,
            deleted_at = v_deleted,
            server_seq = nextval('public.sync_records_seq')
        where r.user_id = v_user and r.kind = 'outline' and r.record_id = v_rec ->> 'id'
          and v_updated > r.updated_at;
      get diagnostics v_rows = row_count;
    else
      insert into public.sync_records as r (user_id, kind, record_id, data, updated_at, deleted_at, server_seq)
      values (
        v_user, v_rec ->> 'kind', v_rec ->> 'id', v_rec -> 'data', v_updated, v_deleted,
        nextval('public.sync_records_seq')
      )
      on conflict (user_id, kind, record_id) do update
        set data = excluded.data,
            updated_at = excluded.updated_at,
            deleted_at = excluded.deleted_at,
            server_seq = excluded.server_seq
        where excluded.updated_at > r.updated_at;
      get diagnostics v_rows = row_count;
    end if;
    v_changed := v_changed + v_rows;

    -- Cuánto creció la cuenta con este registro, con el tamaño que quedó guardado
    if v_rows > 0 then
      select pg_column_size(r.data) into v_new_size
        from public.sync_records r
        where r.user_id = v_user and r.kind = v_rec ->> 'kind' and r.record_id = v_rec ->> 'id';
      if v_existed is not true then
        v_grow_records := v_grow_records + 1;
        v_grow_bytes := v_grow_bytes + v_new_size;
      else
        v_growth := v_new_size - v_old_size;
        if v_growth > 0 and v_deleted is not null and v_old_deleted is null then
          v_growth := greatest(v_growth - 1024, 0);
        end if;
        v_grow_bytes := v_grow_bytes + v_growth;
      end if;
    end if;
  end loop;

  if v_grow_records > 0 or v_grow_bytes > 0 then
    select count(*), coalesce(sum(pg_column_size(r.data)), 0) into v_used_records, v_used_bytes
      from public.sync_records r where r.user_id = v_user;
    if (v_grow_records > 0 and v_used_records > public.platform_quota('sync_records'))
       or (v_grow_bytes > 0 and v_used_bytes > public.platform_quota('sync_bytes')) then
      raise exception 'Se llenó el espacio de sincronización de la cuenta'
        using errcode = 'SY003', detail = format('records %s, bytes %s', v_used_records, v_used_bytes);
    end if;
  end if;
  return v_changed;
end;
$$;

-- ===================================================================== Permisos de las funciones
-- outlines_open es una ayuda interna y no la ejecuta nadie por la API, igual que has_paid_plan. my_outlines_open
-- y sync_push_records, solo una sesión iniciada
revoke all on function public.outlines_open(uuid) from public, anon, authenticated, service_role;
revoke all on function public.my_outlines_open() from public, anon, service_role;
grant execute on function public.my_outlines_open() to authenticated;
revoke all on function public.sync_push_records(jsonb) from public, anon, service_role;
grant execute on function public.sync_push_records(jsonb) to authenticated;

-- Comprobación. Debe dar true, false y true
select
  position('outlines_open(v_user)' in pg_get_functiondef('public.sync_push_records(jsonb)'::regprocedure)) > 0
    as apuntes_con_curso,
  has_function_privilege('authenticated', 'public.outlines_open(uuid)', 'execute')
    or has_function_privilege('anon', 'public.my_outlines_open()', 'execute') as ayuda_abierta_a_la_api,
  has_function_privilege('authenticated', 'public.my_outlines_open()', 'execute') as sesion_pregunta_lo_suyo;
