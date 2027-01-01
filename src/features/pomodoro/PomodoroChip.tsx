// Pomodoro en una píldora, para tenerlo a la mano sin salir de la clase. Usa el mismo reloj que la tarjeta de
// Repasar (usePomodoro), así lo que arrancas en un lugar sigue en el otro y cada fase cuenta igual en la racha y en
// Progreso. Un toque lo arranca o lo pausa, y mientras corre aparece el botón de reiniciar
import { Pause, RotateCcw, Timer } from 'lucide-react';
import { t } from '@/i18n/es-MX';
import { lessonLaneText } from '@/i18n/lanes/lesson';
import { cn } from '@/ui/cn';
import type { ReadySession } from '../shared/RequireSession';
import { formatClock } from './timer';
import { usePomodoro } from './usePomodoro';

const text = lessonLaneText.pomodoroChip;

export function PomodoroChip({
  session,
  className,
}: {
  session: ReadySession;
  className?: string;
}) {
  const { state, left, total, start, pause, resume, stop } = usePomodoro(session);
  const running = state.status === 'running';
  const idle = state.status === 'idle';
  const isBreak = state.phase !== 'focus';
  const phase = t.pomodoro.phases[state.phase];
  const clock = formatClock(left);
  const done = total > 0 ? Math.min(1, Math.max(0, 1 - left / total)) : 0;
  return (
    <div className={cn('flex items-center gap-1', className)}>
      <button
        type="button"
        onClick={idle ? start : running ? pause : resume}
        aria-label={text.label(clock, phase, running)}
        className={cn(
          'relative inline-flex min-h-11 min-w-11 items-center justify-center gap-2 overflow-hidden rounded-full border px-3.5 text-sm max-sm:gap-1.5 max-sm:px-2.5 font-semibold tabular-nums transition-colors focus-visible:outline-offset-2',
          running
            ? isBreak
              ? 'border-line-strong bg-surface text-fg'
              : 'border-indicator bg-surface text-primary-ink'
            : 'border-line bg-surface text-heading hover:bg-muted',
        )}
      >
        {/* Lo que va de la fase, como una barra detrás del texto */}
        {!idle ? (
          <span
            aria-hidden
            className={cn(
              'absolute inset-y-0 left-0 opacity-20',
              running ? 'bg-canvas' : 'bg-indicator',
            )}
            style={{ width: `${String(Math.round(done * 100))}%` }}
          />
        ) : null}
        {running ? (
          <Pause aria-hidden className="relative size-4" />
        ) : (
          <Timer aria-hidden className="relative size-4" />
        )}
        {/* En el teléfono quedan el icono y el tiempo. La fase va en el nombre del botón. En uno de 360 px, sin arrancar queda
            solo el icono, así el encabezado de la clase no se parte en dos renglones */}
        <span className="relative max-sm:hidden">{phase}</span>
        <span className={cn('relative', idle ? 'max-[24rem]:hidden' : null)}>{clock}</span>
      </button>
      {!idle ? (
        <button
          type="button"
          onClick={() => {
            stop(false);
          }}
          aria-label={text.reset}
          className="inline-flex size-touch items-center justify-center rounded-full text-fg-muted transition-colors hover:bg-muted hover:text-fg"
        >
          <RotateCcw aria-hidden className="size-4" />
        </button>
      ) : null}
    </div>
  );
}
