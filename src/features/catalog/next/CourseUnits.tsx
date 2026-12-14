// Unidades y clases de la ficha nueva de un curso (lámina 20 del rediseño de Ricardo). Arriba el título con el enlace
// para comprar el curso completo, y debajo cada unidad plegable con su enlace para agregarla y, dentro, sus clases con
// la línea de puntos guía hasta su enlace. Todo va al carrito, que vive en este dispositivo, y funciona sin sesión.
// Agregar el curso o una unidad saca del carrito lo que queda incluido, porque el servidor rechaza un carrito con dos
// productos que se traslapan (cart_overlap). Las medidas en px son las de la lámina a 1280 px de ancho
import { Check } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import type { AccessEntry } from '@/data/catalog/myCourses';
import type { StoreBlock, StoreLesson, StoreSubject } from '@/data/catalog/storeCatalog';
import { addToCart, CART_MAX_LINES, readCart, removeFromCart } from '@/data/commerce/cartStore';
import { useCartIds } from '@/features/cart/useCart';
import { lessonPath } from '@/features/store/paths';
import { cartLaneText } from '@/i18n/lanes/cart';
import { courseDetailLaneText } from '@/i18n/lanes/courseDetail';
import { cn } from '@/ui/cn';
import {
  courseState,
  initialUnitId,
  lessonState,
  productsCoveredBy,
  unitState,
  type ProductIndex,
  type RowContext,
  type RowState,
} from './CourseScreenModel';

const text = courseDetailLaneText.units;

/** La letra de la lista, 12.4 px con renglón de 15 px */
const listText = 'text-[0.775rem] leading-[0.9375rem]';
/** El subrayado de los enlaces de la lámina, delgado y pegado al texto */
const underline = 'underline decoration-1 underline-offset-2 group-hover:decoration-2';
/** Puntos guía. Son puntos suspensivos de texto, como en la lámina, y se cortan donde empieza la acción */
const LEADER = '…'.repeat(160);

type Target = 'course' | 'unit' | 'lesson';

type AddOutcome = { ok: true; removed: number } | { ok: false; reason: 'full' | 'invalid' };

/** Agrega un producto y antes saca del carrito lo que ese producto ya incluye. Si no cabe, no cambia nada */
function addWithCovered(productId: string, index: ProductIndex): AddOutcome {
  const id = productId.toLowerCase();
  const current = readCart();
  if (current.includes(id)) return { ok: true, removed: 0 };
  const product = index.get(id);
  const covered = product
    ? productsCoveredBy(product).filter((item) => current.includes(item))
    : [];
  if (current.length - covered.length >= CART_MAX_LINES) return { ok: false, reason: 'full' };
  for (const item of covered) removeFromCart(item);
  const result = addToCart(id);
  if (result === 'full' || result === 'invalid') return { ok: false, reason: result };
  return { ok: true, removed: covered.length };
}

interface RowActionProps {
  state: RowState;
  target: Target;
  /** El título real del curso, de la unidad o de la clase, para el nombre accesible */
  title: string;
  lessonId?: string;
  /** Devuelve true si quedó en el carrito */
  onAdd: () => boolean;
  className?: string;
}

