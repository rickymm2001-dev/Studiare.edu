// La cola de Repasar con lo que llegó en los eventos de la versión 2. Los repasos deshechos ya no cuentan y cada mazo llega
// según su estado, activo, en mantenimiento, en pausa o sin prioridad. La usan la pantalla de los mazos, para contar, y la
// sesión, para armarse, así las dos dicen lo mismo. Sin mazos en otro estado es la cola de siempre (queue.ts)
import { useMemo } from 'react';
import { buildDeckStateQueue, type DeckState } from '@/engines/deckState';
import { effectiveEvents } from '@/engines/reviewUndo';
import { studyDayOf } from '@/engines/studyDay';
import type { ReadySession } from '../../shared/RequireSession';
import { buildQueue } from '../queue';
import { useReviewSource, type ReviewSource } from '../reviewContent';
import { latestCardStates, reviewedToday } from '../study';

/** Lo que Repasar lee de este dispositivo, sin los repasos deshechos */
export function useStudySource(session: ReadySession): ReviewSource | undefined {
  const source = useReviewSource(session);
  const all = source?.events;
  const events = useMemo(() => (all === undefined ? undefined : effectiveEvents(all)), [all]);
  return source === undefined || events === undefined ? undefined : { ...source, events };
}

/** La cola de siempre, con el estado de los mazos. Estudiar un mazo completo no lo mira, porque el alumno lo pidió */
export function buildStudyQueue(
  input: Parameters<typeof buildQueue>[0] & { deckStates: ReadonlyMap<string, DeckState> },
): string[] {
  const { cards, events, config, timeZone, mode, deckStates } = input;
  const allActive = cards.every((card) => (deckStates.get(card.deckId) ?? 'active') === 'active');
  if (mode === 'topic' || allActive) return buildQueue(input);
  const now = new Date();
  const states = latestCardStates(events);
  const turns = buildDeckStateQueue({
    cards: cards.map((card) => ({
      cardId: card.id,
      noteId: card.noteId,
      deckId: card.deckId,
      state: states.get(card.id) ?? null,
    })),
    states: deckStates,
    now,
    config,
    reviewedToday: reviewedToday(
      events,
      studyDayOf(now, timeZone),
      new Map(cards.map((card) => [card.id, card.noteId])),
    ),
  });
  return turns
    .flatMap(({ reviews, newCards }) =>
      mode === 'due' ? reviews : mode === 'new' ? newCards : [...reviews, ...newCards],
    )
    .map((card) => card.cardId);
}
