-- Dos pendientes de E2 y D1 (docs/PLAN_PREGRADO.md, bloques E2 y D1).
--
-- Qué agrega
--   - my_commissions(p_limit, p_offset). La vista del promotor de sus propias comisiones. Solo lo de quien la llama
--     (auth.uid), con sesión y dispositivo activo. Devuelve si la cuenta es promotor, si sigue vigente, el resumen de
--     su saldo (disponible, por llegar, pagado y saldo, las mismas cuentas del panel del admin) y sus renglones del
--     libro, del más nuevo al más viejo, con monto, fecha y estado. NO lleva nada que identifique al comprador. Ni
--     correo, ni nombre, ni alias, ni id de la orden, ni id de la cuenta, ni la referencia de la transferencia. Una
--     cuenta que nunca fue promotor y no tiene renglones recibe solo promoter en falso, y así la pantalla se esconde
--   - instr_set_quiz_status vuelve a definirse con un candado más. Esconder un cuestionario publicado que sostiene una
--     clase publicada (es lo único que la clase tiene, sin video ni archivo ni otro cuestionario publicado con
--     preguntas) se niega con el hint last_content. Es la misma regla que remove_lesson_file ya aplica al último
--     archivo. Para sacar la clase de la vitrina se esconde la clase
--
-- Los libros de comisiones no se tocan. Esta migración solo lee commission_ledger
--
-- Es idempotente. Se corre después de 20261225000001_trigger_function_grants.sql. No edita las migraciones anteriores,
-- redefine instr_set_quiz_status con create or replace

-- ===================================================================== Mis comisiones
-- Estados de un renglón. pending todavía no está disponible (o su orden tiene una disputa abierta), available ya lo
-- está, reversed una comisión que se anuló o la reversa misma, paid un pago de un corte. Los montos tienen signo, como
-- el libro. Las cifras del resumen salen de commission_balance_rows, igual que las del admin, con lo pagado en positivo
create or replace function public.my_commissions(p_limit integer default 25, p_offset integer default 0)
returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := auth.uid();
  v_limit integer := least(greatest(coalesce(p_limit, 25), 1), 100);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_is boolean;
  v_available numeric;
  v_pending numeric;
  v_paid numeric;
  v_balance numeric;
  v_total bigint;
  v_rows jsonb;
begin
  if v_uid is null then
    raise exception 'Hace falta iniciar sesión' using errcode = '28000';
  end if;
  if not public.is_active_device() then
    raise exception 'Este dispositivo no es el activo de la cuenta' using errcode = '42501';
  end if;
  select exists (select 1 from public.promoters p where p.user_id = v_uid)
      or exists (select 1 from public.commission_ledger l where l.promoter_id = v_uid)
    into v_is;
  if not v_is then
    return jsonb_build_object('promoter', false);
  end if;
  select b.available_mxn + b.reversed_mxn, b.pending_mxn, -b.paid_mxn, b.balance_mxn
    into v_available, v_pending, v_paid, v_balance
    from public.commission_balance_rows(now()) b
    where b.promoter_id = v_uid;
  select count(*) into v_total from public.commission_ledger l where l.promoter_id = v_uid;
  select coalesce(jsonb_agg(jsonb_build_object(
      'kind', x.kind, 'amount_mxn', x.amount_mxn, 'level', x.level, 'pct', x.pct, 'reason', x.reason,
      'status', x.status, 'created_at', x.created_at, 'available_at', x.available_at
    ) order by x.id desc), '[]'::jsonb)
    into v_rows
    from (
      select l.id, l.kind, l.amount_mxn, l.level, l.pct, l.reason, l.created_at, l.available_at,
        case
          when l.kind = 'payout' then 'paid'
          when l.kind = 'reversal' then 'reversed'
          when exists (select 1 from public.commission_ledger rv where rv.reverses_id = l.id) then 'reversed'
          when ord.status = 'disputed'
               and not exists (select 1 from public.course_order_reversals cr where cr.order_id = ord.id) then 'pending'
          when l.available_at > now() then 'pending'
          else 'available'
        end as status
      from public.commission_ledger l
      left join public.orders ord on ord.id = l.order_id
      where l.promoter_id = v_uid
      order by l.id desc
      limit v_limit offset v_offset
    ) x;
  return jsonb_build_object(
    'promoter', true,
    'active', public.is_active_promoter(v_uid),
    'summary', jsonb_build_object(
      'available_mxn', coalesce(v_available, 0), 'pending_mxn', coalesce(v_pending, 0),
      'paid_mxn', coalesce(v_paid, 0), 'balance_mxn', coalesce(v_balance, 0)
    ),
    'total', v_total,
    'rows', v_rows
  );
end;
$$;

revoke all on function public.my_commissions(integer, integer) from public, anon, authenticated, service_role;
grant execute on function public.my_commissions(integer, integer) to authenticated;

-- ===================================================================== D1. El último contenido de una clase publicada
-- Igual que en 20261224000001_instructor_panel.sql, con una regla más. Al esconder un cuestionario publicado de una
-- clase publicada, la clase debe conservar un archivo o un video, u otro cuestionario publicado con preguntas. Se
-- bloquea la fila de la clase antes de contar, como hace remove_lesson_file, para que esconder el cuestionario y quitar
-- el último archivo a la vez no dejen la clase vacía
create or replace function public.instr_set_quiz_status(p_quiz uuid, p_status text) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_old text;
  v_count integer;
  v_lesson uuid;
  v_lesson_status text;
begin
  perform public.instr_gate();
  if coalesce(p_status not in ('published', 'hidden'), true) or p_quiz is null then
    perform public.instr_fail('Datos no válidos', 'invalid');
  end if;
  if not public.can_manage_quiz(p_quiz) then
    perform public.instr_deny();
  end if;
  select z.status, z.question_count, z.lesson_id into v_old, v_count, v_lesson
    from public.quizzes z where z.id = p_quiz for update;
  if v_old is null then
    perform public.instr_deny();
  end if;
  if v_old = p_status then
    return p_status;
  end if;
  perform public.instr_audit(auth.uid(), 'set_quiz_status', 'quiz', p_quiz);
  if p_status = 'hidden' and v_old = 'draft' then
    perform public.instr_fail('Un borrador no se esconde, se publica o se borra', 'cannot_hide_draft');
  end if;
  if p_status = 'published' and v_count < 1 then
    perform public.instr_fail('Agrega al menos una pregunta antes de publicar', 'needs_questions');
  end if;
  if p_status = 'hidden' and v_old = 'published' and v_lesson is not null then
    select l.status into v_lesson_status from public.lessons l where l.id = v_lesson for update;
    if v_lesson_status = 'published'
       and not exists (select 1 from public.lesson_assets a where a.lesson_id = v_lesson)
       and not exists (
         select 1 from public.quizzes z
         where z.lesson_id = v_lesson and z.id <> p_quiz and z.status = 'published' and z.question_count > 0
       ) then
      perform public.instr_fail(
        'Una clase publicada conserva al menos un archivo, un video o un cuestionario. Esconde la clase o agrega otro contenido primero',
        'last_content');
    end if;
  end if;
  update public.quizzes set status = p_status where id = p_quiz;
  return p_status;
end;
$$;

revoke all on function public.instr_set_quiz_status(uuid, text) from public, anon, authenticated, service_role;
grant execute on function public.instr_set_quiz_status(uuid, text) to authenticated;
