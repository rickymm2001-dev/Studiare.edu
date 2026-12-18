// El dueño del reloj del Pomodoro. El marco de la app lo monta una sola vez mientras hay sesión, así una fase que
// termina se cierra, suena, notifica y anota sus minutos en cualquier pantalla, no solo en Inicio, Repasar o una clase.
// No pinta nada. El aviso con el botón de la fase siguiente sigue en esas pantallas (PomodoroNotice) y la barra de
// arriba dice que la fase terminó (PomodoroPill)
import type { ReadySession } from '../shared/RequireSession';
import { usePomodoroClock } from './usePomodoro';

export function PomodoroClock({ session }: { session: ReadySession }) {
  usePomodoroClock(session);
  return null;
}
