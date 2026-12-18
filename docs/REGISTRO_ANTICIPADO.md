# Registro anticipado de cursos próximos

Pedido de Ricardo para el curso de Investigación. Aparece como un curso más en la portada y en la tienda, con la etiqueta Próximamente, sin precio y sin botón de compra, y con un botón Registro anticipado que ofrece un descuento a quien se registre antes de que abra. El registro es gratis, no se paga nada y no se cobra ni se aplica ningún descuento todavía. Solo se guarda quién se registró, para qué le interesa el curso y la promesa que se le hizo, para escribirle cuando abra.

## Qué se construyó

- **Base de datos.** Migración `supabase/migrations/20270101000001_course_waitlist.sql`, sin editar ninguna anterior y repetible sin daño.
  - `upcoming_courses` guarda los cursos anunciados. La fila de Investigación se siembra con título, descripción corta, 15 por ciento de descuento, 14 días de vigencia y un texto de condiciones (`terms`). El porcentaje, la vigencia y las condiciones viven aquí y en ningún otro lado. Ni el cliente ni los textos escriben esos números ni ninguna condición comercial.
  - `course_waitlist` guarda cada registro (nombre, correo normalizado, interés, y como opcionales etapa, semestre, universidad y especialidad de interés, consentimiento con su hora y la versión del aviso de privacidad, la cuenta si había sesión, el código de invitación con el que llegó y el descuento prometido). Un registro por correo y curso.
  - Las dos tablas, y la de intentos del freno de abuso, están cerradas a la API. Nadie las lee ni las escribe directo. Todo pasa por funciones.
  - `public_upcoming_courses()` y `join_course_waitlist(...)` las ejecutan anónimos y cuentas. La primera lista los cursos próximos y la segunda da el alta. Con la bandera apagada la primera no devuelve nada y la segunda rechaza el alta.
  - `admin_list_waitlist`, `admin_waitlist_counts` y `admin_remove_waitlist_entry` pasan por la compuerta del admin (admin o dueño con dispositivo activo).
- **Pantallas.**
  - Portada. Una tarjeta más debajo del catálogo.
  - Tienda. Una tarjeta más al final de las materias.
  - Página pública `/proximamente/investigacion` con el formulario y, si `terms` trae texto, un bloque de condiciones con ese texto y el porcentaje del servidor. Si `terms` viene vacío no se muestra el bloque. No pide cuenta.
  - Panel de admin, pestaña Registro anticipado dentro de Cursos. Conteos por interés y por etapa, tabla paginada con todos los cursos próximos juntos (columna Curso, también semestre, universidad y especialidad), botón Dar de baja y botón Descargar CSV.
- **Textos** en `src/i18n/lanes/waitlist.ts`.

## Cómo funciona el registro

- Pide nombre, correo y para qué le interesa el curso, con cinco opciones en este orden, para mi tesis, para publicar y crecer mi currículum, para la residencia, por gusto y otro con texto corto. Desde el 15 de diciembre de 2026 pide también la etapa, opcional. El semestre, la universidad y la especialidad de interés no se piden desde el 14 de diciembre. La base las sigue aceptando (semestre de 1 a 12, universidad hasta 120 caracteres, especialidad de lista cerrada con Otra y texto de hasta 80 caracteres) por si se vuelven a pedir. Los textos libres reciben en la base la misma limpieza que el nombre, sin caracteres de control ni de formato invisibles.
- Pide marcar que acepta recibir correos sobre el curso, con liga al aviso de privacidad. Se guarda la versión vigente del aviso, y el servidor rechaza una versión que no tenga la forma de las del repo (por ejemplo 2026-10-22b). No se tocó el texto legal.
- Si la persona tiene sesión, nombre y correo ya van llenos.
- Si llegó por una liga de invitación, se guarda el código con el que llegó. Solo se lee, no se cambia la atribución de nadie.
- Al terminar dice que quedó registrado y no revela si el correo ya estaba registrado. Un mismo correo no se duplica, ni con mayúsculas ni con espacios de más.
- Los datos de la lista no viajan al modelo de IA ni a la analítica.

## Código de descuento por correo (14 de diciembre de 2026)

