// Pantalla a la que regresa el alumno después de pagar (B1). Pregunta el estado de la orden cada pocos segundos
// hasta que Stripe la cierra, porque el pago con OXXO o SPEI puede tardar días. Nunca decide por su cuenta si se
// pagó: solo muestra lo que dice my_order_status. Los avisos van en una región aria-live
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { upcomingDue } from '@/data/catalog/myCourses';
import { hasHostedInstructions } from '@/data/catalog/paymentInstructions';
import { type OrderStatus, type OrderStatusResult } from '@/data/commerce/courseCheckout';
import { CartResultView } from '@/features/cart/CartResultView';
import {
  defaultLoadPaymentInstructions,
  type LoadPaymentInstructions,
} from '@/features/store/loaders';
import { SignedOutAction } from '@/features/shared/RequireSession';
import { loadWithCloud } from './cloudLoaders';
import { PendingSlip } from './PaymentSlipLink';
import { t } from '@/i18n/es-MX';
import { contentLaneText } from '@/i18n/lanes/content';
import { shellNavText } from '@/i18n/lanes/shellNav';
import { Button } from '@/ui/components/button';
import { longDate } from '@/features/billing/planState';
import { pollDelay, schedulePoll } from './pollSchedule';

const text = t.lanes.commerce.result;

export const RESULT_POLL_MS = 4000;

export type LoadOrder = (orderId: string) => Promise<OrderStatusResult>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Una orden sigue su camino mientras está pendiente, o pagada y sin acceso todavía */
function isSettling(order: OrderStatus): boolean {
  return order.status === 'pending' || (order.status === 'paid' && !order.hasAccess);
}

type View =
  | { kind: 'loading' }
  | { kind: 'not_found' }
  | { kind: 'device' }
  | { kind: 'signed_out' }
  | { kind: 'error' }
  /** dueAt es la fecha de la ficha si todavía no pasa. Una fecha pasada no se dice */
  | { kind: 'order'; order: OrderStatus; dueAt: string | null };

const systemNow = (): Date => new Date();

export interface PurchaseResultViewProps {
  orderId: string | null;
  canceled?: boolean;
  load?: LoadOrder;
  /** El enlace a la ficha de OXXO o a los datos de SPEI. Por omisión lo pide a la nube */
  loadInstructions?: LoadPaymentInstructions;
  intervalMs?: number;
  demo?: boolean;
  /** Se pasa en pruebas. Contra esta hora se sabe si la fecha de la ficha ya pasó */
  now?: () => Date;
}

