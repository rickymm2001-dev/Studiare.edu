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

- Pide nombre, correo y para qué le interesa el curso, con cinco opciones en este orden, para mi tesis, para publicar y crecer mi currículum, para la residencia, por gusto y otro con texto corto. Opcionales son la etapa, el semestre (1 a 12), la universidad (texto libre hasta 120 caracteres) y la especialidad de interés (lista cerrada con Otra y texto corto de hasta 80 caracteres). Los textos libres reciben en la base la misma limpieza que el nombre, sin caracteres de control ni de formato invisibles.
- Pide marcar que acepta recibir correos sobre el curso, con liga al aviso de privacidad. Se guarda la versión vigente del aviso, y el servidor rechaza una versión que no tenga la forma de las del repo (por ejemplo 2026-10-22b). No se tocó el texto legal.
- Si la persona tiene sesión, nombre y correo ya van llenos.
- Si llegó por una liga de invitación, se guarda el código con el que llegó. Solo se lee, no se cambia la atribución de nadie.
- Al terminar dice que quedó registrado y no revela si el correo ya estaba registrado. Un mismo correo no se duplica, ni con mayúsculas ni con espacios de más.
- Los datos de la lista no viajan al modelo de IA ni a la analítica.

## Antes de prender la bandera

Son requisitos, no sugerencias.

1. **Aviso de privacidad.** Hoy el aviso no describe este tratamiento. Hay que sumarle que se recogen nombre, correo, interés, etapa, semestre, universidad, especialidad de interés, código de invitación y una huella de red de personas que quizá no tienen cuenta, con la finalidad de avisarles del curso y con su plazo de conservación, y subir la versión del aviso. Lo hace Ricardo con el visto bueno del abogado, en `src/i18n/legalDocs.ts` y `PRIVACY_NOTICE_VERSION`. Esta migración y esta rama no los tocan.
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

No hace falta tocar código. La portada, la tienda, la página `/proximamente/:slug`, el alta, la lista del admin y el CSV salen de las filas de `upcoming_courses`. Se agrega una fila y con la bandera prendida aparece sola, con su tarjeta, su página y sus registros. Las tarjetas muestran hasta 20 cursos, por `sort` y luego por título. No hay un editor de cursos próximos. Se agrega desde el editor SQL.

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

- **Cobro con descuento.** Hoy el descuento solo es una promesa guardada. Lo propuesto para cuando abra el curso es ligarlo al correo verificado de la cuenta, de un solo uso, sin sumarse a otras promociones, vigente los días de `discount_days` desde la apertura, y aplicado solo en el servidor al abrir la orden. Nada de eso existe todavía.
- **Envío de correos.** No se envía ninguno ni hay proveedor conectado. Abajo van dos borradores.
- **Verificación del correo.** El correo del registro no se verifica. Alguien podría registrar el correo de otra persona. Por eso el descuento tendría que ligarse a una cuenta con correo verificado y no al simple registro.
- **Bitácora de bajas.** Dar de baja no deja renglón en la bitácora del panel, porque el check de `admin_course_actions` tiene una lista cerrada de acciones. Registrarlas sí es posible con una migración nueva que reemplace ese check. Queda pendiente.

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
