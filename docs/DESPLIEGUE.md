# Despliegue a Supabase desde el repo

Para Ricardo y para la sesión. Escrito el 2026-10-15. Con un token válido de Supabase, la sesión aplica el SQL y publica las Edge Functions directo desde los archivos del repo, con un solo comando. Ya no hace falta copiar el SQL al conector ni pegar archivos en el SQL Editor.

## Qué resuelve

- El conector de Supabase pide una confirmación humana para toda sentencia con drop o delete, y una sesión en la nube no tiene dónde darla (D-113). Por eso existen los archivos de supabase/manual que hoy pegas tú
- La API de administración de Supabase no tiene ese límite. La herramienta la usa con tu token y manda los archivos tal cual están en el repo, sin transcribirlos
- Antes de escribir revisa qué ya está aplicado. Lo que ya está no se repite, y si algo no cuadra se detiene sin escribir nada
- Después de escribir comprueba el resultado contra el repo y termina con error si algo quedó distinto

## B10 cuando llegue el token

En este orden. Cada paso se puede correr primero con --dry-run, que solo lee y dice qué haría.

1. Ver qué falta, sin escribir

```bash
npm run deploy:supabase -- --plan b10 --dry-run
```

2. Aplicar lo que falta de B10

```bash
npm run deploy:supabase -- --plan b10 --yes
```

3. Crear en Stripe, en modo prueba, los precios, el cupón y las configuraciones del portal, y guardar los ocho IDs en un archivo local que no va al repo

```bash
STRIPE_SECRET_KEY=rk_test_... node --use-env-proxy scripts/stripe/setup-test.ts --app-url=https://rickymm2001-dev.github.io/Studiare-ENARM/ --write-ids=private/stripe-test-ids.json
```

En la sesión en la nube va sin STRIPE_SECRET_KEY, porque la llave la pone el proxy del entorno y la sesión no la ve. Como no se ve su prefijo, lo primero que hace es leer el saldo de Stripe, y si no dice livemode false se detiene sin crear nada. Cualquier respuesta en modo real también la detiene

```bash
node --use-env-proxy scripts/stripe/setup-test.ts --app-url=https://rickymm2001-dev.github.io/Studiare-ENARM/ --write-ids=private/stripe-test-ids.json
```

4. Poner esos ocho IDs en los secretos de las Edge Functions

```bash
npm run deploy:supabase -- --plan b10 --secrets-from private/stripe-test-ids.json --dry-run
npm run deploy:supabase -- --plan b10 --secrets-from private/stripe-test-ids.json --yes
```

5. Prender las banderas freeTrial y cashPasses en feature_flags cuando pasen los escenarios de docs/STRIPE.md. Eso no lo hace esta herramienta, porque cambia lo que ven los alumnos y va después de probar

Qué pasa en el paso 2 con el proyecto como está hoy

- Las tres migraciones de B10 se saltan. El conector ya las registró como billing_emails, billing_plans_1 a billing_plans_5 e invoice_requests. Los cinco trozos van declarados en recordedAs de b10.json
- supabase/manual/pagos-b10.sql se aplica. Son las dos piezas con drop y delete de 20261022000002 que el conector no pudo correr. Su comprobación corre justo después y debe salir en verde, o no sigue
- supabase/manual/party-dueno-al-borrar-cuenta.sql se aplica. Es la pieza de Party de B7 que también estaba pendiente
- cancel-subscription ya no se publica. El dueño la retiró el 21 de diciembre de 2026 y contesta 410
- Al final se revisan por huella las 46 funciones que tocan esos archivos y que ninguna quede abierta a anon sin que un archivo lo diga

## Opciones

| Opción | Qué hace |
|---|---|
| --plan b10 | Usa deploy/b10.json. También acepta la ruta a otro plan |
| --dry-run | Solo lee. Dice qué está aplicado, qué se aplicaría, los archivos de cada función con su tamaño y su verify_jwt |
| --only migrations | Solo el SQL del plan |
| --only functions | Solo las Edge Functions del plan |
| --yes | No pregunta antes de escribir. Sin esta opción pregunta en la terminal, y si no hay terminal no escribe |
| --secrets-from archivo | Solo pone los secretos de ese JSON. Necesita --plan, que dice qué nombres espera y la forma completa de cada valor. Un nombre que el plan no espera o que no es válido no se repite en pantalla |
| --project-ref ref | Otro proyecto en lugar de bkjbcdwglyllizupokqm |

Termina con código 0 si todo quedó en verde, con 1 si algo falló o quedó distinto del repo y con 2 si las opciones o el token no sirven.

## El token

- En tu computadora la herramienta lee SUPABASE_ACCESS_TOKEN. Se crea en supabase.com, Account, Access Tokens. Ponlo solo en tu terminal, nunca en el repo ni en el chat
- En la sesión en la nube no hace falta la variable. El proxy del entorno pone el token en cada llamada a api.supabase.com. El 2026-10-15 ese token respondía 401 JWT could not be decoded, y se cambia en los secretos del entorno
- La herramienta nunca imprime el token ni el valor de un secreto, solo sus nombres. Si la API repitiera un valor o el token en un mensaje de error, se muestra como [oculto]
- Un SUPABASE_ACCESS_TOKEN con espacios, saltos de línea u otros caracteres fuera de ASCII visible se rechaza antes de llamar a nada, sin mostrarlo. Con un salto de línea, fetch lanzaría un error con el encabezado completo en su mensaje. Por lo mismo, de un error que no es de la herramienta solo se dice su tipo, y una opción desconocida no se repite
- El comando de npm arranca Node con --use-env-proxy, porque el fetch de Node no usa el proxy del entorno por sí solo. En tu computadora, sin proxy, esa opción no cambia nada

## Cómo decide qué ya está aplicado

Nunca repite un SQL a ciegas. Para cada archivo del plan

- **Registrado.** Si la historia de migraciones del proyecto tiene su versión, su nombre o uno de los nombres que el plan declara en recordedAs, se salta. El nombre es el del archivo sin la versión, y el de un archivo de supabase/manual es manual_ más su nombre, por ejemplo manual_pagos_b10. Los trozos del conector, como billing_plans_1 a billing_plans_5, no se deducen. Se declaran en recordedAs
- **Aplicado sin registro.** Se salta si cada función que crea ya está en la base igual que en el propio archivo y, además, el archivo es todo create function, grant, revoke o comment, o su comprobación sale en verde. Un archivo con una tabla, una llave o un update no se da por aplicado solo porque sus funciones estén. Ahí hace falta su comprobación o su registro
- **Lo demás se aplica** y queda registrado con su nombre, igual que lo hace el conector. Se manda Idempotency-Key, que la especificación acepta en esa ruta, con el nombre y la huella del SQL

Y se detiene sin escribir nada cuando

- Un archivo registrado tiene una función distinta del repo y ningún paso posterior del plan la corrige. Si un paso posterior sí la corrige, lo dice y sigue. Es el caso de delete_my_account con pagos-b10.sql
- Un archivo registrado tiene su comprobación en rojo, porque lo registrado no se vuelve a aplicar. También en --dry-run
- Aplicar un archivo dejaría una función en una versión más vieja que la de una migración posterior del repo
- Un archivo de supabase/manual trae una función distinta de la última migración que la define
- La lectura del estado falla por la red, por un 5xx o por una respuesta inesperada. Solo un 400 de SQL, que es lo que pasa cuando falta el objeto que busca la comprobación, cuenta como comprobación en rojo

Una función es igual si coinciden tres cosas

- La huella del cuerpo, md5 sin comentarios de línea ni espacios, la misma que calcula la base con md5(regexp_replace(regexp_replace(prosrc, '--[^\n]*', '', 'g'), '\s+', '', 'g'))
- security definer, que la base guarda en prosecdef
- Su set, como set search_path = public, pg_temp, que la base guarda en proconfig. Cuenta también lo que cambia un alter function ... set, reset o security posterior, como el search_path que 20261014000001 le pone a ai_day

Se comprobó el 2026-10-15 contra un Postgres 16 local con todas las migraciones en el orden de supabase/tests/run.sh, y las 129 funciones dieron lo mismo en el repo y en la base en las tres cosas. La versión que se espera de cada función es la de la última migración del repo que la crea o la cambia y, si solo vive en supabase/manual, la del último archivo manual del plan.

Al cargar el plan se revisa que los nombres no se presten a confusión. Cada migración del repo tiene un nombre propio que no es trozo de otra (por ejemplo pagos y pagos_2), y name y recordedAs no se repiten ni toman el nombre de otro archivo.

Mientras aplica

- Después de cada archivo relee la historia. Si no aparece con su nombre, se detiene
- Si el archivo tiene comprobación, la corre en ese momento. Si sale en rojo, se detiene y no aplica lo que sigue

Después de aplicar se revisa, y si algo no cuadra no se publica ninguna función

- Que cada función que tocan los archivos del plan sea igual a la esperada
- Que no haya más de una versión de una función con el mismo nombre, salvo que el plan la anote en overloads con su porqué
- Que anon no pueda ejecutar ninguna de sus versiones, salvo que un archivo del plan se lo conceda con grant execute o que el plan la anote en anonExecutable con su porqué. En b9 está current_app_role, abierta a propósito desde D-113
- Que la comprobación del final de cada archivo manual dé lo que pide el plan, con la fila y cada columna presentes

Y al publicar, cada función debe subir de versión, quedar ACTIVE y con el verify_jwt del plan. La primera que no quede así detiene las que siguen.

La simulación con --dry-run solo usa rutas de lectura. Fuera de ella, si la ruta de solo lectura de SQL falla por algo que no es el token, la lectura se repite en la ruta general con read_only, como lo hace el servidor MCP.

### Límites

- No se comparan los argumentos de cada función (pg_get_function_identity_arguments). Desde el repo no se pueden reproducir con seguridad, porque la base escribe los tipos con sus nombres largos y con o sin esquema según el search_path de quien consulta. Lo cubre en parte la regla de las sobrecargas
- Un set ... from current no se puede reproducir desde el repo, así que en esa función no se compara el set
- Un alter function ... rename no se sigue

## Cómo reemplaza los pegados a mano

| Archivo | Antes | Ahora |
|---|---|---|
| supabase/manual/pagos-b10.sql | Lo pegabas tú en el SQL Editor | Va en el plan b10 y lo aplica la sesión |
| supabase/manual/party-dueno-al-borrar-cuenta.sql | Lo pegabas tú en el SQL Editor | Va en el plan b10 y lo aplica la sesión |
| supabase/manual/limpiar-pagos-de-prueba.sql | Lo pegas tú | Sigue igual. Borra filas de pagos y va solo después de cancelar en Stripe, así que no entra en ningún plan |
| supabase/manual/ejecutar-en-sql-editor.sql | Lo pegabas tú (D-113) | No está en un plan. Trae más que funciones y no tiene consulta de Comprobación, así que la herramienta no puede saber si ya se pegó. Para meterlo en un plan habría que agregarle una |

## B11 a B15, B17 y B18, el orden desde un proyecto con solo B10

Se corren en este orden, cada uno primero con --dry-run.

```bash
npm run deploy:supabase -- --plan b11 --dry-run
npm run deploy:supabase -- --plan b11 --yes
npm run deploy:supabase -- --plan b12 --dry-run
npm run deploy:supabase -- --plan b12 --yes
npm run deploy:supabase -- --plan b13 --dry-run
npm run deploy:supabase -- --plan b13 --yes
npm run deploy:supabase -- --plan b14 --dry-run
npm run deploy:supabase -- --plan b14 --yes
npm run deploy:supabase -- --plan b15 --dry-run
npm run deploy:supabase -- --plan b15 --yes
npm run deploy:supabase -- --plan b17 --dry-run
npm run deploy:supabase -- --plan b17 --yes
npm run deploy:supabase -- --plan b18 --dry-run
npm run deploy:supabase -- --plan b18 --yes
```

Lo que revisa la prueba de scripts/deploy/plans.test.ts (B11, B12, B13, B14, B15, B17 y B18) contra la API falsa

- b11, b12, b13, b14, b15, b17 y b18 cierran en verde en ese orden, desde una base con solo B10
- b12 y b13 pueden ir en cualquier orden entre sí después de b11, y b14, b15, b17 y b18 van al final, en ese orden
- Cada plan corre también solo sobre un proyecto que ya tiene B11
- Los siete se pueden volver a correr, en cualquier orden, sin repetir SQL
- b15 con --dry-run solo lee. Dice qué migraciones aplicaría y qué funciones publicaría, y no escribe nada
- Una comprobación de b15 en rojo detiene el plan sin aplicar nada, aunque las migraciones ya estén registradas

Por qué b11 lleva una migración de B13

- La migración 20261027000001_english_section.sql de B13 vuelve a definir bank_version_issues y bank_incomplete_of, que crea la migración bank_core de B11. La herramienta espera de cada función la versión de la última migración del repo, así que el plan b11 sin esa migración se detenía antes de escribir nada con el mensaje `Aplicarla dejaría bank_version_issues más vieja que supabase/migrations/20261027000001_english_section.sql. Agrega ese archivo al plan después de este paso`
- Se hizo lo que pide ese mensaje. deploy/b11.json lleva la migración de inglés como su paso 7, después de bank_sync_cron y antes de banco-b11.sql, con una nota que lo explica. deploy/b13.json la lleva también. El plan que corra primero la aplica y el otro la salta como ya aplicada
- No se cambió la herramienta ni se quitó ninguna de sus protecciones. Las dos funciones se comparan con la última migración del repo, como todas
- Una prueba revisa que b11 sin la migración de inglés se detiene sin escribir nada

Por qué b11 lleva las tres migraciones de B14

- La migración 20261028000003_model_reads.sql de B14 vuelve a definir bank_catalog_json, que crea la migración bank_core de B11, con una llave más, calibration. La herramienta espera la versión de la última migración del repo, así que el plan b11 sin ella se detenía antes de escribir nada con el mensaje `Aplicarla dejaría bank_catalog_json más vieja que supabase/migrations/20261028000003_model_reads.sql. Agrega ese archivo al plan después de este paso`
- Se hizo lo mismo que con B13. deploy/b11.json lleva las tres migraciones de B14 después de la de inglés y antes de banco-b11.sql, con una nota en cada una. Van las tres y no solo la tercera, porque la tercera lee tablas que crea la primera y porque así quedan en el orden del repo. deploy/b14.json las lleva también. El plan que corra primero las aplica y el otro las salta como ya aplicadas
- Ninguna de las tres cambia una función de B12 ni de B13, así que b12 y b13 no llevan nada de B14
- El plan b14 no publica Edge Functions, porque la calibración corre en GitHub Actions (docs/CALIBRACION.md), ni espera secretos. La llave de la calibración la pone Ricardo directo en GitHub
- b14 trae una comprobación en la última migración, que va al final del archivo. Revisa hechos de la estructura (las siete tablas, los cuatro índices de la bitácora, quién puede ejecutar qué, la siembra de model_settings y el tipo de correo distractor_flags) y no revisa si la calibración está encendida ni en qué modo, porque eso cambia con el tiempo y con ello el plan no se podría volver a correr. Esa lectura va aparte, en docs/SUPABASE.md. Una prueba revisa que la consulta del plan y la primera de la sección B14 de docs/SUPABASE.md sean la misma
- Una prueba revisa que b11 sin las tres se detiene sin escribir nada, y otra que una comprobación de b14 en rojo detiene el plan aunque las migraciones ya estén registradas

Por qué b11 no se detiene con Borrar mis datos de B12 ni de B15

- B15 vuelve a definir delete_my_data con 20261029000004_delete_my_data_v4.sql, que es la versión v4. Es la v3 de B12 más los recordatorios por correo, la foto de tarjetas vencidas, el ID de analítica y los recordatorios pendientes. Lleva delete, así que el conector no la aplica sin una confirmación y la aplica esta herramienta, como pasó con la de B12. banco-b11.sql, ia-b12.sql y la pieza 4 de ejecutar-en-sql-editor.sql traen esa misma v4 y siguen a la última migración, como pide la herramienta. Sus delete de lo de B15 van con execute y solo si la tabla existe, así que b11 o b12 solos no dejan Borrar mis datos roto
- El plan b15 lleva esa migración como su paso 4, con la comprobación de la estructura de B15. Los planes b11 y b12 no la llevan, porque su archivo manual ya deja la función igual a ella
- Un proyecto que ya tenía b11 o b12 aplicados antes de B15 tiene Borrar mis datos en la v3. Volver a correr b11 o b12 ahí se detiene sin escribir nada y dice que delete_my_data está distinta del repo en la base y que ningún paso del plan la deja como la migración de B15, porque sus archivos manuales ya están registrados y no se repiten. Corre b15 primero, que la deja en la v4, y después b11 y b12 ya se pueden repetir. Una prueba lo revisa
- Con B12 pasó lo mismo un paso antes. B12 vuelve a definir delete_my_data con 20261026000004_ai_delete_my_data.sql, que es la versión v3. banco-b11.sql, el archivo manual del plan b11, trae esa misma v3, porque la herramienta exige que un archivo manual sea igual a la última migración que define cada función que trae. Así b11 deja la versión final desde el paso 8 y no queda Borrar mis datos más vieja que el repo
- Sus delete de las tablas de la IA van con execute y solo si la tabla existe, así que b11 solo no deja Borrar mis datos roto
- Al correr b11 y luego b12, el paso ai_delete_my_data de b12 se aplica y se registra, porque banco-b11.sql dejó Borrar mis datos en la v4 y esa migración es la v3. La herramienta lo permite porque el paso siguiente, supabase/manual/ia-b12.sql, la vuelve a dejar en la v4 en el mismo plan, y su comprobación sale en verde. Antes de B15 la v3 de banco-b11.sql era igual a la de esa migración y el paso se daba por aplicado por la huella de su función

Qué pasa en cada caso

