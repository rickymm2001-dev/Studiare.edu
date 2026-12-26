# Video de las clases con Bunny Stream (C1)

Este documento explica cómo está armado el video, qué configura Ricardo y qué se comprueba el primer día con la cuenta real de Bunny. Todo se construyó contra la documentación de Bunny consultada el 9 de diciembre de 2026, con un Bunny falso en las pruebas. Nada de lo que depende de la cuenta real está verificado todavía. Cada punto sin verificar queda marcado así en este texto.

## 1. Cómo funciona

- El alumno abre una clase. La app llama a la función lesson-playback con el id de la clase y la parte, y manda el token de su sesión
- lesson-playback comprueba el token con Supabase Auth y llama a la función de la base lesson_playback_grant con ese mismo token, no con una llave de servicio. Así auth.uid() de la base es la persona verificada
- lesson_playback_grant revisa tres cosas en orden. Que el dispositivo sea el activo (is_active_device), que la persona tenga acceso vigente (has_access) o administre esa clase (can_manage_lesson), y que la clase tenga video en esa parte
- Solo si las tres pasan, la base devuelve el id del video de Bunny, el correo y un código opaco para la marca de agua. La función arma entonces la dirección del reproductor con token y un vencimiento que cubre la parte completa (sección 7, Vencimiento de la dirección). Esa dirección es lo único que llega al navegador
- Sin acceso, sin dispositivo activo o sin sesión, la respuesta trae solo la razón (no_access, device, no_video o unauthorized). No lleva el id del video ni ninguna dirección. Una clase que no existe contesta igual que una sin acceso, para que nadie adivine ids
- Las clases de muestra gratis (is_free_sample) siguen la misma regla de has_access, así que piden sesión
- Quien administra la clase (instructor dueño y admin) la ve aunque esté en borrador. Su paso no cuenta como progreso
- Si la clase solo tiene youtube_id (plan de respaldo del plan de pregrado, sección 4.1), la función devuelve modo youtube con la bandera fallback, detrás del mismo candado. La dirección es de youtube-nocookie.com. Desde la migración 20270121000009_lesson_seen_marks.sql ese modo también guarda progreso, con los avisos que el marco de YouTube manda a la página (sección 6)
- Con el respaldo con YouTube prendido en el panel, también sale en modo youtube la parte que tiene Bunny y youtube_id (sección 14)

### Por qué una función de la base y no has_access directo

has_access solo está concedida a service_role. Se eligió una función nueva con security definer que usa auth.uid(), concedida solo a authenticated, y no llamar has_access con la llave de servicio y un id que manda la función. Razón. La Edge Function nunca necesita la llave de servicio ni puede equivocarse de usuario, y la revisión del dispositivo activo sale gratis porque viaja el token de la sesión. has_access sigue siendo la única regla de acceso, esta función la llama por dentro.

## 2. Las funciones y quién las llama

- lesson-playback. La llama el reproductor (LessonPlayer). Con verify_jwt activo
- lesson-progress. La llama el reproductor cada 15 segundos de video visto y al pausar, igual con Bunny que con YouTube. Con verify_jwt activo
- lesson-video-upload. La llamará el panel del instructor (D1). Pregunta can_manage_lesson con el token del instructor, y solo entonces crea el video en Bunny. La subida la anota register_lesson_video con la llave de servicio y a nombre de ese instructor, sin tocar el video de la clase (sección 11), y la base vuelve a comprobar que administra la clase. Después devuelve la firma de la subida. Con verify_jwt activo
- lesson-video-status. La llaman el panel del instructor y la herramienta de mudanza del administrador. Pregunta can_manage_lesson con el token de quien la usa, le pregunta a Bunny cómo va cada subida pendiente de esa clase y, si terminó, hace el cambio. También confirma, cancela, regresa al video de Bunny anterior y regresa a YouTube. Quien decide manda de cuál subida habla, y si ya hay otra encima no se toca nada. Con verify_jwt activo. No regresa ids de video
- lesson-video-sweep. La llama el trabajo de Cron videos-pendientes cada 3 minutos, solo si hay algo que revisar (sección 13). Sin verify_jwt. Revisa la ficha video_tick_secret, que vive en Vault, y sin ella contesta 401
- Las cinco leen los secretos de abajo y nada más, y las cuatro contestan sin caché y con CORS limitado al origen de la app

