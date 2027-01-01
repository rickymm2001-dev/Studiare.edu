// El reloj del intento, en una píldora. Va arriba de la navegación en computadora y arriba de la pregunta en el teléfono.
// No se anuncia cada segundo. Solo avisa, una vez, cuando queda poco
import { AlarmClock, Clock } from 'lucide-react';
import { formatExamClock, isLowTime } from '@/engines/partialExam';
import { assessmentText } from '@/i18n/lanes/assessment';
import { cn } from '@/ui/cn';

const text = assessmentText.timer;

export function TimerPill({
  secondsLeft,
  totalSeconds,
  compact = false,
  className,
}: {
  secondsLeft: number;
  /** El tiempo completo del intento, para saber cuándo queda poco */
  totalSeconds: number;
  /** En el teléfono esconde el rótulo para que quepa junto a otro botón. El lector de pantalla lo sigue diciendo */
  compact?: boolean;
  className?: string;
}) {
  const low = isLowTime(secondsLeft, totalSeconds);
  // Con el rótulo escondido, el ícono cambia para que el aviso no dependa solo del color
  const Icon = low ? AlarmClock : Clock;
  return (
    <div
      className={cn(
        'inline-flex min-h-10 items-center gap-2 rounded-full px-4 whitespace-nowrap',
        compact && 'shrink-0 max-sm:px-3',
        low ? 'bg-danger-soft text-danger' : 'bg-primary-soft text-heading',
        className,
      )}
    >
      <Icon aria-hidden className="size-4 shrink-0" />
      <span aria-hidden className={cn('text-sm font-semibold', compact && 'max-sm:hidden')}>
        {low ? text.low : text.label}
      </span>
      <span
        role="timer"
        aria-live="off"
        aria-label={text.label}
        className="min-w-11 text-right text-xl font-bold tabular-nums"
      >
        {formatExamClock(secondsLeft)}
      </span>
      <span role="status" className="sr-only">
        {low ? text.low : ''}
      </span>
    </div>
  );
}