- Proyecto con solo B10. b11 aplica sus once archivos de SQL y publica bank-sync. b12 aplica ai_proxy_v2, ai_jobs, ai_gate, ai_delete_my_data y ia-b12.sql y publica ai-proxy y ai-batch. b13 ya no tiene SQL por aplicar y vuelve a publicar bank-sync con la copia nueva del convertidor, la que deja npm run bank:shared en supabase/functions/_shared/bank/generated. b14 tampoco tiene SQL por aplicar, no publica nada y solo corre su comprobación
- Proyecto con B11, B12 y B13 aplicados antes de que existiera B14. b14 aplica model_core, calibration_job y model_reads y corre su comprobación. b11 hace lo mismo, y avisa que bank_catalog_json está distinta del repo en la base y que la corrige el paso 10
- b14 sin b11 no sirve. La tercera migración redefine bank_catalog_json sobre la tabla question_catalog de B11, y la segunda agrega un tipo a email_kinds, que crea B10. La herramienta no lo exige, porque no revisa tablas
- Proyecto con B11 aplicado antes de que existiera la migración de inglés. b13 aplica solo esa migración y vuelve a publicar bank-sync. b11 hace lo mismo, y avisa que bank_version_issues y bank_incomplete_of están distintas del repo en la base y que las corrige el paso 7. b12 aplica los suyos
- b13 sin b11 no sirve. La migración de inglés agrega una fila a bank_taxonomy y vuelve a definir funciones de B11, y la base responde con un error de SQL que la herramienta muestra antes de seguir
- b12 va después de b11. La herramienta no lo exige, porque no revisa tablas, pero Borrar mis datos v3 borra de bank_reads y de deck_catalog_downloads, que crea B11
- bank-sync necesita el secreto GOOGLE_BANK_SHEET_ID del plan b11. El plan b13 no espera ninguno. Los secretos de b12 son APP_ORIGINS y AI_ALLOW_MOCK
- Proyecto con B11 a B14 aplicados y sin B15. b15 aplica las cuatro migraciones (la última con su comprobación) y publica las trece funciones. send-emails, email-unsubscribe, analytics-flush y monitoring-test nacen en la versión 1, y las nueve que ya existían suben una versión, porque ahora van envueltas con withMonitoring. Todo nace apagado, con email_delivery y analytics en false
- b15 no espera secretos. Las llaves de Resend, PostHog y Sentry las pone Ricardo directo en Supabase, Edge Functions, Secrets (docs/PENDIENTES_DE_RICARDO.md, B15). La tercera migración necesita project_url en Vault, que guardó B11, y no hace nada donde falten pg_cron, pg_net o Vault
- Proyecto con b15 publicado. b17 no aplica SQL y vuelve a publicar las mismas trece funciones, cada una con una versión más y el verify_jwt que tenía. Un proyecto sin las funciones de b15 las crea en la versión 1
- Las funciones del plan b15 que ya existían tienen el verify_jwt de siempre. create-checkout, create-portal-session, cancel-subscription y admin-reset-mfa verifican la sesión. payment-webhook-stripe, payment-webhook-mercadopago, bank-sync, ai-proxy y ai-batch no, porque se identifican con su firma o con la ficha de Cron. Una prueba revisa que cada una coincida con su index.ts

### F2, el catálogo y el nivel cognitivo (plan V4, D-147)

Dos migraciones nuevas, las dos aditivas y sin delete ni drop, que corren sobre un proyecto que ya tiene B11.

- 20261024000001_catalog_free_access_and_caps. Acceso gratis por mazo (free_access y admin_deck_catalog_set_free_access), la confirmación del dueño de un mazo de terceros ligada a su versión, y los topes por alumno de bajadas del catálogo y de cuota de sincronización en platform_quota_settings. Un envío que pasa la cuota de sincronización se rechaza entero con el código SY003
- 20261031000001_cognitive_level. La columna opcional cognitive_level de Bloom en questions y en question_catalog, y nueve funciones del banco que la leen o la escriben. Con ella la hoja del Sheet acepta la columna Nivel cognitivo (docs/SHEET_DEL_BANCO.md) y la función bank-sync trae el convertidor nuevo

Como las dos redefinen funciones que crea B11, los planes b11 y b14 las llevan y las saltan si ya están aplicadas, y el plan f2 aplica solo la primera sobre un proyecto que ya tiene B11. En el proyecto real, que hoy tiene el esquema hasta B10, no se aplica f2 aislado. Se aplica la cadena de B11 en adelante en el orden de arriba, y con ella entran las dos. Nada de esto se ha aplicado todavía al proyecto real. Cada comando se corre primero con --dry-run.

### F1 de pregrado, el instructor fuera del equipo del banco

La migración 20261210000002_instructor_is_not_team no lleva delete ni drop y es idempotente. Define is_team_role (solo médico, admin y dueño) y redefine con la misma firma siete funciones que crean o cambian migraciones de B11 (can_access_question y grant_question_access, catalog_changes, bank_quota y fetch_questions de bank_core, bank_team_role de bank_editorial y deck_catalog_can_download de deck_catalog), para que el rol instructor cuente como alumno en el banco y en los mazos. No usa nada de 20261210000001 ni tablas nuevas, solo las del banco que ya existen.

El plan b11 la lleva como el paso 13, después de la del nivel cognitivo y antes de banco-b11.sql, con una nota que lo explica, porque la herramienta compara cada función con la última versión del repo y sin ella el plan se detiene (por ejemplo, aplicar bank_core dejaría catalog_changes más vieja que esta migración). Si ya está aplicada, el paso se salta. Un proyecto con B11 de antes de F1 la recibe al correr b11 otra vez. Los demás planes no la llevan, porque no aplican ninguna de esas funciones.

### B18, la encuesta de los primeros días

El plan b18 aplica dos migraciones y no publica funciones ni espera secretos.

```bash
npm run deploy:supabase -- --plan b18 --dry-run
npm run deploy:supabase -- --plan b18 --yes
```

- 20261030000001_first_week_survey.sql no lleva delete ni drop, así que el conector también la puede aplicar. Trae el ajuste survey_first_week apagado, la tabla survey_responses y cinco de las seis funciones
- 20261030000002_survey_erase.sql trae delete_my_survey_response, la única pieza con delete. Va aparte para que la primera quede sin delete ni drop (D-113) y la aplica esta herramienta. Su comprobación del final es la del plan y la misma de la primera consulta de docs/SUPABASE.md, sección B18
- La comprobación revisa solo hechos de la estructura (la tabla, que no tenga permisos de tabla para la API, el freno que la deja solo para agregar y quién ejecuta qué). No revisa si la encuesta está prendida ni con qué espera, porque cambia con el tiempo y con ello el plan no se podría volver a correr después de prenderla. Eso se lee con la segunda consulta de esa sección
- El plan no toca Borrar mis datos. La encuesta se borra con su propia función (8.4 del diseño de B18) y por eso no hay una cuarta versión de delete_my_data que mantener en cuatro copias
- Una prueba revisa que la primera migración no tenga delete ni drop, que la comprobación sea la de la documentación y que ninguna consulta de esa sección lea comentarios ni respuestas

### B17, orígenes por secreto y llaves nuevas de Supabase

El plan b17 no lleva SQL. Vuelve a publicar las trece funciones que ya existen y pone dos secretos, APP_URL y APP_ORIGINS.

```bash
npm run deploy:supabase -- --plan b17 --dry-run
npm run deploy:supabase -- --plan b17 --yes
```

- Por qué las trece. Todas empaquetan _shared/keys.ts, que elige entre la llave nueva de Supabase (sb_secret_) y la de siempre y arma los encabezados, y _shared/origins.ts, que lee la lista APP_ORIGINS. Las que atienden al navegador o llaman a la base también empaquetan _shared/http.ts, _shared/supabase.ts y _shared/runtime.ts. Son create-checkout, create-portal-session, cancel-subscription, admin-reset-mfa, payment-webhook-stripe, payment-webhook-mercadopago, bank-sync, ai-proxy, ai-batch, send-emails, email-unsubscribe, analytics-flush y monitoring-test, cada una con el verify_jwt de siempre. Una prueba revisa que coincida con lo que dice su index.ts
- Sale con las llaves de siempre. Mientras no existan las nuevas en Supabase, el código usa SUPABASE_SERVICE_ROLE_KEY y SUPABASE_ANON_KEY y nada cambia para nadie. Cuando Ricardo cree las nuevas, las funciones las toman solas en su siguiente arranque (docs/SUPABASE.md, Dominio propio, llaves nuevas y plan de pago)
- Si el plan b15 todavía no se había publicado en el proyecto real, b15 y b17 se corren seguidos. Las funciones suben dos veces y no pasa nada. Si ya se publicó b15, b17 es una versión más
- Los secretos se ponen con el archivo local private/b17-secrets.json, que no va al repo y solo lleva dos direcciones públicas. El archivo debe traer los dos nombres. La herramienta revisa la forma de cada valor, rechaza un APP_ORIGINS con una dirección de pages.dev, con ruta o con comodín, y no repite en pantalla ningún valor

```json
{
  "APP_URL": "https://tudominio.mx/",
  "APP_ORIGINS": "https://tudominio.mx,https://rickymm2001-dev.github.io"
}
```

```bash
npm run deploy:supabase -- --plan b17 --secrets-from private/b17-secrets.json --dry-run
npm run deploy:supabase -- --plan b17 --secrets-from private/b17-secrets.json --yes
```

- Poner secretos no vuelve a publicar nada. Las funciones los leen al momento
- Valores del día de la mudanza. APP_URL con la dirección nueva y APP_ORIGINS con la nueva y la vieja. A los 30 días, APP_ORIGINS solo con la nueva. ai-proxy solo lee APP_ORIGINS, así que la dirección nueva tiene que estar ahí
- Antes de la mudanza no hace falta poner nada. Si no existe APP_ORIGINS, las funciones dejan pasar solo el origen de APP_URL, como hasta hoy
- Lo que revisa scripts/deploy/b17.test.ts contra la API falsa. El plan no lleva migraciones, publica las trece con su verify_jwt, cada una con keys.ts y origins.ts, con --dry-run solo lee, volver a correrlo no aplica SQL, y los secretos se rechazan sin escribir ni mostrar valores cuando falta uno, sobra uno o la forma no es la del plan
- Regla de siempre. Un plan no deja una función de SQL más vieja que una migración posterior del repo. b17 no aplica SQL, así que no la rompe, pero si una migración nueva redefine una función que las de b17 llaman (por ejemplo checkout_context), esa migración va en el plan que publique la función que la usa

Para los bloques que siguen (ya pasó con B13 y con B14)

- Cuando un bloque nuevo vuelve a definir una función de un plan anterior hay dos casos. Si la función vive en un archivo manual del plan anterior, como delete_my_data en banco-b11.sql, el archivo manual sigue a la última migración. Si vive en una migración, como bank_version_issues en bank_core, el plan anterior suma la migración nueva al final de sus archivos de SQL, con una nota que lo diga, y el plan nuevo la lleva también. Sin eso el plan anterior se detiene, y con eso se puede volver a correr cuando el bloque nuevo ya está en el repo
- El plan de un bloque nuevo va al final de la lista FROM_B10 de la prueba, con su SQL y sus funciones. El resto de la prueba corre con él sin cambios

## Pregrado, el plan a2 (A2 del plan de pregrado)

Escrito el 2026-12-09. Nada de esta sección se ha corrido contra ningún servidor. El plan y su guía se hicieron solo con archivos y pruebas. Todo lo que cambia la base real es la compuerta 1 de Ricardo.

Leyenda de la guía
- **[COMPUERTA DE RICARDO]** solo lo hace Ricardo, o la sesión con su sí expreso de ese momento
- **[ENSAYO]** va solo en el proyecto de prueba, nunca en el real
- Todo lo demás lo puede preparar la sesión sin tocar el real

### Qué lleva deploy/a2.json

- Catorce migraciones de SQL aplicadas, una ya cubierta y una pendiente de aplicar (20261226000001_my_commissions, la vista del promotor de sus comisiones y el candado de esconder el último cuestionario de una clase publicada, que vuelve a definir instr_set_quiz_status), en el orden de su fecha. La última, 20261225000001_trigger_function_grants, quita a anon y a authenticated el permiso de ejecutar las funciones de disparador, que la primera aplicación real encontró abierto en dos. Las dos últimas son 20261223000001_commissions (E2) y 20261224000001_instructor_panel (D1), sumadas el 2026-12-09. Las dos amplían la lista de tipos de admin_course_actions sumando a lo que ya haya, así que conviven en cualquier orden. 20261201000001_access_devices, 20261210000001_course_catalog_access, 20261210000002_instructor_is_not_team (ya viaja en b11, aquí se salta si b11 corrió), 20261212000001_lesson_video_progress, 20261214000001_course_checkout, 20261216000001_course_store, 20261217000001_course_quizzes, 20261218000001_attribution, 20261219000001_course_admin, 20261220000001_student_import, 20261221000001_course_refunds y 20261222000001_course_emails
- Cinco con comprobación del final, la de su archivo. catalog_access, checkout, attribution, refunds y emails. Solo miran estructura y permisos, no datos que cambie el admin
- Siete Edge Functions nuevas, todas con verify_jwt en true. lesson-playback, lesson-progress, lesson-video-upload, lesson-file, lesson-file-upload (D1), create-course-checkout y course-refund
- Las tres del ENARM que el dueño retiró el 21 de diciembre de 2026, create-checkout, create-portal-session y cancel-subscription, ya no van en a2. Contestan 410 a propósito y volver a publicarlas las encendería otra vez. Tampoco van en b10, b15 ni b17, de donde se quitaron al juntar las ramas del cierre. Una prueba revisa que ningún plan las lleve, así que donde esta guía cuente trece funciones de b15 o de b17, hoy son diez
- Doce que ya existían, menos esas tres, y se vuelven a publicar porque empaquetan _shared/runtime.ts, courseCheckout.ts, courseRefund.ts, video.ts, email.ts, payments.ts y stripe.ts, que cambiaron desde f2. Son payment-webhook-stripe y payment-webhook-mercadopago, send-emails, email-unsubscribe, analytics-flush, monitoring-test, bank-sync, ai-proxy y ai-batch. Cada una con el verify_jwt de siempre. admin-reset-mfa no cambió y se queda en b9
- Un secreto con forma revisada, STUDIARE_BUNNY_LIBRARY_ID. Las llaves de Bunny, de Stripe y de Resend las pone Ricardo directo en Supabase y no pasan por la herramienta
- Sin archivos de supabase/manual, sin anonExecutable y sin overloads. La prueba contra la API falsa los revisó y no hicieron falta

Pruebas que lo cuidan (scripts/deploy)
- coverage.test.ts falla si una migración 202612 no está en ningún plan, si a2 no lleva todas y en el orden en que se aplican (por número, con 20270203000005 después de 20270206000001), si en algún plan las migraciones no van en ese orden, si supabase/tests/lib/db.sh repite las del cierre en otro orden, si una función de supabase/functions no está en ningún plan, o si a una función le falta su línea supabase functions deploy o su verifyJwt
- plans.test.ts ya trae a2 en la lista FROM_B10. Corre b11 a b18, f2 y a2 en ese orden desde un proyecto con solo B10, los repite al revés sin SQL nuevo y revisa las comprobaciones en rojo
- La prueba existente que compara cada verifyJwt con su index.ts también cubre a2

### Cómo sumar lo que viene

- **E2, 20261223000001_commissions.sql.** Agrégala al final de migrations de a2 y su nombre (commissions) a la lista a2 de FROM_B10 en plans.test.ts. coverage.test.ts falla hasta que lo hagas. Si redefine una función de una migración anterior de este plan, la herramienta lo dice al correr la prueba
- **D1, 20261224000001_instructor_panel.sql y su función de subida de archivos.** Igual. La migración al final de migrations y la función nueva al final de functions, con verify_jwt en true si verifica la sesión del instructor. La función necesita su línea supabase functions deploy en el index.ts. Suma su slug a la lista de FROM_B10
- **G3, 20261227000001_reviews_booking.sql.** Igual. La migración al final de migrations de a2 y su nombre (reviews_booking) al final de la lista a2 de FROM_B10 en plans.test.ts. No trae Edge Functions ni comprobación al final. public_reviews es la única función nueva que ejecuta anon, y su GRANT va en el mismo archivo, así que el plan no necesita anonExecutable
- **B3, 20261228000001_course_subscriptions.sql y la función create-plan-checkout.** Agregadas al final de a2 (verify_jwt en true). Sin comprobación al final. Además payment-webhook-stripe y create-portal-session cambian (avisos de plan y portal de plan), y se vuelven a publicar con el plan. Secretos nuevos que pone Ricardo directo en Supabase, STRIPE_PORTAL_CONFIG_COURSE_PLAN (configuración del portal solo para cancelar, cambiar tarjeta y ver facturas). El orden importa, primero el SQL y después el webhook y las funciones. La configuración del portal de planes exige cancelar al final del periodo y el cambio de plan apagado, y las del ENARM no deben listar productos de plan. Detalle en docs/SUSCRIPCIONES.md
- **20261229000001_permissions_hardening.sql, auditoría de permisos del 2026-12-10.** Igual. La migración al final de migrations de a2 y su nombre (permissions_hardening) al final de la lista a2 de FROM_B10 en plans.test.ts. No trae Edge Functions. Si se vuelve a correr 20261210000001, después va 20261229000001, porque la vieja devuelve a authenticated el permiso de can_manage_grant. La lectura directa de access_grants queda solo para el admin (el instructor usa instr_students), admin_set_promoter y admin_revoke_promoter pasan por course_admin_gate, nadie se da de alta como promotor ni se registra un pago a sí mismo, y admin_list_users filtra por instructor. Va al final, porque redefine funciones de attribution, commissions y admin_users. Sin comprobación al final
- **20261229000002_person_log.sql, bitácora de una persona para /admin/personas.** Igual. La migración al final de migrations de a2 y su nombre (person_log) al final de la lista a2 de FROM_B10 en plans.test.ts. No trae Edge Functions ni comprobación al final. Solo agrega admin_person_log (lectura). Va después de permissions_hardening, y la pantalla funciona sin ella con un aviso en la bitácora
- **20261230000001_plan_scopes_ladder.sql.** La escalera de planes. Va al final de migrations de a2 y su nombre (plan_scopes_ladder) al final de la lista a2 de FROM_B10 en plans.test.ts. Redefine grant_access y my_access, así que 20261210000001 y 20261228000001 ya no se vuelven a correr solas. Si se vuelven a correr, después va 20261230000001, porque la primera redefine grant_access y my_access sin ai y la segunda vuelve a sembrar a Premium con all_courses. Premium pasa a abrir herramientas e IA sin cursos. Toca la base real, así que solo con el sí de Ricardo. Detalle en docs/SUSCRIPCIONES.md
- **20261230000002_pro_ai.sql.** Agrega la fila (pro, ai) a plan_scopes. Ricardo confirmó el 2026-12-10 que el plan más alto incluye la IA. Está en deploy/a2.json y en la lista de plans.test.ts, después de la escalera, y ya se aplicó a la base real
- **20270101000001_course_waitlist.sql.** El registro anticipado de los cursos próximos. Va al final de migrations de a2 y su nombre (course_waitlist) al final de la lista a2 de FROM_B10 en plans.test.ts. No trae Edge Functions ni comprobación al final. public_upcoming_courses y join_course_waitlist las ejecuta anon, y su GRANT va en el mismo archivo. La bandera courseWaitlist nace apagada por ausencia y la migración no escribe en feature_flags. Las condiciones salen de la columna terms de upcoming_courses. Antes de prender la bandera hay que sumar este tratamiento de datos al aviso de privacidad y subir su versión. Toca la base real, así que solo con el sí de Ricardo. Detalle en docs/REGISTRO_ANTICIPADO.md
- **Los paneles del administrador según las láminas de Ricardo, siete migraciones.** Igual, al final de migrations de a2 y sus nombres al final de la lista a2 de FROM_B10. Ninguna trae comprobación al final. Tocan la base real, así que solo con el sí de Ricardo
  - 20270110000001_course_approval. Lo nuevo de un instructor queda pendiente hasta que el administrador lo aprueba, y los precios en borrador. Lo que ya estaba publicado sigue publicado
  - 20270110000002_people_directory. La tabla de Personas, el nombre completo y la universidad, que son opcionales, y liberar un solo dispositivo
  - 20270110000003_instructor_file. La ficha del instructor, con la semblanza y la foto que se piden, se autorizan y se ocultan. La pantalla Mi perfil del instructor la necesita
  - 20270111000001_sales_insights. La gráfica de ventas, la tabla por instructor y la regalía. Los porcentajes y para quién son se capturan en Configuración y viven solo en la base
  - 20270111000002_coupon_edit. Editar y eliminar cupones sin tocar las compras que ya los usaron
  - 20270111000003_commission_balance_payout. El corte del mes se prepara solo el día 1 y el pago salda todo lo que se debe. Programa el trabajo comisiones-corte en pg_cron
  - 20270111000004_upcoming_admin. Crear, editar, apagar y eliminar encuestas. Antes de aplicarla se publica send-emails, y se revisa si alguna encuesta real tiene código sin tope, porque desde aquí sin tope quiere decir para todos
