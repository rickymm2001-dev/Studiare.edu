// Eliminar cursos en Cursos y precios. El botón del curso elegido, con el conteo de a quién toca, el motivo y su nombre
// escrito, las solicitudes de los instructores y los cursos eliminados con Restaurar
import { useEffect, useState } from 'react';
import type {
  AdminDeletions,
  CourseDeletionApi,
  DeletionImpact,
  DeletionRequest,
  DeletionResult,
  RemovedCourse,
} from '@/data/courses/deletion/types';
import { REASON_MAX, REASON_MIN } from '@/data/courses/deletion/types';
import { ConfirmPanel, Panel } from '@/features/admin/CourseAdminShared';
import { showDate } from '@/features/admin/courseAdminDates';
import { courseDeletionText } from '@/i18n/lanes/courseDeletion';
import { Button } from '@/ui/components/button';
import { TextAreaField, TextField } from '@/ui/components/field';
import { LoadingState } from '@/ui/states/states';
import { deletionFailureText, type DeletionState } from './useDeletions';

const copy = courseDeletionText.admin;
type OnDone = (message: string) => void;

const isReason = (value: string) => value.trim().length >= REASON_MIN;
const sameName = (typed: string, title: string) =>
  typed.trim().normalize('NFC') === title.trim().normalize('NFC');

/** Corre una acción y guarda su falla para enseñarla junto a los botones */
function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (action: () => Promise<DeletionResult<unknown>>): Promise<boolean> => {
    setBusy(true);
    setError(null);
    const result = await action();
    setBusy(false);
    if (!result.ok) setError(deletionFailureText(result));
    return result.ok;
  };
  return { busy, error, setError, run };
}

/** Eliminar el curso elegido. Pide el motivo y escribir su nombre, y dice a cuántos alumnos toca antes de confirmar */
export function CourseDeleteButton({
  api,
  subjectId,
  title,
  onDone,
}: {
  api: CourseDeletionApi;
  subjectId: string;
  title: string;
  onDone: OnDone;
}) {
  const [open, setOpen] = useState(false);
  return (
    <section
      aria-label={copy.button}
      className="flex flex-col items-start gap-2 border-t border-line pt-4"
    >
      {open ? (
        <DeleteConfirm
          api={api}
          subjectId={subjectId}
          title={title}
          onCancel={() => {
            setOpen(false);
          }}
          onDone={(message) => {
            setOpen(false);
            onDone(message);
          }}
        />
      ) : (
        <>
          <Button
            variant="danger"
            size="sm"
            onClick={() => {
              setOpen(true);
            }}
          >
            {copy.button}
          </Button>
          <p className="text-sm text-fg-muted">{copy.buttonHint}</p>
        </>
      )}
    </section>
  );
}

function DeleteConfirm({
  api,
  subjectId,
  title,
  onCancel,
  onDone,
}: {
  api: CourseDeletionApi;
  subjectId: string;
  title: string;
  onCancel: () => void;
  onDone: OnDone;
}) {
  const [impact, setImpact] = useState<DeletionImpact | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [reason, setReason] = useState('');
  const [name, setName] = useState('');
  const { busy, error, run } = useAction();
  useEffect(() => {
    let stopped = false;
    void api.impact(subjectId).then((result) => {
      if (stopped) return;
      if (result.ok) setImpact(result.value);
      else setFailed(deletionFailureText(result));
    });
    return () => {
      stopped = true;
    };
  }, [api, subjectId, attempt]);
  // Sin saber a cuántos alumnos toca no se elimina
  const ready = impact !== null && isReason(reason) && sameName(name, title);
  return (
    <ConfirmPanel
      title={copy.confirmTitle(title)}
      body={copy.confirmBody}
      confirmLabel={busy ? copy.working : copy.confirm}
      busy={busy}
      confirmDisabled={!ready}
      error={error}
      onCancel={onCancel}
      onConfirm={() => {
        void run(() => api.remove(subjectId, reason)).then((good) => {
          if (good) onDone(copy.done(title));
        });
      }}
    >
      {impact ? (
        <div className="flex flex-col gap-1 text-sm">
          <p className="font-semibold">{courseDeletionText.counts(impact)}</p>
          {impact.openOrders > 0 ? <p>{copy.openWarning}</p> : null}
          {impact.hasRequest ? <p>{copy.hasRequest}</p> : null}
        </div>
      ) : failed ? (
        <Failed
          message={failed}
          onRetry={() => {
            setFailed(null);
            setAttempt((value) => value + 1);
          }}
        />
      ) : (
        <p role="status" className="text-sm text-fg-muted">
          {copy.countLoading}
        </p>
      )}
      <TextAreaField
        label={courseDeletionText.reasonLabel}
        hint={copy.reasonHint}
        value={reason}
        maxLength={REASON_MAX}
        onChange={(event) => {
          setReason(event.target.value);
        }}
      />
      <TextField
        label={copy.typeName(title)}
        value={name}
        autoComplete="off"
        onChange={(event) => {
          setName(event.target.value);
        }}
      />
    </ConfirmPanel>
  );
}

function Failed({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="flex flex-col items-start gap-2">
      <p role="alert" className="rounded-lg bg-danger-soft p-3 text-sm text-danger">
        {message}
      </p>
      <Button variant="secondary" size="sm" onClick={onRetry}>
        {courseDeletionText.retry}
      </Button>
    </div>
  );
}

interface SectionProps {
  api: CourseDeletionApi;
  state: DeletionState<AdminDeletions>;
  onRetry: () => void;
  onDone: OnDone;
}

