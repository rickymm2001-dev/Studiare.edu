// Motor del simulador de parcial (docs/SIMULADOR_DE_PARCIAL.md). Funciones puras, sin React ni Dexie. El reloj, las
// opciones de cuántas preguntas, el resumen de la navegación y el desglose por clase. La calificación la hace el servidor.
// Aquí solo se cuenta lo que ya pasó en el intento. Nada de pronósticos ni de calificación estimada

/** Las cantidades que se ofrecen además de todas */
export const EXAM_COUNT_STEPS = [10, 20, 40] as const;

/** Cuándo el reloj avisa que queda poco. Un minuto o la décima parte del tiempo, lo que sea mayor */
export const LOW_TIME_FLOOR_SECONDS = 60;

/** Segundos que quedan hasta el límite, redondeados hacia arriba y nunca negativos */
export function secondsUntil(deadlineMs: number, nowMs: number): number {
  return Math.max(0, Math.ceil((deadlineMs - nowMs) / 1000));
}

/** El momento del límite a partir de los segundos que dijo el servidor y la hora del navegador al recibirlos */
export function deadlineFrom(secondsLeft: number, receivedAtMs: number): number {
  return receivedAtMs + Math.max(0, secondsLeft) * 1000;
}

/** Segundos como reloj. 5:07, o 1:05:07 desde una hora */
export function formatExamClock(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const rest = String(safe % 60).padStart(2, '0');
  return hours > 0
    ? `${String(hours)}:${String(minutes).padStart(2, '0')}:${rest}`
    : `${String(minutes)}:${rest}`;
}

/** Si el reloj ya está en la parte final del tiempo */
export function isLowTime(secondsLeft: number, totalSeconds: number): boolean {
  return secondsLeft <= Math.max(LOW_TIME_FLOOR_SECONDS, Math.ceil(totalSeconds / 10));
}

export interface CountOption {
  /** Cuántas preguntas. En la opción de todas es el máximo que se puede */
  count: number;
  /** La opción de todas las disponibles, con el tope del servidor */
  all: boolean;
}

/**
 * Las opciones de cuántas preguntas. Los pasos fijos que caben y al final todas, con el tope. Sin preguntas no hay
 * opciones. Si un paso es igual a todas, solo queda todas
 */
export function countOptions(available: number, max: number): CountOption[] {
  const top = Math.max(0, Math.min(Math.floor(available), Math.floor(max)));
  if (top === 0) return [];
  const steps: CountOption[] = EXAM_COUNT_STEPS.filter((step) => step < top).map((count) => ({
    count,
    all: false,
  }));
  return [...steps, { count: top, all: true }];
}

/** Tiempo total de un simulador de tantas preguntas */
export function totalSeconds(count: number, secondsPerQuestion: number): number {
  return Math.max(0, count) * Math.max(0, secondsPerQuestion);
}

/** Porcentaje entero de aciertos sobre lo calificado. null si no hubo nada calificado */
export function percentOf(correct: number, graded: number): number | null {
  if (graded <= 0) return null;
  return Math.round((100 * Math.max(0, Math.min(correct, graded))) / graded);
}

export interface NavigationSummary {
  total: number;
  answered: number;
  flagged: number;
  unanswered: number;
}

/** Cuántas van contestadas, marcadas para revisar y sin contestar */
export function navigationSummary(
  questionIds: readonly string[],
  answered: ReadonlySet<string>,
  flagged: ReadonlySet<string>,
): NavigationSummary {
  let done = 0;
  let marks = 0;
  for (const id of questionIds) {
    if (answered.has(id)) done += 1;
    if (flagged.has(id)) marks += 1;
  }
  return {
    total: questionIds.length,
    answered: done,
    flagged: marks,
    unanswered: questionIds.length - done,
  };
}

/** La siguiente pregunta sin contestar después de la actual, dando la vuelta. null si ya están todas */
export function nextUnanswered(
  questionIds: readonly string[],
  answered: ReadonlySet<string>,
  current: number,
): number | null {
  const total = questionIds.length;
  for (let step = 1; step <= total; step += 1) {
    const index = (current + step) % total;
    const id = questionIds[index];
    if (id !== undefined && !answered.has(id)) return index;
  }
  return null;
}

export interface LessonTally {
  lessonId: string;
  title: string;
  position: number;
  correct: number;
  graded: number;
}

export interface LessonBreakdownRow extends LessonTally {
  percent: number | null;
}

/** El desglose por clase en el orden de las clases, con el porcentaje de cada una */
export function lessonBreakdown(tallies: readonly LessonTally[]): LessonBreakdownRow[] {
  return [...tallies]
    .sort((a, b) => a.position - b.position || a.title.localeCompare(b.title, 'es'))
    .map((row) => ({ ...row, percent: percentOf(row.correct, row.graded) }));
}
