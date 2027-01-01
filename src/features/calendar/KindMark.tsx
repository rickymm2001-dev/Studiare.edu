// La seña de una fecha, para no distinguirlas solo por el color. Bandera en un examen, círculo en un pendiente, palomeado si
// ya se hizo, y punto en otra fecha
import { Check, Circle, Flag } from 'lucide-react';
import { isExamKind, type CalendarDateKind } from '@/data/schemas/studentDates';
import { cn } from '@/ui/cn';

export function KindMark({
  kind,
  done,
  className,
}: {
  kind: CalendarDateKind;
  done: boolean;
  className?: string;
}) {
  const size = cn('size-3.5 shrink-0', className);
  if (isExamKind(kind)) return <Flag aria-hidden className={size} />;
  if (kind === 'pending') {
    return done ? (
      <Check aria-hidden strokeWidth={3} className={size} />
    ) : (
      <Circle aria-hidden strokeWidth={2.5} className={size} />
    );
  }
  return (
    <span aria-hidden className={cn(size, 'grid place-items-center')}>
      <span className="size-1.5 rounded-full bg-current" />
    </span>
  );
}
