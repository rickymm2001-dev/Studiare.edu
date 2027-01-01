// El renglón de la tarjeta anterior, con lo que se calificó y cuándo vuelve. Es la confirmación de que quedó guardada. El
// lugar está siempre, para que nada se mueva al calificar la primera. Al lector de pantalla ya se lo dice el aviso de estado.
// Con reviewEventsV2 prendida lleva al lado Deshacer, que regresa a esa tarjeta
import { Undo2 } from 'lucide-react';
import type { FsrsRating } from '@/engines/fsrs';
import { t } from '@/i18n/es-MX';
import { reviewStudyText } from '@/i18n/reviewStudy';
import { cn } from '@/ui/cn';
import { Button } from '@/ui/components/button';
import { RATING_TONE } from './ratingTone';

const text = reviewStudyText.session;

interface Last {
  rating: FsrsRating;
  interval: string;
}

function LastText({ last }: { last: Last }) {
  return (
    <>
      <span className={cn('size-2 shrink-0 rounded-full', RATING_TONE[last.rating].fill)} />
      {text.last(t.review.ratings[last.rating], t.review.interval(last.interval))}
    </>
  );
}

export function LastRating({ last }: { last: Last | null }) {
  return (
    <p
      aria-hidden
      className="flex min-h-6 items-center justify-center gap-2 text-center text-base text-fg-muted sm:order-last"
    >
      {last ? <LastText last={last} /> : null}
    </p>
  );
}

/** El mismo renglón con su botón. Guarda desde el principio el alto del botón */
export function LastRatingWithUndo({
  last,
  onUndo,
}: {
  last: Last | null;
  /** Sin él no hay nada que deshacer, como cuando la tarjeta anterior se suspendió */
  onUndo: (() => void) | undefined;
}) {
  return (
    <div className="flex min-h-touch items-center justify-center gap-1 text-fg-muted sm:order-last lg:min-h-9">
      {last ? (
        <p aria-hidden className="flex min-w-0 items-center gap-2 text-base leading-tight">
          <LastText last={last} />
        </p>
      ) : null}
      {onUndo ? (
        <Button
          variant="ghost"
          size="sm"
          aria-label={text.undoRating}
          aria-keyshortcuts="Z Control+Z Meta+Z"
          className="min-h-touch shrink-0 gap-1.5 px-3 text-primary-ink hover:bg-primary-soft lg:min-h-9 [&_svg]:size-4"
          onClick={onUndo}
        >
          <Undo2 aria-hidden />
          {text.undo}
          <kbd
            aria-hidden
            className="hidden rounded border border-current/45 px-1.5 py-px font-sans text-xs font-semibold [@media(hover:hover)_and_(pointer:fine)]:inline"
          >
            Z
          </kbd>
        </Button>
      ) : null}
    </div>
  );
}
