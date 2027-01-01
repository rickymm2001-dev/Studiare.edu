// Lo que se hace con el curso entero, en el menú de tres puntos de arriba. Su estado, borrarlo si nunca se ha publicado, y pedir
// que se elimine si ya lo ven los alumnos. Lo que lo saca de la venta o lo borra se pregunta antes. Cómo va esa petición se
// dice arriba del contenido (CourseDeletionNotice)
import { Eye, EyeOff, Send, Trash2, Undo2 } from 'lucide-react';
import { useState } from 'react';
import type { SubjectTree } from '@/data/instructor/instructorApi';
import {
  REASON_MAX,
  REASON_MIN,
  type CourseDeletionApi,
  type MyDeletions,
} from '@/data/courses/deletion/types';
import { showDay } from '@/features/admin/courseAdminDates';
import { afterMenu } from '@/features/admin/prices/afterMenu';
import { MoreButton } from '@/features/admin/prices/MoreButton';
import { deletionFailureText, type DeletionState } from '@/features/courseDeletion/useDeletions';
import { courseDeletionText } from '@/i18n/lanes/courseDeletion';
import { Button } from '@/ui/components/button';
import { ConfirmDialog } from '@/ui/components/dialog';
import { TextAreaField } from '@/ui/components/field';
import { Menu, MenuItem, MenuSeparator } from '@/ui/components/menu';
import { text } from '../instructorState';
import type { CourseActions } from './courseActions';

const copy = text.subject;
const listCopy = text.subjects;
const deletionCopy = courseDeletionText.instructor;

type Asking = 'hide' | 'publish' | 'delete' | 'request';

export function CourseMenu({
  tree,
  course,
  deletion,
  deletions,
  sendsAll,
  onDeleting,
  onSaid,
  onDeletionChanged,
}: {
  tree: SubjectTree;
  course: CourseActions;
  /**
   * El botón de arriba envía todo lo que sigue en borrador. Solo entonces enviar nada más el curso va aquí. Si no, ese botón ya es
   * el del curso y no se repite
   */
  sendsAll: boolean;
  deletion: CourseDeletionApi;
  /** null si aquí no se puede pedir que se elimine */
  deletions: MyDeletions | null;
  /** Se empieza a borrar el curso, o no se pudo. Mientras tanto salir no pregunta por cambios sin guardar */
  onDeleting: (now: boolean) => void;
  onSaid: (said: string) => void;
  onDeletionChanged: () => void;
}) {
  const [asking, setAsking] = useState<Asking | null>(null);
  const [reason, setReason] = useState('');
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { id, title, status } = tree;
  const { needsApproval, busy } = course;
  const removed = deletions?.removed.some((one) => one.subjectId === id) ?? false;
  const requested = deletions?.pending.some((one) => one.subjectId === id) ?? false;
  const unpublished = status === 'draft' || status === 'pending';
  const canRequest = deletions !== null && !removed && !requested && !unpublished;
  // Eliminado, su estado solo cambia cuando un administrador lo restaura
  if (removed && !unpublished) return null;

  const ask = (what: Asking) => {
    afterMenu(() => {
      setError(null);
      setAsking(what);
    });
  };
  const close = () => {
    setAsking(null);
    setError(null);
  };
  /** Corre algo que si falla se dice en el diálogo, que se queda abierto */
  const run = async (action: () => Promise<string | null>) => {
    setWorking(true);
    setError(null);
    const message = await action();
    setWorking(false);
    setError(message);
    return message === null;
  };
  const problem = error ? (
    <p role="alert" className="m-0 text-sm text-danger">
      {error}
    </p>
  ) : null;

  return (
    <>
      <Menu
        trigger={
          <MoreButton
            label={listCopy.menuFor(title)}
            busy={busy}
            className="sm:size-10 pointer-coarse:size-touch"
          />
        }
      >
        {removed ? null : status === 'published' ? (
          <MenuItem
            onSelect={() => {
              ask('hide');
            }}
          >
            <EyeOff aria-hidden />
            {text.hide}
          </MenuItem>
        ) : status === 'hidden' ? (
          <MenuItem
            onSelect={() => {
              ask('publish');
            }}
          >
            <Eye aria-hidden />
            {listCopy.publishAgain}
          </MenuItem>
        ) : status === 'pending' && needsApproval ? (
          <MenuItem
            onSelect={() => {
              course.withdraw('subject', id);
            }}
          >
            <Undo2 aria-hidden />
            {text.withdrawNoun(copy.noun)}
          </MenuItem>
        ) : sendsAll ? (
          <MenuItem
            onSelect={() => {
              void course.setStatus('subject', id, 'published');
            }}
          >
            <Send aria-hidden />
            <span className="flex flex-col">
              {text.sendOne.subjectOnly}{' '}
              <span className="text-sm font-normal text-fg-muted">
                {text.sendOne.subjectLeaves}
              </span>
            </span>
          </MenuItem>
        ) : null}
        {unpublished ? (
          <>
            {!removed && (sendsAll || (status === 'pending' && needsApproval)) ? (
              <MenuSeparator />
            ) : null}
            <MenuItem
              danger
              onSelect={() => {
                ask('delete');
              }}
            >
              <Trash2 aria-hidden />
              {`${text.delete} ${copy.noun}`}
            </MenuItem>
          </>
        ) : canRequest ? (
          <>
            <MenuSeparator />
            <MenuItem
              danger
              onSelect={() => {
                ask('request');
              }}
            >
              <Trash2 aria-hidden />
              {deletionCopy.button}
            </MenuItem>
          </>
        ) : null}
      </Menu>
      <ConfirmDialog
        open={asking === 'hide' || asking === 'publish'}
        danger={asking === 'hide'}
        title={asking === 'publish' ? listCopy.publishTitle(title) : text.hideConfirmTitle}
        body={asking === 'publish' ? listCopy.publishBody : text.hideConfirmBody(title)}
        confirmLabel={asking === 'publish' ? listCopy.publishConfirm : text.hideConfirm}
        cancelLabel={text.cancel}
        onCancel={close}
        onConfirm={() => {
          const next = asking === 'publish' ? 'published' : 'hidden';
          close();
          void course.setStatus('subject', id, next);
        }}
      />
      <ConfirmDialog
        open={asking === 'delete'}
        danger
        title={status === 'pending' ? text.deletePendingTitle : text.deleteConfirmTitle}
        body={text.deleteConfirmBody(title)}
        confirmLabel={text.deleteConfirm}
        cancelLabel={text.cancel}
        busy={working}
        onCancel={close}
        onConfirm={() => {
          onDeleting(true);
          void run(() => course.remove('subject', id)).then((good) => {
            if (!good) onDeleting(false);
          });
        }}
      >
        {problem}
      </ConfirmDialog>
      <ConfirmDialog
        open={asking === 'request'}
        danger
        title={deletionCopy.confirmTitle(title)}
        body={deletionCopy.confirmBody}
        confirmLabel={working ? deletionCopy.working : deletionCopy.confirm}
        cancelLabel={courseDeletionText.cancel}
        busy={working}
        onCancel={close}
        onConfirm={() => {
          if (reason.trim().length < REASON_MIN) {
            setError(courseDeletionText.hints.reason_required ?? null);
            return;
          }
          void run(async () => {
            const result = await deletion.request(id, reason);
            return result.ok ? null : deletionFailureText(result);
          }).then((good) => {
            if (!good) return;
            setReason('');
            close();
            onSaid(deletionCopy.sent);
            onDeletionChanged();
          });
        }}
      >
        <TextAreaField
          label={courseDeletionText.reasonLabel}
          hint={deletionCopy.reasonHint}
          value={reason}
          maxLength={REASON_MAX}
          error={error}
          onChange={(event) => {
            setReason(event.target.value);
            setError(null);
          }}
        />
      </ConfirmDialog>
    </>
  );
}

