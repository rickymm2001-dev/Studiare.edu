// El minuto de una línea o de una tarjeta como botón, Ir al minuto 12:34. Con el reloj apagado, o sin reproductor,
// solo muestra el minuto como texto, porque saltar ya no se puede. Se ve de 28 px de alto y su área de toque llega
// a 44 px sin tapar el texto de al lado
import { cn } from '@/ui/cn';
import type { LessonMoment } from '@/engines/lessonMoments';
import { lessonLaneText } from '@/i18n/lanes/lesson';
import { momentClock, momentSpoken } from './momentLabel';

export function MomentButton({
  moment,
  canSeek,
  onSeek,
  spokenSuffix,
  className,
}: {
  moment: LessonMoment;
  canSeek: boolean;
  onSeek: (moment: LessonMoment) => void;
  /** Texto que se agrega al nombre del botón, por ejemplo la línea o la tarjeta a la que pertenece */
  spokenSuffix?: string;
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
        "relative inline-flex h-7 min-w-11 items-center justify-center rounded-md border border-indicator bg-surface px-1.5 text-xs font-semibold text-primary-ink hover:bg-primary-soft before:absolute before:-inset-y-2 before:inset-x-0 before:content-['']",
        className,
      )}
    >
      {clock}
    </button>
  );
}
