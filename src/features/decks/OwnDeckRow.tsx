// Un mazo del alumno de pregrado en un renglón de Tus mazos. Su nombre, su cuenta y Repasar, y lo demás en el menú de tres
// puntos. Lo que el menú abre, las cifras, organizar o confirmar que se elimina, sale debajo del mismo renglón. La cuenta
// incluye las tarjetas de los mazos de adentro, y dice aparte las nuevas porque Repasar cuenta las dos
import {
  ChartColumn,
  Ellipsis,
  FolderTree,
  Layers,
  PencilLine,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { screenPath } from '@/app/screens';
import type { FsrsCardState } from '@/data/schemas/common';
import { isEditableDeck, type Deck } from '@/data/schemas/decks';
import { activeDeckStates, deckStats, suspendedDeckStates } from '@/engines/deckStats';
import type { TopicOutline } from '@/engines/deckTopics';
import { descendantIds, selectionUnitId } from '@/engines/deckTree';
import { deckStatsText } from '@/i18n/deckStats';
import { t } from '@/i18n/es-MX';
import { studyHubText } from '@/i18n/lanes/studyHub';
import { Button } from '@/ui/components/button';
import { Menu, MenuItem, MenuSeparator } from '@/ui/components/menu';
import { reviewPresetState } from '../review/reviewPreset';
import type { ReviewMode } from '../review/selection';
import type { ReadySession } from '../shared/RequireSession';
import { cardEditorPath, searchPathOfDeck } from './deckActionPaths';
import { DeckOrganizer } from './DeckOrganizer';
import { DeckStatsPanel } from './DeckStatsPanel';
import { DeckTopics } from './DeckTopics';
import { DeleteDeckConfirm } from './DeleteDeckConfirm';
import { CONTAINER_DECKS } from './topicPaths';

export interface OwnDeckFigures {
  suspended: ReadonlySet<string>;
  timeZone: string;
  leechLapses: number;
}

type Panel = 'stats' | 'organize' | 'remove';

const PANEL_TITLE: Record<Panel, string> = {
  stats: t.deckStats.title,
  organize: t.decks.organize,
  remove: t.decks.deleteDeck,
};

export function OwnDeckRow({
  session,
  deck,
  depth,
  decks,
  outlines,
  topics,
  cardsByDeck,
  states,
  figures,
  readOnly,
  onRemove,
}: {
  session: ReadySession;
  deck: Deck;
  /** Cuántos mazos lo contienen. Uno de adentro va con sangría */
  depth: number;
  /** Los mazos del alumno */
  decks: readonly Deck[];
  /** Los apuntes que viven en él o en los de adentro */
  outlines: number;
  topics: TopicOutline | undefined;
  cardsByDeck: ReadonlyMap<string, readonly string[]>;
  states: ReadonlyMap<string, FsrsCardState>;
  figures: OwnDeckFigures;
  readOnly: boolean;
  onRemove: () => Promise<void>;
}) {
  const navigate = useNavigate();
  const [panel, setPanel] = useState<Panel | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const menuButton = useRef<HTMLButtonElement>(null);
  /** El menú se cerró por abrir un panel, y el foco va a él en lugar de regresar al botón */
  const opening = useRef(false);
  const { suspended, timeZone, leechLapses } = figures;

  const { active, paused, stats } = useMemo(() => {
    const cardIds = [...descendantIds(decks, deck.id)].flatMap((id) => cardsByDeck.get(id) ?? []);
    const offered = activeDeckStates(cardIds, states, suspended);
    return {
      active: offered,
      paused: suspendedDeckStates(cardIds, states, suspended),
      stats: deckStats({ states: offered, now: new Date(), timeZone }),
    };
  }, [decks, deck.id, cardsByDeck, states, suspended, timeZone]);

  const editable = isEditableDeck(deck, session.user.id) && !readOnly;
  // Repasar elige por mazo de primer nivel. Uno de adentro se repasa con el que lo contiene
  const reviewable =
    !readOnly && active.length > 0 && selectionUnitId(decks, deck.id, CONTAINER_DECKS) === deck.id;
  const empty = active.length + paused.length === 0;

  // Repasar empieza de una vez con las de hoy de este mazo. Estudiarlo completo se elige en Repasar
  const review = (mode: ReviewMode) => {
    void navigate(screenPath('review'), {
      state: reviewPresetState({
        mode,
        unitId: deck.id,
        ...(mode === 'today' ? { start: true } : {}),
      }),
    });
  };
  const open = (next: Panel) => {
    opening.current = true;
    setPanel(next);
  };
  const close = () => {
    setPanel(null);
    menuButton.current?.focus();
  };

  return (
    <li
      className="flex flex-col gap-3 py-2"
      // Más de tres niveles ya no se recorren, para no quitarle lugar al nombre en el teléfono
      style={depth > 0 ? { paddingLeft: `${Math.min(depth, 3) * 1.25}rem` } : undefined}
    >
      <div className="flex min-h-touch items-center gap-2">
        <Layers aria-hidden className="mr-1 size-5 shrink-0 text-fg-muted" />
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="line-clamp-2 font-semibold break-words">{deck.name}</span>
          <span className="text-sm text-fg-muted tabular-nums">
            {empty
              ? t.decks.editor.empty
              : active.length === 0
                ? deckStatsText.allSuspended
                : deckStatsText.status({
                    total: stats.total,
                    due: stats.dueToday,
                    fresh: stats.fresh,
                  })}
          </span>
        </div>
        {reviewable && stats.dueToday + stats.fresh > 0 ? (
          <Button
            variant="tint"
            size="sm"
            className="shrink-0 pointer-coarse:min-h-touch"
            aria-label={studyHubText.decks.reviewOf(deck.name)}
            onClick={() => {
              review('today');
            }}
          >
            {studyHubText.decks.review}
          </Button>
        ) : null}
        <Menu
          onCloseAutoFocus={(event) => {
            if (!opening.current) return;
            opening.current = false;
            event.preventDefault();
            panelRef.current?.focus();
          }}
          trigger={
            <Button
              ref={menuButton}
              variant="ghost"
              size="icon"
              className="-mr-2 shrink-0 text-fg-muted"
              aria-label={studyHubText.decks.more(deck.name)}
            >
              <Ellipsis aria-hidden />
            </Button>
          }
        >
          {reviewable ? (
            <MenuItem
              onSelect={() => {
                review('topic');
              }}
            >
              <Layers aria-hidden />
              {deckStatsText.actions.topic}
            </MenuItem>
          ) : null}
          {editable ? (
            <MenuItem asChild>
              <Link to={cardEditorPath(deck.id)}>
                {empty ? <Plus aria-hidden /> : <PencilLine aria-hidden />}
                {empty ? studyHubText.deck.addCard : t.decks.editCards}
              </Link>
            </MenuItem>
          ) : null}
          <MenuItem asChild>
            <Link to={searchPathOfDeck(deck.id)}>
              <Search aria-hidden />
              {deckStatsText.actions.search}
            </Link>
          </MenuItem>
          {empty ? null : (
            <MenuItem
              onSelect={() => {
                open('stats');
              }}
            >
              <ChartColumn aria-hidden />
              {t.deckStats.title}
            </MenuItem>
          )}
          {editable ? (
            <>
              <MenuItem
                onSelect={() => {
                  open('organize');
                }}
              >
                <FolderTree aria-hidden />
                {t.decks.organize}
              </MenuItem>
              <MenuSeparator />
              <MenuItem
                danger
                onSelect={() => {
                  open('remove');
                }}
              >
                <Trash2 aria-hidden />
                {t.decks.deleteDeck}
              </MenuItem>
            </>
          ) : null}
        </Menu>
      </div>
      {panel ? (
        <div
          ref={panelRef}
          tabIndex={-1}
          role="group"
          aria-label={`${PANEL_TITLE[panel]}. ${deck.name}`}
          className="flex flex-col gap-3 pb-2 outline-none sm:pl-8"
        >
          {panel === 'remove' ? (
            <DeleteDeckConfirm
              name={deck.name}
              outlines={outlines}
              onConfirm={() => {
                void onRemove();
              }}
              onCancel={close}
            />
          ) : (
            <>
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-base font-bold">{PANEL_TITLE[panel]}</h3>
                <Button
                  variant="ghost"
                  size="icon"
                  className="-mr-2 text-fg-muted"
                  aria-label={t.decks.editor.close}
                  onClick={close}
                >
                  <X aria-hidden />
                </Button>
              </div>
              {panel === 'organize' ? (
                <DeckOrganizer session={session} deck={deck} decks={decks} />
              ) : (
                <>
                  <DeckStatsPanel
                    bare
                    states={active}
                    suspendedStates={paused}
                    timeZone={timeZone}
                    leechLapses={leechLapses}
                    leechHref={searchPathOfDeck(deck.id, { leechesOnly: true })}
                  />
                  <DeckTopics deckName={deck.name} outline={topics} />
                </>
              )}
            </>
          )}
        </div>
      ) : null}
    </li>
  );
}
