// El renglón de la tarjeta anterior, con lo que se calificó y cuándo vuelve. Es la confirmación de que quedó guardada. El
// lugar está siempre, para que nada se mueva al calificar la primera. Al lector de pantalla ya se lo dice el aviso de estado
import type { FsrsRating } from '@/engines/fsrs';
import { t } from '@/i18n/es-MX';
import { reviewStudyText } from '@/i18n/reviewStudy';
import { cn } from '@/ui/cn';
import { RATING_TONE } from './ratingTone';

export function LastRating({ last }: { last: { rating: FsrsRating; interval: string } | null }) {
  return (
    <p
      aria-hidden
      className="flex min-h-6 items-center justify-center gap-2 text-center text-base text-fg-muted sm:order-last"
    >
      {last ? (
        <>
          <span className={cn('size-2 shrink-0 rounded-full', RATING_TONE[last.rating].fill)} />
          {reviewStudyText.session.last(
            t.review.ratings[last.rating],
            t.review.interval(last.interval),
          )}
        </>
      ) : null}
    </p>
  );
}
