// Subir varias clases a una unidad, en su propia dirección. A la izquierda se eligen los videos, se revisan sus nombres y suben
// (BulkLessonUpload), y a la derecha van las clases que ya tiene la unidad, con las nuevas resaltadas conforme se crean. Salir
// a media subida pregunta antes
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { ScreenHeader } from '@/app/layout/ScreenHeader';
import { instructorApi, type InstructorApi } from '@/data/instructor/api';
import type { TreeBlock, TreeLesson } from '@/data/instructor/instructorApi';
import { cn } from '@/ui/cn';
import { Badge } from '@/ui/components/badge';
import { Button } from '@/ui/components/button';
import { BulkLessonUpload, WRAPS } from './BulkLessonUpload';
import { missesVideo } from './course/courseProgress';
import { MissingVideo } from './course/MissingVideo';
import { Loaded, StatusBadge } from './InstructorShared';
import { text, useInstructorLoad } from './instructorState';
import type { ReadVideoDuration } from './videoFileDuration';

const copy = text.bulkUpload;

export function BulkUploadScreen({
  api = instructorApi,
  readDuration,
}: {
  api?: InstructorApi;
  /** Solo cambia en pruebas */
  readDuration?: ReadVideoDuration;
}) {
  const { subjectId = '', blockId = '' } = useParams();
  const navigate = useNavigate();
  // Guarda de qué panel se llegó al curso, para que al volver siga sabiéndolo
  const state: unknown = useLocation().state;
  const tree = useInstructorLoad(() => api.getSubject(subjectId), `subject-${subjectId}`);
  const ready = tree.state.status === 'ready' ? tree.state.value : null;
  const block = ready?.blocks.find((one) => one.id === blockId);
  const [active, setActive] = useState<string | null>(null);
  const home = text.subjectPath(subjectId);
  return (
    <>
      <ScreenHeader
        title={copy.title}
        {...(ready && block ? { description: copy.where(ready.title, block.title) } : {})}
        badges={
          <Link
            to={home}
            state={state}
            className="inline-flex min-h-8 items-center gap-1.5 rounded-full pr-2 text-sm font-semibold text-primary-ink hover:underline pointer-coarse:min-h-touch"
          >
            <ArrowLeft aria-hidden className="size-4" />
            {ready ? copy.backTo(ready.title) : copy.backToCourse}
          </Link>
        }
      />
      <Loaded state={tree.state} reload={tree.reload} label={copy.loading}>
        {(course) =>
          block ? (
            <div className="grid grid-cols-1 items-start gap-5 min-[70rem]:grid-cols-[minmax(0,1fr)_20rem]">
              <BulkLessonUpload
                key={block.id}
                api={api}
                subjectId={course.id}
                blockId={block.id}
                blockTitle={block.title}
                existing={block.lessons}
                onSettled={tree.reload}
                onActive={setActive}
                onOpenLesson={(lessonId) => {
                  void navigate(text.lessonPath(subjectId, lessonId), { state });
                }}
                finalAction={
                  // Sin el nombre del curso, que puede ser largo. Ya lo dice el enlace de arriba
                  <Button asChild className={WRAPS}>
                    <Link to={home} state={state}>
                      {copy.backToCourse}
                      <ArrowRight aria-hidden />
                    </Link>
                  </Button>
                }
                {...(readDuration ? { readDuration } : {})}
              />
              <UnitIndex key={`${block.id}-clases`} block={block} active={active} />
            </div>
          ) : (
            <p className="m-0 text-fg-muted">{copy.unitGone}</p>
          )
        }
      </Loaded>
    </>
  );
}

/** Las clases de la unidad. Las que no estaban al entrar salen resaltadas */
function UnitIndex({ block, active }: { block: TreeBlock; active: string | null }) {
  const [before] = useState<ReadonlySet<string>>(() => new Set(block.lessons.map((l) => l.id)));
  return (
    <aside
      aria-labelledby="unidad-clases"
      className="flex flex-col gap-3 rounded-lg border border-line bg-surface p-5"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h2 id="unidad-clases" className="m-0 min-w-0 text-lg font-bold break-words text-heading">
          {block.title}
        </h2>
        <span className="text-sm text-fg-muted">{copy.index.count(block.lessons.length)}</span>
      </div>
      {block.lessons.length === 0 ? (
        <p className="m-0 text-sm text-fg-muted">{copy.index.empty}</p>
      ) : (
        <ol className="m-0 -mx-2 flex list-none flex-col gap-0.5 p-0">
          {block.lessons.map((lesson) => {
            const fresh = !before.has(lesson.id);
            return (
              <li
                key={lesson.id}
                className={cn(
                  'flex flex-wrap items-center gap-x-2 gap-y-1 rounded-md px-2 py-1.5 text-sm text-fg',
                  fresh && 'animate-rise bg-primary-soft font-semibold',
                )}
              >
                <span className="min-w-0 flex-1 basis-32 break-words">{lesson.title}</span>
                {fresh ? <span className="sr-only">{copy.index.isNew}</span> : null}
                <IndexBadge lesson={lesson} active={lesson.id === active} />
              </li>
            );
          })}
        </ol>
      )}
      <p className="m-0 border-t border-line pt-3 text-sm text-fg-muted">{copy.index.resume}</p>
    </aside>
  );
}

/** En qué va la clase. Publicada no lleva insignia, igual que en el curso */
function IndexBadge({ lesson, active }: { lesson: TreeLesson; active: boolean }) {
  if (active) return <Badge variant="info">{copy.index.uploading}</Badge>;
  if (lesson.videoPending) return <Badge variant="neutral">{copy.index.processing}</Badge>;
  if (missesVideo(lesson)) return <MissingVideo />;
  return lesson.status === 'published' ? null : <StatusBadge status={lesson.status} />;
}
