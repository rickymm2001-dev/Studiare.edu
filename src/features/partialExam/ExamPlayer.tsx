// El simulador en curso. Una pregunta a la vez, el reloj a la vista, ir a cualquier pregunta, marcar para revisar,
// entregar antes con confirmación y entrega sola al acabarse el tiempo. No se dice si una respuesta está bien hasta
// entregar. El límite lo manda el servidor en segundos restantes. El servidor vuelve a revisar el tiempo al entregar
import { Flag } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ExamResult, StartedExam, SubmitExamFailure } from '@/data/catalog/partialExam';
import {
  deadlineFrom,
  formatExamClock,
  isLowTime,
  navigationSummary,
  nextUnanswered,
  secondsUntil,
} from '@/engines/partialExam';
import { examLaneText } from '@/i18n/lanes/exam';
import { Button } from '@/ui/components/button';
import { Card } from '@/ui/components/card';
import { ProgressBar } from '@/ui/components/progress-bar';
import { cn } from '@/ui/cn';
import { buildAnswers, isAnswered, type QuizDraft } from '@/features/quiz/quizAnswers';
import { QuizQuestionCard } from '@/features/quiz/QuizQuestionCard';
import { asQuizQuestion } from './examMistakes';
import { clearExamDraft, readExamDraft, writeExamDraft } from './examDraft';
import type { SubmitExamFn } from './loaders';

const text = examLaneText.player;

export interface ExamPlayerProps {
  exam: StartedExam;
  submit: SubmitExamFn;
  onDone: (result: ExamResult) => void;
  /** Un fallo que no se arregla reintentando aquí (sin acceso, otro dispositivo, sin sesión) */
  onFatal: (reason: Exclude<SubmitExamFailure, 'invalid' | 'failed'>) => void;
  /** Cambian solo en pruebas */
  now?: () => number;
  storage?: Storage | null;
}

