// La ficha de un instructor, como en la lámina 5 de Ricardo. Su semblanza y su foto se piden, se autorizan y se ocultan por
// separado, y el perfil completo se publica o se oculta abajo. El administrador también puede escribirla y subir la foto,
// y lo que él pone queda autorizado. La fecha de nacimiento y la edad solo salen aquí
import { lazy, Suspense, useRef, useState, type ReactNode, type SyntheticEvent } from 'react';
import { Link } from 'react-router';
import type { DirectoryRow } from '@/data/admin/people/directoryTypes';
import type {
  InstructorFile,
  InstructorFileApi,
  InstructorFileInput,
  ProfilePart,
  ReviewState,
} from '@/data/admin/people/instructorFileTypes';
import type { PeopleResult } from '@/data/admin/people/peopleApi';
import { EXTRA_KEYS, sameExtras, type ExtraKey } from '@/data/instructor/extras';
import { ExtrasFields } from '@/features/instructors/ExtrasFields';
import { InstructorPhoto } from '@/features/instructors/InstructorPhoto';
import { instructorPath } from '@/features/instructors/paths';
import { t } from '@/i18n/es-MX';
import { instructorsLaneText } from '@/i18n/lanes/instructors';
import { peopleLaneText } from '@/i18n/lanes/people';
import { Badge } from '@/ui/components/badge';
import { Button } from '@/ui/components/button';
import { TextAreaField, TextField } from '@/ui/components/field';
import { LoadingState } from '@/ui/states/states';
import { ActionNote } from '../CourseAdminShared';
import { useActionNote } from '../courseAdminState';
import { todayInMerida } from '../courseAdminDates';
import { failureText } from './failureText';
import { ageOn, longDay, personName, plainDay } from './personText';
import { RetryNotice } from './RetryNotice';
import { usePeopleLoad } from './usePeopleLoad';

const AvatarCropper = lazy(() =>
  import('@/features/profile/AvatarCropper').then((module) => ({ default: module.AvatarCropper })),
);

const copy = peopleLaneText.file;
// El mismo formato de los demás datos de la ficha, con punto al final
const extraLabel = (key: ExtraKey) => `${instructorsLaneText.page.extras[key]}.`;

const STATE_BADGE = { review: 'warning', approved: 'success', hidden: 'neutral' } as const;

/** La base explica en español un dato que no acepta, como una cédula con letras */
const whyOf = (result: Extract<PeopleResult<unknown>, { ok: false }>): string =>
  result.reason === 'invalid' && result.message ? result.message : failureText(result.reason);

