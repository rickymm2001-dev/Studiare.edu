-- Permisos de más en las tablas (hallazgo M2 de la auditoría de cierre). Las filas ya las protegían las políticas. Esto
-- quita el permiso de tabla, que es la primera barrera, donde nadie lo usa
--
-- QUIÉN USABA CADA PERMISO Y POR QUÉ SIGUE FUNCIONANDO
--   - Escribir en events. La página sube la bitácora con sync_push_events y solo lee la tabla. Los correos y el resto del
--     servidor escriben desde funciones security definer o con service_role
--   - Escribir en decks, notes, cards y ai_artifacts. La página no las toca. Los mazos del alumno viajan en los registros
--     de sincronización y el servidor usa service_role
--   - Leer sin sesión payments, subscriptions, user_roles, role_audit, private_accounts, profiles y privacy_acceptances.
--     No tienen política para anon, así que ya regresaban cero filas. Ahora contestan que no hay permiso. El catálogo, los
--     precios y los ajustes públicos conservan su lectura
--   - truncate, references y trigger en todas las tablas. La API nunca los usa y truncate se salta las políticas por fila
-- authenticated conserva lo demás que ya tenía y service_role no cambia
--
-- Es idempotente. Deshacer
--   grant insert, update, delete on public.events, public.decks, public.notes, public.cards, public.ai_artifacts to authenticated;
--   grant select on public.payments, public.subscriptions, public.user_roles, public.role_audit, public.private_accounts,
--     public.profiles, public.privacy_acceptances to anon;

revoke insert, update, delete, truncate, references, trigger
  on public.events, public.decks, public.notes, public.cards, public.ai_artifacts
  from public, anon, authenticated;

revoke all
  on public.payments, public.subscriptions, public.user_roles, public.role_audit, public.private_accounts,
    public.profiles, public.privacy_acceptances
  from public, anon;

revoke truncate, references, trigger on all tables in schema public from public, anon, authenticated;
