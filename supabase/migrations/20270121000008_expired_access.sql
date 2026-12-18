-- Lo que pasa después de comprar (auditoría de pregrado del 17 de diciembre de 2026). Los accesos que ya terminaron,
-- para la sección Vencidos de Mis cursos, y el aviso por correo de que un acceso comprado está por vencer.
--
-- Qué agrega
--   - my_expired_access(). Los accesos propios a un curso, una unidad o una clase que ya vencieron o que se quitaron,
--     con la fecha en que terminaron y un estado. expired es que venció, refunded que se quitó por una devolución y
--     revoked que se quitó por otra razón. Nunca sale el motivo guardado, ni quién lo quitó, ni la orden ni la nota.
--     De cada curso, unidad o clase sale solo su final más reciente, y no sale lo que hoy vuelve a estar cubierto por
--     un acceso vigente (el alumno ya lo compró otra vez o tiene todos los cursos). Tampoco los accesos de un plan por
--     suscripción, que no se vuelven a comprar desde la ficha del curso. A lo más 50 renglones
--   - El tipo de correo course_access_expiring en email_kinds y el ajuste course_expiry_emails en platform_settings,
--     que nace apagado
--   - enqueue_course_expiry_reminders(). Encola el aviso de que un acceso comprado vence, a los 30 y a los 7 días. NO
--     queda programada. Programarla es un paso aparte de docs/DESPLIEGUE.md que pide el sí de Ricardo
--
-- Reglas del aviso, que se hacen cumplir aquí
--   - Todo apagado de fábrica. Sin course_expiry_emails.enabled en true no encola nada, y además respeta el interruptor
--     general email_delivery y la pausa por tipo (email_delivery_on). Hacen falta los dos prendidos
--   - Una sola vez por acceso y por aviso. Los accesos de un alumno que vencen el mismo día (los de una compra con
--     carrito) van juntos en un solo correo, con la clave course_access_expiring, alumno, día de vencimiento y aviso
--     (30 o 7). La cola rechaza una clave repetida, así que correrla diario, o dos veces el mismo día, no repite nada
--   - El aviso de 30 días sale mientras faltan de 15 a 30 días y el de 7 cuando faltan 7 o menos. Entre 8 y 14 días no
--     sale ninguno, para que prender el ajuste con un acceso a 9 días no mande dos correos en dos días
--   - Solo accesos de una compra (source purchase). Con includeMigration en true entran también los que llegaron de la
--     migración del sitio anterior. Los manuales y los de suscripción nunca
--   - Respeta la baja del alumno. No se le avisa a quien se negó a las finalidades secundarias en su última aceptación
--     del aviso de privacidad (privacy_acceptances.marketing_opt_out) ni a quien se dio de baja de los recordatorios
--     por correo (review_reminder_prefs.unsubscribed_at)
--   - No se le avisa a quien ya lo renovó (otro acceso vigente al mismo contenido que termina después) ni a quien
--     tiene todos los cursos por un plan
--   - La cola nunca guarda correos. Solo títulos sin arroba, el día de vencimiento, cuántos accesos son y el aviso
--
-- Es idempotente, no lleva delete ni drop y no redefine ninguna función anterior. La bitácora de accesos solo se lee.
-- Va después de 20261222000001_course_emails.sql y de 20261029000001_email_reminders.sql

