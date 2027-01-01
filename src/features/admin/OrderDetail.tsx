// El detalle de una compra, en el cajón que abre su renglón. Qué se compró con sus nombres, monto y moneda, cupón, pasarela e
// identificadores, fechas, el acceso que generó con su vigencia y si tiene devolución. Sirve para contestar
// «pagué y no tengo acceso», así que una pagada sin acceso se dice con todas sus letras. El enlace a la ficha del alumno
// lleva su cuenta en el estado de la navegación y no en la dirección. Si el servidor todavía no tiene el detalle
// (la migración sin aplicar) lo dice claro y deja a la vista lo que ya trae la lista. Solo lee, salvo en una compra del
// carrito que sigue pendiente, donde deja volver a consultar el pago en la pasarela por si su aviso se perdió, y en una
// pagada sin solicitud, que se puede devolver como excepción (sales/RefundException.tsx)
import { useEffect, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import { Link } from 'react-router';
import type { AdminOrder } from '@/data/admin/courses/courseAdminApi';
import { formatMxn } from '@/data/admin/courses/money';
import {
  recheckPayment,
  type PaymentRecheck,
  type PaymentRecheckResult,
} from '@/data/admin/orders/paymentRecheck';
import type { OrderDetail, OrderSearchApi } from '@/data/admin/orders/types';
import { panelsNav } from '@/i18n/lanes/panelsNav';
import { Badge } from '@/ui/components/badge';
import { Button } from '@/ui/components/button';
import { LoadingState } from '@/ui/states/states';
import { ConfirmPanel, FailureNotice } from './CourseAdminShared';
import { text, type Failure } from './courseAdminState';
import { showDate } from './courseAdminDates';
import { targetState } from './panelTarget';
import { RefundThisOrder } from './sales/RefundException';
import { orderAmount, orderStatus, paidWithCredits, type OrderMoney } from './sales/orderStatus';

const copy = text.orders;
const labels = copy.detail;

/** Lo que hace falta para abrir la excepción de una compra desde su detalle */
export type RefundOrder = Omit<ComponentProps<typeof RefundThisOrder>, 'orderId'>;

type DetailState =
  | { status: 'loading' }
  | { status: 'failed'; failure: Failure }
  | { status: 'unavailable' }
  | { status: 'ready'; value: OrderDetail | null };

const named = (map: Record<string, string>, key: string | null): string | null =>
  key === null ? null : (map[key] ?? key);

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2 border-t border-line pt-4">
      <h3 className="m-0 text-base font-bold text-heading">{title}</h3>
      {children}
    </div>
  );
}

function Facts({ children }: { children: ReactNode }) {
  return <dl className="m-0 grid grid-cols-1 gap-x-4 gap-y-2 sm:grid-cols-2">{children}</dl>;
}

/** Un dato con su etiqueta. Sin valor no sale */
function Fact({ label, value }: { label: string; value: ReactNode }) {
  if (value === null || value === '') return null;
  return (
    <div className="min-w-0">
      <dt className="text-xs text-fg-muted">{label}</dt>
      <dd className="m-0 text-sm [overflow-wrap:anywhere]">{value}</dd>
    </div>
  );
}

const date = (iso: string | null): string | null => (iso === null ? null : showDate(iso));

function Student({ order }: { order: Pick<AdminOrder, 'userId' | 'alias' | 'email'> }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-line pt-4">
      <p className="text-sm">
        <span className="font-semibold">{order.alias ?? '—'}</span>
        {order.email ? <span className="block text-fg-muted">{order.email}</span> : null}
      </p>
      <Link
        to={panelsNav.paths.adminPeople}
        state={targetState({
          person: { userId: order.userId, email: order.email, alias: order.alias },
        })}
        aria-label={labels.personFor(order.alias ?? order.email ?? '—')}
        className="inline-flex min-h-touch items-center text-sm font-semibold text-primary-ink underline underline-offset-2"
      >
        {labels.person}
      </Link>
    </div>
  );
}

/** Qué se compró, cuánto y cómo va, arriba de todo. Dice lo mismo que el renglón de la lista */
function Head({
  order,
  places = [],
}: {
  order: OrderMoney & { title: string | null; kind: string };
  /** La unidad y el curso de donde es, cuando el detalle ya los trajo */
  places?: readonly (string | null)[];
}) {
  const status = orderStatus(order);
  return (
    <div className="flex items-start justify-between gap-4">
      <div className="min-w-0">
        <p className="m-0 text-lg font-bold break-words text-heading">{order.title ?? '—'}</p>
        <p className="m-0 flex flex-wrap gap-x-3 text-sm text-fg-muted">
          <span>{named(copy.kinds, order.kind)}</span>
          {places.map((place) => (place ? <span key={place}>{place}</span> : null))}
        </p>
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1.5">
        <p className="m-0 text-2xl font-extrabold tracking-tight text-heading tabular-nums">
          {orderAmount(order)}
        </p>
        <Badge variant={status.variant}>{status.label}</Badge>
      </div>
    </div>
  );
}

