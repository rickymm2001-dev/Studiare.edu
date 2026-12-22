# Panel del instructor (D1)

Panel para que cada instructor arme y mantenga sus materias sin pasar por el admin. Solo existe en la construcción de pregrado. Las rutas cuelgan de /instructor y el menú lo muestra solo al rol instructor.

## Qué puede hacer

- Materias propias con sus bloques y clases, con enviar a aprobación, esconder, volver a publicar, borrar lo que nunca se ha publicado y cambiar el orden.
- Clase con sus datos, video por la subida de C1 (directo a Bunny), archivos PDF e imagen y cuestionarios.
- Cuestionarios de clase, bloque o materia con cuatro tipos de pregunta, explicación y etiquetas de sesgo.
- Mover una clase o una unidad a cualquier posición de un solo paso, y pasar una clase a otra unidad del mismo curso.
- Mis alumnos con acceso vigente, solo con su alias y su avance, con búsqueda y descarga en CSV.
- Resultados de mis cuestionarios, con intentos, alumnos distintos, promedio y las preguntas que más se fallan. Solo números del grupo, sin nombrar a nadie.
- Mis ventas, con lo cobrado por mes, lo que se descuenta y lo que le toca, y la lista por rango de fechas. Sin datos del comprador.
- Mi página de citas, una dirección https que guarda en su perfil.

## Aprobación antes de publicar

- Un curso, una unidad o una clase que nunca se ha aprobado no se publica al momento. El botón dice Enviar a aprobación, el estado queda en pending y la insignia dice Pendiente de aprobación.
- Mientras espera no lo ve ningún alumno ni visitante. El instructor lo sigue viendo, lo puede editar y lo puede borrar, igual que un borrador.
- El administrador lo aprueba desde su panel de cursos. Aprobar una clase publica también su unidad y su curso si todavía no estaban publicados, y una clase sin precio que no es de muestra sigue pendiente.
- Lo aprobado una vez ya no vuelve a pedir aprobación. Se puede editar, esconder y volver a publicar.
- Lo que se envió y sigue en espera se puede retirar con el botón Retirar de aprobación, y vuelve a borrador. Retirar una unidad regresa también sus clases en espera, y retirar un curso regresa sus unidades y sus clases en espera. Lo publicado o escondido no vuelve a borrador. Vive en instr_set_status con el estado draft (migración 20270122000001_instructor_fixes.sql).
- Con dos o más cosas en borrador, el instructor ve Enviar todo a aprobación. Envía en orden las clases de cada unidad, la unidad y al final el curso, y se detiene en la primera que el servidor rechace, diciendo cuál fue y por qué. Lo escondido no se toca. Vive solo en la pantalla y usa la misma función de siempre.
- Lo que publica un administrador o el dueño queda publicado directo.
- Los cuestionarios se publican sin aprobación.
- La regla vive en la base (migración supabase/migrations/20270110000001_course_approval.sql, con su prueba supabase/tests/course_approval_test.sql). instr_set_status contesta pending cuando lo pedido queda en espera, y un disparador aplica lo mismo a quien escriba directo en las tablas. Las columnas approved_at y approved_by solo las escribe la base.
- Lo que ya estaba publicado o escondido cuando entró la migración cuenta como aprobado.

## Dónde vive cada cosa

- Migración supabase/migrations/20261224000001_instructor_panel.sql. Tabla instructors y funciones instr_* con security definer.
- Prueba SQL supabase/tests/instructor_panel_test.sql, registrada en run.sh.
- Función de borde lesson-file-upload (supabase/functions/lesson-file-upload) con su lógica en _shared/lessonFileUpload.ts.
- Capa de datos src/data/instructor, pantallas src/features/instructor, textos en src/i18n/lanes/panels.ts.
- Migración supabase/migrations/20270121000004_instructor_quiz_results.sql con su prueba supabase/tests/instructor_quiz_results_test.sql. Cierra la lectura de intentos ajenos y agrega instr_quiz_results, instr_quiz_result, instr_earnings_by_month e instr_move_lesson.
- Migración supabase/migrations/20270122000001_instructor_fixes.sql con su prueba supabase/tests/instructor_fixes_test.sql. Redefine quiz_user_can_take (el cuestionario escondido se cierra al alumno), instr_students (el avance cuenta la marca de clase vista) e instr_set_status (retirar de aprobación). Depende de 20270121000009_lesson_seen_marks.sql.
- Los topes de tamaño de los archivos que revisa la pantalla viven en src/data/instructor/fileLimits.ts, y una prueba los compara con los de la función de borde.

## Reglas que cumple

