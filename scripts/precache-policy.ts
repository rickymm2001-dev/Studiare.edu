// Qué se queda fuera de la precarga del service worker en la construcción de pregrado. La precarga baja todo
// lo que lista en la primera visita, y en un teléfono con datos pesa. Aquí se decide qué pantallas y qué
// archivos de apoyo no le hacen falta a un alumno en su primera visita. Lo que sale no desaparece. Se baja con
// red cuando se abre y se queda en el caché de ejecución (RUNTIME_CACHES.onDemand), así quien ya lo usó lo
// tiene sin conexión. Solo se usa con VITE_AUDIENCE=pregrado. La construcción del ENARM conserva su precarga
// completa, que es la que revisa tests/e2e/offline.spec.ts en el CI.
//
// La decisión se toma con el grafo real de archivos del build y no con nombres, porque los nombres llevan una
// huella que cambia en cada build y un patrón demasiado amplio se llevaría un archivo compartido que el alumno
// sí necesita. Un archivo sale solo si lo alcanza únicamente el código de las pantallas apartadas.

/** Un archivo JavaScript del build con lo que importa. Es lo que Rollup da por cada chunk */
export interface ChunkNode {
  fileName: string;
  /** Importaciones estáticas, que se bajan junto con el archivo */
  imports: readonly string[];
  /** Importaciones dinámicas, que se bajan al usarse */
  dynamicImports: readonly string[];
  /** El módulo que da nombre al chunk, con su ruta de origen */
  facadeModuleId?: string | null;
  /** Los CSS que el chunk trae consigo */
  css?: readonly string[];
  isEntry?: boolean;
}

/**
 * Código de origen que no hace falta en la primera visita de un alumno de pregrado. Cada patrón se prueba contra
 * la ruta del módulo que da nombre al chunk
 */
export const OFF_FIRST_VISIT_SOURCES: readonly RegExp[] = [
  // Administración, instructor y promotor. No son pantallas del alumno
  /\/src\/features\/admin\//,
  /\/src\/features\/instructor\//,
  /\/src\/features\/invite\/InviteScreen\./,
  // Cambiar el correo de la cuenta, apagado con la bandera accountEmailChange. Casi nadie lo abre
  /\/src\/features\/access\/ChangeEmailScreen\./,
  // El segundo factor solo se le pide al equipo (médico, instructor y administración) y se revisa con red
  /\/src\/features\/access\/MfaCard\./,
  // Médico revisor y todo lo del ENARM que en pregrado no tiene ruta (src/app/screenAudience.ts)
  /\/src\/features\/physician\//,
  /\/src\/features\/(?:simulator|exam|tutor|party)\//,
  /\/EnarmLandingScreen\./,
  // El blog es para quien llega con red, y está apagado con su bandera
  /\/src\/features\/blog\//,
  // La encuesta de exalumnos y su prototipo. Las abre quien recibió el enlace, no un alumno, y se mandan con red
  /\/src\/features\/alumniReviews\/Alumni(?:Survey|Prototype)Screen\./,
  // Lo que solo sale con una bandera apagada (fileCards, partialExam y lessonTranscript) y pide la nube para empezar.
  // studyHub no va aquí, porque Repasar tiene que abrir sin conexión desde el día en que se prenda
  /\/src\/features\/fileCards\/FileCardsScreen\./,
  /\/src\/features\/partialExam\/Exam(?:Index)?Screen\./,
  /\/src\/features\/lesson\/LessonTranscriptPanel\./,
  // El banco de preguntas de demostración, de unos 600 KB, que solo se baja cuando una pantalla lo pide
  /\/src\/demo\/content\/bank\./,
];

/**
 * Fuentes que un alumno que lee en español no necesita al abrir. El navegador baja cada subconjunto cuando un
 * texto usa sus letras (unicode-range), así que con red siguen funcionando. Latin cubre el español completo
 */
export const OFF_FIRST_VISIT_FONTS =
  '**/*-{cyrillic,cyrillic-ext,greek,greek-ext,vietnamese,latin-ext}-*.woff2';

