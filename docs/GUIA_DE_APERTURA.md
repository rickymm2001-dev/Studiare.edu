# Guía de apertura de Studiare

Para Ricardo y para Paco. Escrita el 2026-12-11, sobre lo que dicen los documentos del repo ese día. Es la lista, en orden, de todo lo que falta hacer a mano para abrir al público el 11 de enero de 2027. Está pensada para tenerla en una pantalla y el panel (Supabase, Cloudflare, Stripe, Bunny o Resend) en la otra. Ninguno de los dos tiene que programar.

Esta guía no repite el detalle técnico. Cuando hace falta, enlaza a la sección exacta de otro documento.

## Cómo leerla

- Cada paso tiene su casilla `- [ ]` para ir marcando
- **Quién** dice quién lo hace. Ricardo se encarga del cómputo (Supabase, Cloudflare, dominio, Bunny, Resend, funciones, migraciones, contenido). Paco se encarga del dinero (cuenta de Stripe, datos bancarios y fiscales, productos y precios, OXXO y SPEI, devoluciones)
- Una etiqueta **[SÍ DE RICARDO]** marca un paso que cambia algo real y que una sesión de Claude solo hace si Ricardo dice sí en ese momento y por escrito en el chat. Son las cuatro cosas de siempre. Cambiar la base real, Stripe en modo real, publicar la app y enviar correos a alumnos
- Una etiqueta **[LA SESIÓN LO PUEDE HACER]** marca un paso que Ricardo puede pedirle a una sesión de Claude. Si además lleva **[SÍ DE RICARDO]**, la sesión espera su sí antes de tocar nada
- Un paso sin **[LA SESIÓN LO PUEDE HACER]** se hace a mano en el panel, porque lleva una llave o un dato personal que ninguna sesión debe ver
- Un dato marcado **por confirmar** no está en el repo. Al lado dice dónde se confirma
- Primera vez que sale un término en inglés, va explicado en pocas palabras

Reglas que valen para todo el documento.

- Nunca pegues una llave, un token ni una contraseña en el chat. Cada valor secreto se pega directo en el panel que lo usa (Supabase, Cloudflare, Stripe, Bunny o Resend)
- Ningún precio vive en el código ni en esta guía. Los precios los pone el admin en la base (`product_prices`)
- Si algo sale en rojo, se detiene y se avisa. No se parcha a mano

## Resumen de una pantalla

Orden recomendado. Los bloques 2, 6 y 7 tienen esperas largas (DNS, activación de Stripe, cuenta de Bunny), así que conviene arrancarlos primero y avanzar los demás mientras tanto.

| # | Bloque | Quién | Por qué va en este lugar |
|---|---|---|---|
| 0 | Antes de empezar | Los dos | Cuentas, roles y la llave de acceso de Supabase |
| 1 | Direcciones del sitio y variables | Ricardo | Todo lo demás (pagos, correos, entrada) regresa a estas direcciones |
| 2 | Resend, el correo | Ricardo | Sin él, el tope de correos por hora vuelve a dejar fuera a quien entra. El DNS tarda |
| 3 | Migraciones pendientes | Ricardo | La base debe estar lista antes de publicar funciones y del webhook |
| 4 | Publicar las Edge Functions y comprobar | Ricardo | El webhook de Stripe necesita que la función exista |
| 5 | Seguridad y dueño | Ricardo | Antes de nombrar admins, y antes de que alguien toque precios o contenido |
| 6 | Bunny, el video | Ricardo | Depende de las funciones del bloque 4. La cuenta tarda |
| 7 | Stripe en modo real | Paco y Ricardo | Necesita funciones publicadas, direcciones puestas y correo listo |
| 8 | Precios | Paco decide, un admin carga | Los precios de planes necesitan los Price de Stripe del bloque 7 |
| 9 | Contenido | Ricardo y Paco | Se revisa con el admin ya funcionando |
| 10 | Banderas que nacen apagadas | Ricardo | Cada una pide algo de los bloques anteriores |
| 11 | Prueba final con compra real pequeña | Los dos | Solo con todo lo anterior en verde |
| 12 | Día de apertura y cómo regresar | Los dos | Cierre |
| | Dudas que encontré | | Contradicciones entre documentos, con recomendación |

Fechas previstas por el plan de pregrado (`docs/PLAN_PREGRADO.md`, sección 7 y 10), por si ayudan a repartir el trabajo.

- 27 de diciembre. Compuerta 1, aplicar a la base real
- 3 de enero. Compuerta 3, publicar en modo prueba para que Ricardo y Paco prueben. Paco carga precios
- 5 de enero. Compuerta 2, Stripe en modo real y compra chica de Ricardo con su devolución
- 9 de enero. Compuerta 1, importar a los alumnos migrados
- 10 de enero. Compuerta 3, publicar la versión de apertura
- 11 de enero. Compuerta 4, correo a los alumnos migrados. El sitio viejo deja de vender

## Estado de partida, según el repo

Esto es lo que dicen `PROGRESS.md` y `deploy/a2.json` al 2026-12-11. Se verifica de nuevo en el bloque 3 antes de escribir nada.

Actualización del 17 de diciembre de 2026, leída del registro de migraciones y de la lista de funciones del proyecto real. Lo de abajo se conserva como historia y donde no coincida manda esto.

- La base real tiene todo el repo hasta `20270120000001_playback_binge_alert`, menos `20270118000001_stale_checkouts` (espera las compras de prueba de Stripe). Faltan además las de la tanda del 17 de diciembre, `20270121000002` a `20270121000005`, `20270121000008` y `20270121000009`, que piden el sí de Ricardo
- Funciones publicadas. `create-cart-checkout`, `payment-webhook-stripe`, `payment-webhook-mercadopago`, `send-emails`, `lesson-playback`, `lesson-progress`, `lesson-file-upload`, `create-checkout`, `create-portal-session`, `cancel-subscription`, `admin-reset-mfa` y `stripe-config-check`
  - Aviso. `create-checkout`, `cancel-subscription` y `create-portal-session` responden 410 desde el 21 de diciembre de 2026, porque Ricardo las retiró. No las vuelvas a publicar sin su sí. Su código sigue en el repo y ningún plan de `deploy` las lleva
- Funciones del repo sin publicar. `email-unsubscribe` (los correos ya enlazan a ella), `lesson-file`, `create-course-checkout`, `course-refund`, `analytics-flush`, `lesson-video-upload`, `bank-sync`, `ai-proxy`, `ai-batch`, `create-plan-checkout` y `monitoring-test`
- La imagen para compartir ya no dice ENARM (`scripts/generate-og-image.ts`)

- La base real tiene aplicado hasta `20270101000001_course_waitlist` más `20261230000002_pro_ai`
- Están sin aplicar `20270103000001_role_audit_direct`, `20270103000002_delete_my_data_waitlist`, `20270103000003_my_order_access` y `20270103000004_course_payment_instructions`
- Las funciones de compra no están publicadas. Siguen publicadas las anteriores (entre ellas `admin-reset-mfa`, `create-checkout`, `create-portal-session`, `payment-webhook-stripe` y `cancel-subscription`), pero eso es por confirmar en el panel de Supabase, Edge Functions
- La base real tiene 3 cuentas, todas de alumno, sin dueño ni admin, y `requireMfa` no existe
- Seis materias cargadas y publicadas, sin precio. `prueba-uno` y `prueba-dos` siguen publicadas
- El dominio `studiare.com.mx` ya apunta a Cloudflare Pages (proyecto `studiare`, conectado por Git) con la entrada y la tienda cargando. Producción sale de la rama `p-convergencia`, que une `main` con la portada pública. Cuando su CI pase, sube a `main` y a `pregrado/integracion`. Ya no sale de `p-a1-acceso`
- Stripe, Bunny y Resend no tienen cuenta real configurada para pregrado (por confirmar con Paco y con Ricardo, plan de pregrado sección 10, filas 4, 14 y 15)

---

## Bloque 0. Antes de empezar

**Quién.** Los dos.

**Tener a la mano.** Un gestor de contraseñas, el celular con la app de autenticación y el correo de cada cuenta.

- [ ] Los dos activan la verificación en dos pasos en GitHub, Supabase, Cloudflare, Stripe, Resend, Bunny y en la cuenta donde está el dominio. Guardan los códigos de respaldo en su gestor de contraseñas (`docs/PENDIENTES_DE_RICARDO.md`, paso B17.1)
- [ ] **Paco.** Su cuenta de Stripe existe o se empieza ya. La activación de una cuenta nueva puede tardar días, por eso se hace primero (bloque 7)
- [ ] **Paco.** Invita a Ricardo a su cuenta de Stripe con un rol que le permita crear llaves restringidas y ver webhooks. El rol exacto es por confirmar en Stripe, Settings, Team and security, Team. Plan de pregrado, fila 4 de pendientes de Paco, dice «con Ricardo como desarrollador»
- [ ] **Ricardo.** Supabase en plan Pro, que da copias diarias y evita que el proyecto se pause (`docs/GUIA_DE_CUENTAS.md`, punto 1, y fila 16 del plan de pregrado). Se confirma en Supabase, Project Settings, Billing. **[SÍ DE RICARDO]** porque es un gasto
- [ ] **Ricardo.** Crea su token personal de Supabase. En supabase.com, Account, Access Tokens, Generate new token. Es la llave con la que la herramienta de despliegue escribe migraciones y publica funciones. No va en el chat ni en ningún archivo. Se usa solo en su propia terminal (ver bloque 3)

