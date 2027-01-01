// La cola Por aprobar en la dirección. Cuál vista de Cursos está abierta, su filtro y el renglón elegido, para que atrás,
// recargar y un enlace guardado regresen al mismo lugar. Lo demás de la búsqueda, como la pestaña, se conserva
import type { QueueFilter } from './approvalQueueModel';

const VIEW = 'vista';
const FILTER = 'filtro';
const ITEM = 'renglon';
const QUEUE = 'aprobar';
const FILTER_IDS: Record<QueueFilter, string | null> = {
  all: null,
  content: 'contenido',
  deletions: 'eliminaciones',
};

export interface QueuePlace {
  filter: QueueFilter;
  /** La llave del renglón elegido */
  item: string | null;
}

/** En qué parte de la cola está la dirección, o null si no es la cola */
export function queuePlaceOf(params: URLSearchParams): QueuePlace | null {
  if (params.get(VIEW) !== QUEUE) return null;
  const wanted = params.get(FILTER);
  const filter =
    wanted === FILTER_IDS.content
      ? 'content'
      : wanted === FILTER_IDS.deletions
        ? 'deletions'
        : 'all';
  return { filter, item: params.get(ITEM) };
}

/** La búsqueda que abre la cola en ese lugar. Con null la cierra */
export function withQueuePlace(
  params: URLSearchParams,
  place: Partial<QueuePlace> | null,
): URLSearchParams {
  const next = new URLSearchParams(params);
  for (const key of [VIEW, FILTER, ITEM]) next.delete(key);
  if (place === null) return next;
  next.set(VIEW, QUEUE);
  const filter = FILTER_IDS[place.filter ?? 'all'];
  if (filter !== null) next.set(FILTER, filter);
  if (place.item) next.set(ITEM, place.item);
  return next;
}
