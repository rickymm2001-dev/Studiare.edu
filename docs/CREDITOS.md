# Créditos por invitar (E3)

Migración `supabase/migrations/20270115000001_referral_credits.sql`, pruebas `supabase/tests/referral_credits_test.sql`. El alumno los ve en `/invitar` y los usa en `/carrito`. El admin ve los saldos en `/admin/cursos/comisiones`, en Créditos de los alumnos.

Desde el 2026-12-16 la migración está aplicada en la base real y `create-cart-checkout` está publicada en su versión 2, con el sí de Ricardo. La bandera se prendió y se apagó ese mismo día, también con su sí. Hoy está apagada y la portada no muestra la sección.

## Reglas

| Regla | Valor | Dónde vive |
| --- | --- | --- |
| Cuánto gana quien invita | 10 % de lo que su invitado pagó en dinero | `platform_settings`, clave `credits`, `percent` |
| Cuándo llegan | 7 días después del pago | `availableAfterDays` |
| Cuánto duran | 12 meses desde que llegan | `expiresMonths` |
| Cuánto cubren | Hasta la mitad del precio de cada curso | `maxSharePercent` |
| Valor | 1 crédito es 1 peso, con centavos | Fijo |

- Gana quien invitó directo, en cada compra de sus invitados. Si quien invitó directo es el promotor, gana su comisión en dinero y no créditos.
- No gana nadie si el alumno llegó solo, o si el correo de quien compra es el mismo de quien invitó aunque lleve puntos o un más. Ese caso deja el aviso `credit_skipped`.
- No se juntan con un cupón. Tampoco sirven para los planes.
- El total de una compra nunca baja del mínimo del ajuste `course_cart`, ni con créditos.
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
- Con una disputa abierta en la compra del invitado, sus créditos quedan en espera.
- Un contracargo del alumno que usó créditos no se los regresa.
- Los vencidos no llevan renglón. Dejan de contar en su fecha.

## Si algo falla

- Una falla al dar créditos no detiene el cobro ni el acceso. Deja el aviso `commission_failed` y el botón Repetir la comisión también repite los créditos.
- Apartar créditos va en la misma transacción que abre la compra. Si el saldo cambió no se abre nada y el carrito vuelve a calcular.

## Qué controla la bandera `referralRewards`

- En `platform_settings` apagada (o sin poner), la cotización no habla de créditos, la compra no los usa y `/invitar` no los muestra. Los créditos sí se registran, así nadie pierde lo que ganó antes de abrir.
- En `src/config/featureFlags.ts`, el valor de producción decide si la portada muestra la sección Invita y gana créditos a quien llega por primera vez.

## Cómo se abren

Los pasos 1 y 2 ya están hechos. Los pasos 3 y 4 piden el sí de Ricardo.

1. Aplicar la migración a la base real. La página y la función publicadas hoy siguen sirviendo igual
2. Publicar otra vez la función `create-cart-checkout`
3. Prender `referralRewards` en `platform_settings` y cambiar su valor de producción en `featureFlags.ts`
4. Publicar la página

Para apagarlos basta la bandera del servidor, y para quitar la sección de la portada, el valor de producción. Lo ganado se conserva, y una compra que ya había apartado créditos termina normal.

## Textos legales

Los términos ya dicen casi todas estas reglas. Quedan cuatro frases por aprobar, porque el sistema ya funciona así.

- La devolución de una compra pagada con créditos regresa esos créditos con su fecha de vencimiento original (hoy es la marca `creditosDevolucion`, pendiente del abogado)
- Los créditos no se juntan con un cupón
- Si la compra que generó unos créditos se devuelve después de usarlos, se descuentan de los siguientes
- Los términos dicen que sirven para cursos o suscripciones. Hoy solo sirven para cursos

## Fuera de esta entrega

- Créditos por reseña o por terminar una materia. El plan los deja apagados hasta tener sus valores
- Avisar por correo antes de que venzan
- Créditos en planes
