# Dictamen sobre el calendario y la regalía

Escrito el 22 de diciembre de 2026. Lo preparó una inteligencia artificial leyendo la ley y el código. No probé nada en la base real. Un abogado con cédula debe firmar el aviso y un contador el primer cálculo de pago.

## Resumen

| Qué | ¿Se puede prender? | Cuándo |
|---|---|---|
| Regalía con impuestos | **Sí** | Ya, con los valores que trae la migración |
| Calendario con nombre | **Sí, con condiciones** | Cuando estén las condiciones 1 a 5 de abajo |

- La migración de la regalía se puede aplicar ya
- La del calendario también, con un cuidado. Su interruptor, `studentDates`, solo esconde la pantalla. La base no lo revisa, y alguien con conocimientos técnicos podría guardar una fecha sin la pantalla. Lo más limpio es aplicarla junto con las condiciones de abajo

## Qué quedó hecho después de este dictamen

El dictamen de abajo describe el código como estaba. El mismo 22 de diciembre de 2026, en la rama `pub/calendario-regalia`, se hizo esto

- **Condición 2 del calendario.** Están los textos que faltaban
- **Condición 3.** El formulario y la base piden el aviso vigente antes de guardar una fecha visible, y el instructor ve el alias de quien no lo ha aceptado
- **Condición 4.** El enlace al aviso está junto a la casilla
- **El interruptor.** La base también revisa `studentDates`
- **La constancia.** «Borrar mis datos» deja la frase, la fecha de aceptación y la de retiro. El aviso ya lo dice
- **Condición 2 de la regalía.** El panel del instructor muestra el porcentaje de cada mes y el vigente

Siguen pendientes publicar el aviso con el nombre y el domicilio del responsable, los contratos firmados y la revisión del contador.

## Calendario

### La duda principal

**¿Puede una fecha llegar al instructor sin que el alumno haya aceptado el aviso nuevo? Sí.**

- La base guarda la fecha visible si el alumno marcó la casilla. No revisa qué versión del aviso aceptó. `supabase/migrations/20270205000001_student_dates.sql`, líneas 258 a 265
- La lectura del instructor tampoco lo revisa. Mismo archivo, líneas 129 a 144
- El formulario pide la casilla, pero no revisa la versión del aviso. `src/features/calendar/ImportantDates.tsx`, líneas 414 a 416 y 544
- La franja del aviso nuevo no bloquea nada. El alumno puede ignorarla y seguir. `src/app/layout/NoticeUpdateNotice.tsx`, líneas 31 y 53
- La comparación de versiones solo alimenta esa franja. `src/data/usecases/profile.ts`, líneas 147 a 154

**¿Puede verse el nombre completo sin permiso? No.**

- El nombre solo sale si hay una aceptación guardada y no retirada. Sin ella sale el alias. `20270205000001_student_dates.sql`, líneas 133 a 138
- La casilla dice «Acepto que el instructor de la materia vea esta fecha con mi nombre completo»

### Qué dice la ley

- Marcar una casilla es consentimiento expreso por medio electrónico. [LFPDPPP, artículo 7][LFPDPPP]
- Usar el nombre para algo que el aviso anterior negaba pide permiso nuevo. [Artículo 11][LFPDPPP]. El aviso publicado todavía dice que los instructores ven tu alias
- El aviso debe estar disponible antes de pedir el dato, con su finalidad. [Artículos 15 y 16][LFPDPPP]
- **Mi conclusión**. La casilla da el permiso, pero solo vale bien si el aviso nuevo ya está publicado y el alumno lo tiene a la mano. Sin eso, el permiso se dio con información equivocada
- La casilla vale para todas las fechas visibles. Es suficiente, porque el texto de ayuda lo dice y se puede retirar

### Condiciones para prenderlo

1. **Publicar el aviso nuevo**, versión 2026-12-22, con el nombre y el domicilio del responsable. Está en esta rama, `cierre/legal`
2. **Traer el resto de los textos** de `cierre/calendario-aviso`. En `src/i18n/accounts.ts`, líneas 14 y 15, todavía se lee «Solo lo ven tú y el equipo que administra Studiare», y eso sería falso con el calendario prendido. No lo cambié porque no es un archivo legal
3. **Pedir el aviso nuevo antes de la primera fecha visible.** Que el formulario no deje guardar una fecha visible hasta aceptar la versión vigente, y que la base lo revise también. Es un cambio de código para otro agente
4. **Poner el enlace al aviso** junto a la casilla. Hoy el formulario no lo tiene
5. **Contrato firmado** por cada instructor que vaya a ver nombres. La cláusula 10 lo obliga a guardar secreto. [LFPDPPP, artículo 20][LFPDPPP]

