// Repasar y Mazos en una sola pantalla, detrás de la bandera studyHub y solo en pregrado. A la izquierda lo de hoy y,
// debajo, la hoja del mazo o de la tarjeta que se abrió. A la derecha los mazos o lo que encuentra la búsqueda. Sin un curso activo
// los mazos se consultan y se exportan, y no se repasa ni se crea, igual que en Mazos. Las pantallas de antes siguen
// intactas para el ENARM y para cuando la bandera está apagada
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router';
import { ScreenHeader } from '@/app/layout/ScreenHeader';
import { useDataApi } from '@/data/context';
import type { Deck } from '@/data/schemas/decks';
import { changeDeckState } from '@/data/usecases/deckState';
import { exportDecksCsv } from '@/data/usecases/exportDecks';
import type { DeckState } from '@/engines/deckState';
import { t } from '@/i18n/es-MX';
import { shellNavText } from '@/i18n/lanes/shellNav';
import { studyHubText } from '@/i18n/lanes/studyHub';
import { ActionDock } from '@/ui/components/action-dock';
import { Card } from '@/ui/components/card';
import { SkeletonRows } from '@/ui/components/skeleton';
import { showToast } from '@/ui/components/toastStore';
import { DESKTOP_QUERY, useMediaQuery } from '@/ui/hooks/use-media-query';
import type { SearchView } from '../../explore/searchView';
import { FeatureGate } from '../../shared/FeatureGate';
import { RequireSession, type ReadySession } from '../../shared/RequireSession';
import { ToolsModeNotice } from '../../shared/ToolsGate';
import { useShortcuts } from '../../shared/useShortcuts';
import { useToolsMode } from '../../shared/useToolsMode';
import type { UseToolsAccessOptions } from '../../shared/useToolsAccess';
import { presetFromRouteState, useStartRequest } from '../reviewPreset';
import type { ReviewSource } from '../reviewContent';
import { useStudySource } from '../session/studyQueue';
import { useReviewSettingsPanel } from '../settings/panelParam';
import { DeckList, type StateFilter } from './DeckList';
import type { DeckActions } from './DeckMenuItems';
import { DeckSheet } from './DeckSheet';
import { downloadCsv } from './downloadCsv';
import type { HubDrawerKind } from './drawers/HubDrawer';
import {
  ancestorIds,
  decksToMove,
  findNode,
  flatNodes,
  rowKey,
  stateIn,
  unfolded,
  type HubNode,
} from './hubModel';
import { HubSheet } from './HubSheet';
import { HubMenu, HubSearchBox, HubTabs } from './HubToolbar';
import { SearchResults, type SearchControls } from './SearchResults';
import { SideColumn } from './SideColumn';
import { StartActions, TodayColumn } from './TodayColumn';
import { useHubSearch } from './useHubSearch';
import { useStudyHub } from './useStudyHub';

const text = studyHubText;

// Lo que se abre con un toque se baja al abrirlo
const HubDrawer = lazy(() =>
  import('./drawers/HubDrawer').then((module) => ({ default: module.HubDrawer })),
);
const HubSettings = lazy(() =>
  import('./drawers/HubSettings').then((module) => ({ default: module.HubSettings })),
);
const DeleteDeckDialog = lazy(() =>
  import('./drawers/DeleteDeckDialog').then((module) => ({ default: module.DeleteDeckDialog })),
);

/** Lo de hoy a la izquierda y los mazos a la derecha. En el teléfono, uno debajo del otro */
const GRID =
  'grid grid-cols-1 items-start gap-5 lg:grid-cols-[19.5rem_minmax(0,1fr)] xl:grid-cols-[21.25rem_minmax(0,1fr)]';

export function StudyHubScreen({
  access,
}: {
  /** Cómo se pregunta por el curso activo. Cambia solo en pruebas */
  access?: UseToolsAccessOptions;
} = {}) {
  return (
    <RequireSession screen="review">
      {(session) => <HubLoader session={session} {...(access !== undefined ? { access } : {})} />}
    </RequireSession>
  );
}

function HubLoader({ session, access }: { session: ReadySession; access?: UseToolsAccessOptions }) {
  const source = useStudySource(session);
  return (
    <>
      <ScreenHeader title={t.screens.review.title} />
      {source === undefined ? (
        <>
          <HubTabs />
          <div className={GRID}>
            <Card>
              <SkeletonRows label={text.loading} rows={4} />
            </Card>
            <Card aria-hidden className="hidden lg:block">
              <SkeletonRows label="" rows={6} />
            </Card>
          </div>
        </>
      ) : (
        <Hub session={session} source={source} {...(access !== undefined ? { access } : {})} />
      )}
    </>
  );
}

