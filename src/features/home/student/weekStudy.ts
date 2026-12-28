// Lo que el alumno de pregrado estudió esta semana además de los minutos de la bitácora (hallazgo B24). Los minutos
// de «Estudio esta semana» salen de los repasos, los simuladores y el Pomodoro. Las clases y los cuestionarios no son
// eventos de la bitácora, así que aquí se cuentan aparte con lo que el cliente ya sabe, sin pedir nada nuevo al
// servidor
// - Clases. El último aviso del reproductor que guarda el servidor por clase (lastWatchedAt de my_lesson_progress),
//   con el mismo mínimo de reproducción que pide la racha. Vale lo visto en cualquier dispositivo
// - Cuestionarios. El último envío de cada cuestionario guardado en este dispositivo (localQuizScores). Lo enviado
//   desde otro dispositivo no se sabe aquí sin pedir las calificaciones de cada unidad
// Los minutos de video por semana no se pueden sacar. El servidor guarda lo visto de cada clase sumado de siempre y
// solo la fecha del último aviso, no cuánto se vio cada día
import type { MySubject } from '@/data/catalog/myCourses';
import { addDays, studyDayStart } from '@/engines/studyDay';
import { MIN_LESSON_SECONDS } from '@/features/progress/studyMarks';

/** El lunes de la semana de un día de estudio (AAAA-MM-DD). La semana va de lunes a domingo */
export function weekMonday(today: string): string {
  const weekday = new Date(`${today}T12:00:00Z`).getUTCDay();
  return addDays(today, -((weekday + 6) % 7));
}

/** El instante en que empieza la semana de estudio, el lunes a las 4 a. m. de la zona del alumno, en milisegundos */
export function weekStartsAt(today: string, timeZone: string): number {
  return studyDayStart(weekMonday(today), timeZone).getTime();
}

/**
 * Cuántas clases distintas tuvieron reproducción desde since. Cuenta la clase cuyo último aviso cae en la semana y
 * que ya juntó el mínimo de la racha. Una clase solo marcada a mano no cuenta, porque la marca no trae fecha
 */
export function lessonsWatchedSince(subjects: readonly MySubject[], since: number): number {
  const seen = new Set<string>();
  for (const subject of subjects) {
    for (const block of subject.blocks) {
      for (const lesson of block.lessons) {
        if (!lesson.lastWatchedAt || lesson.watchedSeconds < MIN_LESSON_SECONDS) continue;
        const at = Date.parse(lesson.lastWatchedAt);
        if (Number.isFinite(at) && at >= since) seen.add(lesson.id);
      }
    }
  }
  return seen.size;
}

/** Cuántos cuestionarios distintos se enviaron desde since. times trae el último envío de cada uno, en milisegundos */
export function quizzesSentSince(times: readonly number[], since: number): number {
  return times.filter((at) => Number.isFinite(at) && at >= since).length;
}
