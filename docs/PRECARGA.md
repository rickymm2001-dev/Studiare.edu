# Precarga ligera del service worker

Cuando alguien abre Studiare por primera vez, el service worker baja de golpe todo lo que lista su manifiesto (la precarga). Eso pesaba cerca de 500 archivos y 5.6 MB sin comprimir (2.2 MB comprimido), mucho para un teléfono con datos. Este cambio saca de la precarga lo que un alumno de pregrado no necesita en su primera visita. Lo que sale se baja igual, con red, cuando se abre, y queda guardado para la siguiente vez.

## Resultado

Medido en producción (commit 963fff9b, el mismo de ad41a6e1 en lo que toca a la precarga) y estimado para la rama con la política aplicada al grafo real de ese build. La medición real de la vista previa de la rama está en la sección «Medición del después» y confirma la estimación.

| Grupo | Antes archivos | Antes MB | Después archivos | Después MB |
| --- | --- | --- | --- | --- |
| JS inicial | 54 | 0.90 | 54 | 0.90 |
| Pantallas del alumno de pregrado | 305 | 2.50 | 302 | 2.49 |
| Pantallas de administración | 46 | 0.34 | 0 | 0 |
| Pantallas del instructor | 10 | 0.06 | 0 | 0 |
| Pantallas del promotor | 1 | 0.01 | 0 | 0 |
| Pantallas del médico revisor | 11 | 0.25 | 0 | 0 |
| ENARM en pausa (incluye el banco de demostración, 0.61 MB) | 34 | 0.94 | 0 | 0 |
| Fuentes | 20 | 0.54 | 5 | 0.17 |
| Imágenes de portada | 0 | 0 | 0 | 0 |
| Iconos y logotipos | 14 | 0.06 | 14 | 0.06 |
| Otros (index.html y manifest) | 3 | 0.00 | 3 | 0.00 |
| **Total** | **498** | **5.60** | **378** | **3.62** |

Los MB son sin comprimir. Comprimidos con brotli o gzip, como viajan por la red, el total pasa de 2.23 MB a 1.38 MB, casi 40 por ciento menos. El JS inicial (lo que se necesita para pintar la primera pantalla) no cambia y sigue en 0.30 MB comprimido, dentro del presupuesto de 300 KB.

Las imágenes de portada (webp) nunca estuvieron en la precarga, porque el patrón de archivos solo toma js, css, html, svg, png, webmanifest y woff2. No había nada que sacar ahí.

## Qué salió y por qué

- Pantallas de administración, instructor, promotor y médico revisor. Un alumno nunca las abre. Entra todo lo que viva en `src/features/admin`, `instructor`, `physician`, `BlogAdminScreen` e `InviteScreen`.
- Las pantallas del ENARM que en pregrado no tienen ruta (simulador, examen, tutor, party) y el banco de preguntas de demostración, el archivo más grande de toda la precarga con 0.61 MB.
- Las fuentes de cirílico, griego, vietnamita y las letras extendidas de latín. El español entero cabe en el subconjunto latín. El navegador baja cada subconjunto solo cuando un texto usa sus letras, así que con red siguen funcionando.
- Las pantallas que solo salen con una bandera apagada y que piden la nube para empezar. Son las tarjetas desde tus archivos (`fileCards`), el simulador de parcial (`partialExam`) y la transcripción de la clase (`lessonTranscript`). Si alguna se prende, abre con red la primera vez y se queda guardada en el dispositivo.
- La encuesta de exalumnos con su prototipo, que abre quien recibió el enlace, y el segundo factor del equipo, que se revisa con red.
- Todo archivo compartido que solo usaban esas pantallas, y las hojas de estilo que solo traían ellas.

## Qué se quedó

- Todo el JS inicial y todas las pantallas del alumno (Inicio, repaso, mazos, apuntes con su editor, progreso, calendario, ajustes, suscripción, clase, Mis cursos, cuestionarios, catálogo, carrito, avisos legales, portada).
- Todo archivo compartido que una pantalla del alumno necesita, aunque también lo use una pantalla apartada.
- El editor de apuntes (0.37 MB) se queda. Es parte del estudio sin conexión y no estaba en la lista de lo que sobra. Ver riesgos.

## Cómo funciona

