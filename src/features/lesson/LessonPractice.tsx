// Practicar las tarjetas de la clase dentro de su panel (D3). Ocupa el lugar de las pestañas mientras dura, para que la
// tarjeta y sus botones tengan espacio, y al salir todo queda como estaba. El repaso es el de siempre. Usa el mismo motor
// de la sesión (useReviewSession) y guarda los mismos eventos, así lo que se practica aquí cuenta para cuándo vuelve cada
// tarjeta y para el avance del alumno. Salen todas las de la clase, toquen hoy o no, como al repasar por tema
import { Check, X } from 'lucide-react';
import { memo, useEffect, useRef, useState, type RefObject } from 'react';
import { htmlToText } from '@/data/content/plainText';
import { useDataApi } from '@/data/context';
import { useLiveData } from '@/data/hooks';
import { isLive, type Card as CardEntity, type Deck, type Note } from '@/data/schemas/decks';
import type { AppEvent } from '@/data/schemas/events';
import { errorOwnerKey } from '@/data/usecases/errorCards';
import { lessonStudyIds, type LessonContext } from '@/data/usecases/lessonStudy';
import { draftOf, isFromOutline } from '@/data/usecases/manualDecks';
import { checkCardQuality } from '@/engines/cardQuality';
import { previewReview } from '@/engines/fsrs';
import { leechSuggestions } from '@/engines/leech';
import type { LessonMoment, MomentMap } from '@/engines/lessonMoments';
import { t } from '@/i18n/es-MX';
import { lessonStudyPanelText } from '@/i18n/lanes/lessonStudyPanel';
import { reviewStudyText } from '@/i18n/reviewStudy';
import { cn } from '@/ui/cn';
import { Button } from '@/ui/components/button';
import { ProgressBar } from '@/ui/components/progress-bar';
import { LoadingState } from '@/ui/states/states';
import { CardTimerBar } from '../review/CardTimerBar';
import { LeechPanel } from '../review/LeechPanel';
import { intervalLabel } from '../review/queue';
import { useReviewCards, useReviewSource, type ReviewSource } from '../review/reviewContent';
import { InlineCardEditor } from '../review/session/InlineCardEditor';
import { RatingButtons } from '../review/session/RatingButtons';
import { useSessionEvents } from '../review/session/sessionEvents';
import {
  CONFIDENCE_ORDER,
  useReviewSession,
  type ReviewSessionInput,
} from '../review/session/useReviewSession';
import { useTapGuard } from '../review/session/useTapGuard';
import { cardFaces, type CardFaces } from '../review/study';
import { CardHtml } from '../shared/CardHtml';
import type { ReadySession } from '../shared/RequireSession';
import { StudyPausedDialog } from '../shared/StudyPausedDialog';
import { ToolsGate } from '../shared/ToolsGate';
import { useShortcuts } from '../shared/useShortcuts';
import type { UseToolsAccessOptions } from '../shared/useToolsAccess';
import { useLessonClock } from '../video/useLessonClock';
import { cardMoment } from './cardMoment';
import { MomentButton } from './MomentButton';
import { notePreview } from './notePreview';

const text = lessonStudyPanelText.practice;
const sessionText = reviewStudyText.session;

interface PracticeFrame {
  /** Cómo dice el botón para regresar, según de dónde se abrió */
  backLabel: string;
  onClose: () => void;
}

/** Las primeras palabras de la pregunta, para nombrar el botón de su minuto */
const previewOf = (html: string) => notePreview(htmlToText(html).replace(/\s+/g, ' ').trim());

interface PracticeProps extends PracticeFrame {
  session: ReadySession;
  /** Debe ser estable entre pinturas */
  context: LessonContext;
}

export function LessonPractice({
  toolsOptions,
  ...props
}: PracticeProps & {
  /** Cambia solo en pruebas */
  toolsOptions?: UseToolsAccessOptions;
}) {
  // El botón que la abrió ya no está a la vista, así que el foco llega aquí. En cuanto hay una tarjeta pasa a su pregunta
  const root = useRef<HTMLElement | null>(null);
  useEffect(() => {
    root.current?.focus({ preventScroll: true });
    // En el teléfono se abre desde el pie de una lista larga. jsdom no trae scrollIntoView
    if (typeof root.current?.scrollIntoView === 'function') {
      root.current.scrollIntoView({ block: 'nearest' });
    }
  }, []);

  return (
    <section
      ref={root}
      tabIndex={-1}
      data-tarjeta=""
      aria-label={text.title}
      className="flex min-h-[24rem] flex-1 scroll-mt-[calc(var(--spacing-app-bar)+var(--lesson-video-height,0px)+0.5rem)] flex-col gap-3 outline-none lesson-wide:min-h-0 lesson-wide:scroll-mt-0 lesson-wide:overflow-y-auto lesson-wide:p-4"
    >
      <ToolsGate
        userId={props.session.user.id}
        tool="repasar"
        header={<PracticeHead onClose={props.onClose} />}
        {...(toolsOptions ? { options: toolsOptions } : {})}
      >
        <PracticeLoader {...props} />
      </ToolsGate>
    </section>
  );
}

