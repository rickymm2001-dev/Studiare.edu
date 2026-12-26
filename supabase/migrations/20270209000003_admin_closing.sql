-- Cierre del panel de Administración (g5-admin). Cuatro arreglos chicos del lado de la base, sin tablas nuevas y sin
-- tocar datos
--
-- Lo que cambia
--   - admin_list_people entiende el filtro suspended, las cuentas con una suspensión vigente (account_suspensions sin
--     lifted_at, la misma regla de account_is_suspended). Misma firma y mismas columnas que la de
--     20270112000001_admin_as_instructor.sql, solo suma ese filtro. La página ya lo pide y, con la base de antes, dice que
--     el filtro llega con la próxima actualización
--   - admin_money_attention dice bien cuánto entró en un cobro repetido de una compra del carrito. El incidente
--     duplicate_payment no guarda su monto, y la lista ponía el precio de la primera orden hija, que es solo una parte del
--     cobro. El cobro repetido pasó antes la revisión del monto (amount_mismatch va primero en settle_course_checkout y en
--     settle_course_order), así que lo que entró es el total de la compra, como ya se hacía con intent_conflict. Misma
--     firma y mismas columnas que la de 20270122000002_admin_money_attention.sql. Un incidente que sí guarda su monto
--     (paid_after_close) lo sigue usando
--   - admin_new_students, nueva. Los alumnos nuevos de Inicio de Administración en 7 y 30 días sin las cuentas que se
--     cargaron del sitio anterior (con un acceso de origen migration o con la atribución migration o migrated), que se
--     cuentan aparte. Solo lectura, sin correos, y pide course_admin_gate
--   - El trabajo diario correos-vencimiento-cursos de pg_cron, el paso 2 del aviso de vencimiento por correo en
--     docs/DESPLIEGUE.md (20270121000008_expired_access.sql). Mismo nombre, misma hora y misma llamada que el SQL que se
--     iba a pegar a mano, así que si ya se pegó solo se reemplaza. No manda nada por sí solo. enqueue_course_expiry_reminders
--     no encola mientras el ajuste course_expiry_emails siga con enabled en false, que es como nace, ni con el interruptor
--     general email_delivery apagado. Prenderlo sigue siendo un paso aparte con el sí de Ricardo, porque es enviar correos
--     a alumnos. Si al aplicarla el ajuste ya está prendido (el admin lo pudo prender desde Funciones y reglas), NO programa
--     el trabajo, porque desde el día siguiente saldrían correos a alumnos. Lo dice con un aviso y se programa a mano,
--     con el sí de Ricardo en ese momento
--
-- Permisos. admin_list_people y admin_money_attention se reemplazan con create or replace y conservan los suyos. La
-- función nueva trae los suyos escritos, como pide 20270203000005_default_privileges
--
-- Repetible. Todo es create or replace y el trabajo de Cron se reemplaza por su nombre
-- Prueba en supabase/tests/admin_closing_test.sql
--
-- Para deshacerla. Quitar el trabajo con cron.unschedule('correos-vencimiento-cursos'), volver a correr las dos funciones de
-- sus migraciones y soltar admin_new_students(). La página cuenta como antes sin ella

-- ===================================================================== Personas, el filtro de suspendidas
create or replace function public.admin_list_people(
  p_query text default null,
  p_filter text default 'all',
  p_limit integer default 25,
  p_offset integer default 0
) returns table (
  user_id uuid,
  alias text,
  full_name text,
  email text,
  university text,
  role text,
  promoter boolean,
  courses integer,
  created_at timestamptz,
  total bigint
)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
declare
  v_like text;
  v_filter text := coalesce(nullif(btrim(p_filter), ''), 'all');
  v_limit integer := least(greatest(coalesce(p_limit, 25), 1), 100);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
