# Cambios de G2, textos legales para persona física

Lista de lo que G2 (plan de pregrado, 4.9 y bloque G2) cambió en los textos legales. Siguen marcados como borrador para revisión del abogado, en la app y aquí. La marca se quita solo cuando Ricardo diga que el abogado los aprobó.

## Qué cambió

- El aviso de privacidad, los términos y condiciones y la política de devoluciones se reescribieron para pregrado, con una persona física como responsable. Nada habla ya del ENARM, de residencia ni de especialidad
- La política de devoluciones es ahora un documento aparte. Se lee en la ruta /devoluciones y el aviso y los términos la enlazan
- El acuerdo de promotores es un documento nuevo, solo para el abogado. No se muestra en la app y lo firma cada promotor
- Ninguna cifra de precio en los textos. Sí van los plazos y porcentajes de las reglas (12 meses, 7 días, 10 %, 18 años, créditos de 10 %, comisiones de 20 y 10 %, y el valor de un crédito)
- Los datos que faltan quedan como marcas. Las de siempre son nombre, domicilio, correo de privacidad, correo de soporte, reembolsos y tribunales. Las nuevas son whatsapp, regimenFiscal, creditosDevolucion, suscripcionDevolucion, migrados, baseComision, retenciones y cadenaPromotor. El alumno nunca las ve y el abogado lee quién debe ponerlas
- Los textos de antes quedan archivados. El texto está en src/i18n/legalDocs.enarm.ts, los archivos en docs/legal/enarm-en-pausa y sus pruebas en tests/enarm-en-pausa/features/legal, con su línea en REGISTRO.md
- Todo se genera con npm run legal:export y una prueba falla si los archivos se quedan atrás del texto de la app

## La versión del aviso

PRIVACY_NOTICE_VERSION sigue en 2026-10-22b, porque el plan pide que src/config/legal.ts solo cambie en comentarios. El aviso trae la fecha del 8 de diciembre de 2026 pero con la versión vieja, así que quien aceptó la anterior no vería el aviso de que cambió. Hay dos opciones.

- **Recomendada, subirla a 2026-12-08 antes de abrir.** Es una línea en src/config/legal.ts y las pruebas ya aceptan cualquier valor posterior a 2026-10-22b. Hace que cada cuenta, incluidas las de prueba, acepte el texto nuevo
- Dejarla. Los 236 migrados no han aceptado nada en esta plataforma y lo aceptan al entrar, pero las cuentas de prueba del ENARM no lo repetirían

## Lo que el texto da por hecho

Antes de quitar la marca de borrador tiene que ser cierto.

- No se usa inteligencia artificial, PostHog ni Sentry con datos de alumnos en la apertura, ni hay Party. El aviso lo dice así. Si la Configuración, sección Privacidad, de pregrado todavía ofrece permisos de esas funciones, hay que quitarlos o ajustar el aviso
- Studiare no manda el correo del alumno a Bunny. La marca de agua se pone en la pantalla encima del reproductor (plan, 4.1)
- Quien invita no ve el nombre ni el correo de la persona invitada, y el promotor no recibe sus datos personales
- Existen en Configuración, sección Privacidad, la descarga y el borrado de datos de estudio y Configuración, Dispositivos, para dar de baja un dispositivo. El código por correo en un dispositivo nuevo es de A1
- Mis cursos muestra el avance y el vencimiento
- Una ficha de OXXO vencida no cobra ni activa nada. Un pago de OXXO o SPEI se devuelve por transferencia
- El crédito por invitar es de 10 % de lo pagado en dinero y se entrega 7 días después. Los créditos se cancelan si el pago se devuelve (plan, 4.5)
- Borrador del 21 de diciembre de 2026, por decisión de Ricardo. Los créditos se juntan con un cupón y pueden cubrir toda la compra. Los términos ya no dicen que solo cubren la mitad, dicen que el carrito enseña cuánto se puede cubrir, para que sean ciertos antes y después del cambio. También dicen que los créditos se entregan al terminar los 7 días naturales de devolución. Falta el visto bueno del abogado
- La suscripción se renueva sola y se cancela desde la cuenta. Los textos no dicen cuál pantalla

## Lo que G2 no hizo

- No subió la versión del aviso (ver arriba)
- No dio a las marcas nuevas una variable de entorno, porque src/config/legal.ts solo cambia en comentarios. Quedan como marcas hasta que existan los datos
- No describe reseñas ni asesorías (G3)
- No puso el dominio en ningún texto. Los textos dicen la plataforma y solo nombran studiare.mx para los alumnos migrados
- La ruta /devoluciones no está en isPublicScreenPath (src/app/screens.ts), que no es de este carril. Sin ese cambio una cuenta con la compuerta de acceso pendiente no la lee, y un visitante sin sesión la ve con el menú de la app

## Preguntas

Están en PREGUNTAS-ABOGADO-Y-CONTADOR.md.