Pedido de Ricardo. Quien se registra recibe por correo un código de descuento, mientras queden lugares. Sus tres decisiones fueron que el tope de 50 vale para las dos cosas (el correo sale solo a los primeros 50 registros y el código se acaba a los 50 usos), que el código vale solo para Investigación, y que se active todo de una vez.

- **Migración** `supabase/migrations/20270108000001_waitlist_early_code.sql`, repetible y sin editar las anteriores.
  - `upcoming_courses.early_code` es el código que se manda. Nace vacío. Sin código no sale ningún correo y todo sigue como antes.
  - `upcoming_courses.early_code_limit` es a cuántos registros se les manda (50 en Investigación) y `early_codes_sent` cuántos lugares ya se apartaron. El contador solo sube. Una baja no devuelve el lugar.
  - `course_waitlist.early_code_at` guarda cuándo se le apartó el código a cada registro.
  - El alta aparta el lugar y deja el correo en la cola (`email_outbox`, tipo `waitlist_early_code`). La cola no guarda la dirección ni el nombre, solo a qué registro va. Un correo repetido no gasta lugar.
  - Al llenarse el tope, el alta sigue funcionando pero ya no manda código, ese registro guarda oferta en cero y la portada, la tienda y la página dejan de anunciar el descuento.
- **Correo.** Plantilla en `supabase/functions/_shared/email.ts`, con vista previa en `docs/correo-vistas/waitlist_early_code.html`. Dice el código, el porcentaje, que cada cuenta lo usa una vez, que se puede compartir, que deja de servir al llegar al tope de usos y que se podrá usar cuando el curso abra. No lleva el nombre de quien se registró, porque la dirección no está verificada y el correo no debe repetir un texto escrito por un extraño.
- **Envío.** `send-emails` toma el destinatario de estos correos de `waitlist_email_recipients`, una función solo del servidor. `email_recipients` no cambió.
- **Formulario.** Ahora pide solo nombre, correo y motivo de interés, más la casilla de consentimiento. La etapa, el semestre, la universidad y la especialidad ya no se piden (las columnas siguen en la tabla y quedan vacías). Al terminar, si el curso todavía anuncia descuento, avisa que el código llega por correo y que se revise el correo no deseado. No dice si a esa persona le tocó, porque el alta contesta igual siempre.
- **Aviso de privacidad.** Ya describe el registro anticipado (nombre, correo, motivo, código de invitación, huella de red, el correo con el código y la baja) y subió a la versión 2026-12-14. Quien ya había aceptado una versión anterior ve el aviso de que cambió.
- **Lo que el código todavía no hace.** El cupón que le da valor al código se crea cuando Investigación abra, con `admin_create_coupon` (mismo código, el porcentaje del curso, 50 usos en total, uno por cuenta, alcance solo la materia de Investigación). Antes no se puede, porque lo que cubre un cupón se fija al crearlo y la materia todavía no está en el catálogo. Mientras tanto el código no descuenta nada en ninguna compra.

### Cómo se activa, en este orden

Los pasos 2 a 5 cambian la base real o mandan correos, y los coordina la sesión que lleva correo y Supabase.

1. Publicar la app (ya queda hecho con el cambio).
2. Volver a publicar la función `send-emails`, para que conozca la plantilla nueva. Va antes de la migración. Una función vieja se saltaría el correo sin mandarlo.
3. Aplicar la migración `20270108000001_waitlist_early_code.sql`.
4. Poner el código y las condiciones. El código lleva de 4 a 32 caracteres, solo mayúsculas, números y guiones.

```sql
update public.upcoming_courses
   set early_code = 'EL-CODIGO',
       terms = 'Registrarte no cuesta nada y no te obliga a comprar. A los primeros 50 registros les mandamos por correo un código de descuento para el curso de Investigación. Cada cuenta lo puede usar una sola vez, lo puedes compartir con tus amigos y deja de servir cuando se haya usado 50 veces. Se podrá usar cuando el curso abra, y ese día te avisamos por correo.'
 where slug = 'investigacion';
```

5. Prender la bandera `courseWaitlist` (abajo) y tener prendido el envío de correos (`email_delivery`). Con el envío apagado los correos se quedan en la cola y salen cuando se prenda.
6. Al abrir el curso, crear el cupón con ese mismo código.

