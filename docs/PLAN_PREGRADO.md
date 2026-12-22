# Plan Studiare pregrado, la app que reemplaza a studiare.mx

Versión 3. Fecha 2026-12-08. Base `origin/main` en el commit `9c6e34dd` (2026-10-29). Plan de diseño, sin código.

Fuentes. Las decisiones de Ricardo de la entrevista del 2026-12-08, `RESUMEN-PARA-PACO.md`, `INVESTIGACION-PROTECCION-VIDEO.md`, `ACOPLAMIENTO-ENARM.md` y `MATRIZ-FUNCIONES.md` (esta carpeta), y la copia de lectura `Studiare-ENARM-pregrado-lectura`, que está en ese commit y solo se leyó. Cada afirmación sobre el código lleva su ruta y línea.

Cómo leer las rutas
- `legacy/` es la carpeta Studiare-legacy
- Lo demás es del repo en `9c6e34dd`

La idea, en una línea. Studiare deja de ser un sitio de cursos con cobro a mano y pasa a ser una app que vende, cobra, activa y además sirve para estudiar, para pregrado en ciencias básicas, abierta el 11 de enero de 2027.

---

## 1. Resumen y veredicto de factibilidad

**Qué se abre el 11 de enero.** Una tienda en tres niveles (materia, bloque y clase), pago único con Stripe (tarjeta, OXXO y SPEI), acceso inmediato por 12 meses, clases en video privado con marca de agua, cuestionarios, apuntes y repaso, los 236 alumnos migrados con sus compras, y paneles de alumno, instructor y administrador. Los enlaces de promotor registran desde el primer día. Plus y Pro quedan listos y escondidos si no hay precios el 22 de diciembre. La IA y Premium llegan después.

**Veredicto honesto**
- Tener **todo** construido y probado el 1 de enero lo veo en **20 a 25 %**. Son unas 21 piezas en 24 días de calendario, con cuatro dependencias externas que no controla la sesión
- Abrir el 11 de enero con **lo que cobra y entrega** (tienda, pago, acceso, video, cuestionarios, migración con su correo y el panel básico del administrador) lo veo en **70 a 75 %**, si se cumplen tres cosas. Stripe de Paco verificada antes del 28 de diciembre, los videos originales en manos de la sesión antes del 18, y el dominio comprado antes del 12 para que el correo salga
- Con eso, el panel de instructor completo entra en **60 %** y créditos y comisiones con su corte en **45 %** para el 11. Lo que no entre sale en los días siguientes sin perder datos, porque el registro de quién invitó a quién y de cada pago se guarda desde el día uno

**Lo que más riesgo corre, en orden**
1. **Los videos.** Son 101 lecciones de video con 91 videos distintos. Si Paco no tiene los originales, hay que bajarlos uno por uno desde YouTube Studio de su canal y subirlos a Bunny. Es trabajo manual de días y nadie más puede hacerlo con su cuenta
2. **La verificación de Stripe de Paco.** Sin ella no hay cobro real. La sesión trabaja en modo de prueba hasta entonces, así que solo retrasa la compra real de Ricardo del 5 de enero
3. **El correo del 11 de enero.** Resend solo manda a cualquier persona desde un dominio verificado. Sin dominio comprado a tiempo, el correo de migración no sale
4. **El servidor real.** Tiene aplicado hasta B10. La cadena `deploy/*.json` de b11 a f2 nunca se aplicó en real, y encima van las tablas nuevas
5. **Los libros de dinero.** Comisiones sin límite de niveles y créditos con reservas son la lógica más fácil de equivocar. Por eso van tercero en el orden de corte y con Opus

**Por qué el orden de corte protege la apertura.** El 11 no se mueve. Si algo no está probado el 8, se abre con lo probado. Lo primero es lo que cobra y entrega, porque sin eso no hay apertura y con eso sí. Después el panel de instructor, porque Paco puede subir contenido por la sesión unos días. Después créditos, porque se entregan 7 días después de cada pago y los primeros vencen hasta el 18 de enero, así que se pueden calcular hacia atrás sin perder nada. La única pieza de referidos que no puede esperar es **registrar el enlace con que llega cada alumno**, porque una atribución perdida no se recupera. Esa va en el primer grupo.

---

## 2. Qué se reutiliza, qué se adapta y qué se construye

