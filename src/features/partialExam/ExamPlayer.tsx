// El simulador en curso, con el mismo formato de intento que los cuestionarios (piezas de src/features/assessment). Una
// pregunta por página, navegación con un cuadro por pregunta, marcar, resumen del intento y confirmación antes de
// enviar. El reloj queda a la vista y al acabarse el tiempo se envía solo. No se dice si una respuesta está bien hasta
// enviar. El límite lo manda el servidor en segundos restantes y vuelve a revisarlo al recibir el intento
import { ListOrdered } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ExamResult, StartedExam, SubmitExamFailure } from '@/data/catalog/partialExam';
import { deadlineFrom, secondsUntil } from '@/engines/partialExam';
import { AttemptSummary } from '@/features/assessment/AttemptSummary';
import { QuestionInfoBox } from '@/features/assessment/QuestionInfoBox';
import { QuestionNavigator, type AttemptQuestion } from '@/features/assessment/QuestionNavigator';
import { SubmitDialog } from '@/features/assessment/SubmitDialog';
import { TimerPill } from '@/features/assessment/TimerPill';
import { buildAnswers, isAnswered, type QuizDraft } from '@/features/quiz/quizAnswers';
import { QuestionFields } from '@/features/quiz/QuizQuestionCard';
import { assessmentText } from '@/i18n/lanes/assessment';
import { examLaneText } from '@/i18n/lanes/exam';
import { Button } from '@/ui/components/button';
import { Card } from '@/ui/components/card';
import { SideDrawer } from '@/ui/components/side-drawer';
import { DESKTOP_QUERY, useMediaQuery } from '@/ui/hooks/use-media-query';
import { asQuizQuestion } from './examMistakes';
import { clearExamDraft, readExamDraft, writeExamDraft } from './examDraft';
import type { SubmitExamFn } from './loaders';

