// Seguimiento por WhatsApp y Meet, del lado del instructor y del admin, con la forma de Cursos y precios. A la izquierda los
// cursos con su estado, y a la derecha la hoja del curso elegido. Arriba el interruptor Prendido o Apagado, que el
// instructor cambia con un clic y se guarda solo. Abajo sus datos en dos columnas (WhatsApp y sesión en Meet) y la
// tabla de los grupos que arman los alumnos. La base decide quién puede cambiar qué (el admin o el instructor del curso).
// Un grupo se renombra, pierde a un integrante o se deshace desde su renglón, con confirmación y una nota para la bitácora
// Lo tecleado y sin guardar avisa con useUnsavedChanges, como el resto del panel del instructor, y elegir otro curso con
// cambios pregunta antes, porque la hoja se vuelve a montar con el curso nuevo y lo escrito se perdería
import { Check, MessageCircle, Pencil, Power, Trash2, UserMinus, Users, Video } from 'lucide-react';
import { useCallback, useId, useRef, useState, type ReactNode, type SyntheticEvent } from 'react';
import type {
  CourseSupportApi,
  SaveSupportFailure,
  StaffGroupFailure,
  StaffGroupMembersResult,
  StaffStudyGroup,
  StaffSupportSettings,
} from '@/data/catalog/courseSupport';
import { ActionNote, ConfirmPanel, Panel } from '@/features/admin/CourseAdminShared';
import { MoreButton } from '@/features/admin/prices/MoreButton';
import { statusTone } from '@/features/admin/tableStyles';
import { UnsavedScope } from '@/features/instructor/unsavedChanges';
import { useUnsavedChanges } from '@/features/instructor/useUnsavedChanges';
import { UnsavedChangesAlert } from '@/features/shared/UnsavedChangesAlert';
import { useLoaded } from '@/features/store/useLoaded';
import { panelsLaneText } from '@/i18n/lanes/panels';
import { supportLaneText } from '@/i18n/lanes/support';
import { cn } from '@/ui/cn';
import { Button } from '@/ui/components/button';
import { SelectField, TextField } from '@/ui/components/field';
import { Menu, MenuItem } from '@/ui/components/menu';
import { segmentedItem, segmentedList } from '@/ui/components/segmented-classes';
import { LoadingState } from '@/ui/states/states';
import { defaultCourseSupportApi } from './api';

const text = supportLaneText.staff;

/** Los campos más bajos y con letra de 12 px en la computadora. En el teléfono conservan el alto que pide el dedo */
const compactFields =
  '[&_label]:text-sm [&_input]:min-h-10 [&_select]:min-h-10 max-sm:[&_input]:min-h-touch max-sm:[&_select]:min-h-touch';

/** Quién abre el panel. El instructor da el seguimiento de sus cursos y el admin lo prende o lo apaga en todos */
export type StaffAudience = 'instructor' | 'admin';

/**
 * Los textos que cambian según quién lo abre. Lo demás del panel es igual para los dos. Los avisos de la sesión y del
 * dispositivo sí le hablan de lo suyo a cualquiera de los dos
 */
type StaffVoice = Record<
  | 'title'
  | 'description'
  | 'coursesLabel'
  | 'noSubjects'
  | 'turnedOn'
  | 'turnedOff'
  | 'offHint'
  | 'noLiveNotice'
  | 'saved'
  | 'credentialHint'
  | 'serviceHours'
  | 'liveUrlHint',
  string
> & { replyPreview: (window: string) => string; errors: { needs_whatsapp: string } };

const voices: Record<StaffAudience, StaffVoice> = {
  instructor: text,
  admin: supportLaneText.staffAdmin,
};

export interface StaffSubject {
  id: string;
  title: string;
}

export interface SupportStaffScreenProps {
  loadSubjects: () => Promise<StaffSubject[] | null>;
  api?: CourseSupportApi;
  /** El instructor si no se dice */
  audience?: StaffAudience;
}

interface SubjectRow extends StaffSubject {
  /** null si no se pudo leer su seguimiento */
  settings: StaffSupportSettings | null;
}

function Retry({ onRetry }: { onRetry: () => void }) {
  return (
    <p role="alert" className="m-0 flex flex-wrap items-center gap-3 text-sm text-danger">
      {text.errors.loadFailed}
      <Button type="button" size="sm" variant="secondary" onClick={onRetry}>
        {supportLaneText.mine.errors.retry}
      </Button>
    </p>
  );
}