function PracticeLoader({ session, context, backLabel, onClose }: PracticeProps) {
  const { repos } = useDataApi();
  const userId = session.user.id;
  const source = useReviewSource(session);
  const lesson = useLiveData(async () => {
    const ids = lessonStudyIds(await errorOwnerKey({ repos }, userId), context);
    const outline = await repos.outlines.get(ids.outlineId);
    return { ...ids, moments: outline?.moments ?? {} };
  }, [repos, userId, context]);
  if (source === undefined || lesson === undefined) {
    return (
      <>
        <PracticeHead onClose={onClose} />
        <LoadingState label={text.loading} />
      </>
    );
  }
  return (
    <PracticeReady
      session={session}
      source={source}
      lessonDeckId={lesson.lessonDeckId}
      outlineId={lesson.outlineId}
      moments={lesson.moments}
      backLabel={backLabel}
      onClose={onClose}
    />
  );
}

function PracticeHead({
  onClose,
  progress,
}: {
  onClose: () => void;
  progress?: { at: number; of: number };
}) {
  return (
    <div className="flex min-h-touch items-center gap-3 lesson-wide:min-h-9">
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label={text.close}
        title={text.close}
        aria-keyshortcuts="Escape"
        className="-ml-2 text-fg-muted hover:text-fg lesson-wide:size-9 lesson-wide:pointer-coarse:size-touch"
        onClick={onClose}
      >
        <X aria-hidden />
      </Button>
      {progress ? (
        <>
          <ProgressBar
            value={progress.at}
            max={progress.of}
            label={t.review.progressLabel}
            className="h-1 flex-1 bg-primary-soft-hover"
          />
          <p className="shrink-0 text-sm font-semibold text-fg-muted tabular-nums">
            {text.step(Math.min(progress.at + 1, progress.of), progress.of)}
          </p>
        </>
      ) : null}
    </div>
  );
}

interface ReadyProps extends PracticeFrame {
  session: ReadySession;
  outlineId: string;
  moments: MomentMap;
}

function PracticeReady({
  source,
  lessonDeckId,
  ...rest
}: ReadyProps & { source: ReviewSource; lessonDeckId: string }) {
  const { cards, editableDecks } = useReviewCards(rest.session, source);
  // Las tarjetas se fijan al abrir. Una que se agregue mientras tanto sale la próxima vez
  const [practiced] = useState(() => cards.filter((card) => card.deckId === lessonDeckId));
  const { initialEvents, latestEvents } = useSessionEvents(source.events);
  if (practiced.length === 0) {
    return (
      <>
        <PracticeHead onClose={rest.onClose} />
        <PracticeEnd title={text.none} body={text.noneBody} {...rest} />
      </>
    );
  }
  return (
    <ActivePractice
      {...rest}
      cards={practiced}
      notes={source.content.notes}
      editableDecks={editableDecks}
      initialEvents={initialEvents}
      latestEvents={latestEvents}
    />
  );
}

/** El final, o que no había nada que practicar. El foco llega al título para que se lea */
function PracticeEnd({
  title,
  body,
  done = false,
  backLabel,
  onClose,
}: PracticeFrame & { title: string; body: string; done?: boolean }) {
  const heading = useRef<HTMLHeadingElement | null>(null);
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
  }, []);
  return (
    <div className="animate-rise flex flex-1 flex-col items-center justify-center gap-2 px-2 text-center">
      {done ? (
        <span
          aria-hidden
          className="mb-1 inline-flex size-12 items-center justify-center rounded-[0.875rem] bg-primary-soft text-primary-ink"
        >
          <Check className="size-6" />
        </span>
      ) : null}
      <h2
        ref={heading}
        tabIndex={-1}
        className="text-xl font-bold text-balance text-heading outline-none"
      >
        {title}
      </h2>
      <p className="max-w-[38ch] text-fg-muted">{body}</p>
      <Button type="button" className="mt-3" onClick={onClose}>
        {backLabel}
      </Button>
    </div>
  );
}