- `scripts/precache-policy.ts` guarda las rutas de origen que se apartan y calcula, con el grafo de importaciones del build, qué archivos salen. Se parte de la entrada de la app y se camina por todo menos por las importaciones dinámicas que llevan a una pantalla apartada. Lo que solo se alcanza desde esas pantallas sale. Un archivo compartido con una pantalla del alumno nunca sale. Se usa el grafo y no patrones de nombre porque los nombres llevan una huella que cambia en cada build, y un patrón amplio como `bank-*` se llevaría el pequeño `bank` que sí está en el JS inicial.
- `vite.config.ts` aplica la política con el plugin `precachePolicy` y el filtro `manifestTransforms` de Workbox, y solo con `VITE_AUDIENCE=pregrado`. La construcción del ENARM conserva su precarga completa, que es la que revisa `tests/e2e/offline.spec.ts` en el CI (ese trabajo construye con audiencia ENARM). Las fuentes se quitan con `globIgnores`, también solo en pregrado.
- Lo que sale se guarda al usarse. Una regla de `runtimeCaching` con CacheFirst, el caché `on-demand-assets` y tope de 150 entradas guarda cualquier js, css o woff2 de `assets/` que no esté precargado. Los archivos llevan huella en el nombre, así que CacheFirst es seguro. La regla va después de las de los workers y los PDF, que conservan su propio caché.

## Cómo se midió

Antes. Se bajó `https://studiare.com.mx/sw.js`, se leyó la lista de precarga de Workbox (498 archivos) y se midió cada archivo por la red, dos veces, pidiendo `identity` para el peso sin comprimir y `br, gzip` para lo que viaja. Se agrupó con el grafo de importaciones leído del propio JavaScript publicado y con los nombres de cada pantalla. Hasta 8 peticiones a la vez y una pausa entre ellas. No se manda ningún dato.

Después estimado. El mismo script aplica la política al grafo de ese build (`--simulate`), sin compilar. Mide 378 archivos.

## Medición del después

Medido en la vista previa de Cloudflare Pages de la rama (commit fe2e50ec, `https://p-precarga-ligera.enarm-prototipo.pages.dev`) con el mismo script, archivo por archivo.

| Medición | Archivos | MB sin comprimir | MB comprimido |
| --- | --- | --- | --- |
| Antes, producción | 498 | 5.60 | 2.23 |
| Después, vista previa tal cual | 383 | 5.46 | 1.72 |
| Después, sin los mazos de demostración | 380 | 3.63 | 1.38 |

La vista previa se compila en modo demo (`VITE_APP_ENV: demo` en `.github/workflows/cloudflare.yml`) y por eso trae tres mazos de demostración (`paco-mi`, `paco-gyo` y `paco-urgencias`, 1.83 MB sin comprimir) que producción no lleva. Quitándolos, que es lo comparable con producción, quedan 380 archivos, 3.63 MB y 1.38 MB comprimidos, prácticamente lo estimado (378 y 3.62). La diferencia de dos archivos son dos trozos pequeños propios del modo demo.

Comparando nombre por nombre, de la precarga salieron 113 archivos (1.32 MB, 0.69 MB comprimidos). 44 de administración, 29 del ENARM en pausa, 15 fuentes, 11 del médico revisor, 10 del instructor, 1 del promotor y 3 compartidos que solo usaban el instructor y el admin. Ninguna pantalla del alumno salió.

Los mazos de demostración siguen en la precarga de las compilaciones en modo demo. No afecta a los alumnos, porque producción no los lleva.

## Cómo repetir la medición

```
node scripts/precache-report.ts https://studiare.com.mx
node scripts/precache-report.ts https://studiare.com.mx --simulate
node scripts/precache-report.ts dist
node scripts/precache-report.ts https://<vista previa>.pages.dev --json medicion.json
```

Con una carpeta lee `dist/sw.js` y mide los archivos del disco, con brotli para lo comprimido. Con una dirección hace peticiones de lectura. Si cambia un nombre de pantalla, se actualizan las listas al inicio de `scripts/precache-report.ts` para que el reparto por grupo siga bien.

## Cómo no vuelve a crecer

