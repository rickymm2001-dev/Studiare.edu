// La búsqueda de la pantalla en su dirección. ?buscar la abre, ?q= trae el texto y ?estado= y ?mazo= son los filtros que
// ya usaba Buscar tarjetas, así un enlace guardado llega igual. Los filtros que no caben en la dirección viven en la pantalla
import type { CardState } from '@/engines/cardSearch';
import { viewFromParams, type SearchView } from '../../explore/searchView';

export const SEARCH_PARAM = 'buscar';
const TEXT_PARAM = 'q';
const STATE_PARAM = 'estado';
const DECK_PARAM = 'mazo';
const SEARCH_PARAMS = [SEARCH_PARAM, TEXT_PARAM, STATE_PARAM, DECK_PARAM] as const;

const STATE_NAMES: Readonly<Record<CardState, string>> = {
  new: 'nuevas',
  learning: 'aprendiendo',
  review: 'repaso',
  relearning: 'reaprendiendo',
  suspended: 'suspendidas',
};

export interface HubSearch {
  open: boolean;
  view: SearchView;
}

export function searchFromParams(params: URLSearchParams): HubSearch {
  return {
    open: SEARCH_PARAMS.some((name) => params.has(name)),
    view: { ...viewFromParams(params), text: params.get(TEXT_PARAM) ?? '' },
  };
}

/** El estado que cabe en ?estado=. Solo si es uno, porque la dirección no guarda combinaciones */
function stateParam(view: SearchView): string | null {
  const picked = [
    ...[...view.states].map((state) => STATE_NAMES[state]),
    ...(view.due ? ['vencidas'] : []),
    ...(view.leech ? ['sanguijuelas'] : []),
    ...(view.flagged ? ['marcadas'] : []),
  ];
  return picked.length === 1 ? (picked[0] ?? null) : null;
}

/** La dirección con la búsqueda puesta, sin tocar los demás parámetros, como ?ajustes */
export function paramsWithSearch(current: URLSearchParams, search: HubSearch): URLSearchParams {
  const next = new URLSearchParams(current);
  for (const name of SEARCH_PARAMS) next.delete(name);
  if (!search.open) return next;
  next.set(SEARCH_PARAM, '1');
  const text = search.view.text.trim();
  if (text !== '') next.set(TEXT_PARAM, text);
  const state = stateParam(search.view);
  if (state !== null) next.set(STATE_PARAM, state);
  if (search.view.deckId !== '') next.set(DECK_PARAM, search.view.deckId);
  return next;
}

/** Lo que la dirección dice de la búsqueda, para saber si cambió */
export function searchKey(params: URLSearchParams): string {
  return JSON.stringify(
    paramsWithSearch(new URLSearchParams(), searchFromParams(params)).toString(),
  );
}
