// La bitácora mientras dura una sesión. Cambia varias veces con cada calificación y la sesión no la pinta, así que da la de
// al entrar, la más nueva para cuando se califica y, por contexto, la del cierre, que es el único que se vuelve a pintar
import { createContext, use, useEffect, useRef, useState } from 'react';
import type { Card as CardEntity } from '@/data/schemas/decks';
import type { AppEvent } from '@/data/schemas/events';
import { buildSnapshot } from '../../home/snapshot';
import { cardsForecast } from '../../home/student/cardsForecast';
import type { ReadySession } from '../../shared/RequireSession';

export const LiveEventsContext = createContext<AppEvent[]>([]);

export function useSessionEvents(liveEvents: AppEvent[]) {
  const [initialEvents] = useState(liveEvents);
  const latestEvents = useRef(liveEvents);
  useEffect(() => {
    latestEvents.current = liveEvents;
  }, [liveEvents]);
  return { initialEvents, latestEvents };
}

/** Lo que dice el cierre con la bitácora al día, qué toca mañana y cuántos días seguidos lleva */
export function useClosingFacts(
  session: ReadySession,
  /** Todas las tarjetas activas, no solo las de la sesión */
  cards: readonly CardEntity[],
) {
  const events = use(LiveEventsContext);
  const { user, settings } = session;
  const now = new Date();
  const forecast = cardsForecast({
    cards,
    activeCardIds: new Set(cards.map((entry) => entry.id)),
    events,
    session,
    now,
  });
  return {
    tomorrow: { due: forecast.dueTomorrow, scheduled: forecast.scheduled },
    studyDays: buildSnapshot({ events, user, settings, now }).streak.current,
  };
}
