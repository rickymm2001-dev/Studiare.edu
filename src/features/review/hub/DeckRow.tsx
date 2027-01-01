// Un mazo en la lista. La flecha muestra los mazos de adentro, el nombre abre su hoja y a la derecha va lo que se hace con
// él. Estudiar todo solo cabe en pantallas anchas, y en las demás va en el menú para no quitarle lugar al nombre. En
// computadora las acciones salen al pasar el puntero, al llegar con el teclado o con el mazo elegido, así la lista
// se lee limpia. En el teléfono queda solo Repasar y lo demás vive en la hoja. Con los mazos repartidos por estado, el renglón
// lleva su icono y, en pantallas anchas, el botón que lo cambia. Ese botón va en columna, así que lo que tiene a la derecha
// guarda su lugar aunque en ese renglón no salga, y Estudiar todo pasa a su izquierda
import { ChevronRight, Ellipsis } from 'lucide-react';
import type { DeckState } from '@/engines/deckState';
import { studyHubText } from '@/i18n/lanes/studyHub';
import { cn } from '@/ui/cn';
import { Button } from '@/ui/components/button';
import { Menu } from '@/ui/components/menu';
import { DeckMenuItems, type DeckActions } from './DeckMenuItems';
import { DeckStateIcon, DeckStateMenu } from './DeckStateMenu';
import { statusOf } from './deckStatus';
import type { HubNode } from './hubModel';

const text = studyHubText.decks;

export function DeckRow({
  node,
  child,
  expanded,
  selected,
  canStudy,
  state,
  actions,
  onToggle,
}: {
  node: HubNode;
  /** Va dentro de otro mazo */
  child: boolean;
  expanded: boolean;
  selected: boolean;
  /** Con un curso activo. Sin él los mazos solo se consultan */
  canStudy: boolean;
  /** El estado del grupo donde va. Sin él la lista no está repartida por estado */
  state?: DeckState | undefined;
  actions: DeckActions;
  onToggle: () => void;
}) {
  const { deck } = node;
  const hasChildren = node.children.length > 0;
  const studiable = canStudy && node.units.length > 0 && node.active > 0;
  const inColumn = state !== undefined && canStudy;
  const studyAll = studiable ? (
    <Button
      variant="ghost"
      size="sm"
      className={cn(
        'hidden min-h-touch shrink-0 pointer-fine:min-h-9',
        // Con el botón del estado ya no cabe junto al nombre hasta una pantalla más ancha
        state ? '2xl:inline-flex' : 'xl:inline-flex',
        !selected && HOVER_ONLY,
      )}
      aria-label={text.studyAllOf(node.name)}
      onClick={() => {
        actions.studyAll(node);
      }}
    >
      {text.studyAll}
    </Button>
  ) : null;
  return (
    <div
      className={cn(
        'group/row flex items-center gap-1 rounded-md pr-1 transition-colors duration-150',
        child ? 'min-h-12' : 'min-h-14',
        selected ? 'bg-primary-soft' : 'hover:bg-muted',
      )}
    >
      {hasChildren ? (
        <button
          type="button"
          aria-expanded={expanded}
          aria-label={expanded ? text.collapse(node.name) : text.expand(node.name)}
          onClick={onToggle}
          className="grid h-touch w-touch shrink-0 pointer-fine:w-9 place-items-center rounded-md text-fg-muted hover:text-heading"
        >
          <ChevronRight
            aria-hidden
            className={cn('size-4 transition-transform duration-150', expanded && 'rotate-90')}
          />
        </button>
      ) : (
        <span aria-hidden className="w-touch shrink-0 pointer-fine:w-9" />
      )}
      {/* En el teléfono más angosto el estado ya lo dice el encabezado del grupo, y su lugar hace falta para el nombre */}
      {state ? <DeckStateIcon state={state} className="mr-1 max-[22rem]:hidden" /> : null}
      <button
        type="button"
        // El grupo de mazos sueltos no es un mazo, así que no tiene hoja y solo se abre
        {...(deck ? { 'aria-pressed': selected } : { 'aria-expanded': expanded })}
        data-deck-open={node.id}
        onClick={(event) => {
          // Con el teclado o un lector de pantalla el toque llega sin conteo, y entonces el foco pasa a la hoja
          if (deck) actions.open(node, event.detail === 0, state);
          else onToggle();
        }}
        className="flex min-h-touch min-w-0 flex-1 flex-col justify-center rounded-md py-1.5 text-left"
      >
        <span
          className={cn(
            'line-clamp-2 w-full break-words max-[22rem]:line-clamp-3',
            child ? 'font-medium' : 'font-bold text-heading',
          )}
        >
          {node.name}
        </span>
        <span className="w-full truncate text-sm text-fg-muted tabular-nums">
          {statusOf(node, state)}
          {node.inside > 0 ? `, ${text.inside(node.inside)}` : null}
        </span>
      </button>
      {inColumn ? (
        <>
          {studyAll}
          <DeckStateMenu
            name={node.name}
            state={state}
            quiet={!selected}
            className="hidden shrink-0 xl:inline-flex"
            onChange={(next) => {
              actions.changeState(node, state, next);
            }}
          />
        </>
      ) : null}
      {studiable && node.due > 0 ? (
        <Button
          variant={selected ? 'light' : 'tint'}
          size="sm"
          className={cn('min-h-touch shrink-0 pointer-fine:min-h-9', inColumn && 'xl:w-20 xl:px-0')}
          aria-label={text.reviewOf(node.name)}
          onClick={() => {
            actions.review(node);
          }}
        >
          {text.review}
        </Button>
      ) : inColumn ? (
        <span aria-hidden data-slot="review" className="hidden w-20 shrink-0 xl:block" />
      ) : null}
      {inColumn ? null : studyAll}
      {deck ? (
        <div className={cn('hidden lg:block', !selected && HOVER_ONLY)}>
          <Menu
            trigger={
              <Button variant="ghost" size="icon" aria-label={text.more(node.name)}>
                <Ellipsis aria-hidden />
              </Button>
            }
          >
            <DeckMenuItems
              node={node}
              deck={deck}
              canEdit={canStudy}
              inRow={state ? '2xl:hidden' : 'xl:hidden'}
              state={state}
              actions={actions}
            />
          </Menu>
        </div>
      ) : inColumn ? (
        <span aria-hidden className="hidden w-touch shrink-0 lg:block" />
      ) : null}
    </div>
  );
}

/** Repasar siempre está a la vista. En computadora con puntero lo demás aparece al señalar el renglón, y con el dedo queda fijo */
const HOVER_ONLY =
  'transition-opacity duration-150 lg:[@media(hover:hover)]:opacity-0 lg:group-hover/row:opacity-100! lg:group-focus-within/row:opacity-100! lg:has-data-[state=open]:opacity-100!';
