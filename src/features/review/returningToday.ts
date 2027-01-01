// Las tarjetas que regresan hoy mismo. Una que se ve por primera vez, o que se olvidó, vuelve a tocar en unos minutos. La
// cola del día ya no la trae, porque su nota salió hoy, y Repasar decía que volvieras mañana cuando la sesión acababa de
// decir que la verías en 10 min. Aquí se cuentan esas, y cuando se cumple su tiempo se pueden repasar
import { useEffect, useState } from 'react';
import type { FsrsCardState } from '@/data/schemas/common';
import { studyDayEnd, studyDayOf } from '@/engines/studyDay';
import { t } from '@/i18n/es-MX';
import { reviewStudyText } from '@/i18n/reviewStudy';
import type { ReviewSelection } from './selection';
import { sessionRouteState } from './session/sessionRoute';

const MINUTE_MS = 60_000;
/** Cada cuánto se revisa si ya se cumplió el tiempo de alguna */
const TICK_MS = 15_000;

export interface ReturningCard {
  cardId: string;
  /** Cuándo vuelve a tocar, en milisegundos */
  dueAt: number;
}

/** Las que se calificaron hoy y vuelven a tocar antes de que termine el día de estudio, de la más próxima a la última */
export function returningToday(input: {
  cards: readonly { id: string }[];
  states: ReadonlyMap<string, FsrsCardState>;
  timeZone: string;
  now: Date;
}): ReturningCard[] {
  const today = studyDayOf(input.now, input.timeZone);
  const dayEnd = studyDayEnd(today, input.timeZone).getTime();
  return input.cards
    .flatMap(({ id }) => {
      const state = input.states.get(id);
      if (!state?.lastReview || state.state === 'new') return [];
      if (studyDayOf(new Date(state.lastReview), input.timeZone) !== today) return [];
      const dueAt = Date.parse(state.due);
      return dueAt < dayEnd ? [{ cardId: id, dueAt }] : [];
    })
    .sort((a, b) => a.dueAt - b.dueAt);
}

/** La sesión con esas tarjetas y no con la cola del día, que ya no las trae */
export const returningSession = (selection: ReviewSelection, queue: readonly string[]) =>
  sessionRouteState(selection, { startedAt: Date.now(), queue });

export interface ReturningNow {
  /** Las que ya se pueden repasar */
  ready: string[];
  /** Cuántas faltan por regresar */
  later: number;
  /** En cuánto regresa la siguiente, como 10 min. null si ya regresaron todas */
  next: string | null;
}

const text = reviewStudyText.returning;

/** El título y el renglón de la tarjeta de hoy. null si hoy ya no regresa ninguna */
export function returningWords({
  ready,
  later,
  next,
}: ReturningNow): { title: string; body: string } | null {
  if (ready.length > 0) {
    return {
      title: text.readyTitle(ready.length),
      body:
        next !== null
          ? text.laterBody(later, next)
          : ready.length === 1
            ? text.readyBodyOne
            : text.readyBody,
    };
  }
  return next === null
    ? null
    : { title: text.waitingTitle(later), body: text.waitingBody(later, next) };
}

/** Lo mismo visto desde este momento. Se pone al día solo mientras falte alguna */
export function useReturning(cards: readonly ReturningCard[]): ReturningNow {
  const [now, setNow] = useState(() => Date.now());
  const waiting = cards.some((card) => card.dueAt > now);
  useEffect(() => {
    if (!waiting) return;
    const tick = () => {
      setNow(Date.now());
    };
    const first = window.setTimeout(tick, 0);
    const timer = window.setInterval(tick, TICK_MS);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(timer);
    };
  }, [waiting]);
  const later = cards.filter((card) => card.dueAt > now);
  const minutes = later[0] ? Math.max(1, Math.ceil((later[0].dueAt - now) / MINUTE_MS)) : null;
  return {
    ready: cards.filter((card) => card.dueAt <= now).map((card) => card.cardId),
    later: later.length,
    next:
      minutes === null
        ? null
        : minutes < 60
          ? t.review.minutes(minutes)
          : t.review.hours(Math.round(minutes / 60)),
  };
}