- Las funciones de la base repiten las revisiones de los triggers de protección, porque una función security definer no los dispara. Cada una pide sesión, rol instructor o admin y dispositivo activo.
- Una materia ajena o que no existe contesta igual, como no encontrada, con el código 42501 y el hint not_found.
- El navegador nunca recibe el id de un video ni la ruta de un archivo. La respuesta correcta solo la ve el dueño de la materia, y por la función instr_get_quiz.
- La ruta de un archivo la arma el servidor como clase, uuid y extensión. El tipo se decide por los primeros bytes y no por el nombre. El instructor nunca la escribe.
- Ningún precio, producto ni dueño de materia se toca desde aquí. Eso sigue siendo del admin.
- Los intentos de cuestionario solo se agregan. Con intentos de alumnos no se cambia el tipo de una pregunta ni se borra el cuestionario.
- Esconder un cuestionario publicado que es lo único que sostiene una clase que ya salió de borrador (publicada o escondida) se rechaza con el hint last_content (migración 20261226000001_my_commissions, que redefine instr_set_quiz_status). Es la misma regla que remove_lesson_file aplica al último archivo. Para sacar la clase de la vitrina se esconde la clase.
- Una etiqueta de sesgo propuesta por la IA lleva su leyenda hasta que el instructor la marca como revisada.
- El instructor no lee los intentos de sus alumnos. La regla de la tabla quiz_attempts deja a cada alumno leer los suyos y al administrador lo que ya leía. Al instructor solo le llegan conteos y porcentajes por las funciones instr_quiz_results e instr_quiz_result, que no devuelven el id de ninguna cuenta.
- Los resultados de un cuestionario dicen calibrando mientras lo hayan contestado dentro de tiempo menos de 5 alumnos distintos. En ese estado no hay promedio ni detalle de preguntas. Una pregunta sola también dice calibrando con menos de 5 respuestas calificadas. El umbral lo fija el servidor y la pantalla lo lee de la respuesta.

## Decisiones donde el plan no decía

- Para publicar una clase hace falta un video o archivo, o un cuestionario con preguntas. Un bloque pide una clase publicada o enviada a aprobación, y una materia pide un bloque publicado o enviado a aprobación. Un cuestionario pide al menos una pregunta.
- Lo que ya salió de borrador no vuelve a borrador. Se esconde, y quien ya lo compró lo sigue viendo.
- Solo se borra lo que nunca se ha publicado, sea borrador o pendiente de aprobación. No se borra lo que tenga debajo contenido publicado, un producto a la venta o intentos de alumnos.
- El admin no crea materias, se las crea al instructor. La materia nace como borrador.
- Mis alumnos no incluye el acceso de todos los cursos, porque no es de una materia en particular.
- Mis ventas cuenta solo órdenes pagadas y agrupa los meses en la zona America/Mexico_City.
- Las ventas siguen al dueño actual de la materia. Si el admin reasigna una materia, las órdenes pagadas antes salen en las ventas del dueño nuevo y dejan de salir en las del anterior. Esto no cambia tablas de otros bloques, y queda como pregunta para el dueño del proyecto.
- Subir y quitar archivos pasa por el mismo candado del resto del panel (sesión, segundo factor y dispositivo activo) con el token de quien llama, antes de usar la llave de servicio. La subida rechaza con 413 lo que pasa del tope, por la cabecera o contando al leer.
- Un cuestionario cuenta como contenido de una clase solo si está publicado y tiene preguntas.
- Borrar un borrador con accesos dados a esa clase, bloque o materia se rechaza con el aviso has_access. Los archivos de lo borrado se anotan en lesson_file_cleanup y la función lesson-file-upload los quita del cubo (acción sweep) cuando la pantalla termina un borrado. Si falla, siguen anotados y salen en el próximo sweep, que corre con cualquier borrado de un instructor.
- Cuando un admin escribe en una materia que no es suya queda un renglón instructor_panel_write en la bitácora del panel de cursos. El tipo se suma a la lista de tipos ya existente sin reemplazarla.
- La dirección de la página de citas rechaza dominios con xn--.
- No se ofrece reordenar materias.
- Una clase publicada o enviada a aprobación conserva al menos un archivo, a menos que tenga un cuestionario con preguntas.

## Decisiones de la auditoría del panel