**Cómo saber que quedó bien.** Entras con segundo factor a cada cuenta. Paco ve a Ricardo en el equipo de Stripe.

**Si falla.** Si Stripe tarda en activar la cuenta de Paco, todo el bloque 7 se queda en modo prueba y la compra real se corre el primer día verificado. Es el riesgo que el plan de pregrado ya prevé (sección 11).

---

## Bloque 1. Direcciones del sitio y variables

**Quién.** Ricardo.

**Tener a la mano.** Acceso a Cloudflare y a Supabase. La dirección del sitio, `https://studiare.com.mx`.

**Por qué va primero.** Las direcciones de regreso de los pagos, de los correos y de la entrada salen de estos valores. Si se cambian después, las pruebas de compra regresan a la dirección equivocada.

### 1.1 Variables del sitio en Cloudflare Pages

Hoy el sitio se construye en Cloudflare con la conexión de Git del proyecto `studiare` (`PROGRESS.md`, entrada del 2026-12-10), no con el flujo de GitHub. Las variables se ponen en Cloudflare, Workers & Pages, proyecto `studiare`, Settings, Variables and Secrets. Hay dos pestañas, Production y Preview.

Production.

- [ ] `VITE_APP_ENV` con el valor `production`. Ya puesta
- [ ] `VITE_SUPABASE_URL`, la dirección del proyecto. Ya puesta
- [ ] `VITE_SUPABASE_ANON_KEY`, la llave pública (anon o publishable) del proyecto. Ya puesta. Es pública por diseño. No es la llave de servicio
- [ ] `VITE_LEGAL_NAME`, `VITE_LEGAL_ADDRESS`, `VITE_PRIVACY_EMAIL` y `VITE_SUPPORT_EMAIL`. Son los datos de Paco (nombre completo, domicilio, correo de privacidad y de ayuda) que salen en los textos legales. Si faltan, el alumno lee un texto neutro. Por confirmar si ya están puestas. Los datos los entrega Paco (plan de pregrado, fila 2 de sus pendientes)
- [ ] `SITE_URL` con `https://studiare.com.mx`, sin diagonal al final y sin ruta. **Esta se pone el día de apertura (bloque 12), no antes.** Mientras no exista, el sitio le pide a Google que no lo indexe, a propósito
  - Desde el 25 de diciembre de 2026, aun sin `SITE_URL`, el build de producción pide la imagen para compartir a `https://studiare.com.mx/og-image.png` (`DEFAULT_SHARE_SITE` en `scripts/site-files.ts`), porque WhatsApp, Facebook y X no siguen una ruta relativa y la vista previa salía sin imagen. Solo cambia la imagen. El canonical, og:url, robots.txt y el sitemap siguen esperando `SITE_URL`, y el sitio sigue sin dejarse indexar
- [ ] No pongas `VITE_STRIPE_PUBLISHABLE_KEY`. Solo sirve para los botones de Apple Pay y Google Pay, que están apagados (bandera `expressWallets`)
- [ ] No hace falta `VITE_AUDIENCE`. Sin ella, el sitio se construye como pregrado. Tampoco `VITE_POSTHOG_*` ni `VITE_SENTRY_DSN`, que están en pausa

Preview (las vistas previas de cada rama).

- [ ] Por ahora, nada de llaves reales. `docs/PUBLICACION.md` dice que una vista previa se construye como demostración y no toca la base real. `PROGRESS.md` anota que faltaría poner ahí la dirección y la llave pública de Supabase. Es una decisión de Ricardo, ver «Dudas que encontré», número 6. Recomendación, dejar las vistas previas sin la base real hasta la apertura

### 1.2 Direcciones de regreso en Supabase Auth

En Supabase, Authentication, URL Configuration.

- [ ] Site URL con `https://studiare.com.mx/`
- [ ] Redirect URLs con `https://studiare.com.mx/` y `https://studiare.com.mx/bienvenida/crear-contrasena`. Esta segunda es la página para que los alumnos migrados creen su contraseña (`docs/DESPLIEGUE.md`, sección Pregrado, lista de comprobación 2)
- [ ] Las direcciones locales (`http://localhost:5173/**`, `http://127.0.0.1`) pueden quedarse mientras se prueba. Quitarlas al abrir es opcional. Por confirmar con Ricardo
- [ ] **Nunca** un comodín ni una dirección de `pages.dev`. Cualquiera puede publicar una página en un subdominio de `pages.dev` y llevarse el token de quien entre ahí

### 1.3 Secretos `APP_URL` y `APP_ORIGINS` de las funciones

En Supabase, Edge Functions, Secrets.

- [ ] `APP_URL` con la dirección pública del sitio y la barra final, `https://studiare.com.mx/`. Hoy vale `127.0.0.1` para la app local (`PROGRESS.md`). Con ese valor, el regreso de un pago caería en la computadora de quien programa. Este valor se cambia antes de cualquier compra de prueba
- [ ] `APP_ORIGINS` con `https://studiare.com.mx`, sin comodines, sin ruta y sin `pages.dev`. Según `PROGRESS.md` ya tiene el dominio. Se confirma
- [ ] **[LA SESIÓN LO PUEDE HACER]** Las dos son direcciones públicas, así que una sesión puede ponerlas con el plan `b17` de la herramienta de despliegue y un archivo local `private/b17-secrets.json`. Detalle en `docs/DESPLIEGUE.md`, sección «B17, orígenes por secreto y llaves nuevas de Supabase». **[SÍ DE RICARDO]** porque cambia secretos del proyecto real

**Cómo saber que quedó bien.**

- Abres `https://studiare.com.mx` en una ventana de incógnito y carga con candado
- La sesión puede correr `npm run smoke -- https://studiare.com.mx --strict` y lo confirma (`docs/PUBLICACION.md`, sección 11). **[LA SESIÓN LO PUEDE HACER]** Solo lee. Antes de `SITE_URL` marcará que el sitio pide no indexarse, lo cual es lo esperado hasta el bloque 12

**Si falla.** Si un regreso de entrada cae en otra dirección, revisa Site URL y Redirect URLs. Si las funciones contestan error de origen, revisa `APP_ORIGINS` (sin diagonal final y sin ruta).

---

## Bloque 2. Resend, el correo

**Quién.** Ricardo. Paco solo si el dominio de correo está a su nombre.

**Tener a la mano.** Acceso al DNS de `studiare.com.mx` (está en Cloudflare), un correo de Ricardo para recibir pruebas y los archivos de `supabase/templates`.

**Por qué va pronto.** Con el correo integrado de Supabase hay un tope muy bajo de correos por hora. Ya dejó fuera a Ricardo el 2026-12-10 (`PROGRESS.md`, `over_email_send_rate_limit`). Los registros DNS tardan desde minutos hasta unas horas en verificarse.

Detalle completo en `docs/DOMINIO_Y_CORREO.md`, secciones 3 y 4, y en `docs/CORREO.md`.

### 2.1 Dominio de envío

- [ ] Crear cuenta en resend.com. Resend en plan gratis da 3,000 correos al mes. Pasar a Pro antes de abrir es un gasto y lo decide Ricardo
- [ ] En Resend, Domains, Add Domain, escribir `mail.studiare.com.mx` (un subdominio, no el dominio solo, para proteger la reputación del correo normal)
- [ ] Copiar cada registro de la pestaña Records a Cloudflare, DNS, Add record, **con el proxy apagado (nube gris)**
- [ ] En Resend tocar Verify DNS Records. Debe decir Verified
- [ ] Cuando esté verificado, agregar en Cloudflare un registro TXT de nombre `_dmarc`. Solo puede haber uno por dominio. El valor lo explica `docs/DOMINIO_Y_CORREO.md`, sección 3.1, punto 5

### 2.2 Dos llaves, cada una en su lugar

En Resend, API Keys, crear dos llaves con permiso de envío (Sending access) y solo para ese dominio. Cada llave se muestra una sola vez.

- [ ] Llave `supabase-smtp`. Se pega en Supabase, Authentication, SMTP Settings
- [ ] Llave `funciones`. Se pega en Supabase, Edge Functions, Secrets, con el nombre `RESEND_API_KEY`
- [ ] En los mismos secretos, `EMAIL_FROM` con el nombre y la dirección de envío de ese subdominio, y `SUPPORT_EMAIL` si hay buzón de ayuda (puede ser el reenvío gratis de Cloudflare Email Routing, `docs/DOMINIO_Y_CORREO.md`, sección 6)

### 2.3 SMTP de Supabase Auth

En Supabase, Authentication, SMTP Settings.

- [ ] **[SÍ DE RICARDO]** Enable Custom SMTP. Sender email una dirección de `mail.studiare.com.mx`, Sender name `Studiare`, Host `smtp.resend.com`, Port `465`, Username `resend` y Password la llave `supabase-smtp`
- [ ] Authentication, Rate Limits. Al guardar el SMTP propio, Supabase baja el tope a 30 correos nuevos por hora. Súbelo antes de abrir, porque el día 11 entran los alumnos migrados y los nuevos. El valor lo decide Ricardo (por confirmar)

### 2.4 Plantillas y reglas de Auth

En Supabase, Authentication, Emails.