/**
 * Tope de lo que la precarga de pregrado puede pesar, que revisa tests/security/build-policy.test.ts con el build real.
 * El de producción antes de esta política tenía 498 archivos y 5.6 MB sin comprimir, y el estimado de la política
 * era de 378 y 3.6 MB. El tope deja un margen de cerca de 15 por ciento para que crezca con calma, pero no sin que
 * alguien lo vea. Si una pantalla nueva del alumno lo pasa, se sube aquí a propósito y se anota en docs/PRECARGA.md.
 * El 17 de diciembre de 2026 el tope de archivos subió de 430 a 470. Ayuda, Mis calificaciones, el historial de
 * cuestionarios, el avance de las clases y el pie de página son del alumno y sumaron 17 archivos pequeños (442 archivos
 * y 3.98 MB). El tope de peso no cambió.
 * El 31 de diciembre de 2026 subió a 550 archivos y 4.8 MB con el rediseño de interiores. Las pantallas propias de la sesión
 * de repaso, la tarjeta nueva, Configuración, el Calendario y el intento por páginas son del alumno. Antes de subirlo
 * salieron de la precarga el blog y la portada del ENARM, que están apagados.
 * El 1 de enero de 2027 volvió a entrar Repasar y Mazos en una sola pantalla (bandera studyHub), porque se prende sin volver a
 * construir y Repasar tiene que abrir sin conexión ese mismo día. Son 4 archivos y 70 KB, y quedó en 538 y 4.66 MB.
 * Ese mismo día la segunda entrega del rediseño llegó a 565 archivos y 4.83 MB. No se subió el tope. Siete archivos venían
 * repetidos en la lista y salieron las pantallas de tres banderas apagadas, la encuesta de exalumnos y el segundo factor
 * del equipo. Quedó en 545 y 4.72 MB
 * Con los arreglos de la auditoría de apertura, también del 1 de enero, el tope de archivos subió a 555. Tres módulos que ya
 * existían o que usan dos pantallas quedaron en su propio archivo y suman menos de 3 KB, así que son 551 y 4.79 MB. El tope
 * de peso, que es lo que se siente en un teléfono, no cambió
 */
export const PRECACHE_BUDGET = { files: 555, rawBytes: 4_800_000 } as const;

const normalize = (path: string) => path.replaceAll('\\', '/');

/** Si un chunk es raíz de lo apartado, por la ruta del módulo que le da nombre */
export function isOffFirstVisitRoot(chunk: ChunkNode): boolean {
  const id = chunk.facadeModuleId ? normalize(chunk.facadeModuleId) : '';
  return id !== '' && OFF_FIRST_VISIT_SOURCES.some((pattern) => pattern.test(id));
}

export interface PrecacheExclusions {
  /** Archivos JavaScript que no se precargan */
  files: Set<string>;
  /** Hojas de estilo que solo usaban esos archivos */
  css: Set<string>;
}

/**
 * Los archivos que salen de la precarga. Se parte de la entrada de la app y se camina por todas las importaciones,
 * salvo las dinámicas que llevan a una raíz apartada. Eso es lo que el alumno puede necesitar. Lo que solo se
 * alcanza desde las raíces apartadas sale. Lo compartido con lo del alumno se queda
 */
export function precacheExclusions(
  chunks: readonly ChunkNode[],
  isRoot: (chunk: ChunkNode) => boolean = isOffFirstVisitRoot,
): PrecacheExclusions {
  const byName = new Map(chunks.map((chunk) => [chunk.fileName, chunk]));
  const roots = new Set(chunks.filter(isRoot).map((chunk) => chunk.fileName));

  const kept = new Set<string>();
  const pending = chunks.filter((chunk) => chunk.isEntry).map((chunk) => chunk.fileName);
  while (pending.length > 0) {
    const name = pending.pop() as string;
    const chunk = byName.get(name);
    if (!chunk || kept.has(name)) continue;
    kept.add(name);
    pending.push(...chunk.imports, ...chunk.dynamicImports.filter((target) => !roots.has(target)));
  }

  const files = new Set<string>();
  const stack = [...roots];
  while (stack.length > 0) {
    const name = stack.pop() as string;
    const chunk = byName.get(name);
    if (!chunk || kept.has(name) || files.has(name)) continue;
    files.add(name);
    stack.push(...chunk.imports, ...chunk.dynamicImports);
  }

  const keptCss = new Set<string>();
  for (const name of kept) for (const sheet of byName.get(name)?.css ?? []) keptCss.add(sheet);
  const css = new Set<string>();
  for (const name of files)
    for (const sheet of byName.get(name)?.css ?? []) if (!keptCss.has(sheet)) css.add(sheet);
  return { files, css };
}

/** Quita de la lista de precarga de Workbox lo que sale. Nunca toca index.html, el manifest ni los iconos */
export function withoutExcluded<Entry extends { url: string }>(
  entries: readonly Entry[],
  exclusions: PrecacheExclusions,
): Entry[] {
  return entries.filter(
    (entry) => !exclusions.files.has(entry.url) && !exclusions.css.has(entry.url),
  );
}
