// Lo que se hace con un mazo, igual en su renglón y en su hoja
import { FileDown, FolderTree, Layers, PencilLine, Plus, Search, Trash2 } from 'lucide-react';
import type { Deck } from '@/data/schemas/decks';
import type { DeckState } from '@/engines/deckState';
import { studyHubText } from '@/i18n/lanes/studyHub';
import { MenuItem, MenuSeparator } from '@/ui/components/menu';
import { DeckStateOptions } from './DeckStateMenu';
import type { HubNode } from './hubModel';

const text = studyHubText.deck;

export interface DeckActions {
  /** focusSheet lleva el foco a la hoja, para quien abre el mazo con el teclado. from es el grupo de donde se abrió */
  open: (node: HubNode, focusSheet: boolean, from?: DeckState) => void;
  review: (node: HubNode) => void;
  studyAll: (node: HubNode) => void;
  /** Abre el editor de tarjetas del mazo */
  edit: (deck: Deck) => void;
  search: (deck: Deck) => void;
  organize: (deck: Deck) => void;
  download: (deck: Deck) => void;
  remove: (node: HubNode) => void;
  /** Mueve el mazo, y los de adentro que están igual, a otro estado */
  changeState: (node: HubNode, from: DeckState, to: DeckState) => void;
}

export function DeckMenuItems({
  node,
  deck,
  canEdit,
  inRow,
  state,
  actions,
}: {
  node: HubNode;
  deck: Deck;
  canEdit: boolean;
  /** En el renglón Estudiar todo no cabe en pantallas medianas y va aquí. Dice desde qué ancho ya se ve allá */
  inRow?: 'xl:hidden' | '2xl:hidden';
  /** El estado del grupo donde va el renglón. Su botón tampoco cabe hasta xl, y mientras se cambia aquí */
  state?: DeckState | undefined;
  actions: DeckActions;
}) {
  const own = canEdit && node.editable;
  return (
    <>
      {inRow && canEdit && node.units.length > 0 && node.active > 0 ? (
        <MenuItem
          className={inRow}
          onSelect={() => {
            actions.studyAll(node);
          }}
        >
          <Layers aria-hidden />
          {studyHubText.decks.studyAll}
        </MenuItem>
      ) : null}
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
      {state && canEdit ? (
        <div role="group" aria-label={studyHubText.states.menu} className="xl:hidden">
          <MenuSeparator />
          <DeckStateOptions
            brief
            state={state}
            onChange={(next) => {
              actions.changeState(node, state, next);
            }}
          />
        </div>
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
