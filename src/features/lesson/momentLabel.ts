// Cómo se nombra un momento de la clase en la interfaz. El reloj solo, 12:34, y con la parte cuando no es la
// primera. La numeración de las partes es la del reproductor, que empieza en 1
import type { LessonMoment } from '@/engines/lessonMoments';
import { formatLessonClock } from '@/engines/lessonMoments';
import { lessonLaneText } from '@/i18n/lanes/lesson';

/** El reloj del momento, 12:34 */
export const momentClock = (moment: LessonMoment): string => formatLessonClock(moment.seconds);

/** Lo que lee el lector de pantalla, con la parte si no es la primera */
export function momentSpoken(moment: LessonMoment): string {
  const clock = momentClock(moment);
  return moment.part > 1 ? lessonLaneText.notes.part(moment.part, clock) : clock;
}