- [ ] Pegar `supabase/templates/confirmation.html` en Confirm signup, con asunto sugerido «Verifica tu correo en Studiare»
- [ ] Pegar `supabase/templates/magic_link.html` en Magic Link, con asunto «Tu código para entrar a Studiare»
- [ ] Pegar `supabase/templates/recovery.html` en Reset Password, con asunto «Tu código para cambiar tu contraseña de Studiare»
- [ ] Cada plantilla debe conservar el código con `{{ .Token }}`, porque la app pide escribirlo
- [ ] Email OTP Length entre 6 y 10 dígitos
- [ ] Confirmación de correo prendida, cambio de correo seguro prendido y enlace manual de identidades apagado (`docs/SUPABASE.md`, A1)
- [ ] Vigencia del código de correo (OTP expiry). Subirla a 24 horas **antes del correo de migración**, porque el enlace para crear contraseña dura lo mismo que el código y por omisión es una hora. **[SÍ DE RICARDO]**. Ver «Dudas que encontré», número 12

### 2.5 Interruptor de envío

- [ ] `email_delivery` en la base nace apagado. Se prende en el panel de admin, Plataforma, Correos y alertas, o con SQL. **[SÍ DE RICARDO]** cada vez, porque es enviar correos. Para la prueba final del bloque 11 se prende solo para correos a la bandeja de Ricardo. Los correos a alumnos son la compuerta 4 (bloque 12)

**Cómo saber que quedó bien.**

- En Resend el dominio dice Verified
- Pides un código de acceso a un Gmail de Ricardo. Llega en menos de un minuto. En Gmail, Mostrar original, dice SPF PASS, DKIM PASS y DMARC PASS
- Tres correos de Auth (confirmar cuenta, código, recuperar contraseña) llegan a una cuenta ajena al equipo y sin caer en spam (`docs/CORREO.md`, Prueba pendiente)

**Si falla.** Resend no verifica casi siempre por un registro con la nube naranja o con el nombre repetido (`mail.studiare.com.mx.studiare.com.mx`). Apaga el proxy, corrige el nombre y vuelve a verificar. Si llega a spam, revisa SPF, DKIM y DMARC con Mostrar original. Más casos en `docs/DOMINIO_Y_CORREO.md`, «Si algo sale mal».

---

## Bloque 3. Migraciones pendientes de aplicar a la base real

**Quién.** Ricardo. **[SÍ DE RICARDO]** en cada escritura, porque cambia la base real (compuerta 1).

**Tener a la mano.** Su token de Supabase (bloque 0), una terminal en una copia limpia del repo (ver el aviso de abajo) y `deploy/a2.json`.

**Por qué va antes de las funciones.** Las funciones y el webhook llaman a funciones de la base que estas migraciones crean. `payment-webhook-stripe` guarda la ficha de OXXO con `record_course_payment_instructions`, que viene en la migración 4. Si el webhook llega antes que la migración, contesta error 500 y Stripe reintenta.

### 3.1 Qué falta y en qué orden

Van en el orden de su fecha. Son los últimos cuatro pasos del plan `a2`.

| Orden | Migración | Qué trae | Lleva delete o drop |
|---|---|---|---|
| 1 | `20270103000001_role_audit_direct` | Bitácora de cambios de rol hechos directo en la base | Sí, un `drop trigger` |
| 2 | `20270103000002_delete_my_data_waitlist` | Borrar mis datos v5, ahora también quita el registro anticipado. Trae su comprobación | Sí, varios `delete` |
| 3 | `20270103000003_my_order_access` | Hasta cuándo tiene acceso el alumno por cada compra | No |
| 4 | `20270103000004_course_payment_instructions` | Enlace de la ficha de OXXO y de las instrucciones de SPEI de una compra pendiente | No |

### 3.2 Cuál herramienta

El conector de Supabase pide una confirmación humana para toda sentencia con `drop` o `delete`, y una sesión en la nube no tiene dónde darla (`docs/DESPLIEGUE.md`, «Qué resuelve»).

- Recomendación, aplicar las cuatro con la herramienta de despliegue, que respeta el orden, se salta lo ya registrado y revisa su comprobación. Un solo comando para las cuatro
- `PROGRESS.md` dice que la 1, la 3 y la 4 pueden ir con el conector. `deploy/a2.json` dice que la 1 lleva `drop trigger` y que por eso la aplica la herramienta. Ver «Dudas que encontré», número 1

### 3.3 Pasos

- [ ] Trabajar desde una copia limpia del repo en la rama que se va a publicar (`p-convergencia`, o `main` una vez que pase su CI). La copia que usan los guiones viejos de `aplicar-supabase` (`Studiare-despliegue`) está fija en un commit anterior, sin estas cuatro migraciones. Ver «Dudas que encontré», número 5
- [ ] Poner el token en la terminal de Ricardo sin escribirlo en pantalla. En PowerShell

```powershell
$s = Read-Host 'Token' -AsSecureString
$env:SUPABASE_ACCESS_TOKEN = [Runtime.InteropServices.Marshal]::PtrToStringBSTR([Runtime.InteropServices.Marshal]::SecureStringToBSTR($s))
```

- [ ] Ver qué haría, sin escribir nada. **[LA SESIÓN LO PUEDE HACER]** solo si Ricardo lo pide en el chat, porque conectarse al real es decisión suya (`docs/DESPLIEGUE.md`, «Pasada 2»)

```bash
npm run deploy:supabase -- --plan a2 --only migrations --dry-run
```

- [ ] Revisar que diga que aplicaría exactamente esas cuatro y que ninguna comprobación salga en rojo. Si dice otra cosa, se detiene y se avisa
- [ ] **[SÍ DE RICARDO]** Aplicar. **[LA SESIÓN LO PUEDE HACER]** con su sí en el chat en ese momento

```bash
npm run deploy:supabase -- --plan a2 --only migrations --yes
```

- [ ] Cerrar la sesión del token al terminar con `Remove-Item Env:\SUPABASE_ACCESS_TOKEN`. Si sospechas que el token se vio, revócalo en Supabase, Account, Access Tokens, y crea otro

### 3.4 Cómo saber que quedó bien

- La herramienta termina con código 0 y dice que la comprobación de la migración 2 salió en verde
- En Supabase, SQL Editor, solo lectura. Estas consultas las sugiere esta guía a partir de lo que crea cada archivo, no vienen de otro documento. Se corren después de aplicar

```sql
select to_regclass('public.course_payment_instructions') is not null as tabla_de_fichas;
select count(*) as funciones_nuevas from pg_proc
 where proname in ('my_order_access', 'my_payment_instructions', 'record_course_payment_instructions');
select exists (select 1 from information_schema.columns
 where table_schema = 'public' and table_name = 'role_audit' and column_name = 'origin') as bitacora_con_origen;
```

Deben dar `true`, `3` y `true`. El total de migraciones registradas es por confirmar. `PROGRESS.md` anota 79 filas el 2026-12-10, más estas cuatro.

### 3.5 Si falla

- La herramienta se detiene sin escribir lo que sigue. No se parcha a mano ni se pega el SQL en el editor. Se copia el mensaje y se le pasa a la sesión
- Las migraciones no se deshacen solas. Antes de aplicar, confirma en Supabase, Database, Backups, que existe la copia diaria del plan Pro (por confirmar). La 4 solo crea cosas nuevas y la 3 es una función de lectura. La 1 y la 2 reemplazan funciones y por eso es donde más importa la comprobación

---

## Bloque 4. Publicar las Edge Functions y comprobar

**Quién.** Ricardo. **[SÍ DE RICARDO]**, porque cambia el proyecto real y publica funciones que cobran.

**Tener a la mano.** Lo mismo del bloque 3, con el token puesto.

**Por qué va después de las migraciones.** Ver bloque 3. Y antes de crear el webhook de Stripe, porque Stripe necesita una dirección que responda.

### 4.1 Qué se publica

La lista vigente de funciones del plan `a2` es `deploy/a2.json`.

- Las ocho nuevas, todas con la sesión del alumno verificada (verify_jwt en true). `lesson-playback`, `lesson-progress`, `lesson-video-upload`, `lesson-file`, `lesson-file-upload`, `create-course-checkout`, `course-refund` y `create-plan-checkout`
- Las que ya existían y se vuelven a publicar con código nuevo. `payment-webhook-stripe`, `payment-webhook-mercadopago`, `send-emails`, `email-unsubscribe`, `analytics-flush`, `monitoring-test`, `bank-sync`, `ai-proxy` y `ai-batch`. Cada una con el verify_jwt de siempre. Los avisos de Stripe y Mercado Pago, Cron y la IA no verifican sesión porque se identifican por su firma o su ficha
- `create-checkout`, `create-portal-session` y `cancel-subscription` no se publican. Ricardo las retiró el 21 de diciembre de 2026 y contestan 410 a propósito
- `admin-reset-mfa` no está en `a2`. Va en el plan `b9`. Se confirma que esté publicada, porque el bloque 5 la necesita
- Para publicar el webhook con el manejo de `payment_intent.requires_action` hay que hacerlo desde un commit que lo traiga. Ya está en el repo (`supabase/functions/_shared/courseInstructions.ts`)

### 4.2 Pasos

- [ ] Ver qué haría, sin escribir

```bash
npm run deploy:supabase -- --plan a2 --only functions --dry-run
```

- [ ] Revisar la lista de archivos de cada función, su tamaño y su verify_jwt, y que coincidan con lo de arriba
- [ ] **[SÍ DE RICARDO]** Publicar. **[LA SESIÓN LO PUEDE HACER]** con su sí

```bash
npm run deploy:supabase -- --plan a2 --only functions --yes
```

- [ ] Existe un guion `tercera-vuelta.ps1`, pero vive fuera del repo, en `scratch\aplicar-supabase`. Hace tres cosas, ensaya y carga las seis materias, y publica las funciones con la copia fija `Studiare-despliegue`. Las materias ya están cargadas y esa copia no trae el webhook nuevo. No lo uses tal cual. Ver «Dudas que encontré», número 5

