-- El instructor ve qué clases de su curso todavía no tienen video (rediseño de interiores, lote D4)
--
-- El problema. El editor de curso solo sabe cuántos materiales tiene cada clase (asset_count), que suma videos, PDF e
-- imágenes. Una clase con un PDF y sin video se ve igual que una completa, y una cuya primera subida todavía se procesa se
-- ve igual que una vacía
--
-- Qué redefine, con la misma firma, el mismo tipo de retorno y los mismos permisos
--   - instr_get_subject(uuid). La misma de 20270118000003_admin_people_and_lesson_delete.sql con tres campos más en cada
--     clase, que nunca son null. Los candados (instr_gate, can_manage_subject e instr_deny), el orden, las cuentas y lo
--     que se deja fuera (las clases archivadas) no cambian
--       has_video, true o false. Si la clase tiene al menos un renglón de video en lesson_assets, de Bunny o de YouTube,
--         en cualquiera de sus partes
--       video_pending, true o false. Si la clase todavía no tiene video y su primera subida va en camino o espera que
--         alguien confirme su duración. Con has_video en true siempre es false
--       file_count, cuántos PDF e imágenes tiene, para el icono de archivo. asset_count no alcanza, porque una clase con
--         dos partes de video y otra con un video y un PDF dan 2
--
-- Por qué campos y no una función nueva
--   - La página valida esta respuesta con z.object (src/data/instructor/schemas.ts), que ignora lo que no conoce. Una
--     página sin actualizar sigue abriendo el curso igual que hoy
--   - Así el árbol y el aviso llegan en la misma lectura y no se pueden contradecir
--
-- Lo que hay que saber
--   - has_video y video_pending solo dicen sí o no. El id de Bunny, el de YouTube, el de la subida, la ruta de un archivo
--     y el título de un material siguen sin salir de esta función
--   - Una subida que Bunny todavía procesa, o que espera que alguien confirme su duración, no cuenta como video, porque
--     el alumno aún no lo puede ver. lesson_assets la recibe cuando settle_lesson_video la da por buena
--     (20270202000001_video_swap_when_ready.sql). Una clase que ya tenía video sigue en true mientras se le sube otro
--   - Falta video es has_video false y video_pending false. Una subida que falló o se canceló vuelve a ese caso
--   - Una subida en processing deja de contar a los 7 días, los mismos que la sigue el reloj de 20270207000001. Pasado eso
--     nadie la va a resolver sola y la clase no debe decir para siempre que se procesa. La que espera una confirmación
--     cuenta hasta que alguien la resuelva
--   - No pide índice nuevo. La llave única de lesson_assets (lesson_id, kind, part) y lesson_video_jobs_part (lesson_id,
--     part, seq) ya responden las preguntas
--   - Si 20261224000001 o 20270118000003 se vuelven a correr, después va esta, porque regresan la función sin estos campos
--
-- Es idempotente. Sin datos, sin tablas, sin drop ni delete. Va después de 20270214000001_audit_fixes.sql. Para deshacerla
-- se vuelve a correr solo la definición de instr_get_subject de 20270118000003, con la misma firma y los mismos
-- permisos. La página vuelve a no mostrar el aviso y nada más cambia

-- ===================================================================== Requisitos
-- plpgsql no avisa que falta una función hasta que alguien abre un curso. Por eso se revisa antes de redefinir nada.
-- instr_lesson_delete_check nació en 20270118000003, junto con el estado archived y la versión que aquí se redefine
do $requisitos$
declare
  v_missing text[];
