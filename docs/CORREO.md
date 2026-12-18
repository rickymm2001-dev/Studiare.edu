# Correo de pregrado

Resumen del correo de Studiare para el día 11 de enero de 2027. Es el bloque M3 de docs/PLAN_PREGRADO.md. El detalle de la cola, el envío y el interruptor está en docs/CORREOS.md, y el dominio paso a paso en docs/DOMINIO_Y_CORREO.md.

Nada de esto manda un correo real hoy. No existe la cuenta de Resend y enviar correos a alumnos es la compuerta 4, que solo abre Ricardo.

## Qué correos hay y quién manda cada uno

| Correo | Quién lo manda | Cuándo |
|---|---|---|
| Compra confirmada y acceso activado | La app, por la cola y la función send-emails | Al nacer el acceso de una compra, con tarjeta, OXXO o SPEI |
| Ficha de OXXO o datos de SPEI pendientes | La app, por la cola | Cuando Stripe avisa que la sesión terminó sin pagar, que es cuando la ficha ya salió |
| Tu cuenta ya está en la nueva Studiare | El script scripts/migration/send-migration-email.ts, directo con Resend | Una sola vez por alumno migrado, con la compuerta 4 |
| Recuperar contraseña | Supabase Auth | Cuando el alumno pide recuperar su contraseña |
| Código de dispositivo nuevo | Supabase Auth, con la plantilla Magic Link | Al entrar desde un equipo que no es de los dos registrados |
| Verificar el correo al crear la cuenta | Supabase Auth, con la plantilla Confirm signup | Al crear una cuenta nueva |
| Recordatorio diario, fin de prueba, pase por vencer y avisos al equipo | La app, por la cola | Los de siempre, sin cambios |

La app no repite los tres correos de Supabase Auth. Solo deja sus plantillas de pregrado en supabase/templates para pegarlas en el panel.

## Decisiones

- **Un solo correo de compra.** Dice qué compró, cuánto pagó, hasta cuándo tiene acceso y lleva el botón a Mis cursos. El monto sale de la orden y las fechas del acceso, nunca del código.
- **El correo de la ficha no repite la referencia bancaria.** La referencia de OXXO o la CLABE de SPEI la da Stripe en su pantalla de pago y la app no la guarda. Repetirla obligaría a dejarla en la cola, que por regla nunca lleva datos de pago. El correo dice cuánto, hasta cuándo y lleva a la pantalla de ver cómo pagar. Esa pantalla hoy explica cómo pagar pero no muestra la referencia, así que el alumno que pierda la ficha depende del correo y de la pantalla de Stripe. Hay que probarlo en la prueba pendiente de abajo.
- **Cómo se evita que un correo salga dos veces.** La cola tiene una clave única por correo, por ejemplo course_purchase y el id de la orden. El acceso de una compra nace una sola vez, y el disparador que encola el correo solo corre cuando nace. Un aviso repetido de Stripe cae en la clave y no hace nada.
- **Un fallo del correo nunca rompe el cobro.** El disparador y la función de la ficha atrapan cualquier error y siguen. El webhook llama a la ficha aparte, y si falla igual contesta 200 a Stripe, así que no hay reintentos por un correo.
- **La llamada del webhook no tiene tiempo límite propio.** Usa el de la función de Stripe, y como la cola deduplica, un reintento nunca manda otro correo.
- **Respeta el interruptor general.** Con email_delivery apagado, o con el tipo en pausa, no se encola nada. Una compra hecha con el envío apagado no recibe correo después. Es lo que se quiere, porque así prender el envío no manda de golpe los correos de las compras de prueba.
- **El correo de migración no pasa por la cola.** Su enlace es un secreto de un solo uso y la cola no guarda secretos.

## Correo de migración

El script lista las cuentas con acceso de origen migración que todavía no tienen contraseña, pide a Supabase un enlace de recuperación por cada una y manda el correo con el ritmo de resend.ts. El enlace lleva a la página pública /bienvenida/crear-contrasena. Si venció o ya se usó, la misma página pide el correo y manda un código, y responde igual exista o no la cuenta.