| Pieza | Veredicto | Evidencia en el repo | Qué falta |
|---|---|---|---|
| Pago único con OXXO y SPEI | Se adapta | El pase de un solo pago ya arma una sesión de Checkout en modo pago con OXXO o SPEI (`supabase/functions/_shared/stripe.ts:298`, `mode payment` en `:300`, OXXO con vencimiento en `:321`, SPEI como `customer_balance` con transferencia de México en `:325`) | Sumar tarjeta, cobrar un producto del catálogo en vez de un plan, y el monto calculado por el servidor con créditos |
| Suscripción con tarjeta | Se reutiliza | Sesión en modo suscripción (`stripe.ts:224`) y estados de la suscripción (`stripe.ts:484`) | Planes Plus, Pro y Premium en lugar de mensual y anual |
| Webhook de Stripe | Se adapta | Maneja `checkout.session.completed` y los pagos asíncronos de OXXO y SPEI (`stripe.ts:702` a `:704`), reembolsos completos (`stripe.ts:857`) y contracargos perdidos (`stripe.ts:807`). Cada aviso se registra una sola vez (`billing_register_event`, `20261022000002_billing_plans.sql:237`) | Que el pago de un producto cree la orden, el acceso, la comisión y los créditos |
| Modo de prueba de Stripe | Se reutiliza | `scripts/stripe/setup-test.ts:83` crea precios de prueba con su clave de búsqueda | Productos del catálogo de prueba |
| Pagos y bitácora de avisos | Se reutiliza | Tablas `payments` y `payment_webhook_events` (`20261002000001_platform.sql:143` y siguiente) | Ligar cada pago a una orden |
| Reembolso desde el admin | Se adapta | `billing_refund_payment` (`20261022000002_billing_plans.sql:734`) y la cola de acciones con la pasarela (`claim_billing_actions`, `:1390`) | La regla de 7 días y menos de 10 % visto, y revertir acceso, comisión y créditos |
| Acceso con vencimiento | Se adapta | `plan_passes` ya guarda un acceso pagado con inicio y fin (`20261022000002_billing_plans.sql:151`) y `user_plan` lo toma en cuenta (`:469`) | Acceso por clase, bloque, materia, herramientas y todos los cursos |
| Precios editables | Se adapta | La llave `plans` de `platform_settings` existe desde la primera migración (`20261002000001_platform.sql:123` a `:130`), pero el cliente y el servidor repiten cifras en código (`src/config/billing.ts:112` a `:173`, `supabase/functions/_shared/billingTypes.ts:256`) | Tabla de productos y precios que edita el admin, y quitar las cifras del código |
| Candado por plan en el servidor | Se adapta | `grant_question_access` y el tope diario (`20261008000003_payments_referrals.sql:192`), candados de Gratis (`20261021000001_free_plan_locks.sql`), y en la interfaz una sola pregunta, `canUse` (`src/config/billing.ts:275`) | Candado por producto comprado y por herramientas |
| Una sola sesión activa | Se reutiliza | `device_sessions` y `claim_device` (`20261007000001_single_device.sql:8` y `:19`). La base hace cumplir la regla con `is_active_device` en las tablas del alumno (`20261008000001_device_barrier.sql:198`). Tope de 3 cambios en 24 horas con error DV001, configurable en `platform_settings` (comentario en `:51` a `:58`) | Nada para la regla de una sesión |
| Máximo dos dispositivos y aviso al admin | Se construye sobre lo anterior | Ya existe la bitácora `device_claims` (`20261008000001_device_barrier.sql:94`), `admin_release_device` (`:304`) y `admin_device_claims` (`:326`) | Registro de dispositivos con tope de dos y avisos al admin |
| Roles | Se adapta | Cuatro roles, alumno, médico, admin y dueño (`docs/ROLES.md:7`). Rol en `user_roles` (`20261002000001_platform.sql:11`), cambios con `set_user_role` y bitácora `role_audit` (`docs/ROLES.md:18`). Segundo factor para el equipo (`docs/ROLES.md:30`) | Rol instructor y su dueño de materia |
| Panel de administrador | Se adapta | Área `/admin` (`src/app/router.tsx:143`) con usuarios (`src/features/admin/AdminUsersScreen.tsx`), pagos (`BillingAdminScreen.tsx`, `RecentPaymentsCard.tsx`), facturas pedidas (`InvoiceRequestsCard.tsx`), códigos de promoción y ajustes | Accesos a mano, productos y precios, promotores y corte, créditos, avisos de cuentas compartidas, alta de instructores |
| Panel del médico | Se adapta para el instructor | Editor de preguntas y banco (`src/features/physician/QuestionEditorScreen.tsx`, `QuestionBankScreen.tsx`) | El instructor edita catálogo y cuestionarios propios, sin la cola de dos médicos |
| Referidos de Party | Se reemplaza | Hoy son códigos de 8 caracteres (`20261008000003_payments_referrals.sql:40`) de un solo nivel, con un mes gratis al primer cobro (`20261019000001_referral_first_charge.sql:1`). Sirve la idea de que cada alumno se refiere una sola vez (`referred_id unique`, `:50`) | Enlace sin código, cadena heredada, dinero al promotor y créditos al alumno |
| Correo | Se adapta | Envío por Resend con ritmo controlado (`supabase/functions/_shared/resend.ts:18` y `:21`) y seis tipos de correo (`supabase/functions/_shared/email.ts:18`). La cuenta de Resend no existe | Correos de compra, acceso, migración y recuperación, y la cuenta con dominio verificado |
| Registro e inicio de sesión | Se construye sobre Supabase | Hoy solo código por correo (`src/data/cloud/account.ts:47` y `:81`) y Google (`src/data/cloud/oauth.ts:84`). No hay contraseña. V5-B0b la planea y no tiene código | Contraseña, verificación única, Olvidé mi contraseña, y el código por correo solo en dispositivo nuevo |
| Apuntes | Se reutiliza | `src/features/outlines` con modo clase (`NewOutline.tsx:25`) y candado en Gratis (`OutlinesLocked.tsx:1`) | Que el candado lea el acceso a herramientas |
| Repaso tipo Anki | Se reutiliza | `src/features/review`, FSRS, carga diaria, mazos y Buscar tarjetas | Lo mismo, candado por herramientas |
| Agenda | Se adapta | `src/features/calendar/CalendarScreen.tsx` ya pinta el mes de estudio, pero muestra el ENARM y los domingos de simulador (comentario en `:1` a `:5`) | Quitar lo del ENARM y sumar asesorías y vencimientos |
| Cuestionarios de curso | Se adapta | Las piezas de pantalla del examen existen (`src/features/exam/ExamQuestion.tsx`, `AnswerSheet.tsx`, `examResults.ts`), pero `ExamQuestion` importa el diccionario del ENARM (`ExamQuestion.tsx:13`) y la etiqueta de rama (`:18`) | Tablas propias y calificación en el servidor. Se reusan las piezas visuales sin el banco |
| CSP | Se adapta | Sin marcos salvo Stripe (`src/config/csp.ts:164`), imágenes y medios solo del propio sitio (`:139` y `:142`) | Abrir solo el origen del reproductor de Bunny y sus imágenes |
| Servidor real de Supabase | Se adapta | Aplicado hasta B10. La herramienta de despliegue revisa qué ya está y se detiene si algo no cuadra (`docs/DESPLIEGUE.md:9`). La cadena b11 a f2 espera en `deploy/` | Plan de despliegue nuevo para pregrado, ensayo y luego real |
| Bandera de audiencia | Se construye | No existe. Hay 16 banderas de funciones (`src/config/featureFlags.ts:38`) y el entorno se fija con `VITE_APP_ENV` (`:20`) | `VITE_AUDIENCE` para apagar ENARM |
| Catálogo, órdenes, comisiones, créditos, reseñas, instructores, video, migración | Se construye | No hay nada de curso, lección ni video en el repo | Todo nuevo, sección 3 |
| Diseño D-150 | Se reutiliza | Rediseño vigente, congelado por V5 (`docs/PLAN_V5.md:17`) | Nombre y logo de Studiare con foco de pregrado |

---

## 3. Modelo de datos nuevo en Supabase

Regla de oro. El navegador nunca recibe el identificador de un video, la ruta de un PDF ni la respuesta correcta de un cuestionario si no pagó. Esos datos viven en tablas sin lectura para alumnos y salen solo por funciones del servidor que revisan sesión, dispositivo activo y acceso vigente.

| Tabla | Para qué, en una línea | Quién lee | Quién escribe |
|---|---|---|---|
| `subjects` | Materia, con instructor dueño, estado (borrador, publicada, escondida) y orden | Todos lo publicado, sin sesión también. El instructor lo suyo | Instructor de esa materia y admin |
| `blocks` | Bloque de una materia, con estado y orden | Igual que materias | Igual que materias |
| `lessons` | Clase de un bloque, con título, duración, orden y si es muestra gratis | Igual que materias, solo los datos de vitrina | Igual que materias |
| `lesson_assets` | Video (id de Bunny) o PDF (ruta en Storage privado) de cada clase | **Nadie desde la app.** Solo instructor dueño y admin | Instructor dueño y admin |
| `products` | Qué se vende, clase, bloque, materia, Plus, Pro o Premium, con meses de acceso y si está visible | Todos | Admin |
| `product_prices` | Precio en pesos con IVA, tipo (único, mensual o anual), Price de Stripe y desde cuándo vale. Cambiar un precio es agregar un renglón | Todos el vigente | Admin, solo agrega |
| `orders` | Cada intento de compra, con precio de lista, créditos aplicados, monto cobrado, método y estado | El alumno las suyas, el admin todas | Solo funciones del servidor |
| `payments` (ya existe) | Cada cobro confirmado por Stripe, ligado a su orden | Igual que hoy | Solo el servidor |
| `access_grants` | Acceso de un alumno a una clase, bloque, materia, herramientas o todos los cursos, con inicio, fin, origen (compra, suscripción, a mano, migración) y quién lo quitó | El alumno los suyos, el admin todos, el instructor los de su materia | Solo funciones del servidor y del admin. Quitar es marcar, nunca borrar |
| `subscriptions` (ya existe) | Suscripción vigente, ahora con Plus, Pro y Premium | Igual que hoy | Solo el servidor |
| `referral_links` | Enlace personal de cada alumno y promotor, con un token aleatorio | El dueño el suyo, el admin todos | Función del servidor |
| `user_attribution` | Con qué enlace llegó cada alumno, quién lo invitó y su promotor raíz heredado. No cambia nunca | **Solo el admin.** El alumno no ve su promotor | Solo una función, una vez, al crear la cuenta |
| `promoters` | Quién es promotor, sus tasas (20 y 10 %) y desde cuándo | Admin, y el promotor lo suyo por función | Admin |
| `commission_ledger` | Libro de comisiones. Cada renglón es ganancia, reversa, pago o ajuste, con monto, orden, fecha disponible y corte | El promotor lo suyo por función, el admin todo | **Solo agregar**, por funciones del servidor. Un disparador niega cambios y borrados |
| `commission_cuts` | Corte mensual, con total por promotor, estado (borrador, cerrado, pagado) y referencia de la transferencia | Admin | Funciones del admin. Cada cambio de estado queda en bitácora |
| `credit_ledger` | Libro de créditos. Ganancia por referido, reseña o materia terminada, reserva, canje, liberación, vencimiento y reversa, con fecha disponible y de vencimiento | El alumno lo suyo, el admin todo | **Solo agregar**, por funciones del servidor |
| `quizzes` | Cuestionario de una clase, bloque o materia, con estado y tiempo | Todos los datos de vitrina de lo publicado | Instructor dueño y admin |
| `quiz_questions` | Pregunta con tipo (una correcta, varias, verdadero o falso, completar), opciones, correcta, explicación y etiquetas de sesgo con su marca de generado por IA | **Nadie desde la app.** Sale sin la correcta por función y se califica en el servidor | Instructor dueño y admin |
| `quiz_attempts` | Respuestas y calificación de cada intento | El alumno los suyos, el instructor los de su materia | **Solo agregar**, por la función que califica |
| `lesson_progress` | Segundos vistos y posición máxima por alumno y clase, para la regla del 10 % y para Mis cursos | El alumno lo suyo, el admin todo | Función que recibe los avisos del reproductor, con tope de frecuencia |
| `reviews` | Reseña por alumno y producto, con calificación, texto y estado de moderación | Todos las publicadas | El alumno con acceso, la suya. Moderan instructor y admin |
| `instructors` | Nombre público, semblanza y su página de citas de Google Calendar | Todos los datos públicos | El instructor lo suyo, el admin todo |
| `user_devices` | Hasta dos dispositivos registrados por cuenta, con alta, última vez y baja | El alumno los suyos, el admin todos | `claim_device` y la baja desde Configuración o el admin |
| `device_sessions` y `device_claims` (ya existen) | La sesión activa y la bitácora de cambios | Igual que hoy | Igual que hoy |
| `admin_alerts` | Avisos para el admin, cuentas que cambian de dispositivo demasiado, contracargos, reembolsos pedidos | Admin | Funciones del servidor |