Funciones de la base, todas con el token del usuario y ninguna concedida a anon. lesson_playback_grant, record_lesson_progress, my_lesson_progress y set_lesson_seen a authenticated. lesson_video_limits a authenticated. resume_lesson_video, video_sweep_claim, video_sweep_settle, video_sweep_cleaned, video_tick_ok, register_lesson_video, settle_lesson_video, restore_lesson_video, lesson_video_jobs_read, lesson_watch_percent y lesson_playback_count solo a service_role. Un disparador en lesson_assets impide que authenticated escriba bunny_video_id (el admin y el servidor sí), y un índice único impide que un mismo id de Bunny esté en dos filas. Así un instructor no puede apuntar su clase al video de otra materia. Para YouTube no hay índice único, porque una clase y su muestra pueden compartir video.

Cada entrega concedida por lesson_playback_grant queda en lesson_playback_log, con una fila por usuario, clase y parte cada minuto como mucho para que llamar en bucle no la haga crecer. Es una bitácora que solo se agrega (un disparador bloquea UPDATE, DELETE y TRUNCATE) y que lee solo el admin. También deja rastro el modo YouTube. B2 usa lesson_playback_count(alumno, clase), que no cuenta las entregas al equipo, como evidencia aunque el progreso diga cero.

Alerta por consumo raro (20270120000001_playback_binge_alert.sql, aplicada a la base real el 17 de diciembre de 2026 con el sí de Ricardo). Cada media hora detect_playback_binges lee esa bitácora y deja un aviso playback_binge en admin_alerts cuando una cuenta que no es del equipo pidió en 24 horas el video de 60 por ciento o más de las clases de un mismo curso de 8 clases o más, o 25 clases distintas de un curso. Solo avisa, no suspende ni bloquea, y no toca la puerta del video. Una cuenta no genera otro aviso del mismo curso mientras tenga uno abierto ni en los 7 días que siguen a uno atendido. Los umbrales viven en platform_settings, clave playback_binge_policy, y se cambian sin otra migración (docs/DESPLIEGUE.md trae la consulta). Cuenta videos pedidos, no minutos vistos, así que un alumno que repasa todo el curso antes de un examen también dispara. El administrador lo ve en Avisos, con el curso y la cuenta, y decide.

## 3. Secretos de las Edge Functions

Los pone Ricardo en el panel de Supabase como secretos de las Edge Functions. Nunca van al repo, a un archivo .env del repo ni al chat.

- STUDIARE_BUNNY_LIBRARY_ID. Número de la biblioteca de Bunny Stream
- STUDIARE_BUNNY_API_KEY. Llave de la API de esa biblioteca. Crea videos y firma las subidas. No sale del servidor
- STUDIARE_BUNNY_TOKEN_KEY. La llave de Token authentication de la página Security de la biblioteca. La documentación avisa que su campo dice API key pero no es la llave de la API. Firma las direcciones del reproductor

En el navegador, una sola variable pública y opcional del build.

- VITE_BUNNY_CDN_HOST. El nombre de CDN de la biblioteca, con forma vz-algo.b-cdn.net. Solo abre las miniaturas en la política de seguridad. Si no se pone, no se abren

Cuando falta cualquiera de los tres secretos, lesson-playback contesta not_configured (503) en las clases de Bunny, y lesson-video-upload también. Las clases con YouTube no dependen de Bunny.

## 4. Política de seguridad (CSP)

Con video prendido (vite.config.ts lo prende solo en la construcción de pregrado que trae la dirección de Supabase, porque sin servidor no hay video), la política abre solo esto y nada más. La construcción del ENARM y la que no tiene servidor no nombran a Bunny ni a YouTube.

- frame-src. player.mediadelivery.net (reproductor de Bunny) y www.youtube-nocookie.com (respaldo)
- connect-src. video.bunnycdn.com, para la subida directa del instructor
- img-src. Solo el nombre de CDN que valida bunnyThumbnailOriginOf, y solo si se configuró VITE_BUNNY_CDN_HOST
- script-src no cambia. El puente con el reproductor está escrito en la app y no carga el script de Player.js de Bunny

Aviso para C2. Las miniaturas de Bunny se piden con el id del video. No se usan en la tienda ni en vitrina, porque eso entregaría el id sin acceso. Solo se pueden usar después de que lesson-playback concedió la clase.

## 5. Marca de agua y pantalla completa