begin
  perform public.course_admin_gate();
  if v_filter not in ('all', 'student', 'instructor', 'admin', 'promoter', 'suspended') then
    raise exception 'Ese filtro no existe' using errcode = '22023', hint = 'invalid_filter';
  end if;
  -- Los comodines del texto buscado se buscan tal cual
  if btrim(coalesce(p_query, '')) <> '' then
    v_like := '%' || replace(replace(replace(public.people_fold(btrim(left(p_query, 200))),
      '\', '\\'), '%', '\%'), '_', '\_') || '%';
  end if;
  return query
    with everyone as (
      select
        p.id as id,
        p.alias as alias,
        a.full_name as full_name,
        a.email as email,
        a.university as university,
        coalesce(r.role, 'student'::public.app_role)::text as role,
        exists (select 1 from public.promoters pr where pr.user_id = p.id and pr.revoked_at is null) as promoter,
        p.created_at as created_at
      from public.profiles p
      left join public.private_accounts a on a.user_id = p.id
      left join public.user_roles r on r.user_id = p.id
    ), page as (
      select e.*, count(*) over () as total
      from everyone e
      where (
          v_filter = 'all'
          or (v_filter = 'admin' and e.role in ('admin', 'owner'))
          or (v_filter in ('student', 'instructor') and e.role = v_filter)
          or (v_filter = 'instructor' and e.role in ('admin', 'owner') and (
            exists (select 1 from public.subjects own where own.instructor_id = e.id)
            or exists (select 1 from public.instructor_profiles ip where ip.user_id = e.id)))
          or (v_filter = 'promoter' and e.promoter)
          -- Una suspensión vigente es la que no se ha levantado, la misma regla de account_is_suspended
          or (v_filter = 'suspended' and exists (
            select 1 from public.account_suspensions sp where sp.user_id = e.id and sp.lifted_at is null))
        )
        and (
          v_like is null
          or public.people_fold(e.alias) like v_like
          or public.people_fold(e.full_name) like v_like
          or public.people_fold(e.email) like v_like
        )
      order by
        case e.role when 'owner' then 0 when 'admin' then 1 when 'physician' then 2 when 'instructor' then 3 else 4 end,
        e.created_at desc, e.id
      limit v_limit offset v_offset
    )
    select
      g.id, g.alias, g.full_name, g.email, g.university, g.role, g.promoter,
      (
        select count(*)::integer from public.subjects s
        where s.status in ('published', 'hidden') and exists (
          select 1 from public.access_grants ag
          where ag.user_id = g.id and ag.revoked_at is null and ag.starts_at <= now() and ag.ends_at > now()
            and (
              ag.scope = 'all_courses'
              or (ag.scope = 'subject' and ag.subject_id = s.id)
              or (ag.scope = 'block' and exists (
                select 1 from public.blocks b
                where b.id = ag.block_id and b.subject_id = s.id and b.status in ('published', 'hidden')))
              or (ag.scope = 'lesson' and exists (
                select 1 from public.lessons l join public.blocks b on b.id = l.block_id
                where l.id = ag.lesson_id and b.subject_id = s.id
                  and l.status in ('published', 'hidden') and b.status in ('published', 'hidden')))
            )
        )
      ),
      g.created_at, g.total
    from page g
    order by
      case g.role when 'owner' then 0 when 'admin' then 1 when 'physician' then 2 when 'instructor' then 3 else 4 end,
      g.created_at desc, g.id;
end;
$$;

-- ===================================================================== Cobros por revisar, el monto de un cobro repetido
-- La de 20270122000002 con un solo cambio. En duplicate_payment, y en cualquier tipo que no guarde su monto, lo que entró
-- es el total de la compra del carrito si la orden es hija de uno y, si es una orden suelta, su precio. Nunca el precio de
-- la primera orden hija
create or replace function public.admin_money_attention()
returns table (
  incident_id bigint, order_id uuid, kind text, payment_intent text, amount_cents bigint, expected_cents bigint,
  student_alias text, created_at timestamptz, title text, items integer, provider text, order_status text,
  checkout_id uuid, user_id uuid, student_email text
)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
begin
  perform public.course_refund_require_admin();
  return query
    select i.id, i.order_id, i.kind, i.detail ->> 'payment_intent',
      case when i.kind = 'amount_mismatch' then public.order_incident_cents(i.detail ->> 'received_cents')
        when i.kind = 'intent_conflict' then
          coalesce((ck.charged_total_mxn * 100)::bigint, (o.charged_mxn * 100)::bigint)
        else coalesce(public.order_incident_cents(i.detail ->> 'amount_cents'), (ck.charged_total_mxn * 100)::bigint,
          (o.charged_mxn * 100)::bigint) end,
      case when i.kind = 'amount_mismatch' then public.order_incident_cents(i.detail ->> 'expected_cents') end,
      pr.alias::text, i.created_at,
      public.course_target_title(p.lesson_id, p.block_id, p.subject_id),
      case when o.id is null then null
        when o.checkout_id is null then 1
        else (select count(*)::integer from public.orders x where x.checkout_id = o.checkout_id) end,
      o.provider, o.status, o.checkout_id, o.user_id, pa.email::text
    from public.order_incidents i
    left join public.orders o on o.id = i.order_id
    left join public.course_checkouts ck on ck.id = o.checkout_id
    left join public.products p on p.id = o.product_id
    left join public.profiles pr on pr.id = o.user_id
    left join public.private_accounts pa on pa.user_id = o.user_id
    where i.kind in ('paid_after_close', 'duplicate_payment', 'amount_mismatch', 'intent_conflict')
      and not exists (select 1 from public.order_incident_resolutions x where x.incident_id = i.id)
    order by i.created_at desc, i.id desc
    limit 200;
end;
$$;

-- ===================================================================== Inicio, los alumnos nuevos
-- Las cuentas de alumno creadas en los últimos 7 y 30 días. Las que se cargaron del sitio anterior no son alumnos nuevos,
-- aunque su cuenta se haya creado en esos días, y van aparte en week_migrated y month_migrated. Una cuenta es de la
-- migración si tiene un acceso de origen migration, vigente o no, o si su atribución dice migration o migrated (la carga
-- de alumnos y write_arrived_alone de 20261218000001_attribution.sql). latest son las tres más recientes sin las migradas,
-- con su nombre completo si lo dio y si no su alias, como hacía la página con Personas, y nunca su correo. El nombre
-- completo es opcional (handle_new_user solo guarda el correo), así que casi todas llegan con su alias
create or replace function public.admin_new_students() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_now timestamptz := now();
  v_result jsonb;
begin
  perform public.course_admin_gate();
  with students as (
    select p.id, coalesce(nullif(btrim(a.full_name), ''), p.alias) as name, p.created_at,
      (exists (select 1 from public.access_grants g where g.user_id = p.id and g.source = 'migration')
        or exists (select 1 from public.user_attribution ua
                   where ua.user_id = p.id and ua.reason in ('migration', 'migrated'))) as migrated
    from public.profiles p
    left join public.private_accounts a on a.user_id = p.id
    left join public.user_roles r on r.user_id = p.id
    where coalesce(r.role, 'student'::public.app_role) = 'student'
      and p.created_at >= v_now - interval '30 days'
  )
  select jsonb_build_object(
    'week', count(*) filter (where not s.migrated and s.created_at >= v_now - interval '7 days'),
    'month', count(*) filter (where not s.migrated),
    'week_migrated', count(*) filter (where s.migrated and s.created_at >= v_now - interval '7 days'),
    'month_migrated', count(*) filter (where s.migrated),
    'latest', coalesce((
      select jsonb_agg(jsonb_build_object('user_id', l.id, 'name', l.name, 'created_at', l.created_at)
        order by l.created_at desc, l.id)
      from (select x.id, x.name, x.created_at from students x where not x.migrated
            order by x.created_at desc, x.id limit 3) l
    ), '[]'::jsonb))
  into v_result
  from students s;
  return v_result;
end;
$$;

revoke all on function public.admin_new_students() from public, anon, authenticated, service_role;
grant execute on function public.admin_new_students() to authenticated;

-- ===================================================================== El aviso de vencimiento, cada día
-- Solo donde hay pg_cron. El mismo nombre reemplaza el trabajo, así correr esto otra vez no lo duplica y el SQL que
-- docs/DESPLIEGUE.md decía pegar a mano queda igual. No necesita Vault ni pg_net, porque no llama a nadie. En el Postgres
-- de las pruebas no hace nada (admin_closing_test.sql lo prueba con una imitación de pg_cron)
-- Con el aviso ya prendido no lo programa. Desde 20270121000005 el admin puede prender course_expiry_emails en Funciones y
-- reglas, y la página decía que el trabajo era un paso aparte con Ricardo. Programarlo así mandaría correos a alumnos al
-- día siguiente sin su sí. La misma regla de enqueue_course_expiry_reminders_at, prendido es enabled igual a true
do $$
begin
  if exists (select 1 from public.platform_settings
             where key = 'course_expiry_emails' and value -> 'enabled' = 'true'::jsonb) then
    raise notice 'course_expiry_emails ya está prendido. No se programó correos-vencimiento-cursos, porque desde el día siguiente saldrían correos a alumnos. Se programa a mano con el sí de Ricardo (docs/DESPLIEGUE.md, 20270121000008)';
    return;
  end if;
  if to_regnamespace('cron') is null and not exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    raise notice 'Sin pg_cron. El aviso de vencimiento se programa en el proyecto real';
    return;
  end if;
  if to_regnamespace('cron') is null then
    execute 'create extension if not exists pg_cron with schema pg_catalog';
  end if;
  execute $sql$
    select cron.schedule('correos-vencimiento-cursos', '17 15 * * *',
      $job$ select public.enqueue_course_expiry_reminders() $job$)
  $sql$;
end $$;

-- Comprobación. Debe dar true, false y true. Si la tercera sale false, el aviso de vencimiento ya estaba prendido y esta
-- migración no programó el trabajo (lo dijo con un aviso). Programarlo a mano manda correos a alumnos desde las 15:17 UTC
-- del día siguiente y pide el sí de Ricardo en ese momento. Revisarlo antes de aplicar evita la sorpresa
select
  to_regprocedure('public.admin_new_students()') is not null as alumnos_nuevos_creado,
  has_function_privilege('anon', 'public.admin_new_students()', 'execute')
    or has_function_privilege('anon', 'public.admin_list_people(text, text, integer, integer)', 'execute')
    or has_function_privilege('anon', 'public.admin_money_attention()', 'execute') as el_visitante_lee_el_panel,
  coalesce((select value -> 'enabled' is distinct from 'true'::jsonb from public.platform_settings
            where key = 'course_expiry_emails'), true) as aviso_de_vencimiento_apagado;