/** Lo que piden los instructores, con a quién toca, para autorizarlo o rechazarlo con una nota */
export function DeletionRequests({ api, state, onRetry, onDone }: SectionProps) {
  if (state.status === 'off') return null;
  return (
    <Panel title={copy.requestsTitle} description={copy.requestsIntro}>
      {state.status === 'loading' ? (
        <LoadingState label={courseDeletionText.loading} />
      ) : state.status === 'failed' ? (
        <Failed message={state.message} onRetry={onRetry} />
      ) : state.value.pending.length === 0 ? (
        <p className="text-sm text-fg-muted">{copy.requestsEmpty}</p>
      ) : (
        <ul
          aria-label={copy.requestsTitle}
          className="m-0 flex list-none flex-col divide-y divide-line p-0"
        >
          {state.value.pending.map((request) => (
            <RequestItem key={request.id} api={api} request={request} onDone={onDone} />
          ))}
        </ul>
      )}
    </Panel>
  );
}

function RequestItem({
  api,
  request,
  onDone,
}: {
  api: CourseDeletionApi;
  request: DeletionRequest;
  onDone: OnDone;
}) {
  const [asking, setAsking] = useState<'approve' | 'reject' | null>(null);
  const [note, setNote] = useState('');
  const { busy, error, setError, run } = useAction();
  const { title } = request;
  const open = (kind: 'approve' | 'reject') => {
    setNote('');
    setError(null);
    setAsking(kind);
  };
  const approving = asking === 'approve';
  return (
    <li className="flex flex-col gap-2 py-3">
      <p className="font-bold">{title}</p>
      <p className="text-sm text-fg-muted">
        {copy.askedBy(request.requestedBy ?? copy.unknownPerson, showDate(request.createdAt))}
      </p>
      <p className="text-sm break-words">{copy.reason(request.reason)}</p>
      <p className="text-sm">{courseDeletionText.counts(request)}</p>
      {asking ? (
        <ConfirmPanel
          key={asking}
          tone={approving ? 'danger' : 'primary'}
          title={approving ? copy.approveTitle(title) : copy.rejectTitle(title)}
          body={approving ? copy.confirmBody : copy.rejectBody}
          confirmLabel={approving ? copy.approveConfirm : copy.rejectConfirm}
          busy={busy}
          confirmDisabled={!approving && !isReason(note)}
          error={error}
          onCancel={() => {
            setAsking(null);
          }}
          onConfirm={() => {
            let message = copy.rejected(title);
            void run(async () => {
              if (!approving) return api.reject(request.id, note);
              const result = await api.approve(request.id, note);
              if (result.ok) message = copy[result.value](title);
              return result;
            }).then((good) => {
              if (good) onDone(message);
            });
          }}
        >
          {approving && request.openOrders > 0 ? (
            <p className="text-sm">{copy.openWarning}</p>
          ) : null}
          <TextAreaField
            label={approving ? copy.approveNote : copy.rejectNote}
            value={note}
            maxLength={REASON_MAX}
            onChange={(event) => {
              setNote(event.target.value);
            }}
          />
        </ConfirmPanel>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button
            variant="danger"
            size="sm"
            aria-label={copy.approveFor(title)}
            onClick={() => {
              open('approve');
            }}
          >
            {copy.approve}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            aria-label={copy.rejectFor(title)}
            onClick={() => {
              open('reject');
            }}
          >
            {copy.reject}
          </Button>
        </div>
      )}
    </li>
  );
}

export function RemovedCourses({ api, state, onRetry, onDone }: SectionProps) {
  if (state.status === 'off') return null;
  return (
    <Panel title={copy.removedTitle} description={copy.removedIntro}>
      {state.status === 'loading' ? (
        <LoadingState label={courseDeletionText.loading} />
      ) : state.status === 'failed' ? (
        <Failed message={state.message} onRetry={onRetry} />
      ) : state.value.removed.length === 0 ? (
        <p className="text-sm text-fg-muted">{copy.removedEmpty}</p>
      ) : (
        <ul
          aria-label={copy.removedTitle}
          className="m-0 flex list-none flex-col divide-y divide-line p-0"
        >
          {state.value.removed.map((course) => (
            <RemovedItem key={course.subjectId} api={api} course={course} onDone={onDone} />
          ))}
        </ul>
      )}
    </Panel>
  );
}

function RemovedItem({
  api,
  course,
  onDone,
}: {
  api: CourseDeletionApi;
  course: RemovedCourse;
  onDone: OnDone;
}) {
  const [asking, setAsking] = useState(false);
  const { busy, error, run } = useAction();
  const { title } = course;
  return (
    <li className="flex flex-col gap-2 py-3">
      <p className="font-bold">{title}</p>
      <p className="text-sm text-fg-muted">
        {[
          copy.removedBy(course.removedBy ?? copy.unknownPerson, showDate(course.removedAt)),
          ...(course.requested ? [copy.requested] : []),
          ...(course.instructor ? [copy.instructor(course.instructor)] : []),
        ].join('. ')}
      </p>
      <p className="text-sm break-words">{copy.reason(course.reason)}</p>
      {asking ? (
        <ConfirmPanel
          tone="primary"
          title={copy.restoreTitle(title)}
          body={copy.restoreBody[course.statusBefore]}
          confirmLabel={copy.restoreConfirm}
          busy={busy}
          error={error}
          onCancel={() => {
            setAsking(false);
          }}
          onConfirm={() => {
            void run(() => api.restore(course.subjectId)).then((good) => {
              if (good) onDone(copy.restored(title));
            });
          }}
        />
      ) : (
        <Button
          variant="secondary"
          size="sm"
          className="self-start"
          aria-label={copy.restoreFor(title)}
          onClick={() => {
            setAsking(true);
          }}
        >
          {copy.restore}
        </Button>
      )}
    </li>
  );
}
