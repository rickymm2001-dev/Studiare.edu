// La carga que pinta el Calendario. Los días que siguen salen de la proyección de FSRS y hoy sale de la misma cola que
// Repasar, que no junta el mismo día dos tarjetas de una nota. Así Mi día y Repasar dicen el mismo número
import { useMemo } from 'react';
import type { Card, Deck } from '@/data/schemas/decks';
import type { AppEvent } from '@/data/schemas/events';
import { remainingCounters } from '@/engines/counters';
import { studyDayOf } from '@/engines/studyDay';
import { suspendedCardIds } from '@/engines/suspension';
import { followedDeckIds } from '../decks/followed';
import type { FutureLoad, LoadHorizon } from '../progress/futureLoad';
import { useFutureLoad } from '../progress/useFutureLoad';
import { buildQueue } from '../review/queue';
import { schedulerConfig } from '../review/schedulerConfig';
import { latestCardStates } from '../review/study';
import type { ReadySession } from '../shared/RequireSession';

export function useCalendarLoad(
  session: ReadySession,
  events: readonly AppEvent[],
  content: { decks: readonly Deck[]; cards: readonly Card[] },
  horizon: LoadHorizon,
): FutureLoad | null {
  const load = useFutureLoad(session, events, content, horizon);
  return useMemo(() => {
    if (load === null) return null;
    const { timeZone } = session.user;
    const followed = followedDeckIds(session, content.decks);
    const suspended = suspendedCardIds(events);
    const states = latestCardStates(events);
    const left = remainingCounters(
      buildQueue({
        cards: content.cards.filter((card) => followed.has(card.deckId) && !suspended.has(card.id)),
        events: [...events],
        config: schedulerConfig(session),
        timeZone,
        mode: 'today',
      }),
      (cardId) => states.get(cardId) ?? null,
    );
    const today = studyDayOf(new Date(), timeZone);
    return {
      ...load,
      days: load.days.map((day) =>
        day.day === today
          ? { ...day, reviews: left.learning + left.review, newCards: left.new }
          : day,
      ),
    };
  }, [load, session, events, content]);
}
