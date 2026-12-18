# Avance

## Estado actual

- Plan de pregrado en ejecución desde el 2026-12-09 (D-152, docs/PLAN_PREGRADO.md). Manda sobre V5, V4 y V3 donde no coincidan. El avance por bloque está en la sección Plan de pregrado, al final de este archivo. Se trabaja en la rama pregrado/integracion, que no se ha pasado a main
- Fase 3 del plan V4 definida el 2026-10-23 (D-148, sección 11 de docs/PLAN_V4.md). Portada e Inicio editoriales con Nature como referente, índice de preparación, mapa de especialidades, próximos, perla del día desde el banco y ficha de tema. Cinco bloques, V4-F3-B0 a B4, empezando por una presentación de PowerPoint editable por pantalla que Ricardo corrige y la sesión lee de vuelta. Prompt de arranque en prompts/v4-fase3.md. Las plantillas de referencia están en la raíz (compilacion-plantillas-enarm.html, elementos-adoptables-enarm.md, capturas/)
- Portada nueva fusionada el 2026-10-24 (D-149). Ricardo adelantó el héroe y el método de V4-F3-B1 con su boceto y su archivo Benchmark, con foto en duotono y azul cielo, siempre clara. A B1 le quedan la demo interactiva, los perfiles como lista numerada y la curva de olvido en SVG. Detalle en docs/PORTADA.md
- Plan V4 escrito el 2026-10-22 en docs/PLAN_V4.md (D-140). Continúa V3 y manda sobre él donde no coincidan. Siete bloques nuevos (densidad y espacio, identidad visual, repaso completo al estilo Anki, métodos y plan de hoy, Bloom y estructura del examen, calendario, comunidad por etapas) más los pendientes de Paco, y los B15, B17 y B18 de V3 se reacomodan antes de la auditoría final V4-B10. La auditoría por bloque se mueve al final por decisión de Ricardo. Nueve decisiones esperan su respuesta en la sección 8 del plan. V4-B0, V4-B1 (densidad y espacio), V4-B3 (repaso completo), V4-B4 (métodos y plan de hoy), V4-B5 (Bloom, Cómo es el examen y hoja de respuestas), V4-B6 (calendario), V4-B7 (etapa 1 ya cubierta por B14) V4-B8 (Urgencias gratis en la interfaz) y V4-B2 (identidad visual, D-145) hechos, ver el estado de cada uno en el plan y D-144. Sigue V4-B10 auditoría final
- Plan del cambio V3 en ejecución desde el 2026-10-12 (D-119, docs/PLAN_DEL_CAMBIO.md). Manda sobre PLAN.md y sobre la especificación donde no coincidan. Ricardo dio por cerradas todas las fases que esperaban su aprobación (respuesta 98) y autorizó lo de la sección 0.1, así que los bloques van sin detenerse, un PR por bloque con el CI en verde
- Bloques. B0 a B15 y B16 hechos y fusionados en main, ver sus secciones. B17 publicación (PR 61) también. B18 primeros alumnos (D-139) fusionado. El B19 de V3 pasó a V4-B10, la auditoría final del plan V4
- Lo que falta de Ricardo vive en docs/PENDIENTES_DE_RICARDO.md. Las dudas que no frenan están en Preguntas para Ricardo, dentro de la sección del plan V3 de este archivo
- Marca Studiare en el manifest, la pestaña, la portada y el README (D-119). La demo publicada en GitHub Pages sigue en https://rickymm2001-dev.github.io/Studiare-ENARM/ hasta pasar a Cloudflare Pages (B17)
- Nube. El proyecto real de Supabase tiene el esquema hasta B10, verificado por huella antes de cada fusión, y las funciones de pago, de Mercado Pago, de restablecer el segundo factor y de cancelar la suscripción desplegadas, con los secretos de Stripe de prueba (D-113, D-118, D-130). El 2026-10-15 se aplicó el plan b10 completo (pagos-b10.sql y el archivo de Party). Las suscripciones de prueba de Ricardo ya están canceladas y reembolsadas en Stripe. Sus filas en la base se borran con su autorización
- Inicio con el diseño fijo de Ricardo (D-116) y la barra superior con el menú lateral que se oculta (D-117)
- Historia. Las fases 0 a L de abajo quedaron cerradas con la respuesta 98. Sus secciones se conservan como registro de lo hecho y de su evidencia, aunque digan que esperan aprobación

## Plan del cambio V3 (D-119)

Arrancó el 2026-10-12 con el mensaje de Ricardo que autoriza la sección 0.1 del plan. Cada bloque cierra con 0.3 del plan. Las e2e de cada bloque corren en teléfono y computadora, las capturas van a docs/screenshots/v3 con una carpeta por bloque y un subagente que no escribió el código revisa el diff.

### Bloques
- [x] B0. Arranque
- [x] B1. Auditoría inicial de procesos (PR 36 fusionado)
- [x] B2. Sistema de diseño y rediseño visual (PR 40 fusionado, que incluye el PR 37)
- [x] Paleta de color con más color por rama y acento cálido (D-128, PR 51 fusionado)
- [x] B3. Navegación, Configuración y Perfil (PR 42 fusionado)
- [x] B4. Repasar y Buscar tarjetas (PR 43 fusionado)
- [x] B5. Revisión del examen y motivos de error (PR 43 fusionado, junto con B4)
- [x] B6. Apuntes y mazos (PR 44 fusionado)
- [x] B7. Party real y lo que se queda o se va (PR 48 fusionado)
- [x] B8. Plan Gratis (PR 49 fusionado)
- [x] B9. Cuentas y acceso (PR 52 fusionado)
- [x] B10. Pagos completos (PR 53 fusionado)
- [x] Herramientas. Despliegue desde el repo y Playwright en paralelo (D-131, PR 54 fusionado)
- [x] B11. Banco en la nube y Google Sheets (D-133, PR 55 fusionado)
- [x] B12. IA real (D-134, PR en curso)
- [x] B13. Inglés médico (D-135, PR en curso)
- [x] B14. Datos y modelo del alumno (D-136, PR 59 fusionado)
- [x] B15. Analítica, errores, recordatorios y recorrido (D-137, PR 60 fusionado)
- [x] B16. Legal y privacidad (D-132, PR en curso)
- [x] B17. Publicación (D-138, PR 61 fusionado)
  - Imagen para compartir y capturas de instalación que hizo Gemini, integradas el 2026-10-15. En el build de GitHub Pages la imagen lleva la dirección completa (SITE_URL) para que WhatsApp y Facebook la muestren
- [x] B18. Primeros alumnos (D-139, PR en curso)
- [ ] B19. Auditoría final y lanzamiento

Plan V4 (docs/PLAN_V4.md, D-140 a D-146). El estado de cada bloque está en su propia sección del plan
- [x] V4-B0. Arranque (D-140)
- [x] V4-B1. Densidad y espacio (D-141)
- [x] V4-B2. Identidad visual con papel cálido y títulos en serif (D-145). Cristal y fondos esperan la decisión 2
- [x] V4-B3. Repaso completo al estilo Anki (D-142)
- [x] V4-B4. Métodos de estudio y plan de hoy (D-143)
- [x] V4-B5. Bloom, Cómo es el examen y hoja de respuestas (D-144). El nivel cognitivo en la nube queda pendiente
- [x] V4-B6. Calendario (D-144)
- [x] V4-B7. Comunidad, etapa 1 ya cubierta por la comparación de B14 (D-144)
- [x] V4-B8. Urgencias gratis solo en la interfaz con el catálogo de la app. La regla del servidor espera a Ricardo (D-144)
- [ ] V4-B9. Cuentas de Ricardo, ver docs/PENDIENTES_DE_RICARDO.md
- [x] V4-B10. Auditoría final (D-146). Revisión independiente por cuatro áreas, arreglos aplicados, suite e2e completa, capturas finales y DOMPurify al día. Falta solo lo que espera a Ricardo en docs/PENDIENTES_DE_RICARDO.md
- [x] Portada nueva con el boceto de Ricardo (D-149). Barra pizarra con anclas, héroe en marino y azul cielo, Nuestro método con seis pasos, bandas de color y efectos. La foto del héroe ya está en public/landing/portada.webp

### B0. Arranque

Hecho
- La rama claude/lucid-noether-odfkau se unió con main sin conflictos. Trae D-118, un solo plan pagado a la vez, que ya estaba desplegado como create-checkout versión 15
- CLAUDE.md ajustado (respuestas 34, 35 y 38). La clave ENARM_ANTHROPIC_KEY vive en server/.env.local en desarrollo y como secreto de las Edge Functions en producción, el proxy de IA de producción corre como Edge Function, OpenAI solo compara calidad en las evaluaciones, el referido se concreta con el primer pago verificado y el plan del cambio manda sobre PLAN.md
- D-119 registrado con el resumen del plan, los 29 choques de la sección 4 y las explicaciones de la sección 5
- Marca Studiare (respuesta 54) en src/config/brand.ts, index.html, README.md y los textos de la interfaz que decían prototipo. BRAND.themeColor y backgroundColor coinciden ahora con los tokens, con src/config/brand.test.ts que lo vigila. index.html lleva una descripción neutra y etiquetas Open Graph para Google y WhatsApp (4.17). El identificador de exportación enarm-prototipo-export-v2 se queda
- Banderas de lanzamiento en src/config/featureFlags.ts, con un valor por entorno (VITE_APP_ENV, que el workflow de Pages fija en demo) y respaldo en platform_settings, clave feature_flags, que CloudBridge copia al navegador como los umbrales del admin. Primera bandera, demoTools. Pruebas unitarias en src/config/featureFlags.test.ts y src/data/cloud/featureFlags.test.ts
- IDEAS.md con el piloto universitario, WhatsApp, la prueba de penetración y FSRS por alumno
- docs/PENDIENTES_DE_RICARDO.md reescrito con la sección 9 del plan y lo que salió de este bloque
- Capturas en docs/screenshots/v3/b0 con npm run screenshots:v3, en 390, 1280 y 1920 px, claro y oscuro

No se pudo
- Limpiar la prueba de pagos (respuestas 1 y 2). La credencial de Stripe del entorno es la llave publicable (pk_test_) y Stripe no acepta con ella llamadas de servidor. El camino alterno, una función temporal en Supabase con la llave que ya vive en sus secretos, lo bloqueó el modo Auto. Quedan los pasos exactos en docs/PENDIENTES_DE_RICARDO.md y el SQL en supabase/manual/limpiar-pagos-de-prueba.sql
- Borrar stripe-config-check. El token de api.supabase.com del entorno no es válido (JWT could not be decoded) y el conector no borra funciones. Sigue en la lista de Ricardo

Evidencia
- npm run check. Typecheck y lint limpios. 2,725 pruebas unitarias en 275 archivos, 2,723 pasan y 2 se omiten a propósito. Una prueba del servidor (server/src/env.test.ts) dependía de que la variable de la clave no existiera en el entorno de la sesión y ahora compara sin imprimir valores
- e2e. pwa, smoke, labels y roles, 96 pruebas en teléfono y computadora, todas pasan. Capturas en docs/screenshots/v3/b0, 18 imágenes en tres anchos, claro y oscuro
- Revisión independiente. Un subagente que no escribió el código revisó el diff contra el plan y CLAUDE.md. Sin hallazgos críticos ni altos. Dos medios (la evidencia de este archivo estaba pendiente y una prueba no verificaba la clave de lectura) y ocho bajos, todos corregidos. Lo más útil, las banderas se copian también a quien no ha entrado y un valor inválido del servidor ya no borra la copia local
- PR 35 a main con check, e2e y audit del CI

### B1. Auditoría inicial de procesos (D-120)

Hecho
- Inventario de los 17 procesos de la lista mínima más 5 fuera de ella en docs/auditoria-v3/procesos.md, con pantallas, archivos, tablas, eventos, estados y las pruebas que cubren cada uno
- Recorrido automático de las 32 pantallas con cuatro roles, en teléfono y computadora (npm run audit:ui). 10 recorridos con 0 hallazgos y 10 flujos con interrupciones en verde. Resultados en docs/auditoria-v3/recorrido
- 27 hallazgos en docs/auditoria-v3/hallazgos.md, ninguno crítico. Los altos corregidos aquí o asignados con su motivo al bloque que toca esa pantalla
- Correcciones. Los consentimientos opcionales empiezan apagados (4.27). El examen completo ya no dice Próximamente en Suscripción ni en la portada. La retroalimentación ya no promete un botón que no existe. La prueba del SIGNED_IN rezagado ya no depende de un temporizador
- Supabase simulado dentro de Playwright (tests/e2e/support/fakeSupabase.ts, fakeGateway.ts, cloudFixtures.ts) y proyectos cloud-desktop y cloud-mobile con su propio build hacia un origen falso. Atiende auth, PostgREST, RPC, las Edge Functions de pago y una pasarela y un portal de mentira. Cinco specs en tests/e2e/cloud (cuenta con enlace y código, dispositivo único, pagos, borrar cuenta y referidos), 22 pruebas en teléfono y computadora. Encontraron un desborde real en Suscripción con el cupo Fundador lleno, corregido (H27). Qué simula y qué no está en tests/e2e/cloud/README.md
- E2E nuevas de los procesos que no tenían camino feliz. Nueve specs (pomodoro, review-tools, full-exam, practice-filters, retry-missed, export-data, tutor-ai, physician-labeling y admin-users), 30 pruebas en teléfono y computadora, cada una con su camino feliz y su falla o límite, más tests/e2e/support/b1.ts con los ayudantes. Encontraron un desborde real en el teléfono con la píldora del Pomodoro abierta, corregido (H24)
- Capturas en docs/screenshots/v3/b1

Evidencia
- npm run check. Typecheck y lint limpios. 2,725 pruebas unitarias en 275 archivos, 2,723 pasan y 2 se omiten a propósito
- e2e completo contra el build de producción. 272 pruebas en cuatro proyectos (teléfono, computadora y los dos de nube con el Supabase simulado), 271 pasan y 1 se omite a propósito, en 18 minutos. Después de los ajustes de la revisión se repitieron los dos proyectos de nube y las specs de legal y privacidad, en verde
- Auditoría de recorridos. 10 recorridos con 0 hallazgos, 10 flujos con interrupciones y la nube caída en verde
- Capturas en docs/screenshots/v3/b1, 18 imágenes en tres anchos, claro y oscuro. Portada y Suscripción sin Próximamente, y Privacidad con los permisos apagados
- Revisión independiente de un subagente que no escribió el código, con tsc, eslint y 79 pruebas unitarias corridas por él. Sin hallazgos críticos ni altos. Tres medios y siete bajos, todos atendidos. Lo más útil, el Supabase simulado invertía la regla de los reclamos refresh del dispositivo, el aviso de privacidad seguía diciendo que los permisos se daban al crear el perfil, y faltaban las capturas
- PR 36 a main con check, e2e y audit del CI

### B2. Sistema de diseño y rediseño visual (D-121)
- Hecho. Tokens nuevos con un solo color de acción #156082 y neutros, sin degradados, dorado ni brillos. Botones, tarjetas, StatPanel, etiquetas, campos, barra de progreso y navegación con el sistema sobrio. Título de pantalla de 20 y 24 px para el saludo y los títulos, y los grupos de Inicio del mismo tamaño (comentario 7). Etiqueta Demostración, no validado por médicos fuera de 17 archivos y un aviso global Versión de demostración con la bandera demoBank, que con la base de demostración sale junto a Datos simulados. Fondos con degradado, color y foto fuera de Apariencia. Portada, imagen de logro y vista previa lisas. Fotos de perfil con recorte circular y bucket privado en Storage
- Retomado el 2026-10-13 por otra sesión en la rama ccr-60b5d3a7-f40uky, que trae los commits del PR 37 y lo cierra con un PR propio
- Correcciones del informe de diseño (docs/auditoria-v3/revision-diseno-b2.md). SegmentedControl, FilterChip, Skeleton y FileChooser nuevos en src/ui/components. Estados alineados a la izquierda, Disclosure con superficie, Progreso e Inicio sin etiquetas de colores, selector de archivo en español y un solo componente, y la prueba de diseño que falla con píldoras y con utilidades de degradado
- Revisión independiente del diff completo. Cuatro altos corregidos. La foto de perfil ahora gana la elección más reciente entre dispositivos (columna avatar_changed_at). Eliminar la cuenta quita antes la foto con la API de Storage, porque el proyecto real bloquea el borrado de archivos por SQL. El aviso de privacidad pasa a la versión 2026-10-13 con la foto y los lugares nuevos de Configuración. Regresan las pruebas del código del correo (D-115). Medios corregidos. Los admins ya no ven fotos, un token indicator da más de 3 a 1 en oscuro a bordes, anillos, barras y gráficas, los bordes de los campos tienen contraste, el control segmentado marca bien la opción elegida, los íconos decorativos y las iniciales son neutros, y theme-dark.spec revisa axe con datos de verdad en todas las pantallas
- La e2e del Tutor que fallaba era real. Responder una hipótesis recalculaba toda la vista en cada escritura y la tarjeta tardaba unos 4.5 s, además de dejar responder dos veces. Ahora la respuesta se ve en el mismo toque y cada hipótesis guarda por su cuenta
- Migración 20261017000001_avatar_changed_at aplicada en el proyecto real con el conector, con la columna y la política comprobadas
- Hallazgo nuevo H29, un dispositivo nuevo puede sobrescribir en la nube datos opcionales de la cuenta con vacíos. Asignado a B9
- Evidencia. npm run check con typecheck y lint limpios y 2,798 pruebas que pasan; las 5 que fallaron fueron por tiempo con la máquina a carga 11 en 4 núcleos y pasan solas (102 de 102). Pruebas SQL en verde con el esqueleto de Storage que copia la protección del proyecto real. tutor.spec y theme-dark.spec en verde en teléfono y computadora. JavaScript inicial de 283 KB de 300
- Capturas de antes en docs/screenshots/v3/antes y de después en docs/screenshots/v3/b2, ya con las correcciones, en calidad 60 para que pesen menos

### B3. Navegación, Configuración y Perfil (D-122)
- Hecho. Menú por rol con riel en computadora y barra de cinco en el teléfono con Más, que abre Apuntes, Tutor, Party y Configuración (4.28). Rutas viejas de Perfil, Planificador y Logros redirigen sin dejar historial. Apuntes con lugar propio en el menú
- Configuración en una sola página con Perfil, Apariencia y Privacidad. Perfil con Tu plan, Tus datos de solo lectura, Editar perfil con Guardar y Cancelar y aviso de cambios sin guardar, y Tu sesión
- Ajustes del repaso en un panel de Repasar con todo lo que se guarda del repaso y el Pomodoro, con un solo lugar por ajuste. Atrás lo cierra y pregunta antes de perder cambios
- Progreso recibe la semana del planificador y el puntaje oficial. Logros, insignias y ligas se quitan sin tocar eventos, y quedan las tres misiones de hoy en Inicio (4.12)
- Lo de demostración que estaba en Cuenta pasa a Datos de demostración del admin detrás de demoTools
- Revisión independiente con 15 hallazgos, todos corregidos. La e2e de la cuenta encontró una carrera real, el puente con la nube reabría una sesión recién cerrada, y ya no pasa. El botón de borrar pasa el contraste al pasar el puntero
- Evidencia. npm run check con typecheck y lint limpios y 2,875 pruebas que pasan (2 omitidas que solo corren con su variable de entorno). E2e del bloque en teléfono y computadora, 194 pasan en la última corrida completa y la única falla, un selector ambiguo de práctica, quedó corregida y pasó 8 de 8 sola. Nube 22 de 22. perf.spec pasa con la máquina tranquila y su límite es justo con otros agentes corriendo (mediana de 123 a 155 ms, sin regresión contra la versión anterior)
- JavaScript inicial de 284.8 KB de 300
- Capturas en docs/screenshots/v3/b3, en teléfono, 1280 y 1920, en claro y en oscuro

### B4. Repasar y Buscar tarjetas (D-123)
- Hecho. Temas de cada mazo hasta tres niveles (rama, materia y tema), desde la ruta de las etiquetas de los mazos de Paco, con nombres legibles y plegados con su resumen. En Repasar se ven abiertos dentro de Mazos y temas
- Buscar tarjetas reemplaza a Explorar con su misma ruta. Búsqueda al teclear con la sintaxis de antes, chips con su conteo, tabla con panel desde 64rem y lista con hojas en el teléfono, de 60 en 60, y atajos de teclado. Reiniciar es un evento nuevo que solo se agrega
- Revisión independiente con sus hallazgos corregidos. La tabla de nombres de temas espera la revisión de un médico en docs/revisiones/b4-nombres-de-temas.md
- Capturas en docs/screenshots/v3/b4

### B5. Revisión del examen y motivos de error (D-124)
- Hecho. Crear tarjeta en cada pregunta de la revisión del examen y de la retroalimentación de la práctica, con el texto del banco y sin IA por omisión. En un precargado la tarjeta va a la capa Mis tarjetas del alumno (4.16) y no se duplica
- Siete motivos de error de un toque en las falladas, con tabla de equivalencias para los eventos viejos, que no se editan (4.23). Alimentan Progreso con el reparto por rama, Conócete, el tutor y los consejos por trampa
- Revisión independiente con sus hallazgos corregidos
- Evidencia de B4 y B5. Typecheck, lint y formato limpios y 2,977 pruebas unitarias que pasan; la única que falló con la máquina cargada fue la de rendimiento de ordenar en Buscar tarjetas, que pasa sola. E2e de ai-cards, deck-topics, exam-review, explore, import-export, review-tools y review en teléfono y computadora, 30 de 30
- Capturas en docs/screenshots/v3/b5

### B6. Apuntes y mazos (D-125)
- Hecho. Una línea se vuelve tarjeta con un botón, con menú de tipos y sin escribir marcas. Cada apunte elige su mazo y su tema del ENARM o una materia libre que no cuenta en las estadísticas. Modo clase con plantillas, búsqueda sin acentos y esquema de tres niveles. IA en los planes de pago con propuestas ancladas a su línea, en borrador y con descarte una por una. Candado en Gratis con vista previa
- Revisión independiente con sus 4 hallazgos corregidos. La unión con B4 y B5 resolvió 6 choques y 4 que git no marcó (tutor sin recalcular, motivos de materia libre en Progreso, colores del cierre de B2 y un renglón que se desbordaba en el teléfono)
- Evidencia. Typecheck, lint y formato limpios. Vitest completo con 3,062 pruebas que pasan. E2e de outlines-b6, outlines, ai-cards, deck-topics y explore 26 de 26 en teléfono y computadora, más exam-review, calibrating, navigation, offline y theme-dark 28 de 28
- Capturas en docs/screenshots/v3/b6

### B7. Party real y lo que se queda o se va (D-126)
- Hecho. Party en la nube con grupos por enlace o código, tabla de la semana, retos de 7 días y duelos reales de un solo intento. Modo enfoque, resumen semanal para compartir, Invita y gana un mes con el primer cobro y su reversión, y producción sin demo con la bandera demoTools
- Revisión independiente con sus 9 hallazgos corregidos. La unión con B4, B5 y B6 resolvió 10 choques y 6 que git no marcó, entre ellos una carrera de la pantalla de la pregunta que podía trabar un duelo
- Migraciones 20261018000001_party_cloud y 20261019000001_referral_first_charge aplicadas al proyecto el 2026-10-14 y comprobadas función por función. Falta que Ricardo pegue supabase/manual/party-dueno-al-borrar-cuenta.sql (en su lista de pendientes)
- El aviso de privacidad pasa a la versión 2026-10-14 porque cambió el texto de Party
- Evidencia. Typecheck, lint y formato limpios. Vitest con 3,200 pruebas que pasan. Pruebas SQL en 15 archivos con 608 comprobaciones. E2e de Party, etiquetas, Inicio y Configuración en teléfono y computadora, 27 pasan y 1 se salta por ser solo de computadora. Las 6 de la nube, 26 de 26. Suite completa con 142 en teléfono y 142 en computadora, más una de primera visita sin conexión que se pasó del tiempo con la máquina cargada y pasa sola
- Capturas en docs/screenshots/v3/b7

### B8. Plan Gratis (D-127)
- Hecho. En Gratis se cierran con vista previa Party, Subir tus mazos, seguir mazos nuevos del catálogo y Apuntes, y siguen abiertas las 20 preguntas al día con su explicación, los referidos, Comparte tu semana, exportar y borrar los datos propios y repasar lo que ya está en el dispositivo. El servidor aplica los mismos candados con la regla de user_plan
- Revisión independiente con sus 13 hallazgos corregidos, entre ellos uno alto (los apuntes escritos en Gratis ya no se pierden en la nube). La unión con B4 a B7 resolvió 9 choques y 5 que git no marcó
- Evidencia. Typecheck, lint y formato limpios. Vitest con 3,234 pruebas que pasan. Pruebas SQL en 17 archivos. E2e del plan Gratis y de lo que contrata plan antes de Party, subir mazos o seguir mazos, 30 de 30 en teléfono y 30 de 30 en computadora tras corregir la del selector de retroalimentación. La nube completa, 16 de 16 en cada proyecto. Más exam-review, pomodoro, review-tools, offline, decks y home
- Desde B8 el ayudante followSmallestDeck de las e2e deja la cuenta en plan de pago. Una prueba que espere algo de Gratis lo fija ella misma
- Capturas en docs/screenshots/v3/b8

### B9. Cuentas y acceso (D-129)
- Hecho. Registro solo por invitación con el gancho Before User Created, Continuar con Google tras la bandera googleSignIn, Completa tu registro para quien entra sin pasar por Crear cuenta, segundo factor TOTP para médicos, admins y dueño tras la bandera requireMfa, que el dueño restablece en Usuarios, Cómo nos conociste opcional con código de influencer, casilla de 18 años o más y datos opcionales que ganan por fecha entre dispositivos (H29)
- Usuarios del admin con Invitaciones, Cómo nos conocieron, Liberar dispositivo y Restablecer segundo factor, en tabla en computadora y en lista en el teléfono (H15)
- El aviso de privacidad pasa a la versión 2026-10-14b con lo que guarda B9 (entrar con Google, Cómo nos conociste y la fecha de la confirmación de edad). Sigue en borrador para B16
- Revisión independiente con sus hallazgos corregidos. La unión con B3 a B8 resolvió 9 choques y 3 que git no marcó (el canje del referido espera a que la cuenta complete su registro, el puente revisa la sesión cerrada en las esperas nuevas y el orden de las migraciones)
- La e2e encontró y corrigió tres fallas reales. Una cuenta que volvía de Google podía nacer sin lo que llenó en Crear cuenta si corrían dos revisiones a la vez, el puente borraba la marca de la salida a Google si el alumno la pulsaba antes de que cargara, y la pantalla del código empezaba con una línea suelta
- Evidencia. Typecheck, lint y formato limpios. SQL en 18 archivos. E2e completa en teléfono y computadora 291 de 291 (1 saltada que solo es de computadora), nube 50 de 50 y audit:ui 20 de 20 más nube caída 2 de 2
- Capturas en docs/screenshots/v3/b9 (41)
- Para B19. El recorrido de audit:ui anota dos detalles de accesibilidad que ya estaban en main. El enlace al aviso en Configuración, Privacidad, es chico en el teléfono, y un campo de Datos de demostración del admin no muestra el foco. También, en el riel del admin a 1280 por 800 el último ícono sale sin etiqueta y las pantallas del segundo factor se ven dentro del marco completo de la app

### B10. Pagos completos (D-130)
- Hecho. Prueba gratis de 7 días, pases con OXXO y SPEI, Fundador anual, cambio de plan en el portal, Mercado Pago tras su bandera, códigos de descuento, facturas a pedido y la pantalla Admin, Pagos. Correos de pagos en la cola para B15
- Revisión independiente con 12 hallazgos corregidos, entre ellos uno alto (lugares Fundador y prueba repetida al borrar la cuenta). Al borrar la cuenta ya no queda nada de la prueba ni del lugar Fundador que se ligue a la persona por Stripe
- Evidencia. Typecheck, lint y formato limpios. Vitest con 3,564 pruebas. SQL en 21 archivos. E2e de nube 68 de 68 en teléfono y computadora, e2e normal en verde (rendimiento y sin conexión pasan solas con la máquina cargada) y audit:ui 20 de 20. JS inicial de 297.0 KB de 300
- Capturas en docs/screenshots/v3/b10 (51)
- Desplegado en el proyecto real el 2026-10-15 con las llaves nuevas del entorno. Plan b10 en verde (pagos-b10.sql y el archivo de Party aplicados, 46 de 46 funciones iguales al repo, cancel-subscription v1). En Stripe de prueba los seis precios, el cupón y el código PRUEBA10, los dos portales, los ocho IDs en los secretos y el webhook nuevo de doce eventos con su secreto. Las tres suscripciones de prueba de Ricardo quedaron canceladas y reembolsadas, y sus avisos llegaron firmados
- Pendiente. Borrar las filas de prueba de la base (falta la autorización directa de Ricardo), los escenarios con su navegador y su teléfono, las banderas freeTrial y cashPasses, los medios de pago y la cuenta de Mercado Pago

### Herramientas (D-131)
- npm run deploy:supabase aplica el SQL, también las piezas con drop o delete, publica las funciones y pone los secretos desde el repo con el token de Supabase. Con el token, lo que falta de B10 son dos comandos (docs/DESPLIEGUE.md) y ya no pegas archivos en el SQL Editor
- PW_PORT_OFFSET deja correr Playwright en varias copias del repositorio a la vez. Se probó con dos corridas simultáneas, 80 de 80 cada una
- Revisión independiente con 13 hallazgos, ninguno alto, todos corregidos con su prueba
- Evidencia. Typecheck, lint y formato limpios. Vitest de scripts, servidor y la configuración de Stripe con 260 de 260. La herramienta se probó contra una API simulada y, el 2026-10-15, contra el proyecto real con el plan b10, todo en verde. setup-test de Stripe corre ahora con la llave que pone el proxy del entorno y se detiene si Stripe no responde en modo prueba

### B11. Banco en la nube y Google Sheets (D-133)
- Hecho. Banco en la nube con versiones y catálogo, tope de Gratis y freno de descargas en el servidor, sincronización con tu Sheet en una Edge Function, flujo editorial con revisión a ciegas, acuerdo y reporte de pagos por pregunta revisada, catálogo de mazos en Storage con la autorización del dueño, y la app del alumno con la fuente de la nube y estudio sin conexión con lo ya bajado
- Revisión independiente con 15 hallazgos, todos corregidos. El alto era que un admin podía publicar un mazo de terceros sin tu confirmación cambiando la licencia
- Decisiones tomadas con el plan. Una Tarea que no se detecta entra como pendiente para aprobar y no se rechaza (D-080), y el pago es por pregunta revisada (respuesta 58)
- Todo queda apagado hasta tus pasos de B11 en docs/PENDIENTES_DE_RICARDO.md. Con el token de Supabase, subirlo es npm run deploy:supabase -- --plan b11
- Capturas en docs/screenshots/v3/b11 (48)

### B16. Legal y privacidad (D-132)
- Hecho. Aviso de privacidad en la versión 2026-10-15b y términos en la 2026-10-15, como borrador para el abogado, con los encargados nuevos, la prueba gratis, los pases, el Fundador, la factura, los referidos y la comparación con otros alumnos. La lista de cambios con 18 preguntas para el abogado y 5 para ti está en docs/legal/CAMBIOS-B16.md
- El alumno nunca ve una marca de pendiente. Donde falta un dato lee un texto neutro. El abogado sí ve qué falta en docs/legal
- Los textos completos cargan solo con la página legal, para seguir debajo de 300 KB de JavaScript inicial
- Entra con lo de Gemini para B17, la imagen para compartir con dirección completa y tres capturas de instalación. Las capturas muestran la app antes de la paleta y se rehacen en B17
- Unión con main (afc5fc7), que trajo el primer borrador legal de Gemini con la versión 2026-10-15 del aviso. En legal.ts, legalDocs.ts, docs/legal, fillLegal y sus pruebas ganó este texto. De Gemini quedan las imágenes de marca, la imagen para compartir con SITE_URL y el workflow de Pages. El aviso pasa a la versión 2026-10-15b, para que quien aceptó el borrador de Gemini acepte este. Los términos siguen en 2026-10-15
- Revisión independiente con 13 hallazgos, 12 corregidos. Los dos altos eran que el archivo de Acceder no trae todos los datos, como decía el aviso, y que el correo de la invitación se quedaba al eliminar la cuenta. Ahora se borra
- Evidencia. Typecheck, lint y formato limpios. Con B11 ya en main, Vitest con 3,980 pruebas (3 de tiempo fallaron con la máquina a carga 9 y pasan solas) y JavaScript inicial en 289.4 KB de 300. SQL completo en verde, con la prueba nueva de la invitación. E2e antes de unir con B11, en teléfono, computadora y nube, 358 de 362. Las 3 que fallaron (sin conexión en la primera visita y rendimiento) fallan igual en la rama sin B16 con la máquina cargada por otros agentes, y esa rama pasó en el CI de GitHub. Después de unir, legal, privacidad, smoke, exportar datos, borrar cuenta y acceso en las cuatro configuraciones, y el CI completo de la PR
- Capturas en docs/screenshots/v3/b16 (16). Del aviso y de los términos va solo lo que se ve al abrir, porque el texto completo está en docs/legal
- Se fusiona después de B11, que ya está en main (PR 55), porque el aviso da por hechas las lecturas del banco en el servidor

### B12. IA real (D-134)
- Hecho. El proxy de IA pasó a las Edge Functions ai-proxy y ai-batch, con el mismo núcleo que el servidor de desarrollo. Los cinco motores están prendidos en el servidor y cerrados a los alumnos por la compuerta 1. Hipótesis por lotes a mitad de costo, tope en dólares por alumno con reserva del peor costo, bitácora sin texto, reporte de costos de la nube, pantalla Auditoría de la IA para los dos médicos y npm run eval-ai con matriz de modelos, juez y comparación con OpenAI
- Revisión independiente con 14 hallazgos (1 alto, 3 medios y 10 bajos), todos corregidos con su prueba. El alto era que las llamadas en paralelo se saltaban el tope en dólares por alumno. Ninguno tocaba secretos, permisos ni privacidad
- Evidencia. Typecheck de las cuatro configuraciones, lint y formato limpios. Vitest con 4,513 pruebas. SQL en 29 suites, con dos pruebas de varias conexiones. eval-ai simulado con 135 casos y sus cuatro metas cumplidas. E2e de IA, tutor, tarjetas, médico, menú y admin en teléfono, computadora y nube con 62 de 62 sobre la rama unida. JS inicial de 289.9 KB de 300
- Capturas en docs/screenshots/v3/b12 (36)
- No se corrió ninguna evaluación real ni se llamó a Anthropic. La corrida real y la elección de modelos esperan la clave de evaluaciones y tu aprobación del gasto. Nada de B12 se ha desplegado todavía. Los pasos tuyos están en docs/PENDIENTES_DE_RICARDO.md

### B13. Inglés médico (D-135)
- Hecho. Casos de lectura en inglés con su fuente y licencia a la vista, práctica aparte en Simular, parte en inglés del examen completo (30 de 280 y la misma proporción en los cortos), estados calibrando, convertidor y migración del Sheet con las columnas de fuente, editor del médico con la tarjeta Fuente del texto, contador de inglés en el Banco del admin, mazo de vocabulario con su fuente y scripts para armar el vocabulario de MedlinePlus y preparar textos con licencia. Sin contenido médico hecho por IA
- Revisión independiente con 13 hallazgos (1 alto, 5 medios y 7 bajos), todos corregidos con su prueba. El alto era que las tarjetas automáticas de Mis errores copiaban el texto completo de un caso de inglés sin su fuente
- Evidencia. Typecheck de las cuatro configuraciones, lint y formato limpios. Vitest con 5,062 pruebas. SQL en 30 suites, con la fuente del texto igual en TypeScript y en SQL sobre 89,035 referencias. Plan de despliegue b13 y orden b11, b12 y b13 probados contra la API falsa. E2e de inglés, banco, examen, Progreso, Repasar, mazos y médico en teléfono, computadora y nube (30 y 40 pasaron después de las correcciones, y 126 antes de ellas). JS inicial de 290.2 KB de 300
- Capturas en docs/screenshots/v3/b13 (86), tomadas antes de las correcciones de la revisión, que solo cambiaron textos de los estados sin casos
- Todo es contenido simulado con la marca [Prueba]. Faltan los casos de lectura, que escriben los médicos, y el mazo de vocabulario, que espera la red abierta a MedlinePlus. La bandera medicalEnglish queda apagada en producción. Los pasos tuyos están en docs/PENDIENTES_DE_RICARDO.md

### B14. Datos y modelo del alumno (D-136)
- Hecho. Calibración nocturna en GitHub Actions con los motores puros de la app (Rasch con enlace de escala, Elo de apoyo, distractores, variantes, validación de la fatiga, acuerdo de etiquetado y comparación), tres migraciones (20261028000001 a 20261028000003) con sus lecturas, workflow calibration.yml y autotest de 25 metas en cada push. Sincronización entre dispositivos de ajustes, permisos y Mis errores desde la bitácora. Catálogo calibrado con dificultad efectiva. Modo adaptativo en Simular. Un solo modelo del alumno (src/engines/studentModel.ts) que leen Progreso, Inicio, Simular y el Tutor. Tarjeta Cómo vas frente a otros, pantalla Calibración del admin, ajustes del modelo en Plataforma, historial de Acuerdo y marcas de la noche en Reportes. FSRS de fábrica vigilado por prueba. Nombre nuevo del permiso, Mejora con tus datos sin nombre
- Revisión independiente con 17 hallazgos (ninguno alto, 4 medios o medio-bajos y 13 bajos). 13 corregidos o aceptados por escrito con su prueba, 3 sin construir con el camino trazado y 1 que es tu decisión (el permiso dado con la pista corta)
- Evidencia. Typecheck de las cuatro configuraciones, lint y formato limpios. Vitest con 5,722 pruebas en 534 archivos. SQL en 32 suites más la prueba de concurrencia. Autotest de la calibración 25 de 25 metas (Rasch 0.981, Rasch con datos ralos 1.013 y Elo 0.962 contra la verdad). Plan de despliegue b14, y b11 lleva sus tres migraciones. Orden b11, b12, b13 y b14 probado contra la API falsa. E2e de modelo, comparación, calibración del admin, adaptativo y dos dispositivos en teléfono, computadora y nube (374 de 378 en la corrida amplia, la falla era de tiempo y pasa sola). JS inicial de 294.2 KB de 300
- Capturas en docs/screenshots/v3/b14 (84)
- Nada de B14 se ha desplegado ni corrido contra el Supabase real. La calibración queda apagada (enabled en false) y en solo reporte. Los pasos tuyos están en docs/PENDIENTES_DE_RICARDO.md, sobre todo el secreto SUPABASE_CALIBRATION_KEY de GitHub y la decisión del permiso antes de prender la calibración
- Arreglo de paso. Tres pruebas de Simular fallaban en main desde el 21 de octubre porque un doble de prueba (wireQuota) traía el día y su fin escritos a mano. Ahora salen del reloj