### 4.3 Comprobaciones de humo

Las de `docs/DESPLIEGUE.md`, sección Pregrado, punto 6. Se corren en Supabase, SQL Editor, solo lectura. Las más importantes para abrir.

| Qué | Cómo | Debe salir |
|---|---|---|
| Funciones publicadas | Panel de Supabase, Edge Functions, o el resumen final de la herramienta | Las de `deploy/a2.json` en ACTIVE con el verify_jwt del plan |
| Bucket de archivos | `select public from storage.buckets where id = 'lesson-files'` | `false` |
| Sin políticas en el bucket | `select count(*) from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname like 'lesson_files%'` | `0` |
| Panel de cursos | `select to_regclass('public.admin_course_actions') is not null` y entrar a `/admin/cursos` con una cuenta admin | `true` y el panel carga |
| Webhook sin firma | Abrir la dirección de la función en el navegador | Contesta 405. Un POST sin secreto contesta 503 mientras no exista el secreto |
| Video con tres respuestas | Con sesiones reales, una con acceso, una sin acceso y una sin sesión | Con acceso da la dirección, sin acceso solo la razón, sin sesión da 401 |

**Si falla.** Si una función no queda ACTIVE o su verify_jwt no es el del plan, la herramienta se detiene y no sigue con las que faltan. Se anota cuál y se vuelve a correr el mismo comando, que no repite lo ya publicado. La función `bank-sync` programada por Cron falla sin efecto mientras no exista el secreto de Google. Es esperado, el banco del ENARM está apagado.

---

## Bloque 5. Seguridad y dueño

**Quién.** Ricardo.

**Por qué va aquí.** Hoy nadie es dueño ni admin. El admin es quien carga precios y contenido, así que el orden importa. Primero se prende el segundo factor obligatorio para el equipo, después se nombra al dueño y después a los admins. Si se nombra a un admin antes, queda sin segundo factor (`PROGRESS.md`, auditoría de permisos del 2026-12-10).

Detalle en `docs/SUPABASE.md`, sección «Cómo prender el segundo factor del equipo», y en `docs/GUIA_DE_CUENTAS.md`, punto 1.

- [ ] En Supabase, Authentication, Multi-Factor, comprobar que TOTP (App Authenticator) esté activado
- [ ] Confirmar que `admin-reset-mfa` esté publicada (bloque 4)
- [ ] **[SÍ DE RICARDO]** Prender `requireMfa`. En Supabase, SQL Editor. Solo se puede desde el editor o por el dueño con su sesión (un disparador lo impide a otros admins). **[LA SESIÓN LO PUEDE HACER]** solo si hay forma de correr SQL con su sí

```sql
insert into public.platform_settings (key, value) values ('feature_flags', '{"requireMfa": true}')
on conflict (key) do update set value = public.platform_settings.value || '{"requireMfa": true}', updated_at = now();
```

- [ ] **[SÍ DE RICARDO]** Hacerse dueño. Ricardo ya tiene cuenta de alumno. En SQL Editor, con su correo

```sql
update public.user_roles set role = 'owner'
where user_id = (select id from auth.users where email = 'correo-de-ricardo@ejemplo.com');
```

Debe decir 1 row. Si dice 0 rows, el correo no coincide. Hacerse dueño por SQL no deja renglón en la bitácora de roles (pendiente anotado en `PROGRESS.md`)

- [ ] Entrar a la app con esa cuenta. La app pide dar de alta el segundo factor. Escanear el QR con una app de autenticación y escribir el código de 6 dígitos. Guardar los códigos de respaldo
- [ ] Nombrar admins desde `/admin/personas` (Pantalla Personas). Recomendación, nombrar a Paco admin solo si él va a cargar precios y revisar devoluciones. Si no, Ricardo hace esas tareas. Es una decisión de Ricardo. Cada admin da de alta su propio segundo factor
- [ ] Nombrar instructores en `/admin/cursos/instructores`. Los instructores también entran a la regla de segundo factor
- [ ] Activar la protección de contraseñas filtradas en Supabase, Authentication. Pide plan Pro. La ruta exacta del menú es por confirmar en el panel (el asesor de Auth de Supabase ya avisó que está apagada)
- [ ] El gancho Before User Created no se activa antes de abrir el registro. Revisado el 2027-01-01, no está conectado, así que hoy cualquiera puede crear su cuenta aunque `registration_open` diga `false`. Si se activa con ese ajuste en `false`, nadie sin invitación se puede registrar. El orden es primero `registration_open` en `true` (bloque 12.2), después el gancho, si se quiere tener, y al final una cuenta nueva por correo y otra con Google. Está en Authentication, Hooks, tipo Postgres, función `public.before_user_created_hook`
- [ ] Revisar `device_policy.blockSwitching` en la base. Recomendación de `PROGRESS.md`, dejarlo apagado. El aviso al admin de muchos cambios de equipo ya existe sin frenar a nadie

**Cómo saber que quedó bien.**

- Sin el código de tu app de autenticación, no ves el panel de admin
- En `/admin/personas` aparece tu rol de dueño y los admins que nombraste
- Una cuenta de alumno nueva, en incógnito, se puede crear. Sin invitación solo se frena si el gancho está activo y el registro sigue cerrado

**Si falla.** Si pierdes tu segundo factor, la app no deja que el dueño restablezca el suyo. En Supabase, Authentication, Users, abre tu cuenta y borra el factor (`docs/SUPABASE.md`, «Si pierdes tu propio segundo factor»). Para apagar `requireMfa`, el mismo SQL con `false`.

---

## Bloque 6. Bunny, el video

**Quién.** Ricardo. Paco entrega los videos originales o el acceso a YouTube Studio.

**Tener a la mano.** Cuenta de Bunny (por confirmar a nombre de quién se paga, plan de pregrado, fila 14), `docs/VIDEO.md` sección 7 y el dominio del sitio.

**Por qué va aquí.** Las funciones de video (bloque 4) ya existen y contestan `not_configured` hasta que estén sus tres secretos.

### 6.1 La biblioteca y los secretos

- [ ] Crear en Bunny una biblioteca de Stream. Anotar su número
- [ ] En Supabase, Edge Functions, Secrets, pegar `STUDIARE_BUNNY_API_KEY`, la llave de la API de esa biblioteca. A mano, directo en el panel
- [ ] En la misma pantalla, pegar `STUDIARE_BUNNY_TOKEN_KEY`. Es la llave de Token authentication de la página Security de la biblioteca. Su campo dice API key pero **no** es la llave de la API
- [ ] `STUDIARE_BUNNY_LIBRARY_ID` con el número de la biblioteca. Es un dato sin secreto. Se puede pegar en el panel o **[LA SESIÓN LO PUEDE HACER]** con un archivo local `private/a2-secrets.json` y `--secrets-from` (`deploy/a2.json`, campo `secrets`). **[SÍ DE RICARDO]**

### 6.2 Seguridad de la biblioteca

Los cuatro primeros son obligatorios antes de abrir. Sin ellos, quien tenga el id de un video puede bajarlo directo, sin marca de agua.

- [ ] Apagar Direct Play
- [ ] Activar CDN token authentication de tipo path
- [ ] Activar Block Direct URL File Access con Allowed domains, solo `studiare.com.mx`
- [ ] Activar Embed view token authentication en Security
- [ ] Prueba real. `playlist.m3u8` sin token contesta 403. La dirección del reproductor abierta fuera de la app también contesta 403

### 6.3 Los videos

- [ ] Subir los videos a Bunny desde el panel del instructor (usa `lesson-video-upload`) o desde Bunny. Los videos de las seis materias cargadas hoy entraron con su id de YouTube de respaldo (`docs/CARGA_CONTENIDO.md`). Si Paco no entrega los originales, se vende con el respaldo de YouTube detrás del mismo candado y la marca de agua (plan de pregrado, sección 11). Si ya hay originales es por confirmar con Paco (fila 3 de sus pendientes)
- [ ] Anotar el nombre de CDN de la biblioteca solo si se van a usar miniaturas. Va en `VITE_BUNNY_CDN_HOST` de Cloudflare Pages

**Cómo saber que quedó bien.** Los 12 puntos de `docs/VIDEO.md`, sección 7. Los que más importan.

- Con una cuenta con acceso, una clase de prueba reproduce y muestra la marca de agua con el correo
- Con una cuenta sin acceso, la clase solo dice que no hay acceso
- En iPhone y en Android, la pantalla completa mantiene la marca de agua

**Si falla.** `docs/VIDEO.md`, sección 8, lista lo que nunca se verificó contra una cuenta real de Bunny. Que el plan básico acepte firma del reproductor, la fórmula del token, el host del reproductor y el formato de Player.js. Si el plan básico no acepta firma, queda el plan de respaldo y se avisa a Ricardo.

---

## Bloque 7. Stripe en modo real

**Quién.** Paco (cuenta, datos bancarios y fiscales, métodos de pago, devoluciones) y Ricardo (llaves como secretos, endpoint del webhook).

**Tener a la mano.** Cuenta de Paco en Stripe, ya con Ricardo en el equipo (bloque 0), funciones publicadas (bloque 4), `APP_URL` puesta (bloque 1).

**Por qué va aquí.** El webhook necesita una función que responda (bloque 4), los pagos regresan a `APP_URL` (bloque 1) y el correo de compra necesita Resend (bloque 2).

