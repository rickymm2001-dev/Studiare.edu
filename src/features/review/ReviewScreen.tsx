// Repaso de tarjetas (pantalla 3, 7.1). Cola del día con el motor real de FSRS, confianza previa
// (apagada por defecto, D-087), los cuatro botones con su intervalo, causa después de fallar,
// tiempos y XP. Todo se puede hacer con el teclado. Cada repaso queda como evento card_reviewed con
// su estado FSRS antes y después. En la sesión la tarjeta va al centro, sobre
// la pila de las que faltan, con el avance arriba y calificar abajo. Esta sesión, el Pomodoro y las
// acciones sobre la tarjeta quedan a un lado.
import { BookOpen, Pencil, Plus, Shuffle } from 'lucide-react';
import {
  createContext,
  memo,
  use,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
  type RefObject,
} from 'react';
import { Link } from 'react-router';
import { reportClientError } from '@/app/errorReporter';
import { useFocusMode } from '@/app/focusMode';
import { ScreenHeader } from '@/app/layout/ScreenHeader';
import { screenPath } from '@/app/screens';
import { useDataApi } from '@/data/context';
import { draftOf, isFromOutline } from '@/data/usecases/manualDecks';
import { setSuspended } from '@/data/usecases/organize';
import { createEvent } from '@/data/events/createEvent';
import { newId } from '@/data/ids';
import { useLiveData } from '@/data/hooks';
import {
  isAiNote,
  isEditableDeck,
  type Card as CardEntity,
  type Deck,
  type Note,
} from '@/data/schemas/decks';
import type { FsrsCardState } from '@/data/schemas/common';
import type { AppEvent } from '@/data/schemas/events';
import { checkCardQuality } from '@/engines/cardQuality';
import { canUse } from '@/config/billing';
import { isPregradoBuild } from '@/config/audience';
import { DEFAULT_THRESHOLDS } from '@/config/thresholds';
import { estimateCardTimes } from '@/engines/dailyLoad';
import { counterKindOf, remainingCounters } from '@/engines/counters';
import {
  buildDailyQueue,
  isLeech,
  previewReview,
  scheduleReview,
  type FsrsRating,
  type SchedulerConfig,
} from '@/engines/fsrs';
import { leechHit, leechSuggestions } from '@/engines/leech';
import { formatLessonClock, lessonPath } from '@/engines/lessonMoments';
import { studyDayOf } from '@/engines/studyDay';
import { suspendedCardIds } from '@/engines/suspension';
import { awardXp } from '@/engines/xp';
import { t } from '@/i18n/es-MX';
import { RATING_ORDER, reviewStudyText } from '@/i18n/reviewStudy';
import { StudyPausedDialog } from '../shared/StudyPausedDialog';
import { useShortcuts } from '../shared/useShortcuts';
import { useStudyClock } from '../shared/useStudyClock';
import { PomodoroCard, PomodoroNotice } from '../pomodoro/Pomodoro';
import { celebrate } from '@/ui/celebrate';
import { cn } from '@/ui/cn';
import { ActionDock } from '@/ui/components/action-dock';
import { Badge } from '@/ui/components/badge';
import { BranchBadge } from '@/ui/components/branch-tag';
import { Button } from '@/ui/components/button';
import { Card, CardTitle } from '@/ui/components/card';
import { Kbd, KeyHint } from '@/ui/components/key-hint';
import { ProgressBar } from '@/ui/components/progress-bar';
import { resolveControversy } from '@/data/usecases/aiCards';
import { followedDeckIds } from '../decks/followed';
import { buildSnapshot } from '../home/snapshot';
import { cardsForecast } from '../home/student/cardsForecast';
import { CardHtml } from '../shared/CardHtml';
import { ControversySignal } from '../shared/ControversySignal';
import { FeatureGate } from '../shared/FeatureGate';
import { ToolsGate } from '../shared/ToolsGate';
import { useActivePlan, usePlanText } from '../shared/useActivePlan';
import { RequireSession, type ReadySession } from '../shared/RequireSession';
import { useUserEvents } from '../shared/useUserEvents';
import { topicTaxonomy } from '@/demo/content';
import { deckIds } from '@/demo/content/deckEntities';
import { deckPath, selectionUnitId } from '@/engines/deckTree';
import { deckBranch } from '../decks/deckBranch';
import { DeckEditorDialog } from '../decks/DeckEditorDialog';
import { CONTAINER_DECKS, deckTopicOutlines } from '../decks/topicPaths';
import { useDeckCatalog } from '../decks/useDeckCatalog';
import { CardPile } from './CardPile';
import { CardTimerBar } from './CardTimerBar';
import { LeechPanel } from './LeechPanel';
import { buildTopicQueue } from '@/engines/topicStudy';
import { DailyLoadPanel } from './DailyLoadPanel';
import { timeSamplesOf } from './dailyLoadData';
import { OverdueTools } from './OverdueTools';
import { RatingBar } from './RatingBar';
import { ReviewEmpty } from './ReviewEmpty';
import { ReviewSetup } from './ReviewSetup';
import { ReviewSkeleton } from './ReviewSkeleton';
import { SessionStatsCard } from './SessionStatsCard';
import { SessionSummary } from './SessionSummary';
import { useReviewPresetFromRoute } from './reviewPreset';
import { TodayPlanCard } from './TodayPlanCard';
import { useReviewSettingsPanel } from './settings/panelParam';
import { ReviewSettingsButton, ReviewSettingsDialog } from './settings/ReviewSettingsDialog';
import { StudyTabs } from './StudyTabs';
import { schedulerConfig } from './schedulerConfig';
import { useCardTimer } from './useCardTimer';
import { cardMatches, type ReviewMode, type ReviewSelection } from './selection';
import {
  cardFaces,
  errorsFirst,
  isQuestionNote,
  latestCardStates,
  reviewedToday,
  reviewEndReason,
  topicFromTags,
  volumeXpToday,
} from './study';
import { PlayMark } from '@/ui/components/play-mark';

