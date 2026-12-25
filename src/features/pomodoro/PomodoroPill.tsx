// El Pomodoro a la vista en la barra de arriba (16 de diciembre de 2026). Aparece mientras corre o está en pausa, con el
// tiempo que queda, y lleva al Inicio, donde están sus controles. Lee el mismo reloj guardado que el Inicio y Repasar,
// así que nunca cuenta otra cosa. No registra eventos ni cierra la fase, eso lo hace PomodoroClock. Cuando una fase
// termina se queda a la vista diciendo que terminó, en cualquier pantalla, hasta que el alumno atiende el aviso
import { Timer } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { screenPath } from '@/app/screens';
import { t } from '@/i18n/es-MX';
import { cn } from '@/ui/cn';
import { formatClock, remainingMs, usePomodoroTimer } from './timer';
import { usePomodoroUi } from './usePomodoro';

export function PomodoroPill({ userId, light }: { userId: string; light: boolean }) {
  const timer = usePomodoroTimer();
  const [now, setNow] = useState(() => Date.now());
  const active = timer.status !== 'idle' && timer.userId === userId;
  // La fase que ya cerró el reloj y cuyo aviso sigue sin atender
  const finished = usePomodoroUi((ui) => ui.finished);
  const closed = !active && finished !== null && timer.userId === userId;
  useEffect(() => {
    if (!active) return undefined;
    const tick = window.setInterval(() => {
      setNow(Date.now());
    }, 1000);
    return () => {
      window.clearInterval(tick);
    };
  }, [active]);
  if (!active && !closed) return null;
  const left = closed ? 0 : Math.max(0, remainingMs(timer, now));
  const phase = t.pomodoro.phases[closed ? finished : timer.phase];
  const clock = formatClock(left);
  // La fase terminó. El reloj de la app ya la cerró, o está por cerrarla en este mismo segundo
  const done = closed || (timer.status === 'running' && left === 0);
  return (
    <Link
      to={screenPath('home')}
      data-pomodoro-pill
      aria-label={done ? t.pomodoro.finished(phase) : t.pomodoro.remaining(clock, phase)}
      className={cn(
        // En el teléfono va sin ícono y con menos aire, para que la barra quepa sin hacer scroll de lado
        'inline-flex min-h-10 items-center gap-1.5 rounded-full px-2.5 text-sm font-bold tabular-nums outline-none focus-visible:outline-2 focus-visible:outline-focus sm:px-3',
        light ? 'bg-primary-soft text-primary-ink' : 'bg-white/12 text-slate-fg',
      )}
    >
      <Timer
        aria-hidden
        className={cn(
          'hidden size-4 sm:block',
          timer.status === 'running' && 'motion-safe:animate-pulse',
        )}
      />
      {done ? (
        <>
          <span data-pomodoro-short className="sm:hidden">
            {clock}
          </span>
          <span data-pomodoro-long className="hidden sm:inline">
            {t.pomodoro.finished(phase)}
          </span>
        </>
      ) : (
        clock
      )}
    </Link>
  );
}
