// Lo que encuentra la búsqueda. Arriba los filtros, después los mazos que se llaman así y las tarjetas. Usa el mismo motor
// y los mismos datos de Buscar tarjetas. Los datos se arman hasta que se busca, porque leen todas las tarjetas. En
// computadora la tarjeta abierta va a la izquierda, debajo de lo de hoy, y en el teléfono sube como hoja
import { Layers } from 'lucide-react';
import {
  useDeferredValue,
  useId,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
  type Ref,
} from 'react';
import type { Deck } from '@/data/schemas/decks';
import { foldText, isDue, searchCards, sortCards, type CardSearchRow } from '@/engines/cardSearch';
import { t } from '@/i18n/es-MX';
import { studyHubText } from '@/i18n/lanes/studyHub';
import { cn } from '@/ui/cn';
import { ActionDock } from '@/ui/components/action-dock';
import { Badge } from '@/ui/components/badge';
import { Button } from '@/ui/components/button';
import { Card } from '@/ui/components/card';
import { SkeletonRows } from '@/ui/components/skeleton';
import { BulkActions, type Notice } from '../../explore/BulkActions';
import { frontOf, shortFront } from '../../explore/rowText';
import {
  clearedView,
  hasActiveFilters,
  queryOf,
  viewKey,
  withKnownDeck,
  type SearchView,
} from '../../explore/searchView';
import { useCardSearchData, type CardSearchData } from '../../explore/useCardSearchData';
import { ROWS_STEP, useLoadMore } from '../../explore/useLoadMore';
import type { ReadySession } from '../../shared/RequireSession';
import { UnsavedChangesAlert } from '../../shared/UnsavedChangesAlert';
import { CardSheet } from './CardSheet';
import { highlightParts, searchTerms } from './highlight';
import { HubSheet } from './HubSheet';
import { SearchFilters } from './SearchFilters';
import { SideColumn } from './SideColumn';

const text = studyHubText.search;

/** En la barra fija del teléfono las acciones van sin su propio recuadro */
const PLAIN_SECTION = '[&>section]:border-0 [&>section]:bg-transparent [&>section]:p-0';

/** Lo que la caja de búsqueda le pide a los resultados con el teclado */
export interface SearchControls {
  openFirst: () => void;
  focusFirst: () => void;
  /** Cierra la tarjeta abierta. Devuelve false si no había ninguna */
  closeOpenCard: () => boolean;
  /** Sale de la búsqueda, y pregunta antes si hay una edición a medias */
  leave: () => void;
}

interface SearchResultsProps {
  session: ReadySession;
  view: SearchView;
  desktop: boolean;
  /** Con un curso activo se edita y se cambian tarjetas. Sin él solo se consultan */
  canEdit: boolean;
  /** Lo de hoy, a la izquierda. Con una tarjeta abierta debajo va más corto */
  aside: (compact: boolean) => ReactNode;
  controls: Ref<SearchControls>;
  onChange: (patch: Partial<SearchView>) => void;
  onOpenDeck: (deck: Deck) => void;
  onClose: () => void;
}

export function SearchResults(props: SearchResultsProps) {
  const data = useCardSearchData(props.session);
  if (!data) {
    return (
      <>
        <div className="hidden lg:block">{props.aside(false)}</div>
        <Card>
          <SkeletonRows label={t.cardSearch.loading} rows={6} />
        </Card>
      </>
    );
  }
  return <Results {...props} data={data} />;
}