- `scripts/precache-policy.test.ts` revisa las rutas de origen contra una lista de módulos de ejemplo (qué se aparta y qué se conserva), el recorrido del grafo con un build inventado y el patrón de fuentes contra nombres reales.
- `tests/security/build-policy.test.ts` construye la app y revisa que el manifiesto no liste pantallas apartadas, que sí liste las del alumno y que pese menos que `PRECACHE_BUDGET` (555 archivos y 4.8 MB sin comprimir). Si una pantalla nueva del alumno lo pasa, se sube el tope a propósito y se anota aquí.
- 17 de diciembre de 2026. El tope de archivos subió de 430 a 470 y el de peso se quedó igual. La tanda de la auditoría de funciones sumó pantallas del alumno (Ayuda, Mis calificaciones, historial de cuestionarios, avance de clases, pie de página) y el build de producción quedó en 442 archivos y 3.98 MB. Cambiar correo, que nace apagado, se apartó de la precarga.
- 31 de diciembre de 2026. El tope subió de 470 a 550 archivos y de 4.2 a 4.8 MB. El rediseño de interiores sumó pantallas del alumno (sesión de repaso, tarjeta nueva, Configuración en pestañas, Calendario propio, intento por páginas, recorrido por capítulos) y el build de producción medía 531 archivos. Antes de subirlo salieron de la precarga el blog, la portada del ENARM y Repasar y Mazos en una sola pantalla, y quedó en 520 archivos y 4.51 MB.
- 1 de enero de 2027. Repasar y Mazos en una sola pantalla volvió a la precarga, con su bandera `studyHub` todavía apagada. Se prende desde el servidor, sin volver a construir, y Repasar tiene que abrir sin conexión desde ese día. Suma 4 archivos y 70 KB (`StudyHubScreen`, `HubDrawer`, `HubSettings` y `DeleteDeckDialog`). El build de producción quedó en 538 archivos de 550 y 4.66 MB de 4.8, sin subir los topes. Cuando se decida por una de las dos versiones, quitar la otra libera ese lugar.
- 1 de enero de 2027, segunda entrega del rediseño. El build de producción llegó a 565 archivos y 4.83 MB con los editores, la clase por minuto y el Calendario nuevo. Los topes no subieron. Siete archivos (los iconos y el manifiesto) venían dos veces en la lista y ahora van una. Además salieron las pantallas de las tres banderas apagadas, la encuesta de exalumnos y el segundo factor del equipo, 13 archivos. Quedó en 545 archivos de 550 y 4.72 MB de 4.8. Si se prende `fileCards`, `partialExam` o `lessonTranscript` y se quiere que abra sin conexión desde el primer día, se quita su línea de `OFF_FIRST_VISIT_SOURCES` y se sube el tope a propósito.
- 1 de enero de 2027, arreglos de la auditoría de apertura. El tope de archivos subió de 550 a 555 y el de peso no cambió. El build de producción quedó en 551 archivos y 4.79 MB. Los tres nuevos (`accessState`, `timeZoneName` y `useLeaveGuard`) pesan menos de 2 KB juntos. Salieron aparte porque ahora los usan dos pantallas. La siguiente entrega casi no tiene lugar en peso, así que antes de sumar pantallas hay que sacar algo.
- `moved-site.test.ts` exige que todo caché de ejecución pase por `scripts/runtime-caches.ts`, así la despedida de la mudanza borra también el nuevo.

## Riesgos

- Sin conexión, en una primera visita, las pantallas apartadas no abren hasta haberlas abierto una vez con red. Para un alumno solo importa el flujo de estudio, que sigue completo. Una pantalla de administración o de instructor tampoco abre sin red si nunca se usó en ese dispositivo.
- Las letras fuera del subconjunto latín (cirílico, griego, vietnamita y caracteres de latín extendido, por ejemplo un nombre con una letra poco común) se ven con la fuente de respaldo sin red hasta que se hayan mostrado una vez con red.
- El banco de demostración sale de la precarga. Si una pantalla del alumno lo pide sin red por primera vez, la carga falla en silencio (los usos revisados lo capturan) y sigue con lo que haya en la base local. En producción con la nube no se usa.
- Un archivo que cambia de grupo por un cambio de código (por ejemplo, una pantalla del alumno que empieza a importar algo de `features/admin`) queda dentro de la precarga solo si se importa de forma estática. Una importación dinámica a una raíz apartada no lo mantiene. Esa pantalla funciona con red.
- La política se basa en `facadeModuleId` y en el grafo de Rollup. Si un cambio de versión de Vite los cambia, `build-policy.test.ts` falla porque el manifiesto volvería a traer las pantallas apartadas.
- La prueba `offline.spec.ts` corre con la construcción del ENARM, que no cambia. La precarga de pregrado no tiene una prueba sin conexión propia en Playwright (las pruebas de pregrado bloquean el service worker). Se cubre con las pruebas del manifiesto, no con una navegación sin red de verdad.
