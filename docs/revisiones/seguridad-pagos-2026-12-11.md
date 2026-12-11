# Revisión de seguridad de pagos y accesos (2026-12-11)

Rama `p-seguridad-pagos`. Revisé como atacante y como auditor lo que ya está en `main` de compra de cursos, webhook de Stripe, accesos, reembolsos y disputas, suscripciones de planes e importación de alumnos. Tomé siempre la última definición de cada función en `supabase/migrations` y `supabase/manual`.

Resumen. No encontré nada grave. Ningún hallazgo medio. Siete menores, uno corregido (m0) y seis documentados.

## Grave

Ninguno. No hallé una vía para obtener acceso sin pago, pagar o leer la orden de otro usuario, ni para recibir el id de un video, la ruta de un PDF o la respuesta correcta sin `has_access` vigente.

## Medio

Ninguno.

## Menor

### m0. `admin_grant_access` y `admin_revoke_access` no pasan por la puerta del panel

- Dónde. `supabase/migrations/20261219000001_course_admin.sql`, definiciones de `admin_grant_access` y `admin_revoke_access` (las de F1, que siguen abiertas a `authenticated`).
- Escenario. Un administrador (o su token) llama por la API a `admin_grant_access(usuario, 'ai', null, fin)` y da la inteligencia artificial a mano, cosa que el panel (`admin_give_course_access`) no deja. Estas dos solo piden `is_admin()`, sin la puerta ni la lista de alcances del panel. Un fin en el pasado o de más de cinco años ya lo frena la tabla con 23514. Lo clasifiqué al principio como medio por saltarse el dispositivo activo, pero `is_active_device()` ya contesta true para todo admin, así que la barrera no cambia y queda como menor. Solo un admin con su segundo factor llega aquí.
- Corrección. `20270106000001_admin_access_gate.sql` redefine las dos a partir de su última definición. Las dos llaman a `course_admin_gate()` en lugar de `is_admin()` y `admin_grant_access` rechaza el alcance ai con 22023. Conserva los códigos de error de F1 que fija `course_catalog_access_test.sql` (un primer intento que delegaba en `admin_give_course_access` los cambiaba a 22023 y la prueba C6 lo marcó). Misma firma y mismos permisos. Prueba `supabase/tests/admin_access_gate_test.sql`.
- Estado. Corregido.

### m1. Un pago que llega a una orden ya reembolsada o en disputa no deja incidente

- Dónde. `supabase/migrations/20261214000001_course_checkout.sql`, `settle_course_order`, rama final (`v_result := jsonb_build_object('status', v_status)` cuando `mark_order_paid` contesta `refunded` o `disputed`).
- Escenario. Una orden tiene dos cobros (una sesión que no se pudo vencer y otra ligada). El admin reembolsa el cobro duplicado antes de que llegue el aviso del bueno. `reverse_course_order` deja la orden `refunded` porque la orden aún no tenía cobro. Llega el pago bueno, `settle_course_order` contesta `refunded`, el alumno queda sin acceso, el dinero queda en Stripe y nadie recibe aviso.
- Corrección propuesta. En esa rama, si `p_payment_intent` es distinto de `v_order.payment_intent_id` (o este es nulo), anotar `record_order_incident(p_order, 'paid_after_close', ...)` como en la rama `closed`. Puede dar un aviso de más cuando el reembolso del mismo cobro llegó antes que el pago, que una persona descarta.
- Estado. Documentado. Pide redefinir `settle_course_order` completa y el caso necesita dos cobros de la misma orden.

### m2. `course_subscription_paid` no compara el monto cobrado

- Dónde. `supabase/migrations/20261228000001_course_subscriptions.sql`, `course_subscription_paid`. Acepta `p_amount_cents >= 0` y solo revisa que el Price sea de ese producto.
- Escenario. Un cupón del 100 % aplicado desde el panel de Stripe, o una factura en cero por saldo a favor, da el periodo completo. No lo puede provocar el alumno, porque la sesión no permite códigos de promoción y el Price se comprueba contra Stripe al abrirla.
- Corrección propuesta. Anotar un incidente (`course_subscription_incident`) cuando el monto sea menor al de `product_prices` del Price cobrado, sin quitar el acceso.
- Estado. Documentado. Decisión de Ricardo (ver abajo).