- **20270112000001_admin_as_instructor.sql.** Un administrador o el dueño también pueden ser instructores de un curso, tener su ficha y crear cursos a su nombre, sin cambiar de rol. Solo redefine funciones con la misma firma. Igual, al final de migrations de a2 y de la lista a2 de FROM_B10, sin comprobación al final. Se aplica antes de publicar la página que la usa y solo con el sí de Ricardo
- **20270113000001_alumni_reviews.sql.** Encuesta y reseñas de exalumnos. Solo agrega tablas y funciones, y nace apagada porque pide la bandera alumniReviews. Igual, al final de migrations de a2 y de la lista a2 de FROM_B10, sin comprobación al final. Los pasos para abrirla están en docs/RESENAS_EXALUMNOS.md y piden el sí de Ricardo
- **20270114000001_waitlist_code_uses.sql.** Separa a cuántas personas se les manda el código del registro anticipado y cuántas veces sirve. Agrega una columna y redefine join_course_waitlist con la misma firma. El orden con send-emails no importa. Aplicada a la base real el 2026-12-15
- **20270115000001_referral_credits.sql.** Créditos por invitar (E3). Nace apagada, porque pide la bandera referralRewards. Igual, al final de migrations de a2 y de la lista a2 de FROM_B10, sin comprobación al final. El orden es la migración, luego create-cart-checkout, y al final la bandera y la página. Los pasos están en docs/CREDITOS.md y piden el sí de Ricardo
- **20270116000001_course_support.sql.** Seguimiento por WhatsApp y sesión semanal en Google Meet (Bioquímica y Biología celular). Solo agrega tablas y funciones. Nace apagada, porque pide la bandera courseSupport. Igual, al final de migrations de a2 y de la lista a2 de FROM_B10, sin comprobación al final. El orden es la migración, luego la bandera, y al final el instructor llena su panel. Aplicada a la base real y bandera prendida el 16 de diciembre de 2026 con el sí de Ricardo, funciones verificadas contra la copia local
- **20270118000001_stale_checkouts.sql.** Compras abandonadas. Redefine open_course_checkout con la misma firma, agrega close_stale_instant_checkouts y programa el trabajo compras-vencidas en pg_cron cada 15 minutos. Igual, al final de migrations de a2 y de la lista a2 de FROM_B10, sin comprobación al final. No pide volver a publicar ninguna Edge Function. La limpieza cierra la tarjeta de Stripe vencida hace más de una hora, Mercado Pago vencido hace más de tres días y lo que nunca ligó sesión con más de dos horas. Escrita y sin aplicar. Pide el sí de Ricardo. Antes de aplicarla son requisito las dos cosas
  - El webhook de Stripe publicado de nuevo y una compra de prueba completa por cada forma de pago que se ofrece (Apple Pay, Google Pay, y Mercado Pago con tarjeta, OXXO y SPEI), cada una con su aviso recibido. Un pago que se confirme después del cierre queda como incidente paid_after_close y sin acceso
  - Revisar en Stripe y en Mercado Pago las órdenes pendientes actuales antes de la primera corrida, porque el cierre no se deshace. Esta consulta de solo lectura da lo que se cerraría

  ```sql
  select 'compra' as tipo, c.id, c.user_id, c.provider, c.method, c.checkout_session_id, c.expires_at, c.created_at
  from public.course_checkouts c
  where c.status = 'pending' and (
    (c.checkout_session_id is not null and c.provider = 'stripe' and c.method = 'card'
      and c.expires_at < now() - interval '1 hour')
    or (c.checkout_session_id is not null and c.provider = 'mercadopago'
      and c.expires_at < now() - interval '3 days')
    or (c.checkout_session_id is null and c.created_at < now() - interval '2 hours'))
  union all
  select 'orden suelta', o.id, o.user_id, o.provider, o.method, o.checkout_session_id, o.expires_at, o.created_at
  from public.orders o
  where o.status = 'pending' and o.checkout_id is null and o.provider = 'stripe' and (
    (o.checkout_session_id is not null and o.method = 'card' and o.expires_at < now() - interval '1 hour')
    or (o.checkout_session_id is null and o.created_at < now() - interval '2 hours'))
  order by created_at;
  ```

- **20270120000001_playback_binge_alert.sql.** Alerta por consumo raro. Avisa al administrador, en Avisos, cuando una cuenta que no es del equipo pide en 24 horas el video de 60 por ciento o más de las clases de un mismo curso de 8 clases o más, o 25 clases distintas de un curso. Solo avisa, no suspende ni bloquea. Agrega el ajuste playback_binge_policy en platform_settings, las funciones internas playback_binge_rules y detect_playback_binges, el índice lesson_playback_log_delivered_at y el trabajo consumo-raro en pg_cron, a los minutos 7 y 37 de cada hora. No redefine nada del camino del video. Igual, al final de migrations de a2 y de la lista a2 de FROM_B10, con comprobación al final (en el plan y en PREGRADO_CHECKS). No pide volver a publicar ninguna Edge Function. Conviene publicar antes la página, que trae el texto del aviso nuevo. Aplicada a la base real el 17 de diciembre de 2026 con el sí de Ricardo
  - Los umbrales se cambian sin otra migración, desde el editor SQL, con los campos que se quieran

  ```sql
  update public.platform_settings
    set value = value || '{"ratioPercent": 70, "absoluteLessons": 30}'::jsonb, updated_at = now()
    where key = 'playback_binge_policy';
  ```

  - Los campos son enabled (true), windowHours (24), minCourseLessons (8), ratioPercent (60), absoluteLessons (25) y cooldownDays (7). Con enabled en false deja de avisar sin quitar el trabajo programado. Un valor fuera de rango se ignora y queda el de fábrica
  - Una cuenta no genera otro aviso del mismo curso mientras tenga uno abierto, ni en los 7 días que siguen a uno atendido
  - Esta consulta de solo lectura da las cuentas que más clases de un mismo curso pidieron en las últimas 24 horas, sin escribir nada. Sirve para ver cuánto ruido habría antes de aplicarla y para afinar los umbrales

  ```sql
  select l.user_id, b.subject_id, count(distinct l.lesson_id) as clases_pedidas
  from public.lesson_playback_log l
  join public.lessons ls on ls.id = l.lesson_id
  join public.blocks b on b.id = ls.block_id
  where l.delivered_at > now() - interval '24 hours' and not l.staff
  group by l.user_id, b.subject_id
  order by clases_pedidas desc
  limit 20;
  ```

- **20270122000003_course_payment_recheck.sql y la Edge Function course-payment-recheck.** Aplicada a la base real el 2026-12-18. Volver a consultar el pago de una compra del carrito que se quedó pendiente. Solo el aviso de la pasarela liquida una compra, así que si un aviso de Stripe o de Mercado Pago se pierde, el alumno pagó y la compra sigue pendiente. Desde el detalle de la compra, en Ventas, el administrador oprime «Volver a consultar el pago», la función le pregunta a la pasarela y, si ya está pagada, la liquida por el mismo camino que el aviso (settle_course_checkout, con el monto y la moneda que dice la pasarela). También sirve en una compra vencida, fallida o cancelada. Si la pasarela tiene el pago queda en Cobros por revisar, sin dar el acceso solo. La migración va al final de migrations de a2 y de la lista a2 de FROM_B10, sin comprobación al final, y en la lista de las que se vuelven a correr en supabase/tests/lib/db.sh. La función va al final de functions de a2 y de la lista de plans.test.ts. Escritas, sin aplicar y sin publicar. Las dos piden el sí de Ricardo
  - Qué agrega la migración. El tipo payment_rechecked en la bitácora del panel, admin_begin_payment_recheck (con la sesión del administrador, pide course_admin_gate y deja el renglón de la bitácora antes de hablar con la pasarela) y course_payment_recheck_target (la pasarela, la sesión o la order guardada, el estado y el vencimiento, solo con la llave de servicio). Solo agrega, sin drop de tablas ni delete, y no redefine nada
  - Qué secretos usa la función. STRIPE_SECRET_KEY y MERCADOPAGO_ACCESS_TOKEN, los mismos que ya tienen payment-webhook-stripe, payment-webhook-mercadopago y create-cart-checkout. No hay secreto nuevo que poner. Solo lee de la pasarela (la sesión de Checkout en Stripe y la order en Mercado Pago), nunca cobra ni devuelve. Sin la llave de la pasarela de esa compra contesta not_configured
  - Se publica con verify_jwt en true, como course-refund

    ```
    supabase functions deploy course-payment-recheck
    ```

  - Por qué pide el sí de Ricardo. Usa la llave real de Stripe y el token real de Mercado Pago, y puede dar un acceso y generar su comisión, sus créditos y su correo de compra, igual que un aviso
  - Orden. Primero la migración, después la función y al final la página. Si la página sale antes, el botón contesta que la herramienta todavía no está disponible. Si la función sale antes que la migración, contesta lo mismo
  - Lo que contesta, sin datos del pagador ni de la tarjeta
    - paid. La pasarela ya tenía el pago y la compra quedó pagada en ese momento
    - already_paid. La compra ya estaba pagada. No se vuelve a liquidar
    - still_pending. La pasarela todavía no tiene el pago. Trae el vencimiento si lo hay
    - closed. La compra ya estaba vencida, fallida o cancelada, o la pasarela dio la sesión o la order por vencida o cancelada y la compra se cerró, como lo habría hecho su aviso
    - amount_mismatch. Se pagó un monto distinto al de la compra. No se da acceso y queda el incidente, igual que con el aviso
    - needs_review. El pago existe y la base lo dejó como incidente (pagada después de cerrada, o un cobro que ya es de otra compra). Se revisa en la pasarela
    - no_reference. La compra nunca abrió su página de pago, o es de la cuenta anterior de Mercado Pago y guarda una preferencia en lugar de una order
    - not_found. La compra no existe
    - provider (la pasarela no contestó) y not_configured (falta la llave, la migración o la función)
  - No duplica. El id de aviso de la consulta es propio, `recheck:<compra>:paid` en Stripe y `recheck:<order>:<estado>` en Mercado Pago, así que no choca con el de la pasarela. Si el aviso de verdad llega después, la base contesta already_paid y no repite el acceso, la comisión, los créditos ni el correo. Lo prueba supabase/tests/course_payment_recheck_test.sql, sección R6
  - En Stripe la compra queda con la hora de la consulta como hora de pago, porque la sesión no trae la hora del cobro. En Mercado Pago queda con la hora de la order, igual que con su aviso
  - Cada consulta deja un renglón payment_rechecked en la bitácora del panel con quién consultó, de qué alumno, de qué compra y en qué estado estaba, sin correos. Mientras la página no le ponga nombre a ese tipo, en la bitácora global sale como «Acción payment_rechecked», dentro de Otras
  - Esta consulta de solo lectura confirma, después de aplicar la migración, que las dos funciones quedaron cerradas a quien no debe y que la bitácora acepta el tipo nuevo

  ```sql
  select p.proname, p.prosecdef as security_definer,
    has_function_privilege('anon', p.oid, 'execute') as anon_ejecuta,
    has_function_privilege('authenticated', p.oid, 'execute') as sesion_ejecuta,
    has_function_privilege('service_role', p.oid, 'execute') as servicio_ejecuta,
    (select pg_get_constraintdef(c.oid) like '%payment_rechecked%' from pg_constraint c
      where c.conname = 'admin_course_actions_action_check') as bitacora_lista
  from pg_proc p
  where p.pronamespace = 'public'::regnamespace
    and p.proname in ('admin_begin_payment_recheck', 'course_payment_recheck_target');
  ```

- **20270121000009_lesson_seen_marks.sql.** Aplicada a la base real el 2026-12-18. Que el avance de las clases exista de verdad. Los videos están en YouTube y en ese modo no se guardaba progreso, así que lesson_progress estaba vacía y Mis cursos, Inicio y la regla de devoluciones no tenían datos. Redefine con la misma firma record_lesson_progress y lesson_watch_percent para que cuenten también las partes de YouTube, con los mismos topes. Agrega la tabla lesson_seen_marks (la marca a mano de clase vista, aparte de lo reproducido), set_lesson_seen, my_lesson_progress y la función interna lesson_reported_percent. No toca course_order_watch_stats ni la regla de devoluciones. Igual, al final de migrations de a2 y de la lista a2 de FROM_B10, con comprobación al final (en el plan y en PREGRADO_CHECKS), y al final de la lista de las que se vuelven a correr en supabase/tests/lib/db.sh, porque 20261212000001 al repetirse regresa las dos funciones a su versión anterior. NO está aplicada a la base real y pide el sí de Ricardo
  - Orden. Primero la migración, después la Edge Function lesson-playback publicada de nuevo y al final la página. lesson-progress no cambia de código, no hace falta publicarla
  - Si lesson-playback sale antes que la migración, el reproductor avisa y la base contesta no_video. La página deja de avisar de esa clase hasta que se recarga y no pasa nada más
  - Si la página sale antes que todo lo demás, no se rompe. Sin la función nueva el reproductor no manda avisos en YouTube, y sin la migración no aparece el botón de marcar como vista y el avance se lee del dispositivo, como hoy
  - Lo que cambia y lo que no en devoluciones está en docs/VIDEO.md, sección 6
- **20270121000002_my_quiz_attempts.sql.** Aplicada a la base real el 2026-12-18. Historial de cuestionarios del alumno. Agrega dos funciones de lectura, quiz_overview (la pantalla de inicio de un cuestionario, que ya no abre el reloj al entrar) y my_quiz_grades (Mis calificaciones de un curso). Las dos piden sesión, dispositivo activo y acceso vigente, y nunca devuelven la respuesta correcta, la explicación ni lo que el alumno contestó. Sin tablas, sin datos y sin redefinir nada. Igual, al final de migrations de a2 y de la lista a2 de FROM_B10, con comprobación al final (en el plan y en PREGRADO_CHECKS). No pide volver a publicar ninguna Edge Function. La página se puede publicar antes o después. Sin la migración, la pantalla de inicio lee la vitrina y los intentos con las reglas por fila de siempre y Mis calificaciones avisa que todavía no está disponible. Falta el sí de Ricardo para aplicarla en la base real
- **20270121000003_admin_order_search.sql.** Aplicada a la base real el 2026-12-18. Buscador de compras y detalle de una orden, para contestar «pagué y no tengo acceso» desde Ventas. Agrega admin_search_orders (por parte del correo del alumno, rango de fechas en la hora de la plataforma, estado, forma de pago e identificador de la pasarela, con páginas y un tope de 1000 renglones por llamada, que es lo que usa el botón de bajar CSV) y admin_order_detail (qué se compró con sus nombres, montos y moneda, cupón, pasarela e identificadores, fechas, el acceso que generó con su vigencia, la solicitud de devolución, la reversa y la última disputa). Las dos solo leen, piden course_admin_gate y no dejan renglón en la bitácora del panel. No redefine nada, sin tablas ni datos. Igual, al final de migrations de a2 y de la lista a2 de FROM_B10, sin comprobación al final. No pide volver a publicar ninguna Edge Function. El orden entre publicar la página y aplicarla no importa. Sin ella, Ventas sigue mostrando las compras con el filtro por estado de antes y avisa que el buscador llega con la actualización del servidor, y el detalle muestra lo que ya trae la lista. Escrita y sin aplicar. Pide el sí de Ricardo
  - Esta consulta de solo lectura confirma, después de aplicarla, que las dos funciones quedaron cerradas a quien no tiene sesión

  ```sql
  select p.proname, p.prosecdef as security_definer, p.provolatile = 's' as solo_lee,
    has_function_privilege('anon', p.oid, 'execute') as anon_ejecuta,
    has_function_privilege('authenticated', p.oid, 'execute') as sesion_ejecuta
  from pg_proc p
  where p.pronamespace = 'public'::regnamespace and p.proname in ('admin_search_orders', 'admin_order_detail');
  ```
- **20270121000008_expired_access.sql.** Aplicada a la base real el 2026-12-18. Lo que pasa después de comprar. Agrega my_expired_access (los accesos propios a un curso, una unidad o una clase que ya vencieron o que se quitaron, con su fecha y un estado, sin el motivo guardado, y sin lo que hoy vuelve a estar cubierto por un acceso vigente), el tipo de correo course_access_expiring, el ajuste course_expiry_emails en platform_settings y enqueue_course_expiry_reminders. Solo agrega, no redefine nada y no lleva drop ni delete. Va al final de migrations de a2 y de la lista a2 de FROM_B10, con su comprobación (vencidos_creado, aviso_sembrado y la_api_encola_avisos) en el plan y en PREGRADO_CHECKS. Escrita y sin aplicar. Pide el sí de Ricardo
  - El orden entre publicar la página y aplicarla no importa. Sin la función, Mis cursos no muestra la sección Vencidos y todo lo demás sigue igual
  - Aplicarla no manda ni prepara ningún correo. El ajuste nace apagado (enabled en false) y la función no queda programada en Cron
  - El aviso de vencimiento por correo eran tres pasos aparte, y cada uno pide el sí de Ricardo en ese momento porque es enviar correos a alumnos. Hoy solo falta el 3
    1. HECHO. Volver a publicar la Edge Function send-emails, que trae la plantilla course_access_expiring. Se publicó el 2026-12-18 desde el commit d27512a7, con el sí de Ricardo, y esa versión ya la trae (PROGRESS.md, «Base real y funciones del servidor al día»). Sin ella el correo quedaría en la cola como saltado por tipo desconocido
    2. Programar el trabajo diario. Desde 20270209000003_admin_closing.sql lo programa esa migración, con este mismo nombre y hora, solo si course_expiry_emails sigue apagado al aplicarla. Si ya está prendido no lo programa, lo dice con un aviso y se pega a mano en el editor de SQL con el sí de Ricardo en ese momento, porque desde el día siguiente salen correos. Antes de esa migración se pegaba a mano, una vez

       ```sql
       select cron.schedule(
         'correos-vencimiento-cursos',
         '17 15 * * *',
         $job$ select public.enqueue_course_expiry_reminders() $job$
       );
       ```

    3. FALTA, con el sí de Ricardo. Prender el ajuste. Mientras enabled siga en false el trabajo corre y no encola nada. includeMigration en true suma los accesos que llegaron de la migración del sitio anterior

       ```sql
       update public.platform_settings
         set value = jsonb_build_object('enabled', true, 'includeMigration', false), updated_at = now()
         where key = 'course_expiry_emails';
       ```

       Con la migración 20270121000005 aplicada, este paso también se hace sin SQL, en Administración, Funciones y reglas, regla Aviso por correo de acceso por vencer. La página dice que manda correos a alumnos y pide confirmar antes de guardar, y el cambio queda en la bitácora. Sigue siendo enviar correos a alumnos, así que pide el mismo sí de Ricardo

  - Además tiene que estar prendido el interruptor general email_delivery y el tipo no debe estar en pausa. Para apagarlo de nuevo basta regresar enabled a false o pausar el tipo desde Administración
  - Ojo. enabled solo se revisa al encolar. Un aviso que ya está en la cola sale en el siguiente envío aunque enabled regrese a false. Para frenar también lo encolado hay que pausar el tipo course_access_expiring en email_delivery
  - El día que se prenda, quien tenga un acceso a 15 o más días y hasta 30 recibe el aviso de 30, y quien lo tenga a 7 o menos el de 7. Entre 8 y 14 días no sale nada hasta que lleguen a 7. Conviene contar antes a cuántos alumnos les tocaría, con una consulta de solo lectura sobre access_grants

