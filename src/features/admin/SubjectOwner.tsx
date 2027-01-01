// Quién da un curso (D2), dentro de la hoja del curso. Se elige entre los instructores, que se nombran en Personas, y los
// administradores, que pueden dar cursos sin dejar de administrar. Cambiar de instructor le quita al anterior el permiso de editarlo, así que se confirma. Cada asignación queda
// en la bitácora del panel. Guardar sale al lado de la lista cuando se elige a otra persona
import { useRef, useState } from 'react';
import type { CourseAdminApi } from '@/data/admin/courses/api';
import type { AdminInstructor, AdminSubject } from '@/data/admin/courses/courseAdminApi';
import { cn } from '@/ui/cn';
import { Button } from '@/ui/components/button';
import { SelectField } from '@/ui/components/field';
import { ActionNote, ConfirmPanel } from './CourseAdminShared';
import { failureOf, failureText, text, useActionNote } from './courseAdminState';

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
  const box = useRef<HTMLDivElement>(null);
  const { note, setNote } = useActionNote();
  const [picked, setPicked] = useState<string | null>(null);
  const owner = picked ?? subject.instructorId ?? '';
  const changed = owner !== (subject.instructorId ?? '');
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
    // Guardar se va con el cambio, así que el foco se queda en este campo
    box.current?.focus();
    setConfirming(false);
    setError(null);
    setNote({ kind: 'ok', text: copy.assigned });
    onAssigned();
  };

  const ask = () => {
    setNote(null);
    // Quitarle el curso a quien ya lo tiene le quita el permiso de editarlo, por eso se confirma
    if (subject.instructorId !== null) {
      setConfirming(true);
      setError(null);
    } else {
      void save();
    }
  };

  return (
    <div
      ref={box}
      tabIndex={-1}
      className={cn('flex min-w-0 flex-col gap-2 outline-none', className)}
    >
      <div className="flex items-end gap-2">
        <SelectField
          className="min-w-0 flex-1 [&_label]:text-sm [&_select]:min-h-10"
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
        {changed && !confirming ? (
          <Button
            variant="tint"
            size="sm"
            className="mb-1 shrink-0 max-sm:mb-0 max-sm:min-h-touch"
            disabled={busy}
            aria-label={copy.assignFor(subject.title)}
            onClick={ask}
          >
            {copy.save}
          </Button>
        ) : null}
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
            box.current?.focus();
            setConfirming(false);
            setError(null);
          }}
        />
      ) : null}
      <ActionNote note={note} />
    </div>
  );
}
