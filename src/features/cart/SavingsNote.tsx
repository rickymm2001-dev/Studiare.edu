// Cuánto se ahorra el alumno con este carrito y a cuántas clases equivale. Va debajo del total y solo sale cuando hay
// ahorro. No cambia lo que se cobra
import { PiggyBank } from 'lucide-react';
import { t } from '@/i18n/es-MX';
import { cn } from '@/ui/cn';
import type { CartSavings } from './savings';

const text = t.lanes.cart.savings;
const price = (mxn: number): string => t.billing.price(mxn);

export function SavingsNote({ savings, className }: { savings: CartSavings; className?: string }) {
  const { totalMxn, bundleMxn, couponMxn, lessons } = savings;
  const why =
    bundleMxn > 0 && couponMxn > 0
      ? text.both(price(bundleMxn), price(couponMxn))
      : bundleMxn > 0
        ? text.bundle
        : text.coupon;
  return (
    <section
      aria-label={text.label}
      className={cn('flex items-start gap-3 rounded-[10px] bg-success-soft p-4', className)}
    >
      <PiggyBank aria-hidden className="mt-0.5 size-6 shrink-0 text-success" />
      <div className="flex min-w-0 flex-col gap-1">
        <p className="m-0 font-display text-xl font-extrabold text-success tabular-nums">
          {text.total(price(totalMxn))}
        </p>
        {lessons ? (
          <p className="m-0 text-base font-bold text-fg">
            {lessons.exact ? text.equals(lessons.count) : text.equalsMore(lessons.count)}
          </p>
        ) : null}
        <p className="m-0 text-sm text-fg">{why}</p>
        {lessons ? (
          <p className="m-0 text-xs text-fg-muted">{text.basis(price(lessons.lessonMxn))}</p>
        ) : null}
      </div>
    </section>
  );
}