Funciones de lectura con candado (todas `security definer`, con sesión y dispositivo activo)
- `lesson_playback(lesson)` devuelve la dirección firmada del video, de vida corta, más el correo y el código opaco para la marca de agua. Solo con acceso vigente
- `lesson_pdf(lesson)` devuelve una dirección firmada de Storage privado
- `quiz_for_attempt(quiz)` devuelve las preguntas sin la correcta. `submit_quiz_attempt` califica y guarda
- `my_access()` devuelve Mis cursos con su vencimiento y si tiene herramientas
- `has_access(user, lesson)` revisa acceso a la clase, su bloque, su materia o todos los cursos. Es la única regla y la usan todas las demás

---

## 4. Decisiones de arquitectura

### 4.1 Video

| Opción | Qué es | Costo al mes | A favor | En contra |
|---|---|---|---|---|
| A. Bunny Stream básico | Videos privados con cifrado básico, reproductor incrustado, dirección firmada por el servidor | Unos 20 USD | Barato, se puede subir a DRM después sin volver a subir videos (`legacy/docs/INVESTIGACION-PROTECCION-VIDEO.md`, sección 6) | No frena la grabación, solo la descarga |
| B. Bunny con DRM | Lo mismo con Widevine y FairPlay | Unos 132 USD | Grabación en negro en Apple y Android reciente | Windows sigue grabable. Más de 8 días extra |
| C. Quedarse en YouTube | Video no listado con la marca encima | 0 | Nada que subir | Cualquiera con la dirección lo ve y lo baja |

**Recomiendo A**, decidido ya por Ricardo y por la investigación, porque protege lo que se puede proteger en web y cabe en el plazo.

Cómo se hace
- El servidor firma la dirección del reproductor de Bunny en cada reproducción, con vencimiento corto. Que el plan básico acepte firma en el reproductor incrustado **no está verificado** (`legacy/docs/INVESTIGACION-PROTECCION-VIDEO.md`, sección 7). Es lo primero que prueba el bloque C1, el día 1
- Marca de agua puesta por la app, una capa encima del reproductor con el correo y un código opaco del alumno, en tres o cuatro puntos que cambian de lugar cada pocos segundos
- El marco de Bunny no tiene permiso de pantalla completa. La app ofrece su propia pantalla completa sobre el contenedor, así la marca no desaparece al agrandar
- El progreso visto sale de los eventos del reproductor (Bunny anuncia compatibilidad con Player.js, no verificado) y alimenta `lesson_progress`
- CSP. Se abre solo el origen del reproductor de Bunny en `frame-src` (`src/config/csp.ts:164`) y sus miniaturas en `img-src` (`:139`), con sus pruebas

Si Paco no tiene los originales
- Se bajan desde YouTube Studio de su propio canal, uno por uno, y se suben a Bunny. Lo hace Paco o alguien con su cuenta. Son 91 videos
- Plan de respaldo para el 11. Las clases que no estén en Bunny quedan con su video de YouTube no listado detrás de la misma marca de agua y del candado, con una bandera por clase. Se reemplazan en los días siguientes. Es menos protección y se dice así

### 4.2 Pago único y suscripciones en Stripe

**Recomiendo** dos tipos de sesión de Checkout que comparten cliente, webhook y bitácora.
- Pago único. Modo pago con tarjeta, OXXO y SPEI juntos. El monto lo calcula el servidor con `price_data` a partir de `product_prices` y de los créditos, nunca del navegador. Se adapta de `passSessionParams` (`stripe.ts:298`)
- Suscripción. Modo suscripción con el Price de Stripe que guarda `product_prices`. Se adapta de `stripe.ts:224`
- Activación. Tarjeta, al completar la sesión. OXXO y SPEI, al llegar el aviso de pago asíncrono (`stripe.ts:793`). En ese momento se crean pago, acceso, renglones de comisión y de créditos, en una sola transacción
- Precios. Son datos de `product_prices`, editables por el admin. Ninguna cifra en el código, en las pruebas de producción ni en los textos legales

### 4.3 Créditos en un pago

- Pago único. El alumno elige usar créditos. El servidor aplica hasta la mitad del precio, **reserva** esos créditos en el libro y crea la sesión por el resto. Si se paga, la reserva pasa a canje. Si la ficha de OXXO vence o el pago falla, la reserva se libera
- Suscripción. **Recomiendo no aplicar créditos a suscripciones el 11.** Después, al crearse cada factura de renovación, el servidor agrega un descuento de hasta la mitad y reserva los créditos. Es la forma documentada de Stripe de ajustar una factura en borrador, y se prueba con calma
- Los créditos no cubren el cobro de Stripe. Desde el 21 de diciembre de 2026 una compra sí puede salir en cero, con créditos y cupón, y entonces no pasa por ninguna pasarela (docs/CREDITOS.md)

### 4.4 Atribución del enlace y herencia de la cadena

- El enlace es la dirección de la app con un token aleatorio. Al abrirla, la app guarda el token en el navegador. Al crear la cuenta lo manda una sola vez a una función que llena `user_attribution`
- Gana el primer enlace con el que se creó la cuenta, para siempre. Un enlace abierto después de tener cuenta no cambia nada
- Herencia. Si quien invita es promotor, el promotor raíz es él. Si quien invita es alumno, el nuevo hereda el promotor raíz de quien lo invitó. Si nadie de la cadena es promotor, queda sin promotor
- El alumno nunca ve el promotor raíz. El admin sí, en su panel
- Caso abierto. Si alguien de la cadena de un promotor se vuelve promotor. **Recomiendo** que sus nuevos invitados queden con él como promotor raíz y el primero ya no cobre de ellos, para que ninguna compra pague más de 30 % entre dinero y créditos (pendiente 13)

### 4.5 Comisiones, devoluciones y contracargos

| Quién compró | Dinero al promotor | Créditos a quien invitó |
|---|---|---|
| Invitado directo de un promotor | 20 % | Ninguno |
| Invitado por un alumno de la cadena de un promotor | 10 % | 10 % al alumno que invitó |
| Invitado por un alumno sin promotor | Ninguno | 10 % al alumno que invitó |
| Llegó solo | Ninguno | Ninguno |

- Base. **Recomiendo** el monto cobrado en dinero, con IVA, sin contar los créditos usados, hasta que el contador diga otra cosa (pendiente 9)
- Cada renglón de comisión queda disponible 8 días después del pago, pasado el plazo de devolución
- Devolución dentro de los 7 días. Se agrega una reversa de comisión y de créditos, que todavía no estaban disponibles. El acceso se marca como quitado
- Contracargo después de pagada la comisión. Se agrega una reversa que descuenta del siguiente corte. Si el saldo queda negativo, se arrastra
- Corte mensual. El día 1 la app arma el borrador con lo disponible al cierre del mes anterior, el admin lo cierra y Paco paga por transferencia. El pago queda como renglón en el libro. El pago automático con retenciones espera al contador
- Todo renglón se agrega y nunca se cambia. Los saldos salen de sumar

