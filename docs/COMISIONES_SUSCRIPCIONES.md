# Comisiones y créditos sobre suscripciones

Diseño para Ricardo. Rama `p-comisiones-suscripciones`, solo diseño y pruebas. No se une a ninguna otra rama ni se aplica a la base real sin su sí.

- Migración `supabase/migrations/20270108000001_subscription_commissions.sql`
- Pruebas `supabase/tests/subscription_commissions_test.sql`
- Contratos que respeta `docs/COMISIONES.md` (E2), `docs/ATRIBUCION.md` (E1) y `docs/SUSCRIPCIONES.md` (B3)

## Qué se decide

Reglas de Ricardo del 2026-12-10, tal cual

- Las suscripciones (mensual, semestral o anual) sí dan comisión
- El promotor gana 20 por ciento por su invitado directo y por todos los que lleguen a través de él, a cualquier profundidad
- El alumno que invita a otro gana 10 por ciento de lo que pague su invitado, en créditos y no en dinero

Cómo quedan en el sistema

- El 20 sale de la fila del promotor (`direct_pct` de `promoters`), no del código. En suscripciones se usa ese mismo porcentaje en toda la red y no se usa el `second_pct`
- El 10 sale de `platform_settings`, clave `subscription_commissions`, campo `creditPct`. Si alguien lo captura mal, vale 0, así un error no regala créditos
- Todo vive detrás de dos banderas que nacen apagadas por ausencia en `feature_flags`. `subscriptionCommissions` prende el dinero del promotor y `subscriptionCredits` los créditos del alumno. Se pueden prender por separado
- Aplicada la migración y con las banderas apagadas, nada cambia

## Cómo se calcula

- Base. Lo que Stripe dice que se pagó de la factura (`invoice.amount_paid`), con IVA, después de cupones y descuentos, antes de la comisión de Stripe. Es lo mismo que hacen los cursos con `charged_mxn`
- Una factura de prueba gratis o de cero pesos no da nada. Eso cumple la regla de que un referido se concreta con su primer pago verificado
- Cada factura pagada cuenta, la primera y cada renovación (`invoice.paid`), sin límite de tiempo mientras la suscripción viva. Es lo que dice D-152 para promotores, «sin límite de niveles ni de tiempo»
- Solo cuenta una factura que dio acceso. Si B3 la rechazó (Price ajeno, segunda suscripción, periodo ya vencido) no da comisión, porque ese dinero se devuelve a mano
- Solo pesos mexicanos
- Tope del plan 4.5. Dinero más créditos de una misma compra no pasa de 30 por ciento (`maxTotalPct`). Con 20 y 10 queda justo en 30
- La comisión queda disponible a los 8 días del pago (el mismo `availableAfterDays` de E2) y entra sola al corte mensual, al pago y a Mis comisiones del promotor, porque vive en el mismo libro que las de cursos
- El crédito queda disponible a los 7 días (`creditAvailableAfterDays`) y vence a los 12 meses de quedar disponible (`creditExpiresMonths`)

### Tres ejemplos con cifras inventadas

Todas las cifras son de ejemplo. Los precios reales viven en `product_prices`.

**Ejemplo 1. Invitado directo de un promotor**
- Paola es promotora. Andrés llegó con su enlace y paga una factura de ejemplo de 500 pesos
- Paola gana 20 por ciento, 100 pesos, disponibles 8 días después del pago
- Nadie gana créditos, porque quien invitó es la promotora y ella cobra en dinero
- Cada mes que Andrés renueve, Paola gana otros 100 pesos

**Ejemplo 2. Cadena mixta de tres niveles**
- Paola invitó a Sofía (alumna), Sofía invitó a Saúl (alumno) y Saúl invitó a Bruno. Bruno paga una factura de ejemplo de 500 pesos
- Paola gana 20 por ciento, 100 pesos, aunque Bruno está tres niveles abajo
- Saúl, que invitó directo a Bruno, gana 10 por ciento, 50 pesos en créditos
- Sofía no gana nada por Bruno. Ella gana créditos solo por las compras de quien invitó directo, que es Saúl
- Total de la compra, 30 por ciento entre dinero y créditos