/** La tarjeta. Al voltearla la pregunta se achica y la respuesta toma su lugar. Arriba va el minuto de la clase del que salió */
function PracticeCard({
  faces,
  at,
  revealed,
  questionRef,
  answerRef,
  onReveal,
}: {
  faces: CardFaces;
  at: LessonMoment | null;
  revealed: boolean;
  questionRef: RefObject<HTMLDivElement | null>;
  answerRef: RefObject<HTMLDivElement | null>;
  /** Tocarla es un atajo del botón de abajo, que es el que usa el teclado. null si ya se volteó */
  onReveal: (() => void) | null;
}) {
  const clock = useLessonClock();
  return (
    <div
      className={cn(
        // Blanca y con borde, para que no se confunda con una nota
        'flex min-h-56 flex-1 flex-col rounded-lg border border-line bg-surface px-4 py-3',
        revealed ? 'animate-card-turn' : 'animate-card-next',
        onReveal ? 'cursor-pointer' : null,
      )}
      onClick={(event) => {
        if (!onReveal) return;
        if (event.target instanceof Element && event.target.closest('button, a')) return;
        if ((window.getSelection()?.toString() ?? '') !== '') return;
        onReveal();
      }}
    >
      {at ? (
        <div className="flex justify-end">
          <MomentButton
            moment={at}
            canSeek={clock.available}
            onSeek={(moment) => {
              clock.seek(moment);
            }}
            spokenSuffix={previewOf(faces.front)}
            withIcon
          />
        </div>
      ) : null}
      <div className="flex flex-1 flex-col items-center justify-center gap-3 py-3 text-center wrap-anywhere">
        <div
          ref={questionRef}
          tabIndex={-1}
          role="group"
          aria-label={sessionText.question}
          className="max-w-full outline-none"
        >
          <CardHtml
            html={faces.front}
            className={cn(
              'text-balance [&_li]:text-left',
              revealed
                ? 'text-base leading-normal font-semibold text-fg-muted'
                : 'text-[1.375rem] leading-tight font-bold tracking-tight text-heading',
            )}
          />
        </div>
        {revealed ? (
          <div
            ref={answerRef}
            tabIndex={-1}
            role="group"
            aria-label={t.review.answer}
            className="max-w-full outline-none"
          >
            <CardHtml
              html={faces.back}
              className="text-xl leading-snug font-semibold text-balance text-fg [&_li]:text-left"
            />
          </div>
        ) : null}
      </div>
    </div>
  );
}

/** Con un menú del encabezado abierto las teclas son del menú */
const menuIsOpen = () => document.querySelector('[role="menu"]') !== null;

