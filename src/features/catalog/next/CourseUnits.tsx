// Unidades y clases de la ficha nueva de un curso (lámina 20 del rediseño de Ricardo). Arriba el título con el enlace
// para comprar el curso completo, y debajo cada unidad plegable con su enlace para agregarla y, dentro, sus clases con
// la línea de puntos guía hasta su enlace. Todo va al carrito, que vive en este dispositivo, y funciona sin sesión.
// Agregar el curso o una unidad saca del carrito lo que queda incluido, porque el servidor rechaza un carrito con dos
// productos que se traslapan (cart_overlap). Lo que ya es suyo dice Ya lo tienes y lleva a Mis cursos. Las medidas en
// px son las de la lámina a 1280 px de ancho
import { Check } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import type { AccessEntry } from '@/data/catalog/myCourses';
import type { StoreBlock, StoreLesson, StoreSubject } from '@/data/catalog/storeCatalog';
import { CART_MAX_LINES, removeFromCart } from '@/data/commerce/cartStore';
import { courseDurations, saneLessonSeconds } from '@/engines/courseFacts';
import { useCartIds } from '@/features/cart/useCart';
import { lessonPath, myCoursesPath } from '@/features/store/paths';
import { t } from '@/i18n/es-MX';
import { cartLaneText } from '@/i18n/lanes/cart';
import { contentLaneText } from '@/i18n/lanes/content';
import { courseDetailLaneText } from '@/i18n/lanes/courseDetail';
import { cn } from '@/ui/cn';
import { addWithCovered } from './courseCartActions';
import {
  courseState,
  lessonState,
  unitState,
  type ProductIndex,
  type RowContext,
  type RowState,
} from './CourseScreenModel';

const text = courseDetailLaneText.units;
const facts = courseDetailLaneText.facts;
const duration = contentLaneText.store.duration;
/** La duración junto al título de una clase o de una unidad, en gris y sin partirse */
const durationText = 'font-normal whitespace-nowrap text-fg-muted';

/** La letra de la lista, 12.4 px con renglón de 15 px */
const listText = 'text-[0.775rem] leading-[0.9375rem]';
/** El subrayado de los enlaces de la lámina, delgado y pegado al texto */
const underline = 'underline decoration-1 underline-offset-2 group-hover:decoration-2';
/** Puntos guía. Son puntos suspensivos de texto, como en la lámina, y se cortan donde empieza la acción */
const LEADER = '…'.repeat(160);

type Target = 'course' | 'unit' | 'lesson';

interface RowActionProps {
  state: RowState;
  target: Target;
  /** El título real del curso, de la unidad o de la clase, para el nombre accesible */
  title: string;
  lessonId?: string;
  /** Devuelve true si quedó en el carrito */
  onAdd: () => boolean;
  /** Saca del carrito lo que este renglón agregó */
  onRemove: () => void;
  /** El precio de la unidad o de la clase, a la vista antes de agregarla. El del curso ya va arriba de la ficha */
  priceMxn?: number | undefined;
  className?: string;
}