### m3. `lesson_file_grant` entrega la ruta del PDF al navegador si se llama directo

- Dónde. `supabase/migrations/20261216000001_course_store.sql`, `lesson_file_grant`, ejecutable por `authenticated`. Su comentario dice que solo la Edge Function ve la ruta.
- Escenario. Un alumno con acceso vigente llama `rpc/lesson_file_grant` y recibe `storage_path`. Sin acceso no recibe nada, así que la regla de CLAUDE.md se cumple, y el bucket no tiene políticas, así que la ruta sola no baja el archivo. Es solo una diferencia con lo que dice el diseño.
- Corrección propuesta. Dividir en una puerta del alumno que solo diga sí o no y una lectura de la ruta solo para `service_role`, o dejarlo así y corregir el comentario.
- Estado. Documentado.

### m4. `is_admin` y `current_app_role` son `security definer` sin `pg_temp` en `search_path`

- Dónde. `20261002000001_platform.sql` (`is_admin`) y `20261020000001_accounts_access.sql` (`current_app_role`). También `staff_mfa_required`, `assigned_app_role`, `shares_group`, `is_group_member` y `handle_new_user`.
- Escenario. Con `search_path = public` Postgres busca primero en `pg_temp` las tablas. Ninguna de estas funciones nombra una tabla sin esquema que importe, y por PostgREST no se pueden crear tablas temporales, así que no encontré cómo aprovecharlo.
- Corrección propuesta. Redefinirlas con `set search_path = public, pg_temp` cuando se toquen por otro motivo. Son anteriores a pregrado y las usa todo el proyecto, por eso no las redefino aquí.
- Estado. Documentado.

### m5. El aviso de reembolso de cualquier cobro intenta reversar comisiones

- Dónde. `supabase/functions/_shared/courseCheckout.ts`, `refundEvent`, rama sin orden (`reverseCommissionOfIntent`).
- Escenario. Un reembolso total de un plan o de un pase del ENARM llama `commission_reverse_by_intent`, que no encuentra renglones y no hace nada. No hay daño, solo una llamada de más a la base por aviso.
- Estado. Documentado. Sin cambio.

### m6. Un contracargo perdido de la suscripción de un plan no distingue uno parcial

- Dónde. `supabase/functions/_shared/coursePlans.ts`, `handleCoursePlanEvent`, caso `charge.dispute.closed`.
- Escenario. Uno perdido por menos del cobro quita el periodo completo, mientras en cursos (`disputeClosed`) uno parcial no quita el acceso. Es más estricto, no abre acceso.
- Estado. Documentado para que Ricardo decida si se iguala.

## Para la sesión del replanteo

La sesión del carrito y cupones (`origin/p-replanteo`, `20270102000002_course_cart.sql`) redefine `orders_guard`, `course_order_of_intent`, `open_course_order`, `access_grant_purchase_email` y `admin_begin_course_refund`. No encontré hallazgos en esas cinco que pidan cambio. Dos cosas para que no se pierdan al redefinirlas
- `open_course_order` debe seguir sin recibir monto ni usuario del navegador (hoy el usuario sale del token en la Edge Function y el precio de `current_product_prices`). Con cupones, el descuento debe salir de la base al abrir la orden y `settle_course_order` debe comparar contra `charged_mxn` ya descontado, como hoy
- `course_order_of_intent` lo usan el reembolso, la disputa y el reembolso fallido. Si con el carrito un cobro paga varias órdenes, debe devolver todas o los avisos de reembolso dejarán órdenes hijas con acceso vivo

## Lo que revisé y quedó bien