**Regla de oro.** Modo prueba primero, modo real después (compuerta 2). Las llaves y el secreto del webhook cambian **juntos**. Si cambia uno sin el otro, el webhook rechaza todo por firma.

### 7.1 Cuenta real. Solo Paco

- [ ] **Solo Paco.** Activar la cuenta (Activate account en el panel de Stripe). Pide sus datos personales y fiscales (nombre, domicilio, régimen), su cuenta bancaria para recibir pagos y su identificación. Los captura Paco directo en Stripe. Nadie más los escribe y no van en el chat
- [ ] **Solo Paco.** Que su contador confirme facturación, retenciones a promotores y base de la comisión (plan de pregrado, fila 9, no bloquea la apertura) y si el precio con IVA incluido aplica (`docs/STRIPE.md`, «Impuestos y facturas»)
- [ ] **Solo Paco.** En Settings, Payment methods, activar tarjeta, OXXO y transferencias bancarias de México (SPEI, con el cliente en pesos). Stripe puede pedir revisión adicional para OXXO y SPEI. Eso es por confirmar en el panel de Stripe
- [ ] No hace falta activar Apple Pay ni Google Pay. Están apagados
- [ ] **Solo Paco.** Settings, Billing, Customer portal. Guardar la configuración por omisión aunque Studiare use la suya
- [ ] **Solo Paco.** Si se van a vender planes (bloque 10, `coursePlans`), crear en Stripe un producto por plan con un Price recurrente en pesos. Cada producto lleva en su metadata `studiare_plan` con el valor `plus`, `pro` o `premium`, sin eso no se vende (`docs/SUSCRIPCIONES.md`). Los montos los decide Paco y no se escriben aquí
- [ ] **Solo Paco.** Si hay planes, una configuración del portal solo con cancelar al final del periodo, cambiar tarjeta y ver facturas, con el cambio de plan apagado. Su id va en el secreto `STRIPE_PORTAL_CONFIG_COURSE_PLAN`
- [ ] **Solo Paco.** Settings, Billing, Subscriptions and emails. Reintentos de cobro fallido que terminen cancelando la suscripción, nunca en `unpaid` ni pausada

### 7.2 Llaves. Ricardo, directo en el panel

- [ ] En Stripe de Paco, Developers, API keys, Create restricted key. En modo prueba primero, después en modo real
- [ ] Permisos que el código usa (se obtuvieron de las rutas de Stripe que llaman las funciones). Escritura en Checkout Sessions, Customers, Customer portal (billing portal sessions), Subscriptions, PaymentIntents y Refunds. Lectura en Invoices, Prices, Promotion codes y Charges. Si una función contesta un error de permiso de Stripe, se agrega el que falte. La lista de `docs/STRIPE.md` es más corta. Ver «Dudas que encontré», número 4
- [ ] Pegar la llave en Supabase, Edge Functions, Secrets, como `STRIPE_SECRET_KEY`. **[SÍ DE RICARDO]** si es la real
- [ ] Guardar en el gestor de contraseñas las llaves de prueba, por si hay que regresar a modo prueba

### 7.3 Webhook

Un webhook es el aviso que Stripe manda a la función `payment-webhook-stripe` cada vez que pasa algo con un pago. Sin él, un pago por OXXO o SPEI nunca activa el acceso.

En Stripe, Developers, Webhooks, Add endpoint.

- [ ] **[SÍ DE RICARDO]** si es en modo real. URL `https://bkjbcdwglyllizupokqm.supabase.co/functions/v1/payment-webhook-stripe`
- [ ] Versión de la API `2026-09-30.endive`, la misma que manda la app
- [ ] Marcar exactamente estos 17 eventos. Salen del código (`supabase/functions/_shared/payments.ts`, `courseCheckout.ts`, `coursePlans.ts` y `courseRefund.ts`) y de `docs/DESPLIEGUE.md`

| Para qué | Eventos |
|---|---|
| Compra de clase, bloque o materia | `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed` y `checkout.session.expired` |
| Ficha de OXXO y datos de SPEI | `payment_intent.requires_action`. Guarda el enlace de la ficha o de las instrucciones para que el alumno las vuelva a ver. Nunca guarda el número ni la CLABE |
| Devoluciones y disputas | `charge.refunded`, `charge.dispute.created`, `charge.dispute.closed`, `refund.updated`, `refund.failed` y `charge.refund.updated` |
| Planes por suscripción | `invoice.paid`, `invoice.payment_failed`, `customer.subscription.created`, `customer.subscription.updated` y `customer.subscription.deleted` |
| Prueba gratis del ENARM | `customer.subscription.trial_will_end`. El código la lee, aunque el ENARM está apagado |

- [ ] En el endpoint, mostrar el secreto de firma (empieza con `whsec_`) y pegarlo en Supabase, Edge Functions, Secrets, como `STRIPE_WEBHOOK_SECRET`. **[SÍ DE RICARDO]** si es el real
- [ ] El endpoint de prueba que creó la sesión en octubre trae solo doce eventos. Si se sigue usando para la prueba del 3 de enero, hay que agregarle los que faltan. Ver «Dudas que encontré», número 17

### 7.4 Cómo saber que quedó bien

- En el endpoint de Stripe, tocar Send test webhook o reenviar un evento real. La función responde 200. Reenviar el mismo evento no duplica nada (el id del aviso queda registrado)
- En modo prueba, una compra con tarjeta de prueba activa el acceso al instante. Con OXXO o SPEI de prueba el pago se simula desde el panel de Stripe y el acceso llega con el aviso. Las tarjetas de prueba las lista Stripe (la skill `stripe:test-cards` las conoce)
- Antes de modo real, confirmar en modo prueba lo que `docs/STRIPE.md` marca como supuesto (sección «Lo que hay que confirmar en modo prueba», de B1 y de B2). Que OXXO no se reembolsa por API, cómo se reembolsa SPEI y si el dinero llega al banco del alumno o a su saldo en Stripe, y los nombres de los avisos de reembolso fallido y de disputa

### 7.5 Devoluciones, quién hace qué

La política vigente es 7 días naturales desde el pago y menos del 10 por ciento del contenido comprado visto (`docs/STRIPE.md`, B2). Los números viven en la base, no en el código.

- Tarjeta y, si Stripe lo permite, SPEI. Un admin aprueba la solicitud en `/admin/cursos/devoluciones` y la función `course-refund` pide el reembolso. El acceso se quita solo cuando llega `charge.refunded`
- OXXO. Hasta donde se sabe, Stripe no reembolsa OXXO por API. **Paco** hace la transferencia por su cuenta, anota la referencia en el panel y solo entonces se quita el acceso. Los datos bancarios del alumno no se guardan en la base
- Disputas (contracargos). **Paco** responde en el panel de Stripe cuando llega el aviso al admin
- Dinero fuera de lugar (pago a una orden ya cerrada, pago duplicado). Se devuelve desde Admin, Devoluciones, con la misma función

### 7.6 Pasar de prueba a real

- [ ] **[SÍ DE RICARDO]** El mismo día y en una sola sesión de trabajo. Paso 1, `STRIPE_SECRET_KEY` real. Paso 2, el endpoint real y su `STRIPE_WEBHOOK_SECRET`. Paso 3, comprobar el 200 con un evento reenviado
- [ ] Si se usan, volver a crear los Price y la configuración del portal de planes en modo real, porque los de prueba no existen en el modo real. Sus ids van a los precios (bloque 8)
- [ ] Limpiar lo de prueba de la base real antes de abrir. Existe `supabase/manual/limpiar-pagos-de-prueba.sql` para las filas de pago de prueba del ENARM (`docs/PENDIENTES_DE_RICARDO.md`, «Lo que salió del bloque B0», paso 2). Si ya se corrió es por confirmar. No hay un guion para las órdenes de curso de prueba. Hay que decidir qué hacer con ellas antes de abrir (por confirmar con Ricardo)

**Si falla.** Un webhook que responde 400 casi siempre es un secreto de firma que no coincide con el endpoint (prueba contra real, o endpoint viejo). Un 500 significa que falta una migración o una función. Stripe reintenta, así que se corrige y se reenvía el evento desde el panel. Para volver a modo prueba, se regresan los dos secretos juntos.

---

## Bloque 8. Precios

**Quién.** Paco decide cuánto. Quien sea admin los carga. Ricardo supervisa.

**Por qué va aquí.** Los precios de planes necesitan los Price de Stripe del bloque 7. Los precios de clase, bloque y materia no necesitan ningún Price en Stripe, porque la sesión de pago lleva el monto de la base (`docs/STRIPE.md`, «Sin precios en Stripe»).

Ninguna cifra va en el código, en las pruebas ni en los textos legales. Si Paco no entrega precios a tiempo, los productos se quedan escondidos y no se pueden comprar (plan de pregrado, filas 5 y 6).

### 8.1 Clase, bloque y materia (pago único)

- [ ] El admin entra a `/admin/cursos/productos`
- [ ] Para cada producto, escribe el «Precio en pesos con IVA», de un solo pago. Un producto nuevo nace escondido y sin precio
- [ ] Para mostrarlo en la tienda hace falta un precio vigente. Después se marca «Mostrar en la tienda»
- [ ] La duración del acceso es de 12 meses salvo que Paco decida otra (plan de pregrado, fila 6)
- [ ] Revisar que cada materia, bloque y clase que debe venderse tenga su precio y que lo escondido siga escondido

### 8.2 Planes Pro, Max y Ultra (suscripción)