- **20270121000004_instructor_quiz_results.sql.** Aplicada a la base real el 2026-12-18. Panel del instructor, de la auditoría de pregrado. Cierra un hueco de privacidad. La regla por fila de quiz_attempts dejaba al instructor leer por la API los intentos de los cuestionarios de sus cursos, con el id de la cuenta de cada alumno. Redefine quiz_attempt_visible (misma firma, la regla no se toca) para que solo pasen el alumno desde su dispositivo activo y el administrador. Agrega instr_quiz_results e instr_quiz_result (resultados por cuestionario y acierto por pregunta, solo agregados y con estado calibrando mientras haya menos de 5 intentos), instr_earnings_by_month (lo que le toca al instructor por mes, con las mismas ayudas del tablero del admin) e instr_move_lesson (pasa a otra unidad del mismo curso una clase que nunca se ha publicado). Sin tablas, sin datos, sin drop ni delete. Igual, al final de migrations de a2 y de la lista a2 de FROM_B10, con comprobación al final (en el plan y en PREGRADO_CHECKS). No pide volver a publicar ninguna Edge Function. La página se puede publicar antes o después. Sin la migración, Resultados y mover una clase avisan que todavía no están disponibles y Mis ventas muestra lo cobrado como antes. Falta el sí de Ricardo para aplicarla en la base real
- **20270121000005_admin_settings_panel.sql.** Aplicada a la base real el 2026-12-18. Funciones, reglas y bitácora global del administrador, para operar sin el editor SQL. Suma a la bitácora del panel los tipos feature_flag_set y setting_updated, y un disparador en platform_settings que deja un renglón por cada cambio hecho con sesión por la API (por las funciones nuevas o por lo que el cajón de Configuración ya escribía directo), solo con números y sí o no, nunca con textos. Agrega admin_set_feature_flag (una bandera de una lista cerrada, sin requireMfa ni las del ENARM), admin_update_setting (campos de device_policy, playback_binge_policy, course_refunds, waitlist_limits y alumni_review_limits, de course_cart solo cuántas cosas caben en una compra y de course_expiry_emails sus dos sí o no, cada uno con su tipo y su rango, y ninguna clave de dinero) y admin_action_log (la bitácora global de solo lectura, por tipo, por fechas y por páginas, con alias y sin correos). Las tres piden course_admin_gate. No redefine ninguna función anterior, sin datos y sin borrar nada. Igual, al final de migrations de a2 y de la lista a2 de FROM_B10, sin comprobación al final. No pide volver a publicar ninguna Edge Function. El orden entre publicar la página y aplicarla no importa. Sin ella, el panel Funciones y reglas muestra todo en lectura y avisa que guardar llega con la actualización del servidor, y Bitácora avisa lo mismo. La lista de banderas y los rangos se repiten en la página y una prueba unitaria los compara con este archivo, así que sumar una bandera al panel pide otra migración. El plazo y el porcentaje de la devolución también están escritos en los textos legales, y cambiarlos desde el panel no cambia esos textos. Escrita y sin aplicar. Pide el sí de Ricardo
  - Esta consulta de solo lectura confirma, después de aplicarla, que las tres funciones quedaron cerradas a quien no tiene sesión y que el disparador está puesto

  ```sql
  select p.proname, p.prosecdef as security_definer,
    has_function_privilege('anon', p.oid, 'execute') as anon_ejecuta,
    has_function_privilege('authenticated', p.oid, 'execute') as sesion_ejecuta,
    exists (select 1 from pg_trigger t where t.tgname = 'platform_settings_log'
      and t.tgrelid = 'public.platform_settings'::regclass) as rastro_puesto
  from pg_proc p
  where p.pronamespace = 'public'::regnamespace
    and p.proname in ('admin_set_feature_flag', 'admin_update_setting', 'admin_action_log');
- **20270121000001_account_sanctions.sql.** Sanciones a una cuenta que grabó o repartió contenido. Suspender una cuenta y levantar la suspensión desde Personas (tabla account_suspensions y las funciones admin_user_sanction_state, admin_suspend_user y admin_unsuspend_user). Una cuenta suspendida no tiene acceso al contenido ni a las clases de muestra, el video le contesta suspended y no abre compras nuevas. Sí entra, ve sus recibos y puede eliminar su cuenta. Redefine con la misma firma y los mismos permisos has_access, lesson_playback_grant y open_plan_checkout, cada una con una condición más. Agrega un disparador en orders y en course_checkouts que solo frena lo que nace en pending, y dos en auth.users que nunca impiden borrar ni registrar una cuenta. Suma user_suspended, user_unsuspended y access_revoked_sanction a la bitácora del panel sin reemplazar la lista. No toca orders, payments, commission_ledger ni credit_ledger. Igual, al final de migrations de a2 y de la lista a2 de FROM_B10, con comprobación al final (en el plan y en PREGRADO_CHECKS), y al final de la lista de recarga de supabase/tests/lib/db.sh. No pide volver a publicar ninguna Edge Function, porque lesson-playback ya pasa la razón que le da la base. Conviene publicar antes la página, que trae los botones y los textos. Aplicada a la base real el 17 de diciembre de 2026 con el sí de Ricardo, registrada como account_sanctions
  - Dos cosas nacen apagadas en el ajuste sanction_policy de platform_settings, porque tienen implicación legal sin resolver (preguntas 16 y 24 de docs/legal/PREGUNTAS-ABOGADO-Y-CONTADOR.md). Quitar un acceso de compra sin devolución (admin_revoke_purchased_access y el botón Quitar por sanción) y que la cuenta nueva de un correo sancionado nazca suspendida. Con lo segundo apagado, ese registro solo deja un aviso sanctioned_signup en Avisos
  - Se prenden sin otra migración, desde el editor SQL, cada una por su lado y solo con el sí de Ricardo

  ```sql
  update public.platform_settings
    set value = value || '{"revokePurchasedAccess": true}'::jsonb, updated_at = now()
    where key = 'sanction_policy';
  ```

  ```sql
  update public.platform_settings
    set value = value || '{"suspendSanctionedSignup": true}'::jsonb, updated_at = now()
    where key = 'sanction_policy';
  ```

  - Para ver las cuentas suspendidas hoy, que el panel todavía no lista juntas

  ```sql
  select user_id, origin, reason, suspended_at
  from public.account_suspensions
  where lifted_at is null
  order by suspended_at desc;
  ```

- **20270122000001_instructor_fixes.sql.** Aplicada a la base real el 2026-12-18. Arreglos del panel del instructor, de la auditoría del 18 de diciembre de 2026. Solo redefine tres funciones con la misma firma y repone sus permisos. Sin tablas, sin datos, sin drop ni delete. quiz_user_can_take deja pasar al alumno solo a un cuestionario publicado. Uno escondido ya no sale en la clase ni se puede empezar, y solo lo termina quien ya tenía corriendo un intento con tiempo. Las calificaciones que el alumno ya tenía se conservan en Mis calificaciones y quien administra el cuestionario lo sigue abriendo. instr_students cuenta en el avance una clase con 90 por ciento del video visto o con la marca de clase vista. instr_set_status acepta draft para retirar de aprobación lo que está pending, con lo pending que tenga dentro (retirar una unidad regresa sus clases en espera, y retirar un curso sus unidades y sus clases en espera). Lo publicado o escondido no vuelve a borrador. Igual, al final de migrations de a2 y de la lista a2 de FROM_B10, con comprobación al final (en el plan y en PREGRADO_CHECKS), y al final de la lista de las que se vuelven a correr en supabase/tests/lib/db.sh, porque 20261224000001 y 20270110000001 al repetirse regresan las tres funciones a su versión anterior. Su prueba es supabase/tests/instructor_fixes_test.sql. Escrita y sin aplicar. Pide el sí de Ricardo
  - Depende de 20270121000009_lesson_seen_marks.sql, que crea lesson_seen_marks. Si esa no está aplicada, esta se detiene con un error claro antes de cambiar nada. Va después de ella y después de las dos que redefine
  - No pide volver a publicar ninguna Edge Function. La página se puede publicar antes o después. Sin la migración, Retirar de aprobación avisa que llega con la actualización del servidor, el avance de Mis alumnos sigue contando solo el video y un cuestionario escondido sigue abierto a quien tiene acceso. Ojo con eso último. El aviso que ve el instructor al esconder un cuestionario dice que los alumnos ya no lo pueden empezar, y eso solo es cierto con la migración aplicada, así que conviene aplicarla junto con la página
  - Efecto que hay que saber antes de aplicarla. Un alumno que tenga abierto un cuestionario sin tiempo límite en el momento en que el instructor lo esconde ya no lo puede enviar, y lo que llevaba contestado no se guarda. Con tiempo límite sí lo termina. Los cuestionarios que hoy ya están escondidos en la base dejan de verse para los alumnos en cuanto se aplique
- **20270122000002_admin_money_attention.sql.** Aplicada a la base real el 2026-12-18. Cobros por atender, correos fallidos y huecos de la bitácora del administrador. Un pago con un monto distinto al de la compra, o que ya pertenecía a otra compra, dejaba al alumno pagado y sin acceso y ninguna pantalla lo mostraba. Agrega el disparador order_incident_alert, que deja un aviso al admin por cada incidente de esos dos tipos, y las funciones admin_money_attention, admin_grant_incident_access, admin_close_money_incident_by_transfer, admin_failed_emails y admin_requeue_email. Redefine con la misma firma admin_resolve_money_incident, admin_remove_waitlist_entry, admin_set_alumni_review_status y admin_remove_alumni_review. No cambia ninguna función de pago ni de webhook
  - Aplicarla no manda correos ni mueve dinero. Desde ese momento cada pago que no cuadre deja un aviso en Avisos y sale en Cobros por revisar, dentro de Ventas
  - Dar el acceso desde un cobro por revisar crea un acceso a mano por los meses que daba la compra. No marca la orden pagada y no calcula comisiones ni créditos. Si después hay que cobrar bien esa compra, se hace por fuera
  - Volver a intentar un correo fallido solo lo regresa a la cola. Sale en el siguiente envío si email_delivery está prendido y su tipo no está en pausa. Si el correo era para un alumno, eso es mandarle un correo, así que la página pide confirmar
  - Sin la migración la página no se rompe. Cobros por revisar cae a la lista de antes y esconde Dar el acceso y Cerrar como devuelto, y la lista de correos fallidos dice que todavía no está disponible
  - Orden. Va después de 20270121000001. Si se vuelve a correr 20261221000001, 20270101000001 o 20270113000001, después va esta, porque aquellas traen la versión anterior de las funciones redefinidas (supabase/tests/lib/db.sh)
  - Esta consulta de solo lectura confirma, después de aplicarla, que el disparador está puesto y que las funciones nuevas quedaron cerradas a quien no tiene sesión

  ```sql
  select p.proname, p.prosecdef as security_definer,
    has_function_privilege('anon', p.oid, 'execute') as anon_ejecuta,
    has_function_privilege('authenticated', p.oid, 'execute') as sesion_ejecuta,
    exists (select 1 from pg_trigger t where t.tgname = 'order_incidents_alert'
      and t.tgrelid = 'public.order_incidents'::regclass) as disparador_puesto
  from pg_proc p
  where p.pronamespace = 'public'::regnamespace
    and p.proname in ('admin_money_attention', 'admin_grant_incident_access',
      'admin_close_money_incident_by_transfer', 'admin_failed_emails', 'admin_requeue_email')
  order by p.proname;
  ```

- **20270122000004_student_emails.sql.** Los correos que la plataforma le promete al alumno y que no existían. Siembra cinco tipos de correo (course_refund_resolved, course_refund_done, waitlist_course_open, course_access_granted y course_payment_expired), agrega course_waitlist.open_notice_at, tres disparadores que solo encolan (course_refund_requests_email, course_order_reversals_email y orders_payment_expired_email), uno en la cola de correos (email_outbox_exhausted) y las funciones del panel admin_upcoming_open_preview, admin_notify_upcoming_open y admin_notify_course_access. No redefine ninguna función existente. No cambia ninguna función de pago, de devoluciones ni de webhook, claim_email_batch queda como en b15 y admin_give_course_access queda igual. Suma dos tipos al CHECK de la bitácora del panel sin reemplazar la lista. Va al final de migrations de a2 y al final de la lista de las que se vuelven a correr en supabase/tests/lib/db.sh. Su archivo no lleva comprobación al final, lo que hace lo revisa student_emails_test.sql. Escrita y sin aplicar
  - Aplicarla no manda ni encola ningún correo. Pero desde ese momento, con email_delivery prendido, cada solicitud de devolución que se apruebe o se rechace, cada devolución hecha y cada ficha de OXXO o SPEI que venza deja su correo en la cola, y send-emails lo manda en su siguiente vuelta. Aplicarla con el envío prendido es empezar a enviar correos a alumnos, así que pide el sí de Ricardo en ese momento
  - Orden. Primero se vuelve a publicar la Edge Function send-emails, que trae las plantillas nuevas. Después se aplica la migración. Al final se publica la página. Si la migración va antes que la función, un correo de un tipo nuevo queda en la cola como saltado por tipo desconocido y ya no sale. Si la página va antes que la migración, Avisar que ya abrió no logra contar a quién le llegaría y no manda nada, la casilla Avisarle por correo da el acceso y dice que el correo no se pudo mandar, y el texto de Mis compras que promete avisar por correo de la devolución todavía no se cumple
  - Avisar que ya abrió, en Encuestas, manda un correo a cada persona registrada en ESE curso próximo que no lo ha recibido. La página dice a cuántas personas antes de confirmar. Queda fuera quien ya lo recibió, quien se dio de baja y quien después de registrarse se negó a las finalidades secundarias en el aviso de privacidad de su cuenta. Repetirlo no manda nada dos veces
  - Antes de avisar de un curso que tiene código de registro anticipado hay que crear el cupón con ese mismo código en Cupones. Sin el cupón vigente la función se niega (coupon_missing) y no manda nada. El porcentaje que dice el correo es el que se le prometió a cada registro, y el del cupón lo pone el admin, así que conviene que sean el mismo
  - Avisarle por correo, al dar un acceso a mano, viene apagada. Marcada, la página pide confirmar que se manda un correo a una persona. Sale una sola vez por acceso
  - La ficha vencida avisa de OXXO y de SPEI pagados con Stripe. Una compra de Mercado Pago no entra. Una sesión que venció antes de dar la ficha tampoco avisa, porque no hubo ficha
  - Los cinco tipos salen en Pausar un tipo de correo. En pausa se encolan y esperan, y salen al reanudar. La ficha vencida de hace más de 7 días ya no sale, eso lo decide send-emails al mandarla. Con el envío apagado ninguno se encola, y lo que pase mientras tanto no se avisa después
  - Un aviso de pago pendiente que seguía en la cola ya no sale si su compra dejó de estar pendiente (se pagó, venció o se canceló), eso lo marca el disparador de las órdenes. Si su ficha de OXXO ya venció lo salta send-emails
  - Un correo que se mandó cinco veces sin que la base pudiera cerrarlo ya no se queda escondido en la cola. El quinto reclamo lo deja en Correos fallidos, y desde ahí se puede volver a intentar. Durante ese quinto envío, unos segundos, el correo se ve como fallido aunque después quede enviado
  - No se redefine claim_email_batch a propósito. Es del plan b15, y la herramienta de despliegue pide que un plan lleve toda migración que redefine sus funciones. Esta no puede ir en b15 porque toca tablas de pregrado
  - Esta consulta de solo lectura confirma, después de aplicarla, que los tipos, los disparadores y las funciones quedaron puestos y que las del panel están cerradas a quien no tiene sesión

  ```sql
  select
    (select count(*) from public.email_kinds where kind in ('course_refund_resolved', 'course_refund_done',
       'waitlist_course_open', 'course_access_granted', 'course_payment_expired')) as tipos_sembrados,
    (select count(*) from pg_trigger t where not t.tgisinternal and t.tgname in ('course_refund_requests_email',
       'course_order_reversals_email', 'orders_payment_expired_email', 'email_outbox_exhausted')) as disparadores_puestos,
    has_function_privilege('anon', 'public.admin_notify_upcoming_open(uuid, text)', 'execute') as anonimo_avisa,
    has_function_privilege('authenticated', 'public.claim_email_batch(integer)', 'execute') as sesion_reclama_la_cola,
    has_function_privilege('service_role', 'public.claim_email_batch(integer)', 'execute') as servidor_reclama_la_cola;
- **20270204000001_coupon_with_credits.sql.** Aplicada a la base real, comprobado el 2026-12-31. El código de descuento y los créditos en la misma compra, hasta llegar a 0. Al final de migrations de a2 y de la lista a2 de FROM_B10, sin comprobación al final
  - Orden. Va después de 20270118000001 y de 20270201000001. El tope del 100 por ciento no está aquí. Se sube aparte y al final con supabase/manual/creditos-hasta-el-total.sql, ya con send-emails, create-cart-checkout y la página publicadas
  - Efecto al aplicarla. Un cupón y los créditos ya se juntan, con el tope que esté guardado. Con el tope de hoy, la mitad de lo que queda después del cupón, nadie llega a 0
  - Si 20270109000001, 20270111000001, 20270115000001, 20270118000001, 20270122000004 o 20270201000001 se vuelven a correr, después va esta
  - Los pasos, el riesgo y cómo deshacerla están en docs/cierre/partes/creditos.md
  - Esta consulta de solo lectura confirma, después de aplicarla, que la cuenta sale bien, que el alumno no abre compras por su cuenta y que ninguna compra quedó sin cuadrar. Las cuatro primeras columnas deben salir en verdadero y la última en 0

  ```sql
  select
    public.credit_split(array[1000, 500]::bigint[], 1500, 100, 100, 1000) ->> 'total' = '1500' as llega_a_cero,
    public.credit_split(array[1000, 500]::bigint[], 1400, 100, 100, 1000) ->> 'total' = '500' as respeta_el_minimo,
    not has_function_privilege('authenticated',
      'public.open_course_checkout(uuid, uuid[], text, text, bigint, boolean)', 'execute') as el_alumno_no_abre,
    not has_function_privilege('authenticated',
      'public.credit_split(bigint[], bigint, numeric, bigint, bigint)', 'execute') as la_cuenta_es_interna,
    (select count(*) from public.course_checkouts
      where charged_total_mxn <> list_total_mxn - discount_total_mxn - credits_total_mxn) as compras_sin_cuadrar;
  ```

