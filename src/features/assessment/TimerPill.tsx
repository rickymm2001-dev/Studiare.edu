// El reloj del intento, en una píldora. Va en la barra del título en computadora y arriba de la pregunta en el teléfono.
// No se anuncia cada segundo. Solo avisa, una vez, cuando queda poco
import { Clock } from 'lucide-react';
import { formatExamClock, isLowTime } from '@/engines/partialExam';
import { assessmentText } from '@/i18n/lanes/assessment';
import { cn } from '@/ui/cn';

const text = assessmentText.timer;

export function TimerPill({
  secondsLeft,
  totalSeconds,
  className,
}: {
  secondsLeft: number;
  /** El tiempo completo del intento, para saber cuándo queda poco */
  totalSeconds: number;
  className?: string;
}) {
  const low = isLowTime(secondsLeft, totalSeconds);
  return (
    <div
      className={cn(
        'inline-flex min-h-10 items-center gap-2 rounded-full px-4 whitespace-nowrap',
        low ? 'bg-danger-soft text-danger' : 'bg-primary-soft text-heading',
        className,
      )}
    >
      <Clock aria-hidden className="size-4 shrink-0" />
      <span aria-hidden className="text-sm font-semibold">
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
