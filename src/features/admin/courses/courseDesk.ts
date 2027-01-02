// Lo que comparten las pestañas Precios y Por aprobar de Cursos. Los cursos con sus unidades y clases, sus productos, lo que
// se pidió eliminar, el aviso de lo último que se hizo y el curso abierto. Se lee una sola vez para las dos, y hasta que se
// abre alguna de ellas, así que quien va a Cupones no lo espera
import { createContext, use, useMemo, useState } from 'react';
import type { ApprovalApi } from '@/data/admin/approval/types';
import type { CourseAdminApi } from '@/data/admin/courses/api';
import type {
  AdminProduct,
  AdminSubject,
  CatalogOption,
  CourseAdminResult,
} from '@/data/admin/courses/courseAdminApi';
import type { CourseDeletionApi, DeletionRequest } from '@/data/courses/deletion/types';
import { useDeletions } from '@/features/courseDeletion/useDeletions';
import { useRecount } from '@/features/shared/panels/panelStatus';
import { useActionNote, useCourseAdminLoad, type Failure } from '../courseAdminState';
import { buildSheet, courseStatuses, type CourseSheet } from '../prices/pricesModel';
import { buildQueue } from './approvalQueueModel';

interface Tree {
  subject: AdminSubject;
  blocks: CatalogOption[];
  lessons: Map<string, CatalogOption[]>;
}

/** Todos los cursos con sus unidades y clases, para contar lo que falta y buscar en todo */
async function loadCatalog(api: CourseAdminApi): Promise<CourseAdminResult<Tree[]>> {
  const subjects = await api.listSubjects();
  if (!subjects.ok) return subjects;
  const trees = await Promise.all(
    subjects.value.map(async (subject): Promise<CourseAdminResult<Tree>> => {
      const blocks = await api.listBlocks(subject.id);
      if (!blocks.ok) return blocks;
      const lessons = await Promise.all(blocks.value.map((block) => api.listLessons(block.id)));
      const map = new Map<string, CatalogOption[]>();
      for (const [index, result] of lessons.entries()) {
        if (!result.ok) return result;
        const block = blocks.value[index];
        if (block) map.set(block.id, result.value);
      }
      return {
        ok: true,
        value: { subject, blocks: blocks.value, lessons: map },
      };
    }),
  );
  const out: Tree[] = [];
  for (const tree of trees) {
    if (!tree.ok) return tree;
    out.push(tree.value);
  }
  return { ok: true, value: out };
}

/** Mientras nadie abre Precios ni Por aprobar no se pide nada, y la lectura se queda en camino */
const notYet = () => new Promise<never>(() => undefined);
const NO_REQUESTS: readonly DeletionRequest[] = [];

export interface CourseDeskSources {
  api: CourseAdminApi;
  approval: ApprovalApi;
  deletion: CourseDeletionApi;
  /** Apagada no sale nada de eliminar ni se pide */
  deletionEnabled: boolean;
}

