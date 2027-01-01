// Accesos a mano (D2), dentro de la ficha de una persona, como en la lámina 4 de Ricardo. Muestra sus accesos con su origen y
// su estado, y los quita con motivo. Quitar es marcar, nunca borrar. Dar uno se hace en un cajón (GiveAccess.tsx). Cada
// acción queda en la bitácora con quién y cuándo. Solo lo ve el admin
import { KeyRound } from 'lucide-react';
import { useState } from 'react';
import type { CourseAdminApi } from '@/data/admin/courses/api';
import type { AdminAccess } from '@/data/admin/courses/courseAdminApi';
import type { PeopleResult } from '@/data/admin/people/peopleApi';
import { peopleLaneText } from '@/i18n/lanes/people';
import { Badge } from '@/ui/components/badge';
import { Button } from '@/ui/components/button';
import { ResultTable } from '@/ui/components/result-table';
import { TextField } from '@/ui/components/field';
import { LoadingState } from '@/ui/states/states';
import { ActionNote, ConfirmPanel, FailureNotice } from './CourseAdminShared';
import {
  failureOf,
  failureText,
  text,
  useActionNote,
  useCourseAdminLoad,
} from './courseAdminState';
import { showDay } from './courseAdminDates';
import { GiveAccessDrawer, type Student } from './GiveAccess';
import { failureText as peopleFailureText } from './people/failureText';

const copy = text.access;
const sanctionCopy = peopleLaneText.sanction.revoke;

const STATE_TONE = {
  active: 'success',
  upcoming: 'warning',
  expired: 'neutral',
  revoked: 'danger',
} as const;

const nameOf = (student: Student) => student.alias ?? copy.noAlias;

function whatOf(grant: AdminAccess): string {
  if (grant.scope === 'tools') return copy.allTools;
  if (grant.scope === 'all_courses') return copy.allCourses;
  if (grant.scope === 'ai') return text.scopes.ai;
  return `${text.scopes[grant.scope]} ${grant.title ?? ''}`.trim();
}

