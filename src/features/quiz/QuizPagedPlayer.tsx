// El intento de un cuestionario ya abierto, con la estructura del intento de Moodle. Una pregunta por página con sus datos
// a la izquierda, la navegación con un cuadro por pregunta, el resumen del intento y la confirmación antes de enviar. Al
// terminar muestra el resultado. Califica el servidor. Aquí solo se arman las respuestas. Con tiempo límite, al llegar a
// cero se envía solo lo contestado, una sola vez y sin pedir confirmación. Lo contestado, las marcas y la página se
// guardan en este dispositivo, por cuenta y cuestionario, para que una recarga no los borre. Se borran al enviar
import { ListOrdered } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { ScreenHeader } from '@/app/layout/ScreenHeader';
import { usePreferences } from '@/app/preferences';
import type { OpenedQuiz, QuizResult, SubmitFailure } from '@/data/catalog/quizzes';
import type { LessonContext } from '@/data/usecases/lessonStudy';
import { AttemptSummary } from '@/features/assessment/AttemptSummary';
import { QuestionInfoBox } from '@/features/assessment/QuestionInfoBox';
import { QuestionNavigator, type AttemptQuestion } from '@/features/assessment/QuestionNavigator';
import { SubmitDialog } from '@/features/assessment/SubmitDialog';
import { TimerPill } from '@/features/assessment/TimerPill';
import { assessmentText } from '@/i18n/lanes/assessment';
import { contentLaneText } from '@/i18n/lanes/content';
import { Button } from '@/ui/components/button';
import { Card } from '@/ui/components/card';
import { SideDrawer } from '@/ui/components/side-drawer';
import { DESKTOP_QUERY, useMediaQuery } from '@/ui/hooks/use-media-query';
import { recordStudyMark } from '../progress/studyMarks';
import type { SubmitQuizFn } from './loaders';
import { recordQuizScore } from './localQuizScores';
import { buildAnswers, countAnswered, isAnswered, type QuizDraft } from './quizAnswers';
import { clearQuizDraft, writeQuizDraft, type QuizPlace } from './quizDraftStore';
import { QuestionFields } from './QuizQuestionCard';
import { QuizResultView } from './QuizResultView';

const text = contentLaneText.quiz;
const nav = assessmentText.navigation;

/**
 * Cuánto se espera antes de volver a mandar solo un envío que falló al acabarse el tiempo. Crece en cada intento y el
 * último valor se repite. Solo se reintenta la falla de conexión, porque las demás no cambian con esperar
 */
const AUTO_RETRY_MS = [5_000, 15_000, 30_000, 60_000] as const;

function submitMessage(reason: SubmitFailure): string {
  switch (reason) {
    case 'rate_limited':
      return text.submitErrorRate;
    case 'already_submitted':
      return text.submitErrorAlready;
    case 'no_start':
      return text.submitErrorStart;
    case 'invalid':
      return text.submitErrorInvalid;
    case 'device':
      return text.submitErrorDevice;
    case 'no_access':
      return text.submitErrorNoAccess;
    case 'unauthorized':
      return text.submitErrorUnauthorized;
    default:
      return text.submitErrorFailed;
  }
}