Solo si Paco decide venderlos. Detrás de la bandera `coursePlans` (bloque 10).

- [ ] El precio recurrente sigue bloqueado en el panel de admin hasta que exista la validación contra Stripe (`docs/SUSCRIPCIONES.md`, «Panel de administración (D2)»). Hoy se carga con SQL, con el sí de Ricardo, siguiendo la sección «Cómo se prende» de ese documento. **[SÍ DE RICARDO]**. **[LA SESIÓN LO PUEDE HACER]**
- [ ] Cada precio recurrente lleva `billing` en `month` o `year`, el monto en pesos y el `stripe_price_id` (empieza con `price_`). La base lo exige para los recurrentes (`product_prices_recurring_has_stripe`)
- [ ] Poner visible el producto del plan
- [ ] La función `create-plan-checkout` comprueba cada vez contra Stripe que el Price esté activo, en pesos, con el monto de la base y con su producto marcado con `studiare_plan`. Si algo no cuadra, no vende

**Cómo saber que quedó bien.**

- En la tienda, sin sesión de admin, solo aparecen los productos con precio
- Un precio mal capturado se corrige agregando un precio nuevo, no editando. La historia de precios se conserva

**Si falla.** Si un Price de planes no cuadra, la tienda no abre el pago y la función lo dice en sus registros (Supabase, Edge Functions, `create-plan-checkout`, Logs).

---

## Bloque 9. Contenido

**Quién.** Ricardo carga y oculta. Paco revisa y decide.

**Por qué va aquí.** Se necesita el admin funcionando (bloque 5) y los precios (bloque 8) para ver la tienda como la va a ver el alumno.

### 9.1 Ocultar lo de prueba

Las materias `prueba-uno` y `prueba-dos` siguen publicadas en la base real y aparecen en la tienda (`PROGRESS.md`). Todo lo suyo lleva una llave que empieza con `prueba-`.

- [ ] **[SÍ DE RICARDO]** Esconderlas desde el panel. Instructor o admin, estado de cada materia en Escondida, y el producto de cada una con «Mostrar en la tienda» apagado. Escondido significa que quien ya lo compró lo sigue viendo, y en estas materias nadie compró nada
- [ ] Alternativa con SQL, la que dejó escrita el propio archivo de la carga (`scratch\aplicar-supabase\materias-de-prueba.sql`, fuera del repo). **[SÍ DE RICARDO]**

```sql
update subjects set status = 'hidden' where legacy_key like 'prueba-%';
update products set visible = false where legacy_key like 'prueba-%';
```

La segunda sentencia usa el nombre de columna que el archivo anota. Se revisa contra la base antes de correrla (por confirmar, el archivo habla de «sus productos»)

- [ ] Recomendación de `PROGRESS.md`, hacerlo después de publicar las funciones de compra, para poder probar con ellas. Luego ocultarlas, para que la tienda muestre solo materias reales

### 9.2 Revisar las seis materias reales

`PROGRESS.md` reporta lo que cargó la sesión madre el 2026-12-10, con conteos que no se comprobaron desde esta guía. Anatomía I (3 bloques, 7 clases), Anatomía II (2 bloques, 17 clases), Biología celular y molecular (5 bloques, 19 clases), Fisiología (3 bloques, 11 clases), Inmunología (2 bloques, 5 clases) y Estudios de laboratorio (1 bloque, 3 clases). Bioquímica se cargó antes.

- [ ] Paco revisa su contenido materia por materia, del 5 al 10 de enero (plan de pregrado, fila 11), y publica cada una al revisar
- [ ] Comparar los conteos de la base contra el reporte de la carga (`docs/CARGA_CONTENIDO.md`, orden 2). Una diferencia se avisa, no se corrige a mano

### 9.3 Pendientes de contenido que lista `PROGRESS.md`

- [ ] Endocrinología por ejes. Sus 3 clases siguen en Bioquímica y el bloque de Fisiología quedó vacío y escondido. Recomendación, moverlas a Fisiología con un paso explícito. **[SÍ DE RICARDO]**
- [ ] Anatomía II, clase Ganglios basales. Trae una duración de 133860 segundos, un error del origen. Se corrige con la duración real del video. Importa para la regla de devolución del 10 por ciento. **[SÍ DE RICARDO]**
- [ ] Fisiología tiene un solo bloque publicado de tres. Confirmar si es lo esperado
- [ ] Anatomía II trae un cuestionario sin preguntas, como viene en el origen. Confirmar con Paco
- [ ] Biología celular. Las 9 clases sueltas van como curso aparte (decisión de Ricardo del 2026-12-10), no están cargadas
- [ ] **Paco.** Decidir los 10 cursos dudosos y si se publican los 16 privados (5 de enero)
- [ ] **Paco.** Respuestas de las 17 preguntas de completar, la vacía y las 12 de varias respuestas correctas (10 de enero, o después con aviso), para que esas preguntas califiquen
- [ ] **Paco.** Videos originales o acceso a YouTube Studio (bloque 6)
- [x] La imagen para compartir `public/og-image.png` ya no trae la palabra ENARM. Se rehízo el 17 de diciembre de 2026 con `scripts/generate-og-image.ts`. El 25 de diciembre se volvió a hacer con el titular que la portada muestra en producción, que habla de cuestionarios y no de simuladores mientras la bandera `partialExam` esté apagada. Si se prende, se vuelve a correr el guion
- [ ] Alumnos migrados. Ver bloque 12

**Cómo saber que quedó bien.** La tienda, vista con una cuenta de alumno, muestra solo materias reales, con su precio, su instructor y sus clases. Una clase de muestra gratis reproduce con sesión.

**Si falla.** La carga de contenido es idempotente, todo lleva `legacy_key` y `on conflict do nothing`, así que se puede repetir sin duplicar. No se carga nada a mano en la base real sin el sí de Ricardo.

---

## Bloque 10. Banderas que nacen apagadas

Una bandera (feature flag) es un interruptor que prende o apaga una parte de la app. Viven en la base, en `platform_settings`, clave `feature_flags`. Las definiciones están en `src/config/featureFlags.ts`. Cada una se prende con SQL en el editor de Supabase, con el sí de Ricardo.

```sql
insert into public.platform_settings (key, value)
values ('feature_flags', '{"nombreDeLaBandera": true}'::jsonb)
on conflict (key) do update
  set value = public.platform_settings.value || '{"nombreDeLaBandera": true}'::jsonb;
```

Para apagarla, el mismo comando con `false`. **[SÍ DE RICARDO]** cada vez. **[LA SESIÓN LO PUEDE HACER]** con su sí. `requireMfa` es la excepción, ver bloque 5.

| Bandera | Nace | Antes de prenderla hace falta | Cuándo |
|---|---|---|---|
| `requireMfa` | Apagada | Bloque 5, `admin-reset-mfa` publicada | Antes de nombrar admins |
| `coursePlans` | Apagada | Precios de planes y sus Price de Stripe (bloques 7 y 8), `STRIPE_PORTAL_CONFIG_COURSE_PLAN`, migración `20261228000001`, funciones `create-plan-checkout`, `payment-webhook-stripe` y `create-portal-session` publicadas, y los cinco eventos de suscripción en el webhook | Solo si Paco decide vender planes. Primero en modo prueba |
| `courseWaitlist` | Apagada | Aviso de privacidad con el tratamiento de esos datos y su versión nueva (lo hace Ricardo con el visto bueno del abogado), condiciones del descuento escritas en `upcoming_courses.terms`, `VITE_SUPPORT_EMAIL` puesta y la migración aplicada. Recomendación de `PROGRESS.md`, todavía no (`docs/REGISTRO_ANTICIPADO.md`) | Después del aviso de privacidad |
| `courseReviews` | Apagada en los tres entornos | Por confirmar. La base ya exige acceso vigente para reseñar. Pantalla de moderación en `/admin/cursos/resenas` | Cuando haya alumnos con acceso |
| `courseBooking` | Apagada en los tres entornos | La página de citas de Google Calendar de cada instructor (plan de pregrado, fila 10 de Paco). El botón solo sale si la base devuelve esa página | Después de la apertura, por confirmar |
| `googleSignIn` | Apagada | Proveedor de Google configurado en Supabase (Google Cloud, cliente OAuth web, dominio autorizado). `docs/SUPABASE.md`, A1 y paso 7 | Solo si se quiere entrar con Google. Existe una rama aparte con entrada con Google y con Apple, sin unir y con banderas apagadas. Sus nombres de bandera, sus pasos y su fecha son por confirmar con la sesión que la hizo. No se prende nada de eso en esta guía |
| `expressWallets` | Apagada | Apple Pay y Google Pay, llave publicable y dominio registrado en Stripe (`docs/STRIPE.md`, B17) | Después de la apertura, si se quiere |
| `freeTrial`, `cashPasses`, `mercadoPago`, `cloudBank`, `medicalEnglish`, `emailReminders` | Apagadas en producción | Son del ENARM o de recordatorios. El ENARM queda apagado con la audiencia | No se prenden para abrir pregrado |
| `paymentsTestMode` | **Prendida** en producción | Aviso de modo prueba de la forma de pago del ENARM. En el código viene prendida por omisión. Se apaga al pasar a Stripe real (`src/config/featureFlags.ts`). Si afecta al pago de cursos es por confirmar | Al pasar a modo real, se revisa |
| Comisiones sobre suscripciones | No existe en esta rama | La rama `p-comisiones-suscripciones` tiene `subscriptionCommissions` y `subscriptionCredits`, sin unir. Falta el reembolso parcial en el webhook y que conteste el abogado sobre el riesgo de parecer esquema multinivel. Por confirmar | No para el 11 de enero |