/** Lo del ENARM habla de confianza y motivos, que en pregrado no existen */
const DESCRIPTION = isPregradoBuild() ? reviewStudyText.description : t.screens.review.description;

type Confidence = 'dont_know' | 'unsure' | 'sure';
/** Tope del tiempo que se registra por tarjeta. Una pausa larga no distorsiona los análisis */
const CARD_TIME_CAP_MS = DEFAULT_THRESHOLDS.daily.cardTimeCapSeconds * 1000;
type Cause = keyof typeof t.review.causes;
/** Rama de la taxonomía a la que pertenece cada tema, para la etiqueta de las tarjetas de Mis errores */
const BRANCH_OF_TOPIC = new Map(
  topicTaxonomy.branches.flatMap((branch) =>
    branch.topics.map((topic) => [topic.key, branch.key] as const),
  ),
);
const DAY_MS = 24 * 60 * 60 * 1000;

// Lo que rodea a la tarjeta solo se vuelve a pintar si cambian sus datos. El Pomodoro lleva su propio reloj, y las cifras
// y el avance cambian al calificar, no al mostrar la respuesta
const SteadyPomodoroCard = memo(PomodoroCard);
const SteadyStatsCard = memo(SessionStatsCard);
const SteadyProgressBar = memo(ProgressBar);

/** Reloj de la sesión. Solo se llama desde manejadores de eventos */
function clock(): number {
  return Date.now();
}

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

/**
 * La bitácora al día, para el cierre de la sesión. Va por contexto y no como propiedad de ReviewSession porque cambia
 * varias veces con cada calificación, y así solo vuelve a pintar a quien la lee
 */
const LiveEventsContext = createContext<AppEvent[]>([]);

