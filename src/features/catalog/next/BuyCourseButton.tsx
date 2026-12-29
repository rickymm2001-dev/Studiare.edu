// Agregar curso completo con su precio, a la mano bajo la descripción de la ficha en el teléfono. En computadora la caja Tu carrito y el
// enlace de Unidades y clases ya quedan a la vista, por eso la ficha solo lo monta en el teléfono, en lugar de ese enlace. Hace lo mismo que ese enlace, agrega el
// curso al carrito y saca lo que el curso ya incluye. Con el curso en el carrito lo dice y deja quitarlo ahí mismo. Con
// el curso ya suyo dice Ya lo tienes y lleva a Mis cursos
import { Check } from 'lucide-react';
import { useState } from 'react';
import type { AccessEntry } from '@/data/catalog/myCourses';
import type { StoreSubject } from '@/data/catalog/storeCatalog';
import { CART_MAX_LINES, removeFromCart } from '@/data/commerce/cartStore';
import { useCartIds } from '@/features/cart/useCart';
import { MyCoursesLink } from '@/features/store/parts';
import { t } from '@/i18n/es-MX';
import { cartLaneText } from '@/i18n/lanes/cart';
import { courseDetailLaneText } from '@/i18n/lanes/courseDetail';
import { cn } from '@/ui/cn';
import { Button } from '@/ui/components/button';
import { addWithCovered } from './courseCartActions';
import { courseState, type ProductIndex } from './CourseScreenModel';

const text = courseDetailLaneText.units;

export function BuyCourseButton({
  subject,
  access,
  now,
  index,
  className,
}: {
  subject: StoreSubject;
  access: readonly AccessEntry[];
  now: Date;
  index: ProductIndex;
  className?: string;
}) {
  const cart = useCartIds();
  const [announce, setAnnounce] = useState('');
  const [failure, setFailure] = useState<string | null>(null);
  const state = courseState(subject, { access, now, cart });
  if (state.kind === 'owned') {
    return (
      <p
        data-buy-course=""
        className={cn(
          'm-0 flex flex-wrap items-center gap-x-3 text-sm font-semibold text-heading',
          className,
        )}
      >
        <span className="inline-flex items-center gap-1.5">
          <Check aria-hidden strokeWidth={2} className="size-4 shrink-0" />
          {text.ownedCourse}
        </span>
        <MyCoursesLink className="inline-flex min-h-11 items-center" />
      </p>
    );
  }
  if (state.kind !== 'add' && state.kind !== 'inCart') return null;
  const price = index.get(state.productId.toLowerCase())?.priceMxn;

  return (
    <div data-buy-course="" className={cn('flex flex-col gap-1', className)}>
      {state.kind === 'add' ? (
        <Button
          type="button"
          aria-label={text.buyCourseLabel(subject.title)}
          onClick={() => {
            const outcome = addWithCovered(state.productId, index);
            if (!outcome.ok) {
              setAnnounce('');
              setFailure(
                outcome.reason === 'full'
                  ? cartLaneText.add.full(CART_MAX_LINES)
                  : cartLaneText.add.invalid,
              );
              return;
            }
            setFailure(null);
            setAnnounce(
              outcome.removed > 0
                ? text.addedReplacing(subject.title, outcome.removed)
                : cartLaneText.add.added(subject.title),
            );
          }}
        >
          {text.buyCourse}
          {price === undefined ? null : <span data-row-price="">· {t.billing.price(price)}</span>}
        </Button>
      ) : (
        <p className="m-0 flex min-h-11 flex-wrap items-center gap-x-3 text-sm font-semibold text-heading">
          <span className="inline-flex items-center gap-1.5">
            <Check aria-hidden strokeWidth={2} className="size-4 shrink-0" />
            {text.courseInCart}
          </span>
          <button
            type="button"
            aria-label={cartLaneText.screen.removeLabel(subject.title)}
            className="inline-flex min-h-11 cursor-pointer items-center rounded-sm font-medium text-primary-ink underline decoration-1 underline-offset-2 hover:decoration-2"
            onClick={() => {
              removeFromCart(state.productId);
              setFailure(null);
              setAnnounce(cartLaneText.screen.removed(subject.title));
            }}
          >
            {text.remove}
          </button>
        </p>
      )}
      {failure ? (
        <p role="alert" className="m-0 text-xs text-danger">
          {failure}
        </p>
      ) : null}
      <p role="status" className="sr-only">
        {announce}
      </p>
    </div>
  );
}