Otros interruptores que no son banderas de `feature_flags`.

- `registration_open`, el registro abierto. Bloque 12
- `email_delivery`, el envío de correos. Bloque 2 y bloque 12
- Las comisiones de cursos (E2) ya calculan al pagarse una orden. No hay bandera de apagado (`docs/COMISIONES.md`). Si no habrá promotores el 11 de enero, no hay nadie dado de alta y no se genera nada. El alta de un promotor la hace un admin en Personas. El porcentaje y los plazos viven en la base

**Cómo saber que quedó bien.** Se recarga la app y se comprueba la parte que prendiste. Una bandera apagada no pinta nada ni pide nada a la nube.

---

## Bloque 11. Prueba final de punta a punta

**Quién.** Ricardo compra. Paco confirma el dinero en Stripe. **[SÍ DE RICARDO]**, porque es Stripe en modo real y mueve dinero de verdad (compuerta 2, 5 de enero).

**Tener a la mano.** Todo lo anterior en verde. Una tarjeta real de Ricardo. Un producto de bajo precio, que Paco puede dejar escondido para el público o con un precio mínimo propio. Paco decide cuál. Es por confirmar

**Antes.**

- [ ] Prender `email_delivery` para que llegue el correo de compra a la bandeja de Ricardo. Una compra hecha con el envío apagado no recibe correo después, a propósito. **[SÍ DE RICARDO]**
- [ ] `APP_URL` con la dirección real (bloque 1)
- [ ] Modo real de Stripe puesto en llave y secreto juntos (bloque 7)

**Pasos.**

- [ ] Ricardo, con una cuenta de alumno de prueba, abre la ficha del producto y paga con tarjeta real. Va a la pantalla de resultado de la compra
- [ ] En Mis cursos aparece el acceso, y el correo de compra llega (con qué compró, cuánto pagó, hasta cuándo y el botón a Mis cursos)
- [ ] En Stripe, el pago aparece, el webhook muestra 200 en `checkout.session.completed`
- [ ] Ricardo reproduce una clase del producto. Marca de agua visible
- [ ] Ricardo pide la devolución desde su cuenta, dentro de los 7 días y sin pasar del 10 por ciento visto. Un admin la aprueba en `/admin/cursos/devoluciones` y `course-refund` la pide a Stripe
- [ ] Llega `charge.refunded`. La orden queda en devuelta y el acceso desaparece de Mis cursos
- [ ] Opcional, si Paco quiere. Una compra con OXXO y otra con SPEI, también chicas. La ficha de OXXO se puede reabrir desde el pago pendiente (`payment_intent.requires_action` guardó su enlace). La devolución de OXXO va por transferencia a mano de Paco
- [ ] Si un promotor de prueba existe, comprobar su comisión y su reversa (`/admin/cursos/comisiones`)

**Qué mirar.**

- Que `checkout.session.completed`, `charge.refunded` y, en OXXO o SPEI, `payment_intent.requires_action` aparezcan entregados con 200 en el panel de Stripe, Webhooks
- Que no haya incidentes en `/admin/cursos/avisos` (monto distinto, pago después de cerrada la orden, pago duplicado)
- Que el correo no caiga en spam
- Que reenviar un evento desde Stripe no duplique el acceso ni el correo

**Si falla.** No se abre. Se anota qué falló y en qué paso, se corrige en una rama y se vuelve a probar. Una orden de prueba que quedó pagada se devuelve desde Admin, Devoluciones. Si el webhook falla, ver bloque 7. Un incidente de dinero fuera de lugar se resuelve desde Devoluciones (`docs/STRIPE.md`, «Dinero fuera de lugar»).

---

## Bloque 12. Día de apertura y cómo regresar

**Quién.** Ricardo, con Paco atento a Stripe.

### 12.1 Antes del día 11

- [ ] **Alumnos migrados (M2), 9 de enero.** Se exportan del sitio viejo (Ricardo, 4 al 8 de enero), se corre el en seco con el archivo real y se revisan los conteos. Detalle en `docs/MIGRACION-ALUMNOS.md`. **[SÍ DE RICARDO]** para la carga real. Los datos reales viven fuera del repo y nunca van al chat. La carga crea cada cuenta sin contraseña y con acceso por 12 meses desde el 11 de enero
- [ ] Textos legales sin marca de borrador y aviso de privacidad con la finalidad nueva para los migrados y la marca de agua (plan de pregrado, fila 18 y «Para que lo vea un abogado»). Por confirmar el estado con el abogado
- [ ] OTP en 24 horas y tope de correos por hora subido (bloque 2)
- [ ] Un correo de prueba del correo de migración a Ricardo, con `--send --only`. Detalle en `docs/CORREO.md`, «Correo de migración»

### 12.2 Orden del día

- [ ] **[SÍ DE RICARDO]** Publicar la versión de apertura (compuerta 3, 10 de enero). La rama que se publica es `p-convergencia`. Cuando su CI pase, sube a `main` y a `pregrado/integracion`, y Cloudflare Pages publica desde `pregrado/integracion` (`PROGRESS.md`). La sesión pregunta a Ricardo si también lo quiere en `main`, no lo sube por su cuenta. **[LA SESIÓN LO PUEDE HACER]**
- [ ] En Cloudflare Pages, Production, agregar `SITE_URL` con `https://studiare.com.mx` y volver a publicar, para que el sitio se pueda indexar y `robots.txt` y el mapa del sitio salgan bien
- [ ] Correr `npm run smoke -- https://studiare.com.mx --strict`. **[LA SESIÓN LO PUEDE HACER]**
- [ ] **[SÍ DE RICARDO]** Abrir el registro. En `/admin`, engrane de Ajustes del tablero, tarjeta de invitaciones, ahí se abre el registro y se guarda, lo que deja `registration_open` en `true`. Va antes de activar el gancho del bloque 5, nunca después
- [ ] **[SÍ DE RICARDO]** Correo a los alumnos migrados (compuerta 4, 11 de enero). Con `--send --all`, en horario de lectura. Es reanudable y no repite a nadie. Lo corre Ricardo en su terminal. Solo con la prueba del paso anterior en verde y `email_delivery` prendido
- [ ] Cerrar las ventas del sitio viejo el 11 de enero, para no vender dos veces. Se redirige el 10 de febrero (plan de pregrado, fila 20)
- [ ] Prender las banderas que apliquen del bloque 10

### 12.3 Qué mirar el primer día

- Stripe, Webhooks. Que no haya entregas fallidas
- `/admin/cursos/avisos`. Que no haya incidentes nuevos
- Resend. Rebotes y quejas
- Supabase, Edge Functions, Logs. Errores en `create-course-checkout`, `lesson-playback` y `payment-webhook-stripe`
- Supabase, Authentication. Errores de tope de correos por hora
- Paco. Que el dinero se vea en Stripe y que las devoluciones se atiendan en tiempo

### 12.4 Cómo regresar si algo sale mal

Qué se puede deshacer y cómo.

| Qué salió mal | Cómo regresar | Quién |
|---|---|---|
| El sitio nuevo se ve roto | En Cloudflare, Workers & Pages, proyecto `studiare`, Deployments, menú de un despliegue anterior, Rollback to this deployment. Es instantáneo (`docs/DOMINIO_Y_CORREO.md`, «Si algo sale mal») | Ricardo |
| La rama de producción apunta a algo que no se quiere | En Cloudflare, Settings, Branch control, cambiar la rama de producción (`PROGRESS.md` anota que basta volver a poner `main`) | Ricardo |
| Un cobro raro o un error de pago | Apagar la bandera `coursePlans` si es de planes. Para los cursos, esconder el producto con «Mostrar en la tienda» apagado. Quien ya compró lo sigue viendo | Ricardo |
| El webhook rechaza todo | Revisar que `STRIPE_SECRET_KEY` y `STRIPE_WEBHOOK_SECRET` sean los dos del mismo modo. Para regresar a prueba, se vuelven a poner los dos juntos | Ricardo |
| Correos de más o mal | Apagar `email_delivery` (Plataforma, Correos y alertas, o `enabled` en `false`). Con un solo tipo, ponerlo en pausa. Lo ya enviado no se recupera | Ricardo |
| Alguien se registra sin querer | Cerrar el registro, `registration_open` en `false` | Ricardo |
| Un video se filtra | Cambiar la llave de token de Bunny y su secreto, y revisar los accesos del alumno por la marca de agua (`docs/VIDEO.md`, sección 5). Para pedir que Telegram, Google Drive o YouTube retiren la copia, `docs/RETIRO_DE_COPIAS.md` | Ricardo |
| Una migración nueva sale mal | No se parcha. Se detiene y se documenta. Las migraciones no se deshacen solas, para eso está la copia diaria del plan Pro (por confirmar el procedimiento de restauración) | Ricardo |
| Una compra hay que devolverla | Admin, Devoluciones. En OXXO, transferencia manual de Paco | Los dos |

Regla de siempre. Si fallas dos veces en corregir lo mismo, se detiene, se documenta en `PROGRESS.md` y se pregunta.

---

## Dudas que encontré

Cada una trae los dos textos que no coinciden y mi recomendación. No elegí en silencio.

1. **Qué migraciones van con el conector.**
   - `PROGRESS.md`, pendientes para las 9 am. «La 1, la 3 y la 4 pueden ir con el conector y la 2 con la herramienta de despliegue porque lleva delete»
   - `deploy/a2.json`, nota de `20270103000001_role_audit_direct`. «Lleva drop trigger y drop constraint, así que la aplica esta herramienta y no el conector»
   - Recomendación. Aplicar las cuatro con la herramienta. Es un solo comando y respeta el orden