- Cuatro puntos con el correo del alumno, que cambian de lugar cada 6 segundos y saltan a otro cuadrante cada vez. Pequeños y de baja opacidad para no tapar el video
- Desde el 17 de diciembre de 2026 la marca muestra solo el correo, por pedido de Ricardo. El servidor sigue mandando el código opaco (los primeros 8 caracteres hexadecimales de SHA-256 de la cadena studiare-wm-v1 seguida del id de la cuenta) y la marca lo usa solo de respaldo si el correo llegara vacío
- Escudo de captura. Con Impr Pant, Win+Shift, Cmd+Shift, Win+Alt, Win+G o Ctrl+Shift+S el reproductor pausa el video y lo tapa con una capa negra unos segundos (src/features/video/useCaptureShield.ts, con sus límites anotados ahí). También se bloquean el clic derecho, el arrastre, la selección, la impresión y la ventana flotante donde el navegador respeta la política
- Vive en el mismo contenedor del marco. La pantalla completa es de ese contenedor, y el marco no recibe permiso de pantalla completa. Si el navegador no deja agrandar un elemento (iPhone), el contenedor se pone fijo sobre toda la ventana con estilos, y Esc sale
- Vigilancia. Cada 2 segundos y al cambiar el contenedor se revisa que la capa exista, tenga al menos tres puntos y esté a la vista. Si alguien la borra o la esconde, el marco se desmonta y aparece un aviso con botón para volver a cargar. No es infalible, solo sube el costo de quitarla

## 6. Progreso

- El reproductor escucha los eventos de Player.js (timeupdate, pause, ended, seeked) y cuenta solo reproducción continua. Un salto en la barra no suma
- Manda segundos nuevos y la posición más lejana. La base los topa con el tiempo real transcurrido (2.5 segundos de video por segundo real, más 5), no deja avisos con menos de 3 segundos de diferencia y nunca baja nada
- La duración que topa lo guardado es la de lesson_assets.duration_seconds, y si falta la de lessons.duration_seconds. Si no hay ninguna, la que cuenta el reproductor, y solo sirve de tope. El porcentaje nunca divide entre una duración que mandó el navegador
- lesson_watch_percent(alumno, clase) da el porcentaje de 0 a 100. Si todas las partes tienen duración en lesson_assets, suma lo visto de cada una topado con la suya. Si no, usa la duración de la clase. Si no hay ninguna devuelve null, que significa desconocido. B2 trata desconocido como no elegible para devolución automática y lo pasa a revisión humana
- Si el acceso termina a media clase, el aviso siguiente contesta no_access y la página quita el video. Ayuda a quien usa la app de buena fe, pero no es un candado. Quien bloquee esos avisos en su navegador sigue viendo lo que ya cargó, hasta donde Bunny lo deje. Con la cuenta real hay que medir cuánto vive una reproducción abierta después de vencer su dirección (sección 7, punto 4)
- El último aviso al cerrar o esconder la pestaña sale con fetch keepalive, con el token de la última sesión conocida. Dos primeros avisos a la vez no chocan, porque el segundo conserva el máximo de cada valor
- Sin probar en SQL, porque no se puede emular la carrera en una sola sesión. El primer aviso se escribe con insert on conflict do update tomando el máximo

### Progreso con el video de respaldo en YouTube

Migración 20270121000009_lesson_seen_marks.sql. No está aplicada a la base real. Pide el sí de Ricardo.

- Antes, con YouTube, lesson-playback contestaba progressTracking en false y lo visto vivía solo en el navegador. Mis cursos, Inicio y el panel del instructor no tenían dato, y lesson_progress estaba vacía
- Ahora el reproductor manda los mismos avisos a lesson-progress. El tiempo sale de los mensajes que el marco de YouTube manda a la página (currentTime, duration y el estado de reproducción), y pasa por el mismo motor que Bunny (src/engines/watchProgress.ts). Solo cuenta reproducción continua. Un salto en la barra, o el salto a un minuto desde los apuntes, no suma
- El navegador puede mentir. Un alumno con las herramientas del navegador puede mandar avisos sin ver nada. Por eso el servidor acota lo que acepta, igual que con Bunny, y eso es todo lo que garantiza
  - El primer aviso de una parte acepta 60 segundos como mucho
  - Cada aviso acepta los segundos reales transcurridos desde el anterior por 2.5, más 5. Así nadie acumula una hora de video en un minuto
  - Dos avisos con menos de 3 segundos de diferencia no suman
  - Lo guardado nunca baja y nunca pasa de la duración de la parte, que sale de lesson_assets.duration_seconds y, si falta, de lessons.duration_seconds. La duración que cuenta el navegador solo sirve de tope cuando no hay ninguna otra
  - Pide dispositivo activo y acceso vigente. Sin eso no guarda nada
