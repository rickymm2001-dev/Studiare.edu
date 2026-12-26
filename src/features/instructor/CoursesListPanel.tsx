// Mis cursos (D1), el primer panel del instructor. Cada renglón entero abre su curso. Crear uno pide solo el nombre y
// lleva a su página, donde se llena. Un administrador ve aquí los que da él, y los que crea quedan a su nombre
import { ChevronRight } from 'lucide-react';
import { useState, type SyntheticEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { instructorApi, type InstructorApi } from '@/data/instructor/api';
import { isFeatureEnabled } from '@/config/featureFlags';
import { courseDeletionApi } from '@/data/courses/deletion/api';
import type { CourseDeletionApi } from '@/data/courses/deletion/types';
import { DeletionBadge, DeletionNotices } from '@/features/courseDeletion/InstructorDeletions';
import { useDeletions } from '@/features/courseDeletion/useDeletions';
import { Button } from '@/ui/components/button';
import { useCardNesting } from '@/ui/components/cardNesting';
import { TextField } from '@/ui/components/field';
import { fromInstructor } from './courseOrigin';
import { ActionNote, Loaded, StatusBadge } from './InstructorShared';
import { failureOf, failureText, text, useActionNote, useInstructorLoad } from './instructorState';

const copy = text.subjects;

export function CoursesListPanel({
  api = instructorApi,
  deletion = courseDeletionApi,
  deletionEnabled = isFeatureEnabled('courseDeletion'),
}: {
  api?: InstructorApi;
  deletion?: CourseDeletionApi;
  /** Por omisión manda la bandera courseDeletion. Apagada no se pide nada */
  deletionEnabled?: boolean;
}) {
  const visit = useCardNesting()?.visit ?? 0;
  const list = useInstructorLoad(() => api.listSubjects(), `subjects-${String(visit)}`);
  // Los avisos y las marcas de eliminar un curso. Si fallan, la lista sale igual sin ellos
  const deletions = useDeletions(deletionEnabled, () => deletion.mine(), `mine-${String(visit)}`);
  const { note, setNote } = useActionNote();
  const navigate = useNavigate();
  const [title, setTitle] = useState('');
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);

  const create = async (event: SyntheticEvent) => {
    event.preventDefault();
    if (busy || title.trim() === '') return;
    setBusy(true);
    const result = await api.createSubject(title.trim(), '');
    setBusy(false);
    // Al crearlo se va a su página, que ya dice el nombre y que es un borrador. Volver regresa aquí
    if (result.ok) void navigate(text.subjectPath(result.value), { state: fromInstructor });
    else setNote({ kind: 'error', text: failureText(failureOf(result)) });
  };

  // Con cursos ya hechos el formulario espera detrás de su botón. Sin ninguno es lo primero que hace falta
  const hasCourses = list.state.status === 'ready' && list.state.value.length > 0;

  return (
    <div className="flex flex-col gap-4">
      <DeletionNotices api={deletion} state={deletions.state} reload={deletions.reload} />
      <ActionNote note={note} />
      <Loaded state={list.state} reload={list.reload} label={copy.loadingLabel}>
        {(subjects) =>
          subjects.length === 0 ? (
            <p className="text-sm text-fg-muted">{copy.empty}</p>
          ) : (
            <ul
              aria-label={copy.listLabel}
              className="m-0 flex list-none flex-col divide-y divide-line p-0"
            >
              {subjects.map((subject) => (
                <li
                  key={subject.id}
                  className="relative flex items-center gap-3 py-3 hover:bg-muted"
                >
                  <div className="flex min-w-0 flex-1 flex-col">
                    <Link
                      to={text.subjectPath(subject.id)}
                      state={fromInstructor}
                      className="text-lg font-bold text-heading after:absolute after:inset-0 after:content-['']"
                    >
                      {subject.title}
                    </Link>
                    <span className="text-sm text-fg-muted">
                      {copy.counts(subject.blockCount, subject.lessonCount)}
                    </span>
                    <DeletionBadge state={deletions.state} subjectId={subject.id} />
                  </div>
                  <StatusBadge status={subject.status} masculine />
                  <ChevronRight aria-hidden className="size-5 shrink-0 text-fg-muted" />
                </li>
              ))}
            </ul>
          )
        }
      </Loaded>
      {list.state.status === 'loading' ? null : hasCourses && !creating ? (
        <Button
          variant="secondary"
          className="self-start"
          onClick={() => {
            setCreating(true);
          }}
        >
          {copy.newButton}
        </Button>
      ) : (
        <form
          className="flex flex-wrap items-end gap-3 border-t border-line pt-4"
          onSubmit={(event) => void create(event)}
        >
          <TextField
            className="min-w-0 flex-1 basis-64 sm:max-w-md"
            label={copy.createTitle}
            autoFocus={creating}
            value={title}
            maxLength={120}
            onChange={(event) => {
              setTitle(event.target.value);
            }}
          />
          <Button type="submit" disabled={busy || title.trim() === ''}>
            {busy ? copy.creating : copy.createButton}
          </Button>
          <p className="basis-full text-sm text-fg-muted">{copy.createHint}</p>
        </form>
      )}
    </div>
  );
}
