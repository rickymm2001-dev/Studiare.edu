// Seguimiento por WhatsApp y Meet, del lado del instructor y del admin. Se elige el curso, se prende el seguimiento, se
// pone el WhatsApp, quién contesta, la ventana de respuesta, el porcentaje para la sesión en vivo y la sesión semanal
// general en Google Meet. Abajo, los grupos que arman los alumnos, cada uno con su propio enlace de Meet si hace falta.
// La base decide quién puede cambiar qué (el admin o el instructor dueño del curso)
import { useCallback, useState, type SyntheticEvent } from 'react';
import type {
  CourseSupportApi,
  StaffStudyGroup,
  StaffSupportSettings,
} from '@/data/catalog/courseSupport';
import { useLoaded } from '@/features/store/useLoaded';
import { Panel } from '@/features/admin/CourseAdminShared';
import { supportLaneText } from '@/i18n/lanes/support';
import { Button } from '@/ui/components/button';
import { CheckboxField, SelectField, TextField } from '@/ui/components/field';
import { LoadingState } from '@/ui/states/states';
import { defaultCourseSupportApi } from './api';

const text = supportLaneText.staff;

export interface StaffSubject {
  id: string;
  title: string;
}

export interface SupportStaffScreenProps {
  loadSubjects: () => Promise<StaffSubject[] | null>;
  api?: CourseSupportApi;
}

export function SupportStaffScreen({
  loadSubjects,
  api = defaultCourseSupportApi,
}: SupportStaffScreenProps) {
  const { state, retry } = useLoaded(loadSubjects);
  const [chosen, setChosen] = useState<string | null>(null);

  let body;
  if (state.status === 'loading') body = <LoadingState label={text.loading} />;
  else if (state.status === 'error' || state.value === null) {
    body = (
      <p role="alert" className="m-0 flex flex-wrap items-center gap-3 text-sm text-danger">
        {text.errors.loadFailed}
        <Button type="button" size="sm" variant="secondary" onClick={retry}>
          {supportLaneText.mine.errors.retry}
        </Button>
      </p>
    );
  } else if (state.value.length === 0) {
    body = <p className="m-0 text-sm text-fg-muted">{text.noSubjects}</p>;
  } else {
    const subjects = state.value;
    const current = subjects.find((subject) => subject.id === chosen) ?? subjects[0];
    body = current ? (
      <div className="flex flex-col gap-5">
        <SelectField
          label={text.subjectLabel}
          value={current.id}
          onChange={(event) => {
            setChosen(event.target.value);
          }}
          options={subjects.map((subject) => ({ value: subject.id, label: subject.title }))}
          className="max-w-md"
        />
        <SubjectSettings key={current.id} subjectId={current.id} api={api} />
        <SubjectGroups key={`grupos-${current.id}`} subjectId={current.id} api={api} />
      </div>
    ) : null;
  }
  return (
    <Panel title={text.title} description={text.description}>
      {body}
    </Panel>
  );
}

function SubjectSettings({ subjectId, api }: { subjectId: string; api: CourseSupportApi }) {
  const load = useCallback(() => api.loadStaff(subjectId), [api, subjectId]);
  const { state, retry } = useLoaded(load);
  if (state.status === 'loading') return <LoadingState label={text.loading} />;
  if (state.status === 'error' || !state.value.ok) {
    return (
      <p role="alert" className="m-0 flex flex-wrap items-center gap-3 text-sm text-danger">
        {text.errors.loadFailed}
        <Button type="button" size="sm" variant="secondary" onClick={retry}>
          {supportLaneText.mine.errors.retry}
        </Button>
      </p>
    );
  }
  return <SettingsForm subjectId={subjectId} api={api} initial={state.value.settings} />;
}

const numberOr = (raw: string, fallback: number): number => {
  const value = Number.parseInt(raw, 10);
  return Number.isFinite(value) ? value : fallback;
};