- Lo que el límite no impide. Alguien que deja una pestaña mandando avisos durante el tiempo real que dura la clase termina con la clase vista sin haberla visto. No hay forma de distinguirlo desde el servidor con un marco de YouTube, y con Bunny pasa lo mismo. El progreso sirve para que el alumno sepa dónde va, no como prueba de que estudió
- El porcentaje. lesson_watch_percent ahora cuenta las partes con video de YouTube igual que las de Bunny, y sigue sin dividir entre una duración que mandó el navegador. Con duración en lesson_assets o en lessons hay porcentaje. Sin ninguna devuelve null
- Para la pantalla del alumno, y solo para ella, my_lesson_progress completa ese null con la duración que contó el reproductor cuando todas las partes tienen una. Es un dato del navegador, así que no entra a devoluciones ni al panel del instructor
- Devoluciones. La regla del 10 por ciento (course_order_watch_stats) no cambió. Sigue contando solo las partes con video de Bunny, y una orden con clases que solo tienen YouTube sigue pasando a revisión humana. Con 20270202000002_refund_mixed_videos.sql también pasa a revisión la orden que tenga una clase con unas partes en Bunny y otras en YouTube (sección 11). Lo que sí cambia es que lesson_progress ya trae filas de esas clases, así que quien revisa tiene el dato a la vista
- Si la función lesson-playback se publica antes que la migración, el reproductor manda avisos que la base contesta con no_video. El cliente deja de mandar avisos de esa parte hasta la siguiente vez que pide el video, y lo visto sigue guardándose en el dispositivo. No se rompe nada, pero no se guarda progreso en el servidor. El orden correcto es migración primero y función después

### Marcar como vista

- El alumno puede marcar una clase como vista, y quitar la marca, con el botón del encabezado de la clase. Lo pide docs/REPLANTEO_ESTRUCTURA.md para la apertura
- La marca vive en su propia tabla, lesson_seen_marks, con una fila por alumno y clase. No toca lesson_progress. Una clase marcada sigue con los segundos vistos que tenía, así que marcar no cuenta como video visto en la regla de devoluciones ni en ningún otro lado que lea lesson_progress
- La tabla no tiene políticas ni permisos para el navegador. Solo se llega por set_lesson_seen, que pide dispositivo activo y acceso vigente, y por my_lesson_progress, que da a cada quien lo suyo. El equipo (admin e instructor dueño) no deja marcas, igual que no deja progreso
- Quitar la marca borra esa fila. No es una bitácora ni un intento, es una preferencia del alumno
- El panel del instructor (instr_students, clases terminadas) sigue contando solo lo reproducido, al 90 por ciento o más. Una marca a mano no sube ese número

### Cuándo una clase está terminada

- Una sola regla, en src/engines/lessonCompletion.ts. Terminada es vista al 90 por ciento o más, o marcada a mano. El temario de la clase, Mis cursos e Inicio usan esa función. Antes el temario pedía 90 y los otros dos 100
- El 90 es el mismo umbral que ya usaba el panel del instructor. Deja fuera los créditos del final sin dar por vista una clase a medias
- Una clase marcada cuenta completa en el anillo de Mis cursos y en la barra del curso de Inicio
- Lo que ve el alumno es el mayor entre lo que guardó el servidor y lo que guardó su dispositivo (src/features/video/localWatch.ts). Así el avance que ya veía en el temario no retrocede el día que el servidor empieza a contar, y la pantalla sirve sin red. Lo del dispositivo mide hasta dónde llegó la barra, nunca sale del navegador y no cuenta para nada del servidor
- Si el servidor todavía no tiene la migración, my_lesson_progress no existe. La app lo nota una vez, lo recuerda 10 minutos, esconde el botón de marcar y sigue con my_course_lessons y lo guardado en el dispositivo

## 7. Candados de Bunny y lista de comprobación

Se hace en cuanto exista la cuenta y antes de pasar el primer video. Documentación de Bunny consultada el 21 de diciembre de 2026.

Lo que ya hace el código

- La dirección del reproductor sale firmada del servidor, vence cuando termina la parte más un margen y solo se arma después de que la base confirma sesión, dispositivo activo y acceso vigente
- Sin acceso, la respuesta trae solo la razón. El id del video no viaja en la tienda, en el temario ni en los paneles
- La dirección firmada sí lleva el id dentro, porque así funciona el reproductor de Bunny. Por eso hacen falta los candados del panel. Con ellos, el id solo no sirve para nada

Vencimiento de la dirección

- La página no renueva la dirección a media clase. El marco del reproductor es de otro origen, no deja ver un 403 y recargarlo interrumpe. Solo pide otra al cambiar de clase o de parte, o al recargar
- Por eso la dirección vale lo que dura la parte más 30 minutos de margen para pausas, con un piso de 15 minutos y un tope de 6 horas (playbackTtlSeconds en supabase/functions/_shared/video.ts). Si la parte todavía no tiene duración guardada, vale el tope
- Antes eran 5 minutos fijos y una clase larga podía cortarse si Bunny revisa la firma después de abrir el reproductor. Eso sigue sin verificar con la cuenta real (punto 4)
- Lo que limita el reuso de una dirección copiada no es su vida corta sino los candados de abajo. Allowed domains, que solo deja cargar el marco desde el dominio de la app, y que la firma es de un solo video
- El cambio vive en la Edge Function lesson-playback. Se nota hasta volver a publicarla, y no pide migración