/** Los accesos de una persona, con su origen y su estado, y el botón para darle uno */
export function StudentAccess({
  api,
  student,
  onChanged,
  sanctionRevoke,
}: {
  api: CourseAdminApi;
  student: Student;
  /** Se dio o se quitó un acceso, para que la bitácora de la persona se vuelva a leer */
  onChanged?: () => void;
  /**
   * Quita un acceso que viene de una compra sin devolver el dinero (admin_revoke_purchased_access). Solo llega desde la
   * ficha de un alumno y con el ajuste sanction_policy prendido. Sin ella, un acceso de compra solo se quita con una
   * devolución, como siempre
   */
  sanctionRevoke?: (grantId: string, reason: string) => Promise<PeopleResult<boolean>>;
}) {
  const { state, reload: reloadList } = useCourseAdminLoad(
    () => api.listUserAccess(student.userId),
    student.userId,
  );
  const reload = () => {
    reloadList();
    onChanged?.();
  };
  const [revoking, setRevoking] = useState<AdminAccess | null>(null);
  /** El acceso de compra que se va a quitar por sanción. Lleva su propia confirmación, con otro aviso */
  const [sanctioning, setSanctioning] = useState<AdminAccess | null>(null);
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [giving, setGiving] = useState(false);
  const { note, setNote } = useActionNote();

  const revoke = async () => {
    if (!revoking) return;
    const clean = reason.trim();
    if (clean.length < 3 || clean.length > 300) {
      setReasonError(copy.revokeReasonNeeded);
      return;
    }
    setBusy(true);
    const result = await api.revokeAccess(revoking.id, clean);
    setBusy(false);
    if (!result.ok) {
      setNote({ kind: 'error', text: failureText(failureOf(result)) });
      return;
    }
    setNote({ kind: 'ok', text: result.value ? copy.revoked : copy.revokeAlready });
    setRevoking(null);
    setReason('');
    setReasonError(null);
    reload();
  };

  const sanction = async () => {
    if (!sanctioning || !sanctionRevoke) return;
    const clean = reason.trim();
    if (clean.length < 3 || clean.length > 300) {
      setReasonError(sanctionCopy.reasonNeeded);
      return;
    }
    setBusy(true);
    const result = await sanctionRevoke(sanctioning.id, clean);
    setBusy(false);
    if (!result.ok) {
      setNote({ kind: 'error', text: peopleFailureText(result.reason) });
      return;
    }
    setNote({ kind: 'ok', text: result.value ? sanctionCopy.done : sanctionCopy.already });
    setSanctioning(null);
    setReason('');
    setReasonError(null);
    reload();
  };

  return (
    <>
      <section aria-label={copy.grantsTitle} className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <p className="text-sm text-fg-muted tabular-nums">
            {state.status === 'ready'
              ? state.value.length === 0
                ? copy.grantsEmpty
                : copy.grantsCount(state.value.length)
              : ''}
          </p>
          <Button
            variant="secondary"
            size="sm"
            className="pointer-coarse:min-h-touch"
            aria-haspopup="dialog"
            onClick={() => {
              setNote(null);
              setGiving(true);
            }}
          >
            <KeyRound aria-hidden className="size-4" />
            {copy.giveTitle}
          </Button>
        </div>
        <ActionNote note={note} />
        {state.status === 'loading' ? <LoadingState /> : null}
        {state.status === 'failed' ? (
          <FailureNotice failure={state.failure} onRetry={reloadList} />
        ) : null}
        {state.status === 'ready' && state.value.length > 0 ? (
          <ResultTable
            flat
            caption={copy.grantsTitle}
            rows={state.value}
            rowKey={(grant) => grant.id}
            columns={[
              { id: 'what', header: copy.colWhat, title: true, cell: whatOf },
              { id: 'source', header: copy.colSource, cell: (grant) => text.sources[grant.source] },
              {
                id: 'state',
                header: copy.colState,
                cell: (grant) => (
                  <>
                    <Badge variant={STATE_TONE[grant.state]}>
                      {text.accessStates[grant.state]}
                    </Badge>
                    {grant.revokedAt ? (
                      <p className="mt-1 text-xs text-fg-muted">
                        {copy.revokedOn(showDay(grant.revokedAt), null)}
                      </p>
                    ) : null}
                  </>
                ),
              },
              {
                id: 'ends',
                header: copy.colEnds,
                className: 'whitespace-nowrap',
                cell: (grant) => showDay(grant.endsAt),
              },
              // Sin ninguna nota, la columna solo quita lugar
              ...(state.value.some((grant) => grant.note)
                ? [
                    {
                      id: 'note',
                      header: copy.colNote,
                      className: 'text-fg-muted',
                      cell: (grant: AdminAccess) => grant.note ?? '',
                    },
                  ]
                : []),
              {
                id: 'actions',
                header: copy.colActions,
                actions: true,
                cell: (grant) =>
                  grant.source === 'purchase' ? (
                    <>
                      <p className="text-xs text-fg-muted">{copy.revokeByRefund}</p>
                      {sanctionRevoke &&
                      (grant.state === 'active' || grant.state === 'upcoming') ? (
                        <Button
                          variant="secondary"
                          size="sm"
                          className="mt-1"
                          aria-label={sanctionCopy.buttonFor(whatOf(grant))}
                          onClick={() => {
                            setRevoking(null);
                            setSanctioning(grant);
                            setReason('');
                            setReasonError(null);
                          }}
                        >
                          {sanctionCopy.button}
                        </Button>
                      ) : null}
                    </>
                  ) : grant.state === 'active' || grant.state === 'upcoming' ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      aria-label={copy.revokeFor(whatOf(grant))}
                      onClick={() => {
                        setSanctioning(null);
                        setRevoking(grant);
                        setReason('');
                        setReasonError(null);
                      }}
                    >
                      {copy.revoke}
                    </Button>
                  ) : null,
              },
            ]}
          />
        ) : null}
        {revoking ? (
          <ConfirmPanel
            title={copy.revokeConfirmTitle}
            body={copy.revokeConfirmBody(whatOf(revoking), nameOf(student))}
            confirmLabel={copy.revokeConfirm}
            busy={busy}
            onConfirm={() => void revoke()}
            onCancel={() => {
              setRevoking(null);
            }}
          >
            <TextField
              label={copy.revokeReasonLabel}
              hint={copy.revokeReasonHint}
              value={reason}
              maxLength={300}
              error={reasonError}
              onChange={(event) => {
                setReason(event.target.value);
              }}
            />
          </ConfirmPanel>
        ) : null}
        {sanctioning ? (
          <ConfirmPanel
            title={sanctionCopy.title}
            body={sanctionCopy.body(whatOf(sanctioning), nameOf(student))}
            confirmLabel={sanctionCopy.confirm}
            busy={busy}
            onConfirm={() => void sanction()}
            onCancel={() => {
              setSanctioning(null);
            }}
          >
            <TextField
              label={sanctionCopy.reasonLabel}
              hint={sanctionCopy.reasonHint}
              value={reason}
              maxLength={300}
              error={reasonError}
              onChange={(event) => {
                setReason(event.target.value);
              }}
            />
          </ConfirmPanel>
        ) : null}
      </section>
      {giving ? (
        <GiveAccessDrawer
          api={api}
          student={student}
          onClose={() => {
            setGiving(false);
          }}
          onGiven={(done) => {
            setNote(done);
            reload();
          }}
        />
      ) : null}
    </>
  );
}