function Results({
  session,
  view: asked,
  desktop,
  canEdit,
  aside,
  controls,
  onChange,
  onOpenDeck,
  onClose,
  data,
}: SearchResultsProps & { data: CardSearchData }) {
  const [selected, setSelected] = useState<ReadonlySet<string>>(() => new Set());
  const [openId, setOpenId] = useState<string | null>(null);
  // Con una edición a medias, cerrar la hoja o abrir otra tarjeta pregunta antes
  const [dirty, setDirty] = useState(false);
  const [pending, setPending] = useState<{ run: () => void } | null>(null);
  const [notice, setNotice] = useState<(Notice & { key: string }) | null>(null);
  const [shown, setShown] = useState({ key: '', count: ROWS_STEP });
  const listRef = useRef<HTMLUListElement>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const cardsId = useId();
  const decksId = useId();

  const nowMs = data.now.getTime();
  const view = useMemo(() => withKnownDeck(asked, data.decks), [asked, data.decks]);
  // El texto se aplaza un instante para que la caja responda al teclear aunque haya miles de tarjetas
  const deferredText = useDeferredValue(view.text);
  const applied = useMemo(() => ({ ...view, text: deferredText }), [view, deferredText]);
  const sorted = useMemo(() => sortCards(data.rows, view.sort), [data.rows, view.sort]);
  const result = useMemo(
    () => searchCards(sorted, queryOf(applied, data.decks), nowMs),
    [sorted, applied, data.decks, nowMs],
  );
  const terms = useMemo(() => searchTerms(deferredText), [deferredText]);
  const foundDecks = useMemo(
    () =>
      terms.length === 0
        ? []
        : data.decks.filter((deck) => {
            const name = foldText(deck.name);
            return terms.every((term) => name.includes(term));
          }),
    [data.decks, terms],
  );
  const found = result.rows;
  const key = viewKey(applied);
  const count = shown.key === key ? shown.count : ROWS_STEP;
  const visible = found.slice(0, count);
  const selectedRows = useMemo(
    () => found.filter((row) => selected.has(row.cardId)),
    [found, selected],
  );
  const allSelected = found.length > 0 && selectedRows.length === found.length;
  const openRow = openId === null ? undefined : data.rows.find((row) => row.cardId === openId);

  const loadMore = () => {
    setShown({ key, count: count + ROWS_STEP });
  };
  useLoadMore(sentinelRef, count < found.length, count, loadMore);

  const guard = (run: () => void) => {
    if (dirty) setPending({ run });
    else run();
  };
  const requestCard = (id: string | null) => {
    if (id === openId) return;
    guard(() => {
      setOpenId(id);
    });
  };
  const closeCard = () => {
    const before = openId;
    requestCard(null);
    if (desktop && !dirty && before !== null) {
      listRef.current?.querySelector<HTMLElement>(`[data-card-open="${before}"]`)?.focus();
    }
  };
  const focusRow = (index: number) => {
    listRef.current?.querySelectorAll<HTMLElement>('[data-card-open]')[index]?.focus();
  };
  useImperativeHandle(controls, () => ({
    openFirst: () => {
      const first = found[0];
      if (first) requestCard(first.cardId);
    },
    focusFirst: () => {
      focusRow(0);
    },
    closeOpenCard: () => {
      if (openRow === undefined) return false;
      closeCard();
      return true;
    },
    leave: () => {
      guard(onClose);
    },
  }));
  // Al cambiar la búsqueda, el resultado de la acción anterior ya no dice nada
  const shownNotice = notice?.key === key ? notice : null;

  const onRowsKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const rows = [...(listRef.current?.querySelectorAll<HTMLElement>('[data-card-open]') ?? [])];
    const at = rows.findIndex((row) => row === document.activeElement);
    if (at === -1) return;
    event.preventDefault();
    focusRow(Math.max(0, Math.min(rows.length - 1, at + (event.key === 'ArrowDown' ? 1 : -1))));
  };

  const sheet = openRow ? (
    <HubSheet
      key={openRow.cardId}
      desktop={desktop}
      label={studyHubText.card.label}
      onClose={closeCard}
    >
      <CardSheet
        session={session}
        readOnly={!canEdit}
        row={openRow}
        note={data.noteOf(openRow.noteId)}
        decks={data.decks}
        ownDecks={data.ownDecks}
        faces={data.facesOf(openRow.cardId)}
        nowMs={nowMs}
        onClose={closeCard}
        onDirtyChange={setDirty}
      />
    </HubSheet>
  ) : null;
  const bulk =
    canEdit && selectedRows.length > 0 ? (
      <div className={cn('pointer-coarse:[&_button]:min-h-touch', !desktop && PLAIN_SECTION)}>
        <BulkActions
          session={session}
          selected={selectedRows}
          ownDecks={data.ownDecks}
          onNotice={(next) => {
            setNotice(next === null ? null : { ...next, key });
          }}
          onClear={() => {
            setSelected(new Set());
          }}
        />
      </div>
    ) : null;

  return (
    <>
      {desktop ? (
        <SideColumn>
          {aside(sheet !== null)}
          {sheet}
        </SideColumn>
      ) : null}
      <div className="flex min-w-0 flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <SearchFilters
            view={view}
            decks={data.decks}
            facets={result.facets}
            onChange={onChange}
            onClear={() => {
              onChange({ ...clearedView(view), text: view.text });
            }}
          />
          <Button
            variant="link"
            size="sm"
            className="min-h-touch px-2 pointer-fine:min-h-10"
            onClick={() => {
              guard(onClose);
            }}
          >
            {text.close}
          </Button>
        </div>

        {foundDecks.length > 0 ? (
          <section aria-labelledby={decksId} className="flex flex-col gap-2">
            <h2 id={decksId} className="text-lg font-bold">
              {text.decksFound(foundDecks.length)}
            </h2>
            <ul className="flex flex-wrap gap-2">
              {foundDecks.map((deck) => (
                <li key={deck.id} className="max-w-full">
                  <Button
                    variant="tint"
                    className="max-w-full"
                    aria-label={text.openDeck(deck.name)}
                    onClick={() => {
                      guard(() => {
                        onOpenDeck(deck);
                      });
                    }}
                  >
                    <Layers aria-hidden />
                    <span className="min-w-0 truncate">
                      <Marked text={deck.name} terms={terms} />
                    </span>
                  </Button>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {desktop ? bulk : null}
        <Card aria-labelledby={cardsId} className="flex flex-col gap-2 p-3 sm:p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 px-2">
            <h2 id={cardsId} className="text-lg font-bold">
              <span role="status">{text.cardsFound(found.length)}</span>
            </h2>
            {canEdit && found.length > 0 ? (
              <Button
                variant="link"
                size="sm"
                className="min-h-touch px-1 pointer-fine:min-h-9"
                onClick={() => {
                  setSelected(allSelected ? new Set() : new Set(found.map((row) => row.cardId)));
                }}
              >
                {allSelected ? t.cardSearch.clearSelection : t.cardSearch.selectAll(found.length)}
              </Button>
            ) : null}
          </div>
          <p
            role="status"
            className={cn(
              'px-2 text-sm empty:hidden',
              shownNotice?.failed ? 'text-danger' : 'text-fg-muted',
            )}
          >
            {shownNotice?.text ?? ''}
          </p>
          {found.length === 0 ? (
            <div className="flex flex-col items-start gap-2 px-2 py-3">
              <p className="font-semibold">{text.none}</p>
              <p className="text-fg-muted">{text.noneBody}</p>
              {hasActiveFilters(view) ? (
                <Button
                  variant="secondary"
                  size="sm"
                  className="min-h-touch pointer-fine:min-h-9"
                  onClick={() => {
                    onChange(clearedView(view));
                  }}
                >
                  {t.cardSearch.clear}
                </Button>
              ) : null}
            </div>
          ) : (
            <ul
              ref={listRef}
              aria-label={text.list}
              onKeyDown={onRowsKeyDown}
              className="flex flex-col divide-y divide-line"
            >
              {visible.map((row) => (
                <ResultRow
                  key={row.cardId}
                  row={row}
                  terms={terms}
                  open={row.cardId === openId}
                  nowMs={nowMs}
                  {...(canEdit
                    ? {
                        selection: {
                          checked: selected.has(row.cardId),
                          onToggle: () => {
                            setSelected((current) => {
                              const next = new Set(current);
                              if (!next.delete(row.cardId)) next.add(row.cardId);
                              return next;
                            });
                          },
                        },
                      }
                    : {})}
                  onOpen={() => {
                    requestCard(row.cardId === openId && desktop ? null : row.cardId);
                  }}
                />
              ))}
            </ul>
          )}
          {count < found.length ? (
            <div ref={sentinelRef} className="flex justify-center pt-2">
              <Button
                variant="secondary"
                size="sm"
                className="min-h-touch pointer-fine:min-h-9"
                onClick={loadMore}
              >
                {t.cardSearch.showMore(Math.min(ROWS_STEP, found.length - count))}
              </Button>
            </div>
          ) : null}
        </Card>
        {bulk && !desktop ? <ActionDock>{bulk}</ActionDock> : null}
      </div>
      {desktop ? null : sheet}
      <UnsavedChangesAlert
        open={pending !== null}
        text={t.decks.editor.unsaved}
        onStay={() => {
          setPending(null);
        }}
        onLeave={() => {
          const next = pending;
          setPending(null);
          setDirty(false);
          next?.run();
        }}
      />
    </>
  );
}

function ResultRow({
  row,
  terms,
  open,
  nowMs,
  selection,
  onOpen,
}: {
  row: CardSearchRow;
  terms: readonly string[];
  open: boolean;
  nowMs: number;
  /** Sin ella la tarjeta solo se consulta */
  selection?: { checked: boolean; onToggle: () => void };
  onOpen: () => void;
}) {
  return (
    <li
      className={cn(
        'flex items-start rounded-md transition-colors duration-150',
        open ? 'bg-primary-soft' : 'hover:bg-muted',
      )}
    >
      {selection ? (
        <label className="grid size-touch shrink-0 cursor-pointer place-items-center">
          <input
            type="checkbox"
            className="size-5 accent-[var(--color-primary)]"
            aria-label={t.cardSearch.selectRow(shortFront(row))}
            checked={selection.checked}
            onChange={selection.onToggle}
          />
        </label>
      ) : null}
      <button
        type="button"
        data-card-open={row.cardId}
        aria-pressed={open}
        onClick={onOpen}
        className={cn(
          'flex min-h-touch min-w-0 flex-1 items-start justify-between gap-3 rounded-md py-2.5 pr-3 text-left max-[24rem]:flex-col max-[24rem]:gap-1.5',
          !selection && 'pl-3',
        )}
      >
        <span className="flex min-w-0 flex-col gap-0.5">
          <span className="line-clamp-2 font-semibold break-words">
            <Marked text={frontOf(row)} terms={terms} />
          </span>
          {row.back === '' ? null : (
            <span className="line-clamp-1 text-sm break-words">
              <Marked text={text.answer(row.back)} terms={terms} />
            </span>
          )}
          <span className="line-clamp-2 text-sm break-words text-fg-muted">{row.deckLabel}</span>
        </span>
        <RowBadge row={row} nowMs={nowMs} />
      </button>
    </li>
  );
}

/** Una sola etiqueta por tarjeta, la que más importa. Las demás están en su hoja */
function RowBadge({ row, nowMs }: { row: CardSearchRow; nowMs: number }) {
  const status = t.cardSearch.statusOne;
  if (row.controversy) return <Badge variant="danger">{t.controversy.badge}</Badge>;
  if (row.aiDraft) return <Badge variant="warning">{t.aiCards.draftLabel}</Badge>;
  if (row.suspended) return <Badge variant="warning">{status.suspended}</Badge>;
  if (row.leech) return <Badge variant="danger">{text.leech}</Badge>;
  if (isDue(row, nowMs)) return <Badge variant="info">{t.cardSearch.overdue}</Badge>;
  return <Badge variant="neutral">{status[row.fsrs]}</Badge>;
}

function Marked({ text: value, terms }: { text: string; terms: readonly string[] }) {
  return (
    <>
      {highlightParts(value, terms).map((part, index) =>
        part.match ? (
          <mark key={index} className="rounded-sm bg-warning-soft text-fg">
            {part.text}
          </mark>
        ) : (
          part.text
        ),
      )}
    </>
  );
}
