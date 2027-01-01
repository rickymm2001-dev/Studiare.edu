// El índice de la pantalla de una clase. Las unidades del curso se abren y se cierran, y cada clase es un enlace con una marca de en
// qué va. A un lado se queda a la vista al bajar por la clase, y si el curso es largo la lista se recorre por su cuenta. Donde no cabe
// a un lado queda arriba, plegado en un renglón que dice dónde está la clase
import { ChevronDown, ChevronRight, ListTree } from 'lucide-react';
import { useContext, useEffect, useId, useRef, useState, type Ref } from 'react';
import { Link, useLocation } from 'react-router';
import { ViewBarSlotContext } from '@/app/layout/viewBarSlot';
import type { SubjectTree } from '@/data/instructor/instructorApi';
import { cn } from '@/ui/cn';
import { Button } from '@/ui/components/button';
import { text } from '../instructorState';
import { MARK_LOOK, markOf, MARKS, type Mark } from './lessonMarks';

const copy = text.lessonIndex;

export function LessonIndex({
  tree,
  lessonId,
  uploading,
  onTour,
  tourRef,
  className,
}: {
  tree: SubjectTree;
  lessonId: string;
  /** Las clases que están subiendo un video */
  uploading: ReadonlySet<string>;
  onTour: () => void;
  tourRef?: Ref<HTMLButtonElement>;
  className?: string;
}) {
  const bodyId = useId();
  const navState: unknown = useLocation().state;
  const inBar = useContext(ViewBarSlotContext) !== null;
  const here = tree.blocks.find((block) => block.lessons.some((one) => one.id === lessonId));
  // La unidad de la clase abierta llega abierta. Al pasar a una clase de otra unidad también se abre la suya
  const [openUnits, setOpenUnits] = useState<ReadonlySet<string>>(new Set(here ? [here.id] : []));
  const [shownUnit, setShownUnit] = useState(here?.id);
  if (shownUnit !== here?.id) {
    setShownUnit(here?.id);
    if (here) setOpenUnits(new Set([...openUnits, here.id]));
  }
  // Solo cuenta donde va plegado. Al elegir una clase se vuelve a plegar
  const [unfolded, setUnfolded] = useState(false);
  const place = here ? here.lessons.findIndex((one) => one.id === lessonId) + 1 : 0;
  const marks = new Set<Mark>(
    tree.blocks.flatMap((block) => block.lessons.map((lesson) => markOf(lesson, uploading))),
  );

  // En un curso largo la clase abierta puede quedar fuera de lo que se ve de la lista
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => {
    const box = list.current;
    const link = box?.querySelector('[aria-current="page"]');
    if (!box || !link || box.scrollHeight <= box.clientHeight) return;
    const at = link.getBoundingClientRect();
    const seen = box.getBoundingClientRect();
    if (at.top >= seen.top && at.bottom <= seen.bottom) return;
    box.scrollTop += at.top - seen.top - (box.clientHeight - at.height) / 2;
  }, [lessonId]);

  return (
    <nav
      id="clase-indice"
      aria-label={copy.label}
      className={cn(
        'flex min-w-0 flex-col gap-2 rounded-lg border border-line bg-surface p-2 @4xl:sticky @4xl:py-3',
        // El alto deja ver completa la tarjeta, con su explicación de los iconos, también antes de bajar
        inBar
          ? '@4xl:top-4 @4xl:max-h-[calc(100dvh-6rem)]'
          : '@4xl:top-30 @4xl:max-h-[calc(100dvh-9rem)]',
        className,
      )}
    >
      <div className="flex items-center gap-2">
        <button
          type="button"
          aria-expanded={unfolded}
          aria-controls={bodyId}
          onClick={() => {
            setUnfolded(!unfolded);
          }}
          className="flex min-h-touch min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-md px-2 text-left text-sm font-semibold text-fg hover:bg-muted @4xl:hidden"
        >
          <ListTree aria-hidden className="size-4.5 shrink-0 text-fg-muted" />
          <span className="min-w-0 flex-1 leading-snug">
            {here ? copy.where(here.title, place, here.lessons.length) : copy.label}
          </span>
          <ChevronDown
            aria-hidden
            className={cn(
              'size-4 shrink-0 text-fg-muted transition-transform duration-(--enarm-t-fast)',
              unfolded && 'rotate-180',
            )}
          />
        </button>
        <p className="m-0 min-w-0 flex-1 truncate px-2 font-bold text-heading @max-4xl:hidden">
          {tree.title}
        </p>
        <Button
          ref={tourRef}
          variant="ghost"
          size="sm"
          className="shrink-0 px-3 text-primary-ink pointer-coarse:min-h-touch"
          onClick={() => {
            // El paso 1 explica el renglón plegado. Con la lista abierta el globo la taparía
            setUnfolded(false);
            onTour();
          }}
        >
          {copy.tour}
        </Button>
      </div>
      <div
        id={bodyId}
        className={cn('flex min-h-0 flex-col gap-2', !unfolded && '@max-4xl:hidden')}
      >
        <ul
          ref={list}
          // El margen es para que el contorno del foco no se corte en la orilla
          className="m-0 flex min-h-0 list-none flex-col gap-0.5 p-0 [scrollbar-width:thin] @4xl:-m-1 @4xl:overflow-y-auto @4xl:p-1"
        >
          {tree.blocks.map((block) => {
            const open = openUnits.has(block.id);
            const listId = `${bodyId}-${block.id}`;
            return (
              <li key={block.id}>
                <button
                  type="button"
                  aria-expanded={open}
                  aria-controls={listId}
                  aria-label={copy.unitFor(block.title, block.lessons.length)}
                  onClick={() => {
                    const next = new Set(openUnits);
                    if (open) next.delete(block.id);
                    else next.add(block.id);
                    setOpenUnits(next);
                  }}
                  className="flex min-h-9 w-full cursor-pointer items-center gap-1.5 rounded-md px-2 py-1 text-left text-sm font-semibold text-fg hover:bg-muted pointer-coarse:min-h-touch"
                >
                  <ChevronRight
                    aria-hidden
                    className={cn(
                      'size-3.5 shrink-0 text-fg-muted transition-transform duration-(--enarm-t-fast)',
                      open && 'rotate-90',
                    )}
                  />
                  <span className="min-w-0 flex-1 leading-snug break-words">{block.title}</span>
                  <span className="text-xs font-normal text-fg-muted tabular-nums">
                    {block.lessons.length}
                  </span>
                </button>
                <ul id={listId} hidden={!open} className="m-0 list-none p-0">
                  {block.lessons.length === 0 ? (
                    <li className="px-7 py-1.5 text-sm text-fg-muted">{copy.unitEmpty}</li>
                  ) : null}
                  {block.lessons.map((lesson) => {
                    const mark = markOf(lesson, uploading);
                    const current = lesson.id === lessonId;
                    return (
                      <li key={lesson.id}>
                        <Link
                          to={text.lessonScreenPath(tree.id, lesson.id)}
                          state={navState}
                          aria-current={current ? 'page' : undefined}
                          onClick={() => {
                            setUnfolded(false);
                          }}
                          className={cn(
                            'flex min-h-9 items-center gap-2 rounded-md py-1.5 pr-2 pl-7 text-sm leading-snug pointer-coarse:min-h-touch',
                            current
                              ? 'bg-primary-soft font-semibold text-heading'
                              : 'text-fg-muted hover:bg-muted hover:text-fg',
                          )}
                        >
                          <span className="min-w-0 flex-1 break-words">{lesson.title}</span>
                          <MarkIcon mark={mark} />
                          <span className="sr-only">{copy.marks[mark]}</span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </li>
            );
          })}
        </ul>
        {/* Solo las marcas que salen arriba */}
        <ul
          aria-label={copy.legendLabel}
          className="m-0 flex shrink-0 list-none flex-wrap gap-x-3 gap-y-1 border-t border-line px-2 pt-2.5 pb-0.5 text-xs text-fg-muted"
        >
          {MARKS.filter((mark) => marks.has(mark)).map((mark) => (
            <li key={mark} className="inline-flex items-center gap-1">
              <MarkIcon mark={mark} />
              {copy.marks[mark]}
            </li>
          ))}
        </ul>
      </div>
    </nav>
  );
}

function MarkIcon({ mark }: { mark: Mark }) {
  const { icon: Icon, tone } = MARK_LOOK[mark];
  return <Icon aria-hidden className={cn('size-3.5 shrink-0', tone)} />;
}
