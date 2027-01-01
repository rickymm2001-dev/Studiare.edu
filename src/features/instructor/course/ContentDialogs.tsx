// Lo que se pregunta antes de esconder, borrar o mover una unidad o una clase, y antes de enviar una clase que no lleva nada listo.
// Uno solo para toda la página, que abre el menú de cada renglón. Lo que no salió se dice adentro cuando la pregunta sigue abierta
import { useState } from 'react';
import type { InstructorApi } from '@/data/instructor/api';
import type { SubjectTree, TreeBlock, TreeLesson } from '@/data/instructor/instructorApi';
import { ConfirmDialog, Dialog } from '@/ui/components/dialog';
import { LessonRemoveDialog } from '../LessonRemove';
import { MovePanel, type MoveConfirm, type MoveUnit } from '../MovePanel';
import { text } from '../instructorState';
import { BareLessonAsk } from './BareLessonAsk';
import { freeToMove, type CourseActions } from './courseActions';
import { lacksMaterial } from './courseProgress';
import { moveConfirmOf } from './moveConfirm';
import { UnitQuizzesDrawer } from './UnitQuizzesDrawer';

const copy = text.move;

export type ContentAsk =
  | { what: 'hide' | 'delete' | 'move' | 'quizzes'; kind: 'block'; id: string }
  | { what: 'send' | 'hide' | 'delete' | 'move' | 'archive'; kind: 'lesson'; id: string };

