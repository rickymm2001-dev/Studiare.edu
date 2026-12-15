// Quién da un curso (D2), dentro de la hoja del curso. Se elige entre quienes ya tienen el rol de instructor, que se da en
// Personas. Cambiar de instructor le quita al anterior el permiso de editarlo, así que se confirma. Cada asignación queda
// en la bitácora del panel
import { useState } from 'react';
import { Link } from 'react-router';
import type { CourseAdminApi } from '@/data/admin/courses/api';
import type { AdminInstructor, AdminSubject } from '@/data/admin/courses/courseAdminApi';
import { panelsNav } from '@/i18n/lanes/panelsNav';
import { Button } from '@/ui/components/button';
import { SelectField } from '@/ui/components/field';
import { ActionNote, ConfirmPanel } from './CourseAdminShared';
import { failureOf, failureText, text, useActionNote } from './courseAdminState';
import { namingState } from './people/naming';

const copy = text.instructors;

const nameOf = (person: { alias: string | null; email: string | null }) =>
  person.alias ?? person.email ?? text.access.noAlias;

export function SubjectOwner({
  api,
  subject,
  instructors,
  onAssigned,
}: {
  api: CourseAdminApi;
  subject: Pick<AdminSubject, 'id' | 'title' | 'instructorId' | 'instructorAlias'>;
  instructors: readonly AdminInstructor[];
  /** El nuevo instructor, o null si el curso se queda con la administración */
  onAssigned: (owner: { id: string; alias: string } | null) => void;
}) {
  const { note, setNote } = useActionNote();
  const [owner, setOwner] = useState(subject.instructorId ?? '');
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const nameOfOwner = (id: string | null, fallback: string) => {
    const found = id === null ? undefined : instructors.find((item) => item.userId === id);
    return found ? nameOf(found) : fallback;
  };
  const currentName =
    subject.instructorAlias ?? nameOfOwner(subject.instructorId, copy.unknownOwner);
  const nextName = owner === '' ? copy.noOwnerShort : nameOfOwner(owner, copy.unknownOwner);

  const save = async () => {
    setBusy(true);
    const result = await api.assignSubjectInstructor(subject.id, owner === '' ? null : owner);
    setBusy(false);
    if (!result.ok) {
      const message = failureText(failureOf(result));
      if (confirming) setError(message);
      else setNote({ kind: 'error', text: message });
      return;
    }
    setConfirming(false);
    setError(null);
    setNote({ kind: 'ok', text: copy.assigned });
    onAssigned(owner === '' ? null : { id: owner, alias: nextName });
  };

  // Quitarle la materia a quien ya la tiene le quita el permiso de editarla, por eso se confirma
  const ask = () => {
    if (subject.instructorId !== null) {
      setConfirming(true);
      setError(null);
    } else {
      void save();
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end gap-3">
        <SelectField
          className="min-w-0 flex-1 basis-56 sm:max-w-sm"
          label={copy.ownerLabel}
          aria-label={copy.ownerLabelFor(subject.title)}
          hint={instructors.length === 0 ? copy.listEmpty : undefined}
          value={owner}
          disabled={confirming}
          options={[
            { value: '', label: copy.noOwner },
            ...instructors.map((instructor) => ({
              value: instructor.userId,
              label: nameOf(instructor),
            })),
          ]}
          onChange={(event) => {
            setOwner(event.target.value);
          }}
        />
        {owner !== (subject.instructorId ?? '') && !confirming ? (
          <Button disabled={busy} aria-label={copy.assignFor(subject.title)} onClick={ask}>
            {copy.assignButton}
          </Button>
        ) : confirming ? null : (
          <Button asChild variant="secondary">
            <Link to={panelsNav.paths.adminPeople} state={namingState('instructor')}>
              {copy.name}
            </Link>
          </Button>
        )}
      </div>
      {confirming ? (
        <ConfirmPanel
          title={copy.reassignTitle}
          body={copy.reassignBody(subject.title, currentName, nextName)}
          confirmLabel={copy.reassignConfirm}
          busy={busy}
          error={error}
          tone="primary"
          onConfirm={() => void save()}
          onCancel={() => {
            setConfirming(false);
            setError(null);
          }}
        />
      ) : null}
      <ActionNote note={note} />
    </div>
  );
}