export function useCourseDesk(
  { api, approval, deletion, deletionEnabled }: CourseDeskSources,
  { needed, visit }: { needed: boolean; visit: number },
) {
  const catalog = useCourseAdminLoad(
    needed ? () => loadCatalog(api) : notYet,
    needed ? 'catalog' : 'not-yet',
  );
  const products = useCourseAdminLoad(
    needed ? () => api.listProducts() : notYet,
    needed ? 'products' : 'not-yet',
  );
  const deletions = useDeletions(
    deletionEnabled && needed,
    () => deletion.list(),
    `deletions-${String(visit)}`,
  );
  const { note, setNote } = useActionNote();
  const recount = useRecount();
  const [chosen, setChosen] = useState<string | null>(null);
  const [focusKey, setFocusKey] = useState<string | null>(null);
  // Con algo escrito sin guardar en la hoja abierta, cambiar de curso espera un sí
  const [typing, setTyping] = useState(false);
  const [leaving, setLeaving] = useState<{ subjectId: string; key: string | null } | null>(null);

  const productList: AdminProduct[] | null =
    products.state.status === 'ready' ? products.state.value : null;
  const trees = catalog.state.status === 'ready' ? catalog.state.value : null;
  const removedIds = useMemo(
    () =>
      new Set(
        deletions.state.status === 'ready'
          ? deletions.state.value.removed.map((course) => course.subjectId)
          : [],
      ),
    [deletions.state],
  );
  const sheets: CourseSheet[] = useMemo(
    () =>
      trees && productList
        ? trees
            // Lo eliminado sale en su propia lista
            .filter((tree) => !removedIds.has(tree.subject.id))
            .map((tree) => buildSheet(tree.subject, tree.blocks, tree.lessons, productList))
        : [],
    [trees, productList, removedIds],
  );
  const statuses = useMemo(() => courseStatuses(sheets), [sheets]);
  const requests = deletions.state.status === 'ready' ? deletions.state.value.pending : NO_REQUESTS;
  const subjects = useMemo(() => (trees ?? []).map((tree) => tree.subject), [trees]);
  const queue = useMemo(() => buildQueue(sheets, subjects, requests), [sheets, subjects, requests]);
  const ready = trees !== null && productList !== null && deletions.settled;

  // Abre solo el primer curso que espera algo, si no el primero de la lista. Una vez abierto no cambia al guardar
  const waiting =
    statuses.find((status) => status.pending > 0) ?? statuses.find((status) => status.missing > 0);
  const first = waiting?.subjectId ?? sheets[0]?.subjectId;
  // El elegido puede haberse eliminado. Entonces se abre el primero de los que quedan
  const sheet =
    sheets.find((item) => item.subjectId === chosen) ??
    sheets.find((item) => item.subjectId === first) ??
    null;
  if (ready && sheet && chosen !== sheet.subjectId) setChosen(sheet.subjectId);

  const failed: { failure: Failure; retry: () => void } | null =
    catalog.state.status === 'failed'
      ? { failure: catalog.state.failure, retry: catalog.reload }
      : products.state.status === 'failed'
        ? { failure: products.state.failure, retry: products.reload }
        : null;

  const show = (subjectId: string, key: string | null) => {
    setChosen(subjectId);
    setFocusKey(key);
  };

  return {
    api,
    approval,
    deletion,
    failed,
    ready,
    products: productList ?? [],
    subjects,
    sheets,
    statuses,
    /** El curso abierto en Precios. null cuando no hay ninguno */
    sheet,
    queue,
    deletions: deletions.state,
    requests,
    retryDeletions: deletions.reload,
    note,
    setNote,
    /** La casilla que se busca en la hoja del curso abierto, para ponerle el foco */
    focusKey,
    clearFocus: () => {
      setFocusKey(null);
    },
    open: (subjectId: string, key: string | null = null) => {
      if (typing && subjectId !== sheet?.subjectId) setLeaving({ subjectId, key });
      else show(subjectId, key);
    },
    /** La hoja avisa si tiene algo escrito sin guardar. Es la misma función siempre */
    setTyping,
    /** Se pidió otro curso y falta decidir */
    leaving: leaving !== null,
    stay: () => {
      setLeaving(null);
    },
    leave: () => {
      setLeaving(null);
      if (leaving) show(leaving.subjectId, leaving.key);
    },
    pricesChanged: () => {
      products.refresh();
      recount();
    },
    catalogChanged: () => {
      catalog.refresh();
      recount();
    },
    deletionDone: (message: string) => {
      setNote({ kind: 'ok', text: message });
      deletions.reload();
      catalog.refresh();
      recount();
    },
  };
}

export type CourseDesk = ReturnType<typeof useCourseDesk>;

export const CourseDeskContext = createContext<CourseDesk | null>(null);

export function useDesk(): CourseDesk {
  const desk = use(CourseDeskContext);
  if (!desk) throw new Error('Precios y Por aprobar van adentro de CoursesSection');
  return desk;
}
