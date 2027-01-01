// El temario de la ficha de un curso. Cada unidad es un renglón que se abre, cerrado al entrar, con cuántas clases trae, lo
// que duran, su precio y Agregar unidad. Dentro van sus clases, con su precio y Agregar clase cuando se venden sueltas.
// Todo va al carrito, que vive en este dispositivo, y funciona sin sesión. Agregar una unidad saca del carrito sus clases,
// porque el servidor rechaza un carrito con dos productos que se traslapan (cart_overlap). Lo que ya es suyo dice Ya la
// tienes y lleva a Mis cursos. Agregar el curso completo va arriba, en BuyCourseButton. En una columna angosta el
// precio y la acción bajan a un renglón bajo el título, después de la descripción. Abrir clase se queda junto al nombre
import { Check, ChevronRight, CirclePlay, Plus } from 'lucide-react';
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
import { courseCatalogLaneText } from '@/i18n/lanes/courseCatalog';
import { courseDetailLaneText } from '@/i18n/lanes/courseDetail';
import { cn } from '@/ui/cn';
import { Button } from '@/ui/components/button';
import { showToast } from '@/ui/components/toastStore';
import { useSignedOut } from '../useSignedOut';
import { addWithCovered } from './courseCartActions';
import {
  lessonState,
  unitState,
  type ProductIndex,
  type RowContext,
  type RowState,
} from './CourseScreenModel';

const text = courseDetailLaneText.units;
const facts = courseDetailLaneText.facts;
const duration = contentLaneText.store.duration;
/** La duración y los conteos junto a un título, en gris */
const metaText = 'text-sm font-normal text-fg-muted';
/** Lo que un renglón dice a la derecha cuando no hay nada que tocar */
const quietText = 'text-sm whitespace-nowrap text-fg-muted';
/** Los botones de un renglón, 44 px en el teléfono y en la tableta, también acostada */
const rowButton = 'min-h-touch px-3 xl:min-h-9';

/** El título, su descripción y la acción. La acción va a la derecha del título */
const rowGrid = 'grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4';
const rowTitle = 'col-start-1 row-start-1 min-w-0';
const rowNote =
  'col-span-2 row-start-2 m-0 max-w-prose pl-[1.625rem] text-sm leading-relaxed text-fg-muted';
const rowSide = 'col-start-2 row-start-1';
/** Si la tarjeta es angosta, el precio y su acción bajan bajo el título, uno en cada orilla */
const rowBelow =
  '@max-md:col-span-2 @max-md:col-start-1 @max-md:row-start-3 @max-md:w-full @max-md:justify-between @max-md:pl-[1.625rem]';
/** Un enlace al final del renglón termina en la misma orilla que lo demás, sin perder su zona de toque */
const rowLink = '-mr-3';

/** Los estados de una clase que en la columna angosta bajan. Abrir clase y la de muestra se quedan junto al nombre */
const belowKinds: ReadonlySet<RowState['kind']> = new Set([
  'add',
  'inCart',
  'covered',
  'onlyWith',
  'unavailable',
]);

type Target = 'unit' | 'lesson';

interface RowActionProps {
  state: RowState;
  target: Target;
  /** El título real de la unidad o de la clase, para el nombre accesible */
  title: string;
  lessonId?: string;
  /** Devuelve true si quedó en el carrito */
  onAdd: () => boolean;
  /** Saca del carrito lo que este renglón agregó */
  onRemove: () => void;
  /** El precio de la unidad o de la clase, a la vista antes de agregarla */
  priceMxn?: number | undefined;
}

