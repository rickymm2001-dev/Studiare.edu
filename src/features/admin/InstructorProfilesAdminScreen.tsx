// Perfiles públicos de instructores (revisión del admin). Lista el nombre, la línea, la semblanza y la foto de cada
// perfil, con los que esperan revisión primero, para publicarlos o despublicarlos. Cada cambio queda en la bitácora
// del panel de cursos. Solo con la bandera instructorProfiles prendida. Sin ella lleva a Accesos y no pide nada a la nube
import { useCallback, useState } from 'react';
import { Link, Navigate } from 'react-router';
import { isFeatureEnabled } from '@/config/featureFlags';
import {
  defaultProfileAdminApi,
  type AdminProfileView,
  type ProfileAdminApi,
} from '@/features/instructors/loaders';
import { instructorPath } from '@/features/instructors/paths';
import { useLoaded } from '@/features/store/useLoaded';
import { instructorsLaneText } from '@/i18n/lanes/instructors';
import { panelsLaneText } from '@/i18n/lanes/panels';
import { Avatar } from '@/ui/components/avatar';
import { Badge } from '@/ui/components/badge';
import { Button } from '@/ui/components/button';
import { LoadingState } from '@/ui/states/states';
import { ActionNote, Panel } from './CourseAdminShared';
import { useActionNote } from './courseAdminState';

const copy = instructorsLaneText.admin;

function ProfileRow({
  profile,
  busy,
  onToggle,
}: {
  profile: AdminProfileView;
  busy: boolean;
  onToggle: (profile: AdminProfileView) => void;
}) {
  return (
    <li className="flex flex-wrap items-start justify-between gap-3 rounded-md border border-line p-3">
      <div className="flex min-w-0 flex-1 gap-3">
        <Avatar
          name={profile.displayName}
          src={profile.photoUrl}
          className="size-16 shrink-0 text-xl"
        />
        <div className="flex min-w-0 flex-col gap-1 text-sm">
          <span className="flex flex-wrap items-center gap-2 font-semibold">
            {profile.displayName}
            {profile.published ? (
              <Badge variant="success">{copy.publishedBadge}</Badge>
            ) : (
              <Badge variant="warning">{copy.reviewBadge}</Badge>
            )}
          </span>
          <span className="text-fg-muted">{profile.tagline}</span>
          <span className="text-fg-muted">{copy.address(profile.slug)}</span>
          {profile.photoUrl ? null : <span className="text-fg-muted">{copy.noPhoto}</span>}
          <span className="whitespace-pre-line break-words">{profile.bio || copy.noBio}</span>
          {profile.published ? (
            <Link
              to={instructorPath(profile.slug)}
              className="inline-flex min-h-11 items-center self-start underline underline-offset-4"
            >
              {copy.seePublic}
            </Link>
          ) : null}
        </div>
      </div>
      <Button
        variant="secondary"
        size="sm"
        disabled={busy}
        aria-label={
          profile.published
            ? copy.unpublishFor(profile.displayName)
            : copy.publishFor(profile.displayName)
        }
        onClick={() => {
          onToggle(profile);
        }}
      >
        {profile.published ? copy.unpublish : copy.publish}
      </Button>
    </li>
  );
}

function ProfilesList({ api }: { api: ProfileAdminApi }) {
  const load = useCallback(() => api.list(), [api]);
  const { state, retry } = useLoaded(load);
  const [busy, setBusy] = useState(false);
  const { note, setNote } = useActionNote();

  const toggle = async (profile: AdminProfileView) => {
    setBusy(true);
    const result = await api.publish(profile.userId, !profile.published);
    setBusy(false);
    if (!result.ok) {
      setNote({ kind: 'error', text: copy.failures[result.reason] });
      return;
    }
    setNote({
      kind: 'ok',
      text: !result.changed
        ? copy.unchanged
        : profile.published
          ? copy.unpublished
          : copy.published,
    });
    retry();
  };

  const failure =
    state.status === 'error'
      ? true
      : state.status === 'ready' && !state.value.ok
        ? state.value.reason
        : null;

  return (
    <Panel title={copy.title} description={copy.description}>
      <ActionNote note={note} />
      {state.status === 'loading' ? <LoadingState label={copy.loading} /> : null}
      {failure !== null ? (
        <div className="flex flex-col items-start gap-2">
          <p role="alert" className="rounded-lg bg-danger-soft p-3 text-sm text-danger">
            {failure === true || failure === 'failed' ? copy.errorBody : copy.failures[failure]}
          </p>
          <Button variant="secondary" size="sm" onClick={retry}>
            {copy.retry}
          </Button>
        </div>
      ) : null}
      {state.status === 'ready' && state.value.ok ? (
        state.value.profiles.length === 0 ? (
          <p className="text-sm text-fg-muted">{copy.empty}</p>
        ) : (
          <ul aria-label={copy.title} className="m-0 flex list-none flex-col gap-2 p-0">
            {state.value.profiles.map((profile) => (
              <ProfileRow
                key={profile.userId}
                profile={profile}
                busy={busy}
                onToggle={(target) => void toggle(target)}
              />
            ))}
          </ul>
        )
      ) : null}
    </Panel>
  );
}

export function InstructorProfilesAdminScreen({
  api = defaultProfileAdminApi,
  enabled = isFeatureEnabled('instructorProfiles'),
}: {
  api?: ProfileAdminApi;
  /** Se pasa en pruebas. Por omisión lee la bandera instructorProfiles */
  enabled?: boolean;
}) {
  if (!enabled) return <Navigate to={panelsLaneText.paths.courseAdminAccess} replace />;
  return <ProfilesList api={api} />;
}
