// Cuándo una clase cuenta como vista para la racha de pregrado. Lleva la cuenta de la reproducción continua de un
// paso por el video con el mismo motor del avance (src/engines/watchProgress.ts), así un salto de 10 segundos o un
// arrastre en la barra no suman. Al juntar lo que pide la racha avisa una sola vez. Corre aunque el servidor no lleve
// el avance de ese video, porque la marca de estudio es de este dispositivo
import { breakContinuity, initialWatchState, onTimeUpdate } from '@/engines/watchProgress';

export interface StudyWatchCounter {
  /** Un aviso de tiempo del reproductor */
  time: (seconds: number, duration: number) => void;
  /** Pausa, final o salto. Lo que siga no continúa lo anterior */
  stop: () => void;
}

export function studyWatchCounter(neededSeconds: number, onReached: () => void): StudyWatchCounter {
  let state = initialWatchState();
  let watched = 0;
  let reached = false;
  return {
    time(seconds, duration) {
      if (reached) return;
      const result = onTimeUpdate(state, seconds, duration > 0 ? duration : null);
      state = result.state;
      if (result.report) watched += result.report.delta;
      if (watched >= neededSeconds) {
        reached = true;
        onReached();
      }
    },
    stop() {
      state = breakContinuity(state);
    },
  };
}
