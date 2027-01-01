// Por atender. Lo que el instructor puede resolver va primero y solo el primero lleva botón lleno, los demás abren con
// tocar su renglón. Lo que espera al administrador va aparte y sin contarse
import {
  ChevronRight,
  CircleCheck,
  FileVideo,
  Hourglass,
  IdCard,
  Pencil,
  Tag,
  type LucideIcon,
} from 'lucide-react';
import { useId } from 'react';
import { Link } from 'react-router';
import { Muted } from '@/features/shared/panels/HomeCard';
import { panelFrameText } from '@/i18n/lanes/panelFrame';
import { panelHomeText } from '@/i18n/lanes/panelHome';
import { cn } from '@/ui/cn';
import { Button } from '@/ui/components/button';
import { fromInstructor } from '../courseOrigin';
import { SummaryCard } from './SummaryCard';
import type { AttendItem, ToAttend } from './toAttend';
import type { Reading } from './useReading';

const text = panelHomeText.instructor.attend;
const card = panelFrameText.card;

const ICONS: Record<AttendItem['kind'], LucideIcon> = {
  material: FileVideo,
  drafts: Pencil,
  profile: IdCard,
  waiting: Hourglass,
  price: Tag,
};

export function ToAttendCard({
  reading,
  pricesUnread = false,
  onRetryProfile,
  className,
}: {
  reading: Reading<ToAttend>;
  pricesUnread?: boolean;
  /** Solo si el perfil no se pudo leer. Entonces no se sabe si le pidieron algo y no se dice que todo está en orden */
  onRetryProfile?: (() => void) | undefined;
  className?: string;
}) {
  const waitingId = useId();
  const { state } = reading;
  const count = state.status === 'ready' ? state.value.mine.length : 0;
  return (
    <SummaryCard
      title={text.title}
      reading={reading}
      card="attend"
      {...(className ? { className } : {})}
      badge={
        count > 0 ? (
          <span className="grid h-6 min-w-6 place-items-center rounded-full bg-primary-soft px-1.5 text-sm font-bold text-heading tabular-nums">
            <span aria-hidden>{count}</span>
            <span className="sr-only">{text.count(count)}</span>
          </span>
        ) : undefined
      }
    >
      {({ mine, waiting, unread }) => (
        <>
          {mine.length > 0 ? (
            <ul aria-label={text.listLabel} className="m-0 flex list-none flex-col gap-1 p-0">
              {mine.map((item, index) => (
                <Row key={item.key} item={item} first={index === 0} />
              ))}
            </ul>
          ) : unread.length === 0 && !onRetryProfile ? (
            <p className="m-0 flex items-center gap-2 text-base text-fg-muted">
              <CircleCheck aria-hidden className="size-4.5 shrink-0 text-success" />
              {text.empty}
            </p>
          ) : null}
          {onRetryProfile ? (
            <div role="alert" className="flex flex-col items-start gap-2">
              <p className="m-0 text-sm text-danger">{text.profileUnread}</p>
              <Button
                variant="secondary"
                size="sm"
                className="max-lg:min-h-touch"
                aria-label={card.retryFor(text.profile)}
                onClick={onRetryProfile}
              >
                {card.retry}
              </Button>
            </div>
          ) : null}
          {waiting.length > 0 ? (
            <div className="flex flex-col gap-1 border-t border-line pt-3">
              <h3 id={waitingId} className="m-0 text-sm font-semibold text-fg-muted">
                {text.waiting}
              </h3>
              <ul aria-labelledby={waitingId} className="m-0 flex list-none flex-col gap-1 p-0">
                {waiting.map((item) => (
                  <Row key={item.key} item={item} />
                ))}
              </ul>
            </div>
          ) : null}
          {unread.length > 0 ? <Muted>{text.unread(unread.join(', '))}</Muted> : null}
          {pricesUnread ? <Muted>{text.pricesUnread}</Muted> : null}
        </>
      )}
    </SummaryCard>
  );
}

function Row({ item, first = false }: { item: AttendItem; first?: boolean }) {
  const Icon = ICONS[item.kind];
  const what = `${item.title}, ${item.detail}`;
  return (
    <li
      className={cn(
        'relative -mx-2 flex min-h-touch gap-3 rounded-md px-2 py-1.5 has-[a[data-row]]:hover:bg-muted',
        // Sin lugar a un lado, el botón del primero baja bajo su texto y el icono se queda arriba
        first ? 'items-start' : 'items-center',
      )}
    >
      <span
        aria-hidden
        className="grid size-9 shrink-0 place-items-center rounded-md bg-primary-soft text-primary-ink"
      >
        <Icon strokeWidth={1.75} className="size-4.5" />
      </span>
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-2">
        <span className="flex min-w-0 flex-1 basis-36 flex-col">
          {first ? (
            <span className="text-base font-semibold text-fg">{item.title}</span>
          ) : (
            <Link
              data-row
              to={item.to}
              state={fromInstructor}
              className="text-base font-semibold text-fg after:absolute after:inset-0 after:rounded-md after:content-['']"
            >
              {item.title}
            </Link>
          )}
          <span className="text-sm break-words text-fg-muted">{item.detail}</span>
        </span>
        {first && item.action !== null ? (
          <Button asChild size="sm" className="max-lg:min-h-touch">
            <Link
              to={item.to}
              state={fromInstructor}
              aria-label={text.actionFor(item.action, what)}
            >
              {item.action}
            </Link>
          </Button>
        ) : (
          <ChevronRight aria-hidden className="size-4 shrink-0 text-fg-muted" />
        )}
      </div>
    </li>
  );
}
