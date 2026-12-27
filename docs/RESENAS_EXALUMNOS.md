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

## Encuesta de los alumnos de Noé

Pedido de Ricardo del 27 de diciembre de 2026, migración `20270211000001_alumni_reviews_noe.sql`.

- `/resena/noe` es la misma encuesta, solo para quien tomó clase con Noé Ceballos
- No pregunta quién dio la clase. La reseña se guarda con `noe_ceballos`
- No pregunta qué materias tomó. La reseña va a todos los cursos de su cuenta de instructor, que hoy son solo Fisiología Médica (pedido de Ricardo del mismo día). Si Noé publica otro curso, sus reseñas nuevas irían también ahí. Sin ningún curso suyo, la encuesta dice que está cerrada
- Pide estrellas para sus clases, reseña, permiso para publicarla y, antes de enviar, si le interesa Investigación, igual que la general
- La general (`/resena`) ya no ofrece los cursos de Noé
- `alumni_review_teachers` liga la clave `noe_ceballos` con su cuenta. Se llenó desde su perfil público (`noeceballos`). Si falta, su encuesta dice que está cerrada
- La página publicada antes de aplicar la migración enseña la de Noé cerrada y la general como siempre

## De qué encuesta viene cada interesado en Investigación

Pedido de Ricardo del mismo día.

- Quien dice Sí entra al registro anticipado con la nota «Encuesta de Paco» si llegó por `/resena`, o «Encuesta de Noé» si llegó por `/resena/noe`
- La migración pasa a «Encuesta de Paco» los registros que ya traían la nota vieja «Encuesta de exalumnos»
- En Administración, la lista de registros de cada curso enseña la columna «Viene de» con esa marca, y el CSV trae la columna del mismo nombre
- `src/data/waitlist/surveyOrigin.ts` lee la nota. La nota vieja cuenta como de Paco aunque la migración no se haya aplicado
- Desde `20270212000001_alumni_research_form.sql` la marca ya no va en la nota sino en `course_waitlist.source` (`survey_paco` o `survey_noe`), que solo escribe `submit_alumni_review`. Administración la lee con `admin_waitlist_origins`, que pasa por el permiso de admin. La migración pasa a esa columna la nota de los registros que tienen su reseña de exalumno y les quita la nota. Mientras la base no tenga la función, la página lee la nota como antes

## Las preguntas del registro de Investigación dentro de la encuesta

Pedido de Ricardo del mismo día, migración `20270212000001_alumni_research_form.sql`.

- En las dos encuestas, al contestar Sí a Investigación se despliegan ahí mismo las preguntas de `/proximamente/investigacion`. Para qué le interesa (obligatoria, con Otro y su texto de hasta 200 caracteres) y en qué etapa está (opcional)
- Sus respuestas entran al mismo registro anticipado, así que cuentan en Encuestas de Administración por interés y por etapa, igual que las de la página del curso
- Si la persona ya estaba registrada por su cuenta, su registro se queda como estaba y no se marca como de la encuesta
- Las preguntas salen solo si la base dice que ya las guarda (`researchQuestions` en `alumni_survey_options`). La página publicada antes de la migración sigue con Sí o No, y sus registros quedan en Otro y sin etapa
- `submit_alumni_review` pasa a doce parámetros, los tres nuevos al final y opcionales. La llamada de nueve de la página anterior sigue funcionando
- Los registros que ya habían llegado de la encuesta antes de este cambio se quedan en Otro y sin etapa, porque no se les preguntó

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
- `supabase/tests/alumni_reviews_noe_test.sql`, de N1 a N5
- `src/data/alumniReviews/alumniReviews.test.ts` y `src/features/alumniReviews/alumniReviews.test.tsx`
