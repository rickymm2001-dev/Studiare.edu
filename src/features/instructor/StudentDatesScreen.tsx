// Fechas de mis alumnos. Los exámenes que anotaron en su calendario los alumnos con acceso vigente, juntos por día, con lo
// próximo primero. «3 de febrero, parcial de Bioquímica, 12 alumnos» y al abrir, los nombres. Solo el nombre y la nota, y
// nunca las fechas privadas, que la base no manda. La nota la escribe el alumno y se pinta como texto. En una pantalla ancha
// los exámenes van a la izquierda y los alumnos del elegido a la derecha
import { ChevronRight } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { instructorApi, type InstructorApi } from '@/data/instructor/api';
import { SERVER_UPDATE_NEEDED, STUDENT_DATES_MAX } from '@/data/instructor/instructorApi';
import { TabControls } from '@/features/shared/panels/TabControls';
import { chosenDateLabel } from '@/i18n/lanes/panels/instructorPeople';
import { studentDatesText } from '@/i18n/lanes/studentDates';
import { cn } from '@/ui/cn';
import { Avatar } from '@/ui/components/avatar';
import { Card } from '@/ui/components/card';
import { Disclosure } from '@/ui/components/disclosure';
import { SelectField } from '@/ui/components/field';
import { useMediaQuery } from '@/ui/hooks/use-media-query';
import { Loaded, toolbarField } from './InstructorShared';
import { useInstructorLoad } from './instructorState';
import {
  groupStudentDates,
  platformToday,
  type StudentDateAgenda,
  type StudentDateGroup,
} from './studentDates';

const copy = studentDatesText.instructor;
/** Desde aquí caben dos columnas sin apretar los nombres. Antes, cada examen se despliega en su lugar */
const SPLIT_QUERY = '(min-width: 80rem)';

export function StudentDatesScreen({ api = instructorApi }: { api?: InstructorApi }) {
  const [subjectId, setSubjectId] = useState('');
  const split = useMediaQuery(SPLIT_QUERY);
  const subjects = useInstructorLoad(() => api.listSubjects(), 'subjects');
  const rows = useInstructorLoad(
    () => api.listStudentDates(subjectId === '' ? null : subjectId),
    `dates-${subjectId}`,
  );
  const outdated =
    rows.state.status === 'failed' && rows.state.failure.hint === SERVER_UPDATE_NEEDED;

  if (outdated) return <p className="m-0 text-sm text-fg-muted">{copy.unavailable}</p>;

  return (
    <div className="flex flex-col gap-3">
      {subjects.state.status === 'ready' && subjects.state.value.length > 1 ? (
        <TabControls>
          <SelectField
            className={cn('w-full sm:w-64', toolbarField)}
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
        </TabControls>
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
              {split ? (
                <SplitAgenda agenda={agenda} today={today} />
              ) : (
                <AgendaCard
                  agenda={agenda}
                  list={(label, groups) => (
                    <GroupList label={label} groups={groups} today={today} />
                  )}
                />
              )}
            </>
          );
        }}
      </Loaded>
      <p className="m-0 px-1 text-sm text-fg-muted">{copy.description}</p>
    </div>
  );
}

/** Lo próximo y, plegado, lo que ya pasó. Cómo se pinta cada lista lo dice quien la usa */
function AgendaCard({
  agenda,
  list,
}: {
  agenda: StudentDateAgenda;
  list: (label: string, groups: readonly StudentDateGroup[]) => ReactNode;
}) {
  return (
    <Card framed className="flex flex-col p-2 sm:p-3">
      {agenda.upcoming.length === 0 ? (
        <p className="m-0 px-2 py-3 text-sm text-fg-muted">{copy.emptyUpcoming}</p>
      ) : (
        list(copy.upcomingLabel, agenda.upcoming)
      )}
      {agenda.past.length > 0 ? (
        <Disclosure
          title={copy.past}
          summary={copy.dates(countOf(agenda.past))}
          lazy
          className="rounded-none border-x-0 border-b-0 text-fg-muted"
          bodyClassName="border-t-0 p-0"
        >
          {list(copy.pastLabel, agenda.past)}
        </Disclosure>
      ) : null}
    </Card>
  );
}