- **20270204000002_credits_wait_for_refunds.sql.** Aplicada a la base real, comprobado el 2026-12-31. Los créditos no se gastan mientras la compra que los generó se puede devolver. Al final de migrations de a2 y de la lista a2 de FROM_B10, sin comprobación al final
  - Orden. Va enseguida de 20270204000001 y siempre antes de subir el tope a 100. El archivo supabase/manual/creditos-hasta-el-total.sql no cambia nada si falta
  - 20270122000004 va antes de las dos. Si se aplica o se repite después, regresa los dos correos de devolución a su versión vieja, y entonces hay que volver a correr 20270204000001 y luego esta. Lo mismo si se repiten 20261224000001 o 20270115000001
  - No toca filas. credit_ledger sigue siendo solo de agregar
  - Esta consulta de solo lectura lo confirma. Las cinco columnas deben salir en verdadero. Hay que correrla otra vez si algún día se aplica 20270122000004

  ```sql
  select
    public.credit_opens_at(now(), now() - interval '7 days', public.course_refund_settings()) > now() as espera_el_plazo,
    public.credit_opens_at(now() - interval '1 day', now() - interval '8 days', public.course_refund_settings()) <= now()
      as abre_despues,
    not has_function_privilege('authenticated', 'public.credit_lots(uuid, uuid)', 'execute') as el_saldo_es_interno,
    exists (select 1 from pg_trigger where tgname = 'course_checkouts_free_complete') as compra_en_cero_completa,
    (select bool_and(prosrc like '%withCredits%') from pg_proc where pronamespace = 'public'::regnamespace
      and proname in ('course_refund_request_email', 'course_order_reversal_email')) as correos_al_dia;
  ```

- **20270205000001_student_dates.sql.** Aplicada a la base real, comprobado el 2026-12-31. Las fechas importantes del alumno. En a2 y en la lista a2 de FROM_B10, con la comprobación del final de su archivo
  - Qué redefine. admin_panel_flags de 20270121000005, que suma studentDates y queda en 26. Si esa se vuelve a correr, después va esta
  - Qué revisa la base. Con la bandera studentDates apagada no guarda ni muestra fechas, y el alumno solo puede retirar su aceptación, borrar una fecha y descargarlas en su archivo. Una fecha visible pide haber aceptado el aviso de privacidad vigente, y el instructor ve el alias de quien no lo ha aceptado
  - Al cambiar PRIVACY_NOTICE_VERSION en src/config/legal.ts hay que redefinir privacy_notice_current en una migración nueva. Una prueba de src/data/catalog/studentDates.test.ts falla si no coinciden
  - La bandera studentDates está encendida en producción desde el 31 de diciembre de 2026, por decisión de Ricardo. Su valor por omisión en el código sigue apagado
  - Cómo se deshace. Basta apagar la bandera. Si se quitan las tablas, antes hay que quitar de events el disparador events_erase_clears_student_dates, o Borrar mis datos falla

- **20270206000001_royalty_taxes.sql.** Aplicada a la base real, comprobado el 2026-12-31. La regalía se calcula sobre lo cobrado sin IVA y el panel gana el reporte del mes para el contador. Al final de migrations de a2 y de la lista a2 de FROM_B10, sin comprobación al final, y al final de la lista de las que se vuelven a correr en supabase/tests/lib/db.sh. Su prueba es supabase/tests/royalty_taxes_test.sql
  - Qué agrega. La tabla platform_tax_terms, que solo se agrega, con la tasa de IVA que ya viene adentro del precio, dos retenciones que solo informan, la fecha desde la que valen y quién las cambió. Nace con un renglón que vale desde siempre. admin_royalty_taxes, admin_set_royalty_taxes y admin_royalty_report para el panel, instr_royalty_by_month e instr_royalty_now para el instructor, con el porcentaje total de regalía de cada mes y el de hoy, y las ayudas internas royalty_tax_settings, royalty_tax_history, platform_tax_append_only, sales_tax_rows y royalty_report_rows
  - Qué redefine, con la misma firma. sales_royalty_rows y admin_sales_by_instructor de 20270111000001, e instr_earnings_by_month de 20270121000004. Si alguna de esas dos migraciones se vuelve a correr, después va esta
  - Efecto al aplicarla. La regalía y lo que le toca al instructor bajan, porque el IVA ya no entra en la cuenta. Cada venta usa la tasa vigente el día en que se cobró. Un cambio, que se hace en Ventas, en la tarjeta Regalías del mes, vale desde el día 1 del mes en curso o de uno que viene, y no mueve los meses pasados. Con la tasa en 0 la cuenta queda como antes desde ese mes, y los meses pasados no cambian
  - Cómo se deshace del todo. El encabezado del archivo dice qué funciones se vuelven a correr y cuáles se quitan
  - No pide volver a publicar ninguna Edge Function. Va antes que la página. Sin la migración, Mis ventas enseña lo cobrado y la tarjeta del reporte avisa que llega con la próxima actualización del servidor
  - Esta consulta de solo lectura confirma, después de aplicarla, que las funciones existen, que la tasa inicial se guardó y que las ayudas internas quedaron cerradas. Las tres columnas deben salir en verdadero

  ```sql
  select
    to_regprocedure('public.admin_royalty_report(date)') is not null
      and to_regprocedure('public.instr_royalty_by_month(integer)') is not null
      and to_regprocedure('public.instr_royalty_now()') is not null as funciones_listas,
    exists (select 1 from public.platform_tax_terms where effective_from = '-infinity') as tasa_guardada,
    has_function_privilege('authenticated', 'public.admin_royalty_report(date)', 'execute')
      and not has_function_privilege('anon', 'public.admin_royalty_report(date)', 'execute')
      and not has_function_privilege('authenticated', 'public.royalty_report_rows(timestamptz, timestamptz)', 'execute')
      and not has_table_privilege('authenticated', 'public.platform_tax_terms', 'select, insert, update, delete')
      as permisos_listos;
  ```

- **20270122000006_support_and_people_fixes.sql.** Aplicada a la base real el 2026-12-18. Seguimiento sin sesión en vivo, grupos de estudio que el equipo corrige y el saldo de comisiones como freno de eliminar una cuenta, de la auditoría del 18 de diciembre de 2026. Igual, al final de migrations de a2 y de la lista a2 de FROM_B10, sin comprobación al final, y al final de la lista de las que se vuelven a correr en supabase/tests/lib/db.sh. Su prueba es supabase/tests/support_and_people_fixes_test.sql. Escrita y sin aplicar. Pide el sí de Ricardo
  - Qué redefine. public_course_support (misma firma, has_live ya solo es verdadero si el curso tiene guardado el enlace de su sesión semanal), account_delete_blocker (el mismo cuerpo de 20270118000003 más el freno has_commission_balance al final) y admin_delete_user (solo suma el texto de ese freno). my_course_support gana una columna al final, has_live, así que se quita y se vuelve a crear con sus permisos
  - Qué agrega. staff_rename_study_group, staff_study_group_members, staff_remove_group_member y staff_dissolve_study_group, con la misma puerta de staff_set_group_live (el instructor del curso o un administrador), nota obligatoria y renglón en la bitácora. Tres tipos nuevos en el CHECK de la bitácora del panel, sumados sin reemplazar la lista
  - Efecto que hay que saber antes de aplicarla. Los cursos con seguimiento prendido y sin enlace de sesión guardado dejan de anunciar la sesión en vivo en su ficha, en el carrito y en Mis cursos, hasta que el instructor guarde el enlace. Y una cuenta con saldo de comisiones, a favor o en contra, ya no se puede eliminar desde Personas hasta que el saldo quede en cero, casi siempre al registrar su pago en Comisiones
  - Sacar a un integrante borra su renglón de study_group_members, igual que cuando el alumno sale por su cuenta, y le cambia el código al grupo para que no vuelva a entrar con el anterior. Los que se quedan ven el código nuevo. Deshacer un grupo saca a todos y lo archiva, nunca lo borra
  - Orden. Va después de 20270116000001 y de 20270118000003. Si 20270118000003 se vuelve a correr, después va esta. Ojo. 20270116000001 ya no se puede volver a correr sola después de esta, porque my_course_support cambió lo que devuelve. Si hiciera falta, primero `drop function public.my_course_support()` y al final esta otra vez
  - No pide volver a publicar ninguna Edge Function. La página se puede publicar antes. Sin la migración has_live sigue llegando verdadero y todo se ve como hoy, el freno nuevo no existe y las acciones de los grupos avisan que llegan con la próxima actualización del servidor
  - Esta consulta de solo lectura confirma, después de aplicarla, que las funciones nuevas quedaron cerradas a quien no tiene sesión y que la bitácora acepta los tipos nuevos
- **20270202000001_video_swap_when_ready.sql.** Aplicada a la base real, comprobado el 2026-12-31. El video nuevo de una clase entra solo cuando Bunny ya lo tiene listo. Se aplica con su propio plan, deploy/video.json, que trae esta migración, la función lesson-video-status y, justo después, 20270209000002_instructor_panel_closing, que redefine tres de sus funciones. Correr a2 completo no sirve para esto, porque también aplicaría stale_checkouts y student_emails y publicaría todas sus funciones. Está además al final de migrations de a2 solo porque redefine una función de lesson_video_progress y sin ella a2 se detendría, en la lista a2 de FROM_B10 y en la de las que se vuelven a correr en supabase/tests/lib/db.sh, sin comprobación al final. Su prueba es supabase/tests/video_swap_test.sql
- **20270202000002_refund_mixed_videos.sql.** Aplicada a la base real, comprobado el 2026-12-31. Una clase con unas partes en Bunny y otras en YouTube cuenta como desconocida en la regla de devoluciones, así que la revisa una persona. Se aplica con su propio plan, deploy/video-refunds.json, antes de pasar el primer video a Bunny. Está además al final de migrations de a2 porque redefine una función de course_approval, en la lista a2 de FROM_B10 y en la de las que se vuelven a correr en supabase/tests/lib/db.sh. No toca cobros, órdenes ni solicitudes. Su prueba está en supabase/tests/course_refunds_test.sql
  - Redefine register_lesson_video con la misma firma. Si 20261212000001 se vuelve a correr, después va esta
  - Orden. La página se puede publicar antes. Mientras el servidor no conteste que ya tiene esta parte, la página no deja subir ni cambiar video. Después la migración y luego la función lesson-video-status. Con la migración aplicada y la función sin publicar, una subida se queda esperando y la clase sigue con su video de siempre
  - Cómo se deshace. Está en docs/cierre/partes/video.md
- **20270207000001_video_sweep.sql.** Aplicada a la base real, comprobado el 2026-12-31. El video entra solo con la página cerrada, una subida cortada se puede seguir y el tope de tamaño vive en la base. Se aplica con su propio plan, deploy/video-sweep.json, después de deploy/video.json. Primero va la migración. La página y las funciones van después, en cualquier orden. Usa project_url de Vault, que ya está, y crea sola la ficha video_tick_secret. Mientras lesson-video-sweep no esté publicada, Cron recibe un 404 y no pasa nada. Está además al final de migrations de a2, en la lista a2 de FROM_B10 y en la de las que se vuelven a correr en supabase/tests/lib/db.sh. Su prueba es supabase/tests/video_sweep_test.sql
- **20270208000001_course_deletion.sql.** Aplicada a la base real, comprobado el 2026-12-31. El instructor pide eliminar un curso con un motivo, el administrador lo autoriza o lo elimina directo, y puede restaurarlo. Eliminar es un retiro que se deshace. El curso deja de venderse con sus unidades y clases, y quien ya tiene acceso lo conserva. No borra renglones ni toca órdenes, accesos ni libros
  - Redefine open_course_checkout, igual a la de 20270204000001 con una revisión más, y también admin_pending_counts. Si 20270201000001, 20270204000001 o 20270110000001 se vuelven a correr, después va esta
  - Lo primero que hace es revisar que la base tenga todo lo que usa. Si falta algo, falla diciendo qué y no instala nada. Si la tabla subjects está ocupada, falla a los 3 segundos y se vuelve a intentar
  - Orden. Va después de 20270204000002. No pide publicar ninguna Edge Function para funcionar. La página se puede publicar antes, porque con la bandera courseDeletion apagada no pide nada nuevo. La bandera ya está encendida en producción, comprobado el 2026-12-31. No sale en Configuración, para que nadie la prenda sin la migración. Después de aplicarla se prende con su valor de producción en src/config/featureFlags.ts y otra publicación
  - El correo course_deletion_notice al instructor nace en pausa. Antes de quitarle la pausa hay que publicar send-emails, que trae su plantilla
  - Lo que no hace. Una ficha o una página de pago abierta antes de eliminar el curso todavía se puede pagar, y el alumno recibe su acceso. El panel dice cuántas compras hay en espera antes de eliminar
- **20270209000002_instructor_panel_closing.sql.** Aplicada a la base real, comprobado el 2026-12-31. Cierre del panel del instructor. Borrar un cuestionario en borrador ya no cuenta los intentos ni los inicios del equipo. Cambiar o regresar el video de una parte deja su transcripción en borrador, sin corregir y con un aviso en el editor. La duración de una clase con varios videos es la suma de sus partes cuando todas tienen duración. Un cuestionario sin tiempo límite que se escondió mientras el alumno lo contestaba se puede enviar si lo abrió antes, hace menos de 24 horas
  - Agrega quizzes.hidden_at con el disparador quizzes_hidden_at, lesson_transcripts.video_changed, quiz_attempt_starts.staff (null en los inicios de antes) y la tabla quiz_openings, que solo se agrega y que la API no lee. Redefine con la misma firma y los mismos permisos instr_delete_quiz, instr_delete, quiz_for_attempt, quiz_user_can_take, sync_lesson_video_seconds, settle_lesson_video, restore_lesson_video y las tres de la transcripción del instructor. Si 20261217000001, 20261224000001, 20270106000001, 20270118000003, 20270122000001 o 20270202000001 se vuelven a correr, después va esta
  - Lo primero que hace es revisar que la base tenga todo lo que usa. Si falta algo, falla diciendo qué y no instala nada
  - Orden. Va después de 20270202000001 y antes que la página. Está en a2 y también en deploy/video.json, justo después de 20270202000001, porque redefine settle_lesson_video, restore_lesson_video y sync_lesson_video_seconds y sin ella ese plan se detendría. El plan que llegue segundo la salta. No pide publicar ninguna Edge Function. Sin la migración la página funciona como hoy, sin el aviso de que cambió el video en la transcripción
  - Lo que no hace. No edita ni borra intentos, inicios ni aperturas, y no cambia submit_quiz_attempt. Un cuestionario que ya estaba escondido antes de aplicarla no tiene hidden_at y sigue cerrado al alumno. Su archivo no lleva comprobación al final. Sus pruebas son supabase/tests/instructor_panel_closing_test.sql y video_swap_test.sql (W8 y W9)
- **20270209000003_admin_closing.sql.** Aplicada a la base real, comprobado el 2026-12-31. Cierre del panel de Administración (g5-admin). Sin tablas nuevas y sin tocar datos
  - admin_list_people suma el filtro suspended, las cuentas con una suspensión vigente. Misma firma y mismas columnas. Sin la migración, el filtro Suspendidas de Personas dice que llega con la próxima actualización del servidor
  - admin_money_attention dice el total de la compra en un cobro repetido (duplicate_payment) de un carrito, en vez del precio de su primera orden hija. Misma firma. settle_course_checkout no se toca, porque el cobro repetido ya pasó la revisión del monto y lo que entró es el total
  - admin_new_students, nueva, con sus permisos escritos. Los alumnos nuevos de Inicio sin las cuentas que se cargaron del sitio anterior, que se dicen aparte. Sin la migración, Inicio cuenta como antes con Personas y avisa que puede incluir esas cuentas
  - Programa en Cron el trabajo correos-vencimiento-cursos, el paso 2 del aviso de vencimiento de 20270121000008. Mismo nombre, hora y llamada que el SQL de ese paso, así que si ya se pegó solo se reemplaza. No encola nada mientras course_expiry_emails siga con enabled en false. Si al aplicarla ya está prendido (el admin lo puede prender en Funciones y reglas), no programa el trabajo y lo dice con un aviso, porque desde el día siguiente saldrían correos a alumnos. En ese caso se programa a mano con el SQL del paso 2, con el sí de Ricardo en ese momento. Su comprobación lo dice en la tercera columna, que sale false cuando no lo programó por eso
  - Orden. Va al final, después de 20270208000001. No pide publicar ninguna Edge Function. La página se puede publicar antes o después
- **20270209000004_video_youtube_fallback.sql.** Aplicada a la base real, comprobado el 2026-12-31. El respaldo con YouTube por si Bunny falla o se queda sin saldo. Agrega la regla video_force_youtube a Funciones y reglas. Prendida, cada parte que tenga youtube_id se entrega desde YouTube, sin el id de Bunny, con las mismas revisiones de sesión, dispositivo, suspensión y acceso. Apagada o sin guardar, todo sigue en Bunny. No toca lesson_assets, así que volver a Bunny es apagarla. Su prueba es supabase/tests/video_youtube_fallback_test.sql
  - Redefine admin_setting_rules, igual a la de 20270121000005 con una clave más, y lesson_playback_grant, igual a la de 20270121000001 con una decisión más al final. Si alguna de esas dos se vuelve a correr, después va esta
  - Lo primero que hace es revisar que la base tenga todo lo que usa. Si falta algo, falla diciendo qué y no instala nada. Trae sus permisos escritos
  - Orden. Va después de 20270208000001. No pide publicar ninguna Edge Function, porque lesson-playback ya atiende el modo youtube. La página se puede publicar antes. Sin la migración, guardar la regla desde el panel contesta que ese ajuste no se cambia desde el panel y nada cambia
  - Prenderla o apagarla deja un renglón setting_updated sobre video_force_youtube en la bitácora. El alumno que ya tenía la clase abierta ve el cambio al cambiar de clase o de parte, o al recargar
