// Dar un acceso a mano, en un cajón que se abre desde los accesos de la persona y desde su vista rápida. Un curso, una unidad,
// una clase, las herramientas o todos los cursos, con fecha de fin. Se le puede avisar por correo, con una casilla apagada de
// fábrica y una confirmación antes de mandar
import { KeyRound } from 'lucide-react';
import { useState, type SyntheticEvent } from 'react';
import type { CourseAdminApi } from '@/data/admin/courses/api';
import type { GiveAccessInput, StudentHit } from '@/data/admin/courses/courseAdminApi';
import { Button } from '@/ui/components/button';
import { CheckboxField, SelectField, TextField } from '@/ui/components/field';
import { SideDrawer } from '@/ui/components/side-drawer';
import { ActionNote, ConfirmPanel } from './CourseAdminShared';
import { failureOf, failureText, text } from './courseAdminState';
import { endOfDayIso, isAllowedEnd, usualEnd } from './courseAdminDates';
import { CourseTargetPicker, type CourseTarget } from './CourseTargetPicker';

const copy = text.access;

/** Lo primero que se elige. Con el curso se decide después si es entero, una unidad o una clase */
const SCOPES = ['course', 'tools', 'all_courses'] as const;
type Scope = (typeof SCOPES)[number];

/** De la persona solo hace falta su cuenta y cómo se llama */
export type Student = Pick<StudentHit, 'userId' | 'alias'>;

export interface GivenNote {
  kind: 'ok' | 'error';
  text: string;
}

const nameOf = (student: Student) => student.alias ?? copy.noAlias;

/** Cómo quedó el correo de un acceso que ya se dio. given dice a quién y a qué */
function noticeText(
  given: string,
  notice: Awaited<ReturnType<CourseAdminApi['notifyAccess']>>,
): GivenNote {
  if (notice.ok && notice.value.sent) return { kind: 'ok', text: `${given} ${copy.notified}` };
  const reason = notice.ok && !notice.value.sent ? notice.value.reason : 'other';
  return {
    kind: reason === 'already_sent' ? 'ok' : 'error',
    text: `${given} ${
      reason === 'delivery_off' || reason === 'already_sent'
        ? copy.notNotified[reason]
        : copy.notNotified.other
    }`,
  };
}

/** El formulario para darle un acceso a alguien, en un cajón. Se cierra al darlo y quien lo abrió dice cómo quedó */
export function GiveAccessDrawer({
  api,
  student,
  onGiven,
  onClose,
  onCloseAutoFocus,
}: {
  api: CourseAdminApi;
  student: Student;
  /** El acceso ya se dio. Trae lo que hay que decir, también si su correo no salió */
  onGiven: (note: GivenNote) => void;
  onClose: () => void;
  onCloseAutoFocus?: (event: Event) => void;
}) {
  return (
    <SideDrawer
      open
      onClose={onClose}
      {...(onCloseAutoFocus ? { onCloseAutoFocus } : {})}
      title={copy.giveTitle}
      hint={nameOf(student)}
      icon={KeyRound}
      closeLabel={copy.giveClose}
    >
      <GiveAccessForm
        api={api}
        student={student}
        onGiven={(note) => {
          onClose();
          onGiven(note);
        }}
      />
    </SideDrawer>
  );
}

function GiveAccessForm({
  api,
  student,
  onGiven,
}: {
  api: CourseAdminApi;
  student: Student;
  onGiven: (note: GivenNote) => void;
}) {
  const [failed, setFailed] = useState<GivenNote | null>(null);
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
    setFailed(null);
    const result = await api.giveAccess(input);
    if (!result.ok) {
      setBusy(false);
      setConfirming(false);
      setFailed({ kind: 'error', text: failureText(failureOf(result)) });
      return;
    }
    const what =
      scope === 'course' ? (target?.title ?? '') : scope === 'tools' ? copy.theTools : copy.theRest;
    const given = copy.given(nameOf(student), what);
    const done = withEmail
      ? noticeText(given, await api.notifyAccess(result.value))
      : ({ kind: 'ok', text: given } as const);
    setBusy(false);
    onGiven(done);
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
    <div className="flex flex-col gap-4">
      <ActionNote note={failed} />
      <form noValidate onSubmit={submit} className="flex flex-col gap-4">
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
        ) : null}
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
          label={copy.noteLabel}
          placeholder={copy.noteHint}
          maxLength={500}
          autoComplete="off"
          value={note}
          onChange={(event) => {
            setNoteText(event.target.value);
          }}
        />
        <CheckboxField
          label={copy.notifyLabel}
          hint={copy.notifyHint}
          checked={notify}
          disabled={busy || confirming}
          onChange={(event) => {
            setNotify(event.target.checked);
          }}
        />
        <Button type="submit" disabled={busy || confirming} className="self-start">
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
    </div>
  );
}
