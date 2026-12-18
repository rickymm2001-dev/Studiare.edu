// Accesos a mano (D2), dentro de la ficha de una persona, como en la lámina 4 de Ricardo. Muestra sus accesos con su origen y
// su estado, da un acceso a un curso, una unidad, una clase, las herramientas o todos los cursos con fecha de fin, y lo quita
// con motivo. Quitar es marcar, nunca borrar. Cada acción queda en la bitácora con quién y cuándo. Solo lo ve el admin
import { useState, type SyntheticEvent } from 'react';
import type { CourseAdminApi } from '@/data/admin/courses/api';
import type { AdminAccess, StudentHit } from '@/data/admin/courses/courseAdminApi';
import type { PeopleResult } from '@/data/admin/people/peopleApi';
import { peopleLaneText } from '@/i18n/lanes/people';
import { Button } from '@/ui/components/button';
import { ResultTable } from '@/ui/components/result-table';
import { SelectField, TextField } from '@/ui/components/field';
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
import { CourseTargetPicker, type CourseTarget } from './CourseTargetPicker';
import { failureText as peopleFailureText } from './people/failureText';
import { statusTone } from './tableStyles';

const copy = text.access;
const sanctionCopy = peopleLaneText.sanction.revoke;

const STATE_TONE = {
  active: statusTone.ok,
  upcoming: statusTone.warn,
  expired: statusTone.off,
  revoked: statusTone.bad,
} as const;

/** Lo primero que se elige. Con el curso se decide después si es entero, una unidad o una clase */
const SCOPES = ['course', 'tools', 'all_courses'] as const;
type Scope = (typeof SCOPES)[number];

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
                    <span className={STATE_TONE[grant.state]}>
                      {text.accessStates[grant.state]}
                    </span>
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
  const [scope, setScope] = useState<Scope>('course');
  const [target, setTarget] = useState<CourseTarget | null>(null);
  const [date, setDate] = useState(usualEnd);
  const [note, setNoteText] = useState('');
  const [errors, setErrors] = useState<{ target?: string; date?: string }>({});
  const [busy, setBusy] = useState(false);

  const submit = async (event: SyntheticEvent) => {
    event.preventDefault();
    const nextErrors: { target?: string; date?: string } = {};
    if (scope === 'course' && !target) nextErrors.target = copy.targetNeeded;
    const endsAt = endOfDayIso(date);
    if (!endsAt || !isAllowedEnd(endsAt)) nextErrors.date = copy.endsNeeded;
    setErrors(nextErrors);
    if (nextErrors.target || nextErrors.date || !endsAt) return;
    setBusy(true);
    const result = await api.giveAccess({
      userId: student.userId,
      scope: scope === 'course' ? (target?.kind ?? 'subject') : scope,
      targetId: scope === 'course' ? (target?.id ?? null) : null,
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
    <section aria-label={copy.giveTitle} className="flex flex-col gap-3 pt-2">
      <h5 className="text-xl font-semibold text-fg">{copy.giveTitle}</h5>
      {/* Dos renglones en la computadora, como en la lámina. Qué se abre, el curso y la fecha, y abajo la nota y el botón */}
      <form
        noValidate
        onSubmit={(event) => void submit(event)}
        className="grid items-start gap-x-5 gap-y-4 lg:grid-cols-[12.75rem_minmax(0,1fr)_12.75rem]"
      >
        <SelectField
          label={copy.scopeLabel}
          value={scope}
          options={SCOPES.map((value) => ({ value, label: copy.scopeOptions[value] }))}
          onChange={(event) => {
            setScope(SCOPES.find((value) => value === event.target.value) ?? 'course');
            setTarget(null);
          }}
        />
        {scope === 'course' ? (
          <CourseTargetPicker api={api} onChange={setTarget} error={errors.target ?? null} />
        ) : (
          <span className="hidden lg:block" />
        )}
        <TextField
          label={copy.endsLabel}
          hint={date === usualEnd() ? copy.endsUsual : copy.endsHint}
          type="date"
          value={date}
          error={errors.date ?? null}
          onChange={(event) => {
            setDate(event.target.value);
          }}
        />
        <TextField
          className="lg:col-span-2"
          label={copy.noteLabel}
          placeholder={copy.noteHint}
          maxLength={500}
          autoComplete="off"
          value={note}
          onChange={(event) => {
            setNoteText(event.target.value);
          }}
        />
        <Button type="submit" disabled={busy} className="lg:mt-6">
          {busy ? copy.giving : copy.giveButton}
        </Button>
      </form>
    </section>
  );
}