- Por omisión es en seco. Solo cuenta cuántos saldrían, sin generar enlaces ni mandar nada.
- Con --send y --only un correo manda a esa única cuenta, para la prueba con Ricardo.
- Con --send y --all manda a todas las que falten. Es la compuerta 4.
- Es reanudable. El avance queda en migration-email-ledger.ndjson, en una carpeta fuera del repo (MIGRATION_STATE_DIR, por omisión studiare-migracion dentro de la carpeta personal). Un alumno mandado no se vuelve a mandar, y quien ya creó su contraseña deja de salir de la lista.
- La salida del script solo trae conteos. Los correos de quienes rebotaron o fallaron están en el archivo de avance, para atenderlos. Los rebotes que llegan después, ya aceptado el correo, se ven en el panel de Resend.
- Un reintento genera un token nuevo, que invalida el anterior. Por eso la clave de repetición de Resend lleva una huella del token, y un conflicto de repetición se anota como fallo y nunca como mandado. Un archivo de bloqueo (migration-email.lock) en la carpeta del avance impide dos corridas a la vez. Si una corrida murió y quedó el archivo, se borra a mano.
- **Paso obligatorio antes del envío masivo.** El enlace de crear contraseña vence según la caducidad de OTP del correo de Supabase, una hora por omisión. Hay que subirla a 24 horas en Authentication, Emails, y mandar en horario de lectura. El resumen en seco del script lo recuerda.
- Variables. SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY para leer y generar enlaces. Con --send además RESEND_API_KEY, EMAIL_FROM y APP_URL. SUPPORT_EMAIL es opcional.

## Qué configurar el día que exista Resend

1. Comprar el dominio y verificarlo en Resend, con sus registros SPF, DKIM y DMARC (paso a paso en docs/DOMINIO_Y_CORREO.md).
2. Poner como secretos de las funciones RESEND_API_KEY, EMAIL_FROM y APP_URL, y SUPPORT_EMAIL si hay buzón de ayuda.
3. En Supabase, Authentication, SMTP Settings, conectar Resend como SMTP con el mismo dominio. Al guardar, Supabase baja el tope a 30 correos nuevos por hora, y hay que subirlo en Rate Limits antes del día 11.
4. En Supabase, Authentication, Emails, pegar las plantillas de supabase/templates.

| Plantilla del panel | Archivo | Asunto sugerido |
|---|---|---|
| Reset Password | supabase/templates/recovery.html | Tu código para cambiar tu contraseña de Studiare |
| Magic Link | supabase/templates/magic_link.html | Tu código para entrar a Studiare |
| Confirm signup | supabase/templates/confirmation.html | Verifica tu correo en Studiare |

   Las tres traen el código ({{ .Token }}) porque la app pide escribirlo, y el enlace como alternativa.
5. En Supabase, Authentication, URL Configuration, poner la dirección nueva en Site URL y en Redirect URLs, con /bienvenida/crear-contrasena incluida.
6. Prender el envío en la base, con email_delivery en enabled, solo con el sí de Ricardo.

## Prueba pendiente

Ningún correo se ha probado contra una cuenta real. Antes del día 11, con el sí de Ricardo, hay que comprobar que cada uno llega a una cuenta ajena al equipo, que no cae en spam y que sus enlaces abren.

1. Compra con tarjeta de prueba de Stripe, que llegue el de compra confirmada.
2. Compra con OXXO de prueba, que llegue el de la ficha y después el de compra confirmada al simular el pago.
3. Compra con SPEI de prueba, igual.
4. Recuperar contraseña y entrar desde un equipo nuevo, que lleguen los dos códigos.
5. Correo de migración con --send --only, a una cuenta de prueba de la lista sintética, y crear la contraseña desde el enlace. Después probar un enlace ya usado y ver que la página pida uno nuevo.

## Plantillas y vistas previas

Para ver cómo se ve cada correo sin mandar nada, abre con doble clic docs/correo-vistas/index.html. Cada vista trae una franja amarilla que dice que es una vista previa, y usa datos de ejemplo claramente falsos, como Alumna de ejemplo, Curso de ejemplo, el código 000000 y enlaces a example.com. Si cambias una plantilla, regenera las vistas con node scripts/email-previews.ts. Una prueba (scripts/email-previews.test.ts) falla si alguna quedó vieja.

