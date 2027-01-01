// Lo que comparten las solicitudes de devolución en Por resolver y en Devoluciones. El aviso de lo que pasó y el encabezado
// de una solicitud, con sus marcas y los motivos por los que pide una revisión a mano
import { useEffect, useRef, type ReactNode } from 'react';
import type { RefundQueueRow } from '@/data/admin/courseRefundsAdmin';
import { commerceLaneText } from '@/i18n/lanes/commerce';
import { Badge } from '@/ui/components/badge';
import { text as adminText } from '../courseAdminState';
import { pick, refundAmount, titleOf } from './refundsApi';
import { NO_RULE, watchedTooMuchToday, type RefundRule } from './useRefundRule';

const text = commerceLaneText.refunds.admin;
const desk = adminText.salesDesk;

export function Notice({ message, error }: { message: string | null; error: boolean }) {
  if (!message) return null;
  return (
    <p
      role={error ? 'alert' : 'status'}
      className={error ? 'm-0 text-sm text-danger' : 'm-0 text-sm text-fg'}
    >
      {message}
    </p>
  );
}

/** Lo último que se resolvió. Toma el foco, porque el botón que se oprimió se va con su renglón */
export function DoneNotice({ done }: { done: { text: string; at: number } | null }) {
  const box = useRef<HTMLParagraphElement>(null);
  const at = done?.at;
  useEffect(() => {
    if (at !== undefined) box.current?.focus();
  }, [at]);
  if (done === null) return null;
  return (
    <p
      ref={box}
      tabIndex={-1}
      role="status"
      className="m-0 rounded-lg bg-success-soft p-3 text-sm text-success outline-none"
    >
      {done.text}
    </p>
  );
}

export function RefundBadges({ row, rule = NO_RULE }: { row: RefundQueueRow; rule?: RefundRule }) {
  // Que hoy se haya pasado el plazo no cuenta, porque el servidor juzga los días a la fecha en que se pidió. Lo visto sí
  // se juzga a hoy, y el motivo del plazo lo tapa
  const late =
    row.status === 'requested' &&
    row.currentEligible === false &&
    (row.currentReason !== 'outside_window' || watchedTooMuchToday(row, rule));
  if (!row.isException && !row.manualReview && !row.stale && !late) return null;
  return (
    <div className="flex flex-wrap gap-1.5">
      {row.isException ? <Badge variant="warning">{text.badgeException}</Badge> : null}
      {row.manualReview ? <Badge variant="warning">{text.badgeManual}</Badge> : null}
      {row.stale ? <Badge variant="danger">{text.badgeStale}</Badge> : null}
      {late ? <Badge variant="danger">{text.badgeNoLongerEligible}</Badge> : null}
    </div>
  );
}

/** Lo que se compró, de quién y cuánto se cobró */
export function DeskHeader({
  title,
  student,
  email,
  amount,
  large = false,
  children,
}: {
  title: string;
  student: string;
  email: string | null;
  amount: string | null;
  /** El monto de lo que espera una decisión va más grande */
  large?: boolean;
  children?: ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-4">
      <div className="flex min-w-0 flex-col gap-0.5">
        <p className="m-0 font-bold text-heading">{title}</p>
        <p className="m-0 text-sm break-words text-fg-muted">
          {student}
          {email ? `, ${email}` : ''}
        </p>
        {children}
      </div>
      {amount === null ? null : (
        <span
          className={
            large
              ? 'shrink-0 text-2xl font-extrabold tracking-tight text-heading tabular-nums'
              : 'shrink-0 text-lg font-bold text-heading tabular-nums'
          }
        >
          {amount}
        </span>
      )}
    </div>
  );
}

export function RefundHeader({
  row,
  rule,
  large = false,
}: {
  row: RefundQueueRow;
  /** Solo la necesita lo que espera una decisión */
  rule?: RefundRule;
  large?: boolean;
}) {
  return (
    <>
      <DeskHeader
        title={titleOf(row)}
        student={text.student(row.studentAlias)}
        email={row.studentEmail}
        amount={refundAmount(row)}
        large={large}
      />
      <RefundBadges row={row} rule={rule} />
    </>
  );
}

export function RefundReason({ row }: { row: RefundQueueRow }) {
  return (
    <>
      {row.reviewReasons.length > 0 ? (
        <ul className="m-0 list-disc pl-5 text-sm text-fg-muted">
          {row.reviewReasons.map((reason) => (
            <li key={reason}>{pick(text.reviewReasons, reason)}</li>
          ))}
        </ul>
      ) : null}
      <p className="m-0 text-sm break-words text-fg-muted">
        <span className="font-semibold text-fg">{desk.studentReason}</span> {row.requestReason}
      </p>
    </>
  );
}
