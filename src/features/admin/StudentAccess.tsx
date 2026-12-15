// Accesos a mano (D2), dentro de la tarjeta de una persona. Muestra sus accesos con su origen y su estado, da un acceso a
// una clase, una unidad, un curso, las herramientas o todos los cursos con fecha de fin, y lo quita con motivo. Quitar es
// marcar, nunca borrar. Cada acción queda en la bitácora con quién y cuándo. Los datos del alumno solo los ve el admin
import { useState, type SyntheticEvent } from 'react';
import type { CourseAdminApi } from '@/data/admin/courses/api';
import type { AdminAccess, StudentHit } from '@/data/admin/courses/courseAdminApi';
import { ACCESS_SCOPES, type AccessScope } from '@/data/admin/courses/schemas';
import { Badge } from '@/ui/components/badge';
import { Button } from '@/ui/components/button';
import { ResultTable } from '@/ui/components/result-table';
import { SelectField, TextAreaField, TextField } from '@/ui/components/field';
import { LoadingState } from '@/ui/states/states';
import { ActionNote, ConfirmPanel, FailureNotice } from './CourseAdminShared';
import {
  failureOf,
  failureText,
  text,
  useActionNote,
  useCourseAdminLoad,
} from './courseAdminState';
import { endOfDayIso, isAllowedEnd, showDay, usualEnd } from './courseAdminDates';
import { CourseTargetPicker, type TargetKind } from './CourseTargetPicker';

const copy = text.access;

const STATE_VARIANT = {
  active: 'success',
  upcoming: 'info',
  expired: 'neutral',
  revoked: 'danger',
} as const;

/** De la persona solo hace falta su cuenta y cómo se llama */
type Student = Pick<StudentHit, 'userId' | 'alias'>;

const nameOf = (student: Student) => student.alias ?? copy.noAlias;

function whatOf(grant: AdminAccess): string {
  if (grant.scope === 'tools') return copy.allTools;
  if (grant.scope === 'all_courses') return copy.allCourses;
  if (grant.scope === 'ai') return text.scopes.ai;
  return `${text.scopes[grant.scope]} ${grant.title ?? ''}`.trim();
}

/** Los accesos de una persona, con su origen y su estado, y el formulario para darle uno */
export function StudentAccess({
  api,
  student,
  onChanged,
}: {
  api: CourseAdminApi;
  student: Student;
  /** Se dio o se quitó un acceso, para que la bitácora de la persona se vuelva a leer */
  onChanged?: () => void;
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
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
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

  return (
    <>
      <section aria-label={copy.grantsTitle} className="flex flex-col gap-3">
        <ActionNote note={note} />
        {state.status === 'loading' ? <LoadingState /> : null}
        {state.status === 'failed' ? (
          <FailureNotice failure={state.failure} onRetry={reloadList} />
        ) : null}
        {state.status === 'ready' && state.value.length === 0 ? (
          <p className="text-sm text-fg-muted">{copy.grantsEmpty}</p>
        ) : null}
        {state.status === 'ready' && state.value.length > 0 ? (
          <ResultTable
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
                    <Badge variant={STATE_VARIANT[grant.state]}>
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
              { id: 'ends', header: copy.colEnds, cell: (grant) => showDay(grant.endsAt) },
              {
                id: 'note',
                header: copy.colNote,
                className: 'text-fg-muted',
                cell: (grant) => grant.note ?? '',
              },
              {
                id: 'actions',
                header: copy.colActions,
                actions: true,
                cell: (grant) =>
                  grant.source === 'purchase' ? (
                    <p className="text-xs text-fg-muted">{copy.revokeByRefund}</p>
                  ) : grant.state === 'active' || grant.state === 'upcoming' ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      aria-label={copy.revokeFor(whatOf(grant))}
                      onClick={() => {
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
      </section>
      <GiveAccess api={api} student={student} onGiven={reload} setNote={setNote} />
    </>
  );
}

function GiveAccess({
  api,
  student,
  onGiven,
  setNote,
}: {
  api: CourseAdminApi;
  student: Student;
  onGiven: () => void;
  setNote: (note: { kind: 'ok' | 'error'; text: string }) => void;
}) {
  const [scope, setScope] = useState<AccessScope>('subject');
  const [targetId, setTargetId] = useState<string | null>(null);
  const [date, setDate] = useState(usualEnd);
  const [note, setNoteText] = useState('');
  const [errors, setErrors] = useState<{ target?: string; date?: string }>({});
  const [busy, setBusy] = useState(false);
  const kind: TargetKind | null =
    scope === 'lesson' || scope === 'block' || scope === 'subject' ? scope : null;

  const submit = async (event: SyntheticEvent) => {
    event.preventDefault();
    const nextErrors: { target?: string; date?: string } = {};
    if (kind && !targetId) nextErrors.target = copy.targetNeeded;
    const endsAt = endOfDayIso(date);
    if (!endsAt || !isAllowedEnd(endsAt)) nextErrors.date = copy.endsNeeded;
    setErrors(nextErrors);
    if (nextErrors.target || nextErrors.date || !endsAt) return;
    setBusy(true);
    const result = await api.giveAccess({
      userId: student.userId,
      scope,
      targetId: kind ? targetId : null,
      endsAt,
      note,
    });
    setBusy(false);
    if (!result.ok) {
      setNote({ kind: 'error', text: failureText(failureOf(result)) });
      return;
    }
    setNote({ kind: 'ok', text: copy.given });
    setNoteText('');
    setDate(usualEnd());
    onGiven();
  };

  return (
    <section aria-label={copy.giveTitle} className="flex flex-col gap-3 border-t border-line pt-4">
      <p className="font-semibold">{copy.giveTitle}</p>
      <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-3">
        <SelectField
          label={copy.scopeLabel}
          value={scope}
          options={ACCESS_SCOPES.map((value) => ({ value, label: text.scopes[value] }))}
          onChange={(event) => {
            setScope(event.target.value as AccessScope);
            setTargetId(null);
          }}
        />
        <CourseTargetPicker
          key={kind ?? 'none'}
          api={api}
          kind={kind}
          onChange={setTargetId}
          error={errors.target ?? null}
        />
        <TextField
          label={copy.endsLabel}
          hint={copy.endsHint}
          type="date"
          value={date}
          error={errors.date ?? null}
          onChange={(event) => {
            setDate(event.target.value);
          }}
        />
        <TextAreaField
          label={copy.noteLabel}
          hint={copy.noteHint}
          maxLength={500}
          value={note}
          onChange={(event) => {
            setNoteText(event.target.value);
          }}
        />
        <div>
          <Button type="submit" disabled={busy}>
            {busy ? copy.giving : copy.giveButton}
          </Button>
        </div>
      </form>
    </section>
  );
}
