# Panel del instructor (D1)

Panel para que cada instructor arme y mantenga sus materias sin pasar por el admin. Solo existe en la construcción de pregrado. Las rutas cuelgan de /instructor y el menú lo muestra solo al rol instructor.

## Qué puede hacer

- Materias propias con sus bloques y clases, con enviar a aprobación, esconder, volver a publicar, borrar lo que nunca se ha publicado y cambiar el orden.
- Clase con sus datos, video por la subida de C1 (directo a Bunny), archivos PDF e imagen y cuestionarios.
- Cuestionarios de clase, bloque o materia con cuatro tipos de pregunta, explicación y etiquetas de sesgo.
- Mis alumnos con acceso vigente, solo con su alias y su avance.
- Mis ventas, con totales por mes y la lista por rango de fechas. Sin datos del comprador.
- Mi página de citas, una dirección https que guarda en su perfil.

## Aprobación antes de publicar

- Un curso, una unidad o una clase que nunca se ha aprobado no se publica al momento. El botón dice Enviar a aprobación, el estado queda en pending y la insignia dice Pendiente de aprobación.
- Mientras espera no lo ve ningún alumno ni visitante. El instructor lo sigue viendo, lo puede editar y lo puede borrar, igual que un borrador.
- El administrador lo aprueba desde su panel de cursos. Aprobar una clase publica también su unidad y su curso si todavía no estaban publicados, y una clase sin precio que no es de muestra sigue pendiente.
- Lo aprobado una vez ya no vuelve a pedir aprobación. Se puede editar, esconder y volver a publicar.
- Lo que publica un administrador o el dueño queda publicado directo.
- Los cuestionarios se publican sin aprobación.
- La regla vive en la base (migración supabase/migrations/20270110000001_course_approval.sql, con su prueba supabase/tests/course_approval_test.sql). instr_set_status contesta pending cuando lo pedido queda en espera, y un disparador aplica lo mismo a quien escriba directo en las tablas. Las columnas approved_at y approved_by solo las escribe la base.
- Lo que ya estaba publicado o escondido cuando entró la migración cuenta como aprobado.

## Dónde vive cada cosa

- Migración supabase/migrations/20261224000001_instructor_panel.sql. Tabla instructors y funciones instr_* con security definer.
- Prueba SQL supabase/tests/instructor_panel_test.sql, registrada en run.sh.
- Función de borde lesson-file-upload (supabase/functions/lesson-file-upload) con su lógica en _shared/lessonFileUpload.ts.
- Capa de datos src/data/instructor, pantallas src/features/instructor, textos en src/i18n/lanes/panels.ts.

## Reglas que cumple

- Las funciones de la base repiten las revisiones de los triggers de protección, porque una función security definer no los dispara. Cada una pide sesión, rol instructor o admin y dispositivo activo.
- Una materia ajena o que no existe contesta igual, como no encontrada, con el código 42501 y el hint not_found.
- El navegador nunca recibe el id de un video ni la ruta de un archivo. La respuesta correcta solo la ve el dueño de la materia, y por la función instr_get_quiz.
- La ruta de un archivo la arma el servidor como clase, uuid y extensión. El tipo se decide por los primeros bytes y no por el nombre. El instructor nunca la escribe.
- Ningún precio, producto ni dueño de materia se toca desde aquí. Eso sigue siendo del admin.
- Los intentos de cuestionario solo se agregan. Con intentos de alumnos no se cambia el tipo de una pregunta ni se borra el cuestionario.
- Esconder un cuestionario publicado que es lo único que sostiene una clase que ya salió de borrador (publicada o escondida) se rechaza con el hint last_content (migración 20261226000001_my_commissions, que redefine instr_set_quiz_status). Es la misma regla que remove_lesson_file aplica al último archivo. Para sacar la clase de la vitrina se esconde la clase.
- Una etiqueta de sesgo propuesta por la IA lleva su leyenda hasta que el instructor la marca como revisada.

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

## Pendiente

- Verificación en la base real y con una subida real de video y de archivos. Todo se probó con datos simulados y con el CI de SQL.
- El borrado de objetos huérfanos si falla la limpieza en el almacenamiento solo queda en el registro de la función.
