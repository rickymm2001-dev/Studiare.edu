// El detalle de una fecha al tocarla. Dice todo lo que tiene y deja cambiar sin abrir el formulario lo que se cambia de un
// toque, el color, si ya se hizo y si su instructor la ve. Sin conexión solo se lee
import {
  CalendarDays,
  Clock,
  Eye,
  EyeOff,
  GraduationCap,
  Pencil,
  StickyNote,
  Trash2,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { sharedExam, type CalendarDate } from '@/data/catalog/studentDates';
import { isExamKind, type DateColor } from '@/data/schemas/studentDates';
import { daysBetween } from '@/engines/studyDay';
import { calendarDatesText } from '@/i18n/lanes/calendarDates';
import { studentCalendarText } from '@/i18n/lanes/studentCalendar';
import { studentDatesText } from '@/i18n/lanes/studentDates';
import { cn } from '@/ui/cn';
import { Button } from '@/ui/components/button';
import { CheckboxField } from '@/ui/components/field';
import { SUBJECT_TONE_CLASSES } from '@/ui/tones';
import { ColorDots } from './ColorDots';
import { dateTone, nameOf } from './dateMarks';
import { longDay } from './dayFormat';
import { KindMark } from './KindMark';

const text = calendarDatesText.detail;

export function DateDetail({
  date,
  today,
  editable,
  close,
  onEdit,
  onRemove,
  onColor,
  onDone,
  onShare,
}: {
  date: CalendarDate;
  today: string;
  editable: boolean;
  /** El botón de cerrar, si quien lo enseña no trae el suyo */
  close: ReactNode;
  onEdit: () => void;
  onRemove: () => void;
  onColor: (color: DateColor | null) => void;
  onDone: (done: boolean) => void;
  onShare: (share: boolean) => void;
}) {
  const exam = isExamKind(date.kind);
  const shared = sharedExam(date);
  const done = date.kind === 'pending' && date.doneAt !== null;
  const days = daysBetween(today, date.day);
  const name = nameOf(date);
  return (
    <div className="flex flex-col gap-3.5">
      <div className="flex items-center gap-1">
        <span
          className={cn(
            'mr-auto inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-sm font-semibold',
            SUBJECT_TONE_CLASSES[dateTone(date)].chip,
          )}
        >
          <KindMark kind={date.kind} done={done} />
          {studentDatesText.kinds[date.kind]}
        </span>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          disabled={!editable}
          aria-label={studentDatesText.calendar.editFor(name)}
          onClick={onEdit}
        >
          <Pencil aria-hidden />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="text-danger hover:bg-danger-soft"
          disabled={!editable}
          aria-label={studentDatesText.calendar.removeFor(name)}
          onClick={onRemove}
        >
          <Trash2 aria-hidden />
        </Button>
        {close}
      </div>
      <h3
        className={cn(
          'text-xl leading-tight font-extrabold tracking-tight break-words text-heading',
          done && 'text-fg-muted line-through',
        )}
      >
        {name}
      </h3>
      <ul className="flex flex-col gap-2 text-base">
        <Line icon={<CalendarDays />}>
          <span className="first-letter:uppercase">{longDay(date.day)}</span>
          {done ? null : (
            <span className="text-sm text-fg-muted">
              {days < 0 ? text.past(-days) : studentCalendarText.next.left(days)}
            </span>
          )}
        </Line>
        <Line icon={<Clock />}>
          {date.startsAt === null
            ? calendarDatesText.allDay
            : calendarDatesText.timeRange(date.startsAt, date.endsAt)}
        </Line>
        {date.subjectTitle === null ? null : (
          <Line icon={<GraduationCap />}>{date.subjectTitle}</Line>
        )}
        {date.note === '' ? null : <Line icon={<StickyNote />}>{date.note}</Line>}
        {exam ? null : <Line icon={<EyeOff />}>{studentDatesText.calendar.onlyMe}</Line>}
        {exam && !editable ? (
          <Line icon={shared ? <Eye /> : <EyeOff />}>
            {shared ? studentDatesText.calendar.seenByInstructor : studentDatesText.calendar.onlyMe}
          </Line>
        ) : null}
      </ul>
      {exam && editable ? (
        <CheckboxField
          className="rounded-md bg-muted p-3"
          label={calendarDatesText.form.share}
          hint={
            shared ? studentDatesText.calendar.seenByInstructor : calendarDatesText.form.shareOff
          }
          checked={shared}
          onChange={(event) => {
            onShare(event.target.checked);
          }}
        />
      ) : null}
      <ColorDots
        value={date.color}
        subjectTitle={date.subjectTitle}
        disabled={!editable}
        onChange={onColor}
      />
      {date.kind === 'pending' ? (
        <Button
          type="button"
          variant={done ? 'light' : 'tint'}
          disabled={!editable}
          onClick={() => {
            onDone(!done);
          }}
        >
          {done ? text.markOpen : text.markDone}
        </Button>
      ) : null}
    </div>
  );
}

function Line({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <li className="flex items-start gap-3">
      <span
        aria-hidden
        className="grid h-6 w-4.5 shrink-0 place-items-center text-fg-muted [&_svg]:size-4"
      >
        {icon}
      </span>
      <span className="flex min-w-0 flex-col break-words">{children}</span>
    </li>
  );
}
