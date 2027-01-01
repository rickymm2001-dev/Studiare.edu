// Las piezas de la pantalla del carrito. Una línea del carrito, el cupón, el resumen con el total y la forma de pago.
// Todo monto que se pinta aquí ya viene del servidor (quote_course_cart). Nada se suma ni se descuenta en el cliente.
// El ahorro, que es informativo, vive aparte en savings.ts y SavingsNote.tsx
import { GraduationCap, Layers, PlayCircle, Trash2, type LucideIcon } from 'lucide-react';
import { useId, useState, type SyntheticEvent } from 'react';
import type {
  CartCouponReason,
  CartMethod,
  CartQuote,
  QuoteCredits,
  QuoteLine,
} from '@/data/commerce/cartCheckout';
import type { ProductKind } from '@/features/catalog/next/CourseScreenModel';
import { MyCoursesLink } from '@/features/store/parts';
import { t } from '@/i18n/es-MX';
import { courseDetailLaneText } from '@/i18n/lanes/courseDetail';
import { formatCredits } from '@/i18n/lanes/referrals';
import { Button } from '@/ui/components/button';
import { RadioCards } from '@/ui/components/radio-cards';
import { SubjectTile } from '@/ui/components/subject-tile';
import { NEUTRAL_TONE, subjectTone } from '@/ui/tones';
import { PaymentTiles, type WalletBrand } from './PaymentTiles';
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
  /** Qué es y de qué curso. Falta mientras el catálogo no llega o si ya no lo trae */
  about?: { kind: ProductKind; course: string; slug: string } | null;
}

const KIND_ICONS: Record<ProductKind, LucideIcon> = {
  course: GraduationCap,
  unit: Layers,
  lesson: PlayCircle,
};
const aboutText = ({ kind, course }: { kind: ProductKind; course: string }): string =>
  kind === 'course' ? text.screen.about.course : text.screen.about[kind](course);

