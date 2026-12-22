// Fechas de mis alumnos. Los exámenes que anotaron en su calendario los alumnos con acceso vigente, juntos por día, con lo
// próximo primero. «3 de febrero, parcial de Bioquímica, 12 alumnos» y al abrir, los nombres. Solo el nombre y la nota, y
// nunca las fechas privadas, que la base no manda. La nota la escribe el alumno y se pinta como texto
import { useState } from 'react';
import { instructorApi, type InstructorApi } from '@/data/instructor/api';
import { SERVER_UPDATE_NEEDED, STUDENT_DATES_MAX } from '@/data/instructor/instructorApi';
import { studentDatesText } from '@/i18n/lanes/studentDates';
import { Disclosure } from '@/ui/components/disclosure';
import { SelectField } from '@/ui/components/field';
import { Loaded, Panel } from './InstructorShared';
import { useInstructorLoad } from './instructorState';
import { groupStudentDates, platformToday, type StudentDateGroup } from './studentDates';

const copy = studentDatesText.instructor;

export function StudentDatesScreen({ api = instructorApi }: { api?: InstructorApi }) {
  const [subjectId, setSubjectId] = useState('');
  const subjects = useInstructorLoad(() => api.listSubjects(), 'subjects');
  const rows = useInstructorLoad(
    () => api.listStudentDates(subjectId === '' ? null : subjectId),
    `dates-${subjectId}`,
  );
  const outdated =
    rows.state.status === 'failed' && rows.state.failure.hint === SERVER_UPDATE_NEEDED;

  return (
    <Panel title={copy.title} description={copy.description}>
      {outdated ? (
        <p className="text-sm text-fg-muted">{copy.unavailable}</p>
      ) : (
        <>
          {subjects.state.status === 'ready' && subjects.state.value.length > 1 ? (
            <SelectField
              label={copy.subjectFilter}
              value={subjectId}
              onChange={(event) => {
                setSubjectId(event.target.value);
              }}
              options={[
                { value: '', label: copy.allSubjects },
                ...subjects.state.value.map((s) => ({ value: s.id, label: s.title })),
              ]}
            />
          ) : null}
          <Loaded state={rows.state} reload={rows.reload} label={copy.loading}>
            {(list) => {
              if (list.rows.length === 0) {
                return <p className="text-sm text-fg-muted">{copy.empty}</p>;
              }
              const today = platformToday(new Date());
              const agenda = groupStudentDates(list.rows, today, copy.sameName);
              return (
                <>
                  {list.truncated ? (
                    <p className="text-sm text-fg-muted">{copy.truncated(STUDENT_DATES_MAX)}</p>
                  ) : null}
                  {agenda.upcoming.length === 0 ? (
                    <p className="text-sm text-fg-muted">{copy.emptyUpcoming}</p>
                  ) : (
                    <GroupList label={copy.upcomingLabel} groups={agenda.upcoming} today={today} />
                  )}
                  {agenda.past.length > 0 ? (
                    <Disclosure title={copy.past} summary={copy.dates(countOf(agenda.past))} lazy>
                      <GroupList label={copy.pastLabel} groups={agenda.past} today={today} />
                    </Disclosure>
                  ) : null}
                </>
              );
            }}
          </Loaded>
        </>
      )}
    </Panel>
  );
}

const countOf = (groups: readonly StudentDateGroup[]): number =>
  groups.reduce((total, group) => total + group.entries.length, 0);

function GroupList({
  label,
  groups,
  today,
}: {
  label: string;
  groups: readonly StudentDateGroup[];
  today: string;
}) {
  return (
    <ul aria-label={label} className="flex flex-col gap-2">
      {groups.map((group) => (
        <li key={group.key}>
          <Disclosure
            title={studentDatesText.dayAndTitle(
              studentDatesText.dayLabel(group.day, today),
              studentDatesText.dateTitle(group.kind, group.subjectTitle),
            )}
            // La base no deja repetir el mismo examen el mismo día, así que ahí cada renglón es un alumno
            summary={
              group.kind === 'other'
                ? copy.dates(group.entries.length)
                : copy.students(group.entries.length)
            }
          >
            <ul className="flex flex-col divide-y divide-line">
              {group.entries.map((entry, index) => (
                <li
                  key={`${String(index)}-${entry.label}`}
                  className="flex flex-col gap-0.5 py-2 text-sm"
                >
                  <span className="font-semibold">{entry.label}</span>
                  {entry.note === '' ? null : (
                    <span className="break-words text-fg-muted">{entry.note}</span>
                  )}
                </li>
              ))}
            </ul>
          </Disclosure>
        </li>
      ))}
    </ul>
  );
}
