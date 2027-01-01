// La pantalla de inicio de un cuestionario, parecida a la del simulador de parcial. Dice cuántas preguntas tiene, si
// tiene tiempo, tu mejor y tu último resultado y tus intentos. El intento y el reloj empiezan al dar Empezar. Si hay
// respuestas guardadas en este dispositivo o un intento con tiempo corriendo, ofrece continuar o empezar de nuevo
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import type { QuizOverview } from '@/data/catalog/quizzes';
import { contentLaneText } from '@/i18n/lanes/content';
import { Button } from '@/ui/components/button';
import { Card } from '@/ui/components/card';
import { EmptyState } from '@/ui/states/states';
import type { LocalQuizScore } from './localQuizScores';
import { QuizAttemptList } from './QuizAttemptList';
import { formatClock } from './quizAnswers';
import { dayDate, limitMinutes, roundScore, type QuizResume } from './quizHistory';

const text = contentLaneText.quiz;

const scoreText = (score: number | null) => {
  const rounded = roundScore(score);
  return rounded === null ? text.intro.noScoreValue : text.score(String(rounded));
};

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col">
      <dt className="text-sm text-fg-muted">{label}</dt>
      <dd className="m-0 text-2xl font-extrabold tabular-nums text-heading">{value}</dd>
    </div>
  );
}

/**
 * Tu mejor y tu último resultado del servidor. Si no se pudieron leer, el último de este dispositivo. Con un intento a
 * medias no dice que todavía no lo respondes, porque el aviso de abajo dice cuántas respuestas ya lleva
 */
function Results({
  overview,
  localScore,
  started,
}: {
  overview: QuizOverview;
  localScore: LocalQuizScore | null;
  started: boolean;
}) {
  const last = overview.attempts[0];
  if (overview.historyLoaded && last) {
    return (
      <dl aria-label={text.intro.resultsLabel} className="m-0 flex flex-wrap gap-x-8 gap-y-3">
        <Fact label={text.intro.bestLabel} value={scoreText(overview.bestScore)} />
        <Fact label={text.intro.lastLabel} value={scoreText(last.score)} />
        <Fact label={text.intro.attemptsLabel} value={String(overview.attemptCount)} />
      </dl>
    );
  }
  // Respaldo. El último resultado que este dispositivo recuerda, cuando el historial no llegó o viene vacío
  if (localScore) {
    return (
      <div className="flex flex-col gap-1">
        <dl aria-label={text.intro.resultsLabel} className="m-0">
          <Fact label={text.intro.localLastLabel} value={scoreText(localScore.score)} />
        </dl>
        {overview.historyLoaded ? null : (
          <p className="text-sm text-fg-muted">{text.intro.localLastNote}</p>
        )}
      </div>
    );
  }
  if (started) return null;
  return <p className="text-base text-fg-muted">{text.intro.neverTaken}</p>;
}

/**
 * Los segundos que le quedan a un intento con tiempo, bajando en vivo mientras la pantalla de inicio está abierta. Al
 * montar se fija la hora límite del intento y de ahí se mide contra la hora del dispositivo, para que una pestaña
 * dormida no se atrase. La hora límite no se vuelve a calcular con cada dato nuevo, porque el estimado de este
 * dispositivo ya viene descontado y restarle otra vez lo transcurrido lo daría por vencido antes de tiempo. null es
 * que no hay intento corriendo
 */
function useLiveSecondsLeft(initial: number | null): number | null {
  const running = initial !== null;
  const [deadline] = useState(() => (initial === null ? null : Date.now() + initial * 1000));
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(() => {
      setNow(Date.now());
    }, 1000);
    return () => {
      window.clearInterval(timer);
    };
  }, [running]);
  if (initial === null) return null;
  // El intento empezó a correr con la pantalla ya abierta. Vale lo que diga el dato hasta que la pantalla se vuelva a montar
  if (deadline === null) return initial;
  return Math.max(0, Math.ceil((deadline - now) / 1000));
}

