// Los filtros de la búsqueda, los que más se usan a la vista y los demás en Más filtros. Lo que no está aquí, como el tema
// o el tipo de tarjeta, se escribe en la búsqueda con campo:valor
import { CARD_STATES, type CardSearchFacets, type CardSortKey } from '@/engines/cardSearch';
import type { Deck } from '@/data/schemas/decks';
import { t } from '@/i18n/es-MX';
import { studyHubText } from '@/i18n/lanes/studyHub';
import { Button } from '@/ui/components/button';
import { FilterChip, FilterMenuChip } from '@/ui/components/filter-chip';
import { Menu, MenuCheckItem, MenuLabel, MenuSeparator } from '@/ui/components/menu';
import { deckOptions } from '../../explore/filterOptions';
import { activeFilterCount, FIRST_DIRECTION, type SearchView } from '../../explore/searchView';

const text = studyHubText.search;
const SORTS = ['created', 'deck', 'lapses'] as const satisfies readonly CardSortKey[];

/** 44 px con el dedo. Con puntero vuelven a su alto de siempre */
const CHIP = 'min-h-touch pointer-fine:min-h-10';

/** Elegir en un menú de varias opciones no lo cierra */
const keepOpen = (event: Event) => {
  event.preventDefault();
};

export function SearchFilters({
  view,
  decks,
  facets,
  onChange,
  onClear,
}: {
  view: SearchView;
  decks: readonly Deck[];
  facets: CardSearchFacets;
  onChange: (patch: Partial<SearchView>) => void;
  onClear: () => void;
}) {
  const deckName = decks.find((deck) => deck.id === view.deckId)?.name;
  const states = CARD_STATES.filter((state) => view.states.has(state)).map(
    (state) => t.cardSearch.statuses[state],
  );
  const moreActive = view.leech || view.flagged || view.sort.key !== 'created';
  return (
    <div role="group" aria-label={text.filtersLabel} className="flex flex-wrap items-center gap-2">
      <Menu
        align="start"
        trigger={
          <FilterMenuChip className={CHIP} active={deckName !== undefined} expanded={false}>
            {deckName === undefined
              ? t.cardSearch.deck
              : t.cardSearch.chipValue(t.cardSearch.deck, deckName)}
          </FilterMenuChip>
        }
      >
        <MenuCheckItem
          checked={view.deckId === ''}
          onCheckedChange={() => {
            onChange({ deckId: '' });
          }}
        >
          {text.allDecks}
        </MenuCheckItem>
        {deckOptions(decks, facets.decks).map((option) => (
          <MenuCheckItem
            key={option.id}
            checked={option.id === view.deckId}
            onCheckedChange={() => {
              onChange({ deckId: option.id });
            }}
          >
            <span
              className="min-w-0 break-words"
              style={{ paddingInlineStart: `${option.depth * 0.75}rem` }}
            >
              {option.name}
            </span>
            <span className="font-normal text-fg-muted tabular-nums">
              {option.count.toLocaleString('es-MX')}
            </span>
          </MenuCheckItem>
        ))}
      </Menu>
      <Menu
        align="start"
        trigger={
          <FilterMenuChip className={CHIP} active={states.length > 0} expanded={false}>
            {states.length === 0
              ? t.cardSearch.status
              : t.cardSearch.chipValue(t.cardSearch.status, t.cardSearch.someStatuses(states))}
          </FilterMenuChip>
        }
      >
        {CARD_STATES.map((state) => (
          <MenuCheckItem
            key={state}
            checked={view.states.has(state)}
            onSelect={keepOpen}
            onCheckedChange={(on) => {
              const next = new Set(view.states);
              if (on) next.add(state);
              else next.delete(state);
              onChange({ states: next });
            }}
          >
            {t.cardSearch.statuses[state]}
            <span className="font-normal text-fg-muted tabular-nums">
              {facets.states[state].toLocaleString('es-MX')}
            </span>
          </MenuCheckItem>
        ))}
      </Menu>
      <FilterChip
        className={CHIP}
        pressed={view.due}
        count={facets.due.toLocaleString('es-MX')}
        onPressedChange={(due) => {
          onChange({ due });
        }}
      >
        {t.cardSearch.due}
      </FilterChip>
      <Menu
        align="start"
        trigger={
          <FilterMenuChip className={CHIP} active={moreActive} expanded={false}>
            {text.more}
          </FilterMenuChip>
        }
      >
        <MenuCheckItem
          checked={view.leech}
          onSelect={keepOpen}
          onCheckedChange={(leech) => {
            onChange({ leech });
          }}
        >
          {text.leech}
          <span className="font-normal text-fg-muted tabular-nums">
            {facets.leech.toLocaleString('es-MX')}
          </span>
        </MenuCheckItem>
        {facets.flagged > 0 || view.flagged ? (
          <MenuCheckItem
            checked={view.flagged}
            onSelect={keepOpen}
            onCheckedChange={(flagged) => {
              onChange({ flagged });
            }}
          >
            {t.cardSearch.flagged}
          </MenuCheckItem>
        ) : null}
        <MenuSeparator />
        <MenuLabel>{text.sort}</MenuLabel>
        {SORTS.map((key) => (
          <MenuCheckItem
            key={key}
            checked={view.sort.key === key}
            onSelect={keepOpen}
            onCheckedChange={() => {
              onChange({ sort: { key, direction: FIRST_DIRECTION[key] } });
            }}
          >
            {text.sorts[key]}
          </MenuCheckItem>
        ))}
      </Menu>
      {activeFilterCount(view) > 0 ? (
        <Button
          variant="link"
          size="sm"
          className="min-h-touch px-2 pointer-fine:min-h-10"
          onClick={onClear}
        >
          {t.cardSearch.clear}
        </Button>
      ) : null}
    </div>
  );
}