Para ver cuántos lugares quedan.

```sql
select slug, early_code, early_code_limit, early_codes_sent from public.upcoming_courses;
```

### Estado en la base real (14 de diciembre de 2026)

Ricardo dio su sí para activarlo todo y eligió el código INVESTIGA15. Lo que ya quedó hecho con el conector.

- **Ensayo.** La migración y su prueba completa (C1 a C10) corrieron en la base real dentro de un solo bloque que se deshace al final, sin fallas y sin dejar nada.
- **Migración aplicada.** `waitlist_early_code` quedó registrada. Investigación tiene tope 50, contador en 0, el código `INVESTIGA15` y las condiciones nuevas.
- **Función `send-emails` publicada** (versión 1, sin verificar JWT, como pide la guía). Se subió con el conector como un solo archivo, empaquetado con rolldown desde el commit 207695dd, porque aquí no hay token para la herramienta de despliegue. La próxima publicación con `npm run deploy:supabase` la reemplaza por los archivos de siempre.
- **`project_url` en Vault.** Faltaba, y sin ella el reloj de correos no podía llamar a la función. Se guardó con la sentencia de docs/SUPABASE.md.
- **Comprobado.** La función contesta 401 sin la ficha y 503 con ella, con el mensaje de que falta configuración. No se mandó ningún correo y la cola sigue vacía.

**Prendido el mismo día.** Ricardo puso los secretos de Resend en Supabase, la función pasó a contestar 202 y se prendió la bandera `courseWaitlist` (sumada a las demás, sin reemplazarlas). La portada publicada ya lleva al formulario de `/proximamente/investigacion`, con el 15 % y las condiciones nuevas. `email_delivery` está prendido con los demás tipos de correo en pausa, y `waitlist_early_code` no está en pausa.

Lo que falta.

1. Al abrir el curso, crear el cupón `INVESTIGA15` con `admin_create_coupon`.
2. El aviso de apertura ya está escrito (migración 20270122000004_student_emails, del 18 de diciembre de 2026) y falta aplicarlo. Con la migración aplicada y la página publicada, en Encuestas cada curso próximo tiene el botón Avisar que ya abrió. Dice a cuántas personas les llegaría, pide confirmar y manda un correo por registro, una sola vez. Primero hay que crear el cupón del paso 1, porque sin el cupón vigente el aviso se niega.

**Probado de punta a punta.** Ricardo hizo el primer registro el mismo 14 de diciembre. El correo salió a los 13 segundos, al primer intento, y él confirmó que le llegó con el código. Ese registro ocupa 1 de los 50 lugares.

**Con la encuesta de exalumnos (15 de diciembre de 2026).** El freno pasó de 5 a 60 registros por red y por hora. Ricardo decidió que el código se mande sin límite y que solo sirva 50 veces, así que los dos números quedaron aparte (20270114000001_waitlist_code_uses). `early_code_limit` es a cuántas personas se les manda, hoy vacío, y `early_code_max_uses` cuántos usos anuncia el correo, hoy 50. Lo que arriba dice que el tope de 50 vale para las dos cosas es lo de antes. El panel no edita `early_code_max_uses`, y si cambia el código o el número de usos hay que cambiarlo también en la base. Quien cuenta los usos es el cupón.

### Riesgos que quedan

- El correo del registro no se verifica. Alguien puede registrar direcciones inventadas y gastar los 50 lugares. El freno de abuso deja 5 intentos por red por hora. Desde el 15 de diciembre ya no hay tope de envíos en Investigación, así que eso solo gasta correos.
- Como el código se puede compartir, puede llegar a gente que no se registró. Es lo que Ricardo pidió, y el tope de 50 usos del cupón lo acota.
- La migración no se puede correr en esta computadora (no hay Postgres local). Su prueba es `supabase/tests/waitlist_early_code_test.sql`, corre en GitHub con las demás y ya pasó completa en el ensayo sobre la base real.

## El panel de los próximos cursos (15 de diciembre de 2026)

Migración `supabase/migrations/20270111000004_upcoming_admin.sql`, prueba `supabase/tests/upcoming_admin_test.sql`, cliente en `src/data/admin/upcoming`. Aplicada en la base real (comprobado el 17 de diciembre de 2026 en su registro de migraciones). Los próximos cursos ya no se agregan ni se cambian en el editor SQL. Los comandos de abajo quedan como respaldo.

