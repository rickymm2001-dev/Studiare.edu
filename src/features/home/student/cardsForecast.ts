// El pronóstico de tarjetas de hoy en Inicio. Arma las tarjetas activas, sin las suspendidas, con su
// estado de FSRS, y pide a forecastDue lo de hoy y lo de mañana, con la misma regla que el contador de Repasar.
// De ahí sale también cuántas tarjetas tocan hoy en Tu repaso de hoy. Son los repasos pendientes más las nuevas
// que entran hoy con el tope diario, lo mismo que cuentan Repasar y Calendario
import type { AppEvent } from '@/data/schemas/events';
import type { FsrsCardState } from '@/data/schemas/common';
import { counterKindOf } from '@/engines/counters';
import { forecastDue } from '@/engines/dueForecast';
import type { NextUpCards } from '@/engines/nextUp';
import { studyDayOf } from '@/engines/studyDay';
import { suspendedCardIds } from '@/engines/suspension';
import { schedulerConfig } from '../../review/schedulerConfig';
import { latestCardStates, reviewedToday } from '../../review/study';
import type { ReadySession } from '../../shared/RequireSession';

interface ForecastCard {
  id: string;
  noteId: string;
}

/** El pronóstico de los días que vienen, más las tarjetas nuevas que entran hoy */
export interface HomeCardsForecast extends NextUpCards {
  /** Las nuevas que entrarían hoy según el tope diario y lo que ya introdujo */
  newToday: number;
  /** De los repasos de hoy, cuántos son de tarjetas que todavía se están aprendiendo */
  learningToday: number;
  /** Repasos ya programados por día de estudio, AAAA-MM-DD. Lo atrasado cuenta en hoy. No supone respuestas futuras */
  byDay: Readonly<Record<string, number>>;
}

/**
 * Cuántas tarjetas tocan hoy. Los repasos pendientes más las nuevas de hoy, con el tope diario. Mientras no hay
 * pronóstico se usa el conteo de la bitácora, que solo sabe de vencidas
 */
export function cardsDueToday(
  forecast: Pick<HomeCardsForecast, 'dueToday' | 'newToday'> | null,
  fallback: number,
): number {
  return forecast === null ? fallback : forecast.dueToday + forecast.newToday;
}

export function cardsForecast(input: {
  cards: readonly ForecastCard[];
  activeCardIds: ReadonlySet<string>;
  events: readonly AppEvent[];
  session: Pick<ReadySession, 'user' | 'settings'>;
  now: Date;
}): HomeCardsForecast {
  const { cards, activeCardIds, events, session, now } = input;
  const suspended = suspendedCardIds(events);
  const states = latestCardStates(events);
  const live = cards.filter((card) => activeCardIds.has(card.id) && !suspended.has(card.id));
  const config = schedulerConfig(session);
  const noteOfCard = new Map(cards.map((card) => [card.id, card.noteId]));
  const forecast = forecastDue({
    cards: live.map((card) => ({
      cardId: card.id,
      noteId: card.noteId,
      state: states.get(card.id) ?? null,
    })),
    now,
    config,
    reviewedToday: reviewedToday(events, studyDayOf(now, config.timeZone), noteOfCard),
    days: 2,
  });
  const today = studyDayOf(now, config.timeZone);
  const dueToday = forecast.days[0]?.due ?? 0;
  const byDay: Record<string, number> = {};
  let scheduled = 0;
  let learning = 0;
  for (const card of live) {
    const state: FsrsCardState | undefined = states.get(card.id);
    if (state === undefined || state.state === 'new') continue;
    scheduled += 1;
    const day = studyDayOf(new Date(state.due), config.timeZone);
    if (day > today) byDay[day] = (byDay[day] ?? 0) + 1;
    else if (counterKindOf(state) === 'learning') learning += 1;
  }
  // Hoy dice lo mismo que Tu repaso de hoy, con el tope diario y sin las notas ya vistas
  if (dueToday > 0) byDay[today] = dueToday;
  return {
    scheduled,
    dueToday,
    dueTomorrow: forecast.days[1]?.due ?? 0,
    newToday: forecast.newAvailable,
    learningToday: Math.min(learning, dueToday),
    byDay,
  };
}