### 4.6 Una sola sesión y dos dispositivos

- Una sola sesión activa ya funciona en la base (`20261008000001_device_barrier.sql:198`). Se conserva
- Dos dispositivos. `user_devices` guarda hasta dos. `claim_device` rechaza un tercero con un mensaje que manda a Configuración a dar de baja uno
- Código solo en dispositivo nuevo. Con contraseña correcta en un dispositivo no registrado, la app pide un código por correo antes de reclamar. Se reutiliza el flujo de código que ya existe (`src/data/cloud/account.ts:47` y `:81`)
- Aviso al admin. Cuando una cuenta llega al tope de cambios (DV001) o da de baja dispositivos seguido, se crea un renglón en `admin_alerts`
- Es un freno para compartir cuentas, no una barrera contra quien manipule su navegador. Así lo dice ya la migración (`20261007000001_single_device.sql:1` a `:5`)

### 4.7 Cuestionarios de curso frente al banco del ENARM

| Opción | Qué es |
|---|---|
| A. Reusar el banco del ENARM | Las 282 preguntas entran a `questions` con su taxonomía, aprobación y sesgo obligatorio |
| B. Tablas propias de cuestionario | `quizzes`, `quiz_questions` y `quiz_attempts`, publicadas por el instructor |

**Recomiendo B**, porque el banco exige dos médicos y sesgo por distractor en SQL (`20261023000002_bank_core.sql:285`) y Ricardo quitó esa cola para pregrado.
- Se reusan las piezas visuales del examen, quitando la dependencia del diccionario del ENARM (`ExamQuestion.tsx:13`)
- Soporta los cuatro tipos que trae el sitio viejo. 220 de una correcta, 32 de verdadero o falso, 12 de varias correctas y 17 de completar
- Las de completar no traen su respuesta en el export. Entran tal cual como pregunta abierta sin calificación, y Paco escribe la respuesta cuando revise
- Sesgos. Las preguntas guardan etiquetas de sesgo con su marca de generado por IA. En la apertura no se usan. Con Premium, la IA propone y el instructor corrige

### 4.8 Cómo se apaga ENARM

- Bandera de construcción `VITE_AUDIENCE`, leída solo en `src/config/audience.ts`. La construcción de pregrado esconde simulador del ENARM, banco, área del médico, tutor por sesgos, Inglés médico, Party y la fecha del ENARM. El código se queda
- Pruebas. Siguen corriendo mientras pasen. Cuando un cambio de pregrado rompa una prueba que solo es del ENARM, se mueve a `tests/enarm-en-pausa/`, que la configuración de Vitest excluye, con una línea en un registro de qué se apartó y por qué. Nunca se borra
- El build de ENARM ya no es obligatorio en el CI. El de pregrado sí
- Los identificadores guardados con enarm no se renombran (`src/data/databases.ts:5` y otros), porque renombrarlos borra datos

### 4.9 Textos legales para persona física

- Responsable. Paco, persona física, con su nombre y domicilio en `VITE_LEGAL_NAME` y `VITE_LEGAL_ADDRESS` (`src/config/legal.ts:50`). El código ya los lee de ahí
- Se reescriben aviso de privacidad, términos y política de devoluciones con lo nuevo. Acceso de 12 meses, devolución en 7 días con menos de 10 % visto, créditos, marca de agua con el correo, una sesión y dos dispositivos, edad mínima 18
- Ninguna cifra en los textos. El precio vigente se muestra antes de pagar
- Programa de promotores en un documento aparte que firma cada promotor
- Todo lo marcado como borrador hasta que lo vea un abogado

### 4.10 Correo transaccional

- Resend como remitente de la app y como SMTP de Supabase. Plan gratuito, 3,000 correos al mes según su página, por confirmar
- Requiere dominio verificado con sus registros SPF, DKIM y DMARC. Por eso el dominio es lo primero que se compra
- Correos del 11. Compra confirmada, acceso activado, ficha de OXXO o datos de SPEI, recuperar contraseña, código de dispositivo nuevo y el de migración
- El de migración sale a los 236 con el ritmo que ya controla `resend.ts:21`, y su enlace lleva a crear contraseña. Si el enlace vence, la misma página pide uno nuevo

### 4.11 Dirección provisional

- Mientras no hay dominio, Cloudflare Pages en su dirección gratuita. `BASE_PATH` (`vite.config.ts:39`) ya permite servir en la raíz
- Stripe pide un sitio para activar la cuenta. Sirve studiare.mx, que es de Paco
- Cuando llegue el dominio, cambian `SITE_URL`, las direcciones de Supabase, el remitente y el dominio en Stripe. Es configuración, no código

---

## 5. Bloques de trabajo

Convención. Un bloque es una rama y un PR a la rama de integración. Esfuerzo en días de sesión. Los carriles no comparten archivos. La ruta crítica va marcada con RC.

### Tabla general

| Id | Objetivo | Carril | Esfuerzo | Depende de | RC | Orden de corte |
|---|---|---|---|---|---|---|
| F0 | Clon nuevo, integración, audiencia pregrado, ENARM apagado, esqueleto de rutas y textos | Base | 2 | Nada | Sí | 1 |
| F1 | Contrato de datos. Migración de catálogo, productos, precios, órdenes, accesos, rol instructor y `has_access` | Base | 3 | F0 | Sí | 1 |
| A1 | Correo y contraseña, código en dispositivo nuevo, dos dispositivos, avisos | Acceso | 4 | F0 | No | 1 |
| A2 | Servidor real. Ensayo de b11 a f2 más el plan de pregrado, y aplicación real | Acceso | 3 | F1 | Sí | 1 |
| B1 | Pago único con Stripe, tarjeta, OXXO y SPEI, del pago al acceso | Dinero | 5 | F1 | Sí | 1 |
| B2 | Devoluciones y contracargos con la regla de 7 días y 10 % | Dinero | 3 | B1, C1 (progreso) | No | 1 |
| B3 | Plus y Pro detrás de bandera, Premium preparado | Dinero | 3 | B1 | No | 4 |
| C1 | Video. Bunny, subida, firma, reproductor con marca de agua, progreso, CSP | Contenido | 5 | F1 | Sí | 1 |
| C2 | Tienda y Mis cursos. Materia, bloque, clase, comprar, página de clase con PDF | Contenido | 5 | F1, C1 (reproductor) | Sí | 1 |
| C3 | Cuestionarios de curso, cuatro tipos, calificación en el servidor | Contenido | 4 | F1 | No | 1 |
| D1 | Panel de instructor | Paneles | 6 | F1, C1 (subida), C3 (editor) | No | 2 |
| D2 | Panel de administrador | Paneles | 5 | F1, B1 | No | 1 en lo básico, 2 el resto |
| E1 | Enlaces y atribución con herencia | Referidos | 3 | F1, A1 (registro) | No | 1 |
| E2 | Libro de comisiones y corte mensual | Referidos | 4 | E1, B1 | No | 3 |
| E3 | Libro de créditos, reservas, canje y vencimiento | Referidos | 5 | E1, B1 | No | 3 |
| M1 | Tubería de contenido en seco y carga de catálogo, preguntas y videos | Migración | 4 | F1, C3 | Sí, por los videos | 1 |
| M2 | Importación de alumnos y compras, en seco y luego real | Migración | 4 | F1, A1 | Sí | 1 |
| M3 | Correo con Resend y plantillas | Migración | 3 | A1, dominio | Sí | 1 |
| G1 | Portada de venta, textos y marca de pregrado, agenda sin ENARM | Interfaz | 4 | F0 | No | 1 |
| G2 | Textos legales de persona física | Interfaz | 2 | Nada | Sí | 1 |
| G3 | Asesorías con página de citas y reseñas | Interfaz | 2 | F1, C2 | No | 4 |
| H1 | Auditoría, e2e de compra completa y publicación | Integración | 4 | Todos los de orden 1 | Sí | 1 |

Total de unas 83 jornadas de sesión, repartidas en 8 carriles. La ruta crítica es F0, F1, B1 y C1 en paralelo, C2, A2, M2 y M3, H1, y las compuertas.