**Ejemplo 3. Alumno sin promotor, con reembolso parcial**
- Tomás llegó solo y no tiene promotor. Invitó a Carla, que paga una factura de ejemplo de 1,000 pesos
- Tomás gana 10 por ciento, 100 pesos en créditos. Ningún promotor gana dinero
- Después se le devuelven a Carla 400 pesos de ejemplo. Se anulan los 100 de crédito y se escriben 60, el 10 por ciento de los 600 que sí se quedaron. El saldo de Tomás queda en 60

## Quién cobra en una cadena

No se recorre la cadena al cobrar. E1 ya resolvió la red al crear cada cuenta.

- `user_attribution` guarda una vez y para siempre quién invitó (`inviter_id`) y el promotor raíz heredado (`root_promoter_id`). Si quien invita es promotor vigente, la raíz es él. Si no, se hereda la raíz de quien invitó. Así toda la red de Paola tiene a Paola como raíz, sin importar la profundidad
- Profundidad sin tope. La herencia pasa de un nivel al siguiente sin límite, así que «toda su red» ya está cubierta
- Ciclos imposibles. Quien invita se creó antes que quien llega, y la fila no cambia nunca. No puede haber un círculo
- El alumno no ve a su promotor. Nada de esto se le muestra

| Quién compró | Dinero al promotor raíz | Créditos a quien invitó |
|---|---|---|
| Invitado directo de un promotor | 20 % | Ninguno |
| Invitado por un alumno de la red de un promotor | 20 % | 10 % al alumno que invitó |
| Invitado por un alumno sin promotor | Ninguno | 10 % al alumno que invitó |
| Llegó solo | Ninguno | Ninguno |
| Su promotor raíz ya está dado de baja | Ninguno, con marca `inactive` | Solo si quien invitó no es ese promotor |

Casos especiales

- Promotor dado de baja. No gana comisión nueva. Lo que ya ganó se conserva y se paga, igual que en cursos
- El comprador es su propio origen. Nadie gana por sí mismo. La atribución no deja que alguien sea su propia raíz ni su propio invitador, y aun así la función lo revisa como candado (`self`)
- El comprador es promotor y llegó por otro promotor. Él no gana nada de su propia compra y el promotor de arriba sí cobra su 20. Ver pendientes
- Correo repetido. Si el correo de quien compra, normalizado (minúsculas, sin `+etiqueta`, sin puntos en Gmail), es el mismo de su promotor o de quien lo invitó, no hay dinero ni créditos, queda la marca `same_email` y un aviso al admin
- Alguien de la red se vuelve promotor después. Sus invitados nuevos quedan con él como raíz (E1). Los que ya tenía siguen con la raíz de antes, y él sigue ganando créditos por ellos, no dinero

## Reversos

Los libros solo se agregan. Toda reversa es un renglón negativo que apunta al original.

- Reembolso total. Cuando B3 anota el reembolso de la factura, un disparador anula la comisión y el crédito de esa factura. No pide cambiar la Edge Function
- Contracargo perdido. Igual que el reembolso total, con la razón `chargeback`
- Contracargo abierto. No cambia nada. Si se pierde, entra la reversa
- Reembolso parcial. Se anula la ganancia viva y se escribe otra por lo que se quedó, con la misma fecha de disponible. Si hay un segundo parcial, se repite con lo devuelto acumulado. Esto sí pide un cambio pequeño en el webhook (abajo)
- Factura anulada. Una factura pagada no se puede anular en Stripe, y una factura abierta que se anula nunca manda `invoice.paid`, así que nunca generó comisión. No hace falta nada
- Cancelación con prorrateo. Hoy no existe. El portal cancela al final del periodo y el cambio de plan está apagado (B3). Si algún día se prende el prorrateo, Stripe devuelve dinero como reembolso parcial o como saldo a favor del cliente. El primero ya queda cubierto. El segundo baja el `amount_paid` de la siguiente factura y la comisión sale menor sola
- Devolución antes de que la comisión esté disponible. La reversa la anula sin tocar ningún saldo pagado
- Reversa después de un corte pagado. Baja el saldo del promotor y se descuenta en el corte siguiente. Si queda negativo se arrastra, como en cursos

Idempotencia