- `admin_list_upcoming`, `admin_create_upcoming`, `admin_update_upcoming`, `admin_set_upcoming_active` y `admin_remove_upcoming`. Todas pasan por la compuerta del admin y las escrituras dejan renglón en la bitácora.
- **Crear.** El curso nace apagado y al final de la lista. Su slug sale del título, sin acentos, y no cambia aunque el título cambie, porque es la dirección de su página y va en los correos. Si ya existe, aunque sea de un curso eliminado, lleva un número al final.
- **Activar y apagar.** Apagado no sale en la página ni recibe registros. Los que ya tiene se quedan.
- **Eliminar.** Solo lo esconde (`removed_at`). Sus registros se conservan y siguen en la lista del admin.
- **Conteos.** Cada curso trae los suyos por interés y por etapa, con `none` para quien no dijo su etapa. La lista de registros ya se podía pedir de un solo curso con su slug.
- **Código de descuento.** Uno nuevo lleva de 4 a 15 letras o números, sin guiones. Uno que ya estaba guardado se puede dejar como está. Con un código, el descuento va de 1 a 99 por ciento.
- **Tope vacío.** Un código sin tope se le manda a todos los que se registren, y el correo lo dice sin hablar de usos. Antes, sin tope no se mandaba nada. Investigación tiene su tope, así que no cambia.

**La etapa se pregunta otra vez.** El formulario la pide como opcional, con las mismas seis opciones que la base acepta. El aviso de privacidad la menciona entre los datos del registro anticipado desde la versión 2026-12-15.

Para aplicarla, primero se publica `send-emails`, porque la plantilla vieja rechaza un código sin tope, y después la migración, con el sí de Ricardo.

## Antes de prender la bandera

Son requisitos, no sugerencias.

1. **Aviso de privacidad.** Hecho el 14 de diciembre de 2026, versión 2026-12-14 (ver arriba). Falta el visto bueno del abogado, como en el resto del aviso. Lo que decía este punto antes era lo siguiente. Hoy el aviso no describe este tratamiento. Hay que sumarle que se recogen nombre, correo, interés, etapa, semestre, universidad, especialidad de interés, código de invitación y una huella de red de personas que quizá no tienen cuenta, con la finalidad de avisarles del curso y con su plazo de conservación, y subir la versión del aviso. Lo hace Ricardo con el visto bueno del abogado, en `src/i18n/legalDocs.ts` y `PRIVACY_NOTICE_VERSION`. Esta migración y esta rama no los tocan.
2. **Condiciones.** Ricardo decide el texto final y se escribe en `upcoming_courses.terms` (ver abajo). El texto sembrado solo dice que el registro no cuesta y no obliga a comprar, y que al abrir el curso se avisará por correo con el descuento y sus condiciones.
3. **Correo de soporte.** Verificar que `VITE_SUPPORT_EMAIL` esté puesta al publicar. Sin ella la página de baja dice solo que se escriba a soporte, sin dirección.
4. La migración aplicada en la base real, con el sí de Ricardo.

## Cómo prender la bandera

Nace apagada. La migración no escribe en `feature_flags`, así que apagada significa que la clave no existe. Se prende en el editor SQL de Supabase.

```sql
insert into public.platform_settings (key, value)
values ('feature_flags', '{"courseWaitlist": true}'::jsonb)
on conflict (key) do update
  set value = public.platform_settings.value || '{"courseWaitlist": true}'::jsonb;
```

Para apagarla otra vez, el mismo comando con `false`. Con ella apagada las tarjetas desaparecen y el alta se rechaza, pero el admin sigue viendo y exportando los registros que ya existen.

Esto cambia la base real, así que va solo con el sí de Ricardo y después de aplicar la migración.

## Cómo cambiar el porcentaje y la vigencia

```sql
update public.upcoming_courses
   set discount_pct = 25, discount_days = 21
 where slug = 'investigacion';
```

Cada registro conserva la oferta que se le prometió al registrarse. El cambio vale para quien se registre después. Para dejar de ofrecer descuento se pone `discount_pct = 0`, y las pantallas dejan de mencionarlo.

