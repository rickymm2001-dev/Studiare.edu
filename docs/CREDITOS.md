# Créditos por invitar (E3)

Migración `supabase/migrations/20270115000001_referral_credits.sql`, pruebas `supabase/tests/referral_credits_test.sql`. El alumno los ve en `/invitar` y los usa en `/carrito`. El admin ve los saldos en `/admin/cursos/comisiones`, en Créditos de los alumnos.

Abiertos el 17 de diciembre de 2026, a pedido de Ricardo. La migración y la función de cobro ya estaban en la base real, y ese día se prendió `referralRewards` en `platform_settings` y en producción en `featureFlags.ts`. Quedan pendientes las cuatro frases de los textos legales.

## Reglas

| Regla | Valor | Dónde vive |
| --- | --- | --- |
| Cuánto gana quien invita | 10 % de lo que su invitado pagó en dinero | `platform_settings`, clave `credits`, `percent` |
| Cuándo llegan | Al terminar el último día en que la compra del invitado se puede devolver, y nunca antes de los días del ajuste. Hoy son 7 días naturales completos | `availableAfterDays` de `credits` y `windowDays` de `course_refunds` |
| Cuánto duran | 12 meses desde que llegan | `expiresMonths` |
| Cuánto cubren | La parte que diga el ajuste, hasta el 100 %, de lo que queda por pagar de cada curso después del cupón. El 21 de diciembre de 2026 Ricardo decidió 100 %. La base guarda 50 % hasta que se corra `supabase/manual/creditos-hasta-el-total.sql` | `maxSharePercent` |
| Valor | 1 crédito es 1 peso, con centavos | Fijo |

- Gana quien invitó directo, en cada compra de sus invitados. Si quien invitó directo es el promotor, gana su comisión en dinero y no créditos.
- No gana nadie si el alumno llegó solo, o si el correo de quien compra es el mismo de quien invitó aunque lleve puntos o un más. Ese caso deja el aviso `credit_skipped`.
- Se juntan con un cupón (`20270204000001_coupon_with_credits.sql`). Primero va el cupón y los créditos cubren lo que queda. No sirven para los planes.
- El total de una compra es 0 o llega al mínimo del ajuste `course_cart`. Si el saldo casi alcanza, los créditos se frenan para que lo que falta llegue al mínimo, y el carrito lo dice. Sin un mínimo guardado el tope que cuenta es a lo más 50 %.
- Si el cupón y los créditos cubren todo, la compra se confirma sin pasarela. La base la marca pagada, gasta los créditos y da el acceso en la misma transacción. Manda el mismo correo de compra.
- Una compra en 0 no da créditos a quien invitó, ni comisión, ni regalía. Una pagada en parte los da solo sobre lo cobrado en dinero.
- Al alumno nunca se le da dinero por sus créditos. Si se devuelve una compra regresan como créditos, y el dinero que haya pagado regresa por donde llegó.
- Se usan solo si el alumno los marca en su carrito. Primero se gastan los que vencen antes.

## El libro

`credit_ledger` solo se agrega. Ningún saldo se guarda, todos salen de sumar.

| Renglón | Cuándo |
| --- | --- |
| `earn` | Se paga la compra de un invitado. Trae desde cuándo sirve y cuándo vence |
| `reserve` | El alumno abre una compra con créditos. Resta |
| `redeem` | Esa compra se paga. Marca lo apartado como usado, en cero |
| `release` | Esa compra vence, falla o se cancela. Regresa lo apartado |
| `return` | Se devuelve una compra pagada con créditos. Regresan con su vencimiento original |
| `reversal` | Se devuelve la compra que los generó, o hay un contracargo. Los anula |

- Si los créditos anulados ya se habían gastado queda una deuda. El alumno ve cero y la deuda se descuenta de lo siguiente que gane.
- Con una disputa o una solicitud de devolución abierta en la compra del invitado, sus créditos quedan en espera (`20270204000002_credits_wait_for_refunds.sql`). Si no procede, vuelven. Si se devuelve, un renglón `reversal` los anula.
- Un contracargo del alumno que usó créditos no se los regresa.
- Los vencidos no llevan renglón. Dejan de contar en su fecha.

## Si algo falla

- Una falla al dar créditos no detiene el cobro ni el acceso. Deja el aviso `commission_failed` y el botón Repetir la comisión también repite los créditos.
- Apartar créditos va en la misma transacción que abre la compra. Si el saldo cambió no se abre nada y el carrito vuelve a calcular.

## Qué controla la bandera `referralRewards`

- En `platform_settings` apagada (o sin poner), la cotización no habla de créditos, la compra no los usa y `/invitar` no los muestra. Los créditos sí se registran, así nadie pierde lo que ganó antes de abrir.
- En `src/config/featureFlags.ts`, el valor de producción decide si la portada muestra la sección Invita y gana créditos a quien llega por primera vez.

## Cómo se abre

Cada paso pide el sí de Ricardo.

1. Aplicar la migración a la base real. La página y la función publicadas hoy siguen sirviendo igual
2. Publicar otra vez la función `create-cart-checkout`
3. Prender `referralRewards` en `platform_settings` y cambiar su valor de producción en `featureFlags.ts`
4. Publicar la página

Para apagarlos basta la bandera del servidor. Lo ganado se conserva, y una compra que ya había apartado créditos termina normal.

## Textos legales

Los términos ya dicen casi todas estas reglas. Quedan cuatro frases por aprobar, porque el sistema ya funciona así.

- La devolución de una compra pagada con créditos regresa esos créditos con su fecha de vencimiento original (hoy es la marca `creditosDevolucion`, pendiente del abogado)
- Los créditos se juntan con un cupón y pueden cubrir toda la compra (el borrador de los términos dice que el carrito enseña cuánto se puede cubrir, falta el abogado)
- Si la compra que generó unos créditos se devuelve después de usarlos, se descuentan de los siguientes
- Los términos dicen que sirven para cursos o suscripciones. Hoy solo sirven para cursos

## Fuera de esta entrega

- Créditos por reseña o por terminar una materia. El plan los deja apagados hasta tener sus valores
- Avisar por correo antes de que venzan
- Créditos en planes