| Correo | Cuándo sale | De dónde sale su texto | Vista |
|---|---|---|---|
| Verificar el correo | Al crear una cuenta | supabase/templates/confirmation.html | docs/correo-vistas/confirmation.html |
| Código de equipo nuevo | Al entrar desde un equipo no registrado | supabase/templates/magic_link.html | docs/correo-vistas/magic_link.html |
| Recuperar contraseña | Cuando el alumno lo pide | supabase/templates/recovery.html | docs/correo-vistas/recovery.html |
| Pago recibido y acceso activado, en un solo correo | Al nacer el acceso de una compra | course_purchase en supabase/functions/_shared/email.ts | docs/correo-vistas/course_purchase.html |
| Ficha de OXXO pendiente | Cuando la ficha ya salió | course_payment_pending en email.ts | docs/correo-vistas/course_payment_pending_oxxo.html |
| Datos de SPEI pendientes | Cuando los datos ya salieron | course_payment_pending en email.ts | docs/correo-vistas/course_payment_pending_spei.html |
| Ficha de OXXO vencida | Cuando una ficha que ya había salido vence sin pago (migración 20270122000004) | course_payment_expired en email.ts | docs/correo-vistas/course_payment_expired.html |
| Pago por SPEI vencido | Cuando los datos de la transferencia vencen sin pago | course_payment_expired en email.ts | docs/correo-vistas/course_payment_expired_spei.html |
| Solicitud de devolución aprobada | Cuando el equipo la aprueba. Una vez por solicitud y decisión | course_refund_resolved en email.ts | docs/correo-vistas/course_refund_resolved_approved.html |
| Solicitud de devolución rechazada | Cuando el equipo la rechaza, con el motivo que escribió | course_refund_resolved en email.ts | docs/correo-vistas/course_refund_resolved_rejected.html |
| Devolución hecha y acceso terminado | Cuando la devolución ya se hizo. Una vez por compra, nunca por un contracargo | course_refund_done en email.ts | docs/correo-vistas/course_refund_done.html |
| Acceso dado a mano | Cuando un administrador da un acceso y marca Avisarle por correo, con confirmación. Una vez por acceso | course_access_granted en email.ts | docs/correo-vistas/course_access_granted.html |
| Registro anticipado, el curso ya abrió | Cuando un administrador lo pide en Encuestas, con confirmación de a cuántas personas. Una vez por registro | waitlist_course_open en email.ts | docs/correo-vistas/waitlist_course_open.html |
| Aviso de acceso por vencer | Apagado. A los 30 y a los 7 días de vencer un acceso comprado, cuando Ricardo prenda course_expiry_emails | course_access_expiring en email.ts | docs/correo-vistas/course_access_expiring.html |
| Cuenta migrada | Una sola vez por alumno, con el sí de Ricardo | migration_welcome en email.ts | docs/correo-vistas/migration_welcome.html |
| Semblanza o foto nueva, al instructor | Cuando un administrador se la pide desde su ficha. Una por parte y por día | instructor_profile_request en email.ts | docs/correo-vistas/instructor_profile_request.html |

Notas.

- Los de compra no llevan baja ni publicidad. Son correos de servicio. El correo de ayuda sale al pie solo si existe SUPPORT_EMAIL.
- El monto, la fecha límite y el título vienen de la orden. Ningún correo trae la referencia de OXXO ni la CLABE. Si la cola deja el enlace de la ficha que aloja Stripe en el dato voucherUrl, el botón la abre directo. Si no, lleva a la pantalla de resultado de la compra.
- Los correos de la migración 20270122000004_student_emails (ficha vencida, devolución resuelta, devolución hecha, acceso dado a mano y curso que ya abrió) están escritos y sin aplicar. Para que salgan hay que publicar send-emails con las plantillas nuevas, después aplicar la migración y al final publicar la página, y cada paso pide el sí de Ricardo. Los detalles están en docs/DESPLIEGUE.md.
- La ficha vencida la encola un disparador cuando una orden pendiente de OXXO o SPEI se cierra sin pago y su ficha sí había salido. Una compra de Mercado Pago no entra. Los de devolución no llevan montos ni referencias, solo qué se compró y por dónde regresa el dinero. El de acceso a mano y el de curso abierto solo salen cuando el admin los pide y confirma.
- Con el envío de correos apagado ninguno de esos cinco se encola. Con su tipo en pausa se encolan y esperan en la cola hasta reanudarlo.
- El aviso de acceso por vencer (migración 20270121000008) nace apagado y sin trabajo programado. Sale una vez a los 30 días y una vez a los 7, junta en un solo correo los accesos que vencen el mismo día, no dice precios y no llega a quien se negó a las finalidades secundarias del aviso de privacidad o se dio de baja de los recordatorios. Los pasos para prenderlo están en docs/DESPLIEGUE.md y cada uno pide el sí de Ricardo.
- Los tres de cuenta no pueden leer el correo de ayuda porque Supabase no lo da como variable. Dicen que escriban desde la página de Studiare, con la variable SiteURL.

### Lo que Ricardo pega en el panel de Supabase

En Authentication, Emails, pega el contenido completo de cada archivo y el asunto sugerido.

| Plantilla del panel | Archivo | Asunto |
|---|---|---|
| Confirm signup | supabase/templates/confirmation.html | Verifica tu correo en Studiare |
| Magic Link | supabase/templates/magic_link.html | Tu código para entrar a Studiare |
| Reset Password | supabase/templates/recovery.html | Tu código para cambiar tu contraseña de Studiare |

Las variables que usan son Token (el código de seis dígitos), ConfirmationURL y SiteURL, que están en la documentación vigente de Supabase Auth. En Authentication, Emails, deja la longitud del código en 6 y sube la vigencia a 24 horas antes del correo de migración.