/** En qué va la petición de eliminar el curso, arriba de su contenido. Sin petición no pinta nada */
export function CourseDeletionNotice({
  state,
  subjectId,
  busy,
  onWithdraw,
  onRetry,
}: {
  state: DeletionState<MyDeletions>;
  subjectId: string;
  busy: boolean;
  onWithdraw: (requestId: string) => void;
  onRetry: () => void;
}) {
  if (state.status === 'off' || state.status === 'loading') return null;
  if (state.status === 'failed')
    return (
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg bg-danger-soft px-4 py-2">
        <p role="alert" className="m-0 min-w-0 flex-1 basis-60 text-sm text-danger">
          {state.message}
        </p>
        <Button variant="light" size="sm" onClick={onRetry}>
          {courseDeletionText.retry}
        </Button>
      </div>
    );
  const pending = state.value.pending.find((one) => one.subjectId === subjectId);
  if (state.value.removed.some((one) => one.subjectId === subjectId))
    return (
      <section
        aria-label={deletionCopy.removedTitle}
        className="flex flex-col gap-1 rounded-lg bg-primary-soft p-4 sm:px-5"
      >
        <h2 className="m-0 text-base font-bold text-heading">{deletionCopy.removedTitle}</h2>
        <p className="m-0 max-w-reading text-sm text-fg">{deletionCopy.removedBody}</p>
      </section>
    );
  if (!pending) return null;
  return (
    <section
      aria-label={deletionCopy.pendingTitle}
      className="flex flex-wrap items-center gap-x-6 gap-y-3 rounded-lg bg-primary-soft p-4 sm:px-5"
    >
      <div className="flex min-w-0 flex-1 basis-72 flex-col gap-1">
        <h2 className="m-0 text-base font-bold text-heading">{deletionCopy.pendingTitle}</h2>
        <p className="m-0 text-sm text-fg">
          {deletionCopy.pendingBody(showDay(pending.createdAt))}
        </p>
        <p className="m-0 text-sm break-words text-fg-muted">
          {courseDeletionText.admin.reason(pending.reason)}
        </p>
      </div>
      <Button
        variant="light"
        disabled={busy}
        onClick={() => {
          onWithdraw(pending.id);
        }}
      >
        {deletionCopy.withdraw}
      </Button>
    </section>
  );
}
