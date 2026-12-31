// El día en un cuadro, con su nombre corto arriba. Adorna la fecha, que siempre va escrita a un lado
import { cn } from '@/ui/cn';
import { shortWeekday } from './dayFormat';

export function DayTile({ day, className }: { day: string; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        'grid size-12 shrink-0 place-content-center justify-items-center rounded-md',
        className,
      )}
    >
      <span className="text-xs leading-tight font-semibold">{shortWeekday(day)}</span>
      <span className="text-xl leading-tight font-extrabold tabular-nums">
        {Number(day.slice(8))}
      </span>
    </span>
  );
}
