/**
 * Lo que sigue en el Inicio del alumno de pregrado (replanteo del 10 de diciembre de 2026).
 *
 * Qué hace. Se adelanta a lo que viene con datos que la app ya tiene: la siguiente clase del curso en que
 * va, cuántas tarjetas se le suman mañana, cuánto le falta para terminar el bloque y qué accesos vencen
 * pronto. Nunca pronostica calificaciones ni resultados de examen.
 * Entradas. Las clases del alumno en orden con su marca de vista, la clase en que va, su pronóstico de
 * tarjetas (de src/engines/dueForecast.ts) y los accesos con sus días restantes.
 * Salidas. Renglones en este orden: siguiente clase, tarjetas de mañana, avance del bloque y accesos por
 * vencer. Un renglón sin datos no aparece, salvo el de tarjetas, que dice calibrando y cuánto falta.
 * Umbrales. 10 tarjetas ya programadas para pronosticar mañana (TOMORROW_MIN_SCHEDULED). Los accesos se
 * avisan a 30 días o menos, como Mis cursos, y se muestran hasta 2.
 */

/** Tarjetas ya estudiadas, con su fecha de repaso, que hacen falta para decir cuántas vencen mañana */
export const TOMORROW_MIN_SCHEDULED = 10;
/** Cuántos accesos por vencer se listan */
export const MAX_EXPIRING_ROWS = 2;

export interface NextUpLesson {
  id: string;
  title: string;
  blockId: string;
  /** Si ya la vio completa */
  seen: boolean;
}

export interface NextUpCards {
  /** Tarjetas activas que ya tienen una fecha de repaso */
  scheduled: number;
  /** Vencidas hoy, acumuladas, de forecastDue */
  dueToday: number;
  /** Vencidas hasta el fin de mañana, acumuladas, de forecastDue */
  dueTomorrow: number;
}

export interface NextUpExpiry {
  title: string;
  /** Días que faltan, redondeado hacia arriba. Negativo si ya venció */
  days: number;
}

export interface NextUpInput {
  /** Todas las clases del alumno en el orden de Mis cursos */
  lessons: readonly NextUpLesson[];
  /** La clase en que va, o null si no tiene clases */
  currentLessonId: string | null;
  /** El título del bloque de la clase en que va */
  currentBlockTitle: string | null;
  /** null si todavía no se pudo calcular el pronóstico */
  cards: NextUpCards | null;
  expiries: readonly NextUpExpiry[];
  /** Desde cuántos días antes del vencimiento se avisa */
  warningDays: number;
}

export type NextUpRow =
  | { kind: 'nextLesson'; lessonId: string; title: string }
  | { kind: 'tomorrowCards'; state: 'ready'; added: number }
  | { kind: 'tomorrowCards'; state: 'calibrating'; have: number; need: number }
  | {
      kind: 'blockProgress';
      blockTitle: string;
      seen: number;
      total: number;
      remaining: number;
    }
  | { kind: 'expiring'; title: string; days: number };

export function nextUp(input: NextUpInput): NextUpRow[] {
  const rows: NextUpRow[] = [];
  const { lessons, currentLessonId } = input;
  const current =
    currentLessonId === null ? -1 : lessons.findIndex((l) => l.id === currentLessonId);

  // La siguiente clase sin terminar después de la actual
  if (current >= 0) {
    const next = lessons.slice(current + 1).find((lesson) => !lesson.seen);
    if (next) rows.push({ kind: 'nextLesson', lessonId: next.id, title: next.title });
  }

  // Tarjetas de mañana. Lo acumulado de mañana menos lo acumulado de hoy es lo que se suma
  if (input.cards !== null) {
    if (input.cards.scheduled < TOMORROW_MIN_SCHEDULED) {
      rows.push({
        kind: 'tomorrowCards',
        state: 'calibrating',
        have: input.cards.scheduled,
        need: TOMORROW_MIN_SCHEDULED,
      });
    } else {
      rows.push({
        kind: 'tomorrowCards',
        state: 'ready',
        added: Math.max(0, input.cards.dueTomorrow - input.cards.dueToday),
      });
    }
  }

  // Cuánto falta del bloque en que va
  if (current >= 0 && input.currentBlockTitle !== null) {
    const blockId = lessons[current]?.blockId;
    const inBlock = lessons.filter((lesson) => lesson.blockId === blockId);
    const seen = inBlock.filter((lesson) => lesson.seen).length;
    if (inBlock.length > 0) {
      rows.push({
        kind: 'blockProgress',
        blockTitle: input.currentBlockTitle,
        seen,
        total: inBlock.length,
        remaining: inBlock.length - seen,
      });
    }
  }

  // Accesos por vencer, el más próximo primero. Los ya vencidos no se avisan
  const soon = input.expiries
    .filter((entry) => entry.days >= 0 && entry.days <= input.warningDays)
    .sort((a, b) => a.days - b.days)
    .slice(0, MAX_EXPIRING_ROWS);
  for (const entry of soon) rows.push({ kind: 'expiring', title: entry.title, days: entry.days });

  return rows;
}