## Cómo cambiar las condiciones

La página muestra exactamente el texto de `terms`, sin agregarle nada. Si queda vacío no se muestra el bloque de condiciones. Las condiciones finales las decide Ricardo.

```sql
update public.upcoming_courses
   set terms = 'Aquí el texto de las condiciones.'
 where slug = 'investigacion';
```

Mientras no exista el cobro con descuento, el texto no debe prometer una mecánica que todavía no existe.

Para ocultar un curso sin borrarlo, `update public.upcoming_courses set is_listed = false where slug = '...';`.

## Cómo anunciar otro curso próximo

No hace falta tocar código. La portada, la tienda, la página `/proximamente/:slug`, el alta, la lista del admin y el CSV salen de las filas de `upcoming_courses`. Se agrega una fila y con la bandera prendida aparece sola, con su tarjeta, su página y sus registros. Las tarjetas muestran hasta 20 cursos, por `sort` y luego por título. Se agregan desde el panel (ver arriba). Este comando queda como respaldo.

```sql
insert into public.upcoming_courses (slug, title, blurb, sort, is_listed, discount_pct, discount_days, terms)
values ('otro-curso', 'Título del curso', 'Descripción corta.', 200, true, 10, 14, 'Texto de condiciones.')
on conflict (slug) do nothing;
```

El `slug` solo lleva minúsculas, números y guiones. La pestaña Registro anticipado del panel de admin lista los registros de todos los cursos juntos, con la columna Curso, y el CSV trae la misma columna.

## Cómo dar de baja a alguien

Cuando alguien pida su baja por correo a soporte, hay dos caminos.

- En el panel de admin, Cursos, Registro anticipado, botón Dar de baja junto a su renglón.
- En el editor SQL, `delete from public.course_waitlist where email_norm = lower(btrim('correo@ejemplo.mx'));`

Es una lista de interés y no un libro contable, así que aquí el borrado es real. Esa persona puede volver a registrarse cuando quiera. Si alguien borra su cuenta de Studiare, su registro hecho con sesión se borra con ella, porque `user_id` es una llave foránea con `on delete cascade` y `delete_my_account` borra la fila de `auth.users`. `delete_my_data`, que conserva la cuenta, quita desde la v5 (20270103000002_delete_my_data_waitlist.sql) los registros de esa cuenta, los hechos con su sesión y los hechos sin sesión con el correo de la cuenta. Un registro hecho sin sesión con otro correo solo sale con la baja que pida su titular.

## Cómo ver los registros

En el panel de admin, o en el editor SQL.

```sql
select c.slug, w.name, w.email_norm, w.interest, w.stage, w.created_at
  from public.course_waitlist w
  join public.upcoming_courses c on c.id = w.upcoming_course_id
 order by w.created_at desc;
```

El botón Descargar CSV arma el archivo en el navegador, con acentos legibles en Excel. Lo que empieza con signo igual, más, menos o arroba lleva un apóstrofo antes, para que Excel no lo corra como fórmula.

## Freno de abuso y su límite

La función de alta está abierta a cualquiera, así que lleva un freno propio.

- La IP sale de `cf-connecting-ip`, que pone Cloudflare y pisa lo que mande el cliente. Si no existe, sale del último salto de `x-forwarded-for`, que agrega el proxy más cercano. El primer salto lo puede escribir el cliente y no cuenta.
- Se agrupa por red, /24 en IPv4 y /48 en IPv6, y de eso se saca el sha256. Nunca se guarda la IP en claro, y cambiar de IP dentro de la misma red no da un cupo nuevo.
- Se rechaza con error 54000 cuando en la última hora ya hay 5 intentos de esa huella o 5000 en total. Un lock de transacción por huella evita que dos altas simultáneas se salten el conteo.
- Los topes están en `platform_settings`, clave `waitlist_limits`, y se cambian así.

```sql
update public.platform_settings
   set value = '{"perIpPerHour": 5, "globalPerHour": 5000}'::jsonb
 where key = 'waitlist_limits';
```