### Detalle por bloque

**F0. Base de pregrado**
- Toca. Clon nuevo, rama `pregrado/integracion`, `src/config/audience.ts`, `vite.config.ts` si hace falta, el CI con el build de pregrado, la exclusión de `tests/enarm-en-pausa/`, y **un archivo vacío por carril** en `src/i18n` y en el enrutador, ya registrados en `es-MX.ts` y `src/app/router.tsx`
- No toca. Pantallas ni datos
- Terminado. El build de pregrado esconde lo del ENARM, el CI pasa, y cada carril ya tiene su módulo de textos y su ruta para no tocar archivos compartidos

**F1. Contrato de datos (Opus)**
- Toca. Una migración con `subjects`, `blocks`, `lessons`, `lesson_assets`, `products`, `product_prices`, `orders`, `access_grants`, rol instructor, `has_access` y `my_access`. Los esquemas zod en `src/data/schemas/catalog.ts` y `commerce.ts`
- No toca. Stripe, pantallas
- Terminado. Pruebas SQL por rol. Alumno sin acceso no lee `lesson_assets`. Alumno con acceso vencido no pasa `has_access`. Instructor solo escribe su materia. Admin todo. Sin sesión solo vitrina

**A1. Acceso**
- Toca. Registro, entrar, Olvidé mi contraseña, Cambiar contraseña, el paso de código en dispositivo nuevo, `user_devices`, el cambio a `claim_device`, `admin_alerts` y Configuración, Dispositivos
- No toca. Pagos ni catálogo
- Terminado. e2e en teléfono y computadora. Se crea una cuenta, verifica una vez, vuelve a entrar sin código en el mismo equipo, pide código en uno nuevo, rechaza un tercero, y entrar en otro cierra la sesión anterior

**A2. Servidor real**
- Toca. `deploy/` con un plan nuevo de pregrado después de `f2.json`, `docs/DESPLIEGUE.md`
- Terminado. Ensayo completo en un proyecto de prueba en verde. Aplicación real con dry-run y después en firme, con el sí de Ricardo (compuerta 1)

**B1. Pago único (Opus)**
- Toca. `supabase/functions/_shared/stripe.ts`, `payments.ts`, `create-checkout` y el webhook, una migración con las funciones que pasan de pago a acceso, `src/features/billing` para el botón de compra y la pantalla de resultado
- No toca. Créditos (E3) ni comisiones (E2). Deja un punto de enganche que ellos llenan
- Terminado. En modo prueba, compra de una clase con tarjeta activa al instante. Con OXXO activa al llegar el aviso de pago. Con SPEI igual. Un aviso repetido no duplica nada. Ninguna cifra de precio en el código

**B2. Devoluciones y contracargos (Opus)**
- Toca. La función de reembolso del admin, la regla de 7 días y 10 % visto, reversa de acceso, comisión y créditos
- Terminado. Prueba de reembolso en modo prueba. Pruebas de que fuera de plazo o con más de 10 % visto no se ofrece. Un contracargo perdido quita el acceso y agrega las reversas. Los reembolsos de OXXO se marcan para hacerse por transferencia si Stripe no los permite, por verificar

**B3. Suscripciones**
- Toca. Planes Plus, Pro y Premium en `products`, acceso a herramientas o a todos los cursos desde la suscripción, bandera para mostrarlos
- Terminado. En modo prueba, Plus abre herramientas y Pro todos los cursos. Con la bandera apagada no se ven

**C1. Video (Opus en el acceso)**
- Toca. Función de firma, subida directa a Bunny desde el panel, componente de reproductor con marca de agua y pantalla completa propia, `lesson_progress`, `src/config/csp.ts` y sus pruebas
- Terminado. Día 1, prueba de firma en el plan básico. Un alumno con acceso reproduce, uno sin acceso no recibe dirección. La marca se mueve y sigue visible en pantalla completa. La CSP solo abre el origen de Bunny

**C2. Tienda y Mis cursos**
- Toca. Pantallas nuevas de tienda, ficha de materia, bloque y clase, Mis cursos con vencimiento, página de clase con PDF y cuestionario, y el candado de herramientas en Apuntes y Repasar vía `canUse`
- Terminado. e2e. Navegar, comprar en modo prueba, ver la clase, ver el vencimiento. Gratis ve títulos y la clase de muestra. Skills de interfaz en este bloque, `frontend-design` y `design:accessibility-review`

**C3. Cuestionarios**
- Toca. `quizzes`, `quiz_questions`, `quiz_attempts`, sus funciones, el reproductor de cuestionario que reusa las piezas del examen
- Terminado. Los cuatro tipos se contestan y califican en el servidor. La correcta nunca llega antes de enviar. Los intentos solo se agregan

**D1. Panel de instructor**
- Toca. `src/features/instructor` nuevo. Crear y editar materias, bloques, clases y cuestionarios, subir video y PDF, publicar o esconder, sus alumnos, ventas de sus cursos, su página de citas
- No toca. Precios (son del admin)
- Terminado. Un instructor de prueba crea una clase con video y cuestionario y la publica. No puede tocar una materia ajena. Prueba SQL

**D2. Panel de administrador**
- Toca. Pantallas nuevas en `src/features/admin`. Dar o quitar acceso a mano, compras y reembolsos, productos con precio y duración, alta de instructores, avisos de cuentas compartidas, después promotores, corte y créditos
- Terminado. Cada acción del admin queda con quién y cuándo. Precio cambiado desde el panel se cobra así en modo prueba sin desplegar

**E1. Atribución (Opus)**
- Toca. `referral_links`, `user_attribution`, `promoters`, la captura del token y la pantalla Invitar del alumno
- Terminado. Pruebas de herencia en tres niveles, primer enlace para siempre, el alumno no ve su promotor y el admin sí

**E2. Comisiones y corte (Opus)**
- Toca. `commission_ledger`, `commission_cuts`, el enganche en B1 y B2, la pantalla de corte del admin con su archivo para transferir
- Terminado. Pruebas de 20 y 10 %, reversa por devolución, arrastre por contracargo, corte que suma lo disponible. Un intento de cambiar o borrar un renglón falla

**E3. Créditos (Opus)**
- Toca. `credit_ledger`, reserva y canje en B1, entrega a 7 días, vencimiento a 12 meses, tope de la mitad, créditos por reseña y por materia terminada con valores en `platform_settings`, apagados mientras Paco no los fije
- Terminado. Pruebas de reserva liberada si vence la ficha de OXXO, de que no cubren más de la mitad, de vencimiento y de reversa. El libro solo agrega

**M1. Contenido**
- Toca. `scripts/content/legacy-*` y sus pruebas con datos sintéticos, y la corrida de subida a Bunny
- Terminado. Corrida en seco con los conteos de la sección 8. Carga real en el proyecto de prueba y luego en el real, como borrador que Paco revisa

**M2. Alumnos y compras (Opus)**
- Toca. Script de importación que corre fuera del repo, con el archivo exportado fuera del repo
- Terminado. En seco con un archivo sintético del mismo formato. En seco con el real, con conteos que cuadran. Real con el sí de Ricardo (compuerta 1)

**M3. Correo**
- Toca. Plantillas en `supabase/functions/_shared/email.ts`, Resend en Supabase y en las funciones
- Terminado. Cada correo llega a una cuenta ajena al equipo. El de migración se prueba con Ricardo antes del 11

**G1. Interfaz y textos**
- Toca. Portada de venta, textos de pregrado en su módulo, `src/config/brand.ts`, `index.html`, agenda sin ENARM. Skills `design:ux-copy`, `design:design-critique` y `web-design-guidelines`
- Terminado. Una prueba recorre el build de pregrado y no encuentra ENARM, residencia ni especialidad en lo visible

**G2. Legal**
- Toca. `docs/legal`, `src/i18n/legalDocs.ts`, `src/config/legal.ts` (solo comentarios)
- Terminado. Textos sin cifras, persona física como responsable, marcados como borrador hasta el abogado

