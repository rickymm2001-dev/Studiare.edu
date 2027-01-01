// El cierre de la sesión de pregrado. Cuántas tarjetas hizo, cuántas recordó, cómo las calificó, cuánto tardó y qué toca
// mañana. Todo sale de lo que ya pasó o de fechas ya puestas, nunca de una predicción, y mañana espera las mismas tarjetas
// estudiadas que pide Inicio. Al final va el renglón para invitar, que sale a lo más una vez por semana (nudgeStore.ts) y
// solo si invitar da créditos
import { CalendarDays, Check, Clock, Flame } from 'lucide-react';
import { lazy, Suspense, useEffect, useRef, type ReactNode } from 'react';
import { Link } from 'react-router';
import { ScreenHeader } from '@/app/layout/ScreenHeader';
import { screenPath } from '@/app/screens';
import type { Card as CardEntity } from '@/data/schemas/decks';
import type { FsrsRating } from '@/engines/fsrs';
import { TOMORROW_MIN_SCHEDULED } from '@/engines/nextUp';
import { t } from '@/i18n/es-MX';
import { RATING_ORDER, reviewStudyText } from '@/i18n/reviewStudy';
import { cn } from '@/ui/cn';
import { Button } from '@/ui/components/button';
import { CalibratingNote } from '@/ui/states/states';
import type { ReadySession } from '../../shared/RequireSession';
import { StackedBar } from '../StackedBar';
import { RATING_TONE } from './ratingTone';
import { useClosingFacts } from './sessionEvents';

const text = reviewStudyText.summary;
/** Los puntos de la constancia llegan hasta una semana. La cifra va siempre escrita */
const MAX_DOTS = 7;

// Si su archivo no llega, el cierre queda igual sin él
const InviteNudge = lazy(() =>
  import('../../invite/InviteNudge').then(
    (module) => ({ default: module.InviteNudge }),
    () => ({ default: () => null }),
  ),
);

function Fact({ icon, label, children }: { icon: ReactNode; label: string; children: ReactNode }) {
  return (
    <div className="flex min-h-13 flex-wrap items-center gap-x-4 gap-y-1 py-2.5">
      <dt className="flex flex-1 items-center gap-2.5 text-lg text-fg-muted [&_svg]:size-4.5 [&_svg]:shrink-0">
        {icon}
        {label}
      </dt>
      <dd className="flex items-center gap-3 text-right text-lg font-semibold">{children}</dd>
    </div>
  );
}

