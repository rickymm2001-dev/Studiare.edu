// Lo que se hace con un mazo, igual en su renglón y en su hoja
import { FileDown, FolderTree, PencilLine, Plus, Search, Trash2 } from 'lucide-react';
import type { Deck } from '@/data/schemas/decks';
import { studyHubText } from '@/i18n/lanes/studyHub';
import { MenuItem, MenuSeparator } from '@/ui/components/menu';
import type { HubNode } from './hubModel';

const text = studyHubText.deck;

export interface DeckActions {
  open: (node: HubNode) => void;
  review: (node: HubNode) => void;
  studyAll: (node: HubNode) => void;
  /** Abre el editor de tarjetas del mazo */
  edit: (deck: Deck) => void;
  search: (deck: Deck) => void;
  organize: (deck: Deck) => void;
  download: (deck: Deck) => void;
  remove: (node: HubNode) => void;
}

export function DeckMenuItems({
  node,
  deck,
  canEdit,
  actions,
}: {
  node: HubNode;
  deck: Deck;
  canEdit: boolean;
  actions: DeckActions;
}) {
  const own = canEdit && node.editable;
  return (
    <>
      {own ? (
        <MenuItem
          onSelect={() => {
            actions.edit(deck);
          }}
        >
          {node.total === 0 ? <Plus aria-hidden /> : <PencilLine aria-hidden />}
          {node.total === 0 ? text.addCard : text.editCards}
        </MenuItem>
      ) : null}
      <MenuItem
        onSelect={() => {
          actions.search(deck);
        }}
      >
        <Search aria-hidden />
        {text.search}
      </MenuItem>
      {own ? (
        <MenuItem
          onSelect={() => {
            actions.organize(deck);
          }}
        >
          <FolderTree aria-hidden />
          {text.organize}
        </MenuItem>
      ) : null}
      {node.editable ? (
        <MenuItem
          onSelect={() => {
            actions.download(deck);
          }}
        >
          <FileDown aria-hidden />
          {text.download}
        </MenuItem>
      ) : null}
      {own ? (
        <>
          <MenuSeparator />
          <MenuItem
            danger
            onSelect={() => {
              actions.remove(node);
            }}
          >
            <Trash2 aria-hidden />
            {text.remove}
          </MenuItem>
        </>
      ) : null}
    </>
  );
}