Lo que se prende en el panel de Bunny. Los puntos A a F son obligatorios. El token del reproductor solo protege la página del reproductor. Sin ellos, quien tenga el id de un video puede bajarlo directo de la red de Bunny

- A. Embed view token authentication prendido, en Security de la biblioteca. Sin él la firma existe pero nadie la revisa
- B. CDN token authentication prendido, para que tampoco se pidan sueltos playlist.m3u8 ni los segmentos
- C. Allowed domains con el dominio de la app, sin https y sin diagonal. La coincidencia es exacta, así que www va aparte si se usa. Después, Block Direct URL File Access prendido. Con la lista vacía ese candado también tapa las miniaturas
- D. Direct Play apagado
- E. MP4 fallback apagado. Con él prendido existe un archivo entero que se puede bajar
- F. MediaCage Basic prendido. Es gratis, cifra el video y solo funciona con el reproductor incrustado, que es el que usa la app
- G. Codificación estándar, sin JIT encoding. La herramienta espera el estado terminado (4), y con JIT un video se puede quedar en otros estados

Cómo se comprueba

- Abrir una clase con acceso. Se ve
- Copiar la dirección del marco y abrirla en otra pestaña. Debe negarse, porque no viene del dominio de la app
- Cambiarle una letra al token. Debe contestar 403
- Pedir playlist.m3u8 de ese video sin token. Debe contestar 403

Puntos de comprobación con la cuenta real

1. Crear la biblioteca y copiar los tres valores a los secretos de las Edge Functions
2. Firma en el reproductor incrustado con el plan básico. Activar Embed view token authentication en Security. Abrir una dirección armada por lesson-playback y comprobar que carga, y que la misma dirección con el token alterado o vencida da 403. Si el plan básico no acepta firma, queda abierto el plan de respaldo. Se vigila con el origen permitido de la biblioteca (Allowed domains) y se dice así a Ricardo
3. Host del reproductor. La documentación vigente da player.mediadelivery.net. Si el reproductor real usa otro host, hay que cambiar BUNNY_EMBED_HOST en video.ts y la política de seguridad
4. Vencimiento. Con una clase real de más de 10 minutos, abrirla y esperar más de 5 minutos sin darle play, reproducir, pausar 6 minutos, adelantar y seguir hasta el final. No debe cortarse. Comprobar también que recargar la página pide una dirección nueva. Para ver que una vencida da 403 (punto 2) hay que esperar lo que dura la parte más 30 minutos, o firmar una a mano con un vencimiento corto. Anotar hasta cuándo se sigue viendo con los avisos de avance bloqueados
5. Player.js. Comprobar con la clase de prueba que el marco manda ready, play, pause, ended y timeupdate con segundos y duración, y que setCurrentTime funciona para reanudar. Si no los manda en el plan básico, no habrá progreso y B2 no puede usar la regla del 10 por ciento
6. Subida directa. Desde un navegador real, con el panel de D1 o una página de prueba, crear el video con lesson-video-upload y subirlo con TUS al endpoint video.bunnycdn.com. Comprobar que el navegador puede llamar a ese origen (CORS), que Bunny devuelve la ubicación de la subida y el avance por partes, que reanuda tras cortar la red, y que el video aparece en la biblioteca y se codifica
7. Cambio de video. Subir uno a una clase con YouTube y comprobar que la clase sigue en YouTube mientras Bunny procesa, y que cambia sola al terminar
8. Duración. Comprobar que la duración que guarda el cambio (el campo length de la API de Bunny) es la del archivo
9. Pantalla completa en iPhone real y en Android. Comprobar el modo con estilos y que la marca sigue visible
10. Miniaturas. Anotar el nombre de CDN de la biblioteca y ponerlo en VITE_BUNNY_CDN_HOST si se van a usar después del acceso
11. Origen del reproductor sin referrer. Si se restringen dominios en la biblioteca, comprobar que el marco carga con la política de referrer strict-origin-when-cross-origin que usa la app
12. Prueba de las tres respuestas con sesiones reales. Con acceso devuelve la dirección, sin acceso devuelve solo no_access y sin sesión devuelve 401

## 8. Lo que no está verificado contra Bunny real

