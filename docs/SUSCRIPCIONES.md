# Suscripciones Plus, Pro y Premium (B3)

Plus abre las herramientas, Pro abre todos los cursos y Premium solo queda preparado en la base, sin pantalla propia. Todo vive detrás de la bandera coursePlans, que nace apagada.

## Flujo

- El alumno abre la tienda y ve la sección Planes, solo si la bandera está prendida y hay un plan visible con precio mensual o anual y su Price de Stripe.
- El botón llama a create-plan-checkout con el producto y el periodo. La función saca al alumno del token, pide a la base open_plan_checkout, lee el Price en Stripe y compara que esté activo, en pesos, recurrente del periodo pedido y por el mismo monto de la base. Si algo no cuadra no abre nada.
- La sesión es de Stripe en modo suscripción, solo tarjeta, sin códigos de promoción, sin créditos y sin prueba. Lleva la marca metadata mode course_plan en la sesión y en la suscripción.
- El webhook (payment-webhook-stripe) desvía a coursePlans.ts los avisos de plan antes de su camino del ENARM, que no cambia.
- Mi suscripción vive en Mis cursos. Administrar abre el portal de Stripe con su propia configuración (create-portal-session con kind course_plan).

## Avisos de Stripe y qué hace cada uno

- checkout.session.completed crea la suscripción como incompleta. No da acceso.
- invoice.paid da el acceso. Inserta una concesión por alcance con source subscription, válida hasta el fin del periodo pagado más una gracia (platform_settings course_plans graceHours, 12 por omisión, máximo 72). Cada renovación inserta una concesión nueva con la misma referencia, porque access_grants no se puede extender.
- invoice.payment_failed pasa la suscripción a pago pendiente. No quita nada, el acceso pagado vence por su fecha.
- customer.subscription.created y updated actualizan estado, periodo y la marca de cancelar al final del periodo. No dan acceso.
- customer.subscription.deleted, o un estado canceled o incomplete_expired, termina la suscripción y revoca las concesiones vivas con subscription_ended. Una terminada no revive.

Idempotencia, por tres capas. El id del evento (payment_webhook_events), el id de la factura (llave primaria) y un índice único por referencia, alcance y fecha de fin. Un evento viejo no pisa a uno nuevo (last_event_at y periodo más nuevo).

Alcances por plan, en datos (plan_scopes). Plus abre tools. Pro y Premium abren all_courses y tools.

## Reglas de seguridad que se agregaron tras la revisión

- Un aviso de que terminó una suscripción que la base no conocía la crea ya terminada, como lápida. Un alta o un pago que lleguen después no la reviven. El pago tardío queda anotado y avisa al administrador.
- Una factura de plan sin la marca course_plan que la base aún no conoce se decide leyendo la suscripción en Stripe. Si no se puede leer se contesta 500 y Stripe reintenta, nunca pasa al camino del ENARM.
- La factura pagada trae el Price de su línea (o se lee de la suscripción) y debe ser uno del historial de product_prices del producto de la suscripción. Si no, no da acceso, se anota y avisa.
- Dos suscripciones del mismo alumno. La sesión de pago vence a los 35 a 65 minutos (el mínimo de Stripe es 30 y se deja un margen de 5) y su llave de idempotencia es por alumno, plan, periodo y cliente. Quien paga primero gana. Una segunda suscripción cuenta como estorbo solo si tiene un pago con acceso vigente, no basta con que Stripe la marque activa, así dos cobros abiertos a la vez no se cancelan entre sí. Si de todos modos se paga una segunda mientras hay otra con acceso, la factura se anota, no da acceso y se encola cancelarla con la cola del ENARM (billing_actions, motivo second_subscription). Esa cola solo cancela, no devuelve el dinero. El reembolso lo hace una persona en Stripe al ver el aviso.
- Reembolso total o contracargo perdido de la factura de un plan. La factura se ubica por el PaymentIntent. Se quita el acceso de ese periodo (motivo refund o chargeback), se encola cancelar la suscripción para que no se renueve y se deja un aviso al administrador en admin_alerts. La cancelación es inmediata y quitaría el periodo vigente, así que solo se encola cuando la factura es del periodo vigente. El reembolso de una factura vieja ya vencida solo se anota y avisa, y la suscripción sigue. Un contracargo abierto solo avisa. Los reembolsos parciales no cambian nada. Lo anotado vive en course_subscription_incidents, que solo se agrega.
- Un estado viejo no regresa la suscripción. invoice.paid avanza la hora del último aviso, una suscripción con un pago no vuelve a incompleta y un cobro fallido anterior a una factura pagada se ignora.
- El Price de Stripe se revisa al vender. Debe estar activo, en pesos, por el monto de la base, recurrente de un solo intervalo, sin uso medido ni prueba gratis, y su producto de Stripe debe estar activo y llevar en su metadata studiare_plan con el nombre del plan (plus, pro o premium). Sin esa marca no se vende.

## Configuración que exige el portal y el despliegue

