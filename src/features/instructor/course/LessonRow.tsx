// El renglón de una clase dentro de su unidad. Dice su nombre, qué lleva, cuánto dura y en qué va, y al tocarlo se abre ahí
// mismo. Publicada no lleva insignia, así resalta lo que falta. Lo demás que se puede hacer con ella va en su menú. Al ordenar
// lleva el asa y las flechas, y al mover varias lleva su casilla
import { FileText, ListChecks, Upload, Video } from 'lucide-react';
import { useCallback, useEffect } from 'react';
import type { InstructorApi } from '@/data/instructor/api';
import type { TreeLesson } from '@/data/instructor/instructorApi';
import { readKeptUpload } from '@/data/video/uploadMemory';
import { afterMenu } from '@/features/admin/prices/afterMenu';
import { MoreButton } from '@/features/admin/prices/MoreButton';
import { cn } from '@/ui/cn';
import { Button } from '@/ui/components/button';
import { CheckboxInput } from '@/ui/components/field';
import { Menu, MenuItem, MenuSeparator } from '@/ui/components/menu';
import { StatusBadge } from '../InstructorShared';
import { LessonEditor } from '../LessonEditor';
import { text } from '../instructorState';
import { UnsavedScope } from '../unsavedChanges';
import type { CourseActions } from './courseActions';
import { minutesOf, missesVideo } from './courseProgress';
import { MissingVideo } from './MissingVideo';
import type { OrderControls } from './ReorderList';

const copy = text.subject;

/** La casilla para elegirla, con lugar para el dedo en el teléfono y en la tableta. La de la unidad lleva la misma */
export const PICK_BOX =
  'relative z-1 -my-1 grid size-9 shrink-0 cursor-pointer place-items-center max-sm:-ml-2 max-sm:size-touch pointer-coarse:size-touch';

/** Lo que se pregunta o se abre en un diálogo de la página, para no montar uno por renglón */
export type LessonAsk = 'hide' | 'move' | 'delete' | 'archive';