- Que el plan básico acepte la firma del reproductor incrustado (punto 2)
- La fórmula del token. La documentación principal dice SHA-256 simple de la llave de token, el id del video y el vencimiento sin separadores, y la página del SDK móvil habla de HMAC. Se implementó la primera
- El host del reproductor y que los parámetros autoplay, preload y playsinline sean aceptados junto con la firma
- Que Player.js llegue con ese formato y que Bunny acepte los mensajes que manda la app. El puente propio sigue la especificación de Player.js y la documentación de Bunny, sin cargar su script
- Que Bunny deje seguir una subida cortada con una firma nueva de la misma duración, y que las respuestas HEAD traigan Upload-Offset visible para el navegador. Sin ese encabezado no se puede seguir y la página lo dice
- Que un video a medias se pueda borrar por su API. Si contesta otra cosa, se vuelve a intentar
- CORS del endpoint de subida TUS desde el navegador, y el encabezado de ubicación de la creación. El cliente TUS es propio y mínimo. Si falla, la alternativa es la librería tus-js-client, con el mismo contrato de lesson-video-upload
- Que una reproducción larga, con pausas y saltos, no se corte antes de que venza su dirección (punto 4). El vencimiento ya cubre la parte completa más 30 minutos
- Que los hosts de la política de seguridad sean todos los que usa el reproductor real. Si la consola del navegador reporta algo bloqueado, se suma ese origen con su prueba

## 9. Para los bloques que siguen

- C2, página de clase. Usar LessonPlayer con el id de la clase y, si hay varias partes, el estado de la parte. No pedir el id del video ni armar direcciones. El componente se encarga de cargar, sin acceso, error y la marca
- D1, panel del instructor. Usa requestVideoUpload y uploadVideoDirect de src/data/video/videoUpload.ts y lessonVideoStatus de src/data/video/videoStatus.ts. La duración la guarda el servidor al hacer el cambio, la del video y, si la clase tiene uno solo, también la de la clase
- B2, devoluciones. Usar lesson_watch_percent y lesson_playback_count con service_role. Un porcentaje null cuenta como desconocido y no como cero

## 10. Archivos de las clases, PDF e imágenes (C2)

Los PDF y las imágenes de cada clase viven en el bucket privado lesson-files de Storage. Se entregan con el mismo criterio que el video, la base decide y una función firma corto.

- El bucket no tiene ninguna política en storage.objects. Con sesión nadie lee ni escribe sus objetos por la API de Storage. Una política de lectura dejaría al alumno pedir direcciones firmadas con la vida que quisiera (createSignedUrl solo pide leer el objeto), y una dirección de años sobreviviría a un reembolso
- lesson_materials(clase) da la lista de archivos de la clase con id, tipo, parte y título. No trae la ruta. Pide sesión, dispositivo activo y has_access (o administrar la clase)
- lesson_file_grant(recurso) es la puerta de cada archivo. Con las mismas revisiones devuelve la ruta del objeto, su tipo y su título, y solo la llama la Edge Function lesson-file con el token del alumno, nunca el navegador. Cada entrega queda en lesson_file_log (solo se agrega, una fila por usuario y recurso cada minuto como mucho). B2 la usa como evidencia con lesson_file_count, que solo ejecuta el servidor
- lesson-file recibe { asset } con verify_jwt activo, llama a lesson_file_grant con el token del alumno y, si da ok, firma con la llave de servicio de Supabase una dirección de 60 segundos con el nombre de descarga armado del título. Contesta { url } y nunca la ruta. Sin acceso contesta solo la razón (no_access, device, unauthorized) y not_configured si falta la configuración. No usa secretos nuevos
- El cliente (src/data/catalog/lessonMaterials.ts) baja con downloadLessonFile(cloud, id del recurso). Solo acepta una dirección https del mismo proyecto bajo /storage/v1/object/sign/lesson-files/ y la baja enseguida
- La ruta de un archivo (lesson_assets.storage_path) solo la escribe el servidor o el admin. Un disparador impide que un instructor la escriba, para que no apunte su recurso al archivo de otra materia. La subida de archivos del instructor (D1) irá por una función del servidor que arma la ruta <lesson_id>/<uuid>.<ext> con la llave de servicio
- Plan de despliegue. lesson-file es una Edge Function nueva y debe incluirse en el plan de despliegue de pregrado (A2), junto con lesson-playback, lesson-progress, lesson-video-upload y create-course-checkout. Sin verificar contra un proyecto real: la forma de la respuesta del endpoint de firma de Storage (signedURL relativa) y que el parámetro download fuerce la descarga con ese nombre

## 11. Cambiar un video sin dejar la clase vacía