export function CartLineItem({
  line,
  onRemove,
}: {
  line: LineView;
  onRemove: (productId: string, title: string) => void;
}) {
  const { quoted, flag, about } = line;
  // Con un cupón o con créditos el renglón cobra menos que su precio de lista
  const discounted = quoted !== null && quoted.chargedMxn < quoted.listMxn;
  return (
    <li data-cart-line={line.productId} className="flex flex-col gap-2 py-4 max-sm:py-3">
      <div className="flex items-center gap-3">
        <SubjectTile
          tone={about ? subjectTone(about.slug) : NEUTRAL_TONE}
          icon={about ? KIND_ICONS[about.kind] : Layers}
          size="lg"
          className="max-sm:size-11"
        />
        {/* En el teléfono el precio va bajo el nombre, para que el nombre no quede en una columna angosta */}
        <div className="flex min-w-0 flex-1 flex-col gap-1 sm:flex-row sm:items-center sm:gap-3">
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <p className="m-0 font-semibold wrap-anywhere text-fg">{line.title}</p>
            {about ? <p className="m-0 text-sm text-fg-muted">{aboutText(about)}</p> : null}
          </div>
          {flag === null && quoted ? (
            <p className="m-0 flex shrink-0 flex-wrap items-baseline gap-x-2 sm:flex-col sm:items-end sm:text-right">
              {discounted ? (
                <span className="text-sm text-fg-muted line-through tabular-nums">
                  {price(quoted.listMxn)}
                </span>
              ) : null}
              <span className="font-bold text-fg tabular-nums">{price(quoted.chargedMxn)}</span>
            </p>
          ) : flag === null && line.listMxn != null ? (
            <p className="m-0 shrink-0 font-bold text-fg tabular-nums">{price(line.listMxn)}</p>
          ) : null}
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="-my-2 -mr-2 shrink-0 text-fg-muted hover:text-danger"
          aria-label={text.screen.removeLabel(line.title)}
          onClick={() => {
            onRemove(line.productId, line.title);
          }}
        >
          <Trash2 aria-hidden />
        </Button>
      </div>
      {flag ? (
        <p className="m-0 rounded-md bg-warning-soft p-3 text-sm text-warning">
          {text.screen.flags[flag]}
          {/* Lo que ya tiene se abre en Mis cursos */}
          {flag === 'already_owned' ? (
            <>
              {' '}
              <MyCoursesLink className="text-inherit" />
            </>
          ) : null}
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
  const id = useId();
  const copy = text.coupon;
  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    const code = value.trim();
    if (code !== '' && !busy) onApply(code);
  };
  if (appliedCode !== null) {
    return (
      // Un código largo baja de renglón en vez de encimarse con Quitar cupón
      <div className="flex min-h-touch items-center justify-between gap-3 rounded-md bg-success-soft py-1 pr-1 pl-4">
        <p className="m-0 text-sm font-semibold wrap-anywhere text-success">
          {copy.applied(appliedCode)}
        </p>
        <Button
          type="button"
          variant="link"
          size="sm"
          className="shrink-0 px-3 max-lg:min-h-touch"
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
    <form onSubmit={submit} className="flex flex-col gap-1.5" noValidate>
      <div className="flex items-stretch gap-2">
        <label htmlFor={id} className="sr-only">
          {copy.label}
        </label>
        <input
          id={id}
          // Con menos de 16 px, Safari en iPhone acerca la página al tocar el campo
          className="min-h-touch w-full min-w-0 flex-1 rounded-md border border-line-strong bg-surface px-4 text-base text-fg placeholder:text-fg-muted aria-invalid:border-danger lg:text-sm"
          placeholder={copy.placeholder}
          aria-invalid={problem ? true : undefined}
          aria-describedby={problem ? `${id}-error` : undefined}
          value={value}
          onChange={(event) => {
            setValue(event.target.value);
          }}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          maxLength={40}
        />
        <Button type="submit" variant="tint" disabled={busy || value.trim() === ''}>
          {busy ? copy.applying : copy.apply}
        </Button>
      </div>
      {problem ? (
        <p id={`${id}-error`} role="alert" className="m-0 text-sm text-danger">
          {copy.reasons[problem]}
        </p>
      ) : null}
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
        <label htmlFor={id} className="text-sm font-semibold text-fg">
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
        <p role="status" className="m-0 rounded-md bg-warning-soft p-3 text-sm text-warning">
          {text.pay.totalChanged(
            price(quote.chargedMxn),
            quote.amountCents === 0 ? text.pay.confirm : text.pay.submit,
          )}
        </p>
      ) : null}
      <dl aria-labelledby={id} className="m-0 flex flex-col gap-2">
        <div className="flex items-baseline justify-between gap-2 text-sm">
          <dt className="text-fg-muted">
            {copy.subtotal}, {copy.courses(quote.lines.length)}
          </dt>
          <dd className="m-0 tabular-nums">{price(quote.listMxn)}</dd>
        </div>
        {quote.discountMxn > 0 ? (
          <div className="flex items-baseline justify-between gap-2 text-sm">
            <dt className="text-success">{copy.discount(quote.couponCode)}</dt>
            <dd className="m-0 font-semibold text-success tabular-nums">
              −{price(quote.discountMxn)}
            </dd>
          </div>
        ) : null}
        {quote.creditsMxn > 0 ? (
          <div className="flex items-baseline justify-between gap-2 text-sm">
            <dt className="text-success">{copy.credits}</dt>
            <dd className="m-0 font-semibold text-success tabular-nums">
              −{price(quote.creditsMxn)}
            </dd>
          </div>
        ) : null}
        {/* El total es lo que más pesa del resumen, con los impuestos bajo su nombre */}
        <div className="mt-2 flex items-center justify-between gap-3 border-t border-line pt-4 max-sm:mt-0 max-sm:pt-3">
          <dt className="flex flex-col">
            <span id={id} className="font-bold text-fg">
              {copy.total}
            </span>
            <span className="text-sm text-fg-muted">{courseDetailLaneText.cart.taxes}</span>
          </dt>
          <dd className="m-0 text-3xl font-extrabold tracking-tight whitespace-nowrap text-heading tabular-nums">
            {price(quote.chargedMxn)}
          </dd>
        </div>
      </dl>
    </div>
  );
}

export function MethodPicker({
  value,
  brand,
  onChange,
  oxxoMaxMxn,
  oxxoOver,
  mercadoPago = false,
  wallets = false,
  walletsDirect = false,
  stripeHosted = false,
}: {
  value: CartMethod;
  /** La billetera que se ve elegida con card, cuando cada una tiene su botón */
  brand: WalletBrand;
  onChange: (method: CartMethod, brand?: WalletBrand) => void;
  oxxoMaxMxn: number | null;
  oxxoOver: boolean;
  /** Con la bandera courseMercadoPago la primera opción es Mercado Pago y OXXO y SPEI de Stripe no salen */
  mercadoPago?: boolean;
  /** Con la bandera courseWallets salen los botones de Apple Pay y Google Pay, que cobra Stripe */
  wallets?: boolean;
  /** Solo en la lista de Stripe. Los botones de la billetera salen en la misma página, y la opción lo dice */
  walletsDirect?: boolean;
  /** Con la bandera courseStripeHosted y sin Mercado Pago sale la lista de Stripe con tarjeta, OXXO y SPEI */
  stripeHosted?: boolean;
}) {
  const methods = t.lanes.commerce.purchase.methods;
  if (mercadoPago || !stripeHosted) {
    return (
      <PaymentTiles
        legend={text.pay.methodsLabel}
        method={wallets && (value === 'card' || !mercadoPago) ? 'card' : 'mercadopago'}
        brand={brand}
        onChange={onChange}
        mercadoPago={mercadoPago}
        wallets={wallets}
      />
    );
  }
  const walletsHint = walletsDirect ? methods.wallets.hintDirect : methods.wallets.hint;
  return (
    <RadioCards<CartMethod>
      tone="soft"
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