- **20270210000001_instructor_payouts.sql.** Aplicada a la base real, comprobado el 2026-12-31. El libro de pagos a instructores. Cada venta guarda el instructor que tenía el curso cuando se cobró, el admin cierra cada mes cuando termina, anota las transferencias que ya hizo y ve lo pendiente de cada instructor, y el instructor ve en Mis ventas lo que se le pagó y lo que falta. Está al final de migrations de a2, en la lista a2 de FROM_B10 y en la de las que se vuelven a correr en supabase/tests/lib/db.sh, sin comprobación al final. Su prueba es supabase/tests/instructor_payouts_test.sql
  - Qué agrega. La columna orders.instructor_id_at_sale, que llena el disparador orders_sale_instructor al pasar la orden de pendiente a pagada y que después no cambia, tampoco con una disputa ganada. Las órdenes cobradas de antes se llenan una sola vez, al agregar la columna, con el instructor que su curso tiene hoy y sin mover su updated_at. Cuatro tablas que solo se agregan, sin llave foránea a auth.users y cerradas a la API (instructor_month_closes, instructor_close_orders, instructor_close_lines e instructor_payouts). Las funciones admin_close_royalty_month, admin_record_instructor_payout, admin_void_instructor_payout, admin_instructor_balance e instr_my_payouts. Tres tipos nuevos en el CHECK de la bitácora, sumados sin reemplazar la lista
  - Qué redefine, con la misma firma. sales_course_rows y sales_tax_rows usan el instructor del momento de la venta. Si el curso no tenía, el primero con el que un cierre anotó esa venta y, si ningún cierre la ha anotado con instructor, el de hoy. admin_royalty_report agrupa los títulos igual que el dinero. admin_action_group manda todo lo que empieza con royalty_ al grupo Regalía. Si 20270111000001, 20270121000005 o 20270206000001 se vuelven a correr, después va esta
  - Efecto que hay que saber antes de aplicarla. Desde que se aplica, cambiar el instructor de un curso ya no mueve sus ventas cobradas en el reporte del mes, en la tabla del tablero ni en Mis ventas. La lista de ventas del instructor sigue al curso
  - Cómo se cierra. Un mes se cierra cuando ya terminó, en orden y sin saltar ninguno. El primero puede ser cualquier mes desde 2020 y lo vendido antes queda fuera del libro. Lo que cambia después de un cierre (una devolución, un contracargo, un pago con fecha de un mes cerrado o un curso sin instructor que recibe uno) entra como ajuste en el cierre siguiente. La venta de un curso sin instructor pasa al primero que lo recibe una sola vez, y si el curso cambia otra vez de instructor se queda con ese primero. Sin la tasa de IVA o sin la regalía de la plataforma guardadas no se cierra, porque la primera regalía vale desde siempre y guardarla después movería meses ya pagados
  - Lo que no hace. No sube comprobantes, solo guarda el texto de su ruta. No escribe commission_ledger ni credit_ledger y no cambia ningún monto de las órdenes. No pide publicar ninguna Edge Function. La página se puede publicar antes, y sin la migración la parte del libro dice que llega con la próxima actualización del servidor
  - Cómo se deshace. Volver a correr de 20270111000001 la función sales_course_rows, de 20270206000001 sales_tax_rows y admin_royalty_report y de 20270121000005 admin_action_group, y quitar las funciones nuevas y el disparador orders_sale_instructor. La columna y las tablas se conservan, porque son el rastro de lo que se pagó
  - Comprobación de solo lectura después de aplicarla, en el editor de SQL. Debe dar columna true, disparador true, 4 tablas con RLS y 5 funciones. ventas_sin_instructor cuenta las ventas de cursos que hoy no tienen instructor, que es lo esperado
    ```sql
    select
      exists (select 1 from information_schema.columns
              where table_schema = 'public' and table_name = 'orders' and column_name = 'instructor_id_at_sale') as columna,
      exists (select 1 from pg_trigger where tgrelid = 'public.orders'::regclass and tgname = 'orders_sale_instructor'
              and not tgisinternal) as disparador,
      (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public' and c.relrowsecurity
          and c.relname in ('instructor_month_closes', 'instructor_close_orders', 'instructor_close_lines',
                            'instructor_payouts')) as tablas_con_rls,
      (select count(distinct p.proname) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public'
          and p.proname in ('admin_close_royalty_month', 'admin_record_instructor_payout', 'admin_void_instructor_payout',
                            'admin_instructor_balance', 'instr_my_payouts')) as funciones,
      (select count(*) from public.orders
        where status in ('paid', 'disputed', 'refunded') and instructor_id_at_sale is null) as ventas_sin_instructor;
    ```
- **20270215000001_calendar_dates.sql.** Aplicada a la base real el 2026-12-31, con el sí de Ricardo. El Calendario con título, hora, color y pendientes, y la regla de que el instructor solo ve exámenes. En a2, con la comprobación del final de su archivo
  - Qué enciende. La hora, el título, el color, los pendientes con su marca de hecho y la casilla «Que mi instructor vea este examen». Todo sigue detrás de studentDates, que ya está encendida en producción
  - Qué agrega. Las columnas title, starts_at_time, ends_at_time, color y done_at y el tipo pending en student_dates, y my_calendar_dates, my_calendar_dates_export, save_calendar_date y set_calendar_date_done. La de export es la del archivo de Mis datos y contesta también con studentDates apagada
  - Qué redefine, con la misma firma. my_student_dates, que no devuelve pendientes, save_student_date, que no toca los campos nuevos, y student_dates_shown, que solo entrega exámenes. También cambia la política student_dates_select_own, con el mismo nombre y los mismos candados, para que la lectura directa de la tabla no dé pendientes. Si 20270205000001 se vuelve a correr, después va esta, porque regresa las funciones y la política
  - Efecto al aplicarla. Una fecha de «otro» que estaba visible deja de salirle al instructor en ese momento. No cambia ni borra ninguna fecha guardada. El encabezado trae la consulta de solo lectura que las cuenta
  - Orden. Va al final, después de 20270214000001. La página se puede publicar antes o después, pero conviene hacerlo junto. Con pendientes ya guardados, el archivo de Mis datos de la página anterior sale con sus fechas y sin los pendientes, también con studentDates apagada. La página nueva tiene que pedir my_calendar_dates_export para que el alumno los reciba
  - Su prueba es supabase/tests/calendar_dates_test.sql
- **20270215000002_instructor_activity.sql.** Aplicada a la base real el 2026-12-31, con el sí de Ricardo. La actividad por semana de los cursos del instructor. En a2, con la comprobación del final de su archivo
  - Qué enciende. La gráfica semanal del Resumen del instructor, con alumnos activos y órdenes pagadas
  - Qué agrega. instr_weekly_activity, que solo da conteos, y dos índices por clase y fecha en lesson_playback_log y lesson_file_log. No redefine nada y ninguna regla de dinero cambia
  - Qué cuenta. Quien tenía acceso al curso y abrió un video, bajó un archivo o envió un cuestionario cuenta una vez por semana, venga su acceso de una compra, de la migración o de un acceso a mano. Quien solo vio la clase de muestra no cuenta. En un carrito cada producto cuenta como una orden, y una devolución posterior la resta de la semana en que se pagó
  - Estado calibrando. Con menos de 5 alumnos activos en todo el periodo pedido no enseña alumnos. El umbral es del periodo completo, así que una semana con un solo alumno sí se puede ver
  - Orden. No depende de las otras 20270215. Se aplica con poco tráfico, porque crear los índices frena un momento abrir un video o bajar un archivo
  - Su prueba es supabase/tests/instructor_activity_test.sql
- **20270215000003_instructor_subject_video.sql.** Aplicada a la base real el 2026-12-31, con el sí de Ricardo. El editor de curso sabe qué clases no tienen video. En a2, con la comprobación del final de su archivo
  - Qué enciende. El aviso de Falta video en el editor de curso del instructor, el de video en proceso o por confirmar y el icono de archivo de cada clase
  - Qué redefine, con la misma firma y los mismos permisos. instr_get_subject, que suma tres campos en cada clase. has_video y video_pending, siempre verdadero o falso, y file_count, cuántos PDF e imágenes tiene. No sale ningún id de video ni ruta. Si 20261224000001 o 20270118000003 se vuelven a correr, después va esta
  - Lo que hay que saber. Falta video es has_video falso y video_pending falso. Una primera subida que se procesa o espera confirmación sale con video_pending verdadero. La que se procesa deja de contar a los 7 días y la que espera confirmación no caduca
  - Orden. Pide la tabla lesson_video_jobs de 20270202000001, y si falta se detiene sin cambiar nada. La página se puede publicar antes o después. La anterior ignora los campos
  - Su prueba es supabase/tests/instructor_subject_video_test.sql
- **20270215000004_sales_series_detail.sql.** Aplicada a la base real el 2026-12-31, con el sí de Ricardo. La gráfica de ventas del administrador con más puntos por rango y con el número de ventas. En a2, con la comprobación del final de su archivo
  - Qué enciende. Los puntos finos en 5D, 6M, YTD, 1A, 5A y MAX y la serie Número de ventas, con su comparación contra el periodo anterior
  - Qué agrega. admin_sales_series_detail, solo para el admin, y la ayuda interna sales_detail_starts. No redefine nada. admin_sales_series sigue igual para la página anterior
  - Reglas. El dinero sale de sales_rows sin cambios, así que coincide con la gráfica de hoy. Una venta devuelta sigue contando como venta, con ingreso cero
  - Orden. La página se puede publicar antes o después. Debe leer siempre bucket, que puede ser hora, día, semana o mes
  - Su prueba es supabase/tests/sales_series_detail_test.sql
- **20270215000005_people_directory_state.sql.** Aplicada a la base real el 2026-12-31, con el sí de Ricardo. Personas de Administración con el estado de cada cuenta. En a2, con la comprobación del final de su archivo
  - Qué enciende. La columna Estado (Activa, Sin contraseña o Suspendida), los cursos por su nombre y los filtros de rol, estado y materia combinados
  - Qué agrega. admin_list_people_state, de solo lectura y solo para el admin y el dueño, con hasta 12 cursos en course_list y en teaches y con teaches_total, que dice cuántos imparte en total. No redefine nada
  - Lo que hay que saber. Activa quiere decir que no está suspendida ni le falta la contraseña, no que tenga cursos. Por eso su total no es el de alumnos activos de admin_people_counts
  - Orden. Va después de 20270208000001. La página se puede publicar antes o después
  - Su prueba es supabase/tests/people_directory_state_test.sql
- **20270215000006_review_events_v2.sql.** Aplicada a la base real el 2026-12-31, con el sí de Ricardo. La calibración nocturna deja de contar los repasos que el alumno deshizo. En a2, con la comprobación del final de su archivo
  - Qué enciende. Nada visible por sí sola. Deja listo el servidor para deshacer la última calificación y para pausar o archivar mazos
  - Qué redefine, con la misma firma y los mismos permisos. calibration_activity de 20261028000002. Si esa se vuelve a correr, después va esta
  - Qué agrega. El índice parcial events_review_undone. Los eventos solo se agregan, no cambia ni borra ninguno
  - Lo que tiene que mandar la página. Un evento card_review_undone con schemaVersion 2 y cardId y undoes en el payload, donde undoes es el id del card_reviewed tal como se guardó. Con otro nombre, el repaso se sigue contando sin ningún error visible
  - Orden. Se aplica a una hora de poco uso, porque crear el índice frena un momento las subidas de repasos
  - Su prueba es supabase/tests/review_events_v2_test.sql
- **20270215000007_support_reply_default.sql.** Aplicada a la base real el 2026-12-31, con el sí de Ricardo. El plazo de respuesta de 6 horas por omisión en el seguimiento de cada curso. En a2, sin exigir su comprobación, porque una de sus columnas cambia con el tiempo
  - Qué enciende. Un curso sin plazo guardado dice 6 horas en lugar de 4 a 6
  - Qué redefine, con la misma firma. staff_subject_support y staff_set_subject_support de 20270116000001, que conservan el plazo guardado si no llega otro. Si llega uno solo y no cabe con el guardado, falla con 23514 y el hint invalid_reply_hours y no guarda nada. Si esas dos definiciones se vuelven a correr, después va esta
  - Paso posterior. No toca los cursos ya guardados. Hay que leer cursos_con_otro_plazo en su comprobación y escribir 6 y 6 en el seguimiento de cada curso que deba decir 6 horas
  - Orden. Va después de 20270122000006. La página se puede publicar antes o después
  - Su prueba es supabase/tests/support_reply_default_test.sql
- **20270216000001_reminder_time_zones.sql.** Aplicada a la base real el 2027-01-01, con el sí que dio Ricardo para las migraciones de esta entrega. Los recordatorios ya no leen del disco todas las zonas horarias al abrir la app. En a2 y en b15
  - Qué cambia. known_time_zone reconoce las zonas de México sin leer el disco, y la usan reminder_prefs_json, set_reminder_prefs y put_due_snapshot con la misma firma y las mismas respuestas
  - Orden. Si se vuelve a correr 20261029000001, después va esta. La página se puede publicar antes o después
  - Su prueba es supabase/tests/student_open_speed_test.sql
- **20270216000002_student_read_speed.sql.** Aplicada a la base real el 2027-01-01, igual que la anterior. La tienda y los cursos cargan mucho menos la base. En a2
  - Lo medido en la base real con una cuenta de alumno. La tienda completa pasó de unos 710 ms a 72 ms, y my_reminder_prefs de 508 ms a 7 ms. Las cantidades que ven el alumno y el visitante no cambiaron
  - Qué cambia. Las reglas de escritura de blocks, lessons y quizzes ya no corren al leer, y is_admin() se calcula una vez por consulta. Nadie gana ni pierde lectura ni escritura, y no toca datos
  - Orden. Va al final, con poco tráfico, porque bloquea un momento las tablas con políticas. Si se vuelven a correr 20261210000001, 20261217000001 o 20270118000003, después va esta. La página se puede publicar antes o después
  - Su prueba es supabase/tests/student_open_speed_test.sql, que compara a cada persona con las reglas de antes y con las nuevas
- **20270214000001_audit_fixes.sql.** Aplicada a la base real, comprobado el 2026-12-31. La aprobó Ricardo el 2026-12-28, junto con los arreglos de la auditoría. No borra ni reescribe datos
  - Qué cambia. quote_course_cart cuenta como disponibles los créditos apartados por una compra pendiente que se va a reemplazar, dos topes de tamaño en profiles, el disparador profile_alias_guard con los alias reservados del equipo y courseDeletion en admin_panel_flags
  - Orden. Va al final, después de 20270213000001. Si se vuelve a correr 20270204000001, después va esta. La página se puede publicar antes o después
  - Sus pruebas son supabase/tests/audit_fixes_test.sql y el caso T11 de coupon_with_credits_test.sql
- **20270213000001_payment_wallet.sql.** Escrita y sin aplicar. Pide el sí de Ricardo. Lo pagado con Apple Pay o Google Pay salía como Tarjeta en Mis compras, porque Stripe lo cobra como tarjeta y nada guardaba la billetera
  - Qué agrega. orders.wallet y course_checkouts.wallet (apple_pay o google_pay), record_payment_wallet, que solo ejecuta service_role y solo llena lo vacío, y my_purchase_wallets, que lee el alumno con sesión y dispositivo activo. method no cambia y no redefine ninguna función
  - Quién la escribe. payment-webhook-stripe, después de liquidar una compra con tarjeta, lee el cargo del cobro (GET /v1/payment_intents con expand latest_charge, payment_method_details.card.wallet.type) y la anota (supabase/functions/_shared/paymentWallet.ts). Es un extra que nunca lanza ni cambia la respuesta a Stripe
  - Orden. Va al final, después de 20270212000001. Pide publicar payment-webhook-stripe desde la rama unida, antes o después, da igual. El webhook sin la migración solo deja una línea en el registro y la página sin ella dice Tarjeta como antes. Las compras de antes siguen diciendo Tarjeta
  - Su prueba es supabase/tests/payment_wallet_test.sql
- **20270212000001_alumni_research_form.sql.** Aplicada a la base real, comprobado el 2026-12-31. Las preguntas del registro de Investigación (para qué le interesa, con Otro y su texto, y en qué etapa está) dentro de las encuestas de exalumnos, para que sus respuestas entren a las cuentas de Encuestas en Administración. Detalle en docs/RESENAS_EXALUMNOS.md
  - Qué agrega. course_waitlist.source, de qué encuesta viene un registro (survey_paco o survey_noe), que solo escribe submit_alumni_review, y admin_waitlist_origins, que la lee para Administración y pasa por course_admin_gate
  - Qué redefine. alumni_survey_options con la misma firma, que dice researchQuestions true. submit_alumni_review pasa de nueve a doce parámetros, los tres nuevos al final con valor por omisión. Se borra la de nueve, así la página anterior la sigue llamando igual. Si 20270113000001 o 20270211000001 se vuelven a correr, después va esta
  - Qué cambia en datos. Los registros con la nota «Encuesta de Paco» o «Encuesta de Noé» y con su reseña de exalumno pasan la marca a source y se les quita la nota. Siguen en Otro
  - Orden. Va al final, después de 20270211000001. No pide publicar ninguna Edge Function. Va después de publicar la página. La página publicada antes de este cambio lee de qué encuesta viene cada registro solo en la nota, que esta migración quita, así que con la migración primero Encuestas deja de enseñar «Viene de» y el CSV sale con esa columna vacía hasta publicar la página nueva. La página nueva funciona sin la migración y entonces no despliega las preguntas
  - Su prueba es supabase/tests/alumni_research_form_test.sql
- **20270211000001_alumni_reviews_noe.sql.** Aplicada a la base real el 2026-12-27 con el sí de Ricardo. La encuesta de los alumnos de Noé (/resena/noe) y la marca «Encuesta de Paco» o «Encuesta de Noé» en cada interesado en Investigación que llega de una encuesta. Detalle en docs/RESENAS_EXALUMNOS.md
  - Qué agrega. alumni_review_teachers, que liga la clave noe_ceballos con la cuenta de instructor de Noé, tomada de su perfil público noeceballos, y alumni_subject_teacher, interna. Amplía alumni_reviews_teachers_check a noe_ceballos
  - Qué redefine, con la misma firma y los mismos permisos. alumni_survey_options y submit_alumni_review, las de 20270113000001. Si esa se vuelve a correr, después va esta
  - Qué cambia en datos. La nota «Encuesta de exalumnos» de los registros anticipados que ya estaban pasa a «Encuesta de Paco». Nada más
  - Orden. Va al final, después de 20270210000001. No pide publicar ninguna Edge Function. La página se puede publicar antes, y sin la migración la encuesta de Noé dice que está cerrada
  - Su prueba es supabase/tests/alumni_reviews_noe_test.sql
