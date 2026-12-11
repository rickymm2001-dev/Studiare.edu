// Cómo se dice cada fallo del simulador. Sin las funciones en la base (missing) se explica sin romper la pantalla
import { Link } from 'react-router';
import { screenPath } from '@/app/screens';
import { ScreenHeader } from '@/app/layout/ScreenHeader';
import type { ExamFailure as Reason } from '@/data/catalog/partialExam';
import { LoadFailed } from '@/features/store/parts';
import { storePath } from '@/features/store/paths';
import { accessLaneText } from '@/i18n/lanes/access';
import { examLaneText } from '@/i18n/lanes/exam';
import { Button } from '@/ui/components/button';
import { EmptyState } from '@/ui/states/states';

const text = examLaneText.errors;

export function ExamFailure({
  reason,
  onRetry,
  title = examLaneText.index.title,
}: {
  reason: Reason;
  onRetry: () => void;
  title?: string;
}) {
  return (
    <>
      <ScreenHeader title={title} />
      <FailureBody reason={reason} onRetry={onRetry} />
    </>
  );
}

export function FailureBody({ reason, onRetry }: { reason: Reason; onRetry: () => void }) {
  switch (reason) {
    case 'missing':
      return (
        <EmptyState
          title={text.missingTitle}
          description={text.missingBody}
          action={
            <Button asChild variant="secondary">
              <Link to={screenPath('review')}>{text.backToStudy}</Link>
            </Button>
          }
        />
      );
    case 'no_access':
      return (
        <EmptyState
          title={text.noAccessTitle}
          description={text.noAccessBody}
          action={
            <Button asChild>
              <Link to={storePath}>{text.goToStore}</Link>
            </Button>
          }
        />
      );
    case 'device':
      return (
        <EmptyState
          title={text.deviceTitle}
          description={text.deviceBody}
          action={
            <Button asChild>
              <Link to={accessLaneText.paths.devices}>{text.devicesLink}</Link>
            </Button>
          }
        />
      );
    case 'unauthorized':
      return (
        <EmptyState
          title={text.unauthorizedTitle}
          description={text.unauthorizedBody}
          action={
            <Button asChild>
              <Link to={accessLaneText.paths.signIn}>{text.signIn}</Link>
            </Button>
          }
        />
      );
    default:
      return <LoadFailed title={text.title} body={text.body} onRetry={onRetry} />;
  }
}
