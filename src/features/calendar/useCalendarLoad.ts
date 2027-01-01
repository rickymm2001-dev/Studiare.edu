// La carga que pintan el Calendario y Cómo vas de pregrado. Los días que siguen salen de la proyección de FSRS y hoy sale de
// la misma cola que Repasar, que no junta el mismo día dos tarjetas de una nota. Así Inicio, Mi día, Cómo vas y Repasar
// dicen el mismo número
import type { Card, Deck } from '@/data/schemas/decks';
import type { AppEvent } from '@/data/schemas/events';
import { studentLoad, type FutureLoad, type LoadHorizon } from '../progress/futureLoad';
import { useFutureLoad } from '../progress/useFutureLoad';
import type { ReadySession } from '../shared/RequireSession';

export function useCalendarLoad(
  session: ReadySession,
  events: readonly AppEvent[],
  content: { decks: readonly Deck[]; cards: readonly Card[] },
  horizon: LoadHorizon,
): FutureLoad | null {
  return useFutureLoad(session, events, content, horizon, studentLoad);
}