/** Lo que va a la derecha de un renglón. Un enlace para agregar, el aviso de que ya está en el carrito o su estado */
function RowAction({ state, target, title, lessonId, onAdd, className }: RowActionProps) {
  const status = useRef<HTMLSpanElement>(null);
  const moveFocus = useRef(false);

  // Al agregar, el enlace se cambia por el aviso. El foco pasa al aviso para que el teclado no se pierda
  useEffect(() => {
    if (state.kind === 'inCart' && moveFocus.current) {
      moveFocus.current = false;
      status.current?.focus();
    }
  }, [state.kind]);

  const cell = cn(
    'group inline-flex shrink-0 items-baseline whitespace-nowrap rounded-sm',
    listText,
    className,
  );
  const plus = (visible: boolean): ReactNode => (
    <span aria-hidden className={cn('me-[0.28em]', !visible && 'invisible')}>
      +
    </span>
  );
  const quiet = (label: string): ReactNode => (
    <span className={cn(cell, 'text-fg-muted')}>
      {plus(false)}
      {label}
    </span>
  );

  switch (state.kind) {
    case 'add': {
      const [visible, label] =
        target === 'course'
          ? [text.buyCourse, text.buyCourseLabel(title)]
          : target === 'unit'
            ? [text.addUnit, text.addUnitLabel(title)]
            : [text.addLesson, text.addLessonLabel(title)];
      return (
        <button
          type="button"
          aria-label={label}
          data-add-product={state.productId}
          onClick={() => {
            moveFocus.current = onAdd();
          }}
          className={cn(cell, 'cursor-pointer text-primary-ink')}
        >
          {plus(true)}
          <span className={underline}>{visible}</span>
        </button>
      );
    }
    case 'inCart':
      return (
        <span ref={status} tabIndex={-1} data-in-cart="" className={cn(cell, 'text-heading')}>
          {plus(true)}
          {text.inCart}
          <Check aria-hidden strokeWidth={2} className="ms-[0.35em] size-[0.75rem] self-center" />
        </span>
      );
    case 'owned':
      if (target === 'lesson' && lessonId) {
        return (
          <Link
            to={lessonPath(lessonId)}
            aria-label={text.openLessonLabel(title)}
            className={cn(cell, 'text-primary-ink')}
          >
            {plus(false)}
            <span className={underline}>{text.openLesson}</span>
          </Link>
        );
      }
      return (
        <span data-owned="" className={cn(cell, 'text-heading')}>
          {plus(false)}
          {target === 'course' ? text.ownedCourse : text.ownedUnit}
          <Check aria-hidden strokeWidth={2} className="ms-[0.35em] size-[0.75rem] self-center" />
        </span>
      );
    case 'sample':
      return lessonId ? (
        <Link
          to={lessonPath(lessonId)}
          aria-label={text.sampleLabel(title)}
          className={cn(cell, 'text-primary-ink')}
        >
          {plus(false)}
          <span className={underline}>{text.sample}</span>
        </Link>
      ) : null;
    case 'covered':
      return quiet(state.by === 'course' ? text.inCourse : text.inUnit);
    case 'onlyWith':
      return quiet(state.parent === 'course' ? text.onlyWithCourse : text.onlyWithUnit);
    case 'unavailable':
      return quiet(text.unavailable);
    case 'none':
      return null;
  }
}

/** El triángulo de la lámina. Apunta abajo con la unidad abierta y a la derecha cerrada */
function Caret({ open }: { open: boolean }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 8 8"
      className={cn(
        'relative -top-[2px] me-[6.4px] size-[7px] shrink-0 fill-current transition-transform',
        !open && '-rotate-90',
      )}
    >
      <polygon points="0,1 8,1 4,7.5" />
    </svg>
  );
}

function Failure({ message }: { message: string | undefined }) {
  return message ? (
    <p role="alert" className="m-0 pb-1 text-xs text-danger">
      {message}
    </p>
  ) : null;
}

export interface CourseUnitsProps {
  subject: StoreSubject;
  access: readonly AccessEntry[];
  now: Date;
  index: ProductIndex;
  /** El slug que llegó en ?unidad=. Esa unidad abre desplegada, y si no existe abre la primera */
  unitSlug?: string | null;
}