/** Los exámenes a la izquierda y quién anotó el elegido a la derecha. Empieza en el más cercano */
function SplitAgenda({ agenda, today }: { agenda: StudentDateAgenda; today: string }) {
  const [chosen, setChosen] = useState<string | null>(null);
  const detailId = useId();
  const all = [...agenda.upcoming, ...agenda.past];
  const open = all.find((group) => group.key === chosen) ?? all[0];
  return (
    <div className="grid grid-cols-2 items-start gap-5">
      <AgendaCard
        agenda={agenda}
        list={(label, groups) => (
          <ul aria-label={label} className="m-0 flex list-none flex-col gap-1 p-0">
            {groups.map((group) => {
              const selected = group.key === open?.key;
              return (
                <li key={group.key}>
                  <button
                    type="button"
                    aria-pressed={selected}
                    aria-controls={detailId}
                    onClick={() => {
                      setChosen(group.key);
                    }}
                    className={cn(
                      'flex min-h-touch w-full cursor-pointer items-center gap-3 rounded-md px-3 py-2 text-left text-fg',
                      selected ? 'bg-primary-soft' : 'hover:bg-muted',
                    )}
                  >
                    <DayTile day={group.day} today={today} onTint={selected} />
                    <span className="min-w-0 flex-1 text-base font-semibold break-words">
                      <GroupTitle group={group} today={today} />
                    </span>
                    <span className="shrink-0 text-sm text-fg-muted">{countText(group)}</span>
                    <ChevronRight aria-hidden className="size-4 shrink-0 text-fg-muted" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      />
      {open ? (
        <Card
          framed
          id={detailId}
          aria-label={chosenDateLabel(groupName(open, today))}
          className="flex flex-col gap-1 p-4 sm:p-5"
        >
          <h2 className="m-0 text-lg font-bold text-fg">
            <span className="inline-block first-letter:uppercase">
              {lowerFirst(studentDatesText.dateTitle(open.kind, open.subjectTitle))}
            </span>
          </h2>
          <p className="m-0 text-sm text-fg-muted">
            {studentDatesText.dayLabel(open.day, today)}, {countText(open)}
          </p>
          <Entries group={open} className="mt-1" />
        </Card>
      ) : null}
    </div>
  );
}

// La base no deja repetir el mismo examen el mismo día, así que ahí cada renglón es un alumno
const countText = (group: StudentDateGroup): string =>
  group.kind === 'other' ? copy.dates(group.entries.length) : copy.students(group.entries.length);

const groupName = (group: StudentDateGroup, today: string): string =>
  `${studentDatesText.dayLabel(group.day, today)}, ${lowerFirst(studentDatesText.dateTitle(group.kind, group.subjectTitle))}`;

const countOf = (groups: readonly StudentDateGroup[]): number =>
  groups.reduce((total, group) => total + group.entries.length, 0);

const shortMonth = new Intl.DateTimeFormat('es-MX', { month: 'short', timeZone: 'UTC' });

/** El mismo texto que usa dayAndTitle después de la coma, para que la frase leída no cambie */
const lowerFirst = (text: string): string =>
  `${text.charAt(0).toLocaleLowerCase('es-MX')}${text.slice(1)}`;

/** La hoja de calendario de cada renglón. Repite a la vista el día que ya dice el título, así que no se lee */
function DayTile({
  day,
  today,
  onTint = false,
}: {
  day: string;
  today: string;
  /** Sobre un renglón ya teñido va en blanco, para que no se pierda */
  onTint?: boolean;
}) {
  return (
    <span
      aria-hidden
      className={cn(
        'grid size-11 shrink-0 place-content-center rounded-md text-center leading-none text-heading',
        onTint ? 'bg-surface' : 'bg-primary-soft',
      )}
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

/** La hoja ya dice el día, así que la fecha larga queda solo para el lector de pantalla */
function GroupTitle({ group, today }: { group: StudentDateGroup; today: string }) {
  return (
    <>
      <span className="sr-only">{studentDatesText.dayLabel(group.day, today)}, </span>
      <span className="inline-block first-letter:uppercase">
        {lowerFirst(studentDatesText.dateTitle(group.kind, group.subjectTitle))}
      </span>
    </>
  );
}

/** Los alumnos de un examen, con la nota que dejó cada uno */
function Entries({ group, className }: { group: StudentDateGroup; className?: string }) {
  return (
    <ul className={cn('m-0 flex list-none flex-col divide-y divide-line p-0', className)}>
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
                <span className="flex min-w-0 flex-col">
                  <span>
                    <GroupTitle group={group} today={today} />
                  </span>
                  <span className="text-sm font-normal text-fg-muted">{countText(group)}</span>
                </span>
              </span>
            }
          >
            <Entries group={group} className="sm:pl-14" />
          </Disclosure>
        </li>
      ))}
    </ul>
  );
}
