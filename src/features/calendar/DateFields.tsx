// Los campos de una fecha. Los usan el alta rápida, apretados y con un ícono al frente, y el cajón, con sus etiquetas a la
// vista y la nota. El tipo de examen va en fichas, porque son tres y así se ven todas. La casilla del instructor es una sola y
// sale solo en un examen. La primera vez pide la aceptación, con la misma frase que guarda el servidor. Nunca viene marcada
import { CalendarDays, GraduationCap, Palette } from 'lucide-react';
import { useId, useRef, type ReactNode } from 'react';
import type { CalendarDate, StudentDateProblem } from '@/data/catalog/studentDates';
import {
  EXAM_KINDS,
  isExamKind,
  STUDENT_DATE_LIMITS,
  type ExamKind,
} from '@/data/schemas/studentDates';
import { addDays } from '@/engines/studyDay';
import { calendarDatesText } from '@/i18n/lanes/calendarDates';
import { studentDatesText } from '@/i18n/lanes/studentDates';
import { cn } from '@/ui/cn';
import { Button } from '@/ui/components/button';
import { CheckboxField, SelectField, TextAreaField, TextField } from '@/ui/components/field';
import { SegmentedControl } from '@/ui/components/segmented';
import { ColorDots } from './ColorDots';
import { groupOf, withGroup, withStart, type DateDraft, type DateGroup } from './dateDraft';
import { NoticeLink, NoticeNeeded } from './DateNotice';
import type { DateSubjects } from './useDateSubjects';

const text = calendarDatesText.form;
const formText = studentDatesText.calendar.form;
const GROUPS = (['exam', 'pending', 'other'] as const).map((value) => ({
  value,
  label: calendarDatesText.groups[value],
}));
/** El select y los campos más bajos, para que el alta rápida quepa junto al calendario. Con el dedo miden lo de siempre */
const DENSE =
  '[&_input]:px-3 pointer-fine:[&_input]:min-h-10 [&_select]:pl-3 pointer-fine:[&_select]:min-h-10';

export interface DateFieldsProps {
  draft: DateDraft;
  /** La fecha como está guardada, si se edita */
  before: CalendarDate | null;
  onChange: (draft: DateDraft) => void;
  /** Lo que falta corregir, después de intentar guardar */
  problem: StudentDateProblem | null;
  subjects: DateSubjects;
  /** Lo que falta aceptar para que el instructor lo vea */
  needs: { notice: boolean; name: boolean };
  /** Verá el nombre completo y no el alias */
  seesName: boolean;
  accepted: boolean;
  onAccepted: (accepted: boolean) => void;
  onAcceptNotice: () => Promise<boolean>;
  today: string;
  /** El alta rápida */
  compact: boolean;
  /** El botón de cerrar de la burbuja, que va junto al título. null si quien los enseña ya trae el suyo */
  close?: ReactNode;
}

function Row({
  icon,
  compact,
  children,
}: {
  icon: ReactNode;
  compact: boolean;
  children: ReactNode;
}) {
  if (!compact) return <>{children}</>;
  return (
    <div className="flex items-start gap-3">
      <span
        aria-hidden
        className="grid h-10 w-4.5 shrink-0 place-items-center text-fg-muted pointer-coarse:h-12"
      >
        {icon}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-2">{children}</div>
    </div>
  );
}

/** Qué examen es, en fichas de las que se elige una */
function ExamKinds({
  value,
  error,
  compact,
  onChange,
}: {
  value: ExamKind;
  error: string | null;
  compact: boolean;
  onChange: (kind: ExamKind) => void;
}) {
  const name = useId();
  return (
    <fieldset className="flex min-w-0 flex-col">
      <legend className={cn('mb-1.5 text-base font-semibold text-fg', compact && 'sr-only')}>
        {text.examKind}
      </legend>
      <div className="flex flex-wrap gap-1.5">
        {EXAM_KINDS.map((kind) => (
          <label key={kind} className="cursor-pointer">
            <input
              type="radio"
              name={name}
              className="peer sr-only"
              checked={value === kind}
              aria-invalid={error !== null && value === kind ? true : undefined}
              onChange={() => {
                onChange(kind);
              }}
            />
            {/* La forma de las fichas de filtro de la app */}
            <span className="press inline-flex min-h-10 items-center rounded-full border border-line px-3.5 text-sm font-semibold outline-offset-2 peer-checked:border-indicator peer-checked:bg-primary-soft peer-checked:text-heading peer-focus-visible:outline-3 peer-focus-visible:outline-focus hover:border-indicator pointer-coarse:min-h-touch">
              {studentDatesText.kinds[kind]}
            </span>
          </label>
        ))}
      </div>
      {error === null ? null : (
        <p role="alert" className="mt-1.5 text-sm text-danger">
          {error}
        </p>
      )}
    </fieldset>
  );
}