### B15. Analítica, errores, recordatorios y recorrido (D-137)
- Hecho. Permiso Medición de uso y analítica propia con PostHog (sin permiso no sale nada), errores con Sentry en el navegador y en las funciones (limpios de datos personales), correos con Resend y un interruptor general, recordatorio diario de repaso con baja de un clic y su página pública, ajustes del repaso con la hora y los días, y recorrido guiado de ocho pasos con Saltar introducción. Borrar mis datos y Exportar mis datos cubren lo nuevo. Plan de despliegue b15 (cuatro migraciones, trece funciones). Todo apagado hasta que pongas las llaves
- Revisión independiente con 10 hallazgos (ninguno alto), todos atendidos con su prueba. Los medios eran de privacidad (el permiso de una cuenta aplicado a la siguiente en un cambio directo, la limpieza de correos con acentos y una prueba de SQL que no habría detectado un filtro faltante)
- Evidencia. Typecheck de las cuatro configuraciones, lint y formato limpios, npm audit sin vulnerabilidades altas. Vitest completo, SQL en 35 bloques, autotest de la calibración 25 de 25. Playwright con más de 270 pruebas relacionadas en teléfono, computadora y nube, y 80 de 80 y 129 de 129 después de las correcciones. JS inicial de 290.4 KB sin nube y 291.7 KB con nube, de 300
- Capturas en docs/screenshots/v3/b15 (114)
- Nada de B15 se ha desplegado ni probado contra PostHog, Sentry o Resend reales. Los pasos tuyos (cuentas, llaves y DNS) están en docs/PENDIENTES_DE_RICARDO.md, B15.1 a B15.17

### B17. Publicación (D-138)
- Hecho y apagado. Despliegue a Cloudflare Pages desde GitHub Actions con carga directa (sin la variable CLOUDFLARE_DEPLOY termina en verde), cabeceras reales con la política de seguridad, robots, sitemap y security.txt, prueba de humo sin llaves, aviso de 14 días y sitio de mudanza para la demo de GitHub Pages, orígenes por secreto, llaves nuevas de Supabase con respaldo a las viejas, plan de despliegue b17 (13 funciones, 2 secretos), Apple Pay y Google Pay en Suscripción detrás de una bandera apagada, y portada lista para los textos de la agencia con reglas automáticas. Aviso de privacidad 2026-10-22 en borrador
- Revisión independiente con 11 hallazgos (ninguno alto), todos atendidos con su prueba
- Evidencia. Typecheck de las cuatro configuraciones, lint y formato limpios, npm audit sin vulnerabilidades altas. Vitest con 7,061 pruebas, prueba de humo 9 de 9, 58 mutaciones de la revisión con 51 atrapadas (las que no, eran equivalentes o ya tienen prueba). Playwright de portada, mudanza, billeteras, pagos, privacidad y recorrido en teléfono, computadora y nube. JS inicial de 291.4 KB sin nube y 291.8 KB en producción. Capturas en docs/screenshots/v3/b17 (60)
- Nada se ha desplegado ni probado con cuentas reales (Cloudflare, dominio, Resend, Supabase de pago, Stripe real, Apple y Google). Los pasos tuyos, B17.1 a B17.22, están en docs/PENDIENTES_DE_RICARDO.md. Por confirmar con cuentas reales, que wrangler suba la carpeta .well-known y que el proyecto se cree sin redirección a Workers, la política con el Stripe.js real y checkout.session.completed con ui_mode elements, la hoja de Apple Pay con prueba gratis (total de hoy en 0), que Auth admin acepte la llave secreta nueva solo en apikey y los menús de Email Routing

### B18. Primeros alumnos (D-139)
- Hecho y apagado. Encuesta de los primeros días dentro de la app (siete preguntas cerradas y un comentario opcional a los 7 días, con franja Contestar, Ahora no y No quiero contestarla, pantalla 41 en /encuesta, borrador en el dispositivo), tabla privada survey_responses que solo se agrega, cuatro funciones del alumno y dos del equipo sin correo, nombre, cuenta ni fecha, tarjeta Encuesta de los primeros días en Usuarios con interruptor, conteos, lista y CSV, botón Copiar mensaje de invitación, tres eventos de analítica solo con permiso, la encuesta dentro de Exportar mis datos, Borrar mi respuesta en Configuración, Privacidad, aviso de privacidad 2026-10-22b y el plan de despliegue b18 (dos migraciones). La guía para ti está en docs/PRIMEROS_ALUMNOS.md
- Revisión independiente con 10 hallazgos (ninguno alto, 3 medios y 7 bajos), todos atendidos con su prueba. El principal era que los días de la cuenta ligaban cada respuesta con quien se dio de alta ese día en Usuarios, así que el equipo ya no los ve
- Evidencia. Typecheck de las cuatro configuraciones, lint y formato limpios, npm audit sin vulnerabilidades altas. Vitest con 7,314 pruebas, SQL en 36 bloques con la encuesta de S0 a S7 y 48 casos de comentarios en SQL y en Vitest, 60 de 60 pruebas e2e de nube de la encuesta con axe en claro y oscuro y a 320 px, 26 mutaciones en total y todas atrapadas. JS inicial de 292.0 KB, de 300. Capturas en docs/screenshots/v3/b18 (48)
- Nada de B18 se ha aplicado a Supabase ni probado con personas reales. Tus pasos, B18.1 a B18.12 (aplicar el plan b18, probar con 0 días en una cuenta tuya, prender la encuesta justo antes de invitar, invitar a los 5 y mandar el aviso al abogado), están en docs/PENDIENTES_DE_RICARDO.md
- Regla que importa. Que la sesión no lea los comentarios es una regla de conducta y no un control técnico (D-139). A la sesión solo le pasas los conteos de la tarjeta y tu lista de hallazgos, nunca sus comentarios
- Resumen de grupo que se llena al terminar la prueba, sin nombres, correos, comentarios ni códigos. Invitados 5, con cuenta N, dieron Medición de uso N, contestaron N. Repasar y Simular según la encuesta y según la analítica. Medianas de claridad, facilidad y utilidad con 3 o más respuestas. Lo que frenó por conteo. Recomendarían sí N, tal vez N, no N. Hallazgos numerados que escribes tú, cada uno con su decisión (antes de abrir, después o descartar)

### Estado de las ramas en paralelo (2026-10-15, 05:40 UTC)
- Cada bloque se construye en un worktree fuera del repo (/home/user/wt) y se une a la rama de trabajo ccr-60b5d3a7-f40uky al cerrar, con un PR a main por bloque
- B3 a B6 fusionados en main (PR 42, 43 y 44)
- B7 fusionado en main (PR 48), con sus migraciones aplicadas al proyecto
- B8 fusionado en main (PR 49), con sus dos migraciones aplicadas al proyecto y verificadas por huella antes de fusionar
- La paleta con más color (PR 47 de otra herramienta, D-128) fusionada en main (PR 51), con los hallazgos de su revisión corregidos. El PR 50 de otra sesión se rehízo sin la paleta y se fusionó el 2026-10-15 por decisión de Ricardo, con las imágenes de marca de Gemini (B17) y sus borradores legales (B16), que B16 deja por debajo de su versión. Los PR 45 y 46 se cerraron y su contenido entró en B16 y B17
- B9 fusionado en main (PR 52). Su migración 20261020000001 se aplicó al proyecto y se verificó por huella antes de fusionar. La función admin-reset-mfa se publica con B10, porque ahí deja de depender del módulo grande de pagos, y nadie la usa hasta que prendas el segundo factor
- B10 fusionado en main (PR 53). Sus tres migraciones y cinco funciones se aplicaron al proyecto antes de fusionar y se verificaron por huella. Lo que falta subir espera el token de Supabase
- B16 unido con lo de Gemini para B17 y con B11 ya en main. Su PR sigue al de B11
- B11, B16 y la herramienta de despliegue ya están en main. B12 (IA real) ya está en main, B13 (inglés médico) también, y B14 (modelo del alumno) y B15 (analítica y recorrido) también y B17 (publicación) está en su PR. Siguen B18 y B19. Los despliegues de B11 a B15 y B17 a Supabase esperan la autorización escrita de Ricardo
- Los diseños de B10 a B15, B17 y B18 están en /home/user/wt/plans
- Los subagentes se detuvieron varias veces por el límite de uso de la cuenta y se reanudaron con su contexto

### Preguntas para Ricardo
- B4. Los temas de los mazos de Paco salen de la ruta de sus etiquetas (rama, materia y tema), porque las claves branch y topic de las notas solo llegan a la subespecialidad y no dan tu ejemplo de Reumatología con Artritis reumatoide. Se muestran tres niveles y no el cuarto ni el quinto (por ejemplo Diarrea, Agentes, Salmonella). Si quieres más niveles es un cambio chico
- B4. La tabla de nombres legibles de los mazos de Paco necesita la revisión de un médico. La lista completa, con las elecciones que piden ojo, está en docs/revisiones/b4-nombres-de-temas.md
- B5. Los eventos viejos con Otra razón quedan sin motivo, porque no dicen cuál de los siete aplica. Si prefieres que cuenten como Conocimiento es una línea. Las preguntas que quedaron en blanco en el examen no piden motivo por ahora (lo típico ahí sería Tiempo)
- B7. Decidí que si el referido recibe el reembolso completo de su primer cobro, quien lo invitó pierde el mes desde ese momento, porque un cobro devuelto no es un pago verificado. También se rechazan los referidos en círculo (dos alumnos que se invitan entre sí). Si prefieres esperar a que pase la garantía de 7 días antes de dar el mes, es un cambio chico
- B7. El resumen semanal cubre la semana en curso desde el lunes, como la tabla de Party, así que el lunes muestra un solo día. La otra opción son los últimos 7 días
- B2. Quedaron con color las fases del Pomodoro (enfoque en el color de acción y descanso en un tono de rama) y el contador de Nuevas en Repasar. Si los quieres neutros, solo cambian sus clases
- El PR 34 (rama claude/serene-lovelace-ckuetk, de otra sesión tuya del mismo 2026-10-12, antes de que se escribiera el plan) cambia Inicio. Carga de repaso de los próximos 7 días en lugar de la gráfica por mes, título Tu calendario y 0.8 cm de separación en lugar de los 1.25rem de D-117. No está en el plan y usa el número D-118, que el plan ya le dio al plan pagado único. Su CI está en verde. B2 arrancó sin él, porque el rediseño toca los mismos archivos de Inicio y fusionarlo sin tu respuesta habría mezclado dos criterios de separación. Sigue abierto. Si lo quieres, dilo y lo adapto a los tokens nuevos con el número de decisión que siga; si no, lo cierro
- El repo ya está conectado a Cloudflare Pages (proyecto enarm-prototipo) y publica una vista previa por PR. B17 lo aprovecha. Falta saber el dominio
- B8. ¿Dejamos abierto en Gratis un mazo de muestra del catálogo? ¿Comparte tu semana sigue abierta en Gratis (hoy sí)? ¿Ocultamos de la tabla de Party a quien baja a Gratis (hoy lo siguen viendo hasta que salga)? ¿Médicos y admins sin plan entran a Party (hoy no, el rol no cuenta)? ¿Apuntes en Gratis deja ver y borrar los apuntes viejos (hoy se guardan y sus tarjetas siguen en Repasar)?
- Paleta. En oscuro hay tres pares de ramas de tono parecido (Ginecología y Medicina familiar, Cirugía y Urgencias, Medicina interna y Pediatría). El nombre siempre va al lado, pero si quieres los separamos más. Se ven en docs/screenshots/v3/paleta
- B9. La lista de especialidades de Tus datos no se revisó contra una fuente oficial. Una lista pública trae 27, sin Urología y con Medicina de la Actividad Física y Deportiva en lugar de Medicina Deportiva. ¿La revisas tú o tomamos esa?
- B4 y B5. Revisé la versión que se revirtió. Todo lo que pide el plan ya estaba en la que se quedó y se rescataron tres detalles chicos (el aviso de tarjeta ya creada en la revisión del examen, el atajo X que dice seleccionar y dos pruebas que fallaban en Windows). Quedan a tu gusto, y cada uno es un cambio chico. Un número junto a cada tema de los mazos. Un total global de motivos de error en Progreso, además del reparto por rama. Una marca propia del alumno como la bandera de Anki, porque hoy Marcadas son las tarjetas con señal de la IA. Elegir temas dentro de cada mazo en Repasar (hoy se eligen mazo y subespecialidad). Pasar al documento de revisión médica las 22 diferencias de nombres de temas de la otra versión como alternativas
- B12. Decisiones con la opción recomendada ya tomada, que esperan tu visto bueno. Tope de 0.30 dólares por alumno al día (10.6), mínimos de textos para abrir un motor en la compuerta, 60 en hipótesis y tarjetas, 40 en consejos y 30 en informes y reestructuradas (cámbialos antes de ver resultados), compuerta atada al modelo y al prompt con una auditoría corta de 60 textos por cambio (10.12), dos espacios de trabajo en Anthropic, producción y evaluaciones (10.21), qué hacer si ningún modelo pasa en tarjetas (10.23), el pago de la auditoría a los médicos (10.24) y permitir api.openai.com en la red de la sesión (10.25)
- B13. Decisiones con la opción recomendada ya tomada, que esperan tu visto bueno. La pregunta y las opciones de la parte en inglés van en inglés y las explicaciones en español (8.2, confírmalo con la convocatoria vigente), 90 segundos por reactivo de inglés (8.3), el inglés mezclado por casos y no al final (8.4), las licencias aceptadas con tu abogado (8.8), si agregamos Falso cognado a tu lista de sesgos (8.9), el vocabulario en el catálogo de pago con vista previa en Gratis y no completo (8.16), la meta propia de 30 reactivos de inglés (8.17) y dar prioridad a resúmenes CC BY de PubMed Central (8.19)
- B14. Decisiones con la opción recomendada ya tomada, que esperan tu visto bueno. El nombre del permiso, Mejora con tus datos sin nombre, porque los datos son seudónimos y no anónimos (10.6, con tu abogado), pedir de nuevo el permiso a quien lo dio con el texto corto (10.5, con tu abogado), que quien no da el permiso también vea su percentil calculado en su navegador (10.7, con tu abogado), comparación y modo adaptativo abiertos también en Gratis (10.10 y 10.15), un examen en curso no pasa a otro dispositivo (10.18), los textos de la IA no se sincronizan entre dispositivos (10.19), la hora de la corrida a las 4 con 23 de la mañana en Mérida (10.24), no encolar de noche las reestructuradas de B12 (10.30), un correo al día de distractores por médico (10.31), el autotest de la calibración como trabajo requerido de fusión (cuesta 3 o 4 minutos por push) y la llave dedicada como secreto del repositorio y no de un environment (10.2)
- B14. Hoy un permiso de mejora dado con la pista corta cuenta igual que uno dado con el texto nuevo, porque no se subió la versión del aviso. La opción recomendada es pedir que se confirme otra vez y subir entonces PRIVACY_NOTICE_VERSION y minNoticeVersion. Prender la calibración espera tu respuesta y la de tu abogado
- B14. Hallazgo sin resolver. Progreso y el Tutor en un dispositivo nuevo con el banco en la nube dicen Exactitud sin dato hasta que se abren las preguntas, porque necesitan el cuerpo de cada una. Se propone que useAnsweredBank use la fila del catálogo (rama, tema y dificultad) como respaldo. Bajar los cuerpos en bloque gastaría el tope diario de Gratis. Queda sin hacer
- B14. Volver a entrar con el enlace del correo en un navegador que ya tenía sesión deja un segundo en que se ve el perfil de antes. Conviene que alguien revise src/app/cloud.tsx y device.ts antes de abrir a alumnos reales
- B15. Decisiones con la opción recomendada ya tomada, que esperan tu visto bueno. Resend empieza en el plan gratis (3,000 correos al mes, alcanza para unos 80 alumnos con recordatorio diario) y pasa a Pro (20 dólares al mes) antes de abrir el registro. Una sola versión del aviso de privacidad para B15 y B16, la 2026-10-21, que hace aceptarlo otra vez a quien ya lo aceptó (con tu abogado). Que los reportes de fallas sin el permiso de mejora sigan sin salir (mandarlos limpios sería un interés legítimo que decide el abogado). Que el aviso diga la ventana de quien retira Medición de uso sin conexión y no vuelve a abrir la app (recomendado que no, el efecto son solo eventos de dinero seudónimos). Que el recorrido no lo vean admin ni dueño. El texto de la bienvenida dice siete paradas y el contador Paso 1 de 8 (recomendado dejarlo)
- B15. Antes de prender cada cosa. Confirmar en sentry.io la retención de los reportes (el aviso dice 30 días), mandar un evento de prueba a PostHog con la cuenta real para confirmar que descarta la IP y acepta el envío por lotes, y poner SENTRY_AUTH_TOKEN, SENTRY_ORG y SENTRY_PROJECT en GitHub solo cuando exista el build de producción en Cloudflare (B17)
- B17. Decisiones con la opción recomendada ya tomada, que esperan tu visto bueno. Dos frases de la portada cambiadas por no tener respaldo, FSRS ya no es el algoritmo más preciso sino un algoritmo moderno de repaso espaciado, y el contenido médico generado por IA queda como borrador marcado hasta que un médico lo aprueba (con tu abogado). El título de esa tarjeta, Contenido con médicos detrás, sugiere más que su texto y conviene cambiarlo cuando llegue el texto de la agencia. Dominio sin www y proyecto nuevo studiare en Cloudflare Pages y no en Workers. Billeteras construidas y apagadas, y sin campo de código de descuento. Llaves nuevas de Supabase dentro de B17. Buzones de privacidad y soporte con reenvío de Cloudflare a tu Gmail al principio. Aviso de privacidad con Cloudflare, GitHub y Stripe.js como encargados (seis preguntas para el abogado en docs/legal/CAMBIOS-B17.md). Aviso de 14 días y sitio de mudanza por 30 días. Dejar /privacidad y /terminos fuera del sitemap. Las capturas de instalación con Versión de demostración quedan fuera de producción. La opción de Resend gratis al principio y Pro antes de abrir el registro
- B17. Supabase de pago antes de invitar a los 5 aspirantes es un gasto (11.16), lo decides tú. La consulta de solo lectura de cuántos alumnos hay antes de mudar el dominio toca producción, así que espera tu frase
- B17. La frase Gratis para empezar. Sin tarjeta. de la portada hay que revisarla cuando se prenda la prueba gratis, que sí pide tarjeta
- B18. Decisiones con la opción recomendada ya tomada, que esperan tu visto bueno. La encuesta no es anónima, es con un código, y los comentarios los lees solo tú (8.5, con tu abogado). Borrar mis datos no borra la respuesta de la encuesta y Eliminar mi cuenta sí (8.4, con tu abogado). Cerrar sesión borra la elección de No quiero contestarla y Ahora no en ese navegador, así que la franja puede volver a salir una vez más, y la alternativa es dejarla hasta Borrar mis datos o Eliminar mi cuenta, un cambio de una línea. Los 7 días de espera se prueban antes con 0 días en una cuenta tuya
- B18. El aviso de privacidad sube a la versión 2026-10-22b y hace aceptarlo otra vez a quien ya aceptó el de B17, con la pregunta para el abogado de quién tiene acceso de administración a la base y podría leer los comentarios (docs/legal/CAMBIOS-B18.md)
- B18. Supabase de pago con copias antes de invitar a los 5 es un gasto, lo decides tú. Con el correo de fábrica de Supabase los códigos de acceso no llegan a los aspirantes, así que primero deben estar Resend como SMTP o Entrar con Google (B17). Si solo 2 de los 5 dan el permiso de analítica no se insiste, y el resumen lo dice

## Fase L. Primer pago real en modo prueba y un solo plan pagado (D-118)

Sesión del 2026-10-11. Este bloque quedó a medias porque se acababa el límite semanal de Ricardo. Lo de abajo dice qué está hecho y qué sigue.

### Hecho
- Diagnóstico con los registros de Supabase. STRIPE_PRICE_ANNUAL y STRIPE_PRICE_FOUNDER tenían el ID del producto (prod_) y no el del precio. Ricardo los cambió y create-checkout abrió el pago
- El webhook rechazaba los avisos por firma inválida. Ricardo volvió a copiar el secreto de firma del endpoint y reenvió los eventos. Desde las 19.03 UTC responde 200 y el pago quedó en la base (pago, suscripción y cliente de Stripe ligados)
- En la prueba, la misma cuenta pagó el Anual (1,499) y después el Fundador (79). Quedaron dos suscripciones en Stripe y una sola fila en la base, mezclada (plan founder con la fecha del anual)
- Corrección programada y desplegada (commit c5fc502). create-checkout responde 409 already_subscribed si ya hay un plan pagado vigente, con la regla de user_plan. La pantalla Suscripción no ofrece otro plan a quien paga. El mes por referido sí deja pagar. npm run check pasa con 2,689 pruebas
- create-checkout desplegada en el proyecto real como versión 15. El webhook y el portal no se volvieron a desplegar a propósito, porque su código no cambió desde la Fase J salvo los precios de Mercado Pago, que está oculto

### Dónde se quedó
- La versión 15 arranca. Un POST con la llave anónima respondió 401 unauthorized desde el propio código. Falta verla bloquear con una cuenta real, que Ricardo intente comprar otro plan con su cuenta de prueba antes de limpiarla y vea el aviso de plan vigente
- Falta limpiar la cuenta de prueba en Stripe. Ricardo debe cancelar las dos suscripciones de su cliente de prueba con Cancel subscription, Immediately y reembolso del último pago. Con los avisos de Stripe la base queda en Gratis sola, sin editar filas a mano. Después verificar en payment_webhook_events, payments y subscriptions
- Desde este entorno no se puede llamar a Stripe (api.stripe.com y mcp.stripe.com bloqueados por la red)

### Pendiente para antes de lanzar
- Borrar los datos de prueba de subscriptions, payments y billing_customers. El conteo del cupo Fundador cuenta toda fila con plan founder, también las canceladas, así que una prueba ocupa un lugar
- Decidir con Ricardo si un Fundador que cancela conserva su lugar
- Cambiar de plan desde el portal todavía no se refleja en la plataforma. Hoy el alumno cancela y contrata el otro plan al terminar su periodo

## Fase K. Entrar desde otro dispositivo y precios nuevos (D-114 y D-115)

Nace de que Ricardo no pudo abrir la página de pago ni en su teléfono ni en su computadora, de que confirmar el correo en un dispositivo dejaba al otro sin sesión y de su cambio de precios del 2026-10-11.

### Bloques
- [x] K1. create-checkout registra el motivo de todo pago que no abre, sin llaves. Con eso se encontró la causa del rechazo, un ID de producto en STRIPE_PRICE_FOUNDER. El servidor ahora lo detecta antes de llamar a Stripe. Versión 10 desplegada en el proyecto real
- [x] K2. Suscripción sin ningún pago, ni el simulado, cuando la nube está configurada y el navegador no está conectado. Explica qué falta y deja pedir otro correo
- [x] K3. Entrar con el código del correo (verifyOtp con tipo email) al crear cuenta, en Ya tengo cuenta y en Suscripción, con pruebas de punta a punta del puente
- [x] K4. Precios 149 y 1,499, Fundador de 79 como promoción del mensual con el regular tachado, ahorro del anual de 16% y salida al precio regular si el cupo se llenó. Migración 20261015000001 aplicada al proyecto real
- [x] K5. Mercado Pago oculto hasta que exista su cuenta
- [ ] K6. Que Ricardo cree los precios nuevos en Stripe, agregue {{ .Token }} a las plantillas y haga un pago de prueba. Si Stripe vuelve a rechazar, leo el motivo en los registros

### Cierre de 15.1
- Paso 1. npm run check pasa. test:sql pasa con la suite nueva de precios
- Paso 2. e2e corrido con la app compilada
- Paso 3. Se revisó a mano el camino real de cuenta y pago contra el proyecto de Supabase (registros de las funciones, precios en platform_settings, versión de create-checkout)
- Paso 4. Este archivo, DECISIONES.md (D-114 y D-115), docs/SUPABASE.md, docs/STRIPE.md y docs/PENDIENTES_DE_RICARDO.md al día
- Paso 5. Commit, push y PR a main

## Fase J. Proyecto real de Supabase (D-113)

Nace de que Ricardo conectó su proyecto Studiare como conector y autorizó aplicar las migraciones 2 a 10. Todo lo hecho contra el proyecto real se hizo con ese conector, sin leer ni escribir ninguna llave secreta.

### Bloques
- [x] J1. Lectura del estado real. Solo estaba la primera migración, con 23 tablas y 2 usuarios, y ninguna función
- [x] J2. Migraciones 2 a 10 aplicadas en orden y por trozos. Lo que tiene delete o drop quedó en supabase/manual/ejecutar-en-sql-editor.sql porque el conector pide una confirmación humana que una sesión en la nube no puede dar
- [x] J3. Migración 11 (function_grants) con su prueba SQL. Cierra permisos que el chequeo de seguridad de Supabase marcó. Aplicada al proyecto real
- [x] J4. Despliegue de create-checkout, create-portal-session y payment-webhook-stripe, con comprobación de que arrancan
- [x] J5. Ricardo pegó el archivo manual y la comprobación dio true en las tres columnas
- [x] J6. Secretos de Stripe puestos por Ricardo. La función de Mercado Pago espera su cuenta y la app no la ofrece mientras tanto (D-114)

### Cierre de 15.1
- Paso 1. Las 11 suites SQL pasan en Postgres local, con la última migración y el archivo manual corridos dos veces. No hubo cambios de TypeScript
- Paso 2. No aplica e2e, no cambió la app
- Paso 3. Toca permisos y dinero, así que se revisó a mano cada función contra su migración antes de subirla. Se comprobó contra el proyecto real que los permisos quedaron como en las pruebas locales y que las funciones arrancan
- Paso 4. Este archivo, DECISIONES.md (D-113), docs/SUPABASE.md y docs/PENDIENTES_DE_RICARDO.md al día
- Paso 5. Commit, push y PR a main

## Fase I. Pendientes de programación sin Ricardo (D-110)

Nace de la instrucción de Ricardo de seguir con lo que quede pendiente de programación. Se tomaron de IDEAS.md los que no dependen de sus cuentas ni de sus decisiones. El banco en la nube no se tocó porque espera su respuesta, ver docs/BANCO_EN_LA_NUBE.md.

### Bloques
- [x] I1. Practicar de nuevo lo fallado en un examen. Tarjeta en los resultados que abre una práctica con las preguntas falladas, respetando el límite diario del plan Gratis. startPracticeWithQuestions en src/features/simulator/practiceStart.ts, con pruebas unitarias y en el e2e del examen
- [x] I2. Aviso al ganar una insignia. Franja con celebración, enlace a Logros y cierre solo, que recuerda en el navegador qué niveles ya vio. La lógica de qué es nuevo es pura y vive en src/engines/rewards.ts con prueba de propiedades. El confeti ya no falla cuando el navegador no da lienzo
- [x] I3. Aviso de presupuesto de IA en la pantalla de costos del admin. Alerta si se llenó, aviso desde el 80%
- [x] I4. Prueba de punta a punta de apuntes sin el parpadeo que la hacía fallar una de cada cuatro veces, también en main

### Cierre de 15.1
- Paso 1. Typecheck, lint y 2,644 pruebas unitarias con cobertura de líneas de 86.8% pasan. Las 10 suites SQL no cambiaron. JavaScript inicial en 282.6 KB de 300, con el aviso de insignias cargado aparte
- Paso 2. e2e completo, 218 pruebas. En la última corrida completa pasaron 217 y falló la de apuntes por un parpadeo que ya existía en main, que se corrigió y pasa 14 de 14
- Paso 3. Los cambios son de cliente y no tocan permisos, dinero ni la base, así que no hubo revisión independiente
- Paso 4. Este archivo, docs/informe-de-pruebas.md, IDEAS.md y DECISIONES.md (D-110) al día
- Paso 5. Commit, push y PR a main

## Fase H. Usuarios reales, roles y auditoría funcional (D-108 y D-109)

Nace de dos peticiones de Ricardo del 2026-10-10. Preguntó cómo se define el tipo de cuenta de cada usuario, con los tres tipos que tiene en mente, y pidió una auditoría de todas las funcionalidades. La Fase G ya está en main (PR 26). Ricardo autorizó abrir y juntar los PR a main sin pedirle aprobación.

### Bloques
- [x] H1. Usuarios reales con la nube (D-108). Novena migración con admin_list_users, pantalla Usuarios que cambia sola entre la lista de la nube y la local, y cambio de rol con las reglas del servidor. Pruebas SQL (admin_users_test.sql), de cliente y de pantalla. docs/ROLES.md explica los cuatro roles y los planes
- [x] H2. Rol sin conexión y aviso de privacidad con versión (D-108). El rol no baja a alumno por perder la red, el puente reintenta con espera creciente y al volver la red, y una versión nueva del aviso se pide de nuevo y se registra la que de verdad se aceptó
- [x] H3. Auditoría por recorrido (D-109). tests/audit con el recorrido de 4 roles, 2 tamaños y 32 pantallas, los flujos con interrupciones y la prueba de nube caída. npm run audit:ui. Informe en docs/auditoria-2026-10-10
- [x] H4. Correcciones que salieron de la auditoría (D-109). Foco visible en Configuración, aviso de demostración como región con nombre, service worker que toma el control en la primera visita, práctica que se retoma al recargar y sesión que no se da por cerrada cuando el token vence sin red

### Cierre de 15.1
- Paso 1. Typecheck, lint y pruebas unitarias con cobertura pasan, 2,626 pruebas y 2 omitidas a propósito. Las 10 suites SQL pasan. Cobertura de líneas 86.7%
- Paso 2. Auditoría completa sin hallazgos, 10 recorridos y 10 flujos. e2e completo, ver docs/informe-de-pruebas.md
- Paso 3. La revisión independiente de la Fase G ya cubrió el proxy, los pagos y los errores. Los cambios de la Fase H son cliente y una migración con pruebas SQL propias
- Paso 4. Este archivo, docs/informe-de-pruebas.md, docs/real-vs-simulado.md, DECISIONES.md (D-108 y D-109) y docs/ROLES.md al día
- Paso 5. Commit, push y PR a main

### Pendiente con Ricardo
- Aplicar la novena migración de Supabase para que Usuarios muestre las cuentas reales
- Decidir si prefiere tres roles o cuatro. Hoy son cuatro porque el dueño y el admin son niveles distintos
- Lo demás sigue en docs/PENDIENTES_DE_RICARDO.md

## Fase G. Que la plataforma funcione de verdad (D-103 a D-107)

Nace de la petición de Ricardo del 2026-10-10, construir todo lo que haga falta y decirle qué necesito de él. Lo que depende de sus cuentas y llaves queda programado y probado con servidores falsos. Quedó en main con el PR 26.

### Bloques
- [x] G1. Proxy de IA alojado (D-103). Verifica la sesión de Supabase, exige plan de pago o rol médico o admin, y cuenta límites, presupuesto y bitácora en Postgres. Dockerfile, sexta migración y docs/IA_ALOJADA.md
- [x] G2. Aviso de privacidad y términos como páginas públicas (D-104). Un solo texto en src/i18n/legal.ts, exportable a docs/legal para el abogado
- [x] G3. Configuración del admin en el servidor (D-105). platform_settings, clave admin_overrides, guardada desde la pantalla 25, copiada al navegador al abrir y con aviso para recargar. Pruebas SQL (settings_test.sql), de cliente y del puente con la nube
- [x] G4. Portal de Stripe para cancelar y cambiar tarjeta, y reembolsos completos que quitan el plan (D-106). Séptima migración, función create-portal-session, pruebas SQL (billing_portal_test.sql), de las funciones y de la pantalla. Sin probar contra Stripe real
- [x] G5. HSTS en _headers y registro de errores del navegador sin datos personales y solo con el permiso de mejora anónima (D-107). Octava migración, pruebas SQL (client_errors_test.sql), del reporte, del permiso y de la tarjeta en la pantalla 25
- [x] G6. Diseño del banco en la nube (docs/BANCO_EN_LA_NUBE.md), conversión sin pérdida entre ULID y uuid (cloudIds) y lista de lo que falta de Ricardo (docs/PENDIENTES_DE_RICARDO.md)

### Cierre de 15.1
- Paso 1. Typecheck, lint y pruebas unitarias con cobertura pasan, 2,588 pruebas. Las 9 suites SQL pasan con la última migración corrida dos veces. npm audit sin vulnerabilidades y JavaScript inicial en 281.5 KB de 300
- Paso 2. e2e completo, 214 pasan, y capturas de aviso de privacidad, términos, configuración del admin y Suscripción en docs/screenshots/fase-g, en teléfono y escritorio, claro y oscuro
- Paso 3. Revisión independiente, abajo
- Paso 4. Este archivo, docs/informe-de-pruebas.md, docs/real-vs-simulado.md, docs/mapa-plan-maestro.md y DECISIONES.md (D-103 a D-107) al día
- Paso 5. Commit y push a main-y84jz2. No hay pull request porque no se pidió. Espera la aprobación de Ricardo

### Revisión independiente (15.1, paso 3)
- Un subagente que no escribió el código revisó G1 a G5 en solo lectura. Encontró 1 crítico, 4 importantes y 6 menores. Se verificó cada uno antes de actuar
- Crítico, corregido. /ai/%63onfig y /ai/%75sage se saltaban la regla de admin del proxy alojado y dejaban a un alumno de pago leer y cambiar la configuración y el presupuesto de IA. Ahora se decide con la ruta del enrutador y todo lo que no sea un POST a un motor pide ser admin. Hay pruebas que fallan con el código anterior
- Importantes, corregidos. Un aviso de pago tardío de un pago devuelto ya no reactiva el plan. Un reembolso de un cobro viejo ya no quita un mes vigente, y sin id de pago se elige el cobro por monto y hora. La base se niega a eliminar la cuenta con una suscripción de Stripe activa. La app ya no registra como aceptada una versión del aviso que el alumno no vio
- Menores, corregidos. Cancelar al final del periodo se avisa desde que se cancela. El alumno que vuelve a pagar usa su mismo cliente de Stripe. La lista de errores usa la huella como llave. La limpieza de datos personales de los errores ocurre también en la base. El aviso de privacidad lista el alojamiento del proxy de IA
- Menores, documentados y no corregidos. El presupuesto diario de IA es un tope blando bajo llamadas simultáneas y el proxy no limita peticiones con token falso, que se resuelve con un límite por IP en el alojamiento. Ver docs/IA_ALOJADA.md

## Fase F. Endurecer, documentar y dejar lista la demo (D-102)

Sigue la misma instrucción de Ricardo del 2026-10-08, ejecutar todos los pendientes sin preguntar. Cierra con la sección 15.1 y espera la aprobación de Ricardo.

### Bloques
- [x] F1. JavaScript inicial bajo 300 KB comprimidos. Pasó de 580 a unos 275 KB con las pantallas por ruta, el SDK de Supabase y la sincronización bajados aparte, y los textos del médico y de administración fuera del núcleo. scripts/bundle-budget.ts lo mide y tests/security/build-policy.test.ts lo vigila
- [x] F2. Política de seguridad de contenido en el build, en index.html y en _headers para Cloudflare Pages, con su prueba
- [x] F3. npm audit sin vulnerabilidades. concurrently 10.0.6, un override de uuid para exceljs y un trabajo aparte en el CI
- [x] F4. Pruebas de punta a punta de sin conexión (offline.spec.ts) y de rendimiento con 200 tarjetas y el procesador 4 veces más lento (perf.spec.ts)
- [x] F5. Revisión contra OWASP ASVS 5.0 en docs/asvs.md
- [x] F6. README.md con IA real y simulada, datos de demostración y prueba en el teléfono. DEMO.md con el guion de 10 minutos. docs/real-vs-simulado.md, docs/mapa-plan-maestro.md y docs/informe-de-pruebas.md
- [x] F7. Cierre según 15.1. check y e2e pasan, capturas en docs/screenshots/fase-e-f, revisión de un subagente independiente atendida y informe en docs/informe-de-pruebas.md
- [ ] F8. Aprobación de Ricardo. Publicar en Cloudflare Pages queda a su aprobación (D-017)

### Evidencia del cierre
- 2,400 pruebas unitarias y de integración pasan y 2 se omiten a propósito, en 242 archivos. 204 pruebas de punta a punta pasan, 102 en teléfono y 102 en escritorio. Las cinco suites de SQL pasan. npm audit sin vulnerabilidades. JavaScript inicial de 275.7 KB
- La revisión independiente no encontró nada crítico y sí seis puntos importantes, todos corregidos, ver D-101. Después de los arreglos corrieron otra vez las pruebas unitarias, las de SQL y 100 de punta a punta
- Desviación. Los textos del médico y de administración salieron del objeto t y cada pantalla los importa directo, para bajar el JavaScript inicial

