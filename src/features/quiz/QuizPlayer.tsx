// El reproductor de un cuestionario ya abierto. Contesta los cuatro tipos, cuenta el tiempo si lo hay, envía y
// muestra el resultado. Califica el servidor. Aquí solo se arman las respuestas. Con tiempo límite, al llegar a
// cero se envía solo lo contestado, una sola vez. Lo que se va contestando se guarda en este dispositivo, por cuenta y
// cuestionario, para que una recarga no lo borre. Se borra al enviar
import { useEffect, useRef, useState } from 'react';
import { usePreferences } from '@/app/preferences';
import type { OpenedQuiz, QuizResult, SubmitFailure } from '@/data/catalog/quizzes';
import type { LessonContext } from '@/data/usecases/lessonStudy';
import { contentLaneText } from '@/i18n/lanes/content';
import { Button } from '@/ui/components/button';
import { ProgressBar } from '@/ui/components/progress-bar';
import { buildAnswers, countAnswered, formatClock, type QuizDraft } from './quizAnswers';
import { QuizQuestionCard } from './QuizQuestionCard';
import { recordStudyMark } from '../progress/studyMarks';
import { recordQuizScore } from './localQuizScores';
import { clearQuizDraft, writeQuizDraft } from './quizDraftStore';
import { QuizResultView } from './QuizResultView';
import type { SubmitQuizFn } from './loaders';

const text = contentLaneText.quiz;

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

export function QuizPlayer({
  quiz,
  submit,
  onRestart,
  onBack,
  backLabel,
  lessonContext,
  initialDraft,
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

  // Guarda lo contestado en este dispositivo. Sin tiempo y sin nada contestado no hay qué guardar. Con tiempo se guarda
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
      { attemptId, deadline: timed ? deadline : null, answers: draft, savedAt: Date.now() },
      storage,
    );
  }, [accountId, quizId, attemptId, questions, draft, timed, deadline, storage]);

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

  if (phase === 'done' && result) {
    return (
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
    );
  }

  const total = quiz.questions.length;
  const answered = countAnswered(quiz.questions, draft);
  const sending = phase === 'sending';
  return (
    <form
      className="flex flex-col gap-5"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void send(false);
      }}
    >
      {restored > 0 ? (
        <p role="status" className="text-sm text-fg-muted">
          {text.intro.restoredNotice(restored)}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-48 flex-1 flex-col gap-1">
          <p className="text-sm text-fg-muted">{text.answered(answered, total)}</p>
          <ProgressBar value={answered} max={total} label={text.answered(answered, total)} />
        </div>
        {left !== null ? (
          <p className="text-lg font-bold tabular-nums text-heading">
            <span className="sr-only">{text.timeLeft}. </span>
            <time aria-hidden dateTime={`PT${left}S`}>
              {formatClock(left)}
            </time>
            <span className="sr-only">{formatClock(left)}</span>
          </p>
        ) : null}
      </div>
      <ol className="m-0 flex list-none flex-col gap-4 p-0">
        {quiz.questions.map((question, index) => (
          <QuizQuestionCard
            key={question.id}
            question={question}
            number={index + 1}
            total={total}
            value={draft[question.id]}
            disabled={sending}
            onChange={(value) => {
              setDraft((current) => ({ ...current, [question.id]: value }));
            }}
          />
        ))}
      </ol>
      <div className="flex flex-col items-start gap-3">
        {answered < total ? (
          <p className="text-sm text-fg-muted">{text.unansweredNote(total - answered)}</p>
        ) : null}
        {failure ? (
          <p role="alert" className="text-sm font-semibold text-danger">
            {retrying ? text.timeUpRetrying : submitMessage(failure)}
          </p>
        ) : null}
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={sending}>
            {sending ? text.submitting : text.submit}
          </Button>
          {failure === 'no_start' || failure === 'already_submitted' ? (
            <Button type="button" variant="secondary" onClick={onRestart}>
              {text.restart}
            </Button>
          ) : null}
        </div>
      </div>
    </form>
  );
}