function ReviewLoader({ session }: { session: ReadySession }) {
  const api = useDataApi();
  const events = useUserEvents(session.user.id);
  const content = useLiveData(async () => {
    const [decks, cards, notes] = await Promise.all([
      api.repos.decks.list(),
      api.repos.cards.list(),
      api.repos.notes.list(),
    ]);
    return { decks, cards, notes };
  }, [api.repos]);
  const catalog = useDeckCatalog();
  const [selection, setSelection] = useState<ReviewSelection | null>(null);
  // Un botón de Mazos puede pedir un mazo y un modo de una sola vez por el estado de la ruta (V4-B3)
  useReviewPresetFromRoute();
  // Ajustes del repaso se abren con ?ajustes en la dirección (B3 del plan del cambio)
  const panel = useReviewSettingsPanel();
  // Subespecialidad y rama de cada nota precargada, por su ID. Se calculan una sola vez por catálogo,
  // porque el ID estable de cada nota cuesta y esta pantalla vuelve a pintarse con cada evento de
  // la sesión (perf.spec, 14.4). La rama es la de la nota o la del mazo cuando no la trae, como Urgencias
  const catalogNotes = useMemo(() => {
    const topic = new Map<string, string | null>();
    const branch = new Map<string, string>();
    for (const file of catalog ?? []) {
      const fallback = deckBranch(file);
      for (const note of file.notes) {
        const id = deckIds.note(note.key);
        topic.set(id, note.topic);
        branch.set(id, note.branch ?? fallback);
      }
    }
    return { topic, branch };
  }, [catalog]);
  if (events === undefined || content === undefined || catalog === undefined) {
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
      events={events}
      content={content}
      catalogNotes={catalogNotes}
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
  events,
  content,
  catalogNotes,
  panel,
  selection,
  setSelection,
}: {
  session: ReadySession;
  events: AppEvent[];
  content: { decks: Deck[]; cards: CardEntity[]; notes: Note[] };
  /** Subespecialidad y rama de cada nota precargada, por su ID */
  catalogNotes: {
    topic: ReadonlyMap<string, string | null>;
    branch: ReadonlyMap<string, string>;
  };
  panel: ReturnType<typeof useReviewSettingsPanel>;
  selection: ReviewSelection | null;
  setSelection: (selection: ReviewSelection | null) => void;
}) {
  const { decks, notes } = content;
  const followed = useMemo(() => followedDeckIds(session, decks), [session, decks]);
  const noteById = useMemo(() => new Map(notes.map((note) => [note.id, note])), [notes]);
  // Las suspendidas no entran al repaso, pero siguen en el mazo y en Buscar tarjetas (D-085). El texto con sus IDs
  // solo cambia al suspender o reanudar, no con cada evento
  const suspendedKey = [...suspendedCardIds(events)].join(' ');
  const suspended = useMemo(() => new Set(suspendedKey.split(' ')), [suspendedKey]);
  const cards = useMemo(
    () =>
      errorsFirst(
        content.cards.filter((card) => followed.has(card.deckId) && !suspended.has(card.id)),
        noteById,
      ),
    [content.cards, followed, suspended, noteById],
  );
  // Se elige y se cuenta por unidad, la rama de un mazo precargado o un mazo propio, y no por cada
  // materia (D-085). Cada tarjeta dice en qué mazo y materia está
  const units = useMemo(
    () => new Map(decks.map((deck) => [deck.id, selectionUnitId(decks, deck.id, CONTAINER_DECKS)])),
    [decks],
  );
  const unitOf = useCallback(
    (deckId: string) => units.get(deckId) ?? selectionUnitId(decks, deckId, CONTAINER_DECKS),
    [units, decks],
  );
  const deckNames = useMemo(
    () => new Map(decks.map((deck) => [deck.id, deckPath(decks, deck.id).slice(-2).join(' › ')])),
    [decks],
  );
  const editableDecks = useMemo(
    () =>
      new Map(
        decks
          .filter((deck) => isEditableDeck(deck, session.user.id))
          .map((deck) => [deck.id, deck]),
      ),
    [decks, session.user.id],
  );
  // Subespecialidad de cada tarjeta. Las de mazos precargados la traen en su nota y las de
  // preguntas falladas en una etiqueta
  const topicOfCard = useMemo(
    () =>
      new Map(
        cards.map((card) => [
          card.id,
          catalogNotes.topic.get(card.noteId) ?? topicFromTags(noteById.get(card.noteId)?.tags),
        ]),
      ),
    [cards, catalogNotes, noteById],
  );
  // Rama para la etiqueta de la tarjeta. Las de Mis errores la sacan del tema de su etiqueta. Una
  // tarjeta propia sin rama conocida no lleva etiqueta, nunca una inventada
  const branchOfCard = useMemo(
    () =>
      new Map(
        cards.map((card) => {
          const topic = topicOfCard.get(card.id) ?? null;
          return [
            card.id,
            // Las ramas son del ENARM, en pregrado ninguna tarjeta las lleva
            isPregradoBuild()
              ? null
              : (catalogNotes.branch.get(card.noteId) ??
                (topic ? (BRANCH_OF_TOPIC.get(topic) ?? null) : null)),
          ];
        }),
      ),
    [cards, catalogNotes, topicOfCard],
  );
  const inSelection = useCallback(
    (card: CardEntity, candidate: ReviewSelection) =>
      cardMatches({ deckId: unitOf(card.deckId) }, topicOfCard.get(card.id) ?? null, candidate),
    [unitOf, topicOfCard],
  );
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
        <ReviewSession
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
        times={times}
        leechCount={
          cards.filter((card) => isLeech(cardStates.get(card.id) ?? null, config.thresholds)).length
        }
        onStart={setSelection}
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

/** Cola del día para unas tarjetas y un modo. Repasos vencidos primero y luego las nuevas */
function buildQueue(input: {
  cards: CardEntity[];
  events: AppEvent[];
  config: SchedulerConfig;
  timeZone: string;
  mode: ReviewMode;
}): string[] {
  const now = new Date();
  const states = latestCardStates(input.events);
  // Estudiar un tema es aparte de la cola del día, con todas las tarjetas elegidas y sin límite diario
  if (input.mode === 'topic') {
    return buildTopicQueue({
      cards: input.cards.map((card) => ({
        cardId: card.id,
        noteId: card.noteId,
        state: states.get(card.id) ?? null,
      })),
      now,
    });
  }
  const noteOfCard = new Map(input.cards.map((card) => [card.id, card.noteId]));
  const daily = buildDailyQueue({
    cards: input.cards.map((card) => ({
      cardId: card.id,
      noteId: card.noteId,
      state: states.get(card.id) ?? null,
    })),
    now,
    config: input.config,
    reviewedToday: reviewedToday(input.events, studyDayOf(now, input.timeZone), noteOfCard),
  });
  const picked =
    input.mode === 'due'
      ? daily.reviews
      : input.mode === 'new'
        ? daily.newCards
        : [...daily.reviews, ...daily.newCards];
  return picked.map((card) => card.cardId);
}

function intervalLabel(state: FsrsCardState, now: Date): string {
  const minutes = Math.max(1, Math.round((new Date(state.due).getTime() - now.getTime()) / 60000));
  if (minutes < 60) return t.review.minutes(minutes);
  if (minutes < 60 * 24) return t.review.hours(Math.round(minutes / 60));
  return t.review.days(Math.round(minutes / (60 * 24)));
}

/**
 * La sesión en curso. La bitácora cambia varias veces con cada calificación y la sesión no la pinta, así que aquí se
 * queda. Da la de al entrar, la más nueva para cuando se califica y la del contexto para el cierre
 */
function ReviewSession({
  liveEvents,
  ...rest
}: Omit<ActiveSessionProps, 'initialEvents' | 'latestEvents'> & {
  /** La bitácora al día, con lo que se acaba de calificar */
  liveEvents: AppEvent[];
}) {
  const [initialEvents] = useState(liveEvents);
  const latestEvents = useRef(liveEvents);
  useEffect(() => {
    latestEvents.current = liveEvents;
  }, [liveEvents]);
  return (
    <LiveEventsContext value={liveEvents}>
      <ActiveSession {...rest} initialEvents={initialEvents} latestEvents={latestEvents} />
    </LiveEventsContext>
  );
}

interface ActiveSessionProps {
  session: ReadySession;
  /** Con Ajustes del repaso abiertos los atajos del repaso no responden */
  settingsOpen: boolean;
  /** Abre Ajustes del repaso en la parte del Pomodoro, desde el engrane de su píldora */
  onOpenSettings: () => void;
  cards: CardEntity[];
  mode: ReviewMode;
  notes: Note[];
  /** Mazos hechos a mano por el alumno, los únicos cuyas tarjetas se editan desde aquí */
  editableDecks: ReadonlyMap<string, Deck>;
  deckNames: Map<string, string>;
  /** Rama de cada tarjeta para su etiqueta, o null si no se conoce */
  branches: ReadonlyMap<string, string | null>;
  /** La bitácora como estaba al entrar, con la que se arma la cola */
  initialEvents: AppEvent[];
  /** La bitácora más nueva. Se lee al calificar, nunca al pintar */
  latestEvents: RefObject<AppEvent[]>;
  /** Todas las tarjetas activas, no solo las de esta sesión, para decir en el cierre qué toca mañana */
  allCards: readonly CardEntity[];
  /** Volver a elegir qué repasar. Lo ya calificado queda guardado */
  onChangeSelection: () => void;
}

/** Solo se vuelve a pintar cuando cambia algo de la sesión, no con cada evento que se guarda */
const ActiveSession = memo(function ActiveSession({
  session,
  settingsOpen,
  onOpenSettings,
  cards,
  mode,
  notes,
  editableDecks,
  deckNames,
  branches,
  initialEvents,
  latestEvents,
  allCards,
  onChangeSelection,
}: ActiveSessionProps) {
  const api = useDataApi();
  const { user, settings } = session;
  // En modo enfoque no se dice el XP ganado, ni al calificar ni al terminar (respuesta 82, B7)
  const focus = useFocusMode();
  // Mientras carga el plan se supone el más básico, así el temporizador no aparece sin permiso
  const timerAllowed = canUse(useActivePlan(user.id) ?? 'free', 'cardTimer');
  const config: SchedulerConfig = useMemo(() => schedulerConfig(session), [session]);
  const noteById = useMemo(() => new Map(notes.map((note) => [note.id, note])), [notes]);
  // Las tarjetas de la sesión se fijan al entrar. Si se suspende una a media sesión, los datos en
  // vivo la quitan de cards, pero la sesión sigue con las que tenía hasta terminar
  const [cardById] = useState(() => new Map(cards.map((card) => [card.id, card])));

  // La cola se arma una vez al entrar y no cambia mientras se repasa
  const [queue, setQueue] = useState<string[]>(() =>
    buildQueue({ cards, events: initialEvents, config, timeZone: user.timeZone, mode }),
  );
  const [states, setStates] = useState(() => latestCardStates(initialEvents));
  const [position, setPosition] = useState(0);
  const [step, setStep] = useState<'confidence' | 'front' | 'back' | 'cause' | 'leech' | 'done'>(
    settings.cardConfidenceStep ? 'confidence' : 'front',
  );
  const [confidence, setConfidence] = useState<Confidence | null>(null);
  const [pendingCause, setPendingCause] = useState<string | null>(null);
  // La tarjeta que acaba de volverse sanguijuela y los olvidos que lleva. Se atiende tras la causa
  const [leech, setLeech] = useState<{ cardId: string; lapses: number } | null>(null);
  // Tarjetas que se suspendieron durante esta sesión y ya no deben volver a salir
  const [removed, setRemoved] = useState<ReadonlySet<string>>(() => new Set());
  // La tarjeta que se está editando. advance dice si al cerrar sigue con la siguiente, como al editar
  // una sanguijuela, o se queda en la misma, como al editarla desde Acciones
  const [editing, setEditing] = useState<{ deck: Deck; noteId: string; advance: boolean } | null>(
    null,
  );
  const [leechBusy, setLeechBusy] = useState(false);
  const [reviewed, setReviewed] = useState(0);
  // Cuántas veces puso cada calificación, para Esta sesión y para el cierre
  const [tally, setTally] = useState<Record<FsrsRating, number>>({
    again: 0,
    hard: 0,
    good: 0,
    easy: 0,
  });
  // Tiempo activo al terminar. Se guarda porque el reloj sigue y el cierre no debe seguir contando
  const [finishedMs, setFinishedMs] = useState(0);
  // Lo último que se calificó, para el aviso del lector de pantalla
  const [lastRated, setLastRated] = useState('');
  const [saveFailed, setSaveFailed] = useState(false);
  const [xpGained, setXpGained] = useState(0);
  const [lastXp, setLastXp] = useState(0);
  const sessionId = useRef<string | null>(null);
  const shownAt = useRef(0);
  const revealedAt = useRef(0);
  const recorded = useRef<AppEvent[]>([]);
  // Lo mismo que reviewed y xpGained, pero al día. finish corre en la misma vuelta que la última
  // calificación, antes de que el estado cambie
  const totals = useRef({ reviewed: 0, xp: 0 });
  // Hay una calificación guardándose. Un segundo toque no cuenta otro repaso de la misma tarjeta
  const ratingBusy = useRef(false);

  // Momento en que se mostró la tarjeta actual, para medir el tiempo hasta revelar
  useEffect(() => {
    shownAt.current = clock();
  }, [position]);

  const cardId = queue[position];
  const card = cardId ? cardById.get(cardId) : undefined;
  const note = card ? noteById.get(card.noteId) : undefined;
  // Lo que falta, sin contar las tarjetas que se suspendieron en esta sesión
  const counters = useMemo(
    () =>
      remainingCounters(
        queue.slice(position).filter((id) => !removed.has(id)),
        (id) => states.get(id) ?? null,
      ),
    [queue, position, removed, states],
  );
  // Tiempo activo de estudio, con pausa tras 2.5 minutos sin actividad (D-063)
  const study = useStudyClock(step !== 'done' && card !== undefined);
  // Temporizador opcional. Solo corre mientras se ve la tarjeta y se detiene si el estudio se pausa
  const timerRuns =
    settings.cardTimer.enabled &&
    timerAllowed &&
    (step === 'front' || step === 'back' || step === 'confidence');
  const timer = useCardTimer({
    enabled: timerRuns,
    seconds: settings.cardTimer.seconds,
    resetKey: position,
    paused: study.paused,
    // Con la opción de mostrar sola la respuesta, al acabarse el tiempo se revela si aún no se veía
    onExpire: () => {
      if (settings.cardTimer.autoReveal && step === 'front') {
        revealedAt.current = clock();
        setStep('back');
      }
    },
  });
  const ctx = () => ({ userId: user.id, tz: user.timeZone, sessionId: sessionId.current });

  const ensureSession = async () => {
    if (sessionId.current) return;
    sessionId.current = newId();
    await api.recordEvent(
      createEvent('session_started', { kind: 'review', config: { source: 'review' } }, ctx()),
    );
  };

  const finish = async (
    options: { celebrate?: boolean; reason?: 'completed' | 'abandoned' } = {},
  ) => {
    setFinishedMs(study.activeMs());
    if (sessionId.current) {
      await api.recordEvent(
        createEvent(
          'session_ended',
          {
            kind: 'review',
            reason: reviewEndReason(position, queue.length, options.reason),
            items: totals.current.reviewed,
            correct: null,
            durationMs: Math.round(study.activeMs()),
            xp: totals.current.xp,
          },
          ctx(),
        ),
      );
      sessionId.current = null;
      if (options.celebrate !== false) celebrate('session');
    }
    setStep('done');
  };

  // upcoming es la cola con la que se avanza. Quien acaba de regresar una tarjeta al final la pasa ya con ella,
  // porque el estado todavía trae la cola de antes
  const next = (skipped: ReadonlySet<string> = removed, upcoming: readonly string[] = queue) => {
    // Salta las tarjetas que se suspendieron en esta sesión
    let nextPosition = position + 1;
    while (nextPosition < upcoming.length && skipped.has(upcoming[nextPosition] as string)) {
      nextPosition += 1;
    }
    setPosition(nextPosition);
    setConfidence(null);
    if (nextPosition >= upcoming.length) void finish({ reason: 'completed' });
    else setStep(settings.cardConfidenceStep ? 'confidence' : 'front');
  };

  const rate = async (rating: FsrsRating) => {
    if (!card || ratingBusy.current) return;
    ratingBusy.current = true;
    setSaveFailed(false);
    try {
      await recordRating(rating);
    } catch (error) {
      // La tarjeta sigue en su lugar. Se avisa para que la vuelva a calificar y se reporta como cualquier error
      setSaveFailed(true);
      reportClientError('rejection', error);
    } finally {
      ratingBusy.current = false;
    }
  };

  const recordRating = async (rating: FsrsRating) => {
    if (!card) return;
    // Se lee antes de guardar nada, así es la bitácora de cuando se apretó la tecla
    const known = latestEvents.current;
    await ensureSession();
    const now = new Date();
    const before = states.get(card.id) ?? null;
    const outcome = scheduleReview(before, rating, now, config, card.id);
    const msToReveal = Math.min(revealedAt.current - shownAt.current, CARD_TIME_CAP_MS);
    const msToRate = Math.min(now.getTime() - revealedAt.current, CARD_TIME_CAP_MS);
    const reviewedEvent = await api.recordEvent(
      createEvent(
        'card_reviewed',
        {
          cardId: card.id,
          deckId: card.deckId,
          // Las tarjetas de preguntas falladas se marcan para separarlas en el análisis
          source: isQuestionNote(note) ? 'question' : 'card',
          rating,
          confidence,
          msToReveal: Math.max(0, msToReveal),
          msToRate: Math.max(0, msToRate),
          stateBefore: before,
          stateAfter: outcome.state,
          ...(mode === 'topic' ? { extra: true } : {}),
        },
        ctx(),
      ),
    );
    recorded.current.push(reviewedEvent);
    const allEvents = [...known, ...recorded.current];
    const snapshot = buildSnapshot({ events: allEvents, user, settings, now });
    const awards = awardXp({
      activity: { kind: 'card', msToRate, eventId: reviewedEvent.id },
      streakDays: snapshot.streak.current,
      volumeXpToday: volumeXpToday(allEvents, snapshot.today),
    });
    let gained = 0;
    for (const award of awards) {
      const xpEvent = await api.recordEvent(createEvent('xp_awarded', award, ctx()));
      recorded.current.push(xpEvent);
      gained += award.amount;
    }
    totals.current = { reviewed: totals.current.reviewed + 1, xp: totals.current.xp + gained };
    setXpGained((value) => value + gained);
    setLastXp(gained);
    setReviewed((value) => value + 1);
    setTally((current) => ({ ...current, [rating]: current[rating] + 1 }));
    setLastRated(
      reviewStudyText.session.rated(
        t.review.ratings[rating],
        t.review.interval(intervalLabel(outcome.state, now)),
      ),
    );
    setStates((current) => new Map(current).set(card.id, outcome.state));
    // Una tarjeta fallada vuelve al final de la sesión
    if (rating === 'again') {
      setQueue((current) => [...current, card.id]);
      // Si este olvido la vuelve sanguijuela se atiende justo después de la causa
      const becameLeech = leechHit(
        before?.lapses ?? 0,
        outcome.state.lapses,
        config.thresholds.leechLapses,
      );
      if (becameLeech) setLeech({ cardId: card.id, lapses: outcome.state.lapses });
      // Las causas del fallo son las del ENARM y en pregrado nadie las lee, así que ahí no se preguntan. Se pasa
      // directo a la sanguijuela, si la hay, o a la tarjeta que sigue
      if (isPregradoBuild()) {
        if (becameLeech) setStep('leech');
        else next(removed, [...queue, card.id]);
        return;
      }
      setPendingCause(card.id);
      setStep('cause');
      return;
    }
    next();
  };

  const reportCause = async (cause: Cause | null) => {
    if (cause && pendingCause) {
      await api.recordEvent(
        createEvent('cause_reported', { targetKind: 'card', targetId: pendingCause, cause }, ctx()),
      );
    }
    setPendingCause(null);
    if (leech) setStep('leech');
    else next();
  };

  const closeLeech = (skipped: ReadonlySet<string> = removed) => {
    setLeech(null);
    next(skipped);
  };

  const suspendLeech = async () => {
    if (!leech) return;
    setLeechBusy(true);
    try {
      await setSuspended(api, { id: user.id, timeZone: user.timeZone }, [leech.cardId], true, {
        reason: 'leech',
      });
      const skipped = new Set(removed).add(leech.cardId);
      setRemoved(skipped);
      closeLeech(skipped);
    } finally {
      setLeechBusy(false);
    }
  };

  const showAnswer = () => {
    revealedAt.current = clock();
    setStep('back');
  };

  // Todo el repaso con el teclado (D-087). Espacio o Enter muestra la respuesta, 1 a 4 califican y
  // Espacio o Enter en la respuesta es Bien. Tras fallar, 1 a 7 eligen el motivo y Espacio omite
  // Datos de la sanguijuela que se está atendiendo. Solo las tarjetas del propio alumno se editan
  const leechCard = leech ? cardById.get(leech.cardId) : undefined;
  const leechNote = leechCard ? noteById.get(leechCard.noteId) : undefined;
  const canEditLeech =
    leechCard !== undefined &&
    leechNote !== undefined &&
    leechNote.origin !== 'preloaded' &&
    !isFromOutline(leechNote) &&
    editableDecks.has(leechCard.deckId);
  const keys: Record<string, () => void> = {};
  if (step === 'confidence') {
    (['dont_know', 'unsure', 'sure'] as Confidence[]).forEach((value, index) => {
      keys[String(index + 1)] = () => {
        setConfidence(value);
        setStep('front');
      };
    });
  } else if (step === 'front') {
    keys.space = showAnswer;
    keys.enter = showAnswer;
  } else if (step === 'back') {
    RATING_ORDER.forEach((rating, index) => {
      keys[String(index + 1)] = () => {
        void rate(rating);
      };
    });
    keys.space = () => {
      void rate('good');
    };
    keys.enter = keys.space;
  } else if (step === 'leech' && leech) {
    keys['1'] = () => {
      void suspendLeech();
    };
    if (canEditLeech) {
      keys['2'] = () => {
        const deck = editableDecks.get(leechCard.deckId);
        if (deck) setEditing({ deck, noteId: leechNote.id, advance: true });
      };
    }
    const keep = () => {
      closeLeech();
    };
    keys.space = keep;
    keys.enter = keep;
    keys.escape = keep;
  } else if (step === 'cause') {
    (Object.keys(t.review.causes) as Cause[]).forEach((cause, index) => {
      keys[String(index + 1)] = () => {
        void reportCause(cause);
      };
    });
    const skip = () => {
      void reportCause(null);
    };
    keys.space = skip;
    keys.enter = skip;
    keys.escape = skip;
  }
  useShortcuts(
    keys,
    card !== undefined && step !== 'done' && !study.paused && editing === null && !settingsOpen,
  );

  // Al voltear, el foco pasa a la respuesta, y al seguir, a la pregunta nueva. El botón que se tocó ya no está, así que
  // sin esto el lector de pantalla se queda sin lugar. No le quita el foco a nada más de la pantalla
  const questionRef = useRef<HTMLDivElement>(null);
  const answerRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const active = document.activeElement;
    const free =
      active === null || active === document.body || active.closest('[data-tarjeta]') !== null;
    if (!free) return;
    if (step === 'front' || step === 'confidence') questionRef.current?.focus();
    else if (step === 'back') answerRef.current?.focus();
  }, [position, step]);

  const extras = (
    <>
      <PomodoroNotice session={session} />
      {study.paused ? (
        <StudyPausedDialog
          minutes={study.pausedActiveMs / 60000}
          onResume={study.resume}
          onFinish={() => {
            study.resume();
            void finish();
          }}
        />
      ) : null}
    </>
  );
  // La sesión no lleva las pestañas de Estudio, para que la tarjeta quede sola. El título de la pantalla es para el
  // lector de pantalla y la pestaña del navegador
  const screenTitle = (
    <>
      <title>{t.app.documentTitle(t.screens.review.title)}</title>
      <h1 tabIndex={-1} className="sr-only">
        {t.screens.review.title}
      </h1>
    </>
  );

  if (step === 'done' || !card || !note) {
    return (
      <>
        {screenTitle}
        <StudyTabs />
        {extras}
        <SessionClosing
          session={session}
          cards={allCards}
          reviewed={reviewed}
          ratings={tally}
          activeMs={finishedMs}
          remaining={queue.slice(position).filter((id) => !removed.has(id)).length}
          xpGained={xpGained}
          onContinue={onChangeSelection}
        />
      </>
    );
  }

  const now = new Date();
  const state = states.get(card.id) ?? null;
  const isNew = state === null || state.state === 'new';
  const reveal = step === 'back' || step === 'cause' || step === 'leech';
  const { front, back } = cardFaces(note, card.ordinal);
  const leechBefore = isLeech(state, config.thresholds);
  const preview = reveal ? previewReview(state, now, config, cardId) : null;
  const suggestions = leech ? leechSuggestions(checkCardQuality(draftOf(note))) : [];
  // Días completos que lleva vencida una tarjeta ya programada. Las nuevas no vencen
  const overdueDays = isNew
    ? 0
    : Math.floor((now.getTime() - new Date(state.due).getTime()) / DAY_MS);
  const branch = branches.get(card.id) ?? null;
  const deckName = deckNames.get(card.deckId) ?? '';
  // Acciones sobre esta tarjeta. Editar solo las del propio alumno, y abrir el apunte si sale de uno
  const editableDeck = editableDecks.get(card.deckId);
  const canEditCard =
    editableDeck !== undefined && note.origin !== 'preloaded' && !isFromOutline(note);
  const outlineId = isFromOutline(note) ? note.outlineId : (note.sourceOutlineId ?? null);
  // La tarjeta que nació en una clase de pregrado lleva de vuelta a su minuto. La clase revisa el acceso por su cuenta
  const lessonAt = isPregradoBuild() ? (note.lessonAt ?? null) : null;
  const actionClass =
    'flex min-h-touch items-center gap-2.5 rounded-md text-sm font-semibold text-fg hover:text-primary-ink';
  const actionIconClass =
    'flex size-8 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary-ink [&_svg]:size-4';

  const left = counters.new + counters.learning + counters.review;

  return (
    <>
      {screenTitle}
      <div className="flex flex-col gap-2.5">
        <div className="flex items-center justify-between gap-3">
          <p className="font-semibold tabular-nums">
            {t.review.progress(position + 1, queue.length)}
          </p>
          <div className="flex items-center gap-1 sm:gap-2">
            <Button
              variant="ghost"
              size="sm"
              className="min-h-touch px-3"
              // En el teléfono solo se ve el ícono, así que el nombre va en la etiqueta (axe, button-name)
              aria-label={t.reviewSetup.change}
              onClick={() => {
                // Lo calificado ya quedó en la bitácora. Solo se cierra la sesión y se vuelve a elegir
                void finish({ celebrate: false }).then(onChangeSelection);
              }}
            >
              <Shuffle aria-hidden />
              <span className="hidden sm:inline">{t.reviewSetup.change}</span>
            </Button>
            <Button
              variant="secondary"
              size="sm"
              className="min-h-touch"
              onClick={() => {
                void finish();
              }}
            >
              {t.review.finish}
            </Button>
          </div>
        </div>
        <SteadyProgressBar
          value={position}
          max={queue.length}
          label={t.review.progressLabel}
          className="h-2"
        />
      </div>
      {extras}
      {/* Lo que cambia sin mover el foco, para el lector de pantalla */}
      <p role="status" className="sr-only">
        {step === 'back' ? reviewStudyText.session.revealed : lastRated}
      </p>
      {/* En el teléfono es una columna, la tarjeta, luego calificar fijo abajo y al final lo demás. En computadora la
          tarjeta toma casi todo el ancho y lo demás va en una columna angosta */}
      <div className="flex flex-col gap-5 lg:grid lg:grid-cols-[minmax(0,1fr)_18rem] lg:items-start lg:gap-x-8">
        <div data-tarjeta className="flex min-w-0 flex-col gap-4">
          <CardPile behind={left - 1}>
            <Card
              key={position}
              lift={false}
              aria-label={t.review.deck(deckName)}
              className={cn(
                'flex min-h-[min(24rem,46dvh)] flex-col gap-5 rounded-xl p-5 sm:min-h-[clamp(16rem,calc(100dvh-25.5rem),28rem)] sm:px-10 sm:py-8',
                reveal ? 'animate-card-turn' : 'animate-card-next',
              )}
            >
              <div className="flex flex-wrap items-center gap-2">
                {branch ? (
                  <BranchBadge branch={branch}>
                    <span aria-hidden className="size-2 rounded-full bg-current" />
                    {t.branchNames[branch] ?? branch}
                  </BranchBadge>
                ) : null}
                <Badge variant={isNew ? 'info' : 'neutral'}>
                  {isNew ? t.review.newCard : t.review.reviewCard}
                </Badge>
                {isQuestionNote(note) ? (
                  <Badge variant="warning">{t.review.errorCard}</Badge>
                ) : null}
                {leechBefore ? <Badge variant="warning">{t.review.leech.badge}</Badge> : null}
                {isAiNote(note) ? <Badge variant="warning">{t.aiCards.draftLabel}</Badge> : null}
                <span className="text-sm text-fg-muted">{deckName}</span>
                {overdueDays > 0 ? (
                  <span className="text-sm text-fg-muted sm:ml-auto">
                    {t.review.overdueSince(overdueDays)}
                  </span>
                ) : null}
              </div>
              <div
                ref={questionRef}
                tabIndex={-1}
                role="group"
                aria-label={reviewStudyText.session.question}
                className="scroll-mt-24 outline-none"
              >
                <CardHtml
                  html={front}
                  className="max-w-prose text-4xl leading-snug font-bold text-heading sm:text-5xl sm:leading-snug"
                />
              </div>
              {reveal ? (
                <div
                  ref={answerRef}
                  tabIndex={-1}
                  role="group"
                  aria-labelledby="respuesta-titulo"
                  className="flex scroll-mb-40 flex-col gap-3 border-t border-line-strong pt-5 outline-none"
                >
                  <p id="respuesta-titulo" className="text-sm font-semibold text-primary-ink">
                    {t.review.answer}
                  </p>
                  <CardHtml html={back} className="max-w-prose text-2xl leading-relaxed" />
                  {note.sourceQuote ? (
                    <p className="max-w-prose text-sm leading-relaxed text-fg-muted italic">
                      {isQuestionNote(note) ? t.review.sourceBank : t.review.sourceLabel} “
                      {note.sourceQuote}”{note.sourceTitle ? ` (${note.sourceTitle})` : ''}
                    </p>
                  ) : null}
                </div>
              ) : null}
            </Card>
          </CardPile>

          {note.controversy ? (
            <ControversySignal
              controversy={note.controversy}
              onVerify={async () => {
                await resolveControversy(api, user, note.id, 'verified');
              }}
              {...(editableDeck
                ? {
                    onEdit: () => {
                      setEditing({ deck: editableDeck, noteId: note.id, advance: true });
                    },
                  }
                : {})}
            />
          ) : null}

          {timerRuns ? (
            <CardTimerBar
              remainingMs={timer.remainingMs}
              totalSeconds={settings.cardTimer.seconds}
              expired={timer.expired}
            />
          ) : null}

          {step === 'leech' && leech ? (
            <LeechPanel
              lapses={leech.lapses}
              suggestions={suggestions}
              canEdit={canEditLeech}
              outlineId={isFromOutline(note) ? note.outlineId : null}
              busy={leechBusy}
              onSuspend={() => {
                void suspendLeech();
              }}
              onEdit={() => {
                if (editableDeck)
                  setEditing({ deck: editableDeck, noteId: note.id, advance: true });
              }}
              onKeep={() => {
                closeLeech();
              }}
            />
          ) : step === 'cause' ? (
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-1 font-medium">{t.review.causeQuestion}</legend>
              <div className="grid gap-2 sm:grid-cols-2">
                {(Object.keys(t.review.causes) as Cause[]).map((cause) => (
                  <Button
                    key={cause}
                    variant="secondary"
                    className="justify-start"
                    onClick={() => {
                      void reportCause(cause);
                    }}
                  >
                    {t.review.causes[cause]}
                  </Button>
                ))}
              </div>
              <Button
                variant="ghost"
                className="self-start"
                aria-keyshortcuts="Space Enter Escape"
                onClick={() => {
                  void reportCause(null);
                }}
              >
                {t.review.skipCause}
              </Button>
              <KeyHint>
                <Kbd>1</Kbd> a <Kbd>{Object.keys(t.review.causes).length}</Kbd>{' '}
                {t.review.keys.cause} · <Kbd>{t.review.keys.space}</Kbd> {t.review.keys.skip}
              </KeyHint>
            </fieldset>
          ) : (
            // Confianza, revelar y calificar, siempre a la mano en el teléfono (D-078)
            // En computadora también se queda a la vista cuando la tarjeta es más alta que la ventana
            <ActionDock className="lg:sticky lg:bottom-0 lg:bg-canvas lg:py-3">
              {step === 'confidence' ? (
                <>
                  <p className="text-sm font-semibold text-fg-muted">
                    {t.review.confidenceQuestion}
                  </p>
                  <div className="grid grid-cols-3 gap-2">
                    {(['dont_know', 'unsure', 'sure'] as Confidence[]).map((value, index) => (
                      <Button
                        key={value}
                        variant="secondary"
                        aria-keyshortcuts={String(index + 1)}
                        onClick={() => {
                          setConfidence(value);
                          setStep('front');
                        }}
                      >
                        {t.review.confidence[value]}
                      </Button>
                    ))}
                  </div>
                  <KeyHint>
                    <Kbd>1</Kbd> a <Kbd>3</Kbd> {t.review.keys.confidence}
                  </KeyHint>
                </>
              ) : null}

              {/* Voltear y calificar miden lo mismo, así la pantalla no brinca entre uno y otro */}
              {step === 'front' ? (
                <>
                  <p className="text-sm font-semibold text-fg-muted">
                    {reviewStudyText.session.think}
                  </p>
                  <Button
                    size="lg"
                    className="h-18 rounded-lg"
                    aria-keyshortcuts="Space Enter"
                    onClick={showAnswer}
                  >
                    {t.review.show}
                  </Button>
                  <KeyHint>
                    <Kbd>{t.review.keys.space}</Kbd> {t.review.keys.show}
                  </KeyHint>
                </>
              ) : null}

              {step === 'back' && preview ? (
                <>
                  <p aria-hidden className="text-sm font-semibold text-fg-muted">
                    {t.review.rateQuestion}
                  </p>
                  <RatingBar
                    intervals={{
                      again: intervalLabel(preview.again.state, now),
                      hard: intervalLabel(preview.hard.state, now),
                      good: intervalLabel(preview.good.state, now),
                      easy: intervalLabel(preview.easy.state, now),
                    }}
                    onRate={(rating) => {
                      void rate(rating);
                    }}
                  />
                  <KeyHint>
                    <Kbd>1</Kbd> a <Kbd>4</Kbd> {t.review.keys.rate},{' '}
                    <Kbd>{t.review.keys.space}</Kbd> {reviewStudyText.session.spaceIsGood}
                  </KeyHint>
                </>
              ) : null}
              {saveFailed ? (
                <p role="alert" className="text-sm font-semibold text-danger">
                  {reviewStudyText.session.saveFailed}
                </p>
              ) : null}
            </ActionDock>
          )}
        </div>

        <aside className="flex min-w-0 flex-col gap-4">
          <SteadyStatsCard
            done={reviewed}
            good={tally.good + tally.easy}
            again={tally.again}
            counters={counters}
            current={counterKindOf(state)}
            activeMs={study.activeMs}
            xpText={lastXp > 0 && !focus && !isPregradoBuild() ? t.review.xpGained(lastXp) : ''}
          />
          <SteadyPomodoroCard session={session} onOpenSettings={onOpenSettings} />
          {canEditCard || outlineId || lessonAt ? (
            <Card aria-labelledby="acciones-tarjeta" className="flex flex-col gap-1">
              <CardTitle id="acciones-tarjeta">{t.review.actions.title}</CardTitle>
              {canEditCard ? (
                <button
                  type="button"
                  className={actionClass}
                  onClick={() => {
                    setEditing({ deck: editableDeck, noteId: note.id, advance: false });
                  }}
                >
                  <span aria-hidden className={actionIconClass}>
                    <Pencil />
                  </span>
                  {t.review.actions.edit}
                </button>
              ) : null}
              {outlineId ? (
                <Link
                  to={`${screenPath('outlines')}?apunte=${encodeURIComponent(outlineId)}`}
                  className={actionClass}
                >
                  <span aria-hidden className={actionIconClass}>
                    <BookOpen />
                  </span>
                  {t.review.actions.outline}
                </Link>
              ) : null}
              {lessonAt ? (
                <Link to={lessonPath(lessonAt.lessonId, lessonAt)} className={actionClass}>
                  <span aria-hidden className={actionIconClass}>
                    <PlayMark />
                  </span>
                  {t.lanes.lessonStudy.review.seeInLesson(formatLessonClock(lessonAt.seconds))}
                </Link>
              ) : null}
            </Card>
          ) : null}
        </aside>
      </div>
      {editing ? (
        <DeckEditorDialog
          session={session}
          deck={editing.deck}
          initialNoteId={editing.noteId}
          onClose={() => {
            const { advance } = editing;
            setEditing(null);
            if (advance) closeLeech();
          }}
        />
      ) : null}
    </>
  );
});

