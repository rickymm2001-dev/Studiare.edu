// Repasar y Mazos en una sola pantalla, detrás de la bandera studyHub y solo en pregrado. A la izquierda lo de hoy y,
// debajo, la hoja del mazo o de la tarjeta que se abrió. A la derecha los mazos o lo que encuentra la búsqueda. Sin un curso activo
// los mazos se consultan y se exportan, y no se repasa ni se crea, igual que en Mazos. Las pantallas de antes siguen
// intactas para el ENARM y para cuando la bandera está apagada
import { lazy, Suspense, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { ScreenHeader } from '@/app/layout/ScreenHeader';
import { useDataApi } from '@/data/context';
import type { Deck } from '@/data/schemas/decks';
import { exportDecksCsv } from '@/data/usecases/exportDecks';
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
import { useReviewSource, type ReviewSource } from '../reviewContent';
import { useReviewSettingsPanel } from '../settings/panelParam';
import { DeckList } from './DeckList';
import type { DeckActions } from './DeckMenuItems';
import { DeckSheet } from './DeckSheet';
import { downloadCsv } from './downloadCsv';
import type { HubDrawerKind } from './drawers/HubDrawer';
import { findNode, type HubNode } from './hubModel';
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
  const source = useReviewSource(session);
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
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [drawer, setDrawer] = useState<HubDrawerKind | null>(null);
  const [removing, setRemoving] = useState<HubNode | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const controls = useRef<SearchControls>(null);

  const selected = useMemo(
    () => (selectedId === null ? null : findNode(hub.tree, selectedId)),
    [hub.tree, selectedId],
  );
  const closeSheet = () => {
    setSelectedId(null);
  };
  const openSearch = (patch: Partial<SearchView> = {}) => {
    closeSheet();
    search.openWith(patch);
  };
  /** Los resultados preguntan antes si hay una tarjeta a medio editar */
  const leaveSearch = () => {
    if (controls.current) controls.current.leave();
    else search.close();
  };
  useShortcuts(
    {
      escape: () => {
        if (!search.open) closeSheet();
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
  /** El editor va en su propia pantalla. Sin un mazo elegido, ahí se elige o se crea el primero */
  const openEditor = (deck?: Deck | null) => {
    const query = deck ? `?${new URLSearchParams({ mazo: deck.id }).toString()}` : '';
    void navigate(`${shellNavText.paths.cardEditor}${query}`);
  };
  const actions: DeckActions = {
    open: (node) => {
      setSelectedId(node.id === selectedId ? null : node.id);
    },
    review: (node) => {
      hub.start('today', node.units);
    },
    studyAll: (node) => {
      hub.start('topic', node.units);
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
  };

  const openOverdue = () => {
    setDrawer({ kind: 'overdue' });
  };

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
        onClose={closeSheet}
      >
        <DeckSheet
          hub={hub}
          node={selected}
          deck={selected.deck}
          timeZone={session.user.timeZone}
          canStudy={canStudy}
          actions={actions}
          onClose={closeSheet}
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
                setSelectedId(deck.id);
              }}
              onClose={search.close}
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
              selectedId={selectedId}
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
