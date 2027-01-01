// Tus fechas importantes, en el Calendario de pregrado. El alumno agrega, edita y borra sus parciales, ordinarios,
// extraordinarios y otras fechas. Todo se guarda en el servidor, y sin conexión solo se ve lo último conocido. En el
// formulario el alumno elige quién la ve, sin opción puesta de antemano, y una línea fija dice qué pasa con lo elegido. La nota se pinta como texto, nunca como HTML
import { Ellipsis, Plus } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type Ref,
  type SyntheticEvent,
} from 'react';
import { Link } from 'react-router';
import { screenPath } from '@/app/screens';
import {
  deleteStudentDate,
  instructorSees,
  loadDateSubjects,
  needsCurrentNotice,
  needsNameConsent,
  saveStudentDate,
  studentDateProblem,
  type DateSubject,
  type StudentDate,
  type StudentDateDraft,
  type StudentDateInput,
  type StudentDateSaveResult,
  withdrawNameConsent,
} from '@/data/catalog/studentDates';
import { loadCloud } from '@/data/cloud/client';
import {
  STUDENT_DATE_KINDS,
  STUDENT_DATE_LIMITS,
  type StudentDateKind,
} from '@/data/schemas/studentDates';
import { addDays } from '@/engines/studyDay';
import { studentCalendarText } from '@/i18n/lanes/studentCalendar';
import { studentDatesText } from '@/i18n/lanes/studentDates';
import { cn } from '@/ui/cn';
import { Button } from '@/ui/components/button';
import { Menu, MenuItem } from '@/ui/components/menu';
import { Card, CardTitle } from '@/ui/components/card';
import { Disclosure } from '@/ui/components/disclosure';
import { CheckboxField, SelectField, TextField } from '@/ui/components/field';
import { RadioCards } from '@/ui/components/radio-cards';
import { canSaveDates, type StudentDatesState } from './useStudentDates';

const text = studentDatesText.calendar;
const formText = text.form;

type Draft = StudentDateDraft;
/** '' es que todavía no elige */
type Visibility = 'visible' | 'private' | '';
type Note = { kind: 'ok' | 'error' | 'hint'; text: string } | null;
const NOTE_TONE = { ok: 'text-success', error: 'text-danger', hint: 'text-fg-muted' } as const;

const failureText = (result: Extract<StudentDateSaveResult, { ok: false }>): string =>
  result.problem ? text.problems[result.problem] : text.saveFailed[result.reason];

/** Las materias del catálogo. null mientras llegan y failed si no se pudieron leer */
function useDateSubjects(online: boolean): {
  subjects: DateSubject[] | null;
  failed: boolean;
  retry: () => void;
} {
  const [state, setState] = useState<{ subjects: DateSubject[] | null; failed: boolean }>({
    subjects: null,
    failed: false,
  });
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!online) return undefined;
    let stopped = false;
    void loadCloud()
      .then((cloud) => (cloud ? loadDateSubjects(cloud) : ({ ok: false } as const)))
      .then((result) => {
        if (stopped) return;
        setState((before) =>
          result.ok
            ? { subjects: result.subjects, failed: false }
            : { subjects: before.subjects, failed: before.subjects === null },
        );
      });
    return () => {
      stopped = true;
    };
  }, [online, tick]);
  return {
    ...state,
    retry: () => {
      setTick((value) => value + 1);
    },
  };
}

/** El enlace al aviso de privacidad, en otra pestaña para no perder lo escrito */
function NoticeLink({ label }: { label: string }) {
  return (
    <Link
      to={screenPath('privacyNotice')}
      target="_blank"
      rel="noopener"
      className="self-start text-sm underline underline-offset-4"
    >
      {label}
      <span className="sr-only"> ({text.notice.newTab})</span>
    </Link>
  );
}

/** Falta aceptar el aviso vigente. Deja leerlo y aceptarlo aquí mismo */
function NoticeNeeded({
  onAccept,
  onDone,
}: {
  onAccept: () => Promise<boolean>;
  onDone: () => void;
}) {
  const [status, setStatus] = useState<'idle' | 'saving' | 'failed'>('idle');
  const accept = async () => {
    setStatus('saving');
    const done = await onAccept();
    setStatus(done ? 'idle' : 'failed');
    if (done) onDone();
  };
  return (
    <section
      aria-labelledby="fechas-aviso"
      className="flex flex-col gap-2 rounded-md border border-line bg-muted p-3"
    >
      <h4 id="fechas-aviso" className="text-sm font-semibold">
        {text.notice.title}
      </h4>
      <p className="text-sm">{text.notice.body}</p>
      <NoticeLink label={text.notice.read} />
      {status === 'failed' ? (
        <p role="alert" className="text-sm text-danger">
          {text.notice.failed}
        </p>
      ) : null}
      <Button
        type="button"
        size="sm"
        className="self-start"
        disabled={status === 'saving'}
        onClick={() => {
          void accept();
        }}
      >
        {status === 'saving' ? text.notice.saving : text.notice.accept}
      </Button>
    </section>
  );
}

