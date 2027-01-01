// La cola Por aprobar. Junta lo que espera en todos los cursos (clases, unidades y cursos) con las solicitudes de eliminar
// un curso. Sale de lo que Cursos ya leyó, sin pedir nada más al servidor. Funciones puras
import type { AdminSubject } from '@/data/admin/courses/courseAdminApi';
import type { DeletionRequest } from '@/data/courses/deletion/types';
import type { CourseSheet, PriceRow, SellKind } from '../prices/pricesModel';

/** ready se publica al aprobarla, noPrice seguiría pendiente, sample no se cobra y waiting es una unidad o un curso */
export type ContentState = 'ready' | 'noPrice' | 'sample' | 'waiting';

interface ItemBase {
  key: string;
  title: string;
  course: string;
  instructor: string | null;
}

export interface ContentItem extends ItemBase {
  type: 'content';
  kind: SellKind;
  subjectId: string;
  unit: string | null;
  state: ContentState;
  row: PriceRow;
  /** Las clases pendientes que se aprueban con una unidad o un curso. Cero en una clase */
  inside: number;
}

export interface DeletionItem extends ItemBase {
  type: 'deletion';
  request: DeletionRequest;
}

export type QueueItem = ContentItem | DeletionItem;
export type QueueFilter = 'all' | 'content' | 'deletions';

const stateOf = (row: PriceRow): ContentState => {
  if (row.kind !== 'lesson') return 'waiting';
  if (row.free) return 'sample';
  return row.currentMxn === null ? 'noPrice' : 'ready';
};

/** En el orden de los cursos y de su contenido. Las solicitudes de eliminar van primero, porque alguien espera respuesta */
export function buildQueue(
  sheets: readonly CourseSheet[],
  subjects: readonly AdminSubject[],
  requests: readonly DeletionRequest[],
): QueueItem[] {
  const owners = new Map(subjects.map((subject) => [subject.id, subject.instructorAlias]));
  const out: QueueItem[] = requests.map((request) => ({
    type: 'deletion',
    key: `deletion:${request.id}`,
    title: request.title,
    course: request.title,
    instructor: request.requestedBy,
    request,
  }));
  for (const sheet of sheets) {
    const units = new Map(
      sheet.rows.filter((row) => row.kind === 'block').map((row) => [row.key, row.title]),
    );
    const pending = sheet.rows.filter((row) => row.status === 'pending');
    for (const row of pending) {
      out.push({
        type: 'content',
        key: row.key,
        title: row.title,
        course: sheet.title,
        instructor: owners.get(sheet.subjectId) ?? null,
        kind: row.kind,
        subjectId: sheet.subjectId,
        unit: row.blockKey === null ? null : (units.get(row.blockKey) ?? null),
        state: stateOf(row),
        row,
        inside:
          row.kind === 'lesson'
            ? 0
            : pending.filter(
                (item) =>
                  item.kind === 'lesson' && (row.kind === 'subject' || item.blockKey === row.key),
              ).length,
      });
    }
  }
  return out;
}

const plain = (value: string) => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

/** Sin distinguir acentos ni mayúsculas */
export function filterQueue(
  items: readonly QueueItem[],
  filter: QueueFilter,
  query: string,
): QueueItem[] {
  const wanted = plain(query);
  return items.filter(
    (item) =>
      (filter === 'all' || (item.type === 'deletion') === (filter === 'deletions')) &&
      (wanted === '' ||
        [item.title, item.course, item.instructor ?? ''].some((text) =>
          plain(text).includes(wanted),
        )),
  );
}
