// Devoluciones, al pie de Mis compras (B2). Mis compras solo deja aquí lo que no cabe en el renglón de la compra (shows).
// Muestra "Pedir devolución" solo en las compras que el servidor dice que se
// pueden devolver, y el estado de cada solicitud. La confirmación y el motivo van en un cajón (RefundDrawer), que también
// abre la lista de compras. Aquí no hay plazos ni porcentajes, llegan resueltos de la base
import { Undo2 } from 'lucide-react';
import { useCallback, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { Link } from 'react-router';
import { LEGAL_REFUNDS_PATH } from '@/app/routes/legal';
import type { MyCourseRefund } from '@/data/catalog/courseRefunds';
import { longDate } from '@/features/billing/planState';
import { commerceLaneText } from '@/i18n/lanes/commerce';
import { Badge } from '@/ui/components/badge';
import { Button } from '@/ui/components/button';
import { TextAreaField } from '@/ui/components/field';
import { SideDrawer } from '@/ui/components/side-drawer';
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
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        void send();
      }}
    >
      <h3 className="m-0 text-lg font-bold text-fg">{text.confirmTitle}</h3>
      {refund.deadlineOn ? (
        <p className="m-0 text-sm font-semibold text-fg">
          {text.deadline(longDate(`${refund.deadlineOn}T12:00:00`))}
        </p>
      ) : null}
      <p className="m-0 text-sm text-fg-muted">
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
      <Link
        to={LEGAL_REFUNDS_PATH}
        className="inline-flex min-h-11 items-center self-start text-sm font-semibold text-primary-ink underline underline-offset-4"
      >
        {commerceLaneText.purchase.refundLink}
      </Link>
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

/**
 * El cajón donde se pide la devolución de una compra. refund en null lo cierra. Al cancelar, el foco vuelve al botón que lo
 * abrió. Al mandar la solicitud ese botón ya no existe, así que el foco va al aviso de que se recibió (sentNotice)
 */
export function RefundDrawer({
  refund,
  request,
  sentNotice,
  onDone,
  onClose,
}: {
  refund: MyCourseRefund | null;
  request: RequestRefund;
  /** El aviso de que la solicitud se recibió. Vive fuera del cajón */
  sentNotice: RefObject<HTMLElement | null>;
  onDone: () => void;
  onClose: () => void;
}) {
  const open = refund !== null;
  const opener = useRef<Element | null>(null);
  const sent = useRef(false);
  // Corre antes de que el cajón se lleve el foco
  useLayoutEffect(() => {
    if (!open) return;
    opener.current = document.activeElement;
    sent.current = false;
  }, [open]);
  return (
    <SideDrawer
      open={open}
      onClose={onClose}
      title={text.ask}
      hint={refund ? (refund.title ?? text.untitled) : null}
      icon={Undo2}
      closeLabel={text.close}
      onCloseAutoFocus={(event) => {
        event.preventDefault();
        const target = sent.current ? sentNotice.current : opener.current;
        if (target instanceof HTMLElement && target.isConnected) target.focus();
      }}
    >
      {refund ? (
        <RefundForm
          refund={refund}
          request={request}
          onCancel={onClose}
          onDone={() => {
            sent.current = true;
            onDone();
          }}
        />
      ) : null}
    </SideDrawer>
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
  const notice = useRef<HTMLParagraphElement>(null);
  const title = refund.title ?? text.untitled;
  const blocked = refund.reason ? text.blocked[refund.reason] : null;
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 p-4 sm:px-5">
      <div className="flex min-w-0 flex-col gap-1">
        <p className="m-0 text-base font-semibold wrap-anywhere text-fg">{title}</p>
        <p className="m-0 text-sm text-fg-muted">{text.purchasedOn(longDate(refund.paidAt))}</p>
        {refund.canRequest && !sent && refund.deadlineOn ? (
          <p className="m-0 text-sm text-fg-muted">
            {text.deadline(longDate(`${refund.deadlineOn}T12:00:00`))}
          </p>
        ) : null}
        {refund.requestStatus === 'rejected' && refund.resolutionNote ? (
          <p className="m-0 text-sm text-fg-muted">{text.rejectedWhy(refund.resolutionNote)}</p>
        ) : null}
        {!refund.canRequest && !refund.requestStatus && blocked ? (
          <p className="m-0 text-sm text-fg-muted">{blocked}</p>
        ) : null}
        {/* Siempre está, vacío, para que el lector de pantalla diga el texto cuando llega */}
        <p
          ref={notice}
          role="status"
          tabIndex={-1}
          className={sent ? 'm-0 text-sm text-fg' : 'sr-only'}
        >
          {sent ? text.sent : null}
        </p>
      </div>
      {refund.requestStatus ? (
        <Badge
          variant={refund.requestStatus === 'rejected' ? 'danger' : 'neutral'}
          className="max-w-full whitespace-normal"
        >
          {text.status[refund.requestStatus]}
        </Badge>
      ) : null}
      {refund.canRequest && !sent ? (
        <Button
          variant="tint"
          size="sm"
          className="max-lg:min-h-touch"
          aria-label={text.askFor(title)}
          onClick={() => {
            setOpen(true);
          }}
        >
          {text.ask}
        </Button>
      ) : null}
      <RefundDrawer
        refund={open ? refund : null}
        request={request}
        sentNotice={notice}
        onClose={() => {
          setOpen(false);
        }}
        onDone={() => {
          setSent(true);
          setOpen(false);
          onRequested?.();
        }}
      />
    </li>
  );
}

export interface CourseRefundsSectionProps {
  loadRefunds?: LoadRefunds;
  requestRefund?: RequestRefund;
  /** Ya se mandó una solicitud, para que la lista de compras diga lo mismo sin recargar */
  onRequested?: () => void;
  /** Cuáles salen. Mis compras aparta las que su propio renglón ya dice. Por omisión todas */
  shows?: (refund: MyCourseRefund) => boolean;
}

const showAll = () => true;

/** Solo muestra algo si hay una compra con solicitud o que se pueda devolver. Un fallo no estorba a Mis cursos */
export function CourseRefundsSection({
  loadRefunds = defaultLoadRefunds,
  requestRefund = defaultRequestRefund,
  onRequested,
  shows = showAll,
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
    (refund) => (refund.canRequest || refund.requestStatus !== null) && shows(refund),
  );
  if (rows.length === 0) return null;
  return (
    <section aria-labelledby="devoluciones" className="flex flex-col gap-3">
      <div>
        <h2 id="devoluciones" className="m-0 scroll-mt-24 text-lg font-bold text-heading">
          {text.title}
        </h2>
        <p className="m-0 text-sm text-fg-muted">{text.intro}</p>
      </div>
      <ul className="m-0 flex list-none flex-col divide-y divide-line rounded-lg border border-line bg-surface p-0">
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