Es un freno y no un captcha. Quien tenga muchas redes evita el tope por huella, y el tope total de 5000 por hora no es un corte barato sino un respaldo contra una inundación. El daño sería llenar la lista con correos inventados, que se limpian con el editor SQL. Las huellas de más de dos días se borran al llegar una alta que termina bien, porque un error deshace todo lo de su transacción. Si llega a hacer falta más protección, va delante de la base (por ejemplo Turnstile) y no dentro.

## Lo que falta

- **Cobro con descuento.** Desde el 14 de diciembre de 2026 el descuento es un código compartido que se vuelve cupón al abrir el curso (ver arriba), y lo que sigue en este punto quedó como historia. Hoy el descuento solo es una promesa guardada. Lo propuesto para cuando abra el curso es ligarlo al correo verificado de la cuenta, de un solo uso, sin sumarse a otras promociones, vigente los días de `discount_days` desde la apertura, y aplicado solo en el servidor al abrir la orden. Nada de eso existe todavía.
- **Envío de correos.** Desde el 14 de diciembre de 2026 existe el correo con el código de descuento (ver arriba). El aviso de apertura se escribió el 18 de diciembre de 2026 (migración 20270122000004_student_emails, plantilla waitlist_course_open y botón Avisar que ya abrió en Encuestas) y sale solo cuando un administrador lo pide y confirma. Abajo van dos borradores anteriores, que ya no describen la mecánica del código.
- **Verificación del correo.** El correo del registro no se verifica. Alguien podría registrar el correo de otra persona. Por eso el descuento tendría que ligarse a una cuenta con correo verificado y no al simple registro.
- **Bitácora de bajas.** Dar de baja no dejaba renglón en la bitácora del panel. Desde la migración 20270122000002_admin_money_attention sí lo deja, sin nombre ni correo.

## Decisiones por confirmar con Ricardo

- El porcentaje y la vigencia sembrados (15 por ciento, pedido de Ricardo, y 14 días) son el punto de partida. Se cambian con el SQL de arriba.
- La descripción corta del curso es sobria y sin promesas. Conviene que Ricardo la revise antes de prender la bandera.
- Las condiciones que ve el público. Son el texto de `terms` y las decide Ricardo. Los borradores de correo de abajo suponen un solo uso, para el correo registrado, sin sumarse a otras promociones y con vigencia en días desde que abra. Nada de eso está en las pantallas ni en el código, y si se quiere decir, se escribe en `terms`.
- La baja se pide escribiendo a soporte. Verificar `VITE_SUPPORT_EMAIL` antes de prender. Si no está puesta al publicar, la página dice solo que se escriba a soporte, sin dirección.
- Si el descuento se podrá usar en cualquier compra del curso o solo en la materia completa.
- Cuánto tiempo se conserva la lista después de abrir el curso.
- Si conviene pedir la etapa como obligatoria. Hoy es opcional.

## Borrador 1. Confirmación de registro

No se envía desde ningún lado. Es para cuando se conecte el envío. Lo que prometen sobre uso único y vigencia tiene que coincidir con lo que Ricardo escriba en `terms`.

**Asunto.** Quedaste en la lista de {{curso}}

> Hola {{nombre}},
>
> Gracias por registrarte. Quedaste en la lista del curso de {{curso}} de Studiare.
>
> No pagaste nada y no tienes que comprar nada. Cuando el curso abra, te escribiremos a este correo para avisarte, y tendrás {{porcentaje}} % de descuento sobre su precio durante {{dias}} días desde la apertura. El descuento es para este correo, se usa una sola vez y no se suma a otras promociones.
>
> Si no fuiste tú o ya no quieres recibir avisos, responde a este correo y te damos de baja.
>
> Equipo Studiare

## Borrador 2. Aviso de apertura con el descuento

**Asunto.** Ya abrió {{curso}}, con tu {{porcentaje}} % de descuento

> Hola {{nombre}},
>
> El curso de {{curso}} ya está abierto. Como te registraste antes de que abriera, tienes {{porcentaje}} % de descuento sobre su precio.
>
> Tu descuento vale {{dias}} días, hasta el {{fecha_limite}}, para este correo y una sola compra. Para usarlo entra con la cuenta que tiene este correo y elige el curso en la tienda.
>
> Entrar a la tienda {{enlace}}
>
> Si ya no quieres recibir avisos, responde a este correo y te damos de baja.
>
> Equipo Studiare
