// Mi perfil público (instructor). Dirección, nombre, una línea, semblanza, formación, fecha de nacimiento y foto. Un
// administrador revisa la semblanza con sus datos y la foto por separado. Cada cambio espera revisión y la página sigue
// con lo último autorizado. Si un administrador le pidió una parte nueva, sale arriba hasta que la guarda. La fecha de
// nacimiento no es pública y no pasa por revisión. La foto se recorta con el mismo
// recortador de la foto de perfil, se sube a su carpeta y no admite direcciones de otros sitios. Solo con la bandera
// instructorProfiles prendida. Sin ella el panel no sale en Instructor
import { Eye, ImagePlus, MessageSquareWarning } from 'lucide-react';
import { lazy, Suspense, use, useCallback, useRef, useState, type SyntheticEvent } from 'react';
import { isFeatureEnabled } from '@/config/featureFlags';
import type {
  ProfileRequests,
  ProfileReviewState,
  ProfileWriteFailure,
  SaveProfileResult,
} from '@/data/instructor/profiles';
import { LICENSE_PATTERN, PROFILE_LIMITS, SLUG_PATTERN } from '@/data/instructor/profiles';
import {
  defaultLoadInstructor,
  defaultProfilePanelApi,
  type LoadInstructor,
  type MyProfileView,
  type ProfilePanelApi,
} from '@/features/instructors/loaders';
import { InstructorPhoto } from '@/features/instructors/InstructorPhoto';
import { instructorPath } from '@/features/instructors/paths';
import { RecountContext } from '@/features/shared/panels/panelStatus';
import { TabControls } from '@/features/shared/panels/TabControls';
import { useLoaded } from '@/features/store/useLoaded';
import { sameExtras, type InstructorExtras } from '@/data/instructor/extras';
import { ExtrasFields } from '@/features/instructors/ExtrasFields';
import { instructorsLaneText } from '@/i18n/lanes/instructors';
import { profilePreviewText } from '@/i18n/lanes/panels/instructorPeople';
import { t } from '@/i18n/es-MX';
import { cn } from '@/ui/cn';
import { Badge } from '@/ui/components/badge';
import { Button } from '@/ui/components/button';
import { Card } from '@/ui/components/card';
import { Disclosure } from '@/ui/components/disclosure';
import { TextAreaField, TextField } from '@/ui/components/field';
import { LoadingState } from '@/ui/states/states';
import { ActionNote, ConfirmPanel } from './InstructorShared';
import { ProfilePreviewDrawer } from './ProfilePreviewDrawer';
import { useActionNote } from './instructorState';
import { useUnsavedChanges } from './useUnsavedChanges';

const AvatarCropper = lazy(() =>
  import('@/features/profile/AvatarCropper').then((module) => ({ default: module.AvatarCropper })),
);

const copy = instructorsLaneText.panel;

type Profile = MyProfileView['profile'];

const failureText = (reason: ProfileWriteFailure) => copy.failures[reason];

/** Al leer, el fallo sin nombre no es de guardar. Los demás, como la sesión vencida, dicen lo mismo en los dos casos */
const loadFailureText = (reason: ProfileWriteFailure) =>
  reason === 'failed' ? copy.loadFailed : failureText(reason);

const STATE_VARIANT = { review: 'warning', approved: 'success', hidden: 'neutral' } as const;

const STATE_ROW = 'flex items-center justify-between gap-3 py-2';

function PartState({ label, state }: { label: string; state: ProfileReviewState }) {
  return (
    <li className={STATE_ROW}>
      <span>{label}</span>
      <Badge variant={STATE_VARIANT[state]}>{copy.states[state]}</Badge>
    </li>
  );
}