export function SessionClosing({
  session,
  cards,
  reviewed,
  ratings,
  activeMs,
  remaining,
  onContinue,
}: {
  session: ReadySession;
  /** Todas las tarjetas activas, no solo las de la sesión */
  cards: readonly CardEntity[];
  reviewed: number;
  ratings: Record<FsrsRating, number>;
  activeMs: number;
  /** Las de la sesión que quedaron sin calificar */
  remaining: number;
  /** Sigue con las que quedaron, sin volver a elegir */
  onContinue: () => void;
}) {
  const { tomorrow, studyDays } = useClosingFacts(session, cards);
  const heading = useRef<HTMLHeadingElement>(null);
  // El botón que terminó la sesión ya no está, así que el foco pasa al resultado y se lee el cierre
  useEffect(() => {
    const active = document.activeElement;
    if (active === null || active === document.body) heading.current?.focus();
  }, []);
  const none = reviewed === 0;
  const recalled = reviewed - ratings.again;
  const calibrating = tomorrow.scheduled < TOMORROW_MIN_SCHEDULED;

  return (
    <>
      <ScreenHeader title={t.review.doneTitle} />
      <div className="mx-auto flex w-full max-w-160 flex-1 flex-col justify-center gap-7 lg:pb-16">
        <div className="flex flex-col items-center gap-4 text-center sm:flex-row sm:gap-7 sm:text-left">
          {none ? null : <DonePile />}
          <div className="flex min-w-0 flex-col gap-1.5">
            <h2
              ref={heading}
              tabIndex={-1}
              className="text-[1.5rem] leading-tight font-bold text-balance text-heading outline-none sm:text-[1.875rem] sm:leading-tight"
            >
              {none ? text.noneTitle : t.b7.focusMode.reviewDone(reviewed)}
            </h2>
            <p className="text-xl text-fg-muted">
              {none
                ? remaining > 0
                  ? text.noneBody
                  : t.review.nothingDue
                : recalled === reviewed
                  ? text.allRecalled
                  : text.recalled(recalled, reviewed)}
              {!none && remaining > 0 ? (
                <span className="block text-lg">{text.left(remaining)}</span>
              ) : null}
            </p>
          </div>
        </div>

        {none ? null : (
          <section aria-label={text.chart} className="flex flex-col gap-3.5">
            <StackedBar
              className="h-3.5"
              parts={RATING_ORDER.map((key) => ({
                key,
                value: ratings[key],
                fill: RATING_TONE[key].fill,
              }))}
            />
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {RATING_ORDER.map((key) => (
                <li key={key} className="grid grid-cols-[auto_1fr] items-center gap-x-2">
                  <span
                    aria-hidden
                    className={cn('size-2.5 rounded-full', RATING_TONE[key].fill)}
                  />
                  <strong className="text-3xl font-bold tabular-nums">
                    {ratings[key].toLocaleString('es-MX')}
                  </strong>{' '}
                  <span className="col-start-2 text-base text-fg-muted">
                    {t.review.ratings[key]}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}

        {none ? null : (
          <dl className="flex flex-col divide-y divide-line border-y border-line">
            <Fact icon={<Clock aria-hidden />} label={text.time}>
              {text.timeValue(activeMs)}
            </Fact>
            {calibrating ? (
              <div className="flex flex-col gap-2 py-3">
                <dt className="flex items-center gap-2.5 text-lg text-fg-muted">
                  <CalendarDays aria-hidden className="size-4.5 shrink-0" />
                  {text.calibrating}
                </dt>
                <dd>
                  <CalibratingNote
                    current={tomorrow.scheduled}
                    target={TOMORROW_MIN_SCHEDULED}
                    unit={text.calibratingUnit}
                  />
                </dd>
              </div>
            ) : (
              <Fact icon={<CalendarDays aria-hidden />} label={text.tomorrow}>
                {text.tomorrowValue(tomorrow.due)}
              </Fact>
            )}
            {studyDays > 0 ? (
              <Fact icon={<Flame aria-hidden />} label={text.days}>
                <span aria-hidden className="hidden gap-1.5 sm:flex">
                  {Array.from({ length: Math.min(studyDays, MAX_DOTS) }, (_, index) => (
                    <span key={index} className="size-2.5 rounded-full bg-primary-ink" />
                  ))}
                </span>
                {reviewStudyText.streak(studyDays)}
              </Fact>
            ) : null}
          </dl>
        )}

        <div className="flex flex-col gap-2 sm:flex-row">
          {remaining > 0 ? <Button onClick={onContinue}>{text.keepGoing}</Button> : null}
          <Button asChild variant={remaining > 0 ? 'light' : 'primary'}>
            <Link to={screenPath('review')}>{text.backToStudy}</Link>
          </Button>
          {remaining > 0 ? null : (
            <Button asChild variant="light">
              <Link to={screenPath('home')}>{t.onboarding.goHome}</Link>
            </Button>
          )}
        </div>

        {none ? null : (
          <Suspense fallback={null}>
            <InviteNudge variant="line" />
          </Suspense>
        )}
      </div>
    </>
  );
}

/** Las tarjetas hechas, en tres hojas con su palomita. Es solo dibujo */
function DonePile() {
  const sheet = 'absolute inset-x-2.5 inset-y-3 rounded-[1.125rem] border';
  return (
    <div aria-hidden className="relative h-26 w-29 shrink-0">
      <span className={cn(sheet, '-translate-x-1 -rotate-9 border-line bg-muted')} />
      <span className={cn(sheet, 'translate-x-1 rotate-6 border-line bg-primary-soft')} />
      <span
        className={cn(
          sheet,
          'animate-pop grid place-items-center border-line-strong bg-surface text-success',
        )}
      >
        <Check className="size-9" strokeWidth={2.4} />
      </span>
    </div>
  );
}