### Bitácora
- Mover las pantallas a carga por ruta no rompió ninguna prueba unitaria. Lo que más pesaba en lo inicial era el SDK de Supabase, unos 55 KB comprimidos, y se bajó a un archivo aparte que solo se pide con la nube configurada
- La política de contenido encontró un hallazgo real en la primera corrida. Vite incrusta como data: las fuentes de menos de 4 KB y la política las bloqueaba. Ahora font-src las permite
- La prueba de sin conexión confirma que una pantalla que nunca se visitó abre sin red, porque el service worker guarda todos los archivos al instalarse
- Rendimiento con el procesador 4 veces más lento. Mediana de 90 ms por tarjeta, p95 de 147 ms y peor de 301 ms. Los umbrales de la prueba son 150, 350 y 800 ms para no fallar por carga del equipo

### Pendiente
- El margen del presupuesto es de unos 25 KB. Lo siguiente por ahorrar es partir el resto de los textos de la interfaz por área, quitar tailwind-merge y cargar zod solo donde hace falta
- Que Ricardo apruebe publicar en Cloudflare Pages y compre el dominio propio
- Una prueba de penetración externa antes de abrir a alumnos de pago

## Fase E. Panel del médico, reportes y privacidad (D-099)

Sigue la misma instrucción de Ricardo del 2026-10-08, ejecutar todos los pendientes sin preguntar. Las pantallas 18 a 22 del médico y la privacidad del alumno.

### Bloques
- [x] E1. Vocabulario sesgos o trampas y pantalla 19 de doble etiquetado con kappa. El alumno ve trampas hasta que haya 30 pares con dos etiquetas y kappa de 0.40 o más. El médico etiqueta a ciegas desde su cola y el admin ve el tablero
- [x] E2. Pantalla 18, editor de pregunta con versiones y estados. Cada guardado crea una versión nueva en borrador, las opciones conservan su ID estable, el médico edita solo lo asignado y primero etiqueta a ciegas si la pregunta está en la muestra
- [x] E3. Pantalla 21, reportes de contenido, del alumno al médico. Agrupados por pregunta con lo más grave primero, con versión anterior marcada y resolver, descartar o reabrir. El alumno no repite un reporte abierto
- [x] E4. Pantalla 20, cola de borradores de IA. Preguntas reestructuradas con el original al lado, que al aprobarse crean una variante fuera del examen hasta tener 200 exposiciones por distractor. Consejos por sesgo revisados por el médico, que el Tutor muestra sin la marca de borrador. Tarjetas de mazos públicos con aprobar y rechazar
- [x] E5. Pantalla 22, importador del banco desde CSV, Excel o JSON. Convertidor compartido con el script de Node, reporte de errores por fila, borradores sin duplicar con un ID por fila y guía en docs/bank-import.md
- [x] E6. Privacidad. Migración quinta que deja borrar datos y cuenta con la bitácora de solo agregar, borrado de la nube desde la app, sección Privacidad con los tres consentimientos y puntaje oficial voluntario (D-101)

## Fase D. Motores de IA y evaluaciones (D-098)

Ricardo pidió el 2026-10-08 ejecutar todos los pendientes del plan sin preguntar. No hay clave de IA en este entorno, así que todo corre en modo simulado y con un cliente falso del SDK. Con la clave de Ricardo se mide el costo y la latencia reales con npm run eval-ai y la bandera real.

### Bloques
- [x] B1. Núcleo de anclaje sin alias, contratos y guardas de los cinco motores, y respuestas fijas que las cumplen
- [x] B2. Ruta de IA del proxy con el SDK oficial, límites por alumno y por motor, presupuesto diario, filtro de datos, reintento con el motivo, bitácora de costo y prompts versionados
- [x] B3. Cliente de IA que vuelve a validar, tarjetas por la misma ruta con costo real, y análisis con IA en el Tutor con consentimiento, plan de pago, borrador y plantilla de respaldo
- [x] B4. 60 casos dorados y npm run eval-ai con la bandera de respuestas fijas o con el modelo real
- [x] B5. Pantallas de admin 23 costos de IA, 24 datos de demostración y 25 configuración
- [x] B6. Documentos y cierre (D-098)

### Bitácora
- Las metas de la sección 8.7 se cumplen en 100 % con las respuestas fijas. Esquema válido en el primer intento, anclaje y rechazo de lo que no se puede sostener
- La prueba entre el cliente y el proxy encontró un campo del costo de las fallas que el esquema del error no admitía. Los casos dorados encontraron un texto del que el generador simulado no sacaba tarjetas
- Los umbrales y los pesos del ENARM editados desde admin se guardan en el navegador y se aplican al recargar, con prueba de que un conjunto inválido no entra
- El tutor, que decía Próximamente en los planes, ya está. El examen completo sigue marcado

### Pendiente
- Que Ricardo agregue la clave en server/.env.local y corra npm run eval-ai con la bandera real, para el costo y la latencia verdaderos
- Revisar los prompts de server/prompts y pegar su prompt maestro de tarjetas
- Confirmar el segundo proveedor de IA y qué modelo prefiere por motor
- La cola de borradores del médico para las preguntas reestructuradas. Resuelta en la Fase E, pantalla 20 (D-099)

## Fase C2. Etapa 6, sincronización entre dispositivos (D-085 y D-095)

Ricardo pidió el 2026-10-08 ejecutar todos los pendientes del plan sin preguntar. No se aplicó ninguna migración en su proyecto de Supabase, queda la guía en docs/SUPABASE.md.

### Bloques
- [x] B1. Migración 20261008000002_sync.sql con la tabla de registros, las funciones de subida y el contador de la bitácora, y sus pruebas SQL contra Postgres local
- [x] B2. Motor puro de sincronización con la regla de la fecha más reciente, las marcas de agua y el control del reloj, con pruebas de propiedades de dos dispositivos
- [x] B3. Transporte con Supabase y en memoria, tabla syncState (base versión 7) y runSync por páginas con avance guardado
- [x] B4. Programador de la sincronización, puente con la nube, tarjeta de estado en Configuración y aviso de la copia en la nube al borrar
- [x] B5. Guía para aplicar la migración, D-095 y cierre

### Bitácora
- La simulación de dos dispositivos con operaciones al azar converge siempre, y rompiendo a propósito la regla de empate la prueba falla
- Las pruebas encontraron dos fallos de diseño que se corrigieron, un envío que no avanzaba cuando muchos registros comparten la misma hora y una bitácora que se reenviaba completa en cada sincronización
- Se agrega el uso de la tabla syncState en la base local y un caso de migración de la versión 6 a la 7 con datos
- El JavaScript inicial pasó de unos 495 a unos 500 KB comprimido, contra un presupuesto de 300 KB. Reducirlo con carga diferida por rutas sigue como pendiente de la Fase F
- La política de lectura de sync_records sube de 22 a 23 las políticas con la barrera del dispositivo único. La prueba SQL de cobertura y la guía ya lo dicen

### Pendiente
- Que Ricardo aplique la migración y la pruebe con dos navegadores, con la guía
- Borrar también la copia en la nube con Borrar mis datos. Resuelto en la Fase E, bloque E6 (D-101)
- Sincronizar sesiones de estudio, hallazgos y ajustes personales, en IDEAS.md

## Fase C2. Etapa 5, tarjetas con IA desde PDF y textos (D-085 y D-094)

Ricardo pidió el 2026-10-08 ejecutar todos los pendientes del plan sin preguntar. No hay clave de IA en este entorno, así que la etapa corre completa con el generador simulado y deja lista la entrada para el modelo real.

### Bloques
- [x] B1. Filtro de datos personales, lista cerrada de fuentes académicas y motor de generación con validador (puros)
- [x] B2. Lector de PDF con pdf.js en carga diferida y generador de IA con cuota por plan
- [x] B3. Guardado en borrador, señal de controversia con eventos de verificar o editar, y tarjeta en Mazos
- [x] B4. Señal en el repaso y en Explorar, pruebas unitarias, de pantalla y e2e con la app compilada

### Bitácora
- El validador descarta lo que no pasa y el alumno nunca lo ve. Se probó con propiedades que una cita inventada, una dosis que la cita no trae y una fuente fuera de la lista no llegan nunca a las propuestas
- La prueba e2e con la app compilada confirma que pdf.js y su worker funcionan en el build real, que un PDF sin texto muestra su mensaje y que el plan de pago genera, guarda, marca la controversia y la quita al verificar
- pdf.js y su worker (unos 1.7 MB) no entran al precache de la PWA. Tienen su propia caché al usarse
- El JavaScript inicial pasó de unos 480 a unos 495 KB comprimido por las pantallas nuevas, contra un presupuesto de 300 KB. Reducirlo con carga diferida por rutas sigue como pendiente de la Fase F
- Se agrega pdfjs-dist. El motor de simulación local no llama a ningún servicio
- Un cambio chico en la espera de las pruebas de pantalla (asyncUtilTimeout de 5 s) ya estaba desde la Etapa 3

### Pendiente
- La ruta /api/ai/flashcards del servidor y el modelo real, con la Fase D
- Reconocimiento de caracteres para PDF escaneados, en IDEAS.md
- Que Ricardo o un médico confirmen la lista de fuentes, la cuota diaria y el prompt maestro

## Fase C2. Etapa 4, importar y exportar (D-085 y D-093)

### Bloques
- [x] B1. Lectores con límites y rutas seguras. Paquetes .apkg de los dos formatos con sql.js y zstd, CSV, Excel y Word
- [x] B2. Guardar la importación como mazo privado con árbol de mazos, sin duplicar, y exportar a CSV con identificador por nota
- [x] B3. Worker del importador, tarjetas de Subir y Exportar en Mazos, caché propia del motor y la suscripción ya no dice Próximamente
- [x] B4. Fixtures generados por código, pruebas de lectores, de seguridad, de guardado y de pantalla, y e2e con la app compilada en teléfono y escritorio

### Bitácora
- Los fixtures se arman con código y no se guardan como binarios. Un .apkg viejo con sql.js, uno nuevo con un marco zstd de bloques sin comprimir, hojas de Excel, documentos de Word, y zips hechos para fallar con tamaños declarados falsos, rutas con .., bombas zstd con y sin tamaño declarado y un XML con entidad externa
- La prueba e2e con la app compilada confirma que el Worker y el motor de SQLite funcionan en el build real, con un .apkg viejo y uno nuevo
- El JavaScript inicial ya medía unos 464 KB comprimido antes de las Etapas 3 y 4 y ahora mide unos 480 KB, contra un presupuesto de 300 KB. El importador vive en su propio Worker y no suma al inicial, y lo que sumaron las dos etapas son sus pantallas. Reducirlo con carga diferida por rutas queda como pendiente de la Fase F
- Se agregan papaparse, read-excel-file, sql.js y fzstd, todas MIT y sin scripts de instalación. npm audit sin las dependencias de desarrollo da 0 vulnerabilidades

### Pendiente con Ricardo para seguir
- Aprobar las Etapas 2, 3 y 4 en la revisión
- Decidir si quiere imágenes y audios en las importaciones (IDEAS.md)

## Fase C2. Etapa 3, apuntes tipo RemNote (D-085 y D-092)

### Bloques
- [x] B1. Motor puro de apuntes (src/engines/outline.ts). Lee las marcas de una línea, arma el plan de tarjetas, convierte el árbol al documento del editor y de vuelta, y resuelve enlaces y vínculos de regreso
- [x] B2. Capa de datos. Apuntes con su tabla (la base sube a la versión 6), las notas guardan el apunte y la línea de donde salen y los casos de uso crean, guardan, renombran, mueven y borran apuntes sincronizando sus tarjetas sin perder el historial
- [x] B3. Editor con TipTap 3, pantalla de Apuntes como cuarta pestaña de Repasar, tarjetas del apunte al lado, enlaces y marcas rápidas, y autoguardado
- [x] B4. Cierre de la etapa según 15.1. Sin aprobación, por indicación de Ricardo del 2026-10-08 de seguir sin detenerse

### Bitácora
- Tres piezas en paralelo. El motor y la interfaz los escribí yo y la capa de datos la hizo un agente en su propia copia, que introdujo errores a propósito en su código para comprobar que sus pruebas los detectan (12 de 12 cazados)
- Las dos cartas de un mismo concepto no se repasan el mismo día, así que el apunte dice 4 tarjetas y Repasar muestra 3 hoy. El e2e lo verifica
- Las tarjetas que salen de un apunte ya no se pueden editar ni borrar desde el editor de mazos, solo desde el apunte, que las vuelve a escribir al sincronizar
- TipTap pesa bastante, así que el editor es una carga diferida y no entra al arranque
- El registro de pantallas pasa de 29 a 30

### Evidencia de cierre (15.1)
- npm run check limpio. Typecheck y lint sin errores y 1,588 pruebas unitarias pasan. En la corrida completa una prueba de seguridad que recorre dist se pasó de sus 5 segundos por la carga en paralelo, pasa sola en 8 segundos y ahora tiene un tope de 60
- e2e, 158 pasan en móvil y escritorio, con 3 flujos de apuntes nuevos. Escribir marcas y ver las tarjetas en Repasar, partir con Enter al inicio y volver a unir con Backspace comprobando en IndexedDB que la nota y su ID no cambian, y pegar varias líneas
- Capturas en docs/screenshots/fase-c2-etapa3, la lista de apuntes y un apunte con marcas, en teléfono y escritorio, claro y oscuro
- Revisión independiente con 14 hallazgos. Se corrigieron los 12 que afectan datos o uso, con pruebas nuevas, y los otros 2 quedaron documentados en D-092 (huecos sin número y un tiempo cuadrático que los topes del editor dejan en menos de 35 ms). Lo más grave era que Enter al inicio y Backspace en los bordes de una línea le quitaban el ID a la tarjeta y se perdía su historial, y que al pasar un tope el guardado rechazaba el apunte entero sin avisar
- Las pruebas en Playwright necesitan PW_CHROMIUM_PATH=/opt/pw-browsers/chromium en este entorno, porque el Playwright del proyecto espera otra versión del navegador

### Pendiente
- Siguen las etapas 4 a 6 sin pausas de aprobación, por indicación de Ricardo

## Fase C2. Etapa 2, carga diaria (D-085 y D-089)

### Bloques
- [x] B1. Base. Ajustes nuevos (sin límite de nuevas, temporizador, días fáciles), evento cards_rescheduled, umbrales de carga diaria en el PLAN y banderas de acceso por función
- [x] B2. Motores puros en paralelo. Atrasos (repartir, posponer, adelantar y deshacer), días fáciles dentro del programador, sugerencia de nuevas por día y perfil guía
- [x] B3. Repasar con tres contadores, temporizador opcional y flujo de sanguijuelas, con aviso en Repasar que lleva a Explorar
- [x] B4. Pantallas. Herramientas de atrasos con aviso de recuperación, panel de carga diaria dentro de los límites de hoy, ajustes de temporizador y días fáciles en Configuración y banderas de acceso con FeatureGate
- [x] B5. Cierre de la etapa según 15.1, con pruebas, capturas y revisión independiente. Falta la aprobación de Ricardo

### Bitácora
- Los días fáciles se fusionaron al programador y se corrigió su reparto. El domingo en mínimo mandaba todo al sábado y el pico subía hasta 1.7 veces. Con un desempate parejo por hash estable de la tarjeta se reparte entre sábado y lunes y el pico queda dentro de 1.4 veces en 8 semillas distintas
- Repartir, posponer y adelantar solo mueven la fecha de vencimiento y se guardan como eventos nuevos en lotes de 500 tarjetas. Deshacer es otro evento. Los resultados se ven aunque el bloque de herramientas esté plegado
- La sugerencia de nuevas por día se calcula con un botón porque en colecciones de 15,000 tarjetas tarda cerca de 0.8 segundos. Hasta tener 100 repasos medidos usa tiempos de referencia y lo dice con el aviso de calibrando
- Sin límite de nuevas conserva el número de antes. El planificador, al proponer bajar las nuevas, ahora apaga ese modo y recorta la propuesta al máximo que acepta el ajuste. Antes habría intentado guardar 50,000 y fallaba
- Las banderas de acceso quedan todas abiertas en todos los planes, a la espera de que Ricardo decida qué es de pago

### Evidencia de cierre (15.1)
- npm run check pasa. 1,453 pruebas de Vitest pasan y 2 se omiten, en 156 archivos. Typecheck, ESLint y Prettier limpios
- Playwright. 146 pruebas pasan, 73 en teléfono y 73 en escritorio, con las nuevas de carga diaria (contadores, temporizador que muestra la respuesta solo, atrasos repartidos y deshacer, perfil guía, sugerencia de nuevas y sin límite), todas con axe sin violaciones serias. Una prueba de práctica en escritorio falló una vez por carga de la máquina y pasó al repetirla, y dos esperas de la prueba nueva se arreglaron para que no dependan de la velocidad
- Capturas en docs/screenshots/fase-c2-etapa2, 24 imágenes. Ajustes de temporizador y días fáciles, límites de hoy con perfil guía y sugerencia, repaso con contadores y temporizador, aviso de recuperación con 45 atrasadas, herramientas de atrasos y el reparto ya hecho con su opción de deshacer, en teléfono y escritorio, claro y oscuro
- Revisión independiente por un subagente que no escribió el código. Sin hallazgos críticos ni altos y sin pérdida de datos en la bitácora. Reportó 4 medios y 9 bajos y se atendieron casi todos. Lo más importante. Las tarjetas aprendidas el mismo día tenían la misma semilla de días fáciles y se movían en bloque, así que ahora la semilla incluye el ID de la tarjeta. Con muchas nuevas sin límite la proyección tardaba segundos y ahora tarda milisegundos. Usar la sugerencia dejaba un borrador viejo en el campo de nuevas, el intervalo máximo del perfil guía se mostraba mal en Configuración, y repartir ponía atrasadas en un domingo marcado como casi sin repasos. El detalle está en D-089
- No se tocó SQL en esta etapa, así que test:sql no cambia

### Pendiente con Ricardo para seguir
- Aprobar la Etapa 2 para pasar a la Etapa 3, apuntes tipo RemNote
- Decidir qué funciones son gratis y cuáles de pago. Mientras tanto todo es gratis
- Dejar o poner el correo público que sale en el aviso de cambio de dispositivo (variable VITE_SUPPORT_EMAIL). Por ahora queda vacío y el aviso no muestra enlace
- Ejecutar en Supabase las dos migraciones del dispositivo único, 20261007000001_single_device.sql y 20261008000001_device_barrier.sql

## Fase C2. Etapa 1, organización (D-085)

### Bloques
- [x] B1. Modelo con mazo padre, fecha de modificación y marca de borrado. La base sube a la versión 5 y limpia las etiquetas con espacios. Los repositorios de mazos, notas y tarjetas ocultan lo borrado y dan listAll y getRaw para sincronizar
- [x] B2. Mazos de Paco en árbol (ENARM 2027, rama y materia) y etiquetas en ruta sin espacios, con migración para quien ya seguía mazos. Repasar elige por rama y no por cada materia
- [x] B3. Básica con tarjeta inversa y cloze anidado con analizador real de huecos, y editor de tres tipos que conserva lo escrito al cambiar de tipo
- [x] B4. Revisión de calidad y de duplicados dentro del editor, solo avisos y sugerencias
- [x] B5. Pantalla Explorar con filtros, búsqueda y acciones por lote, y árbol de mazos propios en Mazos
- [x] B6. Cierre de la etapa según 15.1, con pruebas, capturas y revisión independiente. Falta la aprobación de Ricardo

### Bitácora
- Etiquetas en ruta como motor puro en src/engines/tagPath.ts y árbol de mazos en src/engines/deckTree.ts, con sus pruebas. El tope de una etiqueta sube a 200 caracteres porque una ruta de cinco niveles de Paco pasaba de 80 y se cortaba
- Los mazos de Paco son 1 raíz, 3 ramas y 37 materias. Cada nota guarda su ruta original como una sola etiqueta y la materia es el segundo nivel. La prueba tests/content/preloaded-tree-migration.test.ts parte de la base plana de antes y comprueba que quedan las mismas 3,771 notas y las mismas tarjetas con sus IDs, que ninguna etiqueta tiene espacios y que cada nota cuelga de su rama
- Borrar un mazo, una nota o una tarjeta propia deja una marca con fecha. Una carta que se quita y se vuelve a poner conserva su ID y su historial
- Suspender y reanudar son eventos nuevos (cards_suspended y cards_unsuspended, hasta 500 tarjetas cada uno). Repasar, el Planeador y la carga futura no cuentan las suspendidas
- Explorar es la tercera pestaña de Repasar y Mazos, en /mazos/explorar. Búsqueda por palabras, frases y exclusiones, filtros por mazo, ruta de etiqueta, estado, tipo y origen con el conteo de cada opción, selección de página o de todas las que coinciden y acciones por lote. Lo precargado solo se suspende
- Los mazos propios se arman en árbol desde Mazos. Se crea un mazo dentro de otro y se reorganiza o renombra sin ciclos
- Tres agentes en paralelo hicieron los tipos de nota, el motor de calidad y la barrera del dispositivo único. Las ramas se integraron a mano y se resolvió el choque en manualDecks. Los dos motores de huecos (src/data/content/cloze.ts y src/engines/cardText.ts) son independientes porque un motor no puede importar de la capa de datos
- La prueba de migración de Paco tarda 90 segundos porque fake-indexeddb reordena sus índices al reemplazar 3,771 notas. En el navegador no pasa. Su límite sube a 300 segundos para que no falle cuando la máquina está ocupada

### Evidencia de cierre (15.1)
- npm run check pasa. 1,215 pruebas de Vitest pasan y 2 se omiten, en 138 archivos. Typecheck y ESLint limpios, y Prettier también
- Playwright. 142 pruebas pasan, 71 en teléfono y 71 en escritorio, con las nuevas de Explorar, del árbol de mazos y del editor con avisos, todas con axe sin violaciones serias
- test:sql pasa en Postgres local con las pruebas de permisos y las de la barrera del dispositivo único
- Capturas en docs/screenshots/fase-c2-etapa1, 16 imágenes. Explorar con la lista y con filtros, selección y una tarjeta abierta, el editor con avisos de calidad y los mazos propios en árbol, en teléfono y escritorio, claro y oscuro
- Revisión independiente por un subagente que no escribió el código. Sin hallazgos críticos ni pérdida de datos. Reportó 13 hallazgos y se corrigieron todos, con las pruebas que faltaban. El detalle está en D-088
- Dos pruebas flojas se arreglaron en el camino. La de migración de Paco tardaba 90 segundos en fake-indexeddb y su límite sube a 300. La del aviso de otro dispositivo sin sesión no esperaba a que cargara la portada

### Pendiente con Ricardo para seguir
- Aprobar la Etapa 1 para pasar a la Etapa 2, carga diaria
- Preguntas abiertas. Qué funciones son gratis y cuáles de pago (se propone gratis para mazos en árbol, etiquetas, Explorar y calidad). Si en Repasar prefiere que elegir un mazo propio traiga todos sus submazos, que es lo que hace ahora
- Bug anterior a esta etapa. Borrar una cuenta que ya tiene eventos falla en la base, porque el disparador de solo agregar de events bloquea el borrado en cascada. Afecta el derecho a cancelar la cuenta. Resuelto en la Fase E, bloque E6, con la quinta migración (D-101)

## Reunión del equipo del 2026-10-07 (D-087)

Cambios aplicables que salieron del acta de Gemini. Todo con pruebas unitarias y e2e.

### Bloques
- [x] 1. Repaso y simulador sin pregunta de confianza por defecto, con migración de la base a la versión 4
- [x] 2. Retroalimentación al final de la práctica, con la revisión de cada pregunta en el resumen y la opción de verla tras cada pregunta
- [x] 3. Teclado en práctica, examen y repaso, doble clic para responder y botón de responder pegado a las opciones
- [x] 4. Repasar y Mazos en una sola sección con dos pestañas
- [x] 5. Precios. Mensual 150, anual 1,200 y plan Fundador de 79 (confirmado) para los primeros 100 usuarios
- [x] 6. Banco de 4 a 10 opciones por pregunta y plantilla de Excel con npm run bank:template
- [x] 7. Un solo dispositivo activo por cuenta. El freno revisa desde el navegador y la barrera lo hace cumplir en la base de datos, con límite de 3 cambios en 24 horas. Son dos migraciones de SQL que Ricardo debe ejecutar

### Evidencia
- Vitest. 858 pruebas pasan y 2 se omiten antes de los últimos ajustes, más las de planes y pestañas. test:sql pasa con el bloque nuevo del dispositivo único
- Playwright. 136 pruebas, 68 por proyecto, con las de teclado y retroalimentación al final en teléfono y escritorio
- Dos fallas de las pruebas e2e se debieron a que la prueba seguía antes de que la siguiente pregunta cargara. Los ayudantes ahora esperan a la pregunta y a sus opciones

### Pendiente con Ricardo
- Confirmar el precio del anual, que sigue provisional en 1,200 pesos. El Fundador de 79 ya lo confirmó
- Ejecutar en el editor de SQL de Supabase, en este orden, supabase/migrations/20261007000001_single_device.sql y supabase/migrations/20261008000001_device_barrier.sql, con los pasos de docs/SUPABASE.md
- Poner en GitHub, en Variables, VITE_SUPPORT_EMAIL con el correo al que escribirá quien pase el límite de cambios, y volver a publicar. Sin ella el aviso no lleva enlace
- Abrir una vez en Excel la plantilla content-drafts/bank-plantilla/Studiare-banco-plantilla.xlsx, que se probó en LibreOffice

## Fase P. Plataforma real (D-060)

### Bloques
- [x] 1. Sistema de diseño premium (D-061 a D-067)
- [x] 2. Portada de venta, registro con correo, datos de cuenta y foto o avatar (D-068)
- [x] 3. Esquema de Supabase con permisos por fila y roles, probado en Postgres local (D-069)
- [x] 4. Usuarios con roles por nivel y asignaciones a médicos, banco del médico solo con lo asignado (D-070)
- [x] 5. Pagos con Stripe y Mercado Pago en modo prueba (D-096). Funciones, migración y pruebas listas. Falta un pago de prueba real con las llaves de Ricardo
- [x] 6. Plan del día (D-081), duelos y compartir logro (D-084), misiones, ligas e insignias en Logros (D-097)
- [x] 7. Progreso con estadísticas de técnica, Conócete (D-074), carga futura y dificultad (D-083)
- [x] 8. Subir mazos desde otras apps, CSV, Excel y Word (D-093)
- [x] 9. Sincronización con el servidor. Cuenta en la nube (D-075) y sincronización de mazos, apuntes, Inicio y bitácora (D-095). Falta subir el banco, que espera la revisión médica
- [x] 10. Plan Gratis aplicado en el servidor con permisos por fila (D-096)
- [x] 11. Referidos con mes gratis desde el servidor (D-096)

### Bitácora
- Bienvenida simple, un solo aviso de privacidad y sin cambio de rol (D-059). Análisis en docs/ANALISIS_PLATAFORMA.md y entrevista (D-060)
- Diseño premium, fuentes propias, apariencia personalizable y celebraciones (D-061)
- Encabezado con racha, nivel con barra y foto. Pomodoro en Repasar, opcional, con ajustes ahí mismo (D-062, D-063)
- Tiempo de estudio activo con aviso de estudio pausado tras 2.5 minutos (D-063)
- Tabla de niveles al tocar el nivel (D-063)
- Intervalo máximo del repaso de 30 días con compresión suave (D-064)
- Configuración aparte de Perfil, fondo personalizado con foto, sin cuenta regresiva y heatmap por meses (D-065). 318 pruebas pasan
- Seis ramas troncales con subespecialidades en Simular, Mazos y Progreso. Primera versión de Progreso. Títulos de nivel de R0 a Eminencia. Heatmap que crece mes con mes (D-066)
- Tope de 21 días sobre Bien con botones separados y multiplicador por botón (D-067)
- Portada de venta, cuenta con correo en tabla aparte, datos opcionales, 12 avatares médicos o foto propia (D-068). 322 pruebas pasan
- Esquema de Supabase con 12 pruebas de permisos en npm run test:sql y guía en docs/SUPABASE.md (D-069)
- Usuarios en /admin/usuarios con reglas de roles idénticas a Supabase y banco del médico (D-070). 326 pruebas pasan
- Marco compacto a todo lo ancho, nivel junto al título, Configuración en el riel y botones de guardar (D-071)
- Elegir qué repasar por modo, mazo, troncal y subespecialidad, y cambiar sin perder avance (D-072)
- Análisis docente del ENARM en docs/ANALISIS_DOCENTE_ENARM.md y protección del contenido al final (D-073)
- Conócete en Progreso con el motor de autoconocimiento, 19 lecturas en tres áreas más un foco por cada trampa detectada con acción concreta (D-074). 346 pruebas pasan
- Proyecto de Supabase creado por Ricardo. Cuenta en la nube con enlace al correo, rol desde el servidor y datos de cuenta sincronizados (D-075). 353 pruebas pasan
- Auditoría completa de la página con corrección de tarjetas nuevas por día (D-076)
- Banco grande de 1500 preguntas terminado en borrador (D-077). 250 por troncal con 10 opciones, todas validadas. Excel en content-drafts/bank1500/Studiare-banco-1500-borrador.xlsx y guía en content-drafts/bank1500/README.md. Falta la revisión médica y subirlo a Supabase con la segunda parte de la nube
- Compactación de pantallas terminada (D-078), en 6 bloques con capturas de antes y después en docs/screenshots/compactacion
  - [x] 1. Modo enfoque en pregunta, tarjeta y retroalimentación. Encabezado delgado y barra fija de acciones en el teléfono, dos columnas en computadora
  - [x] 2. Repasar y Simular con el botón de empezar arriba, ramas en acordeón y mazos, temas y límites plegados con resumen. En el teléfono Repasar pasó de 4613 a 844 px de alto y Simular de 4256 a 844
  - [x] 3. Progreso en una sola página. Cifras en una fila, tus 3 focos de la semana con atajo para practicar (el simulador abre con el tema o las negativas ya elegidos), lecturas de Conócete como filas que se abren y ramas que se abren a sus subespecialidades, con las que no tienen datos ocultas. En el teléfono pasó de 8362 a 2482 px de alto
  - [x] 4. Marco de pantallas. La explicación de cada pantalla pasa a un ícono de información, el aviso de demo queda en una línea delgada y es la única etiqueta de Datos simulados en los encabezados, Inicio y Perfil ya no repiten racha y nivel, Perfil sin el botón de Configuración duplicado y Agregar mazo dentro de la tarjeta de Repasar
  - [x] 5. Configuración en 4 secciones con pestañas, Estudio, Apariencia, Pomodoro y Cuenta y datos. Una sola barra de guardar por sección que aparece solo con cambios, el tema junto con la apariencia, retención, tope e intervalos por botón plegados en Opciones avanzadas, tamaño del texto como control segmentado y fuentes en cuadrícula de 2. En el teléfono pasó de 5283 px a secciones de 844 a 1244 px
  - [x] 6. Inicio y Mazos. En el teléfono racha y meta diaria van lado a lado y el heatmap ocupa todo el ancho, y Editar tablero pasa al encabezado. Cada mazo es una tarjeta compacta con sus temas plegados y Sube tu mazo y Crear mazo quedan en una sola tarjeta. Inicio pasó de 1422 a 1082 px de alto en el teléfono y Mazos de 1820 a 1376
- Pagos en modo prueba con Stripe y Mercado Pago, plan Gratis aplicado en el servidor y referidos con mes gratis (D-096). Tres funciones del servidor con firmas verificadas, migración 20261008000003 con 4 bloques de pruebas SQL y 51 pruebas de las funciones. La guía para Ricardo está en docs/SUPABASE.md
- Misiones, insignias y ligas en la pantalla Logros y tres widgets de Inicio (D-097). Motor puro con pruebas de propiedades y e2e con accesibilidad
- Siguiente. Orden acordado el 2026-10-06. 1) Poner al día las pruebas e2e y que el CI las corra. 2) Bloques 9 y 10 de la Fase C con planificador, examen completo con alarmas de tiempo, descarte de opciones y tipologías de reactivo (D-080), tutor sin IA, duelos, compartir logro, mazos a mano y los widgets de Inicio que faltan (hechos), y cerrar la fase con 15.1 (en curso, falta la aprobación de Ricardo). 3) Segunda parte de la nube con la bitácora, cuando Ricardo haya probado su cuenta y se haya hecho dueño. 4) Fase D con IA en modo simulado. 5) Pagos con Stripe y Mercado Pago cuando existan las cuentas. El banco y los mazos de Pediatría y Cirugía quedan en pausa

## Fase C. Pantallas del alumno (esqueleto funcionando)

Ricardo pidió ver tomar forma la interfaz completa antes de seguir con el banco. Inicio de sesión y pagos son simulados y locales según 3.2, sin contraseña, sin datos de tarjeta y sin cobro real.

### Bloques
- [x] 1. Bienvenida con perfil local, aviso de privacidad y consentimientos
- [x] 2. Inicio con widgets programables (heatmap, racha, nivel y XP, para hoy, cuenta regresiva, meta diaria, Party)
- [x] 3. Pomodoro configurable con sonido y notificaciones opcionales
- [x] 4. Perfil y ajustes completos, exportar y borrar datos
- [x] 5. Suscripción y checkout simulados con recibos marcados SIMULADO
- [x] 6. Mazos de Paco y repaso con FSRS, confianza y causa del error
- [x] 7. Simulador de práctica con pregunta, retroalimentación y resumen
- [x] 8. Party con grupos, código de invitación, tabla semanal y retos colectivos
- [x] 9. Progreso, planificador y examen completo. Planificador (D-081), examen con resultados y errores al repaso (D-082), carga futura y dificultad en Progreso (D-083)
- [x] 10. Tutor sin IA, widgets de análisis de Inicio, duelos y tarjeta de logro de Party, mazos a mano y pruebas e2e de las pantallas nuevas (D-083, D-084)

### Cierre de la fase (15.1)

#### Evidencia por criterio de aceptación
| Criterio | Prueba | Resultado |
|---|---|---|
| npm run check pasa | typecheck de 3 proyectos, ESLint y Vitest con cobertura | Pasa. 718 pruebas pasan y 2 se omiten, en 105 archivos |
| Los motores superan el 90% de cobertura | Cobertura de Vitest sobre src/engines | Pasa con 99.4% de sentencias |
| La app compila sin secretos | npm run build con scripts/secrets.ts sobre dist | Pasa. Sin secretos en dist |
| Los flujos 1, 2, 4, 5 y 6 de 14.1 funcionan | tests/e2e con un archivo por flujo, en teléfono y escritorio | Pasan |
| Estado calibrando en cada función que depende de datos | tests/e2e/calibrating.spec.ts con un alumno nuevo, más pruebas de pantalla del plan y los resultados | Pasa |
| Toda demostración y dato simulado lleva etiqueta | tests/e2e/labels.spec.ts, que incluye Party, duelos y tarjeta de logro | Pasa |
| Sin violaciones serias de accesibilidad y sin desbordes de lado en el teléfono | axe en cada prueba de pantalla, con la revisión de desbordamiento horizontal dentro del mismo ayudante | Pasa |
| El examen se puede retomar sin duplicar eventos | examSession.test.ts y recordEvent.test.ts, con IDs de evento fijos por respuesta | Pasa |
| El plan Gratis se respeta en práctica, examen, duelo y plan del día | Pruebas de dailyLimit, examSizes, planner y duelos | Pasa |

#### Conteo de pruebas al cierre
- Vitest. 718 pruebas pasan y 2 se omiten, en 105 archivos de 106. Cobertura de sentencias 72.1% en general y 99.4% en src/engines
- Playwright. 134 pruebas pasan, 67 por proyecto en teléfono (390 por 844) y escritorio (1280 por 800), en 8.6 minutos. Corren con movimiento reducido para que axe no mida tarjetas a medio aparecer
- Capturas. docs/screenshots/fase-c con las pantallas del alumno con la demostración y los flujos de práctica, examen, mazos propios y Party con duelo y tarjeta de logro, en teléfono y escritorio, claro y oscuro. Se regeneran con npm run screenshots

#### Revisión independiente (15.1, paso 3)
- Revisaron el código de la fase agentes que no lo escribieron, contra la especificación, PLAN.md y DECISIONES.md. Se agruparon los hallazgos por área y todos se corrigieron o se documentaron, ver D-082 y D-084
- Seguridad y Party. El cliente de Supabase aceptaba la llave anterior de servicio por parecerse a la pública. El premio de los retos colectivos se podía cobrar una y otra vez con metas que cumplían solos los compañeros simulados. Volver atrás desde la retroalimentación dejaba contestar otra vez la misma pregunta
- Examen. El cierre no era idempotente, un examen terminado que no se registró se podía pisar con otro, seguían contando respuestas después del límite de tiempo, el último examen no decía cuántas acertó y el foco no se movía al cambiar de pregunta
- Práctica y simulador. El descarte de opciones y el muestreo dirigido a las trampas del alumno de D-080 no estaban conectados, y la opción correcta no se repartía parejo entre posiciones
- Plan Gratis y calibrando. Un examen abierto no apartaba las preguntas del día, el plan proponía más práctica de la permitida y faltaba el estado calibrando en el plan y en los resultados
- Tutor y Progreso. Los consejos por sesgo no decían su base ni que son borrador, el widget de temas débiles calibraba con todos los temas aunque se eligiera una rama, y el editor aceptaba huecos sin cerrar
- Pruebas. Faltaban pruebas de pantalla con Testing Library, de las reglas del borrador para reactivos raros y de la visibilidad de la pestaña
- Al correr el e2e completo con la revisión de desbordamiento apareció uno más, el informe del tutor se salía de lado en el teléfono por la etiqueta de borrador, que no podía pasar a dos renglones. Se corrigió junto con las cuadrículas de una columna de Progreso, Planificador, Configuración y Resultados