**G3. Asesorías y reseñas**
- Toca. Botón Agendar asesoría que abre la página de citas del instructor solo con curso activo, y `reviews`
- Terminado. Sin curso activo el botón no aparece. Una reseña solo la deja quien tiene acceso

**H1. Auditoría y publicación**
- Terminado. e2e de compra completa en las tres formas de pago, migración de un alumno de prueba, axe sin violaciones serias, sin secretos en el build, revisión de seguridad independiente, y las compuertas 2, 3 y 4

---

## 6. Calendario del 9 de diciembre al 11 de enero

| Semana | Carriles que corren | Hitos y compuertas |
|---|---|---|
| 9 al 14 de diciembre | F0 el 9, F1 del 10 al 12. A1, G1 y G2 desde el 9. C1 empieza el 10 con la prueba de firma de Bunny. M1 en seco. A2 arma el proyecto de ensayo | Paco compra el dominio a más tardar el 12. Ricardo crea Bunny y Resend el 10 |
| 15 al 21 de diciembre | B1, C1, C2, C3, E1, M3 y D2 básico. Subida de videos en cuanto lleguen | 15, Paco entrega nombre, domicilio y videos o acceso a YouTube Studio. 18, Stripe de Paco abierta, la sesión cambia a sus llaves de prueba |
| 22 al 28 de diciembre | D1 con prioridad, E2, E3, B2, B3, M2 en seco con archivo sintético. A2 ensayo completo el 23 | 22, precios de Plus y Pro o se quedan escondidos. 27, **compuerta 1**, aplicar al Supabase real |
| 29 de diciembre al 4 de enero | Integración, e2e, H1. G3 si cabe | 1 de enero, meta interna con todo construido. 3, **compuerta 3**, publicar en la dirección provisional en modo prueba para que Ricardo y Paco prueben. 3, Paco carga precios |
| 5 al 10 de enero | Correcciones de lo que reporten. M2 con el archivo real en seco el 7 | 5, **compuerta 2**, Stripe en modo real y compra chica de Ricardo con reembolso. 5 al 10, Paco revisa su contenido. 6, exportación real de alumnos. 8, **regla de corte**. 9, **compuerta 1**, importar alumnos al real, y correo de prueba a Ricardo. 10, **compuerta 3**, publicar la versión de apertura |
| 11 de enero | Apertura | **Compuerta 4**, correo a los 236. El sitio viejo deja de vender |
| Después | Lo que quedó fuera según el orden de corte | 18, primeros créditos disponibles. 1 de febrero, primer corte de comisiones. 10 de febrero, el sitio viejo redirige |

Orden de corte el 8 de enero
1. Cobra y entrega. F0, F1, A1, A2, B1, B2, C1, C2, C3, D2 básico, E1 (solo registrar el enlace), M1, M2, M3, G1, G2, H1
2. Panel de instructor, D1, y el resto de D2
3. Créditos y comisiones, E3 y E2, que se calculan hacia atrás desde las órdenes y la atribución guardadas
4. Suscripciones a la vista, B3, asesorías y reseñas, G3

Qué avanza sin esperar a Paco. Todo el código, con Stripe de prueba de la cuenta técnica que ya usa el repo (`scripts/stripe/setup-test.ts`) hasta que llegue la suya, precios de ejemplo marcados como tal, contenido de demostración, y la importación con un archivo sintético.

Qué bloquea Paco. Cobro real (Stripe verificada), correo a alumnos (dominio), videos en Bunny (originales o YouTube Studio), textos legales finales (nombre y domicilio), precios a la venta, Plus y Pro a la vista (precios del 22), asesorías (su página de citas).

---

## 7. Orquestación

Reglas comunes
- Clon nuevo de `origin/main` en `9c6e34dd`. Rama de integración `pregrado/integracion`. Una rama y un worktree por bloque, por ejemplo `p-b1-pago-unico` en `Studiare-p-b1`
- El orquestador integra sin preguntar cuando las pruebas están en verde y Opus aprobó, como decidió Ricardo. La integración pasa a `main` cada noche en verde
- Cada carril tiene sus archivos. F0 deja creados los módulos de textos y las rutas de cada carril para que nadie toque `es-MX.ts` ni `router.tsx` después. Las migraciones de cada carril usan un rango de fechas propio en el nombre
- Nadie renombra identificadores con enarm ni lee el archivo de alumnos en el chat. El archivo exportado vive fuera del repo y solo lo lee el script

| Quién | Qué |
|---|---|
| Sonnet implementa | Todos los bloques |
| Opus revisa y es indispensable | F1 (seguridad por rol y acceso al contenido), B1 y B2 (dinero), E1, E2 y E3 (libros contables y cadena), C1 en la parte de firma y acceso, M2 (migración de alumnos), A1 en dispositivos |
| Opus revisa en lo general | D1, D2 y H1 |
| Sonnet revisa | G1, G2, G3, M1, M3, C3, B3 |
| El orquestador verifica | Que cada PR solo toque su lista de archivos, CI en verde, pruebas SQL por rol en todo bloque con migración, que ningún precio aparezca en código, que los libros nieguen cambios y borrados, y los conteos de M1 y M2 |

Las cuatro compuertas de Ricardo, en el calendario
- **Cambios a la base de datos real.** 27 de diciembre (esquema) y 9 de enero (alumnos)
- **Stripe en modo real.** 5 de enero
- **Publicar la app.** 3 de enero (provisional, en modo prueba) y 10 de enero (apertura)
- **Correos a alumnos.** 11 de enero. Antes, el 9, una prueba a Ricardo, que no es alumno

Qué hacer con la copia vieja (recomendación, nada se ejecutó)
- La copia de lectura es un worktree de la copia vieja y comparte su `.git`. Primero el clon nuevo
- Las ramas `gemini/*` no tienen commits fuera de `origin/main`. Los worktrees `-cloudflare` y `-correos` tienen archivos sin confirmar (`public/_headers`, `docs/correos/`, plantillas de correo y otros) que son trabajo ajeno. M3 puede servirse de las plantillas si su autor lo confirma
- Después se quitan los worktrees y se archiva la copia vieja en un zip

---

## 8. Tubería de contenido y de migración

### 8.1 Mapeo de los 60 cursos a materia, bloque y clase

Regla. Un curso con 3 lecciones o más es un bloque y sus lecciones son clases. Un curso de 1 lección es una clase. Un curso de 2 lecciones es una clase en dos partes. Las clases sueltas se agrupan en bloques por tema dentro de su materia.

| Materia | Bloques propuestos | Cursos que entran |
|---|---|---|
| Anatomía I | Tórax, Cabeza y cuello, Miembro superior | 53, 55, 56, 57. 52, 58. 54 |
| Anatomía II | Neuroanatomía, Abdomen y región inguinal | 20, 24, 26, 30, 31, 32, 34, 36, 38, 40. 43, 44, 45, 46, 47, 48, 49 |
| Biología celular y molecular | Célula y membrana, Citoesqueleto y matriz, Organelos, Biología molecular, Temas selectos | 5, 6, 7. 11, 14. 15. 17. 19 |
| Bioquímica | Carbohidratos, Lípidos, Enzimas y bioenergética, Endocrinología bioquímica, Comunicación celular, Ácidos nucleicos, Temas selectos de ordinario | 41. 50, 62. 37, 39. 28, 33. 21. 61, 65. 51 |
| Fisiología | Fisiología renal, Excitabilidad y músculo | 67. 8, 9, 10 |
| Inmunología | Inmunidad innata, Inmunidad adaptativa | 22, 23, 27, 35. 29 |
| Estudios de laboratorio | Interpretación de laboratorios | 18 |

Conteos esperados
- 7 materias y 22 bloques
- 98 clases antes de quitar basura (40 cursos de una lección, 9 de dos lecciones y 49 lecciones de los 11 cursos que son bloque). Suman las 107 lecciones del sitio
- **10 dudosos**, que decide Paco. 16 (título X) y 66 (Prueba), probable basura. 59 (adicional) y 42 (Video adicional), sin tema claro. 60, que parece una versión nueva de 28. 63 (Temas selectos CHOS 2) y 64 (Aspectos Hem), privados sin categoría. 10 y 23, privados con materia inferida por título. Y si los 16 cursos privados se publican o siguen escondidos