/** Lo que Mi día le puede pedir a esta sección */
export interface ImportantDatesHandle {
  /**
   * Abre el formulario con ese día puesto. Con un alta a medias solo le cambia el día, y con otra fecha en edición la
   * conserva. Nunca tira lo escrito
   */
  openNew: (day: string) => void;
}

/** Lo que la sección le pide al formulario abierto */
interface DateFormHandle {
  /** Lleva el foco al formulario y, si es un alta, le pone ese día. Dice si era un alta */
  pickDay: (day: string) => boolean;
}

const newDate = (day: string): Draft => ({
  id: null,
  kind: 'partial',
  subjectId: null,
  day,
  note: '',
  // Sin opción puesta. El alumno elige quién la ve
  isPrivate: null,
});

export function ImportantDates({
  ref,
  state,
  selected,
  today,
}: {
  ref?: Ref<ImportantDatesHandle>;
  state: StudentDatesState;
  /** El día elegido en la rejilla. Es el que trae puesto una fecha nueva, si no ha pasado */
  selected: string;
  today: string;
}) {
  const { dates, consentedAt, noticeAccepted, acceptNotice, online, loading, failure, reload } =
    state;
  const [draft, setDraft] = useState<Draft | null>(null);
  const [asking, setAsking] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<Note>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const form = useRef<DateFormHandle>(null);
  /** Lo mismo que busy, para leerlo desde Mi día sin rehacer lo que se le entrega */
  const working = useRef(false);

  const canSave = canSaveDates(state);
  const upcoming = dates.filter((date) => date.day >= today);
  const past = dates.filter((date) => date.day < today).reverse();

  const open = (next: Draft) => {
    setNote(null);
    setAsking(null);
    setDraft(next);
  };
  const openNew = useCallback((day: string) => {
    // Al terminar de guardar el formulario se cierra, y se llevaría lo que se abriera ahora
    if (working.current) return;
    setAsking(null);
    if (form.current === null) {
      setNote(null);
      setDraft(newDate(day));
      return;
    }
    const isNew = form.current.pickDay(day);
    setNote(isNew ? null : { kind: 'hint', text: studentCalendarText.finishEditing });
  }, []);
  useImperativeHandle(ref, () => ({ openNew }), [openNew]);
  const close = () => {
    setDraft(null);
    setNote((before) => (before?.kind === 'hint' ? null : before));
    // El formulario se va, y el foco regresa a un lugar conocido. El botón está fuera de él y sigue montado
    addButton.current?.focus();
  };

  /** Llama al servidor y dice cómo salió. true si se hizo */
  const run = async (
    action: (
      cloud: NonNullable<Awaited<ReturnType<typeof loadCloud>>>,
    ) => Promise<StudentDateSaveResult>,
    done: string,
  ): Promise<boolean> => {
    working.current = true;
    setBusy(true);
    setNote(null);
    const cloud = await loadCloud();
    const result: StudentDateSaveResult = cloud
      ? await action(cloud)
      : { ok: false, reason: 'unavailable' };
    working.current = false;
    setBusy(false);
    setNote(result.ok ? { kind: 'ok', text: done } : { kind: 'error', text: failureText(result) });
    // Si ya no existía, se vuelve a leer para quitarla de la lista. Si la aceptación se retiró en otro equipo o
    // falta la del aviso, para que el formulario la pida
    if (
      result.ok ||
      result.reason === 'not_found' ||
      result.problem === 'consent_required' ||
      result.problem === 'notice_required'
    ) {
      reload();
    }
    return result.ok;
  };

  const save = async (input: StudentDateInput) => {
    if (await run((cloud) => saveStudentDate(cloud, input), text.saved)) close();
  };
  const remove = async (id: string) => {
    if (await run((cloud) => deleteStudentDate(cloud, id), text.removed)) {
      setAsking(null);
      addButton.current?.focus();
    }
  };
  const withdraw = async () => {
    if (await run(withdrawNameConsent, text.consent.withdrawn)) {
      setDraft(null);
      addButton.current?.focus();
    }
  };

  const row = (date: StudentDate) => (
    <DateRow
      key={date.id}
      date={date}
      today={today}
      disabled={!canSave || busy}
      asking={asking === date.id}
      onEdit={() => {
        const { subjectTitle: _title, ...input } = date;
        open(input);
      }}
      onAsk={(next) => {
        setNote(null);
        setDraft(null);
        setAsking(next ? date.id : null);
      }}
      onRemove={() => {
        void remove(date.id);
      }}
    />
  );

  return (
    <Card lift={false} aria-labelledby="fechas-importantes" className="flex flex-col gap-3">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1">
        <CardTitle id="fechas-importantes" className="group-title">
          {text.title}
        </CardTitle>
        <Button
          ref={addButton}
          type="button"
          variant="secondary"
          size="sm"
          // Sin busy, porque al terminar de guardar el foco regresa aquí y un botón apagado no lo recibe
          disabled={!canSave}
          onClick={() => {
            openNew(selected >= today ? selected : today);
          }}
        >
          <Plus aria-hidden />
          {text.add}
        </Button>
        <p className="text-sm text-fg-muted max-sm:col-span-2">{text.lead}</p>
      </div>

      {!online ? (
        <p role="status" className="text-sm font-semibold">
          {dates.length === 0 ? text.offlineEmpty : text.offline}
        </p>
      ) : failure !== null ? (
        <div className="flex flex-wrap items-center gap-2">
          <p role="alert" className="text-sm text-danger">
            {text.loadFailed[failure]}
          </p>
          <Button type="button" variant="ghost" size="sm" onClick={reload}>
            {text.retry}
          </Button>
        </div>
      ) : null}
      {note ? (
        <p
          role={note.kind === 'error' ? 'alert' : 'status'}
          className={cn('text-sm', NOTE_TONE[note.kind])}
        >
          {note.text}
        </p>
      ) : null}

      {draft ? (
        <DateForm
          key={draft.id ?? 'nueva'}
          ref={form}
          initial={draft}
          // El título de la materia de una fecha de un curso que ya no está en el catálogo
          current={dates.find((date) => date.id === draft.id) ?? null}
          consented={consentedAt !== null}
          noticeAccepted={noticeAccepted}
          onAcceptNotice={acceptNotice}
          today={today}
          online={online}
          busy={busy}
          canSave={canSave}
          onSave={(input) => {
            void save(input);
          }}
          onCancel={close}
        />
      ) : null}

      {loading && dates.length === 0 ? (
        <p role="status" className="text-sm text-fg-muted">
          {text.loading}
        </p>
      ) : upcoming.length > 0 ? (
        <ul aria-label={text.listLabel} className="flex flex-col divide-y divide-line">
          {upcoming.map(row)}
        </ul>
      ) : online && failure === null ? (
        <p className="text-sm text-fg-muted">{text.empty}</p>
      ) : null}
      {past.length > 0 ? (
        <Disclosure title={text.past} summary={String(past.length)}>
          <ul aria-label={text.past} className="flex flex-col divide-y divide-line">
            {past.map(row)}
          </ul>
        </Disclosure>
      ) : null}
      {/* Con el permiso dado y sin el aviso vigente, el instructor ve el alias. Se dice y se puede aceptar aquí */}
      {consentedAt !== null && !noticeAccepted && draft === null && canSave ? (
        <NoticeNeeded
          onAccept={acceptNotice}
          onDone={() => {
            setNote({ kind: 'ok', text: text.notice.done });
            addButton.current?.focus();
          }}
        />
      ) : null}
      {consentedAt !== null ? (
        <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3">
          <p className="min-w-0 flex-1 basis-56 text-sm text-fg-muted">
            {text.consent.accepted(consentedAt)}
          </p>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={!canSave || busy}
            onClick={() => {
              void withdraw();
            }}
          >
            {text.consent.withdraw}
          </Button>
        </div>
      ) : null}
    </Card>
  );
}