export function ExamPlayer({
  exam,
  submit,
  onDone,
  onFatal,
  now = Date.now,
  storage,
}: ExamPlayerProps) {
  const questions = exam.questions.map(asQuizQuestion);
  const ids = questions.map((question) => question.id);
  const [initial] = useState(() => readExamDraft(exam.attemptId, exam.questions, storage));
  const [draft, setDraft] = useState<QuizDraft>(initial.answers);
  const [flagged, setFlagged] = useState<ReadonlySet<string>>(() => new Set(initial.flagged));
  const [current, setCurrent] = useState(0);
  const [confirming, setConfirming] = useState(false);
  const [sending, setSending] = useState<'idle' | 'sending' | 'failed'>('idle');
  const [deadline] = useState(() => deadlineFrom(exam.secondsLeft, now()));
  const [clock, setClock] = useState(() => secondsUntil(deadline, now()));
  const autoSent = useRef(false);
  const latest = useRef({ draft, questions, submit, onDone, onFatal });
  useEffect(() => {
    latest.current = { draft, questions, submit, onDone, onFatal };
  });

  // El reloj se recalcula desde el límite, así no se atrasa si la pestaña duerme
  useEffect(() => {
    const timer = window.setInterval(() => {
      setClock(secondsUntil(deadline, now()));
    }, 1000);
    return () => {
      window.clearInterval(timer);
    };
  }, [deadline, now]);

  useEffect(() => {
    writeExamDraft(exam.attemptId, { answers: draft, flagged: [...flagged] }, storage);
  }, [exam.attemptId, draft, flagged, storage]);

  const attemptId = exam.attemptId;
  const send = useCallback(() => {
    setSending('sending');
    setConfirming(false);
    const run = latest.current;
    run
      .submit(attemptId, buildAnswers(run.questions, run.draft))
      .then((reply) => {
        if (reply.ok) {
          clearExamDraft(attemptId, storage);
          latest.current.onDone(reply.result);
          return;
        }
        if (reply.reason === 'invalid' || reply.reason === 'failed') {
          setSending('failed');
          return;
        }
        latest.current.onFatal(reply.reason);
      })
      .catch(() => {
        setSending('failed');
      });
  }, [attemptId, storage]);

  // Al acabarse el tiempo se entrega solo, una vez
  const timeUp = clock === 0;
  useEffect(() => {
    if (!timeUp || autoSent.current) return;
    autoSent.current = true;
    send();
  }, [timeUp, send]);

  const answered = new Set(questions.filter((question) => isAnswered(question, draft)).map((q) => q.id));
  const summary = navigationSummary(ids, answered, flagged);
  const question = questions[current];
  const low = isLowTime(clock, exam.timeLimitSeconds);
  const locked = sending === 'sending' || timeUp;
  const nextOpen = nextUnanswered(ids, answered, current);

  const toggleFlag = (id: string) => {
    setFlagged((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <div className="flex flex-col gap-4">
      {exam.resumed ? (
        <p role="status" className="text-sm text-fg-muted">
          {text.resumedNotice}
        </p>
      ) : null}
      <Card lift={false} className="sticky top-2 z-10 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-col">
            <span className="text-sm text-fg-muted">{text.clockLabel}</span>
            <span
              role="timer"
              aria-live="off"
              className={cn(
                'text-3xl font-extrabold tabular-nums',
                low ? 'text-danger' : 'text-heading',
              )}
            >
              {formatExamClock(clock)}
            </span>
            {low && !timeUp ? <span className="text-sm text-danger">{text.lowTime}</span> : null}
          </div>
          <Button
            onClick={() => {
              setConfirming(true);
            }}
            disabled={locked}
          >
            {sending === 'sending' ? text.submitting : text.submit}
          </Button>
        </div>
        <ProgressBar value={summary.answered} max={Math.max(1, summary.total)} label={text.progressLabel} />
        <p className="text-sm text-fg-muted">
          {text.summary(summary.answered, summary.total, summary.flagged)}
        </p>
      </Card>

      <div role="status" className="flex flex-col gap-2">
        {timeUp ? <p className="font-semibold text-warning">{text.timeUp}</p> : null}
        {sending === 'failed' ? (
          <div className="flex flex-wrap items-center gap-3">
            <p className="text-danger">{text.submitFailed}</p>
            <Button variant="secondary" onClick={send}>
              {text.retrySubmit}
            </Button>
          </div>
        ) : null}
      </div>

      {confirming && !locked ? (
        <Card
          lift={false}
          tone="cream"
          className="flex flex-col gap-3"
          role="alertdialog"
          aria-labelledby="simulador-confirmar"
        >
          <h2 id="simulador-confirmar" className="text-lg font-bold text-heading">
            {text.confirmTitle}
          </h2>
          <p>{text.confirmBody(summary.unanswered)}</p>
          <div className="flex flex-wrap gap-2">
            <Button onClick={send}>{text.confirm}</Button>
            <Button
              variant="secondary"
              onClick={() => {
                setConfirming(false);
              }}
            >
              {text.cancel}
            </Button>
          </div>
        </Card>
      ) : null}

      {question ? (
        <ol className="m-0 list-none p-0" start={current + 1}>
          <QuizQuestionCard
            key={question.id}
            question={question}
            number={current + 1}
            total={questions.length}
            value={draft[question.id]}
            disabled={locked}
            onChange={(value) => {
              setDraft((previous) => ({ ...previous, [question.id]: value }));
            }}
          />
        </ol>
      ) : null}

      {question ? (
        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            disabled={current === 0}
            onClick={() => {
              setCurrent((index) => Math.max(0, index - 1));
            }}
          >
            {text.previous}
          </Button>
          <Button
            variant="secondary"
            disabled={current >= questions.length - 1}
            onClick={() => {
              setCurrent((index) => Math.min(questions.length - 1, index + 1));
            }}
          >
            {text.next}
          </Button>
          {nextOpen !== null && nextOpen !== current ? (
            <Button
              variant="ghost"
              onClick={() => {
                setCurrent(nextOpen);
              }}
            >
              {text.nextUnanswered}
            </Button>
          ) : null}
          <Button
            variant="ghost"
            aria-pressed={flagged.has(question.id)}
            disabled={locked}
            onClick={() => {
              toggleFlag(question.id);
            }}
          >
            <Flag aria-hidden className="size-4" />
            {flagged.has(question.id) ? text.unflag : text.flag}
          </Button>
        </div>
      ) : null}

      <nav aria-label={text.navLabel}>
        <ol className="m-0 flex list-none flex-wrap gap-2 p-0">
          {ids.map((id, index) => {
            const done = answered.has(id);
            const marked = flagged.has(id);
            return (
              <li key={id}>
                <Button
                  variant={index === current ? 'primary' : done ? 'secondary' : 'ghost'}
                  aria-current={index === current ? 'step' : undefined}
                  aria-label={text.navItem(index + 1, done, marked)}
                  className="min-w-11 tabular-nums"
                  onClick={() => {
                    setCurrent(index);
                  }}
                >
                  {index + 1}
                  {marked ? <Flag aria-hidden className="size-3.5" /> : null}
                </Button>
              </li>
            );
          })}
        </ol>
      </nav>
    </div>
  );
}
