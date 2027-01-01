// Resultado de un intento. La nota, cada pregunta con si salió bien, la respuesta correcta y la explicación. Todo
// viene de la respuesta del servidor, que solo manda la correcta después de enviar. El estado se dice con texto y
// con ícono, nunca solo con color
import { ArrowDown, Check, CircleHelp, Minus, RotateCcw, X } from 'lucide-react';
import { useEffect, useRef, type Ref } from 'react';
import { Link } from 'react-router';
import type { QuestionResult, QuizQuestion, QuizResult } from '@/data/catalog/quizzes';
import { assessmentText } from '@/i18n/lanes/assessment';
import { contentLaneText } from '@/i18n/lanes/content';
import { RingChart } from '@/ui/charts/ring-chart';
import { Badge } from '@/ui/components/badge';
import { Button } from '@/ui/components/button';
import { Card } from '@/ui/components/card';
import { Disclosure } from '@/ui/components/disclosure';
import type { LessonContext } from '@/data/usecases/lessonStudy';
import { optionLetter, type QuizDraft } from './quizAnswers';
import { QuizMistakeCards } from './QuizMistakeCards';

const text = contentLaneText.quiz;

const STATUS = {
  correct: { label: text.statusCorrect, variant: 'success', icon: Check },
  incorrect: { label: text.statusIncorrect, variant: 'danger', icon: X },
  unanswered: { label: assessmentText.review.unanswered, variant: 'warning', icon: Minus },
  open: { label: text.statusOpen, variant: 'info', icon: CircleHelp },
} as const;

/** Las opciones elegidas o correctas como texto. En completar, el texto mismo */
function describe(
  question: QuizQuestion,
  value: string | string[] | undefined | readonly string[],
): string {
  if (value === undefined) return '';
  const list = Array.isArray(value) ? value : [value];
  if (question.kind === 'fill_blank') return list.join(' / ');
  return list
    .map((id) => {
      const index = question.options.findIndex((option) => option.id === id);
      const option = question.options[index];
      return option ? text.optionLabel(optionLetter(index), option.text) : id;
    })
    .join(', ');
}

/** Las correctas que no eligió en una pregunta de varias. Si la dejó en blanco no se repite, porque le faltaron todas */
function missedOf(
  question: QuizQuestion,
  result: QuestionResult,
  answer: string | string[] | undefined,
) {
  if (question.kind !== 'multiple' || !Array.isArray(answer) || answer.length === 0) return [];
  return (result.correct ?? []).filter((id) => !answer.includes(id));
}

function ReviewItem({
  question,
  number,
  result,
  answer,
  ref,
}: {
  question: QuizQuestion;
  number: number;
  result: QuestionResult;
  answer: string | string[] | undefined;
  ref?: Ref<HTMLLIElement> | undefined;
}) {
  const status = STATUS[result.status];
  const Icon = status.icon;
  const yours = describe(question, answer);
  const missed = missedOf(question, result, answer);
  return (
    <li ref={ref} className="scroll-mt-20 border-t border-line">
      {/* Solo lo que salió bien llega cerrado. En una abierta la explicación es lo único que recibe */}
      <Disclosure
        // El estado no se encoge cuando el enunciado es largo. El número nace donde el título de la tarjeta, lo de
        // adentro donde el enunciado, y el foco va por dentro porque la tarjeta recorta sus orillas
        className="rounded-none border-0 [&_summary_.truncate]:shrink-0 [&>summary]:rounded-none [&>summary]:px-5 [&>summary]:-outline-offset-2"
        bodyClassName="border-t-0 pt-0 pr-5 pb-5 pl-13"
        defaultOpen={result.status !== 'correct'}
        title={
          <span className="flex items-start gap-2 py-1.5 text-lg">
            <span className="w-6 shrink-0 font-bold text-fg-muted tabular-nums">
              <span className="sr-only">{text.questionNumber(number)}. </span>
              <span aria-hidden>{number}</span>
            </span>
            <span className="min-w-0 text-pretty break-words text-heading">{question.prompt}</span>
          </span>
        }
        summary={
          <Badge variant={status.variant} className="max-sm:ml-8">
            <Icon aria-hidden className="size-3.5" />
            {status.label}
          </Badge>
        }
      >
        <dl className="m-0 grid gap-x-8 gap-y-4 text-base sm:grid-cols-2">
          <div>
            <dt className="text-sm font-semibold text-fg-muted">{text.yourAnswer}</dt>
            <dd className="m-0 break-words">{yours === '' ? text.noAnswer : yours}</dd>
          </div>
          {result.correct !== null && result.status !== 'correct' ? (
            <div>
              <dt className="text-sm font-semibold text-fg-muted">
                {result.correct.length === 1 ? text.correctAnswer : text.correctAnswers}
              </dt>
              <dd className="m-0 break-words">
                {describe(question, result.correct)}
                {missed.length > 0 ? (
                  <span className="mt-1 block text-sm font-semibold text-danger">
                    {assessmentText.review.missed(missed.length)} {describe(question, missed)}
                  </span>
                ) : null}
              </dd>
            </div>
          ) : null}
          {result.explanation !== '' ? (
            <div className="sm:col-span-2">
              <dt className="text-sm font-semibold text-fg-muted">{text.explanation}</dt>
              <dd className="m-0 max-w-[70ch] whitespace-pre-line">{result.explanation}</dd>
            </div>
          ) : null}
        </dl>
      </Disclosure>
    </li>
  );
}

