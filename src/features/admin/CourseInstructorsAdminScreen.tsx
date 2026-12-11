// Instructores (D2). Da o quita el rol de instructor y asigna el instructor dueño de cada materia. El cambio
// de rol pasa por set_user_role y queda en role_audit, y cada asignación queda en la bitácora del panel. Un
// instructor que todavía es dueño de una materia no pierde el rol hasta que se reasigna
import { useState, type SyntheticEvent } from 'react';
import { Link } from 'react-router';
import { courseAdminApi, type CourseAdminApi } from '@/data/admin/courses/api';
import type {
  AdminInstructor,
  AdminSubject,
  StudentHit,
} from '@/data/admin/courses/courseAdminApi';
import { panelsLaneText } from '@/i18n/lanes/panels';
import { Button } from '@/ui/components/button';
import { SelectField, TextField } from '@/ui/components/field';
import { LoadingState } from '@/ui/states/states';
import { ActionNote, ConfirmPanel, FailureNotice, Panel } from './CourseAdminShared';
import { failureOf, failureText, text, useCourseAdminLoad, type Failure } from './courseAdminState';

const copy = text.instructors;

const nameOf = (person: { alias: string | null; email: string | null }) =>
  person.alias ?? person.email ?? text.access.noAlias;

export function CourseInstructorsAdminScreen({ api = courseAdminApi }: { api?: CourseAdminApi }) {
  const instructors = useCourseAdminLoad(() => api.listInstructors(), 'instructors');
  const subjects = useCourseAdminLoad(() => api.listSubjects(), 'subjects');
  // El aviso de cada acción sale junto a donde se actuó. Viven aquí y no en cada pieza porque al recargar
  // las listas las piezas se vuelven a armar
  const [notes, setNotes] = useState<Record<string, Note>>({});
  const noteSetter =
    (scope: string): SetNote =>
    (next) => {
      setNotes((current) => ({ ...current, [scope]: next }));
    };
  const reloadBoth = () => {
    instructors.reload();
    subjects.reload();
  };

  return (
    <div className="flex flex-col gap-4">
      <Panel title={copy.title}>
        <ActionNote note={notes.list ?? null} />
        {instructors.state.status === 'loading' ? <LoadingState /> : null}
        {instructors.state.status === 'failed' ? (
          <FailureNotice failure={instructors.state.failure} onRetry={instructors.reload} />
        ) : null}
        {instructors.state.status === 'ready' ? (
          <InstructorList
            api={api}
            instructors={instructors.state.value}
            setNote={noteSetter('list')}
            onChanged={reloadBoth}
          />
        ) : null}
      </Panel>
      <AddInstructor
        api={api}
        note={notes.add ?? null}
        setNote={noteSetter('add')}
        onChanged={reloadBoth}
      />
      <Panel title={copy.subjectsTitle}>
        {subjects.state.status === 'loading' ? <LoadingState /> : null}
        {subjects.state.status === 'failed' ? (
          <FailureNotice failure={subjects.state.failure} onRetry={subjects.reload} />
        ) : null}
        {subjects.state.status === 'ready' && subjects.state.value.length === 0 ? (
          <p className="text-sm text-fg-muted">{copy.subjectsEmpty}</p>
        ) : null}
        {subjects.state.status === 'ready' && instructors.state.status === 'ready'
          ? subjects.state.value.map((subject) => (
              <SubjectOwner
                key={`${subject.id}-${subject.instructorId ?? ''}`}
                api={api}
                subject={subject}
                instructors={instructors.state.status === 'ready' ? instructors.state.value : []}
                note={notes[`subject-${subject.id}`] ?? null}
                setNote={noteSetter(`subject-${subject.id}`)}
                onChanged={reloadBoth}
              />
            ))
          : null}
      </Panel>
    </div>
  );
}

interface Note {
  kind: 'ok' | 'error';
  text: string;
}
type SetNote = (note: Note) => void;

function InstructorList({
  api,
  instructors,
  setNote,
  onChanged,
}: {
  api: CourseAdminApi;
  instructors: AdminInstructor[];
  setNote: SetNote;
  onChanged: () => void;
}) {
  const [removing, setRemoving] = useState<AdminInstructor | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (instructors.length === 0) return <p className="text-sm text-fg-muted">{copy.listEmpty}</p>;

  const remove = async () => {
    if (!removing) return;
    setBusy(true);
    const result = await api.setInstructorRole(removing.userId, false);
    setBusy(false);
    if (!result.ok) {
      setError(failureText(failureOf(result)));
      return;
    }
    setRemoving(null);
    setError(null);
    setNote({ kind: 'ok', text: copy.removed });
    onChanged();
  };

  return (
    <>
      <ul aria-label={copy.title} className="flex flex-col gap-2">
        {instructors.map((instructor) => (
          <li
            key={instructor.userId}
            className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-line p-3"
          >
            <span className="flex flex-col">
              <span className="font-semibold">{nameOf(instructor)}</span>
              <span className="text-sm text-fg-muted">
                {instructor.email}. {copy.subjects(instructor.subjectCount)}
              </span>
            </span>
            <Button
              variant="secondary"
              size="sm"
              aria-label={copy.removeFor(nameOf(instructor))}
              onClick={() => {
                setRemoving(instructor);
                setError(null);
              }}
            >
              {copy.remove}
            </Button>
          </li>
        ))}
      </ul>
      {removing ? (
        <ConfirmPanel
          title={copy.removeConfirmTitle}
          body={copy.removeConfirmBody(nameOf(removing))}
          confirmLabel={copy.removeConfirm}
          busy={busy}
          error={error}
          onConfirm={() => void remove()}
          onCancel={() => {
            setRemoving(null);
          }}
        />
      ) : null}
    </>
  );
}

