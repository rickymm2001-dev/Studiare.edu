// Los cuatro botones para calificar. Cada uno lleva su ícono, su nombre, cuándo vuelve la tarjeta y su tecla, que solo
// se ve donde hay teclado. Van en un renglón, del que más pronto regresa al que más tarda
import type { FsrsRating } from '@/engines/fsrs';
import { t } from '@/i18n/es-MX';
import { RATING_ORDER } from '@/i18n/reviewStudy';
import { cn } from '@/ui/cn';
import { RATING_STYLE } from './ratings';

export function RatingBar({
  intervals,
  onRate,
}: {
  /** Cuándo volvería la tarjeta con cada calificación */
  intervals: Record<FsrsRating, string>;
  onRate: (rating: FsrsRating) => void;
}) {
  return (
    <div
      role="group"
      aria-label={t.review.rateQuestion}
      className="grid grid-cols-4 gap-2 sm:gap-3"
    >
      {RATING_ORDER.map((rating, index) => {
        const { icon: Icon, ink, button } = RATING_STYLE[rating];
        const filled = rating === 'good';
        return (
          <button
            key={rating}
            type="button"
            aria-keyshortcuts={String(index + 1)}
            onClick={() => {
              onRate(rating);
            }}
            className={cn(
              'relative flex h-18 flex-col items-center justify-center rounded-lg border-[1.5px] px-1 text-center transition-[border-color,background-color,transform] duration-150 active:scale-[0.97]',
              button,
            )}
          >
            <Icon aria-hidden className={cn('mb-0.5 size-5 shrink-0', !filled && ink)} />
            <span className={cn('text-lg leading-tight font-bold sm:text-xl', !filled && ink)}>
              {t.review.ratings[rating]}
            </span>{' '}
            <span className={cn('text-sm leading-tight', filled ? 'text-primary-fg' : 'text-fg')}>
              {t.review.interval(intervals[rating])}
            </span>
            <kbd
              aria-hidden
              className={cn(
                'absolute top-1.5 right-2 hidden font-sans text-xs font-semibold [@media(hover:hover)_and_(pointer:fine)]:block',
                filled ? 'text-primary-fg' : 'text-fg-muted',
              )}
            >
              {index + 1}
            </kbd>
          </button>
        );
      })}
    </div>
  );
}