export function CourseUnits({ subject, access, now, index, unitSlug = null }: CourseUnitsProps) {
  const cart = useCartIds();
  const context: RowContext = { access, now, cart };
  const defaultOpen = initialUnitId(subject, unitSlug);
  const [toggled, setToggled] = useState<ReadonlyMap<string, boolean>>(() => new Map());
  const [announce, setAnnounce] = useState('');
  const [failure, setFailure] = useState<{ productId: string; message: string } | null>(null);

  // La unidad pedida en la dirección se acerca a la vista cuando no es la primera
  const asked = unitSlug ? subject.blocks.find((block) => block.slug === unitSlug) : undefined;
  const askedId = asked && asked.id !== subject.blocks[0]?.id ? asked.id : null;
  useEffect(() => {
    if (askedId === null) return;
    const node = document.getElementById(`unidad-${askedId}`);
    if (node && typeof node.scrollIntoView === 'function') node.scrollIntoView({ block: 'center' });
  }, [askedId]);

  const add = (productId: string, title: string): boolean => {
    const outcome = addWithCovered(productId, index);
    if (!outcome.ok) {
      setAnnounce('');
      setFailure({
        productId,
        message:
          outcome.reason === 'full'
            ? cartLaneText.add.full(CART_MAX_LINES)
            : cartLaneText.add.invalid,
      });
      return false;
    }
    setFailure(null);
    setAnnounce(
      outcome.removed > 0
        ? text.addedReplacing(title, outcome.removed)
        : cartLaneText.add.added(title),
    );
    return true;
  };
  const failureOf = (state: RowState): string | undefined =>
    state.kind === 'add' && failure?.productId === state.productId ? failure.message : undefined;
  const adder = (state: RowState, title: string) => () =>
    state.kind === 'add' ? add(state.productId, title) : false;

  const wholeCourse = courseState(subject, context);

  const lessonRow = (block: StoreBlock, lesson: StoreLesson) => {
    const state = lessonState(subject, block, lesson, context);
    return (
      <li key={lesson.id} data-lesson={lesson.id}>
        <div className="flex items-baseline">
          <span className="min-w-0 py-[14.5px] break-words text-fg lg:py-[4.75px]">
            {lesson.title}
          </span>
          <span
            aria-hidden
            className="min-w-3 flex-1 overflow-hidden ps-[0.28em] whitespace-nowrap text-fg select-none"
          >
            {LEADER}
          </span>
          <RowAction
            state={state}
            target="lesson"
            title={lesson.title}
            lessonId={lesson.id}
            onAdd={adder(state, lesson.title)}
            className="min-w-[110.9px] py-[14.5px] ps-[3.5px] lg:py-[4.75px]"
          />
        </div>
        <Failure message={failureOf(state)} />
      </li>
    );
  };

  return (
    <section aria-labelledby="unidades-y-clases" className="flex min-w-0 flex-col">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 lg:items-end">
        <h2
          id="unidades-y-clases"
          className="m-0 text-[1rem] leading-[1.25rem] font-extrabold tracking-[-0.32px] text-heading"
        >
          {text.title}
        </h2>
        <RowAction
          state={wholeCourse}
          target="course"
          title={subject.title}
          onAdd={adder(wholeCourse, subject.title)}
          className="py-[14.5px] lg:py-0 lg:pe-[3.6px]"
        />
      </div>
      <Failure message={failureOf(wholeCourse)} />
      <p role="status" className="sr-only">
        {announce}
      </p>
      {subject.blocks.length === 0 ? (
        <p className="m-0 mt-[13.7px] text-base text-fg-muted">{text.empty}</p>
      ) : (
        <ul className={cn('m-0 mt-1 list-none p-0 lg:mt-[13.7px]', listText)}>
          {subject.blocks.map((block) => {
            const open = toggled.get(block.id) ?? block.id === defaultOpen;
            const state = unitState(subject, block, context);
            const panelId = `clases-${block.id}`;
            return (
              <li key={block.id} id={`unidad-${block.id}`} data-unit={block.slug}>
                <div className="flex items-baseline">
                  <h3 className={cn('m-0 min-w-0 flex-1 font-bold text-fg', listText)}>
                    <button
                      type="button"
                      aria-expanded={open}
                      aria-controls={panelId}
                      onClick={() => {
                        setToggled((current) => new Map(current).set(block.id, !open));
                      }}
                      className="flex w-full cursor-pointer items-baseline rounded-sm py-[14.5px] ps-[9.6px] text-left font-bold lg:py-[6px]"
                    >
                      <Caret open={open} />
                      <span className="min-w-0 break-words">{block.title}</span>
                    </button>
                  </h3>
                  <RowAction
                    state={state}
                    target="unit"
                    title={block.title}
                    onAdd={adder(state, block.title)}
                    className="min-w-[110.9px] py-[14.5px] ps-[3.5px] lg:py-[6px]"
                  />
                </div>
                <Failure message={failureOf(state)} />
                <ol id={panelId} hidden={!open} className="m-0 list-none p-0 ps-[29.7px]">
                  {block.lessons.length === 0 ? (
                    <li className="py-[4.75px] text-fg-muted">{text.unitEmpty}</li>
                  ) : (
                    block.lessons.map((lesson) => lessonRow(block, lesson))
                  )}
                </ol>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