#### Desviaciones y notas
- Solo el heatmap, los temas débiles y la carga futura tienen ajustes en el tablero de Inicio. Los demás widgets no tienen nada que ajustar todavía (D-084)
- El informe del tutor se llama Tu resumen y no informe semanal, porque todavía no es semanal ni trae olvidos ni planificador (D-084)
- Los grupos, compañeros y retos simulados del Party local viven en la base activa y no en enarm_demo, marcados como simulados. Hay que dejarlos fuera cuando la bitácora se sincronice (D-084)
- Los mazos de Paco y el banco siguen en pausa por indicación de Ricardo del 2026-10-06. Esta fase solo programó
- Una corrida de e2e falló antes por no encontrar el Chromium de Playwright. Se arregla con la variable PW_CHROMIUM_PATH apuntando al Chromium instalado, sin descargar nada
- La corrida completa de e2e antes de este cierre tuvo 131 de 134. Las tres que fallaron eran de Party y del tutor en teléfono, y se corrigieron. La última corrida pasó las 134

#### Decisiones de la fase
- D-080 a D-084 con las directrices V2, el planificador, el examen, Progreso y el tutor. D-085 y D-086 con la guía de Anki y las bibliotecas, que son el plan de la Fase C2

#### Preguntas abiertas para Ricardo
1. Banco y mazos. La Fase B sigue sin cerrarse del todo. Recomiendo cerrarla con las 200 preguntas existentes, para no frenar las etapas de la Fase C2 mientras el banco está en pausa
2. Fatiga de decisión (D-054). Recomiendo adoptar la tendencia como método por defecto, porque es más estable y marca menos. Los tercios de 7.6 siguen siendo los que usa la app hasta que lo decidas
3. Referido concretado (D-080). Recomiendo que cuente cuando el aviso de la pasarela de pago verifica el primer pago del referido, porque no se puede fabricar desde el navegador
4. Segundo proveedor de LLM. Si se agrega el LLM de OpenAI y con qué alcance, porque CLAUDE.md dice proxy hacia la API de Claude y nada de chat libre. Mientras no lo confirmes, el proxy de la Fase D no se ata a un proveedor y la IA solo da explicaciones estructuradas (D-080)
5. Textos académicos fundamentales para las señales de la IA (D-085). Propondré una lista provisional que confirmas tú o un médico
6. Licencia de Paco para uso comercial y qué funciones son gratis y cuáles de pago (D-085)
7. Ritmo de trabajo. Si quieres que avance entre etapas de la Fase C2 sin detenerme, o que me detenga al cierre de cada una como pide 15.1. Recomiendo detenerme en cada una al principio y pasar a avanzar sin parar cuando hayas probado dos

### Bitácora por bloque
- Tutor, widgets de análisis, duelos y tarjeta de logro (D-084). Tutor sin IA con hipótesis por reglas sobre los errores de 14 días, evidencia, acciones de la lista cerrada, respuesta del alumno, informe semanal con plantilla y consejos por sesgo en borrador. Inicio con temas débiles, patrón de sesgo, carga futura y última hipótesis, con ajustes validados y estado calibrando. Un solo análisis de respuestas para Progreso y los widgets. Duelos de Party con las mismas 20 preguntas fijadas al crear el duelo, jugados con el simulador como sesión de tipo reto, con compañeros simulados marcados y el límite del plan Gratis. Tarjeta de logro con Web Share API y descarga de respaldo. Pruebas unitarias de cada pieza, de componentes del botón de compartir y de los widgets, y e2e del tutor con Inicio, del duelo completo y de compartir
- Progreso con carga futura y dificultad, y mazos a mano (D-083). Carga futura a 30 y 60 días con la proyección del planificador, exactitud por dificultad con estado calibrando y el editor de mazos y tarjetas propias con texto plano escapado. Pruebas unitarias del armado, de los casos de uso y del editor, y e2e de Progreso y de mazos a mano
- Examen completo y errores al repaso (D-082). Pantallas 8 y 9 con reloj de pared, navegación libre, marcar para revisar, descarte de opciones, alarmas de tiempo y de ritmo, y resultados por rama, tema, estructura, trampa, reactivos raros y descarte con la revisión de cada pregunta. Las respuestas se registran al terminar, fechadas cuando se eligieron, y retoman sin duplicar si se interrumpe. Cada pregunta fallada pasa a Mis errores como tarjeta de pregunta y Repasar las pone primero. El plan Gratis limita el examen a las preguntas que le quedan hoy. Prueba e2e del flujo 4 y correcciones de contraste en las etiquetas de rama
- Planificador, pantalla 13 (D-081). Plan de hoy y de la semana con la carga real de repaso, el tiempo disponible y los temas a reforzar, con aviso de sobrecarga y dos ajustes con su efecto. Los minutos calibran hasta tener 3 días de estudio. Lo declarado gana sobre el promedio real. 10 pruebas unitarias del armado del plan y una e2e. Entra al riel como Plan y a Accesos en Perfil
- Pruebas e2e al día (D-079). Flujos 1, 2, 5 y 6 de 14.1 con prueba propia en tests/e2e y el ayudante signUp. El flujo 4 llegó con el examen (D-082). Faltan la prueba de estado calibrando y la de etiquetas
- Bloques 1 a 6. Commits 55dc312, 1826448 y 40de8a4. Verificado en el navegador, de la bienvenida al repaso de una tarjeta de Urgencias con sus intervalos de FSRS
- Bloque 7. Práctica por rama, dificultad y estructura con el límite diario del plan Gratis. Opciones con el muestreo diverso, negaciones resaltadas en la frase de la pregunta, confianza antes de responder, cada cambio de respuesta registrado y XP con el motor xp. La retroalimentación muestra el sesgo probable del distractor elegido, la explicación, las GPC por verificar, la causa del error y el reporte para revisión médica. El banco demo se guarda en la base la primera vez que se abre el simulador
- Bloque 8. Grupos locales con código de 6 caracteres. Al crear un grupo se pueden sumar 6 compañeros simulados, marcados, con actividad determinista por día. Tabla semanal desde el lunes a las 4 a. m. y retos colectivos que cuentan desde su primer día. Reclamar un reto cumplido registra challenge_completed y 100 XP una sola vez. Solo se comparte alias, XP, nivel y racha (9.6). 311 pruebas pasan

## Fase B. Motores núcleo, alumnos simulados y contenido demo

### Respuestas de Ricardo al aprobar la Fase A (D-042)
- Sesgos de conducta como etiqueta y también medidos con señales de conducta
- Sin trampas de formato. La taxonomía son solo sus 24 sesgos
- Repo remoto pospuesto, el proyecto queda solo local. Resuelto después con D-048
- 300 preguntas demo, 75 por rama, en 6 lotes mezclados de 50
- Las preguntas abiertas 1 a 4 de la Fase A quedan contestadas, salvo la confirmación manual de la PWA, que sigue opcional

### Bloques
- [x] 1. Funciones estadísticas (Wilson, beta-binomial con empirical Bayes y kappa de Cohen con IC)
- [x] 2. fsrs y mcqGrade
- [x] 3. sampler, distractors y structure
- [x] 4. behavior, difficulty (Elo) y rasch en Web Worker
- [x] 5. topics, bias, forgetting y agreement
- [x] 6. session, planner, streak, xp y party
- [x] 7. Taxonomías y diccionarios en JSON
- [ ] 8. Contenido demo, 300 preguntas en 6 lotes y 4 mazos con 200 tarjetas
- [x] 9. Generador de 300 alumnos simulados y alumno de la demo
- [x] 10. Prueba de recuperación de parámetros e informe, con 2 metas por debajo y su ajuste propuesto

### Bitácora por bloque
- Bloque 1. Normal, Wilson, beta, beta-binomial con empirical Bayes y kappa de Cohen con IC en src/engines/stats, más azar con semilla (D-043). Umbrales en src/config/thresholds.ts. 26 pruebas contra valores de referencia, entre ellas la de encogimiento con menor error que la proporción cruda (7.3). Cobertura de src/engines de 100% en líneas y 99% en ramas. npm run check exige 90%. ts-fsrs 5.4.2, comlink 4.4.2 y fast-check 4.10.2 instalados en el proyecto
- Bloque 2. src/engines/fsrs.ts con ts-fsrs 5, modo examen, retención de 0.93 en los últimos 30 días, sanguijuelas, cola del día con límites y hermanas enterradas, y carga futura a 30 y 60 días (D-044). src/engines/mcqGrade.ts con la tabla de 7.1. src/engines/studyDay.ts con corte a las 4 a. m. de Mérida. Propiedades con fast-check. Otra vez nunca vence después que Bien, nada vence después del ENARM en modo examen, y la tabla de opción múltiple es determinista y completa contra un oráculo escrito desde 7.1. 50 pruebas de motores
- Bloque 3. src/engines/sampler.ts con los modos canónico, diverso, dirigido y estratificado, correcta en la posición menos usada y regla de 200 exposiciones para variantes en el examen. src/engines/distractors.ts con atracción, intervalo de Wilson y no funcional bajo 5% tras 100 exposiciones. src/engines/structure.ts con polaridad, tarea, formato, doble negación, rangos de resaltado sobre el texto original y probable mala lectura. El diccionario de negaciones y tareas se adelantó del bloque 7 a src/demo/content/structure-dict.json porque el motor lo necesita, marcado pendiente de revisión médica, con su esquema en src/data/schemas/content.ts. Propiedades del muestreo con fast-check. 85 pruebas de motores
- Bloque 4. src/engines/behavior.ts con ritmo personal, puntaje z, adivinanza rápida, percentil 25, dirección de cambios, fatiga entre sesiones largas, distracción, franjas horarias y calibración de la confianza. src/engines/difficulty.ts con Elo, estados de calibración, bandas y modo adaptativo. src/engines/rasch.ts con JML y corrección de Wright, en un Web Worker con Comlink (src/workers). Correlación de Pearson en stats. En pruebas de humo, Rasch recupera dificultades con r mayor a 0.95 con datos completos y mayor a 0.9 con 40% de cobertura, y Elo con r mayor a 0.8 (D-045). La recuperación formal de 14.2 llega en el bloque 10. 109 pruebas de motores y worker
- Bloque 5. src/engines/topics.ts con dominio por tema encogido hacia su rama, prioridades con porqué y acción, y análisis por estructura. src/engines/bias.ts con atracción por etiqueta contra la línea base y 7 indicadores de conducta (D-042, D-046). src/engines/forgetting.ts con las 9 reglas de 7.9, causa reportada contra señales y patrones de 5 hallazgos en 14 días. src/engines/agreement.ts con muestra de 20%, kappa global y por etiqueta, y vocabulario sesgos o trampas. Pruebas de humo de detección de sesgo sembrado sin falsos positivos y de encogimiento por tema. 135 pruebas de motores, 207 en total
- Bloque 6. src/engines/session.ts con selección por tiempo y proporciones, e intercalado sin más de 2 seguidos del mismo subtema ni confusables seguidos. src/engines/planner.ts con plan del día y la semana y aviso de sobrecarga con opciones y su efecto. src/engines/streak.ts con corte a las 4 a. m. y congeladores. src/engines/xp.ts con premios, tope diario, multiplicador y curva de niveles ajustada con un alumno constante simulado. src/engines/party.ts con tabla semanal, retos, duelos y códigos (D-047). Propiedades con fast-check para XP, racha e intercalado. 163 pruebas de motores, 235 en total
- Bloque 7. En src/demo/content, todo marcado pendiente de revisión médica. topic-taxonomy.json con las 4 ramas de peso igual, 40 temas (10 por rama), 118 subtemas con claves únicas y 13 relaciones de tema base. bias-taxonomy.json con los 24 sesgos de Ricardo, la definición de cada distractor para el médico, 21 usables como etiqueta y 8 con señales de conducta (D-042). bias-tips.json con un consejo base por sesgo. Cargador validado en src/demo/content/index.ts y 8 pruebas de conteos y referencias cruzadas
- Bloque 8, lote 1. src/demo/content/questions/batch-01.json con 50 preguntas (13 de Medicina interna, 12 de Pediatría, 13 de Ginecología y obstetricia y 12 de Cirugía general), 11 negativas o de excepción y un caso seriado de hiperplasia prostática con 3 preguntas. Cada pregunta con 10 opciones, una correcta, 9 distractores con sesgo de la lista de Ricardo y su justificación, set canónico de 4, explicación de 80 a 150 palabras y referencia GPC solo por título, por verificar. Esquema DemoQuestionBatchSchema y prueba que valida cada lote, incluida la polaridad contra el motor de estructura. Pendiente de revisión médica
- Bloque 8, lote 2. src/demo/content/questions/batch-02.json con 50 preguntas (12 de Medicina interna, 13 de Pediatría, 12 de Ginecología y obstetricia y 13 de Cirugía general), 11 negativas o de excepción y un caso seriado de oclusión intestinal por adherencias con 3 preguntas. Temas nuevos respecto al lote 1, como insuficiencia cardiaca, fibrilación auricular, reumatología, EPOC, cirrosis, VIH, anticoagulación, cardiopatías congénitas, leucemia, eclampsia, enfermedad trofoblástica, menopausia, hernias, colon y vascular. Primer uso de la falacia del apostador. Validado también contra el motor real de estructura (polaridad y tarea). Pendiente de revisión médica
- Bloque 8, lote 3. src/demo/content/questions/batch-03.json con 50 preguntas (13 de Medicina interna, 12 de Pediatría, 13 de Ginecología y obstetricia y 12 de Cirugía general), 11 negativas o de excepción y un caso seriado de control prenatal con 3 preguntas (ácido fólico, tamizaje y profilaxis anti D). Cubre los subtemas que faltaban, como dislipidemia, asma, lesión renal aguda, hepatitis B, Helicobacter, sepsis, leucemia promielocítica, cefalea, lupus, abstinencia alcohólica, sepsis neonatal, anemia ferropénica, criptorquidia, virus del papiloma, anticoncepción hormonal, cáncer de páncreas, hernia incisional, hemorroides, fisura, aneurisma de aorta, ayuno y líquidos posoperatorios y cáncer de próstata. Con esto los 118 subtemas tienen al menos una pregunta. Validado contra el motor real de estructura. Pendiente de revisión médica. Ricardo lo guardó en el commit f7f00e4
- Bloque 8, lote 4. src/demo/content/questions/batch-04.json con 50 preguntas (12 de Medicina interna, 13 de Pediatría, 12 de Ginecología y obstetricia y 13 de Cirugía general), 11 negativas o de excepción y un caso seriado de infarto inferior con afección del ventrículo derecho con 2 preguntas. Segunda mirada a subtemas con una sola pregunta, como edema agudo de pulmón, dímero D, antituberculosos, várices, dengue, síndrome serotoninérgico, estado hiperosmolar, profilaxis en VIH, meconio, realimentación, varicela, crup, conducto arterioso, corioamnionitis, placenta previa, ectópico roto, agenesia mülleriana, absceso mamario, apendicitis en el embarazo, seudoquiste, vólvulo, hernia femoral, vía aérea en trauma, bazo, diverticulitis complicada, isquemia aguda y litiasis infectada. Pendiente de revisión médica
- Revisión de IA de los lotes 1 a 4. Workflow con dos revisores por paquete de 10 preguntas, uno clínico y otro de calidad del reactivo, y un verificador escéptico por hallazgo medio o alto. Las 40 revisiones terminaron con 194 hallazgos, 3 altos, 43 medios y 148 bajos. Solo 2 alcanzaron verificador antes del límite de uso de la cuenta. Los 3 altos son b1-q35 opción g (exclusión de otras causas en Rotterdam), b2-q03 opción h (losartán en una lista de fármacos que reducen la mortalidad) y b3-q23 opción i (antecedente familiar en una lista de características de la crisis febril simple). Todo queda en docs/revisiones/revision-ia-lotes-1-a-4.json, con el paquete de cada hallazgo para retomarlo. No sustituye la revisión médica
- Correcciones bajas de la revisión de IA de los lotes 1 a 4. Se atendieron los 148 hallazgos bajos. 145 corregidos y 3 sin cambio con su razón en el campo resolution. Los de contenido clínico incluyen umbrales de potasio y pH en cetoacidosis con el consenso internacional reciente (b1-q04), osmolalidad de 349 y umbral de 300 (b4-q11), cortes de edad de 1 a menos de 10 años (b4-q23), TAES y dosis de la norma (b1-q10), angiotomografía y tenecteplasa en el infarto cerebral (b1-q12), meta de LDL menor de 55 (b3-q01), orquidopexia entre 6 y 12 meses (b3-q16), masaje uterino y compresión bimanual por separado (b1-q30 y b3-q38) y datos que faltaban en 7 viñetas. Los demás son etiquetas de sesgo que no coincidían con su justificación, opciones que delataban la clave por su forma, sets canónicos con pares opuestos y la doble negación de b3-q22. Sin cambio, b1-q30 y b2-q35 porque su tarea y polaridad siguen la regla del motor de estructura, y b4-q34 porque la taxonomía no tiene subtema de mama benigna
- Bloque 9. src/demo/content/bank.ts convierte los lotes en casos, preguntas y opciones con IDs estables (src/demo/stableId.ts). src/demo/generator con el modelo del alumno (habilidad general y por rama, propensión por sesgo, mala lectura de negaciones, velocidad de lectura, fatiga, constancia y calibración de la confianza), la simulación día por día con opciones del muestreador real y tarjetas con el FSRS real, la cohorte de 300 alumnos y el alumno de la demo con 60 días y sus patrones sembrados (anclaje, mala lectura, fatiga después de 40 minutos y Pediatría débil). Su bitácora sale con IDs estables, validada por el esquema de eventos y con XP del motor real. Siembra en enarm_demo con src/data/usecases/seedDemo.ts, generada en un Web Worker y disparada desde Perfil (D-052). Nueva señal negationSignal en el motor de conducta. Pruebas unitarias del banco, el generador, la siembra en Dexie y el worker, y una e2e que genera y regenera la demo en Chromium en teléfono y escritorio
- Bloque 10. tests/recovery/recovery.test.ts e informe en docs/recovery-report.md con 3 semillas (npm run recovery-report). Rasch de 0.985 a 0.987, Elo de 0.976 a 0.980, encogimiento por tema que baja el error 53 a 56%, mala lectura con 89 a 100% de detección y 0 a 0.8% de falsos positivos. No cumplen sesgos con el método de 7.4 (marca 47 a 54% sin propensión) ni fatiga (61 a 73% de detección). Ajuste de sesgos propuesto e implementado como opción (D-051) y dos opciones para fatiga en el informe
- Migración para trabajar desde GitHub (D-049). README.md, docs/contenido-demo.md, scripts/content (check-draft, merge-batch y review-chunks), content-drafts, .claude/workflows/enarm-demo-review.js y .github/workflows/check.yml. Se quitó .claude.zip porque .claude/launch.json ya está en el repositorio

- Revisión independiente de los bloques 9 y 10. Un subagente que no escribió el código encontró 3 hallazgos medios, 1 de honestidad en el informe y 7 bajos, ninguno alto. Se corrigieron todos. Eventos en el futuro al sembrar (ahora se corta en el momento actual), excepción de Regenerar escrita en PLAN.md 2.2, siembra doble bloqueada, faltante de afirmativas en negationSignal, prueba de los patrones del alumno de la demo con los motores reales, pruebas de recuperación menos frágiles y atadas a la versión del generador, etiquetas vacías y verdad por tema en la recuperación. El informe ahora valida la variante de sesgos con semillas nuevas y con otro modelo de sesgo (D-051). La desviación de las tarjetas de la cohorte queda como pregunta

- Mazos de Paco (D-053). scripts/content/import-paco-decks.ts convierte los .apkg con fflate y node:sqlite, sanea el HTML con DOMPurify (src/data/content/cardHtml.ts, lista corta de etiquetas, sin estilos ni recursos externos) y ubica cada nota en la taxonomía por su etiqueta. Quedan en src/demo/content/decks (Medicina interna 2,122 notas, Ginecología y obstetricia 1,526, Urgencias 123) y sus 302 imágenes en public/demo-media. Solo se quitó una imagen externa de drugs.com. 96 notas quedan sin tema (72 de Urgencias, que no es rama todavía). La siembra de la demo usa estas 3,771 tarjetas en lugar de las sintéticas, que quedan solo como respaldo en pruebas. Las imágenes no entran a la precarga del service worker y se guardan al verlas. Pruebas del saneador, del contenido de los mazos y de sus entidades, y la e2e de la demo pasa con los mazos reales. Una revisión independiente corta no encontró nada alto. Se corrigieron sus 2 medios (rutas de imagen relativas y claves de nota por posición, ahora por guid) y sus bajos (prueba de que lo guardado ya está saneado, días locales al cortar con notAfter, worker fuera de la precarga y datos de D-053)

### Respuestas de Ricardo (Fase B)
- Sesgos. Aprobó el ajuste (D-051). Ya es el método por defecto del motor
- Fatiga. Pidió probar la tendencia. Hecho (D-054). Los dos métodos cumplen la meta con la fatiga que sí pesa en las respuestas. Falta que decida si la tendencia pasa a ser el método por defecto
- Mazos. Paco tiene los mazos de Pediatría y Cirugía general. Están en su computadora y desde la nube no se puede leer su disco, así que hay que traerlos de otra forma (ver la pregunta abierta)
- Mapeo de temas de Ginecología y obstetricia. Aprobado
- Tarjetas de la cohorte. Sin historial por ahora, con la estructura lista para guardarlo después (opción cohortCardHistory, D-052)

### Preguntas abiertas para Ricardo (Fase B)
1. Fatiga (D-054). ¿La tendencia pasa a ser el método por defecto y la meta de 14.2 se mide sobre la fatiga que pesa en las respuestas? Recomiendo que sí
2. Mazos de Pediatría y Cirugía general. Esta sesión corre en la nube y no ve tu computadora. Recomiendo subir la carpeta de Paco a Google Drive y pasarme el enlace, porque tengo acceso a Drive y los archivos pesan más de lo que acepta la carga web de GitHub (25 MB). Otra opción es correr tú el script de conversión en tu computadora y hacer push

## Fase A. Esqueleto, datos y proxy

### Respuestas de Ricardo al aprobar
- Aprueba el examen sin preguntas repetidas (D-012)
- Contenido demo de hasta 500 preguntas con opciones etiquetadas con su lista de 24 sesgos cognitivos (D-029 y D-030)
- Él es médico y tiene dos médicos más para revisar el contenido demo (D-031)

### Bloques
- [x] 1. git, Vite con React y TypeScript estricto, ESLint, Prettier, Vitest y Playwright, scripts de 5.2
- [x] 2. Tailwind con tokens, modo claro y oscuro, componentes base, navegación inferior y 26 rutas con sus estados
- [x] 3. Esquemas zod, Dexie para enarm_real y enarm_demo, repositorios, bitácora de solo agregar y derivación
- [x] 4. PWA instalable con modo sin conexión básico
- [x] 5. Proxy Hono con /health, modo simulado y lectura de server/.env.local
- [x] 6. Selector de rol sin login e interruptor de base real o demo
- [x] 7. npm run dev con app y proxy juntos

### Bitácora por bloque
- Bloque 1. Versiones verificadas con npm view, iguales a D-020. Dependencias nuevas en D-032. Chromium de Playwright dentro del proyecto (D-033). Tres proyectos de TypeScript (D-034). typecheck, lint, 1 prueba unitaria y 1 prueba e2e en teléfono y escritorio pasan. eval-ai, demo-seed y demo-reset existen como marcadores que fallan con un aviso de la fase en que llegan
- Bloque 2. Tokens en src/ui/tokens.css (D-037), claro, oscuro y según el sistema, con selector en Perfil que se recuerda. Componentes base al estilo shadcn sobre Radix (botón, tarjeta, etiqueta, opciones y barra de progreso), etiquetas Demostración y Datos simulados. Navegación inferior de 5 secciones que en escritorio pasa a riel lateral. Registro de las 26 pantallas con rutas en español (D-035). Estados vacío, cargando, error, sin conexión y calibrando con cuánto falta, visibles en cada esqueleto con ?estado=. Áreas de médico y admin con carga diferida. Foco al título al navegar y salto al contenido. 4 pruebas unitarias y 60 e2e (26 rutas, navegación, estados, tema y ruta desconocida, cada una en teléfono y escritorio, con axe sin violaciones serias)
- Bloque 3. Esquemas zod de las 25 entidades de 6.2 y de los 30 tipos de evento de 6.3 en src/data/schemas. Registro de tablas con sus índices de Dexie y prueba de que cada índice existe en su esquema. enarm_real y enarm_demo con Dexie versión 1, SimTruth solo en demo. Repositorios con interfaz y implementación Dexie. Bitácora de solo agregar protegida en el repositorio y en la base (D-038). recordEvent agrega y actualiza cachés en una transacción y rebuildDerivedState las reconstruye. Prueba de fronteras de src/engines. 34 pruebas unitarias. JavaScript inicial de 191 KB comprimido, bajo el presupuesto de 300 KB
- Bloque 4. vite-plugin-pwa con manifest en español, íconos provisionales y caché completa de la app (D-039). Aviso de versión nueva sin recarga automática. e2e de manifest, service worker activo, instalable según Chromium y apertura sin conexión con aviso, en teléfono y escritorio. 66 e2e en total
- Bloque 5. Proxy Hono en server/ con /health, modo real o simulado según server/.env.local, --mock para forzar simulado, Host solo localhost y tamaño máximo (D-040). server/.env.example sin valor. Cliente en src/ai/client.ts y etiqueta del modo de IA en encabezado y Perfil. 16 pruebas nuevas del proxy y del cliente, entre ellas la que revisa que escucha solo en 127.0.0.1. e2e que confirma IA simulada y cero peticiones fuera de localhost
- Bloque 6. Pantalla 26 con selector de rol sin login que lleva a la entrada de cada rol. Navegación propia de médico y admin. Guarda de rol en las áreas de médico (médico y admin) y admin (solo admin). Interruptor Mi cuenta o Demostración en Perfil, con franja Datos simulados en toda pantalla de la demo y botón para volver. Perfil abre la base activa y dice su nombre. 17 pruebas unitarias de app y 76 e2e
- Bloque 7. npm run dev usa concurrently para levantar la app en 127.0.0.1:5173 y el proxy en 127.0.0.1:8787. npm run check:dev lo comprueba de punta a punta (app, proxy y /api de la app hacia el proxy) y apaga todo al terminar. Pasó
- Criterio de secretos. scripts/secrets.ts busca en el build el nombre de la variable de la clave, el nombre prohibido, el prefijo sk-ant-, archivos .env y, si existe server/.env.local, el valor de la clave sin imprimirlo. Corre al final de npm run build y en tests/security/no-secrets.test.ts, que construye en una carpeta temporal y tiene un control que planta un secreto falso

### Evidencia por criterio de aceptación
| Criterio | Prueba | Resultado |
|---|---|---|
| npm run check pasa | npm run check (typecheck de 3 proyectos, ESLint y Vitest) | Pasa. 71 pruebas en 13 archivos |
| Navega entre todas las rutas sin instalar nada | tests/e2e/smoke.spec.ts abre las 26 rutas, revisa título, navegación y axe, recorre la barra inferior, los 5 estados, el tema y la ruta desconocida | Pasa en teléfono y escritorio |
| Se puede instalar como PWA en localhost | tests/e2e/pwa.spec.ts revisa manifest e íconos, service worker activo, instalable según Chromium (Page.getInstallabilityErrors vacío) y apertura sin conexión | Pasa. Falta la confirmación manual de Ricardo (ver preguntas) |
| Una prueba de humo de punta a punta pasa (15.3) | smoke.spec.ts | Pasa |
| Ningún secreto en dist | tests/security/no-secrets.test.ts con scripts/secrets.ts, que además corre al final de npm run build | Pasa, con control positivo |
| El proxy escucha solo en localhost | server/src/server.test.ts revisa la dirección real 127.0.0.1. app.test.ts cubre Host, Origin, JSON y tamaño máximo | Pasa |
| La bitácora no se edita ni se borra | src/data/repos/dexie/eventRepo.test.ts revisa la interfaz, el código y 8 caminos de Dexie que fallan | Pasa |
| Los motores no importan React ni Dexie | tests/architecture/engine-boundaries.test.ts revisa la regla real de ESLint (lista blanca) y sigue las importaciones de forma transitiva | Pasa |
| npm run dev levanta app y proxy | npm run check:dev | Pasa |

### Conteo de pruebas al cierre
- Vitest. 71 pruebas en 13 archivos. Cobertura de líneas 78% en general, de 93 a 100% en la capa de datos (src/data/db, derive y repos). La meta de 90% aplica a src/engines desde la Fase B
- Playwright. 76 pruebas, 38 por proyecto en teléfono (390 por 844) y escritorio (1280 por 800). Todas con revisión de errores de consola y las de pantallas con axe sin violaciones serias ni críticas
- Capturas. 120 en docs/screenshots/fase-a. Las 26 pantallas más calibrando, error, Perfil en demostración y acceso por rol, cada una en teléfono y escritorio, claro y oscuro. Se regeneran con npm run screenshots

### Revisión independiente (15.1, paso 3)
- Un subagente que no escribió el código revisó los commits de la Fase A contra la especificación, PLAN.md y DECISIONES.md. Corrió npm run check y leyó todas las pruebas
- Sin hallazgos altos. Confirmó secretos bien guardados, bitácora protegida en dos capas y etiquetas de datos simulados en toda la demo
- 4 hallazgos medios y 6 bajos. Se corrigieron todos menos el repo remoto, que depende de Ricardo (D-041)
  - M1. npm run check falló 1 de 4 veces por tiempo en la prueba que carga ESLint. Ahora ESLint se carga una vez con 60 segundos de margen
  - M2. La frontera de motores tenía huecos (por ejemplo @/data/hooks traía Dexie de forma indirecta). Ahora es lista blanca con revisión transitiva
  - M3. Las fechas aceptaban varios formatos y eso rompía el orden de la bitácora. Ahora hay un solo formato
  - M4. No hay repo remoto. Queda como pregunta para Ricardo
  - B1. El proxy ya rechaza otros sitios (Origin) y exige JSON en escrituras
  - B2. Las e2e ya no reusan un proxy abierto que podría estar en modo real
  - B3. IDs de eventos monotónicos dentro del mismo milisegundo
  - B4. Los esquemas hacen cumplir borrador primero y anclaje
  - B5. Los casos clínicos son de solo agregar
  - B6. El contexto de datos ya no expone la base de Dexie

### Desviaciones y notas
- La confirmación manual de la instalación como PWA queda para Ricardo. El navegador sin ventana de las pruebas no muestra el botón de instalar, así que la evidencia automática es la revisión de instalabilidad de Chromium (D-039)
- Una vez, en la primera corrida completa después de las correcciones, una prueba de humo falló con un JSON incompleto al analizar con axe. No se repitió en 8 repeticiones de esa prueba ni en 3 corridas completas. Se agregó una espera a que la red quede quieta antes de cada análisis de axe. Si vuelve a pasar se investiga a fondo
- En las capturas de página completa del teléfono, la barra inferior se dibuja al final de la página para que no salga a media imagen. Es solo para las capturas
- El JavaScript inicial mide 191 KB comprimido. Cabe en el presupuesto de 300 KB de 14.4, pero las Fases B a E deben seguir cargando de forma diferida lo pesado

### Decisiones de la fase
- D-029 a D-031 con las respuestas de Ricardo y D-032 a D-041 de Claude. Todas en DECISIONES.md

### Preguntas abiertas para Ricardo
1. Repositorio remoto (D-003, M4). Hoy el código solo vive en tu computadora. Opciones, crear un repo privado vacío en github.com y pasarme la URL, o autorizar que instale GitHub CLI. Recomiendo la primera porque no instala nada global
2. Instalación como PWA. Cuando puedas, corre npm run build y luego npm run preview, abre http://127.0.0.1:4173 en Chrome y confirma que aparece el ícono de instalar en la barra de direcciones
3. Para la Fase B (D-029). Varios sesgos de tu lista describen la conducta al responder más que el atractivo de un distractor (Zeigarnik, fatiga de decisión, posición serial, statu quo sobre la primera respuesta, sobreconfianza, costo hundido, apostador y agrupamiento). Recomiendo medirlos con las señales de conducta de 7.6 además de usarlos como etiqueta donde aplique
4. Para la Fase B (D-029). ¿Conservamos como etiquetas aparte las trampas de formato de 13.1 que no son sesgos cognitivos, Secuencia y Comisión? Recomiendo que sí, porque son frecuentes en el ENARM y se pueden entrenar

## Fase 0. Entrevista, entorno y plan

### Hecho
- Leídos completos CLAUDE.md, docs/PROMPT_PROTOTIPO.md y prompts/flashcards_maestro.md
- Entorno verificado. Node v26.10.0 (Current, LTS a finales de octubre), npm 11.19.1, Git 2.56 con nombre y correo configurados. GitHub CLI no está instalado
- Carpeta del proyecto dentro de OneDrive y anidada dos veces. Ricardo aprobó moverla
- prompts/flashcards_maestro.md está vacío debajo de la marca
- Revisada la carpeta Mazos que señaló Ricardo. Seis mazos de Anki de tarjetas, ningún banco de opción múltiple. Se inspeccionaron estructura, tipos de nota y conteos desde una copia temporal fuera del proyecto, que se borró al terminar. Nada de su contenido entró al proyecto
- Entrevista de la sección 16 completa en cinco rondas (entorno, producto, aclaraciones del banco, examen e IA, y presentación). Las 17 respuestas están en DECISIONES.md
- Versiones del stack verificadas con npm view y registradas en D-020
- Escritos PLAN.md, DECISIONES.md, IDEAS.md y este archivo

### Evidencia
- Criterio. Cada respuesta de Ricardo está en DECISIONES.md. Ver D-001, D-002 y D-004 a D-019
- Criterio. PLAN.md permite empezar la Fase A sin volver a preguntar. Arquitectura, carpetas, modelo de datos, contratos de motores, bloques por fase con su prueba, umbrales y riesgos
- Criterio. No hay código todavía. La carpeta solo tiene documentos Markdown

### Revisión independiente (15.1, paso 3)
- Un subagente que no escribió los documentos los revisó contra la especificación
- Confirmó que las 17 respuestas están registradas, que ninguna decisión rompe las reglas no negociables y que no hay código
- Encontró 8 huecos en PLAN.md y se corrigieron todos
  - Pantallas de admin 24 y 25 sin fase. Quedan en la Fase D, bloque 7
  - Creación manual de mazos y compartir logro de Party. Quedan en la Fase C
  - Análisis de distractores sin motor. Nuevo motor distractors en la Fase B y alerta en la Fase E
  - Reglas 4.3 (calibrando) y 4.4 (trampas con kappa bajo) sin prueba. Pruebas agregadas
  - Regla 4.6 (etiquetas) sin prueba y amigos de Party sin etiqueta en Mi cuenta. Prueba agregada y D-028
  - Controles de seguridad del proxy sin prueba. Pruebas agregadas en las Fases A y D
  - Metas de 14.3 y 14.4 sin prueba propia en la Fase F. Una fila con su prueba para cada una
  - Funciones estadísticas fuera de la tabla de criterios de la Fase B. Fila agregada

### Pasos de cierre de 15.1 que no aplican en la Fase 0
- npm run check y e2e no existen todavía
- No hay pantallas que capturar
- No hay commit porque git init es la primera tarea de la Fase A

### Desviaciones
- Node 26 en lugar de una LTS vigente, por decisión de Ricardo (D-001)
- TypeScript 6.0.3 en lugar de 7.0.2 por compatibilidad con typescript-eslint (D-021)
- El examen de 280 no repite preguntas con el banco demo y avisa cuántas hay (D-012). Esto ajusta lo que se dijo en la entrevista

### Preguntas abiertas para Ricardo
- Contestadas el 2026-10-01 al aprobar la Fase A. Aprueba D-012 y él y dos médicos más revisan el contenido demo (D-031)

## Pruebas
- Ver el conteo al cierre de cada fase. Al cerrar la Fase A, 71 unitarias y 76 e2e, todas pasan

