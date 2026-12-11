# Replanteo de la estructura del alumno

Acordado con Ricardo el 10 de diciembre de 2026 en una entrevista de 23 preguntas. Manda sobre `docs/PLAN_PREGRADO.md` en todo lo que ve el alumno. El motor (cobro, accesos, permisos, comisiones, paneles) sigue con el plan de pregrado.

## Por qué

- La estructura propia (Tienda, Mis cursos, Repasar, Progreso, Más) no convenció a Ricardo
- Escondía el catálogo y los precios detrás del registro y no vendía la repetición, las notas ni los simuladores
- Las herramientas vivían en pestañas aparte y la clase no llevaba a sus tarjetas ni a sus apuntes

## Qué es ahora

- studiare.mx «en esteroides». Misma estructura y apariencia de base, mejoradas
- La clase es el centro. Video, apuntes, tarjetas y cuestionario en la misma pantalla
- Las mismas herramientas se usan sueltas desde la sección Estudio
- «Predictivo» significa que la app se adelanta a lo que sigue (qué clase toca, qué vence hoy y mañana, qué está por olvidarse, cuánto falta del bloque). Sigue prohibido pronosticar calificaciones
- «Anki» y «RemNote» son el repaso y los apuntes internos. No hay conexión con esas apps. El alumno puede importar mazos de Anki

## Navegación

- Menú del alumno con Inicio, Cursos, Mis cursos, Estudio y Blog
- Perfil, compras, invitar y ajustes en el menú de usuario
- Inicio con sesión. Continuar la última clase, repaso de hoy, lo que sigue, mis cursos con avance, recomendados
- Catálogo y precios visibles sin registrarse
- Cada bloque se presenta como un curso con ficha (Contenido, Temario, Instructor, Reseñas y barra de compra). La materia es la categoría. La clase suelta se compra desde el temario
- Portada pública. Titular con las tres herramientas, catálogo con precios, cómo funciona la clase con capturas reales, instructores con foto, planes, preguntas frecuentes

## Dentro de la clase

- Notas y tarjetas a un lado del video, con el minuto guardado
- Transcripción automática al subir el video, corregible por el instructor
- Seleccionar una frase de la transcripción y mandarla a tarjeta o a apuntes. El texto literal es para todos. Que la IA redacte la tarjeta es de Max y Ultra
- Lo que se falla en el cuestionario se vuelve tarjeta

## IA

- Anthropic, por el conector que ya existe
- Tope mensual de gasto por alumno de un tercio del precio de Max
- Quien solo compra un curso recibe una prueba chica
- En pregrado no hay auditoría previa de dos médicos. Todo lo que genera la IA nace en borrador, con la cita que lo respalda y la etiqueta «generada por IA», y el alumno lo aprueba o lo corrige
- El alumno sube PDF, Word, presentaciones o texto y salen tarjetas. Fotos de libreta después de abrir
- Simulador de parcial cronometrado con preguntas del instructor, sin IA
- Primera versión de simulador con IA en tres niveles de dificultad dentro de Max, a partir de la clase y de los archivos del alumno. Si se atrasa la llave o las transcripciones abre marcado como «próximamente»

## Planes

Los precios son sugeridos, los decide Paco y viven en `product_prices`, nunca en el código.

| Plan | Antes se llamaba | Qué abre |
|---|---|---|
| Pro | Plus | Repaso y apuntes |
| Max | Premium | Lo de Pro más IA y simuladores |
| Ultra | Pro | Todos los cursos, asesorías e IA. Mensual y semestral |

- El alumno que invita gana 10 % en créditos

## Funciones del sitio viejo

- Para la apertura. Carrito con varios cursos, cupones, reseñas, instructores con foto, marcar como visto, historial de compras, perfil, modo oscuro, blog
- Después de abrir. Lista de deseos, mensajes al instructor, regalar un curso, certificados, preguntas y respuestas en la clase, simuladores con IA completos, fotos de libreta
- No regresan. Comparador de cursos, boletín, selector de inglés

## Orden de construcción

Ricardo aprobó el orden y quitó las fechas. Se construye lo antes posible. El sitio debe estar completo a más tardar el 8 de enero de 2027 y opera el 11.