export function PurchaseResultView({
  orderId,
  canceled = false,
  load = loadWithCloud,
  loadInstructions = defaultLoadPaymentInstructions,
  intervalMs = RESULT_POLL_MS,
  demo = false,
  now = systemNow,
}: PurchaseResultViewProps) {
  const valid = orderId !== null && UUID.test(orderId);
  const [view, setView] = useState<View>(valid ? { kind: 'loading' } : { kind: 'not_found' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!valid) return;
    let cancelled = false;
    let cancelPoll: (() => void) | undefined;
    let round = 0;
    const run = async () => {
      const result = await load(orderId);
      if (cancelled) return;
      if (!result.ok) {
        setView({
          kind:
            result.reason === 'not_found'
              ? 'not_found'
              : result.reason === 'device'
                ? 'device'
                : result.reason === 'signed_out'
                  ? 'signed_out'
                  : 'error',
        });
        return;
      }
      setView({
        kind: 'order',
        order: result.order,
        dueAt: upcomingDue(result.order.expiresAt, now()),
      });
      if (isSettling(result.order)) {
        cancelPoll = schedulePoll(() => void run(), pollDelay(intervalMs, round));
        round += 1;
      }
    };
    void run();
    return () => {
      cancelled = true;
      cancelPoll?.();
    };
  }, [valid, orderId, load, intervalMs, attempt, now]);

  const retry = () => {
    setView({ kind: 'loading' });
    setAttempt((n) => n + 1);
  };

  let title: string = text.loading;
  let body: string | null = null;
  let action: 'courses' | 'again' | 'retry' | null = null;

  if (view.kind === 'not_found') {
    title = text.notFoundTitle;
    body = text.notFoundBody;
  } else if (view.kind === 'device') {
    title = text.deviceTitle;
    body = text.deviceBody;
  } else if (view.kind === 'signed_out') {
    title = text.signedOutTitle;
    body = text.signedOutBody;
  } else if (view.kind === 'error') {
    title = text.errorTitle;
    body = text.errorBody;
    action = 'retry';
  } else if (view.kind === 'order') {
    const { order } = view;
    switch (order.status) {
      case 'paid':
        title = text.paidTitle;
        body = order.hasAccess ? text.paidBody : text.paidWaitingAccess;
        action = order.hasAccess ? 'courses' : null;
        break;
      case 'pending':
        title = canceled ? text.canceledTitle : text.pendingTitle;
        // Una orden hija de una compra con Mercado Pago también se puede abrir por aquí desde Mis cursos
        body = canceled
          ? text.canceledBody
          : order.method === 'mercadopago'
            ? text.pendingMercadoPago
            : order.method === 'oxxo'
              ? text.pendingOxxo
              : order.method === 'spei'
                ? text.pendingSpei
                : text.pendingCard;
        break;
      case 'canceled':
        title = text.canceledTitle;
        body = text.canceledBody;
        action = 'again';
        break;
      case 'expired':
        title = text.expiredTitle;
        body = text.expiredBody;
        action = 'again';
        break;
      case 'failed':
        title = text.failedTitle;
        body = text.failedBody;
        action = 'again';
        break;
      case 'refunded':
        title = text.refundedTitle;
        body = text.refundedBody;
        break;
      case 'disputed':
        title = text.disputedTitle;
        body = text.disputedBody;
        break;
    }
  }

  const order = view.kind === 'order' ? view.order : null;
  const waiting =
    order !== null && order.status === 'pending' && !canceled && order.method !== 'card';
  // Una transferencia SPEI sigue en espera después de su fecha guardada. Una fecha pasada no se dice
  const dueAt =
    view.kind === 'order' && waiting && order.method !== 'mercadopago' ? view.dueAt : null;

  // El bloque va al centro de la pantalla, a lo ancho y a lo alto, y cada renglón centrado (láminas 29 a 31 del
  // rediseño de Ricardo). Un texto de dos renglones conserva su margen izquierdo dentro del bloque
  return (
    <section
      aria-label={text.regionLabel}
      className="mx-auto flex min-h-[calc(100dvh-15.625rem)] max-w-xl flex-col justify-center gap-3 p-4"
    >
      {demo ? <p className="text-sm font-semibold text-fg-muted">{text.demoLabel}</p> : null}
      <div role="status" aria-live="polite" className="flex flex-col items-center gap-2">
        <h1 className="text-xl font-bold text-fg">{title}</h1>
        {order?.title ? <p className="font-semibold">{order.title}</p> : null}
        {body ? <p>{body}</p> : null}
        {dueAt ? <p className="text-sm text-fg-muted">{text.expiresAt(longDate(dueAt))}</p> : null}
        {waiting ? <p className="text-sm text-fg-muted">{text.pendingKeep}</p> : null}
      </div>
      {/* La ficha o los datos de la transferencia, si el servidor guardó su enlace. La demostración no pide nada */}
      {waiting && hasHostedInstructions(order.method) && !demo ? (
        <PendingSlip orderIds={[order.id]} load={loadInstructions} />
      ) : null}
      {action === 'retry' ? (
        <Button type="button" onClick={retry}>
          {text.retry}
        </Button>
      ) : null}
      {action === 'courses' ? (
        <Button asChild>
          <Link to={contentLaneText.paths.myCourses}>{text.goToCourses}</Link>
        </Button>
      ) : null}
      {action === 'courses' ? (
        <Link
          to={shellNavText.paths.purchases}
          className="self-center text-sm font-semibold text-primary-ink underline underline-offset-4"
        >
          {text.receipt}
        </Link>
      ) : null}
      {view.kind === 'signed_out' ? <SignedOutAction className="self-center" /> : null}
      {action === null &&
      view.kind !== 'loading' &&
      view.kind !== 'signed_out' &&
      !(order !== null && order.status === 'paid') ? (
        <Button asChild variant="secondary" className="self-center">
          <Link to={contentLaneText.paths.myCourses}>{text.goToCourses}</Link>
        </Button>
      ) : null}
      {action === 'again' ? (
        <Button asChild>
          <Link to={contentLaneText.paths.store}>{text.tryAgain}</Link>
        </Button>
      ) : null}
    </section>
  );
}

/** La ruta. Lee la orden y el aviso de cancelación de la dirección */
export function PurchaseResultScreen() {
  const [params] = useSearchParams();
  const cart = params.get('carrito');
  // Una compra con carrito (?carrito=) se lee con my_checkout_status. La de un solo curso sigue su camino de siempre
  if (cart !== null) {
    return <CartResultView checkoutId={cart} canceled={params.get('estado') === 'cancelado'} />;
  }
  return (
    <PurchaseResultView
      orderId={params.get('orden')}
      canceled={params.get('estado') === 'cancelado'}
    />
  );
}
