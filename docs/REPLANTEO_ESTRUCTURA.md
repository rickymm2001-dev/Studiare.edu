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
