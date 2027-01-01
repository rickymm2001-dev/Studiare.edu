// La hoja de un mazo. Lo que toca hoy, lo que lleva visto y qué hacer con él. Las estadísticas y los temas van plegados
import { Ellipsis, Plus, X } from 'lucide-react';
import { useMemo } from 'react';
import { screenPath } from '@/app/screens';
import { activeDeckStates, suspendedDeckStates } from '@/engines/deckStats';
import { descendantIds, deckPath } from '@/engines/deckTree';
import { t } from '@/i18n/es-MX';
import { studyHubText } from '@/i18n/lanes/studyHub';
import { Button } from '@/ui/components/button';
import { Menu } from '@/ui/components/menu';
import { ProgressBar } from '@/ui/components/progress-bar';
import { DeckStatsPanel } from '../../decks/DeckStatsPanel';
import { DeckTopics } from '../../decks/DeckTopics';
import type { Deck } from '@/data/schemas/decks';
import { DeckMenuItems, type DeckActions } from './DeckMenuItems';
import type { HubNode } from './hubModel';
import { SEARCH_PARAM } from './hubSearch';
import type { StudyHub } from './useStudyHub';

const text = studyHubText.deck;
const row = studyHubText.decks;

export function DeckSheet({
  hub,
  node,
  deck,
  timeZone,
  canStudy,
  actions,
  onClose,
}: {
  hub: StudyHub;
  node: HubNode;
  deck: Deck;
  timeZone: string;
  canStudy: boolean;
  actions: DeckActions;
  onClose: () => void;
}) {
  const { decks, owned, states, suspended } = hub;
  const figures = useMemo(() => {
    const inside = descendantIds(decks, deck.id);
    const cardIds = owned.filter((card) => inside.has(card.deckId)).map((card) => card.id);
    return {
      states: activeDeckStates(cardIds, states, suspended),
      suspendedStates: suspendedDeckStates(cardIds, states, suspended),
    };
  }, [decks, owned, states, suspended, deck.id]);
  const above = deckPath(decks, deck.id).slice(0, -1);
  const leechHref = `${screenPath('review')}?${new URLSearchParams({
    [SEARCH_PARAM]: '1',
    estado: 'sanguijuelas',
    mazo: deck.id,
  }).toString()}`;
  const reviewable = canStudy && node.units.length > 0;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 flex-col gap-0.5">
          <h2 className="text-xl leading-snug font-bold break-words text-heading">{node.name}</h2>
          {above.length > 0 ? (
            <p className="text-sm break-words text-fg-muted">{t.decks.inside(above.join(' › '))}</p>
          ) : null}
        </div>
        <Button
          variant="ghost"
          size="icon"
          className="-mt-2 -mr-2 shrink-0"
          aria-label={text.close}
          onClick={onClose}
        >
          <X aria-hidden />
        </Button>
      </div>

      {node.total === 0 ? (
        <p className="text-fg-muted">{row.none}</p>
      ) : (
        <div className="flex flex-col gap-2">
          <p className="font-semibold tabular-nums">
            {node.due > 0
              ? text.due(node.due, node.total)
              : node.fresh > 0
                ? row.waiting(node.fresh)
                : row.clear(node.total)}
          </p>
          <ProgressBar
            className="h-2"
            value={node.seen}
            max={node.total}
            label={text.seen(node.seen, node.total)}
          />
          <p className="text-sm text-fg-muted tabular-nums">{text.seen(node.seen, node.total)}</p>
        </div>
      )}

      {reviewable && node.active > 0 ? (
        <div className="flex flex-wrap gap-2">
          {node.due > 0 ? (
            <Button
              className="grow"
              onClick={() => {
                actions.review(node);
              }}
            >
              {row.review}
            </Button>
          ) : null}
          <Button
            variant={node.due > 0 ? 'tint' : 'primary'}
            className="grow"
            onClick={() => {
              actions.studyAll(node);
            }}
          >
            {row.studyAll}
          </Button>
        </div>
      ) : null}
      {canStudy && node.reviewedWith && node.active > 0 ? (
        <p className="text-sm text-fg-muted">{text.within(node.reviewedWith.name)}</p>
      ) : null}

      {node.total > 0 ? (
        <DeckStatsPanel
          withSummary={false}
          states={figures.states}
          suspendedStates={figures.suspendedStates}
          timeZone={timeZone}
          leechLapses={hub.leechLapses}
          leechHref={leechHref}
        />
      ) : null}
      <DeckTopics deckName={node.name} outline={hub.topics.get(deck.id)} />

      <div className="flex items-center justify-between gap-2">
        {canStudy && node.editable ? (
          <Button
            // En un mazo vacío, como el que se acaba de crear, es lo único que toca hacer
            variant={node.total === 0 ? 'primary' : 'secondary'}
            onClick={() => {
              actions.edit(deck);
            }}
          >
            <Plus aria-hidden />
            {text.addCard}
          </Button>
        ) : (
          <span />
        )}
        <Menu
          trigger={
            <Button variant="ghost" size="icon" aria-label={row.more(node.name)}>
              <Ellipsis aria-hidden />
            </Button>
          }
        >
          <DeckMenuItems node={node} deck={deck} canEdit={canStudy} actions={actions} />
        </Menu>
      </div>
    </div>
  );
}
