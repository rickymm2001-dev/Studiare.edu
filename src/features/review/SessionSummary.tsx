// El cierre de la sesión. Dice cuántas tarjetas hizo, cómo las calificó, cuánto tardó y qué viene mañana, con el
// siguiente paso a la vista también en el teléfono. Todo sale de lo que ya pasó o de fechas ya puestas, nunca de una predicción. Mañana
// espera las mismas tarjetas estudiadas que pide Inicio, y mientras tanto dice calibrando
import { CheckCircle2, Home, Play, Shuffle } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { Link } from 'react-router';
import { screenPath } from '@/app/screens';
import type { FsrsRating } from '@/engines/fsrs';
import { TOMORROW_MIN_SCHEDULED } from '@/engines/nextUp';
import { t } from '@/i18n/es-MX';
import { RATING_ORDER, reviewStudyText } from '@/i18n/reviewStudy';
import { cn } from '@/ui/cn';
import { Button } from '@/ui/components/button';
import { Card } from '@/ui/components/card';
import { CalibratingNote } from '@/ui/states/states';
import { RATING_STYLE } from './ratings';
import { StackedBar } from './StackedBar';

const text = reviewStudyText.summary;

export function SessionSummary({
  reviewed,
  ratings,
  activeMs,
  remaining,
  body,
  tomorrow,
  studyDays,
  onContinue,
}: {
  reviewed: number;
  ratings: Record<FsrsRating, number>;
  activeMs: number;
  /** Tarjetas de la sesión que no alcanzó a calificar */
  remaining: number;
  /** La frase de cuántas repasó, con XP en la construcción que los tiene */
  body: string;
  /** Lo que toca mañana y cuántas tarjetas ya tienen fecha */
  tomorrow: { due: number; scheduled: number };
  /** Días seguidos de estudio, o null si no se muestran */
  studyDays: number | null;
  /** Vuelve a la pantalla de elegir, donde sigue lo que quedó */
  onContinue: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  // El botón que terminó la sesión ya no está, así que el foco pasa al título y se lee el cierre
  useEffect(() => {
    if (document.activeElement === document.body) heading.current?.focus();
  }, []);
  const none = reviewed === 0;
  const recalled = reviewed - ratings.again;
  const calibrating = tomorrow.scheduled < TOMORROW_MIN_SCHEDULED;
  const facts = [
    { label: text.time, value: text.timeValue(activeMs) },
    ...(calibrating ? [] : [{ label: text.tomorrow, value: text.tomorrowValue(tomorrow.due) }]),
    ...(studyDays !== null && studyDays > 0
      ? [{ label: text.days, value: reviewStudyText.streak(studyDays) }]
      : []),
  ];

  return (
    <Card
      lift={false}
      aria-labelledby="fin-repaso"
      className="mx-auto flex w-full max-w-session flex-col gap-6 rounded-xl p-5 sm:p-8"
    >
      <div className="flex flex-col gap-1.5">
        <h2
          id="fin-repaso"
          ref={heading}
          tabIndex={-1}
          className="flex items-center gap-2.5 text-4xl leading-tight font-bold tracking-tight text-heading outline-none sm:text-5xl"
        >
          {none ? null : (
            <CheckCircle2 aria-hidden className="animate-pop size-8 shrink-0 text-success" />
          )}
          {none && remaining > 0 ? text.noneTitle : t.review.doneTitle}
        </h2>
        <p className="text-xl text-fg-muted">
          {!none ? body : remaining > 0 ? text.noneBody : t.review.nothingDue}
        </p>
      </div>

      {none ? null : (
        <div className="flex flex-col gap-3">
          <p className="text-2xl font-semibold">
            {recalled === reviewed ? text.allRecalled : text.recalled(recalled, reviewed)}
          </p>
          <StackedBar
            className="h-4"
            parts={RATING_ORDER.map((key) => ({
              key,
              value: ratings[key],
              fill: RATING_STYLE[key].fill,
            }))}
          />
          <ul aria-label={text.chart} className="grid grid-cols-2 gap-x-5 gap-y-2 sm:grid-cols-4">
            {RATING_ORDER.map((key) => {
              const { icon: Icon, ink } = RATING_STYLE[key];
              return (
                <li key={key} className="flex items-center gap-2">
                  <Icon aria-hidden className={cn('size-5 shrink-0', ink)} />
                  <span>{t.review.ratings[key]}</span>{' '}
                  <strong className="font-bold tabular-nums">
                    {ratings[key].toLocaleString('es-MX')}
                  </strong>
                </li>
              );
            })}
          </ul>
          {ratings.again > 0 ? (
            <p className="text-fg-muted">{text.againBody(ratings.again)}</p>
          ) : null}
        </div>
      )}

      <div className="flex flex-col gap-3">
        {none ? null : <p>{remaining > 0 ? text.left(remaining) : text.allDone}</p>}
        <div className="flex flex-col gap-2 sm:flex-row">
          {remaining > 0 ? (
            <Button size="lg" onClick={onContinue}>
              <Play aria-hidden />
              {text.keepGoing}
            </Button>
          ) : null}
          <Button asChild size="lg" variant={remaining > 0 ? 'secondary' : 'primary'}>
            <Link to={screenPath('home')}>
              <Home aria-hidden />
              {t.onboarding.goHome}
            </Link>
          </Button>
          {remaining > 0 ? null : (
            <Button size="lg" variant="secondary" onClick={onContinue}>
              <Shuffle aria-hidden />
              {t.reviewSetup.other}
            </Button>
          )}
        </div>
      </div>

      {none ? null : (
        <dl className="flex flex-col divide-y divide-line border-y border-line">
          {facts.map((fact) => (
            <div key={fact.label} className="flex items-baseline justify-between gap-4 py-3">
              <dt className="text-fg-muted">{fact.label}</dt>
              <dd className="text-right font-semibold">{fact.value}</dd>
            </div>
          ))}
          {calibrating ? (
            <div className="flex flex-col gap-2 py-3">
              <dt className="text-fg-muted">{text.calibrating}</dt>
              <dd>
                <CalibratingNote
                  current={tomorrow.scheduled}
                  target={TOMORROW_MIN_SCHEDULED}
                  unit={text.calibratingUnit}
                />
              </dd>
            </div>
          ) : null}
        </dl>
      )}
    </Card>
  );
}
