// Cursos y precios, un panel de Administración, como la lámina 3 de Ricardo. A la izquierda el buscador y la lista de cursos
// con lo que le falta a cada uno, y a la derecha la hoja del curso elegido. La otra vista es la cola Por aprobar. Ninguna cifra vive en este código, todas salen
// de la base o de lo que teclea el admin
import { Archive } from 'lucide-react';
import { lazy, Suspense, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { isFeatureEnabled } from '@/config/featureFlags';
import { approvalApi } from '@/data/admin/approval/api';
import type { ApprovalApi } from '@/data/admin/approval/types';
import { courseAdminApi, type CourseAdminApi } from '@/data/admin/courses/api';
import type {
  AdminSubject,
  CatalogOption,
  CourseAdminResult,
} from '@/data/admin/courses/courseAdminApi';
import { courseDeletionApi } from '@/data/courses/deletion/api';
import type { CourseDeletionApi } from '@/data/courses/deletion/types';
import {
  DeleteConfirm,
  DeletionsFailed,
  RemovedCourses,
} from '@/features/courseDeletion/AdminDeletions';
import { useDeletions } from '@/features/courseDeletion/useDeletions';
import { useRecount } from '@/features/shared/panels/panelStatus';
import { courseDeletionText } from '@/i18n/lanes/courseDeletion';
import { Button } from '@/ui/components/button';
import { CardNestingContext, useCardNesting } from '@/ui/components/cardNesting';
import { SegmentedControl } from '@/ui/components/segmented';
import { SideDrawer } from '@/ui/components/side-drawer';
import { LoadingState } from '@/ui/states/states';
import { ActionNote, FailureNotice } from './CourseAdminShared';
import { text, useActionNote, useCourseAdminLoad } from './courseAdminState';
import { buildQueue } from './courses/approvalQueueModel';
import { queuePlaceOf, withQueuePlace } from './courses/queueAddress';
import { CourseList, CourseSearch } from './prices/CourseFinder';
import { CourseSheetPanel } from './prices/CourseSheetPanel';
import {
  buildSheet,
  courseStatuses,
  defaultMonths,
  rowsOnSale,
  type CourseSheet,
} from './prices/pricesModel';

const copy = text.prices;

const ApprovalQueue = lazy(() =>
  import('./courses/ApprovalQueue').then((module) => ({ default: module.ApprovalQueue })),
);
const VideoMovesPanel = lazy(() =>
  import('./videos/VideoMovesPanel').then((module) => ({ default: module.VideoMovesPanel })),
);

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

export function CoursesPanel({
  api = courseAdminApi,
  approval = approvalApi,
  deletion = courseDeletionApi,
  deletionEnabled = isFeatureEnabled('courseDeletion'),
}: {
  api?: CourseAdminApi;
  approval?: ApprovalApi;
  deletion?: CourseDeletionApi;
  /** Por omisión manda la bandera courseDeletion. Apagada no sale nada de eliminar ni se pide */
  deletionEnabled?: boolean;
}) {
  const catalog = useCourseAdminLoad(() => loadCatalog(api), 'catalog');
  const products = useCourseAdminLoad(() => api.listProducts(), 'products');
  // La lista de instructores se vuelve a leer al regresar al panel, por si en Personas se nombró a alguien
  const visit = useCardNesting()?.visit ?? 0;
  const instructors = useCourseAdminLoad(
    () => api.listInstructors(),
    `instructors-${String(visit)}`,
  );
  const deletions = useDeletions(
    deletionEnabled,
    () => deletion.list(),
    `deletions-${String(visit)}`,
  );
  const { note, setNote } = useActionNote();
  const recount = useRecount();
  const [chosen, setChosen] = useState<string | null>(null);
  const [focusKey, setFocusKey] = useState<string | null>(null);
  // La vista va en la dirección, así que atrás, recargar y un enlace guardado regresan a ella
  const [params, setParams] = useSearchParams();
  const view = queuePlaceOf(params) ? 'approvals' : 'prices';
  const setView = (next: 'prices' | 'approvals') => {
    setParams((before) => withQueuePlace(before, next === 'approvals' ? {} : null));
  };
  const [deleting, setDeleting] = useState<string | null>(null);
  const [showRemoved, setShowRemoved] = useState(false);

  const productList = products.state.status === 'ready' ? products.state.value : null;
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
      catalog.state.status === 'ready' && productList
        ? catalog.state.value
            // Lo eliminado sale en su propia lista
            .filter((tree) => !removedIds.has(tree.subject.id))
            .map((tree) => buildSheet(tree.subject, tree.blocks, tree.lessons, productList))
        : [],
    [catalog.state, productList, removedIds],
  );
  const statuses = useMemo(() => courseStatuses(sheets), [sheets]);

  const failed =
    catalog.state.status === 'failed'
      ? { failure: catalog.state.failure, retry: catalog.reload }
      : products.state.status === 'failed'
        ? { failure: products.state.failure, retry: products.reload }
        : null;
  if (failed) return <FailureNotice failure={failed.failure} onRetry={failed.retry} />;
  if (catalog.state.status !== 'ready' || productList === null || !deletions.settled)
    return <LoadingState />;

  // Abre solo el primer curso que espera algo, si no el primero de la lista. Una vez abierto no cambia al guardar
  const waiting =
    statuses.find((status) => status.pending > 0) ?? statuses.find((status) => status.missing > 0);
  const first = waiting?.subjectId ?? sheets[0]?.subjectId;
  // El elegido puede haberse eliminado. Entonces se abre el primero de los que quedan
  const sheet =
    sheets.find((item) => item.subjectId === chosen) ??
    sheets.find((item) => item.subjectId === first);

  const section = {
    api: deletion,
    state: deletions.state,
    onRetry: deletions.reload,
    onDone: (message: string) => {
      setNote({ kind: 'ok', text: message });
      deletions.reload();
      catalog.refresh();
      recount();
    },
  };
  const deletionState = deletions.state;
  const requests = deletionState.status === 'ready' ? deletionState.value.pending : [];
  const queue = buildQueue(
    sheets,
    catalog.state.value.map((tree) => tree.subject),
    requests,
  );
  const top = (
    <>
      <ActionNote note={note} />
      <SegmentedControl
        label={copy.views.label}
        value={view}
        onChange={setView}
        options={[
          { value: 'prices', label: copy.views.prices },
          {
            value: 'approvals',
            label: (
              <>
                {copy.views.approvals} <span className="tabular-nums">{queue.length}</span>
              </>
            ),
          },
        ]}
      />
      {deletionState.status === 'failed' ? (
        <DeletionsFailed message={deletionState.message} onRetry={deletions.reload} />
      ) : null}
      {view === 'prices' && requests.length > 0 ? (
        <p className="m-0 flex flex-wrap items-center gap-x-4 rounded-md bg-warning-soft px-3 py-1 text-sm text-fg">
          <span>{copy.deletionsWaiting(requests.length)}</span>
          <Link
            to={{ search: withQueuePlace(params, { filter: 'deletions' }).toString() }}
            className="inline-flex min-h-touch items-center font-semibold text-primary-ink underline underline-offset-4 sm:min-h-7"
          >
            {copy.deletionsReview(requests.length)}
          </Link>
        </p>
      ) : null}
      {view === 'approvals' ? (
        <Suspense fallback={<LoadingState />}>
          <ApprovalQueue
            items={queue}
            approval={approval}
            deletion={deletion}
            withDeletions={deletionState.status === 'ready'}
            onNote={setNote}
            onApproved={() => {
              catalog.refresh();
              recount();
            }}
            onDeletionDone={section.onDone}
            onPrice={(item) => {
              setChosen(item.subjectId);
              setFocusKey(item.row.key);
              setView('prices');
            }}
          />
        </Suspense>
      ) : null}
    </>
  );
  const removed = deletionState.status === 'ready' ? deletionState.value.removed.length : 0;
  const removedList = (
    <>
      {removed > 0 ? (
        <Button
          variant="ghost"
          size="sm"
          className="self-start max-sm:min-h-touch"
          onClick={() => {
            setShowRemoved(true);
          }}
        >
          <Archive aria-hidden />
          {copy.removedOpen(removed)}
        </Button>
      ) : null}
      <SideDrawer
        open={showRemoved}
        onClose={() => {
          setShowRemoved(false);
        }}
        icon={Archive}
        title={courseDeletionText.admin.removedTitle}
        closeLabel={copy.removedClose}
      >
        <CardNestingContext value={{ title: courseDeletionText.admin.removedTitle, visit }}>
          <RemovedCourses
            {...section}
            onDone={(message) => {
              setShowRemoved(false);
              section.onDone(message);
            }}
          />
        </CardNestingContext>
      </SideDrawer>
    </>
  );

  if (!sheet)
    return (
      <div className="flex flex-col gap-4">
        {top}
        {view === 'prices' ? (
          <>
            <p className="text-sm text-fg-muted">{copy.coursesEmpty}</p>
            {removedList}
          </>
        ) : null}
      </div>
    );
  if (chosen !== sheet.subjectId) setChosen(sheet.subjectId);
  // El siguiente curso con precios pendientes, para seguir sin volver a la lista
  const next =
    statuses.find((status) => status.missing > 0 && status.subjectId !== sheet.subjectId) ?? null;

  return (
    <div className="flex flex-col gap-4">
      {top}
      {/* Se esconde en vez de quitarse, para no perder lo tecleado ni cortar un video que se está subiendo */}
      <div hidden={view !== 'prices'}>
        <div className="grid items-start gap-4 xl:grid-cols-[14rem_minmax(0,1fr)]">
          <div className="flex min-w-0 flex-col gap-4">
            <CourseSearch
              sheets={sheets}
              onPick={(hit) => {
                setChosen(hit.subjectId);
                setFocusKey(hit.key);
              }}
            />
            <CourseList
              statuses={statuses}
              current={sheet.subjectId}
              onPick={(id) => {
                setChosen(id);
                setFocusKey(null);
              }}
            />
            {removedList}
          </div>
          <div className="min-w-0">
            <CourseSheetPanel
              key={sheet.subjectId}
              api={api}
              approval={approval}
              sheet={sheet}
              subject={
                catalog.state.value.find((tree) => tree.subject.id === sheet.subjectId)?.subject
              }
              instructors={instructors.state}
              onRetryInstructors={instructors.reload}
              usualMonths={defaultMonths(productList, sheet)}
              onSaved={() => {
                products.refresh();
                recount();
              }}
              onCatalogChanged={() => {
                catalog.refresh();
                recount();
              }}
              // Hasta que la hoja esté a la vista, porque escondida no puede tomar el foco
              focusKey={view === 'prices' ? focusKey : null}
              onFocused={() => {
                setFocusKey(null);
              }}
              // Sin la función en el servidor no se ofrece eliminar
              onDelete={
                deletionState.status === 'off'
                  ? undefined
                  : () => {
                      setDeleting(sheet.subjectId);
                    }
              }
              deleting={
                deleting === sheet.subjectId ? (
                  <DeleteConfirm
                    api={deletion}
                    subjectId={sheet.subjectId}
                    title={sheet.title}
                    onCancel={() => {
                      setDeleting(null);
                    }}
                    onDone={(message) => {
                      setDeleting(null);
                      section.onDone(message);
                    }}
                  />
                ) : null
              }
              next={next}
              onNext={() => {
                if (!next) return;
                // Se lleva a la primera casilla publicada que no tiene precio
                const pending = sheets.find((item) => item.subjectId === next.subjectId);
                const target =
                  pending && rowsOnSale(pending).find((row) => row.currentMxn === null);
                setChosen(next.subjectId);
                setFocusKey(target?.key ?? null);
              }}
            />
          </div>
        </div>
        <div className="mt-4">
          <Suspense fallback={null}>
            <VideoMovesPanel />
          </Suspense>
        </div>
      </div>
    </div>
  );
}