### 8.2 Pasos

| Paso | Qué hace | Conteo esperado |
|---|---|---|
| 1. Aislar | Copia `legacy/docs/admin-cursos.json` y `catalogo.json` a una carpeta vacía fuera del repo con su huella sha256. Python con `-I` o Node sin cargar nada de esa carpeta. Los datos se tratan como no confiables | Dos archivos con huella |
| 2. Leer y unir | Curso por `cid` con el catálogo | 60 cursos, 107 lecciones, 43 cuestionarios, 282 preguntas, o se detiene |
| 3. Mapear | Aplica la tabla 8.1 y marca los dudosos | 7 materias, 22 bloques, 98 clases, 10 dudosos |
| 4. Videos | Saca el id de YouTube (corrige las 3 direcciones de los cursos 20 y 24) y arma la lista de subida a Bunny | 101 lecciones de video, 91 videos distintos |
| 5. Subir | Sube cada original a Bunny y guarda su id en `lesson_assets`. Lo que no tenga original queda con YouTube detrás de bandera | Videos subidos y pendientes, en el reporte |
| 6. PDF | Los 2 PDF y la imagen a Storage privado. Las 3 lecciones sin tipo del curso 28 se excluyen con motivo | 3 archivos, 3 excluidas |
| 7. Preguntas | Cada cuestionario a su clase o bloque. Las 282 entran tal cual. La correcta pasa de número a posición | 220 una correcta, 32 verdadero o falso, 12 varias correctas, 17 de completar sin respuesta, 1 vacía para Paco |
| 8. Revisar texto | Busca texto con forma de instrucción y enunciados incompletos | 0 instrucciones esperadas. Se listan los incompletos |
| 9. Reporte en seco | Todo fuera del repo, con conteos y anomalías | Lo revisa el orquestador |
| 10. Cargar | En el proyecto de prueba, después en el real con la compuerta 1, todo como borrador que Paco publica al revisar | Conteos en la base iguales al reporte |

### 8.3 Alumnos y compras

| Paso | Qué hace | Conteo esperado |
|---|---|---|
| 1. Exportar | Ricardo exporta del panel viejo la lista de alumnos y sus compras a un archivo local fuera del repo, la primera semana de enero | 236 alumnos |
| 2. Ensayo sintético | Antes de tener el real, el script corre con un archivo inventado del mismo formato | Conteos del archivo sintético |
| 3. Validar | Correos válidos y únicos, compras que apuntan a cursos que existen en el mapeo | Lista de rechazos con motivo |
| 4. Mapear compras | Cada curso comprado pasa a su clase o bloque según 8.1. Un curso que es bloque da acceso al bloque | Accesos por alumno |
| 5. En seco contra el real | Sin escribir, dice cuántas cuentas y accesos crearía | 236 cuentas, tantos accesos como compras |
| 6. Cargar | Con la compuerta 1 del 9 de enero. Crea cada cuenta sin contraseña y sus accesos por 12 meses desde el 11, con origen migración | Conteos iguales al paso 5 |
| 7. Correo | Con la compuerta 4 del 11. Un enlace para crear contraseña | 236 enviados, rebotes en el reporte |

Los datos de los alumnos no salen a ningún servicio fuera de Supabase y Resend, ni al modelo de IA.

---

## 9. Cambios a las reglas

### 9.1 Texto para `CLAUDE.md`

Reemplazar el primer párrafo de Proyecto por

```
Studiare, entorno de estudio para alumnos de medicina de pregrado en ciencias básicas, en español de México. Vende clases, bloques y materias con cobro y activación automáticos, y da herramientas de estudio (apuntes, repaso con FSRS, cuestionarios y clases en video). Reemplaza a studiare.mx desde el 11 de enero de 2027 (D-152). La parte del ENARM queda apagada con VITE_AUDIENCE y se retoma después para los mismos alumnos.
El plan vigente es docs/PLAN_PREGRADO.md y manda sobre V5, V4 y V3 donde no coincidan.
```

Agregar a Reglas que no se rompen

```
- Los libros de dinero y de créditos (commission_ledger y credit_ledger), los intentos de cuestionario y la bitácora de accesos solo se agregan. Nunca se editan ni se borran. Los saldos salen de sumar
- Ningún precio se escribe en el código, en las pruebas de producción ni en los textos legales. Vive en product_prices y lo cambia el admin
- El navegador nunca recibe el id de un video, la ruta de un PDF ni la respuesta correcta de un cuestionario sin acceso vigente. Salen solo de funciones del servidor que revisan has_access
- La atribución de cada alumno (user_attribution) se escribe una vez al crear la cuenta y no cambia. El alumno no ve su promotor
- Los datos de los alumnos migrados viven fuera del repo y nunca viajan al modelo de IA ni al chat
- Una construcción sirve a una audiencia. Las pruebas que solo son del ENARM y se rompan se apartan a tests/enarm-en-pausa, nunca se borran. Los identificadores guardados con enarm no se renombran
- Cuatro acciones piden el sí expreso de Ricardo en ese momento. Cambiar la base de datos real, Stripe en modo real, publicar la app y enviar correos a alumnos
```

Reemplazar en Reglas que no se rompen

```
- Nada de chat libre con IA ni predicción de calificaciones ni del puntaje de ningún examen
- En pregrado los cuestionarios los publica el instructor sin cola de revisión. Toda etiqueta de sesgo que proponga la IA lleva la leyenda de generada por IA hasta que el instructor la corrige
```

Reemplazar los tres primeros puntos de Filosofía del producto por

```
- En pregrado el objetivo es entender y retener ciencias básicas para aprobar, con clases, cuestionarios, apuntes y repaso espaciado en un mismo lugar, y que la compra y el acceso funcionen solos
- Los sesgos cognitivos se conservan para los simuladores de Premium. La IA propone la etiqueta y el instructor la corrige
- La filosofía del ENARM (descarte, imperfección a propósito, muestreo por sesgos) queda en pausa con su parte del código
```

### 9.2 Decisión nueva para `DECISIONES.md`

```
### D-152. Studiare pregrado reemplaza a studiare.mx con cobro y activación automáticos
- Fecha 2026-12-08. Origen R, entrevista con Ricardo
- Se aplica. Producto para pregrado en ciencias básicas, catálogo en materia, bloque y clase, compra en los tres niveles con pago único de Stripe (tarjeta, OXXO y SPEI) y acceso por 12 meses configurable por producto
- Se aplica. Plus, Pro y Premium como suscripciones. Plus y Pro abren en enero si hay precios el 22 de diciembre, si no quedan detrás de bandera. Premium con la IA, después
- Se aplica. Dueño y responsable Francisco (Paco), persona física. Dinero y dominio a su nombre. Cuentas técnicas a nombre de Ricardo
- Se aplica. Videos en Bunny Stream con dirección firmada y marca de agua de la app. Una sesión activa y dos dispositivos
- Se aplica. Promotores con enlace y cadena heredada, 20 y 10 % en dinero sin límite de niveles ni de tiempo, corte mensual pagado a mano. Créditos de 10 % al alumno que invita, 1 a 1 en pesos, vencen a 12 meses, cubren hasta la mitad, se entregan a 7 días
- Se aplica. Tres paneles, alumno, instructor y administrador. Cuestionarios publicados por el instructor sin cola de dos médicos
- Se aplica. Migración de los 236 alumnos con sus compras y 12 meses, un correo el 11 de enero
- Se aplica. ENARM apagado con VITE_AUDIENCE. Sus pruebas se apartan si se rompen, no se borran
- Se aplica. Enmienda a D-151. V5 se reordena según la tabla de PLAN_PREGRADO, sección 9.3
- Sigue abierto. Precios, valores de créditos por reseña y materia, retenciones y base de comisión, promotor dentro de otra cadena
```

### 9.3 Cómo quedan `PLAN_V5.md` y `PLAN_V4.md`

