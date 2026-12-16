// El Pomodoro a la vista en la barra de arriba (16 de diciembre de 2026). Solo aparece mientras corre o está en pausa,
// con el tiempo que queda, y lleva al Inicio, donde están sus controles. Lee el mismo reloj guardado que el Inicio y
// Repasar, así que nunca cuenta otra cosa. No registra eventos, eso lo hacen las tarjetas con controles
import { Timer } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { screenPath } from '@/app/screens';
import { t } from '@/i18n/es-MX';
import { cn } from '@/ui/cn';
import { formatClock, remainingMs, usePomodoroTimer } from './timer';

export function PomodoroPill({ userId, light }: { userId: string; light: boolean }) {
  const timer = usePomodoroTimer();
  const [now, setNow] = useState(() => Date.now());
  const active = timer.status !== 'idle' && timer.userId === userId;
  useEffect(() => {
    if (!active) return undefined;
    const tick = window.setInterval(() => {
      setNow(Date.now());
    }, 1000);
    return () => {
      window.clearInterval(tick);
    };
  }, [active]);
  if (!active) return null;
  const left = Math.max(0, remainingMs(timer, now));
  const phase = t.pomodoro.phases[timer.phase];
  const clock = formatClock(left);
  // Si la fase terminó mientras no había controles a la vista, se dice y el Inicio la registra al abrirlo
  const done = timer.status === 'running' && left === 0;
  return (
    <Link
      to={screenPath('home')}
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
          <span className="sm:hidden">{clock}</span>
          <span className="hidden sm:inline">{t.pomodoro.finished(phase)}</span>
        </>
      ) : (
        clock
      )}
    </Link>
  );
}