function Hub({
  session,
  source,
  access,
}: {
  session: ReadySession;
  source: ReviewSource;
  access?: UseToolsAccessOptions;
}) {
  const api = useDataApi();
  const navigate = useNavigate();
  const hub = useStudyHub(session, source);
  const tools = useToolsMode(session.user.id, access);
  const canStudy = tools.mode === 'open';
  const desktop = useMediaQuery(DESKTOP_QUERY);
  const settings = useReviewSettingsPanel();
  const search = useHubSearch();
  const location = useLocation();
  // Practicar un apunte, o repasar las tarjetas de una clase o de un cuestionario, llega aquí con su mazo pedido. Se abre
  // su hoja, con los mazos que lo contienen desplegados
  const [asked] = useState(() => {
    const unitId = presetFromRouteState(location.state)?.unitId;
    return unitId && findNode(hub.tree, unitId)?.deck ? unitId : null;
  });
  // El botón que ya dijo qué y cuánto empieza sin pasar por aquí. Sin tarjetas por repasar se queda en esta pantalla
  const request = useStartRequest();
  const [direct] = useState(() => {
    if (request === null) return null;
    if (request.unitId === null) {
      return hub.today.total > 0 ? hub.sessionOf(request.mode) : null;
    }
    const node = findNode(hub.tree, request.unitId);
    // Estudiarlo completo trae todas sus tarjetas, aunque hoy no le toque ninguna
    const waiting = request.mode === 'topic' ? node?.active : node?.due;
    return node && node.units.length > 0 && waiting
      ? hub.sessionOf(request.mode, node.units)
      : null;
  });
  /** El mazo abierto y el grupo desde donde se abrió. Un curso con clases en varios estados sale en cada uno */
  const [opened, setOpened] = useState<{ id: string; from: DeckState | null } | null>(
    asked === null ? null : { id: asked, from: null },
  );
  const selectedId = opened?.id ?? null;
  const [toggled, setToggled] = useState<ReadonlyMap<string, boolean>>(() =>
    unfolded(new Map(), asked === null ? [] : ancestorIds(hub.tree, asked)),
  );
  const [focusSheet, setFocusSheet] = useState(false);
  const [filter, setFilter] = useState<StateFilter>('all');
  const listRef = useRef<HTMLDivElement>(null);
  const [drawer, setDrawer] = useState<HubDrawerKind | null>(null);
  const [removing, setRemoving] = useState<HubNode | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const controls = useRef<SearchControls>(null);

  const selected = useMemo(
    () => (selectedId === null ? null : findNode(hub.tree, selectedId)),
    [hub.tree, selectedId],
  );
  /** El grupo del renglón elegido. Si ya no tiene nada en el grupo desde donde se abrió, el que tenga ahora */
  const selectedState =
    hub.groups && selected && opened
      ? stateIn(selected, (deckId) => hub.deckStates.get(deckId) ?? 'active', opened.from).state
      : null;
  const closeSheet = () => {
    setOpened(null);
  };
  const rowOf = (id: string, state: DeckState | null = selectedState) => {
    const row = `[data-deck-open="${id}"]`;
    const find = (selector: string) => listRef.current?.querySelector<HTMLElement>(selector);
    return (state ? find(`[data-deck-state="${state}"] ${row}`) : null) ?? find(row) ?? null;
  };
  /** Cerrarla con la X o con Escape regresa el foco a su renglón. En el teléfono lo regresa la hoja */
  const dismissSheet = () => {
    if (desktop && selectedId !== null) rowOf(selectedId)?.focus();
    closeSheet();
  };
  const selectDeck = (id: string, withFocus: boolean, from: DeckState | null = null) => {
    setToggled((current) => unfolded(current, ancestorIds(hub.tree, id), from));
    setFocusSheet(withFocus);
    setOpened({ id, from });
  };
  /** El mazo nuevo se abre de una vez, con Agregar tarjeta a la vista. Su hoja sale en cuanto llega a la lista */
  const openNewDeck = (deck: Deck) => {
    setDrawer(null);
    search.close();
    setFilter('all');
    selectDeck(deck.id, true);
    const { parentId } = deck;
    if (!parentId) return;
    setToggled((current) => unfolded(current, [...ancestorIds(hub.tree, parentId), parentId]));
  };
  const closeSearch = () => {
    search.close();
    // El botón que cerró la búsqueda ya no está. En el teléfono enfocar la caja abriría el teclado
    if (desktop) inputRef.current?.focus();
  };
  const openSearch = (patch: Partial<SearchView> = {}) => {
    closeSheet();
    search.openWith(patch);
  };
  /** Los resultados preguntan antes si hay una tarjeta a medio editar */
  const leaveSearch = () => {
    if (controls.current) controls.current.leave();
    else closeSearch();
  };
  useShortcuts(
    {
      escape: () => {
        if (!search.open) dismissSheet();
        else if (controls.current?.closeOpenCard() !== true) leaveSearch();
      },
    },
    desktop && (selected !== null || search.open),
  );

  const download = async (deck: Deck) => {
    try {
      const file = await exportDecksCsv(api, session.user, deck.id);
      if (file.notes === 0) {
        showToast({ text: text.deck.downloadEmpty });
        return;
      }
      downloadCsv(file.fileName, file.content);
      showToast({ text: text.deck.downloaded(file.notes) });
    } catch {
      showToast({ text: text.deck.downloadError });
    }
  };
  // El renglón que se acaba de mover ya no está donde estaba, y con él se va el foco. Regresa al mismo mazo en su grupo nuevo
  const movedRow = useRef<{ id: string; state: DeckState; byKeyboard: boolean } | null>(null);
  useEffect(() => {
    const moved = movedRow.current;
    if (moved === null) return;
    movedRow.current = null;
    const active = document.activeElement;
    if (active !== null && active !== document.body) return;
    const row = listRef.current?.querySelector<HTMLElement>(
      `[data-deck-state="${moved.state}"] [data-deck-open="${moved.id}"]`,
    );
    // Con el mouse la lista no se recorre sola hasta donde quedó
    (row ?? listRef.current)?.focus({ preventScroll: !moved.byKeyboard });
  }, [hub.groups]);
  const changeState = async (node: HubNode, from: DeckState, to: DeckState) => {
    const names = text.states.names;
    const ids = decksToMove(hub.decks, node, from, hub.deckStates);
    const save = async (was: DeckState, state: DeckState, done: () => void) => {
      const byKeyboard = document.activeElement?.matches(':focus-visible') ?? false;
      movedRow.current = { id: node.id, state, byKeyboard };
      // En su grupo nuevo queda a la vista y tan abierto como estaba
      setToggled((current) => {
        const next = unfolded(current, ancestorIds(hub.tree, node.id), state);
        for (const { id } of flatNodes([node])) {
          const open = current.get(rowKey(id, was));
          const row = rowKey(id, state);
          if (open !== undefined && !current.has(row)) next.set(row, open);
        }
        return next;
      });
      try {
        await changeDeckState(api, session.user, ids, state);
        // La hoja sigue al renglón que se movió. Si está abierta desde otro grupo del mismo curso, ahí se queda
        setOpened((current) =>
          current?.id === node.id && (current.from ?? was) === was
            ? { id: node.id, from: state }
            : current,
        );
        done();
      } catch {
        movedRow.current = null;
        showToast({ text: text.states.failed });
      }
    };
    await save(from, to, () => {
      showToast({
        text: text.states.moved(node.name, names[to]),
        action: {
          label: text.states.undo,
          onSelect: () => {
            void save(to, from, () => {
              showToast({ text: text.states.undone(node.name, names[from]) });
            });
          },
        },
      });
    });
  };
  /** El editor va en su propia pantalla. Sin un mazo elegido, ahí se elige o se crea el primero */
  const openEditor = (deck?: Deck | null) => {
    const query = deck ? `?${new URLSearchParams({ mazo: deck.id }).toString()}` : '';
    void navigate(`${shellNavText.paths.cardEditor}${query}`);
  };
  const actions: DeckActions = {
    open: (node, withFocus, from) => {
      // El mismo curso en otro grupo no se cierra, pasa a ese grupo
      if (node.id === selectedId && (from ?? null) === selectedState) closeSheet();
      else selectDeck(node.id, withFocus, from);
    },
    review: (node) => {
      hub.startNode('today', node);
    },
    studyAll: (node) => {
      hub.startNode('topic', node);
    },
    edit: openEditor,
    search: (deck) => {
      openSearch({ deckId: deck.id });
    },
    organize: (deck) => {
      setDrawer({ kind: 'organize', deck });
    },
    download: (deck) => {
      void download(deck);
    },
    remove: setRemoving,
    changeState: (node, from, to) => {
      void changeState(node, from, to);
    },
  };

  const openOverdue = () => {
    setDrawer({ kind: 'overdue' });
  };

  // Ocupa el lugar de esta entrada del historial, y Atrás regresa a donde estaba el botón
  if (direct !== null && canStudy) {
    return <Navigate to={shellNavText.paths.reviewSession} replace state={direct} />;
  }

  const today = (compact: boolean) =>
    tools.mode === 'unknown' ? (
      tools.failed ? (
        <ToolsModeNotice tool="mazos" state={tools} />
      ) : (
        <Card>
          <SkeletonRows label={t.lanes.content.toolsLock.checking} rows={4} />
        </Card>
      )
    ) : (
      <TodayColumn
        hub={hub}
        userId={session.user.id}
        locked={!canStudy}
        showStart={desktop}
        compact={compact}
        onAddDeck={() => {
          setDrawer({ kind: 'addDeck' });
        }}
        onOverdue={openOverdue}
        onHard={() => {
          openSearch({ leech: true });
        }}
        onSuspended={() => {
          openSearch({ states: new Set(['suspended']) });
        }}
      />
    );
  // Buscando manda la búsqueda. La hoja del mazo vuelve al cerrarla
  const sheet =
    !search.open && selected?.deck ? (
      <HubSheet
        key={selected.id}
        desktop={desktop}
        label={text.deck.label(selected.name)}
        focusOnOpen={focusSheet}
        returnTo={() => rowOf(selected.id)}
        onClose={dismissSheet}
      >
        <DeckSheet
          hub={hub}
          node={selected}
          deck={selected.deck}
          from={selectedState}
          timeZone={session.user.timeZone}
          canStudy={canStudy}
          actions={actions}
          onClose={dismissSheet}
        />
      </HubSheet>
    ) : null;

  return (
    <>
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
        <HubTabs />
        <div className="flex min-w-0 flex-1 items-center gap-1">
          <HubSearchBox
            value={search.view.text}
            open={search.open}
            inputRef={inputRef}
            onChange={(value) => {
              closeSheet();
              search.change({ text: value });
            }}
            onOpen={() => {
              openSearch();
              if (desktop) inputRef.current?.focus();
            }}
            onClose={leaveSearch}
            onEnter={() => {
              controls.current?.openFirst();
            }}
            onArrowDown={() => {
              controls.current?.focusFirst();
            }}
          />
          <HubMenu
            canEdit={canStudy}
            onImport={() => {
              setDrawer({ kind: 'import' });
            }}
            onExport={() => {
              setDrawer({ kind: 'export' });
            }}
            onAi={() => {
              setDrawer({ kind: 'ai' });
            }}
            onSettings={() => {
              settings.open();
            }}
          />
        </div>
      </div>

      <div className={GRID}>
        {search.open ? (
          <FeatureGate userId={session.user.id} feature="explore">
            <SearchResults
              session={session}
              view={search.view}
              desktop={desktop}
              canEdit={canStudy}
              aside={today}
              controls={controls}
              onChange={search.change}
              onOpenDeck={(deck) => {
                search.close();
                setFilter('all');
                selectDeck(deck.id, true);
              }}
              onClose={closeSearch}
            />
          </FeatureGate>
        ) : (
          <>
            <SideColumn>
              {today(desktop && sheet !== null)}
              {desktop ? sheet : null}
            </SideColumn>
            <DeckList
              tree={hub.tree}
              groups={hub.groups}
              filter={filter}
              onFilter={setFilter}
              listRef={listRef}
              toggled={toggled}
              onToggle={(row, expanded) => {
                setToggled((current) => new Map(current).set(row, expanded));
              }}
              selectedId={selectedId}
              selectedState={selectedState}
              canStudy={canStudy}
              actions={actions}
              onAddCard={() => {
                openEditor(selected?.editable ? selected.deck : null);
              }}
              onAddDeck={() => {
                setDrawer({ kind: 'addDeck' });
              }}
            />
          </>
        )}
      </div>
      {!desktop && !search.open && canStudy && hub.today.total > 0 ? (
        <ActionDock>
          <StartActions hub={hub} userId={session.user.id} onOverdue={openOverdue} />
        </ActionDock>
      ) : null}
      {desktop ? null : sheet}

      <Suspense fallback={null}>
        {drawer ? (
          <HubDrawer
            drawer={drawer}
            session={session}
            hub={hub}
            onClose={() => {
              setDrawer(null);
            }}
            onDeckCreated={openNewDeck}
          />
        ) : null}
        {settings.focus !== null ? (
          <HubSettings
            session={session}
            focus={settings.focus}
            onClose={settings.close}
            hub={hub}
          />
        ) : null}
        {removing ? (
          <DeleteDeckDialog
            session={session}
            node={removing}
            decks={hub.decks}
            onCancel={() => {
              setRemoving(null);
            }}
            onRemoved={() => {
              setRemoving(null);
              if (removing.id === selectedId) closeSheet();
            }}
          />
        ) : null}
      </Suspense>
    </>
  );
}
