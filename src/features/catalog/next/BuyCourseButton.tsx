// El renglón de compra de la ficha, bajo la cabecera de color. A la izquierda el precio del curso completo con lo que se
// ahorra, y a la derecha Agregar curso completo, que saca del carrito lo que el curso ya incluye. Con el curso en el
// carrito lo dice y deja quitarlo ahí mismo. Con el curso ya suyo dice Ya lo tienes, hasta cuándo, y lleva a Mis cursos.
// Si el curso completo no se vende lo dice, y aclara si sus unidades o sus clases sí
import { Check, ShoppingCart } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { coveringAccess } from '@/data/catalog/coverage';
import type { AccessEntry } from '@/data/catalog/myCourses';
import type { StoreSubject } from '@/data/catalog/storeCatalog';
import { CART_MAX_LINES, removeFromCart } from '@/data/commerce/cartStore';
import { courseSaving } from '@/engines/courseFacts';
import { longDate } from '@/features/billing/planState';
import { useCartIds } from '@/features/cart/useCart';
import { MyCoursesLink } from '@/features/store/parts';
import { t } from '@/i18n/es-MX';
import { cartLaneText } from '@/i18n/lanes/cart';
import { contentLaneText } from '@/i18n/lanes/content';
import { courseDetailLaneText } from '@/i18n/lanes/courseDetail';
import { cn } from '@/ui/cn';
import { Button } from '@/ui/components/button';
import { showToast } from '@/ui/components/toastStore';
import { addWithCovered } from './courseCartActions';
import { courseState, type ProductIndex } from './CourseScreenModel';

const text = courseDetailLaneText.units;
const buy = courseDetailLaneText.buy;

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
  const addRef = useRef<HTMLButtonElement>(null);
  const inCartRef = useRef<HTMLParagraphElement>(null);
  const moveFocus = useRef(false);
  const state = courseState(subject, { access, now, cart });

  // Al agregar o quitar el botón se cambia por otra cosa. El foco lo sigue, para que el teclado no se pierda
  useEffect(() => {
    if (!moveFocus.current) return;
    moveFocus.current = false;
    if (state.kind === 'inCart') inCartRef.current?.focus();
    if (state.kind === 'add') addRef.current?.focus();
  }, [state.kind]);

  const row = (left: ReactNode, right: ReactNode) => (
    <div
      data-buy-course=""
      className={cn(
        'flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-b border-line px-5 py-4',
        className,
      )}
    >
      <div className="flex min-w-0 flex-col gap-0.5">{left}</div>
      {right}
      {failure ? (
        <p role="alert" className="m-0 basis-full text-sm text-danger">
          {failure}
        </p>
      ) : null}
      <p role="status" className="sr-only">
        {announce}
      </p>
    </div>
  );

  if (state.kind === 'owned') {
    const endsAt = coveringAccess(access, { subjectId: subject.id }, now)?.endsAt;
    return row(
      <>
        <p className="m-0 inline-flex items-center gap-2 text-lg font-bold text-heading">
          <Check aria-hidden strokeWidth={2.25} className="size-5 shrink-0 text-primary-ink" />
          <span>{text.ownedCourse}</span>
        </p>
        {endsAt ? (
          <p data-course-ends="" className="m-0 text-sm text-fg-muted">
            {contentLaneText.store.ownedUntil(longDate(endsAt))}
          </p>
        ) : null}
      </>,
      <MyCoursesLink className="inline-flex min-h-touch items-center" />,
    );
  }

  if (state.kind !== 'add' && state.kind !== 'inCart') {
    const loose = subject.blocks.some(
      (block) => block.offer !== null || block.lessons.some((lesson) => lesson.offer !== null),
    );
    return row(
      <>
        <p data-not-for-sale="" className="m-0 text-lg font-bold text-heading">
          {loose ? buy.looseTitle : contentLaneText.store.notForSale}
        </p>
        <p className="m-0 text-sm text-fg-muted">{loose ? buy.looseBody : buy.notForSaleBody}</p>
      </>,
      null,
    );
  }

  const price = index.get(state.productId.toLowerCase())?.priceMxn;
  const saving = courseSaving(subject);
  return row(
    <>
      {price === undefined ? null : (
        <p className="m-0 flex flex-wrap items-baseline gap-x-2.5">
          <span
            data-row-price=""
            className="text-5xl leading-tight font-extrabold tracking-tight text-heading tabular-nums"
          >
            {t.billing.price(price)}
          </span>
          <span className="text-sm text-fg-muted">{buy.once}</span>
        </p>
      )}
      {saving ? (
        <p
          data-course-saving={saving.basis}
          className="m-0 max-w-prose text-sm font-semibold text-heading"
        >
          {courseDetailLaneText.saving[saving.basis](
            t.billing.price(saving.savedMxn),
            saving.percent,
          )}
        </p>
      ) : null}
    </>,
    state.kind === 'add' ? (
      <Button
        ref={addRef}
        type="button"
        aria-label={text.buyCourseLabel(subject.title)}
        className="max-sm:w-full"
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
          moveFocus.current = true;
          setFailure(null);
          // Lo que salió del carrito por venir ya incluido se dice a la vista, igual que con una unidad
          if (outcome.removed > 0) {
            showToast({ text: text.addedReplacing(subject.title, outcome.removed) });
          }
          setAnnounce(outcome.removed > 0 ? '' : cartLaneText.add.added(subject.title));
        }}
      >
        <ShoppingCart aria-hidden />
        {text.buyCourse}
      </Button>
    ) : (
      <div className="flex flex-wrap items-center gap-x-3 text-sm">
        <p
          ref={inCartRef}
          tabIndex={-1}
          className="m-0 inline-flex items-center gap-1.5 rounded-sm font-semibold text-heading"
        >
          <Check aria-hidden strokeWidth={2.25} className="size-4 shrink-0 text-primary-ink" />
          {text.courseInCart}
        </p>
        <Button
          type="button"
          variant="link"
          className="px-1"
          aria-label={cartLaneText.screen.removeLabel(subject.title)}
          onClick={() => {
            moveFocus.current = true;
            removeFromCart(state.productId);
            setFailure(null);
            setAnnounce(cartLaneText.screen.removed(subject.title));
          }}
        >
          {text.remove}
        </Button>
      </div>
    ),
  );
}
