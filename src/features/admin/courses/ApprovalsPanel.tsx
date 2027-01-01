// Por aprobar, una pestaña de Cursos. Lo que espera un sí en todos los cursos, con el aviso de lo último que se hizo. Ponerle
// precio a una clase abre Precios en su curso, con la casilla lista
import { useSearchParams } from 'react-router';
import { DeletionsFailed } from '@/features/courseDeletion/AdminDeletions';
import { LoadingState } from '@/ui/states/states';
import { ActionNote, FailureNotice } from '../CourseAdminShared';
import { ApprovalQueue } from './ApprovalQueue';
import { useDesk } from './courseDesk';
import { queuePlaceOf, withQueuePlace } from './queueAddress';

export function ApprovalsPanel() {
  const desk = useDesk();
  const [params, setParams] = useSearchParams();
  if (desk.failed)
    return <FailureNotice failure={desk.failed.failure} onRetry={desk.failed.retry} />;
  if (!desk.ready) return <LoadingState />;
  return (
    <div className="flex flex-col gap-4">
      {/* Precios enseña el mismo aviso, así que sale solo en la pestaña que se ve */}
      <ActionNote note={queuePlaceOf(params) ? desk.note : null} />
      {desk.deletions.status === 'failed' ? (
        <DeletionsFailed message={desk.deletions.message} onRetry={desk.retryDeletions} />
      ) : null}
      <ApprovalQueue
        items={desk.queue}
        approval={desk.approval}
        deletion={desk.deletion}
        withDeletions={desk.deletions.status === 'ready'}
        onNote={desk.setNote}
        onApproved={desk.catalogChanged}
        onDeletionDone={desk.deletionDone}
        onPrice={(item) => {
          desk.open(item.subjectId, item.row.key);
          setParams((before) => withQueuePlace(before, null));
        }}
      />
    </div>
  );
}