-- ===================================================================== Accesos vencidos o quitados
create or replace function public.my_expired_access()
returns table (
  scope text, subject_id uuid, subject_slug text, subject_title text, block_id uuid, block_title text,
  lesson_id uuid, lesson_title text, ended_at timestamptz, state text, listed boolean
)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then
    raise exception 'Hace falta iniciar sesión' using errcode = '28000';
  end if;
  if not public.is_active_device() then
    raise exception 'Este dispositivo no es el activo de la cuenta' using errcode = '42501';
  end if;
  return query
    with ended as (
      -- De cada curso, unidad o clase, el final más reciente
      select distinct on (g.scope, g.lesson_id, g.block_id, g.subject_id)
        g.scope as e_scope, g.lesson_id as e_lesson, g.block_id as e_block, g.subject_id as e_subject,
        least(coalesce(g.revoked_at, g.ends_at), g.ends_at) as e_ended,
        case
          when g.revoked_at is null then 'expired'
          when g.revoke_reason = 'refund' then 'refunded'
          else 'revoked'
        end as e_state
      from public.access_grants g
      where g.user_id = v_user
        and g.scope in ('lesson', 'block', 'subject')
        and g.source <> 'subscription'
        and (g.revoked_at is not null or g.ends_at <= now())
      order by g.scope, g.lesson_id, g.block_id, g.subject_id,
        least(coalesce(g.revoked_at, g.ends_at), g.ends_at) desc, g.created_at desc, g.id
    )
    select e.e_scope, sj.id, sj.slug, sj.title, bk.id, bk.title, ls.id, ls.title, e.e_ended, e.e_state,
      sj.status = 'published' and (bk.id is null or bk.status = 'published')
        and (ls.id is null or ls.status = 'published')
    from ended e
    left join public.lessons ls on ls.id = e.e_lesson
    left join public.blocks bk on bk.id = coalesce(e.e_block, ls.block_id)
    join public.subjects sj on sj.id = coalesce(e.e_subject, bk.subject_id)
    where sj.status in ('published', 'hidden')
      and (bk.id is null or bk.status in ('published', 'hidden'))
      and (ls.id is null or ls.status in ('published', 'hidden'))
      -- Lo que hoy vuelve a estar cubierto ya no es un vencido
      and not exists (
        select 1 from public.access_grants a
        where a.user_id = v_user and a.revoked_at is null and a.starts_at <= now() and a.ends_at > now()
          and (
            a.scope = 'all_courses'
            or (a.scope = 'subject' and a.subject_id = sj.id)
            or (a.scope = 'block' and a.block_id = bk.id)
            or (a.scope = 'lesson' and a.lesson_id = ls.id)
          )
      )
    order by e.e_ended desc, sj.title, bk.title nulls first, ls.title nulls first
    limit 50;
end;
$$;

-- ===================================================================== Tipo de correo y ajuste
insert into public.email_kinds (kind, description) values
  ('course_access_expiring', 'Acceso comprado a un curso por vencer, a 30 y a 7 días. Apagado hasta prender course_expiry_emails')
  on conflict (kind) do nothing;

-- Nace apagado. Lo prende Ricardo cuando decida mandar estos avisos, desde la base o desde Funciones y reglas del
-- panel (admin_update_setting, 20270121000005), que pide confirmar porque manda correos a alumnos
insert into public.platform_settings (key, value) values
  ('course_expiry_emails', '{"enabled":false,"includeMigration":false}')
  on conflict (key) do nothing;

-- ===================================================================== Encolar los avisos
-- Hace el trabajo con la hora que se le da, para probarlo con el reloj fijado. La que llamaría Cron es
-- enqueue_course_expiry_reminders, que le pasa now(). Devuelve cuántos correos encoló
create or replace function public.enqueue_course_expiry_reminders_at(p_now timestamptz) returns integer
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_settings jsonb;
  v_migration boolean;
  v_today date := (p_now at time zone 'America/Mexico_City')::date;
  v_row record;
  v_left integer;
  v_stage integer;
  v_count integer := 0;
