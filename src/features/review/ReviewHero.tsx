// Lo primero que se ve en Repasar. Cuántas tarjetas tocan con lo elegido, de qué tipo son, cuánto toma y un solo
// botón para empezar. El tiempo sale de los mismos cálculos de la carga diaria. Mientras el alumno no tiene ritmo
// propio usa los tiempos de referencia y lo dice
import { CheckCircle2, Clock, Play } from 'lucide-react';
import type { DailyCounters } from '@/engines/counters';
import type { TimeEstimate } from '@/engines/dailyLoad';
import { t } from '@/i18n/es-MX';
import { reviewStudyText } from '@/i18n/reviewStudy';
import { Button } from '@/ui/components/button';
import { Card } from '@/ui/components/card';
import { cn } from '@/ui/cn';
import { CARD_KINDS } from './cardKinds';
import { CardPile } from './CardPile';
import { returningWords, useReturning, type ReturningCard } from './returningToday';
import type { ReviewMode } from './selection';
import { StackedBar } from './StackedBar';

const text = reviewStudyText.hero;
const NO_RETURNING: readonly ReturningCard[] = [];

export function ReviewHero({
  mode,
  total,
  counters,
  times,
  hasDecks,
  returning = NO_RETURNING,
  onStart,
  onReturning,
  onMode,
}: {
  mode: ReviewMode;
  total: number;
  counters: DailyCounters;
  times: Pick<TimeEstimate, 'secondsPerReview' | 'secondsPerNew' | 'measured'>;
  /** false cuando desmarcó todos sus mazos */
  hasDecks: boolean;
  /** Las que regresan hoy mismo. Solo en pregrado */
  returning?: readonly ReturningCard[] | undefined;
  onStart: () => void;
  /** Repasar las que ya regresaron */
  onReturning?: ((cardIds: readonly string[]) => void) | undefined;
  onMode: (mode: ReviewMode) => void;
}) {
  const back = useReturning(returning);
  if (total === 0) {
    const clear = hasDecks && mode === 'today';
    const words = clear ? returningWords(back) : null;
    return (
      <Card aria-labelledby="resumen-repaso" className="flex flex-col gap-3 rounded-xl p-5 sm:p-8">
        <h2
          id="resumen-repaso"
          className="flex items-center gap-2.5 text-4xl leading-tight font-bold text-fg"
        >
          {clear ? <CheckCircle2 aria-hidden className="size-7 shrink-0 text-success" /> : null}
          {words?.title ??
            (!hasDecks ? text.noDecksTitle : clear ? text.clearTitle : text.emptyTitle)}
        </h2>
        <p className="max-w-prose text-fg-muted">
          {words?.body ?? (!hasDecks ? text.noDecksBody : clear ? text.clearBody : text.emptyBody)}
        </p>
        {hasDecks ? (
          <div className="flex flex-wrap gap-2">
            {words && back.ready.length > 0 && onReturning ? (
              <Button
                onClick={() => {
                  onReturning(back.ready);
                }}
              >
                {reviewStudyText.returning.start(back.ready.length)}
              </Button>
            ) : null}
            <Button
              variant="secondary"
              onClick={() => {
                onMode(clear ? 'topic' : 'today');
              }}
            >
              {clear ? text.studyMore : text.backToToday}
            </Button>
          </div>
        ) : null}
      </Card>
    );
  }

  const minutes =
    ((counters.learning + counters.review) * times.secondsPerReview +
      counters.new * times.secondsPerNew) /
    60;
  return (
    <CardPile behind={total - 1}>
      <Card
        aria-label={t.reviewSetup.countersLabel}
        lift={false}
        className="flex flex-col gap-5 rounded-xl p-5 sm:p-8"
      >
        <div className="flex flex-col gap-2">
          <h2 className="text-4xl leading-tight font-bold tracking-tight text-fg sm:text-5xl">
            {text[mode](total)}
          </h2>
          <p className="flex items-start gap-2 text-fg-muted">
            <Clock aria-hidden className="mt-0.5 size-5 shrink-0" />
            <span>
              <strong className="font-semibold text-fg">{text.minutes(minutes)}</strong>,{' '}
              {times.measured ? text.measured : text.reference}
            </span>
          </p>
        </div>
        <StackedBar
          parts={CARD_KINDS.map(({ key, fill }) => ({ key, fill, value: counters[key] }))}
        />
        <ul className="grid gap-x-5 gap-y-3 sm:grid-cols-3">
          {CARD_KINDS.map(({ key, icon: Icon, ink }) => (
            <li key={key} className="flex items-center gap-3 sm:flex-col sm:items-start sm:gap-1">
              {/* La cifra va antes de su nombre, y en el teléfono se ve a la derecha del renglón */}
              <strong className="order-last ml-auto text-3xl leading-none font-bold text-fg tabular-nums sm:order-first sm:ml-0 sm:text-4xl">
                {counters[key].toLocaleString('es-MX')}
              </strong>
              <Icon aria-hidden className={cn('size-5 shrink-0 sm:hidden', ink)} />
              <div className="min-w-0">
                <p className="flex items-center gap-1.5 text-base font-semibold">
                  <Icon aria-hidden className={cn('hidden size-4 shrink-0 sm:block', ink)} />
                  {t.review.counters[key]}
                </p>
                <p className="text-sm text-fg-muted">{reviewStudyText.kinds[key]}</p>
              </div>
            </li>
          ))}
        </ul>
        <Button size="lg" className="w-full sm:w-auto sm:self-start" onClick={onStart}>
          <Play aria-hidden />
          {t.reviewSetup.start(total)}
        </Button>
      </Card>
    </CardPile>
  );
}