1. Destrabar. Correo de entrada con Resend, nombres nuevos de planes, este documento
2. La cara nueva. Colores, menú, portada pública, catálogo con precios, ficha de curso, carrito y cupones
3. La clase como centro. Reproductor con temario, notas y tarjetas a un lado, Inicio nuevo, sección Estudio
4. Simulador de parcial, reseñas, instructores, historial de compras
5. Blog público que Google lea, con editor en el panel
6. Transcripción, extracción a tarjeta, tarjetas y simulador con IA
7. Pruebas, Stripe real, importar alumnos, publicar

Si algo externo se atrasa se corta de abajo hacia arriba y el cobro y el acceso nunca se cortan.

## Cierre de cada etapa, auditoría con usuarios simulados

Ricardo lo pidió el 10 de diciembre de 2026. Cada etapa de la 2 a la 7 se cierra con una auditoría antes de pedirle que la una.

- Qué se usa. La skill `ui-test` para pruebas adversarias en el navegador (flujos, accesibilidad, teléfono), la skill `om-synthetic-users` como método para recorrer la app con un panel de personas, y las guías de texto de `impeccable` para lo estético
- Panel. Unas 12 personas en 2 corridas, no más. Alumnos de primero y segundo año de medicina, uno que viene del sitio viejo, uno que compra con OXXO desde el teléfono, un instructor y un visitante que no conoce Studiare
- Qué cuenta. Solo lo que se repite entre corridas y entre personas. Lo que aparece una sola vez se anota y no se corrige
- Cómo se reporta. Todo hallazgo lleva la marca de sintético. Son hipótesis, no evidencia de alumnos reales
- Contra qué se corre. La app local con nube simulada o una base local con datos de prueba. Nunca contra la base real y nunca creando cuentas en producción
- Los datos de alumnos migrados no entran al panel ni a ninguna persona simulada
- La herramienta `browse` de `ui-test` se instala cuando toque la primera auditoría, con aviso a Ricardo

## Qué pasa con lo construido

- Se reutiliza. Cobro, accesos, permisos, comisiones, invitaciones, paneles, Personas, catálogo en la base, cuestionarios, video protegido, repaso espaciado, importación de Anki, apuntes que crean tarjetas, mazo de errores, conector de IA, reseñas
- Se rehace. Menú, Inicio, portada pública, tienda (pasa a catálogo con ficha), página de clase, Mis cursos, colores y tipografía
- Se construye. Carrito, cupones, panel de notas y tarjetas junto al video, sección Estudio, simulador de parcial, blog, transcripción, perfil público de instructor
- Se retira del menú. Repasar, Progreso y Más como entradas principales, y el Inicio centrado en tarjetas
- Lo del ENARM sigue apagado y no se borra

## Reglas de trabajo

- Rama aparte y vista previa antes de unir
- Sin publicar, sin tocar la base real, sin Stripe real y sin correos a nadie mientras Ricardo no dé el sí en ese momento
- El registro anticipado de Investigación lo lleva otra rama (`p-investigacion`). Aquí solo se le da su lugar en el catálogo nuevo

## Pendientes para las 9 am

Lista viva de la noche del 10 al 11 de diciembre de 2026. Cada punto trae la recomendación. Nada de esto se hizo sin tu sí.

### Piden tu sí expreso (base real, Stripe o publicar)