- STRIPE_PORTAL_CONFIG_COURSE_PLAN debe ser una configuración del portal con la cancelación al final del periodo (subscription_cancel.mode en at_period_end), el cambio de plan apagado (subscription_update desactivado), y solo cambiar la tarjeta y ver facturas además de cancelar.
- El ajuste de cobros fallidos de Stripe (reintentos y qué hacer al agotarlos) debe terminar en cancelar la suscripción. No debe dejarla en unpaid ni pausada, porque unpaid y paused se guardan como past_due y el alumno quedaría sin acceso pero con su suscripción vigente para la tienda (already_subscribed), sin más salida que el portal.
- Si llega un reembolso o contracargo de una factura de plan que la base aún no conoce (el invoice.paid sigue en reintentos), el webhook contesta 500 y Stripe reintenta, no pasa al camino del ENARM.
- Las configuraciones del portal del ENARM (STRIPE_PORTAL_CONFIG_FOUNDER y STRIPE_PORTAL_CONFIG_REGULAR) no deben listar los productos de plan, para que desde ahí no se cambie a un plan de pregrado.
- Orden de despliegue. Primero el SQL (la migración) y después el webhook y las funciones. Si el webhook llega antes que la migración, las funciones nuevas no existen y los avisos de plan contestan 500 hasta que se aplique, y Stripe reintenta.

## Qué se confirmó en la documentación de Stripe

Eventos confirmados customer.subscription.created, updated y deleted, invoice.paid e invoice.payment_failed. Estados incomplete, incomplete_expired, trialing, active, past_due, canceled, unpaid y paused. Campos cancel_at_period_end, cancel_at, ended_at y canceled_at, el periodo en items.data con current_period_start y current_period_end, y en la factura parent.subscription_details.subscription y lines.data period.

## Qué NO se pudo confirmar

- Que la factura traiga parent.subscription_details.metadata. Por eso una factura sin la marca se reconoce porque su suscripción ya está en la base (course_subscription_exists).
- Que el aviso de la sesión traiga la suscripción ya creada en todos los casos. Si llega primero invoice.paid, la base crea la suscripción con los datos de la factura solo si trae alumno y plan, y si no, contesta unknown y queda en el registro.
- Que charge.refunded y charge.dispute traigan el PaymentIntent que ubica la factura por GET /v1/invoice_payments, que es lo que ya usa el camino del ENARM. Y el campo del Price en las líneas de la factura (pricing.price_details.price en la forma nueva, price.id en la anterior), por eso si falta se lee de la suscripción.
- La regla del panel de Stripe de cancelar la suscripción tras agotar los reintentos. Es una configuración recomendada. Sin ella, una suscripción impaga queda en pago pendiente y su acceso vence por fecha.

## Precios que dio Ricardo el 2026-12-10

Son la decisión comercial. No van en el código, en las pruebas ni en los textos legales. Se cargan en product_prices cuando existan los Price de Stripe.

| Plan | Mensual | Anual (12 meses menos una mensualidad y media) |
| --- | --- | --- |
| Plus | 99 pesos | 1,039.50 pesos |
| Premium, ya con IA | 179 pesos | 1,879.50 pesos |
| Pro | 549 pesos | 5,764.50 pesos |

- El anual sale de multiplicar la mensualidad por 10.5. Falta que Ricardo diga si se redondea
- Regla de asesorías. Todo lo que incluye un curso incluye asesorías con el instructor. Un plan que no abre cursos no las incluye
- Choque con lo construido. En plan_scopes Premium abre todos los cursos y es el plan más alto. Con estos precios Premium queda debajo de Pro, así que Premium debe abrir herramientas e IA sin cursos y Pro los cursos con asesorías. Falta cambiar plan_scopes en una migración nueva y confirmar con Ricardo si Pro también incluye la IA de Premium
- Nada de esto está cargado en la base real. Los planes siguen escondidos, sin precio y con la bandera coursePlans apagada

## Lo que decide Paco

- Los precios de Plus y Pro, mensual, anual o ambos, y si se muestran. Viven en product_prices y no hay cifras en el código.
- Si Plus es el único que abre herramientas o también Pro y Premium. Hoy el servidor da tools a los tres y el cliente abre herramientas con cualquier acceso vigente.
- Si las suscripciones generan comisión. Hoy no generan y no usan créditos. Queda como pregunta.
- Si Premium se vende alguna vez.

## Cómo se prende (solo con el sí de Ricardo, porque toca la base real)

1. Crear en Stripe el producto y los Price recurrentes en pesos, y la configuración del portal con solo cancelar, cambiar tarjeta y ver facturas. Poner su id en el secreto STRIPE_PORTAL_CONFIG_COURSE_PLAN.
2. Insertar el precio con SQL, como administrador, en product_prices (billing month o year, con su stripe_price_id) y poner visible en true el producto del plan.
3. Prender la bandera en platform_settings, clave feature_flags, con coursePlans en true. El servidor no abre ninguna suscripción sin ella.
4. Republicar create-plan-checkout, payment-webhook-stripe y create-portal-session, y agregar al webhook de Stripe los eventos invoice.paid, invoice.payment_failed y customer.subscription.created, updated y deleted, si no estaban.

## Panel de administración (D2)

El precio recurrente sigue bloqueado en el panel. Desbloquearlo pide una función de administración nueva que valide el Price contra Stripe desde el servidor, y eso no se hizo en este bloque. La validación que sí existe corre al vender, porque create-plan-checkout compara el Price con la base cada vez.

## Pendiente

- Desbloqueo del precio recurrente en el panel con validación contra Stripe.
- Pantalla de Premium, si Paco decide venderlo.
- Devolver el dinero de una segunda suscripción pagada por error, que hoy hace una persona.
- Correos de aviso de cobro fallido o de fin de suscripción, que necesitan el sí de Ricardo para enviarse a alumnos.