export function InstructorFilePanel({
  api,
  person,
  onChanged,
}: {
  api: InstructorFileApi;
  person: DirectoryRow;
  onChanged: () => void;
}) {
  const { state, reload, refresh } = usePeopleLoad(() => api.read(person.userId), person.userId);
  const [writing, setWriting] = useState(false);
  const [busy, setBusy] = useState(false);
  const { note, setNote } = useActionNote();

  if (state.status === 'loading') return <LoadingState label={peopleLaneText.loading} />;
  if (state.status === 'failed') {
    return (
      <RetryNotice
        title={copy.failedTitle}
        description={failureText(state.reason)}
        onRetry={reload}
      />
    );
  }

  const file = state.value;
  // Con algo pedido y nada escrito todavía, la ficha llega sin dirección
  const written = file !== null && file.slug !== null;

  const run = async (action: () => Promise<PeopleResult<true>>, done: string) => {
    setBusy(true);
    setNote(null);
    const result = await action();
    setBusy(false);
    if (!result.ok) {
      setNote({ kind: 'error', text: whyOf(result) });
      return false;
    }
    setNote({ kind: 'ok', text: done });
    refresh();
    onChanged();
    return true;
  };

  const part = (kind: ProfilePart) => {
    const words = copy[kind];
    return {
      words,
      busy,
      onRequest: () => void run(() => api.request(person.userId, kind), words.requestedNote),
      onApprove: () =>
        void run(() => api.review(person.userId, kind, 'approved'), words.approvedNote),
      onHide: () => void run(() => api.review(person.userId, kind, 'hidden'), words.hiddenNote),
    };
  };

  return (
    // Se acomoda según el ancho que le toca dentro de la ficha, no según el de la ventana
    <div className="@container flex flex-col gap-4">
      <ActionNote note={note} />
      <div className="grid gap-4 @3xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <PartCard
          title={copy.bio.title}
          badge={written ? <StateBadge state={file.bioState} /> : <Badge>{copy.noBio}</Badge>}
        >
          {writing ? (
            <FileForm
              initial={startingInput(file, person)}
              busy={busy}
              onSave={(input) =>
                void run(() => api.save(person.userId, input), copy.form.saved).then((ok) => {
                  if (ok) setWriting(false);
                })
              }
              onCancel={() => {
                setWriting(false);
              }}
            />
          ) : (
            <div className="flex flex-col gap-4">
              <div className="flex min-w-0 flex-col items-start gap-3 text-sm text-fg-muted">
                {written ? <Facts file={file} /> : <p>{copy.bio.none}</p>}
                {file?.bioRequestedAt ? (
                  <p>{copy.bio.requested(longDay(file.bioRequestedAt))}</p>
                ) : null}
                <button
                  type="button"
                  className="inline-flex min-h-touch items-center font-semibold text-primary-ink underline underline-offset-4 hover:decoration-2 sm:min-h-6"
                  onClick={() => {
                    setNote(null);
                    setWriting(true);
                  }}
                >
                  {written ? copy.bio.edit : copy.bio.write}
                </button>
              </div>
              <PartButtons row {...part('bio')} state={written ? file.bioState : null} />
            </div>
          )}
        </PartCard>

        <PartCard
          title={copy.photo.title}
          badge={
            file?.photoUrl ? <StateBadge state={file.photoState} /> : <Badge>{copy.noPhoto}</Badge>
          }
        >
          <div className="flex flex-wrap items-start gap-5">
            <div className="flex flex-1 basis-36 flex-col items-center gap-2 text-sm text-fg-muted">
              <InstructorPhoto
                name={written ? file.displayName : personName(person)}
                url={file?.photoUrl}
                className="size-36 text-lg"
              />
              {file?.photoRequestedAt ? (
                <p className="text-center">
                  {copy.photo.requested(longDay(file.photoRequestedAt))}
                </p>
              ) : null}
              {written ? (
                <PhotoPicker
                  busy={busy}
                  hasPhoto={file.photoUrl !== null}
                  onWrong={() => {
                    setNote({ kind: 'error', text: copy.photo.notImage });
                  }}
                  onPhoto={(dataUrl) =>
                    void run(() => api.savePhoto(person.userId, dataUrl), copy.photo.savedNote)
                  }
                />
              ) : (
                <p className="text-center">{copy.photo.needsBio}</p>
              )}
            </div>
            <div className="flex-1 basis-40">
              <PartButtons {...part('photo')} state={file?.photoUrl ? file.photoState : null} />
            </div>
          </div>
        </PartCard>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Button
          variant="approve"
          disabled={busy || !written || file.published}
          onClick={() => void run(() => api.publish(person.userId, true), copy.published)}
        >
          {copy.publish}
        </Button>
        <Button
          variant="quiet"
          disabled={busy || !written || !file.published}
          onClick={() => void run(() => api.publish(person.userId, false), copy.unpublished)}
        >
          {copy.unpublish}
        </Button>
        {written && file.published && file.slug !== null ? (
          <Link
            to={instructorPath(file.slug)}
            className="inline-flex min-h-touch items-center text-sm font-semibold text-primary-ink underline underline-offset-4"
          >
            {copy.see}
          </Link>
        ) : null}
      </div>
    </div>
  );
}

const StateBadge = ({ state }: { state: ReviewState }) => (
  <Badge variant={STATE_BADGE[state]}>{copy.states[state]}</Badge>
);

function PartCard({
  title,
  badge,
  children,
}: {
  title: string;
  badge: ReactNode;
  children: ReactNode;
}) {
  return (
    <section
      aria-label={title}
      className="flex min-w-0 flex-col gap-4 rounded-xl border border-line bg-surface p-4 sm:p-5"
    >
      <div className="flex items-center justify-between gap-3">
        <h4 className="text-lg font-semibold text-fg">{title}</h4>
        {badge}
      </div>
      {children}
    </section>
  );
}