- **20270122000005_opening_tools.sql.** Aplicada a la base real el 2026-12-18. Tres herramientas del panel del administrador para el día de la apertura. La lista de cuentas migradas que no han creado su contraseña (admin_accounts_without_password) y, en la ficha de una persona, si ya la creó y cuándo entró por última vez (admin_person_sign_in). Dar acceso a varios alumnos a la vez (admin_give_course_access_batch). Y el aviso general que se ve arriba de toda la app (la clave site_notice de platform_settings, con site_notice, admin_site_notice y admin_set_site_notice). Igual, al final de migrations de a2 y de la lista a2 de FROM_B10, sin comprobación al final, y al final de la lista de las que se vuelven a correr en supabase/tests/lib/db.sh. Su prueba es supabase/tests/opening_tools_test.sql. Solo agrega, no redefine ninguna función anterior y es idempotente. Escrita y sin aplicar. Pide el sí de Ricardo
  - Aplicarla no manda correos, no da accesos y no prende ningún aviso. No pide volver a publicar ninguna Edge Function. La página se puede publicar antes o después. Sin la migración, la lista de Personas, Dar acceso a varios y la tarjeta Aviso para todos dicen que la herramienta llega con la próxima actualización del servidor, y la franja del aviso no pinta nada
  - La lista de cuentas sin contraseña usa la misma regla que migration_accounts_without_password, que sigue siendo solo del servidor. Que el correo de bienvenida ya se mandó no se guarda en la base, porque ese correo sale del script scripts/migration/send-migration-email.ts y no pasa por email_outbox. Lo que la lista enseña es cuándo se generó el último enlace para crear contraseña (recovery_sent_at de auth.users), que el script genera justo antes de mandar. Esa fecha también se mueve si el alumno pide recuperar su contraseña por su cuenta. La lista no manda correos. El único botón que manda uno está en la ficha de cada persona, Reenviar enlace para crear contraseña, que pide confirmar y manda el mismo correo de recuperar contraseña que el alumno puede pedir solo, a una cuenta a la vez y con un minuto de espera entre envíos
  - El lote da cada acceso con admin_give_course_access, la función del acceso manual de uno. Quedan las mismas reglas y los mismos renglones, y un renglón de resumen access_batch_given por lote. No crea cuentas, no cobra, no escribe commission_ledger ni credit_ledger y no encola correos. Hoy un acceso dado a mano no encola ningún correo. Si otra migración llega a sumar un correo al dar un acceso a mano, su disparador debe saltarse cuando current_setting('studiare.skip_access_email', true) sea on, que es la marca que el lote deja puesta mientras da los accesos
  - El lote es todo o nada, de a lo más 200 correos, y solo da un curso, una unidad o una clase. Ya lo tenía quiere decir un acceso vigente al mismo producto que termina el mismo día o después de la fecha pedida
  - El aviso general lo lee cualquiera, con sesión o sin ella, así que no debe llevar datos de nadie. Prenderlo o cambiarlo deja un renglón setting_updated sobre site_notice en la bitácora, sin el texto
  - Esta consulta de solo lectura confirma, después de aplicarla, que las funciones quedaron cerradas a quien no debe, que solo la lectura del aviso es pública y que la bitácora acepta el tipo nuevo

  ```sql
  select p.proname, p.prosecdef as security_definer,
    has_function_privilege('anon', p.oid, 'execute') as anon_ejecuta,
    has_function_privilege('authenticated', p.oid, 'execute') as sesion_ejecuta,
    (select pg_get_constraintdef(c.oid) like '%study_group_dissolved%' from pg_constraint c
      where c.conrelid = 'public.admin_course_actions'::regclass
        and c.conname = 'admin_course_actions_action_check') as bitacora_lista
  from pg_proc p
  where p.pronamespace = 'public'::regnamespace
    and p.proname in ('staff_rename_study_group', 'staff_study_group_members', 'staff_remove_group_member',
      'staff_dissolve_study_group', 'my_course_support', 'account_delete_blocker')
    has_function_privilege('service_role', p.oid, 'execute') as servicio_ejecuta,
    (select pg_get_constraintdef(c.oid) like '%access_batch_given%' from pg_constraint c
      where c.conname = 'admin_course_actions_action_check') as bitacora_lista
  from pg_proc p
  where p.pronamespace = 'public'::regnamespace
    and p.proname in ('admin_accounts_without_password', 'admin_person_sign_in', 'admin_give_course_access_batch',
      'site_notice', 'site_notice_value', 'admin_site_notice', 'admin_set_site_notice')
  order by p.proname;
  ```

- Si el bloque nuevo trae una comprobación al final de su archivo, ponla en el plan con sus columnas y súmala a PREGRADO_CHECKS en plans.test.ts
- Mientras no se agreguen, esas dos migraciones no están en ningún plan y la prueba de cobertura las delatará en cuanto existan en el repo

### El orden de las migraciones del cierre

**Estado en la base real, leído el 31 de diciembre de 2026.** Las siete 20270215 (pasos 26 a 32) se aplicaron ese día por la noche, una por una, y las siete comprobaciones dieron lo esperado. Todas las migraciones del repo hasta 20270214000001 están aplicadas, con student_dates, royalty_taxes, course_deletion e instructor_payouts, menos 20270213000001_payment_wallet (paso 24). Los pasos 26 a 32 (20270215000001 a 20270215000007) están escritos y sin aplicar. El paso 24 y cada uno de esos siete piden el sí de Ricardo. Las notas de deploy/a2.json de los pasos ya aplicados que todavía dicen «Escrita y sin aplicar» se escribieron antes de aplicarlos.

Escrito el 21 de diciembre de 2026. Las catorce primeras se escribieron para aplicarse juntas, los pasos 15 y 16 se sumaron el 22 de diciembre y el 17 el 25 de diciembre. Cada una pide el sí de Ricardo. 20270118000001_stale_checkouts va antes de la primera. 20270122000004_student_emails sería una más, solo si Ricardo la aprueba. Antes de empezar va un respaldo de la base y el trabajo sql del CI en verde. Se aplica una, se comprueba y solo entonces sigue la otra.

| Paso | Migración | Qué pide antes |
|---|---|---|
| 1 | 20270201000001_replace_pending_checkout | 20270118000001_stale_checkouts justo antes, sin nada en medio, y las funciones de cobro ya publicadas |
| 2 | 20270202000001_video_swap_when_ready | Va con su plan, deploy/video.json |
| 3 | 20270202000002_refund_mixed_videos | Va con su plan, deploy/video-refunds.json |
| 4 | 20270203000001_rate_limits | Nada. Las funciones con tope funcionan igual antes de aplicarla |
| 5 | 20270203000002_security_alerts | send-emails ya publicada desde la rama unida |
| 6 | 20270203000003_public_surface | Nada. Si ejecutar-en-sql-editor.sql se vuelve a correr, después va esta |
| 7 | 20270203000004_direct_writes_closed | Nada |
| 8 | 20270203000006_active_device_never_null | Nada. No depende de las otras de seguridad |
| 9 | 20270203000007_rate_limit_actions | El paso 4. Si 20270203000001 se vuelve a correr, después va esta |
| 10 | 20270204000001_coupon_with_credits | El paso 1. Si se aprueba 20270122000004_student_emails, va antes de este paso |
| 11 | 20270204000002_credits_wait_for_refunds | El paso 10, justo antes |
| 12 | 20270205000001_student_dates | Nada |
| 13 | 20270206000001_royalty_taxes | Nada. Va antes que la página |
| 14 | 20270203000005_default_privileges | Todas las de arriba |
| 15 | 20270207000001_video_sweep | El paso 2. Va con su plan, deploy/video-sweep.json. Trae todos sus permisos escritos, así que va bien antes o después del paso 14 |
| 16 | 20270208000001_course_deletion | Los pasos 10 y 12. Trae todos sus permisos escritos |
| 17 | 20270209000001_account_erase_guards | Nada. Trae todos sus permisos escritos. Si 20261022000002 o ejecutar-en-sql-editor.sql se vuelven a correr, después va esta. Con la página de pregrado publicada antes, eliminar la cuenta propia se frena con el aviso server_update (no está disponible mientras se actualiza el servidor) hasta aplicarla, porque el delete_my_account de antes se lleva las compras en cascada. Desde que se aplica, el correo de un alumno se corrige con la receta de abajo (o con la salida de la bandera) |
| 18 | 20270209000002_instructor_panel_closing | El paso 2. Trae todos sus permisos escritos. Va antes que la página |
| 19 | 20270209000003_admin_closing | Nada. Trae sus permisos escritos. Programa el trabajo del aviso de vencimiento solo si course_expiry_emails sigue apagado, y apagado no encola nada |
| 20 | 20270209000004_video_youtube_fallback | Nada. Trae todos sus permisos escritos |
| 21 | 20270210000001_instructor_payouts | El paso 13. Trae todos sus permisos escritos |
| 22 | 20270211000001_alumni_reviews_noe | Nada. Trae todos sus permisos escritos |
| 23 | 20270212000001_alumni_research_form | El paso 22. Trae todos sus permisos escritos |
| 24 | 20270213000001_payment_wallet | Nada. Trae todos sus permisos escritos. Va con payment-webhook-stripe publicada, en cualquier orden |
| 25 | 20270214000001_audit_fixes | El paso 10. Trae todos sus permisos escritos |
| 26 | 20270215000001_calendar_dates | El paso 12. Trae todos sus permisos escritos. Conviene aplicarla junto con la página nueva |
| 27 | 20270215000002_instructor_activity | Nada. Trae todos sus permisos escritos. Con poco tráfico, porque crea dos índices |
| 28 | 20270215000003_instructor_subject_video | Los pasos 2 y 25. Trae todos sus permisos escritos |
| 29 | 20270215000004_sales_series_detail | El paso 10. Trae todos sus permisos escritos |
| 30 | 20270215000005_people_directory_state | El paso 16. Trae todos sus permisos escritos |
| 31 | 20270215000006_review_events_v2 | Nada. Trae todos sus permisos escritos. A una hora de poco uso, porque crea un índice en la bitácora |
| 32 | 20270215000007_support_reply_default | Nada. Trae todos sus permisos escritos |
| 33 | 20270216000001_reminder_time_zones | Nada. Trae todos sus permisos escritos |
| 34 | 20270216000002_student_read_speed | Nada. Con poco tráfico, porque cambia las políticas de muchas tablas |

**Regla.** Todas van por su número. La única excepción es 20270203000005_default_privileges, que se aplica después de 20270206000001. Desde que esa se aplica, cada tabla, vista o función nueva tiene que traer sus permisos escritos.

deploy/a2.json lleva este mismo orden y supabase/tests/lib/db.sh lo repite, así el CI prueba lo mismo que se va a aplicar. scripts/deploy/coverage.test.ts falla si uno de los dos cambia.

### Corregir el correo de un alumno con accountEmailChange apagada

Desde el paso 17, el disparador auth_users_email_change_guard frena todo cambio de correo en auth.users mientras la bandera accountEmailChange no esté prendida, también desde el panel de Supabase o con la llave de servicio. Cuando un alumno escribió mal su correo, el equipo lo corrige con esta receta en el SQL Editor, toda en una sola transacción y con el correo nuevo en minúsculas y sin espacios.

```sql
begin;
select set_config('app.allow_email_change', 'on', true);
update auth.users set email = '<correo nuevo>', updated_at = now() where id = '<id de la cuenta>';
update auth.identities
   set identity_data = identity_data || jsonb_build_object('email', '<correo nuevo>'), updated_at = now()
 where user_id = '<id de la cuenta>' and provider = 'email';
do $$ begin
  if (select count(*) from auth.users u
        join auth.identities i on i.user_id = u.id and i.provider = 'email'
       where u.id = '<id de la cuenta>' and u.email = '<correo nuevo>' and i.email = '<correo nuevo>') <> 1 then
    raise exception 'La receta no cambió el correo en la cuenta y en su identidad';
  end if;
end $$;
commit;
```

- El SQL Editor corre todo el texto en una sola petición, commit incluido, y cada Run es otra petición. No se puede dejar la transacción abierta para revisarla a mano y luego decidir entre commit y rollback. Por eso la revisión es el bloque do, antes del commit. Si la cuenta y su identidad de email no quedaron con el correo nuevo, frena la transacción, el commit no la guarda y no cambia nada
- Para ver el resultado, después y en otro Run

```sql
select u.email, i.email as identidad from auth.users u
  left join auth.identities i on i.user_id = u.id and i.provider = 'email'
 where u.id = '<id de la cuenta>';
```

- El segundo update es el que importa. La identidad de email guarda su propia copia del correo en identity_data, y su columna email sale de ahí. Un update solo de auth.users la deja con el correo viejo, cosa que un cambio de correo de verdad de Supabase Auth sí corrige
- No manda ningún correo, ni al viejo ni al nuevo, y no pide confirmar. email_confirmed_at se queda como está. Antes de correrla, el equipo confirma que el correo nuevo es del alumno, por ejemplo con un mensaje que llegue desde esa dirección
- Si otra cuenta ya usa el correo nuevo, el primer update falla y no cambia nada
- La marca app.allow_email_change vale solo para esa transacción y nadie la pone desde la API
- Es para cuentas que entran con correo. Una cuenta que entra con Google no tiene identidad de email y su correo lo da Google, así que no se corrige así
- El cliente de Stripe, las invitaciones y la atribución se quedan con el correo viejo, igual que con la bandera prendida (src/features/admin/settings/flagCatalog.ts)
- La otra salida es prender accountEmailChange un momento, cambiar el correo con la Admin API de Supabase Auth y apagarla otra vez. Mientras está prendida cualquier alumno puede cambiar su correo desde la app, así que se recomienda la receta. Después de cualquiera de las dos se corre el select de arriba para ver el resultado
- La receta vive también en la cabecera de la migración y la prueba E6 de supabase/tests/account_erase_guards_test.sql la corre tal cual, con el bloque do que frena si falta el segundo update

### El camino en dos pasadas

**Pasada 1, ensayo en un proyecto de prueba.** Un proyecto de Supabase nuevo, distinto del real, con otro project ref. Se usa --project-ref en cada comando.

1. **[ENSAYO]** Crear el proyecto de prueba y su token. Con el token del proyecto de prueba en SUPABASE_ACCESS_TOKEN, nunca el del real
2. **[ENSAYO]** Preparar la base. Un proyecto vacío no trae las diecisiete migraciones de 20261002000001 a 20261021000002, que ningún plan lleva porque el real ya las tenía (ver Hallazgos). Se aplican primero, en orden de fecha, y la de 20261020000001 la lleva b9
3. **[ENSAYO]** Correr la cadena en este orden, cada una primero con --dry-run
4. **[ENSAYO]** Poner los secretos y los ajustes de la lista de comprobación de abajo, con llaves de prueba
5. **[ENSAYO]** Correr las comprobaciones de humo
6. Anotar lo que falló y lo que no se pudo probar en PROGRESS.md. Criterio de salida, la cadena completa y todas las comprobaciones de humo en verde

```bash
npm run deploy:supabase -- --project-ref <ref-de-prueba> --plan b9 --dry-run
npm run deploy:supabase -- --project-ref <ref-de-prueba> --plan b9 --yes
# lo mismo con b10, b11, b12, b13, b14, b15, b17, b18, f2 y a2, en ese orden
npm run deploy:supabase -- --project-ref <ref-de-prueba> --plan a2 --dry-run
npm run deploy:supabase -- --project-ref <ref-de-prueba> --plan a2 --yes
```

**Pasada 2, el servidor real.** Solo después de que la pasada 1 cierre en verde.

1. Primero leer. El dry-run solo lee y se puede correr contra el real. Pero conectarse al real también es una decisión de Ricardo, así que la sesión lo hace solo si él lo pide en el chat
2. **[COMPUERTA DE RICARDO]** El sí expreso de Ricardo, en ese momento y por escrito en el chat, para escribir en el proyecto real. El plan trae la cadena de b11 a f2 que nunca se aplicó en el real y encima las tablas de pregrado. Fecha prevista, 27 de diciembre (compuerta 1)
3. Dry-run de cada plan en orden. Se revisa que diga solo lo esperado y que ninguna comprobación salga en rojo
4. **[COMPUERTA DE RICARDO]** En firme, un plan a la vez, con --yes, en el mismo orden. Después de cada uno se corre su comprobación de humo. Si algo sale en rojo se detiene y no se sigue
5. **[COMPUERTA DE RICARDO]** La importación de alumnos (M2) y el correo de migración (compuerta 4) son otras compuertas y no van en este plan

```bash
npm run deploy:supabase -- --plan b11 --dry-run
npm run deploy:supabase -- --plan b11 --yes
# b12, b13, b14, b15, b17, b18 y f2 igual, y al final
npm run deploy:supabase -- --plan a2 --dry-run
npm run deploy:supabase -- --plan a2 --yes
```

### Lista de comprobación, en este orden

Marca cada renglón a mano. Los renglones de la columna de compuerta solo los hace Ricardo.

**1. Secretos de las Edge Functions.** Supabase, Edge Functions, Secrets. Solo nombres, nunca valores en el repo ni en el chat.

- [ ] **[COMPUERTA DE RICARDO]** STRIPE_SECRET_KEY, la llave restringida. Primero la de prueba, la real hasta la compuerta 2
- [ ] **[COMPUERTA DE RICARDO]** STRIPE_WEBHOOK_SECRET, la del endpoint que se crea en el paso 3 de abajo
- [ ] APP_URL, la dirección pública del sitio con la barra final
- [ ] APP_ORIGINS, los orígenes que pueden llamar a las funciones, sin comodines ni pages.dev
- [ ] STUDIARE_BUNNY_LIBRARY_ID, con el plan (--secrets-from private/a2-secrets.json, archivo local fuera del repo)
- [ ] **[COMPUERTA DE RICARDO]** STUDIARE_BUNNY_API_KEY y STUDIARE_BUNNY_TOKEN_KEY, directo en el panel. La segunda es la llave de Token authentication de Security, no la de la API
- [ ] **[COMPUERTA DE RICARDO]** RESEND_API_KEY y EMAIL_FROM. SUPPORT_EMAIL si hay buzón de ayuda
- [ ] Si se usan, los de antes de pregrado. STRIPE_PRICE_* y STRIPE_PORTAL_CONFIG_* (b10), STRIPE_AUTOMATIC_TAX, MERCADOPAGO_ACCESS_TOKEN y MERCADOPAGO_WEBHOOK_SECRET, GOOGLE_SA_KEY y GOOGLE_BANK_SHEET_ID (banco), ENARM_ANTHROPIC_KEY y AI_ALLOW_MOCK (IA), POSTHOG_PROJECT_KEY, POSTHOG_HOST y SENTRY_DSN. Con el ENARM apagado, las funciones de esos bloques no hacen falta para vender cursos
- [ ] Las fichas de Vault de Cron que crean las migraciones, y project_url guardada una vez (docs/SUPABASE.md, B11 y B15)

**2. Ajustes de Supabase que no viajan en migraciones.**

- [ ] **[COMPUERTA DE RICARDO]** Authentication, Emails, vigencia del código de correo (OTP expiry) en 24 horas, antes del correo de migración. El enlace para crear contraseña dura lo que dure ese código. Por omisión es una hora
- [ ] Authentication, Emails, las tres plantillas de supabase/templates. confirmation.html en Confirm signup, magic_link.html en Magic Link y recovery.html en Reset Password. Cada una conserva el código con {{ .Token }}. Asuntos sugeridos en docs/CORREO.md
- [ ] Authentication, Email OTP Length entre 6 y 10 dígitos
- [ ] Confirmación de correo prendida, cambio de correo seguro prendido y enlace manual de identidades apagado (docs/SUPABASE.md, A1)
- [ ] Authentication, URL Configuration. Site URL con la dirección del sitio y Redirect URLs con esa misma dirección, http://localhost:5173/** y /bienvenida/crear-contrasena. Nunca un comodín sobre pages.dev
- [ ] **[COMPUERTA DE RICARDO]** Authentication, SMTP Settings con Resend. Al guardar baja el tope a 30 correos por hora, así que se sube en Rate Limits antes de la apertura
- [ ] Storage. El bucket lesson-files lo crea la migración 20261216000001 (privado, sin políticas en storage.objects). Se confirma que existe, que no es público y que no tiene políticas. No se crea a mano
- [ ] Storage. Los cubos de antes (avatars, deck-catalog) los crearon sus migraciones. Se confirman igual
- [ ] Extensiones. pg_cron, pg_net y Vault prendidas, como piden b11 y b15. La migración de atribución usa pgcrypto si existe y si no, un respaldo, así que no la exige
- [ ] Plan de pago de Supabase, porque la compuerta 1 y la apertura lo piden (D-152, fila 16 de los pendientes)