2. **Cuántas migraciones y cuántas funciones trae `a2`.**
   - `docs/DESPLIEGUE.md` dice «Catorce migraciones», «Quince migraciones de 20261201000001 a 20261225000001» y «diecinueve Edge Functions, siete nuevas», y en la tabla de humo «Las 18 del plan»
   - `deploy/a2.json` trae 28 migraciones, de `20261201000001` a `20270103000004`, y 19 funciones, ocho nuevas
   - Recomendación. Tomar `deploy/a2.json` como la verdad y corregir `docs/DESPLIEGUE.md` en una tanda aparte
   - Corregido el 21 de diciembre de 2026 en la tabla de humo y en la lista de planes. Las dos ya mandan a `deploy/a2.json`

3. **«Los doce eventos del webhook».**
   - `docs/STRIPE.md` titula «Los doce eventos del webhook» y lista trece filas. En la sección de compras suma otros nueve
   - El código y `docs/DESPLIEGUE.md` usan 17 eventos distintos
   - Recomendación. Usar los 17 del bloque 7 y actualizar `docs/STRIPE.md`

4. **Permisos de la llave restringida.**
   - `docs/STRIPE.md`, «Recomendado y todavía no hecho». Escritura en Checkout Sessions, Customers, Customer portal y Subscriptions, y lectura en Promotion codes, PaymentIntents e Invoices
   - El código llama también a refunds, a payment_intents (cancelar el cobro de SPEI) y a prices (planes)
   - Recomendación. Crear la llave con la lista del bloque 7.2, y ajustar si Stripe contesta un error de permiso

5. **El guion `tercera-vuelta.ps1`.**
   - `PROGRESS.md` pide «correr el guion tercera-vuelta.ps1 con el token de Ricardo» para publicar las funciones
   - El guion no está en el repo. Vive en `scratch\aplicar-supabase`. Usa la copia fija `Studiare-despliegue` en el commit `76ce779c`, que no trae el manejo de `payment_intent.requires_action` ni `a2.json` con las cuatro migraciones. Además repite el ensayo y la carga de las seis materias, que ya están cargadas
   - Recomendación. No usarlo para publicar. Usar `npm run deploy:supabase -- --plan a2 --only functions` desde una copia limpia de la rama que se publica. Si Ricardo prefiere el guion, actualizar primero la copia y quitarle los pasos de materias

6. **Variables de Cloudflare y vistas previas.**
   - `docs/PUBLICACION.md` dice que las variables viven en GitHub, que el flujo `cloudflare.yml` publica, que producción sale de `main` y que una vista previa se construye como demostración y no recibe llaves reales
   - `PROGRESS.md` dice que el proyecto `studiare` está conectado por Git en Cloudflare (el flujo `cloudflare.yml` sigue apagado), que las variables se pusieron en Pages, que producción sale de `pregrado/integracion` y que faltaría la dirección y la llave pública de Supabase en la vista previa
   - Recomendación. Tomar `PROGRESS.md` como el estado real. Dejar las vistas previas sin la base real. Actualizar `docs/PUBLICACION.md`

7. **De qué rama sale producción.**
   - `docs/PUBLICACION.md`, de `main`. `PROGRESS.md`, de `pregrado/integracion`. Primer encargo de esta guía, `p-a1-acceso`
   - Dato nuevo de la coordinación. La rama a publicar es `p-convergencia`, que une `main` con la portada pública, y cuando su CI pase sube a `main` y a `pregrado/integracion`
   - Recomendación. Usar lo último. Confirmar en Cloudflare, Settings, Branch control, que la rama de producción siga siendo `pregrado/integracion`

8. **Quién compró el dominio.**
   - Plan de pregrado, fila 1 de Paco. «Comprar el dominio a su nombre» y el riesgo «Dominio a nombre de Paco» (V5-B2)
   - `PROGRESS.md`. «Ricardo compró studiare.com.mx en Cloudflare»
   - Recomendación. Decidir a nombre de quién queda, porque afecta a Stripe (registro del dominio), a Resend y a los textos legales

9. **Dispositivos.**
   - `docs/CORREO.md` y `docs/SUPABASE.md` (A1) hablan de un tope de dos dispositivos y de pegar a mano las piezas con drop de `ejecutar-en-sql-editor.sql`
   - `20261231000001_device_single_session` (aplicada el 2026-12-10) deja una sola sesión a la vez. `docs/DESPLIEGUE.md`, «Falta decidir con Ricardo», pregunta si se pega ese archivo en pregrado, y dice que se espera que no haga falta
   - Recomendación. No pegar ese archivo. Dejar que el dry-run confirme que las funciones son iguales a las del repo. Actualizar los textos de CORREO y de legal cuando Ricardo apruebe las cuatro frases de dispositivos

10. **Cómo se cargan los precios.**
    - Encargo de esta guía y `docs/CARGA_CONTENIDO.md`, el admin los pone desde el panel. `docs/SUSCRIPCIONES.md`, para planes, «Insertar el precio con SQL» y el panel los bloquea. `docs/GUIA_DE_CUENTAS.md` (de octubre) dice «No cambies precios ni productos en el panel. La sesión los crea»
    - Recomendación. Cursos por panel. Planes por SQL con el sí de Ricardo. La indicación de octubre ya no aplica

11. **Productos «visibles y sin precio».**
    - `PROGRESS.md`, las seis materias tienen «productos visibles a 12 meses y sin precio»
    - El panel dice que para mostrar un producto «hace falta un precio vigente de un solo pago»
    - Recomendación. Después de cargar precios, revisar en la tienda si aparece algo sin precio. Por confirmar

12. **Vigencia del código de correo.**
    - `docs/DOMINIO_Y_CORREO.md`, sección 4, «deja la expiración del código en 3600 segundos o menos»
    - `docs/CORREO.md` y `docs/DESPLIEGUE.md` piden subirla a 24 horas antes del correo de migración
    - Recomendación. Subirla a 24 horas solo para la ventana de la migración y bajarla después. Los documentos no dicen si se baja. Decide Ricardo

13. **Nombres de los planes.**
    - Código y `docs/SUSCRIPCIONES.md`, Plus, Pro y Premium
    - Documento de contexto de Ricardo (`PROGRESS.md`), «planes renombrados Pro, Max y Ultra»
    - Recomendación. Confirmar con Ricardo y Paco el nombre público antes de crear los productos en Stripe. El nombre interno del código no cambia

14. **Cuál es la cuenta de Stripe de las pruebas del 3 de enero.**
    - Los precios, el cupón, los portales y el webhook de prueba de octubre los creó la sesión en una cuenta de Stripe de Ricardo (`docs/PENDIENTES_DE_RICARDO.md`, B10)
    - El plan de pregrado habla de la cuenta de Paco, con Ricardo como desarrollador
    - Recomendación. Decidir si las pruebas del 3 de enero van en el modo prueba de la cuenta de Paco. Si sí, nada de octubre sirve y se crea todo de nuevo

15. **Variables legales.**
    - `docs/PENDIENTES_DE_RICARDO.md` y `docs/PUBLICACION.md` mandan `VITE_LEGAL_NAME` y las demás a variables de GitHub
    - El sitio se construye hoy en Cloudflare, así que van ahí
    - Recomendación. Ponerlas en Cloudflare Pages

16. **Prueba gratis y comisiones de suscripciones.**
    - `docs/SUSCRIPCIONES.md` dice que las suscripciones «no generan comisión hoy». `PROGRESS.md` anota que Ricardo decidió el 2026-12-10 que sí, con 20 por ciento al promotor y 10 por ciento al alumno que recomienda, y que está en la rama sin unir `p-comisiones-suscripciones`
    - Recomendación. Para el 11 de enero, lo vigente es lo que está en la rama que se publica. Planes sin comisión, hasta que esa rama se una

17. **Endpoint de prueba con doce eventos.** El webhook de prueba de octubre se creó con doce eventos y la lista actual es de 17 (bloque 7.3). Recomendación, agregar los que faltan o crear un endpoint nuevo.

## Lo que queda por confirmar, en una lista

- Qué funciones de Supabase están publicadas hoy, incluida `admin-reset-mfa` (panel de Supabase, Edge Functions)
- Si el gancho Before User Created está activo (Authentication, Hooks)
- Si el plan Pro de Supabase está contratado y hay copia diaria (Billing y Database, Backups)
- Rol de Ricardo en el Stripe de Paco que permita crear llaves (Stripe, Settings, Team)
- Si Stripe pide revisión para OXXO y SPEI (panel de Stripe, Payment methods)
- A nombre de quién se paga Bunny, y si Paco ya entregó los videos originales (plan de pregrado, filas 3 y 14)
- Si `limpiar-pagos-de-prueba.sql` ya se corrió y qué hacer con las órdenes de curso de prueba
- Si las variables legales ya están en Cloudflare Pages y si ya existen los correos de privacidad y de ayuda
- Estado del abogado, de los textos legales y de la nueva versión del aviso de privacidad
- Menú exacto de la protección de contraseñas filtradas en Authentication
- Cuál bandera nueva trae la rama de entrada con Google y Apple, y cuándo se une
- Total de migraciones registradas después del bloque 3
- Si `paymentsTestMode` afecta al pago de cursos
- Valor del tope de correos por hora que se pone en Rate Limits