Si el 11 de enero falta la condición 3, lo mínimo aceptable es cumplir las otras cuatro. Las cuentas nuevas aceptan el aviso vigente al registrarse, así que el hueco queda solo en las cuentas que ya existían.

### Puntos que no impiden prenderlo

- **Constancia que se borra.** «Borrar mis datos» quita también la prueba de la aceptación. Mismo archivo SQL, líneas 304 a 311. La ley pide bloquear los datos un tiempo antes de suprimirlos, para poder responder por su uso. [Artículo 24][LFPDPPP]. Recomiendo guardar solo la frase, la fecha de aceptación y la de retiro, sin las fechas de examen. El aviso tendría que decirlo
- **Menores.** Si entra alguien de 17, su fecha no debe mostrarse con nombre sin permiso de quien lo representa. Con el registro solo para mayores de 18 el riesgo queda en quien mienta sobre su edad
- **La nota de la fecha.** Un alumno puede escribir algo de su salud. El aviso ahora le pide no hacerlo
- **Cambio de instructor.** La casilla sirve también para el instructor nuevo. El aviso ya lo dice

### Qué corregí en el aviso

- Partí del texto de `cierre/calendario-aviso`
- Agregué que el alumno puede negarse sin perder nada, para qué puede usar el instructor las fechas y que el permiso sigue si cambia el instructor
- Nombré a Mercado Pago, que faltaba, y dejé a Stripe solo para Apple Pay y Google Pay
- Puse los plazos de ley para contestar solicitudes de datos

El texto de pagos es cierto solo con Mercado Pago prendido para cursos. Si abres con otra pasarela, hay que corregirlo.

## Regalía

### Dictamen

**Sí se puede prender ya.** La cuenta coincide con la ley y con lo que decidiste.

- Quita el IVA antes de calcular. Es correcto, porque ese IVA es del SAT
- Trae IVA de 16, retención de ISR de 0 y retención de IVA de 0. Son los valores correctos con un responsable persona física. `supabase/migrations/20270206000001_royalty_taxes.sql`, líneas 81 y 82
- Una compra en 0 no entra
- El porqué de cada valor está en ESTRUCTURA_LEGAL_FISCAL.md

### Condiciones

1. **No cambies esos tres valores** al aplicarla. El primer valor vale desde siempre y los meses pasados ya no se corrigen
2. **Muestra el porcentaje al instructor.** Hoy su panel recibe la tasa de IVA, pero no el porcentaje de la regalía. Mismo archivo, líneas 388 a 393. Es la decisión 12 y pide un cambio pequeño antes de aplicarla o una migración después
3. **Paga después del día 10** del mes siguiente, cuando ya pasó el plazo de devolución de las últimas ventas
4. **Guarda el reporte de cada mes que pagues.** El sistema resta una devolución en el mes de la venta, no en el mes en que se devuelve. Un mes ya pagado puede cambiar después. La diferencia se descuenta a mano en el siguiente pago
5. **Contrato firmado y RFC activo** antes de pagarle a alguien
6. **Primer pago revisado por un contador.** Sería el de enero, que se paga en febrero

### Límites que debes conocer

- El panel guarda una sola tasa para todos. Un instructor en asimilados se calcula aparte
- El reporte muestra la parte del instructor sin su IVA. Si factura con IVA, súmale 16 % al transferir
- Es un reporte. No paga, no factura y no declara
- **Un solo instructor por materia.** Toda la parte del instructor se le asigna a quien tiene la materia hoy. El sistema no reparte entre varios. `supabase/migrations/20270111000001_sales_insights.sql`, función `sales_course_rows`
- **Al cambiar de instructor cambian también los meses pasados.** El nuevo los ve como suyos en su panel y en el reporte. Guarda el reporte del mes antes de reasignar una materia y liquida al anterior con ese. Si el cambio cae a mitad de mes, separa las ventas a mano
- **Una devolución parcial no se resta sola.** El sistema solo deja un incidente en la orden, y el reporte sigue contando la venta completa. Réstala a mano antes de pagar. `supabase/functions/_shared/courseCart.ts`, incidente `partial_refund`

[LFPDPPP]: https://www.diputados.gob.mx/LeyesBiblio/pdf/LFPDPPP.pdf