function AddInstructor({
  api,
  note,
  setNote,
  onChanged,
}: {
  api: CourseAdminApi;
  note: Note | null;
  setNote: SetNote;
  onChanged: () => void;
}) {
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<StudentHit[] | null>(null);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const search = async (event: SyntheticEvent) => {
    event.preventDefault();
    setSearching(true);
    setFailure(null);
    const result = await api.findStudent(query.trim());
    setSearching(false);
    if (result.ok) setResults(result.value);
    else {
      setResults(null);
      setFailure(failureOf(result));
    }
  };

  const add = async (hit: StudentHit) => {
    setBusyId(hit.userId);
    const result = await api.setInstructorRole(hit.userId, true);
    setBusyId(null);
    if (!result.ok) {
      setNote({ kind: 'error', text: failureText(failureOf(result)) });
      return;
    }
    setNote({ kind: 'ok', text: copy.added });
    // El renglón deja de ofrecer el botón, para que no se pulse otra vez mientras se recarga la lista
    setResults((current) =>
      current
        ? current.map((row) => (row.userId === hit.userId ? { ...row, role: 'instructor' } : row))
        : current,
    );
    onChanged();
  };

  return (
    <Panel title={copy.addTitle} description={copy.addHint}>
      <ActionNote note={note} />
      <form onSubmit={(event) => void search(event)} className="flex flex-col gap-3" role="search">
        <TextField
          label={text.access.searchLabel}
          hint={text.access.searchHint}
          type="text"
          inputMode="email"
          autoComplete="off"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
          }}
        />
        <div>
          <Button type="submit" disabled={searching || query.trim().length < 3}>
            {searching ? text.access.searching : text.access.searchButton}
          </Button>
        </div>
      </form>
      {failure ? <FailureNotice failure={failure} /> : null}
      {results?.length === 0 ? (
        <p className="text-sm text-fg-muted">{text.access.noResults}</p>
      ) : null}
      {results && results.length > 0 ? (
        <ul aria-label={text.access.resultsLabel} className="flex flex-col gap-2">
          {results.map((hit) => (
            <li
              key={hit.userId}
              className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-line p-3"
            >
              <span className="flex flex-col">
                <span className="font-semibold">{nameOf(hit)}</span>
                <span className="text-sm text-fg-muted">{hit.email}</span>
              </span>
              {hit.role === 'instructor' ? (
                <span className="text-sm text-fg-muted">{copy.alreadyInstructor}</span>
              ) : hit.role !== 'student' ? (
                <span className="text-sm text-fg-muted">{copy.otherRole}</span>
              ) : (
                <Button
                  size="sm"
                  disabled={busyId === hit.userId}
                  aria-label={`${copy.addButton} ${nameOf(hit)}`}
                  onClick={() => void add(hit)}
                >
                  {copy.addButton}
                </Button>
              )}
            </li>
          ))}
        </ul>
      ) : null}
    </Panel>
  );
}

function SubjectOwner({
  api,
  subject,
  instructors,
  note,
  setNote,
  onChanged,
}: {
  api: CourseAdminApi;
  subject: AdminSubject;
  instructors: AdminInstructor[];
  note: Note | null;
  setNote: SetNote;
  onChanged: () => void;
}) {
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
    onChanged();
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
    <div className="flex flex-col gap-3 border-t border-line pt-3">
      <div className="flex flex-wrap items-end gap-3">
        <SelectField
          className="min-w-64 flex-1"
          label={copy.ownerLabel(subject.title)}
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
        <Button
          variant="secondary"
          disabled={busy || confirming || owner === (subject.instructorId ?? '')}
          aria-label={copy.assignFor(subject.title)}
          onClick={ask}
        >
          {copy.assignButton}
        </Button>
        <Button asChild variant="ghost">
          <Link
            to={panelsLaneText.instructor.subjectPath(subject.id)}
            aria-label={text.editContentFor(subject.title)}
          >
            {text.editContent}
          </Link>
        </Button>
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
      {note ? <ActionNote note={note} /> : null}
    </div>
  );
}
