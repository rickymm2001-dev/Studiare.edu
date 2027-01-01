// La sesión de repaso de pregrado, en su propia pantalla y en el marco de enfoque. Una tarjeta al centro, el avance arriba y
// un solo lugar abajo, donde está el botón para ver la respuesta y luego los cuatro para calificar. Todo se puede hacer con
// el teclado. Lo que se va a repasar llega en el estado de la ruta (sessionRoute.ts). Salir a media sesión no pierde nada,
// porque cada calificación ya quedó guardada. El motor es useReviewSession, el mismo del ENARM
import { memo, useCallback, useMemo, useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router';
import { ScreenHeader } from '@/app/layout/ScreenHeader';
import { screenPath } from '@/app/screens';
import { useDataApi } from '@/data/context';
import { isLive, type Card as CardEntity, type Deck, type Note } from '@/data/schemas/decks';
import type { AppEvent } from '@/data/schemas/events';
import { resolveControversy } from '@/data/usecases/aiCards';
import { draftOf, isFromOutline } from '@/data/usecases/manualDecks';
import { setSuspended } from '@/data/usecases/organize';
import { checkCardQuality } from '@/engines/cardQuality';
import { counterKindOf } from '@/engines/counters';
import { isLeech, previewReview } from '@/engines/fsrs';
import { leechSuggestions } from '@/engines/leech';
import { t } from '@/i18n/es-MX';
import { shellNavText } from '@/i18n/lanes/shellNav';
import { reviewStudyText } from '@/i18n/reviewStudy';
import { Button } from '@/ui/components/button';
import { Kbd, KeyHint } from '@/ui/components/key-hint';
import { ProgressBar } from '@/ui/components/progress-bar';
import { Skeleton } from '@/ui/components/skeleton';
import { dismissToast, showToast, useToasts } from '@/ui/components/toastStore';
import { PomodoroNotice } from '../../pomodoro/Pomodoro';
import { ControversySignal } from '../../shared/ControversySignal';
import { RequireSession, type ReadySession } from '../../shared/RequireSession';
import { StudyPausedDialog } from '../../shared/StudyPausedDialog';
import { ToolsGate } from '../../shared/ToolsGate';
import { useShortcuts } from '../../shared/useShortcuts';
import { CardTimerBar } from '../CardTimerBar';
import { LeechPanel } from '../LeechPanel';
import { intervalLabel } from '../queue';
import { useReviewCards, type ReviewSource } from '../reviewContent';
import { schedulerConfig } from '../schedulerConfig';
import type { ReviewMode, ReviewSelection } from '../selection';
import { InlineCardEditor } from './InlineCardEditor';
import { LastRating, LastRatingWithUndo } from './LastRating';
import { RatingButtons } from './RatingButtons';
import { SessionCard } from './SessionCard';
import { SessionClosing } from './SessionClosing';
import { LiveEventsContext, useSessionEvents } from './sessionEvents';
import { SessionPomodoro } from './SessionPomodoro';
import {
  progressFromRouteState,
  selectionFromRouteState,
  sessionRouteState,
  withoutRated,
  type SessionProgress,
} from './sessionRoute';
import { deckStatesOf } from './deckStates';
import { buildStudyQueue, useStudySource } from './studyQueue';
import { CONFIDENCE_ORDER, useReviewSession, type ReviewSessionInput } from './useReviewSession';
import { useTapGuard } from './useTapGuard';
import { useUndoShortcut } from './useUndoShortcut';

const text = reviewStudyText.session;
const DAY_MS = 24 * 60 * 60 * 1000;

const SteadyProgressBar = memo(ProgressBar);
const SteadyPomodoro = memo(SessionPomodoro);

// El alto de la columna descuenta la barra y los márgenes del marco. En el teléfono recupera el lugar del dock, que aquí no
// sale. En una pantalla muy alta la tarjeta no crece de más
const COLUMN =
  'mx-auto flex w-full max-w-190 flex-1 flex-col gap-3 max-lg:-mb-(--spacing-nav) max-lg:min-h-[calc(100dvh-11.25rem)] sm:gap-4 lg:min-h-[min(calc(100dvh-8.25rem),48rem)] lg:flex-none';

function PreparingSession() {
  return (
    <>
      <ScreenHeader title={t.screens.review.title} />
      <div role="status" aria-live="polite" className={COLUMN}>
        <span className="sr-only">{text.preparing}</span>
        <Skeleton className="h-1 rounded-full" />
        <Skeleton className="min-h-72 flex-1 rounded-xl" />
        <Skeleton className="mx-auto h-14 w-60 rounded-full" />
      </div>
    </>
  );
}

export function ReviewSessionScreen() {
  const location = useLocation();
  const routeState: unknown = location.state;
  // La dirección sin su estado, como la de un enlace guardado, regresa a elegir
  const selection = useMemo(() => selectionFromRouteState(routeState), [routeState]);
  const progress = useMemo(() => progressFromRouteState(routeState), [routeState]);
  if (selection === null) return <Navigate to={screenPath('review')} replace />;
  return (
    <RequireSession screen="review">
      {(session) => (
        <ToolsGate
          userId={session.user.id}
          tool="repasar"
          header={<ScreenHeader title={t.screens.review.title} />}
        >
          {/* Llegar otra vez con algo distinto, como con Seguir en el aviso de otra sesión, es otra sesión */}
          <SessionLoader
            key={location.key}
            session={session}
            selection={selection}
            progress={progress}
          />
        </ToolsGate>
      )}
    </RequireSession>
  );
}

interface SessionSetup {
  session: ReadySession;
  selection: ReviewSelection;
  progress: SessionProgress | null;
}

function SessionLoader(setup: SessionSetup) {
  const { session } = setup;
  const source = useStudySource(session);
  if (source === undefined) return <PreparingSession />;
  return <SessionReady {...setup} source={source} />;
}

function SessionReady({
  session,
  selection,
  progress,
  source,
}: SessionSetup & { source: ReviewSource }) {
  const { cards, inSelection, editableDecks, deckNames } = useReviewCards(session, source);
  // Como estaban al entrar. Cambiar el estado de un mazo en otra pestaña no cambia esta sesión
  const [deckStates] = useState(() => deckStatesOf(source.content.decks, source.events));
  // Las tarjetas y la primera cola se fijan al entrar. Suspender una a media sesión no cambia las demás
  const [sessionCards] = useState(() => cards.filter((card) => inSelection(card, selection)));
  const [round, setRound] = useState<{ id: number; queue: readonly string[] }>(() => {
    const known = new Set(sessionCards.map((card) => card.id));
    const queue =
      progress?.queue?.filter((id) => known.has(id)) ??
      buildStudyQueue({
        cards: sessionCards,
        deckStates,
        events: source.events,
        config: schedulerConfig(session),
        timeZone: session.user.timeZone,
        mode: selection.mode,
      });
    // La cola del día ya descuenta lo repasado, y una que se calificó puede volver a tocar más tarde
    const resumes = selection.mode === 'topic' || progress?.queue !== undefined;
    return {
      id: 0,
      queue: progress && resumes ? withoutRated(queue, source.events, progress.startedAt) : queue,
    };
  });
  const navigate = useNavigate();
  // Salir con Escape ofrece regresar a lo que faltaba. El aviso sigue a la vista ya en Repasar
  const leave = useCallback(
    (reviewed: number, remaining: readonly string[]) => {
      // Toma el lugar de la sesión en el historial, para que Atrás no la vuelva a abrir
      void navigate(screenPath('review'), { replace: true });
      const startedAt = progress?.startedAt ?? Date.now();
      showToast({
        text: text.left(reviewed, reviewed + remaining.length),
        action: {
          label: text.resume,
          onSelect: () => {
            void navigate(shellNavText.paths.reviewSession, {
              state: sessionRouteState(selection, { startedAt, queue: remaining }),
            });
          },
        },
      });
    },
    [navigate, progress, selection],
  );
  /** Sigue con las que quedaron, como una sesión nueva */
  const goOn = useCallback((queue: readonly string[]) => {
    setRound((current) => ({ id: current.id + 1, queue }));
  }, []);
  // El cierre dice lo que toca mañana, y de un mazo en pausa no toca nada
  const expected = useMemo(
    () => cards.filter((card) => deckStates.get(card.deckId) !== 'paused'),
    [cards, deckStates],
  );
  // Sin nada que repasar, como al recargar después de terminar, se vuelve a elegir
  if (round.queue.length === 0) return <Navigate to={screenPath('review')} replace />;
  return (
    <SessionRound
      key={round.id}
      session={session}
      cards={sessionCards}
      allCards={expected}
      mode={selection.mode}
      notes={source.content.notes}
      editableDecks={editableDecks}
      deckNames={deckNames}
      liveEvents={source.events}
      startQueue={round.queue}
      onContinue={goOn}
      onLeave={leave}
    />
  );
}

interface RoundProps {
  session: ReadySession;
  cards: CardEntity[];
  /** Todas las que pueden tocar otro día, para decir en el cierre qué toca mañana */
  allCards: readonly CardEntity[];
  mode: ReviewMode;
  notes: Note[];
  editableDecks: ReadonlyMap<string, Deck>;
  deckNames: ReadonlyMap<string, string>;
  startQueue: readonly string[];
  onContinue: (remaining: readonly string[]) => void;
  /** Salir a media sesión con el teclado, con cuántas calificó y las que faltan */
  onLeave: (reviewed: number, remaining: readonly string[]) => void;
}

function SessionRound({ liveEvents, ...rest }: RoundProps & { liveEvents: AppEvent[] }) {
  const { initialEvents, latestEvents } = useSessionEvents(liveEvents);
  return (
    <LiveEventsContext value={liveEvents}>
      <ActiveSession {...rest} initialEvents={initialEvents} latestEvents={latestEvents} />
    </LiveEventsContext>
  );
}

/** Con el menú de la tarjeta abierto las teclas son del menú */
const menuIsOpen = () => document.querySelector('[role="menu"]') !== null;

/** Solo se vuelve a pintar cuando cambia algo de la sesión, no con cada evento que se guarda */
const ActiveSession = memo(function ActiveSession({
  session,
  cards,
  allCards,
  mode,
  notes,
  editableDecks,
  deckNames,
  startQueue,
  onContinue,
  onLeave,
  initialEvents,
  latestEvents,
}: RoundProps & Pick<ReviewSessionInput, 'initialEvents' | 'latestEvents'>) {
  const api = useDataApi();
  const { user, settings } = session;
  const review = useReviewSession({
    session,
    cards,
    mode,
    notes,
    editableDecks,
    initialEvents,
    latestEvents,
    startQueue,
    recordOnLeave: true,
  });
  const { card, note, step, position, queue, editing, setEditing, leech, study, timer } = review;

  const editableDeck = card ? editableDecks.get(card.deckId) : undefined;
  const canEdit =
    editableDeck !== undefined &&
    note !== undefined &&
    note.origin !== 'preloaded' &&
    !isFromOutline(note);
  const edit = (advance: boolean) => {
    if (editableDeck && note) setEditing({ deck: editableDeck, noteId: note.id, advance });
  };
  // Lo último que se suspendió, con su aviso y la calificación que había entonces
  const [suspension, setSuspension] = useState<{
    toast: number;
    resume: () => void;
    after: typeof review.lastRating;
  } | null>(null);
  const suspensionShown = useToasts(({ toasts }) =>
    toasts.some((toast) => toast.id === suspension?.toast && !toast.closing),
  );
  const suspend = async () => {
    if (!card) return;
    const cardId = card.id;
    const actor = { id: user.id, timeZone: user.timeZone };
    if (!(await review.suspendCurrent())) {
      showToast({ text: text.actionFailed });
      return;
    }
    const resume = () => {
      setSuspended(api, actor, [cardId], false).then(
        () => showToast({ text: text.undone }),
        () => showToast({ text: text.actionFailed }),
      );
    };
    const toast = showToast({
      text: text.suspended,
      action: { label: text.undo, onSelect: resume },
    });
    setSuspension({ toast, resume, after: review.lastRating });
  };

  const undoRating = async () => {
    if (review.canUndo && !(await review.undoLast())) showToast({ text: text.undoFailed });
  };

  const onCard = step === 'front' || step === 'back' || step === 'confidence';
  const canUndo = onCard && review.canUndo;
  // Z deshace lo último que se hizo. Si fue suspender, regresa esa tarjeta mientras su aviso sigue a la vista, y la
  // calificación de antes se deshace con su botón
  const resumable =
    review.undoAllowed &&
    onCard &&
    suspensionShown &&
    (review.lastRating === null || review.lastRating === suspension?.after)
      ? suspension
      : null;
  // Lo seguro que estabas sale donde estaba Mostrar respuesta, igual que las calificaciones
  const tooSoon = useTapGuard(step);
  const keys: Record<string, () => void> = { ...review.keys };
  if (onCard) {
    if (canEdit) {
      keys.e = () => {
        edit(false);
      };
    }
    keys.s = () => {
      void suspend();
    };
    keys.escape = () => {
      onLeave(review.reviewed, review.remaining);
    };
  }
  if (resumable) {
    keys.z = () => {
      dismissToast(resumable.toast);
      resumable.resume();
    };
  } else if (canUndo) {
    keys.z = () => {
      void undoRating();
    };
  }
  const guarded = Object.fromEntries(
    Object.entries(keys).map(([key, action]) => [
      key,
      () => {
        if (!menuIsOpen()) action();
      },
    ]),
  );
  useShortcuts(guarded, review.keysActive);
  useUndoShortcut(
    () => {
      guarded.z?.();
    },
    review.keysActive && (canUndo || resumable !== null),
  );

  const extras = (
    <>
      <PomodoroNotice session={session} />
      {study.paused ? (
        <StudyPausedDialog
          minutes={study.pausedActiveMs / 60000}
          onResume={study.resume}
          onFinish={() => {
            study.resume();
            void review.finish();
          }}
        />
      ) : null}
    </>
  );

  if (step === 'done' || !card || !note) {
    return (
      <>
        {extras}
        <SessionClosing
          session={session}
          cards={allCards}
          reviewed={review.reviewed}
          ratings={review.tally}
          activeMs={review.finishedMs}
          remaining={review.remaining.length}
          onContinue={() => {
            onContinue(review.remaining);
          }}
        />
      </>
    );
  }

  const now = new Date();
  const state = review.states.get(card.id) ?? null;
  const kind = counterKindOf(state);
  const revealed = step === 'back' || step === 'leech';
  const preview = step === 'back' ? previewReview(state, now, review.config, card.id) : null;
  // Días completos que lleva vencida una tarjeta ya programada. Las nuevas no vencen
  const overdueDays =
    state === null || state.state === 'new'
      ? 0
      : Math.floor((now.getTime() - new Date(state.due).getTime()) / DAY_MS);
  const { counters } = review;

  /** Tras guardar, la tarjeta sigue en su lugar con su texto nuevo. Si el cambio la borró, sale de la sesión */
  const afterEdit = async (advance: boolean) => {
    const saved = await api.repos.cards.get(card.id);
    const stillThere = saved !== undefined && isLive(saved);
    setEditing(null);
    if (!stillThere) review.dropCurrent();
    else if (advance) review.closeLeech();
  };

  return (
    <>
      <ScreenHeader
        title={t.screens.review.title}
        actions={
          <>
            <SteadyPomodoro session={session} />
            <Button
              variant="light"
              size="sm"
              className="min-h-touch lg:min-h-9"
              onClick={() => {
                void review.finish();
              }}
            >
              {t.review.finish}
            </Button>
          </>
        }
      />
      {extras}
      {/* Lo que cambia sin mover el foco, para el lector de pantalla */}
      <p role="status" className="sr-only">
        {step !== 'back'
          ? review.lastRated
          : review.backFromUndo
            ? text.ratingUndone
            : text.revealed}
      </p>
      <div className={COLUMN}>
        <div className="flex items-center gap-3.5">
          <SteadyProgressBar
            value={position}
            max={queue.length}
            label={t.review.progressLabel}
            // Con el riel gris de siempre la línea delgada casi no se veía
            className="h-1 flex-1 bg-primary-soft-hover"
          />
          <p className="shrink-0 text-base font-semibold text-fg-muted tabular-nums">
            {t.review.progress(position + 1, queue.length)}
          </p>
        </div>
        <div data-tarjeta className="flex min-w-0 flex-1 flex-col gap-3 sm:gap-4">
          <SessionCard
            key={position}
            note={note}
            ordinal={card.ordinal}
            kind={kind}
            deckName={deckNames.get(card.deckId) ?? ''}
            behind={counters.new + counters.learning + counters.review - 1}
            revealed={revealed}
            forgets={step !== 'leech' && isLeech(state, review.config.thresholds)}
            overdueDays={overdueDays}
            outlineId={isFromOutline(note) ? note.outlineId : (note.sourceOutlineId ?? null)}
            questionRef={review.questionRef}
            answerRef={review.answerRef}
            onReveal={step === 'front' && !editing ? review.showAnswer : undefined}
            onEdit={
              canEdit && onCard
                ? () => {
                    edit(false);
                  }
                : undefined
            }
            onSuspend={() => {
              void suspend();
            }}
            editor={
              editing ? (
                <InlineCardEditor
                  session={session}
                  note={note}
                  onSaved={() => afterEdit(editing.advance)}
                  onCancel={() => {
                    setEditing(null);
                    if (editing.advance) review.closeLeech();
                  }}
                />
              ) : undefined
            }
          />

          {editing ? null : (
            <>
              {note.controversy ? (
                <ControversySignal
                  controversy={note.controversy}
                  onVerify={async () => {
                    await resolveControversy(api, user, note.id, 'verified');
                  }}
                  {...(canEdit
                    ? {
                        onEdit: () => {
                          edit(step === 'leech');
                        },
                      }
                    : {})}
                />
              ) : null}
              {review.timerRuns ? (
                <CardTimerBar
                  remainingMs={timer.remainingMs}
                  totalSeconds={settings.cardTimer.seconds}
                  expired={timer.expired}
                />
              ) : null}
              {step === 'leech' && leech ? (
                <LeechPanel
                  lapses={leech.lapses}
                  suggestions={leechSuggestions(checkCardQuality(draftOf(note)))}
                  canEdit={review.canEditLeech}
                  outlineId={isFromOutline(note) ? note.outlineId : null}
                  busy={review.leechBusy}
                  onSuspend={() => {
                    void review.suspendLeech();
                  }}
                  onEdit={() => {
                    edit(true);
                  }}
                  onKeep={() => {
                    review.closeLeech();
                  }}
                />
              ) : (
                <>
                  {review.undoAllowed ? (
                    <LastRatingWithUndo
                      last={review.lastRating}
                      onUndo={
                        canUndo
                          ? () => {
                              void undoRating();
                            }
                          : undefined
                      }
                      byKey={resumable === null}
                    />
                  ) : (
                    <LastRating last={review.lastRating} />
                  )}
                  {/* El mismo lugar y el mismo alto para mostrar y para calificar. Se queda a la vista cuando la tarjeta es
                      más alta que la ventana */}
                  <div className="sticky bottom-0 z-10 -mx-1 flex min-h-17 flex-col justify-center gap-2 bg-canvas px-1 pt-1 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:min-h-16 lg:pb-1">
                    {step === 'confidence' ? (
                      <>
                        <p className="text-center text-base font-semibold text-fg-muted">
                          {t.review.confidenceQuestion}
                        </p>
                        <div className="grid grid-cols-3 gap-2">
                          {CONFIDENCE_ORDER.map((value, index) => (
                            <Button
                              key={value}
                              variant="light"
                              aria-keyshortcuts={String(index + 1)}
                              onClick={(event) => {
                                if (!tooSoon(event)) review.chooseConfidence(value);
                              }}
                            >
                              {t.review.confidence[value]}
                            </Button>
                          ))}
                        </div>
                        <KeyHint className="text-center">
                          <Kbd>1</Kbd> a <Kbd>3</Kbd> {t.review.keys.confidence}
                        </KeyHint>
                      </>
                    ) : null}
                    {step === 'front' ? (
                      <Button
                        size="lg"
                        className="min-h-14 w-full self-center sm:w-auto sm:min-w-60"
                        aria-keyshortcuts="Space Enter"
                        onClick={review.showAnswer}
                      >
                        {t.review.show}
                        <kbd
                          aria-hidden
                          className="hidden rounded border border-current/45 px-1.5 py-px font-sans text-xs font-semibold [@media(hover:hover)_and_(pointer:fine)]:inline"
                        >
                          {t.review.keys.space}
                        </kbd>
                      </Button>
                    ) : null}
                    {step === 'back' && preview ? (
                      <RatingButtons
                        intervals={{
                          again: intervalLabel(preview.again.state, now),
                          hard: intervalLabel(preview.hard.state, now),
                          good: intervalLabel(preview.good.state, now),
                          easy: intervalLabel(preview.easy.state, now),
                        }}
                        onRate={(rating) => {
                          void review.rate(rating);
                        }}
                      />
                    ) : null}
                    {review.saveFailed ? (
                      <p role="alert" className="text-center text-base font-semibold text-danger">
                        {text.saveFailed}
                      </p>
                    ) : null}
                  </div>
                </>
              )}
            </>
          )}
        </div>
      </div>
    </>
  );
});
