// Los datos de una solicitud de devolución. Con la regla puesta, los días y lo visto van con una barra contra el plazo y el
// límite que están hoy en Configuración. Los dos se miden al momento en que se pidió, como los juzgó el servidor al
// recibirla. Así una que se pidió a tiempo no sale vencida por revisarse después. Si después de pedirla siguió viendo clases,
// también va lo que lleva hoy. Aquí no se decide si procede
import type { ReactNode } from 'react';
import type { RefundQueueRow } from '@/data/admin/courseRefundsAdmin';
import { commerceLaneText } from '@/i18n/lanes/commerce';
import { cn } from '@/ui/cn';
import { ProgressBar } from '@/ui/components/progress-bar';
import { text as adminText } from '../courseAdminState';
import { pick } from './refundsApi';
import type { RefundRule } from './useRefundRule';

const text = commerceLaneText.refunds.admin;
const facts = adminText.salesDesk.facts;

const paidWith = (row: RefundQueueRow): string | null => {
  if (row.chargedMxn === 0) return text.paidWithCredits;
  if (row.method === null) return null;
  return text.method(pick(commerceLaneText.purchase.methods, row.method, (entry) => entry.label));
};
const dayIn = (iso: string, timeZone: string): string =>
  new Date(iso).toLocaleDateString('es-MX', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone,
  });
/** El número de día en esa zona, para restar días naturales sin que cuente la hora */
const dayNumber = (iso: string, timeZone: string): number =>
  Date.parse(new Intl.DateTimeFormat('en-CA', { timeZone }).format(new Date(iso))) / 86_400_000;

/** Días naturales del pago a la solicitud, en la zona de la regla. El día del pago es el cero */
const daysToRequest = (row: RefundQueueRow, timeZone: string): number =>
  Math.max(0, dayNumber(row.requestedAt, timeZone) - dayNumber(row.paidAt, timeZone));
const watchedOf = (row: RefundQueueRow): string =>
  row.watchedPercentAtRequest === null
    ? text.watchedUnknown
    : text.watched(row.watchedPercentAtRequest);

function Measure({
  label,
  value,
  limit,
  over,
  limitText,
}: {
  label: string;
  value: number;
  limit: number;
  over: boolean;
  limitText: string;
}) {
  return (
    <>
      <ProgressBar
        value={value}
        max={limit}
        label={`${label}. ${limitText}`}
        className="h-1.5 bg-line [&>div]:bg-primary-ink"
      />
      <span className={cn('text-sm', over ? 'font-semibold text-warning' : 'text-fg-muted')}>
        {limitText}
      </span>
    </>
  );
}

function Cell({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <li className="flex min-w-0 flex-col gap-1.5">
      <span className="text-sm font-semibold text-fg">{title}</span>
      {children}
    </li>
  );
}

/** La franja con los cuatro datos que pesan para decidir */
export function RefundFacts({ row, rule }: { row: RefundQueueRow; rule: RefundRule }) {
  const { timeZone } = rule;
  const days = daysToRequest(row, timeZone);
  const watched = row.watchedPercentAtRequest;
  const today = row.currentWatchedPercent;
  const method = paidWith(row);
  return (
    <ul className="m-0 grid list-none grid-cols-2 gap-x-5 gap-y-4 rounded-lg bg-muted p-4 xl:grid-cols-4">
      <Cell title={facts.asked(days)}>
        {rule.windowDays === null ? null : (
          <Measure
            label={facts.asked(days)}
            value={days}
            limit={rule.windowDays}
            over={days > rule.windowDays}
            limitText={(days > rule.windowDays ? facts.daysOver : facts.daysLimit)(rule.windowDays)}
          />
        )}
        <span className="text-sm text-fg-muted">
          {facts.askedOn(dayIn(row.requestedAt, timeZone))}
        </span>
      </Cell>
      <Cell title={watchedOf(row)}>
        {watched === null || rule.maxWatchedPercent === null ? null : (
          <Measure
            label={text.watched(watched)}
            value={watched}
            limit={rule.maxWatchedPercent}
            over={watched >= rule.maxWatchedPercent}
            limitText={(watched >= rule.maxWatchedPercent ? facts.watchedOver : facts.watchedLimit)(
              rule.maxWatchedPercent,
            )}
          />
        )}
        {today === null || (watched !== null && today <= watched) ? null : (
          <span
            className={cn(
              'text-sm',
              rule.maxWatchedPercent !== null && today >= rule.maxWatchedPercent
                ? 'font-semibold text-warning'
                : 'text-fg-muted',
            )}
          >
            {facts.watchedToday(today)}
          </span>
        )}
      </Cell>
      <Cell title={text.files(row.filesDownloaded)} />
      {method === null ? null : (
        <Cell title={method}>
          <span className="text-sm text-fg-muted">{facts.paidOn(dayIn(row.paidAt, timeZone))}</span>
        </Cell>
      )}
    </ul>
  );
}

/** Los mismos datos en una línea, para lo que ya se decidió */
export function RefundFactsLine({ row }: { row: RefundQueueRow }) {
  const method = paidWith(row);
  return (
    <ul className="m-0 flex list-none flex-wrap gap-x-4 gap-y-0.5 p-0 text-sm text-fg-muted">
      {row.daysSincePaid === null ? null : <li>{text.days(row.daysSincePaid)}</li>}
      <li>{watchedOf(row)}</li>
      <li>{text.files(row.filesDownloaded)}</li>
      {method === null ? null : <li>{method}</li>}
    </ul>
  );
}
