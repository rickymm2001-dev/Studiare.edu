// Lo que se va a repasar viaja en el estado de la ruta de la sesión, así la dirección queda limpia y recargar la pestaña
// sigue con lo que falta. También dice cuándo se empezó, para no repetir lo ya calificado al estudiar un mazo completo, que
// trae todas sus tarjetas. Quien sale con Escape y elige Seguir regresa además con las tarjetas que le faltaban. Abrir la dirección sin él regresa a Repasar a elegir
import type { AppEvent } from '@/data/schemas/events';
import type { ReviewMode, ReviewSelection } from '../selection';

const MODES: readonly ReviewMode[] = ['today', 'due', 'new', 'topic'];

interface StoredSelection {
  mode: ReviewMode;
  decks: string[];
  topics: string[];
  includeUntagged: boolean;
  /** Cuándo se empezó, en milisegundos */
  startedAt: number;
  /** Las tarjetas que faltan. Sin ellas la cola se arma al entrar */
  queue?: string[];
}

/** Una sesión que sigue donde se quedó */
export interface SessionProgress {
  startedAt: number;
  queue?: readonly string[] | undefined;
}

export function sessionRouteState(
  selection: ReviewSelection,
  progress: SessionProgress = { startedAt: Date.now() },
): { reviewSession: StoredSelection } {
  return {
    reviewSession: {
      mode: selection.mode,
      decks: [...selection.decks],
      topics: [...selection.topics],
      includeUntagged: selection.includeUntagged,
      startedAt: progress.startedAt,
      ...(progress.queue ? { queue: [...progress.queue] } : {}),
    },
  };
}

const isTextList = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === 'string');

function storedIn(state: unknown): Partial<Record<keyof StoredSelection, unknown>> | null {
  if (typeof state !== 'object' || state === null || !('reviewSession' in state)) return null;
  const { reviewSession } = state;
  return typeof reviewSession === 'object' ? reviewSession : null;
}

/** Lo que trae el estado de la ruta, o null si no trae nada que se pueda repasar */
export function selectionFromRouteState(state: unknown): ReviewSelection | null {
  const stored = storedIn(state);
  if (stored === null) return null;
  const { mode, decks, topics, includeUntagged } = stored;
  const known = MODES.find((candidate) => candidate === mode);
  if (known === undefined || !isTextList(decks) || !isTextList(topics)) return null;
  return {
    mode: known,
    decks: new Set(decks),
    topics: new Set(topics),
    includeUntagged: includeUntagged !== false,
  };
}

/** Desde cuándo va la sesión y con qué tarjetas sigue. null si el estado no lo dice */
export function progressFromRouteState(state: unknown): SessionProgress | null {
  const { startedAt, queue } = storedIn(state) ?? {};
  if (typeof startedAt !== 'number' || !Number.isFinite(startedAt)) return null;
  return { startedAt, queue: isTextList(queue) ? queue : undefined };
}

/** Quita de una cola lo que ya se calificó desde que empezó la sesión. La que quedó en Otra vez todavía falta */
export function withoutRated(
  queue: readonly string[],
  events: readonly AppEvent[],
  startedAt: number,
): string[] {
  const rated = new Map<string, { at: number; again: boolean }>();
  for (const event of events) {
    if (event.type !== 'card_reviewed') continue;
    const at = Date.parse(event.at);
    const { cardId, rating } = event.payload;
    if (at >= startedAt && at >= (rated.get(cardId)?.at ?? 0)) {
      rated.set(cardId, { at, again: rating === 'again' });
    }
  }
  return queue.filter((id) => rated.get(id)?.again !== false);
}