/** Lo que va a la derecha de un renglón. Un enlace para agregar, el aviso de que ya está en el carrito o su estado */
function RowAction({
  state,
  target,
  title,
  lessonId,
  onAdd,
  onRemove,
  priceMxn,
  className,
}: RowActionProps) {
  const status = useRef<HTMLSpanElement>(null);
  const moveFocus = useRef(false);
  const addButton = useRef<HTMLButtonElement>(null);
  const backToAdd = useRef(false);

  // Al agregar, el enlace se cambia por el aviso. El foco pasa al aviso para que el teclado no se pierda
  useEffect(() => {
    if (state.kind === 'inCart' && moveFocus.current) {
      moveFocus.current = false;
      status.current?.focus();
    }
    // Y al quitar, el foco vuelve al enlace de agregar
    if (state.kind === 'add' && backToAdd.current) {
      backToAdd.current = false;
      addButton.current?.focus();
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
      const button = (
        <button
          ref={addButton}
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
      if (priceMxn === undefined) return button;
      return (
        <span className={cn('inline-flex shrink-0 items-baseline whitespace-nowrap', listText)}>
          <span data-row-price="" className="ps-[0.28em] pe-[0.7em] text-fg tabular-nums">
            {t.billing.price(priceMxn)}
          </span>
          {button}
        </span>
      );
    }
    case 'inCart':
      return (
        <span className={cn('inline-flex shrink-0 items-baseline whitespace-nowrap', listText)}>
          <span
            ref={status}
            tabIndex={-1}
            data-in-cart=""
            className={cn(cell, 'min-w-0 pe-0 text-heading')}
          >
            {text.inCart}
            <Check aria-hidden strokeWidth={2} className="ms-[0.35em] size-[0.75rem] self-center" />
          </span>
          {/* Quitar va aquí mismo. Antes había que ir al carrito para sacar una clase */}
          <button
            type="button"
            aria-label={cartLaneText.screen.removeLabel(title)}
            data-remove-product={state.productId}
            onClick={() => {
              backToAdd.current = true;
              onRemove();
            }}
            className={cn(cell, 'min-w-0 cursor-pointer ps-[0.8em] text-primary-ink')}
          >
            <span className={underline}>{text.remove}</span>
          </button>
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
      // Ya lo tienes, y junto el enlace a Mis cursos, donde se abre. Va como En tu carrito y Quitar
      return (
        <span className={cn('inline-flex shrink-0 items-baseline whitespace-nowrap', listText)}>
          <span data-owned="" className={cn(cell, 'min-w-0 text-heading')}>
            {plus(false)}
            {target === 'course' ? text.ownedCourse : text.ownedUnit}
            <Check aria-hidden strokeWidth={2} className="ms-[0.35em] size-[0.75rem] self-center" />
          </span>
          <Link
            to={myCoursesPath}
            data-my-courses-link=""
            className={cn(cell, 'min-w-0 ps-[0.8em] text-primary-ink')}
          >
            <span className={underline}>{contentLaneText.store.goToMyCourses}</span>
          </Link>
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
  /** El slug que llegó en ?unidad=. Esa unidad se acerca a la vista, cerrada como todas */
  unitSlug?: string | null;
  /** El enlace Comprar curso completo junto al título. En el teléfono va arriba, bajo los precios, y aquí no */
  courseAction?: boolean;
}

export function CourseUnits({
  subject,
  access,
  now,
  index,
  unitSlug = null,
  courseAction = true,
}: CourseUnitsProps) {
  const cart = useCartIds();
  const context: RowContext = { access, now, cart };
  // Todas las unidades nacen cerradas. Aquí solo están las que la persona abrió
  const [opened, setOpened] = useState<ReadonlySet<string>>(() => new Set());
  const [announce, setAnnounce] = useState('');
  const [failure, setFailure] = useState<{ productId: string; message: string } | null>(null);
  // Cuánto dura cada unidad. Una clase sin duración, o con una que no es creíble, no se muestra ni se suma
  const unitDurations = useMemo(() => courseDurations(subject).units, [subject]);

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
  const remover = (state: RowState, title: string) => () => {
    if (state.kind !== 'inCart') return;
    removeFromCart(state.productId);
    setFailure(null);
    setAnnounce(cartLaneText.screen.removed(title));
  };
  const priceOf = (state: RowState): number | undefined =>
    state.kind === 'add' ? index.get(state.productId.toLowerCase())?.priceMxn : undefined;

  const wholeCourse = courseState(subject, context);

  const lessonRow = (block: StoreBlock, lesson: StoreLesson) => {
    const state = lessonState(subject, block, lesson, context);
    const seconds = saneLessonSeconds(lesson.durationSeconds);
    return (
      <li key={lesson.id} data-lesson={lesson.id}>
        <div className="flex items-baseline">
          <span className="min-w-0 py-[14.5px] break-words text-fg lg:py-[4.75px]">
            {lesson.title}
            {seconds === null ? null : (
              <span data-lesson-duration="" className={durationText}>
                {' · '}
                {duration(seconds)}
              </span>
            )}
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
            onRemove={remover(state, lesson.title)}
            priceMxn={priceOf(state)}
            className="min-w-[110.9px] py-[14.5px] ps-[3.5px] lg:py-[4.75px]"
          />
        </div>
        {lesson.description ? (
          <p
            data-lesson-description=""
            className="m-0 -mt-2.5 pb-3 text-[0.875rem] leading-5 text-fg-muted lg:mt-0 lg:pb-2"
          >
            {lesson.description}
          </p>
        ) : null}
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
        {courseAction ? (
          <RowAction
            state={wholeCourse}
            target="course"
            title={subject.title}
            onAdd={adder(wholeCourse, subject.title)}
            onRemove={remover(wholeCourse, subject.title)}
            className="py-[14.5px] lg:py-0 lg:pe-[3.6px]"
          />
        ) : null}
      </div>
      {courseAction ? <Failure message={failureOf(wholeCourse)} /> : null}
      <p role="status" className="sr-only">
        {announce}
      </p>
      {subject.blocks.length === 0 ? (
        <p className="m-0 mt-[13.7px] text-base text-fg-muted">{text.empty}</p>
      ) : (
        <>
          <p
            data-units-note=""
            className="m-0 mt-1 text-[0.875rem] leading-5 text-fg-muted lg:mt-2"
          >
            {text.note}
          </p>
          <ul className={cn('m-0 mt-1 list-none p-0 lg:mt-[13.7px]', listText)}>
            {subject.blocks.map((block) => {
              const open = opened.has(block.id);
              const state = unitState(subject, block, context);
              const panelId = `clases-${block.id}`;
              const total = unitDurations.get(block.id);
              return (
                <li key={block.id} id={`unidad-${block.id}`} data-unit={block.slug}>
                  <div className="flex items-baseline">
                    <h3 className={cn('m-0 min-w-0 flex-1 font-bold text-fg', listText)}>
                      <button
                        type="button"
                        aria-expanded={open}
                        aria-controls={panelId}
                        onClick={() => {
                          setOpened((current) => {
                            const next = new Set(current);
                            if (!next.delete(block.id)) next.add(block.id);
                            return next;
                          });
                        }}
                        className="flex w-full cursor-pointer items-baseline rounded-sm py-[14.5px] ps-[9.6px] text-left font-bold lg:py-[6px]"
                      >
                        <Caret open={open} />
                        <span className="min-w-0 break-words">
                          {block.title}
                          {total && total.counted > 0 ? (
                            <span data-unit-duration="" className={durationText}>
                              {' · '}
                              {total.missing > 0
                                ? facts.unitAtLeast(duration(total.seconds))
                                : duration(total.seconds)}
                            </span>
                          ) : null}
                          {/* La pista de que se abre. Para el lector de pantalla basta aria-expanded */}
                          <span
                            aria-hidden
                            data-unit-hint=""
                            className="mt-0.5 block font-normal text-primary-ink underline decoration-1 underline-offset-2"
                          >
                            <span className="pointer-coarse:hidden">
                              {open ? text.hideHint.click : text.showHint.click}
                            </span>
                            <span className="hidden pointer-coarse:inline">
                              {open ? text.hideHint.touch : text.showHint.touch}
                            </span>
                          </span>
                        </span>
                      </button>
                    </h3>
                    <RowAction
                      state={state}
                      target="unit"
                      title={block.title}
                      onAdd={adder(state, block.title)}
                      onRemove={remover(state, block.title)}
                      priceMxn={priceOf(state)}
                      className="min-w-[110.9px] py-[14.5px] ps-[3.5px] lg:py-[6px]"
                    />
                  </div>
                  <Failure message={failureOf(state)} />
                  {block.description ? (
                    <p
                      data-unit-description=""
                      hidden={!open}
                      className="m-0 ps-[29.7px] pb-2 text-[0.875rem] leading-5 text-fg-muted"
                    >
                      {block.description}
                    </p>
                  ) : null}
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
        </>
      )}
    </section>
  );
}