/** Cómo va la página y cada parte. La foto solo si hay una */
function ProfileStates({ profile }: { profile: Profile | null }) {
  if (profile === null) {
    return (
      <p className="m-0 flex flex-wrap items-center justify-between gap-2 text-sm text-fg-muted">
        <span className="font-semibold text-fg">{copy.statusLabel}</span>
        <Badge variant="neutral">{copy.statusNew}</Badge>
      </p>
    );
  }
  return (
    <ul
      aria-label={copy.statusLabel}
      className="m-0 flex list-none flex-col divide-y divide-line p-0 text-sm text-fg"
    >
      <li className={STATE_ROW}>
        <span>{copy.statusPage}</span>
        <Badge variant={profile.published ? 'success' : 'neutral'}>
          {profile.published ? copy.statusPublished : copy.statusUnpublished}
        </Badge>
      </li>
      <PartState label={copy.statusBio} state={profile.bioState} />
      {profile.photoPath ? <PartState label={copy.statusPhoto} state={profile.photoState} /> : null}
    </ul>
  );
}

/** Lo que un administrador le pidió. Cada línea se quita cuando guarda esa parte */
function RequestNotice({ requests }: { requests: ProfileRequests }) {
  if (!requests.bio && !requests.photo) return null;
  return (
    <section
      aria-label={copy.requestLabel}
      className="flex items-start gap-3 rounded-lg bg-warning-soft p-3 text-sm text-fg"
    >
      <MessageSquareWarning aria-hidden className="mt-0.5 size-5 shrink-0 text-warning" />
      <div className="flex flex-col gap-1">
        {requests.bio ? <p className="m-0">{copy.requestBio}</p> : null}
        {requests.photo ? <p className="m-0">{copy.requestPhoto}</p> : null}
      </div>
    </section>
  );
}