function DateRow({
  date,
  today,
  disabled,
  asking,
  onEdit,
  onAsk,
  onRemove,
}: {
  date: StudentDate;
  today: string;
  disabled: boolean;
  /** Está preguntando si de verdad se borra */
  asking: boolean;
  onEdit: () => void;
  onAsk: (next: boolean) => void;
  onRemove: () => void;
}) {
  const day = studentDatesText.dayLabel(date.day, today);
  const title = studentDatesText.dateTitle(date.kind, date.subjectTitle);
  const what = studentDatesText.dayAndTitle(day, title);
  return (
    <li className="flex flex-col gap-2 py-2.5">
      <div className="flex items-center gap-x-4">
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="text-sm">
            <strong>{day}</strong>, {title}
          </span>
          {date.note === '' ? null : (
            <span className="text-sm break-words text-fg-muted">{date.note}</span>
          )}
          <span className="text-xs text-fg-muted">
            {instructorSees(date) ? text.seenByInstructor : text.onlyMe}
          </span>
        </span>
        {/* En el teléfono las dos acciones van en un menú, para que la fecha no gaste otro renglón */}
        <span className="sm:hidden">
          <Menu
            trigger={
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="-mr-2 text-fg-muted"
                disabled={disabled}
                aria-label={text.moreFor(what)}
              >
                <Ellipsis aria-hidden />
              </Button>
            }
          >
            <MenuItem onSelect={onEdit}>{text.edit}</MenuItem>
            <MenuItem
              danger
              onSelect={() => {
                onAsk(true);
              }}
            >
              {text.remove}
            </MenuItem>
          </Menu>
        </span>
        <span className="flex gap-1 max-sm:hidden">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={disabled}
            aria-label={text.editFor(what)}
            onClick={onEdit}
          >
            {text.edit}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={disabled}
            aria-label={text.removeFor(what)}
            aria-expanded={asking}
            onClick={() => {
              onAsk(!asking);
            }}
          >
            {text.remove}
          </Button>
        </span>
      </div>
      {asking ? (
        <div className="flex flex-wrap items-center gap-2">
          <p role="status" className="text-sm">
            {text.confirmRemove(what)}
          </p>
          <Button type="button" variant="danger" size="sm" disabled={disabled} onClick={onRemove}>
            {text.confirmYes}
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => {
              onAsk(false);
            }}
          >
            {text.confirmNo}
          </Button>
        </div>
      ) : null}
    </li>
  );
}

