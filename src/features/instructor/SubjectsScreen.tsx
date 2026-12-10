// Mis materias (D1). Las del instructor, con su estado, y crear una nueva, que nace como borrador. Quien no es
// instructor (el admin) las ve todas y se le explica que las crea un instructor
import { useState, type SyntheticEvent } from 'react';
import { Link } from 'react-router';
import { usePreferences } from '@/app/preferences';
import { instructorApi, type InstructorApi } from '@/data/instructor/api';
import { Button } from '@/ui/components/button';
import { TextAreaField, TextField } from '@/ui/components/field';
import { ActionNote, Loaded, Panel, StatusBadge } from './InstructorShared';
import { report, text, useActionNote, useInstructorLoad } from './instructorState';

const copy = text.subjects;

export function SubjectsScreen({ api = instructorApi }: { api?: InstructorApi }) {
  const list = useInstructorLoad(() => api.listSubjects(), 'subjects');
  const { note, setNote } = useActionNote();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);
  // La base solo deja crear materias al rol instructor. Al admin y al dueño se les explica cómo
  const role = usePreferences((state) => state.role);
  const adminOnly = role === 'admin' || role === 'owner';

  const create = async (event: SyntheticEvent) => {
    event.preventDefault();
    setBusy(true);
    const result = await api.createSubject(title.trim(), description.trim());
    setBusy(false);
    if (report(setNote, result, copy.created)) {
      setTitle('');
      setDescription('');
      list.refresh();
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <Panel title={copy.title}>
        <ActionNote note={note} />
        <Loaded state={list.state} reload={list.reload} label={text.subject.loadingLabel}>
          {(subjects) =>
            subjects.length === 0 ? (
              <p className="text-sm text-fg-muted">{copy.empty}</p>
            ) : (
              <ul aria-label={copy.listLabel} className="flex flex-col gap-2">
                {subjects.map((subject) => (
                  <li
                    key={subject.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line p-3"
                  >
                    <div className="flex flex-col gap-1">
                      <span className="font-semibold">{subject.title}</span>
                      <span className="text-sm text-fg-muted">
                        {copy.counts(subject.blockCount, subject.lessonCount)}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <StatusBadge status={subject.status} />
                      <Button asChild variant="secondary" size="sm">
                        <Link
                          to={text.subjectPath(subject.id)}
                          aria-label={copy.open(subject.title)}
                        >
                          {copy.openLabel}
                        </Link>
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            )
          }
        </Loaded>
      </Panel>
      {adminOnly ? (
        <Panel title={copy.createTitle}>
          <p className="text-sm text-fg-muted">{copy.createByInstructor}</p>
        </Panel>
      ) : (
        <Panel title={copy.createTitle} description={copy.createHint}>
          <form className="flex flex-col gap-3" onSubmit={(event) => void create(event)}>
            <TextField
              label={text.titleLabel}
              value={title}
              maxLength={120}
              onChange={(event) => {
                setTitle(event.target.value);
              }}
            />
            <TextAreaField
              label={text.descriptionLabel}
              value={description}
              maxLength={2000}
              onChange={(event) => {
                setDescription(event.target.value);
              }}
            />
            <div>
              <Button type="submit" disabled={busy || title.trim() === ''}>
                {busy ? copy.creating : copy.createButton}
              </Button>
            </div>
          </form>
        </Panel>
      )}
    </div>
  );
}
