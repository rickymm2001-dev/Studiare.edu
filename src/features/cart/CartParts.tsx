// Las piezas de la pantalla del carrito. Una línea del carrito, el cupón, el resumen con el total y la forma de pago.
// Todo monto que se pinta aquí ya viene del servidor (quote_course_cart). Nada se suma ni se descuenta en el cliente.
// El ahorro, que es informativo, vive aparte en savings.ts y SavingsNote.tsx
import { Trash2 } from 'lucide-react';
import { useId, useState, type SyntheticEvent } from 'react';
import { Link } from 'react-router';
import { LEGAL_REFUNDS_PATH } from '@/app/routes/legal';
import type {
  CartCouponReason,
  CartMethod,
  CartQuote,
  QuoteCredits,
  QuoteLine,
} from '@/data/commerce/cartCheckout';
import { t } from '@/i18n/es-MX';
import { courseDetailLaneText } from '@/i18n/lanes/courseDetail';
import { formatCredits } from '@/i18n/lanes/referrals';
import { Button } from '@/ui/components/button';
import { TextField } from '@/ui/components/field';
import { MercadoPagoMark, WalletMarks } from '@/ui/components/payment-marks';
import { RadioCards, type RadioCardOption } from '@/ui/components/radio-cards';
import type { FlagReason } from './useCartQuote';

const text = t.lanes.cart;
const price = (mxn: number): string => t.billing.price(mxn);

export interface LineView {
  productId: string;
  title: string;
  /** Lo que el servidor cotizó. Falta cuando el curso está señalado o todavía no hay cotización */
  quoted: QuoteLine | null;
  flag: FlagReason | null;
  /** El precio de lista que el catálogo público dio, para quien todavía no entra */
  listMxn?: number | null;
}

export function CartLineItem({
  line,
  onRemove,
}: {
  line: LineView;
  onRemove: (productId: string, title: string) => void;
}) {
  const { quoted, flag } = line;
  // Con un cupón o con créditos el renglón cobra menos que su precio de lista
  const discounted = quoted !== null && quoted.chargedMxn < quoted.listMxn;
  return (
    <li
      data-cart-line={line.productId}
      className="flex flex-col gap-2 rounded-[10px] border border-line bg-surface p-4 shadow-card"
    >
      <div className="flex items-start gap-3">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <p className="m-0 font-bold break-words text-fg">{line.title}</p>
        </div>
        {flag === null && quoted ? (
          <p className="m-0 flex shrink-0 flex-col items-end text-right">
            {discounted ? (
              <span className="text-sm text-fg-muted line-through">{price(quoted.listMxn)}</span>
            ) : null}
            <span className="font-display text-lg font-extrabold text-heading tabular-nums">
              {price(quoted.chargedMxn)}
            </span>
          </p>
        ) : flag === null && line.listMxn != null ? (
          <p className="m-0 shrink-0 font-display text-lg font-extrabold text-heading tabular-nums">
            {price(line.listMxn)}
          </p>
        ) : null}
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="-mt-1 -mr-2 shrink-0"
          aria-label={text.screen.removeLabel(line.title)}
          onClick={() => {
            onRemove(line.productId, line.title);
          }}
        >
          <Trash2 aria-hidden />
        </Button>
      </div>
      {flag ? (
        <p className="m-0 rounded-lg bg-warning-soft p-3 text-sm text-warning">
          {text.screen.flags[flag]}
        </p>
      ) : null}
    </li>
  );
}

export function CouponBox({
  appliedCode,
  problem,
  busy,
  onApply,
  onRemove,
}: {
  /** El código que el servidor aceptó, o null */
  appliedCode: string | null;
  problem: CartCouponReason | null;
  busy: boolean;
  onApply: (code: string) => void;
  onRemove: () => void;
}) {
  const [value, setValue] = useState('');
  const copy = text.coupon;
  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    const code = value.trim();
    if (code !== '' && !busy) onApply(code);
  };
  if (appliedCode !== null) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="m-0 font-semibold text-success">{copy.applied(appliedCode)}</p>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="-me-3 min-h-touch text-xs"
          onClick={() => {
            setValue('');
            onRemove();
          }}
        >
          {copy.remove}
        </Button>
      </div>
    );
  }
  return (
    <form onSubmit={submit} className="flex flex-col gap-2" noValidate>
      <div className="flex items-end gap-2">
        <TextField
          className="min-w-0 flex-1"
          label={copy.label}
          hint={problem ? undefined : copy.hint}
          error={problem ? copy.reasons[problem] : null}
          value={value}
          onChange={(event) => {
            setValue(event.target.value);
          }}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          maxLength={40}
        />
        <Button
          type="submit"
          variant="secondary"
          className="mb-0.5"
          disabled={busy || value.trim() === ''}
        >
          {busy ? copy.applying : copy.apply}
        </Button>
      </div>
    </form>
  );
}