export function DateFields({
  draft,
  before,
  onChange,
  problem,
  subjects: { subjects, failed, retry },
  needs,
  seesName,
  accepted,
  onAccepted,
  onAcceptNotice,
  today,
  compact,
  close = null,
}: DateFieldsProps) {
  const sharing = useRef<HTMLDivElement>(null);
  const examKind = isExamKind(draft.kind) ? draft.kind : null;
  const exam = examKind !== null;
  const group = groupOf(draft.kind);
  const errorFor = (...problems: StudentDateProblem[]) =>
    problem !== null && problems.includes(problem)
      ? studentDatesText.calendar.problems[problem]
      : null;
  const change = (patch: Partial<DateDraft>) => {
    onChange({ ...draft, ...patch });
  };
  const options = [...(subjects ?? [])];
  // La materia de una fecha de un curso que ya no está en el catálogo
  const ownId = before?.subjectId ?? null;
  const ownTitle = before?.subjectTitle ?? null;
  if (ownId !== null && ownTitle !== null && !options.some((subject) => subject.id === ownId)) {
    options.push({ id: ownId, title: ownTitle });
  }
  const subjectTitle = options.find((subject) => subject.id === draft.subjectId)?.title ?? null;
  const consentError = errorFor('notice_required', 'consent_required');
  const dense = compact ? DENSE : '';

  return (
    <div className={cn('flex flex-col', compact ? 'gap-3' : 'gap-5')}>
      <div className="flex items-start gap-1">
        <TextField
          label={group === 'pending' ? text.title : text.titleOptional}
          labelHidden={compact}
          className="min-w-0 flex-1"
          placeholder={text.titlePlaceholder[group]}
          value={draft.title}
          maxLength={STUDENT_DATE_LIMITS.titleMax}
          autoComplete="off"
          required={group === 'pending'}
          error={errorFor('title_required', 'invalid_title')}
          onChange={(event) => {
            change({ title: event.target.value });
          }}
        />
        {close}
      </div>
      <SegmentedControl<DateGroup>
        label={text.group}
        options={GROUPS}
        value={group}
        onChange={(next) => {
          onChange(withGroup(draft, next));
          onAccepted(false);
        }}
        className="flex flex-nowrap"
        itemClassName="flex-1 px-2 pointer-coarse:min-h-touch"
      />

      <Row compact={compact} icon={<GraduationCap className="size-4.5" />}>
        {examKind === null ? null : (
          <ExamKinds
            value={examKind}
            error={errorFor('invalid_kind')}
            compact={compact}
            onChange={(kind) => {
              change({ kind });
            }}
          />
        )}
        <SelectField
          label={formText.subject}
          labelHidden={compact}
          className={dense}
          value={draft.subjectId ?? ''}
          error={errorFor('subject_required', 'invalid_subject')}
          options={[
            { value: '', label: exam ? formText.subjectChoose : formText.subjectNone },
            ...options.map((subject) => ({ value: subject.id, label: subject.title })),
          ]}
          onChange={(event) => {
            change({ subjectId: event.target.value === '' ? null : event.target.value });
          }}
        />
        {failed ? (
          <div className="flex flex-wrap items-center gap-2">
            <p role="alert" className="text-sm text-danger">
              {formText.subjectsFailed}
            </p>
            <Button type="button" variant="ghost" size="sm" onClick={retry}>
              {formText.subjectsRetry}
            </Button>
          </div>
        ) : null}
      </Row>

      <Row compact={compact} icon={<CalendarDays className="size-4.5" />}>
        <div className={cn('flex flex-col', compact ? 'gap-2' : 'gap-3')}>
          {/* En el alta rápida van en un renglón si caben */}
          <div className={cn('flex', compact ? 'flex-wrap items-start gap-x-3' : 'flex-col gap-3')}>
            <TextField
              type="date"
              label={formText.day}
              labelHidden={compact}
              className={cn(dense, compact && 'min-w-0 flex-1 basis-34')}
              value={draft.day}
              min={addDays(today, -STUDENT_DATE_LIMITS.daysBack)}
              max={addDays(today, STUDENT_DATE_LIMITS.daysAhead)}
              error={errorFor('invalid_day')}
              onChange={(event) => {
                change({ day: event.target.value });
              }}
            />
            <CheckboxField
              label={calendarDatesText.allDay}
              className={compact ? 'shrink-0 pt-2 pointer-coarse:pt-3' : ''}
              checked={draft.allDay}
              onChange={(event) => {
                change({ allDay: event.target.checked });
              }}
            />
          </div>
          {draft.allDay ? null : (
            <div className="grid grid-cols-2 gap-3">
              <TextField
                type="time"
                label={text.startsAt}
                className={dense}
                value={draft.startsAt}
                aria-invalid={problem === 'invalid_time' ? true : undefined}
                onChange={(event) => {
                  onChange(withStart(draft, event.target.value));
                }}
              />
              <TextField
                type="time"
                label={compact ? text.endsAt : text.endsOptional}
                className={dense}
                value={draft.endsAt}
                aria-invalid={problem === 'invalid_time' ? true : undefined}
                onChange={(event) => {
                  change({ endsAt: event.target.value });
                }}
              />
            </div>
          )}
          {errorFor('invalid_time') ? (
            <p role="alert" className="text-sm text-danger">
              {errorFor('invalid_time')}
            </p>
          ) : null}
        </div>
      </Row>

      <Row compact={compact} icon={<Palette className="size-4.5" />}>
        <div className="flex flex-col gap-1">
          {compact ? null : (
            <p aria-hidden className="text-base font-semibold text-fg">
              {text.color}
            </p>
          )}
          <ColorDots
            value={draft.color}
            subjectTitle={subjectTitle}
            needsSubject={exam}
            onChange={(color) => {
              change({ color });
            }}
          />
        </div>
      </Row>

      {compact ? null : (
        <TextAreaField
          compact
          label={formText.note}
          hint={formText.noteHint(STUDENT_DATE_LIMITS.noteMax)}
          maxLength={STUDENT_DATE_LIMITS.noteMax}
          value={draft.note}
          error={errorFor('invalid_note')}
          onChange={(event) => {
            change({ note: event.target.value });
          }}
        />
      )}

      {exam ? (
        <div ref={sharing} className="flex flex-col gap-3 rounded-md bg-muted p-3">
          <CheckboxField
            label={text.share}
            hint={!draft.share ? text.shareOff : seesName ? text.shareOn : text.shareAlias}
            checked={draft.share}
            onChange={(event) => {
              change({ share: event.target.checked });
              onAccepted(false);
            }}
          />
          {needs.name ? (
            <div className="flex flex-col gap-1 border-t border-line pt-3">
              <CheckboxField
                label={formText.accept}
                hint={formText.acceptHint}
                checked={accepted}
                onChange={(event) => {
                  onAccepted(event.target.checked);
                }}
              />
              <NoticeLink label={formText.readNotice} />
            </div>
          ) : null}
        </div>
      ) : (
        <p className="text-sm text-fg-muted">{text.onlyYou}</p>
      )}
      {exam && needs.notice ? (
        <NoticeNeeded
          onAccept={onAcceptNotice}
          onDone={() => {
            // El bloque se va con su botón, y el foco pasa a la casilla que lo pidió
            sharing.current?.querySelector('input')?.focus();
          }}
        />
      ) : null}
      {consentError ? (
        <p role="alert" className="text-sm text-danger">
          {consentError}
        </p>
      ) : null}
    </div>
  );
}