- Los resultados cuentan solo cuestionarios publicados o escondidos, de clases que no están eliminadas, y dejan fuera los intentos del propio instructor y de administradores. El promedio sale de los intentos dentro de tiempo y los tardíos se cuentan aparte.
- En el detalle las preguntas salen de la más fallada a la menos. Después van las que calibran y al final las abiertas, que no tienen porcentaje.
- Lo que le toca al instructor lo calcula el servidor con las mismas funciones que usa el panel del administrador (royalty_report_rows, por medio de instr_royalty_by_month). Ningún porcentaje ni precio vive en el código de la pantalla. La tabla muestra por mes lo cobrado con IVA, el IVA, la base sin IVA, las devoluciones, las comisiones de promotores, la base de regalía, el porcentaje de regalía, la regalía de la plataforma y lo que le toca. Otra línea dice el porcentaje vigente hoy (instr_royalty_now), también a quien no tiene ventas. Solo sale el total, no cómo se reparte. Una línea dice qué tasa de IVA se aplica y desde cuándo. Si no hay ninguna guardada, lo que le toca sale como pendiente.
- Las devoluciones salen en su propia columna en el mes del cobro. La lista de ventas de abajo sigue dejando fuera lo devuelto o en disputa.
- Pasar una clase a otra unidad la deja al final de la unidad nueva. El instructor solo cambia de unidad lo que está en borrador o pendiente de aprobación. Lo que ya se publicó lo cambia de unidad el administrador, para que el alumno no pierda de vista una clase que ya compró. Cambiar la posición dentro de la misma unidad sigue libre.
- Con cambios sin guardar o una subida en curso dentro de una clase abierta no se ofrece cambiarla de unidad, porque eso cerraría el formulario.
- Esconder un curso, una unidad o una clase publicados pide confirmar, porque sale de la vitrina para quien todavía no lo compra.
- Salir de una pantalla del panel con un formulario a medias pide confirmar, una sola vez aunque haya varios formularios abiertos. Cerrar o recargar la pestaña lo pregunta el navegador. Abrir otro panel del tablero o plegar una clase no cuenta como salir.
- Mis alumnos trae la lista completa hasta 2000 renglones y busca y pagina en el navegador. Si hay más, lo avisa. El CSV lleva lo que la búsqueda dejó a la vista, con alias, curso, avance y fecha de acceso. Sin correo ni id de cuenta, y con las celdas protegidas contra fórmulas.
- Dos alumnos del mismo curso con el mismo alias, o sin alias, salen numerados. El número es solo para distinguirlos en esa lista y puede cambiar entre visitas.
- Las etiquetas de sesgo no se muestran en el formulario de preguntas de la construcción de pregrado, porque ahí nada las propone. El código se conserva para los simuladores, y las etiquetas que ya traiga una pregunta se guardan sin cambios.
- Si la pantalla se publica antes que la migración 20270121000004, Resultados y el cambio de unidad dicen que el servidor todavía no tiene esa parte, y Mis ventas muestra la tabla anterior con solo lo cobrado. Nada se rompe.

## Arreglos de la auditoría del 18 de diciembre de 2026

- Subir video. Si la función de borde lesson-video-upload no está publicada (contesta 404 sin código propio), la pantalla ya no pide revisar el internet. Dice que la subida de video todavía no está disponible, deja de ofrecer el selector de archivo en todas las clases de esa visita y muestra los videos de YouTube sin la leyenda de respaldo. Un fallo de red se sigue pudiendo reintentar.
- Las partes de un video ya no se guardan todas con el título de la clase. La pantalla manda el título vacío y el servidor conserva el que la parte ya tuviera.
- Un cuestionario escondido ya no lo empiezan los alumnos. Sale de la clase y de la pantalla de inicio, conserva las calificaciones en Mis calificaciones como cerrado, y quien iba a la mitad de un intento con tiempo lo termina. El instructor y el administrador lo siguen abriendo. Un intento sin tiempo que estaba abierto al esconderlo ya no se puede enviar.
- La descripción de una unidad se captura al crearla y al editarla, con el mismo tope de 4000 caracteres del servidor.
- El avance de Mis alumnos cuenta una clase vista al 90 por ciento o marcada como vista por el alumno, una sola vez por clase y solo en clases con acceso vigente.
- El botón Cuestionarios de la unidad ya no envía el formulario de clase nueva.
- Un archivo toma como nombre el del archivo sin su extensión, y una imagen de más de 8 MB se rechaza antes de subirla (un PDF, 25 MB).
- La transcripción con cambios sin guardar también pide confirmar al salir.
- Si la pantalla se publica antes que la migración 20270122000001, Retirar de aprobación avisa que llega con la actualización del servidor, el avance cuenta solo el video y un cuestionario escondido sigue abierto. El aviso de esconder un cuestionario solo es cierto con la migración aplicada, así que conviene aplicarlas juntas.

## Pendiente

- Verificación en la base real y con una subida real de video y de archivos. Todo se probó con datos simulados y con el CI de SQL.
- El borrado de objetos huérfanos si falla la limpieza en el almacenamiento solo queda en el registro de la función.
- La migración 20270121000004_instructor_quiz_results no está aplicada en la base real. Su prueba SQL corre en el CI.
- La migración 20270122000001_instructor_fixes tampoco está aplicada en la base real. Su prueba SQL solo corre en el CI, no se pudo correr en la máquina donde se escribió.
- En una clase con varios videos la duración se captura para la clase completa y no por parte. Queda como decisión del dueño del proyecto.
- Los archivos de una clase no se pueden renombrar ni reordenar después de subirlos. Hay que quitarlos y subirlos de nuevo.
- Cambiar el video de una clase no reinicia su transcripción.
- La página de citas del instructor y ver el curso como lo ve un alumno no se tocaron en esta tanda.
- El umbral de calibrando cuenta intentos y no alumnos distintos. Con 5 intentos de un solo alumno el promedio del cuestionario sería el de esa persona. Queda como pregunta para el dueño del proyecto si además debe pedir un mínimo de alumnos distintos.