/** Solicitar, autorizar y ocultar. Sin nada que revisar solo queda solicitar */
function PartButtons({
  words,
  state,
  busy,
  onRequest,
  onApprove,
  onHide,
  row = false,
}: {
  /** En fila bajo lo que revisan, en vez de uno sobre otro */
  row?: boolean;
  words: {
    request: string;
    approve: string;
    hide: string;
    nothingYet: string;
    alreadyApproved: string;
  };
  state: ReviewState | null;
  busy: boolean;
  onRequest: () => void;
  onApprove: () => void;
  onHide: () => void;
}) {
  return (
    <div className={row ? 'flex flex-wrap items-center gap-2' : 'flex flex-col gap-2'}>
      <Button variant="secondary" className="px-3" disabled={busy} onClick={onRequest}>
        {words.request}
      </Button>
      <Button
        variant="approve"
        className="px-3"
        disabled={busy || state === null || state === 'approved'}
        onClick={onApprove}
      >
        {words.approve}
      </Button>
      <Button
        variant="quiet"
        className="px-3"
        disabled={busy || state === null || state === 'hidden'}
        onClick={onHide}
      >
        {words.hide}
      </Button>
      {state === null || state === 'approved' ? (
        <p className={row ? 'basis-full text-xs text-fg-muted' : 'text-xs text-fg-muted'}>
          {state === null ? words.nothingYet : words.alreadyApproved}
        </p>
      ) : null}
    </div>
  );
}

const Fact = ({ name, children }: { name: string; children: ReactNode }) => (
  <p>
    <strong className="font-bold">{name}</strong> {children}
  </p>
);

/** Los datos en el orden de la lámina, y debajo lo que se va a leer en la página */
function Facts({ file }: { file: InstructorFile }) {
  const facts = copy.facts;
  const orNone = (value: string | null) => value ?? facts.noData;
  return (
    <>
      <Fact name={facts.name}>{file.displayName}</Fact>
      <div>
        <Fact name={facts.birthDate}>
          {file.birthDate ? `${plainDay(file.birthDate)}.` : facts.noData}
        </Fact>
        {file.birthDate ? (
          <Fact name={facts.age}>{facts.years(ageOn(file.birthDate, todayInMerida()))}</Fact>
        ) : null}
        <Fact name={facts.discipline}>{orNone(file.discipline)}</Fact>
        <Fact name={facts.license}>{orNone(file.license)}</Fact>
        <Fact name={facts.university}>{orNone(file.university)}</Fact>
        {EXTRA_KEYS.flatMap((key) => {
          const value = file.extras[key];
          return value === undefined
            ? []
            : [
                <Fact key={key} name={extraLabel(key)}>
                  {value}
                </Fact>,
              ];
        })}
        <Fact name={facts.courses}>
          {file.courses.length > 0 ? file.courses.join(', ') : facts.noCourses}
        </Fact>
      </div>
      {file.tagline ? <p className="font-semibold text-fg">{file.tagline}</p> : null}
      {file.bio ? <p className="break-words whitespace-pre-line text-fg">{file.bio}</p> : null}
      <p>{facts.since(longDay(file.memberSince))}</p>
    </>
  );
}

/** Lo ya escrito, o lo que la persona dio en su cuenta para no volver a escribirlo */
const startingInput = (file: InstructorFile | null, person: DirectoryRow): InstructorFileInput => ({
  displayName:
    file !== null && file.slug !== null
      ? file.displayName
      : (person.fullName ?? person.alias ?? ''),
  tagline: file?.tagline ?? '',
  bio: file?.bio ?? '',
  discipline: file?.discipline ?? '',
  license: file?.license ?? '',
  university: file?.university ?? person.university ?? '',
  birthDate: file?.birthDate ?? null,
  extras: file?.extras ?? {},
});