| Entregable | Estado | Qué cambia |
|---|---|---|
| V5 §0 meta de lanzamiento con cobro | Se reorienta | El lanzamiento es el 11 de enero, sin betas previas |
| V5 §0 médicos revisores y 300 preguntas | En pausa | En pregrado publica el instructor |
| V5 §2 meta de racha y modo oscuro | Sigue | Sin cambio |
| V5 §2 Urgencias gratis y permiso de calibración | En pausa | Son del ENARM |
| V5-B0 defectos y pruebas sensibles al reloj | Sigue | Solo lo que toca pantallas de pregrado. El resto se aparta |
| V5-B0 rama estable `beta-5` | En pausa | La reemplaza la rama de integración |
| V5-B0b correo y contraseña | Se reorienta | Es A1, con código en dispositivo nuevo |
| V5-B1 servidor real | Sigue | Es A2, más el plan de pregrado |
| V5-B2 Resend, Pages, Sentry | Sigue | Dominio a nombre de Paco. PostHog en pausa |
| V5-B3 beta de 5 | Se reorienta | La reemplazan las pruebas de Ricardo y Paco del 3 al 10 de enero |
| V5-B4 contenido validado, Sheet, Paco y Fer | En pausa | El contenido es el de Paco, publicado por instructor |
| V5-B5 dispositivo por cuenta | Se reorienta | Es A1, con dos dispositivos |
| V5-B5 el resto de robustez | En pausa | Después de la apertura |
| V5-B6 beta de 20 a 50 | En pausa | La apertura la reemplaza |
| V5-B7 legal y cobro real | Se reorienta | Es G2 y B1, con Stripe de Paco y pago único |
| V5-B8 fase 3 | En pausa | Del ENARM |
| V5-B9 lanzamiento | Se reorienta | Es H1 y la apertura del 11 |
| V5 §4 lista del día 1 | Se reorienta | Lo de dinero a Paco, lo técnico a Ricardo |
| V4-B9 cuentas de Ricardo | Se reorienta | Se divide entre Paco y Ricardo, sección 10 |
| V4-B10 auditoría final | Se reorienta | Es H1 |
| V4 secciones de Anki, C2 y apariencia | Sigue | Ya están en el código y se reutilizan |

---

## 10. Pendientes con fecha límite

### De Paco

| # | Qué | Fecha límite | Qué bloquea |
|---|---|---|---|
| 1 | Comprar el dominio a su nombre | 12 de diciembre | Correo de la app y de migración (M3) |
| 2 | Nombre completo, domicilio y régimen fiscal | 15 de diciembre | Textos legales finales (G2) y Stripe |
| 3 | Videos originales o acceso a YouTube Studio para bajarlos | 15 de diciembre | Subida a Bunny (C1, M1). Sin ellos, respaldo en YouTube |
| 4 | Stripe abierta, en verificación, con Ricardo como desarrollador | 18 de diciembre | Llaves propias y cobro real del 5 de enero |
| 5 | Precios de Plus y Pro | 22 de diciembre | Si no llegan, quedan escondidos |
| 6 | Precios de clase, bloque y materia, y duración si no es 12 meses | 3 de enero | Vender. El código no espera |
| 7 | Decidir los 10 cursos dudosos y si se publican los 16 privados | 5 de enero | Catálogo final (M1) |
| 8 | Respuestas de las 17 de completar, la vacía y las 12 de varias correctas | 10 de enero, o después con aviso | Que esas preguntas califiquen |
| 9 | Contador. Facturación, retenciones a promotores y base de la comisión | 31 de enero | Pago del primer corte. No bloquea la apertura |
| 10 | Página de citas de Google Calendar | 5 de enero | Asesorías (G3) |
| 11 | Revisar su contenido | 5 al 10 de enero | Publicar cada materia |
| 12 | Valores de créditos por reseña y por materia | Cuando quiera | Nada, quedan apagados |

### De Ricardo

| # | Qué | Fecha límite | Qué bloquea |
|---|---|---|---|
| 13 | Regla de promotor dentro de otra cadena. Recomiendo que el nuevo promotor tome a sus invitados y el anterior no cobre de ellos | 20 de diciembre | E1 y E2 |
| 14 | Crear Bunny Stream y decir a nombre de quién se paga | 10 de diciembre | C1 |
| 15 | Crear Resend y poner sus registros cuando exista el dominio | 13 de diciembre | M3 |
| 16 | Supabase Pro y token de Cloudflare Pages | 20 de diciembre | Compuerta 1 y publicación |
| 17 | Exportar alumnos y compras a un archivo fuera del repo | 6 de enero | M2 real |
| 18 | Abogado para los textos legales y el programa de promotores | 8 de enero | Publicar sin la marca de borrador |
| 19 | Las cuatro compuertas | 27 de diciembre, 3, 5, 9, 10 y 11 de enero | Cada paso real |
| 20 | Cerrar las ventas del sitio viejo el 11 y redirigir el 10 de febrero | 11 de enero | Que no se venda dos veces |

---

## 11. Riesgos

| Riesgo | Mitigación |
|---|---|
| Videos sin originales | Respaldo en YouTube no listado detrás de candado y marca, por clase, y reemplazo después |
| Stripe de Paco sin verificar a tiempo | Todo en modo prueba. La compra real se corre al primer día verificado |
| Sin dominio no sale el correo del 11 | Comprar el 12 de diciembre. Si no, el correo se manda desde la cuenta de Paco a mano en lotes, sin datos de la app |
| Firma del reproductor de Bunny en el plan básico no verificada | Prueba el día 10. Si no existe, se ocultan los ids y se revisa el origen de reproducción permitido en Bunny |
| Marca de agua que desaparece en pantalla completa | Pantalla completa propia sobre el contenedor |
| La cadena b11 a f2 falla en real | Ensayo completo antes y dry-run. Si falla, se detiene y no se parcha a mano |
| Error en los libros de dinero | Solo agregar, disparadores que niegan cambios, pruebas de cada caso y Opus |
| Reembolsos de OXXO quizá no se pueden hacer por Stripe | Verificar en su documentación. Si no, transferencia a mano registrada en el libro |
| Cuentas compartidas | Una sesión, dos dispositivos, código en dispositivo nuevo, avisos al admin. Es freno, no barrera |
| Atribución perdida si E1 se atrasa | Registrar el enlace va en el primer grupo del corte |
| Romper algo por apagar ENARM | Bandera de construcción, pruebas apartadas y nunca borradas |
| 24 días con fiestas de por medio | Carriles en paralelo y orden de corte fijo |
| Gasto fijo | Supabase Pro unos 25 USD, Bunny unos 20 USD, Resend gratis, Cloudflare gratis, dominio al año. Cerca de 850 pesos al mes, debajo del tope de 1,500 |

Para que lo vea un abogado o contador (sin asesoría)
- Vencer a 12 meses lo que se vendió de por vida puede traer quejas ante Profeco. Abogado
- Comisiones sin límite de niveles pueden parecer un esquema multinivel o piramidal. Abogado
- Retenciones de ISR e IVA al pagar comisiones a personas físicas. Contador
- Facturación como persona física, régimen y si el precio con IVA incluido aplica. Contador
- Aviso de privacidad nuevo para los 236 migrados, con la nueva finalidad, antes de su primer uso. Abogado
- La marca de agua con el correo es tratamiento de datos personales y va en el aviso. Abogado
- Créditos que vencen y no se canjean por dinero, con sus reglas en los términos. Abogado
- La regla de devolución con 10 % visto debe estar clara antes de pagar. Abogado
- Contrato con cada promotor. Abogado y contador

---

## 12. Primer día, 9 de diciembre

Arrancan en paralelo
- **F0**, base de pregrado, que abre la ruta crítica y deja a cada carril sus archivos
- **A1**, correo y contraseña, que no necesita el contrato de datos
- **G2**, textos legales de persona física, con los datos pendientes como variables
- **G1**, portada y textos de pregrado sobre el diseño D-150
- **M1**, tubería de contenido en seco con los JSON del sitio viejo
- **A2**, preparar el proyecto de ensayo de Supabase, solo lectura del real

El 10 entran F1 y la prueba de firma de Bunny de C1. Ese mismo día, Ricardo crea Bunny y Resend, y Paco compra el dominio a más tardar el 12.