const text = examLaneText.player;
const nav = assessmentText.navigation;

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
  const total = questions.length;
  const [initial] = useState(() => readExamDraft(exam.attemptId, exam.questions, storage));
  const [draft, setDraft] = useState<QuizDraft>(initial.answers);
  const [flagged, setFlagged] = useState<readonly string[]>(initial.flagged);
  const [page, setPage] = useState(initial.page ?? 0);
  // El resumen es el paso después de la última página
  const [reviewing, setReviewing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [navOpen, setNavOpen] = useState(false);
  const [sending, setSending] = useState<'idle' | 'sending' | 'failed'>('idle');
  const [deadline] = useState(() => deadlineFrom(exam.secondsLeft, now()));
  const [clock, setClock] = useState(() => secondsUntil(deadline, now()));
  const wide = useMediaQuery(DESKTOP_QUERY);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const navButtonRef = useRef<HTMLButtonElement>(null);
  // Si el cajón se cerró por elegir algo, el foco va a lo elegido y no al botón que lo abrió
  const jumpedRef = useRef(false);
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
    writeExamDraft(exam.attemptId, { answers: draft, flagged: [...flagged], page }, storage);
  }, [exam.attemptId, draft, flagged, page, storage]);

  // Al empezar, al cambiar de página y al llegar al resumen el foco va al título de lo que se ve
  useEffect(() => {
    headingRef.current?.focus();
  }, [page, reviewing]);

  const attemptId = exam.attemptId;
  const send = useCallback(() => {
    setSending('sending');
    setConfirming(false);
    setNavOpen(false);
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

  // Al acabarse el tiempo se envía solo, una vez y sin preguntar
  const timeUp = clock === 0;
  useEffect(() => {
    if (!timeUp || autoSent.current) return;
    autoSent.current = true;
    send();
  }, [timeUp, send]);

  const items: AttemptQuestion[] = questions.map((question) => ({
    id: question.id,
    prompt: question.prompt,
    answered: isAnswered(question, draft),
    flagged: flagged.includes(question.id),
  }));
  const answered = items.filter((item) => item.answered).length;
  const current = Math.min(page, Math.max(0, total - 1));
  const question = questions[current];
  const summarizing = reviewing || question === undefined;
  const last = current === total - 1;
  const busy = sending === 'sending';
  const locked = busy || timeUp;

  const goTo = (index: number) => {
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
    sending === 'failed' ? (
      <div className="flex flex-col items-start gap-3">
        <p role="alert" className="m-0 text-base font-semibold text-danger">
          {text.submitFailed}
        </p>
        <Button type="button" variant="secondary" onClick={send}>
          {text.retrySubmit}
        </Button>
      </div>
    ) : null;
  const timer = (
    <TimerPill
      secondsLeft={clock}
      totalSeconds={exam.timeLimitSeconds}
      compact={!wide}
      {...(wide ? { className: 'mb-5 w-full justify-center' } : {})}
    />
  );
  const navigator = (inDrawer: boolean) => (
    <QuestionNavigator
      items={items}
      current={reviewing ? null : current}
      title={text.navTitle}
      titleHidden={inDrawer}
      onSelect={goTo}
    >
      {reviewing ? null : (
        <Button type="button" variant="secondary" disabled={busy} onClick={finish}>
          {nav.finish}
        </Button>
      )}
    </QuestionNavigator>
  );

  return (
    <>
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
            <span className="min-[22.5rem]:hidden">{nav.openShort(answered, total)}</span>
            <span className="max-[22.5rem]:hidden">{nav.open(answered, total)}</span>
          </Button>
          {timer}
        </div>
      )}
      <div className="mx-auto grid w-full max-w-[71.25rem] gap-10 max-lg:-mt-3 lg:grid-cols-[minmax(0,1fr)_18.5rem]">
        <div className="flex min-w-0 flex-col gap-5">
          {exam.resumed && !reviewing ? (
            <p role="status" className="m-0 text-sm text-fg-muted">
              {text.resumedNotice}
            </p>
          ) : null}
          {/* La región existe antes que el aviso, para que el lector de pantalla lo anuncie */}
          <div role="status" className="empty:-mb-5">
            {timeUp && sending !== 'failed' ? (
              <p className="m-0 text-base font-semibold text-fg">{text.timeUp}</p>
            ) : busy && !summarizing ? (
              // En el resumen ya lo dice su botón de enviar
              <p className="m-0 text-base font-semibold text-fg">
                {assessmentText.summary.submitting}
              </p>
            ) : null}
          </div>
          {/* Sin tiempo el envío es solo, así que su fallo va arriba, donde se ve sin buscarlo */}
          {timeUp ? notice : null}
          {summarizing ? (
            <AttemptSummary
              items={items}
              sending={busy}
              headingRef={headingRef}
              notice={timeUp ? null : notice}
              onSelect={goTo}
              onBack={() => {
                setReviewing(false);
              }}
              onSubmit={() => {
                // Sin tiempo ya no hay nada que confirmar
                if (timeUp) send();
                else setConfirming(true);
              }}
            />
          ) : (
            // Intro en un campo de texto pasa a la siguiente página. Nunca envía el intento
            <form
              className="flex flex-col gap-5"
              noValidate
              onSubmit={(event) => {
                event.preventDefault();
                if (busy) return;
                if (last) finish();
                else goTo(current + 1);
              }}
            >
              <div className="grid gap-4 md:grid-cols-[9.5rem_minmax(0,1fr)] md:gap-6">
                <QuestionInfoBox
                  number={current + 1}
                  total={total}
                  answered={isAnswered(question, draft)}
                  graded={question.graded}
                  flagged={flagged.includes(question.id)}
                  disabled={locked}
                  headingRef={headingRef}
                  onToggleFlag={() => {
                    setFlagged((previous) =>
                      previous.includes(question.id)
                        ? previous.filter((id) => id !== question.id)
                        : [...previous, question.id],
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
                    disabled={locked}
                    onChange={(value) => {
                      setDraft((previous) => ({ ...previous, [question.id]: value }));
                    }}
                    onClear={() => {
                      setDraft((previous) =>
                        Object.fromEntries(
                          Object.entries(previous).filter(([id]) => id !== question.id),
                        ),
                      );
                    }}
                  />
                </div>
              </div>
              {timeUp ? null : notice}
              <div>
                {/* Mientras envía no se apagan con disabled, para que el foco no se pierda si el envío falla */}
                <div className="flex flex-wrap items-center justify-between gap-3">
                  {current > 0 ? (
                    <Button
                      type="button"
                      variant="secondary"
                      aria-disabled={busy}
                      className="aria-disabled:opacity-50"
                      onClick={() => {
                        if (!busy) goTo(current - 1);
                      }}
                    >
                      {nav.previous}
                    </Button>
                  ) : null}
                  <Button
                    type="submit"
                    aria-disabled={busy}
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
          title={text.navTitle}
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
        open={confirming && !locked}
        unanswered={total - answered}
        onConfirm={send}
        onCancel={() => {
          setConfirming(false);
        }}
      />
    </>
  );
}