export function QuizResultView({
  questions,
  draft,
  result,
  onRetry,
  onBack,
  backLabel = text.backToLesson,
  lessonStudy,
  gradesHref,
}: {
  questions: readonly QuizQuestion[];
  draft: QuizDraft;
  result: QuizResult;
  onRetry: () => void;
  onBack: () => void;
  backLabel?: string;
  /** Si el cuestionario se abrió desde una clase, las fallas se vuelven tarjetas de esa clase */
  lessonStudy?: { context: LessonContext; quiz: { id: string; title: string } };
  /** Mis calificaciones del curso, donde este intento ya quedó anotado */
  gradesHref?: string;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const mistake = useRef<HTMLLIElement>(null);
  useEffect(() => {
    heading.current?.focus();
  }, []);
  const byId = new Map(result.results.map((entry) => [entry.questionId, entry]));
  const percent = result.score === null ? null : String(Math.round(result.score));
  const mistakes = questions.filter((question) => {
    const status = byId.get(question.id)?.status;
    return status === 'incorrect' || status === 'unanswered';
  });
  const [firstMistake] = mistakes;
  /** La trae a la vista y le deja el foco, para leerla y seguir con las demás desde ahí */
  const showMistake = () => {
    mistake.current?.scrollIntoView({ block: 'start' });
    mistake.current?.querySelector('summary')?.focus({ preventScroll: true });
  };
  return (
    <div className="mx-auto grid w-full max-w-[71.25rem] items-start gap-4 lg:grid-cols-[21rem_minmax(0,1fr)]">
      <div className="flex min-w-0 flex-col gap-4">
        <Card
          aria-labelledby="quiz-resultado"
          className="flex flex-col items-center gap-4 text-center"
        >
          <h2
            id="quiz-resultado"
            ref={heading}
            tabIndex={-1}
            className="m-0 scroll-mt-32 text-2xl font-extrabold text-heading outline-none"
          >
            {text.resultTitle}
          </h2>
          {percent === null ? (
            <p className="m-0 text-base text-fg-muted">{text.noScore}</p>
          ) : (
            <>
              <RingChart
                size={148}
                thickness={12}
                label={text.score(percent)}
                rings={[{ value: Number(percent), max: 100, strokeClass: 'stroke-indicator' }]}
              >
                <span aria-hidden className="text-6xl font-extrabold tabular-nums text-heading">
                  {text.score(percent)}
                </span>
              </RingChart>
              <p className="m-0 text-lg font-semibold text-fg">
                {text.scoreSummary(result.correctCount, result.gradedCount)}
              </p>
            </>
          )}
          {result.openCount > 0 ? (
            <p className="m-0 text-sm text-fg-muted">{text.openCount(result.openCount)}</p>
          ) : null}
          {result.late ? (
            <p role="status" className="m-0 text-sm font-semibold text-warning">
              {text.lateNotice}
            </p>
          ) : null}
          {firstMistake ? (
            // En computadora la revisión está al lado y no hace falta
            <Button variant="link" className="min-h-touch lg:hidden" onClick={showMistake}>
              <ArrowDown aria-hidden />
              {assessmentText.review.seeMistakes(mistakes.length)}
            </Button>
          ) : null}
          <div className="flex w-full flex-col gap-2">
            <Button onClick={onBack}>{backLabel}</Button>
            <Button variant="secondary" onClick={onRetry}>
              <RotateCcw aria-hidden />
              {text.retryQuiz}
            </Button>
            {gradesHref ? (
              <Button asChild variant="link">
                <Link to={gradesHref}>{text.history.gradesLink}</Link>
              </Button>
            ) : null}
          </div>
        </Card>
        {lessonStudy ? (
          <QuizMistakeCards
            context={lessonStudy.context}
            quiz={lessonStudy.quiz}
            questions={questions}
            result={result}
          />
        ) : null}
      </div>
      <Card aria-labelledby="quiz-revision" className="min-w-0 overflow-hidden px-0 pt-5 pb-0">
        <h2 id="quiz-revision" className="m-0 px-5 pb-3 text-xl font-bold text-heading">
          {text.reviewTitle}
        </h2>
        <ol className="m-0 flex list-none flex-col p-0">
          {questions.map((question, index) => {
            const entry = byId.get(question.id);
            return entry ? (
              <ReviewItem
                key={question.id}
                question={question}
                number={index + 1}
                result={entry}
                answer={draft[question.id]}
                ref={question.id === firstMistake?.id ? mistake : undefined}
              />
            ) : null;
          })}
        </ol>
      </Card>
    </div>
  );
}