1. Aplicar a la base real las migraciones del carrito y los cupones (`20270102000001_coupons.sql` y `20270102000002_course_cart.sql`). Recomendación, sí, después de que Paco confirme el cobro mínimo de Stripe (`minChargeMxn`). Detalle en `docs/CARRITO_Y_CUPONES.md`
2. Desplegar la función `create-cart-checkout`, volver a desplegar `payment-webhook-stripe`, `course-refund` y `send-emails`, y suscribir el webhook de Stripe a `refund.created` y `refund.updated`. Recomendación, sí, en modo de prueba de Stripe primero
3. Encender la bandera `courseCart` en `platform_settings`. Recomendación, solo después de los puntos 1 y 2 y de una compra de prueba completa
4. Unir la rama `p-replanteo` a `pregrado/integracion`, que publica en studiare.com.mx. Recomendación, sí cuando veas las capturas y las revisiones estén en verde. A `main` la avanza la sesión principal
5. Aplicar a la base real la migración del perfil de instructor (`20270103000005_instructor_profiles.sql`) y encender la bandera `instructorProfiles`. Crea una tabla, un depósito público de fotos y nueve funciones. Recomendación, sí, es de bajo riesgo porque no toca cobros. Detalle en `docs/INSTRUCTORES_RESENAS_COMPRAS.md`
6. Aplicar a la base real la migración del simulador de parcial (`20270104000001_partial_exam.sql`) y encender la bandera `partialExam`. Recomendación, sí, después de que un instructor tenga al menos un bloque con cuestionarios publicados. Detalle en `docs/SIMULADOR_DE_PARCIAL.md`
7. Aplicar a la base real la migración del blog (`20270105000001_blog.sql`) y encender la bandera `blog`. Recomendación, sí cuando tengas las primeras entradas escritas. Detalle en `docs/BLOG.md`
8. Encender la bandera `courseReviews` para que se vean las reseñas en la ficha. No necesita migración nueva. Recomendación, sí cuando haya alumnos con cursos terminados
9. Aplicar a la base real la migración de la transcripción (`20270106000001_lesson_transcripts.sql`) y encender la bandera `lessonTranscript`. Crea una tabla cerrada a la API y cuatro funciones. Recomendación, sí, cuando un instructor tenga los subtítulos de al menos una clase. Detalle en `docs/TRANSCRIPCION.md`
10. Encender la bandera `fileCards` (tarjetas desde tus archivos). No necesita migración. Recomendación, sí en la vista previa para que la pruebes. El camino a mano ya funciona completo
11. Una migración pequeña, todavía sin escribir, para que la IA reconozca a quien tiene Max o Ultra. Hoy el proxy de IA decide con los planes del ENARM y a un alumno de Max le diría que la IA no está disponible. Recomendación, sí, la escribo en cuanto lo apruebes
12. Las cuatro migraciones de la sesión de relevo (`20270103000001` a `20270103000004`) van antes que la del perfil de instructor. Se aplican en orden de fecha

Las migraciones van en orden de fecha y cada una se aplica solo con la revisión `sql` de GitHub en verde. «Mis compras» ya funciona sin ninguna migración nueva.

### Decisiones tuyas, con el valor que dejé en uso

