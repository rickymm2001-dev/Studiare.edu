// El día en un cuadro, con su nombre corto arriba, o con el mes donde se juntan fechas de varios meses. Adorna la fecha, que siempre va escrita a un lado
import { cn } from '@/ui/cn';
import { shortMonth, shortWeekday } from './dayFormat';

export function DayTile({
  day,
  top = 'weekday',
  className,
}: {
  day: string;
  /** Qué va arriba del número */
  top?: 'weekday' | 'month';
  className?: string;
}) {
  return (
    <span
      aria-hidden
      className={cn(
        'grid size-12 shrink-0 place-content-center justify-items-center rounded-md',
        className,
      )}
    >
      <span className="text-xs leading-tight font-semibold">
        {top === 'month' ? shortMonth(day) : shortWeekday(day)}
      </span>
      <span className="text-xl leading-tight font-extrabold tabular-nums">
        {Number(day.slice(8))}
      </span>
    </span>
  );
}
