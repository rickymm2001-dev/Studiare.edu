// La cola Por aprobar en la dirección. Es una pestaña de Cursos, y además del nombre de la pestaña lleva su filtro y el
// renglón elegido, para que atrás, recargar y un enlace guardado regresen al mismo lugar
import { panelsNav, TAB_PARAM } from '@/i18n/lanes/panelsNav';
import type { QueueFilter } from './approvalQueueModel';

const QUEUE = panelsNav.adminTabs.courses.approvals;
const FILTER = 'filtro';
const ITEM = 'renglon';
const FILTER_IDS: Record<QueueFilter, string | null> = {
  all: null,
  content: 'contenido',
  deletions: 'eliminaciones',
};

/** Lo que es solo de la cola. Las otras pestañas de Cursos lo quitan de la dirección */
export const QUEUE_PARAMS = [FILTER, ITEM] as const;

export interface QueuePlace {
  filter: QueueFilter;
  /** La llave del renglón elegido */
  item: string | null;
}

/** En qué parte de la cola está la dirección, o null si no es la cola */
export function queuePlaceOf(params: URLSearchParams): QueuePlace | null {
  if (params.get(TAB_PARAM) !== QUEUE) return null;
  const wanted = params.get(FILTER);
  const filter =
    wanted === FILTER_IDS.content
      ? 'content'
      : wanted === FILTER_IDS.deletions
        ? 'deletions'
        : 'all';
  return { filter, item: params.get(ITEM) };
}

/** La búsqueda que abre la cola en ese lugar. Con null la cierra, y queda la primera pestaña, que son los precios */
export function withQueuePlace(
  params: URLSearchParams,
  place: Partial<QueuePlace> | null,
): URLSearchParams {
  const next = new URLSearchParams(params);
  for (const key of [TAB_PARAM, ...QUEUE_PARAMS]) next.delete(key);
  if (place === null) return next;
  next.set(TAB_PARAM, QUEUE);
  const filter = FILTER_IDS[place.filter ?? 'all'];
  if (filter !== null) next.set(FILTER, filter);
  if (place.item) next.set(ITEM, place.item);
  return next;
}
