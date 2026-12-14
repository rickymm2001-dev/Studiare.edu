# Proyecto
Studiare, entorno de estudio para alumnos de medicina de pregrado en ciencias básicas, en español de México. Vende clases, bloques y materias con cobro y activación automáticos, y da herramientas de estudio (apuntes, repaso con FSRS, cuestionarios y clases en video). Reemplaza a studiare.mx desde el 11 de enero de 2027 (D-152). La parte del ENARM queda apagada con VITE_AUDIENCE y se retoma después para los mismos alumnos.
El plan vigente es docs/PLAN_PREGRADO.md y manda sobre V5, V4 y V3 donde no coincidan.
En todo lo que ve el alumno (menú, portada, catálogo, ficha de curso, clase, Inicio, blog, simuladores) manda docs/REPLANTEO_ESTRUCTURA.md, acordado con Ricardo el 10 de diciembre de 2026, sobre el plan de pregrado. Los planes de pago se llaman Pro, Max y Ultra (antes Plus, Premium y Pro).
La especificación completa vive en docs/PROMPT_PROTOTIPO.md. El plan del cambio V3 vive en docs/PLAN_DEL_CAMBIO.md (D-119) y manda sobre PLAN.md y sobre la especificación donde no coincidan. El plan V4 (docs/PLAN_V4.md, D-140) continúa V3 y manda sobre él donde no coincidan. Su auditoría va una sola vez al final, en V4-B10. El plan V5 (docs/PLAN_V5.md, D-151) continúa V4 y manda sobre él donde no coincidan, salvo lo que el plan de pregrado reordena (sección 9.3). El avance está en PROGRESS.md y las decisiones en DECISIONES.md.
La guía de Anki y la Fase C2 (organización, carga diaria, apuntes, importación) están en docs/ANALISIS_GUIA_ANKI.md.
Si algo es ambiguo o contradice la especificación, pregunta a Ricardo antes de suponer.

# Stack
Página web (PWA) con Vite, React y TypeScript estricto. FSRS con ts-fsrs. Datos locales en IndexedDB con Dexie y esquemas con zod.
Tailwind y componentes accesibles. Vitest para pruebas unitarias y Playwright para pruebas de punta a punta.
En desarrollo, un servidor local pequeño en la carpeta server hace de proxy hacia la API de Claude. En producción el proxy de IA corre como Edge Function de Supabase, con la misma lógica.

# Comandos
- npm run dev levanta la app y el proxy juntos
- npm run check corre typecheck, lint y pruebas unitarias. Sin VITE_AUDIENCE construye y prueba la audiencia pregrado
- npm run e2e corre Playwright
- npm run eval-ai corre las evaluaciones de los motores de IA

# Reglas que no se rompen
- IMPORTANT. Ningún secreto en el código, en el repo ni en el bundle del cliente. La clave se llama ENARM_ANTHROPIC_KEY y vive en server/.env.local en desarrollo y como secreto de las Edge Functions de Supabase en producción, puesta por Ricardo. Ninguna sesión la lee ni la pide por el chat
- IMPORTANT. Nunca crees, leas ni sugieras la variable ANTHROPIC_API_KEY
- Los eventos de repaso y de respuesta solo se agregan, nunca se editan ni se borran
- Todo texto médico que genere la IA va anclado al banco o, desde la Fase C2 (D-085), a un PDF o texto que aporta el alumno. Cita la frase literal que lo respalda y queda en borrador, con la etiqueta de no validada por médico, hasta que alguien lo apruebe
- La IA nunca corrige por su cuenta lo que considera mal. Solo lo señala con un texto que explica la controversia y que se apoya únicamente en textos académicos fundamentales del ENARM, de una lista cerrada. El alumno marca que ya lo verificó, lo que queda como evento y quita la señal, o edita esa misma tarjeta o pregunta
- Las funciones que dependen de datos muestran estado calibrando hasta llegar a su umbral
- Nada de chat libre con IA ni predicción de calificaciones ni del puntaje de ningún examen
- En pregrado los cuestionarios los publica el instructor sin cola de revisión. Toda etiqueta de sesgo que proponga la IA lleva la leyenda de generada por IA hasta que el instructor la corrige
- Todo vive como página web que funciona completa en el navegador. Instalarla como PWA es opcional. Nada de apps nativas ni de tienda
- Al LLM solo viajan IDs seudónimos y texto del banco, nunca nombres ni correos
- Todo contenido de demostración y todo dato simulado lleva una etiqueta visible
- Los motores en src/engines son funciones puras, sin React ni Dexie
- Interfaz en español de México con trato de tú. Código y nombres en inglés
- Antes de usar la API de una librería, revisa su documentación vigente
- No instales nada global ni cambies la configuración del sistema sin preguntar
- Los libros de dinero y de créditos (commission_ledger y credit_ledger), los intentos de cuestionario y la bitácora de accesos solo se agregan. Nunca se editan ni se borran. Los saldos salen de sumar
- Ningún precio se escribe en el código, en las pruebas de producción ni en los textos legales. Vive en product_prices y lo cambia el admin
- El navegador nunca recibe el id de un video, la ruta de un PDF ni la respuesta correcta de un cuestionario sin acceso vigente. Salen solo de funciones del servidor que revisan has_access
- La atribución de cada alumno (user_attribution) se escribe una vez al crear la cuenta y no cambia. El alumno no ve su promotor
- Los datos de los alumnos migrados viven fuera del repo y nunca viajan al modelo de IA ni al chat
- Una construcción sirve a una audiencia. Las pruebas que solo son del ENARM y se rompan se apartan a tests/enarm-en-pausa, nunca se borran. Los identificadores guardados con enarm no se renombran
- Cuatro acciones piden el sí expreso de Ricardo en ese momento. Cambiar la base de datos real, Stripe en modo real, publicar la app y enviar correos a alumnos. La única excepción es publicar un cambio que el propio Ricardo pidió, que ya trae su sí (ver Flujo)