1. Un cupón por compra y sin combinar con créditos. En uso, sí
2. Una devolución no libera el uso del cupón. En uso, no lo libera
3. Los cupones solo aplican a cursos, no a planes. En uso, solo cursos
4. Máximo 10 cursos por compra. En uso, 10
5. El 15 % de Investigación como cupón personal. En uso, pendiente, se da de alta a mano cuando abras el registro
6. Lo que fallas en el cuestionario se vuelve tarjeta sola, con aviso y botón de deshacer. En uso, sí
7. Los apuntes y las tarjetas se quedan con el alumno cuando vence su acceso al curso. En uso, sí
8. El pronóstico de «tarjetas de mañana» aparece cuando el alumno ya tiene 10 tarjetas programadas. En uso, 10
9. «Continuar» abre la última clase que el alumno abrió en ese dispositivo. Para que lo recuerde entre dispositivos hace falta que el servidor guarde la fecha, o sea un cambio en la base. Recomendación, dejarlo local por ahora
10. Simulador de parcial. 75 segundos por pregunta, tope de 60 preguntas, 30 segundos de tolerancia al entregar y hasta 40 simuladores al día por alumno. En uso, esos valores, y se cambian desde `platform_settings` sin tocar código
11. Simulador de parcial. Las preguntas salen de los cuestionarios que el instructor ya publicó en las clases del bloque, sin IA. El resultado dice solo lo que pasó en ese intento, sin pronóstico de calificación. En uso, sí
12. Perfil de instructor. Cualquier cambio de texto o de foto regresa el perfil a revisión y solo el admin lo publica. En uso, sí
13. Perfil de instructor. Se muestra un instructor por materia, el dueño de la materia. En uso, sí
14. Blog. En el teléfono, Blog vive dentro de Cuenta y no en la barra de abajo, para dejarla en cinco lugares. En uso, sí
15. Blog. Despublicar y volver a publicar una entrada le pone fecha nueva. En uso, sí
16. Blog. Para que Google lea bien cada entrada sin ejecutar la página hace falta una pieza en Cloudflare (una función que arme la cabecera) y un mapa del sitio con las entradas. Recomendación, hacerlo antes del lanzamiento, pide tu sí porque toca la publicación
17. Transcripción. El instructor sube el archivo de subtítulos (VTT o SRT) o pega el texto, lo corrige y lo publica. No se llama a ninguna IA. Para que se genere sola hace falta elegir un servicio de voz a texto. Recomendación, la transcripción automática de Bunny, que ya guarda los videos
18. Transcripción. Subir un archivo nuevo regresa la transcripción a borrador. En uso, sí
19. Tarjetas desde archivos. Topes de 25 MB, 200 páginas o diapositivas y 12 pasajes por propuesta de IA. Los PDF escaneados y las fotos de libreta quedan para después. En uso, esos valores
20. Portada. La lista provisional de instructores (bandera `landingInstructors`, de la otra sesión) solo sale mientras los perfiles del servidor estén apagados. Cuando prendas `instructorProfiles` la reemplaza la sección con foto y semblanza. En uso, sí
21. Portada. Las capturas de «Así se ve por dentro» son de la tienda anterior. Recomendación, volver a tomarlas con el catálogo nuevo antes de publicar
22. El JavaScript de arranque quedó en 299.2 de 300 KB. Recomendación, sacar los textos de acceso del arranque en la siguiente tanda para recuperar margen
23. Cupones y SPEI. Una compra por SPEI pendiente sigue apartando el uso de su cupón hasta 7 días, porque la transferencia puede llegar después de que venza la página de pago. En uso, 7 días
24. Revisión independiente del servidor (sesión de relevo, informe `revision-servidor-replanteo-a125f55f.md` en las notas compartidas). Sin hallazgos graves. Los tres medios ya están corregidos, contracargo tras un reembolso parcial del carrito, foto de instructor que ya no se puede cambiar sin revisión y el cupón apartado por SPEI
25. De esa revisión, antes de encender cupones. Hecho en código (sin aplicar a la base real), tope de 10 intentos fallidos de código de cupón por alumno y hora con respuesta `too_many_attempts`, y un cupón apagado, que aún no empieza o vencido contesta `not_found` al alumno. Hecho también, un reembolso total hecho a mano en Stripe antes del aviso de pago revierte la compra por el `checkout_id` que viaja en la metadata del cobro, la deja cancelada y el pago que llegue después contesta `closed` con el incidente `paid_after_close`, sin acceso ni uso de cupón. Falta definir con Paco el cobro mínimo (`minChargeMxn`). Sin cubrir, un reembolso parcial a mano antes del aviso de pago, se revisa a mano en Stripe
26. «Quiénes somos» (encargo de Ricardo del 2026-12-11, rama `p-quienes-somos`, sin publicar). La sección de la portada con los perfiles publicados ahora se llama «Quiénes somos», con una tarjeta por persona y su foto grande (o sus iniciales si no subió foto). El enlace «Quiénes somos» sale en la barra y en el pie solo cuando la sección sí se pinta, con cero perfiles no hay enlace ni hueco. La política de seguridad del sitio bloqueaba las fotos del almacenamiento, así que ninguna foto real se habría visto en la portada, en el perfil ni en la pestaña Instructor. Ahora permite solo la carpeta pública de esas fotos (`instructor-photos`). Opción para Ricardo, una página aparte `/quienes-somos` con semblanzas largas. Recomendación, quedarse con la sección mientras sean pocas personas, porque cada tarjeta ya lleva al perfil completo. Para que la sección aparezca falta que cada instructor llene su perfil y el admin lo publique

### De otras personas

- Paco. Precios de Pro, Max y Ultra en `product_prices`, cobro mínimo de Stripe y videos originales en Bunny
- Ricardo. Resend para el correo de entrada, llave de Anthropic pegada por ti donde corresponde, y de 3 a 5 temas para el blog
