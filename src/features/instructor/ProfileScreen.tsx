// Mi perfil público (instructor). Dirección, nombre, una línea, semblanza y foto. Un administrador lo revisa antes de
// publicarlo, y cada cambio de texto, de dirección o de foto lo regresa a revisión. La foto se recorta con el mismo
// recortador de la foto de perfil, se sube a su carpeta y no admite direcciones de otros sitios. Solo con la bandera
// instructorProfiles prendida. Sin ella lleva a Mis materias y no pide nada a la nube
import { ImagePlus } from 'lucide-react';
import { lazy, Suspense, useCallback, useRef, useState, type SyntheticEvent } from 'react';
import { Navigate } from 'react-router';
import { isFeatureEnabled } from '@/config/featureFlags';
import type { ProfileWriteFailure, SaveProfileResult } from '@/data/instructor/profiles';
import { PROFILE_LIMITS, SLUG_PATTERN } from '@/data/instructor/profiles';
import {
  defaultProfilePanelApi,
  type MyProfileView,
  type ProfilePanelApi,
} from '@/features/instructors/loaders';
import { instructorPath } from '@/features/instructors/paths';
import { useLoaded } from '@/features/store/useLoaded';
import { instructorsLaneText } from '@/i18n/lanes/instructors';
import { panelsLaneText } from '@/i18n/lanes/panels';
import { t } from '@/i18n/es-MX';
import { Avatar } from '@/ui/components/avatar';
import { Badge } from '@/ui/components/badge';
import { Button } from '@/ui/components/button';
import { TextAreaField, TextField } from '@/ui/components/field';
import { LoadingState } from '@/ui/states/states';
import { ActionNote, Panel } from './InstructorShared';
import { useActionNote } from './instructorState';

const AvatarCropper = lazy(() =>
  import('@/features/profile/AvatarCropper').then((module) => ({ default: module.AvatarCropper })),
);

const copy = instructorsLaneText.panel;

type Profile = MyProfileView['profile'];

const failureText = (reason: ProfileWriteFailure) => copy.failures[reason];