- Precio, producto y usuario. `create-course-checkout` saca al usuario del token y solo acepta `productId` y `method`. El monto sale de `current_product_prices` dentro de `open_course_order`. `create-plan-checkout` igual, y además comprueba el Price en Stripe (activo, mxn, monto, intervalo, sin prueba, producto marcado)
- Redirecciones. `success_url` y `cancel_url` salen de `APP_URL` del entorno, nunca del cuerpo. No hay redirección abierta
- CORS. `corsHeaders` solo devuelve el origen si está en `APP_URL` o `APP_ORIGINS`, que no acepta `pages.dev` ni comodines
- Firma del webhook. HMAC SHA-256 sobre el cuerpo crudo antes de leer JSON, comparación en tiempo constante, tolerancia de 300 segundos, 401 sin tocar la base
- Idempotencia. `settle_course_order`, `reverse_course_order` y las de suscripción registran el id de evento en la misma transacción (`billing_register_event`). Disputas e incidentes tienen índice único por evento
- Fuera de orden y carreras. `mark_order_paid`, `grant_for_order`, `revoke_for_order` y `record_course_dispute` bloquean la orden. Un reembolso que llega antes del pago deja la orden `refunded` y el pago ya no da acceso. Una orden cerrada que recibe dinero deja `paid_after_close`. Un segundo cobro deja `duplicate_payment`. `open_course_order` turna al mismo alumno con un candado
- Monto y moneda. `settle_course_order` compara `amount_total` y `mxn` contra `charged_mxn` de la orden y anota `amount_mismatch`
- Reembolso y contracargo quitan el acceso. Total quita, parcial deja incidente. Contracargo abierto no quita, perdido total quita, ganado regresa la orden a pagada solo si no hay acceso quitado, reversa ni reembolso. Un reembolso de otro cobro deja `extra_payment_reversed` sin quitar el acceso pagado
- Comisiones. Se acreditan una vez por orden (existencia y `on conflict`) y se reversan una vez (`course_order_reversals`). Un aviso repetido no duplica
- Libros. `commission_ledger`, `order_incidents`, `order_disputes`, `course_refund_events`, `lesson_playback_log`, `lesson_file_log` y `course_subscription_invoices` solo se agregan, con disparador contra update, delete y truncate, y sin permisos de escritura para la API
- Permisos. Todas las funciones de servicio de compra, webhook, reembolso, suscripción e importación tienen `revoke` a `public`, `anon` y `authenticated` y `grant` solo a `service_role`. `has_access`, `has_tools` y `has_ai_access` solo las ejecuta `service_role`. Todas las de pregrado llevan `search_path = public, pg_temp`
- RLS. `orders` y `access_grants` solo los lee el admin (y el instructor los accesos de su materia). El alumno lee lo suyo con `my_orders`, `my_access`, `my_order_status`, `my_order_access`, `my_payment_instructions` y `my_course_refunds`, todas con `auth.uid()` y dispositivo activo
- Contenido. `lesson_playback_grant`, `lesson_materials`, `lesson_file_grant`, `lesson_quizzes`, `quiz_for_attempt` y `submit_quiz_attempt` revisan `has_access` (o `quiz_user_can_take`) en la base con el token del alumno. La correcta solo sale después de enviar. La dirección del video va firmada por 5 minutos y la del PDF por 60 segundos
- Reembolsos del admin. `course-refund` llama a la base con el token del admin, que pide `is_admin` y dispositivo activo. La llave de idempotencia la fija la base
- Importación. `import_student_access` y sus lecturas solo las ejecuta `service_role`, no reviven un acceso quitado y solo dan `lesson`, `block` o `subject` con `source migration`
- Registros. Las líneas de registro llevan ids y estados. `storedEvent` quita los datos del pagador antes de guardar el aviso

## Lo que no pude comprobar

- El SQL no corre aquí. La prueba nueva y las existentes las corre CI (`sql`)
- Que la base real tenga los permisos que dicen las migraciones (no toqué la base real ni Stripe)
- La configuración del portal de Stripe (`STRIPE_PORTAL_CONFIG_*` y la de planes). Si deja cambiar de Price, `course_subscription_paid` lo marca `bad_price`, pero no lo probé contra Stripe
- Que Bunny rechace el token vencido y que el bucket `lesson-files` siga sin políticas en el proyecto real
- El comportamiento real de Stripe con reembolsos de OXXO y SPEI (el código ya lo marca POR VERIFICAR)

## Decisiones para Ricardo

- m2. Recomiendo anotar incidente sin quitar acceso cuando una factura de plan cobre menos que su precio. Así un descuento dado a mano en Stripe queda a la vista
- m6. Recomiendo dejarlo como está (más estricto) hasta que haya planes vendidos; un contracargo parcial de una suscripción es raro
- m0 no pide publicar ninguna Edge Function, solo aplicar la migración nueva con el plan a2