function AccessGroup({ detail }: { detail: OrderDetail }) {
  const access = detail.access;
  if (access === null) {
    const missing = detail.status === 'paid' && detail.kind !== 'plan';
    return (
      <>
        {missing ? (
          <p role="alert" className="rounded-md bg-danger-soft p-3 text-sm font-medium text-danger">
            {labels.accessMissing}
          </p>
        ) : (
          <p className="text-sm text-fg-muted">
            {detail.kind === 'plan' ? labels.accessByPlan : labels.accessNone}
          </p>
        )}
      </>
    );
  }
  return (
    <Facts>
      <Fact
        label={labels.accessState}
        value={
          <Badge variant={access.state === 'active' ? 'success' : 'neutral'}>
            {labels.accessStates[access.state]}
          </Badge>
        }
      />
      <Fact label={labels.accessScope} value={named(text.scopes, access.scope)} />
      <Fact label={labels.accessFrom} value={date(access.startsAt)} />
      <Fact label={labels.accessUntil} value={date(access.endsAt)} />
      <Fact
        label={labels.accessRevoked}
        value={
          access.revokedAt === null
            ? null
            : [date(access.revokedAt), named(labels.revokeReasons, access.revokeReason)]
                .filter(Boolean)
                .join('. ')
        }
      />
    </Facts>
  );
}

function RefundGroup({ detail, refundOrder }: { detail: OrderDetail; refundOrder?: RefundOrder }) {
  const { refund, reversal, dispute } = detail;
  if (refund === null && reversal === null && dispute === null) {
    return (
      <>
        <p className="text-sm text-fg-muted">{labels.refundNone}</p>
        {refundOrder && detail.status === 'paid' && detail.kind !== 'plan' ? (
          <RefundThisOrder orderId={detail.id} {...refundOrder} />
        ) : null}
      </>
    );
  }
  return (
    <Facts>
      {refund ? (
        <>
          <Fact
            label={labels.refundRequest}
            value={[
              named(labels.refundStatuses, refund.status),
              refund.isException ? labels.refundException : null,
            ]
              .filter(Boolean)
              .join('. ')}
          />
          <Fact label={labels.refundRequested} value={date(refund.requestedAt)} />
          <Fact label={labels.refundResolved} value={date(refund.resolvedAt)} />
          <Fact label={labels.refundPayout} value={named(labels.payouts, refund.payout)} />
          <Fact label={labels.refundId} value={refund.stripeRefundId} />
          <Fact label={labels.transferRef} value={refund.transferReference} />
          <Fact label={labels.transferredAt} value={date(refund.transferredAt)} />
        </>
      ) : null}
      {reversal ? (
        <Fact
          label={labels.reversal}
          value={`${named(labels.reversals, reversal.reason) ?? ''}. ${showDate(reversal.createdAt)}`}
        />
      ) : null}
      {dispute ? (
        <Fact
          label={labels.dispute}
          value={`${named(labels.disputes, dispute.kind) ?? ''}. ${showDate(dispute.createdAt)}`}
        />
      ) : null}
    </Facts>
  );
}