/** El cierre con lo que toca mañana y la racha. Lee la bitácora al día, por eso va aparte de la sesión */
function SessionClosing({
  session,
  cards,
  xpGained,
  ...summary
}: Pick<
  ComponentProps<typeof SessionSummary>,
  'reviewed' | 'ratings' | 'activeMs' | 'remaining' | 'onContinue'
> & {
  session: ReadySession;
  /** Todas las tarjetas activas, no solo las de la sesión */
  cards: readonly CardEntity[];
  xpGained: number;
}) {
  const events = use(LiveEventsContext);
  const focus = useFocusMode();
  const { user, settings } = session;
  const forecast = cardsForecast({
    cards,
    activeCardIds: new Set(cards.map((entry) => entry.id)),
    events,
    session,
    now: new Date(),
  });
  return (
    <SessionSummary
      {...summary}
      // Los XP no se ven en ninguna pantalla de pregrado, así que ahí el cierre solo cuenta las tarjetas
      body={
        focus || isPregradoBuild()
          ? t.b7.focusMode.reviewDone(summary.reviewed)
          : t.review.doneBody(summary.reviewed, xpGained)
      }
      tomorrow={{ due: forecast.dueTomorrow, scheduled: forecast.scheduled }}
      studyDays={
        isPregradoBuild() || !focus
          ? buildSnapshot({ events, user, settings, now: new Date() }).streak.current
          : null
      }
    />
  );
}
