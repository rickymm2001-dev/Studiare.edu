# Encuesta y reseñas de exalumnos

Pedido de Ricardo del 15 de diciembre de 2026. Una encuesta pública y corta para quienes ya tomaron clase en Studiare. Su reseña se aprueba en Administración y sale en cada materia que marcaron.

## Cómo funciona

- `/resena` es la encuesta. No pide cuenta y está pensada para abrirse desde WhatsApp
- Primero avisa que la página nueva es www.studiare.com.mx
- Pide nombre, correo (opcional), quién dio clase (Joss Millet, Paco Avilés o los dos), todas las materias que tomó, estrellas, reseña y permiso para publicarla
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

## Para abrirla

Cada paso pide el sí de Ricardo.

1. Sumar esta encuesta al aviso de privacidad, que hoy no la menciona
2. Aplicar la migración `20270113000001_alumni_reviews.sql` a la base real
3. Subir a 60 por hora el tope por red del registro de Investigación (`platform_settings`, llave `waitlist_limits`, campo `perIpPerHour`). Hoy es de 5, y muchos exalumnos contestan desde la misma red de celular. Sin esto la reseña se guarda, pero la persona tiene que registrarse a Investigación en otro paso
4. Decidir cuántos códigos de Investigación se dan. El tope está en Administración, en los próximos cursos
5. Publicar la página
6. Prender `alumniReviews` en `feature_flags`

El descuento solo se puede usar cuando exista el cupón con ese código, al abrir el curso de Investigación.

## Pruebas

- `supabase/tests/alumni_reviews_test.sql`, de R1 a R11
- `src/data/alumniReviews/alumniReviews.test.ts` y `src/features/alumniReviews/alumniReviews.test.tsx`