function FullDetail({ detail, refundOrder }: { detail: OrderDetail; refundOrder?: RefundOrder }) {
  // Los créditos cubrieron toda la compra. Ninguna pasarela cobró, así que no hay identificadores que buscar
  const withCredits = paidWithCredits(detail);
  return (
    <>
      <Group title={labels.moneyTitle}>
        <Facts>
          <Fact label={labels.listPrice} value={formatMxn(detail.listPriceMxn)} />
          <Fact label={labels.currency} value={detail.currency.toUpperCase()} />
          <Fact
            label={labels.credits}
            value={detail.creditsAppliedMxn > 0 ? formatMxn(detail.creditsAppliedMxn) : null}
          />
          <Fact
            label={labels.discount}
            value={detail.discountMxn > 0 ? formatMxn(detail.discountMxn) : null}
          />
          <Fact label={labels.coupon} value={detail.couponCode} />
          {detail.checkoutItems !== null && detail.checkoutChargedMxn !== null ? (
            <Fact
              label={labels.cartCharged(detail.checkoutItems)}
              value={formatMxn(detail.checkoutChargedMxn)}
            />
          ) : null}
        </Facts>
      </Group>
      <Group title={labels.paymentTitle}>
        <Facts>
          <Fact
            label={labels.method}
            value={withCredits ? copy.creditsMethod : named(copy.methods, detail.method)}
          />
          {withCredits ? null : (
            <Fact label={labels.provider} value={named(labels.providers, detail.provider)} />
          )}
          <Fact label={labels.created} value={date(detail.createdAt)} />
          <Fact label={labels.paid} value={date(detail.paidAt) ?? labels.notPaid} />
          <Fact label={labels.expires} value={date(detail.expiresAt)} />
          <Fact label={labels.updated} value={date(detail.updatedAt)} />
          <Fact
            label={labels.incidents}
            value={detail.incidentCount > 0 ? copy.incidents(detail.incidentCount) : null}
          />
          {withCredits ? null : (
            <>
              <Fact label={labels.paymentId} value={detail.paymentIntentId} />
              <Fact label={labels.sessionId} value={detail.checkoutSessionId} />
            </>
          )}
          <Fact label={labels.orderId} value={detail.id} />
          <Fact label={labels.checkoutId} value={detail.checkoutId} />
        </Facts>
      </Group>
      <Group title={labels.afterTitle}>
        <AccessGroup detail={detail} />
        <Facts>
          <Fact
            label={labels.accessMonths}
            value={detail.accessMonths === null ? null : labels.months(detail.accessMonths)}
          />
        </Facts>
        <RefundGroup detail={detail} {...(refundOrder ? { refundOrder } : {})} />
      </Group>
    </>
  );
}

const recheckCopy = labels.recheck;

type RecheckTone = 'success' | 'warning' | 'danger';
interface RecheckNote {
  tone: RecheckTone;
  text: string;
}

const RECHECK_TONES: Record<RecheckTone, string> = {
  success: 'bg-success-soft text-success',
  warning: 'bg-warning-soft font-medium text-warning',
  danger: 'bg-danger-soft text-danger',
};

/** Lo que se le dice al administrador con cada respuesta de la consulta */
function recheckNote(result: PaymentRecheckResult): RecheckNote {
  if (!result.ok) {
    // Que la herramienta todavía no esté en el servidor no es un fallo de conexión, y se dice aparte
    if (result.reason === 'unavailable') return { tone: 'warning', text: recheckCopy.unavailable };
    if (result.reason === 'provider') return { tone: 'danger', text: recheckCopy.provider };
    if (result.reason === 'rate_limited') return { tone: 'warning', text: recheckCopy.rateLimited };
    if (result.reason === 'unauthorized') return { tone: 'danger', text: text.failed.no_session };
    if (result.reason === 'forbidden') return { tone: 'danger', text: text.failed.not_admin };
    // Una función sin publicar puede verse desde el navegador igual que una falla de red, así que el texto cubre las dos
    if (result.reason === 'network') return { tone: 'danger', text: recheckCopy.unreachable };
    return { tone: 'danger', text: text.failed.unknown };
  }
  if (result.status === 'still_pending' && result.expiresAt !== null) {
    return { tone: 'warning', text: recheckCopy.stillPendingUntil(showDate(result.expiresAt)) };
  }
  const paid = result.status === 'paid' || result.status === 'already_paid';
  return { tone: paid ? 'success' : 'warning', text: recheckCopy.outcomes[result.status] };
}

/** Las respuestas que dejan la compra igual que estaba. Con las demás se vuelve a leer el detalle */
const leavesOrderAsIs = (result: PaymentRecheckResult): boolean =>
  !result.ok || result.status === 'still_pending' || result.status === 'no_reference';

/** Los estados de una compra que se cerró sin pago. Pudo pagarse sin que llegara el aviso */
const CLOSED_UNPAID = new Set(['expired', 'failed', 'canceled']);

/**
 * Volver a consultar el pago. El botón sale solo en una compra del carrito pendiente o cerrada sin pago, pide una
 * confirmación corta y dice lo que contestó el servidor. El texto de la respuesta se queda aunque la compra ya no esté
 * pendiente
 */
