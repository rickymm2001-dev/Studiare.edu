// Accesos a mano (D2), dentro de la ficha de una persona, como en la lámina 4 de Ricardo. Muestra sus accesos con su origen y
// su estado, da un acceso a un curso, una unidad, una clase, las herramientas o todos los cursos con fecha de fin, y lo quita
// con motivo. Quitar es marcar, nunca borrar. Cada acción queda en la bitácora con quién y cuándo. Solo lo ve el admin.
// Al dar un acceso se le puede avisar por correo, con una casilla apagada de fábrica y una confirmación antes de mandar
import { useState, type SyntheticEvent } from 'react';
import type { CourseAdminApi } from '@/data/admin/courses/api';
import type { AdminAccess, GiveAccessInput, StudentHit } from '@/data/admin/courses/courseAdminApi';
import type { PeopleResult } from '@/data/admin/people/peopleApi';
import { peopleLaneText } from '@/i18n/lanes/people';
import { Button } from '@/ui/components/button';
import { ResultTable } from '@/ui/components/result-table';
import { CheckboxField, SelectField, TextField } from '@/ui/components/field';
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
  // Avisarle por correo. Apagado de fábrica, y vuelve a apagarse después de cada acceso
  const [notify, setNotify] = useState(false);
  const [confirming, setConfirming] = useState(false);

  /** Lo que se va a mandar, o null si falta algo. Deja los errores a la vista */
  const read = (): GiveAccessInput | null => {
    const nextErrors: { target?: string; date?: string } = {};
    if (scope === 'course' && !target) nextErrors.target = copy.targetNeeded;
    const endsAt = endOfDayIso(date);
    if (!endsAt || !isAllowedEnd(endsAt)) nextErrors.date = copy.endsNeeded;
    setErrors(nextErrors);
    if (nextErrors.target || nextErrors.date || !endsAt) return null;
    return {
      userId: student.userId,
      scope: scope === 'course' ? (target?.kind ?? 'subject') : scope,
      targetId: scope === 'course' ? (target?.id ?? null) : null,
      endsAt,
      note,
    };
  };

  /** Da el acceso y, solo si se pidió y se confirmó, encola su correo. El acceso queda dado aunque el correo no salga */
  const give = async (input: GiveAccessInput, withEmail: boolean) => {
    setBusy(true);
    const result = await api.giveAccess(input);
    if (!result.ok) {
      setBusy(false);
      setNote({ kind: 'error', text: failureText(failureOf(result)) });
      return;
    }
    if (withEmail) {
      const notice = await api.notifyAccess(result.value);
      if (notice.ok && notice.value.sent) {
        setNote({ kind: 'ok', text: copy.givenNotified });
      } else {
        const reason = notice.ok && !notice.value.sent ? notice.value.reason : 'other';
        setNote({
          kind: reason === 'already_sent' ? 'ok' : 'error',
          text:
            reason === 'delivery_off' || reason === 'already_sent'
              ? copy.givenNotNotified[reason]
              : copy.givenNotNotified.other,
        });
      }
    } else {
      setNote({ kind: 'ok', text: copy.given });
    }
    setBusy(false);
    setConfirming(false);
    setNotify(false);
    setNoteText('');
    setDate(usualEnd());
    onGiven();
  };

  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    const input = read();
    if (!input) return;
    // Con el aviso marcado no se hace nada todavía. Primero se confirma que se manda un correo
    if (notify) setConfirming(true);
    else void give(input, false);
  };

  const confirm = () => {
    const input = read();
    if (!input) {
      setConfirming(false);
      return;
    }
    void give(input, true);
  };

  return (
    <section aria-label={copy.giveTitle} className="@container flex flex-col gap-3 pt-2">
      <h5 className="text-xl font-semibold text-fg">{copy.giveTitle}</h5>
      {/* Dos renglones en la computadora, como en la lámina. Qué se abre, el curso y la fecha, y abajo la nota y el botón */}
      <form
        noValidate
        onSubmit={submit}
        className="grid items-start gap-x-5 gap-y-4 @2xl:grid-cols-[12.75rem_minmax(0,1fr)_12.75rem]"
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
          <span className="hidden @2xl:block" />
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
          className="@2xl:col-span-2"
          label={copy.noteLabel}
          placeholder={copy.noteHint}
          maxLength={500}
          autoComplete="off"
          value={note}
          onChange={(event) => {
            setNoteText(event.target.value);
          }}
        />
        {/* En la computadora va bajo la nota, y el botón se queda en su lugar */}
        <CheckboxField
          className="@2xl:col-span-2 @2xl:row-start-3"
          label={copy.notifyLabel}
          hint={copy.notifyHint}
          checked={notify}
          disabled={busy || confirming}
          onChange={(event) => {
            setNotify(event.target.checked);
          }}
        />
        <Button type="submit" disabled={busy || confirming} className="@2xl:mt-6">
          {busy ? copy.giving : copy.giveButton}
        </Button>
      </form>
      {confirming ? (
        <ConfirmPanel
          tone="primary"
          title={copy.notifyConfirmTitle}
          body={copy.notifyConfirmBody(nameOf(student))}
          confirmLabel={copy.notifyConfirm}
          busy={busy}
          onConfirm={confirm}
          onCancel={() => {
            setConfirming(false);
          }}
        />
      ) : null}
    </section>
  );
}
