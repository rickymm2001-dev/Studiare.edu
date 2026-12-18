// Cuándo una clase cuenta como terminada. Es la única regla, y la usan el temario de la clase, Mis cursos e Inicio.
//
// Entradas. El porcentaje visto de la clase, de 0 a 100 o null si no se sabe, y si el alumno la marcó como vista
// Salidas. Si está terminada, y cuánto cuenta en el avance de un curso
// Umbral. LESSON_DONE_PERCENT, 90 por ciento, con el porcentaje redondeado al entero que se muestra
//
// Una clase está terminada si el alumno vio el umbral O si la marcó a mano. La marca va aparte de los segundos
// vistos. En el servidor vive en lesson_seen_marks y no toca lesson_progress, así que marcar una clase no cuenta como
// video visto en la regla de devoluciones del 10 por ciento, que sigue leyendo solo lo reproducido.
//
// El panel del instructor usa el mismo 90 en la base (instr_students, sobre lesson_watch_percent)

/** Desde este porcentaje visto una clase cuenta como terminada */
export const LESSON_DONE_PERCENT = 90;

export interface LessonProgressFacts {
  /** De 0 a 100. Null si no se sabe */
  watchedPercent: number | null;
  /** El alumno la marcó como vista. Sin dato cuenta como no marcada */
  seenMarked?: boolean | undefined;
}

const known = (percent: number | null | undefined): percent is number =>
  typeof percent === 'number' && Number.isFinite(percent);

/** Si la clase está terminada. Vista al umbral o marcada a mano */
export function isLessonDone(facts: LessonProgressFacts): boolean {
  if (facts.seenMarked === true) return true;
  return known(facts.watchedPercent) && Math.round(facts.watchedPercent) >= LESSON_DONE_PERCENT;
}

/**
 * Cuánto cuenta la clase en el avance de un curso, de 0 a 100. Marcada a mano cuenta completa. Si no, lo visto, y lo
 * desconocido cuenta cero
 */
export function lessonProgressPercent(facts: LessonProgressFacts): number {
  if (facts.seenMarked === true) return 100;
  if (!known(facts.watchedPercent)) return 0;
  return Math.min(Math.max(facts.watchedPercent, 0), 100);
}

/**
 * El porcentaje visto que se le muestra al alumno, con lo que sabe el servidor y lo que guardó este dispositivo. Es
 * el mayor de los dos. Lo local cubre lo que el servidor no tiene, sea porque no hay red, porque todavía no cuenta
 * ese video o porque la clase se vio antes de que el servidor empezara a contar. Así el avance que el alumno ya
 * veía en el temario nunca retrocede. Null si ninguno sabe.
 *
 * Esto es solo lo que ve el alumno. Lo local mide hasta dónde llegó la barra, no lo reproducido, y nunca sale del
 * dispositivo. Las devoluciones y el panel del instructor leen únicamente lo que el servidor contó y topó
 */
export function resolveWatchedPercent(
  server: number | null | undefined,
  local: number | null | undefined,
): number | null {
  if (known(server) && known(local)) return Math.max(server, local);
  if (known(server)) return server;
  return known(local) ? local : null;
}
