# Cuestionarios de curso, contrato para D1 y M1

Migración `supabase/migrations/20261217000001_course_quizzes.sql`, prueba `supabase/tests/course_quizzes_test.sql`. Capa de datos del alumno en `src/data/catalog/quizzes.ts`, reproductor en `src/features/quiz/`.

## Tablas

`quizzes`
- Alcance, exactamente uno de `lesson_id`, `block_id` o `subject_id` (check `quizzes_one_scope`)
- `title` de 1 a 160, `status` draft, published o hidden, `time_limit_seconds` null o de 60 a 14400, `position`
- `question_count` lo mantiene un disparador al escribir `quiz_questions`. Nadie lo escribe, ni siquiera el admin por la API
- `legacy_key` única, para M1. Solo la escribe el servidor o el admin
- Lectura. Sin sesión y con sesión se lee lo publicado cuyo alcance se ve. El instructor dueño y el admin leen todo lo suyo
- Escritura. `can_manage_quiz_scope` usa `can_manage_lesson`, `can_manage_block` o `can_manage_subject` de F1. Lo publicado no vuelve a borrador, no se borra y no cambia de alcance, salvo el admin

`quiz_questions`
- `kind` single, multiple, true_false o fill_blank. `prompt`, `options`, `correct`, `explanation`, `position`, `bias_tags`, `legacy_key`
- `options` es una lista de `{"id": "a", "text": "..."}`. Ids de 1 a 20 caracteres en minúsculas, dígitos o guion bajo. De 2 a 10 en single y multiple. Vacía en true_false y fill_blank
- `correct` es una lista de ids de opción. Uno en single, uno o más en multiple. `["true"]` o `["false"]` en true_false. En fill_blank, la lista de respuestas aceptadas, o null si no hay respuesta guardada
- Una fill_blank con `correct` null es una pregunta abierta. Se contesta, no se califica y no cuenta para la nota. Así entran las 17 del sitio viejo
- `bias_tags` es una lista de hasta 8 de `{"tag": "...", "ai_generated": true}`. La IA propone, el instructor corrige y pone `ai_generated` en falso
- Un check (`quiz_question_valid`) rechaza con 23514 cualquier forma que no cumpla esto
- Ningún alumno la lee. Su única política es `quiz_questions_manage` (instructor dueño y admin)

`quiz_attempts`
- Solo se agrega. Un disparador niega update, delete y truncate con 42501. Sin llaves foráneas a propósito
- Lo escribe solo `submit_quiz_attempt`. Guarda `answers`, `results` (por pregunta solo el estado, nunca la correcta), `correct_count`, `graded_count`, `open_count`, `score`, `late`, `elapsed_seconds`, `staff`
- Lectura. El alumno los suyos desde su dispositivo activo, el instructor los de su materia, el admin todos. Para D1, un intento con `staff` verdadero es de quien administra el cuestionario y no de un alumno

`quiz_attempt_starts` (inicio de un intento con tiempo, solo se agrega y la API no la lee)
- Desde 20270209000002 guarda `staff`, si quien lo abrió administraba el cuestionario en ese momento. Los inicios de antes lo tienen en null. Para borrar un borrador, un inicio es del equipo si su intento enviado es staff o si se abrió como staff, y solo el de antes sin enviar se juzga con el rol de hoy

## Funciones

Todas `security definer`, con sesión, dispositivo activo y solo para `authenticated`.

- `lesson_quizzes(clase)` devuelve `{ok, items: [{id, title, scope, time_limit_seconds, question_count, status}]}` con los cuestionarios de la clase, de su bloque y de su materia que esa persona puede abrir. Quien administra los ve todos, también en borrador
- `quiz_for_attempt(cuestionario)` devuelve las preguntas sin `correct` ni `explanation`, más `attempt_id` y `seconds_left` si hay tiempo
- `submit_quiz_attempt(cuestionario, respuestas, intento)` califica y devuelve la nota y por pregunta `status`, `correct` y `explanation`

Respuestas. Un objeto con el id de cada pregunta contestada. El valor es el id de opción (single y true_false con `"true"` o `"false"`), una lista de ids de opción (multiple) o el texto (fill_blank). Lo no contestado puede faltar. Lo mal formado lanza 22023 y no guarda nada.

Razones de fallo (con `ok` falso). `device`, `no_access`, y al enviar también `no_start`, `already_submitted` y `rate_limited`.

## Reglas que conviene saber

- Quién contesta. Cuestionario de clase, `has_access` a esa clase (incluye la clase de muestra). De bloque o de materia, `has_access` a todas las clases que no son borrador de ese bloque o materia, y que haya al menos una. En borrador solo lo abre quien lo administra. Escondido sale de la vitrina y sigue abierto a quien ya tiene acceso
- Nota. Todo o nada por pregunta, también en varias correctas. Completar compara sin mayúsculas, sin espacios de más y sin acentos del español. La nota es el porcentaje de las calificadas, null si no hubo ninguna
- Tiempo. Abrir con `quiz_for_attempt` crea el inicio, o retoma el abierto y vigente. Enviar exige ese `attempt_id`, una sola vez. Pasado el límite más 30 segundos se guarda con `late` y vale cero
- Tope. Más de 20 intentos en 10 minutos al mismo cuestionario devuelven `rate_limited`
- Reintentar siempre se puede, y cada envío devuelve las correctas. Un alumno que quiera verlas puede enviar en blanco
- Un inicio con tiempo que vence sin enviarse queda guardado como intento tardío, sin respuestas y con nota cero, la siguiente vez que esa persona abre el cuestionario. Así abandonar y volver a abrir no regala un intento limpio
- Abrir y enviar toman el mismo candado por persona y cuestionario, para que dos pestañas no abran dos inicios ni se salten el tope. Si el mismo inicio llega dos veces, el segundo recibe already_submitted y no guarda nada
- En completar se compara sin mayúsculas, sin acentos del español, con el Unicode compuesto y sin espacios ni saltos de línea de más. Una respuesta de solo blancos cuenta como sin contestar
- Si el instructor quita una pregunta mientras alguien contesta, el envío ignora las respuestas de esa pregunta y califica el resto
- Cambiar `time_limit_seconds` de un cuestionario publicado afecta a quien lo está contestando. El plazo de un inicio abierto se calcula con el valor vigente al enviar. Conviene cambiarlo cuando nadie lo contesta
- Decisión. Un cuestionario de bloque o de materia pide acceso a todas las clases que no están en borrador. Si la única clase que no es borrador de un bloque es la de muestra, el cuestionario queda abierto a cualquier sesión, porque esa clase ya es gratis. Es a propósito
- Quitar el acceso entre abrir y enviar rechaza el envío con no_access y no guarda nada

## Para D1

- Crear y editar con el cliente normal, contra `quizzes` y `quiz_questions`. Las políticas ya dejan solo a su instructor
- Publicar es poner `status` en published. Esconder, hidden
- No escribir `question_count` ni `legacy_key`

## Para M1

- Cargar con la llave de servicio, poniendo `legacy_key` en cuestionarios y preguntas para repetir la carga sin duplicar
- Las 220 de una correcta van como single, las 32 de verdadero o falso como true_false con `correct` en `["true"]` o `["false"]`, las 12 de varias como multiple y las 17 de completar como fill_blank con `correct` null
- Los ids de opción se arman al cargar, por ejemplo a, b, c y d
