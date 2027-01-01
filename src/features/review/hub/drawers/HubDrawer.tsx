// Lo que se abre desde los menús de la pantalla en un cajón a la derecha. Se baja al abrir el primero. Las herramientas que
// ya existían, como subir y exportar, van adentro tal cual y sin su marco, porque el cajón ya lo pone
import {
  CalendarClock,
  FileDown,
  FileUp,
  FolderTree,
  Layers,
  Sparkles,
  type LucideIcon,
} from 'lucide-react';
import { useRef, type ReactNode } from 'react';
import type { Deck } from '@/data/schemas/decks';
import { isEditableDeck } from '@/data/schemas/decks';
import { t } from '@/i18n/es-MX';
import { studyHubText } from '@/i18n/lanes/studyHub';
import { CardNestingContext } from '@/ui/components/cardNesting';
import { SideDrawer } from '@/ui/components/side-drawer';
import { AiCardsCard } from '../../../decks/AiCardsCard';
import { DeckOrganizer } from '../../../decks/DeckOrganizer';
import { ExportDecksCard } from '../../../decks/ExportDecksCard';
import { ImportDeckCard } from '../../../decks/ImportDeckCard';
import type { ReadySession } from '../../../shared/RequireSession';
import { OverdueTools } from '../../OverdueTools';
import type { StudyHub } from '../useStudyHub';
import { AddDeckForm } from './AddDeckForm';

const text = studyHubText.drawers;

export type HubDrawerKind =
  | { kind: 'addDeck' }
  | { kind: 'organize'; deck: Deck }
  | { kind: 'import' }
  | { kind: 'export' }
  | { kind: 'ai' }
  | { kind: 'overdue' };

const ICONS: Record<HubDrawerKind['kind'], LucideIcon> = {
  addDeck: Layers,
  organize: FolderTree,
  import: FileUp,
  export: FileDown,
  ai: Sparkles,
  overdue: CalendarClock,
};

export function HubDrawer({
  drawer,
  session,
  hub,
  onClose,
  onDeckCreated,
}: {
  drawer: HubDrawerKind;
  session: ReadySession;
  hub: StudyHub;
  onClose: () => void;
  /** Cierra el cajón y abre el mazo nuevo */
  onDeckCreated: (deck: Deck) => void;
}) {
  // Al crear un mazo el foco pasa a su hoja, que se abre a la vez. Si regresara al botón, se lo quitaría
  const created = useRef(false);
  const own = hub.decks.filter((deck) => isEditableDeck(deck, session.user.id));
  const { title, body, hint } = contentOf();
  return (
    <SideDrawer
      open
      onClose={onClose}
      title={title}
      hint={hint ?? null}
      icon={ICONS[drawer.kind]}
      closeLabel={text.close}
      onCloseAutoFocus={(event, giveBack) => {
        if (created.current) event.preventDefault();
        else giveBack();
      }}
    >
      <CardNestingContext.Provider value={{ title, visit: 1 }}>{body}</CardNestingContext.Provider>
    </SideDrawer>
  );

  function contentOf(): { title: string; body: ReactNode; hint?: string } {
    switch (drawer.kind) {
      case 'addDeck':
        return {
          title: text.addDeck,
          hint: text.addDeckHint,
          body: (
            <AddDeckForm
              session={session}
              decks={own}
              onCancel={onClose}
              onCreated={(deck) => {
                created.current = true;
                onDeckCreated(deck);
              }}
            />
          ),
        };
      case 'organize':
        return {
          title: text.organize(drawer.deck.name),
          body: (
            <DeckOrganizer
              key={drawer.deck.id}
              session={session}
              deck={hub.decks.find((deck) => deck.id === drawer.deck.id) ?? drawer.deck}
              decks={hub.decks}
            />
          ),
        };
      case 'import':
        return { title: studyHubText.menu.import, body: <ImportDeckCard session={session} /> };
      case 'export':
        return {
          title: studyHubText.menu.export,
          body:
            own.length === 0 ? (
              <p className="text-fg-muted">{text.exportEmpty}</p>
            ) : (
              <ExportDecksCard session={session} decks={own} />
            ),
        };
      case 'ai':
        return { title: studyHubText.menu.ai, body: <AiCardsCard session={session} /> };
      case 'overdue':
        return {
          title: t.overdue.title,
          body: (
            <div className="flex flex-col gap-4">
              <OverdueTools session={session} cards={hub.arriving} events={hub.events} />
            </div>
          ),
        };
    }
  }
}
