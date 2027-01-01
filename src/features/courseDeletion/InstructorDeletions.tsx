// Lo que el panel del instructor dice de sus cursos por eliminar. La marca en la lista y los avisos de lo que decidió el
// administrador. Pedirlo y cancelarlo están en el menú del curso (course/CourseMenu.tsx)
import { useState } from 'react';
import type { CourseDeletionApi, DeletionNotice, MyDeletions } from '@/data/courses/deletion/types';
import { showDay } from '@/features/admin/courseAdminDates';
import { courseDeletionText } from '@/i18n/lanes/courseDeletion';
import { Badge } from '@/ui/components/badge';
import { Button } from '@/ui/components/button';
import { deletionFailureText, type DeletionState } from './useDeletions';

const copy = courseDeletionText.instructor;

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