/**
 * Usar los créditos por invitar, con o sin cupón. Solo sale si la base dice que el alumno tiene. Cuántos caben y por qué no
 * caben más lo dice la base, aquí solo se prende o se apaga
 */
export function CreditsBox({
  credits,
  hasCoupon,
  appliedMxn,
  asked,
  busy,
  onChange,
}: {
  /** null con los créditos apagados */
  credits: QuoteCredits | null;
  hasCoupon: boolean;
  /** Los que ya están restados del total */
  appliedMxn: number;
  /** Lo que el alumno acaba de marcar mientras el servidor contesta, o null cuando ya contestó */
  asked: boolean | null;
  busy: boolean;
  onChange: (use: boolean) => void;
}) {
  const copy = text.credits;
  const id = useId();
  if (credits === null || (credits.availableMxn <= 0 && appliedMxn <= 0)) return null;
  const applied = appliedMxn > 0;
  const blocked = credits.usableMxn <= 0 && !applied;
  const usable = formatCredits(credits.usableMxn);
  let hint: string;
  if (!credits.withCoupon) {
    // La base todavía tiene la regla de antes. Se dice esa y no la nueva
    if (hasCoupon) hint = copy.before.withCoupon;
    else if (blocked) hint = copy.before.notHere;
    else hint = copy.before.usable(usable, credits.maxSharePercent);
  } else if (blocked) {
    hint = copy.notHere;
  } else {
    hint = copy.usable(usable, credits.maxSharePercent);
    if (credits.heldForMinMxn !== undefined) hint += ` ${copy.held(price(credits.heldForMinMxn))}`;
  }
  return (
    <div className="flex items-start gap-3 border-t border-line pt-4">
      <input
        type="checkbox"
        id={id}
        checked={asked ?? applied}
        disabled={busy || blocked}
        aria-describedby={`${id}-nota`}
        onChange={(event) => {
          onChange(event.target.checked);
        }}
        className="mt-0.5 size-5 shrink-0 accent-primary-ink"
      />
      <div className="flex min-w-0 flex-col gap-0.5">
        <label htmlFor={id} className="font-semibold text-fg">
          {copy.label}
        </label>
        <p id={`${id}-nota`} className="m-0 text-sm text-fg-muted">
          {copy.balance(formatCredits(credits.availableMxn))} {hint}
        </p>
      </div>
    </div>
  );
}

