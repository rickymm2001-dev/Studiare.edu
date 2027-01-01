// Lo que se va a repasar viaja en el estado de la ruta de la sesión, así la dirección queda limpia y recargar la pestaña
// sigue con lo que falta. Abrir la dirección sin él regresa a Repasar a elegir
import type { ReviewMode, ReviewSelection } from '../selection';

const MODES: readonly ReviewMode[] = ['today', 'due', 'new', 'topic'];

interface StoredSelection {
  mode: ReviewMode;
  decks: string[];
  topics: string[];
  includeUntagged: boolean;
}

export function sessionRouteState(selection: ReviewSelection): { reviewSession: StoredSelection } {
  return {
    reviewSession: {
      mode: selection.mode,
      decks: [...selection.decks],
      topics: [...selection.topics],
      includeUntagged: selection.includeUntagged,
    },
  };
}

const isTextList = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === 'string');

/** Lo que trae el estado de la ruta, o null si no trae nada que se pueda repasar */
export function selectionFromRouteState(state: unknown): ReviewSelection | null {
  if (typeof state !== 'object' || state === null || !('reviewSession' in state)) return null;
  const { reviewSession } = state;
  if (typeof reviewSession !== 'object' || reviewSession === null) return null;
  const { mode, decks, topics, includeUntagged } = reviewSession as Partial<
    Record<keyof StoredSelection, unknown>
  >;
  const known = MODES.find((candidate) => candidate === mode);
  if (known === undefined || !isTextList(decks) || !isTextList(topics)) return null;
  return {
    mode: known,
    decks: new Set(decks),
    topics: new Set(topics),
    includeUntagged: includeUntagged !== false,
  };
}
