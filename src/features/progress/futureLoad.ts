// Carga futura de repasos (7.1, pantalla 10). Proyecta cuántos repasos y tarjetas nuevas tocan en
// los próximos 30 o 60 días con la configuración actual del alumno. Es la misma proyección y los
// mismos límites que usa el plan de la semana, así las cifras coinciden. Supone que el alumno
// responde Bien en cada repaso y que introduce las nuevas al ritmo de su límite diario, y lo dice.
// Sin React ni Dexie, para probarlo con tarjetas armadas a mano.
import type { FsrsCardState } from '@/data/schemas/common';
import {
  buildDailyQueue,
  projectLoad,
  type DayLoad,
  type QueueCard,
  type ReviewedToday,
  type SchedulerConfig,
} from '@/engines/fsrs';
import { studyDayEnd, studyDayOf } from '@/engines/studyDay';
import { applyLimits } from './planView';

export const LOAD_HORIZONS = [30, 60] as const;
export type LoadHorizon = (typeof LOAD_HORIZONS)[number];

export interface LoadWeek {
  /** Primer día de la semana de la proyección, AAAA-MM-DD */
  start: string;
  reviews: number;
  newCards: number;
}

export interface FutureLoad {
  horizon: LoadHorizon;
  days: DayLoad[];
  weeks: LoadWeek[];
  totalReviews: number;
  totalNew: number;
  /** Repasos por día en promedio */
  averageReviews: number;
  /** El día con más tarjetas, repasos y nuevas juntos. null si no hay nada que proyectar */
  peak: DayLoad | null;
  /** Tarjetas de mazos seguidos con las que se proyectó */
  cardCount: number;
}

const WEEK = 7;

export interface FutureLoadInput {
  now: Date;
  config: SchedulerConfig;
  cards: readonly QueueCard[];
  /** Lo que ya repasó hoy, para no contarlo otra vez en el día de hoy */
  reviewedToday: ReviewedToday;
  horizon: LoadHorizon;
}

export function futureLoad(input: FutureLoadInput): FutureLoad {
  const { config, horizon } = input;
  const days = applyLimits(
    projectLoad({ cards: input.cards, now: input.now, config, days: horizon }),
    {
      reviewsPerDay: config.thresholds.reviewsPerDay,
      newCardsPerDay: config.thresholds.newCardsPerDay,
    },
    input.reviewedToday,
  );
  return summarize(days, horizon, input.cards.length);
}

/**
 * La carga de pregrado, la misma en Calendario y en Cómo vas. Los días que siguen son la proyección y hoy es lo que de
 * verdad falta, con la cola que abre Repasar. Así las dos dicen el mismo número que Inicio. Una tarjeta que se estudió hoy
 * y vence hoy mismo ya no sale en la cola de hoy, porque su nota ya se vio, así que le toca mañana y ahí se cuenta
 */
export function studentLoad(input: FutureLoadInput): FutureLoad {
  const { config, now, reviewedToday } = input;
  const today = studyDayOf(now, config.timeZone);
  const tomorrow = studyDayEnd(today, config.timeZone);
  const seenToday = new Set(reviewedToday.noteIds);
  const waits = (card: QueueCard): card is QueueCard & { state: FsrsCardState } =>
    card.state !== null &&
    card.state.state !== 'new' &&
    seenToday.has(card.noteId) &&
    new Date(card.state.due).getTime() < tomorrow.getTime();
  const projected = futureLoad({
    ...input,
    cards: input.cards.map((card) =>
      waits(card) ? { ...card, state: { ...card.state, due: tomorrow.toISOString() } } : card,
    ),
  });
  const queue = buildDailyQueue({ cards: input.cards, now, config, reviewedToday });
  return summarize(
    projected.days.map((day) =>
      day.day === today
        ? { ...day, reviews: queue.reviews.length, newCards: queue.newCards.length }
        : day,
    ),
    projected.horizon,
    projected.cardCount,
  );
}

function summarize(days: DayLoad[], horizon: LoadHorizon, cardCount: number): FutureLoad {
  const weeks: LoadWeek[] = [];
  for (let index = 0; index < days.length; index += WEEK) {
    const slice = days.slice(index, index + WEEK);
    weeks.push({
      start: slice[0]?.day ?? '',
      reviews: slice.reduce((sum, day) => sum + day.reviews, 0),
      newCards: slice.reduce((sum, day) => sum + day.newCards, 0),
    });
  }

  const totalReviews = days.reduce((sum, day) => sum + day.reviews, 0);
  const totalNew = days.reduce((sum, day) => sum + day.newCards, 0);
  const busiest = days.reduce<DayLoad | null>(
    (best, day) =>
      best === null || day.reviews + day.newCards > best.reviews + best.newCards ? day : best,
    null,
  );
  return {
    horizon,
    days,
    weeks,
    totalReviews,
    totalNew,
    averageReviews: days.length === 0 ? 0 : totalReviews / days.length,
    peak: busiest && busiest.reviews + busiest.newCards > 0 ? busiest : null,
    cardCount,
  };
}
