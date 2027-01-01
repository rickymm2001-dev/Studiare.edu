// Quién da un curso (D2), dentro de la hoja del curso. Se elige entre los instructores, que se nombran en Personas, y los
// administradores, que pueden dar cursos sin dejar de administrar. Cambiar de instructor le quita al anterior el permiso de editarlo, así que se confirma. Cada asignación queda
// en la bitácora del panel. Crear perfil lleva a la ficha de esa persona para escribir su semblanza y subir su foto
import { useState } from 'react';
import { useNavigate } from 'react-router';
import type { CourseAdminApi } from '@/data/admin/courses/api';
import type { AdminInstructor, AdminSubject } from '@/data/admin/courses/courseAdminApi';
import { panelsNav } from '@/i18n/lanes/panelsNav';
import { cn } from '@/ui/cn';
import { Button } from '@/ui/components/button';
import { SelectField } from '@/ui/components/field';
import { ActionNote, ConfirmPanel } from './CourseAdminShared';
import { failureOf, failureText, text, useActionNote } from './courseAdminState';
import { targetState } from './panelTarget';

const copy = text.instructors;

const nameOf = (person: { alias: string | null; email: string | null }) =>
  person.alias ?? person.email ?? text.access.noAlias;

export function SubjectOwner({
  api,
  subject,
  instructors,
  onAssigned,
  className,
}: {
  api: CourseAdminApi;
  subject: Pick<AdminSubject, 'id' | 'title' | 'instructorId' | 'instructorAlias'>;
  instructors: readonly AdminInstructor[];
  onAssigned: () => void;
  className?: string;
}) {
  const navigate = useNavigate();
  const { note, setNote } = useActionNote();
  const [picked, setPicked] = useState<string | null>(null);
  const owner = picked ?? subject.instructorId ?? '';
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
    onAssigned();
  };

  const name = () => {
    if (owner === (subject.instructorId ?? '')) {
      setNote({ kind: 'error', text: copy.pickFirst });
      return;
    }
    setNote(null);
    // Quitarle el curso a quien ya lo tiene le quita el permiso de editarlo, por eso se confirma
    if (subject.instructorId !== null) {
      setConfirming(true);
      setError(null);
    } else {
      void save();
    }
  };

  const openProfile = () => {
    if (owner === '') {
      setNote({ kind: 'error', text: copy.profileNeedsOwner });
      return;
    }
    const person = instructors.find((item) => item.userId === owner);
    void navigate(panelsNav.paths.adminPeople, {
      state: targetState({
        person: {
          userId: owner,
          email: person?.email ?? null,
          alias: person?.alias ?? subject.instructorAlias,
        },
        instructorFile: true,
      }),
    });
  };

  return (
    <div className={cn('flex min-w-0 flex-col gap-2', className)}>
      <SelectField
        className="[&_label]:text-sm [&_select]:min-h-10"
        label={copy.ownerLabel}
        aria-label={copy.ownerLabelFor(subject.title)}
        hint={instructors.length === 0 ? copy.listEmpty : undefined}
        value={owner}
        disabled={confirming || busy}
        options={[
          { value: '', label: copy.choose },
          ...instructors.map((instructor) => ({
            value: instructor.userId,
            label: nameOf(instructor),
          })),
        ]}
        onChange={(event) => {
          setPicked(event.target.value);
          setNote(null);
        }}
      />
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
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button
            variant="tint"
            size="sm"
            className="max-sm:min-h-touch"
            disabled={busy}
            aria-label={copy.assignFor(subject.title)}
            onClick={name}
          >
            {copy.name}
          </Button>
          <Button variant="ghost" size="sm" className="max-sm:min-h-touch" onClick={openProfile}>
            {copy.createProfile}
          </Button>
        </div>
      )}
      <ActionNote note={note} />
    </div>
  );
}