- Por factura. Cada factura deja a lo más una ganancia original o una marca por libro y por beneficiario (índices únicos). Repetir la alta contesta `exists`
- Por evento. B3 ya registra cada evento de Stripe en `payment_webhook_events` y una factura repetida no se vuelve a anotar, así que el disparador no corre dos veces
- Por lo devuelto. La reversa recibe el total devuelto acumulado (`charge.amount_refunded`). El mismo aviso dos veces, o uno más viejo con menos devuelto, no hace nada
- Si la alta falla por un error inesperado, el cobro y el acceso siguen y queda el aviso `subscription_commission_failed` con la factura. El servidor la repite con `subscription_commission_accrue(factura)`, que no duplica
- Si la reversa falla, el error sube, se deshace la reversa de B3 completa y Stripe reintenta. Nunca queda viva la comisión de un dinero devuelto

## Créditos

- Libro. `credit_ledger`, nuevo, que solo se agrega, sin permisos para nadie por la API. 1 crédito es 1 peso. Aquí solo hay ganancia (`earn`) y reversa. E3 le suma reserva, canje, liberación y vencimiento
- Disponibles a los 7 días del pago, pasado el plazo de devolución
- Vencen a los 12 meses de quedar disponibles
- En qué se usan. Esta migración no los deja usar ni los muestra en ninguna pantalla. Recomiendo que, cuando E3 exista, sirvan solo en compras de cursos de pago único, hasta la mitad del precio, como dice el plan (4.3). Ver pendientes
- No se canjean por dinero

## Qué NO hace

- No muestra créditos al alumno ni cifras nuevas en Invitar
- No deja usar créditos en ninguna compra
- No toca las comisiones de cursos. `commission_accrue_for_order`, `order_paid_effects` y `on_course_order_reversed` no cambian, y los cursos siguen pagando su `second_pct` en el segundo nivel
- No guarda la huella de la tarjeta. Igual que en cursos, hoy solo se compara el correo
- No aparta del corte una comisión de suscripción con contracargo abierto (en cursos sí). Ver pendientes
- No cambia la Edge Function. El reembolso parcial queda descrito abajo, sin hacer
- No escribe en `feature_flags`

## Qué cambia en la base

- `commission_ledger` gana dos columnas, `invoice_id` (la factura de Stripe) e `invoice_refunded_cents` (cuánto ya estaba devuelto al escribir el renglón). Su regla de forma se amplía para que una ganancia o reversa venga de una orden de curso o de una factura, exactamente de una. Ningún renglón existente cambia
- `credit_ledger`, nuevo
- `subscription_commission_skips`, las facturas que no dieron comisión o crédito y por qué (`self`, `same_email`, `inactive`). Solo se agrega
- `platform_settings`, clave `subscription_commissions`, con `creditPct` 10, `creditAvailableAfterDays` 7, `creditExpiresMonths` 12 y `maxTotalPct` 30
- `subscription_commission_accrue(factura)` y `subscription_commission_reverse(factura, razón, centavos devueltos)`, solo de la llave de servicio
- Dos disparadores. Uno al anotarse una factura pagada en `course_subscription_invoices` y otro al anotarse un reembolso total o un contracargo perdido en `course_subscription_incidents`
- El panel del admin (`admin_list_commission_ledger`) ya muestra estos renglones, con la orden vacía. Falta que la pantalla muestre la factura

## Qué cambia en el webhook

Nada para el pago ni para el reembolso total, que pasan por los disparadores. Solo falta el reembolso parcial, en `supabase/functions/_shared/coursePlans.ts`

- Hoy `charge.refunded` con `refunded` en falso (reembolso parcial, ver docs.stripe.com/api/charges/object) devuelve null y el aviso sigue al camino del ENARM
- El cambio. En ese caso, ubicar la factura por el PaymentIntent como ya hace `reverseEvent` y llamar `subscription_commission_reverse` con la factura, `refund` y `charge.amount_refunded`. Si la factura no es de un plan, seguir como hoy
- Con su prueba en `coursePlans.test.ts`, que el parcial llama a la base con el acumulado y que un aviso repetido no rompe nada
- Orden de despliegue. Primero la migración y después el webhook

## Convivencia con lo que ya existe

- Referidos de Party del ENARM (un mes gratis automático, `referral_codes`). Son de la parte del ENARM, que está apagada. No se tocan ni se mezclan. En pregrado el premio de quien invita es el 10 por ciento en créditos
- Referido concretado. CLAUDE.md dice que se concreta con el primer pago verificado y no con el registro. Aquí ninguna factura en cero da nada, así que la regla se cumple
- Mis comisiones del promotor. Las comisiones de suscripción salen solas en su lista y en su saldo
- Corte mensual. Entran solas, con su fecha de disponible

## Antifraude

