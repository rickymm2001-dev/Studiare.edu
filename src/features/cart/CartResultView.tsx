// El resultado de una compra con carrito (/compra/resultado?carrito=). Pregunta el estado de la compra con
// my_checkout_status cada pocos segundos hasta que se cierra, porque OXXO y SPEI pueden tardar días. Nunca decide por su
// cuenta si se pagó, solo muestra lo que dice la base. Al quedar pagada, o en espera de una ficha o una transferencia,
// quita del carrito de este dispositivo lo que trae esa compra, y solo eso. Lo demás que el alumno tenía guardado se
// queda, por ejemplo cuando compró una sola clase desde su página. Con un pago cancelado el carrito se queda como estaba.
// También se queda con una pendiente sin ficha (tarjeta, o Mercado Pago antes de sacar la ficha), porque puede ser que el
// alumno no terminó. Si la ficha venció o el pago se rechazó, Volver al carrito regresa lo que traía esa compra. Lo hace
// al tocarlo y no antes, para que volver a ver una compra vieja no meta nada al carrito. Sin nada que regresar y con el
// carrito vacío, ese botón lleva a la tienda.
// A esta pantalla se llega casi siempre con el pago recién hecho y su aviso todavía en camino, así que al principio
// solo dice que se está confirmando. Volver al carrito a elegir otra forma de pago se ofrece hasta la tercera vuelta
// que sigue pendiente, para no invitar a pagar dos veces. Una compra con Mercado Pago en espera explica que la
// ficha o los datos de la transferencia los manda Mercado Pago por correo. La compra de un solo curso con Stripe sigue
// en PurchaseResultScreen. Con Mercado Pago también llega aquí, porque se cobra como un carrito de un solo curso
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { isAwaitingPayment, needsOpenedAt, upcomingDue } from '@/data/catalog/myCourses';
import { hasHostedInstructions } from '@/data/catalog/paymentInstructions';
import { addToCart, removePurchasedFromCart } from '@/data/commerce/cartStore';
import type { CheckoutStatus, CheckoutStatusResult } from '@/data/commerce/cartCheckout';
import { longDate } from '@/features/billing/planState';
import { t } from '@/i18n/es-MX';
import { contentLaneText } from '@/i18n/lanes/content';
import { shellNavText } from '@/i18n/lanes/shellNav';
import { Badge } from '@/ui/components/badge';
import { Button } from '@/ui/components/button';
import {
  defaultLoadPaymentInstructions,
  type LoadPaymentInstructions,
} from '@/features/store/loaders';
import { InviteLine } from '@/features/purchase/InviteLine';
import { PendingSlip } from '@/features/purchase/PaymentSlipLink';
import {
  PendingKeep,
  PendingSteps,
  ResultCard,
  ResultItem,
  ResultItems,
  type ResultTone,
} from '@/features/purchase/ResultCard';
import { SignedOutAction } from '@/features/shared/RequireSession';
import {
  loadCheckoutWithCloud,
  loadOpenedAtWithCloud,
  type LoadCheckoutFn,
  type LoadOpenedAtFn,
} from './cartLoaders';
import { DiscardVoucherAction } from './DiscardVoucherAction';
import { useCartIds } from './useCart';
import { pollDelay, schedulePoll } from '@/features/purchase/pollSchedule';

const text = t.lanes.commerce.result;
const copy = t.lanes.cart.result;
const price = (mxn: number): string => t.billing.price(mxn);

const RESULT_POLL_MS = 4000;
/**
 * Vueltas de sondeo que la compra debe seguir pendiente antes de sugerir que el pago no se terminó. Con el ritmo normal
 * son unos 12 segundos, más de lo que tarda en llegar el aviso de un pago que sí se hizo
 */
const UNFINISHED_AFTER_ROUNDS = 3;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** La compra sigue su camino mientras está pendiente, o pagada y con algún curso sin su acceso todavía */
function isSettling(checkout: CheckoutStatus): boolean {
  return (
    checkout.status === 'pending' ||
    (checkout.status === 'paid' &&
      checkout.items.some((item) => item.status === 'paid' && !item.hasAccess))
  );
}

/**
 * Lo que traía una compra que venció o se rechazó y el alumno no tiene. Al ver la ficha salió del carrito. Una cancelada
 * no cuenta, porque esa la cancela él para pagar otra, y sus cursos ya regresaron entonces (DiscardVoucherAction)
 */