export function SupportStaffScreen({
  loadSubjects,
  api = defaultCourseSupportApi,
  audience = 'instructor',
}: SupportStaffScreenProps) {
  const voice = voices[audience];
  const loadAll = useCallback(async (): Promise<SubjectRow[] | null> => {
    const subjects = await loadSubjects();
    if (subjects === null) return null;
    return Promise.all(
      subjects.map(async (subject) => {
        const result = await api.loadStaff(subject.id);
        return { ...subject, settings: result.ok ? result.settings : null };
      }),
    );
  }, [api, loadSubjects]);
  const { state, retry } = useLoaded(loadAll);
  const [chosen, setChosen] = useState<string | null>(null);
  // Lo guardado en esta visita, para que la lista de la izquierda diga el estado nuevo sin volver a cargar
  const [saved, setSaved] = useState<Record<string, StaffSupportSettings>>({});
  // Si la hoja del curso abierto tiene algo tecleado y sin guardar, y el curso que se quiso abrir mientras tanto
  const [sheetDirty, setSheetDirty] = useState(false);
  const [pending, setPending] = useState<string | null>(null);

  let body: ReactNode;
  if (state.status === 'loading') body = <LoadingState label={text.loading} />;
  else if (state.status === 'error' || state.value === null) body = <Retry onRetry={retry} />;
  else if (state.value.length === 0) {
    body = <p className="m-0 text-sm text-fg-muted">{voice.noSubjects}</p>;
  } else {
    const rows = state.value.map((row) => ({ ...row, settings: saved[row.id] ?? row.settings }));
    const current = rows.find((row) => row.id === chosen) ?? rows[0];
    body = current ? (
      <div className="grid items-start gap-4 lg:grid-cols-[14rem_minmax(0,1fr)]">
        <SupportCourseList
          rows={rows}
          current={current.id}
          label={voice.coursesLabel}
          onPick={(id) => {
            if (id === current.id) return;
            // Con cambios sin guardar se pregunta antes. Sin cambios el curso se abre directo
            if (sheetDirty) setPending(id);
            else setChosen(id);
          }}
        />
        {current.settings ? (
          <UnsavedScope onChange={setSheetDirty}>
            <SubjectSheet
              key={current.id}
              subject={current}
              initial={current.settings}
              api={api}
              voice={voice}
              onSaved={(settings) => {
                setSaved((previous) => ({ ...previous, [current.id]: settings }));
              }}
            />
          </UnsavedScope>
        ) : (
          <Retry onRetry={retry} />
        )}
        <UnsavedChangesAlert
          open={pending !== null}
          text={panelsLaneText.instructor.unsaved}
          onStay={() => {
            setPending(null);
          }}
          onLeave={() => {
            setChosen(pending);
            setPending(null);
          }}
        />
      </div>
    ) : null;
  }
  return (
    <Panel title={voice.title} description={voice.description}>
      {body}
    </Panel>
  );
}

function statusOf(settings: StaffSupportSettings | null): { text: string; tone: string } {
  if (settings === null) return { text: text.errors.loadFailed, tone: statusTone.bad };
  if (!settings.active) return { text: text.status.off, tone: statusTone.off };
  return { text: text.status.on, tone: statusTone.ok };
}

