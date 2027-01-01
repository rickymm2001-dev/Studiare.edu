// Invitación a un grupo de estudio (/grupo/:code). Quien recibe el enlace por WhatsApp ve el grupo, su curso y los
// lugares, y entra con un toque. Sin sesión lo lleva a entrar y lo regresa aquí. Sin el porcentaje del curso lo invita a
// completarlo, porque la sesión en vivo es para ese nivel. La base vuelve a revisar todo al entrar
import { Users } from 'lucide-react';
import { useCallback, useState } from 'react';
import { Link, Navigate, useParams } from 'react-router';
import { ScreenHeader } from '@/app/layout/ScreenHeader';
import { isFeatureEnabled } from '@/config/featureFlags';
import type { CourseSupportApi } from '@/data/catalog/courseSupport';
import { normalizeGroupCode } from '@/engines/courseSupport';
import { useSignedOut } from '@/features/catalog/useSignedOut';
import { coursePath, myCoursesPath } from '@/features/store/paths';
import { useLoaded } from '@/features/store/useLoaded';
import { accessLaneText } from '@/i18n/lanes/access';
import { supportLaneText } from '@/i18n/lanes/support';
import { Button } from '@/ui/components/button';
import { EmptyState, LoadingState } from '@/ui/states/states';
import { defaultCourseSupportApi } from './api';
import { groupErrorText } from './groupErrors';
import { groupInvitePath } from './paths';

const text = supportLaneText.join;

export interface JoinGroupScreenProps {
  api?: Pick<CourseSupportApi, 'previewGroup' | 'joinGroup'>;
  code?: string;
  enabled?: boolean;
}

export function JoinGroupScreen({
  enabled = isFeatureEnabled('courseSupport'),
  ...props
}: JoinGroupScreenProps) {
  const signedOut = useSignedOut();
  if (!enabled) return <Navigate to={myCoursesPath} replace />;
  if (signedOut) return <SignedOutInvite code={props.code} />;
  return <JoinGroupBody {...props} />;
}

function SignedOutInvite({ code }: { code: string | undefined }) {
  const params = useParams();
  const from = groupInvitePath(code ?? params.code ?? '');
  return (
    <>
      <ScreenHeader title={text.title} />
      <EmptyState
        title={text.signIn}
        description={text.signInBody}
        action={
          <div className="flex flex-wrap gap-2">
            <Button asChild>
              <Link to={accessLaneText.paths.signIn} state={{ from }}>
                {text.signInButton}
              </Link>
            </Button>
            <Button asChild variant="secondary">
              <Link to={accessLaneText.paths.signUp} state={{ from }}>
                {text.signUpButton}
              </Link>
            </Button>
          </div>
        }
      />
    </>
  );
}

function JoinGroupBody({
  api = defaultCourseSupportApi,
  code: codeProp,
}: Omit<JoinGroupScreenProps, 'enabled'>) {
  const params = useParams();
  const code = normalizeGroupCode(codeProp ?? params.code ?? '');
  const load = useCallback(
    () =>
      code === null
        ? Promise.resolve({ ok: true as const, preview: null })
        : api.previewGroup(code),
    [api, code],
  );
  const { state, retry } = useLoaded(load);
  const [busy, setBusy] = useState(false);
  const [joined, setJoined] = useState(false);
  const [error, setError] = useState<string | null>(null);

  let body;
  if (state.status === 'loading') {
    body = <LoadingState label={text.loading} />;
  } else if (state.status === 'error' || !state.value.ok) {
    // Un fallo de red no deja al alumno sin salida. Reintentar vuelve a pedir el grupo con el mismo enlace
    body = (
      <EmptyState
        title={text.title}
        description={supportLaneText.mine.errors.failed}
        action={
          <Button type="button" variant="secondary" onClick={retry}>
            {supportLaneText.mine.errors.retry}
          </Button>
        }
      />
    );
  } else if (state.value.preview === null || code === null) {
    body = (
      <EmptyState
        title={text.notFound}
        action={
          <Button asChild variant="secondary">
            <Link to={myCoursesPath}>{text.goToMyCourses}</Link>
          </Button>
        }
      />
    );
  } else {
    const preview = state.value.preview;
    const enough = preview.myCoveragePct >= preview.liveThresholdPct;
    const join = async () => {
      setBusy(true);
      setError(null);
      const result = await api.joinGroup(code);
      setBusy(false);
      if (result.ok) setJoined(true);
      else setError(groupErrorText(result.reason, preview.liveThresholdPct));
    };
    body = (
      <article className="flex max-w-xl flex-col gap-4 rounded-xl border border-line bg-surface p-5 shadow-card">
        <div className="flex items-center gap-3">
          <span className="inline-flex size-11 items-center justify-center rounded-full bg-primary-soft text-heading">
            <Users aria-hidden className="size-5" />
          </span>
          <div className="flex flex-col">
            <p className="m-0 text-lg font-extrabold text-heading">
              {text.group(preview.groupName, preview.subjectTitle)}
            </p>
            <p className="m-0 text-sm text-fg-muted">
              {text.places(preview.members, preview.groupMax)}
            </p>
          </div>
        </div>
        {joined || preview.alreadyMember ? (
          <>
            <p role="status" className="m-0 text-sm font-semibold text-success">
              {joined ? text.joined : text.already}
            </p>
            <Button asChild className="self-start">
              <Link to={myCoursesPath}>{text.goToMyCourses}</Link>
            </Button>
          </>
        ) : !enough ? (
          <>
            <p className="m-0 text-sm text-fg">
              {text.needsMore(preview.liveThresholdPct, preview.myCoveragePct)}
            </p>
            <Button asChild className="self-start">
              <Link to={coursePath(preview.subjectSlug)}>{text.goToCourse}</Link>
            </Button>
          </>
        ) : preview.full ? (
          <p className="m-0 text-sm text-fg">{text.full}</p>
        ) : (
          <Button type="button" className="self-start" disabled={busy} onClick={() => void join()}>
            {busy ? text.joining : text.joinButton}
          </Button>
        )}
        {error ? (
          <p role="alert" className="m-0 text-sm text-danger">
            {error}
          </p>
        ) : null}
      </article>
    );
  }

  return (
    <>
      <ScreenHeader title={text.title} />
      {body}
    </>
  );
}
