// Todos los mazos en una sola lista, cada uno con los de adentro. Los de primer nivel empiezan abiertos y los demás se
// abren con su flecha, o solos cuando se abre un mazo de adentro
import { Plus } from 'lucide-react';
import { useId, type Ref } from 'react';
import { studyHubText } from '@/i18n/lanes/studyHub';
import { Button } from '@/ui/components/button';
import { Card } from '@/ui/components/card';
import type { DeckActions } from './DeckMenuItems';
import { DeckRow } from './DeckRow';
import type { HubNode } from './hubModel';

const text = studyHubText.decks;

export function DeckList({
  tree,
  listRef,
  toggled,
  onToggle,
  selectedId,
  canStudy,
  actions,
  onAddCard,
  onAddDeck,
}: {
  tree: readonly HubNode[];
  listRef: Ref<HTMLDivElement>;
  /** Los que ya no están como empiezan, abiertos o cerrados */
  toggled: ReadonlyMap<string, boolean>;
  onToggle: (id: string, expanded: boolean) => void;
  selectedId: string | null;
  canStudy: boolean;
  actions: DeckActions;
  onAddCard: () => void;
  onAddDeck: () => void;
}) {
  const titleId = useId();

  const renderNodes = (nodes: readonly HubNode[], depth: number) =>
    nodes.map((node) => {
      const expanded = toggled.get(node.id) ?? depth === 0;
      return (
        <li key={node.id}>
          <DeckRow
            node={node}
            child={depth > 0}
            expanded={expanded}
            selected={node.id === selectedId}
            canStudy={canStudy}
            actions={actions}
            onToggle={() => {
              onToggle(node.id, !expanded);
            }}
          />
          {expanded && node.children.length > 0 ? (
            <ul className="ml-[1.125rem] border-l border-line pl-1">
              {renderNodes(node.children, depth + 1)}
            </ul>
          ) : null}
        </li>
      );
    });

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
      ) : (
        <div ref={listRef}>
          <ul className="flex flex-col gap-0.5">{renderNodes(tree, 0)}</ul>
        </div>
      )}
    </Card>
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