## D-150. La portada por dentro, rediseño de todas las pantallas
- Bloque 1, la base. Tokens nuevos (marino, cielo, pizarra, tintes), letra al 80 por ciento con piso de 11 px, títulos en la sans de la portada, botones y filtros en píldora, tarjetas de 20 px que suben al pasar el puntero, campos de 48 px. La barra pizarra con buscador, menú en línea y Más, el dock del teléfono en pizarra, el título de pantalla en el contenido con kicker y explicación a la vista. El riel lateral y su botón se retiran. El recorrido guiado elige la ancla que se ve. La foto del héroe de la portada sin degradado. Pruebas del sistema, del marco y del recorrido actualizadas. Unitarias, typecheck y lint en verde
- Las e2e de navegación, roles, sin conexión, legal y semana de Progreso ya buscan el menú que se ve en cada ancho (barra en línea o dock). Quedan por correr con Playwright al cerrar el rediseño
- Bloque 2. Gráficas compartidas en src/ui/charts (anillo concéntrico, medidor, sparkline, dona, barra de rango y barras contra línea), StatCard e IndicatorCard, y los motores puros studyPulse y questionsByDay con pruebas
- Bloque 3, las pantallas, una por agente sobre el canvas de Ricardo. Inicio (fecha y botones, estado de tarjetas en anillo, meta de hoy, carga de repaso en línea con sombreado, pulso de estudio, sesgos, temas, plan en marino, misiones, Party, indicadores clave, tarjetas por rama, preguntas por día y heatmap), Progreso (cifras, aciertos por rama, pulso, radar por rama, preguntas por día, indicadores, sesgos, temas, últimas sesiones y todo lo anterior debajo), Simular (modo en tarjetas, ramas en chips, preguntas y tiempo en segmentados, resumen real, con qué te entrena y últimas sesiones) y la pregunta del examen (franja con reloj y Entregar, banda de avance con el aviso de ritmo, tarjeta grande, opciones en píldora, mapa de preguntas y técnica), Repasar (tarjeta crema, calificación con teclas, Esta sesión, Pomodoro en tarjeta y Acciones), Configuración (índice lateral, perfil, carga diaria, apariencia con interruptores) con la bienvenida en dos columnas, y Calendario (mes navegable con teclado, plan de hoy, resumen del mes, detalle del día en marino). Motores nuevos con pruebas, keyIndicators, progressSummary, cardsByBranch, recentSessions, sessionPace, dayItems y studyCalendar ampliado
- Lo que no tiene motor se muestra como calibrando con su umbral y nunca con cifras inventadas. Sin controles sin función (menús de tres puntos, filtros de periodo, vista de semana y día del calendario, tiempo apretado del simulador)
- Ritmo por pregunta unificado con EXAM_SECONDS_PER_QUESTION, el mismo que usa el examen y Conócete
- Suite unitaria completa en verde (7,722 pruebas), typecheck, lint y prettier en verde
- Bloque 3b y 3c. Sin desborde horizontal en el teléfono en las trece pantallas (tablas del lector de pantalla contenidas, calendario con su caja de desplazamiento). Las e2e de Inicio y del calendario al diseño nuevo
- Bloque 3d a 3f. Las e2e completas corridas en este contenedor, con 99 fallas por la interfaz anterior, resueltas así. La etiqueta del plan destacado de la portada en blanco sobre el marino (fallaba el contraste de axe). Specs de Repasar, Pomodoro, ajustes, bienvenida, tema y recorrido al diseño nuevo. Specs del simulador y del examen con helpers compartidos en support/b1 (modo, segmentado de preguntas, regiones). Tres ajustes de componente sin cambio visual, la tarjeta de examen guardado se nombra por su estado, el radio de cada opción cubre toda su tarjeta para que el clic llegue al radio, y la tabla de últimas sesiones se puede enfocar con el teclado. El contador de nuevas tras estudiar por tema no era una regresión, el spec leía la celda siguiente
- Bloque 3g y 3h. Los specs de la nube usan los mismos helpers (segmentado, modo Examen, navegador por región, nota del plan en vez del panel de cifras, Tus cifras exacto porque Tus cifras recientes empieza igual). El globo del recorrido en computadora cuelga debajo del elemento de la barra de arriba, ya no a su lado. La bienvenida comprueba Meta de hoy y que la meta de la racha quedó en Ajustes del repaso
- Playwright completo en este contenedor, en secuencia. desktop 202 y mobile 202 en verde (2 omitidos cada uno), cloud-desktop 152 y cloud-mobile 152 en verde
- Bloque 3i. perf.spec fallaba en el CI (220 ms por tarjeta contra 119 en main). El perfil de CPU mostró que Repasar calculaba el ID estable de cada nota del catálogo dos veces en cada evento de la sesión, para el tema y para la rama nueva de la etiqueta. Ahora los dos mapas se calculan una sola vez por catálogo. En este contenedor la mediana bajó de 135 a 67 ms en celular (main daba 82) y las tareas largas de 200 a 2
- Bloque 4. Escala de letra corta y pareja, de 11 a 22 px, a pedido de Ricardo. La portada de venta conserva sus tamaños
- Tres auditorías independientes (funcionalidad con Playwright, estructura del código, avance contra el plan con lectura del Supabase real) en docs/DIAGNOSTICO_BETA.md. Avance combinado de 55 a 65 por ciento, dos defectos importantes (examen sin cerrar si se sale de Resultados durante el guardado, cancelar suscripción sin confirmación) y la lista de lo que falta para cada beta
- Para Ricardo. La meta de la racha que se elige en la bienvenida ya no se ve en Inicio, porque Meta de hoy muestra la carga diaria del plan (tarjetas, nuevas y preguntas); la meta sigue en Ajustes del repaso y en el bono de XP. Decidir si Inicio la vuelve a mostrar
- Pendiente de decisión de Ricardo. El modo oscuro conserva la paleta anterior adaptada al marino, no está en el canvas

## Plan de pregrado (D-152, docs/PLAN_PREGRADO.md)

Rama de integración pregrado/integracion, con una rama y un worktree por bloque. Nada se ha pasado a main, porque subir a main publica la app y esa es una de las cuatro compuertas de Ricardo

- [x] F0. Base. Audiencia de la construcción con VITE_AUDIENCE (pregrado por defecto), ENARM apagado sin borrar, pruebas del ENARM apartadas en tests/enarm-en-pausa con su REGISTRO.md, módulos de textos y de rutas por carril
- [x] M1 en seco. Tubería del contenido de studiare.mx a materia, bloque y clase, con informe de conteos. Los datos viven fuera del repo. Falta la carga real, que depende de C3 y de las decisiones de Paco sobre 9 cursos dudosos y 16 privados
- [x] A1. Acceso con correo y contraseña, código del correo en un equipo nuevo, tope de dos equipos y una sesión activa, avisos al administrador. Revisado dos veces por Opus. Queda por comprobar contra un Supabase de ensayo la lista de docs/SUPABASE.md, en especial el dato amr del token
- [x] G2. Aviso de privacidad, términos, política de devoluciones (página pública en /devoluciones) y acuerdo de promotores para persona física, en borrador hasta el abogado. Preguntas para el abogado y el contador en docs/legal/PREGUNTAS-ABOGADO-Y-CONTADOR.md
- [x] G1. Portada de venta, bienvenida, Inicio, Calendario, Progreso, Perfil y Ajustes de pregrado sin ENARM, con la prueba de palabras src/app/pregradoWords.test.tsx. La portada del ENARM se conserva
- [x] F1. Contrato de datos. Catálogo en tres niveles, productos, precios que solo se agregan, órdenes, accesos, rol instructor y has_access. Opus lo aprobó con condiciones
- [x] F1 endurecimiento. El instructor no hereda permisos de equipo del banco (is_team_role, que también va en el plan b11), un acceso por orden sin duplicados ni carrera con el reembolso, vigencia congelada en la orden, payment_intent único, máquina de estados de la orden con mark_order_paid como única vía a pagada, lo ya publicado no se mueve ni se borra por rodeos, y legacy_key cerrado por columnas. Opus lo revisó dos veces y aprobó
- [x] C1. Video privado con Bunny. Dirección firmada que solo sale de lesson_playback_grant, marca de agua con vigilancia, progreso que el alumno no puede bajar, bitácora de entregas que solo se agrega (una fila por minuto como mucho) y subida por el servidor. Opus lo revisó dos veces y aprobó. docs/VIDEO.md trae los pasos obligatorios del día que exista la cuenta de Bunny. Las fórmulas de firma y la subida no se han probado contra Bunny de verdad
- [x] B1. Pago único con Stripe, tarjeta, OXXO y SPEI, del pago al acceso. Función create-course-checkout, desvío de los avisos de curso en el webhook, open_course_order, settle_course_order y reverse_course_order, incidentes que solo se agregan (order_incidents), panel de compra y pantalla de resultado. Opus lo revisó dos veces y sus puntos quedaron cerrados. No se ha probado contra Stripe de verdad. docs/STRIPE.md trae la lista de lo que hay que confirmar en modo prueba el día que exista la cuenta de Paco
- [x] C2. Tienda y Mis cursos. Tienda, ficha de materia y de bloque, página de clase con el video y sus archivos, Mis cursos con avance y vencimiento, pagos en espera, y el candado de Apuntes y Repasar por curso activo. Los PDF e imágenes de clase salen por la función lesson-file, que revisa el acceso y firma una dirección de 60 segundos, con bitácora de entregas que solo se agrega (lesson_file_log). El bucket lesson-files no tiene políticas y la ruta de un archivo solo la escribe el servidor o el admin. La portada muestra las materias reales cuando las hay. Opus revisó el servidor y sus puntos quedaron cerrados. No se ha probado en navegador ni contra un Supabase real. El cuestionario de la clase queda como hueco para C3
- [x] B2. Devoluciones y contracargos de cursos. Elegibilidad única en el servidor (7 días y menos del 10 % visto, desde platform_settings), solicitud del alumno en Mis cursos, resolución del admin con excepciones y revisión manual por descargas o clases sin duración, función course-refund con Stripe simulado, OXXO por transferencia, contracargos abierto, ganado y perdido, devolución de incidentes de dinero fuera de lugar, y el enganche on_course_order_reversed para E2 y E3. Detalle en docs/STRIPE.md. El SQL se verifica en el CI Opus lo aprobó con condiciones y quedaron corregidas. Una consulta previa de Stripe ya no deja la orden en disputa, un reembolso que falla después regresa la solicitud a aprobada con aviso, la elegibilidad se vuelve a medir al aprobar y no se puede registrar una transferencia con un reembolso de Stripe en curso
- [x] C3. Cuestionarios por clase. Opción múltiple, varias respuestas, verdadero o falso y completar. Las respuestas correctas solo salen del servidor después de enviar, con has_access. Intentos que solo se agregan, tiempo límite que cuenta el servidor y tope de envíos. Contrato para D1 y M1 en docs/CUESTIONARIOS.md. Revisado por Opus
- [x] M3. Correos. Compra confirmada (lo encola un disparador al dar el acceso por compra), ficha de OXXO o SPEI pendiente, bienvenida y el correo de la migración con enlace para crear contraseña. El envío de la migración es un script que corre en seco por defecto y pide --send con --only o --all. No se envió nada. Revisado por Opus. Guía en docs/CORREO.md
- [x] M2 en seco. Importación de alumnos de studiare.mx con sus accesos de 12 meses. Lector, validación, plan con huella y carga con cinco candados (--carga-real, --huella-plan, variable de entorno, llave de servicio y --acepto-pendientes). Solo se corrió con datos inventados. Revisado por Opus. Guía en docs/MIGRACION-ALUMNOS.md. Falta la carga real, que es compuerta de Ricardo
- [x] E1. Enlaces de invitación y atribución. Enlace /i/<token>, pantalla Invitar, atribución que se escribe una vez al crear la cuenta y que el alumno no ve, promotores con su porcentaje y bitácora. Gana el primer enlace abierto y caduca a los 30 días. No se atribuye a quien ya tenía cuenta, compró, llegó por migración, comparte equipo con quien invita o borró su cuenta y volvió. Revisado por Opus. Guía en docs/ATRIBUCION.md
- [x] D2 básico. Panel del administrador en /admin/cursos. Accesos a mano, compras con sus incidentes, productos y precios, instructores, invitaciones y avisos, más el enlace a Devoluciones. Cada cambio deja un renglón en una bitácora que solo se agrega, por la vía que sea. Revisado por Opus
- [x] A2 plan. deploy/a2.json con las catorce migraciones de pregrado (20261201000001 a 20261224000001), cinco con comprobación, y diecinueve Edge Functions, siete nuevas. Una prueba falla si una migración 202612 o una función no está en ningún plan. Falta el ensayo de las funciones y los secretos, que dependen de Stripe, Bunny y Resend
- [x] E2. Comisiones de promotores. Libro que solo se agrega (commission_ledger), pagos sin comisión con su razón (commission_skips), cortes con borrador, cierre, pago y abandono, y archivo para la transferencia. La comisión nace al pagarse la orden y se revierte con el reembolso o el contracargo. Pantalla en /admin/cursos/comisiones. Opus lo aprobó con condiciones y se aplicaron las ocho. docs/COMISIONES.md
- [x] D1. Panel de instructor. Funciones instr_* con candado instr_gate (MFA y dispositivo activo), materias, bloques, clases, archivos y cuestionarios de lo propio, subida y borrado de PDF e imágenes por la función lesson-file-upload, y renglón en la bitácora cuando un administrador toca una materia ajena. Opus lo aprobó con condiciones y se aplicaron las diez. docs/PANEL-INSTRUCTOR.md
- [x] H1. Pruebas de punta a punta de pregrado y galería de capturas. 136 pruebas en tests/e2e/pregrado (públicas, tienda y compra con tarjeta, OXXO y SPEI, Mis cursos, clase, cuestionario, devolución, Invitar, alumno migrado, paneles del administrador, axe y compra solo con teclado), con su propio build y npm run e2e:pregrado en el CI. 52 capturas con npm run capturas:pregrado (carpeta ignorada por git). Corrigió el aviso de banco de muestra que salía en pregrado y la orden que se pedía con la llave pública al volver de Stripe. Queda un test.fixme por el contraste de .ld-kicker en la portada, que resuelve el rediseño. Integrado en fa5a7206
- [x] A2 aplicación real, primera vuelta, 2026-12-09, con el sí expreso de Ricardo. El proyecto de Supabase estaba en pausa, tenía 32 migraciones (hasta mediados de octubre), 3 cuentas y ningún alumno real. Se aplicó plan por plan (b11, b12, b13, b14, b15, b18, f2, a2), solo el SQL, con ensayo antes de cada uno. Quedó en 69 migraciones y 122 tablas, con todas las comprobaciones de los planes en verde. No se publicó ninguna Edge Function, no se puso ningún secreto y no salió ningún correo. Los trabajos programados ya existen y llaman a funciones que todavía no están publicadas, sin efecto
  - La herramienta de despliegue se corrigió dos veces durante la corrida. Reintenta cuando Supabase numera dos migraciones en el mismo segundo (schema_migrations_pkey), y vuelve a aplicar un paso sin registro cuando un paso anterior del mismo plan cambia antes una función suya (el caso de b12 después de b11)
  - El proyecto real da permiso de ejecutar a anon y authenticated en toda función nueva de public. La migración 20261225000001_trigger_function_grants.sql se lo quita a las funciones de disparador. Aplicada al proyecto real el mismo día
- [x] A2 aplicación real, segunda vuelta, 2026-12-09. Ricardo corrió aplicar-supabase/cargar.ps1 (fuera del repo) con su token. Entraron las migraciones de E2 (20261223000001_commissions) y D1 (20261224000001_instructor_panel). El proyecto quedó en 71 migraciones, con las cinco comprobaciones en verde, 227 funciones de 227 iguales al repo y ninguna función de disparador ejecutable por anon o authenticated
- [x] Contenido de prueba en el proyecto real, 2026-12-09, con el sí de Ricardo. Dos materias (Materia de prueba Uno y Dos) con 3 bloques, 4 clases sin video, un cuestionario de 4 preguntas y 9 productos visibles sin precio. Todo lleva de prueba en el título y una legacy_key que empieza con prueba-. Antes de abrir se esconden (status hidden y visible en falso) o se borran
- [x] Bioquímica real en el proyecto real, pedida por Ricardo el 2026-12-09 (todo lo de Bioquímica de studiare.mx). La carga sale de la corrida en seco de M1 con aplicar-supabase/generar-materia.py, fuera del repo. 7 bloques, 29 clases (23 publicadas y 6 escondidas), 31 videos con su id de YouTube, 25 cuestionarios y 148 preguntas (5 abiertas). Incluye cinco clases que M1 tenía pendientes de ubicar (curso 60 en Endocrinología bioquímica, y los privados 63 y 64, escondidos). No entran dos PDF cuyo original falta (lecciones 87 y 137), y sus dos clases quedan escondidas. Sin precios, que pone Paco. El ensayo con rollback en el proyecto real pasó. Cargada el 2026-12-09 con el mismo cargar.ps1, y los conteos del proyecto coinciden (7, 29, 31, 25 y 148)
  - Revisión con video, pedida por Ricardo el 2026-12-09. El mismo cargar.ps1 publicó solo lesson-playback y lesson-progress (plan aplicar-supabase/video-revision.json, fuera del repo), puso APP_URL en http://127.0.0.1:5173 para que la app local pueda llamarlas, y dio a la cuenta de Ricardo un acceso manual de 12 meses a Bioquímica. La función ya contesta el permiso de origen solo a la app local. Falta que Ricardo entre y reproduzca una clase, que es la primera prueba real del video
  - OJO con APP_URL. El proyecto ya tenía un APP_URL de octubre y este ajuste lo reemplazó. No se puede leer el valor anterior. También siguen publicadas siete funciones de octubre (create-checkout, create-portal-session, cancel-subscription, payment-webhook-stripe, payment-webhook-mercadopago, stripe-config-check y admin-reset-mfa), que ahora leen el APP_URL local. No afecta a nadie porque no hay alumnos ni cobros, pero antes de abrir hay que poner APP_URL con el dominio real y publicar el plan a2 completo
  - Resuelto en P1 (2026-12-10). Crear cuenta con un correo que ya tiene cuenta confirmada muestra «Este correo ya tiene una cuenta» con entrar, olvidé mi contraseña y usar otro correo. Se detecta por la lista de identidades vacía que devuelve Supabase
  - Por confirmar en el panel de Supabase. Que las plantillas Magic Link y Reset Password traigan el código ({{ .Token }}) y que Redirect URLs incluya http://127.0.0.1:5173/**. Sin eso el correo llega solo con enlace y regresa al Site URL viejo
- [x] M1 carga como herramienta del repo, 2026-12-10. npm run content:legacy:load arma el SQL de una materia desde catalogo-m1.json (fuera del repo), con ensayo, extras para ubicar clases sueltas y validación previa de todo lo que los checks rechazarían. Para Bioquímica produce un documento idéntico al ya cargado. Guía en docs/CARGA_CONTENIDO.md. Corrida en seco de las otras seis materias sin problemas que la detengan (Anatomía I y II, Biología celular y molecular, Fisiología, Inmunología, Estudios de laboratorio). Nada cargado. Falta que Paco decida si Biología celular se publica (18 de 19 clases vienen privadas), dónde van 9 clases sueltas y revisar question:q315 de Fisiología, que no entra por su forma
- [x] P1 pendientes de E2 y D1, 2026-12-10. Migración 20261226000001_my_commissions. my_commissions, la vista del promotor en Invitar, solo con el día, monto, nivel, porcentaje y estado, sin razón de la reversa, sin hora, sin ids y sin rastro de una disputa abierta (revisado por Opus, que halló y se corrigieron esas dos fugas). Botón de repetir una comisión en avisos y en comisiones del administrador. instr_set_quiz_status ya no deja esconder el último contenido de una clase que salió de borrador. Prueba del contracargo con la orden borrada (C12)
- [x] G3 asesorías y reseñas, 2026-12-10. Migración 20261227000001_reviews_booking. Tabla reviews cerrada a la API, public_reviews (sin correo ni id, alias o «Alumno»), my_review, save_review solo con acceso vigente, my_booking_links solo con acceso vigente, y moderación del administrador con bitácora. Botón Agendar asesoría en Mis cursos, reseñas en la ficha de la materia y /admin/cursos/resenas. Banderas courseReviews y courseBooking apagadas. Revisado por Opus sin bloqueos. Por decidir con Ricardo. Si una clase suelta da derecho a la página de citas y si el autor se entera cuando esconden su reseña
- [x] B3 suscripciones, 2026-12-10. Migración 20261228000001_course_subscriptions. Planes Plus, Pro y Premium como productos escondidos y sin precio, plan_scopes, course_subscriptions, la bitácora de facturas y la de incidentes (solo se agregan), create-plan-checkout, avisos de Stripe de plan en el webhook y portal de plan. Todo detrás de la bandera coursePlans, apagada en la app y en el servidor. Dos revisiones de Opus. La primera halló un choque con pruebas de catálogo y cuatro huecos de dinero (lápida al terminar, factura sin marca, reembolso y contracargo, doble suscripción). La segunda halló dos más (dos pagos casi simultáneos se anulaban entre sí y reembolsar una factura vieja cancelaba la vigente). Todos corregidos, con pruebas SQL P1 a P11 que pasan en CI con Postgres real. Guía en docs/SUSCRIPCIONES.md
  - Nunca se ha corrido contra Stripe, ni en modo prueba. Sin confirmar en su documentación la forma del Price en las líneas de la factura y que charge.refunded y los avisos de disputa traigan el PaymentIntent que ubica la factura
  - Quien cree los productos de plan en Stripe debe ponerles la metadata studiare_plan, y el ajuste de cobros fallidos debe terminar en cancelar la suscripción. El reembolso de una segunda suscripción rechazada lo hace una persona en Stripe al ver el aviso
  - Las suscripciones no generan comisión de promotor. Queda por decidir con Paco
  - Las migraciones 20261226000001, 20261227000001 y 20261228000001 (my_commissions, reviews_booking y course_subscriptions) se aplicaron al proyecto real el 2026-12-10 con el sí de Ricardo, por el conector de Supabase. El cuerpo de sus 25 funciones coincide por md5 con los archivos y las cinco tablas nuevas tienen RLS. El proyecto real queda con 74 migraciones. No se compararon columnas, índices ni disparadores, y ninguna función se probó en ejecución
  - Rediseño de portada, tienda y entrada (dirección Lámina) integrado el 2026-12-10, commit e63b9967, con CI en verde salvo audit
- [x] Sitio de avance en el dominio propio, 2026-12-10. Ricardo compró studiare.com.mx en Cloudflare y pidió publicar ahí lo avanzado
  - El proyecto de Pages enarm-prototipo (conectado por Git, no por cloudflare.yml, que sigue apagado) ya tenía el dominio. Su rama de producción pasó de main a pregrado/integracion, así que cada integración se publica sola. Para regresar basta volver a poner main en Settings, Branch control
  - Variables de producción en Pages. VITE_APP_ENV con production y VITE_SUPABASE_URL. Falta VITE_SUPABASE_ANON_KEY, que pone Ricardo. Sin SITE_URL a propósito, para que robots.txt pida no indexar mientras no se abre
  - Del lado de Supabase ya quedó. Site URL con el dominio, Redirect URLs con el dominio y con 127.0.0.1, y el secreto APP_ORIGINS con el dominio (APP_URL sigue en 127.0.0.1 para la app local). lesson-playback ya contesta al origen del dominio
  - Falta. Publicar las funciones de compra, que esperan a Stripe. Integrar el commit 1c2dc214 de claude/diseno-marca-2a0aa6 (títulos en Plus Jakarta Sans) cuando su e2e termine en verde
  - Auditoría de permisos del 2026-12-10 (solo lectura, con Opus). En la base real hay 3 cuentas y las 3 son alumno, sin dueño ni admin, y requireMfa no existe en feature_flags. Hallazgos por corregir. Prender requireMfa antes de nombrar admins y agregar instructor a MFA_ROLES (src/data/cloud/mfa.ts). El instructor lee access_grants de sus materias con user_id y note (política access_grants_select). admin_set_promoter y admin_record_commission_payout no impiden que el admin se dé de alta o se pague a sí mismo ni piden dispositivo activo. Dar de alta un promotor pide pegar el UUID. Hacerse dueño por SQL no deja renglón en role_audit. El menú de Usuarios ofrece Médico en pregrado
  - Precios de planes que dio Ricardo el 2026-12-10 en docs/SUSCRIPCIONES.md. Chocan con plan_scopes, donde Premium abre todos los cursos. Sin cargar en la base
  - Desde 2026-12-10 el CI deja cada prueba e2e fallida como anotación del trabajo (reporter github de Playwright)