export function QuizPagedPlayer({
  quiz,
  submit,
  onRestart,
  onBack,
  backLabel,
  lessonContext,
  initialDraft,
  initialPlace,
  accountId = null,
  storage,
  gradesHref,
}: {
  quiz: OpenedQuiz;
  submit: SubmitQuizFn;
  /** Vuelve a la pantalla de inicio, donde se empieza un intento nuevo */
  onRestart: () => void;
  onBack: () => void;
  backLabel?: string;
  /** La clase de donde se abrió, si se sabe. Con ella las fallas se vuelven tarjetas */
  lessonContext?: LessonContext;
  /** Las respuestas recuperadas de este dispositivo, ya revisadas contra las preguntas */
  initialDraft?: QuizDraft;
  /** Las marcas y la página recuperadas de este dispositivo */
  initialPlace?: QuizPlace;
  /** La cuenta, para guardar las respuestas a medias. Sin ella no se guardan */
  accountId?: string | null;
  /** Cambia solo en pruebas */
  storage?: Storage | null;
  /** Mis calificaciones del curso, si se sabe cuál es */
  gradesHref?: string | null;
}) {
  const [draft, setDraft] = useState<QuizDraft>(() => initialDraft ?? {});
  // Cuántas respuestas venían guardadas, para avisarlo una vez
  const [restored] = useState(() => countAnswered(quiz.questions, initialDraft ?? {}));
  const [phase, setPhase] = useState<'answering' | 'sending' | 'done'>('answering');
  const [flags, setFlags] = useState<readonly string[]>(() => initialPlace?.flags ?? []);
  const [page, setPage] = useState(initialPlace?.page ?? 0);
  // El resumen es el paso después de la última página. La página se conserva para volver a ella
  const [reviewing, setReviewing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [navOpen, setNavOpen] = useState(false);
  const wide = useMediaQuery(DESKTOP_QUERY);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const navButtonRef = useRef<HTMLButtonElement>(null);
  // Si el cajón se cerró por elegir algo, el foco va a lo elegido y no de vuelta al botón que lo abrió
  const jumpedRef = useRef(false);
  const [failure, setFailure] = useState<SubmitFailure | null>(null);
  const [timedOut, setTimedOut] = useState(false);
  const [result, setResult] = useState<QuizResult | null>(null);
  const draftRef = useRef(draft);
  const sendingRef = useRef(false);
  // El reloj envía solo una vez al llegar a cero, aunque el envío falle y la pantalla vuelva a contestar
  const autoSentRef = useRef(false);
  // Cuántas veces ha fallado el envío con el tiempo ya terminado, para espaciar los reintentos
  const [autoFailures, setAutoFailures] = useState(0);
  // Deja de guardar cuando el intento ya se envió o ya no sirve, para no revivir sus respuestas en otro
  const persistRef = useRef(true);
  const timed = quiz.secondsLeft !== null;
  // Momento en que se acaba el tiempo, calculado una vez al abrir
  const [deadline] = useState(() => Date.now() + (quiz.secondsLeft ?? 0) * 1000);
  const [left, setLeft] = useState(quiz.secondsLeft);

  const send = async (auto: boolean) => {
    if (sendingRef.current) return;
    sendingRef.current = true;
    setPhase('sending');
    setConfirming(false);
    setNavOpen(false);
    setFailure(null);
    setTimedOut(auto);
    const reply = await submit(
      quiz.id,
      buildAnswers(quiz.questions, draftRef.current),
      quiz.attemptId,
    );
    sendingRef.current = false;
    if (reply.ok) {
      persistRef.current = false;
      if (accountId !== null) clearQuizDraft(accountId, quiz.id, storage);
      recordQuizScore(quiz.id, reply.result.score);
      // Enviar un cuestionario cuenta para la racha de quien tiene la sesión en este dispositivo
      recordStudyMark(usePreferences.getState().sessionUserId ?? '', 'quiz');
      setResult(reply.result);
      setPhase('done');
      return;
    }
    if (reply.reason === 'no_start' || reply.reason === 'already_submitted') {
      // Ese inicio ya cerró. Lo contestado sigue en pantalla, pero no se guarda para otro intento
      persistRef.current = false;
      if (accountId !== null) clearQuizDraft(accountId, quiz.id, storage);
    }
    setFailure(reply.reason);
    if (auto) setAutoFailures((count) => count + 1);
    setPhase('answering');
  };
  const sendRef = useRef(send);
  useEffect(() => {
    draftRef.current = draft;
    sendRef.current = send;
  });

  // Guarda el intento en este dispositivo. Sin tiempo y sin nada contestado no hay qué retomar. Con tiempo se guarda
  // siempre, con el inicio al que pertenece y cuándo se acaba
  const { id: quizId, attemptId, questions } = quiz;
  useEffect(() => {
    if (accountId === null || !persistRef.current) return;
    if (!timed && countAnswered(questions, draft) === 0) {
      clearQuizDraft(accountId, quizId, storage);
      return;
    }
    writeQuizDraft(
      accountId,
      quizId,
      {
        attemptId,
        deadline: timed ? deadline : null,
        answers: draft,
        ...(flags.length > 0 ? { flags: [...flags] } : {}),
        ...(page > 0 ? { page } : {}),
        savedAt: Date.now(),
      },
      storage,
    );
  }, [accountId, quizId, attemptId, questions, draft, flags, page, timed, deadline, storage]);

  useEffect(() => {
    if (!timed || phase !== 'answering') return;
    const id = window.setInterval(() => {
      const remaining = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      setLeft(remaining);
      if (remaining === 0 && !autoSentRef.current) {
        autoSentRef.current = true;
        void sendRef.current(true);
      }
    }, 1000);
    return () => {
      window.clearInterval(id);
    };
  }, [timed, phase, deadline]);

  // Sin conexión al acabarse el tiempo, se vuelve a intentar con esperas cada vez más largas
  const retrying = timedOut && phase === 'answering' && failure === 'failed';
  useEffect(() => {
    if (!retrying) return;
    const wait = AUTO_RETRY_MS[Math.min(Math.max(autoFailures, 1), AUTO_RETRY_MS.length) - 1];
    const id = window.setTimeout(() => {
      void sendRef.current(true);
    }, wait);
    return () => {
      window.clearTimeout(id);
    };
  }, [retrying, autoFailures]);

  // Al empezar, al cambiar de página y al llegar al resumen el foco va al título de lo que se ve
  useEffect(() => {
    headingRef.current?.focus();
  }, [page, reviewing]);

  if (phase === 'done' && result) {
    return (
      <>
        <ScreenHeader title={quiz.title} />
        <QuizResultView
          questions={quiz.questions}
          draft={draft}
          result={result}
          onRetry={onRestart}
          onBack={onBack}
          {...(backLabel ? { backLabel } : {})}
          {...(gradesHref ? { gradesHref } : {})}
          {...(lessonContext
            ? { lessonStudy: { context: lessonContext, quiz: { id: quiz.id, title: quiz.title } } }
            : {})}
        />
      </>
    );
  }

  const total = questions.length;
  const sending = phase === 'sending';
  // El aviso de que se acabó el tiempo es solo del envío que hizo el reloj
  const autoSending = sending && timedOut;
  const items: AttemptQuestion[] = questions.map((question) => ({
    id: question.id,
    prompt: question.prompt,
    answered: isAnswered(question, draft),
    flagged: flags.includes(question.id),
  }));
  const answered = items.filter((item) => item.answered).length;
  const question = questions[page];
  const last = page === total - 1;
  const goTo = (index: number) => {
    // Mientras se envía no se cambia de pantalla, porque lo que se conteste ya no entra
    if (sending) return;
    jumpedRef.current = true;
    setNavOpen(false);
    setReviewing(false);
    setPage(index);
  };
  const finish = () => {
    jumpedRef.current = true;
    setNavOpen(false);
    setReviewing(true);
  };

  const notice =
    failure !== null ? (
      <div className="flex flex-col items-start gap-3">
        <p role="alert" className="m-0 text-base font-semibold text-danger">
          {retrying ? text.timeUpRetrying : submitMessage(failure)}
        </p>
        {failure === 'no_start' || failure === 'already_submitted' ? (
          <Button type="button" variant="secondary" onClick={onRestart}>
            {text.restart}
          </Button>
        ) : null}
      </div>
    ) : null;
  const timer =
    left !== null ? (
      <TimerPill
        secondsLeft={left}
        totalSeconds={quiz.timeLimitSeconds ?? quiz.secondsLeft ?? 0}
        compact={!wide}
        {...(wide ? { className: 'mb-5 w-full justify-center' } : {})}
      />
    ) : null;
  const navigator = (inDrawer: boolean) => (
    <QuestionNavigator
      items={items}
      current={reviewing ? null : page}
      titleHidden={inDrawer}
      onSelect={goTo}
    >
      {reviewing ? null : (
        <Button type="button" variant="secondary" disabled={sending} onClick={finish}>
          {nav.finish}
        </Button>
      )}
    </QuestionNavigator>
  );

  return (
    <>
      <ScreenHeader title={quiz.title} />
      {wide ? null : (
        // En el teléfono el reloj y la navegación se quedan a la vista, pegados bajo la barra de la app
        <div
          data-attempt-bar
          className="sticky top-app-bar z-10 -mx-5 -mt-4 flex items-center justify-between gap-3 border-b border-line bg-canvas px-5 py-2"
        >
          <Button
            ref={navButtonRef}
            type="button"
            variant="tint"
            className="min-w-0 max-sm:px-4"
            aria-haspopup="dialog"
            aria-label={`${nav.openHint}. ${nav.open(answered, total)}`}
            onClick={() => {
              jumpedRef.current = false;
              setNavOpen(true);
            }}
          >
            <ListOrdered aria-hidden />
            {/* Con reloj no caben los dos textos completos en un teléfono de menos de 360 px */}
            {timed ? (
              <>
                <span className="min-[22.5rem]:hidden">{nav.openShort(answered, total)}</span>
                <span className="max-[22.5rem]:hidden">{nav.open(answered, total)}</span>
              </>
            ) : (
              nav.open(answered, total)
            )}
          </Button>
          {timer}
        </div>
      )}
      <div className="mx-auto grid w-full max-w-[71.25rem] gap-10 max-lg:-mt-3 lg:grid-cols-[minmax(0,1fr)_18.5rem]">
        <div className="flex min-w-0 flex-col gap-5">
          {/* Solo en la página donde retoma. En las demás ya no es noticia */}
          {restored > 0 && !reviewing && page === (initialPlace?.page ?? 0) ? (
            <p role="status" className="m-0 text-sm text-fg-muted">
              {text.intro.restoredNotice(restored)}
            </p>
          ) : null}
          {reviewing || question === undefined ? (
            <AttemptSummary
              items={items}
              sending={sending}
              headingRef={headingRef}
              notice={
                autoSending ? (
                  <p role="status" className="m-0 text-base font-semibold text-fg">
                    {assessmentText.timer.sending}
                  </p>
                ) : (
                  notice
                )
              }
              onSelect={goTo}
              onBack={() => {
                setReviewing(false);
              }}
              onSubmit={() => {
                setConfirming(true);
              }}
            />
          ) : (
            // Intro en un campo de texto pasa a la siguiente página. Nunca envía el intento
            <form
              className="flex flex-col gap-5"
              noValidate
              onSubmit={(event) => {
                event.preventDefault();
                if (sending) return;
                if (last) finish();
                else goTo(page + 1);
              }}
            >
              <div className="grid gap-4 md:grid-cols-[9.5rem_minmax(0,1fr)] md:gap-6">
                <QuestionInfoBox
                  number={page + 1}
                  total={total}
                  answered={isAnswered(question, draft)}
                  graded={question.graded}
                  flagged={flags.includes(question.id)}
                  disabled={sending}
                  headingRef={headingRef}
                  onToggleFlag={() => {
                    setFlags((current) =>
                      current.includes(question.id)
                        ? current.filter((id) => id !== question.id)
                        : [...current, question.id],
                    );
                  }}
                />
                {/* La clave vuelve a armar los controles al cambiar de pregunta */}
                <div
                  key={question.id}
                  className="rounded-lg border border-transparent bg-primary-soft p-4 sm:p-6 dark:border-line dark:bg-surface"
                >
                  <QuestionFields
                    question={question}
                    value={draft[question.id]}
                    disabled={sending}
                    onChange={(value) => {
                      setDraft((current) => ({ ...current, [question.id]: value }));
                    }}
                    onClear={() => {
                      setDraft((current) =>
                        Object.fromEntries(
                          Object.entries(current).filter(([id]) => id !== question.id),
                        ),
                      );
                    }}
                  />
                </div>
              </div>
              {notice}
              <div>
                {/* Fuera del resumen solo se envía cuando se acaba el tiempo. La región existe antes que el aviso */}
                <div role="status">
                  {autoSending ? (
                    <p className="m-0 mb-3 text-base font-semibold text-fg">
                      {assessmentText.timer.sending}
                    </p>
                  ) : null}
                </div>
                {/* Mientras envía no se apagan con disabled, para que el foco no se pierda si el envío falla */}
                <div className="flex flex-wrap items-center justify-between gap-3">
                  {page > 0 ? (
                    <Button
                      type="button"
                      variant="secondary"
                      aria-disabled={sending}
                      className="aria-disabled:opacity-50"
                      onClick={() => {
                        if (!sending) goTo(page - 1);
                      }}
                    >
                      {nav.previous}
                    </Button>
                  ) : null}
                  <Button
                    type="submit"
                    aria-disabled={sending}
                    className="ml-auto aria-disabled:opacity-50"
                  >
                    {last ? nav.finish : nav.next}
                  </Button>
                </div>
              </div>
            </form>
          )}
        </div>
        {wide ? (
          // El reloj va aquí y no en la barra del título, que se va al bajar en una pregunta larga
          <aside className="sticky top-6 self-start">
            <Card>
              {timer}
              {navigator(false)}
            </Card>
          </aside>
        ) : null}
      </div>
      {wide ? null : (
        <SideDrawer
          open={navOpen}
          onClose={() => {
            setNavOpen(false);
          }}
          title={nav.title}
          icon={ListOrdered}
          closeLabel={nav.close}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            (jumpedRef.current ? headingRef : navButtonRef).current?.focus();
          }}
        >
          {navigator(true)}
        </SideDrawer>
      )}
      <SubmitDialog
        open={confirming}
        unanswered={total - answered}
        onConfirm={() => {
          void send(false);
        }}
        onCancel={() => {
          setConfirming(false);
        }}
      />
    </>
  );
}
