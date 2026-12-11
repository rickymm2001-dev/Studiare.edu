# Suscripciones Pro, Max y Ultra (B3)

## Nombres visibles (10 de diciembre de 2026)

Las claves internas no cambian (base de datos, código, Stripe, metadata). Solo cambia lo que ve el alumno. En el resto de este documento, cuando aparece una clave en código o con la palabra «clave», es la interna.

| Clave interna | Nombre visible | Qué abre |
| --- | --- | --- |
| plus | Pro | Herramientas de estudio |
| premium | Max | Herramientas, IA y simuladores, sin cursos |
| pro | Ultra | Todos los cursos con asesorías, IA y herramientas |

El mapa vive en un solo lugar del código, el comentario al inicio de src/i18n/lanes/plans.ts. Ojo con el cruce de nombres. La clave pro se muestra Ultra y el nombre Pro lo lleva la clave plus.

Pro (clave plus) abre las herramientas, Max (clave premium) abre herramientas, inteligencia artificial y simuladores sin cursos, y Ultra (clave pro) abre todos los cursos con sus asesorías, la IA y las herramientas (la IA de Ultra, por confirmar). Max solo queda preparado en la base, sin pantalla propia. Todo vive detrás de la bandera coursePlans, que nace apagada.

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

Alcances por plan, en datos (plan_scopes). La clave plus (Pro) abre tools. La clave premium (Max) abre tools y ai, sin cursos. La clave pro (Ultra) abre all_courses y tools, y ai por confirmar con Ricardo (migración 20261230000002_pro_ai.sql). Ver la sección Qué da cada plan.

## Reglas de seguridad que se agregaron tras la revisión

- Un aviso de que terminó una suscripción que la base no conocía la crea ya terminada, como lápida. Un alta o un pago que lleguen después no la reviven. El pago tardío queda anotado y avisa al administrador.
- Una factura de plan sin la marca course_plan que la base aún no conoce se decide leyendo la suscripción en Stripe. Si no se puede leer se contesta 500 y Stripe reintenta, nunca pasa al camino del ENARM.
- La factura pagada trae el Price de su línea (o se lee de la suscripción) y debe ser uno del historial de product_prices del producto de la suscripción. Si no, no da acceso, se anota y avisa.
- Dos suscripciones del mismo alumno. La sesión de pago vence a los 35 a 65 minutos (el mínimo de Stripe es 30 y se deja un margen de 5) y su llave de idempotencia es por alumno, plan, periodo y cliente. Quien paga primero gana. Una segunda suscripción cuenta como estorbo solo si tiene un pago con acceso vigente, no basta con que Stripe la marque activa, así dos cobros abiertos a la vez no se cancelan entre sí. Si de todos modos se paga una segunda mientras hay otra con acceso, la factura se anota, no da acceso y se encola cancelarla con la cola del ENARM (billing_actions, motivo second_subscription). Esa cola solo cancela, no devuelve el dinero. El reembolso lo hace una persona en Stripe al ver el aviso.
- Reembolso total o contracargo perdido de la factura de un plan. La factura se ubica por el PaymentIntent. Se quita el acceso de ese periodo (motivo refund o chargeback), se encola cancelar la suscripción para que no se renueve y se deja un aviso al administrador en admin_alerts. La cancelación es inmediata y quitaría el periodo vigente, así que solo se encola cuando la factura es del periodo vigente. El reembolso de una factura vieja ya vencida solo se anota y avisa, y la suscripción sigue. Un contracargo abierto solo avisa. Los reembolsos parciales no cambian nada. Lo anotado vive en course_subscription_incidents, que solo se agrega.
- Un estado viejo no regresa la suscripción. invoice.paid avanza la hora del último aviso, una suscripción con un pago no vuelve a incompleta y un cobro fallido anterior a una factura pagada se ignora.
- El Price de Stripe se revisa al vender. Debe estar activo, en pesos, por el monto de la base, recurrente de un solo intervalo, sin uso medido ni prueba gratis, y su producto de Stripe debe estar activo y llevar en su metadata studiare_plan con el nombre del plan (plus, pro o premium, las claves internas). Sin esa marca no se vende.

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

| Plan | Mensual | Anual redondeado (12 meses menos una mensualidad y media) |
| --- | --- | --- |
| Pro (clave plus) | 99 pesos | 1,040 pesos |
| Max (clave premium), ya con IA | 179 pesos | 1,880 pesos |
| Ultra (clave pro) | 549 pesos | 5,765 pesos |

- El anual sale de multiplicar la mensualidad por 10.5 y Ricardo decidió que se redondea al peso, que son las cifras de la tabla
- Regla de asesorías. Todo lo que incluye un curso incluye asesorías con el instructor. Un plan que no abre cursos no las incluye
- Choque con lo construido, ya resuelto en la migración 20261230000001_plan_scopes_ladder.sql, pendiente de aplicar con el sí de Ricardo porque toca la base real. Max (premium) dejó de abrir todos los cursos y abre herramientas e IA, Ultra (pro) conserva los cursos y las herramientas
- Nada de esto está cargado en la base real. Los planes siguen escondidos, sin precio y con la bandera coursePlans apagada

## Qué da cada plan

La escalera comercial que fijó Ricardo el 2026-12-10 va así.