- [ ] Checkpoint del 2026-12-10, segunda parte. Permisos, auditoría completa, planes, Personas, entrada y tema claro
  - Nube en el dominio. Ricardo guardó VITE_SUPABASE_ANON_KEY en Pages. En studiare.com.mx cargan la tienda (Bioquímica y las dos materias de prueba), la ficha de materia y la pantalla de entrar. El proyecto de Pages ahora se llama studiare y las vistas previas siguen en <rama>.enarm-prototipo.pages.dev
  - Diseño. El logo del pie de la portada ya no se estira (14e095f0). El commit 1c2dc214 de claude/diseno-marca-2a0aa6 quedó integrado y publicado en 96c3c3ae. El commit 75ef047c (solo capturas) no se integra. El tema claro por omisión con botón en la barra superior (40dc4406) entró con cherry-pick como 2dc17b43
  - Permisos (migración 20261229000001_permissions_hardening, aplicada a la base real el 2026-12-10). La lectura directa de access_grants queda solo para el admin. admin_set_promoter y admin_revoke_promoter pasan por course_admin_gate. Nadie se da de alta como promotor ni se registra un pago a sí mismo. admin_list_users filtra por instructor. Un disparador deja solo al dueño cambiar requireMfa. El instructor entra a MFA_ROLES. El alta de promotor busca por correo y valida tasas. El menú de roles esconde Médico en pregrado. Revisado por Opus sin bloqueos
  - Pendiente de permisos. Hacerse dueño por SQL sigue sin dejar renglón en role_audit, porque un disparador sobre user_roles rompe pruebas que arman roles con update directo. Prender requireMfa en la base real pide el sí de Ricardo y va antes de nombrar admins
  - Pantalla Personas en /admin/personas (migración 20261229000002_person_log, aplicada el 2026-12-10). Busca una cuenta, cambia su rol, la da de alta o de baja como promotor y muestra su bitácora con admin_person_log. Revisado por Opus sin bloqueos en el SQL
  - Panel de admin, instructor y promotor. Avisos con palabras, confirmaciones antes de devolver y de cambiar un rol, baja de promotor con motivo, tablas que pasan a tarjetas en teléfono, Devoluciones como pestaña de Cursos, Repetir comisión en cada compra, Por cobrar en las órdenes pendientes y Mis comisiones con el saldo como cifra principal
  - Auditoría como alumno. Nota de devoluciones junto a Ir a pagar, Ver gratis en la clase de muestra, Repasar vacío con salida a Apuntes, migas y Volver al bloque en la clase, cuestionario que regresa a su clase, Mis cursos con jerarquía y Continuar donde te quedaste, fecha límite de devolución, enlaces a términos y privacidad en crear cuenta y Apuntes sin Caso clínico en pregrado. Sin hacer porque piden servidor. Ficha de OXXO y datos de SPEI en el pago pendiente, fecha de fin en la orden pagada y volver a la ruta de origen después de crear cuenta
  - Planes (migración 20261230000001_plan_scopes_ladder, aplicada el 2026-12-10). Alcance nuevo ai, Premium abre herramientas e IA sin cursos, Pro abre cursos y asesorías, has_ai_access para el servidor. 20261230000002_pro_ai agrega la IA a Pro. Ricardo confirmó el 2026-12-10 que el plan más alto incluye la IA, se aplicó a la base real ese día (80 migraciones en total, comprobado) y entró a deploy/a2.json. Precios y anual redondeado quedaron en docs/SUSCRIPCIONES.md, sin cargar en product_prices
  - Decisiones de Ricardo del 2026-12-10. Las suscripciones sí dan comisión. El promotor gana 20 por ciento por su recomendado directo y por todos los que lleguen a través de él. El alumno que recomienda a otro gana 10 por ciento de lo que compre su recomendado. Falta que diga si ese 10 por ciento es dinero o crédito, y falta construirlo. Pantalla Personas, adelante. Cloudflare Access, no. Biología celular se publica, las 9 clases sueltas van como curso aparte y Endocrinología por ejes va como bloque de Fisiología
  - Dispositivos. Ricardo pidió quitar el registro rígido de dos equipos y dejar una sola sesión a la vez. Como medida provisional la sesión madre puso en la base real device_policy.maxDevices en 5 y device_limits.maxChanges en 50, con su sí, y dio de baja el equipo viejo de su cuenta (user_devices id 3). Los valores para regresar son 2 y 3. requireCode sigue en true
  - Ricardo no pudo entrar el 2026-12-10 por el tope de correos por hora del correo integrado de Supabase (over_email_send_rate_limit en los registros de Auth). El remedio es conectar Resend como SMTP, paso 3 de docs/CORREO.md. Se le ofreció apagar requireCode por mientras y dijo que no
  - CI. src/engines/cardSearch.performance.test.ts falló dos veces en 96c3c3ae con 101 y 108 ms contra un tope de 100 y pasó en las demás ramas. Es una prueba de tiempo al límite en el servidor de CI. Sin corregir
  - Publicado el 2026-12-10 en studiare.com.mx con el sí de Ricardo (97c935b3). Permisos, auditoría, planes, panel de admin, Personas y tema claro. Nada de lo publicado necesita una migración sin aplicar. La bitácora de Personas ya responde desde que se aplicó la suya
  - Peso del arranque. El botón de tema importaba los textos de todos los carriles y el JavaScript inicial llegó a 337.9 KB contra un tope de 300. Ahora lee del núcleo y queda en 278.2 KB (e425aa36). Regla, lo que cuelga de AppShell importa de @/i18n/core, nunca de @/i18n/es-MX
  - Entrada y dispositivos (migración 20261231000001_device_single_session, aplicada el 2026-12-10). Una sola sesión a la vez en lugar del registro de dos equipos, con device_rules() nueva y device_policy() intacta. El enlace de recuperación solo abre el formulario de contraseña nueva si el token del enlace es el mismo que confirma el SDK. Tres rondas de revisión de Opus, la última sin bloqueos de seguridad. Las cuatro frases legales nuevas sobre dispositivos no se publican. src/i18n/legalDocs.ts se queda con el texto anterior en la integración y la propuesta vive en la rama p-entrada, hasta que Ricardo la apruebe. device_limits.maxChanges ya regresó a 3
  - Registro anticipado de Investigación (migración 20270101000001_course_waitlist, aplicada el 2026-12-10, bandera courseWaitlist apagada). Tarjeta Próximamente, formulario sin cuenta ni pago, lista y CSV para el admin. Revisado por Opus sin bloqueos para unir apagado. Antes de prender falta sumar el tratamiento al aviso de privacidad y subir su versión, y que Ricardo confirme las condiciones del descuento. Detalle en docs/REGISTRO_ANTICIPADO.md
  - Documento de contexto de Ricardo del 2026-12-10, posterior. El descuento del registro anticipado es 15 por ciento y vive en upcoming_courses. El formulario pide además semestre, universidad y especialidad de interés. El esquema próximamente con preventa debe servir para cualquier curso. La rama claude/materias-proximamente (hecha desde otra herramienta sobre una versión vieja) se absorbe en p-investigacion
  - Reglas nuevas de Ricardo. Lo nuevo va en rama aparte con vista previa en <rama>.enarm-prototipo.pages.dev y espera su sí antes de unirse a pregrado/integracion. Sin merge, sin publicar y sin migraciones en la base real sin su sí. Sin correos a nadie
  - Otros datos del documento. Sitio completo el 8 de enero y operación el 11. Planes renombrados Pro, Max y Ultra, con precios sugeridos que decide Paco y que solo van en product_prices. Referidos con 10 por ciento en créditos. Marca de agua contra piratería. Instructores Jos Millet (anatomía), Noé Ceballos (farmacología), Xavier Ríos (fisiología, prospecto) y Ricardo (metodología, investigación y estadística). Catálogo público con precios por tema, tarjetas de instructores y capturas reales los lleva la sesión del replanteo al estilo studiare.mx
  - Sin tomar. fix/audit-dependencias (ccf5d748) sube react-router y dompurify para dejar npm audit sin avisos altos. Pide instalar dependencias y una vuelta completa de e2e, así que va aparte. fix/diseno-marca-bundle (f59122a6) es el mismo arreglo que e425aa36
  - Segunda tanda publicada el 2026-12-10 con el sí de Ricardo (363304a5). Entrada y recuperación de contraseña, y la barra superior que a menos de 360 px se aprieta para que quepa el botón de tema. El e2e de 40dc4406 había fallado en 16 pruebas por ese desborde de 2 px y porque varias pruebas en oscuro daban por hecho que el tema seguía al sistema. Ahora eligen Igual que el sistema con followSystemTheme de tests/e2e/support/fixtures.ts. El e2e principal corre con VITE_AUDIENCE=enarm y en esta máquina su servidor no arranca a tiempo, se verifica en CI
  - main ya no es la versión del ENARM. Ricardo pidió llevar a main lo que esté listo y la sesión madre lo avanzó de 9c6e34dd a 363304a5. El main anterior quedó en la rama enarm/main-antes-de-pregrado. pages.yml corre al subir a main y construye sin VITE_AUDIENCE, así que rickymm2001-dev.github.io/Studiare.edu muestra pregrado. El dominio se sigue publicando desde pregrado/integracion en Cloudflare. Cada vez que se publique algo en pregrado/integracion se le pregunta a Ricardo si también lo quiere en main, no se sube por cuenta propia
  - Paso nuevo al cierre de cada tanda, pedido por Ricardo. Después de check, sql y e2e y antes de publicar, una auditoría con usuarios simulados. Skills ui-test (pruebas adversarias en navegador, su CLI browse se instala cuando toque), om-synthetic-users (panel de personas, se usa como método) e impeccable (crítica estética, solo sus guías). Contra la app local con la nube simulada o una base local con datos de prueba, nunca contra la base real ni creando cuentas en producción. Unas 12 personas en 2 corridas (alumno nuevo en teléfono, alumno que compra, quien olvida su contraseña, instructor, admin). Todo hallazgo se marca como sintético, se corrige lo que se repite y se anota aquí. Todavía no se ha corrido
  - Base real, 2026-12-10. Con el sí de Ricardo la sesión madre aplicó cinco migraciones con el conector de Supabase, en este orden. permissions_hardening, person_log, plan_scopes_ladder, device_single_session y course_waitlist (esta última como va en b620006c). schema_migrations quedó con 79 filas, comprobado desde esta sesión. Reporta además las 21 funciones con el cuerpo idéntico al de los archivos, plan_scopes con plus tools, premium ai y tools, pro all_courses y tools, device_policy ya sin maxDevices, device_limits.maxChanges de regreso en 3, access_grants_select solo para el admin, el disparador platform_settings_mfa_guard presente, upcoming_courses con investigacion al 15 por ciento y 14 días, course_waitlist vacía y la bandera courseWaitlist apagada
  - Regla que sale de ahí. La migración 20270101000001_course_waitlist ya no se edita. Todo cambio de esquema del registro anticipado va en un archivo de migración nuevo. Lo mismo vale para las otras cuatro
  - Ya no queda migración sin aplicar. Sin prender. courseWaitlist, que pide antes el aviso de privacidad y su sí, y requireMfa. Aviso previo del asesor de Auth, la protección de contraseñas filtradas está apagada
  - e2e de 363304a5. La parte principal pasó completa, con lo que las 16 fallas del botón de tema quedaron resueltas. En la parte de pregrado fallaron 3, todas de tests/e2e/pregrado/admin.spec.ts y por selectores de la prueba. En el teléfono Compras es una lista de tarjetas y no una tabla, y en Productos la prueba pulsaba el botón de tema porque también empieza con Cambiar. Corregido en 908cbc26, pendiente de confirmar en CI
  - Noche del 2026-12-10 al 11. Ricardo pidió avanzar sin parar y dejar para las 9 am lo que pida su sí. Nada se publicó en el dominio, nada se aplicó a la base real y no se envió ningún correo
    - Registro anticipado unido a p-a1-acceso en 03d7d5ef con la bandera courseWaitlist apagada. check, sql y e2e en verde. La sesión madre avanza main a ese commit
    - Dependencias en la rama p-dependencias (80adcddb). Sube react-router a 8.5.4 y dompurify a 3.5.1 y fija unzipper. audit, check, sql y e2e en verde, unida a p-a1-acceso. Quedan 19 avisos moderados, debajo del umbral. El node_modules local sigue con las versiones anteriores porque lo comparten todas las carpetas de trabajo y no se instala con agentes corriendo, así que para estas dos librerías manda CI
    - Comisiones sobre suscripciones, solo diseño y pruebas, en la rama p-comisiones-suscripciones (6aa2c093), sin unir. docs/COMISIONES_SUSCRIPCIONES.md, migración 20270105000001_subscription_commissions y su prueba. check y sql en verde. Dos banderas apagadas por ausencia, subscriptionCommissions para el dinero del promotor y subscriptionCredits para los créditos del alumno. El promotor gana su porcentaje directo sobre cada factura pagada de toda su red, usando la raíz que user_attribution ya guarda. Quien invitó gana 10 por ciento en un credit_ledger nuevo que solo se agrega. Falta el reembolso parcial desde el webhook, que hoy no llega
    - Entrada (rama p-entrada-sesion-unica, 0110cff5), unida a p-a1-acceso con check, sql y e2e en verde. Se quitó del cliente lo de equipos llenos (DV002, device_full, estado full), que el servidor ya no puede dar. Se conservan el código por correo en equipo nuevo, el aviso de sesión abierta en otro equipo y el freno de cambios, que solo actúa si el admin prende blockSwitching. Mensajes nuevos para contraseña equivocada o correo sin cuenta, correo sin confirmar (manda el código ahí mismo), tope de correos por hora y enlace vencido. Después de crear cuenta o entrar se regresa a la pantalla de origen, solo con rutas internas (src/data/cloud/returnPath.ts)
    - Hallazgos de auditoría (rama p-hallazgos, 455fbf28), unidos a p-a1-acceso con check y sql en verde. Cuatro migraciones nuevas, sin aplicar a la base real
      - 20270103000001_role_audit_direct. Un disparador deja en role_audit, con origen direct, todo cambio de rol hecho fuera de set_user_role. La pantalla Personas lo muestra como alguien con acceso directo a la base. No registra el borrado de filas de user_roles, y quien tiene SQL puede apagar la marca de sesión
      - 20270103000002_delete_my_data_waitlist. Borrar mis datos quita también el registro anticipado de la cuenta, y el hecho sin sesión con su correo solo si el correo está confirmado. Nunca quita el registro que hizo otra cuenta. Lleva delete, así que se aplica con la herramienta de despliegue y no con el conector
      - 20270103000003_my_order_access. Función de lectura my_order_access con el fin del acceso de cada orden y su capa de datos en src/data/catalog/orderAccess.ts
      - 20270103000004_course_payment_instructions. Guarda solo el enlace de la ficha de OXXO o de los datos de SPEI que aloja Stripe, nunca la referencia ni la CLABE. Lo escribe el webhook con payment_intent.requires_action y lo lee el alumno con my_payment_instructions. Capa de datos en src/data/catalog/paymentInstructions.ts, que solo acepta enlaces https de stripe.com. No cubre las compras del carrito
      - La prueba de velocidad de Buscar tarjetas usa un tope de 250 ms solo en CI y conserva 100 ms en local. La prueba de carga diaria de Repasar lleva margen en su última espera, porque falló una vez en CI
      - Revisión independiente con Opus. Encontró que los datos de SPEI se escondían al día siguiente con la orden todavía pendiente, y que el borrado por correo no pedía correo confirmado. Las dos cosas quedaron corregidas con su prueba. Mejoras que no se hicieron. Guardar la fecha del aviso para que uno viejo no pise el enlace, y un tercer estado en my_order_access para el acceso que todavía no empieza
      - Falta pintar, porque cae en pantallas que rehace la sesión del replanteo. La fecha de fin en Mis compras y el botón Ver mi ficha en el pago pendiente. Se le pasó por mensaje
    - Contenido en la base real. La sesión madre cargó seis materias con el sí expreso de Ricardo, con el conector y por piezas con huella md5. Conteos que reporta. anatomia-i con 3 bloques, 7 clases y 7 videos. anatomia-ii con 2 bloques, 17 clases, 19 videos y 1 cuestionario sin preguntas, como viene en el origen. biologia-celular-y-molecular con 5 bloques, 19 clases, 20 videos, 10 cuestionarios y 86 preguntas. fisiologia con 3 bloques, 1 publicado, 11 clases, 6 cuestionarios y 37 preguntas. inmunologia con 2 bloques, 5 clases, 6 videos, 1 cuestionario y 10 preguntas. estudios-de-laboratorio con 1 bloque, 3 clases y 3 videos. Todas publicadas, con productos visibles a 12 meses y sin precio. No comprobado desde esta sesión
    - Tanda verificada. p-a1-acceso en 767924ec pasa check, sql, e2e y audit, que deja de fallar por primera vez. Trae el registro anticipado apagado, las dependencias, la entrada con una sola sesión y los hallazgos. Los commits que siguen solo tocan este archivo
  - Madrugada del 2026-12-11, segunda cola del relevo. Nada se publicó, nada se aplicó a la base real, ningún correo salió. Cada pieza vive en su rama y ninguna está unida a p-convergencia salvo donde se dice
    - Entrada con Google y Apple. Rama p-entrada-google-apple (abc84292, check, sql, e2e y audit en verde). Une claude/acceso-google-apple sobre p-convergencia y conserva la entrada de una sola sesión. Cinco choques, todos de texto y de pruebas. El aviso de enlace vencido sigue con sus dos salidas y nombra al proveedor. La descripción de Entrar ya no dice correo y contraseña y sigue avisando que entrar aquí cierra la otra sesión. googleSignIn y appleSignIn nacen apagadas en los tres entornos
    - Revisión independiente del servidor de p-replanteo (a125f55f), solo lectura, con Opus. Sin hallazgos graves. Tres medios, un contracargo perdido después de un reembolso parcial del carrito conserva el acceso, un instructor puede sobrescribir su foto ya publicada sin nueva revisión, y el uso apartado de un cupón se libera mientras un pago por SPEI todavía puede llegar. Ocho menores. Todo se mandó a la sesión del replanteo con archivo y línea, y el informe completo quedó en las notas compartidas de las sesiones
    - Revisión de seguridad de pagos y accesos ya publicados, con Opus. Sin hallazgos graves ni medios. Siete menores en docs/revisiones/seguridad-pagos-2026-12-11.md, rama p-seguridad-pagos. Uno corregido con prueba, la migración 20270107000001_admin_access_gate hace que dar y quitar accesos a mano pase por la misma puerta y las mismas validaciones que el panel. Sin aplicar a la base real
    - Plantillas de correo. Rama p-plantillas-correo. Las tres de cuenta (confirmar, código de equipo nuevo, recuperar contraseña) y las de compra (pago recibido con acceso, ficha de OXXO o datos de SPEI, ficha vencida que es nueva, cuenta migrada) con el mismo diseño, código de seis dígitos grande y modo oscuro. Vistas previas con datos falsos en docs/correo-vistas/index.html, se abren con doble clic. Ningún correo se envió. La ficha vencida no tiene quién la encole todavía
    - Guía de apertura. Rama p-guia-apertura (63501038), docs/GUIA_DE_APERTURA.md. Doce bloques en orden con casillas, separando lo de Ricardo y lo de Paco, con las etiquetas de qué pide el sí de Ricardo y qué puede hacer una sesión. Trae 17 dudas donde dos documentos del repo se contradicen
    - Textos legales. Rama p-legal-pendientes (b0adead4, check, sql, e2e y audit en verde). Tres commits que se aceptan por separado, dispositivos con una sola sesión, el registro anticipado en el aviso de privacidad, y la versión del aviso a 2026-12-11 con docs/legal/CAMBIOS-2026-12-11.md para el abogado
    - Panel del admin. Rama p-admin-menores (bc585088). Catorce correcciones menores, fechas con año y hora de Mérida, estados en español, el foco regresa al cerrar una confirmación, Devoluciones dice qué pasó después de cada acción y no deja pulsar dos veces, el aviso de cerrar un corte sale dentro del corte
    - Choque de numeración por resolver al unir. La migración de comisiones sobre suscripciones (rama p-comisiones-suscripciones) y la del blog del replanteo llevan las dos la versión 20270105000001. Hay que renumerar la de comisiones
    - Segunda convergencia, publicada. p-convergencia-2 (963fff9b, check, sql, e2e y audit en verde) parte de p-replanteo con su arreglo de la prueba sin red (d40aee18) y une p-entrada-google-apple con las dos banderas apagadas, p-admin-menores, p-seguridad-pagos, p-plantillas-correo y p-guia-apertura. La sesión madre avanzó main y pregrado/integracion a ese commit y el dominio lo sirve desde las 03:09. La migración admin_access_gate quedó en 20270107000001, porque 20270106000001 ya es la de transcripciones, y la de comisiones sobre suscripciones pasó a 20270108000001 en su rama (f710202b), con lo que el choque con la del blog quedó resuelto. Siguen fuera p-legal-pendientes, que espera la aprobación de Ricardo, y p-comisiones-suscripciones, que es solo diseño. Ninguna migración posterior a 20270101000001 está aplicada a la base real
  - Pendientes para las 9 am, cada uno con la recomendación
    - Aplicar a la base real las migraciones que ya pide lo publicado. La base sigue con las 80 de antes, la última es pro_ai (lista leída a las 03:40 del 2026-12-11, solo lectura), y el dominio ya sirve 963fff9b. Faltan once. Las cuatro de hallazgos 20270103000001 a 20270103000004, las seis del replanteo (20270102000001_coupons, 20270102000002_course_cart, 20270103000005_instructor_profiles, 20270104000001_partial_exam, 20270105000001_blog y 20270106000001_lesson_transcripts) y 20270107000001_admin_access_gate. Mientras no estén, lo que use esas tablas o funciones (cupones, carrito, perfiles de instructor, examen parcial, blog, transcripciones) falla en producción. Recomendación, sí, aplicarlas en orden de versión con el plan a2 de la herramienta de despliegue, porque el código publicado ya las espera. Tres llevan la palabra delete en su texto (coupons, delete_my_data_waitlist y partial_exam), así que van con la herramienta de despliegue y no con el conector; no revisé si esos delete corren al aplicar o solo viven dentro de funciones. Pide el sí expreso de Ricardo
    - Publicar en studiare.com.mx. pregrado/integracion sigue en 363304a5. Recomendación, subir 767924ec o el commit de solo documentos que le sigue. Trae el registro anticipado apagado, las dependencias al día, la entrada con una sola sesión y los hallazgos. Lo único visible para el alumno son los mensajes nuevos de entrada y el regreso a la pantalla de origen
    - Prender courseWaitlist. Recomendación, todavía no. Antes va el aviso de privacidad con el tratamiento de esos datos y su versión nueva, y las condiciones del 15 por ciento
    - Comisiones sobre suscripciones. Recomendación, prender solo el dinero del promotor cuando esté el reembolso parcial en el webhook y conteste el abogado sobre el riesgo de parecer esquema multinivel. Los créditos del alumno quedan apagados hasta que exista dónde verlos y canjearlos, porque el plan abre el 11 de enero sin créditos
    - Comisiones, lo que falta decidir. En qué se usan los créditos (recomendación, solo en cursos de pago único y hasta la mitad del precio). Si se paga cada factura sin límite de tiempo o solo los primeros 12 meses (recomendación, sin límite, como ya dice el plan). Si los cursos pasan también a 20 por ciento en toda la red, porque hoy pagan 10 al segundo nivel (recomendación, dejarlos como están). Plazo de devolución de los planes, que no existe (recomendación, 8 días)
    - Frases legales de dispositivos. Siguen las cuatro frases propuestas en la rama p-entrada. Recomendación, aprobarlas, porque el texto publicado todavía habla de dos dispositivos y la base ya no los limita. Frase opcional que se sumaría, «podemos limitar cuántas veces cambias de dispositivo al día para proteger tu cuenta», cierta solo si se prende blockSwitching
    - Endocrinología por ejes. Sus 3 clases (lesson c60-l153 a l155, con los cuestionarios q175 a q177 y 24 preguntas) ya vivían en Bioquímica, bloque endocrinologia-bioquimica, y la carga no las movió. El bloque fisiologia/endocrinologia-por-ejes quedó vacío y oculto, con su producto sin mostrar. Recomendación, moverlas a Fisiología como ya había decidido Ricardo el 2026-12-10, con un paso explícito, porque legacy-load.ts con --extras no reubica una clase que ya existe en otra materia
    - Anatomía II, clase Ganglios basales (lesson c36, asset l96). Trae duration_seconds 133860, un error de captura del origen. Recomendación, corregir el dato en la base con la duración real del video, que hay que leer del origen
    - Ocultar prueba-uno y prueba-dos del catálogo público /cursos (revisado en el código de 963fff9b, sin tocar la base). Sí hay forma desde el panel y no pide migración ni SQL. Con la cuenta de admin, menú Contenido (/instructor/materias), abrir la materia y oprimir «Esconder». Eso llama a instr_set_status, que deja pasar al admin, y pone la materia en estado hidden. El catálogo solo lista materias en published (src/data/catalog/storeCatalog.ts y la política subjects_select_anon), así que la materia y sus bloques dejan de verse para visitantes y alumnos. Es reversible con «Publicar» en la misma pantalla, y quien ya tuviera acceso lo conserva. Ojo, el interruptor «Mostrar en la tienda» de Productos no sirve para esto, porque solo quita el precio y el botón de compra y la materia sigue listada. Borrar no se puede porque ya están publicadas. Recomendación, que Ricardo las esconda desde el panel cuando termine de usarlas en la prueba de compra
    - Materias de prueba y funciones de compra. prueba-uno y prueba-dos siguen publicadas y las funciones de compra aún no están publicadas, lo que pide el guion tercera-vuelta.ps1 con el token de Ricardo. Recomendación, correr el guion y después ocultar las dos materias de prueba, para que la tienda muestre solo materias reales
    - Aplicar a la base real las cuatro migraciones 20270103000001 a 20270103000004. Recomendación, sí, después de publicar. La 1, la 3 y la 4 pueden ir con el conector y la 2 con la herramienta de despliegue porque lleva delete. Para que la 4 sirva hay que publicar de nuevo la función payment-webhook-stripe y prender el evento payment_intent.requires_action en el webhook de Stripe
    - blockSwitching, el freno de cambios de equipo. Recomendación, dejarlo apagado. El aviso al admin de muchos cambios ya existe sin frenar a nadie
    - Unir la entrada con Google y Apple. Recomendación, sí, unir p-entrada-google-apple a p-convergencia. Las dos banderas nacen apagadas, así que nada cambia a la vista hasta que Google y Apple estén configurados en Supabase
    - Textos legales y versión del aviso. Recomendación, aprobar los tres commits de p-legal-pendientes y mandar al abogado docs/legal/CAMBIOS-2026-12-11.md. Subir la versión hace que cada alumno con cuenta acepte el aviso otra vez, y hoy hay pocas cuentas. Va antes de prender courseWaitlist
    - Migración 20270107000001_admin_access_gate. Recomendación, unir p-seguridad-pagos y aplicarla junto con las cuatro 20270103. No lleva delete ni drop
    - Factura de un plan cobrada por menos que su precio (m2 de la revisión de seguridad). Recomendación, anotar un incidente sin quitar el acceso, así un descuento dado a mano en Stripe queda a la vista. Falta construirlo
    - Contracargo parcial en un plan quita el periodo completo y en un curso no quita el acceso (m6). Recomendación, dejarlo como está
    - Plantillas de correo. Recomendación, unir p-plantillas-correo y pegar las tres de cuenta en el panel de Supabase cuando se conecte Resend. Un solo correo para pago recibido y acceso activado, como está. Conectar la ficha vencida pide una migración y un disparador, recomendado, con su sí
    - Guía de apertura. Recomendación, unir p-guia-apertura y que Ricardo conteste sus dudas, sobre todo quién será admin para cargar precios, a nombre de quién quedan el dominio y Bunny, y si se venden planes el 11 de enero
    - Panel del admin. Recomendación, unir p-admin-menores. Quedan para decidir una confirmación con monto antes de Registrar transferencia en Devoluciones (recomendado), buscar compras por alumno o correo (pide servidor) y mostrar el título del curso en vez de su clave en Registro anticipado (pide servidor)
    - Hallazgos medios del servidor del replanteo. Recomendación, que esa sesión corrija los tres antes de activar cupones y perfiles de instructor
    - Auditoría con usuarios simulados de esta tanda. No se corrió. La skill om-synthetic-users pide que una persona confirme la composición del panel antes de arrancar y no tiene modo sin supervisión, y en el repo no hay entrevistas ni datos reales para armar a las personas, así que todas saldrían marcadas como supuestas. Panel propuesto para que Ricardo solo diga sí. Alumno migrado de studiare.mx que entra por primera vez con su correo, alumno nuevo que llega desde la ficha de un curso con ganas de comprar, alumno que cambia de teléfono a computadora, alumno que olvidó su contraseña, y uno al que el tema le importa poco. Dos corridas, sobre crear cuenta, entrar, código en equipo nuevo, sesión cerrada en otro equipo y mensajes de error. Recomendación, correrla una vez sobre la entrada ya unida y dejar el resto para cuando el replanteo tenga la cara nueva, porque las pantallas actuales del alumno se van a rehacer
    - Prender requireMfa antes de nombrar admins, activar la protección de contraseñas filtradas en Auth y conectar Resend como SMTP. Recomendación, las tres, en ese orden de urgencia inverso. Primero Resend, porque sin él el tope de correos por hora vuelve a dejar fuera a quien entra
    - Encender lo del replanteo. Todo está publicado y apagado. Cada función se enciende aplicando su migración a la base real (pide el sí de Ricardo) y luego prendiendo su bandera en `platform_settings`, clave `feature_flags`, sin volver a publicar. Las migraciones van en el orden de `deploy/a2.json` y la herramienta de despliegue salta las que ya estén. Orden recomendado, de menor a mayor riesgo
      - 1. Perfil de instructor. Migración `20270103000005_instructor_profiles`. Bandera `instructorProfiles`. Al prenderla la portada cambia la lista provisional por los perfiles que el admin apruebe. Antes van las cuatro de relevo, `20270103000001` a `20270103000004`, que no llevan bandera
      - 2. Transcripción de la clase. Migración `20270106000001_lesson_transcripts`. Bandera `lessonTranscript`. Sin IA, el instructor sube los subtítulos
      - 3. Blog. Migración `20270105000001_blog`. Bandera `blog`. Falta para buscadores la función de Cloudflare y el mapa del sitio
      - 4. Simulador de parcial. Migración `20270104000001_partial_exam`. Bandera `partialExam`. Sin IA, con las preguntas que ya publicó el instructor
      - 5. Reseñas. Migración `20261227000001_reviews_booking`. Bandera `courseReviews`. Solo reseña quien tiene acceso vigente
      - 6. Carrito y cupones. Migraciones `20270102000001_coupons` y `20270102000002_course_cart`, y publicar la función `create-cart-checkout` y de nuevo `payment-webhook-stripe`. Bandera `courseCart`. Recomendación, al final y primero en modo de prueba de Stripe. Los dos menores de la revisión del servidor ya quedaron en código, tope de 10 intentos fallidos de código por alumno y hora (un cupón apagado, futuro o vencido contesta igual que uno que no existe) y un reembolso total hecho a mano en Stripe antes del aviso de pago cancela la compra y el pago que llegue después no da acceso. Queda una decisión de Paco, el cobro mínimo (`minChargeMxn`), y un caso sin cubrir, un reembolso parcial a mano antes del aviso de pago, que se revisa a mano en Stripe
      - 7. Planes con IA (Max y Ultra). Falta escribir una migración chica para que `ai_whoami` y `ai-proxy` reconozcan el plan con `has_ai_access`. Sin ella la IA sigue saliendo solo por el camino anterior. Recomendación, escribirla en la siguiente tanda
      - Sin migración. Tarjetas desde tus archivos, bandera `fileCards`. Todo corre en el navegador del alumno
      - Sin precio cargado, el catálogo dice «Sin venta por ahora» y la ficha no ofrece comprar. Los precios los carga Paco en `product_prices` desde el panel
  - Sesión de la portada pública, noche del 2026-12-10 al 11 (D-153). Ricardo le encargó el catálogo público con precios, las tarjetas de instructores y las capturas reales, y autorizó por mensaje unir, publicar y migrar sin esperar ("si quiero que hagas merge, deploy y migraciones siempre"). Correos a alumnos y Stripe en modo real siguen sin autorizar
  - Tercera tanda publicada el 2026-12-11 (96d7730e), con todo el CI en verde, e2e incluido. Trae lo que p-investigacion tenía hasta b620006c (registro anticipado apagado), las dependencias sin avisos altos de npm audit (dompurify 3.5.1, react-router 8.5.4 y unzipper 0.12.5 por override), las tres pruebas e2e del panel de cursos al día y las pruebas de tiempo en su propio paso. Comprobado después en studiare.com.mx, portada y tienda responden, sin errores de página y sin la palabra ENARM. main no se tocó
  - Pruebas de tiempo. Los archivos *.performance.test.ts ya no corren junto con las demás pruebas, donde la carga de la máquina los hacía fallar a ratos (cardSearch llegó a 105 ms contra un tope de 100). Corren solos y en serie con npm run test:performance, que npm run check llama al final. Los topes no cambiaron
  - Rama claude/catalogo-publico. El catálogo de la portada lista los bloques de cada materia con su precio del servidor y enlaces a sus fichas. Sección Instructores (bandera landingInstructors, apagada en producción). Sección Así se ve por dentro con dos capturas reales de Bioquímica tomadas de studiare.com.mx sin cuenta (npm run capturas:portada). Skill find-skills en .claude/skills, pedida por Ricardo
  - Hallazgos al leer producción sin cuenta el 2026-12-11. La tienda ya tiene siete materias reales (Anatomía I y II, Biología celular y molecular, Bioquímica, Fisiología, Inmunología y Estudios de laboratorio), todas sin precio, así que la portada y la tienda dicen Sin venta por ahora en cada una. Materia de prueba Uno y Materia de prueba Dos siguen visibles en la portada y en la tienda. Ricardo ya dijo que se escondan. No se hizo porque el conector de Supabase pide su aprobación en pantalla para correr SQL y los tokens de Cloudflare y de la API de Supabase del entorno no sirven
  - Detalle de contenido que salió en las capturas. Una clase de Bioquímica, bloque Carbohidratos, dice glucogenólosis en su título, donde va glucogenólisis. Viene así del sitio anterior. Se corrige en el panel del instructor
  - Sin sesión, la ficha de un bloque sin oferta dice También puedes comprar de otra forma aunque nada esté a la venta. Se resuelve solo cuando haya precios. Queda anotado, sin corregir
  - Auditoría con usuarios simulados de la portada, 2026-12-11. Primera vez que se corre el paso nuevo. Dos corridas con 6 personas cada una (12 en total), sobre capturas y texto de la app local con la nube simulada, en computadora y en teléfono. Todo lo que sigue es sintético, no son alumnos reales. No se usaron los skills ui-test, om-synthetic-users ni impeccable, que no están instalados en esta sesión. Se siguió su método con dos subagentes
  - Auditoría, lo que se repitió en las dos corridas y quedó corregido. El plegable de bloques no avisaba que adentro están los bloques y sus precios, ahora lo dice mientras está cerrado. Un bloque sin precio quedaba en blanco, ahora dice Con la materia completa cuando la materia sí se vende. Sin ningún precio en toda la vitrina, Sin venta por ahora se habría repetido en las nueve tarjetas, ahora sale un solo aviso arriba del catálogo. La captura de computadora no se leía en el teléfono, ahí queda solo la del teléfono. La portada no decía que hay clase de muestra, ahora cada materia que la tiene lo dice
  - Auditoría, lo que se repitió y queda sin corregir porque es de antes o pide decisión. En el teléfono la barra de arriba no tiene menú ni enlace al catálogo. La franja marino con los nombres de las materias parece un menú y no lleva a nada, y nombra cinco materias cuando la tienda tiene siete. Instructores sin foto, grado ni semblanza no dan confianza, y dos de sus materias (Farmacología y Metodología) no están en el catálogo. Las capturas solo enseñan listas, faltan la clase, el cuestionario y el repaso. La barra fija deja ver el texto que pasa por detrás. Vocabulario sin explicar para quien no es alumno (repaso espaciado, bloque)
  - Corrección del 2026-12-11 (0bfcaf26). Las capturas vivían en public/landing/capturas y rompían la prueba de src/i18n/landing.test.ts, que vigila que en public/landing solo estén la foto declarada del creador y la del héroe. Se movieron a public/portada/capturas, y las fotos de instructores irán en public/portada. La prueba no se tocó. npm run check completo en verde después (8601 pruebas y las 11 de tiempo)
  - Rama claude/acceso-google-apple (D-154), montada sobre claude/catalogo-publico. Entrar con Google y con Apple en Entrar y Crear cuenta de pregrado, con las banderas googleSignIn y appleSignIn apagadas en los tres entornos. La escribió un subagente en siete commits y esta sesión revisó el diff completo. Sin migraciones, sin tocar el servidor ni los textos legales. La guía para activar cada proveedor está en docs/SUPABASE.md y lo que falta de Ricardo en docs/PENDIENTES_DE_RICARDO.md
  - Acceso con Google y Apple, lo que no se pudo verificar. No se probó Google ni Apple reales, solo los simulados. Tampoco el amr real que pone Supabase a esas sesiones, del que depende que no se pida código en un equipo nuevo. Los nombres de los menús de la consola de Apple salen de la guía vigente de Supabase y no de la consola
  - Cuarta tanda publicada el 2026-12-11 (0bfcaf26), con todo el CI en verde, e2e incluido. Es la rama claude/catalogo-publico con avance directo a pregrado/integracion. Verificado en studiare.com.mx sin cuenta y solo leyendo, en computadora y en teléfono. Nueve materias y 24 bloques, lista abierta en pantalla ancha y cerrada en el teléfono, un solo aviso de sin venta, las dos capturas cargan desde portada/capturas, Instructores apagado, cero menciones del ENARM y cero errores de página. main no se tocó
  - Auditoría con usuarios simulados del acceso con Google y Apple, 2026-12-11. Dos corridas con 6 personas cada una (12 en total), sobre capturas y texto de la app local con la nube simulada y las dos banderas prendidas, en computadora y en teléfono. Pantallas Entrar, Crear cuenta, el regreso tras cancelar en Apple y Completa tu registro tras Google. Todo lo que sigue es hallazgo sintético
  - Auditoría del acceso, lo que se repitió en las dos corridas y quedó corregido. No se decía qué pasa si ya tienes cuenta, ahora debajo de los botones dice que con el mismo correo entras a esa misma cuenta, y con Apple pide elegir Compartir mi correo (Supabase une las identidades que comparten un correo verificado, revisado en su documentación). Tras cancelar en el proveedor el alumno caía en la portada con un aviso sin siguiente paso, ahora el aviso trae Volver a intentar, que lleva a Entrar. Al llegar por primera vez con la bandera recién prendida salía encima del formulario el aviso Hay una configuración nueva, ahora las banderas googleSignIn y appleSignIn se aplican solas en pregrado y no piden recargar
  - Auditoría del acceso, lo que se repitió y queda sin corregir porque es de antes o pide decisión de Ricardo. El resumen del aviso en Completa tu registro dice Es un borrador para revisión del abogado y aun así se pide aceptarlo (texto legal, no lo edita la sesión). Completa tu registro en pregrado sigue mostrando permisos y palabras del ENARM (Party, duelos, XP, hipótesis del tutor, puntaje oficial, código de influencer) y es largo para quien solo quería entrar, vale igual para quien se registra con correo. Los botones van debajo del formulario con un separador pequeño. En el teléfono, Crear una cuenta cae en un renglón aparte en Entrar
  - Auditoría del acceso, lo que salió en una sola corrida y queda anotado. El menor de 18 años no tiene salida ni explicación. No se aclara que la cuenta es del alumno aunque pague otra persona. Salir sin completar no dice qué pasa con la cuenta. El alias no trae ejemplo
  - Estado del acceso con Google y Apple al amanecer del 2026-12-11. La otra sesión unió claude/acceso-google-apple (hasta 3471df8f, con las correcciones de la auditoría) en su segunda convergencia y eso ya está publicado en pregrado/integracion (963fff9b), con las dos banderas apagadas. Esta rama se puso al día con dos uniones de pregrado/integracion (9cbbf8a8 y 963fff9b). En los choques se tomó la versión publicada
  - Lo único que esta rama trae de más sobre lo publicado. Los botones de Google y Apple guardan la pantalla de origen antes de salir al proveedor, para que el alumno vuelva ahí al terminar, igual que con el correo (la pieza de regreso al origen de la otra sesión ya cubría a Google, pero nadie guardaba la ruta desde los botones). Con su prueba unitaria. Se publica con avance directo cuando su CI quede verde
  - CI de la noche, pruebas inestables que no son de estos cambios. scripts/deploy/plans.test.ts agotó su minuto una vez en 891b5674 (la otra sesión ya le subió el tope a 180 s). tests/e2e/theme-dark.spec.ts:109 falló en escritorio en 0f6c3e08, con una corrida de 51 minutos contra 34 de costumbre, y pasó al repetir solo el trabajo fallido. La misma prueba salió inestable en 9cbbf8a8

Contrato que B1 sigue (lo fijó la segunda revisión de Opus)
- La orden lleva su id en la metadata del cobro, para encontrarla desde un reembolso o una disputa
- Pago confirmado. mark_order_paid y después siempre grant_for_order, también si contesta already_paid. Con closed, refunded o disputed no hay acceso
- Ficha vencida o pago fallido. close_pending_order, solo por lo que diga Stripe y nunca por un reloj propio
- Reembolso total. revoke_for_order con refund. Disputa perdida. revoke_for_order con chargeback. Abrir una disputa no cambia el acceso

Pendientes que dejaron las revisiones
- D1 (panel de instructor). Sus funciones security definer que escriban el catálogo o lesson_assets se saltan los disparadores de protección, así que deben repetir esas comprobaciones. El cliente debe listar columnas, porque select * falla sobre subjects, blocks y lessons. Falta el id provisional del video mientras se codifica, limpiar videos reemplazados y traer la duración al terminar la codificación
- A2 (despliegue). El plan de pregrado con las tres funciones de video y las de cobro, con su verify_jwt
- B2 resuelto. Una disputa ganada regresa la orden a pagada
- La subida de video no pide el dispositivo activo, igual que la política de escritura de F1. Se acepta así
- Antes de volver a prender el ENARM. Los cobros de curso viven en payments con purpose course. trial_already_used, el canje de referido y el reembolso sin id de cobro cuentan cualquier cobro y deben filtrar por purpose. billing_refund_payment no debe tocar un cobro de curso (la interfaz ya esconde el botón)
- Analítica. payments_analytics descarta los cobros de curso hasta que alguien agregue ese valor a su lista
- A2 (despliegue). Sumar la función lesson-file con verify_jwt y la migración 20261216000001_course_store.sql
- D1 (panel de instructor). La subida de PDF e imágenes va por una función del servidor que arma la ruta <lesson_id>/<uuid>.<ext>, porque el instructor ya no puede escribir storage_path
- Despliegue. Supabase numera cada migración con el segundo en que llega y dos en el mismo segundo chocan en schema_migrations. Pasó en la primera corrida real de b11. La herramienta ya espera y reintenta
- Despliegue. Un proyecto vacío necesita antes las 17 migraciones viejas (20261002 a 20261021), que ningún plan lleva. El proyecto real ya las tiene
- Despliegue. bank_sync_cron programa bank-sync cada hora en el proyecto real. Mientras la función no se publique y falte project_url en Vault, esa llamada falla sin efecto
- Despliegue. Las funciones y los secretos no se han publicado. Faltan también la dirección y la llave pública de Supabase en la vista previa de Cloudflare, y la dirección de la vista previa en las permitidas de Supabase
- CI. Un push nuevo cancela el e2e que venía corriendo en la misma rama, así que e2e solo termina en las corridas que se dejan solas
- CI. tests/enarm-en-pausa/features/settings/PrivacySection.test.tsx falló una vez por tiempos y pasó al repetir. Sin corregir
- E2 resuelto en P1. Botón de reintentar, prueba del contracargo con la orden borrada y vista del promotor
- D1. La limpieza de archivos del cubo (sweep) solo corre cuando un instructor borra algo. El candado del último cuestionario quedó resuelto en P1
- B1 y B2. Los nombres de los eventos de Stripe no se han verificado contra Stripe en modo prueba
- A2 (despliegue). Sumar la función course-refund con verify_jwt y las migraciones 20261217000001 a 20261222000001. Subir a 24 horas la vigencia del código de correo de Supabase antes del correo de la migración, porque el enlace para crear contraseña vive lo que viva ese código
- M2 carga real. Después de crear cada cuenta llamar a mark_arrived_alone con la razón migration, para que ningún alumno migrado quede atribuido a un promotor. E1 ya los trata como llegó solo si tienen un acceso de origen migración
- E2 (comisiones). Sin comisión cuando la huella de la tarjeta o el correo de facturación coincide con quien invita. Las reversas cuelgan de on_course_order_reversed, que B2 llama una sola vez por orden revertida
- D1 (panel de instructor). Los cuestionarios siguen el contrato de docs/CUESTIONARIOS.md
- D2. Los precios de planes mensuales o anuales están bloqueados en el panel hasta validarlos contra Stripe. Los accesos que vienen de una compra no se quitan desde el panel, solo con una devolución
- B2 en modo prueba de Stripe. Confirmar que OXXO no se reembolsa por la API, cómo se reembolsa SPEI y si el dinero llega al banco del alumno o a su saldo en Stripe, y los nombres de los avisos de reembolso fallido y de disputa. Hoy son supuestos, anotados en docs/STRIPE.md
- B2. orders_guard quedó redefinido en la migración de devoluciones con la transición de disputada a pagada. Si F1 cambia esa función hay que mantener las dos alineadas

Lo que dejó el primer paso por el CI (2026-12-09)
- El SQL corre en su propio trabajo (sql) y sus errores salen como anotaciones, que se leen sin sesión. En esta máquina no hay Postgres, así que el SQL se verifica subiendo la rama
- Corregido. audience.ts tronaba fuera de Vite y las pruebas de punta a punta no arrancaban. Una prueba del smoke salía a internet. La lista de migraciones que se repiten traía un salto de línea escrito como texto. Las pruebas SQL anteriores a A1 chocaban con la regla nueva de dispositivos (device_policy_setup.sql la afloja para ellas después de comprobar el valor por defecto). Una expresión regular de F1 pasaba del máximo de 255 repeticiones de Postgres. La pantalla de entrar no dejaba el aviso del tercer equipo al administrador
- Pendiente. npm run audit:high falla por avisos nuevos en dompurify, react-router, hono y @hono/node-server, que piden subir de versión mayor. Va como tarea aparte
- Resuelto el 17 de diciembre de 2026. public/og-image.png ya no trae la palabra ENARM (scripts/generate-og-image.ts)

Preguntas para Ricardo que no frenan
- Comisiones y a quién se parece el comprador. Hoy se niega la comisión cuando el correo de la cuenta del comprador es el del promotor, porque el cobro no guarda la huella de la tarjeta ni el correo de facturación. Recomendación, dejarlo así para abrir y sumar la huella de la tarjeta después
- Comisiones, cortes. No se puede cerrar un corte nuevo mientras el anterior no esté pagado o abandonado, y las órdenes en disputa quedan fuera del corte. Recomendación, dejarlo así
- Instructor, ventas al cambiar de dueño. Si una materia cambia de instructor, las ventas y lo que se le deba siguen al dueño actual. Recomendación, dejarlo así y resolver los cambios a mano, que serán raros
- Instructor, qué puede hacer. Solo borra lo que nadie ha comprado, no crea materias (las crea el administrador) y para publicar una clase necesita al menos un contenido. Recomendación, dejarlo así
- Importación de alumnos, cursos que comparten bloque. Un curso viejo de tres clases o más da el bloque completo solo si es el único curso de ese bloque. Si no, da sus clases una por una. Recomendación, dejarlo así, porque nadie recibe contenido que no pagó
- Cuestionarios. Después de cada envío el alumno ve las respuestas correctas y puede repetir sin límite. Recomendación, dejarlo así, porque son para estudiar y no para calificar
- Borrar la cuenta y volver. Para que nadie cambie de promotor borrando su cuenta se guarda una huella cifrada de su correo, sin el correo. Hay que mencionarlo en el aviso de privacidad. Quedó como pregunta 23 para el abogado
- Devolución rechazada. El alumno no puede volver a pedirla, pero el administrador sí puede reabrirla con una nota. Recomendación, dejarlo así
- Devolución y lo visto sin registro. Si hubo entregas de video y el avance quedó en cero, la solicitud pasa a revisión manual en lugar de aprobarse sola. Recomendación, dejarlo así
- Quién tiene Apuntes y Repasar al abrir, si Plus sigue escondido. Hoy cualquier acceso vigente a un curso las abre (hasToolsAccess en src/data/catalog/coverage.ts, una sola función). La alternativa es que solo Plus las abra. Recomendación, dejarlo como está
- Si bajar un PDF cuenta como consumo para la devolución. Hoy la regla del 10 % solo mira el video. Recomendación, que una descarga mande la devolución a revisión manual (lesson_file_count ya la cuenta). Se decide en B2
- La tienda pide cuenta. Sin sesión solo se ven las materias en la portada. Si se quiere la tienda completa sin sesión hay que sumar sus rutas a las públicas
- Al borrar su cuenta un alumno, sus órdenes pagadas se borran con ella. Para la contabilidad y las comisiones conviene conservarlas sin el alumno. Recomendación, conservarlas anónimas
- La versión del aviso de privacidad sigue en 2026-10-22b. Conviene subirla cuando el abogado cierre el texto
- El plan dice que la integración pasa a main cada noche en verde. No se ha hecho, porque subir a main publica la app
- Prueba gratis del ENARM. Hoy comprar una clase de pregrado la gastaría, porque cuenta cualquier pago. Recomendación, que las compras de curso no la gasten
- Recompra anticipada. Hoy no se puede volver a comprar algo cuyo acceso sigue vigente. Si se quiere permitir renovar antes de que venza, falta decidir cuántos días antes y que el acceso nuevo empiece donde termina el actual. Recomendación, permitirlo 30 días antes y sumar al final

## Replanteo de estructura (rama p-replanteo, docs/REPLANTEO_ESTRUCTURA.md)

- Estado al 2026-12-11 de madrugada. Todo vive en la rama `p-replanteo`, con `main` (80adcddb) ya unido. Nada está en `pregrado/integracion` ni publicado. Falta el sí de Ricardo
- Etapa 2, cara nueva. Menú, tipografía Inter, portada, catálogo con buscador y portadas por materia, ficha del curso, dock claro en el teléfono y planes Pro, Max y Ultra. Hecho
- Etapa 2, carrito y cupones. Servidor (migraciones 20270102000001 y 20270102000002, función create-cart-checkout) y pantallas (carrito, resultado, panel de cupones del admin) tras la bandera `courseCart`, apagada. Hecho en código, sin aplicar a la base real. Detalle y riesgos abiertos en docs/CARRITO_Y_CUPONES.md
- Etapa 3, la clase como centro (docs/CLASE_COMO_CENTRO.md). Pantalla de clase con panel de Temario, Apuntes y Tarjetas, minuto guardado por línea y salto al minuto, fallas del cuestionario a tarjetas con deshacer, Estudio agrupado por curso e Inicio nuevo. Hecho
- Decisiones técnicas. El menú de cuenta es un panel propio sin la librería de menús y el contador del carrito se carga aparte, para caber en los 300 KB del arranque. Las partes del video se numeran desde 1
- Etapa 3, cierre. «Ver en la clase» desde el repaso, «Continuar» con la última clase vista en ese dispositivo, las tarjetas de repaso del Inicio en un solo bloque y el recorrido guiado de pregrado. Hecho
- Etapa 4. Simulador de parcial cronometrado sin IA (docs/SIMULADOR_DE_PARCIAL.md, migración 20270104000001, bandera `partialExam`), perfil público de instructor con sección en la portada y pestaña en la ficha (docs/INSTRUCTORES_RESENAS_COMPRAS.md, migración 20270103000005, bandera `instructorProfiles`), Mis compras en el menú de cuenta sin migración nueva, y reseñas con estado vacío y reintento. Hecho, banderas apagadas
- Etapa 5. Blog público con editor en el panel (docs/BLOG.md, migración 20270105000001, bandera `blog`), Markdown propio sin HTML crudo, cabecera y datos estructurados por entrada. Hecho, bandera apagada. Falta la pieza de Cloudflare para que Google lea la entrada sin ejecutar la página
- Error corregido de la etapa 4. El simulador de parcial había sobrescrito `src/features/exam/ExamScreen.tsx`, que es del ENARM en pausa. Se restauró intacta y el simulador vive en `src/features/partialExam`. Lección, lo nuevo de pregrado nunca va en una carpeta que ya tiene pantallas del ENARM
- Pruebas de punta a punta. Las de la clase y el cuestionario ya distinguen teléfono (pestañas) de escritorio (panel). Nuevas, exam.spec, blog.spec e instructors.spec. Capturas 29 a 37 de lo nuevo en capturas-pregrado
- La migración de instructores se renumeró a 20270103000005 porque `p-a1-acceso` usa 20270103000001 a 4
- Etapa 6. Transcripción de la clase sin IA (docs/TRANSCRIPCION.md, migración 20270106000001, bandera `lessonTranscript`), con subtítulos que sube el instructor, búsqueda, salto al minuto y frase a tus apuntes. Tarjetas desde archivos del alumno (docs/TARJETAS_DESDE_ARCHIVOS.md, bandera `fileCards`), PDF, Word y PowerPoint leídos en el navegador, con la cita literal y en borrador. Hecho, ambas banderas apagadas
- Convergencia del 2026-12-11. `origin/p-convergencia` (9cbbf8a8, portada pública D-153 y entrada con una sola sesión) unida en `p-replanteo`. En la portada manda la estructura del replanteo y se suman «Quién te da clase» provisional (`landingInstructors`) y «Así se ve por dentro». En entrar y crear cuenta manda lo de relevo. `CatalogSlot` queda en el repo sin usarse en la portada
- Revisión independiente del servidor (sesión de relevo). Sin hallazgos graves. Corregidos los tres medios, contracargo tras un reembolso parcial del carrito, foto de instructor que se podía cambiar sin revisión y cupón apartado por SPEI (7 días). Los menores van en los pendientes de docs/REPLANTEO_ESTRUCTURA.md
- Peso de arranque. Tras la unión pasó de 300 KB en GitHub. Se acortaron las descripciones de las banderas y las rutas dejaron de importar los textos del carrito. Queda en 296.8 KB. Lección, un archivo de rutas solo importa direcciones (shellNav o publicPaths), nunca un carril de textos completo
- Pruebas al cierre de la convergencia. Punta a punta en local, 208 pasan y 2 se saltan a propósito, en computadora y teléfono. La captura de la portada en teléfono no se pudo tomar completa porque la página ya es muy larga para la herramienta
- Sigue. Etapa 7 (pruebas, Stripe real, importar alumnos, publicar), la auditoría con usuarios simulados de esta tanda, retomar las capturas de «Así se ve por dentro» con el catálogo nuevo y la fecha de fin de acceso en Mis compras
- Preguntas abiertas para Ricardo, con el valor en uso. Un cupón por compra y sin créditos, la devolución no libera el uso del cupón, cupones solo para cursos, máximo 10 cursos por compra, las fallas del cuestionario se vuelven tarjetas solas con aviso y deshacer, y los apuntes y tarjetas se quedan con el alumno cuando vence su acceso

