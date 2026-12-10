-- Pro incluye la inteligencia artificial de Premium (docs/SUSCRIPCIONES.md, sección Qué da cada plan).
--
-- Esta migración se aplica SOLO cuando Ricardo confirme que Pro incluye la IA. Mientras no lo confirme no se suma al plan
-- de despliegue (deploy/a2.json), aunque el CI sí la corre (supabase/tests/lib/db.sh) para comprobar que el resto sigue
-- valiendo con la fila presente. Si Ricardo dice que no, esta migración se borra y no se aplica nunca
--
-- Agrega la fila (pro, ai) a plan_scopes. Desde el siguiente pago de Pro, la suscripción da también el acceso ai. Las
-- suscripciones de Pro que ya existan no lo reciben retroactivamente, solo en su próxima renovación
--
-- Es idempotente. Se corre después de 20261230000001_plan_scopes_ladder.sql, que crea el alcance ai
insert into public.plan_scopes (plan, scope) values ('pro', 'ai')
  on conflict (plan, scope) do nothing;