function DateForm({
  ref,
  initial,
  current,
  consented,
  noticeAccepted,
  onAcceptNotice,
  today,
  online,
  busy,
  canSave,
  onSave,
  onCancel,
}: {
  ref: Ref<DateFormHandle>;
  initial: Draft;
  /** La fecha como está guardada, si se edita */
  current: StudentDate | null;
  /** Ya aceptó que el instructor vea su nombre completo */
  consented: boolean;
  /** Ya aceptó el aviso de privacidad vigente */
  noticeAccepted: boolean;
  onAcceptNotice: () => Promise<boolean>;
  today: string;
  online: boolean;
  busy: boolean;
  canSave: boolean;
  onSave: (input: StudentDateInput) => void;
  onCancel: () => void;
}) {
  const [draft, setDraft] = useState(initial);
  const [checked, setChecked] = useState(false);
  // La casilla nunca viene marcada, y se quita si el alumno cambia de opción
  const [accepted, setAccepted] = useState(false);
  const { subjects, failed, retry } = useDateSubjects(online);
  const heading = useRef<HTMLHeadingElement>(null);
  // Al abrirse, quien usa teclado o lector de pantalla llega al formulario
  useEffect(() => {
    heading.current?.focus();
  }, []);

  const change = (patch: Partial<Draft>) => {
    setDraft((before) => ({ ...before, ...patch }));
  };
  useImperativeHandle(
    ref,
    () => ({
      pickDay: (day) => {
        const isNew = initial.id === null;
        if (isNew) setDraft((before) => ({ ...before, day }));
        heading.current?.focus();
        return isNew;
      },
    }),
    [initial.id],
  );
  const needsConsent = needsNameConsent(draft, current, consented);
  const needsNotice = needsCurrentNotice(draft, noticeAccepted);
  const found =
    studentDateProblem(draft, today) ??
    (needsNotice ? 'notice_required' : needsConsent && !accepted ? 'consent_required' : null);
  const problem = checked ? found : null;
  const errorFor = (...problems: (typeof problem)[]) =>
    problem !== null && problems.includes(problem) ? text.problems[problem] : null;

  // Sin materia no hay instructor que la vea, y eso solo pasa en «Otro». En un examen la materia es obligatoria, así que
  // al elegir «visible» ya se le dice que su instructor la verá, aunque todavía no la haya elegido
  const audience =
    draft.isPrivate === null
      ? studentDatesText.audience.undecided
      : draft.isPrivate || (draft.kind === 'other' && draft.subjectId === null)
        ? studentDatesText.audience.onlyMe
        : consented || needsConsent || draft.subjectId === null
          ? studentDatesText.audience.instructor
          : studentDatesText.audience.instructorAlias;
  const visibility: Visibility =
    draft.isPrivate === null ? '' : draft.isPrivate ? 'private' : 'visible';
  const visibilityError = errorFor('invalid_private');
  const consentError = errorFor('notice_required', 'consent_required');
  const options = [...(subjects ?? [])];
  const ownId = current?.subjectId ?? null;
  const ownTitle = current?.subjectTitle ?? null;
  if (ownId !== null && ownTitle !== null && !options.some((subject) => subject.id === ownId)) {
    options.push({ id: ownId, title: ownTitle });
  }
  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    setChecked(true);
    const { isPrivate } = draft;
    if (!canSave || busy || isPrivate === null || found !== null) return;
    onSave({ ...draft, isPrivate, note: draft.note.trim(), acceptName: needsConsent && accepted });
  };

  return (
    <form
      noValidate
      aria-labelledby="fecha-formulario"
      onSubmit={submit}
      className="flex flex-col gap-3 border-y border-line py-4"
    >
      <h3
        ref={heading}
        id="fecha-formulario"
        tabIndex={-1}
        className="text-base font-bold outline-none"
      >
        {initial.id === null ? formText.newTitle : formText.editTitle}
      </h3>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <SelectField
          label={formText.kind}
          value={draft.kind}
          onChange={(event) => {
            change({ kind: event.target.value as StudentDateKind });
          }}
          options={STUDENT_DATE_KINDS.map((kind) => ({
            value: kind,
            label: kind === 'other' ? formText.kindOther : studentDatesText.kinds[kind],
          }))}
        />
        <SelectField
          label={formText.subject}
          value={draft.subjectId ?? ''}
          error={errorFor('subject_required')}
          onChange={(event) => {
            change({ subjectId: event.target.value === '' ? null : event.target.value });
          }}
          options={[
            {
              value: '',
              label: draft.kind === 'other' ? formText.subjectNone : formText.subjectChoose,
            },
            ...options.map((subject) => ({ value: subject.id, label: subject.title })),
          ]}
        />
        <TextField
          type="date"
          label={formText.day}
          value={draft.day}
          min={addDays(today, -STUDENT_DATE_LIMITS.daysBack)}
          max={addDays(today, STUDENT_DATE_LIMITS.daysAhead)}
          error={errorFor('invalid_day')}
          onChange={(event) => {
            change({ day: event.target.value });
          }}
        />
      </div>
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
      <TextField
        label={formText.note}
        hint={formText.noteHint(STUDENT_DATE_LIMITS.noteMax)}
        maxLength={STUDENT_DATE_LIMITS.noteMax}
        autoComplete="off"
        value={draft.note}
        error={errorFor('invalid_note')}
        onChange={(event) => {
          change({ note: event.target.value });
        }}
      />
      <RadioCards<Visibility>
        legend={formText.visibility}
        value={visibility}
        options={[
          { value: 'visible', label: formText.visible },
          { value: 'private', label: formText.onlyMe },
        ]}
        onValueChange={(next) => {
          change({ isPrivate: next === 'private' });
          setAccepted(false);
        }}
      />
      {visibilityError ? (
        <p role="alert" className="text-sm text-danger">
          {visibilityError}
        </p>
      ) : null}
      <p role="status" className="text-sm font-semibold">
        {audience}
      </p>
      {needsNotice && canSave ? (
        <NoticeNeeded
          onAccept={onAcceptNotice}
          onDone={() => {
            heading.current?.focus();
          }}
        />
      ) : null}
      {needsConsent ? (
        <div className="flex flex-col gap-1">
          <CheckboxField
            label={formText.accept}
            hint={formText.acceptHint}
            checked={accepted}
            onChange={(event) => {
              setAccepted(event.target.checked);
            }}
          />
          <NoticeLink label={formText.readNotice} />
        </div>
      ) : null}
      {consentError ? (
        <p role="alert" className="text-sm text-danger">
          {consentError}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm" disabled={!canSave || busy}>
          {busy ? formText.saving : formText.save}
        </Button>
        <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={onCancel}>
          {formText.cancel}
        </Button>
      </div>
    </form>
  );
}