function SettingsForm({
  subjectId,
  api,
  initial,
}: {
  subjectId: string;
  api: CourseSupportApi;
  initial: StaffSupportSettings;
}) {
  const [form, setForm] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; message: string } | null>(null);
  const set = <K extends keyof StaffSupportSettings>(key: K, value: StaffSupportSettings[K]) => {
    setForm((previous) => ({ ...previous, [key]: value }));
    setNote(null);
  };

  const save = async (event: SyntheticEvent) => {
    event.preventDefault();
    setBusy(true);
    const result = await api.saveStaff(subjectId, {
      ...form,
      whatsapp: form.whatsapp.trim(),
      serviceHours: form.serviceHours.trim(),
      liveUrl: form.liveUrl.trim(),
      liveTime: form.liveTime.trim(),
      instructorCredential: form.instructorCredential.trim(),
    });
    setBusy(false);
    setNote(
      result.ok
        ? { ok: true, message: text.saved }
        : { ok: false, message: text.errors[result.reason] },
    );
  };

  const dayOptions = [
    { value: '', label: text.liveDayNone },
    ...supportLaneText.weekdays.map((day, index) => ({
      value: String(index),
      label: day.charAt(0).toUpperCase() + day.slice(1),
    })),
  ];

  return (
    <form className="flex flex-col gap-4" onSubmit={(event) => void save(event)}>
      <CheckboxField
        label={text.active}
        hint={text.activeHint}
        checked={form.active}
        onChange={(event) => {
          set('active', event.target.checked);
        }}
      />
      <div className="grid gap-4 md:grid-cols-2">
        <TextField
          label={text.whatsapp}
          hint={text.whatsappHint}
          type="tel"
          inputMode="tel"
          autoComplete="off"
          value={form.whatsapp}
          maxLength={20}
          onChange={(event) => {
            set('whatsapp', event.target.value);
          }}
        />
        <TextField
          label={text.credential}
          hint={text.credentialHint}
          value={form.instructorCredential}
          maxLength={120}
          onChange={(event) => {
            set('instructorCredential', event.target.value);
          }}
        />
        <TextField
          label={text.replyMin}
          type="number"
          min={1}
          max={72}
          value={String(form.replyHoursMin)}
          onChange={(event) => {
            set('replyHoursMin', numberOr(event.target.value, form.replyHoursMin));
          }}
        />
        <TextField
          label={text.replyMax}
          type="number"
          min={1}
          max={72}
          value={String(form.replyHoursMax)}
          onChange={(event) => {
            set('replyHoursMax', numberOr(event.target.value, form.replyHoursMax));
          }}
        />
        <TextField
          label={text.serviceHours}
          hint={text.serviceHoursHint}
          value={form.serviceHours}
          maxLength={60}
          onChange={(event) => {
            set('serviceHours', event.target.value);
          }}
        />
        <TextField
          label={text.threshold}
          hint={text.thresholdHint}
          type="number"
          min={1}
          max={100}
          value={String(form.liveThresholdPct)}
          onChange={(event) => {
            set('liveThresholdPct', numberOr(event.target.value, form.liveThresholdPct));
          }}
        />
      </div>
      <TextField
        label={text.liveUrl}
        hint={text.liveUrlHint}
        type="url"
        placeholder="https://meet.google.com/abc-defg-hij"
        value={form.liveUrl}
        maxLength={300}
        onChange={(event) => {
          set('liveUrl', event.target.value);
        }}
      />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <SelectField
          label={text.liveDay}
          value={form.liveWeekday === null ? '' : String(form.liveWeekday)}
          options={dayOptions}
          onChange={(event) => {
            set('liveWeekday', event.target.value === '' ? null : Number(event.target.value));
          }}
        />
        <TextField
          label={text.liveTime}
          hint={text.liveTimeHint}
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
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={busy}>
          {busy ? text.saving : text.save}
        </Button>
        {note ? (
          <p
            role={note.ok ? 'status' : 'alert'}
            className={note.ok ? 'm-0 text-sm text-success' : 'm-0 text-sm text-danger'}
          >
            {note.message}
          </p>
        ) : null}
      </div>
    </form>
  );
}

function SubjectGroups({ subjectId, api }: { subjectId: string; api: CourseSupportApi }) {
  const load = useCallback(() => api.loadGroups(subjectId), [api, subjectId]);
  const { state } = useLoaded(load);
  return (
    <section
      aria-labelledby={`grupos-${subjectId}`}
      className="flex flex-col gap-3 border-t border-line pt-4"
    >
      <h3 id={`grupos-${subjectId}`} className="m-0 text-base font-bold text-heading">
        {text.groups.title}
      </h3>
      {state.status === 'loading' ? (
        <LoadingState label={text.loading} />
      ) : state.status === 'error' || !state.value.ok ? (
        <p role="alert" className="m-0 text-sm text-danger">
          {text.errors.loadFailed}
        </p>
      ) : state.value.groups.length === 0 ? (
        <p className="m-0 text-sm text-fg-muted">{text.groups.empty}</p>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-3 p-0">
          {state.value.groups.map((group) => (
            <li key={group.id}>
              <GroupRow group={group} api={api} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function GroupRow({ group, api }: { group: StaffStudyGroup; api: CourseSupportApi }) {
  const [url, setUrl] = useState(group.liveUrl);
  const [weekday, setWeekday] = useState<number | null>(group.liveWeekday);
  const [time, setTime] = useState(group.liveTime);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; message: string } | null>(null);

  const save = async (event: SyntheticEvent) => {
    event.preventDefault();
    setBusy(true);
    const result = await api.saveGroupLive(group.id, url.trim(), weekday, time.trim());
    setBusy(false);
    setNote(
      result.ok
        ? { ok: true, message: text.groups.saved }
        : { ok: false, message: text.errors[result.reason] },
    );
  };

  return (
    <form
      aria-label={group.name}
      onSubmit={(event) => void save(event)}
      className="flex flex-col gap-3 rounded-lg border border-line p-3"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="m-0 font-bold text-fg">{group.name}</p>
        <span className="font-mono text-xs text-fg-muted">{text.groups.code(group.code)}</span>
      </div>
      <p className="m-0 text-sm text-fg-muted">{text.groups.members(group.members)}</p>
      <div className="grid gap-3 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)]">
        <TextField
          label={text.groups.ownLive}
          hint={text.groups.ownLiveHint}
          type="url"
          value={url}
          maxLength={300}
          onChange={(event) => {
            setUrl(event.target.value);
            setNote(null);
          }}
        />
        <SelectField
          label={text.liveDay}
          value={weekday === null ? '' : String(weekday)}
          options={[
            { value: '', label: text.liveDayNone },
            ...supportLaneText.weekdays.map((day, index) => ({ value: String(index), label: day })),
          ]}
          onChange={(event) => {
            setWeekday(event.target.value === '' ? null : Number(event.target.value));
            setNote(null);
          }}
        />
        <TextField
          label={text.liveTime}
          placeholder="20:00"
          value={time}
          maxLength={5}
          onChange={(event) => {
            setTime(event.target.value);
            setNote(null);
          }}
        />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" size="sm" variant="secondary" disabled={busy}>
          {text.groups.save}
        </Button>
        {note ? (
          <p
            role={note.ok ? 'status' : 'alert'}
            className={note.ok ? 'm-0 text-sm text-success' : 'm-0 text-sm text-danger'}
          >
            {note.message}
          </p>
        ) : null}
      </div>
    </form>
  );
}