export function ContentDialogs({
  api,
  tree,
  units,
  course,
  asking,
  busyLessons,
  onPlace,
  onClose,
}: {
  api: InstructorApi;
  tree: SubjectTree;
  units: readonly MoveUnit[];
  course: CourseActions;
  asking: ContentAsk | null;
  busyLessons: ReadonlySet<string>;
  /** Lleva una unidad o una clase a otro lugar de su lista, desde 0. Devuelve por qué no se pudo, o null */
  onPlace: (kind: 'block' | 'lesson', id: string, to: number) => Promise<string | null>;
  onClose: () => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const [working, setWorking] = useState(false);
  const block = tree.blocks.find((one) =>
    asking?.kind === 'block' ? one.id === asking.id : one.lessons.some((l) => l.id === asking?.id),
  );
  const lesson =
    asking?.kind === 'lesson' ? block?.lessons.find((l) => l.id === asking.id) : undefined;
  // Lo borrado deja de estar en cuanto el curso se vuelve a leer, y entonces ya no hay nada que preguntar
  const item: TreeBlock | TreeLesson | undefined = asking?.kind === 'lesson' ? lesson : block;
  const what = item ? asking?.what : undefined;
  const close = () => {
    setError(null);
    onClose();
  };
  const remove = async () => {
    if (!asking) return;
    setWorking(true);
    setError(null);
    const message = await course.remove(asking.kind, asking.id);
    setWorking(false);
    if (message === null) close();
    else setError(message);
  };

  return (
    <>
      <ConfirmDialog
        open={what === 'hide'}
        danger
        title={lesson ? text.hideLessonConfirmTitle : text.hideBlockConfirmTitle}
        body={
          lesson
            ? text.hideLessonConfirmBody(lesson.title)
            : text.hideBlockConfirmBody(block?.title ?? '')
        }
        confirmLabel={text.hideConfirm}
        cancelLabel={text.cancel}
        onCancel={close}
        onConfirm={() => {
          if (!asking) return;
          close();
          void course.setStatus(asking.kind, asking.id, 'hidden');
        }}
      >
        {/* Quien la esconde porque el video salió mal no sabe que lo puede cambiar sin quitársela a nadie */}
        {lesson && lesson.hasVideo !== false && !lacksMaterial(lesson) ? (
          <p className="m-0 text-sm text-fg-muted">{text.hideLessonInstead}</p>
        ) : null}
      </ConfirmDialog>
      <BareLessonAsk
        open={what === 'send' && lesson !== undefined}
        title={lesson?.title ?? ''}
        sends={course.needsApproval && lesson?.status === 'draft'}
        onWay={lesson !== undefined && (lesson.videoPending === true || busyLessons.has(lesson.id))}
        onCancel={close}
        onConfirm={() => {
          if (!asking) return;
          close();
          void course.setStatus(asking.kind, asking.id, 'published');
        }}
      />
      <ConfirmDialog
        open={what === 'delete'}
        danger
        title={item?.status === 'pending' ? text.deletePendingTitle : text.deleteConfirmTitle}
        body={text.deleteConfirmBody(item?.title ?? '')}
        confirmLabel={text.deleteConfirm}
        cancelLabel={text.cancel}
        busy={working || course.busy}
        onCancel={close}
        onConfirm={() => void remove()}
      >
        {error ? (
          <p role="alert" className="m-0 text-sm text-danger">
            {error}
          </p>
        ) : null}
      </ConfirmDialog>
      {what === 'archive' &&
      lesson &&
      (lesson.status === 'published' || lesson.status === 'hidden') ? (
        <LessonRemoveDialog
          key={lesson.id}
          api={api}
          lessonId={lesson.id}
          title={lesson.title}
          status={lesson.status}
          onDelete={() => course.remove('lesson', lesson.id)}
          onHidden={course.reload}
          onClose={close}
        />
      ) : null}
      <Dialog
        open={what === 'move'}
        onClose={close}
        title={copy.title(item?.title ?? '')}
        closeLabel={copy.close}
      >
        {block && lesson ? (
          <LessonMove
            tree={tree}
            block={block}
            lesson={lesson}
            units={units}
            course={course}
            editorBusy={busyLessons.has(lesson.id)}
            onPlace={(to) => onPlace('lesson', lesson.id, to)}
            onClose={close}
          />
        ) : block ? (
          <MovePanel
            label={copy.blockGroup(block.title)}
            positionLabel={copy.blockPosition}
            index={tree.blocks.indexOf(block)}
            count={tree.blocks.length}
            busy={course.busy}
            onPosition={(to) => onPlace('block', block.id, to)}
            onClose={close}
          />
        ) : null}
      </Dialog>
      <UnitQuizzesDrawer
        api={api}
        unit={what === 'quizzes' && block ? block : null}
        onClose={close}
      />
    </>
  );
}

function LessonMove({
  tree,
  block,
  lesson,
  units,
  course,
  editorBusy,
  onPlace,
  onClose,
}: {
  tree: SubjectTree;
  block: TreeBlock;
  lesson: TreeLesson;
  units: readonly MoveUnit[];
  course: CourseActions;
  /** Con algo a medias en su editor no cambia de unidad, porque se volvería a montar */
  editorBusy: boolean;
  onPlace: (to: number) => Promise<string | null>;
  onClose: () => void;
}) {
  const free = freeToMove(lesson, course.needsApproval);
  // Solo el administrador mueve lo que ya ven los alumnos, y solo entonces hay algo que confirmar
  const sample: MoveConfirm | null = course.needsApproval
    ? null
    : moveConfirmOf(tree, [lesson.id], { id: '', title: '' });
  return (
    <MovePanel
      label={copy.lessonGroup(lesson.title)}
      positionLabel={copy.lessonPosition}
      index={block.lessons.indexOf(lesson)}
      count={block.lessons.length}
      units={free && !editorBusy ? units : undefined}
      unitId={block.id}
      unitNote={
        units.length < 2
          ? undefined
          : !free
            ? copy.publishedNote
            : editorBusy
              ? copy.busyNote
              : undefined
      }
      busy={course.busy}
      confirmUnit={sample ? (unit) => moveConfirmOf(tree, [lesson.id], unit) ?? sample : undefined}
      onPosition={onPlace}
      onUnit={(unitId) => course.moveLesson(lesson.id, unitId)}
      onClose={onClose}
    />
  );
}