begin
  select array_agg(x.name order by x.name) into v_missing from (
    select 'public.' || f as name from unnest(array[
      'instr_gate()', 'instr_deny()', 'can_manage_subject(uuid)', 'instr_get_subject(uuid)',
      'instr_lesson_delete_check(uuid)'
    ]) as f
    where to_regprocedure('public.' || f) is null
    union all
    select 'public.' || t.name || '.' || c
    from (values
      ('subjects', array['id', 'title', 'description', 'status']),
      ('blocks', array['id', 'subject_id', 'title', 'description', 'status', 'position']),
      ('lessons', array['id', 'block_id', 'title', 'status', 'position', 'duration_seconds']),
      ('lesson_assets', array['lesson_id', 'kind']),
      ('lesson_video_jobs', array['lesson_id', 'status', 'created_at']),
      ('quizzes', array['lesson_id'])
    ) as t(name, columns), unnest(t.columns) as c
    where not exists (
      select 1 from information_schema.columns ic
      where ic.table_schema = 'public' and ic.table_name = t.name and ic.column_name = c)
  ) x;
  if v_missing is not null then
    raise exception 'Falta en la base % . Aplica antes las migraciones que lo crean', array_to_string(v_missing, ', ')
      using errcode = '55000';
  end if;
end $requisitos$;

-- ===================================================================== El árbol del curso
create or replace function public.instr_get_subject(p_subject uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v jsonb;
begin
  perform public.instr_gate();
  if p_subject is null or not public.can_manage_subject(p_subject) then
    perform public.instr_deny();
  end if;
  select jsonb_build_object(
    'id', s.id, 'title', s.title, 'description', s.description, 'status', s.status,
    'blocks', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', b.id, 'title', b.title, 'description', b.description, 'status', b.status, 'position', b.position,
        'lessons', coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', l.id, 'title', l.title, 'status', l.status, 'position', l.position,
            'duration_seconds', l.duration_seconds,
            'asset_count', (select count(*) from public.lesson_assets a where a.lesson_id = l.id),
            'quiz_count', (select count(*) from public.quizzes z where z.lesson_id = l.id),
            -- Solo sí o no, y una cuenta. No sale ningún id ni ninguna ruta
            'has_video', exists (
              select 1 from public.lesson_assets a where a.lesson_id = l.id and a.kind = 'video'),
            'video_pending', not exists (
                select 1 from public.lesson_assets a where a.lesson_id = l.id and a.kind = 'video')
              and exists (
                select 1 from public.lesson_video_jobs j
                where j.lesson_id = l.id
                  and (j.status = 'review'
                    or (j.status = 'processing' and j.created_at > now() - interval '7 days'))),
            'file_count', (
              select count(*) from public.lesson_assets a where a.lesson_id = l.id and a.kind in ('pdf', 'image'))
          ) order by l.position, l.id)
          from public.lessons l where l.block_id = b.id and l.status <> 'archived'), '[]'::jsonb)
      ) order by b.position, b.id)
      from public.blocks b where b.subject_id = s.id), '[]'::jsonb)
  ) into v
  from public.subjects s where s.id = p_subject;
  if v is null then
    perform public.instr_deny();
  end if;
  return v;
end;
$$;

-- ===================================================================== Permisos
-- Los mismos de antes. Solo con sesión, y la función revisa por dentro quién llama
revoke all on function public.instr_get_subject(uuid) from public, anon, authenticated, service_role;
grant execute on function public.instr_get_subject(uuid) to authenticated;

-- Comprobación. Debe dar 1, true, true y false. La segunda columna pide los tres campos nuevos
select
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'instr_get_subject') as versiones_de_la_funcion,
  position('has_video' in pg_get_functiondef('public.instr_get_subject(uuid)'::regprocedure)) > 0
    and position('video_pending' in pg_get_functiondef('public.instr_get_subject(uuid)'::regprocedure)) > 0
    and position('file_count' in pg_get_functiondef('public.instr_get_subject(uuid)'::regprocedure)) > 0
    as dice_si_hay_video,
  has_function_privilege('authenticated', 'public.instr_get_subject(uuid)', 'execute') as con_sesion_funciona,
  has_function_privilege('anon', 'public.instr_get_subject(uuid)', 'execute')
    or has_function_privilege('service_role', 'public.instr_get_subject(uuid)', 'execute') as alguien_mas_puede;