**3. Avisos del webhook de Stripe.** Dashboard de Stripe, Developers, Webhooks. Un endpoint a `https://<ref>.supabase.co/functions/v1/payment-webhook-stripe`, con la versión de API 2026-09-30.endive. Los nombres salen del código (supabase/functions/_shared/payments.ts y courseCheckout.ts).

- [ ] **[COMPUERTA DE RICARDO]** Crear el endpoint. En modo prueba primero. En modo real es la compuerta 2
- [ ] checkout.session.completed, checkout.session.async_payment_succeeded, checkout.session.async_payment_failed y checkout.session.expired
- [ ] charge.refunded, charge.dispute.created y charge.dispute.closed
- [ ] payment_intent.requires_action (guarda el enlace de la ficha de OXXO y de las instrucciones de SPEI para que el alumno los vuelva a ver)
- [ ] refund.updated, refund.failed y charge.refund.updated
- [ ] Los de suscripciones, que el webhook también lee. invoice.paid, invoice.payment_failed, customer.subscription.created, customer.subscription.updated, customer.subscription.deleted y customer.subscription.trial_will_end
- [ ] Métodos de pago prendidos. Tarjeta, OXXO y transferencia SPEI con el cliente en pesos
- [ ] Guardar el secreto de firma del endpoint en STRIPE_WEBHOOK_SECRET

**4. Bunny Stream.** Checklist completa en docs/VIDEO.md, sección 7. Lo obligatorio antes de abrir a alumnos.

- [ ] **[COMPUERTA DE RICARDO]** Crear la biblioteca y copiar sus tres valores a los secretos
- [ ] Apagar Direct Play
- [ ] Activar CDN token authentication de tipo path
- [ ] Activar Block Direct URL File Access con Allowed domains, solo el dominio de la app
- [ ] Activar Embed view token authentication en Security
- [ ] Prueba real. playlist.m3u8 sin token contesta 403, y la dirección del reproductor abierta fuera de la app también
- [ ] Anotar el nombre de CDN de la biblioteca. Va en VITE_BUNNY_CDN_HOST del build, no en Supabase, y solo si se van a usar miniaturas

**5. Resend, dominio de envío.**

- [ ] **[COMPUERTA DE RICARDO]** Dominio comprado y verificado en Resend, con SPF, DKIM y DMARC (docs/DOMINIO_Y_CORREO.md)
- [ ] EMAIL_FROM con una dirección de ese dominio
- [ ] Un correo de prueba a la bandeja de Ricardo, nunca a alumnos. Enviar correos a alumnos es la compuerta 4
- [ ] En el ensayo, el dominio de pruebas de Resend solo manda al correo de la cuenta

**6. Comprobaciones de humo después de aplicar.** Se corren en el SQL Editor del proyecto, solo lectura. Cada una dice qué bloque confirma.

| Bloque | Qué se corre | Qué debe salir |
|---|---|---|
| A1 acceso | `select count(*) from pg_proc where proname in ('claim_device','device_status','my_devices','release_my_device')` | 4 |
| A1 acceso | `select to_regclass('public.user_devices') is not null, to_regclass('public.admin_alerts') is not null` | true, true |
| F1 catálogo | La comprobación del plan, que corre sola al final del paso (mensaje comprobación en verde) | verde |
| C1 video | `select to_regclass('public.lesson_progress') is not null, to_regclass('public.lesson_playback_log') is not null` | true, true |
| C1 video | Pantalla de una clase de prueba con la sesión de un alumno con acceso, y otra sin acceso | Con acceso da la dirección. Sin acceso solo la razón |
| B1 compra | Comprobación del plan. Después una compra de prueba con tarjeta de prueba | verde, y el acceso aparece en Mis cursos |
| C2 tienda | `select public from storage.buckets where id = 'lesson-files'` | false |
| C2 tienda | `select count(*) from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname like 'lesson_files%'` | 0 |
| C3 cuestionarios | `select to_regclass('public.quizzes') is not null, to_regclass('public.quiz_attempts') is not null` | true, true |
| E1 atribución | Comprobación del plan. Abrir un enlace de invitación y crear una cuenta de prueba | verde, y una fila en user_attribution |
| D2 panel | `select to_regclass('public.admin_course_actions') is not null` y entrar a /admin/cursos con una cuenta admin | true, y el panel carga |
| M2 importación | `select count(*) from pg_proc where proname in ('import_student_access','migration_accounts_without_password')` | 2 |
| B2 devoluciones | Comprobación del plan. Una solicitud de devolución de prueba y su resolución | verde, y el aviso charge.refunded quita el acceso |
| M3 correos | Comprobación del plan. Con el envío apagado, una compra de prueba no deja correo en la cola | verde |
| Funciones | `select slug, version, verify_jwt, status from` la lista de Edge Functions del panel, o el resumen final de la herramienta | Las del plan en ACTIVE con el verify_jwt del plan. La lista vigente es deploy/a2.json |
| Webhook | Reenviar un evento desde el panel de Stripe | Responde 200 y repetirlo no duplica nada |

### Hallazgos

Cosas que impedirían aplicar en limpio o que hay que saber. No se arreglaron en migraciones de otros bloques.

- **Un proyecto vacío no se puede dejar al día solo con los planes.** Diecisiete migraciones, de 20261002000001_platform a 20261021000002_free_plan_party_moderation, no están en ningún plan, porque el servidor real las tenía desde los bloques B1 a B9 y se aplicaron con el conector. Un proyecto de ensayo nuevo las necesita antes de b9, en orden de fecha, y 20261020000001 es la de b9. Opciones, aplicarlas con la CLI de Supabase en el proyecto de prueba, o agregar un plan base solo para ensayo. Se recomienda la CLI porque un plan base contra el real tendría que adivinar los nombres con que el conector las registró. Las funciones que usan los planes dependen de ellas
- **access_devices redefine funciones que no están en ningún plan.** 20261201000001 vuelve a definir claim_device, log_rejected_claim, admin_release_device e is_active_device, que crea 20261008000001_device_barrier. En el real ya existen. El dry-run lo debe mostrar como funciones distintas que corrige ese paso. Si la firma de claim_device cambió, la regla de sobrecargas la detendría. No se pudo ver sin leer el real
- **Un comentario de lesson_video_progress confunde a la herramienta.** Dos líneas de 20261212000001 (las que dicen comprobación equivalente) coinciden con la marca de Comprobación. Mientras el plan no le ponga check no pasa nada, porque la herramienta solo lee esa consulta de los pasos con check. Si alguien le agrega check, el plan no carga. Arreglo, cambiar esas dos líneas por otra palabra en una migración nueva o en un cambio acordado con C1
- **Las comprobaciones de a2 no se han corrido contra Postgres.** Sus valores esperados salen de los grants del propio SQL y de las pruebas course_catalog_access_test.sql y compañeras. Una columna mal esperada detiene el plan en el paso, sin aplicar lo que sigue
- **Orden de la cadena.** Un proyecto con solo B10 corre b11, b12, b13, b14, b15, b17, b18, f2 y a2. f2 ya no aplica SQL, porque b11 lleva su migración, y b11 ya lleva 20261210000002_instructor_is_not_team
- **El conector de Supabase no sirve para este plan.** Las migraciones de access_devices, lesson_video_progress, course_store y varias más llevan drop o delete, que el conector pide confirmar. Las aplica la herramienta
- **Falta decidir con Ricardo.** Si se pega o no supabase/manual/ejecutar-en-sql-editor.sql en pregrado. Los pasos de access_devices dicen que sus piezas con drop quedaban a mano, pero la herramienta aplica la migración completa y el dry-run compara huellas. Se espera que no haga falta, y el dry-run lo confirma

### Lo que no se verificó

- Nada contra Supabase, Stripe, Bunny ni Resend, ni el real ni uno de ensayo. Solo archivos y la API falsa de las pruebas
- Que un proyecto con la cadena de b11 a f2 acepte las migraciones de pregrado en este orden en Postgres de verdad. La prueba SQL del CI las corre en el orden del repo, que no es el mismo orden por planes
- Los valores de las cinco comprobaciones, las consultas de humo y el patrón del secreto de Bunny, escritos con el SQL y los documentos pero sin correrse
- Que la API de administración acepte las funciones nuevas y sus archivos de _shared como las del conector

## Los planes

Viven en deploy/. Cada bloque nuevo, como B11 o B12, agrega el suyo con la misma forma.

```json
{
  "description": "Qué hace el plan, en una o dos frases",
  "migrations": [
    { "file": "supabase/migrations/20261022000001_billing_emails.sql" },
    {
      "file": "supabase/manual/pagos-b10.sql",
      "check": {
        "plan_fundador_anual": true,
        "estado_prueba": true,
        "borrar_cuenta_b10": true,
        "borra_la_invitacion": true
      },
      "note": "Por qué va este paso"
    },
    {
      "file": "supabase/migrations/20261022000002_billing_plans.sql",
      "recordedAs": ["billing_plans_1", "billing_plans_2"]
    }
  ],
  "functions": [{ "slug": "cancel-subscription", "verifyJwt": true }],
  "secrets": { "STRIPE_PRICE_FOUNDER": { "pattern": "^price_[A-Za-z0-9]+$" } },
  "anonExecutable": { "current_app_role": "Por qué queda abierta a anon" },
  "overloads": { "una_funcion": "Por qué tiene dos versiones en la base" }
}
```

- migrations va en orden y acepta migraciones completas de supabase/migrations, con sus secciones con drop y delete, y archivos de supabase/manual
- check compara, columna por columna, el select que va después de la última línea de comentario que dice Comprobación en el archivo. Lo normal es un archivo de supabase/manual, pero también sirve en una migración, como la tercera de b14. Solo se acepta un select, y el plan debe nombrar justo las columnas que da, cuántas sean. Si el archivo gana una columna, por ejemplo borra_la_invitacion en la versión de pagos-b10.sql de B16, el plan no carga hasta que diga qué debe dar
- name cambia el nombre con el que queda registrado y recordedAs declara otros nombres con los que ya quedó, como los trozos del conector
- verifyJwt va en true para las funciones que llama la app con la sesión del alumno y en false para los avisos de Stripe y de Mercado Pago, que se identifican con su firma. Una prueba revisa que coincida con lo que dice el index.ts de cada función
- secrets son los nombres que espera --secrets-from, cada uno con pattern, la forma completa de su valor con ^ y $
- anonExecutable y overloads anotan, con su porqué, lo que la comprobación de la base aceptaría como excepción
- Hoy hay once
  - b9 solo publica admin-reset-mfa, porque su migración 20261020000001 ya está registrada como accounts_access y se salta
  - b10 es lo que falta de B10
  - b11 es el banco en la nube y bank-sync
  - b12 es la IA real. Cuatro migraciones, supabase/manual/ia-b12.sql con su comprobación y las funciones ai-proxy y ai-batch, que llevan verifyJwt en false. Sus secretos son APP_ORIGINS y AI_ALLOW_MOCK. La clave ENARM_ANTHROPIC_KEY la pone Ricardo directo en Supabase. La pieza del ciclo de lotes (supabase/manual/ia-lotes-cron.sql) no entra, porque se corre después de comprobar /health en modo simulado
  - b13 es Inglés médico. La migración 20261027000001 y bank-sync otra vez con la copia nueva del convertidor, sin verificar JWT. La migración también está en b11, y la que corra primero la aplica
  - b14 es datos y modelo del alumno. Las migraciones 20261028000001 a 20261028000003, sin archivo manual ni Edge Functions, con la comprobación de la estructura en la última. Las tres también están en b11, y las que corra primero las aplica
  - b15 es analítica, errores, recordatorios y recorrido. Las migraciones 20261029000001 a 20261029000004, sin archivo manual, con la comprobación de la estructura en la última, que es Borrar mis datos v4, y trece funciones. Las nuevas son send-emails, email-unsubscribe y analytics-flush (sin verificar JWT) y monitoring-test (verificando la sesión), y las nueve que ya existían se vuelven a publicar con withMonitoring. No espera secretos
  - b17 son los orígenes por secreto y las llaves nuevas de Supabase. Sin migraciones y con las mismas trece funciones de b15, cada una con su verify_jwt de siempre, que se vuelven a publicar con el código nuevo. Espera dos secretos, APP_URL y APP_ORIGINS, dos direcciones públicas
  - b18 es la encuesta de los primeros días. Las migraciones 20261030000001 y 20261030000002, sin archivo manual ni Edge Functions, con la comprobación de la estructura en la última, que trae delete_my_survey_response. No espera secretos
  - f2 es el catálogo gratis por mazo. Su migración ya la lleva b11, así que no aplica nada sobre un proyecto que corrió b11
  - a2 es pregrado. La lista vigente de migraciones y de Edge Functions es deploy/a2.json. Espera STUDIARE_BUNNY_LIBRARY_ID. Ver la sección Pregrado
- Cuando un bloque nuevo cambia una función de un plan anterior, el archivo manual de ese plan sigue a la última migración. Con B12, banco-b11.sql trae la versión v3 de delete_my_data, la misma de ia-b12.sql. Sus delete de las tablas de B12 van con execute y solo si la tabla existe, así que desplegar el plan b11 solo no deja Borrar mis datos roto y desplegar b12 enseguida ya no es obligatorio

Cada función se sube con todos los archivos que importa, también los de solo tipos, con su ruta desde la raíz del repo. Así ../\_shared/x.ts se resuelve igual en el servidor. Los archivos de prueba no viajan porque nadie los importa. Si la función tiene un deno.json en su carpeta, como ai-proxy y ai-batch, que importan zod, hono y el SDK de Anthropic por su nombre, también se sube y su ruta va en import_map_path del metadata. Sin ese mapa el servidor no resuelve esos nombres.

## Fuentes

Revisadas el 2026-10-15. Los sitios de documentación de Supabase no abren desde el entorno de la sesión, así que se usaron la especificación oficial y el código de las herramientas oficiales.

- Especificación OpenAPI de la API de administración, https://api.supabase.com/api/v1-json (Supabase API v1, versión 1.0.0, bajada el 2026-10-15)
  - POST /v1/projects/{ref}/database/query, cuerpo JSON con query, parameters y read_only, responde 201. Beta
  - POST /v1/projects/{ref}/database/query/read-only, cuerpo JSON con query y parameters. Corre como supabase_read_only_user y pide nombres con esquema. Beta
  - GET /v1/projects/{ref}/database/migrations, lista de version y name
  - POST /v1/projects/{ref}/database/migrations, aplica y registra. Cuerpo JSON con query, name y rollback opcional, encabezado Idempotency-Key opcional, responde 200. No recibe la versión, la pone el servidor
  - GET /v1/projects/{ref}/functions y GET /v1/projects/{ref}/functions/{function_slug}, con id, slug, name, status, version, verify_jwt, entrypoint_path y ezbr_sha256
  - POST /v1/projects/{ref}/functions/deploy?slug=..., multipart con file (varios) y metadata (entrypoint_path obligatorio, name, verify_jwt, import_map_path, static_patterns). Crea la función si no existe y responde 201 con su versión
  - POST /v1/projects/{ref}/secrets, lista de name y value, hasta 100, el nombre no puede empezar con SUPABASE_ y el valor llega a 24,576 caracteres. GET devuelve name, value y updated_at
- CLI de Supabase, https://github.com/supabase/cli, commit c4ccf77 del 2026-10-15
  - apps/cli-go/pkg/function/deploy.go. metadata va como campo de texto y cada archivo como parte file con su ruta desde la carpeta del proyecto
  - apps/cli-go/pkg/function/deno.go. WalkImportPaths sigue también los import type
  - apps/cli/src/shared/functions/deploy.ts, la versión nueva del CLI. Los nombres de los archivos y las rutas de metadata van anclados a la carpeta del proyecto
  - apps/cli-go/pkg/migration/history.go. supabase_migrations.schema_migrations tiene version, statements y name
- Servidor MCP de Supabase, https://github.com/supabase-community/supabase-mcp, packages/mcp-server-supabase/src/platform/api-platform.ts en main, leído el 2026-10-15. execute_sql usa database/query con read_only, apply_migration usa POST database/migrations con name y query, y deploy_edge_function usa functions/deploy con multipart
- El proyecto real, leído con el conector el 2026-10-15 sin escribir nada. La historia guarda la hora de aplicación como versión y el nombre sin la versión del archivo. admin-reset-mfa guarda sus archivos como source/index.ts y \_shared/x.ts
- La respuesta de error, con un GET el 2026-10-15. 401 con el mensaje JWT could not be decoded en JSON y el encabezado X-Proxy-Error del proxy del entorno

## Lo que falta confirmar con la primera corrida real

La primera corrida real fue el 2026-10-15 con el plan b10, todo en verde. Confirmó que database/query/read-only lee pg_proc, que POST database/migrations corre un archivo con begin y commit propios (party-dueno-al-borrar-cuenta.sql) y lo registra, que la respuesta es la lista de filas, que una función que no existe se detecta y se crea, y que cancel-subscription quedó ACTIVE con verify_jwt en true. Sigue sin probarse lo de abajo que no pasó en esa corrida, como un 400 de SQL y la Idempotency-Key repetida

- Que un error de SQL en database/query y en database/query/read-only responda 400. La herramienta solo cuenta un 400 como comprobación en rojo antes de aplicar, y cualquier otro estado la detiene sin escribir
- Que POST database/migrations con la misma Idempotency-Key no registre dos veces, como dice la especificación, y que GET database/migrations muestre el registro justo después de aplicar

- Que la API acepte import_map_path con la ruta desde la raíz del repo del deno.json de la función, como entrypoint_path, y que con él publique ai-proxy y ai-batch. Se escribió con la especificación y el esquema del conector, pero no se ha corrido contra el proyecto real. Si la API lo rechaza, se publican con el conector (docs/IA_ALOJADA.md)
- Que POST database/migrations corra bien los archivos con begin y commit propios, como party-dueno-al-borrar-cuenta.sql. Postgres solo avisa si llega un begin dentro de otra transacción, así que se espera que pase
- Que database/query/read-only pueda leer pg_proc y auth.users. Si falla por permisos, la herramienta repite la lectura en database/query con read_only, como el servidor MCP
- Que la respuesta de una consulta sea la lista de filas, como la trata el servidor MCP
- Que una función publicada con rutas desde la raíz del repo arranque igual que las que subió el conector. Es la forma del CLI, así que se espera que sí
- Que GET de una función que no existe responda 404
