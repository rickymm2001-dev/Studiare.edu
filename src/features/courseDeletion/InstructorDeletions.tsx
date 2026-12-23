// Eliminar un curso desde el panel del instructor. Pedirlo con un motivo, ver que está en espera y cancelarlo, y los avisos
// de lo que decidió el administrador
import { useState, type ReactNode } from 'react';
import {
  REASON_MAX,
  REASON_MIN,
  type CourseDeletionApi,
  type DeletionNotice,
  type DeletionResult,
  type MyDeletions,
  type SubjectStatus,
} from '@/data/courses/deletion/types';
import { ActionNote, ConfirmPanel } from '@/features/admin/CourseAdminShared';
import { showDay } from '@/features/admin/courseAdminDates';
import { courseDeletionText } from '@/i18n/lanes/courseDeletion';
import { Badge } from '@/ui/components/badge';
import { Button } from '@/ui/components/button';
import { TextAreaField } from '@/ui/components/field';
import { deletionFailureText, type DeletionState } from './useDeletions';

const copy = courseDeletionText.instructor;
type Note = { kind: 'ok' | 'error'; text: string } | null;

/** La marca de un curso en la lista. Nada si no hay solicitud ni está eliminado */
export function DeletionBadge({
  state,
  subjectId,
}: {
  state: DeletionState<MyDeletions>;
  subjectId: string;
}) {
  if (state.status !== 'ready') return null;
  if (state.value.removed.some((one) => one.subjectId === subjectId))
    return (
      <Badge variant="danger" className="mt-1 self-start">
        {copy.badgeRemoved}
      </Badge>
    );
  return state.value.pending.some((one) => one.subjectId === subjectId) ? (
    <Badge variant="info" className="mt-1 self-start">
      {copy.badgePending}
    </Badge>
  ) : null;
}

/** Lo que decidió el administrador, hasta que el instructor lo marca como leído */
export function DeletionNotices({
  api,
  state,
  reload,
}: {
  api: CourseDeletionApi;
  state: DeletionState<MyDeletions>;
  reload: () => void;
}) {
  if (state.status !== 'ready' || state.value.notices.length === 0) return null;
  return (
    <ul aria-label={copy.noticesLabel} className="m-0 flex list-none flex-col gap-3 p-0">
      {state.value.notices.map((notice) => (
        <NoticeItem key={notice.id} api={api} notice={notice} reload={reload} />
      ))}
    </ul>
  );
}

function NoticeItem({
  api,
  notice,
  reload,
}: {
  api: CourseDeletionApi;
  notice: DeletionNotice;
  reload: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dismiss = async () => {
    setBusy(true);
    setError(null);
    const result = await api.dismissNotice(notice.id);
    setBusy(false);
    if (result.ok) reload();
    else setError(deletionFailureText(result));
  };
  return (
    <li className="flex flex-col items-start gap-2 rounded-lg border-[1.5px] border-line-strong bg-panel p-4">
      <p className="font-semibold">{copy.notice[notice.outcome](notice.title)}</p>
      {notice.note ? <p className="text-sm break-words">{copy.noticeNote(notice.note)}</p> : null}
      <p className="text-sm text-fg-muted">{showDay(notice.createdAt)}</p>
      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}
      <Button
        variant="secondary"
        size="sm"
        disabled={busy}
        aria-label={copy.dismissFor(notice.title)}
        onClick={() => void dismiss()}
      >
        {copy.dismiss}
      </Button>
    </li>
  );
}

/**
 * El apartado de la página de un curso. Lo que nunca se ha publicado ya tiene su botón de borrar, así que ahí no sale,
 * salvo que ya haya una solicitud o esté eliminado
 */
export function CourseDeletionSection({
  api,
  state,
  reload,
  subjectId,
  title,
  status,
}: {
  api: CourseDeletionApi;
  state: DeletionState<MyDeletions>;
  reload: () => void;
  subjectId: string;
  title: string;
  status: SubjectStatus;
}) {
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<Note>(null);

  if (state.status === 'off' || state.status === 'loading') return null;
  if (state.status === 'failed') {
    return (
      <Section>
        <p role="alert" className="text-sm text-danger">
          {state.message}
        </p>
        <Button variant="secondary" size="sm" onClick={reload}>
          {courseDeletionText.retry}
        </Button>
      </Section>
    );
  }
  if (state.value.removed.some((one) => one.subjectId === subjectId)) {
    return (
      <Section title={copy.removedTitle}>
        <p className="text-sm text-fg-muted">{copy.removedBody}</p>
      </Section>
    );
  }
  const pending = state.value.pending.find((one) => one.subjectId === subjectId);
  if (!pending && (status === 'draft' || status === 'pending')) return null;

  const act = async (action: () => Promise<DeletionResult<unknown>>, said: string) => {
    setBusy(true);
    setError(null);
    setNote(null);
    const result = await action();
    setBusy(false);
    if (!result.ok) return deletionFailureText(result);
    setNote({ kind: 'ok', text: said });
    reload();
    return null;
  };

  return (
    <Section title={pending ? copy.pendingTitle : copy.title}>
      <ActionNote note={note} />
      {pending ? (
        <>
          <p className="text-sm text-fg-muted">{copy.pendingBody(showDay(pending.createdAt))}</p>
          <p className="text-sm break-words">{courseDeletionText.admin.reason(pending.reason)}</p>
          <Button
            variant="secondary"
            size="sm"
            disabled={busy}
            onClick={() => {
              void act(() => api.cancel(pending.id), copy.withdrawn).then((message) => {
                if (message !== null) setNote({ kind: 'error', text: message });
              });
            }}
          >
            {copy.withdraw}
          </Button>
        </>
      ) : asking ? (
        <ConfirmPanel
          title={copy.confirmTitle(title)}
          body={copy.confirmBody}
          confirmLabel={busy ? copy.working : copy.confirm}
          busy={busy}
          confirmDisabled={reason.trim().length < REASON_MIN}
          error={error}
          onCancel={() => {
            setAsking(false);
            setError(null);
          }}
          onConfirm={() => {
            void act(() => api.request(subjectId, reason), copy.sent).then((message) => {
              if (message === null) {
                setAsking(false);
                setReason('');
              } else setError(message);
            });
          }}
        >
          <TextAreaField
            label={courseDeletionText.reasonLabel}
            hint={copy.reasonHint}
            value={reason}
            maxLength={REASON_MAX}
            onChange={(event) => {
              setReason(event.target.value);
            }}
          />
        </ConfirmPanel>
      ) : (
        <>
          <p className="text-sm text-fg-muted">{copy.intro}</p>
          <Button
            variant="danger"
            size="sm"
            onClick={() => {
              setNote(null);
              setAsking(true);
            }}
          >
            {copy.button}
          </Button>
        </>
      )}
    </Section>
  );
}

function Section({ title = copy.title, children }: { title?: string; children: ReactNode }) {
  return (
    <section
      aria-label={title}
      className="flex flex-col items-start gap-3 border-t border-line pt-4"
    >
      <h2 className="text-lg font-bold text-heading">{title}</h2>
      {children}
    </section>
  );
}