# Filosofía del producto (V2, D-080)
- En pregrado el objetivo es entender y retener ciencias básicas para aprobar, con clases, cuestionarios, apuntes y repaso espaciado en un mismo lugar, y que la compra y el acceso funcionen solos
- Los sesgos cognitivos se conservan para los simuladores de Max (antes Premium). La IA propone la etiqueta y el instructor la corrige
- En pregrado lo que genera la IA no pasa por la auditoría previa de dos médicos. Nace en borrador, con la cita que lo respalda y la etiqueta de generada por IA, y el alumno lo aprueba o lo corrige
- La filosofía del ENARM (descarte, imperfección a propósito, muestreo por sesgos) queda en pausa con su parte del código.
- La IA opera detrás de la base de datos sobre datos que el médico ya etiquetó, incluidos los sesgos. Nunca clasifica datos en bruto en tiempo real
- El plan Gratis tiene límites estrictos al banco y se aplican también en el servidor. Los referidos viven en Party y dan un mes gratis automático desde el servidor
- Antes de proponer un bloque de código, un esquema o validar un lote, revisa en silencio que soporte la imperfección y los sesgos, que integre freemium y referidos, y que evite el código espagueti. Resume a Ricardo cómo se aplica al bloque
- OpenAI entra como segundo proveedor solo para comparar calidad en las evaluaciones (npm run eval-ai), con la clave ENARM_OPENAI_KEY fuera del repo y nunca en producción. Al modelo solo viajan IDs seudónimos y texto del banco (respuesta 38, D-119)
- Sigue pendiente qué cuenta como referido concretado. Mientras tanto se concreta con el primer pago verificado del referido, que con la prueba gratis es el primer cobro después de la prueba

# Flujo
- Trabaja por fases. Al cerrar cada fase sigue la sección 15.1 de la especificación y detente a esperar aprobación, salvo durante el plan del cambio V3, que sigue 0.1 y 0.3 de docs/PLAN_DEL_CAMBIO.md y no se detiene entre bloques
- En fases grandes haz commit y actualiza PROGRESS.md al terminar cada bloque, para poder seguir después de un /clear, de una compactación o de un límite de uso
- Lo nuevo se trabaja en una rama aparte y Ricardo ve su vista previa antes de unirlo. Sin su sí no se une a pregrado/integracion, no se publica y no se aplica ninguna migración a la base real. La excepción es la regla de abajo sobre los cambios que él pide
- El dominio studiare.com.mx se publica solo desde la rama pregrado/integracion. La rama main ya es la de pregrado y la versión del ENARM quedó en enarm/main-antes-de-pregrado. Lo que se publica en pregrado/integracion se sube también a main, sin preguntar
- Cuando Ricardo pide un cambio en la página (por ejemplo, replicar las láminas de su PowerPoint de rediseño), no se le pregunta por el commit ni por publicar. Al terminar, con las pruebas en verde, se hace commit en la rama de trabajo y se publica en pregrado/integracion y en main, y después se le avisa qué quedó publicado. Lo pidió el 14 de diciembre de 2026. No cubre migraciones a la base real, Stripe en modo real ni correos a alumnos, que siguen pidiendo su sí
- Al cierre de cada tanda, después de check, sql y e2e y antes de publicar, corre una auditoría con usuarios simulados (skills ui-test, om-synthetic-users e impeccable). Siempre contra la app local con la nube simulada o una base local con datos de prueba, nunca contra la base real ni creando cuentas en producción. Unas 12 personas en 2 corridas. Todo hallazgo se marca como sintético, se corrige lo que se repite y se anota en PROGRESS.md
- Si fallas dos veces en corregir lo mismo, detente, documenta en PROGRESS.md y pregunta
- Ideas fuera del alcance van a IDEAS.md, no al código

# Cómo hablar con Ricardo
- Español, con términos técnicos en inglés explicados en pocas palabras
- Viñetas fáciles de escanear, tono profesional y cercano, sin exagerar resultados
- Si hay opciones, recomienda una y justifícala en una línea
- En mensajes y documentos para él no uses el signo de dos puntos. En el código sí
