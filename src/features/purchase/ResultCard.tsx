// La tarjeta del resultado de un pago. Un sello en pastel que cambia con el estado, el título y su explicación, los
// pasos que faltan cuando se espera el pago, lo que se compró y las acciones. La comparten la compra de un solo curso
// (PurchaseResultScreen) y la compra con carrito (CartResultView). Solo pinta. Si se pagó o no lo dice siempre el
// servidor y lo lee cada pantalla
import { Check, Clock, Info, ShoppingBag, X, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { ViewBarLabel } from '@/app/layout/ViewBar';
import { commerceLaneText } from '@/i18n/lanes/commerce';
import { shellNavText } from '@/i18n/lanes/shellNav';
import { cn } from '@/ui/cn';
import { Skeleton } from '@/ui/components/skeleton';

const text = commerceLaneText.result;

/** paid ya quedó, waiting espera el pago, closed no se cobró, notice es un aviso y loading todavía pregunta */
export type ResultTone = 'paid' | 'waiting' | 'closed' | 'notice' | 'loading';

const SEALS: Record<Exclude<ResultTone, 'loading'>, { icon: LucideIcon; className: string }> = {
  paid: { icon: Check, className: 'bg-success-soft text-success' },
  waiting: { icon: Clock, className: 'bg-warning-soft text-warning' },
  closed: { icon: X, className: 'bg-danger-soft text-danger' },
  notice: { icon: Info, className: 'bg-primary-soft text-primary-ink' },
};

function Seal({ tone }: { tone: ResultTone }) {
  if (tone === 'loading') return <Skeleton className="size-16 rounded-full sm:size-18" />;
  const { icon: Icon, className } = SEALS[tone];
  return (
    <span
      aria-hidden
      data-result-seal={tone}
      className={cn('grid size-16 place-items-center rounded-full sm:size-18', className)}
    >
      <Icon strokeWidth={2.25} className="size-7 sm:size-8" />
    </span>
  );
}

/**
 * Lo que pasa después de sacar una ficha o los datos de una transferencia. El primer paso es del alumno. Van en fila, y en
 * un teléfono de menos de 360 px uno debajo de otro, porque ahí «transferencia» ya no cabe en un tercio de la tarjeta
 */
export function PendingSteps({ first }: { first: string }) {
  const steps = [first, text.steps.arrives, text.steps.access];
  return (
    <ol
      aria-label={text.steps.label}
      className="m-0 grid w-full list-none gap-3 p-0 min-[22.5rem]:grid-cols-3 min-[22.5rem]:gap-0"
    >
      {steps.map((step, index) => (
        <li
          key={step}
          aria-current={index === 0 ? 'step' : undefined}
          className={cn(
            'relative flex min-w-0 items-center gap-3 text-sm min-[22.5rem]:flex-col min-[22.5rem]:gap-2 min-[22.5rem]:px-1 min-[22.5rem]:text-center',
            index === 0 ? 'font-semibold text-fg' : 'text-fg-muted',
            // La línea que une cada paso con el anterior, solo en fila
            index > 0 &&
              'min-[22.5rem]:before:absolute min-[22.5rem]:before:top-4 min-[22.5rem]:before:right-[calc(50%+1.5rem)] min-[22.5rem]:before:left-[calc(-50%+1.5rem)] min-[22.5rem]:before:h-px min-[22.5rem]:before:bg-line-strong',
          )}
        >
          <span
            aria-hidden
            className={cn(
              'grid size-8 shrink-0 place-items-center rounded-full text-sm font-bold tabular-nums',
              index === 0 ? 'bg-warning-soft text-warning' : 'bg-muted text-fg-muted',
            )}
          >
            {index + 1}
          </span>
          <span className="max-w-full wrap-break-word">{step}</span>
        </li>
      ))}
    </ol>
  );
}

/** Al final de un pago en espera. Ya puede irse, y dónde ve cómo va */
export function PendingKeep() {
  return (
    <p className="m-0 text-center text-sm text-pretty text-fg-muted">
      {text.pendingKeep}{' '}
      <Link
        to={shellNavText.paths.purchases}
        className="font-semibold text-primary-ink underline underline-offset-4"
      >
        {text.pendingKeepLink}
      </Link>
    </p>
  );
}

/** Lo que se compró, entre dos líneas finas y sin otra tarjeta adentro */
export function ResultItems({
  label,
  footer,
  children,
}: {
  label: string;
  /** Descuentos y total */
  footer?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section aria-label={label} className="w-full border-y border-line">
      <ul className="m-0 flex list-none flex-col divide-y divide-line p-0">{children}</ul>
      {footer ? (
        <div className="flex flex-col gap-2 border-t border-line py-4">{footer}</div>
      ) : null}
    </section>
  );
}

/** Un renglón de lo comprado. status es la etiqueta de su acceso */
export function ResultItem({
  title,
  status,
  amount,
}: {
  title: string;
  status?: ReactNode;
  amount?: string | undefined;
}) {
  return (
    <li className="flex items-center gap-3 py-3.5">
      <span
        aria-hidden
        className="grid size-10 shrink-0 place-items-center rounded-md bg-primary-soft text-primary-ink"
      >
        {/* El servidor todavía no dice si es curso, unidad o clase, así que va uno que sirve para todo */}
        <ShoppingBag strokeWidth={1.75} className="size-5" />
      </span>
      <span className="flex min-w-0 flex-1 flex-col items-start gap-1.5 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
        <span className="min-w-0 font-semibold wrap-anywhere text-fg">{title}</span>
        {status}
      </span>
      {amount ? <span className="shrink-0 font-semibold tabular-nums">{amount}</span> : null}
    </li>
  );
}

export function ResultCard({
  tone,
  title,
  note,
  message,
  children,
  actions,
  after,
}: {
  tone: ResultTone;
  title: string;
  /** La etiqueta de la demostración, arriba de todo */
  note?: string | null;
  /** La explicación bajo el título. Va en la misma región viva, así el lector de pantalla la dice cuando cambia */
  message?: ReactNode;
  /** Pasos, productos y ficha */
  children?: ReactNode;
  actions?: ReactNode;
  /** Lo que va debajo, fuera de la tarjeta */
  after?: ReactNode;
}) {
  return (
    <section
      aria-label={text.regionLabel}
      className="mx-auto flex min-h-[calc(100dvh-15.625rem)] w-full max-w-[37.5rem] flex-col justify-center gap-4 py-4"
    >
      <ViewBarLabel>{text.barTitle}</ViewBarLabel>
      <div className="animate-rise flex flex-col items-center gap-6 rounded-xl border border-line bg-surface px-5 py-8 sm:px-8">
        {note ? <p className="m-0 text-sm font-semibold text-fg-muted">{note}</p> : null}
        <Seal tone={tone} />
        <div
          role="status"
          aria-live="polite"
          className="-mt-2 flex w-full flex-col items-center gap-2 text-center"
        >
          <h1
            tabIndex={-1}
            className="m-0 text-4xl font-extrabold tracking-tight text-balance text-heading outline-none"
          >
            {title}
          </h1>
          <div className="flex max-w-[46ch] flex-col gap-2 text-pretty text-fg empty:hidden">
            {message}
          </div>
        </div>
        {tone === 'loading' ? (
          <div aria-hidden className="flex w-full flex-col gap-3 border-y border-line py-5">
            <Skeleton className="w-3/4" />
            <Skeleton className="w-1/2" />
          </div>
        ) : null}
        {children}
        {actions ? (
          <div className="flex w-full flex-col items-center gap-3 empty:hidden">{actions}</div>
        ) : null}
      </div>
      {after}
    </section>
  );
}