function SupportCourseList({
  rows,
  current,
  label,
  onPick,
}: {
  rows: readonly SubjectRow[];
  current: string;
  label: string;
  onPick: (id: string) => void;
}) {
  return (
    <nav aria-label={label} className="flex min-w-0 flex-col gap-2">
      <p className="m-0 text-sm font-semibold text-fg-muted">{label}</p>
      <ul className="m-0 flex list-none gap-2 overflow-x-auto p-0 pb-1 lg:flex-col lg:overflow-visible lg:pb-0">
        {rows.map((row) => {
          const shown = statusOf(row.settings);
          const selected = row.id === current;
          return (
            <li key={row.id} className="max-w-64 shrink-0 lg:max-w-none">
              <button
                type="button"
                aria-current={selected ? 'true' : undefined}
                onClick={() => {
                  onPick(row.id);
                }}
                className={cn(
                  // Con relative, el texto que solo oye el lector de pantalla no se sale de la lista ni ensancha la página
                  'relative flex min-h-touch w-full flex-col items-start justify-center rounded-md border px-3 py-2 text-left',
                  selected
                    ? 'border-indicator bg-primary-soft'
                    : 'border-transparent bg-surface hover:bg-muted',
                )}
              >
                <span
                  className={cn(
                    'text-sm font-bold break-words',
                    row.settings?.active ? 'text-heading' : 'text-fg-muted',
                  )}
                >
                  {row.title}
                </span>
                {/* Prendido es lo normal, así que se marca solo lo que no lo está */}
                <span className={row.settings?.active ? 'sr-only' : cn('text-xs', shown.tone)}>
                  {shown.text}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** Prendido o Apagado, como Curso público o Curso oculto en Cursos y precios. Un clic en el otro lo cambia */
function SupportSwitch({
  course,
  active,
  busy,
  onChange,
}: {
  course: string;
  active: boolean;
  busy: boolean;
  onChange: (active: boolean) => void;
}) {
  const options = [
    { value: true, label: text.on, Icon: Check, on: 'text-success' },
    { value: false, label: text.off, Icon: Power, on: 'text-fg' },
  ] as const;
  return (
    <fieldset className="m-0 min-w-0 border-0 p-0" disabled={busy}>
      <legend className="sr-only">{text.switchLabel(course)}</legend>
      <div className={segmentedList}>
        {options.map((option) => {
          const on = option.value === active;
          return (
            <button
              key={option.label}
              type="button"
              aria-pressed={on}
              onClick={() => {
                if (!on) onChange(option.value);
              }}
              className={cn(
                segmentedItem(on, 'min-h-touch gap-1.5 text-sm font-bold [&_svg]:size-4'),
                on ? option.on : 'text-fg-muted hover:text-fg',
              )}
            >
              {on ? <option.Icon aria-hidden /> : null}
              {option.label}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

/** Un campo de horas que sí se puede vaciar para escribir otro número. Si se queda vacío regresa al que tenía */
function HoursField({
  label,
  value,
  onValue,
}: {
  label: string;
  value: number;
  onValue: (value: number) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <TextField
      label={label}
      type="number"
      min={1}
      max={72}
      value={draft ?? String(value)}
      onChange={(event) => {
        setDraft(event.target.value);
        onValue(numberOr(event.target.value, value));
      }}
      onBlur={() => {
        setDraft(null);
      }}
    />
  );
}

/** Solo un plazo que se puede guardar se enseña como lo leerá el alumno */
const validReplyWindow = (min: number, max: number): boolean => min >= 1 && max <= 72 && min <= max;

const numberOr = (raw: string, fallback: number): number => {
  const value = Number.parseInt(raw, 10);
  return Number.isFinite(value) ? value : fallback;
};

const trimmed = (form: StaffSupportSettings): StaffSupportSettings => ({
  ...form,
  whatsapp: form.whatsapp.trim(),
  serviceHours: form.serviceHours.trim(),
  liveUrl: form.liveUrl.trim(),
  liveTime: form.liveTime.trim(),
  instructorCredential: form.instructorCredential.trim(),
});

const sameSettings = (a: StaffSupportSettings, b: StaffSupportSettings) =>
  JSON.stringify(a) === JSON.stringify(b);

/**
 * La sesión semanal lleva día y hora juntos o ninguno de los dos, que es lo que pide la base. true si solo hay uno, y
 * entonces no se guarda y se dice Elige día y hora juntos
 */
const halfLiveSlot = (weekday: number | null, time: string): boolean =>
  (weekday === null) !== (time.trim() === '');

type Note = { ok: boolean; message: string } | null;

function ColumnTitle({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <h4 className="m-0 inline-flex items-center gap-2 text-lg font-bold text-fg [&_svg]:size-4 [&_svg]:text-primary-ink">
      {icon}
      {children}
    </h4>
  );
}

function SubjectSheet({
  subject,
  initial,
  api,
  voice,
  onSaved,
}: {
  subject: StaffSubject;
  initial: StaffSupportSettings;
  api: CourseSupportApi;
  voice: StaffVoice;
  onSaved: (settings: StaffSupportSettings) => void;
}) {
  // stored es lo que tiene la base; form, lo que el instructor está tecleando
  const [stored, setStored] = useState(initial);
  const [form, setForm] = useState(initial);
  const [busy, setBusy] = useState<'switch' | 'save' | null>(null);
  const [switchNote, setSwitchNote] = useState<Note>(null);
  const [note, setNote] = useState<Note>(null);
  const titleId = `seguimiento-${subject.id}`;
  const timeHintId = useId();
  const thresholdHintId = useId();
  const dirty = !sameSettings(trimmed({ ...form, active: stored.active }), stored);
  useUnsavedChanges(dirty);

  const set = <K extends keyof StaffSupportSettings>(key: K, value: StaffSupportSettings[K]) => {
    setForm((previous) => ({ ...previous, [key]: value }));
    setNote(null);
  };

  const errorOf = (reason: SaveSupportFailure) =>
    reason === 'needs_whatsapp' ? voice.errors.needs_whatsapp : text.errors[reason];

  // El interruptor guarda lo que ya está en la base con el estado nuevo, sin llevarse lo que se esté tecleando
  const flip = async (active: boolean) => {
    setBusy('switch');
    setSwitchNote(null);
    const next = { ...stored, active };
    const result = await api.saveStaff(subject.id, next);
    setBusy(null);
    if (result.ok) {
      setStored(next);
      setForm((previous) => ({ ...previous, active }));
      onSaved(next);
      setSwitchNote({ ok: true, message: active ? voice.turnedOn : voice.turnedOff });
    } else {
      setSwitchNote({ ok: false, message: errorOf(result.reason) });
    }
  };

  const save = async (event: SyntheticEvent) => {
    event.preventDefault();
    if (halfLiveSlot(form.liveWeekday, form.liveTime)) {
      setNote({ ok: false, message: text.errors.day_and_time });
      return;
    }
    setBusy('save');
    const next = trimmed({ ...form, active: stored.active });
    const result = await api.saveStaff(subject.id, next);
    setBusy(null);
    if (result.ok) {
      setStored(next);
      onSaved(next);
      setNote({ ok: true, message: voice.saved });
    } else {
      setNote({ ok: false, message: errorOf(result.reason) });
    }
  };

  const dayOptions = [
    { value: '', label: text.liveDayNone },
    ...supportLaneText.weekdays.map((day, index) => ({
      value: String(index),
      label: day.charAt(0).toUpperCase() + day.slice(1),
    })),
  ];

  return (
    <div className="@container min-w-0 lg:border-l lg:border-line lg:pl-4">
      <section aria-labelledby={titleId} className="flex min-w-0 flex-col gap-3">
        <header className="flex flex-wrap items-center justify-between gap-3">
          {/* Si está prendido ya lo dicen la lista de cursos y el interruptor de al lado */}
          <h3 id={titleId} className="m-0 min-w-0 text-xl font-bold break-words text-heading">
            {subject.title}
          </h3>
          <SupportSwitch
            course={subject.title}
            active={stored.active}
            busy={busy !== null}
            onChange={(active) => void flip(active)}
          />
        </header>
        <div role="status" className={switchNote?.ok ? '' : 'sr-only'}>
          {switchNote?.ok ? (
            <p className="m-0 text-sm font-semibold text-success">{switchNote.message}</p>
          ) : null}
        </div>
        {switchNote && !switchNote.ok ? (
          <p role="alert" className="m-0 text-sm font-semibold text-danger">
            {switchNote.message}
          </p>
        ) : null}
        {!stored.active && switchNote === null ? (
          <p className="m-0 text-sm text-fg-muted">{voice.offHint}</p>
        ) : null}
        {/* Prendido y sin enlace guardado, los alumnos solo ven el WhatsApp. Se dice aquí para que no lo descubra tarde */}
        {stored.active && stored.liveUrl === '' ? (
          <p role="note" className={cn('m-0 text-sm', statusTone.warn)}>
            {voice.noLiveNotice}
          </p>
        ) : null}

        <form
          className={cn('flex flex-col gap-3', compactFields)}
          onSubmit={(event) => void save(event)}
        >
          {/* Cada columna se acomoda según su propio ancho, con lo corto en el mismo renglón */}
          <div className="grid items-start gap-5 @2xl:grid-cols-2">
            <fieldset className="m-0 min-w-0 border-0 p-0">
              <legend className="sr-only">{text.sections.whatsapp}</legend>
              <div className="@container flex flex-col gap-3">
                <ColumnTitle icon={<MessageCircle aria-hidden />}>
                  {text.sections.whatsapp}
                </ColumnTitle>
                <div className="grid items-start gap-3 @sm:grid-cols-2">
                  <TextField
                    label={text.whatsapp}
                    hint={text.whatsappHint}
                    type="tel"
                    inputMode="tel"
                    autoComplete="off"
                    placeholder="+52"
                    value={form.whatsapp}
                    maxLength={20}
                    onChange={(event) => {
                      set('whatsapp', event.target.value);
                    }}
                  />
                  <TextField
                    label={voice.serviceHours}
                    hint={text.serviceHoursHint}
                    value={form.serviceHours}
                    maxLength={60}
                    onChange={(event) => {
                      set('serviceHours', event.target.value);
                    }}
                  />
                </div>
                {/* Admite 120 letras, así que va a todo lo ancho */}
                <TextField
                  label={text.credential}
                  hint={voice.credentialHint}
                  value={form.instructorCredential}
                  maxLength={120}
                  onChange={(event) => {
                    set('instructorCredential', event.target.value);
                  }}
                />
                <div className="grid grid-cols-2 items-start gap-3">
                  <HoursField
                    label={text.replyMin}
                    value={form.replyHoursMin}
                    onValue={(value) => {
                      set('replyHoursMin', value);
                    }}
                  />
                  <HoursField
                    label={text.replyMax}
                    value={form.replyHoursMax}
                    onValue={(value) => {
                      set('replyHoursMax', value);
                    }}
                  />
                </div>
                {validReplyWindow(form.replyHoursMin, form.replyHoursMax) ? (
                  <p className="m-0 text-sm text-fg-muted">
                    {voice.replyPreview(
                      supportLaneText.replyWindow(form.replyHoursMin, form.replyHoursMax),
                    )}
                  </p>
                ) : null}
              </div>
            </fieldset>

            <fieldset className="m-0 min-w-0 border-0 p-0">
              <legend className="sr-only">{text.sections.live}</legend>
              <div className="@container flex flex-col gap-3">
                <ColumnTitle icon={<Video aria-hidden />}>{text.sections.live}</ColumnTitle>
                <TextField
                  label={text.liveUrl}
                  hint={voice.liveUrlHint}
                  type="url"
                  placeholder="https://meet.google.com/abc-defg-hij"
                  value={form.liveUrl}
                  maxLength={300}
                  onChange={(event) => {
                    set('liveUrl', event.target.value);
                  }}
                />
                <div className="grid grid-cols-2 items-start gap-3 @xs:grid-cols-[minmax(0,3fr)_minmax(0,2fr)_minmax(0,2fr)]">
                  <div className="col-span-2 min-w-0 @xs:col-span-1">
                    <SelectField
                      label={text.liveDay}
                      describedBy={timeHintId}
                      value={form.liveWeekday === null ? '' : String(form.liveWeekday)}
                      options={dayOptions}
                      onChange={(event) => {
                        set(
                          'liveWeekday',
                          event.target.value === '' ? null : Number(event.target.value),
                        );
                      }}
                    />
                  </div>
                  <TextField
                    label={text.liveTime}
                    describedBy={timeHintId}
                    inputMode="numeric"
                    placeholder="20:00"
                    value={form.liveTime}
                    maxLength={5}
                    onChange={(event) => {
                      set('liveTime', event.target.value);
                    }}
                  />
                  <TextField
                    label={text.liveMinutes}
                    type="number"
                    min={15}
                    max={240}
                    value={String(form.liveMinutes)}
                    onChange={(event) => {
                      set('liveMinutes', numberOr(event.target.value, form.liveMinutes));
                    }}
                  />
                </div>
                <p id={timeHintId} className="m-0 -mt-2 text-sm text-fg-muted">
                  {text.liveTimeHint}
                </p>
                <div className="grid grid-cols-2 items-start gap-3">
                  <TextField
                    label={text.threshold}
                    describedBy={thresholdHintId}
                    type="number"
                    min={1}
                    max={100}
                    value={String(form.liveThresholdPct)}
                    onChange={(event) => {
                      set('liveThresholdPct', numberOr(event.target.value, form.liveThresholdPct));
                    }}
                  />
                  <TextField
                    label={text.groupMax}
                    type="number"
                    min={2}
                    max={30}
                    value={String(form.groupMax)}
                    onChange={(event) => {
                      set('groupMax', numberOr(event.target.value, form.groupMax));
                    }}
                  />
                </div>
                <p id={thresholdHintId} className="m-0 -mt-2 text-sm text-fg-muted">
                  {text.thresholdHint}
                </p>
              </div>
            </fieldset>
          </div>

          {/* Con algo sin guardar se queda a la vista al bajar, como en Perfil público */}
          <div
            className={cn(
              'flex flex-wrap items-center justify-end gap-3 border-t border-line pt-3',
              dirty &&
                'sticky bottom-[calc(var(--spacing-nav)+env(safe-area-inset-bottom))] z-10 bg-surface pb-3 lg:bottom-0',
            )}
          >
            {note ? (
              <p
                role={note.ok ? 'status' : 'alert'}
                className={cn(
                  'm-0 min-w-0 flex-1 basis-40 text-sm',
                  note.ok ? 'text-success' : 'text-danger',
                )}
              >
                {note.message}
              </p>
            ) : dirty ? (
              // En el teléfono cabe junto al botón, para que la fila fija tape lo menos posible
              <p className="m-0 min-w-0 flex-1 basis-24 text-sm text-fg-muted">{text.unsaved}</p>
            ) : null}
            <Button type="submit" disabled={busy !== null || !dirty}>
              {busy === 'save' ? text.saving : text.save}
            </Button>
          </div>
        </form>

        <SubjectGroups subject={subject} api={api} />
      </section>
    </div>
  );
}

type ManageKind = 'rename' | 'remove' | 'dissolve';

interface Managing {
  kind: ManageKind;
  group: StaffStudyGroup;
}

const manage = text.groups.manage;

/** La confirmación de renombrar, sacar a un integrante o deshacer un grupo. La nota es obligatoria y va a la bitácora */
function GroupManagePanel({
  managing,
  api,
  onClose,
  onDone,
}: {
  managing: Managing;
  api: CourseSupportApi;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const { kind, group } = managing;
  const [name, setName] = useState(group.name);
  const [memberKey, setMemberKey] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Los integrantes solo se piden al abrir Sacar integrante, nunca al cargar el panel
  const loadMembers = useCallback(
    async (): Promise<StaffGroupMembersResult | null> =>
      kind === 'remove' ? api.loadGroupMembers(group.id) : null,
    [api, kind, group.id],
  );
  const members = useLoaded(loadMembers).state;
  const memberList = members.status === 'ready' && members.value?.ok ? members.value.members : null;
  const loadError =
    members.status === 'error'
      ? manage.errors.failed
      : members.status === 'ready' && members.value && !members.value.ok
        ? manage.errors[members.value.reason]
        : null;

  const fail = (reason: StaffGroupFailure) => {
    setBusy(false);
    setError(manage.errors[reason]);
  };

  const confirm = async () => {
    const cleanName = name.trim();
    const cleanNote = note.trim();
    if (kind === 'rename' && (cleanName.length < 3 || cleanName.length > 40)) {
      setError(manage.errors.invalid_name);
      return;
    }
    if (kind === 'remove' && memberKey === '') {
      setError(manage.pickMember);
      return;
    }
    if (cleanNote.length < 3 || cleanNote.length > 500) {
      setError(manage.errors.invalid_note);
      return;
    }
    setBusy(true);
    setError(null);
    if (kind === 'rename') {
      const result = await api.renameGroup(group.id, cleanName, cleanNote);
      if (!result.ok) fail(result.reason);
      else if (!result.changed) {
        setBusy(false);
        setError(manage.sameName);
      } else onDone(manage.renamed(cleanName));
    } else if (kind === 'remove') {
      const alias = memberList?.find((member) => member.key === memberKey)?.alias ?? '';
      const result = await api.removeGroupMember(group.id, memberKey, cleanNote);
      if (!result.ok) fail(result.reason);
      else onDone(result.removed ? manage.removed(alias) : manage.alreadyGone);
    } else {
      const result = await api.dissolveGroup(group.id, cleanNote);
      if (!result.ok) fail(result.reason);
      else onDone(manage.dissolved(group.name));
    }
  };

  const copy = {
    rename: {
      title: manage.renameTitle(group.name),
      body: manage.renameBody,
      confirm: manage.renameConfirm,
    },
    remove: {
      title: manage.removeTitle(group.name),
      body: manage.removeBody,
      confirm: manage.removeConfirm,
    },
    dissolve: {
      title: manage.dissolveTitle(group.name),
      body: manage.dissolveBody(group.members.length),
      confirm: manage.dissolveConfirm,
    },
  }[kind];

  return (
    <ConfirmPanel
      title={copy.title}
      body={copy.body}
      confirmLabel={copy.confirm}
      tone={kind === 'rename' ? 'primary' : 'danger'}
      busy={busy}
      error={error ?? loadError}
      onConfirm={() => void confirm()}
      onCancel={onClose}
    >
      {kind === 'rename' ? (
        <TextField
          label={manage.nameLabel}
          value={name}
          maxLength={40}
          onChange={(event) => {
            setName(event.target.value);
            setError(null);
          }}
        />
      ) : null}
      {kind === 'remove' && members.status === 'loading' ? (
        <LoadingState label={manage.membersLoading} />
      ) : null}
      {kind === 'remove' && memberList ? (
        <SelectField
          label={manage.memberLabel}
          value={memberKey}
          options={[
            { value: '', label: manage.memberNone },
            ...memberList.map((member) => ({
              value: member.key,
              label: member.isCreator ? manage.memberCreator(member.alias) : member.alias,
            })),
          ]}
          onChange={(event) => {
            setMemberKey(event.target.value);
            setError(null);
          }}
        />
      ) : null}
      <TextField
        label={manage.noteLabel}
        hint={manage.noteHint}
        value={note}
        maxLength={500}
        onChange={(event) => {
          setNote(event.target.value);
          setError(null);
        }}
      />
    </ConfirmPanel>
  );
}

/**
 * Las columnas de un grupo con espacio. El encabezado y los renglones llevan las mismas. A media anchura, como en una
 * laptop, el nombre va arriba y todo lo demás en un solo renglón
 */
const groupGrid =
  'grid gap-x-3 @min-[40rem]:grid-cols-[minmax(0,1fr)_8rem_4.5rem_12.5rem] @min-[40rem]:items-end @3xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1.5fr)_8rem_4.5rem_12.5rem] @3xl:items-center';
/** La etiqueta se ve cuando no hay encabezado de columna que lo diga */
const groupField = '@3xl:[&>label]:sr-only';

function SubjectGroups({ subject, api }: { subject: StaffSubject; api: CourseSupportApi }) {
  const load = useCallback(() => api.loadGroups(subject.id), [api, subject.id]);
  const { state, retry } = useLoaded(load);
  const [managing, setManaging] = useState<Managing | null>(null);
  const [outcome, setOutcome] = useState<string | null>(null);
  return (
    <section
      aria-labelledby={`grupos-${subject.id}`}
      className="flex flex-col gap-2 border-t border-line pt-3"
    >
      <div className="flex flex-wrap items-baseline gap-x-3">
        <h4
          id={`grupos-${subject.id}`}
          className="m-0 inline-flex items-center gap-2 text-lg font-bold text-fg [&_svg]:size-4 [&_svg]:text-primary-ink"
        >
          <Users aria-hidden />
          {text.groups.title}
        </h4>
        <p className="m-0 text-sm text-fg-muted">{text.groups.ownLiveHint}</p>
      </div>
      <ActionNote note={outcome === null ? null : { kind: 'ok', text: outcome }} />
      {managing ? (
        <GroupManagePanel
          key={`${managing.kind}-${managing.group.id}`}
          managing={managing}
          api={api}
          onClose={() => {
            setManaging(null);
          }}
          onDone={(message) => {
            setManaging(null);
            setOutcome(message);
            retry();
          }}
        />
      ) : null}
      {state.status === 'loading' ? (
        <LoadingState label={text.loading} />
      ) : state.status === 'error' || !state.value.ok ? (
        <p role="alert" className="m-0 text-sm text-danger">
          {text.errors.loadFailed}
        </p>
      ) : state.value.groups.length === 0 ? (
        <p className="m-0 text-sm text-fg-muted">{text.groups.empty}</p>
      ) : (
        // Es una tabla con su propia rejilla. Con espacio lleva encabezado y un grupo por renglón. Angosta, cada grupo se
        // apila y sus campos dicen su nombre, para que nada quede fuera de la pantalla. Los papeles van escritos porque el
        // navegador los quita cuando una tabla deja de pintarse como tabla
        <table role="table" className="block text-left text-sm">
          <caption className="sr-only">{text.groups.caption(subject.title)}</caption>
          <thead role="rowgroup" className="hidden @3xl:block">
            <tr role="row" className={cn(groupGrid, 'border-b border-line py-2 text-fg-muted')}>
              {[
                text.groups.columns.group,
                text.groups.columns.meet,
                text.groups.columns.day,
                text.groups.columns.time,
              ].map((column) => (
                <th key={column} role="columnheader" scope="col" className="font-semibold">
                  {column}
                </th>
              ))}
              <th role="columnheader" scope="col">
                <span className="sr-only">{text.groups.save}</span>
              </th>
            </tr>
          </thead>
          {state.value.groups.map((group) => (
            <GroupRow
              key={group.id}
              group={group}
              api={api}
              onManage={(kind) => {
                setOutcome(null);
                setManaging({ kind, group });
              }}
            />
          ))}
        </table>
      )}
    </section>
  );
}

function GroupRow({
  group,
  api,
  onManage,
}: {
  group: StaffStudyGroup;
  api: CourseSupportApi;
  onManage: (kind: ManageKind) => void;
}) {
  const [url, setUrl] = useState(group.liveUrl);
  const [weekday, setWeekday] = useState<number | null>(group.liveWeekday);
  const [time, setTime] = useState(group.liveTime);
  // Lo que tiene la base, para saber si el renglón lleva algo sin guardar
  const [stored, setStored] = useState({
    url: group.liveUrl,
    weekday: group.liveWeekday,
    time: group.liveTime,
  });
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<Note>(null);
  const more = useRef<HTMLButtonElement>(null);
  const chosen = useRef<ManageKind | null>(null);
  const formId = `grupo-${group.id}`;
  useUnsavedChanges(
    url.trim() !== stored.url || weekday !== stored.weekday || time.trim() !== stored.time,
  );

  const save = async (event: SyntheticEvent) => {
    event.preventDefault();
    if (halfLiveSlot(weekday, time)) {
      setNote({ ok: false, message: text.errors.day_and_time });
      return;
    }
    setBusy(true);
    const next = { url: url.trim(), weekday, time: time.trim() };
    const result = await api.saveGroupLive(group.id, next.url, next.weekday, next.time);
    setBusy(false);
    if (result.ok) setStored(next);
    setNote(
      result.ok
        ? { ok: true, message: text.groups.saved }
        : { ok: false, message: text.errors[result.reason] },
    );
  };

  const actions = [
    { kind: 'rename', label: manage.rename, name: manage.renameFor(group.name), Icon: Pencil },
    { kind: 'remove', label: manage.remove, name: manage.removeFor(group.name), Icon: UserMinus },
    {
      kind: 'dissolve',
      label: manage.dissolve,
      name: manage.dissolveFor(group.name),
      Icon: Trash2,
    },
  ] as const;

  return (
    <tbody
      role="rowgroup"
      className={cn('block border-b border-line py-2.5 last:border-b-0 last:pb-0', compactFields)}
    >
      <tr role="row" className={cn(groupGrid, 'grid-cols-2 gap-y-2')}>
        <th
          role="rowheader"
          scope="row"
          className="col-span-full min-w-0 text-left font-normal @3xl:col-span-1"
        >
          <form id={formId} aria-label={group.name} onSubmit={(event) => void save(event)} />
          <span className="block text-base font-bold break-words text-fg">{group.name}</span>
          <span className="block break-words text-fg-muted">
            {text.groups.members(group.members)}
          </span>
          <span className="block font-mono text-xs text-fg-muted">
            {text.groups.code(group.code)}
          </span>
        </th>
        <td role="cell" className="col-span-2 min-w-0 @min-[40rem]:col-span-1">
          <TextField
            form={formId}
            label={text.groups.ownLive}
            className={groupField}
            type="url"
            placeholder="https://meet.google.com/…"
            value={url}
            maxLength={300}
            onChange={(event) => {
              setUrl(event.target.value);
              setNote(null);
            }}
          />
        </td>
        <td role="cell" className="min-w-0">
          <SelectField
            form={formId}
            label={text.liveDay}
            className={groupField}
            value={weekday === null ? '' : String(weekday)}
            options={[
              { value: '', label: text.liveDayNone },
              ...supportLaneText.weekdays.map((day, index) => ({
                value: String(index),
                label: day,
              })),
            ]}
            onChange={(event) => {
              setWeekday(event.target.value === '' ? null : Number(event.target.value));
              setNote(null);
            }}
          />
        </td>
        <td role="cell" className="min-w-0">
          <TextField
            form={formId}
            label={text.liveTime}
            className={groupField}
            placeholder="20:00"
            value={time}
            maxLength={5}
            onChange={(event) => {
              setTime(event.target.value);
              setNote(null);
            }}
          />
        </td>
        <td
          role="cell"
          className="col-span-2 flex flex-wrap items-center gap-x-2 @min-[40rem]:col-span-1 @min-[40rem]:min-h-10"
        >
          <Button
            type="submit"
            form={formId}
            size="sm"
            variant="secondary"
            className="max-lg:min-h-touch"
            disabled={busy}
            aria-label={text.groups.saveFor(group.name)}
          >
            {text.groups.save}
          </Button>
          <Menu
            trigger={
              <MoreButton
                ref={more}
                label={manage.menuFor(group.name)}
                busy={false}
                className="ml-auto"
              />
            }
            onCloseAutoFocus={(event) => {
              const kind = chosen.current;
              if (kind === null) return;
              // El cuadro se abre con el menú ya cerrado, así toma el foco y al cerrarse lo devuelve a los tres puntos
              event.preventDefault();
              chosen.current = null;
              more.current?.focus();
              onManage(kind);
            }}
          >
            {actions.map(({ kind, label, name, Icon }) => (
              <MenuItem
                key={kind}
                aria-label={name}
                danger={kind === 'dissolve'}
                onSelect={() => {
                  chosen.current = kind;
                }}
              >
                <Icon aria-hidden />
                {label}
              </MenuItem>
            ))}
          </Menu>
          {note ? (
            <p
              role={note.ok ? 'status' : 'alert'}
              className={cn('m-0 basis-full text-sm', note.ok ? 'text-success' : 'text-danger')}
            >
              {note.message}
            </p>
          ) : null}
        </td>
      </tr>
    </tbody>
  );
}