function FileForm({
  initial,
  busy,
  onSave,
  onCancel,
}: {
  initial: InstructorFileInput;
  busy: boolean;
  onSave: (input: InstructorFileInput) => void;
  onCancel: () => void;
}) {
  const form = copy.form;
  const [input, setInput] = useState(initial);
  const [errors, setErrors] = useState<{ name?: string; license?: string }>({});
  const set = (change: Partial<InstructorFileInput>) => {
    setInput((before) => ({ ...before, ...change }));
  };

  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    const name = input.displayName.trim();
    // Espacios, puntos y guiones se perdonan, como en la base
    const license = input.license.replace(/[\s.-]/g, '');
    const wrong: { name?: string; license?: string } = {};
    if (name.length < 2) wrong.name = form.nameNeeded;
    if (license !== '' && !/^\d{5,10}$/.test(license)) wrong.license = form.licenseWrong;
    setErrors(wrong);
    if (wrong.name ?? wrong.license) return;
    onSave({
      displayName: name,
      tagline: input.tagline.trim(),
      bio: input.bio.trim(),
      discipline: input.discipline.trim(),
      license,
      university: input.university.trim(),
      birthDate: input.birthDate,
      // Solo viajan si cambiaron
      ...(sameExtras(input.extras ?? {}, initial.extras ?? {})
        ? {}
        : { extras: input.extras ?? {} }),
    });
  };

  return (
    <form noValidate onSubmit={submit} className="grid gap-4 @md:grid-cols-2">
      <TextField
        label={form.name}
        maxLength={80}
        autoComplete="off"
        value={input.displayName}
        error={errors.name ?? null}
        onChange={(event) => {
          set({ displayName: event.target.value });
        }}
      />
      <TextField
        label={form.birthDate}
        hint={form.birthDateHint}
        type="date"
        max={todayInMerida()}
        value={input.birthDate ?? ''}
        onChange={(event) => {
          set({ birthDate: event.target.value || null });
        }}
      />
      <TextField
        label={form.discipline}
        maxLength={80}
        autoComplete="off"
        value={input.discipline}
        onChange={(event) => {
          set({ discipline: event.target.value });
        }}
      />
      <TextField
        label={form.license}
        inputMode="numeric"
        maxLength={14}
        autoComplete="off"
        value={input.license}
        error={errors.license ?? null}
        onChange={(event) => {
          set({ license: event.target.value });
        }}
      />
      <TextField
        label={form.university}
        maxLength={120}
        autoComplete="off"
        value={input.university}
        onChange={(event) => {
          set({ university: event.target.value });
        }}
      />
      <TextField
        label={form.tagline}
        maxLength={140}
        autoComplete="off"
        value={input.tagline}
        onChange={(event) => {
          set({ tagline: event.target.value });
        }}
      />
      <TextAreaField
        className="@md:col-span-2"
        label={form.bio}
        hint={form.bioHint}
        rows={6}
        maxLength={2000}
        value={input.bio}
        onChange={(event) => {
          set({ bio: event.target.value });
        }}
      />
      <ExtrasFields
        className="@md:col-span-2"
        value={input.extras ?? {}}
        onChange={(extras) => {
          set({ extras });
        }}
      />
      <div className="flex flex-wrap gap-2 @md:col-span-2">
        <Button type="submit" disabled={busy}>
          {busy ? form.saving : form.save}
        </Button>
        <Button type="button" variant="ghost" disabled={busy} onClick={onCancel}>
          {form.cancel}
        </Button>
      </div>
    </form>
  );
}

/** Elegir la foto y recortarla con el mismo recortador de la foto de perfil */
function PhotoPicker({
  busy,
  hasPhoto,
  onWrong,
  onPhoto,
}: {
  busy: boolean;
  hasPhoto: boolean;
  onWrong: () => void;
  onPhoto: (dataUrl: string) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [picked, setPicked] = useState<{ id: number; file: File } | null>(null);
  const label = busy ? copy.photo.saving : hasPhoto ? copy.photo.change : copy.photo.upload;
  return (
    <>
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="peer sr-only"
        aria-label={label}
        disabled={busy}
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (!file) return;
          if (!file.type.startsWith('image/')) {
            onWrong();
            return;
          }
          setPicked((before) => ({ id: (before?.id ?? 0) + 1, file }));
        }}
      />
      <button
        type="button"
        // El campo de archivo ya es el control para el teclado y el lector de pantalla
        tabIndex={-1}
        aria-hidden
        disabled={busy}
        className="inline-flex min-h-touch items-center font-semibold text-primary-ink underline underline-offset-4 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-focus hover:decoration-2 disabled:opacity-60 sm:min-h-6"
        onClick={() => {
          input.current?.click();
        }}
      >
        {label}
      </button>
      {picked ? (
        <Suspense fallback={<p>{t.account.avatarLoading}</p>}>
          <AvatarCropper
            key={picked.id}
            file={picked.file}
            onConfirm={(dataUrl) => {
              setPicked(null);
              onPhoto(dataUrl);
            }}
            onCancel={() => {
              setPicked(null);
            }}
          />
        </Suspense>
      ) : null}
    </>
  );
}
