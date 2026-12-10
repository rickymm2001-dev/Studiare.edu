-- Las funciones de disparador no se ejecutan por la API. La primera aplicación real del plan a2 (2026-12-09)
-- encontró dos que anon y authenticated podían ejecutar, lesson_assets_bunny_guard y
-- lesson_playback_log_append_only, de 20261212000001_lesson_video_progress.sql, que no traía su revoke.
-- Llamarlas directo falla, porque una función de disparador solo corre desde su disparador, pero el permiso
-- sobra y el proyecto real lo da por defecto a toda función nueva de public.
-- Aquí se quita a esas dos y a cualquier otra función de disparador de public que lo tenga. Un disparador
-- corre aunque quien escribe no tenga permiso de ejecutar su función, así que nada cambia para las tablas.
-- Es idempotente y no lleva delete ni drop.
do $$
declare
  fn record;
begin
  for fn in
    select p.oid::regprocedure as signature
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.prorettype = 'trigger'::regtype
  loop
    execute format('revoke all on function %s from public, anon, authenticated', fn.signature);
  end loop;
end $$;
