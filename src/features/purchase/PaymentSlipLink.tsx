// El botón que abre la ficha de OXXO o los datos de la transferencia SPEI de una compra en espera. El enlace es la
// página que aloja Stripe y llega de my_payment_instructions, que solo lo da por https y de Stripe. La app no guarda
// ni muestra el número de la ficha ni la CLABE. Se usa en el resultado de la compra, en Pagos en espera de Mis cursos
// y en el detalle de Mis compras. Si no hay enlace guardado el botón no sale y cada pantalla lo dice, sin inventarlo
import { ExternalLink } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { instructionsOfOrders, type PaymentInstructions } from '@/data/catalog/paymentInstructions';
import {
  defaultLoadPaymentInstructions,
  type LoadPaymentInstructions,
} from '@/features/store/loaders';
import { commerceLaneText } from '@/i18n/lanes/commerce';
import { shellNavText } from '@/i18n/lanes/shellNav';
import { Button } from '@/ui/components/button';

const text = commerceLaneText.result;

export function PaymentSlipLink({
  slip,
  variant = 'primary',
  size = 'md',
  className,
}: {
  slip: PaymentInstructions;
  variant?: 'primary' | 'secondary';
  size?: 'md' | 'lg';
  className?: string;
}) {
  return (
    <Button asChild variant={variant} size={size} className={className}>
      <a href={slip.url} target="_blank" rel="noopener noreferrer">
        <ExternalLink aria-hidden />
        {text.openSlip[slip.kind]}
        <span className="sr-only"> ({text.slipNewTab})</span>
      </a>
    </Button>
  );
}

/**
 * Cada cuánto se vuelve a pedir el enlace mientras no llega. El aviso de Stripe con la ficha puede tardar unos
 * segundos más que el regreso del alumno a la app. Mientras tanto ya se dice dónde están los datos para pagar, y si
 * el enlace llega el texto se cambia por el botón
 */
const SLIP_RETRY_MS: readonly number[] = [4000, 8000];

type SlipState =
  { kind: 'loading' } | { kind: 'missing' } | { kind: 'ready'; slip: PaymentInstructions };

/**
 * Lo que se le dice de su ficha a quien espera un pago con OXXO o SPEI en la pantalla de resultado. Con enlace
 * guardado, el botón que lo abre. Sin él, que pague con los datos que vio al terminar su compra y que el estado se
 * ve en Mis compras. No promete mostrar aquí una ficha que la app no tiene
 */
export function PendingSlip({
  orderIds,
  load = defaultLoadPaymentInstructions,
  retryMs = SLIP_RETRY_MS,
}: {
  /** Las órdenes de la compra. Una compra de un solo curso trae una */
  orderIds: readonly string[];
  load?: LoadPaymentInstructions;
  retryMs?: readonly number[];
}) {
  const [state, setState] = useState<SlipState>({ kind: 'loading' });
  const key = orderIds.join(',');

  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const ids = key === '' ? [] : key.split(',');
    const attempt = async (round: number) => {
      const reply = await load().catch(() => null);
      if (stopped) return;
      const slip = reply?.ok ? instructionsOfOrders(reply.instructions, ids) : null;
      if (slip) {
        setState({ kind: 'ready', slip });
        return;
      }
      // Desde el primer intento sin enlace ya se dice dónde están los datos. Se sigue preguntando en silencio
      setState({ kind: 'missing' });
      const wait = retryMs[round];
      if (wait === undefined) return;
      timer = setTimeout(() => void attempt(round + 1), wait);
    };
    void attempt(0);
    return () => {
      stopped = true;
      if (timer !== undefined) clearTimeout(timer);
    };
  }, [key, load, retryMs]);

  if (state.kind === 'loading') return null;
  if (state.kind === 'ready') {
    // En el teléfono ocupa todo el ancho y un nombre largo baja de renglón en vez de salirse
    return (
      <PaymentSlipLink
        slip={state.slip}
        size="lg"
        className="self-center py-2 text-center max-sm:w-full max-sm:px-4 max-sm:whitespace-normal"
      />
    );
  }
  return (
    <p className="m-0 text-center text-sm text-fg-muted">
      {text.noSlip}{' '}
      <Link
        to={shellNavText.paths.purchases}
        className="font-semibold text-primary-ink underline underline-offset-4"
      >
        {text.noSlipLink}
      </Link>
    </p>
  );
}
