// El renglón del final de Inicio. Si los videos, la página y los próximos cursos van bien, se dice en corto. Lo que falla
// se nota y lleva a donde se resuelve. Al final va el aviso para todos, que de otro modo solo se encuentra en Por revisar
import { Check, Megaphone, TriangleAlert } from 'lucide-react';
import { Link } from 'react-router';
import { formatDateTime } from '../format';
import type { PanelStatus } from '@/features/shared/panels/panelStatus';
import { adminBoardText } from '@/i18n/lanes/adminBoard';
import { panelHomeText } from '@/i18n/lanes/panelHome';
import { panelsNav } from '@/i18n/lanes/panelsNav';
import { cn } from '@/ui/cn';
import { NOTICE_PATH } from '../adminPlaces';
import type { ErrorCounts, VideoCounts } from './homeData';
import { hasFailed, type Reading } from './homeReading';
import { ReadingFailed } from './HomeBlock';

const text = adminBoardText.home.rest;
const copy = panelHomeText.admin;
const { paths, adminPanels } = panelsNav;

interface Fact {
  label: string;
  to: string;
  tone?: 'bad' | 'good';
}

function videoFacts({ failed, review, processing }: VideoCounts): Fact[] {
  const to = paths.adminCourses;
  return [
    ...(failed > 0 ? [{ label: copy.videos.failed(failed), to, tone: 'bad' as const }] : []),
    ...(review > 0 ? [{ label: copy.videos.review(review), to, tone: 'bad' as const }] : []),
    ...(failed + review === 0 ? [{ label: text.videosOk, to, tone: 'good' as const }] : []),
    ...(processing > 0 ? [{ label: text.videosWorking(processing), to }] : []),
  ];
}

function errorFact({ times, more, lastSeen }: ErrorCounts): Fact {
  const to = paths.adminSite;
  if (times === 0) return { label: text.errorsOk, to, tone: 'good' };
  const last = lastSeen ? `. ${copy.errors.last(formatDateTime(lastSeen))}` : '';
  return { label: `${text.errors(times, more)}${last}`, to, tone: 'bad' };
}

export function RestLine({
  videos,
  errors,
  waitlist,
}: {
  videos: Reading<VideoCounts>;
  errors: Reading<ErrorCounts>;
  /** Cuántos se anotaron en los próximos cursos */
  waitlist: PanelStatus | null | undefined;
}) {
  const facts: Fact[] = [
    ...(videos.result?.ok ? videoFacts(videos.result.value) : []),
    ...(errors.result?.ok ? [errorFact(errors.result.value)] : []),
    ...(waitlist
      ? [{ label: text.waitlist(waitlist.status), to: `${paths.admin}/${adminPanels.waitlist}` }]
      : []),
  ];
  const broken = [videos, errors].filter((reading) => hasFailed(reading.result));
  return (
    <section aria-label={text.title} className="flex flex-wrap items-center gap-x-6 gap-y-1">
      {facts.map(({ label, to, tone }) => {
        const Icon = tone === 'bad' ? TriangleAlert : Check;
        return (
          <Link
            key={label}
            to={to}
            className={cn(
              'inline-flex min-h-9 items-center gap-1.5 text-sm hover:underline pointer-coarse:min-h-touch',
              tone === 'bad' ? 'font-semibold text-danger' : 'text-fg-muted',
            )}
          >
            {tone ? (
              <Icon
                aria-hidden
                className={cn('size-4 shrink-0', tone === 'good' && 'text-success')}
              />
            ) : null}
            {label}
          </Link>
        );
      })}
      {broken.length > 0 ? (
        <ReadingFailed
          title={text.title}
          onRetry={() => {
            for (const reading of broken) reading.retry();
          }}
        />
      ) : null}
      <Link
        to={NOTICE_PATH}
        className="inline-flex min-h-9 items-center gap-1.5 text-sm font-semibold text-primary-ink hover:underline pointer-coarse:min-h-touch"
      >
        <Megaphone aria-hidden className="size-4 shrink-0" />
        {text.notice}
      </Link>
    </section>
  );
}
