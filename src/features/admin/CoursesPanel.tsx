// Precios, la primera pestaña de Cursos en Administración, como la lámina 3 de Ricardo. A la izquierda el buscador y la
// lista de cursos con lo que le falta a cada uno, y a la derecha la hoja del curso elegido. Ninguna cifra vive en este
// código, todas salen de la base o de lo que teclea el admin. La lectura la comparte con Por aprobar (courses/courseDesk.ts)
import { Archive } from 'lucide-react';
import { lazy, Suspense, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import {
  DeleteConfirm,
  DeletionsFailed,
  RemovedCourses,
} from '@/features/courseDeletion/AdminDeletions';
import { UnsavedChangesAlert } from '@/features/shared/UnsavedChangesAlert';
import { courseDeletionText } from '@/i18n/lanes/courseDeletion';
import { Button } from '@/ui/components/button';
import { CardNestingContext, useCardNesting } from '@/ui/components/cardNesting';
import { SideDrawer } from '@/ui/components/side-drawer';
import { LoadingState } from '@/ui/states/states';
import { ActionNote, FailureNotice } from './CourseAdminShared';
import { text, useCourseAdminLoad } from './courseAdminState';
import { useDesk } from './courses/courseDesk';
import { queuePlaceOf, withQueuePlace } from './courses/queueAddress';
import { CourseList, CourseSearch } from './prices/CourseFinder';
import { CourseSheetPanel } from './prices/CourseSheetPanel';
import { defaultMonths, rowsOnSale } from './prices/pricesModel';

const copy = text.prices;

const VideoMovesPanel = lazy(() =>
  import('./videos/VideoMovesPanel').then((module) => ({ default: module.VideoMovesPanel })),
);

export function CoursesPanel() {
  const desk = useDesk();
  const { api, sheets, statuses, sheet } = desk;
  // La lista de instructores se vuelve a leer al regresar al panel, por si en Personas se nombró a alguien
  const visit = useCardNesting()?.visit ?? 0;
  const instructors = useCourseAdminLoad(
    () => api.listInstructors(),
    `instructors-${String(visit)}`,
  );
  const [params] = useSearchParams();
  // Con la cola a la vista esta pestaña sigue puesta y escondida
  const onQueue = queuePlaceOf(params) !== null;
  const [deleting, setDeleting] = useState<string | null>(null);
  const [showRemoved, setShowRemoved] = useState(false);

  if (desk.failed)
    return <FailureNotice failure={desk.failed.failure} onRetry={desk.failed.retry} />;
  if (!desk.ready) return <LoadingState />;

  const top = (
    <>
      <ActionNote note={onQueue ? null : desk.note} />
      {desk.deletions.status === 'failed' ? (
        <DeletionsFailed message={desk.deletions.message} onRetry={desk.retryDeletions} />
      ) : null}
      {desk.requests.length > 0 ? (
        <p className="m-0 flex flex-wrap items-center gap-x-4 rounded-md bg-warning-soft px-3 py-1 text-sm text-fg">
          <span>{copy.deletionsWaiting(desk.requests.length)}</span>
          <Link
            to={{ search: withQueuePlace(params, { filter: 'deletions' }).toString() }}
            className="inline-flex min-h-touch items-center font-semibold text-primary-ink underline underline-offset-4 sm:min-h-7"
          >
            {copy.deletionsReview(desk.requests.length)}
          </Link>
        </p>
      ) : null}
    </>
  );
  const removed = desk.deletions.status === 'ready' ? desk.deletions.value.removed.length : 0;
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
            api={desk.deletion}
            state={desk.deletions}
            onRetry={desk.retryDeletions}
            onDone={(message) => {
              setShowRemoved(false);
              desk.deletionDone(message);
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
        <p className="text-sm text-fg-muted">{copy.coursesEmpty}</p>
        {removedList}
      </div>
    );
  // El siguiente curso con precios pendientes, para seguir sin volver a la lista
  const next =
    statuses.find((status) => status.missing > 0 && status.subjectId !== sheet.subjectId) ?? null;

  return (
    <div className="flex flex-col gap-4">
      {top}
      <div className="grid items-start gap-4 xl:grid-cols-[14rem_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-4">
          <CourseSearch
            sheets={sheets}
            onPick={(hit) => {
              desk.open(hit.subjectId, hit.key);
            }}
          />
          <CourseList
            statuses={statuses}
            current={sheet.subjectId}
            onPick={(id) => {
              desk.open(id);
            }}
          />
          {/* Lo que casi no se usa, al pie de la lista */}
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 xl:flex-col xl:items-start">
            {removedList}
            <Suspense fallback={null}>
              <VideoMovesPanel />
            </Suspense>
          </div>
        </div>
        <div className="min-w-0">
          <CourseSheetPanel
            key={sheet.subjectId}
            api={api}
            approval={desk.approval}
            sheet={sheet}
            subject={desk.subjects.find((subject) => subject.id === sheet.subjectId)}
            instructors={instructors.state}
            onRetryInstructors={instructors.reload}
            usualMonths={defaultMonths(desk.products, sheet)}
            onSaved={desk.pricesChanged}
            onTyping={desk.setTyping}
            onCatalogChanged={desk.catalogChanged}
            // Hasta que la hoja esté a la vista, porque escondida no puede tomar el foco
            focusKey={onQueue ? null : desk.focusKey}
            onFocused={desk.clearFocus}
            // Sin la función en el servidor no se ofrece eliminar
            onDelete={
              desk.deletions.status === 'off'
                ? undefined
                : () => {
                    setDeleting(sheet.subjectId);
                  }
            }
            deleting={
              deleting === sheet.subjectId ? (
                <DeleteConfirm
                  api={desk.deletion}
                  subjectId={sheet.subjectId}
                  title={sheet.title}
                  onCancel={() => {
                    setDeleting(null);
                  }}
                  onDone={(message) => {
                    setDeleting(null);
                    desk.deletionDone(message);
                  }}
                />
              ) : null
            }
            next={next}
            onNext={() => {
              if (!next) return;
              // Se lleva a la primera casilla publicada que no tiene precio
              const pending = sheets.find((item) => item.subjectId === next.subjectId);
              const target = pending && rowsOnSale(pending).find((row) => row.currentMxn === null);
              desk.open(next.subjectId, target?.key ?? null);
            }}
          />
        </div>
      </div>
      <UnsavedChangesAlert
        open={desk.leaving}
        text={copy.leaveCourse}
        onStay={desk.stay}
        onLeave={desk.leave}
      />
    </div>
  );
}