| Plan visible (clave) | Alcances en plan_scopes | Qué abre |
| --- | --- | --- |
| Pro (plus), el más barato | tools | Herramientas de estudio, apuntes y repaso |
| Max (premium), el intermedio | tools y ai | Herramientas, la IA y los simuladores, sin cursos y sin asesorías |
| Ultra (pro), el más alto | all_courses, tools y ai (ai por confirmar) | Todos los cursos con asesorías del instructor, herramientas y, si se confirma, la IA |

- Regla de asesorías. Todo lo que incluye un curso incluye asesorías con el instructor. Un plan que no abre cursos no las incluye. Las asesorías y las reseñas cuelgan del acceso a una materia (review_has_access), y ai y tools no cuentan, así que Max queda fuera sin más cambios
- Alcance nuevo ai. Vive en access_grants y en plan_scopes, sin clase, bloque ni materia, igual que tools. Nunca abre una clase, no cuenta como curso en el cliente (grantsCourse) y el servidor lo consulta con has_ai_access(usuario), una función solo de la llave de servicio que las funciones de IA del servidor usarán. Mis cursos recibe el renglón ai en my_access, y el panel lo muestra como Inteligencia artificial. El panel no da accesos ai a mano porque admin_give_course_access no lo acepta
- La regla de que el servidor da tools a los tres planes se conserva
- La migración 20261230000001_plan_scopes_ladder.sql borra la fila de la clave premium (Max) con all_courses, agrega la de premium con ai y deja la de la clave pro (Ultra) con ai en la migración aparte 20261230000002_pro_ai.sql. Trae una guarda que aborta si existiera una suscripción de la clave premium sin terminar con accesos all_courses vivos. Hoy no existe ninguna suscripción, así que no hay nada que migrar
- Qué se revisó. has_access, has_tools, la compra y la tienda, las asesorías y reseñas, el panel del instructor, la importación de alumnos y las funciones de suscripción ramifican con listas explícitas de alcance, así que un acceso ai no abre nada de eso. Solo se redefinieron grant_access (rechaza un destino en ai) y my_access (devuelve el renglón ai)

## Preguntas abiertas

- Si Ultra (clave pro) incluye también la IA de Max (clave premium). La lectura es que sí, porque es el plan más alto, pero sigue POR CONFIRMAR con Ricardo. La fila (pro, ai) vive en su propia migración, 20261230000002_pro_ai.sql, que el CI corre pero que no está en deploy/a2.json ni en la lista de plans.test.ts. Se suma al plan de despliegue solo con el sí de Ricardo. Si dice que no, se borra esa migración. Las pruebas SQL comparan contra plan_scopes y valen en cualquiera de los dos casos
- Quien tiene Max no puede contratar Ultra sin cancelar antes, porque la tienda contesta already_subscribed, y el cambio de plan en el portal de Stripe está apagado. Falta decidir cómo se sube de Max a Ultra
- Si el dinero o el crédito es lo que recibe el alumno que recomienda a otro alumno en su 10 por ciento de comisión (ver Lo que decide Paco)
- Los precios no están cargados. Se cargan en product_prices, con su stripe_price_id, cuando Paco tenga los Price de Stripe. Hasta entonces no hay cifras en la base ni en el código

## Lo que decide Paco

- Los precios de Pro y Ultra, mensual, anual o ambos, y si se muestran. Viven en product_prices y no hay cifras en el código.
- Si Pro es el único que abre herramientas o también Max y Ultra. Hoy el servidor da tools a los tres y el cliente abre herramientas con cualquier acceso vigente a un curso o a las herramientas. La IA sola no abre herramientas.
- Si las suscripciones generan comisión. Decidido que sí, falta construirlo y definir dinero o crédito para el alumno. La regla es 20 por ciento al promotor por su recomendado directo y por todos los alumnos que lleguen a través de él, y 10 por ciento al alumno que recomienda a otro alumno. Hoy no generan comisión ni usan créditos.
- Si Max se vende alguna vez.

## Cómo se prende (solo con el sí de Ricardo, porque toca la base real)

1. Crear en Stripe el producto y los Price recurrentes en pesos, y la configuración del portal con solo cancelar, cambiar tarjeta y ver facturas. Poner su id en el secreto STRIPE_PORTAL_CONFIG_COURSE_PLAN.
2. Insertar el precio con SQL, como administrador, en product_prices (billing month o year, con su stripe_price_id) y poner visible en true el producto del plan.
3. Prender la bandera en platform_settings, clave feature_flags, con coursePlans en true. El servidor no abre ninguna suscripción sin ella.
4. Republicar create-plan-checkout, payment-webhook-stripe y create-portal-session, y agregar al webhook de Stripe los eventos invoice.paid, invoice.payment_failed y customer.subscription.created, updated y deleted, si no estaban.

## Panel de administración (D2)

El precio recurrente sigue bloqueado en el panel. Desbloquearlo pide una función de administración nueva que valide el Price contra Stripe desde el servidor, y eso no se hizo en este bloque. La validación que sí existe corre al vender, porque create-plan-checkout compara el Price con la base cada vez.

## Pendiente

- La IA de pregrado todavía no consulta has_ai_access, así que el alcance ai aún no abre nada.
- Desbloqueo del precio recurrente en el panel con validación contra Stripe.
- Pantalla de Max, si Paco decide venderlo.
- Devolver el dinero de una segunda suscripción pagada por error, que hoy hace una persona.
- Correos de aviso de cobro fallido o de fin de suscripción, que necesitan el sí de Ricardo para enviarse a alumnos.
