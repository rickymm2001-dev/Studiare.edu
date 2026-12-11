# Instructores, reseñas y Mis compras (etapa 4)

Resumen para Ricardo. Las tres piezas están listas en código y apagadas. Nada se aplicó a la base real ni se publicó.

## Qué hace cada pieza

### Mis compras
- Pantalla nueva en `/cuenta/compras`, enlazada desde el menú de la cuenta.
- Lista las compras del alumno con fecha, qué compró, monto, forma de pago (tarjeta, OXXO o SPEI) y estado (pagada, pendiente, devuelta, cancelada y demás).
- Si una compra tiene solicitud de devolución, o todavía se puede pedir, lleva un enlace a la sección de devoluciones que va debajo de la lista.
- Usa la función `my_orders()` que ya existe en la base. No necesita migración.
- Con la bandera `courseCart` prendida suma las compras con carrito (`my_checkouts()`). Si esa función todavía no está en la base, la pantalla no muestra nada ni avisa de error.
- Los montos salen tal como los da el servidor. No hay precios en el código.

### Reseñas en la ficha del curso
- Ya existían el promedio, el conteo, la lista y el formulario para quien tiene acceso, detrás de la bandera `courseReviews`.
- Se completó lo que faltaba. Si la materia no tiene reseñas y el alumno no puede dejar una, la pestaña ahora lo dice en lugar de quedar vacía. Un fallo de lectura ofrece reintentar.
- Con la bandera apagada la pestaña no aparece.

### Perfil público del instructor
- Página pública `/instructores/:slug` con foto, nombre, una línea, semblanza y sus cursos con enlace a cada ficha.
- Sección Instructores en la portada, con foto, nombre y enlace. Se descarga aparte y no pesa en el JavaScript inicial. Si no hay perfiles publicados no se pinta.
- Pestaña Instructor en la ficha del curso, con enlace al perfil.
- El instructor edita su perfil en su panel (pestaña Mi perfil público). Cada cambio de texto, de dirección o de foto regresa el perfil a revisión.
- El administrador publica o despublica desde el panel de cursos (pestaña Perfiles de instructores). Cada cambio queda en la bitácora del panel.
- Todo está detrás de la bandera nueva `instructorProfiles`, solo pregrado y apagada en los tres ambientes.

## Decisiones

- La foto reutiliza el recortador de la foto de perfil (256 por 256, JPEG, máximo 400 KB). Va a un depósito nuevo y público llamado `instructor-photos`, porque la portada la ve cualquiera.
- La carpeta de la foto es un número al azar que cambia en cada foto nueva, no el id del usuario. Así nadie puede deducir la ruta de un usuario y una foto nueva nunca reemplaza a una ya publicada sin revisión.
- No se aceptan direcciones externas para la foto. El cliente solo arma la dirección a partir de una ruta con la forma esperada.
- Solo cuentan como instructores públicos los usuarios con rol instructor, admin u owner. Si pierden el rol, su perfil deja de verse.

## Riesgos abiertos

- El SQL no se pudo correr en local. Solo lo valida la integración continua de GitHub. Hay que revisar el resultado de `instructor_profiles_test.sql` y de `function_grants_test.sql` cuando corra.
- Una foto vieja que ya se compartió sigue accesible por su dirección pública, aunque el instructor la cambie, porque el archivo anterior no se borra.
- Si se borra una cuenta, su foto puede quedar huérfana en el depósito, igual que pasa con los avatares.
- La pestaña Instructor y la sección de la portada asumen un instructor por materia (el dueño de la materia).
- Mis compras muestra el estado tal como llega. Si el servidor agrega un estado nuevo, se verá con su nombre interno hasta que se agregue su texto.
- Prettier reformateó por error cinco archivos de `src/data/instructor` (api, fakeApi, instructorApi, su prueba y schemas). Solo cambió el formato, no la lógica. Conviene revertirlos al unir.

## Lo que necesita tu sí

- Aplicar la migración `supabase/migrations/20270103000005_instructor_profiles.sql` a la base real.
- Prender las banderas `instructorProfiles`, `courseReviews` y `courseCart` en cada ambiente.
- Publicar la app.

La migración ya está registrada en `deploy/a2.json` y en las pruebas de despliegue, después de la del carrito y antes de la del examen parcial.