function RecheckGroup({
  canAsk,
  closed,
  step,
  note,
  onAsk,
  onConfirm,
  onCancel,
}: {
  canAsk: boolean;
  /** La compra ya se cerró sin pago. Cambia lo que se explica */
  closed: boolean;
  step: 'idle' | 'confirming' | 'busy';
  note: RecheckNote | null;
  onAsk: () => void;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  if (!canAsk && note === null) return null;
  return (
    <Group title={closed ? recheckCopy.closedTitle : recheckCopy.title}>
      {canAsk ? (
        <p className="text-sm text-fg-muted">
          {closed ? recheckCopy.closedHint : recheckCopy.hint}
        </p>
      ) : null}
      {/* El botón se queda mientras se confirma, para que el foco vuelva a él al cerrar la confirmación */}
      {canAsk ? (
        <Button
          variant="secondary"
          size="sm"
          className="self-start pointer-coarse:min-h-touch"
          disabled={step === 'busy'}
          onClick={onAsk}
        >
          {recheckCopy.button}
        </Button>
      ) : null}
      {canAsk && step !== 'idle' ? (
        <ConfirmPanel
          tone="primary"
          title={recheckCopy.confirmTitle}
          body={closed ? recheckCopy.closedConfirmBody : recheckCopy.confirmBody}
          confirmLabel={step === 'busy' ? recheckCopy.busy : recheckCopy.confirm}
          busy={step === 'busy'}
          onConfirm={onConfirm}
          onCancel={onCancel}
        />
      ) : null}
      {note ? (
        <p
          role={note.tone === 'danger' ? 'alert' : 'status'}
          className={`rounded-md p-3 text-sm ${RECHECK_TONES[note.tone]}`}
        >
          {note.text}
        </p>
      ) : null}
    </Group>
  );
}

export function OrderDetailPanel({
  order,
  load,
  recheck = recheckPayment,
  refundOrder,
}: {
  /** El renglón de la lista. Da el alumno y lo básico aunque el detalle no llegue */
  order: AdminOrder;
  load: OrderSearchApi['detail'];
  /** La consulta del pago en el servidor. Las pruebas inyectan la suya */
  recheck?: PaymentRecheck;
  /** Devolver esta compra aunque el alumno no lo pida. Sin esto no se ofrece */
  refundOrder?: RefundOrder | undefined;
}) {
  const [state, setState] = useState<DetailState>({ status: 'loading' });
  const [tick, setTick] = useState(0);
  const [step, setStep] = useState<'idle' | 'confirming' | 'busy'>('idle');
  const [note, setNote] = useState<RecheckNote | null>(null);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  useEffect(() => {
    let stopped = false;
    void load(order.id).then((result) => {
      if (stopped) return;
      if (result.ok) setState({ status: 'ready', value: result.value });
      else if (result.reason === 'unavailable') setState({ status: 'unavailable' });
      else
        setState({ status: 'failed', failure: { reason: result.reason, message: result.message } });
    });
    return () => {
      stopped = true;
    };
  }, [load, order.id, tick]);

  const detail = state.status === 'ready' ? state.value : null;
  // Solo una compra del carrito tiene una sesión o una order que consultar en la pasarela
  const closed = detail !== null && CLOSED_UNPAID.has(detail.status);
  const checkoutId =
    detail !== null && (detail.status === 'pending' || closed) ? detail.checkoutId : null;
  const confirmRecheck = () => {
    if (checkoutId === null || step === 'busy') return;
    setStep('busy');
    setNote(null);
    void recheck(checkoutId).then((result) => {
      if (!alive.current) return;
      setStep('idle');
      setNote(recheckNote(result));
      if (!leavesOrderAsIs(result)) setTick((value) => value + 1);
    });
  };

  return (
    <section aria-label={labels.regionLabel(order.title ?? '—')} className="flex flex-col gap-4">
      <Head
        order={detail ?? order}
        places={detail ? [detail.blockTitle, detail.subjectTitle] : []}
      />
      <Student order={order} />
      {state.status === 'loading' ? <LoadingState /> : null}
      {state.status === 'failed' ? (
        <FailureNotice
          failure={state.failure}
          onRetry={() => {
            setState({ status: 'loading' });
            setTick((value) => value + 1);
          }}
        />
      ) : null}
      {state.status === 'unavailable' ? (
        <p
          role="status"
          className="rounded-md bg-warning-soft p-3 text-sm font-medium text-warning"
        >
          {labels.unavailable}
        </p>
      ) : null}
      {state.status === 'ready' && state.value === null ? (
        <p className="text-sm text-fg-muted">{labels.missing}</p>
      ) : null}
      {state.status === 'ready' ? (
        <RecheckGroup
          canAsk={checkoutId !== null}
          closed={closed}
          step={step}
          note={note}
          onAsk={() => {
            if (step !== 'idle') return;
            setNote(null);
            setStep('confirming');
          }}
          onConfirm={confirmRecheck}
          onCancel={() => {
            setStep('idle');
          }}
        />
      ) : null}
      {state.status === 'ready' && state.value !== null ? (
        <FullDetail detail={state.value} {...(refundOrder ? { refundOrder } : {})} />
      ) : null}
    </section>
  );
}