function restorableProducts(checkout: CheckoutStatus | null): readonly string[] {
  if (checkout?.status !== 'expired' && checkout?.status !== 'failed') return [];
  return checkout.items
    .filter((item) => !item.hasAccess && item.status !== 'paid' && item.status !== 'refunded')
    .map((item) => item.productId);
}

type View =
  | { kind: 'loading' }
  | { kind: 'not_found' }
  | { kind: 'device' }
  | { kind: 'signed_out' }
  | { kind: 'error' }
  /**
   * awaiting es que la compra de verdad espera un pago, con una ficha o una transferencia. stalled es que ya pasaron
   * las vueltas de UNFINISHED_AFTER_ROUNDS y sigue igual. dueAt es la fecha de la ficha si todavía no pasa. Una
   * transferencia SPEI sigue en espera después de su fecha guardada, y una fecha pasada no se dice
   */
  | {
      kind: 'checkout';
      checkout: CheckoutStatus;
      awaiting: boolean;
      stalled: boolean;
      dueAt: string | null;
    };

const systemNow = (): Date => new Date();

export interface CartResultViewProps {
  checkoutId: string | null;
  canceled?: boolean;
  load?: LoadCheckoutFn;
  /** Cuándo se abrió la compra. Solo se pide si hace falta para saber si hay una ficha por vencer */
  loadOpenedAt?: LoadOpenedAtFn;
  /** El enlace a la ficha de OXXO o a los datos de SPEI. Por omisión lo pide a la nube */
  loadInstructions?: LoadPaymentInstructions;
  intervalMs?: number;
  /** Se pasa en pruebas. Contra esta hora se sabe si la compra tiene una ficha vigente */
  now?: () => Date;
}

function itemLabel(
  item: CheckoutStatus['items'][number],
  checkoutStatus: CheckoutStatus['status'],
  canceled: boolean,
  free: boolean,
) {
  if (item.hasAccess) return copy.itemActive;
  if (item.status === 'refunded') return copy.itemRefunded;
  // Si el alumno canceló en la pasarela la compra sigue pendiente un momento, pero ya no espera ningún pago
  if (item.status === 'pending' && canceled) return copy.itemInactive;
  // En una compra en 0 no hay ningún pago que esperar
  if (free && item.status === 'paid') return copy.itemActivating;
  if (item.status === 'pending' || (checkoutStatus === 'paid' && item.status === 'paid')) {
    return copy.itemWaiting;
  }
  return copy.itemInactive;
}

/** El color de la etiqueta. Verde con acceso, ámbar mientras se espera y gris en lo demás */
const itemVariant = (label: string) =>
  label === copy.itemActive
    ? ('success' as const)
    : label === copy.itemWaiting || label === copy.itemActivating
      ? ('warning' as const)
      : ('neutral' as const);

