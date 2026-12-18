// Resultado de un intento. La nota, cada pregunta con si salió bien, la respuesta correcta y la explicación. Todo
// viene de la respuesta del servidor, que solo manda la correcta después de enviar. El estado se dice con texto y
// con ícono, nunca solo con color
import { Check, CircleHelp, Minus, X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { Link } from 'react-router';
import type { QuestionResult, QuizQuestion, QuizResult } from '@/data/catalog/quizzes';
import { contentLaneText } from '@/i18n/lanes/content';
import { Badge } from '@/ui/components/badge';
import { Button } from '@/ui/components/button';
import { Card } from '@/ui/components/card';
import type { LessonContext } from '@/data/usecases/lessonStudy';
import { optionLetter, type QuizDraft } from './quizAnswers';
import { QuizMistakeCards } from './QuizMistakeCards';

const text = contentLaneText.quiz;

const STATUS = {
  correct: { label: text.statusCorrect, variant: 'success', icon: Check },
  incorrect: { label: text.statusIncorrect, variant: 'danger', icon: X },
  unanswered: { label: text.statusUnanswered, variant: 'warning', icon: Minus },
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

function ReviewItem({
  question,
  number,
  result,
  answer,
}: {
  question: QuizQuestion;
  number: number;
  result: QuestionResult;
  answer: string | string[] | undefined;
}) {
  const status = STATUS[result.status];
  const Icon = status.icon;
  const yours = describe(question, answer);
  return (
    <li>
      <Card lift={false} className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm text-fg-muted">{text.questionNumber(number)}</span>
          <Badge variant={status.variant}>
            <Icon aria-hidden className="size-3.5" />
            {status.label}
          </Badge>
        </div>
        <p className="text-lg font-semibold leading-snug text-heading">{question.prompt}</p>
        <dl className="m-0 flex flex-col gap-2 text-base">
          <div>
            <dt className="text-sm font-semibold text-fg-muted">{text.yourAnswer}</dt>
            <dd className="m-0">{yours === '' ? text.noAnswer : yours}</dd>
          </div>
          {result.correct !== null && result.status !== 'correct' ? (
            <div>
              <dt className="text-sm font-semibold text-fg-muted">
                {result.correct.length === 1 ? text.correctAnswer : text.correctAnswers}
              </dt>
              <dd className="m-0">{describe(question, result.correct)}</dd>
            </div>
          ) : null}
          {result.explanation !== '' ? (
            <div>
              <dt className="text-sm font-semibold text-fg-muted">{text.explanation}</dt>
              <dd className="m-0 whitespace-pre-line">{result.explanation}</dd>
            </div>
          ) : null}
        </dl>
      </Card>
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
  useEffect(() => {
    heading.current?.focus();
  }, []);
  const byId = new Map(result.results.map((entry) => [entry.questionId, entry]));
  const percent = result.score === null ? null : String(Math.round(result.score));
  return (
    <div className="flex flex-col gap-6">
      <section aria-labelledby="quiz-resultado" className="flex flex-col gap-3">
        <h2
          id="quiz-resultado"
          ref={heading}
          tabIndex={-1}
          className="text-2xl font-extrabold text-heading outline-none"
        >
          {text.resultTitle}
        </h2>
        {percent === null ? (
          <p className="text-fg-muted">{text.noScore}</p>
        ) : (
          <>
            <p className="text-4xl font-extrabold tabular-nums text-heading">
              {text.score(percent)}
            </p>
            <p className="text-fg-muted">
              {text.scoreSummary(result.correctCount, result.gradedCount)}
            </p>
          </>
        )}
        {result.openCount > 0 ? (
          <p className="text-sm text-fg-muted">{text.openCount(result.openCount)}</p>
        ) : null}
        {result.late ? (
          <p role="status" className="text-sm font-semibold text-warning">
            {text.lateNotice}
          </p>
        ) : null}
        <div className="flex flex-wrap gap-3">
          <Button onClick={onBack}>{backLabel}</Button>
          <Button variant="secondary" onClick={onRetry}>
            {text.retryQuiz}
          </Button>
          {gradesHref ? (
            <Button asChild variant="ghost">
              <Link to={gradesHref}>{text.history.gradesLink}</Link>
            </Button>
          ) : null}
        </div>
        {lessonStudy ? (
          <QuizMistakeCards
            context={lessonStudy.context}
            quiz={lessonStudy.quiz}
            questions={questions}
            result={result}
          />
        ) : null}
      </section>
      <section aria-labelledby="quiz-revision" className="flex flex-col gap-3">
        <h2 id="quiz-revision" className="text-xl font-bold text-heading">
          {text.reviewTitle}
        </h2>
        <ol className="m-0 flex list-none flex-col gap-4 p-0">
          {questions.map((question, index) => {
            const entry = byId.get(question.id);
            return entry ? (
              <ReviewItem
                key={question.id}
                question={question}
                number={index + 1}
                result={entry}
                answer={draft[question.id]}
              />
            ) : null;
          })}
        </ol>
      </section>
    </div>
  );
}
