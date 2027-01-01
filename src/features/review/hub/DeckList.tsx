// Todos los mazos en una sola lista, cada uno con los de adentro. Los de primer nivel empiezan abiertos y los demás se
// abren con su flecha, o solos cuando se abre un mazo de adentro. Con el estado de los mazos prendido va repartida en grupos,
// con un filtro arriba para ver uno solo
import { Info, Plus } from 'lucide-react';
import { useId, type ReactNode, type Ref } from 'react';
import { DECK_STATES, type DeckState } from '@/engines/deckState';
import { studyHubText } from '@/i18n/lanes/studyHub';
import { cn } from '@/ui/cn';
import { Button } from '@/ui/components/button';
import { Card } from '@/ui/components/card';
import { Bubble } from '@/ui/components/menu';
import { edgeFade } from '@/ui/components/scrollEdges';
import { SegmentedControl } from '@/ui/components/segmented';
import type { DeckActions } from './DeckMenuItems';
import { DeckRow } from './DeckRow';
import { DeckStateIcon } from './DeckStateMenu';
import { rowKey, type HubNode, type StateGroup } from './hubModel';

const text = studyHubText.decks;
const states = studyHubText.states;

export type StateFilter = DeckState | 'all';

/** El filtro va en un solo renglón. Si no cabe se recorre de lado, también en una ventana angosta de computadora */
const FILTER_BAR = cn(
  edgeFade,
  'relative flex-nowrap overflow-x-auto scroll-px-7 [scrollbar-width:none] [&>*]:shrink-0',
);

export function DeckList({
  tree,
  groups,
  filter,
  onFilter,
  listRef,
  toggled,
  onToggle,
  selectedId,
  selectedState,
  canStudy,
  actions,
  onAddCard,
  onAddDeck,
}: {
  tree: readonly HubNode[];
  /** Los mismos mazos por estado. null mientras no se puedan cambiar, y entonces es una sola lista */
  groups: readonly StateGroup[] | null;
  filter: StateFilter;
  onFilter: (filter: StateFilter) => void;
  listRef: Ref<HTMLDivElement>;
  /** Los que ya no están como empiezan, abiertos o cerrados, por renglón (rowKey) */
  toggled: ReadonlyMap<string, boolean>;
  onToggle: (row: string, expanded: boolean) => void;
  selectedId: string | null;
  /** En qué grupo está el renglón elegido. null si la lista no va por grupos */
  selectedState: DeckState | null;
  canStudy: boolean;
  actions: DeckActions;
  onAddCard: () => void;
  onAddDeck: () => void;
}) {
  const titleId = useId();

  const renderNodes = (nodes: readonly HubNode[], depth: number, state?: DeckState) =>
    nodes.map((node) => {
      const row = rowKey(node.id, state);
      const expanded = toggled.get(row) ?? depth === 0;
      return (
        <li key={node.id}>
          <DeckRow
            node={node}
            child={depth > 0}
            expanded={expanded}
            selected={node.id === selectedId && (state ?? null) === selectedState}
            canStudy={canStudy}
            state={state}
            actions={actions}
            onToggle={() => {
              onToggle(row, !expanded);
            }}
          />
          {expanded && node.children.length > 0 ? (
            <ul className="ml-[1.125rem] border-l border-line pl-1">
              {renderNodes(node.children, depth + 1, state)}
            </ul>
          ) : null}
        </li>
      );
    });

  const shown = groups?.filter((group) => filter === 'all' || group.state === filter) ?? [];

  return (
    <Card aria-labelledby={titleId} className="p-3 sm:p-4">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 px-2">
        <h2 id={titleId} className="text-lg font-bold">
          {text.title}
        </h2>
        {canStudy ? (
          <div className="flex gap-1">
            <AddButton label={text.addCardLabel} onClick={onAddCard}>
              {text.addCard}
            </AddButton>
            <AddButton label={text.addDeckLabel} onClick={onAddDeck}>
              {text.addDeck}
            </AddButton>
          </div>
        ) : null}
      </div>
      {tree.length === 0 ? (
        <p className="px-2 py-3 text-fg-muted">{text.empty}</p>
      ) : groups === null ? (
        <div ref={listRef}>
          <ul className="flex flex-col gap-0.5">{renderNodes(tree, 0)}</ul>
        </div>
      ) : (
        <>
          <SegmentedControl<StateFilter>
            label={states.filter}
            value={filter}
            onChange={onFilter}
            className={FILTER_BAR}
            itemClassName="min-h-touch gap-1.5 px-3 pointer-fine:min-h-9"
            options={[
              { value: 'all', label: states.all },
              ...DECK_STATES.map((state) => ({
                value: state,
                label: (
                  <>
                    <DeckStateIcon state={state} />
                    {states.plurals[state]}
                  </>
                ),
              })),
            ]}
          />
          {/* Al mover el último mazo que se veía, el foco se queda aquí y no se pierde */}
          <div ref={listRef} tabIndex={-1} className="mt-3 flex flex-col gap-3 outline-none">
            {shown.length === 0 && filter !== 'all' ? (
              <div className="px-2 py-3">
                <p className="font-semibold">{states.none[filter]}</p>
                <p className="text-fg-muted">{states.meaning[filter]}</p>
                {canStudy ? <p className="text-fg-muted">{states.noneHint}</p> : null}
              </div>
            ) : (
              shown.map((group) => (
                <StateSection key={group.state} state={group.state}>
                  {renderNodes(group.nodes, 0, group.state)}
                </StateSection>
              ))
            )}
          </div>
        </>
      )}
    </Card>
  );
}

/** Los mazos de un estado, con su nombre y qué quiere decir */
function StateSection({ state, children }: { state: DeckState; children: ReactNode }) {
  const headingId = useId();
  const name = states.names[state];
  return (
    <section aria-labelledby={headingId} data-deck-state={state}>
      <div className="mb-1 flex min-h-9 items-center gap-2 rounded-md bg-muted pl-3">
        <DeckStateIcon state={state} />
        <h3 id={headingId} className="text-base font-bold text-heading">
          {name}
        </h3>
        <Bubble
          align="start"
          label={states.help(name)}
          className="w-auto max-w-[min(18rem,calc(100vw-1rem))] p-3"
          trigger={
            <Button
              variant="ghost"
              size="icon"
              aria-label={states.help(name)}
              className="text-fg-muted pointer-fine:size-9 [&_svg]:size-4"
            >
              <Info aria-hidden />
            </Button>
          }
        >
          <p>{states.meaning[state]}</p>
        </Bubble>
      </div>
      <ul className="flex flex-col gap-0.5">{children}</ul>
    </section>
  );
}

function AddButton({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: string;
}) {
  return (
    <Button
      variant="ghost"
      size="sm"
      className="min-h-touch px-3 text-primary-ink pointer-fine:min-h-9"
      aria-label={label}
      onClick={onClick}
    >
      <Plus aria-hidden />
      {children}
    </Button>
  );
}
