// Resultado de un intento del simulador. Cuántas salieron bien y su porcentaje en ESTE intento, el desglose por clase y
// la revisión de cada pregunta con la correcta y la explicación. Todo viene del servidor después de entregar. Nada de
// calificación estimada ni de pronóstico. El estado de cada pregunta se dice con texto y con ícono, nunca solo con color
import { Check, CircleHelp, Minus, X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import type { ExamResult, ExamReviewItem } from '@/data/catalog/partialExam';
import { lessonBreakdown, percentOf } from '@/engines/partialExam';
import { examLaneText } from '@/i18n/lanes/exam';
import { Badge } from '@/ui/components/badge';
import { Button } from '@/ui/components/button';
import { Card } from '@/ui/components/card';
import { ProgressBar } from '@/ui/components/progress-bar';
import { optionLetter } from '@/features/quiz/quizAnswers';
import { ExamMistakeCards, type ExamMistakeCardsProps } from './ExamMistakeCards';

const text = examLaneText.result;

const STATUS = {
  correct: { label: text.statusCorrect, variant: 'success', icon: Check },
  incorrect: { label: text.statusIncorrect, variant: 'danger', icon: X },
  unanswered: { label: text.statusUnanswered, variant: 'warning', icon: Minus },
  open: { label: text.statusOpen, variant: 'info', icon: CircleHelp },
} as const;

function describe(item: ExamReviewItem, value: string | readonly string[] | null): string {
  if (value === null) return '';
  const list = typeof value === 'string' ? [value] : value;
  if (item.kind === 'fill_blank') return list.join(' / ');
  return list
    .map((id) => {
      const index = item.options.findIndex((option) => option.id === id);
      const option = item.options[index];
      return option ? `${optionLetter(index)}. ${option.text}` : id;
    })
    .join(', ');
}

function ReviewItem({ item, number }: { item: ExamReviewItem; number: number }) {
  const status = STATUS[item.status];
  const Icon = status.icon;
  const yours = describe(item, item.answer);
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
        <p className="text-lg font-semibold leading-snug text-heading">{item.prompt}</p>
        <dl className="m-0 flex flex-col gap-2 text-base">
          <div>
            <dt className="text-sm font-semibold text-fg-muted">{text.yourAnswer}</dt>
            <dd className="m-0">{yours === '' ? text.noAnswer : yours}</dd>
          </div>
          {item.correct !== null && item.status !== 'correct' ? (
            <div>
              <dt className="text-sm font-semibold text-fg-muted">
                {item.correct.length === 1 ? text.correctAnswer : text.correctAnswers}
              </dt>
              <dd className="m-0">{describe(item, item.correct)}</dd>
            </div>
          ) : null}
          {item.explanation !== '' ? (
            <div>
              <dt className="text-sm font-semibold text-fg-muted">{text.explanation}</dt>
              <dd className="m-0 whitespace-pre-line">{item.explanation}</dd>
            </div>
          ) : null}
        </dl>
      </Card>
    </li>
  );
}

export function ExamResultView({
  result,
  block,
  onAgain,
  toolsOptions,
}: {
  result: ExamResult;
  block: ExamMistakeCardsProps['block'];
  onAgain: () => void;
  toolsOptions?: ExamMistakeCardsProps['toolsOptions'];
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus();
  }, []);
  const percent = percentOf(result.correctCount, result.gradedCount);
  const rows = lessonBreakdown(result.byLesson);
  return (
    <div className="flex flex-col gap-6">
      <section aria-labelledby="simulador-resultado" className="flex flex-col gap-3">
        <h2
          id="simulador-resultado"
          ref={heading}
          tabIndex={-1}
          className="text-2xl font-extrabold text-heading outline-none"
        >
          {text.title}
        </h2>
        {result.status === 'expired' ? (
          <p role="status" className="text-sm font-semibold text-warning">
            {text.expiredNotice}
          </p>
        ) : null}
        {percent === null ? (
          <p className="text-fg-muted">{text.noGraded}</p>
        ) : (
          <>
            <p className="text-4xl font-extrabold tabular-nums text-heading">
              {text.score(result.correctCount, result.gradedCount)}
            </p>
            <p className="text-fg-muted">{text.percent(percent)}</p>
          </>
        )}
        <div className="flex flex-wrap gap-3">
          <Button onClick={onAgain}>{text.again}</Button>
        </div>
      </section>
      {rows.length > 0 ? (
        <section aria-labelledby="simulador-por-clase" className="flex flex-col gap-3">
          <h2 id="simulador-por-clase" className="text-xl font-bold text-heading">
            {text.byLessonTitle}
          </h2>
          <ul className="m-0 flex list-none flex-col gap-3 p-0">
            {rows.map((row) => (
              <li key={row.lessonId} className="flex flex-col gap-1">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="font-semibold text-fg">{row.title}</span>
                  <span className="text-sm tabular-nums text-fg-muted">
                    {text.byLessonRow(row.correct, row.graded)}
                  </span>
                </div>
                <ProgressBar
                  value={row.correct}
                  max={Math.max(1, row.graded)}
                  label={text.byLessonBar(row.title)}
                />
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <ExamMistakeCards
        result={result}
        block={block}
        {...(toolsOptions ? { toolsOptions } : {})}
      />
      <section aria-labelledby="simulador-revision" className="flex flex-col gap-3">
        <h2 id="simulador-revision" className="text-xl font-bold text-heading">
          {text.reviewTitle}
        </h2>
        <ol className="m-0 flex list-none flex-col gap-4 p-0">
          {result.review.map((item, index) => (
            <ReviewItem key={item.questionId} item={item} number={index + 1} />
          ))}
        </ol>
      </section>
    </div>
  );
}