Migración 20270202000001_video_swap_when_ready.sql y función lesson-video-status, las dos en el plan deploy/video.json. Sin aplicar ni publicar. Piden el sí de Ricardo.

- La página pregunta primero. Mientras el servidor no conteste con la lista de subidas, que solo existe con la migración y la función puestas, no deja subir ni cambiar video y lo dice. En la base de antes una subida le quitaba a la clase el video que tenía
- Al subir, register_lesson_video anota la subida en lesson_video_jobs y no toca lesson_assets. Los alumnos siguen con el video de antes
- lesson-video-status le pregunta a Bunny. Solo cuando contesta terminado, settle_lesson_video cambia el id y la duración en una sola transacción. No hay un momento en que la clase se quede sin video
- La duración que midió Bunny se compara con la que tenía la clase. Se perdona minuto y medio, o el 3 por ciento si es más, porque muchas guardadas están redondeadas al minuto. Si no cuadra, el cambio espera a que una persona lo confirme. Si Bunny no dice cuánto dura, no entra ni con un sí
- Regresar es un paso por clase. youtube_id nunca se borra, así que YouTube siempre queda a un botón, sin importar cuántos videos de Bunny hubo en medio. Lo que se ofrece sale del video que se ve hoy y no de la última subida
- Regresar a un video de Bunny le pregunta primero a Bunny si todavía lo tiene. Si alguien lo borró, no se cambia nada. Volver a poner uno que se regresó no pide subirlo otra vez
- Cancelar, confirmar o regresar lleva el número de la subida que la persona vio. Si otra persona subió algo a esa parte mientras tanto, contesta que cambió y enseña lo de ahora
- Si Bunny contesta que no encuentra un video se ve como fallido, pero no se guarda así. Un número de biblioteca mal puesto daría la misma respuesta con todos, y al corregirlo se recuperan
- La duración de la clase cambia junto con el video si la clase tiene uno solo. Con varios la revisa quien la administra. Con 20270209000002_instructor_panel_closing.sql (Ricardo lo decidió) es la suma de todas las partes cuando cada una tiene su duración, hasta 600 minutos, y si a alguna le falta la sigue poniendo quien la administra
- Con esa misma migración, poner el video nuevo o regresar al anterior deja la transcripción de esa parte en borrador, sin corregir y con un aviso en el editor, porque sus tiempos son del otro video. Publicarla o guardar la corrección quita el aviso
- Devoluciones. Una clase con partes en Bunny y en YouTube no se mide. La migración 20270202000002_refund_mixed_videos.sql, con su plan deploy/video-refunds.json, la manda a que la revise una persona. Va antes de pasar el primer video
- Con la página cerrada pregunta el servidor (sección 13). Bunny también puede avisar por su cuenta (webhook). No se usó, para no abrir una función pública ni sumar otro secreto
- En una clase que ya abrió un alumno, el reproductor sigue con el video que cargó. El cambio se nota la siguiente vez que pide la dirección, al cambiar de clase o de parte, o al recargar

## 12. La mudanza de los videos de YouTube a Bunny

En Administración, Cursos y precios, Pasar los videos a Bunny (src/features/admin/videos). Es una pantalla y no un script, para que ninguna llave salga del servidor.

- Se elige la lista VIDEOS-PARA-BUNNY.csv y después los archivos originales, todos juntos. La lista relaciona el título de YouTube, que es el nombre con que YouTube Studio baja el archivo, con su clase. Se lee en el navegador, no se sube y no va en este repositorio
- Solo se liga lo que coincide sin duda (src/engines/videoMatch.ts). Lo demás se elige a mano en su renglón
- Sube de uno en uno, directo del navegador a Bunny. Cada archivo se reintenta una vez y, si no sube, sigue con los demás
- Lo que ya subió completo no se pierde al cerrar la página, y se pone solo. Lo que iba a medias sigue donde iba si se elige el mismo archivo antes de 6 horas. Al volver a abrirla se ve en qué va cada uno
- Bunny sí puede traer un video desde una dirección (POST /library/{id}/videos/fetch). No se usó. Pide la dirección pública de un archivo, no contesta el id del video que crea, y una página de YouTube no es un archivo. Los enlaces de Drive con permiso o que vencen pueden fallar
- Marca las clases que guardan una duración de más de 4 horas y las pone en Necesitan que los revises. Se corrigen antes de pasar su video
- Las clases con varias partes se pasan completas el mismo día. Mientras tengan unas en Bunny y otras en YouTube, sus devoluciones las revisa una persona
- Los videos que una clase comparte con su muestra se suben dos veces, una por clase, porque un id de Bunny pertenece a una sola clase

## 13. La subida de principio a fin

