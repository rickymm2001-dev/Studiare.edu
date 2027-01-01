// Repasar (pantalla 3, 7.1). Aquí se elige qué repasar y se ve lo de hoy. La cola del día usa el motor real de FSRS. Al
// empezar, en pregrado se abre la sesión en su propia pantalla (session/ReviewSessionScreen), y en el ENARM la sesión va
// dentro de esta misma (session/ClassicSession)
import { Plus } from 'lucide-react';
import { lazy, Suspense, useCallback, useMemo, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router';
import { ScreenHeader } from '@/app/layout/ScreenHeader';
import { screenPath } from '@/app/screens';
import { isPregradoBuild } from '@/config/audience';
import { DEFAULT_THRESHOLDS } from '@/config/thresholds';
import { remainingCounters } from '@/engines/counters';
import { estimateCardTimes } from '@/engines/dailyLoad';
import { isLeech } from '@/engines/fsrs';
import { t } from '@/i18n/es-MX';
import { shellNavText } from '@/i18n/lanes/shellNav';
import { reviewStudyText } from '@/i18n/reviewStudy';
import { Button } from '@/ui/components/button';
import { deckTopicOutlines } from '../decks/topicPaths';
import { FeatureGate } from '../shared/FeatureGate';
import { RequireSession, type ReadySession } from '../shared/RequireSession';
import { ToolsGate } from '../shared/ToolsGate';
import { usePlanText } from '../shared/useActivePlan';
import { timeSamplesOf } from './dailyLoadData';
import { DailyLoadPanel } from './DailyLoadPanel';
import { OverdueTools } from './OverdueTools';
import { buildQueue } from './queue';
import { useReviewCards, useReviewSource, type ReviewSource } from './reviewContent';
import { ReviewEmpty } from './ReviewEmpty';
import { useReviewPresetFromRoute, useStartRequest } from './reviewPreset';
import { ReviewSetup } from './ReviewSetup';
import { ReviewSkeleton } from './ReviewSkeleton';
import { returningSession, returningToday } from './returningToday';
import { schedulerConfig } from './schedulerConfig';
import { wholeDecks, type ReviewSelection } from './selection';
import { sessionRouteState } from './session/sessionRoute';
import { useReviewSettingsPanel } from './settings/panelParam';
import { ReviewSettingsButton, ReviewSettingsDialog } from './settings/ReviewSettingsDialog';
import { latestCardStates } from './study';
import { StudyTabs } from './StudyTabs';
import { TodayPlanCard } from './TodayPlanCard';

/** Lo del ENARM habla de confianza y motivos, que en pregrado no existen */
const DESCRIPTION = isPregradoBuild() ? reviewStudyText.description : t.screens.review.description;

// La sesión del ENARM va dentro de esta pantalla y la de pregrado tiene su ruta, así que ninguna baja la otra
const ClassicSession = lazy(() =>
  import('./session/ClassicSession').then((module) => ({ default: module.ClassicSession })),
);

export function ReviewScreen() {
  return (
    <RequireSession screen="review">
      {(session) => (
        // Solo en pregrado: sin un curso activo Repasar se ve con candado (C2). En ENARM deja pasar
        <ToolsGate
          userId={session.user.id}
          tool="repasar"
          header={<ScreenHeader title={t.screens.review.title} description={DESCRIPTION} />}
          closedHeader={<ClosedHeader session={session} />}
        >
          <ReviewLoader session={session} />
        </ToolsGate>
      )}
    </RequireSession>
  );
}

/**
 * Lo que queda arriba del candado, o del aviso de que no se pudo comprobar el acceso, cuando Repasar no abre. Sin un
 * curso activo el alumno sigue viendo las pestañas de Estudio, para llegar a sus mazos y a Buscar, que quedan en
 * consulta, y los ajustes del repaso siguen abriendo, porque el Pomodoro y los recordatorios enlazan a
 * /repasar?ajustes. No trae las ayudas de carga diaria, que necesitan las tarjetas del repaso
 */
function ClosedHeader({ session }: { session: ReadySession }) {
  const panel = useReviewSettingsPanel();
  return (
    <>
      <ScreenHeader
        title={t.screens.review.title}
        description={DESCRIPTION}
        actions={
          <ReviewSettingsButton
            onOpen={() => {
              panel.open();
            }}
          />
        }
      />
      <StudyTabs />
      <ReviewSettingsDialog session={session} focus={panel.focus} onClose={panel.close} />
    </>
  );
}

/**
 * El texto de Repasar sin mazos. En Gratis no sugiere seguir un mazo del catálogo, que es de pago
 * (4.25, B8). Lee el plan solo aquí, así el repaso con tarjetas no carga nada de más. Mientras carga
 * no dice nada, para no sugerir lo que el plan no abre
 */
function NoDecksBody({ userId }: { userId: string }) {
  const body = usePlanText(userId, 'deckCatalog', {
    open: t.review.noDecksBody,
    closed: t.freePlan.catalog.reviewEmpty,
  });
  return body ?? null;
}

function ReviewLoader({ session }: { session: ReadySession }) {
  const source = useReviewSource(session);
  const [selection, setSelection] = useState<ReviewSelection | null>(null);
  // Un botón de Mazos puede pedir un mazo y un modo de una sola vez por el estado de la ruta (V4-B3)
  useReviewPresetFromRoute();
  // Ajustes del repaso se abren con ?ajustes en la dirección (B3 del plan del cambio)
  const panel = useReviewSettingsPanel();
  if (source === undefined) {
    return (
      <>
        <ScreenHeader title={t.screens.review.title} description={DESCRIPTION} />
        <StudyTabs />
        <ReviewSkeleton />
      </>
    );
  }
  return (
    <ReviewReady
      session={session}
      source={source}
      panel={panel}
      selection={selection}
      setSelection={setSelection}
    />
  );
}

/**
 * Repasar con todo cargado. Se vuelve a pintar con cada evento de la bitácora, varias veces por tarjeta calificada, así
 * que lo que sale de los mazos y las tarjetas se guarda y solo se rehace si ellos cambian. Con la sesión en curso no se
 * calcula nada de la pantalla de elegir (perf.spec, 14.4)
 */
function ReviewReady({
  session,
  source,
  panel,
  selection,
  setSelection,
}: {
  session: ReadySession;
  source: ReviewSource;
  panel: ReturnType<typeof useReviewSettingsPanel>;
  selection: ReviewSelection | null;
  setSelection: (selection: ReviewSelection | null) => void;
}) {
  const { events, content } = source;
  const { decks, notes } = content;
  const {
    followed,
    noteById,
    suspended,
    cards,
    unitOf,
    deckNames,
    editableDecks,
    topicOfCard,
    branchOfCard,
    inSelection,
  } = useReviewCards(session, source);
  const sessionCards = useMemo(
    () => (selection === null ? [] : cards.filter((card) => inSelection(card, selection))),
    [cards, inSelection, selection],
  );
  const openPanel = panel.open;
  const openPomodoroSettings = useCallback(() => {
    openPanel('pomodoro');
  }, [openPanel]);
  const changeSelection = useCallback(() => {
    setSelection(null);
  }, [setSelection]);
  // En pregrado la sesión tiene su propia pantalla, en el marco de enfoque
  const navigate = useNavigate();
  // El botón que ya dijo qué y cuánto empieza sin pasar por aquí. Sin tarjetas por repasar se queda en esta pantalla
  const request = useStartRequest();
  const [direct] = useState(() => {
    if (!isPregradoBuild() || request === null) return null;
    const units =
      request.unitId === null ? cards.map((card) => unitOf(card.deckId)) : [request.unitId];
    const chosen = wholeDecks(request.mode, units, topicOfCard);
    const queue = buildQueue({
      cards: cards.filter((card) => inSelection(card, chosen)),
      events,
      config: schedulerConfig(session),
      timeZone: session.user.timeZone,
      mode: chosen.mode,
    });
    return queue.length > 0 ? sessionRouteState(chosen) : null;
  });
  const onStart = (chosen: ReviewSelection) => {
    if (isPregradoBuild()) {
      void navigate(shellNavText.paths.reviewSession, { state: sessionRouteState(chosen) });
    } else setSelection(chosen);
  };

  const settingsButton = (
    <ReviewSettingsButton
      onOpen={() => {
        panel.open();
      }}
    />
  );
  const settingsPanel = (
    <ReviewSettingsDialog
      session={session}
      focus={panel.focus}
      onClose={panel.close}
      dailyLoad={<DailyLoadPanel session={session} cards={cards} events={events} />}
    />
  );
  // Ocupa el lugar de esta entrada del historial, y Atrás regresa a donde estaba el botón
  if (direct !== null) {
    return <Navigate to={shellNavText.paths.reviewSession} replace state={direct} />;
  }
  // Con una sesión en curso no se cambia de pantalla aunque suspendas la última tarjeta activa
  if (cards.length === 0 && selection === null) {
    // Si sigues mazos pero todo está suspendido, el aviso lleva a Buscar tarjetas y no a Mazos
    const allSuspended = content.cards.some(
      (card) => followed.has(card.deckId) && suspended.has(card.id),
    );
    return (
      <>
        <ScreenHeader
          title={t.screens.review.title}
          description={DESCRIPTION}
          actions={settingsButton}
        />
        <StudyTabs />
        {settingsPanel}
        <ReviewEmpty
          allSuspended={allSuspended}
          noDecksBody={<NoDecksBody userId={session.user.id} />}
        />
      </>
    );
  }
  if (selection !== null) {
    return (
      <>
        {settingsPanel}
        <Suspense fallback={<ReviewSkeleton />}>
          <ClassicSession
            key={JSON.stringify([selection.mode, [...selection.decks], [...selection.topics]])}
            session={session}
            settingsOpen={panel.focus !== null}
            onOpenSettings={openPomodoroSettings}
            cards={sessionCards}
            mode={selection.mode}
            notes={notes}
            editableDecks={editableDecks}
            deckNames={deckNames}
            branches={branchOfCard}
            allCards={cards}
            liveEvents={events}
            onChangeSelection={changeSelection}
          />
        </Suspense>
      </>
    );
  }

  const unitNames = new Map(decks.map((deck) => [deck.id, deck.name]));
  const config = schedulerConfig(session);
  const cardStates = latestCardStates(events);
  // Las herramientas de atrasos solo sirven si ya hay tarjetas con repasos
  const hasScheduled = cards.some((card) => {
    const state = cardStates.get(card.id);
    return state !== undefined && state.state !== 'new';
  });
  // Las tarjetas que tocarían hoy con una selección
  const queueFor = (candidate: ReviewSelection) =>
    buildQueue({
      cards: cards.filter((card) => inSelection(card, candidate)),
      events,
      config,
      timeZone: session.user.timeZone,
      mode: candidate.mode,
    });

  // Lo que de verdad queda por estudiar hoy en todos los mazos que sigues, para el plan de hoy. La
  // cola ya respeta los límites del día, y el plan suma lo que ya se hizo
  const todayCounters = remainingCounters(
    buildQueue({ cards, events, config, timeZone: session.user.timeZone, mode: 'today' }),
    (cardId) => cardStates.get(cardId) ?? null,
  );
  const todayPending = {
    reviews: todayCounters.learning + todayCounters.review,
    newCards: todayCounters.new,
  };

  // El mismo cálculo de la carga diaria, con los tiempos de referencia mientras no hay ritmo propio
  const times = estimateCardTimes(timeSamplesOf(events), {
    minReviewsToMeasure: DEFAULT_THRESHOLDS.daily.minReviewsToMeasure,
    referenceSecondsPerReview: DEFAULT_THRESHOLDS.daily.referenceSecondsPerReview,
    referenceSecondsPerNew: DEFAULT_THRESHOLDS.daily.referenceSecondsPerNew,
    capSeconds: DEFAULT_THRESHOLDS.daily.cardTimeCapSeconds,
  });
  return (
    <>
      <ScreenHeader
        title={t.screens.review.title}
        description={DESCRIPTION}
        actions={settingsButton}
      />
      <StudyTabs />
      {settingsPanel}
      <ReviewSetup
        addDeck={<AddDeckButton />}
        plan={
          <TodayPlanCard
            session={session}
            events={events}
            pending={todayPending}
            onOpenSettings={() => {
              panel.open();
            }}
          />
        }
        overdue={
          hasScheduled ? (
            <FeatureGate userId={session.user.id} feature="overdueTools">
              <OverdueTools session={session} cards={cards} events={events} />
            </FeatureGate>
          ) : null
        }
        cards={cards.map((card) => ({ ...card, deckId: unitOf(card.deckId) }))}
        deckNames={unitNames}
        // Todos los temas de cada mazo, también los de sus tarjetas suspendidas (comentario 8)
        deckTopics={deckTopicOutlines({
          decks: content.decks,
          notes: noteById,
          cards: content.cards.filter((card) => followed.has(card.deckId)),
        })}
        topicOfCard={topicOfCard}
        limits={{
          newCardsPerDay: session.settings.newCardsPerDay,
          reviewsPerDay: session.settings.reviewsPerDay,
          unlimitedNewCards: session.settings.unlimitedNewCards,
        }}
        onOpenSettings={() => {
          panel.open();
        }}
        countFor={(candidate) => queueFor(candidate).length}
        countersFor={(candidate) =>
          remainingCounters(queueFor(candidate), (cardId) => cardStates.get(cardId) ?? null)
        }
        returning={
          isPregradoBuild()
            ? {
                cardsFor: (candidate) =>
                  returningToday({
                    cards: cards.filter((card) => inSelection(card, candidate)),
                    states: cardStates,
                    timeZone: session.user.timeZone,
                    now: new Date(),
                  }),
                // La cola del día ya no las trae, así que la sesión abre justo con ellas
                onStart: (chosen, queue) => {
                  void navigate(shellNavText.paths.reviewSession, {
                    state: returningSession(chosen, queue),
                  });
                },
              }
            : undefined
        }
        times={times}
        leechCount={
          cards.filter((card) => isLeech(cardStates.get(card.id) ?? null, config.thresholds)).length
        }
        onStart={onStart}
      />
    </>
  );
}

function AddDeckButton() {
  return (
    <Button asChild variant="ghost" size="sm">
      <Link to={screenPath('decks')}>
        <Plus aria-hidden />
        {t.reviewSetup.addDeck}
      </Link>
    </Button>
  );
}
