-- Pro incluye la inteligencia artificial de Premium (docs/SUSCRIPCIONES.md, sección Qué da cada plan).
--
-- Ricardo confirmó el 2026-12-10 que el plan más alto incluye la IA, y ese día se aplicó a la base real. Va en el plan
-- de despliegue (deploy/a2.json) justo después de la escalera
--
-- Agrega la fila (pro, ai) a plan_scopes. Desde el siguiente pago de Pro, la suscripción da también el acceso ai. Las
-- suscripciones de Pro que ya existan no lo reciben retroactivamente, solo en su próxima renovación
--
-- Es idempotente. Se corre después de 20261230000001_plan_scopes_ladder.sql, que crea el alcance ai
insert into public.plan_scopes (plan, scope) values ('pro', 'ai')
  on conflict (plan, scope) do nothing;