export function CartResultView({
  checkoutId,
  canceled = false,
  load = loadCheckoutWithCloud,
  loadOpenedAt = loadOpenedAtWithCloud,
  loadInstructions = defaultLoadPaymentInstructions,
  intervalMs = RESULT_POLL_MS,
  now = systemNow,
}: CartResultViewProps) {
  const valid = checkoutId !== null && UUID.test(checkoutId);
  const [view, setView] = useState<View>(valid ? { kind: 'loading' } : { kind: 'not_found' });
  const [attempt, setAttempt] = useState(0);
  const cartIds = useCartIds();

  useEffect(() => {
    if (!valid) return;
    let cancelled = false;
    const isCancelled = () => cancelled;
    let cancelPoll: (() => void) | undefined;
    let round = 0;
    let removedWhileWaiting = false;
    let openedAt: string | null = null;
    const run = async () => {
      const result: CheckoutStatusResult = await load(checkoutId);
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
      const { checkout } = result;
      // my_checkout_status no dice cuándo se abrió la compra, así que el plazo de la ficha se mide desde ahora. A una
      // ficha con menos de dos horas de vida eso no le alcanza, y entonces se pide esa fecha
      const at = now();
      const wait = {
        status: checkout.status,
        method: checkout.method,
        createdAt: openedAt,
        expiresAt: checkout.expiresAt,
      };
      if (needsOpenedAt(wait, at)) {
        openedAt = await loadOpenedAt(checkoutId);
        if (isCancelled()) return;
        wait.createdAt = openedAt;
      }
      const awaiting = isAwaitingPayment(wait, at);
      setView({
        kind: 'checkout',
        checkout,
        awaiting,
        stalled: round >= UNFINISHED_AFTER_ROUNDS,
        dueAt: upcomingDue(checkout.expiresAt, at),
      });
      // Pagada, o en espera de una ficha o una transferencia. Con el pago cancelado, o con una pendiente sin ficha
      // que quizá el alumno no terminó, el carrito se queda como estaba para que pueda pagar de otra forma
      // Solo sale del carrito lo que trae esta compra, no lo demás que el alumno tenía guardado
      // En espera se quita una sola vez. El alumno puede regresarlo desde otra pestaña para cancelar la ficha, y esta no
      // se lo debe volver a quitar
      const waitingNow = awaiting && !canceled;
      if (checkout.status === 'paid' || (waitingNow && !removedWhileWaiting)) {
        removedWhileWaiting = waitingNow;
        removePurchasedFromCart(checkout.items.map((item) => item.productId));
      }
      if (isSettling(checkout)) {
        cancelPoll = schedulePoll(() => void run(), pollDelay(intervalMs, round));
        round += 1;
      }
    };
    void run();
    return () => {
      cancelled = true;
      cancelPoll?.();
    };
  }, [valid, checkoutId, load, loadOpenedAt, intervalMs, attempt, canceled, now]);

  const retry = () => {
    setView({ kind: 'loading' });
    setAttempt((n) => n + 1);
  };

  let title: string = text.loading;
  let body: string | null = null;
  let action: 'courses' | 'cart' | 'retry' | null = null;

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
  } else if (view.kind === 'checkout') {
    const { checkout } = view;
    switch (checkout.status) {
      case 'paid': {
        const active = checkout.items.every((item) => item.status !== 'paid' || item.hasAccess);
        const free = checkout.chargedMxn === 0;
        title = free ? copy.freeTitle : text.paidTitle;
        body = active ? (free ? copy.freeBody : copy.paidBody) : copy.paidWaitingAccess;
        action = active ? 'courses' : null;
        break;
      }
      case 'pending':
        title = canceled ? text.canceledTitle : text.pendingTitle;
        body = canceled
          ? text.canceledBody
          : checkout.method === 'mercadopago'
            ? text.pendingMercadoPago
            : checkout.method === 'oxxo'
              ? text.pendingOxxo
              : checkout.method === 'spei'
                ? text.pendingSpei
                : text.pendingCard;
        action = canceled ? 'cart' : null;
        break;
      case 'canceled':
        title = text.canceledTitle;
        body = text.canceledBody;
        action = 'cart';
        break;
      case 'expired':
        title = text.expiredTitle;
        body = text.expiredBody;
        action = 'cart';
        break;
      case 'failed':
        title = text.failedTitle;
        body = text.failedBody;
        action = 'cart';
        break;
    }
  }

  const checkout = view.kind === 'checkout' ? view.checkout : null;
  const restorable = restorableProducts(checkout);
  const creditsMxn = checkout?.items.reduce((sum, item) => sum + item.creditsMxn, 0) ?? 0;
  // La compra ya no se puede pagar y la base regresó los créditos que había apartado
  const creditsBack =
    creditsMxn > 0 &&
    (checkout?.status === 'expired' ||
      checkout?.status === 'failed' ||
      checkout?.status === 'canceled');
  const waiting =
    checkout !== null && checkout.status === 'pending' && !canceled && checkout.method !== 'card';
  // Pendiente, sin ficha y ya con varias vueltas igual. El carrito sigue intacto y se ofrece volver a él. Antes de eso
  // lo más probable es que el pago sí se hizo y su aviso viene en camino
  const unfinished =
    view.kind === 'checkout' &&
    view.checkout.status === 'pending' &&
    !canceled &&
    !view.awaiting &&
    view.stalled;
  // Con Mercado Pago la fecha de la compra no es la de la ficha, que Mercado Pago manda por correo. No se pinta.
  // Tampoco una fecha que ya pasó
  const dueAt =
    view.kind === 'checkout' && waiting && checkout.method !== 'mercadopago' ? view.dueAt : null;

  const tone: ResultTone =
    view.kind === 'loading'
      ? 'loading'
      : checkout === null
        ? 'notice'
        : checkout.status === 'paid'
          ? 'paid'
          : checkout.status === 'pending' && !canceled
            ? 'waiting'
            : 'closed';
  // Los pasos solo salen cuando de verdad hay una ficha o una transferencia por pagar
  const firstStep =
    view.kind === 'checkout' && waiting && view.awaiting
      ? checkout.method === 'oxxo'
        ? text.steps.slip
        : checkout.method === 'spei'
          ? text.steps.transfer
          : text.steps.pay
      : null;

  return (
    <ResultCard
      tone={tone}
      title={title}
      message={
        <>
          {body ? <p className="m-0">{body}</p> : null}
          {dueAt ? (
            <p className="m-0 text-sm text-fg-muted">{text.expiresAt(longDate(dueAt))}</p>
          ) : null}
          {unfinished ? <p className="m-0 text-sm text-fg-muted">{copy.unfinished}</p> : null}
          {creditsBack ? <p className="m-0 text-sm text-fg-muted">{copy.creditsBack}</p> : null}
        </>
      }
      actions={
        <>
          {action === 'retry' ? (
            <Button type="button" size="lg" onClick={retry}>
              {text.retry}
            </Button>
          ) : null}
          {action === 'courses' ? (
            <>
              <Button asChild size="lg">
                <Link to={contentLaneText.paths.myCourses}>{text.goToCourses}</Link>
              </Button>
              <Button asChild variant="link" size="sm" className="max-lg:min-h-touch">
                <Link to={shellNavText.paths.purchases}>{text.receipt}</Link>
              </Button>
            </>
          ) : null}
          {action === 'cart' ? (
            <Button asChild size="lg">
              {restorable.length > 0 || cartIds.length > 0 ? (
                <Link
                  to={t.lanes.cart.paths.cart}
                  onClick={() => {
                    for (const productId of restorable) addToCart(productId);
                  }}
                >
                  {copy.backToCart}
                </Link>
              ) : (
                <Link to={contentLaneText.paths.store}>{text.tryAgain}</Link>
              )}
            </Button>
          ) : null}
          {unfinished ? (
            <Button asChild variant="secondary">
              <Link to={t.lanes.cart.paths.cart}>{copy.backToCart}</Link>
            </Button>
          ) : null}
          {view.kind === 'signed_out' ? <SignedOutAction className="self-center" /> : null}
          {action === null &&
          !unfinished &&
          view.kind !== 'loading' &&
          view.kind !== 'signed_out' &&
          checkout?.status !== 'paid' ? (
            <Button asChild variant="secondary">
              <Link to={contentLaneText.paths.myCourses}>{text.goToCourses}</Link>
            </Button>
          ) : null}
        </>
      }
      // Invitar solo se ofrece con el pago ya hecho
      after={checkout?.status === 'paid' ? <InviteLine /> : null}
    >
      {firstStep ? <PendingSteps first={firstStep} /> : null}
      {/* La ficha, si el servidor guardó su enlace. Una compra con carrito hoy no lo guarda y entonces se dice.
          Va antes de lo comprado, porque es lo que el alumno tiene que hacer */}
      {waiting && hasHostedInstructions(checkout.method) ? (
        <PendingSlip
          orderIds={checkout.items.map((item) => item.orderId)}
          load={loadInstructions}
        />
      ) : null}
      {checkout !== null && checkout.items.length > 0 ? (
        <ResultItems
          label={copy.itemsLabel}
          footer={
            <>
              {checkout.discountMxn > 0 && checkout.couponCode ? (
                <p className="m-0 flex justify-between gap-3 text-sm text-success">
                  <span>{copy.couponLine(checkout.couponCode)}</span>
                  <span className="tabular-nums">−{price(checkout.discountMxn)}</span>
                </p>
              ) : null}
              {creditsMxn > 0 ? (
                <p className="m-0 flex justify-between gap-3 text-sm text-success">
                  <span>{copy.creditsLine}</span>
                  <span className="tabular-nums">−{price(creditsMxn)}</span>
                </p>
              ) : null}
              <p className="m-0 flex items-baseline justify-between gap-3 font-bold text-fg">
                <span>{copy.totalLabel}</span>
                <span className="text-xl tabular-nums">{price(checkout.chargedMxn)}</span>
              </p>
            </>
          }
        >
          {checkout.items.map((item) => {
            const label = itemLabel(item, checkout.status, canceled, checkout.chargedMxn === 0);
            return (
              <ResultItem
                key={item.orderId}
                title={item.title ?? ''}
                status={<Badge variant={itemVariant(label)}>{label}</Badge>}
                amount={price(item.chargedMxn)}
              />
            );
          })}
        </ResultItems>
      ) : null}
      {waiting ? <PendingKeep /> : null}
      {view.kind === 'checkout' && view.awaiting && !canceled ? (
        <DiscardVoucherAction
          checkoutId={view.checkout.id}
          productIds={view.checkout.items.map((item) => item.productId)}
          className="items-center text-center"
        />
      ) : null}
    </ResultCard>
  );
}
