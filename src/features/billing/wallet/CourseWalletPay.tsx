// Los botones de Apple Pay y Google Pay en la compra de cursos (bandera courseWallets). Se carga con lazy desde el
// carrito y la compra de un solo curso, solo con la bandera y la llave publicable de Stripe, y descarga Stripe.js
// (stripeJs.ts) solo entonces.
//
// Montarlo es pedir la sesión, y la sesión crea una compra pendiente en el servidor, porque Stripe no pinta los botones
// sin ella. Por eso quien lo monta lo hace solo cuando el alumno ya eligió Apple Pay y Google Pay en la
// lista de formas de pago. Nunca al abrir la pantalla.
//
// Cómo funciona. Pide a create-cart-checkout la sesión de tarjeta con ui_mode elements para lo que el alumno ve
// (mismos cursos, cupón, créditos y total), inicia el SDK de Checkout con su secreto y monta solo Apple Pay y Google
// Pay. Si el aparato no tiene ninguna lo dice y deja la otra forma de pago. Al autorizar en la hoja de la billetera
// confirma sin salir de la página y avisa con el id de la compra, que lleva a su pantalla de resultado. Si el
// carrito cambia, pide otra sesión y el servidor vence la anterior (release en cartCheckout.ts).
import type {
  StripeCheckoutExpressCheckoutElement,
  StripeCheckoutLoadActionsSuccess,
  StripeExpressCheckoutElementConfirmEvent,
} from '@stripe/stripe-js';
import { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router';
import { LEGAL_REFUNDS_PATH } from '@/app/routes/legal';
import type { CartCheckoutInput, CartCheckoutResult } from '@/data/commerce/cartCheckout';
import { courseWalletTexts as text } from '@/i18n/courseWallet';
import type { WalletProblem } from '@/i18n/wallet';
import { cn } from '@/ui/cn';
import { WalletMarks } from '@/ui/components/payment-marks';
import { loadWalletStripe, type LoadWalletStripe } from './stripeJs';
import { failSheet, problemOf, walletElementOptions } from './walletElement';

type Phase = 'preparing' | 'ready' | 'none' | 'unavailable' | 'blocked';
type Failure = Extract<CartCheckoutResult, { ok: false }>;

export interface CourseWalletPayProps {
  /** pk_test_ o pk_live_, ya validada por readWalletSetup */
  publishableKey: string;
  /** Lo que el alumno ve. card y la sesión de botones los pone este componente */
  request: Omit<CartCheckoutInput, 'method' | 'wallet'>;
  start: (input: CartCheckoutInput) => Promise<CartCheckoutResult>;
  /** El pago se confirmó. Quien lo montó lleva al resultado de esa compra */
  onPaid: (checkoutId: string) => void;
  /** La compra ya tenía un pago en espera. Quien lo montó lleva a su resultado */
  onPending: (checkoutId: string, voucher: boolean) => void;
  /** El servidor no dejó abrir el pago (precio que cambió, cupón, curso que ya tienes...) */
  onFailure: (failure: Failure) => void;
  /** Stripe no mostró ningún botón en este aparato. El botón Ir a pagar de quien lo montó lleva a la página de Stripe */
  onMissing?: () => void;
  /** Si además se ofrece la página de pago de Stripe (bandera courseStripeHosted). Cambia lo que se dice sin billeteras */
  hosted?: boolean;
  loadStripeJs?: LoadWalletStripe;
}

export default function CourseWalletPay({
  publishableKey,
  request,
  start,
  onPaid,
  onPending,
  onFailure,
  onMissing,
  hosted = false,
  loadStripeJs = loadWalletStripe,
}: CourseWalletPayProps) {
  const titleId = useId();
  const host = useRef<HTMLDivElement>(null);
  const alert = useRef<HTMLParagraphElement>(null);
  // La sesión se pide otra vez solo si cambia lo que se cobra
  const requestKey = JSON.stringify(request);
  // El estado de cada sesión va con su compra. Uno de otra compra no cuenta, así un carrito nuevo empieza preparando
  const [phaseOf, setPhaseOf] = useState<{ key: string; phase: Phase }>({
    key: requestKey,
    phase: 'preparing',
  });
  const phase = phaseOf.key === requestKey ? phaseOf.phase : 'preparing';
  const [confirming, setConfirming] = useState(false);
  const [problemState, setProblemState] = useState<{ key: string; problem: WalletProblem } | null>(
    null,
  );
  const problem = problemState?.key === requestKey ? problemState.problem : null;
  const callbacks = useRef({ start, onPaid, onPending, onFailure, onMissing, loadStripeJs });
  useEffect(() => {
    callbacks.current = { start, onPaid, onPending, onFailure, onMissing, loadStripeJs };
  });
  useEffect(() => {
    if (phase === 'none' || phase === 'unavailable') callbacks.current.onMissing?.();
  }, [phase]);
  useEffect(() => {
    let cancelled = false;
    const stopped = () => cancelled;
    let element: StripeCheckoutExpressCheckoutElement | null = null;
    let busy = false;
    const asked = JSON.parse(requestKey) as CourseWalletPayProps['request'];
    const setPhase = (next: Phase) => {
      setPhaseOf({ key: requestKey, phase: next });
    };
    const setProblem = (next: WalletProblem | null) => {
      setProblemState(next === null ? null : { key: requestKey, problem: next });
    };

    const pay = async (
      checkoutId: string,
      event: StripeExpressCheckoutElementConfirmEvent,
      actions: StripeCheckoutLoadActionsSuccess,
    ) => {
      if (busy) return;
      busy = true;
      setConfirming(true);
      setProblem(null);
      try {
        const result = await actions.confirm({
          expressCheckoutConfirmEvent: event,
          redirect: 'if_required',
        });
        if (result.type === 'error') {
          failSheet(event);
          if (!stopped()) setProblem(problemOf(result.error));
          return;
        }
        callbacks.current.onPaid(checkoutId);
      } catch {
        failSheet(event);
        if (!stopped()) setProblem('unknown');
      } finally {
        busy = false;
        if (!stopped()) setConfirming(false);
      }
    };

    const prepare = async () => {
      const [stripe, session] = await Promise.all([
        callbacks.current.loadStripeJs(publishableKey).catch(() => null),
        callbacks.current.start({ ...asked, method: 'card', wallet: true }),
      ]);
      if (stopped()) return;
      if (!session.ok) {
        setPhase('blocked');
        callbacks.current.onFailure(session);
        return;
      }
      if (session.kind === 'pending_payment') {
        setPhase('blocked');
        callbacks.current.onPending(session.checkoutId, session.voucher === true);
        return;
      }
      if (session.kind !== 'wallet' || !stripe) {
        setPhase('unavailable');
        return;
      }
      const checkout = stripe.initCheckoutElementsSdk({ clientSecret: session.clientSecret });
      const loaded = await checkout.loadActions();
      if (stopped()) return;
      if (loaded.type !== 'success') {
        setPhase('unavailable');
        return;
      }
      const mount = host.current;
      if (!mount) return;
      const created = checkout.createExpressCheckoutElement(
        walletElementOptions(document.documentElement.classList.contains('dark'), 'buy'),
      );
      element = created;
      created.on('ready', (ready) => {
        const methods = ready.availablePaymentMethods;
        setPhase(methods && (methods.applePay || methods.googlePay) ? 'ready' : 'none');
      });
      created.on('loaderror', () => {
        setPhase('unavailable');
      });
      created.on('confirm', (event) => {
        void pay(session.checkoutId, event, loaded.actions);
      });
      created.mount(mount);
    };

    void prepare().catch(() => {
      if (!stopped()) setPhase('unavailable');
    });
    return () => {
      cancelled = true;
      try {
        element?.destroy();
      } catch {
        // Ya estaba destruido
      }
    };
  }, [publishableKey, requestKey]);

  useEffect(() => {
    if (problem) alert.current?.focus();
  }, [problem]);

  if (phase === 'blocked') return null;
  const missing = hosted ? text.hosted : text;
  const empty = phase === 'none' || phase === 'unavailable';
  return (
    <section
      aria-labelledby={titleId}
      aria-busy={phase === 'preparing' || confirming}
      className="flex flex-col gap-2"
    >
      <div className="flex items-center justify-between gap-3">
        <h3 id={titleId} className="m-0 text-sm font-semibold text-fg">
          {text.title}
        </h3>
        <span aria-hidden className="flex items-center gap-2">
          <WalletMarks />
        </span>
      </div>
      {empty ? (
        <p role="status" className="m-0 text-sm text-fg-muted">
          {phase === 'none' ? missing.noWallet : missing.unavailable}
        </p>
      ) : (
        <>
          <p className="m-0 text-sm text-fg-muted">{text.intro}</p>
          {phase === 'preparing' ? (
            <p role="status" className="m-0 text-sm text-fg-muted">
              {text.preparing}
            </p>
          ) : null}
        </>
      )}
      {/* Aquí monta Stripe sus botones. Se queda en el árbol aunque no haya billeteras, para no perder el lugar */}
      <div
        ref={host}
        hidden={empty}
        className={cn('min-h-0', confirming && 'pointer-events-none opacity-60')}
      />
      {empty ? null : (
        <p className="m-0 text-xs text-fg-muted">
          {text.consent}{' '}
          <Link to={LEGAL_REFUNDS_PATH} className="underline underline-offset-2">
            {text.refundLink}
          </Link>
          .
        </p>
      )}
      <p role="status" className="m-0 min-h-0 text-sm text-fg-muted empty:hidden">
        {confirming ? text.confirming : null}
      </p>
      {problem ? (
        <p
          ref={alert}
          role="alert"
          tabIndex={-1}
          className="m-0 rounded-md bg-muted px-3 py-2 text-sm outline-none"
        >
          {text.errors[problem]}
        </p>
      ) : null}
    </section>
  );
}