function ProfileForm({
  api,
  initial,
  setNote,
  reload,
}: {
  api: ProfilePanelApi;
  initial: Profile | null;
  /** El aviso vive en la pantalla, porque al guardar el formulario se vuelve a armar */
  setNote: ReturnType<typeof useActionNote>['setNote'];
  reload: () => void;
}) {
  const [slug, setSlug] = useState(initial?.slug ?? '');
  const [name, setName] = useState(initial?.displayName ?? '');
  const [tagline, setTagline] = useState(initial?.tagline ?? '');
  const [bio, setBio] = useState(initial?.bio ?? '');
  const [discipline, setDiscipline] = useState(initial?.discipline ?? '');
  const [license, setLicense] = useState(initial?.license ?? '');
  const [university, setUniversity] = useState(initial?.university ?? '');
  const [birthDate, setBirthDate] = useState(initial?.birthDate ?? '');
  const [extras, setExtras] = useState<InstructorExtras>(initial?.extras ?? {});
  const [busy, setBusy] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  // Quitar la foto la borra de la página pública, así que primero se pregunta
  const [confirmingRemove, setConfirmingRemove] = useState(false);
  const [error, setError] = useState<{ field: 'slug' | 'license'; text: string } | null>(null);
  const [pending, setPending] = useState<{ id: number; file: File } | null>(null);
  const input = useRef<HTMLInputElement>(null);
  // Lo tecleado contra lo que había al abrir. Al guardar el formulario se vuelve a armar, así que no hace falta más
  const typed = JSON.stringify([
    slug,
    name,
    tagline,
    bio,
    discipline,
    license,
    university,
    birthDate,
    extras,
  ]);
  const [opened] = useState(typed);
  const dirty = typed !== opened;
  useUnsavedChanges(dirty);

  const slugClean = slug.trim().toLowerCase();
  const slugOk =
    slugClean.length >= PROFILE_LIMITS.slugMin &&
    slugClean.length <= PROFILE_LIMITS.slugMax &&
    SLUG_PATTERN.test(slugClean);

  const finish = (result: SaveProfileResult, done: (approved: boolean) => string) => {
    if (!result.ok) {
      setNote({ kind: 'error', text: failureText(result.reason) });
      return;
    }
    setNote({ kind: 'ok', text: done(result.approved) });
    reload();
  };

  const save = async (event: SyntheticEvent) => {
    event.preventDefault();
    if (!slugOk) {
      setError({ field: 'slug', text: copy.failures.invalid_slug });
      return;
    }
    // La cédula se puede pegar con espacios, puntos o guiones. La base los quita igual
    const licenseClean = license.replace(/[\s.-]/g, '');
    if (licenseClean !== '' && !LICENSE_PATTERN.test(licenseClean)) {
      setError({ field: 'license', text: copy.failures.invalid_license });
      return;
    }
    setError(null);
    setBusy(true);
    const result = await api.save({
      slug: slugClean,
      displayName: name.trim(),
      tagline: tagline.trim(),
      bio: bio.trim(),
      discipline: discipline.trim(),
      license: licenseClean,
      university: university.trim(),
      birthDate,
      // Solo viajan si cambiaron, para no mandar a revisión una semblanza que quedó igual
      ...(sameExtras(extras, initial?.extras ?? {}) ? {} : { extras }),
    });
    setBusy(false);
    finish(result, (approved) => (approved ? copy.savedPublished : copy.savedReview));
  };

  const upload = async (dataUrl: string) => {
    setPending(null);
    setPhotoBusy(true);
    const result = await api.uploadPhoto(dataUrl);
    setPhotoBusy(false);
    finish(result, (approved) => (approved ? copy.photoSaved : copy.photoSavedReview));
  };

  const remove = async () => {
    setPhotoBusy(true);
    const result = await api.removePhoto();
    setPhotoBusy(false);
    finish(result, () => copy.photoRemoved);
  };

  return (
    <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_20rem]">
      <Card framed aria-label={copy.tab}>
        <form className="flex flex-col gap-4" onSubmit={(event) => void save(event)}>
          <div className="grid items-start gap-4 sm:grid-cols-2">
            <TextField
              label={copy.nameLabel}
              hint={copy.nameHint}
              value={name}
              maxLength={PROFILE_LIMITS.name}
              autoComplete="name"
              onChange={(event) => {
                setName(event.target.value);
              }}
            />
            <TextField
              label={copy.taglineLabel}
              hint={copy.taglineHint(Math.max(PROFILE_LIMITS.tagline - tagline.length, 0))}
              value={tagline}
              maxLength={PROFILE_LIMITS.tagline}
              onChange={(event) => {
                setTagline(event.target.value);
              }}
            />
          </div>
          <div className="flex flex-col gap-1">
            <TextField
              label={copy.slugLabel}
              hint={copy.slugHint}
              value={slug}
              maxLength={PROFILE_LIMITS.slugMax}
              autoCapitalize="none"
              autoComplete="off"
              spellCheck={false}
              error={error?.field === 'slug' ? error.text : null}
              onChange={(event) => {
                setSlug(event.target.value);
              }}
            />
            {slugOk ? (
              <p className="m-0 text-sm break-all text-fg-muted">
                {copy.previewLabel} <span className="font-mono">{instructorPath(slugClean)}</span>
              </p>
            ) : null}
          </div>
          <TextAreaField
            label={copy.bioLabel}
            hint={copy.bioHint(Math.max(PROFILE_LIMITS.bio - bio.length, 0))}
            value={bio}
            maxLength={PROFILE_LIMITS.bio}
            rows={6}
            onChange={(event) => {
              setBio(event.target.value);
            }}
          />
          <fieldset className="m-0 min-w-0 border-0 border-t border-line p-0 pt-4">
            <legend className="float-left mb-1 w-full p-0 text-lg font-bold text-fg">
              {copy.factsTitle}
            </legend>
            <div className="clear-left flex flex-col gap-3">
              <p className="m-0 text-sm text-fg-muted">{copy.factsNote}</p>
              <div className="grid items-start gap-4 sm:grid-cols-2">
                <TextField
                  label={copy.disciplineLabel}
                  hint={copy.disciplineHint}
                  value={discipline}
                  maxLength={PROFILE_LIMITS.discipline}
                  onChange={(event) => {
                    setDiscipline(event.target.value);
                  }}
                />
                <TextField
                  label={copy.licenseLabel}
                  hint={copy.licenseHint}
                  value={license}
                  inputMode="numeric"
                  autoComplete="off"
                  maxLength={20}
                  error={error?.field === 'license' ? error.text : null}
                  onChange={(event) => {
                    setLicense(event.target.value);
                  }}
                />
                <TextField
                  label={copy.universityLabel}
                  hint={copy.universityHint}
                  value={university}
                  maxLength={PROFILE_LIMITS.university}
                  onChange={(event) => {
                    setUniversity(event.target.value);
                  }}
                />
                <TextField
                  label={copy.birthDateLabel}
                  hint={copy.birthDateHint}
                  type="date"
                  autoComplete="bday"
                  value={birthDate}
                  onChange={(event) => {
                    setBirthDate(event.target.value);
                  }}
                />
              </div>
            </div>
          </fieldset>
          {/* Lo opcional va plegado. Abre solo si ya escribió algo */}
          <Disclosure
            title={copy.extrasTitle}
            defaultOpen={Object.values(initial?.extras ?? {}).some(Boolean)}
            // Un renglón plegable, sin marco propio dentro de la tarjeta
            className="rounded-none border-x-0 border-b-0 [&>summary]:px-0 [&>summary]:hover:bg-transparent"
            bodyClassName="border-t-0 px-0"
          >
            <p className="m-0 text-sm text-fg-muted">{copy.extrasNote}</p>
            <div className="grid items-start gap-4 sm:grid-cols-2">
              <ExtrasFields value={extras} onChange={setExtras} />
            </div>
          </Disclosure>
          {/* Con algo sin guardar, el botón sigue a la vista sin llegar al final del formulario */}
          <div
            className={cn(
              dirty &&
                'sticky bottom-[calc(var(--spacing-nav)+env(safe-area-inset-bottom))] z-10 -mx-5 -mb-5 rounded-b-lg border-t border-line bg-surface px-5 py-3 lg:bottom-0',
            )}
          >
            <Button type="submit" disabled={busy || name.trim().length < 2}>
              {busy ? copy.saving : copy.save}
            </Button>
          </div>
        </form>
      </Card>

      <div className="flex min-w-0 flex-col gap-4">
        <Card framed aria-labelledby="foto-perfil" className="flex flex-col gap-3">
          <h2 id="foto-perfil" className="m-0 text-lg font-bold text-fg">
            {copy.photoTitle}
          </h2>
          {initial === null ? (
            <p className="m-0 text-sm text-fg-muted">{copy.photoNeedsProfile}</p>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-3">
                <InstructorPhoto
                  name={initial.displayName}
                  url={initial.photoUrl}
                  className="size-20 text-2xl"
                />
                <input
                  ref={input}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="peer sr-only"
                  aria-label={copy.photoPick}
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    event.target.value = '';
                    if (!file) return;
                    if (!file.type.startsWith('image/')) {
                      setNote({ kind: 'error', text: copy.photoOpenError });
                      return;
                    }
                    setPending((current) => ({ id: (current?.id ?? 0) + 1, file }));
                  }}
                />
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={photoBusy}
                  className="peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-focus"
                  onClick={() => {
                    input.current?.click();
                  }}
                >
                  <ImagePlus aria-hidden />
                  {photoBusy
                    ? copy.photoSaving
                    : initial.photoPath
                      ? copy.photoChange
                      : copy.photoPick}
                </Button>
                {initial.photoPath ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={photoBusy}
                    onClick={() => {
                      setConfirmingRemove(true);
                    }}
                  >
                    {copy.photoRemove}
                  </Button>
                ) : null}
              </div>
              <p className="m-0 text-sm text-fg-muted">{copy.photoNote}</p>
              {confirmingRemove && initial.photoPath ? (
                <ConfirmPanel
                  title={copy.photoRemoveTitle}
                  body={copy.photoRemoveBody}
                  confirmLabel={copy.photoRemoveConfirm}
                  busy={photoBusy}
                  onCancel={() => {
                    setConfirmingRemove(false);
                  }}
                  onConfirm={() => {
                    setConfirmingRemove(false);
                    void remove();
                  }}
                />
              ) : null}
              {pending ? (
                <Suspense
                  fallback={<p className="text-sm text-fg-muted">{t.account.avatarLoading}</p>}
                >
                  <AvatarCropper
                    key={pending.id}
                    file={pending.file}
                    onConfirm={(dataUrl) => void upload(dataUrl)}
                    onCancel={() => {
                      setPending(null);
                    }}
                  />
                </Suspense>
              ) : null}
            </>
          )}
        </Card>
        <Card framed aria-labelledby="estado-perfil" className="flex flex-col gap-2">
          <h2 id="estado-perfil" className="m-0 text-lg font-bold text-fg">
            {profilePreviewText.states}
          </h2>
          <ProfileStates profile={initial} />
          <p className="m-0 text-sm text-fg-muted">{copy.reviewNote}</p>
        </Card>
      </div>
    </div>
  );
}