- Lo que ya existe en E1. Primer enlace para siempre, ventana de 24 horas, mismo dispositivo que quien invita, cuenta borrada que vuelve con el mismo correo y cuentas migradas, todo queda como «llegó solo»
- Lo que agrega esto. Correo repetido entre comprador y promotor o quien invita, con aviso al admin. Nada en facturas en cero ni en facturas sin acceso
- Retención. 8 días para el dinero y 7 para el crédito antes de estar disponibles, y el crédito no se cambia por dinero
- Lo que falta. Comparar la huella de la tarjeta (ya pendiente en cursos) y un aviso cuando una misma persona acumula muchos invitados que pagan en poco tiempo. Ver pendientes

## Pendientes para Ricardo

Cada uno con la opción que recomiendo.

1. **Choque con abrir sin créditos.** No encontré una decisión escrita que diga «abrir el 11 de enero sin créditos», pero todo apunta a eso. E3 (créditos) no está construido y no existe `credit_ledger` en la base real. El plan pone los créditos después de lo que cobra y entrega (sección 1) y recomienda no aplicar créditos a suscripciones el 11 (4.3). La compra de planes se abre «sin créditos» (`docs/SUSCRIPCIONES.md`). La pantalla Invitar no muestra cifras de créditos (`docs/ATRIBUCION.md`). En la rama `p-replanteo` sigue abierta la pregunta de «un cupón por compra y sin créditos». **Recomiendo** abrir solo con `subscriptionCommissions` y dejar `subscriptionCredits` apagado hasta que E3 tenga canje, saldo visible y su texto legal. Al prenderlo, los créditos de facturas pasadas se pueden rellenar llamando la alta por factura, que no duplica. Ojo, una factura con un reembolso parcial anterior se rellenaría completa, así que esas se revisan a mano. La alternativa es prender los dos desde el día uno y que los créditos se acumulen escondidos, pero eso crea un saldo que el alumno no ve y que luego habrá que explicar
2. **En qué se usan los créditos.** **Recomiendo** solo en compras de cursos de pago único, hasta la mitad del precio, como dice el plan. En suscripciones después, con calma (4.3)
3. **Cursos y suscripciones pagan distinto en la red.** En cursos el promotor gana 10 por ciento (`second_pct`) por los invitados de sus invitados. En suscripciones, con la regla nueva, gana su 20 en toda la red. **Recomiendo** dejar los cursos como están hasta que lo confirmes. Si quieres 20 también en cursos, es otra migración y no toca esta
4. **Por cuánto tiempo.** **Recomiendo** cada factura pagada, sin límite de tiempo, como D-152. La alternativa es pagar solo los primeros 12 meses de cada invitado, que baja el riesgo de parecer esquema multinivel
5. **Esquema multinivel.** Comisiones a cualquier profundidad pueden parecer un esquema piramidal. Ya está en las preguntas al abogado. **Recomiendo** no prender `subscriptionCommissions` en la base real hasta su respuesta
6. **Un promotor que compra y llegó por otro promotor.** **Recomiendo** que el de arriba sí cobre, porque ese promotor sí llegó por su enlace. La alternativa es que nadie cobre la compra de un promotor
7. **Contracargo abierto.** En cursos la comisión se aparta del corte mientras la disputa sigue abierta. En suscripciones no. **Recomiendo** dejarlo así para empezar, porque si la disputa se pierde la reversa se descuenta en el corte siguiente. Apartarla pide tocar `commission_balance_rows` de E2
8. **Plazo de devolución de los planes.** No hay política de devolución para suscripciones. **Recomiendo** usar los mismos 8 días de los cursos para el dinero y 7 para los créditos, que es lo que hace la migración
9. **Antifraude extra.** **Recomiendo** guardar la huella de la tarjeta con llave, una sola vez para cursos y planes, y un aviso al admin cuando alguien junte más de cierto número de invitados que pagan en un mes. Sin tope automático por ahora
10. **Reembolso parcial en el webhook.** **Recomiendo** hacer el cambio descrito arriba antes de prender `subscriptionCommissions`. Sin él, un reembolso parcial no baja la comisión
11. **Retenciones de ISR e IVA y CFDI del promotor.** Siguen con el contador. Los montos son brutos
12. **Pantalla del admin.** **Recomiendo** mostrar la factura junto a la orden en Comisiones y sumar la lista de marcas de suscripción antes de prender la bandera
