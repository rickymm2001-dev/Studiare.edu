// La seña de una fecha, para no distinguirlas solo por el color. Bandera en un examen, círculo en un pendiente, palomeado si
// ya se hizo, y punto en otra fecha
import { Check, Circle, Flag } from 'lucide-react';
import { isExamKind, type CalendarDateKind } from '@/data/schemas/studentDates';
import { cn } from '@/ui/cn';
import { SUBJECT_TONE_CLASSES, type SubjectTone } from '@/ui/tones';

export function KindMark({
  kind,
  done,
  tone = null,
  inline = false,
  className,
}: {
  kind: CalendarDateKind;
  done: boolean;
  /** La pinta con el color lleno de la fecha. Sin él va del color del texto */
  tone?: SubjectTone | null;
  /** Va dentro de un texto de varios renglones, al principio */
  inline?: boolean;
  className?: string;
}) {
  const tones = tone === null ? null : SUBJECT_TONE_CLASSES[tone];
  const size = cn('size-3.5 shrink-0', inline && 'mr-1 inline-block align-[-0.15em]', className);
  const mark = cn(size, tones?.stroke);
  if (isExamKind(kind)) return <Flag aria-hidden strokeWidth={2.5} className={mark} />;
  if (kind === 'pending') {
    return done ? (
      <Check aria-hidden strokeWidth={3} className={mark} />
    ) : (
      <Circle aria-hidden strokeWidth={2.5} className={mark} />
    );
  }
  return (
    // Dentro de un texto el punto no lleva caja, para no dejar un hueco antes del título
    <span
      aria-hidden
      className={
        inline
          ? cn(
              'mr-1 inline-block rounded-full align-middle',
              tones?.solid ?? 'bg-current',
              className,
              'size-1.5',
            )
          : cn(size, 'grid place-items-center')
      }
    >
      {inline ? null : (
        <span className={cn('size-1.5 rounded-full', tones?.solid ?? 'bg-current')} />
      )}
    </span>
  );
}
