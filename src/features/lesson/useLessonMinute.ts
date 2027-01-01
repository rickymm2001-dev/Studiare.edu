// Lo que cambia con el minuto del video, como la nota que va sonando o el reloj del campo. El reloj de la clase no avisa
// cada segundo para no volver a pintar la pantalla, así que aquí se le pregunta una vez por segundo y quien lo usa solo se
// vuelve a pintar si lo que pidió cambió. Por eso se pide un texto o un número y no un objeto
import { useCallback, useSyncExternalStore } from 'react';
import type { LessonMoment } from '@/engines/lessonMoments';
import { useLessonClock } from '../video/useLessonClock';

const EVERY_MS = 1000;

export function useLessonMinute<T extends string | number | null>(
  select: (now: LessonMoment | null) => T,
): T {
  const clock = useLessonClock();
  const { available } = clock;
  const subscribe = useCallback(
    (notify: () => void) => {
      if (!available) return () => undefined;
      const timer = window.setInterval(notify, EVERY_MS);
      return () => {
        window.clearInterval(timer);
      };
    },
    [available],
  );
  return useSyncExternalStore(subscribe, () => select(clock.now()));
}