begin
  select value into v_settings from public.platform_settings where key = 'course_expiry_emails';
  if v_settings is null or v_settings -> 'enabled' is distinct from 'true'::jsonb then
    return 0;
  end if;
  if not public.email_delivery_on('course_access_expiring') then
    return 0;
  end if;
  v_migration := coalesce(v_settings -> 'includeMigration' = 'true'::jsonb, false);

  for v_row in
    with eligible as (
      select g.user_id as e_user, g.ends_at as e_ends,
        (g.ends_at at time zone 'America/Mexico_City')::date as e_day,
        sj.slug as e_slug,
        left(btrim(regexp_replace(replace(coalesce(ls.title, bk.title, sj.title, ''), '@', ' '), '\s+', ' ', 'g')), 200)
          as e_title
      from public.access_grants g
      left join public.lessons ls on ls.id = g.lesson_id
      left join public.blocks bk on bk.id = coalesce(g.block_id, ls.block_id)
      join public.subjects sj on sj.id = coalesce(g.subject_id, bk.subject_id)
      where g.revoked_at is null
        and g.scope in ('lesson', 'block', 'subject')
        and (g.source = 'purchase' or (v_migration and g.source = 'migration'))
        and g.starts_at <= p_now and g.ends_at > p_now and g.ends_at <= p_now + interval '31 days'
        -- Solo lo que se puede volver a comprar desde su ficha
        and sj.status = 'published'
        and (bk.id is null or bk.status = 'published')
        and (ls.id is null or ls.status = 'published')
        -- La baja del alumno. Su última aceptación del aviso de privacidad y la baja de los recordatorios
        and not coalesce((
          select pa.marketing_opt_out from public.privacy_acceptances pa
          where pa.user_id = g.user_id order by pa.accepted_at desc, pa.id desc limit 1), false)
        and not exists (
          select 1 from public.review_reminder_prefs r
          where r.user_id = g.user_id and r.unsubscribed_at is not null)
        -- Ya lo renovó, o tiene todos los cursos por un plan
        and not exists (
          select 1 from public.access_grants a
          where a.user_id = g.user_id and a.id <> g.id and a.revoked_at is null and a.ends_at > p_now
            and (
              (a.scope = 'all_courses' and a.starts_at <= p_now)
              or (a.ends_at > g.ends_at and (
                (a.scope = 'subject' and a.subject_id = sj.id)
                or (a.scope = 'block' and a.block_id = bk.id)
                or (a.scope = 'lesson' and a.lesson_id = ls.id)))
            )
        )
    )
    select e.e_user, e.e_day, min(e.e_ends) as first_end, count(*)::integer as total,
      (array_agg(e.e_title order by e.e_ends, e.e_title))[1:5] as titles,
      case when count(distinct e.e_slug) = 1 then min(e.e_slug) end as slug
    from eligible e
    where e.e_title <> ''
    group by e.e_user, e.e_day
    order by e.e_day, e.e_user
  loop
    begin
      v_left := v_row.e_day - v_today;
      if v_left <= 7 then
        v_stage := 7;
      elsif v_left between 15 and 30 then
        v_stage := 30;
      else
        continue;
      end if;
      if public.enqueue_email(
        v_row.e_user, null, 'course_access_expiring',
        'course_access_expiring:' || v_row.e_user::text || ':' || v_row.e_day::text || ':' || v_stage::text,
        jsonb_build_object(
          'titles', to_jsonb(v_row.titles), 'count', v_row.total, 'accessEnd', v_row.first_end,
          'stage', v_stage, 'slug', v_row.slug)
      ) then
        v_count := v_count + 1;
      end if;
    exception when others then
      -- Un acceso raro de un alumno no frena a los demás. Sin datos de nadie
      raise warning 'enqueue_course_expiry_reminders: un aviso se saltó (%)', sqlstate;
    end;
  end loop;
  return v_count;
end;
$$;

create or replace function public.enqueue_course_expiry_reminders() returns integer
language sql security definer set search_path = public, pg_temp as $$
  select public.enqueue_course_expiry_reminders_at(now())
$$;

-- ===================================================================== Permisos de las funciones
-- Supabase da execute a todos al crear una función. Aquí se cierra. La lectura del alumno pide sesión y dispositivo
-- activo por dentro. El encolado solo lo ejecuta la llave de servicio, y su versión con reloj nadie de la API
revoke all on function public.my_expired_access() from public, anon, authenticated, service_role;
grant execute on function public.my_expired_access() to authenticated;
revoke all on function public.enqueue_course_expiry_reminders_at(timestamptz) from public, anon, authenticated, service_role;
revoke all on function public.enqueue_course_expiry_reminders() from public, anon, authenticated, service_role;
grant execute on function public.enqueue_course_expiry_reminders() to service_role;

-- Comprobación. Debe dar true, true y false
select
  to_regprocedure('public.my_expired_access()') is not null
    and has_function_privilege('authenticated', 'public.my_expired_access()', 'execute') as vencidos_creado,
  exists (select 1 from public.email_kinds where kind = 'course_access_expiring')
    and exists (select 1 from public.platform_settings where key = 'course_expiry_emails') as aviso_sembrado,
  has_function_privilege('authenticated', 'public.enqueue_course_expiry_reminders()', 'execute')
    or has_function_privilege('anon', 'public.enqueue_course_expiry_reminders()', 'execute')
    or has_function_privilege('anon', 'public.my_expired_access()', 'execute') as la_api_encola_avisos;
