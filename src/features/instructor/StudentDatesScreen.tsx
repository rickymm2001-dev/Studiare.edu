// Fechas de mis alumnos. Los exámenes que anotaron en su calendario los alumnos con acceso vigente, juntos por día, con lo
// próximo primero. «3 de febrero, parcial de Bioquímica, 12 alumnos» y al abrir, los nombres. Solo el nombre y la nota, y
// nunca las fechas privadas, que la base no manda. La nota la escribe el alumno y se pinta como texto
import { useState } from 'react';
import { instructorApi, type InstructorApi } from '@/data/instructor/api';
import { SERVER_UPDATE_NEEDED, STUDENT_DATES_MAX } from '@/data/instructor/instructorApi';
import { studentDatesText } from '@/i18n/lanes/studentDates';
import { Avatar } from '@/ui/components/avatar';
import { Card } from '@/ui/components/card';
import { Disclosure } from '@/ui/components/disclosure';
import { SelectField } from '@/ui/components/field';
import { Loaded } from './InstructorShared';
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

  if (outdated) return <p className="m-0 text-sm text-fg-muted">{copy.unavailable}</p>;

  return (
    <div className="flex max-w-3xl flex-col gap-3">
      {subjects.state.status === 'ready' && subjects.state.value.length > 1 ? (
        <SelectField
          className="w-full sm:w-64 sm:self-end"
          labelHidden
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
              <Card framed className="flex flex-col p-2 sm:p-3">
                {agenda.upcoming.length === 0 ? (
                  <p className="m-0 px-2 py-3 text-sm text-fg-muted">{copy.emptyUpcoming}</p>
                ) : (
                  <GroupList label={copy.upcomingLabel} groups={agenda.upcoming} today={today} />
                )}
                {agenda.past.length > 0 ? (
                  <Disclosure
                    title={copy.past}
                    summary={copy.dates(countOf(agenda.past))}
                    lazy
                    className="rounded-none border-x-0 border-b-0 text-fg-muted"
                    bodyClassName="border-t-0 p-0"
                  >
                    <GroupList label={copy.pastLabel} groups={agenda.past} today={today} />
                  </Disclosure>
                ) : null}
              </Card>
            </>
          );
        }}
      </Loaded>
      <p className="m-0 px-1 text-sm text-fg-muted">{copy.description}</p>
    </div>
  );
}

const countOf = (groups: readonly StudentDateGroup[]): number =>
  groups.reduce((total, group) => total + group.entries.length, 0);

const shortMonth = new Intl.DateTimeFormat('es-MX', { month: 'short', timeZone: 'UTC' });

/** El mismo texto que usa dayAndTitle después de la coma, para que la frase leída no cambie */
const lowerFirst = (text: string): string =>
  `${text.charAt(0).toLocaleLowerCase('es-MX')}${text.slice(1)}`;

/** La hoja de calendario de cada renglón. Repite a la vista el día que ya dice el título, así que no se lee */
function DayTile({ day, today }: { day: string; today: string }) {
  return (
    <span
      aria-hidden
      className="grid size-11 shrink-0 place-content-center rounded-md bg-primary-soft text-center leading-none text-heading"
    >
      <span className="text-lg font-extrabold tabular-nums">{Number(day.slice(8, 10))}</span>
      <span className="text-xs font-semibold">
        {shortMonth.format(new Date(`${day}T12:00:00Z`))}
        {/* El año solo cuando no es el de hoy */}
        {day.slice(0, 4) === today.slice(0, 4) ? '' : ` ${day.slice(2, 4)}`}
      </span>
    </span>
  );
}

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
    <ul aria-label={label} className="m-0 flex list-none flex-col divide-y divide-line p-0">
      {groups.map((group) => (
        <li key={group.key}>
          <Disclosure
            className="rounded-none border-0 text-fg"
            title={
              <span className="flex min-w-0 items-center gap-3">
                <DayTile day={group.day} today={today} />
                {/* La hoja ya dice el día, así que la fecha larga queda solo para el lector de pantalla */}
                <span className="min-w-0">
                  <span className="sr-only">{studentDatesText.dayLabel(group.day, today)}, </span>
                  <span className="inline-block first-letter:uppercase">
                    {lowerFirst(studentDatesText.dateTitle(group.kind, group.subjectTitle))}
                  </span>
                </span>
              </span>
            }
            // La base no deja repetir el mismo examen el mismo día, así que ahí cada renglón es un alumno
            summary={
              group.kind === 'other'
                ? copy.dates(group.entries.length)
                : copy.students(group.entries.length)
            }
          >
            <ul className="m-0 flex list-none flex-col divide-y divide-line p-0 sm:pl-14">
              {group.entries.map((entry, index) => (
                <li
                  key={`${String(index)}-${entry.label}`}
                  className="flex items-center gap-2.5 py-2 text-sm"
                >
                  <Avatar name={entry.label} className="size-8 shrink-0 bg-primary-soft text-xs" />
                  <span className="flex min-w-0 flex-col">
                    <span className="font-semibold">{entry.label}</span>
                    {entry.note === '' ? null : (
                      <span className="break-words text-fg-muted">{entry.note}</span>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          </Disclosure>
        </li>
      ))}
    </ul>
  );
}
