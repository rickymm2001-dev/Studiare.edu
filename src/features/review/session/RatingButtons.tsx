// Los cuatro botones para calificar de la sesión de pregrado, llenos y en un renglón, del que más pronto regresa al que
// más tarda. Cada uno dice su nombre, cuándo vuelve la tarjeta y su tecla, que solo se ve donde hay teclado
import type { FsrsRating } from '@/engines/fsrs';
import { t } from '@/i18n/es-MX';
import { RATING_ORDER } from '@/i18n/reviewStudy';
import { cn } from '@/ui/cn';
import { RATING_TONE } from './ratingTone';
import { useTapGuard } from './useTapGuard';

export function RatingButtons({
  intervals,
  onRate,
}: {
  /** Cuándo volvería la tarjeta con cada calificación */
  intervals: Record<FsrsRating, string>;
  onRate: (rating: FsrsRating) => void;
}) {
  const tooSoon = useTapGuard('ratings');
  return (
    <div
      role="group"
      aria-label={t.review.rateQuestion}
      className="animate-rise grid grid-cols-4 gap-1.5 sm:gap-2"
    >
      {RATING_ORDER.map((rating, index) => (
        <button
          key={rating}
          type="button"
          aria-keyshortcuts={String(index + 1)}
          onClick={(event) => {
            if (!tooSoon(event)) onRate(rating);
          }}
          className={cn(
            'press relative flex min-h-17 flex-col items-center justify-center gap-0.5 rounded-[1rem] px-1 text-center hover:brightness-110 sm:min-h-16',
            RATING_TONE[rating].solid,
          )}
        >
          <span className="text-lg leading-tight font-bold sm:text-xl">
            {t.review.ratings[rating]}
          </span>{' '}
          <span className="text-sm leading-tight font-medium sm:text-base">
            {t.review.interval(intervals[rating])}
          </span>
          <kbd
            aria-hidden
            className="absolute top-1.5 right-2.5 hidden font-sans text-xs font-bold sm:[@media(hover:hover)_and_(pointer:fine)]:block"
          >
            {index + 1}
          </kbd>
        </button>
      ))}
    </div>
  );
}