## Rediseño de la portada por Ricardo (rama p-rediseno-portada)

- Estado al 2026-12-14, publicado en pregrado/integracion por pedido de Ricardo. Punta a punta de pregrado en local, 216 pasan y 2 se saltan a propósito. Ricardo editó las láminas 9, 10 y 11 de `docs/rediseno/Studiare-pantallas.pptx` (el archivo vive fuera del repo, en la carpeta de trabajo) y pidió replicarlas tal cual y publicarlas. Commit 57c99b16
- Qué cambió en la portada. Barra con Nuestro método, Blog (solo con la bandera `blog`) y ¿Quiénes somos? (solo si hay sección de instructores). Héroe sin antetítulo, con el título a todo lo ancho y tres datos. Franja de materias con Investigación como próximamente. Catálogo con tres tarjetas propias y herramientas en tres columnas
- En la portada este rediseño manda sobre docs/REPLANTEO_ESTRUCTURA.md donde no coincidan, porque es posterior y lo dibujó Ricardo
- Decisiones. Las tarjetas de curso de la portada ya no usan `CourseCard` del catálogo. El precio por clase y por curso completo salen del catálogo público y el descuento del curso próximo sale de `public_upcoming_courses`, nada va en el código. «Acceso ilimitado» del dibujo se cambió por los meses reales de la oferta. El azul claro `#19A3F1` del dibujo se cambió por `--lm-sky-ink` donde lleva texto, con el sí de Ricardo, para pasar el contraste de axe
- Segunda vuelta del 2026-12-14, pedida por Ricardo al ver el sitio. Las tres tarjetas del catálogo de la portada son por materia. Biología celular y molecular y Bioquímica (`FEATURED_SUBJECT_SLUGS` en `landingData.ts`, y si falta alguna entran las que siguen), con precio por clase y por curso completo de la materia, y enlace al catálogo filtrado. La tercera es el curso próximo del servidor y, si no hay, Investigación con Próximamente, sin enlace ni descuento. El texto bajo el título cambió a «Aprende mejor en menos tiempo…». Punta a punta de pregrado en local, 215 pasan, 2 se saltan y 1 inestable ajena que pasó al reintento (compra con teclado en teléfono)
- Visto en producción. Ninguna materia tiene precio cargado, así que las tarjetas dicen «Sin venta por ahora», y el catálogo público muestra «Materia de prueba Uno» y «Dos». Son datos de la base, no se tocaron
- Pendiente de Ricardo. El texto de la tercera columna de herramientas repite el de la primera. Blog sigue apagado, así que su enlace no sale en la barra
- Tercera vuelta del 2026-12-14, láminas 29 a 36. Resultado de la compra (`/compra/resultado`, pedido suelto y carrito) con el bloque al centro de la pantalla y cada renglón centrado, y el título de pago recibido dice «¡Gracias por tu pago!». Pantallas de entrada (`/acceso/registro`, `/acceso/entrar`, `/acceso/recuperar`) con marco nuevo en `AuthFrame` y `authFrame.css`, sin barra superior. Isotipo, título y explicación, dos pestañas Regístrate e Inicia sesión que son enlaces, raya marino en medio y el formulario a la derecha con cajas redondas de borde azul cielo. Google y Apple van lado a lado y su nota pasó bajo las pestañas (`ProviderNote`). Recuperar, el código y la contraseña nueva van en una columna al centro. Abajo, Volver a la portada y el botón de modo oscuro con su texto (`ThemeToggle` con `caption`). En el teléfono todo baja a una columna
- Lo que las láminas no dibujan y se conservó porque sin eso no funciona o lo pide una regla. El botón Crear cuenta y la casilla de 18 años, el botón Entrar y el enlace Olvidé mi contraseña, Enviar otro código en el paso del código, y Cancelar al elegir la contraseña nueva (cierra la sesión de recuperación). La contraseña nueva ahora se escribe dos veces. Se corrigió «a tu rimo» por «a tu ritmo», el título de la lámina 36 (repetía el de la 35) quedó «Elige tu contraseña nueva», y la pestaña apagada va en un gris que sí se lee (#6b7480) en vez del gris muy claro de la lámina
- Textos compartidos que cambiaron. El campo del código dice «Código» y su botón «Enviar» en todos los pasos que piden código (verificar correo, equipo nuevo, recuperar y la contraseña del alumno migrado). En Playwright el botón se busca con `exact: true`, porque «Enviar otro código» también empieza con Enviar
- Regla nueva en CLAUDE.md, pedida por Ricardo el 2026-12-14. Los cambios que él pide se confirman con commit y se publican en pregrado/integracion y en main sin preguntarle. Siguen pidiendo su sí las migraciones a la base real, Stripe en modo real y los correos a alumnos
- Ojo para otras sesiones. El `node_modules` compartido por junction (Studiare-p-a1) no trae `@fontsource-variable/inter`, y ahí fallan `tsc -b`, `vite build` y las pruebas de seguridad que construyen
- Registro anticipado con código de descuento, pedido de Ricardo del 2026-12-14 (docs/REGISTRO_ANTICIPADO.md, sección Código de descuento por correo). Sus tres decisiones. El tope de 50 vale para las dos cosas (correo solo a los primeros 50 registros y código que se acaba a los 50 usos), el código vale solo para Investigación, y se activa todo de una vez.
- Lo construido. Migración `20270108000001_waitlist_early_code.sql` (código, tope y contador en `upcoming_courses`, lugar apartado en `course_waitlist`, destinatario `recipient_waitlist` en la cola, función `waitlist_email_recipients` solo del servidor, tipo de correo `waitlist_early_code`). Plantilla del correo y `send-emails` que toma su destinatario de la función nueva. El formulario pide solo nombre, correo y motivo. El aviso de privacidad describe el registro y sube a 2026-12-14, así que quien aceptó una versión anterior lo vuelve a aceptar.
- Lo que queda apagado hasta activarlo. Sin `early_code` no sale ningún correo y sin la bandera `courseWaitlist` no se ve nada. El orden para activar está en la guía (primero `send-emails`, luego la migración, luego el código y las condiciones, luego la bandera y el envío). El cupón se crea al abrir el curso, porque su alcance se fija al crearlo y la materia todavía no existe.
- Sin verificar en esta computadora. La migración y su prueba `supabase/tests/waitlist_early_code_test.sql` solo corren en GitHub (aquí no hay Postgres). Riesgo conocido, el correo del registro no se verifica y alguien podría gastar los 50 lugares con direcciones inventadas.
- Activación en la base real, 2026-12-14, con el sí de Ricardo y el código INVESTIGA15. Ensayo de la migración y su prueba dentro de un bloque que se deshace, sin fallas. Migración `waitlist_early_code` aplicada, código y condiciones puestos, función `send-emails` publicada (versión 1, un solo archivo empaquetado desde 207695dd) y `project_url` guardada en Vault, que faltaba. La función contesta 401 sin ficha y 503 con ella porque faltan `RESEND_API_KEY`, `EMAIL_FROM` o `APP_URL` en los secretos de las funciones, que pone Ricardo. La bandera `courseWaitlist` sigue apagada hasta entonces. Ningún correo enviado, cola vacía.
- Registro anticipado prendido en producción, 2026-12-14. Ricardo puso los secretos de Resend, `send-emails` contesta 202 y la bandera `courseWaitlist` quedó en true. La portada publicada lleva al formulario, comprobado en studiare.com.mx sin enviar nada. Falta ver llegar el primer correo real, crear el cupón INVESTIGA15 al abrir el curso y el aviso de apertura.
- Registro anticipado probado de punta a punta en producción, 2026-12-14. Ricardo hizo el primer registro, el correo con INVESTIGA15 salió a los 13 segundos al primer intento y confirmó que le llegó. Van 1 de 50 lugares. Pendiente, el cupón al abrir el curso y el aviso de apertura.
- Cuarta vuelta del 2026-12-14, láminas marcadas Editada hasta la 53 (pedido de Ricardo, revisadas una a una con el control de cambios contra la versión anterior del PowerPoint). Lo que pasó a la página
  - Portada (lámina 12). Sección nueva «Todo tu estudio en una sola pantalla» con la imagen de la clase que Ricardo puso en su lámina (`public/portada/capturas/visor-clase.webp`, recortada como él la recortó) y la leyenda visible «Imagen de muestra de una clase de Bioquímica». Va después de las herramientas y antes de los cuatro pasos. Salieron las dos capturas viejas, `realScreens.json`, `scripts/landing-captures.ts` y el script `capturas:portada`
  - Portada (lámina 14 tachada). Salen la sección de instructores y el enlace «¿Quiénes somos?». El perfil de cada instructor sigue en su página
  - Barra con sesión (guía lámina 3). Enlaces repartidos parejo entre el buscador y los botones de la derecha. En la barra clara de pregrado ya no van la racha ni el nivel (siguen en Progreso). El icono del carrito solo sale con la bandera y si trae algo
  - Barra del visitante (láminas 3, 18 y 23). Blog y luego Cursos, alineados con los de la barra con sesión. En teléfono el logotipo se recorta a su isotipo para que quepan Blog, Cursos, el carrito, Entrar y Crear cuenta. Bajo 360 px Blog se oculta para que no se salga la barra con algo en el carrito (medido a 320, 360 y 390 px)
  - Carrito (lámina 27). La columna derecha son dos tarjetas (cupón, resumen y forma de pago, y luego Ir a pagar con el aviso de devoluciones). Los renglones ya no llevan la etiqueta de tipo
  - Mis compras vacío (lámina 47) y página no encontrada (lámina 87) van al centro de la pantalla
  - Guía (láminas 2 a 4). Los precios se escriben «4321 MXN», sin signo de pesos ni separador de miles (`t.billing.price`). El subtítulo de cada pantalla ya no va en cursiva
  - Catálogo nuevo (lámina 18), en `src/features/catalog/next/CourseCatalog*`. Árbol de cursos, unidades y clases a la izquierda y una tarjeta por materia con precio por clase y por curso completo. El número de evaluaciones sale de los cuestionarios publicados y solo lee de qué clase, unidad o materia cuelga cada uno
  - Ficha de curso nueva (láminas 20 y 23), en `src/features/catalog/next/CourseScreen*`, `CourseUnits.tsx` y `CourseCartBox.tsx`. El curso es la materia completa, con sus unidades y clases y la caja Tu carrito. `/cursos/:materia` la pinta y `/cursos/:materia/:bloque` lleva a ella con esa unidad abierta (`?unidad=`)
  - Clase (láminas 48, 49 y 52), en `src/features/lesson`. Migas materia y clase, píldora de clase anterior y siguiente, franja de video con el panel de Apuntes y Tarjetas a la derecha y la columna de botones del editor, Cuestionarios y Materiales debajo. Sin acceso, el aviso centrado con la compra de la clase y los enlaces de regreso
- Decisión de esta vuelta. Catálogo y ficha nuevos dependen del carrito, así que solo se ven con la bandera `courseCart` prendida. Apagada, todo sigue como antes. En la base real ya están las migraciones `coupons` y `course_cart` y la función `quote_course_cart`, pero falta publicar `create-cart-checkout` y prender la bandera, que piden el sí de Ricardo
- Distinto a las láminas a propósito. Azules claros de enlaces y de la banda «¡Impulsa tu aprendizaje!» un tono más oscuros para pasar contraste AA. Botones de 44 px. Iconos de lucide en lugar de emojis. El enlace activo de la barra del visitante es el de la pantalla abierta (la lámina marca Blog en Cursos)
- Señalado a Ricardo. Sin la etiqueta de tipo, en el carrito no se lee si un renglón es clase, unidad o curso. Tope de 10 renglones del carrito contra comprar clase por clase. La ficha ya no deja elegir forma de pago (queda en el carrito). La clase con acceso pierde temario, descripción y Volver al bloque. Sin acceso, el texto ofrece bloque y materia pero sus enlaces se tacharon (lámina 53). La lámina 52 aún dice bloque y materia. La lámina 9 conserva ¿Quiénes somos? en el menú. Montos de ejemplo distintos para Bioquímica (3500 y 2500). Láminas 31 a 35 con el mismo título. «Acceso ilimitado» contra 12 meses
- Pendiente técnico. `docs/CLASE_COMO_CENTRO.md` describe el Temario del panel, que ya no existe. El conteo de evaluaciones vive en `src/features/catalog/next` y conviene moverlo a `src/data/catalog`. La columna de botones del editor se acomoda desde `lesson.css` sobre el marcado de `OutlineEditor` (una prueba avisa si cambia), lo limpio sería una prop de maqueta
- Pruebas de esta vuelta, en la copia local con la nube simulada. Tipos, lint y rendimiento (11) en verde. En la cobertura fallan 9 de 9459 que no son de este cambio (cuatro por tiempo bajo carga que pasan solas, `gitignore.test.ts` porque la copia no es repo git y `pages-workflow.test.ts` por la conversión de rutas del bash de Windows). Punta a punta de pregrado con 216 que pasan y 2 que se saltan a propósito. Las pruebas del carrito ahora agregan la unidad desde la ficha nueva del curso y las de la clase esperan las pestañas nuevas
- Auditoría con usuarios simulados, 2 corridas de 6 personas sobre capturas de la app local con la nube simulada, computadora y teléfono. Todo hallazgo es sintético. Lo que repiten tres o más personas. Falta el precio por unidad en la ficha y el catálogo, y «Solo con el curso» no explica por qué. La clase sin acceso promete bloque y materia y solo vende la clase, con pago directo fuera del carrito. El carrito no dice si un renglón es clase, unidad o curso. «Incluido por tiempo limitado» se lee como acceso temporal. La portada promete simuladores y el temario a un lado de la clase. El editor de apuntes tiene botones solo de icono. Falta contacto y quién da las clases. Todo eso sale de las láminas o de decisiones de Ricardo, así que se le señala y no se cambia. Se corrigió la barra del visitante a 320 px. Lo demás que vieron (video negro, marcas de agua encimadas, imagen de la portada en blanco en la captura de página completa por su carga diferida, la pestaña Instructor sin datos) es del ambiente de prueba
- Bandera `courseCart` prendida en producción el 2026-12-14 con el sí de Ricardo («Sí, préndelo»), con un merge sobre `feature_flags` de `platform_settings`. Antes se revisó en la base real que existen `quote_course_cart`, `my_checkouts`, `my_checkout_status` y `my_access`, que anon y authenticated leen las columnas de vitrina de `quizzes` (41 publicados) y que `product_prices` está vacía, así que todo dice «Sin venta por ahora» y nadie llega a pagar
- El cobro sigue sin publicarse, a propósito. En Supabase no están `create-cart-checkout`, `create-course-checkout`, `course-refund`, `lesson-file`, `lesson-file-upload` ni `lesson-video-upload`, y `payment-webhook-stripe` es la versión 23 de octubre, anterior a los cursos. Antes de cargar el primer precio hay que publicar esas funciones, volver a publicar el webhook (cambio en Stripe real, pide el sí de Ricardo), suscribir el webhook a `refund.created` y `refund.updated`, poner `minChargeMxn` en el ajuste `course_cart` y hacer una compra de prueba. Sin `lesson-file` la descarga de materiales de la clase falla en producción
- Comprobado en studiare.com.mx el 2026-12-14 a las 16:56 hora de México, con la versión de 7105776e. `/cursos` ya muestra el catálogo nuevo con el árbol de cursos y unidades, y la imagen de la clase de la portada carga. Quien ya tenía abierta la app ve la versión anterior hasta que el service worker se actualiza al volver a entrar. En la consola de un visitante sale un 401 de `my_access`, que la app trata como sin sesión
- Cobro de cursos con Mercado Pago, pedido por Ricardo el 2026-12-14 («Quiero activar mercado pago, vamos a hacerlo ahorita mismo»). Checkout Pro para el carrito y para el panel de compra de un curso, detrás de la bandera nueva `courseMercadoPago`. Migración `20270109000001_course_cart_mercadopago.sql`, `courseCartMercadoPago.ts` en las Edge Functions y las pantallas del carrito, del resultado y de Mis compras. Cómo funciona y los pasos de activación en `docs/MERCADOPAGO.md`, sección Carrito de cursos
- En Mercado Pago Developers quedó la aplicación de Checkout Pro con producción activa y el webhook de Pagos hacia `payment-webhook-mercadopago`. Los dos secretos los pone Ricardo
- Pruebas de la base corridas en PGlite (Postgres en WASM) dentro de la carpeta temporal de la sesión, porque en esta máquina no hay psql. Pasan course_cart_mercadopago, course_cart, course_checkout, course_refunds, coupons, function_grants y las demás de cursos. Falta correr `npm run test:sql` completo en una máquina con Postgres
- Lo que queda abierto. `open_course_order` (orden suelta, solo Stripe) no cierra una compra de Mercado Pago vencida y puede contestar pending_overlap hasta que el alumno vuelva al carrito. Un segundo pago de la misma compra en Mercado Pago queda como incidente y se devuelve a mano. El aviso no manda el correo de ficha pendiente, porque Mercado Pago ya manda la ficha por correo
- Pruebas de esta vuelta, en la copia local con la nube simulada. Tipos y tipos de las funciones en verde. Lint de los archivos cambiados en verde (el lint completo se quedó sin memoria, con unos 500 MB libres en la máquina). Vitest de datos, carrito, compra, tienda, admin, configuración, textos, funciones y arquitectura, 4022 de 4025, las 3 que fallan son `gitignore.test.ts` porque la copia no es repo git. Rendimiento 11 de 11. Punta a punta de pregrado (tienda, acceso, alumno y admin) 99 que pasan y 1 que se salta a propósito
- La auditoría con usuarios simulados no se corrió en esta vuelta, por la memoria baja de la máquina. El cambio visible es una sola opción de pago y un mensaje de pago pendiente, detrás de la bandera. Queda pendiente para la próxima tanda, junto con la primera compra real
- Activado el 14 de diciembre de 2026 con el sí de Ricardo («Sí, actívalo cuando pasen las pruebas»). Código en adfa1e9f. Migración course_cart_mercadopago aplicada a la base real, con las 9 funciones idénticas al repo (md5 del cuerpo) y las reglas y permisos revisados. create-cart-checkout v1 con verificación de JWT y payment-webhook-mercadopago v14 sin ella, subidas desde el panel de Supabase como un solo archivo armado con rolldown. Las dos contestan 401 sin sesión o sin firma. Bandera courseMercadoPago prendida en feature_flags
- Falta para cobrar de verdad. Ricardo pone precio a un producto en /admin/cursos/productos (hoy hay 0 precios), hace una compra barata, revisa que llegue el acceso y la devuelve desde su panel de Mercado Pago
- El mismo día, a pedido de Ricardo («hazlo ya»). La cuenta administracion@studiare.com.mx pasa de alumno a admin por SQL en user_roles (el disparador user_roles_audit_direct lo anota). Ya son 4 admins, sin dueño y sin segundo factor, con requireMfa apagado (bloque 5 de la guía de apertura sigue pendiente). En Mercado Pago Developers, el webhook de producción suma el evento Planes y suscripciones al de Pagos (legacy), con la misma URL y la misma firma secreta
- Pantalla Precios, a pedido de Ricardo el 2026-12-14 («Está demasiado impráctico. Hazlo más sencillo y más predictivo», con el estilo de sus láminas). La pestaña Productos y precios pasa a llamarse Precios, en la misma ruta `/admin/cursos/productos`, y deja de ser una tabla larga de productos. Tiene un buscador que sugiere cursos, unidades y clases mientras se escribe, sin acentos ni mayúsculas. La lista de cursos dice cuánto le falta a cada uno («Faltan 3 precios») y abre sola el primero que tenga pendientes. La tarjeta del curso tiene franja azul y título grande, como el catálogo, y una tabla «Precio (MXN)» con curso completo, cada unidad y sus clases, cada uno con su casilla con el precio vigente. Sugiere la suma de las clases para la unidad y el curso («Usar la suma»), ofrece «Mismo precio para cada clase» y guarda todo junto con una sola confirmación. Lo que aún no se vende se crea al guardar su precio, con los meses de acceso más comunes del curso, y se muestra en la tienda. Meses, visibilidad e historia quedan en Ajustes de cada renglón. Lógica pura en `src/features/admin/prices/pricesModel.ts`, ajustes en `CourseProductSettings.tsx`. Sin migración, arma el árbol con `listSubjects`, `listBlocks` y `listLessons`. El servidor simulado de punta a punta ahora da la materia como contexto de una clase, igual que `admin_list_products` en la base
  - La lista de cursos cuenta todo lo publicado del árbol, no solo lo que ya se vende, y deja fuera los borradores, que dicen «No necesita precio todavía». Arriba va el total («Faltan N precios en X cursos de Y»)
  - Avisos antes de guardar, en la fila y en la confirmación. Unidad o curso más caro que sus clases sueltas, curso más barato que una unidad, cambio de más del doble o de menos de la mitad contra el precio anterior y clase muy lejos de las demás del curso. El ahorro del paquete sale como dato
  - El precio parejo llena solo las clases vacías. Cambiar las que ya tienen precio es otra acción con su número. Cada fila cambiada tiene «Deshacer» y cada casilla dice MXN
  - La confirmación lista cada cambio con antes y después, y dice qué se pone a la venta por primera vez, qué sigue escondido y con cuántos meses de acceso. El aviso de guardado sale junto al botón, con «Ver la tienda como alumno» y «Seguir con» el siguiente curso pendiente. Ajustes abre bajo su fila y su botón dice «Guardar ajustes»
  - Lo escondido sin precio, que es como nacía todo lo creado con la pantalla anterior, se pone a la venta al guardar su primer precio, con sus propios meses. Lo escondido que ya tenía precio sigue escondido y la confirmación lo dice. Lo encontró la sesión de auditoría de los paneles
  - Peso de arranque. Se había pasado por décimas (300.6 KB de 300) porque el menú y las rutas importaban todos los textos de los paneles. Ahora importan solo direcciones y etiquetas desde `src/i18n/lanes/panelsNav.ts`, igual que `examPaths.ts`
  - Plan de despliegue. La migración 20270109000001_course_cart_mercadopago, ya aplicada al proyecto real con el cobro de Mercado Pago, faltaba en `deploy/a2.json` y en su prueba. Ya está sumada
  - Auditoría con 12 personas simuladas en 2 corridas [SYNTHETIC], sobre capturas de la app local con la nube simulada. Se corrigió lo que se repitió en las dos (montos incoherentes 12 de 12, Ajustes lejos 12 de 12, precio parejo que pisaba 11 de 12, sin total global 9 de 12, sin ver la tienda 8 de 12, aviso de guardado fuera de vista 7 de 12). Quedan para la sesión de auditoría de los paneles la fila de 9 pestañas y la promesa de «quién lo hizo» en la historia, que guarda el id y no el nombre. Pendiente preguntar a Ricardo si la clase de muestra se cobra
- Administración y Panel del instructor, cada uno en una sola pantalla, a pedido de Ricardo el 2026-12-14 («une en una sola todo lo que puedas unir en una sola y elimina todo lo que estorbe»)
  - `/admin` es un tablero con paneles que se abren ahí mismo (Cursos y precios, Personas, Ventas, Cupones, Promotores y comisiones, Cursos próximos, Reseñas, Perfiles de instructores, Blog, Avisos y Ajustes). Arriba va «Por atender» con devoluciones, cobros por revisar, facturas y avisos. Los que dependen de una bandera apagada no salen
  - `/instructor` es un tablero con Mis cursos, Mis alumnos, Mis ventas, Mi página de citas y Mi perfil. Cada curso tiene una sola página (`/instructor/materias/:id`) donde la clase se abre en su renglón con video, archivos, cuestionarios y preguntas, y se puede esconder desde ahí
  - Las direcciones viejas llevan a su panel (`MOVED_PANELS` en `src/i18n/lanes/panelsNav.ts`, la parte que va después de # dice cuál). Código en `src/features/shared/panels`, `AdminBoardScreen.tsx` e `InstructorBoardScreen.tsx`. Los textos de los tableros viven en `src/i18n/lanes/boards.ts`, que no entra al JavaScript inicial
  - Cada panel pide sus datos al abrirse, no antes. `Card` pierde su marco dentro de un panel (`cardNesting.ts`), salvo con `framed`
- Nada de la página de pregrado habla del ENARM. El código se conserva y vuelve con `VITE_AUDIENCE=enarm` (D-152)
  - Salen de la vista las direcciones del ENARM (simular, examen, Party, tutor, encuesta, área del médico), los mazos precargados (tampoco se bajan sus archivos), las ramas y subespecialidades en Repasar, el XP y la racha al repasar, el interruptor de modo enfoque, las preguntas al día, la meta de la racha, y los ajustes de negaciones, opciones por pregunta y retroalimentación del simulador
  - Una cuenta vieja que seguía mazos del ENARM conserva el dato guardado, pero en pregrado no los ve ni los repasa (`followedDeckIds`). Los repasos, la semana de Progreso y el perfil guía ya no usan la fecha del ENARM (`studyDeadlineFor` en `src/config/exam.ts`). Antes ninguna tarjeta podía pasar del 13 de septiembre de 2027 y la exigencia subía el mes previo, aunque el alumno no presentara ese examen
  - Cambió el texto de un permiso, «Mejora con tus datos sin nombre». En pregrado ya no menciona a los médicos, los percentiles ni el puntaje oficial. Pide menos que antes, así que no se vuelve a pedir
  - La página de registro anticipado sigue preguntando por la residencia, porque Ricardo la pidió así
  - `tests/e2e/pregrado/sinEnarm.spec.ts` recorre la página como visitante, alumna, alumna con tarjetas, instructor y administración, abre todo lo plegado y falla si sale una palabra del ENARM
- Menos repetido y menos vacío en lo demás que se revisó pantalla por pantalla
  - Mazos muestra cada mazo una sola vez, con sus botones y sus cifras en su fila. Antes salía en «Cifras por mazo» y otra vez en «Tus mazos»
  - Configuración acomoda sus tarjetas en dos columnas sin huecos
  - Ajustes de Administración deja a la vista solo el registro y el interruptor de correos. Invitar, pausar un tipo de correo y las pruebas técnicas van plegados, y los 4 correos del ENARM no se listan
  - Cursos próximos lista solo las respuestas que alguien dio
- Panel de Administración según las láminas que Ricardo editó (2026-12-15, láminas 2 a 11 de `Studiare-paneles.pptx`), con dos rondas de preguntas aprobadas («Sí a todas»). El panel del instructor sale con su diseño actual, porque esas láminas las edita después
  - Tablero. Gráfica de ventas y alumnos por periodo (1D a MAX), ventas por instructor con regalía y balance, y Avisos. Los paneles con algo pendiente van en amarillo. Avisos y Configuración salen de la derecha y en Configuración nada cambia hasta «Guardar cambios»
  - Cursos y precios. Buscador y lista de cursos a la izquierda, y a la derecha instructor, precio por clase, meses y una sola tabla con muestra, estatus, meses, sumar y precio. «Guardar como borrador» guarda precios que solo ve el admin. Salen la historia de precios y la pantalla aparte de «Mostrar en la tienda»
  - Aprobación de contenido. Lo nuevo de un instructor queda pendiente hasta que el admin lo aprueba, por clase o curso completo. Sin precio no se aprueba, salvo una clase de muestra. Lo ya publicado sigue publicado. Los cuestionarios no esperan a nadie
  - Personas. Tabla con rol y promotor editables, ficha del alumno con cursos, dispositivos e historial, y ficha del instructor con semblanza y foto que se solicitan, autorizan u ocultan. Nombre completo y universidad se piden al registrarse y en Perfil, opcionales
  - Cupones se editan (todo menos el código) y se eliminan conservando sus compras. Promotores con comisión de primer y de segundo nivel editables, corte automático el día 1 y pago del saldo completo con referencia. Encuestas sobre próximos cursos con alta, edición, lista de registros y CSV
  - La regalía de la plataforma y entre quiénes se reparte viven solo en la base y las captura el admin en Configuración. No se escriben aquí porque el repositorio es público
  - Base. Siete migraciones nuevas, de 20270110000001 a 20270111000004, con sus pruebas. El orden y lo que hay que revisar antes están en `docs/DESPLIEGUE.md`. `send-emails` se publica antes de 20270111000004
  - Aplicado a la base real el 2026-12-15 con el sí de Ricardo, que pegó las siete juntas en el SQL Editor porque la confirmación del conector vencía sin mostrarse. Se registraron en el historial como 20261215222054 a 20261215222100. La estructura quedó idéntica a la de la prueba local (67 de 67 grupos, 87 funciones), con 85 clases publicadas, 9 cursos y 31 precios sin cambio. Las funciones nuevas guardan saltos de línea de Windows, que el editor agrega al pegar. Al comparar huellas hay que quitar el carácter 13. `send-emails` quedó en la versión 6 y la regalía ya está guardada en la base
  - Publicado en studiare.com.mx y en main el 2026-12-15 (34469ab3). La base reconoce todas las funciones nuevas y rechaza a quien no tiene sesión, y las páginas públicas abren bien en computadora y teléfono. Falta verlo por dentro con la cuenta de Ricardo
  - Ajuste de pruebas después de publicar. GitHub marcó 4 pruebas del ENARM (en computadora y teléfono) que buscaban el botón del error de prueba y las invitaciones sin abrir el apartado donde ahora van plegados, y una unitaria de `PanelBoard` que escribía antes de que el foco llegara al encabezado. Se corrigieron las pruebas, no la página. Para repetirlas en local hay que correr `npm run e2e` con `VITE_AUDIENCE=enarm`, como en GitHub, además de `npm run e2e:pregrado`
  - Aviso de privacidad versión 2026-12-15, que suma nombre completo, universidad, el perfil del instructor y la etapa del registro anticipado. Falta que Ricardo lo revise
  - Límites que conviene saber. Las compras de una cuenta eliminada salen de la historia de ventas. La regalía y el balance del instructor son un cálculo del tablero, sin libro de pagos a instructores. Un código de encuesta sin tope se manda a todos los que se registren
  - Pruebas con el código final, en la copia local con la nube simulada. 282 de navegador en verde (computadora y teléfono), 9,745 unitarias y 472 del ENARM apartadas en verde, tipos, lint y formato en verde, y peso de arranque de 288.2 KB de 300. Falla solo en esta máquina `pages-workflow.test.ts`, por cómo Windows convierte las rutas
  - Base en PGlite, en el orden oficial. Pasan 73 de 79 archivos, con todos los de cursos, dinero, personas, instructores y encuestas. Los otros 6 son del ENARM y piden órdenes de psql que el corredor local no entiende (party_cloud, deck_catalog, english_section, ai_jobs, calibration y first_week_survey)
  - Auditoría con 12 personas simuladas en 2 corridas [SYNTHETIC], sobre capturas de la app local con la nube simulada, en computadora y teléfono. Son hipótesis, no evidencia. Solo se corrigió lo que se repitió en las dos
    - La tabla de ventas por instructor siempre dice de qué periodo es y que el balance no descuenta lo ya pagado
    - Cada aviso lleva a donde se arregla también en la tarjeta del tablero, y sin alumno ya no dice «Sin alumno»
    - «Pendiente» y «Fuera de la tienda» van subrayados porque se tocan, y la explicación va antes de la tabla. En el teléfono Σ dice «Sumar»
    - Bajo los promotores se lee cómo sale el saldo, y en la ficha del instructor un botón apagado dice por qué
    - No se tocó lo que Ricardo dibujó así (formatos de dinero de la tabla, columnas). Una columna «Vendido» quedó en IDEAS.md. Eran solo del dato de ejemplo el total que no cuadra con las compras, «Alumnos» vacío en promotores y «Todavía no hay instructores»
- Curso público u oculto, y el ahorro en el carrito (2026-12-15, pedidos por Ricardo)
  - En Cursos y precios, donde decía «Curso aprobado» ahora hay un botón de dos posiciones, «Curso público» y «Curso oculto». Ocultar pide confirmación, saca el curso de la tienda y quien ya lo compró lo sigue viendo. Usa la función que ya existía, `instr_set_status`, así que no pidió cambio de base
  - En el carrito, debajo del total, sale cuánto se ahorra el alumno (el cupón más la diferencia contra comprar las clases por separado) y a cuántas clases equivale. La cuenta usa el precio normal promedio de las clases que lleva y redondea hacia abajo. Si el ahorro no alcanza para una clase solo sale el monto, y sin ahorro no sale nada. Nunca cambia lo que se cobra
  - La diferencia contra las clases sueltas solo se calcula si todas las clases de paga del curso tienen precio
- Un administrador también puede ser instructor (2026-12-15, pedido por Ricardo)
  - Cada cuenta sigue con un solo rol. Quien es administrador o dueño sale en la lista «Instructor» de Cursos y precios, tiene su ficha de instructor en Personas y crea cursos a su nombre en el panel del instructor, sin dejar de administrar
  - Un instructor con cursos ya puede pasar a administrador y los conserva. Para quedar como alumno, cualquiera de los dos primero pasa sus cursos a otra persona
  - Base. Migración 20270112000001_admin_as_instructor, que solo redefine funciones con la misma firma. Aplicada a la base real el 2026-12-15 con el sí de Ricardo, y las diez funciones quedaron idénticas a las del repo
- La suma de precios dice qué cuenta (2026-12-15, Ricardo reportó que no salía bien en Bioquímica)
  - La suma ya dejaba fuera las clases de muestra y las ocultas, pero la tabla les enseñaba precio y no lo decía. Ahora cada unidad y el curso dicen debajo de su nombre cuántas clases suman y cuáles no, y una clase de muestra sale como Gratis aunque conserve su precio
  - Dos errores de cálculo corregidos. El curso ya no suma clases de una unidad oculta o en borrador, y el precio para todas las clases quita lo que se había tecleado a medias en alguna, que la suma seguía usando
  - Las ocultas no se suman porque el alumno no las ve en la tienda. Vienen así de la importación del 10 de diciembre
- Ocultar y mostrar clases desde el panel (2026-12-15, lo pidió Ricardo)
  - Cada clase y cada unidad de la tabla de precios lleva su botón Ocultar o Mostrar, de un clic. Usa instr_set_status, la misma función del panel del instructor, así que no hubo cambio en la base. setCourseVisible pasó a ser setVisible y sirve para curso, unidad y clase
  - Lo oculto sale en un renglón amarillo con la marca Oculta, hay un aviso arriba de la tabla con cuántas son, y la lista de cursos también lo dice. Una clase de una unidad oculta dice Oculta con su unidad y se muestra desde la unidad
  - Con su sí se publicaron en la base real cuatro clases de Bioquímica que tenían video y estaban ocultas desde la importación. Siguen ocultas dos que no tienen ningún archivo
  - Corregido el contraste del botón Abrir de los avisos en modo oscuro
- El administrador ve el panel del instructor (2026-12-15, Ricardo reportó que no le salía)
  - Ya podía entrar por la dirección y quedar como instructor de un curso, pero su menú de Cuenta no traía la entrada y en Personas la opción Instructor sale apagada en su renglón. Ahora Cuenta lleva Administración y Panel del instructor, también para el dueño
  - En Personas, el renglón de un administrador lleva «Nombrar instructor», que abre Cursos y precios, donde se elige en la lista Instructor del curso. Sigue con un solo rol. Sin cambios en la base
- Encuesta de exalumnos (2026-12-15, pedido por Ricardo)
  - `/resena` avisa de la página nueva, pide nombre, correo opcional, tutor (Joss Millet, Paco Murguía o los dos), materias, estrellas y reseña, y antes de enviar pregunta Sí o No por Investigación. `/resena/prototipo` enseña la aprobación y cómo sale en el curso. Detalle en docs/RESENAS_EXALUMNOS.md
  - Activada el mismo día con el sí de Ricardo. Migración 20270113000001_alumni_reviews aplicada, aviso de privacidad 2026-12-15b, 60 registros por red y por hora. Detalle en docs/RESENAS_EXALUMNOS.md
  - Código de Investigación sin límite de envíos y con 50 usos, pedido por Ricardo. Migración 20270114000001_waitlist_code_uses aplicada a la base real y `send-emails` en la versión 7, idéntica al repo. El cupón INVESTIGA15 se crea con tope de 50 al abrir el curso, y mientras no exista nadie puede usar el código
  - El mensaje final de la encuesta ya no habla de la revisión. Agradece y dice a quién le ayuda la reseña
- Borrador de Invita y gana créditos en la portada, pedido de Ricardo del 2026-12-15, en la rama p-referidos-portada, sin publicar (`ReferralSection.tsx`, bandera `referralRewards`)
  - Sale en las vistas previas y no en producción, porque los créditos (E3) no están programados. Hoy el enlace de Invitar registra quién invitó a quién, pero no da nada al alumno
  - Las reglas del texto son las acordadas en docs/PLAN_PREGRADO.md. 10 % en créditos, 1 a 1 en pesos, a los 7 días, por 12 meses y hasta la mitad de la compra. Ricardo pidió que la tercera columna no diga lo de la mitad. Faltan los términos legales y que Ricardo apruebe el texto

- Créditos por invitar (E3), pedido de Ricardo del 2026-12-15 ("Programa los créditos"), en la misma rama p-referidos-portada, sin publicar y apagados. Todo en docs/CREDITOS.md
  - Base. Migración 20270115000001_referral_credits con el libro credit_ledger, que solo se agrega. No está aplicada a la base real
  - Pago. El carrito deja usar créditos, hasta la mitad de cada curso y sin cupón. create-cart-checkout acepta useCredits y no está publicada
  - Pantallas. Mis créditos en Invitar, los créditos en el resultado de la compra y Créditos de los alumnos en el panel de comisiones
  - Se corrigió de paso C1 de waitlist_early_code_test.sql, que fallaba al repetir las migraciones, y G12 de function_grants_test.sql, que ya fallaba en pregrado/integracion desde la encuesta de exalumnos
  - Falta el sí de Ricardo para la migración, la función, la bandera referralRewards y la página, y aprobar cuatro frases de los términos
- Auditoría completa del código (2026-12-16, pedida por Ricardo). Informe en Claude Docs, «Auditoría del código de Studiare, 16 de diciembre de 2026». Sin fallas críticas ni altas en cobros, accesos ni datos
  - Base. Migración 20270116000901_audit_hardening, en el plan a2 y sin aplicar a la base real. El alumno ya no puede cambiar private_accounts.email (lo copia un disparador desde auth.users), las constancias de privacy_acceptances solo se leen y agregan, y report_client_error recorta antes de limpiar. Prueba en supabase/tests/audit_hardening_test.sql
  - Página. El botón de pagar se libera al volver con atrás desde el pago (usePageRestored), la pantalla de resultado espacia las preguntas hasta un minuto y no pregunta con la pestaña oculta (pollSchedule), actualizar a la versión nueva funciona sin red y no se atora, el carrito sigue en memoria con el almacenamiento lleno, las lecturas del panel de admin e instructor no se quedan en Cargando y las descargas CSV no se cancelan en Safari
  - hono de 4.13.12 a 4.13.27 en el proxy y en las funciones de IA. attribution_test.sql ya no usa min(bytea), que solo existe en PostgreSQL 18
  - Visto en la base real, sin tocarla. La bandera referralRewards está en true y requireMfa no existe. Ver el informe para lo que pide el sí de Ricardo
- Visor de clases más práctico (2026-12-16, pedido de Ricardo de pulir el visor para el alumno), rama claude/project-thread-giojri
  - Guardar minuto, los saltos desde apuntes y tarjetas y la transcripción ya sirven con los videos de respaldo en YouTube, que hoy son todos. Se habla con el marco de YouTube por mensajes (enablejsapi), sin cargar su script, en `youtubeBridge.ts`. Si YouTube deja de contestar, el reloj queda apagado como antes
  - Con YouTube la clase recuerda en este dispositivo dónde ibas y al darle play te regresa ahí (`localWatch.ts`). El servidor sigue sin contar progreso de YouTube, porque record_lesson_progress pide video de Bunny. No hubo cambio en la base
  - Ruta de la clase debajo del encabezado. Ve la clase, Apunta lo clave, Crea tus tarjetas y Ponte a prueba, cada paso con lo que ya llevas y un anillo de avance. Lo hecho sale de lo que el alumno tiene, nunca se marca a mano
  - Pomodoro en una píldora dentro de la clase, con el mismo reloj de Repasar, y botón Video amplio en computadora que esconde el panel sin desmontar apuntes ni reproductor
  - El temario regresa a la clase con acceso, con cuántas clases llevas vistas y la tarjeta Sigue con la siguiente clase. En computadora va a la derecha de los cuestionarios y en el teléfono es la pestaña Temario. Arriba del título dice Clase N de M y el curso
  - Los cuestionarios muestran tu último resultado en este dispositivo y el botón cambia a Mejorar (`localQuizScores.ts`)
  - Auditoría sintética del visor (12 perfiles en 2 corridas, hallazgos marcados como sintéticos). Se corrigió lo que se repitió. Textos cortados en los pasos, temario largo que alargaba la página y siguiente clase sin decir que no la tienes
- Visor de clases, segunda vuelta (2026-12-16, pedido de Ricardo de compactar, quitar recuadros sólidos y poner el visor en azul oscuro)
  - La franja del video usa el azul oscuro de Studiare (`--lesson-band-bg`, #01337a, y #0c1c33 en modo oscuro)
  - Menos aire entre encabezado, ruta, video y lo de abajo. La ruta, el Pomodoro, Sigue con y la última clase pasan a fondo claro con borde, sin bloques de color sólido
  - La ruta no contaba apuntes ni tarjetas cuando la llave del dueño cambiaba después de sincronizar. findLessonStudy busca con las dos llaves de errorOwnerKeys y la clase revisa cada 2.5 s
  - La imagen de Todo tu estudio en una sola pantalla de la portada es ahora una captura real del visor nuevo (1600 x 929), con nombres de muestra y la nota visible de imagen de muestra
  - Revisión visual sintética de la clase en computadora y teléfono y de la portada. No se repitió la corrida de 12 perfiles porque solo cambió el estilo de las mismas pantallas
- El e2e de CI fallaba tras publicar (2026-12-16). El reloj del Pomodoro en la barra (`PomodoroPill`) hacía que la barra del teléfono midiera 411 px en 390, la página se encogía y el clic de Pausar caía en otro lado. En el teléfono el reloj va sin ícono y con menos aire, y al terminar la fase muestra el reloj en vez de la frase larga. La prueba de instalación como PWA espera hasta 20 s a que el service worker se active, porque en CI tardaba más de 5 s
- Videos de YouTube protegidos en la página (2026-12-16, pedido urgente de Ricardo). El marco va con controls=0, disablekb=1 y fs=0, sin recibir mouse ni teclado, y sin menú del clic derecho. Mientras corre lo tapa un escudo que pausa al tocarlo, y abajo va la barra de Studiare (`YoutubeControls.tsx`) con play, tiempo, avance, velocidad y sonido. Antes de empezar y al terminar lo tapa el botón de Studiare entero, y en pausa tapa el título y la franja de abajo. Así no se ve Mirar en YouTube ni hay enlace al video desde la página. La dirección del video sigue en el código de la página y en la red mientras viva en YouTube, y solo Bunny lo resuelve
- Inicio del alumno compacto, con indicadores y herramientas a la vista (2026-12-16, pedido de Ricardo)
  - Mismo estilo de la portada y de Administración. Esquinas de 1.6 rem, círculos marinos y títulos en 800
  - Arriba cuatro indicadores, Días de estudio de la semana, Estudio esta semana en minutos, Clases vistas y Tarjetas al día. No se usa racha, que en pregrado está prohibida por sinEnarm.spec.ts
  - Continuar va junto a Tu repaso de hoy y el Modo enfoque (Pomodoro compacto en `PomodoroFocusCard`). Continuar dice cuánto va del bloque y qué clase sigue. Sin cursos enseña lo que promete la portada
  - Tu kit de estudio enlaza Repaso, Apuntes, Simulador, Tarjetas desde archivos, Mazos, Calendario y Progreso según sus banderas. En el teléfono es una fila que se desliza
  - Lo que sigue y Mis cursos en dos columnas, y el año de estudio plegado al final. La página bajó de 1,776 a cerca de 1,430 px en computadora
  - Mientras corre el Pomodoro, la barra de arriba muestra el tiempo en todas las pantallas y lleva al Inicio (`PomodoroPill`)
  - Revisión con personas simuladas, hallazgos sintéticos. Sin cursos el bloque marino quedaba vacío (se le agregaron los tres datos de compra) y la barra decía 00:00 al terminar la fase fuera del Inicio (ahora dice que terminó)
  - La prueba a11y «la compra se completa solo con el teclado» en teléfono ya fallaba antes de este cambio, en pregrado/integracion. Queda anotada
  - Mismo día, con el criterio que Ricardo dio en el hilo de seguimiento (compactar y no usar recuadros de color sólido). Continuar dejó el marino por blanco con el círculo de cielo suave, el repaso dejó el crema y los íconos de los indicadores van en cielo claro
  - Con el sí de Ricardo se apagó referralRewards en la base real. La migración 20270116000901_audit_hardening se aplicó a la base real el mismo día con su sí, y se verificó
  - El panel del instructor pregunta antes de cerrar la página a media subida de un video (useLeaveGuard)
- Inicio del alumno con los patrones de Administración y del Panel del instructor (2026-12-16, pedido de Ricardo)
  - Arriba una franja con las cuatro cifras, luego tres tarjetas como las de Administración (Continuar, Tu repaso de hoy y Modo enfoque, con BoardCard) y una fila de accesos a las herramientas
  - Abajo los paneles plegables de PanelBoard, igual que Administración. Lo que sigue (se pone en amarillo si un acceso vence pronto), Mis cursos, Recomendados y Tu año de estudio, con su línea de estado. Cada uno tiene su ancla, #lo-que-sigue, #mis-cursos, #recomendados y #tu-ano
  - La página pasó de 1,776 px a cerca de 980 px en computadora
- Segunda tanda de la auditoría (2026-12-16, Ricardo pidió continuar sin detenerse)
  - Migración 20270116000902_rls_initplan. Las reglas por fila calculan auth.uid() e is_active_device() una vez por consulta, leyendo cada política de pg_policies. Quita el índice repetido questions_case_id_idx. Prueba en supabase/tests/rls_initplan_test.sql. Aplicada a la base real el mismo día con el sí de Ricardo. Supabase ya no marca reglas lentas ni el índice repetido
  - El instructor puede cancelar la subida de un video, y salir de la pantalla también la cancela
- Seguimiento por WhatsApp y sesión semanal en Google Meet (2026-12-16, pedido por Ricardo, rama claude/project-thread-o0iwj0, sin publicar y apagado)
  - Ricardo eligió WhatsApp directo desde la página, sin API de Meta, y luego cambió Zoom por Google Meet con la cuenta de Workspace del instructor
  - Reglas. Desde una clase el alumno tiene WhatsApp con respuesta de 4 a 6 horas. Desde 50 % del curso (clases publicadas cubiertas, o curso completo) suma la sesión semanal y su grupo de estudio. Umbral, horas, WhatsApp, enlace y horario viven en la base y se cambian desde el panel
  - Base. Migración 20270116000001_course_support (subject_support, study_groups, study_group_members y sus funciones) y pruebas supabase/tests/course_support_test.sql. Va al final del plan a2. No está aplicada a la base real
  - Pantallas. Banda de venta en la ficha del curso, sección Tu instructor a un mensaje en Mis cursos, tarjeta ¿Te atoraste en esta clase? con el minuto exacto, invitación al grupo en /grupo/:code, y panel Seguimiento en instructor y admin. Bandera courseSupport, apagada en producción
  - La palabra residente no puede ir fija en la interfaz por la regla de palabras de pregrado. Por eso el instructor escribe su credencial en el panel
  - Pruebas. npm run check en verde (dos pruebas del plan de despliegue se corrigieron sumando la migración al plan a2), 8 de punta a punta en computadora y teléfono. La auditoría con usuarios simulados queda para antes de publicar
  - Mismo día, pedido de Ricardo. El instructor prende o apaga el seguimiento de cada curso con un interruptor Prendido o Apagado, como Curso público u oculto, que se guarda con un clic. La pantalla Seguimiento tomó la forma de Cursos y precios (lista de cursos con su estado a la izquierda, hoja con tres columnas y tabla de grupos). La banda de la ficha, Mis cursos y la tarjeta de la clase pasaron a los azules y tarjetas de la portada, sin crema, verde ni amarillo
  - Publicado el 16 de diciembre en pregrado/integracion y main, con su sí. Migración course_support aplicada a la base real (las 16 funciones idénticas a la copia local) y bandera courseSupport prendida. Cada curso nace apagado hasta que su instructor lo prende

### Inicio del alumno, segunda vuelta de revisión (16 dic 2026)
- Revisión sintética a mano en modo oscuro y claro, teléfono y computadora, con acceso por vencer, sin cursos y con paneles abiertos
- Los textos de los indicadores ya no se cortan con puntos suspensivos. Son más cortos y bajan a dos líneas si no caben
- Tu año de estudio ya no repite el título dentro del panel (queda solo para el lector de pantalla)
- La píldora del Pomodoro en la barra solo aparece en pregrado, porque en el ENARM sacaba la barra del teléfono de la pantalla

### Láminas editadas del PPT de vistas del alumno, 1 a 8, 10 y 11 (16 y 17 dic 2026, pedido de Ricardo)
- Ricardo editó en PowerPoint las láminas que marcó con «Editada» y pidió aplicarlas. Las demás esperan a que las edite, no se tocan antes
- Láminas 1 a 8. Crear contraseña (cuenta migrada), catálogo, ficha del curso, carrito y perfil del instructor
- Perfil del instructor con seis datos opcionales nuevos. Migración 20270117000001_instructor_extras, aplicada a la base real el 16 de diciembre con el sí de Ricardo y sumada al plan a2
- Lámina 10, Mis cursos. Dos columnas en computadora, tarjeta por curso con anillo de avance, lista de clases y Continúa donde te quedaste. La devolución sale de Mis cursos y se pide en Cuenta, Mis compras (decisión de Ricardo), con una nota que lleva ahí
- Lámina 11, Clase. Sin migas, sin ruta de pasos, sin Video amplio, sin la tarjeta ¿Te atoraste? ni la de clase siguiente. Panel con Apuntes, Tarjetas y Mis dudas, botones en columna junto al recuadro, Crear tarjeta y Guardar duda debajo, Repasar tarjetas sobre el temario
- Guardar duda reemplaza a Guardar minuto. Guarda la línea donde se escribe, con el minuto del video, en la carpeta Mis dudas. Las dudas viven solo en el dispositivo del alumno (localStorage, sin tabla nueva). El botón verde manda todas las pendientes juntas por WhatsApp al instructor, solo si el curso tiene seguimiento, y lleva la cuenta de las que faltan
- La leyenda de marcas, que Ricardo anotó que no se entendía, es ahora una ayuda plegada con ejemplos que no son de medicina, en dos grupos (marcas que hacen tarjeta y marcas para ordenar los apuntes)
- El visor de clases dejó los degradados (franjas sólidas), porque la prueba de diseño no los permite fuera de la portada
- Pruebas. check, sql y e2e de pregrado en verde en el commit que se publica
- Auditoría con usuarios simulados, 12 personas en 2 corridas (6 en computadora y 6 en teléfono) sobre capturas de la app local con la nube simulada. Todos los hallazgos son sintéticos
  - Corregido porque se repitió. Guardar duda se entendía como mandar (el aviso dice ahora el paso que falta y el botón verde lleva la cuenta), en el teléfono el aviso quedaba tapado por lo fijo (ahora va en la fila fija), la ayuda decía que toda marca hace tarjeta (se separó en dos grupos y nombra el botón Crear tarjeta y la pestaña Tarjetas), al abrir la ayuda en el teléfono el primer renglón quedaba tapado, y Mis dudas no decía que las dudas no se ven en otro dispositivo
  - Anotado para Ricardo, sin tocar porque es diseño suyo o de otra tanda. La unidad no muestra su precio antes de agregarla, en el teléfono Comprar curso completo queda lejos de los precios, el carrito dice «1 curso» al comprar una unidad, las dos tarjetas de acompañamiento parecen planes a elegir, «menos del 10 %» no dice de qué, «+ En tu carrito» conserva el signo de más, Aplicar del cupón queda más abajo que su campo, y en Mis cursos la lista de clases no marca cuál va a medias
- Mismo día, Ricardo pidió arreglar lo anotado con propuestas alineadas al diseño, y un botón para quitar junto a donde se agrega (17 dic 2026)
  - En la ficha, cada unidad y cada clase que se vende dice su precio antes de agregarla, a la izquierda de su enlace. El precio sale del catálogo, como los de arriba
  - Lo que ya está en el carrito lleva Quitar ahí mismo (clase, unidad y curso). El foco vuelve al enlace de agregar y se anuncia. «En tu carrito» ya no conserva el signo de más
  - En el teléfono, Comprar curso completo es un botón bajo los precios (BuyCourseButton) y ya no va junto a Unidades y clases. En computadora sigue el enlace de la lámina
  - La caja Tu carrito nombra la clase o la unidad cuando es una sola, por ejemplo «Bloque A (unidad)». Con varias sigue el renglón por curso y tipo de la lámina. El subtotal de /carrito cuenta productos, no cursos
  - La nota de devolución dice «menos del 10 % de lo que compraste», igual que la política ya escrita
  - Revisión sintética a mano con capturas en computadora y teléfono. Quedan sin tocar, como diseño de Ricardo, las dos tarjetas de acompañamiento, Aplicar del cupón y la lista de clases de Mis cursos
- Créditos por invitar abiertos (2026-12-17, pedido de Ricardo «Activa los créditos en la página»)
  - La migración 20270115000001_referral_credits ya estaba en la base real desde el 16 de diciembre y create-cart-checkout (versión 6) ya acepta useCredits. Lo único apagado era la bandera
  - Se prendió referralRewards en platform_settings de la base real (billing_flag devuelve true) y su valor de producción en featureFlags.ts, que muestra Invita y gana en la portada
  - Se había apagado el 16 de diciembre en la auditoría, con el sí de Ricardo, porque estaba prendida en la base mientras la página seguía apagada y faltaban las cuatro frases legales. Esas frases siguen pendientes del abogado
  - check en verde. Sin auditoría sintética nueva porque no cambió ninguna pantalla, solo la bandera
- Correcciones urgentes de la auditoría de funciones (2026-12-17, rama p-urgentes-auditoria, pedido de Ricardo «Corrige lo urgente»)
  - La auditoría completa del sitio en vivo, por perfil, vive fuera del repo, en scratch\Studiare-legacy\docs\AUDITORIA-FUNCIONES-2026-12-17.md
  - Caída después de publicar. Quien tenía la app abierta y entraba a una pantalla que no había bajado veía «Algo salió mal», porque el archivo de la versión anterior ya no existe. Ahora la pantalla de error reconoce ese fallo, pasa sola a la versión nueva y recarga, una vez por minuto como máximo para no quedar en un ciclo (src/app/staleChunk.ts, RouteFallbacks.tsx)
  - Dispositivos. La portada, el aviso de privacidad y los términos decían dos dispositivos. La regla real desde 20261231000001 es una sola sesión sin tope de equipos, y ya lo dicen. docs/legal se regeneró con legal:export. PRIVACY_NOTICE_VERSION no se subió, porque no cambia qué datos se tratan y subirla hace que todos vuelvan a aceptar. Queda a decisión de Ricardo
  - Pagos en espera. En Mis cursos, una compra con tarjeta que el alumno no terminó ya no sale como pago en espera con «Ver cómo pagar». Solo salen las que de verdad esperan un pago (OXXO, SPEI y Mercado Pago)
  - Confirmado y sin corregir, porque pide una migración a la base real. sync_push_records solo guarda apuntes en la nube con caller_has_paid_plan(), que mira planes y pases del ENARM. Quien compra un curso escribe apuntes que se quedan solo en su dispositivo
  - check con 9,961 pruebas en verde y 6 fallos ajenos al cambio. Cinco pasan al correrlas solas (tiempos, por la carga de la máquina con otros agentes) y scripts/pages-workflow.test.ts falla en Windows por la conversión de rutas de Git Bash (/Studiare-ENARM). Sin auditoría sintética, porque el cambio visible es un texto y una pantalla de espera que solo sale al fallar la carga
- Segunda tanda de la auditoría de funciones (2026-12-17, rama p-urgentes-auditoria, pedidos de Ricardo «Corrige todo ahora mismo…» y «ningún instructor ni administrador puede eliminar una clase…»). Hecha con agentes en ramas aparte, cada pieza con su revisión de código y su vuelta de correcciones, y una segunda ronda de revisión sobre todo junto
  - Compras sin terminar (cliente, publicado). Una regla única, isAwaitingPayment. Espera pago lo que tiene ficha (OXXO y SPEI de Stripe, y Mercado Pago con vencimiento a más de 2 horas). Tarjeta nunca. Mis compras ya no lista lo abandonado, el resultado de compra no vacía el carrito ni invita a pagar otra vez mientras se confirma (la sugerencia sale hasta la cuarta consulta, unos 12 s), y Ventas del admin dice «Sin terminar» en vez de «Pendiente / Por cobrar». Abrir el carrito o la ficha ya no pide sesión a Stripe, la billetera se monta al elegirla o con el botón «Mostrar Apple Pay y Google Pay»
  - Compras abandonadas (20270118000001_stale_checkouts.sql, escrita y SIN aplicar). open_course_checkout cierra como vencida OTRA compra de Stripe con tarjeta vencida hace más de una hora en vez de contestar pending_overlap. close_stale_instant_checkouts con pg_cron cada 15 minutos. Tarjeta de Stripe a 1 hora, Mercado Pago a 3 días (tarjeta en revisión), sin sesión a 2 horas. OXXO y SPEI de Stripe no se tocan. Requisitos antes de aplicarla en deploy/a2.json y docs/DESPLIEGUE.md. admin_list_orders y admin_order no traen expires_at (devuelven tabla, cambiarlo pide drop), así que «Sin terminar» de Mercado Pago en el admin sigue pendiente
  - HALLAZGO (resuelto el mismo día, ver abajo). La función payment-webhook-stripe publicada era la del 15 de octubre, anterior a cursos y carrito. Un pago con tarjeta de un curso no daría acceso. Hay que volver a publicarla desde el repo y suscribir el endpoint a checkout.session.expired, refund.created, refund.updated y payment_intent.requires_action. Pide el sí de Ricardo
  - Apuntes en la nube (20270118000002_outlines_course_access.sql, escrita y SIN aplicar, más cliente publicado). outlines_open abre los apuntes a quien tiene plan, herramientas o un curso vigente. El cliente le pregunta al servidor con my_outlines_open y, mientras la migración no esté, espera sin perder nada
  - Panel de instructor, video (cliente, publicado). «Ver video» por parte, etiqueta «Todavía en YouTube. Falta subir el original», aviso de que reemplazar deja a los alumnos sin la versión actual, duración leída del archivo, subida incompleta marcada antes de empezar. Falta la parte de servidor (reemplazo en dos pasos, estado de codificación, quitar un video), que no se puede probar sin una cuenta de Bunny. lesson-video-upload no está publicada y Bunny no está configurado. La migración de los 97 videos espera la cuenta, los tres secretos y los originales del canal
  - Eliminar clase, eliminar cuenta y permiso de instructor (20270118000003_admin_people_and_lesson_delete.sql, escrita y SIN aplicar, más cliente publicado). Una clase publicada se archiva (estado archived), sin borrar historia. El instructor queda frenado si hay alumnos con acceso vigente, el admin puede y ve el número. admin_delete_user reutiliza los pasos de delete_my_account, con candados (a sí mismo, dueño, admin sin ser dueño, instructor con cursos, compras pagadas, pago en curso, suscripción activa). Hasta aplicar la migración los botones contestan que falta actualizar el servidor. El permiso de instructor fallaba porque 5 de 7 cuentas son admin y admin_set_instructor_role contesta «ya tiene otro rol». Ahora la interfaz dice el motivo real y la ficha de la persona trae «Cursos que da» para nombrar a un admin instructor de un curso (20270112000001 ya estaba aplicada). No hay ninguna cuenta con rol owner
  - Pruebas. SQL en verde en el CI con las tres migraciones (aquí no hay Postgres). Tres fallas encontradas por el CI y corregidas, todas de orden de recarga en las pruebas (commissions_test y deck_catalog_test recargan migraciones anteriores) y la lista de ayudas internas de instructor_panel_test. check local con 10,074 pruebas en verde y 5 fallos ajenos. Cuatro pasan solos (carga de la máquina) y scripts/pages-workflow.test.ts es el de rutas de Git Bash en Windows. El trabajo audit del CI falla por el aviso de Vite, que lleva otra sesión en fix/audit-vite
  - Sin auditoría con usuarios simulados en esta tanda. Queda pendiente antes de la siguiente publicación grande
  - Publicado el 17 de diciembre en pregrado/integracion y main (7bd5ac5a). Comprobado en vivo con la sesión de Ricardo. Abrir el carrito solo llama a quote_course_cart, Mis compras no lista lo abandonado, y la ficha de persona trae «Cursos que da» y «Zona de peligro». e2e del CI con 715 en verde y 1 fallo, perf.spec.ts en teléfono (mediana de 150 a 161 ms contra un tope de 150), en una pantalla que la tanda no tocó. Aquí no se pudo repetir porque no están instalados los navegadores de Playwright
  - Ronda 2 (misma rama, agente más revisor aparte). «Eliminar clase» y «Borrar» se apagan mientras sube un video de esa clase, y el sí de una pregunta ya abierta también. La pregunta de eliminar no vuelve sola al terminar la subida. La confirmación dice que los alumnos dejan de verla, que su historial se conserva y que no se deshace desde el panel. upcomingDue (data/catalog/myCourses.ts) evita mostrar una fecha de ficha que ya pasó en el resultado de compra, Mis cursos y Mis compras. Sin Mercado Pago, si la billetera choca con un pago ya abierto se quita y «Ir a pagar» retoma la orden suelta de ese curso por create-course-checkout. Si el pago abierto es un carrito, el servidor vuelve a contestar pending_overlap. Que el servidor diga si el choque es retomable queda pendiente
  - Pendientes menores que dejó el revisor. Con «Sí, eliminar» en vuelo todavía se puede iniciar una subida. instructorScreens.test.tsx («borra una clase en borrador desde adentro») falla aquí solo al correr 80 archivos a la vez y pasa en su carpeta
  - Sin dueño. Las 5 cuentas con permisos son admin y ninguna es owner, así que nadie puede nombrar ni quitar administradores ni eliminar la cuenta de uno. Nombrar dueño es un cambio en la base real y pide el sí de Ricardo
  - Aplicado a la base real el 17 de diciembre, con el sí de Ricardo («Sí, hazlo»). Las migraciones outlines_course_access (20270118000002) y admin_people_and_lesson_delete (20270118000003), con el conector y registradas con esos nombres. Las 17 funciones quedaron con el cuerpo idéntico al repo (md5 de prosrc contra el archivo), el estado archived, las dos políticas de lessons, los dos disparadores protect_published_below, los 42 tipos de la bitácora y los permisos como dice la migración. Antes se comprobó que las funciones reemplazadas eran las de la última migración del repo (catalog_protect_published e instr_delete solo diferían en saltos de línea de Windows). 20270118000001_stale_checkouts sigue SIN aplicar, a la espera de una compra de prueba por forma de pago
  - payment-webhook-stripe publicada como versión 32 el mismo día, con el sí de Ricardo. No había SUPABASE_ACCESS_TOKEN para la herramienta de despliegue, así que el index.ts publicado solo importa el del repo desde raw.githubusercontent.com con el commit fijo 6324594f (main, CI en verde en check, sql y e2e), sin transcribir nada. Las 30 funciones de base que usa el aviso existen en producción. Sin firma responde 401 «Firma inválida», igual que antes. La próxima publicación con npm run deploy:supabase la deja con la forma de siempre
  - Comprobado en vivo con la sesión de Ricardo. La ficha de un alumno en Personas pregunta al servidor (admin_user_delete_check) y muestra la confirmación con el correo por escribir. Se canceló, no se eliminó nada (7 cuentas, 0 renglones user_deleted y 0 clases archivadas)
  - Falta de Ricardo en Stripe. Suscribir el endpoint a checkout.session.expired, refund.created, refund.updated y payment_intent.requires_action, y una compra de prueba con cada forma de pago
- Sin franja azul en la clase (2026-12-17, pedido de Ricardo). El reproductor y el panel de apuntes van cada uno dentro de un borde (border-line, rounded-2xl). En el teléfono el video fijo va sobre el fondo de la página. Se quitó el CSS de .lesson-band
- Protección de video sin costo (2026-12-17, pedido de Ricardo, tras descartar el DRM de 99 USD al mes). Tres agentes en paralelo y una revisión de código aparte, cuyos hallazgos se corrigieron
  - Escudo de captura (src/engines/captureShortcut.ts y src/features/video/useCaptureShield.ts). Con Impr Pant, Win+Shift, Cmd+Shift, Win+Alt, Win+G o Ctrl+Shift+S el reproductor pausa y tapa el video con una capa negra 4 segundos. Si la herramienta de recorte se queda con el foco, la capa sigue hasta que la ventana vuelve. Al escribir apuntes no hay reloj, así Cmd+Shift+Z o Cmd+Shift+flecha no tapan ni pausan. Si la pestaña queda escondida (Cmd+Shift+T) no pausa
  - Bloqueos. Clic derecho en todos los modos, arrastre, selección, impresión (print:hidden) y ventana flotante (picture-in-picture 'none' en el allow del marco, que Chromium respeta y Firefox no)
  - Marca de agua solo con el correo, sin el código. El servidor lo sigue mandando y queda de respaldo si el correo llegara vacío
  - Alerta por consumo raro. Migración 20270120000001_playback_binge_alert, APLICADA a la base real el 17 de diciembre de 2026 con el sí de Ricardo (registrada como playback_binge_alert). Las dos funciones quedaron idénticas a las del repo (md5 de prosrc), la API no las ejecuta, los umbrales quedaron sembrados, el índice existe y el trabajo consumo-raro de pg_cron está activo a los minutos 7 y 37. Una corrida de prueba dio 0 avisos, con 1 entrega de alumno en 24 horas. Cada media hora revisa lesson_playback_log y deja un aviso playback_binge al administrador si una cuenta que no es del equipo pidió en 24 horas el 60 % o más de las clases de un curso de 8 o más, o 25 clases de un mismo curso. Solo avisa. Umbrales en platform_settings, clave playback_binge_policy. El panel de Avisos ya lo muestra («Vio 14 de 20 clases de Fisiología en 24 horas»)
  - Términos con sanción (sección nueva «Si grabas o compartes el contenido», versión 2026-12-17) y aviso de privacidad con la finalidad nueva. PRIVACY_NOTICE_VERSION NO se subió, lo decide Ricardo (pregunta 25 de docs/legal/PREGUNTAS-ABOGADO-Y-CONTADOR.md). Guía docs/RETIRO_DE_COPIAS.md para pedir el retiro en Telegram, Drive y YouTube
  - Límites reales, sin exagerar. No ve capturas hechas con el mouse, extensiones, programas de grabación ni teléfonos. Todo se probó con teclas simuladas, no con las del sistema. Con Bunny, si el foco queda dentro del marco la página no ve el teclado
  - HALLAZGO del agente legal. El panel no puede quitar un acceso que viene de una compra (solo con devolución) ni suspender una cuenta, y al eliminar una cuenta su correo queda libre. Los Términos reservan la sanción pero falta la herramienta para aplicarla
- Tienda y ficha en una sola pantalla (2026-12-17, pedido de Ricardo con borrador en JPG aprobado y sus comentarios)
  - /cursos y /cursos/:materia pintan la misma pantalla. A la izquierda la lista de cursos con unidades y clases (y evaluaciones si el servidor las contó), el elegido marcado con barra marina y fondo suave. A la derecha la ficha del curso (CourseScreen con embedded) y la caja Tu carrito. En /cursos se ve el primero de la lista. Cada curso conserva su dirección y al cambiar de curso se conservan ?q= y ?orden=
  - Comentarios de Ricardo sobre el borrador. Sin la nota «Da clic en el curso…», el buscador, el conteo y el orden suben a la derecha a la altura de «Cada curso incluye…», y «Incluido por tiempo limitado» va bajo los precios con barra marina e icono, más visible
  - Se quitaron las tarjetas anchas (CourseCatalogCard y CourseCatalogMark) y el botón que plegaba la lista en el teléfono. En el teléfono la lista es una fila que se desliza
  - La ficha usa la vitrina que ya cargó la tienda, sin pedirla dos veces
  - check y e2e de pregrado en verde (318 pruebas e2e)
  - Revisión sintética a mano con capturas en computadora y teléfono. Anotado para Ricardo, sin tocar porque cambia su borrador. Para comparar precios entre cursos ahora hay que abrir cada uno, antes se veían todos en las tarjetas

- Tanda autónoma tras la auditoría de estado (2026-12-17, rama p-urgentes-auditoria, pedido de Ricardo «continua con todo lo que puedas hacer sin mi»). Diez agentes en tres tandas, una revisión de código aparte de la primera y sus cinco hallazgos corregidos. El informe de estado vive fuera del repo, en scratch\Studiare-legacy\docs\AUDITORIA-ESTADO-2026-12-17.md
  - Avance de clases de verdad. Con los videos en YouTube no se guardaba avance. Ahora el servidor lo guarda con los mismos topes, el alumno puede marcar una clase como vista y Mis cursos, Inicio y el temario leen el avance del servidor (migración 20270121000001_lesson_seen_marks). La regla de devoluciones no cambió, sigue contando solo Bunny
  - Cuestionarios. Pantalla de inicio que no abre el reloj hasta dar Empezar, con reloj en vivo si ya hay un intento corriendo, historial de intentos y Mis calificaciones por curso, con enlace desde la clase (migración 20270121000002_my_quiz_attempts)
  - Compras del admin. Buscador por correo, fechas, estado, forma de pago y referencia, detalle de la orden, CSV y panel «Sitio y registros» (migración 20270121000003_admin_order_search)
  - Ayuda, pie de página con sesión, página no encontrada, imagen para compartir sin ENARM y Subir mazos abierto con curso activo
  - Instructor. Resultados por cuestionario con estado calibrando bajo 5 intentos, lo que le toca de sus ventas por mes, mover una clase a otra unidad, buscar y bajar Mis alumnos, aviso de cambios sin guardar. Se cerró un hueco de privacidad, el instructor ya no lee por la API los intentos de sus alumnos (migración 20270121000004_instructor_quiz_results)
  - Admin sin SQL. Panel Funciones y reglas con lista cerrada de banderas y rangos validados, Bitácora global y libro de comisiones de solo lectura (migración 20270121000005_admin_settings_panel)
  - Cuenta. Descargar mis datos trae compras, accesos, avance e intentos (sin respuestas), botón de mostrar contraseña, Mazos y Buscar en consulta cuando no hay curso vigente. Cambiar correo quedó detrás de la bandera accountEmailChange, apagada, porque el cliente de Stripe, las invitaciones y la lápida de atribución siguen al correo viejo
  - Vitrina. Duración por clase, unidad y curso (una duración mayor a 4 horas se toma por error de captura), ahorro del curso completo con precios del servidor, portada con las materias del catálogo real y Simuladores solo con la bandera partialExam, sitemap con las rutas públicas
  - Reproductor. Sin el aviso de versión temporal, velocidad recordada, saltos de 10 segundos con botones y teclado, botón Siguiente clase. El escudo de captura no se tocó y sus pruebas siguen en verde
  - Días seguidos de estudio en Progreso. Un día cuenta con repasar tarjetas, ver una clase o enviar un cuestionario. A la vista no se le dice racha, palabra que el e2e de pregrado sigue vetando. Calendario baja un .ics con los repasos programados
  - Después de comprar. Sección Vencidos en Mis cursos con Volver a comprar, aviso de vence pronto en Inicio, Mis compras en una sola lista con detalle imprimible. Aviso por correo a 30 y 7 días escrito y apagado, sin Cron (migración 20270121000008_expired_access, ajuste course_expiry_emails en false)
  - Decisiones tomadas sin Ricardo, para que las confirme. El tope de archivos de la precarga subió de 430 a 470 (docs/PRECARGA.md). El umbral de calibrando cuenta intentos y no alumnos distintos. El instructor solo mueve de unidad clases que nunca se publicaron. /blog y las fichas de curso no van en el sitemap. Los valores de Anki por omisión no se tocaron, porque cambiarlos por audiencia desincroniza a quien ya tiene cuenta
  - Hallazgos que quedan abiertos. Cualquier sesión puede cambiar su correo con la API de Supabase Auth aunque la pantalla esté apagada. La plantilla de ficha vencida existe y nada la encola. marketing_opt_out no se escribe desde ninguna pantalla. El aviso de versión nueva no se aplica solo, porque recargaría otras pestañas a mitad de un cuestionario
  - Nada se aplicó a la base real en esta tanda. Faltan 20270118000001_stale_checkouts y las seis migraciones de arriba. Se publicó una sola función, lesson-file-upload v1. El modo Auto de la sesión bloqueó publicar email-unsubscribe y lesson-file, así que las funciones y las migraciones quedaron listas para el sí de Ricardo. Todo lo nuevo del front avisa o cae a lo anterior si el servidor todavía no tiene su parte
  - Verificación. Unitarias 5457 en verde, e2e de pregrado completo en local con Chrome (326 pasan, la única falla fue un texto del admin que nombraba al ENARM y ya se corrigió), SQL en verde en CI después de tres arreglos a las pruebas (permiso de una tabla temporal, el tipo de correo nuevo en la lista esperada y una lectura en la misma sentencia que la escritura). Revisión de código aparte de las tandas 2 y 3 sin hallazgos altos ni medios y cinco bajos, cuatro corregidos
  - Revisión visual con las capturas de pregrado (npm run capturas:pregrado con PW_CHROMIUM_PATH apuntando al Chrome instalado, porque el Chromium de Playwright no está en esta máquina). El guion de capturas estaba atrasado en cuatro pantallas y se puso al día
  - Sin auditoría con usuarios simulados en esta tanda. Queda pendiente antes de abrir
