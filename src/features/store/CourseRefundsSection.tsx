// Devoluciones en Mis cursos (B2). Muestra "Pedir devolución" solo en las compras que el servidor dice que se
// pueden devolver, con confirmación y motivo, y el estado de cada solicitud. Aquí no hay plazos ni porcentajes,
// llegan resueltos de la base
import { useCallback, useState } from 'react';
import { Link } from 'react-router';
import { LEGAL_REFUNDS_PATH } from '@/app/routes/legal';
import type { MyCourseRefund } from '@/data/catalog/courseRefunds';
import { longDate } from '@/features/billing/planState';
import { commerceLaneText } from '@/i18n/lanes/commerce';
import { Badge } from '@/ui/components/badge';
import { Button } from '@/ui/components/button';
import { Card } from '@/ui/components/card';
import { TextAreaField } from '@/ui/components/field';
import { LoadFailed } from './parts';
import {
  defaultLoadRefunds,
  defaultRequestRefund,
  type LoadRefunds,
  type RequestRefund,
} from './loaders';
import { useLoaded } from './useLoaded';

const text = commerceLaneText.refunds;

type FormFailure = keyof typeof text.failures;

function RefundForm({
  refund,
  request,
  onDone,
  onCancel,
}: {
  refund: MyCourseRefund;
  request: RequestRefund;
  onDone: () => void;
  onCancel: () => void;
}) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const send = async () => {
    if (reason.trim().length < 3) {
      setFailure(text.failures.invalid_reason);
      return;
    }
    setBusy(true);
    setFailure(null);
    const result = await request(refund.orderId, reason.trim()).catch(() => ({
      ok: false as const,
      reason: 'failed' as const,
    }));
    setBusy(false);
    if (result.ok) {
      onDone();
      return;
    }
    const known = result.reason in text.failures ? (result.reason as FormFailure) : null;
    setFailure(
      known
        ? text.failures[known]
        : Object.hasOwn(text.blocked, result.reason)
          ? text.blocked[result.reason as keyof typeof text.blocked]
          : text.failures.failed,
    );
  };

  return (
    <form
      aria-label={text.confirmTitle}
      className="flex flex-col gap-3 rounded-md border border-line p-3"
      onSubmit={(event) => {
        event.preventDefault();
        void send();
      }}
    >
      <p className="font-semibold text-fg">{text.confirmTitle}</p>
      <p className="text-sm text-fg-muted">
        {refund.chargedMxn === 0 ? text.confirmBodyCredits : text.confirmBody}
      </p>
      <TextAreaField
        label={text.reasonLabel}
        hint={text.reasonHint}
        value={reason}
        onChange={(event) => {
          setReason(event.target.value);
        }}
        maxLength={1000}
        error={failure}
      />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={busy}>
          {busy ? text.sending : text.send}
        </Button>
        <Button type="button" variant="ghost" onClick={onCancel} disabled={busy}>
          {text.cancel}
        </Button>
      </div>
    </form>
  );
}

function RefundRow({
  refund,
  request,
  onRequested,
}: {
  refund: MyCourseRefund;
  request: RequestRefund;
  onRequested?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [sent, setSent] = useState(false);
  const title = refund.title ?? text.untitled;
  const blocked = refund.reason ? text.blocked[refund.reason] : null;
  return (
    <li>
      <Card lift={false} className="flex flex-col gap-2 p-4">
        <p className="font-semibold text-fg">{title}</p>
        <p className="text-sm text-fg-muted">{text.purchasedOn(longDate(refund.paidAt))}</p>
        {refund.requestStatus ? (
          <div className="flex flex-col gap-1">
            <Badge
              variant={refund.requestStatus === 'rejected' ? 'danger' : 'neutral'}
              className="self-start"
            >
              {text.status[refund.requestStatus]}
            </Badge>
            {refund.requestStatus === 'rejected' && refund.resolutionNote ? (
              <p className="text-sm text-fg-muted">{text.rejectedWhy(refund.resolutionNote)}</p>
            ) : null}
          </div>
        ) : null}
        {sent ? (
          <p role="status" className="text-sm text-fg">
            {text.sent}
          </p>
        ) : null}
        {refund.canRequest && !sent ? (
          <>
            {refund.deadlineOn ? (
              <p className="text-sm text-fg-muted">
                {text.deadline(longDate(`${refund.deadlineOn}T12:00:00`))}
              </p>
            ) : null}
            <Link
              to={LEGAL_REFUNDS_PATH}
              className="inline-flex min-h-11 items-center self-start text-sm font-semibold underline underline-offset-4"
            >
              {commerceLaneText.purchase.refundLink}
            </Link>
          </>
        ) : null}
        {refund.canRequest && !sent ? (
          open ? (
            <RefundForm
              refund={refund}
              request={request}
              onCancel={() => {
                setOpen(false);
              }}
              onDone={() => {
                setSent(true);
                setOpen(false);
                onRequested?.();
              }}
            />
          ) : (
            <Button
              variant="secondary"
              className="self-start"
              aria-label={text.askFor(title)}
              onClick={() => {
                setOpen(true);
              }}
            >
              {text.ask}
            </Button>
          )
        ) : null}
        {!refund.canRequest && !refund.requestStatus && blocked ? (
          <p className="text-sm text-fg-muted">{blocked}</p>
        ) : null}
      </Card>
    </li>
  );
}

export interface CourseRefundsSectionProps {
  loadRefunds?: LoadRefunds;
  requestRefund?: RequestRefund;
  /** Ya se mandó una solicitud, para que la lista de compras diga lo mismo sin recargar */
  onRequested?: () => void;
}

/** Solo muestra algo si hay una compra con solicitud o que se pueda devolver. Un fallo no estorba a Mis cursos */
export function CourseRefundsSection({
  loadRefunds = defaultLoadRefunds,
  requestRefund = defaultRequestRefund,
  onRequested,
}: CourseRefundsSectionProps) {
  const load = useCallback(() => loadRefunds(), [loadRefunds]);
  const { state, retry } = useLoaded(load);
  // Mientras carga no muestra nada. Es un extra de Mis cursos y no debe estorbar ni mover lo demás
  if (state.status === 'loading') return null;
  if (state.status === 'error') {
    return <LoadFailed title={text.errorTitle} body={text.errorBody} onRetry={retry} />;
  }
  const result = state.value;
  if (!result.ok) {
    return result.reason === 'failed' ? (
      <LoadFailed title={text.errorTitle} body={text.errorBody} onRetry={retry} />
    ) : null;
  }
  const rows = result.refunds.filter(
    (refund) => refund.canRequest || refund.requestStatus !== null,
  );
  if (rows.length === 0) return null;
  return (
    <section aria-labelledby="devoluciones" className="flex flex-col gap-3">
      <div>
        <h2 id="devoluciones" className="text-lg font-bold text-fg">
          {text.title}
        </h2>
        <p className="text-sm text-fg-muted">{text.intro}</p>
      </div>
      <ul className="m-0 flex list-none flex-col gap-3 p-0">
        {rows.map((refund) => (
          <RefundRow
            key={refund.orderId}
            refund={refund}
            request={requestRefund}
            onRequested={onRequested}
          />
        ))}
      </ul>
    </section>
  );
}
