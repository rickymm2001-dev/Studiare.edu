// El minuto de una línea o de una tarjeta como botón, Ir al minuto 12:34. Con el reloj apagado, o sin reproductor,
// solo muestra el minuto como texto, porque saltar ya no se puede. Se ve de 28 px de alto y su área de toque llega
// a 44 px sin tapar el texto de al lado
import { Clock } from 'lucide-react';
import { cn } from '@/ui/cn';
import type { LessonMoment } from '@/engines/lessonMoments';
import { lessonLaneText } from '@/i18n/lanes/lesson';
import { momentClock, momentSpoken } from './momentLabel';

export function MomentButton({
  moment,
  canSeek,
  onSeek,
  spokenSuffix,
  withIcon = false,
  quiet = false,
  className,
}: {
  moment: LessonMoment;
  canSeek: boolean;
  onSeek: (moment: LessonMoment) => void;
  /** Texto que se agrega al nombre del botón, por ejemplo la línea o la tarjeta a la que pertenece */
  spokenSuffix?: string;
  /** Con un reloj antes del minuto, donde hay lugar. Junto a una línea de los apuntes no cabe */
  withIcon?: boolean;
  /** Sin píldora, un texto que se toca. En los apuntes solo la nota que va sonando la lleva */
  quiet?: boolean;
  className?: string;
}) {
  const clock = momentClock(moment);
  if (!canSeek) {
    return <span className={cn('text-xs text-fg-muted', className)}>{clock}</span>;
  }
  const spoken = lessonLaneText.notes.goToMoment(momentSpoken(moment));
  return (
    <button
      type="button"
      aria-label={spokenSuffix ? `${spoken}, ${spokenSuffix}` : spoken}
      title={spoken}
      onClick={() => {
        onSeek(moment);
      }}
      className={cn(
        "relative inline-flex h-7 min-w-11 items-center justify-center gap-1 rounded-full border border-line-strong bg-surface px-2 text-xs font-semibold tabular-nums text-primary-ink hover:bg-primary-soft before:absolute before:-inset-y-2 before:inset-x-0 before:content-['']",
        quiet
          ? 'border-transparent bg-transparent text-fg-muted hover:bg-surface hover:text-primary-ink'
          : null,
        className,
      )}
    >
      {withIcon ? <Clock aria-hidden className="size-3 shrink-0" /> : null}
      {clock}
    </button>
  );
}
