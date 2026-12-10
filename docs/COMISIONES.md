# Comisiones y corte mensual (E2)

Migración `supabase/migrations/20261223000001_commissions.sql`, pruebas `supabase/tests/commissions_test.sql`, pantalla en `/admin/cursos/comisiones`. Contrato para el admin, para E3 (créditos) y para el contador.

## Cómo se calcula

- Se calcula al pagarse una orden. `order_paid_effects` (el enganche de B1) llama a `commission_accrue_for_order`, que lee `order_attribution(comprador)` de E1.
- Invitado directo de un promotor, gana el `direct_pct` de la fila del promotor. Invitado por un alumno de su cadena, gana el `second_pct`. Sin promotor o llegó solo, nada. Ningún porcentaje vive en el código, salen de `promoters` y se congelan en el renglón del libro.
- La base es el monto cobrado en dinero de la orden, con IVA (`orders.charged_mxn`), sin los créditos. Los créditos al alumno que invitó son de E3 y aquí no se tocan.
- Queda disponible a los `availableAfterDays` días del pago (8, en `platform_settings`, clave `commissions`).
- Un promotor dado de baja no gana comisión nueva. Lo que ya ganó se conserva y se paga.
- Una orden deja a lo más un renglón de comisión o una marca en `commission_skips`. Repetir el aviso de pago no duplica nada.

### Compras sin comisión

No se crea el renglón y queda una marca en `commission_skips` con la razón, que el admin ve en la pantalla.

- `self`. El comprador es el mismo promotor. Hoy no se puede dar por la atribución, queda como candado.
- `same_email`. El correo de la cuenta del comprador, normalizado (minúsculas, sin `+etiqueta` y sin puntos en Gmail), coincide con el del promotor o el de quien invitó. Deja además un aviso al admin (`commission_skipped`).
- `inactive`. El promotor ya no está vigente. Sin aviso.

La huella de la tarjeta y el correo de facturación de Stripe no se comparan. B1 no los guarda a propósito (el aviso de Stripe se limpia de datos del pagador) y no se agregaron columnas a `payments` ni a `orders`. Para comparar la tarjeta haría falta que B1 guarde, en una tabla propia, un hash con llave de `card.fingerprint` por orden, y que `commission_accrue_for_order` lo lea junto al correo.

## Cómo se revierte

`on_course_order_reversed` (el único punto de reversa de B2) llama a `commission_reverse_for_order`. Agrega un renglón negativo por cada comisión de la orden, referido al original, con la razón `refund` o `chargeback`. Una orden sin comisión no escribe nada y no falla. Hay una reversa por renglón como máximo.

- Devolución dentro del plazo. La comisión todavía no estaba disponible, así que la reversa la anula sin tocar ningún saldo.
- Contracargo después de pagar un corte. La reversa baja el saldo del promotor. Si queda negativo no se paga y se arrastra solo, porque cada corte suma todo el libro hasta su fecha.
- Si el cálculo o la reversa fallan por un error inesperado, el cobro o el reembolso siguen y queda un aviso `commission_failed`. Las dos funciones se pueden volver a llamar sin duplicar.

Si E3 también redefine `order_paid_effects` o `on_course_order_reversed`, debe conservar la llamada de E2 (o llamar a las dos funciones de comisión).

## El libro

`commission_ledger` solo se agrega (disparadores contra update, delete y truncate, sin permisos de tabla para nadie por la API). Cada renglón lleva un monto con signo y el saldo sale de sumar.

- `accrual`. La ganancia, con nivel, porcentaje, base y `available_at`.
- `reversal`. La anulación, con `reverses_id` y la razón.
- `payout`. El pago de un corte, con la referencia de la transferencia y nunca una cuenta bancaria.

## El corte mensual

1. El día 1 el admin arma el borrador del mes que cerró. `admin_commission_cut_draft(mes)` junta lo disponible al primer instante del mes siguiente (zona de `platform_settings`) y guarda un renglón por promotor con lo ganado, las reversas, lo pagado antes, el saldo y lo que se paga. Se puede volver a armar mientras es borrador.
2. `admin_close_commission_cut` lo cierra. Si el libro cambió después de armar el borrador no deja cerrar, hay que rearmarlo. Desde el cierre nada del corte cambia.
3. El admin baja el archivo para la transferencia (nombre del promotor, monto y concepto) y paga desde el banco.
4. `admin_record_commission_payout` anota cada pago con su referencia, una sola vez por corte y promotor. Con todos los pagos el corte pasa a pagado.

Un saldo negativo no se paga. Un corte nuevo exige que el anterior esté pagado, para que una cantidad nunca se pague en dos cortes. Un contracargo que llega entre el cierre y el pago se descuenta en el corte siguiente, no del pago ya calculado.

Todas las funciones del admin piden sesión, `is_admin()` (con segundo factor si está activo) y dispositivo activo, y dejan renglón en `admin_course_actions`.

## Pendiente del contador y de Ricardo

- Retenciones de ISR e IVA de las comisiones y el CFDI que debe dar cada promotor. Los montos son brutos.
- Si el plazo y la zona del corte son los definitivos. Viven en `platform_settings`.
- Regla de un promotor dentro de otra cadena (pendiente 13 del plan), que ya resuelve E1.
- Pantalla del promotor para ver lo suyo. El plan la prevé por función y no se construyó en este bloque.