function ProfileForm({
  api,
  initial,
  reload,
}: {
  api: ProfilePanelApi;
  initial: Profile | null;
  reload: () => void;
}) {
  const [slug, setSlug] = useState(initial?.slug ?? '');
  const [name, setName] = useState(initial?.displayName ?? '');
  const [tagline, setTagline] = useState(initial?.tagline ?? '');
  const [bio, setBio] = useState(initial?.bio ?? '');
  const [busy, setBusy] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<{ id: number; file: File } | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const { note, setNote } = useActionNote();

  const published = initial?.published ?? false;
  const slugClean = slug.trim().toLowerCase();
  const slugOk =
    slugClean.length >= PROFILE_LIMITS.slugMin &&
    slugClean.length <= PROFILE_LIMITS.slugMax &&
    SLUG_PATTERN.test(slugClean);

  const finish = (result: SaveProfileResult, done: (published: boolean) => string) => {
    if (!result.ok) {
      setNote({ kind: 'error', text: failureText(result.reason) });
      return false;
    }
    setNote({ kind: 'ok', text: done(result.published) });
    reload();
    return true;
  };

  const save = async (event: SyntheticEvent) => {
    event.preventDefault();
    if (!slugOk) {
      setError(copy.failures.invalid_slug);
      return;
    }
    setError(null);
    setBusy(true);
    const result = await api.save({
      slug: slugClean,
      displayName: name.trim(),
      tagline: tagline.trim(),
      bio: bio.trim(),
    });
    setBusy(false);
    finish(result, (stillPublished) => (stillPublished ? copy.savedPublished : copy.savedReview));
  };

  const upload = async (dataUrl: string) => {
    setPending(null);
    setPhotoBusy(true);
    const result = await api.uploadPhoto(dataUrl);
    setPhotoBusy(false);
    finish(result, () => copy.photoSavedReview);
  };

  const remove = async () => {
    setPhotoBusy(true);
    const result = await api.removePhoto();
    setPhotoBusy(false);
    finish(result, () => copy.photoRemoved);
  };

  return (
    <div className="flex flex-col gap-6">
      <ActionNote note={note} />
      <p className="m-0 flex flex-wrap items-center gap-2 text-sm text-fg-muted">
        <span className="font-semibold text-fg">{copy.statusLabel}</span>
        {initial === null ? (
          <Badge variant="neutral">{copy.statusNew}</Badge>
        ) : published ? (
          <Badge variant="success">{copy.statusPublished}</Badge>
        ) : (
          <Badge variant="warning">{copy.statusReview}</Badge>
        )}
      </p>
      <p className="m-0 text-sm text-fg-muted">{copy.reviewNote}</p>

      <form className="flex flex-col gap-4" onSubmit={(event) => void save(event)}>
        <TextField
          label={copy.slugLabel}
          hint={copy.slugHint}
          value={slug}
          maxLength={PROFILE_LIMITS.slugMax}
          autoCapitalize="none"
          spellCheck={false}
          error={error}
          onChange={(event) => {
            setSlug(event.target.value);
          }}
        />
        {slugOk ? (
          <p className="m-0 text-sm text-fg-muted">
            {copy.previewLabel} <span className="font-mono">{instructorPath(slugClean)}</span>
          </p>
        ) : null}
        <TextField
          label={copy.nameLabel}
          hint={copy.nameHint}
          value={name}
          maxLength={PROFILE_LIMITS.name}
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
        <TextAreaField
          label={copy.bioLabel}
          hint={copy.bioHint(Math.max(PROFILE_LIMITS.bio - bio.length, 0))}
          value={bio}
          maxLength={PROFILE_LIMITS.bio}
          rows={8}
          onChange={(event) => {
            setBio(event.target.value);
          }}
        />
        <div>
          <Button type="submit" disabled={busy || name.trim().length < 2}>
            {busy ? copy.saving : copy.save}
          </Button>
        </div>
      </form>

      <section aria-labelledby="foto-perfil" className="flex flex-col gap-3">
        <h3 id="foto-perfil" className="m-0 text-base font-bold text-fg">
          {copy.photoTitle}
        </h3>
        {initial === null ? (
          <p className="m-0 text-sm text-fg-muted">{copy.photoNeedsProfile}</p>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-3">
              <Avatar
                name={initial.displayName}
                src={initial.photoUrl}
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
                  onClick={() => void remove()}
                >
                  {copy.photoRemove}
                </Button>
              ) : null}
            </div>
            <p className="m-0 text-sm text-fg-muted">{copy.photoNote}</p>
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
      </section>
    </div>
  );
}

export function InstructorProfileScreen({
  api = defaultProfilePanelApi,
  enabled = isFeatureEnabled('instructorProfiles'),
}: {
  api?: ProfilePanelApi;
  /** Se pasa en pruebas. Por omisión lee la bandera instructorProfiles */
  enabled?: boolean;
}) {
  const load = useCallback(() => (enabled ? api.load() : Promise.resolve(null)), [api, enabled]);
  const { state, retry } = useLoaded(load);
  if (!enabled) return <Navigate to={panelsLaneText.paths.instructorSubjects} replace />;
  return (
    <Panel title={copy.title} description={copy.description}>
      {state.status === 'loading' ? <LoadingState label={copy.loading} /> : null}
      {state.status === 'error' || (state.status === 'ready' && state.value?.ok === false) ? (
        <div className="flex flex-col items-start gap-2">
          <p role="alert" className="rounded-lg bg-danger-soft p-3 text-sm text-danger">
            {
              copy.failures[
                state.status === 'ready' && state.value?.ok === false
                  ? state.value.reason
                  : 'failed'
              ]
            }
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
          reload={retry}
        />
      ) : null}
    </Panel>
  );
}