Migración 20270207000001_video_sweep.sql y función lesson-video-sweep, con lesson-video-status y lesson-video-upload, en el plan deploy/video-sweep.json. Sin aplicar ni publicar. Piden el sí de Ricardo. Primero va la migración. La página y las tres funciones pueden ir después en cualquier orden. Una página de antes no manda el nombre ni el tamaño del archivo, y su subida se acepta sin revisar el tope.

- El video entra solo. Cada 3 minutos Cron revisa si hay subidas abiertas de los últimos 7 días y solo entonces llama a lesson-video-sweep. La función le pregunta a Bunny y decide con settlementOf, la misma regla del panel. Una duración que no cuadra espera a una persona, y una falla queda como fallida
- Una subida cortada se sigue. El navegador guarda en localStorage de cuál subida se trata, la dirección en Bunny, el nombre, el tamaño y la fecha del archivo, y cuánto lleva (src/data/video/uploadMemory.ts). No guarda la firma ni el id del video. Al elegir el mismo archivo, el servidor revisa el permiso, vuelve a firmar y la página manda solo lo que falta
- El plazo son 6 horas desde que empezó. Bunny no lo alarga con otra firma. Pasado el plazo, la página lo dice y se empieza de cero
- Lo que queda suelto se limpia solo. Una subida cancelada o fallida que nunca llegó completa se borra en Bunny. Antes de borrar se le pregunta a Bunny y a la base. Un video completo, o uno que alguna clase usa o usó, nunca se borra solo. Si se borra una clase en borrador con una subida a medias, se pierde el registro y ese resto se quita a mano en Bunny
- El tope y los tipos viven en platform_settings, clave lesson_video_policy. Empieza en 10 GB con mp4, m4v, mov, mkv, webm y avi. La página revisa antes de subir y el servidor antes de crear el video. El tamaño lo dice el navegador, así que quien modifique la página puede mentir, pero solo quien administra una clase puede subir
- Con 10 GB hacen falta unos 4 megabits por segundo de subida para terminar dentro de las 6 horas

## 14. Volver a YouTube sin tocar las clases

Escrito el 25 de diciembre de 2026, con la migración 20270209000004_video_youtube_fallback.sql. La prueba gratis de Bunny termina el 1 de enero de 2027. Si Bunny falla o se queda sin saldo, las clases que ya pasaron a Bunny dejarían de verse, aunque su youtube_id siga guardado.

- El administrador lo prende en Funciones y reglas, regla Respaldo de video con YouTube. Es la clave video_force_youtube de platform_settings, con un solo campo, enabled. Nace apagada y sin fila
- Prendida, lesson_playback_grant entrega desde YouTube cada parte que tenga youtube_id, sin mandar el id de Bunny. La parte que solo tiene Bunny sigue en Bunny, porque no hay a dónde mandarla. Apagada, todo vuelve a Bunny
- Lo que no cambia. Las revisiones de sesión, dispositivo activo, cuenta suspendida y acceso van igual y antes de leer la regla. lesson-playback ya atendía el modo youtube, así que no hay que volver a publicarla. lesson_assets no se toca
- Lo que se pierde mientras está prendida. La dirección de YouTube no vence ni está atada al dominio de Studiare, así que quien la copie puede ver ese video fuera de la plataforma. La marca de agua de la página sigue encima del reproductor. Por eso el panel lo explica a la vista y pide una confirmación aparte al prenderla
- Prenderla o apagarla deja un renglón setting_updated en la bitácora, con el sí o no de antes y de después. La bitácora de entregas (lesson_playback_log) anota youtube en cada entrega que salió así
- Quien ya tenía una clase abierta sigue con el reproductor que cargó. El cambio se nota al cambiar de clase o de parte, o al recargar
- El panel Pasar los videos a Bunny (sección 12) no mira la regla. admin_video_moves sigue diciendo En Bunny en cada parte con bunny_video_id, y la cuenta de cuántas van en Bunny no baja, aunque mientras la regla esté prendida esas partes se vean desde YouTube. Lo que de verdad se entregó está en lesson_playback_log. Se dejó así para no redefinir admin_video_moves por un estado que dura lo que dura la falla, y la ayuda de la regla en Funciones y reglas lo avisa
- Devoluciones. Lo que el alumno ve desde YouTube se guarda en lesson_progress igual que con Bunny (sección 6), y la regla del 10 por ciento lo cuenta, porque la parte sigue teniendo su video de Bunny. Las dos mediciones salen del navegador. Quien revisa una devolución ve en lesson_playback_log que esas entregas fueron por YouTube
- Su prueba es supabase/tests/video_youtube_fallback_test.sql
