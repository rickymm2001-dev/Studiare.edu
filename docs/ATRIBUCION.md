# Atribución del enlace (E1)

Contrato para E2 (comisiones), E3 (créditos), D2 (panel del admin) y M2 (migración). Migración `supabase/migrations/20261218000001_attribution.sql`, pruebas `supabase/tests/attribution_test.sql`.

## Tablas

- `referral_links`. Un enlace por usuario, con un token de 32 caracteres hexadecimales aleatorios. Lo crea `my_referral_link()`, y solo cuando la cuenta ya tiene fila de atribución (ver abajo). Lee solo el admin.
- `promoters`. Quién es promotor, con `direct_pct` (20 por defecto), `second_pct` (10 por defecto), `since`, `revoked_at`. Solo se escribe con `admin_set_promoter` y `admin_revoke_promoter`. Topes con restricción en la tabla y en `admin_set_promoter`: `direct_pct` hasta 30, `second_pct` hasta 20 y nunca más que el directo. Vigente es `revoked_at is null and since <= now()`. Nunca se borra. `promoter_log` guarda cada alta, cambio y baja con quién y cuándo, y solo se agrega.
- `user_attribution`. Una fila por alumno, escrita una vez y para siempre (un disparador niega update, delete y truncate, salvo borrar la cuenta). `source` es `link` o `alone`. Con enlace trae `inviter_id` y `root_promoter_id` (puede ser null). Lee solo el admin. Ninguna función de alumno devuelve el promotor.

## Reglas de la atribución

- Gana el primer enlace. Toda llamada a `claim_attribution(token)` deja una fila (con enlace o `alone`), así la puerta se cierra.
- Solo atribuye dentro de las 24 horas siguientes a `auth.users.created_at`, y mientras la cuenta no tenga órdenes, pagos ni un plan de pago en `subscriptions`. Fuera de eso deja `alone` con `reason` `late` o `has_orders`. Una cuenta con acceso de origen `migration` en `access_grants` queda `alone` con `migrated`, aunque entre dentro de la ventana. Si alguna huella de `user_devices` de quien llega coincide con una de quien invita, queda `alone` con `same_device` (cuenta alterna). Si el correo normalizado coincide con la lápida de una cuenta borrada que ya tenía atribución, queda `alone` con `returning`. Token inválido (`invalid_link`), propio (`own_link`) o sin token (`no_link`) también dejan `alone`. Quien invita debe haberse creado antes que quien llega.
- Herencia. Si quien invita es promotor vigente, él es la raíz. Si no, el nuevo hereda la raíz de la fila de quien lo invitó, solo si ese promotor sigue vigente. Si nadie lo es, sin promotor. Si alguien de la cadena se vuelve promotor, sus invitados nuevos quedan con él como raíz. La raíz se congela al crear la fila.

## Para E2 (comisiones)

`order_attribution(p_user uuid)`, solo `service_role`. Siempre devuelve una fila con `source`, `inviter_id`, `root_promoter_id`, `root_active`, `level` (`direct` si el invitador es el promotor raíz, `second` si el promotor raíz trajo directamente a quien invita, `none` más abajo o sin promotor. Hasta la migración 20270111000003 `second` valía a cualquier profundidad), `direct_pct` y `second_pct` (de la fila del promotor raíz). La comisión es `direct_pct` si `level = 'direct'` y `second_pct` si `level = 'second'`. Decidir si un promotor dado de baja sigue cobrando lo ya atribuido es de E2. `root_active` da el dato.

Antes de pagar una comisión, E2 debe negarla cuando la huella de la tarjeta o el correo de facturación de la compra coincidan con los de quien invita. `same_device` solo ve dispositivos, y una cuenta alterna puede pagar desde otro equipo.

## Para E3 (créditos)

Quien recibe créditos es `inviter_id` (sea o no promotor, según la tabla 4.5 del plan). Sale de `order_attribution(...).inviter_id`. Ya está construido y apagado, ver docs/CREDITOS.md. Si quien invita directo es el promotor gana comisión y no créditos.

## Para D2 (panel)

Funciones del admin (revisan `is_admin()` por dentro): `admin_list_attribution(limit, offset, root)`, `admin_list_promoters()`, `admin_set_promoter(user, direct_pct, second_pct, note)` (tasas null usan las de la fila o las por defecto) y `admin_revoke_promoter(user, note)`. La tarjeta mínima está en `src/features/admin/AttributionAdminCard.tsx`, montada en Admin, Pagos. D2 puede moverla a su pantalla de promotores.

## Para M2 (migrados)

Los alumnos migrados se crean sin enlace. Después de crear cada cuenta, M2 llama `mark_arrived_alone(user, 'migration')` (solo `service_role`), que deja su fila `alone` y evita que un enlace posterior los atribuya. Si M2 no la llamara, la ventana de 24 horas lo resuelve igual la primera vez que entren (`late`).

## Cuentas borradas y regreso con el mismo correo

Al borrar una cuenta que tenía fila de atribución, un disparador sobre `auth.users` guarda en `attribution_tombstones` un HMAC-SHA256 del correo normalizado (minúsculas, sin espacios en los extremos). La llave está en `attribution_secret` (una fila, sin permisos para nadie por la API), se genera con bytes al azar al aplicar la migración y no se regenera al repetirla. Nunca está en el repositorio ni en el cliente. La tabla solo se agrega, y la guardia del borrado nunca impide borrar la cuenta. Quien vuelve con el mismo correo queda `alone` con `returning` y no puede reclamar otro enlace.

Esto es un tratamiento de datos que el aviso de privacidad debe mencionar: tras borrar la cuenta se conserva una huella con llave del correo, solo para evitar abusos con las comisiones. La pregunta para el abogado está en `docs/legal/PREGUNTAS-ABOGADO-Y-CONTADOR.md`.

## Enlace propio y raíz perdida

`my_referral_link()` no entrega el token mientras la cuenta no tenga fila en `user_attribution`. Dentro de la ventana de 24 horas contesta `{"claim_first": true}`, y el cliente reclama (con su token guardado o sin él) y vuelve a pedir una sola vez. Fuera de la ventana deja una fila `late` y entrega el token. Así nadie tiene enlace sin raíz definida.

## Cliente

- Enlace que se comparte: `/i/<token>`. Abierto sin sesión guarda `{token, savedAt}` en el navegador (`studiare.invite-pending.v1`) y sigue a la bienvenida. El primer enlace abierto gana: uno posterior no lo sobrescribe. A los 30 días se descarta. Se borra al reclamar. Con sesión no hace nada. Solo en la construcción de pregrado.
- Al terminar el alta (`src/app/cloud.tsx`), se llama una sola vez por cuenta a `claim_attribution` con el token guardado o sin él.
- Pantalla `/invitar` (bandera `inviteArea`). Muestra el enlace y cuántas personas se registraron, sin cifras de dinero ni de créditos.
- Los referidos de Party del ENARM (`referral_codes`, `redeem_referral_code`) no se tocan.