export function QuizIntro({
  overview,
  resume,
  localScore,
  opening,
  openFailed,
  onBegin,
  onBack,
  backLabel,
  gradesHref,
}: {
  overview: QuizOverview;
  resume: QuizResume;
  /** El último resultado guardado en este dispositivo, de respaldo */
  localScore: LocalQuizScore | null;
  opening: boolean;
  openFailed: boolean;
  /** fresh borra antes las respuestas guardadas en este dispositivo */
  onBegin: (fresh: boolean) => void;
  onBack: () => void;
  backLabel: string;
  /** Mis calificaciones del curso, si se sabe cuál es */
  gradesHref: string | null;
}) {
  const quiz = overview.quiz;
  const secondsLeft = useLiveSecondsLeft(resume.kind === 'running' ? resume.secondsLeft : null);
  // El intento con tiempo se venció con esta pantalla abierta. Continuar ya no existe, solo empezar otro
  const expired = resume.kind === 'running' && secondsLeft === 0;
  if (quiz !== null && quiz.questionCount === 0) {
    return (
      <EmptyState
        title={text.emptyTitle}
        description={text.emptyBody}
        action={
          <Button variant="secondary" onClick={onBack}>
            {backLabel}
          </Button>
        }
      />
    );
  }
  const timed = quiz !== null && quiz.timeLimitSeconds !== null;
  const facts: string[] = [];
  if (quiz !== null) {
    facts.push(text.questions(quiz.questionCount));
    facts.push(
      quiz.timeLimitSeconds === null
        ? text.intro.noTimeLimit
        : text.timeLimit(limitMinutes(quiz.timeLimitSeconds)),
    );
  }
  const canRestart =
    !expired && (resume.kind === 'answers' || (resume.kind === 'running' && resume.savedCount > 0));
  // Sin intentos la tarjeta de al lado solo repetiría que no hay. El enlace a calificaciones pasa bajo los botones
  const showHistory = !overview.historyLoaded || overview.attempts.length > 0;
  const gradesLink =
    gradesHref !== null ? (
      <Link
        to={gradesHref}
        className="inline-flex min-h-touch items-center self-start text-base font-semibold text-primary-ink underline underline-offset-4"
      >
        {text.history.gradesLink}
      </Link>
    ) : null;
  return (
    // En computadora los datos y tus intentos van lado a lado, con el mismo ancho del intento
    <div className="mx-auto grid w-full max-w-[71.25rem] items-start gap-5 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
      <Card lift={false} className="flex min-w-0 flex-col gap-4">
        {facts.length > 0 ? (
          <p className="text-xl font-bold text-heading">{facts.join('. ')}</p>
        ) : null}
        {quiz !== null ? (
          <p className="text-base text-fg-muted">
            {timed ? text.intro.timedRule : text.intro.untimedRule}
          </p>
        ) : null}
        <Results
          overview={overview}
          localScore={localScore}
          started={resume.kind === 'answers' || resume.kind === 'running'}
        />
        {resume.kind !== 'none' ? (
          <div role="status" className="flex flex-col gap-1 rounded-lg bg-primary-soft px-4 py-3">
            {resume.kind === 'answers' ? (
              <p className="font-semibold text-fg">
                {text.intro.savedAnswers(resume.count, dayDate(resume.savedAt))}
              </p>
            ) : expired ? (
              <p className="font-semibold text-fg">{text.intro.runningExpired}</p>
            ) : (
              <>
                <p className="font-semibold text-fg">
                  {resume.estimated
                    ? text.intro.runningEstimated(formatClock(secondsLeft ?? resume.secondsLeft))
                    : text.intro.running(formatClock(secondsLeft ?? resume.secondsLeft))}
                </p>
                {resume.savedCount > 0 ? (
                  <p className="text-sm text-fg-muted">
                    {text.intro.runningSaved(resume.savedCount)} {text.intro.restartTimedNote}
                  </p>
                ) : null}
              </>
            )}
          </div>
        ) : null}
        {openFailed ? (
          <p role="alert" className="text-sm font-semibold text-danger">
            {text.intro.openFailed}
          </p>
        ) : null}
        <div className="flex flex-wrap gap-3">
          <Button
            disabled={opening}
            onClick={() => {
              // Vencido, lo guardado era de un intento que ya cerró. Se empieza limpio
              onBegin(expired);
            }}
          >
            {opening
              ? text.intro.starting
              : resume.kind === 'none' || expired
                ? text.intro.start
                : text.intro.resume}
          </Button>
          {canRestart ? (
            <Button
              variant="secondary"
              disabled={opening}
              onClick={() => {
                onBegin(true);
              }}
            >
              {text.intro.restart}
            </Button>
          ) : null}
          <Button variant="ghost" onClick={onBack}>
            {backLabel}
          </Button>
        </div>
        {showHistory ? null : gradesLink}
      </Card>
      {showHistory ? (
        <Card
          lift={false}
          aria-labelledby="cuestionario-intentos"
          className="flex min-w-0 flex-col gap-3"
        >
          <h2 id="cuestionario-intentos" className="text-xl font-bold text-heading">
            {text.history.title}
          </h2>
          {!overview.historyLoaded ? (
            <p className="text-base text-fg-muted">{text.history.unavailable}</p>
          ) : (
            <QuizAttemptList attempts={overview.attempts} total={overview.attemptCount} />
          )}
          {gradesLink}
        </Card>
      ) : null}
    </div>
  );
}