export function InstructorProfileScreen({
  api = defaultProfilePanelApi,
  enabled = isFeatureEnabled('instructorProfiles'),
  loadPublic = defaultLoadInstructor,
}: {
  api?: ProfilePanelApi;
  /** La página como la ven los alumnos, para la vista previa */
  loadPublic?: LoadInstructor;
  /** Se pasa en pruebas. Por omisión lee la bandera instructorProfiles */
  enabled?: boolean;
}) {
  const load = useCallback(() => (enabled ? api.load() : Promise.resolve(null)), [api, enabled]);
  const { state, retry } = useLoaded(load);
  const { note, setNote } = useActionNote();
  const recount = use(RecountContext);
  const [previewing, setPreviewing] = useState(false);
  if (!enabled) return null;
  const savedSlug =
    state.status === 'ready' && state.value?.ok ? (state.value.profile?.slug ?? null) : null;
  return (
    <section aria-label={copy.title} className="flex flex-col gap-3">
      {savedSlug === null ? null : (
        <TabControls>
          <Button
            variant="secondary"
            onClick={() => {
              setPreviewing(true);
            }}
          >
            <Eye aria-hidden />
            {profilePreviewText.open}
          </Button>
        </TabControls>
      )}
      <p className="m-0 text-sm text-fg-muted">{copy.description}</p>
      {savedSlug === null ? null : (
        <ProfilePreviewDrawer
          open={previewing}
          onClose={() => {
            setPreviewing(false);
          }}
          slug={savedSlug}
          load={loadPublic}
        />
      )}
      {state.status === 'ready' && state.value?.ok ? (
        <RequestNotice requests={state.value.requests} />
      ) : null}
      <ActionNote note={note} />
      {state.status === 'loading' ? <LoadingState label={copy.loading} /> : null}
      {state.status === 'error' || (state.status === 'ready' && state.value?.ok === false) ? (
        <div className="flex flex-col items-start gap-2">
          <p role="alert" className="rounded-lg bg-danger-soft p-3 text-sm text-danger">
            {state.status === 'ready' && state.value?.ok === false
              ? loadFailureText(state.value.reason)
              : copy.loadFailed}
          </p>
          <Button variant="secondary" size="sm" onClick={retry}>
            {copy.retry}
          </Button>
        </div>
      ) : null}
      {state.status === 'ready' && state.value?.ok ? (
        <ProfileForm
          // Al guardar se vuelve a leer y el formulario se arma otra vez con lo guardado
          key={`${state.value.profile?.slug ?? 'nuevo'}-${state.value.profile?.published ? 'p' : 'r'}-${state.value.profile?.photoPath ?? 'sin'}`}
          api={api}
          initial={state.value.profile}
          setNote={setNote}
          reload={() => {
            retry();
            recount();
          }}
        />
      ) : null}
    </section>
  );
}
