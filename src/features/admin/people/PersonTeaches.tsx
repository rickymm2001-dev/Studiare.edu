// Los cursos que da una persona, en su ficha, y nombrarla instructor de otro (lo pidió Ricardo el 17 de diciembre de
// 2026, porque no encontraba cómo darle el permiso a un administrador). Un administrador da cursos sin cambiar de rol.
// Se le nombra en el curso y lo edita desde su panel de instructor. Es la misma función que usa Cursos y precios
// (admin_assign_subject_instructor), que revisa por dentro quién puede dar un curso y deja el renglón en la bitácora
import { useState } from 'react';
import type { CourseAdminApi } from '@/data/admin/courses/api';
import type { AdminSubject } from '@/data/admin/courses/courseAdminApi';
import type { DirectoryRow } from '@/data/admin/people/directoryTypes';
import { panelsLaneText } from '@/i18n/lanes/panels';
import { peopleLaneText } from '@/i18n/lanes/people';
import { Button } from '@/ui/components/button';
import { SelectField } from '@/ui/components/field';
import { LoadingState } from '@/ui/states/states';
import { ActionNote, ConfirmPanel } from '../CourseAdminShared';
import { failureOf, failureText as courseFailureText } from '../courseAdminState';
import { failureText } from './failureText';
import { personName } from './personText';
import { RetryNotice } from './RetryNotice';
import { usePeopleLoad } from './usePeopleLoad';

const text = peopleLaneText;
const copy = text.teach;
const owners = panelsLaneText.courseAdmin.instructors;

export function PersonTeaches({
  api,
  person,
  staff,
  onChanged,
}: {
  api: CourseAdminApi;
  person: DirectoryRow;
  /** Es administrador o dueño, así que se aclara que no cambia de rol */
  staff: boolean;
  onChanged: () => void;
}) {
  const name = personName(person);
  const subjects = usePeopleLoad(() => api.listSubjects(), `teaches-${person.userId}`);
  const [picked, setPicked] = useState('');
  const [asking, setAsking] = useState<AdminSubject | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  if (subjects.state.status === 'loading') return <LoadingState label={text.loading} />;
  if (subjects.state.status === 'failed') {
    return (
      <RetryNotice
        title={copy.failedTitle}
        description={failureText(subjects.state.reason)}
        onRetry={subjects.reload}
      />
    );
  }
  const all = subjects.state.value;
  const mine = all.filter((subject) => subject.instructorId === person.userId);
  const others = all.filter((subject) => subject.instructorId !== person.userId);

  const assign = async (subject: AdminSubject) => {
    setBusy(true);
    const result = await api.assignSubjectInstructor(subject.id, person.userId);
    setBusy(false);
    if (!result.ok) {
      // El servidor dice el motivo en español, por ejemplo que esa cuenta no puede dar cursos
      const message = courseFailureText(failureOf(result));
      if (asking) setError(message);
      else setNote({ kind: 'error', text: message });
      return;
    }
    setAsking(null);
    setError(null);
    setPicked('');
    setNote({ kind: 'ok', text: copy.done(name, subject.title) });
    subjects.refresh();
    onChanged();
  };

  const start = () => {
    const subject = others.find((item) => item.id === picked);
    if (!subject) {
      setNote({ kind: 'error', text: copy.pickFirst });
      return;
    }
    setNote(null);
    // Quitarle el curso a quien ya lo tiene le quita el permiso de editarlo, por eso se confirma
    if (subject.instructorId !== null) {
      setError(null);
      setAsking(subject);
    } else {
      void assign(subject);
    }
  };

  return (
    <div className="flex flex-col gap-3.5">
      {staff ? <p className="text-sm text-fg-muted">{copy.staffNote}</p> : null}
      {mine.length === 0 ? (
        <p className="text-sm text-fg-muted">{copy.none}</p>
      ) : (
        <ul aria-label={copy.mine} className="list-disc pl-5 text-sm">
          {mine.map((subject) => (
            <li key={subject.id}>{subject.title}</li>
          ))}
        </ul>
      )}
      {all.length === 0 ? <p className="text-sm text-fg-muted">{copy.noSubjects}</p> : null}
      {others.length > 0 ? (
        <SelectField
          label={copy.pickLabel}
          value={picked}
          disabled={busy || asking !== null}
          options={[
            { value: '', label: copy.choose },
            ...others.map((subject) => ({
              value: subject.id,
              label:
                subject.instructorId === null
                  ? subject.title
                  : copy.givenBy(subject.title, subject.instructorAlias ?? owners.unknownOwner),
            })),
          ]}
          onChange={(event) => {
            setPicked(event.target.value);
            setNote(null);
          }}
        />
      ) : null}
      {asking ? (
        <ConfirmPanel
          tone="primary"
          title={owners.reassignTitle}
          body={owners.reassignBody(
            asking.title,
            asking.instructorAlias ?? owners.unknownOwner,
            name,
          )}
          confirmLabel={owners.reassignConfirm}
          busy={busy}
          error={error}
          onConfirm={() => void assign(asking)}
          onCancel={() => {
            setAsking(null);
            setError(null);
          }}
        />
      ) : others.length > 0 ? (
        <div>
          <Button disabled={busy} aria-label={copy.assignFor(name)} onClick={start}>
            {copy.assign}
          </Button>
        </div>
      ) : null}
      <ActionNote note={note} />
    </div>
  );
}