export function LessonRow({
  api,
  lesson,
  course,
  order,
  picking,
  open,
  visited,
  found,
  editorBusy,
  uploading,
  movable,
  onToggle,
  onAsk,
  onBusyChange,
}: {
  api: InstructorApi;
  lesson: TreeLesson;
  course: CourseActions;
  order: OrderControls & { active: boolean };
  /** Su casilla, mientras se eligen varias para moverlas. null fuera de eso */
  picking: { able: boolean; picked: boolean; onPick: (on: boolean) => void } | null;
  open: boolean;
  /** Ya se abrió en esta visita. Su editor se queda puesto, para no cortar un video que sube */
  visited: boolean;
  /** Se llegó a ella desde el resumen. Se resalta un momento para encontrarla */
  found: boolean;
  /** Su editor tiene algo sin guardar o un video subiendo */
  editorBusy: boolean;
  /** Su editor está subiendo un video ahora mismo */
  uploading: boolean;
  /** Hay a dónde moverla, otro lugar u otra unidad */
  movable: boolean;
  onToggle: () => void;
  onAsk: (what: LessonAsk) => void;
  onBusyChange: (lessonId: string, busy: boolean) => void;
}) {
  const { id, title, status } = lesson;
  const { busy, needsApproval } = course;
  const bodyId = `clase-${id}`;
  const boxId = `mover-${id}`;
  const without = missesVideo(lesson);
  const missing = without && !uploading;
  const minutes = minutesOf(lesson);
  const idle = picking === null && !order.active;
  // Una vacía no se puede enviar, el servidor la regresa. Lo que le toca es abrirla y subir su video
  const quick =
    idle && status === 'draft' && !(without && lesson.assetCount + lesson.quizCount === 0);
  const waits = needsApproval && status === 'pending';
  const note = uploading ? copy.videoUploading : lessonNoteOf(lesson, editorBusy);
  // Sin los campos nuevos no se sabe qué es cada archivo, así que se cuenta con palabras
  const plain = note !== null || lesson.fileCount === undefined;

  const reportBusy = useCallback(
    (now: boolean) => {
      onBusyChange(id, now);
    },
    [id, onBusyChange],
  );
  // Un renglón que se va (se borró o pasó a otra unidad) ya no cuenta como ocupado
  useEffect(
    () => () => {
      onBusyChange(id, false);
    },
    [id, onBusyChange],
  );
  const publish = () => {
    void course.setStatus('lesson', id, 'published');
  };

  const name = (
    <>
      <span className="max-w-full text-base leading-snug font-semibold break-words text-fg">
        {title}
      </span>
      {/* Lo mismo que dicen los iconos, con palabras para el lector de pantalla */}
      <span className={cn('text-sm text-fg-muted', !plain && 'sr-only')}>
        {note ?? copy.lessonMeta(lesson.assetCount, lesson.quizCount)}
      </span>
    </>
  );

  return (
    <>
      <div
        className={cn(
          'group/row relative flex min-h-11 items-center gap-2 rounded-md border px-2 py-1 transition-colors duration-(--enarm-t-fast) max-sm:min-h-15 max-sm:pl-3',
          (idle && open) || found || picking?.picked
            ? 'border-indicator bg-primary-soft'
            : 'border-line bg-surface hover:border-line-strong hover:bg-muted',
        )}
      >
        {order.handle}
        {picking ? (
          <label className={PICK_BOX}>
            <CheckboxInput
              id={boxId}
              checked={picking.picked}
              disabled={!picking.able}
              aria-label={text.moveMany.pick(title)}
              onChange={(event) => {
                picking.onPick(event.target.checked);
              }}
            />
          </label>
        ) : null}
        {without ? (
          <Upload
            aria-hidden
            className={cn(
              'size-4.5 shrink-0 max-sm:hidden',
              missing ? 'text-warning' : 'text-fg-muted',
            )}
          />
        ) : (
          <Video aria-hidden className="size-4.5 shrink-0 text-fg-muted max-sm:hidden" />
        )}
        <div className="flex min-w-0 flex-1 items-center gap-x-3 gap-y-0.5 max-sm:flex-col max-sm:items-start">
          {/* El botón cubre el renglón entero. Lo demás que se toca va encima. Al elegir varias, el renglón marca su casilla, y
              al ordenar no abre nada */}
          {idle ? (
            <button
              type="button"
              aria-expanded={open}
              aria-controls={bodyId}
              onClick={onToggle}
              className="flex min-w-0 cursor-pointer flex-col text-left outline-none after:absolute after:inset-0 after:rounded-md after:outline-offset-1 after:outline-focus focus-visible:after:outline-2 sm:flex-1"
            >
              {name}
            </button>
          ) : picking?.able ? (
            <label
              htmlFor={boxId}
              className="flex min-w-0 cursor-pointer flex-col after:absolute after:inset-0 after:rounded-md sm:flex-1"
            >
              {name}
            </label>
          ) : (
            <span className="flex min-w-0 flex-col sm:flex-1">{name}</span>
          )}
          <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1">
            {(lesson.fileCount ?? 0) > 0 || (!plain && lesson.quizCount > 0) ? (
              <span aria-hidden className="flex gap-1.5 text-fg-muted max-sm:order-last">
                {(lesson.fileCount ?? 0) > 0 ? (
                  <span title={copy.withFiles}>
                    <FileText className="size-4" />
                  </span>
                ) : null}
                {lesson.quizCount > 0 ? (
                  <span title={copy.withQuiz}>
                    <ListChecks className="size-4" />
                  </span>
                ) : null}
              </span>
            ) : null}
            {minutes === null ? null : (
              <span className="text-sm whitespace-nowrap text-fg-muted tabular-nums sm:min-w-12 sm:text-right">
                {copy.minutes(minutes)}
              </span>
            )}
            {/* En un borrador, enviarlo toma el lugar de su insignia al pasar el puntero o llegar con el teclado. En el teléfono
                está en el menú */}
            <span className="grid items-center sm:justify-items-end [&>*]:col-start-1 [&>*]:row-start-1">
              <span
                className={cn(
                  'flex flex-wrap items-center gap-1.5 transition-opacity duration-(--enarm-t-fast) sm:justify-end',
                  quick &&
                    'sm:group-hover/row:opacity-0 sm:pointer-fine:group-focus-within/row:opacity-0',
                )}
              >
                {status === 'published' ? (
                  <span className="sr-only">{text.statuses.published}</span>
                ) : status === 'draft' && missing ? (
                  <span className="sr-only">{text.statuses.draft}</span>
                ) : (
                  <StatusBadge status={status} />
                )}
                {missing ? <MissingVideo /> : null}
              </span>
              {quick ? (
                <Button
                  variant="tint"
                  size="sm"
                  disabled={busy}
                  aria-label={needsApproval ? text.submitFor(title) : text.publishFor(title)}
                  onClick={publish}
                  className="relative z-1 min-h-8 px-3 opacity-0 transition-opacity duration-(--enarm-t-fast) group-hover/row:opacity-100 group-focus-within/row:opacity-100 disabled:opacity-0 max-sm:hidden pointer-coarse:hidden"
                >
                  {needsApproval ? text.submit : text.publish}
                </Button>
              ) : null}
            </span>
          </div>
        </div>
        {order.arrows}
        {idle ? (
          <Menu
            trigger={
              <MoreButton
                label={copy.lessonMenuFor(title)}
                busy={busy}
                className="relative z-1 shrink-0 max-sm:-mr-1 pointer-coarse:size-touch"
              />
            }
          >
            {waits ? (
              <MenuItem
                onSelect={() => {
                  course.withdraw('lesson', id);
                }}
              >
                {text.withdraw}
              </MenuItem>
            ) : status === 'published' ? (
              <MenuItem
                onSelect={() => {
                  afterMenu(() => {
                    onAsk('hide');
                  });
                }}
              >
                {text.hide}
              </MenuItem>
            ) : (
              <MenuItem onSelect={publish}>
                {needsApproval && status === 'draft' ? text.submit : text.publish}
              </MenuItem>
            )}
            {movable ? (
              <MenuItem
                onSelect={() => {
                  afterMenu(() => {
                    onAsk('move');
                  });
                }}
              >
                {copy.lessonMove}
              </MenuItem>
            ) : null}
            <MenuSeparator />
            {/* Con un video subiendo no se elimina, porque cortaría la subida. Adentro dice por qué */}
            <MenuItem
              danger
              disabled={editorBusy}
              onSelect={() => {
                afterMenu(() => {
                  onAsk(status === 'draft' || status === 'pending' ? 'delete' : 'archive');
                });
              }}
            >
              {status === 'draft' || status === 'pending' ? copy.lessonDelete : text.lesson.remove}
            </MenuItem>
          </Menu>
        ) : null}
      </div>
      <div id={bodyId} hidden={!open || !idle} className="animate-rise pt-1 pb-2">
        {visited ? (
          <UnsavedScope onChange={reportBusy}>
            <LessonEditor
              api={api}
              lessonId={id}
              status={status}
              onChanged={course.reload}
              onDelete={() => course.remove('lesson', id)}
              open={open}
            />
          </UnsavedScope>
        ) : null}
      </div>
    </>
  );
}

/**
 * Lo que dice el renglón cuando el video va a medias, o null. El servidor sabe si ya subió y falta que esté listo. Una subida
 * cortada solo la sabe este navegador. editorBusy es que su editor va a medias con algo, y entonces no se dice que quedó cortada
 */
function lessonNoteOf(lesson: TreeLesson, editorBusy: boolean): string | null {
  if (lesson.videoPending) return copy.videoPending;
  const noVideo = lesson.hasVideo === undefined ? lesson.assetCount === 0 : !lesson.hasVideo;
  if (noVideo && !editorBusy && readKeptUpload(lesson.id, 1) !== null)
    return text.bulkUpload.rowKept;
  return null;
}