/** Solo se vuelve a pintar cuando cambia algo de la práctica, no con cada evento que se guarda */
const ActivePractice = memo(function ActivePractice({
  session,
  cards,
  notes,
  editableDecks,
  initialEvents,
  latestEvents,
  outlineId,
  moments,
  backLabel,
  onClose,
}: ReadyProps & {
  cards: CardEntity[];
  notes: Note[];
  editableDecks: ReadonlyMap<string, Deck>;
  initialEvents: AppEvent[];
  latestEvents: ReviewSessionInput['latestEvents'];
}) {
  const { repos } = useDataApi();
  const review = useReviewSession({
    session,
    cards,
    mode: 'topic',
    notes,
    editableDecks,
    initialEvents,
    latestEvents,
    recordOnLeave: true,
  });
  const { card, note, step, position, queue, editing, setEditing, leech, study, timer } = review;
  const tooSoon = useTapGuard(step);

  const keys: Record<string, () => void> = { ...review.keys };
  // En una tarjeta que se olvida seguido Escape ya la deja como está
  if (!('escape' in keys)) keys.escape = onClose;
  const guarded = Object.fromEntries(
    Object.entries(keys).map(([key, action]) => [
      key,
      () => {
        if (!menuIsOpen()) action();
      },
    ]),
  );
  useShortcuts(guarded, review.keysActive);

  const paused = study.paused ? (
    <StudyPausedDialog
      minutes={study.pausedActiveMs / 60000}
      onResume={study.resume}
      onFinish={() => {
        study.resume();
        void review.finish();
      }}
    />
  ) : null;

  if (step === 'done' || !card || !note) {
    // Una que se olvidó vuelve al final de la cola, así que sale dos veces. Se cuentan tarjetas y no veces
    const seen = queue.slice(0, position);
    const practiced = new Set(seen).size;
    const forgotten = new Set(seen.filter((id) => queue.indexOf(id) !== queue.lastIndexOf(id)))
      .size;
    return (
      <>
        {paused}
        {practiced === 0 ? (
          <PracticeEnd
            title={text.none}
            body={text.noneBody}
            backLabel={backLabel}
            onClose={onClose}
          />
        ) : (
          <PracticeEnd
            done
            title={text.done(practiced)}
            body={
              forgotten === 0
                ? reviewStudyText.summary.allRecalled
                : `${reviewStudyText.summary.recalled(practiced - forgotten, practiced)}. ${reviewStudyText.summary.againBody(forgotten)}`
            }
            backLabel={backLabel}
            onClose={onClose}
          />
        )}
      </>
    );
  }

  const now = new Date();
  const revealed = step === 'back' || step === 'leech';
  const preview =
    step === 'back'
      ? previewReview(review.states.get(card.id) ?? null, now, review.config, card.id)
      : null;

  /** Tras guardar, sigue con la que viene. Si el cambio borró la tarjeta, sale de la práctica */
  const afterEdit = async () => {
    const saved = await repos.cards.get(card.id);
    setEditing(null);
    if (saved === undefined || !isLive(saved)) review.dropCurrent();
    else review.closeLeech();
  };

  return (
    <>
      <PracticeHead onClose={onClose} progress={{ at: position, of: queue.length }} />
      {paused}
      {/* Lo que cambia sin mover el foco, para el lector de pantalla */}
      <p role="status" className="sr-only">
        {step === 'back' ? sessionText.revealed : review.lastRated}
      </p>
      {editing ? (
        <InlineCardEditor
          session={session}
          note={note}
          onSaved={afterEdit}
          onCancel={() => {
            setEditing(null);
            review.closeLeech();
          }}
        />
      ) : (
        <>
          <PracticeCard
            key={position}
            faces={cardFaces(note, card.ordinal)}
            at={cardMoment(note, outlineId, moments)}
            revealed={revealed}
            questionRef={review.questionRef}
            answerRef={review.answerRef}
            onReveal={step === 'front' ? review.showAnswer : null}
          />
          {review.timerRuns ? (
            <CardTimerBar
              remainingMs={timer.remainingMs}
              totalSeconds={session.settings.cardTimer.seconds}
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
                const deck = editableDecks.get(card.deckId);
                if (deck) setEditing({ deck, noteId: note.id, advance: true });
              }}
              onKeep={() => {
                review.closeLeech();
              }}
            />
          ) : (
            // El mismo alto para mostrar y para calificar, así nada se mueve. Queda a la vista si la tarjeta es larga
            <div className="sticky bottom-[calc(var(--spacing-nav)+env(safe-area-inset-bottom))] z-10 flex min-h-17 flex-col justify-center gap-2 bg-canvas py-1 lg:bottom-0 lesson-wide:bottom-0 lesson-wide:bg-surface short:static">
              {step === 'confidence' ? (
                <>
                  <p className="text-center text-sm font-semibold text-fg-muted">
                    {t.review.confidenceQuestion}
                  </p>
                  <div className="grid grid-cols-3 gap-2">
                    {CONFIDENCE_ORDER.map((value, index) => (
                      <Button
                        key={value}
                        type="button"
                        variant="light"
                        className="px-2"
                        aria-keyshortcuts={String(index + 1)}
                        onClick={(event) => {
                          if (!tooSoon(event)) review.chooseConfidence(value);
                        }}
                      >
                        {t.review.confidence[value]}
                      </Button>
                    ))}
                  </div>
                </>
              ) : null}
              {step === 'front' ? (
                <Button
                  type="button"
                  className="min-h-13 w-full"
                  aria-keyshortcuts="Space Enter"
                  onClick={review.showAnswer}
                >
                  {t.review.show}
                </Button>
              ) : null}
              {step === 'back' && preview ? (
                // Los mismos botones de la sesión con la letra del panel, que es angosto
                <div className="[&_button]:min-h-15 [&_button>span:first-child]:text-[0.9375rem] [&_button>span:nth-of-type(2)]:text-sm [&_kbd]:top-1 [&_kbd]:right-1.5">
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
                </div>
              ) : null}
              {review.saveFailed ? (
                <p role="alert" className="text-center text-sm font-semibold text-danger">
                  {sessionText.saveFailed}
                </p>
              ) : null}
            </div>
          )}
        </>
      )}
    </>
  );
});
