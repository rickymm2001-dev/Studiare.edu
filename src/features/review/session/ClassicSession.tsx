// La sesión de repaso como se ve en el ENARM, dentro de la misma pantalla de Repasar. La tarjeta va al centro, sobre la
// pila de las que faltan, con el avance arriba y calificar abajo. Esta sesión, el Pomodoro y las acciones sobre la tarjeta
// quedan a un lado. La de pregrado es ReviewSessionScreen
import { BookOpen, Pencil, Shuffle } from 'lucide-react';
import { memo, type ComponentProps, type RefObject } from 'react';
import { Link } from 'react-router';
import { useFocusMode } from '@/app/focusMode';
import { screenPath } from '@/app/screens';
import { isPregradoBuild } from '@/config/audience';
import { useDataApi } from '@/data/context';
import { isAiNote, type Card as CardEntity, type Deck, type Note } from '@/data/schemas/decks';
import type { AppEvent } from '@/data/schemas/events';
import { resolveControversy } from '@/data/usecases/aiCards';
import { draftOf, isFromOutline } from '@/data/usecases/manualDecks';
import { checkCardQuality } from '@/engines/cardQuality';
import { counterKindOf } from '@/engines/counters';
import { isLeech, previewReview } from '@/engines/fsrs';
import { leechSuggestions } from '@/engines/leech';
import { formatLessonClock, lessonPath } from '@/engines/lessonMoments';
import { t } from '@/i18n/es-MX';
import { reviewStudyText } from '@/i18n/reviewStudy';
import { cn } from '@/ui/cn';
import { ActionDock } from '@/ui/components/action-dock';
import { Badge } from '@/ui/components/badge';
import { BranchBadge } from '@/ui/components/branch-tag';
import { Button } from '@/ui/components/button';
import { Card, CardTitle } from '@/ui/components/card';
import { Kbd, KeyHint } from '@/ui/components/key-hint';
import { PlayMark } from '@/ui/components/play-mark';
import { ProgressBar } from '@/ui/components/progress-bar';
import { DeckEditorDialog } from '../../decks/DeckEditorDialog';
import { PomodoroCard, PomodoroNotice } from '../../pomodoro/Pomodoro';
import { CardHtml } from '../../shared/CardHtml';
import { ControversySignal } from '../../shared/ControversySignal';
import type { ReadySession } from '../../shared/RequireSession';
import { StudyPausedDialog } from '../../shared/StudyPausedDialog';
import { useShortcuts } from '../../shared/useShortcuts';
import { CardPile } from '../CardPile';
import { CardTimerBar } from '../CardTimerBar';
import { LeechPanel } from '../LeechPanel';
import { intervalLabel } from '../queue';
import { RatingBar } from '../RatingBar';
import type { ReviewMode } from '../selection';
import { SessionStatsCard } from '../SessionStatsCard';
import { SessionSummary } from '../SessionSummary';
import { StudyTabs } from '../StudyTabs';
import { cardFaces, isQuestionNote } from '../study';
import { LiveEventsContext, useClosingFacts, useSessionEvents } from './sessionEvents';
import { CONFIDENCE_ORDER, useReviewSession, type Cause } from './useReviewSession';

const DAY_MS = 24 * 60 * 60 * 1000;

// Lo que rodea a la tarjeta solo se vuelve a pintar si cambian sus datos. El Pomodoro lleva su propio reloj, y las cifras
// y el avance cambian al calificar, no al mostrar la respuesta
const SteadyPomodoroCard = memo(PomodoroCard);
const SteadyStatsCard = memo(SessionStatsCard);
const SteadyProgressBar = memo(ProgressBar);

/**
 * La sesión en curso. La bitácora cambia varias veces con cada calificación y la sesión no la pinta, así que aquí se
 * queda. Da la de al entrar, la más nueva para cuando se califica y la del contexto para el cierre
 */
export function ClassicSession({
  liveEvents,
  ...rest
}: Omit<ActiveSessionProps, 'initialEvents' | 'latestEvents'> & {
  /** La bitácora al día, con lo que se acaba de calificar */
  liveEvents: AppEvent[];
}) {
  const { initialEvents, latestEvents } = useSessionEvents(liveEvents);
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
  const {
    config,
    queue,
    states,
    position,
    step,
    card,
    note,
    counters,
    remaining,
    leech,
    leechBusy,
    canEditLeech,
    editing,
    setEditing,
    reviewed,
    tally,
    finishedMs,
    lastRated,
    saveFailed,
    xpGained,
    lastXp,
    study,
    timer,
    timerRuns,
    keys,
    keysActive,
    questionRef,
    answerRef,
    chooseConfidence,
    showAnswer,
    rate,
    reportCause,
    closeLeech,
    suspendLeech,
    finish,
  } = useReviewSession({
    session,
    cards,
    mode,
    notes,
    editableDecks,
    initialEvents,
    latestEvents,
  });
  useShortcuts(keys, keysActive && !settingsOpen);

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
          remaining={remaining.length}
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
  const preview = reveal ? previewReview(state, now, config, card.id) : null;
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
                    {CONFIDENCE_ORDER.map((value, index) => (
                      <Button
                        key={value}
                        variant="secondary"
                        aria-keyshortcuts={String(index + 1)}
                        onClick={() => {
                          chooseConfidence(value);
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
  const focus = useFocusMode();
  const { tomorrow, studyDays } = useClosingFacts(session, cards);
  return (
    <SessionSummary
      {...summary}
      // Los XP no se ven en ninguna pantalla de pregrado, así que ahí el cierre solo cuenta las tarjetas
      body={
        focus || isPregradoBuild()
          ? t.b7.focusMode.reviewDone(summary.reviewed)
          : t.review.doneBody(summary.reviewed, xpGained)
      }
      tomorrow={tomorrow}
      studyDays={isPregradoBuild() || !focus ? studyDays : null}
    />
  );
}