export function SummaryBlock({ quote, changed }: { quote: CartQuote; changed: boolean }) {
  const copy = text.summary;
  const id = useId();
  return (
    <div className="flex flex-col gap-3">
      {changed ? (
        <p role="status" className="m-0 rounded-lg bg-warning-soft p-3 text-sm text-warning">
          {text.pay.totalChanged(
            price(quote.chargedMxn),
            quote.amountCents === 0 ? text.pay.confirm : text.pay.submit,
          )}
        </p>
      ) : null}
      <dl aria-labelledby={id} className="m-0 flex flex-col gap-2">
        <div className="flex items-baseline justify-between gap-3 text-sm">
          <dt className="text-fg-muted">
            {copy.subtotal}, {copy.courses(quote.lines.length)}
          </dt>
          <dd className="m-0 tabular-nums">{price(quote.listMxn)}</dd>
        </div>
        {quote.discountMxn > 0 ? (
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <dt className="text-success">{copy.discount(quote.couponCode)}</dt>
            <dd className="m-0 font-semibold text-success tabular-nums">
              −{price(quote.discountMxn)}
            </dd>
          </div>
        ) : null}
        {quote.creditsMxn > 0 ? (
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <dt className="text-success">{copy.credits}</dt>
            <dd className="m-0 font-semibold text-success tabular-nums">
              −{price(quote.creditsMxn)}
            </dd>
          </div>
        ) : null}
        {/* El total con puntos guía, como en la caja Tu carrito (lámina 8 del 16 de diciembre de 2026) */}
        <div className="mt-1 flex items-baseline text-[1rem] leading-[1.0625rem] font-extrabold tracking-[-0.44px] text-heading">
          <dt id={id}>{copy.total}</dt>
          <span
            aria-hidden
            className="mx-[0.28em] min-w-3 flex-1 overflow-hidden whitespace-nowrap select-none"
          >
            {'…'.repeat(80)}
          </span>
          <dd className="m-0 whitespace-nowrap tabular-nums">{price(quote.chargedMxn)}</dd>
        </div>
        <p className="m-0 -mt-1.5 text-right text-xs leading-[1.0625rem] text-fg-muted">
          {courseDetailLaneText.cart.taxes}
        </p>
      </dl>
    </div>
  );
}

export function MethodPicker({
  value,
  onChange,
  oxxoMaxMxn,
  oxxoOver,
  mercadoPago = false,
  wallets = false,
  walletsDirect = false,
  stripeHosted = false,
}: {
  value: CartMethod;
  onChange: (method: CartMethod) => void;
  oxxoMaxMxn: number | null;
  oxxoOver: boolean;
  /** Con la bandera courseMercadoPago la primera opción es Mercado Pago y OXXO y SPEI de Stripe no salen */
  mercadoPago?: boolean;
  /** Con la bandera courseWallets la tarjeta de Stripe se ofrece como Apple Pay, Google Pay o tarjeta */
  wallets?: boolean;
  /** Con la llave publicable los botones de la billetera salen en la misma página, y la opción lo dice */
  walletsDirect?: boolean;
  /** Con la bandera courseStripeHosted también se ofrece la página de pago de Stripe con tarjeta, OXXO y SPEI */
  stripeHosted?: boolean;
}) {
  const methods = t.lanes.commerce.purchase.methods;
  const walletsHint = !stripeHosted
    ? methods.walletsOnly.hint
    : walletsDirect
      ? methods.wallets.hintDirect
      : methods.wallets.hint;
  if (mercadoPago || !stripeHosted) {
    const options: RadioCardOption<CartMethod>[] = [];
    if (mercadoPago) {
      options.push({
        value: 'mercadopago',
        label: methods.mercadopago.label,
        description: methods.mercadopago.hint,
        icon: <MercadoPagoMark className="h-6" />,
      });
    }
    if (wallets) {
      options.push({
        value: 'card',
        label: stripeHosted ? methods.wallets.label : methods.walletsOnly.label,
        description: walletsHint,
        icon: <WalletMarks />,
      });
    }
    return (
      <RadioCards<CartMethod>
        legend={text.pay.methodsLabel}
        value={wallets && (value === 'card' || !mercadoPago) ? 'card' : 'mercadopago'}
        onValueChange={onChange}
        options={options}
      />
    );
  }
  return (
    <RadioCards<CartMethod>
      legend={text.pay.methodsLabel}
      value={value}
      onValueChange={onChange}
      options={(['card', 'oxxo', 'spei'] as const).map((method) => {
        const blocked = method === 'oxxo' && oxxoOver;
        const viaWallets = wallets && method === 'card';
        const shown = viaWallets ? methods.wallets : methods[method];
        return {
          value: method,
          label: shown.label,
          description:
            blocked && oxxoMaxMxn !== null
              ? text.pay.oxxoOver(price(oxxoMaxMxn))
              : viaWallets
                ? walletsHint
                : shown.hint,
          disabled: blocked,
        };
      })}
    />
  );
}

export function RefundNote() {
  return (
    <p className="m-0 text-xs text-fg-muted">
      {text.pay.accountNote} {text.pay.refundNote}{' '}
      <Link to={LEGAL_REFUNDS_PATH} className="underline underline-offset-2">
        {text.pay.refundLink}
      </Link>
    </p>
  );
}
