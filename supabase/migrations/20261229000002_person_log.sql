-- Bitácora de una persona, para la pantalla Personas del administrador (/admin/personas). Solo lectura.
--
-- Qué agrega
--   - admin_person_log(p_user, p_limit). Junta en una sola lista, de lo más nuevo a lo más viejo, lo que ya guardan tres
--     bitácoras que solo se agregan, para una cuenta. Sin tablas ni columnas nuevas
--       role      role_audit, cada cambio de rol con el rol de antes y el de después (old_role y new_role en detail)
--       promoter  promoter_log, cada alta, cambio de tasas y baja de promotor, con sus tasas y su nota
--       course    admin_course_actions donde la cuenta es target_user (accesos dados o quitados, materias que se le
--                 asignan). instructor_role_set no sale aquí, porque set_user_role ya dejó el mismo cambio en role_audit
--                 y saldría dos veces
--   - Cada renglón trae el alias de quien lo hizo (del perfil) y nunca su correo ni su id. Del detalle de la asignación
--     de materia se quitan before y after, que son ids de cuentas, y queda el título de la materia
--   - Pasa por course_admin_gate (sesión, admin o dueño y dispositivo activo). p_limit va de 1 a 200, 50 por omisión
--
-- Es idempotente. Se corre después de 20261229000001_permissions_hardening.sql. No edita las migraciones anteriores

create or replace function public.admin_person_log(p_user uuid, p_limit integer default 50)
returns table (
  at timestamptz,
  source text,
  action text,
  actor_alias text,
  detail jsonb,
  note text
)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
declare
  v_limit integer := least(greatest(coalesce(p_limit, 50), 1), 200);
begin
  perform public.course_admin_gate();
  return query
    select x.at, x.source, x.action, pr.alias, x.detail, x.note
    from (
      select ra.changed_at as at, 'role'::text as source, 'role_changed'::text as action, ra.changed_by as actor,
        jsonb_build_object('old_role', ra.old_role::text, 'new_role', ra.new_role::text) as detail,
        null::text as note, ra.id as ord
      from public.role_audit ra
      where ra.user_id = p_user
      union all
      select pl.at, 'promoter'::text, pl.action, pl.actor,
        jsonb_build_object('direct_pct', pl.direct_pct, 'second_pct', pl.second_pct),
        pl.note, pl.id
      from public.promoter_log pl
      where pl.user_id = p_user
      union all
      select ac.created_at, 'course'::text, ac.action, ac.actor_id,
        case
          when ac.action = 'subject_instructor_set'
            then jsonb_strip_nulls(jsonb_build_object('subject_title', s.title))
          else ac.detail - 'before' - 'after'
        end,
        null::text, ac.id
      from public.admin_course_actions ac
      left join public.subjects s on s.id::text = ac.target_id and ac.action = 'subject_instructor_set'
      where ac.target_user = p_user and ac.action <> 'instructor_role_set'
    ) x
    left join public.profiles pr on pr.id = x.actor
    order by x.at desc, x.source, x.ord desc
    limit v_limit;
end;
$$;

revoke all on function public.admin_person_log(uuid, integer) from public, anon, authenticated, service_role;
grant execute on function public.admin_person_log(uuid, integer) to authenticated;
