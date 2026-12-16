# Encuesta y reseñas de exalumnos

Pedido de Ricardo del 15 de diciembre de 2026. Una encuesta pública y corta para quienes ya tomaron clase en Studiare. Su reseña se aprueba en Administración y sale en cada materia que marcaron.

## Cómo funciona

- `/resena` es la encuesta. No pide cuenta y está pensada para abrirse desde WhatsApp
- Primero avisa que la página nueva es www.studiare.com.mx
- Pide nombre, correo (opcional), quién dio clase (Joss Millet, Paco Murguía o los dos), todas las materias que tomó, estrellas, reseña y permiso para publicarla
- Antes de enviar pregunta si le interesa Investigación, solo Sí o No. Con Sí el correo se vuelve necesario, y la persona entra al registro anticipado que ya existe (docs/REGISTRO_ANTICIPADO.md), que es el que manda el código
- Se pueden marcar también las materias ocultas (hoy Fisiología, Inmunología y Estudios de laboratorio), porque un exalumno pudo tomarlas. Su reseña sale cuando la materia se publique
- El porcentaje sale de la base (el de la encuesta de Investigación). Cuando se acaban los códigos, el texto cambia solo a avisar cuando abra
- Nada se publica solo. En Administración, el apartado Reseñas de exalumnos deja publicar, no publicar o borrar
- En la ficha del curso, las publicadas salen en la pestaña Reseñas con su propio título. Las estrellas califican a Studiare, así que no entran en el promedio del curso

## Prototipo

- Sin la nube configurada y fuera de producción, `/resena` guarda en el navegador y no envía nada. Lleva la etiqueta Prototipo
- `/resena/prototipo` enseña el camino completo, la aprobación y la página del curso. Con la base real lleva a la encuesta

## Datos y privacidad

- Tablas `alumni_reviews`, `alumni_review_subjects` y `alumni_review_attempts`. Nadie las lee por la API, solo por sus funciones
- El correo solo lo ve el administrador. La lectura pública trae nombre, tutores, estrellas, reseña y fecha
- Se guarda cuándo aceptó la persona y con qué versión del aviso de privacidad
- Borrar una reseña borra también su correo de aquí. Si entró a Investigación, se da de baja allá aparte

## Estado en la base real (15 de diciembre de 2026)

Ricardo dio su sí para activarla completa.

- El aviso de privacidad la menciona desde la versión 2026-12-15b
- Migración `alumni_reviews` aplicada con el conector. Las nueve funciones quedaron idénticas a las del repo
- `waitlist_limits` pasó de 5 a 60 registros por hora y por red
- El código de Investigación se manda sin límite a quien diga Sí y sirve 50 veces. Lo decidió Ricardo, después de unas horas con 500
- Ensayo en la base real dentro de una transacción que se deshizo. Ofreció las siete materias, guardó la reseña y dejó en cola el correo con el código

Para cerrarla, apagar `alumniReviews` en `feature_flags`.

El código se manda solo, por correo, al registrarse. El descuento se puede usar cuando exista el cupón `INVESTIGA15`, al abrir el curso, y ese cupón se crea con tope de 50 usos.

## Pruebas

- `supabase/tests/alumni_reviews_test.sql`, de R1 a R11
- `src/data/alumniReviews/alumniReviews.test.ts` y `src/features/alumniReviews/alumniReviews.test.tsx`