/** Lo que va a la derecha de un renglón. Un enlace para agregar, el aviso de que ya está en el carrito o su estado */
function RowAction({ state, target, title, lessonId, onAdd, onRemove, priceMxn }: RowActionProps) {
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

  const line = cn('flex shrink-0 items-center justify-end gap-x-2', rowSide, rowBelow);
  const quiet = (label: string): ReactNode => (
    <span className={cn(quietText, rowSide, rowBelow, '@max-md:pb-2')}>{label}</span>
  );

  switch (state.kind) {
    case 'add': {
      const [visible, label] =
        target === 'unit'
          ? [text.addUnit, text.addUnitLabel(title)]
          : [text.addLesson, text.addLessonLabel(title)];
      return (
        <span className={line}>
          {priceMxn === undefined ? null : (
            <span
              data-row-price=""
              className={cn(
                'whitespace-nowrap tabular-nums',
                target === 'unit' ? 'text-base font-bold text-heading' : 'text-sm text-fg',
              )}
            >
              {t.billing.price(priceMxn)}
            </span>
          )}
          <Button
            ref={addButton}
            type="button"
            variant="light"
            size="sm"
            aria-label={label}
            data-add-product={state.productId}
            onClick={() => {
              moveFocus.current = onAdd();
            }}
            className={cn(rowButton, 'my-1 pl-2.5 text-primary-ink')}
          >
            <Plus aria-hidden className="size-4" />
            {visible}
          </Button>
        </span>
      );
    }
    case 'inCart':
      return (
        <span className={line}>
          <span
            ref={status}
            tabIndex={-1}
            data-in-cart=""
            className="inline-flex items-center gap-1.5 rounded-sm text-sm font-semibold whitespace-nowrap text-heading"
          >
            <Check aria-hidden strokeWidth={2.25} className="size-4 shrink-0 text-primary-ink" />
            {text.inCart}
          </span>
          {/* Quitar va aquí mismo. Antes había que ir al carrito para sacar una clase */}
          <Button
            type="button"
            variant="link"
            size="sm"
            aria-label={cartLaneText.screen.removeLabel(title)}
            data-remove-product={state.productId}
            onClick={() => {
              backToAdd.current = true;
              onRemove();
            }}
            className={cn(rowButton, rowLink)}
          >
            {text.remove}
          </Button>
        </span>
      );
    case 'owned':
      if (target === 'lesson' && lessonId) {
        return (
          <Button asChild variant="link" size="sm" className={cn(rowButton, rowSide, rowLink)}>
            <Link to={lessonPath(lessonId)} aria-label={text.openLessonLabel(title)}>
              {text.openLesson}
            </Link>
          </Button>
        );
      }
      // Ya la tienes, y junto el enlace a Mis cursos, donde se abre. Va como En tu carrito y Quitar
      return (
        <span className={line}>
          <span
            data-owned=""
            className="inline-flex items-center gap-1.5 text-sm font-semibold whitespace-nowrap text-heading"
          >
            <Check aria-hidden strokeWidth={2.25} className="size-4 shrink-0 text-primary-ink" />
            {text.ownedUnit}
          </span>
          <Button asChild variant="link" size="sm" className={cn(rowButton, rowLink)}>
            <Link to={myCoursesPath} data-my-courses-link="">
              {contentLaneText.store.goToMyCourses}
            </Link>
          </Button>
        </span>
      );
    case 'sample':
      return lessonId ? (
        <Button asChild variant="tint" size="sm" className={cn(rowButton, rowSide)}>
          <Link to={lessonPath(lessonId)} aria-label={text.sampleLabel(title)}>
            {text.sample}
          </Link>
        </Button>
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

function Failure({ message }: { message: string | undefined }) {
  return message ? (
    <p role="alert" className="m-0 pb-2 text-sm text-danger">
      {message}
    </p>
  ) : null;
}

export interface CourseUnitsProps {
  subject: StoreSubject;
  access: readonly AccessEntry[];
  now: Date;
  index: ProductIndex;
  /** El slug que llegó en ?unidad=. Esa unidad se acerca a la vista, cerrada como todas si no viene openUnit */
  unitSlug?: string | null;
  /** El enlace pidió ver abierta la unidad de ?unidad=, como el de Recomendados para ti */
  openUnit?: boolean;
}

export function CourseUnits({
  subject,
  access,
  now,
  index,
  unitSlug = null,
  openUnit = false,
}: CourseUnitsProps) {
  const cart = useCartIds();
  const signedOut = useSignedOut();
  const context: RowContext = { access, now, cart };
  // Todas las unidades nacen cerradas, salvo la que pidió abierta el enlace. Aquí están esa y las que la persona abrió
  const [opened, setOpened] = useState<ReadonlySet<string>>(() => {
    const first = openUnit ? subject.blocks.find((block) => block.slug === unitSlug) : undefined;
    return new Set(first ? [first.id] : []);
  });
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
    // Si salió del carrito algo que ya viene incluido, se dice a la vista y no solo al lector de pantalla
    if (outcome.removed > 0) showToast({ text: text.addedReplacing(title, outcome.removed) });
    setAnnounce(outcome.removed > 0 ? '' : cartLaneText.add.added(title));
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

  const lessonRow = (block: StoreBlock, lesson: StoreLesson) => {
    const state = lessonState(subject, block, lesson, context);
    const seconds = saneLessonSeconds(lesson.durationSeconds);
    return (
      <li key={lesson.id} data-lesson={lesson.id} className="py-0.5">
        <div className={rowGrid}>
          <span
            className={cn(
              rowTitle,
              'flex items-start gap-2.5 py-2 text-base text-fg',
              // Sin nada a la derecha, o con la acción abajo, el título usa todo el renglón
              state.kind === 'none' && 'col-span-2',
              belowKinds.has(state.kind) && '@max-md:col-span-2',
            )}
          >
            <CirclePlay
              aria-hidden
              strokeWidth={1.75}
              className="mt-0.5 size-4 shrink-0 text-primary-ink"
            />
            <span className="min-w-0 break-words">
              {lesson.title}
              {seconds === null ? null : (
                <>
                  {' '}
                  <span data-lesson-duration="" className={cn(metaText, 'whitespace-nowrap')}>
                    {duration(seconds)}
                  </span>
                </>
              )}
              {state.kind === 'sample' && signedOut ? (
                <span className={cn(metaText, 'block')}>{text.sampleNeedsAccount}</span>
              ) : null}
            </span>
          </span>
          {lesson.description ? (
            <p data-lesson-description="" className={cn(rowNote, 'pb-2')}>
              {lesson.description}
            </p>
          ) : null}
          <RowAction
            state={state}
            target="lesson"
            title={lesson.title}
            lessonId={lesson.id}
            onAdd={adder(state, lesson.title)}
            onRemove={remover(state, lesson.title)}
            priceMxn={priceOf(state)}
          />
        </div>
        <Failure message={failureOf(state)} />
      </li>
    );
  };

  return (
    <section aria-labelledby="unidades-y-clases" className="flex min-w-0 flex-col">
      {/* La pestaña ya dice Temario. El título queda para el lector de pantalla y para el orden de los encabezados */}
      <h2 id="unidades-y-clases" className="sr-only">
        {text.title}
      </h2>
      <p role="status" className="sr-only">
        {announce}
      </p>
      {subject.blocks.length === 0 ? (
        <p className="m-0 py-2 text-base text-fg-muted">{text.empty}</p>
      ) : (
        <ul className="m-0 flex list-none flex-col divide-y divide-line p-0">
          {subject.blocks.map((block) => {
            const open = opened.has(block.id);
            const state = unitState(subject, block, context);
            const panelId = `clases-${block.id}`;
            const total = unitDurations.get(block.id);
            return (
              <li key={block.id} id={`unidad-${block.id}`} data-unit={block.slug} className="py-1">
                <div className={rowGrid}>
                  <h3
                    className={cn(
                      rowTitle,
                      'm-0 text-lg font-bold text-fg',
                      state.kind === 'none' ? 'col-span-2' : '@max-md:col-span-2',
                    )}
                  >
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
                      className="flex min-h-touch w-full cursor-pointer items-center gap-2.5 rounded-sm py-2 text-left leading-snug font-bold hover:text-primary-ink"
                    >
                      <ChevronRight
                        aria-hidden
                        className={cn(
                          'size-4 shrink-0 text-fg-muted transition-transform duration-[var(--enarm-t-base)] motion-reduce:transition-none',
                          open && 'rotate-90',
                        )}
                      />
                      <span className="min-w-0 break-words">
                        {block.title}
                        {block.lessons.length === 0 ? null : (
                          <>
                            {' '}
                            <span className={metaText}>
                              {courseCatalogLaneText.card.lessons(block.lessons.length)}
                              {total && total.counted > 0 ? (
                                <>
                                  {', '}
                                  <span data-unit-duration="" className="whitespace-nowrap">
                                    {total.missing > 0
                                      ? facts.unitAtLeast(duration(total.seconds))
                                      : duration(total.seconds)}
                                  </span>
                                </>
                              ) : null}
                            </span>
                          </>
                        )}
                      </span>
                    </button>
                  </h3>
                  {block.description ? (
                    <p data-unit-description="" hidden={!open} className={cn(rowNote, 'pb-2')}>
                      {block.description}
                    </p>
                  ) : null}
                  <RowAction
                    state={state}
                    target="unit"
                    title={block.title}
                    onAdd={adder(state, block.title)}
                    onRemove={remover(state, block.title)}
                    priceMxn={priceOf(state)}
                  />
                </div>
                <Failure message={failureOf(state)} />
                <ol
                  id={panelId}
                  hidden={!open}
                  className="m-0 list-none p-0 pb-2 pl-[1.625rem] @max-md:pl-2"
                >
                  {block.lessons.length === 0 ? (
                    <li className="py-1 text-sm text-fg-muted">{text.unitEmpty}</li>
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
