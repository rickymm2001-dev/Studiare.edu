# Registro anticipado de cursos próximos

Pedido de Ricardo para el curso de Investigación. Aparece como un curso más en la portada y en la tienda, con la etiqueta Próximamente, sin precio y sin botón de compra, y con un botón Registro anticipado que ofrece un descuento a quien se registre antes de que abra. El registro es gratis, no se paga nada y no se cobra ni se aplica ningún descuento todavía. Solo se guarda quién se registró, para qué le interesa el curso y la promesa que se le hizo, para escribirle cuando abra.

## Qué se construyó

- **Base de datos.** Migración `supabase/migrations/20270101000001_course_waitlist.sql`, sin editar ninguna anterior y repetible sin daño.
  - `upcoming_courses` guarda los cursos anunciados. La fila de Investigación se siembra con título, descripción corta, 15 por ciento de descuento y 14 días de vigencia. El porcentaje y la vigencia viven aquí y en ningún otro lado. Ni el cliente ni los textos escriben esos números.
  - `course_waitlist` guarda cada registro (nombre, correo normalizado, interés, y como opcionales etapa, semestre, universidad y especialidad de interés, consentimiento con su hora y la versión del aviso de privacidad, la cuenta si había sesión, el código de invitación con el que llegó y el descuento prometido). Un registro por correo y curso.
  - Las dos tablas, y la de intentos del freno de abuso, están cerradas a la API. Nadie las lee ni las escribe directo. Todo pasa por funciones.
  - `public_upcoming_courses()` y `join_course_waitlist(...)` las ejecutan anónimos y cuentas. La primera lista los cursos próximos y la segunda da el alta. Con la bandera apagada la primera no devuelve nada y la segunda rechaza el alta.
  - `admin_list_waitlist`, `admin_waitlist_counts` y `admin_remove_waitlist_entry` pasan por la compuerta del admin (admin o dueño con dispositivo activo).
- **Pantallas.**
  - Portada. Una tarjeta más debajo del catálogo.
  - Tienda. Una tarjeta más al final de las materias.
  - Página pública `/proximamente/investigacion` con las condiciones del descuento y el formulario. No pide cuenta.
  - Panel de admin, pestaña Registro anticipado dentro de Cursos. Conteos por interés y por etapa, tabla paginada, botón Dar de baja y botón Descargar CSV.
- **Textos** en `src/i18n/lanes/waitlist.ts`.

## Cómo funciona el registro

- Pide nombre, correo y para qué le interesa el curso (para mi tesis, para publicar y crecer mi currículum, para la residencia, por gusto u otro con texto corto). Opcionales son la etapa, el semestre (1 a 12), la universidad (texto libre hasta 120 caracteres) y la especialidad de interés (lista cerrada con Otra y texto corto). Las cinco opciones de interés y los tres campos opcionales los aprobó Ricardo el 2026-12-10.
- Pide marcar que acepta recibir correos sobre el curso, con liga al aviso de privacidad. Se guarda la versión vigente del aviso. No se tocó el texto legal.
- Si la persona tiene sesión, nombre y correo ya van llenos.
- Si llegó por una liga de invitación, se guarda el código con el que llegó. Solo se lee, no se cambia la atribución de nadie.
- Al terminar dice Listo y no revela si el correo ya estaba registrado. Un mismo correo no se duplica, ni con mayúsculas ni con espacios de más.
- Los datos de la lista no viajan al modelo de IA ni a la analítica.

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

Para ocultar un curso sin borrarlo, `update public.upcoming_courses set is_listed = false where slug = '...';`.

Para anunciar otro curso próximo se agrega una fila en `upcoming_courses` con su `slug`, título, descripción, porcentaje y días.

## Cómo dar de baja a alguien

Cuando alguien pida su baja por correo a soporte, hay dos caminos.

- En el panel de admin, Cursos, Registro anticipado, botón Dar de baja junto a su renglón.
- En el editor SQL, `delete from public.course_waitlist where email_norm = lower(btrim('correo@ejemplo.mx'));`

Es una lista de interés y no un libro contable, así que aquí el borrado es real. Esa persona puede volver a registrarse cuando quiera. Si alguien borra su cuenta de Studiare, su registro de la lista se queda, sin la liga a la cuenta, hasta que pida su baja.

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

La función de alta está abierta a cualquiera, así que lleva un freno propio. Guarda una huella (sha256 del primer valor de `x-forwarded-for`, nunca la IP) y rechaza con error 54000 si en la última hora hay más de 5 altas de esa huella o más de 200 en total. Los topes están en `platform_settings`, clave `waitlist_limits`, y se cambian así.

```sql
update public.platform_settings
   set value = '{"perIpPerHour": 5, "globalPerHour": 200}'::jsonb
 where key = 'waitlist_limits';
```

Es un freno y no un captcha. Quien cambie de IP o falsee la cabecera evita el tope por huella. El tope total acota el daño, que sería llenar la lista con correos inventados, y esos se limpian con el editor SQL. Las huellas de más de dos días se borran solas. Si llega a hacer falta más protección, va delante de la base (por ejemplo Turnstile) y no dentro.

## Lo que falta

- **Cobro con descuento.** Hoy el descuento solo es una promesa guardada. Lo propuesto para cuando abra el curso es ligarlo al correo verificado de la cuenta, de un solo uso, sin sumarse a otras promociones, vigente los días de `discount_days` desde la apertura, y aplicado solo en el servidor al abrir la orden. Nada de eso existe todavía.
- **Envío de correos.** No se envía ninguno ni hay proveedor conectado. Abajo van dos borradores.
- **Verificación del correo.** El correo del registro no se verifica. Alguien podría registrar el correo de otra persona. Por eso el descuento tendría que ligarse a una cuenta con correo verificado y no al simple registro.
- **Bitácora de bajas.** Dar de baja no deja renglón en la bitácora del panel, porque su lista de acciones es cerrada y habría que editar una migración anterior.

## Decisiones por confirmar con Ricardo

- El porcentaje y la vigencia sembrados (15 por ciento, pedido de Ricardo el 2026-12-10, y 14 días) son el punto de partida. Se cambian con el SQL de arriba.
- La descripción corta del curso es sobria y sin promesas. Conviene que Ricardo la revise antes de prender la bandera.
- Las condiciones que ve el público. Gratis, sin obligación de comprar, un solo uso, para el correo registrado, sin sumarse a otras promociones y con la vigencia en días desde que abra. Si alguna no es lo que quiere, se ajusta antes de prender.
- La baja se pide escribiendo a soporte. Si la variable `VITE_SUPPORT_EMAIL` no está puesta al publicar, la página dice solo que se escriba a soporte, sin dirección.
- Si el descuento se podrá usar en cualquier compra del curso o solo en la materia completa.
- Cuánto tiempo se conserva la lista después de abrir el curso.
- Si conviene pedir la etapa como obligatoria. Hoy es opcional.

## Borrador 1. Confirmación de registro

No se envía desde ningún lado. Es para cuando se conecte el envío.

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
